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

import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { groupOf, groupShips } from "./helpers.js";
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
 * `conditionGroupSuppliesLow` (`:1483-1497`): over half the group is low on
 * supplies. A ship with no group answers its own `damageAssessment() > 0`;
 * otherwise every member's count is summed, from the last ship of
 * `group.ships` to the first, and compared with half the group's size, so a
 * group of one weighs its own count against 0.5. Not cached.
 */
export function conditionGroupSuppliesLow(ctx: AiContext): boolean {
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) {
    return ctx.view.damageAssessment(ctx.self) > 0;
  }
  const ships = groupShips(ctx, group);
  let assessment = 0;
  for (let i = ships.length - 1; i >= 0; i -= 1) {
    const ship = ships[i];
    if (ship !== undefined) assessment += ctx.view.damageAssessment(ship);
  }
  // over half ships have low supplies
  return assessment > ships.length / 2;
}

/**
 * The supplies conditions by Oolite name (the reachability guard reads the
 * keys), frozen.
 */
export const SUPPLIES_CONDITIONS = Object.freeze({
  conditionGroupSuppliesLow,
  conditionSuppliesLow,
});
