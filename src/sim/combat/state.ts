// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's combat state (CBT-04, CBT-05, CBT-06), held beside the flight
 * state and never inside it: `FlightState` fields enter `serializeFlight`, which
 * every pinned golden hashes (RESEARCH Pattern 3).
 *
 * The ident target is an id of the current world only. Dock and jump clear it,
 * and no code outside `src/sim` stores it, because entity ids are unique only
 * within the world that issued them (`src/sim/world/ids.ts`). The pylon targets
 * and the target memory hold such ids too, and the player's death clears them as
 * well (`clearMissileState`).
 *
 * Save v6 (Phase 24, D-02) persists two parts of this state: the standing and
 * the held pods (`hold`). Every other field is per-flight and is not saved:
 * shields, energy, temperatures, timers, view, ident and the fleeing status
 * start pristine on a Load and are set again by the launch and dock resets. The
 * fines mark is not saved either: a Load starts without it (FIDELITY E-359).
 */

import { PLAYER_FLEEING_NONE, isPlayerFleeingStatus } from "./fleeing.js";
import type { PlayerFleeingStatus } from "./fleeing.js";
import { FACINGS, isFacing } from "./mounts.js";
import type { Facing } from "./mounts.js";
import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
  PLAYER_MAX_WEAPON_TEMP,
  SHIP_MIN_CABIN_TEMP,
  SHOT_TIMER_SATURATION_TICKS,
} from "./constants.js";
import { BASE_CAPACITY_PODS, CARGO_BAY_PODS } from "../economy/cargo.js";
import type { HoldPod } from "../economy/cargo.js";
import { canon } from "../hash.js";
import { crewHashText, isCrewRecord } from "../world/crew.js";
import { NO_ENTITY } from "../world/ids.js";
import type { EntityId } from "../world/ids.js";
import {
  COMMODITY_KEY_PATTERN,
  MAX_AIR_RESISTANCE_FACTOR,
  MAX_BOUNTY,
  MAX_COMMODITY_KEY_LENGTH,
  MAX_ECM_TICKS_LEFT,
  MAX_FUEL_ACCUMULATOR,
  MAX_KILL_TALLY,
  MAX_PLAYER_PYLONS,
  MAX_POD_AMOUNT,
  MAX_SHIP_TEMPERATURE,
  PLAYER_TARGET_MEMORY_SIZE,
} from "../world/limits.js";

/** One value per weapon facing. */
export type PerFacing = Record<Facing, number>;

/**
 * The most pods the player's hold may carry in flight: the largest hold, the
 * Cobra Mk III's 20 t plus the Large Cargo Bay's 15 t (D-02). The save schema
 * and `sanitizeCombat` share this bound.
 */
export const MAX_HELD_PODS = BASE_CAPACITY_PODS + CARGO_BAY_PODS;

/**
 * The player's standing with the law (FOUND-20, plan 21-06): Oolite's player
 * bounty, the legal-status score (`PlayerEntity` `legalStatus`; 0 is clean, a
 * fugitive is above 50), and the kill tally (`ship_kills`). Hashed through the
 * combat line so the law is visible to every cadence and golden (pitfall C2).
 * Save v6 saves both (Phase 24, D-02) and a Load restores them. `settleKill`
 * (`./kill-credit.ts`) writes them in flight: the tally for a kill that counts,
 * the mark of 64 for a killed police ship. A ship's script marks or reduces the
 * status through its closed control writes (`ShipControl.markOffender` and
 * `reduceOffence`), and a hyperspace arrival halves it (`./step.ts`). A dock or a
 * launch leaves both alone.
 */
export interface PlayerStanding {
  /** The legal status, an integer `0..MAX_BOUNTY`. */
  legalStatus: number;
  /** The kill tally, an integer `0..MAX_KILL_TALLY`. */
  kills: number;
}

/**
 * Oolite's `missile_status` (`OOMissileStatus`, `PlayerEntity.h:233-238`)
 * without `MISSILE_STATUS_SAFE`, which is the absent member: `armed` is
 * `MISSILE_STATUS_ARMED`, `locked` is `MISSILE_STATUS_TARGET_LOCKED`.
 */
export type PlayerMissileStatus = "armed" | "locked";

/**
 * The player's target memory (D-09): Oolite's `target_memory` and
 * `target_memory_index`. The slots are fixed and never compacted. A target that
 * is already there only moves the index, a new one takes the first blank slot,
 * a full memory advances the index by one and overwrites that slot
 * (`PlayerEntity.m:10808-10825`), and a lost target is blanked in its slot
 * (`:10865-10909`).
 */
export interface PlayerTargetMemory {
  /** Exactly `PLAYER_TARGET_MEMORY_SIZE` slots, `NO_ENTITY` in a blank one. */
  ids: EntityId[];
  /** The current slot, an integer `0..PLAYER_TARGET_MEMORY_SIZE - 1`. */
  index: number;
}

