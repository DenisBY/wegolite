// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Reading Oolite's close-range sun rings by their angle from the eye-to-sun
 * line, and the corona profile a sun mesh draws (Phase 28, WORLD-29). Pure
 * geometry: no fixture is read here.
 */

import type * as THREE from "three";

import { SUN_BRIGHTNESS_FACTOR } from "../../src/render/bodies/sun.js";
import {
  CORONA_RINGS,
  CORONA_SEGMENTS,
  SUN_CORONA_ALPHA_FACTOR,
} from "../../src/render/bodies/sun-corona.js";
import type { Rgb } from "../../src/render/lighting.js";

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

/** One band ring as drawn: the means over its 360 vertices. */
export interface DrawnRing {
  /** The distance from the line of sight, in sun radii. */
  readonly radius: number;
  /** The HDR colour, the factor 80 included. */
  readonly colour: Rgb;
  /** The alpha, `SUN_CORONA_ALPHA_FACTOR` included. */
  readonly alpha: number;
}

/** Band rings 0 to 4 of a sun mesh's drawn `position`, `aColour` and `aAlpha`. */
export function drawnCoronaRings(
  geometry: THREE.BufferGeometry,
  sunRadius: number,
): DrawnRing[] {
  const position = geometry.getAttribute("position");
  const colour = geometry.getAttribute("aColour");
  const alpha = geometry.getAttribute("aAlpha");
  return Array.from({ length: CORONA_RINGS }, (_, ring): DrawnRing => {
    // The centre and the fan's copy of ring 0 come before band ring 0.
    const first = 1 + CORONA_SEGMENTS * (1 + ring);
    const mean = (value: (vertex: number) => number): number => {
      let sum = 0;
      for (let i = 0; i < CORONA_SEGMENTS; i += 1) sum += value(first + i);
      return sum / CORONA_SEGMENTS;
    };
    return {
      radius:
        mean((v) => Math.hypot(position.getX(v), position.getY(v))) / sunRadius,
      colour: [
        mean((v) => colour.getX(v)),
        mean((v) => colour.getY(v)),
        mean((v) => colour.getZ(v)),
      ],
      alpha: mean((v) => alpha.getX(v)),
    };
  });
}

/**
 * The corona profile a sun mesh draws, read from its attributes: a function of
 * the radius in sun radii on the scale of `coronaProfile` (divided by
 * `SUN_BRIGHTNESS_FACTOR x SUN_CORONA_ALPHA_FACTOR`). Between rings the mean
 * colour and the mean alpha are each interpolated linearly and multiplied; the
 * profile is 0 inside one sun radius and beyond ring 4. A radius between 1 and
 * a ring 0 that float32 stored a step above 1 reads ring 0.
 *
 * It reads the lateral profile only. The pull toward the eye (the stored z) is
 * pinned by the z cases of tests/render/sun-corona.test.ts and met by the ray
 * trace through the drawn positions (rule T2, plan 28-05).
 */
export function coronaArraysProfile(
  geometry: THREE.BufferGeometry,
  sunRadius: number,
): (radiusOverSunRadius: number) => Rgb {
  const rings = drawnCoronaRings(geometry, sunRadius);
  const scale = SUN_BRIGHTNESS_FACTOR * SUN_CORONA_ALPHA_FACTOR;
  return (radius) => {
    if (!(radius >= 1)) return [0, 0, 0];
    const rho = Math.max(radius, rings[0]?.radius ?? NaN);
    for (const [j, inner] of rings.entries()) {
      const outer = rings[j + 1];
      if (outer === undefined || outer.radius <= inner.radius) continue;
      if (rho < inner.radius || rho > outer.radius) continue;
      const t = (rho - inner.radius) / (outer.radius - inner.radius);
      const alpha = inner.alpha * (1 - t) + outer.alpha * t;
      const channel = (c: 0 | 1 | 2): number =>
        ((inner.colour[c] * (1 - t) + outer.colour[c] * t) * alpha) / scale;
      return [channel(0), channel(1), channel(2)];
    }
    return [0, 0, 0];
  };
}
