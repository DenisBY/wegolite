// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The rate replay of the repopulator (Phase 26, plan 26-05, WORLD-19, T1).
 *
 * The oracle is Oolite's own `oolite-populator.js` (pin 7437f22): every
 * `tests/oracles/population/repop-fixtures/system-*.json` holds the two rate
 * tables the script left in `$repopulatorFrequencyIncoming` and
 * `$repopulatorFrequencyOutgoing` after `systemWillPopulate` (plan 26-02). The
 * port is fed the facts the same script read for that system (the population
 * fixture of the same system) and must return every rate within T1's
 * tolerance, with T1's two named exceptions (plan 26-01): the D-03 smuggler
 * pair of the isolated system g7-s162, and the assassin rate, which Oolite
 * draws per start-up and which is checked structurally here instead. A
 * mismatch is fixed in the port, never in a fixture or a threshold.
 */

import { describe, expect, it } from "vitest";

import {
  REPOPULATOR_INCOMING_KEYS,
  REPOPULATOR_OUTGOING_KEYS,
  repopulatorRates,
  type SystemFacts,
} from "../../../../src/sim/world/population/plan.js";
import {
  factsFromFixture,
  loadPopulationFixture,
} from "../../../helpers/population-fixtures.js";
import { loadRepopSystemFixtures } from "../../../helpers/repop-fixtures.js";
import {
  T1_EXCEPTIONS,
  ratesAgree,
  type T1Exception,
} from "../../../measure/oolite-comparison-thresholds.js";
import {
  REPOP_INCOMING_KEYS,
  REPOP_OUTGOING_KEYS,
  type RepopSystemFixture,
} from "../../../oracles/population/repop-schema.js";

/** The FIDELITY row of D-03 (the isolated system's outgoing smugglers). */
const D03_FIDELITY_ROW = "E-387";

const SYSTEMS = loadRepopSystemFixtures();

type Direction = "incoming" | "outgoing";

