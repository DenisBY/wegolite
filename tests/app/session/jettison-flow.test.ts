// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * From the jettison keys to the hold and the HUD (Phase 24, D-03 to D-05, plan
 * 24-11): the real keyboard state, sim driver, sim, router and message queue on
 * the manual clock, with a player in free flight holding a few pods.
 */

import { readFileSync } from "node:fs";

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
import { CommoditySchema } from "../../../src/content/schemas/commodity.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { playerInFlight } from "../../helpers/scoop-scenario.js";

const COMMODITIES = CommoditySchema.array().parse(
  JSON.parse(readFileSync("src/content/generated/commodities.json", "utf8")),
);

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
    commodities: COMMODITIES,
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
  const input = createInputState();
  ctx.runtime.input = input as KeyboardInputSource;

  const messages = createMessageQueue();
  const none = (): void => undefined;
  const driver = createSimDriver(ctx, {
    pending: [],
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence: createLaunchSequence(() => 0),
    router: createEventRouter(ctx, {
      stationFlow: none,
      damageFlow: none,
      hudMessages: createHudMessages({ messages }, ctx),
      dockFeedback: none,
      hyperspaceFlow: none,
    }),
    messages,
    equipmentSet: () => new Set<string>(),
    targetSystem: () => undefined,
    autosave: none,
    onPreRollStart: none,
    markHookMutation: none,
  });
  return {
    /** Shift and the key down for two ticks, then up for two. */
    tap: (code: string): void => {
      input.keyDown(code, false, { shift: true });
      driver.advanceTicks(2);
      input.keyUp(code);
      driver.advanceTicks(2);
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
