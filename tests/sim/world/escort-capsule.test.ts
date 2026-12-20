// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An escape capsule is never an escort (plan 32-07, AI-17). A capsule's owner
 * is the ship that launched it (`launchPodWithCrew:`, `ShipEntity.m:2061`),
 * and Wegolite reads a ship's escorts from `ownerId`, so every reader of the
 * escort list has to leave an owned capsule out: Oolite keeps escorts in a
 * group of their own, which a pod never joins.
 */

import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { createShuttleAi } from "../../../src/sim/ai/priority.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { refreshEscorts } from "../../../src/sim/npc/escort.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { escortIdsOf, escortsOf } from "../../../src/sim/world/escort-order.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

describe("escortsOf", () => {
  it("should list a ship's escort and not the capsule the ship owns", () => {
    // Arrange
    const { world, leader, escort } = leaderWithEscortAndCapsule();

    // Act
    const escorts = escortsOf(world, leader.id);

    // Assert
    expect(escorts).toEqual([escort]);
  });

  it("should list no escort for a hulk that owns the capsule it launched", () => {
    // Arrange
    const world = createWorld(32);
    const hulk = spawnShip(world, vec(0, 0, 0));
    hulk.hulk = true;
    hulk.ai = null;
    spawnOwnedCapsule(world, hulk);

    // Act
    const escorts = escortsOf(world, hulk.id);

    // Assert
    expect(escorts).toEqual([]);
  });
});

describe("escortIdsOf", () => {
  it("should name a ship's escort and not the capsule the ship owns", () => {
    // Arrange
    const { world, leader, escort } = leaderWithEscortAndCapsule();

    // Act
    const ids = escortIdsOf(world, leader.id);

    // Assert
    expect(ids).toEqual([escort.id]);
  });
});

describe("createWorldView", () => {
  it("should show an AI a ship's escort and not the capsule the ship owns", () => {
    // Arrange
    const { world, leader, escort } = leaderWithEscortAndCapsule();
    const view = createWorldView(world, playerInFlight(), layout);

    // Act
    const ids = view.escortsOf(leader.id);

    // Assert
    expect(ids).toEqual([escort.id]);
  });
});

describe("refreshEscorts", () => {
  it("should send the escort to its formation slot and leave the capsule's destination alone", () => {
    // Arrange
    const { world, leader, escort, capsule } = leaderWithEscortAndCapsule();
    const bound: Vec3 = vec(1, 2, 3);
    capsule.nav.destination = bound;
    escort.nav.destination = bound;

    // Act
    refreshEscorts(world, leader);

    // Assert
    expect(capsule.nav.destination).toEqual(bound);
    expect(escort.nav.destination).not.toEqual(bound);
  });
});

// Helpers

const { layout } = laveFixture();

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const MODEL: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

/** A ship at `offset` from `FAR` with an AI; owned by `owner` when one is given. */
function spawnShip(world: World, offset: Vec3, owner?: Entity): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(FAR.x + offset.x, FAR.y + offset.y, FAR.z + offset.z),
      orientation: identity(),
      radius: 30,
      ai: createTestPilotAi(0),
      ...(owner === undefined ? {} : { ownerId: owner.id }),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A crewed capsule with the shuttle AI beside `owner`, owned by it. */
function spawnOwnedCapsule(world: World, owner: Entity): Entity {
  const id = spawnCapsule(world, MODEL, {
    position: vec(owner.position.x, owner.position.y - 80, owner.position.z),
    orientation: identity(),
    velocity: vec(0, 0, 0),
    tick: 0,
    crew: {
      seed: [1, 2, 3, 4, 5, 6],
      originSystem: 7,
      legalStatus: 0,
      insuranceCredits: 250,
    },
    ownerId: owner.id,
    temperature: 0,
    ai: createShuttleAi(1),
  });
  const capsule = world.store.get(id);
  if (capsule === undefined) throw new Error("no capsule was spawned");
  return capsule;
}

/** A ship, the escort it owns, and a capsule it owns as well. */
function leaderWithEscortAndCapsule(): {
  world: World;
  leader: Entity;
  escort: Entity;
  capsule: Entity;
} {
  const world = createWorld(32);
  const leader = spawnShip(world, vec(0, 0, 0));
  const escort = spawnShip(world, vec(200, 0, 0), leader);
  const capsule = spawnOwnedCapsule(world, leader);
  return { world, leader, escort, capsule };
}
