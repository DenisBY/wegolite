// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the escape capsule's authored explosion is data only (Phase 27
 * plan 27-08, REVIEWS item 6; todo 2026-12-13-capsule-explosion-type).
 *
 * Plan 27-08 compiles the escape capsule into the NPC catalogue, and its record
 * carries `explosionType` (`oolite-builtin-slowcloud`, `oolite-builtin-fastspark`,
 * `oolite-builtin-flash`, `shipdata.plist:2096`), the only one in the catalogue.
 * In Oolite an authored `explosion_type` replaces the default cloud for that
 * ship (`ShipEntity.m:7956-7963`); `src/render/bodies/explosions.ts` draws the
 * default cloud and flash for every hull and reads no `explosionType`. While no
 * code spawns or draws a capsule that is correct. The guard fails, naming the
 * todo, on any of
 *
 * - (a) a non-comment `"escape-capsule"` string literal (any quote style) in a
 *   `.ts` file under `src/`: the first code that spawns, draws or picks the
 *   capsule by key;
 * - (b) a non-comment `explosionType` token in a `.ts` file under `src/` other
 *   than the two record schemas that declare it,
 *   `src/content/schemas/ship-npc.ts` and, since plan 32-01 (D-08),
 *   `src/content/schemas/ship-debris.ts`.
 *
 * The consuming phase (31 or 32) ports the capsule's explosion or records a
 * FIDELITY divergence, and updates this guard in the same commit. It keys on
 * tokens, so it is green on the current tree and each rule has a synthetic
 * input that fails. It is a tripwire, not a proof: a consumer spelled without
 * the tokens is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const TODO = ".planning/todos/pending/2026-12-13-capsule-explosion-type.md";

/** The modules that may name `explosionType`: the two record schemas. */
const SCHEMA_MODULES: readonly string[] = [
  "src/content/schemas/ship-npc.ts",
  "src/content/schemas/ship-debris.ts",
];

const RULE =
  `the escape capsule's authored explosion_type (shipdata.plist:2096) replaces the default cloud in Oolite ` +
  `(ShipEntity.m:7956-7963), but src/render/bodies/explosions.ts draws the default for every hull: ` +
  `port the capsule's explosion or record a FIDELITY divergence in the consuming phase (31 or 32), ` +
  `and update this guard (see ${TODO})`;
const CAPSULE_RULE = `a src file names the escape-capsule key: ${RULE}`;
const EXPLOSION_RULE = `a src file outside ${SCHEMA_MODULES.join(" and ")} reads explosionType: ${RULE}`;

/** The capsule key as a string literal: "escape-capsule", 'escape-capsule' or `escape-capsule`. */
const CAPSULE_LITERAL = /(["'`])escape-capsule\1/;

/** The record field's name as a token. */
const EXPLOSION_TOKEN = /\bexplosionType\b/;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

describe("the escape capsule's explosion stays data only (tripwire, Phase 32)", () => {
  const tree = srcTree();

  it("passes on the current tree, and the scan holds the files it reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const paths = tree.map((file) => file.path);
    for (const schema of SCHEMA_MODULES) expect(paths).toContain(schema);
    expect(paths).toContain("src/render/bodies/explosions.ts");
    expect(paths).toContain("src/sim/world/population/spawn.ts");
    const found = violations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("sees each schema's own explosionType declaration, so the exemption is not vacuous", () => {
    for (const path of SCHEMA_MODULES) {
      const schema = sourceOf(tree, path);
      expect(EXPLOSION_TOKEN.test(withoutComments(schema)), path).toBe(true);
    }
  });

  it("fails on a src file that names the escape-capsule key, naming the todo and the Oolite sources", () => {
    for (const quote of [`"`, `'`, "`"]) {
      const found = violations(
        withFile(
          tree,
          "src/sim/world/capsule.ts",
          `export const CAPSULE_KEY = ${quote}escape-capsule${quote};\n`,
        ),
      );
      expect(found).toEqual([`src/sim/world/capsule.ts:1: ${CAPSULE_RULE}`]);
      for (const name of [
        TODO,
        "shipdata.plist:2096",
        "ShipEntity.m:7956-7963",
        "src/render/bodies/explosions.ts",
      ]) {
        expect(found[0]).toContain(name);
      }
    }
  });

  it("fails on a src file outside the schema that reads explosionType", () => {
    const found = violations(
      withFile(
        tree,
        "src/render/bodies/explosions.ts",
        `${sourceOf(tree, "src/render/bodies/explosions.ts")}\nconst chosen = record.explosionType;\n`,
      ),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(
      /^src\/render\/bodies\/explosions\.ts:\d+: a src file outside /,
    );
    expect(found[0]).toContain(TODO);
  });

  it("passes on a src file that names either only in a comment", () => {
    const found = violations(
      withFile(
        tree,
        "src/sim/world/capsule.ts",
        [
          `// Phase 32 spawns "escape-capsule" and reads explosionType.`,
          `/** The "escape-capsule" record's explosionType is data only. */`,
          `export const PHASE = 32;`,
          "",
        ].join("\n"),
      ),
    );
    expect(found).toEqual([]);
  });

  it("does not take a longer key or a part of the key for the capsule key", () => {
    const found = violations(
      withFile(
        tree,
        "src/sim/world/capsule.ts",
        `export const A = "escape-capsule-pod";\nexport const B = "escape";\n`,
      ),
    );
    expect(found).toEqual([]);
  });
});

// Helpers

/** The violations over `files`: `<path>:<line>: <rule>`. */
function violations(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  for (const { path, source } of files) {
    withoutComments(source)
      .split("\n")
      .forEach((line, index) => {
        const at = `${path}:${String(index + 1)}`;
        if (CAPSULE_LITERAL.test(line)) out.push(`${at}: ${CAPSULE_RULE}`);
        if (!SCHEMA_MODULES.includes(path) && EXPLOSION_TOKEN.test(line)) {
          out.push(`${at}: ${EXPLOSION_RULE}`);
        }
      });
  }
  return out;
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

function sourceOf(tree: readonly SourceFile[], path: string): string {
  const file = tree.find((entry) => entry.path === path);
  if (file === undefined) throw new Error(`no ${path} in the tree`);
  return file.source;
}
