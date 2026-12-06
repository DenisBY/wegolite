// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `behaviour_close_with_target:` (Phase 23.1, plan 23.1-16, CBT-19;
 * `ShipEntity.m:4369-4395`): close on the target with one twelve update per
 * call, whose frustration is ignored, until the target is in weapon range or
 * five seconds pass, then hand back to the dispatcher.
 *
 * Running defense enters it (4811-4817, `./running-defense.ts`).
 *
 * Oolite's proximity quirk is kept (4372-4375): with a proximity alert on the
 * primary target it sets ATTACK_FLY_TO_TARGET and then still runs one fly-from
 * update in the same call.
 *
 * The weapon range of the 4390 test (R6-M1). Six and twelve run inside the call
 * (4387) and read the loaded weapon's range before their own forward attempt
 * (`loadedWeaponRange`, 4486-4491). That attempt, `fireMainWeapon:` at 4575,
 * sets the forward facing and reloads the `weaponRange` ivar from
 * `forward_weapon_type` before any refusal (10013-10014), so 4390 reads the
 * forward type's range. Wegolite's `ctx.fire` only queues the attempt and the
 * drain writes `loadedFacing` later (plan 23.1-04), so the loaded range would
 * still answer the aft weapon on the first update after running defense: 4390
 * reads `weaponTypeRange(entity, ctx.stats, "fore")` instead (0 for no forward
 * weapon, as Oolite's reload of a nil type gives).
 */

import type { Entity } from "../../world/entity.js";
import { avoidCollision, proximityAlertBody } from "../avoid.js";
import { COMBAT_IN_RANGE_FACTOR } from "../constants.js";
import type { SteerContext } from "../dispatch.js";
import {
  canStillTrackPrimaryTarget,
  noteLostTargetAndGoIdle,
  rangeToPrimaryTarget,
  targetBody,
} from "../target.js";
import {
  behaviourAttackFlyFromTarget,
  behaviourFlyToTargetSix,
} from "./attack-close.js";
import { weaponTypeRange } from "./attack.js";

/** The seconds of closing after which the dispatcher decides again (4390). */
const CLOSE_WITH_FRUSTRATION_LIMIT = 5;

/** `behaviour_close_with_target:` (`ShipEntity.m:4369-4395`). */
export function behaviourCloseWithTarget(
  entity: Entity,
  ctx: SteerContext,
): void {
  const steer = entity.steer;
  const nav = entity.nav;
  const range = rangeToPrimaryTarget(entity, ctx); // 4371

  // 4372-4380
  const alert = proximityAlertBody(entity, ctx);
  if (alert !== undefined) {
    if (alert.id === targetBody(entity, ctx.view)?.id) {
      nav.behaviour = "ATTACK_FLY_TO_TARGET"; // this behaviour will handle proximity_alert.
      behaviourAttackFlyFromTarget(entity, ctx); // do it now.
    } else {
      avoidCollision(entity, ctx);
    }
    return;
  }
  // 4381-4384
  if (!canStillTrackPrimaryTarget(entity, ctx)) {
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }

  nav.behaviour = "ATTACK_FLY_TO_TARGET_TWELVE"; // 4385
  const savedFrustration = steer.frustration; // 4386
  behaviourFlyToTargetSix(entity, ctx); // 4387
  steer.frustration = savedFrustration; // 4388: ignore fly-to-12 frustration
  steer.frustration = Math.fround(steer.frustration + ctx.dt); // 4389

  // 4390: the forward type's range, which six's attempt at 4575 reloaded
  // (10013-10014) before this test; never the loaded range (see above)
  if (
    range <=
      COMBAT_IN_RANGE_FACTOR * weaponTypeRange(entity, ctx.stats, "fore") ||
    steer.frustration > CLOSE_WITH_FRUSTRATION_LIMIT
  ) {
    nav.behaviour = "ATTACK_TARGET"; // 4391
  } else {
    nav.behaviour = "CLOSE_WITH_TARGET"; // 4393
  }
}
