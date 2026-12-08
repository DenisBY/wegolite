// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The legal status as Oolite keeps it: a score whose offences are bit flags,
 * the player's `legalStatus` and an NPC's `bounty` alike (LAW-01).
 *
 * This module owns every rule by which a status changes. An offence is ORed in
 * and never clears a bit. A status falls in exactly three ways: the halving at
 * a hyperspace arrival (`halveOnArrival`), the reduction for helping the police
 * (`assistedPolice`) and the paid fine.
 */

import type { PlayerStanding } from "../combat/state.js";
import type { LegalStatus } from "../events.js";
import type { ScanClass } from "../world/ids.js";
import { MAX_BOUNTY } from "../world/limits.js";

/**
 * The player's standing with the law, live: `PlayerCombatState` is one. A step
 * hands the object itself to the ships' scripts (`NpcStepFacts.playerLaw`), so
 * what one ship writes the next one reads in the same tick.
 */
export interface PlayerLaw {
  readonly standing: PlayerStanding;
  /**
   * Oolite's `being_fined` (`ShipEntity.m:12429-12440`): a police ship has
   * marked the player for fines. Absent when none has.
   */
  markedForFines?: true;
}

/** The lowest status that is an offender's (`OOConstToString.m:409-412`). */
const OFFENDER_FROM = 1;

/** The lowest status that is a fugitive's (`OOConstToString.m:409-412`). */
const FUGITIVE_FROM = 51;

/** The offence of destroying a police ship (`PlayerEntity.m:6066-6069`, `ShipEntity.m:8338-8344`). */
export const OFFENCE_KILLED_POLICE = 64;

/**
 * `status` with `offence` ORed in, as `markAsOffender:` does
 * (`PlayerEntity.m:6024-6040`, `ShipEntity.m:11827-11853`), held to
 * `MAX_BOUNTY`. A repeated offence therefore adds nothing.
 */
export function markOffender(status: number, offence: number): number {
  return Math.min((status | offence) >>> 0, MAX_BOUNTY);
}

/**
 * Whether an NPC of `scanClass` takes a mark: Oolite's `markAsOffender:` of a
 * ship ignores police, Thargoids and stations (`ShipEntity.m:11834-11841`).
 * The player never goes through it (`PlayerEntity.m:6024-6040` overrides it).
 */
export function mayBeMarkedAsOffender(scanClass: ScanClass): boolean {
  return (
    scanClass !== "CLASS_POLICE" &&
    scanClass !== "CLASS_THARGOID" &&
    scanClass !== "CLASS_STATION"
  );
}

/**
 * `status` after the ship helped the police:
 * `setBounty(bounty*4/5, "assisting police")` (`oolite-priorityai.js:5321`).
 * The setter converts the fraction to an integer, and the measurement says how
 * (`tools/oolite-reference/README.md`, "Law measurement (Phase 25)"):
 * "Outcome: NEAREST. The conversion is `Math.floor(x + 0.5)`: 7 becomes 6."
 * 1 and 2 therefore stay as they are.
 */
export function assistedPolice(status: number): number {
  return Math.floor((status * 4) / 5 + 0.5);
}

/**
 * `status` after a hyperspace arrival: `legalStatus / 2`, C's integer division
 * (`PlayerEntity.m:6887`, "another day, another system").
 */
export function halveOnArrival(status: number): number {
  return Math.trunc(status / 2);
}

/** The word for `status` (`OODisplayStringFromLegalStatus`, `OOConstToString.m:404-422`). */
export function legalStatusWord(status: number): LegalStatus {
  if (status < OFFENDER_FROM) return "clean";
  return status < FUGITIVE_FROM ? "offender" : "fugitive";
}
