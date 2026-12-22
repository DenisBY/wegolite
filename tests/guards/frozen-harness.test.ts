// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Guard: the frozen acceptance harness and the frozen thresholds do not change
 * without the owner (security-audit todo `2026-12-08-security-audit-test-gaps.md`,
 * item 5; plan 26-01, D-02).
 *
 * Every pinned text has a SHA-256 in `FROZEN_PINS` (the harness of the Phase 14
 * acceptance run and the thresholds of both existing runs), in
 * `PHASE_26_PINS` (the thresholds files of Phase 26 and the Oolite samples of
 * its comparison) or in `PHASE_33_PINS` (the thresholds of the abandonment
 * comparison of Phase 33). The guard recomputes
 * each hash from the file on disk, over the UTF-8 text with nothing
 * normalised: a whitespace change is a change.
 *
 * `FROZEN_HARNESS_FILES` (`tests/acceptance/thresholds.ts`) lists the harness.
 * One of its files, `src/sim/ai/test-spawn.ts`, also holds the other `?test=1`
 * hooks, which may still change; its pin covers only the text of the frozen
 * function `spawnTestFlyers`, from its `export function` line to its closing
 * brace at column 0. An npm script is pinned by its entry's line of
 * `package.json` (from its indentation to the end of the line), because the
 * file changes for other reasons.
 *
 * A pinned text changes only in a commit whose message carries the trailer
 * line `Detector-change-approved-by-owner: <date> <reason>`
 * (`DETECTOR_CHANGE_TRAILER`), and that same commit updates the pin here. The
 * Phase 26 thresholds files are frozen from the commit that creates them: a
 * later change is a tightening or a correction agreed by the model consensus
 * and carried with the pin update, never a loosening after a run (D-02).
 *
 * The traffic harness (`TRAFFIC_HARNESS_FILES`, inside `PHASE_26_PINS`). The
 * list lives here, not in a pinned file, so that a pinned file never changes
 * when the list grows. Plan 26-15 adds its runner, its spec and its Vitest
 * config with file pins, and its npm script by the text of its `package.json`
 * entry, to `TRAFFIC_HARNESS_FILES` in this guard only, in the commit that
 * creates them and before the first run; the spec holds all 20 seeds and the
 * run floors at that commit, and its planted-fault cases live in a separate
 * unit test file, never in the pinned spec. The first run of the traffic
 * harness is the first remote run of `npm run test:acceptance:traffic`, with or
 * without a `-t` filter (a one-seed tracer run counts). From that first run
 * on, a pin of the traffic harness changes only with the owner's trailer, like
 * the frozen harness.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DETECTOR_CHANGE_TRAILER,
  FROZEN_HARNESS_FILES,
} from "../acceptance/thresholds.js";

const REPO_ROOT = process.cwd();

/**
 * What a pin covers: a whole file, one exported function of a file, or one
 * npm script's entry of `package.json`.
 */
type PinTarget =
  | { readonly kind: "file"; readonly path: string }
  | { readonly kind: "function"; readonly path: string; readonly name: string }
  | { readonly kind: "script"; readonly path: string; readonly name: string };

/** One pinned text and its SHA-256 (lower-case hex). */
interface Pin {
  readonly target: PinTarget;
  readonly sha256: string;
}

/**
 * The frozen harness of the Phase 14 acceptance run (`FROZEN_HARNESS_FILES`)
 * and the frozen thresholds of both existing runs (`thresholds.ts`,
 * `thresholds-collisions.ts`). Pinned 2026-12-11 at commit 62af8637 (plan
 * 26-01, Task 1).
 */
