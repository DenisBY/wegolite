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
 * (Oolite's tone map, `exposure.ts`); neither is display-referred.
 *
 * They are one mesh, Oolite's own geometry (`calculateGLArrays`,
 * `OOSunEntity.m:438-547`, ported in `src/render/bodies/sun-corona.ts`): a
 * centre and five rings of 360 vertices on a billboard that faces the eye,
 * every ring of radius `r` pulled toward the eye by `r^2 / d`, so that the
 * corona bends toward an eye close to the sun. `d` is the camera's distance
 * from the sun's centre, never the ship's. The arrays are rewritten on every
 * frame that changes it or moves the noise.
 *
 * - The disc is the flat fan out to ring 0, opaque with blending off, in an
 *   unlit `MeshBasicMaterial` in Oolite's disc colour: the white-blended sun
 *   colour with three quarters of its saturation at full brightness, times
 *   `_sunBrightnessFactor` 80 (`OOSunEntity.m:103-110, 133`). It saturates to
 *   white under the tone map for every sun, as Oolite's does. It writes depth,
 *   which Oolite's does not.
 * - The corona is the four bands between the rings, additive, depth-write-off
 *   but depth-test-on, so it glows around the disc without punching through
 *   what lies in front. Colour and alpha are interpolated apart and multiplied
 *   per fragment, as Oolite's blend does, so colour x alpha reaches the tone
 *   map in RGB (rule P, `exposure.ts`).
 *
 * The noise on the rings moves in time as Oolite's does (`createCoronaShimmer`),
 * from a generator of this sun alone, seeded from the system's `random_seed`.
 * The same generator gives the outer corona its hue offset, one per sun.
 *
 * The body also owns Oolite's direct-vision glare
 * (`drawDirectVisionSunGlare`): a full-screen overlay in the disc colour,
 * built and documented in `src/render/bodies/sun-glare.ts` (FIDELITY E-245),
 * and its star glare (`drawStarGlare`), a second overlay of the same kind
 * (`src/render/bodies/star-glare.ts`).
 */

import * as THREE from "three";
import type { System } from "../../content/types.js";
import { createRanrot } from "../../sim/economy/ranrot.js";
import { LayoutError } from "../../sim/world/layout.js";
import { sunLightFor } from "../lighting.js";
import type { Rgb } from "../lighting.js";
import { fromHsb, toHsb } from "./nebulae.js";
import {
  CORONA_ACTIVITY,
  CORONA_BAND_INDEX_COUNT,
  CORONA_FAN_INDEX_COUNT,
  CORONA_RING_ALPHAS,
  billboardBasis,
  clamp01,
  coronaBoundingRadius,
  coronaIndex,
  coronaRanrotSeed,
  coronaWidth,
  createCandidateShimmer,
  createCoronaArrays,
  createCoronaShimmer,
  greenClamp,
  writeCoronaArrays,
} from "./sun-corona.js";
import type { CoronaInput, CoronaShimmerVariant } from "./sun-corona.js";
import { createStarGlareOverlay } from "./star-glare.js";
import { createSunGlareOverlay } from "./sun-glare.js";

/**
 * The GPU-facing sun: the disc and corona mesh, the two glare overlays and the
 * per-frame step.
 */
export interface SunBody {
  /** The disc (group 0) and the corona's bands (group 1) on one geometry. */
  readonly sun: THREE.Mesh;
  /**
   * Oolite's direct-vision glare (`src/render/bodies/sun-glare.ts`): one
   * full-screen triangle in the disc colour, hidden at alpha 0.
   */
  readonly glare: THREE.Mesh;
  /**
   * Oolite's star glare (`src/render/bodies/star-glare.ts`): one full-screen
   * triangle in the disc colour, hidden at alpha 0.
   */
  readonly starGlare: THREE.Mesh;
  /** The corona's outer radius in metres (`R * (1 + coronaWidth(corona_flare))`). */
  readonly coronaRadius: number;
  /** The system's `corona_flare`, which sets the star glare's altitude. */
  readonly coronaFlare: number;
  /**
   * Turn the mesh to the camera, move the shimmer to the clock's reading and
   * shape the mesh for the camera's distance. The mesh must already be placed
   * for this frame, and `seconds` stands still only while the game is paused
   * (`sync.ts`).
   */
  update(seconds: number, camera: THREE.Camera): void;
  /** Set the glare's alpha for the next drawn frame (`sunGlareAlpha`). */
  setGlare(alpha: number): void;
  /** The glare overlay's current alpha, the value the next drawn frame uses, 0 while hidden. */
  readonly glareAlpha: number;
  /** Set the star glare's alpha for the next drawn frame (`starGlareAlpha`). */
  setStarGlare(alpha: number): void;
  /** The star glare's current alpha, the value the next drawn frame uses, 0 while hidden. */
  readonly starGlareAlpha: number;
  dispose(): void;
}

