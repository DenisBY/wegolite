// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's output chain as a pure model, checked against the Phase 22.3
 * capture (plan 22.3-05, WORLD-22 to WORLD-24).
 *
 * Oolite draws a lit ship surface in HDR (`oolite-default-shader.fragment`),
 * then maps the whole frame once in its final pass
 * (`oolite-final.fragment:187-212, 848`): `ACESFilm` with `highlightsFixLMT`,
 * then `pow(x, 1/2.2)`, then a dither of mean half a level. This module ports
 * that chain line by line for the calibration card of plan 22.3-01, so the
 * model can be shown to reproduce Oolite's measured bytes before any decision
 * is made on top of it.
 *
 * It imports nothing from Three and nothing from `exposure.ts`. Oolite's 3.75
 * and 2.484 are written here as literals from Oolite's shader; the decision
 * record this module produces must not move when a later plan changes a live
 * project constant.
 */

import { linearToSrgb, srgbByteToLinear } from "./color";
import type { Rgb } from "./lighting";

/** A 3-vector in any consistent frame. */
export type Vec3 = readonly [number, number, number];

/**
 * A GLSL `mat3` in its constructor order: nine numbers, column by column
 * (`mat3(c0.x, c0.y, c0.z, c1.x, ...)`).
 */
export type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/** `#define MULTIPLIER_LIGHTSRCRADIANCE 3.75` (`oolite-default-shader.fragment:33`). */
const LIGHT_SOURCE_RADIANCE = 3.75;

/** `#define MULITPLIER_PREEXPOSURE 2.484` (`oolite-default-shader.fragment:34`). */
const PRE_EXPOSURE = 2.484;

/** `#define OOSRGB_TO_LINEAR 2.2` (`oolite-default-shader.fragment:160`). */
const OOLITE_DECODE_EXPONENT = 2.2;

/** The ACES input matrix `m1` of `ACESFilm` (`oolite-final.fragment:192-196`). */
export const OOLITE_ACES_M1: Mat3 = [
  0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777,
];

/** The ACES output matrix `m2` of `ACESFilm` (`oolite-final.fragment:197-201`). */
export const OOLITE_ACES_M2: Mat3 = [
  1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605,
  1.07602,
];

/**
 * The `highlightsFixLMT` matrix of `ACESFilm` (`oolite-final.fragment:202-208`),
 * which keeps bright blues from shifting toward purple.
 */
export const OOLITE_HIGHLIGHTS_FIX_LMT: Mat3 = [
  0.9404372683, -0.0183068787, 0.0778696104, 0.0083786969, 0.8286599939,
  0.1629613092, 0.0005471261, -0.0008833746, 1.0003362486,
];

/**
 * The largest finite RGBA16F value, where the tone map clamps its input
 * (`min( color, vec3( 65504.0 ) )` in `tonemap.glsl.ts`).
 */
const HALF_FLOAT_MAX = 65504;

