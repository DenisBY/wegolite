// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The save controller (Phase 8, D-12 step 6, ARCHITECTURE.md section 4.2).
 *
 * Autosave, the manual Save, the in-session Load, the New-game clear and the F2
 * Save/Load screen. The bodies are the ones `createGameSession` carried before
 * the split, reading live fields through `ctx` at every call (G-8): the guard
 * order, the triggers and the bytes written do not change, because
 * `snapshotOrRefusal` still builds the one `SaveInputs` both producers use.
 * The slot only ever holds a docked state, as in Oolite (Phase 26.1, D-01):
 * every producer refuses a snapshot while the ship is not docked, with the
 * skip reason "in-flight".
 * Every write and clear is a compare-and-set in the store (D-05): a result
 * with the reason "changed" latches the session's write path off for good,
 * with a notice, and only the boot read and an installed Load adopt a blob;
 * an installed Load also clears the latch, since the session then writes
 * against the slot it read.
 *
 * Every collaborator `loadFromSave` calls arrives through `SaveControllerDeps`
 * (the save store through `saveBoot`, the message queue, the probe publisher's
 * functions, the station refresh functions, the scene entry), so a Node test
 * drives the real function with recording doubles. The controller registers no
 * listener on construction.
 *
 * Deliberate deviations from a verbatim move, all inert in normal play:
 * `closeSaveScreen` returns before touching `document` when there is none, and
 * the continuations of `clearSaveForNewGame` and of `queueSnapshot` return when
 * the session was disposed during their await (the post-read check in
 * `loadFromSave` already existed).
 */

import type { System } from "../../content/types.js";
import type { ActionId } from "../../input/actions.js";
import {
  combatFromSave,
  profileFromSave,
  queueAutosave,
  restoreFromSave,
  snapshotForSave,
} from "../../persistence/autosave.js";
import { parseSave } from "../../persistence/save.js";
import type { SaveInputs, SaveParseFailure } from "../../persistence/save.js";
import type { SaveStatus } from "../../persistence/store.js";
import { formatClock } from "../../render/hud/format.js";
import type { MessageQueue } from "../../render/hud/messages.js";
import { poseOf } from "../../sim/flight/state.js";
import type { FlightState } from "../../sim/flight/state.js";
import { legalStatusWord } from "../../sim/law/legal-status.js";
import { deriveSystemLayout } from "../../sim/world/layout.js";
import type { SystemLayout } from "../../sim/world/layout.js";
import type { StationShell } from "../../ui/station.js";
import { createDockFeedback } from "../dock-feedback.js";
import type { GameSessionSave } from "../game-session.js";
import { createHeatWarningState } from "../heat-warning.js";
import { createJettisonGuardState } from "../jettison-guard.js";
import { createLaunchGuardState } from "../launch-guard.js";
import type { WegoliteProbe } from "../probe.js";
import { createCombatMessageTimes } from "./context.js";
import type { SessionState, StoredSlot } from "./context.js";
import { toTuple } from "./probe-publisher.js";
import { ensureStationHulls, stationFor } from "./station-install.js";
import { restoreWorldAnchor } from "./world-lifecycle.js";

/** What the controller calls outside the session context. */
export interface SaveControllerDeps {
  /** The injected store port and the boot allow-lists; never IndexedDB directly. */
  readonly saveBoot: GameSessionSave;
  readonly galaxyById: ReadonlyMap<string, System>;
  readonly docked: Pick<StationShell, "show" | "hide">;
  readonly hudCanvas: Pick<HTMLCanvasElement, "hidden">;
  /** The page probe; a Load publishes `probe.restore` once. */
  readonly probe: Pick<WegoliteProbe, "restore">;
  readonly messages: Pick<MessageQueue, "clear">;
  /** Resolve and install a destination system scene; throws before any switch. */
  readonly enterSystemById: (id: string) => SystemLayout;
  /** The global `#status` overlay naming the live system. */
  readonly syncStatusOverlay: () => void;
  readonly renderFrame: (alpha: number) => void;
  readonly renderStation: () => void;
  readonly syncStationNav: () => void;
  readonly ensureSelection: () => void;
  /** The probe publisher's functions (G-8: the hook rebinds on a Load). */
  readonly updateProbe: () => void;
  readonly syncSaveProbe: () => void;
  readonly syncEconomyProbe: () => void;
  readonly bindTestHook: (activeState: FlightState) => void;
}

/**
 * What the New-game clear did (D-05). The start stops only on "changed".
 */
export type ClearOutcome = "cleared" | "skipped" | "unavailable" | "changed";

