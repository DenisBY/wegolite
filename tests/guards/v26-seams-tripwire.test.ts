// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the v2.6 seams with no producer and no reader (Phase 34, plan
 * 34-06; FOUND-23, T-34-16).
 *
 * Phase 34 creates the data shape of milestone v2.6 once: the fields of world
 * snapshot 7, the player's missile, lock and target-memory state, one packed
 * AI key, one event name, one tree id, four stateless RNG purposes, two
 * population tags and the missile content. Nothing plays differently, because
 * nothing writes or reads any of it yet. Each seam is incomplete until its
 * phase adds the rest, so over the comment-stripped `src` tree this guard
 * fails, naming the phase that owes the work, on
 *
 * - (a) the event name `shipHitByECM`, a handler's key or a posted name,
 *   outside `src/sim/ai/types.ts` and `src/sim/ai/priority/handlers.ts`, whose
 *   missile set answers it, once (plan 35-12); the post is Phase 37's;
 * - (b) `MISSILE_TREE_ID` outside `src/sim/ai/priority/trees.ts` and
 *   `src/sim/ai/priority.ts`, whose `createMissileAi` builds the record of a
 *   launched missile (plan 35-02) (Phase 35);
 * - (c) `launchAdjust` or `setLaunchAdjust` outside
 *   `src/sim/ai/priority/state.ts` and its two readers,
 *   `src/sim/ai/priority/conditions-missile.ts` and
 *   `src/sim/ai/priority/configurations-missile.ts`, which also clears it, and
 *   its one writer, `src/sim/world/missile-launch.ts` (plan 35-09) (Phase 35);
 * - (d) an object literal with the kind `"missile"` under `src/sim/` outside
 *   `src/sim/world/ids.ts`, where the kind is declared, and
 *   `src/sim/world/missile-launch.ts`, the one place that spawns a missile
 *   (plan 35-02) (Phase 35);
 * - (e) `ecmBlasts`, read or written, outside the four world modules
 *   (`WORLD_CODEC`: `world.ts`, `serialize.ts`, `snapshot.ts` and
 *   `sanitize.ts` of `src/sim/world/`) (Phase 37);
 * - (f) a member of the player's combat state outside
 *   `src/sim/combat/state.ts`: `missileStatus`, `activePylon` and
 *   `pylonTargets` (Phase 36), `ecmTicksLeft` (Phase 37), `injectorsOn`
 *   (Phase 39), `targetMemory` (Phase 40);
 * - (g) `ecmDueTick` or `setEcmDueTick`, the AI's or the station's, read or
 *   written, outside `src/sim/ai/priority/state.ts` and the four world modules
 *   (Phase 38);
 * - (h) a `forkSeed(` call whose argument list, read to its balancing
 *   parenthesis, holds `"ecmfit"`, `"missilefit"`, `"missilelaunch"` or
 *   `"ecmproof"`, outside `src/sim/rng.ts` (Phase 38; `ecmproof`, Phase 35, is
 *   also allowed in its one consumer, `src/sim/world/ecm-proof.ts`, plan
 *   35-12);
 * - (i) the population tag `"missiles"` or `"ecm"`, in quotes: in the arguments
 *   of a draw or a stream (`next`, `nextU32` and every name that ends in
 *   `stream`: `stream`, `populationStream`, `repopStream`) in any file, and
 *   anywhere else under `src/sim/world/` outside the four world modules, where
 *   `"missiles"` is also the key of the entity's field (Phase 38);
 * - (j) the entity's `nextMissileTick` or `hasEcm` outside
 *   `src/sim/world/entity.ts` and the four world modules (Phase 38). `hasEcm`
 *   is also a fact of the ship and hull records: `src/content/` is out of
 *   scope for it, and the eight lines that carry the name today
 *   (`HAS_ECM_LINES`: four in `threat.ts`, two in `view-impl.ts`, one each in
 *   `stats.ts` and `sim.ts`) are listed exactly, each once, so a ninth line
 *   fails;
 * - (k) the missile catalogue and the new NPC record fields outside
 *   `src/content/`: `ships-missiles`, `ships-missile-hulls`,
 *   `loadMissileCatalogue` and `loadMissileHulls`, also allowed in their one
 *   importer, `src/app/session/start-session.ts` (plan 35-06) (Phase 35),
 *   `missileLaunchPosition` (Phase 35, AI-06: also allowed in its two readers,
 *   `src/sim/npc/stats.ts` and `src/sim/world/missile-launch.ts`, plan 35-02)
 *   and a property `exhaust` (Phase 41);
 * - (l) the packed key `msl` itself outside `src/sim/ai/priority/state.ts` and
 *   `src/sim/ai/types.ts`, which holds the rule that leaves it out at its
 *   defaults: a write by the key would pass (c) and (g) (Phases 35 and 38).
 *
 * A read counts in both spellings, `ship.hasEcm` and `const { hasEcm } = ship`,
 * and every pattern reads the whole file, so either may stand over several
 * lines.
 *
 * A phase that adds a producer or a reader removes or narrows its rule in the
 * same commit, with the work the rule's message asks for, as the v2.5 guard
 * was narrowed home by home (`tests/guards/v25-seams-tripwire.test.ts`).
 *
 * No rule watches the item key `EQ_HARDENED_MISSILE`: the save accepts it from
 * plan 34-09 on (D-13).
 *
 * It keys on spelling, so it is green on the current tree and each rule has a
 * synthetic input that fails. It is a tripwire, not a proof: a consumer that
 * builds a name from a variable, or reaches a member through an alias, is not
 * seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  bracedProperty,
  callSites,
  lineOf,
  listSrcFiles,
  matchLines,
  withoutComments,
} from "./source-scan.js";

const REPO_ROOT = process.cwd();

