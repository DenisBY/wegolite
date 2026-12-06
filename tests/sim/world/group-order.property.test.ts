// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The world's group member order against a reference model of Oolite's
 * `OOShipGroup` array (owner decision of 2026-12-05, plan 23.1-23): a join
 * appends when the ship is absent (`addShip:`, `OOShipGroup.m:247-266`); a
 * group change or a leave swap-removes the ship from its old group at once
 * (`removeShip:`, :268-296, through `setGroup:`, `ShipEntity.m:5975-5989`);
 * the dead leave at the commit, in ascending id, out of one list per group
 * (`dealloc`'s `removeShip:`, `ShipEntity.m:1044`); an empty group is dropped
 * at the commit, as `pruneEmptyGroups` does.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import { groupMemberIdsOf } from "../../../src/sim/world/escort-order.js";
import { addGroupMember } from "../../../src/sim/world/group-members.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { retireShip } from "../../../src/sim/world/retire.js";
import { sanitizeGroups } from "../../../src/sim/world/sanitize.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import type { WorldSnapshot } from "../../../src/sim/world/snapshot.js";
import {
  commitWorld,
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

type Command =
  | { readonly kind: "found" }
  | { readonly kind: "join"; readonly group: number }
  | { readonly kind: "kill"; readonly ship: number }
  | {
      readonly kind: "retire";
      readonly ship: number;
      readonly reason: "docked" | "jumped";
    }
  | {
      readonly kind: "killSeveral";
      readonly group: number;
      readonly count: number;
    }
  | { readonly kind: "commit" }
  | {
      readonly kind: "move";
      readonly ship: number;
      readonly group: number;
      readonly leave: boolean;
    };

const command: fc.Arbitrary<Command> = fc.oneof(
  fc.constant({ kind: "found" } as const),
  fc.record({ kind: fc.constant("join" as const), group: fc.nat() }),
  fc.record({ kind: fc.constant("kill" as const), ship: fc.nat() }),
  fc.record({
    kind: fc.constant("retire" as const),
    ship: fc.nat(),
    reason: fc.constantFrom("docked" as const, "jumped" as const),
  }),
  fc.record({
    kind: fc.constant("killSeveral" as const),
    group: fc.nat(),
    count: fc.integer({ min: 2, max: 4 }),
  }),
  fc.constant({ kind: "commit" } as const),
  fc.record({
    kind: fc.constant("move" as const),
    ship: fc.nat(),
    group: fc.nat(),
    leave: fc.boolean(),
  }),
);

describe("the group member order against Oolite's array", () => {
  it("should agree with the reference model after every command and after a snapshot round trip", () => {
    fc.assert(
      fc.property(
        fc.array(command, { minLength: 1, size: "medium" }),
        (commands) => {
          // Arrange
          const world = createWorld(7);
          const model = new OoliteGroups();

          for (const cmd of commands) {
            // Act
            apply(world, model, cmd);

            // Assert
            expectAgreement(world, model);
          }

          commitWorld(world);
          model.commit();
          world.aiQueue.length = 0;
          const restored = restoreWorld(
            JSON.parse(JSON.stringify(snapshotWorld(world))) as WorldSnapshot,
          );
          const player = initFlightState(layout);
          expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
          expectAgreement(restored, model);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// Helpers

/** Oolite's member arrays, the dead kept in place until the commit. */
class OoliteGroups {
  readonly lists = new Map<EntityId, EntityId[]>();
  readonly groupOf = new Map<EntityId, EntityId>();
  readonly dead = new Set<EntityId>();

  found(id: EntityId): void {
    this.lists.set(id, [id]);
    this.groupOf.set(id, id);
  }

  join(group: EntityId, id: EntityId): void {
    this.lists.get(group)?.push(id);
    this.groupOf.set(id, group);
  }

  kill(id: EntityId): void {
    this.dead.add(id);
  }

  move(id: EntityId, group: EntityId): void {
    const old = this.groupOf.get(id) ?? NO_ENTITY;
    if (old === group) return;
    if (old !== NO_ENTITY) {
      swapRemove(this.lists.get(old) ?? [], id);
      this.groupOf.delete(id);
    }
    if (group !== NO_ENTITY) this.join(group, id);
  }

  commit(): void {
    for (const id of [...this.dead].sort((a, b) => a - b)) {
      const group = this.groupOf.get(id);
      if (group !== undefined) swapRemove(this.lists.get(group) ?? [], id);
      this.groupOf.delete(id);
    }
    this.dead.clear();
    for (const [group, list] of this.lists) {
      if (list.length === 0) this.lists.delete(group);
    }
  }
}

function swapRemove(list: EntityId[], id: EntityId): void {
  const index = list.indexOf(id);
  if (index < 0) return;
  const last = list.pop() as EntityId;
  if (index < list.length) list[index] = last;
}

function apply(world: World, model: OoliteGroups, cmd: Command): void {
  const groups = [...model.lists.keys()].sort((a, b) => a - b);
  const alive = world.store.live
    .filter((entity) => !entity.dead)
    .map((entity) => entity.id);
  switch (cmd.kind) {
    case "found": {
      const id = spawn(world, world.store.nextId);
      world.groups = [...world.groups, { id, leader: id }].sort(
        (a, b) => a.id - b.id,
      );
      model.found(id);
      return;
    }
    case "join": {
      if (groups.length === 0) return;
      const group = groups[cmd.group % groups.length] as EntityId;
      model.join(group, spawn(world, group));
      return;
    }
    case "kill":
    case "retire": {
      if (alive.length === 0) return;
      const id = alive[cmd.ship % alive.length] as EntityId;
      if (cmd.kind === "kill") killEntity(world, id);
      else retireShip(world, id, cmd.reason);
      model.kill(id);
      return;
    }
    case "killSeveral": {
      if (groups.length === 0) return;
      const group = groups[cmd.group % groups.length] as EntityId;
      const members = (model.lists.get(group) ?? []).filter(
        (id) => !model.dead.has(id),
      );
      for (const id of members.slice(0, cmd.count)) {
        killEntity(world, id);
        model.kill(id);
      }
      commitWorld(world);
      model.commit();
      return;
    }
    case "commit": {
      commitWorld(world);
      model.commit();
      return;
    }
    case "move": {
      if (alive.length === 0) return;
      const id = alive[cmd.ship % alive.length] as EntityId;
      const group =
        cmd.leave || groups.length === 0
          ? NO_ENTITY
          : (groups[cmd.group % groups.length] as EntityId);
      addGroupMember(world, group, id);
      model.move(id, group);
      return;
    }
    default: {
      const exhaustive: never = cmd;
      throw new Error(`unknown command ${String(exhaustive)}`);
    }
  }
}

function spawn(world: World, groupId: EntityId): EntityId {
  const index = world.store.nextId;
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "viper",
      scanClass: "CLASS_NEUTRAL",
      position: vec(100 * index, 0, 30),
      orientation: identity(),
      radius: 35,
      groupId,
    },
    3,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

function expectAgreement(world: World, model: OoliteGroups): void {
  expect(world.groups.map((record) => record.id)).toEqual(
    [...model.lists.keys()].sort((a, b) => a - b),
  );
  for (const record of world.groups) {
    const list = model.lists.get(record.id) ?? [];
    expect(groupMemberIdsOf(world, record.id)).toEqual(
      list.filter((id) => !model.dead.has(id)),
    );
    if (isAscending(list)) expect(record.memberOrder).toBeUndefined();
    else expect(record.memberOrder).toEqual(list);
  }
  expect(sanitizeGroups(world)).toBe(0);
}

function isAscending(list: readonly EntityId[]): boolean {
  return list.every((id, i) => i === 0 || id > (list[i - 1] as EntityId));
}
