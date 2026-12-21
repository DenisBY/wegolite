// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The typed session context (Phase 8, D-12 step 1, ARCHITECTURE.md section 4.1).
 *
 * Every mutable closure-level variable of `createGameSession` lives in one
 * `SessionState`, grouped by concern. A session module reads and writes a live
 * field through `ctx.<group>.<field>` at the moment it needs it, and never keeps
 * a copy of a live field beyond one call (G-8): the flight state, the scene and
 * the system are all replaced by a load or a jump, so a held copy would point at
 * a dead object.
 *
 * The immutable wiring (the options the session was built from, its queues and
 * its one-shot controllers) is `SessionDeps`; it never changes after
 * construction and is deliberately not part of `SessionState`.
 *
 * This module is types and one factory only: it holds no behaviour, so the
 * split steps that follow can move code without moving state. Its imports are
 * type-only except for the factories that build today's initial values.
 */

import type * as THREE from "three";
import type {
  Commodity,
  CommodityUnit,
  Equipment,
  Labels,
  StationSpec,
  System,
} from "../../content/types.js";
import type { CommsStrings } from "../../content/schemas/comms.js";
import type { DockFeedback } from "../dock-feedback.js";
import { createDockFeedback } from "../dock-feedback.js";
import type { GameLoop } from "../game-loop.js";
import type {
  GameSessionSave,
  SessionFaults,
  StationPending,
} from "../game-session.js";
import type { HintController } from "../hints.js";
import type { LaunchSequence } from "../launch-sequence.js";
import type {
  WegoliteHyperspaceLastJump,
  WegoliteLastTradeProbe,
  WegoliteProbe,
  WegoliteSaveProbe,
} from "../probe.js";
import type { RedrawGate } from "../redraw-gate.js";
import type { SceneManager } from "../scene-manager.js";
import { AI_DEFAULT } from "./test-flags.js";
import type { TestFlags } from "./test-flags.js";
import type { StationRecords } from "./station-install.js";
import type { TrafficContent } from "./traffic.js";
import { createHeatWarningState } from "../heat-warning.js";
import type { HeatWarningState } from "../heat-warning.js";
import { createJettisonGuardState } from "../jettison-guard.js";
import type { JettisonGuardState } from "../jettison-guard.js";
import { createLaunchGuardState } from "../launch-guard.js";
import type { LaunchGuardState } from "../launch-guard.js";
import type { WorldLifecycle } from "./world-lifecycle.js";
import type { KeyboardInputSource } from "../../input/keyboard.js";
import type { InputContext } from "../../input/actions.js";
import type { BindingMap } from "../../input/bindings.js";
import type { AssetCache } from "../../render/asset-cache.js";
import type { Hud } from "../../render/hud/hud.js";
import type { HudModel } from "../../render/hud/draw.js";
import type { MessageQueue } from "../../render/hud/messages.js";
import type { SystemScene } from "../../render/system-scene.js";
import type { SettingsV1 } from "../../settings/schema.js";
import type { SaveStatus } from "../../persistence/store.js";
import type { HullTable } from "../../sim/combat/hit.js";
import type { InternalDamageFacts } from "../../sim/combat/internal-damage.js";
import type { PlayerCombatState } from "../../sim/combat/state.js";
import type { Command } from "../../sim/commands.js";
import type {
  HyperspaceRefusal,
  LegalStatus,
  PlayerDeathCause,
} from "../../sim/events.js";
import type { Market } from "../../sim/economy/market.js";
import type { DockGeometry } from "../../sim/dock/geometry.js";
import type { FlightConfig } from "../../sim/flight/config.js";
import type {
  PlayerController,
  ScriptedLaunchController,
} from "../../sim/flight/controller.js";
import type { FlightPose, FlightState } from "../../sim/flight/state.js";
import { identity, vec } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";
import type { PlayerProfile } from "../../sim/player/profile.js";
import { newProfile } from "../../sim/player/profile.js";
import type { InputFrame } from "../../sim/state.js";
import type { SystemLayout } from "../../sim/world/layout.js";
import type { ChartOverlay } from "../../ui/chart.js";
import type { FlightStatusMount } from "../../ui/flight-status.js";
import type { ChartCamera } from "../../ui/chart-model.js";
import { galaxyPreset } from "../../ui/chart-model.js";
import type { ControlsPanel } from "../../ui/controls.js";
import type { DockingReport, MarketSort } from "../../ui/station-model.js";
import type { FpsCounter } from "../../ui/fps-counter.js";
import type { GameOverOverlay } from "../../ui/game-over.js";
import type { PauseOverlay } from "../../ui/pause.js";
import type { SaveLoadScreen } from "../../ui/save-load.js";
import type { SettingsPanel } from "../../ui/settings-panel.js";
import type { StationNav } from "../../ui/station-nav.js";
import type { StationScreen, StationShell } from "../../ui/station.js";
import type { TitleScreen } from "../../ui/title.js";

