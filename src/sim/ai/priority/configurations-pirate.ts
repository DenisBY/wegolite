// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate configurations of the priority AI (AI-04; Phase 23.1 plan
 * 23.1-11): the configurations the four pirate trees reach that the trader
 * and escort configurations (`./configurations.ts`) do not cover,
 * `oolite-priorityai.js` (pin 7437f22) ported configuration by configuration,
 * each under its Oolite name in `PIRATE_CONFIGURATIONS` and with its source
 * lines in its doc.
 *
 * - **Reads.** Every fact is read through `ctx.view` at the call (D-16, D-22).
 * - **Draws.** Through `ctx.random()` at the JS site's position only
 *   (`:4223`, `:4586`, and the waypoint generators', `./waypoints.ts`).
 * - **Writes.** Parameters go to the existing slots (D-24, no new key); the
 *   one cross-ship write, a group member's `oolite_cargoDropped` reset to 0
 *   (`:4813`), goes through the closed `ctx.ctl.writeShared` (the D-22
 *   amendment). No decoded state is held across a `ctx.ctl` call (R2-M7),
 *   with one exception: a group's member list (`groupShips`), which
 *   `configurationAppointGroupLeader` and `configurationForgetCargoDemand`
 *   read once and walk across `appointGroupLeader` and `writeShared`, where
 *   Oolite re-reads `group.ships` on every step (`:4752-4760`, `:4808-4815`).
 *   Neither call changes membership, so the walks match; a walk across a
 *   control call that does must re-read the list, as `demandOn`
 *   (`./behaviours-pirate.ts`) does.
 * - **The frame.** Wegolite's world is Oolite's with z negated
 *   (`src/sim/world/layout.ts`): distances and dot products read the same,
 *   and the pirate lurk's lane-1 test reads Oolite's z.
 */

import { dot, length, scale, sub, vec } from "../../math.js";
import type { Vec3 } from "../../math.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { EntityId, LocationCode } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import {
  configurationSelectWitchspaceDestination,
  isLive,
  keepAggressiveTarget,
  setWitchspaceRouteTo,
} from "./configurations.js";
import type { Configuration } from "./configurations.js";
import { distance, getParameter, setParameter } from "./engine.js";
import { leaderRole } from "./flags.js";
import {
  SCANNER_RANGE,
  cruiseSpeed,
  escortGroupShips,
  groupOf,
  groupShips,
  isAggressive,
  isFighting,
  isPackedTruthy,
  leaderOf,
  targetOf,
} from "./helpers.js";
import { cargoDemand, defenseTargets, setCargoDemand } from "./state.js";
import { WAYPOINT_GENERATORS, getWaypointGenerator } from "./waypoints.js";

// ---------------------------------------------------------------------------
// Target acquisition (`:4084-4148`)

/**
 * Take the target of the first ship of `ships` (walked from the last, the
 * actor skipped) that fights an aggressive target within scanner range
 * (`:4120-4147`); true when one was taken.
 */
function joinHostileFight(ctx: AiContext, ships: readonly EntityId[]): boolean {
  for (let i = ships.length - 1; i >= 0; i -= 1) {
    const ship = ships[i] ?? NO_ENTITY;
    if (ship === ctx.self || !isFighting(ctx, ship)) continue;
    const target = targetOf(ctx, ship);
    if (distance(ctx, target) < SCANNER_RANGE && isAggressive(ctx, target)) {
      ctx.ctl.setTarget(ctx.self, target);
      return true;
    }
  }
  return false;
}

/**
 * `configurationAcquireHostileCombatTarget` (`:4084-4148`), in Oolite's
 * order:
 *
 * - the opening (`:4086-4105`, `keepAggressiveTarget`): an allied target is
 *   dropped from the defense targets and cleared; a target still held that
 *   is aggressive is kept (`return`), any other is cleared, a ship one also
 *   dropped from the defense targets. These are the only defense-target
 *   writes: the loop below reads and assigns, it removes nothing;
 * - the defense targets (read once, `:4106`): when any entry is within
 *   scanner range, aggressive and not cloaked (nothing is cloaked in
 *   Wegolite), the target becomes `dts[0]`, the list's first entry, not the
 *   entry that qualified (`:4113`). Oolite's quirk, kept on purpose: a port
 *   that "fixes" it to `dts[i]` diverges from Oolite (RESEARCH
 *   Anti-Patterns);
 * - else the target of a fighting ship of the group, then of the escort
 *   group (the ship and its escorts), each walked from the last, when it is
 *   within scanner range and aggressive.
 */
