// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `oddsAssessment` (`oolite-priorityai.js:1078-1167`) for a patrol whose
 * wingmen are members of two groups (plan 25-12, FIDELITY E-301 point 3).
 *
 * In Oolite a patrol is added as one group by `system.addGroup`; its leader's
 * escort group is another `OOShipGroup`, made on first use
 * (`ShipEntity.m:5991-5999`). A patrol ship that offers itself to the leader
 * moves to the escort group and is added to the leader's group again
 * (`acceptAsEscort:`, `:11959-11963`), so a wingman is a member of both and
 * its own `group` is the leader's escort group. The odds add the actor, its
 * group, its leader's group when that is another one and its escort group
 * when that is not its group, without removing doubles; the target's side
 * adds the target, its group and its separate escort group.
 *
 * Every expected sum is worked out by hand from those three terms for ships
 * of equal threat T, all within the scanner range of each other: the actor
 * and its target are each other's only other ships, so the odds are the two
 * sums' ratio in units of T.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import { oddsAssessment } from "../../../../src/sim/ai/priority/helpers.js";
import { writeConstructorState } from "../../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import { identity, vec } from "../../../../src/sim/math.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../../src/sim/world/entity.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { createWorldView } from "../../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import { laveFixture } from "../../../helpers/lave.js";

const { layout } = laveFixture();

describe("oddsAssessment for a patrol added as one group", () => {
  it("should count 7 T for the leader of four ships once every wingman joined", () => {
    // Arrange: itself, three from the group, three from the escort group.
    const { world, patrol, enemy } = patrolScene(3);

    // Act
    const odds = oddsOf(world, patrol[0], enemy);

    // Assert
    expect(odds).toBeCloseTo(7, 9);
  });

  it("should count 7 T for a wingman once every wingman joined", () => {
    // Arrange: itself, three from the leader's escort group (its group), three
    // from the leader's group.
    const { world, patrol, enemy } = patrolScene(3);

    // Act
    const odds = oddsOf(world, patrol[2], enemy);

    // Assert
    expect(odds).toBeCloseTo(7, 9);
  });

  it("should count 7 T against a target that leads such a patrol", () => {
    // Arrange
    const { world, patrol, enemy } = patrolScene(3);

    // Act
    const odds = oddsOf(world, enemy, patrol[0]);

    // Assert
    expect(odds).toBeCloseTo(1 / 7, 9);
  });

  it("should count 4 T against a target that is a wingman of such a patrol", () => {
    // Arrange: the wingman, then the leader and the two other wingmen of its
    // group, the leader's escort group; its own escort group holds only it.
    const { world, patrol, enemy } = patrolScene(3);

    // Act
    const odds = oddsOf(world, enemy, patrol[1]);

    // Assert
    expect(odds).toBeCloseTo(1 / 4, 9);
  });

  it.each([0, 2])(
    "should count 4 T for a patrol ship that has not joined, with %i wingmen joined",
    (joined) => {
      // Arrange: the last ship never joins.
      const { world, patrol, enemy } = patrolScene(joined);

      // Act
      const odds = oddsOf(world, patrol[3], enemy);

      // Assert
      expect(odds).toBeCloseTo(4, 9);
    },
  );

  it("should count 6 T for a wingman while one ship has not joined", () => {
    // Arrange: itself, the leader and one wingman from the escort group, three
    // from the leader's group; the ship that has not joined counts once.
    const { world, patrol, enemy } = patrolScene(2);

    // Act
    const odds = oddsOf(world, patrol[1], enemy);

    // Assert
    expect(odds).toBeCloseTo(6, 9);
  });

  it("should count only the leader and the joined wingmen against a wingman while one ship has not joined", () => {
    // Arrange: the target, the leader and the other joined wingman.
    const { world, patrol, enemy } = patrolScene(2);

    // Act
    const odds = oddsOf(world, enemy, patrol[1]);

    // Assert
    expect(odds).toBeCloseTo(1 / 3, 9);
  });

  it("should add no term for a marked group whose leader has no escorts", () => {
    // Arrange: itself and three from the group.
    const { world, patrol, enemy } = patrolScene(0);

    // Act
    const odds = oddsOf(world, patrol[0], enemy);

    // Assert
    expect(odds).toBeCloseTo(4, 9);
  });

  it("should count each ship once after the leader died", () => {
    // Arrange: the stale owner adds nothing, the group has no leader.
    const { world, patrol, enemy } = patrolScene(3);
    entityOf(world, patrol[0]).dead = true;

    // Act
    const odds = oddsOf(world, patrol[1], enemy);

    // Assert
    expect(odds).toBeCloseTo(3, 9);
  });

  it("should double the count again for a new leader that takes the others as wingmen", () => {
    // Arrange: the second ship leads now and the last two joined it.
    const { world, patrol, enemy } = patrolScene(0);
    entityOf(world, patrol[0]).dead = true;
    const [, lead, second, third] = patrol;
    world.groups = world.groups.map((record) =>
      record.id === patrol[0] ? { ...record, leader: lead } : record,
    );
    joinAs(world, second, lead, 0);
    joinAs(world, third, lead, 1);

    // Act
    const leader = oddsOf(world, lead, enemy);
    const wingman = oddsOf(world, second, enemy);

    // Assert: itself, two from the group, two from the escort group; a
    // wingman: itself, the leader and the other wingman, and the two others
    // of the leader's group.
    expect(leader).toBeCloseTo(5, 9);
    expect(wingman).toBeCloseTo(5, 9);
  });
});

