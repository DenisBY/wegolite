// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The read side of the AI seam (FOUND-13, D-06, D-07; ARCHITECTURE section 7.3).
 *
 * Types only: AI code reads the world through `WorldView` and nothing else, so
 * the AI lint zone (plan 08-09) can allow this module and `./ids.js` without
 * allowing the world, the store or the flight state. Every object a view
 * returns is a fresh plain copy, so a caller cannot mutate the world, the
 * layout or the player through it. The interface is deliberately narrow
 * (Pitfall 19): a method is added only when a later phase needs it, and the
 * member set is pinned by an exhaustive `Record<keyof WorldView, true>` in
 * `tests/sim/world/view.test.ts`.
 *
 * Per-world id scope (CONTEXT D-06 as amended 2026-11-12): every id the view
 * takes or returns belongs to the view's own world. `isValid`, `body` and
 * `ship` answer for that world only, and an id returned by `scan` means
 * something only in the world that issued it. An AI keeps an id only inside its
 * own `AiComponent`, never across worlds.
 */

import type { Quat, Vec3 } from "../math.js";
import type {
  AiEquipmentKey,
  BehaviourId,
  BodyKind,
  EntityId,
  LocationCode,
  ScanClass,
  SharedParamKey,
} from "./ids.js";

/** What any entity looks like from outside: a pose and its classification. */
export interface BodyView {
  readonly id: EntityId;
  readonly kind: BodyKind;
  readonly scanClass: ScanClass;
  readonly position: Vec3;
  readonly orientation: Quat;
  /** The flight speed along the nose; 0 for a drifting pod. */
  readonly speed: number;
  /**
   * Oolite's `[entity speed]`: the magnitude of the total velocity
   * (`Entity.m:713-716`), which for a ship is its drift plus its forward axis
   * times its flight speed (`ShipEntity.m:11163-11166`). 0 for a static body, a
   * pushed buoy included. Only for that buoy does it differ from the length of
   * `velocity`, which is the buoy's true one.
   */
  readonly totalSpeed: number;
  /**
   * Oolite's `[entity velocity]`: the total velocity in m/s, which a missile
   * reads of its target to lead it (`ShipEntity.m:9380-9395`). Its length is
   * `totalSpeed`, except for a pushed buoy. The zero vector for the station, the
   * planet, the sun and a buoy at rest.
   */
  readonly velocity: Vec3;
  /**
   * The body's collision radius in metres (Oolite's `collision_radius`). For
   * the player it is the hull collision radius the caller passes to
   * `createWorldView`, else 0.
   */
  readonly radius: number;
  /**
   * Oolite's `ship.commodity` of a pod or plate: the key of what it holds.
   * Absent for every other body and for an empty pod (`CARGO_NOT_CARGO`).
   */
  readonly commodity?: string;
  /**
   * Present, and true, only on a live escape capsule: Oolite's
   * `primaryRole == "escape-capsule"` test (`oolite-shuttleAI.js:37`,
   * `oolite-priorityai.js:2184`). `spawnCapsule` (`./capsule.ts`) writes the
   * capsule's key as both spec key and primary role, and `isEscapeCapsule`
   * reads it. The AI zone reads this fact because it may neither import
   * `./capsule.js` nor spell the key (plan 32-06).
   */
  readonly escapeCapsule?: true;
  /**
   * Present, and true, only on an abandoned hulk (`Entity.hulk`): Oolite's
   * `isHulk`, which its `isDerelict` returns (`OOJSShip.m:994`). A per-step
   * view field, not state (plan 32-10).
   */
  readonly hulk?: true;
}

/** What a missile does on an E.C.M. pulse: nothing, detonate, or end without a blast. */
export type EcmAnswer = "none" | "detonate" | "destroy";

/** What a live missile knows of its own warhead (`WorldView.warhead`). */
export interface WarheadView {
  /** The distance it flies before it gives up, in metres. */
  readonly range: number;
  /** The distance to the target at which it detonates, in metres. */
  readonly proximity: number;
  /** Its answer to the E.C.M. pulse that `source` sends in this tick. */
  ecmAnswer(source: EntityId): EcmAnswer;
}

/** A dynamic entity: a body plus its navigation state. */
export interface ShipView extends BodyView {
  readonly behaviour: BehaviourId;
  readonly targetId: EntityId;
  readonly destination: Vec3;
  readonly desiredRange: number;
  readonly desiredSpeed: number;
  /**
   * The read side of the roster state (Phase 21, FOUND-20); every member is
   * read from the entity at call time and written only by its owner.
   *
   * `bounty`: `Entity.bounty`, Oolite's `bounty`; the police scan reads it
   * (Phase 25).
   */
  readonly bounty: number;
  /** `Entity.role`: the resolved role, "" when unset; the AI and comms read it (Phases 22, 23). */
  readonly role: string;
  /** `Entity.groupId`: the group's founding leader id, 0 for none, 3 for the main station's group (plan 25-12); `groupLeader` resolves it (Phase 23). */
  readonly groupId: EntityId;
  /** `Entity.energy`: the ship's current energy (the hit-reaction stage reports it too). */
  readonly energy: number;
  /** `Entity.maxEnergy`: the ship's energy ceiling; the AI's flee thresholds read it (Phase 23). */
  readonly maxEnergy: number;
  /** The pods the ship holds now (`npcHoldCount`, `./npc-hold.ts`). */
  readonly cargo: number;
  /** `Entity.steer.accuracy`: the resolved laser accuracy (-5 to 5), or the unresolved sentinel. */
  readonly accuracy: number;
  /** `Entity.steer.escortSlot`: the formation slot, an integer from 0. */
  readonly escortSlot: number;
  /** `Entity.ownerId`: the owning ship (an escort's leader, a pod's source), `NO_ENTITY` for none. */
  readonly ownerId: EntityId;
  /**
   * Oolite's `ship.maxSpeed` (`OOJSShip.m:899-900`, `maxFlightSpeed`) in m/s:
   * the `maxFlightSpeed` of the ship's kind in the flight facts (`statsFor`),
   * the value the steering reads, Oolite's default 160 without a usable row
   * (plan 23-38; `cruiseSpeed` and `isEscaping` read it).
   */
  readonly maxSpeed: number;
}

