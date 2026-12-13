// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The composition root and public facade (Pattern 2, FLGT-07; Phase 8, D-12
 * step 9).
 *
 * This is the only module that wires the simulation, the scene, the HUD, the
 * input source and the UI together, and the only session module the rest of
 * the app imports. `createGameSession` builds the typed session context and
 * every module under `src/app/session` in dependency order (a module needed by
 * an earlier one is reached through a call-time wrapper), and returns the
 * `GameSession` the shell drives. The behaviour lives in those modules: the
 * frame shell in `frame-loop.ts` and start-up, resize, scene swap and teardown
 * in `start-session.ts`.
 *
 * Boot order matters (T-3-02): both GLBs are awaited before the first frame. On
 * a rejected load the session publishes a failure and returns without
 * scheduling a frame — never a live canvas over an empty scene.
 */

import type * as THREE from "three";
import { showBootFailure } from "./boot-failure.js";
import type { System } from "../content/types.js";
import { publishFailure } from "./probe.js";
import type { WegoliteProbe, WegoliteSaveProbe } from "./probe.js";
import type { SceneManager } from "./scene-manager.js";
import { createLaunchSequence } from "./launch-sequence.js";
import { leaveNeedsConfirm } from "./leave-guard.js";
import { createRedrawGate } from "./redraw-gate.js";
import { createSessionState } from "./session/context.js";
import {
  createFrameLoop,
  createQueuedEdgeFlush,
} from "./session/frame-loop.js";
import { createProbePublisher } from "./session/probe-publisher.js";
import { createCalibrationCardHost } from "./session/calibration-card-host.js";
import { createNpcModelLoader, trafficModelGlb } from "./npc-models.js";
import { createRenderDriver } from "./session/render-driver.js";
import type { RenderDriver } from "./session/render-driver.js";
import { createChartController } from "./session/chart-controller.js";
import { createFlightStatusController } from "./session/flight-status-controller.js";
import { createSettingsController } from "./session/settings-controller.js";
import {
  canOverwrite,
  createSaveController,
  statusSkipReason,
} from "./session/save-controller.js";
import {
  createDamageFlow,
  createDeathFlow,
  createDockFeedbackFlow,
  createEventRouter,
  createHudMessages,
  createHyperspaceFlow,
  createStationFlow,
} from "./session/event-router.js";
import { createHyperspaceController } from "./session/hyperspace-controller.js";
import { prefetchStationFor } from "./session/station-install.js";
import { createSimDriver } from "./session/sim-driver.js";
import { createSessionLifecycle } from "./session/start-session.js";
import { createStationController } from "./session/station-controller.js";
import type { SessionState } from "./session/context.js";
import type { LaunchSequence } from "./launch-sequence.js";
import type { AssetCache } from "../render/asset-cache.js";
import type { SaveAllowLists, SaveV7 } from "../persistence/save.js";
import type { SaveStore, SaveStatus } from "../persistence/store.js";
import { createMessageQueue } from "../render/hud/messages.js";
import { LAUNCH_PRE_ROLL_DURATION } from "../render/launch-camera.js";
import type { Command } from "../sim/commands.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../sim/flight/controller.js";
import type { PlayerProfile } from "../sim/player/profile.js";
import type { TradePlan } from "../sim/economy/trade.js";
import type { StationShell } from "../ui/station.js";
import type { TitleScreen } from "../ui/title.js";

/** A station transaction awaiting confirmation; plan 05-03 adds fit prompts. */
export type FitPrompt = { readonly kind: "fit"; readonly key: string };

export type StationPending = TradePlan | FitPrompt | null;

export interface GameSessionSave {
  /** The injected port; the session never imports IndexedDB directly. */
  readonly store: SaveStore;
  /** The status boot derived from the one read; `future`/`unreadable` stop all writes. */
  readonly status: SaveStatus;
  /** The validated save, present only when `status` is `valid`. */
  readonly save?: SaveV7;
  /** The boot allow-lists the writer's semantic check uses (T-05-19). */
  readonly allow: SaveAllowLists;
}

