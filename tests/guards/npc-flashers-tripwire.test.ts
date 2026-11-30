// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the deferred police Viper flashers (Phase 22.3 plan 09, WORLD-26;
 * FIDELITY E-225).
 *
 * Oolite gives each police Viper, Viper Interceptor and Viper Pursuit eight
 * flashers, all `initially_on = no`, lit only while the police AI has the
 * lights on (`shipdata.plist`, `oolite-policeAI.js`). Wegolite draws none until
 * police fly (Phase 25); the todo `2026-11-29-police-viper-flashers` carries the
 * work. The flasher code today has three owners: the shared reader and batch
 * (`src/render/bodies/flashers.ts`), the buoys and the stations. This guard
 * fails, naming the todo, when
 *
 * - (a) any other `src/` module imports the flasher module (a specifier that
 *   resolves to `src/render/bodies/flashers.ts` or ends in
 *   `bodies/flashers.js`);
 * - (b) any other `src/` module imports from the buoy module one of the
 *   flasher symbols (`FLASHER_SYMBOLS`: those it exports today and those of
 *   the flasher module it could re-export), or the whole buoy module as a
 *   namespace;
 * - (c) any other `src/` module reads a flasher extras key: an `oolite` or
 *   `extras` token followed within 80 characters by a `flashers` token, which
 *   matches the reader's `.oolite` and `.flashers` on separate lines;
 * - (d) a committed `public/models/*.glb` other than the three station models
 *   and the buoy carries `oolite.flashers` in its scene extras: compiling the
 *   Viper lists into their GLBs is the build-side first step.
 *
 * Its limits: it sees imports, the extras-key pattern and the committed GLBs,
 * not a reader reimplemented under another name, so a reviewer of NPC
 * rendering code checks the todo too.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const TODO = ".planning/todos/pending/2026-11-29-police-viper-flashers.md";

const FLASHER_MODULE = "src/render/bodies/flashers.ts";
const BUOY_MODULE = "src/render/bodies/buoy.ts";
const STATION_MODULE = "src/render/bodies/station.ts";

/** The modules allowed to use the flasher code. */
const OWNERS: ReadonlySet<string> = new Set([
  FLASHER_MODULE,
  BUOY_MODULE,
  STATION_MODULE,
]);

/**
 * The flasher symbols the buoy module exports (`readFlashers` and the
 * re-exports `flasherBrightness`, `flasherColourIndex`, `FlasherLight`), and
 * the flasher module's reader symbols it could re-export.
 */
const FLASHER_SYMBOLS: ReadonlySet<string> = new Set([
  "readFlashers",
  "flasherBrightness",
  "flasherColourIndex",
  "FlasherLight",
  "readFlasherList",
  "hasFlasherList",
  "MAX_FLASHERS",
]);

const EXTRAS_KEY = /\b(?:oolite|extras)\b[\s\S]{0,80}\bflashers\b/;

/** The GLBs allowed to carry a flasher list. */
const FLASHER_GLBS: ReadonlySet<string> = new Set([
  "coriolis.glb",
  "dodecahedron.glb",
  "icosahedron.glb",
  "buoy.glb",
]);

const VIPER_GLBS = ["viper.glb", "viper-interceptor.glb", "viper-pursuit.glb"];

const IMPORT_RULE = `imports the flasher module outside its three owners: NPC flashers are deferred; read the todo first (see ${TODO})`;
const BUOY_RULE = `imports the buoy's flasher reader outside the flasher owners: NPC flashers are deferred; read the todo first (see ${TODO})`;
const EXTRAS_RULE = `reads a flasher extras key outside the flasher owners: NPC flashers are deferred; read the todo first (see ${TODO})`;
const GLB_RULE = `carries a flasher list in its scene extras: the police Viper flashers (${VIPER_GLBS.join(", ")}) are deferred; read the todo first (see ${TODO})`;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

