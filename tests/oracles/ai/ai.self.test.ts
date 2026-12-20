// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-test of the priority-AI oracle (Phase 23, plan 23-03).
 *
 * The oracle must be correct before the port exists, so this file proves the
 * recorded fixtures against themselves: every fixture parses with the strict
 * schema, carries the pinned script hashes, answers every read
 * (`inventory.missing` empty) and satisfies the invariants Oolite's own
 * JavaScript produces (draw accounting, the strict wake, the reconsider
 * bands). The fixtures are recorded by `tools/ai-harness/ai-record.ts`, never
 * written by hand; nothing here reads Wegolite code or the Oolite tree.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  AI_LIBRARY_FILE,
  AI_ORACLE_PIN,
  AI_SCRIPT_FILES,
  AI_SCRIPT_SHA256,
  AiFixtureSchema,
  AiManifestSchema,
  DRAW_SITE_PATTERN,
  type AiFixture,
  type AiManifest,
  type AiRole,
  type ManifestDisposition,
  type TraceEntry,
} from "./schema.js";

const FIXTURE_DIR = fileURLToPath(new URL("./fixtures/", import.meta.url));

/** The fixtures plans 23-03, 23-07, 23-10 and 25-04 commit; later plans add more. */
const REQUIRED = [
  "core/earlier-wake",
  "core/first-wake",
  "core/ltcache-expiry",
  "core/reconsider-bands",
  "core/stale-cache-handler",
  "core/walker",
  "trader/calm-dock",
  // plan 23-07
  ...[
    "not-profitable-jump",
    "jump-waits-for-escorts",
    "jump-blocked",
    "losing-flees-witchspace",
    "plain-boundary-low",
    "plain-boundary-high",
    "courier-transit",
    "empty-hold",
    "smuggler-calm-dock",
    "losing-flees",
    "pays-off-pirates",
    "hostile-station",
    "caution-scan",
    "comms-windows",
    "repels-attacker",
    "attacked-while-docking",
  ].map((name) => `trader/${name}`),
  ...[
    "help-same-tick-low-first",
    "help-same-tick-high-first",
    "help-self",
    "help-member-self",
    "attacker-distracted",
    "distress",
    "shared-player-role",
    "startup-leader-first",
    "startup-escort-first",
  ].map((name) => `group/${name}`),
  ...[
    "formation",
    "mother-attacked",
    "mother-attacking",
    "mother-killed",
    "mother-retired",
    "escort-dock",
    "wormhole-suggested",
    "witchspace-entry-requested",
    "scan-ignores-pod",
    "offer-accepted",
  ].map((name) => `escort/${name}`),
  "core/player-threat",
  // plan 23-10 (D-19: the pirate roles, for Phase 23.1)
  ...[
    "lurk",
    "victim-scan",
    "rob-odds-good",
    "rob-odds-excellent",
    "comms-target-attacks",
    "losing-flees",
    "hunters-on-scanner",
    "enough-loot-planet",
    "fighter-follow-leader",
    "fighter-leader-dies",
    "freighter-lead-mission",
    "freighter-supplies-low",
    "freighter-attrition",
    "interceptor-spacelane-patrol",
    "interceptor-station-patrol",
    "interceptor-clean-ship",
    "attack-responses",
  ].map((name) => `pirate/${name}`),
  "trader/select-station-offender",
  "trader/select-station-any",
  // plan 30-10 (Phase 30, D-05: the route to the sun)
  "trader/sun-skim",
  // plan 25-04 (the law roles, for plans 25-06 to 25-12)
  ...[
    "offence-player",
    "offence-npc",
    "offence-swapped",
    "offence-npc-friendly-fire",
    "offence-player-friendly-fire",
    "offence-comms-priority",
    "fine-offenders",
    "fugitive",
    "serious-offender-corporate",
    "serious-offender-anarchy",
    "distress-near",
    "distress-far",
    "distress-swapped",
    "attacked",
    "assisted",
    "station-patrol",
    "station-patrol-separated",
    "witchpoint-patrol",
    "patrol-over",
    "lost-leader",
    "lost-escort-leader",
    "wingman-accepted",
    "wingman-refused",
    "group-separated",
    "suspicious-ship",
    "lights",
    "losing-combat",
    "equal-offenders",
    "empty-scanner",
  ].map((name) => `police/${name}`),
  ...[
    "fugitive",
    "huntable-good-odds",
    "huntable-bad-odds",
    "bounty-at-half-threshold",
    "bounty-above-half-threshold",
    "distress",
    "offence-ignored",
    "lead-mission-lone",
    "lead-mission-leader",
    "follower",
    "lost-leader",
    "salvage-after-kill",
    "empty-scanner",
  ].map((name) => `hunter/${name}`),
  ...[
    "repel",
    "repel-without-station",
    "mothership-attacking",
    "mothership-attacking-fleeing",
    "attacked",
    "home-dock",
    "home-approach",
    "no-home-station",
  ].map((name) => `defence/${name}`),
  ...[
    "offence-player",
    "offence-at-red",
    "offence-beyond-scanner",
    "offence-swapped",
    "offence-npc-friendly-fire",
    "offence-by-police",
    "attacked-by-player",
    "attacked-again",
    "attacked-accident-ignored",
    "attacked-accident-taken",
    "attacked-by-ally",
    "switch-kept",
    "switch-taken",
    "switch-fleeing",
    "attacked-player-unaimed",
    "old-target-offence",
    "old-target-hit-kept",
    "old-target-hit-switched",
    "distress",
    "distress-then-offence",
    "distress-then-hit",
    "distress-beyond-scanner",
    "distress-sender-beyond-scanner",
    "distress-swapped",
    "distress-expired",
    "distress-police-aggressor",
    "help-request",
    "stand-down-out-of-range",
    "stand-down-target-gone",
    "stand-down-target-calm",
    "calm-empty",
    "calm-foreign-patrol",
    "calm-own-patrol",
    "calm-salvage",
    "two-offenders-low-first",
    "two-offenders-high-first",
  ].map((name) => `station/${name}`),
];

const TICKS_PER_SECOND = 120;

function fixtureFiles(): string[] {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (name.endsWith(".json") && name !== "manifest.json") {
        files.push(path);
      }
    }
  };
  walk(FIXTURE_DIR);
  return files;
}

const FIXTURES: readonly { id: string; fixture: AiFixture }[] =
  fixtureFiles().map((path) => ({
    id: relative(FIXTURE_DIR, path).replace(/\.json$/, ""),
    fixture: AiFixtureSchema.parse(JSON.parse(readFileSync(path, "utf8"))),
  }));

