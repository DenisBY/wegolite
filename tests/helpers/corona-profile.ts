// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The time-mean model of Oolite's corona that the drawn arrays are compared
 * with (Phase 22.3, WORLD-22): its ring table worked out apart from
 * `writeCoronaArrays`, which draws it.
 */

import {
  SUN_BRIGHTNESS_FACTOR,
  sunDiscColour,
  sunOuterCoronaColour,
} from "../../src/render/bodies/sun.js";
import {
  CORONA_ACTIVITY,
  CORONA_RING_ALPHAS,
  clamp01,
  coronaWidth,
} from "../../src/render/bodies/sun-corona.js";
import type { Rgb } from "../../src/render/lighting.js";

function times(colour: Rgb, factor: number): Rgb {
  return [colour[0] * factor, colour[1] * factor, colour[2] * factor];
}

/**
 * Oolite's green clamp of rings 1 to 4 (`OOSunEntity.m:537-539`): a colour
 * whose green is above both red and blue takes the larger of the two as its
 * green.
 */
export function greenClamp(colour: Rgb): Rgb {
  const [r, g, b] = colour;
  return g > b && g > r ? [r, Math.max(r, b), b] : colour;
}

/**
 * The corona's colour x alpha at a radius, in sun radii, divided by
 * `SUN_BRIGHTNESS_FACTOR` (so the values stay in [0, 1]);
 * `SUN_BRIGHTNESS_FACTOR x SUN_CORONA_ALPHA_FACTOR` restores Oolite's scale.
 * This is the model the arrays equal when the noise is held at its mean
 * (`tests/render/sun-corona.test.ts`); the fit to the captures at 7 sun radii
 * reads the drawn arrays' own time mean instead.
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
