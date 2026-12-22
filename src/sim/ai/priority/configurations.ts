// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The configurations of the priority AI that the trader and escort trees
 * reach (AI-02, AI-03; Phase 23 plan 23-16): `oolite-priorityai.js` (pin
 * 7437f22) ported configuration by configuration, each under its Oolite name
 * in `CONFIGURATIONS`, with `setWitchspaceRouteTo` (`:1242-1280`).
 *
 * A configuration sets a target, a destination or a parameter; it draws only
 * through `ctx.random()` at the JS site's position. Write-through (plan
 * 23-08, round-2 R2-M7): no decoded state or slot value is held across a
 * `ctx.ctl` call, because a target clear can run the ship's own handler
 * inline during the call; every value read after a call is read again.
 */

import { add, cross, scale, sub } from "../../math.js";
import type { Vec3 } from "../../math.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { EntityId } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { communicate } from "./comms.js";
import { distance, getParameter, setParameter } from "./engine.js";
import { treeFlag } from "./flags.js";
import {
  SCANNER_RANGE,
  allied,
  bountyOf,
  cruiseSpeed,
  escortGroupShips,
  fineThreshold,
  friendlyStation,
  groupOf,
  isAggressive,
  isFighting,
  isLiveBody,
  leaderOf,
  shipGroupShipsOf,
  targetIsWormhole,
  targetOf,
} from "./helpers.js";
import {
  addDefenseTarget,
  defenseTargets,
  ltcacheEntry,
  readEntry,
  removeDefenseTarget,
  witchspaceDestinationEntry,
  witchspaceDestinationOf,
  writeEntry,
} from "./state.js";

/** A configuration as the tree walk calls it. */
export type Configuration = (ctx: AiContext) => void;

/** The `ws` slot's entries (`state.ts`): entry tick, destination system, wormhole. */
const WS_DESTINATION = 1;

/** The witchpoint's range (`:4688`). */
const WITCHPOINT_RANGE = 10000;

/** `this.ship.fuel` in light years: the view reports tenths (`Entity.fuel`). */
function fuelLy(ctx: AiContext): number {
  return ctx.view.fuel(ctx.self) / 10;
}

/**
 * `getParameter("oolite_witchspaceDestination")`: a system id, Oolite's
 * explicit -1, or null (unset). The `ws` slot keeps the two apart (review
 * finding F3, `witchspaceDestinationOf`).
 */
function witchspaceDestination(ctx: AiContext): number | null {
  return witchspaceDestinationOf(
    getParameter(ctx, "ws")?.[WS_DESTINATION] ?? -1,
  );
}

/**
 * `setParameter("oolite_witchspaceDestination", dest)`: `dest` is a system
 * id, Oolite's explicit -1 or null; the other `ws` entries are kept.
 */
function setWitchspaceDestination(ctx: AiContext, dest: number | null): void {
  const ws = getParameter(ctx, "ws") ?? [-1, -1, 0];
  setParameter(ctx, "ws", [
    ws[0] ?? -1,
    witchspaceDestinationEntry(dest),
    ws[2] ?? 0,
  ]);
}

/**
 * The comms param a system name stands for: the sim holds no names, so the
 * param holds a reference the app resolves (as `commsEntityRef` does for
 * entities, plan 23-15). No compiled template uses
 * `oolite_selectedWitchspaceDestination` at the pin, so nothing is sent.
 */
function systemCommsRef(id: number): string {
  return `system:${String(id)}`;
}

/** `communicate("oolite_selectedWitchspaceDestination", ..., 4)` (`:1258`, `:1272`, `:4338`). */
function announceDestination(ctx: AiContext, id: number): void {
  communicate(
    ctx,
    "oolite_selectedWitchspaceDestination",
    { oolite_witchspaceDestination: systemCommsRef(id) },
    4,
  );
}

/**
 * `system.info.distanceToSystem(System.infoForSystem(galaxyNumber, id))`;
 * undefined for a system the view does not know (it answers -1), which Oolite
 * never meets: its galaxy holds every system id.
 */
function knownDistance(ctx: AiContext, id: number): number | undefined {
  const d = ctx.view.distanceToSystem(id);
  return d >= 0 ? d : undefined;
}

