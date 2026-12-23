// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * From the eject to the rescue at the session (Phase 31, DEATH-02, D-07, D-08,
 * D-11, D-12): the keyboard's input state on an injected clock, the real sim
 * driver, sim, router, station flow, HUD messages and save controller on the
 * manual clock. Every session starts with a Load of a docked save and launches
 * from the station, so the pre-launch autosave is the last write before the
 * ride, as in play. The harness is the one of `legal-status-line.test.ts` with
 * a `commitProfile` that writes the live profile (the station controller's),
 * an `equipmentSet` derived from that profile, an equipment allow-list that
 * holds the fixture's keys and a slot whose bytes are kept, so the committed
 * blob can be read back with `parseSave`.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { leaveNeedsConfirm } from "../../../src/app/leave-guard.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
  createStationFlow,
  rescueLine,
} from "../../../src/app/session/event-router.js";
import { createSaveController } from "../../../src/app/session/save-controller.js";
import { createSettingsController } from "../../../src/app/session/settings-controller.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import { parseTestFlags } from "../../../src/app/session/test-flags.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import type { System } from "../../../src/content/types.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { snapshotForSave } from "../../../src/persistence/autosave.js";
import {
  commodityAllowLists,
  encodeSave,
  parseSave,
} from "../../../src/persistence/save.js";
import type { SaveAllowLists } from "../../../src/persistence/save.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import { emptyCargo, setCargo } from "../../../src/sim/economy/cargo.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import { initFlightState, poseOf } from "../../../src/sim/flight/state.js";
import type { FlightMode, FlightState } from "../../../src/sim/flight/state.js";
import {
  ESCAPE_RESCUE_TICKS,
  rescueDeltaForDraw,
} from "../../../src/sim/player/escape-pod.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import { DT } from "../../../src/sim/time.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import { committedComms } from "../../helpers/crew-content.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { labelsFixture } from "../../helpers/labels.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { saveAllowLists } from "../../helpers/save-builders.js";
import { stationRecordsOf } from "../../helpers/stations.js";

describe("the eject (DEATH-02, D-03, D-12)", () => {
  it("should take the pod out of the profile on the eject tick", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();

    // Assert
    expect(session.mode()).toBe("escapePod");
    expect(session.profile().equipment).toEqual(["EQ_CARGO_BAY"]);
  });

  it("should show Escape sequence active. on the message rows", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();

    // Assert
    expect(session.hud()).toEqual(["Escape sequence active."]);
  });

  it("should switch the input to the ride's context", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();

    // Assert
    expect(session.context()).toBe("escapeSequence");
  });

  it("should set the hyperspace target to the current system and clear the chart selection", async () => {
    // Arrange
    const session = await launchedWithPod();
    session.selectOnChart(DISO.id);
    expect(session.target()).toBe(DISO.id);

    // Act
    session.eject();

    // Assert
    expect(session.target()).toBe(lave.system.id);
    expect(session.chartSelection()).toBeUndefined();
  });

  it("should collapse the interpolation window onto the pod's pose", async () => {
    // Arrange
    const session = await launchedWithPod();
    const shipPose = session.poses().current;

    // Act
    session.eject();

    // Assert
    const podPose = poseOf(session.state());
    expect(podPose.position).not.toEqual(shipPose.position);
    expect(session.poses().previous).toEqual(podPose);
    expect(session.poses().current).toEqual(podPose);
  });
});