/** The weapon and ident message kinds that share the one-second gate. */
export const COMBAT_MESSAGE_KINDS = [
  "overheat",
  "noEnergy",
  "identEngaged",
  "identLocked",
  "identLost",
  "identOff",
] as const;

export type CombatMessageKind = (typeof COMBAT_MESSAGE_KINDS)[number];

/** The flight time each message kind last posted at, `null` before the first. */
export type CombatMessageTimes = Record<CombatMessageKind, number | null>;

/** A fresh table: every kind may post immediately. */
export function createCombatMessageTimes(): CombatMessageTimes {
  return {
    overheat: null,
    noEnergy: null,
    identEngaged: null,
    identLocked: null,
    identLost: null,
    identOff: null,
  };
}

/** The session's world: the live flight state and everything derived from it. */
export interface SessionCore {
  /** D-01: the system is mutable once a jump can install a new scene. */
  system: System;
  state: FlightState | undefined;
  layout: SystemLayout | undefined;
  config: FlightConfig | undefined;
  dockGeometry: DockGeometry | undefined;
  scene: SystemScene | undefined;
  /**
   * The station of `system` (Phase 22.1): `stationDef`, `stationKey` and
   * `dockGeometry` are always the station of the system in this same struct,
   * assigned in the same commit block as `system`, `scene` and `layout`.
   */
  stationDef: StationSpec | undefined;
  stationKey: string | undefined;
  /** Every kind's spec and dock record, loaded once at boot. */
  stationRecords: StationRecords | undefined;
  equipmentCatalogue: readonly Equipment[] | undefined;
  commodities: readonly Commodity[] | undefined;
  labels: Labels | undefined;
  /**
   * The compiled comms strings (plan 23-13, D-09), loaded once at boot: the
   * HUD expands a `commsMessage` event's key from them. Static content.
   */
  comms: CommsStrings | undefined;
  commodityUnits: ReadonlyMap<string, CommodityUnit>;
  /** Economy state lives beside the flight state, never inside it (D-10). */
  profile: PlayerProfile;
  lastDockClockDelta: number;
  /**
   * The profile's equipment as a set, rebuilt only when the list changes
   * (profiles are immutable, so the array identity is the cache key).
   */
  equipmentSetSource: readonly string[] | undefined;
  equipmentSetCache: ReadonlySet<string>;
  /**
   * The profile, equipment catalogue and commodities the internal-damage facts
   * were built from (Phase 19, D-01): the cache is rebuilt only when any of the
   * three identities changes, so the fixed step does not rebuild it 120 times a
   * second and the step after a damage commit sees the damaged key gone.
   */
  internalDamageKey:
    | {
        readonly profile: PlayerProfile;
        readonly catalogue: readonly Equipment[];
        readonly commodities: readonly Commodity[];
      }
    | undefined;
  internalDamageCache: InternalDamageFacts | undefined;
  /** Market lifetime (D-17/D-18/D-19): generated once from the persisted seed. */
  market: Market | undefined;
  marketSeed: number | undefined;
  /** The committed hyperspace target; session state that travels in every save. */
  hyperspaceTargetId: string | undefined;
  lastJump: WegoliteHyperspaceLastJump | null;
  lastRefusal: { reason: HyperspaceRefusal } | null;
  previousPose: FlightPose;
  currentPose: FlightPose;
  previousCameraWorld: Vec3 | undefined;
  currentFrame: InputFrame;
  launchSeen: boolean;
  lastScrapeMessageTime: number | null;
  /**
   * When each combat or ident message kind last posted, so a held fire key
   * cannot flood the message line (OQ5, Pitfall 9). Cleared on Load, where the
   * flight clock is replaced.
   */
  lastCombatMessageTimes: CombatMessageTimes;
  /**
   * The jettison confirmation (D-04). Session state on the flight tick: never
   * saved or hashed; reset at launch, at docking and on Load, where the tick is
   * replaced.
   */
  jettisonGuard: JettisonGuardState;
  /**
   * Whether the next approach to half of the CT gauge shows "Cabin overheating"
   * (D-01). Session state: never saved or hashed; it starts new where the
   * message queue is emptied (a Load and a death), since a line cleared with
   * the queue must not stay spent. Docking cools the cabin to 60, which arms it
   * by itself.
   */
  heatWarning: HeatWarningState;
  /**
   * A "Cabin overheating" line asked for and not yet posted (D-01, review
   * WR-01): the sim driver sets it on the fixed step that spends
   * `heatWarning`, and the next rendered frame posts the line once and clears
   * it. Session state, never saved or hashed; reset with `heatWarning`.
   */
  heatWarningPending: boolean;
  /**
   * The question before a launch with restricted cargo (D-07). Session state:
   * never saved or hashed; forgotten when the player leaves Home, at launch,
   * at docking and on Load.
   */
  launchGuard: LaunchGuardState;
  /**
   * The legal status the player was last told (D-03): the HUD line shows only
   * when the live word differs. Session state, never saved or hashed.
   */
  announcedStatus: LegalStatus;
  /**
   * What the last docking reported, for the block on docked Home (D-05,
   * G-25-4, D-11): the rescue lines and the fine's lines and legal status, or
   * null. Session state, never saved: null after a launch and on Load.
   */
  dockReport: DockingReport | null;
  /** Replaced, not cleared, on Load: a fresh instance drops both envelopes. */
  dockFeedback: DockFeedback;
  lastModel: HudModel | undefined;
  /**
   * The world lifecycle (plan 08-15): undefined until start-up creates it, then
   * read live by the sim driver and the lifecycle points. Never copied.
   */
  worldLifecycle: WorldLifecycle | undefined;
  /**
   * The NPC traffic content (plan 12-08): the populator records and the step's
   * ship masses. Loaded once at start-up, and only when traffic is on, so it is
   * undefined with traffic off and until the boot load has finished. Static
   * content: it holds no entity id and no world state, and it is read live by
   * the populate closure and by the sim driver.
   */
  npcTraffic: TrafficContent | undefined;
  /**
   * The player's combat state (CBT-04 to CBT-07): view, laser temperatures,
   * shields, energy and the ident. Created beside the flight state on a new
   * game, a Continue and a Load (a combat state is not saved, so a resumed game
   * starts pristine), carried across a hyperspace jump and cleared on dispose.
   * Simulation state only; it holds no entity id.
   */
  combat: PlayerCombatState | undefined;
  /**
   * The hull table for the hit rule (CBT-07, D-01), built from the lazily
   * loaded hull chunk. Loaded with the NPC catalogue and only with traffic on,
   * so it is undefined with traffic off and until the boot load has finished.
   * Static content keyed by spec key.
   */
  hulls: HullTable | undefined;
  /**
   * The compiled ident names of the static targets, pods and plates, keyed by
   * spec key (plan 18-06, CBT-17): the static artifact's `names`, installed
   * from the boot load. Loaded with the static hulls and only with traffic on,
   * so it is undefined with traffic off (the lock message then prints the
   * key) and until the boot load has finished. Static content; no entity id.
   */
  targetNames: ReadonlyMap<string, string> | undefined;
}

