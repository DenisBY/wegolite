// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The legal status of a manifest (LAW-07): Oolite's `legalStatusOfManifest`
 * (`StationEntity.m:150-165`), with the vendored legalities (slaves 1,
 * firearms 1, narcotics 2 on export; every import 0).
 */

import { describe, expect, it } from "vitest";

import {
  manifestPenalty,
  restrictedGoods,
} from "../../../src/sim/law/contraband.js";
import { commoditiesFixture } from "../../helpers/commodities.js";

const COMMODITIES = commoditiesFixture();

describe("manifestPenalty on export", () => {
  it.each([
    { cargo: { slaves: 10 }, penalty: 10 },
    { cargo: { narcotics: 10 }, penalty: 20 },
    { cargo: { slaves: 5, firearms: 5 }, penalty: 10 },
    { cargo: { slaves: 5, firearms: 5, food: 12, computers: 3 }, penalty: 10 },
    { cargo: {}, penalty: 0 },
    { cargo: { food: 20 }, penalty: 0 },
  ])("should be $penalty for $cargo", ({ cargo, penalty }) => {
    expect(manifestPenalty(cargo, COMMODITIES, "export")).toBe(penalty);
  });

  it("should count nothing for a key the catalogue does not know", () => {
    expect(
      manifestPenalty({ moonshine: 9, slaves: 1 }, COMMODITIES, "export"),
    ).toBe(1);
  });

  it("should count grams and kilograms as units, as Oolite does", () => {
    const precious = [
      {
        key: "gold",
        name: "Gold",
        unit: "kg",
        legalityExport: 1,
        legalityImport: 0,
      },
      {
        key: "gem_stones",
        name: "Gem-Stones",
        unit: "g",
        legalityExport: 2,
        legalityImport: 0,
      },
    ] as const;

    expect(
      manifestPenalty({ gold: 3, gem_stones: 4 }, precious, "export"),
    ).toBe(11);
  });
});

describe("manifestPenalty on import", () => {
  it("should be 0 for any hold with the vendored data", () => {
    expect(
      manifestPenalty(
        { slaves: 10, narcotics: 10, firearms: 10 },
        COMMODITIES,
        "import",
      ),
    ).toBe(0);
  });

  it("should read the import legality, not the export one", () => {
    const smuggled = COMMODITIES.map((commodity) =>
      commodity.key === "slaves"
        ? { ...commodity, legalityImport: 1, legalityExport: 0 }
        : commodity,
    );

    expect(manifestPenalty({ slaves: 10 }, smuggled, "import")).toBe(10);
    expect(manifestPenalty({ slaves: 10 }, smuggled, "export")).toBe(0);
  });
});

describe("restrictedGoods", () => {
  it("should name the goods that cost status, in catalogue order, with quantity and unit", () => {
    expect(
      restrictedGoods(
        { firearms: 5, food: 3, slaves: 5 },
        COMMODITIES,
        "export",
      ),
    ).toEqual([
      { key: "slaves", name: "Slaves", quantity: 5, unit: "t" },
      { key: "firearms", name: "Firearms", quantity: 5, unit: "t" },
    ]);
  });

  it("should name nothing for a hold of legal goods", () => {
    expect(restrictedGoods({ food: 3 }, COMMODITIES, "export")).toEqual([]);
  });
});
