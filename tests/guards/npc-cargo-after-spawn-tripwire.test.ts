// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: nothing changes an NPC's `cargo` after spawn (Phase 23 D-15, plan
 * 23-14; FIDELITY "Trader hold for the AI's profit test").
 *
 * The priority AI reads a trader's hold through `WorldView.holdComposition`,
 * drawn without stored state from the capsule count `Entity.cargo` and the
 * stateless "hold" fork. The pods a kill releases are drawn independently
 * from the "pod" fork. Both are consistent with each other only while the
 * count never changes between spawn and death: the first code that loads,
 * sells, dumps or scoops cargo must make the hold a stored, shared state
 * (Phase 24 unifies the hold and the release). Until then this guard fails,
 * naming the FIDELITY row and Phase 24, on any non-comment assignment to a
 * `cargo` property (`x.cargo = v`, `x.cargo += v`, `x.cargo -= v`,
 * `x.cargo++`, `x["cargo"] = v`) in a `.ts` file under `src/`, except the
 * sites that exist today, each with its reason:
 *
 * - `src/sim/world/sanitize.ts`, two lines: the sanitiser repairs a corrupt
 *   count to 0 and writes a negative zero as 0 (a load-time repair of the
 *   spawn value, never a gameplay change).
 *
 * The spawn (`src/sim/world/world.ts`, `cargo: init.cargo ?? 0`) and the
 * snapshot parse and copy (`src/sim/world/snapshot.ts`) write the count
 * through object literals, which no assignment token matches; the guard
 * checks that they are still there, so the inventory stays current.
 *
 * It keys on tokens, so it is green on the current tree and each trigger has a
 * synthetic input that fails. It is a tripwire, not a proof: a writer spelled
 * without the tokens (an `Object.assign`, a spread that replaces the entity)
 * is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const FIDELITY_ROW = "Trader hold for the AI's profit test";

const RULE =
  `an NPC's cargo changes after spawn: the AI's hold (WorldView.holdComposition, D-15) and the ` +
  `released pods are drawn independently from the count and stay consistent only while it never ` +
  `changes; make the hold a stored, shared state first (Phase 24 unifies the hold and the release; ` +
  `FIDELITY "${FIDELITY_ROW}", plan 23-14)`;

/** The assignment sites that exist today, by path: how many lines, and why. */
const ALLOWED: Readonly<
  Record<string, { readonly lines: number; readonly reason: string }>
> = {
  "src/sim/world/sanitize.ts": {
    lines: 2,
    reason:
      "the sanitiser repairs a corrupt count to 0 and a negative zero to 0 (load-time repair, no gameplay change)",
  },
};

/** The object-literal writers the inventory names: the spawn and the snapshot. */
const LITERAL_WRITERS: readonly {
  readonly path: string;
  readonly token: RegExp;
}[] = [
  { path: "src/sim/world/world.ts", token: /\bcargo:\s*init\.cargo\b/ },
  { path: "src/sim/world/snapshot.ts", token: /\bcargo:\s*\S/ },
];

