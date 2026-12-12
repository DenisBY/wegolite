// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Inline self-delivery (Phase 23 D-21). An event a module that declares
 * `drainAfterThink` addresses to its own ship while it runs is delivered at the
 * post, to its own `onEvent`, on the caller's context: the same params and the
 * same `ctx.random` stream, never a nested `invoke`, exactly once and never
 * also queued. A self event posted while an inline delivery runs is queued
 * (`MAX_AI_INLINE_DEPTH` = 1). Modules without the flag keep queued delivery,
 * so no Phase 14 or 17 world moves.
 *
 * The modules are synthetic and registered in a test registry: "test-pilot"
 * declares the flag, "flight-script" does not. Expected values come from the
 * D-21 rules, never from a run of the code under test.
 */

import { describe, expect, it } from "vitest";

import type {
  AiComponent,
  AiContext,
  AiEvent,
  AiKey,
} from "../../../src/sim/ai/types.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import { DT } from "../../../src/sim/time.js";
import { MAX_AI_INLINE_DEPTH } from "../../../src/sim/world/limits.js";
import { retireShip } from "../../../src/sim/world/retire.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  createWorld,
  inlineActorIs,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

describe("inline self-delivery (D-21)", () => {
  it("should deliver a flagged think's self event at the post, before the think's next statement", () => {
    // Arrange
    const { player, world, ids } = shipsDue(["test-pilot"]);
    const [self] = ids as [number];
    const log: string[] = [];
    const registry = flagged({
      think: (ctx) => {
        log.push("think:before");
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
        log.push("think:after");
      },
      onEvent: (_ctx, event) => log.push(`handler:${event.name}`),
    });

    // Act
    step(player, world, registry);

    // Assert
    expect(self).toBeGreaterThan(100);
    expect(log).toEqual([
      "think:before",
      "handler:helpRequestReceived",
      "think:after",
    ]);
  });

  it("should run the inline handler on the caller's params and the caller's random stream", () => {
    // Arrange
    const { player, world, ids } = shipsDue(["test-pilot"]);
    const [self] = ids as [number];
    const entity = world.store.get(self);
    const streamBefore = entity?.rng.ai ?? 0;
    const draws: number[] = [];
    let readAfterCall: unknown;
    const registry = flagged({
      think: (ctx) => {
        draws.push(ctx.random());
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
        readAfterCall = ctx.ai.params["mark"];
        draws.push(ctx.random());
      },
      onEvent: (ctx) => {
        draws.push(ctx.random());
        ctx.ai.params["mark"] = 7;
      },
    });

    // Act
    step(player, world, registry);

    // Assert: one stream consumed by think, handler, think, in that order.
    const reference = createRngState(streamBefore);
    const expected = [
      rngNext(reference),
      rngNext(reference),
      rngNext(reference),
    ];
    expect(draws).toEqual(expected);
    expect(entity?.rng.ai).toBe(reference.s);
    expect(readAfterCall).toBe(7);
    expect(entity?.ai?.params["mark"]).toBe(7);
  });

  it("should never also queue the inline event, so the per-think drain does not deliver it again", () => {
    // Arrange
    const { player, world } = shipsDue(["test-pilot"]);
    let handled = 0;
    let queuedAfterPost = -1;
    const registry = flagged({
      think: (ctx) => {
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
        queuedAfterPost = world.aiQueue.length;
      },
      onEvent: () => {
        handled += 1;
      },
    });

    // Act
    step(player, world, registry);

    // Assert
    expect(queuedAfterPost).toBe(0);
    expect(handled).toBe(1);
    expect(world.aiDropped).toBe(0);
  });

  // Review finding F4 (IN-03): a ship that leaves the world inside its own
  // think (an exit through `retireShip`) is not a live actor any more; an
  // event it then posts to itself is queued, and the drain skips the gone
  // recipient, so no handler runs on it.
  it("should not deliver inline to an actor that left the world during its own think", () => {
    // Arrange
    const { player, world } = shipsDue(["test-pilot"]);
    const log: string[] = [];
    let queuedAfterPost = -1;
    const registry = flagged({
      think: (ctx) => {
        retireShip(world, ctx.self, "jumped");
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
        queuedAfterPost = world.aiQueue.length;
      },
      onEvent: (_ctx, event) => log.push(`handler:${event.name}`),
    });

    // Act
    step(player, world, registry);

    // Assert
    expect(queuedAfterPost).toBe(1);
    expect(log).toEqual([]);
  });

  it("should queue a self event posted by an inline handler (depth cap) and deliver it right after the think", () => {
    // Arrange
    const { player, world, ids } = shipsDue(["test-pilot", "flight-script"]);
    const [, other] = ids as [number, number];
    const log: string[] = [];
    const registry: AiRegistry = {
      ...flagged({
        think: (ctx) => {
          log.push(`${String(ctx.self)}:think:before`);
          postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
          log.push(`${String(ctx.self)}:think:after`);
        },
        onEvent: (ctx, event) => {
          log.push(`${String(ctx.self)}:handler:${event.name}`);
          if (event.name === "helpRequestReceived") {
            postAiEvent(world, { to: ctx.self, name: "shipTargetLost" });
          }
        },
      }),
      "flight-script": {
        think: (ctx) => {
          log.push(`${String(ctx.self)}:think`);
        },
      },
    };
    const self = ids[0] ?? 0;

    // Act
    step(player, world, registry);

    // Assert
    expect(MAX_AI_INLINE_DEPTH).toBe(1);
    expect(log).toEqual([
      `${String(self)}:think:before`,
      `${String(self)}:handler:helpRequestReceived`,
      `${String(self)}:think:after`,
      `${String(self)}:handler:shipTargetLost`,
      `${String(other)}:think`,
    ]);
    expect(world.aiQueue).toHaveLength(0);
  });

  it("should deliver the actor inline at its position in a fan-out, and queue the recipients before and after it in order", () => {
    // Arrange: the actor (the middle ship) fans out to all three ships.
    const { player, world, ids } = shipsDue([
      "flight-script",
      "test-pilot",
      "flight-script",
    ]);
    const [first, actor, last] = ids as [number, number, number];
    const log: string[] = [];
    const record = (ctx: AiContext, event: AiEvent): void => {
      const queued = world.aiQueue.map((e) => e.to).join(",");
      log.push(`${String(ctx.self)}:${event.name}[queued:${queued}]`);
    };
    const registry: AiRegistry = {
      ...flagged({
        think: (ctx) => {
          fanOut(world, [first, actor, last], "helpRequestReceived");
          log.push(`${String(ctx.self)}:think:end`);
        },
        onEvent: record,
      }),
      "flight-script": {
        think: (ctx) => {
          log.push(`${String(ctx.self)}:think`);
        },
        onEvent: record,
      },
    };

    // Act
    step(player, world, registry);

    // Assert
    expect(log).toEqual([
      `${String(first)}:think`,
      `${String(actor)}:helpRequestReceived[queued:${String(first)}]`,
      `${String(actor)}:think:end`,
      `${String(first)}:helpRequestReceived[queued:]`,
      `${String(last)}:helpRequestReceived[queued:]`,
      `${String(last)}:think`,
    ]);
  });

  it("should queue a self event of a module without the flag, as today", () => {
    // Arrange
    const { player, world, ids } = shipsDue(["flight-script", "flight-script"]);
    const [self, other] = ids as [number, number];
    const log: string[] = [];
    const registry: AiRegistry = {
      "flight-script": {
        think: (ctx) => {
          log.push(`${String(ctx.self)}:think`);
          if (ctx.self === self) {
            postAiEvent(world, { to: self, name: "helpRequestReceived" });
          }
        },
        onEvent: (ctx, event) =>
          log.push(`${String(ctx.self)}:handler:${event.name}`),
      },
    };

    // Act
    step(player, world, registry);

    // Assert
    expect(log).toEqual([
      `${String(self)}:think`,
      `${String(other)}:think`,
      `${String(self)}:handler:helpRequestReceived`,
    ]);
  });

  it("should count an inline delivery against the tick budget and queue a self event once the budget is spent", () => {
    // Arrange
    const { player, world } = shipsDue(["test-pilot"]);
    let handled = 0;
    const registry = flagged({
      think: (ctx) => {
        world.aiTickBudget = 1;
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
      },
      onEvent: () => {
        handled += 1;
      },
    });

    // Act
    step(player, world, registry);

    // Assert: the first is inline and spends the budget; the second is
    // queued, and the drain after the think drops and counts it.
    expect(handled).toBe(1);
    expect(world.aiTickBudget).toBe(0);
    expect(world.aiDropped).toBe(1);
    expect(world.aiQueue).toHaveLength(0);
  });

  it("should stop a handler that posts to itself forever at the depth cap, the pass cap and the budget, with an empty queue", () => {
    // Arrange
    const { player, world } = shipsDue(["test-pilot"]);
    let handled = 0;
    let posted = 0;
    const registry = flagged({
      think: (ctx) => {
        posted += 1;
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
      },
      onEvent: (ctx) => {
        handled += 1;
        posted += 1;
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
      },
    });

    // Act
    const events = step(player, world, registry);

    // Assert
    expect(events.filter((e) => e.kind === "aiFaulted")).toEqual([]);
    expect(world.aiQueue).toHaveLength(0);
    expect(handled).toBeGreaterThan(1);
    expect(handled + world.aiDropped).toBe(posted);
  });

  it("should fault the actor and remove the sink when an inline handler throws", () => {
    // Arrange
    const { player, world, ids } = shipsDue(["test-pilot"]);
    const [self] = ids as [number];
    const registry = flagged({
      think: (ctx) => {
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
      },
      onEvent: () => {
        throw new Error("handler defect");
      },
    });

    // Act
    const events = step(player, world, registry);

    // Assert
    expect(events).toContainEqual({
      kind: "aiFaulted",
      id: self,
      site: "think",
    });
    expect(world.store.get(self)?.ai).toBeNull();
    expect(inlineActorIs(world, self)).toBe(false);
    postAiEvent(world, { to: self, name: "helpRequestReceived" });
    expect(world.aiQueue).toHaveLength(1);
  });
});

