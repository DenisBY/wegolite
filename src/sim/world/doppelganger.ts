// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The abandoned ship of the player's escape sequence (Phase 31, DEATH-02,
 * D-01, D-02).
 *
 * Oolite's `createDoppelganger` (`PlayerEntity.m:5785-5804`) builds the
 * player's own hull as a proxy ship at the player's position and orientation:
 * `CLASS_NEUTRAL`, the idle behaviour, `nullAI.plist` and the player's
 * temperature. `launchEscapeCapsule` (`:5833-5843`) then gives it the velocity
 * "forward times the clamped speed", speed 0, the player as owner and thrust
 * 0, and adds it to the universe, all of it behind `if (doppelganger)`. At the
 * end of the sequence `[doppelganger becomeExplosion]` (`:2717`) runs on
 * whatever the found target still is.
 *
 * Here it is an ordinary ship of the `cobra3-player` record with no AI, owned
 * by the player. `FlightState.doppelgangerId` names it (Oolite's
 * `setFoundTarget:doppelganger`); this module adds no field. The identity check
 * (`liveDoppelgangerId`) is what every reader of that id goes through, because
 * an entity id is unique only within the world that issued it.
 *
 * Not copied from Oolite:
 *
 * - the roll `0.2 * (randf() - 0.5)` (`:5840`): Oolite applies it only
 *   briefly, because the idle behaviour sets the roll stick to zero and
 *   `applySticks:` damps the roll away (`ShipEntity.m:3708-3721`), and the
 *   world applies no roll to a ship without AI, so nothing is drawn;
 * - the trade-in factor (`copyValuesFromPlayer:`, D-13);
 * - cargo: Oolite fills a ship's hold only through `setCargoFlag:`
 *   (`ShipEntity.m:7323-7345`), which `createDoppelganger` never calls, so the
 *   abandoned ship carries none, whatever the record's `likely_cargo` says.
 *
 * The module compares no flight mode: `../sim.ts` holds the mode checks of the
 * tick and decides when the ship is spawned and when it explodes.
 */

import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import type { Quat, Vec3 } from "../math.js";
import { PLAYER_COLLISION_RADIUS_M } from "../npc/stats.js";
import { NO_ENTITY, PLAYER_ID } from "./ids.js";
import type { EntityId, ScanClass } from "./ids.js";
import { killShip } from "./kill.js";
import { spawnEntity } from "./world.js";
import type { World } from "./world.js";

/**
 * The record the abandoned ship is spawned from: the player's hull in the NPC
 * catalogue. A row with this key in `StepOptions.npcFlight` is also the sign
 * that the traffic content is loaded (D-02).
 */
export const DOPPELGANGER_SPEC_KEY = "cobra3-player";

/**
 * What the `cobra3-player` record gives its ship. Literals, because `src/sim`
 * imports no content and sees a record's radius, energy and insulation
 * nowhere; `tests/contract/doppelganger-record.test.ts` pins each to the
 * compiled record.
 */
export const DOPPELGANGER_SPAWN = Object.freeze({
  /** The hull's collision radius, m. */
  radius: PLAYER_COLLISION_RADIUS_M,
  /** `max_energy`. */
  maxEnergy: 256,
  /** `energy_recharge_rate`. */
  energyRechargeRate: 4,
  /** `heat_insulation`. */
  heatInsulation: 1,
  /** `setScanClass:CLASS_NEUTRAL` (`PlayerEntity.m:5791`), the record's too. */
  scanClass: "CLASS_NEUTRAL",
} as const satisfies {
  radius: number;
  maxEnergy: number;
  energyRechargeRate: number;
  heatInsulation: number;
  scanClass: ScanClass;
});

