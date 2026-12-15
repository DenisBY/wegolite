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
 * of the Oolite captures run the code that draws. The noise is an input of
 * `writeCoronaArrays`; `createCoronaShimmer` makes it, and moves it in time,
 * from the generator it is given (D-01, D-02).
 *
 * The local frame of the arrays is Oolite's billboard frame: the sun's centre
 * at the origin, the eye at (0, 0, -d), x and y across the line of sight.
 */

import type { Ranrot } from "../../sim/economy/ranrot.js";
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

/**
 * The longest time, in seconds, that one step of the shimmer covers: Oolite's
 * `MINIMUM_GAME_TICK` (`GameController.h:36`, applied at
 * `GameController.m:340-346`).
 */
export const CORONA_MAX_TICK_SECONDS = 0.25;

/**
 * The factor of Oolite's `hue_drift` (`OOSunEntity.m:83`), a fraction of the
 * colour wheel: the outer corona's hue is offset by three times it times the
 * distance between two random numbers (`:114`), at most about 4.1 degrees.
 */
export const CORONA_HUE_OFFSET_FACTOR = 0.0038;

/** The values each wrap of the stage moves and redraws (`OOSunEntity.m:298-301`). */
const CORONA_NOISE_SET = 360;

/** The first vertex of band ring 0; the rings follow each other. */
const FIRST_BAND_VERTEX = 1 + CORONA_SEGMENTS;

const BLACK: Rgb = [0, 0, 0];

/**
 * sin and cos of each vertex's angle. Oolite adds one degree per vertex in
 * single precision (`OOSunEntity.m:482-484`); the drift of that sum, at most
 * 2.3e-5 radians over the ring, is not reproduced.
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
 * green. `writeCoronaArrays` applies the rule to each vertex's own colour, as
 * Oolite does; sun.ts's `coronaProfile` applies it to the mean ring colour.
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

/** Oolite's `OOClamp_0_1_f`; a non-finite value reads as 0. */
export function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * The seed of the generator that Oolite draws a system's sun with, from the
 * system's `random_seed` string ("a b c d e f", six bytes in decimal).
 *
 * `setUpSpace` calls `seed_for_planet_description` just before it builds the
 * sun (`Universe.m:1444, 1522`), which puts bytes c to f into one 32-bit
 * RANROT seed, c highest (`RanrotSeedFromRNGSeed`, `legacy_random.c:120-123,
 * 177-189`).
 *
 * @throws {Error} when the string is not exactly six bytes. Oolite logs the
 *   error and draws from a zero seed; compiled content never has one.
 */
export function coronaRanrotSeed(randomSeed: string): number {
  const bytes = randomSeed
    .trim()
    .split(/\s+/)
    .map((text) => (/^\d{1,3}$/.test(text) ? Number(text) : Number.NaN));
  const [, , c, d, e, f] = bytes;
  if (
    bytes.length !== 6 ||
    !bytes.every((byte) => byte <= 255) ||
    c === undefined ||
    d === undefined ||
    e === undefined ||
    f === undefined
  ) {
    throw new Error(
      `Wegolite: random_seed must be six bytes from 0 to 255, received "${randomSeed}".`,
    );
  }
  return ((c << 24) | (d << 16) | (e << 8) | f) >>> 0;
}

/** The noise the corona is drawn from, and its motion in time. */
export interface CoronaShimmer {
  /** The `CORONA_SAMPLES` noise values: two sets of 360 and nine values past them. */
  readonly rvalue: Float32Array;
  /** `corona_stage` in [0, 1], the blend from the first noise set to the second. */
  readonly stage: number;
  /** `corona_speed_factor`: how many noise sets pass in a second. */
  readonly speed: number;
  /** `corona_blending` in [0, 1], the strength of the noise. */
  readonly blending: number;
  /** Degrees added to the outer corona colour's hue, one value per sun. */
  readonly hueOffsetDegrees: number;
  /**
   * Move the noise to the clock's reading, in seconds. The first call only
   * takes the reading; a clock that stands still or runs back moves nothing.
   *
   * Returns true exactly when a value that `writeCoronaArrays` reads changed,
   * whichever value that is in a given shimmer, so that the caller rewrites the
   * arrays only then.
   */
  step(seconds: number): boolean;
}

/** What a sun's shimmer is made from. */
export interface CoronaShimmerOptions {
  /** The generator Oolite's sun draws from (`coronaRanrotSeed`). */
  readonly random: Ranrot;
  /**
   * The generator of the values drawn after each wrap; `random` itself when
   * omitted, as in the game. The replays of the captures give another one.
   */
  readonly refreshRandom?: Ranrot;
  /** The system's `corona_shimmer`. */
  readonly coronaShimmer: number;
  /** The system's `corona_hues`. */
  readonly coronaHues: number;
}

