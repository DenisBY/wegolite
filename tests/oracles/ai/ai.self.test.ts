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
  DRAW_SITE_PATTERN,
  type AiFixture,
  type TraceEntry,
} from "./schema.js";

const FIXTURE_DIR = fileURLToPath(new URL("./fixtures/", import.meta.url));

/** The fixtures plan 23-03 commits; later plans add more. */
const REQUIRED = [
  "core/earlier-wake",
  "core/first-wake",
  "core/ltcache-expiry",
  "core/reconsider-bands",
  "core/stale-cache-handler",
  "core/walker",
  "trader/calm-dock",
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
  it("the fixtures plan 23-03 records are committed", () => {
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

  it("draw sites are well formed and inside their pinned file (report; full coverage with the plan 23-10 manifest)", () => {
    // Report only: the list of reached sites is printed for the scenario
    // plans. The assertion that every reachable site is covered or listed as
    // unreached arrives with tests/oracles/ai/fixtures/manifest.json (plan 23-10).
    const all = FIXTURES.map((f) => f.fixture);
    const sites = [
      ...new Set(all.flatMap((f) => entries(f, "draw").map((d) => d.site))),
    ].sort();
    process.stdout.write(
      `priority-AI draw sites reached (${String(sites.length)}):\n${sites.map((s) => `  ${s}\n`).join("")}`,
    );
    expect(sites.length).toBeGreaterThan(0);
    expect(drawSiteProblems(all)).toEqual([]);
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