/**
 * The player's legal standing as the view reports it: a copy, so a caller
 * cannot write the combat state through it. Structurally the `PlayerStanding`
 * of `../combat/state.ts`, declared here so this module stays types-only.
 */
export interface StandingView {
  readonly legalStatus: number;
  readonly kills: number;
}

/** Optional narrowing for `scan`. */
export interface ScanFilter {
  /** Keep only bodies of these kinds. Absent keeps every kind. */
  readonly kinds?: readonly BodyKind[];
}

export interface WorldView {
  /** The simulation tick the view was created at. */
  readonly tick: number;
  /**
   * The AI comms clock's reading at this view's tick 0, in ticks: `communicate`
   * and `noteCommsHeard` read the comms clock as `tick + commsClockStart`.
   * Oolite compares the comms windows with `clock.adjustedSeconds`, a game
   * clock far past every window in play, while a controller's `lastCommSent`
   * and `lastCommHeard` start at 0 (`oolite-priorityai.js:58-59`, `:346-365`).
   * The world steps on the session tick, which starts at 0 at boot and at an
   * F2 Load, and every world is born on the tick it starts at (D-09), so a
   * start of 0 would hold a fresh AI's messages back in a world begun soon after
   * boot or a Load.
   */
  readonly commsClockStart: number;
  readonly playerId: EntityId;
  /** True exactly when `body(id)` is defined. */
  isValid(id: EntityId): boolean;
  /** Statics 1-5, the player 100 and live dynamic entities; else undefined. */
  body(id: EntityId): BodyView | undefined;
  /** Live dynamic entities only; else undefined. */
  ship(id: EntityId): ShipView | undefined;
  /**
   * Every body other than `self` within `range` metres of it (inclusive),
   * ordered by distance and then ascending id. Empty for an invalid `self` or a
   * non-finite or negative `range`.
   */
  scan(self: EntityId, range: number, filter?: ScanFilter): readonly EntityId[];
  mainStation(): EntityId;
  mainPlanet(): EntityId;
  sun(): EntityId;
  /**
   * The player's legal standing (`PlayerCombatState.standing`), read from the
   * live combat state and copied on every call, so a status another ship wrote
   * earlier in the tick is seen; pristine (`{ legalStatus: 0, kills: 0 }`) in a
   * step without a combat state. The police scan and the offence rules read it
   * (Phase 25).
   */
  playerStanding(): StandingView;
  /**
   * Oolite's `ship.markedForFines` (`being_fined`, `ShipEntity.m:12429-12432`)
   * of the player or a live dynamic entity; false for any other id.
   */
  markedForFines(id: EntityId): boolean;
  /**
   * The leader of the `World.groups` record with this id, `NO_ENTITY` for an
   * unknown or malformed id (Phase 23's group AI events), and `NO_ENTITY` when
   * the stored leader is dead, retired or missing: Oolite's group holds its
   * leader through a weak reference (`OOShipGroup.m:146-156`), so a dead
   * leader reads as nil, which releases the escorts (plan 23-34, the escort
   * release Phase 17 left for this phase). A live stored leader that is no
   * longer a member reads `NO_ENTITY` too: Oolite's `removeShip:` clears the
   * leader it removes (`OOShipGroup.m:277-278`), as `setGroup:` does
   * (`ShipEntity.m:5979-5980`), so the leader of a group an NPC left by
   * abandoning its ship (Phase 32) reads as none and a member appoints another
   * (`configurationAppointGroupLeader`). The record keeps the stored id until
   * then; Oolite's escort-group case, where `setGroup:` keeps the leader, has
   * no counterpart in the merged model (FIDELITY E-206, E-301).
   *
   * The main station's group (`STATION_GROUP_ID`, 3) answers the main
   * station, a leader outside the store, with or without its record (plan
   * 25-12): Oolite's `system.mainStation.group` leads the station patrol for
   * the station's whole life (`oolite-populator.js:2090-2091`).
   *
   * A leader that jumped out differs from Oolite: Wegolite's departure
   * stand-in retires it at once, so it reads `NO_ENTITY` like a docked one,
   * where Oolite keeps it readable in `STATUS_ENTERING_WITCHSPACE` and a
   * left-behind escort runs `configurationLeaveEscortGroup`
   * (`oolite-priorityai.js:2653-2662`, `:4821-4832`). Plan 23-33 records
   * this in the escort-release FIDELITY row.
   */
  groupLeader(groupId: EntityId): EntityId;
  /**
   * The leader stored in the `World.groups` record with this id, alive, dead
   * or retired, `NO_ENTITY` for an unknown or malformed id (Phase 26.1, D-07).
   * It is the raw `group.leader` Oolite's script reads while the leader is in
   * `STATUS_ENTERING_WITCHSPACE` (`oolite-priorityai.js:3261-3264`), which
   * the departure stand-in has already retired, so a fleeing follower can
   * still tell its own leader's wormhole apart. The main station's group
   * answers the main station, as `groupLeader` does. A live stored leader that
   * is no longer a member answers `NO_ENTITY`, as in `groupLeader`.
   */
  groupRecordLeader(groupId: EntityId): EntityId;
  /**
   * What Oolite's `ship.checkScanner(ignoreUnpowered)` sees from `self`
   * (Phase 23, plan 23-04, pitfall M2): `checkScanner` (`ShipEntity.m:8448-8484`)
   * or, with `ignoreUnpowered`, `checkScannerIgnoringUnpowered`
   * (`ShipEntity.m:8486-8526`; the priority AI's
   * `oolite_flag_scanIgnoresUnpowered` picks it, `OOJSShip.m:3705-3716`).
   *
   * The walk runs over Oolite's z list (`compareZOrder`: the lower edge, then
   * ascending id): from `self` downwards first, then upwards, each direction
   * stopping at the first ship-like body outside the `z +/- SCANNER_MAX_RANGE`
   * window, the whole walk stopping at 32 results (`MAX_SCAN_NUMBER`,
   * `ShipEntity.h:99`). A body is reported when it is strictly closer than
   * `SCANNER_MAX_RANGE` (25600 m). Ship-like bodies are Oolite's `isShip`
   * entities: every live dynamic entity (ships, stations, pods, wrecks,
   * missiles), the main station, each buoy not destroyed, and the player
   * unless docked or dead (`isValidTarget`, `ShipEntity.m:8638-8656`). With
   * `ignoreUnpowered` a `CLASS_CARGO` or `CLASS_ROCK` body is skipped before
   * the window test and never counts (a wreck is `CLASS_NO_DRAW` in Oolite and
   * here, so it is still scanned).
   *
   * The z order is built once per view, at the first call; every read skips a
   * dead or retired id and reads the live positions, so a ship killed earlier
   * in the tick is never reported. Empty for an id that is not a ship-like
   * body. Never contains `self`.
   */
  scanner(self: EntityId, ignoreUnpowered?: boolean): readonly EntityId[];
  /**
   * The player's locked ident target (`PlayerCombatState.identTarget`, carried
   * as `NpcStepFacts.playerIdentTarget`; Oolite's ident lock sets the player's
   * primary target, `PlayerEntity.m:3739-3746`), `NO_ENTITY` when none is
   * locked or the view was made without the facts.
   */
  playerIdentTarget(): EntityId;
  /**
   * The main station's target (Oolite's `station.target`; a station is a ship
   * to the AI, but `ship` answers for dynamic entities only): the station
   * record's `target` while it is a valid body other than the station (plan
   * 25-12; Oolite's weak `primaryTarget`), else `NO_ENTITY`.
   */
  stationTarget(): EntityId;
  /**
   * Oolite's `ship.status` for any body the AI can name (plan 25-14):
   *
   * - `STATUS_LAUNCHING` for a ship whose AI holds a launch end (Oolite's
   *   status from `DockEntity.launchShip:` until `launch_time +
   *   launch_delay`, `ShipEntity.m:2355-2363`; the launch end lives in the
   *   AI's engine slots and is cleared by `stepDepartures`);
   * - `STATUS_ACTIVE` for the main station (`[a_station
   *   setStatus:STATUS_ACTIVE]`, `Universe.m:1602`);
   * - `STATUS_IN_FLIGHT` for every other body the view sees: the player in
   *   flight, a buoy, a ship without a launch end, a pod or a wreck;
   * - `STATUS_DEAD` for an id the view does not see (dead, retired, unknown,
   *   `NO_ENTITY`).
   *
   * `STATUS_EXITING_WITCHSPACE` is in the type and never answered: no ship
   * arrives through witchspace before Phase 26's repopulation.
   */
  shipStatus(id: EntityId): ShipStatus;
  /**
   * The current system as the AI reads `system` and `system.info` (Phase 23,
   * plan 23-04), from `NpcStepFacts.system`; undefined without the facts.
   */
  systemInfo(): SystemInfoView | undefined;
  /**
   * `system.info.systemsInRange(range)` (`oolite-global-prefix.js:80-91`): the
   * ids of the other systems of the galaxy within `range` light years
   * (inclusive), ascending, as `Neighbourhood.inRange` computes them (Phase 22).
   * Empty without the facts or for a NaN or negative range; an infinite range
   * lists every other system.
   */
  systemsInRange(range: number): readonly number[];
  /**
   * `system.info.distanceToSystem(info)`: `0.4 x` the integer chart distance
   * in light years (`legacy_random.h:154-160`); 0 for the current system; to
   * the chart origin for system -1 (`System.infoForSystem(galaxy, -1)`,
   * `OOSystemDescriptionManager.m:470-475`); -1 for an unknown system or
   * without the facts.
   */
  distanceToSystem(systemId: number): number;
  /**
   * `system.info.routeToSystem(info).route` (`Universe.m:7783-7904`, optimised
   * by jumps): the system ids from the current system to `systemId`, both
   * included; `[current]` for the current system; empty for an unknown or
   * unreachable system or without the facts.
   */
  routeTo(systemId: number): readonly number[];
  /**
   * The priority AI's `stationAllegiance(station)` (`oolite-priorityai.js:1332-1378`):
   * `galcop` for the main station; for a live dynamic body, `thargoid`,
   * `hunter`, `pirate` or `neutral` from its scan class and bounty, a neutral
   * one within 51200 m of the main station `galcop`. Undefined for the
   * planet, the sun, the buoys, the player and a missing or dead id.
   */
  stationAllegiance(id: EntityId): StationAllegiance | undefined;
  /**
   * `ship.hasEquipmentProviding(key)` (`OOJSShip.m:2023`,
   * `ShipEntity.m:2803-2818`) for a live dynamic entity: `EQ_FUEL_INJECTION`
   * from its injector state, `EQ_FUEL_SCOOPS` and `EQ_CARGO_SCOOPS` (which the
   * scoops provide, `equipment.plist`) from its own roll of its kind's
   * `has_scoop` (`npcHasScoop`); `EQ_ESCAPE_POD` (`hasEscapePod`,
   * `ShipEntity.m:3613-3616`) from its own roll of its kind's `has_escape_pod`
   * (`npcHasEscapePod`, Phase 32), false for a hulk, a ship that launched its
   * pod and an escape capsule; false for `EQ_ECM` and `EQ_MISSILE`, and for
   * any other id.
   */
  equipment(id: EntityId, key: AiEquipmentKey): boolean;
  /**
   * The fuel of a live dynamic entity in tenths of a light year
   * (`Entity.fuel`, Oolite's `fuel`; the script's `ship.fuel` is this over 10);
   * 0 for any other id.
   */
  fuel(id: EntityId): number;
  /**
   * Oolite's `ship.damageAssessment()` (`OOJSShip.m:3770-3792`), the count of
   * a ship's low consumables that `conditionSuppliesLow` and
   * `conditionGroupSuppliesLow` read (`oolite-priorityai.js:1769-1777`,
   * `:1483-1497`; plan 23.1-07). For a live dynamic entity it is the sum of
   * two terms:
   *
   * - the missile term, which Oolite counts 1 when the hull has a missile
   *   capacity and no missile left (`:3779-3782`), answers 0 while NPC
   *   missiles are cut: every NPC spawns with none (FIDELITY E-194, todo
   *   `2026-11-25-missiles-and-ecm.md`), so a literal port would read every
   *   hull with a capacity as "out of missiles" and send the interceptors
   *   home at once. Owner decision D-29 (2026-12-04) counts the term as
   *   satisfied until missiles land (FIDELITY E-341; the missiles tripwire's
   *   case (f) fails when an NPC first holds a missile count);
   * - the fuel term, ported as is (`:3785-3787`): 1 when the ship has fuel
   *   injectors (`EQ_FUEL_INJECTION`) and its fuel is below 35 tenths of a
   *   light year (`fuel`), else 0.
   *
   * 0 for the player, the main station, the buoys, the planet, the sun and
   * any other id (no AI reads the player's or a station's assessment).
   */
  damageAssessment(id: EntityId): number;
  /**
   * Oolite's `ship.distanceTravelled` (`Entity.m:718-721`, the `GLfloat`
   * odometer `moveForward:` grows, `Entity.m:796-800`), in metres, read by
   * `conditionPatrolIsOver` (`oolite-priorityai.js:2698-2707`; plan 23.1-08).
   * The entity's `odometer`, which only a ship whose tree reads it
   * accumulates (`readsOdometer`, OQ6); 0 for every other ship, a dead ship,
   * the player, the main station, the buoys, the planet, the sun and any
   * unknown id.
   */
  distanceTravelled(id: EntityId): number;
  /**
   * The warhead facts of the live missile `id`, copied from the step's warhead
   * table by its spec key (Phase 35). The missile's tree reads them (plan
   * 35-09) where Oolite's script reads the missile's `scriptInfo`: `range` in
   * `conditionMissileOutOfFuel` (`oolite-priorityai.js:2687-2695`),
   * `proximity` in `behaviourMissileInterceptTarget` (3733-3752) and
   * `ecmAnswer` in `responseComponent_missile_shipHitByECM` (5669-5715).
   * Undefined for any other body, an id that is gone and a step without the
   * table.
   */
  warhead(id: EntityId): WarheadView | undefined;
  /**
   * Oolite's `system.locationFromCode(code)` (`OOJSSystem.m:880-903` over
   * `Universe.m:1783-1830`, `locationByCode:withSun:andPlanet:`): a random
   * point in the populator region `code` names, in Wegolite's axes; the
   * WITCHPOINT region whatever the code when the system has no sun or no
   * planet (`OOJSSystem.m:893-895`; every Wegolite system has both, so the
   * world view always samples the code's own region). Read by the pirate
   * lurk configuration (plan 23.1-15).
   *
   * Oolite draws the point from the engine's generator synchronously inside
   * the AI's call; Wegolite draws once from the caller's own stream
   * (`random`, the ship's AI stream) and samples `locationByCode` on the
   * stream that draw seeds, so the point is deterministic and no other
   * stream moves. The replay view answers the recorded point and draws
   * nothing, so a recorded draw sequence still matches.
   */
  locationFromCode(code: LocationCode, random: () => number): Vec3;
  /**
   * `ship.heatInsulation` (`ShipEntity heatInsulation`) of an entity in the
   * store: its `Entity.heatInsulation`; 1, the pristine value, for an id that
   * is gone or was never a dynamic entity. Read by `conditionSunskimPossible`
   * (`oolite-priorityai.js:1998-2006`; Phase 30, D-05).
   */
  heatInsulation(id: EntityId): number;
  /**
   * Oolite's `Vector3D.random()` (`OOJSVector.m:1183-1195`, the default
   * length 1: `OOHPVectorRandomSpatial(1)`), a point in the ball of radius 1,
   * read by `configurationSetDestinationToSunskimEnd`
   * (`oolite-priorityai.js:4648-4659`).
   *
   * Oolite draws it from the engine's generator; Wegolite draws exactly once
   * from the caller's own stream (`random`, the ship's AI stream), seeds a
   * short-lived stream with that draw as `locationFromCode` does, and answers
   * `randomSpatial(rng, 1)` of `./placement.ts` on it, so no other stream
   * moves. The replay view answers the recorded vector and draws nothing.
   */
  randomSpatial(random: () => number): Vec3;
  /**
   * `cargoSpaceCapacity`, `cargoSpaceUsed` and `cargoSpaceAvailable` of a live
   * dynamic entity: the capacity is its kind's `max_cargo` from the system
   * facts (0 without them), the use its held pods (`npcHoldCount`), the space available
   * the capacity, at most `MAX_ENTITY_CARGO`, less the use, never below 0. The
   * player's hold comes from the step fact `NpcStepFacts.playerHold` (plan
   * 23.1-07), as Oolite reads it (`OOJSShip.m:836-846`): the capacity is
   * `maxAvailableCargoSpace`, the space available the capacity less the held
   * pods, never below 0, and the use the capacity less the space available (so
   * never above the capacity); all zero without the fact. A pirate's victim
   * scan reads the player's capacity (`oolite-priorityai.js:2302`). All zero
   * for any other id.
   */
  cargoSpace(id: EntityId): CargoSpaceView;
  /**
   * `ship.cargoList` as `conditionCargoIsProfitableHere` reads it
   * (`oolite-priorityai.js:2537`, `ShipEntity.m:7235-7267`): the pods of a live
   * dynamic entity's hold (`currentHold`, `./npc-hold.ts`, Phase 24 D-08), the
   * list a kill releases from, read with the system facts' goods and
   * first-generation market. The pods are summed per commodity, a pod the ship
   * spawned with as 1 and a scooped pod as its amount, and listed in the goods'
   * order, as `cargoListForScripting` lists the market's goods; a
   * commodity with no pod is not listed. The same world and entity give the
   * same list on every call, and the read takes nothing from the "ai" or
   * "combat" streams. Empty for an empty hold, any other id, or without the
   * facts. A fresh array.
   */
  holdComposition(id: EntityId): readonly HoldCommodityView[];
  /**
   * `ship.hasHyperspaceMotor` (`OOJSShip.m`; `oolite-priorityai.js:1785`,
   * `:1800`) of a live dynamic entity: its kind's compiled `hyperspace_motor`
   * from the system facts (plan 23-14). False for any other id and without
   * the facts.
   */
  hyperspaceMotor(id: EntityId): boolean;
  /**
   * The wormhole with reference `id`, as the AI reads `wormhole.position`,
   * `wormhole.expiryTime` and `wormhole.isWormhole` (`oolite-priorityai.js:3020-3036`,
   * `:5647`): Wegolite keeps no wormhole entity, so a wormhole is the virtual
   * one a leader's jump gave its followers (plan 23-19, D-02; the reference is
   * the id of the ship that opened it). It is found on the first live ship, in
   * ascending id, that holds it. Undefined once no live ship holds it: every
   * holder entered it or it collapsed (`WormholeEntity.m:615-618`; the world
   * step drops a collapsed one), and for any other id.
   */
  wormhole(id: EntityId): WormholeView | undefined;
  /**
   * `system.mainStation.market[commodity]` as `conditionCargoIsProfitableHere`
   * reads it (`oolite-priorityai.js:2541-2551`): the commodity's
   * `price_economic`, `peak_export` and `peak_import` from the system facts'
   * goods. Undefined for a commodity the goods do not list or without the
   * facts.
   */
  marketCommodity(commodity: string): MarketCommodityView | undefined;
  /**
   * `ship.homeSystem` and `ship.destinationSystem` of a live dynamic entity
   * (-1 unset); both -1 for any other id.
   */
  systems(id: EntityId): ShipSystemsView;
  /**
   * `Ship.roleIsInCategory(ship.primaryRole, category)`, the NPC branch of the
   * priority AI's `shipInRoleCategory` (`oolite-priorityai.js:1313-1329`): true
   * when the compiled role categories of the system facts list the live
   * dynamic entity's role under `category`. False for an unknown category,
   * without the facts, and for any other id (the player's branch reads the
   * controller's player role, plan 23-12).
   */
  shipInRoleCategory(id: EntityId, category: string): boolean;
  /**
   * `Ship.roleIsInCategory(role, category)` (`OOJSShip.m:3956-3970`,
   * `Universe.m:2808-2815`): true when the compiled role categories of the
   * system facts list `role` under `category` (plan 23-38; the player branch
   * of the priority AI's `shipInRoleCategory`, `oolite-priorityai.js:1313-1329`,
   * reads it). False for an unknown category, without the facts, and for a
   * role no category lists, the empty string included: the AI passes "" for an
   * undefined `this.playerRole`, and Oolite's nil role answers NO there too.
   * `shipInRoleCategory` applies the same rule to a ship's role.
   */
  roleInCategory(role: string, category: string): boolean;
  /**
   * `ship.getSafeCourseToDestination()` with the ship's `destination` and
   * `desiredRange` passed in: `getSafeVectorFromEntity`
   * (`Universe.m:5379-5491`, heuristic three) against the planet, the sun and
   * the main station. `destination` itself when no body lies on the course,
   * else a waypoint beside the nearest one. Undefined for a `self` the view
   * cannot locate or a non-finite input. A fresh copy.
   */
  safeCourse(
    self: EntityId,
    destination: Vec3,
    desiredRange: number,
  ): Vec3 | undefined;
  /**
   * `ship.checkCourseToDestination()` with the ship's `destination` and
   * `desiredRange` passed in: `hazardOnRouteFromEntity` (`Universe.m:5317-5377`)
   * against the planet, the sun and the main station; the first body on the
   * course, `NO_ENTITY` when none, when already within range, or for a `self`
   * the view cannot locate or a non-finite input.
   */
  courseHazard(
    self: EntityId,
    destination: Vec3,
    desiredRange: number,
  ): EntityId;
  /**
   * Oolite's `hasHostileTarget` (`ShipEntity.m:6430-6444`), derived at call
   * time: a live dynamic entity whose target is a valid ship (`primaryTarget`,
   * `isShip`: a live dynamic entity, the main station, a buoy not destroyed
   * or the player in flight; never itself, the planet or the sun) and that is
   * a missile, or whose behaviour is hostile (`IsBehaviourHostile`,
   * `:6398-6427`; the behaviour it saved while it avoids a collision). For
   * the player, `PlayerEntity.m:10434-10438`: its ident-locked target (the
   * player's primary target, `NpcStepFacts.playerIdentTarget`) has a hostile
   * target and targets the player. For the main station,
   * `StationEntity.m:1110-1113` (plan 25-12): it has a target
   * (`stationTarget`) and its raw alert level is yellow or red. False for any
   * other id.
   */
  hasHostileTarget(id: EntityId): boolean;
  /**
   * Oolite's `ship.alertCondition`, which is `realAlertCondition`
   * (`OOJSShip.m:658-659`, `ShipEntity.m:12879-12932`), derived at call time
   * and never stored (D-24). For a live dynamic entity: 3 (RED) when it
   * `hasHostileTarget`; else 3 when one of its live defense targets, its
   * group's members (`groupId`) or its escort group (itself and its escorts,
   * `ownerId`) strictly within the scanner range (`SCANNER_MAX_RANGE`) has a
   * hostile target or is the player (Wegolite has no weapons-offline switch,
   * so the player's weapons are always online); else 2 (YELLOW). An NPC is
   * never docked here (a docked ship is retired), so it never reads 0 or 1.
   * The main station reads its record's raw level, `World.station.alert` (0
   * docked, 1 green, 2 yellow, 3 red; plan 25-12): the script's
   * `station.alertCondition` is the station's `alertLevel`
   * (`OOJSStation.m:250-251`), not the computed condition, which only the
   * station's own raise and lowering ask (25-13). A buoy not destroyed reads 2
   * (no target, no defense targets, no group). The player reads its own flight alert, 0 docked, 1
   * green, 2 yellow, 3 red (`PlayerEntity.m:5117-5137`), carried as
   * `NpcStepFacts.playerAlert` (1 without it). 0 for any other id: Oolite's
   * property belongs to ships only.
   */
  alertCondition(id: EntityId): number;
  /**
   * Oolite's `player.score`, the player's kill tally
   * (`src/Core/Scripting/OOJSPlayer.m:198-199`,
   * `src/Core/Entities/PlayerEntityScriptMethods.m:40-43`), carried as
   * `NpcStepFacts.playerScore` from `PlayerCombatState.standing.kills`; 0
   * without the fact. `threatAssessment`'s player term reads it (plan 23-12).
   */
  playerScore(): number;
  /**
   * Oolite's `ship.threatAssessment(full)` (`OOJSShip.m:3797-3916`, ported in
   * `./threat.ts`, plan 23-38): the priority AI's `threatAssessment`
   * (`oolite-priorityai.js:6828-6838`) for a ship.
   *
   * For a live dynamic entity the hull is its kind's top speed (the flight
   * facts' row), its `maxEnergy`, the kind facts of the system facts (missile
   * capacity, turret count, `weapon_facings` and the weapon per facing, a
   * populator override in `Entity.weaponTypes` taking the facing's place;
   * Oolite's defaults without a kind row: no missiles, no turrets, facings
   * 15, no weapons), its resolved accuracy, its injectors and its fleeing
   * behaviour (`isFleeing`). Three divergences: an NPC never counts ECM (no
   * NPC carries ECM, FIDELITY E-194); an unresolved accuracy (Wegolite draws
   * it lazily, Phase 14) adds 0, the mean of Oolite's setup draw for a
   * non-police ship (`ShipEntity.m:665-672`); a Thargoid's mothership role is
   * read from its one resolved role (no catalogue ship is a Thargoid in v2.4).
   *
   * For the player the hull is `NpcStepFacts.playerThreat` (the Cobra's top
   * speed, energy, four pylons, fitted lasers and owned ECM and injectors,
   * `weapon_facings` 15) and the score is `playerScore`; the player is
   * fleeing when `NpcStepFacts.playerFleeing` says so (`OOJSShip.m:3904-3906`,
   * plan 23.1-06). 0 without the facts.
   *
   * The main station and a buoy the view shows are assessed as Oolite assesses
   * them, as ships from their shipdata (plan 25-12): `STATION_THREAT_HULL` and
   * `BUOY_THREAT_HULL` with the body's setup accuracy (`staticAccuracy`,
   * `./threat.ts`). A destroyed buoy answers 0.
   *
   * 0 for any other id, the library's answer for a target that is not a ship.
   */
  threatAssessment(id: EntityId, full: boolean): number;
  /**
   * Oolite's `[target weaponRange]` in metres, as the sniper
   * (`ShipEntity.m:4419`) and the fly-to ship (4647) read it to decide whether
   * the target outranges them (plan 23.1-05).
   *
   * For a live dynamic entity, the range of its loaded weapon
   * (`setWeaponDataFromType:`, `ShipEntity.m:6460-6464`): the weapon its last
   * fire attempt loaded, forward (10013-10014) or aft (10051-10052), recorded
   * as `weapon.loadedFacing` (plan 23.1-12). The type on that facing is the
   * ship's own: the populator's override (`Entity.weaponTypes`) when set, else
   * its kind's compiled type from the flight facts (`statsFor`, `npcWeaponType`).
   * An override outside the mount vocabulary holds nothing, as the fire path
   * reads it.
   *
   * For the player, the range of the laser on the current view's facing
   * (`currentWeaponStats`, `PlayerEntity.m:5426-5433`), carried as
   * `NpcStepFacts.playerWeaponRange`; 0 without the fact.
   *
   * 0 for a body without a weapon (`EQ_WEAPON_NONE`, `getWeaponRangeFromType`
   * of nil): the main station, a buoy, the planet, the sun, and any unknown or
   * dead id.
   */
  targetWeaponRange(id: EntityId): number;
  /**
   * Oolite's `ship.isFleeing` (`OOJSShip.m:982-986`): for a live dynamic
   * entity, true when its behaviour is `FLEE_TARGET` or `FLEE_EVASIVE_ACTION`.
   * For the player, `fleeingStatus >= PLAYER_FLEEING_CARGO`: the status is
   * the machine of `PlayerEntity.m:3081-3097` (`PlayerCombatState.fleeing`,
   * `src/sim/combat/fleeing.ts`, plan 23.1-06), carried as
   * `NpcStepFacts.playerFleeing`; false without the fact. The CARGO status is
   * unreachable until the player can jettison cargo (Phase 24), so the player
   * reads fleeing only at LIKELY. False for any other id.
   */
  isFleeing(id: EntityId): boolean;
  /**
   * The live defense targets of a priority ship (Oolite's `_defenseTargets`,
   * read by another ship's AI as `leader.defenseTargets`,
   * `oolite-priorityai.js:1700`, `:1752`, `:4068`), in the order they were
   * added; a stored id that is no longer valid (`isValid`) is skipped. For
   * the main station, its record's `marks` (plan 25-12), live ones only, in
   * ascending id: every ship it defends against, whatever its bounty. Empty
   * for any other id.
   */
  defenseTargets(id: EntityId): readonly EntityId[];
  /**
   * Oolite's `_maxEscortCount` as the AI reads it (`ship.maxEscorts`,
   * `oolite-priorityai.js:2392`, `:2398`): the escort capacity the spawn
   * packed into a priority ship's AI (plan 23-24 takes it from
   * `setUpEscorts`, every slot `setUpMixedEscorts` processes,
   * `ShipEntity.m:1644-1678`); 0 for any other id.
   */
  maxEscorts(id: EntityId): number;
  /**
   * Whether the group `groupId` was added as a group (`GroupRecord.addedAsGroup`,
   * plan 25-12), so its founder's escort group is apart from it; false for an
   * unknown id. A replay view answers it from its recorded groups.
   */
  groupAddedAsGroup(groupId: EntityId): boolean;
  /**
   * The live members of the group `groupId` (Oolite's `ship.group.ships`), in
   * Oolite's `OOShipGroup` member order (owner decision of 2026-12-05, plan
   * 23.1-23): a join appends, so a group reads in the order its members
   * joined (the founding leader first) until one leaves; a member that leaves
   * is replaced by the group's last member (`OOShipGroup.m:268-296`), applied
   * at the commit for the dead and at once for a group change
   * (`../world/group-members.ts`). A member dead but not yet committed is
   * skipped, the rest kept in place. Empty for an id no group record has,
   * except the main station's group (3, plan 25-12): the station first, its
   * leader and first member, then the ships of the record, and the station
   * alone while the record is pruned (`groupMemberIdsOf`,
   * `./escort-order.ts`).
   */
  groupMembers(groupId: EntityId): readonly EntityId[];
  /**
   * The live escorts of `mother` (Oolite's `ship.escorts`): the ships whose
   * `ownerId` is `mother` (a pod's or a wreck's owner is no escort leader), in
   * Oolite's escort group order (plan 23.1-23): the escorts the mother's group
   * lists, in that group's order (`groupMembers`; Oolite's escort group is the
   * same `OOShipGroup` array when the mother has no other group,
   * `ShipEntity.m:6035-6047`, `:11960-11961`, merged in FIDELITY E-206), then
   * every other escort by escort slot, ties by ascending id. Empty for any
   * other id.
   */
  escortsOf(mother: EntityId): readonly EntityId[];
  /**
   * Another ship's shared AI state for a key of `SHARED_PARAM_KEYS` (D-23):
   * what Oolite's AI reads as `ship.AIScript.oolite_intership`
   * (`oolite-priorityai.js:1179`, `:1638`, `:2042-2055`, `:2302`) and the
   * comms role and personality. A fresh copy read at call time; `undefined`
   * unless `target` is a live ship whose AI is a started priority component
   * (Oolite's `oolite_intership` exists only after the constructor, `:52`).
   * The main station is the one target outside the store that answers (plan
   * 25-12): its script has decided the player's role before a ship of its
   * group asks (`:1179-1188`), so `prole` is `player-unknown`, the only role
   * the weights hold; its other keys stay `undefined` (its comms role is
   * `station`, which no ship of its group has). No group test: `:2302` reads
   * a scanned ship outside the group. A key outside the set answers
   * `undefined` at run time.
   */
  sharedParam<K extends SharedParamKey>(
    target: EntityId,
    key: K,
  ): SharedParamValues[K] | undefined;
  /**
   * `player.roleWeights` (D8): eight `"player-unknown"` entries, since
   * Wegolite keeps no player role history yet. A fresh array.
   */
  playerRoleWeights(): readonly string[];
}

