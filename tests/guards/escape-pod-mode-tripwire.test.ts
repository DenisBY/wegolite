// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the first producer of the escape-pod flight mode (FOUND-21, plan
 * 27-04; Phase 31; pitfall 14).
 *
 * Phase 27 adds `"escapePod"` (Oolite's `STATUS_ESCAPE_SEQUENCE`) to
 * `FlightMode` in the type, the sanitiser and the hash only. Nothing sets it,
 * and every gate that decides by the flight mode was reviewed for the four
 * modes before it, not for this one. The first code that names the mode
 * outside its declaration is the eject command of Phase 31 (or a reader of the
 * mode), and before it lands the gates must be reviewed for the new member:
 *
 * - `stepSim` (`src/sim/sim.ts`) returns early only for `"dead"` and calls
 *   `stepFlight` for every other mode, so it would step the escape sequence as
 *   flight; its world-step gate steps the world only while the player is
 *   launching or in flight, so the world would freeze during the ride
 *   (REVIEWS items 13 and 28);
 * - the flight-mode gates pinned by `tests/guards/dead-mode-gates.test.ts`;
 * - `leaveNeedsConfirm` (`src/app/leave-guard.ts`), `screenForMode`
 *   (`src/app/mode.ts`), `snapshotForSave` (`src/persistence/autosave.ts`) and
 *   the save-controller skips (`src/app/session/save-controller.ts`);
 * - the clearing of `FlightState.doppelgangerId` at every world boundary (the
 *   jump, docking, death), with its entry in
 *   `tests/guards/entity-id-scope.test.ts` (REVIEWS item 21).
 *
 * The guard scans comment-stripped `src/**` for a quoted `escapePod` literal.
 * It may appear only in `src/sim/flight/state.ts` (the union) and
 * `src/sim/events.ts` (plan 27-05's `docked.via` member, a different union that
 * names the same word). Any other file fails with the review list; after the
 * review, the plan that adds the producer updates this guard. It is a
 * tripwire, not a proof: a producer that never spells the literal is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The files that may name the mode: its union, and `docked.via`'s. */
const ALLOWED: ReadonlySet<string> = new Set([
  "src/sim/flight/state.ts",
  "src/sim/events.ts",
]);

const LITERAL = /(["'`])escapePod\1/;

const REVIEW =
  'names the "escapePod" flight mode outside its declaration. Before the ' +
  "first producer lands (Phase 31), review for the new mode: stepSim in " +
  "src/sim/sim.ts (it calls stepFlight for every mode but dead, so it would " +
  "step the escape sequence as flight, and its world-step gate steps the " +
  "world only while launching or in flight, so the world would freeze); the " +
  "gates pinned by tests/guards/dead-mode-gates.test.ts; leaveNeedsConfirm, " +
  "screenForMode, snapshotForSave and the save-controller skips; and the " +
  "clearing of FlightState.doppelgangerId at every world boundary (jump, " +
  "docking, death) with its entry in tests/guards/entity-id-scope.test.ts. " +
  "Then update tests/guards/escape-pod-mode-tripwire.test.ts";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** The violations over `files`: `<path>:<line>: <review list>`. */
function escapePodViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (ALLOWED.has(path)) continue;
    withoutComments(source)
      .split("\n")
      .forEach((line, index) => {
        if (LITERAL.test(line)) {
          found.push(`${path}:${String(index + 1)}: ${REVIEW}`);
        }
      });
  }
  return found;
}

describe("escapePodViolations", () => {
  it("should find no producer of the escapePod mode on the tree", () => {
    // Arrange
    const files = listSrcFiles();
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(files.length).toBeGreaterThanOrEqual(100);
    const sources = files.map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));

    // Act
    const found = escapePodViolations(sources);

    // Assert
    expect(found, found.join("\n")).toEqual([]);
    // The declaration is in the scanned set, so the allow-list is not dead.
    expect(files).toContain("src/sim/flight/state.ts");
  });

  it("should fail a src file that sets the mode, naming the file and line", () => {
    // Arrange
    const producer: SourceFile = {
      path: "src/sim/player/eject.ts",
      source:
        'export function eject(state) {\n  state.mode = "escapePod";\n}\n',
    };

    // Act
    const found = escapePodViolations([producer]);

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^src\/sim\/player\/eject\.ts:2: /);
  });

  it("should name stepSim, stepFlight, the dead-mode gates and the doppelganger id in its message", () => {
    // Arrange
    const reader: SourceFile = {
      path: "src/app/hud.ts",
      source: "const riding = mode === 'escapePod';\n",
    };

    // Act
    const [message] = escapePodViolations([reader]);

    // Assert
    expect(message).toContain("stepSim");
    expect(message).toContain("stepFlight");
    expect(message).toContain("dead-mode-gates");
    expect(message).toContain("doppelgangerId");
    expect(message).toContain("snapshotForSave");
  });

  it("should allow the declaration and the docked.via member", () => {
    // Arrange
    const declarations: SourceFile[] = [
      {
        path: "src/sim/flight/state.ts",
        source: 'export type FlightMode = "docked" | "escapePod";\n',
      },
      {
        path: "src/sim/events.ts",
        source: 'via: "station" | "escapePod";\n',
      },
    ];

    // Act
    const found = escapePodViolations(declarations);

    // Assert
    expect(found).toEqual([]);
  });

  it("should ignore the word in a comment", () => {
    // Arrange
    const commented: SourceFile = {
      path: "src/sim/sim.ts",
      source: '// Phase 31 adds "escapePod" here.\nconst a = 1;\n',
    };

    // Act
    const found = escapePodViolations([commented]);

    // Assert
    expect(found).toEqual([]);
  });
});
