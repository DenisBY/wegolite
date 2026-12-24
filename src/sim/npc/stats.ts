// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The per-kind flight stats the steering reads (AI-01, plan 14-09).
 *
 * The compiled NPC records carry them (`maxFlightSpeed`, `maxFlightRoll`,
 * `maxFlightPitch`, `thrust`, `forwardWeapon`) and the Phase 12 ship masses
 * carry the mass; the app hands the sim one list per world through step
 * options, keyed by `specKey`, and the steering asks for one row per ship.
 * The sim never imports content: this module declares the type and the lookup
 * only, and a type-only import is the single door the content side may use.
 *
 * `statsFor` copies the linear scan and the finite-number guard of `massOf`
 * (`../world/ship-field.ts`, T-12-10): a missing table, a missing row or a row
 * with a value outside its domain falls back to Oolite's stock defaults
 * (`ShipEntity.m:263-270`), so the steering never reads a corrupt number.
 */

import type { Commodity } from "../../content/types.js";
import { isMountKey, NO_LASER } from "../combat/mounts.js";
import type { LaserMounts, MountKey } from "../combat/mounts.js";
import type { ScoopFacts } from "../combat/scoop.js";
import type { DockGeometry } from "../dock/geometry.js";
import type { FlightMode } from "../flight/state.js";
import type { PlayerLaw } from "../law/legal-status.js";
import { vec } from "../math.js";
import type { Vec3 } from "../math.js";
import { createRngState, forkSeed, rngNext } from "../rng.js";
import type {
  DebrisContent,
  DebrisContext,
  PodMarketEntry,
} from "../world/debris.js";
import type { EntityId } from "../world/ids.js";
import { MAX_ENTITY_MAGNITUDE, MAX_STEER_RATE } from "../world/limits.js";
import type { Neighbourhood, NeighbourSystem } from "../world/neighbourhood.js";
import type { PopulationRecord } from "../world/population/groups.js";
import type {
  RepopulatorRates,
  SystemFacts,
} from "../world/population/plan.js";
import type { AutoAiTable } from "../world/population/spawn.js";
import type { ShipMass } from "../world/ship-field.js";
import type { WarheadTable } from "../world/warheads.js";
import {
  DEFAULT_MAX_FLIGHT_PITCH,
  DEFAULT_MAX_FLIGHT_ROLL,
  DEFAULT_MAX_FLIGHT_SPEED,
  DEFAULT_THRUST,
} from "./constants.js";

/** One ship kind's flight stats. */
export interface NpcFlightStats {
  readonly specKey: string;
  /** Metres per second (`max_flight_speed`). */
  readonly maxFlightSpeed: number;
  /** Radians per second (`max_flight_roll`). */
  readonly maxFlightRoll: number;
  /** Radians per second (`max_flight_pitch`). */
  readonly maxFlightPitch: number;
  /** The speed ramp's thrust (`thrust`). */
  readonly thrust: number;
  /** The ship's mass (`mass`); 0 when the record has none. */
  readonly mass: number;
  /** The forward weapon's equipment key (`forward_weapon_type`). */
  readonly forwardWeapon: MountKey;
  /**
   * The aft weapon's equipment key (`aft_weapon_type`); absent means none.
   * `flightTableFrom` always sets it. Read by the aft-weapon tripwire and by
   * Phase 23's aft attack branches (CBT-19); no steering reads it yet. The
   * compiled records mount no port or starboard weapon.
   */
  readonly aftWeapon?: MountKey;
  /**
   * Where a dumped pod leaves the ship (`aft_eject_position`), in Wegolite's
   * local axes; absent for a kind that authors none (`../world/npc-dump.ts`).
   */
  readonly aftEjectPosition?: Vec3;
  /**
   * Where a missile leaves the ship (`missile_launch_position`), in Wegolite's
   * local axes; absent for a kind that authors none, which takes Oolite's
   * default (`missileLaunchPose`, `../world/missile-launch.ts`).
   */
  readonly missileLaunchPosition?: Vec3;
  /**
   * Where the ship's tractor pulls a scooped pod (`scoop_position`, Oolite's
   * `tractor_position`), in Wegolite's local axes; absent reads as the ship's
   * centre (`../combat/scoop.ts`, `npcTractorHauler`).
   */
  readonly scoopPosition?: Vec3;
}

