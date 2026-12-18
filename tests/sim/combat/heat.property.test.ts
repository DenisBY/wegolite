// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's heat rules hold for any input (DEATH-07, DEATH-08, Phase 30,
 * T-30-28): they never throw, the state they leave can be repaired and printed,
 * and for plausible input the cabin step is Oolite's C code bit for bit. The sun
 * skim (DEATH-05, T-30-08) always ends, gives whole tenths that fit into the
 * tank, and over a whole flight the fuel of the metres flown.
 *
 * The reference is written here from the Oolite lines (`PlayerEntity.m:2471-2477`
 * and `2661-2672`) and shares nothing with the code under test: every C float is
 * a value that went through a Float32Array of one element.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  airFriction,
  isSkimming,
  npcFuelChargeRate,
  npcHitHeat,
  outsideTemperature,
  playerInsulation,
  stepNpcSkim,
  stepNpcTemperature,
  stepPlayerCabin,
  stepPlayerHeat,
  stepPlayerSkim,
} from "../../../src/sim/combat/heat.js";
import type {
  CabinStep,
  NpcTemperatureStep,
  SkimFacts,
} from "../../../src/sim/combat/heat.js";
import { routeHeatDamage } from "../../../src/sim/combat/shields.js";
import {
  createPlayerCombatState,
  sanitizeCombat,
  serializeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { heatInsulationFor } from "../../../src/sim/player/outfitting.js";
import { add, vec } from "../../../src/sim/math.js";
import { airResistanceAt } from "../../../src/sim/world/atmosphere.js";
import type { Body, SystemLayout } from "../../../src/sim/world/layout.js";
import {
  MAX_FUEL_ACCUMULATOR,
  MAX_HEAT_INSULATION,
  MAX_SHIP_FUEL,
  MAX_SHIP_TEMPERATURE,
  MIN_HEAT_INSULATION,
} from "../../../src/sim/world/limits.js";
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
/** A speed in tenths of m/s, spread evenly; `fc.double` favours tiny values. */
const evenSpeedArb = fc.nat({ max: 3_500 }).map((tenths) => tenths / 10);

const plausibleArb = fc.record({
  // A double, as the heat of a laser hit leaves it; the step rounds it first.
  cabin: fc.double({ min: 0, max: 1000, noNaN: true }),
  outside: outsideArb,
  airFactor: airFactorArb,
  speed: speedArb,
  insulation: fc.constantFrom(BARE, SHIELDED),
  dt: fc.constantFrom(DT, 1 / 60, 1 / 30),
});

/** A skim near the sun about half the time, so that the loop really runs. */
const hostileSkimArb = fc.record({
  accumulator: fc.oneof(hostileArb, fc.float({ min: 0, max: 1, noNaN: true })),
  position: fc.oneof(
    { weight: 3, arbitrary: fc.constant(sunwards(1.12)) },
    { weight: 1, arbitrary: hostilePlaceArb },
  ),
  sun: fc.oneof(
    { weight: 3, arbitrary: fc.constant(layout.sun) },
    { weight: 1, arbitrary: hostileBodyArb },
  ),
  // Mostly steps of some seconds, so that some fill a part of the tank.
  speed: fc.oneof(evenSpeedArb, hostileArb),
  dt: fc.oneof(fc.constantFrom(DT, 1, 2, 5, 20), hostileArb),
  fact: fc.oneof(
    {
      weight: 4,
      arbitrary: fc.record({
        working: fc.constant(true),
        fuel: fc.nat({ max: 70 }),
        capacity: fc.constant(70),
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        working: fc.boolean(),
        fuel: hostileArb,
        capacity: hostileArb,
      }),
    },
    { weight: 1, arbitrary: fc.constant(undefined) },
  ),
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

describe("stepPlayerSkim, for any input", () => {
  it("should give whole tenths that fit into the tank and leave an accumulator from 0 to 1", () => {
    const outcomes = { none: 0, some: 0, full: 0 };
    fc.assert(
      fc.property(hostileSkimArb, ({ accumulator, dt, fact, ...place }) => {
        const { position, sun, speed } = place;
        const combat = {
          ...createPlayerCombatState(),
          fuelAccumulator: accumulator,
        };
        const player = { ...initFlightState(layout), position, speed };

        const units = stepPlayerSkim(combat, player, sun, fact, dt);

        const room = roomIn(fact);
        expect(units).toSatisfy(Number.isInteger);
        expect(units).toBeGreaterThanOrEqual(0);
        expect(units).toBeLessThanOrEqual(room);
        expect(combat.fuelAccumulator).toBeGreaterThanOrEqual(0);
        expect(combat.fuelAccumulator).toBeLessThanOrEqual(
          MAX_FUEL_ACCUMULATOR,
        );
        if (room === 0) {
          expect(isSkimming(position, speed, sun, fact)).toBe(false);
        }
        if (units === 0) outcomes.none += 1;
        else if (units < room) outcomes.some += 1;
        else outcomes.full += 1;
      }),
      { seed: 20263041, numRuns: 5_000 },
    );
    // Not vacuous: some steps gave nothing, some a part, some filled the tank.
    expect(Math.min(...Object.values(outcomes))).toBeGreaterThan(100);
  });

  it("should give no unit for an accumulator of exactly 1 and no new fuel", () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 70 }),
        fc.constantFrom({ speed: 0, radii: 1.1 }, { speed: 350, radii: 1.2 }),
        (fuel, { speed, radii }) => {
          const combat = { ...createPlayerCombatState(), fuelAccumulator: 1 };
          const player = {
            ...initFlightState(layout),
            position: sunwards(radii),
            speed,
          };
          const fact = { working: true, fuel, capacity: 70 };

          expect(stepPlayerSkim(combat, player, layout.sun, fact, DT)).toBe(0);
          expect(combat.fuelAccumulator).toBe(1);
        },
      ),
      { seed: 20263042, numRuns: 200 },
    );
  });
});