/** GLSL `mat3 * vec3`: the matrix times the column vector. */
function matTimesVec(m: Mat3, v: Rgb): Rgb {
  return [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
}

/** GLSL `vec3 * mat3`: the row vector times the matrix (component j is the dot with column j). */
function vecTimesMat(v: Rgb, m: Mat3): Rgb {
  return [
    v[0] * m[0] + v[1] * m[1] + v[2] * m[2],
    v[0] * m[3] + v[1] * m[4] + v[2] * m[5],
    v[0] * m[6] + v[1] * m[7] + v[2] * m[8],
  ];
}

function clamp01(x: number): number {
  if (!(x > 0)) return 0;
  return x >= 1 ? 1 : x;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Oolite's `ACESFilm` (`oolite-final.fragment:187-212`), line by line:
 *
 * ```glsl
 * vec3 v = m1 * color * highlightsFixLMT;
 * vec3 a = v * (v + 0.0245786) - 0.000090537;
 * vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
 * return clamp(m2 * (a / b), 0.0, 1.0);
 * ```
 *
 * GLSL evaluates `m1 * color * highlightsFixLMT` left to right: the column
 * vector `m1 * color`, then that vector times the matrix as a row vector.
 * There is no `/ 0.6` input scale (that is Three's operator, not Oolite's).
 *
 * One addition mirrors the shipped chunk (`tonemap.glsl.ts`, code review
 * WR-01): each input channel is first clamped at `HALF_FLOAT_MAX`, the
 * RGBA16F maximum. Every finite half-float value is unchanged; an overflowed
 * (infinite) channel maps like 65504 instead of turning into NaN in the
 * `highlightsFixLMT` product (FIDELITY E-226).
 */
export function ooliteAcesFilm(rgb: Rgb): Rgb {
  const v = vecTimesMat(
    matTimesVec(OOLITE_ACES_M1, [
      Math.min(rgb[0], HALF_FLOAT_MAX),
      Math.min(rgb[1], HALF_FLOAT_MAX),
      Math.min(rgb[2], HALF_FLOAT_MAX),
    ]),
    OOLITE_HIGHLIGHTS_FIX_LMT,
  );
  const fit = (x: number): number =>
    (x * (x + 0.0245786) - 0.000090537) /
    (x * (0.983729 * x + 0.432951) + 0.238081);
  const out = matTimesVec(OOLITE_ACES_M2, [fit(v[0]), fit(v[1]), fit(v[2])]);
  return [clamp01(out[0]), clamp01(out[1]), clamp01(out[2])];
}

/**
 * Oolite's display encode, `pow(result, vec3(1.0 / 2.2))`
 * (`oolite-final.fragment:848`), for one channel in [0, 1].
 */
export function ooliteEncode(x: number): number {
  return Math.pow(clamp01(x), 1 / OOLITE_DECODE_EXPONENT);
}

/**
 * Oolite's Oren-Nayar diffuse factor (`diffuseOrenNayar`,
 * `oolite-default-shader.fragment:170-181`), ported line by line with the
 * albedo factor 1 the call at `:479` passes:
 *
 * ```glsl
 * float roughness = 1.0 - gloss;
 * float sigma2 = roughness * roughness;
 * float A = 1.0 - 0.5 * (sigma2 / (((sigma2 + 0.33) + 0.000001)));
 * float B = 0.45 * sigma2 / ((sigma2 + 0.09) + 0.00001);
 * float ga = dot(eyeVector - normal * NdotV, lightVector - normal * NdotL);
 * return max(0.0, NdotL) * (A + B * max(0.0, ga)
 *        * sqrt(max((1.0 - NdotV * NdotV) * (1.0 - NdotL * NdotL), 0.0)) / max(NdotL, NdotV));
 * ```
 *
 * `l`, `e` and `n` are unit vectors from the surface toward the light, toward
 * the eye, and along the normal.
 */
export function orenNayarDiffuse(
  l: Vec3,
  e: Vec3,
  n: Vec3,
  gloss: number,
): number {
  const ndotl = dot(l, n);
  const ndotv = dot(n, e);
  const roughness = 1 - gloss;
  const sigma2 = roughness * roughness;
  const a = 1 - 0.5 * (sigma2 / (sigma2 + 0.33 + 0.000001));
  const b = (0.45 * sigma2) / (sigma2 + 0.09 + 0.00001);
  const ga = dot(
    [e[0] - n[0] * ndotv, e[1] - n[1] * ndotv, e[2] - n[2] * ndotv],
    [l[0] - n[0] * ndotl, l[1] - n[1] * ndotl, l[2] - n[2] * ndotl],
  );
  return (
    Math.max(0, ndotl) *
    (a +
      (b *
        Math.max(0, ga) *
        Math.sqrt(Math.max((1 - ndotv * ndotv) * (1 - ndotl * ndotl), 0))) /
        Math.max(ndotl, ndotv))
  );
}

/**
 * How Oolite decodes a tile's texture bytes: `"srgb-map"` for a diffuse map
 * (decoded with `pow(x, 2.2)` only when `uGammaCorrect` is on,
 * `oolite-default-shader.fragment:466-476`, the decode at `:472`), `"none"` for
 * an untextured material colour (never decoded).
 */
export type TileDecode = "srgb-map" | "none";

/** One lit point of the calibration card, in Oolite's terms. */
export interface CardPoint {
  /** The tile's authored bytes. */
  readonly bytes: Rgb;
  readonly decode: TileDecode;
  /** Oolite's `uGammaCorrect` (the capture's `source.gammaCorrect`). */
  readonly gammaCorrect: boolean;
  /** Unit vector from the surface toward the sun. */
  readonly light: Vec3;
  /** Unit vector from the surface toward the eye. */
  readonly eye: Vec3;
  /** The surface's unit normal. */
  readonly normal: Vec3;
  /** The material's gloss (`uGloss`; the card's fallback is 0.5). */
  readonly gloss: number;
  /** The sun's diffuse light, `sunLightFor(...).diffuse`. */
  readonly sunDiffuse: Rgb;
  /** The ambient light, `ambientColourFor(...)`. */
  readonly ambient: Rgb;
}

/**
 * The tile's albedo as Oolite's shader sees it: `(byte / 255)^2.2` for a
 * diffuse map under gamma correction (`:472`), else `byte / 255` undecoded.
 */
export function ooliteAlbedo(
  point: Pick<CardPoint, "bytes" | "decode" | "gammaCorrect">,
): Rgb {
  const decode = point.decode === "srgb-map" && point.gammaCorrect;
  const one = (byte: number): number =>
    decode ? Math.pow(byte / 255, OOLITE_DECODE_EXPONENT) : byte / 255;
  return [one(point.bytes[0]), one(point.bytes[1]), one(point.bytes[2])];
}

/**
 * Oolite's HDR value of a card point before the final pass: the card's
 * material has no specular colour, so `fresnel` stays 0 and `kD` is 1
 * (`:486-491`), and
 *
 * `totalColor = diffuseColor x diffuseLight + ambientColor x ambientLight`
 * (`:492`), `x 2.484` (`:509`),
 *
 * with `diffuseLight = orenNayarDiffuse x sunDiffuse x 3.75` (`:479`, the
 * radiance multiplier of `:35`) and `ambientColor` the same decoded map colour
 * as `diffuseColor` (`:475`).
 */
export function ooliteHdr(point: CardPoint): Rgb {
  const albedo = ooliteAlbedo(point);
  const diffuse = orenNayarDiffuse(
    point.light,
    point.eye,
    point.normal,
    point.gloss,
  );
  const channel = (i: 0 | 1 | 2): number =>
    albedo[i] *
    (point.sunDiffuse[i] * LIGHT_SOURCE_RADIANCE * diffuse + point.ambient[i]) *
    PRE_EXPOSURE;
  return [channel(0), channel(1), channel(2)];
}

/** Oolite's displayed level (unrounded, 0 to 255) of an HDR value: `255 x pow(ACESFilm(hdr), 1/2.2)`. */
export function ooliteLevelOfHdr(hdr: Rgb): Rgb {
  const mapped = ooliteAcesFilm(hdr);
  return [
    255 * ooliteEncode(mapped[0]),
    255 * ooliteEncode(mapped[1]),
    255 * ooliteEncode(mapped[2]),
  ];
}

/** Oolite's displayed level of a card point, unrounded and without the dither: `255 x ooliteEncode(ooliteAcesFilm(ooliteHdr(point)))`. */
export function ooliteDisplayedLevel(point: CardPoint): Rgb {
  return ooliteLevelOfHdr(ooliteHdr(point));
}

/** The mean level the final pass's dither `random() / 255` adds (`oolite-final.fragment:851`). */
export const DITHER_MEAN_LEVELS = 0.5;

/**
 * The observed level of one measured channel (the voted rule 1): the patch
 * mean less the dither's mean, except a channel whose mean is exactly 255
 * (every pixel saturated, so the dither could not lift it) is observed as 255.
 */
export function observedLevel(mean: number): number {
  return mean >= 255 ? 255 : mean - DITHER_MEAN_LEVELS;
}

/** One measured card patch: the rebuilt Oolite point and the patch's raw mean and standard deviation. */
export interface MeasuredCardPatch {
  readonly point: CardPoint;
  readonly mean: Rgb;
  readonly sd: Rgb;
}

// ---------------------------------------------------------------------------
// The three candidate curves, scored on Oolite's own HDR input (rule 2)
// ---------------------------------------------------------------------------

/** The three output contracts ROADMAP Goal (1) compares. */
export type OutputContractName =
  "calibrated-ldr" | "three-aces" | "oolite-aces";

/** Three r187's `ACESInputMat` (`tonemapping_pars_fragment.glsl.js`, column by column). */
const THREE_ACES_INPUT_MAT: Mat3 = [
  0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777,
];

/** Three r187's `ACESOutputMat`, column by column. */
const THREE_ACES_OUTPUT_MAT: Mat3 = [
  1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605,
  1.07602,
];

/**
 * Three r187's `ACESFilmicToneMapping` after its exposure scale
 * (`tonemapping_pars_fragment.glsl.js`, read in the container): `ACESInputMat`,
 * `RRTAndODTFit`, `ACESOutputMat`, `saturate`. The caller applies
 * `color *= toneMappingExposure / 0.6` first. This is this module's own copy:
 * `exposure.ts` holds another that plan 22.3-07 deletes.
 */
export function threeAcesFilmic(rgb: Rgb): Rgb {
  const input = matTimesVec(THREE_ACES_INPUT_MAT, rgb);
  const fit = (x: number): number =>
    (x * (x + 0.0245786) - 0.000090537) /
    (x * (0.983729 * x + 0.432951) + 0.238081);
  const out = matTimesVec(THREE_ACES_OUTPUT_MAT, [
    fit(input[0]),
    fit(input[1]),
    fit(input[2]),
  ]);
  return [clamp01(out[0]), clamp01(out[1]), clamp01(out[2])];
}

/** IEC 61966-2-1 sRGB encode (`color.ts`'s `linearToSrgb`) of one channel, as a level. */
function srgbLevel(x: number): number {
  return 255 * linearToSrgb(clamp01(x));
}

/**
 * A candidate's displayed level (unrounded) for an HDR value, so the three
 * curves are compared on the same input and differ only by the curve and its
 * one parameter:
 * - `"oolite-aces"`: `255 x ooliteEncode(ooliteAcesFilm(hdr))`, no parameter;
 * - `"three-aces"`: Three r187's operator with `toneMappingExposure = p` (input
 *   `hdr x p / 0.6`; p = 0.6 feeds Oolite's own input), then the sRGB encode;
 * - `"calibrated-ldr"`: `255 x linearToSrgb(clamp01(p x hdr))`, p scaling the
 *   whole signal, ambient included.
 */
export function candidateDisplayedLevel(
  contract: OutputContractName,
  hdr: Rgb,
  parameter: number,
): Rgb {
  switch (contract) {
    case "oolite-aces":
      return ooliteLevelOfHdr(hdr);
    case "three-aces": {
      const scale = parameter / 0.6;
      const mapped = threeAcesFilmic([
        hdr[0] * scale,
        hdr[1] * scale,
        hdr[2] * scale,
      ]);
      return [srgbLevel(mapped[0]), srgbLevel(mapped[1]), srgbLevel(mapped[2])];
    }
    case "calibrated-ldr":
      return [
        srgbLevel(hdr[0] * parameter),
        srgbLevel(hdr[1] * parameter),
        srgbLevel(hdr[2] * parameter),
      ];
    default: {
      const exhaustive: never = contract;
      return exhaustive;
    }
  }
}

/** One candidate's score: its fitted parameter (`null` for Oolite's curve) and its level errors. */
export interface CandidateScore {
  readonly contract: OutputContractName;
  readonly parameters: 0 | 1;
  readonly parameter: number | null;
  readonly meanAbsError: number;
  readonly maxError: number;
}

/**
 * The voted rule 2: the lowest mean absolute error wins, and a candidate
 * within `tieLevels` of it with fewer free parameters takes the win (among
 * equal parameter counts the lower error stays ahead).
 */
export function closestContract(
  scores: readonly Pick<
    CandidateScore,
    "contract" | "parameters" | "meanAbsError"
  >[],
  tieLevels: number,
): OutputContractName {
  const sorted = [...scores].sort((a, b) => a.meanAbsError - b.meanAbsError);
  const best = sorted[0];
  if (best === undefined) throw new Error("closestContract: no candidates");
  const near = sorted.filter(
    (s) => s.meanAbsError - best.meanAbsError < tieLevels,
  );
  near.sort(
    (a, b) => a.parameters - b.parameters || a.meanAbsError - b.meanAbsError,
  );
  return (near[0] ?? best).contract;
}

/** The voted tie margin of rule 2, in levels. */
export const CANDIDATE_TIE_LEVELS = 1.0;

interface Errors {
  readonly meanAbsError: number;
  readonly maxError: number;
}

/** Mean and maximum absolute level error, channel by channel, of shown levels against observed levels. */
function levelErrors(
  observed: readonly Rgb[],
  shown: (index: number) => Rgb,
): Errors {
  let sum = 0;
  let max = 0;
  let count = 0;
  observed.forEach((obs, index) => {
    const level = shown(index);
    for (const c of [0, 1, 2] as const) {
      const error = Math.abs(obs[c] - level[c]);
      sum += error;
      if (error > max) max = error;
      count += 1;
    }
  });
  return { meanAbsError: count === 0 ? 0 : sum / count, maxError: max };
}

/**
 * The parameter of a one-parameter curve that minimises the mean absolute
 * error (the same norm rule 2 ranks by): a 2,001-point log grid over
 * [0.01, 100], then a golden-section search inside the best grid interval to
 * 1e-6 relative. Deterministic.
 */
function fitParameter(errorAt: (p: number) => number): number {
  const points = 2001;
  const grid = (i: number): number => Math.pow(10, -2 + (4 * i) / (points - 1));
  let bestIndex = 0;
  let bestError = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points; i += 1) {
    const error = errorAt(grid(i));
    if (error < bestError) {
      bestError = error;
      bestIndex = i;
    }
  }
  let lo = grid(Math.max(0, bestIndex - 1));
  let hi = grid(Math.min(points - 1, bestIndex + 1));
  const ratio = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - ratio * (hi - lo);
  let x2 = lo + ratio * (hi - lo);
  let f1 = errorAt(x1);
  let f2 = errorAt(x2);
  while (hi - lo > 1e-6 * hi) {
    if (f1 <= f2) {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - ratio * (hi - lo);
      f1 = errorAt(x1);
    } else {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + ratio * (hi - lo);
      f2 = errorAt(x2);
    }
  }
  const refined = (lo + hi) / 2;
  return errorAt(refined) <= bestError ? refined : grid(bestIndex);
}

/**
 * Rule 2: scores the three curves on `ooliteHdr` of every patch (computed
 * once), against the observed level of rule 1 (`mean - 0.5`, 255 saturated).
 * The calibrated LDR and Three's ACES fit their parameter by the mean absolute
 * error; Oolite's curve has none, so its score is the model's own validation
 * residual and the winner follows from O1 holding.
 */
export function scoreCandidates(patches: readonly MeasuredCardPatch[]): {
  readonly candidates: readonly CandidateScore[];
  readonly winner: OutputContractName;
} {
  const hdr = patches.map((patch) => ooliteHdr(patch.point));
  const observed = patches.map((patch): Rgb => [
    observedLevel(patch.mean[0]),
    observedLevel(patch.mean[1]),
    observedLevel(patch.mean[2]),
  ]);
  const errorsFor = (contract: OutputContractName, p: number): Errors =>
    levelErrors(observed, (i) =>
      candidateDisplayedLevel(contract, hdr[i] ?? [0, 0, 0], p),
    );
  const fitted = (
    contract: "calibrated-ldr" | "three-aces",
  ): CandidateScore => {
    const p = fitParameter((q) => errorsFor(contract, q).meanAbsError);
    return { contract, parameters: 1, parameter: p, ...errorsFor(contract, p) };
  };
  const candidates: CandidateScore[] = [
    fitted("calibrated-ldr"),
    fitted("three-aces"),
    {
      contract: "oolite-aces",
      parameters: 0,
      parameter: null,
      ...errorsFor("oolite-aces", 0),
    },
  ];
  return {
    candidates,
    winner: closestContract(candidates, CANDIDATE_TIE_LEVELS),
  };
}

/**
 * The contract the voted rule 2 elects on the capture (plan 22.3-05 SUMMARY,
 * "Decision record"; the test recomputes it from the fixture).
 */
export const MEASURED_CLOSEST_CONTRACT: OutputContractName = "oolite-aces";

// ---------------------------------------------------------------------------
// The gap of Wegolite's own equations (recorded, never fitted)
// ---------------------------------------------------------------------------

/** A form of Wegolite's equations: the card's `MeshLambertMaterial`, the hulls' physical material, or the shipped contract. */
export type GapForm = "card" | "hull" | "shipped";

/** Which of Wegolite's differences is applied: both, the sRGB decode only (Oren-Nayar kept), or the BRDF only (pow 2.2 kept). */
export type GapPart = "both" | "decode" | "brdf";

/**
 * The sun intensity and ambient of the contract shipped before Phase 22.3.
 * Frozen: the contract shipped before Phase 22.3; never import from
 * exposure.ts. 24.25 is the rounded value of today's expression
 * `pi x srgbToLinear(190/255) / (srgbByteToLinear(87) x 0.7)`, 24.2473, at
 * most 0.03 level apart.
 */
const SHIPPED_SUN_INTENSITY = 24.25;
const SHIPPED_AMBIENT_INTENSITY = Math.PI * 0.1;

/**
 * Three r187's `F_Schlick(f0, f90, dotVH)` (`common.glsl.js`, the Epic
 * variant `exp2((-5.55473 dotVH - 6.98316) dotVH)`), with the converter's
 * dielectric `f0` 0.04 (`metallicFactor: 0`) and `f90` 1.
 */
function threeFresnel(l: Vec3, e: Vec3): number {
  const h = normalise([l[0] + e[0], l[1] + e[1], l[2] + e[2]]);
  const dotVH = clamp01(dot(e, h));
  const fresnel = Math.pow(2, (-5.55473 * dotVH - 6.98316) * dotVH);
  return 0.04 * (1 - fresnel) + fresnel;
}

function normalise(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]);
  return length === 0
    ? [0, 0, 0]
    : [v[0] / length, v[1] / length, v[2] / length];
}