/** The station computer's own state; the UI is purely presentational. */
export interface SessionStationState {
  stationScreen: StationScreen;
  stationSelection: string;
  stationPending: StationPending;
  stationNotice: string;
  stationMessage: string;
  stationSaveNotice: string;
  /** Status 1 / Manifest 2; 1 elsewhere. */
  stationPage: 1 | 2;
  /**
   * The laser key whose facing selection is open on F3, or null on the main
   * list (CBT-05). Cleared whenever the station screen changes.
   */
  outfittingFacingFor: string | null;
  /**
   * The F8 heading-click sort (quick task 261118-cyo), or null for the
   * catalogue order. Session state only: not saved and not on the probe.
   */
  marketSort: MarketSort;
  lastTrade: WegoliteLastTradeProbe | null;
  stationNav: StationNav | undefined;
}

/** Navigation state (D-01/D-02/D-06); the chart freezes the loop. */
export interface SessionChartState {
  chart: ChartOverlay | undefined;
  chartOpen: boolean;
  /** D-01/D-06: one continuous camera; the local and galaxy views are presets. */
  chartCamera: ChartCamera;
  chartPreset: "local" | "galaxy";
  chartSelectedId: string | undefined;
  /** The Find planet text (quick task 261118-cyo); empty on every chart open. */
  chartFindQuery: string;
  /** The Find planet matches in system-index order. */
  chartFindMatches: readonly string[];
  /** The selected match's position in `chartFindMatches`. */
  chartFindIndex: number;
  contextBeforeChart: InputContext;
}

