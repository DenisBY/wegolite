// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: every NPC spawns with zero missiles in v2.4 (DATA-17, Phase 21 plan
 * 21-05; owner scope 2026-11-25; FIDELITY E-194).
 *
 * The NPC catalogue compiles Oolite's `missiles` and `max_missiles` as data
 * (`missiles` and `maxMissiles` on every record of `src/content/schemas/
 * ship-npc.ts`), and no spawn path reads the record's. Since snapshot version
 * 7 (Phase 34 plan 34-03, FOUND-23) the entity and its `SpawnInit` hold a
 * typed missile load, `missiles`, an ordered list of missile keys and never a
 * count, with the tick of the next launch, `nextMissileTick`, and the E.C.M.
 * fitting, `hasEcm`; the four codec modules carry them (spawn gate, hash,
 * snapshot, sanitizer), and nothing fills them: every NPC still spawns with
 * the empty list, tick 0 and no E.C.M. Phase 38 owes the first load, and
 * retires or rewrites the cases below with it. The first consumer must port
 * missiles and ECM together (CBT-19), which extends this guard to the AI side
 * in its own commit. While nothing fills or consumes the load, this guard
 * fails, naming the todo, on any of
 *
 * - (a) a non-comment read of a `missiles` or `maxMissiles` property (a member
 *   access, a bracket access or a destructuring, on one line or over several,
 *   of a value, a parameter or a loop's items) in a `.ts` file under
 *   `src/sim/` outside `src/sim/player/` (the player's pylons are a separate,
 *   shipped feature), or in `src/app/session/traffic.ts` (the record bridge).
 *   The four codec modules (`CODEC_MODULES`) may read `missiles`, the
 *   entity's load, and still not `maxMissiles`;
 * - (b) `src/sim/world/entity.ts` declaring a `missiles` or `maxMissiles`
 *   member other than the exact member lines of `ENTITY_MEMBERS_ALLOWED`,
 *   each of them once;
 * - (g) a file of the scope outside the entity module and the four codec
 *   modules filling the load or its launch tick, that is, a property
 *   `missiles` or `nextMissileTick` in an object literal, as a key, plain or
 *   quoted, or by shorthand (a spawn path, a population draft or the traffic
 *   bridge handing an NPC a missile). A
 *   filled `hasEcm` fails only in the spawn paths (`ECM_FILL_PATHS`): the
 *   name is also a fact of the threat assessment (`threat.ts`, `stats.ts`,
 *   `view-impl.ts`, `sim.ts`), which is not the entity's fitting. The one
 *   line `missiles: 14,` of `src/sim/world/population/streams.ts` is accepted
 *   (plan 34-06): a stream tag is not a load.
 *
 * One exemption (plan 23-37): `src/sim/npc/stats.ts` may read `maxMissiles` on
 * one line, where `aiShipKindsFrom` gives the AI's kind facts Oolite's
 * `missileCapacity`, the hull's `max_missiles` (`ShipEntity.m:3521-3524`), for
 * the threat assessment of plan 23-38. The capacity is a per-kind fact; the
 * load stays zero. A second `maxMissiles` read there, or any `missiles` read
 * there, still fails and names the todo.
 *
 * The AI side (plan 23-24; success criterion 4, AI-13's staged part): from
 * plan 23-24 traders and their escorts can spawn with a priority AI, and most
 * compiled records carry missiles. A record with missiles must not reach an
 * AI that could fire them. The guard fails, naming the todo, on any of
 *
 * - (c) a flown ship of a populated world (AI on) whose compiled record has
 *   `missiles > 0` and whose view reports `EQ_MISSILE` or `EQ_ECM` (the
 *   runtime check, with the kind facts present, so a view that answered from
 *   `missileCapacity` would be seen);
 * - (d) `src/sim/world/view-impl.ts` answering `EQ_MISSILE` or `EQ_ECM` with
 *   anything but the literal `false` (the same rule, read from the source);
 * - (e) a missile or ECM action named in `src/sim/ai/**` or in the ship
 *   control (`src/sim/world/control.ts`, `control-impl.ts`): a `fire` or
 *   `launch` of a missile or an ECM, or a control call whose name holds
 *   `missile` or `ECM`.
 *
 * The supplies side (plan 23.1-07; owner decision D-29, FIDELITY E-341): the
 * view's `damageAssessment` counts its missile term (`OOJSShip.m:3779-3782`)
 * as satisfied while every NPC carries none, through the constant
 * `D29_MISSILE_TERM = 0` in `src/sim/world/view-impl.ts`. The guard fails,
 * naming the todo and D-29, on
 *
 * - (f) a missile count declared for an NPC, in `src/sim/world/entity.ts`
 *   (the entity and its `SpawnInit`) or a spawn draft under
 *   `src/sim/world/population/` (a member whose name holds `missile`), while
 *   the view still answers the missile term with that constant: the first
 *   load must port the term from it (Oolite's capacity-and-empty test) and
 *   retire the constant, this case and E-341 together. The member lines of
 *   `ENTITY_MEMBERS_ALLOWED` are exempt, as in (b): they are the typed load
 *   that nothing fills yet. So is the stream tag line of (g).
 *
 * It keys on tokens, so it is green on the current tree and each trigger has a
 * synthetic input that fails. It is a tripwire, not a proof: a consumer spelled
 * without the tokens is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  bracedProperty,
  listSrcFiles,
  matchLines,
  withoutComments,
} from "./source-scan.js";
import {
  createSystemPopulate,
  trafficContent,
} from "../../src/app/session/traffic.js";
import { aiSystemFactsFor } from "../../src/app/session/step-options.js";
import { AutoAiMapSchema } from "../../src/content/schemas/auto-ai-map.js";
import { RoleCategoriesSchema } from "../../src/content/schemas/role-categories.js";
import type { NpcShip } from "../../src/content/types.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { WorldView } from "../../src/sim/world/view.js";
import { createWorldView } from "../../src/sim/world/view-impl.js";
import { createWorld } from "../../src/sim/world/world.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { laveFixture } from "../helpers/lave.js";
import { galaxySystems } from "../helpers/population-fixtures.js";

const REPO_ROOT = process.cwd();

const TODO = ".planning/todos/pending/2026-11-25-missiles-and-ecm.md";

const ENTITY_MODULE = "src/sim/world/entity.ts";
const RECORD_BRIDGE = "src/app/session/traffic.ts";
const PLAYER_PREFIX = "src/sim/player/";

/** The one module that may read `maxMissiles`, for the kind facts' capacity. */
const CAPACITY_MODULE = "src/sim/npc/stats.ts";

/** How many lines of `CAPACITY_MODULE` may read `maxMissiles` (plan 23-37). */
const CAPACITY_READS_ALLOWED = 1;

/**
 * The codec of the entity's typed load (plan 34-03): the spawn gate, the hash,
 * the snapshot and the sanitizer. They may read `missiles`; no other file of
 * the scope may, and none of them may read `maxMissiles`.
 */
const CODEC_MODULES: readonly string[] = [
  "src/sim/world/world.ts",
  "src/sim/world/serialize.ts",
  "src/sim/world/snapshot.ts",
  "src/sim/world/sanitize.ts",
];

/**
 * The missile members the entity module may declare, as whole trimmed lines,
 * each once: the typed load and the tick of the next launch, on `Entity` and
 * on `SpawnInit` (plan 34-03).
 */
const ENTITY_MEMBERS_ALLOWED: readonly string[] = [
  "missiles: MissileKey[];",
  "missiles?: readonly MissileKey[];",
  "nextMissileTick: number;",
  "nextMissileTick?: number;",
];

/**
 * Where (g) watches a filled `hasEcm:`: the spawn paths (the populator, the
 * station's departures, the population drafts and the record bridge). A path
 * that ends in `/` is a directory.
 */
const ECM_FILL_PATHS: readonly string[] = [
  "src/sim/world/populate.ts",
  "src/sim/world/departure.ts",
  "src/sim/world/population/",
  RECORD_BRIDGE,
];

const RULE =
  `every NPC spawns with zero missiles in v2.4: the compiled missiles and maxMissiles are data only; ` +
  `port missiles and ECM together first (CBT-19 in Phase 23, which extends this guard to the AI side; see ${TODO})`;
const MEMBER_RULE = `an entity member holds a missile count: ${RULE}`;
const CODEC_RULE =
  `plan 34-03 allows the codec modules (${CODEC_MODULES.join(", ")}) to read the entity's load, missiles, ` +
  `and never the record's maxMissiles: ${RULE}`;
const FILL_RULE =
  `the entity's missile load, its next launch tick or its E.C.M. fitting is filled outside its codec: no spawn ` +
  `path, population draft or traffic bridge gives an NPC a missile or an E.C.M. before Phase 38 ` +
  `(plan 34-03, FOUND-23): ${RULE}`;
const CAPACITY_RULE =
  `plan 23-37 allows ${CAPACITY_MODULE} one maxMissiles read, the kind facts' missileCapacity ` +
  `(ShipEntity.m:3521-3524), and no missiles read: ${RULE}`;

/** What stands between the braces of a pattern, one nested pair included. */
const IN_BRACES = String.raw`(?:[^{}]|\{[^{}]*\})*`;

/**
 * A property read of one of `names`, an alternation: `x.missiles`,
 * `x["missiles"]`, or the name inside a pattern that a `=`, a parameter's type,
 * an `of` or the rest of an arrow's parameters follows (`{ missiles } = x`,
 * `({ missiles }: X)`, `const { missiles } of xs`, `({ missiles }, i) =>`),
 * over any number of lines.
 */
const readOf = (names: string): RegExp =>
  new RegExp(
    String.raw`\.\s*(?:${names})\b` +
      `|\\[\\s*["'\`](?:${names})["'\`]\\s*\\]` +
      String.raw`|\b(?:${names})\b(?<=\{${IN_BRACES})(?=${IN_BRACES}\}\s*(?:=[^=>]|:|of\b|(?:,[^(){}]*)?\)\s*(?::[^=;{}]*)?=>))`,
    "g",
  );

/** A read of the load, `missiles`. */
const MISSILES_READ = readOf("missiles");

/** A read of the record's capacity, `maxMissiles`. */
const CAPACITY_READ = readOf("maxMissiles");

/** A declared member: `missiles: number;`, `readonly maxMissiles?: number`. */
const MEMBER_DECLARATION =
  /^\s*(?:readonly\s+)?(?:missiles|maxMissiles)\??\s*:/;

/**
 * The one line that (f) and (g) accept in the stream tags' module (plan
 * 34-06): the population tag `missiles`, reserved for Phase 38. A stream tag
 * is not a load: it names a draw site and gives no ship a missile. A second
 * such line there, the line with another code, and the same line in any other
 * file of the folder still fail.
 */
const STREAM_TAGS_MODULE = "src/sim/world/population/streams.ts";
const STREAM_TAG_LINE = "missiles: 14,";

/** The index of the accepted tag line of `path`, or -1: its first exact copy in the tags' module. */
function streamTagLine(path: string, lines: readonly string[]): number {
  if (path !== STREAM_TAGS_MODULE) return -1;
  return lines.findIndex((line) => line.trim() === STREAM_TAG_LINE);
}

/** (g) One of `names` as a property of an object literal: a key, plain or quoted, or a shorthand. */
const fillOf = (names: string): RegExp =>
  new RegExp(
    String.raw`(?<![\w$.])(?:${names})\s*:` + `|${bracedProperty(names)}`,
    "g",
  );

/** (g) The load or its launch tick filled. */
const LOAD_FILL = fillOf("missiles|nextMissileTick");

/** (g) The E.C.M. fitting filled. */
const ECM_FILL = fillOf("hasEcm");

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

/**
 * The indexes of the lines of the entity module that (b) and (f) exempt: for
 * each member of `ENTITY_MEMBERS_ALLOWED`, the first line that is exactly it.
 * A second such line, and any other missile member, is not exempt.
 */
function allowedMemberLines(lines: readonly string[]): ReadonlySet<number> {
  const allowed = new Set<number>();
  for (const member of ENTITY_MEMBERS_ALLOWED) {
    const index = lines.findIndex((line) => line.trim() === member);
    if (index >= 0) allowed.add(index);
  }
  return allowed;
}

/** The violations and the exempted capacity reads over `files`. */
function missileScan(files: readonly SourceFile[]): MissileScan {
  const violations: string[] = [];
  const allowedReads: string[] = [];
  for (const { path, source } of files) {
    if (!inScope(path)) continue;
    const code = withoutComments(source);
    const lines = code.split("\n");
    const loadReads = new Set(matchLines(code, MISSILES_READ));
    const capacityReads = new Set(matchLines(code, CAPACITY_READ));
    const exempt =
      path === ENTITY_MODULE ? allowedMemberLines(lines) : new Set<number>();
    lines.forEach((line, index) => {
      const at = `${path}:${String(index + 1)}`;
      const readsLoad = loadReads.has(index + 1);
      const readsCapacity = capacityReads.has(index + 1);
      if (readsLoad || readsCapacity) {
        if (CODEC_MODULES.includes(path)) {
          if (readsCapacity) {
            violations.push(`${at}: ${CODEC_RULE}`);
          }
        } else if (path !== CAPACITY_MODULE) {
          violations.push(`${at}: ${RULE}`);
        } else if (!readsLoad && allowedReads.length < CAPACITY_READS_ALLOWED) {
          allowedReads.push(at);
        } else {
          violations.push(`${at}: ${CAPACITY_RULE}`);
        }
      }
      if (
        path === ENTITY_MODULE &&
        MEMBER_DECLARATION.test(line) &&
        !exempt.has(index)
      ) {
        violations.push(`${at}: ${MEMBER_RULE}`);
      }
    });
  }
  return { violations, allowedReads };
}

/** Whether (g) watches `path`: the scope outside the entity and its codec. */
function inFillScope(path: string): boolean {
  return (
    inScope(path) && path !== ENTITY_MODULE && !CODEC_MODULES.includes(path)
  );
}

/** Whether (g) watches a filled `hasEcm:` in `path`: the spawn paths only. */
function inEcmFillScope(path: string): boolean {
  return ECM_FILL_PATHS.some((entry) =>
    entry.endsWith("/") ? path.startsWith(entry) : path === entry,
  );
}

/**
 * (g) The load or its launch tick filled outside the entity module and its
 * codec, or the E.C.M. fitting filled in a spawn path.
 */
function loadFillViolations(files: readonly SourceFile[]): readonly string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (!inFillScope(path)) continue;
    const code = withoutComments(source);
    const tag = streamTagLine(path, code.split("\n"));
    const filled = new Set([
      ...matchLines(code, LOAD_FILL),
      ...(inEcmFillScope(path) ? matchLines(code, ECM_FILL) : []),
    ]);
    for (const line of filled) {
      if (line === tag + 1) continue;
      found.push(`${path}:${String(line)}: ${FILL_RULE}`);
    }
  }
  return found;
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

  it("fails on a destructuring over several lines, of a parameter and in a loop, on the line of the name", () => {
    const populate = "src/sim/world/populate.ts";
    const source = sourceOf(tree, populate);
    const first = source.split("\n").length + 1;
    for (const [lines, at] of [
      [["const {", "  key,", "  missiles,", "} = record;"], 2],
      [["const {", "  hull: { mass },", "  maxMissiles: cap,", "} = r;"], 2],
      [["const cap = ({ maxMissiles }: NpcShip) => 0;"], 0],
      [["records.map(({ maxMissiles }) => maxMissiles);"], 0],
      [["records.map(({ key, maxMissiles }, index) => index);"], 0],
      [["records.map(({ maxMissiles }): number => maxMissiles);"], 0],
      [["records.map(", "  ({", "    maxMissiles,", "  }) => 0,", ");"], 2],
      [["for (const { maxMissiles } of records) {}"], 0],
    ] as const) {
      const found = missileViolations(
        withFile(tree, populate, [source, ...lines, ""].join("\n")),
      );
      expect(found, lines.join(" ")).toEqual([
        `${populate}:${String(first + at)}: ${RULE}`,
      ]);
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

  it("lets exactly the four codec modules read the entity's load (plan 34-03)", () => {
    // Vacuity floor: each codec module does read the load, so the exemption
    // is exercised, and a fifth module with the same read still fails.
    for (const path of CODEC_MODULES) {
      const code = withoutComments(sourceOf(tree, path));
      expect(matchLines(code, MISSILES_READ).length, path).toBeGreaterThan(0);
      expect(inScope(path)).toBe(true);
    }
    expect(CODEC_MODULES).toHaveLength(4);
    const debris = "src/sim/world/debris.ts";
    const tripped = withFile(
      tree,
      debris,
      `${sourceOf(tree, debris)}\nconst load = entity.missiles;\n`,
    );
    const found = missileViolations(tripped);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(debris);
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
  });

  it("fails on a maxMissiles read in each codec module, naming the todo and plan 34-03", () => {
    for (const path of CODEC_MODULES) {
      for (const line of [
        `const cap = record.maxMissiles;`,
        `const cap = record["maxMissiles"];`,
        `const { missiles, maxMissiles } = record;`,
      ]) {
        const tripped = withFile(
          tree,
          path,
          `${sourceOf(tree, path)}\n${line}\n`,
        );
        const found = missileViolations(tripped);
        expect(found, `${path}: ${line}`).toHaveLength(1);
        expect(found[0]).toContain(path);
        expect(found[0]).toContain("34-03");
        expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
      }
    }
  });

  it("(b) exempts exactly the typed members of the entity, each once", () => {
    // Vacuity floor: every allowed line stands in the entity module.
    const lines = withoutComments(sourceOf(tree, ENTITY_MODULE)).split("\n");
    expect(allowedMemberLines(lines).size).toBe(ENTITY_MEMBERS_ALLOWED.length);
    expect(ENTITY_MEMBERS_ALLOWED).toHaveLength(4);
    for (const member of [
      "missiles: MissileKey[];",
      "missiles?: readonly MissileKey[];",
      "missiles: number;",
      "missiles?: number;",
      "missiles: MissileKey[] | null;",
      "readonly maxMissiles: number;",
    ]) {
      const tripped = withFile(
        tree,
        ENTITY_MODULE,
        `${sourceOf(tree, ENTITY_MODULE)}\ninterface Probe {\n  ${member}\n}\n`,
      );
      const found = missileViolations(tripped);
      expect(found, member).toHaveLength(1);
      expect(found[0]).toContain(ENTITY_MODULE);
      expect(found[0]).toContain("CBT-19");
    }
  });

  it("(g) passes on the current tree, with the spawn paths and the bridge in its scope", () => {
    const scoped = tree.filter((file) => inFillScope(file.path));
    expect(scoped.length).toBeGreaterThanOrEqual(100);
    expect(scoped.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        RECORD_BRIDGE,
        "src/sim/world/populate.ts",
        "src/sim/world/population/spawn.ts",
      ]),
    );
    expect(inFillScope(ENTITY_MODULE)).toBe(false);
    for (const path of CODEC_MODULES) expect(inFillScope(path)).toBe(false);
    const found = loadFillViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("(g) fails on a load filled in the populator and in the record bridge, naming the todo and Phase 38", () => {
    for (const path of ["src/sim/world/populate.ts", RECORD_BRIDGE]) {
      for (const line of [
        `const init = { ...base, missiles: ["EQ_MISSILE"] };`,
        `  missiles: loadOf(record),`,
        `spawnEntity(world, { kind, missiles : [] }, tick);`,
      ]) {
        const tripped = withFile(
          tree,
          path,
          `${sourceOf(tree, path)}\n${line}\n`,
        );
        const found = loadFillViolations(tripped);
        expect(found, `${path}: ${line}`).toHaveLength(1);
        expect(found[0]).toContain(path);
        expect(found[0]).toMatch(/:\d+: /);
        expect(found[0]).toContain("Phase 38");
        expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
      }
    }
  });

  it("(g) fails on a next launch tick filled in the populator and in the record bridge", () => {
    for (const path of ["src/sim/world/populate.ts", RECORD_BRIDGE]) {
      for (const line of [
        `const init = { ...base, nextMissileTick: tick + 600 };`,
        `  nextMissileTick: launchTick(record),`,
        `spawnEntity(world, { kind, nextMissileTick : 0 }, tick);`,
      ]) {
        const tripped = withFile(
          tree,
          path,
          `${sourceOf(tree, path)}\n${line}\n`,
        );
        const found = loadFillViolations(tripped);
        expect(found, `${path}: ${line}`).toHaveLength(1);
        expect(found[0]).toContain(path);
        expect(found[0]).toMatch(/:\d+: /);
        expect(found[0]).toContain("Phase 38");
        expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
      }
    }
  });

  it("(g) fails on a load filled by shorthand or by a quoted key, on one line or over several", () => {
    for (const path of ["src/sim/world/populate.ts", RECORD_BRIDGE]) {
      const source = sourceOf(tree, path);
      const first = source.split("\n").length + 1;
      for (const [lines, at] of [
        [["spawnEntity(world, { ...init, missiles }, tick);"], 0],
        [["spawnEntity(world, { missiles, ...init }, tick);"], 0],
        [["const init = {", "  ...base,", "  missiles,", "};"], 2],
        [['const init = { "missiles": ["EQ_MISSILE"] };'], 0],
        [["const init = {", "  'nextMissileTick': 600,", "};"], 1],
        [["const init = { ...base, nextMissileTick };"], 0],
        [["const init = { ...base, hasEcm };"], 0],
        [['const init = { ...base, "hasEcm": true };'], 0],
      ] as const) {
        const found = loadFillViolations(
          withFile(tree, path, [source, ...lines, ""].join("\n")),
        );
        expect(found, `${path}: ${lines.join(" ")}`).toEqual([
          `${path}:${String(first + at)}: ${FILL_RULE}`,
        ]);
      }
    }
  });

  it("(g) fails on an E.C.M. fitting filled in each spawn path, naming the todo and Phase 38", () => {
    // Vacuity floor: every watched path is in the tree and in the fill scope.
    const paths = tree.map((file) => file.path);
    expect(ECM_FILL_PATHS).toHaveLength(4);
    for (const entry of ECM_FILL_PATHS) {
      expect(
        paths.some((path) => inEcmFillScope(path) && path.startsWith(entry)),
        entry,
      ).toBe(true);
    }
    for (const path of [
      "src/sim/world/populate.ts",
      "src/sim/world/departure.ts",
      "src/sim/world/population/spawn.ts",
      "src/sim/world/population/pirates.ts",
      RECORD_BRIDGE,
    ]) {
      expect(inFillScope(path), path).toBe(true);
      for (const line of [
        `const init = { ...base, hasEcm: true };`,
        `  hasEcm: fitsEcm(record),`,
      ]) {
        const tripped = withFile(
          tree,
          path,
          `${sourceOf(tree, path)}\n${line}\n`,
        );
        const found = loadFillViolations(tripped);
        expect(found, `${path}: ${line}`).toHaveLength(1);
        expect(found[0]).toContain(path);
        expect(found[0]).toMatch(/:\d+: /);
        expect(found[0]).toContain("Phase 38");
        expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
      }
    }
  });

  it("(g) leaves the threat assessment's hasEcm fact alone: it is watched in the spawn paths only", () => {
    // Vacuity floor: the fact is filled in the tree today, outside the paths.
    const facts = tree.filter(
      (file) =>
        inFillScope(file.path) &&
        matchLines(withoutComments(file.source), ECM_FILL).length > 0,
    );
    expect(facts.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        "src/sim/sim.ts",
        "src/sim/world/threat.ts",
        "src/sim/world/view-impl.ts",
      ]),
    );
    for (const { path } of facts)
      expect(inEcmFillScope(path), path).toBe(false);
    const threat = "src/sim/world/threat.ts";
    const again = withFile(
      tree,
      threat,
      `${sourceOf(tree, threat)}\nconst probe = { hasEcm: true };\n`,
    );
    expect(loadFillViolations(again)).toEqual([]);
  });

  it("(g) passes on a comment, on another property and outside the scope", () => {
    const populate = "src/sim/world/populate.ts";
    const commented = withFile(
      tree,
      populate,
      `${sourceOf(tree, populate)}\n// missiles: ["EQ_MISSILE"] comes with Phase 38\n/* { missiles: [], nextMissileTick: 0, hasEcm: true } */\nconst probe = { maxMissiles: 4, fired_missiles: 0, lastMissileTick: 0, targetHasEcm: false };\n`,
    );
    expect(loadFillViolations(commented)).toEqual([]);
    const player = withFile(
      tree,
      "src/sim/player/outfitting.ts",
      `${sourceOf(tree, "src/sim/player/outfitting.ts")}\nconst next = { ...profile, missiles: 0 };\n`,
    );
    expect(loadFillViolations(player)).toEqual([]);
  });

  it("(g) accepts the reserved stream tag once in the tags' module, and nothing else of its shape (plan 34-06)", () => {
    // The tree holds the tag line, so the exemption is not vacuous.
    const tags = sourceOf(tree, STREAM_TAGS_MODULE);
    expect(
      withoutComments(tags)
        .split("\n")
        .map((l) => l.trim()),
    ).toContain(STREAM_TAG_LINE);
    for (const [path, line] of [
      [STREAM_TAGS_MODULE, `export const again = {\n  ${STREAM_TAG_LINE}\n};`],
      [STREAM_TAGS_MODULE, "export const other = {\n  missiles: 16,\n};"],
      [STREAM_TAGS_MODULE, 'const draft = { missiles: ["EQ_MISSILE"] };'],
      [
        "src/sim/world/population/pirates.ts",
        `export const copy = {\n  ${STREAM_TAG_LINE}\n};`,
      ],
    ] as const) {
      const found = loadFillViolations(
        withFile(tree, path, `${sourceOf(tree, path)}\n${line}\n`),
      );
      expect(found, `${path}: ${line}`).toHaveLength(1);
      expect(found[0]).toContain(path);
      expect(found[0]).toContain("Phase 38");
    }
  });
});

