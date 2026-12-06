// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's fleeing status (AI-04, plan 23.1-06): Oolite's heuristic of
 * whether the player is running away, which the AI reads through
 * `ship.isFleeing` (`fleeingStatus >= PLAYER_FLEEING_CARGO`,
 * `OOJSShip.m:982-986`) and the threat assessment (`OOJSShip.m:3904-3906`).
 *
 * The machine is `PlayerEntity.m:3081-3097`, the tail of
 * `updateAlertCondition`, which `update:` runs at its start, before the
 * frame's controls, fire, flight and bookkeeping (`PlayerEntity.m:2384-2432`).
 * `stepSim` runs `stepFleeing` once per stepped tick in the world branch, on
 * inputs it took before the tick's flight and combat steps (review fix F1):
 * the alert condition, the speed, the energy, the shields and the elapsed
 * ticks since the last shot as the previous tick left them, so a change made
 * on tick N (a shot, a throttle, a recharge) is first seen on tick N + 1, as
 * Oolite's next update sees it.
 *
 * Oolite measures `last_shot_time` in seconds against the universe clock. Here
 * the elapsed time is whole ticks (`PlayerCombatState.lastShotTicks`, which
 * runs while docked like the universe clock, saturating at
 * `SHOT_TIMER_SATURATION_TICKS`, 100 s, above the 10 s window, so a player who
 * never fired reads as not recent). The two strict comparisons stay strict:
 * `last_shot_time + 10 > t` is `ticks < FLEE_WINDOW_TICKS` and
 * `last_shot_time + 10 < t` is `ticks > FLEE_WINDOW_TICKS`; at exactly 10 s
 * both are false, as in Oolite.
 */

import { TICKS_PER_SECOND } from "../ai/time.js";
import { BASELINE_SHIELD_LEVEL, COBRA_MAX_ENERGY } from "./constants.js";

/** `PLAYER_FLEEING_UNLIKELY` (`PlayerEntity.h:241`). */
export const PLAYER_FLEEING_UNLIKELY = -1;
/** `PLAYER_FLEEING_NONE` (`PlayerEntity.h:242`): the pristine status. */
export const PLAYER_FLEEING_NONE = 0;
/** `PLAYER_FLEEING_MAYBE` (`PlayerEntity.h:243`). */
export const PLAYER_FLEEING_MAYBE = 1;
/** `PLAYER_FLEEING_CARGO` (`PlayerEntity.h:244`): the first status `isFleeing` reports. */
export const PLAYER_FLEEING_CARGO = 2;
/** `PLAYER_FLEEING_LIKELY` (`PlayerEntity.h:245`). */
export const PLAYER_FLEEING_LIKELY = 3;

/** Oolite's `OOPlayerFleeingStatus` (`PlayerEntity.h:240-246`). */
export type PlayerFleeingStatus =
  | typeof PLAYER_FLEEING_UNLIKELY
  | typeof PLAYER_FLEEING_NONE
  | typeof PLAYER_FLEEING_MAYBE
  | typeof PLAYER_FLEEING_CARGO
  | typeof PLAYER_FLEEING_LIKELY;

/** Whether `value` is one of the five statuses (the sanitizer's test). */
export function isPlayerFleeingStatus(
  value: unknown,
): value is PlayerFleeingStatus {
  return (
    value === PLAYER_FLEEING_UNLIKELY ||
    value === PLAYER_FLEEING_NONE ||
    value === PLAYER_FLEEING_MAYBE ||
    value === PLAYER_FLEEING_CARGO ||
    value === PLAYER_FLEEING_LIKELY
  );
}

/**
 * The 10-second window of the machine (`last_shot_time + 10`,
 * `PlayerEntity.m:3088-3096`) in ticks: 1200 at 120 Hz.
 */
export const FLEE_WINDOW_TICKS = 10 * TICKS_PER_SECOND;

/** Oolite's `ALERT_CONDITION_*` (`ShipEntity.h:169-172`). */
const ALERT_CONDITION_DOCKED = 0;
const ALERT_CONDITION_GREEN = 1;
const ALERT_CONDITION_YELLOW = 2;
const ALERT_CONDITION_RED = 3;