describe("oddsAssessment for a mother whose group is its escort group", () => {
  it.each([
    ["the mother", 0],
    ["an escort", 2],
  ])("should count 4 T for %s of a trader with three escorts", (_name, at) => {
    // Arrange: one group, which is the mother's escort group.
    const world = createWorld(25_12);
    const mother = ship(world, 0);
    const escorts = [1, 2, 3].map((i) =>
      ship(world, i, { groupId: mother, ownerId: mother, escortSlot: i - 1 }),
    );
    entityOf(world, mother).groupId = mother;
    world.groups = [{ id: mother, leader: mother }];
    const enemy = ship(world, 5);
    const crew = [mother, ...escorts];

    // Act
    const odds = oddsOf(world, crew[at] as EntityId, enemy);

    // Assert
    expect(odds).toBeCloseTo(4, 9);
  });
});

// Helpers

type Patrol = readonly [EntityId, EntityId, EntityId, EntityId];

/**
 * Four equal interceptors added as one group, led by the first, of which the
 * next `joined` ships are its wingmen; one equal enemy ship near them.
 */
function patrolScene(joined: number): {
  world: World;
  patrol: Patrol;
  enemy: EntityId;
} {
  const world = createWorld(25_12);
  const first = world.store.nextId;
  const patrol = [0, 1, 2, 3].map((i) =>
    ship(world, i, { groupId: first }),
  ) as unknown as Patrol;
  world.groups = [{ id: first, leader: first, addedAsGroup: true }];
  for (let i = 1; i <= joined; i += 1) {
    joinAs(world, patrol[i] as EntityId, first, i - 1);
  }
  const enemy = ship(world, 5);
  return { world, patrol, enemy };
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
  entity.steer.escortSlot = slot;
}

/** An equal interceptor 300 m apart from the others, with a started priority AI. */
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

/** The odds of `self` against `target`, which it attacks. */
function oddsOf(world: World, self: EntityId, target: EntityId): number {
  const entity = entityOf(world, self);
  // A hostile target puts the actor in combat (red), so both sides take the
  // full assessment.
  entity.nav.targetId = target;
  entity.nav.behaviour = "ATTACK_TARGET";
  const player = initFlightState(layout);
  const ai = entity.ai;
  if (ai === null) throw new Error("the ship has no AI");
  const ctx: AiContext = {
    self,
    view: createWorldView(world, player, layout),
    ctl: createShipControl(world, self, player.tick),
    ai,
    random: () => 0.5,
  };
  return oddsAssessment(ctx);
}
