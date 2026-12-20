// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The crew content of the committed tables (plan 32-02): `crewContentFrom`
 * over `comms.json` and galaxy 0's `systems/g0.json`, both read with
 * `readFileSync` and validated with their content schemas, as the app's
 * loaders do.
 */

import { readFileSync } from "node:fs";

import { parseComms } from "../../src/content/comms.js";
import { SystemSchema } from "../../src/content/schemas/system.js";
import type { System } from "../../src/content/schemas/system.js";
import { crewContentFrom } from "../../src/sim/world/crew-character.js";
import type { CrewContent } from "../../src/sim/world/crew-character.js";

/** Galaxy 0's 256 compiled system records. */
export function galaxy0Systems(): System[] {
  const raw: unknown = JSON.parse(
    readFileSync("src/content/generated/systems/g0.json", "utf8"),
  );
  return SystemSchema.array().parse(raw);
}

/** The committed comms record. */
export function committedComms(): ReturnType<typeof parseComms> {
  return parseComms(
    JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
  );
}

/** The crew content of the committed comms and galaxy 0. */
export function committedCrewContent(): CrewContent {
  const comms = committedComms();
  return crewContentFrom(
    comms.entries,
    comms.digrams,
    galaxy0Systems().map((system) => ({
      name: system.name,
      government: system.government,
      inhabitant: system.inhabitant,
    })),
  );
}
