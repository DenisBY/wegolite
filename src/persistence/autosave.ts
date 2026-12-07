// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The autosave and restore glue (D-13, D-14, D-15, T-04-48).
 *
 * The snapshot is taken *before* `beginLaunch`, while the state is still
 * docked, so the saved clock is the pre-launch clock and the blob declares
 * `mode: "docked"` ("resume docked at this clock"). The docked pose is never
 * written: `initFlightState` derives it from the layout, which is what keeps the
 * save free of float positions, quaternions and timestamps.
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
import { quat, normalize, vec } from "../sim/math.js";
import { NEW_GAME_FUEL, NEW_GAME_MISSILES } from "../sim/player/profile.js";
import type { PlayerProfile } from "../sim/player/profile.js";
import type { SystemLayout } from "../sim/world/layout.js";
import { encodeSave, isEncodedSaveValid } from "./save.js";
import {
  FRESH_WORLD_NEXT_ENTITY_ID,
  LEGACY_BERTH_ALIAS,
  LEGACY_MISSILE_ALIAS,
} from "./save.js";
import type {
  SaveAllowLists,
  SaveCargoEntry,
  SaveInputs,
  SaveV5,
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
   * The authoritative market snapshot, when the blob carried one. A v2
   * canonical save always does; only a direct v1 migration has a seed instead.
   */
  readonly market?: Market;
  /**
   * The persisted market seed, when the blob carried one. A v1 migration and a
   * seed-only write do; a canonical v2 write carries the snapshot instead.
   */
  readonly marketSeed?: number;
}

/**
 * The world lifecycle counters a snapshot records (Phase 11, D-01, D-05).
 *
 * The session's `WorldLifecycle` satisfies this structurally; persistence does
 * not import app code.
 */
export interface SaveWorldCounters {
  /** The lifecycle epoch: the last world's when docked, the anchor's in flight. */
  readonly epoch: number;
  /** The post-populate counter of the leg's world, or undefined without one. */
  readonly anchorNextEntityId: number | undefined;
}

/**
 * Build the schema inputs from the live state, profile, identities and market.
 *
 * A dead state is refused with a thrown `Error` (DEATH-06): the schema cannot
 * hold it and no caller may save a dead player.
 *
 * `mode` is `inFlight` only for a live in-flight state: a `launching` snapshot
 * is encoded as `docked`, because v2 has no `launching` mode and the pre-launch
 * segment anchor is taken before the transition (D-17). The live market's goods
 * are copied verbatim — this function never regenerates a price or a seed.
 *
 * The counters follow D-05. A docked anchor has no live world: the docked event
 * ends it right after the dock autosave, and a purchase or launch autosave runs
 * with none. So every docked save writes the counter every new world starts
 * from, and all triggers give the same bytes. The epoch is the last world's, and
 * the next launch bumps it as the session would have. An in-flight save writes
 * the anchor world's counter, never the live one.
 *
 * From the combat state only the standing and the held pods are saved (v6,
 * Phase 24, D-02); the pods are copied pod by pod in their order, so a later
 * change to the live hold cannot reach the inputs.
 */
