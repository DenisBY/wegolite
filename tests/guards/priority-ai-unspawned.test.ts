// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A priority AI enters play only through the populator's spawn, behind the AI
 * flag (FOUND-20, AI-02; plan 21-07, threat T-21-14; plan 23-24, D-19).
 *
 * The scan is comment-stripped `src/**`, two rules:
 *
 * - The literal `"priority"` may appear only in the three files that define
 *   the key, its registry entry and its module. A record literal anywhere
 *   else (a populator, a probe, a spawn hook) fails: every record comes from
 *   the one builder, `createPriorityAi`, so its first think is due (plan 23-08)
 *   and carries the priority `fire` param (plan 23.1-20). Since the CBT-15
 *   guard retired (plan 23.1-20, OQ4), this rule alone keeps record literals
 *   in the three files; `tests/guards/test-spawn-import.test.ts` keeps the
 *   test pilots behind the hook.
 * - `createPriorityAi(` may be called only from
 *   `src/sim/world/population/spawn.ts`, the spawn plan 23-24 added, which
 *   gives a trader and its escorts their AI only when the session's AI flag is
 *   on (D-19: off in ordinary play until Phase 23.1; on since plan 23.1-20,
 *   CBT-19), and from its defining
 *   module. A second spawn path (a launch, a test hook) fails until it is
 *   added here on purpose, with its own flag story. Tests are outside `src/`.
 *
 * Plan 23-24 lifted the Phase 21 rule ("nothing spawns a priority AI") after
 * the comms entity params resolve in the HUD (todo
 * `2026-12-02-comms-entity-params-in-the-hud`, completed). It is a tripwire,
 * not a proof: it cannot see a key assembled at run time.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The definition, the registry entry and the module: the only files naming it. */
const PRIORITY_FILES: readonly string[] = [
  "src/sim/ai/types.ts",
  "src/sim/ai/registry.ts",
  "src/sim/ai/priority.ts",
];

const PRIORITY_RULE =
  'a "priority" AI record is named outside its three defining files (AI-02): build it with createPriorityAi, which only the populator spawn calls (plan 23-24, D-19)';

/** The defining module, and the one spawn path that may build a priority record. */
const BUILDER_FILES: readonly string[] = [
  "src/sim/ai/priority.ts",
  "src/sim/world/population/spawn.ts",
];

const BUILDER_RULE =
  "createPriorityAi is called outside the populator spawn (plan 23-24, D-19: traders and escorts get their AI at spawn, behind the AI flag, off in ordinary play until Phase 23.1): a new spawn path is added to BUILDER_FILES in tests/guards/priority-ai-unspawned.test.ts on purpose, with its flag";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** Violations over `files`: `<path>:<line>: <rule>`; comments never count. */
function priorityViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (PRIORITY_FILES.includes(path)) continue;
    const cleaned = withoutComments(source);
    for (const match of cleaned.matchAll(/["'`]priority["'`]/g)) {
      found.push(`${path}:${lineOf(cleaned, match.index)}: ${PRIORITY_RULE}`);
    }
  }
  for (const { path, source } of files) {
    if (BUILDER_FILES.includes(path)) continue;
    const cleaned = withoutComments(source);
    for (const match of cleaned.matchAll(/\bcreatePriorityAi\s*\(/g)) {
      found.push(`${path}:${lineOf(cleaned, match.index)}: ${BUILDER_RULE}`);
    }
  }
  return found;
}

describe("a priority AI enters play only through the populator spawn (plan 23-24, D-19)", () => {
  const violationsOf = (path: string, source: string): string[] =>
    priorityViolations([{ path, source }]);

  it("finds the priority key in its three files and the builder called only by the spawn", () => {
    const files = listSrcFiles();

    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(files.length).toBeGreaterThanOrEqual(100);
    for (const path of [
      ...PRIORITY_FILES,
      ...BUILDER_FILES,
      "src/sim/world/populate.ts",
      "src/sim/world/world.ts",
    ]) {
      expect(files).toContain(path);
    }

    const found = priorityViolations(
      files.map((path) => ({
        path,
        source: readFileSync(join(REPO_ROOT, path), "utf8"),
      })),
    );
    expect(found, found.join("\n")).toEqual([]);
  });

  it("sees the spawn's real builder call, so the builder scan is not vacuous", () => {
    const spawn = withoutComments(
      readFileSync(
        join(REPO_ROOT, "src/sim/world/population/spawn.ts"),
        "utf8",
      ),
    );
    expect(spawn).toMatch(/\bcreatePriorityAi\s*\(/);
    // ... and the scan reports that very source anywhere else.
    expect(
      violationsOf("src/sim/world/population/launch.ts", spawn).some((line) =>
        line.endsWith(BUILDER_RULE),
      ),
    ).toBe(true);
  });

  it("reports a builder call outside the populator spawn, naming plan 23-24 and D-19", () => {
    const path = "src/app/session/test-hooks.ts";
    const source = [
      "const a = createPriorityAi(tree, tick);",
      'const b = createPriorityAi ("trader", 0, 2);',
      "",
    ].join("\n");

    const found = violationsOf(path, source);
    expect(found).toEqual([
      `${path}:1: ${BUILDER_RULE}`,
      `${path}:2: ${BUILDER_RULE}`,
    ]);
    expect(found[0]).toContain("23-24");
    expect(found[0]).toContain("D-19");
  });

  it("allows the builder in its module and in the populator spawn, and ignores it in comments", () => {
    const call = "const ai = createPriorityAi(tree, tick, maxEscorts);\n";
    for (const path of BUILDER_FILES) {
      expect(violationsOf(path, call)).toEqual([]);
    }
    expect(
      violationsOf(
        "src/sim/world/step.ts",
        "// spawned with createPriorityAi(tree, tick)\n",
      ),
    ).toEqual([]);
  });

  it("matches the real key in its definition file, so the scan is not vacuous", () => {
    const types = withoutComments(
      readFileSync(join(REPO_ROOT, "src/sim/ai/types.ts"), "utf8"),
    );
    expect(types).toMatch(/["'`]priority["'`]/);
  });

  it("reports a populator that spawns aiKey priority", () => {
    const path = "src/sim/world/populate.ts";
    const source = [
      "const ai = {",
      '  aiKey: "priority",',
      "  params: {},",
      "};",
      "",
    ].join("\n");

    expect(violationsOf(path, source)).toEqual([`${path}:2: ${PRIORITY_RULE}`]);
  });

  it("reports the literal in the app probe", () => {
    const path = "src/app/probe.ts";
    const source = 'export const KEY = "priority";\n';

    expect(violationsOf(path, source)).toEqual([`${path}:1: ${PRIORITY_RULE}`]);
  });

  it("reports single-quoted and template literals too", () => {
    const path = "src/sim/world/test-spawn.ts";
    const source = ["const a = 'priority';", "const b = `priority`;", ""].join(
      "\n",
    );

    expect(violationsOf(path, source)).toEqual([
      `${path}:1: ${PRIORITY_RULE}`,
      `${path}:2: ${PRIORITY_RULE}`,
    ]);
  });

  it("allows the three defining files", () => {
    const source = 'export const AI_KEYS = ["test-pilot", "priority"];\n';

    for (const path of PRIORITY_FILES) {
      expect(violationsOf(path, source)).toEqual([]);
    }
  });

  it("ignores the word in comments and in other identifiers", () => {
    const text = [
      '// aiKey: "priority" is Phase 23, not here',
      '/* spawn { aiKey: "priority" } later */',
      'const FOOTER_STATUS_PRIORITY = ["a"];',
      'const note = "priority queue";',
      "",
    ].join("\n");

    expect(violationsOf("src/ui/station-footer.ts", text)).toEqual([]);
  });
});
