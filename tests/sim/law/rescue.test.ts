// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The settlement of rescued crews at docking (LAW-05, D-12, plan 32-12):
 * Oolite's `processEscapePods` (`PlayerEntityContracts.m:61-140`). The
 * expected amounts are Oolite's formulas in decicredits: a reward of
 * `(5 + government) x legal status`, an insurance of `10 x insurance credits`.
 */

import { describe, expect, it } from "vitest";

import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import { settleRescuees } from "../../../src/sim/law/rescue.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";

const SEEDS = [0, 1, 0x1234abcd, 726_532_988, 0xffffffff] as const;
const TICKS = [0, 1, 4_242, 1_000_000] as const;

describe("settleRescuees", () => {
  it("should pay an insured crew's insurance and take its entry out of the hold", () => {
    // Arrange
    const insured = crew({ legalStatus: 0, insuranceCredits: 125 });
    const food: HoldPod = { commodity: "food", amount: 1 };
    const hold: HoldPod[] = [
      food,
      { commodity: "slaves", amount: 1, crew: insured },
    ];

    // Act
    const settled = settleRescuees(hold, 3, 0x1234abcd, 4_242);

    // Assert
    expect(settled).toEqual({
      credits: 1250,
      slaves: 0,
      hold: [food],
      records: [{ kind: "insurance", paid: 1250, crew: insured }],
    });
  });

  it("should not depend on the draw for a crew with insurance only", () => {
    const insured = crew({ legalStatus: 0, insuranceCredits: 125 });
    const hold: HoldPod[] = [{ commodity: "slaves", amount: 1, crew: insured }];

    const results = SEEDS.flatMap((seed) =>
      TICKS.map((tick) => settleRescuees(hold, 3, seed, tick)),
    );

    for (const result of results) {
      expect(result).toEqual(results[0]);
    }
  });

  it("should give the capture of a crew with both insurance and a legal status the forgone insurance and a variant", () => {
    // Arrange: reward (5 + 0) x 200 = 1000 >= insurance 10 x 25 = 250, so a
    // capture for every draw.
    const both = crew({ legalStatus: 200, insuranceCredits: 25 });

    // Act
    const { records } = settleRescuees(
      [{ commodity: "slaves", amount: 1, crew: both }],
      0,
      0x1234abcd,
      4_242,
    );

    // Assert
    expect(records).toEqual([
      {
        kind: "bounty",
        paid: 1000,
        other: 250,
        variant: expect.any(Number) as number,
        crew: both,
      },
    ]);
  });

  it("should give the rescue of a crew with both the bribe as its other amount and a variant", () => {
    // Arrange: government 0, reward 5 x 1 = 5 < insurance 5000, and
    // `0 > draw & 7` never holds, so a rescue for every draw.
    const both = crew({ legalStatus: 1, insuranceCredits: 500 });

    // Act
    const { records, credits } = settleRescuees(
      [{ commodity: "slaves", amount: 1, crew: both }],
      0,
      0x1234abcd,
      4_242,
    );

    // Assert
    expect(credits).toBe(4995);
    expect(records).toEqual([
      {
        kind: "insurance",
        paid: 4995,
        other: 5,
        variant: expect.any(Number) as number,
        crew: both,
      },
    ]);
  });

  it("should leave neither an other amount nor a variant on the plain branches", () => {
    const hold: HoldPod[] = [
      {
        commodity: "slaves",
        amount: 1,
        crew: crew({ legalStatus: 0, insuranceCredits: 250 }),
      },
      {
        commodity: "slaves",
        amount: 1,
        crew: crew({ legalStatus: 9, insuranceCredits: 0 }),
      },
      {
        commodity: "slaves",
        amount: 1,
        crew: crew({ legalStatus: 0, insuranceCredits: 0 }),
      },
    ];

    const { records } = settleRescuees(hold, 4, 1, 1);

    for (const record of records) {
      expect(record).not.toHaveProperty("other");
      expect(record).not.toHaveProperty("variant");
    }
  });
});

// Helpers

function crew(
  law: Pick<CrewRecord, "legalStatus" | "insuranceCredits">,
): CrewRecord {
  return {
    seed: [0x11, 0x22, 0x33, 0x44, 0x55, 0x66],
    originSystem: 7,
    ...law,
  };
}
