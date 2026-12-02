// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A wreck's burn-down against real Oolite (Phase 23 plan 02, FIDELITY E-80,
 * WORLD-17).
 *
 * `tests/fixtures/oolite-reference/wreck-lifetime.json` holds numbers read
 * from Oolite 1.93.1-255 in the reference container (`tools/oolite-reference/
 * README.md`, section "Wreck lifetime measurement (Phase 23)"): six wrecks with
 * the state `addWreckageFrom` gives one (temperature 1000, heat insulation
 * 1e7, energy the half-lifetime, `Universe.m:5503-5517`), each logged at every
 * frame callback from its creation to the update that destroyed it. Every
 * measured number is the string `String(value)` exactly as the probe logged it.
 *
 * Three claims, each through `wreckHeatDrain`, the function `stepDebris`
 * applies every tick:
 *
 * - Frame by frame: fed Oolite's own frame times (the age is the sum of the
 *   frame times so far, the first update after the creation being one frame
 *   old), Wegolite's energy matches every logged sample within 0.01 points
 *   (Oolite's energy and temperature are floats) and the wreck dies in the same
 *   update.
 * - At the run's mean frame time and at Wegolite's own tick (1/120 s), the
 *   lifetime matches the measured one within the frame quantisation: Oolite
 *   only notices the death at the end of a frame, so the measured lifetime
 *   overshoots the continuous one by less than its longest frame, and a fixed
 *   step overshoots by less than one step.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { DT } from "../../../src/sim/time.js";
import {
  WRECK_START_TEMPERATURE,
  wreckHeatDrain,
} from "../../../src/sim/world/debris.js";

/** Oolite's `SHIP_MAX_CABIN_TEMP` (`ShipEntity.h:69`): the JS temperature is a ratio to it. */
const SHIP_MAX_CABIN_TEMP = 256;
/** Energy tolerance of the frame-by-frame replay, in points (float32 energy and temperature). */
const ENERGY_TOLERANCE = 0.01;
const WHO = "FIDELITY E-80, plan 23-02";

/** A measured number: the exact string a JS number prints as. */
const MeasuredNumber = z
  .string()
  .refine(
    (text) => Number.isFinite(Number(text)) && String(Number(text)) === text,
    { message: "not the String(value) of a finite number" },
  )
  .transform(Number);

const Sample = z.object({
  frame: MeasuredNumber,
  dt: MeasuredNumber,
  t: MeasuredNumber,
  energy: MeasuredNumber,
  temperatureRatio: MeasuredNumber,
});

const Wreck = z.object({
  id: MeasuredNumber,
  dataKey: z.string().min(1),
  createdFrame: MeasuredNumber,
  startEnergy: MeasuredNumber,
  startTemperatureRatio: MeasuredNumber,
  heatInsulation: MeasuredNumber,
  samples: z.array(Sample),
  goneFrame: MeasuredNumber,
  lifetime: MeasuredNumber,
  frameCount: MeasuredNumber,
  finalEnergy: MeasuredNumber,
  finalDt: MeasuredNumber,
});
type MeasuredWreck = z.infer<typeof Wreck>;

const Fixture = z.object({
  source: z.object({
    oolite: z.literal("1.93.1-255"),
    appimageSha256: z.string().regex(/^[0-9a-f]{64}$/),
    probe: z.string().min(1),
  }),
  noWreckRun: z.object({
    kills: MeasuredNumber,
    noWreck: MeasuredNumber,
    killFrameDts: z.array(MeasuredNumber),
  }),
  frames: z
    .array(z.object({ frame: MeasuredNumber, dt: MeasuredNumber }))
    .min(1),
  wrecks: z.array(Wreck).min(1),
});

const fixture = Fixture.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../../fixtures/oolite-reference/wreck-lifetime.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);

/** Oolite's frame time of each update, by frame number. */
const frameDt = new Map(fixture.frames.map((f) => [f.frame, f.dt]));

function dtOf(frame: number): number {
  const dt = frameDt.get(frame);
  if (dt === undefined)
    throw new Error(`no frame time for frame ${String(frame)}`);
  return dt;
}

/** The frame times a wreck lived through, the first update after its creation first. */
function framesOf(wreck: MeasuredWreck): number[] {
  const dts: number[] = [];
  for (
    let frame = wreck.createdFrame + 1;
    frame <= wreck.goneFrame;
    frame += 1
  ) {
    dts.push(dtOf(frame));
  }
  return dts;
}