/** The first four numbers a sun's shimmer draws, as hue offset and speed. */
function drawHueOffsetAndSpeed(
  random: Ranrot,
  coronaShimmer: number,
): Pick<CoronaShimmer, "hueOffsetDegrees" | "speed"> {
  const hueDrift =
    CORONA_HUE_OFFSET_FACTOR * Math.abs(random.randf() - random.randf());
  const first = random.randf();
  const second = random.randf();
  return {
    hueOffsetDegrees: 360 * 3 * hueDrift,
    speed:
      coronaShimmer < 0
        ? 1 / (0.5 + 2 * (first + second))
        : clamp01(coronaShimmer) * 2 + first * second,
  };
}

/** The time one step covers: from 0, also before the first reading, to Oolite's longest tick. */
function tickSeconds(seconds: number, last: number | undefined): number {
  return Math.min(
    Math.max(seconds - (last ?? seconds), 0),
    CORONA_MAX_TICK_SECONDS,
  );
}

/**
 * Oolite's corona shimmer (`OOSunEntity.m:83, 140-155, 293-302`), drawn from
 * `random` in Oolite's order: two numbers for the hue offset, two for the
 * speed, then the `CORONA_SAMPLES` noise values.
 *
 * Here `step` returns true when the stage moved: the noise values change only
 * where the stage passes 1, which moves it too.
 *
 * Oolite draws the values after a wrap from the generator the whole game
 * shares, whose state depends on every other draw of the session. They come
 * from `refreshRandom` here: another sequence of the same distribution, which
 * repeats at every visit to a system.
 */
export function createCoronaShimmer(
  options: CoronaShimmerOptions,
): CoronaShimmer {
  const { random, refreshRandom = random } = options;
  const { hueOffsetDegrees, speed } = drawHueOffsetAndSpeed(
    random,
    options.coronaShimmer,
  );
  const rvalue = Float32Array.from({ length: CORONA_SAMPLES }, () =>
    random.randf(),
  );

  let stage = 0;
  let last: number | undefined;

  return {
    rvalue,
    get stage(): number {
      return stage;
    },
    speed,
    blending: clamp01(options.coronaHues),
    hueOffsetDegrees,
    step(seconds: number): boolean {
      const tick = tickSeconds(seconds, last);
      last = seconds;
      const before = stage;
      stage += speed * tick;
      while (stage > 1) {
        stage -= 1;
        for (let i = 0; i < CORONA_NOISE_SET; i += 1) {
          rvalue[i] = rvalue[CORONA_NOISE_SET + i] ?? 0;
          rvalue[CORONA_NOISE_SET + i] = refreshRandom.randf();
        }
      }
      return stage !== before;
    },
  };
}

/** Which shimmer a sun is built with (temporary, D-03, reduced by plan 28-07). */
export type CoronaShimmerVariant = "oolite" | "candidate";

/**
 * The bounds the candidate's waves are drawn from, each range uniform and both
 * ends included; `wavenumbers` and `terms` are whole numbers.
 *
 * `swing` is the sum of the waves' amplitudes. Below 0.5 it keeps every value
 * inside (0, 1), the range of Oolite's noise, about the same mean 0.5.
 *
 * Chosen by looking at Lave from 2 and Oresri from 2.1 sun radii (plan 28-06).
 * There the window shows about a fifth of the ring: waves longer than 51
 * degrees (wavenumbers below 7) and more than 6 of them left Lave's band almost
 * even, while these show one or two bright patches that pass in some seconds.
 */
const CANDIDATE_WAVES = {
  terms: [4, 6],
  wavenumbers: [7, 12],
  rates: [0.25, 1],
  weights: [0.5, 1],
  swing: 0.48,
} as const;

/** A shimmer whose noise is a sum of waves, and so never wraps. */
export interface CandidateShimmer extends CoronaShimmer {
  /**
   * The longest period of its waves, in seconds: the time after which a wave
   * of any rate has been through every phase.
   */
  readonly slowestPeriodSeconds: number;
}

