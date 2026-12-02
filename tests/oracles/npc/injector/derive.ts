// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Derivation of the NPC fuel-injector oracle fixtures (Phase 23, plan 23-27,
 * CBT-20): `fixtures/thrust.json` is the output of {@link serializeThrustFixture}
 * and nothing else, and the self-test regenerates it byte for byte.
 *
 * Every expected value is one call of the reference transliteration
 * `applyThrust` (`../reference/flight.ts`, `ShipEntity.m:5808-5854`) in its
 * `f64` mode, from a ship at the origin with the identity orientation. Nothing
 * here imports Wegolite code.
 *
 * The case grid (D-19: fixtures before any port code): fuel injectors fitted
 * or not; fuel 0, 1 or 70; the flight speed below, at and above
 * `maxFlightSpeed`, and at `maxFlightSpeed x 7`; the desired speed below
 * `maxFlightSpeed`, equal to the flight speed, and at 7x and 10x
 * `maxFlightSpeed`; dt 1/120 and 1/60; and, for a ship that can burn, the
 * accumulator at 1, just above 0 and at 0. Two tumbling ships close the set.
 *
 * `fixtures/sites.json` (plan 23-09, D-19: committed before any behaviour
 * edit) is the output of {@link serializeSitesFixture}: the desired speed each
 * behaviour site writes in one update, transliterated below from the cited
 * `ShipEntity.m` lines, for ships with and without injectors.
 */

import {
  AFTERBURNER_SPEED_FACTOR,
  F64,
  MIN_FUEL,
  applyThrust,
  canBurn,
  fr,
  type Ctx,
  type Ship,
} from "../reference/flight.js";
import {
  IDENTITY,
  forwardFromQuat,
  rightFromQuat,
  upFromQuat,
  vec,
} from "../reference/vec.js";
import {
  INJECTOR_ORACLE_FORMAT,
  INJECTOR_ORACLE_PIN,
  SITES_ORACLE_FORMAT,
  type InjectorCase,
  type InjectorCaseExpected,
  type InjectorCaseInput,
  type SiteCase,
  type SiteCaseExpected,
  type SiteCaseInput,
  type SitesFixture,
  type ThrustFixture,
} from "./schema.js";

/** The absolute tolerance of the speeds and the distance (float64 both sides). */
export const THRUST_TOLERANCE = 1e-9;

/** The case grid's ship: `max_flight_speed` 350, `thrust` 32. */
export const GRID_MAX_FLIGHT_SPEED = 350;
export const GRID_THRUST = 32;

const SHIP_M = "src/Core/Entities/ShipEntity.m";
const SHIP_H = "src/Core/Entities/ShipEntity.h";

/** The reference ship for one case input. */
export function shipFromInput(input: InjectorCaseInput): Ship {
  const orientation = IDENTITY;
  return {
    stats: {
      maxFlightSpeed: input.maxFlightSpeed,
      maxFlightRoll: 2,
      maxFlightPitch: 1,
      thrust: input.thrust,
      scannerRange: 25600,
    },
    scanClass: "CLASS_NEUTRAL",
    radius: 50,
    position: vec(0, 0, 0),
    orientation,
    lastOrientation: orientation,
    hasRotated: false,
    forward: forwardFromQuat(F64, orientation),
    up: upFromQuat(F64, orientation),
    right: rightFromQuat(F64, orientation),
    flightSpeed: input.flightSpeed,
    flightRoll: 0,
    flightPitch: 0,
    flightYaw: 0,
    stickRoll: 0,
    stickPitch: 0,
    stickYaw: 0,
    desiredSpeed: input.desiredSpeed,
    desiredRange: 0,
    accuracy: 0,
    frustration: 0,
    successFactor: 0,
    pitchingOver: false,
    jink: vec(0, 0, 0),
    behaviour: input.behaviour,
    targetId: 0,
    destination: vec(0, 0, 0),
    proximityAlert: 0,
    ownerId: 0,
    escortSlot: 0,
    previousCondition: null,
    hasFuelInjection: input.hasFuelInjection,
    fuel: input.fuel,
    fuelAccumulator: input.accumulator,
  };
}

function contextFor(dt: number): Ctx {
  return {
    mode: F64,
    dt,
    bodies: [],
    events: [],
    counters: {},
    tick: 0,
    draw(): number {
      throw new Error("applyThrust draws no random number");
    },
    post(): void {
      throw new Error("applyThrust posts no AI event");
    },
  };
}

