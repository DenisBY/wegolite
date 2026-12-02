// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The route, station, witchspace and cargo conditions of the priority AI
 * that the trader and escort trees reach (AI-02, AI-03; Phase 23 plan 23-14):
 * `oolite-priorityai.js` (pin 7437f22) ported condition by condition, each
 * under its Oolite name in `ROUTE_CONDITIONS`.
 *
 * The trader's hold is read through `WorldView.holdComposition`, drawn
 * without stored state (D-15): Wegolite keeps only a capsule count, and the
 * view derives the hold from the stateless "hold" fork through the one goods
 * sampler. The AI zone never draws it itself.
 */

import type { AiContext } from "../types.js";
import { treeFlag } from "./flags.js";
import { ltcacheEntry, setLtcacheEntry } from "./state.js";

/** A packed `__ltcache` flag (-1 unset, 0 false, 1 true). */
const FLAG_FALSE = 0;
const FLAG_TRUE = 1;

/**
 * `conditionCargoIsProfitableHere` (`:2500-2559`), in the C's order:
 *
 * - only a ship with a route (home and destination differ) checks the route
 *   first: its destination is always profitable, its home never (`:2503-2517`),
 *   and a tree that does not dock until its destination is never profitable
 *   in transit (`:2518-2522`); all before the hold is read;
 * - no main station, false (`:2525-2528`);
 * - else the long-term cache (`:2530-2556`): an empty hold
 *   (`cargoSpaceUsed == 0`) caches false before any sampling; otherwise the
 *   sum over the hold, from its last commodity to its first, of
 *   `price_economic x multiplier x quantity`, where the multiplier is 1 when
 *   the economy is nearer the commodity's import peak than its export peak
 *   and -1 otherwise, cached as `profit >= 0` for the 60 s of `__ltcache`.
 *
 * Without the system facts the hold reads empty and the market lists no
 * commodity, so the sum is 0 (profitable), the answer Oolite gives an empty
 * sum; the AI never runs without the facts (plan 23-24). A commodity the
 * market does not list adds nothing (Oolite would throw reading it; the hold
 * is drawn from the same goods, so it cannot happen).
 */
export function conditionCargoIsProfitableHere(ctx: AiContext): boolean {
  const view = ctx.view;
  const route = view.systems(ctx.self);
  const systemId = view.systemInfo()?.systemId;
  // only consider these values if the ship has a route defined
  if (route.home !== route.destination) {
    // cargo is always considered profitable in the designated destination
    if (route.destination > -1 && route.destination === systemId) return true;
    // cargo is never considered profitable in the designated source system
    if (route.home > -1 && route.home === systemId) return false;
    // and allow ships to be given multi-system trips if wanted
    if (treeFlag(ctx, "noDockingUntilDestination")) return false;
  }
  if (!view.isValid(view.mainStation())) return false;

  const cached = ltcacheEntry(ctx.ai, "conditionCargoIsProfitableHere");
  if (cached === FLAG_FALSE || cached === FLAG_TRUE) {
    return cached === FLAG_TRUE;
  }
  let profitable: boolean;
  if (view.cargoSpace(ctx.self).used === 0) {
    profitable = false;
  } else {
    const cargo = view.holdComposition(ctx.self);
    const economy = view.systemInfo()?.economy ?? 0;
    let profit = 0;
    for (let i = cargo.length - 1; i >= 0; i -= 1) {
      const held = cargo[i];
      const market =
        held === undefined ? undefined : view.marketCommodity(held.commodity);
      if (held === undefined || market === undefined) continue;
      const exDiff = Math.abs(economy - market.peakExport) * 2;
      const imDiff = Math.abs(economy - market.peakImport) * 2;
      // if closer to the importer, the commodity is probably profitable here
      const multiplier = exDiff > imDiff ? 1 : -1;
      profit += market.priceEconomic * multiplier * held.quantity;
    }
    profitable = profit >= 0;
  }
  setLtcacheEntry(
    ctx.ai,
    "conditionCargoIsProfitableHere",
    profitable ? FLAG_TRUE : FLAG_FALSE,
  );
  return profitable;
}

/**
 * The route, station, witchspace and cargo conditions by Oolite name (the
 * reachability guard of plan 23-25 reads the keys), frozen.
 */
export const ROUTE_CONDITIONS = Object.freeze({
  conditionCargoIsProfitableHere,
});
