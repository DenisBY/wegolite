// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The last two readers of a ship's group for a patrol whose wingmen are
 * members of two groups (plan 25-15, FIDELITY E-301 point 3).
 *
 * In Oolite a patrol added by `system.addGroup` is one `OOShipGroup`; its
 * leader's escort group is another, made on first use
 * (`ShipEntity.m:5991-5999`). A patrol ship that joins the leader moves to the
 * escort group and is added to the leader's group again (`acceptAsEscort:`,
 * `:11959-11963`), so a wingman's `group` is the leader's escort group: the
 * leader and the joined wingmen, not a patrol ship that has not joined yet.
 *
 * - `configurationAcquireCombatTarget` (`oolite-priorityai.js:3954-4033`)
 *   takes the target of a fighting ship of `this.ship.group`, then of
 *   `this.ship.escortGroup`;
 * - `conditionAllEscortsInFlight` (`:2452-2482`) asks every ship of the
 *   escort group, then of the group, to be `STATUS_IN_FLIGHT`.
 *
 * The scene is four Vipers added as one group, led by the first; the second
 * and third joined it as wingmen, the fourth has not. Each expected answer is
 * read from those two lists, by hand.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import { conditionAllEscortsInFlight } from "../../../../src/sim/ai/priority/conditions-combat.js";
import { configurationAcquireCombatTarget } from "../../../../src/sim/ai/priority/configurations.js";
import {
  setLaunchEndTick,
  writeConstructorState,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import { identity, vec } from "../../../../src/sim/math.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { createWorldView } from "../../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import { laveFixture } from "../../../helpers/lave.js";

const { layout } = laveFixture();

describe("configurationAcquireCombatTarget for a patrol added as one group", () => {
  it("should not take a wingman into the fight of a patrol ship that has not joined", () => {
    // Arrange: the wingman's group is the leader's escort group (the leader
    // and both wingmen), and its own escort group is itself.
    const { world, patrol, enemy } = patrolScene();
    const [, wingman, , outsider] = patrol;
    fightOn(world, outsider, enemy);

    // Act
    acquire(world, wingman);

    // Assert
    expect(entityOf(world, wingman).nav.targetId).toBe(NO_ENTITY);
  });

  it("should take a wingman into its leader's fight", () => {
    // Arrange
    const { world, patrol, enemy } = patrolScene();
    const [leader, wingman] = patrol;
    fightOn(world, leader, enemy);

    // Act
    acquire(world, wingman);

    // Assert
    expect(entityOf(world, wingman).nav.targetId).toBe(enemy);
  });

  it("should take the leader into the fight of a patrol ship that has not joined", () => {
    // Arrange: the leader's group is the whole patrol.
    const { world, patrol, enemy } = patrolScene();
    const [leader, , , outsider] = patrol;
    fightOn(world, outsider, enemy);

    // Act
    acquire(world, leader);

    // Assert
    expect(entityOf(world, leader).nav.targetId).toBe(enemy);
  });
});

describe("conditionAllEscortsInFlight for a patrol added as one group", () => {
  it("should not hold a wingman back for a patrol ship that has not joined and is launching", () => {
    // Arrange
    const { world, patrol } = patrolScene();
    const [, wingman, , outsider] = patrol;
    launching(world, outsider);

    // Act
    const inFlight = allEscortsInFlight(world, wingman);

    // Assert
    expect(inFlight).toBe(true);
  });

  it("should hold a wingman back while the other wingman is launching", () => {
    // Arrange
    const { world, patrol } = patrolScene();
    const [, wingman, other] = patrol;
    launching(world, other);

    // Act
    const inFlight = allEscortsInFlight(world, wingman);

    // Assert
    expect(inFlight).toBe(false);
  });

  it("should hold the leader back for a patrol ship that has not joined and is launching", () => {
    // Arrange
    const { world, patrol } = patrolScene();
    const [leader, , , outsider] = patrol;
    launching(world, outsider);

    // Act
    const inFlight = allEscortsInFlight(world, leader);

    // Assert
    expect(inFlight).toBe(false);
  });
});

// Helpers

type Patrol = readonly [EntityId, EntityId, EntityId, EntityId];

/**
 * Four Vipers added as one group, led by the first, whose second and third
 * ships joined it as wingmen; one enemy ship near them.
 */
function patrolScene(): { world: World; patrol: Patrol; enemy: EntityId } {
  const world = createWorld(25_15);
  const first = world.store.nextId;
  const ids = [0, 1, 2, 3].map((i) => ship(world, i, { groupId: first }));
  const [a, b, c, d] = ids;
  if (
    a === undefined ||
    b === undefined ||
    c === undefined ||
    d === undefined
  ) {
    throw new Error("the patrol was not spawned");
  }
  world.groups = [{ id: first, leader: first, addedAsGroup: true }];
  joinAs(world, b, a, 0);
  joinAs(world, c, a, 1);
  const enemy = ship(world, 6);
  return { world, patrol: [a, b, c, d], enemy };
}

/** `escort` becomes a wingman of `leader` in formation slot `slot`. */
function joinAs(
  world: World,
  escort: EntityId,
  leader: EntityId,
  slot: number,
): void {
  const entity = entityOf(world, escort);
  entity.ownerId = leader;
  entity.role = "wingman";
  entity.steer.escortSlot = slot;
}

/** `ship` attacks `target`: a hostile target, so it is fighting. */
function fightOn(world: World, ship: EntityId, target: EntityId): void {
  const entity = entityOf(world, ship);
  entity.nav.targetId = target;
  entity.nav.behaviour = "ATTACK_TARGET";
}

/** `ship` is still leaving the station (`STATUS_LAUNCHING`). */
function launching(world: World, ship: EntityId): void {
  const ai = entityOf(world, ship).ai;
  if (ai === null) throw new Error("the ship has no AI");
  setLaunchEndTick(ai, 600);
}

/** A Viper 300 m apart from the others, with a started police AI. */
function ship(
  world: World,
  index: number,
  extra: Partial<SpawnInit> = {},
): EntityId {
  const ai = createPriorityAi("police", 0);
  writeConstructorState(ai, 7_200);
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "viper",
      scanClass: "CLASS_POLICE",
      position: vec(50_000 + 300 * index, 20_000, 30_000),
      orientation: identity(),
      radius: 35,
      ai,
      role: "police",
      ...extra,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

function entityOf(world: World, id: EntityId): Entity {
  const entity = world.store.get(id);
  if (entity === undefined) throw new Error(`no ship ${String(id)}`);
  return entity;
}

function contextOf(world: World, self: EntityId): AiContext {
  const ai = entityOf(world, self).ai;
  if (ai === null) throw new Error("the ship has no AI");
  const player = initFlightState(layout);
  return {
    self,
    view: createWorldView(world, player, layout),
    ctl: createShipControl(world, self, player.tick),
    ai,
    random: () => 0.5,
  };
}

function acquire(world: World, self: EntityId): void {
  configurationAcquireCombatTarget(contextOf(world, self));
}

function allEscortsInFlight(world: World, self: EntityId): boolean {
  return conditionAllEscortsInFlight(contextOf(world, self));
}