/** One `applyThrust:` call of the reference on a case input. */
export function deriveExpected(input: InjectorCaseInput): InjectorCaseExpected {
  const ship = shipFromInput(input);
  applyThrust(ship, contextFor(input.dt));
  const { x, y, z } = ship.position;
  return {
    flightSpeed: ship.flightSpeed,
    desiredSpeed: ship.desiredSpeed,
    fuel: ship.fuel,
    accumulator: ship.fuelAccumulator,
    distance: Math.hypot(x, y, z),
  };
}

/** The branches of `applyThrust:` a case input takes, read from the C conditions. */
export function branchesOf(input: InjectorCaseInput): {
  readonly tumble: boolean;
  readonly decrease: boolean;
  readonly increase: boolean;
  readonly burn: boolean;
  readonly afterburnerFactor: boolean;
} {
  const ship = shipFromInput(input);
  const burnable = canBurn(ship); // 5811
  const max = input.maxFlightSpeed;
  const available = burnable ? fr(max * AFTERBURNER_SPEED_FACTOR) : max; // 5813-5815
  const tumble = input.behaviour === "TUMBLE"; // 5826-5827
  const desired = Math.min(input.desiredSpeed, available); // 5829-5831
  const decrease = !tumble && input.flightSpeed > desired; // 5833
  const increase = !tumble && input.flightSpeed < desired; // 5838 (never after 5833)
  const burn =
    !tumble &&
    burnable &&
    input.flightSpeed > max &&
    input.desiredSpeed >= input.flightSpeed; // 5812, 5846
  // 7408: the factor of increase_flight_speed reads the clamped desired speed
  const afterburnerFactor = increase && desired > max && burnable;
  return { tumble, decrease, increase, burn, afterburnerFactor };
}

/** The pin lines a case exercises. */
export function citationsOf(input: InjectorCaseInput): string[] {
  const b = branchesOf(input);
  const lines = [`${SHIP_M}:5808-5854`];
  if (input.hasFuelInjection) {
    lines.push(`${SHIP_M}:273-287`, `${SHIP_H}:104-104`);
  }
  if (b.decrease) lines.push(`${SHIP_M}:7417-7429`);
  if (b.increase) lines.push(`${SHIP_M}:7405-7415`);
  if (b.burn) lines.push(`${SHIP_H}:47-47`);
  return lines;
}

// ---------------------------------------------------------------------------
// the case grid

interface Equipment {
  readonly name: string;
  readonly hasFuelInjection: boolean;
  readonly fuel: number;
}

const EQUIPMENT: readonly Equipment[] = [
  { name: "plain", hasFuelInjection: false, fuel: 70 },
  { name: "plain-dry", hasFuelInjection: false, fuel: 0 },
  { name: "dry", hasFuelInjection: true, fuel: 0 },
  { name: "fuel1", hasFuelInjection: true, fuel: 1 },
  { name: "fuel70", hasFuelInjection: true, fuel: 70 },
];

const SPEEDS: readonly { readonly name: string; readonly factor: number }[] = [
  { name: "below", factor: 0.5 },
  { name: "at", factor: 1 },
  { name: "above", factor: 3 },
  { name: "top", factor: 7 },
];

/** Desired speeds: a factor of `maxFlightSpeed`, or null for "the flight speed". */
const DESIRED: readonly {
  readonly name: string;
  readonly factor: number | null;
}[] = [
  { name: "slow", factor: 0.25 },
  { name: "hold", factor: null },
  { name: "d7x", factor: 7 },
  { name: "d10x", factor: 10 },
];

const STEPS: readonly { readonly name: string; readonly dt: number }[] = [
  { name: "dt120", dt: 1 / 120 },
  { name: "dt60", dt: 1 / 60 },
];

const ACCUMULATORS: readonly {
  readonly name: string;
  readonly value: number;
}[] = [
  { name: "a1", value: fr(1) },
  { name: "a0p001", value: fr(0.001) },
  { name: "a0", value: fr(0) },
];

function makeCase(id: string, input: InjectorCaseInput): InjectorCase {
  return {
    id,
    oolite: citationsOf(input),
    input,
    expected: deriveExpected(input),
  };
}

/**
 * The case inputs, in file order: the whole grid, the ramps that take the
 * afterburner factor of `increase_flight_speed:` (7408-7409) included, then
 * the two tumbling ships.
 */
