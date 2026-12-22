// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Departure-path tripwire (Phase 21, pitfall C11).
 *
 * A ship leaves the world by one of two paths that must stay apart: `killShip`
 * when it dies (it explodes, drops debris, credits a kill and pays the bounty)
 * and `retireShip` when it departs (docking, a jump, a landing, expiry: none of
 * those). A departure routed through `killShip` would credit a kill and drop
 * cargo for a trader that merely docked; a death routed through `retireShip`
 * would vanish without its explosion.
 *
 * The scan is comment-stripped `src/**`:
 *
 * - a `killShip(` call may appear only at its definition (`src/sim/world/kill.ts`)
 *   and at its three production callers: `src/sim/world/step.ts` (energy at 0),
 *   `src/sim/combat/step.ts` (the kill loop) and `src/sim/world/doppelganger.ts`
 *   (Phase 31: the player's abandoned ship explodes, with no killer and no
 *   debris; it never departs), and
 * - a `retireShip(` call may appear only at its definition
 *   (`src/sim/world/retire.ts`) and in Phase 23's departure stand-in
 *   (`src/sim/world/departure.ts`, plan 23-17: the docking capture), which
 *   joined the allow-list below in its own commit.
 *
 * A third scan (plan 26-03, security audit item 8) covers the store's own
 * removal, `store.kill(`, which bypasses both functions: it may appear only in
 * the seven files of `STORE_KILL_FILES`, each with its reason.
 *
 * It is a tripwire, not a proof: it cannot see a call through an alias.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The files that may contain a `killShip(` token: the definition and the three callers. */
const KILL_SHIP_FILES: readonly string[] = [
  "src/sim/world/kill.ts",
  "src/sim/world/step.ts",
  "src/sim/combat/step.ts",
  // The abandoned ship of the escape sequence explodes; it never departs.
  "src/sim/world/doppelganger.ts",
];

/** The files that may contain a `retireShip(` token: the definition and the departure stand-in. */
const RETIRE_SHIP_FILES: readonly string[] = [
  "src/sim/world/retire.ts",
  "src/sim/world/departure.ts",
];

/**
 * The files that may contain a `store.kill(` token, each with the removal it
 * makes. Every other removal goes through one of these.
 */
const STORE_KILL_FILES: Readonly<Record<string, string>> = {
  "src/sim/world/kill.ts": "death: killShip removes the dead ship",
  "src/sim/world/retire.ts": "departure: retireShip removes a departing ship",
  "src/sim/world/step.ts": "an NPC's scoop: the pod goes into its hold",
  "src/sim/combat/scoop.ts": "the player's scoop: the pod goes into the hold",
  "src/sim/world/debris.ts": "debris: a cargo piece docks at the station",
  "src/sim/world/world.ts":
    "killEntity: the sanitiser's repair of an entity of unknown kind",
  "src/sim/world/population/spawn.ts":
    "the population rollback: a partly spawned group is removed",
};

const STORE_KILL_RULE =
  "an entity leaves the world's store only through killShip, retireShip or one of the removals named in STORE_KILL_FILES (security audit item 8): a new store.kill( caller updates that allow-list in tests/guards/departure-path.test.ts in its own commit, with its reason";

const DEPARTURE_RULE =
  "a ship leaves the world through killShip when it dies and through retireShip when it departs (pitfall C11): a new caller of either updates the allow-list in tests/guards/departure-path.test.ts in its own commit (Phase 23's departure stand-in is the first retireShip caller)";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** Violations over `files`: `<path>:<line>: <rule>`; comments never count. */
function departureViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    const cleaned = withoutComments(source);
    if (!KILL_SHIP_FILES.includes(path)) {
      for (const match of cleaned.matchAll(/\bkillShip\s*\(/g)) {
        found.push(
          `${path}:${lineOf(cleaned, match.index)}: ${DEPARTURE_RULE}`,
        );
      }
    }
    if (!RETIRE_SHIP_FILES.includes(path)) {
      for (const match of cleaned.matchAll(/\bretireShip\s*\(/g)) {
        found.push(
          `${path}:${lineOf(cleaned, match.index)}: ${DEPARTURE_RULE}`,
        );
      }
    }
    if (!Object.hasOwn(STORE_KILL_FILES, path)) {
      for (const match of cleaned.matchAll(/\bstore\s*\.\s*kill\s*\(/g)) {
        found.push(
          `${path}:${lineOf(cleaned, match.index)}: ${STORE_KILL_RULE}`,
        );
      }
    }
  }
  return found;
}

describe("departures and kills stay on separate paths", () => {
  const APP = "src/app/session/x.ts";
  const violationsOf = (source: string, path = APP): string[] =>
    departureViolations([{ path, source }]);

  it("finds no stray killShip or retireShip call in src today", () => {
    const files = listSrcFiles();

    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(files.length).toBeGreaterThanOrEqual(100);
    for (const path of [
      ...KILL_SHIP_FILES,
      ...RETIRE_SHIP_FILES,
      ...Object.keys(STORE_KILL_FILES),
    ]) {
      expect(files).toContain(path);
    }

    const sources = files.map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));
    const found = departureViolations(sources);
    expect(found, found.join("\n")).toEqual([]);

    // The allow-lists are not vacuous: each file names its function.
    for (const path of KILL_SHIP_FILES) {
      const source = sources.find((file) => file.path === path)?.source ?? "";
      expect(withoutComments(source), path).toMatch(/\bkillShip\s*\(/);
    }
    for (const path of RETIRE_SHIP_FILES) {
      const source = sources.find((file) => file.path === path)?.source ?? "";
      expect(withoutComments(source), path).toMatch(/\bretireShip\s*\(/);
    }
    for (const path of Object.keys(STORE_KILL_FILES)) {
      const source = sources.find((file) => file.path === path)?.source ?? "";
      expect(withoutComments(source), path).toMatch(/\bstore\s*\.\s*kill\s*\(/);
    }
  });

  it("fails a store.kill call outside its seven files, with file and line", () => {
    const text = ["const a = 1;", "  world.store.kill(id);", ""].join("\n");

    expect(violationsOf(text)).toEqual([`${APP}:2: ${STORE_KILL_RULE}`]);
    expect(violationsOf("world.store . kill (id);\n")).toHaveLength(1);
    const found = violationsOf("world.store.kill(id);\n", "src/sim/npc/x.ts");
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("security audit item 8");
  });

  it("allows store.kill in each of its seven files", () => {
    for (const path of Object.keys(STORE_KILL_FILES)) {
      expect(violationsOf("world.store.kill(id);\n", path), path).toEqual([]);
    }
    expect(Object.keys(STORE_KILL_FILES)).toHaveLength(7);
  });

  it("ignores store.kill in comments and in unrelated names", () => {
    const text = [
      "// world.store.kill(id) is named here",
      "/* store.kill(a); */",
      "/**",
      " * calls store.kill(",
      " */",
      "const x = restore.kill(1); const y = store.killAll(2);",
      "",
    ].join("\n");

    expect(violationsOf(text)).toEqual([]);
  });

  it("counts store.kill inside a string literal, as the killShip and retireShip scans do", () => {
    // `withoutComments` keeps literals intact, so a quoted call is flagged
    // (the loud direction); no file under src/ quotes one today.
    expect(violationsOf('const s = "world.store.kill(id)";\n')).toHaveLength(1);
  });

  it("fails a killShip call in the departure file, with file and line", () => {
    const text = ["const a = 1;", "killShip(world, id, 0, events);", ""].join(
      "\n",
    );

    expect(violationsOf(text, "src/sim/world/retire.ts")).toEqual([
      `src/sim/world/retire.ts:2: ${DEPARTURE_RULE}`,
    ]);
  });

  it("fails a retireShip call in the stepper, with file and line", () => {
    const text = ["", "  retireShip(world, id, 'docked');", ""].join("\n");

    expect(violationsOf(text, "src/sim/world/step.ts")).toEqual([
      `src/sim/world/step.ts:2: ${DEPARTURE_RULE}`,
    ]);
  });

  it("fails a killShip call anywhere outside its three files", () => {
    expect(violationsOf("killShip (w, i, 0, e);\n")).toHaveLength(1);
    expect(
      violationsOf("killShip(w, i, 0, e);\n", "src/sim/combat/step.ts"),
    ).toEqual([]);
    expect(
      violationsOf("killShip(w, i, 0, e);\n", "src/sim/world/step.ts"),
    ).toEqual([]);
  });

  it("allows retireShip at its definition and names the rule on failure", () => {
    expect(
      violationsOf(
        "export function retireShip(w, i, r) {}\n",
        "src/sim/world/retire.ts",
      ),
    ).toEqual([]);
    expect(
      violationsOf(
        "retireShip(world, entity.id, 'docked');\n",
        "src/sim/world/departure.ts",
      ),
    ).toEqual([]);
    expect(
      violationsOf(
        "killShip(world, id, 0, events);\n",
        "src/sim/world/departure.ts",
      ),
    ).toHaveLength(1);
    const found = violationsOf("retireShip(w, i, 'jumped');\n");
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("pitfall C11");
    expect(found[0]).toContain("Phase 23");
  });

  it("ignores either name in comments", () => {
    const text = [
      "// killShip(world) and retireShip(world) are named here",
      "/* killShip(a); retireShip(b); */",
      "/**",
      " * calls killShip( or retireShip(",
      " */",
      "export const ok = 1;",
      "",
    ].join("\n");

    expect(violationsOf(text)).toEqual([]);
  });

  it("does not flag an unrelated identifier that contains the name", () => {
    expect(
      violationsOf("const x = mykillShip(1); const y = retireShips(2);\n"),
    ).toEqual([]);
  });
});
