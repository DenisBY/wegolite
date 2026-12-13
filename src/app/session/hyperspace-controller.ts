// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The hyperspace controller (Phase 8, D-12 step 7, ARCHITECTURE.md section 4.2).
 *
 * The arrival swap and the helpers it needs: resolving the committed target,
 * entering a system scene, the app-owned refusal copy and the status overlay.
 * The bodies are the ones `createGameSession` carried before the split, reading
 * live fields through `ctx` at every call (G-8).
 *
 * The arrival is one atomic unit (G-7). Everything that can throw runs before
 * any live reference moves; a failed destination build freezes the session and
 * leaves the profile, the market, the market seed and the committed target
 * untouched; the install block that follows cannot throw. The arrival writes
 * nothing: the save slot keeps the last docked state (Phase 26.1, D-01; Oolite
 * saves only when docked), so a reload or a death after a jump returns to the
 * station the player left.
 *
 * Node-safe: the failure surface, the economy probe and the scene manager
 * reach the controller through `deps`, and the one DOM read
 * (`syncStatusOverlay`) is guarded, so a unit test passes recording doubles.
 */

import { stationRecord } from "../../content/stations.js";
import type { System } from "../../content/types.js";
import { MESSAGE_DURATION_SECONDS } from "../../render/hud/messages.js";
import type { MessageQueue } from "../../render/hud/messages.js";
import {
  arrivalMarketSeed,
  generateMarket,
  marketSeedForSystem,
} from "../../sim/economy/market.js";
import type { Market } from "../../sim/economy/market.js";
import type {
  HyperspaceRefusal,
  SimEvent,
  WitchspaceBlocker,
} from "../../sim/events.js";
import { poseOf } from "../../sim/flight/state.js";
import {
  applyWitchpointArrival,
  drawWitchpointExit,
} from "../../sim/hyperspace/arrival.js";
import { deriveSystemLayout } from "../../sim/world/layout.js";
import type { SystemLayout } from "../../sim/world/layout.js";
import type { SceneManager } from "../scene-manager.js";
import type { SessionFaults } from "../game-session.js";
import type { SessionState } from "./context.js";
import { announceLegalStatus, identName } from "./event-router.js";
import { prefetchStationFor, stationFor } from "./station-install.js";

/** The blocking ship the sim names in a `hyperspaceRefused` event. */
type RefusalBlockerId = Extract<
  SimEvent,
  { kind: "hyperspaceRefused" }
>["blockerId"];

/**
 * Oolite's `witch-blocked` string (`descriptions.plist:503` at the pin), posted
 * for 4.5 s with `[blocker name]` (`PlayerEntity.m:6550-6554`).
 */
export const WITCH_BLOCKED_TEMPLATE =
  "Witchspace jump aborted (too close to [blockerName]).";

/** Oolite's witch-blocked line for the blocker named `blockerName`. */
export function witchBlockedLine(blockerName: string): string {
  return WITCH_BLOCKED_TEMPLATE.split("[blockerName]").join(blockerName);
}

/**
 * The name for a blocking ship that is no longer in the world when the
 * refusal is dispatched (it died on the tick the countdown completed): the
 * world has no record of it left to name.
 */
export const UNKNOWN_SHIP_BLOCKER_NAME = "a ship";

/** The message the injected destination-build fault throws (WR-04). */
export const DESTINATION_BUILD_FAULT_MESSAGE =
  "Injected destination-build failure (test seam)";

/** What the controller calls outside the session context. */
export interface HyperspaceControllerDeps {
  /** The one scene manager; only `enterSystem` and `layout` are used. */
  readonly scenes: Pick<SceneManager, "enterSystem" | "layout">;
  /** The validated galaxy; every destination id resolves through it (T-06-12). */
  readonly galaxyById: ReadonlyMap<string, System>;
  readonly messages: Pick<MessageQueue, "enqueue" | "clearPrevious">;
  /** D-18: test-only failure injection. */
  readonly faults: SessionFaults | undefined;
  /** The single boot-failure surface. */
  readonly showBootFailure: (reason: string) => void;
  /** The probe's failure publication. */
  readonly publishFailure: (reason: string) => void;
  /** Publish the live economy on the probe. */
  readonly syncEconomyProbe: () => void;
  /**
   * Close the galactic chart, restoring its saved input context. An arrival
   * that completes behind an open chart closes it (WORLD-11).
   */
  readonly closeChart: () => void;
  /** Close the in-flight status overlay; it restores its saved context. */
  readonly closeFlightStatus: () => void;
}

