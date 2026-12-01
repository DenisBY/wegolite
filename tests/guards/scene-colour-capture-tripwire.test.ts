// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the misplaced scene-colour capture records (Phase 22.3 UAT,
 * G-22.3-2; model consensus option B, 2026-12-01).
 *
 * `tests/fixtures/oolite-reference/scene-colour.json` holds records whose
 * reader rectangle or pixel sits on the wrong thing: the bloom-on (pass 1)
 * planet-sea and planet-cloud of Lave, planet-land of Oresri and Isence and
 * planet-cloud of Biramabi (a pass 2 rect reused after the planet turned), all
 * 16 `flashers` peaks and the 8 `overlap-flasher-hull` patches (the second and
 * third flasher of the column, not flasher A), and the one `dust-card` mote
 * (over the nebula). The decision kept every value unchanged and annotated
 * them in the fixture's `source.placementAudit`; the todo corrects them on
 * first use. No shipped calibration reads them today.
 *
 * This guard fails, naming the todo and `source.placementAudit`, when a `.ts`
 * file under `src/`, `tests/` or `tools/` that loads the fixture (its
 * comment-stripped code names `scene-colour.json`) reads the `flashers`,
 * `overlaps` or `dust` array, names `overlap-flasher-hull` or `dust-card`,
 * selects bloom-on or pass-1 records, or reads the `scene` array without a
 * bloom-off selection. `tests/render/scene-colour.oolite.test.ts` is exempt:
 * it is the fixture's shape test, which parses every array and resolves the
 * audit's entries against the records, so it must read them all.
 *
 * Its limits are textual. Escapes: a helper module that loads the fixture is
 * scanned, but the files importing it are not; a file that selects bloom off
 * for one read and reads `scene` generically elsewhere passes; a quote inside
 * a regex literal can desynchronise `withoutComments` (see source-scan.ts).
 * False positives: an unrelated property or key named `flashers`, `overlaps`,
 * `dust` or `scene`, or a ternary `cond ? dust : x`, in a file that also loads
 * this fixture. A false positive is resolved by reading the todo, not by
 * widening the exemption list silently.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { lineOf, listFilesUnder, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const TODO =
  ".planning/todos/pending/2026-12-01-scene-colour-capture-placement.md";
const GUARD = "tests/guards/scene-colour-capture-tripwire.test.ts";
const SHAPE_TEST = "tests/render/scene-colour.oolite.test.ts";
const FIXTURE_NAME = "scene-colour.json";

/** The shape test and this guard: the only files allowed every read. */
const EXEMPT: ReadonlySet<string> = new Set([SHAPE_TEST, GUARD]);

const SEE = `the records are misplaced (see source.placementAudit in the fixture and ${TODO})`;

/** A quote of any style. */
const Q = "[\"'`]";

/** A property read, an object or schema key, or the quoted name. */
function arrayRead(names: string): RegExp {
  return new RegExp(
    `\\.(?:${names})(?![\\w-])|\\b(?:${names})\\s*:|${Q}(?:${names})${Q}`,
  );
}

/** `field` compared with `===`/`==` to `equal`, or with `!==`/`!=` to `unequal`, in either order. */
function selects(field: string, equal: string, unequal: string): string {
  const name = `\\b${field}(?![\\w$])`;
  const operand = `[\\w$.?]*${name}`;
  return [
    `${name}\\s*===?\\s*${Q}${equal}${Q}`,
    `${Q}${equal}${Q}\\s*===?\\s*${operand}`,
    `${name}\\s*!==?\\s*${Q}${unequal}${Q}`,
    `${Q}${unequal}${Q}\\s*!==?\\s*${operand}`,
  ].join("|");
}

interface Rule {
  readonly pattern: RegExp;
  readonly text: string;
}

const RULE_ARRAYS: Rule = {
  pattern: arrayRead("flashers|overlaps|dust"),
  text: `reads the flashers, overlaps or dust array of ${FIXTURE_NAME}: ${SEE}`,
};
const RULE_NAMES: Rule = {
  pattern: /(?<![\w-])(?:overlap-flasher-hull|dust-card)(?![\w-])/,
  text: `names overlap-flasher-hull or dust-card of ${FIXTURE_NAME}: ${SEE}`,
};
const RULE_BLOOM_ON: Rule = {
  pattern: new RegExp(
    [
      selects("bloom", "on", "off"),
      selects("pass", "1", "2"),
      `\\b(?:bloom|pass)\\s*:\\s*z\\.literal\\(\\s*${Q}(?:on|1)${Q}\\s*\\)`,
    ].join("|"),
  ),
  text: `selects bloom-on or pass-1 records of ${FIXTURE_NAME}: ${SEE}`,
};
const SCENE_READ = arrayRead("scene");
/** `bloom` compared with `===`/`==` to "off" in either order, or `bloom: z.literal("off")`. */
const BLOOM_OFF = new RegExp(
  [
    `\\bbloom(?![\\w$])\\s*===?\\s*${Q}off${Q}`,
    `${Q}off${Q}\\s*===?\\s*[\\w$.?]*\\bbloom(?![\\w$])`,
    `\\bbloom\\s*:\\s*z\\.literal\\(\\s*${Q}off${Q}\\s*\\)`,
  ].join("|"),
);
const RULE_SCENE: Rule = {
  pattern: SCENE_READ,
  text: `reads the scene array of ${FIXTURE_NAME} without a bloom-off selection: ${SEE}`,
};

/** A scanned file with its comments already stripped (once per file). */
interface SourceFile {
  readonly path: string;
  readonly code: string;
}

function violationAt(path: string, text: string, rule: Rule): string[] {
  const match = rule.pattern.exec(text);
  if (match === null) return [];
  return [`${path}:${String(lineOf(text, match.index))}: ${rule.text}`];
}

/** Whether a file's code (comments stripped) loads the capture fixture. */
function loadsFixture(code: string): boolean {
  return code.includes(FIXTURE_NAME);
}

/** The violations over `files`: `<path>:<line>: <rule>`, one per rule per file. */
function captureViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, code } of files) {
    if (EXEMPT.has(path)) continue;
    if (!loadsFixture(code)) continue;
    found.push(
      ...violationAt(path, code, RULE_ARRAYS),
      ...violationAt(path, code, RULE_NAMES),
      ...violationAt(path, code, RULE_BLOOM_ON),
    );
    if (!BLOOM_OFF.test(code))
      found.push(...violationAt(path, code, RULE_SCENE));
  }
  return found;
}

