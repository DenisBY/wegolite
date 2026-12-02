// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-test of the NPC fuel-injector oracle (Phase 23, plan 23-27, CBT-20).
 *
 * The fixtures must be right before the port uses them (D-19), so this file
 * checks them against their sources only: the committed `fixtures/thrust.json`
 * parses with the strict contract (`./schema.ts`), it is the reference
 * derivation (`./derive.ts`) byte for byte, and hand-computed anchors from the
 * cited `ShipEntity.m` lines sit beside the generic re-derivation so a mistake
 * in the reference cannot hide behind the fixtures it produced.
 *
 * Regenerating: `docker compose run --rm -e WEGOLITE_WRITE_INJECTOR_FIXTURES=1
 * test npx vitest run tests/oracles/npc/injector` writes the derivation to the
 * file first; review the diff before committing it.
 *
 * Nothing here reads Wegolite code.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  GRID_MAX_FLIGHT_SPEED,
  branchesOf,
  deriveThrustFixture,
  serializeThrustFixture,
} from "./derive.js";
import { ThrustFixture, type InjectorCase } from "./schema.js";

const FIXTURE_FILE = fileURLToPath(
  new URL("./fixtures/thrust.json", import.meta.url),
);

if (process.env["WEGOLITE_WRITE_INJECTOR_FIXTURES"] === "1") {
  writeFileSync(FIXTURE_FILE, serializeThrustFixture(deriveThrustFixture()));
}

const bytes = readFileSync(FIXTURE_FILE, "utf8");
const fixture = ThrustFixture.parse(JSON.parse(bytes));

function byId(id: string): InjectorCase {
  const found = fixture.cases.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`no fixture ${id}`);
  return found;
}

/** `dt_thrust` of `ShipEntity.m:5810` for the grid's thrust 32. */
function dtThrust(dt: number): number {
  return 5 * 32 * dt;
}

