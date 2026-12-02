// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The group requests of plan 23-35: the help call, the distress call and the
 * escort offer, through the real `ShipControl` members in a real `stepWorld`
 * (so the actor's own events take plan 23-11's inline path) and through the
 * world functions with a real `WorldView`.
 *
 * Expected orders, gates and return values come from the C at pin 7437f22
 * (`ShipEntityAI.m:315-348`, `:641-760`; `ShipEntity.m:11905-11983`), never
 * from a run of the code under test. The ships run a synthetic module under
 * the priority key that declares `drainAfterThink`, whose `onEvent` records
 * each delivery and then runs the real priority `onEvent`, so plan 23-11's
 * engine effects apply at delivery.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi, priorityAi } from "../../../src/sim/ai/priority.js";
import {
  foundTarget,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import type { AiContext, AiEvent } from "../../../src/sim/ai/types.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

describe("requestHelpFromGroup (groupAttackTarget, ShipEntityAI.m:315-348)", () => {
  it("should post to the members in group order and handle the requester's own event at the call, never queued", () => {
    // Arrange: a three-ship group; the middle ship asks for help.
    const world = createWorld(1);
    const target = ship(world);
    const first = ship(world);
    const requester = ship(world);
    const last = ship(world);
    group(world, first.id, [first, requester, last]);
    requester.nav.targetId = target.id;
    const log = deliveries();
    let handledAtReturn: readonly string[] = [];
    let queuedAtReturn: readonly EntityId[] = [];

    // Act
    runTick(
      world,
      new Map([
        [
          requester.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            handledAtReturn = [...log.entries];
            queuedAtReturn = world.aiQueue
              .filter((e) => e.name === "helpRequestReceived")
              .map((e) => e.to);
          },
        ],
      ]),
      log,
    );

    // Assert
    const help = `helpRequestReceived(${String(requester.id)},${String(target.id)})`;
    expect(handledAtReturn).toEqual([`${String(requester.id)}:${help}`]);
    expect(queuedAtReturn).toEqual([first.id, last.id]);
    expect(log.entries).toEqual([
      `${String(requester.id)}:${help}`,
      `${String(first.id)}:${help}`,
      `${String(last.id)}:${help}`,
    ]);
  });

  it("should give each recipient the requester's target as its found target at delivery", () => {
    // Arrange
    const world = createWorld(1);
    const target = ship(world);
    const leader = ship(world);
    const requester = ship(world);
    const wingman = ship(world);
    group(world, leader.id, [leader, requester, wingman]);
    requester.nav.targetId = target.id;

    // Act
    runTick(world, helpFrom(requester.id), deliveries());

    // Assert
    expect(
      [leader, requester, wingman].map((s) => foundTarget(aiOf(s))),
    ).toEqual([target.id, target.id, target.id]);
  });

  it("should forward to the escorts of a member with a separate escort group, so a ship both enumerations reach gets two events", () => {
    // Arrange: group L holds L, M and E; E is M's escort, so M's escort group
    // (M and E) is not M's group.
    const world = createWorld(1);
    const target = ship(world);
    const leader = ship(world);
    const member = ship(world);
    const escort = ship(world, { ownerId: member.id, escortSlot: 0 });
    group(world, leader.id, [leader, member, escort]);
    leader.nav.targetId = target.id;
    let queuedAtReturn: readonly EntityId[] = [];

    // Act
    runTick(
      world,
      new Map([
        [
          leader.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            queuedAtReturn = world.aiQueue.map((e) => e.to);
          },
        ],
      ]),
      deliveries(),
    );

    // Assert: L inline; then M, E from M's escorts, E at its own position.
    expect(queuedAtReturn).toEqual([member.id, escort.id, escort.id]);
  });

  it("should not forward to the escorts of a member that founded its group, whose escort group is its group", () => {
    // Arrange: a trader leading its own group with two escorts.
    const world = createWorld(1);
    const target = ship(world);
    const trader = ship(world);
    const escortA = ship(world, { escortSlot: 0 });
    const escortB = ship(world, { escortSlot: 1 });
    escortA.ownerId = trader.id;
    escortB.ownerId = trader.id;
    group(world, trader.id, [trader, escortA, escortB]);
    escortB.nav.targetId = target.id;
    let queuedAtReturn: readonly EntityId[] = [];

    // Act
    runTick(
      world,
      new Map([
        [
          escortB.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            queuedAtReturn = world.aiQueue.map((e) => e.to);
          },
        ],
      ]),
      deliveries(),
    );

    // Assert
    expect(queuedAtReturn).toEqual([trader.id, escortA.id]);
  });

  it("should deliver a lone requester's event to itself at the call", () => {
    // Arrange
    const world = createWorld(1);
    const target = ship(world);
    const requester = ship(world);
    requester.nav.targetId = target.id;
    const log = deliveries();
    let atReturn: readonly string[] = [];
    let queuedAtReturn = -1;

    // Act
    runTick(
      world,
      new Map([
        [
          requester.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            atReturn = [...log.entries];
            queuedAtReturn = world.aiQueue.length;
          },
        ],
      ]),
      log,
    );

    // Assert
    expect(atReturn).toEqual([
      `${String(requester.id)}:helpRequestReceived(${String(requester.id)},${String(target.id)})`,
    ]);
    expect(queuedAtReturn).toBe(0);
  });

  it("should post nothing for a requester without a valid target", () => {
    // Arrange: one without a target, one targeting a ship that died.
    const world = createWorld(1);
    const gone = ship(world);
    const idle = ship(world);
    const stale = ship(world);
    group(world, idle.id, [idle, stale]);
    stale.nav.targetId = gone.id;
    gone.dead = true;
    const log = deliveries();

    // Act
    runTick(world, helpFrom(idle.id, stale.id), log);

    // Assert
    expect(log.entries).toEqual([]);
  });

  it("should post nothing from a control built without a view", () => {
    // Arrange
    const world = createWorld(1);
    const target = ship(world);
    const requester = ship(world);
    requester.nav.targetId = target.id;

    // Act
    createShipControl(world, requester.id, 0).requestHelpFromGroup(
      requester.id,
    );

    // Assert
    expect(world.aiQueue).toEqual([]);
  });
});

