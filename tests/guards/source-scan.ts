// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shared source scanner of the source-text guards: strip comments, report a
 * line number, find a pattern, a property of a brace list or the calls of a
 * function across lines, list files under a repository directory and list the
 * `.ts` files under `src`. One home, so a fix to the
 * comment lexer is one edit (the review of Phase 17, Sonnet WR-01).
 *
 * Comments are found by the TypeScript scanner (`ts.createScanner`, the
 * `typescript` devDependency), not by a hand-rolled lexer, so a quote or a
 * comment opener inside a regex literal no longer desynchronises the scan
 * (Sonnet WR-03, fixed in plan 23-01). The scanner alone cannot tell a regex
 * from a division, which the parser decides; the rule here is the classic
 * one: a slash after the end of an operand (a name, a literal, `)`, `]`) is a
 * division, and anywhere else it starts a regex. A misjudged slash stays
 * inside its own line, because the scanner ends an unterminated regex or
 * string at the line break.
 */

import { type Dirent, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const { SyntaxKind } = ts;

/** Keywords after which a slash starts an expression, so a regex. */
const EXPRESSION_KEYWORDS: ReadonlySet<ts.SyntaxKind> = new Set([
  SyntaxKind.AwaitKeyword,
  SyntaxKind.CaseKeyword,
  SyntaxKind.DeleteKeyword,
  SyntaxKind.DoKeyword,
  SyntaxKind.ElseKeyword,
  SyntaxKind.InKeyword,
  SyntaxKind.InstanceOfKeyword,
  SyntaxKind.NewKeyword,
  SyntaxKind.OfKeyword,
  SyntaxKind.ReturnKeyword,
  SyntaxKind.ThrowKeyword,
  SyntaxKind.TypeOfKeyword,
  SyntaxKind.VoidKeyword,
  SyntaxKind.YieldKeyword,
]);

/** Punctuators that end an operand, so a slash after them divides. */
const OPERAND_END_PUNCTUATION: ReadonlySet<ts.SyntaxKind> = new Set([
  SyntaxKind.CloseParenToken,
  SyntaxKind.CloseBracketToken,
  SyntaxKind.PlusPlusToken,
  SyntaxKind.MinusMinusToken,
]);

/**
 * Whether a slash after the significant token `previous` (with `beforePrevious`
 * the one before it) starts a regex literal rather than a division.
 */
function slashStartsRegex(
  previous: ts.SyntaxKind | undefined,
  beforePrevious: ts.SyntaxKind | undefined,
): boolean {
  if (
    previous === undefined ||
    previous === SyntaxKind.TemplateHead ||
    previous === SyntaxKind.TemplateMiddle
  ) {
    return true;
  }
  if (
    previous >= SyntaxKind.FirstPunctuation &&
    previous <= SyntaxKind.LastPunctuation
  ) {
    return !OPERAND_END_PUNCTUATION.has(previous);
  }
  if (
    previous >= SyntaxKind.FirstKeyword &&
    previous <= SyntaxKind.LastKeyword
  ) {
    const isPropertyName =
      beforePrevious === SyntaxKind.DotToken ||
      beforePrevious === SyntaxKind.QuestionDotToken;
    return !isPropertyName && EXPRESSION_KEYWORDS.has(previous);
  }
  return false;
}

/** Trivia that carries no code: whitespace and line breaks. */
function isLayoutTrivia(kind: ts.SyntaxKind): boolean {
  return (
    kind === SyntaxKind.WhitespaceTrivia || kind === SyntaxKind.NewLineTrivia
  );
}

function isComment(kind: ts.SyntaxKind): boolean {
  return (
    kind === SyntaxKind.SingleLineCommentTrivia ||
    kind === SyntaxKind.MultiLineCommentTrivia
  );
}

/**
 * Blank every `//` line comment and block comment (JSDoc included) to spaces,
 * keeping each line break, while string, template and regex literals stay
 * intact; a comment inside a template substitution (`${ }`) is blanked, the
 * template's own text is not. The result has the same length and the same
 * lines as `source`, so prose cannot satisfy or falsify a source scan and
 * offsets and line numbers (`lineOf`) stay exact.
 */
export function withoutComments(source: string): string {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    source,
  );
  const parts: string[] = [];
  /** Brace depth at which each open template substitution started. */
  const templateDepths: number[] = [];
  let braceDepth = 0;
  let previous: ts.SyntaxKind | undefined;
  let beforePrevious: ts.SyntaxKind | undefined;
  let cursor = 0;
  for (
    let kind = scanner.scan();
    kind !== SyntaxKind.EndOfFileToken;
    kind = scanner.scan()
  ) {
    if (
      (kind === SyntaxKind.SlashToken ||
        kind === SyntaxKind.SlashEqualsToken) &&
      slashStartsRegex(previous, beforePrevious)
    ) {
      kind = scanner.reScanSlashToken();
    } else if (kind === SyntaxKind.OpenBraceToken) {
      braceDepth += 1;
    } else if (kind === SyntaxKind.CloseBraceToken) {
      if (templateDepths.at(-1) === braceDepth) {
        templateDepths.pop();
        kind = scanner.reScanTemplateToken(false);
      } else {
        braceDepth -= 1;
      }
    }
    if (
      kind === SyntaxKind.TemplateHead ||
      kind === SyntaxKind.TemplateMiddle
    ) {
      templateDepths.push(braceDepth);
    }
    const start = scanner.getTokenStart();
    const end = scanner.getTokenEnd();
    parts.push(source.slice(cursor, start));
    const text = source.slice(start, end);
    parts.push(isComment(kind) ? text.replace(/[^\n\r]/g, " ") : text);
    cursor = end;
    if (!isComment(kind) && !isLayoutTrivia(kind)) {
      beforePrevious = previous;
      previous = kind;
    }
  }
  parts.push(source.slice(cursor));
  return parts.join("");
}

