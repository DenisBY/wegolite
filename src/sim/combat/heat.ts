// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cabin heat (DEATH-07, Phase 30, D-09): the outside temperature near the sun
 * and the player's cabin step, exact ports of `-[PlayerEntity doBookkeeping:]`
 * (`PlayerEntity.m:2627-2641` and `2656-2672`).
 *
 * Oolite keeps the cabin in a C float (`ship_temperature`) and casts each term
 * it adds to one, so the player's cabin is a float32 here too: `Math.fround`
 * stands exactly where the C code stores or casts to a float, and nowhere else.
 * The outside temperature is a double there and stays one here.
 *
 * The player's cabin has no clamp at 60 and none at 256: the step that crosses
 * 60 may leave it a little below, where it stays. The rule for NPC ships
 * (`ShipEntity.m:2254-2265`) does clamp at 60 and knows no air, so it is a
 * function of its own and never this one behind a flag.
 *
 * Every function is total: a distance, a radius, an insulation or a time step
 * that is zero or not finite heats nothing and throws nothing.
 */

import type { FlightState } from "../flight/state.js";
import { lengthSquared, sub } from "../math.js";
import type { Vec3 } from "../math.js";
import type { Body, SystemLayout } from "../world/layout.js";
import {
  PLAYER_HEAT_INSULATION,
  SHIP_COOLING_FACTOR,
  SHIP_INSULATION_FACTOR,
  SHIP_MIN_CABIN_TEMP,
  SUN_TEMPERATURE,
} from "./constants.js";
import type { PlayerCombatState } from "./state.js";

/** The C float literals of the two factors. */
const INSULATION_FACTOR = Math.fround(SHIP_INSULATION_FACTOR);
const COOLING_FACTOR = Math.fround(SHIP_COOLING_FACTOR);

/**
 * The temperature outside a ship at `position` (`PlayerEntity.m:2631-2634`):
 * 1250 at the sun's surface, falling with the square of the distance from its
 * centre. The planet gives none. 0 when it cannot be computed.
 */
export function outsideTemperature(position: Vec3, sun: Body): number {
  const distanceSquared = lengthSquared(sub(position, sun.position));
  const temperature =
    SUN_TEMPERATURE * ((sun.radius * sun.radius) / distanceSquared);
  return Number.isFinite(temperature) ? temperature : 0;
}

/** What one cabin step depends on besides the cabin itself. */
export interface CabinStep {
  /** The outside temperature (`outsideTemperature`). */
  readonly outside: number;
  /** Oolite's `air_friction`, `0..0.5`; 0 outside the air. */
  readonly friction: number;
  /** The ship's speed in m/s. Only the friction reads it. */
  readonly speed: number;
  /** The ship's heat insulation, 1 without Heat Shielding. */
  readonly insulation: number;
  /** The length of the step in seconds. */
  readonly dt: number;
}

/**
 * One step of the player's cabin temperature (`PlayerEntity.m:2661-2672`).
 *
 * The air's friction heats first. Then the outside heats the cabin when it is
 * hotter than both the insulation's threshold and the cabin; otherwise a cabin
 * above 60 cools toward the outside minus that threshold, at a much faster
 * rate. A better insulation slows both and raises the threshold. The result may
 * lie a little below 60 (the step that crosses it) and above 256: there is no
 * clamp.
 *
 * A speed of 0, or one that is not finite, switches off the friction alone, so
 * the sun heats a ship at rest.
 */
export function stepPlayerCabin(temperature: number, step: CabinStep): number {
  const { outside, friction, speed, insulation, dt } = step;
  if (!(insulation > 0) || !(dt > 0)) return temperature;
  const delta = Math.fround(dt / insulation);
  const threshold = Math.fround(insulation * 100);
  // All float operands in C, so every product is rounded, not only the sum.
  const wind = Math.fround(Math.fround(speed) * Math.fround(friction));
  let cabin = Math.fround(temperature);
  if (wind > 0 && Number.isFinite(wind)) {
    cabin = Math.fround(cabin + Math.fround(wind * delta));
  }
  if (outside > threshold && outside > cabin) {
    cabin = Math.fround(
      cabin + Math.fround((outside - cabin) * INSULATION_FACTOR * delta),
    );
  } else if (cabin > SHIP_MIN_CABIN_TEMP) {
    cabin = Math.fround(
      cabin +
        Math.fround((outside - threshold - cabin) * COOLING_FACTOR * delta),
    );
  }
  return Number.isFinite(cabin) ? cabin : temperature;
}

/**
 * The player's heat for one tick: the cabin takes one step with the sun's heat
 * at the ship's position. The friction is 0 until plan 30-02 brings the air.
 * The caller decides when the cabin works (`stepPlayerCombat`).
 */
export function stepPlayerHeat(
  combat: PlayerCombatState,
  player: FlightState,
  layout: SystemLayout,
  dt: number,
): void {
  combat.cabinTemp = stepPlayerCabin(combat.cabinTemp, {
    outside: outsideTemperature(player.position, layout.sun),
    friction: 0,
    speed: player.speed,
    insulation: PLAYER_HEAT_INSULATION,
    dt,
  });
}
