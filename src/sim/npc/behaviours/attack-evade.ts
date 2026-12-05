// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The sniper and the evasive attack sub-behaviours (AI-01, plan 14-14):
 * `behaviour_attack_sniper:` (`ShipEntity.m:4397-4459`),
 * `behaviour_attack_break_off_target:` (3886-3942) and
 * `behaviour_attack_slow_dogfight:` (3944-3994).
 *
 * Injector speed (CBT-20, plan 23-09): break-off asks for `max_available_speed`
 * (3893-3898) and holds it to `maxFlightSpeed` against a target slower than a
 * third of it (3902-3907); its dogfighter slowdown applies only to a ship that
 * cannot burn (3917). The sniper closes at the injector speed on a target that
 * outranges it (4418-4422), the target's weapon range read through
 * `targetOutrangesSelf` (`attack.ts`, plan 23.1-05).
 *
 * Scope cuts, as in `attack-close.ts`: no missile or cloak call. The sniper's `fireMainWeapon:` (4454) is the optional
 * `ctx.fire` request of a pilot that opted in (Phase 17, D-05). The weapon
 * temperature is live (Phase 17, D-06): break-off's hand-over reads
 * `forward_weapon_temp` (3932) from `entity.weapon.temperature`, as it stands at
 * steering time (after the previous tick's cooling, before this tick's shot).
 *
 * `frustration` and `successFactor` are GLfloat in Oolite: every write is
 * `Math.fround`.
 */

import type { Entity } from "../../world/entity.js";
import {
  avoidCollision,
  hasProximityAlertIgnoringTarget,
  proximityAlertBody,
} from "../avoid.js";
import {
  ATTACK_FRUSTRATION_JINK_Z,
  ATTACK_SUCCESS_GOOD,
  BREAK_OFF_DOGFIGHT_ASPECT,
  BREAK_OFF_FAR_RANGE,
  BREAK_OFF_HAND_OVER_ASPECT,
  BREAK_OFF_HAND_OVER_FRUSTRATION,
  BREAK_OFF_INJECTOR_TARGET_FACTOR,
  BREAK_OFF_ROLL_COEFFICIENT,
  BREAK_OFF_SLOW_FRUSTRATION,
  COMBAT_AI_DOGFIGHTER,
  COMBAT_AI_ISNT_AWFUL,
  COMBAT_IN_RANGE_FACTOR,
  COMBAT_OUT_RANGE_FACTOR,
  DOGFIGHT_BEHIND_ASPECT,
  DOGFIGHT_BREAK_OFF_ASPECT,
  DOGFIGHT_CLOSE_FACTOR,
  DOGFIGHT_FRUSTRATION_LIMIT,
  DOGFIGHT_SIDE_ASPECT,
  DOGFIGHT_SPEEDS,
  NPC_WEAPON_TEMP_READY,
  NPC_WEAPON_TEMP_USABLE,
  SCANNER_MAX_RANGE,
  SNIPER_BOUNCE_RANGE,
  SNIPER_FRUSTRATION_LIMIT,
  SNIPER_SCANNER_SHARE,
  SNIPER_SLOW_DIVISOR,
} from "../constants.js";
import type { SteerContext } from "../dispatch.js";
import { weaponTempAfterAttempt } from "../fire.js";
import { canBurn, maxAvailableSpeed } from "../flight.js";
import {
  approachAspectToPrimaryTarget,
  canStillTrackPrimaryTarget,
  noteLostTargetAndGoIdle,
  rangeToPrimaryTarget,
  targetBody,
} from "../target.js";
import {
  evasiveAction,
  noteFrustration,
  setEvasiveJink,
  trackPrimaryTarget,
} from "../track.js";
import {
  loadedWeaponRange,
  targetOutrangesSelf,
  targetTargetsSelf,
} from "./attack.js";

/**
 * `behaviour_attack_sniper:` (`ShipEntity.m:4397-4459`): hold off at long range
 * with a long-range weapon, closing slowly while the aim holds, and hand back to
 * ATTACK_TARGET inside 15,000 m.
 */
