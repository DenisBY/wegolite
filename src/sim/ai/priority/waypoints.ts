// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The patrol waypoint generators of the priority AI (AI-04; Phase 23.1 plan
 * 23.1-11, Phase 25 plan 25-07): `waypointsSpacelanePatrol`,
 * `waypointsStationPatrol` and `waypointsWitchpointPatrol`
 * (`oolite-priorityai.js`, pin 7437f22, `:6477-6668`), and the generator setter
 * and getter (`:584-587`, `:446-449`). The pirate interceptor's script sets the
 * station patrol for a `pirate-aegis-raider`, else the spacelane patrol
 * (`oolite-pirateInterceptorAI.js`); the police script one of the three by the
 * ship's role (`oolite-policeAI.js:39-56`).
 *
 * - **The slot.** Oolite stores the generator function in the controller's
 *   closure (`waypointgenerator`); Wegolite stores its name in `wpgen`, a
 *   closed name set (`WAYPOINT_GENERATORS`), and the waypoint and its range
 *   in `wpcur` (`[x, y, z, range]`, `oolite_waypoint` and
 *   `oolite_waypointRange`; D-24, no new key).
 * - **Draws.** `ctx.random()` at the JS sites only (`:6492`, `:6505`,
 *   `:6518`, `:6531`, `:6543`, `:6555`); the station and witchpoint patrols
 *   draw nothing.
 * - **The frame.** Wegolite's world is Oolite's with z negated
 *   (`src/sim/world/layout.ts`). Distances and dot products are the same in
 *   both; the spacelane patrol's lane-1 test reads Oolite's z, and the station
 *   patrol builds its square in Oolite's frame (a cross product turns over in
 *   the mirror) and mirrors the axes back. The witchpoint patrol mirrors its
 *   four points once and compares the odometer with Oolite's z of the planet.
 */

import {
  add,
  cross,
  dot,
  length,
  rotate,
  scale,
  sub,
  vec,
} from "../../math.js";
import type { Vec3 } from "../../math.js";
import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { distanceToPoint, getParameter, setParameter } from "./engine.js";
import { SCANNER_RANGE, groupOf, isStation, leaderOf } from "./helpers.js";

/** Wegolite's local forward axis (-Z); Oolite's `vectorForward` is its +Z with z negated. */
const LOCAL_FORWARD = vec(0, 0, -1);

/** `v` in the other frame: Oolite's and Wegolite's differ by the sign of z. */
function mirrored(v: Vec3): Vec3 {
  return vec(v.x, v.y, -v.z);
}

/** Oolite's z of a Wegolite position. */
function ooliteZ(v: Vec3): number {
  return -v.z;
}

/** `Vector3D.direction()`: `v` times the inverse of its length; zero stays zero. */
function direction(v: Vec3): Vec3 {
  const m = length(v);
  return m === 0 ? vec(0, 0, 0) : scale(v, 1 / m);
}

/** `setParameter("oolite_waypoint", at)` and `("oolite_waypointRange", range)`. */
function setWaypoint(ctx: AiContext, at: Vec3, range: number): void {
  setParameter(ctx, "wpcur", [at.x, at.y, at.z, range]);
}

/** The witchpoint, 7500 m: the fallback of both generators. */
function headForWitchpoint(ctx: AiContext): void {
  setWaypoint(ctx, vec(0, 0, 0), 7500);
}

type Choice = "WITCHPOINT" | "PLANET" | "SUN";

/** `Math.random() < threshold ? below : above`, one draw. */
function pick(
  ctx: AiContext,
  threshold: number,
  below: Choice,
  above: Choice,
): Choice {
  return ctx.random() < threshold ? below : above;
}

