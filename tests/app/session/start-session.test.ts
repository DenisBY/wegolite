// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The session lifecycle's scene swap, listeners and teardown (Phase 8, D-12
 * step 9, plan 08-12; review 10b4108 L301, L303 and Round 2 review 820a435
 * L389, L477).
 *
 * Node only, no DOM: a real Lave `FlightState` and layout, and recording
 * doubles for every collaborator. `window`, `requestAnimationFrame` and
 * `cancelAnimationFrame` are stubbed per test with `vi.stubGlobal`. The
 * teardown list below is written out literally from the pre-move `dispose()`
 * (the "Lifecycle order" the plan's SUMMARY records), never derived from
 * running the code under test.
 */

import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import type { ClearOutcome } from "../../../src/app/session/save-controller.js";
import {
  SESSION_CONTENT_LOADERS,
  createSessionLifecycle,
  loadSessionContent,
  resolveStartTarget,
} from "../../../src/app/session/start-session.js";
import type {
  LifecycleDeps,
  SessionContentLoaders,
} from "../../../src/app/session/start-session.js";
import type { StartOptions } from "../../../src/app/game-session.js";
import type { SystemScene } from "../../../src/render/system-scene.js";
import {
  createPlayerCombatState,
  isPristineCombat,
} from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import type { Market } from "../../../src/sim/economy/market.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { vec } from "../../../src/sim/math.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import type { StationSpec, System } from "../../../src/content/types.js";
import { restoreFromSave } from "../../../src/persistence/autosave.js";
import { encodeSave, parseSave } from "../../../src/persistence/save.js";
import { deriveSystemLayout } from "../../../src/sim/world/layout.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  canonicalMarketOf,
  saveAllowLists,
  saveInputs,
} from "../../helpers/save-builders.js";
import { sessionSourceFiles } from "../../helpers/session-source.js";
import { dockGeometryOf, stationSpecOf } from "../../helpers/stations.js";
import { loadStationRecords } from "../../../src/app/session/station-install.js";
import { STATION_KINDS } from "../../../src/content/stations.js";
import type { StationKind } from "../../../src/content/stations.js";

// The boot cannot run to its end in Node (it builds the HUD and the input
// source), so the Continue case below cuts it right after the station install
// by making the restore throw. Every other test passes straight through.
vi.mock("../../../src/persistence/autosave.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/persistence/autosave.js")
    >();
  return { ...actual, restoreFromSave: vi.fn(actual.restoreFromSave) };
});

// The O8 case makes the station records fail to load once; every other test
// passes straight through to the real loader.
vi.mock(
  "../../../src/app/session/station-install.js",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../../src/app/session/station-install.js")
      >();
    return { ...actual, loadStationRecords: vi.fn(actual.loadStationRecords) };
  },
);

const lave = laveFixture();

/** A galaxy-0 system by name (the committed content, read once). */
const galaxyZero = JSON.parse(
  readFileSync("src/content/generated/systems/g0.json", "utf8"),
) as System[];
function systemNamed(name: string): System {
  const found = galaxyZero.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`no system named ${name}`);
  return found;
}

interface Harness {
  readonly ctx: SessionState;
  readonly lifecycle: ReturnType<typeof createSessionLifecycle>;
  readonly log: string[];
  readonly pending: Command[];
  readonly uiController: AbortController;
  readonly deps: LifecycleDeps;
  /** The layout and scene the scenes double hands out next. */
  readonly next: { scene: SystemScene; layout: SystemLayout };
  readonly onSubpanelKeyDown: (event: KeyboardEvent) => void;
  /** The launch sequence double (quick 261118-os8): pre-roll and skip gate. */
  readonly launch: {
    preRolling: boolean;
    seen: boolean;
    readonly skips: number[];
  };
}

/** A recording double for one disposable collaborator. */
function disposable(log: string[], name: string): { dispose: () => void } {
  return {
    dispose: () => {
      log.push(`${name}.dispose`);
    },
  };
}

/**
 * A lifecycle over a docked Lave session with every collaborator a recording
 * double. Only the fields `performSwap`, `swapSystem`, the two listeners and
 * `dispose` touch carry a real double; the rest of the deps are never reached
 * and are filled by the cast.
 */
