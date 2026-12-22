// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The app's crew content (Phase 32, plan 32-08; cross-plan contract R1-50):
 * the `CrewContent` a capsule crew's name and description are generated from
 * (`../../ui/crew-name.ts`), built from the compiled comms strings and the
 * session's galaxy, the 256 systems whose names, governments and inhabitants
 * Oolite's character generator reads (`OOCharacter.m:149-216`).
 *
 * The scoop messages (plan 32-08), the docking report (plan 32-12) and the
 * sim's crew tables (plan 32-14) all call it with the same two inputs, which
 * the session holds for its whole life, so the content is built once.
 */

import type { CommsStrings } from "../../content/schemas/comms.js";
import type { System } from "../../content/schemas/system.js";
import { crewContentFrom } from "../../sim/world/crew-character.js";
import type { CrewContent } from "../../sim/world/crew-character.js";
import { MAX_SYSTEM_INDEX } from "../../sim/world/limits.js";

/** The systems of a galaxy: a crew's origin indexes one of them. */
const GALAXY_SYSTEMS = MAX_SYSTEM_INDEX + 1;

/**
 * The last inputs and their content: a single-entry cache keyed on the
 * identity of both inputs. A new object for either rebuilds it; the content of
 * equal but distinct inputs is equal but not the same object.
 */
let last:
  | {
      readonly comms: CommsStrings;
      readonly galaxy: readonly System[];
      readonly content: CrewContent;
    }
  | undefined;

/**
 * The frozen `CrewContent` of `comms` and `galaxy`: the comms entries and
 * digrams, and each system of `galaxy` as `{ name, government, inhabitant }`
 * in index order. Undefined when the comms are not loaded, when there is no
 * galaxy, or when the galaxy does not hold exactly 256 systems (a test
 * session's one-system chart); a caller then shows no name.
 *
 * Pure apart from the cache: a second call with the same two references
 * returns the same object. The comms are the validated compiled record, so
 * `crewContentFrom`'s own checks (the name tables, the texts, the digrams)
 * hold for them; a record that broke them would throw.
 */
export function crewContentOf(
  comms: CommsStrings | undefined,
  galaxy: readonly System[] | undefined,
): CrewContent | undefined {
  if (comms === undefined || galaxy === undefined) return undefined;
  if (galaxy.length !== GALAXY_SYSTEMS) return undefined;
  if (last !== undefined && last.comms === comms && last.galaxy === galaxy) {
    return last.content;
  }
  const content = crewContentFrom(
    comms.entries,
    comms.digrams,
    galaxy.map(({ name, government, inhabitant }) => ({
      name,
      government,
      inhabitant,
    })),
  );
  last = { comms, galaxy, content };
  return content;
}
