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
 * the fuel term is Oolite's. `conditionPatrolIsOver` (plan 23.1-08) also
 * reads the ship's odometer through `ctx.view.distanceTravelled` (OQ6, the
 * float32 `distanceTravelled` of `../../npc/flight.ts`). No condition here
 * draws or holds decoded state across a `ctx.ctl` call (R2-M7).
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

/** `conditionPatrolIsOver`'s default patrol length in metres (`:2704`, 200 km). */
const DEFAULT_PATROL_LENGTH = 200_000;

/**
 * The distance below which low supplies never end a patrol (`:2706`), so a
 * ship set up with low supplies at creation does not turn home at launch.
 */
const SUPPLIES_PATROL_FLOOR = 20_000;

/**
 * `conditionPatrolIsOver` (`:2698-2707`, plan 23.1-08): the patrol is over
 * past the patrol length, or past 20 km when supplies are low
 * (`conditionSuppliesLow`, read only past 20 km, as Oolite's `&&` does). The
 * distance is the ship's odometer (`ctx.view.distanceTravelled`, OQ6).
 *
 * Oolite reads the patrol length from `oolite_patrolLength` and falls back to
 * 200 km when it is unset. No script in the reach sets that parameter, so the
 * 200 km default is the only length, and the key has no slot (D-24: no new
 * parameter key).
 */
export function conditionPatrolIsOver(ctx: AiContext): boolean {
  const travelled = ctx.view.distanceTravelled(ctx.self);
  return (
    travelled > DEFAULT_PATROL_LENGTH ||
    (travelled > SUPPLIES_PATROL_FLOOR && conditionSuppliesLow(ctx))
  );
}

/**
 * The supplies conditions by Oolite name (the reachability guard reads the
 * keys), frozen.
 */
export const SUPPLIES_CONDITIONS = Object.freeze({
  conditionGroupSuppliesLow,
  conditionPatrolIsOver,
  conditionSuppliesLow,
});
