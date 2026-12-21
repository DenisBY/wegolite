// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law conditions of the priority AI (AI-04, AI-05; Phase 25 plan 25-07):
 * the conditions the police, hunter and defence-ship scripts reach that the
 * trader, escort and pirate ports do not cover, `oolite-priorityai.js` (pin
 * 7437f22) ported condition by condition, each under its Oolite name in
 * `LAW_CONDITIONS` and with its source lines in its doc.
 *
 * - **Reads.** Every fact is read through `ctx.view` at the call (D-16, D-22).
 *   Oolite's `isInSpace` holds for every body the view answers.
 * - **Draws.** `checkScannerWithPredicate`'s scan offset (`:705`) and the coin
 *   flip (`:2564`), through `ctx.random()` at the JS site.
 * - **Writes.** The distress call and the caches go to their existing slots
 *   (D-24, no new key).
 */

import { TICKS_PER_SECOND } from "../time.js";
import type { EntityId, ScanClass } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { conditionCanScoopCargo } from "./conditions-pirate.js";
import { distance, getParameter, setParameter } from "./engine.js";
import {
  SCANNER_RANGE,
  bountyOf,
  checkScannerWithPredicate,
  fineThreshold,
  groupOf,
  homeStation,
  isAggressive,
  isDerelict,
  isFighting,
  isPlayer,
  isStation,
  leaderOf,
  primaryRoleIn,
  scanClassOf,
  targetOf,
} from "./helpers.js";

/**
 * `conditionMothershipIsAttackingHostileTarget` (`:1729-1741`):
 * `conditionMothershipIsAttacking` whose target is itself aggressive. For a
 * defence ship the mothership is the station that leads its group.
 */
export function conditionMothershipIsAttackingHostileTarget(
  ctx: AiContext,
): boolean {
  const leader = leaderOf(ctx, groupOf(ctx, ctx.self));
  if (leader === NO_ENTITY || leader === ctx.self) return false;
  const target = targetOf(ctx, leader);
  return (
    target !== NO_ENTITY &&
    isFighting(ctx, leader) &&
    isAggressive(ctx, target) &&
    distance(ctx, target) < SCANNER_RANGE
  );
}

/**
 * `conditionScannerContainsEscapePods` (`:2177-2186`, FIDELITY E-368): false
 * when the ship cannot scoop cargo (`conditionCanScoopCargo`, `:2179-2182`),
 * before the scan and its draw; the police hulls of the base game have no
 * scoops and no hold, so their answer is always false. Else a scan for an
 * escape capsule slower than the ship's top speed: the view's
 * `escapeCapsule` fact is Oolite's `primaryRole == "escape-capsule"`, the
 * class `CLASS_CARGO`, and the speed the total velocity's magnitude
 * (`velocity.magnitude()`). Every body the scan holds is in space, a capsule
 * in another ship's tow too (`isInSpace` includes `STATUS_BEING_SCOOPED`,
 * `Entity.m:1033-1048`).
 */
export function conditionScannerContainsEscapePods(ctx: AiContext): boolean {
  return (
    conditionCanScoopCargo(ctx) &&
    checkScannerWithPredicate(ctx, (c, s) => {
      const body = c.view.body(s);
      return (
        body?.escapeCapsule === true &&
        body.scanClass === "CLASS_CARGO" &&
        body.totalSpeed < (c.view.ship(c.self)?.maxSpeed ?? 0)
      );
    })
  );
}

/**
 * `conditionScannerContainsFineableOffender` (`:2186-2196`): an offender from
 * 1 to the fine threshold that no police ship has marked yet, a neutral ship or
 * the player, and no derelict.
 */
export function conditionScannerContainsFineableOffender(
  ctx: AiContext,
): boolean {
  return checkScannerWithPredicate(ctx, (c, s) => {
    const threshold = fineThreshold(c);
    const bounty = bountyOf(c, s);
    return (
      bounty <= threshold &&
      bounty > 0 &&
      !c.view.markedForFines(s) &&
      (scanClassOf(c, s) === "CLASS_NEUTRAL" || isPlayer(c, s)) &&
      !isDerelict(c, s)
    );
  });
}

/** The scan classes no offender scan takes (`:2201`, `:2209`, `:2218`). */
const NEVER_OFFENDERS = Object.freeze<(ScanClass | undefined)[]>([
  "CLASS_CARGO",
  "CLASS_ROCK",
  "CLASS_BUOY",
]);