describe("thrust.json", () => {
  it("should be the reference derivation byte for byte", () => {
    expect(bytes).toBe(serializeThrustFixture(deriveThrustFixture()));
  });

  it("should give every case a unique id", () => {
    const ids = fixture.cases.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("should never fly a ship faster than maxFlightSpeed x 7", () => {
    for (const entry of fixture.cases) {
      expect(entry.expected.flightSpeed, entry.id).toBeLessThanOrEqual(
        entry.input.maxFlightSpeed * 7,
      );
    }
  });

  it("should cover ramps with the afterburner factor (ShipEntity.m:7408-7409)", () => {
    const ramps = fixture.cases.filter(
      (entry) => branchesOf(entry.input).afterburnerFactor,
    );
    expect(ramps.length).toBeGreaterThan(0);
  });

  it("should cover a burn, an accumulator wrap and the last unit of fuel", () => {
    const burns = fixture.cases.filter(
      (entry) => entry.expected.accumulator < entry.input.accumulator,
    );
    const wraps = fixture.cases.filter(
      (entry) => entry.expected.fuel < entry.input.fuel,
    );
    expect(burns.length).toBeGreaterThan(0);
    expect(wraps.length).toBeGreaterThan(0);
    expect(wraps.some((entry) => entry.expected.fuel === 0)).toBe(true);
  });
});

describe("hand anchors (ShipEntity.m:5808-5854)", () => {
  const max = GRID_MAX_FLIGHT_SPEED;

  it("should hold a burning ship at 7x and burn dt x 0.25 of the accumulator", () => {
    // Arrange: flightSpeed 2450 > 350 and desired 2450 >= 2450 (5812)
    const entry = byId("thrust-fuel70-top-hold-dt120-a1");

    // Assert: no ramp, 5848 burns 1/480, no wrap
    expect(entry.expected.flightSpeed).toBe(max * 7);
    expect(entry.expected.accumulator).toBe(Math.fround(1 - (1 / 120) * 0.25));
    expect(entry.expected.fuel).toBe(70);
    expect(entry.expected.distance).toBeCloseTo((max * 7) / 120, 9);
  });

  it("should clamp a 10x desired speed to 7x for a ship that can burn", () => {
    const entry = byId("thrust-fuel70-top-d10x-dt60-a1");
    expect(entry.expected.desiredSpeed).toBe(max * 7);
    expect(entry.expected.flightSpeed).toBe(max * 7);
    expect(entry.expected.accumulator).toBe(Math.fround(1 - (1 / 60) * 0.25));
  });

  it("should spend the last unit of fuel when the accumulator wraps below 0", () => {
    // Arrange: accumulator 0, one burn of 1/480 wraps once (5849-5852)
    const entry = byId("thrust-fuel1-top-hold-dt120-a0");

    // Assert
    expect(entry.expected.fuel).toBe(0);
    expect(entry.expected.accumulator).toBe(
      Math.fround(Math.fround(0 - 1 / 480) + 1),
    );
  });

  it("should clamp a ship without injectors to maxFlightSpeed and brake 32x above it", () => {
    // Arrange: canBurn is NO, so 10x is clamped to 350 and 1050 > 350
    const entry = byId("thrust-plain-above-d10x-dt120-a1");

    // Assert: decrease_flight_speed: with MIN_HYPERSPEED_FACTOR (7417-7429)
    expect(entry.expected.desiredSpeed).toBe(max);
    expect(entry.expected.flightSpeed).toBeCloseTo(
      max * 3 - 32 * dtThrust(1 / 120),
      9,
    );
    expect(entry.expected.fuel).toBe(70);
    expect(entry.expected.accumulator).toBe(1);
  });

  it("should treat injectors without fuel as no injectors", () => {
    const dry = byId("thrust-dry-above-d10x-dt120-a1");
    const plain = byId("thrust-plain-above-d10x-dt120-a1");
    expect(dry.expected).toEqual({ ...plain.expected, fuel: 0 });
  });

  it("should not burn while a ship slows down above maxFlightSpeed", () => {
    // Arrange: desired 87.5 < flightSpeed 1050, so 5812 is NO
    const entry = byId("thrust-fuel70-above-slow-dt120-a0");

    // Assert
    expect(entry.expected.flightSpeed).toBeCloseTo(
      max * 3 - 32 * dtThrust(1 / 120),
      9,
    );
    expect(entry.expected.fuel).toBe(70);
    expect(entry.expected.accumulator).toBe(0);
  });

  it("should not burn at maxFlightSpeed itself", () => {
    // Arrange: flightSpeed 350 is not above maxFlightSpeed (5812)
    const entry = byId("thrust-fuel70-at-hold-dt120-a0");
    expect(entry.expected.fuel).toBe(70);
    expect(entry.expected.accumulator).toBe(0);
  });

  it("should ramp a ship that can burn by 7 x dt_thrust toward a 7x desired speed", () => {
    // Arrange: 175 < 2450, desired 2450 > 350 and fuel 70 > 0 (7408-7409)
    const entry = byId("thrust-fuel70-below-d7x-dt120-a1");

    // Assert: 7411-7412 adds delta x 7; 175 is not above 350, so no burn
    expect(entry.expected.flightSpeed).toBeCloseTo(
      max * 0.5 + dtThrust(1 / 120) * 7,
      9,
    );
    expect(entry.expected.accumulator).toBe(1);
    expect(entry.expected.fuel).toBe(70);
  });

  it("should ramp and burn together above maxFlightSpeed", () => {
    // Arrange: 1050 > 350 and desired 2450 >= 1050 (5812), factor 7 (7409)
    const entry = byId("thrust-fuel70-above-d7x-dt120-a1");

    // Assert
    expect(entry.expected.flightSpeed).toBeCloseTo(
      max * 3 + dtThrust(1 / 120) * 7,
      9,
    );
    expect(entry.expected.accumulator).toBe(Math.fround(1 - (1 / 120) * 0.25));
  });

  it("should ramp a ship without injectors by dt_thrust up to maxFlightSpeed", () => {
    // Arrange: canBurn is NO, so 7x is clamped to 350 and the factor is 1
    const plain = byId("thrust-plain-below-d7x-dt120-a1");
    const dry = byId("thrust-dry-below-d7x-dt120-a1");

    // Assert
    expect(plain.expected.desiredSpeed).toBe(max);
    expect(plain.expected.flightSpeed).toBeCloseTo(
      max * 0.5 + dtThrust(1 / 120),
      9,
    );
    expect(dry.expected).toEqual({ ...plain.expected, fuel: 0 });
  });

  it("should neither ramp nor burn while tumbling", () => {
    // Arrange: 5826-5827 returns before the clamp, the ramp and the burn
    const entry = byId("thrust-fuel70-tumble");
    expect(entry.expected).toEqual({
      flightSpeed: max * 3,
      desiredSpeed: max * 10,
      fuel: 70,
      accumulator: 1,
      distance: 0,
    });
  });
});
