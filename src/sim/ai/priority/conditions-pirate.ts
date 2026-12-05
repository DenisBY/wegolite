// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate conditions of the priority AI (AI-04; Phase 23.1 plan 23.1-09):
 * the 21 conditions of the deferred pirate inventory that the supplies
 * conditions (`./conditions-supplies.ts`) and the patrol condition do not
 * cover, `oolite-priorityai.js` (pin 7437f22) ported condition by condition,
 * each under its Oolite name in `PIRATE_CONDITIONS` and with its source lines
 * in its doc.
 *
 * - **Reads.** Every fact is read through `ctx.view` at the call (D-16, D-22);
 *   the facts and the group model are the helpers' (`./helpers.ts`).
 * - **Draws.** The only draw is `checkScannerWithPredicate`'s scan offset
 *   (`:705`, `ctx.random()` at the JS site).
 * - **Writes.** Parameters and caches go to the existing slots (D-24, no new
 *   key); the one cross-ship write, `cargodemandmet` on the demand's recorder
 *   (`:2081`), goes through the closed `ctx.ctl.writeShared`. No decoded state
 *   is held across a `ctx.ctl` call (R2-M7).
 */

import type { EntityId } from "../../world/ids.js";
import { length, sub } from "../../math.js";
import type { Vec3 } from "../../math.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { SharedCargoDemandView } from "../../world/view.js";
import type { AiContext } from "../types.js";
import { conditionGroupSuppliesLow } from "./conditions-supplies.js";
import { distance, getParameter, setParameter } from "./engine.js";
import { treeFlag } from "./flags.js";
import {
  SCANNER_RANGE,
  bountyOf,
  checkScannerWithPredicate,
  escortGroupShips,
  groupOf,
  groupShips,
  isAggressive,
  isFighting,
  isLiveBody,
  isPackedTruthy,
  isPirate,
  isStation,
  leaderOf,
  oddsAssessment,
  primaryRoleIn,
  scanClassOf,
  shipInRoleCategory,
  targetOf,
} from "./helpers.js";
import {
  cacheEntry,
  cachedPosition,
  cargoDemand,
  defenseTargets,
  ltcacheEntry,
  readEntry,
  removeDefenseTarget,
  setCacheEntry,
  setCachedPosition,
  setCargoDemand,
  setLtcacheEntry,
  writeEntry,
} from "./state.js";

/**
 * The salvage predicates' `s.commodity != null` term (`:2361`, `:2374`):
 * null while no ship can collect a pod, so no pod is salvage and both
 * predicates answer false after their scan's draw. A pod does exist and is
 * scannable (a death releases pods with contents, and the pirates' scanner
 * configuration does not skip unpowered bodies), so this term is the whole
 * cut. Phase 24 brings cargo collection and reads the pod's commodity here
 * (FIDELITY E-342, todo `2026-12-04-pirate-salvage-collection.md`; the
 * tripwire `tests/guards/salvage-predicates-tripwire.test.ts` watches it).
 */
const SALVAGE_POD_COMMODITY = null as string | null;

/** `conditionCombatOddsGood` (`:1448-1451`): odds of 1.2 or better. */
export function conditionCombatOddsGood(ctx: AiContext): boolean {
  return oddsAssessment(ctx) >= 1.2;
}

/** `conditionCombatOddsExcellent` (`:1454-1457`): odds of 2.5 or better. */
export function conditionCombatOddsExcellent(ctx: AiContext): boolean {
  return oddsAssessment(ctx) >= 2.5;
}

/**
 * `conditionGroupAttritionReached` (`:1460-1480`): the group has taken too
 * many losses. False without a group. The group's size is remembered in
 * `oolite_groupPower` (the `gp` entry, -1 unset) the first time (a stored 0
 * counts as unset too, `!cgp`) and whenever the group has grown; else the
 * group is reached when it is under three quarters of the remembered size.
 */
