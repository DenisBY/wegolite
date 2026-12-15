// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's star glare (`drawStarGlare`, `OOSunEntity.m:584-614`; Phase 28,
 * WORLD-29): a full-screen wash in the sun's disc colour that rises as the eye
 * drops toward the sun's surface, whichever way the eye looks.
 *
 * Oolite draws it right after the direct-vision glare, in the same overlay
 * state and shape (`Universe.m:4663-4664`), so it is a second instance of that
 * overlay (`src/render/bodies/sun-glare.ts`).
 */

import type { Rgb } from "../lighting.js";
import { SUN_CORONA_ALPHA_FACTOR, coronaWidth } from "./sun-corona.js";
import { createSunGlareOverlay } from "./sun-glare.js";
import type { SunGlareOverlay } from "./sun-glare.js";

/**
 * `SUN_GLARE_CORONA_FACTOR` (`OOSunEntity.h:36-46`), the value Oolite takes
 * with its direct-vision glare on: the star glare starts at the corona's width
 * divided by this, 0.456 sun radii above Lave's sun.
 */
export const SUN_GLARE_CORONA_FACTOR = 0.5;

/** The star glare is drawn last of the scene, after the direct-vision glare. */
export const STAR_GLARE_RENDER_ORDER = Number.MAX_SAFE_INTEGER;

/** What the star glare reads on one frame. */
export interface StarGlareInput {
  /** The camera's distance from the sun's centre in metres (`cam_zero_distance`). */
  readonly cameraDistance: number;
  /** The sun's radius in metres. */
  readonly sunRadius: number;
  /** The system's `corona_flare`; `coronaWidth` applies Oolite's lower bound. */
  readonly coronaFlare: number;
}

/**
 * Oolite's star-glare alpha (`OOSunEntity.m:590-599`): 0.005 x
 * (1 - altitude / glare altitude)^2 below the glare altitude, and 0 at or
 * above it, with the eye inside the sun, and for a non-finite altitude.
 */
export function starGlareAlpha(input: StarGlareInput): number {
  const { cameraDistance, sunRadius, coronaFlare } = input;
  const altitude = cameraDistance - sunRadius;
  const glareAltitude =
    (coronaWidth(coronaFlare) * sunRadius) / SUN_GLARE_CORONA_FACTOR;
  if (!(altitude >= 0 && altitude < glareAltitude)) return 0;
  const depth = 1 - altitude / glareAltitude;
  return SUN_CORONA_ALPHA_FACTOR * depth * depth;
}

/** Build the star glare's overlay in the sun's disc colour (`sunDiscColour`). */
export function createStarGlareOverlay(discColour: Rgb): SunGlareOverlay {
  return createSunGlareOverlay(discColour, {
    name: "star-glare",
    renderOrder: STAR_GLARE_RENDER_ORDER,
  });
}
