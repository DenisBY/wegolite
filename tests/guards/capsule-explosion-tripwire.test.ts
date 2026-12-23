// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the escape capsule's record key has one spelling, and its authored
 * explosion is data only (Phase 27 plan 27-08, REVIEWS item 6; Phase 32 plans
 * 32-04, D-06 and D-09, and 32-05, D-08).
 *
 * Plan 27-08 compiled the escape capsule into the NPC catalogue, and its record
 * carries `explosionType` (`oolite-builtin-slowcloud`, `oolite-builtin-fastspark`,
 * `oolite-builtin-flash`, `shipdata.plist:2096`). Its todo,
 * `2026-12-13-capsule-explosion-type`, is closed by plan 32-04: the capsule
 * draws the owner's "Collapse" (`src/render/bodies/collapse.ts`, a FIDELITY
 * divergence from Oolite's builtins, CONTEXT D-06) and no code reads the
 * record's `explosionType`. The rules stay because the key must keep one
 * spelling: every module that spawns, draws or picks the capsule names
 * `ESCAPE_CAPSULE_KEY`, so a renamed key or a second spelling cannot drift
 * apart. Over the comment-stripped `src` tree the guard fails on
 *
 * - (a) a `.ts` line under `src/` with the quoted key `escape-capsule` (any
 *   quote style), other than the one line of `src/sim/world/capsule.ts` that
 *   declares `ESCAPE_CAPSULE_KEY`. A second line there fails too, and the
 *   allowed line must exist, so the allowance is not vacuous;
 * - (b) a non-comment `explosionType` token in a `.ts` file under `src/` other
 *   than the schemas and the readers: the two record schemas that declare it,
 *   `src/content/schemas/ship-npc.ts` and, since plan 32-01 (D-08),
 *   `src/content/schemas/ship-debris.ts`, and its one reader, the router's
 *   `wreckExploded` arm in `src/app/session/event-router.ts`, which since plan
 *   32-05 (D-08) draws a wreck model's listed settings (debris records only:
 *   the capsule's record is an NPC record the router never looks up). Each
 *   allowed file must declare the token, so the allowance is not vacuous.
 *
 * It keys on tokens, so it is green on the current tree and each rule has a
 * synthetic input that fails. It is a tripwire, not a proof: a consumer
 * spelled without the tokens is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The one module, and the one line in it, that may spell the capsule key. */