export function behaviourAttackSniper(entity: Entity, ctx: SteerContext): void {
  const steer = entity.steer;
  const nav = entity.nav;
  const maxSpeed = ctx.stats.maxFlightSpeed;
  if (!canStillTrackPrimaryTarget(entity, ctx)) {
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }
  if (targetBody(entity, ctx.view) === undefined) {
    // 4403-4408: a wormhole is no target (canStillTrack held, not reached)
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }

  const range = rangeToPrimaryTarget(entity, ctx);

  // 4414-4448: Oolite's if/else. Inside the bounce range the behaviour changes
  // and the update carries on to the shared tail (4454); it does not return.
  if (range < SNIPER_BOUNCE_RANGE) {
    nav.behaviour = "ATTACK_TARGET";
  } else {
    // the `weaponRange` ivar, the loaded weapon's range (4417, 4419; plan
    // 23.1-12)
    const weaponRange = loadedWeaponRange(entity, ctx.stats);
    if (
      range > weaponRange ||
      range > SCANNER_MAX_RANGE * SNIPER_SCANNER_SHARE
    ) {
      // 4418-4423: outside our maximum weapon range but inside the target's,
      // close to fight ASAP
      nav.desiredSpeed =
        canBurn(entity) &&
        targetOutrangesSelf(ctx.view, entity, ctx.stats, nav.targetId) &&
        range > weaponRange
          ? maxAvailableSpeed(entity, ctx.stats)
          : maxSpeed;
    } else {
      nav.desiredSpeed = maxSpeed / SNIPER_SLOW_DIVISOR;
    }

    const lastSuccessFactor = steer.successFactor;
    steer.successFactor = Math.fround(trackPrimaryTarget(entity, ctx, false));

    if (
      steer.successFactor > ATTACK_SUCCESS_GOOD ||
      steer.successFactor > lastSuccessFactor
    ) {
      steer.frustration = Math.fround(steer.frustration - ctx.dt);
      if (steer.frustration < 0) steer.frustration = 0;
    } else {
      steer.frustration = Math.fround(steer.frustration + ctx.dt);
      if (steer.frustration > SNIPER_FRUSTRATION_LIMIT) {
        // 3s of frustration
        noteFrustration(ctx);
        setEvasiveJink(entity, ctx, ATTACK_FRUSTRATION_JINK_Z);
        nav.behaviour = "ATTACK_TARGET";
        steer.frustration = Math.fround(0);
        nav.desiredSpeed = maxSpeed;
      }
    }
  }

  // 4449-4454: missiles and cloak are the scope cuts above. `fireMainWeapon:`
  // (4454) sits outside the 4414 if/else, so both sides reach it.
  ctx.fire?.();

  // 4456-4458: a weapon that runs hot hands the attack back to the dispatcher.
  // The read is the steering-time temperature (this tick's shot, if the gate
  // lets the request through, lands at the drain), `weapon_temp` after the
  // forward attempt at 4454 (`weaponTempAfterAttempt`, plan 23.1-12); a pilot
  // with accuracy below 0 keeps sniping.
  if (
    weaponTempAfterAttempt(entity, "fore") > NPC_WEAPON_TEMP_USABLE &&
    steer.accuracy >= COMBAT_AI_ISNT_AWFUL
  ) {
    nav.behaviour = "ATTACK_TARGET";
  }
}

/**
 * `behaviour_attack_break_off_target:` (`ShipEntity.m:3886-3942`): fly away at
 * full speed, or evade when the target is not aiming at the ship, and hand over
 * to ATTACK_TARGET, slow dogfight or fly-to-target.
 */
export function behaviourAttackBreakOffTarget(
  entity: Entity,
  ctx: SteerContext,
): void {
  const steer = entity.steer;
  const nav = entity.nav;
  const stats = ctx.stats;
  const maxSpeed = stats.maxFlightSpeed;
  if (!canStillTrackPrimaryTarget(entity, ctx)) {
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }
  const range = rangeToPrimaryTarget(entity, ctx);
  const burnable = canBurn(entity); // 3893

  nav.desiredSpeed = maxAvailableSpeed(entity, stats); // 3898

  const target = targetBody(entity, ctx.view);

  if (nav.desiredSpeed > maxSpeed) {
    // 3902-3907: `[target speed]`; the target is valid (canStillTrack held)
    const targetSpeed = target?.speed ?? 0;
    if (nav.desiredSpeed > targetSpeed * BREAK_OFF_INJECTOR_TARGET_FACTOR) {
      nav.desiredSpeed = maxSpeed; // don't overuse the injectors
    }
  }

  if (hasProximityAlertIgnoringTarget(entity, ctx, false)) {
    avoidCollision(entity, ctx);
    return;
  }

  steer.frustration = Math.fround(steer.frustration + ctx.dt);
  if (
    steer.frustration > BREAK_OFF_SLOW_FRUSTRATION &&
    steer.accuracy >= COMBAT_AI_DOGFIGHTER &&
    !burnable
  ) {
    nav.desiredSpeed = maxSpeed / 2;
  }
  const aspect = approachAspectToPrimaryTarget(entity, ctx);
  if (
    range > BREAK_OFF_FAR_RANGE ||
    (target !== undefined &&
      !targetTargetsSelf(ctx.view, target.id, entity.id)) ||
    steer.frustration - Math.floor(steer.frustration) >
      Math.min(BREAK_OFF_ROLL_COEFFICIENT / stats.maxFlightRoll, aspect)
  ) {
    trackPrimaryTarget(entity, ctx, true);
  } else {
    // less useful at long range if not under direct fire
    evasiveAction(entity, ctx);
  }

  // 3928: the `weaponRange` ivar, the loaded weapon's range (plan 23.1-12)
  if (range > COMBAT_OUT_RANGE_FACTOR * loadedWeaponRange(entity, stats)) {
    nav.behaviour = "ATTACK_TARGET";
  } else if (
    aspect < BREAK_OFF_DOGFIGHT_ASPECT &&
    steer.accuracy >= COMBAT_AI_DOGFIGHTER
  ) {
    nav.behaviour = "ATTACK_SLOW_DOGFIGHT";
  } else if (
    steer.frustration > BREAK_OFF_HAND_OVER_FRUSTRATION &&
    approachAspectToPrimaryTarget(entity, ctx) < BREAK_OFF_HAND_OVER_ASPECT &&
    entity.weapon.temperature < NPC_WEAPON_TEMP_READY
  ) {
    steer.frustration = Math.fround(0);
    nav.behaviour =
      steer.accuracy >= COMBAT_AI_DOGFIGHTER
        ? "ATTACK_SLOW_DOGFIGHT"
        : "ATTACK_FLY_TO_TARGET";
  }
}

