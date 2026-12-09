// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The offence broadcast of a laser hit (LAW-01, plan 25-11): Oolite's
 * `broadcastHitByLaserFrom:` (`ShipEntity.m:12261-12304`).
 *
 * A hit on a clean ship is an offence the authorities in range hear at once,
 * inside the hit: Oolite calls the broadcast from the victim's
 * `takeEnergyDamage` before its energy test (`ShipEntity.m:11478`), and from
 * the player's before the damage (`PlayerEntity.m:5642-5644`). Each authority
 * runs its `offenceCommittedNearby(attacker, victim)` handler before the next
 * one hears, and the mark it writes (`markAsOffender:` with 7) is in place
 * before the hit's own events and the tick's kills.
 *
 * The rules, in Oolite's order:
 *
 * - The victim must be clean: any bounty (for the player, the legal status)
 *   ends it (`if ([self bounty]) return;`).
 * - There must be an attacker: the player, or a ship still in the store
 *   (`if (!aggressor_ship) return;`).
 * - The victim must be an active ship: of class `CLASS_NEUTRAL`,
 *   `CLASS_STATION`, `CLASS_BUOY`, `CLASS_POLICE`, `CLASS_MILITARY` or
 *   `CLASS_PLAYER`. A cargo pod, a plate, a rock or a Thargoid broadcasts
 *   nothing, and neither does a buoy's frangible subentity, whose record has
 *   no scan class (Oolite leaves a subentity at `CLASS_NOT_SET`,
 *   `ShipEntity.m:2122-2129`).
 * - The authorities are the police ships (`CLASS_POLICE`) strictly nearer the
 *   victim than the scanner range, 25600 m, and the main station when the
 *   victim is inside its aegis (`AuthorityPredicate`, `ShipEntity.m:12261-12276`;
 *   `withinStationAegis`, the docking-range status of `aegisStatus`, plan
 *   25-13). The station's event goes through `deliver` like a police ship's,
 *   to its responder (`./station-responder.ts`), whose handler ignores a case
 *   in which it is the victim. A police ship without an AI has no handler and
 *   hears nothing; the victim itself, when it is a police ship, hears its own
 *   case and its handler ignores it (`oolite-priorityai.js:5125`).
 * - They hear in the order of Oolite's `sortedEntities` walk
 *   (`findShipsMatchingPredicate:`, `Universe.m:5932`): nearest to the player
 *   first, ties to the lower id, so the station, id 3, before any ship
 *   (`precedesInSortedEntities`, exact where
 *   Oolite's list is only approximately sorted; FIDELITY.md, the witch-blocked
 *   row). The order is fixed before the first one hears, so a handler that
 *   moves or kills nothing cannot change who hears next.
 *
 * The victim's facts are read here and not through the step's view, because a
 * buoy that the same hit destroys still broadcasts: the kills come after the
 * reactions. Pure apart from `deliver`, which the caller owns.
 */

import type { AiEvent } from "../ai/types.js";
import { SCANNER_MAX_RANGE } from "../flight/torus.js";
import type { PlayerLaw } from "../law/legal-status.js";
import { lengthSquared, sub } from "../math.js";
import type { Vec3 } from "../math.js";
import type { Entity } from "./entity.js";
import { aegisStatus } from "./aegis.js";
import { MAIN_STATION_ID, PLAYER_ID } from "./ids.js";
import type { EntityId, ScanClass } from "./ids.js";
import type { SystemLayout } from "./layout.js";
import { precedesInSortedEntities } from "./ship-field.js";
import { buoyPosition, staticTargetById } from "./statics.js";
import type { World } from "./world.js";

/** Oolite's `SCANNER_MAX_RANGE2`: an authority must be strictly nearer. */
const AUTHORITY_RANGE_SQUARED = SCANNER_MAX_RANGE * SCANNER_MAX_RANGE;

/** The victims whose hit is an offence: "only for active ships" (`ShipEntity.m:12289`). */
const BROADCASTING_CLASSES: ReadonlySet<ScanClass> = new Set<ScanClass>([
  "CLASS_NEUTRAL",
  "CLASS_STATION",
  "CLASS_BUOY",
  "CLASS_POLICE",
  "CLASS_MILITARY",
  "CLASS_PLAYER",
]);

