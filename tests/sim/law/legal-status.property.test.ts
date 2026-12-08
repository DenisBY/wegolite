// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The legal status over any sequence of law operations (LAW-01, LAW-02, K4):
 * it falls only by the halving at a hyperspace arrival
 * (`PlayerEntity.m:6887`), by the reduction for drawing an attacker off the
 * police (`oolite-priorityai.js:5316-5322`) and by a paid fine. An offence
 * never clears a bit.
 *
 * The fine's own rule is not part of the law module, so a fine is a step to any
 * lower value.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  assistedPolice,
  halveOnArrival,
  legalStatusWord,
  markOffender,
  OFFENCE_ATTACKED_INNOCENT,
  OFFENCE_ATTACKED_POLICE,
  OFFENCE_KILLED_POLICE,
  OFFENCE_SEEN_BY_POLICE,
} from "../../../src/sim/law/legal-status.js";
import { MAX_BOUNTY } from "../../../src/sim/world/limits.js";

describe("legalStatusWord", () => {
  it.each([
    { status: 0, word: "clean" },
    { status: 1, word: "offender" },
    { status: 50, word: "offender" },
    { status: 51, word: "fugitive" },
    { status: MAX_BOUNTY, word: "fugitive" },
  ])("should call a status of $status $word", ({ status, word }) => {
    expect(legalStatusWord(status)).toBe(word);
  });

  it("should never name a lower class for a higher status", () => {
    const classes = ["clean", "offender", "fugitive"];
    fc.assert(
      fc.property(statusArb, statusArb, (a, b) => {
        const [low, high] = a <= b ? [a, b] : [b, a];
        expect(classes.indexOf(legalStatusWord(low))).toBeLessThanOrEqual(
          classes.indexOf(legalStatusWord(high)),
        );
      }),
    );
  });
});

describe("assistedPolice", () => {
  it.each([
    { before: 64, after: 51 },
    { before: 7, after: 6 },
    { before: 3, after: 2 },
    { before: 2, after: 2 },
    { before: 1, after: 1 },
    { before: 0, after: 0 },
  ])(
    "should round 4/5 of $before to nearest, $after, as measured",
    ({ before, after }) => {
      expect(assistedPolice(before)).toBe(after);
    },
  );
});

describe("the legal status over a sequence of law operations", () => {
  it("should fall only by an arrival, a help or a fine, and stay an integer in range", () => {
    fc.assert(
      fc.property(statusArb, fc.array(operationArb), (start, operations) => {
        let status = start;
        for (const operation of operations) {
          const before = status;
          status = apply(before, operation);

          expect(Number.isInteger(status)).toBe(true);
          expect(status).toBeGreaterThanOrEqual(0);
          expect(status).toBeLessThanOrEqual(MAX_BOUNTY);
          if (operation.kind === "offence") {
            // Every bit that was set is still set, so the status did not fall,
            // and the offence's own bits are set too.
            expect(status & before).toBe(before);
            expect(status & operation.bits).toBe(operation.bits);
          } else {
            expect(status).toBeLessThanOrEqual(before);
          }
        }
      }),
    );
  });

  it("should reach clean by arrivals alone, from any status", () => {
    fc.assert(
      fc.property(statusArb, (start) => {
        // 65535 has 16 bits, and each arrival drops one.
        const end = Array.from({ length: 16 }).reduce<number>(
          halveOnArrival,
          start,
        );
        expect(end).toBe(0);
      }),
    );
  });
});

// Helpers

const statusArb = fc.integer({ min: 0, max: MAX_BOUNTY });

const operationArb: fc.Arbitrary<LawOperation> = fc.oneof(
  fc.record({
    kind: fc.constant("offence" as const),
    bits: fc.constantFrom(
      OFFENCE_SEEN_BY_POLICE,
      OFFENCE_ATTACKED_INNOCENT,
      OFFENCE_ATTACKED_POLICE,
      OFFENCE_KILLED_POLICE,
    ),
  }),
  fc.constant({ kind: "arrival" as const }),
  fc.constant({ kind: "help" as const }),
  fc.record({ kind: fc.constant("fine" as const), paidTo: statusArb }),
);

/** One way the status changes. */
type LawOperation =
  | { readonly kind: "offence"; readonly bits: number }
  | { readonly kind: "arrival" }
  | { readonly kind: "help" }
  | { readonly kind: "fine"; readonly paidTo: number };

function apply(status: number, operation: LawOperation): number {
  switch (operation.kind) {
    case "offence":
      return markOffender(status, operation.bits);
    case "arrival":
      return halveOnArrival(status);
    case "help":
      return assistedPolice(status);
    case "fine":
      return Math.min(status, operation.paidTo);
  }
}