export function conditionGroupAttritionReached(ctx: AiContext): boolean {
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) return false;
  const count = groupShips(ctx, group).length;
  const cgp = readEntry(ctx.ai, "groupPower");
  if (!isPackedTruthy(cgp)) {
    writeEntry(ctx.ai, "groupPower", count);
    return false;
  }
  if (count > cgp) {
    writeEntry(ctx.ai, "groupPower", count);
    return false;
  }
  return count < cgp * 0.75;
}

/** `isFighting(ship) && isAggressive(ship.target)`, the group tests of `:1544-1563`. */
function fightsAggressively(ctx: AiContext, ship: EntityId): boolean {
  return isFighting(ctx, ship) && isAggressive(ctx, targetOf(ctx, ship));
}

/**
 * `conditionInCombatWithHostiles` (`:1525-1570`): ships being attacked are
 * firing back.
 *
 * - The ship itself fights an aggressive target.
 * - Else its defense targets, last first, over a copy of the list: an
 *   aggressive one within scanner range (the cached position) answers true;
 *   every other one met before it is removed mid-loop (`:1537-1541`).
 * - Else a ship of its group, then of its escort group (which always exists
 *   in Oolite, `ShipEntity.m:5991-5999`: the ship, then its escorts), last
 *   first, fights an aggressive target.
 * - Else the ship's own `cargodemandpaid` is deleted and the answer is false.
 */
export function conditionInCombatWithHostiles(ctx: AiContext): boolean {
  const self = ctx.self;
  if (fightsAggressively(ctx, self)) return true;
  const isLive = (id: EntityId): boolean => ctx.view.isValid(id);
  const dts = defenseTargets(ctx.ai, isLive);
  for (let i = dts.length - 1; i >= 0; i -= 1) {
    const dt = dts[i] ?? NO_ENTITY;
    if (isAggressive(ctx, dt) && distance(ctx, dt) < SCANNER_RANGE) {
      return true;
    }
    // this is safe to do mid-loop as dts is a copy of the
    // actual defense target list
    removeDefenseTarget(ctx.ai, dt, isLive);
  }
  const group = groupOf(ctx, self);
  if (group !== NO_ENTITY) {
    const gs = groupShips(ctx, group);
    for (let i = gs.length - 1; i >= 0; i -= 1) {
      if (fightsAggressively(ctx, gs[i] ?? NO_ENTITY)) return true;
    }
  }
  const es = escortGroupShips(ctx, self);
  for (let i = es.length - 1; i >= 0; i -= 1) {
    if (fightsAggressively(ctx, es[i] ?? NO_ENTITY)) return true;
  }
  writeEntry(ctx.ai, "cargodemandpaid", -1);
  return false;
}

/**
 * Another ship's `AIScript.oolite_intership` cargo demand as the pirate
 * conditions read it (`sharedParam`, undefined without a started priority
 * AI); the ship's own fields for itself.
 */
function demandOf(
  ctx: AiContext,
  ship: EntityId,
): SharedCargoDemandView | undefined {
  if (ship === ctx.self) {
    return {
      cargodemand: cargoDemand(ctx.ai, "cargodemand"),
      cargodemanded: cargoDemand(ctx.ai, "cargodemanded"),
      cargodemandmet: cargoDemand(ctx.ai, "cargodemandmet"),
      cargodemandpaid: cargoDemand(ctx.ai, "cargodemandpaid"),
    };
  }
  return ship === NO_ENTITY ? undefined : ctx.view.sharedParam(ship, "cd");
}

/**
 * `recorder.AIScript.oolite_intership.cargodemandmet = true` (`:2081`): the
 * ship's own field, else the closed cross-ship write (D-16, D-22,
 * `control-impl.ts`), as `playerRoleAssessment` writes `prole`.
 */
function markDemandMet(ctx: AiContext, recorder: EntityId): void {
  if (recorder === ctx.self) {
    setCargoDemand(ctx.ai, "cargodemandmet", 1);
  } else {
    ctx.ctl.writeShared(ctx.self, recorder, "cd", "cargodemandmet", true);
  }
}

