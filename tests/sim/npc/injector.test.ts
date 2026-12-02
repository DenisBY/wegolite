// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC fuel-injector flight model (CBT-20, plan 23-27) against the
 * injector oracle. Every expected value comes from the committed fixtures
 * (`tests/oracles/npc/injector/fixtures/thrust.json`), which the oracle's
 * self-test derives from the transliterated Oolite source, never from this
 * port.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { identity, vec } from "../../../src/sim/math.js";
import { applyThrust } from "../../../src/sim/npc/flight.js";
import type { NpcFlightStats } from "../../../src/sim/npc/stats.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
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

// Helpers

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