export function configurationAcquireHostileCombatTarget(ctx: AiContext): void {
  if (keepAggressiveTarget(ctx)) return;
  const dts = defenseTargets(ctx.ai, isLive(ctx));
  for (const dt of dts) {
    if (distance(ctx, dt) < SCANNER_RANGE && isAggressive(ctx, dt)) {
      // Oolite's quirk: dts[0], not the entry that qualified (`:4113`).
      ctx.ctl.setTarget(ctx.self, dts[0] ?? dt);
      return;
    }
  }
  const group = groupOf(ctx, ctx.self);
  if (group !== NO_ENTITY && joinHostileFight(ctx, groupShips(ctx, group))) {
    return;
  }
  joinHostileFight(ctx, escortGroupShips(ctx, ctx.self));
}

// ---------------------------------------------------------------------------
// Selections (`:4220-4224`, `:4347-4354`)

/**
 * `configurationSelectPlanet` (`:4220-4224`): one draw (`:4223`) picks
 * `system.planets[floor(u * n)]` as `oolite_selectedPlanet`. A Wegolite
 * system has its main planet only, as an Oolite system without expansion packs
 * (`Universe.planets` holds the planet entities, not the sun), so the
 * list is that planet; with none the draw is still made and the selection
 * unset, as Oolite's `possibles[0]` of an empty list is undefined.
 */
export function configurationSelectPlanet(ctx: AiContext): void {
  const planet = ctx.view.mainPlanet();
  const possibles = planet === NO_ENTITY ? [] : [planet];
  const chosen = possibles[Math.floor(ctx.random() * possibles.length)];
  setParameter(ctx, "pln", chosen ?? null);
}

/**
 * `configurationSelectWitchspaceDestinationInbound` (`:4347-4354`): a ship
 * whose home and destination systems are the same picks any destination
 * (`configurationSelectWitchspaceDestination`); otherwise it routes to its
 * home system.
 */
export function configurationSelectWitchspaceDestinationInbound(
  ctx: AiContext,
): void {
  const route = ctx.view.systems(ctx.self);
  if (route.home === route.destination) {
    configurationSelectWitchspaceDestination(ctx);
    return;
  }
  setWitchspaceRouteTo(ctx, route.home);
}

// ---------------------------------------------------------------------------
// Destinations (`:4418-4701`)

/**
 * `configurationSetDestinationToGroupLeader` (`:4418-4430`): the group
 * leader's position, or the ship's own with no group or no leader; 2 km, at
 * the ship's top speed.
 */
export function configurationSetDestinationToGroupLeader(ctx: AiContext): void {
  const leader = leaderOf(ctx, groupOf(ctx, ctx.self));
  const at =
    leader === NO_ENTITY
      ? ctx.view.body(ctx.self)?.position
      : ctx.view.body(leader)?.position;
  if (at !== undefined) ctx.ctl.setDestination(ctx.self, at);
  ctx.ctl.setDesiredRange(ctx.self, 2000);
  ctx.ctl.setDesiredSpeed(ctx.self, ctx.view.ship(ctx.self)?.maxSpeed ?? 0);
}

/** Oolite's z of a Wegolite position (the frames differ by the sign of z). */
function ooliteZ(v: Vec3): number {
  return -v.z;
}

/** `Vector3D.direction()`: `v` times the inverse of its length; zero stays zero. */
function direction(v: Vec3): Vec3 {
  const m = length(v);
  return m === 0 ? vec(0, 0, 0) : scale(v, 1 / m);
}

/**
 * Whether the ship at `p` already lurks on a lane (`:4566-4581`): more than
 * three radii from the sun and the main planet (the cached position, as
 * `this.distance` reads it), and on lane 1 (Oolite's z beyond the planet's
 * by two radii, `x² + y²` under `4 scannerRange²`), lane 2 (the directions
 * to the planet and the sun opposed, dot under -0.9) or lane 3 (the
 * direction of `p` and of the sun within 0.9). A system without a sun or a
 * main planet, where Oolite's test throws, has no lane.
 */