export function thrustCases(): InjectorCase[] {
  const cases: InjectorCase[] = [];
  const max = GRID_MAX_FLIGHT_SPEED;
  for (const equipment of EQUIPMENT) {
    const accumulators =
      equipment.hasFuelInjection && equipment.fuel > 0
        ? ACCUMULATORS
        : ACCUMULATORS.slice(0, 1);
    for (const speed of SPEEDS) {
      for (const desired of DESIRED) {
        for (const step of STEPS) {
          for (const accumulator of accumulators) {
            const flightSpeed = max * speed.factor;
            const input: InjectorCaseInput = {
              hasFuelInjection: equipment.hasFuelInjection,
              fuel: equipment.fuel,
              accumulator: accumulator.value,
              maxFlightSpeed: max,
              thrust: GRID_THRUST,
              flightSpeed,
              desiredSpeed:
                desired.factor === null ? flightSpeed : max * desired.factor,
              dt: step.dt,
              behaviour: "OTHER",
            };
            const id = [
              "thrust",
              equipment.name,
              speed.name,
              desired.name,
              step.name,
              accumulator.name,
            ].join("-");
            cases.push(makeCase(id, input));
          }
        }
      }
    }
  }
  for (const equipment of [EQUIPMENT[0], EQUIPMENT[4]]) {
    if (equipment === undefined) continue;
    cases.push(
      makeCase(`thrust-${equipment.name}-tumble`, {
        hasFuelInjection: equipment.hasFuelInjection,
        fuel: equipment.fuel,
        accumulator: fr(1),
        maxFlightSpeed: max,
        thrust: GRID_THRUST,
        flightSpeed: max * 3,
        desiredSpeed: max * 10,
        dt: 1 / 120,
        behaviour: "TUMBLE",
      }),
    );
  }
  return cases;
}

/** The whole fixture. */
export function deriveThrustFixture(): ThrustFixture {
  return {
    format: INJECTOR_ORACLE_FORMAT,
    pin: INJECTOR_ORACLE_PIN,
    tolerance: THRUST_TOLERANCE,
    cases: thrustCases(),
  };
}

/**
 * The fixture's bytes: two-space JSON with one case per line, so a reviewer
 * reads a case as one row (Prettier leaves the directory alone,
 * `.prettierignore`).
 */
export function serializeThrustFixture(fixture: ThrustFixture): string {
  const head = [
    "{",
    `  "format": ${JSON.stringify(fixture.format)},`,
    `  "pin": ${JSON.stringify(fixture.pin)},`,
    `  "tolerance": ${JSON.stringify(fixture.tolerance)},`,
    '  "cases": [',
  ];
  const rows = fixture.cases.map(
    (entry, index) =>
      `    ${JSON.stringify(entry)}${index < fixture.cases.length - 1 ? "," : ""}`,
  );
  return [...head, ...rows, "  ]", "}", ""].join("\n");
}

// ---------------------------------------------------------------------------
// the behaviour sites (plan 23-09)
//
// Each site below is the speed logic of one behaviour update, transliterated
// from the pin. Only the statements that read or write `desired_speed` are
// kept; the steering, frustration reports and behaviour switches around them
// are left out unless a speed write depends on them. The constants are the C
// `#define`s of `ShipEntity.h:56-137` as float64 (the port's convention, so a
// case avoids poses within float32 slack of a threshold).

/** The absolute tolerance of a site's desired speed (float64 both sides). */
export const SITES_TOLERANCE = 1e-9;

/** The update the sites replay: Oolite's fixed 1/120 s in the port's tick. */
export const SITE_DT = 1 / 120;

/** The sites grid's ship: `max_flight_speed` 350. */
export const SITE_MAX_FLIGHT_SPEED = 350;

const COMBAT_IN_RANGE_FACTOR = 0.035; // ShipEntity.h:56
const COMBAT_OUT_RANGE_FACTOR = 0.5; // ShipEntity.h:58
const COMBAT_WEAPON_RANGE_FACTOR = 1.2; // ShipEntity.h:60
const COMBAT_AI_CONFIDENCE_FACTOR = 1250000; // ShipEntity.h:123
const COMBAT_AI_IS_SMART = 5; // ShipEntity.h:126
const COMBAT_AI_FLEES_BETTER = 6; // ShipEntity.h:128
const COMBAT_AI_DOGFIGHTER = 6.5; // ShipEntity.h:130
/** `scannerRange` of an NPC: `SCANNER_MAX_RANGE` (`OOEntityStatus` default, 25600 m). */
const SCANNER_RANGE = 25600;

/** `canBurn` of every site: `[self hasFuelInjection] && (fuel > MIN_FUEL)`. */
export function siteCanBurn(input: SiteCaseInput): boolean {
  return input.hasFuelInjection && input.fuel > MIN_FUEL;
}

/**
 * `float max_available_speed = maxFlightSpeed`, times `[self afterburnerFactor]`
 * when the ship can burn (3893-3896, 3998-4001, 4464-4467, 4614-4617,
 * 4843-4850).
 */
function maxAvailable(input: SiteCaseInput): number {
  return siteCanBurn(input)
    ? input.maxFlightSpeed * AFTERBURNER_SPEED_FACTOR
    : input.maxFlightSpeed;
}

