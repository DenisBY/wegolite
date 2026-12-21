// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The spawn half of the initial populator (Phase 22, WORLD-08): turn the planned
 * groups of one system into ships in a world, inert unless the AI table is
 * given.
 *
 * {@link populateSystemWorld} plans the system (`planSystemGroups` with the
 * production draws, `populationDraws` and `countDrawSource` of `streams.ts`) and
 * spawns the plan; {@link spawnPlannedGroups} spawns plans it is given.
 *
 * Placement follows Oolite (D-01, D-03). Each group's centre is one
 * `locationByCode` sample (`Universe.m:1783-1815`; no launch, no exclusion zone
 * beyond Oolite's own, no planet location) from the group's own `location`
 * stream; a remote pirate pack's centre z is `remotePackZ(z)`. Every ship but an
 * escort is scattered `randomSpatial(spread)` around the centre
 * (`Universe.m:2608-2692`, `addShipAt:`; spread 0 still takes the sampler's
 * draws) and given `randomQuaternion` (`scatter` and `orient` streams), unless
 * it lands within scanner range of the witchpoint: then it comes out of
 * witchspace with the exit rotation and 50 m/s (`Universe.m:2676-2690`,
 * `ShipEntity.m:11800-11814`; see {@link RepopulatedEntry}). An
 * escort sits at `escortCoordinates` of its mother's pose, the formation slot,
 * plus the per-axis jitter `escort radius * 6 * (u - 0.5)` of
 * `ShipEntity.m:1690-1705` (`scatter` stream), with the identity orientation
 * `newShipWithRole:` leaves it (`Entity.m:72`).
 *
 * Pitfall C4: every draw of a group (location, scatter, orientation, cargo
 * count) comes from that group's own stream, `populationStream(worldSeed,
 * ordinal, groupIndex, tag)`, never from an entity-id fork and never from
 * `world.rng`. Adding a group, or skipping one, therefore moves no other
 * group's ships in position, orientation or kit (ids aside, which are the
 * store's counter). The populator takes no draw from `world.rng` at all.
 *
 * D-05: a group spawns whole or not at all. Its full size counts against
 * `entityLimit - liveEntityCount(world)` and, for the records it creates,
 * against `MAX_WORLD_GROUPS`; a group that does not fit is skipped and the
 * next one is tried, in engine order. A group `spawnEntity` would refuse in part
 * is found by trial-spawning its inits into a scratch world first (the
 * `spawnTestAnarchy` pattern), so no partial group ever enters the world.
 *
 * D-11: the leader spawns first and its id is the group id. `World.groups`
 * gains `{ id, leader }` for each group a ship carries a record for
 * (`PlannedPopShip.groupRecord`): a leader-linked group (a freighter and its
 * escorts, a pirate pack) takes its leader's id; a leaderless `addGroup` group
 * (hunters, independent pirates, police, interceptors) takes its first ship, the
 * founding member, as both id and leader. Followers and escorts carry
 * `groupId` = that id; an escort carries `ownerId` = its mother's id and its
 * slot. The station patrol joins the main station's group
 * (`PlannedPopShip.staticGroup`, plan 25-12): it carries `STATION_GROUP_ID`,
 * and the spawn makes sure of the record `{ 3, 3 }` (`ensureStationGroup`),
 * which counts against `MAX_WORLD_GROUPS` when it is new. The records stay
 * strictly ascending.
 *
 * A ship is inert (`ai: null`) unless the caller passes the role-to-AI table
 * (`PopulateOptions.ai`, plan 23-24, D-19): then the traders, the pirates (plan
 * 23.1-17), the escorts of either, the police and the light bounty hunters
 * (plan 25-15) get the priority AI (`priorityTreeOf`); a medium or heavy
 * hunter stays inert (D9). Every ship carries its kit:
 * bounty, primary role,
 * cargo count and kind together (the folded pod-kind todo, spawn half), fuel,
 * home and destination system, injector, weapon types and, written after
 * `spawnEntity`, `steer.accuracy`. No ship carries a missile (T-22-14, a cut).
 *
 * Total (T-22-15, T-22-16): never throws for any facts, records or world; every
 * rejection loop is capped by `MAX_PLACEMENT_TRIES`; a plan the world cannot
 * take is skipped whole.
 */

import { createPriorityAi } from "../../ai/priority.js";
import {
  pirateFreighterTreeFor,
  pirateInterceptorTreeFor,
  pirateStartBranch,
  policeTreeFor,
  traderTreeFor,
} from "../../ai/priority/trees.js";
import type { PirateStartBranch, TreeId } from "../../ai/priority/trees.js";
import { ARRIVAL_SPEED } from "../../hyperspace/arrival.js";
import { add, identity, length, sub, vec } from "../../math.js";
import type { Quat, Vec3 } from "../../math.js";
import { rngNext } from "../../rng.js";
import type { RngState } from "../../rng.js";
import { escortCoordinates } from "../../npc/escort.js";
import type { RepopulationFacts } from "../../npc/stats.js";
import { CARGO_KINDS } from "../entity.js";
import type { CargoKindName, SpawnInit } from "../entity.js";
import { MAIN_STATION_ID, NO_ENTITY, MAX_ENTITIES } from "../ids.js";
import type { EntityId } from "../ids.js";
import type { SystemLayout } from "../layout.js";
import {
  MAX_ENTITY_CARGO,
  MAX_UINT32,
  MAX_WORLD_GROUPS,
  POPULATION_ENTITY_LIMIT,
} from "../limits.js";
import {
  locationByCode,
  randomQuaternion,
  randomSpatial,
} from "../placement.js";
import type { LocationCode } from "../placement.js";
import { isScanClass } from "../populate.js";
import { ensureStationGroup } from "../group-members.js";
import { startStation } from "../station-responder.js";
import {
  STATION_GROUP_ID,
  createWorld,
  liveEntityCount,
  spawnEntity,
} from "../world.js";
import type { World } from "../world.js";
import { planSystemGroups } from "./groups.js";
import type { GroupPlan, PlannedPopShip, PopulationRecord } from "./groups.js";
import { ESCORT_PRIMARY_ROLE } from "./escorts.js";
import {
  autoAiOf,
  createPlannedShip,
  recordHasRole,
  sunSkimmerInsulation,
} from "./kit.js";
import {
  PIRATE_FIGHTER_AI_FILE,
  PIRATE_FREIGHTER_AI_FILE,
  PIRATE_INTERCEPTOR_AI_FILE,
  remotePackZ,
} from "./pirates.js";
import type { SystemFacts } from "./plan.js";
import { STATION_PATROL_ROLE } from "./police.js";
import { witchspaceExitRotation } from "./repop-places.js";
import type { LaunchPose } from "./repop-places.js";
import type { PopulationDraws, PopulationTag } from "./streams.js";
import { POPULATOR_ENTRIES } from "./table.js";
import {
  countDrawSource,
  populationDraws,
  populationStream,
} from "./streams.js";

/** What a spawn call did. */
export interface PopulateSystemResult {
  /** Groups whose ships all entered the world. */
  readonly spawnedGroups: number;
  /**
   * Groups left out: one that did not fit the entity limit, the group bound or
   * the id counter, one the world would refuse in part, one at a location the
   * port does not place, and one with no ships (a role the catalogue lacks).
   */
  readonly skippedGroups: number;
  /** Ships spawned. */
  readonly entities: number;
  /** Group records added to `World.groups`. */
  readonly groupRecords: number;
  /** Placement samples that took a rejection loop's fallback (spawned groups). */
  readonly fallbacks: number;
}

export interface PopulateOptions {
  /**
   * The most live entities the populated world may hold; default
   * `POPULATION_ENTITY_LIMIT` (the store's cap less the measured debris
   * reserve, D-06). Values above `MAX_ENTITIES` count as `MAX_ENTITIES`, as the
   * store cannot hold more.
   */
  readonly entityLimit?: number;
  /** The spawn tick of every ship; default 0 ("present at world creation"). */
  readonly tick?: number;
  /**
   * Oolite's `autoAImap.plist` (the compiled `auto-ai-map` table): the
   * AI file of each role, built by the app from the compiled table (D-19: only
   * with the `ai` flag, on in ordinary play since 23.1-20). Absent, every ship
   * spawns inert (`ai: null`), exactly as before plan 23-24. Present, a ship
   * gets the priority tree `priorityTreeOf` picks for it.
   */
  readonly ai?: AutoAiTable;
  /**
   * The plans are the repopulator's (Phase 26): where their ships enter and the
   * streams their placement draws from. Absent, the plans are the initial
   * population's, placed by their location code from `populationStream`.
   */
  readonly repopulated?: RepopulatedSpawn;
}

/** The sites of a group's placement draws. */
type PlacementTag = Extract<
  PopulationTag,
  "location" | "scatter" | "orient" | "cargo" | "sunskim"
>;

/**
 * Where a repopulated group enters (Phase 26, WORLD-19): around the point of a
 * wormhole, or launched from the main planet, each ship of the plan in its own
 * pose (`repositionForLaunch`).
 *
 * A ship that enters within a scanner range of the witchpoint comes out of
 * witchspace, as Oolite's `addShipAt:` has it (`Universe.m:2676-2690`,
 * `witchspaceLeavingEffects`, `ShipEntity.m:11800-11814`): it takes the exit
 * rotation instead of a random one and flies at 50 m/s. The same rule holds
 * for the initial population (Phase 26.1, D-11), whose ships Oolite adds
 * through the same `addShipAt:`. An escort keeps its formation pose, in both
 * populations: Oolite sets the escorts up after `addShipAt:`.
 */
export type RepopulatedEntry =
  | { readonly kind: "wormhole"; readonly centre: Vec3 }
  | { readonly kind: "planet"; readonly poses: readonly LaunchPose[] };

/** The spawn of a repopulated group: its own streams and where it enters. */
export interface RepopulatedSpawn {
  /** The stream of a placement site, from its start. */
  readonly stream: (tag: PlacementTag) => RngState;
  /** In place of the location code's sample. */
  readonly entry: RepopulatedEntry;
}

/** Role to AI file, as `autoAImap.plist` maps it. */
export type AutoAiTable = ReadonlyMap<string, string>;

/**
 * The AI file of every trader role (`autoAImap.plist`: `trader`,
 * `trader-courier`, `trader-smuggler`, `sunskim-trader`).
 */
export const TRADER_AI_FILE = "oolite-traderAI.js";

/** The AI file `setUpOneEscort:` gives an escort (`autoAImap.plist`, `escort`). */
export const ESCORT_AI_FILE = "oolite-escortAI.js";

/**
 * `setUpOneEscort:`'s `defaultRole` (`ShipEntity.m:1717-1726`): `wingman`
 * under a police mother, else `escort`.
 */
function escortDefaultRole(mother: PopulationRecord): string {
  return mother.scanClass === "CLASS_POLICE" ? "wingman" : ESCORT_PRIMARY_ROLE;
}

/** The AI file of `police`, `interceptor` and `wingman` (`autoAImap.plist`). */
export const POLICE_AI_FILE = "oolite-policeAI.js";

/**
 * The AI file of `hunter`, the light bounty hunter (`autoAImap.plist`). The
 * medium and heavy hunters' `oolite-bountyHunterLeaderAI.js` has no tree (D9).
 */
export const HUNTER_AI_FILE = "oolite-bountyHunterAI.js";

/**
 * The AI file `autoAImap.plist` gives `pirate` and the pirate fighter roles;
 * a pack's fighters are switched to `PIRATE_FIGHTER_AI_FILE`.
 */
export const PIRATE_AI_FILE = "oolite-pirateAI.js";

/**
 * The tree the AI file `file` gives ship `ship` of a group planned in
 * `system`, or null for a file with no tree (the hunter leaders' script, D9):
 *
 * - `oolite-traderAI.js`: the trader tree its primary role selects
 *   (`traderTreeFor`, `oolite-traderAI.js:43-59`);
 * - `oolite-pirateAI.js` and `oolite-pirateFighterAI.js`: `pirate` and
 *   `pirate-fighter`, which have one start each;
 * - `oolite-pirateFreighterAI.js` and `oolite-pirateInterceptorAI.js`: the
 *   tree of the start branch `aiStarted` takes from the ship's home,
 *   destination and fuel and the current system (`pirateStartBranch`,
 *   `oolite-pirateFreighterAI.js:113-157`,
 *   `oolite-pirateInterceptorAI.js:42-58`, `:112-168`). `aiStarted` runs on the
 *   ship's first update (`ShipEntity.m:2347-2351`), after every populator
 *   write, so the planned ship's final facts are the ones it reads;
 * - `oolite-policeAI.js`: the police tree of the planned primary role
 *   (`policeTreeFor`, `oolite-policeAI.js:39-56`), read in `aiStarted` after
 *   the populator's writes: the station patrol's and the witchpoint wing's
 *   own, every other police ship (an interceptor is `police` from
 *   `newShipWithRole:`, `Universe.m:3652-3655`) the space-lane tree;
 * - `oolite-bountyHunterAI.js`: `hunter` (plan 25-15, AI-04).
 *
 * A police group needs no leader-role write here: Oolite's first evaluation
 * appoints the first ship (`configurationAppointGroupLeader`,
 * `oolite-priorityai.js:4747-4767`; no police hull of a group differs in
 * having a hyperspace motor) and gives it the script's leader role, which is
 * the role every ship of the group already has. The spawn's founder is that
 * leader.
 */
function treeOfAiFile(
  file: string | undefined,
  ship: PlannedPopShip,
  system: number,
): TreeId | null {
  const branch = (): PirateStartBranch =>
    pirateStartBranch({
      homeSystem: ship.homeSystem,
      destinationSystem: ship.destinationSystem,
      currentSystem: system,
      fuel: ship.fuel,
    });
  switch (file) {
    case TRADER_AI_FILE:
      return traderTreeFor(ship.primaryRole);
    case PIRATE_AI_FILE:
      return "pirate";
    case PIRATE_FIGHTER_AI_FILE:
      return "pirate-fighter";
    case PIRATE_FREIGHTER_AI_FILE:
      return pirateFreighterTreeFor(branch());
    case PIRATE_INTERCEPTOR_AI_FILE:
      return pirateInterceptorTreeFor(ship.primaryRole, branch());
    case POLICE_AI_FILE:
      return policeTreeFor(ship.primaryRole);
    case HUNTER_AI_FILE:
      return "hunter";
    default:
      return null;
  }
}

/**
 * The priority tree of ship `index` of a planned group (`records[index]` is its
 * record) planned in `system`, or null for a ship that stays inert (plan 23-24,
 * AI-03; the pirates since plan 23.1-17, AI-04):
 *
 * - A ship added by role takes the AI `newShipWithRole:` gives it
 *   (`Universe.m:3638-3643`): with `auto_ai`, `table[role]` for the role it was
 *   added with, unless the populator's `switchAI` replaced it (the pirate
 *   pack's three switches, `oolite-populator.js:1758`, `:1777`, `:1870`,
 *   recorded on the planned ship as `switchedAi`). The file selects the tree
 *   (`treeOfAiFile`). The opportunist's `switchAI` is a recorded cut (FIDELITY
 *   E-204), so an opportunist flies the trader tree.
 * - An escort takes the AI `setUpOneEscort:` gives it (`ShipEntity.m:1731-1746`):
 *   `table[defaultRole]`, else `table["escort"]`, with `auto_ai`. When that is
 *   `oolite-escortAI.js` it flies the `escort` tree, but only when its mother
 *   flies a tree: a trader's and a pirate freighter's escorts fly it, the
 *   escorts of a mother with no tree stay inert with her. No police or hunter
 *   record of the catalogue has escorts, so no escort takes `wingman`'s file.
 * - The hunter leaders' file (`hunter-medium`, `hunter-heavy`) has no tree
 *   (D9), so such a ship stays inert.
 */
export function priorityTreeOf(
  ships: readonly PlannedPopShip[],
  records: readonly PopulationRecord[],
  index: number,
  table: AutoAiTable,
  system: number,
): TreeId | null {
  const ship = ships[index];
  const record = records[index];
  if (ship === undefined || record === undefined || !autoAiOf(record)) {
    return null;
  }
  const owner = ship.ownerIndex;
  if (ship.escortSlot !== null && owner !== null) {
    if (!Number.isInteger(owner) || owner < 0 || owner >= index) return null;
    const mother = records[owner];
    if (mother === undefined) return null;
    if (priorityTreeOf(ships, records, owner, table, system) === null) {
      return null;
    }
    const file =
      table.get(escortDefaultRole(mother)) ?? table.get(ESCORT_PRIMARY_ROLE);
    return file === ESCORT_AI_FILE ? "escort" : null;
  }
  return treeOfAiFile(ship.switchedAi ?? table.get(ship.role), ship, system);
}

/** The largest group index a stream can key (`streams.ts`). */
const MAX_GROUP_INDEX = 0xfffffffe;

/**
 * The chance that a `trader` with a sunskim hull, coming out of witchspace,
 * becomes a sun-skimmer (`randf() < 0.25`, `Universe.m:2680`).
 */
const ARRIVING_SUNSKIMMER_SHARE = 0.25;

/** `addGroup` and `addShips` spreads of the script, in metres. */
const SPREAD_LIGHT_HUNTERS = 2_000;
const SPREAD_INDEPENDENT_PIRATES = 2_500;
const SPREAD_PIRATE_ASSISTANTS = 4_000;
const SPREAD_POLICE = 2_000;
const SPREAD_INTERCEPTORS = 2_000;

/**
 * The `spread` the script passes for a ship of the entry's builder
 * (`oolite-populator.js:1385`, `1459-1537` single traders: 0; `:1580` hunters
 * 2E3; `:1706` independent pirates 2.5E3; `:1800` pack leaders 0, `:1741` pack
 * assistants 4E3; `:2059` police 2E3; `:2086` the station patrol 0; `:2105`
 * interceptors 2E3). A pack's escorts are not scattered, they are placed in
 * formation.
 */
function spreadOf(plan: GroupPlan, index: number): number {
  const builder = POPULATOR_ENTRIES[plan.ordinal]?.builder ?? null;
  switch (builder) {
    case "lightHunter":
      return SPREAD_LIGHT_HUNTERS;
    case "independentPirate":
      return SPREAD_INDEPENDENT_PIRATES;
    case "policePatrol":
      return SPREAD_POLICE;
    case "interceptors":
      return SPREAD_INTERCEPTORS;
    case "lightPirateLocal":
    case "lightPirateRemote":
    case "mediumPirateLocal":
    case "mediumPirateRemote":
    case "heavyPirateLocal":
    case "heavyPirateRemote":
      return index === 0 ? 0 : SPREAD_PIRATE_ASSISTANTS;
    case "freighter":
    case "courierShort":
    case "courierLong":
    case "smuggler":
    case "stationPatrol":
    case null:
      return 0;
  }
}

/** A count input as Oolite's `oo_unsignedIntForKey` yields it: a safe integer >= 0, else 0. */
function countInput(value: number): number {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/**
 * The cargo capsule count of one ship at spawn for its final cargo kind: the
 * count rule of `setCargoFlag:` (`ShipEntity.m:7323-7375`). A kind-keyed
 * sibling of the frozen inert `cargoCountAtSpawn`, which keys on the populator
 * role instead.
 *
 * - `unset`: no cargo, no draw.
 * - Every other kind: `num` is `likelyCargo * (0.5 + randf())` truncated and
 *   capped at the capacity `maxCargo` when `likelyCargo > 0` (one draw), else
 *   the capacity; then capped at 200 (`MAX_ENTITY_CARGO`).
 * - `pirate` (`CARGO_FLAG_PIRATE`): a Ranrot fraction `Ranrot() % (1 + num / 2)`
 *   of `num` (a second draw, none when `num` is 0).
 *
 * `maxAvailableCargoSpace` is `max_cargo - equipment_weight`; the weight is 0 for
 * the shipped catalogue, so the capacity is `maxCargo` (as in the inert path).
 * Total: an input that is not a safe integer >= 0 counts as 0; the result is an
 * integer in `0..MAX_ENTITY_CARGO`.
 */
export function cargoCountForKind(
  kind: CargoKindName,
  record: Pick<PopulationRecord, "likelyCargo" | "maxCargo">,
  rng: RngState,
): number {
  if (kind === "unset") return 0;
  const likely = countInput(record.likelyCargo);
  const capacity = countInput(record.maxCargo);
  let num = capacity;
  if (likely > 0) {
    num = Math.min(Math.floor(likely * (0.5 + rngNext(rng))), capacity);
  }
  num = Math.min(num, MAX_ENTITY_CARGO);
  if (kind !== "pirate") return num;
  if (num === 0) return 0;
  return Math.floor(rngNext(rng) * (1 + Math.floor(num / 2)));
}

/** One ship of a group, ready for `spawnEntity`, with the accuracy written after it. */
interface ShipSpawn {
  readonly init: SpawnInit;
  readonly accuracy: number;
}

/** A group's built spawn: its ships and the group records it creates. */
interface GroupSpawn {
  readonly ships: readonly ShipSpawn[];
  /** Offsets from the first ship's id of each new group record's leader, ascending. */
  readonly recordLeaders: readonly number[];
  /** Whether a ship joins the main station's group (`staticGroup`, plan 25-12). */
  readonly stationGroup: boolean;
  /**
   * The offset of the group's leaderless founder, whose record is marked
   * `addedAsGroup` (plan 25-12: `system.addGroup`, `addGroupShips`), or -1.
   */
  readonly addedRecord: number;
  readonly fallbacks: number;
}

/** The placement of the code, or undefined for a code the port never places. */
function isPlaceable(code: string): code is LocationCode {
  return (
    code === "LANE_WP" ||
    code === "LANE_WS" ||
    code === "LANE_PS" ||
    code === "LANE_WPS" ||
    code === "STATION_AEGIS" ||
    code === "WITCHPOINT"
  );
}

/**
 * The ship index whose id is the group id of ship `index`, or -1 for no group
 * of the plan's own (none, or the main station's group, `staticGroup`).
 */
function groupKeyOf(
  ships: readonly PlannedPopShip[],
  index: number,
  firstLeaderless: number,
): number {
  const ship = ships[index];
  if (ship === undefined || !ship.groupRecord) return -1;
  if (ship.staticGroup !== undefined) return -1;
  const link = ship.leaderIndex;
  if (link === null) return firstLeaderless;
  if (!Number.isInteger(link) || link < 0 || link > index) return -1;
  return ships[link]?.groupRecord === true ? link : -1;
}

/** Where a planned ship enters the world and what the plan leaves to its spawn. */
interface PlannedShipSpawn extends Required<
  Pick<SpawnInit, "position" | "orientation" | "speed" | "ownerId" | "groupId">
> {
  /** The drift it enters with; none when absent. */
  readonly velocity?: Vec3 | undefined;
  readonly cargo: number;
  readonly tree: TreeId | null;
  readonly tick: number;
  /**
   * The heat insulation the spawn decided, over the plan's: an arriving
   * sun-skimmer's (`Universe.m:2676-2690`). Absent, the plan's own.
   */
  readonly heatInsulation?: number | undefined;
}

/**
 * The init of planned ship `ship` of record `record`. With a tree its AI record
 * comes from the one builder, its initialisation think due at the spawn tick
 * (`aiStarted`, `ShipEntity.m:2347-2351`), with the mother's `_maxEscortCount`.
 */
function plannedShipInit(
  ship: PlannedPopShip,
  record: PopulationRecord,
  spawn: PlannedShipSpawn,
): SpawnInit {
  const { position, orientation, speed, ownerId, groupId, cargo, tree, tick } =
    spawn;
  const { velocity } = spawn;
  const heatInsulation = spawn.heatInsulation ?? ship.heatInsulation;
  return {
    kind: "ship",
    specKey: record.key,
    scanClass: record.scanClass as SpawnInit["scanClass"],
    position,
    orientation,
    radius: record.radius,
    speed,
    ...(velocity === undefined ? {} : { velocity }),
    ai:
      tree === null
        ? null
        : createPriorityAi(tree, tick, ship.maxEscortCount ?? 0),
    maxEnergy: record.maxEnergy,
    energyRechargeRate: record.energyRechargeRate,
    escortSlot: ship.escortSlot ?? 0,
    ownerId,
    groupId,
    bounty: ship.bounty,
    role: ship.primaryRole,
    // Cargo and its kind are named together in every init (the pod-kind guard).
    cargo,
    // An unknown kind is -1 on purpose: `spawnEntity` refuses it as out of
    // domain, so `trialSpawns` skips the group (counted in `skippedGroups`)
    // instead of the kind being masked as `unset` (IN-04 of the review).
    cargoKind: CARGO_KINDS.indexOf(ship.cargoKind),
    fuel: ship.fuel,
    homeSystem: ship.homeSystem,
    destinationSystem: ship.destinationSystem,
    hasInjectors: ship.injector,
    weaponTypes: { ...ship.weaponTypes },
    ...(heatInsulation === undefined ? {} : { heatInsulation }),
  };
}

/** The record of each planned ship; undefined when one has none or an unknown scan class. */
function recordsOfShips(
  ships: readonly PlannedPopShip[],
  recordOf: (key: string) => PopulationRecord | undefined,
): PopulationRecord[] | undefined {
  const records: PopulationRecord[] = [];
  for (const ship of ships) {
    const record = recordOf(ship.recordKey);
    if (record === undefined || !isScanClass(record.scanClass)) {
      return undefined;
    }
    records.push(record);
  }
  return records;
}

/**
 * Build the inits of one group: the draws, the poses and the kit. Undefined when
 * the plan cannot be built (no ships, an unplaced location, a launch that does
 * not pose every ship, a record the plan names but the catalogue lacks or an
 * unknown scan class). Pure in the world: it
 * reads only `firstId`, the id the first ship will get.
 */
function buildGroupSpawn(
  worldSeed: number,
  layout: SystemLayout,
  plan: GroupPlan,
  byKey: ReadonlyMap<string, PopulationRecord>,
  firstId: number,
  tick: number,
  ai: AutoAiTable | undefined,
  repopulated: RepopulatedSpawn | undefined,
): GroupSpawn | undefined {
  const { ships } = plan;
  if (ships.length === 0 || !isPlaceable(plan.location)) return undefined;
  if (
    !Number.isSafeInteger(plan.ordinal) ||
    plan.ordinal < 0 ||
    plan.ordinal > MAX_UINT32 ||
    !Number.isSafeInteger(plan.groupIndex) ||
    plan.groupIndex < 0 ||
    plan.groupIndex > MAX_GROUP_INDEX
  ) {
    return undefined;
  }
  const records = recordsOfShips(ships, (recordKey) => byKey.get(recordKey));
  if (records === undefined) return undefined;
  const { ordinal, groupIndex } = plan;
  const stream = (tag: PlacementTag): RngState =>
    repopulated?.stream(tag) ??
    populationStream(worldSeed, ordinal, groupIndex, tag);
  const location = stream("location");
  const scatter = stream("scatter");
  const orient = stream("orient");
  const cargoStream = stream("cargo");
  const sunskim = stream("sunskim");

  const entry = repopulated?.entry;
  const poses = entry?.kind === "planet" ? entry.poses : undefined;
  if (poses !== undefined && poses.length !== ships.length) return undefined;
  const sample =
    entry === undefined
      ? locationByCode(location, plan.location, layout)
      : {
          position:
            entry.kind === "wormhole" ? entry.centre : layout.planet.position,
          fallback: false,
        };
  let fallbacks = sample.fallback ? 1 : 0;
  const centre: Vec3 = plan.remotePack
    ? vec(sample.position.x, sample.position.y, remotePackZ(sample.position.z))
    : sample.position;

  let firstLeaderless = -1;
  let stationGroup = false;
  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i];
    if (ship?.groupRecord !== true) continue;
    if (ship.staticGroup !== undefined) {
      stationGroup = true;
    } else if (firstLeaderless < 0 && ship.leaderIndex === null) {
      firstLeaderless = i;
    }
  }

  const positions: Vec3[] = [];
  const orientations: Quat[] = [];
  // `getWitchspaceExitPosition`, the origin, and `SCANNER_MAX_RANGE`: a ship
  // `addShipAt:` places this close leaves witchspace (`Universe.m:2676-2690`,
  // `ShipEntity.m:11800-11814`), in the initial population and in a
  // repopulation alike.
  const leavesWitchspace = (position: Vec3): boolean =>
    length(sub(position, layout.witchpoint.position)) <= layout.scannerRange;
  const spawns: ShipSpawn[] = [];
  const recordLeaders: number[] = [];
  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i] as PlannedPopShip;
    const record = records[i] as PopulationRecord;
    const owner = ship.ownerIndex;
    const mother =
      ship.escortSlot !== null &&
      owner !== null &&
      Number.isInteger(owner) &&
      owner >= 0 &&
      owner < i
        ? owner
        : -1;

    let position: Vec3;
    let orientation: Quat;
    let velocity: Vec3 | undefined;
    let speed = 0;
    let heatInsulation: number | undefined;
    const launched = poses?.[i];
    if (launched !== undefined) {
      ({ position, orientation, velocity } = launched);
    } else if (mother >= 0) {
      const motherRecord = records[mother] as PopulationRecord;
      const slot = ship.escortSlot ?? 0;
      const formation = escortCoordinates(
        {
          position: positions[mother] as Vec3,
          orientation: orientations[mother] as Quat,
        },
        motherRecord.radius,
        slot,
      );
      // `setUpOneEscort:` (`ShipEntity.m:1690-1705`): per axis, the escort's own
      // collision radius times 6 (12 above `MAX_ESCORTS`) times `randf() - 0.5`.
      const reach = record.radius * (slot < 16 ? 6 : 12);
      const jx = reach * (rngNext(scatter) - 0.5);
      const jy = reach * (rngNext(scatter) - 0.5);
      const jz = reach * (rngNext(scatter) - 0.5);
      position = add(formation, vec(jx, jy, jz));
      orientation = identity();
    } else {
      const offset = randomSpatial(scatter, spreadOf(plan, i));
      if (offset.fallback) fallbacks += 1;
      position = add(centre, offset.position);
      if (leavesWitchspace(position)) {
        orientation = witchspaceExitRotation(orient);
        speed = ARRIVAL_SPEED;
        // An arriving `trader` with a sunskim hull becomes a sun-skimmer one
        // time in four (`Universe.m:2676-2690`). The draw is the group's own
        // `sunskim` stream, which no arriving plan draws from, so no other
        // ship's draws move.
        if (
          ship.role === "trader" &&
          recordHasRole(record, "sunskim-trader") &&
          rngNext(sunskim) < ARRIVING_SUNSKIMMER_SHARE
        ) {
          heatInsulation = sunSkimmerInsulation(
            ship.heatInsulation,
            record.maxFlightSpeed,
          );
        }
      } else {
        orientation = randomQuaternion(orient);
      }
    }
    positions.push(position);
    orientations.push(orientation);

    const key = groupKeyOf(ships, i, firstLeaderless);
    if (key === i) recordLeaders.push(i);
    const cargo = cargoCountForKind(ship.cargoKind, record, cargoStream);
    // D-19: no table, no AI.
    const tree =
      ai === undefined
        ? null
        : priorityTreeOf(ships, records, i, ai, plan.system);
    const init = plannedShipInit(ship, record, {
      position,
      orientation,
      speed,
      velocity,
      cargo,
      tree,
      tick,
      heatInsulation,
      ownerId: mother >= 0 ? firstId + mother : NO_ENTITY,
      groupId:
        ship.groupRecord && ship.staticGroup !== undefined
          ? ship.staticGroup
          : key >= 0
            ? firstId + key
            : NO_ENTITY,
    });
    spawns.push({ init, accuracy: ship.accuracy });
  }
  const addedRecord = recordLeaders.includes(firstLeaderless)
    ? firstLeaderless
    : -1;
  return { ships: spawns, recordLeaders, stationGroup, addedRecord, fallbacks };
}

/** Whether `world` takes every init of the group (the scratch world's own rules). */
function trialSpawns(spawns: readonly ShipSpawn[], tick: number): boolean {
  const scratch = createWorld(0);
  for (const { init } of spawns) {
    if (!spawnEntity(scratch, init, tick).ok) return false;
  }
  return true;
}

/**
 * Insert a group record keeping `world.groups` strictly ascending by id,
 * marked `addedAsGroup` when `added` (plan 25-12).
 */
export function insertGroupRecord(
  world: World,
  id: number,
  leader: number,
  added: boolean,
): void {
  let at = world.groups.length;
  while (at > 0 && (world.groups[at - 1]?.id ?? 0) > id) at -= 1;
  world.groups.splice(
    at,
    0,
    added ? { id, leader, addedAsGroup: true } : { id, leader },
  );
}

/**
 * Spawn the planned groups into `world`, in the order given (engine order for a
 * `planSystemGroups` result). See the module comment for the rules; the
 * result counts what happened.
 */
export function spawnPlannedGroups(
  world: World,
  layout: SystemLayout,
  plans: readonly GroupPlan[],
  records: readonly PopulationRecord[],
  options: PopulateOptions = {},
): PopulateSystemResult {
  const limit = Math.min(
    options.entityLimit ?? POPULATION_ENTITY_LIMIT,
    MAX_ENTITIES,
  );
  const tick = options.tick ?? 0;
  const byKey = new Map<string, PopulationRecord>();
  for (const record of records) {
    if (!byKey.has(record.key)) byKey.set(record.key, record);
  }
  let spawnedGroups = 0;
  let skippedGroups = 0;
  let entities = 0;
  let groupRecords = 0;
  let fallbacks = 0;

  for (const plan of plans) {
    const size = plan.ships.length;
    const firstId = world.store.nextId;
    const fits =
      size > 0 &&
      Number.isSafeInteger(firstId) &&
      firstId + size - 1 <= MAX_UINT32 &&
      size <= limit - liveEntityCount(world);
    const built = fits
      ? buildGroupSpawn(
          world.worldSeed,
          layout,
          plan,
          byKey,
          firstId,
          tick,
          options.ai,
          options.repopulated,
        )
      : undefined;
    const stationRecord =
      built?.stationGroup === true &&
      !world.groups.some((group) => group.id === STATION_GROUP_ID)
        ? 1
        : 0;
    if (
      built === undefined ||
      world.groups.length + built.recordLeaders.length + stationRecord >
        MAX_WORLD_GROUPS ||
      built.recordLeaders.some((offset) =>
        world.groups.some((group) => group.id === firstId + offset),
      ) ||
      !trialSpawns(built.ships, tick)
    ) {
      skippedGroups += 1;
      continue;
    }

    const spawnedIds: number[] = [];
    let refused = false;
    for (const { init, accuracy } of built.ships) {
      const result = spawnEntity(world, init, tick);
      if (!result.ok) {
        refused = true;
        break;
      }
      result.entity.steer.accuracy = accuracy;
      spawnedIds.push(result.entity.id);
    }
    if (refused) {
      // Unreachable after the trial spawn; never leave a partial group.
      for (const id of spawnedIds) world.store.kill(id);
      skippedGroups += 1;
      continue;
    }
    for (const offset of built.recordLeaders) {
      const id = firstId + offset;
      insertGroupRecord(world, id, id, offset === built.addedRecord);
    }
    // The group bound was checked above, so the record is made here.
    if (stationRecord > 0) ensureStationGroup(world);
    spawnedGroups += 1;
    entities += size;
    groupRecords += built.recordLeaders.length + stationRecord;
    fallbacks += built.fallbacks;
  }
  return Object.freeze({
    spawnedGroups,
    skippedGroups,
    entities,
    groupRecords,
    fallbacks,
  });
}

/**
 * Populate `world` with the initial population of the system `facts` describe:
 * plan every group with the production draws (each entry and group on its own
 * forked streams of the world seed) and spawn them. A pure function of the world
 * seed, the layout, the facts and the records, so the same arrival builds the
 * same world (equal `hashWorld`). With the AI table the main station's script
 * starts too (`startStation`, plan 26-11), whatever the groups did.
 */
export function populateSystemWorld(
  world: World,
  layout: SystemLayout,
  facts: SystemFacts,
  records: readonly PopulationRecord[],
  options: PopulateOptions = {},
): PopulateSystemResult {
  const plans = planSystemGroups(facts, records, {
    counts: countDrawSource(world.worldSeed),
    group: (ordinal, groupIndex) =>
      populationDraws(world.worldSeed, ordinal, groupIndex),
  });
  const result = spawnPlannedGroups(world, layout, plans, records, options);
  if (options.ai !== undefined) {
    startStation(world.station, world.worldSeed, options.tick ?? 0);
  }
  return result;
}

// ---------------------------------------------------------------------------
// The main station's launches (plan 25-14, D-01)

/** What one queued station launch asks for: the rule that queued it and the role it draws its hull for. */
export interface StationLaunchOrder {
  readonly kind: "police" | "defence";
  readonly role: string;
}

/** A station launch's spawn: the init `launchFromStation` takes and the accuracy written after it. */
export interface StationLaunchSpawn {
  readonly init: SpawnInit;
  readonly accuracy: number;
}

/**
 * The tree of a police or defence launch (`switchAITo:@"oolite-defenseShipAI.js"`).
 * The abandonment reads it to cast such a ship's crew (`crewRuleOf`,
 * `../abandon.ts`).
 */
export const STATION_LAUNCH_TREE: TreeId = "defense-ship";

/**
 * The ship of one station launch (`StationEntity.m:1311-1364` for a police
 * launch, `:1367-1459` for a defence launch), built as `newShipWithRole:`
 * builds it (`createPlannedShip`: the record of `order.role` picked from
 * `records`, then its injector and accuracy draws, all from `draws`), with
 * the defence-ship tree for both rules (`switchAITo:@"oolite-defenseShipAI.js"`;
 * the tree's own constants, and no leader role, which that script never
 * sets) and the writes of the rule:
 *
 * - police: the primary role `police`, bounty 0, no owner (`:1349-1357`);
 * - defence: the primary role `defense_ship`, the record's bounty, owned by
 *   the main station (`:1418-1435`).
 *
 * The target is the caller's: it is set after the launch, when it is still
 * alive. `stationLaunchSpawn` says the rest.
 */
export function buildStationLaunchShip(
  order: StationLaunchOrder,
  records: readonly PopulationRecord[],
  systemIndex: number,
  draws: PopulationDraws,
  tick: number,
  groupId: EntityId,
): StationLaunchSpawn | undefined {
  const police = order.kind === "police";
  return stationLaunchSpawn(
    order.role,
    {
      role: police ? "police" : "defense_ship",
      clean: police,
      ownerId: police ? NO_ENTITY : MAIN_STATION_ID,
      tree: STATION_LAUNCH_TREE,
    },
    records,
    systemIndex,
    draws,
    tick,
    groupId,
  );
}

/**
 * The ship of one patrol launch (plan 26-11; `launchPatrol`,
 * `StationEntity.m:1681-1706`) on a hull of `hullRole`: the primary role
 * `police-station-patrol`, bounty 0, no owner, and the police script's tree
 * for that role (`switchAITo:@"oolite-policeAI.js"`). Not the populator's
 * patrol (`buildStationPatrol`), which draws its own hull role and has
 * escorts. `stationLaunchSpawn` says the rest.
 */
export function buildStationPatrolShip(
  hullRole: string,
  records: readonly PopulationRecord[],
  systemIndex: number,
  draws: PopulationDraws,
  tick: number,
  groupId: EntityId,
): StationLaunchSpawn | undefined {
  return stationLaunchSpawn(
    hullRole,
    {
      role: STATION_PATROL_ROLE,
      clean: true,
      ownerId: NO_ENTITY,
      tree: policeTreeFor(STATION_PATROL_ROLE),
    },
    records,
    systemIndex,
    draws,
    tick,
    groupId,
  );
}

/** What a launch rule writes over the new ship. */
interface StationLaunchWrites {
  /** The primary role. */
  readonly role: string;
  /** Whether the rule sets the bounty to 0; else the record's stands. */
  readonly clean: boolean;
  readonly ownerId: EntityId;
  readonly tree: TreeId;
}

/**
 * The spawn every launch rule of the main station shares: a ship of
 * `hullRole` with the rule's `writes` over it. It joins `groupId`, the
 * station's group 3 when its record exists (`setGroup:[self stationGroup]`).
 * The position and the pose are placeholders `launchFromStation` replaces; the
 * AI starts at `tick` and is paused by the launch. Undefined when no record
 * carries the role or its scan class is unknown. The crew and the scan-class
 * writes are cuts (the hulls the roles pick are police hulls); the heat
 * insulation the station hands on is its own 1, so it changes nothing
 * (FIDELITY E-426).
 */
function stationLaunchSpawn(
  hullRole: string,
  writes: StationLaunchWrites,
  records: readonly PopulationRecord[],
  systemIndex: number,
  draws: PopulationDraws,
  tick: number,
  groupId: EntityId,
): StationLaunchSpawn | undefined {
  const draft = createPlannedShip(hullRole, records, systemIndex, draws);
  if (draft === undefined || !isScanClass(draft.record.scanClass)) {
    return undefined;
  }
  const { record } = draft;
  const init: SpawnInit = {
    kind: "ship",
    specKey: record.key,
    scanClass: record.scanClass as SpawnInit["scanClass"],
    position: vec(0, 0, 0),
    orientation: identity(),
    radius: record.radius,
    speed: 0,
    ai: createPriorityAi(writes.tree, tick, 0),
    maxEnergy: record.maxEnergy,
    energyRechargeRate: record.energyRechargeRate,
    escortSlot: 0,
    ownerId: writes.ownerId,
    groupId,
    bounty: writes.clean ? 0 : draft.bounty,
    role: writes.role,
    // Cargo and its kind are named together in every init (the pod-kind guard).
    cargo: 0,
    cargoKind: CARGO_KINDS.indexOf("unset"),
    fuel: draft.fuel,
    homeSystem: draft.homeSystem,
    destinationSystem: draft.destinationSystem,
    hasInjectors: draft.injector,
    weaponTypes: { ...draft.weaponTypes },
  };
  return { init, accuracy: draft.accuracy };
}

/** Whom a traffic launch flies with: its mother and its group, or `NO_ENTITY`. */
export interface TrafficLaunchLinks {
  readonly ownerId: EntityId;
  readonly groupId: EntityId;
}

/**
 * The ship of one traffic launch (plan 26-09): ship `member` of `plan`, the
 * group its repopulator gate planned, as `spawnPlannedGroups` would build it,
 * with the pose and the speed left to `launchFromStation`. `cargo` is the
 * group's cargo stream from its start: the counts of the ships before it are
 * drawn first, so each ship of the group has the count it would have had
 * entering with them. Undefined when the plan has no such ship or its records
 * do not hold.
 */
export function buildTrafficLaunchShip(
  plan: GroupPlan,
  member: number,
  facts: Pick<RepopulationFacts, "records" | "autoAi">,
  cargo: RngState,
  tick: number,
  links: TrafficLaunchLinks,
): StationLaunchSpawn | undefined {
  const { ships } = plan;
  const records = recordsOfShips(ships, (recordKey) =>
    facts.records.find(({ key }) => key === recordKey),
  );
  const ship = ships[member];
  const record = records?.[member];
  if (records === undefined || ship === undefined || record === undefined) {
    return undefined;
  }
  for (let i = 0; i < member; i += 1) {
    const before = ships[i] as PlannedPopShip;
    cargoCountForKind(before.cargoKind, records[i] as PopulationRecord, cargo);
  }
  const init = plannedShipInit(ship, record, {
    ...links,
    position: vec(0, 0, 0),
    orientation: identity(),
    speed: 0,
    cargo: cargoCountForKind(ship.cargoKind, record, cargo),
    tree: priorityTreeOf(ships, records, member, facts.autoAi, plan.system),
    tick,
  });
  return { init, accuracy: ship.accuracy };
}
