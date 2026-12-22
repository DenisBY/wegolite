// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one docked entry (D-12, DEATH-09, pitfall 15).
 *
 * Every docking sets the docked state through `enterDocked`
 * (`src/sim/dock/enter.ts`): the manual capture, the docking computer and the
 * escape pod's rescue. A second setter on the side would skip `dockCount`, the
 * clock advance, the hyperspace-attempt reset or the docked event. Over every
 * `.ts` file under `src/`, on non-comment lines, this guard reports
 * `<path>:<line>: <rule>` for each assignment of the docked literal to a
 * `.mode` (an `=` that is not part of `==` or `===`, any quote style) in a file
 * other than:
 *
 * - `src/sim/dock/enter.ts`, the one docking entry;
 * - `src/persistence/autosave.ts`, the save restore (`restoreFromSave`): it
 *   rebuilds a saved docked state, which is not a docking (no `dockCount`, no
 *   clock advance, no `docked` event), so it is not routed through the helper.
 *
 * A comparison with the literal (`===`, `!==`) is not an assignment, and an
 * assignment of another mode (`inFlight` in `flight-start.ts`, `launch.ts` and
 * `arrival.ts`) is not seen.
 *
 * It is a tripwire, not a proof. It does not see a setter that builds the
 * literal from a variable, and it does not see a docked mode set through an
 * object literal or a spread (`mode: "docked"` in a literal): `initFlightState`
 * in `src/sim/flight/state.ts` builds a fresh docked state that way, which is
 * not a docking. The second case is left to review, because a fresh state
 * legitimately starts docked and the same pattern also matches types and probe
 * records.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The one docking entry. */
const ENTER = "src/sim/dock/enter.ts";
/** The save restore: a rebuilt docked state, not a docking. */
const RESTORE = "src/persistence/autosave.ts";
const ALLOWED: readonly string[] = [ENTER, RESTORE];

const RULE =
  "a docked mode is set outside the one docking entry; a docking must call enterDocked (D-12)";

/** `.mode = "docked"`: an `=` that is not the start of `==` or `===`. */
const DOCKED_ASSIGNMENT = /\.mode\s*=(?!=)\s*["'`]docked["'`]/;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/**
 * The violations over `files` (repo-relative posix paths and their text):
 * `<path>:<line>: <rule>`, in file then line order.
 */
function dockedEntryViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (ALLOWED.includes(path)) continue;
    withoutComments(source)
      .split("\n")
      .forEach((line, index) => {
        if (DOCKED_ASSIGNMENT.test(line)) {
          found.push(`${path}:${String(index + 1)}: ${RULE}`);
        }
      });
  }
  return found;
}

/** Every `.ts` file under `src`, read from the working tree. */
function srcTree(): SourceFile[] {
  return listSrcFiles().map((path) => ({
    path,
    source: readFileSync(join(REPO_ROOT, path), "utf8"),
  }));
}

/** The tree with `path` replaced by (or extended with) `source`. */
function withFile(
  tree: readonly SourceFile[],
  path: string,
  source: string,
): SourceFile[] {
  return [...tree.filter((file) => file.path !== path), { path, source }];
}

describe("only the docking entry and the save restore set the docked mode (D-12)", () => {
  const tree = srcTree();
  const paths = tree.map((file) => file.path);

  it("passes on the current tree, and the tree holds what the guard reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    for (const path of ALLOWED) expect(paths).toContain(path);
    const found = dockedEntryViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("fails on a rescue file that sets the docked mode on the side", () => {
    // Arrange
    const rescue = 'const state = pod;\nstate.mode = "docked";\n';

    // Act
    const found = dockedEntryViolations(
      withFile(tree, "src/sim/dock/rescue.ts", rescue),
    );

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^src\/sim\/dock\/rescue\.ts:2: /);
    expect(found[0]).toContain("D-12");
  });

  it("fails on a single-quoted or spaced docked assignment", () => {
    const found = dockedEntryViolations(
      withFile(
        tree,
        "src/sim/dock/rescue.ts",
        "state.mode='docked';\nflight.mode  =  `docked`;\n",
      ),
    );
    expect(found).toHaveLength(2);
  });

  it("passes on a comparison with the docked literal", () => {
    const found = dockedEntryViolations(
      withFile(
        tree,
        "src/sim/dock/probe.ts",
        'if (state.mode === "docked") run();\nif (state.mode !== "docked") run();\n',
      ),
    );
    expect(found).toEqual([]);
  });

  it("passes on an assignment of another mode", () => {
    const found = dockedEntryViolations(
      withFile(tree, "src/sim/dock/launch2.ts", 'state.mode = "inFlight";\n'),
    );
    expect(found).toEqual([]);
  });

  it("passes on a commented-out docked assignment", () => {
    const found = dockedEntryViolations(
      withFile(
        tree,
        "src/sim/dock/old.ts",
        '// state.mode = "docked";\n/* state.mode = "docked"; */\n',
      ),
    );
    expect(found).toEqual([]);
  });

  it("sees the real save restore once it is no longer allowed", () => {
    // The tree case would pass vacuously if the scan could not see the restore:
    // scanning it under another path must report its assignment.
    const restore = tree.find((file) => file.path === RESTORE);
    if (restore === undefined) throw new Error(`no ${RESTORE} in the tree`);
    const found = dockedEntryViolations([
      { path: "src/persistence/restore-copy.ts", source: restore.source },
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^src\/persistence\/restore-copy\.ts:\d+: /);
  });
});
