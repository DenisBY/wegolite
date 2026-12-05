// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Replaying one recorded `eval` entry of a fixture against a ported function
 * (Phase 23 plan 23-12), on top of plan 23-08's `replayEval`:
 *
 * - the tree the component names is the one whose constants
 *   (`TREE_CONSTANTS`) equal the entry's recorded `oolite_flag_*` parameters
 *   and `oolite_friendlyRoles`, so a condition reads the flags Oolite read;
 * - the ship's `oolite_intership` (its `cd` and `prole`) is rebuilt from the
 *   fixture's `intership` trace entries before the eval, and every ship that
 *   started before it holds a started component with its own, so
 *   `sharedParam` reads what Oolite's `leader.AIScript.oolite_intership` held;
 * - the scripted random stream starts at the ship's first draw after the
 *   entry;
 * - the view records every `threatAssessment` read, the engine call the
 *   oracle recorded in the eval's `calls`.
 *
 * The comparison helpers turn the packed state back into Oolite's names, so a
 * test compares the result, the draws, the parameter writes, the cache writes
 * and the engine reads with the oracle's own record.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";

import { TREE_CONSTANTS } from "../../../../src/sim/ai/priority/flags.js";
import {
  addDefenseTarget,
  cacheEntry,
  cachedOdds,
  clearDefenseTargets,
  cachedPosition,
  ltcacheEntry,
  readEntry,
  readSlot,
  setCargoDemand,
  setPlayerRole,
  witchspaceDestinationOf,
} from "../../../../src/sim/ai/priority/state.js";
import type { CargoDemandField } from "../../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiContext,
  AiModule,
} from "../../../../src/sim/ai/types.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type {
  AiFixture,
  AiValue,
  TraceEntry,
} from "../../../oracles/ai/schema.js";
import {
  fakeView,
  loadAiFixture,
  refId,
  replayEval,
  startedComponent,
} from "./replay.js";
import type { ReplayCall } from "./replay.js";

export type EvalEntry = Extract<TraceEntry, { type: "eval" }>;

/** A recorded eval with its position in the trace. */
export interface IndexedEval {
  readonly index: number;
  readonly entry: EvalEntry;
}

/**
 * The parameters a replay restores no slot for, because no function of plans
 * 23-12 and 23-14 reads them (their own port plans map them): the witchspace
 * entry time (plan 23-16), the waypoints and the lurk point; and the synthetic
 * parameters of the core scenarios. Plan 23-14 restores the witchspace
 * destination and wormhole (`restoreEntryState`).
 */
export const UNREAD_PARAMETERS: readonly string[] = Object.freeze([
  "oolite_witchspaceEntry",
  "oolite_waypoint",
  "oolite_waypoints",
  "oolite_waypointRange",
  "oolite_pirateLurk",
  "walker_count",
  "threat_odds",
  "threat_thinks",
]);

/** Every fixture id of the families under `tests/oracles/ai/fixtures/`. */
export function fixtureIds(families: readonly string[]): string[] {
  const root = join(process.cwd(), "tests/oracles/ai/fixtures");
  return families.flatMap((family) =>
    readdirSync(join(root, family))
      .filter((name) => name.endsWith(".json"))
      .map((name) => `${family}/${name.slice(0, -".json".length)}`)
      .sort(),
  );
}

/** The fixtures of `families`, loaded. */
export function loadFixtures(
  families: readonly string[],
): readonly AiFixture[] {
  return fixtureIds(families).map((id) => loadAiFixture(id));
}

/** The recorded evals of `fn`, in trace order. */
export function evalsOf(fixture: AiFixture, fn: string): IndexedEval[] {
  const found: IndexedEval[] = [];
  fixture.trace.forEach((entry, index) => {
    if (entry.type === "eval" && entry.fn === fn) found.push({ index, entry });
  });
  return found;
}

