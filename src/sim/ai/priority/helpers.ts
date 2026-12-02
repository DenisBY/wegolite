// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The engine helpers of the priority AI that the trader and escort reach
 * (AI-02, AI-03; Phase 23 plan 23-12): `oolite-priorityai.js:594-1406` (pin
 * 7437f22) ported function by function, each under its Oolite name in
 * `HELPERS`.
 *
 * - **Draws.** Every `Math.random()` is `ctx.random()` at the same program
 *   point and short-circuit position (pattern 2): the scan offset (`:705`),
 *   the player-role picks (`:1184`, `:1200`), the friendly-fire forgiveness
 *   (`:998`).
 * - **Facts.** Every fact is read through the view at the call (plans 23-04,
 *   23-34, 23-38). Oolite's `ship.X` for a ship id is read by the small
 *   readers below, which answer for the player through the view's player
 *   members (its ident target, its legal status), since `WorldView.ship`
 *   answers for dynamic entities only.
 * - **Groups.** Oolite's `ship.group` is the ship's group record (`groupId`,
 *   0 for none; its members `groupMembers`, its leader `groupLeader`, which
 *   reads a dead or retired leader as none, the weak reference of
 *   `OOShipGroup.m:146-156`). Oolite's `ship.escortGroup` always exists
 *   (`ShipEntity.m:5991-5999` makes it on the first read with the ship as its
 *   leader and member): the ship, then its escorts (`escortsOf`). It is the
 *   same group as `ship.group` exactly when the ship founded its group
 *   (`groupId` is its own id), the rule of `src/sim/world/requests.ts`.
 * - **Status.** Oolite's `ship.status` is `STATUS_IN_FLIGHT` for every live
 *   ship the AI can see in Phase 23: a docked, dead or jumped ship is retired,
 *   no production code launches an NPC before Phase 25 (plan 23-18's launch
 *   has only a Vitest consumer) and no ship arrives through witchspace with an
 *   exit status. `STATUS_LAUNCHING` and `STATUS_EXITING_WITCHSPACE` are
 *   therefore never read here (todo
 *   `2026-12-02-ai-ship-status-launching-and-exiting.md`, with its tripwire).
 * - **The write-through rule** (round-2 R2-M7, `state.ts`): no decoded state
 *   or slot value is held across a `ctx.ctl` call; slots are read where they
 *   are used and written at once.
 *
 * Upstream quirks are ported, not fixed, and commented where they sit: the
 * constructor's undefined `this.playerRole` (`:63`, plan 23-08's
 * `playerRoleKnown`), `oddsAssessment`'s cache test on truthiness (`:1080`).
 */

import { length, sub } from "../../math.js";
import type { Vec3 } from "../../math.js";
import type { EntityId, ScanClass } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { StationAllegiance } from "../../world/view.js";
import type { AiContext } from "../types.js";
import {
  distance,
  getParameter,
  reconsiderIn,
  setParameter,
} from "./engine.js";
import { treeFlag } from "./flags.js";
import {
  cacheEntry,
  cachedOdds,
  ltcacheEntry,
  playerRole,
  playerRoleKnown,
  readEntry,
  setCacheEntry,
  setCachedOdds,
  setLtcacheEntry,
  setPlayerRole,
  setPlayerRoleKnown,
  wormholeTargetUntil,
  writeEntry,
} from "./state.js";

/** Oolite's `ship.scannerRange` (`SCANNER_MAX_RANGE`, `ShipEntity.h`): 25600 m. */
export const SCANNER_RANGE = 25600;

/** A scan predicate (`checkScannerWithPredicate`'s `predicate.call(this, s)`). */
export type ScanPredicate = (ctx: AiContext, ship: EntityId) => boolean;

/** Oolite's `ship.status` as the AI reads it (see the module header). */
export type ShipStatus = "STATUS_IN_FLIGHT" | "STATUS_DEAD";

// ---------------------------------------------------------------------------
// Facts of one ship, as Oolite's `ship.X` reads them