// --- The AI side (plan 23-24; success criterion 4, AI-13's staged part) ---

const VIEW_MODULE = "src/sim/world/view-impl.ts";
const AI_PREFIX = "src/sim/ai/";
const CONTROL_MODULES: readonly string[] = [
  "src/sim/world/control.ts",
  "src/sim/world/control-impl.ts",
];

const AI_RULE =
  `a compiled NPC record with missiles must not reach an AI that could fire them ` +
  `(plan 23-24, success criterion 4, AI-13): ${RULE}`;

/** A flown ship as the runtime check reads it. */
interface FlownShip {
  readonly id: number;
  readonly specKey: string;
  readonly flown: boolean;
}

/** The equipment keys an AI would fire or counter a missile with. */
const ARMED_KEYS = ["EQ_MISSILE", "EQ_ECM"] as const;

/** (c) The flown ships whose record has missiles and whose view reports missile or ECM equipment. */
function armedAiViolations(
  ships: readonly FlownShip[],
  missilesOf: (specKey: string) => number,
  view: Pick<WorldView, "equipment">,
): readonly string[] {
  const found: string[] = [];
  for (const ship of ships) {
    if (!ship.flown || !(missilesOf(ship.specKey) > 0)) continue;
    for (const key of ARMED_KEYS) {
      if (view.equipment(ship.id, key)) {
        found.push(
          `ship ${String(ship.id)} (${ship.specKey}, missiles ${String(missilesOf(ship.specKey))}) reports ${key}: ${AI_RULE}`,
        );
      }
    }
  }
  return found;
}