const FROZEN_PINS: readonly Pin[] = Object.freeze([
  {
    target: { kind: "file", path: "tests/acceptance/detectors.ts" },
    sha256: "d9c798c0bd99604b35e29086ed230450e8c36261ec271ce8083103a2d63d7707",
  },
  {
    target: { kind: "file", path: "tests/acceptance/detectors.test.ts" },
    sha256: "1ef16d4920f8dba9b7e978a327d2acf8be5f81c79ae25f798cbef55d4cdd5173",
  },
  {
    target: { kind: "file", path: "tests/acceptance/npc-flight.acceptance.ts" },
    sha256: "99404b5da5156a00f5d9fc3ddf19975113c0dd486b3ce5a1455bfa00cd9f4cae",
  },
  {
    target: { kind: "file", path: "src/sim/ai/pilots/flight-script.ts" },
    sha256: "7db80b13ad90e26ff87f844d297d79f786d00e9a486b89607aee151ba989bf98",
  },
  {
    target: {
      kind: "function",
      path: "src/sim/ai/test-spawn.ts",
      name: "spawnTestFlyers",
    },
    sha256: "0f2e2bac60ed1dc5a263ff3bba055a300658e60c6ef7e646d39baae351e4e1de",
  },
  {
    target: { kind: "file", path: "tests/acceptance/thresholds.ts" },
    sha256: "0ec54c0a4cf0980a83ef8ea842927db2bf9d813a08651ab801303e8ab0e52acb",
  },
  {
    target: { kind: "file", path: "tests/acceptance/thresholds-collisions.ts" },
    sha256: "87f8fe13165cb0c5dab75a2550da7a9ac32f5a765e3667b3c89cd668287eddcf",
  },
]);

/**
 * The traffic acceptance harness (see the module comment for the update
 * rule). Each file is pinned at the commit that creates it:
 * `thresholds-traffic.ts` by plan 26-01, Task 2; the runner, the spec, the
 * Vitest config and the npm script by plan 26-15, Task 1, before their first
 * run; the three functions of `tests/helpers/ai-world.ts` the runner builds its
 * world with, after the phase's code review (WR-01). The helper's private
 * functions are not pinned: the guard extracts exported functions only.
 */
const TRAFFIC_HARNESS_FILES: readonly Pin[] = Object.freeze([
  {
    target: { kind: "file", path: "tests/acceptance/thresholds-traffic.ts" },
    sha256: "f5939e6834d41fe2055a3b004861fbea165c892fe77cabe84475f377a65aeb50",
  },
  {
    target: { kind: "file", path: "tests/acceptance/traffic-run.ts" },
    sha256: "0eb304d6f0a828545eb903a00391299009b9f6ee6cc30cd28463cf9f638f299b",
  },
  {
    target: { kind: "file", path: "tests/acceptance/traffic.traffic.ts" },
    sha256: "90ea7711b04a9731811555e1c16820cf63ef2118ce82c00362ecc500935757af",
  },
  {
    target: { kind: "file", path: "vitest.acceptance-traffic.config.ts" },
    sha256: "9a6c85141017e63cab20b15d671aa05fb4813ed93730fde6e3c743ea3b8a9796",
  },
  {
    target: {
      kind: "script",
      path: "package.json",
      name: "test:acceptance:traffic",
    },
    sha256: "985490e5cd7304c40d14a36b608c74e6af18875c24372213e2767cd66b3c7ebe",
  },
  {
    target: {
      kind: "function",
      path: "tests/helpers/ai-world.ts",
      name: "aiWorldTwin",
    },
    sha256: "7347b63797ea43db6fdbedc12d9ececa0e64c1c3c27c6587f589823abd7e3aff",
  },
  {
    target: {
      kind: "function",
      path: "tests/helpers/ai-world.ts",
      name: "placePlayerNear",
    },
    sha256: "d10d55301b17bed4e44266f08bc732fdf98e44cb1c7dd2fc9a332c38d0b9f361",
  },
  {
    target: {
      kind: "function",
      path: "tests/helpers/ai-world.ts",
      name: "treeOf",
    },
    sha256: "28ec11e430e807a0e5553519ed9d76bb89b9e089b449061b5d4cfac8d1249b0f",
  },
]);

/**
 * The Phase 26 thresholds files (D-02): the traffic harness, the Oolite
 * comparison's thresholds and the soak's outcome rules, each pinned at the
 * commit that creates it (the two measure files by plan 26-01, Task 3).
 */
