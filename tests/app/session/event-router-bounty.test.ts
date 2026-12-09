// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * From a kill to the credits and the HUD (LAW-04, LAW-08, plan 25-01, D1, D11):
 * the real keyboard state, sim driver, sim, router and message queue on the
 * manual clock. Oolite pays the bounty at the kill (`PlayerEntity.m:6042-6094`).
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createDamageFlow,
  createEventRouter,
  createHudMessages,
} from "../../../src/app/session/event-router.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import { parseTestFlags } from "../../../src/app/session/test-flags.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { parseComms } from "../../../src/content/comms.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import { setCredits } from "../../../src/sim/player/profile.js";
import { DT } from "../../../src/sim/time.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

const COMMS = parseComms(
  JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
);

describe("the bounty of a kill", () => {
  it("should pay a pirate's bounty at the kill, count it and show both lines for 6 s", () => {
    const flight = flightWith({ credits: 1000 });
    flight.spawnKrait(50);

    flight.fireUntilKill();

    expect(flight.credits()).toBe(1500);
    expect(flight.kills()).toBe(1);
    expect(flight.hud()).toEqual(["Bounty: 50.0 ₢", "Total: 150.0 ₢"]);
    flight.wait(5.9);
    expect(flight.hud()).toEqual(["Bounty: 50.0 ₢", "Total: 150.0 ₢"]);
    flight.wait(0.2);
    expect(flight.hud()).toEqual([]);
  });

  it("should pay and print nothing for a ship without a bounty, and still count it", () => {
    const flight = flightWith({ credits: 1000 });
    flight.spawnKrait(0);

    flight.fireUntilKill();

    expect(flight.credits()).toBe(1000);
    expect(flight.kills()).toBe(1);
    expect(flight.hud()).toEqual([]);
  });

  it("should pay a player who dies in the same tick nothing", () => {
    const flight = flightWith({ credits: 1000 });
    const krait = flight.spawnKrait(50);

    const events = flight.resolve([
      lethal(PLAYER_ID, krait),
      lethal(krait, PLAYER_ID),
    ]);

    expect(events).toContainEqual(
      expect.objectContaining({
        kind: "shipDestroyed",
        id: krait,
        killer: PLAYER_ID,
      }),
    );
    expect(flight.died()).toBe(true);
    expect(flight.credits()).toBe(1000);
    expect(flight.kills()).toBe(0);
    expect(flight.hud()).toEqual([]);
  });

  it("should group the thousands as the rest of the game does", () => {
    const flight = flightWith({ credits: 123_456 });

    flight.resolve([lethal(PLAYER_ID, flight.spawnKrait(200))]);

    expect(flight.hud()).toEqual(["Bounty: 200.0 ₢", "Total: 12 545.6 ₢"]);
  });

  it("should print nothing for a grant the profile refuses", () => {
    const credits = Number.MAX_SAFE_INTEGER - 1;
    const flight = flightWith({ credits, kills: 255 });

    flight.resolve([lethal(PLAYER_ID, flight.spawnKrait(50))]);

    expect(flight.credits()).toBe(credits);
    expect(flight.hud()).toEqual([]);
  });

  it("should pay without a line before the texts are loaded", () => {
    const flight = flightWith({ credits: 1000, texts: false });

    flight.resolve([lethal(PLAYER_ID, flight.spawnKrait(50))]);

    expect(flight.credits()).toBe(1500);
    expect(flight.hud()).toEqual([]);
  });
});

describe("the congratulation", () => {
  it.each([
    { before: 254, lines: [] },
    { before: 255, lines: ["Right On, Commander!"] },
    { before: 256, lines: [] },
    { before: 511, lines: ["Right On, Commander!"] },
  ])(
    "should show $lines for the kill after $before others",
    ({ before, lines }) => {
      const flight = flightWith({ kills: before });

      flight.resolve([lethal(PLAYER_ID, flight.spawnKrait(0))]);

      expect(flight.kills()).toBe(before + 1);
      expect(flight.hud()).toEqual(lines);
    },
  );

  it("should come after the bounty and leave first, after 4 s", () => {
    const flight = flightWith({ credits: 0, kills: 255 });

    flight.resolve([lethal(PLAYER_ID, flight.spawnKrait(50))]);

    expect(flight.hud()).toEqual([
      "Bounty: 50.0 ₢",
      "Total: 50.0 ₢",
      "Right On, Commander!",
    ]);
    flight.wait(3.9);
    expect(flight.hud()).toContain("Right On, Commander!");
    flight.wait(0.2);
    expect(flight.hud()).toEqual(["Bounty: 50.0 ₢", "Total: 50.0 ₢"]);
  });
});

// Helpers

/** A damage record that kills whatever it hits. */
function lethal(source: number, target: number): HitRecord {
  return {
    kind: "laser",
    source,
    target,
    amount: 10_000,
    sourcePosition: FAR,
  };
}

/** The ships in `world`, debris left out. */
function shipsIn(world: World): number {
  return world.store.live.filter(({ kind }) => kind === "ship").length;
}

/** A player in free flight far from everything, with the given standing. */
function flightWith({
  credits = 1000,
  kills = 0,
  texts = true,
}: {
  credits?: number;
  kills?: number;
  texts?: boolean;
}) {
  const lave = laveFixture();
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const state = playerInFlight();
  const combat = createPlayerCombatState();
  combat.standing.kills = kills;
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
    dockGeometry: laveDockGeometry(),
    profile: setCredits(ctx.core.profile, credits),
    comms: texts ? COMMS : undefined,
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
  const router = createEventRouter(ctx, {
    stationFlow: none,
    damageFlow: createDamageFlow(ctx, {
      commitProfile: (next) => {
        if (next === ctx.core.profile) return false;
        ctx.core.profile = next;
        return true;
      },
      messages,
    }),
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
    /** A drifting Krait with one point of energy, 500 m ahead. */
    spawnKrait: (bounty: number): number => {
      const result = spawnEntity(
        world,
        {
          kind: "ship",
          specKey: "krait",
          scanClass: "CLASS_NEUTRAL",
          position: add(FAR, vec(0, 0, -500)),
          orientation: identity(),
          radius: 40,
          maxEnergy: 1,
          bounty,
        },
        state.tick,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      return result.entity.id;
    },
    /** Hold the fire key until the ship ahead is gone, then let go. */
    fireUntilKill: (): void => {
      input.keyDown("KeyA", false);
      for (let tick = 0; tick < 120 && shipsIn(world) > 0; tick += 1) {
        driver.advanceTicks(1);
      }
      input.keyUp("KeyA");
      expect(shipsIn(world)).toBe(0);
    },
    /** One tick's damage, resolved by the sim and handed to the app. */
    resolve: (records: readonly HitRecord[]): SimEvent[] => {
      const events = resolveShots(
        world,
        true,
        state,
        combat,
        [],
        undefined,
        DT,
        lave.layout,
        undefined,
        undefined,
        records,
      );
      for (const event of events) router.dispatch(event);
      return events;
    },
    wait: (seconds: number): void => {
      driver.advanceTicks(Math.round(seconds / DT));
    },
    credits: (): number => ctx.core.profile.credits,
    kills: (): number => combat.standing.kills,
    died: (): boolean => ctx.runtime.gameOver,
    /** The HUD's live message rows, oldest first. */
    hud: (): string[] =>
      messages
        .rows(state.flightTime, 10)
        .map(({ text }) => text)
        .filter((text) => text !== ""),
  };
}
