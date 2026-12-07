// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * One F5 markup source and one F5 renderer (Phase 24, D-07b, plan 24-02).
 *
 * The F5 status and manifest is one component: its markup is the single
 * `<template id="status-panel">` in `index.html`, and `src/ui/status-panel.ts`
 * is its only renderer, mounted docked and in flight (plan 24-09). A
 * second copy would let the two mounts drift apart, so this guard fails on
 *
 * - (a) `index.html` holding more than one element that carries
 *   `data-status-fields`, `data-status-equipment` or `data-manifest-rows`, or
 *   one of them outside the status-panel template;
 * - (b) a non-comment line of any `src/**\/*.ts` file other than
 *   `src/ui/status-panel.ts` that selects one of those nodes (spells the
 *   attribute);
 * - (c) the same files building a status page button: assigning
 *   `dataset.stationSubtab` or setting `data-station-subtab` (the component
 *   builds its two buttons once, review round 4 R4-6). Reading the attribute,
 *   as the docked click wiring does, is allowed;
 * - (d) a mount (`src/ui/station.ts` docked, `src/ui/flight-status.ts` in
 *   flight) that no longer calls `createStatusPanel`, or any other file that
 *   does (plan 24-09).
 *
 * It keys on spelling, so it is green on the current tree and each trigger has
 * a synthetic input that fails below. It is a tripwire, not a proof: a copy
 * that never spells the attributes is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The one renderer, matched by its repo-relative path. */
const RENDERER = "src/ui/status-panel.ts";

/** The two mounts, the only callers of `createStatusPanel`. */
const MOUNTS = ["src/ui/station.ts", "src/ui/flight-status.ts"] as const;

/** The attributes of the nodes the renderer fills. */
const FILLED_NODES = [
  "data-status-fields",
  "data-status-equipment",
  "data-manifest-rows",
] as const;

const TEMPLATE_OPEN = '<template id="status-panel">';
const TEMPLATE_CLOSE = "</template>";

const RULE =
  "the F5 markup and its renderer exist once (D-07b): change the status-panel template in index.html and src/ui/status-panel.ts, and mount the component with createStatusPanel instead of copying it";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** Blank a span to spaces, keeping line breaks, so offsets stay exact. */
function blank(text: string): string {
  return text.replace(/[^\n\r]/g, " ");
}

/** `html` with its `<style>` blocks and HTML comments blanked. */
function markupOnly(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, blank)
    .replace(/<!--[\s\S]*?-->/g, blank);
}

/** An attribute name as a whole word: not a prefix of a longer name. */
function attributePattern(name: string): RegExp {
  return new RegExp(`${name}(?![\\w-])`, "g");
}

/** The violations of rule (a) in the text of `index.html`. */
function markupViolations(html: string): string[] {
  const markup = markupOnly(html);
  const found: string[] = [];
  const open = markup.indexOf(TEMPLATE_OPEN);
  const close = open < 0 ? -1 : markup.indexOf(TEMPLATE_CLOSE, open);
  if (open < 0 || close < 0) {
    found.push(`index.html: the status-panel template is missing: ${RULE}`);
  }
  for (const name of FILLED_NODES) {
    const offsets = [...markup.matchAll(attributePattern(name))].map(
      (match) => match.index,
    );
    if (offsets.length !== 1) {
      found.push(
        `index.html: ${String(offsets.length)} elements carry ${name}, expected 1: ${RULE}`,
      );
    }
    for (const offset of offsets) {
      if (offset < open || offset > close) {
        found.push(
          `index.html:${String(lineOf(markup, offset))}: ${name} sits outside the status-panel template: ${RULE}`,
        );
      }
    }
  }
  return found;
}

/** The violations of rules (b) and (c) over `files`. */
function sourceViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (path === RENDERER) continue;
    withoutComments(source)
      .split("\n")
      .forEach((line, index) => {
        const where = `${path}:${String(index + 1)}`;
        for (const name of FILLED_NODES) {
          if (attributePattern(name).test(line)) {
            found.push(
              `${where}: selects ${name} outside ${RENDERER}: ${RULE}`,
            );
          }
        }
        if (
          /\.dataset\.stationSubtab\s*=(?!=)/.test(line) ||
          /setAttribute\(\s*["'`]data-station-subtab["'`]/.test(line)
        ) {
          found.push(
            `${where}: builds a status page button outside ${RENDERER}: ${RULE}`,
          );
        }
      });
  }
  return found;
}

