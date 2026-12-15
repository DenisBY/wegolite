// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's corona arrays (Phase 28 plan 02, WORLD-29, D-05, D-06): the ported
 * `calculateGLArrays` (`OOSunEntity.m:438-547`), its index list (`:160-198`)
 * and `OOMatrixForBillboard` (`OOMatrix.m:186-205`), at Oolite 7437f22.
 *
 * Expected values are worked out from those lines, or come from
 * `coronaProfile`, the time-mean model Phase 22.3 fitted to the captures; none
 * is read back from a run of the arrays. The arrays hold single-precision
 * numbers, so comparisons allow a relative 1e-6.
 *
 * The shimmer that feeds the arrays (Phase 28 plan 05, D-01, D-02) is held to
 * `OOSunEntity.m:83, 141-155, 293-302` and to the RANROT stream that
 * `seed_for_planet_description` (`legacy_random.c:177-189`) starts. Wegolite's
 * candidate shimmer (plan 28-06, D-03) is held to the bounds D-03 gives it.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { SystemSchema } from "../../src/content/schemas/system.js";
import {
  SUN_BRIGHTNESS_FACTOR,
  coronaProfile,
  sunDiscColour,
  sunOuterCoronaColour,
} from "../../src/render/bodies/sun.js";
import {
  CORONA_SAMPLES,
  CORONA_VERTEX_COUNT,
  SUN_CORONA_ALPHA_FACTOR,
  billboardBasis,
  coronaBoundingRadius,
  coronaIndex,
  coronaRanrotSeed,
  coronaWidth,
  createCandidateShimmer,
  createCoronaArrays,
  createCoronaShimmer,
  writeCoronaArrays,
} from "../../src/render/bodies/sun-corona.js";
import type {
  BillboardBasis,
  CandidateShimmer,
  CoronaArrays,
  CoronaInput,
  CoronaShimmer,
} from "../../src/render/bodies/sun-corona.js";
import { createRanrot } from "../../src/sim/economy/ranrot.js";
import type { Ranrot } from "../../src/sim/economy/ranrot.js";
import type { Vec3 } from "../../src/sim/math.js";

const R = 84_449;
const RINGS = [0, 1, 2, 3, 4] as const;
const NOISY_RINGS = [1, 2, 3] as const;
const FLOAT32_RELATIVE = 1e-6;
/** The largest single-precision number below 1. */
const ALMOST_ONE = 1 - 2 ** -24;

const galaxy0 = z
  .array(SystemSchema)
  .parse(
    JSON.parse(
      readFileSync(
        new URL("../../src/content/generated/systems/g0.json", import.meta.url),
        "utf8",
      ),
    ),
  );

/** The captured systems, and Ribilebi, whose green sun meets the green clamp. */
const SYSTEMS = [
  { name: "Lave", id: "g0-s7" },
  { name: "Oresri", id: "g0-s43" },
  { name: "Isence", id: "g0-s35" },
  { name: "Ribilebi", id: "g0-s164" },
] as const;

describe("coronaIndex", () => {
  it("should begin with the disc, 360 triangles around the centre (OOSunEntity.m:161-167)", () => {
    const fan = [...coronaIndex().subarray(0, 1080)];

    expect(fan).toHaveLength(1080);
    expect(fan).toEqual(
      Array.from({ length: 360 }, (_, i) => [
        0,
        1 + i,
        1 + ((i + 1) % 360),
      ]).flat(),
    );
  });

  it("should go on with the four bands in Oolite's triangle order (OOSunEntity.m:168-197)", () => {
    const bands = [...coronaIndex().subarray(1080)];

    // Oolite's vertex numbers, whose first band starts at ring 0 (1 to 360);
    // Wegolite's bands have their own copy of ring 0, 360 vertices further on.
    const oolite = Array.from({ length: 360 }, (_, i) => {
      const j = (i + 1) % 360;
      return [1, 361, 721, 1081].flatMap((inner) => [
        [inner + i, inner + j, inner + 360 + i],
        [inner + j, inner + 360 + i, inner + 360 + j],
      ]);
    }).flat(2);
    expect(bands).toHaveLength(8640);
    expect(bands).toEqual(oolite.map((vertex) => vertex + 360));
  });

  it("should share no vertex between the disc and the bands, and use them all", () => {
    const index = coronaIndex();
    const fan = new Set(index.subarray(0, 1080));
    const bands = new Set(index.subarray(1080));

    expect([...fan].filter((vertex) => bands.has(vertex))).toEqual([]);
    expect(fan.size + bands.size).toBe(CORONA_VERTEX_COUNT);
    expect(Math.max(...bands)).toBe(CORONA_VERTEX_COUNT - 1);
  });
});