describe("inlineActorIs", () => {
  it("should be true inside a flagged module's think, its inline handler and its queued handler, for that ship only", () => {
    // Arrange
    const { player, world, ids } = shipsDue(["test-pilot", "test-pilot"]);
    const [a, b] = ids as [number, number];
    const seen: string[] = [];
    const registry = flagged({
      think: (ctx) => {
        seen.push(
          `think:${String(inlineActorIs(world, ctx.self))}:${String(inlineActorIs(world, ctx.self === a ? b : a))}`,
        );
        if (ctx.self === a) {
          postAiEvent(world, { to: a, name: "helpRequestReceived" });
          postAiEvent(world, { to: b, name: "shipTargetLost" });
        }
      },
      onEvent: (ctx, event) => {
        seen.push(`${event.name}:${String(inlineActorIs(world, ctx.self))}`);
      },
    });

    // Act
    step(player, world, registry);

    // Assert
    expect(seen).toEqual([
      "think:true:false",
      "helpRequestReceived:true",
      "shipTargetLost:true",
      "think:true:false",
    ]);
    expect(inlineActorIs(world, a)).toBe(false);
    expect(inlineActorIs(world, b)).toBe(false);
  });

  it("should be false inside a module without the flag and between calls", () => {
    // Arrange
    const { player, world, ids } = shipsDue(["flight-script"]);
    const [self] = ids as [number];
    const seen: boolean[] = [];
    const registry: AiRegistry = {
      "flight-script": {
        think: (ctx) => {
          seen.push(inlineActorIs(world, ctx.self));
          postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
        },
        onEvent: (ctx) => seen.push(inlineActorIs(world, ctx.self)),
      },
    };

    // Act
    const before = inlineActorIs(world, self);
    step(player, world, registry);

    // Assert
    expect(before).toBe(false);
    expect(seen).toEqual([false, false]);
    expect(inlineActorIs(world, self)).toBe(false);
  });
});