/** What the broadcast reads besides the store. */
export interface OffenceScene {
  readonly world: World;
  readonly layout: SystemLayout;
  /** The player's position: the player as a victim, and the origin of the order. */
  readonly playerPosition: Vec3;
  /** The player's live law, whose status is the player's bounty as a victim. */
  readonly playerLaw: PlayerLaw | undefined;
}

/** A victim as the broadcast sees it. */
interface VictimFacts {
  readonly position: Vec3;
  readonly bounty: number;
  readonly scanClass: ScanClass;
}

/**
 * Tell the authorities in range that `attacker` hit `victim`, one
 * `offenceCommittedNearby(attacker, victim)` event per authority through
 * `deliver`, in Oolite's order; see the module doc.
 */
export function broadcastOffence(
  victim: EntityId,
  attacker: EntityId,
  scene: OffenceScene,
  deliver: (event: AiEvent) => void,
): void {
  const facts = victimFacts(victim, scene);
  if (facts === undefined || facts.bounty !== 0) return;
  if (!isAttacker(attacker, scene.world)) return;
  if (!BROADCASTING_CLASSES.has(facts.scanClass)) return;
  const officers = authoritiesNear(facts.position, scene);
  for (const officer of officers) {
    deliver({
      to: officer,
      name: "offenceCommittedNearby",
      a: attacker,
      b: victim,
    });
  }
}

/**
 * The victim's position, bounty and scan class: the player, the main station,
 * a buoy, or a ship of the store; undefined for anything else (a buoy's
 * subentity, an id that is gone).
 */
function victimFacts(
  victim: EntityId,
  scene: OffenceScene,
): VictimFacts | undefined {
  if (victim === PLAYER_ID) {
    return {
      position: scene.playerPosition,
      bounty: scene.playerLaw?.standing.legalStatus ?? 0,
      scanClass: "CLASS_PLAYER",
    };
  }
  const row = staticTargetById(victim);
  if (row !== undefined) {
    if (row.layoutKey === "station") {
      return {
        position: scene.layout.station.position,
        bounty: 0,
        scanClass: "CLASS_STATION",
      };
    }
    return {
      position: buoyPosition(scene.world, scene.layout, row.layoutKey),
      bounty: 0,
      scanClass: "CLASS_BUOY",
    };
  }
  const entity = scene.world.store.get(victim);
  if (entity === undefined || entity.dead) return undefined;
  return {
    position: entity.position,
    bounty: entity.bounty,
    scanClass: entity.scanClass,
  };
}

/** Whether `attacker` is the player or an entity still in the store. */
function isAttacker(attacker: EntityId, world: World): boolean {
  if (attacker === PLAYER_ID) return true;
  const entity = world.store.get(attacker);
  return entity !== undefined && !entity.dead;
}

/** Whether `entity` is a police ship that can hear an offence. */
function isOfficer(entity: Entity): boolean {
  return (
    !entity.dead &&
    entity.kind === "ship" &&
    entity.scanClass === "CLASS_POLICE" &&
    entity.ai !== null
  );
}

/**
 * The main station when `position` is inside its aegis, and the police ships
 * strictly within the scanner range of `position`, nearest to the player
 * first and ties to the lower id.
 */
function authoritiesNear(
  position: Vec3,
  scene: OffenceScene,
): readonly EntityId[] {
  const found: { readonly id: EntityId; readonly order: number }[] = [];
  if (aegisStatus(position, scene.layout) === "dockingRange") {
    found.push({
      id: MAIN_STATION_ID,
      order: lengthSquared(
        sub(scene.layout.station.position, scene.playerPosition),
      ),
    });
  }
  for (const entity of scene.world.store.live) {
    if (!isOfficer(entity)) continue;
    if (
      !(lengthSquared(sub(entity.position, position)) < AUTHORITY_RANGE_SQUARED)
    )
      continue;
    found.push({
      id: entity.id,
      order: lengthSquared(sub(entity.position, scene.playerPosition)),
    });
  }
  found.sort((a, b) => {
    if (precedesInSortedEntities(a.order, a.id, b.order, b.id)) return -1;
    return precedesInSortedEntities(b.order, b.id, a.order, a.id) ? 1 : 0;
  });
  return found.map(({ id }) => id);
}