describe("stepPlayerSkim over a whole flight", () => {
  it("should gain the rounded sum of the metres flown times 0.01, within one unit", () => {
    let gainedAtMost = 0;
    fc.assert(
      fc.property(
        fc.array(
          fc.record({ speed: evenSpeedArb, steps: fc.nat({ max: 600 }) }),
          {
            minLength: 1,
          },
        ),
        fc.constantFrom(DT, 1 / 60, 1 / 30),
        (legs, dt) => {
          const combat = createPlayerCombatState();
          const player = {
            ...initFlightState(layout),
            position: sunwards(1.12),
          };
          // A tank that no such flight can fill.
          let fact: SkimFacts = { working: true, fuel: 0, capacity: 10_000 };
          let expected = 0;
          for (const { speed, steps } of legs) {
            player.speed = speed;
            for (let step = 0; step < steps; step += 1) {
              const units = stepPlayerSkim(
                combat,
                player,
                layout.sun,
                fact,
                dt,
              );
              fact = { ...fact, fuel: fact.fuel + units };
              expected += dt * speed * 0.01;
            }
          }

          expect(
            Math.abs(fact.fuel - Math.round(expected)),
          ).toBeLessThanOrEqual(1);
          // Nothing is lost on the way: the rest waits in the accumulator.
          expect(fact.fuel + combat.fuelAccumulator).toBeCloseTo(expected, 2);
          gainedAtMost = Math.max(gainedAtMost, fact.fuel);
        },
      ),
      { seed: 20263043, numRuns: 200 },
    );
    expect(gainedAtMost).toBeGreaterThan(20);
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

describe("the NPC heat kernels, for any input (AI-16, T-30-28)", () => {
  it("should keep a ship's temperature within its bounds", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: MAX_SHIP_TEMPERATURE, noNaN: true }),
        hostileStepArb,
        (temperature, step) => {
          const after = stepNpcTemperature(temperature, step);

          expect(after).toBeGreaterThanOrEqual(0);
          expect(after).toBeLessThanOrEqual(MAX_SHIP_TEMPERATURE);
        },
      ),
      { seed: 20263071, numRuns: 5_000 },
    );
  });

  it("should never warm a ship past 256 by a hit, nor cool it", () => {
    fc.assert(
      fc.property(
        // A float32, as every temperature step stores it.
        fc.float({ min: 0, max: MAX_SHIP_TEMPERATURE, noNaN: true }),
        fc.record({
          amount: hostileArb,
          mass: hostileArb,
          insulation: hostileArb,
        }),
        (temperature, hit) => {
          const after = npcHitHeat(temperature, hit);

          expect(after).toBeGreaterThanOrEqual(temperature);
          expect(after).toBeLessThanOrEqual(Math.max(temperature, 256));
        },
      ),
      { seed: 20263072, numRuns: 5_000 },
    );
  });

  it("should give whole tenths within the tank and leave an accumulator from 0 to 1", () => {
    fc.assert(
      fc.property(
        fc.nat({ max: MAX_SHIP_FUEL }),
        fc.oneof(hostileArb, fc.float({ min: 0, max: 1, noNaN: true })),
        fc.record({
          speed: fc.oneof(evenSpeedArb, hostileArb),
          chargeRate: fc.oneof(
            fc.constant(npcFuelChargeRate(16_045.493_164_062_5)),
            hostileArb,
          ),
          dt: fc.oneof(fc.constantFrom(DT, 1, 20), hostileArb),
        }),
        (fuel, accumulator, step) => {
          const after = stepNpcSkim(fuel, accumulator, step);

          expect(Number.isSafeInteger(after.tenths)).toBe(true);
          expect(after.fuel).toBe(fuel + after.tenths);
          expect(after.fuel).toBeLessThanOrEqual(Math.max(fuel, 70));
          expect(after.accumulator).toBeGreaterThanOrEqual(0);
          expect(after.accumulator).toBeLessThanOrEqual(MAX_FUEL_ACCUMULATOR);
        },
      ),
      { seed: 20263073, numRuns: 5_000 },
    );
  });

  it("should give a charge rate from 0.33 to 3 for any mass", () => {
    fc.assert(
      fc.property(hostileArb, (mass) => {
        const rate = npcFuelChargeRate(mass);

        expect(rate).toBeGreaterThanOrEqual(Math.fround(0.33));
        expect(rate).toBeLessThanOrEqual(3);
      }),
      { seed: 20263074, numRuns: 2_000 },
    );
  });
});

