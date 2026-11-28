// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: what `shipIsInDockingCorridor` leaves out (todo
 * `2026-11-28-npc-docking-corridor-side-effects`, plan 22.2-03).
 *
 * The predicate is Oolite's boolean only. Oolite's corridor function also has
 * side effects for every ship near the station (the band's scrape damage and
 * centring, `pullInShipIfPermitted:`), which Wegolite runs for the player alone,
 * and pods and plates have no compiled bounding box, so they get no corridor
 * exemption. Both are harmless today because no NPC docks or launches and no pod
 * or plate can reach the lane with a box to test. This guard keeps the todo from
 * being forgotten when either becomes reachable:
 *
 * - an NPC dock entry or docking or launching state appears under `src/sim/`
 *   (an `enterDock`, `pullInShip` or `dockAtStation` token, or a `"docking"` or
 *   `"launching"` literal in the entity module or under `src/sim/npc/`);
 * - `DebrisModel` (the pod and plate) declares a `boundingBox`.
 *
 * It keys on tokens of non-comment text, so it is green on the current tree and
 * each trigger has a synthetic input that fails. It is a tripwire, not a proof:
 * a docking behaviour spelled without these tokens is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listFilesUnder, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const TODO =
  ".planning/todos/pending/2026-11-28-npc-docking-corridor-side-effects.md";

const ENTITY_MODULE = "src/sim/world/entity.ts";
const NPC_DIR = "src/sim/npc";
const DEBRIS_MODULE = "src/sim/world/debris.ts";

/** Docking tokens that may appear on a non-comment line anywhere under `src/sim`. */
const DOCK_ENTRY_TOKEN = /\b(enterDock|pullInShip\w*|dockAtStation)\b/;

/** A docking or launching mode or status literal (entity module, `src/sim/npc/`). */
const DOCK_STATE_TOKEN = /["'`](docking|launching)["'`]/;

/** The first docking trigger in `source`, or undefined when there is none. */
function npcDockingTrigger(
  source: string,
  where: "anywhere" | "entity-state",
): string | undefined {
  const code = withoutComments(source);
  const entry = DOCK_ENTRY_TOKEN.exec(code);
  if (entry !== null) return entry[0];
  if (where === "entity-state") {
    const state = DOCK_STATE_TOKEN.exec(code);
    if (state !== null) return state[0];
  }
  return undefined;
}

/** Whether `DebrisModel` declares a `boundingBox` member in `source`. */
function debrisModelHasBox(source: string): boolean {
  const code = withoutComments(source);
  const declaration = /\binterface\s+DebrisModel\b[^{]*\{([^}]*)\}/.exec(code);
  return declaration !== null && /\bboundingBox\b/.test(declaration[1] ?? "");
}

const CURRENT_DEBRIS_MODEL = `
export interface DebrisModel {
  readonly key: string;
  readonly mass: number;
  readonly radius: number;
}
export interface DebrisHull { readonly boundingBox: DebrisBox; }
`;

describe("what shipIsInDockingCorridor leaves out (todo 2026-11-28-npc-docking-corridor-side-effects)", () => {
  it("sees an NPC dock entry token on a code line, and ignores one in a comment", () => {
    expect(npcDockingTrigger("pullInShip(npc);", "anywhere")).toBe(
      "pullInShip",
    );
    expect(npcDockingTrigger("enterDock(world, ship);", "anywhere")).toBe(
      "enterDock",
    );
    expect(npcDockingTrigger("dockAtStation(ship);", "anywhere")).toBe(
      "dockAtStation",
    );
    expect(
      npcDockingTrigger(
        "// pullInShip is not ported\nconst a = 1;",
        "anywhere",
      ),
    ).toBeUndefined();
  });

  it("sees a docking or launching state literal in the entity module and the NPC directory, not in a comment", () => {
    expect(
      npcDockingTrigger('ship.status = "launching";', "entity-state"),
    ).toBe('"launching"');
    expect(npcDockingTrigger("mode: 'docking'", "entity-state")).toBe(
      "'docking'",
    );
    expect(
      npcDockingTrigger('/* "docking" */ const a = 1;', "entity-state"),
    ).toBeUndefined();
    // The state literal is only a trigger where an NPC could carry it.
    expect(npcDockingTrigger('mode: "docking"', "anywhere")).toBeUndefined();
  });

  it("sees a boundingBox member on DebrisModel, and not on DebrisHull", () => {
    expect(debrisModelHasBox(CURRENT_DEBRIS_MODEL)).toBe(false);
    expect(
      debrisModelHasBox(
        CURRENT_DEBRIS_MODEL.replace(
          "readonly radius: number;",
          "readonly radius: number; readonly boundingBox: DebrisBox;",
        ),
      ),
    ).toBe(true);
  });

  it(`finds no NPC dock entry or docking state under src/sim: when one appears, run the corridor side effects for NPC ships (${TODO}), close the todo and delete this guard`, () => {
    const found: string[] = [];
    for (const file of listFilesUnder("src/sim")) {
      if (!file.endsWith(".ts")) continue;
      const where =
        file === ENTITY_MODULE || file.startsWith(`${NPC_DIR}/`)
          ? "entity-state"
          : "anywhere";
      const trigger = npcDockingTrigger(
        readFileSync(join(REPO_ROOT, file), "utf8"),
        where,
      );
      if (trigger !== undefined) found.push(`${file}: ${trigger}`);
    }
    expect(
      found,
      `${TODO}: an NPC docking or launching consumer appeared. Wire Oolite's corridor side effects (band damage, centring, pullInShipIfPermitted) for NPC ships through shipIsInDockingCorridor and the one ledger, then close the todo and delete this guard`,
    ).toEqual([]);
  });

  it(`finds no boundingBox on DebrisModel in ${DEBRIS_MODULE}: when a pod and plate box is compiled, pass it to the corridor exemption (${TODO}), close the todo and delete this guard`, () => {
    expect(
      debrisModelHasBox(readFileSync(join(REPO_ROOT, DEBRIS_MODULE), "utf8")),
      `${TODO}: DebrisModel now declares a boundingBox. Pass the pod and plate box to the corridor exemption (shipIsInDockingCorridor), move ships-debris.json and its golden, then close the todo and delete this guard`,
    ).toBe(false);
  });
});
