// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `missileTrackPrimaryTarget:` (Phase 35, AI-06, plan 35-04;
 * `ShipEntity.m:9356-9448`): how a missile steers at its target. It rolls and
 * pitches at the same time, each stick in proportion to how far the target
 * stands to that side, and it aims ahead of a target that flies the same way.
 * An ordinary ship steers by `trackPrimaryTarget` (`./track.ts`), which calls
 * this for a missile.
 *
 * Frame. Oolite's world has z negated, which leaves every dot product the same
 * number. The one literal vector, the guard for a target at the missile's own
 * position (9400), is (0, 0, -1) here.
 *
 * Like the other trackers it sets the sticks and the rates only: the attitude
 * step and the thrust step are `steerShip`'s.
 */

import {
  add,
  clamp,
  dot,
  length,
  moveToward,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../math.js";
import type { Entity } from "../world/entity.js";
import type { BodyView } from "../world/view.js";
import type { SteerContext } from "./dispatch.js";
import { applySticks } from "./flight.js";

const LOCAL_RIGHT = vec(1, 0, 0);
const LOCAL_UP = vec(0, 1, 0);
const LOCAL_FORWARD = vec(0, 0, -1);

/** `relPos.z = 1.0` (9400), a world vector. */
const ZERO_GUARD = vec(0, 0, -1);

/** Below this total speed, in m/s, a missile does not lead its target (9383). */
const LEAD_MIN_SPEED = 0.01;

/** The accuracy that leads a target by its full velocity (9391-9393). */
const FULL_LEAD_ACCURACY = 10;

/** `pitch_tolerance = 0.01 * (85.0f + accuracy)` (1136). */
const PITCH_TOLERANCE_FACTOR = 0.01;
const PITCH_TOLERANCE_BASE = 85;

/** Both turn rates lose this much per second, in rad/s (9366). */
const RATE_DAMPING = 0.5;

/**
 * Set the missile's sticks toward `target`, apply them and return the fraction
 * of its full speed it should fly at, 0 to 1: the cosine of the angle to the
 * aim point, 0 for one abeam or astern.
 */
export function trackMissileTarget(
  entity: Entity,
  ctx: SteerContext,
  target: BodyView,
): number {
  const { steer, orientation } = entity;
  const { maxFlightRoll, maxFlightPitch } = ctx.stats;
  const forward = rotate(orientation, LOCAL_FORWARD);

  // the target's true position (9372), not the delayed aim point of a pilot
  let relPos = sub(target.position, entity.position);

  // lead a target that flies the same way (9377-9395); `[self speed]` is the
  // magnitude of the total velocity, drift included (`Entity.m:713-716`)
  const missileSpeed = length(
    add(entity.velocity, scale(forward, entity.speed)),
  );
  if (
    missileSpeed > LEAD_MIN_SPEED &&
    steer.accuracy > 0 &&
    dot(rotate(target.orientation, LOCAL_FORWARD), forward) > 0
  ) {
    const lead =
      (length(relPos) / missileSpeed) * (steer.accuracy / FULL_LEAD_ACCURACY);
    relPos = add(relPos, scale(target.velocity, lead));
  }

  // the direction to the aim point (9397-9400); `length` is 0 for a vector too
  // short to have one
  const toAim = length(relPos) > 0 ? normalizeVec(relPos) : ZERO_GUARD;
  const dRight = dot(toAim, rotate(orientation, LOCAL_RIGHT)); // 9402
  const dUp = dot(toAim, rotate(orientation, LOCAL_UP)); // 9403
  const dForward = dot(toAim, forward); // 9404

  // `pitching_over` is no state here: 9410-9411 clear it on every call, because
  // the pitch stick has just been set to 0 (9369)
  const pitchTolerance =
    PITCH_TOLERANCE_FACTOR * (PITCH_TOLERANCE_BASE + steer.accuracy);
  if (dForward < -pitchTolerance) {
    // astern: pitch over at full rate, by the upper side when level (9413-9418)
    steer.stickPitch = dUp >= 0 ? -maxFlightPitch : maxFlightPitch;
    steer.stickRoll = 0; // 9408
  } else {
    steer.stickPitch = -maxFlightPitch * dUp; // 9424
    steer.stickRoll = -maxFlightRoll * dRight; // 9425
  }

  // damping (9431-9438), then the sticks (9440)
  const damping = RATE_DAMPING * ctx.dt;
  steer.flightRoll = moveToward(steer.flightRoll, 0, damping);
  steer.flightPitch = moveToward(steer.flightPitch, 0, damping);
  applySticks(entity, ctx.dt);

  // 9445-9447; the upper bound only takes off a rounding error
  return clamp(dForward, 0, 1);
}
