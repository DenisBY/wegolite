// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shared player pilot (plan 26-14): it flies a session's player through
 * the keyboard input state, as a player would, for the milestone stories
 * (`tests/app/session/milestone.scenario.test.ts`) and for the recorder of the
 * browser journey (plan 26-17).
 *
 * The contract:
 *
 * - One call of `fly` is one quantum of `PILOT_QUANTUM_TICKS` ticks. The held
 *   keys are decided once, at its start, and each tick is one `advanceTicks(1)`
 *   with those keys, so a quantum steps as one `advanceTicks` call would.
 * - It never stops a quantum early and owns no stop condition. The caller's
 *   observer runs after every tick; `fly` returns the keys it held and the
 *   first tick at which the observer answered true.
 * - It holds only the default keys of fire, pitch, roll and speed, and it
 *   writes no game state.
 *
 * A quantum is shorter than the pulse laser's refire, so fire held after a
 * killing shot cannot also destroy the pod the kill leaves.
 *
 * Steering. The ship has no yaw: the pilot rolls the goal into the plane of
 * the pitch and pitches onto it, each key by the sign of the goal's offset in
 * the frame the ship will have at the quantum's end at its present turn
 * rates, outside a dead band. (The offset in the present frame would overshoot:
 * a released key lets a turn run on for up to two seconds.)
 */

import type { SessionState } from "../../src/app/session/context.js";
import type { SimDriver } from "../../src/app/session/sim-driver.js";
import { createBindingMap } from "../../src/input/bindings.js";
import type { InputState } from "../../src/input/keyboard.js";
import { LASER_STATS } from "../../src/sim/combat/constants.js";
import { PLAYER_SCOOP_POSITION } from "../../src/sim/combat/scoop.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import {
  add,
  axisAngle,
  dot,
  length,
  mul,
  rotate,
  rotateInverse,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { DT } from "../../src/sim/time.js";
import type { Entity } from "../../src/sim/world/entity.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import type { World } from "../../src/sim/world/world.js";

/**
 * The ticks the keys stay as they are, one 60 Hz frame; at most the pulse
 * laser's refire, 60. A key held for six ticks turns the ship 7 mrad before it
 * stops, too coarse to hit a fighter at the laser's range.
 */
export const PILOT_QUANTUM_TICKS = 2;

/**
 * The offset, in radians, inside which a pitch or roll key is let go: 12.5 m at
 * the pulse laser's 12.5 km, about a fighter's half height.
 */
export const PILOT_DEADBAND_RAD = 0.001;

/** The offset from the nose, in radians, inside which the pilot fires. */
export const PILOT_FIRE_CONE_RAD = 0.015;

/** The farthest target the pilot fires at: the pulse laser's range. */
export const PILOT_FIRE_RANGE_M = LASER_STATS.EQ_WEAPON_PULSE_LASER.range;

/** Beyond this distance the pilot closes on its target at full speed. */
export const PILOT_CLOSE_RANGE_M = 3_000;

/** The speed the pilot fights at inside `PILOT_CLOSE_RANGE_M`. */
export const PILOT_FIGHT_SPEED_MPS = 100;

/** The most the pilot closes on a pod by, along the nose, in m/s. */
export const PILOT_SCOOP_SPEED_MPS = 100;

/** The difference from the goal's speed inside which a speed key is let go. */
export const PILOT_SPEED_DEADBAND_MPS = 8;

/** What the pilot does in a quantum. */
export type PilotGoal =
  | { readonly kind: "idle" }
  /** Aim at the ship and fire. */
  | { readonly kind: "attack"; readonly id: EntityId }
  /** Bring the scoop onto the pod. */
  | { readonly kind: "approach"; readonly id: EntityId };

/** The session the pilot flies. */
export interface PilotSession {
  readonly ctx: SessionState;
  readonly driver: Pick<SimDriver, "advanceTicks">;
  readonly input: Pick<InputState, "keyDown" | "keyUp">;
}

/** What one quantum did. */
export interface PilotQuantum {
  /** The key codes held through the quantum. */
  readonly keys: readonly string[];
  /** The first tick after which the observer answered true, if any did. */
  readonly observedAt: number | undefined;
}

/** The pilot of one session. */
export interface PlayerPilot {
  /** Fly one quantum towards `goal`, calling `observer` after every tick. */
  fly(goal: PilotGoal, observer?: () => boolean): PilotQuantum;
}

/** A pilot at the keyboard of `session`, holding no key yet. */
export function createPlayerPilot(session: PilotSession): PlayerPilot {
  const { ctx, driver, input } = session;
  let held: readonly string[] = [];
  return {
    fly(goal, observer) {
      const keys = keysFor(ctx, goal);
      for (const code of held) if (!keys.includes(code)) input.keyUp(code);
      for (const code of keys) {
        if (!held.includes(code)) {
          input.keyDown(code, false, { shift: false, textField: false });
        }
      }
      held = keys;
      let observedAt: number | undefined;
      for (let i = 0; i < PILOT_QUANTUM_TICKS; i += 1) {
        const tick = driver.advanceTicks(1);
        if (observer?.() === true) observedAt ??= tick;
      }
      return { keys, observedAt };
    },
  };
}

// Helpers

