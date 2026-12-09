// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * From a change of the player's legal status to the HUD line that names it
 * (LAW-01, D-03, plan 25-05): the real sim driver, sim, router and message
 * queue on the manual clock.
 *
 * The world's AI registry is replaced by the test's script (the
 * `player-law-view.test.ts` pattern), so a patrol marks the player through the
 * ship control at a tick of the test's choice.
 */

import { describe, expect, it, vi } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
} from "../../../src/app/session/event-router.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import { parseTestFlags } from "../../../src/app/session/test-flags.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import type { AiContext, AiModule } from "../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import type { FlightMode } from "../../../src/sim/flight/state.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import type { ScriptOffence } from "../../../src/sim/world/control.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { spawnEntity } from "../../../src/sim/world/world.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { labelsFixture } from "../../helpers/labels.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

type Think = (ctx: AiContext) => void;

/** What the patrol does when it thinks; each test sets its own. */
const patrol = vi.hoisted((): { think: Think } => ({
  think: () => undefined,
}));

vi.mock("../../../src/sim/ai/registry.js", () => {
  const module: AiModule = {
    think: (ctx) => {
      patrol.think(ctx);
    },
    onEvent: () => undefined,
  };
  return {
    AI_REGISTRY: Object.freeze({
      "test-pilot": module,
      "flight-script": module,
      priority: module,
    }),
  };
});

describe("the status line in flight (D-03)", () => {
  it("should name the new word once for 4 s when a patrol marks the player", () => {
    const flight = inFlight();

    flight.mark("seenByPolice");

    expect(flight.legalStatus()).toBe(7);
    expect(flight.changes()).toEqual([{ from: "clean", to: "offender" }]);
    expect(flight.hud()).toEqual(["Legal status: Offender"]);
    flight.wait(3.9);
    expect(flight.hud()).toEqual(["Legal status: Offender"]);
    flight.wait(0.2);
    expect(flight.hud()).toEqual([]);
  });

  it("should say nothing when only the number changes", () => {
    const flight = inFlight();
    flight.mark("seenByPolice");
    flight.wait(7);

    flight.mark("attackedPolice");

    expect(flight.legalStatus()).toBe(15);
    expect(flight.changes()).toHaveLength(1);
    expect(flight.hud()).toEqual([]);
  });

  it("should name the fugitive after the kill of a police ship", () => {
    const flight = inFlight();
    flight.mark("attackedPolice");
    flight.wait(7);

    flight.shootPolice();

    expect(flight.legalStatus()).toBe(79);
    expect(flight.changes().at(-1)).toEqual({
      from: "offender",
      to: "fugitive",
    });
    expect(flight.hud()).toEqual(["Legal status: Fugitive"]);
  });

  it("should report two marks of one tick as one change, after the tick's other events", () => {
    const flight = inFlight();

    const events = flight.shootPolice("seenByPolice");

    expect(flight.legalStatus()).toBe(71);
    expect(flight.changes()).toEqual([{ from: "clean", to: "fugitive" }]);
    expect(events.map(({ kind }) => kind)).toContain("shipDestroyed");
    expect(events.at(-1)?.kind).toBe("legalStatusChanged");
    expect(flight.hud()).toEqual(["Legal status: Fugitive"]);
  });

  it("should name a word the player falls back to", () => {
    const flight = inFlight({ legalStatus: 52 });

    flight.patrolDoes((ctx) => {
      ctx.ctl.reduceOffence(ctx.self, PLAYER_ID);
    });

    expect(flight.legalStatus()).toBe(42);
    expect(flight.hud()).toEqual(["Legal status: Offender"]);
  });

  it.each(["docked", "launching", "dead"] as const)(
    "should show nothing while %s",
    (mode) => {
      const flight = inFlight();
      flight.setMode(mode);
      flight.setLegalStatus(7);

      flight.dispatch({
        kind: "legalStatusChanged",
        from: "clean",
        to: "offender",
      });

      expect(flight.hud()).toEqual([]);
    },
  );
});

// Helpers

