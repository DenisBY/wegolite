// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Where a repopulated group enters the system, and how (Phase 26, WORLD-19).
 *
 * An incoming group comes out of a wormhole near the witchpoint:
 * {@link wormholePosition} is the script's `_wormholePos`
 * (`oolite-populator.js:2348-2356`), and {@link witchspaceExitRotation} the
 * pose the engine gives a ship it adds there. Pirates launch from the main
 * planet: {@link repositionForLaunch} is the script's `_repositionForLaunch`
 * (`:2418-2452`). The draws come from the caller's stream. Pure: no clock, no
 * platform randomness.
 */

import { OOLITE_ORIENTATION_EPSILON } from "../../hyperspace/arrival.js";
import {
  add,
  cross,
  dot,
  lengthSquared,
  normalize,
  normalizeVec,
  quat,
  rotate,
  scale,
  sub,
  vec,
} from "../../math.js";
import type { Quat, Vec3 } from "../../math.js";
import { rngNext } from "../../rng.js";
import type { RngState } from "../../rng.js";
import type { SystemLayout } from "../layout.js";
import { MAX_PLACEMENT_TRIES } from "../placement.js";

/** `2000 + Math.random() * 3000`: the distance from the witchpoint, in metres. */
const WORMHOLE_MIN_DISTANCE = 2000;
const WORMHOLE_DISTANCE_RANGE = 3000;

/** `|x| + |y| < 1000`: too close to the witchpoint's axis, where its buoy is. */
const BUOY_AXIS_CLEARANCE = 1000;

/** The height of the point a launch from the planet starts from, in metres. */
const LAUNCH_BASE_HEIGHT = 125;

/** The height a ship launches from the planet at, in metres. */
const LAUNCH_HEIGHT = 250;

/** How far the launch point moves across the surface per ship, in metres. */
const LAUNCH_SPREAD = 15_000;

/** Wegolite's local forward axis. */
const LOCAL_FORWARD = vec(0, 0, -1);

/**
 * `Vector3D.randomDirection()`, which is `OORandomUnitVector`
 * (`OOVector.m:76-87`): three draws `u - 0.5` a candidate, rejected while
 * outside the ball of radius 0.5 or at its centre, then normalised. Capped at
 * `MAX_PLACEMENT_TRIES` as every rejection loop of the port is; the last
 * candidate is accepted then.
 */
function randomDirection(rng: RngState): Vec3 {
  let candidate = vec(0, 0, 0);
  for (let attempt = 0; attempt < MAX_PLACEMENT_TRIES; attempt += 1) {
    const x = rngNext(rng) - 0.5;
    const y = rngNext(rng) - 0.5;
    const z = rngNext(rng) - 0.5;
    candidate = vec(x, y, z);
    const square = x * x + y * y + z * z;
    if (square <= 0.25 && square !== 0) break;
  }
  return normalizeVec(candidate);
}

/**
 * `_wormholePos()` (`oolite-populator.js:2348-2356`): a point 2 to 5 km from
 * the witchpoint, the origin. A point on Oolite's negative-z side within 1 km
 * (`|x| + |y|`) of the z axis is mirrored to the positive side, "avoid
 * collision risk with witchbuoy". The draws are taken and the mirror applied
 * in Oolite's axes; Wegolite negates z, so the cleared side is its positive z,
 * the side away from the planet.
 */
export function wormholePosition(rng: RngState): Vec3 {
  const direction = randomDirection(rng);
  const distance =
    WORMHOLE_MIN_DISTANCE + rngNext(rng) * WORMHOLE_DISTANCE_RANGE;
  const x = direction.x * distance;
  const y = direction.y * distance;
  let z = direction.z * distance;
  if (z < 0 && Math.abs(x) + Math.abs(y) < BUOY_AXIS_CLEARANCE) {
    z = -z;
  }
  return vec(x, y, -z);
}

/**
 * `getWitchspaceExitRotation` (`Universe.m:8776-8791`): a quaternion close to
 * identity, three components `(gen_rnd_number() - 128) / 1024` beside a w of
 * 1, normalised, so the ship heads for the planet to within about 20 degrees.
 */
