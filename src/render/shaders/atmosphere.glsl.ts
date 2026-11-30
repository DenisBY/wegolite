// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The High-quality atmosphere shell (PROJECT.md Key Decisions).
 *
 * A second sphere just above the planet, alpha-blended over it. It is the one
 * deliberate departure from Phase 3 D-02 ("one sphere, one material"), and it
 * exists only at `high` quality.
 *
 * The opacity and colour follow Oolite's own atmosphere shader,
 * `Resources/Shaders/oolite-default-atmosphere.fragment` (pinned 7437f22):
 *
 * - across the disc the haze is a Fresnel term, thin at the centre and dense
 *   toward the limb, which is what makes the planet read as a lit ball under
 *   air rather than a flat disc;
 * - past `cosThreshold` (the outermost ring of the shell) the opacity falls to
 *   zero and the colour turns to the authored air colour, which is the thin
 *   coloured rim;
 * - everything is scaled by the sun's angle on the shell, so the night side
 *   has no haze;
 * - the haze fades out as the camera comes within a few kilometres of the
 *   shell (`quant`), so it never pops when the camera crosses it.
 *
 * That shader is (c) 2009-2013 Jens Ayton and is distributed under the MIT
 * licence: "Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software and associated documentation files (the
 * "Software"), to deal in the Software without restriction, including without
 * limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to
 * whom the Software is furnished to do so, subject to the following
 * conditions: The above copyright notice and this permission notice shall be
 * included in all copies or substantial portions of the Software. THE SOFTWARE
 * IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
 * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
 * PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
 * WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
 * IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE."
 *
 * The light terms are Oolite's, line by line (Phase 22.3, WORLD-25): the
 * sun's diffuse colour `uSunDiffuse` times `ATMOSPHERE_LIGHT_RADIANCE` 1.035
 * (`:27, 30`), the `(0.85, 0.85, 1.0)` blue mix (`:66`), Oolite's quadratic
 * sun term `totalColor *= mix(totalColor, atmColor.rgb, ratio) * ...` (`:84-86`)
 * with the fresnel dot as `ATMOSPHERE_FRESNEL_GAIN x NdotL` (`fresnel` is the
 * grey `vec3(pow(...))` of `:70`, so `dot(normalize(fresnel), vec3(NdotL))` is
 * `sqrt(3) x NdotL`), the ambient colour `uAmbientColour x NdotL` (`:95`) and
 * the pre-exposure 1.0 (`:28, 98`). The sun diffuse and the ambient colour are
 * the ships' (`sceneLightingFor`), and the air colour is uploaded raw, as
 * Oolite binds `airColorAsVector` (`OOPlanetEntity.m:797-803`).
 *
 * The opacity is written into RGB before the tone map (rule P,
 * `src/render/exposure.ts`): RGB = colour x opacity, alpha = opacity, blended
 * ONE, ONE_MINUS_SRC_ALPHA, so the shell composes over the planet exactly as
 * Oolite's alpha blend does and the opacity is never applied after the tone
 * map.
 *
 * The Three log-depth chunks are load-bearing for the same reason as in the
 * planet shader: without them the shell would not depth-test correctly against
 * the station.
 */

/**
 * Oolite's atmosphere light radiance, `MULTIPLIER_LIGHTSRCRADIANCE`
 * (`oolite-default-atmosphere.fragment:27`).
 */
export const ATMOSPHERE_LIGHT_RADIANCE = 1.035;

/**
 * Oolite's fresnel gain on the atmosphere's sun term:
 * `dot(normalize(fresnel), vec3(NdotL))` with the grey `fresnel = vec3(f)`
 * (`oolite-default-atmosphere.fragment:70, 84-86`) is
 * `3 f NdotL / (sqrt(3) f) = sqrt(3) x NdotL`.
 */
export const ATMOSPHERE_FRESNEL_GAIN = Math.sqrt(3);

export const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec3 vNormalW;
varying vec3 vViewDirW;
varying float vCentreDistance;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  // The camera sits at the origin of camera-relative space.
  vViewDirW = normalize(-world.xyz);
  vCentreDistance = length(modelMatrix[3].xyz);
  gl_Position = projectionMatrix * viewMatrix * world;

  #include <logdepthbuf_vertex>
}
`;

export const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform vec3 uAirColor;
uniform vec3 uSunDir;
uniform float uAirColorMixRatio;
uniform float uAirDensity;
// The ships' light (src/render/lighting.ts, sceneLightingFor).
uniform vec3 uSunDiffuse;
uniform vec3 uAmbientColour;
uniform float uShellRadius;
uniform float uCosThreshold;
uniform float uRimExponent;

varying vec3 vNormalW;
varying vec3 vViewDirW;
varying float vCentreDistance;

// Oolite's constants ('oolite-default-atmosphere.fragment').
#define FRESNEL_EXPONENT 5.0
#define ATMOSPHERE_LIGHT_RADIANCE 1.035
#define ATMOSPHERE_FRESNEL_GAIN 1.7320508075688772
#define ATMOSPHERE_PREEXPOSURE 1.0
#define NEAR_FADE_START 3500.0
#define NEAR_FADE_LENGTH 2000.0

void main() {
  vec3 normal = normalize(vNormalW);
  vec3 eye = normalize(vViewDirW);
  float NdotV = clamp(dot(normal, eye), 0.0, 1.0);
  float NdotL = max(0.0, dot(normal, normalize(uSunDir)));

  // Fade the haze out as the camera approaches the shell.
  float quant = clamp(
    (vCentreDistance - (uShellRadius + NEAR_FADE_START)) / NEAR_FADE_LENGTH,
    0.0,
    1.0
  );

  float fresnel = pow(1.0 - NdotV * (1.0 - uAirDensity), FRESNEL_EXPONENT);
  float shape = NdotV > uCosThreshold
    ? pow(fresnel * uCosThreshold / max(NdotV, 0.0001), 0.8)
    : min(1.0, uAirDensity * 2.0) * pow(NdotV / uCosThreshold, uRimExponent);
  float opacity = clamp(
    quant * pow(max(0.01, NdotL), 0.203333) * shape,
    0.0,
    1.0
  );

  // The sun's diffuse light with a light blue mix (:30, 54, 66).
  vec3 color = uSunDiffuse * ATMOSPHERE_LIGHT_RADIANCE * vec3(0.85, 0.85, 1.0);
  // Oolite's quadratic sun term (:84-86), kept as Oolite writes it.
  color *= mix(color, uAirColor, uAirColorMixRatio)
    * ATMOSPHERE_FRESNEL_GAIN * NdotL;
  if (NdotV < uCosThreshold) {
    color = mix(uAirColor * NdotL, color, opacity);
  }
  // Ambient light and the pre-exposure (:95, 98).
  color += uAmbientColour * NdotL;
  color *= ATMOSPHERE_PREEXPOSURE;

  // Rule P: the opacity in RGB before the tone map (premultiplied).
  gl_FragColor = vec4(color * opacity, opacity);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <logdepthbuf_fragment>
}
`;