/** `behaviour_flee_target:` (4840-4858): the injector speed while unsafe. */
function fleeSpeed(input: Extract<SiteCaseInput, { site: "flee" }>): number {
  const available = maxAvailable(input);
  // 4854-4857: REACHED_SAFETY, else run at the available speed
  if (input.range > input.desiredRange || input.range === 0) {
    return input.desiredSpeed;
  }
  return available;
}

/** `behaviour_attack_fly_from_target:` (4733-4773), with scripted `randf()`. */
function flyFromSpeed(
  input: Extract<SiteCaseInput, { site: "flyFrom" }>,
): number {
  const draws = [...input.draws];
  const randf = (): number => {
    const value = draws.shift();
    if (value === undefined) throw new Error("fly-from needs another draw");
    return value;
  };
  const max = input.maxFlightSpeed;
  let desired = input.desiredSpeed;
  // 4744-4748: last_success_factor 0 is never above the range
  const frustration = Math.fround(input.frustration + SITE_DT / 4);
  if (frustration > 10) {
    const first = randf();
    if (first < 0.3) {
      // 4752: the injector factor for a ship that can burn
      desired = max * (siteCanBurn(input) ? AFTERBURNER_SPEED_FACTOR : 1);
    } else if (input.range > COMBAT_IN_RANGE_FACTOR * input.weaponRange) {
      // 4753-4754: a second draw picks BEHAVIOUR_ATTACK_TARGET, no speed
      randf();
    }
    if (randf() < 0.3) {
      desired = input.flightSpeed * 2; // 4759: increase speed a bit
    }
  }
  if (draws.length > 0) throw new Error("fly-from left a draw unused");
  // 4765-4772: don't overuse the injectors
  if (desired > max) {
    if (desired > input.targetSpeed * 2) desired = max;
  } else if (desired < max * 0.5) {
    desired = max;
  }
  return desired;
}

/** `behaviour_attack_break_off_target:` (3886-3919). */
function breakOffSpeed(
  input: Extract<SiteCaseInput, { site: "breakOff" }>,
): number {
  const max = input.maxFlightSpeed;
  let desired = maxAvailable(input); // 3898
  if (desired > max) {
    // 3902-3907: don't overuse the injectors
    if (desired > input.targetSpeed * 3) desired = max;
  }
  // 3916-3919: a dogfighter that cannot burn slows down after 15 s
  const frustration = Math.fround(input.frustration + SITE_DT);
  if (
    frustration > 15 &&
    input.accuracy >= COMBAT_AI_DOGFIGHTER &&
    !siteCanBurn(input)
  ) {
    desired = max / 2;
  }
  return desired;
}

/** `behaviour_evasive_action:` (3996-4009). */
function evasiveSpeed(
  input: Extract<SiteCaseInput, { site: "evasive" }>,
): number {
  const max = input.maxFlightSpeed;
  let desired = maxAvailable(input); // 4002
  if (desired > max && desired > input.targetSpeed) {
    desired = max; // 4003-4008: don't overuse the injectors
  }
  return desired;
}

/** `behaviour_attack_sniper:` (4397-4427). */
function sniperSpeed(
  input: Extract<SiteCaseInput, { site: "sniper" }>,
): number {
  const range = input.range;
  const weaponRange = input.weaponRange;
  let available = input.maxFlightSpeed; // 4411
  if (range < 15000) return input.desiredSpeed; // 4413-4414: ATTACK_TARGET
  if (range > weaponRange || range > SCANNER_RANGE * 0.8) {
    // 4418-4422: outside our range but inside the target's: close fast
    if (
      siteCanBurn(input) &&
      input.targetWeaponRange > weaponRange &&
      range > weaponRange
    ) {
      available *= AFTERBURNER_SPEED_FACTOR;
    }
    return available; // 4423
  }
  return available / 10; // 4425
}