describe("repopulatorRates", () => {
  it("should name exactly the keys of Oolite's two rate tables", () => {
    // Arrange
    const sorted = (keys: readonly string[]): string[] =>
      [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    // Act / Assert
    expect(sorted(REPOPULATOR_INCOMING_KEYS)).toEqual(
      sorted(REPOP_INCOMING_KEYS),
    );
    expect(sorted(REPOPULATOR_OUTGOING_KEYS)).toEqual(
      sorted(REPOP_OUTGOING_KEYS),
    );
  });

  it("should reproduce every compared rate of Lave (g0-s7) within T1", () => {
    // Arrange
    const fixture = systemFixture("g0-s7");

    // Act
    const misses = rateMisses("g0-s7", fixture);

    // Assert
    expect(misses).toEqual([]);
    expect(comparedCount("g0-s7")).toBe(28);
  });

  it("should reproduce every compared rate of every frozen system within T1", () => {
    // Arrange
    const ids = [...SYSTEMS.keys()];

    // Act
    const misses = ids.flatMap((id) => rateMisses(id, systemFixture(id)));

    // Assert
    expect(ids).toHaveLength(35);
    expect(misses).toEqual([]);
  });

  it("should compare 28 rates per system and 27 for the isolated g7-s162", () => {
    // Arrange / Act
    const counts = [...SYSTEMS.keys()].map((id) => [id, comparedCount(id)]);

    // Assert
    for (const [id, count] of counts) {
      expect(count, String(id)).toBe(id === "g7-s162" ? 27 : 28);
    }
  });

  it("should exercise the pre-loop pack rates and the courier rate without the bottleneck factor", () => {
    // Arrange: the frozen set must hold the two shapes the pitfalls are
    // about, or the replay above could not see them (research Pitfalls 1, 2).
    const fixtures = [...SYSTEMS.entries()];

    // Act
    const withRaids = fixtures.filter(
      ([, f]) => f.rates.incoming.pirateLightPacks > 0,
    );
    const withReturns = fixtures.filter(
      ([, f]) => f.rates.incoming.pirateLightPacksReturn > 0,
    );
    const bottlenecks = fixtures.filter(
      ([id, f]) =>
        factsOf(id).neighbourhood.bottleneck &&
        f.rates.incoming.traderCouriers > 0,
    );

    // Assert
    expect(withRaids.length).toBeGreaterThan(0);
    expect(withReturns.length).toBeGreaterThan(0);
    expect(bottlenecks.length).toBeGreaterThan(0);
  });

  it(`should give the isolated g7-s162 an outgoing smuggler rate of 0 against Oolite's +Infinity (D-03, FIDELITY ${D03_FIDELITY_ROW})`, () => {
    // Arrange
    const recorded = systemFixture("g7-s162").rates.outgoing.traderSmugglers;

    // Act
    const rate = repopulatorRates(factsOf("g7-s162")).outgoing.traderSmugglers;

    // Assert
    expect(recorded, "Oolite divides by locals.length 0").toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(rate, `D-03, FIDELITY ${D03_FIDELITY_ROW}`).toBe(0);
  });

  it("should pass the assassin structural check in every frozen system", () => {
    // Arrange
    const ids = [...SYSTEMS.keys()];

    // Act
    const failures = ids.filter((id) => {
      const facts = factsOf(id);
      return !assassinsPlausible(
        systemFixture(id).rates.outgoing.assassins,
        repopulatorRates(facts).outgoing.assassins,
        facts.neighbourhood.bottleneck,
      );
    });

    // Assert
    expect(failures).toEqual([]);
  });

  it("should refuse a planted assassin rate of twice Wegolite's", () => {
    // Arrange
    const ids = [...SYSTEMS.keys()].filter(
      (id) => repopulatorRates(factsOf(id)).outgoing.assassins > 0,
    );

    // Act
    const accepted = ids.filter((id) => {
      const facts = factsOf(id);
      const wegolite = repopulatorRates(facts).outgoing.assassins;
      return assassinsPlausible(
        2 * wegolite,
        wegolite,
        facts.neighbourhood.bottleneck,
      );
    });

    // Assert
    expect(ids.length).toBeGreaterThan(0);
    expect(accepted).toEqual([]);
  });
});

// Helpers

function systemFixture(id: string): RepopSystemFixture {
  const fixture = SYSTEMS.get(id);
  if (fixture === undefined) {
    throw new Error(`no repopulator fixture for ${id}`);
  }
  return fixture;
}

const factsCache = new Map<string, SystemFacts>();

/** The facts the script read for a system: its seed-1 population fixture. */
function factsOf(id: string): SystemFacts {
  let facts = factsCache.get(id);
  if (facts === undefined) {
    facts = factsFromFixture(loadPopulationFixture(`${id}-seed1`));
    factsCache.set(id, facts);
  }
  return facts;
}

function directedKeys(): readonly (readonly [Direction, string])[] {
  return [
    ...REPOP_INCOMING_KEYS.map((key) => ["incoming", key] as const),
    ...REPOP_OUTGOING_KEYS.map((key) => ["outgoing", key] as const),
  ];
}

interface RateTables {
  readonly incoming: Readonly<Record<string, number>>;
  readonly outgoing: Readonly<Record<string, number>>;
}

function rateOf(tables: RateTables, direction: Direction, key: string): number {
  const value = tables[direction][key];
  if (value === undefined) {
    throw new Error(`no ${direction} rate ${key}`);
  }
  return value;
}

function exceptionFor(
  id: string,
  direction: Direction,
  key: string,
): T1Exception | undefined {
  return T1_EXCEPTIONS.find(
    (exception) =>
      exception.rate.direction === direction &&
      exception.rate.key === key &&
      (exception.systemIds === "all" || exception.systemIds.includes(id)),
  );
}

/** Every rate of a system outside T1's exceptions that misses the tolerance. */
function rateMisses(id: string, fixture: RepopSystemFixture): string[] {
  const rates = repopulatorRates(factsOf(id));
  const misses: string[] = [];
  for (const [direction, key] of directedKeys()) {
    const wegolite = rateOf(rates, direction, key);
    const oolite = rateOf(fixture.rates, direction, key);
    const exception = exceptionFor(id, direction, key);
    if (exception?.kind === "recordedNotCompared") {
      continue;
    }
    if (exception?.kind === "pair") {
      if (wegolite !== exception.wegolite || oolite !== exception.oolite) {
        misses.push(`${id} ${direction}.${key}: pair ${wegolite}/${oolite}`);
      }
      continue;
    }
    if (!ratesAgree(wegolite, oolite)) {
      misses.push(`${id} ${direction}.${key}: ${wegolite} != ${oolite}`);
    }
  }
  return misses;
}

/** How many rates of a system the 1e-12 comparison covers. */
function comparedCount(id: string): number {
  return directedKeys().filter(
    ([direction, key]) => exceptionFor(id, direction, key) === undefined,
  ).length;
}

/**
 * The assassin rate's structural check (plan 26-05, A2). Oolite's value is
 * couriers x (u1 + u2) (+ couriers in a bottleneck) x 2 / (government + 1)
 * / 180 with u1, u2 in [0, 1) (`oolite-populator.js:595-600`); Wegolite's
 * replaces u1 + u2 by its mean 1. So recorded / Wegolite = (u1 + u2) / 1 in
 * [0, 2), or (u1 + u2 + 1) / 2 in [0.5, 1.5) in a bottleneck, and both are 0
 * when couriers is 0.
 */
function assassinsPlausible(
  recorded: number,
  wegolite: number,
  bottleneck: boolean,
): boolean {
  if (wegolite === 0) {
    return recorded === 0;
  }
  const ratio = recorded / wegolite;
  return bottleneck ? ratio >= 0.5 && ratio < 1.5 : ratio >= 0 && ratio < 2;
}
