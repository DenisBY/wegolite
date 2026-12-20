// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The fine of a docking (LAW-02, D-05, D-06, plan 25-08), from the police's
 * mark to the docking save: the real event router, station controller and save
 * controller over an in-memory store. The first blocks set the mark that police
 * set in flight. The stepped session of plan 25-16 sets nothing: a patrol's
 * tree marks the player, a seen shot makes an offender, and the docking
 * computer's roll marks, each through the real keyboard state, sim driver, sim,
 * priority AI, router, message queue and save (LAW-01, LAW-02, LAW-03).
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import { createSaveController } from "../../../src/app/session/save-controller.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import { createStationController } from "../../../src/app/session/station-controller.js";
import { parseTestFlags } from "../../../src/app/session/test-flags.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { parseComms } from "../../../src/content/comms.js";
import { parseEquipment } from "../../../src/content/equipment.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { commodityAllowLists } from "../../../src/persistence/save.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { DOCK_COMPUTER_KEY } from "../../../src/sim/dock/computer.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import { CLOCK_START, initFlightState } from "../../../src/sim/flight/state.js";
import {
  dockFineDraw,
  marksForFinesOnDocking,
} from "../../../src/sim/law/dock-check.js";
import { add, identity, scale, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { isScanClass } from "../../../src/sim/world/populate.js";
import { spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import type { StationView } from "../../../src/ui/station.js";
import type { HomeDockingReport } from "../../../src/ui/station-model.js";
import type { Cargo } from "../../../src/sim/economy/cargo.js";
import type { Commodity } from "../../../src/content/types.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import { committedAiTrafficContent } from "../../helpers/ai-world.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../../helpers/dock-pose.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { labelsFixture } from "../../helpers/labels.js";
import { laveFixture } from "../../helpers/lave.js";
import { saveAllowLists } from "../../helpers/save-builders.js";
import { stationRecordsOf } from "../../helpers/stations.js";

const DAY_SECONDS = 86_400;

describe("the fine of a docking", () => {
  it.each(["manual", "computer"] as const)(
    "should be charged before the save of a %s docking",
    async (via) => {
      const player = session({ legalStatus: 7, credits: 10_000 });
      player.markForFines();
      const clock = player.clock();

      const saved = await player.dock(via);

      expect(player.credits()).toBe(6500);
      expect(player.legalStatus()).toBe(0);
      expect(player.clock()).toBe(clock + DAY_SECONDS);
      expect(saved).toMatchObject({
        credits: 6500,
        legalStatus: 0,
        clockSeconds: clock + DAY_SECONDS,
      });
    },
  );

  it("should be double in a system of government 1", async () => {
    const player = session({ legalStatus: 7, credits: 10_000, government: 1 });
    player.markForFines();

    const saved = await player.dock();

    expect(saved).toMatchObject({ credits: 3000, legalStatus: 0 });
  });

  it("should take every credit of a player who cannot pay it, and leave the rest of the status", async () => {
    const player = session({ legalStatus: 64, credits: 1000 });
    player.markForFines();
    const clock = player.clock();

    const saved = await player.dock();

    // 64 points cost 32,000 decicredits; 1,000 of them pay for 2 points.
    expect(saved).toMatchObject({
      credits: 0,
      legalStatus: 62,
      clockSeconds: clock + DAY_SECONDS,
    });
  });

  it("should leave the mark, so a new offence costs a new fine at the next docking (K3)", async () => {
    const player = session({ legalStatus: 7, credits: 10_000 });
    player.markForFines();
    await player.dock();
    player.setLegalStatus(8);

    const saved = await player.dock();

    expect(player.isMarkedForFines()).toBe(true);
    expect(saved).toMatchObject({ credits: 2500, legalStatus: 0 });
  });

  it("should cost an offender without a mark nothing", async () => {
    const player = session({ legalStatus: 7, credits: 10_000 });
    const clock = player.clock();

    const saved = await player.dock();

    expect(saved).toMatchObject({
      credits: 10_000,
      legalStatus: 7,
      clockSeconds: clock,
    });
  });

  it("should cost a marked player with a status of 0 nothing", async () => {
    const player = session({ legalStatus: 0, credits: 10_000 });
    player.markForFines();
    const clock = player.clock();

    const saved = await player.dock();

    expect(saved).toMatchObject({
      credits: 10_000,
      legalStatus: 0,
      clockSeconds: clock,
    });
  });

  it("should change neither status nor clock when the payment is refused (T-25-21)", async () => {
    const player = session({
      legalStatus: 7,
      credits: 10_000,
      refusePayment: true,
    });
    player.markForFines();
    const clock = player.clock();

    const saved = await player.dock();

    expect(saved).toMatchObject({
      credits: 10_000,
      legalStatus: 7,
      clockSeconds: clock,
    });
  });
});

describe("the report of a fine on docked Home (D-05, D-06)", () => {
  it.each([
    {
      draw: 0,
      sentence:
        "You have been fined 350.0 ₢, and made to pick up litter in the main hangar deck.",
    },
    {
      draw: 0.4,
      sentence:
        "You have been fined 350.0 ₢, and are forced to clean up after the batoids.",
    },
    {
      draw: 0.7,
      sentence:
        "You have been fined 350.0 ₢, and sent for “attitude adjustment”.",
    },
  ])("should be Oolite's sentence for a draw of $draw", async (example) => {
    const player = session({
      legalStatus: 7,
      credits: 10_000,
      random: () => example.draw,
    });
    player.markForFines();

    await player.dock();

    // Paid in full: the status after the fine is clean, said in a second line
    // and in the tag.
    expect(player.report()).toEqual({
      rescue: [],
      fine: {
        lines: [example.sentence, "Your legal status is now Clean."],
        status: "clean",
        tagText: "LEGAL STATUS: CLEAN",
      },
    });
  });

  it("should never leave a token in the sentence", async () => {
    const draw = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });
    await fc.assert(
      fc.asyncProperty(fc.array(draw, { minLength: 1 }), async (draws) => {
        let at = 0;
        const player = session({
          legalStatus: 7,
          credits: 10_000,
          random: () => draws[at++ % draws.length] ?? 0,
        });
        player.markForFines();

        await player.dock();

        expect(player.report()?.fine?.lines).toHaveLength(2);
        expect(player.report()?.fine?.lines[0]).toMatch(
          /^You have been fined 350\.0 ₢, and [^%[\]]+\.$/u,
        );
      }),
      { seed: 2508, numRuns: 50 },
    );
  });

  it.each([
    {
      before: 7,
      credits: 1000,
      fine: "350.0 ₢",
      paid: "100.0 ₢",
      word: "Offender",
      status: "offender",
      tag: "LEGAL STATUS: OFFENDER",
    },
    {
      before: 7,
      credits: 0,
      fine: "350.0 ₢",
      paid: "0.0 ₢",
      word: "Offender",
      status: "offender",
      tag: "LEGAL STATUS: OFFENDER",
    },
    {
      before: 64,
      credits: 1000,
      fine: "3200.0 ₢",
      paid: "100.0 ₢",
      word: "Fugitive",
      status: "fugitive",
      tag: "LEGAL STATUS: FUGITIVE",
    },
    // 64 points fall to 44, below the fugitive's 51.
    {
      before: 64,
      credits: 10_000,
      fine: "3200.0 ₢",
      paid: "1000.0 ₢",
      word: "Offender",
      status: "offender",
      tag: "LEGAL STATUS: OFFENDER",
    },
  ])(
    "should add what $credits decicredits paid of a status of $before, the word that is left and its tag",
    async ({ before, credits, fine, paid, word, status, tag }) => {
      const player = session({ legalStatus: before, credits });
      player.markForFines();

      await player.dock();

      expect(player.report()).toEqual({
        rescue: [],
        fine: {
          lines: [
            `You have been fined ${fine}, and made to pick up litter in the main hangar deck.`,
            `You could pay only ${paid}. Your legal status is still ${word}.`,
          ],
          status,
          tagText: tag,
        },
      });
    },
  );

  it("should be empty for a new game and after a docking without a fine", async () => {
    const player = session({ legalStatus: 7, credits: 10_000 });
    expect(player.report()).toBeNull();

    await player.dock();

    expect(player.report()).toBeNull();
  });

  it("should stay while the player visits another station screen", async () => {
    const player = session({ legalStatus: 7, credits: 10_000 });
    player.markForFines();
    await player.dock();
    const report = player.report();

    player.visitMarket();

    expect(report?.fine?.lines).toHaveLength(2);
    expect(player.report()).toEqual(report);
  });

  it("should be gone after the launch", async () => {
    const player = session({ legalStatus: 7, credits: 10_000 });
    player.markForFines();
    await player.dock();
    expect(player.report()?.fine?.lines).toHaveLength(2);

    player.launch();

    expect(player.report()).toBeNull();
  });

  it("should not come back with a Load of the docking save", async () => {
    const player = session({ legalStatus: 7, credits: 10_000 });
    player.markForFines();
    await player.dock();
    expect(player.report()?.fine?.lines).toHaveLength(2);

    await player.loadSave();

    expect(player.credits()).toBe(6500);
    expect(player.report()).toBeNull();
  });
});

