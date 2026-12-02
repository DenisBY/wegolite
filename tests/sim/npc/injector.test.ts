// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC fuel-injector flight model (CBT-20, plan 23-27) against the
 * injector oracle. Every expected value comes from the committed fixtures
 * (`tests/oracles/npc/injector/fixtures/thrust.json`) or, in the properties,
 * from the oracle's transliteration of the Oolite source (`deriveExpected`),
 * never from this port.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { identity, vec } from "../../../src/sim/math.js";
import { INJECTOR_SPEED_FACTOR } from "../../../src/sim/npc/constants.js";
import { applyThrust } from "../../../src/sim/npc/flight.js";
import type { NpcFlightStats } from "../../../src/sim/npc/stats.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import { deriveExpected } from "../../oracles/npc/injector/derive.js";
import {
  ThrustFixture,
  type InjectorCaseInput,
} from "../../oracles/npc/injector/schema.js";

const fixture = ThrustFixture.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../../oracles/npc/injector/fixtures/thrust.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);

describe("applyThrust (ShipEntity.m:5808-5854) against the injector fixtures", () => {
  it.each(fixture.cases.map((entry) => [entry.id, entry] as const))(
    "should replay %s",
    (_id, entry) => {
      // Arrange
      const entity = shipFrom(entry.input);
      const start = entity.position;

      // Act
      applyThrust(entity, statsFrom(entry.input), entry.input.dt);

      // Assert
      const tolerance = fixture.tolerance;
      expect(
        Math.abs(entity.speed - entry.expected.flightSpeed),
      ).toBeLessThanOrEqual(tolerance);
      expect(
        Math.abs(entity.nav.desiredSpeed - entry.expected.desiredSpeed),
      ).toBeLessThanOrEqual(tolerance);
      expect(entity.fuel).toBe(entry.expected.fuel);
      expect(entity.injector?.accumulator ?? 1).toBe(
        entry.expected.accumulator,
      );
      const moved = Math.hypot(
        entity.position.x - start.x,
        entity.position.y - start.y,
        entity.position.z - start.z,
      );
      expect(Math.abs(moved - entry.expected.distance)).toBeLessThanOrEqual(
        tolerance,
      );
    },
  );
});

describe("applyThrust for a ship without fuel injectors (criterion 5)", () => {
  it("should keep a ship asked for 10x at maxFlightSpeed and leave its fuel alone", () => {
    // Arrange: fuel 70 but no injectors, so canBurn is NO (5811)
    const input = gridInput({ hasFuelInjection: false, fuel: 70 });
    const entity = shipFrom(input);

    // Act
    applyThrust(entity, statsFrom(input), input.dt);

    // Assert: clamped to 350 (5829-5831), braked 32x (7417-7429), no burn
    expect(entity.nav.desiredSpeed).toBe(350);
    expect(entity.speed).toBeCloseTo(1050 - 32 * 5 * 32 * (1 / 120), 9);
    expect(entity.fuel).toBe(70);
    expect(entity.injector).toBeNull();
  });

  it("should always fly exactly as Oolite's ship without fuel injection", () => {
    fc.assert(
      fc.property(caseInput(fc.constant(false), unitDt()), (input) => {
        // Arrange
        const entity = shipFrom(input);

        // Act
        applyThrust(entity, statsFrom(input), input.dt);

        // Assert
        expect(observed(entity)).toEqual(deriveExpected(input));
      }),
    );
  });
});

