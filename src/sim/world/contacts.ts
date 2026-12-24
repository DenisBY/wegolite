// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `npcContacts`: the scanner's view of the world's NPC ships (Phase 12,
 * WORLD-15, scanner half) and of its missiles (plan 35-18).
 *
 * This is the only world-to-presentation channel for NPC ships. A contact is a
 * plain snapshot with no entity identifier: the HUD, the probe and any later
 * presentation holder receive positions and a colour class, never a handle
 * into the world, so nothing outside the world can outlive it (per-world id
 * scope, CONTEXT D-06 as amended 2026-11-12). Every vector and quaternion is
 * copied, so mutating a contact never changes an entity.
 *
 * Like `view-impl.ts` it reads the live store without changing it and walks it
 * in ascending id order, so the order of the contacts is the order of spawning.
 * It allocates one small array per rendered frame, outside the fixed step.
 *
 * The kind is the scanner colour class (`ShipEntity.m:5654-5687`): Oolite
 * draws a `CLASS_CARGO` ship (an escape capsule, a hulk) in `cargo_color`
 * before any other test, a police ship in `police_color1` and every other
 * ship in `neutral_color` (plan 32-10). A `CLASS_MISSILE` body is drawn in
 * `missile_color` whatever it flies at (`ShipEntity.m:5663-5664`), so a
 * missile's contact never carries `hostile` (plan 35-18). Beside it,
 * `hostile` is Oolite's `isHostile` of the scanner
 * (`HeadUpDisplay.m:1212-1215`, plan 25-16): the ship's target is
 * the player and its behaviour is hostile (`hasHostileTarget` in
 * `../combat/alert.ts`, which reads the saved behaviour while the ship avoids
 * a collision). Oolite has no scanner colour for a legal status: it colours a
 * ship by whether it fights the player. The flag is presentation only; reading
 * it changes nothing in the world. `lights` copies the ship's lamp switch for
 * the police flashers (plan 25-17), likewise presentation only. Cargo pods and metal plates are debris
 * contacts; `cargoContacts` picks the ones the scanner shows (CBT-11).
 */

import { hasHostileTarget } from "../combat/alert.js";
import type { Quat, Vec3 } from "../math.js";
import { isCraftKind } from "./entity.js";
import { PLAYER_ID } from "./ids.js";
import type { ScanClass } from "./ids.js";
import type { World } from "./world.js";

/** The scanner colour class of a ship or missile contact. */
export type NpcContactKind = "neutral" | "police" | "cargo" | "missile";

/** One NPC ship or missile as the scanner sees it. Plain data, no entity id. */
export interface NpcContact {
  readonly position: Vec3;
  readonly orientation: Quat;
  readonly radius: number;
  readonly specKey: string;
  readonly kind: NpcContactKind;
  /**
   * Present, and true, exactly when the ship fights the player (Oolite's
   * scanner `isHostile`); absent otherwise.
   */
  readonly hostile?: true;
  /**
   * Present, and true, exactly when the ship's lamps are lit
   * (`Entity.lightsActive`, Oolite's `_lightsActive`): the police script's
   * `configurationLightsOn` while the ship fights (plan 25-17). The render
   * draws the ship's flashers only then; absent otherwise.
   */
  readonly lights?: true;
}

/**
 * The live ships and missiles of `world` as id-free contacts, in ascending id
 * order; empty for no world. Dead entities (awaiting the tick-end commit) are
 * skipped.
 */
export function npcContacts(world: World | undefined): readonly NpcContact[] {
  if (world === undefined) return [];
  const contacts: NpcContact[] = [];
  for (const entity of world.store.live) {
    if (entity.dead || !isCraftKind(entity.kind)) continue;
    contacts.push({
      position: {
        x: entity.position.x,
        y: entity.position.y,
        z: entity.position.z,
      },
      orientation: {
        w: entity.orientation.w,
        x: entity.orientation.x,
        y: entity.orientation.y,
        z: entity.orientation.z,
      },
      radius: entity.radius,
      specKey: entity.specKey,
      kind: shipContactKind(entity.scanClass),
      ...(entity.kind === "ship" &&
      entity.nav.targetId === PLAYER_ID &&
      hasHostileTarget(entity)
        ? { hostile: true as const }
        : {}),
      ...(entity.lightsActive === true ? { lights: true as const } : {}),
    });
  }
  return contacts;
}