describe("the import check of a docking (LAW-07, plan 25-18)", () => {
  it("should change nothing with the vendored data, where every import is legal", async () => {
    const player = session({
      legalStatus: 0,
      credits: 10_000,
      cargo: { slaves: 6, narcotics: 6, firearms: 6 },
    });

    const saved = await player.dock();

    expect(player.legalStatus()).toBe(0);
    expect(saved).toMatchObject({ legalStatus: 0 });
  });

  it("should mark 10 t of slaves that may not be imported, and save the result", async () => {
    const player = session({
      legalStatus: 0,
      credits: 10_000,
      cargo: { slaves: 10 },
      commodities: SLAVES_BANNED_ON_IMPORT,
    });

    const saved = await player.dock();

    expect(player.legalStatus()).toBe(10);
    expect(saved).toMatchObject({ legalStatus: 10, credits: 10_000 });
  });

  it("should check the pods once they are back in the hold", async () => {
    const player = session({
      legalStatus: 0,
      credits: 10_000,
      pods: 10,
      commodities: SLAVES_BANNED_ON_IMPORT,
    });

    await player.dock();

    expect(player.legalStatus()).toBe(10);
  });

  it("should come before the fine: a marked player pays for the 10 points", async () => {
    const player = session({
      legalStatus: 0,
      credits: 10_000,
      cargo: { slaves: 10 },
      commodities: SLAVES_BANNED_ON_IMPORT,
    });
    player.markForFines();

    const saved = await player.dock();

    expect(player.credits()).toBe(5000);
    expect(player.legalStatus()).toBe(0);
    expect(saved).toMatchObject({ credits: 5000, legalStatus: 0 });
  });

  it("should add nothing at a second docking with the same hold", async () => {
    const player = session({
      legalStatus: 0,
      credits: 10_000,
      cargo: { slaves: 10 },
      commodities: SLAVES_BANNED_ON_IMPORT,
    });
    await player.dock();

    await player.dock();

    expect(player.legalStatus()).toBe(10);
  });
});

