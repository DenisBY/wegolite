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
  setFoundTarget,
  setMessageExpiryTick,
  setPrimaryAggressor,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import type { AiContext, AiEvent } from "../../../src/sim/ai/types.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import { postDistress } from "../../../src/sim/world/requests.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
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

describe("broadcastDistressMessage (broadcastDistressMessageWithDumping:NO, ShipEntityAI.m:683-760)", () => {
  it("should post distressMessageReceived(a = aggressor, b = sender) to the scanned NPC ships in scan order", () => {
    // Arrange: two ships, a pod, a wreck and the player around the sender.
    const { world, player, sender, aggressor, near } = distressScene();
    const view = viewOf(world, player);

    // Act
    postDistress(world, view, sender.id, TICK);

    // Assert: the unpowered scan's ships, in its order; the pod is skipped
    // by the scan, the wreck has no crew and the player gets nothing from a
    // JS AI (:715).
    const ships = view
      .scanner(sender.id, true)
      .filter((id) => world.store.get(id)?.kind === "ship");
    expect(new Set(ships)).toEqual(
      new Set([aggressor.id, ...near.map((s) => s.id)]),
    );
    expect(world.aiQueue).toEqual(
      ships.map((to) => ({
        to,
        name: "distressMessageReceived",
        a: aggressor.id,
        b: sender.id,
      })),
    );
  });

  it("should release no cargo: the sender's cargo and the world's entities stay as they were (OOJSShip.m:3663)", () => {
    // Arrange: low energy, which would dump cargo with dumping on (:705).
    const { world, player, sender } = distressScene();
    sender.cargo = 3;
    sender.energy = 1;
    const view = viewOf(world, player);
    const entitiesBefore = world.store.live.map((e) => e.id);

    // Act
    postDistress(world, view, sender.id, TICK);

    // Assert
    expect(world.aiQueue.length).toBeGreaterThan(0);
    expect(sender.cargo).toBe(3);
    expect(world.store.live.map((e) => e.id)).toEqual(entitiesBefore);
  });

  it("should draw nothing and post nothing without a primary aggressor", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setPrimaryAggressor(aiOf(sender), 0);
    const streamBefore = sender.rng.combat;

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(sender.rng.combat).toBe(streamBefore);
    expect(world.aiQueue).toEqual([]);
  });

  it("should clear the sender's found target, aggressor or not (DESTROY(_foundTarget), :686)", () => {
    // Arrange
    const { world, player, sender, aggressor } = distressScene();
    setPrimaryAggressor(aiOf(sender), 0);
    setFoundTarget(aiOf(sender), aggressor.id);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(foundTarget(aiOf(sender))).toBe(0);
  });

  it("should suppress the call while 1 s of message time is left and the combat draw is below 0.5 (messageTime > 2 * randf(), :693)", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setMessageExpiryTick(aiOf(sender), TICK + 120);
    sender.rng.combat = seedWithFirstDraw((r) => r < 0.5);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });

  it("should let the call through while 1 s of message time is left and the combat draw is above 0.5", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setMessageExpiryTick(aiOf(sender), TICK + 120);
    sender.rng.combat = seedWithFirstDraw((r) => r > 0.5);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue.length).toBeGreaterThan(0);
  });

  it("should always suppress the call while 3 s of message time are left (2 * randf() < 2)", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setMessageExpiryTick(aiOf(sender), TICK + 360);
    sender.rng.combat = seedWithFirstDraw((r) => r > 0.99);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });

  it("should let the call through with no message expiry or a past one, whatever the draw, taking one combat draw", () => {
    for (const expiry of [0, TICK - 1, TICK]) {
      // Arrange
      const { world, player, sender } = distressScene();
      setMessageExpiryTick(aiOf(sender), expiry);
      const seed = seedWithFirstDraw((r) => r < 0.01);
      sender.rng.combat = seed;
      const reference = createRngState(seed);
      rngNext(reference);

      // Act
      postDistress(world, viewOf(world, player), sender.id, TICK);

      // Assert
      expect(world.aiQueue.length).toBeGreaterThan(0);
      expect(sender.rng.combat).toBe(reference.s);
    }
  });

  it("should post nothing for a sender with a bounty (only clean ships are heard, :728)", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    sender.bounty = 5;

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });

  it("should post nothing for a missing, dead or AI-less sender, or from a control built without a view", () => {
    // Arrange
    const { world, player, sender, near } = distressScene();
    const view = viewOf(world, player);
    const [plain] = near as [Entity, Entity];
    plain.ai = null;

    // Act
    postDistress(world, view, 99_999, TICK);
    postDistress(world, view, plain.id, TICK);
    createShipControl(world, sender.id, TICK).broadcastDistressMessage(
      sender.id,
    );
    sender.dead = true;
    postDistress(world, view, sender.id, TICK);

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

/** The tick of the distress cases. */
const TICK = 1000;

/**
 * A clean sender attacked by `aggressor`, with two more ships, a cargo pod, a
 * wreck and the player in flight, all within 2 km of it; its combat stream
 * gives a first draw below 0.01.
 */
function distressScene() {
  const world = createWorld(1);
  const sender = ship(world, { position: vec(0, 50_000, 0) });
  const aggressor = ship(world, { position: vec(500, 50_000, 300) });
  const near = [
    ship(world, { position: vec(-400, 50_000, -900) }),
    ship(world, { position: vec(900, 50_000, 1200) }),
  ];
  for (const [kind, scanClass, z] of [
    ["cargo", "CLASS_CARGO", -200],
    ["wreckage", "CLASS_NO_DRAW", 700],
  ] as const) {
    const result = spawnEntity(
      world,
      {
        kind,
        specKey: "test-ship",
        scanClass,
        position: vec(100, 50_000, z),
        orientation: identity(),
        radius: 5,
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  }
  setPrimaryAggressor(aiOf(sender), aggressor.id);
  sender.rng.combat = seedWithFirstDraw((r) => r < 0.01);
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.tick = TICK;
  player.position = vec(-700, 50_000, 400);
  return { world, player, sender, aggressor, near };
}

function viewOf(world: World, player: FlightState): WorldView {
  return createWorldView(world, player, layout);
}

/** The first seed whose first mulberry32 draw satisfies `accept`. */
function seedWithFirstDraw(accept: (r: number) => boolean): number {
  for (let seed = 1; seed < 1_000_000; seed += 1) {
    if (accept(rngNext(createRngState(seed)))) return seed;
  }
  throw new Error("no seed found");
}
