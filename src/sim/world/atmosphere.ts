// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The planet's atmosphere heights (Phase 27, D-11) and the air factor, one
 * home for the simulation and the renderer. Two different heights, which must
 * not be confused (research pitfall 2):
 *
 * - `ATMOSPHERE_DEPTH`, the 500 m drawn shell above the planet's collision
 *   radius;
 * - `MESOSPHERE_DEPTH`, the 5,000 m height inside which the atmosphere
 *   effects work. The air friction uses this height, never the shell.
 */

import { length, sub } from "../math.js";
import type { Vec3 } from "../math.js";
import type { Body } from "./layout.js";

/**
 * How far the drawn atmosphere shell sits above the planet's collision radius,
 * in metres: Oolite's `ATMOSPHERE_DEPTH` (`OOStellarBody.h:48`). Oolite's shader
 * atmosphere is always `collision_radius + ATMOSPHERE_DEPTH`
 * (`OOPlanetEntity.m:155`).
 */
export const ATMOSPHERE_DEPTH = 500;

/**
 * Oolite's mesosphere, `kMesosphere = 10 x ATMOSPHERE_DEPTH`
 * (`OOPlanetEntity.m:82`): the 5,000 m altitude inside which the air factor,
 * the sky colour and the star-glare fade work, and the height of the air
 * friction (Phase 30).
 */
export const MESOSPHERE_DEPTH = 10 * ATMOSPHERE_DEPTH;

/**
 * Oolite's air resistance factor at `position`: `clamp01(1 - altitude / 5000)`
 * over the planet (`OOPlanetEntity.m:513-514, 568`), so 0 from 5,000 m up, 0.8
 * at 1,000 m and 1 at and below the surface. 0 for a planet that is missing, has
 * no radius or is not finite, and for a position that is not finite.
 *
 * Oolite takes the height from the planet's `GLfloat` fields `zero_distance`
 * and `collision_radius` (`OOPlanetEntity.m:516`); this reads the distance and
 * the radius in double (FIDELITY E-429).
 */
export function airResistanceAt(
  position: Vec3,
  planet: Body | undefined,
): number {
  if (
    planet === undefined ||
    !(planet.radius > 0) ||
    !Number.isFinite(planet.radius)
  ) {
    return 0;
  }
  const altitude = length(sub(position, planet.position)) - planet.radius;
  const factor = 1 - altitude / MESOSPHERE_DEPTH;
  return factor > 0 ? Math.min(factor, 1) : 0;
}