/** `ship.isPlayer`. */
export function isPlayer(ctx: AiContext, id: EntityId): boolean {
  return id !== NO_ENTITY && id === ctx.view.playerId;
}

/** JS truthiness of a body: `id` names a body the view can see. */
function exists(ctx: AiContext, id: EntityId): boolean {
  return id !== NO_ENTITY && ctx.view.isValid(id);
}

/** `ship.isStation`. */
export function isStation(ctx: AiContext, id: EntityId): boolean {
  return ctx.view.body(id)?.kind === "station";
}

/** `ship.scanClass`; undefined for no body. */
export function scanClassOf(
  ctx: AiContext,
  id: EntityId,
): ScanClass | undefined {
  return ctx.view.body(id)?.scanClass;
}

/** `ship.position`; undefined for no body. */
function positionOf(ctx: AiContext, id: EntityId): Vec3 | undefined {
  return ctx.view.body(id)?.position;
}

/** `ship.bounty` (the player's legal status, `PlayerEntity.m`); 0 for anything else. */
export function bountyOf(ctx: AiContext, id: EntityId): number {
  if (isPlayer(ctx, id)) return ctx.view.playerStanding().legalStatus;
  return ctx.view.ship(id)?.bounty ?? 0;
}

/**
 * `ship.target`, Oolite's weak `primaryTarget`: the ship's target while it is
 * a valid body other than itself, the player's ident-locked target for the
 * player (`PlayerEntity.m:3739-3746`), none for anything else.
 */
export function targetOf(ctx: AiContext, id: EntityId): EntityId {
  const target = isPlayer(ctx, id)
    ? ctx.view.playerIdentTarget()
    : (ctx.view.ship(id)?.targetId ?? NO_ENTITY);
  return target !== id && exists(ctx, target) ? target : NO_ENTITY;
}

/**
 * Whether the actor's `this.ship.target` is a wormhole: no valid ship target
 * and a held wormhole that has not collapsed (plan 23-08's
 * `wormholeTargetUntil`; `WormholeEntity.m:615-618`).
 */
export function targetIsWormhole(ctx: AiContext): boolean {
  return (
    targetOf(ctx, ctx.self) === NO_ENTITY &&
    wormholeTargetUntil(ctx.ai) > ctx.view.tick
  );
}

/** `ship.group`: the group id, 0 for none (the player never has one). */
export function groupOf(ctx: AiContext, id: EntityId): EntityId {
  return ctx.view.ship(id)?.groupId ?? NO_ENTITY;
}

/** `group.leader`: none for no group or a dead leader. */
export function leaderOf(ctx: AiContext, group: EntityId): EntityId {
  return group === NO_ENTITY ? NO_ENTITY : ctx.view.groupLeader(group);
}

/** `group.ships`, in the group's order. */
export function groupShips(
  ctx: AiContext,
  group: EntityId,
): readonly EntityId[] {
  return group === NO_ENTITY ? [] : ctx.view.groupMembers(group);
}

/** `ship.escortGroup.ships`: the ship, then its escorts (see the module header). */
export function escortGroupShips(
  ctx: AiContext,
  id: EntityId,
): readonly EntityId[] {
  return [id, ...ctx.view.escortsOf(id)];
}

/** Whether `ship.escortGroup` is not `ship.group` (the ship did not found its group). */
export function hasSeparateEscortGroup(ctx: AiContext, id: EntityId): boolean {
  return groupOf(ctx, id) !== id;
}

/** `ship.status` (see the module header). */
export function statusOf(ctx: AiContext, id: EntityId): ShipStatus {
  return exists(ctx, id) ? "STATUS_IN_FLIGHT" : "STATUS_DEAD";
}

/** The distance between two bodies' live positions (`a.position.distanceTo(b)`); Infinity without both. */
function liveDistance(ctx: AiContext, a: EntityId, b: EntityId): number {
  const pa = positionOf(ctx, a);
  const pb = positionOf(ctx, b);
  if (pa === undefined || pb === undefined) return Infinity;
  return length(sub(pa, pb));
}

/** JS truthiness of a number. */
function truthy(value: number): boolean {
  return value !== 0 && !Number.isNaN(value);
}