/**
 * `setWitchspaceRouteTo(dest)` (`:1242-1280`):
 *
 * - no destination (null or negative): `configurationSelectWitchspaceDestination`;
 * - the current system: the destination is an explicit -1 (`:1250`);
 * - a system nearer than the fuel (strictly): that system, announced;
 * - else the next system of the route (`routeToSystem`, by jumps) when it is
 *   nearer than the fuel, announced; no route: an explicit -1 (`:1266`); a
 *   next system out of reach: null (`:1276`). The `ws` slot keeps -1 and null
 *   apart (review finding F3).
 */
export function setWitchspaceRouteTo(
  ctx: AiContext,
  dest: number | null,
): void {
  if (dest === null || dest < 0) {
    configurationSelectWitchspaceDestination(ctx);
    return;
  }
  if (dest === ctx.view.systemInfo()?.systemId) {
    setWitchspaceDestination(ctx, -1);
    return;
  }
  const fuel = fuelLy(ctx);
  const direct = knownDistance(ctx, dest);
  if (direct !== undefined && direct < fuel) {
    setWitchspaceDestination(ctx, dest);
    announceDestination(ctx, dest);
    return;
  }
  const route = ctx.view.routeTo(dest);
  const next = route[1];
  if (next === undefined) {
    // `if (!route)`: an unreachable system (the view lists no route).
    setWitchspaceDestination(ctx, -1);
    return;
  }
  const step = knownDistance(ctx, next);
  if (step !== undefined && step < fuel) {
    setWitchspaceDestination(ctx, next);
    announceDestination(ctx, next);
    return;
  }
  setWitchspaceDestination(ctx, null);
}

/**
 * `configurationSelectWitchspaceDestination` (`:4320-4345`):
 *
 * - no hyperspace motor: no destination;
 * - a preselected destination other than the current system within the fuel
 *   (inclusive) is kept. Oolite reads an unset destination (null) through
 *   `System.infoForSystem`, whose `JS_ValueToInt32` makes it system 0
 *   (`OOJSSystem.m:1155-1180`), and `null != system.ID` always holds; so an
 *   unset destination counts as preselected when system 0 is within the
 *   fuel, as it does in Oolite. An explicit -1 is a valid system id there
 *   (`kOOMinimumSystemID`, `OOTypes.h:188`) whose coordinates are the chart
 *   origin (`OOSystemDescriptionManager.m:470-475`), so it counts as
 *   preselected when the origin is within the fuel (`view.distanceToSystem(-1)`;
 *   review finding F3);
 * - else one draw (`:4336`) picks `possible[floor(u * n)]` of
 *   `systemsInRange(fuel)` in the view's order (Phase 22's
 *   `Neighbourhood.inRange`, ascending id), announced; none in range: no
 *   destination.
 */
export function configurationSelectWitchspaceDestination(ctx: AiContext): void {
  if (!ctx.view.hyperspaceMotor(ctx.self)) {
    setWitchspaceDestination(ctx, null);
    return;
  }
  const fuel = fuelLy(ctx);
  const preselected = witchspaceDestination(ctx);
  const elsewhere = preselected !== ctx.view.systemInfo()?.systemId;
  // `JS_ValueToInt32(null)` is system 0; -1 stays -1.
  const d = knownDistance(ctx, preselected ?? 0);
  if (elsewhere && d !== undefined && d <= fuel) {
    // we've already got a destination
    return;
  }
  const possible = ctx.view.systemsInRange(fuel);
  if (possible.length > 0) {
    const selected = possible[Math.floor(ctx.random() * possible.length)] ?? -1;
    setWitchspaceDestination(ctx, selected);
    announceDestination(ctx, selected);
  } else {
    setWitchspaceDestination(ctx, null);
  }
}

/**
 * `configurationSelectWitchspaceDestinationOutbound` (`:4357-4364`): a ship
 * whose home and destination systems are the same picks any destination;
 * otherwise it routes to its destination system.
 */
export function configurationSelectWitchspaceDestinationOutbound(
  ctx: AiContext,
): void {
  const route = ctx.view.systems(ctx.self);
  if (route.home === route.destination) {
    configurationSelectWitchspaceDestination(ctx);
    return;
  }
  setWitchspaceRouteTo(ctx, route.destination);
}

/**
 * `configurationSetDestinationToWitchpoint` (`:4685-4690`): the witchpoint at
 * the origin, 10 km, at cruise speed.
 */