/**
 * The displayed level of a card point under one form and part of Wegolite's
 * equations, through Oolite's own curve (so only the equations differ):
 * `albedo x (kD x sunDiffuse x 3.75 x diffuse + ambient) x 2.484`, where
 * - the decode is `srgbByteToLinear(byte)` (Wegolite's IEC curve) unless the
 *   part is `"brdf"`, which keeps Oolite's `pow(byte / 255, 2.2)`;
 * - the diffuse is `max(NdotL, 0)` (Three's Lambert) unless the part is
 *   `"decode"`, which keeps Oolite's Oren-Nayar;
 * - `kD` is 1 for the card form (plan 22.3-14's `MeshLambertMaterial`, plain
 *   `BRDF_Lambert`) and `1 - F_Schlick(0.04, 1, dotVH)` for the hull form
 *   (`RE_Direct_Physical`'s `(1 - F)` on the direct diffuse,
 *   `lights_physical_pars_fragment.glsl.js` about line 622). The physical
 *   material's ambient factor `(1 - singleScattering - multiScattering)`
 *   (about lines 626-650, a few percent) is named and not modelled.
 *
 * The `"shipped"` form is today's contract on the card, no fit:
 * `255 x linearToSrgb(clamp01(srgbByteToLinear(byte) x (24.25 x max(NdotL, 0) + pi x 0.1) / pi))`.
 */