export interface StartOptions {
  /** New game is the default; a restore is Continue. */
  readonly fresh?: boolean;
  /** A validated blob to restore instead of starting at Lave. */
  readonly restore?: SaveV7;
}

/**
 * Test-only failure injection (Phase 6 WR-04, D-18). Nothing in this shape is
 * read from a URL: `src/main.ts` builds it from a page global, and only inside
 * the test-only build where `__WEGOLITE_TEST_SEAMS__` is compiled in.
 */
export interface SessionFaults {
  readonly failDestinationBuild?: boolean;
}

/** The message the injected destination-build fault throws (WR-04). */
export { DESTINATION_BUILD_FAULT_MESSAGE } from "./session/hyperspace-controller.js";

export interface GameSessionOptions {
  readonly renderer: THREE.WebGLRenderer;
  readonly assets: AssetCache;
  readonly scenes: SceneManager;
  readonly title: TitleScreen;
  readonly docked: StationShell;
  readonly hudCanvas: HTMLCanvasElement;
  readonly probe: WegoliteProbe;
  readonly system: System;
  /**
   * The validated galaxy catalogue (plan 06-04). Every target id resolves
   * through this map; the chart plots the same records. Defaults to the boot
   * system alone, which keeps a probe/unit harness working without content.
   */
  readonly galaxy?: readonly System[];
  readonly pauseRoot: HTMLElement;
  /** The `#game-over` overlay (Phase 20), shown by the death flow. */
  readonly gameOverRoot: HTMLElement;
  readonly controlsRoot: HTMLElement;
  readonly settingsRoot: HTMLElement;
  /** The `#fps` readout in the document footer (Settings > Show FPS counter). */
  readonly fpsRoot: HTMLElement;
  /** The canvas that receives focus when the pause overlay closes. */
  readonly gameRoot: HTMLElement;
  /** DOCK-07: the boot read and the store every autosave writes through. */
  readonly save: GameSessionSave;
  /**
   * Plan 04-05 attaches the purchase autosave here. Called after every accepted
   * profile change (purchase or dev-seam grant), so a reload cannot silently
   * undo it without re-opening the panel code.
   */
  readonly onProfileChanged?: (profile: PlayerProfile) => void;
  /**
   * Test-only fault injection (D-18). Consumed only inside the committed-arrival
   * build in `handleHyperspaceJumped`. Never read from a URL, and passed only by
   * the test-only build (`vite.seams.config.ts`), never by the shipped bundle.
   */
  readonly faults?: SessionFaults;
}

export interface GameSession {
  /**
   * Load the assets, build the Lave scene and start the render loop. A restore
   * resumes the validated docked save; the default starts a New game and clears
   * this build's save first.
   */
  start(options?: StartOptions): Promise<void>;
  /** The HUD needs the same resize as the WebGL canvas. */
  resize(): void;
  /** Freeze the simulation and show the pause overlay (D-14/D-15). */
  pause(): void;
  /** Resume from pause and discard any hidden time (D-14). */
  resume(): void;
  isPaused(): boolean;
  /**
   * QUAL-05: the WebGL context was lost. Pauses at once, shows the recovery
   * notice, and blocks resume and every save until `exitContextLoss`.
   */
  enterContextLoss(): void;
  /**
   * QUAL-05: the WebGL context was restored. Stays paused (D-15), redraws the
   * live scene into the new context, and shows the resume notice.
   */
  exitContextLoss(): void;
  /** Clear every held key without changing the paused flag (focus loss). */
  clearInput(): void;
  /**
   * D-15: the window lost focus or the tab was hidden. Held input is always
   * cleared. The game pauses only when the pause-on-focus-loss setting is on,
   * which is the default.
   */
  focusLost(): void;
  /**
   * The tab became visible again. A docked or paused session has stopped
   * drawing, and a browser may drop a hidden tab's canvas, so the next frames
   * are drawn again.
   */
  shown(): void;
  /**
   * D-03: whether leaving the page now loses an unsaved flight. True only
   * while launching or in flight on a live session with the game-over latch
   * clear; nothing in flight is saved, so the page asks before it is left.
   */
  leaveNeedsConfirm(): boolean;
  dispose(): void;
}

