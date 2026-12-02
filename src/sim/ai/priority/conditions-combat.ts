// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The combat and escort conditions of the priority AI that the trader and
 * escort trees reach (AI-02, AI-03; Phase 23 plan 23-12):
 * `oolite-priorityai.js` (pin 7437f22) ported condition by condition, each
 * under its Oolite name in `COMBAT_CONDITIONS`. The facts and the group model
 * are the helpers' (`./helpers.ts`); every draw is `ctx.random()` at the JS
 * site; no decoded state is held across a `ctx.ctl` call (R2-M7).
 */

import { length, sub } from "../../math.js";
import type { EntityId } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { communicate } from "./comms.js";
import { distance } from "./engine.js";
import { treeFlag } from "./flags.js";
import {
  SCANNER_RANGE,
  bountyOf,
  cascadeDetected,
  checkScannerWithPredicate,
  conditionInCombatOf,
  escortGroupShips,
  forgetCascade,
  groupOf,
  groupShips,
  hostileStation,
  isFighting,
  isLiveBody,
  isPackedTruthy,
  leaderOf,
  oddsAssessment,
  rememberedRef,
  scanClassOf,
  setRememberedRef,
  shipInRoleCategory,
  statusOf,
  targetOf,
} from "./helpers.js";
import { cargoDemand, defenseTargets, ltcacheEntry } from "./state.js";

/** The distance within which a hostile station makes a ship leave (`:1673`). */
const HOSTILE_STATION_RANGE = 51200;

/** `conditionInCombat` (`:1500-1522`); see `conditionInCombatOf`. */
export function conditionInCombat(ctx: AiContext): boolean {
  return conditionInCombatOf(ctx);
}

/** `conditionCombatOddsTerrible` (`:1420-1430`): odds under 0.65 when surrendering early, else 0.375. */
export function conditionCombatOddsTerrible(ctx: AiContext): boolean {
  if (treeFlag(ctx, "surrendersEarly")) return oddsAssessment(ctx) < 0.65;
  return oddsAssessment(ctx) < 0.375;
}

/** `conditionCombatOddsBad` (`:1433-1443`): odds under 0.375 when surrendering late, else 0.65. */
export function conditionCombatOddsBad(ctx: AiContext): boolean {
  if (treeFlag(ctx, "surrendersLate")) return oddsAssessment(ctx) < 0.375;
  return oddsAssessment(ctx) < 0.65;
}

/** `cargodemandpaid` of the ship's own `oolite_intership`, as JS truthiness. */
function ownDemandPaid(ctx: AiContext): boolean {
  return isPackedTruthy(cargoDemand(ctx.ai, "cargodemandpaid"));
}

/**
 * `conditionLosingCombat` (`:1573-1679`):
 *
 * - a remembered cascade within scanner range of the ship's live position
 *   loses at once; a farther one is forgotten (`:1575-1586`);
 * - out of combat the last fleeing threat is forgotten (`:1587-1591`);
 * - at full energy it is forgotten too unless the odds are terrible;
 * - a preemptive fleer with fuel and injectors loses (`:1602-1607`);
 * - the last fleeing threat still within 1.25 scanner ranges (cached
 *   position), under a quarter energy, a missile aimed at the ship (which it
 *   then targets, to flee it, `:1622-1626`) or a mine nearby among the
 *   defense targets, the ship's or its leader's paid cargo demand, half energy
 *   with bad odds, terrible odds: each loses; with terrible odds a ship not
 *   already fleeing says it is outnumbered (`communicate`, plan 23-15; at
 *   priority 2 for a group leader, else 4, `:1654-1662`);
 * - unless the tree fights near hostile stations, a hostile nearest station
 *   within 51.2 km loses (`:1669-1676`).
 */
