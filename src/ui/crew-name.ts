// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A capsule crew member's name for the UI (Phase 32, plan 32-02).
 *
 * Oolite generates the name once, from the character's seed, with the legacy
 * generator whose draws also decide the legal status and insurance
 * (`OOCharacter.m:149-216`). The sim replays those draws and discards the
 * text; the UI expands the name here through the same walker
 * (`crewNameWalk`), so the name shown is the one whose draws the sim counted.
 * It never uses a UI random. Pure: no DOM, no clock.
 */

import { crewNameWalk } from "../sim/world/crew-character.js";
import type { CrewContent } from "../sim/world/crew-character.js";
import type { CrewRecord } from "../sim/world/crew.js";

/**
 * The crew member's name, "First Surname". `currentSystemName` is the `%H` of
 * a surname such as "Lavesen" (`nom1`'s `"%H[nom2]"`): Oolite uses the system
 * the character was created in, Wegolite the system the name is shown in.
 */
export function crewName(
  crew: CrewRecord,
  content: CrewContent,
  currentSystemName: string,
): string {
  return crewNameWalk(crew.seed, crew.originSystem, content, currentSystemName)
    .name;
}