/**
 * The colour class of a ship or missile of `scanClass`: Oolite returns
 * `missile_color` for `CLASS_MISSILE` (`ShipEntity.m:5663-5664`) and
 * `cargo_color` for `CLASS_CARGO` (`ShipEntity.m:5654-5657`), both before it
 * reads hostility.
 */
function shipContactKind(scanClass: ScanClass): NpcContactKind {
  if (scanClass === "CLASS_MISSILE") return "missile";
  if (scanClass === "CLASS_CARGO") return "cargo";
  return scanClass === "CLASS_POLICE" ? "police" : "neutral";
}

/**
 * How the scanner treats a piece of debris: `cargo` is a `CLASS_CARGO` pod or
 * plate, drawn in Oolite's `cargo_color` (`ShipEntity.m:5655-5657`); `hidden`
 * is any other class. A wreck is `CLASS_NO_DRAW`, which Oolite's scanner skips
 * (`HeadUpDisplay.m:1156`).
 */
export type DebrisContactKind = "cargo" | "hidden";

/**
 * One piece of debris (a cargo pod, a metal plate or a wreck) as the render
 * sees it (WORLD-17). Plain data, no entity id, every vector and quaternion
 * copied, like `NpcContact`.
 */
export interface DebrisContact {
  readonly position: Vec3;
  readonly orientation: Quat;
  readonly radius: number;
  readonly specKey: string;
  /**
   * A copy of the piece's velocity, for presentation only: while the player is
   * dead and the sim is frozen, the render driver draws the piece at its
   * position plus this velocity times the seconds since the death (D-01c).
   * Nothing in the sim reads a contact.
   */
  readonly velocity: Vec3;
  readonly kind: DebrisContactKind;
}

/** A debris contact the scanner draws (CBT-11). */
export interface CargoContact extends DebrisContact {
  readonly kind: "cargo";
}

/**
 * The live cargo and wreckage of `world` as id-free contacts, in ascending id
 * order; empty for no world. Dead entities (awaiting the tick-end commit) are
 * skipped. Ships and every other kind are left to `npcContacts`.
 */
export function debrisContacts(
  world: World | undefined,
): readonly DebrisContact[] {
  if (world === undefined) return [];
  const contacts: DebrisContact[] = [];
  for (const entity of world.store.live) {
    if (entity.dead) continue;
    if (entity.kind !== "cargo" && entity.kind !== "wreckage") continue;
    contacts.push({
      position: {
        x: entity.position.x,
        y: entity.position.y,
        z: entity.position.z,
      },
      orientation: {
        w: entity.orientation.w,
        x: entity.orientation.x,
        y: entity.orientation.y,
        z: entity.orientation.z,
      },
      radius: entity.radius,
      specKey: entity.specKey,
      velocity: {
        x: entity.velocity.x,
        y: entity.velocity.y,
        z: entity.velocity.z,
      },
      kind: entity.scanClass === "CLASS_CARGO" ? "cargo" : "hidden",
    });
  }
  return contacts;
}

/**
 * The pods and plates among `debris` (a frame's `debrisContacts`) that the
 * scanner shows from `origin`, in the same order. As in Oolite a piece counts
 * until its hull is beyond `range`, so its radius is subtracted from the
 * distance (`HeadUpDisplay.m:1167-1176`). A pod in tow is still in the world,
 * so it stays until it is scooped. The contacts are the given ones, not copies:
 * a frame allocates only the array.
 */
export function cargoContacts(
  debris: readonly DebrisContact[],
  origin: Vec3,
  range: number,
): readonly CargoContact[] {
  return debris.filter((contact): contact is CargoContact => {
    if (contact.kind !== "cargo") return false;
    const dx = contact.position.x - origin.x;
    const dy = contact.position.y - origin.y;
    const dz = contact.position.z - origin.z;
    const reach = range + contact.radius;
    return dx * dx + dy * dy + dz * dz <= reach * reach;
  });
}
