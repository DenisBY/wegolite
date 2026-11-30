// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the sun's close-range geometry waits for sun proximity gameplay
 * (debug session sun-corona-dimmer-than-oolite, decision D1 option B; owner,
 * 2026-11-30).
 *
 * Wegolite draws the corona as a flat plane through the sun's centre and the
 * disc as a sphere, where Oolite pulls each ring toward the eye by `r^2 / d`,
 * draws the disc as a flat fan and tints the screen inside the corona. Seen
 * from a few sun radii the sun then looks smaller and its corona narrower and
 * dimmer (at 2 radii only Lave's outer third shows, at 25 levels at most). That
 * is the range where Oolite's sun heats the cabin (below 3.54 radii) and feeds
 * the fuel scoop (below 1.155 radii); Wegolite has no reason to fly there while
 * `EXTERNAL_TEMPERATURE` is 0 (D-05). So the first sun-heat change must bring
 * the geometry along. While the external temperature stays as declared, this
 * guard fails, naming the todo, on any of
 *
 * - (a) `src/sim/combat/constants.ts` no longer declaring exactly
 *   `export const EXTERNAL_TEMPERATURE = 0;`: the sun's heat reached the cabin
 *   model;
 * - (b) a non-comment `EXTERNAL_TEMPERATURE` token in a `src` file other than
 *   that module and `src/sim/combat/shields.ts` (today's only reader,
 *   `coolCabin`): a new consumer of the external temperature;
 * - (c) a non-comment sun-heat token (`SUN_TEMPERATURE`,
 *   `SHIP_INSULATION_FACTOR`, `externalTemperature`, `external_temp`,
 *   `sunTemperature`) in any `.ts` file under `src`: Oolite's sun branch of the
 *   cabin temperature (`PlayerEntity.m:2627-2672`) being ported.
 *
 * It keys on sun heat, not on scooping: cargo scooping (Phase 24) does not take
 * the player close to the sun. It keys on tokens, so it is green on the current
 * tree and each trigger has a synthetic input that fails. It is a tripwire, not
 * a proof: a consumer spelled without the tokens is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const TODO =
  ".planning/todos/pending/2026-11-30-sun-close-range-corona-geometry.md";

const CONSTANTS_MODULE = "src/sim/combat/constants.ts";
const SHIELDS_MODULE = "src/sim/combat/shields.ts";

const DECLARATION = "export const EXTERNAL_TEMPERATURE = 0;";

const DECLARATION_RULE = `${CONSTANTS_MODULE} no longer declares exactly \`${DECLARATION}\`: sun heat is coming, so port Oolite's close-range sun geometry first (see ${TODO})`;
const READER_RULE = `EXTERNAL_TEMPERATURE has a new reader: sun proximity is being modelled, so port Oolite's close-range sun geometry first (see ${TODO})`;
const HEAT_RULE = `a sun-heat token is in use: port Oolite's close-range sun geometry first (see ${TODO})`;

const HEAT_TOKEN =
  /\b(?:SUN_TEMPERATURE|SHIP_INSULATION_FACTOR|externalTemperature|external_temp|sunTemperature)\b/;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** The violations over `files`: `<path>:<line>: <rule>`, or `<path>: <rule>`. */
function sunProximityViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    const lines = withoutComments(source).split("\n");
    lines.forEach((line, index) => {
      const at = `${path}:${String(index + 1)}`;
      if (
        path !== CONSTANTS_MODULE &&
        path !== SHIELDS_MODULE &&
        /\bEXTERNAL_TEMPERATURE\b/.test(line)
      ) {
        found.push(`${at}: ${READER_RULE}`);
      }
      if (HEAT_TOKEN.test(line)) {
        found.push(`${at}: ${HEAT_RULE}`);
      }
    });
  }
  const constants = files.find((file) => file.path === CONSTANTS_MODULE);
  if (
    constants === undefined ||
    withoutComments(constants.source)
      .split("\n")
      .filter((line) => line.trim() === DECLARATION).length !== 1
  ) {
    found.push(`${CONSTANTS_MODULE}: ${DECLARATION_RULE}`);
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

describe("the sun's close-range geometry waits for sun heat (tripwire)", () => {
  const tree = srcTree();

  it("passes on the current tree, and the tree holds what the guard reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    expect(withoutComments(sourceOf(tree, CONSTANTS_MODULE))).toContain(
      DECLARATION,
    );
    // The one reader today: `coolCabin` cools toward the external temperature.
    expect(withoutComments(sourceOf(tree, SHIELDS_MODULE))).toMatch(
      /\bEXTERNAL_TEMPERATURE\b/,
    );
    const found = sunProximityViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("names the todo and the todo exists", () => {
    expect(DECLARATION_RULE).toContain(TODO);
    expect(READER_RULE).toContain(TODO);
    expect(HEAT_RULE).toContain(TODO);
    expect(() => readFileSync(join(REPO_ROOT, TODO), "utf8")).not.toThrow();
  });

  it("fails when the external temperature is no longer exactly the constant 0", () => {
    const constants = sourceOf(tree, CONSTANTS_MODULE);
    for (const changed of [
      "export const EXTERNAL_TEMPERATURE = 20;",
      "export let EXTERNAL_TEMPERATURE = 0;",
      "export const EXTERNAL_TEMPERATURE = (distance: number): number => 1250 / distance ** 2;",
    ]) {
      const found = sunProximityViolations(
        withFile(
          tree,
          CONSTANTS_MODULE,
          constants.replace(DECLARATION, changed),
        ),
      );
      expect(found, changed).toEqual([
        `${CONSTANTS_MODULE}: ${DECLARATION_RULE}`,
      ]);
      expect(found[0]).toContain(TODO);
    }
  });

  it("fails when the declaration appears twice or the module is gone", () => {
    const constants = sourceOf(tree, CONSTANTS_MODULE);
    expect(
      sunProximityViolations(
        withFile(tree, CONSTANTS_MODULE, `${constants}\n${DECLARATION}\n`),
      ),
    ).toEqual([`${CONSTANTS_MODULE}: ${DECLARATION_RULE}`]);
    expect(
      sunProximityViolations(
        tree.filter((file) => file.path !== CONSTANTS_MODULE),
      ),
    ).toEqual([`${CONSTANTS_MODULE}: ${DECLARATION_RULE}`]);
  });

  it("fails on a new reader of EXTERNAL_TEMPERATURE outside the cabin model", () => {
    const found = sunProximityViolations(
      withFile(
        tree,
        "src/sim/world/sun-heat.ts",
        'import { EXTERNAL_TEMPERATURE } from "../combat/constants.js";\n',
      ),
    );
    expect(found).toEqual([`src/sim/world/sun-heat.ts:1: ${READER_RULE}`]);
    expect(found[0]).toContain(TODO);
  });

  it("fails on a sun-heat token anywhere under src, the cabin model included", () => {
    for (const token of [
      "SUN_TEMPERATURE",
      "SHIP_INSULATION_FACTOR",
      "externalTemperature",
      "external_temp",
      "sunTemperature",
    ]) {
      const shields = sourceOf(tree, SHIELDS_MODULE);
      const found = sunProximityViolations(
        withFile(
          tree,
          SHIELDS_MODULE,
          `${shields}\nexport const heatOf = (alt1: number): number => ${token} * alt1;\n`,
        ),
      );
      expect(found, token).toHaveLength(1);
      expect(found[0], token).toMatch(new RegExp(`^${SHIELDS_MODULE}:\\d+: `));
      expect(found[0], token).toContain(HEAT_RULE);
    }
  });

  it("allows a doc comment naming the tokens anywhere", () => {
    const found = sunProximityViolations(
      withFile(
        tree,
        "src/sim/world/sun-notes.ts",
        [
          "// EXTERNAL_TEMPERATURE and SUN_TEMPERATURE are discussed in the todo.",
          "/** Oolite's external_temp and SHIP_INSULATION_FACTOR are not ported. */",
          "export const NOTHING = 0;",
          "",
        ].join("\n"),
      ),
    );
    expect(found).toEqual([]);
  });
});