/** The 1-based line of character offset `offset` in `text`. */
export function lineOf(text: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    if (text[index] === "\n") line += 1;
  }
  return line;
}

/**
 * The 1-based lines of `code` on which a match of the global `pattern` starts,
 * ascending, each once. The pattern sees the whole text, so it may cross lines.
 */
export function matchLines(code: string, pattern: RegExp): readonly number[] {
  const lines = new Set<number>();
  for (const match of code.matchAll(pattern)) {
    lines.add(lineOf(code, match.index));
  }
  return [...lines];
}

/**
 * The regex source of a property of a brace list, after its `{` or a comma on
 * the same line or an earlier one: a shorthand or destructured name, or a
 * quoted key. `names` is an alternation. A plain key, `name:`, is left to the
 * caller. An argument between two commas reads the same and matches too.
 */
export function bracedProperty(names: string): string {
  return (
    `(?<=[{,]\\s*)(?:${names})(?=\\s*[,}=])` +
    `|(?<=[{,]\\s*\\[?)["'\`](?:${names})["'\`]\\]?\\s*:`
  );
}

interface CallSite {
  /** The offset of the callee's name. */
  readonly offset: number;
  /** The offset of the first character after the opening parenthesis. */
  readonly argsOffset: number;
  /** The argument text up to the balancing parenthesis. */
  readonly args: string;
}

/**
 * Every call in `code` of a function whose whole name matches `callee`, a regex
 * source, with its arguments whatever calls they nest. A parenthesis inside a
 * string or a template does not count; one inside a regex literal does.
 */
export function callSites(code: string, callee: string): readonly CallSite[] {
  const call = new RegExp(`(?<![\\w$])(?:${callee})\\s*\\(`, "g");
  return [...code.matchAll(call)].map(({ index, 0: head }) => {
    const argsOffset = index + head.length;
    const end = closingParenthesis(code, argsOffset);
    return { offset: index, argsOffset, args: code.slice(argsOffset, end) };
  });
}

/** The offset of the `)` that closes the list open at `from`, or the end of `code`. */
function closingParenthesis(code: string, from: number): number {
  let depth = 1;
  let quote: string | undefined;
  for (let index = from; index < code.length; index += 1) {
    const char = code.charAt(index);
    if (quote !== undefined) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return code.length;
}

/**
 * The basename prefix of the purity guards' transient probes. `sim-probe.ts`
 * (`withSimProbe`) normalises every probe basename to it and
 * `content-boundary.test.ts` uses it literally; the probes exist for a few
 * milliseconds under `src/`, so a scanner must never read one.
 */
const PROBE_PREFIX = "__purity_";

/**
 * List a directory, or nothing when it vanished after its parent listed it.
 * A parallel guard can remove a transient probe directory (src/sim/ai/nested/,
 * src/sim/ai/pilots/roles/) between its parent's listing and its own. Every
 * other failure, including ENOENT on a directory that still exists, is thrown.
 */
export function readdirIfPresent(directory: string): Dirent[] {
  try {
    return readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === "ENOENT" &&
      !existsSync(directory)
    ) {
      return [];
    }
    throw error;
  }
}

/**
 * Every regular file under `relativeDir` (relative to `root`), recursively, as
 * repo-relative posix paths in code-unit order. Entries named `__purity_*`,
 * files and directories alike, are skipped; a subdirectory that vanishes
 * mid-walk contributes nothing; a missing `relativeDir` throws, so a mistyped
 * scan root cannot pass vacuously.
 */
export function listFilesUnder(
  relativeDir: string,
  root: string = process.cwd(),
): string[] {
  const found: string[] = [];
  const walk = (
    entries: Dirent[],
    directory: string,
    relative: string,
  ): void => {
    for (const entry of entries) {
      if (entry.name.startsWith(PROBE_PREFIX)) continue;
      const rel = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        const sub = join(directory, entry.name);
        walk(readdirIfPresent(sub), sub, rel);
      } else if (entry.isFile()) {
        found.push(rel);
      }
    }
  };
  const top = join(root, relativeDir);
  walk(readdirSync(top, { withFileTypes: true }), top, relativeDir);
  return found.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Every `.ts` file under `src`, repo-relative posix, code-unit ordered. Skips
 * `__purity_*` probes and tolerates a vanished subdirectory.
 */
export function listSrcFiles(): string[] {
  return listFilesUnder("src").filter((path) => path.endsWith(".ts"));
}
