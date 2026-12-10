// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * NPC comms delivery (plan 23-15, D-09): a distress call from the priority
 * AI's `communicate`, through `ShipControl.commsMessage` and
 * `broadcastComms`, to the scanned ships' AI events and to the player's
 * `commsMessage` sim event, in a real `stepWorld`.
 *
 * Expected recipients and timings come from the C at pin 7437f22
 * (`ShipEntity.m:12373-12397`: every scanned non-player ship, the player
 * strictly within `SCANNER_MAX_RANGE`, `messageTime = 6.0`) and from
 * `oolite-priorityai.js:339-403` and `:6690-6693` (the trader's
 * `oolite_makeDistressCall` template is `[oolite-comms-makeDistressCall]`),
 * never from a run of the code under test. The sender runs a synthetic module
 * in a test registry: the trees arrive in plan 23-23.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { communicate } from "../../../src/sim/ai/priority/comms.js";
import {
  messageExpiryTick,
  setCommsRole,
  setLastCommSent,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import type { AiContext, AiEvent } from "../../../src/sim/ai/types.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { broadcastComms } from "../../../src/sim/world/comms.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import {
  COMMS_CLOCK_START_TICKS,
  createWorldView,
} from "../../../src/sim/world/view-impl.js";
import { drainAiEventsNow, stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** A tick past the 10 s priority-2 window of a sender that never spoke. */
const TICK = 2000;

/** Oolite's `messageTime = 6.0` (`ShipEntity.m:12394`) in ticks at 120 Hz. */
const SIX_SECONDS = 720;

describe("a distress call from communicate (tracer, D-09)", () => {
  it("should post one commsMessageReceived per scanned ship with an AI, the sender in a", () => {
    // Arrange
    const scene = distressScene();

    // Act
    const { delivered } = runTick(scene);

    // Assert: both listeners hear it once, from the sender; the inert ship
    // and the pod (no AI) hear nothing.
    const heard = delivered.filter(
      (d) => d.event.name === "commsMessageReceived",
    );
    expect(heard.map((d) => d.to).sort((a, b) => a - b)).toEqual(
      [scene.aggressor.id, scene.listener.id].sort((a, b) => a - b),
    );
    expect(heard.every((d) => d.event.a === scene.sender.id)).toBe(true);
  });

  it("should give the player one commsMessage sim event with the compiled key when it is in range", () => {
    // Arrange
    const scene = distressScene();

    // Act
    const { events } = runTick(scene);

    // Assert
    const comms = events.filter((e) => e.kind === "commsMessage");
    expect(comms).toEqual([
      {
        kind: "commsMessage",
        from: scene.sender.id,
        key: "oolite-comms-makeDistressCall",
        params: {
          oolite_entityClass: `#${String(scene.aggressor.id)}`,
          oolite_entityName: `#${String(scene.aggressor.id)}`,
          oolite_entityCrew: `#${String(scene.aggressor.id)}`,
        },
      },
    ]);
    expect(scene.world.playerComms).toEqual([]);
  });

  it("should set the sender's message expiry 6 s ahead when the player received the call", () => {
    // Arrange
    const scene = distressScene();

    // Act
    runTick(scene);

    // Assert
    expect(messageExpiryTick(aiOf(scene.sender))).toBe(TICK + SIX_SECONDS);
  });

  it("should give the player nothing and leave the expiry alone when the player is out of range", () => {
    // Arrange: the player 25 600 m from the sender (Oolite's test is strict).
    const scene = distressScene();
    scene.player.position = vec(0, 50_000, 25_600);

    // Act
    const { events, delivered } = runTick(scene);

    // Assert: the ships still hear it.
    expect(events.filter((e) => e.kind === "commsMessage")).toEqual([]);
    expect(messageExpiryTick(aiOf(scene.sender))).toBe(0);
    expect(
      delivered.filter((d) => d.event.name === "commsMessageReceived"),
    ).toHaveLength(2);
  });

  it("should show the docked player nothing", () => {
    // Arrange: docked (`receiveCommsMessage:` shows only in flight).
    const scene = distressScene();
    scene.player.mode = "docked";

    // Act
    const { events } = runTick(scene, { playerAlert: 0 });

    // Assert
    expect(events.filter((e) => e.kind === "commsMessage")).toEqual([]);
  });

  it("should send a priority 2 call at a world's tick 0, as a fresh AI is never held back (G-25-2)", () => {
    // Arrange: a sender that never spoke (the constructor's lastCommSent 0,
    // `oolite-priorityai.js:58`) at the first tick of a world; Oolite's
    // `clock.adjustedSeconds` is far past 10 s in play (`:346-354`).
    const scene = distressScene(0);

    // Act
    const { events, delivered } = runTick(scene);

    // Assert
    expect(
      events.filter((e) => e.kind === "commsMessage").map((e) => e.from),
    ).toEqual([scene.sender.id]);
    expect(
      delivered.filter((d) => d.event.name === "commsMessageReceived"),
    ).toHaveLength(2);
  });

  it("should send nothing 1 199 ticks after the sender's last send at priority 2", () => {
    // Arrange: a send at TICK, stored on the comms clock (the production
    // view's tick plus its start); 9.99 s later `send < 10` holds
    // (`oolite-priorityai.js:350-354`).
    const scene = distressScene(TICK + 1199);
    setLastCommSent(aiOf(scene.sender), TICK + COMMS_CLOCK_START_TICKS);

    // Act
    const { events, delivered } = runTick(scene);

    // Assert
    expect(events.filter((e) => e.kind === "commsMessage")).toEqual([]);
    expect(
      delivered.filter((d) => d.event.name === "commsMessageReceived"),
    ).toEqual([]);
  });

  it("should send again 1 200 ticks (10 s) after the sender's last send at priority 2", () => {
    // Arrange: as above, 10 s after the send, where `send < 10` is false.
    const scene = distressScene(TICK + 1200);
    setLastCommSent(aiOf(scene.sender), TICK + COMMS_CLOCK_START_TICKS);

    // Act
    const { events, delivered } = runTick(scene);

    // Assert
    expect(
      events.filter((e) => e.kind === "commsMessage").map((e) => e.from),
    ).toEqual([scene.sender.id]);
    expect(
      delivered.filter((d) => d.event.name === "commsMessageReceived"),
    ).toHaveLength(2);
  });
});

describe("the player comms queue is transient", () => {
  it("should hash a world with a queued player comms entry as the world without it", () => {
    // Arrange
    const scene = distressScene();
    const before = hashWorld(scene.player, scene.world);

    // Act
    scene.world.playerComms.push({
      from: scene.sender.id,
      key: "oolite-comms-makeDistressCall",
      params: {},
    });

    // Assert
    expect(hashWorld(scene.player, scene.world)).toBe(before);
  });

  it("should emit what a handler queued during drainAiEventsNow and leave the queue empty", () => {
    // Arrange
    const scene = distressScene();
    scene.world.playerComms.push({
      from: scene.sender.id,
      key: "oolite-comms-surrender",
      params: {},
    });
    const events: SimEvent[] = [];

    // Act
    drainAiEventsNow(scene.world, scene.player, layout, TICK, events);

    // Assert
    expect(events).toEqual([
      {
        kind: "commsMessage",
        from: scene.sender.id,
        key: "oolite-comms-surrender",
        params: {},
      },
    ]);
    expect(scene.world.playerComms).toEqual([]);
  });
});

describe("broadcastComms", () => {
  it("should never throw, post at most one event per scanned ship and queue at most one player entry, for any sender, key and params", () => {
    fc.assert(
      fc.property(
        arbitraryCommsWorld(),
        fc.oneof(fc.nat(), fc.integer(), fc.double()),
        arbitraryKey(),
        arbitraryParams(),
        (spec, senderPick, key, params) => {
          // Arrange
          const { world, player } = buildCommsWorld(spec);
          const view = createWorldView(world, player, layout);
          const sender = pickSender(world, senderPick);
          const scanned = new Set(view.scanner(sender));

          // Act
          broadcastComms(world, view, sender, key, params, TICK);

          // Assert
          const recipients = world.aiQueue.map((e) => e.to);
          expect(new Set(recipients).size).toBe(recipients.length);
          expect(recipients.every((id) => scanned.has(id))).toBe(true);
          expect(
            world.aiQueue.every(
              (e) => e.name === "commsMessageReceived" && e.a === sender,
            ),
          ).toBe(true);
          expect(world.playerComms.length).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("should never change the world hash when no AI ship hears the message and the player is out of range", () => {
    fc.assert(
      fc.property(
        arbitraryCommsWorld(),
        fc.nat(),
        arbitraryKey(),
        arbitraryParams(),
        (spec, senderPick, key, params) => {
          // Arrange: the player beyond the scanner range of every ship.
          const { world, player } = buildCommsWorld(spec);
          player.position = vec(0, 500_000, 0);
          const view = createWorldView(world, player, layout);
          const sender = pickSender(world, senderPick);
          const before = hashWorld(player, world);

          // Act
          broadcastComms(world, view, sender, key, params, TICK);

          // Assert: a message no AI ship heard moved nothing hashed.
          expect(world.playerComms).toEqual([]);
          if (world.aiQueue.length === 0) {
            expect(hashWorld(player, world)).toBe(before);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("stepWorld and the player comms queue", () => {
  it("should always leave the queue empty and emit each queued or sent message once, in posting order", () => {
    fc.assert(
      fc.property(
        arbitraryCommsWorld(),
        fc.array(fc.constantFrom("oolite-comms-surrender", "distress-call")),
        fc.array(fc.nat()),
        (spec, queued, speakers) => {
          // Arrange: messages left from before the step, then thinks that
          // each send one comms at priority 1 (never held back).
          const { world, player } = buildCommsWorld(spec);
          for (const key of queued) {
            world.playerComms.push({ from: 1, key, params: {} });
          }
          const ids = new Set(speakers.map((n) => pickSender(world, n)));
          const registry: AiRegistry = {
            priority: {
              think: (ctx: AiContext) => {
                if (!ids.has(ctx.self)) return;
                setCommsRole(ctx.ai, "trader");
                communicate(ctx, "oolite_agreeingToDumpCargo", {}, 1);
              },
              drainAfterThink: true,
            },
          };

          // Act
          const events = stepWorld(world, player, layout, 1 / 120, registry);
          // The positions after the step are the think-time ones: nothing
          // moves a ship after the thinks.
          const expectedSent = sendersHeardByPlayer(world, player, ids);

          // Assert
          expect(world.playerComms).toEqual([]);
          const comms = events.flatMap((e) =>
            e.kind === "commsMessage" ? [e] : [],
          );
          expect(comms.map((e) => e.key)).toEqual([
            ...queued,
            ...expectedSent.map(() => "oolite-comms-acceptPirateDemand"),
          ]);
          expect(comms.slice(queued.length).map((e) => e.from)).toEqual(
            expectedSent,
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// Helpers

interface Scene {
  readonly world: World;
  readonly player: FlightState;
  readonly sender: Entity;
  readonly aggressor: Entity;
  readonly listener: Entity;
}

/**
 * A trader sender, its aggressor and a listener (both with AIs), an inert
 * ship and a cargo pod, all within 2 km, and the player in flight 1 km away,
 * at `tick`.
 */
function distressScene(tick = TICK): Scene {
  const world = createWorld(1);
  const sender = ship(world, vec(0, 50_000, 0));
  setCommsRole(aiOf(sender), "trader");
  const aggressor = ship(world, vec(500, 50_000, 300));
  const listener = ship(world, vec(-400, 50_000, -900));
  ship(world, vec(900, 50_000, 1200), false);
  const pod = spawnEntity(
    world,
    {
      kind: "cargo",
      specKey: "test-pod",
      scanClass: "CLASS_CARGO",
      position: vec(100, 50_000, -200),
      orientation: identity(),
      radius: 5,
    },
    0,
  );
  if (!pod.ok) throw new Error(`spawn refused: ${pod.reason}`);
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.tick = tick;
  player.position = vec(0, 50_000, 1000);
  return { world, player, sender, aggressor, listener };
}

function ship(
  world: World,
  position: ReturnType<typeof vec>,
  withAi = true,
): Entity {
  const init: SpawnInit = {
    kind: "ship",
    specKey: "test-ship",
    scanClass: "CLASS_NEUTRAL",
    position,
    orientation: identity(),
    radius: 50,
    speed: 0,
    ...(withAi ? { ai: startedAi() } : {}),
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function startedAi() {
  const ai = createPriorityAi("trader", 0);
  // Started (the constructor's state written); the test module's think acts
  // for the sender only.
  writeConstructorState(ai, 7200);
  return ai;
}

function aiOf(entity: Entity) {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}

interface Delivery {
  readonly to: EntityId;
  readonly event: AiEvent;
}

/**
 * One world step with a test module under the priority key: the sender's
 * think makes the distress call at priority 2, naming its aggressor
 * (`oolite-priorityai.js:684`); every delivery is logged.
 */
function runTick(
  scene: Scene,
  facts?: NpcStepFacts,
): { events: SimEvent[]; delivered: Delivery[] } {
  const delivered: Delivery[] = [];
  const registry: AiRegistry = {
    priority: {
      think: (ctx: AiContext) => {
        if (ctx.self !== scene.sender.id) return;
        communicate(ctx, "oolite_makeDistressCall", scene.aggressor.id, 2);
      },
      onEvent: (ctx: AiContext, event: AiEvent) => {
        delivered.push({ to: ctx.self, event });
      },
      drainAfterThink: true,
    },
  };
  const events = stepWorld(
    scene.world,
    scene.player,
    layout,
    1 / 120,
    registry,
    facts,
  );
  return { events, delivered };
}

/** One entity of a generated comms world: what it is and where. */
interface CommsBodySpec {
  readonly kind: "listener" | "inert" | "pod";
  readonly at: readonly [number, number, number];
}

interface CommsWorldSpec {
  readonly bodies: readonly CommsBodySpec[];
  readonly player: readonly [number, number, number];
}

const coordinate = () => fc.integer({ min: -30_000, max: 30_000 });
const point = () => fc.tuple(coordinate(), coordinate(), coordinate());

/** Ships with and without AIs and cargo pods around the player, all within 30 km. */
function arbitraryCommsWorld(): fc.Arbitrary<CommsWorldSpec> {
  return fc.record({
    bodies: fc.array(
      fc.record({
        kind: fc.constantFrom<CommsBodySpec["kind"]>(
          "listener",
          "inert",
          "pod",
        ),
        at: point(),
      }),
    ),
    player: point(),
  });
}

/** A key: a compiled one, any string, or anything at all. */
function arbitraryKey(): fc.Arbitrary<unknown> {
  return fc.oneof(
    fc.constantFrom("oolite-comms-surrender", "thargoid_curses"),
    fc.string(),
    fc.anything(),
  );
}

/** Params: none, any record of strings, or anything at all. */
function arbitraryParams(): fc.Arbitrary<unknown> {
  return fc.oneof(
    fc.constant({}),
    fc.dictionary(fc.string(), fc.string()),
    fc.anything(),
  );
}

function buildCommsWorld(spec: CommsWorldSpec): {
  world: World;
  player: FlightState;
} {
  const world = createWorld(1);
  for (const body of spec.bodies) {
    const position = vec(body.at[0], 50_000 + body.at[1], body.at[2]);
    if (body.kind === "pod") {
      const pod = spawnEntity(
        world,
        {
          kind: "cargo",
          specKey: "test-pod",
          scanClass: "CLASS_CARGO",
          position,
          orientation: identity(),
          radius: 5,
        },
        0,
      );
      if (!pod.ok) throw new Error(`spawn refused: ${pod.reason}`);
    } else {
      ship(world, position, body.kind === "listener");
    }
  }
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.tick = TICK;
  player.position = vec(
    spec.player[0],
    50_000 + spec.player[1],
    spec.player[2],
  );
  return { world, player };
}

/**
 * A sender id: for a natural number, one of the live ids, the statics, the
 * player, 0 or an unused id; any other number as it is.
 */
function pickSender(world: World, pick: number): EntityId {
  const candidates = [
    ...world.store.live.map((e) => e.id),
    1,
    2,
    3,
    4,
    5,
    PLAYER_ID,
    0,
    999_999,
  ];
  if (!Number.isSafeInteger(pick) || pick < 0) return pick;
  return candidates[pick % candidates.length] ?? 0;
}

/**
 * The ships of `ids` with an AI strictly within the scanner range of the
 * player (`ShipEntity.m:12390`), in ascending id: the think order.
 */
function sendersHeardByPlayer(
  world: World,
  player: FlightState,
  ids: ReadonlySet<EntityId>,
): EntityId[] {
  const range2 = 25_600 * 25_600;
  return world.store.live
    .filter((e) => ids.has(e.id) && e.kind === "ship" && e.ai !== null)
    .filter((e) => {
      const dx = e.position.x - player.position.x;
      const dy = e.position.y - player.position.y;
      const dz = e.position.z - player.position.z;
      return dx * dx + dy * dy + dz * dz < range2;
    })
    .map((e) => e.id)
    .sort((a, b) => a - b);
}