/** A packed flag or id entry as JS truthiness: -1 (unset) and 0 are falsy. */
function packedTruthy(value: number): boolean {
  return value !== -1 && truthy(value);
}

// ---------------------------------------------------------------------------
// The helpers

/**
 * `checkScannerWithPredicate(predicate)` (`:689-728`) over the persistent
 * scan (`oolite_scanResults`, the `scan` slot, plan 23-08):
 *
 * - false without a scan (`:692-695`);
 * - the current target first, when it matches (`:697-701`; a held wormhole
 *   matches no predicate here, it has none of a ship's properties);
 * - else one draw for the offset (`:705`, taken even for an empty scan) and
 *   the scan walked from it; the first match is kept in
 *   `oolite_scanResultSpecific` (`:713-716`). A dead id never matches (its
 *   view facts are gone). Oolite's `STATUS_EXITING_WITCHSPACE` skip
 *   (`:710-722`) never applies (see the module header).
 */
export function checkScannerWithPredicate(
  ctx: AiContext,
  predicate: ScanPredicate,
): boolean {
  const scan = getParameter(ctx, "scan");
  if (scan === null) return false;
  const target = targetOf(ctx, ctx.self);
  if (target !== NO_ENTITY && predicate(ctx, target)) {
    writeEntry(ctx.ai, "scanResultSpecific", target);
    return true;
  }
  const sl = scan.length;
  const offset = Math.floor(ctx.random() * sl);
  for (let i = 0; i < sl; i += 1) {
    const io = (i + offset) % sl;
    const ship = scan[io] ?? NO_ENTITY;
    if (!exists(ctx, ship) || !predicate(ctx, ship)) continue;
    if (statusOf(ctx, ship) === "STATUS_IN_FLIGHT") {
      writeEntry(ctx.ai, "scanResultSpecific", ship);
      return true;
    }
    // Something is coming out of witchspace; reconsider sooner (:718-721).
    reconsiderIn(ctx, 5);
  }
  return false;
}

/**
 * `fineThreshold()` (`:838-845`): `50 - government * 6`, kept in `__ltcache`
 * (a set value is never 0: the largest government is 7). Government 0 when
 * the view has no system facts (only a hand-built test view lacks them).
 */
export function fineThreshold(ctx: AiContext): number {
  const cached = ltcacheEntry(ctx.ai, "fineThreshold");
  if (packedTruthy(cached)) return cached;
  const government = ctx.view.systemInfo()?.government ?? 0;
  const threshold = 50 - government * 6;
  setLtcacheEntry(ctx.ai, "fineThreshold", threshold);
  return threshold;
}

/**
 * `stationAllegiance(station)` (`:1332-1378`), which the view derives
 * (`WorldView.stationAllegiance`); "neutral" for a body the view answers
 * nothing for. Only stations reach it in the trader and escort trees.
 */
export function stationAllegiance(
  ctx: AiContext,
  station: EntityId,
): StationAllegiance {
  return ctx.view.stationAllegiance(station) ?? "neutral";
}

/** `ship.isPirate` (`ShipEntity.m:6348-6351`): the primary role is in `oolite-pirate`. */
function isPirate(ctx: AiContext, id: EntityId): boolean {
  return ctx.view.shipInRoleCategory(id, "oolite-pirate");
}

/** `this.playerRole`: the assessed role, undefined (null) until plan 23-08's flag is set. */
function controllerPlayerRole(ctx: AiContext): string | null {
  return playerRoleKnown(ctx.ai) ? playerRole(ctx.ai) : null;
}

/**
 * `playerRoleAssessment()` (`:1170-1205`, D8, D-23). A grouped ship whose
 * group leader's AI has started (`leader.AIScript.oolite_intership`, read
 * through `sharedParam(leader, "prole")`, `undefined` until then) takes the
 * leader's role, first making the leader pick one with a draw at `:1184` when
 * it has none and writing it into the leader field by field
 * (`writeShared(..., "prole", "role", ...)`; the actor's own field when it
 * leads), then keeps it as its own. Any other ship keeps its own role, or
 * picks one with a draw at `:1200`. `this.playerRole` then holds the role
 * (plan 23-08's `playerRoleKnown`). The constructor's call (`:63`) stores the
 * function's undefined return instead; the tree starts set the flag back
 * (plans 23-23 and 23-33).
 */
