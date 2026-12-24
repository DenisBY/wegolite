// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The odometer (AI-04, plan 23.1-08; OQ6): Oolite's `GLfloat
 * distanceTravelled` (`Entity.h:128`), zero at creation, grows by each step's
 * `moveForward:` amount (`Entity.m:796-800`), which `applyThrust:` calls with
 * `delta_t * flightSpeed` after the speed ramp (`ShipEntity.m:5843`). The add
 * is a float32 store, so the expected values below are float32 sums built
 * from that rule, never from running the port.
 *
 * `ODOMETER_TREES` is empty until plan 23.1-15 ports the interceptor trees,
 * so the flight tests stand a reader gate in for it: a ship of the tree
 * `READER` reads the odometer, every other ship does not. The real gate over
 * the real (empty) tree list is tested at the end of the file.
 */

import { describe, expect, it, vi } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TREE_IDS } from "../../../src/sim/ai/priority/trees.js";
import type { AiComponent } from "../../../src/sim/ai/types.js";
import { identity, vec } from "../../../src/sim/math.js";
import { applyThrust } from "../../../src/sim/npc/flight.js";
import type { NpcFlightStats } from "../../../src/sim/npc/stats.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";

const ODOMETER_MODULE = "../../../src/sim/ai/priority/odometer.js";

vi.mock("../../../src/sim/ai/priority/odometer.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../../../src/sim/ai/priority/odometer.js")
    >();
  return {
    ...original,
    // The stand-in gate: only a priority AI of the tree "trader-courier"
    // reads the odometer here.
    readsOdometer: (ai: AiComponent | null): boolean =>
      ai !== null &&
      ai.aiKey === "priority" &&
      ai.params["tree"] === "trader-courier",
  };
});

/** The tree the stand-in gate treats as a reader. */
const READER = "trader-courier";
/** A tree the stand-in gate does not treat as a reader. */
const NON_READER = "trader";

const DT = 1 / 120;

const STATS: NpcFlightStats = {
  specKey: "t",
  maxFlightSpeed: 160,
  maxFlightRoll: 2,
  maxFlightPitch: 1,
  thrust: 15,
  mass: 0,
  forwardWeapon: "EQ_WEAPON_NONE",
};

function ship(world: World, ai: AiComponent | null): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "t",
      scanClass: "CLASS_NEUTRAL",
      position: vec(0, 0, 0),
      orientation: identity(),
      radius: 10,
      ai,
    },
    0,
  );
  if (!result.ok) throw new Error("spawn refused");
  return result.entity;
}

/** Oolite's `distanceTravelled += amount` into a GLfloat. */
function float32Add(total: number, amount: number): number {
  return Math.fround(total + amount);
}

describe("the odometer of a reader ship (Entity.m:796-800, ShipEntity.m:5843)", () => {
  it("should start at 0", () => {
    // Arrange / Act
    const reader = ship(createWorld(1), createPriorityAi(READER, 0));

    // Assert
    expect(reader.odometer).toBe(0);
  });

  it("should add dt * speed per step into a float32 total over a long cruise", () => {
    // Arrange: a steady cruise at 100 m/s for 100 s (12 000 steps).
    const reader = ship(createWorld(1), createPriorityAi(READER, 0));
    reader.speed = 100;
    reader.nav.desiredSpeed = 100;
    const steps = 12_000;
    let expected = 0;
    let exact = 0;
    for (let i = 0; i < steps; i += 1) {
      expected = float32Add(expected, DT * 100);
      exact += DT * 100;
    }

    // Act
    for (let i = 0; i < steps; i += 1) applyThrust(reader, STATS, DT);

    // Assert: the float32 sum, which a double accumulation would miss.
    expect(reader.odometer).toBe(expected);
    expect(expected).not.toBe(exact);
    expect(reader.odometer).toBeGreaterThan(9_990);
    expect(reader.odometer).toBeLessThan(10_010);
  });

  it("should add the speed after the step's ramp, as moveForward runs after it", () => {
    // Arrange: from rest toward 160 m/s, ramping 5 * 15 * dt per step.
    const reader = ship(createWorld(1), createPriorityAi(READER, 0));
    reader.nav.desiredSpeed = 160;
    const ramp = 5 * STATS.thrust * DT;
    let speed = 0;
    let expected = 0;
    for (let i = 0; i < 300; i += 1) {
      speed = Math.min(160, speed + ramp);
      expected = float32Add(expected, DT * speed);
    }

    // Act
    for (let i = 0; i < 300; i += 1) applyThrust(reader, STATS, DT);

    // Assert
    expect(reader.speed).toBe(speed);
    expect(reader.odometer).toBe(expected);
  });

  it("should not grow while the ship tumbles (no moveForward, ShipEntity.m:5826-5827)", () => {
    // Arrange
    const reader = ship(createWorld(1), createPriorityAi(READER, 0));
    reader.speed = 100;
    reader.nav.desiredSpeed = 100;
    reader.nav.behaviour = "TUMBLE";

    // Act
    for (let i = 0; i < 10; i += 1) applyThrust(reader, STATS, DT);

    // Assert
    expect(reader.odometer).toBe(0);
  });
});

describe("a ship whose tree does not read the odometer (OQ6)", () => {
  it.each([
    ["a priority AI of another tree", createPriorityAi(NON_READER, 0)],
    [
      "another AI module",
      { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
    ],
    ["no AI", null],
  ] as const)("should keep 0 for %s while it flies", (_name, ai) => {
    // Arrange
    const other = ship(createWorld(1), ai === null ? null : { ...ai });
    other.speed = 100;
    other.nav.desiredSpeed = 100;

    // Act
    for (let i = 0; i < 120; i += 1) applyThrust(other, STATS, DT);

    // Assert: it moved one second's worth along its nose, and counted nothing.
    expect(other.position.z).toBeCloseTo(-100, 6);
    expect(other.odometer).toBe(0);
  });
});

describe("two readers in one tick (concurrency edge of AI-04)", () => {
  it("should accumulate each odometer from its own speed", () => {
    // Arrange: two readers in one world at 80 and 200 m/s, stepped in turn.
    const world = createWorld(1);
    const slow = ship(world, createPriorityAi(READER, 0));
    const fast = ship(world, createPriorityAi(READER, 0));
    slow.speed = 80;
    slow.nav.desiredSpeed = 80;
    fast.speed = 200;
    fast.nav.desiredSpeed = 200;
    const fastStats: NpcFlightStats = { ...STATS, maxFlightSpeed: 200 };
    let slowExpected = 0;
    let fastExpected = 0;
    for (let i = 0; i < 600; i += 1) {
      slowExpected = float32Add(slowExpected, DT * 80);
      fastExpected = float32Add(fastExpected, DT * 200);
    }

    // Act
    for (let i = 0; i < 600; i += 1) {
      applyThrust(slow, STATS, DT);
      applyThrust(fast, fastStats, DT);
    }

    // Assert
    expect(slow.odometer).toBe(slowExpected);
    expect(fast.odometer).toBe(fastExpected);
  });
});

describe("readsOdometer over the real ODOMETER_TREES (the interceptor and law patrols and the missile, plans 23.1-15, 25-10 and 35-09)", () => {
  it("should read exactly the patrolling trees and the missile's, no other AI module and no missing AI", async () => {
    // Arrange: the unmocked module; the patrolling branches of both role
    // branches reach conditionPatrolIsOver (oolite-pirateInterceptorAI.js:123, :158),
    // and so do every police tree (oolite-policeAI.js:133, :172) and the hunter's
    const real =
      await vi.importActual<
        typeof import("../../../src/sim/ai/priority/odometer.js")
      >(ODOMETER_MODULE);
    // hunting mission (oolite-priorityai.js:6248), and so does the missile's
    // range (conditionMissileOutOfFuel, oolite-missileAI.js:52).
    const readerTrees = [
      "hunter",
      "missile",
      "pirate-aegis-raider-away",
      "pirate-aegis-raider-local",
      "pirate-interceptor-away",
      "pirate-interceptor-local",
      "police",
      "police-station-patrol",
      "police-witchpoint-patrol",
    ];

    // Act
    const readers = TREE_IDS.filter((tree) =>
      real.readsOdometer(createPriorityAi(tree, 0)),
    );
    const others = [
      real.readsOdometer({
        aiKey: "test-pilot",
        params: {},
        wakeTick: 0,
        nextThinkTick: 0,
      }),
      real.readsOdometer(null),
    ];

    // Assert
    expect([...readers].sort()).toEqual(readerTrees);
    expect(Object.isFrozen(real.ODOMETER_TREES)).toBe(true);
    expect(others).toEqual([false, false]);
  });
});
