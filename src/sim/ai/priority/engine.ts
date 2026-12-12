// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's engine core (AI-02; Phase 23 plan 23-08): Oolite's
 * priority AI controller (`oolite-priorityai.js`, pin 7437f22) as plain data
 * and pure functions.
 *
 * - **The start.** A priority component built by `createPriorityAi` thinks
 *   once at its due tick (the spawn tick or a launch end; Oolite's
 *   `aiStarted`, `ShipEntity.m:2347-2351`, `:2355-2363`). That think, on a
 *   component `isStarted` does not accept, runs `startPriority`: the
 *   constructor's state (`:48-62`, `writeConstructorState`), then the tree's
 *   start from the tables (`treeStarts[tree]`, plans 23-23 and 23-33), which
 *   begins with the constructor's `playerRoleAssessment` (`:63`) and ends with
 *   `setPriorities`. After it `nextThinkTick` is `MAX_AI_TICK`: a priority AI
 *   has no periodic think, only wakes.
 * - **The wake.** Every wake goes through `wakeTickAfter` (plan 23-36): the
 *   first tick strictly past `clock + delay` in float64
 *   (`_resetReconsideration` `:231-241`, `ShipEntity.m:2479-2482`), never
 *   `ticks()`'s rounding (pitfall C5). "Earlier wins" and "0 is unset" are
 *   `ShipControl.scheduleWake`'s own rule (`control-impl.ts`), the same as
 *   `:236`.
 * - **The think.** On a wake the module clears the wake (`ShipEntity.m:2481`)
 *   and runs `reconsider` (`_reconsider`, `:199-227`): the short-term cache is
 *   cleared, the long-term cache when it expired, the nearest station is
 *   refreshed, the tree found by id in `tables.trees` is walked
 *   (`walkPriorities`, `_reconsiderList` `:84-195`) and the chosen behaviour
 *   runs.
 * - **Draws.** Every `Math.random()` is `ctx.random()` at the same program
 *   point (pattern 2): `setPriorities`' first wake (`:578`) here. Engine draws
 *   never enter `ctx.random`.
 *
 * ## The write-through rule (round-2 R2-M7)
 *
 * No function here, or in a port plan, holds a decoded `PriorityState` or a
 * slot value it will write back across a `ctx.ctl` call: an event delivered
 * inline during the call (D-21, plan 23-11) may write the same slot. Slots are
 * read through the `state.ts` accessors where they are used and written at
 * once.
 *
 * ## The composition root (round-3 R3-M2)
 *
 * This module receives its tables through `makePriorityAi(tables)` and imports
 * no table module (trees, starts, handler sets, responses), so no import cycle
 * runs through it. `src/sim/ai/priority.ts` builds `PRIORITY_TABLES` and the
 * module; nothing under `src/sim/ai/priority/` imports it.
 */

import { length, sub, vec } from "../../math.js";
import type { Vec3 } from "../../math.js";
import type { EntityId } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import { MAX_AI_TICK, wakeTickAfter } from "../time.js";
import type {
  AiContext,
  AiEvent,
  AiModule,
  AiThinkOutcome,
  ParamValue,
} from "../types.js";
import {
  applyEngineEffect,
  ENGINE_EFFECTS,
  responseArguments,
} from "./handlers.js";
import type { HandlerSet, ResponseTable } from "./handlers.js";
import {
  cachedPosition,
  clearCache,
  isPriorityBuilt,
  isStarted,
  ltcacheEntry,
  readSlot,
  resetLtcache,
  setCachedPosition,
  setLtcacheEntry,
  writeConstructorState,
  writeSlot,
} from "./state.js";
import type { PriorityParamKey, PriorityState } from "./state.js";

/** The context every engine and port function runs on: the AI context of the actor. */
export type PriorityCtx = AiContext;

/** A condition (`condition`, `notcondition`): Oolite's `this.conditionX()`. */
export type PriorityCondition = (ctx: PriorityCtx) => boolean;

/** A configuration, preconfiguration or behaviour: Oolite's `this.configurationX()`. */
export type PriorityStep = (ctx: PriorityCtx) => void;