export function wegoliteLevel(
  form: "card" | "hull",
  part: GapPart,
  point: CardPoint,
): Rgb;
export function wegoliteLevel(
  form: "shipped",
  part: "both",
  point: CardPoint,
): Rgb;
export function wegoliteLevel(
  form: GapForm,
  part: GapPart,
  point: CardPoint,
): Rgb {
  const srgbAlbedo: Rgb = [
    srgbByteToLinear(point.bytes[0]),
    srgbByteToLinear(point.bytes[1]),
    srgbByteToLinear(point.bytes[2]),
  ];
  const lambert = Math.max(0, dot(point.normal, point.light));
  if (form === "shipped") {
    const light =
      (SHIPPED_SUN_INTENSITY * lambert + SHIPPED_AMBIENT_INTENSITY) / Math.PI;
    return [
      srgbLevel(srgbAlbedo[0] * light),
      srgbLevel(srgbAlbedo[1] * light),
      srgbLevel(srgbAlbedo[2] * light),
    ];
  }
  const albedo = part === "brdf" ? ooliteAlbedo(point) : srgbAlbedo;
  const diffuse =
    part === "decode"
      ? orenNayarDiffuse(point.light, point.eye, point.normal, point.gloss)
      : lambert;
  const kD =
    form === "hull" && part !== "decode"
      ? 1 - threeFresnel(point.light, point.eye)
      : 1;
  const channel = (i: 0 | 1 | 2): number =>
    albedo[i] *
    (kD * point.sunDiffuse[i] * LIGHT_SOURCE_RADIANCE * diffuse +
      point.ambient[i]) *
    PRE_EXPOSURE;
  return ooliteLevelOfHdr([channel(0), channel(1), channel(2)]);
}

