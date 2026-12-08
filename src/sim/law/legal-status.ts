// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The legal status as Oolite keeps it: a score whose offences are bit flags,
 * the player's `legalStatus` and an NPC's `bounty` alike (LAW-01).
 */

import type { ScanClass } from "../world/ids.js";
import { MAX_BOUNTY } from "../world/limits.js";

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
