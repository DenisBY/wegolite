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
 * exemption. This guard keeps the todo from being forgotten when either becomes
 * reachable:
 *
 * - an NPC dock entry or docking or launching state appears under `src/sim/`
 *   (an `enterDock`, `pullInShip` or `dockAtStation` token, a `retireShip(`
 *   call with the `"docked"` reason, or a `"docking"` or `"launching"` literal
 *   in the entity module or under `src/sim/npc/`);
 * - `DebrisModel` (the pod and plate) declares a `boundingBox`.
 *
 * NPC docking is reachable since plan 23-17: the D-01 stand-in
 * (`src/sim/world/departure.ts`) pulls a docking ship in through
 * `retireShip(world, entity.id, "docked")`. That one site is on the recorded
 * allow-list below, with a positive witness that the scan sees it, until plan
 * 23-28 (wave 10) runs the corridor side effects for NPC ships, pods and
 * plates, closes the todo and deletes this guard. Any other dock entry or
 * docking state, and any other docking retirement, still fails.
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
const DOCK_ENTRY_TOKEN =
  /\b(enterDock|pullInShip\w*|dockAtStation)\b|\bretireShip\s*\([^)]*["'`]docked["'`]\s*\)/g;

/** A docking or launching mode or status literal (entity module, `src/sim/npc/`). */
const DOCK_STATE_TOKEN = /["'`](docking|launching)["'`]/g;

/** One recorded NPC docking site that the guard lets through until plan 23-28. */
interface AllowedDockingSite {
  readonly file: string;
  readonly trigger: string;
}

/**
 * The recorded allow-list: the D-01 stand-in's capture (plan 23-17). Plan
 * 23-28 (wave 10) runs the corridor side effects for NPC ships, pods and plates
 * next to it, closes the todo and deletes this guard.
 */
const ALLOWED_DOCKING_SITES: readonly AllowedDockingSite[] = [
  {
    file: "src/sim/world/departure.ts",
    trigger: 'retireShip(world, entity.id, "docked")',
  },
];

const RULE = `plan 23-28 (wave 10) wires Oolite's corridor side effects (band damage, centring) for NPC ships, pods and plates through shipIsInDockingCorridor and the one ledger, closes ${TODO} and deletes this guard; until then only the recorded D-01 stand-in capture (src/sim/world/departure.ts, plan 23-17) may dock an NPC`;

/** Every docking trigger in `source`, in source order. */
function npcDockingTriggers(
  source: string,
  where: "anywhere" | "entity-state",
): string[] {
  const code = withoutComments(source);
  const found = [...code.matchAll(DOCK_ENTRY_TOKEN)].map((m) => ({
    at: m.index,
    text: m[0],
  }));
  if (where === "entity-state") {
    for (const m of code.matchAll(DOCK_STATE_TOKEN)) {
      found.push({ at: m.index, text: m[0] });
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.text);
}

/** The first docking trigger in `source`, or undefined when there is none. */
function npcDockingTrigger(
  source: string,
  where: "anywhere" | "entity-state",
): string | undefined {
  return npcDockingTriggers(source, where)[0];
}

/** Whether `trigger` in `file` is the recorded stand-in site. */
function isAllowed(file: string, trigger: string): boolean {
  return ALLOWED_DOCKING_SITES.some(
    (site) => site.file === file && site.trigger === trigger,
  );
}

/** The triggers of `files` not on the allow-list, and the allowed ones seen. */
function scanDocking(files: readonly { path: string; source: string }[]): {
  readonly found: string[];
  readonly allowedSeen: string[];
} {
  const found: string[] = [];
  const allowedSeen: string[] = [];
  for (const { path, source } of files) {
    const where =
      path === ENTITY_MODULE || path.startsWith(`${NPC_DIR}/`)
        ? "entity-state"
        : "anywhere";
    for (const trigger of npcDockingTriggers(source, where)) {
      if (isAllowed(path, trigger)) allowedSeen.push(`${path}: ${trigger}`);
      else found.push(`${path}: ${trigger}`);
    }
  }
  return { found, allowedSeen };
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

const STAND_IN = "src/sim/world/departure.ts";
const CAPTURE = 'if (captured) retireShip(world, entity.id, "docked");\n';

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
      npcDockingTrigger('retireShip(world, id, "docked");', "anywhere"),
    ).toBe('retireShip(world, id, "docked")');
    expect(
      npcDockingTrigger(
        "// pullInShip is not ported\nconst a = 1;",
        "anywhere",
      ),
    ).toBeUndefined();
    // A departure that is not a docking is not a dock entry.
    expect(
      npcDockingTrigger('retireShip(world, id, "jumped");', "anywhere"),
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

  it("lets through only the recorded stand-in capture, in its own file", () => {
    // The recorded site passes and is seen.
    expect(scanDocking([{ path: STAND_IN, source: CAPTURE }])).toEqual({
      found: [],
      allowedSeen: [`${STAND_IN}: retireShip(world, entity.id, "docked")`],
    });
    // The same capture anywhere else fails.
    expect(
      scanDocking([{ path: "src/sim/world/step.ts", source: CAPTURE }]).found,
    ).toEqual([
      'src/sim/world/step.ts: retireShip(world, entity.id, "docked")',
    ]);
    // Any other dock entry or docking retirement in the stand-in fails.
    expect(
      scanDocking([
        {
          path: STAND_IN,
          source: `${CAPTURE}enterDock(ship);\nretireShip(world, other, "docked");\n`,
        },
      ]).found,
    ).toEqual([
      `${STAND_IN}: enterDock`,
      `${STAND_IN}: retireShip(world, other, "docked")`,
    ]);
    // A docking state on an NPC still fails.
    expect(
      scanDocking([
        { path: "src/sim/npc/track.ts", source: 'nav.mode = "docking";\n' },
      ]).found,
    ).toEqual(['src/sim/npc/track.ts: "docking"']);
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

  it(`finds no NPC dock entry or docking state under src/sim but the recorded D-01 stand-in: ${RULE}`, () => {
    const files = listFilesUnder("src/sim")
      .filter((file) => file.endsWith(".ts"))
      .map((path) => ({
        path,
        source: readFileSync(join(REPO_ROOT, path), "utf8"),
      }));
    const { found, allowedSeen } = scanDocking(files);
    expect(found, `${TODO}: ${RULE}`).toEqual([]);
    // Positive witness: the scan sees every recorded site, so a renamed or
    // moved stand-in updates this list instead of slipping past it.
    expect(allowedSeen, RULE).toEqual(
      ALLOWED_DOCKING_SITES.map((site) => `${site.file}: ${site.trigger}`),
    );
  });

  it(`finds no boundingBox on DebrisModel in ${DEBRIS_MODULE}: when a pod and plate box is compiled, pass it to the corridor exemption (${TODO}), close the todo and delete this guard`, () => {
    expect(
      debrisModelHasBox(readFileSync(join(REPO_ROOT, DEBRIS_MODULE), "utf8")),
      `${TODO}: DebrisModel now declares a boundingBox. Pass the pod and plate box to the corridor exemption (shipIsInDockingCorridor), move ships-debris.json and its golden, then close the todo and delete this guard`,
    ).toBe(false);
  });
});
