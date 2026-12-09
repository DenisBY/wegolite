// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law at the docking computer (LAW-03, D-08, K2).
 *
 * Shift+C is Oolite's fast docking through `handleAutopilotOn:`
 * (`PlayerEntityControls.m:4653-4711` at 7437f22). After the equipment check
 * that `dockWithComputer` makes first, Oolite:
 *
 * 1. aborts at red alert, before anything else (`:4657-4663`);
 * 2. looks for a station: with a status of 50 or less the main station from
 *    anywhere inside the station aegis (`:4683-4684`); otherwise only a station
 *    within `SCANNER_MAX_RANGE` of the player, inclusive (`:4673-4678`), so a
 *    fugitive between 25,600 m and the aegis edge finds none and reads the
 *    out-of-range text (`:4685-4688`);
 * 3. refuses when the status is above 50 at the main station, or when the
 *    station is hostile to the player (`isHostileTo:`, `ShipEntity.m:6446`;
 *    the main station's `hasHostileTarget`, `StationEntity.m:1110-1113`)
 *    (`:4707-4711`).
 *
 * Wegolite has one station, the main station, so Oolite's two other answers
 * (several stations in range, a station that allows no docking computer) never
 * arise. An ident lock on the station changes nothing: Oolite skips the search
 * with such a lock (`:4665-4667`), but the lock ends beyond the scanner, where the
 * search ends too.
 *
 * Pure: plain values in, a verdict out. `stepSim` derives the facts at the
 * tick's start (T-25-43), never from a command.
 */

import { SCANNER_MAX_RANGE } from "../combat/constants.js";
import type { DockDeniedReason } from "../events.js";

/** The highest status the main station still guides in (`legalStatus <= 50`). */
const DOCKING_STATUS_LIMIT = 50;

/** What the docking computer reads of the law, at the tick's start. */
export interface DockLawFacts {
  /** The player's alert condition is red (`ALERT_CONDITION_RED`). */
  readonly redAlert: boolean;
  /** The player's legal status, Oolite's `legalStatus`. */
  readonly legalStatus: number;
  /** The main station is hostile to the player (`isHostileTo:`). */
  readonly stationHostile: boolean;
}

/** The computer's answer: it docks, or the refusal's reason. */
export type DockComputerVerdict =
  "accepted" | Exclude<DockDeniedReason, "notInstalled">;

/**
 * The verdict for a player with the `law` facts, at the squared distance
 * `stationDistanceSquared` from the main station's centre (Oolite compares
 * `zero_distance`, a squared distance, with `SCANNER_MAX_RANGE2`), inside the
 * station aegis or not.
 */
export function dockComputerVerdict(input: {
  readonly law: DockLawFacts;
  readonly stationDistanceSquared: number;
  readonly inStationAegis: boolean;
}): DockComputerVerdict {
  const { law, stationDistanceSquared, inStationAegis } = input;
  if (law.redAlert) return "redAlert";
  const clean = law.legalStatus <= DOCKING_STATUS_LIMIT;
  const found =
    (clean && inStationAegis) ||
    stationDistanceSquared <= SCANNER_MAX_RANGE * SCANNER_MAX_RANGE;
  if (!found) return "outsideAegis";
  if (!clean || law.stationHostile) return "denied";
  return "accepted";
}