const PHASE_26_PINS: readonly Pin[] = Object.freeze([
  ...TRAFFIC_HARNESS_FILES,
  {
    target: {
      kind: "file",
      path: "tests/measure/oolite-comparison-thresholds.ts",
    },
    sha256: "62a4b6c5d0225d03caea5e3e14753d0a6634283d0d2676ff03b8695be58b8124",
  },
  {
    target: { kind: "file", path: "tests/measure/repop-soak-rules.ts" },
    sha256: "04551fa34190d84c16c693b988f8028b8611b0dc2983e321cd5cb90e7fd37c89",
  },
  // The Oolite side of the comparison (T-26-25, Phase 26 security audit),
  // pinned at its only commit, efa38e62, which predates the first comparison run.
  {
    target: { kind: "file", path: "tests/measure/oolite-repop-samples.ts" },
    sha256: "200faa9235843791b759897c6b1ac4cbf8368077d29505b29f6d7c6c193f00fe",
  },
]);

/**
 * The abandonment and capsule comparison (Phase 33, D-07). The thresholds file
 * is pinned at the commit that creates it, before any probe output, and changes
 * only with the owner's trailer. The fixture that plan 33-05 adds to this table
 * changes only as a correction under that file's instrument rule, agreed by the
 * model consensus and carried with the pin update, never because of a result.
 */
const PHASE_33_PINS: readonly Pin[] = Object.freeze([
  {
    target: { kind: "file", path: "tests/measure/abandonment-thresholds.ts" },
    sha256: "779a92500e964f065cfb1df0409ee5ca5a415ec65694af552c48b34990f4596e",
  },
  {
    target: {
      kind: "file",
      path: "tests/fixtures/oolite-reference/abandonment.json",
    },
    sha256: "9f2735e015cfff8bb1924f5eb192a49b130ab62fb915846a7a8ab49afa3abf46",
  },
]);

/** Every pin, labelled for the test names. */
const ALL_PINS: readonly (readonly [string, Pin])[] = [
  ...FROZEN_PINS,
  ...PHASE_26_PINS,
  ...PHASE_33_PINS,
].map((pin) => [targetLabel(pin.target), pin] as const);

describe("frozen harness pins (security item 5, D-02)", () => {
  it("should pin every file of FROZEN_HARNESS_FILES", () => {
    // Act
    const pinned = FROZEN_PINS.map((pin) => pin.target.path);

    // Assert
    expect(pinned).toEqual(expect.arrayContaining([...FROZEN_HARNESS_FILES]));
  });

  it("should pin each text once", () => {
    // Act
    const labels = ALL_PINS.map(([label]) => label);

    // Assert
    expect(new Set(labels).size).toBe(labels.length);
  });

  it.each(ALL_PINS)("should find %s unchanged", (label, pin) => {
    // Act
    const actual = sha256(pinnedText(pin.target, readRepoFile));

    // Assert
    expect(
      actual,
      `${label} changed: a pinned text changes only in a commit whose message ` +
        `carries the trailer line "${DETECTOR_CHANGE_TRAILER}: <date> <reason>", ` +
        `and that commit updates its pin in tests/guards/frozen-harness.test.ts`,
    ).toBe(pin.sha256);
  });

  it.each(ALL_PINS)(
    "should see a one-character change of %s",
    (_label, pin) => {
      // Arrange
      const text = pinnedText(pin.target, readRepoFile);

      // Act
      const planted = sha256(changeOneCharacter(text));

      // Assert
      expect(planted).not.toBe(pin.sha256);
    },
  );

  it("should extract a function from its export line to its closing brace at column 0", () => {
    // Arrange
    const body = [
      "export function spawnTestFlyers(a: number): number {",
      "  if (a > 0) {",
      "    return a;",
      "  }",
      "  return 0;",
      "}",
    ].join("\n");
    const source = `const before = 1;\n${body}\nexport function after(): void {}\n`;

    // Act
    const text = pinnedText(sampleFunction(), () => source);

    // Assert
    expect(text).toBe(body);
  });

  it("should refuse to hash when the function cannot be found", () => {
    // Arrange
    const source = "export function spawnTestShooter(): void {\n}\n";

    // Act
    const extract = (): string => pinnedText(sampleFunction(), () => source);

    // Assert
    expect(extract).toThrow(/spawnTestFlyers/);
  });

  it("should refuse to hash a function with no closing brace at column 0", () => {
    // Arrange
    const source =
      "export function spawnTestFlyers(): void {\n  return;\n  }\n";

    // Act
    const extract = (): string => pinnedText(sampleFunction(), () => source);

    // Assert
    expect(extract).toThrow(/spawnTestFlyers/);
  });

  it("should extract an npm script's line of package.json", () => {
    // Arrange
    const entry =
      '    "test:acceptance:traffic": "vitest run --config vitest.acceptance-traffic.config.ts",';
    const source = [
      "{",
      '  "scripts": {',
      '    "test:acceptance": "vitest run --config vitest.acceptance.config.ts",',
      entry,
      '    "test:e2e": "playwright test"',
      "  }",
      "}",
    ].join("\n");

    // Act
    const text = pinnedText(sampleScript(), () => source);

    // Assert
    expect(text).toBe(entry);
  });

  it("should refuse to hash when the script cannot be found", () => {
    // Arrange
    const source =
      '{\n  "scripts": {\n    "test:acceptance:trafficx": "vitest run"\n  }\n}\n';

    // Act
    const extract = (): string => pinnedText(sampleScript(), () => source);

    // Assert
    expect(extract).toThrow(/test:acceptance:traffic/);
  });

  it("should refuse to hash a script listed twice", () => {
    // Arrange
    const line = '    "test:acceptance:traffic": "vitest run",';
    const source = `{\n  "scripts": {\n${line}\n${line}\n  }\n}\n`;

    // Act
    const extract = (): string => pinnedText(sampleScript(), () => source);

    // Assert
    expect(extract).toThrow(/test:acceptance:traffic/);
  });
});

