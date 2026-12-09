// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Entity ids and the closed vocabularies of the world model (FOUND-11, D-06,
 * D-07). This module has no imports, so AI code may import it freely.
 *
 * Per-world id scope (CONTEXT D-06 as amended 2026-11-12, PROJECT.md Key
 * Decisions row "Entity id uniqueness is per world"): a dynamic id is unique
 * only within the world that issued it. `nextId` restarts at
 * `FIRST_DYNAMIC_ID` (101) in every new world (each launch, each arrival, each
 * in-flight Continue or Load), an id is never reused within one world, and no
 * code outside that world (saves, HUD, logs, mission state, targeting across a
 * jump) may store or transport an id. That keeps a world a pure function of its
 * seed. Nothing outside `src/sim` may import this module: the source scan
 * `tests/guards/entity-id-scope.test.ts` fails if it does.
 *
 * `store.get` and `store.live` of `./store.ts` are simulation-internal;
 * `src/app/**` never imports the store module (it reads `liveEntityCount` from
 * `./world.ts` instead).
 *
 * Oolite follows a different scheme: `OOUniversalID` is a uint16 in 100..2149
 * (OOTypes.h:165-171) allocated by a wrapping scan that reuses freed slots
 * (Universe.m:5014-5029), and the player is UID 100 (Universe.m:4841-4846).
 * Wegolite keeps 100 for the player and replaces the wrapping scan with a
 * monotonic counter.
 */

/**
 * An entity id. Unique only within the world that issued it (see the module
 * comment): never persist it, log it across a boundary or carry it into
 * another world.
 */
export type EntityId = number;

/** "No entity": Oolite's NO_TARGET (OOTypes.h:168). */
export const NO_ENTITY = 0;
export const PLANET_ID = 1;
export const SUN_ID = 2;
export const MAIN_STATION_ID = 3;
/**
 * The main station's group (plan 25-12, FIDELITY E-209): Oolite's
 * `system.mainStation.group`, which the station patrol joins
 * (`oolite-populator.js:2090-2091`). Its id is the station's static id, the one
 * static id that is a group id, and only with the station as its leader.
 */
export const STATION_GROUP_ID = MAIN_STATION_ID;
export const WITCHPOINT_BUOY_ID = 4;
export const STATION_NAV_BUOY_ID = 5;
/**
 * The buoys' frangible subentities as static hit targets (Phase 18, PD-01):
 * a laser hit routed to a buoy's subentity is a hit record on one of these
 * ids, so `HitRecord` stays an `EntityId` record. They are no bodies: nothing
 * draws, lists or stores them under these ids (`./statics.ts`).
 */
export const WITCHPOINT_BUOY_SUBENTITY_ID = 6;
export const NAV_BUOY_SUBENTITY_ID = 7;
/** Ids 8 to 99 are reserved. */
export const LAST_RESERVED_STATIC_ID = 99;
/** The player (Oolite's MIN_ENTITY_UID, Universe.m:4841-4846). */
export const PLAYER_ID = 100;
/** The first dynamic id of every new world. */
export const FIRST_DYNAMIC_ID = 101;
/**
 * The cap on non-dead dynamic entities. The five static entities live in
 * `world.statics` and do not count.
 */
export const MAX_ENTITIES = 256;

/** The five static entity ids in ascending order. */
export const STATIC_BODY_IDS = [
  PLANET_ID,
  SUN_ID,
  MAIN_STATION_ID,
  WITCHPOINT_BUOY_ID,
  STATION_NAV_BUOY_ID,
] as const;

/**
 * The behaviour ids, the ENTRY names of Oolite's `src/Core/Tables/OOBehaviour.tbl`
 * without the `BEHAVIOUR_` prefix, in table order.
 */
export const BEHAVIOUR_IDS = [
  "IDLE",
  "TRACK_TARGET",
  "TUMBLE",
  "STOP_STILL",
  "STATION_KEEPING",
  "ATTACK_TARGET",
  "ATTACK_FLY_TO_TARGET",
  "ATTACK_FLY_FROM_TARGET",
  "RUNNING_DEFENSE",
  "FLEE_TARGET",
  "ATTACK_FLY_TO_TARGET_SIX",
  "ATTACK_MINING_TARGET",
  "EVASIVE_ACTION",
  "FLEE_EVASIVE_ACTION",
  "ATTACK_BREAK_OFF_TARGET",
  "ATTACK_SLOW_DOGFIGHT",
  "ATTACK_FLY_TO_TARGET_TWELVE",
  "ATTACK_SNIPER",
  "ATTACK_BROADSIDE",
  "ATTACK_BROADSIDE_LEFT",
  "ATTACK_BROADSIDE_RIGHT",
  "CLOSE_TO_BROADSIDE_RANGE",
  "CLOSE_WITH_TARGET",
  "AVOID_COLLISION",
  "TRACK_AS_TURRET",
  "FLY_RANGE_FROM_DESTINATION",
  "FLY_TO_DESTINATION",
  "FLY_FROM_DESTINATION",
  "FACE_DESTINATION",
  "FLY_THRU_NAVPOINTS",
  "LAND_ON_PLANET",
  "COLLECT_TARGET",
  "INTERCEPT_TARGET",
  "FORMATION_FORM_UP",
  "FORMATION_BREAK",
  "ENERGY_BOMB_COUNTDOWN",
  "TRACTORED",
  "SCRIPTED_AI",
  "SCRIPTED_ATTACK_AI",
] as const;
export type BehaviourId = (typeof BEHAVIOUR_IDS)[number];