describe("applyThrust for a ship with fuel injectors (CBT-20)", () => {
  it("should always fly and burn exactly as the transliterated C", () => {
    fc.assert(
      fc.property(caseInput(fc.boolean(), unitDt()), (input) => {
        // Arrange
        const entity = shipFrom(input);

        // Act
        applyThrust(entity, statsFrom(input), input.dt);

        // Assert
        expect(observed(entity)).toEqual(deriveExpected(input));
      }),
    );
  });

  it("should never exceed maxFlightSpeed x 7, raise fuel or leave the accumulator outside [0, 1]", () => {
    fc.assert(
      fc.property(
        caseInput(fc.boolean(), fc.double({ min: 0, max: 1e9, noNaN: true })),
        (input) => {
          // Arrange
          const entity = shipFrom(input);

          // Act
          applyThrust(entity, statsFrom(input), input.dt);

          // Assert
          expect(entity.speed).toBeGreaterThanOrEqual(0);
          expect(entity.speed).toBeLessThanOrEqual(
            input.maxFlightSpeed * INJECTOR_SPEED_FACTOR,
          );
          expect(Number.isInteger(entity.fuel)).toBe(true);
          expect(entity.fuel).toBeGreaterThanOrEqual(0);
          expect(entity.fuel).toBeLessThanOrEqual(input.fuel);
          const accumulator = entity.injector?.accumulator ?? 0;
          expect(accumulator).toBeGreaterThanOrEqual(0);
          expect(accumulator).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
});

// Helpers

/** A step of at most 1 s: Oolite's uint16 fuel cannot wrap past 0 in it. */
function unitDt(): fc.Arbitrary<number> {
  return fc.double({ min: 0, max: 1, noNaN: true });
}

/**
 * A case input: a ship at most `maxFlightSpeed x 7` fast, any desired speed
 * up to 20x, any fuel, any float32 accumulator for a ship with injectors (1,
 * Oolite's initial value, for one without), flying or tumbling, at the given dt.
 */
function caseInput(
  hasFuelInjection: fc.Arbitrary<boolean>,
  dt: fc.Arbitrary<number>,
): fc.Arbitrary<InjectorCaseInput> {
  const share = (max: number): fc.Arbitrary<number> =>
    fc.double({ min: 0, max, noNaN: true });
  return fc
    .record({
      hasFuelInjection,
      fuel: fc.integer({ min: 0, max: 65535 }),
      accumulator: share(1).map(Math.fround),
      maxFlightSpeed: fc.double({ min: 1, max: 1000, noNaN: true }),
      thrust: fc.double({ min: 1, max: 100, noNaN: true }),
      speedShare: share(INJECTOR_SPEED_FACTOR),
      desiredShare: share(20),
      dt,
      tumble: fc.boolean(),
    })
    .map((r): InjectorCaseInput => ({
      hasFuelInjection: r.hasFuelInjection,
      fuel: r.fuel,
      accumulator: r.hasFuelInjection ? r.accumulator : 1,
      maxFlightSpeed: r.maxFlightSpeed,
      thrust: r.thrust,
      flightSpeed: r.maxFlightSpeed * r.speedShare,
      desiredSpeed: r.maxFlightSpeed * r.desiredShare,
      dt: r.dt,
      behaviour: r.tumble ? "TUMBLE" : "OTHER",
    }));
}

/** The grid's ship above maxFlightSpeed asked for 10x, at 1/120 s. */
function gridInput(
  equipment: Pick<InjectorCaseInput, "hasFuelInjection" | "fuel">,
): InjectorCaseInput {
  return {
    ...equipment,
    accumulator: 1,
    maxFlightSpeed: 350,
    thrust: 32,
    flightSpeed: 1050,
    desiredSpeed: 3500,
    dt: 1 / 120,
    behaviour: "OTHER",
  };
}

/** What a caller reads back after one call, in the fixture's terms. */
function observed(entity: Entity): {
  flightSpeed: number;
  desiredSpeed: number;
  fuel: number;
  accumulator: number;
  distance: number;
} {
  const { x, y, z } = entity.position;
  return {
    flightSpeed: entity.speed,
    desiredSpeed: entity.nav.desiredSpeed,
    fuel: entity.fuel,
    accumulator: entity.injector?.accumulator ?? 1,
    distance: Math.hypot(x, y, z),
  };
}

function statsFrom(input: InjectorCaseInput): NpcFlightStats {
  return {
    specKey: "injector-fixture",
    maxFlightSpeed: input.maxFlightSpeed,
    maxFlightRoll: 2,
    maxFlightPitch: 1,
    thrust: input.thrust,
    mass: 0,
    forwardWeapon: "EQ_WEAPON_NONE",
  };
}

/**
 * A ship at the origin in the fixture's state. A ship without injectors
 * carries none (`injector: null`); the fixture's accumulator 1 for it is
 * Oolite's initial `fuel_accumulator`, which such a ship never reads.
 */
function shipFrom(input: InjectorCaseInput): Entity {
  const result = spawnEntity(
    createWorld(1),
    {
      kind: "ship",
      specKey: "injector-fixture",
      scanClass: "CLASS_NEUTRAL",
      position: vec(0, 0, 0),
      orientation: identity(),
      radius: 50,
      fuel: input.fuel,
      injector: input.hasFuelInjection
        ? { accumulator: input.accumulator }
        : null,
    },
    0,
  );
  if (!result.ok) throw new Error("spawn refused");
  const entity = result.entity;
  entity.speed = input.flightSpeed;
  entity.nav.desiredSpeed = input.desiredSpeed;
  entity.nav.behaviour =
    input.behaviour === "TUMBLE" ? "TUMBLE" : "FLY_TO_DESTINATION";
  return entity;
}