function onLane(ctx: AiContext, p: Vec3): boolean {
  const sunId = ctx.view.sun();
  const planetId = ctx.view.mainPlanet();
  const sun = ctx.view.body(sunId);
  const planet = ctx.view.body(planetId);
  if (sun === undefined || planet === undefined) return false;
  if (
    !(distance(ctx, sunId) > sun.radius * 3) ||
    !(distance(ctx, planetId) > planet.radius * 3)
  ) {
    return false;
  }
  // if already on a lane, stay on it
  if (
    ooliteZ(p) < ooliteZ(planet.position) - planet.radius * 2 &&
    p.x * p.x + p.y * p.y < SCANNER_RANGE * SCANNER_RANGE * 4
  ) {
    return true;
  }
  if (
    dot(direction(sub(p, planet.position)), direction(sub(p, sun.position))) <
    -0.9
  ) {
    return true;
  }
  return dot(direction(p), direction(sun.position)) > 0.9;
}

/** The lurk region of one draw (`:4586-4603`). */
function lurkCode(choice: number): LocationCode {
  if (choice < 0.7) return "LANE_WP";
  if (choice < 0.8) return "LANE_PS";
  if (choice < 0.9) return "LANE_WS";
  return "WITCHPOINT";
}

/**
 * `configurationSetDestinationToPirateLurk` (`:4556-4612`). A lurk point
 * already chosen (`oolite_pirateLurk`, the `lurk` slot) becomes the
 * destination. Otherwise the ship's position is the lurk when it already
 * lurks on a lane (`onLane`), else one draw (`:4586`) picks a region (below
 * 0.7 the witchpoint-planet lane, 0.8 the planet-sun lane, 0.9 the
 * witchpoint-sun lane, else the witchpoint) and `system.locationFromCode`
 * a point in it; the lurk is stored, but the destination is not set on this
 * pass (Oolite's quirk, kept: a later pass heads for it). Always 1 km, at
 * cruise speed.
 */
export function configurationSetDestinationToPirateLurk(ctx: AiContext): void {
  const stored = getParameter(ctx, "lurk");
  if (stored !== null) {
    const [x = 0, y = 0, z = 0] = stored;
    ctx.ctl.setDestination(ctx.self, vec(x, y, z));
  } else {
    const p = ctx.view.body(ctx.self)?.position;
    let lurk = p !== undefined && onLane(ctx, p) ? p : undefined;
    if (lurk === undefined) {
      // not on a lane, or too close to a sun/planet
      const code = lurkCode(ctx.random());
      lurk = ctx.view.locationFromCode(code, ctx.random);
    }
    setParameter(ctx, "lurk", [lurk.x, lurk.y, lurk.z]);
  }
  ctx.ctl.setDesiredRange(ctx.self, 1000);
  ctx.ctl.setDesiredSpeed(ctx.self, cruiseSpeed(ctx));
}

/**
 * `configurationSetDestinationToSelectedPlanet` (`:4624-4633`): the selected
 * planet (`oolite_selectedPlanet`, the `pln` slot) at its radius plus 100 m,
 * at cruise speed; nothing with none selected.
 */
export function configurationSetDestinationToSelectedPlanet(
  ctx: AiContext,
): void {
  const id = getParameter(ctx, "pln");
  const planet =
    id === null || id === NO_ENTITY ? undefined : ctx.view.body(id);
  if (planet === undefined) return;
  ctx.ctl.setDestination(ctx.self, planet.position);
  ctx.ctl.setDesiredRange(ctx.self, planet.radius + 100);
  ctx.ctl.setDesiredSpeed(ctx.self, cruiseSpeed(ctx));
}

/**
 * `configurationSetDestinationToWaypoint` (`:4672-4680`): the waypoint at its
 * range (`oolite_waypoint` and `oolite_waypointRange`, the `wpcur` slot), at
 * cruise speed; nothing without one.
 */
export function configurationSetDestinationToWaypoint(ctx: AiContext): void {
  const waypoint = getParameter(ctx, "wpcur");
  if (waypoint === null) return;
  const [x = 0, y = 0, z = 0, range = 0] = waypoint;
  ctx.ctl.setDestination(ctx.self, vec(x, y, z));
  ctx.ctl.setDesiredRange(ctx.self, range);
  ctx.ctl.setDesiredSpeed(ctx.self, cruiseSpeed(ctx));
}