export function isStoreUnavailable(reason: string | undefined): boolean {
  return (
    reason === "unavailable" ||
    reason === "version" ||
    reason === "blocked" ||
    reason === "disposed" ||
    reason === "timeout"
  );
}

/**
 * Only a blob this build positively owns may be replaced. `unavailable` (the
 * read failed or the database would not open) and `unreadable` are
 * untouchable: the writer must never overwrite something it could not read.
 */
export function canOverwrite(status: SaveStatus): boolean {
  return status === "absent" || status === "valid";
}

/**
 * Only a blob this build positively understands may be deleted. A corrupt
 * v1-shaped blob is eligible (boot already copied it aside); `future`,
 * `unreadable` and `unavailable` are not.
 */
export function canClear(status: SaveStatus): boolean {
  return status === "absent" || status === "valid" || status === "corrupt";
}

/**
 * D-05: what the player sees once a write or clear found the slot changed
 * behind this session's back (RESEARCH Pattern 2).
 */
const SLOT_CHANGED_NOTICE =
  "Your save was changed in another tab. Reload to continue from it.";

/** The probe's short reason for a skipped autosave or clear. */
export function statusSkipReason(status: SaveStatus): string {
  if (status === "future") return "future";
  if (status === "unreadable") return "unreadable";
  if (status === "unavailable") return "unavailable";
  // A corrupt blob is recognised but not overwritable (`canOverwrite`), so
  // its reason must be visible rather than silently blank.
  if (status === "corrupt") return "corrupt";
  return "";
}

