// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `behaviour_flee_target:` (AI-01, plan 14-13; `ShipEntity.m:4840-4901`): fly
 * away from the primary target at full speed while it is within the desired
 * range, steering by `trackPrimaryTarget:retreat:YES` with the jink offset.
 * "Full speed" is `max_available_speed` (4842-4850, 4857): a ship that can burn
 * (`canBurn`, fuel injectors and fuel) flees at its injector speed, any other
 * ship at `maxFlightSpeed` (CBT-20, plan 23-09).
 *
 * Scope cuts, each recorded for plan 14-19:
 *  - no missile, cascade-mine or turret-fire branches (4883-4896; no cascade
 *    mines in v2.2). The `fireMainWeapon:` call at 4890-4892 is guarded by
 *    `[forward_weapon_type isTurretLaser]` and needs a turret laser, which no
 *    compiled record carries, so it is unreachable and stays unported even for
 *    a pilot that opted in to fire (Phase 17, D-06);
 *  - `REACHED_SAFETY` (4855) is a plist-only AI message with no consumer and is
 *    not posted: a scripted pilot reads the range through the view instead.
 *
 * `range == 0` counts as safety exactly, as in Oolite (a ship with no target
 * has range 0, and so does one whose radii exactly touch); a negative range
 * (overlapping radii) is not safety, so the ship still flees.
 *
 * `frustration` and `successFactor` are GLfloat in Oolite: every write is
 * `Math.fround`, so the 15 s report fires on the oracle's tick (1801).
 */

import type { Entity } from "../../world/entity.js";
import { avoidCollision, hasProximityAlertIgnoringTarget } from "../avoid.js";
import {
  COMBAT_AI_ISNT_AWFUL,
  FLEE_FRUSTRATION_LIMIT,
  FLEE_FRUSTRATION_RELIEF,
} from "../constants.js";
import type { SteerContext } from "../dispatch.js";
import { maxAvailableSpeed } from "../flight.js";
import {
  noteLostTargetAndGoIdle,
  rangeToPrimaryTarget,
  targetBody,
} from "../target.js";
import { noteFrustration, trackPrimaryTarget } from "../track.js";

export function behaviourFleeTarget(entity: Entity, ctx: SteerContext): void {
  const steer = entity.steer;
  const nav = entity.nav;
  const range = rangeToPrimaryTarget(entity, ctx);
  if (targetBody(entity, ctx.view) === undefined) {
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }

  const lastRange = steer.successFactor;
  steer.successFactor = Math.fround(range);

  // `range > desired_range || range == 0` posts REACHED_SAFETY (plist-only, not
  // posted); otherwise the ship runs at the available speed (4857).
  if (!(range > nav.desiredRange || range === 0)) {
    nav.desiredSpeed = maxAvailableSpeed(entity, ctx.stats);
  }

  if (range > lastRange) {
    // improvement
    steer.frustration = Math.fround(
      steer.frustration - FLEE_FRUSTRATION_RELIEF * ctx.dt,
    );
    if (steer.frustration < 0) steer.frustration = 0;
  } else {
    steer.frustration = Math.fround(steer.frustration + ctx.dt);
    if (steer.frustration > FLEE_FRUSTRATION_LIMIT) {
      // 15 s of frustration
      noteFrustration(ctx);
      steer.frustration = 0;
    }
  }

  trackPrimaryTarget(entity, ctx, true);

  // remember to look where you're going?
  if (
    steer.accuracy >= COMBAT_AI_ISNT_AWFUL &&
    hasProximityAlertIgnoringTarget(entity, ctx, true)
  ) {
    avoidCollision(entity, ctx); // 4898-4899
  }
}
