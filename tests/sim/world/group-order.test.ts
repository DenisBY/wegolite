// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's group member order in the world (owner decision of 2026-12-05,
 * plan 23.1-23). Oolite's `OOShipGroup` appends a joining ship and moves its
 * last member into the gap a leaving ship opens (`OOShipGroup.m:247-296`); a
 * dead ship leaves when it is released after the update
 * (`Universe.m:5128-5135`, `ShipEntity.m:1044`), which Wegolite applies at
 * the commit. The expected orders below are worked out by hand from that
 * array rule, never read back from the code under test.
 */

import { describe, expect, it } from "vitest";

import { configurationAcquireCombatTarget } from "../../../src/sim/ai/priority/configurations.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import {
  initFlightState,
  serializeFlight,
} from "../../../src/sim/flight/state.js";
import { fnv1a32 } from "../../../src/sim/hash.js";
import { identity, vec } from "../../../src/sim/math.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import {
  hashWorld,
  serializeWorldSection,
} from "../../../src/sim/world/serialize.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  commitWorld,
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

describe("a death in a group", () => {
  it("should read [B, A] after the leader of leader, A, B dies and is committed", () => {
    // Arrange
    const world = createWorld(1);
    const [leader, a, b] = spawnGroup(world, 3);

    // Act
    killEntity(world, leader);
    commitWorld(world);

    // Assert
    expect(membersOf(world, leader)).toEqual([b, a]);
    expect(recordOf(world, leader)?.memberOrder).toEqual([b, a]);
  });

  it("should skip the dead leader in place before the commit", () => {
    const world = createWorld(1);
    const [leader, a, b] = spawnGroup(world, 3);
    killEntity(world, leader);
    expect(membersOf(world, leader)).toEqual([a, b]);
  });

  it("should swap every leaver of one commit out of one array: [a, b, c, d, e] minus a and b reads [e, d, c]", () => {
    const world = createWorld(1);
    const [a, b, c, d, e] = spawnGroup(world, 5);
    killEntity(world, a);
    killEntity(world, b);
    commitWorld(world);
    expect(membersOf(world, a)).toEqual([e, d, c]);
    expect(recordOf(world, a)?.memberOrder).toEqual([e, d, c]);
  });

  it("should read [c, b] after a and d of [a, b, c, d] die in one commit", () => {
    const world = createWorld(1);
    const [a, b, c, d] = spawnGroup(world, 4);
    killEntity(world, a);
    killEntity(world, d);
    commitWorld(world);
    expect(membersOf(world, a)).toEqual([c, b]);
    expect(recordOf(world, a)?.memberOrder).toEqual([c, b]);
  });

  it("should store no order when [a, b, c, d] minus b and d comes out ascending as [a, c]", () => {
    const world = createWorld(1);
    const [a, b, c, d] = spawnGroup(world, 4);
    killEntity(world, b);
    killEntity(world, d);
    commitWorld(world);
    expect(membersOf(world, a)).toEqual([a, c]);
    expect(recordOf(world, a)).toEqual({ id: a, leader: a });
  });
});

describe("configurationAcquireCombatTarget after a removal", () => {
  it("should take the fight of the last member in Oolite's order: [d, b, c] after a dies", () => {
    // Arrange: a, b, c, d in a's group; c fights x and d fights y.
    const world = createWorld(1);
    const [a, b, c, d] = spawnGroup(world, 4);
    const x = spawnShip(world, 4);
    const y = spawnShip(world, 5);
    fight(world, c, x);
    fight(world, d, y);
    killEntity(world, a);
    commitWorld(world);

    // Act
    configurationAcquireCombatTarget(aiContext(world, b));

    // Assert: walked from the last, c comes first in [d, b, c].
    expect(world.store.get(b)?.nav.targetId).toBe(x);
  });
});

describe("the groups hash line", () => {
  const player = initFlightState(layout);

  it("should print B then A as a third field after the leader of leader, A, B dies", () => {
    // Arrange
    const world = createWorld(1);
    const [leader, a, b] = spawnGroup(world, 3);
    killEntity(world, leader);
    commitWorld(world);
    const base = `${serializeFlight(player)}\n${serializeWorldSection(world)}`;

    // Act
    const hash = hashWorld(player, world);

    // Assert
    expect(hash).toBe(fnv1a32(`${base}\ngroups:${leader},${leader},${b}/${a}`));
  });

  it("should print the record as before when only the last member died", () => {
    const world = createWorld(1);
    const [leader, , b] = spawnGroup(world, 3);
    killEntity(world, b);
    commitWorld(world);
    const base = `${serializeFlight(player)}\n${serializeWorldSection(world)}`;
    expect(hashWorld(player, world)).toBe(
      fnv1a32(`${base}\ngroups:${leader},${leader}`),
    );
  });
});

// Helpers

function shipInit(index: number, extra: Partial<SpawnInit> = {}): SpawnInit {
  return {
    kind: "ship",
    specKey: "viper",
    scanClass: "CLASS_NEUTRAL",
    position: vec(100 * (index + 1), -20 * index, 30),
    orientation: identity(),
    radius: 35,
    speed: 12.5,
    ...extra,
  };
}

function spawnShip(
  world: World,
  index: number,
  extra: Partial<SpawnInit> = {},
): EntityId {
  const result = spawnEntity(world, shipInit(index, extra), 3);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

type Ids3 = [EntityId, EntityId, EntityId];
type Ids4 = [EntityId, EntityId, EntityId, EntityId];
type Ids5 = [EntityId, EntityId, EntityId, EntityId, EntityId];

/** Spawn `size` ships in one group founded by the first, with its record; their ids in spawn order. */
function spawnGroup(world: World, size: 3): Ids3;
function spawnGroup(world: World, size: 4): Ids4;
function spawnGroup(world: World, size: 5): Ids5;
function spawnGroup(world: World, size: number): EntityId[] {
  const founder = world.store.nextId;
  const ids: EntityId[] = [];
  for (let i = 0; i < size; i += 1) {
    ids.push(spawnShip(world, ids.length, { groupId: founder }));
  }
  world.groups = [...world.groups, { id: founder, leader: founder }];
  return ids;
}

function membersOf(world: World, groupId: EntityId): readonly EntityId[] {
  return createWorldView(world, initFlightState(layout), layout).groupMembers(
    groupId,
  );
}

function recordOf(
  world: World,
  groupId: EntityId,
): World["groups"][number] | undefined {
  return world.groups.find((record) => record.id === groupId);
}

/** `ship` attacks `target`: a target and a hostile behaviour (`isFighting`). */
function fight(world: World, ship: EntityId, target: EntityId): void {
  const entity = world.store.get(ship) as Entity;
  entity.nav.targetId = target;
  entity.nav.behaviour = "ATTACK_TARGET";
}

function aiContext(world: World, self: EntityId): AiContext {
  const player = initFlightState(layout);
  return {
    self,
    view: createWorldView(world, player, layout),
    ctl: createShipControl(world, self, player.tick),
    ai: { aiKey: "priority", params: {}, wakeTick: 0, nextThinkTick: 0 },
    random: () => 0.5,
  };
}