describe("writeCoronaArrays", () => {
  it("should place ring vertex i at i degrees from local y toward local x (OOSunEntity.m:482-486)", () => {
    const arrays = written({ noise: () => 0 }, 3 * R);

    for (const [i, x, y] of [
      [0, 0, R],
      [90, R, 0],
      [180, 0, -R],
      [270, -R, 0],
    ] as const) {
      const vertex = ringVertex(arrays, 0, i);
      expect(vertex.x / R).toBeCloseTo(x / R, 6);
      expect(vertex.y / R).toBeCloseTo(y / R, 6);
    }
  });

  // With and without a hue offset of the outer corona (Phase 28 plan 05, D-02).
  describe.each(
    SYSTEMS.flatMap((system) =>
      [0, 3].map((hueOffset) => ({ ...system, hueOffset })),
    ),
  )(
    "at the mean noise 0.5, $name offset by $hueOffset degrees",
    ({ id, hueOffset }) => {
      const system = systemById(id);
      const b = system.corona_hues;
      const w = coronaWidth(system.corona_flare);
      const meanRadii = [
        1,
        (1 + w / 15) * (1 + 0.02 * b),
        (1 + w / 3) * (1 + 0.01 * b),
        (1 + w / 1.5) * (1 + (0.02 * b) / 3),
        1 + w,
      ] as const;
      const arrays = written(
        {
          coronaFlare: system.corona_flare,
          blending: b,
          discColour: sunDiscColour(system.sun_color),
          outerCoronaColour: sunOuterCoronaColour(system.sun_color, hueOffset),
          noise: () => 0.5,
        },
        7 * R,
      );

      it.each(RINGS)(
        "should draw ring %i at coronaProfile's mean radius (OOSunEntity.m:459-480)",
        (ring) => {
          for (let i = 0; i < 360; i += 1) {
            expectClose(
              ringVertex(arrays, ring, i).lateral / R,
              meanRadii[ring],
            );
          }
        },
      );

      it.each(RINGS)(
        "should give ring %i coronaProfile's colour x alpha (OOSunEntity.m:501-544)",
        (ring) => {
          const scale = SUN_BRIGHTNESS_FACTOR * SUN_CORONA_ALPHA_FACTOR;
          const mean = coronaProfile(
            system.sun_color,
            system.corona_flare,
            system.corona_hues,
            hueOffset,
          )(meanRadii[ring]);

          for (let i = 0; i < 360; i += 1) {
            const { colour, alpha } = ringVertex(arrays, ring, i);
            for (const channel of [0, 1, 2] as const) {
              expectClose(colour[channel] * alpha, mean[channel] * scale);
            }
          }
        },
      );
    },
  );

  it.each(NOISY_RINGS)(
    "should move ring %i by 0.04 / j times the mean of three noise values, the two sets blended by the stage (OOSunEntity.m:452-453, 477-480)",
    (ring) => {
      // One value of each set is not 0; both are read by vertices 98, 99 and 100.
      const arrays = written(
        {
          stage: 0.25,
          blending: 0.6,
          noise: (k) => (k === 100 ? 0.75 : k === 460 ? 0.5 : 0),
        },
        3 * R,
      );
      const still = written({ blending: 0.6, noise: () => 0 }, 3 * R);

      // 0.6 x (0.75 x 0.75 + 0.25 x 0.5) = 0.4125, a third of it per vertex.
      const moved = 1 + ((0.04 / ring) * 0.4125) / 3;
      for (let i = 0; i < 360; i += 1) {
        expectClose(
          ringVertex(arrays, ring, i).lateral /
            ringVertex(still, ring, i).lateral,
          i >= 98 && i <= 100 ? moved : 1,
        );
      }
    },
  );

  it("should keep rings 0 and 4 free of noise (OOSunEntity.m:478)", () => {
    const noisy = written({ noise: scattered }, 3 * R);
    const still = written({ noise: () => 0 }, 3 * R);

    for (const ring of [0, 4] as const) {
      for (let i = 0; i < 360; i += 1) {
        expect(ringVertex(noisy, ring, i)).toEqual(ringVertex(still, ring, i));
      }
    }
  });

  it.each([R / 2, R, 1.5 * R, 7 * R])(
    "should pull every ring vertex toward the eye by its lateral radius squared over d = %d m (OOSunEntity.m:481, 487)",
    (d) => {
      const arrays = written({ noise: scattered, stage: 0.4 }, d);

      for (const ring of RINGS) {
        for (let i = 0; i < 360; i += 1) {
          const { z: depth, lateral } = ringVertex(arrays, ring, i);
          expectClose(depth, -(lateral * lateral) / d);
        }
      }
    },
  );

  // The noise array is read at i to i + 2 and i + 360 to i + 362 with no
  // modulo, so the ring's last vertices run into the next set
  // (OOSunEntity.m:479): at stage 0 only the first set shows, at stage 1 only
  // the second.
  it.each([
    { stage: 0, first: 0 },
    { stage: 1, first: 360 },
  ])("should keep Oolite's seam at stage $stage", ({ stage, first }) => {
    expect(verticesMovedBy(first + 359, stage)).toEqual([357, 358, 359]);
    expect(verticesMovedBy(first + 360, stage)).toEqual([358, 359]);
    expect(verticesMovedBy(first + 361, stage)).toEqual([359]);
    expect(verticesMovedBy(first, stage)).toEqual([0]);
  });

  it("should draw red, green and blue from three neighbouring noise values (OOSunEntity.m:531-536)", () => {
    // Red is the strongest channel, so the green clamp stays out of the way.
    const arrays = written(
      {
        discColour: [80, 30, 20],
        outerCoronaColour: [60, 20, 15],
        noise: (k) => (k === 100 ? ALMOST_ONE : 0),
      },
      3 * R,
    );

    for (const [ring, base, steady, varying] of [
      [1, [80, 30, 20], 0.84, 0.3],
      [2, [60, 20, 15], 0.74, 0.4],
      [3, [60, 20, 15], 0.64, 0.7],
    ] as const) {
      for (const [i, lit] of [
        [100, 0],
        [99, 1],
        [98, 2],
        [97, null],
      ] as const) {
        const { colour } = ringVertex(arrays, ring, i);
        for (const channel of [0, 1, 2] as const) {
          const activity = channel === lit ? steady + varying : steady;
          expectClose(colour[channel], base[channel] * activity);
        }
      }
    }
  });

  it("should clamp green vertex by vertex, not on the mean (OOSunEntity.m:537-539)", () => {
    const arrays = written(
      {
        discColour: [80, 80, 80],
        noise: (k) => (k === 100 ? ALMOST_ONE : 0),
      },
      3 * R,
    );

    // Vertex 99 reads the raised value as green: above red and blue, so it
    // takes the larger of them. Vertex 98 reads it as blue: green stays.
    const dim = 80 * 0.84;
    const bright = 80 * (0.84 + 0.3);
    expectRgb(ringVertex(arrays, 1, 100).colour, [bright, dim, dim]);
    expectRgb(ringVertex(arrays, 1, 99).colour, [dim, dim, dim]);
    expectRgb(ringVertex(arrays, 1, 98).colour, [dim, dim, bright]);
  });

  it("should fade the rings by Oolite's alphas to a black, transparent edge (OOSunEntity.m:501-523)", () => {
    const arrays = written({ noise: scattered, stage: 0.7 }, 2 * R);

    for (const [ring, alpha] of [
      [0, 0.005],
      [1, 0.95 * 0.005],
      [2, 0.6 * 0.005],
      [3, 0.1 * 0.005],
      [4, 0],
    ] as const) {
      for (let i = 0; i < 360; i += 1) {
        expectClose(ringVertex(arrays, ring, i).alpha, alpha);
      }
    }
    for (let i = 0; i < 360; i += 1) {
      expectRgb(ringVertex(arrays, 4, i).colour, [0, 0, 0]);
    }
  });

  it("should give the disc the centre and ring 0 of Oolite, whatever the noise (OOSunEntity.m:455-457, 495-499, 525-529)", () => {
    const discColour = [80, 70, 40] as const;
    const arrays = written({ discColour, noise: scattered, stage: 0.3 }, 2 * R);

    const centre = vertexOf(arrays, 0);
    expect([centre.x, centre.y, centre.z]).toEqual([0, 0, 0]);
    expectRgb(centre.colour, discColour);
    expectClose(centre.alpha, 0.005);
    for (let i = 0; i < 360; i += 1) {
      const rim = vertexOf(arrays, 1 + i);
      expect(rim).toEqual(ringVertex(arrays, 0, i));
      expectRgb(rim.colour, discColour);
      expectClose(rim.alpha, 0.005);
    }
  });

  it("should leave nothing of an earlier frame in the buffers", () => {
    const reused = written({ noise: scattered, stage: 0.9 }, R / 2);
    const input = inputOf({ noise: () => 0.25 });
    const fresh = createCoronaArrays();

    writeCoronaArrays(input, 5 * R, reused);
    writeCoronaArrays(input, 5 * R, fresh);

    expect(reused).toEqual(fresh);
  });

  it("should treat an eye nearer than 1 m to the sun's centre as 1 m away (D-05)", () => {
    const atCentre = written({ noise: scattered }, 0);

    expect(atCentre).toEqual(written({ noise: scattered }, 1));
    expect(atCentre).not.toEqual(written({ noise: scattered }, 2));
  });
});