/**
 * `conditionCargoDemandsMet` (`:2028-2086`) with the tree's
 * `oolite_flag_watchForCargo` given: the condition itself
 * (`conditionCargoDemandsMet`) reads it from the tree constants, and the
 * replay passes the flag the oracle's entry recorded until plan 23.1-15 adds
 * the pirate trees' constants.
 *
 * - Without the flag Oolite logs that the AI asks without it and answers
 *   true (`:2030-2034`).
 * - Nothing seen (`oolite_cargoDropped`, the `cd` entry 4, -1 unset) is false.
 * - The demand is the group leader's when it has one above 0 (met: true), else
 *   that of the group's first ship (`group.ships[0]`, `:2045`; the view lists
 *   ascending ids where Oolite keeps the swap-removed order after a member
 *   left: todo `2026-12-05-group-member-order-after-removal.md`), else, with
 *   no group, the ship's own.
 * - No demand is true ("no demand made"); a demand no larger than what was
 *   seen is marked met on its recorder (`markDemandMet`) and is true; else
 *   false.
 */
export function cargoDemandsMet(
  ctx: AiContext,
  watchForCargo: boolean,
): boolean {
  if (!watchForCargo) {
    // Oolite logs the missing 'oolite_flag_watchForCargo' here (:2032).
    return true;
  }
  const seen = readEntry(ctx.ai, "cargoDropped");
  if (seen !== -1) {
    let recorder = NO_ENTITY;
    let demand = 0;
    const group = groupOf(ctx, ctx.self);
    if (group !== NO_ENTITY) {
      const leader = leaderOf(ctx, group);
      const leaderDemand = demandOf(ctx, leader);
      if (leaderDemand !== undefined && leaderDemand.cargodemanded > 0) {
        if (isPackedTruthy(leaderDemand.cargodemandmet)) return true;
        recorder = leader;
        demand = leaderDemand.cargodemanded;
      } else {
        const first = groupShips(ctx, group)[0] ?? NO_ENTITY;
        const firstDemand = demandOf(ctx, first);
        if (firstDemand !== undefined && firstDemand.cargodemanded > 0) {
          demand = firstDemand.cargodemanded;
          if (isPackedTruthy(firstDemand.cargodemandmet)) return true;
          recorder = first;
        }
      }
    } else {
      const own = cargoDemand(ctx.ai, "cargodemanded");
      if (own > 0) {
        if (isPackedTruthy(cargoDemand(ctx.ai, "cargodemandmet"))) return true;
        demand = own;
        recorder = ctx.self;
      }
    }
    if (demand === 0) {
      return true; // no demand made
    }
    if (demand <= seen) {
      markDemandMet(ctx, recorder);
      return true;
    }
  }
  return false;
}

/** `conditionCargoDemandsMet` (`:2028-2086`): see `cargoDemandsMet`. */
export function conditionCargoDemandsMet(ctx: AiContext): boolean {
  return cargoDemandsMet(ctx, treeFlag(ctx, "watchForCargo"));
}

/**
 * `conditionGroupHasEnoughLoot` (`:2089-2128`): the hold space in use and,
 * on ships with cargo scoops, still available, of the ship alone or of its
 * group (last first); the threshold of 0.33 grows by 0.25 when the group's
 * attrition is reached and by 0.25 when its supplies are low. Enough when
 * the space available is under the threshold's share of the whole, or none.
 */
export function conditionGroupHasEnoughLoot(ctx: AiContext): boolean {
  let used = 0;
  let available = 0;
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) {
    used = ctx.view.cargoSpace(ctx.self).used;
    if (ctx.view.equipment(ctx.self, "EQ_CARGO_SCOOPS")) {
      available = ctx.view.cargoSpace(ctx.self).available;
    }
  } else {
    const gs = groupShips(ctx, group);
    for (let i = gs.length - 1; i >= 0; i -= 1) {
      const ship = gs[i] ?? NO_ENTITY;
      used += ctx.view.cargoSpace(ship).used;
      if (ctx.view.equipment(ship, "EQ_CARGO_SCOOPS")) {
        available += ctx.view.cargoSpace(ship).available;
      }
    }
  }
  let threshold = 0.33; // normally retreat at 2/3 hold
  if (conditionGroupAttritionReached(ctx)) {
    threshold += 0.25; // if losing ships, take off a 1/4 of hold space
  }
  if (conditionGroupSuppliesLow(ctx)) {
    threshold += 0.25; // if running out of supplies, take off a 1/4 of hold space
  }
  return available < (available + used) * threshold || available === 0;
}