/**
 * One entry of a priority list, with Oolite's field names (`:84-195`). Frozen
 * data: the functions are referenced by direct import, never stored on an
 * entity.
 */
export interface PriorityEntry {
  readonly label?: string;
  /** Always runs first (`:108-111`). */
  readonly preconfiguration?: PriorityStep;
  /** Wins over `condition` when both are present (`:113-117`). */
  readonly notcondition?: PriorityCondition;
  readonly condition?: PriorityCondition;
  /** Runs when the condition holds (`:131-134`). */
  readonly configuration?: PriorityStep;
  readonly behaviour?: PriorityStep;
  /** Seconds until the next think, applied before the behaviour returns (`:142-145`). */
  readonly reconsider?: number;
  readonly truebranch?: PriorityList;
  readonly falsebranch?: PriorityList;
}

/** A priority list (a tree or a branch). */
export type PriorityList = readonly PriorityEntry[];

/** A tree start: the role script's `aiStarted` after the constructor. */
export type PriorityTreeStart = (ctx: PriorityCtx) => void;

/** The handler sets by id, the id a ship stores in `params.hs` (`./handlers.ts`). */
export type PriorityHandlerSets = Readonly<Record<string, HandlerSet>>;

/**
 * The tables the module is built over (round-3 R3-M2; round-4 LOW names):
 * the trees and their starts by tree id (plans 23-23 and 23-33), the handler
 * sets by id (plan 23-11's `HANDLER_SETS`) and the response table by response
 * id (plan 23-22).
 */
export interface PriorityTables {
  readonly trees: Readonly<Record<string, PriorityList>>;
  readonly treeStarts: Readonly<Record<string, PriorityTreeStart>>;
  readonly handlerSets: PriorityHandlerSets;
  readonly responses: ResponseTable;
}

/** One step of a walk path: an entry index, or the branch taken. */
export type PriorityPathStep = number | "t" | "f";

/** What a walk chose: the behaviour and the path to it (the oracle's `walk` entry). */
export interface PriorityWalk {
  readonly behaviour: PriorityStep;
  readonly path: readonly PriorityPathStep[];
}

/** Seconds the long-term cache lives (`:50`, `:208`). */
const LTCACHE_SECONDS = 60;

// ---------------------------------------------------------------------------
// Timing

/**
 * `_resetReconsideration(delay)` (`:231-241`): ask for a wake `delay` seconds
 * from now, on the strict-greater tick; an earlier pending wake is kept and a
 * cleared one (0) takes any request (`ShipControl.scheduleWake`).
 */
export function resetReconsideration(
  ctx: PriorityCtx,
  delaySeconds: number,
): void {
  const now = ctx.view.tick;
  const wake = wakeTickAfter(now, delaySeconds);
  if (wake > now) ctx.ctl.scheduleWake(ctx.self, wake - now);
}

/**
 * `reconsiderNow` (`:459-468`): a wake 0.1 + (10 - accuracy) / 10 seconds
 * away, when the ship exists and has an accuracy.
 */
export function reconsiderNow(ctx: PriorityCtx): void {
  const ship = ctx.view.ship(ctx.self);
  if (ship === undefined) return;
  resetReconsideration(ctx, 0.1 + (10 - ship.accuracy) / 10);
}

/** `reconsiderIn(delta)` (`:471-477`): only a delta of at least 0.1 s counts. */
export function reconsiderIn(ctx: PriorityCtx, deltaSeconds: number): void {
  if (deltaSeconds >= 0.1) resetReconsideration(ctx, deltaSeconds);
}

/**
 * `setPriorities(priorities, delay)` (`:567-583`) on a started component:
 * store the list's tree id, drop the handler set (`clearHandlers` then
 * `applyHandlers({})`, only the fixed `aiAwoken` and `shipDied` stay), then
 * wake after `delay` when it is positive, else after `ctx.random()` seconds
 * (the draw at `:578`).
 */
export function setPriorities(
  ctx: PriorityCtx,
  treeId: string,
  delaySeconds?: number,
): void {
  if (!isStarted(ctx.ai)) return;
  writeSlot(ctx.ai.params, "tree", treeId);
  writeSlot(ctx.ai.params, "hs", null);
  if (delaySeconds !== undefined && delaySeconds > 0) {
    resetReconsideration(ctx, delaySeconds);
  } else {
    resetReconsideration(ctx, ctx.random());
  }
}

