// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one output contract (WORLD-03; Phase 22.3, WORLD-22).
 *
 * **Oolite's final-pass curve: Oolite's `ACESFilm` with `highlightsFixLMT`,
 * its `pow(1/2.2)` encode, exposure 1, one sRGB encode.** The curve is
 * installed as Three's `CustomToneMapping` (`src/render/shaders/tonemap.glsl.ts`)
 * by `applyOutputContract`, which also writes the renderer's tone mapping,
 * exposure and output colour space together, so there is no second contract
 * (T-3-33). Plan 22.3-05 chose it by measurement over the Phase 3 calibrated
 * LDR and Three's ACES, all three scored on Oolite's own HDR input against
 * Oolite's calibration card in four systems: mean absolute errors 0.036 levels
 * (Oolite's ACESFilm), 5.057 (Three's ACES at its best exposure, 0.589) and
 * 16.492 (the calibrated LDR at its best gain). It supersedes the Phase 3
 * calibrated-LDR contract (PROJECT.md Key Decisions).
 *
 * **Output architecture.** Plan 22.3-05's `OUTPUT_ARCHITECTURE` is
 * `"hdr-buffer"` (`src/render/oolite-output.ts`), Oolite's own single HDR frame
 * pass, from its inputs: the functional set passed on the route, the frame cost
 * ratio was 2.21 on SwiftShader and 1.067 on the remote's GPU, against a bound
 * of 2.0. Plan 22.3-15 applies the route through `OUTPUT_BUFFER_TYPE` and
 * `MAX_PIXEL_RATIO` below and records it (FIDELITY E-229). The chunk
 * serves both routes unchanged: each material's `<tonemapping_fragment>` on the
 * per-material route, Three's output pass (`WebGLOutput`) on the HDR route. On
 * the HDR route `toneMapped` has no effect, because the output pass maps every
 * material and the renderer draws the scene with `NoToneMapping` into the
 * buffer (`WebGLOutput.js:224-230`); the flags matter on the per-material
 * route only.
 *
 * **Lights and emission.** The lights carry Oolite's light radiance 3.75 and
 * pre-exposure 2.484, so `DISPLAY_SUN_INTENSITY` is a closed form, not a
 * calibration; emission takes the same pre-exposure (`DISPLAY_EMISSIVE_SCALE`,
 * applied once per loaded material by the asset cache). The materials that are
 * not tone-mapped (`toneMapped: false`) are decided in plans 22.3-08 (sun,
 * corona, nebulae, explosions, lasers) and 22.3-09 (buoy sprites).
 *
 * **Rule P (every non-opaque emitter).** A non-opaque emitter writes
 * colour x alpha into RGB before `<tonemapping_fragment>` and blends ONE, ONE
 * (additive) or ONE, ONE_MINUS_SRC_ALPHA (normal); it never leaves its alpha to
 * be applied after the tone map. That is exact over black on the per-material
 * route and exact everywhere in the HDR buffer, so it is correct on both
 * routes; later emitter plans (22.3-08, 22.3-09, 22.3-11, 22.3-12) cite this
 * paragraph.
 *
 * This is a small, typed, DOM-free render helper: one responsibility, imported
 * directly by a Node test.
 */

import {
  CustomToneMapping,
  HalfFloatType,
  SRGBColorSpace,
  ShaderChunk,
  UnsignedByteType,
} from "three";
import type { TextureDataType, ToneMapping } from "three";

import { OUTPUT_ARCHITECTURE } from "./oolite-output.js";
import {
  installOoliteToneMapping,
  type ToneMappingChunks,
} from "./shaders/tonemap.glsl.js";

/**
 * The renderer's output buffer, from plan 22.3-05's `OUTPUT_ARCHITECTURE`
 * (the renderer factory passes it as `outputBufferType`).
 *
 * On `"hdr-buffer"` (`HalfFloatType`) Three r187 draws the scene into a
 * half-float buffer (4-sample with `antialias`, `WebGLOutput.js:37-46`) and
 * applies `CustomToneMapping` and the sRGB encode once, in its output pass, as
 * Oolite's final pass does (`oolite-final.fragment:756-765`); `toneMapped` has
 * no effect there, because the output pass maps every material. On
 * `"per-material"` (`UnsignedByteType`) each tone-mapped material applies them
 * in its own fragment.
 */