export interface PlayerCombatState {
  /** The current cockpit view, which is also the weapon facing. */
  view: Facing;
  /** Forward shield, `0..BASELINE_SHIELD_LEVEL`. */
  fwdShield: number;
  /** Aft shield, `0..BASELINE_SHIELD_LEVEL`. */
  aftShield: number;
  /** Energy banks, `0..COBRA_MAX_ENERGY`. */
  energy: number;
  /**
   * Cabin temperature, `0..MAX_SHIP_TEMPERATURE`. Above `SHIP_MAX_CABIN_TEMP`
   * (256) the ship burns (`./heat.ts`); Oolite has no upper bound, and this one
   * only keeps a corrupt value out of the hash.
   */
  cabinTemp: number;
  /** Laser temperature per facing, `0..PLAYER_MAX_WEAPON_TEMP`. */
  laserTemp: PerFacing;
  /**
   * Ticks since the last shot per facing, saturating at the start value: the
   * recharge gate's timers, Oolite's per-facing `shot_time`, which only the
   * bookkeeping advances (`PlayerEntity.m:2487-2491`), so they stop while
   * docked.
   */
  shotTicks: PerFacing;
  /**
   * Ticks since the player's last shot on any facing, saturating at
   * `SHOT_TIMER_SATURATION_TICKS`: Oolite's `t - last_shot_time`, an absolute
   * universe time (`ShipEntity.m:10381`, read by the fleeing machine at
   * `PlayerEntity.m:3086-3094`). It advances on every stepped tick, docked
   * included, so it equals the minimum of `shotTicks` until the player docks
   * and runs ahead of it after (review fix F1).
   */
  lastShotTicks: number;
  /** Whether the ident system is engaged. */
  identEngaged: boolean;
  /** The locked ident target, `NO_ENTITY` when none. */
  identTarget: EntityId;
  /** The legal status and kill tally (FOUND-20); never reset by dock or launch. */
  standing: PlayerStanding;
  /**
   * Oolite's `fleeing_status` (`PlayerEntity.h:240-246`), stepped once per
   * stepped tick by `stepFleeing` (`./fleeing.ts`, plan 23.1-06); NONE (0) is
   * pristine. Not saved: a Load starts at NONE, unlike the standing and the
   * hold, which save v6 keeps.
   */
  fleeing: PlayerFleeingStatus;
  /**
   * Oolite's `cargo_dump_time > last_shot_time` (`PlayerEntity.m:3086`): the
   * player dumped cargo after its last shot, which the fleeing machine's CARGO
   * branch reads. A dump sets it (`./jettison.ts`) unless a shot left on the
   * same tick, where Oolite's two times are equal; a shot clears it
   * (`applyShot`) and so does a launch (`cargo_dump_time = 0`,
   * `PlayerEntity.m:418`). A latch and not a comparison of two tick counters,
   * because a saturating counter loses the order after 100 s without a shot
   * and without a dump. False is pristine; not saved.
   */
  cargoDumpedSinceShot: boolean;
  /**
   * Ticks since the last cargo dump, saturating at
   * `SHOT_TIMER_SATURATION_TICKS`: Oolite's `getTime - cargo_dump_time`, which
   * only spaces the dumps (`ShipEntity.m:10871`), so saturating loses nothing.
   * It advances on every stepped tick (`advanceCargoDumpClock`,
   * `./jettison.ts`); a dump sets it to 0 and a launch saturates it
   * (`cargo_dump_time = 0`, `PlayerEntity.m:418`). Saturated is pristine; not
   * saved.
   */
  cargoDumpTicks: number;
  /**
   * Oolite's `being_fined` (`ShipEntity.m:12434-12440`): a police ship has
   * marked the player for fines. Only a hyperspace arrival clears it
   * (`PlayerEntity.m:6980`); docking, paying and launching do not. Absent is
   * pristine; not saved.
   */
  markedForFines?: true;
  /**
   * The cargo pods held in flight (Phase 24, D-02), at most `MAX_HELD_PODS`.
   * Order is state: index 0 is the eject position, where a scooped pod is
   * inserted (`ShipEntity.m:11343`) and from where a dump takes its pod
   * (`dumpCargoItem:nil`, `ShipEntity.m:10866-10900`). Two pods of one
   * commodity stay two entries. Empty is pristine. Saved by v6; the dock and
   * launch resets leave it alone (plan 24-04 adds the launch load and the
   * docking merge).
   */
  hold: HoldPod[];
  /**
   * The player's fuel accumulator (D-07, FOUND-21; plan 27-04): Oolite's player
   * `fuel_accumulator`, 0.0 at start (`PlayerEntity.m:1885`), the part of a
   * tenth of a light year that is not in the tank yet. One value that the sun
   * skim (Phase 30) and the later player injectors (CBT-21) share, as
   * an NPC's `Entity.fuelAccumulator` is shared by its burn and its skim. Held
   * to `0..MAX_FUEL_ACCUMULATOR` by `sanitizeCombat`. The lower bound 0 holds
   * with the injectors too: Oolite's burn and leak loops add 1 for each unit of
   * fuel they take and run only with fuel above 0 (`PlayerEntity.m:2775-2780`,
   * `:2802-2812`; see the `MAX_FUEL_ACCUMULATOR` doc). 0 is pristine. A jump
   * keeps it and `dockReset` sets it to 0, so it needs no save field: a docked
   * state, the only one that is saved, always has it at 0 (Phase 30).
   */
  fuelAccumulator: number;
  /**
   * The air resistance factor the player's cabin heat reads (FOUND-21; plan
   * 27-04): Oolite's Universe-level `airResistanceFactor`. The planet's update
   * writes it from the ship's altitude inside the mesosphere
   * (`OOPlanetEntity.m:568`, clamped to 0..1) and sets it to 0 outside
   * (`:586`); the player's next update reads it as `air_friction = 0.5 x
   * factor`, zeroed below 0.005 (`PlayerEntity.m:2471-2477`). Oolite carries it
   * between updates, so Wegolite carries it as state: each heat step reads it and
   * then writes it as a float32 (`stepPlayerHeat`, `./heat.ts`), and it is 0
   * after a jump (`./step.ts`). The sun's contribution to the cabin is
   * different: Oolite computes it inside each update from the geometry, as a
   * local, so it is not a field. Held to `0..MAX_AIR_RESISTANCE_FACTOR` by `sanitizeCombat`. 0 is
   * pristine. `dockReset` sets it to 0, so it needs no save field, as above.
   */
  airResistanceFactor: number;
  /**
   * Whether the missile of the active pylon is armed or locked on a target
   * (D-09, FOUND-23; plan 34-05): Oolite's `missile_status`
   * (`PlayerEntity.h:233-238`). Absent is safe and pristine. Like the five
   * members below it is hashed and repaired, but neither in the world snapshot
   * nor saved, and nothing sets it yet: Phase 36 does.
   */
  missileStatus?: PlayerMissileStatus;
  /**
   * The selected pylon, an integer `1..MAX_PLAYER_PYLONS - 1`: Oolite's
   * `activeMissile`. Absent is pylon 0 and pristine. Not in the snapshot, not
   * saved; Phase 36 sets it.
   */
  activePylon?: number;
  /**
   * The target of the missile on each pylon, exactly `MAX_PLAYER_PYLONS` slots
   * by pylon index with `NO_ENTITY` where a pylon has no lock. Oolite keeps it
   * on the missile of the pylon (`PlayerEntity.m:10831-10843`, `:5016-5024`).
   * Absent when no pylon has a lock, which is pristine. The ids are ids of the
   * current world only. Not in the snapshot, not saved; Phase 36 sets it, and
   * Phase 40 uses a target per pylon.
   */
  pylonTargets?: EntityId[];
  /**
   * The remembered targets: Oolite's `target_memory`
   * (`PlayerEntity.m:10808-10825`). Absent when every slot is blank, which is
   * pristine: the index decides nothing then, because the next target takes
   * slot 0. The ids are ids of the current world only. Not in the snapshot, not
   * saved; Phase 40 sets it.
   */
  targetMemory?: PlayerTargetMemory;
  /**
   * The ticks the player's E.C.M. still runs, an integer
   * `1..MAX_ECM_TICKS_LEFT`: Oolite's `ecm_in_operation` with `ecm_start_time`
   * (`PlayerEntity.m:2540-2552`). Absent when no E.C.M. runs, which is
   * pristine. Not in the snapshot, not saved; Phase 37 sets it.
   */
  ecmTicksLeft?: number;
  /**
   * Whether the fuel injectors are on: Oolite's `afterburner_engaged`
   * (`PlayerEntity.m:2761-2781`). Absent is off and pristine. Not in the
   * snapshot, not saved; Phase 39 sets it.
   */
  injectorsOn?: true;
}