/**
 * (d) The view's answer for `EQ_MISSILE` and `EQ_ECM` is not the literal
 * `false`: for each key, the first `return` after its `case` must return
 * `false`; a key with no `case` is reported too (the rule cannot be read).
 */
function viewEquipmentViolations(
  files: readonly SourceFile[],
): readonly string[] {
  const view = files.find((file) => file.path === VIEW_MODULE);
  if (view === undefined) return [`${VIEW_MODULE}: missing: ${AI_RULE}`];
  const cleaned = withoutComments(view.source);
  const found: string[] = [];
  for (const key of ARMED_KEYS) {
    const at = cleaned.search(new RegExp(`case\\s+["'\`]${key}["'\`]\\s*:`));
    if (at < 0) {
      found.push(`${VIEW_MODULE}: no case answers ${key}: ${AI_RULE}`);
      continue;
    }
    const answer = /\breturn\s+([^;]*);/.exec(cleaned.slice(at));
    if (answer?.[1]?.trim() !== "false") {
      const line = cleaned.slice(0, at).split("\n").length;
      found.push(
        `${VIEW_MODULE}:${String(line)}: ${key} is answered "${answer?.[1]?.trim() ?? ""}", not false: ${AI_RULE}`,
      );
    }
  }
  return found;
}

/** A missile or ECM action: a fire or launch of one, or a control call naming one. */
const ACTION_TOKENS = [
  /\b(?:fire|launch)(?:Missiles?|ECM|Ecm)\b/,
  /\bctl\s*\.\s*\w*(?:[Mm]issile|ECM|Ecm)\w*\s*\(/,
];

/** Whether the AI-action scan reads `path`: the AI modules and the ship control. */
function inAiScope(path: string): boolean {
  return path.startsWith(AI_PREFIX) || CONTROL_MODULES.includes(path);
}

/** (e) A missile or ECM action named in the AI or the ship control. */
function aiActionViolations(files: readonly SourceFile[]): readonly string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (!inAiScope(path)) continue;
    withoutComments(source)
      .split("\n")
      .forEach((line, index) => {
        if (ACTION_TOKENS.some((token) => token.test(line))) {
          found.push(`${path}:${String(index + 1)}: ${AI_RULE}`);
        }
      });
  }
  return found;
}