export function configurationSetDestinationToWitchpoint(ctx: AiContext): void {
  ctx.ctl.setDestination(ctx.self, { x: 0, y: 0, z: 0 });
  ctx.ctl.setDesiredRange(ctx.self, WITCHPOINT_RANGE);
  ctx.ctl.setDesiredSpeed(ctx.self, cruiseSpeed(ctx));
}

// ---------------------------------------------------------------------------
// Target acquisition (`:3952-4214`)

/** The view's liveness rule for the defense targets (`OOWeakSet`). */
export function isLive(ctx: AiContext): (id: EntityId) => boolean {
  return (id) => ctx.view.isValid(id);
}

/** Oolite's `entity.isShip`: any body but the planet and the sun. */
function isShipEntity(ctx: AiContext, id: EntityId): boolean {
  const kind = ctx.view.body(id)?.kind;
  return kind !== undefined && kind !== "planet" && kind !== "sun";
}

/**
 * `this.ship.target` as the target configurations read it: the valid ship
 * target, else a held wormhole (plan 23-08's marker), else none. Every valid
 * entity the view knows is in space (`Entity.isInSpace`, `Entity.m:1033-1048`:
 * a dead or retired id is no longer valid), and so is a wormhole
 * (`STATUS_EFFECT`, `WormholeEntity.m:64`).
 */
type HeldTarget =
  | { readonly kind: "none" }
  | { readonly kind: "ship"; readonly id: EntityId }
  | { readonly kind: "wormhole" };

function heldTarget(ctx: AiContext): HeldTarget {
  const id = targetOf(ctx, ctx.self);
  if (id !== NO_ENTITY) return { kind: "ship", id };
  return targetIsWormhole(ctx) ? { kind: "wormhole" } : { kind: "none" };
}

/** `ship.target = null`: the control's clear (plan 23-35's script-side clear, R2-H3). */
function clearTarget(ctx: AiContext): void {
  ctx.ctl.setTarget(ctx.self, NO_ENTITY);
}

/**
 * The opening of the escort target configurations (`:4038-4057`, `:4154-4170`)
 * and of `configurationAcquireHostileCombatTarget` (`:4086-4105`,
 * `./configurations-pirate.ts`):
 * an allied ship target is dropped (no Oolite ally is a wormhole: `allied`
 * reads ship groups and scan classes); then a target still held that is not
 * aggressive (a wormhole never is) is dropped, a ship one also from the
 * defense targets. True when a ship target is kept (`return`). The target is
 * read again after the first clear (write-through).
 */
export function keepAggressiveTarget(ctx: AiContext): boolean {
  const first = heldTarget(ctx);
  if (first.kind === "ship" && allied(ctx, ctx.self, first.id)) {
    // don't shoot at allies even if they have ended up as a target...
    removeDefenseTarget(ctx.ai, first.id, isLive(ctx));
    clearTarget(ctx);
  }
  const target = heldTarget(ctx);
  if (target.kind === "none") return false;
  if (target.kind === "ship") {
    if (isAggressive(ctx, target.id)) return true;
    if (isShipEntity(ctx, target.id)) {
      removeDefenseTarget(ctx.ai, target.id, isLive(ctx));
    }
  }
  clearTarget(ctx);
  return false;
}

/**
 * Take the first ship of `ships` (walked from the last, the actor skipped)
 * that is fighting a ship target within scanner range (`:4000-4031`); true
 * when one was taken.
 */
function joinFight(ctx: AiContext, ships: readonly EntityId[]): boolean {
  for (let i = ships.length - 1; i >= 0; i -= 1) {
    const ship = ships[i] ?? NO_ENTITY;
    if (ship === ctx.self || !isFighting(ctx, ship)) continue;
    const target = targetOf(ctx, ship);
    if (distance(ctx, target) < SCANNER_RANGE && isShipEntity(ctx, target)) {
      ctx.ctl.setTarget(ctx.self, target);
      return true;
    }
  }
  return false;
}

/**
 * `configurationAcquireCombatTarget` (`:3954-4033`):
 *
 * - an allied target is dropped (`removeDefenseTarget`, then the clear); a
 *   cargo or buoy target too (from the defense targets only when it is a
 *   ship); Oolite tests the target it read first both times;
 * - that target (or a held wormhole) is in space, so the configuration
 *   returns, a dropped one included (`:3972-3977`); the not-in-space branch
 *   (`:3978-3982`) cannot occur here (see `heldTarget`);
 * - else the first defense target within scanner range, ascending; one
 *   beyond it is forgotten (the list read once, `:3984`; nothing is cloaked
 *   in Wegolite);
 * - else the target of a fighting ship of the group, then of the escort
 *   group (the ship and its escorts; Oolite's `escortGroup` always exists),
 *   each walked from the last. A wingman's group is its leader's escort group
 *   (`shipGroupShipsOf`, plan 25-15, FIDELITY E-301 point 3), so a patrol ship
 *   that has not joined yet draws no wingman into its fight; a ship in no group
 *   reads an empty list, as Oolite skips `this.ship.group` when it is null.
 */