/**
 * `configurationSetWaypoint` (`:4693-4701`): with a waypoint generator set
 * (`./waypoints.ts`), run it, then head for the waypoint it chose.
 */
export function configurationSetWaypoint(ctx: AiContext): void {
  const generator = getWaypointGenerator(ctx);
  if (generator === null) return;
  WAYPOINT_GENERATORS[generator](ctx);
  configurationSetDestinationToWaypoint(ctx);
}

// ---------------------------------------------------------------------------
// The group (`:4747-4767`)

/**
 * `configurationAppointGroupLeader` (`:4747-4767`): a group without a leader
 * gets its first ship (`group.ships[0]`, Oolite's member order), then the
 * first ship with a hyperspace motor when there is one (the bias towards
 * jump-capable ships), each through `appointGroupLeader`, as Oolite assigns
 * `group.leader` twice. The ship that stays leader then takes the script's
 * leader role (`leaderRole`, `:4761-4765`); only the police script has one, so
 * the leader of a pirate or hunter group keeps its own.
 */
export function configurationAppointGroupLeader(ctx: AiContext): void {
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY || leaderOf(ctx, group) !== NO_ENTITY) return;
  const ships = groupShips(ctx, group);
  let leader = ships[0];
  if (leader === undefined) return;
  ctx.ctl.appointGroupLeader(ctx.self, group, leader);
  for (const ship of ships) {
    if (ctx.view.hyperspaceMotor(ship)) {
      // bias towards jump-capable ships
      ctx.ctl.appointGroupLeader(ctx.self, group, ship);
      leader = ship;
      break;
    }
  }
  const role = leaderRole(ctx);
  if (role !== null) ctx.ctl.setPrimaryRole(ctx.self, leader, role);
}

// ---------------------------------------------------------------------------
// The cargo demand (`:4794-4816`)

/**
 * `configurationForgetCargoDemand` (`:4794-4816`). A ship that demanded cargo
 * (`oolite_intership.cargodemanded` truthy) forgets the demand and whether it
 * was met (both deleted, the packed -1), then every ship of its group with a
 * priority AI (`ship.AIScript.oolite_priorityai`, set by the constructor,
 * `:53`: the view's `sharedParam` answers a started priority component only)
 * has its `oolite_cargoDropped` set to 0, in the group's order
 * (`group.ships`, Oolite's `OOShipGroup` array, plan 23.1-23): the actor on
 * its own state, every other member through `writeShared`. Oolite's
 * commented-out deletion of the leader's demand (`:4796-4799`) is not ported,
 * as it is not run.
 */
export function configurationForgetCargoDemand(ctx: AiContext): void {
  if (!isPackedTruthy(cargoDemand(ctx.ai, "cargodemanded"))) return;
  setCargoDemand(ctx.ai, "cargodemanded", -1);
  setCargoDemand(ctx.ai, "cargodemandmet", -1);
  // and make the group lose the cargo count from the last demand
  const group = groupOf(ctx, ctx.self);
  if (group === NO_ENTITY) return;
  for (const ship of groupShips(ctx, group)) {
    if (ship === ctx.self) {
      setCargoDemand(ctx.ai, "cargoDropped", 0);
    } else if (ctx.view.sharedParam(ship, "cd") !== undefined) {
      ctx.ctl.writeShared(ctx.self, ship, "cd", "cargoDropped", 0);
    }
  }
}

/**
 * The pirate configurations by Oolite name (the reachability guard of plan
 * 23-25 reads the keys; plan 23.1-15 registers them in the pirate trees),
 * frozen.
 */
export const PIRATE_CONFIGURATIONS = Object.freeze({
  configurationAcquireHostileCombatTarget,
  configurationSelectPlanet,
  configurationSelectWitchspaceDestinationInbound,
  configurationSetDestinationToGroupLeader,
  configurationSetDestinationToPirateLurk,
  configurationSetDestinationToSelectedPlanet,
  configurationSetDestinationToWaypoint,
  configurationSetWaypoint,
  configurationAppointGroupLeader,
  configurationForgetCargoDemand,
} satisfies Record<string, Configuration>);
