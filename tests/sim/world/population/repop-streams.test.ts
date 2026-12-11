// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's draw streams (Phase 26, plan 26-05, WORLD-19, T-26-11).
 *
 * Every repopulation draw is a stateless fork of the world seed by roll, gate
 * and slot under the RNG purpose "repop" (code 8): a roll needs no state from
 * an earlier one, a gate's draws never depend on another gate, and no stream
 * equals one of the initial population's ("pop") streams for the same world.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  REPOP_GATE_COUNT,
  gateDraw,
  repopDraws,
} from "../../../../src/sim/world/population/repop-streams.js";
import {
  POPULATION_TAG_CODES,
  countDraws,
  populationDraws,
  type PopulationTag,
} from "../../../../src/sim/world/population/streams.js";
import { POPULATOR_ENTRIES } from "../../../../src/sim/world/population/table.js";

const SEED = fc.integer({ min: 0, max: 0xffffffff });
const ROLL = fc.integer({ min: 0, max: 1_000_000 });
const GATE = fc.integer({ min: 0, max: REPOP_GATE_COUNT - 1 });
const SLOT = fc.integer({ min: 0, max: 7 });

const TAGS = Object.keys(POPULATION_TAG_CODES).filter(isPopulationTag);

describe("gateDraw", () => {
  it("should give the same draw in [0, 1) for the same world, roll, gate and slot", () => {
    // Arrange
    const args = [0x1234abcd, 3, 18, 0] as const;

    // Act
    const first = gateDraw(...args);
    const second = gateDraw(...args);

    // Assert
    expect(first).toBe(second);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(1);
  });

  it("should not move one gate's draw when another gate is drawn first or not at all", () => {
    // Arrange
    const alone = gateDraw(42, 7, 20, 1);

    // Act
    gateDraw(42, 7, 19, 0);
    gateDraw(42, 6, 20, 1);
    const after = gateDraw(42, 7, 20, 1);

    // Assert
    expect(after).toBe(alone);
  });

  it("should always draw in [0, 1)", () => {
    fc.assert(
      fc.property(SEED, ROLL, GATE, SLOT, (seed, roll, gate, slot) => {
        // Act
        const value = gateDraw(seed, roll, gate, slot);

        // Assert
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }),
    );
  });

  it("should give a different draw when any one of world, roll, gate or slot differs", () => {
    fc.assert(
      fc.property(
        SEED,
        ROLL,
        GATE,
        SLOT,
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 1, max: 6 }),
        (seed, roll, gate, slot, which, step) => {
          // Arrange: change exactly one argument, staying in its range.
          const other = [seed, roll, gate, slot];
          const bounds = [0x100000000, 1_000_001, REPOP_GATE_COUNT, 8];
          other[which] = ((other[which] ?? 0) + step) % (bounds[which] ?? 1);

          // Act
          const a = gateDraw(seed, roll, gate, slot);
          const b = gateDraw(
            other[0] ?? 0,
            other[1] ?? 0,
            other[2] ?? 0,
            other[3] ?? 0,
          );

          // Assert
          expect(b).not.toBe(a);
        },
      ),
      { seed: 2605, numRuns: 500 },
    );
  });

  it("should refuse a gate or slot outside the unsigned 32-bit range", () => {
    expect(() => gateDraw(1, 0, -1, 0)).toThrow(RangeError);
    expect(() => gateDraw(1, 0, 0, 1.5)).toThrow(RangeError);
    expect(() => gateDraw(1, -1, 0, 0)).toThrow(RangeError);
  });
});

describe("repopDraws", () => {
  it("should replay the same group draws for the same world, roll and gate", () => {
    // Arrange
    const first = repopDraws(99, 12, 23);
    const second = repopDraws(99, 12, 23);

    // Act
    const a = TAGS.map((tag) => [first.next(tag), first.next(tag)]);
    const b = TAGS.map((tag) => [second.next(tag), second.next(tag)]);

    // Assert
    expect(a).toEqual(b);
  });

  it("should keep each tag's stream apart from the others and from the gate draws", () => {
    // Arrange
    const draws = repopDraws(5, 1, 0);

    // Act
    const firsts = TAGS.map((tag) => draws.next(tag));
    const gates = [0, 1, 2].map((slot) => gateDraw(5, 1, 0, slot));

    // Assert
    expect(new Set([...firsts, ...gates]).size).toBe(TAGS.length + 3);
  });

  it("should never equal one of the initial population's streams of the same world", () => {
    fc.assert(
      fc.property(SEED, ROLL, GATE, (seed, roll, gate) => {
        // Arrange: the first draw of every tag of this roll and gate, and of
        // every gate slot.
        const repop = repopDraws(seed, roll, gate);
        const ours = new Set([
          ...TAGS.map((tag) => repop.next(tag)),
          ...[0, 1].map((slot) => gateDraw(seed, roll, gate, slot)),
        ]);

        // Act: the first draw of every initial-population stream of the same
        // world (each entry's count stream, groups 0 to 3 of each entry).
        const pop = POPULATOR_ENTRIES.flatMap((entry) => [
          countDraws(seed, entry.ordinal)(),
          ...[0, 1, 2, 3].flatMap((group) => {
            const draws = populationDraws(seed, entry.ordinal, group);
            return TAGS.map((tag) => draws.next(tag));
          }),
        ]);

        // Assert
        expect(pop.filter((value) => ours.has(value))).toEqual([]);
      }),
      { seed: 2605, numRuns: 40 },
    );
  });

  it("should refuse an unknown tag", () => {
    const draws = repopDraws(1, 0, 0);
    expect(() => draws.next("constructor" as PopulationTag)).toThrow(
      RangeError,
    );
  });
});

describe("the repopulation stream contract", () => {
  it("should keep its pinned vectors (changing them re-rolls every repopulation)", () => {
    // These literal values are the stream contract, as tests/sim/rng.test.ts
    // pins the forks: a change of code, salt or derivation moves them. They
    // were taken from the first implementation (plan 26-05) and are never
    // re-pinned to follow a change.
    expect([
      gateDraw(0, 0, 0, 0),
      gateDraw(0x1234abcd, 7, 18, 1),
      repopDraws(726532988, 3, 23).next("pick"),
    ]).toEqual([0.3794780250173062, 0.9181840356905013, 0.6841095886193216]);
  });
});

// Helpers

function isPopulationTag(key: string): key is PopulationTag {
  return Object.hasOwn(POPULATION_TAG_CODES, key);
}