describe("no NPC with missiles reaches an AI that could fire them (plan 23-24, AI-13)", () => {
  const tree = srcTree();

  it("passes on the current tree, with the AI and the control in scope", () => {
    // Vacuity floor: the scope holds the AI modules and the control.
    const aiFiles = tree.filter(
      (file) =>
        file.path.startsWith(AI_PREFIX) || CONTROL_MODULES.includes(file.path),
    );
    expect(aiFiles.length).toBeGreaterThanOrEqual(20);
    expect(aiFiles.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        "src/sim/ai/priority/responses.ts",
        ...CONTROL_MODULES,
      ]),
    );
    expect(tree.map((file) => file.path)).toContain(VIEW_MODULE);
    expect(AI_RULE).toContain("23-24");
    const found = [
      ...viewEquipmentViolations(tree),
      ...aiActionViolations(tree),
    ];
    expect(found, found.join("\n")).toEqual([]);
  });

  it("finds no flown ship with missiles whose view reports missile or ECM equipment (AI on, Lave)", () => {
    // Arrange
    const { ships, missilesOf, view } = flownLave();
    // Vacuity floor: the check reaches flown ships whose record has missiles.
    expect(
      ships.filter((ship) => ship.flown && missilesOf(ship.specKey) > 0).length,
    ).toBeGreaterThan(0);

    // Act
    const found = armedAiViolations(ships, missilesOf, view);

    // Assert
    expect(found, found.join("\n")).toEqual([]);
  });

  it("(c) fails on a view that reports a missile for a flown ship with missiles, naming the todo", () => {
    // Arrange: a view that answers from the record, as a careless port would.
    const ships: readonly FlownShip[] = [
      { id: 101, specKey: "anaconda", flown: true },
      { id: 102, specKey: "anaconda", flown: false },
    ];
    const view: Pick<WorldView, "equipment"> = {
      equipment: (_id, key) => key === "EQ_MISSILE",
    };

    // Act
    const found = armedAiViolations(ships, () => 7, view);

    // Assert: the flown ship only; the inert one cannot fire.
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("101");
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
    expect(found[0]).toContain("23-24");
  });

  it("(c) fails on a view that reports ECM for a flown ship with missiles", () => {
    // Arrange
    const view: Pick<WorldView, "equipment"> = {
      equipment: (_id, key) => key === "EQ_ECM",
    };

    // Act
    const found = armedAiViolations(
      [{ id: 101, specKey: "boa", flown: true }],
      () => 4,
      view,
    );

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("EQ_ECM");
  });

  it("(d) fails when the view answers EQ_MISSILE from the kind's capacity", () => {
    // Arrange
    const source = sourceOf(tree, VIEW_MODULE).replace(
      /case "EQ_ECM":\s*case "EQ_MISSILE":\s*return false;/,
      'case "EQ_ECM":\n        return false;\n        case "EQ_MISSILE":\n          return (shipKindOf(entity)?.missileCapacity ?? 0) > 0;',
    );
    expect(source).not.toBe(sourceOf(tree, VIEW_MODULE));

    // Act
    const found = viewEquipmentViolations(withFile(tree, VIEW_MODULE, source));

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(VIEW_MODULE);
    expect(found[0]).toContain("EQ_MISSILE");
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
  });

  it("(d) fails when the view no longer answers EQ_ECM at all", () => {
    // Arrange
    const source = sourceOf(tree, VIEW_MODULE).replace(/case "EQ_ECM":/, "");
    expect(source).not.toBe(sourceOf(tree, VIEW_MODULE));

    // Act
    const found = viewEquipmentViolations(withFile(tree, VIEW_MODULE, source));

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("EQ_ECM");
  });

  it("(e) fails on a missile or ECM action in the AI, naming the todo and the line", () => {
    const responses = "src/sim/ai/priority/responses.ts";
    for (const line of [
      "ctx.ctl.fireMissile(self, target);",
      "ctx.ctl.fireECM(self);",
      "launchMissile(ctx, target);",
      "ctx.ctl.launchMissiles(self);",
      "ctx.ctl . missileLock(self, target);",
    ]) {
      // Act
      const found = aiActionViolations(
        withFile(tree, responses, `${sourceOf(tree, responses)}\n${line}\n`),
      );

      // Assert
      expect(found, line).toHaveLength(1);
      expect(found[0]).toMatch(/responses\.ts:\d+: /);
      expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
    }
  });

  it("(e) fails on a missile action added to the ship control", () => {
    // Arrange
    const control = "src/sim/world/control.ts";
    const source = `${sourceOf(tree, control)}\ninterface Probe {\n  fireMissile(id: number, target: number): void;\n}\n`;

    // Act
    const found = aiActionViolations(withFile(tree, control, source));

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(control);
  });

  it("(e) passes on the action named in a comment, on event names the AI receives, and outside the scope", () => {
    const responses = "src/sim/ai/priority/responses.ts";
    const commented = withFile(
      tree,
      responses,
      `${sourceOf(tree, responses)}\n// this.fireECM(); ctx.ctl.fireMissile(self)\nconst event = "shipFiredMissile";\n`,
    );
    expect(aiActionViolations(commented)).toEqual([]);
    const player = withFile(
      tree,
      "src/sim/player/outfitting.ts",
      `${sourceOf(tree, "src/sim/player/outfitting.ts")}\nfireMissile(profile);\n`,
    );
    expect(aiActionViolations(player)).toEqual([]);
  });
});