/** Every `.ts` file under `src`, `tests` and `tools`, read from the working tree. */
function scannedTree(): SourceFile[] {
  return ["src", "tests", "tools"]
    .flatMap((root) => listFilesUnder(root))
    .filter((path) => path.endsWith(".ts"))
    .map((path) => ({
      path,
      code: withoutComments(readFileSync(join(REPO_ROOT, path), "utf8")),
    }));
}

function withFile(
  tree: readonly SourceFile[],
  path: string,
  source: string,
): SourceFile[] {
  return [
    ...tree.filter((file) => file.path !== path),
    { path, code: withoutComments(source) },
  ];
}

const PROBE = "tests/render/probe.test.ts";
const LOADER =
  'const capture = load("../fixtures/oolite-reference/scene-colour.json");';

/** A synthetic consumer: the loader on line 1, `line` on line 2. */
function consumer(line: string): string {
  return `${LOADER}\n${line}\nexport const unused = 1;\n`;
}

/** Each probe line and the one rule it must trip. */
const POSITIVE: readonly (readonly [string, Rule])[] = [
  ["const peaks = capture.flashers;", RULE_ARRAYS],
  ["const Peaks = z.object({ flashers: z.array(z.string()) });", RULE_ARRAYS],
  ["const patches = fixture.overlaps;", RULE_ARRAYS],
  ["const motes = fixture.dust;", RULE_ARRAYS],
  ['const point = "overlap-flasher-hull";', RULE_NAMES],
  ['const pose = "dust-card";', RULE_NAMES],
  ['const lit = rows.filter((r) => r.bloom === "on");', RULE_BLOOM_ON],
  ['const lit = rows.filter((r) => r.bloom !== "off");', RULE_BLOOM_ON],
  ['const lit = rows.filter((r) => "on" === r.bloom);', RULE_BLOOM_ON],
  ['const first = rows.filter((r) => r.pass === "1");', RULE_BLOOM_ON],
  ['const Row = z.object({ bloom: z.literal("on") });', RULE_BLOOM_ON],
  [
    'const sea = fixture.scene.find((r) => r.point === "planet-sea");',
    RULE_SCENE,
  ],
];

describe("misplaced scene-colour records wait for their todo (tripwire)", () => {
  const tree = scannedTree();

  it("passes on the current tree, and the tree holds the fixture's consumers", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThan(100);
    const consumers = tree
      .filter((file) => loadsFixture(file.code))
      .map((file) => file.path);
    expect(consumers.length).toBeGreaterThan(0);
    expect(consumers).toContain("tests/render/sun.test.ts");
    expect(consumers).toContain("tests/render/oolite-output.test.ts");
    const found = captureViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("fails once per probe line on each misplaced read (positive controls)", () => {
    for (const [line, rule] of POSITIVE) {
      const found = captureViolations(withFile(tree, PROBE, consumer(line)));
      expect(found, line).toEqual([`${PROBE}:2: ${rule.text}`]);
      expect(rule.text).toContain(TODO);
      expect(rule.text).toContain("source.placementAudit");
    }
  });

  it("ignores the same lines in a file that does not load the fixture", () => {
    for (const [line] of POSITIVE) {
      const found = captureViolations(
        withFile(tree, PROBE, `${line}\nexport const unused = 1;\n`),
      );
      expect(found, line).toEqual([]);
    }
  });

  it("ignores the same lines when only a comment holds them", () => {
    for (const [line] of POSITIVE) {
      const found = captureViolations(
        withFile(tree, PROBE, consumer(`// ${line}`)),
      );
      expect(found, line).toEqual([]);
    }
  });

  it("ignores bloom-off selections, dust-over-card, gammaCorrect and a scene read with a bloom-off selection", () => {
    for (const line of [
      'const off = rows.filter((r) => r.bloom === "off");',
      'const pose = "dust-over-card";',
      'const gamma = source.gammaCorrect === "on";',
      'const sea = fixture.scene.find((r) => r.point === "planet-sea" && r.bloom === "off");',
      'const Row = z.object({ bloom: z.literal("off") });\nconst rows = fixture.scene;',
    ]) {
      const found = captureViolations(withFile(tree, PROBE, consumer(line)));
      expect(found, line).toEqual([]);
    }
  });

  it("lets the shape test read every array", () => {
    const found = captureViolations(
      withFile(tree, SHAPE_TEST, consumer("const peaks = capture.flashers;")),
    );
    expect(found).toEqual([]);
  });

  it("names the todo, and the todo exists and names this guard under its Tripwire heading", () => {
    const todo = readFileSync(join(REPO_ROOT, TODO), "utf8");
    const heading = todo.indexOf("\n## Tripwire\n");
    expect(heading).toBeGreaterThan(0);
    const section = todo.slice(heading).split(/\n## /)[1] ?? "";
    expect(section).toContain(GUARD);
  });
});