/**
 * Oolite's stock stats for a ship that authors none (`ShipEntity.m:263-270`),
 * with no mass and no forward weapon.
 */
export const OOLITE_DEFAULT_FLIGHT_STATS: NpcFlightStats = Object.freeze({
  specKey: "",
  maxFlightSpeed: DEFAULT_MAX_FLIGHT_SPEED,
  maxFlightRoll: DEFAULT_MAX_FLIGHT_ROLL,
  maxFlightPitch: DEFAULT_MAX_FLIGHT_PITCH,
  thrust: DEFAULT_THRUST,
  mass: 0,
  forwardWeapon: "EQ_WEAPON_NONE",
  aftWeapon: "EQ_WEAPON_NONE",
});

function inRange(value: number, max: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= max;
}

/**
 * Whether a row holds only values the steering may read: the five numbers in
 * their domains and a `forwardWeapon` inside the mount vocabulary (the weapon
 * range lookup indexes the laser table by it). `statsFor` and `massFor` share
 * this one predicate, so a row is usable for flight and proximity alike or for
 * neither.
 */
function isUsable(row: NpcFlightStats): boolean {
  return (
    inRange(row.maxFlightSpeed, MAX_ENTITY_MAGNITUDE) &&
    inRange(row.maxFlightRoll, MAX_STEER_RATE) &&
    inRange(row.maxFlightPitch, MAX_STEER_RATE) &&
    inRange(row.thrust, MAX_ENTITY_MAGNITUDE) &&
    inRange(row.mass, MAX_ENTITY_MAGNITUDE) &&
    isMountKey(row.forwardWeapon) &&
    (row.aftWeapon === undefined || isMountKey(row.aftWeapon))
  );
}

/**
 * The usable stats of `specKey`, or `OOLITE_DEFAULT_FLIGHT_STATS` when the
 * table is absent, has no row for it or the row holds a value outside its
 * domain. A linear scan over a list of at most nine kinds: no Map, no
 * allocation.
 */
export function statsFor(
  table: readonly NpcFlightStats[] | undefined,
  specKey: string,
): NpcFlightStats {
  if (table === undefined) return OOLITE_DEFAULT_FLIGHT_STATS;
  for (let i = 0; i < table.length; i += 1) {
    const row = table[i];
    if (row !== undefined && row.specKey === specKey) {
      return isUsable(row) ? row : OOLITE_DEFAULT_FLIGHT_STATS;
    }
  }
  return OOLITE_DEFAULT_FLIGHT_STATS;
}

/**
 * One compiled role category (the content build's role-category table, from
 * Oolite's `role-categories.plist`): `Ship.roleIsInCategory(role, category)`
 * is true exactly when `roles` lists `role` (`OOJSShip.m`,
 * `ShipStaticRoleIsInCategory`).
 */
export interface AiRoleCategory {
  readonly category: string;
  readonly roles: readonly string[];
}

/** The AI's facts of the ship kind `specKey`; undefined when none has that key. */
export function shipKindFor(
  kinds: readonly AiShipKind[] | undefined,
  specKey: string,
): AiShipKind | undefined {
  return kinds?.find((kind) => kind.specKey === specKey);
}

/**
 * Whether the NPC `id` was fitted with a scoop: Oolite's fuzzy boolean
 * `has_scoop` (`ShipEntity.m:338`), `randf() < probability`
 * (`OOFuzzyBooleanFromObject`, `OOCollectionExtractors.m:1143-1167`). Oolite
 * rolls it once at set-up. Here the roll is the first draw of the ship's own
 * "scoop" fork, so every read of one ship gives the same answer and nothing is
 * stored.
 */
export function npcHasScoop(
  worldSeed: number,
  id: EntityId,
  probability: number,
): boolean {
  return (
    rngNext(createRngState(forkSeed(worldSeed, id, "scoop"))) < probability
  );
}

