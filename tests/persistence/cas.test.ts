// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The compare-and-set decision for the save slot (Phase 26.1, D-05).
 *
 * A write proceeds only over the blob the session last accepted (two
 * absences are equal); a clear proceeds over it too, is already done over an
 * empty slot, and anything else changed behind the session's back.
 */

import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { decide } from "../../src/persistence/cas.js";

const SAVE_A = '{"version":7,"credits":1000}';
const SAVE_B = '{"version":7,"credits":2500}';

describe("decide", () => {
  it.each([
    ["the last-accepted save", SAVE_A, SAVE_A, "proceed"],
    [
      "an empty slot the session accepted empty",
      undefined,
      undefined,
      "proceed",
    ],
    ["a save another tab wrote", SAVE_B, SAVE_A, "changed"],
    ["a slot another tab emptied", undefined, SAVE_A, "changed"],
    ["a slot another tab filled", SAVE_B, undefined, "changed"],
  ] as const)(
    "should decide a write over %s: %s",
    (_label, current, lastSeen, expected) => {
      // Act
      const decision = decide("write", current, lastSeen);

      // Assert
      expect(decision).toBe(expected);
    },
  );

  it.each([
    ["the last-accepted save", SAVE_A, SAVE_A, "proceed"],
    ["a slot another tab emptied", undefined, SAVE_A, "done"],
    ["an empty slot the session accepted empty", undefined, undefined, "done"],
    ["a save another tab wrote", SAVE_B, SAVE_A, "changed"],
    ["a slot another tab filled", SAVE_B, undefined, "changed"],
  ] as const)(
    "should decide a clear over %s: %s",
    (_label, current, lastSeen, expected) => {
      // Act
      const decision = decide("clear", current, lastSeen);

      // Assert
      expect(decision).toBe(expected);
    },
  );

  it("should let a write proceed exactly when the slot equals the last-accepted blob", () => {
    const slot = fc.option(fc.string(), { nil: undefined });
    // Equal pairs are built, not hoped for: two random strings rarely match.
    const pair = fc.oneof(
      slot.map((value) => [value, value] as const),
      fc.tuple(slot, slot),
    );
    fc.assert(
      fc.property(pair, ([current, lastSeen]) => {
        // Act
        const decision = decide("write", current, lastSeen);

        // Assert
        expect(decision === "proceed").toBe(current === lastSeen);
      }),
    );
  });
});
