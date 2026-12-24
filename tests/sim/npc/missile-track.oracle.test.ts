// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile tracker against missiles recorded in Oolite (Phase 35, AI-06,
 * plan 35-04): 200 single steps, each from its own recorded state, and six
 * whole flights, each from its first homing frame.
 *
 * One step here is one step of a missile in the world, at the recorded frame
 * time: `steerShip` (the intercept behaviour, then the attitude step and the
 * thrust step), then the drift pass. The target is not simulated: each step
 * gets the sample that the fixture names for it. The tolerances were committed
 * with the fixtures, before the tracker (`tests/helpers/missile-fixtures.ts`).
 */

import { describe, expect, it } from "vitest";

import {
  axisAngle,
  cross,
  dot,
  length,
  mul,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  rotateInverse,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { steerShip } from "../../../src/sim/npc/dispatch.js";
import { statsFor } from "../../../src/sim/npc/stats.js";
import { stepShipDrift } from "../../../src/sim/world/drift.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import type { BodyView, WorldView } from "../../../src/sim/world/view.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import {
  MISSILE_FREE_RUN_TOLERANCE_M,
  MISSILE_STEP_TOLERANCE_M,
  MISSILE_STEP_TOLERANCE_RAD,
  missileFlights,
  missileSteps,
} from "../../helpers/missile-fixtures.js";
import type {
  RecordedMissile,
  RecordedTarget,
} from "../../helpers/missile-fixtures.js";
import { missileWorld } from "../../helpers/missile-scenario.js";
import { createSyntheticView } from "./oracle-runner.js";

const FORWARD = vec(0, 0, -1);
const UP = vec(0, 1, 0);

describe("one step from each recorded state", () => {
  const steps = missileSteps();

  it("has 200 recorded pairs to compare", () => {
    expect(steps).toHaveLength(200);
  });

  it("lands on the recorded next state, position and attitude", () => {
    const misses = steps.flatMap((step, index) => {
      const flight = resume(step.before, step.accuracy);
      flyStep(flight, step.target, step.dt);
      const { position, orientation } = flight.missile;
      const metres = length(sub(position, step.after.position));
      const forward = angle(rotate(orientation, FORWARD), step.after.forward);
      const up = angle(rotate(orientation, UP), step.after.up);
      return metres <= MISSILE_STEP_TOLERANCE_M &&
        forward <= MISSILE_STEP_TOLERANCE_RAD &&
        up <= MISSILE_STEP_TOLERANCE_RAD
        ? []
        : [{ index, metres, forward, up }];
    });

    expect(misses).toEqual([]);
  });
});

describe("a whole flight from its first homing frame", () => {
  const flights = missileFlights();

  it("has six recorded flights to compare", () => {
    expect(flights).toHaveLength(6);
  });

  it.each(flights)("$name stays on Oolite's path", (recorded) => {
    const flight = resume(recorded.start, recorded.accuracy);
    let compared = 0;
    const misses: { step: number; metres: number }[] = [];

    recorded.steps.forEach((step, index) => {
      flyStep(flight, step.target, step.dt);
      if (step.missile === undefined) return;
      compared += 1;
      const metres = length(
        sub(flight.missile.position, step.missile.position),
      );
      if (!(metres <= MISSILE_FREE_RUN_TOLERANCE_M)) {
        misses.push({ step: index + 1, metres });
      }
    });

    expect(compared).toBe(Math.floor(recorded.steps.length / 10));
    expect(misses).toEqual([]);
  });

  it("covers the drift pass: salvo5 starts to steer with launch drift, which is gone by its 20th step", () => {
    const salvo = flights.find((flight) => flight.name === "salvo5");
    if (salvo === undefined) throw new Error("no flight salvo5");
    expect(length(salvo.start.drift)).toBeGreaterThan(100);

    const flight = resume(salvo.start, salvo.accuracy);
    for (const [index, step] of salvo.steps.slice(0, 20).entries()) {
      flyStep(flight, step.target, step.dt);
      if (index !== 9 && index !== 19) continue;
      if (step.missile === undefined) throw new Error("no recorded pose");
      expect(
        length(sub(flight.missile.position, step.missile.position)),
      ).toBeLessThanOrEqual(MISSILE_FREE_RUN_TOLERANCE_M);
    }

    expect(length(flight.missile.velocity)).toBe(0);
  });
});

describe("the recorded targets", () => {
  it("fly along their noses when they move, so the replay may take a nose from the velocity", () => {
    const targets = [
      ...missileFlights().flatMap((flight) => flight.steps),
      ...missileSteps(),
    ].map((step) => step.target);
    const moving = targets.filter((target) => length(target.velocity) > 0);

    expect(moving.length).toBeGreaterThan(200);
    const largest = moving.reduce(
      (most, { velocity, forward }) =>
        Math.max(most, angle(normalizeVec(velocity), forward)),
      0,
    );
    expect(largest).toBeLessThan(1e-6); // the last printed decimal
  });
});

// Helpers

const NPC_FLIGHT = missileWorld().options.npcFlight ?? [];
const TARGET_ID = 9_999;

interface Flight {
  readonly world: World;
  readonly missile: Entity;
}

/** The missile in the recorded state, on its way to the target. */
function resume(state: RecordedMissile, accuracy: number): Flight {
  const world = createWorld(1);
  const result = spawnEntity(
    world,
    {
      kind: "missile",
      specKey: "missile",
      scanClass: "CLASS_MISSILE",
      position: state.position,
      orientation: orientationOf(state.forward, state.up),
      velocity: state.drift,
      speed: state.flightSpeed,
      radius: 10,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const missile = result.entity;
  missile.nav.behaviour = "INTERCEPT_TARGET";
  missile.nav.targetId = TARGET_ID;
  missile.steer.accuracy = accuracy;
  missile.steer.flightRoll = state.rollRate;
  missile.steer.flightPitch = state.pitchRate;
  return { world, missile };
}

/** One step of the missile, in the order of the world step. */
function flyStep(
  { world, missile }: Flight,
  target: RecordedTarget,
  dt: number,
): void {
  steerShip(missile, {
    view: viewOf(missile, target),
    stats: statsFor(NPC_FLIGHT, missile.specKey),
    dt,
    draw: () => {
      throw new Error("a missile that homes draws nothing");
    },
    emit: () => undefined,
  });
  stepShipDrift(world, dt, { flight: NPC_FLIGHT });
}

/**
 * The missile and the recorded target. A target that moves gets its nose from
 * its velocity: these fly along their noses, and the recorded velocity is the
 * finer print of that direction (250 m/s to five decimals, against a unit
 * vector to six). `cross5` needs it. Its target crosses the missile's nose at a
 * right angle, so the sign of a cosine of -0.0000001 decides whether the missile
 * leads it; the printed nose has a cosine of 0 there, and the rounding of a
 * quaternion would decide instead.
 */
function viewOf(missile: Entity, target: RecordedTarget): WorldView {
  const view = createSyntheticView([], missile, 1);
  const speed = length(target.velocity);
  const nose = speed > 0 ? normalizeVec(target.velocity) : target.forward;
  const body: BodyView = {
    id: TARGET_ID,
    kind: "ship",
    scanClass: "CLASS_NEUTRAL",
    position: target.position,
    orientation: quatFromUnitVectors(FORWARD, nose),
    speed,
    totalSpeed: speed,
    velocity: target.velocity,
    radius: 50,
  };
  return { ...view, body: (id) => (id === TARGET_ID ? body : view.body(id)) };
}

/** The attitude with this nose and roof: yaw, then pitch, then roll. */
function orientationOf(forward: Vec3, up: Vec3): Quat {
  const yaw = Math.atan2(-forward.x, -forward.z);
  const pitch = Math.atan2(forward.y, Math.hypot(forward.x, forward.z));
  const level = mul(axisAngle(0, 1, 0, yaw), axisAngle(1, 0, 0, pitch));
  const roof = rotateInverse(level, up);
  return mul(level, axisAngle(0, 0, 1, Math.atan2(-roof.x, roof.y)));
}

/** The angle between two directions, exact for a small one. */
function angle(a: Vec3, b: Vec3): number {
  return Math.atan2(length(cross(a, b)), dot(a, b));
}