export const OUTPUT_BUFFER_TYPE: TextureDataType =
  OUTPUT_ARCHITECTURE === "hdr-buffer" ? HalfFloatType : UnsignedByteType;

/**
 * The cap on the drawing buffer's pixel ratio, from the same decision.
 *
 * The HDR route's scene target costs 56 bytes per drawing-buffer pixel (a
 * 4-sample RGBA16F colour buffer, its single-sample resolve and a 4-sample
 * depth buffer), so the owner capped the ratio at 1.5 on that route
 * (2026-11-30, PROJECT.md "HDR route scope (Phase 22.3)"): about 464.5 MB on
 * a 2560 x 1440 CSS canvas instead of 825.8 MB at 2. The per-material route
 * keeps the earlier cap of 2. The 2D HUD and chart canvases keep their own
 * cap of 2 (`src/render/hud/hud.ts`, `src/ui/chart.ts`).
 */
export const MAX_PIXEL_RATIO = OUTPUT_ARCHITECTURE === "hdr-buffer" ? 1.5 : 2;

/** `MULTIPLIER_LIGHTSRCRADIANCE` (`oolite-default-shader.fragment:33`). */
export const OOLITE_LIGHT_RADIANCE = 3.75;

/** `MULITPLIER_PREEXPOSURE` (`oolite-default-shader.fragment:34,509`). */
export const OOLITE_PREEXPOSURE = 2.484;

/** Clamp to `[min, max]`; NaN becomes `min` so a corrupted value is neutral. */
function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  if (value <= min) return min;
  if (value >= max) return max;
  return value;
}

/**
 * The scene's one sun intensity: the diffuse scale that carries Oolite's light
 * radiance and pre-exposure through the Lambert part of Three's direct term.
 *
 * Three r187's `RE_Direct_Physical` adds
 * `irradiance * BRDF_Lambert( diffuseColor ) * ( 1.0 - F )` with
 * `irradiance = dotNL * directLight.color`
 * (`lights_physical_pars_fragment.glsl.js:618-622`), so its Lambert part is
 * `albedo x colour x intensity x NdotL / pi`. With
 * `intensity = pi x 3.75 x 2.484` that is
 * `albedo x colour x 3.75 x NdotL x 2.484`: Oolite's diffuse light times
 * `MULTIPLIER_LIGHTSRCRADIANCE` and the fragment's `MULITPLIER_PREEXPOSURE`
 * (`oolite-default-shader.fragment:33-35, 509`), which the tone map then
 * takes as its HDR input.
 *
 * This claims the diffuse scale, not equal BRDFs. r187 also multiplies the
 * direct diffuse by `(1 - F)` (F0 0.04, about 4 % at normal incidence), while
 * Oolite's hulls use Oren-Nayar at the material's gloss times
 * `kD = 1 - fresnel` with their own specular colour (FIDELITY E-243); and
 * Three's specular under this intensity is pi times Oolite's for the same lobe
 * (plan 22.3-10's E-234 records it).
 */
export const DISPLAY_SUN_INTENSITY =
  Math.PI * OOLITE_LIGHT_RADIANCE * OOLITE_PREEXPOSURE;

/**
 * The emissive scale: Oolite's pre-exposure on every hull's emission.
 *
 * Oolite adds the emission colour times the emission map into `totalColor`
 * (`oolite-default-shader.fragment:383-395`) and multiplies the whole fragment
 * by `MULITPLIER_PREEXPOSURE` (`:509`), the emission included. Three adds
 * `emissive x emissiveIntensity` (times the map) to the outgoing light before
 * the tone map, so the scale belongs on the intensity. The asset cache applies
 * it once to every loaded material (`applyEmissiveContract`), through
 * `src/render/emissive.ts`.
 */
export const DISPLAY_EMISSIVE_SCALE = OOLITE_PREEXPOSURE;