describe("the law in a stepped session (plan 25-16)", () => {
  it(
    "should charge a patrol's mark at the next docking by hand, and save the paid state",
    async () => {
      // Arrange: an offender with 1000.0 credits and a patrol in sight.
      const flight = flightSession({ legalStatus: 7, credits: 10_000 });
      flight.addPatrol(vec(0, NEAR_METRES, 0));

      // Act: the patrol's tree marks the player; nothing here sets the mark.
      flight.runUntil(() => flight.isMarkedForFines(), PATROL_BOUND_TICKS);
      const saved = await flight.dockByHand();

      // Assert
      expect(flight.credits()).toBe(6500);
      expect(flight.legalStatus()).toBe(0);
      expect(saved).toMatchObject({
        credits: 6500,
        legalStatus: 0,
      });
    },
    SESSION_TIMEOUT_MS,
  );

  it(
    "should make a clean player who fires at a clean trader in sight of a patrol an offender, said once on the HUD",
    () => {
      // Arrange: an inert clean trader in front of the laser, a patrol above.
      const flight = flightSession({ legalStatus: 0, credits: 10_000 });
      flight.addTrader(vec(0, 0, -1_500));
      flight.addPatrol(vec(0, 20_000, 0));
      flight.wait(SETTLE_TICKS);

      // Act: the fire key for one tick.
      flight.fire();

      // Assert
      expect(flight.legalStatus()).toBe(7);
      expect(
        flight.hud().filter((line) => line === "Legal status: Offender"),
      ).toHaveLength(1);
    },
    SESSION_TIMEOUT_MS,
  );

  it.each([
    { marks: true, credits: 5_000, legalStatus: 0 },
    { marks: false, credits: 30_000, legalStatus: 50 },
  ])(
    "should save the fine of a docking by computer on a tick whose roll marks ($marks)",
    async ({ marks, credits, legalStatus }) => {
      // Lave is a multi-government (3): a status of 50 is marked on a draw
      // below 200; its fine is 25,000 decicredits.
      const flight = flightSession({
        legalStatus: 50,
        credits: 30_000,
        near: "station",
      });
      flight.waitForRoll(marks);

      const saved = await flight.dockByComputer();

      expect(flight.credits()).toBe(credits);
      expect(flight.legalStatus()).toBe(legalStatus);
      expect(saved).toMatchObject({ credits, legalStatus });
    },
    SESSION_TIMEOUT_MS,
  );
});

