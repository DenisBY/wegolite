// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The route, station, witchspace and cargo conditions of the priority AI
 * that the trader and escort trees reach (AI-02, AI-03; Phase 23 plan 23-14):
 * `oolite-priorityai.js` (pin 7437f22) ported condition by condition, each
 * under its Oolite name in `ROUTE_CONDITIONS`.
 *
 * The trader's hold is read through `WorldView.holdComposition`, the one list
 * of held pods a kill releases from too (`currentHold`,
 * `../../world/npc-hold.ts`, Phase 24 D-08). The AI zone never draws it itself.
 */

import { length, sub } from "../../math.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { EntityId } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { distance, getParameter, setParameter } from "./engine.js";
import { treeFlag } from "./flags.js";
import {
  SCANNER_RANGE,
  friendlyStation,
  hostileStation,
  isLiveBody,
  isStation,
} from "./helpers.js";
import {
  cacheEntry,
  ltcacheEntry,
  setCacheEntry,
  setLtcacheEntry,
  witchspaceDestinationOf,
} from "./state.js";

/** A condition as the tree walk calls it. */
export type RouteCondition = (ctx: AiContext) => boolean;

/** A packed cache flag (-1 unset, 0 false, 1 true). */
const FLAG_FALSE = 0;
const FLAG_TRUE = 1;

/** The distance within which a hostile station counts as nearby (`:1915`). */
const HOSTILE_STATION_RANGE = 51200;

/** `system.mainPlanet.radius * 4`: "near the main planet" (`:1937`, `:1981`). */
const PLANET_RADII = 4;

/** `this.ship.fuel < 7` (`:2003`): a full tank in light years. */
const SUNSKIM_FUEL_LY = 7;

/** `heatInsulation > 1000/this.ship.maxSpeed` (`:2005`). */
const SUNSKIM_INSULATION_SPEED = 1000;

/** `heatInsulation >= 12` (`:2005`). */
const SUNSKIM_INSULATION_ALWAYS = 12;

/** `system.sun.radius * 1.15` (`:1959`): the skim zone's bound. */
const READY_TO_SUNSKIM_RADII = 1.15;

/** The `ws` slot's entries (`state.ts`): entry tick, destination system, wormhole. */
const WS_DESTINATION = 1;
const WS_WORMHOLE = 2;

/** `this.ship.fuel` in light years: the view reports tenths (`Entity.fuel`). */
function fuelLy(ctx: AiContext): number {
  return ctx.view.fuel(ctx.self) / 10;
}

/** `getParameter("oolite_witchspaceDestination")`: a system id, Oolite's explicit -1, or null. */
function witchspaceDestination(ctx: AiContext): number | null {
  return witchspaceDestinationOf(
    getParameter(ctx, "ws")?.[WS_DESTINATION] ?? -1,
  );
}

/** `getParameter("oolite_selectedStation")`: the station id, `NO_ENTITY` for none. */
function selectedStation(ctx: AiContext): EntityId {
  return getParameter(ctx, "stn") ?? NO_ENTITY;
}

/** `__ltcache.oolite_nearestStation`: the station id, `NO_ENTITY` for none. */
function nearestStation(ctx: AiContext): EntityId {
  const station = ltcacheEntry(ctx.ai, "nearestStation");
  return station > 0 ? station : NO_ENTITY;
}

/** `system.mainPlanet` as a live body: its id and the body, undefined without one. */
function mainPlanetBody(
  ctx: AiContext,
): { readonly id: EntityId; readonly radius: number } | undefined {
  const id = ctx.view.mainPlanet();
  const body = id === NO_ENTITY ? undefined : ctx.view.body(id);
  return body === undefined ? undefined : { id, radius: body.radius };
}

/**
 * `conditionCanWitchspaceOnRoute` (`:1783-1795`): a hyperspace motor and a
 * chosen destination (`oolite_witchspaceDestination`, set by
 * `setWitchspaceRouteTo`, plan 23-16) within the ship's fuel in light years
 * (`system.info.distanceToSystem`, `view.distanceToSystem`).
 */