// Helpers

/** A file of the repository as UTF-8 text. */
function readRepoFile(path: string): string {
  return readFileSync(join(REPO_ROOT, path), "utf8");
}

/** The SHA-256 of a text's UTF-8 bytes, lower-case hex. */
function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** A readable name of a pin's target. */
function targetLabel(target: PinTarget): string {
  return target.kind === "file" ? target.path : `${target.path}#${target.name}`;
}

/** The function target of the extraction samples. */
function sampleFunction(): PinTarget {
  return { kind: "function", path: "sample.ts", name: "spawnTestFlyers" };
}

/** The script target of the extraction samples. */
function sampleScript(): PinTarget {
  return {
    kind: "script",
    path: "package.json",
    name: "test:acceptance:traffic",
  };
}

/**
 * The text a pin covers: the whole file; the exported function from the
 * start of its `export function NAME(` line to its first closing brace at
 * column 0, that brace included; or the one line of the npm script `NAME`,
 * from its indentation to its end. Throws when the function or its closing
 * brace cannot be found, or the script is not listed exactly once, so the
 * guard never hashes an empty extraction.
 */
function pinnedText(target: PinTarget, read: (path: string) => string): string {
  const source = read(target.path);
  if (target.kind === "file") {
    return source;
  }
  if (target.kind === "script") {
    return scriptLine(target.path, target.name, source);
  }
  const header = new RegExp(`^export function ${target.name}\\(`, "m").exec(
    source,
  );
  if (header === null) {
    throw new Error(
      `${target.path}: cannot find the line "export function ${target.name}("`,
    );
  }
  const close = source.indexOf("\n}", header.index);
  if (close < 0) {
    throw new Error(
      `${target.path}: cannot find the closing brace at column 0 of ${target.name}`,
    );
  }
  return source.slice(header.index, close + 2);
}

/** The line of `package.json` text that lists the npm script `name`, exactly once. */
function scriptLine(path: string, name: string, source: string): string {
  const key = `"${name}":`;
  const lines = source
    .split("\n")
    .filter((line) => line.trimStart().startsWith(key));
  const [line] = lines;
  if (line === undefined || lines.length !== 1) {
    throw new Error(
      `${path}: the script "${name}" is listed ${String(lines.length)} times, not once`,
    );
  }
  return line;
}

/** The text with its middle character replaced by a different one. */
function changeOneCharacter(text: string): string {
  const at = Math.floor(text.length / 2);
  const replacement = text[at] === "x" ? "y" : "x";
  return `${text.slice(0, at)}${replacement}${text.slice(at + 1)}`;
}