describe("stepNpcTemperature against Oolite's C code", () => {
  it("should equal the reference for plausible input, in both branches", () => {
    const branches = { heats: 0, cools: 0 };
    fc.assert(
      fc.property(
        fc.float({ min: 0, max: 1000, noNaN: true }),
        fc.record({
          outside: outsideArb,
          insulation: fc.oneof(
            fc.constantFrom(1, 2, 6, Math.fround(Math.fround(1000 / 300) + 1)),
            fc.float({
              min: MIN_HEAT_INSULATION,
              max: Math.fround(MAX_HEAT_INSULATION),
              noNaN: true,
            }),
          ),
          dt: fc.constantFrom(DT, 1 / 60, 1 / 30),
        }),
        (temperature, step) => {
          const after = stepNpcTemperature(temperature, step);

          expect(after).toBe(referenceNpc(temperature, step));
          if (after > temperature) branches.heats += 1;
          if (after < temperature) branches.cools += 1;
        },
      ),
      { seed: 20263075, numRuns: 20_000 },
    );
    // Not vacuous: the runs heated and cooled.
    expect(Math.min(...Object.values(branches))).toBeGreaterThan(500);
  });

  it("should never end hotter with insulation 2 in a step in which insulation 1 heats the ship", () => {
    fc.assert(
      fc.property(
        cabinArb,
        fc.double({ min: 1e-3, max: 1, noNaN: true }),
        (temperature, share) => {
          // Above the threshold 100 of insulation 1, and above the ship.
          const floor = Math.max(100, temperature);
          const outside = floor + share * (1250 - floor);
          const step = { outside, dt: DT };

          const bare = stepNpcTemperature(temperature, {
            ...step,
            insulation: 1,
          });
          const shielded = stepNpcTemperature(temperature, {
            ...step,
            insulation: 2,
          });

          expect(bare).toBeGreaterThanOrEqual(temperature);
          expect(shielded).toBeLessThanOrEqual(bare);
        },
      ),
      { seed: 20263076, numRuns: 2_000 },
    );
  });
});

// Helpers

/** The point `radii` sun radii from the centre of Lave's sun. */
function sunwards(radii: number): Body["position"] {
  const { position, radius } = layout.sun;
  return add(position, vec(radii * radius, 0, 0));
}

/** The tenths that still fit into a tank that holds whole tenths, else 0. */
function roomIn(fact: SkimFacts | undefined): number {
  if (fact === undefined || !fact.working) return 0;
  const { fuel, capacity } = fact;
  const whole = Number.isSafeInteger(fuel) && Number.isSafeInteger(capacity);
  return whole && fuel >= 0 ? Math.max(0, capacity - fuel) : 0;
}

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

/**
 * The NPC step of the C code (`ShipEntity.m:2256-2265`): `ship_temperature` and
 * `heat_insulation` are floats, `external_temp` and `delta_t` doubles, and the
 * two factors float literals; each sum is stored back into the float.
 */
function referenceNpc(
  temperature: number,
  { outside, insulation, dt }: NpcTemperatureStep,
): number {
  const shipTemperature = float(temperature);
  const heatInsulation = float(insulation);
  const heatThreshold = float(heatInsulation * float(100));
  if (outside > heatThreshold && outside > shipTemperature) {
    return float(
      shipTemperature +
        ((outside - shipTemperature) * dt * float(0.00175)) / heatInsulation,
    );
  }
  if (shipTemperature > 60) {
    const cooled = float(
      shipTemperature +
        ((outside - heatThreshold - shipTemperature) * dt * float(0.1)) /
          heatInsulation,
    );
    return cooled < 60 ? 60 : cooled;
  }
  return shipTemperature;
}
