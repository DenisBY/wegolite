// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC fuel-injector flight model (CBT-20, plan 23-27) and the behaviour
 * sites that ask for injector speed (plan 23-09) against the injector oracle.
 * Every expected value comes from the committed fixtures
 * (`tests/oracles/npc/injector/fixtures/thrust.json` and `sites.json`) or from
 * the oracle's transliteration of the Oolite source (`deriveExpected`,
 * `deriveSiteExpected`), never from this port.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { identity, vec } from "../../../src/sim/math.js";
import {
  behaviourAttackFlyFromTarget,
  behaviourAttackFlyToTarget,
  behaviourFlyToTargetSix,
} from "../../../src/sim/npc/behaviours/attack-close.js";
import {
  behaviourAttackBreakOffTarget,
  behaviourAttackSniper,
} from "../../../src/sim/npc/behaviours/attack-evade.js";
import { behaviourEvasiveAction } from "../../../src/sim/npc/behaviours/evasive.js";
import { behaviourFleeTarget } from "../../../src/sim/npc/behaviours/flee.js";
import { behaviourInterceptTarget } from "../../../src/sim/npc/behaviours/intercept.js";
import { INJECTOR_SPEED_FACTOR } from "../../../src/sim/npc/constants.js";
import type { SteerContext } from "../../../src/sim/npc/dispatch.js";
import { applyThrust } from "../../../src/sim/npc/flight.js";
import type { NpcFlightStats } from "../../../src/sim/npc/stats.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import type { BehaviourId } from "../../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import {
  deriveExpected,
  deriveSiteExpected,
} from "../../oracles/npc/injector/derive.js";
import {
  SitesFixture,
  ThrustFixture,
  type InjectorCaseInput,
  type SiteCaseInput,
  type WeaponRange,
} from "../../oracles/npc/injector/schema.js";
import {
  facingAspect,
  harness,
  ship,
  statsWith,
  target,
  type Weapon,
} from "./attack-support.js";

const fixture = ThrustFixture.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../../oracles/npc/injector/fixtures/thrust.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);

const sites = SitesFixture.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../../oracles/npc/injector/fixtures/sites.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);

describe("applyThrust (ShipEntity.m:5808-5854) against the injector fixtures", () => {
  it.each(fixture.cases.map((entry) => [entry.id, entry] as const))(
    "should replay %s",
    (_id, entry) => {
      // Arrange
      const entity = shipFrom(entry.input);
      const start = entity.position;

      // Act
      applyThrust(entity, statsFrom(entry.input), entry.input.dt);

      // Assert
      const tolerance = fixture.tolerance;
      expect(
        Math.abs(entity.speed - entry.expected.flightSpeed),
      ).toBeLessThanOrEqual(tolerance);
      expect(
        Math.abs(entity.nav.desiredSpeed - entry.expected.desiredSpeed),
      ).toBeLessThanOrEqual(tolerance);
      expect(entity.fuel).toBe(entry.expected.fuel);
      expect(entity.fuelAccumulator).toBe(entry.expected.accumulator);
      const moved = Math.hypot(
        entity.position.x - start.x,
        entity.position.y - start.y,
        entity.position.z - start.z,
      );
      expect(Math.abs(moved - entry.expected.distance)).toBeLessThanOrEqual(
        tolerance,
      );
    },
  );
});

describe("applyThrust for a ship without fuel injectors (criterion 5)", () => {
  it("should keep a ship asked for 10x at maxFlightSpeed and leave its fuel alone", () => {
    // Arrange: fuel 70 but no injectors, so canBurn is NO (5811)
    const input = gridInput({ hasFuelInjection: false, fuel: 70 });
    const entity = shipFrom(input);

    // Act
    applyThrust(entity, statsFrom(input), input.dt);

    // Assert: clamped to 350 (5829-5831), braked 32x (7417-7429), no burn
    expect(entity.nav.desiredSpeed).toBe(350);
    expect(entity.speed).toBeCloseTo(1050 - 32 * 5 * 32 * (1 / 120), 9);
    expect(entity.fuel).toBe(70);
    expect(entity.hasInjectors).toBe(false);
    expect(entity.fuelAccumulator).toBe(1);
  });

  it("should always fly exactly as Oolite's ship without fuel injection", () => {
    fc.assert(
      fc.property(caseInput(fc.constant(false), unitDt()), (input) => {
        // Arrange
        const entity = shipFrom(input);

        // Act
        applyThrust(entity, statsFrom(input), input.dt);

        // Assert
        expect(observed(entity)).toEqual(deriveExpected(input));
      }),
    );
  });
});

