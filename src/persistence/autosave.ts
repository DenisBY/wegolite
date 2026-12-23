// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The autosave and restore glue (D-13, D-14, D-15, T-04-48).
 *
 * The snapshot is taken *before* `beginLaunch`, while the state is still
 * docked, so the saved clock is the pre-launch clock and the blob means
 * "resume docked at this clock". Since format 7 (Phase 26.1, D-02) a save holds
 * nothing else: only a docked state is ever snapshotted or restored. The docked
 * pose is never written: `initFlightState` derives it from the layout, which is
 * what keeps the save free of float positions, quaternions and timestamps.
 *
 * `queueAutosave` never throws. A rejected transaction is the store's problem,
 * not the frame's: the game must keep running when IndexedDB is full, blocked or
 * unavailable.
 */

import { createPlayerCombatState } from "../sim/combat/state.js";
import type { PlayerCombatState } from "../sim/combat/state.js";
import { initFlightState } from "../sim/flight/state.js";
import type { FlightState } from "../sim/flight/state.js";
import type { Commodity } from "../content/types.js";
import { emptyCargo } from "../sim/economy/cargo.js";
import type { Market } from "../sim/economy/market.js";
import { NEW_GAME_FUEL, NEW_GAME_RACK } from "../sim/player/profile.js";
import type { PlayerProfile } from "../sim/player/profile.js";
import type { SystemLayout } from "../sim/world/layout.js";
import type { MissileKey } from "../sim/world/limits.js";
import { encodeSave, isEncodedSaveValid } from "./save.js";
import type {
  SaveAllowLists,
  SaveCargoEntry,
  SaveInputs,
  SaveV7,
} from "./save.js";
import type { SaveStore, WriteResult } from "./store.js";

/** The stable identity a save records instead of world coordinates. */
export interface SaveIdentity {
  readonly systemId: string;
  readonly stationKey: string;
}

export interface RestoredGame {
  readonly state: FlightState;
  readonly profile: PlayerProfile;
  /**
   * The saved market snapshot, installed verbatim (D-13). Every format-7 save
   * carries one, and its `seed` is the save's one market seed (D-10 SAVE-R6:
   * no restore regenerates a market from a stored seed).
   */
  readonly market: Market;
}

/**
 * The world lifecycle counter a snapshot records (Phase 11, D-05): the epoch.
 *
 * The session's `WorldLifecycle` satisfies this structurally; persistence does
 * not import app code.
 */
export interface SaveWorldCounters {
  /** The lifecycle epoch of the last world. */
  readonly epoch: number;
}

/**
 * Build the schema inputs from the live state, profile, identities and market.
 *
 * Only a docked state is saved (format 7, D-02). A dead state is refused with
 * a thrown `Error` (DEATH-06): no caller may save a dead player. Every other
 * state that is not docked (`launching`, `inFlight` and any later mode) is
 * refused the same way, so a mode added later fails closed; the session
 * refuses to save while flying before it gets here (plan 26.1-08). The live
 * market's goods are copied verbatim — this function never regenerates a
 * price or a seed.
 *
 * The epoch follows D-05: a docked anchor has no live world (the docked event
 * ends it right after the dock autosave, and a purchase or launch autosave runs
 * with none), so the epoch is the last world's, and the next launch bumps it as
 * the session would have.
 *
 * From the combat state only the standing is saved (Phase 24, D-02): a docked
 * hold holds no pods, because docking merges them into the manifest.
 */