/** A player in free flight far from everything, with a patrol 20 km above. */
function inFlight({ legalStatus = 0 }: { legalStatus?: number } = {}) {
  const lave = laveFixture();
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const state = playerInFlight();
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = legalStatus;
  const worldLifecycle = createWorldLifecycle({ traffic: false });
  worldLifecycle.begin(1);
  const world = worldLifecycle.world;
  if (world === undefined) throw new Error("no world");
  Object.assign(ctx.core, {
    state,
    combat,
    worldLifecycle,
    layout: lave.layout,
    config: lave.config,
    commodities: commoditiesFixture(),
    labels: labelsFixture(),
    dockGeometry: laveDockGeometry(),
    hulls: fullHullTable(),
    npcTraffic: {
      catalogue: [],
      records: [],
      populationRecords: [],
      masses: [],
      flight: [],
      weapons: realNpcWeapons(),
      laserColors: new Map(),
      debris: debrisFixture(),
    },
  } satisfies Partial<typeof ctx.core>);
  ctx.runtime.testFlags = parseTestFlags("?test=1&clock=manual");
  ctx.runtime.loop = createGameLoop();
  const bindings = createBindingMap();
  ctx.runtime.bindings = bindings;
  const input = createInputState(bindings);
  ctx.runtime.input = input as KeyboardInputSource;

  const messages = createMessageQueue();
  const none = (): void => undefined;
  const real = createEventRouter(ctx, {
    stationFlow: none,
    damageFlow: none,
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  const seen: SimEvent[] = [];
  const router = {
    dispatch: (event: SimEvent): void => {
      seen.push(event);
      real.dispatch(event);
    },
  };
  const driver = createSimDriver(ctx, {
    pending: [],
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence: createLaunchSequence(() => 0),
    router,
    messages,
    equipmentSet: () => new Set<string>(),
    targetSystem: () => undefined,
    autosave: none,
    onPreRollStart: none,
    markHookMutation: none,
  });

  /** A police Viper with one point of energy at `offset` from the player. */
  const spawnViper = (offset: Vec3, init: Partial<SpawnInit> = {}): void => {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "viper",
        scanClass: "CLASS_POLICE",
        position: add(FAR, offset),
        orientation: identity(),
        radius: 30,
        maxEnergy: 1,
        ...init,
      },
      state.tick,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  };
  patrol.think = none;
  spawnViper(vec(0, 20_000, 0), {
    ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
  });

  /** The message rows as a frame draws them now, oldest first. */
  const hud = (): string[] =>
    messages
      .rows(state.flightTime, 10)
      .map(({ text }) => text)
      .filter((text) => text !== "");

  /**
   * One tick in which the patrol thinks `think`, and its frame; returns the
   * tick's events. A message's time starts with the first frame that draws it.
   */
  const patrolDoes = (think: Think): SimEvent[] => {
    const before = seen.length;
    patrol.think = think;
    driver.advanceTicks(1);
    hud();
    patrol.think = none;
    return seen.slice(before);
  };
  const marksFor =
    (offence: ScriptOffence): Think =>
    (ai) => {
      ai.ctl.markOffender(ai.self, PLAYER_ID, offence);
    };
  return {
    patrolDoes,
    mark: (offence: ScriptOffence): void => {
      patrolDoes(marksFor(offence));
    },
    /**
     * One tick in which the player's first shot destroys a police Viper ahead,
     * and in which the patrol marks the player for `offence` too, when given.
     */
    shootPolice: (offence?: ScriptOffence): SimEvent[] => {
      spawnViper(vec(0, 0, -500));
      input.keyDown("KeyA", false);
      const events = patrolDoes(
        offence === undefined ? none : marksFor(offence),
      );
      input.keyUp("KeyA");
      return events;
    },
    wait: (seconds: number): void => {
      driver.advanceTicks(Math.round(seconds / DT));
    },
    dispatch: router.dispatch,
    setMode: (mode: FlightMode): void => {
      state.mode = mode;
    },
    setLegalStatus: (status: number): void => {
      combat.standing.legalStatus = status;
    },
    legalStatus: (): number => combat.standing.legalStatus,
    /** Every `legalStatusChanged` so far. */
    changes: () =>
      seen.flatMap((event) =>
        event.kind === "legalStatusChanged"
          ? [{ from: event.from, to: event.to }]
          : [],
      ),
    hud,
  };
}