describe("coronaBoundingRadius", () => {
  it.each([0, R / 2, R, 2 * R, 50 * R])(
    "should reach the farthest vertex and no farther at d = %d m",
    (d) => {
      const coronaFlare = 0.0675;
      const arrays = written({ coronaFlare, noise: scattered }, d);

      expectClose(coronaBoundingRadius(R, coronaFlare, d), farthest(arrays));
    },
  );

  it("should always contain every vertex, and every value stay finite, for any eye distance (D-05)", () => {
    const worst = new Float32Array(CORONA_SAMPLES).fill(ALMOST_ONE);

    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 50, noNaN: true }),
        fc.double({ min: 0, max: 0.2, noNaN: true }),
        unitInterval(),
        unitInterval(),
        fc.float32Array({
          minLength: CORONA_SAMPLES,
          maxLength: CORONA_SAMPLES,
          min: 0,
          max: 1,
          maxExcluded: true,
          noNaN: true,
        }),
        (eyeRadii, coronaFlare, blending, stage, rvalue) => {
          const arrays = createCoronaArrays();

          writeCoronaArrays(
            { ...inputOf({ coronaFlare, blending, stage }), rvalue },
            eyeRadii * R,
            arrays,
          );

          expect(arrays.position.every(Number.isFinite)).toBe(true);
          expect(arrays.colour.every(Number.isFinite)).toBe(true);
          expect(arrays.alpha.every(Number.isFinite)).toBe(true);
          expect(farthest(arrays)).toBeLessThanOrEqual(
            coronaBoundingRadius(R, coronaFlare, eyeRadii * R) *
              (1 + FLOAT32_RELATIVE),
          );
        },
      ),
      {
        // Inside the sun, on its surface, and the narrowest corona at the
        // largest noise, where rings 1 to 3 come closest to ring 4.
        examples: [
          [0, 0.0285, 0.62, 0, worst],
          [0.5, 0.0285, 0.62, 0.5, worst],
          [1, 0.0285, 0.62, 1, worst],
          [2, 0, 1, 0.5, worst],
        ],
      },
    );
  });
});

