// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Guard: `npm run test:oolite-src` runs every check that needs Oolite's
 * source, and refuses to run without it (security-audit todo
 * `2026-12-08-security-audit-test-gaps.md`, item 7; plan 26-18).
 *
 * The command's file list is `tests/oolite-src-manifest.json`. This guard
 * holds it equal to a walk of `tests/` and `tools/` with `node:fs` for
 * `*.test.ts` files whose text names the source variable, so a new gated test
 * cannot be left out and a non-test module never enters it. The walk lists
 * test files only, never a module that merely names the variable (the harness
 * loaders in `tools/ai-harness/` do). This file names the variable too and is
 * excluded by its own path: it needs no source and runs in the default suite.
 */

import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  GATED_TEST_ROOTS,
  MANIFEST_PATH,
  RUNNER_PATH,
  listGatedTestFiles,
  manifestDrift,
  parseManifest,
} from "../../tools/oolite-src-run.js";

const REPO_ROOT = process.cwd();
const SELF = "tests/guards/oolite-src-manifest.test.ts";
/** The contract, spelled out here rather than imported from the runner. */
const SOURCE_VARIABLE = "OOLITE_SRC";
/** sysexits.h EX_CONFIG: npm and `docker compose run` pass it through. */
const EX_CONFIG = 78;

const scratchDirs: string[] = [];

/** A throwaway tree outside the repository, holding the given files. */
function plantTree(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), "oolite-src-manifest-"));
  scratchDirs.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

afterEach(() => {
  for (const dir of scratchDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function committedManifest(): readonly string[] {
  return parseManifest(readFileSync(join(REPO_ROOT, MANIFEST_PATH), "utf8"));
}

describe("Oolite-source manifest", () => {
  it("equals the walk of tests/ and tools/ for test files naming the source variable", () => {
    const walked = listGatedTestFiles({
      root: REPO_ROOT,
      dirs: GATED_TEST_ROOTS,
      exclude: [SELF],
    });
    expect(committedManifest()).toEqual(walked);
  });

  it("holds the verbatim FIDELITY check and no harness module", () => {
    const manifest = committedManifest();
    expect(manifest).toContain("tests/contract/fidelity.test.ts");
    expect(manifest.filter((path) => !path.endsWith(".test.ts"))).toEqual([]);
  });

  it("reports a planted extra name, a planted missing name and a planted non-test module", () => {
    const root = plantTree({
      "tests/a.test.ts": `const s = process.env.${SOURCE_VARIABLE};`,
      "tests/b.test.ts": "needs no source",
      "tools/loader.ts": `export const s = process.env.${SOURCE_VARIABLE};`,
      "tools/deep/c.test.ts": `// needs ${SOURCE_VARIABLE}`,
      "other/d.test.ts": `// ${SOURCE_VARIABLE}, outside the walked roots`,
    });
    const walked = listGatedTestFiles({
      root,
      dirs: GATED_TEST_ROOTS,
      exclude: [],
    });
    expect(walked).toEqual(["tests/a.test.ts", "tools/deep/c.test.ts"]);

    expect(manifestDrift(walked, walked)).toEqual({ missing: [], extra: [] });
    expect(manifestDrift([...walked, "tests/b.test.ts"], walked)).toEqual({
      missing: [],
      extra: ["tests/b.test.ts"],
    });
    expect(manifestDrift(["tests/a.test.ts"], walked)).toEqual({
      missing: ["tools/deep/c.test.ts"],
      extra: [],
    });
    expect(manifestDrift([...walked, "tools/loader.ts"], walked)).toEqual({
      missing: [],
      extra: ["tools/loader.ts"],
    });
  });

  it("refuses a manifest that is not a sorted, non-empty list of unique paths", () => {
    expect(() =>
      parseManifest('["tests/b.test.ts", "tests/a.test.ts"]'),
    ).toThrow();
    expect(() =>
      parseManifest('["tests/a.test.ts", "tests/a.test.ts"]'),
    ).toThrow();
    expect(() => parseManifest('{"files": []}')).toThrow();
    expect(() => parseManifest("[]")).toThrow();
    expect(parseManifest('["tests/a.test.ts", "tools/b.test.ts"]')).toEqual([
      "tests/a.test.ts",
      "tools/b.test.ts",
    ]);
  });
});

describe("test:oolite-src runner", () => {
  /** Run the runner as `npm run test:oolite-src` does, with the source variable unset first. */
  function runRunner(env: Readonly<Record<string, string>>): {
    status: number | null;
    stderr: string;
  } {
    const base: NodeJS.ProcessEnv = { ...process.env };
    delete base[SOURCE_VARIABLE];
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", RUNNER_PATH],
      { cwd: REPO_ROOT, env: { ...base, ...env }, encoding: "utf8" },
    );
    return { status: result.status, stderr: result.stderr };
  }

  it("exits with EX_CONFIG and names the variable when the source is not set", () => {
    const { status, stderr } = runRunner({});
    expect(status).toBe(EX_CONFIG);
    expect(stderr).toContain(SOURCE_VARIABLE);
  });

  it("exits with EX_CONFIG when the variable names no directory", () => {
    const root = plantTree({ "a-file": "" });
    const { status, stderr } = runRunner({
      [SOURCE_VARIABLE]: join(root, "a-file"),
    });
    expect(status).toBe(EX_CONFIG);
    expect(stderr).toContain(SOURCE_VARIABLE);
  });
});
