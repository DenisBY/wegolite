// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * No priority ship idles silently (AI-13, pitfall C10; plan 23-25).
 *
 * A behaviour id with no entry in `BEHAVIOUR_ROUTES` steers with Oolite's
 * idle fallback (Phase 14's recorded fallback; ordinary play keeps it). When
 * a module that declares `drainAfterThink` (the priority family) moves its
 * ship into such an id, the world step reports it once as
 * `aiFaulted { site: "idleFallback" }`, at the write (round-2 R2-M11): `invoke`
 * compares the ship's behaviour id before and after each think or event
 * delivery, and only a move from a routed id to an unrouted one counts.
 * Staying, or moving between unrouted ids, reports nothing; leaving to a
 * routed id and coming back is a new entry. Modules without the flag (test
 * pilots, flight scripts) report nothing, so their worlds do not move.
 *
 * The modules are synthetic, in a test registry. TRACK_TARGET and
 * FLY_THRU_NAVPOINTS have no route (`src/sim/npc/dispatch.ts`); STOP_STILL and
 * FLEE_TARGET have one. Expected events come from those rules, never from a
 * run of the code under test.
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
import { BEHAVIOUR_ROUTES } from "../../../src/sim/npc/dispatch.js";
import { DT } from "../../../src/sim/time.js";
import type { BehaviourId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  createWorld,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

/** Two ids the steering does not route, and two it does. */
const UNROUTED: BehaviourId = "TRACK_TARGET";
const OTHER_UNROUTED: BehaviourId = "FLY_THRU_NAVPOINTS";
const ROUTED: BehaviourId = "STOP_STILL";
const ROUTED_FLEE: BehaviourId = "FLEE_TARGET";

describe("the ids these cases rely on", () => {
  it("leaves TRACK_TARGET and FLY_THRU_NAVPOINTS unrouted and routes STOP_STILL, FLEE_TARGET and IDLE", () => {
    expect(BEHAVIOUR_ROUTES.has(UNROUTED)).toBe(false);
    expect(BEHAVIOUR_ROUTES.has(OTHER_UNROUTED)).toBe(false);
    expect(BEHAVIOUR_ROUTES.has(ROUTED)).toBe(true);
    expect(BEHAVIOUR_ROUTES.has(ROUTED_FLEE)).toBe(true);
    expect(BEHAVIOUR_ROUTES.has("IDLE")).toBe(true);
  });
});

describe("a flagged module entering the idle fallback (AI-13)", () => {
  it("should report one idleFallback at the think that moves the ship from a routed id to an unrouted one, and keep the ship on it", () => {
    // Arrange
    const { player, world, self } = shipDue();
    const registry = flagged({ think: performs([UNROUTED]) });

    // Act
    const events = step(player, world, registry);

    // Assert
    expect(world.store.get(self)?.nav.behaviour).toBe(UNROUTED);
    expect(world.store.get(self)?.ai).not.toBeNull();
    expect(faults(events)).toEqual([
      { kind: "aiFaulted", id: self, site: "idleFallback" },
    ]);
  });

  it("should report nothing more while later thinks keep the ship in the same unrouted id", () => {
    // Arrange
    const { player, world, self } = shipDue();
    const registry = flagged({
      think: performs([UNROUTED, UNROUTED, UNROUTED, UNROUTED]),
    });

    // Act
    const perStep = steps(player, world, registry, 4);

    // Assert
    expect(perStep.map(faults)).toEqual([
      [{ kind: "aiFaulted", id: self, site: "idleFallback" }],
      [],
      [],
      [],
    ]);
  });

  it("should report nothing for a move from one unrouted id to another", () => {
    // Arrange
    const { player, world, self } = shipDue();
    const registry = flagged({ think: performs([UNROUTED, OTHER_UNROUTED]) });

    // Act
    const perStep = steps(player, world, registry, 2);

    // Assert
    expect(world.store.get(self)?.nav.behaviour).toBe(OTHER_UNROUTED);
    expect(perStep.map(faults)).toEqual([
      [{ kind: "aiFaulted", id: self, site: "idleFallback" }],
      [],
    ]);
  });

  it("should report a second entry after the ship left to a routed id and came back", () => {
    // Arrange
    const { player, world, self } = shipDue();
    const registry = flagged({
      think: performs([UNROUTED, ROUTED, UNROUTED]),
    });

    // Act
    const perStep = steps(player, world, registry, 3);

    // Assert
    expect(perStep.map(faults)).toEqual([
      [{ kind: "aiFaulted", id: self, site: "idleFallback" }],
      [],
      [{ kind: "aiFaulted", id: self, site: "idleFallback" }],
    ]);
  });

  it("should count a queued event handler that moves the ship into an unrouted id", () => {
    // Arrange
    const { player, world, self } = shipDue();
    const registry = flagged({
      think: () => undefined,
      onEvent: (ctx) => {
        ctx.ctl.perform(ctx.self, UNROUTED);
      },
    });
    // Posted by a world function outside any module: queued, then delivered
    // by the step's first drain through its own `invoke`.
    postAiEvent(world, { to: self, name: "helpRequestReceived" });

    // Act
    const events = step(player, world, registry);

    // Assert
    expect(world.aiQueue).toEqual([]);
    expect(world.store.get(self)?.nav.behaviour).toBe(UNROUTED);
    expect(faults(events)).toEqual([
      { kind: "aiFaulted", id: self, site: "idleFallback" },
    ]);
  });

  it("should count an inline handler's move once, inside the think that posted the event", () => {
    // Arrange
    const { player, world, self } = shipDue();
    const log: string[] = [];
    const registry = flagged({
      think: (ctx) => {
        postAiEvent(world, { to: ctx.self, name: "helpRequestReceived" });
        log.push("think:after");
      },
      onEvent: (ctx) => {
        log.push("handler");
        ctx.ctl.perform(ctx.self, UNROUTED);
      },
    });

    // Act
    const events = step(player, world, registry);

    // Assert: the handler ran inline (D-21), and one entry is one report.
    expect(log).toEqual(["handler", "think:after"]);
    expect(faults(events)).toEqual([
      { kind: "aiFaulted", id: self, site: "idleFallback" },
    ]);
  });

  it("should treat the steering's own move to IDLE (a lost target) as leaving, so the next unrouted write is a new entry", () => {
    // Arrange: think 1 enters the fallback; think 2 flees with no target, and
    // the next update's flee loses the target and goes IDLE
    // (`noteLostTargetAndGoIdle`); think 3 enters the fallback again.
    const { player, world, self } = shipDue();
    const seenAtThink: BehaviourId[] = [];
    const plan: BehaviourId[] = [UNROUTED, ROUTED_FLEE, UNROUTED];
    let thinks = 0;
    const registry = flagged({
      think: (ctx) => {
        const before = world.store.get(ctx.self)?.nav.behaviour;
        if (before !== undefined) seenAtThink.push(before);
        const id = plan[thinks];
        thinks += 1;
        if (id !== undefined) ctx.ctl.perform(ctx.self, id);
      },
    });

    // Act
    const perStep = steps(player, world, registry, 3);

    // Assert
    expect(seenAtThink[2]).toBe("IDLE");
    expect(perStep.map(faults)).toEqual([
      [{ kind: "aiFaulted", id: self, site: "idleFallback" }],
      [],
      [{ kind: "aiFaulted", id: self, site: "idleFallback" }],
    ]);
  });

  it("should report only the think fault when the think that wrote the unrouted id throws", () => {
    // Arrange
    const { player, world, self } = shipDue();
    const registry = flagged({
      think: (ctx) => {
        ctx.ctl.perform(ctx.self, UNROUTED);
        throw new Error("synthetic fault");
      },
    });

    // Act
    const events = step(player, world, registry);

    // Assert
    expect(world.store.get(self)?.ai).toBeNull();
    expect(faults(events)).toEqual([
      { kind: "aiFaulted", id: self, site: "think" },
    ]);
  });
});

describe("modules without the flag keep the silent fallback", () => {
  it.each(["test-pilot", "flight-script"] as const)(
    "should report nothing when a %s module moves its ship into an unrouted id",
    (key) => {
      // Arrange
      const { player, world, self } = shipDue(key);
      const registry: AiRegistry = {
        [key]: { think: performs([UNROUTED, ROUTED, UNROUTED]) },
      };

      // Act
      const perStep = steps(player, world, registry, 3);

      // Assert
      expect(world.store.get(self)?.nav.behaviour).toBe(UNROUTED);
      expect(perStep.map(faults)).toEqual([[], [], []]);
    },
  );
});

/** The `aiFaulted` events of one step, in emission order. */
function faults(events: readonly SimEvent[]): SimEvent[] {
  return events.filter((event) => event.kind === "aiFaulted");
}

/** A think that performs `plan[n]` at its n-th call, then nothing. */
function performs(plan: readonly BehaviourId[]): (ctx: AiContext) => void {
  let calls = 0;
  return (ctx) => {
    const id = plan[calls];
    calls += 1;
    if (id !== undefined) ctx.ctl.perform(ctx.self, id);
  };
}

/** A test registry whose "test-pilot" module declares `drainAfterThink`. */
function flagged(module: {
  readonly think: (ctx: AiContext) => void;
  readonly onEvent?: (ctx: AiContext, event: AiEvent) => void;
}): AiRegistry {
  return {
    "test-pilot": {
      think: module.think,
      onEvent: module.onEvent ?? (() => undefined),
      drainAfterThink: true,
    },
  };
}

/** A launched player and a world with one ship that thinks every tick. */
function shipDue(aiKey: AiKey = "test-pilot"): {
  player: FlightState;
  world: World;
  self: number;
} {
  const player = initFlightState(layout);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  const world = createWorld(41);
  const ai: AiComponent = {
    aiKey,
    params: {},
    wakeTick: 0,
    nextThinkTick: player.tick + 1,
  };
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "test-ship",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1000, 0, 0),
      orientation: identity(),
      radius: 50,
      speed: 0,
      ai,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return { player, world, self: result.entity.id };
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

/** `count` composed steps, the events of each. */
function steps(
  player: FlightState,
  world: World,
  registry: AiRegistry,
  count: number,
): SimEvent[][] {
  return Array.from({ length: count }, () => step(player, world, registry));
}
