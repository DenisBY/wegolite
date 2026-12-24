// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the v2.5 shared seams with no producer (Phase 27, plan 27-05).
 *
 * The roadmap's Phase 27 scope note builds the seams Phases 29 to 32 share, so
 * those phases add only call sites: the damage kinds `"stellar"` and `"heat"`
 * (`DamageKind`, `src/sim/events.ts`), the docking source `"escapePod"`, the
 * reserved stateless RNG purposes `podfit`, `abandon`, `crew` and `rescue`
 * (`src/sim/rng.ts`), and the escape pod and heat shield in the
 * single-instance, damageable and save sets (`src/sim/player/outfitting.ts`).
 * Each seam is incomplete until its phase adds the rest, so over the
 * comment-stripped `src` tree this guard fails, naming the phase that must
 * finish the seam, on
 *
 * - (a) retired: the damage kinds have their producers, `"stellar"` since
 *   Phase 29 (`src/sim/combat/stellar.ts`) and `"heat"` since Phase 30
 *   (`src/sim/combat/heat.ts`), so neither is guarded any more;
 * - (b) retired in plan 31-03, the commit of the rescue's producer: the
 *   docking source `"escapePod"` is produced by the pod branch of `stepFlight`
 *   (`src/sim/flight/step.ts`) through `enterDocked`. The rule's regex looked
 *   for a `via: "escapePod"` property and never matched that positional call,
 *   so keeping it would guard nothing. The review its message asked for: in
 *   `src/sim/sim.ts` the docking fine roll reads only a docking by computer,
 *   the combat step's `dockReset` gives the full shields and energy, and the
 *   world gate does not step the world on the rescue tick (the mode after
 *   `stepFlight` is docked); in `src/app/session/event-router.ts` the docked
 *   arm unloads an empty hold, runs the import check, pays no fine at legal
 *   status 0 and autosaves, and plan 31-06 adds the rescue line;
 * - (c) a `forkSeed(` call whose argument list holds `"podfit"`, `"abandon"`,
 *   `"crew"` or `"rescue"`, outside `src/sim/rng.ts`. It matches the call shape
 *   across lines, because `"crew"` is also an ordinary key literal since plan
 *   27-02 (as `"eject"` is both a purpose and an input action). Since plan
 *   31-03 the `"rescue"` purpose has its one consumer, `rescueClockDelta` in
 *   `src/sim/player/escape-pod.ts`, and is allowed there only; since plan
 *   32-02 the `"crew"` purpose has its one consumer, `makeCrew` in
 *   `src/sim/world/crew-character.ts`, and is allowed there only; since plan
 *   32-07 the last two have theirs: `"podfit"` is forked by `npcHasEscapePod`
 *   in `src/sim/world/pod-fit.ts` and `"abandon"` by `shouldAbandon` in
 *   `src/sim/world/abandon.ts`, each allowed there only. Every reserved
 *   purpose now has one home, and a fork of it anywhere else still fails;
 * - (d) a non-comment `EQ_HEAT_SHIELD` or `EQ_ESCAPE_POD` token in a `src` file
 *   other than `src/sim/player/outfitting.ts`, `src/sim/world/ids.ts` and
 *   `src/sim/world/view-impl.ts`: the first consumer of either item (Phase 30
 *   for the heat shield, Phases 31 and 32 for the pod), which must honour the
 *   damaged-item rule.
 *
 * It keys on spelling, so it is green on the current tree and each rule has a
 * synthetic input that fails. It is a tripwire, not a proof: a producer that
 * builds the kind, the source or the purpose from a variable is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";

import { playerDeathCause } from "../../src/sim/combat/death.js";
import type { HitRecord } from "../../src/sim/combat/ledger.js";
import type {
  DamageKind,
  PlayerDeathCause,
  SimEvent,
} from "../../src/sim/events.js";
import { vec } from "../../src/sim/math.js";
import {
  MAIN_STATION_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
} from "../../src/sim/world/ids.js";
import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const EVENTS = "src/sim/events.ts";
const LEDGER = "src/sim/combat/ledger.ts";
const RNG = "src/sim/rng.ts";
/** The one consumer of the "rescue" purpose (plan 31-03). */
const RESCUE_HOME = "src/sim/player/escape-pod.ts";
/** The one consumer of the "crew" purpose (plan 32-02). */
const CREW_HOME = "src/sim/world/crew-character.ts";
/** The one consumer of the "podfit" purpose (plan 32-07). */
const PODFIT_HOME = "src/sim/world/pod-fit.ts";
/** The one consumer of the "abandon" purpose (plan 32-07). */
const ABANDON_HOME = "src/sim/world/abandon.ts";
const EQUIPMENT_HOMES: ReadonlySet<string> = new Set([
  "src/sim/player/outfitting.ts",
  "src/sim/world/ids.ts",
  "src/sim/world/view-impl.ts",
]);

