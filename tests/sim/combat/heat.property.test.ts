// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's heat rules hold for any input (DEATH-07, DEATH-08, Phase 30,
 * T-30-28): they never throw, the state they leave can be repaired and printed,
 * and for plausible input the cabin step is Oolite's C code bit for bit.
 *
 * The reference is written here from the Oolite lines (`PlayerEntity.m:2471-2477`
 * and `2661-2672`) and shares nothing with the code under test: every C float is
 * a value that went through a Float32Array of one element.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  airFriction,
  outsideTemperature,
  playerInsulation,
  stepPlayerCabin,
  stepPlayerHeat,
} from "../../../src/sim/combat/heat.js";
import type { CabinStep } from "../../../src/sim/combat/heat.js";
import { routeHeatDamage } from "../../../src/sim/combat/shields.js";
import {
  createPlayerCombatState,
  sanitizeCombat,
  serializeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { heatInsulationFor } from "../../../src/sim/player/outfitting.js";
import { airResistanceAt } from "../../../src/sim/world/atmosphere.js";
import type { Body, SystemLayout } from "../../../src/sim/world/layout.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** One simulation step. */
const DT = 1 / 120;

/** The two insulations a player can have, from the helper the session uses. */
const BARE = heatInsulationFor([], []);
const SHIELDED = heatInsulationFor(["EQ_HEAT_SHIELD"], []);

/** A number as a broken caller could leave it, often a plausible one. */
const hostileArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 3, arbitrary: fc.double({ min: -1e5, max: 1e5, noNaN: true }) },
  { weight: 1, arbitrary: fc.double() },
  { weight: 1, arbitrary: fc.constantFrom(0, 1, DT) },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ),
  },
);

const hostilePlaceArb = fc.record({
  x: hostileArb,
  y: hostileArb,
  z: hostileArb,
});

const hostileBodyArb: fc.Arbitrary<Body> = fc.record({
  position: hostilePlaceArb,
  radius: hostileArb,
});

const hostileStepArb: fc.Arbitrary<CabinStep> = fc.record({
  outside: hostileArb,
  friction: hostileArb,
  speed: hostileArb,
  insulation: hostileArb,
  dt: hostileArb,
});

/** A cabin temperature as a heat step leaves it: a float32. */
const cabinArb = fc.float({ min: 0, max: 1000, noNaN: true });
const outsideArb = fc.double({ min: 0, max: 1250, noNaN: true });
const airFactorArb = fc.float({ min: 0, max: 1, noNaN: true });
const speedArb = fc.double({ min: 0, max: 350, noNaN: true });

const plausibleArb = fc.record({
  // A double, as the heat of a laser hit leaves it; the step rounds it first.
  cabin: fc.double({ min: 0, max: 1000, noNaN: true }),
  outside: outsideArb,
  airFactor: airFactorArb,
  speed: speedArb,
  insulation: fc.constantFrom(BARE, SHIELDED),
  dt: fc.constantFrom(DT, 1 / 60, 1 / 30),
});

describe("the heat functions, for any input", () => {
  it("should answer a finite temperature for any finite cabin, and never throw", () => {
    fc.assert(
      fc.property(
        fc.double({ noNaN: true, noDefaultInfinity: true }),
        hostileStepArb,
        (cabin, step) => {
          expect(stepPlayerCabin(cabin, step)).toSatisfy(Number.isFinite);
        },
      ),
      { seed: 20263001, numRuns: 5_000 },
    );
  });

  it("should give a finite outside temperature and an air factor from 0 to 1", () => {
    fc.assert(
      fc.property(hostilePlaceArb, hostileBodyArb, (position, body) => {
        const factor = airResistanceAt(position, body);

        expect(outsideTemperature(position, body)).toSatisfy(Number.isFinite);
        expect(factor).toBeGreaterThanOrEqual(0);
        expect(factor).toBeLessThanOrEqual(1);
        expect(airFriction(factor)).toBeGreaterThanOrEqual(0);
        expect(airFriction(factor)).toBeLessThanOrEqual(0.5);
      }),
      { seed: 20263002, numRuns: 2_000 },
    );
  });

  it("should read any number as an insulation of at least 1, and a good one unchanged", () => {
    fc.assert(
      fc.property(fc.oneof(hostileArb, fc.constant(undefined)), (value) => {
        const insulation = playerInsulation(value);

        expect(insulation).toSatisfy(Number.isFinite);
        expect(insulation).toBeGreaterThanOrEqual(1);
        if (value !== undefined && Number.isFinite(value) && value >= 1) {
          expect(insulation).toBe(value);
        }
      }),
      { seed: 20263031, numRuns: 2_000 },
    );
  });

  it("should leave a state that the sanitizer holds within its bounds", () => {
    fc.assert(
      fc.property(
        fc.record({
          cabinTemp: hostileArb,
          airResistanceFactor: hostileArb,
          position: hostilePlaceArb,
          speed: hostileArb,
          planet: fc.option(hostileBodyArb, { nil: undefined }),
          sun: hostileBodyArb,
          dt: hostileArb,
          amount: hostileArb,
          insulation: hostileArb,
        }),
        ({ cabinTemp, airResistanceFactor, position, speed, ...input }) => {
          const { planet, sun, dt, amount, insulation } = input;
          const combat = {
            ...createPlayerCombatState(),
            cabinTemp,
            airResistanceFactor,
          };
          const player = { ...initFlightState(layout), position, speed };
          const system = { ...layout, planet, sun } as SystemLayout;

          stepPlayerHeat(
            combat,
            player,
            system,
            dt,
            playerInsulation(insulation),
          );
          routeHeatDamage(combat, amount);

          // The factor a step leaves needs no repair: it heats the next step.
          expect(combat.airResistanceFactor).toBeGreaterThanOrEqual(0);
          expect(combat.airResistanceFactor).toBeLessThanOrEqual(1);
          sanitizeCombat(combat);
          expect(combat.cabinTemp).toBeGreaterThanOrEqual(0);
          expect(combat.cabinTemp).toBeLessThanOrEqual(1e6);
          expect(() => serializeCombat(combat)).not.toThrow();
        },
      ),
      { seed: 20263003, numRuns: 2_000 },
    );
  });
});

