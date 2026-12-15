// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Reading Oolite's close-range sun rings by their angle from the eye-to-sun
 * line, the corona profile a sun mesh draws, in one frame and over time, and
 * the replay of a captured band pose (Phase 28, WORLD-29). No fixture is read
 * here.
 *
 * The replay is the Wegolite side of rules E8, T2 and T7 in
 * tools/oolite-reference/sun-close/reading.ts: the rays that rule gives each
 * counted cell are cast at the arrays `writeCoronaArrays` fills, frame by frame
 * of simulated sessions, and the levels they show are reduced by the estimator
 * that read Oolite's shots. No WebGL is involved.
 */

import * as THREE from "three";

import type { System } from "../../src/content/types.js";
import {
  SUN_BRIGHTNESS_FACTOR,
  createSun,
  selectCoronaShimmerVariant,
  selectedCoronaShimmerVariant,
  sunDiscColour,
  sunOuterCoronaColour,
} from "../../src/render/bodies/sun.js";
import { starGlareAlpha } from "../../src/render/bodies/star-glare.js";
import {
  CORONA_FAN_INDEX_COUNT,
  CORONA_HUE_OFFSET_FACTOR,
  CORONA_RINGS,
  CORONA_SEGMENTS,
  SUN_CORONA_ALPHA_FACTOR,
  billboardBasis,
  coronaIndex,
  coronaRanrotSeed,
  createCandidateShimmer,
  createCoronaArrays,
  createCoronaShimmer,
  writeCoronaArrays,
} from "../../src/render/bodies/sun-corona.js";
import type {
  CoronaArrays,
  CoronaInput,
  CoronaShimmer,
  CoronaShimmerVariant,
} from "../../src/render/bodies/sun-corona.js";
import type { Rgb } from "../../src/render/lighting.js";
import {
  DITHER_MEAN_LEVELS,
  OOLITE_ACES_M1,
  OOLITE_ACES_M2,
  OOLITE_HIGHLIGHTS_FIX_LMT,
  ooliteEncode,
} from "../../src/render/oolite-output.js";
import { createRanrot } from "../../src/sim/economy/ranrot.js";
import type { Ranrot } from "../../src/sim/economy/ranrot.js";
import {
  backgroundHdr,
  e8CellRays,
  e8DroppedBins,
  ensembleMemberSeed,
  poseProfile,
} from "../../tools/oolite-reference/sun-close/reading.js";
import type {
  CapturedPose,
  CellEntry,
  FrameProfile,
  PoseCells,
  SunCloseRule,
  Vec3 as OoliteVec3,
} from "../../tools/oolite-reference/sun-close/reading.js";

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

/** `createSun` with one variant's shimmer; the selection is left as it was. */
function createSunWith(
  variant: CoronaShimmerVariant,
  system: System,
  sunRadius: number,
) {
  const selected = selectedCoronaShimmerVariant();
  selectCoronaShimmerVariant(variant);
  try {
    return createSun(system, sunRadius, system.sun_color);
  } finally {
    selectCoronaShimmerVariant(selected);
  }
}

