// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * From the eject key to the pod (Phase 31, DEATH-02, DEATH-09, D-09, D-10):
 * the keyboard's input state on an injected clock, the real sim driver, sim,
 * router, station flow and HUD messages on the manual clock. The session starts
 * in free flight far from everything through the flight-start seam, as a
 * `?test=1&flight=` Continue does, and its `commitProfile` writes the live
 * profile, as the station controller's does.
 */

import { describe, expect, it } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import { applyFlightStart } from "../../../src/app/session/flight-start.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import { parseTestFlags } from "../../../src/app/session/test-flags.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import {
  MESSAGE_DURATION_SECONDS,
  createMessageQueue,
} from "../../../src/render/hud/messages.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { applyEquipmentDamaged } from "../../../src/sim/player/damage.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import { DT } from "../../../src/sim/time.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import { FAR } from "../../helpers/scoop-scenario.js";

describe("a double Escape in flight (DEATH-02, D-10)", () => {
  it("should put a session with a working pod in the pod one step later, and take the pod out of the profile", () => {
    // Arrange
    const flight = inFlight([
      "EQ_CARGO_BAY",
      "EQ_ESCAPE_POD",
      "EQ_FUEL_SCOOPS",
      "EQ_HEAT_SHIELD",
    ]);

    // Act
    flight.doubleEscape(100);
    flight.step();

    // Assert
    expect(flight.mode()).toBe("escapePod");
    expect(flight.equipment()).toEqual([
      "EQ_CARGO_BAY",
      "EQ_FUEL_SCOOPS",
      "EQ_HEAT_SHIELD",
    ]);
  });
});

describe("a double Escape without a working pod (D-09)", () => {
  it("should show No escape pod fitted. once for 4 s and leave the ship in flight", () => {
    // Arrange
    const flight = inFlight(["EQ_CARGO_BAY"]);

    // Act
    flight.doubleEscape(100);
    flight.step();
    const shown = flight.hud();
    flight.wait(MESSAGE_DURATION_SECONDS - 0.1);
    const late = flight.hud();
    flight.wait(0.2);

    // Assert
    expect(flight.mode()).toBe("inFlight");
    expect(shown).toEqual(["No escape pod fitted."]);
    expect(late).toEqual(["No escape pod fitted."]);
    expect(flight.hud()).toEqual([]);
  });

  it("should show the line again for a second double Escape after the first line has gone", () => {
    // Arrange: the first line has gone after 4 s, 1 s before the queue's 6 s
    // repeat window would let the same text through on its own
    const flight = inFlight(["EQ_CARGO_BAY"]);
    flight.doubleEscape(100);
    flight.step();
    const first = flight.hud();
    flight.wait(MESSAGE_DURATION_SECONDS + 1);
    const between = flight.hud();

    // Act
    flight.doubleEscape(100);
    flight.step();

    // Assert
    expect(first).toEqual(["No escape pod fitted."]);
    expect(between).toEqual([]);
    expect(flight.hud()).toEqual(["No escape pod fitted."]);
  });

  it("should show Escape pod damaged. once with a damaged pod, which stays in the profile", () => {
    // Arrange
    const flight = inFlight(["EQ_ESCAPE_POD"], ["EQ_ESCAPE_POD"]);

    // Act
    flight.doubleEscape(100);
    flight.step();

    // Assert
    expect(flight.mode()).toBe("inFlight");
    expect(flight.hud()).toEqual(["Escape pod damaged."]);
    expect(flight.damaged()).toEqual(["EQ_ESCAPE_POD"]);
  });

  it("should print nothing for a single Escape", () => {
    // Arrange
    const flight = inFlight([]);

    // Act
    flight.singleEscape();
    flight.step();

    // Assert
    expect(flight.events().map(({ kind }) => kind)).not.toContain(
      "ejectRefused",
    );
    expect(flight.hud()).toEqual([]);
  });
});

// Helpers

const lave = laveFixture();
const COMMODITIES = commoditiesFixture();
const MARKET = generateMarket(
  lave.system,
  COMMODITIES,
  marketSeedForSystem(lave.system.id),
);

