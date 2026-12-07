// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-flight status overlay's logic (Phase 24, D-07): F5 in flight opens the
 * read-only status screen, as Oolite's F5 does (`PlayerEntityControls.m:1623,
 * 3903-3913` at the pin 7437f22). The world keeps running behind it, as behind
 * the chart.
 *
 * Like the chart controller it reads live fields through `ctx` at every call
 * (G-8) and registers no listener, so a Node unit test never touches `window`.
 */

import type { System } from "../../content/types.js";
import type { ActionId } from "../../input/actions.js";
import { buildStatusModel } from "../../ui/station-model.js";
import type { StatusModel } from "../../ui/station-model.js";
import type { SessionState } from "./context.js";

/** What the controller calls outside the session context. */
export interface FlightStatusControllerDeps {
  /** The committed target record, resolved through the validated catalogue. */
  readonly targetSystem: () => System | undefined;
  /** The probe publisher's per-frame publication. */
  readonly updateProbe: () => void;
}

export function createFlightStatusController(
  ctx: SessionState,
  deps: FlightStatusControllerDeps,
) {
  const { targetSystem, updateProbe } = deps;

  /** The panel's content now, on the held page; nothing before the content loads. */
  function currentModel(): StatusModel | undefined {
    const { labels, equipmentCatalogue, commodities } = ctx.core;
    if (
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
      targetSystem()?.name,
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

  /** Apply one drained edge; the live open flag is revalidated here. */
  function applyFlightStatusAction(action: ActionId): void {
    switch (action) {
      case "stationStatus":
        openFlightStatus();
        break;
      case "flightStatusBack":
        closeFlightStatus();
        break;
      default:
        break;
    }
  }

  function handleFlightStatusActions(actions: readonly ActionId[]): void {
    for (const action of actions) applyFlightStatusAction(action);
  }

  return {
    openFlightStatus,
    closeFlightStatus,
    refreshFlightStatus,
    handleFlightStatusActions,
  };
}

/** The controller's shape, derived from the factory. */
export type FlightStatusController = ReturnType<
  typeof createFlightStatusController
>;