/** `behaviour_fly_to_target_six:` (4461-4526). */
function flyToTargetSixSpeed(
  input: Extract<SiteCaseInput, { site: "flyToTargetSix" }>,
): number {
  const max = input.maxFlightSpeed;
  const range = input.range;
  const weaponRange = input.weaponRange;
  const canBurnNow = siteCanBurn(input);
  const available = maxAvailable(input);
  // 4484-4491: the slow-down and back-off ranges widen while burning
  const isUsingAfterburner = canBurnNow && input.flightSpeed > max;
  const closeQuickly = canBurnNow && range > weaponRange;
  const widen = isUsingAfterburner ? 3.0 * AFTERBURNER_SPEED_FACTOR : 1.0;
  let slowDownRange = weaponRange * COMBAT_WEAPON_RANGE_FACTOR * widen;
  if (closeQuickly) slowDownRange = weaponRange * COMBAT_OUT_RANGE_FACTOR;
  const backOffRange = weaponRange * COMBAT_OUT_RANGE_FACTOR * widen;
  const targetSpeed = input.targetSpeed;

  let desired: number;
  if (range < slowDownRange && input.behaviour === "SIX") {
    desired =
      range < backOffRange
        ? Math.max(0.9 * targetSpeed, 0.4 * max) // 4505
        : Math.max(targetSpeed * 1.2, max); // 4507
  } else if (range < backOffRange) {
    desired = Math.max(0.9 * targetSpeed, 0.8 * max); // 4515
  } else {
    desired = available; // 4517: use afterburner to approach
  }
  // 4522-4526: vector in; within the weapon's range don't use afterburner
  if (
    input.distance < 750 ||
    (targetSpeed < 0.2 && (input.universalId & 14) > 4)
  ) {
    desired = Math.max(targetSpeed, 0.4 * max);
  }
  return desired;
}

/** `behaviour_attack_fly_to_target:` (4611-4685). */
function flyToTargetSpeed(
  input: Extract<SiteCaseInput, { site: "flyToTarget" }>,
): number {
  const max = input.maxFlightSpeed;
  const range = input.range;
  const weaponRange = input.weaponRange;
  const canBurnNow = siteCanBurn(input);
  const available = maxAvailable(input);
  // 4646-4652
  const isUsingAfterburner = canBurnNow && input.flightSpeed > max;
  const closeQuickly =
    canBurnNow && input.targetWeaponRange > weaponRange && range > weaponRange;
  const widen = isUsingAfterburner ? 3.0 * AFTERBURNER_SPEED_FACTOR : 1.0;
  let slowDownRange = weaponRange * COMBAT_WEAPON_RANGE_FACTOR * widen;
  if (closeQuickly) slowDownRange = weaponRange * COMBAT_OUT_RANGE_FACTOR;
  const backOffRange = 10000 * COMBAT_OUT_RANGE_FACTOR * widen;
  const targetSpeed = input.targetSpeed;
  const aspect = input.aspect;
  const accuracy = input.accuracy;
  const aimTolerance = 240 - 18 * accuracy; // setAccuracy: (1138)

  if (range <= slowDownRange) {
    if (range < backOffRange) {
      if (
        accuracy < COMBAT_AI_IS_SMART ||
        (input.targetTargetsSelf && aspect > 0.8) ||
        aimTolerance * range > COMBAT_AI_CONFIDENCE_FACTOR
      ) {
        return accuracy >= COMBAT_AI_FLEES_BETTER && aspect > 0.8
          ? Math.max(targetSpeed * 1.25, 0.8 * max) // 4660
          : Math.max(targetSpeed * 1.05, 0.25 * max); // 4663
      }
      return Math.max(0.1 * targetSpeed, 0.1 * max); // 4666
    }
    if (
      accuracy < COMBAT_AI_IS_SMART ||
      input.targetTargetsSelf ||
      range > weaponRange / 2.0
    ) {
      return Math.max(targetSpeed * 1.5, max); // 4670
    }
    return aspect > -0.25
      ? Math.max(0.5 * targetSpeed, 0.5 * max) // 4673
      : Math.max(1.25 * targetSpeed, 0.5 * max); // 4675
  }
  // 4679-4683: use, or possibly use, the afterburner to approach
  return closeQuickly
    ? available
    : Math.max(max, Math.min(3.0 * targetSpeed, available));
}

/** The C's desired speed after one update of the case's site. */
export function deriveSiteExpected(input: SiteCaseInput): SiteCaseExpected {
  switch (input.site) {
    case "flee":
      return { kind: "exact", desiredSpeed: fleeSpeed(input) };
    case "flyFrom":
      return { kind: "exact", desiredSpeed: flyFromSpeed(input) };
    case "breakOff":
      return { kind: "exact", desiredSpeed: breakOffSpeed(input) };
    case "evasive":
      return { kind: "exact", desiredSpeed: evasiveSpeed(input) };
    case "sniper":
      return { kind: "exact", desiredSpeed: sniperSpeed(input) };
    case "flyToTargetSix":
      return { kind: "exact", desiredSpeed: flyToTargetSixSpeed(input) };
    case "flyToTarget":
      return { kind: "exact", desiredSpeed: flyToTargetSpeed(input) };
    case "intercept":
      // 3821-3826: desired_speed = maxFlightSpeed x the tracking factor, never
      // max_available_speed
      return { kind: "atMost", desiredSpeed: input.maxFlightSpeed };
    default: {
      const exhaustive: never = input;
      return exhaustive;
    }
  }
}

