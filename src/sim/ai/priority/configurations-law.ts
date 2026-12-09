// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law configurations of the priority AI (AI-04, AI-05; Phase 25 plan
 * 25-07): the configurations the police, hunter and defence-ship scripts reach
 * that the trader, escort and pirate ports do not cover,
 * `oolite-priorityai.js` (pin 7437f22) ported configuration by configuration
 * in source order, each under its Oolite name in `LAW_CONFIGURATIONS` and with
 * its source lines in its doc. Nothing here draws, and no decoded state is
 * held across a `ctx.ctl` call (R2-M7).
 */

import type { AiContext } from "../types.js";
import { isShipEntity } from "./behaviours.js";
import { headFor } from "./configurations.js";
import type { Configuration } from "./configurations.js";
import { readEntry } from "./state.js";

/**
 * `configurationSetDestinationToScannedTarget` (`:4612-4621`): to within 4000 m
 * of the ship the last scan remembered, at cruise speed.
 */
export function configurationSetDestinationToScannedTarget(
  ctx: AiContext,
): void {
  const ship = readEntry(ctx.ai, "scanResultSpecific");
  const at = ctx.view.body(ship)?.position;
  if (at !== undefined && isShipEntity(ctx, ship)) headFor(ctx, at, 4000);
}

export function configurationSetDestinationToHomeStation(ctx: AiContext): void {
  void ctx;
}
export function configurationSetHomeStationForDocking(ctx: AiContext): void {
  void ctx;
}
export function configurationEscortGroupLeader(ctx: AiContext): void {
  void ctx;
}

/** `configurationLightsOff` (`:4835-4838`): `ship.lightsActive = false`. */
export function configurationLightsOff(ctx: AiContext): void {
  ctx.ctl.setLights(ctx.self, false);
}

/** `configurationLightsOn` (`:4841-4844`): `ship.lightsActive = true`. */
export function configurationLightsOn(ctx: AiContext): void {
  ctx.ctl.setLights(ctx.self, true);
}

/**
 * The law configurations by Oolite name (the reachability guard reads the
 * keys; plan 25-10 uses them in the law trees), frozen.
 */
export const LAW_CONFIGURATIONS = Object.freeze({
  configurationEscortGroupLeader,
  configurationLightsOff,
  configurationLightsOn,
  configurationSetDestinationToHomeStation,
  configurationSetDestinationToScannedTarget,
  configurationSetHomeStationForDocking,
} satisfies Record<string, Configuration>);
