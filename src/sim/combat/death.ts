// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's death (DEATH-01, D-04, D-11): the one function that makes the
 * player dead and the one place that posts `playerDestroyed`.
 *
 * Oolite ends the player's flight in `getDestroyedBy:` (`PlayerEntity.m:6187-6221`
 * at the pin 7437f22): a laser hit that takes the energy to 0 or below goes
 * there from `takeEnergyDamage` (`:5683-5689`), a collision's scrape from
 * `takeScrapeDamage` (`:5744`), and a dead player ignores any later damage
 * (`:5607`, `:5707`). Wegolite decides the lethal record in the damage ledger
 * (`./ledger.ts`), at the moment the damage is applied, and `resolveShots`
 * (`./step.ts`) calls `killPlayer` once after the tick's kills and the player's
 * blast push.
 *
 * The cause names the lethal record's source by a key the app can look up: the
 * spec key of an NPC ship, the ident key of a static (a buoy, or the main
 * station's kind), or `planet` or `sun` for a body. It never carries an
 * entity id (an id is valid only in the world that issued it), and it reads no
 * credit of the kill path (D-04). A death by a missile says only whose missile
 * it was and names no culprit (Phase 35, D-09).
 */

import type { PlayerDeathCause, SimEvent } from "../events.js";
import { clearHyperspaceAttempt } from "../flight/state.js";
import type { FlightState } from "../flight/state.js";
import { playerVelocity } from "../world/drift.js";
import { NO_ENTITY, PLANET_ID, PLAYER_ID, SUN_ID } from "../world/ids.js";
import type { EntityId } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import { staticIdentKey, staticTargetById } from "../world/statics.js";
import type { World } from "../world/world.js";
import type { HitRecord } from "./ledger.js";
import { clearMissileState } from "./state.js";
import type { PlayerCombatState } from "./state.js";

/**
 * The culprit keys of the two stellar bodies (DEATH-03, D-10). They are not
 * rows of `STATIC_TARGETS`, which lists what a laser can hit.
 */
const BODY_CULPRITS: ReadonlyMap<EntityId, string> = new Map([
  [PLANET_ID, "planet"],
  [SUN_ID, "sun"],
]);

/**
 * The cause of the death the lethal `record` brings (D-04): its damage kind and
 * the culprit key of its source, the spec key of a live or just-killed NPC in
 * the store, else the ident key of a static: a buoy's, or, with a `layout`, the
 * main station's kind (`layout.stationKey`, through `staticIdentKey`), else
 * `planet` or `sun` for a body's id (whatever the damage kind), else none.
 *
 * The main station's row has no key of its own, because the system's station is
 * one of three kinds (Phase 22.1): the layout names it. It can kill the player
 * through the docking slot's band damage (`./dock-scrape.ts`, DOCK-09, Phase
 * 22.2), so `resolveShots` passes its layout down; a caller with no layout
 * leaves the station unnamed rather than guessing a kind. The culprit is the
 * static source's key and never an entity id.
 *
 * A missile's death is `"own"` or `"other"` instead, with no culprit, so no
 * type or launcher reaches the screen (D-09). A blast is decided by its
 * `responsible` alone, with no lookup of the missile; a scrape by a live
 * missile by that missile's owner. `applyLedger` calls this at the record that
 * kills the player, before any kill of the step (`killShip` runs after the
 * ledger has returned): a missile that is lethal in the same ledger is still in
 * the store with its kind and owner, and a ship that an earlier record
 * destroyed still gives its culprit.
 */
export function playerDeathCause(
  world: World | undefined,
  record: HitRecord,
  layout?: SystemLayout,
): PlayerDeathCause {
  if (record.kind === "blast") {
    return { damage: record.kind, missile: missileSide(record.responsible) };
  }
  if (record.kind === "scrape") {
    const source = world?.store.get(record.source);
    if (source?.kind === "missile") {
      return { damage: record.kind, missile: missileSide(source.ownerId) };
    }
  }
  const staticRow = staticTargetById(record.source);
  let staticKey: string | undefined;
  if (staticRow !== undefined) {
    if (staticRow.layoutKey !== "station") staticKey = staticRow.identKey;
    else if (layout !== undefined)
      staticKey = staticIdentKey(staticRow, layout);
  }
  const culprit =
    world?.store.get(record.source)?.specKey ??
    staticKey ??
    BODY_CULPRITS.get(record.source);
  return culprit === undefined
    ? { damage: record.kind }
    : { damage: record.kind, culprit };
}

/** Whose missile it was, from the id of the one who answers for it. */
function missileSide(
  launcher: EntityId,
): NonNullable<PlayerDeathCause["missile"]> {
  return launcher === PLAYER_ID ? "own" : "other";
}

/**
 * Kill the player: mode `"dead"`, the energy bank at 0, the hyperspace attempt
 * cleared (without a cancelled event, whose HUD message would print after the
 * queue is cleared), the ident lock dropped, the missile status, the pylon
 * targets and the target memory cleared (`clearMissileState`: their ids name
 * ships of the world this death ends), and one `playerDestroyed` posted
 * with a copy of the position and `cause`. A no-op unless the player is in
 * flight, so a docked or launching ship is never killed and one death posts
 * one event.
 */
export function killPlayer(
  player: FlightState,
  combat: PlayerCombatState,
  cause: PlayerDeathCause,
  events: SimEvent[],
): void {
  if (player.mode !== "inFlight") return;
  player.mode = "dead";
  clearHyperspaceAttempt(player);
  combat.energy = 0;
  combat.identEngaged = false;
  combat.identTarget = NO_ENTITY;
  clearMissileState(combat);
  // A defensive clear the pod cannot reach today (only a ship in flight dies):
  // the id names a ship of the world this death ends.
  player.doppelgangerId = NO_ENTITY;
  events.push({
    kind: "playerDestroyed",
    position: { ...player.position },
    cause,
    velocity: playerVelocity(player),
  });
}