// Helpers

/** A registry holding one synthetic flagged module under "test-pilot". */
function flagged(module: {
  readonly think: (ctx: AiContext) => void;
  readonly onEvent: (ctx: AiContext, event: AiEvent) => void;
}): AiRegistry {
  return { "test-pilot": { ...module, drainAfterThink: true } };
}

/** A world function that posts `name` to each id in order (a fan-out). */
function fanOut(
  world: World,
  recipients: readonly number[],
  name: AiEvent["name"],
): void {
  for (const to of recipients) postAiEvent(world, { to, name });
}

/** A launched player and a world with one ship per key, each due next tick. */
function shipsDue(keys: readonly AiKey[]): {
  player: FlightState;
  world: World;
  ids: number[];
} {
  const player = initFlightState(layout);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  const world = createWorld(41);
  const tick = player.tick + 1;
  const ids = keys.map((aiKey, i) => {
    const ai: AiComponent = {
      aiKey,
      params: {},
      wakeTick: 0,
      nextThinkTick: tick,
    };
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "test-ship",
        scanClass: "CLASS_NEUTRAL",
        position: vec(i * 1000, 0, 0),
        orientation: identity(),
        radius: 50,
        speed: 0,
        ai,
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    return result.entity.id;
  });
  return { player, world, ids };
}

/** One composed step: the flight step, then the world with `registry`. */
function step(
  player: FlightState,
  world: World,
  registry: AiRegistry,
): SimEvent[] {
  stepFlight(player, layout, config, ZERO_INTENT, [], DT);
  return stepWorld(world, player, layout, DT, registry);
}