function perFacing(value: number): PerFacing {
  return { fore: value, aft: value, port: value, starboard: value };
}

/**
 * A fresh docked-and-idle state: view fore, both shields full, energy full,
 * cabin at its 60 floor, every laser cold, every shot timer at its start value
 * (so the first shot is never gated, `PlayerEntity.m:1792-1803`), ident off.
 */
export function createPlayerCombatState(): PlayerCombatState {
  return {
    view: "fore",
    fwdShield: BASELINE_SHIELD_LEVEL,
    aftShield: BASELINE_SHIELD_LEVEL,
    energy: COBRA_MAX_ENERGY,
    cabinTemp: SHIP_MIN_CABIN_TEMP,
    laserTemp: perFacing(0),
    shotTicks: perFacing(SHOT_TIMER_SATURATION_TICKS),
    lastShotTicks: SHOT_TIMER_SATURATION_TICKS,
    identEngaged: false,
    identTarget: NO_ENTITY,
    standing: { legalStatus: 0, kills: 0 },
    fleeing: PLAYER_FLEEING_NONE,
    cargoDumpedSinceShot: false,
    cargoDumpTicks: SHOT_TIMER_SATURATION_TICKS,
    hold: [],
    fuelAccumulator: 0,
    airResistanceFactor: 0,
  };
}

