// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's final-pass tone map as Three's `CustomToneMapping` body
 * (Phase 22.3, WORLD-22; FIDELITY E-226, E-227).
 *
 * `OOLITE_TONE_MAPPING_GLSL` is Oolite's `ACESFilm` with its `highlightsFixLMT`
 * (`oolite-final.fragment:187-212`, the 27 matrix numbers copied verbatim)
 * followed by Oolite's display encode `pow(x, 1 / 2.2)` (`:848`). Three applies
 * its own sRGB encode after the tone map (`<colorspace_fragment>` in every
 * material, `sRGBTransferOETF` in `WebGLOutput`'s output pass), so the function
 * returns Oolite's encoded value decoded with the IEC sRGB curve: Three's
 * encode then lands on exactly Oolite's `pow(aces, 1 / 2.2)` on both output
 * routes.
 *
 * **One chunk, two compilers.** Three r187 (three 0.187.0, the revision this
 * installer was written against) inlines `tonemapping_pars_fragment` into every
 * material program, compiled as GLSL ES 3.00 after `<common>`, and also into
 * `WebGLOutput`'s `RawShaderMaterial`, compiled as raw GLSL ES 1.00 with no
 * `<common>` before it (`gl_FragColor`, `texture2D`, `varying`). The function
 * is therefore self-contained: it uses only `const mat3`, `vec3`, `pow`,
 * `mix`, `step`, `clamp` and arithmetic, and by rule none of `<common>`'s
 * helpers (`saturate`, `pow2`, `PI`, `EPSILON`, `luminance`; the chunk itself
 * defines `saturate` under `#ifndef`, so the rule is conservative, not a claim
 * that `saturate` is unavailable) and no ES 3.00-only syntax (`texture(`,
 * `in`/`out` qualifiers, `#version`). `tests/render/tonemap.test.ts` pins this.
 *
 * **The one addition: the input is clamped at 65504** (the RGBA16F maximum,
 * code review WR-01). A mirror highlight on a gloss-1.0 hull can overflow the
 * half-float scene buffer; an infinite channel would otherwise reach the
 * `highlightsFixLMT` product, whose columns mix signs, as Inf - Inf = NaN, and
 * `clamp(NaN, ...)` is undefined (a dark stripe in the brightest glint). Every
 * finite half-float value is unchanged, so the curve is Oolite's wherever
 * Oolite's own is defined (FIDELITY E-226).
 *
 * `CustomToneMapping` does not read `toneMappingExposure`; Oolite's
 * pre-exposure 2.484 is carried by the light and emissive intensities instead
 * (`src/render/exposure.ts`).
 */

/** The marker the installer looks for, so a second install is a no-op. */
const MARKER = "OOLITE_ACES_FILM";

/**
 * The full text of the replacement `vec3 CustomToneMapping( vec3 color )`,
 * starting with the marker comment.
 */
export const OOLITE_TONE_MAPPING_GLSL = /* glsl */ `// ${MARKER}: Oolite's ACESFilm, highlightsFixLMT and pow(1/2.2) encode, oolite-final.fragment:187-212, 848 (7437f22)
vec3 CustomToneMapping( vec3 color ) {
	const mat3 m1 = mat3(
		0.59719, 0.07600, 0.02840,
		0.35458, 0.90834, 0.13383,
		0.04823, 0.01566, 0.83777
	);
	const mat3 m2 = mat3(
		1.60475, -0.10208, -0.00327,
		-0.53108, 1.10813, -0.07276,
		-0.07367, -0.00605, 1.07602
	);
	const mat3 highlightsFixLMT = mat3(
		0.9404372683, -0.0183068787, 0.0778696104,
		0.0083786969, 0.8286599939, 0.1629613092,
		0.0005471261, -0.0008833746, 1.0003362486
	);
	vec3 v = m1 * min( color, vec3( 65504.0 ) ) * highlightsFixLMT;
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	vec3 aces = clamp( m2 * ( a / b ), 0.0, 1.0 );
	vec3 g = pow( aces, vec3( 1.0 / 2.2 ) );
	return mix( pow( ( g + 0.055 ) / 1.055, vec3( 2.4 ) ), g / 12.92, step( g, vec3( 0.04045 ) ) );
}`;

/** Three r187's default body (`tonemapping_pars_fragment.glsl.js:199`). */
const R187_DEFAULT_CUSTOM_TONE_MAPPING =
  "vec3 CustomToneMapping( vec3 color ) { return color; }";

/** The chunk table the installer edits; Three's `ShaderChunk` satisfies it. */
export interface ToneMappingChunks {
  tonemapping_pars_fragment: string;
}

/**
 * Replace Three's default `CustomToneMapping` body with Oolite's, exactly once.
 *
 * Mutates the chunks object it is given: called with Three's global
 * `ShaderChunk` (as `applyOutputContract` does), every program compiled
 * afterwards in the same realm sees the replaced body, a Node test worker
 * included. Idempotent: a chunk that already carries the marker is left as it
 * is. Throws by name when the chunk has no r187 default body to replace, so a
 * Three upgrade cannot silently drop the tone map.
 */
export function installOoliteToneMapping(chunks: ToneMappingChunks): void {
  const text = chunks.tonemapping_pars_fragment;
  if (text.includes(MARKER)) return;
  const at = text.indexOf(R187_DEFAULT_CUSTOM_TONE_MAPPING);
  if (at < 0) {
    throw new Error(
      "Wegolite: three's tonemapping_pars_fragment has no default CustomToneMapping body; the Oolite tone map cannot be installed.",
    );
  }
  chunks.tonemapping_pars_fragment =
    text.slice(0, at) +
    OOLITE_TONE_MAPPING_GLSL +
    text.slice(at + R187_DEFAULT_CUSTOM_TONE_MAPPING.length);
}