/**
 * The tree id whose constants equal the entry's recorded flags and friendly
 * roles; "replay" (no constants) when it records none. Throws for a set no
 * tree has, so a replay never runs on flags it cannot read.
 */
export function treeForEntry(entry: EvalEntry): string {
  const parameters = entry.entry.parameters;
  const flags = Object.entries(parameters)
    .filter(
      ([name, value]) => name.startsWith("oolite_flag_") && value === true,
    )
    .map(([name]) => name.slice("oolite_flag_".length))
    .sort();
  const roles = parameters["oolite_friendlyRoles"];
  const friendly = Array.isArray(roles) ? roles.map(String) : null;
  if (flags.length === 0 && friendly === null) return "replay";
  for (const [tree, constants] of Object.entries(TREE_CONSTANTS)) {
    const same =
      JSON.stringify([...constants.flags].sort()) === JSON.stringify(flags) &&
      JSON.stringify(constants.friendlyRoles) === JSON.stringify(friendly);
    if (same) return tree;
  }
  throw new Error(
    `treeForEntry: no tree has the flags ${flags.join(",")} and friendly roles ${JSON.stringify(friendly)}`,
  );
}

/** The index of `ship`'s first scripted draw after the trace position `index`. */
export function drawIndexAt(
  fixture: AiFixture,
  index: number,
  ship: number,
): number {
  return fixture.trace
    .slice(0, index)
    .filter((e) => e.type === "draw" && e.ship === ship).length;
}

/** The ships whose AI started before the trace position `index`. */
function startedBefore(fixture: AiFixture, index: number): number[] {
  return fixture.trace
    .slice(0, index)
    .flatMap((e) => (e.type === "start" ? [e.ship] : []));
}

const CD_FIELDS: readonly CargoDemandField[] = [
  "cargodemand",
  "cargodemanded",
  "cargodemandmet",
  "cargodemandpaid",
];

/** Apply `owner`'s recorded `oolite_intership` writes before `index` to `ai`. */
export function applyIntership(
  fixture: AiFixture,
  index: number,
  owner: number,
  ai: AiComponent,
): void {
  for (const e of fixture.trace.slice(0, index)) {
    if (e.type !== "intership" || e.ship !== owner) continue;
    if (e.key === "oolite_player_role") {
      setPlayerRole(ai, typeof e.value === "string" ? e.value : null);
      continue;
    }
    const field = CD_FIELDS.find((f) => f === e.key);
    if (field === undefined) {
      throw new Error(`applyIntership: no packed field for ${e.key}`);
    }
    const value =
      e.value === null
        ? -1
        : typeof e.value === "boolean"
          ? e.value
            ? 1
            : 0
          : typeof e.value === "number"
            ? e.value
            : -1;
    setCargoDemand(ai, field, value);
  }
}

/** A ship's engine-side target, defense targets and escorts as the trace left them. */
interface EngineSide {
  target: number | null;
  defenseTargets: number[];
  escorts: number[];
}

/**
 * Every ship's target, defense targets and escorts just before the trace
 * position `index`: the facts, then, in trace order, the scenario's fact
 * changes (each at the start of its tick) and the script's writes the oracle
 * recorded (`ship.target = x`, whose clear also drops the target from the
 * defense targets, `noteLostTarget`; `addDefenseTarget`,
 * `removeDefenseTarget`, `clearDefenseTargets`; `dockEscorts`, which leaves
 * the ship with no escorts, `ShipEntity.m:12104-12136`), as the oracle's stub
 * engine applies them (`tools/ai-harness/ai-host.ts`).
 */
