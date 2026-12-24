// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The odometer readers guard (AI-04; Phase 23.1 plan 23.1-08, OQ6 decided
 * round 1 2026-12-04, REVIEWS Q4 adopted 3:0 with its condition).
 *
 * Wegolite accumulates Oolite's `distanceTravelled` only for a ship whose tree
 * is in `ODOMETER_TREES` (`src/sim/ai/priority/odometer.ts`). Two things must
 * hold for that to stay Oolite's behaviour, and this guard pins both:
 *
 * (a) `ODOMETER_TREES` equals the set of trees that reach an odometer reader
 *     (`conditionPatrolIsOver`, `waypointsWitchpointPatrol` or
 *     `conditionMissileOutOfFuel`, matched by function name anywhere in the
 *     tree, branches included). A reader tree missing from the list would
 *     never count its distance; a listed tree that reads nothing would hash
 *     an odometer Oolite's AI never uses. Plan 23.1-15 added the interceptor
 *     trees to both sets, plan 25-10 the police and hunter trees and plan 35-09
 *     the missile's.
 * (b) The priority `tree` slot is written only by `createPriorityAi`
 *     (`src/sim/ai/priority.ts`, AI creation) and by `setPriorities`
 *     (`src/sim/ai/priority/engine.ts`), found by a source scan of `src/sim`
 *     with comments stripped.
 * (c) `setPriorities` is called only by the tree starts in
 *     `src/sim/ai/priority/trees.ts`, and each start passes its own tree id:
 *     a start factory passes its own parameter, and every `TREE_STARTS` entry
 *     built from the factory passes the entry's own key; a start constant
 *     passes the literal id that `TREE_STARTS` binds it to.
 *
 * (b) and (c) are the Q4 condition: the odometer counts from AI creation,
 * Oolite's from spawn, and the two agree only while no ship changes tree
 * after its AI is created. A later change that moves a ship onto a reader
 * tree mid-life fails here. Each rule has synthetic failing inputs; the scans
 * are tripwires on the source text, not proofs (a write through an alias is
 * not seen).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// The composition root first: it imports every leaf table in its order.
import { PRIORITY_TABLES } from "../../src/sim/ai/priority.js";
import { conditionPatrolIsOver } from "../../src/sim/ai/priority/conditions-supplies.js";
import type {
  PriorityEntry,
  PriorityList,
} from "../../src/sim/ai/priority/engine.js";
import { ODOMETER_TREES } from "../../src/sim/ai/priority/odometer.js";
import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The priority-AI functions that read `ship.distanceTravelled` (oolite-priorityai.js, pin 7437f22). */
const READER_NAMES: readonly string[] = [
  "conditionPatrolIsOver", // :2698-2707
  "waypointsWitchpointPatrol", // :6637-6645
  "conditionMissileOutOfFuel", // :2687-2695
];

const PLAN =
  "plans 23.1-15, 25-10 and 35-09 list the interceptor, law and missile reader trees in ODOMETER_TREES";

/**
 * The trees that read the odometer, from the scripts (plans 23.1-15, 25-10 and
 * 35-09): the missile's first entry reads it (`oolite-missileAI.js:52`), the interceptor's patrolling branches, `local` and `away`, of both
 * role branches, reach `conditionPatrolIsOver`
 * (`oolite-pirateInterceptorAI.js:123`, `:158`), the police list does in both
 * of its patrols (`oolite-policeAI.js:133`, `:172`), whatever the role, and the
 * hunter's hunting mission does (`oolite-bountyHunterAI.js:113`,
 * `oolite-priorityai.js:6248`).
 */
const READERS = [
  "hunter",
  "missile",
  "pirate-aegis-raider-away",
  "pirate-aegis-raider-local",
  "pirate-interceptor-away",
  "pirate-interceptor-local",
  "police",
  "police-station-patrol",
  "police-witchpoint-patrol",
];

// ---------------------------------------------------------------------------
// (a) the reader trees