describe("the rescue (DEATH-02, D-07, D-08, D-12)", () => {
  it("should still ride on tick E+1379 and write nothing during the ride", async () => {
    // Arrange
    const session = await launchedWithPod();
    const baseline = await session.committedWrites();

    // Act
    session.eject();
    session.step(ESCAPE_RESCUE_TICKS - 1);

    // Assert
    expect(session.mode()).toBe("escapePod");
    expect(await session.committedWrites()).toBe(baseline);
  });

  it("should dock at the same system's main station on tick E+1380", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    const eject = session.eject();
    session.step(ESCAPE_RESCUE_TICKS);

    // Assert
    expect(session.mode()).toBe("docked");
    expect(session.state().tick).toBe(eject + ESCAPE_RESCUE_TICKS);
    expect(session.systemId()).toBe(lave.system.id);
    expect(session.docked().map(({ via }) => via)).toEqual(["escapePod"]);
  });

  it("should show the rescue line for the docked event's clock delta on the station and the message rows", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();
    session.step(ESCAPE_RESCUE_TICKS);

    // Assert
    const [rescue] = session.docked();
    expect(rescue).toBeDefined();
    if (rescue === undefined) return;
    const line = rescueLine({
      clockDelta: rescue.clockDelta,
      holdCargoLost: true,
    });
    expect(line).toMatch(
      /^Rescued after \d+ (hours|days?)\. Escape pod and hold cargo lost\.$/,
    );
    expect(session.stationMessage()).toBe(line);
    expect(session.hud()).toEqual([line]);
  });

  it("should keep the ship's equipment, the damaged scoop, the credits, the fuel and the safe, and lose the hold and the pod", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();
    session.step(ESCAPE_RESCUE_TICKS);

    // Assert
    const profile = session.profile();
    expect(profile.equipment).toEqual(["EQ_CARGO_BAY"]);
    expect(profile.damagedEquipment).toEqual(["EQ_FUEL_SCOOPS"]);
    expect(profile.credits).toBe(5000);
    expect(profile.fuel).toBe(50);
    expect({ ...profile.cargo }).toEqual({ gold: 2 });
  });

  it("should leave the player Clean in the dock's input context", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();
    session.step(ESCAPE_RESCUE_TICKS);

    // Assert
    expect(session.legalStatus()).toBe(0);
    expect(session.context()).toBe("dockHome");
  });

  it("should write the slot exactly once after the pre-launch autosave, with the rescued profile", async () => {
    // Arrange
    const session = await launchedWithPod();
    const baseline = await session.committedWrites();

    // Act
    session.eject();
    session.step(ESCAPE_RESCUE_TICKS);

    // Assert
    expect(await session.committedWrites()).toBe(baseline + 1);
    const parsed = parseSave(session.slot(), ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save).toMatchObject({
      equipment: ["EQ_CARGO_BAY"],
      damagedEquipment: ["EQ_FUEL_SCOOPS"],
      credits: 5000,
      fuel: 50,
      cargo: [{ key: "gold", quantity: 2 }],
      legalStatus: 0,
      system: { id: lave.system.id },
      targetSystem: lave.system.id,
    });
  });
});

describe("rescueLine (D-07)", () => {
  it.each([
    { delta: 43_200, span: "12 hours" },
    { delta: 81_000, span: "23 hours" },
    { delta: 86_400, span: "1 day" },
    { delta: 129_600, span: "2 days" },
    { delta: 723_600, span: "8 days" },
    { delta: 729_000, span: "8 days" },
  ])("should read $span for $delta s", ({ delta, span }) => {
    // Act
    const line = rescueLine({ clockDelta: delta, holdCargoLost: true });

    // Assert
    expect(line).toBe(`Rescued after ${span}. Escape pod and hold cargo lost.`);
  });

  it("should name only the pod when the eject emptied no hold cargo", () => {
    // Act
    const line = rescueLine({ clockDelta: 259_200, holdCargoLost: false });

    // Assert
    expect(line).toBe("Rescued after 3 days. Escape pod lost.");
  });

  it("should give every delta of the rescue draw a whole span from 12 hours to 8 days", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 127 }), (k) => {
        // Arrange
        const delta = rescueDeltaForDraw(k / 128);

        // Act
        const match = SPAN.exec(
          rescueLine({ clockDelta: delta, holdCargoLost: true }),
        );

        // Assert
        expect(match).not.toBeNull();
        const count = Number(match?.[1]);
        const unit = match?.[2];
        expect(Number.isInteger(count)).toBe(true);
        if (unit === "hours") {
          expect(count).toBeGreaterThanOrEqual(12);
          expect(count).toBeLessThanOrEqual(23);
          expect(delta).toBeLessThan(86_400);
        } else {
          expect(count).toBeGreaterThanOrEqual(1);
          expect(count).toBeLessThanOrEqual(8);
          expect(unit).toBe(count === 1 ? "day" : "days");
          expect(delta).toBeGreaterThanOrEqual(86_400);
        }
      }),
    );
  });
});