/** The read-only F5 status overlay in flight (Phase 24, D-07). */
export interface SessionFlightStatusState {
  /** The overlay's DOM mount; it holds a panel only while `open`. */
  mount: FlightStatusMount | undefined;
  open: boolean;
  /** The page shown: 1 the status fields, 2 the manifest. */
  page: 1 | 2;
  contextBefore: InputContext;
}

/**
 * What the save slot holds, as the F2 slot line names it (Phase 26.1, D-10,
 * SAVE-R4): the saved system's id and the saved clock. The line resolves the
 * id to a name when it is shown, because the galaxy map the name comes from
 * is filled only when the session starts, after the boot save is recorded.
 */
export interface StoredSlot {
  readonly systemId: string;
  readonly clockSeconds: number;
}

/** The F2 Save/Load screen (D-20..D-23) and the autosave bookkeeping. */
export interface SessionSaveState {
  saveLoad: SaveLoadScreen | undefined;
  saveScreenOpen: boolean;
  contextBeforeSaveScreen: InputContext;
  saveScreenNotice: string;
  /** DOCK-07: the boot status is sticky for the session. */
  saveStatus: SaveStatus;
  saveRevision: number;
  saveAttempts: number;
  saveWrites: number;
  saveCommitted: number;
  saveCommittedRevision: number;
  saveLastClock: number | null;
  /**
   * The stored save the F2 slot line shows, or null when the slot holds no
   * save this session read or wrote (Phase 26.1, D-10). Set from the boot save
   * by the save controller, on every committed write, on a Load and cleared by
   * a committed New-game clear. Not the probe's `saveLastClock`, which keeps
   * its own meaning.
   */
  saveSlot: StoredSlot | null;
  saveSkipReason: string;
  saveUnavailable: boolean;
  /** A manual Save is a single confirmed request; the flag coalesces a double-press. */
  manualSavePending: boolean;
  loadingSave: boolean;
  /**
   * D-05: a write or clear found the slot changed behind this session's back
   * (another tab, or a build left open across an update). Once set, the
   * session never writes or clears the slot again, by any route, and stays
   * playable.
   */
  saveSlotChanged: boolean;
  /**
   * An autosave refused because an in-session Load was in flight. The Load's
   * `finally` runs it once when the Load installs nothing; an installed Load
   * drops it, because it replaced the state that autosave would have written.
   */
  autosaveDeferred: boolean;
  /**
   * Bumped by every `closeSaveScreen` of an open F2 screen. An in-session Load
   * captures it before its IndexedDB read and installs nothing when it changed
   * across the await, so a Load the player walked away from never lands on a
   * reopened screen (quick 261124-pze F5).
   */
  saveScreenGeneration: number;
}

