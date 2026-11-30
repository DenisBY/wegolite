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
 * Oolite's `ACESFilm` (`oolite-final.fragment:187-212`), exactly:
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
 */
export function ooliteAcesFilm(rgb: Rgb): Rgb {
  const v = vecTimesMat(
    matTimesVec(OOLITE_ACES_M1, rgb),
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