export function conditionLosingCombat(ctx: AiContext): boolean {
  const self = ctx.self;
  const cascade = cascadeDetected(ctx);
  if (cascade !== null) {
    const position = ctx.view.body(self)?.position;
    const d =
      position === undefined ? Infinity : length(sub(cascade, position));
    if (d < SCANNER_RANGE) return true;
    forgetCascade(ctx);
  }
  if (!conditionInCombat(ctx)) {
    setRememberedRef(ctx, "lastFleeing", NO_ENTITY);
    return false;
  }
  const own = ctx.view.ship(self);
  const en = own?.energy ?? 0;
  const maxen = own?.maxEnergy ?? 0;
  if (en === maxen) {
    // forget previous defeats
    if (!conditionCombatOddsTerrible(ctx)) {
      setRememberedRef(ctx, "lastFleeing", NO_ENTITY);
    }
  }
  if (
    treeFlag(ctx, "fleesPreemptively") &&
    ctx.view.fuel(self) > 0 &&
    ctx.view.equipment(self, "EQ_FUEL_INJECTION")
  ) {
    return true;
  }
  const lastThreat = rememberedRef(ctx, "lastFleeing");
  if (
    lastThreat !== NO_ENTITY &&
    distance(ctx, lastThreat) < SCANNER_RANGE * 1.25
  ) {
    return true;
  }
  if (en * 4 < maxen) return true;
  const dts = defenseTargets(ctx.ai, (id) => ctx.view.isValid(id));
  for (let i = dts.length - 1; i >= 0; i -= 1) {
    const dt = dts[i] ?? NO_ENTITY;
    const scanClass = scanClassOf(ctx, dt);
    if (scanClass === "CLASS_MISSILE" && targetOf(ctx, dt) === self) {
      ctx.ctl.setTarget(self, dt); // specifically flee the missile
      return true;
    }
    if (scanClass === "CLASS_MINE" && distance(ctx, dt) < SCANNER_RANGE) {
      return true;
    }
  }
  // if we've dumped cargo or the group leader has, then we're losing
  if (ownDemandPaid(ctx)) return true;
  const leader = leaderOf(ctx, groupOf(ctx, self));
  if (leader !== NO_ENTITY) {
    const paid =
      leader === self
        ? ownDemandPaid(ctx)
        : isPackedTruthy(
            ctx.view.sharedParam(leader, "cd")?.cargodemandpaid ?? -1,
          );
    if (paid) return true;
  }
  if (en * 2 < maxen) {
    // outnumbered; losing earlier
    if (conditionCombatOddsBad(ctx)) return true;
  }
  if (conditionCombatOddsTerrible(ctx)) {
    if (!ctx.view.isFleeing(self)) {
      communicate(
        ctx,
        "oolite_groupIsOutnumbered",
        {},
        leader === self ? 2 : 4,
      );
    }
    // badly outnumbered; losing
    return true;
  }
  if (!treeFlag(ctx, "fightsNearHostileStations")) {
    const station = ltcacheEntry(ctx.ai, "nearestStation");
    if (
      station > 0 &&
      isLiveBody(ctx, station) &&
      distance(ctx, station) < HOSTILE_STATION_RANGE &&
      hostileStation(ctx, station)
    ) {
      // if there is a hostile station nearby, probably best to leave
      return true;
    }
  }
  return false; // not losing yet
}

/**
 * `s.primaryRole && this.shipInRoleCategory(s, category)` (`:2423`, `:2431`):
 * a ship with a primary role (the player's is "player"; a station's and a
 * buoy's are their shipdata roles) in `category`.
 */
function roleIn(ctx: AiContext, ship: EntityId, category: string): boolean {
  const kind = ctx.view.body(ship)?.kind;
  const hasRole =
    kind !== undefined &&
    (kind === "player" ||
      kind === "station" ||
      kind === "buoy" ||
      (ctx.view.ship(ship)?.role ?? "") !== "");
  return hasRole && shipInRoleCategory(ctx, ship, category);
}