/**
 * Wegolite's candidate shimmer (D-03, temporary until plan 28-07 keeps one
 * variant): a few smooth waves that drift around the ring, in place of Oolite's
 * random value per degree.
 *
 * The noise value at degree `i` and time `t` is
 *
 *     0.5 + sum over the waves of a cos(k i degrees + phase + w speed t)
 *
 * with `k` whole, so the field closes around the ring and the two values read
 * past 359 are the first two again. The waves are 30 to 51 degrees long:
 * neighbouring vertices, and the three neighbouring values a vertex reads for
 * red, green and blue, are nearly equal, so the structure is broad and keeps
 * the ring's colour. Waves of different lengths drift at different speeds, so
 * the pattern changes as it turns.
 *
 * What Oolite fixes stays: the ring radii, colours and alphas and the disc are
 * `writeCoronaArrays`', the hue offset and the speed are the same first four
 * draws, and each value's time mean is 0.5. Only the first noise set is used:
 * the stage stays 0, and `step` returns true whenever time passed, because the
 * values themselves move.
 */
export function createCandidateShimmer(
  options: Omit<CoronaShimmerOptions, "refreshRandom">,
): CandidateShimmer {
  const { random } = options;
  const { hueOffsetDegrees, speed } = drawHueOffsetAndSpeed(
    random,
    options.coronaShimmer,
  );
  const between = ([low, high]: readonly [number, number]): number =>
    low + (high - low) * random.randf();
  const whole = ([low, high]: readonly [number, number]): number =>
    Math.floor(between([low, high + 1]));
  const drawn = Array.from({ length: whole(CANDIDATE_WAVES.terms) }, () => ({
    wavenumber: whole(CANDIDATE_WAVES.wavenumbers),
    rate: speed * between(CANDIDATE_WAVES.rates),
    phase: between([0, 2 * Math.PI]),
    weight: between(CANDIDATE_WAVES.weights),
  }));
  const weights = drawn.reduce((sum, { weight }) => sum + weight, 0);
  const waves = drawn.map(({ weight, ...wave }) => ({
    ...wave,
    amplitude: (CANDIDATE_WAVES.swing * weight) / weights,
  }));

  const rvalue = new Float32Array(CORONA_SAMPLES).fill(0.5);
  let elapsed = 0;
  let last: number | undefined;

  const writeField = (): void => {
    rvalue.fill(0.5, 0, CORONA_NOISE_SET);
    for (const { wavenumber, rate, phase, amplitude } of waves) {
      const angle = phase + rate * elapsed;
      const cos = amplitude * Math.cos(angle);
      const sin = amplitude * Math.sin(angle);
      for (let i = 0; i < CORONA_NOISE_SET; i += 1) {
        const degree = (wavenumber * i) % CORONA_SEGMENTS;
        rvalue[i] =
          sample(rvalue, i) +
          (COS[degree] ?? 0) * cos -
          (SIN[degree] ?? 0) * sin;
      }
    }
    rvalue[CORONA_NOISE_SET] = sample(rvalue, 0);
    rvalue[CORONA_NOISE_SET + 1] = sample(rvalue, 1);
  };
  writeField();

  return {
    rvalue,
    stage: 0,
    speed,
    blending: clamp01(options.coronaHues),
    hueOffsetDegrees,
    slowestPeriodSeconds:
      (2 * Math.PI) / Math.min(...waves.map(({ rate }) => rate)),
    step(seconds: number): boolean {
      const tick = tickSeconds(seconds, last);
      last = seconds;
      if (!(tick > 0)) return false;
      elapsed += tick;
      writeField();
      return true;
    },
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

/**
 * Oolite's index list (`OOSunEntity.m:160-198`): first the disc, 360 triangles
 * around the centre (`CORONA_FAN_INDEX_COUNT`), then the four bands between
 * the rings, two triangles per degree and band in Oolite's order
 * (`CORONA_BAND_INDEX_COUNT`). The bands start 360 vertices later than
 * Oolite's, past the fan's own copy of ring 0.
 */
const CORONA_INDEX = ((): Uint16Array<ArrayBuffer> => {
  const index = new Uint16Array(
    CORONA_FAN_INDEX_COUNT + CORONA_BAND_INDEX_COUNT,
  );
  let k = 0;
  for (let i = 0; i < CORONA_SEGMENTS; i += 1) {
    const j = (i + 1) % CORONA_SEGMENTS;
    index.set([0, 1 + i, 1 + j], k);
    k += 3;
  }
  for (let i = 0; i < CORONA_SEGMENTS; i += 1) {
    const j = (i + 1) % CORONA_SEGMENTS;
    for (let band = 0; band < CORONA_RINGS - 1; band += 1) {
      const inner = FIRST_BAND_VERTEX + band * CORONA_SEGMENTS;
      const outer = inner + CORONA_SEGMENTS;
      index.set(
        [inner + i, inner + j, outer + i, inner + j, outer + i, outer + j],
        k,
      );
      k += 6;
    }
  }
  return index;
})();

/** Oolite's index list, built once and shared: callers only read it. */
export function coronaIndex(): Uint16Array<ArrayBuffer> {
  return CORONA_INDEX;
}

/**
 * The radius in metres, around the sun's centre, of the smallest sphere that
 * holds every vertex of `writeCoronaArrays` at that eye distance, up to
 * single-precision rounding: ring 4's, whose vertices lie `r4` across and
 * `r4^2 / d` toward the eye.
 *
 * Rings 1 to 3 stay inside ring 4 at their largest noise, `rm < 1 + 0.04 / j`
 * (`OOSunEntity.m:479`), because `coronaWidth` is at least 0.08: in sun radii
 * ring 1 reaches at most `(1 + w/15) x 1.04`, ring 2 `(1 + w/3) x 1.02` and
 * ring 3 `(1 + w/1.5) x 1.0134`, all below `1 + w` from `w` = 0.08 up. A
 * smaller lateral radius is also pulled less.
 */
export function coronaBoundingRadius(
  sunRadius: number,
  coronaFlare: number,
  cameraDistance: number,
): number {
  const r4 = sunRadius * (1 + coronaWidth(coronaFlare));
  return Math.hypot(
    r4,
    (r4 * r4) / Math.max(cameraDistance, CORONA_MIN_CAMERA_DISTANCE),
  );
}

/** A vector written in place; a renderer's own vector type fits as well. */
export interface MutableVec3 {
  x: number;
  y: number;
  z: number;
}

/** The billboard's axes: local x turns to `v1`, y to `v2` and z to `v0`. */
export interface BillboardBasis {
  readonly v1: MutableVec3;
  readonly v2: MutableVec3;
  readonly v0: MutableVec3;
}

/**
 * Write the unit vector of (x, y, z), or +Z for the zero vector
 * (`vector_normal_or_fallback`, `OOVector.h:247-253`). Dividing by the largest
 * component first keeps the tiniest and the largest inputs from losing
 * precision in the length.
 */
function writeUnit(out: MutableVec3, x: number, y: number, z: number): void {
  const largest = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
  if (!(largest > 0)) {
    out.x = 0;
    out.y = 0;
    out.z = 1;
    return;
  }
  const sx = x / largest;
  const sy = y / largest;
  const sz = z / largest;
  const length = Math.hypot(sx, sy, sz);
  out.x = sx / length;
  out.y = sy / length;
  out.z = sz / length;
}

/** Write the unit vector of `a x b` (`cross_product`, `OOVector.h:294-297`). */
function writeUnitCross(out: MutableVec3, a: Vec3, b: Vec3): void {
  writeUnit(
    out,
    a.y * b.z - a.z * b.y,
    a.z * b.x - a.x * b.z,
    a.x * b.y - a.y * b.x,
  );
}

const X_AXIS: Vec3 = { x: 1, y: 0, z: 0 };
const Z_AXIS: Vec3 = { x: 0, y: 0, z: 1 };

/**
 * The axes of the billboard that faces the eye, by the rule of
 * `OOMatrixForBillboard` (`OOMatrix.m:186-205`): `v0` runs from the eye to the
 * sun, `v1 = v0 x arbv` and `v2 = v0 x v1`, where the arbitrary axis `arbv` is
 * Z, or X when `v0` lies exactly on the Z axis. (v1, v2, v0) is orthonormal and
 * right-handed for every finite input, and local -z, where the rings are
 * pulled, points at the eye.
 *
 * The rule is applied to Wegolite's own axes, which are Oolite's with z
 * negated. The disc, the ring sizes, the colours and every mean are the same,
 * but the noise runs around the sun the other way: vertex `i` sits where
 * Oolite draws its angle `180 - i` degrees (`-i` when the sun lies on the Z
 * axis). The one feature with a place of its own is the seam, where vertices
 * 358 and 359 read across the two noise sets; off the Z axis it sits half a
 * turn from Oolite's.
 *
 * A faithful form with determinant +1 exists: `arbv` = -Z (X on the axis),
 * every vertex's x negated and the index winding reversed. It is not used,
 * because only the order of random noise would change and the winding would
 * reverse. The divergence is FIDELITY E-406.
 */
export function billboardBasis(sunFromEye: Vec3, out: BillboardBasis): void {
  const { v1, v2, v0 } = out;
  writeUnit(v0, sunFromEye.x, sunFromEye.y, sunFromEye.z);
  writeUnitCross(v1, v0, v0.x === 0 && v0.y === 0 ? X_AXIS : Z_AXIS);
  writeUnitCross(v2, v0, v1);
}
