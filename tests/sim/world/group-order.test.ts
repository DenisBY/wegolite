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

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { configurationAcquireCombatTarget } from "../../../src/sim/ai/priority/configurations.js";
import { writeConstructorState } from "../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import {
  initFlightState,
  serializeFlight,
} from "../../../src/sim/flight/state.js";
import { fnv1a32 } from "../../../src/sim/hash.js";
import { identity, vec } from "../../../src/sim/math.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { addGroupMember } from "../../../src/sim/world/group-members.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { retireShip } from "../../../src/sim/world/retire.js";
import type { RetireReason } from "../../../src/sim/world/retire.js";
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

describe("a removal from the middle or the end", () => {
  it("should move the last member into the gap: [a, b, c, d] minus b reads [a, d, c]", () => {
    const world = createWorld(1);
    const [a, b, c, d] = spawnGroup(world, 4);
    killEntity(world, b);
    commitWorld(world);
    expect(membersOf(world, a)).toEqual([a, d, c]);
  });

  it("should keep the order and store nothing when the last member dies", () => {
    const world = createWorld(1);
    const [a, b, c] = spawnGroup(world, 3);
    killEntity(world, c);
    commitWorld(world);
    expect(membersOf(world, a)).toEqual([a, b]);
    expect(recordOf(world, a)).toEqual({ id: a, leader: a });
  });

  it.each<RetireReason>(["docked", "jumped"])(
    "should swap a ship retired as %s out at the commit",
    (reason) => {
      const world = createWorld(1);
      const [a, b, c, d] = spawnGroup(world, 4);
      retireShip(world, a, reason);
      commitWorld(world);
      expect(membersOf(world, a)).toEqual([d, b, c]);
    },
  );
});

describe("addGroupMember", () => {
  it("should swap a group change out of the old group at once and append it to the new one", () => {
    // Arrange: a of [a, b, c] moves into [x, y], a below x.
    const world = createWorld(1);
    const [a, b, c] = spawnGroup(world, 3);
    const [x, y] = spawnGroup(world, 2);
    entityOf(world, a).ownerId = y;

    // Act
    addGroupMember(world, x, a);

    // Assert
    expect(membersOf(world, a)).toEqual([c, b]);
    expect(membersOf(world, x)).toEqual([x, y, a]);
    expect(entityOf(world, a).groupId).toBe(x);
    expect(entityOf(world, a).ownerId).toBe(NO_ENTITY);
  });

  it("should keep the owner of a ship that had no group", () => {
    const world = createWorld(1);
    const [x] = spawnGroup(world, 2);
    const loner = spawnShip(world, 9, { ownerId: x });
    addGroupMember(world, x, loner);
    expect(entityOf(world, loner).ownerId).toBe(x);
  });

  it("should store nothing when an id above every member joins an ascending group", () => {
    const world = createWorld(1);
    const [x, y] = spawnGroup(world, 2);
    const late = spawnShip(world, 9);
    addGroupMember(world, x, late);
    expect(membersOf(world, x)).toEqual([x, y, late]);
    expect(recordOf(world, x)).toEqual({ id: x, leader: x });
  });

  it("should take a ship out of its group with NO_ENTITY, clearing its owner", () => {
    // Arrange
    const world = createWorld(1);
    const [a, b, c] = spawnGroup(world, 3);
    entityOf(world, a).ownerId = c;

    // Act
    addGroupMember(world, NO_ENTITY, a);

    // Assert
    expect(membersOf(world, a)).toEqual([c, b]);
    expect(entityOf(world, a).groupId).toBe(NO_ENTITY);
    expect(entityOf(world, a).ownerId).toBe(NO_ENTITY);
  });

  it("should change nothing for a ship already in the group or a group no record has", () => {
    const world = createWorld(1);
    const [a, b] = spawnGroup(world, 2);
    entityOf(world, b).ownerId = a;
    addGroupMember(world, a, b);
    addGroupMember(world, 9999, b);
    expect(membersOf(world, a)).toEqual([a, b]);
    expect(entityOf(world, b)).toMatchObject({ groupId: a, ownerId: a });
  });

  it("should append a spawn into a group that stores an order", () => {
    const world = createWorld(1);
    const [leader, a, b] = spawnGroup(world, 3);
    killEntity(world, leader);
    commitWorld(world);
    const late = spawnShip(world, 9, { groupId: leader });
    expect(membersOf(world, leader)).toEqual([b, a, late]);
    expect(recordOf(world, leader)?.memberOrder).toEqual([b, a, late]);
  });
});

describe("escortsOf in the mother's group order", () => {
  it("should read [e2, e1] after e0 of a mother's group dies, and stand them down in that order", () => {
    // Arrange: a mother and escorts e0, e1, e2 in slots 0, 1, 2, one group,
    // all aiming at one target.
    const world = createWorld(1);
    const mother = priorityShip(world, 0);
    const escorts = [0, 1, 2].map((slot) =>
      priorityShip(world, slot + 1, {
        ownerId: mother,
        escortSlot: slot,
        groupId: mother,
      }),
    );
    entityOf(world, mother).groupId = mother;
    world.groups = [{ id: mother, leader: mother }];
    const [e0, e1, e2] = escorts as Ids3;
    const target = spawnShip(world, 8);
    for (const id of [mother, e1, e2])
      entityOf(world, id).nav.targetId = target;
    killEntity(world, e0);
    commitWorld(world);

    // Act
    const order = view(world).escortsOf(mother);
    createShipControl(world, mother, 0).standDownEscorts(mother, target);

    // Assert
    expect(order).toEqual([e2, e1]);
    expect(world.aiQueue.map((event) => [event.to, event.name])).toEqual([
      [mother, "shipTargetLost"],
      [e2, "shipTargetLost"],
      [e1, "shipTargetLost"],
    ]);
  });

  it("should put the escorts the mother's group lists first, then the rest by slot", () => {
    const world = createWorld(1);
    const [mother, inGroup] = spawnGroup(world, 2);
    const outsider = spawnShip(world, 7, { ownerId: mother, escortSlot: 0 });
    entityOf(world, inGroup).ownerId = mother;
    entityOf(world, inGroup).steer.escortSlot = 3;
    expect(view(world).escortsOf(mother)).toEqual([inGroup, outsider]);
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

type Ids2 = [EntityId, EntityId];
type Ids3 = [EntityId, EntityId, EntityId];
type Ids4 = [EntityId, EntityId, EntityId, EntityId];
type Ids5 = [EntityId, EntityId, EntityId, EntityId, EntityId];

/** Spawn `size` ships in one group founded by the first, with its record; their ids in spawn order. */
function spawnGroup(world: World, size: 2): Ids2;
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

function entityOf(world: World, id: EntityId): Entity {
  const entity = world.store.get(id);
  if (entity === undefined) throw new Error(`no live entity ${String(id)}`);
  return entity;
}

function view(world: World): ReturnType<typeof createWorldView> {
  return createWorldView(world, initFlightState(layout), layout);
}

/** A ship running the priority AI, whose escorts run the same key. */
function priorityShip(
  world: World,
  index: number,
  extra: Partial<SpawnInit> = {},
): EntityId {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7200);
  return spawnShip(world, index, { ai, ...extra });
}