/**
 * `conditionScannerContainsCleanShip` (`:2161-2166`): a scanned neutral or
 * police ship with no bounty.
 */
export function conditionScannerContainsCleanShip(ctx: AiContext): boolean {
  return checkScannerWithPredicate(ctx, (c, s) => {
    const scanClass = scanClassOf(c, s);
    return (
      (scanClass === "CLASS_NEUTRAL" || scanClass === "CLASS_POLICE") &&
      bountyOf(c, s) === 0
    );
  });
}

/**
 * `conditionScannerContainsHunters` (`:2223-2228`): a scanned ship with a
 * primary role in `oolite-bounty-hunter`, a police ship, or the main station.
 */
export function conditionScannerContainsHunters(ctx: AiContext): boolean {
  return checkScannerWithPredicate(
    ctx,
    (c, s) =>
      primaryRoleIn(c, s, "oolite-bounty-hunter") ||
      scanClassOf(c, s) === "CLASS_POLICE" ||
      (isStation(c, s) && s === c.view.mainStation()),
  );
}

/**
 * `conditionScannerContainsPirateLeader` (`:2287-2292`): a scanned ship that
 * leads its group and is in `oolite-pirate-leader`.
 */
export function conditionScannerContainsPirateLeader(ctx: AiContext): boolean {
  return checkScannerWithPredicate(ctx, (c, s) => {
    const group = groupOf(c, s);
    return (
      group !== NO_ENTITY &&
      leaderOf(c, group) === s &&
      shipInRoleCategory(c, s, "oolite-pirate-leader")
    );
  });
}

/**
 * `conditionScannerContainsPirateVictims` (`:2295-2304`): a scanned ship that
 * is not the last victim (`oolite_lastPirateVictim`), is in
 * `oolite-pirate-victim`, can carry cargo (`cargoSpaceCapacity > 0`) and has
 * not paid up: no `oolite_intership` (the player, a ship without a started
 * priority AI) or no truthy `cargodemandpaid` in it.
 */
export function conditionScannerContainsPirateVictims(ctx: AiContext): boolean {
  const lpv = readEntry(ctx.ai, "lastPirateVictim");
  return checkScannerWithPredicate(ctx, (c, s) => {
    // is a pirate victim
    // can carry cargo
    // hasn't already paid up
    return (
      s !== lpv &&
      shipInRoleCategory(c, s, "oolite-pirate-victim") &&
      c.view.cargoSpace(s).capacity > 0 &&
      !isPackedTruthy(c.view.sharedParam(s, "cd")?.cargodemandpaid ?? -1)
    );
  });
}

/**
 * `conditionScannerContainsShipAttackingPirate` (`:2379-2384`): a scanned
 * ship with a hostile target that is a pirate (`isPirate`).
 */
export function conditionScannerContainsShipAttackingPirate(
  ctx: AiContext,
): boolean {
  return checkScannerWithPredicate(ctx, (c, s) => {
    const target = targetOf(c, s);
    return (
      target !== NO_ENTITY && c.view.hasHostileTarget(s) && isPirate(c, target)
    );
  });
}

/**
 * `conditionGroupIsSeparated` (`:1838-1864`): false without a group (Oolite's
 * bare `return;`); else the distance from the cached position to the group's
 * leader, or to its first ship without one, beyond scanner range, or twice
 * that from a station leader.
 */