export function playerRoleAssessment(ctx: AiContext): void {
  const weights = ctx.view.playerRoleWeights();
  const pick = (): string =>
    weights[Math.floor(ctx.random() * weights.length)] ?? "";
  const leader = leaderOf(ctx, groupOf(ctx, ctx.self));
  const leaderRole =
    leader === NO_ENTITY ? undefined : ctx.view.sharedParam(leader, "prole");
  if (leaderRole !== undefined) {
    let role = leaderRole;
    if (role === null) {
      // The leader has not decided: make it decide (`:1182-1185`).
      role = pick();
      if (leader === ctx.self) {
        setPlayerRole(ctx.ai, role);
      } else {
        ctx.ctl.writeShared(ctx.self, leader, "prole", "role", role);
      }
    }
    // Save the leader's decision (`:1186-1188`).
    setPlayerRole(ctx.ai, role);
  } else if (playerRole(ctx.ai) === null) {
    // No decision yet: pick one and save it (`:1200-1201`); else keep it.
    setPlayerRole(ctx.ai, pick());
  }
  // `this.playerRole = role` (`:1204`): the role is the ship's own `prole`.
  setPlayerRoleKnown(ctx.ai, true);
}

/**
 * `shipInRoleCategory(ship, category)` (`:1310-1329`). For the player, the
 * first call in a long-term cache period re-assesses the player's role
 * (`:1316-1322`), then `Ship.roleIsInCategory(this.playerRole, category)`
 * (`view.roleInCategory`, plan 23-38, with "" while `this.playerRole` is
 * undefined, which no category lists, as Oolite's nil role). For an NPC, its
 * primary role (`view.shipInRoleCategory`).
 */
export function shipInRoleCategory(
  ctx: AiContext,
  ship: EntityId,
  category: string,
): boolean {
  if (isPlayer(ctx, ship)) {
    if (ltcacheEntry(ctx.ai, "shipInRoleCategory") === -1) {
      setLtcacheEntry(ctx.ai, "shipInRoleCategory", 1);
      playerRoleAssessment(ctx);
    }
    return ctx.view.roleInCategory(controllerPlayerRole(ctx) ?? "", category);
  }
  return ctx.view.shipInRoleCategory(ship, category);
}

/**
 * `hostileStation(station)` (`:941-984`): not hostile when it is no valid
 * body; unless it is the home station, hostile by its allegiance against the
 * actor (Thargoid lines, a hunter station and a bounty, a GalCop station and a
 * bounty over `fineThreshold` or a pirate, a pirate station and a clean or
 * pirate-victim ship, a restricted station); else only while it targets the
 * actor with a hostile target.
 */
export function hostileStation(ctx: AiContext, station: EntityId): boolean {
  if (!exists(ctx, station)) return false;
  const self = ctx.self;
  if (station !== ltcacheEntry(ctx.ai, "homeStation")) {
    const allegiance = stationAllegiance(ctx, station);
    const thargoid = scanClassOf(ctx, self) === "CLASS_THARGOID";
    if (allegiance === "thargoid" && !thargoid) return true;
    if (allegiance !== "thargoid" && thargoid) return true;
    const bounty = bountyOf(ctx, self);
    if (allegiance === "hunter" && bounty > 0) return true;
    if (
      allegiance === "galcop" &&
      (bounty > fineThreshold(ctx) || isPirate(ctx, self))
    ) {
      return true;
    }
    if (
      allegiance === "pirate" &&
      (bounty === 0 || shipInRoleCategory(ctx, self, "oolite-pirate-victim"))
    ) {
      return true;
    }
    // Oolite's "restricted" allegiance (:979-982) is not one the view derives.
  }
  return targetOf(ctx, station) === self && ctx.view.hasHostileTarget(station);
}

