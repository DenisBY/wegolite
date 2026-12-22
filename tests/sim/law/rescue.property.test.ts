// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The properties of the docking settlement (LAW-05, plan 32-12) over any hold
 * of crewed and crewless entries, any government, world seed and tick: only
 * the crewed entries leave, the credits are the records' sum, each crew with
 * neither insurance nor a legal status is one Slaves tonne, the result is a
 * function of its inputs, and every amount is a bounded non-negative integer.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import { settleRescuees } from "../../../src/sim/law/rescue.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import {
  CREW_INSURANCE_VALUES,
  MAX_CREW_LEGAL_STATUS,
  MAX_CREW_SEED_BYTE,
  MAX_SYSTEM_INDEX,
} from "../../../src/sim/world/limits.js";

const byte = fc.integer({ min: 0, max: MAX_CREW_SEED_BYTE });

const crewArb: fc.Arbitrary<CrewRecord> = fc.record({
  seed: fc.tuple(byte, byte, byte, byte, byte, byte),
  originSystem: fc.integer({ min: 0, max: MAX_SYSTEM_INDEX }),
  legalStatus: fc.oneof(
    fc.constant(0),
    fc.integer({ min: 0, max: MAX_CREW_LEGAL_STATUS }),
  ),
  insuranceCredits: fc.constantFrom(...CREW_INSURANCE_VALUES),
});

const podArb: fc.Arbitrary<HoldPod> = fc.oneof(
  fc.record({
    commodity: fc.constantFrom("food", "gold", "slaves"),
    amount: fc.integer({ min: 1, max: 1000 }),
  }),
  crewArb.map((crew) => ({ commodity: "slaves", amount: 1, crew })),
);

/** The hold, the government and the docking's key. */
const dockingArb = fc.record({
  hold: fc.array(podArb, { maxLength: 64 }),
  government: fc.integer({ min: 0, max: 7 }),
  worldSeed: fc.integer({ min: 0, max: 0xffffffff }),
  tick: fc.nat(),
});

describe("settleRescuees, for any hold", () => {
  it("should remove the crewed entries and only them, in order", () => {
    fc.assert(
      fc.property(dockingArb, ({ hold, government, worldSeed, tick }) => {
        const settled = settleRescuees(hold, government, worldSeed, tick);

        expect(settled.hold).toEqual(hold.filter((pod) => !pod.crew));
        expect(settled.records.map((record) => record.crew)).toEqual(
          hold.flatMap((pod) => (pod.crew === undefined ? [] : [pod.crew])),
        );
      }),
    );
  });

  it("should pay the sum of the records", () => {
    fc.assert(
      fc.property(dockingArb, ({ hold, government, worldSeed, tick }) => {
        const settled = settleRescuees(hold, government, worldSeed, tick);

        expect(settled.credits).toBe(
          settled.records.reduce((sum, record) => sum + record.paid, 0),
        );
      }),
    );
  });

  it("should give one Slaves tonne per crew with neither insurance nor a legal status", () => {
    fc.assert(
      fc.property(dockingArb, ({ hold, government, worldSeed, tick }) => {
        const neither = hold.filter(
          ({ crew }) =>
            crew !== undefined &&
            crew.legalStatus === 0 &&
            crew.insuranceCredits === 0,
        ).length;

        const settled = settleRescuees(hold, government, worldSeed, tick);

        expect(settled.slaves).toBe(neither);
        expect(
          settled.records.filter(({ kind }) => kind === "slave"),
        ).toHaveLength(neither);
      }),
    );
  });

  it("should give the same result for the same inputs", () => {
    fc.assert(
      fc.property(dockingArb, ({ hold, government, worldSeed, tick }) => {
        expect(settleRescuees(hold, government, worldSeed, tick)).toEqual(
          settleRescuees(hold, government, worldSeed, tick),
        );
      }),
    );
  });

  it("should pay non-negative integers within Oolite's reward and insurance", () => {
    fc.assert(
      fc.property(dockingArb, ({ hold, government, worldSeed, tick }) => {
        const settled = settleRescuees(hold, government, worldSeed, tick);

        expect(Number.isSafeInteger(settled.credits)).toBe(true);
        for (const record of settled.records) {
          const reward = (5 + government) * record.crew.legalStatus;
          const insurance = 10 * record.crew.insuranceCredits;
          expect(Number.isInteger(record.paid)).toBe(true);
          expect(record.paid).toBeGreaterThanOrEqual(0);
          expect(record.paid).toBeLessThanOrEqual(Math.max(reward, insurance));
          if ("other" in record) {
            expect(Number.isInteger(record.other)).toBe(true);
            expect(record.other).toBeGreaterThanOrEqual(0);
            expect(Number.isInteger(record.variant)).toBe(true);
            expect(record.variant).toBeGreaterThanOrEqual(0);
            expect(record.variant).toBeLessThanOrEqual(0xffffffff);
          }
        }
      }),
    );
  });

  it("should never change its input hold", () => {
    fc.assert(
      fc.property(dockingArb, ({ hold, government, worldSeed, tick }) => {
        const before = structuredClone(hold);

        settleRescuees(hold, government, worldSeed, tick);

        expect(hold).toEqual(before);
      }),
    );
  });
});