// Helpers

const lave = laveFixture();
const COMMODITIES = commoditiesFixture();

/** Test data that no vendored record has: slaves may not be imported. */
const SLAVES_BANNED_ON_IMPORT = COMMODITIES.map((commodity) =>
  commodity.key === "slaves" ? { ...commodity, legalityImport: 1 } : commodity,
);
const EQUIPMENT = parseEquipment(
  JSON.parse(readFileSync("src/content/generated/equipment.json", "utf8")),
);

const COMMS = parseComms(
  JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
);

interface SessionOptions {
  readonly legalStatus: number;
  /** In decicredits. */
  readonly credits: number;
  /** Lave's own government, 3, when absent. */
  readonly government?: number;
  readonly refusePayment?: boolean;
  /** The generator that picks the sentence; the first one when absent. */
  readonly random?: () => number;
  /** The manifest; empty when absent. */
  readonly cargo?: Cargo;
  /** Pods of slaves in the hold, one tonne each. */
  readonly pods?: number;
  /** The commodity records; the vendored ones when absent. */
  readonly commodities?: readonly Commodity[];
}

/** A session at Lave's station, ready for the event of a docking. */
function session(options: SessionOptions) {
  const ctx = createSessionState({
    system: {
      ...lave.system,
      government: options.government ?? lave.system.government,
    },
    saveStatus: "valid",
    saveSkipReason: "",
  });
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = options.legalStatus;
  combat.hold = Array.from({ length: options.pods ?? 0 }, () => ({
    commodity: "slaves",
    amount: 1,
  }));
  const market = generateMarket(
    lave.system,
    COMMODITIES,
    marketSeedForSystem(lave.system.id),
  );
  const profile = newProfile();
  Object.assign(ctx.core, {
    // A whole second, because a save floors the clock.
    state: { ...initFlightState(lave.layout), clockSeconds: CLOCK_START },
    combat,
    profile: {
      ...profile,
      credits: options.credits,
      cargo: { ...profile.cargo, ...options.cargo },
    },
    worldLifecycle: createWorldLifecycle({ traffic: false }),
    layout: lave.layout,
    config: lave.config,
    stationDef: lave.stationDef,
    stationKey: "coriolis-station",
    stationRecords: stationRecordsOf(),
    commodities: options.commodities ?? COMMODITIES,
    commodityUnits: commodityUnits(COMMODITIES),
    equipmentCatalogue: EQUIPMENT,
    market,
    marketSeed: market.seed,
    labels: labelsFixture(),
    comms: COMMS,
    dockGeometry: laveDockGeometry(),
  } satisfies Partial<typeof ctx.core>);
  ctx.runtime.loop = createGameLoop();
  ctx.runtime.input = createInputState(
    createBindingMap(),
  ) as KeyboardInputSource;

  const none = (): void => undefined;
  let stored = "";
  let view: StationView | undefined;
  const messages = { enqueue: none, clear: none };
  const station = createStationController(ctx, {
    docked: {
      setFuel: none,
      render: (next) => {
        view = next;
      },
    },
    pending: [],
    onProfileChanged: none,
    targetSystem: () => undefined,
    canOverwrite: () => true,
    syncEconomyProbe: none,
    autosave: none,
    openChart: none,
    closeChart: none,
    openFlightStatusFromChart: none,
    openSaveScreen: none,
    closeSaveScreen: none,
    launchSequence: { preRolling: false },
  });
  const save = createSaveController(ctx, {
    saveBoot: {
      store: {
        read: () => Promise.resolve({ kind: "ok", raw: stored }),
        write: (json, revision) => {
          stored = json;
          return Promise.resolve({ committed: true, revision });
        },
        clear: (revision) => Promise.resolve({ committed: true, revision }),
        backupCorrupt: () => Promise.resolve(),
        adopt: () => undefined,
        dispose: none,
      },
      status: "valid",
      allow: saveAllowLists({
        equipment: new Set(EQUIPMENT.map(({ key }) => key)),
        systems: new Set([lave.system.id]),
        stations: new Set(["coriolis-station"]),
        ...commodityAllowLists(COMMODITIES),
      }),
    },
    galaxyById: new Map([[lave.system.id, lave.system]]),
    docked: { show: none, hide: none },
    hudCanvas: { hidden: true },
    probe: {},
    messages,
    enterSystemById: () => lave.layout,
    syncStatusOverlay: none,
    renderFrame: none,
    renderStation: station.renderStation,
    syncStationNav: none,
    ensureSelection: none,
    updateProbe: none,
    syncSaveProbe: none,
    bindTestHook: none,
  });
  const router = createEventRouter(ctx, {
    stationFlow: createStationFlow(ctx, {
      launchSequence: { reset: none, markSeen: none },
      docked: { show: none, hide: none },
      hudCanvas: { hidden: true },
      messages,
      syncStationNav: none,
      syncEconomyProbe: none,
      commitProfile:
        options.refusePayment === true ? () => false : station.commitProfile,
      persistSettings: none,
      ensureSelection: none,
      renderStation: station.renderStation,
      autosave: save.autosave,
      closeChart: none,
      closeFlightStatus: none,
      commsRandom: options.random ?? (() => 0),
    }),
    damageFlow: none,
    hudMessages: none,
    dockFeedback: none,
    hyperspaceFlow: none,
  });

  // A Load replaces both objects, so each is read live.
  const state = () => {
    if (ctx.core.state === undefined) throw new Error("no flight state");
    return ctx.core.state;
  };
  const law = () => {
    if (ctx.core.combat === undefined) throw new Error("no combat state");
    return ctx.core.combat;
  };
  return {
    credits: () => ctx.core.profile.credits,
    clock: () => state().clockSeconds,
    legalStatus: () => law().standing.legalStatus,
    setLegalStatus: (status: number): void => {
      law().standing.legalStatus = status;
    },
    markForFines: (): void => {
      law().markedForFines = true;
    },
    isMarkedForFines: () => law().markedForFines === true,
    /** Dock, and return the record the docking saved. */
    dock: async (via: "manual" | "computer" = "manual"): Promise<unknown> => {
      stored = "";
      router.dispatch({ kind: "docked", via, clockDelta: 0 });
      await vi.waitFor(() => {
        expect(stored).not.toBe("");
      });
      return JSON.parse(stored) as unknown;
    },
    launch: (): void => {
      router.dispatch({ kind: "launched" });
    },
    /** Load the last save from the F2 screen. */
    loadSave: async (): Promise<void> => {
      ctx.save.saveScreenOpen = true;
      await save.loadFromSave();
      if (ctx.save.saveScreenOpen) throw new Error("the Load was refused");
    },
    visitMarket: (): void => {
      station.openStationScreen("stationMarket");
      station.backToHome();
    },
    /** The report as the Home screen shows it now. */
    report: (): HomeDockingReport | null => {
      station.renderStation();
      if (view?.home === undefined) throw new Error("no Home screen");
      return view.home.report;
    },
  };
}

