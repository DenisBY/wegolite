// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `behaviour_attack_target:` (AI-01, plan 14-14; `ShipEntity.m:4038-4185`): the
 * dispatcher that picks the attack sub-behaviour for the next update, plus the
 * helpers the sub-behaviours share (`attack-close.ts`, `attack-evade.ts`).
 *
 * The weapon facts (plan 23.1-12). Every weapon type is the ship's own, its
 * populator override over its kind's compiled row (`npcWeaponType`,
 * `../weapons.ts`, R3-H1), as Oolite reads the ship's own type ivars. A
 * type's range comes from the Phase 13 laser stats and is `NO_WEAPON_RANGE` (0)
 * for `EQ_WEAPON_NONE`: `isWeaponNone` leaves the type nil and
 * `getWeaponRangeFromType(nil)` is `[nil weaponRange]`, 0 (`ShipEntity.m:443-466,
 * 13041-13044`). Oolite's `weaponRange` ivar is the loaded weapon's range
 * (`loadedWeaponRange`); the dispatcher's terms that read a type read
 * `weaponTypeRange`. The weapon temperature is the entity's live forward weapon
 * temperature (`entity.weapon.temperature`, Phase 17): a ship that never fires
 * stays at 0 and reads below `NPC_WEAPON_TEMP_READY`, so every non-opted-in world
 * takes the branch it always took. Every sub-behaviour skips the missile and
 * cloak calls; the sub-behaviours that ask for injector speed read
 * `maxAvailableSpeed` and `canBurn` (CBT-20, plan 23-09, `../flight.ts`), and
 * compare the target's weapon range through `targetOutrangesSelf` below (plan
 * 23.1-05).
 * `fireMainWeapon:` is the optional `ctx.fire` request of a pilot that opted in
 * (Phase 17, D-05).
 *
 * Scope cuts at the dispatcher, each ported as the branch Oolite takes when the
 * feature is absent (recorded for plan 14-19):
 *  - 4056-4071, 4073-4074: no weapon on a sub-entity and no turret laser (the
 *    compiled records author neither), so `forward_weapon_real_type` is the
 *    ship's own forward weapon and the TWELVE-for-turrets branch never runs;
 *  - none for the aft and side weapons since plan 23.1-16 (CBT-19): the
 *    `aft/port/starboard_weapon_ready` terms read the ship's own weapon on each
 *    facing (`npcWeaponType`) and that facing's temperature, in the first pass
 *    (4078-4081), the less-picky recompute (4086-4089) and the unarmed test
 *    (4098). RUNNING_DEFENSE (`./running-defense.ts`) is selected nearby
 *    (4131-4133) and in mid range (4174-4176). The ATTACK_BROADSIDE selection
 *    terms (4134-4136, 4171-4173) are ported literally, but its behaviour is
 *    not (OQ5): no compiled record, populator or equipment write mounts a side
 *    weapon, which `tests/guards/broadside-unreachable.test.ts` pins, and a
 *    restored save that carries one runs the recorded idle fallback
 *    (`../dispatch.ts`);
 *  - the temperature is the live `entity.weapon.temperature` as it stands at
 *    steering time (after the previous tick's cooling, before this tick's shot),
 *    so the heating branch (4122) is reachable for a ship that fires.
 *
 * Divergences: `COMBAT_IN_RANGE_FACTOR` and its siblings are float literals in
 * C and `factor * weaponRange` is a float product; here the factor is a double,
 * so a range within about one part in 10^7 of a threshold can compare
 * differently. The velocity is `forward x flightSpeed` for both ships
 * (`ShipEntity.m:11159-11166`); the Newtonian part is not modelled.
 */

