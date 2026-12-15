// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Reading Oolite's close-range sun rings by their angle from the eye-to-sun
 * line, and the corona profile a sun mesh draws, in one frame and over time
 * (Phase 28, WORLD-29). No fixture is read here.
 */

import * as THREE from "three";

import type { System } from "../../src/content/types.js";
import {
  SUN_BRIGHTNESS_FACTOR,
  createSun,
  sunDiscColour,
  sunOuterCoronaColour,
} from "../../src/render/bodies/sun.js";
import {
  CORONA_RINGS,
  CORONA_SEGMENTS,
  SUN_CORONA_ALPHA_FACTOR,
  coronaRanrotSeed,
  createCoronaArrays,
  createCoronaShimmer,
  writeCoronaArrays,
} from "../../src/render/bodies/sun-corona.js";
import type { Rgb } from "../../src/render/lighting.js";
import { createRanrot } from "../../src/sim/economy/ranrot.js";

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

/** The frames a time mean averages: two minutes of the shimmer. */
export const TIME_MEAN_FRAMES = 3600;

/** The time between two of those frames. */
const TIME_MEAN_FRAME_SECONDS = 1 / 30;

/** The eye's distance in sun radii, the one the captures of plan 22.3-01 were shot at. */
const TIME_MEAN_EYE_RADII = 7;

/** One system's corona drawn frame by frame, the eye 7 sun radii from the sun's centre. */
export interface CoronaFrames {
  /** The attributes of the last frame drawn: `position`, `aColour` and `aAlpha`. */
  readonly geometry: THREE.BufferGeometry;
  /** Draw frame `index`, 1/30 s after the one before. */
  draw(index: number): void;
}

/** The frames `createSun` draws. */
export function productionCoronaFrames(
  system: System,
  sunRadius: number,
): CoronaFrames {
  const body = createSun(system, sunRadius, system.sun_color);
  body.sun.position.set(0, 0, -TIME_MEAN_EYE_RADII * sunRadius);
  const camera = new THREE.PerspectiveCamera();
  return {
    geometry: body.sun.geometry,
    draw(index) {
      body.update(index * TIME_MEAN_FRAME_SECONDS, camera);
    },
  };
}

/**
 * The same frames without the outer corona's hue offset: the system's own
 * shimmer through `writeCoronaArrays`. At a grey sun, where an offset changes
 * nothing, they must equal `productionCoronaFrames` (tests/render/sun.test.ts).
 */
export function coronaFramesWithoutHueOffset(
  system: System,
  sunRadius: number,
): CoronaFrames {
  const shimmer = createCoronaShimmer({
    random: createRanrot(coronaRanrotSeed(system.random_seed)),
    coronaShimmer: system.corona_shimmer,
    coronaHues: system.corona_hues,
  });
  const colours = {
    discColour: sunDiscColour(system.sun_color),
    outerCoronaColour: sunOuterCoronaColour(system.sun_color, 0),
  };
  const arrays = createCoronaArrays();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(arrays.position, 3),
  );
  geometry.setAttribute("aColour", new THREE.BufferAttribute(arrays.colour, 3));
  geometry.setAttribute("aAlpha", new THREE.BufferAttribute(arrays.alpha, 1));
  return {
    geometry,
    draw(index) {
      shimmer.step(index * TIME_MEAN_FRAME_SECONDS);
      writeCoronaArrays(
        {
          sunRadius,
          coronaFlare: system.corona_flare,
          ...colours,
          blending: shimmer.blending,
          rvalue: shimmer.rvalue,
          stage: shimmer.stage,
        },
        TIME_MEAN_EYE_RADII * sunRadius,
        arrays,
      );
    },
  };
}

/**
 * `coronaArraysProfile` averaged over `TIME_MEAN_FRAMES` drawn frames of the
 * system's shimmer, at each radius asked for: what a capture's average over
 * time sees of the drawn corona, Oolite's green clamp vertex by vertex
 * included. With the hue offset "production" the frames are `createSun`'s; with
 * "none" the outer corona keeps the sun's own hue.
 */
export function coronaArraysTimeMeanProfile(
  system: System,
  options: {
    readonly sunRadius: number;
    readonly hueOffset: "none" | "production";
  },
): (radiusOverSunRadius: number) => Rgb {
  const { sunRadius, hueOffset } = options;
  const frames =
    hueOffset === "production"
      ? productionCoronaFrames(system, sunRadius)
      : coronaFramesWithoutHueOffset(system, sunRadius);
  const profiles = Array.from({ length: TIME_MEAN_FRAMES }, (_, index) => {
    frames.draw(index);
    return coronaArraysProfile(frames.geometry, sunRadius);
  });
  // A fit asks for the same few hundred radii at every trial scale.
  const means = new Map<number, Rgb>();
  return (radius) => {
    const known = means.get(radius);
    if (known !== undefined) return known;
    const sum: [number, number, number] = [0, 0, 0];
    for (const profile of profiles) {
      const value = profile(radius);
      for (const c of [0, 1, 2] as const) sum[c] += value[c];
    }
    const mean: Rgb = [
      sum[0] / TIME_MEAN_FRAMES,
      sum[1] / TIME_MEAN_FRAMES,
      sum[2] / TIME_MEAN_FRAMES,
    ];
    means.set(radius, mean);
    return mean;
  };
}
