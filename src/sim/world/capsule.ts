// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC escape capsule (AI-17, Phase 32): the one place in `src` that names
 * its record key.
 *
 * Oolite's capsule is the `escape-capsule` record of `shipdata.plist`
 * (`:4414-4417`, like the template at `:2085-2126`), whose key is also its only
 * role (`:2125`). Every other module refers to it through `ESCAPE_CAPSULE_KEY`:
 * the tripwire `tests/guards/capsule-explosion-tripwire.test.ts` allows the
 * quoted key on exactly one non-comment line of `src`, this module's constant,
 * so the key has one spelling (plan 32-04, D-09).
 *
 * `spawnCapsule` is the one spawn primitive every capsule goes through (the
 * abandonment, the jettison relaunch, a salvager's release and the `?test=1`
 * hook), from a `CapsuleModel` of the compiled record's facts.
 *
 * Pure simulation: no Three.js, no DOM and no content import; the capsule's
 * record values reach the world through the step options
 * (`DebrisContent.capsule`).
 */

import type { AiComponent } from "../ai/types.js";
import { SCANNER_MAX_RANGE } from "../flight/torus.js";
import { lengthSquared, sub, vec } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import type { CrewRecord } from "./crew.js";
import { debrisAdmitted } from "./debris.js";
import type { Entity } from "./entity.js";
import { NO_ENTITY } from "./ids.js";
import type { EntityId, ScanClass } from "./ids.js";
import { spawnEntity } from "./world.js";
import type { World } from "./world.js";

/**
 * The escape capsule's record key and primary role, `escape-capsule`. The only
 * quoted spelling of the key in `src` (the capsule tripwire).
 */
export const ESCAPE_CAPSULE_KEY = "escape-capsule";

/**
 * Whether `entity` is a live escape capsule: a ship that is not dead, whose
 * record is the capsule's and which is not an abandoned hulk.
 */
export function isEscapeCapsule(entity: Entity): boolean {
  return (
    entity.kind === "ship" &&
    !entity.dead &&
    entity.specKey === ESCAPE_CAPSULE_KEY &&
    !entity.hulk
  );
}

/**
 * The escape capsule's spawn facts, plain numbers from the compiled
 * `escape-capsule` record (`DebrisContent.capsule`, built by the app's
 * `debrisContentFrom`; `tests/contract/capsule-model.test.ts` pins them).
 */
export interface CapsuleModel {
  /** The record key, `ESCAPE_CAPSULE_KEY`. */
  readonly key: string;
  /** Mass in kg (618.88). */
  readonly mass: number;
  /** Collision radius in m (5.8928). */
  readonly radius: number;
  /** `max_energy` (25); the capsule spawns at full energy. */
  readonly maxEnergy: number;
  /** `energy_recharge_rate` per second (2). */
  readonly energyRechargeRate: number;
  /** `heat_insulation` (1). */
  readonly heatInsulation: number;
  /** `scan_class`, `CLASS_CARGO`. */
  readonly scanClass: ScanClass;
  /** `thrust` in m/s^2 (5). */
  readonly thrust: number;
  /** `max_flight_speed` in m/s (50). */
  readonly maxSpeed: number;
}

/** What a caller decides about one capsule; the rest comes from the model. */
export interface CapsuleSpawnInit {
  readonly position: Vec3;
  readonly orientation: Quat;
  /** The drift velocity in m/s; the forward speed starts at 0. */
  readonly velocity: Vec3;
  /**
   * The tick the world step of this tick reads; it becomes the capsule's
   * `spawnTick`, as the doppelganger's spawn passes it.
   */
  readonly tick: number;
  /** The crew aboard, stored as a copy. */
  readonly crew: CrewRecord;
  /** The owner, `NO_ENTITY` for none. */
  readonly ownerId: EntityId;
  /** The cabin temperature. */
  readonly temperature: number;
  /** The capsule's AI, or null for an inert capsule. */
  readonly ai: AiComponent | null;
}

/**
 * The commodity a capsule counts as in a hold: Oolite's template gives it
 * `cargo_type = "CARGO_SLAVES"` (`shipdata.plist:2088`), one unit of slaves.
 */
const CAPSULE_COMMODITY = "slaves";

/**
 * Spawn one escape capsule from `model` with the caller's pose, crew, owner,
 * temperature and AI, and return its id: a live `kind: "ship"` with the
 * capsule's key as spec key and role, carrying one unit of slaves.
 *
 * The debris gate is asked first (a capsule is debris to the entity cap, as a
 * pod is): refused there, or by any refusal of `spawnEntity` (a full store, a
 * spent id range, a value outside the spawn domain), it returns `NO_ENTITY`
 * and the world is unchanged. It never throws.
 *
 * Its destination is the witchpoint, the origin: Oolite sets none for a
 * launched capsule (`_destination`, `ShipEntity.h:192`; `launchPodWithCrew:`,
 * `ShipEntity.m:2047-2072`), and the shuttle AI flies to it for the second
 * between its choice of a body and its next think (plan 33-07). Any other new
 * ship still starts with its own position there (todo
 * `2026-12-22-new-ship-destination-default.md`).
 */
export function spawnCapsule(
  world: World,
  model: CapsuleModel,
  init: CapsuleSpawnInit,
): EntityId {
  if (!debrisAdmitted(world)) return NO_ENTITY;
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: model.key,
      role: model.key,
      scanClass: model.scanClass,
      position: init.position,
      orientation: init.orientation,
      radius: model.radius,
      speed: 0,
      velocity: init.velocity,
      ownerId: init.ownerId,
      ai: init.ai,
      maxEnergy: model.maxEnergy,
      energyRechargeRate: model.energyRechargeRate,
      heatInsulation: model.heatInsulation,
      temperature: init.temperature,
      crew: init.crew,
      podCommodity: CAPSULE_COMMODITY,
      podAmount: 1,
    },
    init.tick,
  );
  if (!result.ok) return NO_ENTITY;
  result.entity.nav.destination = vec(0, 0, 0);
  return result.entity.id;
}

/**
 * Whether a live escape capsule that is not in tow lies inside the scanner's
 * range of `position` (`SCANNER_MAX_RANGE`, 25,600 m, by squared distance): the
 * trigger of the first-use capsule hint (plan 32-13, D-13). Read-only and
 * answering a boolean, so the app reads it every frame and no entity id leaves
 * the simulation. A capsule in tow (`TRACTORED`), a dead one, a hulk and a cargo
 * pod do not count; no world means none.
 */
export function capsuleNearPlayer(
  world: World | undefined,
  position: Vec3,
): boolean {
  if (world === undefined) return false;
  const rangeSquared = SCANNER_MAX_RANGE * SCANNER_MAX_RANGE;
  for (const entity of world.store.live) {
    if (!isEscapeCapsule(entity) || entity.nav.behaviour === "TRACTORED") {
      continue;
    }
    if (lengthSquared(sub(entity.position, position)) < rangeSquared) {
      return true;
    }
  }
  return false;
}