export function conditionCanWitchspaceOnRoute(ctx: AiContext): boolean {
  if (!ctx.view.hyperspaceMotor(ctx.self)) return false;
  const dest = witchspaceDestination(ctx);
  if (dest === null || dest === -1) return false;
  return ctx.view.distanceToSystem(dest) <= fuelLy(ctx);
}

/**
 * `conditionCanWitchspaceOut` (`:1798-1806`): a hyperspace motor and at
 * least one system within the ship's fuel in light years
 * (`system.info.systemsInRange`).
 */
export function conditionCanWitchspaceOut(ctx: AiContext): boolean {
  if (!ctx.view.hyperspaceMotor(ctx.self)) return false;
  return ctx.view.systemsInRange(fuelLy(ctx)).length > 0;
}

/**
 * `conditionFriendlyStationExists` (`:1808-1826`), cached for the think in
 * `__cache`: a friendly station among `system.stations`. A v2.4 system has
 * one station, the main station (`engine.ts` `nearestStation`), so the list
 * is the main station while it is live.
 */
export function conditionFriendlyStationExists(ctx: AiContext): boolean {
  const cached = cacheEntry(ctx.ai, "friendlyStationExists");
  if (cached === FLAG_FALSE || cached === FLAG_TRUE) {
    return cached === FLAG_TRUE;
  }
  const station = ctx.view.mainStation();
  const exists = isLiveBody(ctx, station) && friendlyStation(ctx, station);
  setCacheEntry(
    ctx.ai,
    "friendlyStationExists",
    exists ? FLAG_TRUE : FLAG_FALSE,
  );
  return exists;
}

/**
 * `conditionFriendlyStationNearby` (`:1828-1835`): the nearest station is
 * friendly and within scanner range.
 */
export function conditionFriendlyStationNearby(ctx: AiContext): boolean {
  const station = nearestStation(ctx);
  if (station === NO_ENTITY) return false;
  return (
    friendlyStation(ctx, station) && distance(ctx, station) < SCANNER_RANGE
  );
}

/**
 * `conditionHasSelectedStation` (`:1879-1887`): a selected station that is
 * no longer valid or no station is forgotten (the parameter set to null) and
 * answers false; otherwise true when one is selected.
 */
export function conditionHasSelectedStation(ctx: AiContext): boolean {
  const station = selectedStation(ctx);
  if (
    station !== NO_ENTITY &&
    (!ctx.view.isValid(station) || !isStation(ctx, station))
  ) {
    setParameter(ctx, "stn", null);
    return false;
  }
  return station !== NO_ENTITY;
}

/**
 * `conditionHostileStationNearby` (`:1909-1916`): the nearest station is
 * hostile and within 51.2 km.
 */
export function conditionHostileStationNearby(ctx: AiContext): boolean {
  const station = nearestStation(ctx);
  if (station === NO_ENTITY) return false;
  return (
    hostileStation(ctx, station) &&
    distance(ctx, station) < HOSTILE_STATION_RANGE
  );
}

/**
 * `conditionInInterstellarSpace` (`:1919-1922`): `system.isInterstellarSpace`.
 * Always false: Wegolite has no interstellar space (no misjump), so every
 * system the AI flies in is a star system. Plan 23-25's cut row.
 */
export const conditionInInterstellarSpace: RouteCondition = () => {
  return false;
};

/**
 * `conditionMainPlanetNearby` (`:1931-1942`): within four radii of the main
 * planet; false without one.
 */
export function conditionMainPlanetNearby(ctx: AiContext): boolean {
  const planet = mainPlanetBody(ctx);
  if (planet === undefined) return false;
  return distance(ctx, planet.id) < planet.radius * PLANET_RADII;
}

/**
 * `conditionReadyToSunskim` (`:1957-1960`; Phase 30, D-05): nearer than 1.15
 * sun radii to the sun's centre; false without a sun.
 */