/**
 * The cargo demand another ship can read in `oolite_intership`
 * (`oolite-priorityai.js:1638`, `:2042-2055`, `:2302`), -1 for a field not
 * set. The ship's own dropped-cargo record is private and not here.
 */
export interface SharedCargoDemandView {
  readonly cargodemand: number;
  readonly cargodemanded: number;
  readonly cargodemandmet: number;
  readonly cargodemandpaid: number;
}

/** A ship's comms role and personality (`oolite-priorityai.js:60-61`). */
export interface SharedCommsView {
  readonly role: string;
  readonly personality: string;
}

/** What `sharedParam` answers for each shared key. */
export interface SharedParamValues {
  readonly cd: SharedCargoDemandView;
  /** `oolite_intership.oolite_player_role`; null while undecided (`undefined` in Oolite). */
  readonly prole: string | null;
  readonly crp: SharedCommsView;
}

/** The current system as `systemInfo` reports it: a fresh copy. */
export interface SystemInfoView {
  /** Oolite's `system.ID`: the galaxy-local system index. */
  readonly systemId: number;
  /** Oolite's `galaxyNumber`. */
  readonly galaxy: number;
  readonly government: number;
  readonly economy: number;
}

/** Oolite's `ship.status` as the AI reads it (`WorldView.shipStatus`, plan 25-14). */
export type ShipStatus =
  | "STATUS_ACTIVE"
  | "STATUS_IN_FLIGHT"
  | "STATUS_LAUNCHING"
  | "STATUS_EXITING_WITCHSPACE"
  | "STATUS_DEAD";

