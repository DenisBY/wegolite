// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The fine of a docking (LAW-02, D-05, D-06, plan 25-08), from the police's
 * mark to the docking save: the real event router, station controller and save
 * controller over an in-memory store. The test sets the mark that police set
 * in flight.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import { createSaveController } from "../../../src/app/session/save-controller.js";
import { createStationController } from "../../../src/app/session/station-controller.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { parseEquipment } from "../../../src/content/equipment.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { commodityAllowLists } from "../../../src/persistence/save.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { CLOCK_START, initFlightState } from "../../../src/sim/flight/state.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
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
        mode: "docked",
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

// Helpers

const lave = laveFixture();
const COMMODITIES = commoditiesFixture();
const EQUIPMENT = parseEquipment(
  JSON.parse(readFileSync("src/content/generated/equipment.json", "utf8")),
);

interface SessionOptions {
  readonly legalStatus: number;
  /** In decicredits. */
  readonly credits: number;
  /** Lave's own government, 3, when absent. */
  readonly government?: number;
  readonly refusePayment?: boolean;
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
  const market = generateMarket(
    lave.system,
    COMMODITIES,
    marketSeedForSystem(lave.system.id),
  );
  Object.assign(ctx.core, {
    // A whole second, because a save floors the clock.
    state: { ...initFlightState(lave.layout), clockSeconds: CLOCK_START },
    combat,
    profile: { ...newProfile(), credits: options.credits },
    worldLifecycle: createWorldLifecycle({ traffic: false }),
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
    dockGeometry: laveDockGeometry(),
  } satisfies Partial<typeof ctx.core>);
  ctx.runtime.loop = createGameLoop();
  ctx.runtime.input = createInputState(
    createBindingMap(),
  ) as KeyboardInputSource;

  const none = (): void => undefined;
  let stored = "";
  const messages = { enqueue: none, clear: none };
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
    syncEconomyProbe: none,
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
  };
}