export function configurationAcquireCombatTarget(ctx: AiContext): void {
  const target = heldTarget(ctx);
  if (target.kind === "ship") {
    if (allied(ctx, ctx.self, target.id)) {
      // don't shoot at allies even if they have ended up as a target...
      removeDefenseTarget(ctx.ai, target.id, isLive(ctx));
      clearTarget(ctx);
    }
    const scanClass = ctx.view.body(target.id)?.scanClass;
    if (scanClass === "CLASS_CARGO" || scanClass === "CLASS_BUOY") {
      if (isShipEntity(ctx, target.id)) {
        removeDefenseTarget(ctx.ai, target.id, isLive(ctx));
      }
      clearTarget(ctx);
    }
  }
  if (target.kind !== "none") return;
  const dts = defenseTargets(ctx.ai, isLive(ctx));
  for (const dt of dts) {
    if (distance(ctx, dt) < SCANNER_RANGE) {
      ctx.ctl.setTarget(ctx.self, dt);
      return;
    }
    removeDefenseTarget(ctx.ai, dt, isLive(ctx));
  }
  if (joinFight(ctx, shipGroupShipsOf(ctx, ctx.self))) return;
  joinFight(ctx, escortGroupShips(ctx, ctx.self));
}

/**
 * `configurationAcquireDefensiveEscortTarget` (`:4036-4081`): keep an
 * aggressive target (`keepAggressiveTarget`); else, with a group leader, the
 * leader's target when the leader fights it, it targets the leader and it is
 * within scanner range; otherwise every defense target of the leader that
 * targets the leader, is aggressive and within range, in order, each one
 * taken over the last (Oolite's loop does not return).
 */
export function configurationAcquireDefensiveEscortTarget(
  ctx: AiContext,
): void {
  if (keepAggressiveTarget(ctx)) return;
  const leader = leaderOf(ctx, groupOf(ctx, ctx.self));
  if (leader === NO_ENTITY) return;
  const lt = targetOf(ctx, leader);
  if (
    isFighting(ctx, leader) &&
    targetOf(ctx, lt) === leader &&
    distance(ctx, lt) < SCANNER_RANGE
  ) {
    ctx.ctl.setTarget(ctx.self, lt);
    return;
  }
  for (const dt of ctx.view.defenseTargets(leader)) {
    if (
      targetOf(ctx, dt) === leader &&
      isAggressive(ctx, dt) &&
      distance(ctx, dt) < SCANNER_RANGE
    ) {
      ctx.ctl.setTarget(ctx.self, dt);
    }
  }
}

/**
 * `configurationAcquireOffensiveEscortTarget` (`:4152-4188`): keep an
 * aggressive target (`keepAggressiveTarget`); else, with a group leader whose
 * ship target is hostile (`hasHostileTarget`) and within scanner range, take
 * that target and add it to the defense targets.
 */
export function configurationAcquireOffensiveEscortTarget(
  ctx: AiContext,
): void {
  if (keepAggressiveTarget(ctx)) return;
  const leader = leaderOf(ctx, groupOf(ctx, ctx.self));
  if (leader === NO_ENTITY) return;
  const lt = targetOf(ctx, leader);
  if (
    lt === NO_ENTITY ||
    !isShipEntity(ctx, lt) ||
    !ctx.view.hasHostileTarget(leader)
  ) {
    return;
  }
  if (distance(ctx, lt) < SCANNER_RANGE) {
    ctx.ctl.setTarget(ctx.self, lt);
    addDefenseTarget(ctx.ai, lt, isLive(ctx));
  }
}

/**
 * `configurationAcquireScannedTarget` (`:4197-4200`): the scan's match
 * (`oolite_scanResultSpecific`) becomes the target; none clears it.
 */
export function configurationAcquireScannedTarget(ctx: AiContext): void {
  ctx.ctl.setTarget(ctx.self, readEntry(ctx.ai, "scanResultSpecific"));
}