/**
 * What the AI reads of one ship kind's compiled NPC record (the lazy NPC catalogue):
 * `maxCargo` is Oolite's `max_cargo` (`cargoSpaceCapacity`), `hasScoop` its
 * `has_scoop`, the probability that a ship of the kind is fitted with
 * `EQ_FUEL_SCOOPS` (which provides `EQ_CARGO_SCOOPS`, `equipment.plist`);
 * `npcHasScoop` rolls it for one ship.
 *
 * Plan 23-37 adds the hull facts Oolite's `ShipThreatAssessment`
 * (`OOJSShip.m:3797-3916`, ported into the view by plan 23-38) reads:
 * `weaponFacings`, `turretCount`, the weapon type of each facing and
 * `missileCapacity`.
 */
export interface AiShipKind {
  readonly specKey: string;
  readonly maxCargo: number;
  readonly hasScoop: number;
  /**
   * Oolite's `hasHyperspaceMotor` (`ShipEntity.m`, `hyperspace_motor`,
   * default YES): the compiled record's `hyperspaceMotor` (plan 23-14; the
   * witchspace conditions read it).
   */
  readonly hyperspaceMotor: boolean;
  /**
   * Oolite's `weaponFacings` (`ShipEntity.m:2901-2904`): the `weapon_facings`
   * mask, forward 1, aft 2, port 4, starboard 8 (`OOTypes.h:196-206`), always
   * within 0..15 (`ShipEntity.m:298`).
   */
  readonly weaponFacings: number;
  /**
   * Oolite's `turretCount` (`ShipEntity.m:6076-6087`): the number of the hull's
   * ball-turret subentities.
   */
  readonly turretCount: number;
  /**
   * The weapon type of each facing, as `weaponTypeIDForFacing:strict:` reads it
   * (`ShipEntity.m:2906-2941`). The compiled record already holds no weapon on
   * a facing whose `weapon_facings` bit is clear (`ShipEntity.m:299-306`).
   */
  readonly weapons: LaserMounts;
  /**
   * Oolite's `missileCapacity` (`ShipEntity.m:3521-3524`): the hull's
   * `max_missiles`. The capacity only: the zero-missiles spawn rule (FIDELITY
   * E-194) sets the load, never the capacity.
   */
  readonly missileCapacity: number;
  /**
   * Oolite's `has_escape_pod` as the record compiled it (Phase 32): the
   * probability that a ship of the kind is fitted with an escape pod
   * (`ShipEntity.m:320-341`, a fuzzy boolean), which
   * `npcHasEscapePod` (`../world/pod-fit.ts`) rolls for one ship. Absent reads
   * 0: no ship of the kind has a pod.
   */
  readonly hasEscapePod?: number;
  /**
   * The hull's role tokens as compiled (`roles`, each a role with an optional
   * weight in brackets, as in `"interceptor"` or `"trader(0.375)"`). The
   * abandonment's crew rule reads them to tell an interceptor hull among the
   * populated station patrol (`../world/abandon.ts`). Absent reads as none.
   */
  readonly roles?: readonly string[];
}

/**
 * The system facts the priority AI reads through the view (Phase 23, plan
 * 23-04), supplied by the app as `StepOptions.aiSystem` (plan 23-24) and carried
 * into the world step as `NpcStepFacts.system`. The sim never imports content:
 * every list here is handed in by the caller.
 *
 * - `systemId`, `galaxy`, `government`, `economy`: Oolite's `system.ID`,
 *   `galaxyNumber`, `system.info.government` and `system.info.economy`.
 * - `neighbourhood`: the frozen `buildNeighbourhood` of the system
 *   (`systemsInRange`, `distanceToSystem`).
 * - `chart`: the current galaxy's system records, for `routeToSystem`
 *   (`Universe.m:7783-7904` walks every system's neighbours, which the
 *   neighbourhood of one system does not hold).
 * - `goods` and `market`: the commodity records (each carries Oolite's
 *   `price_economic`, `peak_export` and `peak_import`) and the system's
 *   first-generation market quantities, for the hold draw of plan 23-14 and
 *   `conditionCargoIsProfitableHere`.
 * - `roleCategories`: the compiled role categories (`shipInRoleCategory`).
 * - `shipKinds`: the per-kind cargo capacity and scoop chance (`cargoSpace`,
 *   `equipment`) and the hull facts of the threat assessment (plan 23-37),
 *   built by `aiShipKindsFrom`.
 */
