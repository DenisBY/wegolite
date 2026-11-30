// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The sun disc and its corona (WORLD-03, D-03, Fidelity correction 4; Phase
 * 22.3, WORLD-22).
 *
 * The `corona_*` names are misleading and are read exactly as Oolite reads
 * them:
 *
 * - `corona_flare` sets the **outer radius**: `R * (1 + 8 * flare)`, which is
 *   1.2282R for Lave — a thin rim, not a 3-4R halo; Oolite raises a flare
 *   below 0.01 to 0.01 (`coronaWidth`);
 * - `corona_hues` is Oolite's `corona_blending` (`OOSunEntity.m:140`): it
 *   scales the noise term of the ring colours and radii, whose time means
 *   this module ports;
 * - `corona_shimmer` is an animation **speed**, not an intensity.
 *
 * Both parts take Oolite's HDR values and go through the one output contract
 * (Oolite's tone map, `exposure.ts`); neither is display-referred. The disc is
 * an unlit `MeshBasicMaterial` sphere in Oolite's disc colour, the white-blended
 * sun colour with three quarters of its saturation at full brightness, times
 * `_sunBrightnessFactor` 80 (`OOSunEntity.m:103-110, 133`); it saturates to
 * white under the tone map for every sun, as Oolite's does. The corona is a
 * plane through the sun's centre that faces the eye, as Oolite's billboard
 * does (`OOMatrixForBillboard`, `OOSunEntity.m:243`), carrying Oolite's ring
 * table: one ring set of four bands, as `drawTranslucentParts` draws it
 * (`OOSunEntity.m:427-433`), with Oolite's five ring radii and ring colours
 * at their time means (`calculateGLArrays`, `:438-545`), written into a
 * `DataTexture` and scaled by `80 x _sunCoronaAlphaFactor` (0.4) as the
 * material colour, additive, so the colour x alpha of each ring reaches the
 * tone map in RGB (rule P, `exposure.ts`). The per-vertex noise around those
 * means, its drift in time (the shimmer) and the random hue drift are not
 * ported, and neither is Oolite's pull of each ring of radius `r` toward the
 * eye by `r^2 / d` (`:481-487`), which widens Oolite's rings seen from close
 * by; the plane stays flat (FIDELITY E-230). The corona is depth-write-off
 * but depth-test-on, so it glows around the disc without punching through it.
 * Both use built-in materials, which keeps the logarithmic-depth contract for
 * free. The body also owns Oolite's direct-vision glare
 * (`drawDirectVisionSunGlare`): a full-screen overlay in the disc colour,
 * built and documented in `src/render/bodies/sun-glare.ts` (FIDELITY E-245).
 */

import * as THREE from "three";
import type { System } from "../../content/types.js";
import { LayoutError } from "../../sim/world/layout.js";
import { linearToSrgb } from "../color.js";
import { sunLightFor } from "../lighting.js";
import type { Rgb } from "../lighting.js";
import { fromHsb, toHsb } from "./nebulae.js";
import { createSunGlareOverlay } from "./sun-glare.js";

/**
 * The GPU-facing sun: the disc, the corona plane, the direct-vision glare
 * overlay and the per-frame step.
 */
export interface SunBody {
  readonly sun: THREE.Mesh;
  readonly corona: THREE.Mesh;
  /**
   * Oolite's direct-vision glare (`src/render/bodies/sun-glare.ts`): one
   * full-screen triangle in the disc colour, hidden at alpha 0.
   */
  readonly glare: THREE.Mesh;
  /** The corona's outer radius in metres (`R * (1 + coronaWidth(corona_flare))`). */
  readonly coronaRadius: number;
  update(elapsedSeconds: number, camera: THREE.Camera): void;
  /** Set the glare's alpha for the next drawn frame (`sunGlareAlpha`). */
  setGlare(alpha: number): void;
  /** The glare overlay's current alpha, the value the next drawn frame uses, 0 while hidden. */
  readonly glareAlpha: number;
  dispose(): void;
}

/**
 * `_sunBrightnessFactor` (`OOSunEntity.m:133`, the `sbf` default): Oolite's
 * disc and corona colours are unclamped HDR values, this many times the
 * colour's own components.
 */
export const SUN_BRIGHTNESS_FACTOR = 80;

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

/** Texels per side of the corona texture. */
export const CORONA_TEXTURE_SIZE = 256;

/** Oolite's ring alphas before `_sunCoronaAlphaFactor` (`OOSunEntity.m:501-529`). */
const RING_ALPHAS = [1, 0.95, 0.6, 0.1, 0] as const;

/** The disc's saturation factor (`OOSunEntity.m:104`). */
const DISC_SATURATION_FACTOR = 0.75;

/** The outer corona's brightness factor (`OOSunEntity.m:117`). */
const OUTER_CORONA_BRIGHTNESS_FACTOR = 0.75;

/**
 * The smallest `corona_flare` Oolite draws: `setRadius:andCorona:` raises a
 * smaller one to 0.01 (`OOSunEntity.m:672-674`).
 */
export const CORONA_FLARE_MIN = 0.01;

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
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

function times(colour: Rgb, factor: number): Rgb {
  return [colour[0] * factor, colour[1] * factor, colour[2] * factor];
}

/**
 * Hue, saturation and brightness of the sun colour after Oolite's 30 % white
 * blend (`OOSunEntity.m:70-72`). The blend is `sunLightFor`'s specular colour,
 * `(1 - SUN_WHITE_BLEND) x c + SUN_WHITE_BLEND`, whose guard (a non-finite
 * component becomes 1, the range is [0, 1]) keeps a corrupted `sun_color`
 * from reaching the tone map as NaN (T-22.3-16).
 */
function blendedHsb(
  sunColor: readonly number[],
): readonly [number, number, number] {
  const blended = sunLightFor(sunColor).specular;
  return toHsb(blended[0], blended[1], blended[2]);
}

/**
 * Oolite's sun disc colour (`OOSunEntity.m:103-108`): the blended sun colour
 * with its saturation times 0.75 and brightness 1, times
 * `SUN_BRIGHTNESS_FACTOR`. Linear working-space HDR values, not display
 * bytes: Lave's is (80, 80, 80).
 */
export function sunDiscColour(sunColor: readonly number[]): Rgb {
  const [hue, saturation] = blendedHsb(sunColor);
  return times(
    fromHsb(hue, saturation * DISC_SATURATION_FACTOR, 1),
    SUN_BRIGHTNESS_FACTOR,
  );
}

/**
 * Oolite's outer corona colour (`OOSunEntity.m:114-118`) without its random
 * hue drift: the blended sun colour at its own saturation and three quarters
 * of its brightness, times `SUN_BRIGHTNESS_FACTOR`. Lave's is (60, 60, 60).
 */
export function sunOuterCoronaColour(sunColor: readonly number[]): Rgb {
  const [hue, saturation, brightness] = blendedHsb(sunColor);
  return times(
    fromHsb(
      hue,
      clamp01(saturation),
      brightness * OUTER_CORONA_BRIGHTNESS_FACTOR,
    ),
    SUN_BRIGHTNESS_FACTOR,
  );
}

/**
 * Oolite's green clamp of rings 1 to 4 (`OOSunEntity.m:537-539`): a colour
 * whose green is above both red and blue takes the larger of the two as its
 * green. Applied here to the mean ring colour, not per vertex.
 */
function greenClamp(colour: Rgb): Rgb {
  const [r, g, b] = colour;
  return g > b && g > r ? [r, Math.max(r, b), b] : colour;
}

/**
 * The corona's colour x alpha at a radius, in sun radii, divided by
 * `SUN_BRIGHTNESS_FACTOR` (so the values stay in [0, 1]); the material
 * colour `SUN_BRIGHTNESS_FACTOR x SUN_CORONA_ALPHA_FACTOR` restores Oolite's
 * scale.
 *
 * Oolite's ring table (`OOSunEntity.m:459-545`) at its time means, with
 * `b = clamp(corona_hues, 0, 1)` and the corona width `w = coronaWidth(flare)`
 * sun radii:
 *
 * - ring radii `1`, `(1 + w/15)(1 + 0.02 b)`, `(1 + w/3)(1 + 0.01 b)`,
 *   `(1 + w/1.5)(1 + 0.02 b / 3)` and `1 + w`: the radius noise `rm` of
 *   rings 1 to 3 has the mean `1 + 0.02 b / j` (`:476-480`; `rvalue` is
 *   uniform on [0, 1), `:155`);
 * - ring colours: the disc colour (rings 0 and 1), the outer corona colour
 *   (rings 2 and 3) and black (ring 4), rings 1 to 3 times
 *   `CORONA_ACTIVITY[j - 1] + 0.5 b x CORONA_ACTIVITY[j + 3]`, with the green
 *   clamp of rings 1 to 4 applied to that mean colour;
 * - ring alphas 1, 0.95, 0.6, 0.1 and 0 (`:501-529`).
 *
 * Between consecutive rings the colour and the alpha are each interpolated
 * linearly and multiplied, as Oolite's smooth-shaded RGBA ring vertices add
 * `lerp(colour) x lerp(alpha)` under `GL_SRC_ALPHA, GL_ONE`. The profile is 0
 * inside one sun radius (the opaque disc covers it) and beyond `1 + w`. With
 * Oolite's lower bound on the flare (`coronaWidth`) the mean rings are in
 * radial order for every `corona_hues` in [0, 1].
 */
export function coronaProfile(
  sunColor: readonly number[],
  coronaFlare: number,
  coronaHues: number,
): (radiusOverSunRadius: number) => Rgb {
  const b = clamp01(coronaHues);
  const w = coronaWidth(coronaFlare);
  const disc = times(sunDiscColour(sunColor), 1 / SUN_BRIGHTNESS_FACTOR);
  const outer = times(
    sunOuterCoronaColour(sunColor),
    1 / SUN_BRIGHTNESS_FACTOR,
  );
  const factor = (j: 1 | 2 | 3): number =>
    (CORONA_ACTIVITY[j - 1] ?? 0) + 0.5 * b * (CORONA_ACTIVITY[j + 3] ?? 0);

  const radii = [
    1,
    (1 + w / 15) * (1 + 0.02 * b),
    (1 + w / 3) * (1 + 0.01 * b),
    (1 + w / 1.5) * (1 + (0.02 * b) / 3),
    1 + w,
  ] as const;
  const colours: readonly Rgb[] = [
    disc,
    greenClamp(times(disc, factor(1))),
    greenClamp(times(outer, factor(2))),
    greenClamp(times(outer, factor(3))),
    [0, 0, 0],
  ];
  const outerEdge = radii[4];

  return (radius: number): Rgb => {
    if (!(radius >= 1) || radius > outerEdge) return [0, 0, 0];
    for (let j = 0; j < 4; j += 1) {
      const r0 = radii[j] ?? 0;
      const r1 = radii[j + 1] ?? 0;
      if (r1 <= r0 || radius < r0 || radius > r1) continue;
      const t = (radius - r0) / (r1 - r0);
      const c0 = colours[j] ?? [0, 0, 0];
      const c1 = colours[j + 1] ?? [0, 0, 0];
      const alpha =
        (RING_ALPHAS[j] ?? 0) * (1 - t) + (RING_ALPHAS[j + 1] ?? 0) * t;
      return [
        (c0[0] * (1 - t) + c1[0] * t) * alpha,
        (c0[1] * (1 - t) + c1[1] * t) * alpha,
        (c0[2] * (1 - t) + c1[2] * t) * alpha,
      ];
    }
    return [0, 0, 0];
  };
}

/**
 * The corona texture: `CORONA_TEXTURE_SIZE` square RGBA bytes over the corona
 * plane, whose half-side is the corona radius `1 + w` sun radii. Each texel
 * holds `255 x linearToSrgb(profile(r))` at its centre's radius, alpha 255;
 * the texels inside one sun radius take the ring-0 value, so linear filtering
 * cannot darken a strip just outside the disc (the disc covers them). The
 * bytes are sRGB-encoded so the dark end keeps fine steps under the tone
 * map's toe; `SRGBColorSpace` samples them back to linear.
 */
function createCoronaTexture(
  profile: (radiusOverSunRadius: number) => Rgb,
  halfSideSunRadii: number,
): THREE.DataTexture {
  const size = CORONA_TEXTURE_SIZE;
  const data = new Uint8Array(size * size * 4);
  const inner = profile(1);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (((x + 0.5) / size) * 2 - 1) * halfSideSunRadii;
      const v = (((y + 0.5) / size) * 2 - 1) * halfSideSunRadii;
      const radius = Math.hypot(u, v);
      const value = radius < 1 ? inner : profile(radius);
      const index = (y * size + x) * 4;
      data[index] = Math.round(255 * linearToSrgb(value[0]));
      data[index + 1] = Math.round(255 * linearToSrgb(value[1]));
      data[index + 2] = Math.round(255 * linearToSrgb(value[2]));
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Build the sun body.
 *
 * @throws {LayoutError} when `sunRadius` is not a positive finite number.
 */
export function createSun(
  system: System,
  sunRadius: number,
  sunColor: readonly [number, number, number, number],
): SunBody {
  if (!Number.isFinite(sunRadius) || sunRadius <= 0) {
    throw new LayoutError(
      `Wegolite: the sun radius must be positive and finite (received ${String(sunRadius)}).`,
    );
  }

  const discColour = sunDiscColour(sunColor);
  const discMaterial = new THREE.MeshBasicMaterial({ toneMapped: true });
  discMaterial.color.setRGB(
    discColour[0],
    discColour[1],
    discColour[2],
    THREE.LinearSRGBColorSpace,
  );
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(sunRadius, 64, 32),
    discMaterial,
  );
  sun.name = "sun";

  const coronaRadius = sunRadius * (1 + coronaWidth(system.corona_flare));
  const texture = createCoronaTexture(
    coronaProfile(sunColor, system.corona_flare, system.corona_hues),
    coronaRadius / sunRadius,
  );
  const coronaScale = SUN_BRIGHTNESS_FACTOR * SUN_CORONA_ALPHA_FACTOR;
  const coronaMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    // Three applies `blending` only to transparent materials.
    transparent: true,
    blending: THREE.AdditiveBlending,
    opacity: 1,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    side: THREE.DoubleSide,
  });
  coronaMaterial.color.setRGB(
    coronaScale,
    coronaScale,
    coronaScale,
    THREE.LinearSRGBColorSpace,
  );
  const corona = new THREE.Mesh(
    new THREE.PlaneGeometry(coronaRadius * 2, coronaRadius * 2),
    coronaMaterial,
  );
  corona.name = "sun-corona";

  // Oolite's glare is drawn in the disc colour (`OOSunEntity.m:570`).
  const glare = createSunGlareOverlay(discColour);

  const eye = new THREE.Vector3();

  return {
    sun,
    corona,
    glare: glare.mesh,
    coronaRadius,
    setGlare(alpha: number): void {
      glare.set(alpha);
    },
    get glareAlpha(): number {
      return glare.alpha;
    },
    update(_elapsedSeconds: number, camera: THREE.Camera): void {
      // Oolite's corona is a billboard that faces the eye
      // (`OOMatrixForBillboard(position, viewpointPosition)`,
      // `OOSunEntity.m:243`): its plane is perpendicular to the eye-to-sun
      // line, not to the view axis, so the rings keep their angular size on
      // every side of a sun away from the screen centre. A plane parallel to
      // the screen is foreshortened on the sun's outward side, where the
      // sphere's limb then hides the inner rings. The corona must already be
      // placed for this frame.
      camera.getWorldPosition(eye);
      corona.lookAt(eye);
    },
    dispose(): void {
      sun.geometry.dispose();
      discMaterial.dispose();
      corona.geometry.dispose();
      coronaMaterial.dispose();
      texture.dispose();
      glare.dispose();
    },
  };
}