function harness(): Harness {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = initFlightState(lave.layout);
  ctx.core.layout = lave.layout;
  ctx.core.config = lave.config;
  ctx.core.stationDef = lave.stationDef;

  const log: string[] = [];
  const pending: Command[] = [];
  const uiController = new AbortController();
  uiController.signal.addEventListener("abort", () => {
    log.push("uiController.abort");
  });
  const next = {
    scene: { name: "next scene" } as unknown as SystemScene,
    layout: { ...lave.layout },
  };
  const onSubpanelKeyDown = vi.fn();
  // The existing launch cases read a seen launch; the pre-roll cases flip it.
  const launch = { preRolling: false, seen: true, skips: [] as number[] };

  const deps = {
    assets: disposable(log, "assets"),
    scenes: {
      enterSystem: () => {
        log.push("scenes.enterSystem");
        return next.scene;
      },
      layout: () => next.layout,
      disposeSystem: () => {
        log.push("scenes.disposeSystem");
      },
      dispose: () => {
        log.push("scenes.dispose");
      },
    },
    title: disposable(log, "title"),
    docked: disposable(log, "docked"),
    saveBoot: { store: disposable(log, "store") },
    pending,
    launchSequence: {
      canSkip: () => launch.seen,
      markSeen: () => undefined,
      get preRolling() {
        return launch.preRolling;
      },
      skipPreRoll: () => {
        launch.skips.push(1);
      },
    },
    uiController,
    redrawGate: {
      request: () => {
        log.push("redrawGate.request");
      },
    },
    renderFrame: (alpha: number) => {
      log.push(`renderFrame ${String(alpha)}`);
    },
    probePublisher: {
      withdrawProbe: () => {
        // Recorded with the state at call time: the state is already dropped.
        log.push(
          `withdrawProbe stateDropped=${String(ctx.core.state === undefined)}`,
        );
      },
    },
    onSubpanelKeyDown,
  } as unknown as LifecycleDeps;

  const lifecycle = createSessionLifecycle(ctx, deps);
  return {
    ctx,
    lifecycle,
    log,
    pending,
    uiController,
    deps,
    next,
    onSubpanelKeyDown,
    launch,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("performSwap", () => {
  it("installs the new scene, re-reads the layout from the scene manager and clears the camera history", () => {
    const { ctx, lifecycle, next } = harness();
    const previousLayout = ctx.core.layout;
    ctx.core.previousCameraWorld = vec(1, 2, 3);

    lifecycle.performSwap();

    expect(ctx.core.scene).toBe(next.scene);
    expect(ctx.core.layout).toBe(next.layout);
    expect(ctx.core.layout).not.toBe(previousLayout);
    expect(ctx.core.previousCameraWorld).toBeUndefined();
  });

  it("rebuilds the scene with the current system's station: the Icosahedron spec at Zaonce (Phase 22.1)", () => {
    const { ctx, lifecycle, deps } = harness();
    const zaonceSystem = systemNamed("Zaonce");
    ctx.core.system = zaonceSystem;
    ctx.core.stationDef = stationSpecOf("icosahedron");
    const seen: { system: System; spec: StationSpec }[] = [];
    (
      deps.scenes as {
        enterSystem: (system: System, spec: StationSpec) => SystemScene;
      }
    ).enterSystem = (system, spec) => {
      seen.push({ system, spec });
      return { name: "scene" } as unknown as SystemScene;
    };

    lifecycle.performSwap();

    expect(seen).toEqual([
      { system: zaonceSystem, spec: stationSpecOf("icosahedron") },
    ]);
  });

  it("keeps the current layout when the scene manager reports none", () => {
    const { ctx, lifecycle, deps } = harness();
    const previousLayout = ctx.core.layout;
    (deps.scenes as { layout: () => undefined }).layout = () => undefined;

    lifecycle.performSwap();

    expect(ctx.core.layout).toBe(previousLayout);
  });

  it("changes nothing without a flight state", () => {
    const { ctx, lifecycle, log } = harness();
    ctx.core.state = undefined;
    ctx.core.previousCameraWorld = vec(1, 2, 3);

    lifecycle.performSwap();

    expect(log).toEqual([]);
    expect(ctx.core.scene).toBeUndefined();
    expect(ctx.core.previousCameraWorld).toEqual(vec(1, 2, 3));
  });

  it("changes nothing without a station definition", () => {
    const { ctx, lifecycle, log } = harness();
    ctx.core.stationDef = undefined;

    lifecycle.performSwap();

    expect(log).toEqual([]);
    expect(ctx.core.scene).toBeUndefined();
  });
});

describe("disposeSystem", () => {
  it("disposes the system scene, drops the scene reference and the camera history", () => {
    const { ctx, lifecycle, log } = harness();
    ctx.core.scene = { name: "live" } as unknown as SystemScene;
    ctx.core.previousCameraWorld = vec(1, 2, 3);

    lifecycle.disposeSystem();

    expect(log).toEqual(["scenes.disposeSystem"]);
    expect(ctx.core.scene).toBeUndefined();
    expect(ctx.core.previousCameraWorld).toBeUndefined();
  });
});

describe("swapSystem", () => {
  function stubFrames(): {
    readonly callbacks: FrameRequestCallback[];
    readonly cancelled: number[];
  } {
    const callbacks: FrameRequestCallback[] = [];
    const cancelled: number[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callbacks.push(callback);
      return 40 + callbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      cancelled.push(id);
    });
    return { callbacks, cancelled };
  }

  it("swaps, draws, waits one real frame, then draws again", async () => {
    const { callbacks } = stubFrames();
    const { ctx, lifecycle, log } = harness();

    const swapping = lifecycle.swapSystem();
    expect(log).toEqual(["scenes.enterSystem", "renderFrame 0"]);
    expect(callbacks).toHaveLength(1);
    expect(ctx.runtime.swapRafId).toBe(41);

    callbacks[0]?.(0);
    await swapping;

    expect(log).toEqual([
      "scenes.enterSystem",
      "renderFrame 0",
      "renderFrame 0",
    ]);
    expect(ctx.runtime.swapRafId).toBe(0);
  });

  it("does nothing without a flight state", async () => {
    const { callbacks } = stubFrames();
    const { ctx, lifecycle, log } = harness();
    ctx.core.state = undefined;

    await lifecycle.swapSystem();

    expect(log).toEqual([]);
    expect(callbacks).toHaveLength(0);
  });

  it("is cancelled by dispose before its frame fires: no second draw into a torn-down session", async () => {
    const { callbacks, cancelled } = stubFrames();
    const { ctx, lifecycle, log } = harness();

    const swapping = lifecycle.swapSystem();
    expect(callbacks).toHaveLength(1);
    lifecycle.dispose();

    // dispose cancelled the pending settlement frame and released the wait.
    expect(cancelled).toEqual([41]);
    expect(ctx.runtime.swapRafId).toBe(0);
    await swapping;

    // Even a callback the platform still delivers draws nothing.
    callbacks[0]?.(0);
    const draws = log.filter((entry) => entry.startsWith("renderFrame"));
    expect(draws).toEqual(["renderFrame 0"]);
  });
});

describe("the window keydown listeners", () => {
  function stubWindow(): {
    readonly calls: {
      readonly type: string;
      readonly listener: (event: KeyboardEvent) => void;
      readonly options: AddEventListenerOptions;
    }[];
  } {
    const calls: {
      type: string;
      listener: (event: KeyboardEvent) => void;
      options: AddEventListenerOptions;
    }[] = [];
    vi.stubGlobal("window", {
      addEventListener: (
        type: string,
        listener: (event: KeyboardEvent) => void,
        options: AddEventListenerOptions,
      ) => {
        calls.push({ type, listener, options });
      },
    });
    return { calls };
  }

  it("builds in Node without a window and registers nothing", () => {
    expect(typeof window).toBe("undefined");
    expect(() => harness()).not.toThrow();
  });

  it("registers exactly two capture keydown listeners on the session signal, sub-panel first", () => {
    const { calls } = stubWindow();
    const { uiController, onSubpanelKeyDown } = harness();

    expect(calls.map((call) => call.type)).toEqual(["keydown", "keydown"]);
    expect(calls[0]?.listener).toBe(onSubpanelKeyDown);
    expect(calls[1]?.listener).not.toBe(onSubpanelKeyDown);
    for (const call of calls) {
      expect(call.options.capture).toBe(true);
      expect(call.options.signal).toBe(uiController.signal);
    }
  });

  function keyEvent(
    overrides: Partial<Record<string, boolean>> = {},
  ): KeyboardEvent & { readonly prevented: () => boolean } {
    let prevented = false;
    return {
      repeat: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      ...overrides,
      preventDefault: () => {
        prevented = true;
      },
      prevented: () => prevented,
    } as unknown as KeyboardEvent & { readonly prevented: () => boolean };
  }

  it("the launch listener queues skipLaunch only while launching, unpaused and not a repeat", () => {
    const { calls } = stubWindow();
    const { ctx, pending } = harness();
    const onLaunchKeyDown = calls[1]?.listener;
    expect(onLaunchKeyDown).toBeDefined();
    if (ctx.core.state === undefined) throw new Error("no state");

    // Docked: ignored.
    const docked = keyEvent();
    onLaunchKeyDown?.(docked);
    expect(pending).toEqual([]);
    expect(docked.prevented()).toBe(false);

    ctx.core.state.mode = "launching";
    const accepted = keyEvent();
    onLaunchKeyDown?.(accepted);
    expect(pending).toEqual([{ kind: "skipLaunch" }]);
    expect(accepted.prevented()).toBe(true);

    pending.length = 0;
    onLaunchKeyDown?.(keyEvent({ repeat: true }));
    onLaunchKeyDown?.(keyEvent({ ctrlKey: true }));
    onLaunchKeyDown?.(keyEvent({ metaKey: true }));
    onLaunchKeyDown?.(keyEvent({ altKey: true }));
    ctx.runtime.paused = true;
    onLaunchKeyDown?.(keyEvent());
    expect(pending).toEqual([]);
  });

  it("the launch listener skips the pre-roll after the first viewing, and pushes nothing (quick 261118-os8)", () => {
    const { calls } = stubWindow();
    const { ctx, pending, launch } = harness();
    const onLaunchKeyDown = calls[1]?.listener;
    if (ctx.core.state === undefined) throw new Error("no state");
    expect(ctx.core.state.mode).toBe("docked");
    launch.preRolling = true;

    // Before the first viewing the key does nothing.
    launch.seen = false;
    const unseen = keyEvent();
    onLaunchKeyDown?.(unseen);
    expect(launch.skips).toHaveLength(0);
    expect(unseen.prevented()).toBe(false);

    launch.seen = true;
    for (const blocked of [
      keyEvent({ repeat: true }),
      keyEvent({ ctrlKey: true }),
      keyEvent({ metaKey: true }),
      keyEvent({ altKey: true }),
    ]) {
      onLaunchKeyDown?.(blocked);
    }
    ctx.runtime.paused = true;
    onLaunchKeyDown?.(keyEvent());
    expect(launch.skips).toHaveLength(0);
    ctx.runtime.paused = false;

    const accepted = keyEvent();
    onLaunchKeyDown?.(accepted);
    expect(launch.skips).toHaveLength(1);
    expect(accepted.prevented()).toBe(true);
    expect(pending).toEqual([]);

    // Docked with no pre-roll: ignored, as before.
    launch.preRolling = false;
    onLaunchKeyDown?.(keyEvent());
    expect(launch.skips).toHaveLength(1);
    expect(pending).toEqual([]);
  });
});

describe("dispose order", () => {
  /** A session with every optional owner present, each a recording double. */
  function liveHarness(): Harness {
    const built = harness();
    const { ctx, log } = built;
    ctx.runtime.rafId = 11;
    ctx.station.stationNav = disposable(log, "stationNav") as never;
    ctx.runtime.input = {
      clearAll: () => {
        log.push("input.clearAll");
      },
      dispose: () => {
        log.push("input.dispose");
      },
    } as never;
    ctx.runtime.pauseOverlay = disposable(log, "pauseOverlay") as never;
    ctx.runtime.gameOverOverlay = disposable(log, "gameOverOverlay") as never;
    ctx.runtime.controlsPanel = disposable(log, "controlsPanel") as never;
    ctx.runtime.settingsPanel = disposable(log, "settingsPanel") as never;
    ctx.runtime.fpsCounter = disposable(log, "fpsCounter") as never;
    ctx.runtime.hud = disposable(log, "hud") as never;
    ctx.chart.chart = disposable(log, "chart") as never;
    ctx.chart.chartOpen = true;
    ctx.flightStatus.mount = disposable(log, "flightStatus") as never;
    ctx.flightStatus.open = true;
    ctx.save.saveLoad = disposable(log, "saveLoad") as never;
    ctx.save.saveScreenOpen = true;
    ctx.core.scene = { name: "live" } as unknown as SystemScene;
    return built;
  }

  /** The pre-move `dispose()` order, written out literally. */
  const TEARDOWN = [
    "cancelAnimationFrame 11",
    "uiController.abort",
    "stationNav.dispose",
    "input.clearAll",
    "input.dispose",
    "pauseOverlay.dispose",
    "gameOverOverlay.dispose",
    "controlsPanel.dispose",
    "settingsPanel.dispose",
    "fpsCounter.dispose",
    "scenes.dispose",
    "assets.dispose",
    "hud.dispose",
    "chart.dispose",
    "flightStatus.dispose",
    "saveLoad.dispose",
    "docked.dispose",
    "title.dispose",
    "withdrawProbe stateDropped=true",
    "store.dispose",
  ];

  function stubCancel(log: string[]): void {
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      log.push(`cancelAnimationFrame ${String(id)}`);
    });
  }

  it("tears down in the recorded order, exactly once", () => {
    const { ctx, lifecycle, log } = liveHarness();
    stubCancel(log);

    lifecycle.dispose();

    expect(log).toEqual(TEARDOWN);
    expect(ctx.runtime.disposed).toBe(true);
    expect(ctx.runtime.gameOverOverlay).toBeUndefined();
    expect(ctx.runtime.rafId).toBe(0);
    expect(ctx.station.stationNav).toBeUndefined();
    expect(ctx.chart.chart).toBeUndefined();
    expect(ctx.chart.chartOpen).toBe(false);
    expect(ctx.flightStatus.mount).toBeUndefined();
    expect(ctx.flightStatus.open).toBe(false);
    expect(ctx.save.saveLoad).toBeUndefined();
    expect(ctx.save.saveScreenOpen).toBe(false);
    expect(ctx.core.state).toBeUndefined();
    expect(ctx.core.scene).toBeUndefined();
    expect(ctx.core.layout).toBeUndefined();
  });

  it("drops the combat state and the hull table with the flight state (plan 13-11)", () => {
    const { ctx, lifecycle, log } = liveHarness();
    stubCancel(log);
    ctx.core.combat = createPlayerCombatState();
    ctx.core.hulls = new Map();

    lifecycle.dispose();

    expect(ctx.core.combat).toBeUndefined();
    expect(ctx.core.hulls).toBeUndefined();
  });

  it("is idempotent: a second dispose records nothing and double-frees nothing", () => {
    const { lifecycle, log } = liveHarness();
    stubCancel(log);

    lifecycle.dispose();
    const afterFirst = [...log];
    lifecycle.dispose();

    expect(log).toEqual(afterFirst);
    expect(log).toEqual(TEARDOWN);
  });

  it("skips the frame cancel when no frame is scheduled", () => {
    const { ctx, lifecycle, log } = liveHarness();
    ctx.runtime.rafId = 0;
    stubCancel(log);

    lifecycle.dispose();

    expect(log).toEqual(TEARDOWN.slice(1));
  });

  it("copes with a session that never finished starting (every owner absent)", () => {
    const { ctx, lifecycle, log } = harness();
    stubCancel(log);
    ctx.core.state = undefined;

    expect(() => {
      lifecycle.dispose();
    }).not.toThrow();

    expect(log).toEqual([
      "uiController.abort",
      "scenes.dispose",
      "assets.dispose",
      "docked.dispose",
      "title.dispose",
      "withdrawProbe stateDropped=true",
      "store.dispose",
    ]);
  });
});