export function engineSideAt(
  fixture: AiFixture,
  index: number,
  tick: number,
): Map<number, EngineSide> {
  const sides = new Map<number, EngineSide>();
  for (const s of fixture.facts.ships) {
    sides.set(s.id, {
      target: s.target,
      defenseTargets: [...s.defenseTargets],
      escorts: [...s.escorts],
    });
  }
  const changes = [...fixture.changes].sort((a, b) => a.tick - b.tick);
  let next = 0;
  const applyChangesTo = (until: number): void => {
    while (
      next < changes.length &&
      (changes[next]?.tick ?? Infinity) <= until
    ) {
      const change = changes[next];
      next += 1;
      const side = change === undefined ? undefined : sides.get(change.ship);
      if (change === undefined || side === undefined) continue;
      if (change.target !== undefined) side.target = change.target;
      if (change.defenseTargets !== undefined) {
        side.defenseTargets = [...change.defenseTargets];
      }
      if (change.escorts !== undefined) side.escorts = [...change.escorts];
    }
  };
  for (const e of fixture.trace.slice(0, index)) {
    if ("tick" in e) applyChangesTo(e.tick);
    if (e.type === "set" && e.member === "target" && e.on === undefined) {
      const side = sides.get(e.ship);
      if (side === undefined) continue;
      const target = refId(e.value);
      if (target === 0) {
        const lost = side.target;
        side.defenseTargets = side.defenseTargets.filter((t) => t !== lost);
        side.target = null;
      } else if (target !== e.ship) {
        side.target = target;
      }
    }
    if (e.type === "call" && e.on === undefined) {
      const side = sides.get(e.ship);
      if (side === undefined) continue;
      const arg = refId(e.args[0]);
      if (e.member === "addDefenseTarget" && arg !== 0) {
        if (!side.defenseTargets.includes(arg)) side.defenseTargets.push(arg);
      } else if (e.member === "removeDefenseTarget") {
        side.defenseTargets = side.defenseTargets.filter((t) => t !== arg);
      } else if (e.member === "clearDefenseTargets") {
        side.defenseTargets = [];
      } else if (e.member === "dockEscorts") {
        side.escorts = [];
      } else if (e.member === "offerToEscort" && e.returned === true) {
        // An accepted offer puts the ship in the mother's escort group.
        const mother = sides.get(arg);
        if (mother !== undefined && !mother.escorts.includes(e.ship)) {
          mother.escorts.push(e.ship);
        }
      }
    }
  }
  applyChangesTo(tick);
  return sides;
}

/** `fixture` with every ship's engine side at `index` appended as a fact change at `tick`. */
function withEngineSide(
  fixture: AiFixture,
  index: number,
  tick: number,
): AiFixture {
  const sides = engineSideAt(fixture, index, tick);
  const extra = [...sides].map(([ship, side]) => ({
    tick,
    ship,
    target: side.target,
    defenseTargets: [...side.defenseTargets],
    escorts: [...side.escorts],
  }));
  return { ...fixture, changes: [...fixture.changes, ...extra] };
}

/** One recorded view read of `threatAssessment`. */
export interface ThreatRead {
  readonly id: EntityId;
  readonly full: boolean;
}

/** A view that records every `threatAssessment` read into `reads`. */
export function recordingView(view: WorldView, reads: ThreatRead[]): WorldView {
  return {
    ...view,
    threatAssessment: (id, full) => {
      reads.push({ id, full });
      return view.threatAssessment(id, full);
    },
  };
}

/** What one recorded eval replayed to. */
export interface RecordedReplay<T> {
  readonly result: T;
  readonly draws: readonly number[];
  readonly threatReads: readonly ThreatRead[];
  readonly calls: readonly ReplayCall[];
  readonly before: OoliteState;
  readonly after: OoliteState;
  readonly ai: AiComponent;
}