/**
 * `configurationCheckScanner` (`:4203-4214`): the scan (`ship.checkScanner`,
 * the view's z-chain scanner) is kept in `oolite_scanResults`, the unpowered
 * skipped when the tree sets `oolite_flag_scanIgnoresUnpowered` (the escort
 * tree, `oolite-escortAI.js:35`); the last match is forgotten.
 */
export function configurationCheckScanner(ctx: AiContext): void {
  const ignoreUnpowered = treeFlag(ctx, "scanIgnoresUnpowered");
  setParameter(ctx, "scan", [...ctx.view.scanner(ctx.self, ignoreUnpowered)]);
  writeEntry(ctx.ai, "scanResultSpecific", NO_ENTITY);
}

// ---------------------------------------------------------------------------
// Stations and destinations (`:4227-4266`, `:4433-4529`, `:4636-4645`,
// `:4710-4741`)

/**
 * `system.stations`: a v2.4 system has one station, the main station
 * (`engine.ts` `nearestStation`; plan 23-14's `FriendlyStationExists`), so
 * the list is the main station while it is live.
 */
function systemStations(ctx: AiContext): readonly EntityId[] {
  const main = ctx.view.mainStation();
  return isLiveBody(ctx, main) ? [main] : [];
}

/** `setParameter("oolite_selectedStation", station)` and its announcement (`:4235-4236`, `:4264-4265`). */
function selectStation(ctx: AiContext, station: EntityId): void {
  setParameter(ctx, "stn", station === NO_ENTITY ? null : station);
  communicate(ctx, "oolite_selectedStation", station, 4);
}

/**
 * `configurationSelectRandomTradeStation` (`:4227-4266`):
 *
 * - a clean ship draws first (`:4233`) and, under 0.9, takes the main
 *   station when it is friendly (the short-circuit draws before the
 *   friendliness test, pitfall C4);
 * - a ship with a bounty within the fine threshold draws (`:4242`) and,
 *   under 0.5, takes the main station when it is friendly;
 * - else each friendly station, from the last, replaces the choice with
 *   probability 1/friendlies (one draw each, `:4258`); none: no station.
 *
 * The choice is announced (`communicate`, priority 4).
 */
export function configurationSelectRandomTradeStation(ctx: AiContext): void {
  const main = ctx.view.mainStation();
  const bounty = bountyOf(ctx, ctx.self);
  if (bounty === 0) {
    if (ctx.random() < 0.9 && friendlyStation(ctx, main)) {
      selectStation(ctx, main);
      return;
    }
  } else if (bounty <= fineThreshold(ctx)) {
    if (ctx.random() < 0.5 && friendlyStation(ctx, main)) {
      selectStation(ctx, main);
      return;
    }
  }
  const stations = systemStations(ctx);
  let friendlies = 0;
  let chosen: EntityId = NO_ENTITY;
  for (let i = stations.length - 1; i >= 0; i -= 1) {
    const station = stations[i] ?? NO_ENTITY;
    if (friendlyStation(ctx, station)) {
      friendlies += 1;
      // equivalent to filtering the list to only contain friendlies, then
      // picking a random element.
      if (ctx.random() < 1 / friendlies) chosen = station;
    }
  }
  selectStation(ctx, chosen);
}

/** `possible.collisionRadius + 10000` (`:4279`): travel at least a little way. */
const SHUTTLE_LEAST_TRAVEL = 10000;

/** `system.mainPlanet.radius * 5` (`:4284`): how far the near list reaches. */
const SHUTTLE_NEAR_RADII = 5;

/** `this.ship.maxSpeed / 5` (`:4282`): a station must be slower than this share. */
const SHUTTLE_STATION_SPEED_SHARE = 5;