describe("coronaRanrotSeed", () => {
  it("should pack Lave's last four seed bytes as seed_for_planet_description does (legacy_random.c:120-123, 177-189)", () => {
    expect(coronaRanrotSeed("56 173 156 20 29 21")).toBe(0x9c141d15);
    expect(coronaRanrotSeed(systemById("g0-s7").random_seed)).toBe(2618563861);
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7])(
    "should give every system of galaxy %i an unsigned 32-bit seed",
    (galaxy) => {
      const seeds = systemsOfGalaxy(galaxy).map((system) =>
        coronaRanrotSeed(system.random_seed),
      );

      expect(seeds).toHaveLength(256);
      for (const seed of seeds) {
        expect(Number.isInteger(seed)).toBe(true);
        expect(seed).toBeGreaterThanOrEqual(0);
        expect(seed).toBeLessThanOrEqual(0xffffffff);
      }
    },
  );

  it.each([
    ["nothing", ""],
    ["five bytes", "56 173 156 20 29"],
    ["seven bytes", "56 173 156 20 29 21 7"],
    ["a byte of 256", "56 173 256 20 29 21"],
    ["a negative byte", "56 173 -1 20 29 21"],
    ["a fraction", "56 173 1.5 20 29 21"],
    ["a letter", "56 173 x 20 29 21"],
    ["a hexadecimal byte", "56 173 0x1f 20 29 21"],
  ])("should throw for %s", (_what, randomSeed) => {
    expect(() => coronaRanrotSeed(randomSeed)).toThrow(/random_seed/);
  });
});

