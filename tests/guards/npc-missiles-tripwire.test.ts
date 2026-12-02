// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: every NPC spawns with zero missiles in v2.4 (DATA-17, Phase 21 plan
 * 21-05; owner scope 2026-11-25; FIDELITY E-194).
 *
 * The NPC catalogue compiles Oolite's `missiles` and `max_missiles` as data
 * (`missiles` and `maxMissiles` on every record of `src/content/schemas/
 * ship-npc.ts`), but no entity or `SpawnInit` member holds a missile count and
 * no spawn path reads the record's. The first consumer must port missiles and
 * ECM together (CBT-19, Phase 23), which extends this guard to the AI side in
 * its own commit. While nothing consumes the counts, this guard fails, naming
 * the todo, on any of
 *
 * - (a) a non-comment read of a `missiles` or `maxMissiles` property (a member
 *   access, a bracket access or a destructuring) in a `.ts` file under
 *   `src/sim/` outside `src/sim/player/` (the player's pylons are a separate,
 *   shipped feature), or in `src/app/session/traffic.ts` (the record bridge);
 * - (b) `src/sim/world/entity.ts` declaring a `missiles` or `maxMissiles`
 *   member.
 *
 * One exemption (plan 23-37): `src/sim/npc/stats.ts` may read `maxMissiles` on
 * one line, where `aiShipKindsFrom` gives the AI's kind facts Oolite's
 * `missileCapacity`, the hull's `max_missiles` (`ShipEntity.m:3521-3524`), for
 * the threat assessment of plan 23-38. The capacity is a per-kind fact; the
 * load stays zero. A second `maxMissiles` read there, or any `missiles` read
 * there, still fails and names the todo.
 *
 * It keys on tokens, so it is green on the current tree and each trigger has a
 * synthetic input that fails. It is a tripwire, not a proof: a consumer spelled
 * without the tokens is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const TODO = ".planning/todos/pending/2026-11-25-missiles-and-ecm.md";

const ENTITY_MODULE = "src/sim/world/entity.ts";
const RECORD_BRIDGE = "src/app/session/traffic.ts";
const PLAYER_PREFIX = "src/sim/player/";

/** The one module that may read `maxMissiles`, for the kind facts' capacity. */
const CAPACITY_MODULE = "src/sim/npc/stats.ts";

/** How many lines of `CAPACITY_MODULE` may read `maxMissiles` (plan 23-37). */
const CAPACITY_READS_ALLOWED = 1;

const RULE =
  `every NPC spawns with zero missiles in v2.4: the compiled missiles and maxMissiles are data only; ` +
  `port missiles and ECM together first (CBT-19 in Phase 23, which extends this guard to the AI side; see ${TODO})`;
const MEMBER_RULE = `an entity member holds a missile count: ${RULE}`;
const CAPACITY_RULE =
  `plan 23-37 allows ${CAPACITY_MODULE} one maxMissiles read, the kind facts' missileCapacity ` +
  `(ShipEntity.m:3521-3524), and no missiles read: ${RULE}`;