// Helpers

/** A think script for the ship of its id. */
type ThinkScript = (ctx: AiContext) => void;

/** The deliveries a tick made, as `<to>:<name>(<a>,<b>)`. */
interface DeliveryLog {
  readonly entries: string[];
}

function deliveries(): DeliveryLog {
  return { entries: [] };
}

function describeEvent(event: AiEvent): string {
  const args = [event.a, event.b]
    .filter((v) => v !== undefined)
    .map(String)
    .join(",");
  return `${String(event.to)}:${event.name}(${args})`;
}

/**
 * A live ship with a started priority AI, 5 km from every other ship this
 * helper spawns and far from the station, so no proximity alert fires.
 */
function ship(world: World, overrides: Partial<SpawnInit> = {}): Entity {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7200);
  const init: SpawnInit = {
    kind: "ship",
    specKey: "test-ship",
    scanClass: "CLASS_NEUTRAL",
    position: vec(world.store.nextId * 5000, 20_000, 30_000),
    orientation: identity(),
    radius: 50,
    speed: 0,
    ai,
    ...overrides,
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** Put `members` in the group `id` (its record and every member's groupId). */
function group(world: World, id: EntityId, members: readonly Entity[]): void {
  for (const member of members) member.groupId = id;
  world.groups = [...world.groups, { id, leader: id }].sort(
    (a, b) => a.id - b.id,
  );
}

function aiOf(entity: Entity) {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}

/** Each of `ids` asks its group for help in its think. */
function helpFrom(
  ...ids: readonly EntityId[]
): ReadonlyMap<EntityId, ThinkScript> {
  return new Map(
    ids.map((id) => [
      id,
      (ctx: AiContext) => ctx.ctl.requestHelpFromGroup(ctx.self),
    ]),
  );
}

/**
 * One world step at tick 1 with a test module under the priority key that
 * drains after its think (D-16, D-21): a ship's think runs its script, and
 * every delivery is logged and then handled by the real priority `onEvent`.
 */
function runTick(
  world: World,
  scripts: ReadonlyMap<EntityId, ThinkScript>,
  log: DeliveryLog,
  facts?: NpcStepFacts,
): void {
  const player = initFlightState(layout);
  player.tick = 1;
  const registry: AiRegistry = {
    priority: {
      think: (ctx) => {
        scripts.get(ctx.self)?.(ctx);
      },
      onEvent: (ctx, event) => {
        log.entries.push(describeEvent(event));
        priorityAi.onEvent?.(ctx, event);
      },
      drainAfterThink: true,
    },
  };
  stepWorld(world, player, layout, 1 / 120, registry, facts);
}