/**
 * `behaviour_attack_slow_dogfight:` (`ShipEntity.m:3944-3994`): stay behind the
 * target at its speed, slow right down abeam and speed up in front of it.
 */
export function behaviourAttackSlowDogfight(
  entity: Entity,
  ctx: SteerContext,
): void {
  const steer = entity.steer;
  const nav = entity.nav;
  const stats = ctx.stats;
  const maxSpeed = stats.maxFlightSpeed;
  if (!canStillTrackPrimaryTarget(entity, ctx)) {
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }
  if (hasProximityAlertIgnoringTarget(entity, ctx, true)) {
    avoidCollision(entity, ctx);
    return;
  }
  const range = rangeToPrimaryTarget(entity, ctx);
  const target = targetBody(entity, ctx.view);
  if (target === undefined) {
    // canStillTrackPrimaryTarget held, so a target exists
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }
  const aspect = approachAspectToPrimaryTarget(entity, ctx);
  if (
    range < DOGFIGHT_CLOSE_FACTOR * (entity.radius + target.radius) &&
    proximityAlertBody(entity, ctx)?.id === target.id &&
    aspect > 0
  ) {
    nav.desiredSpeed = maxSpeed;
    avoidCollision(entity, ctx);
    return;
  }
  if (
    aspect < DOGFIGHT_BEHIND_ASPECT &&
    // 3962: the `weaponRange` ivar, the loaded weapon's range (plan 23.1-12)
    range > COMBAT_IN_RANGE_FACTOR * loadedWeaponRange(entity, stats) * 2
  ) {
    nav.behaviour = "ATTACK_TARGET";
  } else if (aspect < DOGFIGHT_BEHIND_ASPECT) {
    // mostly behind target - try to stay there and keep up
    nav.desiredSpeed = Math.min(
      maxSpeed * DOGFIGHT_SPEEDS.behindShare,
      target.speed * DOGFIGHT_SPEEDS.behindShare,
    );
  } else if (aspect < DOGFIGHT_SIDE_ASPECT) {
    // to side of target - slow right down
    nav.desiredSpeed = maxSpeed * DOGFIGHT_SPEEDS.sideShare;
  } else {
    // coming to front of target - accelerate for a quick getaway
    nav.desiredSpeed =
      maxSpeed * Math.min(aspect * DOGFIGHT_SPEEDS.frontFactor, 1);
  }
  if (aspect > DOGFIGHT_BREAK_OFF_ASPECT) {
    nav.behaviour = "ATTACK_BREAK_OFF_TARGET";
  }
  if (aspect > 0) {
    steer.frustration = Math.fround(steer.frustration + ctx.dt);
  } else {
    steer.frustration = Math.fround(steer.frustration - ctx.dt);
  }
  if (steer.frustration > DOGFIGHT_FRUSTRATION_LIMIT) {
    nav.desiredSpeed /= 2;
  } else if (steer.frustration < 0) {
    steer.frustration = 0;
  }

  trackPrimaryTarget(entity, ctx, false);
  // 3989-3993: missiles and cloak.
}
