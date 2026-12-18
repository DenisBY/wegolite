// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The outside temperature, the air's friction, the player's cabin step and the
 * sun skim (DEATH-05, DEATH-07, DEATH-08, Phase 30, D-09).
 *
 * Expected values come from outside the code under test: the temperatures held
 * at 1.10 sun radii were measured in unmodified Oolite 1.93.1-255 at Lave
 * (30-RESEARCH.md, 1.5), the exact float32 results are those of Oolite's own C
 * statements (`PlayerEntity.m:2661-2672`) compiled with gcc, and the rest is
 * derived by hand from those lines. One tick is 1/120 s.
 */

import { describe, expect, it } from "vitest";

import {
  airFriction,
  isCabinHeating,
  energyDamageHeatFactor,
  isSkimming,
  npcFuelChargeRate,
  npcHitHeat,
  outsideTemperature,
  stepNpcSkim,
  stepNpcTemperature,
  stepPlayerCabin,
  stepPlayerHeat,
  stepPlayerSkim,
} from "../../../src/sim/combat/heat.js";
import type { CabinStep, SkimFacts } from "../../../src/sim/combat/heat.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { stepPlayerCombat } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { add, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { airResistanceAt } from "../../../src/sim/world/atmosphere.js";
import {
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  SUN_ID,
} from "../../../src/sim/world/ids.js";
import type { Body, SystemLayout } from "../../../src/sim/world/layout.js";
import { laveFixture } from "../../helpers/lave.js";

const DT = 1 / 120;

/** Lave's sun, put off the origin so that its position counts. */
const SUN: Body = { position: vec(1e6, -2e6, 3e6), radius: 84_449 };

/** The outside temperature 1.10 sun radii from the centre: 1250 / 1.21. */
const AT_1_10_R = 1250 / 1.21;

/** Lave with the sun of this file, and a point far from both bodies. */
const LAYOUT: SystemLayout = { ...laveFixture().layout, sun: SUN };
const FAR = vec(1e8, 1e8, 1e8);

/** The point `radii` sun radii from the sun's centre. */
function sunwards(radii: number): Vec3 {
  return add(SUN.position, vec(0, 0, -radii * SUN.radius));
}

describe("outsideTemperature", () => {
  it.each([
    { radii: 1, expected: 1250 },
    { radii: 1.1, expected: AT_1_10_R },
    { radii: 2, expected: 312.5 },
    { radii: 10, expected: 12.5 },
  ])(
    "should be $expected at $radii sun radii from the centre",
    ({ radii, expected }) => {
      const position = {
        ...SUN.position,
        z: SUN.position.z - radii * SUN.radius,
      };

      expect(outsideTemperature(position, SUN)).toBeCloseTo(expected, 9);
    },
  );

  it.each([
    { name: "the sun's centre", position: SUN.position, sun: SUN },
    { name: "a NaN position", position: vec(Number.NaN, 0, 0), sun: SUN },
    { name: "an infinite distance", position: vec(Infinity, 0, 0), sun: SUN },
    {
      name: "a radius of 0",
      position: vec(0, 0, 0),
      sun: { ...SUN, radius: 0 },
    },
    {
      name: "a NaN radius",
      position: vec(0, 0, 0),
      sun: { ...SUN, radius: Number.NaN },
    },
  ])("should be 0 for $name", ({ position, sun }) => {
    expect(outsideTemperature(position, sun)).toBe(0);
  });
});

describe("airResistanceAt", () => {
  it.each([
    { altitude: 6_000, expected: 0 },
    { altitude: 5_000, expected: 0 },
    { altitude: 4_000, expected: 0.2 },
    { altitude: 1_000, expected: 0.8 },
    { altitude: 0, expected: 1 },
    { altitude: -100, expected: 1 },
  ])(
    "should be $expected at $altitude m over the planet",
    ({ altitude, expected }) => {
      expect(airResistanceAt(overPlanet(altitude), LAYOUT.planet)).toBeCloseTo(
        expected,
        9,
      );
    },
  );

  it.each<{ name: string; position?: Vec3; planet: Body | undefined }>([
    { name: "a missing planet", planet: undefined },
    { name: "a radius of 0", planet: { position: FAR, radius: 0 } },
    { name: "a negative radius", planet: { position: FAR, radius: -1 } },
    { name: "a NaN radius", planet: { position: FAR, radius: Number.NaN } },
    {
      name: "an infinite radius",
      planet: { position: FAR, radius: Infinity },
    },
    {
      name: "a planet at a position that is not finite",
      planet: { position: vec(Number.NaN, 0, 0), radius: 1000 },
    },
    {
      name: "a NaN position",
      position: vec(0, Number.NaN, 0),
      planet: LAYOUT.planet,
    },
    {
      name: "an infinite position",
      position: vec(0, -Infinity, 0),
      planet: LAYOUT.planet,
    },
  ])("should be 0 for $name", ({ position = FAR, planet }) => {
    expect(airResistanceAt(position, planet)).toBe(0);
  });
});