/** Mean and maximum level error of one gap row against the capture. */
export interface GapRow {
  readonly meanLevels: number;
  readonly maxLevels: number;
}

/**
 * The gap of Wegolite's own equations against Oolite's card (review round 2):
 * the card and hull forms, each whole and split into the decode-only and the
 * BRDF-only part, and the shipped calibrated-LDR row, as level errors against
 * the observed levels of rule 1. Recorded as FIDELITY E-228 and E-243 by plan
 * 22.3-07; never folded into a candidate's parameter.
 */
export function wegoliteEquationGap(patches: readonly MeasuredCardPatch[]): {
  readonly card: Readonly<Record<GapPart, GapRow>>;
  readonly hull: Readonly<Record<GapPart, GapRow>>;
  readonly shipped: { readonly both: GapRow };
} {
  const observed = patches.map((patch): Rgb => [
    observedLevel(patch.mean[0]),
    observedLevel(patch.mean[1]),
    observedLevel(patch.mean[2]),
  ]);
  const row = (shown: (point: CardPoint) => Rgb): GapRow => {
    const errors = levelErrors(observed, (i) => {
      const patch = patches[i];
      if (patch === undefined) throw new Error("wegoliteEquationGap: index");
      return shown(patch.point);
    });
    return { meanLevels: errors.meanAbsError, maxLevels: errors.maxError };
  };
  const rows = (form: "card" | "hull"): Record<GapPart, GapRow> => ({
    both: row((p) => wegoliteLevel(form, "both", p)),
    decode: row((p) => wegoliteLevel(form, "decode", p)),
    brdf: row((p) => wegoliteLevel(form, "brdf", p)),
  });
  return {
    card: rows("card"),
    hull: rows("hull"),
    shipped: { both: row((p) => wegoliteLevel("shipped", "both", p)) },
  };
}

// ---------------------------------------------------------------------------
// The specular card (Section 5, rule 3)
// ---------------------------------------------------------------------------

/**
 * Oolite's `CalcSpecularGGX` (`oolite-default-shader.fragment:276-298`)
 * without its Fresnel factor, line by line. `isotropicNDFFiltering` is the
 * identity on the flat card: the normal's screen derivatives are 0, so it
 * returns `sqrt(roughness^2)`. `pi` is Oolite's 3.14159.
 */