/** The default code of each key the pilot may hold. */
const KEY = (() => {
  const bindings = createBindingMap();
  const codeOf = (action: keyof typeof bindings): string => {
    const [code] = bindings[action];
    if (code === undefined) throw new Error(`no default key for ${action}`);
    return code;
  };
  return {
    fire: codeOf("fire"),
    noseUp: codeOf("pitchBack"),
    noseDown: codeOf("pitchForward"),
    rollLeft: codeOf("rollLeft"),
    rollRight: codeOf("rollRight"),
    faster: codeOf("speedUp"),
    slower: codeOf("speedDown"),
  };
})();

const FORWARD: Vec3 = vec(0, 0, -1);

/** What a goal asks of the ship now. */
interface Course {
  /** From the point to be brought onto the goal to the goal, in world axes. */
  readonly offset: Vec3;
  readonly speed: number;
  readonly mayFire: boolean;
}

/** The keys to hold for a quantum towards `goal`. */
function keysFor(ctx: SessionState, goal: PilotGoal): readonly string[] {
  const { state, config, worldLifecycle } = ctx.core;
  const world = worldLifecycle?.world;
  if (state === undefined || config === undefined || world === undefined) {
    throw new Error("the pilot's session is not in flight");
  }
  const course = courseFor(state, config.maxSpeed, world, goal);
  if (course === undefined) return [];
  return [
    ...steeringKeys(state, course.offset),
    ...speedKeys(course.speed - state.speed),
    ...(course.mayFire && isInSights(state, course.offset) ? [KEY.fire] : []),
  ];
}

/** The course to `goal`, undefined when it is idle or its entity is gone. */
function courseFor(
  state: FlightState,
  maxSpeed: number,
  world: World,
  goal: PilotGoal,
): Course | undefined {
  if (goal.kind === "idle") return undefined;
  const target = world.store.get(goal.id);
  if (target === undefined || target.dead) return undefined;
  switch (goal.kind) {
    case "attack": {
      const offset = sub(target.position, state.position);
      const far = length(offset) > PILOT_CLOSE_RANGE_M;
      return {
        offset,
        speed: far ? maxSpeed : PILOT_FIGHT_SPEED_MPS,
        mayFire: true,
      };
    }
    case "approach":
      return approachCourse(state, maxSpeed, target);
  }
}

/**
 * The course onto the scoop: the pod's offset from the scoop point, so the pod
 * comes in along the nose below the player's plane, and the pod's own speed
 * along the nose plus `PILOT_SCOOP_SPEED_MPS`.
 */
function approachCourse(
  state: FlightState,
  maxSpeed: number,
  pod: Entity,
): Course {
  const { position, orientation } = state;
  const scoop = add(position, rotate(orientation, PLAYER_SCOOP_POSITION));
  const podSpeed = dot(pod.velocity, rotate(orientation, FORWARD));
  return {
    offset: sub(pod.position, scoop),
    speed: Math.min(Math.max(podSpeed + PILOT_SCOOP_SPEED_MPS, 0), maxSpeed),
    mayFire: false,
  };
}

/** The pitch and roll keys that bring the nose onto `offset`. */
function steeringKeys(state: FlightState, offset: Vec3): readonly string[] {
  const { x, y, z } = offsetAtQuantumEnd(state, offset);
  const distance = length(offset);
  if (distance === 0) return [];
  const keys: string[] = [];
  const above = y >= 0;
  if (Math.abs(x) / distance > PILOT_DEADBAND_RAD) {
    keys.push(x > 0 === above ? KEY.rollRight : KEY.rollLeft);
  }
  // Pitch only once the goal is nearer the pitch plane than the roll plane:
  // pitching at a goal abeam would undo what the roll gains.
  const pitch = Math.abs(Math.atan2(y, -z));
  if (pitch > PILOT_DEADBAND_RAD && Math.abs(y) >= Math.abs(x)) {
    keys.push(above ? KEY.noseUp : KEY.noseDown);
  }
  return keys;
}

/** `offset` in the ship's frame after a quantum at its present turn rates. */
function offsetAtQuantumEnd(state: FlightState, offset: Vec3): Vec3 {
  const seconds = PILOT_QUANTUM_TICKS * DT;
  const roll = axisAngle(0, 0, 1, -state.rollRate * seconds);
  const pitch = axisAngle(1, 0, 0, state.pitchRate * seconds);
  return rotateInverse(mul(mul(state.orientation, roll), pitch), offset);
}

/** The speed key for a speed `shortfall` metres per second below the goal's. */
function speedKeys(shortfall: number): readonly string[] {
  if (shortfall > PILOT_SPEED_DEADBAND_MPS) return [KEY.faster];
  return shortfall < -PILOT_SPEED_DEADBAND_MPS ? [KEY.slower] : [];
}

/** Whether a goal at `offset` is in range and close enough to the nose. */
function isInSights(state: FlightState, offset: Vec3): boolean {
  const distance = length(offset);
  if (distance > PILOT_FIRE_RANGE_M) return false;
  const local = rotateInverse(state.orientation, offset);
  const off = Math.atan2(Math.hypot(local.x, local.y), -local.z);
  return off <= PILOT_FIRE_CONE_RAD;
}