describe("airFriction", () => {
  it.each([
    { factor: 1, expected: 0.5 },
    { factor: 0.5, expected: 0.25 },
    { factor: 0, expected: 0 },
  ])(
    "should be $expected, half the air factor $factor",
    ({ factor, expected }) => {
      expect(airFriction(factor)).toBe(expected);
    },
  );

  it("should keep the factor of exactly 4,950 m and drop the next smaller float32", () => {
    const at4950 = Math.fround(1 - 4950 / 5000);
    // The float32 values from 2^-7 to 2^-6 lie 2^-30 apart.
    const below = at4950 - 2 ** -30;

    expect(at4950).toBe(Math.fround(0.01));
    expect(Math.fround(below)).toBe(below);
    expect(airFriction(at4950)).toBe(Math.fround(0.005));
    expect(airFriction(below)).toBe(0);
  });

  it("should be 0 for a NaN factor", () => {
    expect(airFriction(Number.NaN)).toBe(0);
  });
});

describe("stepPlayerCabin", () => {
  it.each([
    { insulation: 1, expected: 109.77 },
    { insulation: 2, expected: 85.21 },
  ])(
    "should read $expected after 30 s at 1.10 sun radii with insulation $insulation",
    ({ insulation, expected }) => {
      const cabin = hold(60, 30, { outside: AT_1_10_R, insulation });

      expect(cabin).toBeCloseTo(expected, 2);
    },
  );

  it("should reach 256 degrees about 129 s after 60 at 1.10 sun radii", () => {
    // From 60 to 256 at 0.00175 of the difference a second:
    // ln((1033.06 - 60) / (1033.06 - 256)) / 0.00175 = 128.5 s.
    const seconds = Math.log((AT_1_10_R - 60) / (AT_1_10_R - 256)) / 0.00175;

    expect(hold(60, seconds - 1, { outside: AT_1_10_R })).toBeLessThan(256);
    expect(hold(60, seconds + 1, { outside: AT_1_10_R })).toBeGreaterThan(256);
  });

  it("should heat past 256 without a clamp", () => {
    const cabin = stepPlayerCabin(256, atRest({ outside: AT_1_10_R }));

    expect(cabin).toBeGreaterThan(256);
  });

  it("should cool from 256 to just below 60 in 960 ticks (8.0 s) and stay there", () => {
    // c(n) = -100 + 356 * (1 - 0.1/120)^n; below 60 first at n = 960 (59.9078).
    let cabin = 256;
    let ticks = 0;
    while (cabin >= 60) {
      cabin = stepPlayerCabin(cabin, atRest());
      ticks += 1;
    }

    expect(ticks).toBe(960);
    expect(cabin).toBeCloseTo(59.90777, 3);
    expect(stepPlayerCabin(cabin, atRest())).toBe(cabin);
  });

  it("should leave 60 at 60", () => {
    expect(stepPlayerCabin(60, atRest())).toBe(60);
  });

  it("should pull a hot cabin toward -100, 0.1 of the gap per second", () => {
    // One tick from 160: 160 + (0 - 100 - 160) * 0.1 / 120 = 160 - 26/120.
    expect(stepPlayerCabin(160, atRest())).toBeCloseTo(160 - 26 / 120, 4);
  });

  it("should cool at the fast rate while the outside is hot but below the cabin", () => {
    // One tick from 200 at 180 outside: (180 - 100 - 200) * 0.1 / 120 = -0.1.
    expect(stepPlayerCabin(200, atRest({ outside: 180 }))).toBeCloseTo(
      199.9,
      4,
    );
  });

  it("should raise the threshold with the insulation", () => {
    // 150 outside is above the threshold 100 and below the threshold 200.
    const bare = stepPlayerCabin(60, atRest({ outside: 150 }));
    const shielded = stepPlayerCabin(
      60,
      atRest({ outside: 150, insulation: 2 }),
    );

    expect(bare).toBeGreaterThan(60);
    expect(shielded).toBe(60);
  });

  it("should heat by the air's friction times the speed", () => {
    // Friction 0.4 at 175 m/s adds 70 degrees a second against the cooling of
    // 0.1 x (100 + t): t(3.08 s) = 600 - 540 * exp(-0.1 * 3.0833) = 203.3.
    const cabin = hold(60, 3.08, { friction: 0.4, speed: 175 });

    expect(cabin).toBeCloseTo(600 - 540 * Math.exp(-0.1 * (370 / 120)), 0);
  });

  it.each([0, Number.NaN, Infinity])(
    "should let the sun heat a ship whose speed is %s",
    (speed) => {
      const cabin = stepPlayerCabin(
        60,
        atRest({ outside: AT_1_10_R, friction: 0.4, speed }),
      );

      expect(cabin).toBe(stepPlayerCabin(60, atRest({ outside: AT_1_10_R })));
      expect(cabin).toBeGreaterThan(60);
    },
  );

  // The first two give another value when the friction's products are rounded
  // only once.
  it.each([
    [
      112.60594177246094, 647.5355604884846, 0.2966289222240448,
      178.015045166015625, 1, 113.05377960205078,
    ],
    [
      244.28170776367188, 140.20546290101737, 0.47544917464256287,
      263.66729736328125, 1, 245.1554412841797,
    ],
    [
      206.0712432861328, 1128.3706360628692, 0, 207.40692138671875, 2,
      206.07797241210938,
    ],
    [
      124.41294860839844, 13.294500537819463, 0.2574092745780945,
      348.5818786621094, 1, 124.984130859375,
    ],
  ])(
    "should equal Oolite's C float arithmetic from %d degrees",
    (from, outside, friction, speed, insulation, expected) => {
      const cabin = stepPlayerCabin(from, {
        outside,
        friction,
        speed,
        insulation,
        dt: DT,
      });

      expect(cabin).toBe(expected);
    },
  );

  it.each<{ name: string; step: Partial<CabinStep> }>([
    { name: "an insulation of 0", step: { insulation: 0 } },
    { name: "a NaN insulation", step: { insulation: Number.NaN } },
    { name: "an infinite insulation", step: { insulation: Infinity } },
    { name: "a time step of 0", step: { dt: 0 } },
    { name: "a NaN time step", step: { dt: Number.NaN } },
    { name: "an infinite time step", step: { dt: Infinity } },
    { name: "a NaN outside temperature", step: { outside: Number.NaN } },
    { name: "an infinite outside temperature", step: { outside: Infinity } },
  ])("should change nothing with $name", ({ step }) => {
    expect(stepPlayerCabin(200, atRest({ outside: AT_1_10_R, ...step }))).toBe(
      200,
    );
  });
});

