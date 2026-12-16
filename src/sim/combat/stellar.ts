// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Contact with the planet and the sun (DEATH-03, Phase 29, D-07 to D-11).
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
 */

import type { FlightState } from "../flight/state.js";
import { PLAYER_COLLISION_RADIUS_M } from "../npc/stats.js";
import { PLANET_ID, PLAYER_ID, SUN_ID } from "../world/ids.js";
import type { Body, SystemLayout } from "../world/layout.js";
import type { HitRecord } from "./ledger.js";

/**
 * The player's contact with the planet, else with the sun: at most one record,
 * its source the body's id and its source position a copy. The amount is 0 and
 * carries no meaning, because the ledger destroys a `"stellar"` target
 * whatever the amount. A NaN coordinate or a non-finite radius is no contact.
 */
export function stellarContacts(
  player: FlightState,
  layout: SystemLayout,
): HitRecord[] {
  const bodies = [
    { id: PLANET_ID, body: layout.planet },
    { id: SUN_ID, body: layout.sun },
  ];
  const touched = bodies.find(({ body }) => touches(player, body));
  if (touched === undefined) return [];
  return [
    {
      kind: "stellar",
      target: PLAYER_ID,
      source: touched.id,
      amount: 0,
      sourcePosition: { ...touched.body.position },
    },
  ];
}

/** Whether the player's sphere overlaps the body's, strictly. */
function touches(player: FlightState, body: Body): boolean {
  const reach = body.radius + PLAYER_COLLISION_RADIUS_M;
  const dx = player.position.x - body.position.x;
  const dy = player.position.y - body.position.y;
  const dz = player.position.z - body.position.z;
  return Number.isFinite(reach) && dx * dx + dy * dy + dz * dz < reach * reach;
}