/** The allegiances the priority AI derives for a station (`oolite-priorityai.js:1332-1378`). */
export type StationAllegiance =
  "galcop" | "hunter" | "neutral" | "pirate" | "thargoid";

/** A ship's hold as `cargoSpace` reports it: a fresh copy. */
/** A virtual wormhole as the AI reads it (`WorldView.wormhole`; plan 23-19). */
export interface WormholeView {
  /** The reference: the id of the ship that opened it. */
  readonly id: EntityId;
  /** Where it opened, in world metres. */
  readonly position: Vec3;
  /** `wormhole.expiryTime` in clock seconds (`tick / 120`). */
  readonly expiryTime: number;
  /** The destination system id. */
  readonly destination: number;
}

export interface CargoSpaceView {
  readonly capacity: number;
  readonly used: number;
  readonly available: number;
}

/** One commodity of a hold as `holdComposition` reports it (`ship.cargoList`). */
export interface HoldCommodityView {
  readonly commodity: string;
  /** The sum over the commodity's pods: 1 per spawn pod, the amount per scooped pod. */
  readonly quantity: number;
}

/** A commodity's economy facts as `marketCommodity` reports them: a fresh copy. */
export interface MarketCommodityView {
  /** Oolite's `price_economic`. */
  readonly priceEconomic: number;
  /** Oolite's `peak_export` (0..7). */
  readonly peakExport: number;
  /** Oolite's `peak_import` (0..7). */
  readonly peakImport: number;
}