/**
 * `threatAssessment(ship, full)` (`:1380-1394`): 1 for a station when the
 * tree fights near hostile stations; else the engine's assessment
 * (`view.threatAssessment`, plan 23-38: `ShipThreatAssessment`, 0 for no
 * ship), plus, for a quick assessment of the player below red alert while
 * `this.playerRole` is not `player-unknown`, `player.score ^ 0.33 / 10`
 * (round-2 R2-M6). `this.playerRole` is undefined after the constructor
 * (`:63`), so the term counts until the first `shipInRoleCategory(player)`.
 */
export function threatAssessment(
  ctx: AiContext,
  ship: EntityId,
  full: boolean,
): number {
  if (isStation(ctx, ship) && treeFlag(ctx, "fightsNearHostileStations")) {
    return 1;
  }
  let ta = ctx.view.threatAssessment(ship, full);
  if (
    !full &&
    isPlayer(ctx, ship) &&
    ctx.view.alertCondition(ship) < 3 &&
    controllerPlayerRole(ctx) !== "player-unknown"
  ) {
    ta += Math.pow(ctx.view.playerScore(), 0.33) / 10;
  }
  return ta;
}

/**
 * The `us` sum of `oddsAssessment` over `ships` (`:1094-1131`): each ship
 * but the actor whose live position is within the scanner range of the
 * target, full assessment, last first.
 */
function ourThreat(
  ctx: AiContext,
  ships: readonly EntityId[],
  target: EntityId,
): number {
  let us = 0;
  for (let i = ships.length - 1; i >= 0; i -= 1) {
    const ship = ships[i] ?? NO_ENTITY;
    if (ship !== ctx.self && liveDistance(ctx, ship, target) < SCANNER_RANGE) {
      us += threatAssessment(ctx, ship, true);
    }
  }
  return us;
}

/**
 * The `them` sum over `ships` (`:1139-1163`): each ship but the target
 * within the scanner range of the actor's cached position, last first.
 */
function theirThreat(
  ctx: AiContext,
  ships: readonly EntityId[],
  target: EntityId,
  full: boolean,
): number {
  let them = 0;
  for (let i = ships.length - 1; i >= 0; i -= 1) {
    const ship = ships[i] ?? NO_ENTITY;
    if (ship !== target && distance(ctx, ship) < SCANNER_RANGE) {
      them += threatAssessment(ctx, ship, full);
    }
  }
  return them;
}

/**
 * `oddsAssessment()` (`:1078-1169`): the actor's side over the target's,
 * cached in `__cache` for the think.
 *
 * - A cached value counts only when truthy (`:1080`, an upstream quirk: a
 *   cached 0 or NaN is computed again).
 * - 10 without a target. A held wormhole counts as no target here, where
 *   Oolite would assess it as a non-ship and divide by 0; `conditionInCombat`
 *   is false for a wormhole target, so no trader or escort reaches it.
 * - `us`: the actor (full), its group's ships near the target, its leader's
 *   group when that is another group, its escort group when it is not its
 *   group.
 * - `them`: the target, with the full assessment only in combat
 *   (`conditionInCombat`, `:1137`), and its group's and separate escort
 *   group's ships near the actor.
 */
export function oddsAssessment(ctx: AiContext): number {
  const cached = cachedOdds(ctx.ai);
  if (cached !== null && truthy(cached)) return cached;
  const self = ctx.self;
  const target = targetOf(ctx, self);
  if (target === NO_ENTITY) return 10;
  let us = threatAssessment(ctx, self, true);
  const group = groupOf(ctx, self);
  if (group !== NO_ENTITY) {
    us += ourThreat(ctx, groupShips(ctx, group), target);
    const leader = leaderOf(ctx, group);
    if (leader !== NO_ENTITY && groupOf(ctx, leader) !== group) {
      // Oolite reads `group.leader.group.ships` (:1109); a leader without a
      // group would throw there, and adds nothing here.
      us += ourThreat(ctx, groupShips(ctx, groupOf(ctx, leader)), target);
    }
  }
  if (hasSeparateEscortGroup(ctx, self)) {
    us += ourThreat(ctx, escortGroupShips(ctx, self), target);
  }
  const full = conditionInCombatOf(ctx);
  let them = threatAssessment(ctx, target, full);
  const targetGroup = groupOf(ctx, target);
  if (targetGroup !== NO_ENTITY) {
    them += theirThreat(ctx, groupShips(ctx, targetGroup), target, full);
  }
  if (hasSeparateEscortGroup(ctx, target)) {
    them += theirThreat(ctx, escortGroupShips(ctx, target), target, full);
  }
  const odds = us / them;
  setCachedOdds(ctx.ai, odds);
  return cachedOdds(ctx.ai) ?? odds;
}

