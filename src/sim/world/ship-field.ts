// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The read-only ship field the flight step consults for mass lock and jump
 * blockage (WORLD-10).
 *
 * The flight step has no world: `stepSim` builds one `ShipField` per tick from
 * the world as it stood at the end of the previous tick and hands it to
 * `stepFlight` as a trailing parameter. Nothing here mutates the world, and the
 * field allocates nothing per ship (Pitfall 12): both queries are one linear
 * walk over `world.store.live` (at most `MAX_ENTITIES` entries) with the squared
 * distance computed inline.
 *
 * Mass lock follows Oolite. A ship locks the torus when its scan class is not in
 * the exempt list of `checkEntityForMassLock` (PlayerEntity.m lines 3044-3061)
 * and it lies strictly inside the scanner range: the outer test at line 2936 is
 * `zero_distance < SCANNER_MAX_RANGE2`, so a ship at exactly 25,600 m does not
 * lock. A station is a ship too (StationEntity.m:573), so the same strict gate
 * decides for it, and the station rule in `torus.ts` is `<` as well.
 *
 * Jump blockage follows `checkShipsInVicinityForWitchJumpExit` (ShipEntity.m
 * lines 12498-12531) through the station's own predicate, `isWitchspaceBlocked`
 * (`0.1 x mass > d^2` and `d^2 < scannerRange^2`, both strict). Oolite's loop
 * tests every entity that `isShip` but the player, whatever its scan class
 * (`:12517-12519`); pods, plates and wrecks are ships there, so they block too
 * (D-06, D-06a). The field weighs an NPC ship by its compiled NPC record (the
 * step's `shipMasses`) and a pod, a plate or a wreck by its debris model
 * (`debrisMassOf`: the model mass scaled by the cube of its radius ratio), so
 * a pod blocks within 9.967 m, a plate within 5.229 m and a wreck within about
 * 16-25 m. Pods in the player's own hold are not world entities and never
 * block. Oolite's loop names the first blocker in its own sorted order,
 * `sortedEntities` (ascending squared distance from the player,
 * Universe.m:5084-5099; the loop takes the first match, ShipEntity.m
 * 12513-12531), and so does `blockingShip`: the nearest blocker of any kind,
 * ties by ascending id (`precedesInSortedEntities`, plan 23-32). The refusal
 * carries that entity's id and the app names it. Oolite's list is only
 * approximately sorted (an entity bubbles toward the front after its own update
 * and never back, Universe.m:6557-6567), where Wegolite sorts exactly
 * (FIDELITY.md, the witch-blocked row). The two jump queries run once, when a
 * countdown completes; `debrisMassOf` is the only allocation they make.
 *
 * The two buoys are statics, not ships in the store, so the field answers for
 * them through `buoy(key)` (Phase 18, D-05, D-09, PD-01, PD-02): whether the
 * buoy is alive, its offset from its layout position and whether its
 * frangible subentity is still attached, as the previous tick left them. The
 * flight step blocks a completing jump with a live buoy at layout plus offset,
 * with the whole mass or, once the subentity is detached, the hull mass. A
 * destroyed buoy never blocks. Mass lock is unchanged by D-06: nothing about a
 * buoy mass-locks (`CLASS_BUOY`), and neither do pods and plates
 * (`CLASS_CARGO`) or wrecks (`CLASS_NO_DRAW`, the `scan_class` of
 * `oolite_template_wreckage-component` that `wreckage-component` and
 * `more-wreckage2`..`5` inherit, shipdata.plist:4227-4246 and 4557-4584; with
 * no cloaking, `CLASS_NO_DRAW` never locks), PlayerEntity.m lines 3038-3051.
 */

import { isWitchspaceBlocked } from "../hyperspace/countdown.js";
import type { Vec3 } from "../math.js";
import { debrisMassOf } from "./debris.js";
import type { DebrisContent } from "./debris.js";
import type { Entity } from "./entity.js";
import { NO_ENTITY } from "./ids.js";
import type { EntityId, ScanClass } from "./ids.js";
import {
  isBuoyDestroyed,
  isBuoySubentityAttached,
  type BuoyKey,
} from "./statics.js";
import type { World } from "./world.js";

/**
 * The scan classes that never mass-lock the player (PlayerEntity.m lines
 * 3044-3061). Every other class falls into Oolite's `default:` branch and locks.
 * Wegolite has no cloaking, so Oolite's cloaked-ship exception for
 * `CLASS_NO_DRAW` (line 3047) never applies and `CLASS_NO_DRAW` never locks.
 */
export const NON_LOCKING_SCAN_CLASSES: readonly ScanClass[] = [
  "CLASS_NO_DRAW",
  "CLASS_PLAYER",
  "CLASS_BUOY",
  "CLASS_ROCK",
  "CLASS_CARGO",
  "CLASS_MINE",
  "CLASS_VISUAL_EFFECT",
] as const;

/**
 * The compiled mass of one ship kind. Masses come from the compiled NPC records
 * through `StepOptions.hyperspace.shipMasses`, never from the entity: `Entity`
 * carries no mass field, so the world hash and the snapshot format stay as they
 * are.
 */
export interface ShipMass {
  readonly specKey: string;
  readonly mass: number;
}

/**
 * One buoy as the previous tick left it: alive (its health above 0), its
 * offset from the layout position (PD-02) and whether its subentity is
 * attached (PD-01).
 */
export interface BuoyField {
  readonly alive: boolean;
  readonly offset: Vec3;
  readonly subentityAttached: boolean;
}

/** The queries the flight step asks of the store's entities and the buoys. */
export interface ShipField {
  /** True when a locking ship lies strictly inside `scannerRange` of `position`. */
  massLocked(position: Vec3, scannerRange: number): boolean;
  /**
   * True when an entity with a known mass (an NPC ship, a pod, a plate or a
   * wreck) blocks a jump completing at `position` (`0.1 x mass > d^2` and
   * `d^2 < scannerRange^2`).
   */
  blocks(position: Vec3, scannerRange: number): boolean;
  /**
   * The first entity that blocks a jump completing at `position`, by the same
   * predicate as `blocks`, in Oolite's `sortedEntities` order from `position`
   * (the player's own position for the player's jump): the nearest, ties by
   * ascending id. `NO_ENTITY` when nothing blocks.
   */
  blockingShip(position: Vec3, scannerRange: number): EntityId;
  /** The liveness, offset and subentity attachment of the buoy `key`. */
  buoy(key: BuoyKey): BuoyField;
}

/**
 * Build the field for one tick. `masses` is the app-supplied list of compiled
 * NPC masses and `debris` the compiled debris models
 * (`StepOptions.combat.debris`); an entity whose mass neither gives never
 * blocks a jump, so with both absent nothing blocks.
 */
export function createShipField(
  world: World,
  masses: readonly ShipMass[] | undefined,
  debris: DebrisContent | undefined,
): ShipField {
  const noMass =
    (masses === undefined || masses.length === 0) && debris === undefined;
  return {
    massLocked(position, scannerRange) {
      const live = world.store.live;
      const rangeSquared = scannerRange * scannerRange;
      for (let i = 0; i < live.length; i += 1) {
        const ship = live[i];
        if (ship === undefined || ship.dead) continue;
        const dx = ship.position.x - position.x;
        const dy = ship.position.y - position.y;
        const dz = ship.position.z - position.z;
        const distanceSquared = dx * dx + dy * dy + dz * dz;
        if (
          distanceSquared < rangeSquared &&
          !NON_LOCKING_SCAN_CLASSES.includes(ship.scanClass)
        ) {
          return true;
        }
      }
      return false;
    },
    blocks(position, scannerRange) {
      if (noMass) return false;
      const live = world.store.live;
      for (let i = 0; i < live.length; i += 1) {
        const ship = live[i];
        if (ship === undefined || ship.dead) continue;
        const mass = blockageMassOf(ship, masses, debris);
        if (mass === undefined) continue;
        const dx = ship.position.x - position.x;
        const dy = ship.position.y - position.y;
        const dz = ship.position.z - position.z;
        if (
          isWitchspaceBlocked(dx * dx + dy * dy + dz * dz, mass, scannerRange)
        ) {
          return true;
        }
      }
      return false;
    },
    blockingShip(position, scannerRange) {
      if (noMass) return NO_ENTITY;
      const live = world.store.live;
      let found: EntityId = NO_ENTITY;
      let foundDistanceSquared = Number.POSITIVE_INFINITY;
      for (let i = 0; i < live.length; i += 1) {
        const ship = live[i];
        if (ship === undefined || ship.dead) continue;
        const mass = blockageMassOf(ship, masses, debris);
        if (mass === undefined) continue;
        const dx = ship.position.x - position.x;
        const dy = ship.position.y - position.y;
        const dz = ship.position.z - position.z;
        const distanceSquared = dx * dx + dy * dy + dz * dz;
        if (
          isWitchspaceBlocked(distanceSquared, mass, scannerRange) &&
          (found === NO_ENTITY ||
            precedesInSortedEntities(
              distanceSquared,
              ship.id,
              foundDistanceSquared,
              found,
            ))
        ) {
          found = ship.id;
          foundDistanceSquared = distanceSquared;
        }
      }
      return found;
    },
    buoy(key) {
      return {
        alive: !isBuoyDestroyed(world, key),
        offset: world.buoys[key].offset,
        subentityAttached: isBuoySubentityAttached(world, key),
      };
    },
  };
}

/**
 * Oolite's `sortedEntities` order (plan 23-32): true when the entity at squared
 * distance `aDistanceSquared` from the player with id `aId` comes before the
 * one at `bDistanceSquared` with id `bId`.
 *
 * Oolite keeps every entity in a list sorted by `zero_distance`, the squared
 * distance from the player: a new entity bubbles toward the front while it is
 * strictly nearer than its predecessor (`Universe.m:5084-5099`), so of two at
 * the same distance the one added first stays first. Wegolite's ids rise with
 * the order of addition, so a tie goes to the lower id.
 * `checkShipsInVicinityForWitchJumpExit` walks that list and returns the first
 * ship that blocks (`ShipEntity.m:12513-12531`). The order origin is always the
 * player, also when the blockage is tested around another ship (plan 23-19,
 * the NPC exit).
 *
 * Oolite's list is only approximately sorted: after its own update an entity
 * bubbles toward the front and never back (`Universe.m:6557-6567`), so a ship
 * that moved away can sit ahead of a nearer one for a while. Wegolite sorts
 * exactly (FIDELITY.md, the witch-blocked row). Pure: no state, no allocation.
 */
export function precedesInSortedEntities(
  aDistanceSquared: number,
  aId: EntityId,
  bDistanceSquared: number,
  bId: EntityId,
): boolean {
  if (aDistanceSquared !== bDistanceSquared) {
    return aDistanceSquared < bDistanceSquared;
  }
  return aId < bId;
}

/**
 * The mass `checkShipsInVicinityForWitchJumpExit` weighs a store entity by
 * (`[ship mass]`, ShipEntity.m:12527), or `undefined` when the step knows none
 * and the entity never blocks:
 * - a pod, a plate or a wreck: its debris model mass scaled by the cube of its
 *   radius over the model's (`debrisMassOf`, D-06, D-06a), none without the
 *   debris content;
 * - any other kind: its compiled NPC mass by spec key (`massOf`), none without
 *   the mass list.
 */
function blockageMassOf(
  entity: Entity,
  masses: readonly ShipMass[] | undefined,
  debris: DebrisContent | undefined,
): number | undefined {
  if (entity.kind === "cargo" || entity.kind === "wreckage") {
    return debris === undefined ? undefined : debrisMassOf(entity, debris);
  }
  return masses === undefined ? undefined : massOf(masses, entity.specKey);
}

/**
 * The usable mass of `specKey`, or `undefined` when it has no entry or the
 * entry is not a finite positive number (T-12-10). A linear scan over a list of
 * at most nine kinds: no Map, no allocation.
 */
function massOf(
  masses: readonly ShipMass[],
  specKey: string,
): number | undefined {
  for (let i = 0; i < masses.length; i += 1) {
    const entry = masses[i];
    if (entry !== undefined && entry.specKey === specKey) {
      return Number.isFinite(entry.mass) && entry.mass > 0
        ? entry.mass
        : undefined;
    }
  }
  return undefined;
}
