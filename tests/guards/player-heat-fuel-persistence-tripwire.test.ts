// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the first writer of the player's `fuelAccumulator` or
 * `airResistanceFactor` (FOUND-21, plan 27-04; Phase 30; Phase 27 review
 * IN-01).
 *
 * Phase 27 adds both fields to `PlayerCombatState` in the type, the sanitiser
 * and the hash only. The combat hash prints each one while it is not 0, but
 * neither is saved (saves are docked-only, format 7) and `dockReset` clears
 * neither. Nothing writes them yet, so they are always 0 and nothing moves.
 * Once a writer lands (the sun skim and the cabin heat of Phase 30), a docked
 * session that carries on would hash differently from the same docked state
 * reloaded from its save, which rebuilds a pristine combat state. Before that
 * writer lands it must persist the fields or reset them (at least in
 * `dockReset`), as the todo `2026-12-14-player-heat-fuel-persistence.md`
 * records.
 *
 * The guard scans comment-stripped `src/**` for a write to either field: an
 * assignment, a compound assignment, `++`/`--`, or an object-literal (or
 * type) member `field:`. Each field has its own allow-list:
 *
 * - `airResistanceFactor` exists only on the player: `src/sim/combat/state.ts`
 *   declares, creates, sanitises and hashes it.
 * - `fuelAccumulator` is also the NPC's `Entity.fuelAccumulator` (D-07), so
 *   the modules that own that entity field (its declaration, the spawn, the
 *   sanitiser, the snapshot codec and the NPC injector burn) are allowed too.
 *
 * Any other file fails with the todo's name. It is a tripwire, not a proof: a
 * writer inside an allowed module, or one that never spells the field, is not
 * seen; the plan that adds the writer closes the todo and updates this guard.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The player-only field: declared, created, sanitised and hashed here. */
const PLAYER_STATE = "src/sim/combat/state.ts";

/** The files that may write each field (see the module doc). */
const ALLOWED: Readonly<Record<string, ReadonlySet<string>>> = {
  airResistanceFactor: new Set([PLAYER_STATE]),
  fuelAccumulator: new Set([
    PLAYER_STATE,
    "src/sim/world/entity.ts",
    "src/sim/world/world.ts",
    "src/sim/world/sanitize.ts",
    "src/sim/world/snapshot.ts",
    "src/sim/npc/flight.ts",
  ]),
};

/** A write: `.field =`, `.field += ...`, `.field++`, `--x.field` or `field:`. */
const WRITE = (field: string): RegExp =>
  new RegExp(
    `(?:\\.${field}\\s*(?:[-+*/%]?=(?!=)|\\+\\+|--))` +
      `|(?:(?:\\+\\+|--)\\s*[\\w$.]*\\.${field}\\b)` +
      `|(?:\\b${field}\\??\\s*:)`,
  );

const TODO =
  ".planning/todos/pending/2026-12-14-player-heat-fuel-persistence.md";

const REVIEW = (field: string): string =>
  `writes the player's ${field} outside its declaring, sanitising and ` +
  "hashing modules. Neither the player's fuelAccumulator nor its " +
  "airResistanceFactor is saved or cleared in dockReset, so the first " +
  "writer (Phase 30) must persist or reset them, so a continued docked " +
  `session hashes like its reload. See ${TODO}, then update ` +
  "tests/guards/player-heat-fuel-persistence-tripwire.test.ts";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** The violations over `files`: `<path>:<line>: <review text>`. */
function heatFuelWriteViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    const lines = withoutComments(source).split("\n");
    for (const [field, allowed] of Object.entries(ALLOWED)) {
      if (allowed.has(path)) continue;
      const write = WRITE(field);
      lines.forEach((line, index) => {
        if (write.test(line)) {
          found.push(`${path}:${String(index + 1)}: ${REVIEW(field)}`);
        }
      });
    }
  }
  return found;
}

describe("heatFuelWriteViolations", () => {
  it("should find no writer of either field outside the allowed modules on the tree", () => {
    // Arrange
    const files = listSrcFiles();
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(files.length).toBeGreaterThanOrEqual(100);
    const sources = files.map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));

    // Act
    const found = heatFuelWriteViolations(sources);

    // Assert
    expect(found, found.join("\n")).toEqual([]);
    // Every allowed file is in the scanned set, so no allow-list entry is dead.
    for (const allowed of Object.values(ALLOWED)) {
      for (const path of allowed) expect(files).toContain(path);
    }
  });

  it("should fail a src file that writes the player's fuel accumulator, naming the file, the line and the todo", () => {
    // Arrange
    const skim: SourceFile = {
      path: "src/sim/flight/sun-skim.ts",
      source:
        "export function skim(combat, dt) {\n" +
        "  combat.fuelAccumulator += dt * 0.5;\n" +
        "}\n",
    };

    // Act
    const found = heatFuelWriteViolations([skim]);

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^src\/sim\/flight\/sun-skim\.ts:2: /);
    expect(found[0]).toContain("2026-12-14-player-heat-fuel-persistence.md");
  });

  it.each([
    ["an assignment", "combat.airResistanceFactor = 0.4;\n"],
    ["an increment", "combat.airResistanceFactor++;\n"],
    ["a pre-decrement", "--combat.airResistanceFactor;\n"],
    [
      "an object-literal member",
      "return { ...combat, airResistanceFactor: 1 };\n",
    ],
  ])("should fail %s of the air resistance factor", (_name, source) => {
    // Arrange
    const writer: SourceFile = { path: "src/sim/sim.ts", source };

    // Act
    const found = heatFuelWriteViolations([writer]);

    // Assert
    expect(found).toHaveLength(1);
  });

  it("should fail an air resistance write even in an NPC module the fuel accumulator may use", () => {
    // Arrange
    const writer: SourceFile = {
      path: "src/sim/npc/flight.ts",
      source: "state.airResistanceFactor = 0;\n",
    };

    // Act
    const found = heatFuelWriteViolations([writer]);

    // Assert
    expect(found).toHaveLength(1);
  });

  it("should allow a read, a comparison and a comment", () => {
    // Arrange
    const reader: SourceFile = {
      path: "src/app/hud-model.ts",
      source:
        "// Phase 30 sets combat.fuelAccumulator = x here.\n" +
        "const skimming = combat.fuelAccumulator > 0;\n" +
        "const still = combat.airResistanceFactor === 0;\n",
    };

    // Act
    const found = heatFuelWriteViolations([reader]);

    // Assert
    expect(found).toEqual([]);
  });
});
