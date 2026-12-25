// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The browser tests' missile launch (Phase 35, AI-06, CBT-22, plan 35-08).
 *
 * Nothing in ordinary play launches a missile before Phase 36, so a browser
 * spec needs a launch of its own. The `?test=1` hook alone may not carry it,
 * because that hook exists in the production bundle: the call and the hook
 * member sit behind the build-time define `__WEGOLITE_MISSILE_LAUNCH__`, which
 * is false there, so this module folds away
 * (`tests/guards/missile-launch-seam.test.ts`,
 * `tests/e2e-prod/production-smoke.spec.ts`). Keep its top level free of calls,
 * or the bundler must keep them.
 *
 * The page names ships by ordinals (`ShipOrdinal`), and only a boolean goes
 * back: no entity id crosses the hook in either direction. The ordinals are
 * resolved inside the simulation (`requestLaunchByOrdinal`), and the request
 * takes the same way through the world step as the player's and the NPCs' of
 * Phases 36 and 38.
 *
 * Two more functions stand here for the same reason (plan 35-22, D-07, D-08):
 * `stageBurstsForTest` puts the missile's explosion where a measurement needs
 * it, through the call that a missile's end makes, and `countMissilesForTest`
 * says what is on the screen, which a count of draw calls cannot.
 */

import type { ExplosionLayer } from "../../render/bodies/explosions.js";
import { MISSILE_BURST_POOL } from "../../render/bodies/missile-burst.js";
import type { MissileBurstLook } from "../../render/bodies/missile-burst.js";
import type { NpcLayer } from "../../render/bodies/npc-ships.js";
import type { FlightState } from "../../sim/flight/state.js";
import { add, rotate, vec } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";
import { npcContacts } from "../../sim/world/contacts.js";
import type { MissileKey } from "../../sim/world/limits.js";
import { requestLaunchByOrdinal } from "../../sim/world/missile-launch-ordinal.js";
import type { ShipOrdinal } from "../../sim/world/missile-launch-ordinal.js";
import type { World } from "../../sim/world/world.js";
import type { WegoliteMissileCounts } from "../probe.js";

/**
 * The warning for a refused request, and the marker the production-bundle scan
 * looks for, so it stays one string literal in this file.
 */
export const MISSILE_LAUNCH_SEAM_INVALID =
  "Wegolite: the missile test launch refused its arguments";

function shipOf(value: unknown): ShipOrdinal | undefined {
  return value === "player" || typeof value === "number" ? value : undefined;
}

function missileKeyOf(value: unknown): MissileKey | undefined {
  if (value === "standard") return "EQ_MISSILE";
  if (value === "hardened") return "EQ_HARDENED_MISSILE";
  return undefined;
}

function queueLaunch(
  world: World,
  player: Pick<FlightState, "mode">,
  request: unknown,
): boolean {
  if (typeof request !== "object" || request === null) return false;
  const fields: { launcher?: unknown; target?: unknown; missile?: unknown } =
    request;
  const launcher = shipOf(fields.launcher);
  const target = shipOf(fields.target);
  const missileKey = missileKeyOf(fields.missile);
  if (
    launcher === undefined ||
    target === undefined ||
    missileKey === undefined
  ) {
    return false;
  }
  return requestLaunchByOrdinal(world, player, launcher, target, missileKey);
}

/**
 * Ask for one launch, as the page described it (`WegoliteMissileLaunch` in
 * `../probe.ts`, but the page may pass anything); whether it was queued. The
 * missile appears in the next world step, unless that step refuses the launch
 * (`releaseMissiles`), for example at a target beyond the scanner range. A
 * request that is not queued changes nothing and warns on the console.
 */
export function launchMissileForTest(
  world: World,
  player: Pick<FlightState, "mode">,
  request: unknown,
): boolean {
  if (queueLaunch(world, player, request)) return true;
  console.warn(MISSILE_LAUNCH_SEAM_INVALID);
  return false;
}

/** The largest size of one number of a staged burst's place, in metres. */
const MAX_BURST_OFFSET = 10_000;

function burstLookOf(value: unknown): MissileBurstLook | undefined {
  return value === "detonation" || value === "breakup" ? value : undefined;
}

const isBurstOffset = (value: unknown): value is number =>
  typeof value === "number" && Math.abs(value) <= MAX_BURST_OFFSET;

/**
 * The page's `[right, up, ahead]` in the ship's own axes, whose nose is local
 * -Z; undefined for anything else.
 */
function burstPlaceOf(value: unknown): Vec3 | undefined {
  if (!Array.isArray(value) || value.length !== 3) return undefined;
  const numbers: readonly unknown[] = value;
  const [right, up, ahead] = numbers;
  return isBurstOffset(right) && isBurstOffset(up) && isBurstOffset(ahead)
    ? vec(right, up, -ahead)
    : undefined;
}

/** All the places, or undefined when the list or one of them is not valid. */
function burstPlacesOf(value: unknown): readonly Vec3[] | undefined {
  if (!Array.isArray(value) || value.length > MISSILE_BURST_POOL) {
    return undefined;
  }
  const places: Vec3[] = [];
  const list: readonly unknown[] = value;
  for (const each of list) {
    const place = burstPlaceOf(each);
    if (place === undefined) return undefined;
    places.push(place);
  }
  return places;
}

/**
 * Stage one burst of `look` at each place of `offsets`, `[right, up, ahead]` in
 * metres from the player's ship; whether the arguments were valid. The bursts
 * start now and head where the player's nose points. An empty list only asks
 * for the textures, as a launch does. The page may pass anything: everything is
 * checked before the first call of the layer, so a refused list stages nothing,
 * and it warns on the console.
 */
export function stageBurstsForTest(
  scene: {
    readonly explosions: Pick<
      ExplosionLayer,
      "addMissileBurst" | "loadMissileBurst"
    >;
  },
  player: Pick<FlightState, "position" | "orientation" | "flightTime">,
  look: unknown,
  offsets: unknown,
): boolean {
  const burstLook = burstLookOf(look);
  const places = burstPlacesOf(offsets);
  if (burstLook === undefined || places === undefined) {
    console.warn(MISSILE_LAUNCH_SEAM_INVALID);
    return false;
  }
  if (places.length === 0) scene.explosions.loadMissileBurst();
  const nose = rotate(player.orientation, vec(0, 0, -1));
  for (const place of places) {
    scene.explosions.addMissileBurst(
      add(player.position, rotate(player.orientation, place)),
      nose,
      burstLook,
      player.flightTime,
    );
  }
  return true;
}

/**
 * The missiles that live now, and the hulls and bursts of the last rendered
 * frame. It only reads.
 */
export function countMissilesForTest(
  world: World,
  scene: {
    readonly explosions: Pick<ExplosionLayer, "missileBurstCounts">;
    readonly npcs: Pick<NpcLayer, "drawnCount">;
  },
): WegoliteMissileCounts {
  const bursts = scene.explosions.missileBurstCounts();
  return {
    live: npcContacts(world).filter(({ kind }) => kind === "missile").length,
    standardHulls: scene.npcs.drawnCount("missile"),
    hardenedHulls: scene.npcs.drawnCount("ecm-proof-missile"),
    detonations: bursts.detonation,
    breakups: bursts.breakup,
  };
}