const EVENT_HOME = "src/sim/ai/types.ts";
/** Holds the missile's handler set, the one that answers a pulse (plan 35-12). */
const EVENT_HANDLERS = "src/sim/ai/priority/handlers.ts";
const TREE_HOME = "src/sim/ai/priority/trees.ts";
/** Builds the record of a launched missile (`createMissileAi`, plan 35-02). */
const TREE_BUILDER = "src/sim/ai/priority.ts";
const AI_STATE = "src/sim/ai/priority/state.ts";
/** The reader of the launch adjust, and the one that clears it (plan 35-09). */
const ADJUST_CONDITION = "src/sim/ai/priority/conditions-missile.ts";
const ADJUST_CONFIGURATION = "src/sim/ai/priority/configurations-missile.ts";
/** The one place that spawns a missile (plan 35-02) and sets its launch adjust (plan 35-09). */
const LAUNCH_HOME = "src/sim/world/missile-launch.ts";
/** Every file that may name the launch adjust. */
const ADJUST_HOMES: readonly string[] = [
  AI_STATE,
  ADJUST_CONDITION,
  ADJUST_CONFIGURATION,
  LAUNCH_HOME,
];
/** The packed state and the rule that leaves the key out at its defaults. */
const MSL_HOMES: readonly string[] = [AI_STATE, EVENT_HOME];
const KIND_HOME = "src/sim/world/ids.ts";
/** Carries a kind's launch position into the simulation (plan 35-02). */
const FLIGHT_TABLE = "src/sim/npc/stats.ts";
const ENTITY_MODULE = "src/sim/world/entity.ts";
const PLAYER_STATE = "src/sim/combat/state.ts";
const RNG = "src/sim/rng.ts";
/** The one consumer of the purpose "ecmproof" (plan 35-12). */
const ECMPROOF_HOME = "src/sim/world/ecm-proof.ts";
/** The one importer of the missile loaders, behind the traffic flag (plan 35-06). */
const CATALOGUE_HOME = "src/app/session/start-session.ts";
const TAGS_HOME = "src/sim/world/population/streams.ts";
const SIM_PREFIX = "src/sim/";
const WORLD_PREFIX = "src/sim/world/";
const CONTENT_PREFIX = "src/content/";

/** The four world modules that carry a v7 field: spawn gate, hash, snapshot and sanitizer. */
const WORLD_CODEC: readonly string[] = [
  "src/sim/world/world.ts",
  "src/sim/world/serialize.ts",
  "src/sim/world/snapshot.ts",
  "src/sim/world/sanitize.ts",
];

const RETIRE =
  "the phase that adds the producer or the reader removes or narrows this rule in the same commit (tests/guards/v26-seams-tripwire.test.ts)";

const EVENT_RULE = `(a) the event name "shipHitByECM" is used outside ${EVENT_HOME} and ${EVENT_HANDLERS}: Phase 35 (AI-06) answers it in the missile's handler set alone, with responseComponent_missile_shipHitByECM (oolite-priorityai.js:4967, :5669), and Phase 37 (CBT-10) owes the post from each pulse of a blast (OOECMBlastEntity.m:75-88); the name has no post before it; ${RETIRE}`;
const TREE_RULE = `(b) MISSILE_TREE_ID is used outside ${TREE_HOME} and ${TREE_BUILDER}, whose createMissileAi gives a launched missile its record: Phase 35 (AI-06) ports oolite-missileAI.js under the id there, and only a launched missile flies the tree; a further use would be a second way to a missile's record or a question that belongs to the entity's kind; ${RETIRE}`;
const LAUNCH_ADJUST_RULE = `(c) launchAdjust or setLaunchAdjust is used outside ${ADJUST_HOMES.join(", ")}: Phase 35 (AI-06) sets it at the missile's launch alone (oolite-missileAI.js:42-45), reads it in conditionMissileNeedsLaunchEvasion and clears it in configurationMissileAdjustLaunch (oolite-priorityai.js:4373); the first think comes one move after the launch, so a second writer there would read another cosine; ${RETIRE}`;
const MISSILE_KIND_RULE = `(d) an object literal with the kind "missile" under ${SIM_PREFIX} outside ${KIND_HOME} and ${LAUNCH_HOME}, the one place that spawns a missile: Phase 35 (AI-06, CBT-22) owes the missile's flight, blast and kill path, and a verdict for every site of 34-PHASE35-TABLES.md section 1; a second spawn path would pass by the launch's checks; ${RETIRE}`;
const ECM_BLASTS_RULE = `(e) ecmBlasts is read or written outside the four world modules (${WORLD_CODEC.join(", ")}): Phase 37 (CBT-10) owes the producer and the pulse step of World.ecmBlasts. At the bound of the list the launch point refuses a new blast at MAX_ECM_BLASTS and reports it, never the sanitizer, which only cuts a forged list; a spent blast is removed in the tick of its last pulse, because an entry with 0 pulses left is not legal state; and the guard tests/guards/world-record-repair.test.ts sees a push and an assignment, not a write through an index or an alias; ${RETIRE}`;
const ECM_DUE_RULE = `(g) ecmDueTick or setEcmDueTick is read or written outside ${AI_STATE} and the four world modules (${WORLD_CODEC.join(", ")}): Phase 38 (AI-18) owes the reaction delay of a ship's and of the station's E.C.M. with its writer and its reader together; on the station an absent tick means that no timer runs and 0 is a value; ${RETIRE}`;
const ECMPROOF_RULE = `(h) forkSeed is called with the v2.6 purpose "ecmproof" outside ${RNG} and ${ECMPROOF_HOME}, its one consumer: Phase 35 (CBT-22) draws the hardened missile's answer to a pulse there (_ecmProofMissileResponse, oolite-missileAI.js:88-105); a second consumer would draw the same number for another question; ${RETIRE}`;
const NPC_PURPOSE_RULE = `(h) forkSeed is called with a reserved v2.6 purpose ("ecmfit", "missilefit" or "missilelaunch") outside ${RNG}: Phase 38 (CBT-26, AI-18) owes the E.C.M. fitting roll (ShipEntity.m:336), the type of each missile of a load (ShipEntity.m:3433-3487) and the launch roll with its pick (ShipEntity.m:10521-10532, :10598-10601), each as its purpose's one consumer, named in the purpose doc of ${RNG}; ${RETIRE}`;
const TAG_RULE = `(i) the reserved population tag "missiles" or "ecm" is used (${TAGS_HOME}): Phase 38 (CBT-26) owes the populator's _setMissiles (oolite-populator.js:2301-2319) and its E.C.M. awards with the comparison against the recorded population (34-PHASE35-TABLES.md section 3); ${RETIRE}`;
const ENTITY_FIELD_RULE = `(j) the entity's nextMissileTick or hasEcm is used outside ${ENTITY_MODULE} and the four world modules (${WORLD_CODEC.join(", ")}): Phase 38 (CBT-26, AI-18) owes the first load, the launch rule and the E.C.M. fitting together, and retires tests/guards/npc-missiles-tripwire.test.ts with D29_MISSILE_TERM in the same change. The name hasEcm is also a fact of the threat assessment on exactly the lines of HAS_ECM_LINES; a further line there, or one in another file, is a new reader; ${RETIRE}`;
const CATALOGUE_RULE = `(k) the missile catalogue (ships-missiles, ships-missile-hulls, loadMissileCatalogue or loadMissileHulls) is used outside ${CONTENT_PREFIX} and ${CATALOGUE_HOME}: Phase 35 (AI-06) loads it there, lazily and behind the traffic flag (D-14), with both chunk names, ships-missiles and ships-missile-hulls, in the lazy-chunk pattern of tests/e2e/budget.spec.ts; a further importer would be a second load path, which that spec may not see; ${RETIRE}`;
const LAUNCH_POSITION_RULE = `(k) the NPC record field missileLaunchPosition is used outside ${CONTENT_PREFIX}, ${FLIGHT_TABLE} and ${LAUNCH_HOME}: Phase 35 (AI-06) computes the launch point of every missile in missileLaunchPose alone (ShipEntity.m:10534-10556), so a further reader would be a second launch point; ${RETIRE}`;
const EXHAUST_RULE = `(k) a property exhaust is used outside ${CONTENT_PREFIX}: Phase 41 (WORLD-31) owes the exhaust plumes within the draw-call and frame-time budgets, with the lazy load of the exhaust texture (D-14); ${RETIRE}`;
const MSL_RULE = `(l) the packed AI key msl is used outside ${MSL_HOMES.join(" and ")}: Phase 35 (AI-06) owes the writer and the reader of its launch adjust, and Phase 38 (AI-18) those of its E.C.M. tick, all through the accessors of ${AI_STATE} (rules c and g), never through the key; ${RETIRE}`;