export function witchspaceExitRotation(rng: RngState): Quat {
  const tilt = (): number =>
    (Math.floor(rngNext(rng) * 256) - 128) * OOLITE_ORIENTATION_EPSILON;
  const x = tilt();
  const y = tilt();
  const z = tilt();
  return normalize(quat(1, x, y, z));
}

/** A point or direction between Oolite's axes and Wegolite's: z negated. */
function mirrored({ x, y, z }: Vec3): Vec3 {
  return vec(x, y, -z);
}

/**
 * `direction.rotationTo([0, 0, 1])` of a direction in Oolite's axes
 * (`quaternion_rotation_between`, `OOQuaternion.m:213-233`, floats), as the
 * orientation of a ship: its nose points along `direction`. The turn's axis
 * lies in the x-y plane, which the negated z leaves as it is. Exactly
 * backwards, (0, 0, -1), takes the antiparallel branch's half turn about x.
 * Setting the orientation normalises it (`orientationChanged`,
 * `Entity.m:697-701`).
 */
function rotationToForward({ x, y, z }: Vec3): Quat {
  const f = Math.fround;
  const s = f(Math.sqrt(f(f(1 + f(z)) * 2)));
  if (!(s > 0)) return quat(0, 1, 0, 0);
  const inverse = f(1 / s);
  return normalize(quat(f(s * 0.5), f(f(y) * inverse), f(f(-x) * inverse), 0));
}

/** The state `_repositionForLaunch` writes on a ship. */
export interface LaunchPose {
  readonly position: Vec3;
  readonly orientation: Quat;
  /** The ship's drift: its nose at its top speed. */
  readonly velocity: Vec3;
}

/**
 * `_repositionForLaunch(planet, ships)` (`oolite-populator.js:2418-2452`) for
 * the ships of one `_addShips` or `_addGroup` call, given by their top speeds
 * in the group's order: the pose of each.
 *
 * The base launch vector goes across the line between a sun and a station on
 * opposite sides of the planet, or away from both on the same side. The ships
 * are placed from the last to the first, 250 m over the surface with the nose
 * out, each launch vector from the one before: the script steps up to 15 km
 * across the surface and normalises the point it reaches. It normalises it as
 * a position, so as seen from the witchpoint and not from the planet's
 * centre; the port keeps that, and the pirates launch from the planet's far
 * side. Worked in Oolite's axes; the z is negated on the way in and out.
 *
 * A sun and a station exactly opposite each other leave a zero launch vector,
 * which the first ship's step replaces; a step that reaches the witchpoint
 * itself takes Oolite's z axis, where `HPvector_normal` would leave the ship
 * at the planet's centre.
 */
export function repositionForLaunch(
  layout: Pick<SystemLayout, "planet" | "sun" | "station">,
  maxSpeeds: readonly number[],
  rng: RngState,
): readonly LaunchPose[] {
  const planet = mirrored(layout.planet.position);
  const { radius } = layout.planet;
  const sun = sub(mirrored(layout.sun.position), planet);
  const station = sub(mirrored(layout.station.position), planet);
  let launch =
    dot(sun, station) < 0
      ? normalizeVec(cross(sun, station))
      : scale(normalizeVec(add(normalizeVec(sun), normalizeVec(station))), -1);
  let point = add(planet, scale(launch, radius + LAUNCH_BASE_HEIGHT));
  const poses: LaunchPose[] = [];
  for (const maxSpeed of [...maxSpeeds].reverse()) {
    const across = scale(cross(launch, randomDirection(rng)), LAUNCH_SPREAD);
    const reached = add(point, across);
    launch =
      lengthSquared(reached) === 0 ? vec(0, 0, 1) : normalizeVec(reached);
    point = add(planet, scale(launch, radius + LAUNCH_HEIGHT));
    const orientation = rotationToForward(launch);
    poses.push({
      position: mirrored(point),
      orientation,
      velocity: scale(rotate(orientation, LOCAL_FORWARD), maxSpeed),
    });
  }
  return poses.reverse();
}
