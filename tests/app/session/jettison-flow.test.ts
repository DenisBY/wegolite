// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * From the jettison keys to the hold and the HUD (Phase 24, D-03 to D-05, plan
 * 24-11): the real keyboard state, sim driver, sim, router and message queue on
 * the manual clock, with a player in free flight holding a few pods.
 */

import { describe, expect, it } from "vitest";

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
import type { ActionId } from "../../../src/input/actions.js";
import { bindAction, createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import { stowCaptures } from "../../../src/sim/combat/scoop.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { playerInFlight } from "../../helpers/scoop-scenario.js";

describe("jettisoning with Shift+D", () => {
  it("should ask first and throw the next pod out on the second press", () => {
    const flight = flightWith("food", "computers");

    flight.tap("KeyD");
    expect(flight.hold()).toEqual(["food", "computers"]);
    expect(flight.hud()).toEqual(["Press Shift+D again to jettison Food."]);

    flight.tap("KeyD");
    expect(flight.hold()).toEqual(["computers"]);
    expect(flight.hud()).toEqual([
      "Press Shift+D again to jettison Food.",
      "Food ejected.",
    ]);
  });

  it("should name a pod that is gone by the end of its first tick", () => {
    // The station can dock or destroy it in the tick that threw it out, and the
    // app sees the event after the tick.
    const flight = flightWith();

    flight.dispatch({
      kind: "podEjected",
      pod: 999,
      owner: PLAYER_ID,
      commodity: "food",
    });

    expect(flight.hud()).toEqual(["Food ejected."]);
  });

  it("should ask again when a pod scooped between the presses is the next one", () => {
    const flight = flightWith("food");
    flight.tap("KeyD");
    flight.scoop("computers");

    flight.tap("KeyD");
    expect(flight.hold()).toEqual(["computers", "food"]);
    expect(flight.hud()).toContain(
      "Press Shift+D again to jettison Computers.",
    );

    flight.tap("KeyD");
    expect(flight.hold()).toEqual(["food"]);
  });

  it("should ask again when Shift+R chose another commodity between the presses", () => {
    const flight = flightWith("food", "computers");
    flight.tap("KeyD");
    flight.tap("KeyR");

    flight.tap("KeyD");
    expect(flight.hold()).toEqual(["computers", "food"]);
    expect(flight.hud()).toContain(
      "Press Shift+D again to jettison Computers.",
    );

    flight.tap("KeyD");
    expect(flight.hold()).toEqual(["food"]);
  });

  it("should throw out a pod about every half second while the key is held", () => {
    const flight = flightWith("food", "food", "food", "food");
    flight.tap("KeyD");

    // The first pod leaves at once, the others 61 and 122 ticks later.
    flight.holdFor("KeyD", 130);

    expect(flight.hold()).toEqual(["food"]);
  });

  it("should stay confirmed for 10 s after the last pod of a held key", () => {
    const flight = flightWith("food", "food", "food", "food");
    flight.tap("KeyD");
    flight.holdFor("KeyD", 130);

    flight.wait(1180);
    flight.tap("KeyD");

    expect(flight.hold()).toEqual([]);
  });

  it("should say that the hold is locked at torus speed and keep the pods", () => {
    const flight = flightWith("food");
    flight.flyAt(20);

    flight.tap("KeyD");
    flight.tap("KeyD");

    expect(flight.hold()).toEqual(["food"]);
    expect(flight.hud()).toEqual([
      "Cargo ejection system offline (speed too high).",
    ]);
  });

  it("should not throw out a pod unasked when the key is held while the ship slows down", () => {
    const flight = flightWith("food");
    flight.flyAt(4.001);

    flight.holdFor("KeyD", 600, 600);

    expect(flight.speedFactor()).toBeLessThan(4);
    expect(flight.hold()).toEqual(["food"]);
  });

  it.each([0, 20])(
    "should say nothing with an empty hold at %i times the top speed",
    (factor) => {
      const flight = flightWith();
      flight.flyAt(factor);

      flight.tap("KeyD");
      flight.tap("KeyD");

      expect(flight.hud()).toEqual([]);
    },
  );

  it("should follow a rebound key in the action and in the prompt", () => {
    const flight = flightWith("food");
    flight.rebind("jettison", "KeyK");

    flight.tap("KeyD");
    expect(flight.hud()).toEqual([]);

    flight.tap("KeyK");
    expect(flight.hud()).toEqual(["Press Shift+K again to jettison Food."]);
    flight.tap("KeyK");
    expect(flight.hold()).toEqual([]);
  });
});

describe("choosing the next pod with Shift+R", () => {
  it("should bring the next commodity to the front once per press and name it", () => {
    const flight = flightWith("food", "computers", "furs");

    flight.holdFor("KeyR", 30);

    expect(flight.hold()).toEqual(["computers", "furs", "food"]);
    expect(flight.hud()).toEqual(["Ready to eject Computers."]);
  });
});

// Helpers

/** A player in free flight far from everything, holding one pod of each key. */
function flightWith(...commodities: string[]) {
  const lave = laveFixture();
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const state = playerInFlight();
  const combat = createPlayerCombatState();
  combat.hold = commodities.map((commodity) => ({ commodity, amount: 1 }));
  const worldLifecycle = createWorldLifecycle({ traffic: false });
  worldLifecycle.begin(1);
  Object.assign(ctx.core, {
    state,
    combat,
    worldLifecycle,
    layout: lave.layout,
    config: lave.config,
    commodities: commoditiesFixture(),
    dockGeometry: laveDockGeometry(),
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
  const router = createEventRouter(ctx, {
    stationFlow: none,
    damageFlow: none,
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: none,
    hyperspaceFlow: none,
  });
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
    onLaunchWarning: none,
    markHookMutation: none,
  });
  return {
    /** Hand the app an event of the sim. */
    dispatch: (event: SimEvent): void => {
      router.dispatch(event);
    },
    /** Shift and the key down for two ticks, then up for two. */
    tap: (code: string): void => {
      input.keyDown(code, false, { shift: true });
      driver.advanceTicks(2);
      input.keyUp(code);
      driver.advanceTicks(2);
    },
    /** Shift and the key down for `ticks`, one frame per `perFrame`, then up. */
    holdFor: (code: string, ticks: number, perFrame = 2): void => {
      input.keyDown(code, false, { shift: true });
      for (let tick = 0; tick < ticks; tick += perFrame) {
        driver.advanceTicks(perFrame);
      }
      input.keyUp(code);
      driver.advanceTicks(2);
    },
    wait: (ticks: number): void => {
      driver.advanceTicks(ticks);
    },
    /** The scoop takes a pod of `commodity` into the hold. */
    scoop: (commodity: string): void => {
      stowCaptures(combat, [{ pod: 101, commodity, amount: 1 }], 20);
    },
    /** Fly at `factor` times the top speed, above 1 as after the torus drive. */
    flyAt: (factor: number): void => {
      state.speed = factor * lave.config.maxSpeed;
    },
    speedFactor: (): number => state.speed / lave.config.maxSpeed,
    rebind: (action: ActionId, code: string): void => {
      expect(bindAction(bindings, action, code)).toEqual({ ok: true });
      input.setBindings(bindings);
    },
    hold: (): string[] => combat.hold.map(({ commodity }) => commodity),
    /** The HUD's live message rows, oldest first. */
    hud: (): string[] =>
      messages
        .rows(state.flightTime, 10)
        .map(({ text }) => text)
        .filter((text) => text !== ""),
  };
}