/**
 * `configurationSelectShuttleDestination` (`:4269-4317`), the shuttle
 * script's choice of where to go (`oolite-shuttleAI.js:95`):
 *
 * - the candidates are `system.planets.concat(system.stations)` (`:4271`): the
 *   main planet, then the stations (`configurationSelectPlanet` and
 *   `systemStations` say why a Wegolite system holds one of each);
 * - a candidate counts only when it is farther than its collision radius plus
 *   10 km (`:4279`) and is a planet, or a friendly station slower than a fifth
 *   of the ship's top speed (`:4282`; a station does not fly, so its speed
 *   reads 0, and a ship with no top speed takes no station);
 * - one at most five main-planet radii away goes on the near list, any other
 *   on the far list (`:4284-4291`); the far list is used only when the near
 *   one is empty (`:4296-4299`), and with both empty nothing is set
 *   (`:4301-4304`);
 * - one draw (`:4305`) picks `list[floor(u * n)]`. A planet becomes
 *   `oolite_selectedPlanet` and the selected station is unset (`:4308-4309`);
 *   a station becomes `oolite_selectedStation`, is announced (`communicate`,
 *   priority 4; no comms role has a template for it, so nothing is sent) and
 *   the selected planet is unset (`:4313-4315`).
 *
 * In a system without a main planet Oolite's `system.mainPlanet.radius` throws
 * at the first candidate that counts (`:4284`); here nothing is set. Every
 * Wegolite system has a main planet.
 */
export function configurationSelectShuttleDestination(ctx: AiContext): void {
  const planetId = ctx.view.mainPlanet();
  const mainPlanet =
    planetId === NO_ENTITY ? undefined : ctx.view.body(planetId);
  const possibles: readonly EntityId[] = [
    ...(mainPlanet === undefined ? [] : [planetId]),
    ...systemStations(ctx),
  ];
  let destinations1: EntityId[] = [];
  const destinations2: EntityId[] = [];
  for (const possible of possibles) {
    const body = ctx.view.body(possible);
    if (body === undefined) continue;
    // travel at least a little way
    const d = distance(ctx, possible);
    if (!(d > body.radius + SHUTTLE_LEAST_TRAVEL)) continue;
    // must be friendly destination and not moving too fast
    const counts =
      body.kind === "planet" ||
      (friendlyStation(ctx, possible) &&
        (ctx.view.ship(possible)?.maxSpeed ?? 0) <
          (ctx.view.ship(ctx.self)?.maxSpeed ?? 0) /
            SHUTTLE_STATION_SPEED_SHARE);
    if (!counts) continue;
    if (mainPlanet === undefined) return;
    if (d > mainPlanet.radius * SHUTTLE_NEAR_RADII) {
      destinations2.push(possible);
    } else {
      destinations1.push(possible);
    }
  }
  // no nearby destinations
  if (destinations1.length === 0) destinations1 = destinations2;
  // no destinations
  if (destinations1.length === 0) return;
  const destination =
    destinations1[Math.floor(ctx.random() * destinations1.length)];
  if (destination === undefined) return;
  if (ctx.view.body(destination)?.kind === "planet") {
    setParameter(ctx, "pln", destination);
    setParameter(ctx, "stn", null);
  } else {
    setParameter(ctx, "stn", destination);
    communicate(ctx, "oolite_selectedStation", destination, 4);
    setParameter(ctx, "pln", null);
  }
}

/** Head for `at` within `range` at cruise speed (`destination`, `desiredRange`, `desiredSpeed`). */
export function headFor(ctx: AiContext, at: Vec3, range: number): void {
  ctx.ctl.setDestination(ctx.self, at);
  ctx.ctl.setDesiredRange(ctx.self, range);
  ctx.ctl.setDesiredSpeed(ctx.self, cruiseSpeed(ctx));
}

/** Stay where the ship is: its position as the destination, range 0. */
export function stayPut(ctx: AiContext): void {
  const here = ctx.view.body(ctx.self)?.position;
  if (here !== undefined) ctx.ctl.setDestination(ctx.self, here);
  ctx.ctl.setDesiredRange(ctx.self, 0);
}

/** The station approach range (`:4407`, `:4479`, `:4522`, `:4642`). */
export const STATION_RANGE = 15000;

/** `system.mainPlanet.radius * 3` (`:4438`). */
const PLANET_APPROACH_RADII = 3;

/**
 * `configurationSetDestinationToMainPlanet` (`:4433-4441`): the main planet at
 * three radii, cruise speed; nothing without one.
 */
export function configurationSetDestinationToMainPlanet(ctx: AiContext): void {
  const id = ctx.view.mainPlanet();
  const planet = id === NO_ENTITY ? undefined : ctx.view.body(id);
  if (planet === undefined) return;
  headFor(ctx, planet.position, planet.radius * PLANET_APPROACH_RADII);
}

/**
 * `configurationSetDestinationToNearestFriendlyStation` (`:4453-4482`): the
 * nearest friendly station (strictly nearer than the last, from 1E16), 15 km,
 * cruise speed; none: stay where it is.
 */