/** `conditionScannerContainsTraderEnemy` (`:2420-2425`): a ship in `oolite-trader-dislike`. */
export function conditionScannerContainsTraderEnemy(ctx: AiContext): boolean {
  return checkScannerWithPredicate(ctx, (c, s) =>
    roleIn(c, s, "oolite-trader-dislike"),
  );
}

/** `conditionScannerContainsTraderSmugglerEnemy` (`:2428-2433`): a ship in `oolite-smuggler-dislike`. */
export function conditionScannerContainsTraderSmugglerEnemy(
  ctx: AiContext,
): boolean {
  return checkScannerWithPredicate(ctx, (c, s) =>
    roleIn(c, s, "oolite-smuggler-dislike"),
  );
}

/** The actor's group leader when it is another ship (`group.leader`, none for a dead one). */
function mothership(ctx: AiContext): EntityId {
  const leader = leaderOf(ctx, groupOf(ctx, ctx.self));
  return leader === ctx.self ? NO_ENTITY : leader;
}

/** Whether `ship` targets `leader` with a hostile target. */
function attacks(ctx: AiContext, ship: EntityId, leader: EntityId): boolean {
  return targetOf(ctx, ship) === leader && ctx.view.hasHostileTarget(ship);
}

/**
 * `conditionMothershipInCombat` (`:1680-1712`): the group leader, when it is
 * another ship within scanner range (cached position; beyond it "can't
 * tell"), is fighting, or its target or one of its defense targets
 * (`leader.defenseTargets`, plan 23-34) attacks it.
 */
export function conditionMothershipInCombat(ctx: AiContext): boolean {
  const leader = mothership(ctx);
  if (leader === NO_ENTITY) return false; // no mothership
  if (distance(ctx, leader) > SCANNER_RANGE) return false; // can't tell
  if (isFighting(ctx, leader)) return true;
  const ltarget = targetOf(ctx, leader);
  if (ltarget !== NO_ENTITY && attacks(ctx, ltarget, leader)) return true;
  const dts = ctx.view.defenseTargets(leader);
  for (let i = dts.length - 1; i >= 0; i -= 1) {
    if (attacks(ctx, dts[i] ?? NO_ENTITY, leader)) return true;
  }
  return false;
}

/**
 * `conditionMothershipIsAttacking` (`:1715-1727`): a group whose leader is
 * not the actor, with a leader that has a target, is fighting, and whose
 * target is within scanner range (cached position).
 */
export function conditionMothershipIsAttacking(ctx: AiContext): boolean {
  if (groupOf(ctx, ctx.self) === NO_ENTITY) return false;
  const leader = mothership(ctx);
  if (leader === NO_ENTITY) return false;
  const ltarget = targetOf(ctx, leader);
  return (
    ltarget !== NO_ENTITY &&
    isFighting(ctx, leader) &&
    distance(ctx, ltarget) < SCANNER_RANGE
  );
}

/**
 * `conditionMothershipUnderAttack` (`:1743-1764`): a group whose leader is
 * not the actor, with a leader whose target, or one of whose defense targets
 * (in order), attacks it within scanner range (cached position). Oolite reads
 * `leader.defenseTargets` of a dead leader (`:1752`) and throws; here a dead
 * leader is no mothership and the answer is false.
 */
export function conditionMothershipUnderAttack(ctx: AiContext): boolean {
  if (groupOf(ctx, ctx.self) === NO_ENTITY) return false;
  const leader = mothership(ctx);
  if (leader === NO_ENTITY) return false;
  const ltarget = targetOf(ctx, leader);
  if (
    ltarget !== NO_ENTITY &&
    attacks(ctx, ltarget, leader) &&
    distance(ctx, ltarget) < SCANNER_RANGE
  ) {
    return true;
  }
  for (const dt of ctx.view.defenseTargets(leader)) {
    if (attacks(ctx, dt, leader) && distance(ctx, dt) < SCANNER_RANGE) {
      return true;
    }
  }
  return false;
}