/** A property read of either name: `x.missiles`, `x["maxMissiles"]`, `{ missiles } = x`. */
const READ_TOKENS = [
  /\.\s*(?:missiles|maxMissiles)\b/,
  /\[\s*["'`](?:missiles|maxMissiles)["'`]\s*\]/,
  /\{[^{}]*\b(?:missiles|maxMissiles)\b[^{}]*\}\s*=[^=>]/,
];

/** A read of the load, `missiles`, in any of the three forms. */
const MISSILES_READ_TOKENS = [
  /\.\s*missiles\b/,
  /\[\s*["'`]missiles["'`]\s*\]/,
  /\{[^{}]*\bmissiles\b[^{}]*\}\s*=[^=>]/,
];

/** A declared member: `missiles: number;`, `readonly maxMissiles?: number`. */
const MEMBER_DECLARATION =
  /^\s*(?:readonly\s+)?(?:missiles|maxMissiles)\??\s*:/;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

interface MissileScan {
  /** `<path>:<line>: <rule>` per violation. */
  readonly violations: readonly string[];
  /** `<path>:<line>` per exempted capacity read. */
  readonly allowedReads: readonly string[];
}

/** Whether the guard watches `path`: the sim outside the player's, and the record bridge. */
function inScope(path: string): boolean {
  if (path === RECORD_BRIDGE) return true;
  return path.startsWith("src/sim/") && !path.startsWith(PLAYER_PREFIX);
}

/** The violations and the exempted capacity reads over `files`. */
function missileScan(files: readonly SourceFile[]): MissileScan {
  const violations: string[] = [];
  const allowedReads: string[] = [];
  for (const { path, source } of files) {
    if (!inScope(path)) continue;
    const lines = withoutComments(source).split("\n");
    lines.forEach((line, index) => {
      const at = `${path}:${String(index + 1)}`;
      if (READ_TOKENS.some((token) => token.test(line))) {
        if (path !== CAPACITY_MODULE) {
          violations.push(`${at}: ${RULE}`);
        } else if (
          !MISSILES_READ_TOKENS.some((token) => token.test(line)) &&
          allowedReads.length < CAPACITY_READS_ALLOWED
        ) {
          allowedReads.push(at);
        } else {
          violations.push(`${at}: ${CAPACITY_RULE}`);
        }
      }
      if (path === ENTITY_MODULE && MEMBER_DECLARATION.test(line)) {
        violations.push(`${at}: ${MEMBER_RULE}`);
      }
    });
  }
  return { violations, allowedReads };
}

/** The violations over `files`: `<path>:<line>: <rule>`. */
function missileViolations(files: readonly SourceFile[]): readonly string[] {
  return missileScan(files).violations;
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

describe("NPCs carry no missiles in v2.4 (tripwire, CBT-19)", () => {
  const tree = srcTree();

  it("passes on the current tree, and the scope holds the files the guard reads", () => {
    // Vacuity floor: a broken walk or scope must fail rather than pass on an
    // empty list.
    const scoped = tree.filter((file) => inScope(file.path));
    expect(scoped.length).toBeGreaterThanOrEqual(100);
    expect(scoped.map((file) => file.path)).toContain(RECORD_BRIDGE);
    expect(scoped.map((file) => file.path)).toContain(ENTITY_MODULE);
    expect(scoped.map((file) => file.path)).toContain(CAPACITY_MODULE);
    expect(scoped.map((file) => file.path)).toContain(
      "src/sim/world/populate.ts",
    );
    const found = missileViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("sees exactly one allowed maxMissiles read, in the kind facts' module (plan 23-37)", () => {
    const { allowedReads } = missileScan(tree);
    expect(allowedReads).toHaveLength(1);
    expect(allowedReads[0]).toMatch(
      new RegExp(`^${CAPACITY_MODULE.replaceAll(".", "\\.")}:\\d+$`),
    );
  });

  it("keeps the player's pylons out of the scope", () => {
    expect(inScope("src/sim/player/outfitting.ts")).toBe(false);
    expect(inScope("src/sim/player/profile.ts")).toBe(false);
    expect(inScope("src/persistence/save.ts")).toBe(false);
    expect(inScope("src/sim/world/populate.ts")).toBe(true);
    expect(inScope(RECORD_BRIDGE)).toBe(true);
    expect(inScope(CAPACITY_MODULE)).toBe(true);
  });

  it("fails on a second maxMissiles read in the kind facts' module, naming the todo and plan 23-37", () => {
    const tripped = withFile(
      tree,
      CAPACITY_MODULE,
      `${sourceOf(tree, CAPACITY_MODULE)}\nconst again = record.maxMissiles;\n`,
    );
    const found = missileViolations(tripped);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(CAPACITY_MODULE);
    expect(found[0]).toMatch(/:\d+: /);
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
    expect(found[0]).toContain("23-37");
  });

  it("fails on a missiles read in the kind facts' module", () => {
    for (const line of [
      `const load = record.missiles;`,
      `const load = record["missiles"];`,
      `const { missiles } = record;`,
    ]) {
      const tripped = withFile(
        tree,
        CAPACITY_MODULE,
        `${sourceOf(tree, CAPACITY_MODULE)}\n${line}\n`,
      );
      const found = missileViolations(tripped);
      expect(found, line).toHaveLength(1);
      expect(found[0]).toContain(CAPACITY_MODULE);
      expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
    }
  });

  it("fails on a maxMissiles read in the populator: the exemption is one path only", () => {
    const populate = "src/sim/world/populate.ts";
    const tripped = withFile(
      tree,
      populate,
      `${sourceOf(tree, populate)}\nconst cap = record.maxMissiles;\n`,
    );
    const found = missileViolations(tripped);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(populate);
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
    expect(found[0]).toContain("CBT-19");
  });

  it("fails on a read of the record's missiles in the populator, naming the todo and CBT-19", () => {
    const populate = "src/sim/world/populate.ts";
    const tripped = withFile(
      tree,
      populate,
      `${sourceOf(tree, populate)}\nconst n = record.missiles;\n`,
    );
    const found = missileViolations(tripped);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(populate);
    expect(found[0]).toMatch(/:\d+: /);
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
    expect(found[0]).toContain("CBT-19");
  });

  it("fails on a read of maxMissiles in the record bridge", () => {
    const tripped = withFile(
      tree,
      RECORD_BRIDGE,
      `${sourceOf(tree, RECORD_BRIDGE)}\nconst cap = ship.maxMissiles;\n`,
    );
    const found = missileViolations(tripped);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(RECORD_BRIDGE);
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
  });

  it("fails on a bracket access and on a destructuring", () => {
    const populate = "src/sim/world/populate.ts";
    for (const line of [
      `const n = record["missiles"];`,
      `const { missiles } = record;`,
      `const { key, maxMissiles: cap } = record;`,
    ]) {
      const tripped = withFile(
        tree,
        populate,
        `${sourceOf(tree, populate)}\n${line}\n`,
      );
      expect(missileViolations(tripped), line).toHaveLength(1);
    }
  });

  it("fails on a missiles member declared in the entity", () => {
    const tripped = withFile(
      tree,
      ENTITY_MODULE,
      `${sourceOf(tree, ENTITY_MODULE)}\ninterface Probe {\n  missiles: number;\n}\n`,
    );
    const found = missileViolations(tripped);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(ENTITY_MODULE);
    expect(found[0]).toContain("CBT-19");
  });

  it("passes on a comment that names either property, and outside the scope", () => {
    const populate = "src/sim/world/populate.ts";
    const commented = withFile(
      tree,
      populate,
      `${sourceOf(tree, populate)}\n// the record's missiles stay data; see maxMissiles\n/* ship.missiles */\n`,
    );
    expect(missileViolations(commented)).toEqual([]);
    const player = withFile(
      tree,
      "src/sim/player/outfitting.ts",
      `${sourceOf(tree, "src/sim/player/outfitting.ts")}\nconst n = profile.missiles;\n`,
    );
    expect(missileViolations(player)).toEqual([]);
  });
});