/**
 * What the main station's launches read (plan 25-14, D-01): the compiled
 * records that carry the role `police` or `interceptor`, which
 * `newShipWithRole:` picks from (`StationEntity.m:1342-1346`, `:1401-1407`),
 * the system's raw plist `techlevel`, which `setEquivalentTechLevel:`
 * receives (`Universe.m:1600`) and both role draws compare with, and the
 * system index a new ship calls home. Read-only; absent with traffic or the AI
 * off, and then the station decides and launches nothing.
 */
export interface StationLaunchFacts {
  readonly records: readonly PopulationRecord[];
  readonly techlevel: number;
  readonly systemIndex: number;
}

/**
 * What the repopulator reads (Phase 26, WORLD-19): the system's repopulator
 * rates (`repopulatorRates`), the system facts its builders read, the
 * populator records they pick from, in catalogue order, and the role-to-AI
 * table (`autoAImap.plist`) the new ships fly. Read-only; absent unless the
 * app asks for repopulation with traffic and the AI on, and then the
 * repopulation clock never arms (`repopulate`).
 */
export interface RepopulationFacts {
  readonly rates: RepopulatorRates;
  readonly system: SystemFacts;
  readonly records: readonly PopulationRecord[];
  readonly autoAi: AutoAiTable;
}

export interface AiSystemFacts {
  readonly systemId: number;
  readonly galaxy: number;
  readonly government: number;
  readonly economy: number;
  readonly neighbourhood: Neighbourhood;
  readonly chart: readonly NeighbourSystem[];
  readonly goods: readonly Commodity[];
  readonly market: readonly PodMarketEntry[];
  readonly roleCategories: readonly AiRoleCategory[];
  readonly shipKinds: readonly AiShipKind[];
}

/** The fields of a compiled NPC record `aiShipKindsFrom` reads. */
export interface AiShipKindRecord {
  readonly key: string;
  readonly maxCargo: number;
  readonly hasScoop: number;
  readonly weaponFacings: number;
  readonly turretCount: number;
  readonly forwardWeapon: string;
  readonly aftWeapon: string;
  readonly portWeapon: string;
  readonly starboardWeapon: string;
  readonly maxMissiles: number;
  readonly hyperspaceMotor: boolean;
  /** The record's `hasEscapePod`; absent in a record that carries none. */
  readonly hasEscapePod?: number;
  /** The record's `roles`; absent in a record that carries none. */
  readonly roles?: readonly string[];
}

/** Oolite's `VALID_WEAPON_FACINGS` (`OOTypes.h:196-206`): the default and the mask. */
const VALID_WEAPON_FACINGS = 15;

/**
 * Oolite's `SHIPENTITY_MAX_MISSILES` (`ShipEntity.h:79`), the cap on
 * `max_missiles` (`ShipEntity.m:327-328`); the NPC schema bounds `maxMissiles`
 * by the same 32.
 */
const SHIPENTITY_MAX_MISSILES = 32;

/** A facing's weapon key, or none when the record names no mount key. */
function mountOf(weapon: string): MountKey {
  return isMountKey(weapon) ? weapon : NO_LASER;
}

/**
 * Oolite's `missileCapacity` (`ShipEntity.m:3521-3524`), which returns the
 * hull's `max_missiles`: a non-finite or negative value reads 0, a fraction is
 * floored, and the result is bounded by `SHIPENTITY_MAX_MISSILES`.
 */
function missileCapacityOf(capacity: number): number {
  return Number.isFinite(capacity) && capacity > 0
    ? Math.min(Math.floor(capacity), SHIPENTITY_MAX_MISSILES)
    : 0;
}

/**
 * The one builder of `AiSystemFacts.shipKinds`: compiled NPC records to a
 * frozen list keyed by spec key. A value outside its domain falls back to
 * Oolite's default, so the AI never reads a corrupt fact:
 *
 * - a `maxCargo` that is not a finite positive number becomes 0, a fraction is
 *   floored;
 * - `hasScoop` needs no fallback: the roll answers no for a probability below
 *   0 or not a number, and yes above 1, as Oolite's does;
 * - `weaponFacings` is masked with 15, as `ShipEntity.m:298` masks it, and a
 *   value that is not an integer becomes `VALID_WEAPON_FACINGS`, 15;
 * - a `turretCount` that is not a non-negative integer becomes 0;
 * - a weapon key outside the mount vocabulary reads as no weapon, as
 *   `flightTableFrom` treats an unknown forward weapon;
 * - a `maxMissiles` that is not a finite positive number becomes a capacity
 *   of 0, a fraction is floored, and the capacity is at most 32;
 * - `hasEscapePod` needs no fallback, as `hasScoop` needs none; it and `roles`
 *   are copied only when the record carries them.
 */