export function createHyperspaceController(
  ctx: SessionState,
  deps: HyperspaceControllerDeps,
) {
  const {
    scenes,
    galaxyById,
    messages,
    faults,
    showBootFailure,
    publishFailure,
    syncEconomyProbe,
    closeChart,
    closeFlightStatus,
  } = deps;

  /**
   * D-09: resolve and install a new system scene. The station and its dock
   * geometry follow the system (Phase 22.1, Pitfall P2; Oolite builds the main
   * station of every system it sets up, Universe.m:1550): the destination's
   * station is resolved with `stationFor` before anything moves and assigned in
   * the same commit block as the system, scene and layout.
   */
  function enterSystemById(id: string): SystemLayout {
    const records = ctx.core.stationRecords;
    if (records === undefined) {
      throw new Error(
        "Wegolite: cannot enter a system before the stations load.",
      );
    }
    const next = galaxyById.get(id);
    if (next === undefined) {
      throw new Error(`Wegolite: no system with id "${id}" in this galaxy.`);
    }
    // Everything that can throw runs before the commit point: the station
    // lookup (and its dock geometry), the destination layout, then the scene
    // build. The scene manager derives the same layout from the same two
    // arguments, so the two copies have equal content. A throw anywhere here
    // leaves the scene manager, the scene, the station and the session on the
    // origin.
    const { spec, dockGeometry } = stationFor(records, next);
    const nextLayout = deriveSystemLayout(next, spec);
    const nextScene = scenes.enterSystem(next, spec);
    // Commit point: the scene manager has installed the destination. Nothing
    // below can throw, so the session takes the system, its station, the dock
    // geometry, the scene and the layout in the same step as the switch. The
    // `??` fallback mirrors `performSwap`.
    const assignedLayout = scenes.layout() ?? nextLayout;
    ctx.core.system = next;
    ctx.core.stationDef = spec;
    ctx.core.stationKey = spec.key;
    ctx.core.dockGeometry = dockGeometry;
    ctx.core.scene = nextScene;
    ctx.core.layout = assignedLayout;
    // The new dust field has no camera history; a stale delta would smear it.
    ctx.core.previousCameraWorld = undefined;
    return assignedLayout;
  }

  /** The committed target record, resolved through the validated catalogue. */
  function targetSystem(): System | undefined {
    if (ctx.core.hyperspaceTargetId === undefined) return undefined;
    return galaxyById.get(ctx.core.hyperspaceTargetId);
  }

  /**
   * The display name of the blocking ship `id`, read from the world during the
   * refusal's dispatch: its spec key through `identName` (the NPC catalogue's
   * name, Oolite's `[blocker name]`, else the compiled target name, else the
   * key). The id is never stored (per-world id scope, CONTEXT D-06 as amended
   * 2026-11-12; `tests/guards/entity-id-scope.test.ts`).
   */
  function blockingShipName(id: RefusalBlockerId): string {
    if (id === undefined) return UNKNOWN_SHIP_BLOCKER_NAME;
    const entity = ctx.core.worldLifecycle?.world?.store.live.find(
      (candidate) => candidate.id === id,
    );
    if (entity === undefined) return UNKNOWN_SHIP_BLOCKER_NAME;
    return identName(
      entity.specKey,
      ctx.core.npcTraffic?.catalogue,
      ctx.core.targetNames,
    );
  }

  /** D-06 copy is app-owned; the sim event carries a payload-free reason. */
  function refusalCopy(
    reason: HyperspaceRefusal,
    blocker?: WitchspaceBlocker,
    blockerId?: RefusalBlockerId,
  ): string {
    switch (reason) {
      case "no target":
        return "No target selected";
      case "too far":
        return "Destination is too far";
      case "insufficient fuel":
        return "Insufficient fuel";
      case "blocked":
        // The blocker is named as Oolite's witch-blocked message names it
        // (PlayerEntity.m lines 6550-6554): the system's own main station
        // (Phase 22.1), the two buoys (Phase 18, D-09) or an NPC ship. An NPC
        // is named by its record's name, read from the world through the
        // event's `blockerId`: the first blocker in Oolite's sortedEntities
        // order (plan 23-32). A line no longer has to fit one HUD row: the HUD
        // wraps a longer one onto extra rows as Oolite's `printLongText:` does
        // and never cuts it (plans 23-13 and 23-31). The station lines are
        // fixed in STATION_RECORDS, and the controller test proves each equals
        // Oolite's string around the compiled station name.
        //
        // `ctx.core.system` is the ORIGIN at refusal time: the countdown
        // completes where the player is, in the system being left, never in
        // the destination. An undefined blocker is the station, as before.
        switch (blocker) {
          case "ship":
            return witchBlockedLine(blockingShipName(blockerId));
          case "navBuoy":
            return witchBlockedLine("Navigation Buoy");
          case "witchpointBeacon":
            return witchBlockedLine("Witchpoint Beacon");
          case "station":
          case undefined:
            return stationRecord(ctx.core.system.station).witchBlockedLine;
        }
    }
  }

  /**
   * IN-02: the global `#status` overlay names the live system. It is written
   * from session state after the boot install, a jump and a Load, so it never
   * claims a stale system. A Node unit test has no document, so it is a no-op
   * there.
   */
  function syncStatusOverlay(): void {
    if (typeof document === "undefined") return;
    const element = document.getElementById("status");
    if (element === null) return;
    element.textContent = `Wegolite — ${ctx.core.system.name}`;
  }

  /** D-09: the synchronous arrival swap and its one seeded market. */
  function handleHyperspaceJumped(event: {
    destinationId: string;
    clockDeltaSeconds: number;
    fuelCost: number;
  }): void {
    const currentState = ctx.core.state;
    const currentConfig = ctx.core.config;
    const catalogue = ctx.core.commodities;
    if (
      currentState === undefined ||
      currentConfig === undefined ||
      catalogue === undefined
    ) {
      return;
    }
    // T-06-12: the destination is resolved only through the validated galaxy.
    const destination = galaxyById.get(event.destinationId);
    if (destination === undefined) {
      ctx.core.lastRefusal = { reason: "too far" };
      // A refusal clears the last message and lasts 4.5 s, as every refusal
      // of witchJumpChecklist does (PlayerEntity.m:6584-6586).
      messages.clearPrevious();
      messages.enqueue(refusalCopy("too far"), 4.5);
      return;
    }
    const originId = ctx.core.system.id;
    const previousSeed = ctx.core.marketSeed ?? marketSeedForSystem(originId);
    const nextSeed = arrivalMarketSeed(destination.id, previousSeed);
    // The arrival offset is drawn once, here at the jump commit, from the
    // origin's persisted market seed. A reload restores the saved pose and
    // never calls this draw, so a reload cannot re-roll the arrival. The draw
    // is pure and cannot throw, so it stays outside the try block.
    const exit = drawWitchpointExit(previousSeed);
    const nextFuel = Math.max(0, ctx.core.profile.fuel - event.fuelCost);

    // G-7: the sim has already committed the jump (clock advanced, countdown
    // cleared), so everything that can throw runs here, before any live
    // reference moves: the destination market, then the destination scene.
    // enterSystemById derives the destination layout before the scene manager
    // switches, and the scene manager installs the destination before it
    // retires the origin (T-06-13). A throw before the switch leaves the origin
    // scene, the scene manager and the system/scene/layout triple untouched; a
    // throw after the switch cannot happen inside enterSystemById. A throw
    // shows the failure surface and leaves profile, market, seed and target
    // untouched.
    let nextMarket: Market;
    let arrivedLayout: SystemLayout;
    try {
      nextMarket = generateMarket(destination, catalogue, nextSeed);
      // D-18 / WR-04: the injected fault sits between the destination market
      // build and the scene switch, so it exercises the same failure surface.
      if (faults?.failDestinationBuild === true) {
        throw new Error(DESTINATION_BUILD_FAULT_MESSAGE);
      }
      arrivedLayout = enterSystemById(destination.id);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      showBootFailure(
        "Hyperspace arrival failed. Reload the page to restart Wegolite.",
      );
      publishFailure(detail);
      // Freeze the sim behind the failure surface: no further steps.
      ctx.runtime.paused = true;
      ctx.runtime.failed = true;
      return;
    }

    // One synchronous install block: plain assignments and the pure arrival
    // pose. Nothing in it throws, so the session is never half-applied.
    ctx.core.profile = { ...ctx.core.profile, fuel: nextFuel };
    ctx.core.market = nextMarket;
    ctx.core.marketSeed = nextSeed;
    // The committed `hyperspaceTargetId` is deliberately retained (Oolite's
    // unchanged target_system_id, PROJECT.md:126-127): the HUD/F5 target line
    // keeps naming it, and the next docked save carries it.
    applyWitchpointArrival(currentState, arrivedLayout, currentConfig, exit);
    // D-02: the arrival bumps the epoch and derives the new world from the
    // destination's market seed, here, inside the install block, so the
    // economy probe below publishes the new world. Nothing is written to the
    // save slot (Phase 26.1, D-01). It cannot throw: `nextSeed` is finite and
    // the installed populator (`createSystemPopulate`) is total (rule ii of
    // the world lifecycle). The world is born on the arrival step's tick
    // (Phase 26.1, D-09), so its station's first evaluation falls in its
    // first second wherever the session clock stands.
    ctx.core.worldLifecycle?.begin(nextSeed, currentState.tick);
    const arrivedPose = poseOf(currentState);
    ctx.core.previousPose = arrivedPose;
    ctx.core.currentPose = arrivedPose;
    ctx.station.stationScreen = "home";
    ctx.station.stationPending = null;
    ctx.station.stationNotice = "";
    ctx.station.stationMessage = "";
    ctx.station.stationPage = 1;
    ctx.chart.chartSelectedId = undefined;
    ctx.core.lastJump = {
      destinationId: destination.id,
      clockDeltaSeconds: event.clockDeltaSeconds,
      fuelCost: event.fuelCost,
    };
    // An arrival behind the chart (WORLD-11): the simulation keeps running
    // behind an open chart, so the jump can complete under it. Close it here,
    // after the install and before the announcement, so the destination never
    // appears under an open chart and the input context returns to the one the
    // chart saved (flight). The failure branch above returns before this, so a
    // failed arrival leaves the chart as it was. The status overlay (Phase 24,
    // D-07) closes with it.
    if (ctx.chart.chartOpen) closeChart();
    if (ctx.flightStatus.open) closeFlightStatus();
    syncStatusOverlay();
    messages.enqueue(
      `Arrived at ${destination.name}`,
      MESSAGE_DURATION_SECONDS,
    );
    // The arrival halved the status (D-03). The jump tick's own
    // `legalStatusChanged` comes after this and finds the word already told.
    announceLegalStatus(ctx, messages);
    // The destination's station hull (Phase 22.1, decision O3): the countdown
    // already asked for it, so this is a no-op when it has landed. When the
    // artifact is still loading, the swap above is complete without it and the
    // station is simply no laser candidate until the merge lands. Never
    // awaited, never throws.
    prefetchStationFor(ctx, galaxyById, destination.id);
    // No autosave here (Phase 26.1, D-01): the slot keeps the last docked
    // state, the docked anchor taken before this flight.
    syncEconomyProbe();
  }

  return {
    refusalCopy,
    handleHyperspaceJumped,
    enterSystemById,
    targetSystem,
    syncStatusOverlay,
  };
}

export type HyperspaceController = ReturnType<
  typeof createHyperspaceController
>;