export function snapshotForSave(
  state: FlightState,
  profile: PlayerProfile,
  system: { readonly id: string },
  station: { readonly key: string },
  market: Market,
  commodities: readonly Commodity[],
  counters: SaveWorldCounters,
  combat: Pick<PlayerCombatState, "standing">,
  targetSystemId?: string,
): SaveInputs {
  // DEATH-06: encoding a dead player as docked would resurrect it.
  if (state.mode === "dead") {
    throw new Error("Wegolite: a dead player is never saved.");
  }
  // D-02: the save holds a docked state only; every other mode fails closed.
  if (state.mode !== "docked") {
    throw new Error("Wegolite: only a docked player is saved.");
  }
  // Format 7 saves the length of the rack only, so any other type would come
  // back as a plain missile. Plan 34-09 removes this with format 8.
  if (profile.missiles.some((key) => key !== "EQ_MISSILE")) {
    throw new Error("Wegolite: format 7 saves only plain missiles.");
  }
  const order = new Map(
    commodities.map((commodity) => [commodity.key, commodity.sortOrder]),
  );
  const cargo: SaveCargoEntry[] = Object.entries(profile.cargo)
    .filter(([, quantity]) => quantity > 0)
    .sort(([left], [right]) => {
      const leftOrder = order.get(left) ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = order.get(right) ?? Number.MAX_SAFE_INTEGER;
      return leftOrder === rightOrder
        ? left.localeCompare(right)
        : leftOrder - rightOrder;
    })
    .map(([key, quantity]) => ({ key, quantity }));

  return {
    // `SaveV7Schema.clockSeconds` is an integer; flight advances the clock by
    // `DT` (1/120), so a snapshot taken after any flight is fractional. Floor
    // it at the writer boundary: the save contract must never depend on how
    // long the player flew.
    clockSeconds: Math.floor(state.clockSeconds),
    credits: profile.credits,
    equipment: [...profile.equipment],
    damagedEquipment: [...profile.damagedEquipment],
    cargo,
    fuel: profile.fuel,
    // The count of format 7; plan 34-09 replaces it with the list (format 8).
    missiles: profile.missiles.length,
    passengerBerths: profile.passengerBerths,
    laserMounts: profile.laserMounts,
    ...(targetSystemId === undefined ? {} : { targetSystem: targetSystemId }),
    // The live snapshot (seed + goods) verbatim.
    market,
    systemId: system.id,
    stationKey: station.key,
    epoch: counters.epoch,
    legalStatus: combat.standing.legalStatus,
    kills: combat.standing.kills,
  };
}

/**
 * The combat state a validated save restores (Phase 24, D-02): a fresh
 * pristine state with the saved standing. Every other combat field is
 * per-flight and starts pristine, the hold an empty list of pods: a docked
 * save holds none (format 7, D-02).
 */
export function combatFromSave(
  save: Pick<SaveV7, "legalStatus" | "kills">,
): PlayerCombatState {
  const combat = createPlayerCombatState();
  combat.standing = { legalStatus: save.legalStatus, kills: save.kills };
  return combat;
}

/**
 * Encode and write one snapshot.
 *
 * The returned promise always resolves. A store that rejects is reported as a
 * non-committed result, so no caller can accidentally create an unhandled
 * rejection by firing an autosave at the frame loop. The same semantic
 * validator the parser uses runs first, so a schema-valid but over-capacity
 * snapshot leaves the previous bytes untouched (T-05-19).
 */
export async function queueAutosave(
  store: SaveStore,
  revision: number,
  inputs: SaveInputs,
  allow: SaveAllowLists,
): Promise<WriteResult> {
  try {
    const encoded = encodeSave(inputs);
    // Fail closed: a snapshot this build's own parser would reject must never
    // replace the last good blob. Reporting `invalid-save` leaves the store
    // untouched and the previous save intact.
    if (!isEncodedSaveValid(encoded, allow)) {
      return { committed: false, revision, reason: "invalid-save" };
    }
    return await store.write(encoded, revision);
  } catch (error) {
    return {
      committed: false,
      revision,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Build a profile from a validated save.
 *
 * A blob without the optional hold fields defaults to an empty hold, a full
 * tank, three missiles and no berths. The equipment list is copied as it is:
 * the validator refuses the Phase 4 equipment aliases since save v6.
 */
export function profileFromSave(save: SaveV7): PlayerProfile {
  const cargo = emptyCargo() as Record<string, number>;
  for (const entry of save.cargo ?? []) {
    cargo[entry.key] = entry.quantity;
  }

  return {
    credits: save.credits,
    equipment: [...save.equipment],
    // Damage order is kept (SAVE-09): the list is copied, never re-sorted.
    damagedEquipment: [...save.damagedEquipment],
    cargo,
    fuel: save.fuel ?? NEW_GAME_FUEL,
    // The count of format 7; plan 34-09 replaces it with the list (format 8).
    missiles:
      save.missiles === undefined
        ? [...NEW_GAME_RACK]
        : Array.from({ length: save.missiles }, (): MissileKey => "EQ_MISSILE"),
    passengerBerths: save.passengerBerths ?? 0,
    laserMounts: { ...save.laserMounts },
  };
}

/**
 * Restore a validated save beside its profile and market (D-18).
 *
 * A fresh docked state at the saved clock; the station pose is derived from
 * the layout, never stored. A format-7 save holds only a docked state (D-02),
 * so no restore builds an in-flight state: a scene that starts in flight goes
 * through the `?test=1` flight-start seam (`src/app/session/flight-start.ts`).
 */
export function restoreFromSave(
  save: SaveV7,
  layout: SystemLayout,
  profileFactory: (save: SaveV7) => PlayerProfile,
): RestoredGame {
  const state = initFlightState(layout);
  state.clockSeconds = save.clockSeconds;
  state.mode = "docked";

  return {
    state,
    profile: profileFactory(save),
    market: save.market,
  };
}