/**
 * The reachability manifest (plan 23-10), written by
 * `tools/ai-harness/ai-reach.ts` from the pinned tree, never by hand except
 * its curated statuses, producers and owners.
 */
const MANIFEST: AiManifest = AiManifestSchema.parse(
  JSON.parse(readFileSync(join(FIXTURE_DIR, "manifest.json"), "utf8")),
);

/** The roles Phase 23 ported (D-19); plan 23.1-15 ported the four pirate roles. */
const PHASE_23_ROLES: readonly AiRole[] = ["trader", "escort"];
const PIRATE_ROLES: readonly AiRole[] = [
  "pirate",
  "pirateFighter",
  "pirateFreighter",
  "pirateInterceptor",
];

/**
 * The two functions of the main station's traffic entry (plan 25-13): the
 * patrol entry in front of it always runs, so no evaluation reaches them. They
 * are the only entries outside the trader and escort reach that may be
 * `unreached`, and they must be.
 */
export const STATION_UNREACHED: readonly string[] = [
  "behaviourStationManageTraffic",
  "configurationStationReduceAlertLevel",
];

/**
 * The status-rule violations of `manifest` once every role is ported (plan
 * 23.1-15 closes D-19 for the pirates, plan 25-13 the law reach): an entry
 * only the pirate and law roles reach is `port`, or a recorded `cut` that
 * names its FIDELITY row; it is never `unreached` or a cut with no row, except
 * the station's traffic entry (`STATION_UNREACHED`), which is `unreached`.
 */
export function statusProblems(manifest: AiManifest): string[] {
  const problems: string[] = [];
  const rows = (
    section: string,
    table: Readonly<
      Record<
        string,
        { readonly roles: readonly AiRole[] } & ManifestDisposition
      >
    >,
  ): [string, readonly AiRole[], ManifestDisposition][] =>
    Object.entries(table).map(([key, entry]) => [
      `${section}.${key}`,
      entry.roles,
      entry,
    ]);
  for (const [key, roles, entry] of [
    ...rows("functions", manifest.functions),
    ...rows("drawSites", manifest.drawSites),
    ...rows("engineCalls", manifest.engineCalls),
  ]) {
    if (roles.some((r) => PHASE_23_ROLES.includes(r))) continue;
    const listed = STATION_UNREACHED.some(
      (name) => key === `functions.${name}`,
    );
    if (listed && entry.status !== "unreached") {
      problems.push(
        `${key}: ${entry.status} but listed unreached (the station's traffic entry)`,
      );
    }
    if (!listed && entry.status === "unreached") {
      problems.push(
        `${key}: unreached but reached only by ${roles.join(", ")}, whose trees are ported`,
      );
    }
    if (entry.status === "cut" && entry.fidelity === undefined) {
      problems.push(
        `${key}: cut with no FIDELITY row but reached only by ${roles.join(", ")}`,
      );
    }
  }
  return problems;
}

/**
 * The reachable draw sites of `manifest` that no fixture's `draw` entries
 * reach and that the manifest does not mark `unreached` with a reason.
 */
export function uncoveredDrawSites(
  manifest: AiManifest,
  fixtures: readonly AiFixture[],
): string[] {
  const drawn = new Set(
    fixtures.flatMap((f) =>
      f.trace.flatMap((e) => (e.type === "draw" ? [e.site] : [])),
    ),
  );
  return Object.entries(manifest.drawSites)
    .filter(([site, entry]) => !drawn.has(site) && entry.status !== "unreached")
    .map(([site]) => site);
}

function fixture(id: string): AiFixture {
  const found = FIXTURES.find((f) => f.id === id);
  if (found === undefined) {
    throw new Error(`fixture ${id} is not committed`);
  }
  return found.fixture;
}

type Of<T extends TraceEntry["type"]> = Extract<TraceEntry, { type: T }>;

function entries<T extends TraceEntry["type"]>(f: AiFixture, type: T): Of<T>[] {
  return f.trace.filter((e): e is Of<T> => e.type === type);
}

/**
 * The problems of every distinct draw site over `fixtures`: a site must be
 * `Resources/(Scripts|AIs)/<file>.js:<line>:<column>` naming a pinned file,
 * with `line` inside the file's line count in the fixture header.
 */
export function drawSiteProblems(fixtures: readonly AiFixture[]): string[] {
  const problems: string[] = [];
  for (const f of fixtures) {
    const lines = new Map(f.header.scripts.map((s) => [s.file, s.lines]));
    for (const draw of entries(f, "draw")) {
      const match = DRAW_SITE_PATTERN.exec(draw.site);
      const file = match?.[1] ?? "";
      const line = Number(match?.[2] ?? "0");
      const count = lines.get(file);
      if (match === null || count === undefined || line < 1 || line > count) {
        problems.push(`${f.scenario.id}: ${draw.site}`);
      }
    }
  }
  return problems;
}