/**
 * `_sunBrightnessFactor` (`OOSunEntity.m:133`, the `sbf` default): Oolite's
 * disc and corona colours are unclamped HDR values, this many times the
 * colour's own components.
 */
export const SUN_BRIGHTNESS_FACTOR = 80;

/** The disc's saturation factor (`OOSunEntity.m:104`). */
const DISC_SATURATION_FACTOR = 0.75;

/** The outer corona's brightness factor (`OOSunEntity.m:117`). */
const OUTER_CORONA_BRIGHTNESS_FACTOR = 0.75;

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
 * Oolite's outer corona colour (`OOSunEntity.m:114-118`): the blended sun
 * colour, its hue offset by `hueOffsetDegrees`, at its own saturation and three
 * quarters of its brightness, times `SUN_BRIGHTNESS_FACTOR`. Lave's is
 * (60, 60, 60).
 *
 * The hue offset is what Oolite calls `hue_drift * 3`, a fraction of the
 * colour wheel there (`CoronaShimmer.hueOffsetDegrees` in degrees here). A hue
 * past 360 degrees comes round to the start of the wheel: `colorWithHue:`
 * multiplies the fraction by 360 and takes it modulo 360 (`OOColor.m:40-60,
 * 100-105`), as `fromHsb` does. A grey sun has no hue to offset.
 */
export function sunOuterCoronaColour(
  sunColor: readonly number[],
  hueOffsetDegrees = 0,
): Rgb {
  const [hue, saturation, brightness] = blendedHsb(sunColor);
  return times(
    fromHsb(
      hue + hueOffsetDegrees,
      clamp01(saturation),
      brightness * OUTER_CORONA_BRIGHTNESS_FACTOR,
    ),
    SUN_BRIGHTNESS_FACTOR,
  );
}

/**
 * The corona's colour x alpha at a radius, in sun radii, divided by
 * `SUN_BRIGHTNESS_FACTOR` (so the values stay in [0, 1]);
 * `SUN_BRIGHTNESS_FACTOR x SUN_CORONA_ALPHA_FACTOR` restores Oolite's scale.
 * This is the model the arrays equal when the noise is held at its mean
 * (`tests/render/sun-corona.test.ts`); nothing draws from it, and the fit to
 * the captures at 7 sun radii reads the drawn arrays' own time mean instead.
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
 *   clamp of rings 1 to 4 applied to that mean colour, where the drawn arrays
 *   clamp each vertex's own colour. `hueOffsetDegrees` is the outer corona
 *   colour's (`sunOuterCoronaColour`), so it turns rings 2 and 3 only;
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
  hueOffsetDegrees = 0,
): (radiusOverSunRadius: number) => Rgb {
  const b = clamp01(coronaHues);
  const w = coronaWidth(coronaFlare);
  const disc = times(sunDiscColour(sunColor), 1 / SUN_BRIGHTNESS_FACTOR);
  const outer = times(
    sunOuterCoronaColour(sunColor, hueOffsetDegrees),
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
        (CORONA_RING_ALPHAS[j] ?? 0) * (1 - t) +
        (CORONA_RING_ALPHAS[j + 1] ?? 0) * t;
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
 * The bands' vertex shader: colour and alpha travel as separate varyings,
 * because Oolite's smooth-shaded RGBA vertices are interpolated per component
 * and multiplied only when blended.
 */
export const CORONA_BAND_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute vec3 aColour;
attribute float aAlpha;

varying vec3 vColour;
varying float vAlpha;

void main() {
  vColour = aColour;
  vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  #include <logdepthbuf_vertex>
}
`;

/**
 * The bands' fragment shader: colour x alpha in RGB before the tone map (rule P
 * of `exposure.ts`), through both output chunks. With the material's ONE, ONE
 * blend this is Oolite's `GL_SRC_ALPHA, GL_ONE`.
 */
export const CORONA_BAND_FRAGMENT_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

varying vec3 vColour;
varying float vAlpha;

void main() {
  gl_FragColor = vec4(vColour * vAlpha, vAlpha);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <logdepthbuf_fragment>
}
`;

let selectedShimmerVariant: CoronaShimmerVariant = "oolite";

/**
 * Choose the shimmer of the suns built from now on (temporary, D-03, removed by
 * plan 28-07). Oolite's unless `?test=1&shimmer=candidate` asks otherwise.
 */
export function selectCoronaShimmerVariant(
  variant: CoronaShimmerVariant,
): void {
  selectedShimmerVariant = variant;
}

