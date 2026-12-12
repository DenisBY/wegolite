// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * From a change of the player's legal status to the HUD line that names it
 * (LAW-01, D-03, plan 25-05): the real sim driver, sim, router, message queue,
 * station flow, hyperspace arrival and save controller on the manual clock.
 * Every session starts with a Load of a docked save, so its standing is one the
 * player already knows; a session in flight then starts through the flight-start
 * seam, as a `?test=1&flight=` Continue does (Phase 26.1, D-14), because no save
 * holds a flight any more (D-01).
 *
 * The world's AI registry is replaced by the test's script (the
 * `player-law-view.test.ts` pattern), so a patrol marks the player through the
 * ship control at a tick of the test's choice.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
  createHyperspaceFlow,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import {
  applyFlightStart,
  loadFlightStartHold,
} from "../../../src/app/session/flight-start.js";
import { createHyperspaceController } from "../../../src/app/session/hyperspace-controller.js";
import { createSaveController } from "../../../src/app/session/save-controller.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import { parseTestFlags } from "../../../src/app/session/test-flags.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import type { StationSpec, System } from "../../../src/content/types.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { createInputState } from "../../../src/input/keyboard.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { snapshotForSave } from "../../../src/persistence/autosave.js";
import {
  commodityAllowLists,
  encodeSave,
} from "../../../src/persistence/save.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import type { AiContext, AiModule } from "../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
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
import type { FlightMode, FlightState } from "../../../src/sim/flight/state.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import { DT } from "../../../src/sim/time.js";
import type { ScriptOffence } from "../../../src/sim/world/control.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { deriveSystemLayout } from "../../../src/sim/world/layout.js";
import { spawnEntity } from "../../../src/sim/world/world.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { labelsFixture } from "../../helpers/labels.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import { saveAllowLists } from "../../helpers/save-builders.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import { stationRecordsOf } from "../../helpers/stations.js";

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
  it("should name the new word once for 4 s when a patrol marks the player", async () => {
    const flight = await inFlight();

    flight.mark("seenByPolice");

    expect(flight.legalStatus()).toBe(7);
    expect(flight.changes()).toEqual([{ from: "clean", to: "offender" }]);
    expect(flight.hud()).toEqual(["Legal status: Offender"]);
    flight.wait(3.9);
    expect(flight.hud()).toEqual(["Legal status: Offender"]);
    flight.wait(0.2);
    expect(flight.hud()).toEqual([]);
  });

  it("should say nothing when only the number changes", async () => {
    const flight = await inFlight({ legalStatus: 7 });

    flight.mark("attackedPolice");

    expect(flight.legalStatus()).toBe(15);
    expect(flight.changes()).toEqual([]);
    expect(flight.hud()).toEqual([]);
  });

  it("should name the fugitive after the kill of a police ship", async () => {
    const flight = await inFlight({ legalStatus: 15 });

    flight.shootPolice();

    expect(flight.legalStatus()).toBe(79);
    expect(flight.changes()).toEqual([{ from: "offender", to: "fugitive" }]);
    expect(flight.hud()).toEqual(["Legal status: Fugitive"]);
  });

  it("should report two marks of one tick as one change, after the tick's other events", async () => {
    const flight = await inFlight();

    const events = flight.shootPolice("seenByPolice");

    expect(flight.legalStatus()).toBe(71);
    expect(flight.changes()).toEqual([{ from: "clean", to: "fugitive" }]);
    expect(events.map(({ kind }) => kind)).toContain("shipDestroyed");
    expect(events.at(-1)?.kind).toBe("legalStatusChanged");
    expect(flight.hud()).toEqual(["Legal status: Fugitive"]);
  });

  it("should name a word the player falls back to", async () => {
    const flight = await inFlight({ legalStatus: 52 });

    flight.patrolDoes((ctx) => {
      ctx.ctl.reduceOffence(ctx.self, PLAYER_ID);
    });

    expect(flight.legalStatus()).toBe(42);
    expect(flight.hud()).toEqual(["Legal status: Offender"]);
  });

  it.each(["docked", "launching", "dead"] as const)(
    "should show nothing while %s",
    async (mode) => {
      const flight = await inFlight();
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

describe("the status line after a launch (D-03)", () => {
  it("should name a word that changed while docked once, after the flight hint", async () => {
    const station = await docked({ legalStatus: 10 });
    station.setLegalStatus(0);
    station.wait(0.5);
    expect(station.hud()).toEqual([]);

    station.launch();

    expect(station.hud().slice(-2)).toEqual([
      "Arrows pitch and roll · W and S change speed",
      "Legal status: Clean",
    ]);
    station.wait(8);
    expect(station.hud()).toEqual([]);
  });

  it("should say nothing when the word changed and changed back while docked", async () => {
    const station = await docked({ legalStatus: 10 });
    station.setLegalStatus(0);
    station.wait(0.5);
    station.setLegalStatus(7);
    station.wait(0.5);

    station.launch();

    expect(station.statusLines()).toEqual([]);
  });

  it("should name a word that changed in the launch tunnel when flight begins", async () => {
    const station = await docked();

    station.launch(() => {
      station.setLegalStatus(7);
    });

    expect(station.statusLines()).toEqual(["Legal status: Offender"]);
  });
});

describe("the status line at a hyperspace arrival (D-03)", () => {
  it.each([
    { before: 1, after: 0, line: "Legal status: Clean" },
    { before: 64, after: 32, line: "Legal status: Offender" },
  ])(
    "should follow the arrival message when $before becomes $after",
    async ({ before, after, line }) => {
      const flight = await inFlight({ legalStatus: before });

      flight.jumpToDiso();

      expect(flight.legalStatus()).toBe(after);
      expect(flight.hud().slice(-2)).toEqual(["Arrived at Diso", line]);
      expect(flight.statusLines()).toEqual([line]);
    },
  );

  it("should say nothing when the halved number keeps its word", async () => {
    const flight = await inFlight({ legalStatus: 8 });

    flight.jumpToDiso();

    expect(flight.legalStatus()).toBe(4);
    expect(flight.hud().at(-1)).toBe("Arrived at Diso");
    expect(flight.statusLines()).toEqual([]);
  });
});

describe("the save slot across a hyperspace arrival (Phase 26.1, D-01)", () => {
  it("should be written by a launch, as a control", async () => {
    const station = await docked();
    const before = station.slot();

    station.launch();

    expect(station.slot().attempts).toBe(before.attempts + 1);
    expect(station.slot().writes).toBe(before.writes + 1);
  });

  it("should not be touched by the jump or the arrival", async () => {
    const flight = await inFlight({ legalStatus: 1 });
    const before = flight.slot();

    flight.jumpToDiso();
    flight.wait(1);

    expect(flight.slot()).toEqual(before);
  });
});

describe("the status line after a Load (D-03)", () => {
  it.each([0, 7, 64])(
    "should say nothing about a loaded status of %i, then or at the next launch",
    async (legalStatus) => {
      const flight = await inFlight({ legalStatus });
      flight.wait(1);
      expect(flight.hud()).toEqual([]);

      const station = await docked({ legalStatus });
      station.launch();
      expect(station.statusLines()).toEqual([]);
    },
  );

  it("should name the next word that differs from the loaded one", async () => {
    const flight = await inFlight({ legalStatus: 7 });
    await flight.load({ legalStatus: 0 });

    flight.mark("seenByPolice");

    expect(flight.hud()).toEqual(["Legal status: Offender"]);
  });
});

describe("the standing in a save (LAW-08)", () => {
  it("should hold the tally and the mark of one police kill together in the dock's save", async () => {
    const flight = await inFlight({ legalStatus: 15, kills: 3 });
    flight.shootPolice();

    const record = await flight.dock();

    expect(record).toMatchObject({
      mode: "docked",
      legalStatus: 79,
      kills: 4,
    });
  });

  it("should be the same after a second save and a docked load", async () => {
    const station = await docked({ legalStatus: 79, kills: 300 });
    const first = await station.save();

    await station.reload();
    const second = await station.save();
    await station.reload();
    const third = await station.save();

    expect(first).toMatchObject({ legalStatus: 79, kills: 300 });
    expect(second).toEqual(first);
    expect(third).toEqual(first);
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
const DISO = GALAXY.find(({ name }) => name === "Diso");

interface Standing {
  readonly legalStatus?: number;
  readonly kills?: number;
}

/** A docked save at Lave of a player with `standing`, bound for Diso. */
function saveOf(state: FlightState, standing: Standing): string {
  const combat = createPlayerCombatState();
  Object.assign(combat.standing, standing);
  return encodeSave(
    snapshotForSave(
      state,
      newProfile(),
      lave.system,
      { key: "coriolis-station" },
      MARKET,
      COMMODITIES,
      { epoch: 0, anchorNextEntityId: undefined },
      combat,
      DISO?.id,
    ),
  );
}

/** A session loaded docked at Lave. */
async function docked(standing: Standing = {}) {
  const session = createSession();
  await session.loadRaw(saveOf(initFlightState(lave.layout), standing));
  return session;
}

/**
 * A session loaded docked at Lave and started in free flight far from
 * everything through the flight-start seam, with a patrol 20 km above the
 * player.
 */
async function inFlight(standing: Standing = {}) {
  const session = createSession();
  const load = async (next: Standing): Promise<void> => {
    await session.loadRaw(saveOf(initFlightState(lave.layout), next));
    session.startFlightFar();
    session.spawnPatrol();
  };
  await load(standing);
  return { ...session, load };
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
  const bindings = createBindingMap();
  ctx.runtime.bindings = bindings;
  const input = createInputState(bindings);
  ctx.runtime.input = input as KeyboardInputSource;

  const none = (): void => undefined;
  const messages = createMessageQueue();
  const galaxyById = new Map(GALAXY.map((entry) => [entry.id, entry]));

  let stored = "";
  const saveController = createSaveController(ctx, {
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
        equipment: new Set<string>(),
        systems: new Set(galaxyById.keys()),
        stations: new Set(["coriolis-station"]),
        ...commodityAllowLists(COMMODITIES),
      }),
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
    syncEconomyProbe: none,
    bindTestHook: none,
  });

  let entered: { system: System; stationDef: StationSpec } | undefined;
  const hyperspace = createHyperspaceController(ctx, {
    scenes: {
      enterSystem: (system, stationDef) => {
        entered = { system, stationDef };
        return {} as NonNullable<typeof ctx.core.scene>;
      },
      layout: () =>
        entered && deriveSystemLayout(entered.system, entered.stationDef),
    },
    galaxyById,
    messages,
    faults: undefined,
    showBootFailure: none,
    publishFailure: none,
    syncEconomyProbe: none,
    closeFlightStatus: none,
    closeChart: none,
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
      commitProfile: () => true,
      persistSettings: none,
      ensureSelection: none,
      renderStation: none,
      autosave: saveController.autosave,
      closeChart: none,
      closeFlightStatus: none,
    }),
    damageFlow: none,
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: none,
    hyperspaceFlow: createHyperspaceFlow(ctx, {
      messages,
      refusalCopy: hyperspace.refusalCopy,
      handleHyperspaceJumped: hyperspace.handleHyperspaceJumped,
      prefetchStation: none,
    }),
  });
  const seen: SimEvent[] = [];
  const router = {
    dispatch: (event: SimEvent): void => {
      seen.push(event);
      real.dispatch(event);
    },
  };
  const pending: Command[] = [];
  const driver = createSimDriver(ctx, {
    pending,
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence,
    router,
    messages,
    equipmentSet: () => new Set<string>(),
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
   * `seconds` of game time, at least a tick, and then one frame. A message's
   * time starts with the first frame that draws it.
   */
  const wait = (seconds: number): void => {
    driver.advanceTicks(Math.max(1, Math.round(seconds / DT)));
    hud();
  };
  const waitUntil = (done: () => boolean): void => {
    for (let tick = 0; tick < 30 / DT && !done(); tick += 1) wait(DT);
    if (!done()) throw new Error("not reached within 30 s");
  };

  /** A police Viper with one point of energy at `offset` from the player. */
  const spawnViper = (offset: Vec3, init: Partial<SpawnInit> = {}): void => {
    const world = ctx.core.worldLifecycle?.world;
    if (world === undefined) throw new Error("no world");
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
      state().tick,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  };

  /** One tick in which the patrol thinks `think`; returns the tick's events. */
  const patrolDoes = (think: Think): SimEvent[] => {
    const before = seen.length;
    patrol.think = think;
    wait(DT);
    patrol.think = none;
    return seen.slice(before);
  };
  const marksFor =
    (offence: ScriptOffence): Think =>
    (ai) => {
      ai.ctl.markOffender(ai.self, PLAYER_ID, offence);
    };

  const reload = async (): Promise<void> => {
    ctx.save.saveScreenOpen = true;
    await saveController.loadFromSave();
    if (ctx.save.saveScreenOpen) throw new Error("the Load was refused");
  };
  return {
    /** Load the last save. */
    reload,
    loadRaw: async (raw: string): Promise<void> => {
      stored = raw;
      await reload();
    },
    /** Save now and return the record. */
    save: async (): Promise<unknown> => {
      stored = "";
      saveController.autosave();
      await vi.waitFor(() => {
        expect(stored).not.toBe("");
      });
      return JSON.parse(stored) as unknown;
    },
    /**
     * Start the loaded docked session in free flight at `FAR`, at rest, as
     * the seam does on a `?test=1&flight=` Continue (start-session.ts): the
     * pose, the world resumed without a bump, the hold loaded into pods and
     * the flight input context.
     */
    startFlightFar: (): void => {
      applyFlightStart(
        state(),
        ctx.core.worldLifecycle,
        ctx.core.marketSeed ?? MARKET.seed,
        {
          position: [FAR.x, FAR.y, FAR.z],
          orientation: [1, 0, 0, 0],
          speed: 0,
        },
      );
      ctx.core.profile = loadFlightStartHold(
        ctx.core.profile,
        ctx.core.combat,
        ctx.core.commodities,
      );
      input.setContext("flight");
    },
    /**
     * Dock as the sim does: the state turns docked and the router routes the
     * docked event, whose subscriber writes the dock autosave. Returns that
     * save's record.
     */
    dock: async (): Promise<unknown> => {
      stored = "";
      state().mode = "docked";
      router.dispatch({ kind: "docked", via: "manual", clockDelta: 0 });
      await vi.waitFor(() => {
        expect(stored).not.toBe("");
      });
      return JSON.parse(stored) as unknown;
    },
    spawnPatrol: (): void => {
      patrol.think = none;
      spawnViper(vec(0, 20_000, 0), {
        ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
      });
    },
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
    /** Launch and fly out; `during` runs once inside the launch tunnel. */
    launch: (during: () => void = none): void => {
      pending.push({ kind: "launch" });
      waitUntil(() => state().mode === "launching");
      during();
      waitUntil(() => state().mode === "inFlight");
    },
    /** Press H and wait for the arrival. */
    jumpToDiso: (): void => {
      input.keyDown("KeyH", false);
      wait(DT);
      input.keyUp("KeyH");
      waitUntil(() => ctx.core.system === DISO);
    },
    wait,
    /**
     * The save producers' attempt and write counters and the stored bytes:
     * every producer counts an attempt before any guard, and every queued
     * write counts at once.
     */
    slot: () => ({
      attempts: ctx.save.saveAttempts,
      writes: ctx.save.saveWrites,
      raw: stored,
    }),
    dispatch: router.dispatch,
    setMode: (mode: FlightMode): void => {
      state().mode = mode;
    },
    setLegalStatus: (status: number): void => {
      combat().standing.legalStatus = status;
    },
    legalStatus: (): number => combat().standing.legalStatus,
    /** Every `legalStatusChanged` so far. */
    changes: () =>
      seen.flatMap((event) =>
        event.kind === "legalStatusChanged"
          ? [{ from: event.from, to: event.to }]
          : [],
      ),
    hud,
    /** The status lines among the rows. */
    statusLines: (): string[] =>
      hud().filter((text) => text.startsWith("Legal status")),
  };
}
