// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Behaviour of the shared source scanner: comment stripping that regex and
 * template literals cannot desynchronise (todo 2026-11-19-guard-scanner-hardening,
 * WR-03), probe skipping, vanished directories and the non-vacuity of a
 * missing scan root (todo 2026-11-20-dist-check-purity-probe-race).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  bracedProperty,
  callSites,
  lineOf,
  listFilesUnder,
  listSrcFiles,
  matchLines,
  readdirIfPresent,
  withoutComments,
} from "./source-scan.js";

/** The 1-based line of the first occurrence of `marker` in `text`. */
function lineOfMarker(text: string, marker: string): number {
  const offset = text.indexOf(marker);
  expect(offset).toBeGreaterThanOrEqual(0);
  return lineOf(text, offset);
}

describe("withoutComments", () => {
  it("should remove line and block comments and keep the code around them", () => {
    // Arrange
    const source = [
      "keepBefore(); // lineCommentToken",
      "/* blockCommentToken */ keepAfter();",
      "/**",
      " * docCommentToken",
      " */",
      "keepLast();",
    ].join("\n");

    // Act
    const stripped = withoutComments(source);

    // Assert
    expect(stripped).not.toContain("lineCommentToken");
    expect(stripped).not.toContain("blockCommentToken");
    expect(stripped).not.toContain("docCommentToken");
    expect(stripped).toContain("keepBefore();");
    expect(stripped).toContain("keepAfter();");
    expect(stripped).toContain("keepLast();");
  });

  it.each([
    ["a single quote", "/'/"],
    ["a double quote", '/"/'],
    ["a backtick", "/`/"],
  ])(
    "should still see a token after a regex literal holding %s",
    (_name, regex) => {
      // Arrange: a quote in the regex must not open a string that a later
      // quote closes, which would turn the URL's `//` into a comment.
      const source = [
        `const quote = ${regex};`,
        "const url = 'http://example' + \"http://example\" + `http://example`; forbiddenToken();",
        "// commentedToken",
      ].join("\n");

      // Act
      const stripped = withoutComments(source);

      // Assert
      expect(stripped).toContain("forbiddenToken();");
      expect(stripped).not.toContain("commentedToken");
    },
  );

  it("should keep the code after a regex literal whose class holds a comment opener", () => {
    // Arrange
    const source = "const re = /[/*]/; forbiddenToken(); // commentedToken";

    // Act
    const stripped = withoutComments(source);

    // Assert
    expect(stripped).toContain("forbiddenToken();");
    expect(stripped).not.toContain("commentedToken");
  });

  it("should keep comment-like text inside a template literal and strip comments inside its substitutions", () => {
    // Arrange
    const source = [
      "const t = `text // notAComment /* alsoText */ ${value /* substitutionComment */} more`;",
      "const nested = `a ${`b ${c /* innerComment */} // innerText`} d`; keepAfter();",
    ].join("\n");

    // Act
    const stripped = withoutComments(source);

    // Assert
    expect(stripped).toContain("// notAComment /* alsoText */");
    expect(stripped).toContain("// innerText");
    expect(stripped).not.toContain("substitutionComment");
    expect(stripped).not.toContain("innerComment");
    expect(stripped).toContain("${value");
    expect(stripped).toContain("keepAfter();");
  });

  it("should treat a slash after an operand as division, not as a regex", () => {
    // Arrange
    const source = [
      "const r = a / b / c; // divisionComment",
      "const s = (a) / 2 / f(x)[0]; /* parenComment */ keepAfter();",
    ].join("\n");

    // Act
    const stripped = withoutComments(source);

    // Assert
    expect(stripped).toContain("a / b / c;");
    expect(stripped).toContain("(a) / 2 / f(x)[0];");
    expect(stripped).toContain("keepAfter();");
    expect(stripped).not.toContain("divisionComment");
    expect(stripped).not.toContain("parenComment");
  });

  it("should keep every line where it was, so line numbers stay exact", () => {
    // Arrange
    const source = [
      "/* a block",
      "   over three",
      "   lines */ markerOne();",
      "const q = /'/; // trailing",
      "const t = `line ${x /* in",
      "substitution */} tail`;",
      "markerTwo();",
    ].join("\n");

    // Act
    const stripped = withoutComments(source);

    // Assert
    expect(stripped.split("\n")).toHaveLength(source.split("\n").length);
    expect(lineOfMarker(stripped, "markerOne")).toBe(
      lineOfMarker(source, "markerOne"),
    );
    expect(lineOfMarker(stripped, "markerTwo")).toBe(
      lineOfMarker(source, "markerTwo"),
    );
  });
});

let root = "";

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "wegolite-source-scan-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/** Write empty files at the given paths below `base`, creating directories. */
function touch(base: string, paths: readonly string[]): void {
  for (const path of paths) {
    const full = join(base, path);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, "");
  }
}

/** The error a callback throws, or undefined when it does not throw. */
function thrown(action: () => unknown): { code?: string } | undefined {
  try {
    action();
  } catch (error) {
    return error as { code?: string };
  }
  return undefined;
}