/**
 * The scene's one ambient intensity: the scale that carries Oolite's ambient
 * term and pre-exposure through Three's indirect diffuse (WORLD-24).
 *
 * Three r187 sums each `AmbientLight`'s `color x intensity` into
 * `ambientLightColor` (`WebGLLights.js:487-489`), takes it unchanged as the
 * irradiance (`getAmbientLightIrradiance`, `lights_pars_begin.glsl.js:48-54`)
 * and adds `irradiance * BRDF_Lambert( diffuseContribution )`, with
 * `BRDF_Lambert = albedo / pi` (`common.glsl.js:103-107`), in
 * `RE_IndirectDiffuse_Physical` (`lights_physical_pars_fragment.glsl.js:651`).
 * Its Lambert part is therefore `albedo x colour x intensity / pi`; with
 * `intensity = pi x 2.484` and the colour set to Oolite's ambient colour
 * (`ambientColourFor`, `src/render/lighting.ts`) it is
 * `albedo x ambientColour x 2.484`: Oolite's `ambientColor * ambientLight`
 * (`oolite-default-shader.fragment:492`) times `MULITPLIER_PREEXPOSURE`
 * (`:509`). `MeshStandardMaterial` also multiplies the term by
 * `(1 - singleScattering - multiScattering)`, a few percent at F0 0.04, as the
 * direct term carries `(1 - F)`; the scale is the same claim as
 * `DISPLAY_SUN_INTENSITY`'s, a diffuse scale, not equal BRDFs. The texture
 * decode difference of FIDELITY E-228 applies to this term as to the lit one,
 * because both multiply the same decoded albedo.
 */
export const DISPLAY_AMBIENT_INTENSITY = Math.PI * OOLITE_PREEXPOSURE;

/**
 * The ambient light intensity that reproduces Oolite's `AMBIENT_LIGHT *
 * ambientColor` term.
 *
 * Three's ambient contribution is `albedo * intensity` (the `BRDF_Lambert`
 * `1/pi` cancels against the irradiance convolution's `pi`), while Oolite adds
 * `ambientColor * ambient_level`. Setting the intensity to `pi * ambient_level`
 * makes the displayed ambient exactly `albedo * ambient_level`: Lave's 0.1
 * becomes 0.314159. Out-of-range or non-finite levels are clamped, so a
 * corrupted record cannot produce a NaN intensity (V5).
 *
 * This white `pi x ambient_level` is not Oolite's ambient: Oolite mixes the
 * sky colour with the sun's diffuse light and scales the result by
 * `ambient_level x SKY_AMBIENT_ADJUSTMENT x (1 + c)^2` per channel
 * (`Universe.m:1937-1948`). Plan 22.3-10 replaces it with Oolite's formula
 * (`ambientColourFor`, `src/render/lighting.ts`).
 */
export function ambientIntensityFor(ambientLevel: number): number {
  return Math.PI * clamp(ambientLevel, 0, 1);
}

/**
 * The renderer fields the contract owns, kept structural so a Node test can
 * pass a plain object. `THREE.WebGLRenderer` satisfies it.
 */
export interface OutputContractTarget {
  outputColorSpace: string;
  toneMapping: ToneMapping;
  toneMappingExposure: number;
}

/**
 * Apply the one output contract: Oolite's final-pass tone map installed as
 * Three's `CustomToneMapping`, one sRGB encode, exposure 1.
 *
 * Called from `src/app/boot.ts` before the first scene compiles, and nowhere
 * else. Two bodies must never be lit under different exposure contracts, so
 * the chunk install and the renderer's three output fields are written
 * together here rather than scattered across callers (T-3-33). `chunks`
 * defaults to Three's global `ShaderChunk`, which the install mutates.
 *
 * `CustomToneMapping` ignores `toneMappingExposure`: the 1 written here is
 * documentation, not a tuning knob. Oolite's pre-exposure lives in the light
 * and emissive intensities, never in the exposure.
 */
export function applyOutputContract(
  target: OutputContractTarget,
  chunks: ToneMappingChunks = ShaderChunk,
): void {
  installOoliteToneMapping(chunks);
  target.outputColorSpace = SRGBColorSpace;
  target.toneMapping = CustomToneMapping;
  target.toneMappingExposure = 1;
}
