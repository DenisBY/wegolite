// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The capsule crew record (FOUND-21, plan 27-02): `isCrewRecord` accepts
 * exactly Oolite's `OOCharacter` data in the limits.ts bounds, `crewHashText`
 * prints its nine integers, and `copyCrew` shares nothing.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  copyCrew,
  crewHashText,
  isCrewRecord,
} from "../../../src/sim/world/crew.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import {
  CREW_INSURANCE_VALUES,
  MAX_CREW_LEGAL_STATUS,
  MAX_CREW_SEED_BYTE,
  MAX_SYSTEM_INDEX,
} from "../../../src/sim/world/limits.js";

/** A rescued trader: seed bytes, Lave (7), bounty 64, insurance 250 credits. */
const TRADER: CrewRecord = {
  seed: [12, 200, 7, 0, 255, 99],
  originSystem: 7,
  legalStatus: 64,
  insuranceCredits: 250,
};

describe("isCrewRecord", () => {
  it("should accept a crew record inside every bound", () => {
    expect(isCrewRecord(TRADER)).toBe(true);
  });

  it("should accept the bounds themselves", () => {
    expect(
      isCrewRecord({
        seed: [0, 0, 0, 0, 0, MAX_CREW_SEED_BYTE],
        originSystem: MAX_SYSTEM_INDEX,
        legalStatus: MAX_CREW_LEGAL_STATUS,
        insuranceCredits: 500,
      }),
    ).toBe(true);
  });

  it.each([
    ["five seed bytes", { ...TRADER, seed: [1, 2, 3, 4, 5] }],
    ["seven seed bytes", { ...TRADER, seed: [1, 2, 3, 4, 5, 6, 7] }],
    ["a NaN seed byte", { ...TRADER, seed: [1, 2, Number.NaN, 4, 5, 6] }],
    ["a seed byte of 1.5", { ...TRADER, seed: [1, 2, 1.5, 4, 5, 6] }],
    ["a seed byte of -1", { ...TRADER, seed: [1, 2, -1, 4, 5, 6] }],
    ["a seed with a hole", { ...TRADER, seed: seedWithHole() }],
    ["a seed that is not an array", { ...TRADER, seed: "123456" }],
    ["an origin system of -1", { ...TRADER, originSystem: -1 }],
    ["a NaN legal status", { ...TRADER, legalStatus: Number.NaN }],
    ["an insurance of 2.5", { ...TRADER, insuranceCredits: 2.5 }],
    ["a missing insurance", { ...TRADER, insuranceCredits: undefined }],
    ["an extra key", { ...TRADER, name: "Ronald" }],
    ["null", null],
    ["an array", [1, 2, 3, 4, 5, 6, 7, 64, 250]],
    ["a string", "crew"],
  ] as const)("should reject a record with %s", (_name, value) => {
    expect(isCrewRecord(value)).toBe(false);
  });

  it.each([0, 25, 125, 250, 500])(
    "should accept Oolite's insurance of %i credits",
    (insuranceCredits) => {
      expect(isCrewRecord({ ...TRADER, insuranceCredits })).toBe(true);
    },
  );

  it.each([1, 124, 1000])(
    "should reject an insurance of %i credits, which no character holds",
    (insuranceCredits) => {
      expect(isCrewRecord({ ...TRADER, insuranceCredits })).toBe(false);
    },
  );

  it("should always accept a record built inside the bounds", () => {
    fc.assert(
      fc.property(crewArb(), (crew) => {
        expect(isCrewRecord(crew)).toBe(true);
      }),
    );
  });

  it("should always reject a record with one field pushed one past its bound", () => {
    fc.assert(
      fc.property(crewArb(), fc.integer({ min: 0, max: 8 }), (crew, field) => {
        // Arrange: field 0..5 is a seed byte, 6..8 the three scalars.
        const seed = [...crew.seed];
        const broken: Record<string, unknown> = { ...crew, seed };
        if (field < 6) seed[field] = MAX_CREW_SEED_BYTE + 1;
        else if (field === 6) broken.originSystem = MAX_SYSTEM_INDEX + 1;
        else if (field === 7) broken.legalStatus = MAX_CREW_LEGAL_STATUS + 1;
        else broken.insuranceCredits = 501;

        // Act / Assert
        expect(isCrewRecord(broken)).toBe(false);
      }),
    );
  });
});

describe("crewHashText", () => {
  it("should print the seed, origin system, legal status and insurance joined by dots", () => {
    expect(crewHashText(TRADER)).toBe("12.200.7.0.255.99.7.64.250");
  });

  it("should always print nine dot-separated integers that read back as the record", () => {
    fc.assert(
      fc.property(crewArb(), (crew) => {
        // Act
        const text = crewHashText(crew);

        // Assert
        const parts = text.split(".");
        expect(parts).toHaveLength(9);
        expect(parts.every((part) => /^\d+$/.test(part))).toBe(true);
        expect(parts.map(Number)).toEqual([
          ...crew.seed,
          crew.originSystem,
          crew.legalStatus,
          crew.insuranceCredits,
        ]);
      }),
    );
  });
});

describe("copyCrew", () => {
  it("should return an equal record that shares no seed array", () => {
    // Act
    const copy = copyCrew(TRADER);

    // Assert
    expect(copy).toEqual(TRADER);
    expect(copy).not.toBe(TRADER);
    expect(copy.seed).not.toBe(TRADER.seed);
  });
});

// Helpers

/** Any crew record inside the limits.ts bounds. */
function crewArb(): fc.Arbitrary<CrewRecord> {
  const byte = fc.integer({ min: 0, max: MAX_CREW_SEED_BYTE });
  return fc.record({
    seed: fc.tuple(byte, byte, byte, byte, byte, byte),
    originSystem: fc.integer({ min: 0, max: MAX_SYSTEM_INDEX }),
    legalStatus: fc.integer({ min: 0, max: MAX_CREW_LEGAL_STATUS }),
    insuranceCredits: fc.constantFrom(...CREW_INSURANCE_VALUES),
  });
}

/** Six seed slots with index 1 left as a hole: `[12, <hole>, 7, 0, 255, 99]`. */
function seedWithHole(): number[] {
  const seed = new Array<number>(6);
  seed[0] = 12;
  seed[2] = 7;
  seed[3] = 0;
  seed[4] = 255;
  seed[5] = 99;
  return seed;
}
