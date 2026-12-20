// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The settlement of rescued crews at docking (LAW-05, D-12, plan 32-12):
 * Oolite's `processEscapePods` (`PlayerEntityContracts.m:61-140`). The
 * expected amounts are Oolite's formulas in decicredits: a reward of
 * `(5 + government) x legal status`, an insurance of `10 x insurance credits`.
 */

import { describe, expect, it } from "vitest";

import { setCargo } from "../../../src/sim/economy/cargo.js";
import type { Cargo, HoldPod } from "../../../src/sim/economy/cargo.js";
import { manifestPenalty } from "../../../src/sim/law/contraband.js";
import { settleDraw, settleRescuees } from "../../../src/sim/law/rescue.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import { commoditiesFixture } from "../../helpers/commodities.js";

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

describe("settleRescuees, by Oolite's four branches", () => {
  it.each([
    // Government 7, legal 1, insurance 500: reward 12, insurance 5000. With
    // `draw & 7` = 7 the government test (7 > 7) fails and 12 < 5000, so a
    // rescue paying 5000 - 12; with 6 the government test holds, a capture.
    { draw: 7, kind: "insurance", paid: 4988, other: 12 },
    { draw: 6, kind: "bounty", paid: 12, other: 5000 },
  ] as const)(
    "should settle government 7 with draw & 7 = $draw as $kind paying $paid",
    ({ draw, kind, paid, other }) => {
      // Arrange
      const both = crew({ legalStatus: 1, insuranceCredits: 500 });
      const { seed, tick } = keyWithDraw(draw);

      // Act
      const settled = settleRescuees([crewedPod(both)], 7, seed, tick);

      // Assert
      expect(settled.credits).toBe(paid);
      expect(settled.records).toEqual([
        {
          kind,
          paid,
          other,
          variant: settleDraw(seed, tick, 0, 1),
          crew: both,
        },
      ]);
    },
  );

  it("should rescue at government 0 whatever the draw, less the bribe", () => {
    // Reward (5 + 0) x 1 = 5 < insurance 5000, and 0 > draw & 7 never holds.
    const both = crew({ legalStatus: 1, insuranceCredits: 500 });

    for (const draw of [1, 4, 7]) {
      const { seed, tick } = keyWithDraw(draw);
      const settled = settleRescuees([crewedPod(both)], 0, seed, tick);
      expect(settled.records[0]).toMatchObject({
        kind: "insurance",
        paid: 4995,
        other: 5,
      });
    }
  });

  it("should capture when the reward is above the insurance", () => {
    // Reward (5 + 0) x 200 = 1000 >= insurance 10 x 25 = 250.
    const both = crew({ legalStatus: 200, insuranceCredits: 25 });

    const settled = settleRescuees([crewedPod(both)], 0, 1, 1);

    expect(settled.records[0]).toMatchObject({
      kind: "bounty",
      paid: 1000,
      other: 250,
    });
  });

  it("should capture when the reward equals the insurance, for every draw", () => {
    // Reward (5 + 0) x 50 = 250 = insurance 10 x 25 = 250; at government 0
    // the government test never holds, so only `reward >= insurance` decides.
    const both = crew({ legalStatus: 50, insuranceCredits: 25 });

    for (let draw = 0; draw <= 7; draw += 1) {
      const { seed, tick } = keyWithDraw(draw);
      const settled = settleRescuees([crewedPod(both)], 0, seed, tick);
      expect(settled.records[0], `draw ${String(draw)}`).toMatchObject({
        kind: "bounty",
        paid: 250,
        other: 250,
      });
    }
  });

  it.each([0, 3, 7])(
    "should pay a legal status only (5 + government) x legal status at government %i",
    (government) => {
      const wanted = crew({ legalStatus: 40, insuranceCredits: 0 });

      const settled = settleRescuees([crewedPod(wanted)], government, 1, 1);

      expect(settled.credits).toBe((5 + government) * 40);
      expect(settled.records).toEqual([
        { kind: "bounty", paid: (5 + government) * 40, crew: wanted },
      ]);
    },
  );

  it.each([25, 125, 250, 500])(
    "should pay an insurance of %i credits ten times in decicredits",
    (insuranceCredits) => {
      const insured = crew({ legalStatus: 0, insuranceCredits });

      const settled = settleRescuees([crewedPod(insured)], 5, 1, 1);

      expect(settled.credits).toBe(10 * insuranceCredits);
      expect(settled.records[0]?.kind).toBe("insurance");
    },
  );

  it("should make a crew with neither one Slaves tonne, paying nothing", () => {
    const nobody = crew({ legalStatus: 0, insuranceCredits: 0 });

    const settled = settleRescuees([crewedPod(nobody)], 5, 1, 1);

    expect(settled).toEqual({
      credits: 0,
      slaves: 1,
      hold: [],
      records: [{ kind: "slave", paid: 0, crew: nobody }],
    });
  });

  it("should settle several crews in hold order", () => {
    const first = crew({ legalStatus: 0, insuranceCredits: 125 });
    const second = crew({ legalStatus: 0, insuranceCredits: 0 });
    const third = crew({ legalStatus: 40, insuranceCredits: 0 });

    const settled = settleRescuees(
      [crewedPod(first), crewedPod(second), crewedPod(third)],
      3,
      1,
      1,
    );

    expect(settled.records.map((record) => record.crew)).toEqual([
      first,
      second,
      third,
    ]);
    expect(settled.credits).toBe(1250 + 8 * 40);
    expect(settled.slaves).toBe(1);
  });
});

describe("settleRescuees with nothing to settle", () => {
  it.each([
    { name: "an empty hold", hold: [] },
    {
      name: "a hold with no crew",
      hold: [
        { commodity: "food", amount: 1 },
        { commodity: "slaves", amount: 1 },
      ],
    },
  ])("should change nothing for $name", ({ hold }) => {
    const settled = settleRescuees(hold, 4, 1, 1);

    expect(settled).toEqual({ credits: 0, slaves: 0, hold, records: [] });
  });
});

describe("the import check after a settlement", () => {
  it("should add no penalty for the Slaves a settlement adds (legality_import 0)", () => {
    // Arrange
    const commodities = commoditiesFixture();
    const nobody = crew({ legalStatus: 0, insuranceCredits: 0 });
    const { slaves } = settleRescuees([crewedPod(nobody)], 4, 1, 1);
    const manifest = setCargo(Object.create(null) as Cargo, "slaves", slaves);

    // Act
    const penalty = manifestPenalty(manifest, commodities, "import");

    // Assert
    expect(slaves).toBe(1);
    expect(penalty).toBe(0);
  });
});

// Helpers

function crewedPod(member: CrewRecord): HoldPod {
  return { commodity: "slaves", amount: 1, crew: member };
}

/** A world seed and a tick whose first settle draw has `draw & 7` = `draw`. */
function keyWithDraw(draw: number): { seed: number; tick: number } {
  for (let tick = 0; tick < 10_000; tick += 1) {
    if ((settleDraw(0x1234abcd, tick, 0, 0) & 7) === draw) {
      return { seed: 0x1234abcd, tick };
    }
  }
  throw new Error(`no tick gives draw & 7 = ${String(draw)}`);
}

function crew(
  law: Pick<CrewRecord, "legalStatus" | "insuranceCredits">,
): CrewRecord {
  return {
    seed: [0x11, 0x22, 0x33, 0x44, 0x55, 0x66],
    originSystem: 7,
    ...law,
  };
}
