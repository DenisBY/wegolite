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
  cascadeDetected,
  checkScannerWithPredicate,
  conditionInCombatOf,
  forgetCascade,
  groupOf,
  hostileStation,
  isLiveBody,
  isPackedTruthy,
  leaderOf,
  oddsAssessment,
  rememberedRef,
  scanClassOf,
  setRememberedRef,
  shipInRoleCategory,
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

/**
 * The combat and escort conditions by Oolite name (the reachability guard of
 * plan 23-25 reads the keys), frozen.
 */
export const COMBAT_CONDITIONS = Object.freeze({
  conditionCombatOddsBad,
  conditionCombatOddsTerrible,
  conditionInCombat,
  conditionLosingCombat,
  conditionScannerContainsTraderEnemy,
  conditionScannerContainsTraderSmugglerEnemy,
});