export function ggxSpecular(
  l: Vec3,
  n: Vec3,
  h: Vec3,
  v: Vec3,
  gloss: number,
): number {
  const ndotl = clamp01(dot(n, l));
  const roughness = Math.sqrt(Math.pow(clamp01(1 - gloss), 2));
  const alpha = roughness * roughness;
  const ndoth = clamp01(dot(n, h));
  const ndotv = clamp01(dot(n, v));
  const alphaSqr = alpha * alpha;
  const pi = 3.14159;
  const denom = ndoth * ndoth * (alphaSqr - 1) + 1;
  const distribution = alphaSqr / (pi * denom * denom);
  const alphaPrime = roughness + 1;
  const k = (alphaPrime * alphaPrime) / 8;
  const g1vNL = ndotl / (ndotl * (1 - k) + k);
  const g1vNV = ndotv / (ndotv * (1 - k) + k);
  const visibility = g1vNL * g1vNV;
  return (
    (distribution * visibility * ndotl) / Math.max(4 * ndotl * ndotv, 0.001)
  );
}

/**
 * The white-specular card's lobe strength in HDR per unit light colour:
 * `ggxSpecular x 3.75 x 2.484` (`LIGHTSRC_RADIANCE_SPECULAR`, `:497`, and the
 * pre-exposure, `:509`). The white specular colour makes Fresnel 1 and so
 * `kD = 0`: the lobe patch has no diffuse term.
 */
export function ooliteLobeStrength(
  l: Vec3,
  n: Vec3,
  v: Vec3,
  gloss: number,
): number {
  const h = normalise([l[0] + v[0], l[1] + v[1], l[2] + v[2]]);
  return ggxSpecular(l, n, h, v, gloss) * LIGHT_SOURCE_RADIANCE * PRE_EXPOSURE;
}

/** A lobe patch of the white-specular card: its lobe strength, the ambient light and the tile's albedo under it, and its raw mean and sd. */
export interface LobePatch {
  readonly pose: string;
  readonly strength: number;
  readonly ambient: Rgb;
  readonly albedo: Rgb;
  readonly mean: Rgb;
  readonly sd: Rgb;
}

/**
 * Oolite's displayed level of a lobe under a light tint: `(strength x tint +
 * ambient x albedo x 2.484)` through `ACESFilm` and the encode, no fitted
 * strength. `tint` is the sun's specular colour for Oolite's lobe, or its
 * diffuse colour for the S1 lobe (one-colour light).
 */
export function lobeLevel(
  patch: Pick<LobePatch, "strength" | "ambient" | "albedo">,
  tint: Rgb,
): Rgb {
  const channel = (i: 0 | 1 | 2): number =>
    patch.strength * tint[i] +
    patch.ambient[i] * patch.albedo[i] * PRE_EXPOSURE;
  return ooliteLevelOfHdr([channel(0), channel(1), channel(2)]);
}

/** The highest observed level a lobe patch may read on every channel to count as unsaturated (rule 3). */
export const LOBE_UNSATURATED_MAX_LEVEL = 240;

/** Rule 3's empty set: no lobe patch is unsaturated, so the metric is undefined and nothing is decided. */
export class NoUnsaturatedLobePatchError extends Error {
  constructor() {
    super(
      "no bloom-off lobe patch has every channel at most 240: the specular tint metric is undefined",
    );
    this.name = "NoUnsaturatedLobePatchError";
  }
}

function maxChannelDifference(a: Rgb, b: Rgb): number {
  return Math.max(
    Math.abs(a[0] - b[0]),
    Math.abs(a[1] - b[1]),
    Math.abs(a[2] - b[2]),
  );
}

/**
 * Rule 3's metric: over every lobe patch whose observed level is at most 240
 * on every channel, the largest per-channel level difference between Oolite's
 * lobe (tint = the sun's specular colour) and the S1 lobe (tint = its diffuse
 * colour), with the patch it occurs at (ties to the earlier patch) and the
 * brightest such patch's value beside it.
 *
 * Measured on Oolite's GGX lobe at Fresnel 1; Wegolite draws Three's GGX at
 * F0 0.04, a different BRDF, so the number bounds the colour-only difference,
 * not the on-screen specular error.
 */
export function specularTintError(
  patches: readonly LobePatch[],
  light: { readonly diffuse: Rgb; readonly specular: Rgb },
): {
  readonly errorLevels: number;
  readonly atPose: string;
  readonly brightestLevels: number;
  readonly brightestPose: string;
} {
  const unsaturated = patches.filter((p) =>
    p.mean.every((m) => observedLevel(m) <= LOBE_UNSATURATED_MAX_LEVEL),
  );
  const first = unsaturated[0];
  if (first === undefined) throw new NoUnsaturatedLobePatchError();
  const difference = (p: LobePatch): number =>
    maxChannelDifference(
      lobeLevel(p, light.specular),
      lobeLevel(p, light.diffuse),
    );
  let worst = first;
  let brightest = first;
  for (const patch of unsaturated) {
    if (difference(patch) > difference(worst)) worst = patch;
    if (patch.strength > brightest.strength) brightest = patch;
  }
  return {
    errorLevels: difference(worst),
    atPose: worst.pose,
    brightestLevels: difference(brightest),
    brightestPose: brightest.pose,
  };
}