/** The pin lines of each site's speed logic. */
const SITE_LINES: Readonly<Record<SiteCaseInput["site"], string>> = {
  flee: "4840-4858",
  flyFrom: "4733-4773",
  breakOff: "3886-3919",
  evasive: "3996-4009",
  sniper: "4397-4427",
  flyToTargetSix: "4461-4526",
  flyToTarget: "4611-4685",
  intercept: "3817-3826",
};

/** The pin lines a site case exercises. */
export function siteCitationsOf(input: SiteCaseInput): string[] {
  const lines = [`${SHIP_M}:${SITE_LINES[input.site]}`];
  if (input.hasFuelInjection) {
    lines.push(`${SHIP_M}:273-287`, `${SHIP_H}:104-104`);
  }
  return lines;
}

function makeSiteCase(id: string, input: SiteCaseInput): SiteCase {
  const expected = deriveSiteExpected(input);
  const plain = deriveSiteExpected({ ...input, hasFuelInjection: false });
  return {
    id: `site-${input.site}-${id}`,
    oolite: siteCitationsOf(input),
    injectorSpeed:
      siteCanBurn(input) && expected.desiredSpeed !== plain.desiredSpeed,
    input,
    expected,
  };
}

interface SiteEquipment {
  readonly name: string;
  readonly hasFuelInjection: boolean;
  readonly fuel: number;
}

/** Without injectors, injectors without fuel, the last unit of fuel, a full tank. */
const SITE_EQUIPMENT: readonly SiteEquipment[] = [
  { name: "plain", hasFuelInjection: false, fuel: 70 },
  { name: "dry", hasFuelInjection: true, fuel: 0 },
  { name: "fuel1", hasFuelInjection: true, fuel: 1 },
  { name: "fuel70", hasFuelInjection: true, fuel: 70 },
];

/** The fields every case of the grid shares. */
function common(
  equipment: SiteEquipment,
  fields: {
    readonly flightSpeed: number;
    readonly desiredSpeed: number;
    readonly range: number;
    readonly targetSpeed: number;
  },
): Omit<Extract<SiteCaseInput, { site: "evasive" }>, "site"> {
  return {
    hasFuelInjection: equipment.hasFuelInjection,
    fuel: equipment.fuel,
    maxFlightSpeed: SITE_MAX_FLIGHT_SPEED,
    ...fields,
  };
}

/** Flee: running (inside the desired range) and safe (beyond it). */
function fleeCases(): SiteCase[] {
  const cases: SiteCase[] = [];
  for (const equipment of SITE_EQUIPMENT) {
    for (const pose of [
      { name: "running", range: 5000 },
      { name: "safe", range: 24000 },
    ]) {
      cases.push(
        makeSiteCase(`${equipment.name}-${pose.name}`, {
          site: "flee",
          ...common(equipment, {
            flightSpeed: 300,
            desiredSpeed: 100,
            range: pose.range,
            targetSpeed: 200,
          }),
          desiredRange: 20000,
        }),
      );
    }
  }
  return cases;
}

/**
 * Fly-from: the frustrated update's first draw picks the injector speed
 * (4752) and its last draw doubles the flight speed (4759); both are then
 * held against twice the target's speed (4765-4769). An unfrustrated update
 * only clamps the desired speed it inherited.
 */
function flyFromCases(): SiteCase[] {
  const cases: SiteCase[] = [];
  const poses = [
    // frustrated, first draw < 0.3: max x factor, no doubling
    {
      name: "burst-slowtarget",
      frustration: 10,
      draws: [0.1, 0.9],
      desiredSpeed: 100,
      targetSpeed: 300,
    },
    {
      name: "burst-fasttarget",
      frustration: 10,
      draws: [0.1, 0.9],
      desiredSpeed: 100,
      targetSpeed: 2000,
    },
    // frustrated, the doubling of 4759 against twice the target's speed
    {
      name: "double-slowtarget",
      frustration: 10,
      draws: [0.9, 0.9, 0.1],
      desiredSpeed: 100,
      targetSpeed: 200,
    },
    {
      name: "double-fasttarget",
      frustration: 10,
      draws: [0.9, 0.9, 0.1],
      desiredSpeed: 100,
      targetSpeed: 400,
    },
    // both draws hit: the doubling overwrites the injector speed
    {
      name: "burst-double",
      frustration: 10,
      draws: [0.1, 0.1],
      desiredSpeed: 100,
      targetSpeed: 2000,
    },
    // calm: the inherited desired speed against twice the target's
    {
      name: "calm-high-slowtarget",
      frustration: 0,
      draws: [],
      desiredSpeed: 1000,
      targetSpeed: 300,
    },
    {
      name: "calm-high-fasttarget",
      frustration: 0,
      draws: [],
      desiredSpeed: 1000,
      targetSpeed: 600,
    },
    {
      name: "calm-low",
      frustration: 0,
      draws: [],
      desiredSpeed: 100,
      targetSpeed: 300,
    },
  ] as const;
  for (const equipment of SITE_EQUIPMENT) {
    for (const pose of poses) {
      cases.push(
        makeSiteCase(`${equipment.name}-${pose.name}`, {
          site: "flyFrom",
          ...common(equipment, {
            flightSpeed: 300,
            desiredSpeed: pose.desiredSpeed,
            range: 5000,
            targetSpeed: pose.targetSpeed,
          }),
          weaponRange: 12500,
          frustration: pose.frustration,
          draws: [...pose.draws],
        }),
      );
    }
  }
  return cases;
}