/** A ship's home and destination system as `systems` reports them (-1 unset). */
export interface ShipSystemsView {
  readonly home: number;
  readonly destination: number;
}

/**
 * `NO_ENTITY` (`./ids.ts`) for the group rules below: this seam imports types
 * only (`tests/guards/ai-zone.test.ts`), so the value is spelt here.
 */
const NO_ENTITY: EntityId = 0;

/** The view questions the shared group rules below read (plan 25-12). */
export type GroupRulesView = Pick<
  WorldView,
  "ship" | "groupAddedAsGroup" | "groupLeader" | "groupMembers" | "escortsOf"
>;

/**
 * A ship's Oolite `group` (plan 25-12): none, the group of a record, or, for
 * a wingman, the escort group of its owner, which Wegolite keeps as the owner
 * and its escorts (`ShipEntity.m:11959-11963`: a ship accepted as an escort is
 * set to the mother's escort group, and added to the mother's group again when
 * that is another one).
 */
export type ShipGroup =
  | { readonly kind: "none" }
  | { readonly kind: "record"; readonly id: EntityId }
  | { readonly kind: "escorts"; readonly owner: EntityId };

const NO_SHIP_GROUP: ShipGroup = { kind: "none" };

/**
 * Whether `id`'s escort group is apart from its group (`[ship escortGroup] !=
 * [ship group]`; plan 25-12): true for a ship that did not found its group
 * (one with no group included), and for the founder of a group added as one
 * (`groupAddedAsGroup`), whose escort group Oolite makes on first use
 * (`ShipEntity.m:5991-5999`). False for any other founder, whose group is its
 * escort group (`setUpEscorts`, an adopted escort group, a pirate pack: the
 * merged model, FIDELITY E-206).
 */