export interface ReplayOptions {
  /** Synthetic parameters of the scenario, beyond `UNREAD_PARAMETERS`. */
  readonly skip?: readonly string[];
  /** Arrange the component after the restore (before the function runs). */
  readonly arrange?: (ai: AiComponent) => void;
  /**
   * The tree id, for an entry whose constants no ported tree has yet (a
   * pirate's); default `treeForEntry`.
   */
  readonly tree?: string;
  /**
   * Wrap the replay's view (plan 23-14: to record or forbid a read), applied
   * over the view that records the threat reads.
   */
  readonly wrapView?: (view: WorldView) => WorldView;
  /**
   * Plan 23-22: the module whose `onEvent` receives the self-addressed events
   * the oracle delivered nested in a control call, on the replayed context
   * (the wrapped view and control), as plan 23-11's inline sink does.
   */
  readonly module?: AiModule;
  /** Plan 23-22: match `setTarget` calls against the recorded target sets (`recordingControl`). */
  readonly targetSets?: boolean;
  /** Plan 23-22: wrap the replay's control, over the recording one. */
  readonly wrapControl?: (ctl: ShipControl) => ShipControl;
  /**
   * Plan 23-20: take the nested self-addressed events of a control call only
   * from after the replayed eval's own trace entry (`RecordingOptions.nestedFrom`).
   */
  readonly nestedFromEval?: boolean;
}

/**
 * Replay the recorded eval `at` of `fixture` through `fn`: the entry's state
 * restored on the component of its tree, the intership state rebuilt, the
 * scripted draws from the eval's first, a view over every started ship's
 * component that records the threat reads.
 */
export function replayRecorded<T>(
  fixture: AiFixture,
  at: IndexedEval,
  fn: (ctx: AiContext) => T,
  options: ReplayOptions = {},
): RecordedReplay<T> {
  const { entry } = at;
  const shaped = withEngineSide(fixture, at.index, entry.tick);
  const ownDefense =
    engineSideAt(fixture, at.index, entry.tick).get(entry.ship)
      ?.defenseTargets ?? [];
  const components = new Map<EntityId, AiComponent>();
  for (const ship of startedBefore(fixture, at.index)) {
    if (ship === entry.ship) continue;
    const other = startedComponent("replay", entry.tick);
    applyIntership(fixture, at.index, ship, other);
    components.set(ship, other);
  }
  const threatReads: ThreatRead[] = [];
  let before: OoliteState | undefined;
  // Plan 23-22: nested events go to the module on the replayed context.
  let replayed: AiContext | undefined;
  const nestedModule = options.module;
  const deliverTo: AiModule | undefined =
    nestedModule === undefined
      ? undefined
      : {
          think: () => undefined,
          onEvent: (_ctx, event) => {
            if (replayed !== undefined) {
              nestedModule.onEvent?.(replayed, event);
            }
          },
        };
  const run = replayEval(
    shaped,
    {
      kind: "eval",
      entry,
      skip: [...UNREAD_PARAMETERS, ...(options.skip ?? [])],
      drawFrom: drawIndexAt(fixture, at.index, entry.ship),
      tree: options.tree ?? treeForEntry(entry),
    },
    (ctx) => {
      applyIntership(fixture, at.index, entry.ship, ctx.ai);
      // `restoreEntryState` wrote the controller's role over the intership's:
      // they are the same value whenever the entry records one.
      if (entry.entry.playerRole !== undefined) {
        setPlayerRole(ctx.ai, entry.entry.playerRole);
      }
      components.set(entry.ship, ctx.ai);
      const recording = recordingView(
        fakeView(shaped, entry.tick, components),
        threatReads,
      );
      const view = options.wrapView?.(recording) ?? recording;
      clearDefenseTargets(ctx.ai);
      for (const id of ownDefense) {
        addDefenseTarget(ctx.ai, id, (other) => view.isValid(other));
      }
      options.arrange?.(ctx.ai);
      before = oolitePark(ctx.ai);
      const ctl = options.wrapControl?.(ctx.ctl) ?? ctx.ctl;
      replayed = { ...ctx, view, ctl };
      return fn(replayed);
    },
    deliverTo,
    {
      targetSets: options.targetSets === true,
      ...(options.nestedFromEval === true ? { nestedFrom: at.index } : {}),
    },
  );
  return {
    result: run.result,
    draws: run.draws,
    threatReads,
    calls: run.calls,
    before: before ?? oolitePark(run.ai),
    after: oolitePark(run.ai),
    ai: run.ai,
  };
}