describe("priority-AI oracle fixtures", () => {
  it("the fixtures plans 23-03, 23-07, 23-10 and 25-04 record are committed", () => {
    for (const id of REQUIRED) {
      expect(FIXTURES.map((f) => f.id)).toContain(id);
    }
  });

  it.each(FIXTURES.map((f) => [f.id, f.fixture] as const))(
    "%s is pinned, complete and names its own path",
    (id, f) => {
      expect(f.scenario.id).toBe(id);
      expect(f.header.pin).toBe(AI_ORACLE_PIN);
      expect(f.header.scripts.map((s) => [s.file, s.sha256])).toEqual(
        AI_SCRIPT_FILES.map((file) => [file, AI_SCRIPT_SHA256[file]]),
      );
      expect(f.inventory.missing).toEqual([]);
    },
  );

  it.each(FIXTURES.map((f) => [f.id, f.fixture] as const))(
    "%s takes each ship's draws in order from its scripted sequence",
    (_id, f) => {
      for (const { ship, values } of f.draws) {
        const taken = entries(f, "draw").filter((d) => d.ship === ship);
        expect(taken.map((d) => d.index)).toEqual(taken.map((_, i) => i));
        expect(taken.map((d) => d.value)).toEqual(
          values.slice(0, taken.length),
        );
      }
    },
  );

  it.each(FIXTURES.map((f) => [f.id, f.fixture] as const))(
    "%s wakes each ship on the first tick strictly past its wake time",
    (_id, f) => {
      for (const wake of entries(f, "wake")) {
        expect(wake.tick / TICKS_PER_SECOND).toBeGreaterThan(
          wake.wakeTimeWritten,
        );
        expect((wake.tick - 1) / TICKS_PER_SECOND).toBeLessThanOrEqual(
          wake.wakeTimeWritten,
        );
      }
    },
  );

  it("draw sites are well formed and inside their pinned file", () => {
    expect(drawSiteProblems(FIXTURES.map((f) => f.fixture))).toEqual([]);
  });

  it("every reachable draw site of the manifest is drawn in a fixture or marked unreached with a reason", () => {
    expect(
      uncoveredDrawSites(
        MANIFEST,
        FIXTURES.map((f) => f.fixture),
      ),
    ).toEqual([]);
    // Every one of the 29 is recorded: none needs an unreached reason.
    expect(
      Object.values(MANIFEST.drawSites).filter((d) => d.status === "unreached"),
    ).toEqual([]);
  });

  it("the coverage check fails when a fixture's only draw at a site is removed, and an unreached reason clears it", () => {
    const site = `${AI_LIBRARY_FILE}:998:12`;
    const holders = FIXTURES.filter((f) =>
      entries(f.fixture, "draw").some((d) => d.site === site),
    );
    expect(holders.map((f) => f.id)).toEqual([
      "pirate/attack-responses",
      "police/offence-player-friendly-fire",
    ]);
    const without = FIXTURES.map((f) => ({
      ...f.fixture,
      trace: f.fixture.trace.filter(
        (e) => !(e.type === "draw" && e.site === site),
      ),
    }));
    expect(uncoveredDrawSites(MANIFEST, without)).toEqual([site]);
    const entry = MANIFEST.drawSites[site];
    if (entry === undefined) {
      throw new Error(`the manifest lacks ${site}`);
    }
    const explained: AiManifest = {
      ...MANIFEST,
      drawSites: {
        ...MANIFEST.drawSites,
        [site]: {
          function: entry.function,
          roles: entry.roles,
          status: "unreached",
          reason: "a reason",
        },
      },
    };
    expect(uncoveredDrawSites(explained, without)).toEqual([]);
  });

  it("the draw-site check refuses a malformed or out-of-file site", () => {
    const calm = fixture("trader/calm-dock");
    const withSite = (site: string): AiFixture => ({
      ...calm,
      trace: calm.trace.map((e) => (e.type === "draw" ? { ...e, site } : e)),
    });
    expect(
      drawSiteProblems([withSite("oolite-priorityai.js:578")]),
    ).not.toEqual([]);
    expect(
      drawSiteProblems([withSite(`${AI_LIBRARY_FILE}:999999:1`)]),
    ).not.toEqual([]);
  });
});

describe("the reachability manifest (plan 23-10)", () => {
  it("is pinned and counts what 23-RESEARCH's walk counted", () => {
    expect(MANIFEST.header.pin).toBe(AI_ORACLE_PIN);
    expect(MANIFEST.header.scripts.map((s) => [s.file, s.sha256])).toEqual(
      AI_SCRIPT_FILES.map((file) => [file, AI_SCRIPT_SHA256[file]]),
    );
    // 23-RESEARCH "Engine Port Inventory": trader 123, escort 104, pirate
    // 130, pirate fighter 119, pirate freighter 138, pirate interceptor 121;
    // union 185; 25 reachable Math.random() sites of 36. Each count is one
    // higher since plan 25-04: the walk of Phase 23 read `allied` (:601-658) as
    // a part of the constructor. The law roles come on top. Plan 32-06 added
    // the shuttle role: 91 functions, one of them new to the union
    // (`configurationSelectShuttleDestination`), and its draw site (:4305).
    expect(MANIFEST.totals).toEqual({
      functions: {
        trader: 124,
        escort: 105,
        pirate: 131,
        pirateFighter: 120,
        pirateFreighter: 139,
        pirateInterceptor: 122,
        police: 128,
        hunter: 122,
        defence: 95,
        shuttle: 91,
        station: 49,
      },
      union: 231,
      drawSites: { reachable: 29, all: 36 },
    });
    expect(Object.keys(MANIFEST.functions)).toHaveLength(231);
    expect(Object.keys(MANIFEST.drawSites)).toHaveLength(29);
  });

  it("has its own entry for `allied`, which every role reaches, and ends the constructor at its brace (:590)", () => {
    expect(MANIFEST.functions.allied).toMatchObject({
      lines: [601, 658],
      place: "prototype",
      status: "port",
    });
    expect(MANIFEST.functions.PriorityAIController?.lines).toEqual([38, 590]);
  });

  it("every status follows the rule: the pirate-only reach is ported, its one recorded cut aside (D-19 closed by plan 23.1-15)", () => {
    expect(statusProblems(MANIFEST)).toEqual([]);
    // A law role does not count either way: it shares some of these functions,
    // and its own are not pirate functions (plan 25-04).
    const pirateOnly = Object.entries(MANIFEST.functions).filter(
      ([, f]) =>
        f.roles.some((r) => PIRATE_ROLES.includes(r)) &&
        !f.roles.some((r) => PHASE_23_ROLES.includes(r)),
    );
    // 23-RESEARCH group D: the 45 pirate-only functions.
    expect(pirateOnly).toHaveLength(45);
    expect(
      pirateOnly.filter(([, f]) => f.status !== "port").map(([name]) => name),
    ).toEqual(["conditionInNovaSpace"]);
  });

  it("the status check catches a pirate-only entry marked unreached and a pirate-only cut with no FIDELITY row", () => {
    const rob = MANIFEST.functions.behaviourRobTarget;
    const nova = MANIFEST.functions.conditionInNovaSpace;
    if (rob === undefined || nova?.status !== "cut") {
      throw new Error(
        "the manifest lacks behaviourRobTarget or the conditionInNovaSpace cut",
      );
    }
    const bare: typeof nova = { ...nova };
    delete bare.fidelity;
    const broken: AiManifest = {
      ...MANIFEST,
      functions: {
        ...MANIFEST.functions,
        behaviourRobTarget: {
          ...rob,
          status: "unreached",
          reason: "a synthetic mutation",
        },
        conditionInNovaSpace: bare,
      },
    };
    expect(statusProblems(broken)).toEqual([
      "functions.behaviourRobTarget: unreached but reached only by pirate, pirateFreighter, whose trees are ported",
      "functions.conditionInNovaSpace: cut with no FIDELITY row but reached only by pirate, pirateFreighter, hunter",
    ]);
  });

  it("the status check holds the station's traffic entry unreached and no other station function (plan 25-13)", () => {
    // Arrange
    const traffic = MANIFEST.functions.behaviourStationManageTraffic;
    const distress = MANIFEST.functions.behaviourStationRespondToDistressCall;
    if (traffic?.status !== "unreached" || distress === undefined) {
      throw new Error(
        "the manifest lacks the station's traffic or distress entry",
      );
    }
    const { kind, lines, place, roles, engineCalls } = traffic;
    const broken: AiManifest = {
      ...MANIFEST,
      functions: {
        ...MANIFEST.functions,
        behaviourStationManageTraffic: {
          kind,
          lines,
          place,
          roles,
          engineCalls,
          status: "port",
        },
        behaviourStationRespondToDistressCall: {
          ...distress,
          status: "unreached",
          reason: "a synthetic mutation",
        },
      },
    };

    // Act
    const problems = statusProblems(broken);

    // Assert
    expect(STATION_UNREACHED).toEqual([
      "behaviourStationManageTraffic",
      "configurationStationReduceAlertLevel",
    ]);
    expect(problems).toEqual([
      "functions.behaviourStationManageTraffic: port but listed unreached (the station's traffic entry)",
      "functions.behaviourStationRespondToDistressCall: unreached but reached only by station, whose trees are ported",
    ]);
  });

  it("marks the main station's patrol entry and its launch as ported (plan 26-11)", () => {
    const entry = MANIFEST.functions.behaviourStationLaunchPatrol?.status;
    const launch = MANIFEST.engineCalls.launchPatrol?.status;

    expect(`${String(entry)}, ${String(launch)}`).toBe("port, port");
  });

  it("D-18: each event names its producer and owner; patrolReportIn, the one without a producer, says so", () => {
    expect(MANIFEST.events.offenceCommittedNearby).toMatchObject({
      direction: "inbound",
      producer: ["src/sim/world/offence.ts"],
      owner: "Phase 25 (police and station AI)",
    });
    expect(MANIFEST.events.shipLaunchedEscapePod).toMatchObject({
      direction: "inbound",
      producer: ["src/sim/world/abandon.ts"],
    });
    expect(MANIFEST.events.shipLaunchedEscapePod?.owner).toMatch(/^AI-10/);
    expect(MANIFEST.events.patrolReportIn).toMatchObject({
      direction: "outbound",
      producer: "none",
      owner: "permanent cut (FIDELITY E-328)",
    });
    expect(MANIFEST.engineCalls.patrolReportIn).toMatchObject({
      status: "cut",
      owner: "permanent cut (FIDELITY E-328)",
      fidelity: "E-328",
    });
    // Oolite's shipBeingAttacked is Wegolite's shipAttacked.
    expect(
      MANIFEST.events.shipBeingAttacked?.direction === "inbound" &&
        MANIFEST.events.shipBeingAttacked.wegoliteName,
    ).toBe("shipAttacked");
  });

  it("engine calls whose result the scripts use say what they return", () => {
    expect(MANIFEST.engineCalls.exitSystem).toMatchObject({
      resultUsed: true,
      returns: "boolean",
    });
    expect(MANIFEST.engineCalls.offerToEscort).toMatchObject({
      resultUsed: true,
      returns: "boolean",
    });
    for (const [member, call] of Object.entries(MANIFEST.engineCalls)) {
      expect([member, call.returns !== undefined]).toEqual([
        member,
        call.resultUsed,
      ]);
    }
  });
});