describe("listFilesUnder", () => {
  it("should list every regular file recursively as sorted posix paths", () => {
    // Arrange
    const base = join(root, "list");
    touch(base, [
      "scan/b.ts",
      "scan/a.json",
      "scan/Z.ts",
      "scan/sub/c.png",
      "scan/sub/deeper/d.ts",
    ]);

    // Act
    const files = listFilesUnder("scan", base);

    // Assert
    expect(files).toEqual([
      "scan/Z.ts",
      "scan/a.json",
      "scan/b.ts",
      "scan/sub/c.png",
      "scan/sub/deeper/d.ts",
    ]);
  });

  it("should skip probe files and probe directories at any depth and nothing else", () => {
    // Arrange
    const base = join(root, "probes");
    touch(base, [
      "scan/__purity_probe.ts",
      "scan/sub/__purity_ban_x.ts",
      "scan/__purity_dir/real.ts",
      "scan/sub/__purity_deep/inner/x.ts",
      "scan/not__purity_x.ts",
      "scan/_purity_x.ts",
      "scan/keep.ts",
    ]);

    // Act
    const files = listFilesUnder("scan", base);

    // Assert
    expect(files).toEqual([
      "scan/_purity_x.ts",
      "scan/keep.ts",
      "scan/not__purity_x.ts",
    ]);
  });

  it("should throw ENOENT for a scan root that does not exist", () => {
    // Arrange
    const base = join(root, "missing-root");
    mkdirSync(base, { recursive: true });

    // Act
    const error = thrown(() => listFilesUnder("srcc", base));

    // Assert
    expect(error?.code).toBe("ENOENT");
  });
});

describe("readdirIfPresent", () => {
  it("should return the entries of an existing directory", () => {
    // Arrange
    const dir = join(root, "present");
    touch(dir, ["one.ts", "two.ts"]);

    // Act
    const names = readdirIfPresent(dir)
      .map((entry) => entry.name)
      .sort();

    // Assert
    expect(names).toEqual(["one.ts", "two.ts"]);
  });

  it("should return an empty array for a directory that was removed", () => {
    // Arrange
    const dir = join(root, "vanished");
    mkdirSync(dir, { recursive: true });
    rmSync(dir, { recursive: true });

    // Act
    const entries = readdirIfPresent(dir);

    // Assert
    expect(entries).toEqual([]);
  });

  it("should throw ENOTDIR for a path that is a regular file", () => {
    // Arrange
    const dir = join(root, "a-file");
    touch(dir, ["plain.ts"]);

    // Act
    const error = thrown(() => readdirIfPresent(join(dir, "plain.ts")));

    // Assert
    expect(error?.code).toBe("ENOTDIR");
  });
});

describe("matchLines", () => {
  it("should give each line on which a match starts once, also when the match crosses lines", () => {
    expect(matchLines("a: 1, a: 2\nb\na:\n  3", /\ba:\s*\d/g)).toEqual([1, 3]);
    expect(matchLines("b", /\ba\b/g)).toEqual([]);
  });
});

describe("bracedProperty", () => {
  it.each([
    ["a shorthand", "f({ ...init, load });", 1],
    ["a destructured name on its own line", "const {\n  load,\n} = x;", 2],
    ["a destructured name with a default", "const { load = [] } = x;", 1],
    ["a quoted key", "const x = {\n  'load': 1,\n};", 2],
    ["a computed quoted key", 'const x = { ["load"]: 1 };', 1],
  ])("should find %s", (_name, code, line) => {
    expect(matchLines(code, new RegExp(bracedProperty("load"), "g"))).toEqual([
      line,
    ]);
  });

  it.each([
    ["a longer name", "f({ payload, loads });"],
    ["a list of one name", "return [load];"],
    ["a sentence", 'const text = "cannot load the file";'],
  ])("should not find %s", (_name, code) => {
    expect(matchLines(code, new RegExp(bracedProperty("load"), "g"))).toEqual(
      [],
    );
  });
});

describe("callSites", () => {
  it("should read the arguments to the balancing parenthesis, over lines and past strings", () => {
    const code = [
      'x = fork(a(b(c)), ")", "it\\"s)",',
      "  `(`);",
      "y = myfork(1) + fork (2);",
    ].join("\n");

    const calls = callSites(code, "fork");

    expect(calls.map((call) => call.args)).toEqual([
      'a(b(c)), ")", "it\\"s)",\n  `(`',
      "2",
    ]);
    expect(calls.map((call) => lineOf(code, call.offset))).toEqual([1, 3]);
    expect(code.slice(calls[1]?.argsOffset)).toBe("2);");
  });
});

describe("listSrcFiles", () => {
  it("should list the committed src tree as sorted repo-relative .ts paths", () => {
    // Act
    const files = listSrcFiles();

    // Assert
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain("src/sim/ai/time.ts");
    expect(files).toContain("src/ui/game-over.ts");
    expect(files.every((path) => path.startsWith("src/"))).toBe(true);
    expect(files.every((path) => path.endsWith(".ts"))).toBe(true);
    expect(
      files.some((path) =>
        path.split("/").some((segment) => segment.startsWith("__purity_")),
      ),
    ).toBe(false);
    const sorted = [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(files).toEqual(sorted);
  });
});