export function createSaveController(
  ctx: SessionState,
  deps: SaveControllerDeps,
) {
  const {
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
    updateProbe,
    syncSaveProbe,
    bindTestHook,
  } = deps;

  /** The slot line's record of a save of `systemId` at `clockSeconds`. */
  function storedSlot(systemId: string, clockSeconds: number): StoredSlot {
    return { systemId, clockSeconds };
  }

  // D-10 (SAVE-R4): the slot line starts from the save boot read, never from
  // the live session.
  if (saveBoot.status === "valid" && saveBoot.save !== undefined) {
    ctx.save.saveSlot = storedSlot(
      saveBoot.save.system.id,
      saveBoot.save.clockSeconds,
    );
  }

  /** Publish one app-owned save notice on the F2 screen and station footer. */
  function setSaveNotice(text: string): void {
    ctx.save.saveScreenNotice = text;
    ctx.station.stationSaveNotice = text;
    ctx.save.saveLoad?.setNotice(text);
    syncSaveProbe();
  }

  /**
   * A notice for the F2 screen only. The station footer keeps its own line,
   * because a Load's install clears only the screen's notice.
   */
  function setSaveScreenNotice(text: string): void {
    ctx.save.saveScreenNotice = text;
    ctx.save.saveLoad?.setNotice(text);
    syncSaveProbe();
  }

  /**
   * D-05: a write or clear found the slot changed. The session latches its
   * write path off for good, says so, and stays playable.
   */
  function latchChangedSlot(): void {
    ctx.save.saveSlotChanged = true;
    ctx.save.saveSkipReason = "changed";
    setSaveNotice(SLOT_CHANGED_NOTICE);
  }

  /**
   * D-05: after the latch every route refuses with the skip reason "changed",
   * ahead of the status checks. True when it refused.
   */
  function refuseChangedSlot(): boolean {
    if (!ctx.save.saveSlotChanged) return false;
    ctx.save.saveSkipReason = "changed";
    syncSaveProbe();
    return true;
  }

  /**
   * Build the one schema input set used by both the autosave anchors and the
   * manual F2 Save, so the two producers can never diverge (D-21). The epoch
   * comes from the live world lifecycle; without one the snapshot is not ready
   * (a session always creates its lifecycle before its state). The standing
   * comes from the live combat state, which a session installs and drops
   * together with its state.
   *
   * Only a docked state has a snapshot (Phase 26.1, D-01): the refusal names
   * "in-flight" for the launch tunnel, free flight and any later mode, so a
   * new mode fails closed.
   */
  function snapshotOrRefusal():
    | { readonly kind: "ready"; readonly inputs: SaveInputs }
    | { readonly kind: "refused"; readonly reason: "in-flight" | "not-ready" } {
    const currentState = ctx.core.state;
    // DEATH-06, second layer: a latched session or a dead state has no
    // snapshot, so the `snapshotForSave` refusal is never reached from here.
    if (ctx.runtime.gameOver || currentState?.mode === "dead") {
      return { kind: "refused", reason: "not-ready" };
    }
    if (currentState !== undefined && currentState.mode !== "docked") {
      return { kind: "refused", reason: "in-flight" };
    }
    const lifecycle = ctx.core.worldLifecycle;
    const currentCombat = ctx.core.combat;
    const currentStationKey = ctx.core.stationKey;
    const currentMarket = ctx.core.market;
    const catalogue = ctx.core.commodities;
    if (
      currentState === undefined ||
      currentCombat === undefined ||
      currentStationKey === undefined ||
      currentMarket === undefined ||
      catalogue === undefined ||
      lifecycle === undefined
    ) {
      return { kind: "refused", reason: "not-ready" };
    }
    return {
      kind: "ready",
      inputs: snapshotForSave(
        currentState,
        ctx.core.profile,
        ctx.core.system,
        { key: currentStationKey },
        currentMarket,
        catalogue,
        lifecycle,
        currentCombat,
        ctx.core.hyperspaceTargetId,
      ),
    };
  }

  /** The snapshot inputs, or nothing when `snapshotOrRefusal` refuses. */
  function buildSnapshotInputs(): SaveInputs | undefined {
    const snapshot = snapshotOrRefusal();
    return snapshot.kind === "ready" ? snapshot.inputs : undefined;
  }

  /**
   * Encode and queue one snapshot on the one serialized revision queue. The
   * probe only publishes a committed revision, clock and notice when the
   * transaction completes.
   */
  function queueSnapshot(inputs: SaveInputs, manual: boolean): void {
    // DEATH-06, defence in depth: nothing queues, and nothing is counted, for
    // a latched session or a dead state, whatever producer asks.
    if (ctx.runtime.gameOver || ctx.core.state?.mode === "dead") return;
    ctx.save.saveRevision += 1;
    const revision = ctx.save.saveRevision;
    ctx.save.saveWrites += 1;
    ctx.save.saveSkipReason = "";
    syncSaveProbe();
    // The frame loop never awaits this; `queueAutosave` cannot reject.
    void queueAutosave(saveBoot.store, revision, inputs, saveBoot.allow).then(
      (result) => {
        // Disposed while the write was in flight: touch nothing (T-08-42).
        if (ctx.runtime.disposed) return;
        if (manual) ctx.save.manualSavePending = false;
        if (result.committed) {
          ctx.save.saveCommitted += 1;
          ctx.save.saveCommittedRevision = revision;
          ctx.save.saveLastClock = inputs.clockSeconds;
          ctx.save.saveSlot = storedSlot(inputs.systemId, inputs.clockSeconds);
          ctx.save.saveStatus = "valid";
          // A write queued before the death lands as the pre-death anchor; it
          // must not hide the refusals that followed the latch (DEATH-06).
          // Likewise a write queued before a changed result (D-05) that still
          // commits leaves the changed reason, because the latch still refuses.
          ctx.save.saveSkipReason = ctx.runtime.gameOver
            ? "dead"
            : ctx.save.saveSlotChanged
              ? "changed"
              : "";
          if (manual) {
            setSaveNotice(`Saved at ${formatClock(inputs.clockSeconds)}`);
          } else {
            ctx.station.stationSaveNotice = "";
          }
        } else if (result.reason === "changed") {
          latchChangedSlot();
        } else if (isStoreUnavailable(result.reason)) {
          ctx.save.saveUnavailable = true;
          ctx.save.saveSkipReason = result.reason ?? "";
          if (manual) setSaveNotice("Save failed — progress not saved");
          else
            ctx.station.stationSaveNotice = "Save failed — progress not saved";
        } else {
          // A rejected snapshot (invalid-save) or a store failure is visible
          // but non-blocking: the in-memory session remains playable.
          ctx.save.saveSkipReason = result.reason ?? "";
          if (manual) setSaveNotice("Save failed — progress not saved");
          else
            ctx.station.stationSaveNotice = "Save failed — progress not saved";
        }
        syncSaveProbe();
        if (!ctx.runtime.disposed) {
          renderStation();
          if (ctx.save.saveScreenOpen)
            ctx.save.saveLoad?.setSlot(saveSlotText());
        }
      },
    );
  }

  /**
   * DOCK-07: a write can only follow a launch or a purchase. A future,
   * unreadable or unavailable blob leaves the write path disabled for the whole
   * session; a tainted profile (any `?test=1` mutation) must never become
   * durable. Every skip is visible in the probe.
   */
  function autosave(): void {
    // WR-03: recorded before every skip, so a test can prove that a dock never
    // even reached this function while the taint guard still suppresses writes.
    ctx.save.saveAttempts += 1;
    // DEATH-06: a latched (dead) session never writes, checked before every
    // other guard so no combination of flags can reach `queueSnapshot`.
    if (ctx.runtime.gameOver) {
      ctx.save.saveSkipReason = "dead";
      syncSaveProbe();
      return;
    }
    // QUAL-05 (T-07-05): no write while the context is lost, before any other
    // guard, and never a queued snapshot (research Pitfall 9).
    if (ctx.runtime.contextLost) {
      ctx.save.saveSkipReason = "recovering";
      syncSaveProbe();
      return;
    }
    if (refuseChangedSlot()) return;
    // T-26.1-33: no write while an in-session Load waits, whichever sink asked
    // (the refuel button has no F2 check), so the Load never adopts a read
    // older than a write of its own session. The refusal is kept: the Load's
    // `finally` runs it once when the Load installs nothing.
    if (ctx.save.loadingSave) {
      ctx.save.autosaveDeferred = true;
      ctx.save.saveSkipReason = "loading";
      syncSaveProbe();
      return;
    }
    if (!canOverwrite(ctx.save.saveStatus)) {
      ctx.save.saveSkipReason = statusSkipReason(ctx.save.saveStatus);
      syncSaveProbe();
      return;
    }
    if (ctx.runtime.testTainted) {
      ctx.save.saveSkipReason = "tainted";
      syncSaveProbe();
      return;
    }
    const snapshot = snapshotOrRefusal();
    if (snapshot.kind === "refused") {
      ctx.save.saveSkipReason = snapshot.reason;
      syncSaveProbe();
      return;
    }
    queueSnapshot(snapshot.inputs, false);
  }

  /**
   * D-21: the manual Save writes the one `autosave` key through the same
   * `snapshotForSave` + `queueAutosave` path. A committed valid slot asks first;
   * only absent/valid slots may be written at all (T-06-15).
   */
  function manualSave(): void {
    ctx.save.saveAttempts += 1;
    // DEATH-06: the latch comes first here too (see `autosave`).
    if (ctx.runtime.gameOver) {
      ctx.save.saveSkipReason = "dead";
      syncSaveProbe();
      return;
    }
    // QUAL-05 (T-07-05): the same recovery guard as autosave, ahead of every
    // other check, so a lost context can never reach queueSnapshot.
    if (ctx.runtime.contextLost) {
      ctx.save.saveSkipReason = "recovering";
      syncSaveProbe();
      return;
    }
    if (ctx.save.manualSavePending) {
      setSaveNotice("Save already in progress");
      return;
    }
    // T-26.1-33: a Save during a Load would commit a write the Load then
    // replaces with an older read; the Load the player asked for wins.
    if (ctx.save.loadingSave) {
      setSaveScreenNotice("Load in progress");
      return;
    }
    if (refuseChangedSlot()) {
      setSaveNotice(SLOT_CHANGED_NOTICE);
      return;
    }
    if (!canOverwrite(ctx.save.saveStatus)) {
      ctx.save.saveSkipReason = statusSkipReason(ctx.save.saveStatus);
      setSaveNotice("Saving is disabled — this save is read-only");
      return;
    }
    if (ctx.runtime.testTainted) {
      ctx.save.saveSkipReason = "tainted";
      setSaveNotice("Save skipped — test changes are not saved");
      return;
    }
    if (ctx.save.saveStatus === "valid") {
      // The committed slot is the only save: ask before replacing it. The
      // dialog's own state is the only gate, so a second Save while it is open
      // does nothing, and a Cancel that closed it leaves the next Save live.
      if (ctx.save.saveLoad?.isConfirming() !== true) {
        ctx.save.saveLoad?.confirmOverwrite();
        updateProbe();
      }
      return;
    }
    writeManualSave();
  }

  /** The confirmed (or absent-slot) manual write; never asks again. */
  function writeManualSave(): void {
    // DEATH-06: also reached directly from `start-session.ts`, so it carries
    // its own latch refusal, before it touches the overwrite dialog.
    if (ctx.runtime.gameOver) {
      ctx.save.saveSkipReason = "dead";
      syncSaveProbe();
      return;
    }
    // A test hook may taint the session after `manualSave` opened the
    // overwrite question, so the confirm checks the taint again.
    if (ctx.runtime.testTainted) {
      ctx.save.saveSkipReason = "tainted";
      setSaveNotice("Save skipped — test changes are not saved");
      return;
    }
    // T-26.1-33 and D-05: the overwrite dialog can be confirmed while a Load
    // waits or after the latch, and the confirmation reaches this directly.
    if (ctx.save.loadingSave) {
      setSaveScreenNotice("Load in progress");
      return;
    }
    if (refuseChangedSlot()) {
      setSaveNotice(SLOT_CHANGED_NOTICE);
      return;
    }
    ctx.save.saveLoad?.cancelOverwrite();
    updateProbe();
    const snapshot = snapshotOrRefusal();
    if (snapshot.kind === "refused") {
      ctx.save.saveSkipReason = snapshot.reason;
      setSaveNotice("Save failed — the game is not ready");
      return;
    }
    ctx.save.manualSavePending = true;
    queueSnapshot(snapshot.inputs, true);
  }

  /**
   * D-23: the app-owned copy for a load that never touched the session.
   * `absent` is not an error state; the rest explain why the blob was refused.
   */
  function loadFailureCopy(reason: SaveParseFailure): string {
    switch (reason) {
      case "absent":
        return "No saved game to load";
      case "future-version":
        return "Save is from a newer version of Wegolite — cannot load";
      case "corrupt":
        return "Save is corrupt — cannot load";
      case "unreadable":
        return "Save could not be read";
    }
  }

  /** Show a failed load on the open overlay; the session is untouched. */
  function failLoad(copy: string): void {
    setSaveNotice(copy);
    updateProbe();
  }

  /**
   * D-22/SAVE-05: in-session Load through the exact boot pipeline.
   *
   * Everything that can throw — the read, the schema and validator, the saved
   * system and layout and the restored state — happens before any live
   * reference moves. A save holds a docked state only (format 7, D-02), so
   * the Load always restores docked, with the saved market verbatim. Only then is the destination
   * scene built, and the install block that follows has no early return. A
   * failure therefore leaves the current scene, state, profile, market and
   * IndexedDB bytes exactly as they were (T-06-16).
   */
  async function loadFromSave(): Promise<void> {
    // DEATH-06: a death never replaces the session through a load either (game
    // over is a page reload, D-12); refuse before any read or install.
    if (ctx.runtime.gameOver) {
      ctx.save.saveSkipReason = "dead";
      syncSaveProbe();
      return;
    }
    const currentInput = ctx.runtime.input;
    const stationRecords = ctx.core.stationRecords;
    const catalogue = ctx.core.commodities;
    if (
      ctx.save.loadingSave ||
      !ctx.save.saveScreenOpen ||
      currentInput === undefined ||
      stationRecords === undefined ||
      catalogue === undefined
    ) {
      return;
    }
    ctx.save.loadingSave = true;
    const generation = ctx.save.saveScreenGeneration;
    let installed = false;
    try {
      const read = await saveBoot.store.read();
      // G-8: F2 may have been closed during the IndexedDB await. A closed, or
      // a closed and reopened, screen must not receive a Load the player
      // walked away from (quick 261124-pze F5).
      if (
        ctx.runtime.disposed ||
        !ctx.save.saveScreenOpen ||
        ctx.save.saveScreenGeneration !== generation
      ) {
        return;
      }
      if (read.kind !== "ok") {
        failLoad(
          read.kind === "absent"
            ? loadFailureCopy("absent")
            : "Save could not be read",
        );
        return;
      }
      // SAVE-01: the same parser and allow-lists as boot.
      const parsed = parseSave(read.raw, saveBoot.allow);
      if (!parsed.ok) {
        failLoad(loadFailureCopy(parsed.reason));
        return;
      }
      const saved = parsed.save;
      const savedSystem = galaxyById.get(saved.system.id);
      if (savedSystem === undefined) {
        failLoad("Save is corrupt — cannot load");
        return;
      }

      // Phase 22.1 (decision O3): with traffic on, the saved system's station
      // hull and ident name are merged before anything is installed, so the
      // first steps after a Load are deterministic and never see a late merge.
      // The Load is already asynchronous here, so awaiting costs nothing; only
      // the hyperspace arrival keeps the fire-and-forget path. A rejected load
      // fails the Load before any live reference moves, like every other
      // failure of this block.
      if (ctx.runtime.testFlags.traffic) {
        let hullsLoaded = true;
        try {
          await ensureStationHulls(ctx, savedSystem.station);
        } catch (error) {
          // The same failures the hyperspace path logs in prefetchStationFor:
          // a dropped chunk, a schema failure, a conflicting merge. The load
          // is no longer memoised once it fails (todo
          // 2026-11-27-static-hull-load-retry, closed in Phase 22.2), so a
          // second Load asks again; the copy still advises a reload.
          console.error(
            `Wegolite: the ${savedSystem.station} station hull data could not be loaded for the Load`,
            error,
          );
          hullsLoaded = false;
        }
        // G-8 again: the screen may have closed (or closed and reopened)
        // during this await, and the session may have been disposed.
        if (
          ctx.runtime.disposed ||
          !ctx.save.saveScreenOpen ||
          ctx.save.saveScreenGeneration !== generation
        ) {
          return;
        }
        if (!hullsLoaded) {
          failLoad("Station data could not be loaded — reload the page");
          return;
        }
      }

      let restored;
      let savedLayout;
      let nextMarket;
      let nextSeed;
      let nextTarget: string | undefined;
      try {
        // The saved system's own station (Phase 22.1, T-22.1-15): the live
        // station is derived from the validated system id, never from the
        // saved station key, which stays a label. `enterSystemById` below
        // installs the same station, so the two layouts are equal.
        savedLayout = deriveSystemLayout(
          savedSystem,
          stationFor(stationRecords, savedSystem).spec,
        );
        restored = restoreFromSave(saved, savedLayout, profileFromSave);
        // The saved market is installed verbatim (D-10 SAVE-R6), and its own
        // seed beside it: a later arrival chains to the market the player is
        // actually looking at.
        nextMarket = restored.market;
        nextSeed = nextMarket.seed;
        nextTarget =
          saved.targetSystem !== undefined && galaxyById.has(saved.targetSystem)
            ? saved.targetSystem
            : undefined;
      } catch {
        failLoad("Save could not be loaded");
        return;
      }

      // enterSystemById derives the destination layout before the scene manager
      // switches, so a failure there is caught and leaves the origin scene and
      // the session untouched. The scene manager installs the new scene before
      // it retires the old one, and a retire failure is logged there, not thrown.
      let nextLayout: SystemLayout;
      try {
        nextLayout = enterSystemById(saved.system.id);
      } catch {
        failLoad("Save could not be loaded");
        return;
      }

      // One synchronous install block: no early return after this point.
      ctx.core.state = restored.state;
      // The save keeps the standing (Phase 24); the held pods are per-flight
      // and a docked save has none (format 7, D-02). The rest of the combat
      // state is not saved: shields, energy, temperatures,
      // view, ident and fleeing start pristine, whatever the replaced session
      // had, and the launch and dock resets set them from there.
      ctx.core.combat = combatFromSave(saved);
      ctx.core.layout = nextLayout;
      ctx.core.profile = restored.profile;
      ctx.core.market = nextMarket;
      // The F8 column sort is session state and is not saved: a Load starts
      // in the catalogue order, whatever the replaced session had sorted.
      ctx.station.marketSort = null;
      ctx.core.marketSeed = nextSeed;
      ctx.core.hyperspaceTargetId = nextTarget;
      // D-06: the save persists the epoch of the last world, so a warm Load
      // re-anchors the lifecycle there, exactly like the cold boot Continue
      // (the same restoreWorldAnchor). The docked session keeps no world until
      // the next launch bumps the epoch.
      restoreWorldAnchor(ctx.core.worldLifecycle, saved.epoch);
      syncStatusOverlay();
      // G-8: nothing from the replaced session may outlive the Load. The
      // message queue is keyed to the old flight clock, so a stale line would
      // survive the restored clock; the dock envelopes and scrape throttle are
      // keyed the same way. A fresh feedback instance drops both envelopes.
      messages.clear();
      ctx.core.heatWarning = createHeatWarningState();
      ctx.core.heatWarningPending = false;
      ctx.core.lastScrapeMessageTime = null;
      ctx.core.lastCombatMessageTimes = createCombatMessageTimes();
      ctx.core.jettisonGuard = createJettisonGuardState();
      ctx.core.launchGuard = createLaunchGuardState();
      ctx.core.dockReport = null;
      // The player knows the status of its own save: no line (D-03).
      ctx.core.announcedStatus = legalStatusWord(saved.legalStatus);
      ctx.core.dockFeedback = createDockFeedback();
      if (ctx.runtime.testHookEnabled) bindTestHook(restored.state);
      ctx.core.previousPose = poseOf(restored.state);
      ctx.core.currentPose = ctx.core.previousPose;
      ctx.core.previousCameraWorld = undefined;
      ctx.station.stationScreen = "home";
      ctx.station.stationPending = null;
      ctx.station.stationNotice = "";
      ctx.station.stationMessage = "";
      ctx.station.stationPage = 1;
      ctx.chart.chartSelectedId = undefined;
      ctx.station.lastTrade = null;
      ctx.chart.chartOpen = false;
      ctx.chart.chart?.hide();
      // The status overlay too; the context is set for the restored mode below.
      ctx.flightStatus.open = false;
      ctx.flightStatus.mount?.close();
      ctx.save.saveScreenOpen = false;
      ctx.save.manualSavePending = false;
      ctx.save.saveScreenNotice = "";
      ctx.save.saveLoad?.cancelOverwrite();
      ctx.save.saveLoad?.hide();
      ctx.save.saveStatus = "valid";
      // D-05: only an installed Load accepts what it read; a failed one adopts
      // nothing, so a blob nobody accepted is never overwritten.
      saveBoot.store.adopt(read.raw);
      // D-05: the session now writes against the slot it just read, so the
      // changed latch and its notice go; a failed Load never gets here and
      // keeps them.
      if (ctx.save.saveSlotChanged) {
        ctx.save.saveSlotChanged = false;
        ctx.station.stationSaveNotice = "";
      }
      installed = true;
      ctx.save.saveLastClock = saved.clockSeconds;
      // The Load read the slot, so the line names what it read.
      ctx.save.saveSlot = storedSlot(saved.system.id, saved.clockSeconds);
      ctx.save.saveSkipReason = "";
      currentInput.setContext("dockHome");
      docked.show(ctx.core.system.name);
      hudCanvas.hidden = true;
      ensureSelection();
      renderStation();
      syncStationNav();
      // Publish the installed pose once, exactly like the boot restore, so a
      // proof reads the saved numbers and not a resumed simulation.
      probe.restore = {
        mode: "docked",
        systemId: ctx.core.system.id,
        position: toTuple(restored.state.position),
        orientation: [
          restored.state.orientation.w,
          restored.state.orientation.x,
          restored.state.orientation.y,
          restored.state.orientation.z,
        ],
        speed: restored.state.speed,
        clock: restored.state.clockSeconds,
      };
      syncSaveProbe();
      // Hidden time is never replayed: discard the read latency.
      ctx.runtime.loop?.reset();
      ctx.runtime.lastMs = 0;
      renderFrame(0);
    } finally {
      ctx.save.loadingSave = false;
      // T-26.1-33: an installed Load drops the refused autosave (it replaced
      // the state that autosave would have written); any other return runs it
      // once, unless the session is gone.
      const deferred = ctx.save.autosaveDeferred;
      ctx.save.autosaveDeferred = false;
      if (deferred && !installed && !ctx.runtime.disposed) {
        // The install resets the reason, and a write queued before the Load
        // may have cleared it when it committed; only a stale "loading" goes.
        if (ctx.save.saveSkipReason === "loading") ctx.save.saveSkipReason = "";
        autosave();
      }
    }
  }

  /**
   * New game clears only a save this build understands. A future, unreadable,
   * unavailable or otherwise unknown blob is left byte-identical (WR-04,
   * D-14/T-04-47) and the write path stays disabled.
   *
   * D-05: the outcome tells the start whether it may go on. Only "changed"
   * stops it: the latch of an earlier changed result, or this clear's own
   * compare-and-set finding the slot changed, so the slot holds a save this
   * session never read. A dead session, a status this build cannot clear, a
   * dispose during the clear and any other uncommitted reason report
   * "skipped", and the start goes on as it always has.
   */
  async function clearSaveForNewGame(): Promise<ClearOutcome> {
    // DEATH-06: a death never clears the player's last save (T-20-41).
    if (ctx.runtime.gameOver) {
      ctx.save.saveSkipReason = "dead";
      syncSaveProbe();
      return "skipped";
    }
    if (refuseChangedSlot()) return "changed";
    if (!canClear(ctx.save.saveStatus)) {
      ctx.save.saveSkipReason = statusSkipReason(ctx.save.saveStatus);
      syncSaveProbe();
      return "skipped";
    }
    ctx.save.saveRevision += 1;
    const currentRevision = ctx.save.saveRevision;
    const result = await saveBoot.store.clear(currentRevision);
    // Disposed while the clear was in flight: touch nothing (T-08-42).
    if (ctx.runtime.disposed) return "skipped";
    let outcome: ClearOutcome = "skipped";
    if (result.committed) {
      ctx.save.saveStatus = "absent";
      ctx.save.saveSlot = null;
      ctx.save.saveSkipReason = "";
      outcome = "cleared";
    } else if (result.reason === "changed") {
      latchChangedSlot();
      outcome = "changed";
    } else if (isStoreUnavailable(result.reason)) {
      ctx.save.saveUnavailable = true;
      outcome = "unavailable";
    }
    syncSaveProbe();
    return outcome;
  }

  /**
   * The one slot line: the autosave key and what the slot holds, its system
   * and saved clock, or that it holds no save (Phase 26.1, D-10, SAVE-R4);
   * never the live session's system or clock. The name is looked up here, not
   * when the slot is recorded: the boot save is recorded before the session
   * fills `galaxyById` (code review DS-01).
   */
  function saveSlotText(): string {
    const slot = ctx.save.saveSlot;
    if (slot === null) return "Autosave · No save";
    const systemName = galaxyById.get(slot.systemId)?.name ?? slot.systemId;
    return `Autosave · ${systemName} · ${formatClock(slot.clockSeconds)}`;
  }

  /**
   * D-20: F2 opens the standalone screen only while docked. The keyboard only
   * dispatches F2 from `dockHome`/`dockScreen`; this revalidates the live mode,
   * the pause overlay and the chart, so no overlay can open over another one.
   */
  function openSaveScreen(): void {
    const currentState = ctx.core.state;
    const currentInput = ctx.runtime.input;
    const screen = ctx.save.saveLoad;
    if (
      currentState === undefined ||
      currentInput === undefined ||
      screen === undefined
    ) {
      return;
    }
    if (ctx.runtime.paused || ctx.save.saveScreenOpen || ctx.chart.chartOpen)
      return;
    if (currentState.mode !== "docked") return;
    ctx.save.saveScreenOpen = true;
    ctx.save.contextBeforeSaveScreen = currentInput.getContext();
    currentInput.setContext("saveScreen");
    syncStationNav();
    screen.show(saveSlotText());
    if (ctx.save.saveSlotChanged) {
      ctx.save.saveScreenNotice = SLOT_CHANGED_NOTICE;
    } else {
      ctx.save.saveScreenNotice = canOverwrite(ctx.save.saveStatus)
        ? ""
        : "Saving is disabled — this save is read-only";
    }
    screen.setNotice(ctx.save.saveScreenNotice);
    updateProbe();
  }

  /** Hide F2 and restore the station context the player left. */
  function closeSaveScreen(): void {
    if (!ctx.save.saveScreenOpen) return;
    ctx.save.saveScreenGeneration += 1;
    ctx.save.saveScreenOpen = false;
    ctx.save.saveLoad?.cancelOverwrite();
    ctx.save.saveLoad?.hide();
    ctx.runtime.input?.setContext(ctx.save.contextBeforeSaveScreen);
    // Return focus to the station screen the input context just restored.
    if (typeof document !== "undefined") {
      const stationScreenElement = document.getElementById("station-screen");
      stationScreenElement?.focus({ preventScroll: true });
    }
    syncStationNav();
    updateProbe();
  }

  /**
   * Apply one drained F2-screen edge. The live open flag is revalidated here so
   * a queued action cannot act on a screen the player already closed.
   */
  function applySaveScreenAction(action: ActionId): void {
    const screen = ctx.save.saveLoad;
    if (screen === undefined) return;
    // F2 itself is never queued: it reaches `navigateByKey` synchronously, so
    // there is no toggle arm here (quick 261124-pze F3).
    switch (action) {
      case "saveScreenReturn":
        if (screen.isConfirming()) {
          screen.cancelOverwrite();
          updateProbe();
        } else {
          closeSaveScreen();
        }
        break;
      // While the overwrite dialog is open it owns input: row navigation and
      // the Save/Load shortcuts are inert behind it.
      case "saveScreenUp":
        if (ctx.save.saveScreenOpen && !screen.isConfirming())
          screen.moveSelection(-1);
        break;
      case "saveScreenDown":
        if (ctx.save.saveScreenOpen && !screen.isConfirming())
          screen.moveSelection(1);
        break;
      case "saveScreenSave":
        if (ctx.save.saveScreenOpen && !screen.isConfirming()) manualSave();
        break;
      case "saveScreenActivate":
        // Enter follows focus: on the open dialog it resolves whichever
        // control holds focus, so a focused Cancel never overwrites.
        if (!ctx.save.saveScreenOpen) break;
        if (screen.isConfirming()) screen.confirmFocused();
        else screen.activate();
        break;
      case "saveScreenConfirm":
        // Y is the direct confirm and confirms regardless of focus.
        if (!ctx.save.saveScreenOpen) break;
        if (screen.isConfirming()) screen.acceptOverwrite();
        else screen.activate();
        break;
      case "saveScreenCancel":
        if (ctx.save.saveScreenOpen && screen.isConfirming()) {
          screen.cancelOverwrite();
          updateProbe();
        }
        break;
      case "saveScreenLoad":
        if (ctx.save.saveScreenOpen && !screen.isConfirming())
          void loadFromSave();
        break;
      default:
        break;
    }
  }

  function handleSaveScreenActions(actions: readonly ActionId[]): void {
    for (const action of actions) applySaveScreenAction(action);
  }

  return {
    setSaveNotice,
    buildSnapshotInputs,
    queueSnapshot,
    autosave,
    manualSave,
    writeManualSave,
    loadFailureCopy,
    failLoad,
    loadFromSave,
    clearSaveForNewGame,
    saveSlotText,
    openSaveScreen,
    closeSaveScreen,
    applySaveScreenAction,
    handleSaveScreenActions,
  };
}

/** The save controller's public surface, derived from the factory. */
export type SaveController = ReturnType<typeof createSaveController>;