/** The offender predicate: wanted for more than `limit`, and a ship. */
function isWantedOver(ctx: AiContext, id: EntityId, limit: number): boolean {
  return (
    bountyOf(ctx, id) > limit && !NEVER_OFFENDERS.includes(scanClassOf(ctx, id))
  );
}

/**
 * `conditionScannerContainsFugitive` (`:2198-2203`): an offender over 50, the
 * limit in every system.
 */
export function conditionScannerContainsFugitive(ctx: AiContext): boolean {
  return checkScannerWithPredicate(ctx, (c, s) => isWantedOver(c, s, 50));
}

/**
 * `conditionScannerContainsHuntableOffender` (`:2205-2211`): an offender over
 * half the fine threshold.
 */
export function conditionScannerContainsHuntableOffender(
  ctx: AiContext,
): boolean {
  return checkScannerWithPredicate(ctx, (c, s) =>
    isWantedOver(c, s, fineThreshold(c) / 2),
  );
}

/**
 * `conditionScannerContainsSeriousOffender` (`:2214-2220`): an offender over
 * the fine threshold, who is attacked and not fined.
 */
export function conditionScannerContainsSeriousOffender(
  ctx: AiContext,
): boolean {
  return checkScannerWithPredicate(ctx, (c, s) =>
    isWantedOver(c, s, fineThreshold(c)),
  );
}

/**
 * `conditionScannerContainsSuspiciousShip` (`:2404-2409`): a ship whose primary
 * role the police dislike (the player's by its assessed role).
 */
export function conditionScannerContainsSuspiciousShip(
  ctx: AiContext,
): boolean {
  return checkScannerWithPredicate(ctx, (c, s) =>
    primaryRoleIn(c, s, "oolite-police-dislike"),
  );
}

/** `conditionCoinFlip` (`:2562-2565`): one draw, true below 0.5. */
export function conditionCoinFlip(ctx: AiContext): boolean {
  return ctx.random() < 0.5;
}

/** `conditionGroupLeaderIsStation` (`:2569-2572`). */
export function conditionGroupLeaderIsStation(ctx: AiContext): boolean {
  return isStation(ctx, leaderOf(ctx, groupOf(ctx, ctx.self)));
}

/** How long a distress call is worth an answer (`ts+30`, `:2598`), in ticks. */
const DISTRESS_TICKS = 30 * TICKS_PER_SECOND;

/**
 * `conditionHasReceivedDistressCall` (`:2592-2608`): the remembered call while
 * both ships are in space, the sender is on the scanner and the call is at
 * most 30 s old; any other call is forgotten.
 */
export function conditionHasReceivedDistressCall(ctx: AiContext): boolean {
  const [sender = NO_ENTITY, aggressor = NO_ENTITY, at = 0] =
    getParameter(ctx, "dist") ?? [];
  if (
    !ctx.view.isValid(aggressor) ||
    !ctx.view.isValid(sender) ||
    distance(ctx, sender) > SCANNER_RANGE ||
    at + DISTRESS_TICKS < ctx.view.tick
  ) {
    setParameter(ctx, "dist", null);
    return false;
  }
  return true;
}

/** `conditionHomeStationExists` (`:1892-1895`). */
export function conditionHomeStationExists(ctx: AiContext): boolean {
  return homeStation(ctx) !== NO_ENTITY;
}

/** `conditionHomeStationNearby` (`:1898-1906`): the home station is on the scanner. */
export function conditionHomeStationNearby(ctx: AiContext): boolean {
  const home = homeStation(ctx);
  return home !== NO_ENTITY && distance(ctx, home) < SCANNER_RANGE;
}

/**
 * The law conditions by Oolite name (the reachability guard reads the keys;
 * plan 25-10 uses them in the law trees), frozen.
 */
export const LAW_CONDITIONS = Object.freeze({
  conditionCoinFlip,
  conditionGroupLeaderIsStation,
  conditionHasReceivedDistressCall,
  conditionHomeStationExists,
  conditionHomeStationNearby,
  conditionMothershipIsAttackingHostileTarget,
  conditionScannerContainsEscapePods,
  conditionScannerContainsFineableOffender,
  conditionScannerContainsFugitive,
  conditionScannerContainsHuntableOffender,
  conditionScannerContainsSeriousOffender,
  conditionScannerContainsSuspiciousShip,
});
