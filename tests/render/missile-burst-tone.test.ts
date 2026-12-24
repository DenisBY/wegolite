// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile's explosion after the game's tone map (Phase 35, D-06, D-08).
 * The approved mockup's colours are display values (`35-EXPLOSION-MOCKUP.md`
 * writes them straight to the screen), while the game sends every sprite
 * through Oolite's `ACESFilm` and its `pow(1/2.2)` encode; the CPU twin is
 * `ooliteAcesFilm` and `ooliteEncode` (`src/render/oolite-output.ts`), as in
 * `collapse-tone.test.ts`.
 *
 * Each segment's colour, read from the layer's instance buffer or from the
 * heat table its shader is written from, must show the mockup's value within
 * 10% per channel, with a floor of 2/255. A full channel counts as 0.95, the
 * value the gains aim at: a display of 1 would need an infinite input. The
 * expected values are the mockup's, written here.
 */

import { describe, expect, it } from "vitest";
import * as THREE from "three";

import {
  MISSILE_HEAT_INPUT,
  createMissileBurstLayer,
  missileHeatLight,
} from "../../src/render/bodies/missile-burst.js";
import type {
  MissileBurstLayer,
  MissileBurstLook,
} from "../../src/render/bodies/missile-burst.js";
import {
  ooliteAcesFilm,
  ooliteEncode,
} from "../../src/render/oolite-output.js";
import { vec } from "../../src/sim/math.js";

type Rgb = readonly [number, number, number];

const BLUR = 0;
const FLASH = 1;
const FIRE = 3;
const STREAK = 4;
const GLINT = 8;

/** What a full channel shows. */
const FULL = 0.95;

/**
 * The absolute tolerance of the blue channel at heat 0.2 and 0.4, the only two
 * values the 10% rule cannot hold: the tone map mixes red into blue, so a deep
 * red shows more blue than the mockup although the table's blue is already 0.
 */
const UNREACHABLE_BLUE = 0.06;

function layerAt(look: MissileBurstLook, t: number): MissileBurstLayer {
  const layer = createMissileBurstLayer(() => new THREE.Texture(), "/base/");
  layer.add(vec(0, 0, 0), vec(0, 0, -1), look, 0);
  layer.update(vec(0, 0, 0), new THREE.Quaternion(), t);
  return layer;
}

function arrayOf(layer: MissileBurstLayer, name: string): Float32Array {
  const attribute = layer.mesh.geometry.getAttribute(name);
  if (!(attribute instanceof THREE.InstancedBufferAttribute)) {
    throw new Error(`no ${name} attribute`);
  }
  return attribute.array as Float32Array;
}

/** The colours of one kind's sprites, `t` seconds after the start, in emit order. */
function colours(look: MissileBurstLook, t: number, kind: number): Rgb[] {
  const layer = layerAt(look, t);
  const geometry = layer.mesh.geometry;
  if (!(geometry instanceof THREE.InstancedBufferGeometry)) {
    throw new Error("not an instanced geometry");
  }
  const colour = arrayOf(layer, "iColour");
  const shape = arrayOf(layer, "iShape");
  const out: Rgb[] = [];
  for (let i = 0; i < geometry.instanceCount; i += 1) {
    if (shape[i * 4] !== kind) continue;
    out.push([
      colour[i * 3] ?? 0,
      colour[i * 3 + 1] ?? 0,
      colour[i * 3 + 2] ?? 0,
    ]);
  }
  return out;
}

/** The game's display value of a sprite colour: the tone map and the encode. */
function display(colour: Rgb): Rgb {
  const [r, g, b] = ooliteAcesFilm(colour);
  return [ooliteEncode(r), ooliteEncode(g), ooliteEncode(b)];
}

/** What one channel may miss the mockup's value by. */
function tolerance(value: number): number {
  return Math.max(0.1 * Math.min(value, FULL), 2 / 255);
}

function expectShown(
  colour: Rgb | undefined,
  mockup: Rgb,
  blue = tolerance(mockup[2]),
): void {
  if (colour === undefined) throw new Error("the segment draws no sprite");
  const allowed = [tolerance(mockup[0]), tolerance(mockup[1]), blue];
  display(colour).forEach((shown, channel) => {
    const target = Math.min(mockup[channel] ?? Number.NaN, FULL);
    expect(
      Math.abs(shown - target),
      `channel ${String(channel)}: shown ${String(shown)}, mockup ${String(target)}`,
    ).toBeLessThanOrEqual(allowed[channel] ?? 0);
  });
}