export function configurationSetDestinationToNearestFriendlyStation(
  ctx: AiContext,
): void {
  let threshold = 1e16;
  let chosen: EntityId = NO_ENTITY;
  for (const station of systemStations(ctx)) {
    if (!friendlyStation(ctx, station)) continue;
    const d = distance(ctx, station);
    if (d < threshold) {
      threshold = d;
      chosen = station;
    }
  }
  const at = chosen === NO_ENTITY ? undefined : ctx.view.body(chosen);
  if (at === undefined) {
    stayPut(ctx);
    return;
  }
  headFor(ctx, at.position, STATION_RANGE);
}

/** `__ltcache.oolite_nearestStation`: the station id, `NO_ENTITY` for none. */
function nearestStation(ctx: AiContext): EntityId {
  const station = ltcacheEntry(ctx.ai, "nearestStation");
  return station > 0 ? station : NO_ENTITY;
}

/**
 * `configurationSetDestinationToNearestStation` (`:4517-4529`): the nearest
 * station while it is valid, 15 km, cruise speed; else stay where it is.
 */
export function configurationSetDestinationToNearestStation(
  ctx: AiContext,
): void {
  const station = nearestStation(ctx);
  const at = station === NO_ENTITY ? undefined : ctx.view.body(station);
  if (at === undefined) {
    stayPut(ctx);
    return;
  }
  headFor(ctx, at.position, STATION_RANGE);
}

/**
 * `configurationSetDestinationToSelectedStation` (`:4636-4645`): the selected
 * station, 15 km, cruise speed; nothing without one. A selected station that
 * is no longer a body is skipped (Oolite would read the stale entity's
 * position; `conditionHasSelectedStation` forgets it first in the trees).
 */
export function configurationSetDestinationToSelectedStation(
  ctx: AiContext,
): void {
  const station = getParameter(ctx, "stn") ?? NO_ENTITY;
  const at = station === NO_ENTITY ? undefined : ctx.view.body(station);
  if (at === undefined) return;
  headFor(ctx, at.position, STATION_RANGE);
}

/**
 * `configurationSetNearbyFriendlyStationForDocking` (`:4710-4724`): the
 * nearest station becomes the docking station when it is friendly and within
 * scanner range; nothing otherwise (Oolite's `return false` for no nearest
 * station is a configuration's ignored result).
 */
export function configurationSetNearbyFriendlyStationForDocking(
  ctx: AiContext,
): void {
  const station = nearestStation(ctx);
  if (station === NO_ENTITY) return;
  if (friendlyStation(ctx, station) && distance(ctx, station) < SCANNER_RANGE) {
    writeEntry(ctx.ai, "dockingStation", station);
  }
}

/**
 * `configurationSetSelectedStationForDocking` (`:4738-4741`): the selected
 * station (or none) becomes the docking station.
 */
export function configurationSetSelectedStationForDocking(
  ctx: AiContext,
): void {
  writeEntry(ctx.ai, "dockingStation", getParameter(ctx, "stn") ?? NO_ENTITY);
}

/**
 * `configurationLeaveEscortGroup` (`:4821-4832`): a ship in its leader's
 * escort group leaves it and its group. Its only caller is
 * `conditionIsEscorting`'s left-behind branch (`:2653-2662`), for a leader in
 * `STATUS_ENTERING_WITCHSPACE`; Wegolite retires a leader that jumped and
 * reads it as no leader (`WorldView.groupLeader`, plan 23-34), so that
 * branch never runs (plan 23-12's `conditionIsEscorting`) and no world write
 * leaves an escort group. Registered for the reach and left as Oolite leaves
 * the state when its guard fails; plan 23-25 lists it as unreachable and the
 * escort-release FIDELITY row (plan 23-33) records the jumped-leader
 * difference.
 */
export const configurationLeaveEscortGroup: Configuration = () => {
  // No caller in Wegolite (see above).
};

// ---------------------------------------------------------------------------
// Cuts (plan 23-25's cut rows)

/** The hold range with no wormhole found (`:4551`). */
const NO_WORMHOLE_RANGE = 1000;

/**
 * `configurationSetDestinationToNearestWormhole` (`:4532-4553`), cut: a
 * Wegolite system holds no wormhole entity the AI can scan (an escort follows
 * its mother through `wormholeSuggested`, plan 23-19), so this is Oolite's
 * path with `system.wormholes` empty: range 0 and top speed, then, no hole
 * found (`dist >= 1E15`), its own position at 1 km. Its tree branch needs
 * `conditionWormholeNearby`, which is false (plan 23-14). Plan 23-25's cut
 * row.
 */