export function aiShipKindsFrom(
  records: readonly AiShipKindRecord[],
): readonly AiShipKind[] {
  return Object.freeze(
    records.map((record) =>
      Object.freeze({
        specKey: record.key,
        maxCargo:
          Number.isFinite(record.maxCargo) && record.maxCargo > 0
            ? Math.floor(record.maxCargo)
            : 0,
        hasScoop: record.hasScoop,
        hyperspaceMotor: record.hyperspaceMotor === true,
        weaponFacings: Number.isInteger(record.weaponFacings)
          ? record.weaponFacings & VALID_WEAPON_FACINGS
          : VALID_WEAPON_FACINGS,
        turretCount:
          Number.isInteger(record.turretCount) && record.turretCount >= 0
            ? record.turretCount
            : 0,
        weapons: Object.freeze({
          fore: mountOf(record.forwardWeapon),
          aft: mountOf(record.aftWeapon),
          port: mountOf(record.portWeapon),
          starboard: mountOf(record.starboardWeapon),
        }),
        // The one read of the record's `maxMissiles` under `src/sim/`, the
        // missiles tripwire's single exemption (plan 23-37). It is the
        // capacity, never the load: every NPC still spawns with no missile
        // (FIDELITY E-194).
        missileCapacity: missileCapacityOf(record.maxMissiles),
        ...(record.hasEscapePod === undefined
          ? {}
          : { hasEscapePod: record.hasEscapePod }),
        ...(record.roles === undefined
          ? {}
          : { roles: Object.freeze([...record.roles]) }),
      }),
    ),
  );
}

/**
 * The player's hold in pods (plan 23.1-07): `capacity` is Oolite's
 * `maxAvailableCargoSpace` (`ShipEntity.m:7198-7201`) and `held` the pods on
 * board (`cargoQuantityOnBoard`), which may pass the capacity in a corrupt
 * hold. `npcStepFactsFor` in `../sim.ts` builds them each stepped tick.
 */
export interface PlayerHoldFacts {
  readonly capacity: number;
  readonly held: number;
}

/**
 * The player's hull facts of Oolite's `ShipThreatAssessment`
 * (`OOJSShip.m:3797-3916`, `../world/threat.ts`; plan 23-38), which live in the
 * player's flight config, fit and equipment, outside the world.
 * `npcStepFactsFor` in `../sim.ts` builds them each stepped tick.
 */
export interface PlayerThreatFacts {
  /**
   * The Cobra's `maxFlightSpeed`: `FlightConfig.maxSpeed`, the cobra3-player
   * record's `max_flight_speed` (350 m/s).
   */
  readonly maxFlightSpeed: number;
  /** The Cobra's `maxEnergy`: `COBRA_MAX_ENERGY` (256). */
  readonly maxEnergy: number;
  /** The Cobra's `missileCapacity`: its four pylons, `MAX_MISSILES`. */
  readonly missileCapacity: number;
  /**
   * The laser fitted on each facing, `StepOptions.combat.mounts`; every
   * facing empty when the step has no combat options. The Cobra mounts all
   * four facings (cobra3-player `weapon_facings` 15).
   */
  readonly weapons: LaserMounts;
  /** The player owns `EQ_ECM` (`StepOptions.equipment`; Oolite's `hasECM`). */
  readonly hasEcm: boolean;
  /** The player owns `EQ_FUEL_INJECTION` (Oolite's `hasFuelInjection`). */
  readonly hasFuelInjection: boolean;
}

