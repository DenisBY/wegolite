// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-flight status overlay's logic (Phase 24, D-07): F5 in flight opens the
 * read-only status screen, as Oolite's F5 does (`PlayerEntityControls.m:1623,
 * 3903-3913` at the pin 7437f22). The world keeps running behind it, as behind
 * the chart.
 *
 * The overlay is read-only (T-24-16): its keys page, close, or leave for a view
 * or the chart, and the only thing it queues is the view command.
 *
 * Like the chart controller it reads live fields through `ctx` at every call
 * (G-8) and registers no listener, so a Node unit test never touches `window`.
 */

import type { System } from "../../content/types.js";
import type { ActionId } from "../../input/actions.js";
import { buildStatusModel } from "../../ui/station-model.js";
import type { StatusModel } from "../../ui/station-model.js";
import { hostilesNearPlayer } from "../../sim/combat/alert.js";
import type { Facing } from "../../sim/combat/mounts.js";
import type { Command } from "../../sim/commands.js";
import { conditionOf } from "../hud-model.js";
import type { SessionState } from "./context.js";

/** The view each view key selects. */
const VIEW_OF_ACTION: Readonly<Partial<Record<ActionId, Facing>>> =
  Object.freeze({
    viewFore: "fore",
    viewAft: "aft",
    viewPort: "port",
    viewStarboard: "starboard",
  });

/** What the controller calls outside the session context. */
export interface FlightStatusControllerDeps {
  /** The committed target record, resolved through the validated catalogue. */
  readonly targetSystem: () => System | undefined;
  /** The session's command queue; a view key pushes onto it. */
  readonly pending: Command[];
  readonly openChart: () => void;
  readonly closeChart: () => void;
  /** The probe publisher's per-frame publication. */
  readonly updateProbe: () => void;
}

export function createFlightStatusController(
  ctx: SessionState,
  deps: FlightStatusControllerDeps,
) {
  const { targetSystem, pending, openChart, closeChart, updateProbe } = deps;

  /**
   * The panel's content now, on the held page: the profile, the pods in the
   * hold and the HUD's live alert. Nothing before the session is installed.
   */
  function currentModel(): StatusModel | undefined {
    const { state, layout, combat } = ctx.core;
    const { labels, equipmentCatalogue, commodities } = ctx.core;
    if (
      state === undefined ||
      layout === undefined ||
      combat === undefined ||
      labels === undefined ||
      equipmentCatalogue === undefined ||
      commodities === undefined
    ) {
      return undefined;
    }
    return buildStatusModel(
      ctx.core.profile,
      ctx.core.system,
      labels,
      equipmentCatalogue,
      commodities,
      ctx.flightStatus.page,
      combat.standing,
      targetSystem()?.name,
      {
        condition: conditionOf(
          state,
          layout,
          combat,
          hostilesNearPlayer(
            ctx.core.worldLifecycle?.world,
            state.position,
            layout,
          ),
        ),
        heldPods: combat.hold,
      },
    );
  }

  /**
   * Whether the session is in a state the overlay may open in: in flight, never
   * beneath the pause overlay or over the game-over view (D-08).
   */
  function flightAllowsStatus(): boolean {
    return (
      !ctx.runtime.gameOver &&
      !ctx.runtime.paused &&
      ctx.core.state?.mode === "inFlight"
    );
  }

  function openFlightStatus(): void {
    const currentInput = ctx.runtime.input;
    const mount = ctx.flightStatus.mount;
    if (
      currentInput === undefined ||
      mount === undefined ||
      !flightAllowsStatus() ||
      ctx.chart.chartOpen ||
      ctx.flightStatus.open
    )
      return;
    // Oolite's F5 from any other screen opens the status page, page 1.
    ctx.flightStatus.page = 1;
    const model = currentModel();
    if (model === undefined) return;
    ctx.flightStatus.open = true;
    ctx.flightStatus.contextBefore = currentInput.getContext();
    currentInput.setContext("flightStatus");
    mount.open(model);
    updateProbe();
  }

  function closeFlightStatus(): void {
    if (!ctx.flightStatus.open) return;
    ctx.flightStatus.open = false;
    ctx.flightStatus.mount?.close();
    ctx.runtime.input?.setContext(ctx.flightStatus.contextBefore);
    // As with the chart: hidden time is never replayed.
    ctx.runtime.loop?.reset();
    updateProbe();
  }

  /** Fill the open panel from the live session, on the page it shows. */
  function refreshFlightStatus(): void {
    if (!ctx.flightStatus.open) return;
    const model = currentModel();
    if (model !== undefined) ctx.flightStatus.mount?.render(model);
  }

  /** Show one page of the open overlay; the one setter F5 and a click share. */
  function setFlightStatusPage(page: 1 | 2): void {
    if (!ctx.flightStatus.open || !flightAllowsStatus()) return;
    ctx.flightStatus.page = page;
    refreshFlightStatus();
  }

  /**
   * F5 over the in-flight chart: Oolite's F5 opens the status screen from any
   * GUI screen but the status screen itself (`PlayerEntityControls.m:3903-3913`).
   * The refusals come first, so a refused F5 leaves the chart open.
   */
  function openFlightStatusFromChart(): void {
    if (!ctx.chart.chartOpen || !flightAllowsStatus()) return;
    closeChart();
    openFlightStatus();
  }

  /** Apply one drained edge; the live open flag is revalidated here. */
  function applyFlightStatusAction(action: ActionId): void {
    if (!ctx.flightStatus.open) {
      if (action === "stationStatus") openFlightStatus();
      return;
    }
    if (action === "stationStatus") {
      // Oolite's F5 on the status screen opens the manifest, and on the
      // manifest the status screen (`PlayerEntityControls.m:3904-3912`).
      setFlightStatusPage(ctx.flightStatus.page === 1 ? 2 : 1);
    } else if (action === "flightStatusBack") {
      closeFlightStatus();
    } else if (action === "chart") {
      closeFlightStatus();
      openChart();
    } else {
      const view = VIEW_OF_ACTION[action];
      if (view === undefined) return;
      closeFlightStatus();
      pending.push({ kind: "setView", view });
    }
  }

  function handleFlightStatusActions(actions: readonly ActionId[]): void {
    for (const action of actions) applyFlightStatusAction(action);
  }

  return {
    openFlightStatus,
    openFlightStatusFromChart,
    closeFlightStatus,
    setFlightStatusPage,
    refreshFlightStatus,
    handleFlightStatusActions,
  };
}

/** The controller's shape, derived from the factory. */
export type FlightStatusController = ReturnType<
  typeof createFlightStatusController
>;