describe("the rescue is not a death (D-11)", () => {
  it("should post no playerDestroyed and never latch the game over", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();
    session.ride();

    // Assert
    expect(session.mode()).toBe("docked");
    expect(session.kinds()).not.toContain("playerDestroyed");
    expect(session.gameOver()).toBe(false);
  });
});

describe("the legal status around the ride (D-03 of Phase 25)", () => {
  it("should print no status line during the ride", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();
    session.ride();

    // Assert
    expect(session.kinds()).toContain("legalStatusChanged");
    expect(session.statusLinesShown()).toEqual([]);
  });

  it("should name Clean once at the next launch when the word before the eject was not clean", async () => {
    // Arrange
    const session = await launchedWithPod();
    session.eject();
    session.ride();

    // Act
    session.launch();
    session.wait(8);

    // Assert
    expect(session.statusLinesShown()).toEqual(["Legal status: Clean"]);
  });

  it("should name nothing at the next launch when the player was clean before the eject", async () => {
    // Arrange
    const session = await launchedWithPod(WITH_POD, 0);
    session.eject();
    session.ride();

    // Act
    session.launch();

    // Assert
    expect(session.statusLinesShown()).toEqual([]);
  });
});

describe("a rescue with nothing in the hold (D-07, D-08)", () => {
  it("should name only the lost pod and leave an empty manifest when nothing was aboard", async () => {
    // Arrange
    const session = await launchedWithPod({ ...WITH_POD, cargo: emptyCargo() });

    // Act
    session.eject();
    session.ride();

    // Assert
    expect(session.stationMessage()).toMatch(
      /^Rescued after \d+ (hours|days?)\. Escape pod lost\.$/,
    );
    expect({ ...session.profile().cargo }).toEqual({});
  });

  it("should name only the lost pod when the safe alone was aboard, and keep the safe", async () => {
    // Arrange
    const session = await launchedWithPod({
      ...WITH_POD,
      cargo: setCargo(emptyCargo(), "gold", 2),
    });

    // Act
    session.eject();
    session.ride();

    // Assert
    expect(session.stationMessage()).toMatch(
      /^Rescued after \d+ (hours|days?)\. Escape pod lost\.$/,
    );
    expect({ ...session.profile().cargo }).toEqual({ gold: 2 });
  });
});

describe("a rescue with a rescued crew aboard (DEATH-02, LAW-05)", () => {
  it("should lose the crew with the ship: no pay, no rescue report and no tonne of slaves", async () => {
    // Arrange: a save holds a docked state, so the crewed pod enters the hold
    // after the launch. The crew is insured, so a docking with it would pay.
    const [insured] = TEST_CAPSULE_CREWS;
    if (insured === undefined) throw new Error("no test crew");
    const session = await launchedWithPod({ ...WITH_POD, cargo: emptyCargo() });
    session.scoop({
      commodity: "slaves",
      amount: 1,
      crew: structuredClone(insured),
    });
    const credits = session.profile().credits;

    // Act
    session.eject();
    session.ride();

    // Assert
    expect(session.stationMessage()).toMatch(
      /^Rescued after \d+ (hours|days?)\. Escape pod and hold cargo lost\.$/,
    );
    expect({
      credits: session.profile().credits,
      rescue: session.dockReport()?.rescue ?? [],
      cargo: { ...session.profile().cargo },
    }).toEqual({ credits, rescue: [], cargo: {} });
  });
});

describe("the other dockings (D-07)", () => {
  it.each(["manual", "computer"] as const)(
    "should show no rescue line after a %s docking",
    async (via) => {
      // Arrange
      const session = await launchedWithPod();
      session.setMode("docked");

      // Act
      session.dispatch({ kind: "docked", via, clockDelta: 259_200 });

      // Assert
      expect(session.stationMessage()).not.toMatch(/Rescued/);
      expect(session.hud().filter((text) => text.includes("Rescued"))).toEqual(
        [],
      );
    },
  );
});

describe("leaving the page during the ride (D-12)", () => {
  it("should ask before the page is left, as in flight", async () => {
    // Arrange
    const session = await launchedWithPod();

    // Act
    session.eject();

    // Assert
    expect(session.leaveNeedsConfirm()).toBe(true);
  });
});