// ---------------------------------------------------------------------------
// Parameters

/** The keys `getParameter` and `setParameter` reach: whole script-side keys. */
export type ScriptParamKey = Extract<
  PriorityParamKey,
  | "beh"
  | "tgt"
  | "stn"
  | "pln"
  | "wpgen"
  | "wp"
  | "wpi"
  | "wpcur"
  | "ws"
  | "dist"
  | "icpt"
  | "lurk"
  | "cscd"
  | "ff"
  | "scan"
>;

/**
 * `getParameter` (`:436-443`) for a whole script-side key: its decoded value,
 * null when unset, malformed or the component is not started.
 */
export function getParameter<K extends ScriptParamKey>(
  ctx: PriorityCtx,
  key: K,
): PriorityState[K] {
  if (!isStarted(ctx.ai)) return null;
  return readSlot(ctx.ai.params, key);
}

/** `setParameter` (`:561-564`); null unsets. A no-op on an unstarted component. */
export function setParameter<K extends ScriptParamKey>(
  ctx: PriorityCtx,
  key: K,
  value: PriorityState[K],
): void {
  if (!isStarted(ctx.ai)) return;
  writeSlot(ctx.ai.params, key, value);
}

/** The zero vector a gone entity converts to: the witchpoint (`layout.ts`). */
const ORIGIN: Vec3 = vec(0, 0, 0);

/**
 * `distance(entity)` (`oolite-priorityai.js:780-791`): the distance from the
 * position cached in `__cache` (cached now when unset) to `other`. A handler
 * between two thinks reads the position of the last reconsideration
 * (pitfall 1).
 *
 * Only no entity (`NO_ENTITY`, Oolite's falsy `entity`) reads 0. A remembered
 * id that is no longer a body (removed, killed or jumped out) is a truthy
 * reference in Oolite, and `distanceTo` converts it through
 * `JSObjectGetVector` (`OOJSVector.m:456-462`), whose weak reference answers
 * nil: the zero vector, so it reads as the distance to the origin, the
 * witchpoint (`src/sim/world/layout.ts`). The reference container confirmed
 * it on Oolite 1.93.1-255 (D-15, Phase 26.1 RESEARCH "Oolite probe (AI-F1)").
 * Residual: within the script turn of the death Oolite still reads the last
 * position until the entity is deallocated, while the view drops the body at
 * once; it matters only within the tick of the death (FIDELITY "A gone
 * remembered entity reads at the origin").
 */
export function distance(ctx: PriorityCtx, other: EntityId): number {
  if (other === NO_ENTITY) return 0;
  const to = ctx.view.body(other)?.position ?? ORIGIN;
  let from = cachedPosition(ctx.ai);
  if (from === null) {
    const self = ctx.view.body(ctx.self);
    if (self === undefined) return 0;
    setCachedPosition(ctx.ai, self.position);
    from = self.position;
  }
  return length(sub(to, from));
}

/**
 * `distance(point)` (`:780-791`) for a vector, as `distance` for an entity:
 * from the position cached in `__cache` (cached now when unset).
 */
export function distanceToPoint(ctx: PriorityCtx, point: Vec3): number {
  let from = cachedPosition(ctx.ai);
  if (from === null) {
    const self = ctx.view.body(ctx.self);
    if (self === undefined) return 0;
    setCachedPosition(ctx.ai, self.position);
    from = self.position;
  }
  return length(sub(point, from));
}

// ---------------------------------------------------------------------------
// The walk

/** JavaScript truthiness of a number: non-zero and not NaN. */
function truthy(value: number | undefined): value is number {
  return value !== undefined && value !== 0 && !Number.isNaN(value);
}

