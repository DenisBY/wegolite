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
 * It never uses a UI random. The short description ("a human colonial from
 * Lave") is the compiled `character-generic-description` with the species and
 * the origin system's name, which draws nothing. Pure: no DOM, no clock.
 */

import { crewNameWalk, crewSpecies } from "../sim/world/crew-character.js";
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

/**
 * The crew member's short description (`OOCharacter.m:182`): the compiled
 * `character-generic-description` ("a [species] from [planet]") with
 * `[species]` the singular, lowercased, trimmed inhabitant (`crewSpecies`) and
 * `[planet]` the origin system's name. Only those two keys are substituted,
 * as Oolite's overrides are, and the substituted text is not expanded again;
 * nothing is drawn.
 */
export function crewDescription(
  crew: CrewRecord,
  content: CrewContent,
): string {
  const species = crewSpecies(crew.seed, crew.originSystem, content);
  const planet = content.systems[crew.originSystem]?.name ?? "";
  return content.texts["character-generic-description"].replace(
    /\[(species|planet)\]/gu,
    (_match, key: string) => (key === "species" ? species : planet),
  );
}