describe("trader/calm-dock", () => {
  const f = fixture("trader/calm-dock");

  it("starts the trader, then draws the player role (:1200) and the first wake (:578)", () => {
    expect(f.trace[0]).toEqual({ type: "start", ship: 1, tick: 0 });
    const sites = entries(f, "draw").map((d) => d.site.split(":")[1]);
    expect(sites.slice(0, 2)).toEqual(["1200", "578"]);
    expect(entries(f, "draw")[0]?.site.startsWith(`${AI_LIBRARY_FILE}:`)).toBe(
      true,
    );
  });

  it("chooses the docking entry and asks for docking instructions", () => {
    expect(entries(f, "walk").map((w) => w.behaviour)).toContain(
      "behaviourDockWithStation",
    );
    expect(
      entries(f, "call").some((c) => c.member === "requestDockingInstructions"),
    ).toBe(true);
  });
});

describe("core/reconsider-bands", () => {
  const f = fixture("core/reconsider-bands");

  it("records, per accuracy band, the wake reconsiderNow wrote: clock + 0.1 + (10 - accuracy) / 10", () => {
    const bands = f.facts.ships.map((s) => s.accuracy).sort((a, b) => a - b);
    expect(bands).toEqual(Array.from({ length: 16 }, (_, i) => i - 5));
    for (const ship of f.facts.ships) {
      const wakes = entries(f, "wake").filter((w) => w.ship === ship.id);
      const first = wakes[0];
      expect(first).toBeDefined();
      const clock = (first?.tick ?? 0) / TICKS_PER_SECOND;
      const expected = clock + (0.1 + (10 - ship.accuracy) / 10);
      expect(wakes.map((w) => w.wakeTimeWritten)).toContain(expected);
    }
  });
});

/** The results the scripted function `fn` returned, in trace order. */
function results(f: AiFixture, fn: string): unknown[] {
  return entries(f, "eval")
    .filter((e) => e.fn === fn)
    .map((e) => e.result);
}

