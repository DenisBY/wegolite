// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's hold at launch and at docking (Phase 24, D-01): Oolite's
 * `loadCargoPods` (`PlayerEntity.m:299-357`, `:410-418`) turns the manifest
 * into pods and keeps only the safe, and `unloadCargoPods` (`:263-279`,
 * `:199-221`) merges every pod back.
 *
 * The expected pods are derived by hand from the C lines and written as
 * literals: a good in tonnes makes one 1 t pod per tonne and leaves nothing
 * (`:308-314`); a good in kilograms or grams keeps up to 499 kg / 499,999 g in
 * the manifest and puts the rest in 1,000 kg / 1,000,000 g pods, the last pod
 * taking the remainder (`:315-355`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { CommodityUnit } from "../../../src/content/types.js";
import {
  GRAMS_PER_POD,
  KILOGRAMS_PER_POD,
  MAX_GRAMS_IN_SAFE,
  MAX_KILOGRAMS_IN_SAFE,
  loadCargoPods,
  podsFor,
  setCargo,
  unloadCargoPods,
} from "../../../src/sim/economy/cargo.js";
import type { Cargo } from "../../../src/sim/economy/cargo.js";
import { commoditiesFixture } from "../../helpers/commodities.js";

const COMMODITIES = commoditiesFixture();

/** A null-prototype hold, as the sim builds one. */
function hold(entries: Record<string, number>): Cargo {
  let cargo: Cargo = Object.create(null) as Cargo;
  for (const [key, quantity] of Object.entries(entries)) {
    cargo = setCargo(cargo, key, quantity);
  }
  return cargo;
}

describe("loadCargoPods at launch (D-01)", () => {
  it("should turn 3 t of food, 1,250 kg of gold and 1,000,000 g of gem-stones into pods in catalogue order, keeping only the safe", () => {
    // Arrange
    const cargo = hold({ gem_stones: 1_000_000, gold: 1250, food: 3 });

    // Act
    const loaded = loadCargoPods(cargo, COMMODITIES);

    // Assert: food 3 x 1 t; gold 1,250 - 499 = 751 kg in one pod; gem-stones
    // 1,000,000 - 499,999 = 500,001 g in one pod.
    expect(loaded.pods).toEqual([
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
      { commodity: "gold", amount: 751 },
      { commodity: "gem_stones", amount: 500_001 },
    ]);
    expect({ ...loaded.manifest }).toEqual({
      gold: 499,
      gem_stones: 499_999,
    });
  });

  it("should split a large kg hold into full 1,000 kg pods with the dregs last and no empty pod", () => {
    // 2,499 kg: 2,000 after the safe, exactly two full pods (`:338-340`).
    expect(loadCargoPods(hold({ gold: 2499 }), COMMODITIES).pods).toEqual([
      { commodity: "gold", amount: 1000 },
      { commodity: "gold", amount: 1000 },
    ]);
    // 2,700 kg: 2,201 after the safe, two full pods and the dregs of 201.
    expect(loadCargoPods(hold({ gold: 2700 }), COMMODITIES).pods).toEqual([
      { commodity: "gold", amount: 1000 },
      { commodity: "gold", amount: 1000 },
      { commodity: "gold", amount: 201 },
    ]);
  });

  it("should leave a hold within the safe as it is, with no pod", () => {
    const cargo = hold({ gold: 499, gem_stones: 499_999 });

    const loaded = loadCargoPods(cargo, COMMODITIES);

    expect(loaded.pods).toEqual([]);
    expect({ ...loaded.manifest }).toEqual({ gold: 499, gem_stones: 499_999 });
  });

  it.each([
    // [kg held, pods, kg kept in the safe]: the launch keeps
    // min(quantity, 499) and pods the rest (`PlayerEntity.m:315-355`).
    [499, [], 499],
    [500, [1], 499],
    [1499, [1000], 499],
    [1500, [1000, 1], 499],
  ])(
    "should load %i kg of gold as pods %j and keep %i kg in the safe",
    (quantity, amounts, safe) => {
      const loaded = loadCargoPods(hold({ gold: quantity }), COMMODITIES);

      expect(loaded.pods).toEqual(
        amounts.map((amount) => ({ commodity: "gold", amount })),
      );
      expect({ ...loaded.manifest }).toEqual({ gold: safe });
    },
  );

  it("should leave its input untouched", () => {
    const cargo = hold({ food: 2, gold: 1250 });

    loadCargoPods(cargo, COMMODITIES);

    expect({ ...cargo }).toEqual({ food: 2, gold: 1250 });
  });
});

describe("unloadCargoPods at docking (D-01)", () => {
  it("should merge every pod back into the manifest the launch left", () => {
    const cargo = hold({ gem_stones: 1_000_000, gold: 1250, food: 3 });
    const loaded = loadCargoPods(cargo, COMMODITIES);

    const merged = unloadCargoPods(loaded.manifest, loaded.pods);

    expect({ ...merged }).toEqual({
      food: 3,
      gold: 1250,
      gem_stones: 1_000_000,
    });
  });

  it("should add a pod of a good the manifest lacks", () => {
    const merged = unloadCargoPods(hold({ gold: 400 }), [
      { commodity: "furs", amount: 1 },
      { commodity: "gold", amount: 1000 },
      { commodity: "furs", amount: 1 },
    ]);

    expect({ ...merged }).toEqual({ gold: 1400, furs: 2 });
  });

  it("should leave the manifest and the pods untouched", () => {
    const manifest = hold({ gold: 400 });
    const pods = [{ commodity: "gold", amount: 1000 }];

    unloadCargoPods(manifest, pods);

    expect({ ...manifest }).toEqual({ gold: 400 });
    expect(pods).toEqual([{ commodity: "gold", amount: 1000 }]);
  });
});

describe("the docking merge within capacity (D-01, T-24-08)", () => {
  /** The pod size and the safe of each precious-metal unit (`cargo.ts`). */
  const RULES: readonly {
    readonly unit: CommodityUnit;
    readonly podSize: number;
    readonly safe: number;
  }[] = [
    { unit: "kg", podSize: KILOGRAMS_PER_POD, safe: MAX_KILOGRAMS_IN_SAFE },
    { unit: "g", podSize: GRAMS_PER_POD, safe: MAX_GRAMS_IN_SAFE },
  ];

  it.each(RULES)(
    "should never need more $unit pods for the merged quantity than the held pods it merges (review finding 20)",
    async ({ unit, podSize, safe }) => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 0, max: safe }),
          fc.array(fc.integer({ min: 1, max: podSize })),
          (kept, amounts) => {
            // Arrange: a safe of `kept` and k held pods of this unit.
            const merged = amounts.reduce((sum, amount) => sum + amount, kept);

            // Act
            const pods = podsFor(unit, merged);

            // Assert
            expect(pods).toBeLessThanOrEqual(amounts.length);
          },
        ),
      );
    },
  );

  it("should give back the hold it loaded: unloadCargoPods(loadCargoPods(c)) equals c", async () => {
    /** A quantity a hold of up to 35 pods can carry, per unit. */
    const quantityOf = (unit: CommodityUnit): fc.Arbitrary<number> =>
      unit === "t"
        ? fc.integer({ min: 1, max: 35 })
        : unit === "kg"
          ? fc.integer({ min: 1, max: 35 * KILOGRAMS_PER_POD })
          : fc.integer({ min: 1, max: 35 * GRAMS_PER_POD });
    /** Any subset of the catalogue, each good with a quantity of its unit. */
    const cargoArb: fc.Arbitrary<Record<string, number>> = fc
      .tuple(
        ...COMMODITIES.map((commodity) =>
          fc.option(quantityOf(commodity.unit), { nil: undefined }),
        ),
      )
      .map((quantities) => {
        const entries: Record<string, number> = {};
        COMMODITIES.forEach((commodity, index) => {
          const quantity = quantities[index];
          if (quantity !== undefined) entries[commodity.key] = quantity;
        });
        return entries;
      });
    await fc.assert(
      fc.property(cargoArb, (entries) => {
        // Arrange
        const cargo = hold(entries);

        // Act
        const loaded = loadCargoPods(cargo, COMMODITIES);
        const merged = unloadCargoPods(loaded.manifest, loaded.pods);

        // Assert
        expect({ ...merged }).toEqual({ ...cargo });
      }),
    );
  });
});
