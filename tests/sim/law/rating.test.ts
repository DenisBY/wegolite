// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The combat rating by kill tally (LAW-08, K6; `OOConstToString.m:373-397`). */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { ratingIndex } from "../../../src/sim/law/rating.js";
import { MAX_KILL_TALLY } from "../../../src/sim/world/limits.js";

describe("ratingIndex", () => {
  it.each([
    { from: 8, index: 1 },
    { from: 16, index: 2 },
    { from: 32, index: 3 },
    { from: 64, index: 4 },
    { from: 128, index: 5 },
    { from: 512, index: 6 },
    { from: 2560, index: 7 },
    { from: 6400, index: 8 },
  ])("should reach rating $index at $from kills", ({ from, index }) => {
    expect(ratingIndex(from - 1)).toBe(index - 1);
    expect(ratingIndex(from)).toBe(index);
  });

  it("should start at 0 and end at the largest tally with 8", () => {
    expect(ratingIndex(0)).toBe(0);
    expect(ratingIndex(MAX_KILL_TALLY)).toBe(8);
  });

  it("should never fall as the tally grows", () => {
    const tally = fc.oneof(
      fc.nat({ max: 7000 }),
      fc.nat({ max: MAX_KILL_TALLY }),
    );
    fc.assert(
      fc.property(tally, tally, (a, b) => {
        const low = ratingIndex(Math.min(a, b));
        const high = ratingIndex(Math.max(a, b));
        expect(low).toBeLessThanOrEqual(high);
        expect([0, 1, 2, 3, 4, 5, 6, 7, 8]).toContain(low);
      }),
    );
  });
});
