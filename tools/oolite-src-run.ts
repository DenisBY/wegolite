// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `npm run test:oolite-src`: the one command for every check that needs
 * Oolite's source (security-audit todo `2026-12-08-security-audit-test-gaps.md`,
 * item 7; plan 26-18). Those checks skip in the default suite, which has no
 * Oolite checkout, so no gate would notice a hand edit that keeps a fixture
 * valid. This command runs them all and cannot skip: without the source it
 * refuses before any test runs.
 *
 * Usage, with the pinned tree built from the local Oolite checkout:
 *
 *   mkdir -p /tmp/oolite-7437f22
 *   git -C /home/opencode/git/oolite archive 7437f22 src Resources | tar -x -C /tmp/oolite-7437f22
 *   docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src
 *
 * Exit status: 78 (`EX_CONFIG` of sysexits.h) when `OOLITE_SRC` is unset or
 * names no directory, so a refusal cannot be confused with a Docker failure
 * or a failing test; otherwise the status of `vitest run` over the files of
 * `tests/oolite-src-manifest.json`. npm and `docker compose run` pass the
 * status through.
 *
 * The manifest lists the `*.test.ts` files under `tests/` and `tools/` whose
 * text names `OOLITE_SRC`; `tests/guards/oolite-src-manifest.test.ts` holds it
 * equal to that walk on every default test run. The walk is plain `node:fs`
 * (the test image has no `rg`).
 */

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { z } from "zod";

/** sysexits.h `EX_CONFIG`: the command was run without its configuration. */
export const EX_CONFIG = 78;
export const SOURCE_VARIABLE = "OOLITE_SRC";
export const MANIFEST_PATH = "tests/oolite-src-manifest.json";
export const RUNNER_PATH = "tools/oolite-src-run.ts";
/** The directories walked for gated test files. */
export const GATED_TEST_ROOTS: readonly string[] = ["tests", "tools"];

const TEST_SUFFIX = ".test.ts";
const SKIPPED_DIRS: ReadonlySet<string> = new Set(["node_modules"]);

/** Repository-relative path with forward slashes. */
function repoPath(root: string, path: string): string {
  return relative(root, path).split(sep).join("/");
}

function walkTestFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) out.push(...walkTestFiles(path));
    } else if (entry.isFile() && entry.name.endsWith(TEST_SUFFIX)) {
      out.push(path);
    }
  }
  return out;
}

/**
 * The sorted repository paths of the `*.test.ts` files under `dirs` whose
 * text names the source variable, minus `exclude`.
 */
export function listGatedTestFiles(args: {
  readonly root: string;
  readonly dirs: readonly string[];
  readonly exclude: readonly string[];
}): readonly string[] {
  const excluded = new Set(args.exclude);
  return args.dirs
    .flatMap((dir) => walkTestFiles(join(args.root, dir)))
    .filter((path) => readFileSync(path, "utf8").includes(SOURCE_VARIABLE))
    .map((path) => repoPath(args.root, path))
    .filter((path) => !excluded.has(path))
    .sort();
}

/** Names the manifest lacks (`missing`) and names it has beyond the walk (`extra`). */
export function manifestDrift(
  manifest: readonly string[],
  walked: readonly string[],
): { readonly missing: readonly string[]; readonly extra: readonly string[] } {
  const inManifest = new Set(manifest);
  const inWalk = new Set(walked);
  return {
    missing: walked.filter((path) => !inManifest.has(path)),
    extra: manifest.filter((path) => !inWalk.has(path)),
  };
}

const ManifestSchema = z
  .array(z.string().min(1))
  .min(1)
  .refine(
    (paths) => paths.every((path, i) => i === 0 || (paths[i - 1] ?? "") < path),
    { message: "the manifest must be sorted and hold each path once" },
  );

/** Parse the manifest text: a non-empty, sorted JSON array of unique paths. */
export function parseManifest(text: string): readonly string[] {
  return ManifestSchema.parse(JSON.parse(text));
}

/** Why the source variable cannot be used, or `undefined` when it names a directory. */
function sourceProblem(value: string | undefined): string | undefined {
  if (value === undefined || value === "") {
    return `${SOURCE_VARIABLE} is not set`;
  }
  const isDirectory =
    statSync(value, { throwIfNoEntry: false })?.isDirectory() ?? false;
  return isDirectory
    ? undefined
    : `${SOURCE_VARIABLE}=${value} names no directory`;
}

function main(): number {
  const problem = sourceProblem(process.env[SOURCE_VARIABLE]);
  if (problem !== undefined) {
    process.stderr.write(
      `test:oolite-src: ${problem}. Set ${SOURCE_VARIABLE} to the pinned Oolite tree ` +
        `(git archive 7437f22 src Resources); see ${RUNNER_PATH}.\n`,
    );
    return EX_CONFIG;
  }
  const files = parseManifest(readFileSync(MANIFEST_PATH, "utf8"));
  const result = spawnSync(
    process.execPath,
    ["node_modules/vitest/vitest.mjs", "run", ...files],
    { stdio: "inherit" },
  );
  return result.status ?? 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exit(main());
}