/** Frame loop, input, overlays and the lifecycle flags. */
export interface SessionRuntime {
  hud: Hud | undefined;
  input: KeyboardInputSource | undefined;
  loop: GameLoop | undefined;
  settings: SettingsV1 | undefined;
  bindings: BindingMap | undefined;
  hints: HintController | undefined;
  pauseOverlay: PauseOverlay | undefined;
  /** The game-over view (Phase 20), created and disposed with the session. */
  gameOverOverlay: GameOverOverlay | undefined;
  controlsPanel: ControlsPanel | undefined;
  settingsPanel: SettingsPanel | undefined;
  /** Settings > Show FPS counter: the footer readout, ticked once per frame. */
  fpsCounter: FpsCounter | undefined;
  paused: boolean;
  /** QUAL-05: set from the context-loss event until the restore. */
  contextLost: boolean;
  /**
   * DEATH-06: the session latch. Set once, synchronously, inside the dispatch of
   * the lethal tick's `playerDestroyed` (`latchGameOver`), before any later
   * step, frame, timer or key handler can run; never cleared (game over is a
   * page reload, D-12). Every save path checks it before any other guard.
   */
  gameOver: boolean;
  /** Wall seconds since the death: the presentation clock (D-01, advanced by the frame loop). */
  gameOverSeconds: number;
  /** What killed the player: the first `playerDestroyed`'s cause, kept as data. */
  gameOverCause: PlayerDeathCause | undefined;
  /** Set by any accepted `?test=1` live-state mutation; autosave refuses a tainted profile. */
  testTainted: boolean;
  /** `?test=1` is read once at boot; a Load rebinds the hook only when enabled (G-8). */
  testHookEnabled: boolean;
  /**
   * The `?test=1` flag family, parsed once at start-up from the page URL
   * (D-10); the manual clock and the traffic setting read it from here.
   */
  testFlags: TestFlags;
  lastMs: number;
  /**
   * Wall seconds spent docked, not paused and not under the manual clock
   * (quick task 261117-u3m). The frame loop adds its frame delta while docked;
   * the render driver adds this to the flight time to make the message rows'
   * clock, because the ship's flight time stands still while docked
   * (`src/sim/flight/step.ts:374-382`) and Oolite counts the rows down on
   * every screen, docked ones included (`Universe.m:4735-4736`, `4810-4827`).
   */
  dockedMessageSeconds: number;
  rafId: number;
  /**
   * The id of the one animation frame `swapSystem` waits on (0 when none), so
   * `dispose()` can cancel it beside `rafId` (Phase 8, plan 08-12).
   */
  swapRafId: number;
  disposed: boolean;
  /**
   * Set when a failure surface froze the session and asks for a reload (the
   * hyperspace arrival failure); never cleared. The flight cannot resume, so
   * leaving the page asks nothing (code review IN-04).
   */
  failed: boolean;
  /** Set synchronously on the first `start()` call (`state` is assigned after two awaits). */
  starting: boolean;
  /**
   * The number of NPC AI-fault warnings the session printed (quick 261212-dnv),
   * one per faulted entity per world. Summed over the page session and never
   * reset by a dock, a jump or a Load; the probe publishes it as
   * `probe.sim.aiFaults`.
   */
  aiFaults: number;
}

/** Every mutable field of the session, grouped by concern (ARCHITECTURE.md 4.1). */
export interface SessionState {
  readonly core: SessionCore;
  readonly station: SessionStationState;
  readonly chart: SessionChartState;
  readonly flightStatus: SessionFlightStatusState;
  readonly save: SessionSaveState;
  readonly runtime: SessionRuntime;
}

/**
 * The immutable wiring `createGameSession` builds once. None of these values is
 * reassigned for the life of the session, so a module may hold them directly.
 */
export interface SessionDeps {
  readonly renderer: THREE.WebGLRenderer;
  readonly assets: AssetCache;
  readonly scenes: SceneManager;
  readonly title: TitleScreen;
  readonly docked: StationShell;
  readonly hudCanvas: HTMLCanvasElement;
  readonly probe: WegoliteProbe;
  readonly pauseRoot: HTMLElement;
  /** The `#game-over` overlay root (Phase 20). */
  readonly gameOverRoot: HTMLElement;
  readonly controlsRoot: HTMLElement;
  readonly settingsRoot: HTMLElement;
  readonly gameRoot: HTMLElement;
  readonly saveBoot: GameSessionSave;
  readonly onProfileChanged: (profile: PlayerProfile) => void;
  /** D-18: test-only failure injection. */
  readonly faults: SessionFaults | undefined;
  readonly galaxy: readonly System[];
  readonly galaxyById: Map<string, System>;
  readonly player: PlayerController;
  readonly scripted: ScriptedLaunchController;
  readonly pending: Command[];
  readonly uiController: AbortController;
  readonly saveProbe: WegoliteSaveProbe;
  readonly redrawGate: RedrawGate;
  readonly messages: MessageQueue;
  readonly launchSequence: LaunchSequence;
}