describe("stepPlayerHeat", () => {
  it("should queue a heat hit on the player of the step's length times the new temperature", () => {
    const { record, cabinTemp } = heatAt(FAR, { cabinTemp: 300 });

    expect(cabinTemp).toBeLessThan(300);
    expect(record).toEqual({
      kind: "heat",
      target: PLAYER_ID,
      source: NO_ENTITY,
      amount: DT * cabinTemp,
      sourcePosition: FAR,
    });
  });

  it("should heat with the air of the step before and leave its own for the next", () => {
    const { planet, sun } = LAYOUT;
    const player = initFlightState(LAYOUT);
    player.position = overPlanet(1_000);
    player.speed = 175;
    const combat = createPlayerCombatState();

    stepPlayerHeat(combat, player, LAYOUT, DT);

    expect(combat.cabinTemp).toBe(60);
    expect(combat.airResistanceFactor).toBeCloseTo(0.8, 6);
    expect(Math.fround(combat.airResistanceFactor)).toBe(
      combat.airResistanceFactor,
    );

    // Out of the air already: the step still feels the air it left.
    player.position = add(planet.position, vec(0, planet.radius + 6_000, 0));
    stepPlayerHeat(combat, player, LAYOUT, DT);

    // 175 m/s x 0.4 for one tick, then the cooling toward the outside - 100.
    const windy = 60 + (175 * 0.4) / 120;
    const outside = outsideTemperature(player.position, sun);
    expect(combat.cabinTemp).toBeCloseTo(
      windy + ((outside - 100 - windy) * 0.1) / 120,
      4,
    );
    expect(combat.airResistanceFactor).toBe(0);

    const { cabinTemp } = combat;
    stepPlayerHeat(combat, player, LAYOUT, DT);
    expect(combat.cabinTemp).toBeLessThan(cabinTemp);
  });

  it("should read 204 after 3.08 s at 1,000 m and 175 m/s", () => {
    const player = initFlightState(LAYOUT);
    player.position = overPlanet(1_000);
    player.speed = 175;
    const combat = createPlayerCombatState();

    for (let tick = 0; tick < 370; tick += 1) {
      stepPlayerHeat(combat, player, LAYOUT, DT);
    }

    expect(Math.abs(combat.cabinTemp - 204)).toBeLessThan(1.5);
  });

  it("should heat nothing at 4,960 m, however fast the ship flies", () => {
    const player = initFlightState(LAYOUT);
    player.position = overPlanet(4_960);
    player.speed = 1e6;
    const combat = createPlayerCombatState();

    for (let tick = 0; tick < 10; tick += 1) {
      stepPlayerHeat(combat, player, LAYOUT, DT);
    }

    expect(combat.airResistanceFactor).toBeGreaterThan(0);
    expect(combat.cabinTemp).toBe(60);
  });

  it("should queue none at exactly 256 degrees and one at the next float32", () => {
    // A step this short leaves a float32 cabin where it is.
    const dt = 1e-9;
    const above = 256 + 2 ** -15;

    expect(heatAt(FAR, { cabinTemp: 256, dt })).toEqual({
      record: undefined,
      cabinTemp: 256,
    });
    expect(heatAt(FAR, { cabinTemp: above, dt }).record?.amount).toBe(
      dt * above,
    );
  });

  it.each([
    { where: "9,999 m over the planet", altitude: 9_999, source: PLANET_ID },
    { where: "10,001 m over the planet", altitude: 10_001, source: NO_ENTITY },
    { where: "inside the planet", altitude: -1, source: PLANET_ID },
  ])("should name source $source $where", ({ altitude, source }) => {
    const { planet } = LAYOUT;
    const position = add(planet.position, vec(0, planet.radius + altitude, 0));

    expect(heatAt(position).record?.source).toBe(source);
  });

  it("should name the sun only while its heat is above the threshold of 100", () => {
    // 1250 / 100 = 12.5, so the limit is at sqrt(12.5) radii.
    const limit = Math.sqrt(12.5);

    expect(heatAt(sunwards(limit * 0.999)).record).toMatchObject({
      source: SUN_ID,
      sourcePosition: LAYOUT.sun.position,
    });
    expect(heatAt(sunwards(limit * 1.001)).record?.source).toBe(NO_ENTITY);
  });

  it("should name the planet when the ship is low over it and the sun heats too", () => {
    const planet = { position: sunwards(1.5), radius: 1000 };
    const position = add(planet.position, vec(0, 2000, 0));

    expect(heatAt(position, { planet }).record).toMatchObject({
      source: PLANET_ID,
      sourcePosition: planet.position,
    });
  });

  it.each<{ name: string; planet: Body | undefined }>([
    { name: "missing", planet: undefined },
    { name: "of radius 0", planet: { position: sunwards(1.1), radius: 0 } },
    {
      name: "of an infinite radius",
      planet: { position: sunwards(1.1), radius: Infinity },
    },
    {
      name: "at a position that is not finite",
      planet: { position: vec(Number.NaN, 0, 0), radius: 1000 },
    },
  ])(
    "should never name a planet $name, and still name the sun",
    ({ planet }) => {
      expect(heatAt(sunwards(1.1), { planet }).record?.source).toBe(SUN_ID);
      expect(heatAt(FAR, { planet }).record?.source).toBe(NO_ENTITY);
    },
  );
});