function walkList(
  ctx: PriorityCtx,
  list: PriorityList,
  path: PriorityPathStep[],
): PriorityStep | null {
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (entry === undefined) continue;
    path.push(i);
    // Preconfiguration always runs (:108-111).
    entry.preconfiguration?.(ctx);
    // notcondition wins over condition; an absent condition holds (:113-121).
    const met =
      entry.notcondition !== undefined
        ? !entry.notcondition(ctx)
        : entry.condition !== undefined
          ? entry.condition(ctx)
          : true;
    if (met) {
      entry.configuration?.(ctx);
      if (entry.behaviour !== undefined) {
        if (truthy(entry.reconsider)) {
          resetReconsideration(ctx, entry.reconsider);
        }
        return entry.behaviour;
      }
      if (entry.truebranch !== undefined) {
        path.push("t");
        const chosen = walkList(ctx, entry.truebranch, path);
        if (chosen !== null) return chosen;
        path.pop();
      }
    } else if (entry.falsebranch !== undefined) {
      path.push("f");
      const chosen = walkList(ctx, entry.falsebranch, path);
      if (chosen !== null) return chosen;
      path.pop();
    }
    path.pop();
  }
  return null;
}

/**
 * `_reconsiderList` (`:84-195`): the first entry whose condition holds and
 * that has a behaviour, or a branch that yields one; null when nothing in the
 * list is usable. The path names the entries and branches to the choice.
 */
export function walkPriorities(
  ctx: PriorityCtx,
  list: PriorityList,
): PriorityWalk | null {
  const path: PriorityPathStep[] = [];
  const behaviour = walkList(ctx, list, path);
  return behaviour === null ? null : { behaviour, path };
}

/**
 * The tick an `__ltcache` started now expires on: the first tick strictly
 * past `clock + 60` (`__ltcachestart < clock.adjustedSeconds`, `:205`).
 */
function ltcacheExpiry(nowTick: number): number {
  return wakeTickAfter(nowTick, LTCACHE_SECONDS);
}

/**
 * `findNearestStation()` (`:211`, `ShipFindNearestStation`,
 * `OOJSShip.m:2781-2805`): the nearest of the system's stations, 0 (null)
 * when there is none. A v2.4 system has one station, the main station, so
 * this is the main station while it is live; a world with more stations
 * (the oracle's `trader/hostile-station`, whose rock hermit is nearer; plan
 * 23-23's whole replay) gets the nearest, as Oolite's loop does. The scan
 * keeps station bodies only and orders them by distance, then id.
 */
function nearestStation(ctx: PriorityCtx): EntityId {
  const nearest = ctx.view
    .scan(ctx.self, Number.MAX_VALUE, { kinds: ["station"] })
    .find((id) => ctx.view.body(id)?.kind === "station");
  return nearest ?? 0;
}

/**
 * `_reconsider` (`:199-227`) without the walk: clear `__cache`, clear and
 * restart `__ltcache` once its start is past, and refresh the nearest
 * station when it is unset or no longer valid. A no-op on an unstarted
 * component.
 */
export function reconsiderCaches(ctx: PriorityCtx): void {
  const ai = ctx.ai;
  if (!isStarted(ai)) return;
  clearCache(ai);
  const now = ctx.view.tick;
  if (now >= ltcacheEntry(ai, "expiryTick")) {
    resetLtcache(ai, ltcacheExpiry(now));
  }
  const station = ltcacheEntry(ai, "nearestStation");
  if (station <= 0 || !ctx.view.isValid(station)) {
    setLtcacheEntry(ai, "nearestStation", nearestStation(ctx));
  }
}

/**
 * `_reconsider` (`:199-227`): the caches, then the walk of the tree the
 * component names, then the chosen behaviour. Returns the walk (null when the
 * tree is unknown or every priority failed, which Oolite logs and ignores).
 */
export function reconsider(
  ctx: PriorityCtx,
  trees: PriorityTables["trees"],
): PriorityWalk | null {
  if (!isStarted(ctx.ai)) return null;
  reconsiderCaches(ctx);
  const treeId = readSlot(ctx.ai.params, "tree");
  if (treeId === null || !Object.hasOwn(trees, treeId)) return null;
  const list = trees[treeId];
  if (list === undefined) return null;
  const walk = walkPriorities(ctx, list);
  walk?.behaviour(ctx);
  return walk;
}

// ---------------------------------------------------------------------------
// The start and the module

