// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A launch with restricted cargo (LAW-07, D-07, D-03, plan 25-18), through the
 * real sim driver, sim, event router, station controller and save controller
 * over an in-memory store, from Lave's Home screen. The Launch button and the
 * key both push a launch onto `pending`, so a press here is that push.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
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
import type { Command } from "../../../src/sim/commands.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Cargo } from "../../../src/sim/economy/cargo.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import { CLOCK_START, initFlightState } from "../../../src/sim/flight/state.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { StationView } from "../../../src/ui/station.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { labelsFixture } from "../../helpers/labels.js";
import { laveFixture } from "../../helpers/lave.js";
import { saveAllowLists } from "../../helpers/save-builders.js";
import { stationRecordsOf } from "../../helpers/stations.js";

const SLAVES_WARNING =
  "Restricted cargo: Slaves (10 t). Launching will make your legal status Offender (10). Press again to launch.";

/** Past the launch pre-roll of 1.5 s, at 60 frames a second. */
const PRE_ROLL_FRAMES = 120;

describe("a launch with 10 t of slaves on the manual clock", () => {
  it("should ask on the first press, write no save and stay docked", () => {
    const player = session({ cargo: { slaves: 10 } });

    player.pressLaunch();

    expect(player.mode()).toBe("docked");
    expect(player.homeWarning()).toBe(SLAVES_WARNING);
    expect(player.saveAttempts()).toBe(0);
    expect(player.legalStatus()).toBe(0);
  });

  it("should launch on the second press as an offender of 10, with the hold in pods and the save before it clean", async () => {
    const player = session({ cargo: { slaves: 10 } });
    player.pressLaunch();

    player.pressLaunch();

    expect(player.mode()).not.toBe("docked");
    expect(player.launches()).toBe(1);
    expect(player.legalStatus()).toBe(10);
    expect(player.hold()).toEqual(
      Array.from({ length: 10 }, () => ({ commodity: "slaves", amount: 1 })),
    );
    expect(await player.saves()).toEqual([
      expect.objectContaining({ mode: "docked", legalStatus: 0 }),
    ]);
  });

  it("should launch at once when the status would not rise: 10 with 1 t of narcotics", () => {
    const player = session({ cargo: { narcotics: 1 }, legalStatus: 10 });

    player.pressLaunch();

    expect(player.launches()).toBe(1);
    expect(player.legalStatus()).toBe(10);
  });

  it("should launch at once with a hold of legal goods, and leave the status clean", () => {
    const player = session({ cargo: { food: 5 } });

    player.pressLaunch();

    expect(player.launches()).toBe(1);
    expect(player.legalStatus()).toBe(0);
  });

  it.each([
    { legalStatus: 1, cargo: { slaves: 4 }, word: "Offender (5)", after: 5 },
    {
      legalStatus: 45,
      cargo: { slaves: 10 },
      word: "Offender (47)",
      after: 47,
    },
    {
      legalStatus: 45,
      cargo: { slaves: 18 },
      word: "Fugitive (63)",
      after: 63,
    },
  ])(
    "should name $word for a status of $legalStatus and launch at it",
    ({ legalStatus, cargo, word, after }) => {
      const player = session({ cargo, legalStatus });

      player.pressLaunch();
      expect(player.homeWarning()).toContain(
        `Launching will make your legal status ${word}.`,
      );
      player.pressLaunch();

      expect(player.launches()).toBe(1);
      expect(player.legalStatus()).toBe(after);
    },
  );
});

describe("a launch with 10 t of slaves on the real-time clock", () => {
  it("should start the pre-roll on the second press, and launch once without another question", async () => {
    const player = session({ cargo: { slaves: 10 }, realTime: true });

    player.pressLaunch();
    expect(player.homeWarning()).toBe(SLAVES_WARNING);
    expect(player.preRolling()).toBe(false);
    expect(player.saveAttempts()).toBe(0);

    player.pressLaunch();
    expect(player.preRolling()).toBe(true);
    expect(player.warningsShown()).toBe(1);

    // A third press while the pre-roll runs asks nothing and launches nothing more.
    player.pressLaunch();
    expect(player.currentWarning()).toBe("");
    expect(player.warningsShown()).toBe(1);

    player.frames(PRE_ROLL_FRAMES);
    expect(player.mode()).not.toBe("docked");
    expect(player.launches()).toBe(1);
    expect(player.legalStatus()).toBe(10);
    expect(await player.saves()).toEqual([
      expect.objectContaining({ mode: "docked", legalStatus: 0 }),
    ]);
  });
});

