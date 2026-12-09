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
 * A fast docking that goes through may mark an offender for fines
 * (`:4725-4734`): a draw of 0 to 1023 (`ranrot_rand() & 0x3ff`), divided by
 * one more than the system's government and truncated, marks when it is
 * below the status (`markForFines`, `ShipEntity.m:12434-12440`, which leaves
 * an existing mark alone). Oolite's interstellar case (government 2) never
 * arises: Wegolite has no interstellar space.
 *
 * Pure: plain values in, a verdict out. `stepSim` derives the facts at the
 * tick's start (T-25-43), never from a command.
 */

import { SCANNER_MAX_RANGE } from "../combat/constants.js";
import type { DockDeniedReason } from "../events.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import { PLAYER_ID } from "../world/ids.js";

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

/** How many draws Oolite's fine roll has: `ranrot_rand() & 0x3ff`, 0 to 1023. */
export const DOCK_FINE_DRAWS = 1024;

/**
 * The fine roll's draw for a docking by computer on `tick` in the world of
 * `worldSeed`: the keyed, stateless stream "dockfine" forked from the world
 * seed and the player's id and mixed with the tick, as the station's draws
 * are (`stationRandomFor`). No stored stream moves.
 */
export function dockFineDraw(worldSeed: number, tick: number): number {
  const state = createRngState(
    mix32(forkSeed(worldSeed, PLAYER_ID, "dockfine"), tick >>> 0),
  );
  return Math.floor(rngNext(state) * DOCK_FINE_DRAWS);
}

/**
 * Whether the roll marks the player for fines (`fine_chance /= government;
 * if (fine_chance < legalStatus)`, `PlayerEntityControls.m:4725-4734`): the
 * `draw` divided by `1 + government` and truncated is below the status. A
 * status of 0 never marks (`if (legalStatus > 0)`).
 */
export function marksForFinesOnDocking(input: {
  readonly draw: number;
  readonly government: number;
  readonly legalStatus: number;
}): boolean {
  const { draw, government, legalStatus } = input;
  if (legalStatus <= 0) return false;
  return Math.trunc(draw / (1 + government)) < legalStatus;
}