/** Rule 3's pose-independent ratio: the largest per-channel ratio of the sun's diffuse to its specular colour. */
export function specularTintRatio(light: {
  readonly diffuse: Rgb;
  readonly specular: Rgb;
}): number {
  return Math.max(
    light.diffuse[0] / light.specular[0],
    light.diffuse[1] / light.specular[1],
    light.diffuse[2] / light.specular[2],
  );
}

/** The most strength steps `specularSweep` takes: a lobe peak of 500. */
export const SPECULAR_SWEEP_MAX_STEPS = 100_000;

/**
 * The voted counter to rule 3 (fable and opus): the validated lobe model
 * swept continuously, so the three sampled offsets cannot hide the peak of the
 * tint error. Two sweeps at the fixture's pose (the light at `acos(ndotl)`
 * from the normal, the view in the light's plane):
 * - mirror offsets 0 to 80 degrees in 1-degree steps, restricted to offsets
 *   where Oolite's lobe reads at most 240 on every channel (fable);
 * - lobe strength from 0 to the 0-degree offset's strength in steps of 0.005,
 *   with no cap on the levels read (opus).
 *
 * The strength sweep takes at most `SPECULAR_SWEEP_MAX_STEPS` steps and throws
 * by name above them (code review IN-14): the peak grows as 1 / roughness^4,
 * so a glossy hull would otherwise hang the loop (about 2e10 steps at gloss
 * 0.99). The fixture's gloss 0.5 needs under 3,000 steps at any light angle.
 */
export function specularSweep(input: {
  readonly light: { readonly diffuse: Rgb; readonly specular: Rgb };
  readonly ndotl: number;
  readonly gloss: number;
  readonly ambient: Rgb;
  readonly albedo: Rgb;
}): {
  readonly offsetMaxLevels: number;
  readonly offsetAtDeg: number;
  readonly strengthMaxLevels: number;
  readonly strengthAt: number;
} {
  const { light, ndotl, gloss, ambient, albedo } = input;
  const n: Vec3 = [0, 0, 1];
  const thetaL = Math.acos(Math.min(1, ndotl));
  const l: Vec3 = [Math.sin(thetaL), 0, Math.cos(thetaL)];
  const strengthAtOffset = (offsetDeg: number): number => {
    const thetaV = (offsetDeg * Math.PI) / 180 - thetaL;
    return ooliteLobeStrength(
      l,
      n,
      [Math.sin(thetaV), 0, Math.cos(thetaV)],
      gloss,
    );
  };
  const difference = (strength: number): { diff: number; oolite: Rgb } => {
    const patch = { strength, ambient, albedo };
    const oolite = lobeLevel(patch, light.specular);
    return {
      diff: maxChannelDifference(oolite, lobeLevel(patch, light.diffuse)),
      oolite,
    };
  };
  let offsetMaxLevels = 0;
  let offsetAtDeg = Number.NaN;
  for (let offset = 0; offset <= 80; offset += 1) {
    const { diff, oolite } = difference(strengthAtOffset(offset));
    if (oolite.some((level) => level > LOBE_UNSATURATED_MAX_LEVEL)) continue;
    if (diff > offsetMaxLevels) {
      offsetMaxLevels = diff;
      offsetAtDeg = offset;
    }
  }
  const peak = strengthAtOffset(0);
  if (peak > SPECULAR_SWEEP_MAX_STEPS * 0.005) {
    throw new Error(
      `Wegolite: specularSweep: the lobe peak ${String(peak)} at gloss ${String(gloss)} needs more than SPECULAR_SWEEP_MAX_STEPS (${String(SPECULAR_SWEEP_MAX_STEPS)}) strength steps of 0.005.`,
    );
  }
  let strengthMaxLevels = 0;
  let strengthAt = 0;
  for (let step = 0; step * 0.005 <= peak; step += 1) {
    const { diff } = difference(step * 0.005);
    if (diff > strengthMaxLevels) {
      strengthMaxLevels = diff;
      strengthAt = step * 0.005;
    }
  }
  return { offsetMaxLevels, offsetAtDeg, strengthMaxLevels, strengthAt };
}

/**
 * Rule 3's measured tint error, in levels: the largest difference over
 * Biramabi's unsaturated bloom-off lobe patches (spec-60; the test recomputes
 * it from the fixture). Measured on Oolite's GGX lobe at Fresnel 1, so it
 * bounds the colour-only difference of Wegolite's F0 0.04 lobe, not the
 * on-screen specular error.
 */
export const SPECULAR_TINT_ERROR_LEVELS = 28.434;

/** Rule 3's pose-independent ratio for Biramabi: the largest per-channel diffuse / specular (red; the test recomputes it). */
export const SPECULAR_TINT_RATIO = 1.62;

/**
 * The specular decision. The error is above rule 3's 10 levels, so the three
 * models chose in a second vote: S2, the specular tint hook, 3 of 3 (plan
 * 22.3-05 SUMMARY, "The specular decision"). Plan 22.3-10 takes its S2 branch.
 */
export const SPECULAR_TINT_DECISION: "S1" | "S2" = "S2";

// ---------------------------------------------------------------------------
// The output architecture (rule 4): layering against Oolite's frame pass
// ---------------------------------------------------------------------------

/** One layer drawn over a background: its HDR colour, its alpha and how it blends. */
export interface Layer {
  readonly colour: Rgb;
  readonly alpha: number;
  readonly blend: "additive" | "normal";
}

/**
 * A layered point Wegolite draws. `illustrative` marks a case whose input
 * inherits the hull BRDF gap or a stand-in colour, so a FIDELITY row quotes it
 * as the size of the effect, not as a measured error.
 */