/** What `createSessionState` needs: the boot system and the boot save status. */
export interface SessionStateInit {
  readonly system: System;
  readonly saveStatus: SaveStatus;
  /** The probe's short skip reason derived from `saveStatus`. */
  readonly saveSkipReason: string;
}

/**
 * Build the session state with today's initial values: nothing loaded, the home
 * station screen, the galaxy chart preset and the boot save status.
 */
export function createSessionState(init: SessionStateInit): SessionState {
  const previousPose: FlightPose = {
    position: vec(0, 0, 0),
    orientation: identity(),
  };
  return {
    core: {
      system: init.system,
      state: undefined,
      layout: undefined,
      config: undefined,
      dockGeometry: undefined,
      scene: undefined,
      stationDef: undefined,
      stationKey: undefined,
      stationRecords: undefined,
      equipmentCatalogue: undefined,
      commodities: undefined,
      labels: undefined,
      comms: undefined,
      commodityUnits: new Map(),
      profile: newProfile(),
      lastDockClockDelta: 0,
      equipmentSetSource: undefined,
      equipmentSetCache: new Set(),
      internalDamageKey: undefined,
      internalDamageCache: undefined,
      market: undefined,
      marketSeed: undefined,
      hyperspaceTargetId: undefined,
      lastJump: null,
      lastRefusal: null,
      previousPose,
      currentPose: previousPose,
      previousCameraWorld: undefined,
      currentFrame: { pitch: 0, roll: 0, speed: 0, precision: false },
      launchSeen: false,
      lastScrapeMessageTime: null,
      lastCombatMessageTimes: createCombatMessageTimes(),
      jettisonGuard: createJettisonGuardState(),
      heatWarning: createHeatWarningState(),
      heatWarningPending: false,
      launchGuard: createLaunchGuardState(),
      announcedStatus: "clean",
      dockReport: null,
      dockFeedback: createDockFeedback(),
      lastModel: undefined,
      worldLifecycle: undefined,
      npcTraffic: undefined,
      combat: undefined,
      hulls: undefined,
      targetNames: undefined,
    },
    station: {
      stationScreen: "home",
      stationSelection: "",
      stationPending: null,
      stationNotice: "",
      stationMessage: "",
      stationSaveNotice: "",
      stationPage: 1,
      outfittingFacingFor: null,
      marketSort: null,
      lastTrade: null,
      stationNav: undefined,
    },
    chart: {
      chart: undefined,
      chartOpen: false,
      chartCamera: galaxyPreset(),
      chartPreset: "local",
      chartSelectedId: undefined,
      chartFindQuery: "",
      chartFindMatches: [],
      chartFindIndex: 0,
      contextBeforeChart: "flight",
    },
    flightStatus: {
      mount: undefined,
      open: false,
      page: 1,
      contextBefore: "flight",
    },
    save: {
      saveLoad: undefined,
      saveScreenOpen: false,
      contextBeforeSaveScreen: "dockHome",
      saveScreenNotice: "",
      saveStatus: init.saveStatus,
      saveRevision: 0,
      saveAttempts: 0,
      saveWrites: 0,
      saveCommitted: 0,
      saveCommittedRevision: 0,
      saveLastClock: null,
      saveSlot: null,
      saveSkipReason: init.saveSkipReason,
      saveUnavailable: init.saveStatus === "unavailable",
      manualSavePending: false,
      saveScreenGeneration: 0,
      loadingSave: false,
      saveSlotChanged: false,
      autosaveDeferred: false,
    },
    runtime: {
      hud: undefined,
      input: undefined,
      loop: undefined,
      settings: undefined,
      bindings: undefined,
      hints: undefined,
      pauseOverlay: undefined,
      gameOverOverlay: undefined,
      controlsPanel: undefined,
      settingsPanel: undefined,
      fpsCounter: undefined,
      paused: false,
      contextLost: false,
      gameOver: false,
      gameOverSeconds: 0,
      gameOverCause: undefined,
      testTainted: false,
      testHookEnabled: false,
      testFlags: {
        hook: false,
        manualClock: false,
        traffic: true,
        ai: AI_DEFAULT,
        repop: AI_DEFAULT,
      },
      lastMs: 0,
      dockedMessageSeconds: 0,
      rafId: 0,
      swapRafId: 0,
      disposed: false,
      failed: false,
      starting: false,
      aiFaults: 0,
    },
  };
}
