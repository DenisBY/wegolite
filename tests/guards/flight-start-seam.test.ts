// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Who may import the flight-start seam (Phase 26.1, D-14; plan review B1).
 *
 * The seam (`src/app/session/flight-start.ts`) turns a docked Continue into an
 * in-flight start for `?test=1` sessions. It must never become a way back to
 * an in-flight save, so the scan of every `.ts` file under `src/` and `tests/`
 * holds two rules:
 *
 * - No file under `src/persistence/` imports it (its own message: the save
 *   format has no in-flight concept since D-01 and D-02).
 * - Under `src/`, only `src/app/session/start-session.ts` imports it. That is
 *   a permission written before 26.1-03 adds the import, which then adds the
 *   requirement; any other `src/` importer is a second production path into
 *   the seam and fails.
 *
 * Every importer under `tests/` is allowed: the twins and harnesses apply the
 * seam by hand (`tests/helpers/continue-session.ts`, 26.1-06, 26.1-08).
 *
 * `start-session.ts` must import the seam (26.1-03), and its one
 * `applyFlightStart(` call must sit in the then-branch of an enclosing `if`
 * whose condition is `__WEGOLITE_FLIGHT_START__` or an `&&` chain with it as a
 * top-level conjunct: the define that folds the branch, and with it the seam,
 * out of the shipped bundle. The check parses the
 * file with the TypeScript compiler and walks the call's ancestors up to the
 * enclosing function: a `try` block between the call and the `if` is allowed,
 * an `else` branch or an earlier, separate `if` is not.
 *
 * The rule is a pure function from a repository-relative importer path to a
 * verdict, driven directly over a synthetic table, so the `src/` rule has its
 * negative controls even while no `src/` file imports the seam. It is a
 * tripwire, not a proof: it sees static and dynamic imports and re-exports
 * written as string literals, not a specifier built at run time.
 */

import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { listFilesUnder, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The seam, repository-relative. */
const SEAM = "src/app/session/flight-start.ts";

/** The one `src/` file allowed to import the seam. */
const SEAM_IMPORTER = "src/app/session/start-session.ts";

const PERSISTENCE_RULE =
  "imports the flight-start seam from src/persistence/: the save format has no in-flight concept (Phase 26.1, D-01, D-02, D-14), so persistence never reaches the ?test=1 seam";

const SRC_RULE = `imports the flight-start seam from src/: only ${SEAM_IMPORTER} may (Phase 26.1, D-14); a second production path into the ?test=1 seam is added here on purpose, never by accident`;

type Verdict =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly message: string };

/** Whether the file at `importer` may import the seam. */
function seamImportVerdict(importer: string): Verdict {
  if (importer.startsWith("src/persistence/")) {
    return { allowed: false, message: PERSISTENCE_RULE };
  }
  if (importer.startsWith("src/") && importer !== SEAM_IMPORTER) {
    return { allowed: false, message: SRC_RULE };
  }
  return { allowed: true };
}

/** `import ... from "x"`, `export ... from "x"`, `import "x"`, `import("x")`. */
const SPECIFIER =
  /\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

/** Whether `specifier`, written in `importer`, resolves to the seam. */
function resolvesToSeam(importer: string, specifier: string): boolean {
  if (!specifier.startsWith(".")) return false;
  const resolved = posix.normalize(
    posix.join(posix.dirname(importer), specifier),
  );
  const withoutExtension = resolved.replace(/\.(js|ts)$/, "");
  return `${withoutExtension}.ts` === SEAM;
}

/** Whether `source`, the text of `importer`, imports the seam. */
function importsSeam(importer: string, source: string): boolean {
  for (const match of withoutComments(source).matchAll(SPECIFIER)) {
    const specifier = match[1] ?? match[2] ?? match[3];
    if (specifier !== undefined && resolvesToSeam(importer, specifier)) {
      return true;
    }
  }
  return false;
}

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** `<path>: <rule>` for every file that imports the seam and may not. */
function seamViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (path === SEAM || !importsSeam(path, source)) continue;
    const verdict = seamImportVerdict(path);
    if (!verdict.allowed) found.push(`${path}: ${verdict.message}`);
  }
  return found;
}