// --- The supplies side (plan 23.1-07; D-29, FIDELITY E-341) ---

const POPULATION_PREFIX = "src/sim/world/population/";

const D29_RULE =
  `an NPC holds a missile count while damageAssessment still counts the missile term as satisfied ` +
  `(D-29, FIDELITY E-341; plan 23.1-07): port the term from the load (OOJSShip.m:3779-3782) and retire ` +
  `D29_MISSILE_TERM in ${VIEW_MODULE} with this case; ${RULE}`;

/** The view's D-29 missile term, the constant 0. */
const D29_TERM = /\bconst\s+D29_MISSILE_TERM\s*=\s*0\s*;/;

/** A declared member whose name holds `missile`: `missiles: number;`, `readonly missileCount?: number`. */
const MISSILE_COUNT_DECLARATION = /^\s*(?:readonly\s+)?\w*[Mm]issile\w*\??\s*:/;

/** Whether (f) reads `path` for a declared count: the entity module and the spawn drafts. */
function inSpawnScope(path: string): boolean {
  return path === ENTITY_MODULE || path.startsWith(POPULATION_PREFIX);
}

/** Whether the view still answers the missile term with the D-29 constant. */
function d29TermStands(files: readonly SourceFile[]): boolean {
  const view = files.find((file) => file.path === VIEW_MODULE);
  return view !== undefined && D29_TERM.test(withoutComments(view.source));
}

