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
import { loadAiFixture } from "./replay.js";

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
  // The reads are compared as a multiset: a pure read's order is not
  // observable, and after a member's death Oolite's `group.ships` holds the
  // swap-removed order (`OOShipGroup.m:268-290`) where the view lists
  // ascending ids (pirate/fighter-leader-dies tick 273 reads 2, 3 in Oolite
  // and 3, 2 here; todo 2026-12-05-group-member-order-after-removal.md: return
  // to the exact order when the view keeps Oolite's). The
  // freighter-supplies-low test below pins the order where no ship left.
  expect(
    "damageAssessment reads",
    [...reads].sort((a, b) => a - b),
    recordedDamageReads(at).sort((a, b) => a - b),
  );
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
  ["conditionGroupSuppliesLow", 20],
  ["conditionPatrolIsOver", 10],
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
  const fixture = loadAiFixture("pirate/interceptor-patrol-over");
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

/** The registered supplies condition `name`; throws when it is not registered. */
function registered(name: string): Condition {
  const found = Object.entries(supplies.SUPPLIES_CONDITIONS).find(
    ([key]) => key === name,
  );
  if (found === undefined) throw new Error(`${name} is not registered`);
  return found[1];
}

/** The first recorded eval of `fn` by `ship` in `fixture`. */
function firstEval(fixture: AiFixture, fn: string, ship: number): IndexedEval {
  const at = evalsOf(fixture, fn).find((e) => e.entry.ship === ship);
  if (at === undefined) {
    throw new Error(
      `${fixture.scenario.id}: no ${fn} eval of ship ${String(ship)}`,
    );
  }
  return at;
}

/** A view whose `damageAssessment` records its reads and answers `own` for `self`. */
function countingView(
  view: WorldView,
  reads: EntityId[],
  self: EntityId,
  own?: number,
): WorldView {
  return {
    ...view,
    damageAssessment: (id) => {
      reads.push(id);
      return id === self && own !== undefined ? own : view.damageAssessment(id);
    },
  };
}

describe("conditionGroupSuppliesLow (:1483-1497)", () => {
  it("should sum the group from its last ship to its first and find over half low (pirate/freighter-supplies-low)", () => {
    // Arrange: ships 1 and 2 of group 9 count 1, ship 3 counts 0; 2 > 3 / 2.
    const fixture = loadAiFixture("pirate/freighter-supplies-low");
    const at = firstEval(fixture, "conditionGroupSuppliesLow", 1);
    const reads: EntityId[] = [];

    // Act
    const run = replayRecorded(
      fixture,
      at,
      registered("conditionGroupSuppliesLow"),
      {
        tree: "replay",
        wrapView: (view) => countingView(view, reads, at.entry.ship),
      },
    );

    // Assert: Oolite's answer and its read order, `gs[i]` from the last.
    expect(at.entry.result).toBe(true);
    expect(run.result).toBe(true);
    expect(reads).toEqual([3, 2, 1]);
  });

  it("should answer a ship with no group by its own damageAssessment > 0 (pirate/lurk, :1486-1489)", () => {
    // Arrange: pirate/lurk's ship 1 has no group; its own count is varied.
    const fixture = loadAiFixture("pirate/lurk");
    const at = firstEval(fixture, "conditionGroupSuppliesLow", 1);
    const answer = (own: number) => {
      const reads: EntityId[] = [];
      const run = replayRecorded(
        fixture,
        at,
        registered("conditionGroupSuppliesLow"),
        {
          tree: "replay",
          wrapView: (view) => countingView(view, reads, at.entry.ship, own),
        },
      );
      return { result: run.result, reads };
    };

    // Act
    const sound = answer(0);
    const low = answer(1);

    // Assert
    expect(sound).toEqual({ result: false, reads: [1] });
    expect(low).toEqual({ result: true, reads: [1] });
  });

  it("should weigh a group of one against half a ship (backstop: 0 > 0.5 is false, 1 > 0.5 true)", () => {
    // Arrange: pirate/freighter-attrition's ship 1 with its group cut to itself.
    const fixture = loadAiFixture("pirate/freighter-attrition");
    const at = firstEval(fixture, "conditionGroupSuppliesLow", 1);
    const answer = (own: number): boolean =>
      replayRecorded(fixture, at, registered("conditionGroupSuppliesLow"), {
        tree: "replay",
        wrapView: (view) => ({
          ...countingView(view, [], at.entry.ship, own),
          groupMembers: () => [at.entry.ship],
        }),
      }).result;

    // Act / Assert
    expect(answer(0)).toBe(false);
    expect(answer(1)).toBe(true);
  });

  it("should not count a group of four with exactly two low ships as over half (2 > 2 is false)", () => {
    // Arrange: pirate/freighter-attrition's group 9 holds ships 1 to 4; ships
    // 1 and 2 are made low.
    const fixture = loadAiFixture("pirate/freighter-attrition");
    const at = firstEval(fixture, "conditionGroupSuppliesLow", 1);
    const run = (low: readonly EntityId[]): boolean =>
      replayRecorded(fixture, at, registered("conditionGroupSuppliesLow"), {
        tree: "replay",
        wrapView: (view) => ({
          ...view,
          damageAssessment: (id) => (low.includes(id) ? 1 : 0),
        }),
      }).result;

    // Act / Assert: half is not over half; three of four is.
    expect(run([1, 2])).toBe(false);
    expect(run([1, 2, 3])).toBe(true);
  });
});

describe("conditionPatrolIsOver (pirate/interceptor-patrol-over, :2698-2707)", () => {
  const fixture = loadAiFixture("pirate/interceptor-patrol-over");
  const condition = registered("conditionPatrolIsOver");

  /** Ship `ship`'s recorded eval, replayed with its odometer read as `distance`. */
  const answerAt = (ship: EntityId, distance?: number): boolean =>
    replayRecorded(
      fixture,
      firstEval(fixture, "conditionPatrolIsOver", ship),
      condition,
      {
        tree: "replay",
        wrapView: (view): WorldView =>
          distance === undefined
            ? view
            : {
                ...view,
                distanceTravelled: (id) =>
                  id === ship ? distance : view.distanceTravelled(id),
              },
      },
    ).result;

  it("should answer the three recorded cases: 25 km with supplies low, 210 km, and 15 km with supplies low", () => {
    // Arrange: the 23.1-02 recording (#1 25 km damageAssessment 1, #2 210 km
    // damageAssessment 0, #3 15 km damageAssessment 1).
    const recorded = evalsOf(fixture, "conditionPatrolIsOver").map(
      (at) => [at.entry.ship, at.entry.result] as const,
    );

    // Act
    const replayed = [1, 2, 3].map((ship) => [ship, answerAt(ship)] as const);

    // Assert
    expect(recorded).toEqual([
      [1, true],
      [2, true],
      [3, false],
    ]);
    expect(replayed).toEqual(recorded);
  });

  it("should end a sound ship's patrol only past the 200 km default (oolite_patrolLength is never set)", () => {
    // Arrange: ship 2's supplies are sound (its cached SuppliesLow is false).
    // Act / Assert: `>`, not `>=`.
    expect(answerAt(2, 200_000)).toBe(false);
    expect(answerAt(2, 200_000.5)).toBe(true);
  });

  it("should let low supplies end the patrol only past 20 km", () => {
    // Arrange: ship 1's supplies are low (its cached SuppliesLow is true).
    // Act / Assert
    expect(answerAt(1, 20_000)).toBe(false);
    expect(answerAt(1, 20_000.5)).toBe(true);
  });
});