describe("isCabinHeating (Phase 30, D-01, plan 30-06)", () => {
  /** The friction the air gives a ship at `altitude` metres over the planet. */
  function frictionAt(altitude: number): number {
    return airFriction(
      Math.fround(airResistanceAt(overPlanet(altitude), LAYOUT.planet)),
    );
  }

  it("should say no for a cabin that lasers heated to 200 degrees and that fast flight in thin air cools: 199.78 after one step", () => {
    // 4,900 m: air factor 0.02, friction 0.01, 3.5 degrees a second of wind
    // against the cooling of 0.1 x (200 - 100) = 10 a second.
    const step = {
      outside: 0,
      friction: frictionAt(4_900),
      speed: 350,
      insulation: 1,
    };

    expect(step.friction).toBeGreaterThan(0);
    expect(stepPlayerCabin(200, { ...step, dt: DT })).toBeCloseTo(199.78, 2);
    expect(isCabinHeating(200, step)).toBe(false);
  });

  it("should say yes for the same cabin at 1.10 sun radii", () => {
    expect(
      isCabinHeating(200, {
        outside: AT_1_10_R,
        friction: 0,
        speed: 350,
        insulation: 1,
      }),
    ).toBe(true);
  });

  it("should say yes for a ship in thick air fast enough to out-heat its cooling", () => {
    expect(
      isCabinHeating(200, {
        outside: 0,
        friction: frictionAt(1_000),
        speed: 350,
        insulation: 1,
      }),
    ).toBe(true);
  });

  it("should say yes for a cabin at rest at exactly 128, whose step rounds back to 128", () => {
    // 0.01 above the cabin and above the threshold of 100: the step adds
    // 0.01 x 0.00175 / 120 = 1.5e-7, less than half of a float32's 1.5e-5.
    const step = { outside: 128.01, friction: 0, speed: 0, insulation: 1 };

    expect(stepPlayerCabin(128, { ...step, dt: DT })).toBe(128);
    expect(isCabinHeating(128, step)).toBe(true);
  });

  it("should say no for a cabin that cools in cold space", () => {
    expect(
      isCabinHeating(130, { outside: 0, friction: 0, speed: 0, insulation: 1 }),
    ).toBe(false);
  });

  it("should read the live insulation: the shield turns a heating cabin into a cooling one", () => {
    const step = { outside: 150, friction: 0, speed: 0 };

    expect(isCabinHeating(128, { ...step, insulation: 1 })).toBe(true);
    expect(isCabinHeating(128, { ...step, insulation: 2 })).toBe(false);
  });

  it.each([Number.NaN, Infinity, -Infinity])(
    "should say no for a cabin of %s degrees",
    (cabin) => {
      expect(
        isCabinHeating(cabin, {
          outside: AT_1_10_R,
          friction: 0,
          speed: 0,
          insulation: 1,
        }),
      ).toBe(false);
    },
  );
});