/** (f) What each member of the player's combat state waits for. */
const PLAYER_MEMBER_RULES: Readonly<Record<string, string>> = {
  missileStatus: `(f) the player's missileStatus is used outside ${PLAYER_STATE}: Phase 36 (CBT-09, CBT-23) owes the arming, the lock and the rack on the HUD; ${RETIRE}`,
  activePylon: `(f) the player's activePylon is used outside ${PLAYER_STATE}: Phase 36 (CBT-09) owes the pylon selection, and with its first writer the FIDELITY.md row "cleared at docking, Oolite keeps it", because dockReset (plan 34-05) clears the member so that a docked session equals its reload; ${RETIRE}`,
  pylonTargets: `(f) the player's pylonTargets is used outside ${PLAYER_STATE}: Phase 36 (CBT-09) owes the lock of a missile, and drops a target that leaves the world in flight, as updateIdentTarget does for the ident; Phase 40 (CBT-27) owes a target per pylon; ${RETIRE}`,
  ecmTicksLeft: `(f) the player's ecmTicksLeft is used outside ${PLAYER_STATE}: Phase 37 (CBT-10) owes the player's E.C.M., and with its first writer the FIDELITY.md row "cleared at docking, Oolite keeps it" (Oolite lets a running E.C.M. run out), because dockReset (plan 34-05) clears the member so that a docked session equals its reload; ${RETIRE}`,
  injectorsOn: `(f) the player's injectorsOn is used outside ${PLAYER_STATE}: Phase 39 (CBT-21) owes the fuel injectors, and also clears the member at the death of the player, as Oolite does (afterburner_engaged = NO, PlayerEntity.m:6199); killPlayer leaves it alone today; ${RETIRE}`,
  targetMemory: `(f) the player's targetMemory is used outside ${PLAYER_STATE}: Phase 40 (CBT-29) owes the Target System Memory Expansion, and skips or drops a remembered target that left the world; ${RETIRE}`,
};

/** The file lists, as predicates over a repo-relative path. */
const outside =
  (...homes: readonly string[]) =>
  (path: string): boolean =>
    !homes.includes(path);
const outsideContent = (path: string): boolean =>
  !path.startsWith(CONTENT_PREFIX);

/** A rule over the comment-stripped text of a file the rule watches. */
interface TokenRule {
  readonly watches: (path: string) => boolean;
  /** Global: a violation per line on which a match starts. */
  readonly token: RegExp;
  readonly rule: string;
}

/** A whole-word name: a member access, a destructuring, a key and a call alike. */
const word = (names: string): RegExp => new RegExp(`\\b(?:${names})\\b`, "g");

