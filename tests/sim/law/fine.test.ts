// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The arithmetic of Oolite's `getFined` (LAW-02, D-06; `PlayerEntity.m:10450-10474`). */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { dockingFine } from "../../../src/sim/law/fine.js";
import { MAX_BOUNTY } from "../../../src/sim/world/limits.js";

/** A government with the plain fine of 50 credits per point. */
const DICTATORSHIP = 3;

describe("dockingFine", () => {
  it("should take 50 credits per point and clear the status", () => {
    expect(dockingFine(7, 10_000, DICTATORSHIP)).toEqual({
      fine: 3500,
      paid: 3500,
      credits: 6500,
      status: 0,
    });
  });

  it.each([
    { government: 0, fine: 7000 },
    { government: 1, fine: 7000 },
    { government: 2, fine: 3500 },
    { government: 5, fine: 3500 },
    { government: 6, fine: 7000 },
    { government: 7, fine: 7000 },
  ])(
    "should charge $fine decicredits for a status of 7 in government $government",
    ({ government, fine }) => {
      expect(dockingFine(7, 10_000, government)).toMatchObject({
        fine,
        credits: 10_000 - fine,
      });
    },
  );

  it("should clear the status with credits exactly equal to the fine", () => {
    expect(dockingFine(7, 3500, DICTATORSHIP)).toEqual({
      fine: 3500,
      paid: 3500,
      credits: 0,
      status: 0,
    });
  });

  it("should take everything and leave one point with one decicredit less", () => {
    expect(dockingFine(7, 3499, DICTATORSHIP)).toEqual({
      fine: 3500,
      paid: 3499,
      credits: 0,
      status: 1,
    });
  });

  it("should leave the whole status to a player without credits", () => {
    expect(dockingFine(50, 0, DICTATORSHIP)).toEqual({
      fine: 25_000,
      paid: 0,
      credits: 0,
      status: 50,
    });
  });

  it("should fine nobody with a status of 0", () => {
    expect(dockingFine(0, 10_000, DICTATORSHIP)).toBeUndefined();
  });

  it("should never lose a credit, raise a status or forgive an unpaid fine", () => {
    let short = 0;
    let whole = 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: MAX_BOUNTY }),
        // Up to just above the largest fine, and any balance at all.
        fc.oneof(fc.nat({ max: 70_000_000 }), fc.maxSafeNat()),
        fc.integer({ min: 0, max: 7 }),
        (status, credits, government) => {
          const result = dockingFine(status, credits, government);
          if (result === undefined) throw new Error("no fine");

          expect(Object.values(result).every(Number.isSafeInteger)).toBe(true);
          expect(result.credits).toBeGreaterThanOrEqual(0);
          expect(result.credits + result.paid).toBe(credits);
          expect(result.status).toBeLessThanOrEqual(status);
          if (credits < result.fine) {
            short += 1;
            expect(result.credits).toBe(0);
            expect(result.status).toBeGreaterThanOrEqual(1);
          } else {
            whole += 1;
            expect(result.paid).toBe(result.fine);
            expect(result.status).toBe(0);
          }
        },
      ),
      { seed: 2508, numRuns: 500 },
    );
    expect(short).toBeGreaterThan(20);
    expect(whole).toBeGreaterThan(20);
  });
});