describe("createCoronaShimmer", () => {
  const lave = systemById("g0-s7");
  const oresri = systemById("g0-s43");

  it.each([
    { name: "Lave", system: lave },
    { name: "Oresri", system: oresri },
  ])(
    "should draw $name's hue offset, then its speed (OOSunEntity.m:83, 114, 146)",
    ({ system }) => {
      const random = createRanrot(coronaRanrotSeed(system.random_seed));
      const [q1, q2, q3, q4] = firstFour(random);

      const shimmer = shimmerOf(system);

      expect(shimmer.hueOffsetDegrees).toBeCloseTo(
        360 * 3 * 0.0038 * Math.abs(q1 - q2),
        12,
      );
      expect(shimmer.hueOffsetDegrees).toBeGreaterThan(0);
      expect(system.corona_shimmer).toBeGreaterThan(0);
      expect(shimmer.speed).toBeCloseTo(
        system.corona_shimmer * 2 + q3 * q4,
        12,
      );
    },
  );

  it("should draw a speed between 2/9 and 2 for a negative corona_shimmer (OOSunEntity.m:142-144)", () => {
    const random = createRanrot(coronaRanrotSeed(lave.random_seed));
    const [, , q3, q4] = firstFour(random);

    const shimmer = shimmerOf(lave, { coronaShimmer: -1 });

    expect(shimmer.speed).toBeCloseTo(1 / (0.5 + 2 * (q3 + q4)), 12);
  });

  it("should clamp corona_shimmer and corona_hues to [0, 1] (OOSunEntity.m:140, 146)", () => {
    const random = createRanrot(coronaRanrotSeed(lave.random_seed));
    const [, , q3, q4] = firstFour(random);

    const over = shimmerOf(lave, { coronaShimmer: 7, coronaHues: 3 });

    expect(over.speed).toBeCloseTo(2 + q3 * q4, 12);
    expect(over.blending).toBe(1);
    expect(shimmerOf(lave, { coronaHues: -2 }).blending).toBe(0);
    expect(shimmerOf(lave).blending).toBe(lave.corona_hues);
  });

  it("should start at stage 0 with the next 729 draws as its noise (OOSunEntity.m:153-155)", () => {
    const random = createRanrot(coronaRanrotSeed(lave.random_seed));
    draws(random, 4);

    const shimmer = shimmerOf(lave);

    expect(shimmer.stage).toBe(0);
    expect([...shimmer.rvalue]).toEqual(draws(random, CORONA_SAMPLES));
    for (const value of shimmer.rvalue) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(Number.isInteger(value * 65536)).toBe(true);
    }
  });

  it("should move the second noise set into the first and draw a new one when the stage passes 1 (OOSunEntity.m:294-301)", () => {
    const random = createRanrot(coronaRanrotSeed(lave.random_seed));
    draws(random, 4 + CORONA_SAMPLES);
    const shimmer = shimmerOf(lave);
    const before = [...shimmer.rvalue];

    const stages = stepUntilWrap(shimmer);

    const after = [...shimmer.rvalue];
    expect(after.slice(0, 360)).toEqual(before.slice(360, 720));
    expect(after.slice(360, 720)).toEqual(draws(random, 360));
    expect(after.slice(720)).toEqual(before.slice(720));
    // The stage keeps what lies past 1.
    expect(shimmer.stage).toBeCloseTo(
      stages.before + shimmer.speed * 0.25 - 1,
      12,
    );
  });

  it("should leave the noise alone until the stage passes 1", () => {
    const shimmer = shimmerOf(lave);
    const before = [...shimmer.rvalue];
    shimmer.step(0);

    for (let tick = 1; (tick + 1) * 0.25 * shimmer.speed < 1; tick += 1) {
      shimmer.step(tick * 0.25);
      expect([...shimmer.rvalue]).toEqual(before);
    }
  });

  it("should take only the refreshed values from a separate refresh generator", () => {
    const production = shimmerOf(lave);
    const separate = shimmerOf(lave, { refreshRandom: createRanrot(1) });
    expect(separate.rvalue).toEqual(production.rvalue);
    expect(separate.speed).toBe(production.speed);

    stepUntilWrap(production);
    stepUntilWrap(separate);

    expect([...separate.rvalue.subarray(360, 720)]).toEqual(
      draws(createRanrot(1), 360),
    );
    expect(separate.rvalue.subarray(0, 360)).toEqual(
      production.rvalue.subarray(0, 360),
    );
    expect(separate.rvalue.subarray(360, 720)).not.toEqual(
      production.rvalue.subarray(360, 720),
    );
  });

  it("should advance by speed x time, at most a quarter of a second a step (GameController.m:340-346)", () => {
    const shimmer = shimmerOf(lave);

    // The first call only sets the clock, whatever it reads.
    expect(shimmer.step(1_000)).toBe(false);
    expect(shimmer.stage).toBe(0);

    expect(shimmer.step(1_000.125)).toBe(true);
    expect(shimmer.stage).toBeCloseTo(0.125 * shimmer.speed, 12);

    expect(shimmer.step(1_010.125)).toBe(true);
    expect(shimmer.stage).toBeCloseTo((0.125 + 0.25) * shimmer.speed, 12);
  });

  it("should stand still while the clock does, and when it runs back", () => {
    const shimmer = shimmerOf(lave);
    shimmer.step(5);
    shimmer.step(5.1);
    const { stage } = shimmer;

    expect(shimmer.step(5.1)).toBe(false);
    expect(shimmer.step(3)).toBe(false);
    expect(shimmer.stage).toBe(stage);

    // From there it goes on at the clock's new reading.
    expect(shimmer.step(3.1)).toBe(true);
    expect(shimmer.stage).toBeCloseTo(stage + 0.1 * shimmer.speed, 12);
  });

  it("should always keep the stage in [0, 1] and say whether it moved", () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, noNaN: true, noDefaultInfinity: true })),
        fc.double({ noNaN: true }),
        (times, coronaShimmer) => {
          const shimmer = shimmerOf(lave, { coronaShimmer });

          for (const time of times) {
            const before = shimmer.stage;
            const moved = shimmer.step(time);
            expect(moved).toBe(shimmer.stage !== before);
            expect(shimmer.stage).toBeGreaterThanOrEqual(0);
            expect(shimmer.stage).toBeLessThanOrEqual(1);
          }
        },
      ),
    );
  });
});