describe("pausing during the ride (D-03)", () => {
  it("should stop the ride while paused and dock on the same tick after the resume", async () => {
    // Arrange
    const session = await launchedWithPod();
    const eject = session.eject();
    session.step(100);

    // Act
    session.pause();
    session.step(ESCAPE_RESCUE_TICKS);
    const pausedTick = session.state().tick;
    session.resume();
    session.step(ESCAPE_RESCUE_TICKS - 101);
    const lastRideMode = session.mode();
    session.step(1);

    // Assert
    expect(pausedTick).toBe(eject + 100);
    expect(lastRideMode).toBe("escapePod");
    expect(session.mode()).toBe("docked");
    expect(session.state().tick).toBe(eject + ESCAPE_RESCUE_TICKS);
  });

  it("should keep the ride's input context across a pause and a resume", async () => {
    // Arrange
    const session = await launchedWithPod();
    session.eject();

    // Act
    session.pause();
    session.resume();

    // Assert
    expect(session.context()).toBe("escapeSequence");
  });

  it("should pause the ride when the page loses focus", async () => {
    // Arrange
    const session = await launchedWithPod();
    const eject = session.eject();

    // Act
    session.focusLost();
    session.step(60);

    // Assert
    expect(session.paused()).toBe(true);
    expect(session.state().tick).toBe(eject);
  });
});