export function conditionReadyToSunskim(ctx: AiContext): boolean {
  const sun = ctx.view.sun();
  const body = sun === NO_ENTITY ? undefined : ctx.view.body(sun);
  if (body === undefined) return false;
  return distance(ctx, sun) < body.radius * READY_TO_SUNSKIM_RADII;
}

/**
 * `conditionSelectedStationNearby` (`:1963-1971`): a selected station within
 * scanner range (`distance` of a station that is no longer a body reads to
 * the origin, as Oolite's converts a gone entity to the zero vector).
 */
export function conditionSelectedStationNearby(ctx: AiContext): boolean {
  const station = selectedStation(ctx);
  return station !== NO_ENTITY && distance(ctx, station) < SCANNER_RANGE;
}

/**
 * `conditionSelectedStationNearMainPlanet` (`:1973-1985`): the selected
 * station within four radii of the main planet; false without a planet or a
 * selected station that is a body.
 */
export function conditionSelectedStationNearMainPlanet(
  ctx: AiContext,
): boolean {
  const planet = mainPlanetBody(ctx);
  if (planet === undefined) return false;
  const station = selectedStation(ctx);
  const at =
    station === NO_ENTITY ? undefined : ctx.view.body(station)?.position;
  const centre = ctx.view.body(planet.id)?.position;
  if (at === undefined || centre === undefined) return false;
  return length(sub(centre, at)) < planet.radius * PLANET_RADII;
}

/**
 * `conditionSunskimPossible` (`:1998-2006`; Phase 30, D-05): a sun, fuel
 * under 7 LY (70 tenths), a fuel scoop (`EQ_FUEL_SCOOPS`), and heat
 * insulation above `1000 / maxSpeed` or at least 12. No Wegolite sun goes
 * nova, so the two nova arms always pass. A top speed of 0 gives infinity,
 * so the first arm fails and only insulation of at least 12 says yes.
 */
export function conditionSunskimPossible(ctx: AiContext): boolean {
  const sun = ctx.view.sun();
  if (sun === NO_ENTITY || ctx.view.body(sun) === undefined) return false;
  if (fuelLy(ctx) >= SUNSKIM_FUEL_LY) return false;
  if (!ctx.view.equipment(ctx.self, "EQ_FUEL_SCOOPS")) return false;
  const insulation = ctx.view.heatInsulation(ctx.self);
  const maxSpeed = ctx.view.ship(ctx.self)?.maxSpeed ?? 0;
  return (
    insulation > SUNSKIM_INSULATION_SPEED / maxSpeed ||
    insulation >= SUNSKIM_INSULATION_ALWAYS
  );
}

/**
 * `conditionWitchspaceEntryRequested` (`:2710-2713`): a wormhole was
 * suggested (`oolite_witchspaceWormhole` set by `wormholeSuggested`,
 * `:5651`); the `ws` slot holds a non-zero reference while one is held.
 */
export function conditionWitchspaceEntryRequested(ctx: AiContext): boolean {
  return (getParameter(ctx, "ws")?.[WS_WORMHOLE] ?? 0) > 0;
}

/**
 * `conditionWormholeNearby` (`:2009-2022`): a live wormhole of
 * `system.wormholes` within scanner range, cached in `__cache`. Always false:
 * a Wegolite system holds no wormhole entity the AI can scan (an escort
 * follows its mother through `wormholeSuggested`, plan 23-19). Plan 23-25's
 * cut row.
 */
export const conditionWormholeNearby: RouteCondition = () => {
  return false;
};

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
  conditionCanWitchspaceOnRoute,
  conditionCanWitchspaceOut,
  conditionCargoIsProfitableHere,
  conditionFriendlyStationExists,
  conditionFriendlyStationNearby,
  conditionHasSelectedStation,
  conditionHostileStationNearby,
  conditionInInterstellarSpace,
  conditionMainPlanetNearby,
  conditionReadyToSunskim,
  conditionSelectedStationNearMainPlanet,
  conditionSelectedStationNearby,
  conditionSunskimPossible,
  conditionWitchspaceEntryRequested,
  conditionWormholeNearby,
});