export function configurationSetDestinationToNearestWormhole(
  ctx: AiContext,
): void {
  ctx.ctl.setDesiredRange(ctx.self, 0);
  ctx.ctl.setDesiredSpeed(ctx.self, ctx.view.ship(ctx.self)?.maxSpeed ?? 0);
  const here = ctx.view.body(ctx.self)?.position;
  if (here !== undefined) ctx.ctl.setDestination(ctx.self, here);
  ctx.ctl.setDesiredRange(ctx.self, NO_WORMHOLE_RANGE);
}

// ---------------------------------------------------------------------------
// Sun-skimming (Phase 30, D-05)

/** `system.sun.radius * 1.125` (`:4669`): the sun-skim approach range. */
const SUNSKIM_START_RADII = 1.125;

/** `2000*(7-this.ship.fuel)` (`:4655`): metres per light year missing. */
const SUNSKIM_END_METRES_PER_LY = 2000;

/** `7-this.ship.fuel` (`:4655`): a full tank in light years. */
const SUNSKIM_FULL_LY = 7;

/**
 * `configurationSetDestinationToSunskimStart` (`:4662-4671`; Phase 30,
 * D-05): the sun's centre at 1.125 sun radii, cruise speed; nothing without
 * a sun.
 */
export function configurationSetDestinationToSunskimStart(
  ctx: AiContext,
): void {
  const sun = ctx.view.sun();
  const body = sun === NO_ENTITY ? undefined : ctx.view.body(sun);
  if (body === undefined) return;
  headFor(ctx, body.position, body.radius * SUNSKIM_START_RADII);
}

/**
 * `configurationSetDestinationToSunskimEnd` (`:4648-4659`; Phase 30, D-05):
 * across the sun. `Vector3D.random()` (the view's `randomSpatial`, one draw
 * of the ship's own stream) crossed with the ship's offset from the sun's
 * centre, times 2000 x the light years missing from a full tank, from the
 * ship's position; range 0, top speed. The offset is not normalised, as in
 * Oolite, so the point lies far beyond the 2 km a light year its comment
 * names; only its direction, at right angles to the sun's radius, steers
 * (FIDELITY E-427). Nothing, and no draw, without a sun.
 */
export function configurationSetDestinationToSunskimEnd(ctx: AiContext): void {
  const sun = ctx.view.sun();
  const body = sun === NO_ENTITY ? undefined : ctx.view.body(sun);
  const here = ctx.view.body(ctx.self)?.position;
  if (body === undefined || here === undefined) return;
  const direction = cross(
    ctx.view.randomSpatial(ctx.random),
    sub(here, body.position),
  );
  ctx.ctl.setDestination(
    ctx.self,
    add(
      here,
      scale(
        direction,
        SUNSKIM_END_METRES_PER_LY * (SUNSKIM_FULL_LY - fuelLy(ctx)),
      ),
    ),
  );
  ctx.ctl.setDesiredRange(ctx.self, 0);
  ctx.ctl.setDesiredSpeed(ctx.self, ctx.view.ship(ctx.self)?.maxSpeed ?? 0);
}

/**
 * The configurations by Oolite name (the reachability guard of plan 23-25
 * reads the keys), frozen.
 */
export const CONFIGURATIONS = Object.freeze({
  configurationAcquireCombatTarget,
  configurationAcquireDefensiveEscortTarget,
  configurationAcquireOffensiveEscortTarget,
  configurationAcquireScannedTarget,
  configurationCheckScanner,
  configurationLeaveEscortGroup,
  configurationSelectRandomTradeStation,
  configurationSelectShuttleDestination,
  configurationSelectWitchspaceDestination,
  configurationSelectWitchspaceDestinationOutbound,
  configurationSetDestinationToMainPlanet,
  configurationSetDestinationToNearestFriendlyStation,
  configurationSetDestinationToNearestStation,
  configurationSetDestinationToNearestWormhole,
  configurationSetDestinationToSelectedStation,
  configurationSetDestinationToSunskimEnd,
  configurationSetDestinationToSunskimStart,
  configurationSetDestinationToWitchpoint,
  configurationSetNearbyFriendlyStationForDocking,
  configurationSetSelectedStationForDocking,
} satisfies Record<string, Configuration>);
