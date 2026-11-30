// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's sun light and ambient light, as pure formulas (WORLD-23, WORLD-24).
 *
 * Oolite lights every ship with one light source, `GL_LIGHT1`, whose diffuse
 * and specular colours come from the system's `sun_color`, and with an ambient
 * colour (`gl_LightModel.ambient`) mixed from the sky colour and the sun's
 * diffuse colour. This module reproduces both from the compiled system record,
 * so the scene and the reference models read the same light. It imports
 * nothing from Three and nothing from `exposure.ts`: the measured decision
 * record of plan 22.3-05 depends on these formulas, and a live project
 * constant must not be able to change that record.
 *
 * Every number here is a colour in Oolite's light units (white sun: diffuse 1,
 * specular 1). The shader's radiance multiplier 3.75 and pre-exposure 2.484
 * are applied downstream, not here.
 */

/** A linear RGB triple. */
export type Rgb = readonly [number, number, number];

/**
 * The fraction of white blended into `sun_color` before it lights anything:
 * `sun_color = [sun_color blendedColorWithFraction:0.3 ofColor:white]`
 * (`OOSunEntity.m:70`).
 */
export const SUN_WHITE_BLEND = 0.3;

/**
 * The sun's weight in the ambient mix; the sky colour takes the rest
 * (`#define SUN_AMBIENT_INFLUENCE 0.75`, `Universe.m:280`).
 */
export const SUN_AMBIENT_INFLUENCE = 0.75;

/**
 * How dark the default ambient level of 1.0 is
 * (`#define SKY_AMBIENT_ADJUSTMENT 0.0625`, `Universe.m:282`).
 */
export const SKY_AMBIENT_ADJUSTMENT = 0.0625;

/**
 * The upper clamp of the ambient level:
 * `ambientLightLevel = OOClamp_0_max_f(newValue, 10.0f)` (`Universe.m:1866-1872`).
 */
const AMBIENT_LEVEL_MAX = 10;

/**
 * One colour component, guarded: clamped to [0, 1], and a non-finite value
 * becomes 1, the neutral (white) sun. Every compiled system's `sun_color` is
 * already in range (the lighting test checks all 2,048), so the guard only
 * keeps a corrupt record from producing a NaN light.
 */
function component(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 1;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** The first three components of an authored colour, guarded. */
function colour3(colour: readonly number[]): Rgb {
  return [component(colour[0]), component(colour[1]), component(colour[2])];
}

/**
 * The ambient level, guarded: clamped to [0, 10] as `setAmbientLightLevel:`
 * does (`Universe.m:1866-1872`), and a non-finite level becomes 0.
 */
function ambientLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  if (level <= 0) return 0;
  if (level >= AMBIENT_LEVEL_MAX) return AMBIENT_LEVEL_MAX;
  return level;
}

/**
 * The sun's light colours from its authored `sun_color` (RGB or RGBA; alpha is
 * ignored).
 *
 * Oolite first blends 30 % white into the colour (`OOSunEntity.m:70`), then
 * uses the blended colour as the specular light and its paler mix with white
 * as the diffuse light (`OOSunEntity.m:90-97`):
 *
 * ```objc
 * sun_diffuse[0] = 0.5f * (1.0f + r); // paler
 * sun_specular[0] = r;
 * ```
 *
 * so per channel `specular = 0.7 c + 0.3` and `diffuse = 0.5 (1 + specular)`.
 */
export function sunLightFor(sunColor: readonly number[]): {
  diffuse: Rgb;
  specular: Rgb;
} {
  const c = colour3(sunColor);
  const specular: Rgb = [
    (1 - SUN_WHITE_BLEND) * c[0] + SUN_WHITE_BLEND,
    (1 - SUN_WHITE_BLEND) * c[1] + SUN_WHITE_BLEND,
    (1 - SUN_WHITE_BLEND) * c[2] + SUN_WHITE_BLEND,
  ];
  const diffuse: Rgb = [
    0.5 * (1 + specular[0]),
    0.5 * (1 + specular[1]),
    0.5 * (1 + specular[2]),
  ];
  return { diffuse, specular };
}

/**
 * Oolite's ambient light colour (`gl_LightModel.ambient`, the shader's
 * `ambientLight`), `Universe.m:1937-1948`:
 *
 * ```objc
 * r = r * (1.0 - SUN_AMBIENT_INFLUENCE) + sun_diffuse[0] * SUN_AMBIENT_INFLUENCE;
 * stars_ambient[0] = ambient_level * SKY_AMBIENT_ADJUSTMENT * (1.0 + r) * (1.0 + r);
 * ```
 *
 * `skyColour` is the sky's colour, which `SkyEntity.m:72` reads from the raw
 * authored `sun_color` (not the white-blended one); `sunDiffuse` is
 * `sunLightFor(sunColor).diffuse`; `ambientLevel` is the system's
 * `ambient_level`. Per channel: `level x 0.0625 x (1 + k)^2` with
 * `k = 0.25 sky + 0.75 diffuse`.
 */
export function ambientColourFor(
  skyColour: readonly number[],
  sunDiffuse: Rgb,
  ambientLevelValue: number,
): Rgb {
  const sky = colour3(skyColour);
  const diffuse = colour3(sunDiffuse);
  const level = ambientLevel(ambientLevelValue);
  const channel = (index: 0 | 1 | 2): number => {
    const k =
      sky[index] * (1 - SUN_AMBIENT_INFLUENCE) +
      diffuse[index] * SUN_AMBIENT_INFLUENCE;
    return level * SKY_AMBIENT_ADJUSTMENT * (1 + k) * (1 + k);
  };
  return [channel(0), channel(1), channel(2)];
}

/** The light values of one system's scene, in Oolite's light units. */
export interface SceneLighting {
  /** The sun light's diffuse colour, `sunLightFor(sun_color).diffuse`. */
  readonly sunDiffuse: Rgb;
  /**
   * The sun light's specular colour, `sunLightFor(sun_color).specular` (the
   * white-blended sun colour). One `THREE.DirectionalLight` has one colour, the
   * diffuse; under plan 22.3-05's decision S2 the specular tint hook
   * (`src/render/specular-tint.ts`) reads this field to give the direct
   * specular Oolite's specular colour. Under S1 no scene code would read it.
   */
  readonly sunSpecular: Rgb;
  /** The ambient light colour, `ambientColourFor` with the raw sky colour. */
  readonly ambient: Rgb;
}

/**
 * The scene's light values for a system, from its compiled `sun_color` and
 * `ambient_level` (WORLD-23, WORLD-24).
 *
 * The sky colour that enters the ambient mix is the raw authored `sun_color`
 * (`SkyEntity.m:72`), not the white-blended one; this function only composes
 * `sunLightFor` and `ambientColourFor`, whose guards keep a corrupt record
 * from producing a non-finite light (T-22.3-18).
 */
export function sceneLightingFor(
  sunColor: readonly number[],
  ambientLevelValue: number,
): SceneLighting {
  const { diffuse, specular } = sunLightFor(sunColor);
  return {
    sunDiffuse: diffuse,
    sunSpecular: specular,
    ambient: ambientColourFor(sunColor, diffuse, ambientLevelValue),
  };
}
