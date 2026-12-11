// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Where a repopulated group enters the system, and how (Phase 26, WORLD-19).
 *
 * An incoming group comes out of a wormhole near the witchpoint:
 * {@link wormholePosition} is the script's `_wormholePos`
 * (`oolite-populator.js:2348-2356`), and {@link witchspaceExitRotation} the
 * pose the engine gives a ship it adds there. The draws come from the caller's
 * stream. Pure: no clock, no platform randomness.
 */

import { OOLITE_ORIENTATION_EPSILON } from "../../hyperspace/arrival.js";
import { normalize, normalizeVec, quat, vec } from "../../math.js";
import type { Quat, Vec3 } from "../../math.js";
import { rngNext } from "../../rng.js";
import type { RngState } from "../../rng.js";
import { MAX_PLACEMENT_TRIES } from "../placement.js";

/** `2000 + Math.random() * 3000`: the distance from the witchpoint, in metres. */
const WORMHOLE_MIN_DISTANCE = 2000;
const WORMHOLE_DISTANCE_RANGE = 3000;

/** `|x| + |y| < 1000`: too close to the witchpoint's axis, where its buoy is. */
const BUOY_AXIS_CLEARANCE = 1000;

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