describe("createCandidateShimmer (temporary, D-03)", () => {
  // D-03's bounds: waves of amplitudes that sum below 0.5, each at 0.2 to 2
  // times the shimmer's speed, in radians a second.
  const SLOWEST_RATE = 0.2;
  const FASTEST_RATE = 2;
  const LARGEST_SWING = 0.5;

  it("should keep the system's own hue offset, speed and noise strength", () => {
    fc.assert(
      fc.property(shimmerMakings(), (makings) => {
        const oolite = ooliteOf(makings);
        const candidate = candidateOf(makings);

        expect(candidate.hueOffsetDegrees).toBe(oolite.hueOffsetDegrees);
        expect(candidate.speed).toBe(oolite.speed);
        expect(candidate.blending).toBe(oolite.blending);
      }),
    );
  });

  it("should give the same noise for the same seed, and another for another", () => {
    const [first, second, other] = [7, 7, 8].map((seed) => {
      const shimmer = candidateOf({ ...MAKINGS, seed });
      runFor(shimmer, 3);
      return [...shimmer.rvalue];
    });

    expect(second).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it("should always hold values strictly between 0 and 1 that close around the ring", () => {
    fc.assert(
      fc.property(
        shimmerMakings(),
        fc.array(fc.double({ min: 0, noNaN: true, noDefaultInfinity: true })),
        (makings, times) => {
          const shimmer = candidateOf(makings);
          expectClosedField(shimmer);

          for (const time of times) {
            shimmer.step(time);
            expectClosedField(shimmer);
          }
        },
      ),
    );
  });

  it("should change its values whenever time passes, and say so", () => {
    const shimmer = candidateOf(MAKINGS);
    const before = [...shimmer.rvalue];

    // The first call only sets the clock, whatever it reads.
    expect(shimmer.step(1_000)).toBe(false);
    expect([...shimmer.rvalue]).toEqual(before);

    expect(shimmer.step(1_000 + 1 / 60)).toBe(true);
    const later = [...shimmer.rvalue];
    expect(later).not.toEqual(before);
    expect(shimmer.stage).toBe(0);

    // A clock that stands still or runs back moves nothing.
    expect(shimmer.step(1_000 + 1 / 60)).toBe(false);
    expect(shimmer.step(900)).toBe(false);
    expect([...shimmer.rvalue]).toEqual(later);
  });

  it("should cover at most a quarter of a second in one step, as Oolite's does", () => {
    const long = candidateOf(MAKINGS);
    const quarter = candidateOf(MAKINGS);
    for (const shimmer of [long, quarter]) shimmer.step(0);

    long.step(60);
    quarter.step(0.25);

    expect([...long.rvalue]).toEqual([...quarter.rvalue]);
  });

  it("should never jump between two frames", () => {
    const frame = 1 / 60;
    fc.assert(
      fc.property(shimmerMakings(), (makings) => {
        const shimmer = candidateOf(makings);
        // A wave of amplitude a and rate w moves by at most a w a second.
        const limit =
          LARGEST_SWING * FASTEST_RATE * shimmer.speed * frame + 1e-6;
        shimmer.step(0);

        for (let index = 1; index <= 20; index += 1) {
          const before = shimmer.rvalue.slice();
          shimmer.step(index * frame);
          const moved = shimmer.rvalue.map((value, i) =>
            Math.abs(value - (before[i] ?? NaN)),
          );
          expect(Math.max(...moved)).toBeLessThanOrEqual(limit);
        }
      }),
    );
  });

  it("should vary smoothly around the ring, at most 12 waves to the turn", () => {
    fc.assert(
      fc.property(shimmerMakings(), (makings) => {
        const { rvalue } = candidateOf(makings);
        const steepest = (LARGEST_SWING * 12 * Math.PI) / 180;

        for (let i = 0; i < 360; i += 1) {
          const rise = (rvalue[i + 1] ?? NaN) - (rvalue[i] ?? NaN);
          expect(Math.abs(rise)).toBeLessThanOrEqual(steepest);
        }
      }),
    );
  });

  it("should say how long its slowest wave takes", () => {
    fc.assert(
      fc.property(shimmerMakings(), (makings) => {
        const { slowestPeriodSeconds, speed } = candidateOf(makings);
        expect(slowestPeriodSeconds).toBeGreaterThanOrEqual(
          (2 * Math.PI) / (FASTEST_RATE * speed),
        );
        expect(slowestPeriodSeconds).toBeLessThanOrEqual(
          (2 * Math.PI) / (SLOWEST_RATE * speed),
        );
      }),
    );
  });

  it.each([1, 2, 3, 5, 8, 13, 21, 34])(
    "should give every value Oolite's mean of 0.5 over time (seed %i)",
    (seed) => {
      const shimmer = candidateOf({ ...MAKINGS, seed });
      // A cosine of rate w averages to at most 2 / (w T) over a time T, so over
      // T = 100 / (the slowest rate) the waves leave at most 0.5 x 0.02.
      const seconds = (100 * shimmer.slowestPeriodSeconds) / (2 * Math.PI);
      const steps = Math.ceil(seconds / 0.25);
      const sums = new Float64Array(362);

      for (let index = 0; index < steps; index += 1) {
        shimmer.step(index * 0.25);
        for (const [i] of sums.entries()) {
          sums[i] = (sums[i] ?? NaN) + (shimmer.rvalue[i] ?? NaN);
        }
      }

      for (const sum of sums) {
        expect(Math.abs(sum / steps - 0.5)).toBeLessThanOrEqual(0.01);
      }
    },
  );

  it("should leave the disc and ring 0 exactly as Oolite's shimmer draws them, at every step", () => {
    const [oolite, candidate] = [ooliteOf(MAKINGS), candidateOf(MAKINGS)];
    const drawn = (shimmer: CoronaShimmer) => {
      const arrays = createCoronaArrays();
      writeCoronaArrays(
        { ...inputOf({}), ...MAKINGS_COLOURS, ...shownBy(shimmer) },
        2 * R,
        arrays,
      );
      // The centre, the fan's rim and band ring 0; then rings 1 to 3.
      return {
        still: [
          ...arrays.position.subarray(0, 3 * 721),
          ...arrays.colour.subarray(0, 3 * 721),
          ...arrays.alpha,
        ],
        moving: [...arrays.colour.subarray(3 * 721)],
      };
    };

    for (let index = 0; index < 60; index += 1) {
      oolite.step(index * 0.1);
      candidate.step(index * 0.1);
      const [a, b] = [drawn(oolite), drawn(candidate)];
      expect(b.still).toEqual(a.still);
      expect(b.moving).not.toEqual(a.moving);
    }
  });
});

describe("billboardBasis", () => {
  // Worked by hand from OOMatrix.m:186-205 in Wegolite's axes: the arbitrary
  // axis is X on the Z axis and Z elsewhere, v1 = v0 x arbv, v2 = v0 x v1.
  it.each([
    { from: [0, 0, 1], v1: [0, 1, 0], v2: [-1, 0, 0], v0: [0, 0, 1] },
    { from: [0, 0, -1], v1: [0, -1, 0], v2: [-1, 0, 0], v0: [0, 0, -1] },
    { from: [0, 1, 0], v1: [1, 0, 0], v2: [0, 0, -1], v0: [0, 1, 0] },
    { from: [0, 5e8, 0], v1: [1, 0, 0], v2: [0, 0, -1], v0: [0, 1, 0] },
    // An eye at the sun's centre: Oolite's fallback, +Z (OOVector.h:247-253).
    { from: [0, 0, 0], v1: [0, 1, 0], v2: [-1, 0, 0], v0: [0, 0, 1] },
    // Off the axis by less than a square can hold: still the Z rule.
    { from: [1e-200, 0, 1], v1: [0, -1, 0], v2: [1, 0, 0], v0: [0, 0, 1] },
  ])("should turn the billboard for the sun at $from", (expected) => {
    const [x = NaN, y = NaN, depth = NaN] = expected.from;

    const basis = basisOf({ x, y, z: depth });

    for (const axis of ["v1", "v2", "v0"] as const) {
      expect(basis[axis].x, `${axis}.x`).toBeCloseTo(
        expected[axis][0] ?? NaN,
        12,
      );
      expect(basis[axis].y, `${axis}.y`).toBeCloseTo(
        expected[axis][1] ?? NaN,
        12,
      );
      expect(basis[axis].z, `${axis}.z`).toBeCloseTo(
        expected[axis][2] ?? NaN,
        12,
      );
    }
  });

  it("should always be orthonormal and right-handed, with v0 along the eye-to-sun line", () => {
    const component = fc.double({ noNaN: true, noDefaultInfinity: true });

    fc.assert(
      fc.property(component, component, component, (x, y, depth) => {
        const { v1, v2, v0 } = basisOf({ x, y, z: depth });

        for (const axis of [v1, v2, v0]) {
          expect(dotOf(axis, axis)).toBeCloseTo(1, 12);
        }
        expect(dotOf(v1, v2)).toBeCloseTo(0, 12);
        expect(dotOf(v1, v0)).toBeCloseTo(0, 12);
        expect(dotOf(v2, v0)).toBeCloseTo(0, 12);
        expect(dotOf(crossOf(v1, v2), v0)).toBeCloseTo(1, 12);

        const largest = Math.max(Math.abs(x), Math.abs(y), Math.abs(depth));
        if (largest === 0) return;
        const sun = { x: x / largest, y: y / largest, z: depth / largest };
        expect(dotOf(v0, sun)).toBeCloseTo(Math.sqrt(dotOf(sun, sun)), 12);
      }),
      {
        // The smallest and the largest numbers, where a plain length fails.
        examples: [
          [Number.MIN_VALUE, Number.MIN_VALUE, 1],
          [Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE],
        ],
      },
    );
  });
});

// Helpers

function systemById(id: string) {
  const system = galaxy0.find((candidate) => candidate.id === id);
  if (system === undefined) throw new Error(`no system ${id} in galaxy 0`);
  return system;
}

function systemsOfGalaxy(galaxy: number) {
  return z
    .array(SystemSchema)
    .parse(
      JSON.parse(
        readFileSync(
          new URL(
            `../../src/content/generated/systems/g${String(galaxy)}.json`,
            import.meta.url,
          ),
          "utf8",
        ),
      ),
    );
}

/** The next `count` values of a generator, in the order it gives them. */
function draws(random: Ranrot, count: number): number[] {
  return Array.from({ length: count }, () => random.randf());
}

/** The draws Oolite spends before the noise: two on the hue, two on the speed. */
function firstFour(random: Ranrot): readonly [number, number, number, number] {
  return [random.randf(), random.randf(), random.randf(), random.randf()];
}

/** The system's shimmer, seeded as `createSun` seeds it. */
function shimmerOf(
  system: ReturnType<typeof systemById>,
  changes: Partial<Parameters<typeof createCoronaShimmer>[0]> = {},
): CoronaShimmer {
  return createCoronaShimmer({
    random: createRanrot(coronaRanrotSeed(system.random_seed)),
    coronaShimmer: system.corona_shimmer,
    coronaHues: system.corona_hues,
    ...changes,
  });
}

/** Step by quarter seconds from 0 until the stage wraps once. */
function stepUntilWrap(shimmer: CoronaShimmer): { readonly before: number } {
  shimmer.step(0);
  for (let tick = 1; tick < 1_000; tick += 1) {
    const before = shimmer.stage;
    shimmer.step(tick * 0.25);
    if (shimmer.stage < before) return { before };
  }
  throw new Error("the stage never passed 1");
}

interface ShimmerMakings {
  readonly seed: number;
  readonly coronaShimmer: number;
  readonly coronaHues: number;
}

const MAKINGS: ShimmerMakings = {
  seed: 7,
  coronaShimmer: 0.5,
  coronaHues: 0.8,
};

const MAKINGS_COLOURS = {
  discColour: [80, 70, 60],
  outerCoronaColour: [60, 50, 30],
} as const;

/** A system's own numbers: any generator seed, and the compiled values' range with Oolite's -1. */
function shimmerMakings(): fc.Arbitrary<ShimmerMakings> {
  return fc.record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    coronaShimmer: fc.oneof(
      fc.constant(-1),
      fc.double({ min: 0.01, max: 1, noNaN: true }),
    ),
    coronaHues: unitInterval(),
  });
}