describe("trader route decisions (plan 23-07, D-15)", () => {
  it("the plain-trader boundary pair records opposite results of the >= 0 test", () => {
    expect(
      results(
        fixture("trader/plain-boundary-low"),
        "conditionCargoIsProfitableHere",
      )[0],
    ).toBe(false);
    expect(
      results(
        fixture("trader/plain-boundary-high"),
        "conditionCargoIsProfitableHere",
      )[0],
    ).toBe(true);
    for (const id of [
      "trader/plain-boundary-low",
      "trader/plain-boundary-high",
    ]) {
      const ship = fixture(id).facts.ships[0];
      expect(ship?.homeSystem).toBe(ship?.destinationSystem);
    }
  });

  it("the courier in transit returns false before the hold is summed (no cached profit)", () => {
    const f = fixture("trader/courier-transit");
    const evals = entries(f, "eval");
    const answers = results(f, "conditionCargoIsProfitableHere");
    expect(answers.length).toBeGreaterThan(0);
    expect(answers.every((r) => r === false)).toBe(true);
    // The sum caches its answer in __ltcache; the short-circuit never does.
    expect(
      evals.some(
        (e) => "oolite_conditionCargoIsProfitableHere" in e.entry.ltcache,
      ),
    ).toBe(false);
  });

  it("an empty hold caches false", () => {
    const f = fixture("trader/empty-hold");
    expect(results(f, "conditionCargoIsProfitableHere")[0]).toBe(false);
    expect(f.facts.ships[0]?.cargoSpaceUsed).toBe(0);
  });

  it("a blocked jump delivers shipWitchspaceBlocked to the trader itself and exitSystem returns false", () => {
    const f = fixture("trader/jump-blocked");
    const blocked = entries(f, "event").filter(
      (e) => e.name === "shipWitchspaceBlocked",
    );
    expect(blocked.length).toBe(1);
    expect(blocked[0]?.from).toBe(blocked[0]?.to);
    expect(
      entries(f, "call")
        .filter((c) => c.member === "exitSystem")
        .map((c) => c.returned),
    ).toEqual([false]);
  });

  it("the losing trader's argument-less exitSystem draws the destination at ShipEntityAI.m:2433 and returns true", () => {
    const f = fixture("trader/losing-flees-witchspace");
    const exits = entries(f, "call").filter((c) => c.member === "exitSystem");
    expect(exits.map((c) => [c.args, c.returned])).toEqual([[[], true]]);
    expect(entries(f, "engineDraw").map((d) => d.site)).toEqual([
      "src/Core/Entities/ShipEntityAI.m:2433",
    ]);
  });

  it("the outbound jumps return true and notify the group", () => {
    for (const id of [
      "trader/not-profitable-jump",
      "trader/jump-waits-for-escorts",
      "trader/courier-transit",
    ]) {
      const calls = entries(fixture(id), "call").map((c) => c.member);
      expect(calls).toContain("notifyGroupOfWormhole");
      expect(
        entries(fixture(id), "call").find((c) => c.member === "exitSystem")
          ?.returned,
      ).toBe(true);
    }
    expect(
      results(
        fixture("trader/jump-waits-for-escorts"),
        "conditionAllEscortsInFlight",
      ),
    ).toEqual([false, true, true]);
  });
});

/** Swap ship ids `a` and `b` everywhere a value names a ship. */
function swapIds(value: unknown, a: number, b: number, key = ""): unknown {
  const swap = (n: unknown): unknown => (n === a ? b : n === b ? a : n);
  if (Array.isArray(value)) {
    const ids = ["defenseTargets", "escorts", "ships"].includes(key);
    return value.map((item: unknown) =>
      ids && typeof item === "number" ? swap(item) : swapIds(item, a, b),
    );
  }
  if (typeof value === "string") {
    return value === `#${String(a)}`
      ? `#${String(b)}`
      : value === `#${String(b)}`
        ? `#${String(a)}`
        : value;
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        ["id", "ship", "target", "aggressor", "leader"].includes(k)
          ? swap(v)
          : swapIds(v, a, b, k),
      ]),
    );
  }
  return value;
}

function byShip<T extends { ship: number }>(items: readonly T[]): T[] {
  return [...items].sort((x, y) => x.ship - y.ship);
}

describe("combat, help and comms (plan 23-07, D-16, D-21, D-22)", () => {
  it("self-delivered help: the lone requester and the grouped requester get their own helpRequestReceived", () => {
    for (const id of ["group/help-self", "group/help-member-self"]) {
      const self = entries(fixture(id), "event").filter(
        (e) => e.name === "helpRequestReceived" && e.from === e.to,
      );
      expect(self.length).toBeGreaterThan(0);
    }
    // The grouped requester (#2) is reached at its enumeration position.
    const fanOut = entries(fixture("group/help-member-self"), "event").filter(
      (e) => e.name === "helpRequestReceived" && e.from === 2,
    );
    expect(fanOut.map((e) => e.to)).toEqual([1, 2, 3]);
  });

  it("the same-tick pair differs only in id order and delivers help nested in the requester's think", () => {
    const low = fixture("group/help-same-tick-low-first");
    const high = fixture("group/help-same-tick-high-first");
    const swapped = swapIds(
      {
        facts: low.facts,
        changes: low.changes,
        injections: low.injections,
        draws: low.draws,
      },
      1,
      2,
    ) as Pick<AiFixture, "facts" | "changes" | "injections" | "draws">;
    expect({
      ...swapped,
      facts: {
        ...swapped.facts,
        ships: [...swapped.facts.ships].sort((x, y) => x.id - y.id),
      },
      injections: byShip(swapped.injections),
      draws: byShip(swapped.draws),
    }).toEqual({
      facts: high.facts,
      changes: high.changes,
      injections: byShip(high.injections),
      draws: byShip(high.draws),
    });
    for (const f of [low, high]) {
      const help = entries(f, "event").filter(
        (e) => e.name === "helpRequestReceived",
      );
      expect(help.length).toBe(2);
      expect(help.every((e) => e.depth >= 1)).toBe(true);
      const wakes = entries(f, "wake").filter((w) => w.tick === 321);
      expect(wakes.map((w) => w.ship)).toEqual([1, 2]);
    }
  });

  it("noteDistraction posts shipAttackerDistracted to the old target before the switch", () => {
    const f = fixture("group/attacker-distracted");
    const distracted = entries(f, "event").filter(
      (e) => e.name === "shipAttackerDistracted",
    );
    expect(distracted.map((e) => [e.from, e.to, e.args])).toEqual([
      [1, 2, [{ ref: "#3" }]],
    ]);
  });

  it("repelling succeeded: the trader's own shipTargetLost first, then each escort's, and none at :3530", () => {
    const f = fixture("trader/repels-attacker");
    const leader = f.facts.ships.find((s) => s.id === 1);
    expect(leader?.escorts).toEqual([2, 3]);
    expect(leader?.group).toBeNull();
    const walk = entries(f, "walk").find(
      (w) => w.ship === 1 && w.behaviour === "behaviourRepelCurrentTarget",
    );
    const lost = entries(f, "event").filter(
      (e) => e.name === "shipTargetLost" && e.from === 1,
    );
    expect(walk).toBeDefined();
    expect(lost.map((e) => [e.to, e.args])).toEqual([
      [1, [{ ref: "#4" }]],
      [2, [{ ref: "#4" }]],
      [3, [{ ref: "#4" }]],
    ]);
    expect(
      entries(f, "event").filter(
        (e) => e.name === "shipTargetLost" && e.to === 1 && e.from === 1,
      ).length,
    ).toBe(1);
  });

  it("an attack on a docking trader clears the station target inside the response (R2-H3)", () => {
    const f = fixture("trader/attacked-while-docking");
    expect(f.facts.ships.find((s) => s.id === 2)?.target).toBe(1);
    const attackAt = f.trace.findIndex(
      (e) => e.type === "event" && e.name === "shipBeingAttacked",
    );
    const attack = f.trace[attackAt];
    const lost = f.trace
      .slice(attackAt)
      .find((e) => e.type === "event" && e.name === "shipTargetLost");
    expect(attack?.type === "event" ? attack.depth : -1).toBe(0);
    expect(
      lost?.type === "event" ? [lost.from, lost.to, lost.args] : [],
    ).toEqual([1, 1, [{ ref: "#100" }]]);
    expect(lost?.type === "event" ? lost.depth : 0).toBeGreaterThan(0);
    const response = entries(f, "eval").find(
      (e) => e.fn === "responseComponent_standard_shipBeingAttacked",
    );
    expect(response?.draws).toEqual([]);
  });

  it("the distress call draws its messageTime gate at ShipEntityAI.m:693 and reaches the scanned trader", () => {
    const f = fixture("group/distress");
    expect(entries(f, "engineDraw").map((d) => d.site)).toEqual([
      "src/Core/Entities/ShipEntityAI.m:693",
    ]);
    expect(
      entries(f, "event")
        .filter((e) => e.name === "distressMessageReceived")
        .map((e) => [e.from, e.to]),
    ).toEqual([[1, 2]]);
  });

  it("the comms windows let through priority 3, 2, 3, then 4 after 60 s of silence", () => {
    const sent = entries(fixture("trader/comms-windows"), "comms").filter(
      (c) => c.sent,
    );
    expect(sent.map((c) => c.priority)).toEqual([3, 2, 3, 4]);
  });

  it("paying off pirates dumps the demanded cargo and broadcasts the acceptance", () => {
    const f = fixture("trader/pays-off-pirates");
    expect(
      entries(f, "call")
        .filter((c) => c.member === "dumpCargo")
        .map((c) => c.args),
    ).toEqual([[2]]);
    expect(
      entries(f, "comms").find((c) => c.key === "oolite_agreeingToDumpCargo")
        ?.sent,
    ).toBe(true);
  });

  it("the player term enters the odds before the first shipInRoleCategory(player) and not after (R2-M6)", () => {
    const f = fixture("core/player-threat");
    expect(f.facts.player.score).toBeGreaterThan(0);
    const odds = entries(f, "eval").filter(
      (e) => e.fn === "conditionThreatOdds",
    );
    expect(odds.length).toBeGreaterThanOrEqual(2);
    const [first, second] = odds;
    const written = (e: typeof first): unknown =>
      e?.params.find((p) => p.key === "threat_odds")?.value;
    expect(first?.entry.playerRole).toBeUndefined();
    expect(second?.entry.playerRole).toBe("player-unknown");
    // us / (them + the player term) against us / them.
    expect(written(first)).toBeCloseTo(4.1 / (2.6 + 64 ** 0.33 / 10), 12);
    expect(written(second)).toBeCloseTo(4.1 / 2.6, 12);
  });
});