/**
 * Oolite's start on a priority-built component: the constructor's state
 * (`:48-62`, only the script-side and shared state is reset; the engine-side
 * slots are kept), then the tree's start from `treeStarts` when the tree has
 * one. A no-op on any other component.
 */
export function startPriority(
  ctx: PriorityCtx,
  treeStarts: PriorityTables["treeStarts"],
): void {
  const ai = ctx.ai;
  if (!isPriorityBuilt(ai)) return;
  const treeId = readSlot(ai.params, "tree");
  writeConstructorState(ai, ltcacheExpiry(ctx.view.tick));
  if (treeId === null || !Object.hasOwn(treeStarts, treeId)) return;
  treeStarts[treeId]?.(ctx);
}

/**
 * The event entry over `tables` (plans 23-05 and 23-11). First the engine
 * effect of the event (`ENGINE_EFFECTS`, `applyEngineEffect`): the state
 * Oolite's engine writes at the event's site, written whether or not a
 * response then handles the event, and on a priority-built component that
 * has not started. Then the active set's id is read from `params.hs`, the
 * set's response id for `event.name` is looked up, and that response runs
 * with Oolite's arguments (`responseArguments`); a response id the table has
 * no function for does nothing. Only own keys count, so an inherited name
 * (`toString`, `__proto__`) is never a set, an event or a response.
 */
export function priorityOnEvent(
  tables: Pick<PriorityTables, "handlerSets" | "responses">,
): (ctx: AiContext, event: AiEvent) => void {
  const sets = tables.handlerSets;
  const responses = tables.responses;
  return (ctx, event) => {
    if (Object.hasOwn(ENGINE_EFFECTS, event.name))
      applyEngineEffect(ctx, event);
    const id: ParamValue | undefined = Object.hasOwn(ctx.ai.params, "hs")
      ? ctx.ai.params["hs"]
      : undefined;
    if (typeof id !== "string" || !Object.hasOwn(sets, id)) return;
    const set = sets[id];
    if (set === undefined || !Object.hasOwn(set, event.name)) return;
    const responseId = set[event.name];
    if (responseId === undefined || !Object.hasOwn(responses, responseId)) {
      return;
    }
    responses[responseId]?.(ctx, responseArguments(event));
  };
}

/** The think outcome of a started component whose walk selected nothing. */
const NO_BEHAVIOUR: AiThinkOutcome = Object.freeze({ kind: "noBehaviour" });

/**
 * The priority module over `tables` (round-3 R3-M2), frozen.
 *
 * `think`: on a component that is not priority-built, nothing but
 * `nextThinkTick = MAX_AI_TICK` (it never thinks again); on an unstarted one,
 * the start; otherwise the wake: the wake is cleared (`ShipEntity.m:2481`)
 * and `reconsider` runs. `nextThinkTick` is `MAX_AI_TICK` after every think.
 * A started component whose walk selected no behaviour (`reconsider` null:
 * every priority failed, or the tree is unknown) returns the `noBehaviour`
 * outcome, which the world step reports without dropping the module, as
 * Oolite logs "had all priorities fail" and carries on (`:212-216`; Phase
 * 26.1, D-12, D-16).
 * `onEvent`: `priorityOnEvent(tables)`. `drainAfterThink`: the events a think
 * posts are delivered before the next ship thinks, and the ship's own events
 * inline at the post (D-16, D-21; `src/sim/world/step.ts`).
 */
export function makePriorityAi(tables: PriorityTables): AiModule {
  return Object.freeze({
    think: (ctx: AiContext): AiThinkOutcome | undefined => {
      const ai = ctx.ai;
      let walk: PriorityWalk | null | undefined;
      if (isStarted(ai)) {
        ai.wakeTick = 0;
        walk = reconsider(ctx, tables.trees);
      } else if (isPriorityBuilt(ai)) {
        startPriority(ctx, tables.treeStarts);
      }
      ai.nextThinkTick = MAX_AI_TICK;
      return walk === null ? NO_BEHAVIOUR : undefined;
    },
    onEvent: priorityOnEvent(tables),
    drainAfterThink: true,
  });
}