interface ImportStatement {
  readonly path: string;
  readonly line: number;
  readonly target: string;
  readonly specifier: string;
  /** The imported names, or null for a namespace or side-effect import. */
  readonly names: readonly string[] | null;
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
      /^[ \t]*(?:import|export)\s+(?:type\s+)?(?:([^;"'`]*?)\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gm,
    )) {
      const specifier = match[2] ?? match[3] ?? "";
      const clause = match[1] ?? "";
      const braces = /\{([^}]*)\}/.exec(clause);
      const names =
        braces === null
          ? null
          : (braces[1] ?? "")
              .split(",")
              .map(
                (part) =>
                  part
                    .trim()
                    .replace(/^type\s+/, "")
                    .split(/\s+as\s+/)[0]
                    ?.trim() ?? "",
              )
              .filter((name) => name !== "");
      found.push({
        path,
        line: lineOf(text, match.index),
        target: resolveSpecifier(path, specifier),
        specifier,
        names,
      });
    }
  }
  return found;
}

/** The violations over `files`: `<path>:<line>: <rule>`. */
function npcFlasherViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const statement of importsOf(files)) {
    if (OWNERS.has(statement.path)) continue;
    const at = `${statement.path}:${String(statement.line)}`;
    if (
      statement.target === FLASHER_MODULE ||
      statement.specifier.endsWith("bodies/flashers.js")
    ) {
      found.push(`${at}: ${IMPORT_RULE}`);
    } else if (
      statement.target === BUOY_MODULE &&
      (statement.names === null ||
        statement.names.some((name) => FLASHER_SYMBOLS.has(name)))
    ) {
      found.push(`${at}: ${BUOY_RULE}`);
    }
  }
  for (const { path, source } of files) {
    if (OWNERS.has(path)) continue;
    const text = withoutComments(source);
    const match = EXTRAS_KEY.exec(text);
    if (match !== null) {
      found.push(
        `${path}:${String(lineOf(text, match.index))}: ${EXTRAS_RULE}`,
      );
    }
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

function sourceOf(tree: readonly SourceFile[], path: string): string {
  const file = tree.find((entry) => entry.path === path);
  if (file === undefined) throw new Error(`no ${path} in the tree`);
  return file.source;
}

/** The scene extras of a committed GLB: its JSON chunk's first scene. */
function sceneExtras(file: string): unknown {
  const bytes = readFileSync(join(REPO_ROOT, "public/models", file));
  const length = bytes.readUInt32LE(12);
  const type = bytes.readUInt32LE(16);
  if (bytes.readUInt32LE(0) !== 0x46546c67 || type !== 0x4e4f534a) {
    throw new Error(`${file} is not a GLB with a JSON chunk first`);
  }
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString("utf8")) as {
    scenes?: { extras?: unknown }[];
  };
  return json.scenes?.[0]?.extras;
}

/** Whether `extras` carries `oolite.flashers`. */
function carriesFlashers(extras: unknown): boolean {
  if (typeof extras !== "object" || extras === null) return false;
  const oolite: unknown = Reflect.get(extras, "oolite");
  return (
    typeof oolite === "object" &&
    oolite !== null &&
    Reflect.get(oolite, "flashers") !== undefined
  );
}

/** The violations over the GLBs `files`, their extras read by `extrasOf`. */
function glbViolations(
  files: readonly string[],
  extrasOf: (file: string) => unknown = sceneExtras,
): string[] {
  return files
    .filter((file) => !FLASHER_GLBS.has(file))
    .filter((file) => carriesFlashers(extrasOf(file)))
    .map((file) => `public/models/${file}: ${GLB_RULE}`);
}

const committedGlbs = readdirSync(join(REPO_ROOT, "public/models")).filter(
  (file) => file.endsWith(".glb"),
);

