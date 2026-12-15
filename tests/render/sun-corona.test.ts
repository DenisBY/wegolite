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
  coronaWidth,
  createCoronaArrays,
  writeCoronaArrays,
} from "../../src/render/bodies/sun-corona.js";
import type {
  BillboardBasis,
  CoronaArrays,
  CoronaInput,
} from "../../src/render/bodies/sun-corona.js";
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

  describe.each(SYSTEMS)("at the mean noise 0.5, $name", ({ id }) => {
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
        outerCoronaColour: sunOuterCoronaColour(system.sun_color),
        noise: () => 0.5,
      },
      7 * R,
    );

    it.each(RINGS)(
      "should draw ring %i at coronaProfile's mean radius (OOSunEntity.m:459-480)",
      (ring) => {
        for (let i = 0; i < 360; i += 1) {
          expectClose(ringVertex(arrays, ring, i).lateral / R, meanRadii[ring]);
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
        )(meanRadii[ring]);

        for (let i = 0; i < 360; i += 1) {
          const { colour, alpha } = ringVertex(arrays, ring, i);
          for (const channel of [0, 1, 2] as const) {
            expectClose(colour[channel] * alpha, mean[channel] * scale);
          }
        }
      },
    );
  });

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