/**
 * A session in free flight at `FAR`, at rest, with `equipment` fitted and
 * `damaged` among it damaged.
 */
function inFlight(
  equipment: readonly string[],
  damaged: readonly string[] = [],
) {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "valid",
    saveSkipReason: "",
  });
  const lifecycle = createWorldLifecycle({ traffic: false });
  const state = initFlightState(lave.layout);
  let profile: PlayerProfile = { ...newProfile(), equipment: [...equipment] };
  for (const key of damaged) profile = applyEquipmentDamaged(profile, key);
  Object.assign(ctx.core, {
    state,
    combat: createPlayerCombatState(),
    worldLifecycle: lifecycle,
    layout: lave.layout,
    config: lave.config,
    stationDef: lave.stationDef,
    stationKey: "coriolis-station",
    commodities: COMMODITIES,
    commodityUnits: commodityUnits(COMMODITIES),
    market: MARKET,
    marketSeed: MARKET.seed,
    dockGeometry: laveDockGeometry(),
    profile,
  } satisfies Partial<typeof ctx.core>);
  ctx.runtime.testFlags = parseTestFlags("?test=1&clock=manual");
  ctx.runtime.loop = createGameLoop();
  let clockMs = 5_000;
  const bindings = createBindingMap();
  ctx.runtime.bindings = bindings;
  const input = createInputState(bindings, { now: () => clockMs });
  ctx.runtime.input = input as KeyboardInputSource;
  applyFlightStart(state, lifecycle, MARKET.seed, {
    position: [FAR.x, FAR.y, FAR.z],
    orientation: [1, 0, 0, 0],
    speed: 0,
  });
  input.setContext("flight");

  const none = (): void => undefined;
  const messages = createMessageQueue();
  const launchSequence = createLaunchSequence(() => 0);
  const real = createEventRouter(ctx, {
    stationFlow: createStationFlow(ctx, {
      launchSequence,
      docked: { show: none, hide: none },
      hudCanvas: { hidden: false },
      messages,
      syncStationNav: none,
      syncEconomyProbe: none,
      commitProfile: (next) => {
        ctx.core.profile = next;
        return true;
      },
      persistSettings: none,
      ensureSelection: none,
      renderStation: none,
      autosave: none,
      closeChart: none,
      closeFlightStatus: none,
    }),
    damageFlow: none,
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  const seen: SimEvent[] = [];
  const pending: Command[] = [];
  const driver = createSimDriver(ctx, {
    pending,
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence,
    router: {
      dispatch: (event: SimEvent): void => {
        seen.push(event);
        real.dispatch(event);
      },
    },
    messages,
    equipmentSet: () => new Set(ctx.core.profile.equipment),
    targetSystem: () => undefined,
    autosave: none,
    onPreRollStart: none,
    onLaunchWarning: none,
    markHookMutation: none,
  });

  const live = (): FlightState => {
    if (ctx.core.state === undefined) throw new Error("no flight state");
    return ctx.core.state;
  };
  /** Press Escape, wait `gapMs` of wall-clock time, press it again. */
  const doubleEscape = (gapMs: number): void => {
    input.keyDown("Escape", false);
    input.keyUp("Escape");
    clockMs += gapMs;
    input.keyDown("Escape", false);
    input.keyUp("Escape");
  };
  return {
    doubleEscape,
    singleEscape: (): void => {
      input.keyDown("Escape", false);
      input.keyUp("Escape");
    },
    /** `seconds` of game time, at least a tick, and then one frame. */
    wait: (seconds: number): void => {
      driver.advanceTicks(Math.max(1, Math.round(seconds / DT)));
    },
    /** One fixed step, with the commands the keys queued. */
    step: (): void => {
      driver.advanceTicks(1);
    },
    mode: () => live().mode,
    equipment: () => ctx.core.profile.equipment,
    damaged: () => ctx.core.profile.damagedEquipment,
    /** Every event so far, in order. */
    events: (): readonly SimEvent[] => seen,
    /** The message rows as a frame draws them now, oldest first. */
    hud: (): string[] =>
      messages
        .rows(live().flightTime, 10)
        .map(({ text }) => text)
        .filter((text) => text !== ""),
  };
}
