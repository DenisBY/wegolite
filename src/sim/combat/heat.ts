// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cabin heat (DEATH-07, DEATH-08, Phase 30, D-09, D-10): the outside temperature
 * near the sun, the friction of the planet's air and the player's cabin step,
 * exact ports of `-[PlayerEntity doBookkeeping:]` (`PlayerEntity.m:2471-2477`,
 * `2627-2641` and `2656-2675`), and the damage record of a cabin above 256
 * degrees, which the ledger applies (`./ledger.ts`).
 *
 * The sun skim (DEATH-05, D-09) stands here too, because it reads the same
 * closeness to the sun: `stepPlayerSkim` is Oolite's block of `:2642-2653`.
 *
 * Oolite keeps the cabin in a C float (`ship_temperature`) and casts each term
 * it adds to one, so the player's cabin is a float32 here too: `Math.fround`
 * stands exactly where the C code stores or casts to a float, and nowhere else.
 * The outside temperature is a double there and stays one here.
 *
 * The player's cabin has no clamp at 60 and none at 256: the step that crosses
 * 60 may leave it a little below, where it stays. The rule for NPC ships
 * (`ShipEntity.m:2254-2265`) does clamp at 60 and knows no air, so it is a
 * function of its own (`stepNpcTemperature`) and never this one behind a flag;
 * `stepShipHeat` runs it over the live ships (AI-16).
 *
 * Every function is total: a distance, a radius, an insulation or a time step
 * that is zero or not finite heats nothing and throws nothing.
 */

import type { FlightState } from "../flight/state.js";
import { length, lengthSquared, sub } from "../math.js";
import type { Vec3 } from "../math.js";
import { airResistanceAt, MESOSPHERE_DEPTH } from "../world/atmosphere.js";
import { NO_ENTITY, PLANET_ID, PLAYER_ID, SUN_ID } from "../world/ids.js";
import type { Body, SystemLayout } from "../world/layout.js";
import { MAX_FUEL_ACCUMULATOR } from "../world/limits.js";
import type { World } from "../world/world.js";
import { DT } from "../time.js";
import {
  AIR_FRICTION_CUTOFF,
  AIR_FRICTION_FACTOR,
  PLAYER_HEAT_INSULATION,
  SHIP_COOLING_FACTOR,
  SHIP_INSULATION_FACTOR,
  SHIP_MAX_CABIN_TEMP,
  SHIP_MIN_CABIN_TEMP,
  SKIM_FUEL_PER_METRE,
  SKIM_MIN_FLOW_SPEED,
  SKIM_SUN_PROXIMITY,
  SUN_TEMPERATURE,
} from "./constants.js";
import type { HitRecord } from "./ledger.js";
import type { PlayerCombatState } from "./state.js";

/** The C float literals of the two factors. */
const INSULATION_FACTOR = Math.fround(SHIP_INSULATION_FACTOR);
const COOLING_FACTOR = Math.fround(SHIP_COOLING_FACTOR);

/** The C float literal `0.005f`. */
const FRICTION_CUTOFF = Math.fround(AIR_FRICTION_CUTOFF);

/** Lower than this over the planet, 10 km, a ship burns "in the atmosphere". */
const PLANET_HEAT_HEIGHT = 2 * MESOSPHERE_DEPTH;

/**
 * Oolite's `alt1` (`PlayerEntity.m:2633`): the square of the sun's radius over
 * the square of the distance from its centre, 1 at the surface. Not finite when
 * it cannot be computed.
 */
function sunProximity(position: Vec3, sun: Body): number {
  const distanceSquared = lengthSquared(sub(position, sun.position));
  return (sun.radius * sun.radius) / distanceSquared;
}

/**
 * The temperature outside a ship at `position` (`PlayerEntity.m:2631-2634`):
 * 1250 at the sun's surface, falling with the square of the distance from its
 * centre. The planet gives none. 0 when it cannot be computed.
 */
export function outsideTemperature(position: Vec3, sun: Body): number {
  const temperature = SUN_TEMPERATURE * sunProximity(position, sun);
  return Number.isFinite(temperature) ? temperature : 0;
}