describe("stepPlayerCabin against Oolite's C code", () => {
  it("should equal the float32 reference bit for bit", () => {
    const branches = { heats: 0, cools: 0, windy: 0 };
    fc.assert(
      fc.property(plausibleArb, ({ cabin, airFactor, ...rest }) => {
        const friction = airFriction(airFactor);
        const step: CabinStep = { ...rest, friction };

        const after = stepPlayerCabin(cabin, step);

        expect(friction).toBe(referenceFriction(airFactor));
        expect(after).toBe(referenceCabin(cabin, step));
        if (after > cabin) branches.heats += 1;
        if (after < cabin) branches.cools += 1;
        if (friction > 0) branches.windy += 1;
      }),
      { seed: 20263004, numRuns: 20_000 },
    );
    // Not vacuous: the runs heated, cooled and flew in the air.
    expect(Math.min(...Object.values(branches))).toBeGreaterThan(1_000);
  });

  it("should round each product of the friction, not only the last", () => {
    const cabin = 112.60594177246094;
    const step: CabinStep = {
      outside: 647.5355604884846,
      friction: 0.2966289222240448,
      speed: 178.015045166015625,
      insulation: 1,
      dt: DT,
    };
    // Oolite's statements compiled with gcc (`heat.test.ts`).
    const expected = 113.05377960205078;

    expect(referenceCabin(cabin, step)).toBe(expected);
    expect(stepPlayerCabin(cabin, step)).toBe(expected);
    // The wind with its last product rounded alone gives another cabin.
    const wind = float(step.speed * step.friction * float(DT));
    expect(referenceOutside(float(cabin + wind), step)).not.toBe(expected);
  });
});

describe("a better insulation", () => {
  it("should never let the friction alone add more", () => {
    fc.assert(
      fc.property(
        // Below 60 by more than a step can add, so nothing cools.
        fc.float({ min: 0, max: 58, noNaN: true }),
        airFactorArb,
        speedArb,
        (cabin, airFactor, speed) => {
          const friction = airFriction(airFactor);
          const step = { outside: 0, friction, speed, dt: DT };

          const bare = stepPlayerCabin(cabin, { ...step, insulation: BARE });
          const shielded = stepPlayerCabin(cabin, {
            ...step,
            insulation: SHIELDED,
          });

          expect(shielded).toBeGreaterThanOrEqual(cabin);
          expect(bare).toBeGreaterThanOrEqual(shielded);
        },
      ),
      { seed: 20263005, numRuns: 2_000 },
    );
  });

  it("should never let the sun alone add more while it heats both", () => {
    fc.assert(
      fc.property(
        cabinArb,
        fc.double({ min: 1e-3, max: 1, noNaN: true }),
        (cabin, share) => {
          // Above the threshold 200 of insulation 2, and above the cabin.
          const floor = Math.max(200, cabin);
          const outside = floor + share * (1250 - floor);
          const step = { outside, friction: 0, speed: 0, dt: DT };

          const bare = stepPlayerCabin(cabin, { ...step, insulation: BARE });
          const shielded = stepPlayerCabin(cabin, {
            ...step,
            insulation: SHIELDED,
          });

          expect(shielded).toBeGreaterThanOrEqual(cabin);
          expect(bare).toBeGreaterThanOrEqual(shielded);
        },
      ),
      { seed: 20263006, numRuns: 2_000 },
    );
  });

  it("should end hotter where the friction lifts only the bare cabin over the outside", () => {
    // By hand: the wind adds 0.1167 without the shield, which passes 220.09, so
    // the cabin then cools by 0.0833. With the shield it adds 0.0583 and stays
    // below 220.09, where the sun heats it by next to nothing.
    const step = { outside: 220.09, friction: 0.04, speed: 350, dt: DT };

    const bare = stepPlayerCabin(220, { ...step, insulation: BARE });
    const shielded = stepPlayerCabin(220, { ...step, insulation: SHIELDED });

    expect(bare).toBeCloseTo(220.0333, 4);
    expect(shielded).toBeCloseTo(220.0583, 4);
  });
});

