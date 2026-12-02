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
 */

import {
  AFTERBURNER_SPEED_FACTOR,
  F64,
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
  type InjectorCase,
  type InjectorCaseExpected,
  type InjectorCaseInput,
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
 * The case inputs, in file order. Cases whose ramp takes the afterburner
 * factor of `increase_flight_speed:` (7408-7409) are left out until the
 * reference transliterates it.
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
            if (branchesOf(input).afterburnerFactor) continue;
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
