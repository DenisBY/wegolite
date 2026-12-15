// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's sun disc and corona rings as plain arrays (Phase 28, WORLD-29).
 *
 * `writeCoronaArrays` is `calculateGLArrays` (`OOSunEntity.m:438-547`): a
 * centre and five rings of 360 vertices on a billboard that faces the eye,
 * every ring vertex of radius `r` pulled toward the eye by `r^2 / d`, with
 * Oolite's noise on the radii and colours. The disc is a flat fan out to
 * ring 0, drawn opaque; the four bands between the rings are drawn additively.
 *
 * Pure TypeScript with no renderer import, so that Node tests and the replays
 * of the Oolite captures run the code that draws. The noise is an input: this
 * module draws no random number.
 *
 * The local frame of the arrays is Oolite's billboard frame: the sun's centre
 * at the origin, the eye at (0, 0, -d), x and y across the line of sight.
 */

import type { Vec3 } from "../../sim/math.js";
import type { Rgb } from "../lighting.js";

/**
 * `_sunCoronaAlphaFactor` (`OOSunEntity.m:134`, the `scaf` default): every
 * ring alpha of the corona is multiplied by it.
 */
export const SUN_CORONA_ALPHA_FACTOR = 0.005;

/**
 * Oolite's corona activity table (`OOSunEntity.m:442-443`): ring `j` (1 to 3)
 * multiplies its colour by `activity[j - 1] + rv x activity[j + 3]`, where
 * `rv` is a noise value of mean `corona_blending / 2` (`:531-536`).
 */
export const CORONA_ACTIVITY = [
  0.84, 0.74, 0.64, 0.54, 0.3, 0.4, 0.7, 0.8,
] as const;

/** Oolite's ring alphas before `_sunCoronaAlphaFactor` (`OOSunEntity.m:501-529`). */
export const CORONA_RING_ALPHAS = [1, 0.95, 0.6, 0.1, 0] as const;

/**
 * The smallest `corona_flare` Oolite draws: `setRadius:andCorona:` raises a
 * smaller one to 0.01 (`OOSunEntity.m:672-674`).
 */
export const CORONA_FLARE_MIN = 0.01;

/** Vertices per ring, one per degree (`OOSunEntity.m:476-488`). */
export const CORONA_SEGMENTS = 360;

/** Rings 0 (the disc's edge) to 4 (the corona's outer edge) (`OOSunEntity.m:459`). */
export const CORONA_RINGS = 5;

/** `SUN_CORONA_SAMPLES` (`OOSunEntity.h`): the length of Oolite's noise array. */
export const CORONA_SAMPLES = 729;

/**
 * The centre, the disc fan's own copy of ring 0, and the five rings. Oolite's
 * fan and first band share ring 0 (`OOSunEntity.m:160-176`); here the two draw
 * groups share no vertex.
 */
export const CORONA_VERTEX_COUNT = 2161;

/** The disc fan's indices, `3 x 360` (`OOSunEntity.m:409`). */
export const CORONA_FAN_INDEX_COUNT = 1080;

/** The four bands' indices, `24 x 360` (`OOSunEntity.m:433`). */
export const CORONA_BAND_INDEX_COUNT = 8640;

/**
 * Each ring's offset as a fraction of the corona width, added to the inner
 * radius R: ring `j` has the radius `R + offset x width`, not `offset x R`
 * (`OOSunEntity.m:459-475`).
 */
export const CORONA_RING_OFFSETS = [0, 1 / 15, 1 / 3, 1 / 1.5, 1] as const;

/**
 * The smallest eye distance, in metres, that the pull `r^2 / d` divides by.
 * Oolite divides by the distance as it is (`OOSunEntity.m:481`); an eye at the
 * sun's centre would turn the vertices infinite. This floor is the only special
 * case for an eye inside the sun.
 */
export const CORONA_MIN_CAMERA_DISTANCE = 1;

/** The first vertex of band ring 0; the rings follow each other. */
const FIRST_BAND_VERTEX = 1 + CORONA_SEGMENTS;

const BLACK: Rgb = [0, 0, 0];

/**
 * sin and cos of each vertex's angle. Oolite adds one degree per vertex in
 * single precision (`OOSunEntity.m:482-484`); the drift of that sum, about
 * 1e-5 radians over the ring, is not reproduced.
 */
