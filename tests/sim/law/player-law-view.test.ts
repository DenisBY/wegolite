// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * What a ship's script knows of the player's standing with the law inside a
 * real `stepSim` (LAW-01, K5): the legal status and the fines mark that the
 * player's combat state holds at that moment, in a think and in an event
 * handler.
 *
 * The world's AI registry is replaced by a recorder (the `threat.test.ts`
 * pattern), so the standing reaches the ships exactly as in a session.
 */

import { describe, expect, it, vi } from "vitest";

import type {
  AiContext,
  AiEvent,
  AiModule,
} from "../../../src/sim/ai/types.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { ControlIntent } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/step.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import {
  createWorld,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { realHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";

interface Script {
  think: (ctx: AiContext) => void;
  onEvent: (ctx: AiContext, event: AiEvent) => void;
}

/** What the ships of a test do; each test sets its own. */
const script = vi.hoisted((): Script => ({
  think: () => undefined,
  onEvent: () => undefined,
}));

vi.mock("../../../src/sim/ai/registry.js", () => {
  const module: AiModule = {
    think: (ctx) => {
      script.think(ctx);
    },
    onEvent: (ctx, event) => {
      script.onEvent(ctx, event);
    },
  };
  return {
    AI_REGISTRY: Object.freeze({
      "test-pilot": module,
      "flight-script": module,
      priority: module,
    }),
  };
});

const { layout, config } = laveFixture();

/** What a ship reads of the player's law, and in which call. */
interface LawSeen {
  readonly by: string;
  readonly legalStatus: number;
  readonly marked: boolean;
}

describe("the player's standing as a ship sees it in stepSim (K5)", () => {
  it("should show a think the status and the fines mark of the combat state", () => {
    // Arrange
    const world = createWorld(1);
    spawnShip(world);
    const seen = recordLaw();

    // Act
    step(world, offender(12));

    // Assert
    expect(seen).toEqual([{ by: "think", legalStatus: 12, marked: true }]);
  });

  it("should show a drained event handler the same", () => {
    // Arrange
    const world = createWorld(1);
    const listener = spawnShip(world, { thinks: false });
    postAiEvent(world, { to: listener.id, name: "shipTargetLost" });
    const seen = recordLaw();

    // Act
    step(world, offender(12));

    // Assert
    expect(seen).toEqual([
      { by: "shipTargetLost", legalStatus: 12, marked: true },
    ]);
  });

  it("should show it to a ship the player hits, in the drain after the shots", () => {
    // Arrange
    const world = createWorld(1);
    spawnShip(world, { thinks: false });
    const seen = recordLaw();

    // Act
    const events = step(world, offender(12), { ...ZERO_INTENT, fire: true });

    // Assert
    expect(events.some((event) => event.kind === "shipHit")).toBe(true);
    expect(seen).toEqual([
      { by: "shipAttacked", legalStatus: 12, marked: true },
    ]);
  });

  it("should show a ship what another ship wrote earlier in the same tick", () => {
    // Arrange
    const world = createWorld(1);
    const first = spawnShip(world);
    const second = spawnShip(world, { x: 5000 });
    first.nav.targetId = PLAYER_ID;
    const seen: LawSeen[] = [];
    script.onEvent = () => undefined;
    script.think = (ctx) => {
      if (ctx.self === second.id) {
        seen.push(lawSeen("second", ctx));
        return;
      }
      ctx.ctl.markOffender(ctx.self, PLAYER_ID, "seenByPolice");
      ctx.ctl.markTargetForFines(ctx.self);
    };
    const combat = createPlayerCombatState();

    // Act
    step(world, combat);

    // Assert
    expect(first.id).toBeLessThan(second.id);
    expect(seen).toEqual([{ by: "second", legalStatus: 7, marked: true }]);
    expect(combat.standing.legalStatus).toBe(7);
  });

  it("should show a clean player as status 0 without a mark", () => {
    // Arrange
    const world = createWorld(1);
    spawnShip(world);
    const seen = recordLaw();

    // Act
    step(world, createPlayerCombatState());

    // Assert
    expect(seen).toEqual([{ by: "think", legalStatus: 0, marked: false }]);
  });
});

// Helpers

function lawSeen(by: string, ctx: AiContext): LawSeen {
  return {
    by,
    legalStatus: ctx.view.playerStanding().legalStatus,
    marked: ctx.view.markedForFines(PLAYER_ID),
  };
}

/** Make every think and every event handler record what it reads. */
function recordLaw(): LawSeen[] {
  const seen: LawSeen[] = [];
  script.think = (ctx) => void seen.push(lawSeen("think", ctx));
  script.onEvent = (ctx, event) => void seen.push(lawSeen(event.name, ctx));
  return seen;
}

/** A player of `legalStatus` whom the police have marked for fines. */
function offender(legalStatus: number): PlayerCombatState {
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = legalStatus;
  combat.markedForFines = true;
  return combat;
}

/** A Viper 1,500 m ahead of the player's nose, with the test's script as AI. */
function spawnShip(
  world: World,
  options: { readonly thinks?: boolean; readonly x?: number } = {},
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "viper",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7 + (options.x ?? 0), 0, -1500),
      orientation: identity(),
      radius: 30,
      maxEnergy: 180,
      ai: {
        aiKey: "test-pilot",
        params: {},
        wakeTick: 0,
        nextThinkTick: options.thinks === false ? 1_000_000 : 0,
      },
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A player far from every body, nose toward -Z. */
function flyingFar(): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.position = vec(1e7, 0, 0);
  state.orientation = identity();
  return state;
}

/** One real `stepSim` with the player in flight. */
function step(
  world: World,
  combat: PlayerCombatState,
  intent: ControlIntent = ZERO_INTENT,
): SimEvent[] {
  return stepSim(
    flyingFar(),
    world,
    layout,
    config,
    intent,
    [],
    DT,
    { combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: realHullTable() } },
    combat,
  );
}