export function createGameSession(options: GameSessionOptions): GameSession {
  const {
    renderer,
    assets,
    scenes,
    title,
    docked,
    hudCanvas,
    probe,
    pauseRoot,
    gameOverRoot,
    controlsRoot,
    settingsRoot,
    fpsRoot,
    gameRoot,
    save: saveBoot,
    onProfileChanged = () => undefined,
  } = options;

  // D-18: test-only failure injection, read once here and consumed only by the
  // committed-arrival build in handleHyperspaceJumped.
  const faults = options.faults;
  const galaxy = options.galaxy ?? [options.system];
  const galaxyById = new Map<string, System>();

  const player = new PlayerController();
  const scripted = new ScriptedLaunchController();
  const pending: Command[] = [];
  const uiController = new AbortController();

  // Every mutable field of the session lives here (D-12 step 1, G-8). A live
  // field is read and written through `ctx` at the moment it is needed; a block
  // may alias one for a single call but never keeps the alias beyond it.
  const ctx: SessionState = createSessionState({
    system: options.system,
    saveStatus: saveBoot.status,
    saveSkipReason: statusSkipReason(saveBoot.status),
  });

  const saveProbe: WegoliteSaveProbe = {
    status: ctx.save.saveStatus,
    attempts: 0,
    writes: 0,
    committed: 0,
    revision: 0,
    lastClock: null,
    continueVisible: false,
    skipReason: ctx.save.saveSkipReason,
    unavailable: ctx.save.saveUnavailable,
  };
  probe.save = saveProbe;

  // Skips the draw of a frame that would repeat the last one (docked, paused).
  const redrawGate = createRedrawGate();
  const messages = createMessageQueue();
  // Quick 261118-os8, design decision 2: the launch pre-roll's length is read
  // at each launch press, because the test flags are parsed below. Under the
  // manual clock it is zero, so `advanceTicks(n)` still steps exactly n sim
  // ticks and the hash-pinned twins launch on tick 1 (D-09).
  const launchSequence: LaunchSequence = createLaunchSequence(() =>
    ctx.runtime.testFlags.manualClock ? 0 : LAUNCH_PRE_ROLL_DURATION,
  );

  // D-12 step 7: the hyperspace arrival and the helpers it needs (entering a
  // system scene, the committed target, the refusal copy, the status overlay).
  // It is built before the station controller and the render driver because
  // they take `targetSystem`; the economy probe, whose owner is built later,
  // is reached through a call-time wrapper. The arrival writes no save
  // (Phase 26.1, D-01).
  const hyperspaceController = createHyperspaceController(ctx, {
    scenes,
    galaxyById,
    messages,
    faults,
    showBootFailure,
    publishFailure,
    syncEconomyProbe: () => {
      probePublisher.syncEconomyProbe();
    },
    // The chart controller is built later; an arrival behind the chart closes
    // it through a call-time wrapper (WORLD-11).
    closeChart: () => {
      chartController.closeChart();
    },
    closeFlightStatus: () => {
      flightStatusController.closeFlightStatus();
    },
  });
  const {
    refusalCopy,
    handleHyperspaceJumped,
    enterSystemById,
    targetSystem,
    syncStatusOverlay,
  } = hyperspaceController;

  // D-12 step 5: the docked station computer (trade, fitting, selection, the
  // station render, the navigation tabs and the drained station actions). It is
  // built first because the probe publisher, the render driver and the
  // controllers below take its functions; the owners that are built later (the
  // probe publisher, the chart controller) reach it through call-time wrappers.
  const stationController = createStationController(ctx, {
    docked,
    pending,
    onProfileChanged,
    targetSystem,
    canOverwrite,
    syncEconomyProbe: () => {
      probePublisher.syncEconomyProbe();
    },
    autosave: () => {
      saveController.autosave();
    },
    openChart: () => {
      chartController.openChart();
    },
    closeChart: () => {
      chartController.closeChart();
    },
    openFlightStatusFromChart: () => {
      flightStatusController.openFlightStatusFromChart();
    },
    openSaveScreen: () => {
      saveController.openSaveScreen();
    },
    closeSaveScreen: () => {
      saveController.closeSaveScreen();
    },
    launchSequence,
  });
  const {
    ensureSelection,
    equipmentSet,
    fitContext,
    syncStationNav,
    refreshStationChrome,
    renderStation,
    commitProfile,
    navigateByKey,
    navigateStation,
    setStationPage,
    sortMarket,
    selectMarketRow,
    activateMarketRow,
    applyStationAction,
  } = stationController;

  // Plan 22.3-14: the `?test=1` calibration card, a measuring target for
  // scratch browser readings. The host owns the one card; it is released before
  // the hook's scene swap or dispose and freed on session dispose.
  const cardHost = createCalibrationCardHost({
    activeScene: () => ctx.core.scene,
    requestRedraw: () => {
      redrawGate.request();
    },
  });

  // D-12 step 2: everything the session publishes on the page's probe. The
  // lifecycle, built last, owns the scene swap and dispose the `?test=1` hook
  // drives, so they are reached through call-time wrappers.
  const probePublisher = createProbePublisher(ctx, {
    probe,
    renderer,
    scenes,
    saveProbe,
    redrawGate,
    messages,
    commitProfile,
    swapSystem: () => {
      cardHost.release();
      return lifecycle.swapSystem();
    },
    disposeSystem: () => {
      cardHost.release();
      lifecycle.disposeSystem();
    },
    showCalibrationCard: (distance) => {
      cardHost.show(distance);
    },
    // Late-bound: the sim driver is built after the publisher (08-16).
    advanceTicks: (n) => simDriver.advanceTicks(n),
    launchSequence,
  });

  // WORLD-15: the NPC models, loaded per ship key. A first-appearance
  // request loads only once the render driver opens the loader after the first
  // in-flight frame (DATA-13, owner decision 2026-11-14, option A); since D-07
  // (plan 21-11) the render driver also prefetches every catalogue hull in the
  // background from the first docked frame with traffic on, so a cold start
  // downloads them before launch, outside the first-load ceiling by exclusion.
  // The GLB path is read from the loaded catalogue at call time, so a request
  // before the catalogue arrives is ignored, and nothing here opens the loader.
  // The debris models (WORLD-17, plan 16-08) ride the same loader and latch:
  // a key that is not a ship resolves from ctx.core.npcTraffic.debrisModels.
  const npcModels = createNpcModelLoader(assets, (key) =>
    trafficModelGlb(ctx.core.npcTraffic, key),
  );

  // D-12 step 3: the redraw gate's decision and the per-frame scene, HUD and
  // probe update. frame() keeps the one gated draw call.
  const renderDriver: RenderDriver = createRenderDriver(ctx, {
    renderer,
    hudCanvas,
    probe,
    redrawGate,
    messages,
    galaxyById,
    updateProbe: probePublisher.updateProbe,
    renderStation,
    targetSystem,
    npcModels,
    launchSequence,
  });
  const { renderFrame, shouldDraw } = renderDriver;

  // D-12 step 6: autosave, manual save, in-session Load, the New-game clear and
  // the F2 Save/Load screen. The station controller built above reaches the
  // autosave and the two screen openers through call-time wrappers.
  const saveController = createSaveController(ctx, {
    saveBoot,
    galaxyById,
    docked,
    hudCanvas,
    probe,
    messages,
    enterSystemById,
    syncStatusOverlay,
    renderFrame,
    renderStation,
    syncStationNav,
    ensureSelection,
    updateProbe: probePublisher.updateProbe,
    syncSaveProbe: probePublisher.syncSaveProbe,
    syncEconomyProbe: probePublisher.syncEconomyProbe,
    bindTestHook: probePublisher.bindTestHook,
  });
  const {
    autosave,
    manualSave,
    writeManualSave,
    loadFromSave,
    clearSaveForNewGame,
    closeSaveScreen,
    handleSaveScreenActions,
  } = saveController;

  // D-12 step 4: the chart overlay's logic, and pause, focus loss, context loss,
  // the controls and settings panels and graphics quality. Neither factory
  // registers a listener: the window keydown registrations stay below until
  // split step 9 moves them into the session lifecycle.
  const chartController = createChartController(ctx, {
    galaxy,
    galaxyById,
    updateProbe: probePublisher.updateProbe,
    syncStationNav,
  });
  // D-07 (Phase 24): the read-only F5 status overlay in flight.
  const flightStatusController = createFlightStatusController(ctx, {
    targetSystem,
    pending,
    openChart: chartController.openChart,
    closeChart: chartController.closeChart,
    updateProbe: probePublisher.updateProbe,
  });
  const { handleFlightStatusActions, refreshFlightStatus } =
    flightStatusController;
  const settingsController = createSettingsController(ctx, {
    scenes,
    renderFrame,
    syncStationNav,
    refreshStationChrome,
    performSwap: () => {
      lifecycle.performSwap();
    },
  });
  const { setChartCamera, selectChartSystem, handleFind, handleChartActions } =
    chartController;
  const {
    persistSettings,
    pause,
    focusLost,
    resume,
    enterContextLoss,
    exitContextLoss,
    backToPause,
    openControls,
    syncQualityToggle,
    applyQuality,
    applyShowFps,
    openSettings,
    resetAllSettings,
    onSubpanelKeyDown,
  } = settingsController;

  // D-12 step 8: sim events go through the ordered router (the five gameplay
  // subscribers, in `EVENT_SUBSCRIBER_ORDER`), and the sim driver owns the
  // drain, the launch filter, the pre-launch autosave and the one flight-step
  // call site. Both are built after every function they call.
  const router = createEventRouter(ctx, {
    stationFlow: createStationFlow(ctx, {
      launchSequence,
      docked,
      hudCanvas,
      messages,
      syncStationNav,
      syncEconomyProbe: probePublisher.syncEconomyProbe,
      commitProfile,
      persistSettings,
      ensureSelection,
      renderStation,
      autosave,
      closeChart: chartController.closeChart,
      closeFlightStatus: flightStatusController.closeFlightStatus,
    }),
    damageFlow: createDamageFlow(ctx, { commitProfile, messages }),
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: createDockFeedbackFlow(ctx, { messages }),
    hyperspaceFlow: createHyperspaceFlow(ctx, {
      messages,
      refusalCopy,
      handleHyperspaceJumped,
      prefetchStation: (destinationId) => {
        prefetchStationFor(
          ctx,
          galaxyById,
          destinationId,
          // The default hull loader; the model comes from the session's cache.
          undefined,
          assets,
        );
      },
    }),
    deathFlow: createDeathFlow(ctx, {
      closeChart: chartController.closeChart,
      closeFlightStatus: flightStatusController.closeFlightStatus,
      closeSaveScreen,
      launchSequence,
      hudCanvas,
      messages,
    }),
  });
  const simDriver = createSimDriver(ctx, {
    pending,
    galaxy,
    player,
    scripted,
    launchSequence,
    router,
    messages,
    equipmentSet,
    targetSystem,
    autosave,
    // Quick 261118-os8, design decision 8: the UI half of the "launched"
    // handler, at the start of the pre-roll; the sim launches later.
    onPreRollStart: () => {
      docked.hide();
      ctx.runtime.input?.setContext("flight");
      syncStationNav();
    },
    // D-07: docked Home is not redrawn every frame; a held-back launch press
    // redraws it to show the question.
    onLaunchWarning: renderStation,
    // Late-bound so the construction order never matters (08-14).
    markHookMutation: () => {
      probePublisher.markHookMutation();
    },
  });

  // D-12 step 9: the frame shell, then the lifecycle (start-up, resize, the
  // scene swap and the teardown). The lifecycle registers the two window
  // keydown listeners as it is built, at this same point of the construction
  // order as before the split. The step-4 and probe-publisher wrappers above
  // reach its swap and dispose functions at call time.
  const frame = createFrameLoop(ctx, {
    probe,
    pending,
    redrawGate,
    simDriver,
    renderFrame,
    shouldDraw,
    pause,
    resume,
    handleChartActions,
    handleFlightStatusActions,
    refreshFlightStatus,
    handleSaveScreenActions,
    applyStationAction,
    updateProbe: probePublisher.updateProbe,
  });
  // Quick 261124-pze: the input layer flushes the queued screen edges with the
  // frame's routing before a docked screen key reaches its synchronous sink.
  const flushQueuedEdges = createQueuedEdgeFlush(ctx, {
    handleChartActions,
    handleFlightStatusActions,
    handleSaveScreenActions,
    applyStationAction,
  });
  const lifecycle = createSessionLifecycle(ctx, {
    // The loader goes down with the cache it loads through, on every teardown
    // path (an explicit dispose, pagehide and context loss all reach the
    // lifecycle's dispose): a late NPC model resolution is then dropped.
    assets: {
      preload: () => assets.preload(),
      loadStation: assets.loadStation.bind(assets),
      dispose: () => {
        npcModels.dispose();
        assets.dispose();
      },
    },
    scenes,
    title,
    docked,
    hudCanvas,
    probe,
    pauseRoot,
    gameOverRoot,
    controlsRoot,
    gameRoot,
    settingsRoot,
    fpsRoot,
    saveBoot,
    galaxy,
    galaxyById,
    pending,
    launchSequence,
    uiController,
    redrawGate,
    frame,
    renderFrame,
    showBootFailure,
    publishFailure,
    probePublisher,
    syncStatusOverlay,
    ensureSelection,
    refreshStationChrome,
    renderStation,
    syncStationNav,
    fitContext,
    commitProfile,
    navigateByKey,
    flushQueuedEdges,
    navigateStation,
    setStationPage,
    setFlightStatusPage: flightStatusController.setFlightStatusPage,
    sortMarket,
    selectMarketRow,
    activateMarketRow,
    clearSaveForNewGame,
    closeSaveScreen,
    manualSave,
    writeManualSave,
    loadFromSave,
    autosave,
    selectChartSystem,
    setChartCamera,
    handleFind,
    persistSettings,
    resume,
    openControls,
    openSettings,
    backToPause,
    resetAllSettings,
    applyQuality,
    syncQualityToggle,
    applyShowFps,
    onSubpanelKeyDown,
  });

  return {
    start: lifecycle.start,
    resize: lifecycle.resize,
    pause,
    resume,
    isPaused: () => ctx.runtime.paused,
    enterContextLoss,
    exitContextLoss,
    clearInput: () => {
      ctx.runtime.input?.clearAll();
    },
    focusLost,
    shown: () => {
      redrawGate.request();
    },
    leaveNeedsConfirm: () =>
      leaveNeedsConfirm(
        ctx.core.state?.mode,
        ctx.runtime.gameOver,
        ctx.runtime.disposed || ctx.runtime.failed,
      ),
    dispose: () => {
      cardHost.dispose();
      lifecycle.dispose();
    },
  };
}