function ooliteOf({ seed, ...rest }: ShimmerMakings): CoronaShimmer {
  return createCoronaShimmer({ random: createRanrot(seed), ...rest });
}

function candidateOf({ seed, ...rest }: ShimmerMakings): CandidateShimmer {
  return createCandidateShimmer({ random: createRanrot(seed), ...rest });
}

function runFor(shimmer: CoronaShimmer, seconds: number): void {
  for (let time = 0; time <= seconds; time += 0.1) shimmer.step(time);
}

/** What `writeCoronaArrays` takes from a shimmer. */
function shownBy({ rvalue, stage, blending }: CoronaShimmer) {
  return { rvalue, stage, blending };
}

function expectClosedField({ rvalue, stage }: CandidateShimmer): void {
  expect(rvalue).toHaveLength(CORONA_SAMPLES);
  expect(rvalue.every((value) => value > 0 && value < 1)).toBe(true);
  expect(rvalue[360]).toBe(rvalue[0]);
  expect(rvalue[361]).toBe(rvalue[1]);
  expect(stage).toBe(0);
}

type InputChanges = Partial<Omit<CoronaInput, "rvalue" | "sunRadius">> & {
  /** The noise value at an index of the 729. */
  readonly noise?: (index: number) => number;
};

function inputOf({ noise = () => 0, ...changes }: InputChanges): CoronaInput {
  return {
    sunRadius: R,
    coronaFlare: 0.0285,
    discColour: [80, 80, 80],
    outerCoronaColour: [60, 60, 60],
    blending: 1,
    stage: 0,
    rvalue: Float32Array.from({ length: CORONA_SAMPLES }, (_, k) => noise(k)),
    ...changes,
  };
}

