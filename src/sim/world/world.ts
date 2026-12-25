// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The world: five static entities, the dynamic store and the world stream
 * (FOUND-11, D-04, D-06, D-07, D-08).
 *
 * The player (id 100) is not stored here: `FlightState` stays its only
 * authority and is passed in per call. Static entities are references into
 * `SystemLayout` and never enter the dynamic store or the world hash.
 *
 * Per-world id scope (CONTEXT D-06 as amended 2026-11-12): `createWorld`
 * always starts its store at `FIRST_DYNAMIC_ID`, so every new world restarts
 * dynamic ids at 101, and within one world an id is never reused. The module
 * declares no module-level mutable binding, so no counter can carry ids from
 * one world into the next.
 */

import type { AiComponent, AiEvent, ParamValue } from "../ai/types.js";
import { AI_EVENT_NAMES, AI_KEYS, isParamAtRest } from "../ai/types.js";
import type { SimEvent } from "../events.js";
import type { Quat, Vec3 } from "../math.js";
import { SHIP_MIN_CABIN_TEMP } from "../combat/constants.js";
import { isFacing } from "../combat/mounts.js";
import type { Facing } from "../combat/mounts.js";
import { createRngState, forkSeed } from "../rng.js";
import type { RngState } from "../rng.js";
import { copyCrew, isCrewRecord } from "./crew.js";
import { CARGO_KINDS } from "./entity.js";
import type {
  BuoyState,
  BuoyStates,
  Entity,
  SpawnInit,
  StaticEntity,
  StaticHealth,
} from "./entity.js";
import { createSteerComponent } from "../npc/state.js";
import {
  ENTITY_KINDS,
  FIRST_DYNAMIC_ID,
  MAIN_STATION_ID,
  MAX_ENTITIES,
  NO_ENTITY,
  PLANET_ID,
  SCAN_CLASSES,
  STATION_GROUP_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "./ids.js";
import type { EntityId } from "./ids.js";
import {
  BUOY_MAX_ENERGY,
  BUOY_SUBENTITY_MAX_ENERGY,
  COMMODITY_KEY_PATTERN,
  MAX_AI_PARAMS_KEYS,
  MAX_BOUNTY,
  MAX_COMMODITY_KEY_LENGTH,
  MAX_ENERGY_RECHARGE_RATE,
  MAX_ENTITY_CARGO,
  MAX_ENTITY_ENERGY,
  MAX_ENTITY_MAGNITUDE,
  MAX_ENTITY_MISSILES,
  MAX_ENTITY_VELOCITY,
  MAX_ESCAPE_PODS,
  MAX_ESCORT_SLOT,
  DEFAULT_HEAT_INSULATION,
  MAX_FUEL_ACCUMULATOR,
  MAX_HEAT_INSULATION,
  MIN_HEAT_INSULATION,
  MAX_POD_AMOUNT,
  MAX_ROLE_LENGTH,
  MAX_SHIP_FUEL,
  MAX_SHIP_TEMPERATURE,
  MAX_SNAPSHOT_PARAM_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
  MAX_SYSTEM_INDEX,
  MAX_UINT32,
  MAX_WEAPON_TYPE_LENGTH,
  NO_SYSTEM_INDEX,
  NPC_DEFAULT_ENERGY_RECHARGE_RATE,
  NPC_DEFAULT_MAX_ENERGY,
  NPC_START_FUEL_ACCUMULATOR,
  QUAT_UNIT_TOLERANCE,
  ROLE_PATTERN,
  WEAPON_TYPE_PATTERN,
  STATION_ALERT_GREEN,
  STATION_MAX_ENERGY,
  MAX_AI_EVENTS_PER_TICK,
  MAX_AI_INLINE_DEPTH,
  isMissileKey,
} from "./limits.js";
import { appendToGroupOrder, leaveGroupsAtCommit } from "./group-members.js";
import type { MissileEnd } from "./missile-ends.js";
import type { MissileLaunchRequest } from "./missile-launch.js";
import { createEntityStore } from "./store.js";
import type { EntityStore } from "./store.js";

/**
 * The five static entities in ascending id (D-06, D-07), frozen at runtime
 * along with each record. Scan classes follow Oolite: planet and sun
 * CLASS_NO_DRAW (OOPlanetEntity.m:94, OOSunEntity.m:131), the main station
 * CLASS_STATION and the buoys CLASS_BUOY (shipdata.plist `scan_class` of
 * coriolis-station and the buoy entries). Aegis and the compass keep reading
 * the layout; these records only name which layout body each id stands for.
 */
export const STATIC_ENTITIES: readonly StaticEntity[] = Object.freeze([
  Object.freeze<StaticEntity>({
    id: PLANET_ID,
    kind: "planet",
    scanClass: "CLASS_NO_DRAW",
    layoutKey: "planet",
  }),
  Object.freeze<StaticEntity>({
    id: SUN_ID,
    kind: "sun",
    scanClass: "CLASS_NO_DRAW",
    layoutKey: "sun",
  }),
  Object.freeze<StaticEntity>({
    id: MAIN_STATION_ID,
    kind: "station",
    scanClass: "CLASS_STATION",
    layoutKey: "station",
  }),
  Object.freeze<StaticEntity>({
    id: WITCHPOINT_BUOY_ID,
    kind: "buoy",
    scanClass: "CLASS_BUOY",
    layoutKey: "witchpoint",
  }),
  Object.freeze<StaticEntity>({
    id: STATION_NAV_BUOY_ID,
    kind: "buoy",
    scanClass: "CLASS_BUOY",
    layoutKey: "navBuoy",
  }),
]);

/**
 * The most AI events the world queue holds at any moment. A well-formed event
 * posted while the queue is full is dropped and counted in `aiDropped`.
 */
export const MAX_AI_QUEUE_LENGTH = 4096;

/**
 * One queued shot request (FOUND-20): the actor's id and the weapon facing it
 * asked to fire. A ship has one gate and one `shot_time` but a temperature per
 * facing (`ShipEntity.m:9930-9993`), so the request names the facing.
 */
export interface FireRequest {
  readonly id: EntityId;
  readonly facing: Facing;
}

/**
 * The most fire requests a world queue holds: one per live entity per facing
 * (`requestFire` keeps at most one request per id and facing).
 */
export const MAX_FIRE_REQUESTS = MAX_ENTITIES * 4;

/** The `shipJumpedOut` sim event (D-12), queued on `World.jumpOuts`. */
export type ShipJumpedOut = Extract<SimEvent, { kind: "shipJumpedOut" }>;

/** The `podEjected` sim event (Phase 24, D-03), queued on `World.podEjections`. */
export type PodEjected = Extract<SimEvent, { kind: "podEjected" }>;

/**
 * One NPC comms message the player received this tick (Phase 23 D-09, plan
 * 23-15): the sender, the compiled comms key and its params, never text.
 * `broadcastComms` (`./comms.ts`) queues it; the world step turns it into a
 * `commsMessage` sim event.
 */
export interface PlayerComms {
  readonly from: EntityId;
  readonly key: string;
  readonly params: Readonly<Record<string, string>>;
}

/**
 * The most player comms one tick queues, the bound of `MAX_AI_QUEUE_LENGTH`.
 * Unreachable: a broadcast queues at most one, and every broadcast comes from
 * a think or a handler, which the tick's event budget bounds; past it a
 * message is not shown (display only, nothing hashed moves; T-23-31).
 */
export const MAX_PLAYER_COMMS = MAX_AI_QUEUE_LENGTH;

/**
 * The inline sink of a running `drainAfterThink` module (Phase 23 D-21):
 * installed by the world step's `invoke` for the duration of one `think` or
 * `onEvent` call of that module, and removed after it, also when it throws.
 * `deliver` calls the module's own `onEvent` on the caller's context (the same
 * params, the same `ctx.random`), never through a nested `invoke`; `depth`
 * counts the inline deliveries of `actor` that are running.
 */
export interface AiInlineSink {
  readonly actor: EntityId;
  readonly deliver: (event: AiEvent) => void;
  depth: number;
}

export interface World {
  readonly worldSeed: number;
  readonly statics: readonly StaticEntity[];
  readonly store: EntityStore;
  /** The world-level stream (entity id 0, purpose "world"). */
  rng: RngState;
  /**
   * Queued AI events, first in first out. World-owned (no module-level queue),
   * so an event naming an entity id dies with its world (per-world id scope).
   * Empty at every tick boundary, so it is never hashed or saved.
   */
  aiQueue: AiEvent[];
  /**
   * The shots the actors asked for through `ShipControl.fire` this tick, in call
   * order, at most one request per actor and facing. Drained and cleared by
   * `resolveShots` after the world step, so it is empty at every tick boundary
   * and is never hashed or saved; `snapshotWorld` refuses a non-empty queue.
   */
  fireQueue: FireRequest[];
  /**
   * The missile launches asked for since the last drain, in call order
   * (Phase 35, `requestMissileLaunch`, `./missile-launch.ts`). `stepWorld`
   * serves and empties the queue (`releaseMissiles`). Transient like the fire
   * queue: never hashed or saved; `snapshotWorld` refuses a non-empty queue.
   */
  missileLaunches: MissileLaunchRequest[];
  /**
   * The ends that missiles asked for in the running step (Phase 35,
   * `requestMissileEnd`, `./missile-ends.ts`), at most one per missile.
   * `resolveShots` takes them. Transient like the fire queue: never hashed or
   * saved; `snapshotWorld` refuses a non-empty queue.
   */
  missileEnds: MissileEnd[];
  /**
   * The AI events the current tick may still dequeue or deliver inline
   * (Phase 23 D-16, D-21): `stepWorld` resets it to `MAX_AI_EVENTS_PER_TICK`
   * at the start of each tick, and every drain of the tick, `drainAiEventsNow`
   * included, and every inline self-delivery draws from it. Transient like the
   * fire queue: never hashed (`serialize.ts`) and never snapshotted
   * (`restoreWorld` starts a fresh budget), so the hash and the snapshot of a
   * world are the same whatever it holds.
   */
  aiTickBudget: number;
  /**
   * The inline sink of the module call that is running, or null (Phase 23
   * D-21). Transient: set and cleared inside one call, so it is null at every
   * tick boundary; never hashed or snapshotted.
   */
  aiInline: AiInlineSink | null;
  /**
   * The NPC comms the player received this tick, in posting order (Phase 23
   * D-09, plan 23-15). `stepWorld` and `drainAiEventsNow` turn them into
   * `commsMessage` sim events and empty the queue, so it is empty at every
   * tick boundary. Transient like the fire queue: never hashed and never
   * snapshotted (`restoreWorld` starts it empty).
   */
  playerComms: PlayerComms[];
  /**
   * The NPCs that left by witchspace since the last flush (Phase 23 D-12, plan
   * 23.1-18), in the order they left, as the `shipJumpedOut` sim events
   * `stepWorld` and `drainAiEventsNow` move into the step's events
   * (`flushJumpOuts`, `./departure.ts`). Queued here because a jump runs inside
   * an AI call, which has no event list. Transient like the player comms:
   * empty at every tick boundary, never hashed and never snapshotted.
   */
  jumpOuts: ShipJumpedOut[];
  /**
   * The pods dumped since the last flush (Phase 24, D-03, plan 24-08), in dump
   * order, as the `podEjected` sim events `stepWorld` and `drainAiEventsNow`
   * move into the step's events (`flushPodEjections`, `./eject.ts`). Queued
   * here because an NPC dumps inside an AI call, which has no event list.
   * Transient like the jump-outs: empty at every tick boundary, never hashed
   * and never snapshotted.
   */
  podEjections: PodEjected[];
  /**
   * The pods whose loss takes the player's ident lock without a report this
   * tick (Phase 24, plan 24-15): another ship took the pod in tow or scooped it
   * up (`../combat/scoop.ts`). `updateIdentTarget` reads them and
   * `resolveShots` empties the list after it. Transient like the pod ejections:
   * empty at every tick boundary, never hashed and never snapshotted.
   */
  playerDibs: EntityId[];
  /**
   * Well-formed AI events dropped by the pass cap, the per-drain delivery
   * budget, the per-tick budget or the queue-length cap. Hashed state;
   * saturates at `MAX_UINT32`.
   */
  aiDropped: number;
  /**
   * The energy of the damageable statics (FOUND-18, D-08). Mutable, so a
   * repair can replace it. Statics never enter the store, so `isNeverSpawned`
   * ignores this field and the station and buoys can never be removed by the
   * kill path (D-13). Hashed only when not pristine (D-09).
   */
  staticHealth: StaticHealth;
  /**
   * The displacement, drift and subentity state of both buoys (Phase 18, PD-01,
   * PD-02; the owner-approved amendment of the version-4 field set). Mutable,
   * so a repair can replace it. A new world starts pristine, so every arrival,
   * launch and Load restores both buoys and their subentities (D-04; saves
   * never carry world state). Hashed and snapshotted only when not pristine.
   */
  buoys: BuoyStates;
  /**
   * The main station's responder state (FOUND-20, owner decision D2): its
   * alert level, a launch counter, its defence targets, its target, a
   * remembered distress call, its next evaluation and the launch queue.
   * The responder (`./station-responder.ts`, plan 25-13) is its one writer
   * apart from the launch path: a hit, a station event and the evaluation at
   * `wakeAt` change it. The Coriolis itself stays a static, not an entity.
   * Hashed (`station:`) and snapshotted (`station`) only when not pristine.
   */
  station: StationRecord;
  /**
   * Oolite's `ShipGroup` as data (FOUND-20): one `{ id, leader }` record per
   * group, ascending by id, with the member order in `memberOrder` while it is
   * not ascending id (plan 23.1-23). The group id is the founding leader's
   * entity id, so no counter state exists; membership is still derived by
   * scanning `Entity.groupId`, and the order lives in `memberOrder`
   * (`./group-members.ts`). Written from Phase 22 on; a record is pruned when its group empties
   * (`pruneEmptyGroups`, D-11). Hashed (`groups:`) and snapshotted (`groups`)
   * only when not empty.
   */
  groups: GroupRecord[];
  /**
   * The repopulation clock and the stateless-fork counter (FOUND-20; the
   * populator of Phase 26). At rest until then. Hashed (`repop:`) and
   * snapshotted (`populator`) only when not pristine.
   */
  populator: PopulatorClock;
  /**
   * The running E.C.M. blasts in the order they were fired (FOUND-23, D-09,
   * plan 34-04), at most `MAX_ECM_BLASTS`. Nothing writes the list before
   * Phase 37, so it stays empty in play. Hashed (`ecm:`) and snapshotted
   * (`ecmBlasts`) only when not empty.
   */
  ecmBlasts: EcmBlast[];
}

/**
 * The kinds of a queued station launch: a police launch or a defence launch
 * (plan 25-12), a patrol launch and a traffic launch (plan 26-07).
 */
export const STATION_PENDING_KINDS = [
  "police",
  "defence",
  "patrol",
  "traffic",
] as const;
export type StationPendingKind = (typeof STATION_PENDING_KINDS)[number];

/** The kinds of a queued launch against a target (plan 25-12): police and defence. */
export const STATION_TARGETED_KINDS = ["police", "defence"] as const;
export type StationTargetedKind = (typeof STATION_TARGETED_KINDS)[number];

/** The roles a queued station launch takes (plan 25-12). */
export const STATION_PENDING_ROLES = ["police", "interceptor"] as const;
export type StationPendingRole = (typeof STATION_PENDING_ROLES)[number];

/**
 * A distress call the station remembers (plan 25-12, Oolite's
 * `oolite_priorityai` distress state): the aggressor, the ship that called and
 * the tick of the call. All three or none.
 */
export interface StationDistress {
  aggressor: EntityId;
  sender: EntityId;
  tick: number;
}

/** A queued police or defence launch (plan 25-12): the role it launches and its target. */
export interface StationTargetedLaunch {
  kind: StationTargetedKind;
  role: StationPendingRole;
  target: EntityId;
}

/**
 * A queued patrol launch (plan 26-07; queued from plan 26-11): the role it
 * launches and no target. Oolite's `launchPatrol` (`StationEntity.m:1664-1712`)
 * queues the ship with the station's group and the police AI and sets no
 * target; the ship finds its own through that AI.
 */
export interface StationPatrolLaunch {
  kind: "patrol";
  role: StationPendingRole;
}

/**
 * A queued traffic launch of the repopulator (plan 26-07; queued from plan
 * 26-09). No ship kit, cargo or AI state is kept: the ship is rebuilt from the
 * seed's streams of its roll and gate.
 *
 * - `roll`: the repopulation roll that fired the gate, a uint32.
 * - `gate`: the gate's index in `REPOPULATOR_GATES`, 0 to `REPOP_GATE_COUNT - 1`.
 * - `member`: the ship's index in its gate's rebuilt plan, 0 to `MAX_ESCORTS`:
 *   0 for an `_addShips` mother, then her escorts; each ship of an
 *   `_addGroup` pack in order.
 * - `group`: absent until the group's founder has launched; then the
 *   founder's entity id (written by plan 26-09), from `FIRST_DYNAMIC_ID` up
 *   and below the store's `nextId`; `NO_ENTITY` once the founder, the
 *   ship's mother, abandoned her ship (`releaseQueuedEscorts`,
 *   `./abandon.ts`; Phase 32, a value widened inside snapshot version 6, no
 *   new field): the ship then launches with no group and no owner.
 */
export interface StationTrafficLaunch {
  kind: "traffic";
  roll: number;
  gate: number;
  member: number;
  group?: EntityId;
}

/** One queued launch: a police or defence launch, a patrol launch or a traffic launch. */
export type StationPending =
  StationTargetedLaunch | StationPatrolLaunch | StationTrafficLaunch;

/**
 * The main station's responder state (FOUND-20, owner decision D2).
 *
 * `alert` is Oolite's raw station alert level (`alertLevel`,
 * `StationEntity.h`; `ShipEntity.h:169-172` numbers): 0 docked, 1 green, 2
 * yellow, 3 red; pristine 1. `launched` is Oolite's `defenders_launched`
 * (plan 25-14): the police and defence ships the station's launch rules have
 * queued, counted at queueing and lowered only when such a ship docks
 * (`StationEntity.m:1066-1083`) or when a queued launch is dropped without
 * launching, never by a death, 0 to `MAX_STATION_LAUNCHED`; the
 * rules cap it at 8 and 3. `marks` is the station's defence-target list
 * (Oolite's `defenseTargets`): the offenders it marked and every ship it
 * defends against, whatever its bounty, strictly ascending and unique, at most
 * `MAX_STATION_MARKS` (Oolite's own cap of 24, `MAX_TARGETS`, belongs to the
 * writer). The per-ship `markedForFines` flag is a different thing (a ship the
 * police fine on its own), kept on the entity.
 *
 * The four optional fields of plan 25-12 carry the station's state of mind for
 * 25-13's decisions; each is absent at rest, omitted from the hash and the
 * snapshot exactly when absent, so a calm world hashes as before. `ecmDueTick`
 * (plan 34-04) follows the same rule.
 */
export interface StationRecord {
  alert: number;
  launched: number;
  marks: EntityId[];
  /** Oolite's `primaryTarget` of the station: an entity id from the player's up. */
  target?: EntityId;
  /** The remembered distress call: aggressor, sender and tick, all three. */
  distress?: StationDistress;
  /** The tick of the station's next evaluation, a uint32. */
  wakeAt?: number;
  /**
   * The launch queue, in launch order: at most `MAX_STATION_PENDING` police,
   * defence and patrol entries and at most `MAX_STATION_TRAFFIC_PENDING`
   * traffic entries (plan 26-07), in any order; never empty (an empty queue
   * is absent).
   */
  pending?: StationPending[];
  /**
   * The launch block (plan 23-18, the D-08 amendment inside v5): the first
   * tick at which the station may launch again, an unsigned tick equal to
   * Oolite's dock `last_launch_time + STATION_DELAY_BETWEEN_LAUNCHES` (6 s),
   * so no write ever goes below 0. A launch sets it to now + 720 ticks
   * (`DockEntity.m:846`), a blocked slot to now + 240 (`:959`, Oolite's
   * `now - 6 s + 2 s`), and a docking capture by the D-01 stand-in to now +
   * 720 (`noteDockedShip:` into `noteDockingForShip:`, `StationEntity.m:1022-1038`,
   * `DockEntity.m:525-532`); each write is held to `MAX_UINT32`.
   *
   * Absent is its default (no block pending): it is omitted from the
   * `station:` hash line and the snapshot exactly when absent, and the record
   * is not pristine while it is present, so a block set before any launch
   * round-trips and every world without one hashes as before. Absent never
   * blocks, where Oolite's dock starts at `last_launch_time` 0 against a
   * session clock reset only at a new game (`DockEntity.m:910`,
   * `Universe.m:9286`), so only a session's first 6 s differ (the launch
   * FIDELITY row).
   */
  launchBlockedUntil?: number;
  /**
   * The tick at which the station fires its own E.C.M. (FOUND-23, D-09, plan
   * 34-04), a uint32; absent while no countermeasure is due. Phase 38 writes
   * it. Oolite's timer is the `fireECM` that the station and the ships share
   * (`oolite-priorityai.js:416-433`, called for the station at `:5801`): it
   * fires `(12 - accuracy) / 4` seconds after the alarm, and an alarm while a
   * timer runs starts no second one, so one tick holds the whole state.
   */
  ecmDueTick?: number;
}

/**
 * The main station's group id (plan 25-12, FIDELITY E-209), defined in
 * `./ids.ts` so the group modules this module imports can read it too.
 */
export { STATION_GROUP_ID };

/** One group: its id is the founding leader's entity id (a leader equal to its id is valid). */
export interface GroupRecord {
  id: EntityId;
  leader: EntityId;
  /**
   * Oolite's `OOShipGroup` member array (`OOShipGroup.m:247-296`), kept only
   * while it is not ascending id order (owner decision of 2026-12-05, plan
   * 23.1-23; `./group-members.ts`). When present it lists every entity of
   * `world.store.live` whose `groupId` is the record's id exactly once (a
   * member killed or retired this tick included until the commit); when
   * absent the order is ascending id, which every spawn and every join of a
   * higher id produces. It is never stored ascending (pristine-omit).
   */
  memberOrder?: EntityId[];
  /**
   * The group was made by `system.addGroup` (plan 25-12): in Oolite its
   * founder's escort group is another `OOShipGroup`, made on first use
   * (`ShipEntity.m:5991-5999`), so a ship that offers itself to the founder
   * becomes a member of both (`:11959-11963`). Only the populator writes it,
   * for the record of a leaderless group; absent (never `false`) for every
   * other record, and never on the main station's group. Hashed and
   * snapshotted only when present.
   */
  addedAsGroup?: true;
}

/** The populator's clock: the next repopulation tick and the rolls made so far, each a uint32. */
export interface PopulatorClock {
  nextTick: number;
  rolls: number;
}

/**
 * One running E.C.M. blast (FOUND-23, D-09, plan 34-04): Oolite's
 * `OOECMBlastEntity`, which lives 2 s and pulses four times, 0.5 s apart
 * (`OOECMBlastEntity.m:33-34`). Phase 37 writes the first one.
 *
 * The radius is not stored: it follows from the index of the pulse
 * (`ECM_BLAST_PULSES - pulsesLeft + 1`, in quarters) and the scanner range
 * (`:71-72`). The owner may have died since the blast was fired: Oolite's blast
 * holds a weak reference, pulses only for a live ship and removes itself
 * without one (`:66-69, 98-99`), so an entry with a dead owner is legal state.
 *
 * At `MAX_ECM_BLASTS` the launch point has to refuse the new blast and report
 * it; the cut of `sanitizeEcmBlasts` is for corrupt state only.
 */
export interface EcmBlast {
  /**
   * The ship that fired it: `MAIN_STATION_ID` (the station fires its own
   * E.C.M. from Phase 38 on) or an issued id from `PLAYER_ID` up. No other
   * fixed id owns a blast. One owner starts at most one blast per tick.
   */
  ownerId: EntityId;
  /** Where it was fired; a blast does not move. */
  position: Vec3;
  /** The tick it was fired, a uint32. */
  startTick: number;
  /** The pulses still to come, 1 to `ECM_BLAST_PULSES`; a spent blast is removed. */
  pulsesLeft: number;
}

/** True when no blast is running, so the hash prints no `ecm:` line. */
export function isPristineEcmBlasts(blasts: readonly EcmBlast[]): boolean {
  return blasts.length === 0;
}

/** The pristine station: green alert, nothing launched, no marks. */
export function createStationRecord(): StationRecord {
  return { alert: STATION_ALERT_GREEN, launched: 0, marks: [] };
}

/** True when the station is at its created state, so the hash prints no `station:` line. */
export function isPristineStation(station: StationRecord): boolean {
  return (
    station.alert === STATION_ALERT_GREEN &&
    station.launched === 0 &&
    station.marks.length === 0 &&
    station.launchBlockedUntil === undefined &&
    station.target === undefined &&
    station.distress === undefined &&
    station.wakeAt === undefined &&
    station.ecmDueTick === undefined &&
    (station.pending === undefined || station.pending.length === 0)
  );
}

/** The pristine populator clock: tick 0, no rolls. */
export function createPopulatorClock(): PopulatorClock {
  return { nextTick: 0, rolls: 0 };
}

/** True when the clock is at its created state, so the hash prints no `repop:` line. */
export function isPristinePopulator(populator: PopulatorClock): boolean {
  return populator.nextTick === 0 && populator.rolls === 0;
}

/** True when no group exists, so the hash prints no `groups:` line. */
export function isPristineGroups(groups: readonly GroupRecord[]): boolean {
  return groups.length === 0;
}

/** The pristine static health: every damageable static at its maximum. */
export function createStaticHealth(): StaticHealth {
  return {
    station: STATION_MAX_ENERGY,
    witchpoint: BUOY_MAX_ENERGY,
    navBuoy: BUOY_MAX_ENERGY,
  };
}

/** True when every static is at its maximum, so the hash prints nothing. */
export function isPristineStaticHealth(health: StaticHealth): boolean {
  return (
    health.station === STATION_MAX_ENERGY &&
    health.witchpoint === BUOY_MAX_ENERGY &&
    health.navBuoy === BUOY_MAX_ENERGY
  );
}

/** One pristine buoy: at its layout position, at rest, its subentity whole. */
function createBuoyState(): BuoyState {
  return {
    offset: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    subentityEnergy: BUOY_SUBENTITY_MAX_ENERGY,
    subentityTakingDamage: false,
  };
}

/** The pristine buoy states (PD-01, PD-02): both buoys as `createWorld` sets them. */
export function createBuoyStates(): BuoyStates {
  return { witchpoint: createBuoyState(), navBuoy: createBuoyState() };
}

function isPristineBuoyState(buoy: BuoyState): boolean {
  return (
    buoy.offset.x === 0 &&
    buoy.offset.y === 0 &&
    buoy.offset.z === 0 &&
    buoy.velocity.x === 0 &&
    buoy.velocity.y === 0 &&
    buoy.velocity.z === 0 &&
    buoy.subentityEnergy === BUOY_SUBENTITY_MAX_ENERGY &&
    buoy.subentityTakingDamage === false
  );
}

/**
 * True when both buoys are pristine (zero offset and velocity, a whole
 * subentity, no sticky routing), so the hash prints no `buoys:` line and the
 * snapshot carries no `buoys` key. `-0` reads as pristine, as it hashes as 0.
 */
export function isPristineBuoyStates(buoys: BuoyStates): boolean {
  return (
    isPristineBuoyState(buoys.witchpoint) && isPristineBuoyState(buoys.navBuoy)
  );
}

/**
 * A new, empty world. `worldSeed` must be a safe integer in `0..MAX_UINT32`
 * (fixed-step callers pass `worldSeedFor` outputs, uint32 by construction, so
 * the throw is unreachable in the frame loop): the hash prints it through
 * `canon(n, 0)`, which rounds, while `forkSeed` truncates, so a non-integer
 * seed would make the hash blind to a real stream difference.
 */
export function createWorld(worldSeed: number): World {
  if (
    !Number.isSafeInteger(worldSeed) ||
    worldSeed < 0 ||
    worldSeed > MAX_UINT32
  ) {
    throw new RangeError(
      `worldSeed must be an integer in [0, ${MAX_UINT32}], got ${worldSeed}`,
    );
  }
  return {
    worldSeed,
    statics: STATIC_ENTITIES,
    store: createEntityStore(),
    rng: createRngState(forkSeed(worldSeed, NO_ENTITY, "world")),
    aiQueue: [],
    fireQueue: [],
    missileLaunches: [],
    missileEnds: [],
    aiTickBudget: MAX_AI_EVENTS_PER_TICK,
    aiInline: null,
    playerComms: [],
    jumpOuts: [],
    podEjections: [],
    playerDibs: [],
    aiDropped: 0,
    staticHealth: createStaticHealth(),
    buoys: createBuoyStates(),
    station: createStationRecord(),
    groups: [],
    populator: createPopulatorClock(),
    ecmBlasts: [],
  };
}

/**
 * Queue a shot of `id`'s `facing` weapon for the NPC fire gate at the drain: the
 * one push of the fire queue, shared by `ShipControl.fire` and the steering's
 * `ctx.fire` (Phase 17, advisor decision 2). Bounded by `MAX_FIRE_REQUESTS`
 * (one request per live entity and facing) and de-duplicated by (id, facing), so
 * one actor makes at most one request per facing per tick (T-13-21). A
 * non-integer id, or a value that is not one of the four facings, is ignored
 * (T-21-24). It never throws and takes no draw; whether the shot happens is the
 * gate's decision at the drain. The steering's `ctx.fireAft` passes `"aft"`
 * (CBT-19, plan 23.1-04); no production path passes port or starboard.
 */
export function requestFire(
  world: World,
  id: EntityId,
  facing: Facing = "fore",
): void {
  if (!Number.isSafeInteger(id) || !isFacing(facing)) return;
  const queue = world.fireQueue;
  if (queue.length >= MAX_FIRE_REQUESTS) return;
  for (const request of queue) {
    if (request.id === id && request.facing === facing) return;
  }
  queue.push({ id, facing });
}

/** The static record for ids 1-5; undefined for any other id. */
export function staticEntity(
  world: World,
  id: EntityId,
): StaticEntity | undefined {
  const index = id - PLANET_ID;
  if (!Number.isInteger(index) || index < 0) return undefined;
  const record = world.statics[index];
  return record !== undefined && record.id === id ? record : undefined;
}

/**
 * True exactly when nothing was ever spawned in the world and its own stream
 * was never drawn: the store's next id is still `FIRST_DYNAMIC_ID`, the live
 * array is empty and `world.rng` is still at its initial seed state. Draws from
 * `world.rng` are co-committed with spawning, so any draw or any spawn flips
 * this to false. A world that spawned and then lost every entity is not
 * "never spawned": its counter and streams are part of its identity (D-08
 * covers worlds where no NPC has existed and `world.rng` has not been drawn).
 * A world that dropped an AI event (`aiDropped` above 0) is hashed too.
 */
export function isNeverSpawned(world: World): boolean {
  return (
    world.store.nextId === FIRST_DYNAMIC_ID &&
    world.store.live.length === 0 &&
    world.rng.s === forkSeed(world.worldSeed, NO_ENTITY, "world") &&
    world.aiDropped === 0
  );
}

/**
 * The count of live non-dead dynamic entities. `src/app/**` reads the entity
 * count from here (for `probe.sim.entities`) without touching `world.store`.
 */
export function liveEntityCount(world: World): number {
  return world.store.live.reduce((n, e) => n + (e.dead ? 0 : 1), 0);
}

function isUint32(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0 && n <= MAX_UINT32;
}

function isBounded(n: number): boolean {
  return Number.isFinite(n) && Math.abs(n) <= MAX_ENTITY_MAGNITUDE;
}

/** A finite energy or max energy in `0..MAX_ENTITY_ENERGY`. */
function isLegalEnergy(n: number): boolean {
  return Number.isFinite(n) && n >= 0 && n <= MAX_ENTITY_ENERGY;
}

/** A finite recharge rate in `0..MAX_ENERGY_RECHARGE_RATE`. */
function isLegalRechargeRate(n: number): boolean {
  return Number.isFinite(n) && n >= 0 && n <= MAX_ENERGY_RECHARGE_RATE;
}

function isBoundedVec(v: Vec3): boolean {
  return isBounded(v.x) && isBounded(v.y) && isBounded(v.z);
}

/** A finite velocity component with magnitude at most `MAX_ENTITY_VELOCITY`. */
function isLegalVelocityComponent(n: number): boolean {
  return Number.isFinite(n) && Math.abs(n) <= MAX_ENTITY_VELOCITY;
}

/** A drift velocity inside the sanitiser's domain (D-01). */
function isLegalVelocity(v: Vec3): boolean {
  return (
    isLegalVelocityComponent(v.x) &&
    isLegalVelocityComponent(v.y) &&
    isLegalVelocityComponent(v.z)
  );
}

function isUnitQuat(q: Quat): boolean {
  if (
    !Number.isFinite(q.w) ||
    !Number.isFinite(q.x) ||
    !Number.isFinite(q.y) ||
    !Number.isFinite(q.z)
  ) {
    return false;
  }
  const normSq = q.w * q.w + q.x * q.x + q.y * q.y + q.z * q.z;
  return Number.isFinite(normSq) && Math.abs(normSq - 1) <= QUAT_UNIT_TOLERANCE;
}

function isLegalString(s: string): boolean {
  return s.length <= MAX_SNAPSHOT_STRING_LENGTH;
}

/** A role: at most `MAX_ROLE_LENGTH` characters of `ROLE_PATTERN` (`[a-z0-9_-]`, no leading `_`; FOUND-20). */
function isLegalRole(s: string): boolean {
  return s.length <= MAX_ROLE_LENGTH && ROLE_PATTERN.test(s);
}

/** A weapon type key: `EQ_WEAPON_*`, at most `MAX_WEAPON_TYPE_LENGTH` (FOUND-20). */
function isLegalWeaponType(s: string): boolean {
  return s.length <= MAX_WEAPON_TYPE_LENGTH && WEAPON_TYPE_PATTERN.test(s);
}

/** A commodity key: at most `MAX_COMMODITY_KEY_LENGTH` of `[a-z0-9_]` (FOUND-20). */
function isLegalCommodityKey(s: string): boolean {
  return s.length <= MAX_COMMODITY_KEY_LENGTH && COMMODITY_KEY_PATTERN.test(s);
}

const FORBIDDEN_PARAM_KEYS: readonly string[] = [
  "__proto__",
  "constructor",
  "prototype",
];

function isLegalParam(value: ParamValue): boolean {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return isBounded(value);
  if (typeof value === "string") return isLegalString(value);
  if (!Array.isArray(value)) return false;
  const items = value as readonly unknown[];
  if (items.length > MAX_SNAPSHOT_PARAM_LENGTH) return false;
  return items.every(
    (item) =>
      (typeof item === "number" && isBounded(item)) ||
      (typeof item === "string" && isLegalString(item)),
  );
}

function isLegalAi(ai: AiComponent): boolean {
  if (!(AI_KEYS as readonly string[]).includes(ai.aiKey)) return false;
  if (!isUint32(ai.wakeTick) || !isUint32(ai.nextThinkTick)) return false;
  // Object.keys lists own enumerable keys only, so an inherited name never
  // reaches the loop; `__proto__` as an own key (JSON.parse makes one) is
  // refused by name.
  const keys = Object.keys(ai.params);
  if (keys.length > MAX_AI_PARAMS_KEYS) return false;
  return keys.every(
    (key) =>
      key.length > 0 &&
      isLegalString(key) &&
      !FORBIDDEN_PARAM_KEYS.includes(key) &&
      isLegalParam(ai.params[key] as ParamValue),
  );
}

/** A non-null, non-array object: the only shape a record field may have. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** An object whose listed components are all JS numbers (domain checks come later). */
function hasNumberFields(
  value: unknown,
  fields: readonly string[],
): value is Record<string, number> {
  return (
    isRecord(value) && fields.every((field) => typeof value[field] === "number")
  );
}

/** The number-typed v5 `SpawnInit` members (`bounty` first, FOUND-20). */
const V5_NUMBER_INIT_KEYS = [
  "bounty",
  "groupId",
  "cargoKind",
  "podAmount",
  "fuel",
  "homeSystem",
  "destinationSystem",
] as const;

/** The string-typed v5 `SpawnInit` members (FOUND-20). */
const V5_STRING_INIT_KEYS = ["role", "podCommodity"] as const;

/** The number-typed v6 `SpawnInit` members (FOUND-21, D-07). */
const V6_NUMBER_INIT_KEYS = [
  "temperature",
  "heatInsulation",
  "fuelAccumulator",
  "selfDestructTick",
  "escapePodsLaunched",
] as const;

/** The number-typed v7 `SpawnInit` members (FOUND-23, D-09). */
const V7_NUMBER_INIT_KEYS = ["nextMissileTick"] as const;

/** The number-typed members of a `CrewRecord` besides its seed (FOUND-21). */
const CREW_NUMBER_KEYS = [
  "originSystem",
  "legalStatus",
  "insuranceCredits",
] as const;

/**
 * True when a `SpawnInit.crew` has the wrong JS shape: neither absent nor null,
 * and not an object whose seed is an array of numbers with no hole and whose
 * three scalar members are numbers. A right-shaped crew out of its bounds,
 * with a seed of the wrong length or with an extra key is `outOfDomain`
 * instead.
 */
function isMalformedCrew(crew: unknown): boolean {
  if (crew === undefined || crew === null) return false;
  if (!isRecord(crew)) return true;
  const seed = crew["seed"];
  if (!Array.isArray(seed)) return true;
  // An indexed loop, not `every`, so a hole in a sparse seed is malformed.
  const bytes: readonly unknown[] = seed;
  for (let i = 0; i < bytes.length; i += 1) {
    if (!Object.hasOwn(bytes, i) || typeof bytes[i] !== "number") return true;
  }
  return CREW_NUMBER_KEYS.some((key) => typeof crew[key] !== "number");
}

/**
 * True when a `SpawnInit.missiles` has the wrong JS shape (FOUND-23): neither
 * absent nor an array, or an array with a hole among the entries a legal load
 * may have. An unknown key, and a load of more than `MAX_ENTITY_MISSILES`
 * entries, is `outOfDomain` instead.
 */
function isMalformedMissiles(missiles: unknown): boolean {
  if (missiles === undefined) return false;
  if (!Array.isArray(missiles)) return true;
  // An indexed loop, not `every`, so a hole in a sparse load is malformed. It
  // stops at the bound, so a forged length costs no more than a legal load.
  const keys: readonly unknown[] = missiles;
  const count = Math.min(keys.length, MAX_ENTITY_MISSILES);
  for (let i = 0; i < count; i += 1) {
    if (!Object.hasOwn(keys, i)) return true;
  }
  return false;
}

/** The four weapon facings of `WeaponTypes`. */
const WEAPON_FACINGS = ["fore", "aft", "port", "starboard"] as const;

/** An integer in `min..max`. */
const isIntegerIn = (value: number, min: number, max: number): boolean =>
  Number.isSafeInteger(value) && value >= min && value <= max;

/**
 * True when `init` or `tick` has the wrong shape or a wrong JS type, which the
 * type system cannot rule out for deserialised or script-like callers. Only
 * `typeof` and `Array.isArray` are used, and a property is read only from a
 * value already known to be a non-null object, so this never throws. It runs
 * before every domain check (FOUND-16).
 */
function isMalformedInit(init: unknown, tick: unknown): boolean {
  if (!isRecord(init)) return true;
  if (typeof tick !== "number") return true;
  if (typeof init["specKey"] !== "string") return true;
  if (typeof init["kind"] !== "string") return true;
  if (typeof init["scanClass"] !== "string") return true;
  if (typeof init["radius"] !== "number") return true;
  const speed = init["speed"];
  if (speed !== undefined && typeof speed !== "number") return true;
  const ownerId = init["ownerId"];
  if (ownerId !== undefined && typeof ownerId !== "number") return true;
  const maxEnergy = init["maxEnergy"];
  if (maxEnergy !== undefined && typeof maxEnergy !== "number") return true;
  const rate = init["energyRechargeRate"];
  if (rate !== undefined && typeof rate !== "number") return true;
  const escortSlot = init["escortSlot"];
  if (escortSlot !== undefined && typeof escortSlot !== "number") return true;
  const cargo = init["cargo"];
  if (cargo !== undefined && typeof cargo !== "number") return true;
  for (const key of V5_NUMBER_INIT_KEYS) {
    const value = init[key];
    if (value !== undefined && typeof value !== "number") return true;
  }
  for (const key of V5_STRING_INIT_KEYS) {
    const value = init[key];
    if (value !== undefined && typeof value !== "string") return true;
  }
  for (const key of V6_NUMBER_INIT_KEYS) {
    const value = init[key];
    if (value !== undefined && typeof value !== "number") return true;
  }
  if (isMalformedCrew(init["crew"])) return true;
  const hasInjectors = init["hasInjectors"];
  if (hasInjectors !== undefined && typeof hasInjectors !== "boolean") {
    return true;
  }
  const hulk = init["hulk"];
  if (hulk !== undefined && typeof hulk !== "boolean") return true;
  if (isMalformedMissiles(init["missiles"])) return true;
  for (const key of V7_NUMBER_INIT_KEYS) {
    const value = init[key];
    if (value !== undefined && typeof value !== "number") return true;
  }
  const hasEcm = init["hasEcm"];
  if (hasEcm !== undefined && typeof hasEcm !== "boolean") return true;
  const weaponTypes = init["weaponTypes"];
  if (weaponTypes !== undefined) {
    if (!isRecord(weaponTypes)) return true;
    for (const facing of WEAPON_FACINGS) {
      const type = weaponTypes[facing];
      if (type !== null && typeof type !== "string") return true;
    }
  }
  const markedForFines = init["markedForFines"];
  if (markedForFines !== undefined && typeof markedForFines !== "boolean") {
    return true;
  }
  const velocity = init["velocity"];
  if (velocity !== undefined && !hasNumberFields(velocity, ["x", "y", "z"])) {
    return true;
  }
  if (!hasNumberFields(init["position"], ["x", "y", "z"])) return true;
  if (!hasNumberFields(init["orientation"], ["w", "x", "y", "z"])) return true;
  const ai = init["ai"];
  if (ai === undefined || ai === null) return false;
  if (!isRecord(ai)) return true;
  if (typeof ai["aiKey"] !== "string") return true;
  if (typeof ai["wakeTick"] !== "number") return true;
  if (typeof ai["nextThinkTick"] !== "number") return true;
  return !isRecord(ai["params"]);
}

/**
 * The first domain rule `init` and `tick` violate, or undefined when both lie
 * inside the shared serialised domain. An AI component outside the domain is
 * `ai`; every other violated field is `outOfDomain`.
 */
function domainRefusal(
  init: SpawnInit,
  tick: number,
): SpawnRefusal | undefined {
  if (!isUint32(tick)) return "outOfDomain";
  if (init.specKey.length === 0 || !isLegalString(init.specKey)) {
    return "outOfDomain";
  }
  if (!(ENTITY_KINDS as readonly string[]).includes(init.kind)) {
    return "outOfDomain";
  }
  if (!(SCAN_CLASSES as readonly string[]).includes(init.scanClass)) {
    return "outOfDomain";
  }
  if (!Number.isFinite(init.radius) || !(init.radius > 0)) return "outOfDomain";
  if (init.radius > MAX_ENTITY_MAGNITUDE) return "outOfDomain";
  if (init.ownerId !== undefined && !isUint32(init.ownerId)) {
    return "outOfDomain";
  }
  if (init.speed !== undefined) {
    if (!isBounded(init.speed) || init.speed < 0) return "outOfDomain";
  }
  if (init.maxEnergy !== undefined && !isLegalEnergy(init.maxEnergy)) {
    return "outOfDomain";
  }
  if (
    init.energyRechargeRate !== undefined &&
    !isLegalRechargeRate(init.energyRechargeRate)
  ) {
    return "outOfDomain";
  }
  if (
    init.escortSlot !== undefined &&
    !(
      Number.isSafeInteger(init.escortSlot) &&
      init.escortSlot >= 0 &&
      init.escortSlot <= MAX_ESCORT_SLOT
    )
  ) {
    return "outOfDomain";
  }
  if (
    init.cargo !== undefined &&
    !(
      Number.isSafeInteger(init.cargo) &&
      init.cargo >= 0 &&
      init.cargo <= MAX_ENTITY_CARGO
    )
  ) {
    return "outOfDomain";
  }
  if (init.bounty !== undefined && !isIntegerIn(init.bounty, 0, MAX_BOUNTY)) {
    return "outOfDomain";
  }
  if (init.role !== undefined && !isLegalRole(init.role)) return "outOfDomain";
  if (
    init.groupId !== undefined &&
    init.groupId !== 0 &&
    init.groupId !== STATION_GROUP_ID &&
    !isIntegerIn(init.groupId, FIRST_DYNAMIC_ID, MAX_UINT32)
  ) {
    return "outOfDomain";
  }
  if (
    init.cargoKind !== undefined &&
    !isIntegerIn(init.cargoKind, 0, CARGO_KINDS.length - 1)
  ) {
    return "outOfDomain";
  }
  if (
    init.podCommodity !== undefined &&
    !isLegalCommodityKey(init.podCommodity)
  ) {
    return "outOfDomain";
  }
  if (
    init.podAmount !== undefined &&
    !isIntegerIn(init.podAmount, 0, MAX_POD_AMOUNT)
  ) {
    return "outOfDomain";
  }
  if (init.fuel !== undefined && !isIntegerIn(init.fuel, 0, MAX_SHIP_FUEL)) {
    return "outOfDomain";
  }
  if (
    init.homeSystem !== undefined &&
    !isIntegerIn(init.homeSystem, -1, MAX_SYSTEM_INDEX)
  ) {
    return "outOfDomain";
  }
  if (
    init.destinationSystem !== undefined &&
    !isIntegerIn(init.destinationSystem, -1, MAX_SYSTEM_INDEX)
  ) {
    return "outOfDomain";
  }
  if (
    init.fuelAccumulator !== undefined &&
    !(
      Number.isFinite(init.fuelAccumulator) &&
      init.fuelAccumulator >= 0 &&
      init.fuelAccumulator <= MAX_FUEL_ACCUMULATOR
    )
  ) {
    return "outOfDomain";
  }
  if (init.weaponTypes !== undefined) {
    for (const facing of WEAPON_FACINGS) {
      const type = init.weaponTypes[facing];
      if (type !== null && !isLegalWeaponType(type)) return "outOfDomain";
    }
  }
  if (
    init.temperature !== undefined &&
    !(
      Number.isFinite(init.temperature) &&
      init.temperature >= 0 &&
      init.temperature <= MAX_SHIP_TEMPERATURE
    )
  ) {
    return "outOfDomain";
  }
  if (
    init.heatInsulation !== undefined &&
    !(
      Number.isFinite(init.heatInsulation) &&
      init.heatInsulation >= MIN_HEAT_INSULATION &&
      init.heatInsulation <= MAX_HEAT_INSULATION
    )
  ) {
    return "outOfDomain";
  }
  if (
    init.crew !== undefined &&
    init.crew !== null &&
    !isCrewRecord(init.crew)
  ) {
    return "outOfDomain";
  }
  if (
    init.escapePodsLaunched !== undefined &&
    !isIntegerIn(init.escapePodsLaunched, 0, MAX_ESCAPE_PODS)
  ) {
    return "outOfDomain";
  }
  // A self-destruct tick only on a hulk: Oolite starts the timer after the main
  // pod launched, which set the hulk (`ShipEntity.m:10838`).
  if (
    init.selfDestructTick !== undefined &&
    (!isUint32(init.selfDestructTick) || init.hulk !== true)
  ) {
    return "outOfDomain";
  }
  // The missile load (FOUND-23, D-10): the length first, then every key.
  if (
    init.missiles !== undefined &&
    (init.missiles.length > MAX_ENTITY_MISSILES ||
      !init.missiles.every((key) => isMissileKey(key)))
  ) {
    return "outOfDomain";
  }
  // The tick of the next missile launch (D-09): an absolute world tick.
  if (init.nextMissileTick !== undefined && !isUint32(init.nextMissileTick)) {
    return "outOfDomain";
  }
  if (init.velocity !== undefined && !isLegalVelocity(init.velocity)) {
    return "outOfDomain";
  }
  if (!isBoundedVec(init.position) || !isUnitQuat(init.orientation)) {
    return "outOfDomain";
  }
  if (init.ai === undefined || init.ai === null || isLegalAi(init.ai)) {
    return undefined;
  }
  return "ai";
}

/** A fresh copy of `ai`, without a param at rest (`isParamAtRest`). */
function copyAi(ai: AiComponent): AiComponent {
  const params = Object.create(null) as Record<string, ParamValue>;
  for (const key of Object.keys(ai.params)) {
    const value = ai.params[key] as ParamValue;
    if (isParamAtRest(key, value)) continue;
    params[key] = Array.isArray(value)
      ? (value as readonly (number | string)[]).slice()
      : value;
  }
  return {
    aiKey: ai.aiKey,
    params,
    wakeTick: ai.wakeTick,
    nextThinkTick: ai.nextThinkTick,
  };
}

/**
 * The closed list of reasons `spawnEntity` refuses. Each reason is a
 * payload-free code: no refusal carries text built from the input.
 * `malformed` is for input the type system cannot rule out (a nullish or
 * wrong-typed field, FOUND-16); `outOfDomain` is a field outside the shared serialised
 * domain; `ai` an AI component outside it; `idExhausted` a spent id counter;
 * `storeFull` a store already holding `MAX_ENTITIES` live entities.
 */
export const SPAWN_REFUSALS = [
  "malformed",
  "outOfDomain",
  "ai",
  "idExhausted",
  "storeFull",
] as const;

export type SpawnRefusal = (typeof SPAWN_REFUSALS)[number];

export type SpawnResult =
  | { readonly ok: true; readonly entity: Entity }
  | { readonly ok: false; readonly reason: SpawnRefusal };

/**
 * Spawn an entity. Returns `{ ok: true, entity }`, or `{ ok: false, reason }`
 * with `reason` from `SPAWN_REFUSALS`; it never throws, whatever `init` and
 * `tick` hold. It refuses when `init` or `tick` has a nullish or wrong-typed
 * field (`malformed`), when they lie outside the shared serialised domain
 * (`./limits.ts`, the closed vocabularies of `./ids.ts` and `../ai/types.ts`),
 * when the id counter is spent or when the store is full. Every refusal
 * happens before `store.allocate`, so `nextId`, the live array and the world
 * stream are untouched by a refusal and the next valid spawn receives the id
 * the counter showed before it. The refusal order is `malformed`, then the
 * domain (`outOfDomain`, `ai`), then `idExhausted`, then `storeFull`. Membership checks use
 * `Array.prototype.includes` over the vocabulary arrays, never the `in`
 * operator, so a prototype name such as "constructor" is refused. The
 * orientation must already be a unit quaternion: spawn neither normalises nor
 * accepts a near-zero norm.
 *
 * The entity's streams are forked from `(worldSeed, id, purpose)` here and
 * stored as plain uint32 states, so spawning or killing another entity never
 * changes its draws (D-04).
 */
export function spawnEntity(
  world: World,
  init: SpawnInit,
  tick: number,
): SpawnResult {
  if (isMalformedInit(init, tick)) return { ok: false, reason: "malformed" };
  const refusal = domainRefusal(init, tick);
  if (refusal !== undefined) return { ok: false, reason: refusal };
  const nextId = world.store.nextId;
  if (!Number.isSafeInteger(nextId) || nextId > MAX_UINT32) {
    return { ok: false, reason: "idExhausted" };
  }
  if (liveEntityCount(world) >= MAX_ENTITIES) {
    return { ok: false, reason: "storeFull" };
  }
  const entity = world.store.allocate((id) => {
    const speed = init.speed ?? 0;
    const maxEnergy = init.maxEnergy ?? NPC_DEFAULT_MAX_ENERGY;
    return {
      id,
      kind: init.kind,
      dead: false,
      position: { x: init.position.x, y: init.position.y, z: init.position.z },
      orientation: {
        w: init.orientation.w,
        x: init.orientation.x,
        y: init.orientation.y,
        z: init.orientation.z,
      },
      radius: init.radius,
      speed,
      scanClass: init.scanClass,
      specKey: init.specKey,
      ownerId: init.ownerId ?? NO_ENTITY,
      spawnTick: tick,
      rng: {
        ai: forkSeed(world.worldSeed, id, "ai"),
        combat: forkSeed(world.worldSeed, id, "combat"),
      },
      nav: {
        behaviour: "IDLE",
        targetId: NO_ENTITY,
        destination: {
          x: init.position.x,
          y: init.position.y,
          z: init.position.z,
        },
        desiredRange: 0,
        desiredSpeed: speed,
      },
      ai: init.ai === undefined || init.ai === null ? null : copyAi(init.ai),
      repairs: 0,
      energy: maxEnergy,
      maxEnergy,
      energyRechargeRate:
        init.energyRechargeRate ?? NPC_DEFAULT_ENERGY_RECHARGE_RATE,
      steer: createSteerComponent(init.escortSlot ?? 0),
      velocity:
        init.velocity === undefined
          ? { x: 0, y: 0, z: 0 }
          : { x: init.velocity.x, y: init.velocity.y, z: init.velocity.z },
      weapon: {
        temperature: 0,
        lastShotTick: 0,
        missedShots: 0,
        aftTemperature: 0,
        portTemperature: 0,
        starboardTemperature: 0,
        loadedFacing: "fore",
      },
      cargo: init.cargo ?? 0,
      bounty: init.bounty ?? 0,
      role: init.role ?? "",
      groupId: init.groupId ?? NO_ENTITY,
      cargoKind: init.cargoKind ?? 0,
      podCommodity: init.podCommodity ?? "",
      podAmount: init.podAmount ?? 0,
      fuel: init.fuel ?? 0,
      homeSystem: init.homeSystem ?? NO_SYSTEM_INDEX,
      destinationSystem: init.destinationSystem ?? NO_SYSTEM_INDEX,
      hasInjectors: init.hasInjectors ?? false,
      // Oolite's 1.0 for every ship, injectors or not (`ShipEntity.m:557`).
      fuelAccumulator: init.fuelAccumulator ?? NPC_START_FUEL_ACCUMULATOR,
      weaponTypes:
        init.weaponTypes === undefined
          ? { fore: null, aft: null, port: null, starboard: null }
          : {
              fore: init.weaponTypes.fore,
              aft: init.weaponTypes.aft,
              port: init.weaponTypes.port,
              starboard: init.weaponTypes.starboard,
            },
      markedForFines: init.markedForFines ?? false,
      // Oolite's `distanceTravelled` starts at zero (`Entity.h:128`).
      odometer: 0,
      // The hold as it spawned: nothing scooped, nothing dumped.
      holdScooped: [],
      holdDumped: 0,
      dumpDue: [],
      temperature: init.temperature ?? SHIP_MIN_CABIN_TEMP,
      heatInsulation: init.heatInsulation ?? DEFAULT_HEAT_INSULATION,
      crew:
        init.crew === undefined || init.crew === null
          ? null
          : copyCrew(init.crew),
      hulk: init.hulk ?? false,
      ...(init.selfDestructTick === undefined
        ? {}
        : { selfDestructTick: init.selfDestructTick }),
      escapePodsLaunched: init.escapePodsLaunched ?? 0,
      // A copy, so the caller's array and the entity's never alias.
      missiles: init.missiles === undefined ? [] : [...init.missiles],
      nextMissileTick: init.nextMissileTick ?? 0,
      hasEcm: init.hasEcm ?? false,
    };
  });
  if (entity === undefined) return { ok: false, reason: "storeFull" };
  // A spawn joins its group last (`addShip:`, `OOShipGroup.m:247-266`).
  appendToGroupOrder(world, entity.groupId, entity.id);
  return { ok: true, entity };
}

/** Add `count` dropped events to `aiDropped`, saturating at `MAX_UINT32`. */
export function countAiDropped(world: World, count: number): void {
  world.aiDropped = Math.min(MAX_UINT32, world.aiDropped + count);
}

/** Whether `event` is well formed: every field inside the shared domain. */
function isWellFormedAiEvent(event: AiEvent): boolean {
  if (!Number.isSafeInteger(event.to) || event.to < 1) return false;
  if (event.to > MAX_UINT32) return false;
  if (!(AI_EVENT_NAMES as readonly string[]).includes(event.name)) {
    return false;
  }
  if (event.a !== undefined && !isUint32(event.a)) return false;
  if (event.b !== undefined && !isUint32(event.b)) return false;
  if (
    event.commodity !== undefined &&
    (event.commodity === "" || !isLegalCommodityKey(event.commodity))
  ) {
    return false;
  }
  return event.n === undefined || isBounded(event.n);
}

/**
 * True while a module that declares `drainAfterThink` is running a `think` or
 * an `onEvent` for the live ship `id`, inline deliveries included (Phase 23
 * D-21; liveness since review finding F4):
 * exactly when an event `postAiEvent` addresses to `id` would be delivered
 * inline rather than queued, depth and budget allowing. Read-only. Its
 * consumer is plan 23-35's script-side target clear (round-2 R2-H3), which
 * runs only for such an actor.
 */
export function inlineActorIs(world: World, id: EntityId): boolean {
  return (
    world.aiInline !== null &&
    world.aiInline.actor === id &&
    world.store.get(id) !== undefined
  );
}

/**
 * Post an AI event. A malformed event (an id or `name` outside the shared
 * domain, a non-finite or over-large `n`, an empty or illegal `commodity`) is
 * ignored and not counted.
 *
 * Inline self-delivery (Phase 23 D-21): a well-formed event addressed to the
 * ship whose `drainAfterThink` module is running (`world.aiInline`), while
 * that ship is still live (one that left the world inside its own call, an
 * exit through `retireShip`, is not delivered to; review finding F4), is handed
 * to that module's own `onEvent` at once, on the caller's context, exactly
 * once and never also queued, while fewer than `MAX_AI_INLINE_DEPTH` inline
 * deliveries of it are running and the tick's budget (`aiTickBudget`) has a
 * unit left, which it spends. Otherwise, and for every other event, it is
 * queued for the next drain: a well-formed event posted while the queue holds
 * `MAX_AI_QUEUE_LENGTH` events is dropped and counted in `aiDropped`, else a
 * copy holding only `to`, `name` and the present `a`, `b`, `n` and `commodity`
 * is appended, so no extra field travels with it. The inline handler gets the same copy.
 */
export function postAiEvent(world: World, event: AiEvent): void {
  if (!isWellFormedAiEvent(event)) return;
  const copy: AiEvent = {
    to: event.to,
    name: event.name,
    ...(event.a === undefined ? {} : { a: event.a }),
    ...(event.b === undefined ? {} : { b: event.b }),
    ...(event.n === undefined ? {} : { n: event.n }),
    ...(event.commodity === undefined ? {} : { commodity: event.commodity }),
  };
  const sink = world.aiInline;
  if (
    sink !== null &&
    sink.actor === copy.to &&
    world.store.get(copy.to) !== undefined &&
    sink.depth < MAX_AI_INLINE_DEPTH &&
    world.aiTickBudget > 0
  ) {
    world.aiTickBudget -= 1;
    sink.depth += 1;
    try {
      sink.deliver(copy);
    } finally {
      sink.depth -= 1;
    }
    return;
  }
  if (world.aiQueue.length >= MAX_AI_QUEUE_LENGTH) {
    countAiDropped(world, 1);
    return;
  }
  world.aiQueue.push(copy);
}

/**
 * A test-only primitive: a bare `store.kill` with no `shipDestroyed`, no killer
 * normalisation and (from plan 15-05) no AI notification. It marks an entity
 * dead; it leaves `live` at the next `commitWorld`. Only files under `tests/`
 * call it, for scenarios that need a dead entity without the kill path.
 *
 * Production code removes a ship only through `killShip`
 * (`./kill.ts`). The one other removal in non-test code is the sanitiser's
 * corruption repair: `sanitizeEntity` marks an entity of unknown kind dead
 * (`./sanitize.ts`), which is never a ship, posts no `shipDestroyed` and no
 * notification, and stays as it is.
 */
export function killEntity(world: World, id: EntityId): boolean {
  return world.store.kill(id);
}

/**
 * Remove the records of groups that have no live member (D-11). A record is
 * kept while at least one live, non-dead entity carries its id as `groupId`.
 * Returns the number of records removed.
 *
 * One pass builds the set of live group ids. `world.groups` is replaced by a
 * filtered array only when something is removed, so an empty or unchanged list
 * keeps its identity, no `groups:` hash line appears or moves, and the order
 * stays strictly ascending. A group whose leader died while a follower lives
 * keeps its record with the leader id as written (leader succession belongs to
 * Phase 23's escort work).
 */
export function pruneEmptyGroups(world: World): number {
  if (world.groups.length === 0) return 0;
  const carried = new Set<EntityId>();
  for (const entity of world.store.live) {
    if (!entity.dead && entity.groupId !== 0) carried.add(entity.groupId);
  }
  const kept = world.groups.filter((record) => carried.has(record.id));
  const removed = world.groups.length - kept.length;
  if (removed > 0) world.groups = kept;
  return removed;
}

/**
 * Remove dead entities; returns their ids ascending. First the dead leave
 * their groups in Oolite's order (`leaveGroupsAtCommit`): Oolite releases a
 * removed ship after the update (`Universe.m:5128-5135`; the set is
 * autoreleased at :6668 and released when the pool drains), and its `dealloc`
 * calls `removeShip:`, which moves the group's last member into the gap
 * (`ShipEntity.m:1044-1047`, `OOShipGroup.m:268-296`). Then prunes the group
 * records whose group has no live member (D-11), which `World.groups` needs to
 * keep `MAX_WORLD_GROUPS` unreachable.
 */
export function commitWorld(world: World): EntityId[] {
  leaveGroupsAtCommit(world);
  const removed = world.store.commit();
  pruneEmptyGroups(world);
  return removed;
}
