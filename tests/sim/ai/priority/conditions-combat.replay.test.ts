// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The combat and escort conditions against the oracle (Phase 23 plan 23-12):
 * every recorded `eval` of a ported condition is replayed from its recorded
 * entry state (`./eval-replay.ts`) and compared with the oracle's own record
 * of it: the result, the draws in order, the engine's `threatAssessment`
 * reads (ship and `full`), the comms and target writes, the parameter writes,
 * and the cache entries the walk's behaviour eval found afterwards. Every
 * expected value comes from the fixtures, recorded by running Oolite's
 * `oolite-priorityai.js` (pin 7437f22); none comes from running the port.
 */

import { describe, expect, it } from "vitest";

import {
  conditionInCombat,
  conditionLosingCombat,
  conditionScannerContainsTraderEnemy,
} from "../../../../src/sim/ai/priority/conditions-combat.js";
import { oddsAssessment } from "../../../../src/sim/ai/priority/helpers.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  decodeRecorded,
  evalsOf,
  expectedAfter,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
  recordedControlCalls,
  recordedThreatReads,
  replayRecorded,
  replayedControlCalls,
} from "./eval-replay.js";
import type { IndexedEval } from "./eval-replay.js";
import { loadAiFixture } from "./replay.js";

/** A condition under test, as the replay runs it. */
type Condition = (ctx: AiContext) => boolean;

/** One eval the replay does not compare, with the reason. */
export interface Exclusion {
  readonly fixture: string;
  readonly fn: string;
  readonly ship: number;
  readonly tick: number;
  readonly reason: string;
}

/** What differs between one replayed eval and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  condition: Condition,
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const run = replayRecorded(fixture, at, condition);
  const out: string[] = [];
  const expect = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  expect("result", run.result, entry.result);
  expect("draws", run.draws, entry.draws);
  expect("threat reads", run.threatReads, recordedThreatReads(entry));
  expect(
    "control calls",
    replayedControlCalls(run.calls),
    recordedControlCalls(entry),
  );
  expect(
    "parameters",
    parametersOf(run.after),
    parametersOf(expectedAfter(run.before, entry)),
  );
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes = cacheWrites(run.before, run.after);
    expect("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
}

/** Every difference over the recorded evals of `fn` in `fixture`, exclusions skipped. */
function replayAll(
  fixture: AiFixture,
  fn: string,
  condition: Condition,
  exclusions: readonly Exclusion[] = [],
): { readonly compared: number; readonly differences: string[] } {
  let compared = 0;
  const found: string[] = [];
  for (const at of evalsOf(fixture, fn)) {
    const excluded = exclusions.some(
      (x) =>
        x.fixture === fixture.scenario.id &&
        x.fn === fn &&
        x.ship === at.entry.ship &&
        x.tick === at.entry.tick,
    );
    if (excluded) continue;
    compared += 1;
    found.push(...differences(fixture, at, condition));
  }
  return { compared, differences: found };
}

describe("conditionLosingCombat (trader/losing-flees, :1573-1679)", () => {
  const fixture = loadAiFixture("trader/losing-flees");

  it("should reproduce every recorded losing-combat decision, its odds reads and its lastFleeing writes", () => {
    // Act
    const run = replayAll(
      fixture,
      "conditionLosingCombat",
      conditionLosingCombat,
    );

    // Assert
    expect(run.differences).toEqual([]);
    expect(run.compared).toBe(5);
  });

  it("should decide the trader is losing at tick 1519, as the oracle did", () => {
    // Arrange
    const at = evalsOf(fixture, "conditionLosingCombat").find(
      (e) => e.entry.tick === 1519,
    );
    if (at === undefined) throw new Error("no tick 1519 eval");

    // Act
    const run = replayRecorded(fixture, at, conditionLosingCombat);

    // Assert
    expect(at.entry.result).toBe(true);
    expect(run.result).toBe(true);
  });
});

describe("conditionInCombat (trader/losing-flees, :1500-1522)", () => {
  const fixture = loadAiFixture("trader/losing-flees");

  it("should reproduce every recorded in-combat answer and its cache entry", () => {
    // Act
    const run = replayAll(fixture, "conditionInCombat", conditionInCombat);

    // Assert
    expect(run.differences).toEqual([]);
    expect(run.compared).toBe(10);
  });
});

describe("checkScannerWithPredicate (trader/caution-scan, :689-728)", () => {
  const fixture = loadAiFixture("trader/caution-scan");

  it("should take the offset draw, walk the scan from it and keep the match the oracle kept", () => {
    // Act
    const run = replayAll(
      fixture,
      "conditionScannerContainsTraderEnemy",
      conditionScannerContainsTraderEnemy,
    );

    // Assert
    expect(run.differences).toEqual([]);
    expect(run.compared).toBe(1);
  });
});

/**
 * `core/player-threat`'s scenario-defined condition (`synthetic` in the
 * fixture): `setParameter("threat_odds", oddsAssessment()); return false`,
 * re-implemented here exactly so over the ported `oddsAssessment`.
 */
function threatOddsCondition(sink: {
  odds?: number;
}): (ctx: AiContext) => boolean {
  return (ctx) => {
    sink.odds = oddsAssessment(ctx);
    return false;
  };
}

describe("threatAssessment's player term (core/player-threat, :1380-1394, round-2 R2-M6)", () => {
  const fixture = loadAiFixture("core/player-threat");
  const evals = evalsOf(fixture, "conditionThreatOdds");

  it.each(evals.map((at) => [at.entry.tick, at] as const))(
    "should write the recorded threat_odds at tick %i",
    (_tick, at) => {
      // Arrange
      const sink: { odds?: number } = {};
      const written = at.entry.params.find((p) => p.key === "threat_odds");
      if (written === undefined) throw new Error("no threat_odds write");

      // Act
      const run = replayRecorded(fixture, at, threatOddsCondition(sink));

      // Assert
      expect(sink.odds).toBe(decodeRecorded(written.value));
      expect(run.result).toBe(false);
      expect(run.threatReads).toEqual(recordedThreatReads(at.entry));
      expect(run.draws).toEqual(at.entry.draws);
    },
  );

  it("should add the player term while this.playerRole is undefined (tick 61) and not once it is player-unknown (tick 661)", () => {
    // Arrange: the two recorded odds, 4.1 over the player's quick 2.6 with
    // and without 64 ^ 0.33 / 10.
    const odds = evals.map((at) =>
      decodeRecorded(
        at.entry.params.find((p) => p.key === "threat_odds")?.value ?? null,
      ),
    );

    // Act
    const replayed = evals.map((at) => {
      const sink: { odds?: number } = {};
      replayRecorded(fixture, at, threatOddsCondition(sink));
      return sink.odds;
    });

    // Assert
    expect(replayed).toEqual(odds);
    expect(odds[0]).not.toBe(odds[1]);
  });
});