describe("saving during the ride (D-12)", () => {
  it("should refuse a save and an autosave and leave the slot alone", async () => {
    // Arrange
    const session = await launchedWithPod();
    session.eject();
    session.step(100);
    const baseline = await session.committedWrites();
    const slot = session.slot();

    // Act
    session.writeManualSave();
    const manualReason = session.skipReason();
    session.autosave();

    // Assert
    expect(manualReason).toBe("in-flight");
    expect(session.skipReason()).toBe("in-flight");
    expect(await session.committedWrites()).toBe(baseline);
    expect(session.slot()).toBe(slot);
  });

  it("should reload the last docked save, with the pod fitted, the hold as saved and the old status", async () => {
    // Arrange
    const session = await launchedWithPod();
    session.eject();
    session.step(100);

    // Act
    const reloaded = createSession();
    await reloaded.loadRaw(session.slot());

    // Assert
    expect(reloaded.mode()).toBe("docked");
    expect(reloaded.profile().equipment).toEqual([
      "EQ_CARGO_BAY",
      "EQ_ESCAPE_POD",
    ]);
    expect({ ...reloaded.profile().cargo }).toEqual({ food: 3, gold: 2 });
    expect(reloaded.legalStatus()).toBe(40);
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
const GALAXY = JSON.parse(
  readFileSync(
    new URL("../../../src/content/generated/systems/g0.json", import.meta.url),
    "utf8",
  ),
) as System[];
const DISO = requireSystem("Diso");

/** A rescue line's span: the count and the unit. */
const SPAN = /^Rescued after (\d+) (hours|days?)\. /;

/** The fixture's equipment, so the save never refuses the profile. */
const ALLOW: SaveAllowLists = saveAllowLists({
  equipment: new Set(["EQ_CARGO_BAY", "EQ_ESCAPE_POD", "EQ_FUEL_SCOOPS"]),
  systems: new Set(GALAXY.map(({ id }) => id)),
  stations: new Set(["coriolis-station"]),
  ...commodityAllowLists(COMMODITIES),
});

/**
 * A working pod and a cargo bay, a damaged fuel scoop, 3 t of food in the
 * hold and 2 kg of gold in the safe, 500.0 credits and 5.0 LY of fuel.
 */
const WITH_POD: PlayerProfile = {
  ...newProfile(),
  credits: 5000,
  fuel: 50,
  equipment: ["EQ_CARGO_BAY", "EQ_ESCAPE_POD"],
  damagedEquipment: ["EQ_FUEL_SCOOPS"],
  cargo: setCargo(setCargo(emptyCargo(), "food", 3), "gold", 2),
};

function requireSystem(name: string): System {
  const system = GALAXY.find((entry) => entry.name === name);
  if (system === undefined) throw new Error(`no system ${name}`);
  return system;
}

/** A docked save at Lave of `profile` with `legalStatus`, bound for Diso. */
function saveOf(profile: PlayerProfile, legalStatus: number): string {
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = legalStatus;
  return encodeSave(
    snapshotForSave(
      initFlightState(lave.layout),
      profile,
      lave.system,
      { key: "coriolis-station" },
      MARKET,
      COMMODITIES,
      { epoch: 0 },
      combat,
      DISO.id,
    ),
  );
}

/**
 * A session loaded docked at Lave with `profile` and `legalStatus`, launched
 * and five seconds out, so the launch's lines have left the message rows.
 */
async function launchedWithPod(
  profile: PlayerProfile = WITH_POD,
  legalStatus = 40,
) {
  const session = createSession();
  await session.loadRaw(saveOf(profile, legalStatus));
  session.launch();
  session.wait(5);
  return session;
}

function createSession() {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "valid",
    saveSkipReason: "",
  });
  Object.assign(ctx.core, {
    state: initFlightState(lave.layout),
    combat: createPlayerCombatState(),
    worldLifecycle: createWorldLifecycle({ traffic: false }),
    layout: lave.layout,
    config: lave.config,
    stationDef: lave.stationDef,
    stationKey: "coriolis-station",
    stationRecords: stationRecordsOf(),
    commodities: COMMODITIES,
    comms: committedComms(),
    commodityUnits: commodityUnits(COMMODITIES),
    market: MARKET,
    marketSeed: MARKET.seed,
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
  let clockMs = 5_000;
  const bindings = createBindingMap();
  ctx.runtime.bindings = bindings;
  // The session's own gate (start-session.ts): only a ship in flight ejects.
  const input = createInputState(bindings, {
    now: () => clockMs,
    ejectAllowed: () => ctx.core.state?.mode === "inFlight",
  });
  ctx.runtime.input = input as KeyboardInputSource;

  const none = (): void => undefined;
  const messages = createMessageQueue();
  const galaxyById = new Map(GALAXY.map((entry) => [entry.id, entry]));

  let stored = "";
  let committed = 0;
  const saveController = createSaveController(ctx, {
    saveBoot: {
      store: {
        read: () => Promise.resolve({ kind: "ok", raw: stored }),
        write: (json, revision) => {
          stored = json;
          committed += 1;
          return Promise.resolve({ committed: true, revision });
        },
        clear: (revision) => Promise.resolve({ committed: true, revision }),
        backupCorrupt: () => Promise.resolve(),
        adopt: () => undefined,
        dispose: none,
      },
      status: "valid",
      allow: ALLOW,
    },
    galaxyById,
    docked: { show: none, hide: none },
    hudCanvas: { hidden: true },
    probe: {},
    messages,
    enterSystemById: () => lave.layout,
    syncStatusOverlay: none,
    renderFrame: none,
    renderStation: none,
    syncStationNav: none,
    ensureSelection: none,
    updateProbe: none,
    syncSaveProbe: none,
    bindTestHook: none,
  });

  const settingsController = createSettingsController(ctx, {
    scenes: { quality: () => "standard", setQuality: none },
    renderFrame: none,
    syncStationNav: none,
    refreshStationChrome: none,
    performSwap: none,
  });

  const launchSequence = createLaunchSequence(() => 0);
  const real = createEventRouter(ctx, {
    stationFlow: createStationFlow(ctx, {
      launchSequence,
      docked: { show: none, hide: none },
      hudCanvas: { hidden: true },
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
      autosave: saveController.autosave,
      closeChart: none,
      closeFlightStatus: none,
      galaxy: GALAXY,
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
    targetSystem: () => galaxyById.get(ctx.core.hyperspaceTargetId ?? ""),
    autosave: saveController.autosave,
    onPreRollStart: none,
    onLaunchWarning: none,
    markHookMutation: none,
  });

  // A Load replaces both objects, so each is read live.
  const state = (): FlightState => {
    if (ctx.core.state === undefined) throw new Error("no flight state");
    return ctx.core.state;
  };
  const combat = (): PlayerCombatState => {
    if (ctx.core.combat === undefined) throw new Error("no combat state");
    return ctx.core.combat;
  };
  /** The message rows as a frame draws them now, oldest first. */
  const hud = (): string[] =>
    messages
      .rows(state().flightTime, 10)
      .map(({ text }) => text)
      .filter((text) => text !== "");
  /**
   * Every line that appeared on the message rows, in order: a line counts
   * once per appearance, on the first frame that draws it.
   */
  const appeared: string[] = [];
  let lastRows: readonly string[] = [];
  const watchStatus = (): void => {
    const rows = hud();
    for (const text of rows) {
      if (!lastRows.includes(text)) appeared.push(text);
    }
    lastRows = rows;
  };
  /** `n` fixed steps, then one frame. */
  const step = (n: number): void => {
    driver.advanceTicks(n);
    watchStatus();
  };
  /** `seconds` of game time, at least a tick, and then one frame. */
  const wait = (seconds: number): void => {
    step(Math.max(1, Math.round(seconds / DT)));
  };
  const waitUntil = (done: () => boolean): void => {
    for (let tick = 0; tick < 30 / DT && !done(); tick += 1) wait(DT);
    if (!done()) throw new Error("not reached within 30 s");
  };
  /** Let every queued slot write settle. */
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  return {
    loadRaw: async (raw: string): Promise<void> => {
      stored = raw;
      ctx.save.saveScreenOpen = true;
      await saveController.loadFromSave();
      if (ctx.save.saveScreenOpen) throw new Error("the Load was refused");
    },
    /** Launch from the station and fly out. */
    launch: (): void => {
      pending.push({ kind: "launch" });
      waitUntil(() => state().mode === "launching");
      waitUntil(() => state().mode === "inFlight");
    },
    /** Put `pod` into the ship's live hold, as a scoop in flight does. */
    scoop: (pod: HoldPod): void => {
      combat().hold.push(pod);
    },
    /**
     * Press Escape twice 100 ms apart through the input state and step once:
     * the eject tick E, which it returns.
     */
    eject: (): number => {
      input.keyDown("Escape", false);
      input.keyUp("Escape");
      clockMs += 100;
      input.keyDown("Escape", false);
      input.keyUp("Escape");
      step(1);
      return state().tick;
    },
    step,
    /** Ride from tick E+1 to the rescue on tick E+1380, a frame each second. */
    ride: (): void => {
      for (let done = 0; done < ESCAPE_RESCUE_TICKS; done += 60) {
        step(Math.min(60, ESCAPE_RESCUE_TICKS - done));
      }
    },
    wait,
    hud,
    /** The status lines that appeared on the rows so far, in order. */
    statusLinesShown: (): string[] =>
      appeared.filter((text) => text.startsWith("Legal status")),
    /** The kinds of every event so far, in order. */
    kinds: (): string[] => seen.map(({ kind }) => kind),
    gameOver: (): boolean => ctx.runtime.gameOver,
    setMode: (mode: FlightMode): void => {
      state().mode = mode;
    },
    dispatch: (event: SimEvent): void => {
      seen.push(event);
      real.dispatch(event);
    },
    state,
    mode: () => state().mode,
    profile: () => ctx.core.profile,
    legalStatus: (): number => combat().standing.legalStatus,
    context: () => input.getContext(),
    target: () => ctx.core.hyperspaceTargetId,
    chartSelection: () => ctx.chart.chartSelectedId,
    selectOnChart: (id: string): void => {
      ctx.chart.chartSelectedId = id;
    },
    systemId: () => ctx.core.system.id,
    stationMessage: () => ctx.station.stationMessage,
    /** What the last docking put on the docking report, or null. */
    dockReport: () => ctx.core.dockReport,
    poses: () => {
      const { previousPose, currentPose } = ctx.core;
      if (previousPose === undefined || currentPose === undefined) {
        throw new Error("no poses");
      }
      return { previous: previousPose, current: currentPose };
    },
    /** Every `docked` event so far. */
    docked: () =>
      seen.flatMap((event) => (event.kind === "docked" ? [event] : [])),
    /** The slot writes committed so far, after the queued ones settle. */
    committedWrites: async (): Promise<number> => {
      await settle();
      return committed;
    },
    /** The bytes in the slot. */
    slot: () => stored,
    pause: settingsController.pause,
    resume: settingsController.resume,
    focusLost: settingsController.focusLost,
    paused: (): boolean => ctx.runtime.paused,
    leaveNeedsConfirm: (): boolean =>
      leaveNeedsConfirm(
        ctx.core.state?.mode,
        ctx.runtime.gameOver,
        ctx.runtime.disposed,
      ),
    writeManualSave: saveController.writeManualSave,
    autosave: saveController.autosave,
    skipReason: (): string => ctx.save.saveSkipReason,
  };
}