/** Lave's system index. */
const LAVE_INDEX = 7;

/** Empty space on the lane from the witchpoint, far from every body and buoy. */
const ON_THE_LANE = vec(0, 0, -150_000);

/** Inside the scanner range of 25.6 km. */
const NEAR_METRES = 7_000;

/** Two simulated seconds: a spawned police ship has thought and can hear. */
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;

/** Two simulated minutes: the bound of a patrol's first evaluations. */
const PATROL_BOUND_TICKS = 2 * 60 * TICKS_PER_SECOND;

const SESSION_TIMEOUT_MS = 120_000;

interface FlightSessionOptions {
  readonly legalStatus: number;
  /** In decicredits. */
  readonly credits: number;
  /**
   * Where the player rests: on the lane, far from every body (the default),
   * or 10 km out from the main station, in the aegis.
   */
  readonly near?: "lane" | "station";
}

/**
 * A session in flight at Lave with the real keyboard state, sim driver, sim,
 * priority AI, router, message queue, station flow and save controller on the
 * manual clock (the `jettison-flow.test.ts` build, with the AI on), over an
 * empty live world. The player owns a docking computer.
 */
function flightSession(options: FlightSessionOptions) {
  const content = committedAiTrafficContent();
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "valid",
    saveSkipReason: "",
  });
  const state = initFlightState(lave.layout);
  state.mode = "inFlight";
  state.clockSeconds = CLOCK_START;
  state.position =
    options.near === "station"
      ? add(
          lave.layout.station.position,
          scale(lave.layout.stationToPlanet, -10_000),
        )
      : ON_THE_LANE;
  state.orientation = identity();
  state.speed = 0;
  state.dockArmed = true;
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = options.legalStatus;
  const market = generateMarket(
    lave.system,
    COMMODITIES,
    marketSeedForSystem(lave.system.id),
  );
  const worldLifecycle = createWorldLifecycle({ traffic: false });
  worldLifecycle.begin(market.seed);
  Object.assign(ctx.core, {
    state,
    combat,
    profile: {
      ...newProfile(),
      credits: options.credits,
      equipment: [DOCK_COMPUTER_KEY],
    },
    worldLifecycle,
    layout: lave.layout,
    config: lave.config,
    stationDef: lave.stationDef,
    stationKey: "coriolis-station",
    stationRecords: stationRecordsOf(),
    commodities: COMMODITIES,
    commodityUnits: commodityUnits(COMMODITIES),
    equipmentCatalogue: EQUIPMENT,
    market,
    marketSeed: market.seed,
    labels: labelsFixture(),
    comms: COMMS,
    dockGeometry: laveDockGeometry(),
    hulls: fullHullTable(),
    npcTraffic: content,
  } satisfies Partial<typeof ctx.core>);
  ctx.runtime.testFlags = parseTestFlags("?test=1&clock=manual&ai=1");
  ctx.runtime.loop = createGameLoop();
  const bindings = createBindingMap();
  ctx.runtime.bindings = bindings;
  const input = createInputState(bindings);
  ctx.runtime.input = input as KeyboardInputSource;

  const none = (): void => undefined;
  let stored = "";
  const messages = createMessageQueue();
  const station = createStationController(ctx, {
    docked: { setFuel: none, render: none },
    pending: [],
    onProfileChanged: none,
    targetSystem: () => undefined,
    canOverwrite: () => true,
    syncEconomyProbe: none,
    autosave: none,
    openChart: none,
    closeChart: none,
    openFlightStatusFromChart: none,
    openSaveScreen: none,
    closeSaveScreen: none,
    launchSequence: { preRolling: false },
  });
  const save = createSaveController(ctx, {
    saveBoot: {
      store: {
        read: () => Promise.resolve({ kind: "ok", raw: stored }),
        write: (json, revision) => {
          stored = json;
          return Promise.resolve({ committed: true, revision });
        },
        clear: (revision) => Promise.resolve({ committed: true, revision }),
        backupCorrupt: () => Promise.resolve(),
        adopt: () => undefined,
        dispose: none,
      },
      status: "valid",
      allow: saveAllowLists({
        equipment: new Set(EQUIPMENT.map(({ key }) => key)),
        systems: new Set([lave.system.id]),
        stations: new Set(["coriolis-station"]),
        ...commodityAllowLists(COMMODITIES),
      }),
    },
    galaxyById: new Map([[lave.system.id, lave.system]]),
    docked: { show: none, hide: none },
    hudCanvas: { hidden: true },
    probe: {},
    messages,
    enterSystemById: () => lave.layout,
    syncStatusOverlay: none,
    renderFrame: none,
    renderStation: station.renderStation,
    syncStationNav: none,
    ensureSelection: none,
    updateProbe: none,
    syncSaveProbe: none,
    bindTestHook: none,
  });
  const launchSequence = createLaunchSequence(() => 0);
  const router = createEventRouter(ctx, {
    stationFlow: createStationFlow(ctx, {
      launchSequence,
      docked: { show: none, hide: none },
      hudCanvas: { hidden: true },
      messages,
      syncStationNav: none,
      syncEconomyProbe: none,
      commitProfile: station.commitProfile,
      persistSettings: none,
      ensureSelection: none,
      renderStation: station.renderStation,
      autosave: save.autosave,
      closeChart: none,
      closeFlightStatus: none,
      commsRandom: () => 0,
    }),
    damageFlow: none,
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  const driver = createSimDriver(ctx, {
    pending: [],
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence,
    router,
    messages,
    equipmentSet: () => new Set([DOCK_COMPUTER_KEY]),
    targetSystem: () => undefined,
    autosave: none,
    onPreRollStart: none,
    onLaunchWarning: none,
    markHookMutation: none,
  });

  const world = (): World => {
    const live = ctx.core.worldLifecycle?.world;
    if (live === undefined) throw new Error("no live world");
    return live;
  };
  const law = () => {
    if (ctx.core.combat === undefined) throw new Error("no combat state");
    return ctx.core.combat;
  };
  /** Spawn a ship of the committed record `key` at `offset` from the player. */
  const addShip = (
    key: string,
    offset: Vec3,
    facts: { role: string; groupId?: EntityId; police?: boolean },
  ): Entity => {
    const record = content.records.find((entry) => entry.key === key);
    if (record === undefined || !isScanClass(record.scanClass)) {
      throw new Error(`no record ${key} with a known scan class`);
    }
    const result = spawnEntity(
      world(),
      {
        kind: "ship",
        specKey: record.key,
        scanClass: record.scanClass,
        position: add(state.position, offset),
        orientation: identity(),
        radius: record.radius,
        speed: 0,
        ai:
          facts.police === true ? createPriorityAi("police", state.tick) : null,
        maxEnergy: record.maxEnergy,
        energyRechargeRate: record.energyRechargeRate,
        role: facts.role,
        bounty: 0,
        groupId: facts.groupId ?? NO_ENTITY,
        fuel: 70,
        homeSystem: LAVE_INDEX,
        destinationSystem: LAVE_INDEX,
      },
      state.tick,
    );
    if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
    return result.entity;
  };
  /** Wait for the docking save, and return its record. */
  const savedRecord = async (): Promise<unknown> => {
    await vi.waitFor(() => {
      expect(stored).not.toBe("");
    });
    return JSON.parse(stored) as unknown;
  };
  /** One tick with Shift and `code` down, then the key up. */
  const pressWithShift = (code: string): void => {
    input.keyDown(code, false, { shift: true });
    driver.advanceTicks(1);
    input.keyUp(code);
  };

  return {
    credits: () => ctx.core.profile.credits,
    legalStatus: () => law().standing.legalStatus,
    isMarkedForFines: () => law().markedForFines === true,
    /**
     * Two police Vipers of one group with the police tree, 2 km apart, the
     * first the leader at `offset` from the player: the shape
     * `_addPolicePatrol` gives a patrol (the 25-10 scenario's `policePatrol`).
     */
    addPatrol: (offset: Vec3): void => {
      const live = world();
      const id = live.store.nextId;
      live.groups = [...live.groups, { id, leader: id }];
      for (const index of [0, 1]) {
        addShip("viper", add(offset, vec(index * 2_000, 0, 0)), {
          role: "police",
          groupId: id,
          police: true,
        });
      }
    },
    /** An inert clean trader at `offset` from the player. */
    addTrader: (offset: Vec3): void => {
      addShip("cobra3-trader", offset, { role: "trader" });
    },
    wait: (ticks: number): void => {
      driver.advanceTicks(ticks);
    },
    /** Step a second at a time until `done`, at most `bound` ticks. */
    runUntil: (done: () => boolean, bound: number): void => {
      for (let tick = 0; tick < bound && !done(); tick += TICKS_PER_SECOND) {
        driver.advanceTicks(TICKS_PER_SECOND);
      }
      if (!done()) throw new Error(`not reached within ${bound} ticks`);
    },
    /** The fire key down for one tick. */
    fire: (): void => {
      input.keyDown("KeyA", false);
      driver.advanceTicks(1);
      input.keyUp("KeyA");
    },
    /**
     * Step idle to the first tick whose docking roll marks (`marks`) or not
     * the player, as the sim draws it for the live world and the system.
     */
    waitForRoll: (marks: boolean): void => {
      const { worldSeed } = world();
      const legalStatus = law().standing.legalStatus;
      const government = lave.system.government;
      let tick = state.tick;
      while (
        marksForFinesOnDocking({
          draw: dockFineDraw(worldSeed, tick),
          government,
          legalStatus,
        }) !== marks
      ) {
        tick += 1;
      }
      driver.advanceTicks(tick - state.tick);
      expect(state.tick).toBe(tick);
    },
    /** Shift+C on this tick; returns the record the docking saved. */
    dockByComputer: async (): Promise<unknown> => {
      stored = "";
      pressWithShift("KeyC");
      expect(state.mode).toBe("docked");
      return savedRecord();
    },
    /** Into the slot by hand; returns the record the docking saved. */
    dockByHand: async (): Promise<unknown> => {
      const geometry = laveDockGeometry();
      const slot = placeShipInPortFrame(lave.layout, geometry, {
        nosePastPlane: 90,
        rollFromMatched: 0,
        stationAngle: state.stationAngle,
      });
      state.position = slot.position;
      state.orientation = slot.orientation;
      state.speed = 0;
      state.dockArmed = true;
      stored = "";
      for (let tick = 0; tick < 10 && state.mode === "inFlight"; tick += 1) {
        driver.advanceTicks(1);
      }
      expect(state.mode).toBe("docked");
      return savedRecord();
    },
    /** The HUD's live message rows, oldest first. */
    hud: (): string[] =>
      messages
        .rows(state.flightTime, 10)
        .map(({ text }) => text)
        .filter((text) => text !== ""),
  };
}