// Helpers

const lave = laveFixture();
const COMMODITIES = commoditiesFixture();
const EQUIPMENT = parseEquipment(
  JSON.parse(readFileSync("src/content/generated/equipment.json", "utf8")),
);
const COMMS = parseComms(
  JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
);

interface SessionOptions {
  readonly cargo: Cargo;
  readonly legalStatus?: number;
  /** The real-time clock with its pre-roll; the manual clock when absent. */
  readonly realTime?: boolean;
}

/** A player docked at Lave on Home, with `cargo` in the hold. */
function session(options: SessionOptions) {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "valid",
    saveSkipReason: "",
  });
  const combat = createPlayerCombatState();
  combat.standing.legalStatus = options.legalStatus ?? 0;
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
    profile: { ...profile, cargo: { ...profile.cargo, ...options.cargo } },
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
    comms: COMMS,
    dockGeometry: laveDockGeometry(),
  } satisfies Partial<typeof ctx.core>);
  const realTime = options.realTime === true;
  ctx.runtime.testFlags = parseTestFlags(
    realTime ? "" : "?test=1&clock=manual",
  );
  ctx.runtime.loop = createGameLoop();
  ctx.runtime.input = createInputState(
    createBindingMap(),
  ) as KeyboardInputSource;

  const none = (): void => undefined;
  const stored: string[] = [];
  let view: StationView | undefined;
  let launches = 0;
  let warningsShown = 0;
  const pending: Command[] = [];
  const messages = createMessageQueue();
  const station = createStationController(ctx, {
    docked: {
      setFuel: none,
      render: (next) => {
        view = next;
      },
    },
    pending,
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
        read: () => Promise.resolve({ kind: "ok", raw: stored.at(-1) ?? "" }),
        write: (json, revision) => {
          stored.push(json);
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
  const launchSequence = realTime
    ? createLaunchSequence()
    : createLaunchSequence(() => 0);
  const stationFlow = createStationFlow(ctx, {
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
  });
  const router = createEventRouter(ctx, {
    stationFlow: (event) => {
      if (event.kind === "launched") launches += 1;
      stationFlow(event);
    },
    damageFlow: none,
    hudMessages: none,
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  const driver = createSimDriver(ctx, {
    pending,
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence,
    router,
    messages,
    equipmentSet: () => new Set<string>(),
    targetSystem: () => undefined,
    autosave: save.autosave,
    onPreRollStart: none,
    // Home is not redrawn each frame: the warning needs its own render.
    onLaunchWarning: () => {
      warningsShown += 1;
      station.renderStation();
    },
    markHookMutation: none,
  });
  station.renderStation();

  const frames = (count: number): void => {
    for (let frame = 0; frame < count; frame += 1) {
      driver.advanceFrame(1 / 60);
    }
  };
  const law = () => {
    if (ctx.core.combat === undefined) throw new Error("no combat state");
    return ctx.core.combat;
  };
  return {
    /** The Launch button or the key: a launch on `pending`, then one frame. */
    pressLaunch: (): void => {
      pending.push({ kind: "launch" });
      if (realTime) frames(1);
      else driver.advanceTicks(1);
    },
    frames,
    mode: () => ctx.core.state?.mode,
    preRolling: () => launchSequence.preRolling,
    launches: () => launches,
    warningsShown: () => warningsShown,
    legalStatus: () => law().standing.legalStatus,
    hold: () => law().hold,
    saveAttempts: () => ctx.save.saveAttempts,
    /** The warning as Home last showed it, without a new render. */
    homeWarning: (): string => {
      if (view?.home === undefined) throw new Error("no Home screen");
      return view.home.launchWarning;
    },
    /** The warning Home would show if it were drawn now. */
    currentWarning: (): string => {
      station.renderStation();
      if (view?.home === undefined) throw new Error("no Home screen");
      return view.home.launchWarning;
    },
    /** Every record written so far, once the writes have landed. */
    saves: async (): Promise<unknown[]> => {
      await vi.waitFor(() => {
        expect(stored.length).toBeGreaterThan(0);
      });
      return stored.map((json) => JSON.parse(json) as unknown);
    },
  };
}