/**
 * `waypointsSpacelanePatrol` (`:6477-6574`). With no sun or main planet the
 * witchpoint, 7500 m. Else, from the ship's position `p` (read now, not the
 * cached one), the first case that holds draws once and picks the next stop:
 *
 * - near the witchpoint (`|p| < 10000`): the planet below 0.9, else the sun
 *   (`:6492`);
 * - within two planet radii of the planet: the witchpoint below 0.75, else
 *   the sun (`:6505`);
 * - within three sun radii of the sun: the planet below 0.9, else the sun
 *   (`:6518`);
 * - on lane 1 (Oolite's `p.z` below the planet's, and `x² + y²` under
 *   `4 scannerRange²`): the planet below 0.5, else the witchpoint (`:6531`);
 * - on lane 2 (`(p - planet) . (p - sun) < -0.9`, Oolite's unnormalised dot
 *   product kept): the planet below 0.5, else the sun (`:6543`);
 * - on lane 3 (`p . sun > 0.9`, unnormalised as well): the witchpoint below
 *   0.5, else the sun (`:6555`);
 * - else the planet, without a draw.
 *
 * The stops: the witchpoint at 7500 m, the planet at two radii, the sun at
 * 2.5 radii.
 */
export function waypointsSpacelanePatrol(ctx: AiContext): void {
  const sun = ctx.view.body(ctx.view.sun());
  const planet = ctx.view.body(ctx.view.mainPlanet());
  const self = ctx.view.body(ctx.self);
  // nova/interstellar space exception
  if (sun === undefined || planet === undefined || self === undefined) {
    headForWitchpoint(ctx);
    return;
  }
  const p = self.position;
  let choice: Choice;
  if (length(p) < 10000) {
    // near witchpoint
    choice = pick(ctx, 0.9, "PLANET", "SUN");
  } else if (length(sub(p, planet.position)) < planet.radius * 2) {
    // near planet
    choice = pick(ctx, 0.75, "WITCHPOINT", "SUN");
  } else if (length(sub(p, sun.position)) < sun.radius * 3) {
    // near sun
    choice = pick(ctx, 0.9, "PLANET", "SUN");
  } else if (
    ooliteZ(p) < ooliteZ(planet.position) &&
    p.x * p.x + p.y * p.y < SCANNER_RANGE * SCANNER_RANGE * 4
  ) {
    // on lane 1
    choice = pick(ctx, 0.5, "PLANET", "WITCHPOINT");
  } else if (dot(sub(p, planet.position), sub(p, sun.position)) < -0.9) {
    // on lane 2
    choice = pick(ctx, 0.5, "PLANET", "SUN");
  } else if (dot(p, sun.position) > 0.9) {
    // on lane 3
    choice = pick(ctx, 0.5, "WITCHPOINT", "SUN");
  } else {
    // we're not on any lane. Return to the planet
    choice = "PLANET";
  }
  switch (choice) {
    case "WITCHPOINT":
      headForWitchpoint(ctx);
      return;
    case "PLANET":
      setWaypoint(ctx, planet.position, planet.radius * 2);
      return;
    case "SUN":
      setWaypoint(ctx, sun.position, sun.radius * 2.5);
      return;
  }
}

/**
 * `waypointsStationPatrol` (`:6577-6635`). The station is the group's leader
 * when that is a station, else the main station; with neither, the
 * witchpoint at 7500 m. From the station's forward vector `z`, `tmp` is
 * `z × sun direction` (`(0, 1, 0)` with no sun), `x = z × tmp` and
 * `y = z × x`; the four points lie 25 km from the station along `+x`, `+y`,
 * `-x` and `-y`, in that order. The waypoint is the first point, or the point
 * after the first one within 500 m of the ship (the cached position, as
 * `this.distance` reads it), at a range of 100 m. No draw.
 */
export function waypointsStationPatrol(ctx: AiContext): void {
  let stationId = NO_ENTITY;
  const leader = leaderOf(ctx, groupOf(ctx, ctx.self));
  if (leader !== NO_ENTITY && isStation(ctx, leader)) stationId = leader;
  if (stationId === NO_ENTITY) stationId = ctx.view.mainStation();
  const station = ctx.view.body(stationId);
  if (station === undefined) {
    headForWitchpoint(ctx);
    return;
  }
  // The square is built in Oolite's frame: the mirror turns a cross product over.
  const z = mirrored(rotate(station.orientation, LOCAL_FORWARD));
  const sun = ctx.view.body(ctx.view.sun());
  const tmp =
    sun === undefined
      ? vec(0, 1, 0)
      : cross(z, direction(mirrored(sun.position)));
  const x = mirrored(cross(z, tmp));
  const y = mirrored(cross(z, cross(z, tmp)));
  // x and y now consistent vectors relative to a rotating station
  patrolSquare(ctx, [
    add(station.position, scale(x, 25000)),
    add(station.position, scale(y, 25000)),
    add(station.position, scale(x, -25000)),
    add(station.position, scale(y, -25000)),
  ]);
}

