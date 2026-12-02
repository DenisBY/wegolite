// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI engine is total (Phase 23 plan 23-08, threat T-23-16):
 * `walkPriorities`, `startPriority`, `reconsiderNow` and `reconsiderIn` never
 * throw for arbitrary nested lists of the entry shape and arbitrary params,
 * and every wake they ask for is the strict-greater tick of its delay
 * (`wakeTickAfter`, plan 23-36, whose brute-force property lives in
 * `wake.property.test.ts`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  reconsiderIn,
  reconsiderNow,
  startPriority,
  walkPriorities,
} from "../../../../src/sim/ai/priority/engine.js";
import type {
  PriorityEntry,
  PriorityList,
} from "../../../../src/sim/ai/priority/engine.js";
import { PRIORITY_PARAM_KEYS } from "../../../../src/sim/ai/priority/state.js";
import type { ParamValue } from "../../../../src/sim/ai/types.js";
import { MAX_UINT32 } from "../../../../src/sim/world/limits.js";
import { loadAiFixture, replayEval } from "./replay.js";

const fixture = loadAiFixture("core/first-wake");

describe("walkPriorities", () => {
  it("should never throw, and ask only for strict wakes of the reconsider delays it met, for any list and params", () => {
    fc.assert(
      fc.property(anyList, anyParams, tickArb, (list, params, tick) => {
        // Act
        const run = replayEval(
          fixture,
          { kind: "point", ship: 1, tick, params: { ...params, tree: "t" } },
          (ctx) => walkPriorities(ctx, list),
        );

        // Assert: every wake request lands strictly past now, inside uint32,
        // on the first tick past one of the list's reconsider delays.
        const delays = reconsiderDelays(list);
        for (const call of run.calls) {
          expect(call.member).toBe("scheduleWake");
          const ticks = call.args[1];
          expect(Number.isSafeInteger(ticks)).toBe(true);
          const wake = tick + (ticks as number);
          expect(wake).toBeGreaterThan(tick);
          expect(wake).toBeLessThanOrEqual(MAX_UINT32);
          expect(delays.some((d) => wake === strictWake(tick, d))).toBe(true);
        }
      }),
    );
  });
});

describe("startPriority", () => {
  it("should never throw for any params", () => {
    fc.assert(
      fc.property(anyParams, fc.boolean(), (params, built) => {
        // Arrange
        const own: Record<string, ParamValue> = { ...params };
        if (built) own["tree"] = "t";

        // Act and Assert
        expect(() =>
          replayEval(
            fixture,
            { kind: "point", ship: 1, tick: 0, params: own },
            (ctx) => {
              startPriority(ctx, {});
            },
          ),
        ).not.toThrow();
      }),
    );
  });
});

describe("reconsiderIn", () => {
  it("should wake on the strict tick of any delta of at least 0.1 s, and ignore a smaller one", () => {
    fc.assert(
      fc.property(
        tickArb,
        fc.oneof(
          fc.double({ min: 0.1, max: 3600, noNaN: true }),
          fc.double({ min: -10, max: 0.0999, noNaN: true }),
          fc.constantFrom(0.1, 0.09999999999999999, Number.NaN, -Infinity),
        ),
        (tick, delta) => {
          // Act
          const run = replayEval(
            fixture,
            { kind: "point", ship: 1, tick },
            (ctx) => {
              reconsiderIn(ctx, delta);
            },
          );

          // Assert (oolite-priorityai.js:471-477)
          expect(run.wakeTick).toBe(delta >= 0.1 ? strictWake(tick, delta) : 0);
        },
      ),
    );
  });
});

describe("reconsiderNow", () => {
  it("should never throw, and wake 0.1 + (10 - accuracy) / 10 s later on the strict tick", () => {
    fc.assert(
      fc.property(tickArb, anyParams, (tick, params) => {
        // Act
        const run = replayEval(
          fixture,
          { kind: "point", ship: 1, tick, params: { ...params, tree: "t" } },
          (ctx) => {
            reconsiderNow(ctx);
          },
        );

        // Assert: the fixture's ship has accuracy 5 (:459-468).
        const accuracy = fixture.facts.ships[0]?.accuracy ?? Number.NaN;
        expect(run.wakeTick).toBe(strictWake(tick, 0.1 + (10 - accuracy) / 10));
      }),
    );
  });
});

// Helpers

/** Ticks across the domain, the bounds included. */
const tickArb = fc.oneof(
  fc.nat({ max: 100_000 }),
  fc.integer({ min: 0, max: MAX_UINT32 }),
  fc.constantFrom(0, MAX_UINT32 - 1),
);

/**
 * The wake tick a request leaves: the first tick T with T / 120 > now / 120 +
 * delay (linear search), capped at uint32; 0 (no wake) at the last tick, where
 * no later tick exists.
 */
function strictWake(now: number, delay: number): number {
  if (now >= MAX_UINT32) return 0;
  if (!Number.isFinite(delay) || delay < 0) return now + 1;
  const wake = now / 120 + delay;
  if (!(MAX_UINT32 / 120 > wake)) return MAX_UINT32;
  let t = now;
  while (!(t / 120 > wake)) t += 1;
  return t;
}

/** The truthy `reconsider` values of every entry, at any depth. */
function reconsiderDelays(list: PriorityList): number[] {
  return list.flatMap((entry) => [
    ...(entry.reconsider !== undefined &&
    entry.reconsider !== 0 &&
    !Number.isNaN(entry.reconsider)
      ? [entry.reconsider]
      : []),
    ...reconsiderDelays(entry.truebranch ?? []),
    ...reconsiderDelays(entry.falsebranch ?? []),
  ]);
}

/** A condition from a scripted sequence of answers. */
const conditionArb = fc.array(fc.boolean(), { minLength: 1 }).map((answers) => {
  let i = 0;
  return (): boolean => {
    const answer = answers[i % answers.length] ?? false;
    i += 1;
    return answer;
  };
});

const stepArb = fc.constant((): void => undefined);

/** Any delay a malformed or ordinary tree could carry. */
const reconsiderArb = fc.oneof(
  fc.double({ min: 0, max: 60, noNaN: true }),
  fc.constantFrom(0, Number.NaN, -1, Infinity, -Infinity, 1e300),
);

/** A list of entries of the full shape, any field present or absent, nested `depth` deep. */
function listArb(depth: number): fc.Arbitrary<PriorityList> {
  const branch: fc.Arbitrary<PriorityList> =
    depth === 0 ? fc.constant([]) : listArb(depth - 1);
  const entry: fc.Arbitrary<PriorityEntry> = fc.record(
    {
      label: fc.string(),
      preconfiguration: stepArb,
      notcondition: conditionArb,
      condition: conditionArb,
      configuration: stepArb,
      behaviour: stepArb,
      reconsider: reconsiderArb,
      truebranch: branch,
      falsebranch: branch,
    },
    { requiredKeys: [] },
  );
  return fc.array(entry, { size: "small" });
}

const anyList = listArb(2);

/** Params of any shape on the packed keys and others. */
const anyParams = fc.oneof(
  fc.dictionary(fc.constantFrom(...PRIORITY_PARAM_KEYS), fc.anything()),
  fc.dictionary(fc.string(), fc.anything()),
) as fc.Arbitrary<Record<string, ParamValue>>;