/**
 * `conditionIsEscorting` (`:2645-2668`): a grouped ship whose live leader is
 * another ship and holds it in its escort group (`escortsOf`). Oolite's
 * left-behind branch for a leader in `STATUS_ENTERING_WITCHSPACE`
 * (`:2653-2662`) never runs here: a leader that jumped is retired at once and
 * reads as no leader (`WorldView.groupLeader`; plan 23-33's escort-release
 * FIDELITY row), so the condition is false, as Oolite's is after
 * `configurationLeaveEscortGroup`.
 */
export function conditionIsEscorting(ctx: AiContext): boolean {
  const leader = mothership(ctx);
  if (leader === NO_ENTITY) return false;
  return escortGroupShips(ctx, leader).includes(ctx.self);
}

/**
 * `conditionAllEscortsInFlight` (`:2452-2482`): every ship of the escort
 * group, then of the group, is in flight. Every live ship the AI sees is in
 * flight in Phase 23 (`statusOf`; todo
 * `2026-12-02-ai-ship-status-launching-and-exiting.md`), and the group and
 * escort lists hold live ships only, so this is true until a launch status
 * reaches the AI.
 */
export function conditionAllEscortsInFlight(ctx: AiContext): boolean {
  const inFlight = (ships: readonly EntityId[]): boolean =>
    ships.every((ship) => statusOf(ctx, ship) === "STATUS_IN_FLIGHT");
  if (!inFlight(escortGroupShips(ctx, ctx.self))) return false;
  const group = groupOf(ctx, ctx.self);
  // if just exited witchspace, escorts might not have rejoined escort group yet
  if (group === NO_ENTITY) return true;
  return inFlight(groupShips(ctx, group));
}

/**
 * `conditionScannerContainsShipNeedingEscort` (`:2387-2403`): a scanned ship
 * of the actor's scan class and legal standing (clean for a clean actor,
 * with a bounty otherwise) whose escort group (itself and its escorts) is no
 * larger than its escort capacity (`view.maxEscorts`).
 */
export function conditionScannerContainsShipNeedingEscort(
  ctx: AiContext,
): boolean {
  const clean = bountyOf(ctx, ctx.self) === 0;
  return checkScannerWithPredicate(ctx, (c, s) => {
    if (scanClassOf(c, s) !== scanClassOf(c, c.self)) return false;
    const bounty = bountyOf(c, s);
    if (clean ? bounty !== 0 : !(bounty > 0)) return false;
    return escortGroupShips(c, s).length <= c.view.maxEscorts(s);
  });
}

/**
 * `conditionPiratesCanBePaidOff` (`:2131-2148`): not after paying, not
 * without a demand, not with less cargo than the demand
 * (`cargoSpaceUsed`); else true.
 */
export function conditionPiratesCanBePaidOff(ctx: AiContext): boolean {
  if (ownDemandPaid(ctx)) return false;
  const demand = cargoDemand(ctx.ai, "cargodemand");
  // Upstream note (:2137): the player has no way to set a demand yet.
  if (!isPackedTruthy(demand)) return false;
  if (ctx.view.cargoSpace(ctx.self).used < demand) return false;
  return true;
}

/**
 * The combat and escort conditions by Oolite name (the reachability guard of
 * plan 23-25 reads the keys), frozen.
 */
export const COMBAT_CONDITIONS = Object.freeze({
  conditionAllEscortsInFlight,
  conditionCombatOddsBad,
  conditionCombatOddsTerrible,
  conditionInCombat,
  conditionIsEscorting,
  conditionLosingCombat,
  conditionMothershipInCombat,
  conditionMothershipIsAttacking,
  conditionMothershipUnderAttack,
  conditionPiratesCanBePaidOff,
  conditionScannerContainsShipNeedingEscort,
  conditionScannerContainsTraderEnemy,
  conditionScannerContainsTraderSmugglerEnemy,
});