const SIN = Float64Array.from({ length: CORONA_SEGMENTS }, (_, i) =>
  Math.sin((i * Math.PI) / 180),
);
const COS = Float64Array.from({ length: CORONA_SEGMENTS }, (_, i) =>
  Math.cos((i * Math.PI) / 180),
);

/** What `calculateGLArrays` reads, apart from the eye's distance. */
export interface CoronaInput {
  /** R, the sun's radius in metres. */
  readonly sunRadius: number;
  /** `corona_flare`; `coronaWidth` applies Oolite's lower bound. */
  readonly coronaFlare: number;
  /** Oolite's `discColor`, an HDR colour (`sunDiscColour`). */
  readonly discColour: Rgb;
  /** Oolite's `outerCoronaColor`, an HDR colour (`sunOuterCoronaColour`). */
  readonly outerCoronaColour: Rgb;
  /** `corona_blending`: `corona_hues` clamped to [0, 1] (`OOSunEntity.m:140`). */
  readonly blending: number;
  /** The `CORONA_SAMPLES` noise values in [0, 1) (`OOSunEntity.m:154-155`). */
  readonly rvalue: Float32Array;
  /** `corona_stage` in [0, 1], the blend from the first noise set to the second. */
  readonly stage: number;
}

/**
 * The vertex data: vertex 0 is the centre, 1 to 360 the fan's copy of ring 0,
 * then rings 0 to 4 of 360 vertices each. Colour and alpha stay apart because
 * Oolite interpolates them separately and multiplies them when it blends.
 */
export interface CoronaArrays {
  /** x, y, z in metres, `CORONA_VERTEX_COUNT x 3`. */
  readonly position: Float32Array<ArrayBuffer>;
  /** HDR red, green, blue, `CORONA_VERTEX_COUNT x 3`. */
  readonly colour: Float32Array<ArrayBuffer>;
  /** `CORONA_VERTEX_COUNT` alphas, `SUN_CORONA_ALPHA_FACTOR` included. */
  readonly alpha: Float32Array<ArrayBuffer>;
}

/**
 * The corona width `w` in sun radii, `8 x corona_flare` (`cor16k`,
 * `OOSunEntity.m:675`), with Oolite's lower bound on the flare; a non-finite
 * flare takes that bound.
 */
export function coronaWidth(coronaFlare: number): number {
  const flare = Number.isFinite(coronaFlare)
    ? Math.max(coronaFlare, CORONA_FLARE_MIN)
    : CORONA_FLARE_MIN;
  return 8 * flare;
}

function clampedGreen(r: number, g: number, b: number): number {
  return g > b && g > r ? Math.max(r, b) : g;
}

/**
 * Oolite's green clamp of rings 1 to 4 (`OOSunEntity.m:537-539`): a colour
 * whose green is above both red and blue takes the larger of the two as its
 * green. sun.ts's `coronaProfile` applies it to the mean ring colour, not per
 * vertex; `writeCoronaArrays` applies the same rule per vertex, as Oolite does.
 */
export function greenClamp(colour: Rgb): Rgb {
  const [r, g, b] = colour;
  return [r, clampedGreen(r, g, b), b];
}

/** Zeroed buffers for `writeCoronaArrays`, allocated once per sun. */
export function createCoronaArrays(): CoronaArrays {
  return {
    position: new Float32Array(CORONA_VERTEX_COUNT * 3),
    colour: new Float32Array(CORONA_VERTEX_COUNT * 3),
    alpha: new Float32Array(CORONA_VERTEX_COUNT),
  };
}

function sample(rvalue: Float32Array, index: number): number {
  return rvalue[index] ?? 0;
}

function writePosition(
  out: CoronaArrays,
  vertex: number,
  x: number,
  y: number,
  z: number,
): void {
  out.position[vertex * 3] = x;
  out.position[vertex * 3 + 1] = y;
  out.position[vertex * 3 + 2] = z;
}

function writeColour(
  out: CoronaArrays,
  vertex: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
): void {
  out.colour[vertex * 3] = r;
  out.colour[vertex * 3 + 1] = g;
  out.colour[vertex * 3 + 2] = b;
  out.alpha[vertex] = alpha;
}

