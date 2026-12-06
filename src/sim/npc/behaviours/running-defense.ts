// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `behaviour_running_defense:` (Phase 23.1, plan 23.1-16, CBT-19;
 * `ShipEntity.m:4801-4838`): a ship with a ready aft weapon runs from its
 * target at full speed, keeps its tail on it and fires aft.
 *
 * The dispatcher selects it nearby (4131-4133) and in mid range (4174-4176)
 * when the ship's own aft weapon is ready (`behaviourAttackTarget`,
 * `./attack.ts`).
 *
 * Reads:
 *  - the range test at 4811 reads the `weaponRange` ivar, the loaded weapon's
 *    range (`loadedWeaponRange`, plan 23.1-12), as it stands before this
 *    update's aft attempt. On the update the dispatcher selected the behaviour
 *    that is the forward range only when a forward attempt came after the last
 *    aft one; from this behaviour's own aft attempt on it is the aft range
 *    (the drain loads the aft facing, plan 23.1-04);
 *  - the hand-back at 4830 reads `weapon_temp`, which the aft attempt at 4823
 *    sets to `aft_weapon_temp` before any refusal (`fireWeapon:`, 9914-9921):
 *    `weaponTempAfterAttempt(entity, "aft")`.
 *
 * `fireAftWeapon:` (4823) is the optional `ctx.fireAft` request of a pilot that
 * opted in (Phase 17 D-05, plan 23.1-04); it only queues, and the drain loads
 * and gates the aft weapon.
 *
 * Scope cuts, each ported as the branch Oolite takes when the feature is
 * absent: no compiled or populated weapon is a turret laser, so the
 * TWELVE-for-turrets hand-over (4813-4815) and the forward attempt of a turret
 * ship (4819-4821) never run (the dispatcher's own turret branch, 4073-4074, is
 * the same cut); no NPC carries a cloak (4825-4826).
 */

import { vec } from "../../math.js";
import type { Entity } from "../../world/entity.js";
import { avoidCollision, hasProximityAlertIgnoringTarget } from "../avoid.js";
import {
  COMBAT_AI_ISNT_AWFUL,
  NPC_WEAPON_TEMP_USABLE,
  SCANNER_MAX_RANGE,
} from "../constants.js";
import type { SteerContext } from "../dispatch.js";
import { weaponTempAfterAttempt } from "../fire.js";
import {
  canStillTrackPrimaryTarget,
  noteLostTargetAndGoIdle,
  rangeToPrimaryTarget,
} from "../target.js";
import { trackPrimaryTarget } from "../track.js";
import { loadedWeaponRange } from "./attack.js";

/** The share of the scanner range beyond which the ship closes again (4811). */
const RUNNING_DEFENSE_SCANNER_SHARE = 0.8;

/** `behaviour_running_defense:` (`ShipEntity.m:4801-4838`). */
export function behaviourRunningDefense(
  entity: Entity,
  ctx: SteerContext,
): void {
  const steer = entity.steer;
  const nav = entity.nav;
  // 4803-4806
  if (!canStillTrackPrimaryTarget(entity, ctx)) {
    noteLostTargetAndGoIdle(entity, ctx);
    return;
  }

  const range = rangeToPrimaryTarget(entity, ctx); // 4808
  nav.desiredSpeed = ctx.stats.maxFlightSpeed; // 4809: not injectors
  steer.jink = vec(0, 0, 0); // 4810
  if (
    range > loadedWeaponRange(entity, ctx.stats) ||
    range > RUNNING_DEFENSE_SCANNER_SHARE * SCANNER_MAX_RANGE ||
    range === 0
  ) {
    // 4811-4817 (the turret hand-over at 4813-4815 is the scope cut above)
    nav.behaviour = "CLOSE_WITH_TARGET";
    steer.frustration = Math.fround(0);
  }
  trackPrimaryTarget(entity, ctx, true); // 4818
  // 4819-4824: the aft attempt (the turret's forward attempt is the scope cut)
  ctx.fireAft?.();
  // 4825-4826: no cloak
  if (hasProximityAlertIgnoringTarget(entity, ctx, true)) {
    avoidCollision(entity, ctx); // 4827-4828
  }

  // 4830-4832: a hot aft weapon hands the attack back to the dispatcher
  if (
    nav.behaviour !== "CLOSE_WITH_TARGET" &&
    weaponTempAfterAttempt(entity, "aft") > NPC_WEAPON_TEMP_USABLE
  ) {
    nav.behaviour = "ATTACK_TARGET";
  }

  // remember to look where you're going? (4834-4837)
  if (
    steer.accuracy >= COMBAT_AI_ISNT_AWFUL &&
    hasProximityAlertIgnoringTarget(entity, ctx, true)
  ) {
    avoidCollision(entity, ctx);
  }
}