/**
 * The read-only facts the world step hands to the steering (AI-01, plan 14-11).
 * Both lists come from the compiled NPC records through `StepOptions`
 * (`npcFlight`, `hyperspace.shipMasses`), never from a command. The player's
 * collision radius is not a fact: it is the compiled constant
 * `PLAYER_COLLISION_RADIUS_M`.
 *
 * Phase 23 (plan 23-04) adds the facts the view cannot compute itself:
 * `system` (from `StepOptions.aiSystem`) and `playerIdentTarget`, the
 * player's locked ident target (`PlayerCombatState.identTarget`; Oolite's
 * ident lock sets the player's primary target, `PlayerEntity.m:3739-3746`).
 * `npcStepFactsFor` in `../sim.ts` fills both and omits an absent one, so a
 * world that never passes them reads nothing new.
 *
 * Plan 23-34 adds the player's alert condition (`playerAlert`) and kill tally
 * (`playerScore`), which live in the player's flight and combat state, outside
 * the world. Plan 23-38 adds the player's hull facts of the threat
 * assessment (`playerThreat`).
 *
 * Plan 23-17 adds what the docking stand-in (`../world/departure.ts`, D-01)
 * reads of the station and the docking ships: the main station's port
 * (`dock`, `StepOptions.dock`) and the NPC hulls' compiled bounding boxes
 * (`hulls`, `CombatOptions.debris.hulls`, Oolite model axes). Both are static
 * content loaded with the NPC traffic; without either the stand-in answers
 * no docking request and captures no ship. The launch occupancy test also
 * reads the debris models (`debris`, `CombatOptions.debris`) to weigh the
 * wrecks, pods and plates near the port as Oolite does.
 */
export interface NpcStepFacts {
  /** One row per ship kind, from `flightTableFrom`. */
  readonly flight?: readonly NpcFlightStats[];
  /** The Phase 12 compiled masses, the fallback of `massFor`. */
  readonly masses?: readonly ShipMass[];
  /**
   * The compiled missile facts by type (Phase 35, `StepOptions.warheads`);
   * absent with traffic off, and then no missile is launched.
   */
  readonly warheads?: WarheadTable;
  /** The priority AI's system facts; absent until the app supplies them (plan 23-24). */
  readonly system?: AiSystemFacts;
  /** The player's locked ident target; absent when none is locked. */
  readonly playerIdentTarget?: EntityId;
  /**
   * The player's alert condition as Oolite's `player.alertCondition` reads it
   * (`PlayerEntity.m:5117-5137`): 0 docked, else 1 green, 2 yellow or 3 red
   * from the flight alert flags, built as the HUD's condition light builds
   * them. Absent when the step has no combat state to read the energy and
   * cabin temperature from; `WorldView.alertCondition(PLAYER_ID)` then reads 1.
   */
  readonly playerAlert?: number;
  /**
   * Oolite's `player.score`, the kill tally (`PlayerCombatState.standing.kills`;
   * `src/Core/Scripting/OOJSPlayer.m:198-199`,
   * `src/Core/Entities/PlayerEntityScriptMethods.m:40-43`). Absent (read as 0)
   * when there is no combat state or the tally is 0.
   */
  readonly playerScore?: number;
  /**
   * The player's hull facts of `WorldView.threatAssessment(PLAYER_ID, full)`
   * (plan 23-38). Absent when the step has no combat state or no flight
   * config; the player then answers 0.
   */
  readonly playerThreat?: PlayerThreatFacts;
  /**
   * The range in metres of the player's laser on the current view's facing
   * (`currentWeaponStats`, `PlayerEntity.m:5426-5433`), which
   * `WorldView.targetWeaponRange(PLAYER_ID)` reports (plan 23.1-05). Absent
   * (read as 0) without a combat state or when that facing holds no laser.
   */
  readonly playerWeaponRange?: number;
  /**
   * The player's hold as `cargoSpaceCapacity` and `cargoSpaceUsed` read it
   * (`OOJSShip.m:836-846`), from the step's internal-damage facts
   * (`CombatOptions.internalDamage`: `capacityPods` is
   * `maxAvailableCargoSpace`, one pod per held pod), which
   * `WorldView.cargoSpace(PLAYER_ID)` reports and a pirate's victim scan reads
   * (`oolite-priorityai.js:2302`, plan 23.1-07). Absent (read as an empty
   * hold of capacity 0) when the step carries no such facts.
   */
  readonly playerHold?: PlayerHoldFacts;
  /**
   * The player's cargo scoop (CBT-11, Phase 24): the app's fitting
   * (`CombatOptions.scoop`) and the pods held as the world step begins
   * (`combat.hold.length`), which the tractor reads. Absent without a combat
   * state or without that fitting; then no pod is towed to the player.
   */
  readonly playerScoop?: ScoopFacts;
  /**
   * Oolite's `isFleeing` for the player, `fleeingStatus >= PLAYER_FLEEING_CARGO`
   * (`OOJSShip.m:982-986`, 3904-3906), from `PlayerCombatState.fleeing` after
   * this tick's `stepFleeing` (`../combat/fleeing.ts`, plan 23.1-06), which
   * `WorldView.isFleeing(PLAYER_ID)` and the player's threat hull read. Absent
   * (read as false) when the player is not fleeing or the step has no combat
   * state.
   */
  readonly playerFleeing?: boolean;
  /**
   * The player's standing with the law (Phase 25, K5): the live combat state
   * itself, never a copy, so a ship reads what another wrote earlier in the
   * tick. `WorldView.playerStanding` and `WorldView.markedForFines` read it.
   * Absent without a combat state; the player then reads as clean.
   */
  readonly playerLaw?: PlayerLaw;
  /** The main station's port (plan 23-17); absent with no dock geometry. */
  readonly dock?: DockGeometry;
  /**
   * The main station's launch facts (plan 25-14, `StepOptions.stationLaunch`);
   * absent with traffic or the AI off, and then the station queues, counts
   * and launches nothing.
   */
  readonly launch?: StationLaunchFacts;
  /**
   * The repopulator's facts (Phase 26, `StepOptions.repopulation`); absent
   * unless the app asks for repopulation with traffic and the AI on, and then
   * the repopulation clock never arms.
   */
  readonly repopulation?: RepopulationFacts;
  /**
   * The NPC hulls by spec key with their compiled bounding box in Oolite model
   * axes (plan 23-17; `DebrisContent.hulls` satisfies it); absent with no
   * debris content.
   */
  readonly hulls?: ReadonlyMap<
    string,
    {
      readonly boundingBox: { readonly min: Vec3; readonly max: Vec3 };
    }
  >;
  /**
   * The compiled debris content (`CombatOptions.debris`): the pod, plate and
   * wreck models whose masses the launch occupancy test weighs
   * (`dockingCorridorIsEmpty`, plan 23-18). Absent with traffic off or before
   * the content has loaded; then no debris piece is weighed.
   */
  readonly debris?: DebrisContent;
  /**
   * The hull octrees (`CombatOptions.hulls`), absent until the lazy hull file
   * has loaded: the self-destruct pass of the world step (plan 32-09) places
   * the wrecks of an exploding hull on them, as the combat step's kills do.
   */
  readonly octrees?: DebrisContext["octrees"];
}

