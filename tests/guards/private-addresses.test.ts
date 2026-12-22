// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Guard: no home network address and no login on it in the repository, which is
 * public. A text that needs the machine says `test-machine` or `dev-host`; the
 * reference tool reads the real name from `OOREF_HOST` or its untracked
 * `.host` file.
 *
 * Read from the files, not from git: the test container has no git. So the
 * places git ignores, or that hold local output, are named here.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { readdirIfPresent } from "./source-scan.js";

const REPO_ROOT = join(import.meta.dirname, "..", "..");

/** Directories that are not published: ignored by git, or local output. */
const LOCAL_DIRECTORIES: ReadonlySet<string> = new Set([
  ".agents",
  ".claude",
  ".git",
  ".gsd",
  ".gsd-returns",
  ".review-diagnostics",
  "dist",
  "node_modules",
  "playwright-report",
  "reports",
  "scratch",
  "sessions",
  "test-results",
]);

/** Local files that are never committed. */
const LOCAL_FILES: ReadonlySet<string> = new Set([
  ".env",
  ".git",
  ".host",
  "CLAUDE.local.md",
]);

/** A private IPv4 address (RFC 1918), or the owner's login before an `@`. */
const PRIVATE = new RegExp(
  [
    String.raw`(?<![\d.])(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}(?!\.?\d)`,
    ["\\bopencode", "@"].join(""),
  ].join("|"),
);

function privateLines(text: string): number[] {
  if (!PRIVATE.test(text)) return [];
  return text
    .split("\n")
    .flatMap((line, index) => (PRIVATE.test(line) ? [index + 1] : []));
}

function publishedFiles(directory = REPO_ROOT, relative = ""): string[] {
  return readdirIfPresent(directory).flatMap((entry) => {
    const path = `${relative}${entry.name}`;
    if (entry.isDirectory()) {
      return LOCAL_DIRECTORIES.has(entry.name)
        ? []
        : publishedFiles(join(directory, entry.name), `${path}/`);
    }
    return entry.isFile() && !LOCAL_FILES.has(entry.name) ? [path] : [];
  });
}

describe("private addresses", () => {
  it("finds an address and a login, and leaves other numbers alone", () => {
    const address = (...parts: number[]): string => parts.join(".");
    expect(privateLines(`a\nhttp://${address(192, 168, 1, 7)}:5173/`)).toEqual([
      2,
    ]);
    expect(privateLines(address(10, 0, 0, 1))).toEqual([1]);
    expect(privateLines(address(172, 20, 0, 1))).toEqual([1]);
    expect(privateLines(["ssh opencode", "nas"].join("@"))).toEqual([1]);
    expect(
      privateLines("127.0.0.1 172.32.0.1 1.10.0.0.1 10.17.0 user@test-machine"),
    ).toEqual([]);
  });

  it("holds none in the published files", () => {
    const files = publishedFiles();
    expect(files).toContain("tools/oolite-reference/run-remote.sh");
    const found = files.flatMap((path) => {
      const bytes = readFileSync(join(REPO_ROOT, path));
      if (bytes.includes(0)) return [];
      return privateLines(bytes.toString("utf8")).map(
        (line) => `${path}:${String(line)}`,
      );
    });
    expect(found).toEqual([]);
  }, 60_000);
});
