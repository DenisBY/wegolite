// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `behaviour_land_on_planet:` (WORLD-09, plan 23-19, D-03;
 * `ShipEntity.m:4966-5000`) and the near-surface rule it starts from
 * (`checkForAegis`, `ShipEntity.m:6659-6690`).
 *
 * The landing is Oolite's geometry, and contact with the planet spares a ship
 * in this behaviour, or one that dodges another ship with it saved
 * (`../../combat/stellar.ts`, Phase 29, D-01, D-01a): the ship wants
 * speed 0, turns its tail to the planet (`trackDestination:retreat:YES` on the
 * planet's centre, the destination `performLandOnPlanet` set), and once the
 * squared retreat confidence reaches `MAX_COS2` (a ship nosed at the planet
 * passes it too) and the ship has stopped,
 * cuts its thrust and backs into the planet with `max_thrust x dt` of drift
 * velocity per update while that velocity is under `MAX_LANDING_SPEED`.
 * Wegolite also requires the nose to point away from the planet's centre
 * before it backs in (a recorded divergence, FIDELITY E-273), so a ship that
 * stops nosed at the planet keeps turning and then lands. It has
 * landed once `distance + collision radius < planet radius` (`:4981-4985`,
 * `landOnPlanet:`, `:12219-12233`): the departure stand-in
 * (`stepDepartures` in `../../world/departure.ts`) removes it there through
 * `retireShip(id, "landed")`, the one removal path of a departing ship, so
 * this behaviour only steers, and does nothing on an update that starts
 * landed.
 *
 * Oolite's `thrust = 0.0` (`:4991`) leaves the ship's drift unbraked; Wegolite
 * keeps no thrust state, so the drift pass reads a landing ship at rest as
 * one with no thrust (`../../world/drift.ts`). The planet is the main planet:
 * Oolite lands on `planetForLanding`, the nearest planet when the landing
 * began (`performLandOnPlanet`, `ShipEntityAI.m:419-432`), and a Wegolite
 * system has one.
 *
 * Every Oolite `float` of the near-surface rule is a `Math.fround`.
 */

import type { Vec3 } from "../../math.js";
import { dot, rotate, scale, sub, vec } from "../../math.js";
import type { Entity } from "../../world/entity.js";
import { NO_ENTITY, PLANET_ID, SUN_ID } from "../../world/ids.js";
import type { EntityId } from "../../world/ids.js";
import { avoidCollision, hasProximityAlertIgnoringTarget } from "../avoid.js";
import { MAX_COS2 } from "../constants.js";
import type { SteerContext } from "../dispatch.js";
import { trackDestination } from "../track.js";

/** `MAX_LANDING_SPEED` (`ShipEntity.h:139`), m/s. */
export const MAX_LANDING_SPEED = 50;

/** `MAX_LANDING_SPEED2` (`ShipEntity.h:140`). */
const MAX_LANDING_SPEED2 = MAX_LANDING_SPEED * MAX_LANDING_SPEED;

/** "Less than 500 m from the surface": `250000 + 1000 x radius` (`:6680-6681`). */
const NEAR_SURFACE_CONSTANT = 250_000;
const NEAR_SURFACE_FACTOR = 1000;

/** `ComparePlanetsBySurfaceDistance`'s empirical factor (`:6556-6564`). */
const SURFACE_FACTOR = 1.35;

/** Wegolite's local forward axis (-Z); Oolite's `forwardVector` is its +Z. */
const LOCAL_FORWARD = vec(0, 0, -1);

/** A stellar body the near-surface rule reads: its centre and radius. */
export interface StellarBody {
  readonly position: Vec3;
  readonly radius: number;
}

/** `SurfaceDistanceSqaredV` (`ShipEntity.m:6556-6564`), a float. */
function surfaceDistanceSquared(position: Vec3, body: StellarBody): number {
  const delta = sub(body.position, position);
  const centerDistance = Math.fround(dot(delta, delta));
  const r = Math.fround(body.radius);
  return Math.fround(centerDistance - SURFACE_FACTOR * r * r);
}

/**
 * `isNearPlanetSurface` for `body` (`ShipEntity.m:6672-6681`): less than
 * about 500 m above its surface, `(d2 - cr2) < (250000 + 1000 x cr)` in
 * floats. False for a non-finite position or body.
 */
export function isNearSurface(position: Vec3, body: StellarBody): boolean {
  const cr = Math.fround(body.radius);
  const cr2 = Math.fround(cr * cr);
  const delta = sub(body.position, position);
  const d2 = Math.fround(dot(delta, delta));
  return (
    Math.fround(d2 - cr2) <
    Math.fround(NEAR_SURFACE_CONSTANT + Math.fround(NEAR_SURFACE_FACTOR * cr))
  );
}

/**
 * The stellar body whose surface `position` is near, or `NO_ENTITY`:
 * `checkForAegis` tests the nearest stellar body only (`findNearestStellarBody`,
 * `ShipEntity.m:6619-6631`: the nearest planet, or the sun when its surface
 * distance is strictly smaller), here the main planet or the sun.
 */
export function nearSurfaceBody(
  position: Vec3,
  planet: StellarBody,
  sun: StellarBody,
): EntityId {
  const sunNearer =
    surfaceDistanceSquared(position, sun) <
    surfaceDistanceSquared(position, planet);
  const nearest = sunNearer ? sun : planet;
  if (!isNearSurface(position, nearest)) return NO_ENTITY;
  return sunNearer ? SUN_ID : PLANET_ID;
}

/**
 * Whether `entity` has landed on `planet`: `distance + collisionRadius <
 * planet radius` (`ShipEntity.m:4981`), completely inside it.
 */
export function hasLanded(entity: Entity, planet: StellarBody): boolean {
  const delta = sub(entity.position, planet.position);
  return Math.sqrt(dot(delta, delta)) + entity.radius < planet.radius;
}

/**
 * Whether `entity` has cut its thrust to back into the planet (`thrust =
 * 0.0`, `ShipEntity.m:4991`): Wegolite keeps no thrust state, so a ship in
 * LAND_ON_PLANET that has stopped reads as one that cut it. Oolite cuts it
 * only once the squared retreat confidence also reaches `MAX_COS2` (a ship
 * nosed at the planet included), and never restores it; the two
 * differ only for a landing ship with drift while it turns, or one that has
 * left the behaviour (the FIDELITY row "NPC landing (D-03)").
 */
export function hasCutThrustToLand(entity: Entity): boolean {
  return entity.nav.behaviour === "LAND_ON_PLANET" && entity.speed === 0;
}

/** `behaviour_land_on_planet:` (`ShipEntity.m:4966-5000`). */
export function behaviourLandOnPlanet(entity: Entity, ctx: SteerContext): void {
  entity.nav.desiredSpeed = 0;
  const planet = ctx.view.body(ctx.view.mainPlanet());
  if (planet === undefined) {
    // `NO_PLANET_NEARBY` (`:4974-4979`): a Wegolite system always has its
    // main planet, so this is the total fallback only.
    entity.nav.behaviour = "IDLE";
    return;
  }
  // landed: the stand-in removes it after this tick's update (`:4981-4985`)
  if (hasLanded(entity, planet)) return;

  // turn away from destination
  const confidence = trackDestination(entity, ctx, true);
  const forward = rotate(entity.orientation, LOCAL_FORWARD);
  // Wegolite divergence (owner decision 2026-12-06, FIDELITY E-273), not an
  // Oolite line: the squared retreat confidence (`ShipEntity.m:9581-9582`)
  // cannot tell a ship facing away from one facing the planet, and Oolite
  // backs the latter away until it drifts off for good. Back in only while
  // the nose points away from the planet's centre.
  const nosePointsAway =
    dot(forward, sub(planet.position, entity.position)) < 0;
  if (confidence >= MAX_COS2 && entity.speed === 0 && nosePointsAway) {
    // We are now turned away from planet. Start landing by flying backward.
    const velocity = entity.velocity;
    if (dot(velocity, velocity) < MAX_LANDING_SPEED2) {
      const push = scale(forward, -ctx.stats.thrust * ctx.dt);
      entity.velocity = {
        x: velocity.x + push.x,
        y: velocity.y + push.y,
        z: velocity.z + push.z,
      };
    }
  }

  if (hasProximityAlertIgnoringTarget(entity, ctx, true)) {
    avoidCollision(entity, ctx);
  }
}
