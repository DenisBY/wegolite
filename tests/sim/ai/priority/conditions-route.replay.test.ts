// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The route, station, witchspace and cargo conditions against the oracle
 * (Phase 23 plan 23-14): every recorded `eval` of a ported condition is
 * replayed from its recorded entry state (`./eval-replay.ts`) and compared
 * with the oracle's own record of it: the result, the draws, the parameter
 * writes and the cache entries the walk's next behaviour eval found. Every
 * expected value comes from the fixtures, recorded by running Oolite's
 * `oolite-priorityai.js` (pin 7437f22); none comes from running the port.
 */

import { describe, expect, it } from "vitest";

import * as route from "../../../../src/sim/ai/priority/conditions-route.js";
import { conditionCargoIsProfitableHere } from "../../../../src/sim/ai/priority/conditions-route.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  evalsOf,
  expectedAfter,
  loadFixtures,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
  replayRecorded,
} from "./eval-replay.js";
import type { IndexedEval, ReplayOptions } from "./eval-replay.js";
import { loadAiFixture } from "./replay.js";

/** A condition under test, as the replay runs it. */
type Condition = (ctx: AiContext) => boolean;

/** What differs between one replayed eval and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  condition: Condition,
  options: ReplayOptions = {},
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const run = replayRecorded(fixture, at, condition, options);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  compare("result", run.result, entry.result);
  compare("draws", run.draws, entry.draws);
  compare(
    "parameters",
    parametersOf(run.after),
    parametersOf(expectedAfter(run.before, entry)),
  );
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes = cacheWrites(run.before, run.after);
    compare("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
}

/** Every difference over the recorded evals of `fn` in `fixture`. */
function replayAll(
  fixture: AiFixture,
  fn: string,
  condition: Condition,
  options: ReplayOptions = {},
): { readonly compared: number; readonly differences: string[] } {
  let compared = 0;
  const found: string[] = [];
  for (const at of evalsOf(fixture, fn)) {
    compared += 1;
    found.push(...differences(fixture, at, condition, options));
  }
  return { compared, differences: found };
}

/** A view wrapper that counts the hold reads into `reads`. */
function countingHoldReads(reads: { count: number }): ReplayOptions {
  return {
    wrapView: (view: WorldView): WorldView => ({
      ...view,
      holdComposition: (id) => {
        reads.count += 1;
        return view.holdComposition(id);
      },
    }),
  };
}

/** The one recorded eval of `fn` in `fixture`'s first think (tick 61). */
function firstThinkEval(fixture: AiFixture, fn: string): IndexedEval {
  const at = evalsOf(fixture, fn).find((e) => e.entry.tick === 61);
  if (at === undefined) {
    throw new Error(`${fixture.scenario.id}: no ${fn} eval at tick 61`);
  }
  return at;
}

const PROFITABLE = "conditionCargoIsProfitableHere";

describe("conditionCargoIsProfitableHere (D-15, :2500-2559)", () => {
  it.each([
    ["trader/plain-boundary-low"],
    ["trader/plain-boundary-high"],
    ["trader/courier-transit"],
    ["trader/empty-hold"],
  ])(
    "should reproduce every recorded eval of %s, its result and its cache write",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const run = replayAll(
        fixture,
        PROFITABLE,
        conditionCargoIsProfitableHere,
      );

      // Assert
      expect(run.differences).toEqual([]);
      expect(run.compared).toBeGreaterThan(0);
    },
  );

  it("should answer the plain trader's >= 0 boundary on each side as the oracle did", () => {
    // Arrange: the same trader, 11 computers and 5 food (sum -0.11) against
    // 23 computers and 10 food (sum 0.02).
    const low = loadAiFixture("trader/plain-boundary-low");
    const high = loadAiFixture("trader/plain-boundary-high");

    // Act
    const below = replayRecorded(
      low,
      firstThinkEval(low, PROFITABLE),
      conditionCargoIsProfitableHere,
    ).result;
    const above = replayRecorded(
      high,
      firstThinkEval(high, PROFITABLE),
      conditionCargoIsProfitableHere,
    ).result;

    // Assert: the oracle's answers, opposite on the two sides.
    expect(below).toBe(firstThinkEval(low, PROFITABLE).entry.result);
    expect(above).toBe(firstThinkEval(high, PROFITABLE).entry.result);
    expect([below, above]).toEqual([false, true]);
  });

  it("should read the plain trader's hold to decide", () => {
    // Arrange
    const fixture = loadAiFixture("trader/plain-boundary-high");
    const reads = { count: 0 };

    // Act
    replayRecorded(
      fixture,
      firstThinkEval(fixture, PROFITABLE),
      conditionCargoIsProfitableHere,
      countingHoldReads(reads),
    );

    // Assert: the counter sees a hold read where one is due.
    expect(reads.count).toBe(1);
  });

  it("should answer false for the courier in transit before the hold is ever read (:2503-2523)", () => {
    // Arrange
    const fixture = loadAiFixture("trader/courier-transit");
    const reads = { count: 0 };

    // Act
    const results = evalsOf(fixture, PROFITABLE).map(
      (at) =>
        replayRecorded(
          fixture,
          at,
          conditionCargoIsProfitableHere,
          countingHoldReads(reads),
        ).result,
    );

    // Assert
    expect(results).toEqual([false, false]);
    expect(reads.count).toBe(0);
  });

  it("should cache false for an empty hold without reading it (:2532-2534)", () => {
    // Arrange
    const fixture = loadAiFixture("trader/empty-hold");
    const reads = { count: 0 };
    const at = firstThinkEval(fixture, PROFITABLE);

    // Act
    const run = replayRecorded(
      fixture,
      at,
      conditionCargoIsProfitableHere,
      countingHoldReads(reads),
    );

    // Assert
    expect(run.result).toBe(false);
    expect(run.after["__ltcache.oolite_conditionCargoIsProfitableHere"]).toBe(
      false,
    );
    expect(reads.count).toBe(0);
  });
});

/** The fixture families of the trader and escort reach (plan 23-12 truths). */
const FAMILIES = ["core", "trader", "escort", "group"] as const;

describe("every route condition over the trader, escort, group and core fixtures", () => {
  const fixtures = loadFixtures(FAMILIES);

  it("should reproduce every recorded conditionCargoIsProfitableHere eval", () => {
    // Act
    let compared = 0;
    const found: string[] = [];
    for (const fixture of fixtures) {
      const run = replayAll(
        fixture,
        PROFITABLE,
        route.ROUTE_CONDITIONS.conditionCargoIsProfitableHere,
      );
      compared += run.compared;
      found.push(...run.differences);
    }

    // Assert
    expect(found).toEqual([]);
    expect(compared).toBeGreaterThan(0);
  });
});