/**
 * Write every vertex as `calculateGLArrays` does (`OOSunEntity.m:438-547`) for
 * an eye `cameraDistance` metres from the sun's centre (Oolite's
 * `cam_zero_distance`, so the camera's distance, never the ship's). Writes in
 * place and allocates nothing.
 *
 * The noise is read at `i`, `i + 1`, `i + 2` and `i + 360`, `i + 361`,
 * `i + 362` with no modulo, as Oolite reads it. Vertices 358 and 359 therefore
 * take values of the second set, and of the nine values past it, where the ring
 * closes: Oolite's seam, kept.
 *
 * The centre and the fan's copy of ring 0 hold what Oolite's centre and ring 0
 * hold (`:495-499`, `:525-529`); the opaque disc material reads neither.
 */
export function writeCoronaArrays(
  input: CoronaInput,
  cameraDistance: number,
  out: CoronaArrays,
): void {
  const { sunRadius, discColour, rvalue, stage, blending } = input;
  const width = coronaWidth(input.coronaFlare) * sunRadius;
  const d = Math.max(cameraDistance, CORONA_MIN_CAMERA_DISTANCE);
  const pt0 = (1 - stage) * blending;
  const pt1 = stage * blending;

  const discAlpha = CORONA_RING_ALPHAS[0] * SUN_CORONA_ALPHA_FACTOR;
  writePosition(out, 0, 0, 0, 0);
  writeColour(out, 0, discColour[0], discColour[1], discColour[2], discAlpha);

  for (let j = 0; j < CORONA_RINGS; j += 1) {
    const r = sunRadius + width * (CORONA_RING_OFFSETS[j] ?? 0);
    const alpha = (CORONA_RING_ALPHAS[j] ?? 0) * SUN_CORONA_ALPHA_FACTOR;
    const base = j <= 1 ? discColour : j <= 3 ? input.outerCoronaColour : BLACK;
    const steady = CORONA_ACTIVITY[j - 1] ?? 0;
    const varying = CORONA_ACTIVITY[j + 3] ?? 0;
    const first = FIRST_BAND_VERTEX + j * CORONA_SEGMENTS;

    for (let i = 0; i < CORONA_SEGMENTS; i += 1) {
      const rv0 = pt0 * sample(rvalue, i) + pt1 * sample(rvalue, i + 360);
      const rv1 = pt0 * sample(rvalue, i + 1) + pt1 * sample(rvalue, i + 361);
      const rv2 = pt0 * sample(rvalue, i + 2) + pt1 * sample(rvalue, i + 362);

      const rm = j >= 1 && j < 4 ? 1 + ((0.04 / j) * (rv0 + rv1 + rv2)) / 3 : 1;
      const lateral = r * rm;
      const x = (SIN[i] ?? 0) * lateral;
      const y = (COS[i] ?? 0) * lateral;
      const z = -(lateral * lateral) / d;
      writePosition(out, first + i, x, y, z);

      if (j === 0) {
        writeColour(out, first + i, base[0], base[1], base[2], alpha);
        writePosition(out, 1 + i, x, y, z);
        writeColour(out, 1 + i, base[0], base[1], base[2], alpha);
        continue;
      }
      const red = base[0] * (steady + rv0 * varying);
      const green = base[1] * (steady + rv1 * varying);
      const blue = base[2] * (steady + rv2 * varying);
      writeColour(
        out,
        first + i,
        red,
        clampedGreen(red, green, blue),
        blue,
        alpha,
      );
    }
  }
}

/** A vector written in place; a renderer's own vector type fits as well. */
export interface MutableVec3 {
  x: number;
  y: number;
  z: number;
}

/** The billboard's axes: local x to `v1`, y to `v2`, z to `v0`. */
export interface BillboardBasis {
  readonly v1: MutableVec3;
  readonly v2: MutableVec3;
  readonly v0: MutableVec3;
}

export function coronaIndex(): Uint16Array<ArrayBuffer> {
  return new Uint16Array(0);
}

export function billboardBasis(_sunFromEye: Vec3, _out: BillboardBasis): void {
  // Not ported yet.
}

export function coronaBoundingRadius(
  _sunRadius: number,
  _coronaFlare: number,
  _cameraDistance: number,
): number {
  return 0;
}
