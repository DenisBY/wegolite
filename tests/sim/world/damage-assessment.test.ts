// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `WorldView.damageAssessment` (plan 23.1-07): Oolite's
 * `ShipDamageAssessment` (`OOJSShip.m:3770-3792`, pin 7437f22) under owner
 * decision D-29 (2026-12-04; FIDELITY E-341).
 *
 * The two terms are pinned against a ship whose kind carries a missile
 * capacity:
 *
 * - the missile term (`:3779-3782`) adds 1 in Oolite for a hull with a
 *   capacity and no missile left. Every NPC spawns with none while missiles
 *   are cut (E-194), so D-29 counts the term as satisfied: a capacity of 4
 *   with no missiles adds 0;
 * - the fuel term (`:3785-3787`) is literal: 1 when the ship has injectors
 *   and its fuel is below 35 tenths of a light year.
 *
 * Every expected value comes from those Oolite lines and the decision, never
 * from running the view.
 */

import { describe, expect, it } from "vitest";

import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { AiShipKind, NpcStepFacts } from "../../../src/sim/npc/stats.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** A pirate hull with four missile pylons (`max_missiles` 4), as the kind facts carry it. */
const ARMED_KIND = "armed-pirate";

/** A full tank: 7 light years in tenths. */
const FULL_TANK = 70;

function factsWithArmedKind(): NpcStepFacts {
  const system = rowSystemFacts();
  const template = system.shipKinds[0];
  if (template === undefined) throw new Error("rowSystemFacts has no kind");
  const armed: AiShipKind = {
    ...template,
    specKey: ARMED_KIND,
    missileCapacity: 4,
  };
  return { system: { ...system, shipKinds: [...system.shipKinds, armed] } };
}

function inFlight(): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.position = vec(1000, 2000, -3000);
  return state;
}

function spawnArmed(world: World, overrides: Partial<SpawnInit> = {}) {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: ARMED_KIND,
      scanClass: "CLASS_NEUTRAL",
      position: vec(1100, 2000, -3000),
      orientation: identity(),
      radius: 50,
      ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
      ...overrides,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function viewOf(world: World): WorldView {
  return createWorldView(
    world,
    inFlight(),
    layout,
    0,
    undefined,
    factsWithArmedKind(),
  );
}

describe("damageAssessment under D-29 (OOJSShip.m:3770-3792, FIDELITY E-341)", () => {
  it("should read a hull with missile capacity 4, no missiles and a full tank as 0 (the D-29 missile term)", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnArmed(world, {
      hasInjectors: true,
      fuelAccumulator: 0,
      fuel: FULL_TANK,
    });

    // Act
    const assessment = viewOf(world).damageAssessment(ship.id);

    // Assert: Oolite would add 1 for the empty pylons; D-29 adds 0.
    expect(assessment).toBe(0);
  });

  it("should add 1 for a ship with injectors and fuel 34, below the 35 line", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnArmed(world, {
      hasInjectors: true,
      fuelAccumulator: 0,
      fuel: 34,
    });

    // Act / Assert: the fuel term only; the empty pylons add nothing.
    expect(viewOf(world).damageAssessment(ship.id)).toBe(1);
  });

  it("should add nothing for a ship with injectors and fuel 35, on the line", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnArmed(world, {
      hasInjectors: true,
      fuelAccumulator: 0,
      fuel: 35,
    });

    // Act / Assert
    expect(viewOf(world).damageAssessment(ship.id)).toBe(0);
  });

  it("should add nothing for a ship without injectors, even with an empty tank", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnArmed(world, { hasInjectors: false, fuel: 0 });

    // Act / Assert: "if no injectors, not a problem" (OOJSShip.m:3784).
    expect(viewOf(world).damageAssessment(ship.id)).toBe(0);
  });

  it("should read 0 for the player, the statics, a killed ship and an unknown id", () => {
    // Arrange
    const world = createWorld(1);
    const dead = spawnArmed(world, {
      hasInjectors: true,
      fuelAccumulator: 0,
      fuel: 0,
    });
    killEntity(world, dead.id);
    const view = viewOf(world);

    // Act
    const answers = [
      PLAYER_ID,
      PLANET_ID,
      SUN_ID,
      MAIN_STATION_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
      dead.id,
      NO_ENTITY,
      9_999,
    ].map((id) => view.damageAssessment(id));

    // Assert
    expect(answers).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});
