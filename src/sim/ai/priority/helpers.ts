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
 * - **Status.** Oolite's `ship.status` is the view's `shipStatus` (plan
 *   25-14): a ship still launching from the main station reads
 *   `STATUS_LAUNCHING` until its launch end, the main station
 *   `STATUS_ACTIVE`, every other live body `STATUS_IN_FLIGHT` and a body the
 *   view does not see `STATUS_DEAD` (a docked, dead or jumped ship is
 *   retired). No ship arrives through witchspace before Phase 26, so
 *   `STATUS_EXITING_WITCHSPACE` is never answered yet.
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
import type { ShipStatus, StationAllegiance } from "../../world/view.js";
import {
  escortGroupIsApart,
  sameShipGroup,
  shipGroupLeader,
  shipGroupOf,
  shipGroupShips,
} from "../../world/view.js";
import type { AiContext } from "../types.js";
import { communicate } from "./comms.js";
import {
  distance,
  getParameter,
  reconsiderIn,
  setParameter,
} from "./engine.js";
import { friendlyRoles, treeFlag } from "./flags.js";
import {
  cacheEntry,
  cachedOdds,
  defenseTargets,
  ltcacheEntry,
  playerRole,
  playerRoleKnown,
  readEntry,
  removeDefenseTarget,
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

/**
 * The part of an `AiContext` that the pure readers below need: the view only.
 * Every `AiContext` is one, and the main station's responder
 * (`src/sim/world/station-responder.ts`, plan 25-13), which has a view but no
 * AI component, reads the same rules through it.
 */
export type ViewContext = Pick<AiContext, "view">;

/** A scan predicate (`checkScannerWithPredicate`'s `predicate.call(this, s)`). */
export type ScanPredicate = (ctx: AiContext, ship: EntityId) => boolean;

/** Oolite's `ship.status` as the AI reads it (see the module header). */
export type { ShipStatus };

// ---------------------------------------------------------------------------
// Facts of one ship, as Oolite's `ship.X` reads them

/** `ship.isPlayer`. */
export function isPlayer(ctx: ViewContext, id: EntityId): boolean {
  return id !== NO_ENTITY && id === ctx.view.playerId;
}

/** JS truthiness of a body: `id` names a body the view can see. */
function exists(ctx: ViewContext, id: EntityId): boolean {
  return id !== NO_ENTITY && ctx.view.isValid(id);
}

/** `ship.isStation`. */
export function isStation(ctx: ViewContext, id: EntityId): boolean {
  return ctx.view.body(id)?.kind === "station";
}

/** `ship.scanClass`; undefined for no body. */
export function scanClassOf(
  ctx: ViewContext,
  id: EntityId,
): ScanClass | undefined {
  return ctx.view.body(id)?.scanClass;
}

/** `ship.position`; undefined for no body. */
function positionOf(ctx: ViewContext, id: EntityId): Vec3 | undefined {
  return ctx.view.body(id)?.position;
}

/** `ship.bounty` (the player's legal status, `PlayerEntity.m`); 0 for anything else. */
export function bountyOf(ctx: ViewContext, id: EntityId): number {
  if (isPlayer(ctx, id)) return ctx.view.playerStanding().legalStatus;
  return ctx.view.ship(id)?.bounty ?? 0;
}

/**
 * `ship.target`, Oolite's weak `primaryTarget`: the ship's target while it is
 * a valid body other than itself, the player's ident-locked target for the
 * player (`PlayerEntity.m:3739-3746`), the main station's own target for it
 * (`WorldView.stationTarget`), none for anything else.
 */
export function targetOf(ctx: ViewContext, id: EntityId): EntityId {
  const target = storedTarget(ctx, id);
  return target !== id && exists(ctx, target) ? target : NO_ENTITY;
}

/** The target the view holds for `id`, valid or not. */
function storedTarget(ctx: ViewContext, id: EntityId): EntityId {
  if (isPlayer(ctx, id)) return ctx.view.playerIdentTarget();
  if (id !== NO_ENTITY && id === ctx.view.mainStation()) {
    return ctx.view.stationTarget();
  }
  return ctx.view.ship(id)?.targetId ?? NO_ENTITY;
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
export function groupOf(ctx: ViewContext, id: EntityId): EntityId {
  return ctx.view.ship(id)?.groupId ?? NO_ENTITY;
}

/** `group.leader`: none for no group, a dead leader or a live leader that has left the group (`WorldView.groupLeader`). */
export function leaderOf(ctx: ViewContext, group: EntityId): EntityId {
  return group === NO_ENTITY ? NO_ENTITY : ctx.view.groupLeader(group);
}

/** `group.ships`, in the group's order. */
export function groupShips(
  ctx: ViewContext,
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

/**
 * Whether `ship.escortGroup` is not `ship.group`: the ship did not found its
 * group, or founded a group added as one (`escortGroupIsApart`, plan 25-12).
 */
export function hasSeparateEscortGroup(ctx: AiContext, id: EntityId): boolean {
  return escortGroupIsApart(ctx.view, id);
}

/**
 * `ship.group.ships` with a wingman's group as Oolite has it: its owner's
 * escort group (`shipGroupOf`, plan 25-12); the group's members for any other
 * ship.
 */
export function shipGroupShipsOf(
  ctx: AiContext,
  id: EntityId,
): readonly EntityId[] {
  return shipGroupShips(ctx.view, shipGroupOf(ctx.view, id));
}

/** `ship.status` (see the module header): the view's `shipStatus`. */
export function statusOf(ctx: ViewContext, id: EntityId): ShipStatus {
  return ctx.view.shipStatus(id);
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
 *   view facts are gone). A match that is `STATUS_EXITING_WITCHSPACE` is
 *   skipped with a reconsideration in 5 s (`:710-722`); every other status
 *   matches, so a ship still launching and the main station (active) are
 *   found (see the module header).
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
    if (statusOf(ctx, ship) !== "STATUS_EXITING_WITCHSPACE") {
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
  ctx: ViewContext,
  station: EntityId,
): StationAllegiance {
  return ctx.view.stationAllegiance(station) ?? "neutral";
}

/** `ship.isPirate` (`ShipEntity.m:6348-6351`): the primary role is in `oolite-pirate`. */
export function isPirate(ctx: AiContext, id: EntityId): boolean {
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
 * `s.primaryRole && this.shipInRoleCategory(s, category)`, the scan predicate
 * of `conditionScannerContainsTraderEnemy` (`:2423`), its smuggler twin
 * (`:2431`) and `conditionScannerContainsHunters` (`:2226`): a ship with a
 * primary role (the player's is "player"; a station's and a buoy's are their
 * shipdata roles) in `category`.
 */
export function primaryRoleIn(
  ctx: AiContext,
  ship: EntityId,
  category: string,
): boolean {
  const kind = ctx.view.body(ship)?.kind;
  const hasRole =
    kind !== undefined &&
    (kind === "player" ||
      kind === "station" ||
      kind === "buoy" ||
      (ctx.view.ship(ship)?.role ?? "") !== "");
  return hasRole && shipInRoleCategory(ctx, ship, category);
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
 * - A group is Oolite's (`shipGroupOf`, plan 25-12): a wingman of a group
 *   added as one has its leader's escort group as its group and the patrol as
 *   its leader's group, and the leader of such a group has an escort group
 *   apart from it, so a joined wingman counts twice on either side, as in
 *   Oolite (FIDELITY E-301).
 */
export function oddsAssessment(ctx: AiContext): number {
  const cached = cachedOdds(ctx.ai);
  if (cached !== null && truthy(cached)) return cached;
  const self = ctx.self;
  const target = targetOf(ctx, self);
  if (target === NO_ENTITY) return 10;
  let us = threatAssessment(ctx, self, true);
  const view = ctx.view;
  const group = shipGroupOf(view, self);
  if (group.kind !== "none") {
    us += ourThreat(ctx, shipGroupShips(view, group), target);
    const leader = shipGroupLeader(view, group);
    const leaderGroup = shipGroupOf(view, leader);
    if (leader !== NO_ENTITY && !sameShipGroup(leaderGroup, group)) {
      // Oolite reads `group.leader.group.ships` (:1109); a leader without a
      // group would throw there, and adds nothing here.
      us += ourThreat(ctx, shipGroupShips(view, leaderGroup), target);
    }
  }
  if (hasSeparateEscortGroup(ctx, self)) {
    us += ourThreat(ctx, escortGroupShips(ctx, self), target);
  }
  const full = conditionInCombatOf(ctx);
  let them = threatAssessment(ctx, target, full);
  them += theirThreat(ctx, shipGroupShipsOf(ctx, target), target, full);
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

/** Oolite's `isShip`: a body other than the planet and the sun. */
export function isShipBody(ctx: ViewContext, id: EntityId): boolean {
  const kind = ctx.view.body(id)?.kind;
  return kind !== undefined && kind !== "planet" && kind !== "sun";
}

/** Whether `ship` is one of `group`'s ships (`group.containsShip`). */
function inGroup(ctx: ViewContext, group: EntityId, ship: EntityId): boolean {
  return group !== NO_ENTITY && groupShips(ctx, group).includes(ship);
}

/** A station that sides with the police: GalCop or the main station (`:647-654`). */
function sidesWithPolice(ctx: ViewContext, id: EntityId): boolean {
  return (
    isStation(ctx, id) &&
    (stationAllegiance(ctx, id) === "galcop" || id === ctx.view.mainStation())
  );
}

/**
 * `allied(ship1, ship2)` (`:601-657`): two ships of one group, or one the
 * escort of a ship of the other's group, or both escorts of ships of one
 * group; Thargoids with Thargoids and police with police; a GalCop or main
 * station with the police. Oolite reads a station's `allegiance` property
 * (its shipdata value, or the one `stationAllegiance` cached); the view's
 * derived allegiance gives the same answer for the stations of v2.4.
 */
export function allied(
  ctx: ViewContext,
  ship1: EntityId,
  ship2: EntityId,
): boolean {
  if (!isShipBody(ctx, ship1) || !isShipBody(ctx, ship2)) return false;
  const g1 = groupOf(ctx, ship1);
  if (inGroup(ctx, g1, ship2)) return true;
  const leader1 = leaderOf(ctx, g1);
  if (leader1 !== NO_ENTITY && inGroup(ctx, groupOf(ctx, leader1), ship2)) {
    return true;
  }
  const g2 = groupOf(ctx, ship2);
  const leader2 = leaderOf(ctx, g2);
  if (leader2 !== NO_ENTITY && inGroup(ctx, groupOf(ctx, leader2), ship1)) {
    return true;
  }
  if (
    leader1 !== NO_ENTITY &&
    leader2 !== NO_ENTITY &&
    inGroup(ctx, groupOf(ctx, leader1), leader2)
  ) {
    return true;
  }
  const class1 = scanClassOf(ctx, ship1);
  if (
    (class1 === "CLASS_THARGOID" || class1 === "CLASS_POLICE") &&
    class1 === scanClassOf(ctx, ship2)
  ) {
    return true;
  }
  if (
    sidesWithPolice(ctx, ship1) &&
    scanClassOf(ctx, ship2) === "CLASS_POLICE"
  ) {
    return true;
  }
  return (
    sidesWithPolice(ctx, ship2) && scanClassOf(ctx, ship1) === "CLASS_POLICE"
  );
}

/** A ship's `maxSpeed` (`ShipView.maxSpeed`, plan 23-38); 0 for anything else. */
function maxSpeedOf(ctx: AiContext, id: EntityId): number {
  return ctx.view.ship(id)?.maxSpeed ?? 0;
}

/**
 * `cruiseSpeed()` (`:729-778`), kept in `__ltcache`: 0.8 of the top speed,
 * lowered to 0.95 of the speed of a slower ship of the group and to the speed
 * of a slower ship of the escort group (ships under a quarter of the top
 * speed ignored, last first); the top speed itself for a ship that is
 * neither grouped nor escorted.
 */
export function cruiseSpeed(ctx: AiContext): number {
  const cached = ltcacheEntry(ctx.ai, "cruiseSpeed");
  if (packedTruthy(cached)) return cached;
  const max = maxSpeedOf(ctx, ctx.self);
  let cruise = max * 0.8;
  const ignore = max / 4;
  let grouped = false;
  // A wingman's group is its leader's escort group (plan 25-12).
  const gs = shipGroupShipsOf(ctx, ctx.self);
  if (gs.length > 1) grouped = true;
  for (let i = gs.length - 1; i >= 0; i -= 1) {
    const spd = maxSpeedOf(ctx, gs[i] ?? NO_ENTITY);
    if (spd >= ignore && cruise > spd) cruise = spd * 0.95;
  }
  const escorts = escortGroupShips(ctx, ctx.self);
  if (escorts.length > 1) grouped = true;
  for (let i = escorts.length - 1; i >= 0; i -= 1) {
    const spd = maxSpeedOf(ctx, escorts[i] ?? NO_ENTITY);
    if (spd >= ignore && cruise > spd) cruise = spd;
  }
  // not in a group, so no need to slow down for others to catch up
  if (!grouped) cruise = max;
  setLtcacheEntry(ctx.ai, "cruiseSpeed", cruise);
  return cruise;
}

/**
 * `friendlyStation(station)` (`:886-933`): not friendly when it is no valid
 * body; unless it is the home station, unfriendly by its allegiance against
 * the actor (Thargoid lines, a hunter station and a bounty, a GalCop station
 * and a bounty over `fineThreshold` or a pirate, a pirate station and a clean
 * or pirate-victim ship, a neutral station and a pirate); then friendly
 * unless it targets the actor with a hostile target. Oolite's `restricted`
 * and `private` allegiances are not ones the view derives.
 */
export function friendlyStation(ctx: AiContext, station: EntityId): boolean {
  if (!exists(ctx, station)) return false;
  const self = ctx.self;
  if (station !== ltcacheEntry(ctx.ai, "homeStation")) {
    const allegiance = stationAllegiance(ctx, station);
    const thargoid = scanClassOf(ctx, self) === "CLASS_THARGOID";
    if (allegiance === "thargoid" && !thargoid) return false;
    if (allegiance !== "thargoid" && thargoid) return false;
    const bounty = bountyOf(ctx, self);
    if (allegiance === "hunter" && bounty > 0) return false;
    if (
      allegiance === "galcop" &&
      (bounty > fineThreshold(ctx) || isPirate(ctx, self))
    ) {
      return false;
    }
    if (
      allegiance === "pirate" &&
      (bounty === 0 || shipInRoleCategory(ctx, self, "oolite-pirate-victim"))
    ) {
      return false;
    }
    if (allegiance === "neutral" && isPirate(ctx, self)) return false;
  }
  return targetOf(ctx, station) !== self || !ctx.view.hasHostileTarget(station);
}

/**
 * `ignorePlayerFriendlyFire()` (`:988-1028`): never when the player targets
 * the actor; when the player was the last assist, forgiven, and forgotten as
 * the assist under a draw of 0.5 (`:998`); else, between ships of the same
 * legal standing, forgiven once when the player is in one of the tree's
 * friendly role categories (last first), which sets
 * `oolite_playerFriendlyFireAlready`.
 */
export function ignorePlayerFriendlyFire(ctx: AiContext): boolean {
  const whom = ctx.view.playerId;
  if (targetOf(ctx, whom) === ctx.self) return false; // probably intentional
  if (whom !== NO_ENTITY && readEntry(ctx.ai, "lastAssist") === whom) {
    // don't forgive too often
    if (ctx.random() < 0.5) writeEntry(ctx.ai, "lastAssist", NO_ENTITY);
    return true;
  }
  if ((bountyOf(ctx, ctx.self) === 0) === (bountyOf(ctx, whom) === 0)) {
    if (getParameter(ctx, "ff") !== true) {
      const roles = friendlyRoles(ctx);
      if (roles !== null) {
        for (let i = roles.length - 1; i >= 0; i -= 1) {
          if (shipInRoleCategory(ctx, whom, roles[i] ?? "")) {
            setParameter(ctx, "ff", true); // only allow one
            return true;
          }
        }
      }
    }
  }
  return false;
}

/**
 * `homeStation()` (`:901-935`): the ship's owner when that is a friendly
 * station, else the last friendly station in its group's order; `NO_ENTITY`
 * for none. The answer is kept in `__ltcache`, none as 0 (Oolite's null), and
 * a kept station that is gone is looked up again.
 */
export function homeStation(ctx: AiContext): EntityId {
  const cached = ltcacheEntry(ctx.ai, "homeStation");
  if (cached === NO_ENTITY || (cached !== -1 && exists(ctx, cached))) {
    return cached;
  }
  const home = findHomeStation(ctx);
  setLtcacheEntry(ctx.ai, "homeStation", home);
  return home;
}

/** The lookup of `homeStation` (`:914-933`). */
function findHomeStation(ctx: AiContext): EntityId {
  const self = ctx.self;
  const isHome = (id: EntityId): boolean =>
    id !== self && isStation(ctx, id) && friendlyStation(ctx, id);
  const owner = ctx.view.ship(self)?.ownerId ?? NO_ENTITY;
  if (isHome(owner)) return owner;
  const ships = [...groupShips(ctx, groupOf(ctx, self))].reverse();
  return ships.find(isHome) ?? NO_ENTITY;
}

/**
 * Oolite's `isDerelict`, which is `isHulk` (`OOJSShip.m:994`): an abandoned
 * hulk (plan 32-10), or a wreck.
 */
export function isDerelict(ctx: ViewContext, id: EntityId): boolean {
  const body = ctx.view.body(id);
  return body?.hulk === true || body?.kind === "wreckage";
}

/**
 * `isAggressive(ship)` (`:1030-1037`): the player while it is not fleeing;
 * any other ship with a hostile target that is neither fleeing nor a wreck.
 */
export function isAggressive(ctx: ViewContext, ship: EntityId): boolean {
  if (isPlayer(ctx, ship)) return !ctx.view.isFleeing(ship);
  return (
    exists(ctx, ship) &&
    ctx.view.hasHostileTarget(ship) &&
    !ctx.view.isFleeing(ship) &&
    !isDerelict(ctx, ship)
  );
}

/**
 * `isEscaping(ship)` (`:1040-1047`): never when the tree pursues unlikely
 * targets; else a ship that is not aggressive, more than 15 km away (the
 * cached position) and faster than both the actor's top speed and its speed.
 */
export function isEscaping(ctx: AiContext, ship: EntityId): boolean {
  if (treeFlag(ctx, "continueUnlikelyPursuits")) return false;
  const own = ctx.view.ship(ctx.self);
  const speed = ctx.view.body(ship)?.speed ?? 0;
  return (
    !isAggressive(ctx, ship) &&
    distance(ctx, ship) > 15000 &&
    speed > (own?.maxSpeed ?? 0) &&
    speed > (own?.speed ?? 0)
  );
}

/**
 * `isFighting(ship)` (`:1050-1057`): the player while it is not fleeing
 * ("have to assume aggressive"); any other ship with a target and a hostile
 * target.
 */
export function isFighting(ctx: AiContext, ship: EntityId): boolean {
  if (isPlayer(ctx, ship)) return !ctx.view.isFleeing(ship);
  return (
    exists(ctx, ship) &&
    targetOf(ctx, ship) !== NO_ENTITY &&
    ctx.view.hasHostileTarget(ship)
  );
}

/**
 * `respondToThargoids(whom, passon)` (`:1209-1237`): nothing when the tree
 * has no special Thargoid reaction. A ship whose target is no Thargoid (a
 * held wormhole included) turns on `whom`; with `passon` it first tells its
 * target of the distraction (`noteDistraction`, plan 23-06), then asks its
 * group for help (`requestHelpFromGroup`, plan 23-35) and says so
 * (`communicate`, plan 23-15). Every defense target but Thargoids, missiles
 * and mines is dropped. No ship is a Thargoid in v2.4, so no fixture reaches
 * it (plan 23-25's manifest).
 */
export function respondToThargoids(
  ctx: AiContext,
  whom: EntityId,
  passon: boolean,
): boolean {
  if (treeFlag(ctx, "noSpecialThargoidReaction")) return false;
  const self = ctx.self;
  const target = targetOf(ctx, self);
  const turns =
    target === NO_ENTITY
      ? targetIsWormhole(ctx)
      : scanClassOf(ctx, target) !== "CLASS_THARGOID";
  if (turns) {
    if (passon) ctx.ctl.noteDistraction(self, whom);
    ctx.ctl.setTarget(self, whom); // thargoid gets priority
    if (passon) {
      ctx.ctl.requestHelpFromGroup(self); // tell the rest!
      communicate(ctx, "oolite_thargoidAttack", whom, 2);
    }
  }
  const isLive = (id: EntityId): boolean => ctx.view.isValid(id);
  for (const dt of defenseTargets(ctx.ai, isLive)) {
    const scanClass = scanClassOf(ctx, dt);
    if (
      scanClass !== "CLASS_THARGOID" &&
      scanClass !== "CLASS_MISSILE" &&
      scanClass !== "CLASS_MINE"
    ) {
      removeDefenseTarget(ctx.ai, dt, isLive);
    }
  }
  return true;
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
  allied,
  checkScannerWithPredicate,
  cruiseSpeed,
  fineThreshold,
  friendlyStation,
  homeStation,
  hostileStation,
  ignorePlayerFriendlyFire,
  isAggressive,
  isEscaping,
  isFighting,
  oddsAssessment,
  playerRoleAssessment,
  respondToThargoids,
  shipInRoleCategory,
  stationAllegiance,
  threatAssessment,
});