export interface LayerCase {
  readonly name: string;
  readonly illustrative: boolean;
  /** The HDR value behind the layers (black space unless stated). */
  readonly background: Rgb;
  readonly layers: readonly Layer[];
}

/** A layered point on both routes and their largest per-channel difference, in levels. */
export interface LayerResult {
  readonly name: string;
  readonly illustrative: boolean;
  readonly framePass: Rgb;
  readonly perMaterial: Rgb;
  readonly maxDiff: number;
}

/**
 * How far per-material tone mapping under rule P falls from Oolite's single
 * frame pass, per case:
 * - Oolite's frame pass blends the layers in HDR in order (additive adds
 *   `colour x alpha`, normal mixes `colour x alpha + (1 - alpha) x dst`) and
 *   maps once with `ACESFilm` and the encode;
 * - per material, the background and each layer's `colour x alpha` are mapped
 *   and encoded on their own and blended in display space with the same
 *   factors (additive adds, normal `layer + (1 - alpha) x dst`), clamped at
 *   255.
 */
export function layeringErrors(
  cases: readonly LayerCase[],
): readonly LayerResult[] {
  return cases.map((layerCase) => {
    let hdr: Rgb = layerCase.background;
    let display: Rgb = ooliteLevelOfHdr(layerCase.background);
    for (const layer of layerCase.layers) {
      const premultiplied: Rgb = [
        layer.colour[0] * layer.alpha,
        layer.colour[1] * layer.alpha,
        layer.colour[2] * layer.alpha,
      ];
      const keep = layer.blend === "additive" ? 1 : 1 - layer.alpha;
      hdr = [
        premultiplied[0] + keep * hdr[0],
        premultiplied[1] + keep * hdr[1],
        premultiplied[2] + keep * hdr[2],
      ];
      const shown = ooliteLevelOfHdr(premultiplied);
      display = [
        Math.min(255, shown[0] + keep * display[0]),
        Math.min(255, shown[1] + keep * display[1]),
        Math.min(255, shown[2] + keep * display[2]),
      ];
    }
    const framePass = ooliteLevelOfHdr(hdr);
    return {
      name: layerCase.name,
      illustrative: layerCase.illustrative,
      framePass,
      perMaterial: display,
      maxDiff: maxChannelDifference(framePass, display),
    };
  });
}

/**
 * The HDR value whose Oolite level is `target` (each channel below 255): the
 * inverse of `ooliteLevelOfHdr`, by bisection on one channel at a time,
 * repeated until the channels agree (the ACES matrices couple them weakly).
 */
export function ooliteHdrForLevel(target: Rgb): Rgb {
  const hdr: [number, number, number] = [0, 0, 0];
  for (let sweep = 0; sweep < 40; sweep += 1) {
    for (const c of [0, 1, 2] as const) {
      let lo = 0;
      let hi = 64;
      for (let step = 0; step < 80; step += 1) {
        const mid = (lo + hi) / 2;
        hdr[c] = mid;
        if (ooliteLevelOfHdr(hdr)[c] < target[c]) lo = mid;
        else hi = mid;
      }
      hdr[c] = (lo + hi) / 2;
    }
  }
  return hdr;
}

/**
 * The largest per-channel difference over the five cases Wegolite draws, in
 * levels: flasher-over-hull, an illustrative case (the test recomputes it;
 * plan 22.3-05 SUMMARY, "Layering").
 */
export const LAYERING_MAX_ERROR_LEVELS = 52.111;

/** The two output architectures: per-material tone mapping (rule P) or Oolite's single HDR frame pass. */
export type OutputArchitecture = "per-material" | "hdr-buffer";

/** Rule 4 refuses to decide on a software rasteriser's cost ratio alone. */
export class MissingGpuReadingError extends Error {
  constructor(costRatio: number, costBound: number) {
    super(
      `the SwiftShader cost ratio ${String(costRatio)} is above the bound ${String(costBound)}, and no GPU reading was given: rule 4 never decides on SwiftShader alone`,
    );
    this.name = "MissingGpuReadingError";
  }
}

/**
 * The voted rule 4. The layering clause is settled (every Wegolite case is
 * far above any threshold, so Oolite's HDR frame pass is the fidelity
 * default); the open clauses are plan 22.3-14's functional checks (route
 * failures only) and its synchronised cost:
 * - a functional failure gives `"per-material"`;
 * - a SwiftShader cost ratio within the bound gives `"hdr-buffer"`;
 * - above it, the GPU reading decides: no reading throws
 *   `MissingGpuReadingError`, a GPU ratio above the bound gives
 *   `"per-material"`, within it `"hdr-buffer"`.
 */
export function architectureFor(inputs: {
  readonly functionalPass: boolean;
  readonly costRatio: number;
  readonly gpuCostRatio: number | null;
  readonly costBound: number;
}): OutputArchitecture {
  if (!inputs.functionalPass) return "per-material";
  if (inputs.costRatio <= inputs.costBound) return "hdr-buffer";
  if (inputs.gpuCostRatio === null) {
    throw new MissingGpuReadingError(inputs.costRatio, inputs.costBound);
  }
  return inputs.gpuCostRatio > inputs.costBound ? "per-material" : "hdr-buffer";
}

/**
 * The output architecture rule 4 gives: plan 22.3-14's HDR arm passed every
 * functional check, its SwiftShader cost ratio 2.21 is above the 2.0 bound, and
 * this plan's GPU reading (1.067, plan 22.3-05 SUMMARY "GPU reading") is within
 * it, so Oolite's own HDR frame pass stands (the test recomputes it).
 */
export const OUTPUT_ARCHITECTURE: OutputArchitecture = "hdr-buffer";