/** The `file:line` of each draw a ship took, in order (column dropped). */
function drawLines(f: AiFixture, ship: number): string[] {
  return entries(f, "draw")
    .filter((d) => d.ship === ship)
    .map((d) => d.site.split(":").slice(0, 2).join(":"));
}

describe("escorts, the shared player role and startup (plan 23-07)", () => {
  it("every fixture directory present parses, and the four role directories are populated", () => {
    const dirs = new Set(FIXTURES.map((f) => f.id.split("/")[0]));
    for (const dir of ["core", "escort", "group", "trader"]) {
      expect(dirs).toContain(dir);
    }
    expect(
      FIXTURES.every((f) => f.fixture.inventory.missing.length === 0),
    ).toBe(true);
  });

  it("escorts in formation escort the mother; under attack they repel, when it attacks they destroy", () => {
    const behaviours = (id: string, ship: number): string[] =>
      entries(fixture(id), "walk")
        .filter((w) => w.ship === ship)
        .map((w) => w.behaviour);
    expect(behaviours("escort/formation", 2)[0]).toBe(
      "behaviourEscortMothership",
    );
    expect(behaviours("escort/mother-attacked", 2)[0]).toBe(
      "behaviourRepelCurrentTarget",
    );
    expect(behaviours("escort/mother-attacking", 2)[0]).toBe(
      "behaviourDestroyCurrentTarget",
    );
    for (const id of ["escort/mother-killed", "escort/mother-retired"]) {
      const walks = behaviours(id, 2);
      expect(walks[0]).toBe("behaviourEscortMothership");
      expect(walks.at(-1)).toBe("behaviourDockWithStation");
      expect(results(fixture(id), "conditionIsEscorting").at(-1)).toBe(false);
    }
  });

  it("dockEscorts posts escortDock 1.5 s and 4.5 s to the escorts in escort order", () => {
    const docks = entries(fixture("escort/escort-dock"), "event").filter(
      (e) => e.name === "escortDock",
    );
    expect(docks.map((e) => [e.from, e.to, e.args])).toEqual([
      [1, 2, [1.5]],
      [1, 3, [4.5]],
    ]);
  });

  it("a jumping mother suggests its wormhole to each escort, which then requests entry", () => {
    const suggested = entries(
      fixture("escort/wormhole-suggested"),
      "event",
    ).filter((e) => e.name === "wormholeSuggested");
    expect(suggested.map((e) => e.to).slice(0, 2)).toEqual([2, 3]);
    expect(
      results(
        fixture("escort/witchspace-entry-requested"),
        "conditionWitchspaceEntryRequested",
      ),
    ).toContain(true);
  });

  it("the unpowered scan skips the cargo pod", () => {
    const f = fixture("escort/scan-ignores-pod");
    const pod = f.facts.ships.find((s) => s.scanClass === "CLASS_CARGO");
    const scans = entries(f, "param").filter(
      (p) => p.key === "oolite_scanResults",
    );
    expect(pod).toBeDefined();
    expect(scans.length).toBeGreaterThan(0);
    for (const scan of scans) {
      expect(scan.value).toEqual([{ ref: "#3" }]);
    }
  });

  it("an accepted offer returns true, tells the mother and delivers escortAccepted to the offerer itself", () => {
    const f = fixture("escort/offer-accepted");
    expect(f.facts.ships.find((s) => s.id === 1)?.maxEscorts).toBeGreaterThan(
      0,
    );
    expect(
      entries(f, "call")
        .filter((c) => c.member === "offerToEscort")
        .map((c) => c.returned),
    ).toEqual([true]);
    const events = entries(f, "event").filter((e) =>
      ["shipAcceptedEscort", "escortAccepted"].includes(e.name),
    );
    expect(events.map((e) => [e.name, e.from, e.to])).toEqual([
      ["shipAcceptedEscort", 2, 1],
      ["escortAccepted", 2, 2],
    ]);
  });

  it("the leader decides the player's role once; its followers copy it without a draw (D8)", () => {
    const f = fixture("group/shared-player-role");
    const roles = entries(f, "intership").filter(
      (e) => e.key === "oolite_player_role",
    );
    expect(roles.map((e) => [e.ship, e.value])).toEqual([
      [1, "player-unknown"],
      [1, "player-unknown"],
      [2, "player-unknown"],
      [3, "player-unknown"],
    ]);
    expect(drawLines(f, 1)[0]).toBe(
      "Resources/Scripts/oolite-priorityai.js:1184",
    );
    for (const ship of [2, 3]) {
      expect(drawLines(f, ship)).toEqual([
        "Resources/Scripts/oolite-priorityai.js:578",
      ]);
    }
  });

  it("the startup pair differs only in id order and in the escort's playerRoleAssessment draw", () => {
    const leaderFirst = fixture("group/startup-leader-first");
    const escortFirst = fixture("group/startup-escort-first");
    const swapped = swapIds(
      { facts: leaderFirst.facts, draws: leaderFirst.draws },
      1,
      2,
    ) as Pick<AiFixture, "facts" | "draws">;
    expect({
      facts: {
        ...swapped.facts,
        ships: [...swapped.facts.ships].sort((x, y) => x.id - y.id),
      },
      draws: byShip(swapped.draws),
    }).toEqual({ facts: escortFirst.facts, draws: byShip(escortFirst.draws) });
    const lib = "Resources/Scripts/oolite-priorityai.js";
    // Leader #1 first: the escort (#2) copies the leader's role.
    expect(drawLines(leaderFirst, 1)).toEqual([`${lib}:1184`, `${lib}:578`]);
    expect(drawLines(leaderFirst, 2)).toEqual([`${lib}:578`]);
    // Escort #1 first: its leader (#2) has no oolite_intership yet.
    expect(drawLines(escortFirst, 1)).toEqual([`${lib}:1200`, `${lib}:578`]);
    expect(drawLines(escortFirst, 2)).toEqual([`${lib}:1184`, `${lib}:578`]);
  });
});

