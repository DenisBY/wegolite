// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The supplies conditions against the oracle (Phase 23.1 plan 23.1-07): every
 * recorded `eval` of a ported condition is replayed from its recorded entry
 * state (`./eval-replay.ts`) and compared with the oracle's own record of it:
 * the result, the draws, the engine's `damageAssessment` reads (which ship, in
 * the order Oolite made them), the control calls, the parameter writes and
 * the cache entries the walk's next behaviour eval found afterwards.
 *
 * The replay's view answers each ship's recorded `damageAssessment` fact
 * (`engine.damageAssessment`, `./replay.ts`), so the replay compares the
 * conditions against Oolite's own count; the production count under D-29 is
 * pinned in `tests/sim/world/damage-assessment.test.ts`. Every expected value
 * comes from the fixtures, recorded by running Oolite's `oolite-priorityai.js`
 * (pin 7437f22); none comes from running the port.
 */

import { describe, expect, it } from "vitest";

import * as supplies from "../../../../src/sim/ai/priority/conditions-supplies.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  decodeRecorded,
  evalsOf,
  expectedAfter,
  loadFixtures,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
  recordedControlCalls,
  replayRecorded,
  replayedControlCalls,
} from "./eval-replay.js";
import type { EvalEntry, IndexedEval, OoliteValue } from "./eval-replay.js";

/** A condition under test, as the replay runs it. */
type Condition = (ctx: AiContext) => boolean;

/** The fixture family that reaches the supplies conditions (the pirate trees). */
const FAMILIES = ["pirate"] as const;

/** The ships whose `damageAssessment` a recorded eval read, in Oolite's order. */
function recordedDamageReads(at: IndexedEval): EntityId[] {
  return at.entry.calls
    .filter((c) => c.member === "damageAssessment")
    .map((c) => c.ship);
}

/**
 * The ship's next recorded eval at the same tick, before its next wake: its
 * entry holds the caches as this eval left them, since nothing of the ship ran
 * in between.
 */
function nextEvalOfShip(
  fixture: AiFixture,
  at: IndexedEval,
): EvalEntry | undefined {
  for (const e of fixture.trace.slice(at.index + 1)) {
    if (e.type === "wake" && e.ship === at.entry.ship) return undefined;
    if (e.type === "eval" && e.ship === at.entry.ship) {
      return e.tick === at.entry.tick ? e : undefined;
    }
  }
  return undefined;
}

/**
 * The supplies cache entries the oracle wrote during `at`: the
 * `__ltcache.oolite_conditionSuppliesLow` entry as the next eval of the ship
 * found it, when it differs from `at`'s own entry (null when unset).
 */
function recordedSuppliesWrite(
  at: IndexedEval,
  next: EvalEntry,
): Record<string, OoliteValue> {
  const key = "oolite_conditionSuppliesLow";
  const before = at.entry.entry.ltcache[key];
  const after = next.entry.ltcache[key];
  if (JSON.stringify(before) === JSON.stringify(after)) return {};
  return {
    [`__ltcache.${key}`]: after === undefined ? null : decodeRecorded(after),
  };
}

/** What differs between one replayed eval and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  condition: Condition,
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const reads: EntityId[] = [];
  const run = replayRecorded(fixture, at, condition, {
    // No pirate tree is ported yet; the supplies conditions read no tree
    // constant, so the entry runs on the constant-free replay tree.
    tree: "replay",
    wrapView: (view): WorldView => ({
      ...view,
      damageAssessment: (id) => {
        reads.push(id);
        return view.damageAssessment(id);
      },
    }),
  });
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
  expect("damageAssessment reads", reads, recordedDamageReads(at));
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
  const writes = cacheWrites(run.before, run.after);
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    expect("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  // Both ways for the supplies cache: a write the oracle made and the port
  // did not is a difference too.
  const next = nextEvalOfShip(fixture, at);
  if (next !== undefined) {
    const suppliesWrites = Object.fromEntries(
      Object.entries(writes).filter(([name]) =>
        name.startsWith("__ltcache.oolite_conditionSuppliesLow"),
      ),
    );
    expect(
      "supplies cache write",
      suppliesWrites,
      recordedSuppliesWrite(at, next),
    );
  }
  return out;
}

/**
 * Every recorded eval of each condition over the pirate fixtures, with the
 * floor the fixtures hold today (Pitfall 2: a replay over no eval proves
 * nothing, so the count may grow but never fall below it).
 */
const AT_LEAST: ReadonlyMap<string, number> = new Map([
  ["conditionSuppliesLow", 12],
]);

describe("every supplies condition over the pirate fixtures", () => {
  const fixtures = loadFixtures(FAMILIES);

  it("should register each condition under its Oolite name", () => {
    // Act / Assert
    expect(Object.keys(supplies.SUPPLIES_CONDITIONS).sort()).toEqual(
      [...AT_LEAST.keys()].sort(),
    );
    expect(Object.isFrozen(supplies.SUPPLIES_CONDITIONS)).toBe(true);
  });

  it.each(
    Object.entries(supplies.SUPPLIES_CONDITIONS).map(
      ([name, condition]) =>
        [name, AT_LEAST.get(name) ?? 1, condition] as const,
    ),
  )(
    "should reproduce every recorded %s eval (at least %i)",
    (name, atLeast, condition: Condition) => {
      // Act
      let compared = 0;
      const found: string[] = [];
      for (const fixture of fixtures) {
        for (const at of evalsOf(fixture, name)) {
          compared += 1;
          found.push(...differences(fixture, at, condition));
        }
      }

      // Assert
      expect(found).toEqual([]);
      expect(compared).toBeGreaterThanOrEqual(atLeast);
    },
  );
});

describe("conditionSuppliesLow (pirate/interceptor-patrol-over, :1769-1777)", () => {
  const [fixture] = loadFixtures(["pirate"]).filter(
    (f) => f.scenario.id === "pirate/interceptor-patrol-over",
  );
  if (fixture === undefined) throw new Error("no interceptor-patrol-over");
  const evals = evalsOf(fixture, "conditionSuppliesLow");

  it("should read supplies low for the ships Oolite counted damaged and not for the sound one", () => {
    // Act
    const replayed = evals.map(
      (at) =>
        [
          at.entry.ship,
          replayRecorded(fixture, at, supplies.conditionSuppliesLow, {
            tree: "replay",
          }).result,
        ] as const,
    );

    // Assert: the recorder's answers, both values present.
    expect(replayed).toEqual(
      evals.map((at) => [at.entry.ship, at.entry.result] as const),
    );
    expect(replayed.map(([, low]) => low)).toEqual(
      expect.arrayContaining([true, false]),
    );
  });
});