/** The poses of one site, crossed with every equipment of the grid. */
function acrossEquipment<P extends { readonly name: string }>(
  poses: readonly P[],
  build: (equipment: SiteEquipment, pose: P) => SiteCaseInput,
): SiteCase[] {
  const cases: SiteCase[] = [];
  for (const equipment of SITE_EQUIPMENT) {
    for (const pose of poses) {
      cases.push(
        makeSiteCase(`${equipment.name}-${pose.name}`, build(equipment, pose)),
      );
    }
  }
  return cases;
}

/**
 * Break-off: the injector speed unless it would be more than three times the
 * target's (3902-3907), and a dogfighter's 15 s slowdown only without it
 * (3916-3919).
 */
function breakOffCases(): SiteCase[] {
  const poses = [
    { name: "slowtarget", targetSpeed: 300, accuracy: 0, frustration: 0 },
    { name: "fasttarget", targetSpeed: 1000, accuracy: 0, frustration: 0 },
    {
      name: "dogfighter-tired",
      targetSpeed: 1000,
      accuracy: 7,
      frustration: 15,
    },
  ] as const;
  return acrossEquipment(poses, (equipment, pose) => ({
    site: "breakOff",
    ...common(equipment, {
      flightSpeed: 300,
      desiredSpeed: 100,
      range: 5000,
      targetSpeed: pose.targetSpeed,
    }),
    accuracy: pose.accuracy,
    frustration: pose.frustration,
  }));
}

/** Evasive: the injector speed only against a target faster than it (4003-4008). */
function evasiveCases(): SiteCase[] {
  const poses = [
    { name: "slowtarget", targetSpeed: 300 },
    { name: "fasttarget", targetSpeed: 3000 },
  ] as const;
  return acrossEquipment(poses, (equipment, pose) => ({
    site: "evasive",
    ...common(equipment, {
      flightSpeed: 300,
      desiredSpeed: 100,
      range: 5000,
      targetSpeed: pose.targetSpeed,
    }),
  }));
}

/**
 * Sniper (a beam laser, 15 km): the injector speed only outside its own range
 * and inside the target's (4418-4422); the slow approach of 4425 (a military
 * laser, 30 km) and the bounce inside 15 km (4413-4414) never burn.
 */
function sniperCases(): SiteCase[] {
  const poses = [
    {
      name: "far-outranged",
      range: 22000,
      weaponRange: 15000,
      targetWeaponRange: 30000,
    },
    {
      name: "far-even",
      range: 22000,
      weaponRange: 15000,
      targetWeaponRange: 15000,
    },
    {
      name: "slow",
      range: 18000,
      weaponRange: 30000,
      targetWeaponRange: 30000,
    },
    {
      name: "bounce",
      range: 14000,
      weaponRange: 15000,
      targetWeaponRange: 30000,
    },
  ] as const;
  return acrossEquipment(poses, (equipment, pose) => ({
    site: "sniper",
    ...common(equipment, {
      flightSpeed: 300,
      desiredSpeed: 100,
      range: pose.range,
      targetSpeed: 200,
    }),
    weaponRange: pose.weaponRange,
    targetWeaponRange: pose.targetWeaponRange,
  }));
}

/**
 * Six and twelve (a pulse laser, 12.5 km): the injector approach (4517), the
 * close-quickly range (4486-4490), the ranges widened 21x while burning
 * (4485-4491) and the vector-in that never burns (4522-4526).
 */