describe("routeHeatDamage", () => {
  const reservesArb = fc.record({
    fwdShield: fc.double({ min: 0, max: 128, noNaN: true }),
    aftShield: fc.double({ min: 0, max: 128, noNaN: true }),
    energy: fc.double({ min: 0, max: 256, noNaN: true }),
  });

  it("should take the amount from the shields and the energy together, down to 0", () => {
    const outcomes = { paid: 0, emptied: 0 };
    fc.assert(
      fc.property(
        reservesArb,
        fc.double({ min: 0, max: 1000, noNaN: true }),
        (reserves, amount) => {
          const combat = { ...createPlayerCombatState(), ...reserves };

          routeHeatDamage(combat, amount);

          const lost = total(reserves) - total(combat);
          if (combat.energy > 0) {
            expect(lost).toBeCloseTo(float(amount), 9);
            outcomes.paid += 1;
          } else {
            expect(lost).toBeLessThanOrEqual(float(amount) + 1e-9);
            outcomes.emptied += 1;
          }
          const { fwdShield, aftShield, energy } = combat;
          expect(Math.min(fwdShield, aftShield, energy)).toBeGreaterThanOrEqual(
            0,
          );
        },
      ),
      { seed: 20263007, numRuns: 2_000 },
    );
    expect(Math.min(outcomes.paid, outcomes.emptied)).toBeGreaterThan(100);
  });

  it("should take the same from both shields and nothing else while both can pay", () => {
    fc.assert(
      fc.property(
        reservesArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (reserves, share) => {
          const weaker = Math.min(reserves.fwdShield, reserves.aftShield);
          // Just under twice the weaker shield, so the float32 half fits it.
          const amount = 2 * weaker * share * (1 - 1e-6);
          const combat = { ...createPlayerCombatState(), ...reserves };

          routeHeatDamage(combat, amount);

          const fwdLoss = reserves.fwdShield - combat.fwdShield;
          const aftLoss = reserves.aftShield - combat.aftShield;
          expect(fwdLoss).toBeCloseTo(aftLoss, 9);
          expect(fwdLoss).toBeCloseTo(float(amount / 2), 9);
          expect(combat.energy).toBe(reserves.energy);
        },
      ),
      { seed: 20263008, numRuns: 2_000 },
    );
  });
});

// Helpers

const cell = new Float32Array(1);

/** `value` as a C float. */
function float(value: number): number {
  cell[0] = value;
  return cell[0];
}

/** `air_friction = 0.5f * airResistanceFactor`, 0 below `0.005f` (`:2471-2477`). */
function referenceFriction(airResistanceFactor: number): number {
  const friction = float(float(0.5) * float(airResistanceFactor));
  return friction < float(0.005) ? 0 : friction;
}

/** The whole cabin step of the C code (`:2661-2672`), the wind first. */
function referenceCabin(temperature: number, step: CabinStep): number {
  const deltaInsulation = float(step.dt / float(step.insulation));
  const windSpeed = float(float(step.speed) * float(step.friction));
  const wind = float(windSpeed * deltaInsulation);
  return referenceOutside(float(float(temperature) + wind), step);
}

/** The sun's heat or the cooling (`:2667-2672`), after the wind. */
function referenceOutside(shipTemperature: number, step: CabinStep): number {
  const { outside, insulation, dt } = step;
  const deltaInsulation = float(dt / float(insulation));
  const heatThreshold = float(float(insulation) * 100);
  if (outside > heatThreshold && outside > shipTemperature) {
    const heat = (outside - shipTemperature) * float(0.00175) * deltaInsulation;
    return float(shipTemperature + float(heat));
  }
  if (shipTemperature > 60) {
    const cold =
      (outside - heatThreshold - shipTemperature) *
      float(0.1) *
      deltaInsulation;
    return float(shipTemperature + float(cold));
  }
  return shipTemperature;
}

function total({
  fwdShield,
  aftShield,
  energy,
}: Pick<PlayerCombatState, "fwdShield" | "aftShield" | "energy">): number {
  return fwdShield + aftShield + energy;
}