describe("the missile's explosion after the game's tone map: the segments of one colour", () => {
  // A flake of a detonation is at full level from 0.5 s until 0.4 s before its
  // end (life 1.4 s or more), and turns from warm to cool until 0.9 s.
  const warm = (t: number): Rgb => {
    const cool = Math.min(1, t / 0.9);
    return [1, 0.8 + 0.12 * cool, 0.5 + 0.35 * cool];
  };
  const peaks: readonly {
    readonly name: string;
    readonly look: MissileBurstLook;
    readonly t: number;
    readonly kind: number;
    readonly index: number;
    readonly mockup: Rgb;
  }[] = [
    {
      name: "the detonation's flash",
      look: "detonation",
      t: 0,
      kind: FLASH,
      index: 0,
      mockup: [1, 1, 0.94],
    },
    {
      name: "the detonation's core",
      look: "detonation",
      t: 0,
      kind: BLUR,
      index: 0,
      mockup: [1, 1, 0.9],
    },
    {
      name: "the detonation's light",
      look: "detonation",
      t: 0,
      kind: BLUR,
      index: 1,
      mockup: [0.42, 0.18900000000000003, 0.04116],
    },
    {
      name: "a detonation's flake at its first full level",
      look: "detonation",
      t: 0.5,
      kind: GLINT,
      index: 0,
      mockup: warm(0.5),
    },
    {
      name: "a detonation's flake half way to cool",
      look: "detonation",
      t: 0.7,
      kind: GLINT,
      index: 0,
      mockup: warm(0.7),
    },
    {
      name: "a detonation's cool flake",
      look: "detonation",
      t: 0.95,
      kind: GLINT,
      index: 0,
      mockup: [1, 0.92, 0.85],
    },
    {
      name: "the break-up's light",
      look: "breakup",
      t: 0,
      kind: BLUR,
      index: 0,
      mockup: [0.8, 0.456, 0.136],
    },
    {
      name: "a break-up's flake",
      look: "breakup",
      t: 0.5,
      kind: GLINT,
      index: 0,
      mockup: [0.8, 0.72, 0.624],
    },
  ];

  for (const { name, look, t, kind, index, mockup } of peaks) {
    it(`shows ${name} as the mockup's ${mockup.map((v) => v.toFixed(2)).join(", ")}`, () => {
      expectShown(colours(look, t, kind)[index], mockup);
    });
  }

  it("shows a detonation's young flake, at the level it would have, as the mockup's warm white", () => {
    // Young flakes are faint: full level comes at 0.5 s. Take the level, which
    // enters raised to 2.2, out.
    const t = 0.21;
    const level = Math.pow((t - 0.2) / 0.3, 2.2);
    const [flake] = colours("detonation", t, GLINT);
    if (flake === undefined) throw new Error("no flake");
    const full: Rgb = [flake[0] / level, flake[1] / level, flake[2] / level];
    expectShown(full, warm(t));
  });

  // Part way through its fade a segment shows the mockup's value within a tenth
  // of full scale. A level that entered the tone map as it is would show the
  // flash, the core and the flakes 0.24 to 0.53 too bright.
  for (const { name, look, t, kind, index, red } of [
    {
      name: "the detonation's flash",
      look: "detonation",
      t: 0.08,
      kind: FLASH,
      index: 0,
      red: 0.25,
    },
    {
      name: "the detonation's core",
      look: "detonation",
      t: 0.132,
      kind: BLUR,
      index: 0,
      red: 0.4 ** 1.5,
    },
    {
      name: "the detonation's light",
      look: "detonation",
      t: 0.5,
      kind: BLUR,
      index: 0,
      red: 0.42 * 0.5 ** 1.4,
    },
    {
      name: "a detonation's flake",
      look: "detonation",
      t: 0.29,
      kind: GLINT,
      index: 0,
      red: 0.3,
    },
    {
      name: "the break-up's light",
      look: "breakup",
      t: 0.2,
      kind: BLUR,
      index: 0,
      red: 0.8 * 0.5 ** 1.4,
    },
    {
      name: "a break-up's flake",
      look: "breakup",
      t: 0.048,
      kind: GLINT,
      index: 0,
      red: 0.8 * 0.4,
    },
  ] as const) {
    it(`fades ${name} as the mockup does: red ${red.toFixed(2)} at ${String(t)} s`, () => {
      const [shown] = display(colours(look, t, kind)[index] ?? [0, 0, 0]);
      expect(Math.abs(shown - red)).toBeLessThan(0.1);
    });
  }
});