describe("isSkimming", () => {
  it("should say yes near the sun with a working scoop, room in the tank and some speed", () => {
    expect(skimming({})).toBe(true);
  });

  it.each([
    { name: "a scoop that does not work", fact: { ...TANK, working: false } },
    { name: "a full tank", fact: { ...TANK, fuel: 70 } },
    { name: "no skim fact", fact: undefined },
    { name: "a tank that is not a whole number", fact: { ...TANK, fuel: 1.5 } },
  ])("should say no with $name", ({ fact }) => {
    expect(skimming({ fact })).toBe(false);
  });

  it("should say no up to 0.1 m/s and yes above it", () => {
    expect(skimming({ speed: 0 })).toBe(false);
    expect(skimming({ speed: 0.1 })).toBe(false);
    expect(skimming({ speed: 0.11 })).toBe(true);
  });

  it("should say no where R squared over d squared is exactly 0.75 and yes just inside", () => {
    expect(skimming(AT_THE_LIMIT)).toBe(false);
    expect(skimming(JUST_INSIDE)).toBe(true);
  });
});

describe("stepPlayerSkim", () => {
  it("should give the first tenth on the 35th step at 350 m/s, by float32 steps", () => {
    const { units, accumulator } = skim({ steps: 35 });

    // 350 m/s x 0.010 x 1/120 s = 0.02917 a step; 34 steps give 0.9917.
    expect(units).toEqual([...Array<number>(34).fill(0), 1]);
    expect(accumulator).toBeCloseTo(35 * (3.5 / 120) - 1, 5);
    expect(Math.fround(accumulator)).toBe(accumulator);
  });

  it("should give no unit at an accumulator of exactly 1 and one just above it", () => {
    // Half a tenth a step: 0.5 + 0.5 is exactly 1 in float32.
    const half = { dt: 1, speed: 50, accumulator: 0.5 };

    expect(skim(half)).toEqual({ units: [0], accumulator: 1 });
    expect(skim({ ...half, steps: 2 })).toEqual({
      units: [0, 1],
      accumulator: 0.5,
    });
  });

  it("should take nothing at the limit of the zone and fuel just inside it", () => {
    expect(skim(AT_THE_LIMIT).accumulator).toBe(0);
    expect(skim(JUST_INSIDE).accumulator).toBeGreaterThan(0);
  });

  it("should take nothing into a full tank and exactly one tenth into one that lacks one", () => {
    const fast = { dt: 1, speed: 350, accumulator: 0.75 };

    expect(skim({ ...fast, fact: { ...TANK, fuel: 70 } })).toEqual({
      units: [0],
      accumulator: 0.75,
    });
    // 0.75 + 3.5 would be four units; what does not fit is held to the bound.
    expect(skim({ ...fast, fact: { ...TANK, fuel: 69 } })).toEqual({
      units: [1],
      accumulator: 1,
    });
    expect(skim(fast)).toEqual({ units: [4], accumulator: 0.25 });
  });

  it("should take nothing at rest, without a scoop or without a fact", () => {
    for (const setup of [
      { speed: 0 },
      { fact: { ...TANK, working: false } },
      { fact: undefined },
    ]) {
      expect(skim({ accumulator: 0.5, ...setup })).toEqual({
        units: [0],
        accumulator: 0.5,
      });
    }
  });
});