/** The shimmer the next sun is built with (temporary, D-03, removed by plan 28-07). */
export function selectedCoronaShimmerVariant(): CoronaShimmerVariant {
  return selectedShimmerVariant;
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

  const bandMaterial = new THREE.ShaderMaterial({
    name: "sun-corona",
    vertexShader: CORONA_BAND_VERTEX_SHADER,
    fragmentShader: CORONA_BAND_FRAGMENT_SHADER,
    // Three applies `blending` only to transparent materials.
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: true,
    // Oolite draws the bands unculled; one pass, not back faces then front.
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: true,
  });

  const arrays = createCoronaArrays();
  const attributes = {
    position: new THREE.BufferAttribute(arrays.position, 3),
    aColour: new THREE.BufferAttribute(arrays.colour, 3),
    aAlpha: new THREE.BufferAttribute(arrays.alpha, 1),
  };
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(attributes)) {
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }
  geometry.setIndex(new THREE.BufferAttribute(coronaIndex(), 1));
  geometry.addGroup(0, CORONA_FAN_INDEX_COUNT, 0);
  geometry.addGroup(CORONA_FAN_INDEX_COUNT, CORONA_BAND_INDEX_COUNT, 1);
  const bound = new THREE.Sphere(new THREE.Vector3(), 0);
  geometry.boundingSphere = bound;

  const sun = new THREE.Mesh(geometry, [discMaterial, bandMaterial]);
  sun.name = "sun";

  const coronaRadius = sunRadius * (1 + coronaWidth(system.corona_flare));
  const createShimmer =
    selectedShimmerVariant === "candidate"
      ? createCandidateShimmer
      : createCoronaShimmer;
  const shimmer = createShimmer({
    random: createRanrot(coronaRanrotSeed(system.random_seed)),
    coronaShimmer: system.corona_shimmer,
    coronaHues: system.corona_hues,
  });
  const coronaInput: CoronaInput = {
    sunRadius,
    coronaFlare: system.corona_flare,
    discColour,
    outerCoronaColour: sunOuterCoronaColour(sunColor, shimmer.hueOffsetDegrees),
    blending: shimmer.blending,
    rvalue: shimmer.rvalue,
    get stage(): number {
      return shimmer.stage;
    },
  };

  // Oolite draws both glares in the disc colour (`OOSunEntity.m:570, 600`).
  const glare = createSunGlareOverlay(discColour);
  const starGlare = createStarGlareOverlay(discColour);

  const eye = new THREE.Vector3();
  const sunFromEye = new THREE.Vector3();
  const axes = {
    v1: new THREE.Vector3(),
    v2: new THREE.Vector3(),
    v0: new THREE.Vector3(),
  };
  const turn = new THREE.Matrix4();
  let lastDistanceSquared = Number.NaN;

  return {
    sun,
    glare: glare.mesh,
    starGlare: starGlare.mesh,
    coronaRadius,
    coronaFlare: system.corona_flare,
    setGlare(alpha: number): void {
      glare.set(alpha);
    },
    get glareAlpha(): number {
      return glare.alpha;
    },
    setStarGlare(alpha: number): void {
      starGlare.set(alpha);
    },
    get starGlareAlpha(): number {
      return starGlare.alpha;
    },
    update(seconds: number, camera: THREE.Camera): void {
      // The camera sits at the origin in this renderer (`sync.ts`), so this is
      // the position the mesh was placed at; subtracting the eye keeps it right
      // for any camera. The mesh itself is never moved here.
      camera.getWorldPosition(eye);
      sun.getWorldPosition(sunFromEye).sub(eye);

      // Oolite's billboard (`OOMatrixForBillboard`, `OOSunEntity.m:243`) faces
      // the eye, not the screen, so the rings keep their angular size on every
      // side of a sun away from the screen centre.
      billboardBasis(sunFromEye, axes);
      turn.makeBasis(axes.v1, axes.v2, axes.v0);
      sun.quaternion.setFromRotationMatrix(turn);

      const shimmered = shimmer.step(seconds);
      const distanceSquared = sunFromEye.lengthSq();
      if (!shimmered && distanceSquared === lastDistanceSquared) return;
      lastDistanceSquared = distanceSquared;

      const distance = Math.sqrt(distanceSquared);
      writeCoronaArrays(coronaInput, distance, arrays);
      attributes.position.needsUpdate = true;
      attributes.aColour.needsUpdate = true;
      attributes.aAlpha.needsUpdate = true;
      bound.radius = coronaBoundingRadius(
        sunRadius,
        system.corona_flare,
        distance,
      );
    },
    dispose(): void {
      geometry.dispose();
      discMaterial.dispose();
      bandMaterial.dispose();
      glare.dispose();
      starGlare.dispose();
    },
  };
}