describe("the pirate and pirate fighter roles (plan 23-10, D-19)", () => {
  const behaviours = (id: string, ship: number): string[] =>
    entries(fixture(id), "walk")
      .filter((w) => w.ship === ship)
      .map((w) => w.behaviour);
  const sitesOf = (id: string, ship: number): string[] =>
    entries(fixture(id), "draw")
      .filter((d) => d.ship === ship)
      .map((d) => d.site.split(":").slice(1, 2).join(""));
  const calls = (id: string, ship: number, member: string) =>
    entries(fixture(id), "call").filter(
      (c) => c.ship === ship && c.member === member && c.on === undefined,
    );
  const interships = (id: string) =>
    entries(fixture(id), "intership").filter((e) =>
      ["cargodemand", "cargodemanded"].includes(e.key),
    );

  it("every pirate scenario is recorded with no cargo pod present", () => {
    for (const { id, fixture: f } of FIXTURES.filter((x) =>
      x.id.startsWith("pirate/"),
    )) {
      expect([
        id,
        f.facts.ships.some((s) => s.scanClass === "CLASS_CARGO"),
      ]).toEqual([id, false]);
      expect(f.scenario.description).toContain("No cargo pod is present");
    }
  });

  it("a lone pirate off the lanes draws its lurk code (:4586) and remembers the point, without yet flying to it", () => {
    expect(sitesOf("pirate/lurk", 1)).toContain("4586");
    expect(behaviours("pirate/lurk", 1)).toEqual([
      "behaviourApproachDestination",
    ]);
    // 0.75 picks LANE_PS (:4586-4603), whose engine answer the facts give;
    // the first call only stores it (:4604), the destination is set on the
    // next think (:4560).
    const lurk = entries(fixture("pirate/lurk"), "param").filter(
      (p) => p.key === "oolite_pirateLurk",
    );
    expect(lurk.map((p) => p.value)).toEqual([{ v: [-1500, 900, -300000] }]);
    expect(
      entries(fixture("pirate/lurk"), "set").filter(
        (s) => s.member === "destination",
      ),
    ).toEqual([]);
  });

  it("the victim scan finds a victim from its offset draw but the odds are not good, so the pirate lurks", () => {
    expect(
      results(
        fixture("pirate/victim-scan"),
        "conditionScannerContainsPirateVictims",
      ),
    ).toContain(true);
    expect(
      results(fixture("pirate/victim-scan"), "conditionCombatOddsGood"),
    ).toEqual([false]);
    expect(behaviours("pirate/victim-scan", 3)).toEqual([
      "behaviourApproachDestination",
    ]);
    expect(interships("pirate/victim-scan")).toEqual([]);
  });

  it("good odds rob with Oolite's demand: ceil(20/20 x (1 + 0.5 + 5/8)) = 3, recorded on the pirate and written to the victim", () => {
    const id = "pirate/rob-odds-good";
    expect(behaviours(id, 1)).toEqual(["behaviourRobTarget"]);
    expect(sitesOf(id, 1)).toContain("3619");
    expect(sitesOf(id, 1)).not.toContain("3624");
    expect(interships(id).map((e) => [e.ship, e.by, e.key, e.value])).toEqual([
      [1, 1, "cargodemanded", 3],
      [2, 1, "cargodemand", 3],
    ]);
    expect(
      entries(fixture(id), "comms")
        .filter((c) => c.sent)
        .map((c) => [c.key, c.priority]),
    ).toEqual([["oolite_makePirateDemand", 1]]);
  });

  it("excellent odds take the second draw (:3624): ceil(2.125 x 1.5) = 4, recorded with the group leader", () => {
    const id = "pirate/rob-odds-excellent";
    expect(behaviours(id, 1)).toEqual(["behaviourRobTarget"]);
    expect(sitesOf(id, 1)).toEqual(expect.arrayContaining(["3619", "3624"]));
    expect(interships(id).map((e) => [e.ship, e.by, e.key, e.value])).toEqual([
      [1, 1, "cargodemanded", 4],
      [4, 1, "cargodemand", 4],
    ]);
  });

  it("the pirate's target hears the demand and attacks the hostile sender (commsMessageReceived, :5024-5035)", () => {
    const id = "pirate/comms-target-attacks";
    const heard = entries(fixture(id), "event").filter(
      (e) => e.name === "commsMessageReceived",
    );
    expect(heard.map((e) => [e.from, e.to])).toEqual([[2, 1]]);
    expect(calls(id, 1, "performAttack")).toHaveLength(1);
    expect(
      entries(fixture(id), "set").some(
        (s) =>
          s.ship === 1 &&
          s.member === "target" &&
          JSON.stringify(s.value) === '{"ref":"#2"}',
      ),
    ).toBe(true);
    // Without the trader's handlers the same broadcast is not observed.
    expect(
      entries(fixture("pirate/rob-odds-good"), "event").filter(
        (e) => e.name === "commsMessageReceived",
      ),
    ).toEqual([]);
  });

  it("a losing pirate flees; one with a hunter on its scanner leaves its vicinity", () => {
    expect(behaviours("pirate/losing-flees", 1)).toEqual([
      "behaviourFleeCombat",
    ]);
    expect(calls("pirate/losing-flees", 1, "performFlee")).toHaveLength(1);
    expect(behaviours("pirate/hunters-on-scanner", 1)).toEqual([
      "behaviourLeaveVicinityOfTarget",
    ]);
  });

  it("with enough loot and a hostile station the pirate selects the planet through the undefined conditionPlanetExists entry and lands", () => {
    const id = "pirate/enough-loot-planet";
    expect(sitesOf(id, 1)).toContain("4223");
    expect(behaviours(id, 1)).toEqual([
      "behaviourReconsider",
      "behaviourLandOnPlanet",
    ]);
    expect(calls(id, 1, "performLandOnPlanet")).toHaveLength(1);
  });

  it("a pirate follower follows its leader (:3354) and a fighter its mothership", () => {
    const id = "pirate/fighter-follow-leader";
    expect(behaviours(id, 2)).toEqual(["behaviourFollowGroupLeader"]);
    expect(sitesOf(id, 2)).toContain("3354");
    expect(results(fixture(id), "conditionHasMothership")).toContain(true);
    expect(behaviours(id, 3)).toEqual(["behaviourApproachDestination"]);
  });

  it("when the leader dies the group appoints the ship Oolite's removal left first, the fighter", () => {
    const appointed = entries(
      fixture("pirate/fighter-leader-dies"),
      "set",
    ).filter((s) => s.on === "group:9" && s.member === "leader");
    expect(appointed.map((s) => [s.ship, s.value])).toEqual([
      [2, { ref: "#3" }],
    ]);
    expect(sitesOf("pirate/fighter-leader-dies", 3)).toContain("4223");
  });
});