describe("seamImportVerdict", () => {
  it.each([
    ["src/app/session/other.ts", SRC_RULE],
    ["src/app/session/sim-driver.ts", SRC_RULE],
    ["src/main.ts", SRC_RULE],
    ["src/persistence/x.ts", PERSISTENCE_RULE],
    ["src/persistence/autosave.ts", PERSISTENCE_RULE],
  ])("should refuse an importer at %s", (importer, message) => {
    expect(seamImportVerdict(importer)).toEqual({ allowed: false, message });
  });

  it.each([
    SEAM_IMPORTER,
    "tests/helpers/x.ts",
    "tests/helpers/continue-session.ts",
    "tests/e2e/helpers/save-fixtures.ts",
    "tests/app/session/death-twin.test.ts",
  ])("should allow an importer at %s", (importer) => {
    expect(seamImportVerdict(importer)).toEqual({ allowed: true });
  });
});

describe("the flight-start seam's importers (D-14)", () => {
  it("should find no forbidden importer under src/ or tests/", () => {
    // Arrange
    const paths = [...listFilesUnder("src"), ...listFilesUnder("tests")].filter(
      (path) => path.endsWith(".ts"),
    );

    // Act
    const files = paths.map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));
    const found = seamViolations(files);

    // Assert: a broken walk must fail rather than pass on an empty list.
    expect(paths.length).toBeGreaterThan(100);
    expect(paths).toContain(SEAM);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("should see the continue-session import, so the scan is not vacuous", () => {
    // Arrange
    const path = "tests/helpers/continue-session.ts";
    const source = readFileSync(join(REPO_ROOT, path), "utf8");

    // Act and assert
    expect(importsSeam(path, source)).toBe(true);
  });

  it("should report that same import text in a persistence and in another src/ file", () => {
    // Arrange
    const source =
      'import { applyFlightStart } from "../app/session/flight-start.js";\n';
    const sibling = 'export { parseFlightStart } from "./flight-start.js";\n';

    // Act
    const found = seamViolations([
      { path: "src/persistence/autosave.ts", source },
      { path: "src/app/session/sim-driver.ts", source: sibling },
      { path: SEAM_IMPORTER, source: sibling },
    ]);

    // Assert
    expect(found).toEqual([
      `src/persistence/autosave.ts: ${PERSISTENCE_RULE}`,
      `src/app/session/sim-driver.ts: ${SRC_RULE}`,
    ]);
  });

  it("should see a dynamic import and a bare import, and ignore comments and other modules", () => {
    expect(
      importsSeam(
        "src/ui/x.ts",
        'const seam = await import("../app/session/flight-start.js");\n',
      ),
    ).toBe(true);
    expect(
      importsSeam("src/app/x.ts", 'import "./session/flight-start";\n'),
    ).toBe(true);
    expect(
      importsSeam(
        "src/app/session/x.ts",
        '// import { applyFlightStart } from "./flight-start.js";\n',
      ),
    ).toBe(false);
    expect(
      importsSeam(
        "src/app/session/x.ts",
        'import { parseTestFlags } from "./test-flags.js";\n',
      ),
    ).toBe(false);
  });
});

/** The build-time define that gates the seam out of the shipped bundle. */
const SEAM_DEFINE = "__WEGOLITE_FLIGHT_START__";

/**
 * Whether `expr` is false whenever the define is: the define itself, or an
 * `&&` chain with the define as one of its top-level conjuncts (code review
 * WR-T04). A negation, a disjunction or a call that merely mentions the
 * define does not fold the branch out of the shipped bundle.
 */
function gatesOnDefine(expr: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(expr)) return gatesOnDefine(expr.expression);
  if (ts.isIdentifier(expr)) return expr.text === SEAM_DEFINE;
  return (
    ts.isBinaryExpression(expr) &&
    expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
    (gatesOnDefine(expr.left) || gatesOnDefine(expr.right))
  );
}

/**
 * Whether `call` sits in the then-branch of an `if` whose condition gates on
 * the define (`gatesOnDefine`), searching its ancestors up to the enclosing
 * function.
 */
function isGated(call: ts.Node): boolean {
  let child: ts.Node = call;
  let parent: ts.Node | undefined = call.parent;
  while (parent !== undefined && !ts.isFunctionLike(child)) {
    if (
      ts.isIfStatement(parent) &&
      parent.thenStatement === child &&
      gatesOnDefine(parent.expression)
    ) {
      return true;
    }
    child = parent;
    parent = parent.parent;
  }
  return false;
}