export function snapshotForSave(
  state: FlightState,
  profile: PlayerProfile,
  system: { readonly id: string },
  station: { readonly key: string },
  market: Market | undefined,
  commodities: readonly Commodity[],
  counters: SaveWorldCounters,
  combat: Pick<PlayerCombatState, "standing" | "hold">,
  targetSystemId?: string,
): SaveInputs {
  // DEATH-06: the save schema has no dead mode, and encoding a dead player as
  // docked would resurrect it. Refuse before the mode mapping below.
  if (state.mode === "dead") {
    throw new Error("Wegolite: a dead player is never saved.");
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

  const mode = state.mode === "inFlight" ? "inFlight" : "docked";

  return {
    // `SaveV5Schema.clockSeconds` is an integer; flight advances the clock by
    // `DT` (1/120), so a snapshot taken after any flight is fractional. Floor
    // it at the writer boundary: the save contract must never depend on how
    // long the player flew.
    clockSeconds: Math.floor(state.clockSeconds),
    credits: profile.credits,
    equipment: [...profile.equipment],
    damagedEquipment: [...profile.damagedEquipment],
    cargo,
    fuel: profile.fuel,
    missiles: profile.missiles,
    passengerBerths: profile.passengerBerths,
    laserMounts: profile.laserMounts,
    mode,
    ...(targetSystemId === undefined ? {} : { targetSystem: targetSystemId }),
    // The canonical encoding: the live snapshot (seed + goods) verbatim.
    ...(market === undefined ? {} : { market }),
    ...(mode === "inFlight"
      ? {
          flight: {
            position: [
              state.position.x,
              state.position.y,
              state.position.z,
            ] as [number, number, number],
            orientation: [
              state.orientation.w,
              state.orientation.x,
              state.orientation.y,
              state.orientation.z,
            ] as [number, number, number, number],
            speed: state.speed,
            pitchRate: state.pitchRate,
            rollRate: state.rollRate,
            torus: state.torus.engaged,
          },
        }
      : {}),
    systemId: system.id,
    stationKey: station.key,
    epoch: counters.epoch,
    nextEntityId:
      mode === "inFlight"
        ? (counters.anchorNextEntityId ?? FRESH_WORLD_NEXT_ENTITY_ID)
        : FRESH_WORLD_NEXT_ENTITY_ID,
    legalStatus: combat.standing.legalStatus,
    kills: combat.standing.kills,
    pods: combat.hold.map((pod) => ({
      commodity: pod.commodity,
      amount: pod.amount,
    })),
  };
}

/**
 * The combat state a validated save restores (v6, Phase 24, D-02): a fresh
 * pristine state with the saved standing and a copy of the saved pods in their
 * order. Every other combat field is per-flight and starts pristine.
 */
export function combatFromSave(
  save: Pick<SaveV5, "legalStatus" | "kills" | "pods">,
): PlayerCombatState {
  const combat = createPlayerCombatState();
  combat.standing = { legalStatus: save.legalStatus, kills: save.kills };
  combat.hold = save.pods.map((pod) => ({
    commodity: pod.commodity,
    amount: pod.amount,
  }));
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

/** The Phase 4 alias count rule: explicit plus at most one alias. */
function effectiveCount(
  explicit: number | undefined,
  hasAlias: boolean,
  fallback: number,
): number {
  if (explicit !== undefined) return explicit + (hasAlias ? 1 : 0);
  return hasAlias ? 1 : fallback;
}

/**
 * Build a profile from a validated save.
 *
 * A field-less Phase 4 blob defaults to an empty hold, a full tank, three
 * missiles and no berths. The Phase 4 equipment aliases are folded into their
 * counts and removed from the equipment list; the dump is canonical from then
 * on.
 */
export function profileFromSave(save: SaveV5): PlayerProfile {
  const equipment: string[] = [];
  let hasBerthAlias = false;
  let hasMissileAlias = false;
  for (const key of save.equipment) {
    if (key === LEGACY_BERTH_ALIAS) {
      hasBerthAlias = true;
      continue;
    }
    if (key === LEGACY_MISSILE_ALIAS) {
      hasMissileAlias = true;
      continue;
    }
    equipment.push(key);
  }

  const cargo = emptyCargo() as Record<string, number>;
  for (const entry of save.cargo ?? []) {
    cargo[entry.key] = entry.quantity;
  }

  return {
    credits: save.credits,
    equipment,
    // Damage order is kept (SAVE-09): the list is copied, never re-sorted.
    damagedEquipment: [...save.damagedEquipment],
    cargo,
    fuel: save.fuel ?? NEW_GAME_FUEL,
    missiles: effectiveCount(save.missiles, hasMissileAlias, NEW_GAME_MISSILES),
    passengerBerths: effectiveCount(save.passengerBerths, hasBerthAlias, 0),
    laserMounts: { ...save.laserMounts },
  };
}

/**
 * Restore a validated save beside its profile and market (D-18).
 *
 * Docked: a fresh docked state at the saved clock; the station pose is derived
 * from the layout, never stored. In-flight: the normalized saved pose, speed,
 * rates, torus and clock with mode `inFlight`, `dockArmed` true,
 * `stationAngle` 0, `launchElapsed` 0, `impulse` 0 and `compassMode` `auto`.
 * `dockArmed` is true for the same reason an arrival arms it: an in-flight save
 * always holds a pose outside the station corridor, and a disarmed latch would
 * let the tunnel-end clamp move that restored pose on its first fixed step.
 * `launchElapsed` is 0 because the only in-flight producer is the post-arrival
 * save, whose producer also writes 0; the field is read only while
 * `mode === "launching"`, so this preserves the saved producer exactly.
 */
export function restoreFromSave(
  save: SaveV5,
  layout: SystemLayout,
  profileFactory: (save: SaveV5) => PlayerProfile,
): RestoredGame {
  const state = initFlightState(layout);
  state.clockSeconds = save.clockSeconds;

  if (save.mode === "inFlight" && save.flight !== undefined) {
    const pose = save.flight;
    state.position = vec(pose.position[0], pose.position[1], pose.position[2]);
    // D-16: normalize on read; the validator guarantees a non-zero length.
    state.orientation = normalize(
      quat(
        pose.orientation[0],
        pose.orientation[1],
        pose.orientation[2],
        pose.orientation[3],
      ),
    );
    state.speed = pose.speed;
    state.pitchRate = pose.pitchRate;
    state.rollRate = pose.rollRate;
    // Never persist a mid-torus factor: restoring 1 is the only safe value.
    state.torus = {
      engaged: pose.torus,
      factor: 1,
      massLocked: false,
      lastFactor: 1,
    };
    state.mode = "inFlight";
    // The saved pose is outside the corridor, so the latch is armed (see
    // applyWitchpointArrival): the tunnel-end clamp must not act on it.
    state.dockArmed = true;
    state.stationAngle = 0;
    state.launchElapsed = 0;
    state.impulse = vec(0, 0, 0);
    state.compassMode = "auto";
  } else {
    state.mode = "docked";
  }

  return {
    state,
    profile: profileFactory(save),
    ...(save.market === undefined ? {} : { market: save.market }),
    ...(save.marketSeed === undefined ? {} : { marketSeed: save.marketSeed }),
  };
}