/** An assignment to a `cargo` property, compound or not, and an increment. */
const ASSIGNMENT_TOKENS = [
  /\.\s*cargo\b\s*[-+*/%]?=(?!=)/,
  /\[\s*["'`]cargo["'`]\s*\]\s*[-+*/%]?=(?!=)/,
  /\.\s*cargo\b\s*(?:\+\+|--)/,
  /(?:\+\+|--)\s*[\w$.]*\.\s*cargo\b/,
];

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

interface CargoScan {
  /** `<path>:<line>: <rule>` per violation. */
  readonly violations: readonly string[];
  /** `<path>:<line>` per allowed assignment. */
  readonly allowed: readonly string[];
}

/** The violations and the allowed assignments over `files`. */
function cargoScan(files: readonly SourceFile[]): CargoScan {
  const violations: string[] = [];
  const allowed: string[] = [];
  const seen = new Map<string, number>();
  for (const { path, source } of files) {
    const lines = withoutComments(source).split("\n");
    lines.forEach((line, index) => {
      if (!ASSIGNMENT_TOKENS.some((token) => token.test(line))) return;
      const at = `${path}:${String(index + 1)}`;
      const site = Object.hasOwn(ALLOWED, path) ? ALLOWED[path] : undefined;
      const count = (seen.get(path) ?? 0) + 1;
      seen.set(path, count);
      if (site !== undefined && count <= site.lines) {
        allowed.push(at);
      } else {
        violations.push(`${at}: ${RULE}`);
      }
    });
  }
  return { violations, allowed };
}

/** Every `.ts` file under `src`, read from the working tree. */
function srcTree(): SourceFile[] {
  return listSrcFiles().map((path) => ({
    path,
    source: readFileSync(join(REPO_ROOT, path), "utf8"),
  }));
}

/** The tree with `path` replaced by (or extended with) `source`. */
function withFile(
  tree: readonly SourceFile[],
  path: string,
  source: string,
): SourceFile[] {
  return [...tree.filter((file) => file.path !== path), { path, source }];
}

function sourceOf(tree: readonly SourceFile[], path: string): string {
  const file = tree.find((entry) => entry.path === path);
  if (file === undefined) throw new Error(`no ${path} in the tree`);
  return file.source;
}

const PROBE = "src/sim/world/cargo-probe.ts";

describe("no NPC's cargo changes after spawn (tripwire, D-15)", () => {
  const tree = srcTree();

  it("passes on the current tree", () => {
    const found = cargoScan(tree).violations;
    expect(found, found.join("\n")).toEqual([]);
  });

  it("sees every allowed site and the object-literal writers (vacuity floor)", () => {
    // A broken walk or token must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const { allowed } = cargoScan(tree);
    expect(allowed).toHaveLength(2);
    for (const at of allowed) {
      expect(at).toMatch(/^src\/sim\/world\/sanitize\.ts:\d+$/);
    }
    for (const { path, token } of LITERAL_WRITERS) {
      expect(token.test(withoutComments(sourceOf(tree, path))), path).toBe(
        true,
      );
    }
  });

  it("fails on `entity.cargo -= 1` in a new src file, naming the FIDELITY row and Phase 24", () => {
    const tripped = withFile(
      tree,
      PROBE,
      `export function sell(entity: { cargo: number }): void {\n  entity.cargo -= 1;\n}\n`,
    );
    const found = cargoScan(tripped).violations;
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${PROBE}:2: `);
    expect(found[0]).toContain(FIDELITY_ROW);
    expect(found[0]).toContain("Phase 24");
  });

  it.each([
    ["a plain assignment", "ship.cargo = 3;"],
    ["an addition", "ship.cargo += 2;"],
    ["a bracket assignment", 'ship["cargo"] = 0;'],
    ["a postfix decrement", "ship.cargo--;"],
    ["a prefix increment", "++world.ship.cargo;"],
  ])("fails on %s", (_what, line) => {
    const tripped = withFile(tree, PROBE, `${line}\n`);
    const found = cargoScan(tripped).violations;
    expect(found, line).toHaveLength(1);
    expect(found[0]).toContain(PROBE);
  });

  it("fails on a third assignment in the sanitiser: the allowance is two lines", () => {
    const path = "src/sim/world/sanitize.ts";
    const tripped = withFile(
      tree,
      path,
      `${sourceOf(tree, path)}\nexport function top(e: { cargo: number }): void {\n  e.cargo = 40;\n}\n`,
    );
    const found = cargoScan(tripped).violations;
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(path);
  });

  it("passes on comparisons, reads, other properties and comments", () => {
    const tripped = withFile(
      tree,
      PROBE,
      [
        "const a = ship.cargo === 0;",
        "const b = ship.cargo >= 3 || ship.cargo <= 1 || ship.cargo !== 2;",
        "const c = ship.cargo;",
        "ship.cargoKind = 2;",
        "// ship.cargo = 0;",
        "/* ship.cargo -= 1 */",
      ].join("\n"),
    );
    expect(cargoScan(tripped).violations).toEqual([]);
  });
});
