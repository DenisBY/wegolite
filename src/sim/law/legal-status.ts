// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The legal status as Oolite keeps it: a score whose offences are bit flags,
 * the player's `legalStatus` and an NPC's `bounty` alike (LAW-01).
 *
 * This module and `fine.ts` own every rule by which a status changes. An
 * offence is ORed in and never clears a bit. A status falls in exactly three
 * ways: the halving at a hyperspace arrival (`halveOnArrival`), the reduction
 * for helping the police (`assistedPolice`) and the paid fine (`dockingFine`).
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

/**
 * An offence that a police ship saw: `setBounty(attacker.bounty | 7, "seen by
 * police")` (`oolite-priorityai.js:5123-5176`).
 */
export const OFFENCE_SEEN_BY_POLICE = 7;

/**
 * An attack whose victim called for help: `aggressor.bounty |= 8`
 * (`oolite-priorityai.js:5049-5055`).
 */
export const OFFENCE_ATTACKED_INNOCENT = 8;

/**
 * An attack on a police ship: `setBounty(whom.bounty | 15, "attacked police")`
 * (`oolite-priorityai.js:5363-5373`).
 */
export const OFFENCE_ATTACKED_POLICE = 15;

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
 * Whether the script property `ship.bounty` can raise the bounty of a ship of
 * `scanClass`: a police ship refuses every value but 0, and every other class
 * takes it (`setBounty:withReason:` with the reason "by script",
 * `ShipEntity.m:7102-7116`). The script function `setBounty` refuses no class
 * (`:7118`), and the engine's own marks ask `mayBeMarkedAsOffender`.
 */
export function mayRaiseBountyProperty(scanClass: ScanClass): boolean {
  return scanClass !== "CLASS_POLICE";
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
