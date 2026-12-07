// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * No runtime import cycle among the files under `src` (plan 24-12, review
 * round 4 R4-19). Modules of a cycle are evaluated in an order that depends on
 * which one is imported first, so a module constant can be read before it
 * exists. The NPC hold, the debris release and the ejection are the place where
 * one nearly appeared: `debris.ts` gets the hold as a parameter, and the dump
 * has its own module (`src/sim/world/npc-dump.ts`).
 *
 * Only runtime imports are checked. `import type` and `export type` are erased
 * and never order the evaluation, so a cycle that needs one is harmless:
 * counted with them, `src` held seven groups of files in cycles (56 files) at
 * commit 75f1c675, and none at run time. Under `verbatimModuleSyntax`
 * (`tsconfig.json`) an import whose specifiers are all inline `type`
 * (`import { type A } from`) still loads its module, so it counts. A dynamic
 * `import()` runs after the evaluation and does not count.
 */

import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { listSrcFiles } from "./source-scan.js";

describe("the runtime imports of src", () => {
  it("should form no cycle", () => {
    const sources = new Map(
      listSrcFiles().map((path): [string, string] => [
        path,
        readFileSync(join(process.cwd(), path), "utf8"),
      ]),
    );

    const graph = runtimeGraph(sources);

    // The scan sees the tree: a rule that found no import would pass.
    expect([...graph.values()].flat().length).toBeGreaterThan(sources.size);
    expect(cyclesOf(graph)).toEqual([]);
  });
});

describe("the cycle search", () => {
  it("should report the files of a runtime cycle, and not the file that enters it", () => {
    const graph = runtimeGraph(
      new Map([
        ["src/a.ts", 'import { b } from "./dir/b.js";'],
        ["src/dir/b.ts", 'export * from "../c";'],
        ["src/c.ts", 'import { type A } from "./a.js";'],
        ["src/main.ts", 'import "./a.js";'],
      ]),
    );

    expect(cyclesOf(graph)).toEqual([["src/a.ts", "src/c.ts", "src/dir/b.ts"]]);
  });

  it.each([
    'import type { A } from "./a.js";',
    'export type { A } from "./a.js";',
    '// import { a } from "./a.js";',
    'const load = () => import("./a.js");',
  ])("should not report a cycle closed only by: %s", (backEdge) => {
    const graph = runtimeGraph(
      new Map([
        ["src/a.ts", 'import { b } from "./b.js";'],
        ["src/b.ts", 'import { c } from "./c.js";'],
        ["src/c.ts", backEdge],
      ]),
    );

    expect(cyclesOf(graph)).toEqual([]);
  });
});

// Helpers

/** Whether a statement imports or re-exports a module that is loaded. */
function loadedSpecifier(statement: ts.Statement): string | undefined {
  if (ts.isImportDeclaration(statement)) {
    const erased =
      statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword;
    return !erased && ts.isStringLiteral(statement.moduleSpecifier)
      ? statement.moduleSpecifier.text
      : undefined;
  }
  if (ts.isExportDeclaration(statement)) {
    const from = statement.moduleSpecifier;
    return !statement.isTypeOnly &&
      from !== undefined &&
      ts.isStringLiteral(from)
      ? from.text
      : undefined;
  }
  return undefined;
}

/** The files of `sources` that `path` loads through a relative specifier. */
function runtimeImports(
  path: string,
  source: string,
  sources: ReadonlyMap<string, string>,
): string[] {
  return ts
    .createSourceFile(path, source, ts.ScriptTarget.Latest)
    .statements.flatMap((statement) => {
      const specifier = loadedSpecifier(statement);
      if (specifier?.startsWith(".") !== true) return [];
      const target = posix
        .join(posix.dirname(path), specifier)
        .replace(/(\.js)?$/, ".ts");
      return sources.has(target) ? [target] : [];
    });
}

/** Each file of `sources` with the files it loads. */
type ImportGraph = ReadonlyMap<string, readonly string[]>;

function runtimeGraph(sources: ReadonlyMap<string, string>): ImportGraph {
  return new Map(
    [...sources].map(([path, source]): [string, string[]] => [
      path,
      runtimeImports(path, source, sources),
    ]),
  );
}

/** The groups of two or more files that all load each other, sorted. */
function cyclesOf(graph: ImportGraph): string[][] {
  const reached = new Map(
    [...graph.keys()].map((path): [string, ReadonlySet<string>] => [
      path,
      reachableFrom(path, graph),
    ]),
  );
  const groups = new Map<string, string[]>();
  for (const [path, reachable] of reached) {
    const group = [...reachable]
      .filter((other) => other !== path && reached.get(other)?.has(path))
      .concat(path)
      .sort();
    if (group.length > 1) groups.set(group.join(), group);
  }
  return [...groups.values()];
}

/** Every file loaded by `start`, directly or not. */
function reachableFrom(start: string, graph: ImportGraph): ReadonlySet<string> {
  const seen = new Set<string>();
  const open = [start];
  for (let path = open.pop(); path !== undefined; path = open.pop()) {
    for (const next of graph.get(path) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      open.push(next);
    }
  }
  return seen;
}