const RESERVED_PURPOSE_RULE =
  "forkSeed is called with a reserved v2.5 purpose outside its one consumer (podfit outside src/sim/world/pod-fit.ts, abandon outside src/sim/world/abandon.ts, crew outside src/sim/world/crew-character.ts, or rescue outside src/sim/player/escape-pod.ts): a second consumer (after Phase 32, which consumed the last two) must update this guard and the purpose doc in src/sim/rng.ts";
const EQUIPMENT_RULE =
  "EQ_HEAT_SHIELD or EQ_ESCAPE_POD is read outside outfitting.ts, world/ids.ts and world/view-impl.ts: the first consumer (Phase 30 for the heat shield, Phases 31 and 32 for the pod) must make a damaged item provide nothing (a damaged heat shield stops adding its insulation, oolite-equipment-control.js:230-239; the in-use rule, ShipEntity.m:2803-2818) and extend tests/guards/damaged-equipment-in-use.test.ts for its key";

const EQUIPMENT_TOKEN = /\b(?:EQ_HEAT_SHIELD|EQ_ESCAPE_POD)\b/;
/** A `forkSeed(...)` call, its arguments allowing one level of nested calls. */
const FORK_SEED_CALL = /\bforkSeed\s*\(((?:[^()]|\([^()]*\))*)\)/g;
const RESERVED_PURPOSE = /["'`](?:podfit|abandon|crew|rescue)["'`]/;
/** The reserved purposes a home file may not fork: all but its own. */
const RESERVED_IN_HOME: ReadonlyMap<string, RegExp> = new Map([
  [RESCUE_HOME, /["'`](?:podfit|abandon|crew)["'`]/],
  [CREW_HOME, /["'`](?:podfit|abandon|rescue)["'`]/],
  [PODFIT_HOME, /["'`](?:abandon|crew|rescue)["'`]/],
  [ABANDON_HOME, /["'`](?:podfit|crew|rescue)["'`]/],
]);

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** The 1-based line of `offset` in `text`. */
function lineAt(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length;
}

/** The violations over `files`, as `<path>:<line>: <rule>`. */
function seamViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    const code = withoutComments(source);
    code.split("\n").forEach((line, index) => {
      const at = `${path}:${String(index + 1)}`;
      if (!EQUIPMENT_HOMES.has(path) && EQUIPMENT_TOKEN.test(line)) {
        found.push(`${at}: ${EQUIPMENT_RULE}`);
      }
    });
    if (path === RNG) continue;
    const reserved = RESERVED_IN_HOME.get(path) ?? RESERVED_PURPOSE;
    for (const call of code.matchAll(FORK_SEED_CALL)) {
      if (reserved.test(call[1] ?? "")) {
        found.push(
          `${path}:${String(lineAt(code, call.index))}: ${RESERVED_PURPOSE_RULE}`,
        );
      }
    }
  }
  return found;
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

/** A hand-built hit on the player of the given kind from `source`. */
function hitOfKind(
  kind: Exclude<DamageKind, "blast">,
  source: number,
): HitRecord {
  return {
    kind,
    target: PLAYER_ID,
    source,
    amount: 5,
    sourcePosition: vec(0, 0, 0),
  };
}

describe("the v2.5 seams exist with no producer (plan 27-05)", () => {
  it("a stellar or heat record gives a death cause with the same damage kind", () => {
    for (const kind of ["stellar", "heat"] as const) {
      expect(
        playerDeathCause(undefined, hitOfKind(kind, MAIN_STATION_ID)),
      ).toEqual({ damage: kind });
      expect(
        playerDeathCause(undefined, hitOfKind(kind, STATION_NAV_BUOY_ID)),
      ).toEqual({ damage: kind, culprit: "buoy" });
    }
  });

  it("the record, the death cause and the docking source carry the widened unions", () => {
    expectTypeOf<HitRecord["kind"]>().toEqualTypeOf<DamageKind>();
    expectTypeOf<PlayerDeathCause["damage"]>().toEqualTypeOf<DamageKind>();
    expectTypeOf<Extract<SimEvent, { kind: "docked" }>["via"]>().toEqualTypeOf<
      "manual" | "computer" | "escapePod"
    >();
    expectTypeOf<DamageKind>().toEqualTypeOf<
      "laser" | "scrape" | "stellar" | "heat" | "blast"
    >();
  });
});

describe("the v2.5 seams wait for their producers (tripwire)", () => {
  const tree = srcTree();

  it("passes on the current tree, and the tree holds what the guard reads", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const paths = tree.map((file) => file.path);
    for (const path of [
      EVENTS,
      LEDGER,
      RNG,
      RESCUE_HOME,
      CREW_HOME,
      PODFIT_HOME,
      ABANDON_HOME,
      ...EQUIPMENT_HOMES,
    ]) {
      expect(paths).toContain(path);
    }
    // The scan sees the existing forkSeed calls (rule c is not vacuous).
    const calls = tree.flatMap((file) => [
      ...withoutComments(file.source).matchAll(FORK_SEED_CALL),
    ]);
    expect(calls.length).toBeGreaterThanOrEqual(10);
    const found = seamViolations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("names the targets each consuming phase must finish", () => {
    expect(RESERVED_PURPOSE_RULE).toContain("Phase 32");
    expect(EQUIPMENT_RULE).toContain("damaged-equipment-in-use");
  });

  /** The tree with a new file that builds one damage record of `kind`. */
  const withRecordOf = (kind: DamageKind): SourceFile[] =>
    withFile(
      tree,
      "src/sim/combat/sun-contact.ts",
      [
        "export const hit = {",
        `  kind: "${kind}",`,
        "  amount: 1,",
        "};",
        "",
      ].join("\n"),
    );

  it("(a) passes on a heat damage record outside events and ledger (Phase 30)", () => {
    expect(seamViolations(withRecordOf("heat"))).toEqual([]);
  });

  it("(a) passes on a stellar damage record outside events and ledger (Phase 29)", () => {
    expect(seamViolations(withRecordOf("stellar"))).toEqual([]);
  });

  it("(c) fails on a forkSeed call with a reserved purpose, across lines", () => {
    for (const purpose of ["podfit", "abandon", "crew", "rescue"]) {
      const found = seamViolations(
        withFile(
          tree,
          "src/sim/world/rescue-clock.ts",
          [
            'import { forkSeed } from "../rng.js";',
            "export const seed = (worldSeed: number, id: number): number =>",
            "  forkSeed(",
            "    worldSeed,",
            "    Math.max(id, 0),",
            `    "${purpose}",`,
            "  );",
            "",
          ].join("\n"),
        ),
      );
      expect(found, purpose).toEqual([
        `src/sim/world/rescue-clock.ts:3: ${RESERVED_PURPOSE_RULE}`,
      ]);
    }
  });

  /** A file at `path` that forks `purpose` for the player. */
  const withForkOf = (path: string, purpose: string): SourceFile[] =>
    withFile(
      tree,
      path,
      [
        'import { forkSeed } from "../rng.js";',
        "export const seed = (worldSeed: number): number =>",
        `  forkSeed(worldSeed, 100, "${purpose}");`,
        "",
      ].join("\n"),
    );

  it("(c) allows the rescue purpose in its one consumer, and only that purpose", () => {
    expect(seamViolations(withForkOf(RESCUE_HOME, "rescue"))).toEqual([]);
    for (const purpose of ["podfit", "abandon", "crew"]) {
      expect(seamViolations(withForkOf(RESCUE_HOME, purpose)), purpose).toEqual(
        [`${RESCUE_HOME}:3: ${RESERVED_PURPOSE_RULE}`],
      );
    }
  });

  it("(c) allows the crew purpose in its one consumer, and only that purpose", () => {
    expect(seamViolations(withForkOf(CREW_HOME, "crew"))).toEqual([]);
    for (const purpose of ["podfit", "abandon", "rescue"]) {
      expect(seamViolations(withForkOf(CREW_HOME, purpose)), purpose).toEqual([
        `${CREW_HOME}:3: ${RESERVED_PURPOSE_RULE}`,
      ]);
    }
  });

  it("(c) allows the podfit purpose in its one consumer, and only that purpose", () => {
    expect(seamViolations(withForkOf(PODFIT_HOME, "podfit"))).toEqual([]);
    for (const purpose of ["abandon", "crew", "rescue"]) {
      expect(seamViolations(withForkOf(PODFIT_HOME, purpose)), purpose).toEqual(
        [`${PODFIT_HOME}:3: ${RESERVED_PURPOSE_RULE}`],
      );
    }
  });

  it("(c) allows the abandon purpose in its one consumer, and only that purpose", () => {
    expect(seamViolations(withForkOf(ABANDON_HOME, "abandon"))).toEqual([]);
    for (const purpose of ["podfit", "crew", "rescue"]) {
      expect(
        seamViolations(withForkOf(ABANDON_HOME, purpose)),
        purpose,
      ).toEqual([`${ABANDON_HOME}:3: ${RESERVED_PURPOSE_RULE}`]);
    }
  });

  it("(c) fails on the podfit or abandon purpose in any other src/sim file", () => {
    for (const [other, purpose] of [
      ["src/sim/world/abandon.ts", "podfit"],
      ["src/sim/world/view-impl.ts", "podfit"],
      ["src/sim/world/pod-fit.ts", "abandon"],
      ["src/sim/combat/step.ts", "abandon"],
    ] as const) {
      expect(seamViolations(withForkOf(other, purpose)), other).toEqual([
        `${other}:3: ${RESERVED_PURPOSE_RULE}`,
      ]);
    }
  });

  it("(c) fails on the crew purpose in any other src/sim file", () => {
    const other = "src/sim/world/abandon.ts";
    expect(seamViolations(withForkOf(other, "crew"))).toEqual([
      `${other}:3: ${RESERVED_PURPOSE_RULE}`,
    ]);
  });

  it("(c) fails on the rescue purpose in any other file", () => {
    const other = "src/sim/player/rescue-clock.ts";
    expect(seamViolations(withForkOf(other, "rescue"))).toEqual([
      `${other}:3: ${RESERVED_PURPOSE_RULE}`,
    ]);
  });

  it('(c) does not fail on "crew" as an ordinary key literal', () => {
    const found = seamViolations(
      withFile(
        tree,
        "src/sim/world/crew-read.ts",
        [
          'import { forkSeed } from "../rng.js";',
          "export const crewOf = (snapshot: Record<string, unknown>): unknown =>",
          '  snapshot["crew"];',
          'export const keys = ["crew", "rescue"] as const;',
          'export const seed = (s: number): number => forkSeed(s, 1, "ai");',
          "",
        ].join("\n"),
      ),
    );
    expect(found).toEqual([]);
  });

  it("(d) fails on an EQ_HEAT_SHIELD or EQ_ESCAPE_POD read outside its homes", () => {
    for (const key of ["EQ_HEAT_SHIELD", "EQ_ESCAPE_POD"]) {
      const found = seamViolations(
        withFile(
          tree,
          "src/sim/combat/heat.ts",
          `export const shielded = (equipment: readonly string[]): boolean =>\n  equipment.includes("${key}");\n`,
        ),
      );
      expect(found, key).toEqual([
        `src/sim/combat/heat.ts:2: ${EQUIPMENT_RULE}`,
      ]);
    }
  });

  it("allows a doc comment naming every token anywhere", () => {
    const found = seamViolations(
      withFile(
        tree,
        "src/sim/combat/heat.ts",
        [
          '// kind: "stellar" and kind: "heat" arrive in Phases 29 and 30.',
          '/** via: "escapePod" is the rescue docking; EQ_HEAT_SHIELD and EQ_ESCAPE_POD. */',
          '// forkSeed(worldSeed, id, "rescue") is Phase 31.',
          "export const NOTHING = 0;",
          "",
        ].join("\n"),
      ),
    );
    expect(found).toEqual([]);
  });
});
