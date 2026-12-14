// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The planet's atmosphere heights (Phase 27, D-11), one home for the
 * simulation and the renderer. Two different heights, which must not be
 * confused (research pitfall 2):
 *
 * - `ATMOSPHERE_DEPTH`, the 500 m drawn shell above the planet's collision
 *   radius;
 * - `MESOSPHERE_DEPTH`, the 5,000 m height inside which the atmosphere
 *   effects work. Phase 30's air friction uses this height, never the shell.
 */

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