import { NO_LASER } from "../../combat/mounts.js";
import type { Facing } from "../../combat/mounts.js";
import { clamp, rotate, vec } from "../../math.js";
import type { Vec3 } from "../../math.js";
import type { Entity } from "../../world/entity.js";
import { PLAYER_ID } from "../../world/ids.js";
import type { EntityId } from "../../world/ids.js";
import { MAX_ENTITY_MAGNITUDE } from "../../world/limits.js";
import type { BodyView, WorldView } from "../../world/view.js";
import {
  AIM_TOLERANCE_ACCURACY_FACTOR,
  AIM_TOLERANCE_BASE,
  ATTACK_SMART_EVASIVE_CHANCE,
  COMBAT_AI_CONFIDENCE_FACTOR,
  COMBAT_AI_FLEES_BETTER,
  COMBAT_AI_ISNT_AWFUL,
  COMBAT_AI_IS_SMART,
  COMBAT_IN_RANGE_FACTOR,
  COMBAT_JINK_OFFSET,
  COMBAT_OUT_RANGE_FACTOR,
  NPC_WEAPON_TEMP_READY,
  NPC_WEAPON_TEMP_USABLE,
  SNIPER_ENTRY_RANGE,
  SNIPER_WEAPON_RANGE,
} from "../constants.js";
import type { SteerContext } from "../dispatch.js";
import {
  approachAspectToPrimaryTarget,
  rangeToPrimaryTarget,
  targetBody,
} from "../target.js";
import { setEvasiveJink } from "../track.js";
import type { NpcFlightStats } from "../stats.js";
import { mountRange, npcWeaponType } from "../weapons.js";

const LOCAL_FORWARD: Vec3 = vec(0, 0, -1);

/**
 * Tripwire marker (plan 21-12; the deferred-work rule): false while the attack
 * dispatcher treats the aft, port and starboard weapon-ready terms as false, so
 * RUNNING_DEFENSE (4131-4133, 4174-4176) and ATTACK_BROADSIDE (4134-4136,
 * 4171-4173) are never selected. `tests/guards/aft-weapon-tripwire.test.ts`
 * fails while this is false and an attacking AI can reach an aft-armed record
 * (or the compiled aft-armed set changes). Phase 23 (CBT-19) ports the two
 * branches, then removes this constant and that guard together.
 */
export const AFT_ATTACK_BRANCHES_PORTED = false;

/**
 * The `weaponRange` ivar of the ship (plan 23.1-12, CBT-19): the range of its
 * loaded weapon. Every fire attempt loads its facing's data before any refusal,
 * `fireMainWeapon:` the forward weapon (`ShipEntity.m:10013-10014`) and
 * `fireAftWeapon:` the aft one (10051-10052), and nothing restores it, so the
 * ivar answers the aft weapon from an aft attempt until the next forward one.
 * The loaded facing is `entity.weapon.loadedFacing` (written at the fire-queue
 * drain, plan 23.1-04) and its type is the ship's own (`npcWeaponType`, R3-H1).
 * Every Oolite read of the ivar uses it (the dispatcher's 4114 and 4122, and the
 * behaviours), except close-with-target's 4390, which follows six's nested
 * forward attempt in the same call (23.1-16 ports it on the forward type range).
 *
 * One residual divergence, agreed in round 4 (23.1-REVIEWS.md, the Q5 vote) and
 * recorded as FIDELITY E-345 by plan 23.1-22: Oolite's init loads the shipdata
 * forward type into the ivar (466), and the populator's weapon writes
 * (`setWeaponMount:toWeapon:`, 3137-3166) change only the type ivar, so until
 * the ship's first fire attempt reloads it (10014, or 10052 aft) Oolite keeps
 * the shipdata range. Wegolite reads the populated weapon's range from spawn:
 * the stale value is an upstream oversight (the init comment at 443 says the
 * ivar follows the mounted weapon), and keeping it would need new hashed state.
 */
export function loadedWeaponRange(
  entity: Entity,
  stats: NpcFlightStats,
): number {
  return mountRange(npcWeaponType(entity, stats, entity.weapon.loadedFacing));
}

/**
 * `getWeaponRangeFromType(<facing>_weapon_type)` (`ShipEntity.m:13041-13044`)
 * of the ship's own weapon on `facing` (plan 23.1-12, R1-H2, R3-H1): the
 * dispatcher's terms that Oolite computes from a type, not from the ivar,
 * read it: `nearby` (4128, forward), `midrange` (4129, aft) and the sniper
 * test (4160, the forward real type).
 */
