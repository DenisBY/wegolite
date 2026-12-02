// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The import order of the priority module (Phase 23 plan 23-22, round-3 R3-M2,
 * round-4 R4-M2 and LOW; threat T-23-84).
 *
 * Every file under `src/sim/ai/priority/` and the composition root
 * `src/sim/ai/priority.ts` is imported first in a fresh module graph
 * (`vi.resetModules()`), then the composition root is imported and its
 * `PRIORITY_TABLES` read. A top-level read across an import cycle would meet
 * a binding in its temporal dead zone and throw, or leave an `undefined` in
 * the tables. The file list comes from the directory, so a file a later plan
 * adds (`trees.ts`, `templates.ts`) is covered without an edit.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const ROOT = join(process.cwd(), "src/sim/ai");

/** Every priority file: the directory's modules, then the composition root. */
const FILES: readonly string[] = [
  ...readdirSync(join(ROOT, "priority"))
    .filter((name) => name.endsWith(".ts"))
    .sort()
    .map((name) => join(ROOT, "priority", name)),
  join(ROOT, "priority.ts"),
];

/** The kill notification's event and response (D-17, `oolite-priorityai.js:4905`). */
const KILL_EVENT = "shipKilledOther";
const KILL_RESPONSE = "standard_shipKilledOther";

describe("the priority files' import order (round-3 R3-M2)", () => {
  it("should cover the response table and the composition root", () => {
    // Assert
    expect(FILES).toContain(join(ROOT, "priority", "responses.ts"));
    expect(FILES).toContain(join(ROOT, "priority", "handlers.ts"));
    expect(FILES.length).toBeGreaterThanOrEqual(10);
  });

  it.each(FILES.map((file) => [file.slice(ROOT.length + 1), file]))(
    "should compose whole tables when %s is the first import of a fresh graph",
    async (_name, file) => {
      // Arrange
      vi.resetModules();

      // Act
      await import(/* @vite-ignore */ file);
      const root: unknown = await import(
        /* @vite-ignore */ join(ROOT, "priority.ts")
      );
      const tables = isRecord(root) ? root["PRIORITY_TABLES"] : undefined;

      // Assert
      expect(problemsOf(tables)).toEqual([]);
    },
  );
});

describe("the kill entry of responsesAddStandard (round-4 R4-M2)", () => {
  it("should be in exactly the sets that map shipAttacked to standard_shipBeingAttacked", async () => {
    // Arrange
    vi.resetModules();
    const root = await import("../../../../src/sim/ai/priority.js");

    // Act
    const sets = Object.entries(root.PRIORITY_TABLES.handlerSets);
    const standard = sets
      .filter(([, set]) => set.shipAttacked === "standard_shipBeingAttacked")
      .map(([id]) => id);
    const killing = sets
      .filter(([, set]) => Object.hasOwn(set, KILL_EVENT))
      .map(([id]) => id);

    // Assert
    expect(standard.length).toBeGreaterThanOrEqual(7);
    expect(killing).toEqual(standard);
  });
});

// Helpers

/** A plain record, read by own keys. */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Everything wrong with the composed tables: a missing member, an
 * `undefined` at any depth of the four members (a recursive walk over own
 * keys and array entries; functions are leaves), a set whose kill entry
 * disagrees with its standard attack response, and a response id with no
 * function.
 */
function problemsOf(tables: unknown): string[] {
  if (!isRecord(tables)) return ["PRIORITY_TABLES is not a record"];
  const problems: string[] = [];
  for (const member of ["trees", "treeStarts", "handlerSets", "responses"]) {
    if (!Object.hasOwn(tables, member)) problems.push(`no ${member}`);
    problems.push(...undefinedPaths(tables[member], member));
  }
  const sets = tables["handlerSets"];
  const responses = tables["responses"];
  if (!isRecord(sets) || !isRecord(responses)) return problems;
  for (const [id, set] of Object.entries(sets)) {
    if (!isRecord(set)) continue;
    const standard = set["shipAttacked"] === "standard_shipBeingAttacked";
    if (standard !== (set[KILL_EVENT] === KILL_RESPONSE)) {
      problems.push(`handlerSets.${id}: kill entry ${String(set[KILL_EVENT])}`);
    }
    for (const response of Object.values(set)) {
      if (typeof response !== "string") continue;
      if (typeof responses[response] !== "function") {
        problems.push(`handlerSets.${id}: no function for ${response}`);
      }
    }
  }
  return problems;
}

/** The paths below `value` that hold `undefined`. */
function undefinedPaths(value: unknown, path: string): string[] {
  if (value === undefined) return [path];
  if (Array.isArray(value)) {
    return value.flatMap((entry, i) => undefinedPaths(entry, `${path}[${i}]`));
  }
  if (!isRecord(value)) return [];
  return Object.keys(value).flatMap((key) =>
    undefinedPaths(value[key], `${path}.${key}`),
  );
}
