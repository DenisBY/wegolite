// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking slot's band damage (DOCK-09, Phase 22.2, D-05).
 *
 * Oolite's dock check corrects a ship that is in the slot's safety band and
 * hurts it in the same breath: `DockEntity.m:740` calls
 * `[ship takeScrapeDamage:5 * [UNIVERSE getTimeDelta] * [ship flightSpeed]
 * from:station]` once per frame in which the correction runs. That call is the
 * player's `takeScrapeDamage:` (`PlayerEntity.m:5701-5753`): the shield on the
 * station's side first, then energy, no cabin heat, which is the ledger's
 * `"scrape"` route.
 *
 * `stepDocking` (`../dock/step.ts`) already runs the correction once per tick
 * and reports it as a `{ kind: "scrape" }` event with no payload. This module
 * turns each such event of a tick into one ledger record, so the damage is
 * applied by the one ledger (`./ledger.ts`) after the collision records and
 * reuses its lethal path, its internal-damage roll and its events. The amount
 * is read from the player's flight speed right after `stepFlight`, which is the
 * band tick's own speed: a band tick leaves the scalar speed alone.
 *
 * The launching exemption (`ShipEntity.m:11646`) needs no code here:
 * `stepDocking` returns before classifying while the ship is not in flight and
 * while the dock latch is disarmed, so a launching or just-launched ship never
 * produces the event.
 */

import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { MAIN_STATION_ID, PLAYER_ID } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import type { HitRecord } from "./ledger.js";

/** Oolite's band damage factor (`DockEntity.m:740`): `5 * dt * flightSpeed`. */
export const DOCK_SCRAPE_DAMAGE_FACTOR = 5;

/**
 * One ledger record per `scrape` flight event of the tick: the player is the
 * target, the main station the source (its position decides the shield, a copy
 * so the record never aliases the layout), and the amount is
 * `DOCK_SCRAPE_DAMAGE_FACTOR * dt * player.speed`. An amount that is not finite
 * or not above 0 (a ship at rest, a poisoned speed) queues nothing.
 */
export function dockScrapeRecords(
  events: readonly SimEvent[],
  player: FlightState,
  layout: SystemLayout,
  dt: number,
): HitRecord[] {
  const amount = DOCK_SCRAPE_DAMAGE_FACTOR * dt * player.speed;
  if (!Number.isFinite(amount) || !(amount > 0)) return [];
  const records: HitRecord[] = [];
  for (const event of events) {
    if (event.kind !== "scrape") continue;
    records.push({
      kind: "scrape",
      target: PLAYER_ID,
      source: MAIN_STATION_ID,
      amount,
      sourcePosition: { ...layout.station.position },
    });
  }
  return records;
}
