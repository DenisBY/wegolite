// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Where a repopulated group enters the system (Phase 26, plan 26-08).
 *
 * The expectations are Oolite's rules: `_wormholePos`
 * (`oolite-populator.js:2348-2356`), read in Wegolite's axes (z negated, so the
 * script's `v.z < 0` is this z above 0), and `getWitchspaceExitRotation`
 * (`Universe.m:8776-8791`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { length, rotate, vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { createRngState } from "../../../../src/sim/rng.js";
import {
  witchspaceExitRotation,
  wormholePosition,
} from "../../../../src/sim/world/population/repop-places.js";

const SEED = fc.integer({ min: 0, max: 0xffffffff });

/** Rounding of a normalised vector scaled to kilometres. */
const EPSILON_M = 1e-6;

describe("wormholePosition", () => {
  it("should give the same point for the same stream", () => {
    // Act
    const first = wormholePosition(createRngState(2608));
    const second = wormholePosition(createRngState(2608));

    // Assert
    expect(second).toEqual(first);
  });

  it("should use both sides of the witchpoint, and the planet's side near the axis", () => {
    // Act: enough points that the narrow cone around the axis is hit.
    const points = Array.from({ length: 2000 }, (_, seed) =>
      wormholePosition(createRngState(seed)),
    );

    // Assert
    expect(points.some(({ z }) => z > 0)).toBe(true);
    expect(points.some(({ z }) => z < 0)).toBe(true);
    expect(points.some((point) => nearAxis(point) && point.z < 0)).toBe(true);
  });

  it("should always lie 2 to 5 km from the witchpoint", async () => {
    await fc.assert(
      fc.property(SEED, (seed) => {
        // Act
        const distance = length(wormholePosition(createRngState(seed)));

        // Assert
        expect(distance).toBeGreaterThanOrEqual(2000 - EPSILON_M);
        expect(distance).toBeLessThanOrEqual(5000 + EPSILON_M);
      }),
      { numRuns: 2000 },
    );
  });

  it("should never lie near the axis on the side away from the planet", async () => {
    await fc.assert(
      fc.property(SEED, (seed) => {
        // Act
        const point = wormholePosition(createRngState(seed));

        // Assert
        expect(nearAxis(point) && point.z > 0).toBe(false);
      }),
      { numRuns: 2000 },
    );
  });
});

describe("witchspaceExitRotation", () => {
  it("should always head within about 20 degrees of the planet", async () => {
    await fc.assert(
      fc.property(SEED, (seed) => {
        // Act
        const rotation = witchspaceExitRotation(createRngState(seed));

        // Assert: two tilts of at most 128 / 1024 turn the nose by at most
        // 2 * atan(sqrt(2) / 8), 20.1 degrees.
        const nose = rotate(rotation, vec(0, 0, -1));
        expect(-nose.z).toBeGreaterThan(Math.cos((20.2 * Math.PI) / 180));
        expect(length(nose)).toBeCloseTo(1, 12);
      }),
    );
  });
});

// Helpers

/** Within 1 km of the z axis, as the script measures it: `|x| + |y|`. */
function nearAxis({ x, y }: Vec3): boolean {
  return Math.abs(x) + Math.abs(y) < 1000;
}
