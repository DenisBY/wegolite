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

import type { AiContext } from "../types.js";
import {
  checkScannerWithPredicate,
  isPackedTruthy,
  shipInRoleCategory,
} from "./helpers.js";
import { readEntry } from "./state.js";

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
 * The pirate conditions by Oolite name (the reachability guard reads the
 * keys; plan 23.1-15 registers them), frozen.
 */
export const PIRATE_CONDITIONS = Object.freeze({
  conditionScannerContainsPirateVictims,
});