/** The call sites of `applyFlightStart` in `source`, gated or not, in order. */
function seamCalls(
  file: string,
  source: string,
): { readonly line: number; readonly gated: boolean }[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const calls: { line: number; gated: boolean }[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "applyFlightStart"
    ) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      calls.push({ line: line + 1, gated: isGated(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return calls;
}

describe("the gated call site in start-session.ts (D-14, 26.1-03)", () => {
  it("should import the seam and call it once, inside the define's if", () => {
    // Arrange
    const source = readFileSync(join(REPO_ROOT, SEAM_IMPORTER), "utf8");

    // Act
    const calls = seamCalls(SEAM_IMPORTER, source);

    // Assert
    expect(importsSeam(SEAM_IMPORTER, source)).toBe(true);
    expect(calls.map(({ gated }) => gated)).toEqual([true]);
  });

  it("should accept a call inside a try block of the define's then-branch", () => {
    const source = [
      "declare const __WEGOLITE_FLIGHT_START__: boolean;",
      "export function start(hook: boolean): void {",
      "  if (__WEGOLITE_FLIGHT_START__ && hook) {",
      "    try {",
      "      applyFlightStart(state);",
      "    } catch {",
      "      return;",
      "    }",
      "  }",
      "}",
    ].join("\n");
    expect(seamCalls("x.ts", source)).toEqual([{ line: 5, gated: true }]);
  });

  it("should flag an ungated call", () => {
    const source = [
      "declare const __WEGOLITE_FLIGHT_START__: boolean;",
      "export function start(hook: boolean): void {",
      "  if (hook) {",
      "    applyFlightStart(state);",
      "  }",
      "}",
    ].join("\n");
    expect(seamCalls("x.ts", source)).toEqual([{ line: 4, gated: false }]);
  });

  it("should flag a call after a separate, earlier if on the define", () => {
    const source = [
      "declare const __WEGOLITE_FLIGHT_START__: boolean;",
      "export function start(): void {",
      "  if (__WEGOLITE_FLIGHT_START__) {",
      "    prepare();",
      "  }",
      "  applyFlightStart(state);",
      "}",
    ].join("\n");
    expect(seamCalls("x.ts", source)).toEqual([{ line: 6, gated: false }]);
  });

  it("should flag a call in the else branch of the define's if", () => {
    const source = [
      "declare const __WEGOLITE_FLIGHT_START__: boolean;",
      "export function start(): void {",
      "  if (__WEGOLITE_FLIGHT_START__) {",
      "    prepare();",
      "  } else {",
      "    applyFlightStart(state);",
      "  }",
      "}",
    ].join("\n");
    expect(seamCalls("x.ts", source)).toEqual([{ line: 6, gated: false }]);
  });

  it.each([
    ["the negated define", "!__WEGOLITE_FLIGHT_START__"],
    ["a disjunction with the define", "__WEGOLITE_FLIGHT_START__ || hook"],
    ["a call that is passed the define", "other(__WEGOLITE_FLIGHT_START__)"],
    [
      "a conjunct that is itself a disjunction",
      "hook && (__WEGOLITE_FLIGHT_START__ || hook)",
    ],
  ])("should flag a call under %s", (_name, condition) => {
    const source = [
      "declare const __WEGOLITE_FLIGHT_START__: boolean;",
      "export function start(hook: boolean): void {",
      `  if (${condition}) {`,
      "    applyFlightStart(state);",
      "  }",
      "}",
    ].join("\n");
    expect(seamCalls("x.ts", source)).toEqual([{ line: 4, gated: false }]);
  });

  it.each([
    ["the bare define", "__WEGOLITE_FLIGHT_START__"],
    ["the parenthesised define", "(__WEGOLITE_FLIGHT_START__)"],
    ["the define as a later conjunct", "hook && __WEGOLITE_FLIGHT_START__"],
  ])("should accept a call under %s", (_name, condition) => {
    const source = [
      "declare const __WEGOLITE_FLIGHT_START__: boolean;",
      "export function start(hook: boolean): void {",
      `  if (${condition}) {`,
      "    applyFlightStart(state);",
      "  }",
      "}",
    ].join("\n");
    expect(seamCalls("x.ts", source)).toEqual([{ line: 4, gated: true }]);
  });
});