/**
 * Whether the state is field-for-field equal to `createPlayerCombatState()`.
 *
 * The world hash appends the combat line only for a non-pristine state, so a
 * run that never fights hashes exactly as it did before combat existed (the
 * same device as `isNeverSpawned`, Pattern 3).
 */
export function isPristineCombat(state: PlayerCombatState): boolean {
  if (
    state.view !== "fore" ||
    state.fwdShield !== BASELINE_SHIELD_LEVEL ||
    state.aftShield !== BASELINE_SHIELD_LEVEL ||
    state.energy !== COBRA_MAX_ENERGY ||
    state.cabinTemp !== SHIP_MIN_CABIN_TEMP ||
    state.lastShotTicks !== SHOT_TIMER_SATURATION_TICKS ||
    state.identEngaged ||
    state.identTarget !== NO_ENTITY ||
    state.standing.legalStatus !== 0 ||
    state.standing.kills !== 0 ||
    state.fleeing !== PLAYER_FLEEING_NONE ||
    state.cargoDumpedSinceShot ||
    state.cargoDumpTicks !== SHOT_TIMER_SATURATION_TICKS ||
    state.markedForFines !== undefined ||
    state.hold.length !== 0 ||
    state.fuelAccumulator !== 0 ||
    state.airResistanceFactor !== 0 ||
    state.missileStatus !== undefined ||
    state.activePylon !== undefined ||
    state.pylonTargets !== undefined ||
    state.targetMemory !== undefined ||
    state.ecmTicksLeft !== undefined ||
    state.injectorsOn !== undefined
  ) {
    return false;
  }
  for (const facing of FACINGS) {
    if (
      state.laserTemp[facing] !== 0 ||
      state.shotTicks[facing] !== SHOT_TIMER_SATURATION_TICKS
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Clear what the player's missiles are armed for or locked on, and the
 * remembered targets (FOUND-23, T-34-13): the ids are ids of the world that ends
 * at a dock, a launch, a hyperspace arrival or the player's death, and the next
 * world issues the same numbers again. In Oolite `safeAllMissiles` drops the
 * status and the target of every pylon at a dock (`PlayerEntity.m:6279`) and at
 * the start of a jump (`:6498`), and `clearTargetMemory` runs at a dock
 * (`:6281`), a launch (`:6450`) and a witchspace exit (`:6981`).
 */
export function clearMissileState(state: PlayerCombatState): void {
  delete state.missileStatus;
  delete state.pylonTargets;
  delete state.targetMemory;
}

/**
 * Docking (DOCK-10, F7, `PlayerEntity.m:6321-6325`): both shields and the
 * energy banks refill, the four laser temperatures go to 0 and the cabin to 60,
 * and the weapon facing returns to fore (the launch routine does the same,
 * `:6439-6448`, and bookkeeping does not run while docked, so the two routes
 * agree). The ident lock is cleared: its target id is meaningless outside the
 * world that issued it. Shot timers are not reset; Oolite advances them only in
 * bookkeeping (`:2487-2491`). The standing (legal status and kill tally) is not
 * touched: a dock does not clear a bounty or a tally. Nor is the fines mark:
 * Oolite clears `being_fined` only at a hyperspace arrival
 * (`PlayerEntity.m:6980`), so a paid fine leaves it too. The fleeing status is
 * NONE, which the docked alert condition gives in Oolite
 * (`PlayerEntity.m:3082`; plan 23.1-06).
 *
 * The two values carried between heat steps end here (Phase 30), so a session
 * that goes on after docking is the same state as its reload: the air factor,
 * which Oolite has at 0 outside the air too (`OOPlanetEntity.m:586`), and the
 * partial fuel unit, which Oolite keeps within a session and does not save. No
 * step writes either while docked.
 *
 * All six v7 members end here too (FOUND-23). The missile status, the pylon
 * targets and the target memory go through `clearMissileState`, and Oolite
 * switches the injectors off (`PlayerEntity.m:6272`). The active pylon and the
 * running E.C.M. are cleared for the reload rule above, because neither is
 * saved. Oolite differs in both: a dock keeps the pylon, which only a load, a
 * missile purchase and the first mount set to 0 (`:1484`, `:9309`, `:5215`), and
 * the E.C.M. runs out by the universe clock (`:2540-2552`). Nothing sets either
 * yet, so the FIDELITY row comes with the first writer: Phase 36 for the pylon,
 * Phase 37 for the E.C.M.
 */
export function dockReset(state: PlayerCombatState): void {
  state.fwdShield = BASELINE_SHIELD_LEVEL;
  state.aftShield = BASELINE_SHIELD_LEVEL;
  state.energy = COBRA_MAX_ENERGY;
  state.cabinTemp = SHIP_MIN_CABIN_TEMP;
  for (const facing of FACINGS) state.laserTemp[facing] = 0;
  state.view = "fore";
  state.identEngaged = false;
  state.identTarget = NO_ENTITY;
  state.fleeing = PLAYER_FLEEING_NONE;
  state.fuelAccumulator = 0;
  state.airResistanceFactor = 0;
  clearMissileState(state);
  delete state.activePylon;
  delete state.ecmTicksLeft;
  delete state.injectorsOn;
}

/**
 * Launching (`PlayerEntity.m:6439-6448`): the weapon facing returns to fore, the
 * four laser temperatures go to 0 and both shields refill. The dump latch is
 * cleared and the time since the last dump saturated, as loading the pods at a
 * launch sets `cargo_dump_time` to 0 (`PlayerEntity.m:418`). The standing and
 * the fines mark are not touched: only a hyperspace arrival clears the mark
 * (`PlayerEntity.m:6980`).
 *
 * The missile status, the pylon targets and the target memory are cleared
 * (`clearMissileState`): Oolite clears the memory here (`:6450`) and has had no
 * armed missile and no lock since the dock. It touches neither the active pylon
 * nor the E.C.M. nor the injectors in `leaveDock:` (`:6392-6486`), so they stay.
 */
export function launchReset(state: PlayerCombatState): void {
  state.view = "fore";
  for (const facing of FACINGS) state.laserTemp[facing] = 0;
  state.fwdShield = BASELINE_SHIELD_LEVEL;
  state.aftShield = BASELINE_SHIELD_LEVEL;
  state.cargoDumpedSinceShot = false;
  state.cargoDumpTicks = SHOT_TIMER_SATURATION_TICKS;
  clearMissileState(state);
}

/** A finite number clamped to `low..high`, else `fallback`; null when valid. */
function repaired(
  value: number,
  low: number,
  high: number,
  fallback: number,
): number | null {
  if (!Number.isFinite(value)) return fallback;
  if (value < low) return low;
  if (value > high) return high;
  return null;
}

/**
 * Repair the state in place so `canon` never sees a non-finite number
 * (T-13-09). Non-finite shields, energy and cabin return to their pristine
 * values and finite out-of-range ones clamp; a non-finite laser temperature is
 * 0; an unknown view is fore; a timer that is not an integer within
 * `0..SHOT_TIMER_SATURATION_TICKS` (a facing's, `lastShotTicks` or
 * `cargoDumpTicks`) is saturated; a target that is not a uint32 is cleared; a
 * non-boolean ident flag is off; a standing that is not an object is pristine,
 * and a legal status or kill tally that is not an integer within its bound
 * (`MAX_BOUNTY`, `MAX_KILL_TALLY`) is 0, each leaf on its own; a fleeing status
 * that is not one of the five integers `-1..3` is NONE (T-23.1-11); a dump
 * latch that is not a boolean is false (T-24-30); a fines mark that is not
 * `true` is absent (T-25-08); a hold that is not an array
 * is empty, a pod whose commodity is not a non-empty `COMMODITY_KEY_PATTERN`
 * key of at most `MAX_COMMODITY_KEY_LENGTH` or whose amount is not an integer
 * `1..MAX_POD_AMOUNT` is dropped (one repair each), and a hold longer than
 * `MAX_HELD_PODS` keeps its first `MAX_HELD_PODS` pods (one repair); the kept
 * pods keep their order (T-24-04). A non-finite fuel accumulator or air
 * resistance factor (FOUND-21) is 0 and a finite one clamps to
 * `0..MAX_FUEL_ACCUMULATOR` or `0..MAX_AIR_RESISTANCE_FACTOR` (T-27-09).
 *
 * The v7 members (FOUND-23, T-34-11): a missile status that is neither `armed`
 * nor `locked`, an active pylon that is not an integer
 * `1..MAX_PLAYER_PYLONS - 1`, E.C.M. ticks that are not an integer
 * `1..MAX_ECM_TICKS_LEFT` and an injector switch that is not `true` are absent.
 * For the pylon targets and the target memory see `repairPylonTargets` and
 * `repairTargetMemory`. One repair for each member.
 *
 * @returns the number of repaired fields; 0 for a valid state. Idempotent.
 */
export function sanitizeCombat(state: PlayerCombatState): number {
  let count = 0;

  if (!isFacing(state.view)) {
    state.view = "fore";
    count += 1;
  }

  const fwd = repaired(
    state.fwdShield,
    0,
    BASELINE_SHIELD_LEVEL,
    BASELINE_SHIELD_LEVEL,
  );
  if (fwd !== null) {
    state.fwdShield = fwd;
    count += 1;
  }
  const aft = repaired(
    state.aftShield,
    0,
    BASELINE_SHIELD_LEVEL,
    BASELINE_SHIELD_LEVEL,
  );
  if (aft !== null) {
    state.aftShield = aft;
    count += 1;
  }
  const energy = repaired(state.energy, 0, COBRA_MAX_ENERGY, COBRA_MAX_ENERGY);
  if (energy !== null) {
    state.energy = energy;
    count += 1;
  }
  const cabin = repaired(
    state.cabinTemp,
    0,
    MAX_SHIP_TEMPERATURE,
    SHIP_MIN_CABIN_TEMP,
  );
  if (cabin !== null) {
    state.cabinTemp = cabin;
    count += 1;
  }

  for (const facing of FACINGS) {
    const temp = repaired(
      state.laserTemp[facing],
      0,
      PLAYER_MAX_WEAPON_TEMP,
      0,
    );
    if (temp !== null) {
      state.laserTemp[facing] = temp;
      count += 1;
    }
    if (!isTickClock(state.shotTicks[facing])) {
      state.shotTicks[facing] = SHOT_TIMER_SATURATION_TICKS;
      count += 1;
    }
  }
  if (!isTickClock(state.lastShotTicks)) {
    state.lastShotTicks = SHOT_TIMER_SATURATION_TICKS;
    count += 1;
  }

  if (typeof state.identEngaged !== "boolean") {
    state.identEngaged = false;
    count += 1;
  }
  if (!isTargetId(state.identTarget)) {
    state.identTarget = NO_ENTITY;
    count += 1;
  }

  const standing: unknown = state.standing;
  if (typeof standing !== "object" || standing === null) {
    state.standing = { legalStatus: 0, kills: 0 };
    count += 1;
  } else {
    const held = state.standing;
    count += repairStandingLeaf(held, "legalStatus", MAX_BOUNTY);
    count += repairStandingLeaf(held, "kills", MAX_KILL_TALLY);
  }

  if (!isPlayerFleeingStatus(state.fleeing)) {
    state.fleeing = PLAYER_FLEEING_NONE;
    count += 1;
  }
  if (typeof state.cargoDumpedSinceShot !== "boolean") {
    state.cargoDumpedSinceShot = false;
    count += 1;
  }
  if (!isTickClock(state.cargoDumpTicks)) {
    state.cargoDumpTicks = SHOT_TIMER_SATURATION_TICKS;
    count += 1;
  }
  const mark: unknown = state.markedForFines;
  if (mark !== undefined && mark !== true) {
    delete state.markedForFines;
    count += 1;
  }
  const accumulator = repaired(
    state.fuelAccumulator,
    0,
    MAX_FUEL_ACCUMULATOR,
    0,
  );
  if (accumulator !== null) {
    state.fuelAccumulator = accumulator;
    count += 1;
  }
  const air = repaired(
    state.airResistanceFactor,
    0,
    MAX_AIR_RESISTANCE_FACTOR,
    0,
  );
  if (air !== null) {
    state.airResistanceFactor = air;
    count += 1;
  }

  count += repairHold(state);

  const status: unknown = state.missileStatus;
  if (status !== undefined && status !== "armed" && status !== "locked") {
    delete state.missileStatus;
    count += 1;
  }
  const pylon: unknown = state.activePylon;
  if (pylon !== undefined && !isIntegerIn(pylon, 1, MAX_PLAYER_PYLONS - 1)) {
    delete state.activePylon;
    count += 1;
  }
  count += repairPylonTargets(state);
  count += repairTargetMemory(state);
  const ecmTicks: unknown = state.ecmTicksLeft;
  if (ecmTicks !== undefined && !isIntegerIn(ecmTicks, 1, MAX_ECM_TICKS_LEFT)) {
    delete state.ecmTicksLeft;
    count += 1;
  }
  const injectors: unknown = state.injectorsOn;
  if (injectors !== undefined && injectors !== true) {
    delete state.injectorsOn;
    count += 1;
  }
  return count;
}

/** Whether `value` is an integer within `low..high`. */
function isIntegerIn(
  value: unknown,
  low: number,
  high: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= low &&
    value <= high
  );
}

/**
 * Whether `value` can stand in a target slot of the player: an entity id as a
 * uint32, `NO_ENTITY` and the static ids included, because the ident locks the
 * ids 3 to 5 (`./ident.ts`).
 */
function isTargetId(value: unknown): value is EntityId {
  return isIntegerIn(value, 0, 0xffffffff);
}

/** Whether no slot of `ids` holds anything but `NO_ENTITY`; a hole is no blank. */
function isBlank(ids: readonly unknown[]): boolean {
  for (const id of ids) if (id !== NO_ENTITY) return false;
  return true;
}

/**
 * The pylon-target part of `sanitizeCombat`; returns the number of repairs. A
 * list with no lock means absent and is removed without a repair, whatever its
 * length. Otherwise a value that is no array is removed, an invalid id becomes
 * `NO_ENTITY`, and a list of another length is cut or filled with `NO_ENTITY` to
 * `MAX_PLAYER_PYLONS` slots, so one state has one text (T-34-12).
 */
function repairPylonTargets(state: PlayerCombatState): number {
  const held: unknown = state.pylonTargets;
  if (held === undefined) return 0;
  if (!Array.isArray(held)) {
    delete state.pylonTargets;
    return 1;
  }
  if (isBlank(held)) {
    delete state.pylonTargets;
    return 0;
  }
  let wrong = held.length !== MAX_PLAYER_PYLONS;
  const targets: EntityId[] = [];
  for (let pylon = 0; pylon < MAX_PLAYER_PYLONS; pylon += 1) {
    const id: unknown = held[pylon];
    if (isTargetId(id)) targets.push(id);
    else {
      targets.push(NO_ENTITY);
      wrong = true;
    }
  }
  if (!wrong) return 0;
  if (isBlank(targets)) delete state.pylonTargets;
  else state.pylonTargets = targets;
  return 1;
}

/**
 * The target-memory part of `sanitizeCombat`; returns the number of repairs. A
 * value without an `ids` array of exactly `PLAYER_TARGET_MEMORY_SIZE` slots is
 * removed (T-34-12), and 16 blank slots mean absent and are removed without a
 * repair. An invalid id, and the later one of two equal ids, becomes
 * `NO_ENTITY` in its own slot, so no other slot moves; an index that is not an
 * integer within the slots is 0.
 */
function repairTargetMemory(state: PlayerCombatState): number {
  const held: unknown = state.targetMemory;
  if (held === undefined) return 0;
  if (
    typeof held !== "object" ||
    held === null ||
    !("ids" in held) ||
    !Array.isArray(held.ids) ||
    held.ids.length !== PLAYER_TARGET_MEMORY_SIZE
  ) {
    delete state.targetMemory;
    return 1;
  }
  const slots: readonly unknown[] = held.ids;
  if (isBlank(slots)) {
    delete state.targetMemory;
    return 0;
  }
  let wrong = false;
  const ids: EntityId[] = [];
  for (const id of slots) {
    if (isTargetId(id) && (id === NO_ENTITY || !ids.includes(id))) ids.push(id);
    else {
      ids.push(NO_ENTITY);
      wrong = true;
    }
  }
  let index = 0;
  if ("index" in held && isIntegerIn(held.index, 0, ids.length - 1)) {
    index = held.index;
  } else wrong = true;
  if (!wrong) return 0;
  if (isBlank(ids)) delete state.targetMemory;
  else state.targetMemory = { ids, index };
  return 1;
}

/**
 * Whether a value is a valid held pod (see `sanitizeCombat`); the same rule
 * holds for a pod an NPC scooped (`../world/sanitize.ts`). A pod's crew
 * (FOUND-21) is absent (or undefined) or a valid `CrewRecord`.
 */
export function isHeldPod(pod: unknown): pod is HoldPod {
  if (
    typeof pod !== "object" ||
    pod === null ||
    !("commodity" in pod) ||
    !("amount" in pod)
  ) {
    return false;
  }
  const { commodity, amount } = pod;
  const crew: unknown = "crew" in pod ? pod.crew : undefined;
  return (
    (crew === undefined || isCrewRecord(crew)) &&
    typeof commodity === "string" &&
    commodity.length > 0 &&
    commodity.length <= MAX_COMMODITY_KEY_LENGTH &&
    COMMODITY_KEY_PATTERN.test(commodity) &&
    typeof amount === "number" &&
    Number.isInteger(amount) &&
    amount >= 1 &&
    amount <= MAX_POD_AMOUNT
  );
}

/**
 * Strip an invalid crew (FOUND-21) from a pod in place, before the pod check,
 * so the pod itself survives; true when a crew was stripped (one repair). A
 * pod whose crew is absent, undefined or valid is left alone.
 */
export function stripInvalidPodCrew(pod: unknown): boolean {
  if (typeof pod !== "object" || pod === null || !("crew" in pod)) {
    return false;
  }
  if (pod.crew === undefined || isCrewRecord(pod.crew)) return false;
  delete pod.crew;
  return true;
}

/** The hold part of `sanitizeCombat`; returns the number of repairs. */
function repairHold(state: PlayerCombatState): number {
  const hold: unknown = state.hold;
  if (!Array.isArray(hold)) {
    state.hold = [];
    return 1;
  }
  let stripped = 0;
  for (const pod of state.hold) {
    if (stripInvalidPodCrew(pod)) stripped += 1;
  }
  const valid = state.hold.filter((pod) => isHeldPod(pod));
  let count = stripped + state.hold.length - valid.length;
  if (valid.length > MAX_HELD_PODS) {
    valid.length = MAX_HELD_PODS;
    count += 1;
  }
  if (count > 0) state.hold = valid;
  return count;
}

/** The smallest per-facing shot timer: the ticks since the last shot in flight. */
function minShotTicks(shotTicks: PerFacing): number {
  return Math.min(
    shotTicks.fore,
    shotTicks.aft,
    shotTicks.port,
    shotTicks.starboard,
  );
}

/** Whether a tick clock is an integer within `0..SHOT_TIMER_SATURATION_TICKS`. */
function isTickClock(ticks: number): boolean {
  return (
    Number.isInteger(ticks) &&
    ticks >= 0 &&
    ticks <= SHOT_TIMER_SATURATION_TICKS
  );
}

/** One standing leaf held to an integer `0..max`, else 0; `-0` becomes 0 (no repair). */
function repairStandingLeaf(
  standing: PlayerStanding,
  key: keyof PlayerStanding,
  max: number,
): number {
  const value: unknown = standing[key];
  if (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= max
  ) {
    standing[key] = value === 0 ? 0 : value;
    return 0;
  }
  standing[key] = 0;
  return 1;
}

/**
 * Canonical text: one `combat=` line, fixed field order, every number through
 * `canon`, never `JSON.stringify`. Throws on a non-finite number, so call
 * `sanitizeCombat` first. The standing (FOUND-20, plan 21-06) is the optional
 * part, `|std:<legalStatus>,<kills>`, printed only while it is not pristine,
 * the fleeing status (plan 23.1-06) the optional part `|flee:<status>`, printed
 * only while it is not NONE, and `lastShotTicks` the optional part after it,
 * `|last:<ticks>`, printed only while it differs from the smallest per-facing
 * timer (only after a dock, review fix F1), which the `shot:` part already
 * carries otherwise. The dump latch (Phase 24, D-03) is the optional part
 * `|dsl:true`, printed only while it is set, and the time since the last dump
 * the part after it, `|dump:<ticks>`, printed only while it is not saturated.
 * The fines mark (Phase 25) is the optional part `|fine:true`, printed only
 * while it is set. The player's fuel accumulator and air resistance factor
 * (FOUND-21, plan 27-04) are the optional parts after it, `|facc:<value>` and
 * then `|air:<value>`, each printed only while it is not 0.
 * The held pods (D-02) are the optional part after them,
 * `|hold:<commodity>,<amount>;...` in list order, printed only while the hold
 * is not empty; a pod with a crew (FOUND-21) adds `+<crew>` (`crewHashText`)
 * after its amount. A commodity key cannot hold `,`, `;`, `|` or `+`
 * (`COMMODITY_KEY_PATTERN`), so the text is unambiguous.
 * The v7 members (FOUND-23, plan 34-05) are the optional parts after the hold,
 * each printed only while it is present: `|mst:<status>`, `|pyl:<index>`,
 * `|ptg:<the 4 ids>`, `|tmem:<index>;<the 16 ids>` (the ids joined by commas),
 * `|ecm:<ticks>` and `|inj:on`. The order of all parts is fixed, and a new part
 * goes after the last one. A state that never set
 * any of them prints the text it printed before (pristine-omit, D-08).
 */
export function serializeCombat(state: PlayerCombatState): string {
  const temps = FACINGS.map((facing) => canon(state.laserTemp[facing]));
  const shots = FACINGS.map((facing) => canon(state.shotTicks[facing], 0));
  const parts = [
    `combat=view:${state.view}`,
    `shield:${canon(state.fwdShield)},${canon(state.aftShield)}`,
    `energy:${canon(state.energy)}`,
    `cabin:${canon(state.cabinTemp)}`,
    `temp:${temps.join(",")}`,
    `shot:${shots.join(",")}`,
    `ident:${String(state.identEngaged)}:${canon(state.identTarget, 0)}`,
  ];
  const { legalStatus, kills } = state.standing;
  if (legalStatus !== 0 || kills !== 0) {
    parts.push(`std:${canon(legalStatus, 0)},${canon(kills, 0)}`);
  }
  if (state.fleeing !== PLAYER_FLEEING_NONE) {
    parts.push(`flee:${canon(state.fleeing, 0)}`);
  }
  if (state.lastShotTicks !== minShotTicks(state.shotTicks)) {
    parts.push(`last:${canon(state.lastShotTicks, 0)}`);
  }
  if (state.cargoDumpedSinceShot) parts.push("dsl:true");
  if (state.cargoDumpTicks !== SHOT_TIMER_SATURATION_TICKS) {
    parts.push(`dump:${canon(state.cargoDumpTicks, 0)}`);
  }
  if (state.markedForFines === true) parts.push("fine:true");
  if (state.fuelAccumulator !== 0) {
    parts.push(`facc:${canon(state.fuelAccumulator)}`);
  }
  if (state.airResistanceFactor !== 0) {
    parts.push(`air:${canon(state.airResistanceFactor)}`);
  }
  if (state.hold.length > 0) {
    const pods = state.hold.map(
      (pod) =>
        `${pod.commodity},${canon(pod.amount, 0)}${pod.crew === undefined ? "" : `+${crewHashText(pod.crew)}`}`,
    );
    parts.push(`hold:${pods.join(";")}`);
  }
  if (state.missileStatus !== undefined) {
    parts.push(`mst:${state.missileStatus}`);
  }
  if (state.activePylon !== undefined) {
    parts.push(`pyl:${canon(state.activePylon, 0)}`);
  }
  if (state.pylonTargets !== undefined) {
    parts.push(`ptg:${idList(state.pylonTargets)}`);
  }
  if (state.targetMemory !== undefined) {
    const { ids, index } = state.targetMemory;
    parts.push(`tmem:${canon(index, 0)};${idList(ids)}`);
  }
  if (state.ecmTicksLeft !== undefined) {
    parts.push(`ecm:${canon(state.ecmTicksLeft, 0)}`);
  }
  if (state.injectorsOn === true) parts.push("inj:on");
  return parts.join("|");
}

/** The ids of a target list, joined by commas in slot order. */
function idList(ids: readonly EntityId[]): string {
  return ids.map((id) => canon(id, 0)).join(",");
}