describe("the partial unit of fuel in the player's combat step", () => {
  it("should post one fuelScooped for each tenth and keep the rest", () => {
    const { events, accumulator } = combatTick([]);

    expect(events).toEqual([{ kind: "fuelScooped" }]);
    expect(accumulator).toBeCloseTo(0.99 + 3.5 / 120 - 1, 6);
  });

  it("should take no fuel on the tick of a jump and keep the partial unit (D-14)", () => {
    const jumped: SimEvent = {
      kind: "hyperspaceJumped",
      destinationId: "g0-s55",
      clockDeltaSeconds: 576,
      fuelCost: 36,
    };

    expect(combatTick([jumped])).toEqual({ events: [], accumulator: 0.99 });
  });

  it("should lose the partial unit at docking", () => {
    const docked: SimEvent = { kind: "docked", via: "manual", clockDelta: 0 };

    expect(combatTick([docked])).toEqual({ events: [], accumulator: 0 });
  });
});

describe("stepNpcTemperature (AI-16, Phase 30, D-09)", () => {
  it("should read 156.99 after 7,200 steps (60 s) at 1.10 sun radii from 60 with insulation 1 (Oolite 156.98)", () => {
    expect(holdNpc(60, 1.1, 1, 7_200)).toBeCloseTo(156.99, 2);
  });

  it("should read 83.29 with the float32 insulation of a 300 m/s sun-skimmer (Oolite 83.26)", () => {
    const skimmer = Math.fround(Math.fround(1000 / 300) + 1);

    expect(holdNpc(60, 1.1, skimmer, 7_200)).toBeCloseTo(83.29, 2);
  });

  it("should cool from 200 at 4.5 sun radii to exactly 60 and stay there", () => {
    expect(holdNpc(200, 4.5, 1, 2_400)).toBe(60);
    expect(holdNpc(60, 4.5, 1, 2_400)).toBe(60);
  });

  it("should never take a cooling ship below 60, unlike the player's cabin", () => {
    // 61 in cold space: one step would end far below 60.
    const step = { outside: 0, insulation: 1, dt: 1 };

    expect(stepNpcTemperature(61, step)).toBe(60);
    expect(
      stepPlayerCabin(61, { ...step, friction: 0, speed: 0 }),
    ).toBeLessThan(60);
  });

  it("should leave a ship at or below 60 alone where the outside does not heat it", () => {
    expect(
      stepNpcTemperature(0.25, { outside: 50, insulation: 1, dt: DT }),
    ).toBe(0.25);
    expect(stepNpcTemperature(60, { outside: 99, insulation: 1, dt: DT })).toBe(
      60,
    );
  });

  it("should heat only above the threshold of 100 times the insulation", () => {
    const at = (outside: number): number =>
      stepNpcTemperature(60, { outside, insulation: 2, dt: DT });

    expect(at(200)).toBe(60);
    expect(at(201)).toBeGreaterThan(60);
  });

  it("should store a float32", () => {
    const next = stepNpcTemperature(200, {
      outside: AT_1_10_R,
      insulation: 1,
      dt: DT,
    });

    expect(next).toBe(Math.fround(next));
    expect(next).toBeGreaterThan(200);
  });

  it.each([
    { name: "an insulation of 0", insulation: 0, dt: DT },
    { name: "a NaN insulation", insulation: Number.NaN, dt: DT },
    { name: "an infinite insulation", insulation: Infinity, dt: DT },
    { name: "a time step of 0", insulation: 1, dt: 0 },
    { name: "a NaN time step", insulation: 1, dt: Number.NaN },
  ])(
    "should leave the temperature as it is with $name",
    ({ insulation, dt }) => {
      expect(
        stepNpcTemperature(200, { outside: AT_1_10_R, insulation, dt }),
      ).toBe(200);
    },
  );
});

describe("npcFuelChargeRate (AI-16, ShipEntity.m:104-129, 7002-7015)", () => {
  it("should be 1 for a hull as heavy as the player's Cobra", () => {
    expect(npcFuelChargeRate(214_737.6875)).toBe(1);
  });

  it("should be 0.4 for an Adder and 0.45 for a Viper, rounded to hundredths as float32", () => {
    // 0.65 x 16,045.49 / 214,737.69 + 0.35 = 0.3986; 0.65 x 34,040.68 / ... = 0.4530.
    expect(npcFuelChargeRate(16_045.493_164_062_5)).toBe(Math.fround(0.4));
    expect(npcFuelChargeRate(34_040.679_687_5)).toBe(Math.fround(0.45));
  });

  it("should never charge more than 3 times the standard rate", () => {
    expect(npcFuelChargeRate(2_000_000)).toBe(3);
  });

  it.each([0, -1, Number.NaN])("should be 1 for a mass of %d", (mass) => {
    expect(npcFuelChargeRate(mass)).toBe(1);
  });
});