/** The frames `createSun` draws. */
export function productionCoronaFrames(
  system: System,
  sunRadius: number,
  variant: CoronaShimmerVariant = "oolite",
): CoronaFrames {
  const body = createSunWith(variant, system, sunRadius);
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
  variant: CoronaShimmerVariant = "oolite",
): CoronaFrames {
  const createShimmer =
    variant === "candidate" ? createCandidateShimmer : createCoronaShimmer;
  const shimmer = createShimmer({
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
    readonly variant?: CoronaShimmerVariant;
  },
): (radiusOverSunRadius: number) => Rgb {
  const { sunRadius, hueOffset, variant } = options;
  const frames =
    hueOffset === "production"
      ? productionCoronaFrames(system, sunRadius, variant)
      : coronaFramesWithoutHueOffset(system, sunRadius, variant);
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

// The replay of a captured band pose (rules E8, T2 and T7)

/** A ray from the eye in the billboard frame, where the eye is (0, 0, -d). */
export interface BillboardRay {
  /** The unit direction. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The one-degree sector of the ray's azimuth: every point of the ray has one azimuth. */
  readonly sector: number;
  /** The sector below, for a ray that runs exactly along a vertex column; otherwise -1. */
  readonly sectorBelow: number;
}

/** Give a direction in the billboard frame the sector whose triangles it can meet. */
export function billboardRay(x: number, y: number, z: number): BillboardRay {
  // The arrays' own azimuth: vertex i of a ring sits at i degrees, from local
  // y toward local x. A raw atan2 is negative over half the ring.
  const azimuth = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
  const sector = Math.floor(azimuth);
  return {
    x,
    y,
    z,
    sector,
    sectorBelow:
      azimuth === sector
        ? (sector + CORONA_SEGMENTS - 1) % CORONA_SEGMENTS
        : -1,
  };
}

/** The triangles a ray can meet: one of the disc's fan and two in each band. */
export const TRIANGLES_PER_SECTOR = 1 + 2 * (CORONA_RINGS - 1);

/** A determinant of a smaller magnitude means a ray parallel to the triangle: a miss. */
export const PARALLEL_DETERMINANT = 1e-12;

/** The disc's triangles come first in `coronaIndex`. */
const FAN_TRIANGLES = CORONA_FAN_INDEX_COUNT / 3;

/** The number, in `coronaIndex`, of one of the `TRIANGLES_PER_SECTOR` triangles of a sector. */
export function sectorTriangle(sector: number, slot: number): number {
  return slot === 0
    ? sector
    : FAN_TRIANGLES + sector * (TRIANGLES_PER_SECTOR - 1) + slot - 1;
}

/** What one ray meets. */
export interface CoronaRayHits {
  /**
   * The bands' colour x alpha summed over the triangles hit, as the GPU adds
   * them: a fold in the noise can put two triangles of one band on one ray. A
   * ray that meets the disc, which is opaque, starts from the disc's colour.
   */
  red: number;
  green: number;
  blue: number;
  /** How many of `triangles` this ray filled. */
  count: number;
  /** The numbers of the triangles hit, in `coronaIndex`; below 360 the disc's. */
  readonly triangles: Int32Array;
}

export function createCoronaRayHits(): CoronaRayHits {
  return {
    red: 0,
    green: 0,
    blue: 0,
    count: 0,
    triangles: new Int32Array(TRIANGLES_PER_SECTOR),
  };
}

/**
 * The numbers one triangle keeps in the store: the three vectors its
 * Moller-Trumbore test dots with a ray's direction, the numerator of the
 * distance, then red, green, blue and alpha of its three vertices.
 */
const TERMS_PER_TRIANGLE = 10 + 3 * 4;
const TERMS_PER_SECTOR = TERMS_PER_TRIANGLE * TRIANGLES_PER_SECTOR;

/** The store `coronaTriangleTerms` fills, allocated once per pose. */
export function createCoronaTriangleTerms(): Float64Array {
  return new Float64Array(TERMS_PER_SECTOR * CORONA_SEGMENTS);
}

/**
 * Fill the store with what the Moller-Trumbore test of every triangle needs and
 * no ray changes, for the arrays of one frame and an eye `cameraDistance`
 * metres from the sun's centre. Call it after every rewrite of the arrays.
 *
 * With E1 and E2 a triangle's edges from its first vertex V0, T = eye - V0 and
 * D a ray's direction, the test's determinant E1 . (D x E2) is D . (E2 x E1),
 * u's numerator T . (D x E2) is D . (E2 x T), v's is D . (T x E1) and the
 * distance's is E2 . (T x E1). All the rays start at the eye, so everything
 * but D is the frame's.
 */
export function coronaTriangleTerms(
  arrays: CoronaArrays,
  cameraDistance: number,
  terms: Float64Array,
): void {
  const { position, colour, alpha } = arrays;
  const index = coronaIndex();
  let at = 0;
  for (let sector = 0; sector < CORONA_SEGMENTS; sector += 1) {
    for (let slot = 0; slot < TRIANGLES_PER_SECTOR; slot += 1) {
      const first = sectorTriangle(sector, slot) * 3;
      const a = index[first]!;
      const b = index[first + 1]!;
      const c = index[first + 2]!;
      const ax = position[a * 3]!;
      const ay = position[a * 3 + 1]!;
      const az = position[a * 3 + 2]!;
      const e1x = position[b * 3]! - ax;
      const e1y = position[b * 3 + 1]! - ay;
      const e1z = position[b * 3 + 2]! - az;
      const e2x = position[c * 3]! - ax;
      const e2y = position[c * 3 + 1]! - ay;
      const e2z = position[c * 3 + 2]! - az;
      const tx = -ax;
      const ty = -ay;
      const tz = -cameraDistance - az;
      const qx = ty * e1z - tz * e1y;
      const qy = tz * e1x - tx * e1z;
      const qz = tx * e1y - ty * e1x;

      terms[at] = e2y * e1z - e2z * e1y;
      terms[at + 1] = e2z * e1x - e2x * e1z;
      terms[at + 2] = e2x * e1y - e2y * e1x;
      terms[at + 3] = e2y * tz - e2z * ty;
      terms[at + 4] = e2z * tx - e2x * tz;
      terms[at + 5] = e2x * ty - e2y * tx;
      terms[at + 6] = qx;
      terms[at + 7] = qy;
      terms[at + 8] = qz;
      terms[at + 9] = e2x * qx + e2y * qy + e2z * qz;
      at += 10;
      for (let corner = 0; corner < 3; corner += 1) {
        const vertex = index[first + corner]!;
        terms[at] = colour[vertex * 3]!;
        terms[at + 1] = colour[vertex * 3 + 1]!;
        terms[at + 2] = colour[vertex * 3 + 2]!;
        terms[at + 3] = alpha[vertex]!;
        at += 4;
      }
    }
  }
}

function traceSector(
  terms: Float64Array,
  ray: BillboardRay,
  sector: number,
  out: CoronaRayHits,
): void {
  const { x, y, z } = ray;
  let at = sector * TERMS_PER_SECTOR;
  for (
    let slot = 0;
    slot < TRIANGLES_PER_SECTOR;
    slot += 1, at += TERMS_PER_TRIANGLE
  ) {
    const determinant =
      x * terms[at]! + y * terms[at + 1]! + z * terms[at + 2]!;
    if (Math.abs(determinant) < PARALLEL_DETERMINANT) continue;
    const u =
      (x * terms[at + 3]! + y * terms[at + 4]! + z * terms[at + 5]!) /
      determinant;
    if (u < 0 || u > 1) continue;
    const v =
      (x * terms[at + 6]! + y * terms[at + 7]! + z * terms[at + 8]!) /
      determinant;
    if (v < 0 || u + v > 1) continue;
    if (!(terms[at + 9]! / determinant > 0)) continue;

    out.triangles[out.count] = sectorTriangle(sector, slot);
    out.count += 1;
    if (slot === 0) {
      // The disc is drawn in one colour, its vertices', with blending off.
      out.red += terms[at + 10]!;
      out.green += terms[at + 11]!;
      out.blue += terms[at + 12]!;
      continue;
    }
    const w = 1 - u - v;
    const alpha =
      w * terms[at + 13]! + u * terms[at + 17]! + v * terms[at + 21]!;
    out.red +=
      (w * terms[at + 10]! + u * terms[at + 14]! + v * terms[at + 18]!) * alpha;
    out.green +=
      (w * terms[at + 11]! + u * terms[at + 15]! + v * terms[at + 19]!) * alpha;
    out.blue +=
      (w * terms[at + 12]! + u * terms[at + 16]! + v * terms[at + 20]!) * alpha;
  }
}

/**
 * Cast one ray from the eye at a frame's triangles, `terms` filled by
 * `coronaTriangleTerms`. Colour and alpha are interpolated apart and multiplied
 * at the hit, as the corona's shader does. A ray exactly along a vertex column
 * tries the sector below when its own gives nothing, so rounding cannot lose it
 * and the shared edge is not counted twice.
 */
export function traceCoronaRay(
  terms: Float64Array,
  ray: BillboardRay,
  out: CoronaRayHits,
): void {
  out.red = 0;
  out.green = 0;
  out.blue = 0;
  out.count = 0;
  traceSector(terms, ray, ray.sector, out);
  if (out.count === 0 && ray.sectorBelow >= 0) {
    traceSector(terms, ray, ray.sectorBelow, out);
  }
}

/** The game clock of one simulated session. */
export interface ReplayClock {
  seconds: number;
}

/**
 * Advance a shimmer, and its session's clock, by `seconds` of game time in
 * equal ticks of at most `REPLAY_TICK_SECONDS`. One step over a longer gap
 * would move the stage by the shimmer's longest tick only.
 */
export function advanceShimmer(
  shimmer: CoronaShimmer,
  clock: ReplayClock,
  seconds: number,
  rule: SunCloseRule,
): void {
  // A shimmer's first step only takes the clock's reading; at any later call
  // this one moves nothing.
  shimmer.step(clock.seconds);
  const start = clock.seconds;
  const ticks = Math.ceil(seconds / rule.REPLAY_TICK_SECONDS);
  for (let tick = 1; tick <= ticks; tick += 1) {
    clock.seconds = start + (seconds * tick) / ticks;
    shimmer.step(clock.seconds);
  }
}

/**
 * `m1 * colour * highlightsFixLMT`, the two matrices `ooliteAcesFilm` applies
 * before its curve, as one: row `j` of the product times the colour.
 */
const ACES_INPUT = Float64Array.from({ length: 9 }, (_, at) => {
  const row = Math.floor(at / 3);
  const column = at % 3;
  return [0, 1, 2].reduce(
    (sum, i) =>
      sum +
      OOLITE_HIGHLIGHTS_FIX_LMT[row * 3 + i]! * OOLITE_ACES_M1[i + column * 3]!,
    0,
  );
});

function acesCurve(x: number): number {
  return (
    (x * (x + 0.0245786) - 0.000090537) /
    (x * (0.983729 * x + 0.432951) + 0.238081)
  );
}

function clampedTo1(x: number): number {
  return x > 0 ? (x < 1 ? x : 1) : 0;
}

/** Per channel, the smallest values of a cell so far, ascending. */
const smallest = [0, 1, 2].map(() => new Float64Array(64)) as [
  Float64Array,
  Float64Array,
  Float64Array,
];

/** Put `value` into the ascending list of the `size` smallest of `capacity`. */
function keepSmallest(
  list: Float64Array,
  size: number,
  capacity: number,
  value: number,
): void {
  let at = size;
  if (size === capacity) {
    if (value >= list[size - 1]!) return;
    at = size - 1;
  }
  while (at > 0 && list[at - 1]! > value) {
    list[at] = list[at - 1]!;
    at -= 1;
  }
  list[at] = value;
}

/** Whether every ray of a cell shows the colour of the first, as on the disc and beyond the corona. */
function isOneColour(rays: Float64Array): boolean {
  for (let i = 3; i < rays.length; i += 1) {
    if (rays[i] !== rays[i - 3]) return false;
  }
  return true;
}

function dithered(mapped: number): number {
  return Math.min(255, 255 * ooliteEncode(mapped) + DITHER_MEAN_LEVELS);
}

/**
 * E8's value of one cell in one frame: per channel the median, over the cell's
 * rays, of the level each ray shows. `rays` holds the traced red, green and
 * blue of each ray in turn. A ray shows the tone map of `hdrB` + (1 -
 * `glareAlpha`) x `k` x its colour, plus the dither's mean, at most 255.
 *
 * The tone map mixes the channels, so the median is taken after it and never on
 * the traced colours. The display encoding and the cap after it keep a
 * channel's order, so only the middle two values are encoded. Allocates
 * nothing.
 */
export function cellMedianLevels(
  rays: Float64Array,
  hdrB: Rgb,
  glareAlpha: number,
  k: number,
  out: Float64Array,
): void {
  // The median of equal levels is any one of them.
  const count = isOneColour(rays) ? Math.min(1, rays.length) : rays.length / 3;
  const upper = count >> 1;
  const lower = (count - 1) >> 1;
  const capacity = upper + 1;
  if (count === 0 || capacity > smallest[0].length) {
    throw new Error(`a cell holds 1 to 126 rays, not ${String(count)}`);
  }
  const scale = (1 - glareAlpha) * k;
  const [reds, greens, blues] = smallest;
  for (let i = 0; i < count; i += 1) {
    const r = hdrB[0] + scale * rays[i * 3]!;
    const g = hdrB[1] + scale * rays[i * 3 + 1]!;
    const b = hdrB[2] + scale * rays[i * 3 + 2]!;
    const x = acesCurve(
      ACES_INPUT[0]! * r + ACES_INPUT[1]! * g + ACES_INPUT[2]! * b,
    );
    const y = acesCurve(
      ACES_INPUT[3]! * r + ACES_INPUT[4]! * g + ACES_INPUT[5]! * b,
    );
    const z = acesCurve(
      ACES_INPUT[6]! * r + ACES_INPUT[7]! * g + ACES_INPUT[8]! * b,
    );
    const size = Math.min(i, capacity);
    keepSmallest(
      reds,
      size,
      capacity,
      clampedTo1(
        OOLITE_ACES_M2[0] * x + OOLITE_ACES_M2[3] * y + OOLITE_ACES_M2[6] * z,
      ),
    );
    keepSmallest(
      greens,
      size,
      capacity,
      clampedTo1(
        OOLITE_ACES_M2[1] * x + OOLITE_ACES_M2[4] * y + OOLITE_ACES_M2[7] * z,
      ),
    );
    keepSmallest(
      blues,
      size,
      capacity,
      clampedTo1(
        OOLITE_ACES_M2[2] * x + OOLITE_ACES_M2[5] * y + OOLITE_ACES_M2[8] * z,
      ),
    );
  }
  for (const c of [0, 1, 2] as const) {
    const high = dithered(smallest[c][upper]!);
    out[c] =
      lower === upper ? high : (dithered(smallest[c][lower]!) + high) / 2;
  }
}

/** What the replay needs of a captured band pose. */
export interface ReplayPose {
  /** The pose as the probe logged it, in Oolite's world axes. */
  readonly captured: CapturedPose;
  /** The counted cells. */
  readonly cells: readonly CellEntry[];
  /** R in metres. */
  readonly sunRadius: number;
  /** B, the measured background per channel. */
  readonly background: Rgb;
  readonly sessions: readonly {
    /** The game time of each counted shot, the first at 0. */
    readonly frameGameSeconds: readonly number[];
  }[];
}

/** The cells of one kept bin and the rays of each. */
export interface ReplayBin {
  readonly bin: number;
  readonly cells: readonly (readonly BillboardRay[])[];
}

/** A pose's E8 rays in its billboard frame. */
export interface ReplayRays {
  /** The eye's distance from the sun's centre in metres. */
  readonly cameraDistance: number;
  /** The bins E8 keeps, ascending. */
  readonly bins: readonly ReplayBin[];
  /** The bins E8 drops: those with a counted cell no ray reaches. */
  readonly droppedBins: readonly number[];
  /** The counted cells no ray reaches. */
  readonly emptyCells: number;
}

/** Oolite's world axes to Wegolite's: z negated. */
function toWegolite([x, y, z]: OoliteVec3) {
  return { x, y, z: -z };
}

/**
 * The rays `e8CellRays` gives the pose's counted cells, turned once into the
 * frame of the arrays: the pose does not move while it is held. The rays are
 * asked for in the axes the pose was logged in, because its azimuths would
 * mirror in others, and only then converted.
 */
export function replayRays(pose: ReplayPose, rule: SunCloseRule): ReplayRays {
  const { captured, cells } = pose;
  const eye = toWegolite(captured.eye);
  const sun = toWegolite(captured.sun);
  const sunFromEye = { x: sun.x - eye.x, y: sun.y - eye.y, z: sun.z - eye.z };
  const axes = {
    v1: { x: 0, y: 0, z: 0 },
    v2: { x: 0, y: 0, z: 0 },
    v0: { x: 0, y: 0, z: 0 },
  };
  billboardBasis(sunFromEye, axes);
  const along = (axis: typeof axes.v0, direction: OoliteVec3): number => {
    const { x, y, z } = toWegolite(direction);
    return axis.x * x + axis.y * y + axis.z * z;
  };

  const droppedBins = e8DroppedBins(captured, cells, rule);
  const bins = new Map<number, BillboardRay[][]>();
  let emptyCells = 0;
  for (const [bin, sector] of cells) {
    const rays = e8CellRays(captured, bin, sector, rule).map(({ direction }) =>
      billboardRay(
        along(axes.v1, direction),
        along(axes.v2, direction),
        along(axes.v0, direction),
      ),
    );
    if (rays.length === 0) emptyCells += 1;
    if (droppedBins.includes(bin)) continue;
    const kept = bins.get(bin);
    if (kept === undefined) bins.set(bin, [rays]);
    else kept.push(rays);
  }
  return {
    cameraDistance: Math.hypot(sunFromEye.x, sunFromEye.y, sunFromEye.z),
    bins: [...bins]
      .map(([bin, kept]) => ({ bin, cells: kept }))
      .sort((a, b) => a.bin - b.bin),
    droppedBins,
    emptyCells,
  };
}

/** What a simulated session draws from its member's generator before its refreshes. */
export interface SessionDraws {
  /** The session's hue offset of the outer corona, as Oolite's launch redraws it. */
  readonly hueOffsetDegrees: number;
  /** U in [0, 1), which sets how long the session warms up. */
  readonly u: number;
}

/** One simulated session of an ensemble member (rule T2). */
export interface ReplaySession {
  readonly draws: SessionDraws;
  /** The corona as it stands at the last `advanceTo`. */
  readonly input: CoronaInput;
  /** Go on to a shot's game time; the session starts at 0, its warm-up behind it. */
  advanceTo(gameSeconds: number): void;
}

/** A session's shimmer and how long rule T2 warms it up, for the session's U. */
function sessionShimmer(
  variant: CoronaShimmerVariant,
  system: System,
  refreshRandom: Ranrot,
  warmup: { readonly u: number; readonly rule: SunCloseRule },
): { readonly shimmer: CoronaShimmer; readonly warmupSeconds: number } {
  const makings = {
    random: createRanrot(coronaRanrotSeed(system.random_seed)),
    coronaShimmer: system.corona_shimmer,
    coronaHues: system.corona_hues,
  };
  const { u, rule } = warmup;
  if (variant === "candidate") {
    // Its stage never wraps: U spreads its slowest wave over every phase.
    const shimmer = createCandidateShimmer(makings);
    return { shimmer, warmupSeconds: u * shimmer.slowestPeriodSeconds };
  }
  const shimmer = createCoronaShimmer({ ...makings, refreshRandom });
  return { shimmer, warmupSeconds: (rule.WARMUP_WRAPS + u) / shimmer.speed };
}

/**
 * Start a session as rule T2 orders it: the member's generator gives the hue
 * offset (2 draws), then U, then the shimmer's refreshed values; the candidate
 * shimmer has none. The shimmer is the system's own, with its own speed and
 * first values; the session's hue offset takes the place of the one it drew, as
 * Oolite's launch redraw does.
 */
export function startReplaySession(
  system: System,
  sunRadius: number,
  random: Ranrot,
  rule: SunCloseRule,
  variant: CoronaShimmerVariant = "oolite",
): ReplaySession {
  const hueOffsetDegrees =
    360 *
    3 *
    CORONA_HUE_OFFSET_FACTOR *
    Math.abs(random.randf() - random.randf());
  const u = random.randf();
  const { shimmer, warmupSeconds } = sessionShimmer(variant, system, random, {
    u,
    rule,
  });
  const clock: ReplayClock = { seconds: 0 };
  advanceShimmer(shimmer, clock, warmupSeconds, rule);
  let shown = 0;
  return {
    draws: { hueOffsetDegrees, u },
    input: {
      sunRadius,
      coronaFlare: system.corona_flare,
      discColour: sunDiscColour(system.sun_color),
      outerCoronaColour: sunOuterCoronaColour(
        system.sun_color,
        hueOffsetDegrees,
      ),
      blending: shimmer.blending,
      rvalue: shimmer.rvalue,
      get stage(): number {
        return shimmer.stage;
      },
    },
    advanceTo(gameSeconds: number): void {
      advanceShimmer(shimmer, clock, gameSeconds - shown, rule);
      shown = gameSeconds;
    },
  };
}

/** A band pose as Wegolite shows it, at one scale or at the scale fit's nodes. */
export interface BandPrediction {
  /** The theta bins predicted, ascending: every counted bin that E8 keeps. */
  readonly bins: readonly number[];
  /** The bins E8 drops. */
  readonly droppedBins: readonly number[];
  /** The counted cells that keep no ray. */
  readonly emptyCells: number;
  /** The scales `means` holds: `K_NODES`, or the one scale asked for. */
  readonly scales: readonly number[];
  /** M_W: per bin, then scale, then channel, the mean over members, sessions and frames. */
  readonly means: Float64Array;
  /** s_W: per bin and channel the members' standard deviation; empty for the nodes. */
  readonly memberSd: Float64Array;
  /** sd_W: per bin and channel the spread within a session, pooled (T7); empty for the nodes. */
  readonly withinSd: Float64Array;
  /** Per member, then session: what it drew. */
  readonly memberDraws: readonly (readonly SessionDraws[])[];
  /** The bytes of the arrays this prediction keeps, and of its largest store of frame values. */
  readonly storeBytes: { readonly kept: number; readonly frames: number };
}

/**
 * Wegolite's prediction of a band pose (rules E8, T2 and T7), every counted
 * bin of it, those beyond the corona included; which bins a test reads is its
 * caller's choice.
 *
 * Without `k` this is E8's first pass: every cell exactly at each of `K_NODES`,
 * of which only each bin's mean is kept. With `k` it is the second pass, the
 * same members, draws and frames again at that scale, with the spreads the
 * bounds and T7 need. The members' generators are seeded by
 * `ensembleMemberSeed`, so a call gives the same numbers every time. `variant`
 * is the shimmer the sessions run.
 */
export function predictBandProfile(
  pose: ReplayPose,
  system: System,
  rule: SunCloseRule,
  k?: number,
  variant: CoronaShimmerVariant = "oolite",
): BandPrediction {
  const { cameraDistance, bins, droppedBins, emptyCells } = replayRays(
    pose,
    rule,
  );
  const scales = k === undefined ? rule.K_NODES : [k];
  const hdrB = backgroundHdr(pose.background, rule);
  const glareAlpha = starGlareAlpha({
    cameraDistance,
    sunRadius: pose.sunRadius,
    coronaFlare: system.corona_flare,
  });

  const rays = bins.flatMap((bin) => bin.cells.flat());
  const traced = new Float64Array(rays.length * 3);
  let next = 0;
  const cells = bins.map((bin) =>
    bin.cells.map((cell) => {
      const from = next;
      next += cell.length * 3;
      return traced.subarray(from, next);
    }),
  );
  const arrays = createCoronaArrays();
  const terms = createCoronaTriangleTerms();
  const hits = createCoronaRayHits();
  const levels = new Float64Array(3);

  /** E3's bin values of the frame the session stands at, per bin, scale and channel. */
  const frameLevels = (input: CoronaInput, out: Float64Array): void => {
    writeCoronaArrays(input, cameraDistance, arrays);
    coronaTriangleTerms(arrays, cameraDistance, terms);
    let at = 0;
    for (const ray of rays) {
      traceCoronaRay(terms, ray, hits);
      traced[at] = hits.red;
      traced[at + 1] = hits.green;
      traced[at + 2] = hits.blue;
      at += 3;
    }
    at = 0;
    for (const binCells of cells) {
      for (const scale of scales) {
        let red = 0;
        let green = 0;
        let blue = 0;
        for (const cell of binCells) {
          cellMedianLevels(cell, hdrB, glareAlpha, scale, levels);
          red += levels[0]!;
          green += levels[1]!;
          blue += levels[2]!;
        }
        out[at] = red / binCells.length;
        out[at + 1] = green / binCells.length;
        out[at + 2] = blue / binCells.length;
        at += 3;
      }
    }
  };

  const means = new Float64Array(bins.length * scales.length * 3);
  const frame = new Float64Array(means.length);
  const memberDraws: SessionDraws[][] = [];
  const spreads = k === undefined ? null : new MemberSpreads(bins, rule);
  let frames = 0;
  let frameBytes = 0;
  for (let member = 1; member <= rule.MIN_SEEDS; member += 1) {
    const random = createRanrot(ensembleMemberSeed(member));
    const memberFrames: FrameProfile[][] = [];
    memberDraws.push(
      pose.sessions.map(({ frameGameSeconds }) => {
        const session = startReplaySession(
          system,
          pose.sunRadius,
          random,
          rule,
          variant,
        );
        const shots: FrameProfile[] = [];
        for (const gameSeconds of frameGameSeconds) {
          session.advanceTo(gameSeconds);
          frameLevels(session.input, frame);
          frames += 1;
          for (let i = 0; i < means.length; i += 1) means[i]! += frame[i]!;
          if (spreads !== null) shots.push(frameProfileOf(frame));
        }
        memberFrames.push(shots);
        return session.draws;
      }),
    );
    if (spreads !== null) {
      spreads.add(memberFrames);
      const shots = memberFrames.reduce((sum, list) => sum + list.length, 0);
      frameBytes = Math.max(frameBytes, shots * frame.byteLength);
    }
  }
  for (let i = 0; i < means.length; i += 1) means[i]! /= frames;

  const { memberSd, withinSd } = spreads?.result() ?? {
    memberSd: new Float64Array(0),
    withinSd: new Float64Array(0),
  };
  return {
    bins: bins.map((bin) => bin.bin),
    droppedBins,
    emptyCells,
    scales,
    means,
    memberSd,
    withinSd,
    memberDraws,
    storeBytes: {
      kept: means.byteLength + memberSd.byteLength + withinSd.byteLength,
      frames: frameBytes,
    },
  };
}

/** One frame's bin values as the reader of Oolite's shots gives them (E3). */
function frameProfileOf(frame: Float64Array): FrameProfile {
  return {
    cellLevels: [],
    binLevels: Array.from({ length: frame.length / 3 }, (_, bin): Rgb => [
      frame[bin * 3]!,
      frame[bin * 3 + 1]!,
      frame[bin * 3 + 2]!,
    ]),
  };
}

/** s_W and sd_W, gathered member by member through E4 (`poseProfile`). */
class MemberSpreads {
  private readonly cells: PoseCells;
  private readonly rule: SunCloseRule;
  /** Per member, then bin and channel: the member's mean. */
  private readonly memberMeans: Float64Array[] = [];
  /** Per bin and channel: the sum of (n_s - 1) sd_s^2 over every session. */
  private readonly squares: Float64Array;
  private freedom = 0;

  constructor(bins: readonly ReplayBin[], rule: SunCloseRule) {
    // E4 reads the bins only; the cells' own statistics are not needed.
    this.cells = {
      cells: [],
      bins: bins.map(({ bin, cells }) => ({
        bin,
        cells: cells.map((_, index) => index),
      })),
      pixelStart: new Uint32Array(0),
      pixels: new Uint32Array(0),
    };
    this.rule = rule;
    this.squares = new Float64Array(bins.length * 3);
  }

  add(sessions: readonly (readonly FrameProfile[])[]): void {
    const profile = poseProfile({
      cells: this.cells,
      sessions,
      rule: this.rule,
    });
    const freedom = sessions.reduce((sum, shots) => sum + shots.length - 1, 0);
    const means = new Float64Array(this.squares.length);
    profile.bins.forEach(({ statistics }, bin) => {
      statistics.forEach(({ mean, sd }, channel) => {
        means[bin * 3 + channel] = mean;
        this.squares[bin * 3 + channel]! += freedom * sd * sd;
      });
    });
    this.memberMeans.push(means);
    this.freedom += freedom;
  }

  result(): {
    readonly memberSd: Float64Array;
    readonly withinSd: Float64Array;
  } {
    const members = this.memberMeans.length;
    return {
      memberSd: this.squares.map((_, i) => {
        const values = this.memberMeans.map((means) => means[i]!);
        const mean = values.reduce((sum, value) => sum + value, 0) / members;
        const spread = values.reduce(
          (sum, value) => sum + (value - mean) ** 2,
          0,
        );
        return Math.sqrt(spread / (members - 1));
      }),
      withinSd: this.squares.map((sum) => Math.sqrt(sum / this.freedom)),
    };
  }
}