describe("applyThrust for a ship with fuel injectors (CBT-20)", () => {
  it("should always fly and burn exactly as the transliterated C", () => {
    fc.assert(
      fc.property(caseInput(fc.boolean(), unitDt()), (input) => {
        // Arrange
        const entity = shipFrom(input);

        // Act
        applyThrust(entity, statsFrom(input), input.dt);

        // Assert
        expect(observed(entity)).toEqual(deriveExpected(input));
      }),
    );
  });

  it("should never exceed maxFlightSpeed x 7, raise fuel or leave the accumulator outside [0, 1]", () => {
    fc.assert(
      fc.property(
        caseInput(fc.boolean(), fc.double({ min: 0, max: 1e9, noNaN: true })),
        (input) => {
          // Arrange
          const entity = shipFrom(input);

          // Act
          applyThrust(entity, statsFrom(input), input.dt);

          // Assert
          expect(entity.speed).toBeGreaterThanOrEqual(0);
          expect(entity.speed).toBeLessThanOrEqual(
            input.maxFlightSpeed * INJECTOR_SPEED_FACTOR,
          );
          expect(Number.isInteger(entity.fuel)).toBe(true);
          expect(entity.fuel).toBeGreaterThanOrEqual(0);
          expect(entity.fuel).toBeLessThanOrEqual(input.fuel);
          const accumulator = entity.fuelAccumulator;
          expect(accumulator).toBeGreaterThanOrEqual(0);
          expect(accumulator).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
});

describe("the injector burn on the per-ship accumulator (D-07, plan 27-03)", () => {
  it("should burn the same accumulator and fuel as the injector-state arithmetic did", () => {
    fc.assert(
      fc.property(
        // Fuel above `MIN_FUEL` 0, so the ship can burn (`canBurn`, 5811).
        fc.integer({ min: 1, max: 65535 }),
        fc.double({ min: 0, max: 1, noNaN: true }).map(Math.fround),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (fuel, accumulator, dt) => {
          // Arrange: a ship above its top speed that asks for 10x, so it burns.
          const input: InjectorCaseInput = {
            ...gridInput({ hasFuelInjection: true, fuel }),
            accumulator,
            dt,
          };
          const entity = shipFrom(input);
          const expected = burnAsBefore(accumulator, fuel, dt);

          // Act
          applyThrust(entity, statsFrom(input), dt);

          // Assert
          expect(entity.fuelAccumulator).toBe(expected.accumulator);
          expect(entity.fuel).toBe(expected.fuel);
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("should leave the accumulator of a ship without injectors at what it holds", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 0, max: 65535 }),
        (accumulator, fuel) => {
          // Arrange: the same burning pose without injectors.
          const input: InjectorCaseInput = {
            ...gridInput({ hasFuelInjection: false, fuel }),
            accumulator,
          };
          const entity = shipFrom(input);

          // Act
          applyThrust(entity, statsFrom(input), input.dt);

          // Assert
          expect(entity.fuelAccumulator).toBe(accumulator);
          expect(entity.fuel).toBe(fuel);
        },
      ),
    );
  });
});

describe("the behaviour sites (plan 23-09) against the site fixtures", () => {
  it.each(sites.cases.map((entry) => [entry.id, entry] as const))(
    "should replay %s",
    (_id, entry) => {
      // Arrange
      const run = siteRun(entry.input);

      // Act
      run.behaviour(run.entity, run.ctx);

      // Assert
      const desired = run.entity.nav.desiredSpeed;
      if (entry.expected.kind === "exact") {
        expect(
          Math.abs(desired - entry.expected.desiredSpeed),
        ).toBeLessThanOrEqual(sites.tolerance);
      } else {
        expect(desired).toBeLessThanOrEqual(entry.expected.desiredSpeed);
      }
    },
  );

  it.each(
    sites.cases
      .filter((entry) => entry.injectorSpeed)
      .map((entry) => [entry.id, entry] as const),
  )(
    "should fly %s without injectors at the C's plain speed (criterion 5)",
    (_id, entry) => {
      // Arrange: the same pose with the injectors removed
      const twin: SiteCaseInput = { ...entry.input, hasFuelInjection: false };
      const expected = deriveSiteExpected(twin);
      const run = siteRun(twin);

      // Act
      run.behaviour(run.entity, run.ctx);

      // Assert
      if (expected.kind === "exact") {
        expect(
          Math.abs(run.entity.nav.desiredSpeed - expected.desiredSpeed),
        ).toBeLessThanOrEqual(sites.tolerance);
      }
    },
  );
});

describe("the outranged sites (ShipEntity.m:4419, 4647, plan 23.1-05)", () => {
  it.each(["sniper", "flyToTarget"] as const)(
    "should replay at least one %s case whose C speed depends on the target outranging the ship",
    (site) => {
      // The replay above runs these cases through `targetWeaponRange` and
      // `targetOutrangesSelf`; this pins that the fixture still carries one.
      expect(
        sites.cases.some(
          (entry) =>
            entry.input.site === site && dependsOnOutranging(entry.input),
        ),
      ).toBe(true);
    },
  );
});

// Helpers

/** A step of at most 1 s: Oolite's uint16 fuel cannot wrap past 0 in it. */
function unitDt(): fc.Arbitrary<number> {
  return fc.double({ min: 0, max: 1, noNaN: true });
}

/**
 * A case input: a ship at most `maxFlightSpeed x 7` fast, any desired speed
 * up to 20x, any fuel, any float32 accumulator for a ship with injectors (1,
 * Oolite's initial value, for one without), flying or tumbling, at the given dt.
 */
function caseInput(
  hasFuelInjection: fc.Arbitrary<boolean>,
  dt: fc.Arbitrary<number>,
): fc.Arbitrary<InjectorCaseInput> {
  const share = (max: number): fc.Arbitrary<number> =>
    fc.double({ min: 0, max, noNaN: true });
  return fc
    .record({
      hasFuelInjection,
      fuel: fc.integer({ min: 0, max: 65535 }),
      accumulator: share(1).map(Math.fround),
      maxFlightSpeed: fc.double({ min: 1, max: 1000, noNaN: true }),
      thrust: fc.double({ min: 1, max: 100, noNaN: true }),
      speedShare: share(INJECTOR_SPEED_FACTOR),
      desiredShare: share(20),
      dt,
      tumble: fc.boolean(),
    })
    .map((r): InjectorCaseInput => ({
      hasFuelInjection: r.hasFuelInjection,
      fuel: r.fuel,
      accumulator: r.hasFuelInjection ? r.accumulator : 1,
      maxFlightSpeed: r.maxFlightSpeed,
      thrust: r.thrust,
      flightSpeed: r.maxFlightSpeed * r.speedShare,
      desiredSpeed: r.maxFlightSpeed * r.desiredShare,
      dt: r.dt,
      behaviour: r.tumble ? "TUMBLE" : "OTHER",
    }));
}

/** The grid's ship above maxFlightSpeed asked for 10x, at 1/120 s. */
function gridInput(
  equipment: Pick<InjectorCaseInput, "hasFuelInjection" | "fuel">,
): InjectorCaseInput {
  return {
    ...equipment,
    accumulator: 1,
    maxFlightSpeed: 350,
    thrust: 32,
    flightSpeed: 1050,
    desiredSpeed: 3500,
    dt: 1 / 120,
    behaviour: "OTHER",
  };
}

/**
 * The injector burn as it ran on the v5 injector-state object before D-07
 * moved the accumulator (`burnInjectorFuel` at 5c24d8ba, `ShipEntity.m:5845-5853`),
 * kept only here as the reference of the equivalence property: the GLfloat
 * accumulator loses `dt x 0.25`, and every wrap below 0 adds 1.0 and spends one
 * unit of fuel, stopping at fuel 0 with the accumulator held at 0.
 */
function burnAsBefore(
  start: number,
  startFuel: number,
  dt: number,
): { accumulator: number; fuel: number } {
  let accumulator = Math.fround(start - dt * 0.25);
  let fuel = startFuel;
  while (accumulator < 0 && fuel > 0) {
    fuel -= 1;
    accumulator = Math.fround(accumulator + 1);
  }
  return { accumulator: accumulator < 0 ? 0 : accumulator, fuel };
}

/** What a caller reads back after one call, in the fixture's terms. */
function observed(entity: Entity): {
  flightSpeed: number;
  desiredSpeed: number;
  fuel: number;
  accumulator: number;
  distance: number;
} {
  const { x, y, z } = entity.position;
  return {
    flightSpeed: entity.speed,
    desiredSpeed: entity.nav.desiredSpeed,
    fuel: entity.fuel,
    accumulator: entity.fuelAccumulator,
    distance: Math.hypot(x, y, z),
  };
}

function statsFrom(input: InjectorCaseInput): NpcFlightStats {
  return {
    specKey: "injector-fixture",
    maxFlightSpeed: input.maxFlightSpeed,
    maxFlightRoll: 2,
    maxFlightPitch: 1,
    thrust: input.thrust,
    mass: 0,
    forwardWeapon: "EQ_WEAPON_NONE",
  };
}

/**
 * A ship at the origin in the fixture's state. A ship without injectors
 * (`hasInjectors: false`) keeps the fixture's accumulator 1, Oolite's initial
 * `fuel_accumulator` for every ship (`ShipEntity.m:557`, D-07), which its
 * thrust never reads.
 */
function shipFrom(input: InjectorCaseInput): Entity {
  const result = spawnEntity(
    createWorld(1),
    {
      kind: "ship",
      specKey: "injector-fixture",
      scanClass: "CLASS_NEUTRAL",
      position: vec(0, 0, 0),
      orientation: identity(),
      radius: 50,
      fuel: input.fuel,
      hasInjectors: input.hasFuelInjection,
      fuelAccumulator: input.accumulator,
    },
    0,
  );
  if (!result.ok) throw new Error("spawn refused");
  const entity = result.entity;
  entity.speed = input.flightSpeed;
  entity.nav.desiredSpeed = input.desiredSpeed;
  entity.nav.behaviour =
    input.behaviour === "TUMBLE" ? "TUMBLE" : "FLY_TO_DESTINATION";
  return entity;
}

/**
 * True when the C's speed for a sniper or fly-to case depends on the target
 * outranging the ship (`[target weaponRange] > weaponRange`, 4419 and 4647).
 */
function dependsOnOutranging(input: SiteCaseInput): boolean {
  if (input.site !== "sniper" && input.site !== "flyToTarget") return false;
  if (input.targetWeaponRange <= input.weaponRange) return false;
  const even = deriveSiteExpected({
    ...input,
    targetWeaponRange: input.weaponRange,
  });
  return even.desiredSpeed !== deriveSiteExpected(input).desiredSpeed;
}

/** A behaviour function of the port. */
type Behaviour = (entity: Entity, ctx: SteerContext) => void;

/** One update of a site, ready to run: the steered ship, its context, the behaviour. */
interface SiteRun {
  readonly entity: Entity;
  readonly ctx: SteerContext;
  readonly behaviour: Behaviour;
}

/** The forward weapon that has the fixture's `weaponRange` (`LASER_STATS`). */
const WEAPON_OF_RANGE: Readonly<Record<WeaponRange, Weapon>> = {
  0: "EQ_WEAPON_NONE",
  12500: "EQ_WEAPON_PULSE_LASER",
  15000: "EQ_WEAPON_BEAM_LASER",
  30000: "EQ_WEAPON_MILITARY_LASER",
};

/**
 * The steered ship of `attack-support.ts` (id 101 at the origin facing -Z,
 * its target `range` metres ahead) in the site case's state, with the
 * behaviour the case names. Fly-from runs below `COMBAT_AI_ISNT_AWFUL`, as its
 * input contract says, so its jink draws nothing.
 */
function siteRun(input: SiteCaseInput): SiteRun {
  const setup = siteSetup(input);
  const entity = ship(setup.accuracy);
  entity.hasInjectors = input.hasFuelInjection;
  entity.fuelAccumulator = 1;
  entity.fuel = input.fuel;
  entity.speed = input.flightSpeed;
  entity.nav.desiredSpeed = input.desiredSpeed;
  entity.nav.behaviour = setup.id;
  entity.steer.frustration = setup.frustration;
  setup.prepare?.(entity);
  const stats = statsWith(WEAPON_OF_RANGE[setup.weaponRange], {
    maxFlightSpeed: input.maxFlightSpeed,
  });
  const body = target(input.range, {
    speed: input.targetSpeed,
    orientation: facingAspect(setup.aspect),
    targetId: setup.targetTargetsSelf ? entity.id : 0,
    weaponRange: setup.targetWeaponRange,
  });
  const { ctx } = harness(entity, [body], stats, setup.draws);
  return { entity, ctx, behaviour: setup.behaviour };
}

/** What each site needs beyond the shared state. */
interface SiteSetup {
  readonly behaviour: Behaviour;
  readonly id: BehaviourId;
  readonly accuracy: number;
  readonly frustration: number;
  readonly weaponRange: WeaponRange;
  readonly aspect: number;
  readonly targetTargetsSelf: boolean;
  /** The target's weapon range as the view reports it (Oolite's `[target weaponRange]`). */
  readonly targetWeaponRange: number;
  readonly draws: readonly number[];
  readonly prepare?: (entity: Entity) => void;
}

function siteSetup(input: SiteCaseInput): SiteSetup {
  const base = {
    accuracy: 0,
    frustration: 0,
    weaponRange: 12500,
    aspect: -1,
    targetTargetsSelf: false,
    targetWeaponRange: 0,
    draws: [],
  } as const;
  switch (input.site) {
    case "flee":
      return {
        ...base,
        behaviour: behaviourFleeTarget,
        id: "FLEE_TARGET",
        prepare: (entity) => {
          entity.nav.desiredRange = input.desiredRange;
        },
      };
    case "flyFrom":
      return {
        ...base,
        behaviour: behaviourAttackFlyFromTarget,
        id: "ATTACK_FLY_FROM_TARGET",
        accuracy: -1,
        frustration: input.frustration,
        weaponRange: input.weaponRange,
        draws: input.draws,
      };
    case "breakOff":
      return {
        ...base,
        behaviour: behaviourAttackBreakOffTarget,
        id: "ATTACK_BREAK_OFF_TARGET",
        accuracy: input.accuracy,
        frustration: input.frustration,
        // a retreating track may renew the jink (two draws each); they steer
        // the ship and never touch its desired speed
        draws: [0.5, 0.5, 0.5, 0.5],
      };
    case "evasive":
      return {
        ...base,
        behaviour: behaviourEvasiveAction,
        id: "EVASIVE_ACTION",
      };
    case "sniper":
      return {
        ...base,
        behaviour: behaviourAttackSniper,
        id: "ATTACK_SNIPER",
        weaponRange: input.weaponRange,
        targetWeaponRange: input.targetWeaponRange,
      };
    case "flyToTargetSix":
      return {
        ...base,
        behaviour: behaviourFlyToTargetSix,
        id:
          input.behaviour === "SIX"
            ? "ATTACK_FLY_TO_TARGET_SIX"
            : "ATTACK_FLY_TO_TARGET_TWELVE",
        weaponRange: input.weaponRange,
        prepare: (entity) => {
          if (entity.id !== input.universalId) {
            throw new Error("the case's universalId is not the ship's id");
          }
          entity.nav.destination = vec(input.distance, 0, 0);
        },
      };
    case "flyToTarget":
      return {
        ...base,
        behaviour: behaviourAttackFlyToTarget,
        id: "ATTACK_FLY_TO_TARGET",
        accuracy: input.accuracy,
        weaponRange: input.weaponRange,
        aspect: input.aspect,
        targetTargetsSelf: input.targetTargetsSelf,
        targetWeaponRange: input.targetWeaponRange,
      };
    case "intercept":
      return {
        ...base,
        behaviour: behaviourInterceptTarget,
        id: "INTERCEPT_TARGET",
        prepare: (entity) => {
          entity.nav.desiredRange = input.desiredRange;
        },
      };
    default: {
      const exhaustive: never = input;
      return exhaustive;
    }
  }
}
