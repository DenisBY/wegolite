// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Where a repopulated group enters the system (Phase 26, plan 26-08).
 *
 * The expectations are Oolite's rules: `_wormholePos`
 * (`oolite-populator.js:2348-2356`), read in Wegolite's axes (z negated, so the
 * script's `v.z < 0` is this z above 0), `getWitchspaceExitRotation`
 * (`Universe.m:8776-8791`), and `_repositionForLaunch`
 * (`oolite-populator.js:2418-2452`), whose fixtures are worked out in Oolite's
 * axes and converted once.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  add,
  cross,
  dot,
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { createRngState, rngNext } from "../../../../src/sim/rng.js";
import {
  repositionForLaunch,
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

  it("should always lie 2 to 5 km from the witchpoint", () => {
    fc.assert(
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

  it("should never lie near the axis on the side away from the planet", () => {
    fc.assert(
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
  it("should always head within about 20 degrees of the planet", () => {
    fc.assert(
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

describe("repositionForLaunch", () => {
  // The fixtures' planet: 400 km down Oolite's z axis, of radius 50 km.
  const PLANET = vec(0, 0, 400_000);
  const RADIUS = 50_000;

  it("should launch across the planet from a sun and a station on opposite sides of it", () => {
    // Arrange: sun x station = (0, 3e5, 0) x (8e4, -6e4, 0) = (0, 0, -2.4e10),
    // so the base launch vector is (0, 0, -1) and its point (0, 0, 349 875).
    const layout = layoutOf(
      PLANET,
      RADIUS,
      vec(0, 300_000, 0),
      vec(80_000, -60_000, 0),
    );
    const [d] = randomDirections(2610);

    // Act
    const [pose] = repositionForLaunch(layout, [300], createRngState(2610));

    // Assert: (0, 0, -1) x d = (d.y, -d.x, 0), and the script normalises the
    // point plus 15 km of it, as a position from the witchpoint.
    const launch = normalizeVec(vec(15_000 * d.y, -15_000 * d.x, 349_875));
    expectPose(pose, PLANET, RADIUS, launch, 300);
  });

  it("should launch away from a sun and a station on the same side of the planet", () => {
    // Arrange: the dot is 0, which is not below 0; minus the mean of (0, 1, 0)
    // and (0, 0, -1) is (0, -1, 1) / sqrt(2).
    const layout = layoutOf(
      PLANET,
      RADIUS,
      vec(0, 300_000, 0),
      vec(0, 0, -100_000),
    );
    const [d] = randomDirections(2611);

    // Act
    const [pose] = repositionForLaunch(layout, [300], createRngState(2611));

    // Assert: (0, -1, 1) / sqrt(2) x d = (-d.y - d.z, d.x, d.x) / sqrt(2).
    const launch = normalizeVec(
      vec(
        (15_000 * (-d.y - d.z)) / Math.SQRT2,
        (15_000 * d.x - 50_125) / Math.SQRT2,
        400_000 + (15_000 * d.x + 50_125) / Math.SQRT2,
      ),
    );
    expectPose(pose, PLANET, RADIUS, launch, 300);
  });

  it("should launch the last ship of a call first, and each other from the one after it", () => {
    // Arrange: the base launch vector is (0, 0, -1).
    const layout = layoutOf(
      PLANET,
      RADIUS,
      vec(0, 300_000, 0),
      vec(80_000, -60_000, 0),
    );
    const [first, second] = randomDirections(2612);

    // Act
    const poses = repositionForLaunch(layout, [260, 350], createRngState(2612));

    // Assert
    const last = normalizeVec(
      vec(15_000 * first.y, -15_000 * first.x, 349_875),
    );
    const lastPoint = add(PLANET, scale(last, RADIUS + 250));
    const before = normalizeVec(
      add(lastPoint, scale(cross(last, second), 15_000)),
    );
    expect(poses).toHaveLength(2);
    expectPose(poses[1], PLANET, RADIUS, last, 350);
    expectPose(poses[0], PLANET, RADIUS, before, 260);
  });

  // A sun and a station exactly opposite each other leave a zero cross
  // product, so the launch vector is the planet's own direction: the geometry
  // that reaches a chosen vector, the antiparallel one included.
  // rotationTo([0, 0, 1]) (OOQuaternion.m:213-233): s = sqrt(2 (1 + z)),
  // (w, x, y) = (s / 2, y / s, -x / s), or (0, 1, 0) for (0, 0, -1).
  it.each([
    ["(0, 0, 1)", vec(0, 0, 1), [1, 0, 0]],
    ["(0.6, 0, 0.8)", vec(0.6, 0, 0.8), [0.9486833, 0, -0.3162278]],
    ["(0, -1, 0)", vec(0, -1, 0), [0.7071068, -0.7071068, 0]],
    ["(0, 0, -1)", vec(0, 0, -1), [0, 1, 0]],
  ] as const)(
    "should turn a ship launched along %s to Oolite's rotationTo([0, 0, 1])",
    (_name, launch, [w, x, y]) => {
      // Arrange
      const layout = layoutOf(
        scale(launch, 100_000),
        RADIUS,
        vec(0, 300_000, 0),
        vec(0, -80_000, 0),
      );

      // Act
      const [pose] = repositionForLaunch(layout, [300], createRngState(1));

      // Assert: the turn's axis lies in the x-y plane, which the mirrored z
      // leaves as it is.
      expect(pose?.orientation.w).toBeCloseTo(w, 6);
      expect(pose?.orientation.x).toBeCloseTo(x, 6);
      expect(pose?.orientation.y).toBeCloseTo(y, 6);
      expect(pose?.orientation.z).toBeCloseTo(0, 6);
    },
  );

  // T-26-17: a planet at the witchpoint, with a sun and a station exactly
  // opposite each other, leaves the script no direction at all.
  it("should put a ship over the surface where the bodies give no direction", () => {
    // Arrange
    const layout = layoutOf(
      vec(0, 0, 0),
      RADIUS,
      vec(0, 300_000, 0),
      vec(0, -80_000, 0),
    );

    // Act
    const [pose] = repositionForLaunch(layout, [300], createRngState(1));

    // Assert
    expectPose(pose, vec(0, 0, 0), RADIUS, vec(0, 0, 1), 300);
  });

  it("should always put each ship 250 m over the surface, nose out and drifting out at its top speed", () => {
    const metres = fc.integer({ min: -1e9, max: 1e9 });
    const place = fc.record({ x: metres, y: metres, z: metres });
    fc.assert(
      fc.property(
        place,
        place,
        place,
        fc.integer({ min: 1, max: 1e7 }),
        fc.array(fc.integer({ min: 0, max: 1000 })),
        SEED,
        (planet, sun, station, radius, maxSpeeds, seed) => {
          // Arrange
          const layout = layoutOf(planet, radius, sun, station);

          // Act
          const poses = repositionForLaunch(
            layout,
            maxSpeeds,
            createRngState(seed),
          );

          // Assert
          expect(poses).toHaveLength(maxSpeeds.length);
          for (const [i, pose] of poses.entries()) {
            const out = sub(pose.position, mirrored(planet));
            expect(length(out) / (radius + 250)).toBeCloseTo(1, 6);
            const nose = rotate(pose.orientation, vec(0, 0, -1));
            expect(length(nose)).toBeCloseTo(1, 9);
            expect(dot(nose, normalizeVec(out))).toBeCloseTo(1, 6);
            const drift = scale(nose, maxSpeeds[i] ?? 0);
            expect(length(sub(pose.velocity, drift))).toBeLessThan(EPSILON_M);
          }
        },
      ),
      { numRuns: 500 },
    );
  });
});

// Helpers

/** A point or direction between Oolite's axes and Wegolite's: z negated. */
function mirrored({ x, y, z }: Vec3): Vec3 {
  return vec(x, y, -z);
}

/**
 * The bodies a launch reads, from Oolite's axes: the planet, and the sun and
 * the station by their offset from its centre.
 */
function layoutOf(
  planet: Vec3,
  radius: number,
  sun: Vec3,
  station: Vec3,
): Parameters<typeof repositionForLaunch>[0] {
  return {
    planet: { position: mirrored(planet), radius },
    sun: { position: mirrored(add(planet, sun)), radius: 1 },
    station: { position: mirrored(add(planet, station)), radius: 1 },
  };
}

/**
 * The first two of `OORandomUnitVector`'s directions (`OOVector.m:76-87`) on
 * the stream seeded `seed`.
 */
function randomDirections(seed: number): [Vec3, Vec3] {
  const rng = createRngState(seed);
  const next = (): Vec3 => {
    for (;;) {
      const x = rngNext(rng) - 0.5;
      const y = rngNext(rng) - 0.5;
      const z = rngNext(rng) - 0.5;
      const square = x * x + y * y + z * z;
      if (square <= 0.25 && square !== 0) return normalizeVec(vec(x, y, z));
    }
  };
  return [next(), next()];
}

/**
 * That `pose` is the script's for a ship of top speed `maxSpeed` launched
 * along `launch` (Oolite's axes) from the planet at `planet`.
 */
function expectPose(
  pose: ReturnType<typeof repositionForLaunch>[number] | undefined,
  planet: Vec3,
  radius: number,
  launch: Vec3,
  maxSpeed: number,
): void {
  if (pose === undefined) throw new Error("no pose");
  const out = mirrored(launch);
  const point = add(mirrored(planet), scale(out, radius + 250));
  expect(length(sub(pose.position, point))).toBeLessThan(EPSILON_M);
  const nose = rotate(pose.orientation, vec(0, 0, -1));
  expect(length(sub(nose, out))).toBeLessThan(1e-6);
  expect(length(sub(pose.velocity, scale(out, maxSpeed)))).toBeLessThan(1e-3);
}

/** Within 1 km of the z axis, as the script measures it: `|x| + |y|`. */
function nearAxis({ x, y }: Vec3): boolean {
  return Math.abs(x) + Math.abs(y) < 1000;
}