// ---------------------------------------------------------------------------
// The packed state under Oolite's names

/** A decoded value: a reference as its id, a flag, a number, a vector or unset. */
export type OoliteValue = number | boolean | readonly number[] | null;

/** The state a plan 23-12 function reads or writes, under Oolite's names. */
export type OoliteState = Readonly<Record<string, OoliteValue>>;

function ref(id: number): number | null {
  return id === 0 ? null : id;
}

function flagOrNull(value: number): boolean | null {
  return value === -1 ? null : value === 1;
}

function numberOrNull(value: number): number | null {
  return value === -1 ? null : value;
}

/** The parameters, `__cache` and `__ltcache` entries of plans 23-12, 23-14 and 23-16, decoded. */
export function oolitePark(ai: AiComponent): OoliteState {
  const position = cachedPosition(ai);
  const ff = readSlot(ai.params, "ff");
  const scan = readSlot(ai.params, "scan");
  const cscd = readSlot(ai.params, "cscd");
  // Plan 23-16: the witchspace destination (`ws` index 1; review finding F3
  // keeps Oolite's null and its explicit -1 apart).
  const wsDestination = witchspaceDestinationOf(
    readSlot(ai.params, "ws")?.[1] ?? -1,
  );
  return {
    oolite_witchspaceDestination: wsDestination,
    oolite_dockingStation: ref(readEntry(ai, "dockingStation")),
    oolite_lastFleeing: ref(readEntry(ai, "lastFleeing")),
    oolite_lastAssist: ref(readEntry(ai, "lastAssist")),
    oolite_scanResultSpecific: ref(readEntry(ai, "scanResultSpecific")),
    oolite_selectedStation: ref(readSlot(ai.params, "stn") ?? 0),
    oolite_playerFriendlyFireAlready: ff,
    oolite_scanResults: scan,
    oolite_cascadeDetected: cscd,
    "__cache.oolite_conditionInCombat": flagOrNull(
      cacheEntry(ai, "conditionInCombat"),
    ),
    "__cache.oolite_oddsAssessment": cachedOdds(ai),
    "__cache.oolite_friendlyStationExists": flagOrNull(
      cacheEntry(ai, "friendlyStationExists"),
    ),
    "__cache.oolite_position":
      position === null ? null : [position.x, position.y, position.z],
    "__ltcache.oolite_cruiseSpeed": numberOrNull(
      ltcacheEntry(ai, "cruiseSpeed"),
    ),
    "__ltcache.oolite_fineThreshold": numberOrNull(
      ltcacheEntry(ai, "fineThreshold"),
    ),
    "__ltcache.oolite_shipInRoleCategory": numberOrNull(
      ltcacheEntry(ai, "shipInRoleCategory"),
    ),
    "__ltcache.oolite_conditionCargoIsProfitableHere": flagOrNull(
      ltcacheEntry(ai, "conditionCargoIsProfitableHere"),
    ),
    // Plan 23.1-07: the supplies conditions' long-term cache.
    "__ltcache.oolite_conditionSuppliesLow": flagOrNull(
      ltcacheEntry(ai, "conditionSuppliesLow"),
    ),
  };
}

/** A recorded value as `oolitePark` decodes it. */
export function decodeRecorded(value: AiValue): OoliteValue {
  if (value === null || typeof value === "number") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    throw new Error(
      `decodeRecorded: a string (${value}) is no plan 23-12 value`,
    );
  }
  if (Array.isArray(value)) return value.map((v) => refId(v));
  if ("ref" in value) return refId(value);
  if ("v" in value) return [...value.v];
  if ("u" in value) return null;
  if ("num" in value) return value.num === "-0" ? -0 : Number(value.num);
  throw new Error(`decodeRecorded: no decoding for ${JSON.stringify(value)}`);
}