export function conditionGroupIsSeparated(ctx: AiContext): boolean {
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) return false;
  let leader = leaderOf(ctx, group);
  if (leader === NO_ENTITY) leader = groupShips(ctx, group)[0] ?? NO_ENTITY;
  if (isStation(ctx, leader)) {
    // can get 2x as far from station
    return distance(ctx, leader) > SCANNER_RANGE * 2;
  }
  return distance(ctx, leader) > SCANNER_RANGE;
}

/**
 * `conditionHasSelectedPlanet` (`:1867-1876`): a selected planet
 * (`oolite_selectedPlanet`, the `pln` parameter) that is no longer valid or
 * not a planet is forgotten and the answer is false.
 */
export function conditionHasSelectedPlanet(ctx: AiContext): boolean {
  const planet = getParameter(ctx, "pln");
  if (
    planet !== null &&
    planet !== NO_ENTITY &&
    (!ctx.view.isValid(planet) || ctx.view.body(planet)?.kind !== "planet")
  ) {
    setParameter(ctx, "pln", null);
    return false;
  }
  return planet !== null;
}

/**
 * `conditionInNovaSpace` (`:1925-1928`): always false, as no system goes
 * nova (FIDELITY E-323): `system.sun.hasGoneNova` and `isGoingNova` are
 * never true.
 */
export function conditionInNovaSpace(): boolean {
  return false;
}

/**
 * `this.distance(point)` (`:780-791`) for a vector: from the position cached
 * in `__cache` (cached now when unset), as `engine.distance` for an entity.
 */
function distanceToPoint(ctx: AiContext, point: Vec3): number {
  let from = cachedPosition(ctx.ai);
  if (from === null) {
    const self = ctx.view.body(ctx.self);
    if (self === undefined) return 0;
    setCachedPosition(ctx.ai, self.position);
    from = self.position;
  }
  return length(sub(point, from));
}

/**
 * `conditionNearDestination` (`:1945-1948`): the ship's `destination` lies
 * within its `desiredRange` of the cached position.
 */
export function conditionNearDestination(ctx: AiContext): boolean {
  const ship = ctx.view.ship(ctx.self);
  if (ship === undefined) return false;
  return distanceToPoint(ctx, ship.destination) < ship.desiredRange;
}

/**
 * `conditionCanScoopCargo` (`:2484-2497`), cached in
 * `__cache.oolite_conditionCanScoopCargo` (-1 unset, 0, 1): no free hold space
 * or no cargo scoops is false.
 */
export function conditionCanScoopCargo(ctx: AiContext): boolean {
  const cached = cacheEntry(ctx.ai, "conditionCanScoopCargo");
  if (cached !== -1) return cached === 1;
  if (
    ctx.view.cargoSpace(ctx.self).available === 0 ||
    !ctx.view.equipment(ctx.self, "EQ_CARGO_SCOOPS")
  ) {
    setCacheEntry(ctx.ai, "conditionCanScoopCargo", 0);
    return false;
  }
  setCacheEntry(ctx.ai, "conditionCanScoopCargo", 1);
  return true;
}

/**
 * `conditionHasMothership` (`:2581-2584`): the group has a leader that is not
 * the ship.
 */
export function conditionHasMothership(ctx: AiContext): boolean {
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) return false;
  const leader = leaderOf(ctx, group);
  return leader !== NO_ENTITY && leader !== ctx.self;
}

/**
 * `conditionHasWaypoint` (`:2633-2636`): `oolite_waypoint` (the `wpcur`
 * parameter) is set.
 */
export function conditionHasWaypoint(ctx: AiContext): boolean {
  return getParameter(ctx, "wpcur") !== null;
}

/**
 * `conditionIsGroupLeader` (`:2671-2678`): true without a group, else whether
 * the ship leads it.
 */
export function conditionIsGroupLeader(ctx: AiContext): boolean {
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) return true;
  return leaderOf(ctx, group) === ctx.self;
}

