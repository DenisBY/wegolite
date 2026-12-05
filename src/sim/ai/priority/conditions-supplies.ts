// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The supplies conditions of the priority AI that the pirate trees reach
 * (AI-04; Phase 23.1 plan 23.1-07): `oolite-priorityai.js` (pin 7437f22)
 * ported condition by condition, each under its Oolite name in
 * `SUPPLIES_CONDITIONS`.
 *
 * They read the engine's `ship.damageAssessment()` through
 * `ctx.view.damageAssessment` (D-16, D-22), whose missile term counts as
 * satisfied while NPC missiles are cut (owner decision D-29, FIDELITY E-341);
 * the fuel term is Oolite's. No condition here draws or holds decoded state
 * across a `ctx.ctl` call (R2-M7).
 */

import type { AiContext } from "../types.js";
import { ltcacheEntry, setLtcacheEntry } from "./state.js";

/** A cached `__ltcache` flag: false and true (-1 is unset). */
const FLAG_FALSE = 0;
const FLAG_TRUE = 1;

/**
 * `conditionSuppliesLow` (`:1769-1777`): the ship's `damageAssessment() > 0`,
 * kept in `__ltcache.oolite_conditionSuppliesLow` for the 60 s of the
 * long-term cache (D-24: the existing slot, no new key).
 */
export function conditionSuppliesLow(ctx: AiContext): boolean {
  const cached = ltcacheEntry(ctx.ai, "conditionSuppliesLow");
  if (cached === FLAG_FALSE || cached === FLAG_TRUE) {
    return cached === FLAG_TRUE;
  }
  const low = ctx.view.damageAssessment(ctx.self) > 0;
  setLtcacheEntry(ctx.ai, "conditionSuppliesLow", low ? FLAG_TRUE : FLAG_FALSE);
  return low;
}

/**
 * The supplies conditions by Oolite name (the reachability guard reads the
 * keys), frozen.
 */
export const SUPPLIES_CONDITIONS = Object.freeze({
  conditionSuppliesLow,
});