describe("the missile's explosion after the game's tone map: fire and streaks", () => {
  const STOPS: readonly { readonly heat: number; readonly mockup: Rgb }[] = [
    { heat: 0, mockup: [0, 0, 0] },
    { heat: 0.2, mockup: [0.62, 0.14, 0.03] },
    { heat: 0.4, mockup: [1, 0.42, 0.08] },
    { heat: 0.6, mockup: [1, 0.72, 0.26] },
    { heat: 0.8, mockup: [1, 0.93, 0.62] },
    { heat: 1, mockup: [1, 1, 1] },
  ];
  const at = (heat: number, level: number): Rgb => [
    missileHeatLight(heat, level, 0),
    missileHeatLight(heat, level, 1),
    missileHeatLight(heat, level, 2),
  ];

  for (const { heat, mockup } of STOPS) {
    it(`shows heat ${String(heat)} as the mockup's ${mockup.join(", ")}`, () => {
      const unreachable = heat === 0.2 || heat === 0.4;
      expectShown(
        at(heat, 1),
        mockup,
        unreachable ? UNREACHABLE_BLUE : undefined,
      );
    });
  }

  it("fades as the mockup does: a level multiplies what is shown, not what enters the tone map", () => {
    const [faint] = display(at(0.6, 0.25));
    expect(faint).toBeGreaterThan(0.15);
    expect(faint).toBeLessThan(0.3);
    const [strong] = display(at(0.6, 0.72));
    expect(strong).toBeGreaterThan(0.75);
    expect(strong).toBeLessThan(0.9);
  });

  it("colours the streaks by that table: a spark starts at heat 0.95 and full level", () => {
    // The first six streaks are the shards, the sparks follow.
    const spark = colours("detonation", 0, STREAK)[6];
    expectShown(spark, [1, 0.9825, 0.905]);
    at(0.95, 1).forEach((value, channel) => {
      expect(spark?.[channel]).toBeCloseTo(value, 5);
    });
  });

  it("hands the shader the level of the fire, raised to the same power", () => {
    // The shader multiplies the ramp by it; heat 0.6 is the ramp's fourth row.
    const row = MISSILE_HEAT_INPUT[3] ?? [0, 0, 0];
    const shownRed = (look: MissileBurstLook): number => {
      const [puff] = colours(look, 0.1, FIRE);
      if (puff === undefined) throw new Error("no puff");
      return display([row[0] * puff[0], row[1] * puff[1], row[2] * puff[2]])[0];
    };
    // A detonation's puffs burn at 0.72, a break-up's at 0.9.
    expect(shownRed("detonation")).toBeGreaterThan(0.75);
    expect(shownRed("detonation")).toBeLessThan(0.9);
    expect(Math.abs(shownRed("breakup") - 0.9)).toBeLessThanOrEqual(
      tolerance(0.9),
    );
  });

  it("holds the same 18 numbers in the shader's ramp, and fades every shape there by the same power", () => {
    const { material } = layerAt("detonation", 0).mesh;
    if (!(material instanceof THREE.ShaderMaterial)) {
      throw new Error("not a shader material");
    }
    const source = material.fragmentShader;
    const start = source.indexOf("vec3 heatRamp(float h) {");
    const body = source.slice(start, source.indexOf("}", start));
    const numbers = [...body.matchAll(/vec3\(([^)]*)\)/g)].map((match) =>
      (match[1] ?? "").split(",").map(Number),
    );
    expect(numbers).toEqual(MISSILE_HEAT_INPUT);
    expect(numbers.flat()).toHaveLength(18);
    expect(source).toContain("#define FADE_POWER 2.2");
    expect(source).toMatch(
      /gl_FragColor = vec4\(vColour \* tint \* pow\(level, FADE_POWER\), 1\.0\);/,
    );
  });
});