/**
 * The Cobra Mk III player hull's collision radius in metres: the
 * `collisionRadius` of the `oolite_template_cobra3-player` row of the
 * generated hull table (the content build's value for the model). It is a compiled constant, not read from `CombatOptions.hulls`,
 * because that table is absent until the lazy hull file has loaded
 * (`../combat/step.ts`, `CombatOptions.hulls`): a radius read from it would make
 * ranges, flee and attack decisions, the player's proximity zone and every
 * steered hash depend on asset-load timing and break browser-versus-Node replay
 * parity. A test pins it to the compiled row.
 */
export const PLAYER_COLLISION_RADIUS_M = 72.69734954833984;

/**
 * The escape capsule's collision radius in metres: the size the player has for
 * the NPCs while the pod rides (Phase 31, DEATH-02). Oolite puts the capsule's
 * mesh on the player at the eject (`setMesh:`, `PlayerEntity.m:5856-5860`), so
 * every range read of the player sees the capsule. A compiled constant for the
 * reason `PLAYER_COLLISION_RADIUS_M` is one;
 * `tests/contract/doppelganger-record.test.ts` pins it to the compiled
 * capsule's row.
 */
export const ESCAPE_CAPSULE_RADIUS_M = 5.892836570739746;

/**
 * The player's collision radius in flight `mode`: the capsule's while the pod
 * rides, the Cobra's otherwise. The one source of the player's size for the
 * NPCs (the step's view, the proximity pass and the tractor's range), so no
 * reader can see the hull while another sees the capsule.
 */