describe("NPC flashers wait for the police Viper todo (tripwire)", () => {
  const tree = srcTree();

  it("passes on the current tree, and the tree holds what the guard reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    for (const owner of OWNERS)
      expect(tree.map((file) => file.path)).toContain(owner);
    const found = npcFlasherViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("names the todo and the todo exists", () => {
    for (const rule of [IMPORT_RULE, BUOY_RULE, EXTRAS_RULE, GLB_RULE]) {
      expect(rule).toContain(TODO);
    }
    expect(() => readFileSync(join(REPO_ROOT, TODO), "utf8")).not.toThrow();
  });

  it("sees the station's allowed import of ./flashers.js (positive control)", () => {
    const station = importsOf(tree).filter(
      (statement) =>
        statement.path === STATION_MODULE &&
        statement.target === FLASHER_MODULE,
    );
    expect(station.length).toBeGreaterThanOrEqual(1);
    expect(station[0]?.specifier).toBe("./flashers.js");
  });

  it("matches the allowed reader's extras-key read in flashers.ts (positive control)", () => {
    expect(
      EXTRAS_KEY.test(withoutComments(sourceOf(tree, FLASHER_MODULE))),
    ).toBe(true);
  });

  it("names every flasher symbol the buoy module exports", () => {
    const exported = [
      ...withoutComments(sourceOf(tree, BUOY_MODULE)).matchAll(
        /\bexport\s+(?:type\s+)?(?:(?:function|const|interface|type)\s+([A-Za-z_$][\w$]*)|\{([^}]*)\})/g,
      ),
    ].flatMap((match) =>
      match[1] !== undefined
        ? [match[1]]
        : (match[2] ?? "").split(",").map((name) => name.trim()),
    );
    const flasherExports = exported.filter((name) => /flasher/i.test(name));
    expect(flasherExports.length).toBeGreaterThanOrEqual(4);
    for (const name of flasherExports)
      expect(FLASHER_SYMBOLS.has(name), name).toBe(true);
  });

  it("fails on an import of the flasher module from an NPC render module", () => {
    const found = npcFlasherViolations(
      withFile(
        tree,
        "src/render/npc/flasher-probe.ts",
        'import { createFlasherBatch } from "../bodies/flashers.js";\nexport const probe = createFlasherBatch;\n',
      ),
    );
    expect(found).toEqual([
      `src/render/npc/flasher-probe.ts:1: ${IMPORT_RULE}`,
    ]);
  });

  it.each(["readFlasherList", "flasherBrightness"])(
    "fails on an import of %s through the buoy module",
    (symbol) => {
      const npc = "src/render/bodies/npc-ships.ts";
      const found = npcFlasherViolations(
        withFile(
          tree,
          npc,
          `import { ${symbol} } from "./buoy.js";\n${sourceOf(tree, npc)}`,
        ),
      );
      expect(found).toEqual([`${npc}:1: ${BUOY_RULE}`]);
    },
  );

  it("fails on a two-line flasher extras read outside the owners", () => {
    const found = npcFlasherViolations(
      withFile(
        tree,
        "src/render/npc/extras-probe.ts",
        [
          "export function lights(userData: Record<string, unknown>): unknown {",
          '  const oolite = userData["oolite"] as Record<string, unknown>;',
          '  return oolite["flashers"];',
          "}",
          "",
        ].join("\n"),
      ),
    );
    expect(found).toEqual([`src/render/npc/extras-probe.ts:2: ${EXTRAS_RULE}`]);
  });

  it("allows the buoy module's non-flasher imports and a comment naming the key", () => {
    const found = npcFlasherViolations(
      withFile(
        tree,
        "src/render/npc/allowed-probe.ts",
        [
          'import type { BuoyRole } from "../bodies/buoy.js";',
          "// The oolite extras carry no flashers for an NPC hull yet.",
          'export const role: BuoyRole = "buoy";',
          "",
        ].join("\n"),
      ),
    );
    expect(found).toEqual([]);
  });
});

describe("the committed NPC models carry no flasher list (tripwire, build side)", () => {
  it("holds the Viper models and passes on them", () => {
    for (const viper of VIPER_GLBS) expect(committedGlbs).toContain(viper);
    const found = glbViolations(committedGlbs);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("reads a flasher list where one is compiled (positive control)", () => {
    expect(carriesFlashers(sceneExtras("coriolis.glb"))).toBe(true);
  });

  it("fails, naming the Vipers and the todo, on an NPC model with a flasher list", () => {
    // The committed Viper models, read as if the build had compiled their
    // flashers into the scene extras; the station models stay allowed.
    const compiled = (file: string): unknown =>
      file === "viper.glb"
        ? { oolite: { flashers: { viper: [] } } }
        : sceneExtras(file);
    const found = glbViolations(committedGlbs, compiled);
    expect(found).toEqual([`public/models/viper.glb: ${GLB_RULE}`]);
    for (const viper of VIPER_GLBS) expect(found[0]).toContain(viper);
    expect(found[0]).toContain(TODO);
  });
});
