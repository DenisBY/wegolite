// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the app readers of the escape-pod flight mode (FOUND-21, plan
 * 27-04; Phase 31; pitfall 14).
 *
 * Phase 27 added `"escapePod"` (Oolite's `STATUS_ESCAPE_SEQUENCE`) to
 * `FlightMode` with no producer, and this guard failed on the first code that
 * named the mode. Plan 31-03 added the producer (`ejectEscapePod`,
 * `src/sim/player/escape-pod.ts`) and reviewed the simulation for the new
 * member: `stepSim` handles the eject and the rescue before `stepFlight`,
 * whose pod branch coasts and docks through `enterDocked`; the world gate and
 * the combat bookkeeping step the ride; every negative mode gate has its
 * verdict in `tests/guards/dead-mode-gates.test.ts`; and `enterDocked` clears
 * `FlightState.doppelgangerId` at the rescue. So the literal is allowed in
 * every file under `src/sim/`.
 *
 * Plan 31-06 reviewed the event router (`src/app/session/event-router.ts`),
 * so it may name the mode too. Its `docked` arm runs unchanged for the rescue:
 * the empty hold unloads, the import check runs, no fine is due at status 0,
 * the world ends and the one docking autosave writes the rescued state; the
 * rescue only adds its line. The save path needs no change: `snapshotForSave`
 * and the save-controller skips refuse every mode but docked, so the ride is
 * never saved. It also reviewed `leaveNeedsConfirm` (`src/app/leave-guard.ts`):
 * the prompt asks during the ride as in flight (CONTEXT, Claude's Discretion),
 * because leaving returns to the last docked save.
 *
 * Plan 31-07 reviewed the render driver (`src/app/session/render-driver.ts`):
 * the in-flight camera branch and the messages-only HUD draw serve the pod,
 * and `hudHidden`, the skim, the heat warning and the hints stay gated on
 * flight or docked, so each is off during the ride.
 *
 * Outside those files it still fails, because the other app readers are not
 * reviewed yet:
 *
 * - `screenForMode` (`src/app/mode.ts`), `snapshotForSave`
 *   (`src/persistence/autosave.ts`) and the save-controller skips
 *   (`src/app/session/save-controller.ts`), which refuse every mode but docked
 *   and so need no change (plan 31-06 proves it at the session).
 *
 * Plan 31-07 retires this guard after that review. The guard scans
 * comment-stripped `src/**` for a quoted `escapePod` literal. It is a
 * tripwire, not a proof: a reader that never spells the literal is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The reviewed tree: the simulation may name the mode (plan 31-03). */
const ALLOWED_PREFIX = "src/sim/";

/** The reviewed app files, each with the plan that reviewed it. */
const ALLOWED_FILES: ReadonlySet<string> = new Set([
  // Plan 31-06: the eject's arm and the rescue's branch of the docked arm.
  "src/app/session/event-router.ts",
  // Plan 31-06: the leave prompt asks during the ride as in flight.
  "src/app/leave-guard.ts",
  // Plan 31-07: the pod's camera and the messages-only HUD draw (D-04).
  "src/app/session/render-driver.ts",
]);

const LITERAL = /(["'`])escapePod\1/;

const REVIEW =
  'names the "escapePod" flight mode outside src/sim. The app readers of the ' +
  "mode are reviewed in Phase 31 before they name it: screenForMode, " +
  "snapshotForSave and the save-controller skips. Plan 31-07 retires " +
  "tests/guards/escape-pod-mode-tripwire.test.ts after that review";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** The violations over `files`: `<path>:<line>: <review list>`. */
function escapePodViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (path.startsWith(ALLOWED_PREFIX) || ALLOWED_FILES.has(path)) continue;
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
  it("should find no reader of the escapePod mode outside src/sim on the tree", () => {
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
    // The producer is in the scanned set, so the allowed prefix is not dead.
    expect(files).toContain("src/sim/player/escape-pod.ts");
  });

  it("should fail an app file that reads the mode, naming the file and line", () => {
    // Arrange
    const reader: SourceFile = {
      path: "src/app/hud.ts",
      source:
        "export function riding(mode) {\n  return mode === 'escapePod';\n}\n",
    };

    // Act
    const found = escapePodViolations([reader]);

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^src\/app\/hud\.ts:2: /);
  });

  it("should name the app readers and the plan that retires the guard in its message", () => {
    // Arrange
    const reader: SourceFile = {
      path: "src/persistence/autosave.ts",
      source: 'const riding = state.mode === "escapePod";\n',
    };

    // Act
    const [message] = escapePodViolations([reader]);

    // Assert
    expect(message).toContain("screenForMode");
    expect(message).toContain("snapshotForSave");
    expect(message).toContain("save-controller");
    expect(message).toContain("31-07");
  });

  it("should allow a file under src/sim that sets or reads the mode", () => {
    // Arrange
    const simulation: SourceFile[] = [
      {
        path: "src/sim/player/escape-pod.ts",
        source:
          'export function eject(state) {\n  state.mode = "escapePod";\n}\n',
      },
      {
        path: "src/sim/events.ts",
        source: 'via: "station" | "escapePod";\n',
      },
    ];

    // Act
    const found = escapePodViolations(simulation);

    // Assert
    expect(found).toEqual([]);
  });

  it("should allow the reviewed app files and no other", () => {
    // Arrange
    const source = 'if (event.via === "escapePod") rescue();\n';
    const files: SourceFile[] = [
      { path: "src/app/session/event-router.ts", source },
      { path: "src/app/leave-guard.ts", source },
      { path: "src/app/session/render-driver.ts", source },
      { path: "src/app/mode.ts", source },
    ];

    // Act
    const found = escapePodViolations(files);

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^src\/app\/mode\.ts:1: /);
  });

  it("should ignore the word in a comment", () => {
    // Arrange
    const commented: SourceFile = {
      path: "src/app/session/render-driver.ts",
      source: '// Phase 31 adds "escapePod" here.\nconst a = 1;\n',
    };

    // Act
    const found = escapePodViolations([commented]);

    // Assert
    expect(found).toEqual([]);
  });
});
