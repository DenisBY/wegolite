// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's sun light (`OOSunEntity.m:70, 90-97`) and ambient light
 * (`Universe.m:1937-1948`) for the four systems the Phase 22.3 capture
 * measured, against values worked by hand from those formulas on the
 * compiled galaxy-0 records (WORLD-23, WORLD-24).
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  ambientColourFor,
  sceneLightingFor,
  sunLightFor,
  type Rgb,
} from "../../src/render/lighting";

const compiledSystem = z.object({
  name: z.string(),
  sun_color: z.array(z.number()),
  ambient_level: z.number(),
});
type CompiledSystem = z.infer<typeof compiledSystem>;

/** Hand values (plan 22.3-05 interfaces): Oolite's formulas on the compiled records. */
const HAND: Record<
  string,
  { id: number; diffuse: Rgb; specular: Rgb; ambient: Rgb }
> = {
  Lave: {
    id: 7,
    diffuse: [1, 1, 1],
    specular: [1, 1, 1],
    ambient: [0.025, 0.025, 0.025],
  },
  Oresri: {
    id: 43,
    diffuse: [0.933221, 0.885, 0.726993],
    specular: [0.866443, 0.77, 0.453986],
    ambient: [0.022615, 0.020967, 0.016005],
  },
  Isence: {
    id: 35,
    diffuse: [0.934049, 0.901154, 0.733173],
    specular: [0.868098, 0.802309, 0.466346],
    ambient: [0.022644, 0.021512, 0.016186],
  },
  Biramabi: {
    id: 228,
    diffuse: [0.723296, 0.910657, 0.937846],
    specular: [0.446591, 0.821313, 0.875693],
    ambient: [0.015897, 0.021836, 0.022776],
  },
};

describe("sunLightFor", () => {
  for (const [name, hand] of Object.entries(HAND)) {
    it(`should give ${name}'s diffuse and specular light as Oolite does`, () => {
      // Arrange
      const system = galaxySystem(0, hand.id);

      // Act
      const light = sunLightFor(system.sun_color);

      // Assert
      expect(system.name).toBe(name);
      expectRgbClose(light.diffuse, hand.diffuse, 1e-6);
      expectRgbClose(light.specular, hand.specular, 1e-6);
    });
  }

  it("should turn a white sun into a white light", () => {
    // Act
    const light = sunLightFor([1, 1, 1, 1]);

    // Assert
    expect(light).toEqual({ diffuse: [1, 1, 1], specular: [1, 1, 1] });
  });

  it("should read a non-finite component as the neutral white sun", () => {
    // Act
    const light = sunLightFor([Number.NaN, 0, Number.POSITIVE_INFINITY]);

    // Assert
    expect(light.specular).toEqual([1, 0.3, 1]);
    expect(light.diffuse).toEqual([1, 0.65, 1]);
  });

  it("should clamp an out-of-range component to [0, 1]", () => {
    // Act
    const light = sunLightFor([2, -1, 0.5]);

    // Assert
    expectRgbClose(light.specular, [1, 0.3, 0.65], 1e-12);
  });
});

describe("ambientColourFor", () => {
  for (const [name, hand] of Object.entries(HAND)) {
    it(`should give ${name}'s ambient light from the raw sky colour and the sun's diffuse`, () => {
      // Arrange
      const system = galaxySystem(0, hand.id);
      const { diffuse } = sunLightFor(system.sun_color);

      // Act
      const ambient = ambientColourFor(
        system.sun_color,
        diffuse,
        system.ambient_level,
      );

      // Assert
      expectRgbClose(ambient, hand.ambient, 1e-6);
    });
  }

  it("should be dark at an ambient level of -1 (clamped to 0)", () => {
    // Act
    const ambient = ambientColourFor([1, 1, 1], [1, 1, 1], -1);

    // Assert
    expect(ambient).toEqual([0, 0, 0]);
  });

  it("should be dark at a non-finite ambient level", () => {
    // Act
    const ambient = ambientColourFor([1, 1, 1], [1, 1, 1], Number.NaN);

    // Assert
    expect(ambient).toEqual([0, 0, 0]);
  });

  it("should clamp the ambient level at 10, as setAmbientLightLevel: does", () => {
    // Act
    const atTen = ambientColourFor([1, 1, 1], [1, 1, 1], 10);
    const atTwenty = ambientColourFor([1, 1, 1], [1, 1, 1], 20);

    // Assert
    expectRgbClose(atTen, [2.5, 2.5, 2.5], 1e-12);
    expect(atTwenty).toEqual(atTen);
  });

  it("should read a NaN sky component as white", () => {
    // Act
    const ambient = ambientColourFor([Number.NaN, 1, 1], [1, 1, 1], 1);

    // Assert
    expectRgbClose(ambient, [0.25, 0.25, 0.25], 1e-12);
  });
});

describe("sceneLightingFor", () => {
  for (const [name, hand] of Object.entries(HAND)) {
    it(`should give ${name}'s scene Oolite's sun diffuse, sun specular and ambient colours`, () => {
      // Arrange
      const system = galaxySystem(0, hand.id);

      // Act
      const lighting = sceneLightingFor(system.sun_color, system.ambient_level);

      // Assert
      expect(system.name).toBe(name);
      expectRgbClose(lighting.sunDiffuse, hand.diffuse, 1e-6);
      expectRgbClose(lighting.sunSpecular, hand.specular, 1e-6);
      expectRgbClose(lighting.ambient, hand.ambient, 1e-6);
    });
  }

  it("should light a corrupt record finitely: a NaN colour as white, a NaN level as no ambient", () => {
    // Act
    const lighting = sceneLightingFor(
      [Number.NaN, Number.NaN, Number.NaN],
      Number.NaN,
    );

    // Assert
    expect(lighting).toEqual({
      sunDiffuse: [1, 1, 1],
      sunSpecular: [1, 1, 1],
      ambient: [0, 0, 0],
    });
  });
});

describe("the compiled systems", () => {
  it("should give every one of the 2,048 systems an in-range sun colour and a finite ambient level", () => {
    // Arrange
    const systems = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((g) => galaxy(g));

    // Act
    const outOfRange = systems.filter(
      (system) =>
        system.sun_color.length < 3 ||
        system.sun_color
          .slice(0, 3)
          .some((c) => !Number.isFinite(c) || c < 0 || c > 1) ||
        !Number.isFinite(system.ambient_level),
    );

    // Assert
    expect(systems).toHaveLength(2048);
    expect(outOfRange.map((system) => system.name)).toEqual([]);
  });
});

// Helpers

function galaxy(index: number): CompiledSystem[] {
  const raw: unknown = JSON.parse(
    readFileSync(
      new URL(
        `../../src/content/generated/systems/g${index}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
  return z.array(compiledSystem).parse(raw);
}

function galaxySystem(index: number, id: number): CompiledSystem {
  const system = galaxy(index)[id];
  if (system === undefined)
    throw new Error(`no system ${id} in galaxy ${index}`);
  return system;
}

function expectRgbClose(actual: Rgb, expected: Rgb, tolerance: number): void {
  for (const i of [0, 1, 2] as const) {
    expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(tolerance);
  }
}