export function weaponTypeRange(
  entity: Entity,
  stats: NpcFlightStats,
  facing: Facing,
): number {
  return mountRange(npcWeaponType(entity, stats, facing));
}

/**
 * Oolite's `[target weaponRange] > weaponRange` (plan 23.1-05): the target
 * outranges the ship, so a sniper (`ShipEntity.m:4419`) or a fly-to ship
 * (4647) that can burn closes at its injector speed. Both sides are the ivar,
 * the loaded weapon's range (plan 23.1-12): the target's is
 * `WorldView.targetWeaponRange` (an NPC's own weapon on its loaded facing, the
 * player's laser on the current view, `PlayerEntity.m:5426-5433`), the ship's
 * own is `loadedWeaponRange`, so a populator override counts on both sides.
 * Both are whole metres, so the float `weaponRange` of the C compares alike.
 */
export function targetOutrangesSelf(
  view: WorldView,
  entity: Entity,
  stats: NpcFlightStats,
  target: EntityId,
): boolean {
  return view.targetWeaponRange(target) > loadedWeaponRange(entity, stats);
}

/** `aim_tolerance = 240 - 18 * accuracy` (`setAccuracy:`, `ShipEntity.m:1138`). */
export function aimToleranceOf(accuracy: number): number {
  return AIM_TOLERANCE_BASE - AIM_TOLERANCE_ACCURACY_FACTOR * accuracy;
}

/**
 * Oolite's `[target primaryTarget] == self` for the target of `selfId`
 * (`ShipEntity.m:3921, 4122, 4658, 4669`). For the player it is the ident
 * lock: Oolite's lock makes the locked ship the player's primary target
 * (`PlayerEntity.m:3739-3746`), carried to the view as
 * `WorldView.playerIdentTarget` (`NpcStepFacts.playerIdentTarget`, plan
 * 23-04), so an attacker the player has locked keeps attacking when its weapon
 * heats (4122) (plan 23-21, which reverses the Phase 14 cut "the player never
 * targets an NPC"). For an NPC target it is true exactly when the view returns
 * that ship and its `targetId` is `selfId`. Oolite's validity check of the
 * target's own primary target (`isValidTarget:`, 8718-8733) holds by
 * construction: the steered ship is live and a ship.
 */
export function targetTargetsSelf(
  view: WorldView,
  targetId: EntityId,
  selfId: EntityId,
): boolean {
  if (targetId === PLAYER_ID) return view.playerIdentTarget() === selfId;
  const ship = view.ship(targetId);
  return ship !== undefined && ship.targetId === selfId;
}

/** `thrustVector` (`ShipEntity.m:11159-11162`): forward times the flight speed. */
function velocityOf(orientation: Entity["orientation"], speed: number): Vec3 {
  const forward = rotate(orientation, LOCAL_FORWARD);
  return vec(forward.x * speed, forward.y * speed, forward.z * speed);
}

/**
 * `magnitude(vector_subtract([self velocity], [target velocity]))`
 * (`ShipEntity.m:4124, 4147`). A missing target has the zero velocity (a
 * message to nil returns zero).
 */
