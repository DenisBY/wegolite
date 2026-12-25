// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A missile launch asked for by ordinals (Phase 35, plan 35-08): the simulation
 * side of the browser tests' launch.
 *
 * No entity id leaves `src/sim/` (`tests/guards/entity-id-scope.test.ts`), so a
 * test names a ship by its place among the live ships in ascending id order,
 * and the ids are looked up here. The same call in the same world therefore
 * picks the same ships. An ordinal holds for one moment only: it shifts when a
 * ship before it dies or leaves.
 *
 * Its one importer under `src/` is the seam `src/app/session/missile-launch-seam.ts`,
 * which a build-time define keeps out of the production bundle
 * (`tests/guards/missile-launch-seam.test.ts`).
 */

import type { FlightState } from "../flight/state.js";
import { isEscapeCapsule } from "./capsule.js";
import { PLAYER_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import type { MissileKey } from "./limits.js";
import { requestMissileLaunch } from "./missile-launch.js";
import type { World } from "./world.js";

/** The player, or a live ship by its place in ascending id order, from 0. */
export type ShipOrdinal = number | "player";

/**
 * Queue one launch of `missileKey` from `launcher` at `target`; whether one
 * was queued. False, and nothing changes, when an ordinal names no live ship
 * (hulks, pods, capsules and missiles are no ships), when both name the same
 * ship, when the queue is full, and when the player is not in flight: the world
 * is not stepped while the player is docked, so a request made then would wait
 * in the queue and block every snapshot.
 *
 * The launch itself happens in the next world step (`releaseMissiles`), with
 * all its refusals and without a word: a target beyond the scanner range, for
 * example, launches nothing although the request was queued.
 */
export function requestLaunchByOrdinal(
  world: World,
  player: Pick<FlightState, "mode">,
  launcher: ShipOrdinal,
  target: ShipOrdinal,
  missileKey: MissileKey,
): boolean {
  if (player.mode !== "inFlight") return false;
  const ships = world.store.live.filter(
    (entity) =>
      entity.kind === "ship" &&
      !entity.dead &&
      !entity.hulk &&
      !isEscapeCapsule(entity),
  );
  // An index that is negative, fractional, too large or NaN finds nothing.
  const idOf = (ship: ShipOrdinal): EntityId | undefined =>
    ship === "player" ? PLAYER_ID : ships[ship]?.id;
  const launcherId = idOf(launcher);
  const targetId = idOf(target);
  if (
    launcherId === undefined ||
    targetId === undefined ||
    launcherId === targetId
  ) {
    return false;
  }
  const waiting = world.missileLaunches.length;
  requestMissileLaunch(world, { launcherId, targetId, missileKey });
  return world.missileLaunches.length > waiting;
}