describe("the pirate freighter and interceptor roles and the remaining draw sites (plan 23-10)", () => {
  const behaviours = (id: string, ship: number): string[] =>
    entries(fixture(id), "walk")
      .filter((w) => w.ship === ship)
      .map((w) => w.behaviour);
  /** The line numbers of one ship's draws, in order. */
  const lines = (id: string, ship: number): string[] =>
    entries(fixture(id), "draw")
      .filter((d) => d.ship === ship)
      .map((d) => d.site.split(":")[1] ?? "");
  const STARTUP = new Set(["492", "543", "578", "705", "1184", "1200"]);

  it("a freighter on local piracy leads the mission and robs; its fighters follow it", () => {
    const id = "pirate/freighter-lead-mission";
    expect(behaviours(id, 1)).toEqual(["behaviourRobTarget"]);
    expect(behaviours(id, 2)).toEqual(["behaviourApproachDestination"]);
    expect(results(fixture(id), "conditionHasMothership")).toContain(true);
  });

  it("low group supplies raise the loot threshold, so the freighter heads for the planet", () => {
    const id = "pirate/freighter-supplies-low";
    expect(results(fixture(id), "conditionGroupSuppliesLow")).toContain(true);
    expect(results(fixture(id), "conditionGroupHasEnoughLoot")).toContain(true);
    expect(lines(id, 1)).toContain("4223");
    expect(behaviours(id, 1)).toEqual(["behaviourReconsider"]);
  });

  it("losing half its fighters away from home sends the freighter home through the inbound jump", () => {
    const id = "pirate/freighter-attrition";
    expect(results(fixture(id), "conditionGroupAttritionReached")).toEqual(
      expect.arrayContaining([false, true]),
    );
    expect(behaviours(id, 1).at(-1)).toBe("behaviourEnterWitchspace");
  });

  it("the six spacelane patrol cases each draw at their own site (:6492-6555)", () => {
    const id = "pirate/interceptor-spacelane-patrol";
    const patrol = [1, 2, 3, 4, 5, 6].map((ship) =>
      lines(id, ship).filter((l) => !STARTUP.has(l)),
    );
    expect(patrol).toEqual([
      ["6492"],
      ["6505"],
      ["6518"],
      ["6531"],
      ["6543"],
      ["6555"],
    ]);
  });

  it("an aegis raider patrols the station without a draw and attacks a clean ship", () => {
    expect(
      lines("pirate/interceptor-station-patrol", 1).filter(
        (l) => !STARTUP.has(l),
      ),
    ).toEqual([]);
    expect(
      entries(fixture("pirate/interceptor-station-patrol"), "param").some(
        (p) => p.key === "oolite_waypointRange" && p.value === 100,
      ),
    ).toBe(true);
    expect(behaviours("pirate/interceptor-clean-ship", 1)).toEqual([
      "behaviourDestroyCurrentTarget",
    ]);
  });

  it("the attack responses draw at :5349, :5456, :5466 and, for the player's friendly fire, :998", () => {
    expect(
      lines("pirate/attack-responses", 1).filter((l) => !STARTUP.has(l)),
    ).toEqual(["5349", "5456", "5466", "998"]);
  });

  it("the trader's other two station choices draw at :4242 (an offender) and :4258 (the station walk)", () => {
    expect(lines("trader/select-station-offender", 1)).toContain("4242");
    expect(lines("trader/select-station-any", 1)).toEqual(
      expect.arrayContaining(["4233", "4258"]),
    );
  });
});

describe("core/walker", () => {
  it("walks the synthetic list to [2, t, 1] on every wake", () => {
    const walks = entries(fixture("core/walker"), "walk");
    expect(walks.length).toBeGreaterThanOrEqual(2);
    for (const walk of walks) {
      expect(walk.path).toEqual([2, "t", 1]);
      expect(walk.behaviour).toBe("behaviourWalkerIdle");
    }
  });
});
