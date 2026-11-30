// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's sun-shadow geometry for a point (Phase 22.3, plans 16 and 12):
 * the per-sphere primitive `shadowAtPointOcclusion`
 * (`shadowAtPointOcclusionToValue`, `CollisionRegion.m:387-494`), moved here
 * from the glare module with its own cases, and the dust's binary sunlit test
 * `playerSunlit` with Oolite's two list filters (`CollisionRegion.m:529-541`).
 *
 * Every case is hand-placed spheres; each expected result is worked from
 * Oolite's source in the case's comment, never computed by the code under
 * test.
 */

import { describe, expect, it } from "vitest";

import {
  MAX_SHADOW_OCCLUDERS,
  MINIMUM_SHADOWING_ENTITY_RADIUS,
  playerSunlit,
  shadowAtPointOcclusion,
} from "../../src/render/shadow.js";
import type { ShadowOccluder } from "../../src/render/shadow.js";
import { normalizeVec, scale, vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";

describe("shadowAtPointOcclusion: Oolite's per-sphere occlusion (CollisionRegion.m:387-494)", () => {
  // Hand spheres: the sun of radius 10 at the origin, a 1 m viewer.
  const handSun = { position: vec(0, 0, 0), radius: 10 };
  const planet = { position: vec(100, 0, 0), radius: 1, isShip: false };

  it("shades a viewpoint behind the planet on the sun line with value 0", () => {
    // The planet's angular radius asin(1/10) = 5.74 degrees exceeds the sun's
    // asin(10/110) = 5.22 degrees, and the two centres line up (phi 0).
    expect(shadowAtPointOcclusion(vec(110, 0, 0), 1, planet, handSun)).toEqual({
      shaded: true,
      value: 0,
    });
  });

  it("does not shade where the sun's projected disc is wider than the planet", () => {
    // R_sun^2 x d2_e2 / d2_sun = 100 x 900 / 16900 = 5.33 > 1 = r^2.
    expect(shadowAtPointOcclusion(vec(130, 0, 0), 1, planet, handSun)).toEqual({
      shaded: false,
      value: 1.5,
    });
  });

  it("reads phi over theta_diff off the line: about 10.49, lit", () => {
    // phi 5.1897 degrees between the sun and the planet seen from (110, 1, 0),
    // theta_diff asin(1/sqrt(101)) - asin(10/sqrt(12101)) = 0.4949 degrees.
    const result = shadowAtPointOcclusion(vec(110, 1, 0), 1, planet, handSun);
    expect(result.shaded).toBe(false);
    expect(Math.abs(result.value - 10.4864)).toBeLessThan(1e-3);
  });

  it("does not shade a viewpoint between the sun and the planet", () => {
    expect(shadowAtPointOcclusion(vec(90, 0, 0), 1, planet, handSun)).toEqual({
      shaded: false,
      value: 1.5,
    });
  });

  it("shades a viewpoint inside the planet with value 0 (the first term is asin(1))", () => {
    expect(
      shadowAtPointOcclusion(vec(100.5, 0, 0), 1, planet, handSun),
    ).toEqual({ shaded: true, value: 0 });
  });

  it("does not scale a planet's radius, but takes 0.9 of a ship's", () => {
    // A ship of radius 1 at the planet's place is 0.9 m: its disc no longer
    // covers the sun's from (110, 0, 0), where the planet's does.
    const ship = { position: vec(100, 0, 0), radius: 1, isShip: true };
    expect(
      shadowAtPointOcclusion(vec(110, 0, 0), 1, planet, handSun).shaded,
    ).toBe(true);
    expect(
      shadowAtPointOcclusion(vec(110, 0, 0), 1, ship, handSun).shaded,
    ).toBe(false);
  });

  it("shades a viewpoint nearer the sun inside a ship's box with 0.1, and not without the box", () => {
    const boxed = {
      position: vec(100, 0, 0),
      radius: 2,
      isShip: true,
      boundingBox: { x: 3, y: 3, z: 3 },
    };
    const unboxed = { position: vec(100, 0, 0), radius: 2, isShip: true };
    expect(shadowAtPointOcclusion(vec(99.5, 0, 0), 1, boxed, handSun)).toEqual({
      shaded: true,
      value: 0.1,
    });
    expect(
      shadowAtPointOcclusion(vec(99.5, 0, 0), 1, unboxed, handSun),
    ).toEqual({ shaded: false, value: 1.5 });
  });

  it("compares a box shorter than the point radius squared, as Oolite does", () => {
    // minbb = 0.5 - 1 = -0.5, and d2_e2 < minbb^2 = 0.25 still shades.
    const flat = {
      position: vec(100, 0, 0),
      radius: 2,
      isShip: true,
      boundingBox: { x: 0.5, y: 3, z: 3 },
    };
    expect(shadowAtPointOcclusion(vec(99.8, 0, 0), 1, flat, handSun)).toEqual({
      shaded: true,
      value: 0.1,
    });
    expect(shadowAtPointOcclusion(vec(99.4, 0, 0), 1, flat, handSun)).toEqual({
      shaded: false,
      value: 1.5,
    });
  });

  it("shades every viewpoint exactly on a diagonal sun-to-planet line", () => {
    const diagonal = normalizeVec(vec(1, 1, 1));
    const tilted = {
      position: scale(diagonal, 100),
      radius: 1,
      isShip: false,
    };
    for (let k = 101; k <= 109; k += 0.5) {
      const result = shadowAtPointOcclusion(
        scale(diagonal, k),
        1,
        tilted,
        handSun,
      );
      expect(result.shaded, `k = ${String(k)}`).toBe(true);
      expect(result.value, `k = ${String(k)}`).toBeLessThan(1);
    }
  });

  it("reads Oolite's lit default for a non-finite input", () => {
    const lit = { shaded: false, value: 1.5 };
    expect(
      shadowAtPointOcclusion(vec(Number.NaN, 0, 0), 1, planet, handSun),
    ).toEqual(lit);
    expect(
      shadowAtPointOcclusion(
        vec(110, 0, 0),
        1,
        { ...planet, position: vec(Number.POSITIVE_INFINITY, 0, 0) },
        handSun,
      ),
    ).toEqual(lit);
    expect(
      shadowAtPointOcclusion(vec(110, 0, 0), 1, planet, {
        position: vec(0, 0, 0),
        radius: Number.NaN,
      }),
    ).toEqual(lit);
  });
});

describe("playerSunlit: Oolite's sunlit test with its two list filters (CollisionRegion.m:529-610)", () => {
  // A sun of radius 1e5 m at the origin and a planet of radius 1e4 m 1e6 m
  // out along +x. The open viewer sits 1e6 m out along +y, a quarter turn from
  // the planet, with a 10 m radius; ship occluders sit between it and the sun.
  const sun = { position: vec(0, 0, 0), radius: 1e5 };
  const planet: ShadowOccluder = {
    position: vec(1e6, 0, 0),
    radius: 1e4,
    isShip: false,
    sunlit: true,
  };
  const OPEN = vec(0, 1e6, 0);

  function viewer(position: Vec3, radius = 10) {
    return { position, radius };
  }

  /** A ship occluder `distance` metres from the open viewer toward the sun. */
  function shipTowardSun(
    radius: number,
    distance: number,
    extra: Partial<ShadowOccluder> = {},
  ): ShadowOccluder {
    return {
      position: vec(0, 1e6 - distance, 0),
      radius,
      isShip: true,
      sunlit: true,
      ...extra,
    };
  }

  it("names Oolite's 75 m minimum and the 256-occluder cap", () => {
    expect(MINIMUM_SHADOWING_ENTITY_RADIUS).toBe(75);
    expect(MAX_SHADOW_OCCLUDERS).toBe(256);
  });

  it("is not sunlit on the planet's far side from the sun", () => {
    // From (1.1e6, 0, 0) the planet's half-angle asin(1e4 / 1e5) = 0.1002 rad
    // exceeds the sun's asin(1e5 / 1.1e6) = 0.0910 rad and the centres line up;
    // the projected disc 1e10 x 1e10 / 1.21e12 = 8.3e7 is under 1e8.
    expect(playerSunlit(viewer(vec(1.1e6, 0, 0)), sun, [planet])).toBe(false);
  });

  it("is sunlit on the planet's near side", () => {
    // Nearer the sun than the planet, which is no ship: no exception.
    expect(playerSunlit(viewer(vec(9e5, 0, 0)), sun, [planet])).toBe(true);
  });

  it("is sunlit beside the planet, outside its disc", () => {
    // From (1.1e6, 5e4, 0) the sun and the planet are 0.42 rad apart, far
    // above theta_diff (under 0.1 rad).
    expect(playerSunlit(viewer(vec(1.1e6, 5e4, 0)), sun, [planet])).toBe(true);
  });

  it("is not shaded by a 50 m ship between it and the sun", () => {
    // 0.9 x 50 = 45 m at 300 m subtends asin(0.15) = 0.151 rad, more than the
    // sun's 0.100 rad, so only the 75 m list filter keeps it out.
    expect(
      playerSunlit(viewer(OPEN), sun, [planet, shipTowardSun(50, 300)]),
    ).toBe(true);
  });

  it("is shaded by a 400 m ship between it and the sun", () => {
    // 0.9 x 400 = 360 m at 1000 m: asin(0.36) = 0.368 rad > 0.100 rad, the
    // projected disc 1e10 x 1e6 / 1e12 = 1e4 under 360^2.
    expect(
      playerSunlit(viewer(OPEN), sun, [planet, shipTowardSun(400, 1_000)]),
    ).toBe(false);
  });

  it("lists a 75 m ship and not a 74.9 m one (collision_radius >= 75, CollisionRegion.m:540)", () => {
    // With a 10 m viewer the size test (0.9 r >= 10) passes for both, and
    // either ship at 300 m subtends about 0.225 rad > 0.100 rad.
    expect(playerSunlit(viewer(OPEN), sun, [shipTowardSun(75, 300)])).toBe(
      false,
    );
    expect(playerSunlit(viewer(OPEN), sun, [shipTowardSun(74.9, 300)])).toBe(
      true,
    );
  });

  it("is not sunlit inside a ship's box on its sunward side, and sunlit with no box", () => {
    // The ship (0.9 x 400 = 360 m) is 100 m farther from the sun than the
    // viewer; 100 m is inside 360 m and inside the box's shortest side less the
    // viewer radius, 300 - 10 = 290 m: Oolite sets `*outValue = 0.1; return
    // YES;` (`CollisionRegion.m:445-448`) and a YES clears `isSunlit`
    // (`:601-610`). With no box there is no exception and the ship, farther
    // from the sun, cannot shade.
    const behind = { position: vec(0, 1e6 + 100, 0), radius: 400 };
    const boxed: ShadowOccluder = {
      ...behind,
      isShip: true,
      sunlit: true,
      boundingBox: { x: 300, y: 300, z: 300 },
    };
    const unboxed: ShadowOccluder = { ...behind, isShip: true, sunlit: true };
    expect(playerSunlit(viewer(OPEN), sun, [boxed])).toBe(false);
    expect(playerSunlit(viewer(OPEN), sun, [unboxed])).toBe(true);
  });

  it("cannot be shaded by a smaller occluder (0.9 x 100 m < a 200 m viewer)", () => {
    // The same 100 m ship 500 m toward the sun shades a 10 m viewer
    // (asin(90 / 500) = 0.181 rad > 0.100 rad; disc 2500 < 8100), but "smaller
    // can't shade bigger" (`CollisionRegion.m:398-401`) for a 200 m one.
    const ship = [shipTowardSun(100, 500)];
    expect(playerSunlit(viewer(OPEN, 10), sun, ship)).toBe(false);
    expect(playerSunlit(viewer(OPEN, 200), sun, ship)).toBe(true);
  });

  it("is not shaded by a 400 m ship that is itself in shadow", () => {
    // The same ship that shades above, listed only while sunlit.
    expect(
      playerSunlit(viewer(OPEN), sun, [
        shipTowardSun(400, 1_000, { sunlit: false }),
      ]),
    ).toBe(true);
  });

  it("reads the sun's radius in the projected-disc test", () => {
    // A 100 m ship (0.9 x 100 = 90 m) 2000 m toward the sun. With the sun's
    // radius 1e5 m its disc projected there is 1e10 x 4e6 / 1e12 = 4e4 m^2,
    // wider than 90^2 = 8100: not shaded. With 1e4 m it is 400 m^2 and the
    // angle test shades: asin(90 / 2000) = 0.045 rad > asin(0.01) = 0.010 rad.
    const ship = [shipTowardSun(100, 2_000)];
    expect(playerSunlit(viewer(OPEN), sun, ship)).toBe(true);
    expect(
      playerSunlit(viewer(OPEN), { position: vec(0, 0, 0), radius: 1e4 }, ship),
    ).toBe(false);
  });

  it("reads sunlit for a non-finite viewer, Oolite's default", () => {
    expect(
      playerSunlit(viewer(vec(Number.NaN, 0, 0)), sun, [
        planet,
        shipTowardSun(400, 1_000),
      ]),
    ).toBe(true);
    expect(
      playerSunlit(viewer(vec(1.1e6, 0, 0), Number.NaN), sun, [planet]),
    ).toBe(true);
  });
});
