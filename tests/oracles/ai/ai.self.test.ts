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
