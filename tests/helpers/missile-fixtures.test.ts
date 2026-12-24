// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The reader of the recorded missile flights and blasts (Phase 35 plan 01):
 * what it accepts, how much it returns, and that every pose arrives in
 * Wegolite's axes. No port is compared here; plans 35-04 and 35-05 do that.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import {
  missileBlasts,
  missileFlights,
  missileSteps,
  parseMissileBlasts,
  parseMissileFlights,
} from "./missile-fixtures.js";

function fixtureText(name: string): string {
  return readFileSync(
    new URL(`../fixtures/oolite-reference/${name}`, import.meta.url),
    "utf8",
  );
}

const FLIGHTS = fixtureText("missile-flights.json");
const BLASTS = fixtureText("missile-blast.json");

/** Replaces the one occurrence of `from`; a case that no longer matches the file fails here. */
function edited(text: string, from: string, to: string): unknown {
  expect(text.split(from)).toHaveLength(2);
  return JSON.parse(text.replace(from, to));
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function minus(a: Vec3, b: Vec3): Vec3 {
  return vec(a.x - b.x, a.y - b.y, a.z - b.z);
}

function length(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

/** Oolite's distance measure of a blast: from the victim's hull, in units of 32.5 m. */
function blastDistance(row: ReturnType<typeof missileBlasts>[number]): number {
  const gap = minus(row.victimPosition, row.missilePosition);
  return (length(gap) - row.victimRadius) / 32.5;
}

describe("the recorded missile flights", () => {
  const flights = missileFlights();

  it("are the six flights with a constant update order", () => {
    expect(
      flights.map((f) => [f.name, f.steps.length, f.accuracy, f.flightSeconds]),
    ).toEqual([
      ["ahead0", 2315, 0, 10.7216055],
      ["cross0", 2454, 0, 10.9289613],
      ["cross5", 1999, 5, 8.9046925],
      ["side0", 1963, 0, 8.4961228],
      ["block", 828, 0, 4.1040597],
      ["salvo5", 464, expect.closeTo(3.63, 2), 2.0579565],
    ]);
  });

  it("keep every frame time, the slow ones included", () => {
    const dts = flights.flatMap((f) => f.steps.map((s) => s.dt));
    expect(Math.min(...dts)).toBeGreaterThan(0);
    expect(Math.max(...dts)).toBe(0.108748);
    expect(dts.filter((dt) => dt > 0.05).length).toBeGreaterThanOrEqual(1);
  });

  it("hold the missile's pose after every tenth step and after no other", () => {
    for (const flight of flights) {
      flight.steps.forEach((step, i) => {
        expect(step.missile !== undefined, `${flight.name} ${i}`).toBe(
          (i + 1) % 10 === 0,
        );
      });
    }
  });

  it("turn z once: the missile starts forward of the origin and flies away along -z", () => {
    const ahead = flights.find((f) => f.name === "ahead0");
    expect(ahead?.start.position).toEqual(vec(0, -26.732075, -591.81137));
    expect(ahead?.start.velocity).toEqual(vec(0, 0, -750));
    expect(ahead?.start.forward).toEqual(vec(0, 0, -1));
    expect(ahead?.start.up).toEqual(vec(0, 1, 0));
    expect(ahead?.steps[0]?.target).toEqual({
      position: vec(0, 0, -8000),
      velocity: vec(0, 0, 0),
      forward: vec(0, 0, -1),
    });
    expect(ahead?.steps[9]?.missile).toEqual({
      position: vec(0, -26.71762, -620.428959),
      forward: vec(0, 0.00092, -1),
      up: vec(0, 1, 0.00092),
    });
  });

  it("give each step the target sample of the frame before it", () => {
    for (const flight of flights) {
      expect(flight.targetSample).toBe("before");
      for (const step of flight.steps) {
        if (step.recordedTargetPosition === undefined) continue;
        expect(
          length(minus(step.target.position, step.recordedTargetPosition)),
        ).toBeLessThanOrEqual(0.001);
      }
    }
    const recorded = flights.map(
      (f) =>
        f.steps.filter((s) => s.recordedTargetPosition !== undefined).length,
    );
    expect(recorded).toEqual([0, 245, 199, 0, 0, 0]);
  });

  it("derive the drift from the total velocity, and none below 0.01 m/s", () => {
    const drifts = flights.map((f) => length(f.start.drift));
    expect(drifts.slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    const salvo = flights.find((f) => f.name === "salvo5");
    // Launched at 400 m/s in total while its own flight speed was 296 m/s.
    expect(drifts[5]).toBeCloseTo(400 - 296.291229, 2);
    expect(salvo?.start.drift.z).toBeLessThan(0);
  });
});

describe("the recorded single steps", () => {
  const steps = missileSteps();

  it("are 200 consecutive steps around the frame where the missile starts to lead", () => {
    expect(steps).toHaveLength(200);
    steps.slice(1).forEach((step, i) => {
      expect(step.before).toEqual(steps[i]?.after);
    });
    const leads = steps.map((s) => dot(s.before.forward, s.target.forward) > 0);
    expect(new Set(leads)).toEqual(new Set([true, false]));
    expect(
      steps.every((s) => s.accuracy === 5 && s.dt > 0 && s.dt < 0.11),
    ).toBe(true);
  });
});

describe("every recorded direction", () => {
  it("has length 1 within 0.00001", () => {
    const directions = [
      ...missileFlights().flatMap((f) => [
        f.start,
        ...f.steps.flatMap((s) => (s.missile === undefined ? [] : [s.missile])),
      ]),
      ...missileSteps().flatMap((s) => [s.before, s.after]),
    ].flatMap((pose) => [pose.forward, pose.up]);
    expect(directions.length).toBeGreaterThan(2000);
    for (const d of directions) {
      expect(Math.abs(length(d) - 1)).toBeLessThanOrEqual(0.00001);
    }
  });
});

describe("the recorded blasts", () => {
  const rows = missileBlasts();

  it("are 30 rows of 18 detonations, one of them with a victim that had moved", () => {
    expect(rows).toHaveLength(30);
    expect(new Set(rows.map((r) => r.detonation)).size).toBe(18);
    expect(
      rows.filter((r) => r.victimPose === "after").map((r) => r.detonation),
    ).toEqual(["stern5"]);
    expect(rows.every((r) => r.victimRadius > 0 && r.amount > 0)).toBe(true);
  });

  it("spread from inside the full-damage distance to its far end, on both sides of the flight", () => {
    const distances = rows.map(blastDistance);
    expect(Math.min(...distances)).toBeLessThan(1);
    expect(Math.max(...distances)).toBeCloseTo(9.618, 3);
    const closing = rows.map((r) =>
      dot(r.missileVelocity, minus(r.victimPosition, r.missilePosition)),
    );
    expect(Math.min(...closing)).toBeLessThan(0);
    expect(Math.max(...closing)).toBeGreaterThan(0);
  });

  it("arrive in Wegolite's axes", () => {
    const row = rows.find((r) => r.detonation === "stern5");
    expect(row?.victimPosition).toEqual(vec(200, 0, -6635.031928));
    expect(row?.victimVelocity.z).toBe(-350);
    expect(row?.missilePosition.z).toBeLessThan(-6000);
    expect(row?.missileVelocity.z).toBeLessThan(0);
  });
});

describe("the schemas", () => {
  it("accept both files as committed", () => {
    expect(parseMissileFlights(JSON.parse(FLIGHTS)).flights).toHaveLength(6);
    expect(parseMissileBlasts(JSON.parse(BLASTS))).toHaveLength(30);
  });

  it.each([
    ["an unknown key", '"label":"M0",', '"label":"M0","extra":"1",'],
    ["a number in place of a string", '"3.630066"', "3.630066"],
    [
      "a missing place",
      '"start":["0","-26.732075","591.81137",',
      '"start":["0",',
    ],
    ["an extra place", '["0.0525229"]', '["0.0525229","0"]'],
    ["an exponent", '["0.0525229"]', '["5.25229e-2"]'],
    ["a word", '["0.0525229"]', '["NaN"]'],
    ["an empty string", '["0.0525229"]', '[""]'],
    ["a leading plus", '["0.0525229"]', '["+0.0525229"]'],
    [
      "an unknown target sample",
      '"name":"block","label":"M","accuracy":"0","targetSample":"before"',
      '"name":"block","label":"M","accuracy":"0","targetSample":"after"',
    ],
    [
      "another order of the places",
      '"frame": ["dt"]',
      '"frame": ["positionX"]',
    ],
  ])("reject %s in the flights", (_name, from, to) => {
    expect(() => parseMissileFlights(edited(FLIGHTS, from, to))).toThrow();
  });

  it.each([
    ["an unknown key", ' "rows": [', ' "extra": 1, "rows": ['],
    ["a number in place of a string", '"172.531732"', "172.531732"],
    ["a missing place", ',"172.531732"', ""],
    ["an extra place", '"172.531732"', '"172.531732","1"'],
    ["an unknown victim pose", '"T","after"', '"T","later"'],
  ])("reject %s in the blasts", (_name, from, to) => {
    expect(() => parseMissileBlasts(edited(BLASTS, from, to))).toThrow();
  });
});
