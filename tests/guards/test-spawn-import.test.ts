// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The test pilots stay behind the `?test=1` hook (Phase 23.1, plan 23.1-20,
 * OQ4, todo `2026-11-19-guard-scanner-hardening.md` WR-05; threat T-23.1-36).
 *
 * Since the switch-on (CBT-19) NPCs fire in ordinary play through the priority
 * AI, so the CBT-15 guard (`fire-decision-source.test.ts`, "no firing decision
 * source reaches ordinary play") is retired. What stays is the narrowest form
 * of its structural half, over comment-stripped `src/**`:
 *
 * - `createTestPilotAi` and `createFlightScriptAi` (the test pilot builders)
 *   are named only under `src/sim/ai/**`;
 * - `src/sim/ai/test-spawn.ts`, the seam that builds the test pilots, is
 *   value-imported (an import, a re-export, a dynamic import or a side-effect
 *   import) only by `src/app/session/probe-publisher.ts`; a type-only import
 *   passes.
 *
 * The `aiKey` literal rule retired with the old guard: `priority-ai-unspawned
 * .test.ts` keeps the `"priority"` record literal in its defining files. It is
 * a tripwire, not a proof: the seam is gated at runtime by `?test=1`, which
 * taints the session so no autosave can make a spawned ship durable. A
 * legitimate move of a builder or of the seam's importer updates the allowlist
 * below in the same commit, with the reason in the commit body.
 */

import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const AI_DIRECTORY = "src/sim/ai/";
const TEST_SPAWN_MODULE = "src/sim/ai/test-spawn";
const SEAM_IMPORTER = "src/app/session/probe-publisher.ts";

const TRIPWIRE =
  "the test pilots stay behind the ?test=1 hook (plan 23.1-20, OQ4, T-23.1-36). This guard is a tripwire, not a proof: a legitimate move updates the allowlist in tests/guards/test-spawn-import.test.ts in the same commit, with the reason in the commit body";
const BUILDER_RULE = `${TRIPWIRE}. Test pilot builder named outside ${AI_DIRECTORY}**`;
const IMPORT_RULE = `${TRIPWIRE}. Value import of ${TEST_SPAWN_MODULE} outside ${SEAM_IMPORTER}`;

/** Whether `specifier`, written in the file at `path`, resolves to the seam. */
function resolvesToTestSpawn(path: string, specifier: string): boolean {
  const bare = specifier.replace(/\.(?:js|ts)$/, "");
  if (!specifier.startsWith(".")) return bare.endsWith("sim/ai/test-spawn");
  return (
    posix.normalize(posix.join(posix.dirname(path), bare)) === TEST_SPAWN_MODULE
  );
}

/** Each value import's specifier and the offset of its text in `cleaned`. */
function valueImports(cleaned: string): { spec: string; at: number }[] {
  const patterns = [
    // A static import or export-from; `import type` and `export type` skip.
    /\b(?:import|export)(?!\s+type\b)[^;"'`]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\bimport\s+["']([^"']+)["']/g,
  ];
  return patterns.flatMap((pattern) =>
    [...cleaned.matchAll(pattern)].map((match) => {
      const spec = match[1] as string;
      return { spec, at: match.index + match[0].lastIndexOf(spec) };
    }),
  );
}

/** Violations of `source` at `path`: `<path>:<line>: <rule>`; comments never count. */
function violationsOf(path: string, source: string): string[] {
  const cleaned = withoutComments(source);
  const found: string[] = [];
  if (!path.startsWith(AI_DIRECTORY)) {
    for (const match of cleaned.matchAll(
      /\b(?:createTestPilotAi|createFlightScriptAi)\b/g,
    )) {
      found.push(`${path}:${lineOf(cleaned, match.index)}: ${BUILDER_RULE}`);
    }
  }
  if (path !== SEAM_IMPORTER) {
    for (const { spec, at } of valueImports(cleaned)) {
      if (resolvesToTestSpawn(path, spec)) {
        found.push(`${path}:${lineOf(cleaned, at)}: ${IMPORT_RULE}`);
      }
    }
  }
  return found;
}

const SEAM_IMPORT =
  'import { spawnTestFlyers } from "../../sim/ai/test-spawn.js";\n';

describe("the test pilots stay behind the ?test=1 hook (OQ4, WR-05)", () => {
  it("finds no stray builder or seam import anywhere in src today", () => {
    const files = listSrcFiles();
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(files.length).toBeGreaterThanOrEqual(100);
    expect(files).toContain(SEAM_IMPORTER);
    expect(files).toContain("src/sim/ai/test-spawn.ts");
    const found = files.flatMap((path) =>
      violationsOf(path, readFileSync(join(process.cwd(), path), "utf8")),
    );
    expect(found, found.join("\n")).toEqual([]);
    // Not vacuous: the one importer does value-import the seam today.
    const importer = readFileSync(join(process.cwd(), SEAM_IMPORTER), "utf8");
    expect(
      valueImports(withoutComments(importer)).some(({ spec }) =>
        resolvesToTestSpawn(SEAM_IMPORTER, spec),
      ),
    ).toBe(true);
  });

  it("reports a test pilot builder named outside src/sim/ai, at its line", () => {
    const path = "src/sim/world/population/spawn.ts";
    const source = "const a = 1;\nconst ai = createFlightScriptAi(tick, o);\n";

    expect(violationsOf(path, source)).toEqual([`${path}:2: ${BUILDER_RULE}`]);
    expect(
      violationsOf("src/app/x.ts", "createTestPilotAi(tick, o);\n"),
    ).toHaveLength(1);
  });

  it("reports a value import, re-export, dynamic import and side-effect import of the seam", () => {
    const path = "src/app/session/game-session.ts";

    expect(violationsOf(path, SEAM_IMPORT)).toEqual([
      `${path}:1: ${IMPORT_RULE}`,
    ]);
    for (const source of [
      'export { spawnTestFlyers } from "../../sim/ai/test-spawn.js";\n',
      'const m = await import("../../sim/ai/test-spawn.js");\n',
      'import "../../sim/ai/test-spawn.js";\n',
    ]) {
      expect(violationsOf(path, source), source).toHaveLength(1);
    }
    // A multi-line import is reported at its specifier's line.
    expect(
      violationsOf(
        "src/sim/world/x.ts",
        'import {\n  spawnTestFlyers,\n} from "../ai/test-spawn.js";\n',
      ),
    ).toEqual([`src/sim/world/x.ts:3: ${IMPORT_RULE}`]);
  });

  it("allows the one importer, a type-only import, builders inside src/sim/ai and comments", () => {
    expect(violationsOf(SEAM_IMPORTER, SEAM_IMPORT)).toEqual([]);
    expect(
      violationsOf(
        "src/app/session/traffic.ts",
        'import type { FlyerRecords } from "../../sim/ai/test-spawn.js";\nexport type { X } from "../../sim/ai/test-spawn.js";\n',
      ),
    ).toEqual([]);
    expect(
      violationsOf("src/sim/ai/new-seam.ts", "createFlightScriptAi(t, o);\n"),
    ).toEqual([]);
    expect(
      violationsOf(
        "src/app/x.ts",
        `// createTestPilotAi\n/* ${SEAM_IMPORT} */\nexport const ok = 1;\n`,
      ),
    ).toEqual([]);
  });
});
