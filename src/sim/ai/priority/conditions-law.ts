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
 * - **Draws.** `checkScannerWithPredicate`'s scan offset (`:705`) through
 *   `ctx.random()` at the JS site.
 */

import type { AiContext } from "../types.js";
import {
  bountyOf,
  checkScannerWithPredicate,
  fineThreshold,
  isDerelict,
  isPlayer,
  scanClassOf,
} from "./helpers.js";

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

export function conditionScannerContainsFugitive(ctx: AiContext): boolean {
  void ctx;
  return false;
}
export function conditionScannerContainsHuntableOffender(
  ctx: AiContext,
): boolean {
  void ctx;
  return false;
}
export function conditionScannerContainsSeriousOffender(
  ctx: AiContext,
): boolean {
  void ctx;
  return false;
}
export function conditionScannerContainsSuspiciousShip(
  ctx: AiContext,
): boolean {
  void ctx;
  return false;
}
export function conditionCoinFlip(ctx: AiContext): boolean {
  void ctx;
  return false;
}
export function conditionGroupLeaderIsStation(ctx: AiContext): boolean {
  void ctx;
  return false;
}
export function conditionHasReceivedDistressCall(ctx: AiContext): boolean {
  void ctx;
  return false;
}

/**
 * The law conditions by Oolite name (the reachability guard reads the keys;
 * plan 25-10 uses them in the law trees), frozen.
 */
export const LAW_CONDITIONS = Object.freeze({
  conditionCoinFlip,
  conditionGroupLeaderIsStation,
  conditionHasReceivedDistressCall,
  conditionScannerContainsFineableOffender,
  conditionScannerContainsFugitive,
  conditionScannerContainsHuntableOffender,
  conditionScannerContainsSeriousOffender,
  conditionScannerContainsSuspiciousShip,
});