/**
 * The boot wiring of the combat state and the hull data (plan 13-11). startSession
 * has no Node harness (it builds the renderer, HUD and input), so these are pinned
 * as ordered source facts, as the lifecycle and populator wiring are in
 * world-lifecycle.test.ts; the traffic browser spec exercises the load end to end.
 */
describe("combat and hull wiring at start-up (plan 13-11)", () => {
  const source = readFileSync("src/app/session/start-session.ts", "utf8");
  const flat = (text: string): string => text.replace(/\s+/g, " ");

  it("loads the hull data once, only behind the traffic flag, in the boot Promise.all beside the NPC catalogue", () => {
    // Wiring checks only: the behaviour is pinned by the loadSessionContent
    // cases below (plan 18-13, review L777@2e0bfb3).
    expect(source.match(/loadShipHulls\(\)/g)).toHaveLength(1);
    const load = source.indexOf("loadShipHulls()");
    expect(flat(source.slice(Math.max(0, load - 80), load))).toContain(
      "ctx.runtime.testFlags.traffic ?",
    );
    const all = source.indexOf("await Promise.all([");
    const closed = source.indexOf("]);", all);
    expect(load).toBeGreaterThan(source.indexOf("loadNpcCatalogue()"));
    expect(load).toBeGreaterThan(all);
    expect(load).toBeLessThan(closed);
    // The same visible boot-failure surface (T-13-23): the catch reports
    // through onBootFailure, which the session start wires to showBootFailure.
    expect(source.slice(closed, closed + 1500)).toContain("onBootFailure");
    expect(source).toContain("ctx.core.hulls =");
    expect(flat(source)).toContain(
      "hullTable(hullCatalogue, staticArtifact?.hulls, missileHulls)",
    );
    expect(flat(source)).toMatch(
      /loadSessionContent\( ctx, SESSION_CONTENT_LOADERS, \(reason\) => \{ showBootFailure\(reason\); publishFailure\(reason\); \}/,
    );
  });

  it("loads the static hulls once, only behind the traffic flag, in the same boot Promise.all (plan 18-13)", () => {
    expect(source.match(/loadStaticHulls\(\)/g)).toHaveLength(1);
    const load = source.indexOf("loadStaticHulls()");
    expect(flat(source.slice(Math.max(0, load - 80), load))).toContain(
      "ctx.runtime.testFlags.traffic ?",
    );
    const all = source.indexOf("await Promise.all([");
    const closed = source.indexOf("]);", all);
    expect(load).toBeGreaterThan(source.indexOf("loadShipHulls()"));
    expect(load).toBeLessThan(closed);
  });

  it("loads the debris and explosion catalogues once, only behind the traffic flag, in the boot Promise.all (plan 16-06)", () => {
    const all = source.indexOf("await Promise.all([");
    const closed = source.indexOf("]);", all);
    for (const call of ["loadDebrisCatalogue()", "loadExplosionCatalogue()"]) {
      expect(source.split(call)).toHaveLength(2);
      const load = source.indexOf(call);
      expect(flat(source.slice(Math.max(0, load - 80), load))).toContain(
        "ctx.runtime.testFlags.traffic ?",
      );
      expect(load).toBeGreaterThan(source.indexOf("loadShipHulls()"));
      expect(load).toBeLessThan(closed);
    }
    // The same visible boot-failure surface (T-16-19), and both reach the
    // shared traffic content.
    expect(source.slice(closed, closed + 1500)).toContain("onBootFailure");
    expect(source).toContain("debris: debrisCatalogue");
    expect(source).toContain("explosions: explosionCatalogue");
  });

  it("loads the missile catalogue and hulls once, only behind the traffic flag, in the boot Promise.all (plan 35-06)", () => {
    const all = source.indexOf("await Promise.all([");
    const closed = source.indexOf("]);", all);
    for (const call of ["loadMissileCatalogue()", "loadMissileHulls()"]) {
      expect(source.split(call)).toHaveLength(2);
      const load = source.indexOf(call);
      expect(flat(source.slice(Math.max(0, load - 80), load))).toContain(
        "ctx.runtime.testFlags.traffic ?",
      );
      expect(load).toBeGreaterThan(all);
      expect(load).toBeLessThan(closed);
    }
  });

  it("creates the combat state beside the flight state: pristine for a new game, the saved standing and pods for a Continue (save v6)", () => {
    expect(source.match(/createPlayerCombatState\(\)/g)).toHaveLength(1);
    const state = source.indexOf("ctx.core.state = flightState;");
    const combat = source.indexOf("ctx.core.combat =", state);
    expect(state).toBeGreaterThan(-1);
    // Installed by the one assignment that serves both branches of the restore.
    expect(combat).toBeGreaterThan(state);
    expect(combat - state).toBeLessThan(400);
    expect(flat(source.slice(combat, source.indexOf(";", combat) + 1))).toBe(
      "ctx.core.combat = restoring && restore !== undefined ? combatFromSave(restore) : createPlayerCombatState();",
    );
    expect(isPristineCombat(createPlayerCombatState())).toBe(true);
  });

  it("creates the combat state only at the two install points, so a hyperspace jump carries it over", () => {
    const owners = [
      "src/app/session/start-session.ts",
      "src/app/session/save-controller.ts",
    ];
    for (const file of readdirSession()) {
      const text = readFileSync(file, "utf8");
      // `probe.combat = ...` publishes values from the state (plan 13-14); it
      // creates nothing, so it is not an install point.
      const creates = /createPlayerCombatState\(\)|(?<!probe)\.combat = /.test(
        text,
      );
      expect(creates, file).toBe(owners.includes(file));
    }
  });
});

/**
 * The boot content load as behaviour (plan 18-13, T-16-19, T-18-50; review
 * L731@b45e113, L776@2e0bfb3, L778@2e0bfb3): the catalogues and, with traffic
 * on, the NPC, hull, debris, explosion and static hull chunks load in one
 * `Promise.all`; any rejection reaches the one boot-failure surface and
 * installs nothing; with traffic off no traffic chunk is requested. The real
 * loaders run under Vitest (`import.meta.glob`); a test replaces one with a
 * rejecting or recording double.
 */
describe("loadSessionContent (plan 18-13)", () => {
  function contentCtx(traffic: boolean): SessionState {
    const ctx = createSessionState({
      system: lave.system,
      saveStatus: "absent",
      saveSkipReason: "",
    });
    ctx.runtime.testFlags = { ...ctx.runtime.testFlags, traffic };
    return ctx;
  }

  const TRAFFIC_LOADERS = [
    "loadNpcCatalogue",
    "loadShipHulls",
    "loadDebrisCatalogue",
    "loadExplosionCatalogue",
    "loadStaticHulls",
    "loadMissileCatalogue",
    "loadMissileHulls",
  ] as const;

  function recording(calls: string[]): SessionContentLoaders {
    const loaders: Record<string, unknown> = { ...SESSION_CONTENT_LOADERS };
    for (const name of TRAFFIC_LOADERS) {
      const real = SESSION_CONTENT_LOADERS[name] as () => Promise<unknown>;
      loaders[name] = () => {
        calls.push(name);
        return real();
      };
    }
    return loaders as unknown as SessionContentLoaders;
  }

  it("fails the boot once, with the reason, and installs no hull table when the static chunk rejects", async () => {
    const ctx = contentCtx(true);
    const failures: string[] = [];
    const loaders: SessionContentLoaders = {
      ...SESSION_CONTENT_LOADERS,
      loadStaticHulls: () =>
        Promise.reject(new Error("the static hull chunk is missing")),
    };
    const result = await loadSessionContent(ctx, loaders, (reason) => {
      failures.push(reason);
    });
    expect(result).toBeUndefined();
    expect(failures).toEqual(["the static hull chunk is missing"]);
    expect(ctx.core.hulls).toBeUndefined();
    expect(ctx.core.npcTraffic).toBeUndefined();
  });

  it("with traffic on loads every chunk and installs one table holding the ship and static hulls", async () => {
    const ctx = contentCtx(true);
    const calls: string[] = [];
    const failures: string[] = [];
    const result = await loadSessionContent(ctx, recording(calls), (reason) => {
      failures.push(reason);
    });
    expect(failures).toEqual([]);
    expect([...calls].sort()).toEqual([...TRAFFIC_LOADERS].sort());
    expect(result?.staticNames?.map((entry) => entry.key)).toEqual([
      "coriolis-station",
      "buoy",
      "buoy-witchpoint",
      "barrel",
      "alloy",
      "wreckage-component",
      "more-wreckage2",
      "more-wreckage3",
      "more-wreckage4",
      "more-wreckage5",
    ]);
    // 32 ship keys (20 hulls, the rest as aliases, plans 21-08 and 27-08), the
    // 4 static hulls and the 2 missiles (plan 35-06).
    expect(ctx.core.hulls?.size).toBe(38);
    expect(ctx.core.hulls?.has("adder")).toBe(true);
    expect(ctx.core.hulls?.get("coriolis-station")?.subentities).toHaveLength(
      3,
    );
    expect(ctx.core.npcTraffic).toBeDefined();
    expect(ctx.core.equipmentCatalogue).toBeDefined();
  });

  it("with traffic off requests no traffic chunk and leaves both hull tables unloaded", async () => {
    const ctx = contentCtx(false);
    const calls: string[] = [];
    const failures: string[] = [];
    const result = await loadSessionContent(ctx, recording(calls), (reason) => {
      failures.push(reason);
    });
    expect(failures).toEqual([]);
    expect(calls).toEqual([]);
    expect(result).toEqual({ staticNames: undefined });
    expect(ctx.core.hulls).toBeUndefined();
    expect(ctx.core.npcTraffic).toBeUndefined();
    expect(ctx.core.equipmentCatalogue).toBeDefined();
    expect(ctx.core.commodities).toBeDefined();
  });

  it("with traffic and the AI flag on, the ordinary-play default since plan 23.1-20, loads the AI tables and installs them with the NPC content (plan 23-24)", async () => {
    // Arrange: the session state's default flags, no override (CBT-19).
    const ctx = contentCtx(true);
    expect(ctx.runtime.testFlags.ai).toBe(true);
    const calls: string[] = [];
    const loaders: SessionContentLoaders = {
      ...SESSION_CONTENT_LOADERS,
      loadAutoAiMap: () => {
        calls.push("loadAutoAiMap");
        return SESSION_CONTENT_LOADERS.loadAutoAiMap();
      },
      loadRoleCategories: () => {
        calls.push("loadRoleCategories");
        return SESSION_CONTENT_LOADERS.loadRoleCategories();
      },
    };

    // Act
    await loadSessionContent(ctx, loaders, () => undefined);

    // Assert
    expect(calls.sort()).toEqual(["loadAutoAiMap", "loadRoleCategories"]);
    expect(ctx.core.npcTraffic?.ai?.autoAiMap.get("trader")).toBe(
      "oolite-traderAI.js",
    );
  });

  it("with the AI flag off (a `?test=1` session without `ai=1`) fetches neither AI table and installs no AI content", async () => {
    // Arrange
    const ctx = contentCtx(true);
    ctx.runtime.testFlags = { ...ctx.runtime.testFlags, ai: false };
    const calls: string[] = [];
    const loaders: SessionContentLoaders = {
      ...SESSION_CONTENT_LOADERS,
      loadAutoAiMap: () => {
        calls.push("loadAutoAiMap");
        return SESSION_CONTENT_LOADERS.loadAutoAiMap();
      },
      loadRoleCategories: () => {
        calls.push("loadRoleCategories");
        return SESSION_CONTENT_LOADERS.loadRoleCategories();
      },
    };

    // Act
    await loadSessionContent(ctx, loaders, () => undefined);

    // Assert
    expect(calls).toEqual([]);
    expect(ctx.core.npcTraffic).toBeDefined();
    expect(ctx.core.npcTraffic?.ai).toBeUndefined();
  });

  it("installs nothing when the session is disposed during the load", async () => {
    const ctx = contentCtx(true);
    const failures: string[] = [];
    const pending = loadSessionContent(
      ctx,
      SESSION_CONTENT_LOADERS,
      (reason) => {
        failures.push(reason);
      },
    );
    ctx.runtime.disposed = true;
    expect(await pending).toBeUndefined();
    expect(failures).toEqual([]);
    expect(ctx.core.hulls).toBeUndefined();
  });
});

function readdirSession(): string[] {
  return sessionSourceFiles().filter((file) =>
    file.startsWith("src/app/session/"),
  );
}

describe("market sort reset at start-up (quick 261118-n7z)", () => {
  it("installs a null market sort once, after the New game / Continue branch, for both paths", () => {
    // startSession has no Node harness (it builds the renderer, HUD and
    // input), so the wiring is pinned as ordered source facts, as the
    // world-lifecycle start-up test does. The warm Load reset is a behaviour
    // test in save-controller.test.ts.
    const source = readFileSync("src/app/session/start-session.ts", "utf8");
    const reset = "ctx.station.marketSort = null;";
    expect(source.split(reset)).toHaveLength(2);
    const at = source.indexOf(reset);
    const branch = source.indexOf(
      "if (restoring && restore !== undefined) {\n      const restored = restoreFromSave(",
    );
    const elseArm = source.indexOf(
      "} else {\n      flightState = initFlightState(systemLayout);\n    }",
      branch,
    );
    const install = source.indexOf("ctx.core.state = flightState;");
    expect(branch).toBeGreaterThan(-1);
    expect(elseArm).toBeGreaterThan(branch);
    // After the whole if/else, so New game and cold Continue both reach it,
    // and not inside clearSaveForNewGame, which can return early.
    expect(at).toBeGreaterThan(elseArm);
    expect(at).toBeLessThan(install);
    expect(source.indexOf("await clearSaveForNewGame();")).toBeGreaterThan(-1);
    expect(source.indexOf("await clearSaveForNewGame();")).toBeLessThan(at);
  });
});

describe("resolveStartTarget (quick task 261117-pij)", () => {
  // oolite-standard.oolite-save target_system_name: a new commander targets
  // the start system (Lave). A restore keeps the T-06-12 allow-list rule.
  const galaxyById = new Map([
    [lave.system.id, lave.system],
    ["g0-s3", { ...lave.system, id: "g0-s3", name: "Diso" }],
  ]);

  it("gives a new game the start system", () => {
    expect(
      resolveStartTarget(false, undefined, lave.system.id, galaxyById),
    ).toBe(lave.system.id);
    // A saved target is ignored for a new game.
    expect(resolveStartTarget(false, "g0-s3", lave.system.id, galaxyById)).toBe(
      lave.system.id,
    );
  });

  it("keeps a saved target the catalogue knows on a restore", () => {
    expect(resolveStartTarget(true, "g0-s3", lave.system.id, galaxyById)).toBe(
      "g0-s3",
    );
  });

  it("has no target for a restore without one or with an unknown one", () => {
    expect(
      resolveStartTarget(true, undefined, lave.system.id, galaxyById),
    ).toBeUndefined();
    expect(
      resolveStartTarget(true, "no-such-system", lave.system.id, galaxyById),
    ).toBeUndefined();
  });
});

describe("the station of the starting system (Phase 22.1, WORLD-20)", () => {
  const ZAONCE = "g0-s129";
  const STOP = "stop after the station install";

  /** Every system of the first galaxy, as the session's galaxy list. */
  const galaxyOne = JSON.parse(
    readFileSync("src/content/generated/systems/g0.json", "utf8"),
  ) as System[];

  /** The canonical market of the galaxy-one system `id` (format 7 carries one). */
  function marketAt(id: string): Market {
    const found = galaxyOne.find((entry) => entry.id === id);
    if (found === undefined) throw new Error(`no system ${id}`);
    return canonicalMarketOf(found);
  }

  function zaonceSave(): ReturnType<typeof parseSave> {
    return parseSave(
      encodeSave(
        saveInputs({
          systemId: ZAONCE,
          stationKey: "icosahedron-station",
          market: marketAt(ZAONCE),
        }),
      ),
      saveAllowLists({
        systems: new Set(["g0-s7", ZAONCE]),
        stations: new Set(["coriolis-station", "icosahedron-station"]),
      }),
    );
  }

  /**
   * Boot a Continue (or a New game) through the real `start`, with the scene
   * manager a recording double that derives the layout from the spec it is
   * given, and stop right after the station install.
   */
  async function boot(
    restore: StartOptions,
    loadStation: (kind: StationKind) => Promise<unknown> = () =>
      Promise.resolve({}),
    newGame: {
      /** The New-game clear; the default resolves nothing, as before D-05. */
      readonly clearSaveForNewGame?: () => Promise<ClearOutcome>;
      /** The title's changed line (D-05). */
      readonly showChangedNotice?: () => void;
    } = {},
  ): Promise<{
    readonly ctx: SessionState;
    readonly entered: StationSpec[];
    readonly failures: string[];
    /** The kinds requested through the asset cache and the scene entries, in order. */
    readonly order: string[];
  }> {
    vi.stubGlobal("window", {
      location: { search: "" },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(restoreFromSave).mockImplementationOnce(() => {
      throw new Error(STOP);
    });
    const failures: string[] = [];
    const entered: StationSpec[] = [];
    const order: string[] = [];
    let layout: SystemLayout | undefined;
    const ctx = createSessionState({
      system: lave.system,
      saveStatus: "absent",
      saveSkipReason: "",
    });
    const galaxyById = new Map<string, System>();
    const deps = {
      assets: {
        preload: () => Promise.resolve(),
        loadStation: (kind: StationKind) => {
          order.push(`load ${kind}`);
          return loadStation(kind);
        },
        dispose: () => undefined,
      },
      scenes: {
        setQuality: () => undefined,
        enterSystem: (system: System, spec: StationSpec) => {
          order.push(`enter ${spec.kind}`);
          entered.push(spec);
          layout = deriveSystemLayout(system, spec);
          return { name: "scene" } as unknown as SystemScene;
        },
        layout: () => layout,
        disposeSystem: () => undefined,
        dispose: () => undefined,
      },
      galaxy: galaxyOne,
      galaxyById,
      showBootFailure: (reason: string) => failures.push(reason),
      publishFailure: () => undefined,
      clearSaveForNewGame:
        newGame.clearSaveForNewGame ?? (() => Promise.resolve()),
      uiController: new AbortController(),
      pending: [],
      launchSequence: {},
      title: {
        hide: () => undefined,
        dispose: () => undefined,
        showChangedNotice: newGame.showChangedNotice ?? (() => undefined),
      },
    } as unknown as LifecycleDeps;
    const lifecycle = createSessionLifecycle(ctx, deps);
    await lifecycle.start(restore);
    return { ctx, entered, failures, order };
  }

  it("boots a Continue at Zaonce with the Icosahedron spec, key and dock geometry", async () => {
    const parsed = zaonceSave();
    if (!parsed.ok) throw new Error("the Zaonce save did not parse");

    const { ctx, entered, failures } = await boot({ restore: parsed.save });

    // The cut: the only failure is the one the test injected.
    expect(failures).toEqual([STOP]);
    const icosahedron = stationSpecOf("icosahedron");
    expect(ctx.core.system.id).toBe(ZAONCE);
    expect(ctx.core.stationDef).toEqual(icosahedron);
    expect(ctx.core.stationKey).toBe("icosahedron-station");
    expect(entered).toEqual([icosahedron]);
    expect(ctx.core.layout).toBeUndefined();
    expect(ctx.core.dockGeometry).toEqual(dockGeometryOf("icosahedron"));
  });

  it("boots a Continue at Biarge that carries the old key coriolis-station with the Dodecahedron derived from the system", async () => {
    const parsed = parseSave(
      encodeSave(
        saveInputs({
          systemId: "g0-s3",
          stationKey: "coriolis-station",
          market: marketAt("g0-s3"),
        }),
      ),
      saveAllowLists({
        systems: new Set(["g0-s7", "g0-s3"]),
        stations: new Set(["coriolis-station", "dodecahedron-station"]),
      }),
    );
    if (!parsed.ok) throw new Error("the Biarge save did not parse");
    expect(parsed.save.station.key).toBe("coriolis-station");

    const { ctx, entered, failures } = await boot({ restore: parsed.save });

    expect(failures).toEqual([STOP]);
    const dodecahedron = stationSpecOf("dodecahedron");
    expect(ctx.core.system.id).toBe("g0-s3");
    expect(ctx.core.stationDef).toEqual(dodecahedron);
    // The key the next save writes is the live station's, not the saved label.
    expect(ctx.core.stationKey).toBe("dodecahedron-station");
    expect(entered).toEqual([dodecahedron]);
    expect(ctx.core.dockGeometry).toEqual(dockGeometryOf("dodecahedron"));
  });

  it("stays on the title with the changed line when the New-game clear finds the slot changed (D-05)", async () => {
    // Arrange
    const showChangedNotice = vi.fn();

    // Act
    const { ctx, failures } = await boot({}, undefined, {
      clearSaveForNewGame: () => Promise.resolve("changed"),
      showChangedNotice,
    });

    // Assert: no flight state and no frame loop, the line once, the start
    // guard still set (no second start), and no failure surface.
    expect(ctx.core.state).toBeUndefined();
    expect(ctx.runtime.loop).toBeUndefined();
    expect(showChangedNotice).toHaveBeenCalledTimes(1);
    expect(ctx.runtime.starting).toBe(true);
    expect(failures).toEqual([]);
  });

  it.each(["cleared", "skipped", "unavailable"] as const)(
    "goes on past a New-game clear that reports %s, without the changed line",
    async (outcome) => {
      // Arrange
      const showChangedNotice = vi.fn();

      // Act
      const { ctx } = await boot({}, undefined, {
        clearSaveForNewGame: () => Promise.resolve(outcome),
        showChangedNotice,
      });

      // Assert: the start reached the flight state install.
      expect(showChangedNotice).not.toHaveBeenCalled();
      expect(ctx.core.state).toBeDefined();
    },
  );

  it("loads the records of every station kind once at boot", async () => {
    const { ctx } = await boot({});

    expect([...(ctx.core.stationRecords?.specs.keys() ?? [])]).toEqual([
      ...STATION_KINDS,
    ]);
    expect([...(ctx.core.stationRecords?.dockPorts.keys() ?? [])]).toEqual([
      ...STATION_KINDS,
    ]);
  });

  it("stops the boot on the failure surface when a station record fails to load, never falling back to a Coriolis (O8)", async () => {
    vi.mocked(loadStationRecords).mockRejectedValueOnce(
      new Error("the icosahedron dock record is missing"),
    );

    const { ctx, entered, failures } = await boot({});

    expect(failures).toEqual(["the icosahedron dock record is missing"]);
    expect(ctx.core.stationRecords).toBeUndefined();
    expect(ctx.core.stationDef).toBeUndefined();
    expect(ctx.core.stationKey).toBeUndefined();
    expect(ctx.core.dockGeometry).toBeUndefined();
    expect(entered).toEqual([]);
  });

  it("boots a New game at the Lave Coriolis", async () => {
    const { ctx, entered, failures } = await boot({});

    // A new game never restores, so the injected stop is not reached: it
    // fails later, on the first thing the Node run cannot build (the HUD).
    expect(failures).not.toContain(STOP);
    expect(ctx.core.stationDef).toEqual(stationSpecOf("coriolis"));
    expect(ctx.core.stationKey).toBe("coriolis-station");
    expect(entered).toEqual([stationSpecOf("coriolis")]);
    expect(ctx.core.dockGeometry).toEqual(dockGeometryOf("coriolis"));
  });

  it("awaits the starting system's own station model before its first scene", async () => {
    const parsed = zaonceSave();
    if (!parsed.ok) throw new Error("the Zaonce save did not parse");
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const requested: StationKind[] = [];
    const booting = boot({ restore: parsed.save }, (kind) => {
      requested.push(kind);
      return gate;
    });
    let settled = false;
    void booting.then(() => {
      settled = true;
    });
    // The model is requested and held: the boot has not gone on to a scene.
    await vi.waitFor(() => {
      expect(requested).toEqual(["icosahedron"]);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);
    release?.();
    const { order } = await booting;
    expect(order).toEqual(["load icosahedron", "enter icosahedron"]);
  });

  it("requests the Coriolis (already in the preload set) for a Lave start and no other kind", async () => {
    const { order } = await boot({});
    expect(order).toEqual(["load coriolis", "enter coriolis"]);
  });

  it("stops the boot on the failure surface when the starting station's model fails to load, entering no scene", async () => {
    const parsed = zaonceSave();
    if (!parsed.ok) throw new Error("the Zaonce save did not parse");
    const { failures, entered, ctx } = await boot(
      { restore: parsed.save },
      () => Promise.reject(new Error("the icosahedron model is missing")),
    );
    expect(failures).toEqual(["the icosahedron model is missing"]);
    expect(entered).toEqual([]);
    expect(ctx.core.stationDef).toBeUndefined();
  });
});