/** A property `exhaust`: a member access, a bracket access, a key, or the name in a brace list. */
const EXHAUST_PROPERTY = new RegExp(
  /\.\s*exhaust\b|\[\s*["'`]exhaust["'`]\s*\]|(?<![\w$.-])exhaust\??\s*:/
    .source + `|${bracedProperty("exhaust")}`,
  "g",
);

const TOKEN_RULES: readonly TokenRule[] = [
  {
    watches: outside(EVENT_HOME, EVENT_HANDLERS),
    token: word("shipHitByECM"),
    rule: EVENT_RULE,
  },
  {
    watches: outside(TREE_HOME, TREE_BUILDER),
    token: word("MISSILE_TREE_ID"),
    rule: TREE_RULE,
  },
  {
    watches: outside(...ADJUST_HOMES),
    token: word("launchAdjust|setLaunchAdjust"),
    rule: LAUNCH_ADJUST_RULE,
  },
  {
    watches: (path) =>
      path.startsWith(SIM_PREFIX) && outside(KIND_HOME, LAUNCH_HOME)(path),
    token: /\bkind\b["'`]?\??\s*:\s*["'`]missile["'`]/g,
    rule: MISSILE_KIND_RULE,
  },
  {
    watches: outside(...WORLD_CODEC),
    token: word("ecmBlasts"),
    rule: ECM_BLASTS_RULE,
  },
  ...Object.entries(PLAYER_MEMBER_RULES).map(([member, rule]): TokenRule => ({
    watches: outside(PLAYER_STATE),
    token: word(member),
    rule,
  })),
  {
    watches: outside(AI_STATE, ...WORLD_CODEC),
    token: word("ecmDueTick|setEcmDueTick"),
    rule: ECM_DUE_RULE,
  },
  {
    watches: outside(ENTITY_MODULE, ...WORLD_CODEC),
    token: word("nextMissileTick"),
    rule: ENTITY_FIELD_RULE,
  },
  {
    watches: (path) => outsideContent(path) && outside(CATALOGUE_HOME)(path),
    token:
      /ships-missiles|ships-missile-hulls|\b(?:loadMissileCatalogue|loadMissileHulls)\b/g,
    rule: CATALOGUE_RULE,
  },
  {
    watches: (path) =>
      outsideContent(path) && outside(FLIGHT_TABLE, LAUNCH_HOME)(path),
    token: word("missileLaunchPosition"),
    rule: LAUNCH_POSITION_RULE,
  },
  { watches: outsideContent, token: EXHAUST_PROPERTY, rule: EXHAUST_RULE },
  { watches: outside(...MSL_HOMES), token: word("msl"), rule: MSL_RULE },
];

/** (j) Where a line with `hasEcm` is watched: outside the entity, its codec and the content. */
const watchesHasEcm = (path: string): boolean =>
  outside(ENTITY_MODULE, ...WORLD_CODEC)(path) && outsideContent(path);
const HAS_ECM = word("hasEcm");

/**
 * (j) The eight lines that carry `hasEcm` today as a fact of the threat
 * assessment, not as the entity's fitting, as whole trimmed lines per file.
 * Each exempts its first exact copy in its file; a second copy, a changed line
 * and a line in any other file fail.
 */
const HAS_ECM_LINES: Readonly<Record<string, readonly string[]>> = {
  "src/sim/world/threat.ts": [
    "readonly hasEcm: boolean;",
    "if (hull.hasEcm) {",
    "hasEcm: true,",
    "hasEcm: false,",
  ],
  "src/sim/world/view-impl.ts": ["hasEcm: false,", "hasEcm: threat.hasEcm,"],
  "src/sim/npc/stats.ts": ["readonly hasEcm: boolean;"],
  "src/sim/sim.ts": ['hasEcm: equipment?.has("EQ_ECM") ?? false,'],
};

const ECMPROOF_PURPOSE = /["'`]ecmproof["'`]/;
const NPC_PURPOSE = /["'`](?:ecmfit|missilefit|missilelaunch)["'`]/;

/** (i) The functions that take a population tag: a draw, or a stream by any name. */
const TAG_CALLEES = "next|nextU32|\\w*[sS]tream";
const RESERVED_TAG = /["'`](?:missiles|ecm)["'`]/g;

/**
 * (i) Where a reserved tag is watched outside those calls too: the world, where
 * the population lives. Elsewhere the same text is another thing, such as the
 * player's rack `profile["missiles"]`.
 */
const watchesBareTag = (path: string): boolean =>
  path.startsWith(WORLD_PREFIX) && outside(...WORLD_CODEC)(path);

/** (i) The lines of `code` that hold a reserved tag, each once. */
function reservedTagLines(path: string, code: string): readonly number[] {
  if (watchesBareTag(path)) return matchLines(code, RESERVED_TAG);
  const lines = callSites(code, TAG_CALLEES).flatMap(({ argsOffset, args }) =>
    [...args.matchAll(RESERVED_TAG)].map((tag) =>
      lineOf(code, argsOffset + tag.index),
    ),
  );
  return [...new Set(lines)];
}

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

interface SeamScan {
  /** `<path>:<line>: <rule>` per violation. */
  readonly violations: readonly string[];
  /** `<path>:<line>` per exempted `hasEcm` line of `HAS_ECM_LINES`. */
  readonly exemptHasEcm: readonly string[];
}

/** The indexes of the lines of `path` that `HAS_ECM_LINES` exempts. */
function exemptHasEcmLines(
  path: string,
  lines: readonly string[],
): ReadonlySet<number> {
  const exempt = new Set<number>();
  for (const allowed of HAS_ECM_LINES[path] ?? []) {
    const index = lines.findIndex(
      (line, at) => !exempt.has(at) && line.trim() === allowed,
    );
    if (index >= 0) exempt.add(index);
  }
  return exempt;
}

/** The violations and the exempted `hasEcm` lines over `files`. */
function seamScan(files: readonly SourceFile[]): SeamScan {
  const violations: string[] = [];
  const exemptHasEcm: string[] = [];
  for (const { path, source } of files) {
    const code = withoutComments(source);
    for (const { watches, token, rule } of TOKEN_RULES) {
      if (!watches(path)) continue;
      for (const line of matchLines(code, token)) {
        violations.push(`${path}:${String(line)}: ${rule}`);
      }
    }
    if (watchesHasEcm(path)) {
      const exempt = exemptHasEcmLines(path, code.split("\n"));
      for (const line of matchLines(code, HAS_ECM)) {
        const at = `${path}:${String(line)}`;
        if (exempt.has(line - 1)) exemptHasEcm.push(at);
        else violations.push(`${at}: ${ENTITY_FIELD_RULE}`);
      }
    }
    for (const line of reservedTagLines(path, code)) {
      violations.push(`${path}:${String(line)}: ${TAG_RULE}`);
    }
    if (path === RNG) continue;
    for (const { offset, args } of callSites(code, "forkSeed")) {
      const at = `${path}:${String(lineOf(code, offset))}`;
      if (path !== ECMPROOF_HOME && ECMPROOF_PURPOSE.test(args))
        violations.push(`${at}: ${ECMPROOF_RULE}`);
      if (NPC_PURPOSE.test(args)) violations.push(`${at}: ${NPC_PURPOSE_RULE}`);
    }
  }
  return { violations, exemptHasEcm };
}

/** The violations over `files`, as `<path>:<line>: <rule>`. */
function seamViolations(files: readonly SourceFile[]): readonly string[] {
  return seamScan(files).violations;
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

/** A new file in the session layer, which no rule exempts. */
const PROBE = "src/app/session/missile-probe.ts";

/** The violations of a tree with a new file `path` that holds `lines`. */
function violationsOf(
  tree: readonly SourceFile[],
  path: string,
  lines: readonly string[],
): readonly string[] {
  return seamViolations(withFile(tree, path, [...lines, ""].join("\n")));
}

describe("the v2.6 seams wait for their producers and readers (tripwire, plan 34-06)", () => {
  const tree = srcTree();

  it("should pass on the current tree, and the tree holds what the guard reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const paths = tree.map((file) => file.path);
    for (const path of [
      EVENT_HOME,
      EVENT_HANDLERS,
      TREE_HOME,
      TREE_BUILDER,
      ...ADJUST_HOMES,
      KIND_HOME,
      LAUNCH_HOME,
      FLIGHT_TABLE,
      ENTITY_MODULE,
      PLAYER_STATE,
      RNG,
      ECMPROOF_HOME,
      TAGS_HOME,
      CATALOGUE_HOME,
      ...WORLD_CODEC,
      ...Object.keys(HAS_ECM_LINES),
    ]) {
      expect(paths).toContain(path);
    }
    // The scan sees the existing forkSeed calls (rule h is not vacuous).
    const calls = tree.flatMap((file) =>
      callSites(withoutComments(file.source), "forkSeed"),
    );
    expect(calls.length).toBeGreaterThanOrEqual(10);

    const found = seamViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("should find every seam in its home, so a renamed seam cannot pass in silence", () => {
    const homeHolds = (path: string, token: RegExp): boolean =>
      token.test(withoutComments(sourceOf(tree, path)));
    expect(homeHolds(EVENT_HOME, /"shipHitByECM"/)).toBe(true);
    expect(
      homeHolds(EVENT_HANDLERS, /\bshipHitByECM: "missile_shipHitByECM"/),
    ).toBe(true);
    expect(homeHolds(ECMPROOF_HOME, /\bforkSeed\([^)]*"ecmproof"\)/)).toBe(
      true,
    );
    expect(homeHolds(TREE_HOME, /\bMISSILE_TREE_ID = "missile"/)).toBe(true);
    expect(homeHolds(TREE_BUILDER, /\bMISSILE_TREE_ID\b/)).toBe(true);
    expect(homeHolds(AI_STATE, /\bsetLaunchAdjust\b/)).toBe(true);
    expect(homeHolds(ADJUST_CONDITION, /\blaunchAdjust\(/)).toBe(true);
    expect(
      homeHolds(ADJUST_CONFIGURATION, /\bsetLaunchAdjust\(ctx\.ai, false\)/),
    ).toBe(true);
    expect(homeHolds(LAUNCH_HOME, /\bsetLaunchAdjust\(ai, true\)/)).toBe(true);
    expect(homeHolds(AI_STATE, /\bsetEcmDueTick\b/)).toBe(true);
    for (const path of MSL_HOMES) {
      expect(homeHolds(path, /"msl"/), path).toBe(true);
    }
    expect(homeHolds(KIND_HOME, /"missile"/)).toBe(true);
    expect(homeHolds(LAUNCH_HOME, /\bkind: "missile"/)).toBe(true);
    for (const path of [FLIGHT_TABLE, LAUNCH_HOME]) {
      expect(homeHolds(path, /\bmissileLaunchPosition\b/), path).toBe(true);
    }
    expect(homeHolds(CATALOGUE_HOME, /\bloadMissileCatalogue\b/)).toBe(true);
    expect(homeHolds(CATALOGUE_HOME, /\bloadMissileHulls\b/)).toBe(true);
    expect(homeHolds(ENTITY_MODULE, /\bnextMissileTick\b/)).toBe(true);
    expect(homeHolds(ENTITY_MODULE, /\bhasEcm\b/)).toBe(true);
    for (const member of Object.keys(PLAYER_MEMBER_RULES)) {
      expect(homeHolds(PLAYER_STATE, word(member)), member).toBe(true);
    }
    for (const path of WORLD_CODEC) {
      expect(homeHolds(path, /\becmBlasts\b/), path).toBe(true);
      expect(homeHolds(path, /\becmDueTick\b/), path).toBe(true);
    }
    for (const purpose of [
      "ecmfit",
      "missilefit",
      "missilelaunch",
      "ecmproof",
    ]) {
      expect(homeHolds(RNG, new RegExp(`\\b${purpose}: \\d+,`)), purpose).toBe(
        true,
      );
    }
    expect(homeHolds(TAGS_HOME, /\bmissiles: 14,/)).toBe(true);
    expect(homeHolds(TAGS_HOME, /\becm: 15,/)).toBe(true);
  });

  it("should name the owing phase, the seam and the requirement in every rule", () => {
    const owed: readonly (readonly [string, string, string])[] = [
      [EVENT_RULE, "Phase 35", "AI-06"],
      [TREE_RULE, "Phase 35", "AI-06"],
      [LAUNCH_ADJUST_RULE, "Phase 35", "AI-06"],
      [MISSILE_KIND_RULE, "Phase 35", "CBT-22"],
      [ECM_BLASTS_RULE, "Phase 37", "CBT-10"],
      [PLAYER_MEMBER_RULES["missileStatus"] ?? "", "Phase 36", "CBT-09"],
      [PLAYER_MEMBER_RULES["activePylon"] ?? "", "Phase 36", "CBT-09"],
      [PLAYER_MEMBER_RULES["pylonTargets"] ?? "", "Phase 36", "CBT-09"],
      [PLAYER_MEMBER_RULES["ecmTicksLeft"] ?? "", "Phase 37", "CBT-10"],
      [PLAYER_MEMBER_RULES["injectorsOn"] ?? "", "Phase 39", "CBT-21"],
      [PLAYER_MEMBER_RULES["targetMemory"] ?? "", "Phase 40", "CBT-29"],
      [ECM_DUE_RULE, "Phase 38", "AI-18"],
      [ECMPROOF_RULE, "Phase 35", "CBT-22"],
      [NPC_PURPOSE_RULE, "Phase 38", "CBT-26"],
      [TAG_RULE, "Phase 38", "CBT-26"],
      [ENTITY_FIELD_RULE, "Phase 38", "CBT-26"],
      [CATALOGUE_RULE, "Phase 35", "AI-06"],
      [LAUNCH_POSITION_RULE, "Phase 35", "AI-06"],
      [EXHAUST_RULE, "Phase 41", "WORLD-31"],
      [MSL_RULE, "Phase 35", "AI-06"],
      [MSL_RULE, "Phase 38", "AI-18"],
    ];
    for (const [rule, phase, requirement] of owed) {
      expect(rule).toContain(phase);
      expect(rule).toContain(requirement);
      expect(rule).toContain("removes or narrows this rule");
    }
    // What the merged plans of Phase 34 say a later phase owes.
    expect(ECM_BLASTS_RULE).toContain("MAX_ECM_BLASTS");
    expect(ECM_BLASTS_RULE).toContain("never the sanitizer");
    for (const member of ["activePylon", "ecmTicksLeft"]) {
      expect(PLAYER_MEMBER_RULES[member]).toContain(
        'FIDELITY.md row "cleared at docking, Oolite keeps it"',
      );
    }
    expect(PLAYER_MEMBER_RULES["injectorsOn"]).toContain("PlayerEntity.m:6199");
    expect(CATALOGUE_RULE).toContain("tests/e2e/budget.spec.ts");
  });

  it("(a) should find shipHitByECM once beside the handler sets: the missile's entry, and no post", () => {
    const code = withoutComments(sourceOf(tree, EVENT_HANDLERS));
    expect(matchLines(code, word("shipHitByECM"))).toHaveLength(1);
  });

  it("(a) should fail on shipHitByECM as a handler's key and as a posted name outside the event names and the handler sets", () => {
    for (const path of [PROBE, "src/sim/ai/priority/responses-missile.ts"]) {
      const found = violationsOf(tree, path, [
        "export const missile = {",
        '  shipHitByECM: "missile_shipHitByECM",',
        "};",
        'export const posted = { name: "shipHitByECM" };',
        // The response's own name is no use of the event.
        'export const response = "missile_shipHitByECM";',
      ]);
      expect(found, path).toEqual([
        `${path}:2: ${EVENT_RULE}`,
        `${path}:4: ${EVENT_RULE}`,
      ]);
    }
  });

  it("(b) should fail on MISSILE_TREE_ID outside the tree ids and the record's builder", () => {
    const path = "src/sim/ai/registry.ts";
    const found = violationsOf(tree, path, [
      'import { MISSILE_TREE_ID } from "./priority/trees.js";',
      "export const tree = MISSILE_TREE_ID;",
    ]);
    expect(found).toEqual([
      `${path}:1: ${TREE_RULE}`,
      `${path}:2: ${TREE_RULE}`,
    ]);
  });

  it("(c) should fail on the launch adjust read or written outside the packed state, the launch and the missile's two functions", () => {
    const path = "src/sim/ai/priority/conditions.ts";
    const found = violationsOf(tree, path, [
      "export const needsEvasion = (ai: never): boolean => launchAdjust(ai);",
      "export const clear = (ai: never): void => setLaunchAdjust(ai, false);",
    ]);
    expect(found).toEqual([
      `${path}:1: ${LAUNCH_ADJUST_RULE}`,
      `${path}:2: ${LAUNCH_ADJUST_RULE}`,
    ]);
  });

  it('(d) should fail on an object literal of the kind "missile" under src/sim, and only there', () => {
    const lines = [
      "export const init = {",
      '  kind: "missile",',
      '  scanClass: "CLASS_MISSILE",',
      "};",
    ];
    const path = "src/sim/world/missile-spawn.ts";
    expect(violationsOf(tree, path, lines)).toEqual([
      `${path}:2: ${MISSILE_KIND_RULE}`,
    ]);
    // The key in quotes, and the value on the next line.
    expect(
      violationsOf(tree, path, [
        'export const quoted = { "kind": "missile" };',
        "export const broken = {",
        "  kind:",
        '    "missile",',
        "};",
      ]),
    ).toEqual([
      `${path}:1: ${MISSILE_KIND_RULE}`,
      `${path}:3: ${MISSILE_KIND_RULE}`,
    ]);
    // A comparison decides on a kind and builds nothing; the render layer and
    // the kind's own declaration are outside the rule.
    expect(
      violationsOf(tree, path, [
        'export const isMissile = (e: { kind: string }): boolean => e.kind === "missile";',
      ]),
    ).toEqual([]);
    expect(violationsOf(tree, "src/render/missile-probe.ts", lines)).toEqual(
      [],
    );
    expect(
      seamViolations(
        withFile(
          tree,
          KIND_HOME,
          `${sourceOf(tree, KIND_HOME)}\n${lines.join("\n")}\n`,
        ),
      ),
    ).toEqual([]);
  });

  it("(e) should fail on ecmBlasts read directly, destructured or written outside the four world modules", () => {
    const path = "src/sim/combat/ecm.ts";
    const found = violationsOf(tree, path, [
      "export const running = (world: never): number => world.ecmBlasts.length;",
      "export const first = (world: never): unknown => {",
      "  const { ecmBlasts } = world;",
      "  return ecmBlasts[0];",
      "};",
      "export const start = (world: never, blast: never): void => {",
      "  world.ecmBlasts.push(blast);",
      "};",
    ]);
    expect(found).toEqual(
      [1, 3, 4, 7].map((line) => `${path}:${String(line)}: ${ECM_BLASTS_RULE}`),
    );
    expect(found[0]).toContain("Phase 37");
    // The step repairs the list through the sanitizer's name, which is no read.
    expect(violationsOf(tree, path, ["sanitizeEcmBlasts(world);"])).toEqual([]);
  });

  it.each(Object.keys(PLAYER_MEMBER_RULES))(
    "(f) should fail on the player's %s read directly, destructured or written outside the combat state",
    (member) => {
      const rule = PLAYER_MEMBER_RULES[member] ?? "";
      for (const path of [PROBE, "src/sim/combat/step.ts"]) {
        const found = seamViolations(
          withFile(
            tree,
            path,
            [
              `export const direct = (combat: never): unknown => combat.${member};`,
              "export const destructured = (combat: never): unknown => {",
              `  const { ${member} } = combat;`,
              `  return ${member};`,
              "};",
              "export const written = (combat: Record<string, unknown>): void => {",
              `  combat.${member} = undefined;`,
              "};",
              "",
            ].join("\n"),
          ),
        );
        expect(found, path).toEqual(
          [1, 3, 4, 7].map((line) => `${path}:${String(line)}: ${rule}`),
        );
      }
    },
  );

  it("(f) should leave clearMissileState alone: the boundaries call it by name", () => {
    expect(
      violationsOf(tree, "src/sim/combat/probe.ts", [
        'import { clearMissileState } from "./state.js";',
        "export const reset = (combat: never): void => clearMissileState(combat);",
      ]),
    ).toEqual([]);
  });

  it("(g) should fail on the E.C.M. tick of the AI or of the station, read directly, destructured or written", () => {
    const path = "src/sim/world/station-responder.ts";
    const found = violationsOf(tree, path, [
      "export const due = (station: never): unknown => station.ecmDueTick;",
      "export const taken = (station: never): unknown => {",
      "  const { ecmDueTick } = station;",
      "  return ecmDueTick;",
      "};",
      "export const arm = (ai: never, tick: number): void => setEcmDueTick(ai, tick);",
      "export const armed = (ai: never): number => ecmDueTick(ai);",
    ]);
    expect(found).toEqual(
      [1, 3, 4, 6, 7].map((line) => `${path}:${String(line)}: ${ECM_DUE_RULE}`),
    );
    expect(found[0]).toContain("Phase 38");
  });

  it("(h) should fail on a forkSeed call with a reserved purpose, across lines, naming its phase", () => {
    for (const [purpose, rule, phase] of [
      ["ecmfit", NPC_PURPOSE_RULE, "Phase 38"],
      ["missilefit", NPC_PURPOSE_RULE, "Phase 38"],
      ["missilelaunch", NPC_PURPOSE_RULE, "Phase 38"],
      ["ecmproof", ECMPROOF_RULE, "Phase 35"],
    ] as const) {
      const path = "src/sim/world/ecm-fit.ts";
      const found = violationsOf(tree, path, [
        'import { forkSeed } from "../rng.js";',
        "export const seed = (worldSeed: number, id: number): number =>",
        "  forkSeed(",
        "    worldSeed,",
        "    Math.max(id, 0),",
        `    "${purpose}",`,
        "  );",
      ]);
      expect(found, purpose).toEqual([`${path}:3: ${rule}`]);
      expect(rule).toContain(phase);
    }
  });

  it("(h) should read the arguments of forkSeed to their end, whatever they nest", () => {
    const path = "src/sim/world/ecm-fit.ts";
    const found = violationsOf(tree, path, [
      'import { forkSeed } from "../rng.js";',
      "export const deep = (world: never, id: number): number =>",
      '  forkSeed(world.seed, Math.max(idOf(shipOf(id)), 0), "ecmfit");',
      "export const text = (world: never): number =>",
      '  forkSeed(world.seed, idOf(")"), "ecmproof");',
      // The purpose stands behind the call, not in it.
      'export const after = [forkSeed(1, idOf(shipOf(2)), "podfit"), "ecmfit"];',
    ]);
    expect(found).toEqual([
      `${path}:3: ${NPC_PURPOSE_RULE}`,
      `${path}:5: ${ECMPROOF_RULE}`,
    ]);
  });

  it("(h) should allow ecmproof in its consumer, and no other purpose there", () => {
    const found = violationsOf(tree, ECMPROOF_HOME, [
      'import { forkSeed } from "../rng.js";',
      'export const proof = forkSeed(1, 2, "ecmproof");',
      'export const fit = forkSeed(1, 2, "ecmfit");',
    ]);
    expect(found).toEqual([`${ECMPROOF_HOME}:3: ${NPC_PURPOSE_RULE}`]);
  });

  it("(h) should allow the purposes in rng.ts, and any other purpose and the bare names anywhere", () => {
    expect(
      seamViolations(
        withFile(
          tree,
          RNG,
          `${sourceOf(tree, RNG)}\nexport const probe = forkSeed(1, 2, "ecmproof");\n`,
        ),
      ),
    ).toEqual([]);
    expect(
      violationsOf(tree, PROBE, [
        'import { forkSeed } from "../../sim/rng.js";',
        'export const seed = (s: number): number => forkSeed(s, 1, "podfit");',
        'export const names = ["ecmfit", "missilefit", "missilelaunch", "ecmproof"];',
      ]),
    ).toEqual([]);
  });

  it("(i) should fail on a population draw with the tag missiles or ecm, across lines", () => {
    const path = "src/sim/world/population/kit.ts";
    const found = seamViolations(
      withFile(
        tree,
        path,
        [
          sourceOf(tree, path),
          'export const cut = (draws: PopulationDraws): boolean => draws.next("missiles") < 0.5;',
          "export const award = (draws: PopulationDraws): number =>",
          "  draws.nextU32(",
          '    "ecm",',
          "  );",
          'export const kept = (draws: PopulationDraws): number => draws.next("pick");',
          "",
        ].join("\n"),
      ),
    );
    const first = sourceOf(tree, path).split("\n").length + 1;
    expect(found).toEqual([
      `${path}:${String(first)}: ${TAG_RULE}`,
      `${path}:${String(first + 3)}: ${TAG_RULE}`,
    ]);
    expect(TAG_RULE).toContain("Phase 38");
  });

  it("(i) should fail on a reserved tag in every spelling the spawn paths use", () => {
    const path = "src/sim/world/population/loads.ts";
    const found = violationsOf(tree, path, [
      'export const own = stream("missiles");',
      "export const initial = populationStream(",
      "  seedOf(world),",
      "  ordinal,",
      "  groupIndex,",
      '  "ecm",',
      ");",
      'export const later = repopStream(seedOf(world), roll, gate, "missiles");',
      "type LoadTag = Extract<",
      "  PopulationTag,",
      '  "pick" | "missiles"',
      ">;",
      'export const tag: PopulationTag = "ecm";',
      'export const kept = repopStream(seedOf(world), roll, gate, "cargo");',
    ]);
    expect(found).toEqual(
      [1, 6, 8, 11, 13].map((line) => `${path}:${String(line)}: ${TAG_RULE}`),
    );
  });

  it("(i) should fail on every call that takes a tag outside the world, where the bare text is allowed", () => {
    for (const path of [
      "src/app/session/traffic.ts",
      "src/sim/player/pylons.ts",
    ]) {
      const found = violationsOf(tree, path, [
        'export const pick = draws.next("missiles");',
        'export const roll = draws.nextU32("ecm");',
        'export const own = stream("ecm");',
        'export const later = repopStream(seed, roll, gate, "missiles");',
        'export const first = populationStream(seed, 0, 0, "ecm");',
        'export const rack = profile["missiles"];',
        'export const command = { kind: "ecm" };',
      ]);
      expect(found, path).toEqual(
        [1, 2, 3, 4, 5].map((line) => `${path}:${String(line)}: ${TAG_RULE}`),
      );
    }
  });

  it("(i) should fail on a draw in a world module, whose field key alone is allowed", () => {
    for (const path of WORLD_CODEC) {
      const source = sourceOf(tree, path);
      const first = source.split("\n").length + 1;
      const found = seamViolations(
        withFile(
          tree,
          path,
          [
            source,
            'const key = read(record, "missiles");',
            'const draw = populationStream(seedOf(world), 0, 0, "missiles");',
            "",
          ].join("\n"),
        ),
      );
      expect(found, path).toEqual([
        `${path}:${String(first + 1)}: ${TAG_RULE}`,
      ]);
    }
  });

  it("(j) should fail on the entity's next launch tick read directly, destructured or written", () => {
    const path = "src/sim/npc/missile-launch.ts";
    const found = violationsOf(tree, path, [
      "export const ready = (ship: never, tick: number): boolean => tick >= ship.nextMissileTick;",
      "export const taken = (ship: never): unknown => {",
      "  const { nextMissileTick } = ship;",
      "  return nextMissileTick;",
      "};",
    ]);
    expect(found).toEqual(
      [1, 3, 4].map((line) => `${path}:${String(line)}: ${ENTITY_FIELD_RULE}`),
    );
    expect(found[0]).toContain("Phase 38");
  });

  it("(j) should exempt exactly the eight hasEcm lines of the threat assessment", () => {
    const { exemptHasEcm, violations } = seamScan(tree);
    expect(violations).toEqual([]);
    const perFile = (path: string): number =>
      exemptHasEcm.filter((at) => at.startsWith(`${path}:`)).length;
    expect(exemptHasEcm).toHaveLength(8);
    expect(perFile("src/sim/world/threat.ts")).toBe(4);
    expect(perFile("src/sim/world/view-impl.ts")).toBe(2);
    expect(perFile("src/sim/npc/stats.ts")).toBe(1);
    expect(perFile("src/sim/sim.ts")).toBe(1);
  });

  it("(j) should fail on a ninth hasEcm line: a direct read, a destructuring and a second copy of a listed line", () => {
    for (const path of Object.keys(HAS_ECM_LINES)) {
      for (const line of [
        "const fitted = ship.hasEcm;",
        "const { hasEcm } = ship;",
        HAS_ECM_LINES[path]?.[0] ?? "",
      ]) {
        const found = seamViolations(
          withFile(tree, path, `${sourceOf(tree, path)}\n${line}\n`),
        );
        expect(found, `${path}: ${line}`).toHaveLength(1);
        expect(found[0]).toContain(`${path}:`);
        expect(found[0]).toContain(ENTITY_FIELD_RULE);
      }
    }
  });

  it("(j) should fail on hasEcm in any other file, and leave the content records alone", () => {
    for (const path of [PROBE, "src/sim/npc/behaviours/attack.ts"]) {
      const found = violationsOf(tree, path, [
        "export const fitted = (ship: never): unknown => ship.hasEcm;",
        "export const taken = (ship: never): unknown => {",
        "  const { hasEcm } = ship;",
        "  return hasEcm;",
        "};",
      ]);
      expect(found, path).toEqual(
        [1, 3, 4].map(
          (line) => `${path}:${String(line)}: ${ENTITY_FIELD_RULE}`,
        ),
      );
    }
    expect(
      violationsOf(tree, "src/content/schemas/ship-npc-probe.ts", [
        "export const record = { hasEcm: 0.5 };",
        "export const chance = record.hasEcm;",
      ]),
    ).toEqual([]);
  });

  it("(k) should fail on the missile catalogue outside the content folder, naming Phase 35 and the budget spec", () => {
    const found = violationsOf(tree, PROBE, [
      'import { loadMissileCatalogue } from "../../content/ships-missiles.js";',
      "export const hulls = async (): Promise<unknown> =>",
      '  (await import("../../content/generated/ships-missile-hulls.json")).default;',
      "export const load = (): unknown => loadMissileHulls();",
    ]);
    expect(found).toEqual(
      [1, 3, 4].map((line) => `${PROBE}:${String(line)}: ${CATALOGUE_RULE}`),
    );
    expect(found[0]).toContain("Phase 35");
    expect(found[0]).toContain("tests/e2e/budget.spec.ts");
  });

  it("(k) should fail on the launch position and on a property exhaust, read directly and destructured", () => {
    for (const [member, rule, phase] of [
      ["missileLaunchPosition", LAUNCH_POSITION_RULE, "Phase 35"],
      ["exhaust", EXHAUST_RULE, "Phase 41"],
    ] as const) {
      const path = "src/render/npc-probe.ts";
      const found = violationsOf(tree, path, [
        `export const direct = (record: never): unknown => record.${member};`,
        "export const destructured = (record: never): unknown => {",
        `  const { ${member} } = record;`,
        `  return [${member}];`,
        "};",
        `export const built = { ${member}: [] };`,
        `export const keyed = (record: Record<string, unknown>): unknown => record["${member}"];`,
      ]);
      const expected = member === "exhaust" ? [1, 3, 6, 7] : [1, 3, 4, 6, 7];
      expect(found, member).toEqual(
        expected.map((line) => `${path}:${String(line)}: ${rule}`),
      );
      expect(rule).toContain(phase);
    }
  });

  it("(k) should fail on a property exhaust in quotes, by shorthand and destructured over several lines", () => {
    const path = "src/render/npc-probe.ts";
    const found = violationsOf(tree, path, [
      "const {",
      "  mass,",
      "  exhaust,",
      "} = record;",
      "const { exhaust: plumes } = record;",
      "const { exhaust = [] } = record;",
      'export const quoted = { "exhaust": plumes };',
      "export const built = { ...record, exhaust };",
      "export const nested = ({ hull: { mass }, exhaust }: never) => mass;",
    ]);
    expect(found).toEqual(
      [3, 5, 6, 7, 8, 9].map(
        (line) => `${path}:${String(line)}: ${EXHAUST_RULE}`,
      ),
    );
  });

  it("(k) should leave the content folder and the word exhaust in a message alone", () => {
    expect(
      violationsOf(tree, "src/content/ships-missiles.ts", [
        'import data from "./generated/ships-missiles.json";',
        "export const loadMissileCatalogue = (): unknown => data;",
        "export const record = { missileLaunchPosition: [0, 0, 0], exhaust: [] };",
      ]),
    ).toEqual([]);
    expect(
      violationsOf(tree, PROBE, [
        'export const message = "a forged file cannot exhaust the stack";',
      ]),
    ).toEqual([]);
  });

  it("(l) should fail on the packed key msl outside the packed state and the rule of its rest", () => {
    const path = "src/sim/world/missile-spawn.ts";
    const found = violationsOf(tree, path, [
      'writeSlot(ai.params, "msl", [tick, 0]);',
      "export const params = { msl: [0, 1] };",
      "export const due = ai.params.msl;",
    ]);
    expect(found).toEqual(
      [1, 2, 3].map((line) => `${path}:${String(line)}: ${MSL_RULE}`),
    );
  });

  it("should allow a comment naming every seam anywhere", () => {
    const found = violationsOf(tree, PROBE, [
      '// "shipHitByECM", MISSILE_TREE_ID and setLaunchAdjust arrive in Phase 35,',
      '// with kind: "missile" and loadMissileCatalogue from ships-missiles.',
      "/**",
      " * world.ecmBlasts and combat.ecmTicksLeft are Phase 37; missileStatus,",
      " * activePylon and pylonTargets Phase 36; injectorsOn 39; targetMemory 40.",
      ' * forkSeed(seed, id, "ecmfit"), draws.next("missiles"), ship.hasEcm,',
      " * ship.nextMissileTick and setEcmDueTick are Phase 38;",
      " * record.missileLaunchPosition is Phase 35; record.exhaust is Phase 41.",
      " */",
      "export const NOTHING = 0;",
    ]);
    expect(found).toEqual([]);
  });
});