/** Every function a priority list references, branches included. */
function treeFunctions(list: PriorityList): unknown[] {
  const found: unknown[] = [];
  for (const entry of list) {
    const steps: readonly (keyof PriorityEntry)[] = [
      "preconfiguration",
      "notcondition",
      "condition",
      "configuration",
      "behaviour",
    ];
    for (const step of steps) {
      const fn = entry[step];
      if (typeof fn === "function") found.push(fn);
    }
    if (entry.truebranch !== undefined) {
      found.push(...treeFunctions(entry.truebranch));
    }
    if (entry.falsebranch !== undefined) {
      found.push(...treeFunctions(entry.falsebranch));
    }
  }
  return found;
}

function isReader(fn: unknown): boolean {
  return typeof fn === "function" && READER_NAMES.includes(fn.name);
}

/** The ids of the trees that reach an odometer reader, sorted. */
function readerTrees(trees: Readonly<Record<string, PriorityList>>): string[] {
  return Object.entries(trees)
    .filter(([, list]) => treeFunctions(list).some(isReader))
    .map(([id]) => id)
    .sort();
}

/** What breaks the equality of `listed` and the reader trees, one line each. */
function readerViolations(
  trees: Readonly<Record<string, PriorityList>>,
  listed: readonly string[],
): string[] {
  const readers = readerTrees(trees);
  const out: string[] = [];
  for (const id of readers) {
    if (!listed.includes(id)) {
      out.push(
        `tree ${id} reaches an odometer reader but is not in ODOMETER_TREES (${PLAN})`,
      );
    }
  }
  for (const id of listed) {
    if (!readers.includes(id)) {
      out.push(
        `ODOMETER_TREES lists ${id}, whose tree reaches no odometer reader (${PLAN} only with a reader)`,
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// (b) the writes of the tree slot

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** The writes of the `tree` param slot: `writeSlot`, a `params` literal, a direct store. */
const TREE_WRITE =
  /writeSlot\s*\([^,()]*(?:\([^()]*\))?[^,()]*,\s*["']tree["']|params\s*:\s*\{[^}]*\btree\b|params\s*(?:\.\s*tree|\[\s*["']tree["']\s*\])\s*=(?!=)/g;

/** The one function of each file allowed to write the slot. */
const TREE_WRITERS: ReadonlyMap<string, string> = new Map([
  ["src/sim/ai/priority.ts", "createPriorityAi"],
  ["src/sim/ai/priority/engine.ts", "setPriorities"],
]);

/** The name of the top-level function whose body holds `offset`, or null. */
function enclosingFunction(source: string, offset: number): string | null {
  const before = source.slice(0, offset);
  const starts = [...before.matchAll(/^(?:export )?function (\w+)\(/gm)];
  const last = starts.at(-1);
  if (last === undefined) return null;
  const end = source.indexOf("\n}\n", last.index);
  return end === -1 || end > offset ? (last[1] ?? null) : null;
}

/** `<path>:<line>` of each write of the tree slot outside its allowed function. */
function treeWriteViolations(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  for (const { path, source } of files) {
    const cleaned = withoutComments(source);
    for (const match of cleaned.matchAll(TREE_WRITE)) {
      const allowed = TREE_WRITERS.get(path);
      const inside = enclosingFunction(cleaned, match.index);
      if (allowed === undefined || inside !== allowed) {
        out.push(
          `${path}:${String(lineOf(cleaned, match.index))} writes the priority tree slot outside createPriorityAi and setPriorities (a later tree change would start the odometer from 0)`,
        );
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// (c) the setPriorities calls

const TREES_PATH = "src/sim/ai/priority/trees.ts";

/** The `TREE_STARTS` entries: key, start name and the factory's literal argument. */
function treeStartEntries(
  source: string,
): { key: string; start: string; arg: string | null }[] {
  const at = source.indexOf("export const TREE_STARTS");
  if (at === -1) return [];
  const end = source.indexOf("});", at);
  const body = source.slice(at, end === -1 ? undefined : end);
  const open = body.indexOf("Object.freeze({");
  const entries =
    open === -1 ? "" : body.slice(open + "Object.freeze({".length);
  return [
    ...entries.matchAll(
      /(?:"([\w-]+)"|([A-Za-z_]\w*))\s*:\s*(\w+)\s*(?:\(\s*"([\w-]+)"\s*,?\s*\))?/g,
    ),
  ].map((m) => ({
    key: m[1] ?? m[2] ?? "",
    start: m[3] ?? "",
    arg: m[4] ?? null,
  }));
}

/** The start that holds `offset`: a factory with its parameter, or a start constant. */
function enclosingStart(
  source: string,
  offset: number,
):
  | { kind: "factory"; name: string; param: string }
  | { kind: "constant"; name: string }
  | null {
  const before = source.slice(0, offset);
  const factory = [
    ...before.matchAll(
      /^function (\w+)\((\w+)\s*:[^)]*\)\s*:\s*PriorityTreeStart/gm,
    ),
  ].at(-1);
  const constant = [
    ...before.matchAll(/^const (\w+)\s*:\s*PriorityTreeStart\s*=/gm),
  ].at(-1);
  const factoryAt = factory?.index ?? -1;
  const constantAt = constant?.index ?? -1;
  if (factory !== undefined && factoryAt > constantAt) {
    return { kind: "factory", name: factory[1] ?? "", param: factory[2] ?? "" };
  }
  if (constant !== undefined)
    return { kind: "constant", name: constant[1] ?? "" };
  return null;
}

/** What breaks rule (c), one line each. */
function setPrioritiesViolations(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  for (const { path, source } of files) {
    if (path === "src/sim/ai/priority/engine.ts") continue;
    const cleaned = withoutComments(source);
    const calls = [
      ...cleaned.matchAll(/\bsetPriorities\s*\(\s*\w+\s*,\s*([^,)]+?)\s*[,)]/g),
    ];
    if (calls.length === 0) continue;
    if (path !== TREES_PATH) {
      for (const call of calls) {
        out.push(
          `${path}:${String(lineOf(cleaned, call.index))} calls setPriorities outside the tree starts of ${TREES_PATH}`,
        );
      }
      continue;
    }
    const entries = treeStartEntries(cleaned);
    for (const call of calls) {
      const where = `${path}:${String(lineOf(cleaned, call.index))}`;
      const arg = (call[1] ?? "").trim();
      const start = enclosingStart(cleaned, call.index);
      if (start === null) {
        out.push(`${where} calls setPriorities outside a tree start`);
      } else if (start.kind === "factory") {
        const uses = entries.filter((e) => e.start === start.name);
        if (arg !== start.param) {
          out.push(
            `${where} the start factory ${start.name} passes ${arg}, not its own tree parameter ${start.param}`,
          );
        }
        for (const use of uses) {
          if (use.arg !== use.key) {
            out.push(
              `${where} TREE_STARTS.${use.key} builds ${start.name}(${String(use.arg)}), so its ship would switch to another tree`,
            );
          }
        }
      } else {
        const literal = /^"([\w-]+)"$/.exec(arg)?.[1];
        const keys = entries
          .filter((e) => e.start === start.name && e.arg === null)
          .map((e) => e.key);
        if (literal === undefined || keys.length !== 1 || keys[0] !== literal) {
          out.push(
            `${where} the start ${start.name} passes ${arg}, but TREE_STARTS binds it to ${JSON.stringify(keys)}`,
          );
        }
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The real inputs

function realFiles(): SourceFile[] {
  return listSrcFiles()
    .filter((path) => path.startsWith("src/sim/"))
    .map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));
}

const FILES = realFiles();

function withFile(
  path: string,
  edit: (source: string) => string,
): SourceFile[] {
  const found = FILES.some((file) => file.path === path);
  if (!found) throw new Error(`no source file ${path}`);
  return FILES.map((file) =>
    file.path === path ? { path, source: edit(file.source) } : file,
  );
}

function replaced(source: string, from: string, to: string): string {
  if (!source.includes(from))
    throw new Error(`mutation anchor missing: ${from}`);
  return source.replace(from, to);
}

// ---------------------------------------------------------------------------

describe("(a) ODOMETER_TREES equals the trees that reach an odometer reader", () => {
  it("should hold on the real trees, both sets the patrolling trees of the interceptor, police and hunter scripts and the missile's", () => {
    // Arrange: vacuity floor, the walk sees the real trees' functions.
    const trees = PRIORITY_TABLES.trees;
    expect(Object.keys(trees).length).toBeGreaterThanOrEqual(4);
    expect(treeFunctions(trees["trader"] ?? []).length).toBeGreaterThan(30);

    // Act / Assert
    expect(readerViolations(trees, ODOMETER_TREES)).toEqual([]);
    expect(readerTrees(trees)).toEqual(READERS);
    expect([...ODOMETER_TREES].sort()).toEqual(READERS);
  });

  it.each(READERS)(
    "should fail when the reader tree %s is left out of ODOMETER_TREES (mutation)",
    (id) => {
      // Act
      const found = readerViolations(
        PRIORITY_TABLES.trees,
        ODOMETER_TREES.filter((listed) => listed !== id),
      );

      // Assert
      expect(found).toEqual([
        `tree ${id} reaches an odometer reader but is not in ODOMETER_TREES (${PLAN})`,
      ]);
    },
  );

  it("should fail when a tree reaching conditionPatrolIsOver, even in a branch, is not listed (mutation)", () => {
    // Arrange: a synthetic interceptor tree with the reader in a true branch.
    const trees = {
      ...PRIORITY_TABLES.trees,
      "pirate-interceptor": [
        {
          condition: () => true,
          truebranch: [
            { condition: conditionPatrolIsOver, behaviour: () => undefined },
          ],
        },
      ],
    };

    // Act
    const found = readerViolations(trees, ODOMETER_TREES);

    // Assert
    expect(found).toEqual([
      `tree pirate-interceptor reaches an odometer reader but is not in ODOMETER_TREES (${PLAN})`,
    ]);
  });

  it("should fail on a tree reaching another reader by name, in a false branch (mutation)", () => {
    // Arrange: the waypoint generator and the missile condition by name.
    function waypointsWitchpointPatrol(): void {
      // a waypoint generator stand-in
    }
    function conditionMissileOutOfFuel(): boolean {
      return false;
    }
    const trees = {
      patrol: [
        {
          condition: () => false,
          falsebranch: [{ configuration: waypointsWitchpointPatrol }],
        },
      ],
      missile: [{ condition: conditionMissileOutOfFuel }],
    };

    // Act / Assert
    expect(readerTrees(trees)).toEqual(["missile", "patrol"]);
    expect(readerViolations(trees, ["missile", "patrol"])).toEqual([]);
  });

  it("should fail when ODOMETER_TREES lists a tree that reads nothing (mutation)", () => {
    // Act
    const found = readerViolations(PRIORITY_TABLES.trees, [
      ...ODOMETER_TREES,
      "trader",
    ]);

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("ODOMETER_TREES lists trader");
    expect(found[0]).toContain("23.1-15");
  });
});

describe("(b) the priority tree slot is written only at AI creation and by setPriorities", () => {
  it("should find exactly the two allowed writes in the real source", () => {
    // Arrange: vacuity floor, the pattern sees both real writes.
    const writes = FILES.flatMap(({ path, source }) =>
      [...withoutComments(source).matchAll(TREE_WRITE)].map(() => path),
    );

    // Act / Assert
    expect(writes.sort()).toEqual([
      "src/sim/ai/priority.ts",
      "src/sim/ai/priority/engine.ts",
    ]);
    expect(treeWriteViolations(FILES)).toEqual([]);
  });

  it.each([
    [
      "a writeSlot of the tree in a behaviour",
      "src/sim/ai/priority/behaviours.ts",
      (s: string) =>
        `${s}\nexport function rehome(ctx: PriorityCtx): void {\n  writeSlot(ctx.ai.params, "tree", "escort");\n}\n`,
    ],
    [
      "a direct store into params.tree",
      "src/sim/world/control-impl.ts",
      (s: string) =>
        `${s}\nexport function rehome(ai: AiComponent): void {\n  ai.params.tree = "escort";\n}\n`,
    ],
    [
      "a bracket store into params",
      "src/sim/npc/flight.ts",
      (s: string) =>
        `${s}\nexport function rehome(ai: AiComponent): void {\n  ai.params["tree"] = "escort";\n}\n`,
    ],
    [
      "a new component literal naming a tree",
      "src/sim/world/population/spawn.ts",
      (s: string) =>
        `${s}\nexport function rebuild(): AiComponent {\n  return { aiKey: "priority", params: { tree: "escort" }, wakeTick: 0, nextThinkTick: 0 };\n}\n`,
    ],
    [
      "a second write in engine.ts outside setPriorities",
      "src/sim/ai/priority/engine.ts",
      (s: string) =>
        `${s}\nexport function rehome(ctx: PriorityCtx): void {\n  writeSlot(ctx.ai.params, "tree", "escort");\n}\n`,
    ],
  ] as const)("should fail on %s (mutation)", (_name, path, edit) => {
    // Act
    const found = treeWriteViolations(withFile(path, edit));

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(path);
    expect(found[0]).toContain("outside createPriorityAi and setPriorities");
  });
});

describe("(c) each tree start passes its own tree id to setPriorities", () => {
  it("should hold on the real tree starts", () => {
    // Arrange: vacuity floor, the scan sees every start and one call per
    // start (a factory or a constant).
    const trees = FILES.find((file) => file.path === TREES_PATH);
    if (trees === undefined) throw new Error(`no ${TREES_PATH}`);
    const cleaned = withoutComments(trees.source);
    const entries = treeStartEntries(cleaned);
    expect(entries.map((e) => e.key).sort()).toEqual(
      Object.keys(PRIORITY_TABLES.treeStarts).sort(),
    );
    const starts = new Set(entries.map((e) => e.start));
    expect(starts.size).toBeGreaterThanOrEqual(3);
    expect([...cleaned.matchAll(/\bsetPriorities\s*\(/g)]).toHaveLength(
      starts.size,
    );

    // Act / Assert
    expect(setPrioritiesViolations(FILES)).toEqual([]);
  });

  it.each([
    [
      "the escort start handing its ship the trader tree",
      (s: string) =>
        replaced(
          s,
          'setPriorities(ctx, "escort");',
          'setPriorities(ctx, "trader");',
        ),
      "the start escortStart passes",
    ],
    [
      "the trader start factory passing a fixed tree",
      (s: string) =>
        replaced(
          s,
          "setPriorities(ctx, tree);",
          'setPriorities(ctx, "escort");',
        ),
      "not its own tree parameter",
    ],
    [
      "a TREE_STARTS entry building the factory for another tree",
      (s: string) =>
        replaced(
          s,
          '"trader-courier": traderStart("trader-courier")',
          '"trader-courier": traderStart("trader")',
        ),
      "TREE_STARTS.trader-courier builds traderStart",
    ],
    [
      "the escort start passing a computed tree",
      (s: string) =>
        replaced(
          s,
          'setPriorities(ctx, "escort");',
          "setPriorities(ctx, next);",
        ),
      "the start escortStart passes next",
    ],
  ] as const)("should fail on %s (mutation)", (_name, edit, message) => {
    // Act
    const found = setPrioritiesViolations(withFile(TREES_PATH, edit));

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(message);
  });

  it("should fail on a setPriorities call outside the tree starts (mutation)", () => {
    // Arrange
    const files = withFile(
      "src/sim/ai/priority/behaviours.ts",
      (s) =>
        `${s}\nexport function rehome(ctx: PriorityCtx): void {\n  setPriorities(ctx, "escort");\n}\n`,
    );

    // Act
    const found = setPrioritiesViolations(files);

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("outside the tree starts");
  });
});