/**
 * Spawn the abandoned ship at `pose` with the drift `velocity` and the cabin
 * `temperature`, and return its id.
 *
 * `tick` becomes its `spawnTick`: the caller passes the tick the world step of
 * this tick reads, so the drift pass leaves the ship unmoved on it
 * (`stepShipDrift`).
 *
 * Nil-safe, as Oolite's `if (doppelganger)` (D-02, T-31-07): whatever the
 * world refuses (a full store, a spent id range, a value outside the spawn
 * domain) returns `NO_ENTITY` and changes nothing; it never throws.
 */
export function spawnDoppelganger(
  world: World,
  pose: { readonly position: Vec3; readonly orientation: Quat },
  velocity: Vec3,
  temperature: number,
  tick: number,
): EntityId {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: DOPPELGANGER_SPEC_KEY,
      scanClass: DOPPELGANGER_SPAWN.scanClass,
      position: pose.position,
      orientation: pose.orientation,
      radius: DOPPELGANGER_SPAWN.radius,
      // `setSpeed:0.0`, `setDesiredSpeed:0.0` (`PlayerEntity.m:5838-5839`).
      speed: 0,
      ownerId: PLAYER_ID,
      // `nullAI.plist`: it flies straight on.
      ai: null,
      maxEnergy: DOPPELGANGER_SPAWN.maxEnergy,
      energyRechargeRate: DOPPELGANGER_SPAWN.energyRechargeRate,
      // The hold is left at the spawn's default, empty: only `setCargoFlag:`
      // fills one (`ShipEntity.m:7323-7345`) and `createDoppelganger` never
      // calls it, whatever the record's `likely_cargo` says.
      velocity,
      temperature,
      heatInsulation: DOPPELGANGER_SPAWN.heatInsulation,
    },
    tick,
  );
  return result.ok ? result.entity.id : NO_ENTITY;
}

/**
 * The identity check: `id` when it names a live ship of the
 * `cobra3-player` record that the player owns, `NO_ENTITY` otherwise.
 *
 * Ids restart in every world, so a stale `FlightState.doppelgangerId` could
 * name another world's ship (T-31-09). Every reader of the id passes through
 * here: the explosion, the probe fact and the drift pass.
 */
export function liveDoppelgangerId(world: World, id: EntityId): EntityId {
  const entity = world.store.get(id);
  if (
    entity === undefined ||
    entity.kind !== "ship" ||
    entity.specKey !== DOPPELGANGER_SPEC_KEY ||
    entity.ownerId !== PLAYER_ID
  ) {
    return NO_ENTITY;
  }
  return entity.id;
}

/**
 * Explode the abandoned ship `id` (D-01): one `shipDestroyed` with no killer.
 *
 * Returns whether it exploded. Nothing happens when `id` does not pass the
 * identity check: an abandoned ship an NPC already destroyed leaves nothing to
 * explode (Oolite's nil `foundTarget`), and a stale id names no ship of ours.
 *
 * It is not a kill: the killer is `NO_ENTITY`, so nobody is credited and no
 * bounty is paid (T-31-08), and no debris context is passed, so no wreck, no
 * plate, no cargo and no blast push follow. Oolite's `becomeExplosion` throws
 * them, hidden behind the docking tunnel; the D-01 FIDELITY row records it.
 */
export function explodeDoppelganger(
  world: World,
  id: EntityId,
  events: SimEvent[],
): boolean {
  const live = liveDoppelgangerId(world, id);
  if (live === NO_ENTITY) return false;
  return killShip(world, live, NO_ENTITY, events);
}

/**
 * Whether the player's abandoned ship is still there: `player.doppelgangerId`
 * passes the identity check. True from the end of the eject tick until the
 * ship explodes or an NPC destroys it, and false with no abandoned ship.
 *
 * A boolean on purpose: the app publishes it and never sees the entity id
 * (`tests/guards/entity-id-scope.test.ts`, T-31-19).
 */
export function doppelgangerAlive(
  world: World,
  player: Pick<FlightState, "doppelgangerId">,
): boolean {
  return liveDoppelgangerId(world, player.doppelgangerId) !== NO_ENTITY;
}