function flyToTargetSixCases(): SiteCase[] {
  const poses = [
    {
      name: "far",
      behaviour: "SIX",
      range: 20000,
      flightSpeed: 300,
      distance: 5000,
    },
    {
      name: "slowdown",
      behaviour: "SIX",
      range: 10000,
      flightSpeed: 300,
      distance: 30000,
    },
    {
      name: "closequickly",
      behaviour: "SIX",
      range: 14000,
      flightSpeed: 300,
      distance: 30000,
    },
    {
      name: "burning",
      behaviour: "SIX",
      range: 20000,
      flightSpeed: 1000,
      distance: 5000,
    },
    {
      name: "vectorin",
      behaviour: "SIX",
      range: 20000,
      flightSpeed: 300,
      distance: 500,
    },
    {
      name: "twelve",
      behaviour: "TWELVE",
      range: 10000,
      flightSpeed: 300,
      distance: 5000,
    },
  ] as const;
  return acrossEquipment(poses, (equipment, pose) => ({
    site: "flyToTargetSix",
    ...common(equipment, {
      flightSpeed: pose.flightSpeed,
      desiredSpeed: 100,
      range: pose.range,
      targetSpeed: 200,
    }),
    weaponRange: 12500,
    behaviour: pose.behaviour,
    distance: pose.distance,
    universalId: 101,
  }));
}

/**
 * Fly-to (a pulse laser, 12.5 km, target facing away, accuracy 0): the
 * approach `fmax(maxFlightSpeed, fmin(3 x target, max_available_speed))`
 * (4682), closing quickly on a target that outranges it (4647, 4679-4680),
 * the ranges widened 21x while burning (4646-4652) and the in-range match
 * that never burns.
 */
function flyToTargetCases(): SiteCase[] {
  const poses = [
    {
      name: "approach-slowtarget",
      range: 20000,
      flightSpeed: 300,
      targetSpeed: 100,
      targetWeaponRange: 12500,
    },
    {
      name: "approach-fasttarget",
      range: 20000,
      flightSpeed: 300,
      targetSpeed: 400,
      targetWeaponRange: 12500,
    },
    {
      name: "approach-veryfast",
      range: 20000,
      flightSpeed: 300,
      targetSpeed: 1000,
      targetWeaponRange: 12500,
    },
    {
      name: "outranged",
      range: 20000,
      flightSpeed: 300,
      targetSpeed: 100,
      targetWeaponRange: 15000,
    },
    {
      name: "burning",
      range: 20000,
      flightSpeed: 1000,
      targetSpeed: 100,
      targetWeaponRange: 12500,
    },
    {
      name: "inrange",
      range: 10000,
      flightSpeed: 300,
      targetSpeed: 100,
      targetWeaponRange: 12500,
    },
  ] as const;
  return acrossEquipment(poses, (equipment, pose) => ({
    site: "flyToTarget",
    ...common(equipment, {
      flightSpeed: pose.flightSpeed,
      desiredSpeed: 100,
      range: pose.range,
      targetSpeed: pose.targetSpeed,
    }),
    weaponRange: 12500,
    targetWeaponRange: pose.targetWeaponRange,
    accuracy: 0,
    aspect: -1,
    targetTargetsSelf: false,
  }));
}

/** Intercept, the contrast: `maxFlightSpeed` at most, injectors or not (3821-3826). */
function interceptCases(): SiteCase[] {
  return acrossEquipment([{ name: "chase" }], (equipment) => ({
    site: "intercept",
    ...common(equipment, {
      flightSpeed: 300,
      desiredSpeed: 100,
      range: 5000,
      targetSpeed: 1000,
    }),
    desiredRange: 100,
  }));
}

/** The sites grid, in file order. */
export function siteCases(): SiteCase[] {
  return [
    ...fleeCases(),
    ...flyFromCases(),
    ...breakOffCases(),
    ...evasiveCases(),
    ...sniperCases(),
    ...flyToTargetSixCases(),
    ...flyToTargetCases(),
    ...interceptCases(),
  ];
}

/** The whole sites fixture. */
export function deriveSitesFixture(): SitesFixture {
  return {
    format: SITES_ORACLE_FORMAT,
    pin: INJECTOR_ORACLE_PIN,
    tolerance: SITES_TOLERANCE,
    cases: siteCases(),
  };
}

/** The sites fixture's bytes, one case per line like `thrust.json`. */
export function serializeSitesFixture(fixture: SitesFixture): string {
  const head = [
    "{",
    `  "format": ${JSON.stringify(fixture.format)},`,
    `  "pin": ${JSON.stringify(fixture.pin)},`,
    `  "tolerance": ${JSON.stringify(fixture.tolerance)},`,
    '  "cases": [',
  ];
  const rows = fixture.cases.map(
    (entry, index) =>
      `    ${JSON.stringify(entry)}${index < fixture.cases.length - 1 ? "," : ""}`,
  );
  return [...head, ...rows, "  ]", "}", ""].join("\n");
}