/** Wegolite's energy after each of `dts`, burning down from `energy`, until it reaches 0. */
function burn(energy: number, dts: readonly number[]): number[] {
  const out: number[] = [];
  let e = energy;
  let age = 0;
  for (const dt of dts) {
    age += dt;
    e -= wreckHeatDrain(age, dt);
    out.push(e);
    if (e <= 0) break;
  }
  return out;
}

/** Wegolite's lifetime at a fixed step: steps until the energy reaches 0, times the step. */
function lifetimeAt(energy: number, dt: number): number {
  let e = energy;
  let steps = 0;
  while (e > 0) {
    steps += 1;
    if (steps > 1_000_000) throw new Error("the wreck never burns out");
    e -= wreckHeatDrain(steps * dt, dt);
  }
  return steps * dt;
}

const burnDts = fixture.frames.map((f) => f.dt);
const meanDt = burnDts.reduce((sum, dt) => sum + dt, 0) / burnDts.length;
const longestDt = Math.max(...burnDts);

describe("the wreck burn-down against Oolite 1.93.1-255 (E-80)", () => {
  it("the fixture is a real measurement: every wreck starts at temperature 1000 and burns out", () => {
    expect(fixture.wrecks.length).toBeGreaterThanOrEqual(3);
    for (const wreck of fixture.wrecks) {
      expect(wreck.startTemperatureRatio * SHIP_MAX_CABIN_TEMP).toBe(
        WRECK_START_TEMPERATURE,
      );
      expect(wreck.heatInsulation).toBe(1e7);
      expect(wreck.finalEnergy).toBeLessThanOrEqual(0);
      expect(wreck.frameCount).toBe(wreck.goneFrame - wreck.createdFrame);
      expect(wreck.samples.length).toBe(wreck.frameCount - 1);
      const sum = framesOf(wreck).reduce((s, dt) => s + dt, 0);
      expect(Math.abs(sum - wreck.lifetime)).toBeLessThan(1e-9);
    }
    // The first run's kills all left no wreck: the frame time was over the 0.125 s gate.
    expect(fixture.noWreckRun.noWreck).toBe(fixture.noWreckRun.kills);
    for (const dt of fixture.noWreckRun.killFrameDts) {
      expect(dt).toBeGreaterThanOrEqual(0.125);
    }
  });

  it("frame by frame at Oolite's frame times, the energy and the dying update match", () => {
    for (const wreck of fixture.wrecks) {
      const energies = burn(wreck.startEnergy, framesOf(wreck));
      expect(
        energies.length,
        `${WHO}: wreck ${String(wreck.id)} (energy ${String(wreck.startEnergy)}) dies in update ${String(energies.length)}, Oolite in ${String(wreck.frameCount)}`,
      ).toBe(wreck.frameCount);
      const measured = [
        ...wreck.samples.map((s) => s.energy),
        wreck.finalEnergy,
      ];
      measured.forEach((energy, k) => {
        const ours = energies[k] ?? Number.NaN;
        expect(
          Math.abs(ours - energy),
          `${WHO}: wreck ${String(wreck.id)} update ${String(k + 1)}: Wegolite ${String(ours)}, Oolite ${String(energy)}`,
        ).toBeLessThanOrEqual(ENERGY_TOLERANCE);
      });
      // The temperature Oolite logged is the one the drain used: 1000 - 10 x age.
      for (const sample of wreck.samples) {
        expect(
          Math.abs(
            sample.temperatureRatio * SHIP_MAX_CABIN_TEMP -
              (WRECK_START_TEMPERATURE - 10 * sample.t),
          ),
        ).toBeLessThan(1e-3);
      }
    }
  });

  it.each([
    ["the run's mean frame time", meanDt],
    ["Wegolite's tick (1/120 s)", DT],
  ])(
    "the lifetime at %s is the measured one within the frame quantisation",
    (_label, dt) => {
      for (const wreck of fixture.wrecks) {
        const ours = lifetimeAt(wreck.startEnergy, dt);
        const tolerance = longestDt + dt;
        expect(
          Math.abs(ours - wreck.lifetime),
          `${WHO}: wreck ${String(wreck.id)} (energy ${String(wreck.startEnergy)}) lives ${String(ours)} s at dt ${String(dt)}, Oolite ${String(wreck.lifetime)} s (tolerance ${String(tolerance)} s)`,
        ).toBeLessThanOrEqual(tolerance);
      }
    },
  );
});