function written(changes: InputChanges, cameraDistance: number): CoronaArrays {
  const arrays = createCoronaArrays();
  writeCoronaArrays(inputOf(changes), cameraDistance, arrays);
  return arrays;
}

/** A fixed, irregular noise pattern in [0, 1). */
function scattered(index: number): number {
  return ((index * 271) % CORONA_SAMPLES) / CORONA_SAMPLES;
}

function vertexOf(arrays: CoronaArrays, vertex: number) {
  const x = arrays.position[vertex * 3] ?? NaN;
  const y = arrays.position[vertex * 3 + 1] ?? NaN;
  return {
    x,
    y,
    z: arrays.position[vertex * 3 + 2] ?? NaN,
    lateral: Math.hypot(x, y),
    colour: [
      arrays.colour[vertex * 3] ?? NaN,
      arrays.colour[vertex * 3 + 1] ?? NaN,
      arrays.colour[vertex * 3 + 2] ?? NaN,
    ] as const,
    alpha: arrays.alpha[vertex] ?? NaN,
  };
}

/** Vertex `i` of band ring `ring`: the centre and the fan's rim come first. */
function ringVertex(
  arrays: CoronaArrays,
  ring: (typeof RINGS)[number],
  i: number,
) {
  return vertexOf(arrays, 361 + 360 * ring + i);
}

/** The vertices of ring 1 that move when one noise value rises from 0. */
function verticesMovedBy(index: number, stage: number): number[] {
  const still = written({ stage }, 3 * R);
  const raised = written(
    { stage, noise: (k) => (k === index ? 0.5 : 0) },
    3 * R,
  );
  return Array.from({ length: 360 }, (_, i) => i).filter(
    (i) =>
      Math.abs(
        ringVertex(raised, 1, i).lateral / ringVertex(still, 1, i).lateral - 1,
      ) > 1e-4,
  );
}

function farthest(arrays: CoronaArrays): number {
  let largest = 0;
  for (let vertex = 0; vertex < CORONA_VERTEX_COUNT; vertex += 1) {
    const { x, y, z: depth } = vertexOf(arrays, vertex);
    largest = Math.max(largest, Math.hypot(x, y, depth));
  }
  return largest;
}

function expectClose(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(
    Math.abs(expected) * FLOAT32_RELATIVE,
  );
}

function expectRgb(
  actual: readonly [number, number, number],
  expected: readonly [number, number, number],
): void {
  for (const channel of [0, 1, 2] as const) {
    expectClose(actual[channel], expected[channel]);
  }
}

function unitInterval(): fc.Arbitrary<number> {
  return fc.double({ min: 0, max: 1, noNaN: true });
}

function basisOf(sunFromEye: Vec3): BillboardBasis {
  const out = {
    v1: { x: 0, y: 0, z: 0 },
    v2: { x: 0, y: 0, z: 0 },
    v0: { x: 0, y: 0, z: 0 },
  };
  billboardBasis(sunFromEye, out);
  return out;
}

function dotOf(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function crossOf(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
