// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Contact with the planet and the sun (DEATH-03, Phase 29, D-01, D-02, D-07 to
 * D-11).
 *
 * Oolite's collision region finds a pair of entities whose centres are nearer
 * than the sum of their collision radii, strictly (`CollisionRegion.m:324-343`),
 * and a ship that finds a stellar body in its list is destroyed outright
 * (`getDestroyedBy:damageType:`, `ShipEntity.m:11003-11010`): no damage amount,
 * no shield, no bounce. This module is the finding half. It only returns
 * records of kind `"stellar"`; the one ledger (`./ledger.ts`) applies them and
 * decides who dies, by the player's flight mode among others.
 *
 * The radius is the body's own from the system layout, Oolite's collision
 * radius. The drawn atmosphere and the corona reach further and are no part of
 * the contact.
 *
 * No swept test: Oolite has none, and no ship can cross a body between two
 * steps, because every body is far larger than one step's travel (D-07).
 *
 * `stepSim` (`../sim.ts`) calls the pass after the world step and before
 * `resolveShots`, so the poses are read before the collision response moves a
 * ship (D-18), and never on the tick of a jump (D-17).
 *
 * Who can be touched is decided here, where the poses are read: a free pod that
 * a scoop takes in tow in the same tick's collision stage is still destroyed,
 * as in Oolite, where a ship answers the contact already in its list whatever
 * its tow (`ShipEntity.m:10998-11010`).
 */

import type { FlightState } from "../flight/state.js";
import { playerCollisionRadius } from "../npc/stats.js";
import { canCollide } from "../world/entity.js";
import type { Entity } from "../world/entity.js";
import { PLANET_ID, PLAYER_ID, SUN_ID } from "../world/ids.js";
import type { EntityId } from "../world/ids.js";
import type { Body, SystemLayout } from "../world/layout.js";
import type { World } from "../world/world.js";
import type { HitRecord } from "./ledger.js";

/**
 * The tick's contacts: the player's, then, only with a world that was stepped
 * on this tick (D-09), those of the store's entities in ascending id. Each
 * target has at most one record, for the planet, else for the sun, its source
 * the body's id and its source position a copy. The amount is 0 and carries no
 * meaning, because the ledger destroys a `"stellar"` target whatever the
 * amount. A NaN coordinate or a non-finite radius is no contact.
 *
 * `canCollide` is the one filter (D-11): a wreck and a pod in tow pass through.
 * The two buoys are no entities of the store and are not tested.
 *
 * Divergence (D-01, D-01a): a ship that is landing (`isLanding`) is never
 * tested against the planet, on any side of it. Oolite's planet spares a ship
 * in LAND_ON_PLANET too (`OOPlanetEntity.m:700-712`), but the collision pass
 * asks only the first body of a pair (`CollisionRegion.m:324-343`), so there a
 * lander dies where the sorted list puts it before the planet. A ship that
 * follows a lander is not landing (D-02), and the sun spares nobody. A ship in
 * LAND_ON_PLANET wholly inside the planet is no longer in the store here:
 * `stepLandings` (`../world/departure.ts`) retired it in the same tick's world
 * step.
 */
export function stellarContacts(
  world: World | undefined,
  worldStepped: boolean,
  player: FlightState,
  layout: SystemLayout,
): HitRecord[] {
  const records: HitRecord[] = [];
  const test = (target: EntityId, sphere: Body, landing: boolean): void => {
    const touched =
      !landing && touches(sphere, layout.planet)
        ? { id: PLANET_ID, body: layout.planet }
        : touches(sphere, layout.sun)
          ? { id: SUN_ID, body: layout.sun }
          : undefined;
    if (touched === undefined) return;
    records.push({
      kind: "stellar",
      target,
      source: touched.id,
      amount: 0,
      sourcePosition: { ...touched.body.position },
    });
  };
  test(
    PLAYER_ID,
    { position: player.position, radius: playerCollisionRadius(player.mode) },
    false,
  );
  if (world === undefined || !worldStepped) return records;
  for (const entity of world.store.live) {
    if (!canCollide(entity, player.tick)) continue;
    test(entity.id, entity, isLanding(entity));
  }
  return records;
}

/**
 * Whether a ship is landing on the planet: it is in LAND_ON_PLANET, or it broke
 * off only to dodge another body and resumes the landing afterwards (D-01a).
 * Oolite's rule kills the second one, but a lander there that has cut its thrust
 * keeps it cut (`ShipEntity.m:4991`) and does not fly into the planet that way.
 * The saved behaviour counts only during the dodge, as a ship whose pilot gave
 * it something else to do may still hold one, and only with a pilot: without an
 * AI nothing steers the ship (`../world/step.ts`), so the dodge never ends.
 */
function isLanding({ ai, nav, steer }: Entity): boolean {
  return (
    nav.behaviour === "LAND_ON_PLANET" ||
    (nav.behaviour === "AVOID_COLLISION" &&
      ai !== null &&
      steer.saved?.behaviour === "LAND_ON_PLANET")
  );
}

/** Whether two spheres overlap, strictly. */
function touches(a: Body, b: Body): boolean {
  const reach = a.radius + b.radius;
  const dx = a.position.x - b.position.x;
  const dy = a.position.y - b.position.y;
  const dz = a.position.z - b.position.z;
  return Number.isFinite(reach) && dx * dx + dy * dy + dz * dz < reach * reach;
}