/**
 * `conditionInCombat` (`:1500-1522`), here because `oddsAssessment` calls it;
 * `COMBAT_CONDITIONS` registers it (`./conditions-combat.ts`). False for a
 * wormhole target, uncached (`:1505-1509`); else the alert condition is red,
 * cached in `__cache` for the think; when it is not, the ship's own
 * `cargodemandpaid` is deleted (`:1515-1518`).
 */
export function conditionInCombatOf(ctx: AiContext): boolean {
  if (targetIsWormhole(ctx)) return false;
  const cached = readCacheFlag(ctx, "conditionInCombat");
  if (cached !== null) return cached;
  const inCombat = ctx.view.alertCondition(ctx.self) === 3;
  writeCacheFlag(ctx, "conditionInCombat", inCombat);
  if (!inCombat) writeEntry(ctx.ai, "cargodemandpaid", -1);
  return inCombat;
}

/** A `__cache` flag entry (-1 unset, 0 false, 1 true) as a boolean, null when unset. */
function readCacheFlag(
  ctx: AiContext,
  name: "conditionInCombat",
): boolean | null {
  const value = cacheEntry(ctx.ai, name);
  return value === -1 ? null : value === 1;
}

function writeCacheFlag(
  ctx: AiContext,
  name: "conditionInCombat",
  value: boolean,
): void {
  setCacheEntry(ctx.ai, name, value ? 1 : 0);
}

/** `getParameter("oolite_lastFleeing")` and friends: a remembered reference, 0 for none. */
export function rememberedRef(
  ctx: AiContext,
  name: "lastFleeing" | "lastAssist" | "scanResultSpecific",
): EntityId {
  return readEntry(ctx.ai, name);
}

/** `setParameter(name, ref)` for a remembered reference; 0 forgets it. */
export function setRememberedRef(
  ctx: AiContext,
  name: "lastFleeing" | "lastAssist" | "scanResultSpecific",
  id: EntityId,
): void {
  writeEntry(ctx.ai, name, id);
}

/** `getParameter("oolite_cascadeDetected")`: the cascade position, null for none. */
export function cascadeDetected(ctx: AiContext): Vec3 | null {
  const cscd = getParameter(ctx, "cscd");
  if (cscd === null) return null;
  const [x, y, z] = cscd;
  if (x === undefined || y === undefined || z === undefined) return null;
  return { x, y, z };
}

/** `setParameter("oolite_cascadeDetected", null)`. */
export function forgetCascade(ctx: AiContext): void {
  setParameter(ctx, "cscd", null);
}

/** `exists` for the condition module: JS truthiness of an entity reference. */
export function isLiveBody(ctx: AiContext, id: EntityId): boolean {
  return exists(ctx, id);
}

/** `packedTruthy` for the condition module. */
export function isPackedTruthy(value: number): boolean {
  return packedTruthy(value);
}

/**
 * The helpers by Oolite name (the reachability guard of plan 23-25 reads the
 * keys), frozen. `conditionInCombat` is registered by `COMBAT_CONDITIONS`.
 */
export const HELPERS = Object.freeze({
  checkScannerWithPredicate,
  fineThreshold,
  hostileStation,
  oddsAssessment,
  playerRoleAssessment,
  shipInRoleCategory,
  stationAllegiance,
  threatAssessment,
});