/** The violations of rule (d) over `files`. */
function mountViolations(files: readonly SourceFile[]): string[] {
  const callers = files
    .filter(
      ({ path, source }) =>
        path !== RENDERER &&
        /\bcreateStatusPanel\s*\(/.test(withoutComments(source)),
    )
    .map(({ path }) => path);
  const mounts: readonly string[] = MOUNTS;
  return [
    ...mounts
      .filter((path) => !callers.includes(path))
      .map((path) => `${path}: does not call createStatusPanel: ${RULE}`),
    ...callers
      .filter((path) => !mounts.includes(path))
      .map((path) => `${path}: a third mount of createStatusPanel: ${RULE}`),
  ];
}

/** Every `src` file with its text. */
function srcFiles(): SourceFile[] {
  return listSrcFiles().map((path) => ({
    path,
    source: readFileSync(join(REPO_ROOT, path), "utf8"),
  }));
}

const INDEX_HTML = readFileSync(join(REPO_ROOT, "index.html"), "utf8");

/** A minimal page holding the template once, as `index.html` does. */
const ONE_TEMPLATE = [
  "<html><head><style>",
  "  .status-panel [data-status-fields] { margin: 0; }",
  "</style></head><body>",
  '<template id="status-panel">',
  '  <div class="status-panel">',
  "    <dl data-status-fields></dl>",
  '    <ul class="station-equipment" data-status-equipment></ul>',
  "    <ul data-manifest-rows></ul>",
  "  </div>",
  "</template>",
  "<!-- the mount: <dl data-status-fields></dl> lived here -->",
  '<div data-station-panel="status" hidden></div>',
  "</body></html>",
].join("\n");

describe("the F5 status panel has one markup source and one renderer (D-07b)", () => {
  it("index.html holds the filled nodes once, inside the status-panel template", () => {
    expect(markupViolations(INDEX_HTML)).toEqual([]);
  });

  it("no src file other than the renderer selects the filled nodes or builds a page button", () => {
    const files = srcFiles();
    expect(files.some((file) => file.path === RENDERER)).toBe(true);
    expect(sourceViolations(files)).toEqual([]);
  });

  it("the docked and the flight mount, and no other file, call createStatusPanel", () => {
    expect(mountViolations(srcFiles())).toEqual([]);
  });

  it("fails when a mount stops calling createStatusPanel or a third file calls it", () => {
    const call = "const panel = createStatusPanel(document);";
    expect(
      mountViolations([
        { path: "src/ui/station.ts", source: call },
        {
          path: "src/ui/flight-status.ts",
          source: "// createStatusPanel(document) in a comment is no call",
        },
        { path: "src/ui/third.ts", source: call },
      ]),
    ).toEqual([
      expect.stringContaining(
        "src/ui/flight-status.ts: does not call createStatusPanel",
      ),
      expect.stringContaining("src/ui/third.ts: a third mount"),
    ]);
  });

  it("a page with the template once, a style rule and a comment naming the nodes passes", () => {
    expect(markupViolations(ONE_TEMPLATE)).toEqual([]);
  });

  it("fails on a second copy of the markup outside the template", () => {
    const copied = ONE_TEMPLATE.replace(
      '<div data-station-panel="status" hidden></div>',
      '<div data-station-panel="status"><ul data-manifest-rows></ul></div>',
    );
    const found = markupViolations(copied);
    expect(found).toHaveLength(2);
    expect(found[0]).toContain("2 elements carry data-manifest-rows");
    expect(found[1]).toContain("data-manifest-rows sits outside");
  });

  it("fails when the markup moves out of the template", () => {
    const moved = ONE_TEMPLATE.replace(
      '<template id="status-panel">',
      "<div>",
    ).replace("</template>", "</div>");
    expect(markupViolations(moved)[0]).toContain(
      "the status-panel template is missing",
    );
  });

  it("fails on a src file outside the renderer that selects a filled node", () => {
    const found = sourceViolations([
      {
        path: "src/ui/flight-status.ts",
        source: [
          "// [data-status-fields] in a comment is prose and passes",
          'const rows = root.querySelector("[data-manifest-rows]");',
        ].join("\n"),
      },
    ]);
    expect(found).toEqual([
      expect.stringContaining(
        "src/ui/flight-status.ts:2: selects data-manifest-rows",
      ),
    ]);
  });

  it("fails on a src file outside the renderer that builds a page button", () => {
    const found = sourceViolations([
      {
        path: "src/ui/station-nav.ts",
        source: [
          'if (button.dataset.stationSubtab === "1") onPage(1);',
          "button.dataset.stationSubtab = String(page);",
          'other.setAttribute("data-station-subtab", "2");',
        ].join("\n"),
      },
    ]);
    expect(found).toEqual([
      expect.stringContaining("src/ui/station-nav.ts:2: builds a status page"),
      expect.stringContaining("src/ui/station-nav.ts:3: builds a status page"),
    ]);
  });

  it("the renderer itself may select the nodes and build the buttons", () => {
    expect(
      sourceViolations([
        {
          path: RENDERER,
          source: [
            'root.querySelector("[data-status-fields]");',
            "button.dataset.stationSubtab = String(entry.page);",
          ].join("\n"),
        },
      ]),
    ).toEqual([]);
  });
});
