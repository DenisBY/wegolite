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
 */

import type { FlightState } from "../../sim/flight/state.js";
import type { MissileKey } from "../../sim/world/limits.js";
import { requestLaunchByOrdinal } from "../../sim/world/missile-launch-ordinal.js";
import type { ShipOrdinal } from "../../sim/world/missile-launch-ordinal.js";
import type { World } from "../../sim/world/world.js";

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
