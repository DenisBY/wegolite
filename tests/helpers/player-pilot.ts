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
 * Steering. The ship has no yaw, so the pilot works out the turn that brings
 * its nose onto the goal and keeps it there: the turn of the line of sight,
 * which an evading goal sets, plus the aim error over `PILOT_AIM_SECONDS`. It
 * rolls that turn into the pitch plane and pitches at its rate. Each quantum
 * it holds the key (or none) whose turn rate at the quantum's end is nearest
 * the wanted one, and keeps the last quantum's key on a near tie.
 */

import type { SessionState } from "../../src/app/session/context.js";
import type { SimDriver } from "../../src/app/session/sim-driver.js";
import { createBindingMap } from "../../src/input/bindings.js";
import type { InputState } from "../../src/input/keyboard.js";
import { LASER_STATS } from "../../src/sim/combat/constants.js";
import { PLAYER_SCOOP_POSITION } from "../../src/sim/combat/scoop.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import { slew } from "../../src/sim/flight/attitude.js";
import type { FlightConfig } from "../../src/sim/flight/config.js";
import {
  add,
  axisAngle,
  clamp,
  cross,
  dot,
  length,
  lengthSquared,
  mul,
  rotate,
  rotateInverse,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import { DT } from "../../src/sim/time.js";
import { playerVelocity, shipVelocity } from "../../src/sim/world/drift.js";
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
 * The offset, in radians, that the pilot does not steer out: 12.5 m at the
 * pulse laser's 12.5 km, about a fighter's half height. A key already held is
 * let go at half of it, so that the keys do not flicker at its edge.
 */
export const PILOT_DEADBAND_RAD = 0.001;

/**
 * The time in which the pilot means to steer out an aim error: three quanta.
 * One quantum's tap of a pitch key, 0.033 rad/s, takes two more to damp out, so
 * a shorter time would answer a turn that is still under way.
 */
export const PILOT_AIM_SECONDS = 0.05;

/**
 * The roll, in radians, that has to be done before the pilot pitches. Pitching
 * at a goal still to one side undoes what the roll gains; from here at most a
 * third of the turn is to the side, and the roll's 2 rad/s take it out.
 */
export const PILOT_ROLL_FIRST_RAD = 0.3;

/**
 * The most the goal may be off the nose, in radians, when the pilot fires. It
 * also has to be inside the goal's own angular radius, which is less for a
 * fighter beyond 2 km.
 */
export const PILOT_FIRE_CONE_RAD = 0.015;

/** The farthest target the pilot fires at: the pulse laser's range. */
export const PILOT_FIRE_RANGE_M = LASER_STATS.EQ_WEAPON_PULSE_LASER.range;

/**
 * Beyond this distance the pilot closes on its target at full speed; inside it
 * flies at the target's speed along its nose, so a fleeing target gains nothing
 * and is not overrun: the player's 350 m/s take 2.2 s to brake off.
 */
export const PILOT_CLOSE_RANGE_M = 1_000;

/** The most the pilot closes on a pod by, along the nose, in m/s. */
export const PILOT_SCOOP_SPEED_MPS = 100;

/**
 * The difference from the goal's speed inside which a speed key is let go: just
 * over half of the 2.7 m/s one quantum of it changes. More would keep the ship
 * from its full speed.
 */
export const PILOT_SPEED_DEADBAND_MPS = 1.4;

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
      const keys = keysFor(ctx, goal, held);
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

const QUANTUM_SECONDS = PILOT_QUANTUM_TICKS * DT;

/** What a goal asks of the ship now. */
interface Course {
  /** From the point to be brought onto the goal to the goal, in world axes. */
  readonly offset: Vec3;
  /** From the ship to the goal, in world axes. */
  readonly fromShip: Vec3;
  /**
   * How far the goal may stay to the side, in metres. Near the nose a roll
   * hardly moves the goal, and waiting for it would stop the pitch.
   */
  readonly sideSlack: number;
  /** The goal's velocity past the player, in world axes. */
  readonly drift: Vec3;
  readonly speed: number;
  /** The goal's radius when it is to be fired at. */
  readonly fireAt?: number;
}

/** The keys to hold for a quantum towards `goal`, `held` the last one's. */
function keysFor(
  ctx: SessionState,
  goal: PilotGoal,
  held: readonly string[],
): readonly string[] {
  const { state, config, worldLifecycle } = ctx.core;
  const world = worldLifecycle?.world;
  if (state === undefined || config === undefined || world === undefined) {
    throw new Error("the pilot's session is not in flight");
  }
  const course = courseFor(state, config.maxSpeed, world, goal);
  if (course === undefined) return [];
  return [
    ...steeringKeys(state, config, course, held),
    ...speedKeys(course.speed - state.speed),
    ...(isInSights(state, course) ? [KEY.fire] : []),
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
      const velocity = shipVelocity(target);
      const along = dot(velocity, rotate(state.orientation, FORWARD));
      const far = length(offset) > PILOT_CLOSE_RANGE_M;
      return {
        offset,
        fromShip: offset,
        sideSlack: 0,
        drift: sub(velocity, playerVelocity(state)),
        speed: far ? maxSpeed : clamp(along, 0, maxSpeed),
        fireAt: target.radius,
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
    fromShip: sub(pod.position, position),
    sideSlack: pod.radius,
    drift: sub(pod.velocity, playerVelocity(state)),
    speed: clamp(podSpeed + PILOT_SCOOP_SPEED_MPS, 0, maxSpeed),
  };
}

/** The pitch and roll keys that bring the nose onto `course` and keep it on. */
function steeringKeys(
  state: FlightState,
  config: FlightConfig,
  course: Course,
  held: readonly string[],
): readonly string[] {
  const turn = turnOnto(state, course);
  // The ship rolls about its nose, not about the scoop below it: a roll
  // measured from the scoop would swing the scoop round and never end.
  const fromNose = turnOnto(state, { ...course, offset: course.fromShip });
  const pitchHeld = heldWay(held, KEY.noseUp, KEY.noseDown);
  const rollHeld = heldWay(held, KEY.rollRight, KEY.rollLeft);
  const sideBand = Math.atan2(course.sideSlack, length(course.fromShip));
  const rollTo = isWorthTurning(fromNose.left, rollHeld, sideBand)
    ? rollAngle(fromNose, rollHeld)
    : 0;
  const isRolledOn = Math.abs(rollTo) <= PILOT_ROLL_FIRST_RAD;
  const pitch = wayTo(
    isRolledOn && isWorthTurning(turn.up, pitchHeld) ? turn.up : 0,
    { rate: state.pitchRate, max: config.maxPitch, accel: config.pitchAccel },
    config.damping,
    pitchHeld,
  );
  const roll = wayTo(
    rollTo / PILOT_AIM_SECONDS,
    { rate: state.rollRate, max: config.maxRoll, accel: config.rollAccel },
    config.damping,
    rollHeld,
  );
  return [
    ...(roll === 0 ? [] : [roll > 0 ? KEY.rollRight : KEY.rollLeft]),
    ...(pitch === 0 ? [] : [pitch > 0 ? KEY.noseUp : KEY.noseDown]),
  ];
}

/** Which way a pair of opposite keys turns the ship, 0 with neither held. */
type Way = -1 | 0 | 1;

function heldWay(held: readonly string[], plus: string, minus: string): Way {
  if (held.includes(plus)) return 1;
  return held.includes(minus) ? -1 : 0;
}

/** A turn of the nose in the ship's own frame, in radians per second. */
interface Turn {
  readonly up: number;
  readonly left: number;
}

/** The turn that the goal of `course` asks for at the quantum's end. */
function turnOnto(state: FlightState, { offset, drift }: Course): Turn {
  const then = add(offset, scale(drift, QUANTUM_SECONDS));
  const orientation = orientationAtQuantumEnd(state);
  // The line of sight's own turn, seen in the ship's frame.
  const sight = rotateInverse(
    orientation,
    scale(cross(then, drift), 1 / Math.max(lengthSquared(then), 1)),
  );
  // The aim error: the angle off the nose, about the axis the nose turns on.
  const { x, y, z } = rotateInverse(orientation, then);
  const aside = Math.hypot(x, y);
  const perMetre =
    aside === 0 ? 0 : Math.atan2(aside, -z) / aside / PILOT_AIM_SECONDS;
  return { up: sight.x + y * perMetre, left: sight.y - x * perMetre };
}

/** The ship's orientation after a quantum at its present turn rates. */
function orientationAtQuantumEnd(state: FlightState): Quat {
  const roll = axisAngle(0, 0, 1, -state.rollRate * QUANTUM_SECONDS);
  const pitch = axisAngle(1, 0, 0, state.pitchRate * QUANTUM_SECONDS);
  return mul(mul(state.orientation, roll), pitch);
}

/** Whether a turn is outside the dead band, half as wide for a held key. */
function isWorthTurning(turn: number, held: Way, least = 0): boolean {
  const full = Math.max(PILOT_DEADBAND_RAD, least);
  const band = held === 0 ? full : full / 2;
  return Math.abs(turn) * PILOT_AIM_SECONDS > band;
}

/**
 * The roll to the right, at most a quarter turn, that leaves `turn` to the
 * pitch, up or down. Near a quarter turn either way round will do, so the ship
 * goes on the way it is rolling.
 */
function rollAngle(turn: Turn, held: Way): number {
  const angle =
    turn.up >= 0
      ? -Math.atan2(turn.left, turn.up)
      : -Math.atan2(-turn.left, -turn.up);
  const isTie = Math.abs(angle) > ROLL_TIE_RAD && angle * held < 0;
  return isTie ? angle + held * Math.PI : angle;
}

/** A roll within a tenth of a turn of the quarter turn is a tie. */
const ROLL_TIE_RAD = 0.3 * Math.PI;

/** One axis of the ship's turn. */
interface Axis {
  readonly rate: number;
  readonly max: number;
  readonly accel: number;
}

/**
 * The way to hold an axis' keys for a quantum so that its rate ends nearest
 * `wanted`. The way held before wins unless another is nearer by half of what
 * a quantum's press changes.
 */
function wayTo(wanted: number, axis: Axis, damping: number, held: Way): Way {
  const missOf = (way: Way): number => {
    let { rate } = axis;
    for (let i = 0; i < PILOT_QUANTUM_TICKS; i += 1) {
      rate = slew(rate, way * axis.max, axis.accel, damping, DT);
    }
    return Math.abs(rate - clamp(wanted, -axis.max, axis.max));
  };
  const ways: readonly Way[] = [0, 1, -1];
  const best = ways.reduce((a, b) => (missOf(b) < missOf(a) ? b : a));
  const isNearTie =
    missOf(held) - missOf(best) <= (axis.accel * QUANTUM_SECONDS) / 2;
  return isNearTie ? held : best;
}

/** The speed key for a speed `shortfall` metres per second below the goal's. */
function speedKeys(shortfall: number): readonly string[] {
  if (shortfall > PILOT_SPEED_DEADBAND_MPS) return [KEY.faster];
  return shortfall < -PILOT_SPEED_DEADBAND_MPS ? [KEY.slower] : [];
}

/** Whether the goal of `course` is to be fired at, in range and in the sights. */
function isInSights(state: FlightState, { offset, fireAt }: Course): boolean {
  const distance = length(offset);
  if (fireAt === undefined || distance > PILOT_FIRE_RANGE_M) return false;
  const local = rotateInverse(state.orientation, offset);
  const off = Math.atan2(Math.hypot(local.x, local.y), -local.z);
  return off <= Math.min(PILOT_FIRE_CONE_RAD, Math.atan2(fireAt, distance));
}