describe("energyDamageHeatFactor (ShipEntity.h:67)", () => {
  it("should be 0.5 up to a mass of 400,000", () => {
    expect(energyDamageHeatFactor(16_045)).toBe(0.5);
    expect(energyDamageHeatFactor(400_000)).toBe(0.5);
    expect(energyDamageHeatFactor(0)).toBe(0.5);
  });

  it("should be 200,000 over the mass as a float32 above 400,000", () => {
    expect(energyDamageHeatFactor(800_000)).toBe(0.25);
    expect(energyDamageHeatFactor(1_234_567)).toBe(
      Math.fround(200_000 / Math.fround(1_234_567)),
    );
  });
});

describe("npcHitHeat (ShipEntity.m:11432-11440)", () => {
  it("should add 50 degrees for a hit of 100 units on a light hull with insulation 1", () => {
    expect(npcHitHeat(60, { amount: 100, mass: 16_045, insulation: 1 })).toBe(
      110,
    );
  });

  it("should add a sixth of that with insulation 6", () => {
    expect(npcHitHeat(60, { amount: 100, mass: 16_045, insulation: 6 })).toBe(
      Math.fround(60 + 50 / 6),
    );
  });

  it("should add less on a hull heavier than 400,000", () => {
    expect(npcHitHeat(60, { amount: 100, mass: 800_000, insulation: 1 })).toBe(
      85,
    );
  });

  it("should end at 256 from 250 and never above", () => {
    expect(npcHitHeat(250, { amount: 100, mass: 0, insulation: 1 })).toBe(256);
    expect(npcHitHeat(256, { amount: 100, mass: 0, insulation: 1 })).toBe(256);
  });

  it("should leave a ship hotter than 256 as it is", () => {
    expect(npcHitHeat(300, { amount: 100, mass: 0, insulation: 1 })).toBe(300);
  });

  it.each([
    { name: "no damage", amount: 0, insulation: 1 },
    { name: "a negative amount", amount: -5, insulation: 1 },
    { name: "a NaN amount", amount: Number.NaN, insulation: 1 },
    { name: "an insulation of 0", amount: 100, insulation: 0 },
  ])("should leave the temperature as it is with $name", (hit) => {
    expect(npcHitHeat(100, { ...hit, mass: 0 })).toBe(100);
  });
});

describe("stepNpcSkim (ShipEntity.m:2243-2251)", () => {
  it("should take the first tenth on the first step, because the accumulator starts at 1", () => {
    const after = stepNpcSkim(0, 1, { speed: 300, chargeRate: 1, dt: DT });

    expect(after.tenths).toBe(1);
    expect(after.fuel).toBe(1);
    expect(after.accumulator).toBe(
      Math.fround(Math.fround(1 + Math.fround(DT * 300 * 0.01)) - 1),
    );
  });

  it("should gain at the hull's charge rate: an Adder's 0.4 fills two and a half times as fast", () => {
    const cobra = skimFor(0, 1, 100);
    const adder = skimFor(0, Math.fround(0.4), 100);

    // 250 m at 300 m/s: 2.5 tenths at the rate 1 and 6.25 at 0.4, on top of
    // the full accumulator, so 3 and 7 whole tenths.
    expect(cobra.fuel).toBe(3);
    expect(adder).toEqual({ fuel: 7, accumulator: 0.25 });
  });

  it("should stop at 70 tenths and keep the accumulator", () => {
    const full = skimFor(65, Math.fround(0.4), 1_200);

    expect(full.fuel).toBe(70);
    expect(stepNpcSkim(70, 0.5, { speed: 300, chargeRate: 1, dt: DT })).toEqual(
      { fuel: 70, accumulator: 0.5, tenths: 0 },
    );
  });

  it("should give nothing at a standstill", () => {
    expect(stepNpcSkim(10, 0.5, { speed: 0, chargeRate: 1, dt: DT })).toEqual({
      fuel: 10,
      accumulator: 0.5,
      tenths: 0,
    });
  });
});

// Helpers

/** An NPC held `radii` sun radii from the sun's centre for `steps` steps. */
function holdNpc(
  temperature: number,
  radii: number,
  insulation: number,
  steps: number,
): number {
  const outside = outsideTemperature(sunwards(radii), SUN);
  let value = temperature;
  for (let step = 0; step < steps; step += 1) {
    value = stepNpcTemperature(value, { outside, insulation, dt: DT });
  }
  return value;
}

/** A working scoop and an empty tank. */
const TANK: SkimFacts = { working: true, fuel: 0, capacity: 70 };