/**
 * The state after the eval as the oracle recorded it: `before` with the
 * eval's parameter writes applied in order. A write of a parameter
 * `oolitePark` does not decode throws.
 */
export function expectedAfter(
  before: OoliteState,
  entry: EvalEntry,
): OoliteState {
  const next: Record<string, OoliteValue> = { ...before };
  for (const write of entry.params) {
    if (!Object.hasOwn(next, write.key)) {
      throw new Error(`expectedAfter: ${write.key} is not decoded`);
    }
    next[write.key] = decodeRecorded(write.value);
  }
  return next;
}

/** The parameter part of a decoded state (no cache entries). */
export function parametersOf(state: OoliteState): OoliteState {
  return Object.fromEntries(
    Object.entries(state).filter(([name]) => !name.startsWith("__")),
  );
}

/**
 * The cache entries a replay wrote (decoded keys whose value changed from
 * `before`), for comparison with the next behaviour eval's entry.
 */
export function cacheWrites(
  before: OoliteState,
  after: OoliteState,
): Record<string, OoliteValue> {
  const writes: Record<string, OoliteValue> = {};
  for (const [name, value] of Object.entries(after)) {
    if (!name.startsWith("__")) continue;
    if (JSON.stringify(value) !== JSON.stringify(before[name])) {
      writes[name] = value;
    }
  }
  return writes;
}

/**
 * The cache entries of a recorded eval entry under the decoded names, for the
 * keys `names` lists; a key the entry does not hold is null.
 */
export function recordedCache(
  entry: EvalEntry,
  names: readonly string[],
): Record<string, OoliteValue> {
  const out: Record<string, OoliteValue> = {};
  for (const name of names) {
    const [store, key] = name.split(".");
    const source =
      store === "__cache" ? entry.entry.cache : entry.entry.ltcache;
    const value = key === undefined ? undefined : source[key];
    out[name] = value === undefined ? null : decodeRecorded(value);
  }
  return out;
}

/**
 * The next behaviour eval of the same ship at the same tick after `index`: its
 * entry holds every cache entry the walk wrote before it.
 */
export function nextBehaviourEval(
  fixture: AiFixture,
  at: IndexedEval,
): EvalEntry | undefined {
  for (const e of fixture.trace.slice(at.index + 1)) {
    if (e.type === "wake" && e.ship === at.entry.ship) return undefined;
    if (
      e.type === "eval" &&
      e.ship === at.entry.ship &&
      e.tick === at.entry.tick &&
      e.kind === "behaviour"
    ) {
      return e;
    }
    if ("tick" in e && e.tick > at.entry.tick) return undefined;
  }
  return undefined;
}

/** The recorded `threatAssessment` engine calls of an eval, in order. */
export function recordedThreatReads(entry: EvalEntry): ThreatRead[] {
  return entry.calls
    .filter((c) => c.member === "threatAssessment")
    .map((c) => ({ id: c.ship, full: c.args[0] === true }));
}

/** The control calls a recorded eval made that a condition can make (comms and target writes). */
export function recordedControlCalls(entry: EvalEntry): string[] {
  const calls = entry.calls
    .filter((c) => c.member === "commsMessage")
    .map((c) => `commsMessage ${JSON.stringify(c.args[0] ?? null)}`);
  const sets = entry.sets
    .filter((s) => s.member === "target")
    .map((s) => `setTarget ${String(refId(s.value))}`);
  return [...calls, ...sets];
}

/** The replay's control calls in the same notation (`[key]` for a comms template). */
export function replayedControlCalls(calls: readonly ReplayCall[]): string[] {
  return calls.flatMap((c) => {
    if (c.member === "commsMessage") {
      return [`commsMessage ${JSON.stringify(`[${String(c.args[1])}]`)}`];
    }
    if (c.member === "setTarget") return [`setTarget ${String(c.args[1])}`];
    return [];
  });
}