/**
 * The next of four patrol points, 100 m (`:6620-6633`, `:6653-6664`): the
 * first, or the one after the first point within 500 m of the ship.
 */
function patrolSquare(
  ctx: AiContext,
  waypoints: readonly [Vec3, Vec3, Vec3, Vec3],
): void {
  let waypoint = waypoints[0];
  for (let i = 0; i <= 3; i += 1) {
    if (distanceToPoint(ctx, waypoints[i] ?? waypoint) < 500) {
      waypoint = waypoints[(i + 1) % 4] ?? waypoint;
      break;
    }
  }
  setWaypoint(ctx, waypoint, 100);
}

/** How far past the planet's z a witchpoint patrol flies before it goes home (`:6639`). */
const WITCHPOINT_PATROL_LENGTH = 200000;

/** The four points around the witchpoint, in Oolite's frame (`:6646-6651`). */
const WITCHPOINT_SQUARE = Object.freeze([
  Object.freeze(vec(15000, 0, 5000)),
  Object.freeze(vec(0, 15000, -5000)),
  Object.freeze(vec(-15000, 0, 5000)),
  Object.freeze(vec(0, -15000, -5000)),
] as const);

/**
 * `waypointsWitchpointPatrol` (`:6637-6668`). A ship that flew more metres than
 * Oolite's z of the main planet plus 200 km goes to the main station, 10 km.
 * Else the four points around the witchpoint in order, as the station patrol
 * takes its own: the first, or the point after the first one within 500 m, at
 * a range of 100 m. No draw.
 */
export function waypointsWitchpointPatrol(ctx: AiContext): void {
  const planet = ctx.view.body(ctx.view.mainPlanet());
  const station = ctx.view.body(ctx.view.mainStation());
  if (
    planet !== undefined &&
    station !== undefined &&
    ctx.view.distanceTravelled(ctx.self) >
      ooliteZ(planet.position) + WITCHPOINT_PATROL_LENGTH
  ) {
    setWaypoint(ctx, station.position, 10000);
    return;
  }
  const [a, b, c, d] = WITCHPOINT_SQUARE;
  patrolSquare(ctx, [mirrored(a), mirrored(b), mirrored(c), mirrored(d)]);
}

/**
 * The waypoint generators by stored name, frozen: the closed set `wpgen`
 * holds.
 */
export const WAYPOINT_GENERATORS = Object.freeze({
  spacelanePatrol: waypointsSpacelanePatrol,
  stationPatrol: waypointsStationPatrol,
  witchpointPatrol: waypointsWitchpointPatrol,
});

/** A name of `WAYPOINT_GENERATORS`. */
export type WaypointGeneratorName = keyof typeof WAYPOINT_GENERATORS;

function isGeneratorName(name: unknown): name is WaypointGeneratorName {
  return typeof name === "string" && Object.hasOwn(WAYPOINT_GENERATORS, name);
}

/**
 * `setWaypointGenerator` (`:584-587`): store the generator's name; null
 * unsets it. A name outside the closed set is refused and the stored one
 * kept.
 */
export function setWaypointGenerator(
  ctx: AiContext,
  name: WaypointGeneratorName | null,
): void {
  if (name !== null && !isGeneratorName(name)) return;
  setParameter(ctx, "wpgen", name);
}

/**
 * `getWaypointGenerator` (`:446-449`, read at `:4695`): the stored generator's
 * name; null when none is stored or the stored name is not in the closed set.
 */
export function getWaypointGenerator(
  ctx: AiContext,
): WaypointGeneratorName | null {
  const name = getParameter(ctx, "wpgen");
  return isGeneratorName(name) ? name : null;
}