export function playerCollisionRadius(mode: FlightMode): number {
  return mode === "escapePod"
    ? ESCAPE_CAPSULE_RADIUS_M
    : PLAYER_COLLISION_RADIUS_M;
}

/** The fields of a compiled NPC record the flight table reads. */
export interface FlightRecord {
  readonly key: string;
  readonly maxFlightSpeed: number;
  readonly maxFlightRoll: number;
  readonly maxFlightPitch: number;
  readonly thrust: number;
  readonly mass: number;
  readonly forwardWeapon: string;
  /** Absent in a hand-built record of the legacy shape: no aft weapon. */
  readonly aftWeapon?: string;
  /** `aft_eject_position` in Oolite's model axes; absent when not authored. */
  readonly aftEjectPosition?: readonly [number, number, number];
  /** `missile_launch_position` in Oolite's model axes; absent when not authored. */
  readonly missileLaunchPosition?: readonly [number, number, number];
  /** `scoop_position` in Oolite's model axes; absent in a hand-built record. */
  readonly scoopPosition?: readonly [number, number, number];
}

/**
 * A point of a record in Wegolite's axes (z negated); undefined when the record
 * has none or it is not finite, so the kind's other stats stay usable.
 */
function localPointOf(
  point: readonly [number, number, number] | undefined,
): Vec3 | undefined {
  if (point === undefined || !point.every(Number.isFinite)) return undefined;
  const [x, y, z] = point;
  return Object.freeze(vec(x, y, -z));
}

/**
 * The one builder of the flight table: compiled NPC records to a frozen list of
 * `NpcFlightStats` keyed by spec key. The test helper and the app both call it,
 * so there is one table shape. An unknown `forwardWeapon` becomes no weapon.
 */
export function flightTableFrom(
  records: readonly FlightRecord[],
): readonly NpcFlightStats[] {
  return Object.freeze(
    records.map((record) => {
      const aftEjectPosition = localPointOf(record.aftEjectPosition);
      const missileLaunchPosition = localPointOf(record.missileLaunchPosition);
      const scoopPosition = localPointOf(record.scoopPosition);
      return Object.freeze({
        specKey: record.key,
        maxFlightSpeed: record.maxFlightSpeed,
        maxFlightRoll: record.maxFlightRoll,
        maxFlightPitch: record.maxFlightPitch,
        thrust: record.thrust,
        mass: record.mass,
        forwardWeapon: isMountKey(record.forwardWeapon)
          ? record.forwardWeapon
          : NO_LASER,
        aftWeapon: isMountKey(record.aftWeapon) ? record.aftWeapon : NO_LASER,
        ...(aftEjectPosition === undefined ? {} : { aftEjectPosition }),
        ...(missileLaunchPosition === undefined
          ? {}
          : { missileLaunchPosition }),
        ...(scoopPosition === undefined ? {} : { scoopPosition }),
      });
    }),
  );
}

/**
 * The mass of `specKey` for the proximity rules: the flight row's mass when the
 * row exists and is usable, else the `facts.masses` row's mass, else 0. The second scan and
 * its finite-positive guard are a copy of `massOf` (`../world/ship-field.ts`,
 * T-12-10, module-private there), so a missing flight table does not silently
 * disable proximity alerts: mass 0 is below Oolite's 2,000 kg alert threshold.
 */
export function massFor(
  facts: NpcStepFacts | undefined,
  specKey: string,
): number {
  const flight = facts?.flight;
  if (flight !== undefined) {
    for (let i = 0; i < flight.length; i += 1) {
      const row = flight[i];
      if (row !== undefined && row.specKey === specKey) {
        // An unusable row is skipped, as `statsFor` skips it: the Phase 12
        // masses below answer instead of a number the steering must not read.
        if (isUsable(row)) return row.mass;
        break;
      }
    }
  }
  const masses = facts?.masses;
  if (masses === undefined) return 0;
  for (let i = 0; i < masses.length; i += 1) {
    const entry = masses[i];
    if (entry !== undefined && entry.specKey === specKey) {
      return Number.isFinite(entry.mass) && entry.mass > 0 ? entry.mass : 0;
    }
  }
  return 0;
}
