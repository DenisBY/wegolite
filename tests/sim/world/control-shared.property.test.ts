// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The closed cross-ship members of `ShipControl` are total and stay inside the
 * shared domain (Phase 23 D-16, D-22, D-23; plan 23-06, T-23-12): any sequence
 * of `writeShared`, `standDownEscorts`, `noteDistraction` and
 * `appointGroupLeader` calls, with arbitrary actors, ids, keys, fields and
 * values, never throws and leaves every entity and group record exactly as the
 * sanitiser and the snapshot accept it, so nothing is repaired afterwards and
 * the world still snapshots and hashes.
 *
 * Plan 23.1-11 (the D-22 amendment, T-23.1-21): `cd.cargoDropped` is written
 * cross-ship with the value 0 only and `cargodemandpaid` never, and
 * `configurationForgetCargoDemand` resets a group in any member order to the
 * state the group-order application gives, writing the members in that
 * order (`oolite-priorityai.js:4808-4815`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { configurationForgetCargoDemand } from "../../../src/sim/ai/priority/configurations-pirate.js";
import {
  addDefenseTarget,
  cargoDemand,
  setCargoDemand,
  setPrimaryAggressor,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import type { AiComponent } from "../../../src/sim/ai/types.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { ShipControl } from "../../../src/sim/world/control.js";
import {
  createShipControl,
  isValidInWorld,
} from "../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { addGroupMember } from "../../../src/sim/world/group-members.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  SHARED_PARAM_KEYS,
} from "../../../src/sim/world/ids.js";
import {
  sanitizeEntity,
  sanitizeGroups,
} from "../../../src/sim/world/sanitize.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { snapshotWorld } from "../../../src/sim/world/snapshot.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** One call of a cross-ship member, as data. */
type Call =
  | {
      readonly kind: "writeShared";
      readonly actor: number;
      /** The id the call names; null for the actor's own (the usual case). */
      readonly id: number | null;
      readonly target: number;
      readonly key: string;
      readonly field: string;
      readonly value: number | boolean | string;
    }
  | {
      readonly kind: "standDownEscorts";
      readonly actor: number;
      readonly id: number | null;
      readonly target: number;
    }
  | {
      readonly kind: "noteDistraction";
      readonly actor: number;
      readonly id: number | null;
      readonly whom: number;
    }
  | {
      readonly kind: "appointGroupLeader";
      readonly actor: number;
      readonly id: number | null;
      readonly groupId: number;
      readonly leader: number;
    };

describe("the cross-ship members of ShipControl", () => {
  it("should leave every entity and group record inside the shared domain after any sequence of calls, and never throw", () => {
    fc.assert(
      fc.property(fc.array(callArb()), (calls) => {
        // Arrange
        const world = scene();

        // Act
        for (const call of calls) apply(world, call);

        // Assert
        for (const entity of world.store.live) {
          const copy = structuredClone(entity);
          expect(sanitizeEntity(copy), `entity ${entity.id}`).toBe(false);
          expect(copy).toEqual(entity);
        }
        expect(sanitizeGroups(world)).toBe(0);
        expect(() => hashWorld(initFlightState(layout), world)).not.toThrow();
        world.aiQueue.length = 0;
        expect(() => snapshotWorld(world)).not.toThrow();
      }),
      { numRuns: 300 },
    );
  });
});

describe("writeShared of the dropped-cargo record (the D-22 amendment)", () => {
  it("should reset it to 0 when asked for 0, and never write any other value", () => {
    fc.assert(
      fc.property(fc.array(valueArb()), (values) => {
        // Arrange
        const world = scene();
        const target = aiAt(world, 102);
        setCargoDemand(target, "cargoDropped", 7);
        const control = createShipControl(world, 101, 0);

        for (const value of values) {
          // Act
          const before = cargoDemand(target, "cargoDropped");
          control.writeShared(101, 102, "cd", "cargoDropped", value);

          // Assert
          expect(cargoDemand(target, "cargoDropped")).toBe(
            value === 0 ? 0 : before,
          );
        }
      }),
      { numRuns: 200 },
    );
  });

  it("should never change the paid flag of another ship, whatever the field and value", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(cdFieldArb(), valueArb())),
        fc.constantFrom(-1, 0, 1),
        (writes, paid) => {
          // Arrange
          const world = scene();
          const target = aiAt(world, 102);
          setCargoDemand(target, "cargodemandpaid", paid);
          const control = createShipControl(world, 101, 0);

          // Act
          for (const [field, value] of writes) {
            control.writeShared(101, 102, "cd", field, value);
          }

          // Assert
          expect(cargoDemand(target, "cargodemandpaid")).toBe(paid);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("configurationForgetCargoDemand over a world group", () => {
  it("should leave every member as the group-order application does, in any member order", () => {
    fc.assert(
      fc.property(
        fc.shuffledSubarray([101, 102, 103, 104, 105, 106, 107], {
          minLength: 7,
        }),
        fc.array(fc.integer({ min: -1, max: 9 }), {
          minLength: 7,
          maxLength: 7,
        }),
        fc.integer({ min: 1, max: 9 }),
        (order, dropped, demanded) => {
          // Arrange: one group 101 in `order` (106 flies the test pilot, 107
          // an unstarted priority AI), the actor 101 with a demand.
          const world = scene();
          world.groups = [{ id: 101, leader: 101 }];
          for (const id of order) addGroupMember(world, NO_ENTITY, id);
          for (const id of order) addGroupMember(world, 101, id);
          order.forEach((id, i) => {
            const ai = world.store.get(id)?.ai;
            if (ai?.aiKey === "priority") {
              setCargoDemand(ai, "cargoDropped", dropped[i] ?? -1);
            }
          });
          const actor = aiAt(world, 101);
          setCargoDemand(actor, "cargodemanded", demanded);
          setCargoDemand(actor, "cargodemandmet", 1);
          const before = order.map((id) => droppedOf(world, id));
          const expected = order.map((id, i) =>
            STARTED.has(id) ? 0 : before[i],
          );
          const written: number[] = [];

          // Act
          configurationForgetCargoDemand({
            self: 101,
            view: createWorldView(world, initFlightState(layout), layout),
            ctl: recordingTargets(createShipControl(world, 101, 0), written),
            ai: actor,
            random: () => {
              throw new Error("unexpected draw");
            },
          });

          // Assert
          expect(order.map((id) => droppedOf(world, id))).toEqual(expected);
          expect(written).toEqual(
            order.filter((id) => id !== 101 && STARTED.has(id)),
          );
          expect(cargoDemand(actor, "cargodemanded")).toBe(-1);
          expect(cargoDemand(actor, "cargodemandmet")).toBe(-1);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// Helpers

/** The scene's ships that run a started priority AI. */
const STARTED: ReadonlySet<number> = new Set([101, 102, 103, 104, 105]);

/** The priority component of the scene's ship `id`. */
function aiAt(world: World, id: number): AiComponent {
  const ai = world.store.get(id)?.ai;
  if (ai === undefined || ai === null) throw new Error(`no AI on ${id}`);
  return ai;
}

/** The dropped-cargo count of `id`; null for a ship without a priority AI. */
function droppedOf(world: World, id: number): number | null {
  const ai = world.store.get(id)?.ai;
  return ai?.aiKey === "priority" ? cargoDemand(ai, "cargoDropped") : null;
}

/** `control` with the targets of its `writeShared` calls appended to `into`. */
function recordingTargets(control: ShipControl, into: number[]): ShipControl {
  return {
    ...control,
    writeShared: (id, target, key, field, value) => {
      into.push(target);
      control.writeShared(id, target, key, field, value);
    },
  };
}

/** The `cd` fields, the ones not cross-writable included, and any other name. */
function cdFieldArb(): fc.Arbitrary<string> {
  return fc.oneof(
    fc.constantFrom(
      "cargodemand",
      "cargodemanded",
      "cargodemandmet",
      "cargodemandpaid",
      "cargoDropped",
    ),
    fc.string(),
  );
}

/**
 * A fixed world: two groups of started priority ships (101 leads 102 and 103,
 * which escort it; 104 leads 105), a test-pilot ship (106) and an unstarted
 * priority ship (107), with targets, aggressors and defense targets set so
 * the stand-down and the distraction have something to touch.
 */
function scene(): World {
  const world = createWorld(1);
  const started = (overrides: Partial<SpawnInit>): Entity => {
    const ai = createPriorityAi("trader", 0);
    writeConstructorState(ai, 7200);
    return spawn(world, { ai, ...overrides });
  };
  const lead = started({ groupId: 101 });
  started({ groupId: 101, ownerId: lead.id, escortSlot: 1 });
  started({ groupId: 101, ownerId: lead.id, escortSlot: 0 });
  const second = started({ groupId: 104 });
  started({ groupId: 104 });
  spawn(world, {});
  spawn(world, { ai: createPriorityAi("trader", 0) });
  world.groups = [
    { id: 101, leader: 101 },
    { id: second.id, leader: second.id },
  ];
  const isLive = (id: number): boolean => isValidInWorld(world, id);
  for (const entity of world.store.live) {
    entity.nav.targetId = entity.id === 104 ? 101 : 104;
    if (entity.ai === null) continue;
    setPrimaryAggressor(entity.ai, 104);
    for (const id of [PLAYER_ID, MAIN_STATION_ID, 104, 105]) {
      addDefenseTarget(entity.ai, id, isLive);
    }
  }
  return world;
}

function spawn(world: World, overrides: Partial<SpawnInit>): Entity {
  const index = world.store.nextId;
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "test-ship",
      scanClass: "CLASS_NEUTRAL",
      position: vec(index * 5000, 0, 0),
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

function apply(world: World, call: Call): void {
  const control = createShipControl(world, call.actor, 0);
  const id = call.id ?? call.actor;
  switch (call.kind) {
    case "writeShared":
      control.writeShared(
        id,
        call.target,
        call.key as never,
        call.field,
        call.value,
      );
      return;
    case "standDownEscorts":
      control.standDownEscorts(id, call.target);
      return;
    case "noteDistraction":
      control.noteDistraction(id, call.whom);
      return;
    case "appointGroupLeader":
      control.appointGroupLeader(id, call.groupId, call.leader);
      return;
  }
}

/** Ids the scene holds, the player and statics, and ids nothing holds. */
function idArb(): fc.Arbitrary<number> {
  return fc.oneof(
    fc.integer({ min: 101, max: 107 }),
    fc.constantFrom(NO_ENTITY, PLAYER_ID, MAIN_STATION_ID, 9999, -1, 2 ** 32),
    fc.double(),
  );
}

/** Any value a caller could pass, well formed or not. */
function valueArb(): fc.Arbitrary<number | boolean | string> {
  return fc.oneof(
    fc.double(),
    fc.integer(),
    fc.boolean(),
    fc.string(),
    fc.constantFrom("player-trader", "player-pirate", "x".repeat(129)),
  );
}

function callArb(): fc.Arbitrary<Call> {
  const actor = fc.integer({ min: 101, max: 107 });
  return fc.oneof(
    fc.record({
      kind: fc.constant("writeShared" as const),
      actor,
      id: fc.option(idArb(), { freq: 2 }),
      target: idArb(),
      key: fc.oneof(
        fc.constantFrom(...SHARED_PARAM_KEYS, "comm", "__proto__"),
        fc.string(),
      ),
      field: fc.oneof(
        fc.constantFrom(
          "cargodemand",
          "cargodemanded",
          "cargodemandmet",
          "cargodemandpaid",
          "cargoDropped",
          "role",
          "personality",
          "constructor",
        ),
        fc.string(),
      ),
      value: valueArb(),
    }),
    fc.record({
      kind: fc.constant("standDownEscorts" as const),
      actor,
      id: fc.option(idArb(), { freq: 2 }),
      target: idArb(),
    }),
    fc.record({
      kind: fc.constant("noteDistraction" as const),
      actor,
      id: fc.option(idArb(), { freq: 2 }),
      whom: idArb(),
    }),
    fc.record({
      kind: fc.constant("appointGroupLeader" as const),
      actor,
      id: fc.option(idArb(), { freq: 2 }),
      // Mostly the scene's two groups, so the membership checks are reached.
      groupId: fc.oneof(
        { weight: 3, arbitrary: fc.constantFrom(101, 104) },
        { weight: 1, arbitrary: idArb() },
      ),
      leader: idArb(),
    }),
  );
}
