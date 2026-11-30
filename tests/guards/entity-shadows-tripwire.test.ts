// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: entity shadows are deferred (Phase 22.3 plan 12; FIDELITY E-237,
 * E-240, E-245).
 *
 * `src/render/shadow.ts` holds Oolite's sun-shadow geometry for a point. Two
 * modules use it today: the render driver (the dust's sunlit test, E-240) and
 * the direct-vision glare `src/render/bodies/sun-glare.ts` (E-245), which
 * imports the shared occlusion primitive. Lighting ships and stations by it,
 * Oolite's per-entity `isSunlit`, is the todo `2026-11-29-entity-shadows`
 * (E-237). This guard fails, naming the todo, the glare module and E-245,
 * when any other `src/` module imports `src/render/shadow.ts` (a static,
 * re-exporting or dynamic import, comments stripped). Tests are outside its
 * scan, so `tests/render/shadow.test.ts` may import it.
 *
 * Its limit: it is an import scan. It fails on any new importer, but not on a
 * copy of the geometry written elsewhere; a reviewer of shadow or lighting
 * code reads the todo too.
 */

import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const TODO = ".planning/todos/pending/2026-11-29-entity-shadows.md";
const SHADOW_MODULE = "src/render/shadow.ts";
const DRIVER = "src/app/session/render-driver.ts";
const GLARE = "src/render/bodies/sun-glare.ts";

/** The two modules allowed to import the shadow module. */
const ALLOWED: ReadonlySet<string> = new Set([DRIVER, GLARE]);

const RULE = `imports ${SHADOW_MODULE} outside the render driver and ${GLARE} (the glare's shared occlusion primitive, FIDELITY E-245): entity shadows are deferred; read the todo first (see ${TODO})`;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

interface ImportStatement {
  readonly path: string;
  readonly line: number;
  readonly target: string;
}

/** The module a relative specifier of `from` names, or the specifier itself. */
function resolveSpecifier(from: string, specifier: string): string {
  if (!specifier.startsWith(".")) return specifier;
  return posix.join(posix.dirname(from), specifier).replace(/\.js$/, ".ts");
}

/** Every static, re-exporting and dynamic import of `files` (comments stripped). */
function importsOf(files: readonly SourceFile[]): ImportStatement[] {
  const found: ImportStatement[] = [];
  for (const { path, source } of files) {
    const text = withoutComments(source);
    for (const match of text.matchAll(
      /^[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^;"'`]*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gm,
    )) {
      const specifier = match[1] ?? match[2] ?? "";
      found.push({
        path,
        line: lineOf(text, match.index),
        target: resolveSpecifier(path, specifier),
      });
    }
  }
  return found;
}

/** The violations over `files`: `<path>:<line>: <rule>`. */
function entityShadowViolations(files: readonly SourceFile[]): string[] {
  return importsOf(files)
    .filter(
      (statement) =>
        statement.target === SHADOW_MODULE && !ALLOWED.has(statement.path),
    )
    .map((statement) => `${statement.path}:${String(statement.line)}: ${RULE}`);
}

/** Every `.ts` file under `src`, read from the working tree. */
function srcTree(): SourceFile[] {
  return listSrcFiles().map((path) => ({
    path,
    source: readFileSync(join(REPO_ROOT, path), "utf8"),
  }));
}

function withFile(
  tree: readonly SourceFile[],
  path: string,
  source: string,
): SourceFile[] {
  return [...tree.filter((file) => file.path !== path), { path, source }];
}

describe("entity shadows wait for their todo (tripwire)", () => {
  const tree = srcTree();

  it("passes on the current tree, and the tree holds what the guard reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const paths = tree.map((file) => file.path);
    expect(paths).toContain(SHADOW_MODULE);
    for (const allowed of ALLOWED) expect(paths).toContain(allowed);
    const found = entityShadowViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("sees both allowed imports of the shadow module (positive controls)", () => {
    const importers = importsOf(tree)
      .filter((statement) => statement.target === SHADOW_MODULE)
      .map((statement) => statement.path);
    expect(importers).toContain(DRIVER);
    expect(importers).toContain(GLARE);
  });

  it("fails on a static, a type, a re-exporting and a dynamic import from any other module", () => {
    const probe = "src/render/bodies/station.ts";
    for (const line of [
      'import { playerSunlit } from "../shadow.js";',
      'import type { ShadowOccluder } from "../shadow.js";',
      'export { shadowAtPointOcclusion } from "../shadow.js";',
      'const shadow = await import("../shadow.js");',
    ]) {
      const found = entityShadowViolations(
        withFile(tree, probe, `${line}\nexport const unused = 1;\n`),
      );
      expect(found, line).toEqual([`${probe}:1: ${RULE}`]);
    }
  });

  it("ignores an import that only a comment mentions", () => {
    const probe = "src/render/bodies/station.ts";
    const found = entityShadowViolations(
      withFile(
        tree,
        probe,
        '// import { playerSunlit } from "../shadow.js";\nexport const unused = 1;\n',
      ),
    );
    expect(found).toEqual([]);
  });

  it("names the todo, the glare module and E-245, and the todo exists and names this guard under its Tripwire heading", () => {
    expect(RULE).toContain("2026-11-29-entity-shadows");
    expect(RULE).toContain(GLARE);
    expect(RULE).toContain("E-245");
    const todo = readFileSync(join(REPO_ROOT, TODO), "utf8");
    const heading = todo.indexOf("\n## Tripwire\n");
    expect(heading).toBeGreaterThan(0);
    const section = todo.slice(heading).split(/\n## /)[1] ?? "";
    expect(section).toContain("tests/guards/entity-shadows-tripwire.test.ts");
  });

  it("finds E-245's Wegolite cell on the line of `export function sunGlareAlpha`", () => {
    const glare = readFileSync(join(REPO_ROOT, GLARE), "utf8").split("\n");
    const line =
      glare.findIndex((text) =>
        text.startsWith("export function sunGlareAlpha"),
      ) + 1;
    expect(line).toBeGreaterThan(0);
    const fidelity = readFileSync(join(REPO_ROOT, "FIDELITY.md"), "utf8");
    const row = fidelity
      .split("\n")
      .find((text) => /\|\s*E-245\s*\|\s*$/.test(text));
    expect(row).toBeDefined();
    expect(row).toContain(`\`${GLARE}:${String(line)}\``);
  });
});