/** The outside temperature above which a ship heats at all (`:2663`). */
function heatThreshold(insulation: number): number {
  return Math.fround(insulation * 100);
}

/**
 * Oolite's `air_friction` for an air factor (`PlayerEntity.m:2471-2477`): half
 * of it, and none strictly below 0.005, so the top 50 m of the air do nothing. At
 * 4,950 m both sides of the test are the same float32 and the friction stays.
 */
export function airFriction(airResistanceFactor: number): number {
  const friction = Math.fround(AIR_FRICTION_FACTOR * airResistanceFactor);
  return friction >= FRICTION_CUTOFF ? friction : 0;
}

/** What one cabin step depends on besides the cabin itself. */
export interface CabinStep {
  /** The outside temperature (`outsideTemperature`). */
  readonly outside: number;
  /** Oolite's `air_friction`, `0..0.5` (`airFriction`); 0 outside the air. */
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
  const threshold = heatThreshold(insulation);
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
 * Whether the cabin is heating now (Phase 30, D-01): one more fixed step of
 * `DT` (1/120 s) with this cabin, outside temperature, friction, speed and the
 * ship's live insulation does not end cooler than the cabin is. It calls
 * `stepPlayerCabin` itself, so it holds no second copy of the rule.
 *
 * An equilibrium counts as heating: a cabin that comes to rest at exactly 128
 * degrees, where the step rounds back to the same float32, is still being
 * driven there. Friction above 0 is not enough to say yes: at 4,900 m and 350
 * m/s a cabin that lasers brought to 200 degrees falls to 199.78 in one step,
 * and the warning must not speak of it. A temperature that is not finite is
 * never heating.
 */
export function isCabinHeating(
  temperature: number,
  step: Omit<CabinStep, "dt">,
): boolean {
  if (!Number.isFinite(temperature)) return false;
  return (
    stepPlayerCabin(temperature, { ...step, dt: DT }) >=
    Math.fround(temperature)
  );
}

/**
 * Where a ship at `position` burns, for the game-over screen: the planet while
 * the ship is lower than 10 km over it, else the sun while its heat is above the
 * threshold (the "outside" of the cabin step), else no body.
 *
 * The rule looks at the place, not at what heats on this step, because the cabin
 * stays above 256 for a while after the heat is gone: a ship that pulls up out
 * of the air still burned up in the atmosphere, and one that jumps with a hot
 * cabin must not blame a sun it has left. A planet that is missing, has no
 * radius or is not finite is never the answer.
 */
function heatSource(
  position: Vec3,
  { planet, sun }: { readonly planet?: Body; readonly sun: Body },
  outside: number,
  insulation: number,
): Pick<HitRecord, "source" | "sourcePosition"> {
  if (
    planet !== undefined &&
    planet.radius > 0 &&
    Number.isFinite(planet.radius) &&
    length(sub(position, planet.position)) - planet.radius < PLANET_HEAT_HEIGHT
  ) {
    return { source: PLANET_ID, sourcePosition: { ...planet.position } };
  }
  if (outside > heatThreshold(insulation)) {
    return { source: SUN_ID, sourcePosition: { ...sun.position } };
  }
  return { source: NO_ENTITY, sourcePosition: { ...position } };
}

/**
 * The insulation a step uses (CBT-13): the app's fact when it is a finite
 * number of at least 1, else `PLAYER_HEAT_INSULATION`. An absent, zero, negative
 * or non-finite value must never reach the divisions of the heat rules.
 */
export function playerInsulation(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value >= 1
    ? value
    : PLAYER_HEAT_INSULATION;
}

/**
 * The player's heat for one tick: the cabin takes one step with the friction of
 * the air and the sun's heat at the ship's position, and a cabin that is then
 * above 256 degrees gives the tick's heat record, its new temperature times the
 * length of the step (`PlayerEntity.m:2674-2675`). The record only carries the
 * damage: the ledger applies it and decides the death.
 *
 * The friction is that of the air factor the step before left; this step then
 * leaves its own, from the ship's height and never the camera's. So the heat is
 * one tick behind the height, as in Oolite, where the planet writes the factor
 * and the player's next update reads it. The caller decides when the cabin works
 * (`stepPlayerCombat`).
 */
export function stepPlayerHeat(
  combat: PlayerCombatState,
  player: FlightState,
  layout: SystemLayout,
  dt: number,
  insulation: number = PLAYER_HEAT_INSULATION,
): HitRecord | undefined {
  const { position, speed } = player;
  const outside = outsideTemperature(position, layout.sun);
  combat.cabinTemp = stepPlayerCabin(combat.cabinTemp, {
    outside,
    friction: airFriction(combat.airResistanceFactor),
    speed,
    insulation,
    dt,
  });
  combat.airResistanceFactor = Math.fround(
    airResistanceAt(position, layout.planet),
  );
  if (!(combat.cabinTemp > SHIP_MAX_CABIN_TEMP)) return undefined;
  return {
    kind: "heat",
    target: PLAYER_ID,
    amount: dt * combat.cabinTemp,
    ...heatSource(position, layout, outside, insulation),
  };
}

/**
 * What the sun skim reads of the player's profile (`CombatOptions.skim`). The
 * tank is the profile's and the simulation never holds it.
 */
export interface SkimFacts {
  /** Fuel Scoops are fitted and not damaged (`providesCargoScoop`). */
  readonly working: boolean;
  /** The fuel in the tank, in whole tenths of a light year. */
  readonly fuel: number;
  /** The size of the tank, in the same tenths. */
  readonly capacity: number;
}

/**
 * How many tenths a ship at `position` can skim now, at any speed
 * (`PlayerEntity.m:2643`): the room in its tank with a working scoop near
 * enough to the sun, else 0. A tank that does not hold whole tenths takes none.
 */
function skimRoom(
  position: Vec3,
  sun: Body,
  fact: SkimFacts | undefined,
): number {
  if (fact?.working !== true) return 0;
  const { fuel, capacity } = fact;
  if (!Number.isSafeInteger(capacity)) return 0;
  if (!Number.isSafeInteger(fuel) || fuel < 0 || fuel >= capacity) return 0;
  const proximity = sunProximity(position, sun);
  if (!(proximity > SKIM_SUN_PROXIMITY) || !Number.isFinite(proximity)) {
    return 0;
  }
  return capacity - fuel;
}

/**
 * Whether fuel flows into the tank now: a working scoop, near enough to the
 * sun, room in the tank, and fast enough to collect any (Oolite's
 * `scoopsActive`, `PlayerEntity.m:2646`). For the signs on the HUD, which must
 * not wait for a `fuelScooped` event: at low speed those come ten seconds apart.
 */
export function isSkimming(
  position: Vec3,
  speed: number,
  sun: Body,
  fact: SkimFacts | undefined,
): boolean {
  return speed > SKIM_MIN_FLOW_SPEED && skimRoom(position, sun, fact) > 0;
}

/**
 * The player's sun skim for one tick (`PlayerEntity.m:2643-2653`), and the whole
 * tenths of a light year it gives, never more than fit into the tank. The caller
 * posts them as events, and the app adds them to the profile (D-11).
 *
 * The fuel depends on the metres flown alone, not on the distance from the sun.
 * The fuel charge rate is 1: our ship does not wear. A unit is taken only while
 * the accumulator is strictly above `MAX_FUEL_ACCUMULATOR`, so a step leaves it
 * between 0 and 1, both included, and the first tenth at 350 m/s comes on the
 * 35th step. As in Oolite, what is left stays when the tank is full and when the
 * ship leaves the zone.
 *
 * The loop runs at most as often as the tank has room, whatever the speed or
 * the accumulator, and what is then left is held to the same bounds.
 */
export function stepPlayerSkim(
  combat: PlayerCombatState,
  player: FlightState,
  sun: Body,
  fact: SkimFacts | undefined,
  dt: number,
): number {
  const room = skimRoom(player.position, sun, fact);
  const gain = Math.fround(
    dt * Math.fround(player.speed) * SKIM_FUEL_PER_METRE,
  );
  let accumulator = combat.fuelAccumulator;
  if (room > 0 && gain > 0 && Number.isFinite(gain)) {
    accumulator = Math.fround(accumulator + gain);
  }
  let units = 0;
  while (accumulator > MAX_FUEL_ACCUMULATOR && units < room) {
    accumulator = Math.fround(accumulator - 1);
    units += 1;
  }
  combat.fuelAccumulator =
    accumulator > 0 ? Math.min(accumulator, MAX_FUEL_ACCUMULATOR) : 0;
  return units;
}

/** What one step of an NPC ship's temperature depends on besides itself. */
export type NpcTemperatureStep = Pick<
  CabinStep,
  "outside" | "insulation" | "dt"
>;

/**
 * One step of an NPC ship's temperature (`ShipEntity.m:2254-2265`, AI-16,
 * Phase 30, D-09). The outside heats the ship when it is hotter than both the
 * insulation's threshold and the ship; otherwise a ship above 60 cools toward
 * the outside minus that threshold, and never below 60. There is no air term:
 * Oolite's NPCs take no friction. The insulation is read as the C float it is.
 *
 * The terms are doubles, as in the C code, and the result is stored once as a
 * float32. A ship at or below 60 that the outside does not heat keeps its
 * value exactly, so a pristine 60 stays 60. An insulation or a time step that
 * is zero or not finite, or a result that is not finite, leaves the value as
 * it is.
 */
export function stepNpcTemperature(
  temperature: number,
  { outside, insulation, dt }: NpcTemperatureStep,
): number {
  const ins = Math.fround(insulation);
  if (!(ins > 0) || !(dt > 0)) return temperature;
  const threshold = heatThreshold(ins);
  let next: number;
  if (outside > threshold && outside > temperature) {
    next = Math.fround(
      temperature + ((outside - temperature) * dt * INSULATION_FACTOR) / ins,
    );
  } else if (temperature > SHIP_MIN_CABIN_TEMP) {
    next = Math.fround(
      temperature +
        ((outside - threshold - temperature) * dt * COOLING_FACTOR) / ins,
    );
    if (next < SHIP_MIN_CABIN_TEMP) next = SHIP_MIN_CABIN_TEMP;
  } else {
    return temperature;
  }
  return Number.isFinite(next) ? next : temperature;
}

/** What `stepShipHeat` gives for one step. */
export interface ShipHeatResult {
  /**
   * One `"heat"` record for each ship above 256 degrees after its step, in
   * store order, its source the sun, its amount the step's length times the
   * new temperature. The ledger applies them (`./ledger.ts`).
   */
  readonly records: HitRecord[];
}

/**
 * The heat of every live NPC ship for one step (`ShipEntity.m:2230-2272`,
 * AI-16, Phase 30, D-09): in store order, each ship that is not dead takes one
 * temperature step at its position, with its own insulation, and a ship that
 * is then above 256 degrees gives one heat record (`:2271-2272`). Pods, plates
 * and wrecks never heat, nor do the station and the buoys, which are not in
 * the store (FIDELITY E-425).
 *
 * A temperature is written only when the step changes it, so a ship at rest at
 * 60 keeps its pristine record. Oolite takes the heat damage in the ship's own
 * update before its recharge; here the record goes through the ledger after
 * the recharge, at most one step later (FIDELITY E-422).
 */
export function stepShipHeat(
  world: World,
  layout: SystemLayout,
  dt: number,
): ShipHeatResult {
  const records: HitRecord[] = [];
  const { sun } = layout;
  for (const entity of world.store.live) {
    if (entity.dead || entity.kind !== "ship") continue;
    const temperature = stepNpcTemperature(entity.temperature, {
      outside: outsideTemperature(entity.position, sun),
      insulation: entity.heatInsulation,
      dt,
    });
    if (temperature !== entity.temperature) entity.temperature = temperature;
    if (!(temperature > SHIP_MAX_CABIN_TEMP)) continue;
    records.push({
      kind: "heat",
      target: entity.id,
      source: SUN_ID,
      amount: dt * temperature,
      sourcePosition: { ...sun.position },
    });
  }
  return { records };
}
