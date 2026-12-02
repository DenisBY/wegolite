// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `wakeTickAfter` against brute force (AI-02, pitfall C5, T-23-78).
 *
 * The oracle is Oolite's rule written out in the test, independent of the
 * code under test: the priority AI stores the wake as `clock + delay` in
 * float64 (oolite-priorityai.js:231-241) and the engine wakes the ship only
 * when the clock is strictly greater (ShipEntity.m:2479-2482). With the clock
 * at `tick / 120`, the wake tick is the first tick T, searched one by one from
 * `nowTick`, with `T / 120 > nowTick / 120 + delay`; a wake past the uint32
 * tick bound is the bound.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { MAX_AI_TICK, wakeTickAfter } from "../../../../src/sim/ai/time.js";
import { MAX_UINT32 } from "../../../../src/sim/world/limits.js";

/** The longest delay the brute-force property covers: one hour. */
const MAX_DELAY_SECONDS = 3600;

/** Any tick, with the bounds and whole seconds weighted in. */
const anyTick = fc.oneof(
  fc.integer({ min: 0, max: MAX_UINT32 }),
  fc.constantFrom(0, 1, MAX_UINT32, MAX_UINT32 - 1, MAX_UINT32 - 432_000),
  fc.integer({ min: 0, max: Math.floor(MAX_UINT32 / 120) }).map((s) => s * 120),
);

/**
 * Any delay in [0, 3600] s, with the sums that land on a tick boundary
 * weighted in: whole ticks of delay and reconsiderNow's
 * `0.1 + (10 - accuracy) / 10` bands (oolite-priorityai.js:459-468).
 */
const anyDelay = fc.oneof(
  fc.double({ min: 0, max: MAX_DELAY_SECONDS, noNaN: true }),
  fc.integer({ min: 0, max: MAX_DELAY_SECONDS * 120 }).map((n) => n / 120),
  fc.integer({ min: -5, max: 10 }).map((a) => 0.1 + (10 - a) / 10),
  fc.constantFrom(0, Number.MIN_VALUE, MAX_DELAY_SECONDS),
);

describe("wakeTickAfter", () => {
  it("should equal the first tick a linear search finds strictly past the float64 wake time", () => {
    fc.assert(
      fc.property(anyTick, anyDelay, (nowTick, delay) => {
        // Arrange
        const expected = firstTickPastWake(nowTick, delay);

        // Act
        const actual = wakeTickAfter(nowTick, delay);

        // Assert
        expect(actual).toBe(expected);
      }),
      { numRuns: 1000 },
    );
  });

  it("should always return an integer tick past nowTick or the bound, for any input", () => {
    fc.assert(
      fc.property(
        fc.oneof(anyTick, fc.double()),
        fc.oneof(fc.double(), anyDelay),
        (nowTick, delay) => {
          // Act
          const actual = wakeTickAfter(nowTick, delay);

          // Assert
          expect(Number.isInteger(actual)).toBe(true);
          expect(actual).toBeGreaterThanOrEqual(0);
          expect(actual).toBeLessThanOrEqual(MAX_UINT32);
          expect(actual > nowTick || actual === MAX_AI_TICK).toBe(true);
        },
      ),
      { numRuns: 1000 },
    );
  });
});

// Helpers

/**
 * Oolite's wake tick by brute force: the first tick from `nowTick` whose clock
 * is strictly greater than the stored wake time, or the uint32 bound.
 */
function firstTickPastWake(nowTick: number, delay: number): number {
  const wake = nowTick / 120 + delay;
  for (let tick = nowTick; tick <= MAX_UINT32; tick += 1) {
    if (tick / 120 > wake) return tick;
  }
  return MAX_UINT32;
}
