// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Reading Oolite's close-range sun rings by their angle from the eye-to-sun
 * line (Phase 28, WORLD-29). Pure geometry: no fixture is read here.
 */

import { CORONA_SEGMENTS } from "../../src/render/bodies/sun-corona.js";

/**
 * The radius `rho`, in sun radii, of the Oolite ring seen at the angle whose
 * tangent is `t` from the eye-to-sun line, the eye `d` sun radii from the
 * sun's centre: the smaller root of `t (d^2 - rho^2) = rho d`.
 */
export function ringRadiusOfTangent(t: number, d: number): number {
  if (!(t > 0)) return 0;
  return (d * (Math.sqrt(1 + 4 * t * t) - 1)) / (2 * t);
}

/**
 * The angle in degrees, from the eye-to-sun line, at which an eye
 * `cameraDistance` metres from the sun's centre sees band ring `ringIndex` (0
 * to 4) of `writeCoronaArrays`' positions: the mean over the ring's 360
 * vertices of `atan2(lateral, d + z)`. The eye sits at local (0, 0, -d) and `z`
 * is the stored coordinate, the negative pull toward the eye, so `d + z` is
 * `d` minus the pull; a ring pulled behind the eye reads above 90 degrees.
 */
export function coronaRingAngleDegrees(
  position: Float32Array,
  ringIndex: number,
  cameraDistance: number,
): number {
  // The centre and the fan's copy of ring 0 come before band ring 0.
  const first = 1 + CORONA_SEGMENTS * (1 + ringIndex);
  let sum = 0;
  for (let i = 0; i < CORONA_SEGMENTS; i += 1) {
    const offset = (first + i) * 3;
    const x = position[offset] ?? NaN;
    const y = position[offset + 1] ?? NaN;
    const z = position[offset + 2] ?? NaN;
    sum += Math.atan2(Math.hypot(x, y), cameraDistance + z);
  }
  return ((sum / CORONA_SEGMENTS) * 180) / Math.PI;
}
