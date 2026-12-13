// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Every production world is begun or resumed with its birth tick (Phase 26.1,
 * D-09, DET-F2).
 *
 * The world lifecycle's `begin(marketSeed, birthTick?)` and
 * `resume(marketSeed, birthTick?)` fall back to tick 0 when the tick is absent.
 * That fallback exists for one caller only, the frozen Node harness
 * (`tests/helpers/ai-world.ts`, SHA-pinned by
 * `tests/guards/frozen-harness.test.ts`), which calls `begin(marketSeed)`. Under
 * `src/` a call without the tick would build a world on tick 0 while it steps
 * on the session tick, so its station's first evaluation would already be due
 * (the DET-F2 finding). This guard parses every `.ts` file under `src/` and
 * fails on a call of `begin` or `resume` reached through `.` or `?.` with
 * exactly one argument, its argument list on one line or spread over several.
 * A call with no argument (an audio context's `resume()`, the settings
 * overlay's) is another API and is not counted.
 *
 * The scan reads the TypeScript syntax tree, so a comment or a string that
 * spells such a call neither trips nor satisfies it. It is a tripwire, not a
 * proof: a method reached through an alias of another name is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { listSrcFiles } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The lifecycle methods whose second argument is the birth tick. */
const LIFECYCLE_METHODS: ReadonlySet<string> = new Set(["begin", "resume"]);

/** The files that call the lifecycle today; the scan must see each of them. */
const KNOWN_CALLERS = [
  "src/app/session/event-router.ts",
  "src/app/session/hyperspace-controller.ts",
  "src/app/session/flight-start.ts",
] as const;

/**
 * The fewest lifecycle calls the scan must find under `src/`. Plan 26.1-11
 * deleted the restore branch's `resume(marketSeed, 0)` in world-lifecycle.ts,
 * because format 7 has no in-flight restore (D-02), and lowered this from four
 * to three: the `begin` of `event-router.ts` and of `hyperspace-controller.ts`
 * and the seam's `resume` in `flight-start.ts`. Reviewed 2026-12-13.
 */
const MIN_CALLS = 3;

interface LifecycleCall {
  readonly path: string;
  readonly line: number;
  readonly method: string;
  readonly argumentCount: number;
}

/** Every `x.begin(...)` / `x?.resume(...)` call with at least one argument. */
function lifecycleCalls(path: string, source: string): LifecycleCall[] {
  const file = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const found: LifecycleCall[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      LIFECYCLE_METHODS.has(node.expression.name.text) &&
      node.arguments.length > 0
    ) {
      found.push({
        path,
        line:
          file.getLineAndCharacterOfPosition(node.expression.name.getStart())
            .line + 1,
        method: node.expression.name.text,
        argumentCount: node.arguments.length,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** `<path>:<line> <method>(...)` for every call that omits the birth tick. */
function missingBirthTicks(calls: readonly LifecycleCall[]): string[] {
  return calls
    .filter((call) => call.argumentCount === 1)
    .map(
      (call) =>
        `${call.path}:${String(call.line)} ${call.method}(...) has no birth tick (Phase 26.1, D-09)`,
    );
}

describe("missingBirthTicks", () => {
  it.each([
    [
      "an optional-chained begin",
      "ctx.core.worldLifecycle?.begin(nextSeed);\n",
    ],
    ["an optional-chained resume", "lifecycle?.resume(marketSeed);\n"],
    ["a plain begin", "lifecycle.begin(seed);\n"],
    [
      "a begin whose one argument spans several lines",
      "lifecycle.begin(\n  ctx.core.marketSeed ??\n    0,\n);\n",
    ],
  ])("should flag %s", (_name, source) => {
    // Act
    const found = missingBirthTicks(lifecycleCalls("src/x.ts", source));

    // Assert
    expect(found).toHaveLength(1);
  });

  it.each([
    ["a begin with its tick", "lifecycle?.begin(seed, state.tick);\n"],
    [
      "a resume with its tick over several lines",
      "lifecycle?.resume(\n  marketSeed,\n  state.tick,\n);\n",
    ],
    ["a resume with no argument", "audio.resume();\n"],
    ["a call in a comment", "// lifecycle.begin(seed);\n"],
    ["a call in a string", 'const text = "lifecycle.begin(seed)";\n'],
    ["a method declaration", "interface L { begin(seed: number): void }\n"],
  ])("should pass %s", (_name, source) => {
    // Act
    const found = missingBirthTicks(lifecycleCalls("src/x.ts", source));

    // Assert
    expect(found).toEqual([]);
  });
});

describe("the birth tick of every production world (D-09)", () => {
  it("should find no begin or resume under src/ without a birth tick", () => {
    // Arrange
    const paths = listSrcFiles();

    // Act
    const calls = paths.flatMap((path) =>
      lifecycleCalls(path, readFileSync(join(REPO_ROOT, path), "utf8")),
    );
    const found = missingBirthTicks(calls);

    // Assert: a broken walk must fail rather than pass on an empty list.
    expect(paths.length).toBeGreaterThan(100);
    expect(calls.length).toBeGreaterThanOrEqual(MIN_CALLS);
    for (const caller of KNOWN_CALLERS) {
      expect(calls.map((call) => call.path)).toContain(caller);
    }
    expect(found, found.join("\n")).toEqual([]);
  });
});
