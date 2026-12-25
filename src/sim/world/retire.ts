// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `retireShip`: the non-lethal removal of a live ship or missile (Phase 21,
 * pitfall C11).
 *
 * It is the sibling of `killShip` (`./kill.ts`). A ship that dies goes through
 * `killShip`; a ship that departs (docks, jumps, lands, expires) goes through
 * this function. A departing ship never explodes, never drops cargo or
 * wreckage, credits nothing, posts no `shipDestroyed`, releases no debris and
 * draws from no random stream. Oolite's docking, wormhole and landing exits
 * remove the ship the same way, without `becomeExplosion`.
 *
 * It marks the ship dead through `world.store.kill`; it leaves `live` at the
 * next `commitWorld`, whose caller emits the `entityRemoved` (`stepWorld` and
 * the second commit of `resolveShots`). It posts no AI event (Phase 23 D-13):
 * as for a third party of a kill (`./kill.ts`), a ship that held the departed
 * ship as its target learns of it as in Oolite, one update later through its
 * own steering when its behaviour tracks its target
 * (`noteLostTargetAndGoIdle`, `ShipEntity.m:8696-8716`, `:8799-8804`), exactly
 * once, and never when it does not track.
 *
 * WORLD-09's departure stand-in (Phase 23) is the first caller. Until then no
 * production path calls it; `tests/guards/departure-path.test.ts` keeps the
 * two removal paths apart.
 *
 * Total: a missing, dead, static or non-finite id, or that of a pod, a plate or
 * a wreck, changes nothing and returns false; it never throws and returns true
 * at most once per id.
 */

import { isCraftKind } from "./entity.js";
import type { EntityId } from "./ids.js";
import type { World } from "./world.js";

/**
 * Why a ship departs. Telemetry and tests only: it is never stored, hashed or
 * written to an event.
 */
export type RetireReason = "docked" | "jumped" | "landed" | "expired";

/**
 * Remove the live ship or missile `id` without dying: returns true when it was
 * marked dead, false (and nothing changes) for a missing id, a dead entity or
 * an entity of another kind. `reason` is accepted for the caller's telemetry
 * and is not used.
 */
export function retireShip(
  world: World,
  id: EntityId,
  reason: RetireReason,
): boolean {
  void reason;
  const entity = world.store.get(id);
  if (entity === undefined || entity.dead || !isCraftKind(entity.kind)) {
    return false;
  }
  return world.store.kill(id);
}