export function relativeSpeedTo(
  entity: Entity,
  target: BodyView | undefined,
): number {
  const own = velocityOf(entity.orientation, entity.speed);
  const other =
    target === undefined
      ? vec(0, 0, 0)
      : velocityOf(target.orientation, target.speed);
  const dx = own.x - other.x;
  const dy = own.y - other.y;
  const dz = own.z - other.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * The argument of `setEvasiveJink:` at 4125 and 4148:
 * `range + COMBAT_JINK_OFFSET - relativeSpeed / max_flight_pitch`, a GLfloat.
 * Wegolite addition (T-14-16), not an Oolite line: a ship that cannot pitch
 * (`maxFlightPitch` 0) would divide by zero, and an enormous quotient would leave
 * the record's domain, so the quotient is 0 without a pitch rate and the result
 * is clamped to the entity magnitude bound.
 */
export function attackJinkZ(
  entity: Entity,
  ctx: SteerContext,
  range: number,
  target: BodyView | undefined,
): number {
  const pitch = ctx.stats.maxFlightPitch;
  const quotient = pitch > 0 ? relativeSpeedTo(entity, target) / pitch : 0;
  return clamp(
    Math.fround(range + COMBAT_JINK_OFFSET - quotient),
    -MAX_ENTITY_MAGNITUDE,
    MAX_ENTITY_MAGNITUDE,
  );
}

/**
 * `behaviour_attack_target:` (`ShipEntity.m:4038-4185`). `forward_weapon_temp`
 * is the entity's live forward weapon temperature, a float32 value compared
 * with the float32 thresholds as Oolite compares float with float.
 */
export function behaviourAttackTarget(entity: Entity, ctx: SteerContext): void {
  const forwardWeaponTemp = entity.weapon.temperature;
  // `aft/port/starboard_weapon_temp` (4078-4081, 4086-4089; plan 23.1-16)
  const aftWeaponTemp = entity.weapon.aftTemperature;
  const portWeaponTemp = entity.weapon.portTemperature;
  const starboardWeaponTemp = entity.weapon.starboardTemperature;
  const steer = entity.steer;
  const nav = entity.nav;
  const accuracy = steer.accuracy;
  const range = rangeToPrimaryTarget(entity, ctx);
  // the `weaponRange` ivar (4114, 4122): the loaded weapon's range
  const weaponRange = loadedWeaponRange(entity, ctx.stats);
  // the forward type's range (4128, 4160; R1-H2)
  const forwardTypeRange = weaponTypeRange(entity, ctx.stats, "fore");
  const forwardNone = npcWeaponType(entity, ctx.stats, "fore") === NO_LASER;
  // the ship's own aft and side weapons (R3-H1), never the compiled row
  const aftNone = npcWeaponType(entity, ctx.stats, "aft") === NO_LASER;
  const portNone = npcWeaponType(entity, ctx.stats, "port") === NO_LASER;
  const starboardNone =
    npcWeaponType(entity, ctx.stats, "starboard") === NO_LASER;
  // the aft type's range (4129, R1-H2)
  const aftTypeRange = weaponTypeRange(entity, ctx.stats, "aft");

  const inGoodRange =
    aimToleranceOf(accuracy) * range < COMBAT_AI_CONFIDENCE_FACTOR;

  // 4078-4081: the aft and side weapons need in_good_range, the forward one
  // "does not require in_good_range"
  let aftReady =
    !aftNone && aftWeaponTemp < NPC_WEAPON_TEMP_READY && inGoodRange;
  let forwardReady = !forwardNone && forwardWeaponTemp < NPC_WEAPON_TEMP_READY;
  let portReady =
    !portNone && portWeaponTemp < NPC_WEAPON_TEMP_READY && inGoodRange;
  let starboardReady =
    !starboardNone &&
    starboardWeaponTemp < NPC_WEAPON_TEMP_READY &&
    inGoodRange;
  // if no weapons cool enough to be good choices, be less picky (4083-4090)
  let weaponsHeating = false;
  if (!forwardReady && !aftReady && !portReady && !starboardReady) {
    weaponsHeating = true;
    aftReady =
      !aftNone && aftWeaponTemp < NPC_WEAPON_TEMP_USABLE && inGoodRange;
    forwardReady = !forwardNone && forwardWeaponTemp < NPC_WEAPON_TEMP_USABLE;
    portReady =
      !portNone && portWeaponTemp < NPC_WEAPON_TEMP_USABLE && inGoodRange;
    starboardReady =
      !starboardNone &&
      starboardWeaponTemp < NPC_WEAPON_TEMP_USABLE &&
      inGoodRange;
  }

  const target = targetBody(entity, ctx.view);
  const aspect = approachAspectToPrimaryTarget(entity, ctx);

  if (!forwardReady && !aftReady && !portReady && !starboardReady) {
    // no usable weapons! Either not fitted or overheated (4095)
    if (forwardNone && aftNone && portNone && starboardNone) {
      // if unarmed (4098-4099): the jink is left as it is
      nav.behaviour = "ATTACK_FLY_FROM_TARGET";
    } else if (aspect > 0) {
      if (inGoodRange) {
        if (
          accuracy >= COMBAT_AI_IS_SMART &&
          ctx.draw() < ATTACK_SMART_EVASIVE_CHANCE
        ) {
          nav.behaviour = "EVASIVE_ACTION";
        } else {
          nav.behaviour = "ATTACK_FLY_FROM_TARGET";
        }
      } else {
        // ready to get more accurate shots later
        nav.behaviour = "ATTACK_FLY_TO_TARGET";
      }
    } else if (range < COMBAT_IN_RANGE_FACTOR * weaponRange) {
      // if target is running away, stay on target unless too close for safety
      nav.behaviour = "ATTACK_FLY_FROM_TARGET";
    } else {
      nav.behaviour = "ATTACK_FLY_TO_TARGET";
    }
  } else if (
    weaponsHeating &&
    accuracy >= COMBAT_AI_ISNT_AWFUL &&
    target !== undefined &&
    !targetTargetsSelf(ctx.view, target.id, entity.id) &&
    range < COMBAT_OUT_RANGE_FACTOR * weaponRange
  ) {
    // our target isn't targeting us, our weapons are running hot and we are
    // fairly near: back off a bit so they cool (4122-4126)
    setEvasiveJink(entity, ctx, attackJinkZ(entity, ctx, range, target));
    nav.behaviour = "ATTACK_FLY_FROM_TARGET";
  } else {
    const nearby = range < COMBAT_IN_RANGE_FACTOR * forwardTypeRange; // 4128
    const midrange = range < COMBAT_OUT_RANGE_FACTOR * aftTypeRange; // 4129
    if (nearby && aftReady) {
      // 4131-4133
      steer.jink = vec(0, 0, 0); // almost all behaviours
      nav.behaviour = "RUNNING_DEFENSE";
    } else if (nearby && (portReady || starboardReady)) {
      // 4134-4136 (unreachable while no ship mounts a side weapon, OQ5)
      steer.jink = vec(0, 0, 0); // almost all behaviours
      nav.behaviour = "ATTACK_BROADSIDE";
    } else if (nearby) {
      if (!steer.pitchingOver) {
        // don't change jink in the middle of a sharp turn (4138-4149)
        setEvasiveJink(entity, ctx, attackJinkZ(entity, ctx, range, target));
      }
      // good pilots use behaviour_attack_break_off_target instead
      nav.behaviour =
        accuracy >= COMBAT_AI_FLEES_BETTER
          ? "ATTACK_BREAK_OFF_TARGET"
          : "ATTACK_FLY_FROM_TARGET";
    } else if (forwardReady) {
      // 4156: reached only when not nearby; with aft readiness the forward
      // weapon may be not ready here (a ready aft kept the ship out of the
      // no-usable-weapons chain), and then Oolite skips this branch
      steer.jink = vec(0, 0, 0); // almost all behaviours
      if (
        forwardTypeRange > SNIPER_WEAPON_RANGE &&
        range > SNIPER_ENTRY_RANGE
      ) {
        nav.behaviour = "ATTACK_SNIPER";
      } else if (accuracy < COMBAT_AI_ISNT_AWFUL && aspect < 0) {
        // generally not good tactics the next two
        nav.behaviour = "ATTACK_FLY_TO_TARGET_SIX";
      } else if (accuracy < COMBAT_AI_ISNT_AWFUL) {
        nav.behaviour = "ATTACK_FLY_TO_TARGET_TWELVE";
      } else {
        nav.behaviour = "ATTACK_FLY_TO_TARGET";
      }
    } else if (portReady || starboardReady) {
      // 4171-4173 (unreachable while no ship mounts a side weapon, OQ5)
      steer.jink = vec(0, 0, 0); // almost all behaviours
      nav.behaviour = "ATTACK_BROADSIDE";
    } else if (aftReady && midrange) {
      // 4174-4176
      steer.jink = vec(0, 0, 0); // almost all behaviours
      nav.behaviour = "RUNNING_DEFENSE";
    } else {
      // 4177-4180
      steer.jink = vec(0, 0, 0); // almost all behaviours
      nav.behaviour = "ATTACK_FLY_TO_TARGET";
    }
  }

  steer.frustration = Math.fround(0); // behaviour changed, so reset frustration
}