/** What one step of the machine reads besides the status itself. */
export interface FleeingInputs {
  /** The player's alert condition, 0 docked, 1 green, 2 yellow, 3 red (`cond`). */
  readonly alert: number;
  /**
   * Whole ticks since the player's last shot on any facing, as Oolite's update
   * start sees `t - last_shot_time` (`PlayerCombatState.lastShotTicks` before
   * the tick's combat step).
   */
  readonly ticksSinceShot: number;
  /** The player's speed (`flightSpeed`), m/s. */
  readonly speed: number;
  /** The player's top speed (`maxFlightSpeed`), m/s. */
  readonly maxSpeed: number;
  /** The energy banks (`energy`); the maximum is `COBRA_MAX_ENERGY`. */
  readonly energy: number;
  /** The forward shield (`forward_shield`); the maximum is `BASELINE_SHIELD_LEVEL`. */
  readonly fwdShield: number;
  /** The aft shield (`aft_shield`); the maximum is `BASELINE_SHIELD_LEVEL`. */
  readonly aftShield: number;
  /**
   * Oolite's `cargo_dump_time > last_shot_time`: the player jettisoned cargo
   * after its last shot. Wegolite has no jettison before Phase 24, so the
   * caller passes false (todo
   * `.planning/todos/pending/2026-12-04-player-fleeing-cargo-branch.md`).
   */
  readonly cargoDumpedSinceShot: boolean;
}

/**
 * One update of the player's fleeing status: `PlayerEntity.m:3081-3097`, the
 * else-if chain in source order, first match wins. Pure.
 *
 * The player's `maxEnergy` is `COBRA_MAX_ENERGY` and both shield maxima are
 * `BASELINE_SHIELD_LEVEL` (no shield boosters in Wegolite). `energy ==
 * maxEnergy` stays an exact comparison.
 */
export function stepFleeing(
  status: PlayerFleeingStatus,
  inputs: FleeingInputs,
): PlayerFleeingStatus {
  const { alert, ticksSinceShot, speed, maxSpeed, energy } = inputs;
  const maxEnergy = COBRA_MAX_ENERGY;
  // `last_shot_time + 10 > t` and `last_shot_time + 10 < t`.
  const shotRecently = ticksSinceShot < FLEE_WINDOW_TICKS;
  const shotLongAgo = ticksSinceShot > FLEE_WINDOW_TICKS;
  const red = alert === ALERT_CONDITION_RED;
  const fast = speed > 0.75 * maxSpeed;

  // 3082: docked, green, or yellow with full energy.
  if (
    alert === ALERT_CONDITION_DOCKED ||
    alert === ALERT_CONDITION_GREEN ||
    (alert === ALERT_CONDITION_YELLOW && energy === maxEnergy)
  ) {
    return PLAYER_FLEEING_NONE;
  }
  // 3084: UNLIKELY recovers above 60 % energy or below red.
  if (
    status === PLAYER_FLEEING_UNLIKELY &&
    (energy > maxEnergy * 0.6 || !red)
  ) {
    return PLAYER_FLEEING_NONE;
  }
  // 3086: MAYBE or UNLIKELY dumped cargo after its last shot.
  if (
    (status === PLAYER_FLEEING_MAYBE || status === PLAYER_FLEEING_UNLIKELY) &&
    inputs.cargoDumpedSinceShot
  ) {
    return PLAYER_FLEEING_CARGO;
  }
  // 3088: MAYBE fired within 10 s.
  if (status === PLAYER_FLEEING_MAYBE && shotRecently) {
    return PLAYER_FLEEING_NONE;
  }
  // 3090: LIKELY fired within 10 s.
  if (status === PLAYER_FLEEING_LIKELY && shotRecently) {
    return PLAYER_FLEEING_UNLIKELY;
  }
  // 3092: NONE at red, not firing for 10 s, above 75 % of top speed.
  if (status === PLAYER_FLEEING_NONE && red && shotLongAgo && fast) {
    return PLAYER_FLEEING_MAYBE;
  }
  // 3094: MAYBE or CARGO on the same terms with low energy and a weak shield.
  if (
    (status === PLAYER_FLEEING_MAYBE || status === PLAYER_FLEEING_CARGO) &&
    red &&
    shotLongAgo &&
    fast &&
    energy < maxEnergy * 0.5 &&
    (inputs.fwdShield < BASELINE_SHIELD_LEVEL * 0.25 ||
      inputs.aftShield < BASELINE_SHIELD_LEVEL * 0.25)
  ) {
    return PLAYER_FLEEING_LIKELY;
  }
  return status;
}

/**
 * Oolite's `isFleeing` for the player: `fleeingStatus >= PLAYER_FLEEING_CARGO`
 * (`OOJSShip.m:982-984`, and the threat assessment's `OOJSShip.m:3904-3906`).
 */
export function isPlayerFleeing(status: PlayerFleeingStatus): boolean {
  return status >= PLAYER_FLEEING_CARGO;
}
