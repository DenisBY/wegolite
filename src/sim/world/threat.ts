// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's `ship.threatAssessment(full)` (Phase 23, plan 23-38): the static
 * `ShipThreatAssessment` of `src/Core/Scripting/OOJSShip.m:3797-3916` and
 * `ShipThreatAssessmentWeapon` (`:3918-3924`), ported statement by statement
 * as a pure function of a `ThreatHull`. `createWorldView` builds the hull of a
 * live ship or of the player and answers `WorldView.threatAssessment` with it.
 *
 * Precision: the C keeps the sum in a `double`, but the speed, energy and
 * accuracy terms are `GLfloat` expressions (`maxFlightSpeed`, `maxEnergy` and
 * `accuracy` are `GLfloat`, and a `GLfloat` minus or over an integer literal
 * stays a `float`), so each of those operations rounds to float32 here
 * (`Math.fround`) before the term joins the double sum. Every other step is a
 * double, as in the C.
 *
 * Pure: no world, no draw, no state; the view calls it on every read (D-24).
 */

import { NO_LASER } from "../combat/mounts.js";
import { createRngState, forkSeed, rngNext } from "../rng.js";
import type { Facing, LaserMounts, MountKey } from "../combat/mounts.js";
import { MAIN_STATION_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import type { World } from "./world.js";

/**
 * `weapon_info.threat_assessment` of each mount key (`OOEquipmentType.m:680-683`
 * reads it), from `Resources/Config/equipment.plist` at the Oolite pin 7437f22.
 * A test pins every value against the compiled equipment catalogue.
 */
export const WEAPON_THREAT_ASSESSMENT: Readonly<Record<MountKey, number>> =
  Object.freeze({
    /** `equipment.plist:120`. */
    EQ_WEAPON_NONE: -1,
    /** `equipment.plist:138`. */
    EQ_WEAPON_PULSE_LASER: 0,
    /** `equipment.plist:156`. */
    EQ_WEAPON_BEAM_LASER: 0.5,
    /** `equipment.plist:177`. */
    EQ_WEAPON_MINING_LASER: -0.5,
    /** `equipment.plist:197`. */
    EQ_WEAPON_MILITARY_LASER: 1,
  });

/**
 * Who flies the hull, for the full assessment's pilot term (`:3840-3849`): the
 * player's `score` (its kill tally) or an NPC's laser `accuracy` (the view
 * passes an unresolved accuracy as 0, the mean of Oolite's setup draw).
 */
export type ThreatPilot =
  | { readonly kind: "player"; readonly score: number }
  | { readonly kind: "npc"; readonly accuracy: number };

/**
 * What `ShipThreatAssessment` reads of one ship, each field the value of the
 * named Oolite accessor.
 */
export interface ThreatHull {
  /** `maxFlightSpeed` (m/s), a `GLfloat` in Oolite. */
  readonly maxFlightSpeed: number;
  /** `maxEnergy`, a `GLfloat` in Oolite. */
  readonly maxEnergy: number;
  /** `missileCapacity` (`ShipEntity.m:3521-3524`): the hull's `max_missiles`. */
  readonly missileCapacity: number;
  /** `turretCount` (`ShipEntity.m:6076-6087`). */
  readonly turretCount: number;
  /** `weaponFacings` (`ShipEntity.m:2901-2904`): forward 1, aft 2, port 4, starboard 8. */
  readonly weaponFacings: number;
  /**
   * The weapon type the ship holds on each facing (`forward_weapon_type` and
   * its siblings: the populator's override, else the hull's compiled type).
   * `shipThreatAssessment` applies the facing gate of
   * `weaponTypeIDForFacing:strict:` itself, so a type on a facing whose
   * `weaponFacings` bit is clear never counts.
   */
  readonly weapons: LaserMounts;
  /** `hasECM` (`ShipEntity.m:3548-3551`). */
  readonly hasEcm: boolean;
  /** `hasFuelInjection` (`ShipEntity.m:3600-3603`). */
  readonly hasFuelInjection: boolean;
  /** `isThargoid`: the ship's scan class is `CLASS_THARGOID`. */
  readonly isThargoid: boolean;
  /** `hasRole:@"thargoid-mothership"`. */
  readonly isMothership: boolean;
  /** The fleeing test of `:3902-3906`. */
  readonly isFleeing: boolean;
  readonly pilot: ThreatPilot;
}

/** The `OOWeaponFacing` bit of each facing (`OOTypes.h:196-206`). */
const FACING_BIT: Readonly<Record<Facing, number>> = Object.freeze({
  fore: 1,
  aft: 2,
  port: 4,
  starboard: 8,
});

/** The score cap of the pilot term (`:3842-3844`). */
const PLAYER_SCORE_CAP = 6400;

/** The floor of the assessment (`:3909-3911`). */
const MIN_ASSESSMENT = 0.1;

/**
 * `weaponTypeIDForFacing:strict:NO` (`ShipEntity.m:2906-2940`): no weapon
 * (`nil`) when the facing's `weapon_facings` bit is clear, else the facing's
 * type. The forward fallback to subentity weapons never answers, because no
 * compiled hull carries a subentity forward weapon.
 */
function weaponFor(hull: ThreatHull, facing: Facing): MountKey {
  return (hull.weaponFacings & FACING_BIT[facing]) === 0
    ? NO_LASER
    : hull.weapons[facing];
}

/**
 * `ShipThreatAssessmentWeapon` (`OOJSShip.m:3918-3924`): -1 for `nil`, else
 * the type's `weaponThreatAssessment`; `EQ_WEAPON_NONE` itself reads -1 too.
 */
function weaponThreat(weapon: MountKey): number {
  return WEAPON_THREAT_ASSESSMENT[weapon];
}

/** `isWeaponNone`: `nil` or `EQ_WEAPON_NONE`. */
function isWeaponNone(weapon: MountKey): boolean {
  return weapon === NO_LASER;
}

/**
 * Oolite's `ShipThreatAssessment(full)` (`OOJSShip.m:3797-3916`) over `hull`:
 * a finite number of at least 0.1 for finite inputs and a non-negative score.
 */
export function shipThreatAssessment(hull: ThreatHull, full: boolean): number {
  const f = Math.fround;
  // :3811 start with 2.5 per ship
  let assessment = 2.5;
  // :3813-3817 +/- 0.1 for speed, larger subtraction for very slow ships (GLfloat)
  const maxspeed = f(hull.maxFlightSpeed);
  assessment += f(f(maxspeed - 300) / 1000);
  if (maxspeed < 200) {
    assessment += f(f(maxspeed - 200) / 500);
  }
  // :3821 energy (GLfloat)
  assessment += f(f(f(hull.maxEnergy) - 200) / 1000);
  // :3826-3830 missiles: mostly ignore the third and later ones
  if (hull.missileCapacity > 2) {
    assessment += 0.5;
  } else {
    assessment += hull.missileCapacity / 5.0;
  }
  // :3836 turret count is public knowledge
  assessment += hull.turretCount;

  if (full) {
    // :3839-3849 pilot skill
    if (hull.pilot.kind === "player") {
      let score = hull.pilot.score;
      if (score > PLAYER_SCORE_CAP) {
        score = PLAYER_SCORE_CAP;
      }
      assessment += Math.pow(score, 0.33) / 10;
    } else {
      // a GLfloat accuracy over an integer literal
      assessment += f(f(hull.pilot.accuracy) / 5);
    }
    // :3852-3859 the forward weapon, with a further penalty for none
    let wt = weaponFor(hull, "fore");
    assessment += weaponThreat(wt);
    if (isWeaponNone(wt)) {
      assessment -= 1.5;
    }
    // :3861-3864 the aft weapon
    wt = weaponFor(hull, "aft");
    if (!isWeaponNone(wt)) {
      assessment += 1 + weaponThreat(wt);
    }
    // :3865-3873 port and starboard weapons less important
    wt = weaponFor(hull, "port");
    if (!isWeaponNone(wt)) {
      assessment += 0.2 + weaponThreat(wt) / 5.0;
    }
    wt = weaponFor(hull, "starboard");
    if (!isWeaponNone(wt)) {
      assessment += 0.2 + weaponThreat(wt) / 5.0;
    }
    // :3875-3881 combat-related secondary equipment
    if (hull.hasEcm) {
      assessment += 0.5;
    }
    if (hull.hasFuelInjection) {
      assessment += 0.5;
    }
  } else if (hull.isThargoid) {
    // :3884-3889 consider thargoids dangerous
    assessment *= 1.5;
    if (hull.isMothership) {
      assessment += 5;
    }
  } else if (hull.weaponFacings === 1) {
    // :3891-3893 armed ships might have a trick or two
    assessment += 0.25;
  } else {
    // :3894-3897 and more than one if they can mount several lasers
    assessment += 0.5;
  }

  // :3901-3906 mostly ignore fleeing ships as threats
  if (hull.isFleeing) {
    assessment *= 0.2;
  }
  // :3908-3911 don't go too low
  if (assessment < MIN_ASSESSMENT) {
    assessment = MIN_ASSESSMENT;
  }
  return assessment;
}

/** What `ShipThreatAssessment` reads of a static body: its hull without the pilot. */
export type StaticThreatHull = Omit<ThreatHull, "pilot">;

/** No laser on any facing. */
const NO_LASERS: LaserMounts = Object.freeze({
  fore: NO_LASER,
  aft: NO_LASER,
  port: NO_LASER,
  starboard: NO_LASER,
});

/**
 * The hull of the main station (plan 25-12): the three stock templates,
 * `oolite_template_coriolis-station`, `-dodecahedron-station` and
 * `-icosahedron-station` (`shipdata.plist`), share these facts: `max_energy`
 * 25000, `max_flight_speed` 0, `missiles` 0 (so `max_missiles` 0,
 * `ShipEntity.m:326`), `forward_weapon_type` `WEAPON_NONE`, `has_ecm` yes, no
 * `weapon_facings` (all four, `:298`), no turret and no fuel injection.
 */
export const STATION_THREAT_HULL: StaticThreatHull = Object.freeze({
  maxFlightSpeed: 0,
  maxEnergy: 25_000,
  missileCapacity: 0,
  turretCount: 0,
  weaponFacings: 15,
  weapons: NO_LASERS,
  hasEcm: true,
  hasFuelInjection: false,
  isThargoid: false,
  isMothership: false,
  isFleeing: false,
});

/**
 * The hull of both buoys (plan 25-12): `oolite_template_buoy`, which the
 * witchpoint and navigation buoys are like (`shipdata.plist`): `max_energy`
 * 250, `max_flight_speed` 0, `missiles` 0, `forward_weapon_type`
 * `WEAPON_NONE`, no ECM, no `weapon_facings`, no turret.
 */
export const BUOY_THREAT_HULL: StaticThreatHull = Object.freeze({
  maxFlightSpeed: 0,
  maxEnergy: 250,
  missileCapacity: 0,
  turretCount: 0,
  weaponFacings: 15,
  weapons: NO_LASERS,
  hasEcm: false,
  hasFuelInjection: false,
  isThargoid: false,
  isMothership: false,
  isFleeing: false,
});

/**
 * The setup accuracy of the static body `id`, the main station or a buoy
 * (plan 25-12, `ShipEntity.m:665-672`): neither template has an `accuracy`
 * key, so Oolite draws `randf() * 10.0 - 5.0` once at setup and keeps it as a
 * `GLfloat`; neither is police or military, so the sign stays. Wegolite takes
 * the first draw of a stateless fork of the world seed, the body's id and the
 * purpose `station`: the same for the world's whole life, never stored, and no
 * stream is drawn. -5 to 5 (the float32 rounding can reach 5 itself).
 */
export function staticAccuracy(
  world: Pick<World, "worldSeed">,
  id: EntityId,
): number {
  const draw = rngNext(
    createRngState(forkSeed(world.worldSeed, id, "station")),
  );
  return Math.fround(draw * 10.0 - 5.0);
}

/**
 * The main station's setup accuracy (`staticAccuracy` of `MAIN_STATION_ID`),
 * the one value its threat and, from plan 25-13, its decisions read.
 */
export function stationAccuracy(world: Pick<World, "worldSeed">): number {
  return staticAccuracy(world, MAIN_STATION_ID);
}
