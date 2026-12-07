// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The BEHAVIOUR_COLLECT_TARGET half of `behaviour_intercept_target:` (AI-12,
 * plan 24-14; `ShipEntity.m:3827-3882`): fly at a drifting pod, slowing down in
 * time to scoop it. `./intercept.ts` is the other half.
 *
 * No behaviour id routes here yet: plan 24-15 registers it with the salvage AI
 * and adds the `CARGO_NOT_CARGO` term of the first exit (3832).
 *
 * `frustration` and `successFactor` are GLfloat in Oolite: every write is
 * `Math.fround` (the steering contract of plan 14-09).
 */

import type { Entity } from "../../world/entity.js";
import { avoidCollision, hasProximityAlertIgnoringTarget } from "../avoid.js";
import {
  COLLECT_FRUSTRATION_LIMIT,
  COLLECT_FRUSTRATION_RATE,
  COLLECT_FRUSTRATION_REPEAT,
  COLLECT_RANGE_FACTOR,
  COLLECT_SLOWDOWN,
  COLLECT_SPEED_CUT,
  COLLECT_TURN_SPEED_COEFFICIENT,
  SHIP_THRUST_FACTOR,
} from "../constants.js";
import type { SteerContext } from "../dispatch.js";
import {
  noteLostTargetAndGoIdle,
  rangeToPrimaryTarget,
  targetBody,
} from "../target.js";
import {
  noteFrustration,
  rangeToDestination,
  trackDestination,
} from "../track.js";

export function behaviourCollectTarget(
  entity: Entity,
  ctx: SteerContext,
): void {
  const { nav, steer, speed: flightSpeed } = entity;
  const { maxFlightSpeed, maxFlightPitch, maxFlightRoll, thrust } = ctx.stats;
  const range = rangeToPrimaryTarget(entity, ctx); // 3819
  const target = targetBody(entity, ctx.view);
  if (target?.scanClass !== "CLASS_CARGO") {
    noteLostTargetAndGoIdle(entity, ctx); // 3832-3835
    return;
  }

  const targetSpeed = target.totalSpeed; // 3836
  // At equal speeds this is +Infinity, and negative for a slower ship (3837).
  const eta = range / (flightSpeed - targetSpeed);
  const lastDistance = steer.successFactor; // 3838-3839
  // Before the destination moves to the pod, so this is the distance to where
  // the pod was on the last update (3840-3841).
  const distance = rangeToDestination(entity);
  steer.successFactor = Math.fround(distance);

  // more thrust implies better slowing (3843)
  const slowdownTime = COLLECT_SLOWDOWN / (thrust * SHIP_THRUST_FACTOR);
  // faster turning implies higher speeds (3844)
  const minTurnSpeedFactor =
    COLLECT_TURN_SPEED_COEFFICIENT * maxFlightPitch * maxFlightRoll;
  nav.desiredSpeed =
    eta < slowdownTime && flightSpeed > maxFlightSpeed * minTurnSpeedFactor
      ? flightSpeed * COLLECT_SPEED_CUT
      : maxFlightSpeed; // 3846-3849

  if (nav.desiredSpeed < targetSpeed) {
    nav.desiredSpeed += targetSpeed; // 3851-3852
    if (targetSpeed > maxFlightSpeed) {
      noteLostTargetAndGoIdle(entity, ctx); // 3853-3856
      return;
    }
  }
  if (nav.desiredSpeed > maxFlightSpeed) {
    nav.desiredSpeed = maxFlightSpeed; // never use injectors for scooping (3858-3860)
  }

  nav.destination = target.position; // 3862-3864
  nav.desiredRange = COLLECT_RANGE_FACTOR * target.radius;
  trackDestination(entity, ctx, false);

  if (distance < lastDistance) {
    steer.frustration = Math.fround(steer.frustration - ctx.dt); // 3867-3871
    if (steer.frustration < 0) steer.frustration = 0;
  } else {
    steer.frustration = Math.fround(
      steer.frustration + ctx.dt * COLLECT_FRUSTRATION_RATE,
    ); // 3873
    if (steer.frustration > COLLECT_FRUSTRATION_LIMIT) {
      noteFrustration(ctx); // 3874-3878
      steer.frustration = Math.fround(
        steer.frustration - COLLECT_FRUSTRATION_REPEAT,
      );
    }
  }

  if (hasProximityAlertIgnoringTarget(entity, ctx, true)) {
    avoidCollision(entity, ctx); // 3881-3882
  }
}