/** (f) A missile count declared for an NPC while the D-29 term stands. */
function missileTermViolations(
  files: readonly SourceFile[],
): readonly string[] {
  if (!d29TermStands(files)) return [];
  const found: string[] = [];
  for (const { path, source } of files) {
    if (!inSpawnScope(path)) continue;
    const lines = withoutComments(source).split("\n");
    // The typed load of plan 34-03 is exempt, as in (b): nothing fills it.
    const exempt =
      path === ENTITY_MODULE ? allowedMemberLines(lines) : new Set<number>();
    // The reserved stream tag of plan 34-06 is exempt too: a tag is no load.
    const tag = streamTagLine(path, lines);
    lines.forEach((line, index) => {
      if (index === tag) return;
      if (MISSILE_COUNT_DECLARATION.test(line) && !exempt.has(index)) {
        found.push(`${path}:${String(index + 1)}: ${D29_RULE}`);
      }
    });
  }
  return found;
}

describe("the D-29 missile term holds only while no NPC carries a missile count (plan 23.1-07)", () => {
  const tree = srcTree();

  it("passes on the current tree, where the view answers the term with the D-29 constant", () => {
    // Vacuity floor: the term is found (a rename would silence the case), and
    // the scope holds the entity and the spawn drafts.
    expect(
      d29TermStands(tree),
      `${VIEW_MODULE} no longer declares D29_MISSILE_TERM = 0: if missiles are ported, retire case (f) and E-341 with the todo; otherwise update this guard`,
    ).toBe(true);
    const scoped = tree.filter((file) => inSpawnScope(file.path));
    expect(scoped.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        ENTITY_MODULE,
        "src/sim/world/population/spawn.ts",
        "src/sim/world/population/pirates.ts",
      ]),
    );
    const found = missileTermViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("(f) fails on a missile count in the entity's SpawnInit, naming the todo, D-29 and E-341", () => {
    // Arrange
    const source = sourceOf(tree, ENTITY_MODULE).replace(
      /export interface SpawnInit \{/,
      "export interface SpawnInit {\n  missileCount?: number;",
    );
    expect(source).not.toBe(sourceOf(tree, ENTITY_MODULE));

    // Act
    const found = missileTermViolations(withFile(tree, ENTITY_MODULE, source));

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/entity\.ts:\d+: /);
    expect(found[0]).toContain("2026-11-25-missiles-and-ecm");
    expect(found[0]).toContain("D-29");
    expect(found[0]).toContain("E-341");
  });

  it("(f) fails on a second copy of a typed member of the entity: each is allowed once", () => {
    for (const member of ENTITY_MEMBERS_ALLOWED) {
      // Arrange
      const source = `${sourceOf(tree, ENTITY_MODULE)}\ninterface Probe {\n  ${member}\n}\n`;

      // Act
      const found = missileTermViolations(
        withFile(tree, ENTITY_MODULE, source),
      );

      // Assert
      expect(found, member).toHaveLength(1);
      expect(found[0]).toMatch(/entity\.ts:\d+: /);
      expect(found[0]).toContain("D-29");
    }
  });

  it("(f) fails on a next launch tick of another type in the entity", () => {
    for (const member of [
      "nextMissileTick: number | null;",
      "nextMissileTick?: string;",
      "readonly nextMissileTick: number;",
    ]) {
      // Arrange
      const source = `${sourceOf(tree, ENTITY_MODULE)}\ninterface Probe {\n  ${member}\n}\n`;

      // Act
      const found = missileTermViolations(
        withFile(tree, ENTITY_MODULE, source),
      );

      // Assert
      expect(found, member).toHaveLength(1);
      expect(found[0]).toMatch(/entity\.ts:\d+: /);
      expect(found[0]).toContain("D-29");
    }
  });

  it("(f) fails on a missile load in a spawn draft", () => {
    // Arrange
    const pirates = "src/sim/world/population/pirates.ts";
    const source = `${sourceOf(tree, pirates)}\ninterface Probe {\n  readonly missiles: number;\n}\n`;

    // Act
    const found = missileTermViolations(withFile(tree, pirates, source));

    // Assert
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(pirates);
  });

  it("(f) accepts the reserved stream tag once in the tags' module, and nothing else of its shape (plan 34-06)", () => {
    for (const [path, line] of [
      [STREAM_TAGS_MODULE, `export const again = {\n  ${STREAM_TAG_LINE}\n};`],
      [STREAM_TAGS_MODULE, "export const other = {\n  missiles: 16,\n};"],
      [STREAM_TAGS_MODULE, "interface Draft {\n  missileCount: number;\n}"],
      [
        "src/sim/world/population/pirates.ts",
        `export const copy = {\n  ${STREAM_TAG_LINE}\n};`,
      ],
    ] as const) {
      // Act
      const found = missileTermViolations(
        withFile(tree, path, `${sourceOf(tree, path)}\n${line}\n`),
      );

      // Assert
      expect(found, `${path}: ${line}`).toHaveLength(1);
      expect(found[0]).toContain(path);
      expect(found[0]).toContain("D-29");
    }
  });

  it("(f) passes once the term is ported from the load, and on a count named only in a comment", () => {
    // Arrange: the count is declared and the constant is gone.
    const entity = sourceOf(tree, ENTITY_MODULE).replace(
      /export interface SpawnInit \{/,
      "export interface SpawnInit {\n  missiles?: number;",
    );
    const view = sourceOf(tree, VIEW_MODULE).replace(
      D29_TERM,
      "const MISSILE_TERM_PORTED = 1;",
    );
    expect(view).not.toBe(sourceOf(tree, VIEW_MODULE));
    const ported = withFile(
      withFile(tree, ENTITY_MODULE, entity),
      VIEW_MODULE,
      view,
    );
    const commented = withFile(
      tree,
      ENTITY_MODULE,
      `${sourceOf(tree, ENTITY_MODULE)}\n// missiles: number; stays out until CBT-19\n`,
    );

    // Act / Assert
    expect(missileTermViolations(ported)).toEqual([]);
    expect(missileTermViolations(commented)).toEqual([]);
  });
});

/**
 * Lave populated with traffic and the AI flag on, from the committed catalogue
 * and the compiled AI tables (the session's own builders), with the view the
 * AI reads, its kind facts present.
 */
function flownLave(): {
  readonly ships: readonly FlownShip[];
  readonly missilesOf: (specKey: string) => number;
  readonly view: WorldView;
} {
  const lave = laveFixture();
  const catalogue = JSON.parse(
    readFileSync(
      join(REPO_ROOT, "src/content/generated/ships-npc.json"),
      "utf8",
    ),
  ) as NpcShip[];
  const content = trafficContent(catalogue, {
    autoAi: AutoAiMapSchema.parse(
      JSON.parse(
        readFileSync(
          join(REPO_ROOT, "src/content/generated/auto-ai-map.json"),
          "utf8",
        ),
      ) as unknown,
    ),
    roleCategories: RoleCategoriesSchema.parse(
      JSON.parse(
        readFileSync(
          join(REPO_ROOT, "src/content/generated/role-categories.json"),
          "utf8",
        ),
      ) as unknown,
    ),
  });
  const ai = content.ai;
  if (ai === undefined) throw new Error("no AI content");
  const galaxy = galaxySystems(0);
  const world = createWorld(0x2b4e037c);
  createSystemPopulate(
    () => content,
    () => lave.layout,
    () => lave.system,
    () => galaxy,
    () => true,
  )(world, { traffic: true });
  const system = aiSystemFactsFor(lave.system, {
    galaxy,
    commodities: commoditiesFixture(),
    roleCategories: ai.roleCategories,
    shipKinds: ai.shipKinds,
  });
  const view = createWorldView(
    world,
    initFlightState(lave.layout),
    lave.layout,
    0,
    undefined,
    { system },
  );
  // The test reads the record's missiles: tests are outside the guard's scope.
  const missiles = new Map(catalogue.map((ship) => [ship.key, ship.missiles]));
  return {
    ships: world.store.live.map((ship) => ({
      id: ship.id,
      specKey: ship.specKey,
      flown: ship.ai !== null,
    })),
    missilesOf: (specKey) => missiles.get(specKey) ?? 0,
    view,
  };
}