interface SkimSetup {
  readonly position?: Vec3;
  readonly sun?: Body;
  readonly speed?: number;
  readonly fact?: SkimFacts | undefined;
}

/** 3 squared over 2 squared times 3 is exactly 0.75. */
const AT_THE_LIMIT: SkimSetup = {
  position: vec(20_000, 20_000, 20_000),
  sun: { position: vec(0, 0, 0), radius: 30_000 },
};
const JUST_INSIDE: SkimSetup = {
  ...AT_THE_LIMIT,
  position: vec(20_000, 20_000, 19_999.999),
};

function skimming(setup: SkimSetup): boolean {
  const { position = sunwards(1.12), sun = SUN, speed = 350 } = setup;
  const fact = "fact" in setup ? setup.fact : TANK;
  return isSkimming(position, speed, sun, fact);
}

/** The units of each skim step, with the tank filling, and what is left over. */
function skim(
  setup: SkimSetup & {
    readonly accumulator?: number;
    readonly dt?: number;
    readonly steps?: number;
  },
): { units: number[]; accumulator: number } {
  const { position = sunwards(1.12), sun = SUN, speed = 350 } = setup;
  const { accumulator = 0, dt = DT, steps = 1 } = setup;
  const player = { ...initFlightState(LAYOUT), position, speed };
  const combat = { ...createPlayerCombatState(), fuelAccumulator: accumulator };
  let fact = "fact" in setup ? setup.fact : TANK;
  const units: number[] = [];
  for (let step = 0; step < steps; step += 1) {
    const gained = stepPlayerSkim(combat, player, sun, fact, dt);
    units.push(gained);
    if (fact !== undefined) fact = { ...fact, fuel: fact.fuel + gained };
  }
  return { units, accumulator: combat.fuelAccumulator };
}

/**
 * One combat step of a ship that skims at 350 m/s with 0.99 of a unit, after a
 * flight step that posted `flightEvents`.
 */
function combatTick(flightEvents: readonly SimEvent[]): {
  events: readonly SimEvent[];
  accumulator: number;
} {
  const player = initFlightState(LAYOUT);
  player.mode = "inFlight";
  player.position = sunwards(1.12);
  player.speed = 350;
  const combat = { ...createPlayerCombatState(), fuelAccumulator: 0.99 };
  const { events } = stepPlayerCombat(
    combat,
    player,
    ZERO_INTENT,
    [],
    flightEvents,
    { combat: { mounts: DEFAULT_LASER_MOUNTS, skim: TANK } },
    DT,
    LAYOUT,
  );
  return { events, accumulator: combat.fuelAccumulator };
}

/** The point `altitude` m over the planet, on its +y side. */
function overPlanet(altitude: number): Vec3 {
  const { position, radius } = LAYOUT.planet;
  return add(position, vec(0, radius + altitude, 0));
}

/** One tick of a ship at rest in empty space, changed by `patch`. */
function atRest(patch: Partial<CabinStep> = {}): CabinStep {
  return { outside: 0, friction: 0, speed: 0, insulation: 1, dt: DT, ...patch };
}

/** The cabin after holding the same conditions for `seconds`. */
function hold(
  from: number,
  seconds: number,
  patch: Partial<CabinStep>,
): number {
  const step = atRest(patch);
  let cabin = from;
  for (let tick = 0; tick < Math.round(seconds * 120); tick += 1) {
    cabin = stepPlayerCabin(cabin, step);
  }
  return cabin;
}

/** One heat step of a ship at `position`: its record and the new cabin. */
function heatAt(
  position: Vec3,
  setup: { cabinTemp?: number; dt?: number; planet?: Body | undefined } = {},
): { record: HitRecord | undefined; cabinTemp: number } {
  const { cabinTemp = 300, dt = DT } = setup;
  const layout =
    "planet" in setup
      ? ({ ...LAYOUT, planet: setup.planet } as SystemLayout)
      : LAYOUT;
  const player = initFlightState(LAYOUT);
  player.position = position;
  const combat = createPlayerCombatState();
  combat.cabinTemp = cabinTemp;
  const record = stepPlayerHeat(combat, player, layout, dt);
  return { record, cabinTemp: combat.cabinTemp };
}

/** `steps` skim steps at 300 m/s from `fuel` and a full accumulator. */
function skimFor(
  fuel: number,
  chargeRate: number,
  steps: number,
): { fuel: number; accumulator: number } {
  let state = { fuel, accumulator: 1 };
  for (let step = 0; step < steps; step += 1) {
    const after = stepNpcSkim(state.fuel, state.accumulator, {
      speed: 300,
      chargeRate,
      dt: DT,
    });
    state = { fuel: after.fuel, accumulator: after.accumulator };
  }
  return state;
}
