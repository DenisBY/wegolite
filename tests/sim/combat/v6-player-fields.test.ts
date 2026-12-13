// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player-side v6 combat fields (FOUND-21, D-07; plan 27-04): the player's
 * fuel accumulator (Oolite's `fuel_accumulator`, 0.0 at start,
 * `PlayerEntity.m:1885`) and the carried air resistance factor (Oolite's
 * Universe-level `airResistanceFactor`, written by the planet's update and read
 * by the player's next one, `OOPlanetEntity.m:568`, `PlayerEntity.m:2470`).
 *
 * Both start at 0, keep a fresh state pristine (so `hashWorld` prints no combat
 * line, as before), print the optional parts `facc:` and `air:` between `fine:`
 * and `hold:` only while not 0, and are repaired by `sanitizeCombat`: a
 * non-finite value becomes 0 and a finite value is clamped to `0..bound`.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  createPlayerCombatState,
  isPristineCombat,
  sanitizeCombat,
  serializeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import {
  MAX_AIR_RESISTANCE_FACTOR,
  MAX_FUEL_ACCUMULATOR,
} from "../../../src/sim/world/limits.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

/** The text of a fresh combat state before plan 27-04 (pristine-omit, D-08). */
const PRISTINE_TEXT =
  "combat=view:fore|shield:128.000000,128.000000|energy:256.000000|cabin:60.000000|temp:0.000000,0.000000,0.000000,0.000000|shot:12000,12000,12000,12000|ident:false:0";

type V6Key = "fuelAccumulator" | "airResistanceFactor";

const FIELDS: readonly (readonly [V6Key, number])[] = [
  ["fuelAccumulator", MAX_FUEL_ACCUMULATOR],
  ["airResistanceFactor", MAX_AIR_RESISTANCE_FACTOR],
];

describe("createPlayerCombatState", () => {
  it("should start both player v6 fields at 0 and stay pristine", () => {
    // Arrange
    const state = createPlayerCombatState();

    // Act
    const pristine = isPristineCombat(state);

    // Assert
    expect(state.fuelAccumulator).toBe(0);
    expect(state.airResistanceFactor).toBe(0);
    expect(pristine).toBe(true);
  });

  it("should serialise a fresh state to the text it had before the fields existed", () => {
    expect(serializeCombat(createPlayerCombatState())).toBe(PRISTINE_TEXT);
  });
});

describe("isPristineCombat", () => {
  it.each(FIELDS)(
    "should report a state with the smallest positive %s as not pristine",
    (key) => {
      // Arrange
      const state = createPlayerCombatState();

      // Act
      state[key] = Number.MIN_VALUE;

      // Assert
      expect(isPristineCombat(state)).toBe(false);
    },
  );
});

describe("serializeCombat", () => {
  it("should print facc: for a non-zero fuel accumulator", () => {
    // Arrange
    const state = createPlayerCombatState();
    state.fuelAccumulator = 0.25;

    // Act
    const text = serializeCombat(state);

    // Assert
    expect(text).toBe(`${PRISTINE_TEXT}|facc:0.250000`);
  });

  it("should print air: for a non-zero air resistance factor", () => {
    // Arrange
    const state = createPlayerCombatState();
    state.airResistanceFactor = 0.5;

    // Act
    const text = serializeCombat(state);

    // Assert
    expect(text).toBe(`${PRISTINE_TEXT}|air:0.500000`);
  });

  it("should print facc: then air: after fine: and before hold:, hold staying last", () => {
    // Arrange
    const state = createPlayerCombatState();
    state.markedForFines = true;
    state.fuelAccumulator = 0.25;
    state.airResistanceFactor = 0.5;
    state.hold.push({ commodity: "food", amount: 2 });

    // Act
    const text = serializeCombat(state);

    // Assert
    expect(text).toBe(
      `${PRISTINE_TEXT}|fine:true|facc:0.250000|air:0.500000|hold:food,2`,
    );
  });

  it("should print a part iff its field is not 0, and nothing else changes", async () => {
    const unit = fc.double({ min: 0, max: 1, noNaN: true });
    await fc.assert(
      fc.property(unit, unit, (accumulator, factor) => {
        // Arrange
        const state = createPlayerCombatState();
        state.fuelAccumulator = accumulator * MAX_FUEL_ACCUMULATOR;
        state.airResistanceFactor = factor * MAX_AIR_RESISTANCE_FACTOR;

        // Act
        const text = serializeCombat(state);

        // Assert
        expect(text.includes("|facc:")).toBe(state.fuelAccumulator !== 0);
        expect(text.includes("|air:")).toBe(state.airResistanceFactor !== 0);
        const stripped = text
          .split("|")
          .filter(
            (part) => !part.startsWith("facc:") && !part.startsWith("air:"),
          )
          .join("|");
        expect(stripped).toBe(PRISTINE_TEXT);
      }),
    );
  });
});

describe("sanitizeCombat", () => {
  it.each(FIELDS)("should repair a NaN %s to 0, one repair", (key) => {
    // Arrange
    const state = createPlayerCombatState();
    state[key] = Number.NaN;

    // Act
    const count = sanitizeCombat(state);

    // Assert
    expect(state[key]).toBe(0);
    expect(count).toBe(1);
  });

  it.each(FIELDS)("should repair an infinite %s to 0, one repair", (key) => {
    // Arrange
    const state = createPlayerCombatState();
    state[key] = Number.POSITIVE_INFINITY;

    // Act
    const count = sanitizeCombat(state);

    // Assert
    expect(state[key]).toBe(0);
    expect(count).toBe(1);
  });

  it.each(FIELDS)("should clamp a negative %s to 0, one repair", (key) => {
    // Arrange
    const state = createPlayerCombatState();
    state[key] = -0.5;

    // Act
    const count = sanitizeCombat(state);

    // Assert
    expect(state[key]).toBe(0);
    expect(count).toBe(1);
  });

  it.each(FIELDS)(
    "should clamp a %s above its bound to the bound, one repair",
    (key, bound) => {
      // Arrange
      const state = createPlayerCombatState();
      state[key] = bound + 0.5;

      // Act
      const count = sanitizeCombat(state);

      // Assert
      expect(state[key]).toBe(bound);
      expect(count).toBe(1);
    },
  );

  it.each(FIELDS)("should leave an in-bound %s alone", (key, bound) => {
    // Arrange
    const state = createPlayerCombatState();
    state[key] = bound / 4;

    // Act
    const count = sanitizeCombat(state);

    // Assert
    expect(state[key]).toBe(bound / 4);
    expect(count).toBe(0);
  });

  it("should be idempotent: sanitising twice equals sanitising once", async () => {
    const anyNumber = fc.oneof(
      fc.double(),
      fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, -0),
    );
    await fc.assert(
      fc.property(anyNumber, anyNumber, (accumulator, factor) => {
        // Arrange
        const state = createPlayerCombatState();
        state.fuelAccumulator = accumulator;
        state.airResistanceFactor = factor;

        // Act
        sanitizeCombat(state);
        const once = structuredClone(state);
        const second = sanitizeCombat(state);

        // Assert
        expect(second).toBe(0);
        expect(state).toEqual(once);
      }),
    );
  });
});

describe("hashWorld with the player v6 fields", () => {
  const { layout } = laveFixture();

  function hashWith(edit: (combat: PlayerCombatState) => void): string {
    const combat = createPlayerCombatState();
    edit(combat);
    return hashWorld(initFlightState(layout), createWorld(0x2704), combat);
  }

  it("should hash a state with both fields at 0 as if no combat state were given", () => {
    // Arrange
    const withoutCombat = hashWorld(
      initFlightState(layout),
      createWorld(0x2704),
    );

    // Act
    const atRest = hashWith(() => undefined);

    // Assert
    expect(atRest).toBe(withoutCombat);
  });

  it("should hash a state that differs only in its air resistance factor differently", () => {
    // Arrange
    const atRest = hashWith(() => undefined);

    // Act
    const inAir = hashWith((combat) => {
      combat.airResistanceFactor = 0.5;
    });

    // Assert
    expect(inAir).not.toBe(atRest);
  });

  it("should hash a state that differs only in its fuel accumulator differently", () => {
    // Arrange
    const atRest = hashWith(() => undefined);

    // Act
    const skimmed = hashWith((combat) => {
      combat.fuelAccumulator = 0.25;
    });

    // Assert
    expect(skimmed).not.toBe(atRest);
  });
});