export function escortGroupIsApart(
  view: GroupRulesView,
  id: EntityId,
): boolean {
  const groupId = view.ship(id)?.groupId ?? NO_ENTITY;
  return groupId !== id || view.groupAddedAsGroup(groupId);
}

/**
 * The owner of which `id` is a wingman, or `NO_ENTITY`: its live owner's
 * escorts hold it and that owner's escort group is apart from the owner's
 * group, so the ship is a member of both (plan 25-12). A stale or dead owner
 * makes no wingman.
 */
export function wingmanOwner(view: GroupRulesView, id: EntityId): EntityId {
  const owner = view.ship(id)?.ownerId ?? NO_ENTITY;
  if (owner === NO_ENTITY || owner === id) return NO_ENTITY;
  if (view.ship(owner) === undefined) return NO_ENTITY;
  if (!view.escortsOf(owner).includes(id)) return NO_ENTITY;
  return escortGroupIsApart(view, owner) ? owner : NO_ENTITY;
}

/** `ship.group` for `id` (see `ShipGroup`). */
export function shipGroupOf(view: GroupRulesView, id: EntityId): ShipGroup {
  const owner = wingmanOwner(view, id);
  if (owner !== NO_ENTITY) return { kind: "escorts", owner };
  const groupId = view.ship(id)?.groupId ?? NO_ENTITY;
  return groupId === NO_ENTITY
    ? NO_SHIP_GROUP
    : { kind: "record", id: groupId };
}

/**
 * `group.ships`, in the group's order: a record's members (`groupMembers`),
 * or the owner and then its escorts (`escortsOf`) for an escort group; none
 * for no group.
 */
export function shipGroupShips(
  view: GroupRulesView,
  group: ShipGroup,
): readonly EntityId[] {
  switch (group.kind) {
    case "none":
      return [];
    case "record":
      return view.groupMembers(group.id);
    case "escorts":
      return [group.owner, ...view.escortsOf(group.owner)];
  }
}

/** `group.leader`: a record's leader (`groupLeader`), an escort group's owner, none for no group. */
export function shipGroupLeader(
  view: GroupRulesView,
  group: ShipGroup,
): EntityId {
  switch (group.kind) {
    case "none":
      return NO_ENTITY;
    case "record":
      return view.groupLeader(group.id);
    case "escorts":
      return group.owner;
  }
}

/** Whether two `ShipGroup`s are the same group (Oolite's `==` on two groups). */
export function sameShipGroup(a: ShipGroup, b: ShipGroup): boolean {
  if (a.kind === "record" && b.kind === "record") return a.id === b.id;
  if (a.kind === "escorts" && b.kind === "escorts") return a.owner === b.owner;
  return a.kind === "none" && b.kind === "none";
}
