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

import { NO_ENTITY } from "../../world/ids.js";
import type { AiContext } from "../types.js";
import { isShipEntity } from "./behaviours.js";
import { STATION_RANGE, headFor, stayPut } from "./configurations.js";
import type { Configuration } from "./configurations.js";
import { escortRole } from "./flags.js";
import { escortGroupShips, groupOf, homeStation, leaderOf } from "./helpers.js";
import { readEntry, writeEntry } from "./state.js";

/**
 * `configurationSetDestinationToHomeStation` (`:4401-4414`): to within 15 km of
 * the home station at cruise speed; without one the ship stays where it is.
 */
export function configurationSetDestinationToHomeStation(ctx: AiContext): void {
  const at = ctx.view.body(homeStation(ctx))?.position;
  if (at === undefined) stayPut(ctx);
  else headFor(ctx, at, STATION_RANGE);
}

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

/**
 * `configurationSetHomeStationForDocking` (`:4727-4734`): the home station
 * becomes the docking station; without one the old one stays.
 */
export function configurationSetHomeStationForDocking(ctx: AiContext): void {
  const home = homeStation(ctx);
  if (home !== NO_ENTITY) writeEntry(ctx.ai, "dockingStation", home);
}

/**
 * `configurationEscortGroupLeader` (`:4769-4790`): a ship that is not in its
 * group leader's escort group yet takes the script's escort role
 * (`escortRole`) and offers itself (`ShipControl.offerToEscort`); refused, it
 * takes its old role back.
 */
export function configurationEscortGroupLeader(ctx: AiContext): void {
  const self = ctx.self;
  const leader = leaderOf(ctx, groupOf(ctx, self));
  if (leader === NO_ENTITY || leader === self) return;
  if (escortGroupShips(ctx, leader).includes(self)) return;
  const role = escortRole(ctx);
  if (role === null) return;
  const oldRole = ctx.view.ship(self)?.role ?? "";
  ctx.ctl.setPrimaryRole(self, self, role);
  if (!ctx.ctl.offerToEscort(self, leader)) {
    ctx.ctl.setPrimaryRole(self, self, oldRole);
  }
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