/**
 * `conditionScannerContainsSalvageForGroup` (`:2339-2364`). The group's best
 * scooping speed is kept in
 * `__ltcache.oolite_conditionScannerContainsSalvageForGroup` (-1 unset); an
 * unset or 0 entry is recomputed on every call (Oolite's `!0`): the ship's
 * own `maxSpeed` when it can scoop (`conditionCanScoopCargo`), then the
 * fastest ship of its group, last first, with free hold space and scoops.
 * The scan then looks for salvage, a body in space of `CLASS_CARGO` with a
 * commodity slower than that (always drawing its offset, `:705`); the
 * commodity is `SALVAGE_POD_COMMODITY`, null while collection is cut.
 */
export function conditionScannerContainsSalvageForGroup(
  ctx: AiContext,
): boolean {
  if (
    !isPackedTruthy(
      ltcacheEntry(ctx.ai, "conditionScannerContainsSalvageForGroup"),
    )
  ) {
    let maxspeed = 0;
    if (conditionCanScoopCargo(ctx)) {
      maxspeed = ctx.view.ship(ctx.self)?.maxSpeed ?? 0;
    }
    const group = groupOf(ctx, ctx.self);
    if (group !== NO_ENTITY) {
      const gs = groupShips(ctx, group);
      for (let i = gs.length - 1; i >= 0; i -= 1) {
        const ship = gs[i] ?? NO_ENTITY;
        const speed = ctx.view.ship(ship)?.maxSpeed ?? 0;
        if (
          ctx.view.cargoSpace(ship).available > 0 &&
          ctx.view.equipment(ship, "EQ_CARGO_SCOOPS") &&
          speed > maxspeed
        ) {
          maxspeed = speed;
        }
      }
    }
    setLtcacheEntry(
      ctx.ai,
      "conditionScannerContainsSalvageForGroup",
      maxspeed,
    );
  }
  return checkScannerWithPredicate(
    ctx,
    (c, s) =>
      isLiveBody(c, s) &&
      scanClassOf(c, s) === "CLASS_CARGO" &&
      SALVAGE_POD_COMMODITY !== null &&
      (c.view.body(s)?.speed ?? 0) <
        ltcacheEntry(c.ai, "conditionScannerContainsSalvageForGroup"),
  );
}

/**
 * `conditionScannerContainsSalvageForMe` (`:2367-2376`): false with no draw
 * when the ship cannot scoop (`:2369-2372`); else a scan for salvage slower
 * than its own `maxSpeed` (drawing its offset, `:705`), the commodity term
 * cut as in `conditionScannerContainsSalvageForGroup`.
 */
export function conditionScannerContainsSalvageForMe(ctx: AiContext): boolean {
  if (!conditionCanScoopCargo(ctx)) {
    return false;
  }
  return checkScannerWithPredicate(
    ctx,
    (c, s) =>
      isLiveBody(c, s) &&
      scanClassOf(c, s) === "CLASS_CARGO" &&
      SALVAGE_POD_COMMODITY !== null &&
      (c.view.body(s)?.speed ?? 0) < (c.view.ship(c.self)?.maxSpeed ?? 0),
  );
}

/**
 * The pirate conditions by Oolite name (the reachability guard reads the
 * keys; plan 23.1-15 registers them), frozen.
 */
export const PIRATE_CONDITIONS = Object.freeze({
  conditionCanScoopCargo,
  conditionCargoDemandsMet,
  conditionCombatOddsExcellent,
  conditionCombatOddsGood,
  conditionGroupAttritionReached,
  conditionGroupHasEnoughLoot,
  conditionGroupIsSeparated,
  conditionHasMothership,
  conditionHasSelectedPlanet,
  conditionHasWaypoint,
  conditionInCombatWithHostiles,
  conditionInNovaSpace,
  conditionIsGroupLeader,
  conditionNearDestination,
  conditionScannerContainsCleanShip,
  conditionScannerContainsHunters,
  conditionScannerContainsPirateLeader,
  conditionScannerContainsPirateVictims,
  conditionScannerContainsSalvageForGroup,
  conditionScannerContainsSalvageForMe,
  conditionScannerContainsShipAttackingPirate,
});
