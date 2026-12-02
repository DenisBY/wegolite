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
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  addDefenseTarget,
  setPrimaryAggressor,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import {
  createShipControl,
  isValidInWorld,
} from "../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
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

// Helpers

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