const KEY_MODULE = "src/sim/world/capsule.ts";
const KEY_DECLARATION =
  /^export const ESCAPE_CAPSULE_KEY = (["'`])escape-capsule\1;$/;

/**
 * The modules that may name `explosionType`, the schemas and the readers: the
 * three record schemas, and the router, which reads a wreck model's list (plan
 * 32-05, D-08).
 */
const SCHEMAS_AND_READERS: readonly string[] = [
  "src/content/schemas/ship-npc.ts",
  "src/content/schemas/ship-debris.ts",
  "src/content/schemas/ship-missile.ts",
  "src/app/session/event-router.ts",
];

const CAPSULE_RULE =
  `a src line other than ESCAPE_CAPSULE_KEY's declaration in ${KEY_MODULE} spells the escape-capsule key: ` +
  `import ESCAPE_CAPSULE_KEY instead, so the key keeps one spelling (plan 32-04, D-09)`;
const EXPLOSION_RULE =
  `a src file outside the schemas and the readers (${SCHEMAS_AND_READERS.join(", ")}) reads explosionType: ` +
  `the escape capsule draws the owner's Collapse (src/render/bodies/collapse.ts, CONTEXT D-06) instead of ` +
  `its authored explosion_type (shipdata.plist:2096, ShipEntity.m:7956-7963), and only the router draws a ` +
  `wreck model's list (plan 32-05, D-08); a new reader of the field needs a FIDELITY decision and an ` +
  `update of this guard (plan 32-04, D-09)`;

/** The capsule key as a string literal: "escape-capsule", 'escape-capsule' or `escape-capsule`. */
const CAPSULE_LITERAL = /(["'`])escape-capsule\1/;

/** The record field's name as a token. */
const EXPLOSION_TOKEN = /\bexplosionType\b/;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

describe("the escape capsule's key has one spelling and its explosion type stays data only (tripwire, Phase 32)", () => {
  const tree = srcTree();

  it("passes on the current tree, and the scan holds the files it reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const paths = tree.map((file) => file.path);
    for (const allowed of SCHEMAS_AND_READERS) {
      expect(paths).toContain(allowed);
    }
    expect(paths).toContain(KEY_MODULE);
    expect(paths).toContain("src/render/bodies/explosions.ts");
    expect(paths).toContain("src/sim/world/population/spawn.ts");
    const found = violations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("sees the one allowed line, ESCAPE_CAPSULE_KEY's declaration, so the allowance is not vacuous", () => {
    const lines = withoutComments(sourceOf(tree, KEY_MODULE))
      .split("\n")
      .filter((line) => CAPSULE_LITERAL.test(line));
    expect(lines).toHaveLength(1);
    expect(lines[0]?.trim()).toMatch(KEY_DECLARATION);
  });

  it("sees each schema's own explosionType declaration and the router's read, so the exemption is not vacuous", () => {
    for (const path of SCHEMAS_AND_READERS) {
      const source = sourceOf(tree, path);
      expect(EXPLOSION_TOKEN.test(withoutComments(source)), path).toBe(true);
    }
    // The router is allowed as the one reader (plan 32-05, D-08): it must
    // still read the field outside comments.
    expect(SCHEMAS_AND_READERS).toContain("src/app/session/event-router.ts");
    expect(
      EXPLOSION_TOKEN.test(
        withoutComments(sourceOf(tree, "src/app/session/event-router.ts")),
      ),
    ).toBe(true);
  });

  it("fails on a second src file that spells the escape-capsule key, in any quote style", () => {
    for (const quote of [`"`, `'`, "`"]) {
      const found = violations(
        withFile(
          tree,
          "src/app/session/capsule-view.ts",
          `export const KEY = ${quote}escape-capsule${quote};\n`,
        ),
      );
      expect(found).toEqual([
        `src/app/session/capsule-view.ts:1: ${CAPSULE_RULE}`,
      ]);
      expect(found[0]).toContain("ESCAPE_CAPSULE_KEY");
    }
  });

  it("fails on a second line in the key's own module that spells the key", () => {
    const source = sourceOf(tree, KEY_MODULE);
    const found = violations(
      withFile(
        tree,
        KEY_MODULE,
        `${source}\nexport const ROLE = "escape-capsule";\n`,
      ),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(
      /^src\/sim\/world\/capsule\.ts:\d+: a src line other than/,
    );
  });

  it("fails on a repeated declaration line in the key's own module", () => {
    const source = sourceOf(tree, KEY_MODULE);
    const declaration = withoutComments(source)
      .split("\n")
      .find((line) => KEY_DECLARATION.test(line.trim()));
    if (declaration === undefined) throw new Error("no key declaration");
    const found = violations(
      withFile(tree, KEY_MODULE, `${source}\n${declaration}\n`),
    );
    expect(found).toHaveLength(1);
  });

  it("fails on a src file outside the schemas and the readers that reads explosionType", () => {
    const found = violations(
      withFile(
        tree,
        "src/render/bodies/explosions.ts",
        `${sourceOf(tree, "src/render/bodies/explosions.ts")}\nconst chosen = record.explosionType;\n`,
      ),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(
      /^src\/render\/bodies\/explosions\.ts:\d+: a src file outside the schemas and the readers /,
    );
    expect(found[0]).toContain("FIDELITY");
  });

  it("passes on a src file that names either only in a comment", () => {
    const found = violations(
      withFile(
        tree,
        "src/sim/world/capsule-notes.ts",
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
        "src/sim/world/capsule-notes.ts",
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
    let declared = false;
    withoutComments(source)
      .split("\n")
      .forEach((line, index) => {
        const at = `${path}:${String(index + 1)}`;
        if (CAPSULE_LITERAL.test(line)) {
          // The one allowed line: ESCAPE_CAPSULE_KEY's first declaration.
          const allowed =
            path === KEY_MODULE &&
            !declared &&
            KEY_DECLARATION.test(line.trim());
          if (allowed) declared = true;
          else out.push(`${at}: ${CAPSULE_RULE}`);
        }
        if (!SCHEMAS_AND_READERS.includes(path) && EXPLOSION_TOKEN.test(line)) {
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
