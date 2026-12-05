// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one weapon lookup of the NPC steering (Phase 23.1, plan 23.1-12, R3-H1):
 * which weapon type a ship holds on a facing, and that type's range.
 *
 * Oolite reads a ship's own `forward_weapon_type` / `aft_weapon_type` /
 * `port_weapon_type` / `starboard_weapon_type` ivars (`ShipEntity.m:4053,
 * 4078-4081, 4128-4129, 4160`), never a per-hull row. In Wegolite a ship's
 * weapon on a facing is its populator override (`Entity.weaponTypes`, written
 * by `setWeapons` as `setWeaponMount:toWeapon:` writes the ivar, 3137-3166)
 * over its kind's compiled type. `weaponTypeOn` is that rule:
 *
 *  - an override of null takes the compiled type;
 *  - an override inside the mount vocabulary (a laser key or
 *    `EQ_WEAPON_NONE`) is the weapon;
 *  - any other value is corrupt (a restored or sanitized save, T-23.1-43) and
 *    holds no weapon, `EQ_WEAPON_NONE`.
 *
 * The other readers share it. The threat view's `weaponsOf`
 * (`../world/view-impl.ts`) delegates each facing to `weaponTypeOn`. The fire
 * path's `resolveNpcWeapon` (`../combat/step.ts`, module-private, left as it is
 * because it also carries the mount offset and gives an unarmed fore a none
 * entry so the gate takes its draw) answers the same type: its `undefined` and
 * its fore `EQ_WEAPON_NONE` entry both mean none here.
 *
 * `npcWeaponType` applies the rule over the steering's flight row: the compiled
 * type is `stats.forwardWeapon` fore, `stats.aftWeapon` (none when absent) aft,
 * and none port and starboard, because the flight row carries no side weapon
 * and no compiled record mounts one.
 *
 * This module imports only types, constants and the vocabulary predicate, so
 * the behaviours and the world view can both use it without a cycle.
 */

import { LASER_STATS } from "../combat/constants.js";
import { isMountKey, NO_LASER } from "../combat/mounts.js";
import type { Facing, MountKey } from "../combat/mounts.js";
import type { Entity } from "../world/entity.js";
import { NO_WEAPON_RANGE } from "./constants.js";
import type { NpcFlightStats } from "./stats.js";

/**
 * The weapon a facing holds: `override` (an `Entity.weaponTypes` slot) over
 * `compiled` (the kind's compiled type). Null gives `compiled`, a mount key
 * gives the override, any other value gives `EQ_WEAPON_NONE`.
 */
export function weaponTypeOn(
  override: string | null,
  compiled: MountKey,
): MountKey {
  if (override === null) return compiled;
  return isMountKey(override) ? override : NO_LASER;
}

/** The flight row's compiled type on `facing` (no side weapon is compiled). */
function compiledType(stats: NpcFlightStats, facing: Facing): MountKey {
  switch (facing) {
    case "fore":
      return stats.forwardWeapon;
    case "aft":
      return stats.aftWeapon ?? NO_LASER;
    case "port":
    case "starboard":
      return NO_LASER;
    default: {
      const exhaustive: never = facing;
      return exhaustive;
    }
  }
}

/**
 * The ship's own weapon on `facing`, Oolite's `<facing>_weapon_type` ivar: its
 * populator override over the flight row's compiled type (`weaponTypeOn`).
 */
export function npcWeaponType(
  entity: Entity,
  stats: NpcFlightStats,
  facing: Facing,
): MountKey {
  return weaponTypeOn(entity.weaponTypes[facing], compiledType(stats, facing));
}

/**
 * `getWeaponRangeFromType` (`ShipEntity.m:13041-13044`) as the steering reads
 * it: the laser's range from the Phase 13 laser stats, `NO_WEAPON_RANGE` (0)
 * for none (a nil type answers 0, 443-466). The fire gate's unarmed range
 * (32000, `npcWeaponRange` in `./fire.ts`) is a different read: the gate's
 * roll inside a fire attempt on the `EQ_WEAPON_NONE` equipment object.
 * `fireMainWeapon:` then reloads the nil type for an unarmed nose (10020-10044),
 * so the ivar a later steering term reads is 0 again.
 */
export function mountRange(type: MountKey): number {
  return type === NO_LASER ? NO_WEAPON_RANGE : LASER_STATS[type].range;
}