/**
 * The scan classes, the ENTRY names of Oolite's
 * `src/Core/Tables/OOScanClass.tbl` verbatim, in table order.
 */
export const SCAN_CLASSES = [
  "CLASS_NOT_SET",
  "CLASS_NO_DRAW",
  "CLASS_NEUTRAL",
  "CLASS_STATION",
  "CLASS_TARGET",
  "CLASS_CARGO",
  "CLASS_MISSILE",
  "CLASS_ROCK",
  "CLASS_MINE",
  "CLASS_THARGOID",
  "CLASS_BUOY",
  "CLASS_VISUAL_EFFECT",
  "CLASS_WORMHOLE",
  "CLASS_PLAYER",
  "CLASS_POLICE",
  "CLASS_MILITARY",
] as const;
export type ScanClass = (typeof SCAN_CLASSES)[number];

/** The kinds a stored dynamic entity can have. */
export const ENTITY_KINDS = [
  "ship",
  "station",
  "cargo",
  "missile",
  "wreckage",
] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

/** The kinds a view reports: the static bodies, the player and the dynamic kinds. */
export const BODY_KINDS = [
  "planet",
  "sun",
  "station",
  "buoy",
  "player",
  "ship",
  "cargo",
  "missile",
  "wreckage",
] as const;
export type BodyKind = (typeof BODY_KINDS)[number];

/**
 * The equipment keys the AI asks `WorldView.equipment` about (Phase 23, plan
 * 23-04): the `hasEquipmentProviding` keys the priority AI's trader and escort
 * reach reads (`oolite-priorityai.js`, for example `:1602`, `:2004`, `:2096`,
 * `:5080`). A closed set, so a typo is a type error rather than a silent false.
 */
export const AI_EQUIPMENT_KEYS = [
  "EQ_FUEL_INJECTION",
  "EQ_FUEL_SCOOPS",
  "EQ_CARGO_SCOOPS",
  "EQ_ESCAPE_POD",
  "EQ_ECM",
  "EQ_MISSILE",
] as const;
export type AiEquipmentKey = (typeof AI_EQUIPMENT_KEYS)[number];

/**
 * D-23 (Phase 23 CONTEXT): the closed key set of another ship's shared AI
 * state, defined once here for both sides of the seam: the reads of
 * `WorldView.sharedParam` (plan 23-34) and the field-by-field writes of
 * `ShipControl.writeShared` (plan 23-06). Each key packs the priority AI
 * state another ship reads or writes (`oolite-priorityai.js`):
 *
 * - `cd`: the cargo demand, the `oolite_intership` fields (`:52`)
 *   `cargodemand`, `cargodemanded`, `cargodemandmet` and the private
 *   `cargodemandpaid`, with the `oolite_cargoDropped` parameter (`:4813`,
 *   written cross-ship as the group's reset to 0 only, plan 23.1-11);
 * - `prole`: `oolite_intership.oolite_player_role`, the leader's assessed
 *   player role;
 * - `crp`: the communications role and personality (`commsRole`,
 *   `commsPersonality`, `:60-61`, read through `communicationsRole` and
 *   `communicationsPersonality`, `:404-413`).
 *
 * Frozen, so no code can widen the set at run time.
 */
export const SHARED_PARAM_KEYS = Object.freeze(["cd", "prole", "crp"] as const);
export type SharedParamKey = (typeof SHARED_PARAM_KEYS)[number];

/**
 * The populator location codes (`Universe.m:1783-1830`,
 * `locationByCode:withSun:andPlanet:`) that `placement.ts` samples and
 * `WorldView.locationFromCode` answers (plan 23.1-08). Defined here, the AI
 * seam's import-free leaf, so `view.ts` can name them.
 */
export type LocationCode =
  | "LANE_WP"
  | "LANE_WS"
  | "LANE_PS"
  | "LANE_WPS"
  | "STATION_AEGIS"
  | "WITCHPOINT";
