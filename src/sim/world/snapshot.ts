// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The world snapshot codec (FOUND-12, D-04, D-06, D-07).
 *
 * A snapshot is the plain, JSON-safe state of ONE world: the seed, the id
 * counter, the world stream, the AI drop counter and every live entity with
 * both of its streams and its AI component. It names exactly the fields the
 * world hash covers (`./serialize.ts`), so a world restored from a snapshot
 * hashes like the world it came from. It never carries the five static
 * entities (they are the constant `STATIC_ENTITIES` table referencing
 * `SystemLayout`, D-07) or the AI queue (empty at every tick boundary).
 *
 * The format is the de facto contract Phase 11 (SAVE-07, SAVE-08) reuses: a
 * field change, or a change to a limit in `./limits.ts`, bumps
 * `WORLD_SNAPSHOT_VERSION`. Phase 11 imports the limits from `./limits.ts`
 * directly; this module declares and re-exports none.
 *
 * `snapshotWorld` runs outside the fixed step (in tests now, on the save path
 * later) and refuses by throwing a typed `SnapshotError`: an uncommitted dead
 * entity, an undrained AI event, or a non-finite number anywhere, because
 * `JSON.stringify` would turn a NaN into a legal `null` and silently change
 * the state. `parseWorldSnapshot` is the one boundary parser; `restoreWorld`
 * runs it first, so it is not an unchecked second entry point. The parser
 * builds a fresh output tree while it validates, reads each input property
 * exactly once into a local that is both checked and copied, and never
 * compares prototypes, so it accepts its own null-prototype `ai.params`.
 *
 * Per-world scope (CONTEXT D-06 as amended 2026-11-12): `nextId` is that
 * world's own counter. `restoreWorld` rebuilds one world as a new object with
 * the stored counter, never `max + 1` and never 101, and shares no store with
 * any other world.
 */

import type { AiComponent, AiKey, ParamValue } from "../ai/types.js";
import { AI_KEYS, isParamAtRest } from "../ai/types.js";
import { isFacing } from "../combat/mounts.js";
import type { Facing } from "../combat/mounts.js";
import { createRngState } from "../rng.js";
import { ACCURACY_UNRESOLVED } from "../npc/state.js";
import { copyCrew, SEED_BYTES } from "./crew.js";
import type { CrewRecord } from "./crew.js";
import { CARGO_KINDS } from "./entity.js";
import type { BuoyState, BuoyStates, Entity, EntityStreams } from "./entity.js";
import {
  BEHAVIOUR_IDS,
  ENTITY_KINDS,
  FIRST_DYNAMIC_ID,
  MAIN_STATION_ID,
  MAX_ENTITIES,
  NO_ENTITY,
  PLAYER_ID,
  SCAN_CLASSES,
} from "./ids.js";
import type { BehaviourId, EntityId, EntityKind, ScanClass } from "./ids.js";
import {
  BUOY_MAX_ENERGY,
  BUOY_SUBENTITY_MAX_ENERGY,
  CREW_INSURANCE_VALUES,
  ECM_BLAST_PULSES,
  MAX_ACCURACY,
  MAX_AI_PARAMS_KEYS,
  COMMODITY_KEY_PATTERN,
  MAX_BOUNTY,
  MAX_BUOY_OFFSET,
  MAX_COMMODITY_KEY_LENGTH,
  MAX_CREW_LEGAL_STATUS,
  MAX_CREW_SEED_BYTE,
  MAX_ECM_BLASTS,
  MAX_ENERGY_RECHARGE_RATE,
  MAX_ENTITY_CARGO,
  MAX_ENTITY_ENERGY,
  MAX_ENTITY_MAGNITUDE,
  MAX_ENTITY_MISSILES,
  MAX_ENTITY_VELOCITY,
  MAX_ESCAPE_PODS,
  MAX_ESCORT_SLOT,
  MAX_FRUSTRATION,
  MAX_FUEL_ACCUMULATOR,
  MAX_NPC_DUMP_QUEUE,
  MAX_POD_AMOUNT,
  MAX_ROLE_LENGTH,
  MAX_SHIP_FUEL,
  MAX_SHIP_TEMPERATURE,
  MAX_HEAT_INSULATION,
  MIN_HEAT_INSULATION,
  MAX_SNAPSHOT_PARAM_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
  MAX_STATION_LAUNCHED,
  MAX_STATION_MARKS,
  MAX_STATION_PENDING,
  MAX_STATION_TRAFFIC_PENDING,
  MAX_STEER_RATE,
  MAX_SYSTEM_INDEX,
  MAX_UINT32,
  MAX_WEAPON_TEMPERATURE,
  MAX_WEAPON_TYPE_LENGTH,
  MAX_WORLD_GROUPS,
  MIN_ACCURACY,
  NO_SYSTEM_INDEX,
  QUAT_UNIT_TOLERANCE,
  ROLE_PATTERN,
  STATION_ALERT_RED,
  STATION_MAX_ENERGY,
  TRACKING_SAMPLES,
  WEAPON_TYPE_PATTERN,
  MAX_AI_EVENTS_PER_TICK,
  isMissileKey,
} from "./limits.js";
import type { MissileKey } from "./limits.js";
import { MAX_ESCORTS } from "./population/escorts.js";
import { REPOP_GATE_COUNT } from "./population/repop-streams.js";
import {
  sanitizeEcmBlasts,
  sanitizeGroups,
  sanitizePopulator,
  sanitizeStation,
} from "./sanitize.js";
import { STATIC_TARGETS } from "./statics.js";
import { createEntityStore } from "./store.js";
import {
  STATIC_ENTITIES,
  STATION_GROUP_ID,
  STATION_PENDING_KINDS,
  STATION_PENDING_ROLES,
  createBuoyStates,
  createPopulatorClock,
  createStationRecord,
  isPristineBuoyStates,
  isPristineEcmBlasts,
  isPristineGroups,
  isPristinePopulator,
  isPristineStation,
} from "./world.js";
import type {
  EcmBlast,
  GroupRecord,
  PopulatorClock,
  StationPending,
  StationPendingKind,
  StationPendingRole,
  StationRecord,
  StationTargetedKind,
  World,
} from "./world.js";

/** The `format` tag of every world snapshot. */
export const WORLD_SNAPSHOT_FORMAT = "wegolite-world";

/**
 * The snapshot layout version; bump on any field or limit change. Version 2
 * (Phase 13, CBT-07) adds the energy bank (`energy`, `maxEnergy`,
 * `energyRechargeRate`) to every entity; a version-1 snapshot is refused.
 * Version 3 (Phase 14, AI-01) adds the steering record `steer` to every entity;
 * a version-2 snapshot is refused. Version 4 (Phase 15, FOUND-18) adds
 * `velocity`, `weapon` and `cargo` to every entity and `staticHealth` to the
 * world; a version-3 snapshot is refused. Phase 18 amends the version-4 field
 * set without a bump, by the owner's decisions PD-01 and PD-02 (FOUND-18: an
 * owner-approved amendment, not a quiet second bump): the optional world key
 * `buoys` (each buoy's offset, drift velocity, subentity energy and sticky
 * subentity routing flag), written only when not pristine, so every existing
 * snapshot stays valid and restores pristine buoys.
 * Version 5 (Phase 21, FOUND-20, pitfall C2) adds the per-entity v2.4 field set
 * (`bounty`, and the fields of the later tasks of plan 21-03) in one bump; a
 * version-4 snapshot is refused. The v2.4 world-level records of plan 21-06
 * (the optional world keys `station`, `groups` and `populator`) and the
 * priority-AI vocabulary of plan 21-07 land inside version 5 as optional
 * keys omitted when pristine, never as a second bump. A field still missing
 * after Phase 21 is an owner amendment (Key Decisions, "World snapshot version
 * 5").
 * Version 6 (Phase 27, FOUND-21, D-06) adds the v2.5 field set behind one bump;
 * a version-5 snapshot is refused. Every new hashed field is pristine-omitted
 * from the entity hash line, so a world that sets none of them hashes as
 * before. The entity fields: `temperature`, `heatInsulation` (REVIEWS round 1
 * item 1, Phase 27 D-14) and `crew` with the optional crew of a scooped pod
 * (plan 27-02), and the fields that plan 27-03 adds inside version 6 (the hulk
 * state, the self-destruct tick, the launched escape pods, and the per-ship fuel
 * accumulator `fuelAccumulator` with the `hasInjectors` flag, which replace the
 * version-5 `injector` object, D-07). The player-side v2.5 fields (plan
 * 27-04) are hashed by `hashWorld` and repaired by their sanitisers, but are
 * not snapshotted: the world snapshot holds the world and its entities only,
 * and no in-flight player state is persisted. A field still missing after Phase 27 is an owner
 * amendment (Key Decisions, "World snapshot version 6").
 * Version 7 (Phase 34, FOUND-23, D-09) adds the v2.6 field set behind one bump;
 * a version-6 snapshot is refused. Every new hashed field is pristine-omitted
 * from the hash, so a world that sets none of them hashes as before. The
 * entity fields of plan 34-03: the ordered typed missile load `missiles`
 * (D-10), the tick of the next missile launch `nextMissileTick` and the
 * E.C.M. fitting `hasEcm`. Plans 34-04 and 34-06 add their fields inside
 * version 7 (the world's E.C.M. blasts and the station's E.C.M. tick; the
 * priority AI's key and vocabulary). The player's v2.6 state (plan 34-05) is
 * hashed by `hashWorld` and repaired by its sanitiser, but is not
 * snapshotted, as in version 6. A field still missing after Phase 34 is an
 * owner amendment (Key Decisions, "World snapshot version 7").
 * World snapshots are not persisted to IndexedDB yet (SAVE-07 is later), so no
 * save migration exists.
 */
export const WORLD_SNAPSHOT_VERSION = 7;

export interface VectorSnapshot {
  x: number;
  y: number;
  z: number;
}

export interface QuaternionSnapshot {
  w: number;
  x: number;
  y: number;
  z: number;
}

export interface NavSnapshot {
  behaviour: BehaviourId;
  targetId: EntityId;
  destination: VectorSnapshot;
  desiredRange: number;
  desiredSpeed: number;
}

/** The condition `avoidCollision` saved (`SavedCondition` in `../npc/state.ts`). */
export interface SavedConditionSnapshot {
  behaviour: BehaviourId;
  targetId: EntityId;
  desiredRange: number;
  desiredSpeed: number;
  destination: VectorSnapshot;
}

/**
 * The steering record (`SteerComponent` in `../npc/state.ts`). Canonical form:
 * at `trackingCount` 0 every tick and position is zero.
 */
export interface SteerSnapshot {
  flightRoll: number;
  flightPitch: number;
  stickRoll: number;
  stickPitch: number;
  accuracy: number;
  frustration: number;
  successFactor: number;
  pitchingOver: boolean;
  jink: VectorSnapshot;
  proximityAlert: EntityId;
  escortSlot: number;
  trackingCount: number;
  trackingTicks: [number, number, number, number];
  trackingPositions: [
    VectorSnapshot,
    VectorSnapshot,
    VectorSnapshot,
    VectorSnapshot,
  ];
  saved: SavedConditionSnapshot | null;
  entryPending: boolean;
}

/** The weapon record (`WeaponComponent` in `./entity.ts`). */
export interface WeaponSnapshot {
  temperature: number;
  lastShotTick: number;
  missedShots: number;
  /** The other three facings' temperatures (FOUND-20). */
  aftTemperature: number;
  portTemperature: number;
  starboardTemperature: number;
  /**
   * The loaded weapon facing (plan 23.1-04, a D-08 widen-only amendment inside
   * version 5): written only when it is not `"fore"`, absent meaning `"fore"`.
   */
  loadedFacing?: Facing;
}

/** The per-facing weapon types (`WeaponTypes` in `./entity.ts`, FOUND-20). */
export interface WeaponTypesSnapshot {
  fore: string | null;
  aft: string | null;
  port: string | null;
  starboard: string | null;
}

/** One live entity: every `Entity` field except `dead` (never snapshotted). */
export interface EntitySnapshot {
  id: EntityId;
  kind: EntityKind;
  position: VectorSnapshot;
  orientation: QuaternionSnapshot;
  radius: number;
  speed: number;
  scanClass: ScanClass;
  specKey: string;
  ownerId: EntityId;
  spawnTick: number;
  rng: EntityStreams;
  nav: NavSnapshot;
  ai: AiComponent | null;
  repairs: number;
  energy: number;
  maxEnergy: number;
  energyRechargeRate: number;
  steer: SteerSnapshot;
  velocity: VectorSnapshot;
  weapon: WeaponSnapshot;
  cargo: number;
  /** The v5 fields (FOUND-20); always present, pristine values included. */
  bounty: number;
  role: string;
  groupId: EntityId;
  cargoKind: number;
  podCommodity: string;
  podAmount: number;
  fuel: number;
  homeSystem: number;
  destinationSystem: number;
  /** Whether the ship has fuel injectors (D-07, version 6). */
  hasInjectors: boolean;
  /** The ship's fuel accumulator (D-07, version 6), `0..MAX_FUEL_ACCUMULATOR`. */
  fuelAccumulator: number;
  weaponTypes: WeaponTypesSnapshot;
  markedForFines: boolean;
  /**
   * The odometer in metres (plan 23.1-08, a D-08 widen-only amendment inside
   * version 5): written only when not 0; absent reads as 0. Finite and not
   * negative (T-23.1-15).
   */
  odometer?: number;
  /**
   * The hold deltas (plan 24-06, a D-08 widen-only amendment inside version 5):
   * the scooped pods, newest first, written only when there are any, and the
   * dumped spawn pods, 0 to `cargo`, written only when not 0; absent reads as a
   * hold as it spawned. At most `MAX_ENTITY_CARGO` pods are held in all.
   */
  holdScooped?: HoldPodSnapshot[];
  holdDumped?: number;
  /**
   * The dump schedule (plan 24-12, a D-08 widen-only amendment inside version
   * 5): the ticks of the queued dumps, ascending, at most `MAX_NPC_DUMP_QUEUE`,
   * written only when there are any, and the tick of the last dump, absent for a
   * ship that dumped nothing.
   */
  dumpDue?: number[];
  lastDumpTick?: number;
  /**
   * The lamps (plan 25-07, a D-08 widen-only amendment inside version 5):
   * written only when lit; absent or false reads as dark.
   */
  lightsActive?: boolean;
  /** The v6 fields (FOUND-21); always present, pristine values included. */
  temperature: number;
  /** The heat insulation, `MIN_HEAT_INSULATION..MAX_HEAT_INSULATION`. */
  heatInsulation: number;
  /** The crew (`./crew.ts`), null for none. */
  crew: CrewSnapshot | null;
  /** Whether the ship is an abandoned hulk (plan 27-03). */
  hulk: boolean;
  /**
   * The self-destruct tick (plan 27-03): a uint32, written only when present,
   * and only on a hulk.
   */
  selfDestructTick?: number;
  /** The launched escape pods (plan 27-03), `0..MAX_ESCAPE_PODS`. */
  escapePodsLaunched: number;
  /**
   * The v7 fields (FOUND-23); always present, pristine values included. The
   * missile load (D-10): at most `MAX_ENTITY_MISSILES` keys, in order.
   */
  missiles: MissileKey[];
  /** The earliest tick of the next missile launch (D-09): a uint32. */
  nextMissileTick: number;
  /** Whether an E.C.M. is fitted (D-09). */
  hasEcm: boolean;
}

/**
 * One scooped pod: a commodity key and 1 to `MAX_POD_AMOUNT` units, and the
 * crew of a scooped escape capsule (FOUND-21, version 6), written only when
 * present.
 */
export interface HoldPodSnapshot {
  commodity: string;
  amount: number;
  crew?: CrewSnapshot;
}

/** A crew record (`CrewRecord` in `./crew.ts`): nine integers in its bounds. */
export interface CrewSnapshot {
  seed: [number, number, number, number, number, number];
  originSystem: number;
  legalStatus: number;
  insuranceCredits: number;
}

/** The energy of the damageable statics (`StaticHealth` in `./entity.ts`). */
export interface StaticHealthSnapshot {
  station: number;
  witchpoint: number;
  navBuoy: number;
}

/** One buoy's state (`BuoyState` in `./entity.ts`, PD-01, PD-02). */
export interface BuoyStateSnapshot {
  offset: VectorSnapshot;
  velocity: VectorSnapshot;
  subentityEnergy: number;
  subentityTakingDamage: boolean;
}

/** Both buoys' state (`BuoyStates` in `./entity.ts`). */
export interface BuoyStatesSnapshot {
  witchpoint: BuoyStateSnapshot;
  navBuoy: BuoyStateSnapshot;
}

/** The main station's responder record (`StationRecord` in `./world.ts`). */
export interface StationSnapshot {
  alert: number;
  launched: number;
  /** Strictly ascending, at most `MAX_STATION_MARKS`. */
  marks: number[];
  /**
   * The launch block, a uint32 tick (plan 23-18, the D-08 amendment); the key
   * is absent exactly when the record has none, and a record written before
   * the amendment parses as one with none.
   */
  launchBlockedUntil?: number;
  /** The station's target (plan 25-12): an entity id from the player's up. */
  target?: number;
  /** The remembered distress call (plan 25-12): all three keys. */
  distress?: { aggressor: number; sender: number; tick: number };
  /** The next evaluation tick (plan 25-12), a uint32. */
  wakeAt?: number;
  /** The launch queue (plan 25-12, widened by plan 26-07): at least one entry, in order. */
  pending?: StationPendingSnapshot[];
  /** The tick of the station's own E.C.M. (plan 34-04), a uint32. */
  ecmDueTick?: number;
}

/** The optional station fields that `parseStationLaw` and `snapshotStationLaw` carry. */
type StationLawSnapshot = Pick<
  StationSnapshot,
  "target" | "distress" | "wakeAt" | "pending" | "ecmDueTick"
>;

/**
 * One queued launch (`StationPending` in `./world.ts`): a police or defence
 * launch with its role and target (plan 25-12), a patrol launch with its role
 * and no target, or a traffic launch with its roll, gate, member and, when
 * present, its group (plan 26-07, widen-only inside version 5).
 */
export type StationPendingSnapshot =
  | { kind: StationTargetedKind; role: StationPendingRole; target: number }
  | { kind: "patrol"; role: StationPendingRole }
  | {
      kind: "traffic";
      roll: number;
      gate: number;
      member: number;
      group?: number;
    };

/** One group (`GroupRecord` in `./world.ts`). */
export interface GroupSnapshot {
  id: number;
  leader: number;
  /**
   * Oolite's member order while it is not ascending id (plan 23.1-23, a
   * widen-only amendment of the FOUND-20 version-5 field set under Phase 23
   * D-08): absent means ascending id, as in the record.
   */
  memberOrder?: number[];
  /**
   * `GroupRecord.addedAsGroup` (plan 25-12, the same widen-only amendment):
   * written only as `true`, never on the main station's group.
   */
  addedAsGroup?: true;
}

/** The repopulation clock (`PopulatorClock` in `./world.ts`). */
export interface PopulatorSnapshot {
  nextTick: number;
  rolls: number;
}

/** One running E.C.M. blast (`EcmBlast` in `./world.ts`, plan 34-04). */
export interface EcmBlastSnapshot {
  /** `MAIN_STATION_ID`, or an id from `PLAYER_ID` up below the snapshot's `nextId`. */
  ownerId: number;
  position: VectorSnapshot;
  /** A uint32 tick. */
  startTick: number;
  /** 1 to `ECM_BLAST_PULSES`. */
  pulsesLeft: number;
}

export interface WorldSnapshot {
  format: typeof WORLD_SNAPSHOT_FORMAT;
  version: typeof WORLD_SNAPSHOT_VERSION;
  worldSeed: number;
  /** The id the world's next spawn issues; the world's own counter. */
  nextId: number;
  /** The world stream state, `world.rng.s`, a plain uint32 integer. */
  rng: number;
  aiDropped: number;
  /** The energy of the station and both buoys (Phase 15, D-08). */
  staticHealth: StaticHealthSnapshot;
  /**
   * The displacement, drift and subentity state of both buoys (Phase 18,
   * PD-01, PD-02): present only when not pristine; an absent key restores
   * pristine buoys.
   */
  buoys?: BuoyStatesSnapshot;
  /**
   * The v5 world records (FOUND-20, plan 21-06), each present only when not
   * pristine; an absent key restores the pristine record.
   */
  station?: StationSnapshot;
  /** Strictly ascending by group id, at most `MAX_WORLD_GROUPS`. */
  groups?: GroupSnapshot[];
  populator?: PopulatorSnapshot;
  /**
   * The running E.C.M. blasts (FOUND-23, plan 34-04) in the order they were
   * fired, at most `MAX_ECM_BLASTS`: present only when not empty.
   */
  ecmBlasts?: EcmBlastSnapshot[];
  /** Strictly ascending by id. */
  entities: EntitySnapshot[];
}

export type SnapshotErrorReason =
  | "uncommitted"
  | "queue-not-empty"
  | "non-finite"
  | "not-object"
  | "unknown-key"
  | "forbidden-key"
  | "type"
  | "format"
  | "version"
  | "world-seed"
  | "next-id"
  | "entities"
  | "too-many-entities"
  | "entity-id"
  | "entity-order"
  | "magnitude"
  | "range"
  | "counter"
  | "stream"
  | "quaternion"
  | "vocabulary"
  | "string"
  | "param";

/** A refused snapshot or a refused snapshot input; `reason` is the stable code. */
export class SnapshotError extends Error {
  readonly reason: SnapshotErrorReason;

  constructor(reason: SnapshotErrorReason, detail: string) {
    super(`Wegolite: invalid world snapshot (${reason}): ${detail}`);
    this.name = "SnapshotError";
    this.reason = reason;
  }
}

const FORBIDDEN_KEYS: readonly string[] = [
  "__proto__",
  "constructor",
  "prototype",
];

const compareCodeUnits = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** `-0` as `0`; JSON cannot carry it and the hash never tells them apart. */
const noNegativeZero = (n: number): number => (n === 0 ? 0 : n);

// ---------------------------------------------------------------------------
// snapshotWorld

function requireFinite(value: unknown, path: string): void {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new SnapshotError("non-finite", `${path} is ${String(value)}`);
  }
}

function requireFiniteParam(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    const items = value as readonly unknown[];
    for (let i = 0; i < items.length; i += 1) {
      requireFinite(items[i], `${path}[${String(i)}]`);
    }
    return;
  }
  requireFinite(value, path);
}

/** Refuse the first non-finite number leaf of a steering record. */
function requireFiniteSteer(steer: Entity["steer"], at: string): void {
  requireFinite(steer.flightRoll, `${at}.flightRoll`);
  requireFinite(steer.flightPitch, `${at}.flightPitch`);
  requireFinite(steer.stickRoll, `${at}.stickRoll`);
  requireFinite(steer.stickPitch, `${at}.stickPitch`);
  requireFinite(steer.accuracy, `${at}.accuracy`);
  requireFinite(steer.frustration, `${at}.frustration`);
  requireFinite(steer.successFactor, `${at}.successFactor`);
  requireFinite(steer.jink.x, `${at}.jink.x`);
  requireFinite(steer.jink.y, `${at}.jink.y`);
  requireFinite(steer.jink.z, `${at}.jink.z`);
  requireFinite(steer.proximityAlert, `${at}.proximityAlert`);
  requireFinite(steer.escortSlot, `${at}.escortSlot`);
  requireFinite(steer.trackingCount, `${at}.trackingCount`);
  for (let i = 0; i < TRACKING_SAMPLES; i += 1) {
    requireFinite(steer.trackingTicks[i], `${at}.trackingTicks[${String(i)}]`);
    const p = steer.trackingPositions[i];
    requireFinite(p?.x, `${at}.trackingPositions[${String(i)}].x`);
    requireFinite(p?.y, `${at}.trackingPositions[${String(i)}].y`);
    requireFinite(p?.z, `${at}.trackingPositions[${String(i)}].z`);
  }
  if (steer.saved !== null) {
    requireFinite(steer.saved.targetId, `${at}.saved.targetId`);
    requireFinite(steer.saved.desiredRange, `${at}.saved.desiredRange`);
    requireFinite(steer.saved.desiredSpeed, `${at}.saved.desiredSpeed`);
    requireFinite(steer.saved.destination.x, `${at}.saved.destination.x`);
    requireFinite(steer.saved.destination.y, `${at}.saved.destination.y`);
    requireFinite(steer.saved.destination.z, `${at}.saved.destination.z`);
  }
}

/** Refuse the first non-finite number of a crew record (FOUND-21). */
function requireFiniteCrew(crew: CrewRecord, at: string): void {
  for (let i = 0; i < crew.seed.length; i += 1) {
    requireFinite(crew.seed[i], `${at}.seed[${String(i)}]`);
  }
  requireFinite(crew.originSystem, `${at}.originSystem`);
  requireFinite(crew.legalStatus, `${at}.legalStatus`);
  requireFinite(crew.insuranceCredits, `${at}.insuranceCredits`);
}

/** Refuse the first non-finite number leaf of `entity`. */
function requireFiniteEntity(entity: Entity): void {
  const at = `entity ${String(entity.id)}`;
  const { position: p, orientation: q, nav, rng } = entity;
  requireFinite(entity.id, `${at}.id`);
  requireFinite(p.x, `${at}.position.x`);
  requireFinite(p.y, `${at}.position.y`);
  requireFinite(p.z, `${at}.position.z`);
  requireFinite(q.w, `${at}.orientation.w`);
  requireFinite(q.x, `${at}.orientation.x`);
  requireFinite(q.y, `${at}.orientation.y`);
  requireFinite(q.z, `${at}.orientation.z`);
  requireFinite(entity.radius, `${at}.radius`);
  requireFinite(entity.speed, `${at}.speed`);
  requireFinite(entity.ownerId, `${at}.ownerId`);
  requireFinite(entity.spawnTick, `${at}.spawnTick`);
  requireFinite(rng.ai, `${at}.rng.ai`);
  requireFinite(rng.combat, `${at}.rng.combat`);
  requireFinite(nav.targetId, `${at}.nav.targetId`);
  requireFinite(nav.destination.x, `${at}.nav.destination.x`);
  requireFinite(nav.destination.y, `${at}.nav.destination.y`);
  requireFinite(nav.destination.z, `${at}.nav.destination.z`);
  requireFinite(nav.desiredRange, `${at}.nav.desiredRange`);
  requireFinite(nav.desiredSpeed, `${at}.nav.desiredSpeed`);
  requireFinite(entity.repairs, `${at}.repairs`);
  requireFinite(entity.energy, `${at}.energy`);
  requireFinite(entity.maxEnergy, `${at}.maxEnergy`);
  requireFinite(entity.energyRechargeRate, `${at}.energyRechargeRate`);
  requireFiniteSteer(entity.steer, `${at}.steer`);
  requireFinite(entity.velocity.x, `${at}.velocity.x`);
  requireFinite(entity.velocity.y, `${at}.velocity.y`);
  requireFinite(entity.velocity.z, `${at}.velocity.z`);
  requireFinite(entity.weapon.temperature, `${at}.weapon.temperature`);
  requireFinite(entity.weapon.lastShotTick, `${at}.weapon.lastShotTick`);
  requireFinite(entity.weapon.missedShots, `${at}.weapon.missedShots`);
  requireFinite(entity.weapon.aftTemperature, `${at}.weapon.aftTemperature`);
  requireFinite(entity.weapon.portTemperature, `${at}.weapon.portTemperature`);
  requireFinite(
    entity.weapon.starboardTemperature,
    `${at}.weapon.starboardTemperature`,
  );
  requireFinite(entity.fuelAccumulator, `${at}.fuelAccumulator`);
  requireFinite(entity.cargo, `${at}.cargo`);
  requireFinite(entity.bounty, `${at}.bounty`);
  requireFinite(entity.groupId, `${at}.groupId`);
  requireFinite(entity.cargoKind, `${at}.cargoKind`);
  requireFinite(entity.podAmount, `${at}.podAmount`);
  requireFinite(entity.odometer, `${at}.odometer`);
  requireFinite(entity.holdDumped, `${at}.holdDumped`);
  entity.holdScooped.forEach((pod, i) => {
    requireFinite(pod.amount, `${at}.holdScooped[${String(i)}].amount`);
    if (pod.crew !== undefined) {
      requireFiniteCrew(pod.crew, `${at}.holdScooped[${String(i)}].crew`);
    }
  });
  entity.dumpDue.forEach((due, i) => {
    requireFinite(due, `${at}.dumpDue[${String(i)}]`);
  });
  if (entity.lastDumpTick !== undefined) {
    requireFinite(entity.lastDumpTick, `${at}.lastDumpTick`);
  }
  requireFinite(entity.fuel, `${at}.fuel`);
  requireFinite(entity.homeSystem, `${at}.homeSystem`);
  requireFinite(entity.destinationSystem, `${at}.destinationSystem`);
  requireFinite(entity.temperature, `${at}.temperature`);
  requireFinite(entity.heatInsulation, `${at}.heatInsulation`);
  if (entity.crew !== null) requireFiniteCrew(entity.crew, `${at}.crew`);
  if (entity.selfDestructTick !== undefined) {
    requireFinite(entity.selfDestructTick, `${at}.selfDestructTick`);
  }
  requireFinite(entity.escapePodsLaunched, `${at}.escapePodsLaunched`);
  requireFinite(entity.nextMissileTick, `${at}.nextMissileTick`);
  if (entity.ai !== null) {
    requireFinite(entity.ai.wakeTick, `${at}.ai.wakeTick`);
    requireFinite(entity.ai.nextThinkTick, `${at}.ai.nextThinkTick`);
    for (const key of Object.keys(entity.ai.params)) {
      requireFiniteParam(entity.ai.params[key], `${at}.ai.params.${key}`);
    }
  }
}

function copyParam(value: ParamValue): ParamValue {
  if (typeof value === "number") return noNegativeZero(value);
  if (!Array.isArray(value)) return value;
  return (value as readonly (number | string)[]).map((item) =>
    typeof item === "number" ? noNegativeZero(item) : item,
  );
}

function copyParams(
  params: Record<string, ParamValue>,
): Record<string, ParamValue> {
  const out = Object.create(null) as Record<string, ParamValue>;
  for (const key of Object.keys(params).sort(compareCodeUnits)) {
    out[key] = copyParam(params[key] as ParamValue);
  }
  return out;
}

function copyAi(ai: AiComponent): AiComponent {
  return {
    aiKey: ai.aiKey,
    params: copyParams(ai.params),
    wakeTick: noNegativeZero(ai.wakeTick),
    nextThinkTick: noNegativeZero(ai.nextThinkTick),
  };
}

const copyVec = (v: { x: number; y: number; z: number }): VectorSnapshot => ({
  x: noNegativeZero(v.x),
  y: noNegativeZero(v.y),
  z: noNegativeZero(v.z),
});

/**
 * The canonical copy of a steering record: `-0` written as 0, and the ticks and
 * positions of a curve that does not exist (count 0) written as zeros, so a
 * stale sample never reaches the JSON and equal states snapshot alike.
 */
function snapshotSteer(steer: Entity["steer"]): SteerSnapshot {
  const started = steer.trackingCount !== 0;
  const tick = (i: 0 | 1 | 2 | 3): number =>
    started ? noNegativeZero(steer.trackingTicks[i]) : 0;
  const position = (i: 0 | 1 | 2 | 3): VectorSnapshot =>
    started ? copyVec(steer.trackingPositions[i]) : { x: 0, y: 0, z: 0 };
  return {
    flightRoll: noNegativeZero(steer.flightRoll),
    flightPitch: noNegativeZero(steer.flightPitch),
    stickRoll: noNegativeZero(steer.stickRoll),
    stickPitch: noNegativeZero(steer.stickPitch),
    accuracy: noNegativeZero(steer.accuracy),
    frustration: noNegativeZero(steer.frustration),
    successFactor: noNegativeZero(steer.successFactor),
    pitchingOver: steer.pitchingOver,
    jink: copyVec(steer.jink),
    proximityAlert: noNegativeZero(steer.proximityAlert),
    escortSlot: noNegativeZero(steer.escortSlot),
    trackingCount: noNegativeZero(steer.trackingCount),
    trackingTicks: [tick(0), tick(1), tick(2), tick(3)],
    trackingPositions: [position(0), position(1), position(2), position(3)],
    saved:
      steer.saved === null
        ? null
        : {
            behaviour: steer.saved.behaviour,
            targetId: noNegativeZero(steer.saved.targetId),
            desiredRange: noNegativeZero(steer.saved.desiredRange),
            desiredSpeed: noNegativeZero(steer.saved.desiredSpeed),
            destination: copyVec(steer.saved.destination),
          },
    entryPending: steer.entryPending,
  };
}

function snapshotEntity(entity: Entity): EntitySnapshot {
  const { position: p, orientation: q, nav, rng } = entity;
  return {
    id: entity.id,
    kind: entity.kind,
    position: {
      x: noNegativeZero(p.x),
      y: noNegativeZero(p.y),
      z: noNegativeZero(p.z),
    },
    orientation: {
      w: noNegativeZero(q.w),
      x: noNegativeZero(q.x),
      y: noNegativeZero(q.y),
      z: noNegativeZero(q.z),
    },
    radius: noNegativeZero(entity.radius),
    speed: noNegativeZero(entity.speed),
    scanClass: entity.scanClass,
    specKey: entity.specKey,
    ownerId: noNegativeZero(entity.ownerId),
    spawnTick: noNegativeZero(entity.spawnTick),
    rng: { ai: noNegativeZero(rng.ai), combat: noNegativeZero(rng.combat) },
    nav: {
      behaviour: nav.behaviour,
      targetId: noNegativeZero(nav.targetId),
      destination: {
        x: noNegativeZero(nav.destination.x),
        y: noNegativeZero(nav.destination.y),
        z: noNegativeZero(nav.destination.z),
      },
      desiredRange: noNegativeZero(nav.desiredRange),
      desiredSpeed: noNegativeZero(nav.desiredSpeed),
    },
    ai: entity.ai === null ? null : copyAi(entity.ai),
    repairs: noNegativeZero(entity.repairs),
    energy: noNegativeZero(entity.energy),
    maxEnergy: noNegativeZero(entity.maxEnergy),
    energyRechargeRate: noNegativeZero(entity.energyRechargeRate),
    steer: snapshotSteer(entity.steer),
    velocity: copyVec(entity.velocity),
    weapon: {
      temperature: noNegativeZero(entity.weapon.temperature),
      lastShotTick: noNegativeZero(entity.weapon.lastShotTick),
      missedShots: noNegativeZero(entity.weapon.missedShots),
      aftTemperature: noNegativeZero(entity.weapon.aftTemperature),
      portTemperature: noNegativeZero(entity.weapon.portTemperature),
      starboardTemperature: noNegativeZero(entity.weapon.starboardTemperature),
      // Pristine-omit (plan 23.1-04): written only when not "fore".
      ...(entity.weapon.loadedFacing === "fore"
        ? {}
        : { loadedFacing: entity.weapon.loadedFacing }),
    },
    cargo: noNegativeZero(entity.cargo),
    bounty: noNegativeZero(entity.bounty),
    role: entity.role,
    groupId: noNegativeZero(entity.groupId),
    cargoKind: noNegativeZero(entity.cargoKind),
    podCommodity: entity.podCommodity,
    podAmount: noNegativeZero(entity.podAmount),
    fuel: noNegativeZero(entity.fuel),
    homeSystem: noNegativeZero(entity.homeSystem),
    destinationSystem: noNegativeZero(entity.destinationSystem),
    hasInjectors: entity.hasInjectors,
    fuelAccumulator: noNegativeZero(entity.fuelAccumulator),
    weaponTypes: {
      fore: entity.weaponTypes.fore,
      aft: entity.weaponTypes.aft,
      port: entity.weaponTypes.port,
      starboard: entity.weaponTypes.starboard,
    },
    markedForFines: entity.markedForFines,
    // Pristine-omit (plan 23.1-08): written only when not 0.
    ...(entity.odometer === 0
      ? {}
      : { odometer: noNegativeZero(entity.odometer) }),
    // Pristine-omit (plan 24-06): written only when the hold changed.
    ...(entity.holdScooped.length === 0
      ? {}
      : {
          holdScooped: entity.holdScooped.map(
            ({ commodity, amount, crew }) => ({
              commodity,
              amount,
              ...(crew === undefined ? {} : { crew: copyCrewSnapshot(crew) }),
            }),
          ),
        }),
    ...(entity.holdDumped === 0
      ? {}
      : { holdDumped: noNegativeZero(entity.holdDumped) }),
    // Pristine-omit (plan 24-12): written only for a ship with a schedule.
    ...(entity.dumpDue.length === 0
      ? {}
      : { dumpDue: entity.dumpDue.map(noNegativeZero) }),
    ...(entity.lastDumpTick === undefined
      ? {}
      : { lastDumpTick: noNegativeZero(entity.lastDumpTick) }),
    // Pristine-omit (plan 25-07): written only when lit.
    ...(entity.lightsActive === true ? { lightsActive: true } : {}),
    temperature: noNegativeZero(entity.temperature),
    heatInsulation: noNegativeZero(entity.heatInsulation),
    crew: entity.crew === null ? null : copyCrewSnapshot(entity.crew),
    hulk: entity.hulk,
    // Pristine-omit (plan 27-03): written only when set.
    ...(entity.selfDestructTick === undefined
      ? {}
      : { selfDestructTick: noNegativeZero(entity.selfDestructTick) }),
    escapePodsLaunched: noNegativeZero(entity.escapePodsLaunched),
    missiles: [...entity.missiles],
    nextMissileTick: noNegativeZero(entity.nextMissileTick),
    hasEcm: entity.hasEcm,
  };
}

/** A crew record as a fresh snapshot record that shares nothing with it. */
function copyCrewSnapshot(crew: CrewRecord): CrewSnapshot {
  const [a, b, c, d, e, f] = crew.seed;
  return {
    seed: [a, b, c, d, e, f],
    originSystem: crew.originSystem,
    legalStatus: crew.legalStatus,
    insuranceCredits: crew.insuranceCredits,
  };
}

function requireFiniteBuoy(buoy: BuoyState, at: string): void {
  requireFinite(buoy.offset.x, `${at}.offset.x`);
  requireFinite(buoy.offset.y, `${at}.offset.y`);
  requireFinite(buoy.offset.z, `${at}.offset.z`);
  requireFinite(buoy.velocity.x, `${at}.velocity.x`);
  requireFinite(buoy.velocity.y, `${at}.velocity.y`);
  requireFinite(buoy.velocity.z, `${at}.velocity.z`);
  requireFinite(buoy.subentityEnergy, `${at}.subentityEnergy`);
}

/**
 * The numbers of the E.C.M. blasts. A list or an entry of another shape is
 * passed over: `sanitizeEcmBlasts` repairs it right after this check.
 */
function requireFiniteBlasts(blasts: unknown): void {
  if (!Array.isArray(blasts)) return;
  (blasts as readonly unknown[]).forEach((blast, i) => {
    const at = `ecmBlasts[${String(i)}]`;
    for (const [key, value] of ownEntries(blast)) {
      requireFinite(value, `${at}.${key}`);
      for (const [axis, leaf] of ownEntries(value)) {
        requireFinite(leaf, `${at}.${key}.${axis}`);
      }
    }
  });
}

/** The own entries of an object; none for any other value. */
function ownEntries(value: unknown): [string, unknown][] {
  return typeof value === "object" && value !== null
    ? Object.entries(value as Record<string, unknown>)
    : [];
}

function snapshotBuoy(buoy: BuoyState): BuoyStateSnapshot {
  return {
    offset: copyVec(buoy.offset),
    velocity: copyVec(buoy.velocity),
    subentityEnergy: noNegativeZero(buoy.subentityEnergy),
    subentityTakingDamage: buoy.subentityTakingDamage,
  };
}

/**
 * The plain JSON-safe snapshot of `world`: deep copies only, so mutating the
 * result never reaches the live world. The v5 world records and the E.C.M.
 * blasts are repaired in place first (`sanitizeGroups`, `sanitizePopulator`,
 * `sanitizeStation`, `sanitizeEcmBlasts`), so the snapshot always satisfies
 * the parser's record invariants. Throws a `SnapshotError` with reason
 * "uncommitted" for a killed but uncommitted entity, "queue-not-empty" for an
 * undrained AI event, fire request or missile launch and "non-finite" for a
 * NaN or infinite number anywhere in the world or its entities; nothing is
 * returned in those cases, so no JSON with a null in a number slot is ever
 * produced.
 */
export function snapshotWorld(world: World): WorldSnapshot {
  for (const entity of world.store.live) {
    if (entity.dead) {
      throw new SnapshotError(
        "uncommitted",
        `entity ${String(entity.id)} is dead but not committed`,
      );
    }
  }
  if (world.aiQueue.length > 0) {
    throw new SnapshotError(
      "queue-not-empty",
      `${String(world.aiQueue.length)} AI event(s) are not drained`,
    );
  }
  if (world.fireQueue.length > 0) {
    throw new SnapshotError(
      "queue-not-empty",
      `${String(world.fireQueue.length)} fire request(s) are not resolved`,
    );
  }
  if (world.missileLaunches.length > 0) {
    throw new SnapshotError(
      "queue-not-empty",
      `${String(world.missileLaunches.length)} missile launch(es) are not released`,
    );
  }
  if (world.missileEnds.length > 0) {
    throw new SnapshotError(
      "queue-not-empty",
      `${String(world.missileEnds.length)} missile end(s) are not carried out`,
    );
  }
  requireFinite(world.worldSeed, "worldSeed");
  requireFinite(world.store.nextId, "nextId");
  requireFinite(world.rng.s, "rng");
  requireFinite(world.aiDropped, "aiDropped");
  requireFinite(world.staticHealth.station, "staticHealth.station");
  requireFinite(world.staticHealth.witchpoint, "staticHealth.witchpoint");
  requireFinite(world.staticHealth.navBuoy, "staticHealth.navBuoy");
  requireFiniteBuoy(world.buoys.witchpoint, "buoys.witchpoint");
  requireFiniteBuoy(world.buoys.navBuoy, "buoys.navBuoy");
  requireFinite(world.station.alert, "station.alert");
  requireFinite(world.station.launched, "station.launched");
  world.station.marks.forEach((mark, i) =>
    requireFinite(mark, `station.marks[${String(i)}]`),
  );
  if (world.station.launchBlockedUntil !== undefined) {
    requireFinite(
      world.station.launchBlockedUntil,
      "station.launchBlockedUntil",
    );
  }
  requireFinite(world.station.ecmDueTick, "station.ecmDueTick");
  world.groups.forEach((group, i) => {
    requireFinite(group.id, `groups[${String(i)}].id`);
    requireFinite(group.leader, `groups[${String(i)}].leader`);
    // Only a list is checked: `sanitizeGroups` below deletes an order that is
    // not an array, which a corrupt in-memory record may hold (review fix F3).
    const order: unknown = group.memberOrder;
    if (!Array.isArray(order)) return;
    order.forEach((id: unknown, j) =>
      requireFinite(id, `groups[${String(i)}].memberOrder[${String(j)}]`),
    );
  });
  requireFinite(world.populator.nextTick, "populator.nextTick");
  requireFinite(world.populator.rolls, "populator.rolls");
  requireFiniteBlasts(world.ecmBlasts);
  for (const entity of world.store.live) requireFiniteEntity(entity);
  // Repair the world records in place before copying them, as `hashWorld`
  // and the step's `repairWorldFields` do (review SIM-WR-02): an unsorted,
  // repeated or out-of-bound station mark, group or launch count would
  // otherwise be written into a snapshot `parseWorldSnapshot` refuses. A
  // repaired leaf becomes its pristine value (plan 21-06); a valid record is
  // left as it is, so the snapshot of a valid world does not change.
  sanitizeGroups(world);
  sanitizePopulator(world);
  sanitizeStation(world);
  sanitizeEcmBlasts(world);
  return {
    format: WORLD_SNAPSHOT_FORMAT,
    version: WORLD_SNAPSHOT_VERSION,
    worldSeed: world.worldSeed,
    nextId: world.store.nextId,
    rng: world.rng.s,
    aiDropped: world.aiDropped,
    staticHealth: {
      station: noNegativeZero(world.staticHealth.station),
      witchpoint: noNegativeZero(world.staticHealth.witchpoint),
      navBuoy: noNegativeZero(world.staticHealth.navBuoy),
    },
    // Pristine-omit (PD-01, PD-02): pristine buoys add no key.
    ...(isPristineBuoyStates(world.buoys)
      ? {}
      : {
          buoys: {
            witchpoint: snapshotBuoy(world.buoys.witchpoint),
            navBuoy: snapshotBuoy(world.buoys.navBuoy),
          },
        }),
    // Pristine-omit (FOUND-20, plan 21-06): a pristine record adds no key.
    ...(isPristineStation(world.station)
      ? {}
      : {
          station: {
            alert: noNegativeZero(world.station.alert),
            launched: noNegativeZero(world.station.launched),
            marks: world.station.marks.map(noNegativeZero),
            // Omitted exactly when absent (plan 23-18).
            ...(world.station.launchBlockedUntil === undefined
              ? {}
              : {
                  launchBlockedUntil: noNegativeZero(
                    world.station.launchBlockedUntil,
                  ),
                }),
            // The fields of plans 25-12 and 34-04, each omitted exactly when absent.
            ...snapshotStationLaw(world.station),
          },
        }),
    ...(isPristineGroups(world.groups)
      ? {}
      : {
          groups: world.groups.map((group) => ({
            id: noNegativeZero(group.id),
            leader: noNegativeZero(group.leader),
            ...(group.memberOrder === undefined
              ? {}
              : { memberOrder: group.memberOrder.map(noNegativeZero) }),
            ...(group.addedAsGroup === true ? { addedAsGroup: true } : {}),
          })),
        }),
    ...(isPristinePopulator(world.populator)
      ? {}
      : {
          populator: {
            nextTick: noNegativeZero(world.populator.nextTick),
            rolls: noNegativeZero(world.populator.rolls),
          },
        }),
    // Pristine-omit (FOUND-23, plan 34-04): no blast adds no key.
    ...(isPristineEcmBlasts(world.ecmBlasts)
      ? {}
      : { ecmBlasts: world.ecmBlasts.map(snapshotEcmBlast) }),
    entities: world.store.live.map(snapshotEntity),
  };
}

// ---------------------------------------------------------------------------
// parseWorldSnapshot

function fail(
  reason: SnapshotErrorReason,
  path: string,
  detail?: string,
): never {
  throw new SnapshotError(
    reason,
    detail === undefined ? path : `${path}: ${detail}`,
  );
}

/**
 * `value` as a plain object. `allowed` lists the only own keys it may carry;
 * undefined means any key (the `ai.params` dictionary), where only the forbidden
 * names are refused here.
 */
function asObject(
  value: unknown,
  path: string,
  allowed: readonly string[] | undefined,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail("not-object", path, "expected an object");
  }
  const object = value as Record<string, unknown>;
  for (const key of Object.keys(object)) {
    if (FORBIDDEN_KEYS.includes(key)) {
      fail("forbidden-key", path, `own key "${key}"`);
    }
    if (allowed !== undefined && !allowed.includes(key)) {
      fail("unknown-key", path, `unknown key "${key}"`);
    }
  }
  return object;
}

/** One own property, read once; undefined when absent. */
function read(object: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

function finiteNumber(value: unknown, path: string): number {
  if (typeof value !== "number") {
    return fail(
      value === null ? "non-finite" : "type",
      path,
      "expected a finite number",
    );
  }
  if (!Number.isFinite(value)) return fail("non-finite", path);
  return value;
}

function boundedNumber(value: unknown, path: string): number {
  const n = finiteNumber(value, path);
  if (Math.abs(n) > MAX_ENTITY_MAGNITUDE) {
    return fail("magnitude", path, "exceeds the magnitude cap");
  }
  return noNegativeZero(n);
}

function nonNegativeNumber(value: unknown, path: string): number {
  const n = boundedNumber(value, path);
  if (n < 0) return fail("range", path, "must not be negative");
  return n;
}

/**
 * The odometer (plan 23.1-08): a finite number, `range` below zero. No upper
 * bound: a float32 total grows monotonically and saturates far beyond any
 * patrol length (T-23.1-16, accepted).
 */
function parseOdometer(value: unknown, path: string): number {
  const n = finiteNumber(value, path);
  if (n < 0) return fail("range", path, "must not be negative");
  return noNegativeZero(n);
}

/** A finite number in `0..limit`: `magnitude` above it, `range` below zero. */
function limitedNumber(value: unknown, path: string, limit: number): number {
  const n = finiteNumber(value, path);
  if (n > limit) return fail("magnitude", path, "exceeds its limit");
  if (n < 0) return fail("range", path, "must not be negative");
  return noNegativeZero(n);
}

function uint32(
  value: unknown,
  path: string,
  reason: SnapshotErrorReason,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_UINT32
  ) {
    return fail(reason, path, "expected an unsigned 32-bit integer");
  }
  return noNegativeZero(value);
}

function legalString(value: unknown, path: string): string {
  if (typeof value !== "string") return fail("type", path, "expected a string");
  if (value.length > MAX_SNAPSHOT_STRING_LENGTH) {
    return fail("string", path, "string is too long");
  }
  return value;
}

function vocabulary(
  value: unknown,
  path: string,
  names: readonly string[],
): string {
  if (typeof value !== "string" || !names.includes(value)) {
    return fail("vocabulary", path, "not a known name");
  }
  return value;
}

function parseVector(value: unknown, path: string): VectorSnapshot {
  const o = asObject(value, path, ["x", "y", "z"]);
  return {
    x: boundedNumber(read(o, "x"), `${path}.x`),
    y: boundedNumber(read(o, "y"), `${path}.y`),
    z: boundedNumber(read(o, "z"), `${path}.z`),
  };
}

function parseQuaternion(value: unknown, path: string): QuaternionSnapshot {
  const o = asObject(value, path, ["w", "x", "y", "z"]);
  const w = finiteNumber(read(o, "w"), `${path}.w`);
  const x = finiteNumber(read(o, "x"), `${path}.x`);
  const y = finiteNumber(read(o, "y"), `${path}.y`);
  const z = finiteNumber(read(o, "z"), `${path}.z`);
  const normSq = w * w + x * x + y * y + z * z;
  if (
    !Number.isFinite(normSq) ||
    !(normSq > 0) ||
    Math.abs(normSq - 1) > QUAT_UNIT_TOLERANCE
  ) {
    return fail("quaternion", path, "not a unit quaternion");
  }
  return {
    w: noNegativeZero(w),
    x: noNegativeZero(x),
    y: noNegativeZero(y),
    z: noNegativeZero(z),
  };
}

function parseParamValue(value: unknown, path: string): ParamValue {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return boundedNumber(value, path);
  if (typeof value === "string") return legalString(value, path);
  if (!Array.isArray(value)) {
    return fail("param", path, "nested objects are not legal params");
  }
  const source = value as readonly unknown[];
  if (source.length > MAX_SNAPSHOT_PARAM_LENGTH) {
    return fail("param", path, "array is too long");
  }
  const out: (number | string)[] = [];
  for (let i = 0; i < source.length; i += 1) {
    const element = source[i];
    const at = `${path}[${String(i)}]`;
    if (typeof element === "number") out.push(boundedNumber(element, at));
    else if (typeof element === "string") out.push(legalString(element, at));
    else fail("param", at, "elements are finite numbers or strings only");
  }
  return out;
}

/** The params of one AI; a param at rest is left out (`isParamAtRest`). */
function parseParams(value: unknown, path: string): Record<string, ParamValue> {
  const o = asObject(value, path, undefined);
  const keys = Object.keys(o).sort(compareCodeUnits);
  if (keys.length > MAX_AI_PARAMS_KEYS) {
    fail("param", path, "too many keys");
  }
  const out = Object.create(null) as Record<string, ParamValue>;
  for (const key of keys) {
    const at = `${path}.${key}`;
    if (key.length === 0 || key.length > MAX_SNAPSHOT_STRING_LENGTH) {
      fail("string", at, "param key length is out of range");
    }
    const param = parseParamValue(read(o, key), at);
    if (!isParamAtRest(key, param)) out[key] = param;
  }
  return out;
}

function parseAi(value: unknown, path: string): AiComponent | null {
  if (value === null) return null;
  const o = asObject(value, path, [
    "aiKey",
    "params",
    "wakeTick",
    "nextThinkTick",
  ]);
  const aiKey = vocabulary(read(o, "aiKey"), `${path}.aiKey`, AI_KEYS) as AiKey;
  const params = parseParams(read(o, "params"), `${path}.params`);
  const wakeTick = uint32(read(o, "wakeTick"), `${path}.wakeTick`, "counter");
  const nextThinkTick = uint32(
    read(o, "nextThinkTick"),
    `${path}.nextThinkTick`,
    "counter",
  );
  return { aiKey, params, wakeTick, nextThinkTick };
}

function parseNav(value: unknown, path: string): NavSnapshot {
  const o = asObject(value, path, [
    "behaviour",
    "targetId",
    "destination",
    "desiredRange",
    "desiredSpeed",
  ]);
  return {
    behaviour: vocabulary(
      read(o, "behaviour"),
      `${path}.behaviour`,
      BEHAVIOUR_IDS,
    ) as BehaviourId,
    targetId: uint32(read(o, "targetId"), `${path}.targetId`, "counter"),
    destination: parseVector(read(o, "destination"), `${path}.destination`),
    desiredRange: nonNegativeNumber(
      read(o, "desiredRange"),
      `${path}.desiredRange`,
    ),
    desiredSpeed: nonNegativeNumber(
      read(o, "desiredSpeed"),
      `${path}.desiredSpeed`,
    ),
  };
}

function parseStreams(value: unknown, path: string): EntityStreams {
  const o = asObject(value, path, ["ai", "combat"]);
  return {
    ai: uint32(read(o, "ai"), `${path}.ai`, "stream"),
    combat: uint32(read(o, "combat"), `${path}.combat`, "stream"),
  };
}

function parseRadius(value: unknown, path: string): number {
  const n = boundedNumber(value, path);
  if (!(n > 0)) return fail("range", path, "radius must be positive");
  return n;
}

/** A boolean; any other type is refused. */
function flag(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    return fail("type", path, "expected a boolean");
  }
  return value;
}

/** A finite number with `|n| <= limit`: `magnitude` above it. */
function symmetricNumber(value: unknown, path: string, limit: number): number {
  const n = finiteNumber(value, path);
  if (Math.abs(n) > limit) return fail("magnitude", path, "exceeds its limit");
  return noNegativeZero(n);
}

/** The unresolved accuracy sentinel or a resolved value in its range. */
function parseAccuracy(value: unknown, path: string): number {
  const n = finiteNumber(value, path);
  if (n === ACCURACY_UNRESOLVED) return n;
  if (n < MIN_ACCURACY || n > MAX_ACCURACY) {
    return fail("range", path, "outside the accuracy range");
  }
  return noNegativeZero(n);
}

/** An integer in `0..max`; a non-integer or an out-of-range value is `range`. */
function boundedInteger(value: unknown, path: string, max: number): number {
  const n = finiteNumber(value, path);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) {
    return fail("range", path, `expected an integer in 0..${String(max)}`);
  }
  return noNegativeZero(n);
}

/** A signed integer tick with `|tick| <= MAX_UINT32`. */
function signedTick(value: unknown, path: string): number {
  const n = finiteNumber(value, path);
  if (!Number.isSafeInteger(n)) return fail("counter", path, "not an integer");
  if (Math.abs(n) > MAX_UINT32) {
    return fail("magnitude", path, "exceeds the signed tick domain");
  }
  return noNegativeZero(n);
}

/** An array of exactly `TRACKING_SAMPLES` elements, each parsed once. */
function parseSamples<T>(
  value: unknown,
  path: string,
  parseOne: (element: unknown, at: string) => T,
): [T, T, T, T] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length !== TRACKING_SAMPLES) {
    return fail("type", path, "expected exactly four samples");
  }
  const at = (i: number): string => `${path}[${String(i)}]`;
  return [
    parseOne(source[0], at(0)),
    parseOne(source[1], at(1)),
    parseOne(source[2], at(2)),
    parseOne(source[3], at(3)),
  ];
}

function parseSaved(
  value: unknown,
  path: string,
): SavedConditionSnapshot | null {
  if (value === null) return null;
  const o = asObject(value, path, [
    "behaviour",
    "targetId",
    "desiredRange",
    "desiredSpeed",
    "destination",
  ]);
  return {
    behaviour: vocabulary(
      read(o, "behaviour"),
      `${path}.behaviour`,
      BEHAVIOUR_IDS,
    ) as BehaviourId,
    targetId: uint32(read(o, "targetId"), `${path}.targetId`, "counter"),
    desiredRange: nonNegativeNumber(
      read(o, "desiredRange"),
      `${path}.desiredRange`,
    ),
    desiredSpeed: nonNegativeNumber(
      read(o, "desiredSpeed"),
      `${path}.desiredSpeed`,
    ),
    destination: parseVector(read(o, "destination"), `${path}.destination`),
  };
}

/**
 * The steering record. `trackingCount` is 0 or 4; with 4 the ticks must strictly
 * decrease (so `calculateTrackingCurve` never divides by zero), and with 0 every
 * tick and position must be zero, the canonical form `snapshotWorld` writes. A
 * state outside that is refused, never repaired.
 */
function parseSteer(value: unknown, path: string): SteerSnapshot {
  const o = asObject(value, path, [
    "flightRoll",
    "flightPitch",
    "stickRoll",
    "stickPitch",
    "accuracy",
    "frustration",
    "successFactor",
    "pitchingOver",
    "jink",
    "proximityAlert",
    "escortSlot",
    "trackingCount",
    "trackingTicks",
    "trackingPositions",
    "saved",
    "entryPending",
  ]);
  const flightRoll = symmetricNumber(
    read(o, "flightRoll"),
    `${path}.flightRoll`,
    MAX_STEER_RATE,
  );
  const flightPitch = symmetricNumber(
    read(o, "flightPitch"),
    `${path}.flightPitch`,
    MAX_STEER_RATE,
  );
  const stickRoll = symmetricNumber(
    read(o, "stickRoll"),
    `${path}.stickRoll`,
    MAX_STEER_RATE,
  );
  const stickPitch = symmetricNumber(
    read(o, "stickPitch"),
    `${path}.stickPitch`,
    MAX_STEER_RATE,
  );
  const accuracy = parseAccuracy(read(o, "accuracy"), `${path}.accuracy`);
  const frustration = limitedNumber(
    read(o, "frustration"),
    `${path}.frustration`,
    MAX_FRUSTRATION,
  );
  const successFactor = boundedNumber(
    read(o, "successFactor"),
    `${path}.successFactor`,
  );
  const pitchingOver = flag(read(o, "pitchingOver"), `${path}.pitchingOver`);
  const jink = parseVector(read(o, "jink"), `${path}.jink`);
  const proximityAlert = uint32(
    read(o, "proximityAlert"),
    `${path}.proximityAlert`,
    "counter",
  );
  const escortSlot = boundedInteger(
    read(o, "escortSlot"),
    `${path}.escortSlot`,
    MAX_ESCORT_SLOT,
  );
  const trackingCount = boundedInteger(
    read(o, "trackingCount"),
    `${path}.trackingCount`,
    TRACKING_SAMPLES,
  );
  if (trackingCount !== 0 && trackingCount !== TRACKING_SAMPLES) {
    fail("range", `${path}.trackingCount`, "expected 0 or 4");
  }
  const trackingTicks = parseSamples(
    read(o, "trackingTicks"),
    `${path}.trackingTicks`,
    signedTick,
  );
  const trackingPositions = parseSamples(
    read(o, "trackingPositions"),
    `${path}.trackingPositions`,
    parseVector,
  );
  if (trackingCount === TRACKING_SAMPLES) {
    const [a, b, c, d] = trackingTicks;
    if (!(a > b && b > c && c > d)) {
      fail("range", `${path}.trackingTicks`, "not strictly decreasing");
    }
  } else if (
    trackingTicks.some((tick) => tick !== 0) ||
    trackingPositions.some((p) => p.x !== 0 || p.y !== 0 || p.z !== 0)
  ) {
    fail("range", `${path}.trackingCount`, "stale samples at count 0");
  }
  const saved = parseSaved(read(o, "saved"), `${path}.saved`);
  const entryPending = flag(read(o, "entryPending"), `${path}.entryPending`);
  return {
    flightRoll,
    flightPitch,
    stickRoll,
    stickPitch,
    accuracy,
    frustration,
    successFactor,
    pitchingOver,
    jink,
    proximityAlert,
    escortSlot,
    trackingCount,
    trackingTicks,
    trackingPositions,
    saved,
    entryPending,
  };
}

/** A velocity: finite components of magnitude at most `MAX_ENTITY_VELOCITY`. */
function parseVelocity(value: unknown, path: string): VectorSnapshot {
  const o = asObject(value, path, ["x", "y", "z"]);
  const component = (key: "x" | "y" | "z"): number => {
    const n = finiteNumber(read(o, key), `${path}.${key}`);
    if (Math.abs(n) > MAX_ENTITY_VELOCITY) {
      return fail("magnitude", `${path}.${key}`, "exceeds its limit");
    }
    return noNegativeZero(n);
  };
  return { x: component("x"), y: component("y"), z: component("z") };
}

function parseWeapon(value: unknown, path: string): WeaponSnapshot {
  const o = asObject(value, path, [
    "temperature",
    "lastShotTick",
    "missedShots",
    "aftTemperature",
    "portTemperature",
    "starboardTemperature",
    "loadedFacing",
  ]);
  // The loaded facing (plan 23.1-04, a D-08 widen-only amendment inside
  // version 5): optional, absent meaning "fore", else one of the four facings
  // (T-23.1-08).
  const loaded = read(o, "loadedFacing");
  return {
    ...(loaded === undefined
      ? {}
      : {
          loadedFacing: isFacing(loaded)
            ? loaded
            : fail("vocabulary", `${path}.loadedFacing`, "not a known name"),
        }),
    temperature: limitedNumber(
      read(o, "temperature"),
      `${path}.temperature`,
      MAX_WEAPON_TEMPERATURE,
    ),
    lastShotTick: uint32(
      read(o, "lastShotTick"),
      `${path}.lastShotTick`,
      "counter",
    ),
    missedShots: uint32(
      read(o, "missedShots"),
      `${path}.missedShots`,
      "counter",
    ),
    aftTemperature: limitedNumber(
      read(o, "aftTemperature"),
      `${path}.aftTemperature`,
      MAX_WEAPON_TEMPERATURE,
    ),
    portTemperature: limitedNumber(
      read(o, "portTemperature"),
      `${path}.portTemperature`,
      MAX_WEAPON_TEMPERATURE,
    ),
    starboardTemperature: limitedNumber(
      read(o, "starboardTemperature"),
      `${path}.starboardTemperature`,
      MAX_WEAPON_TEMPERATURE,
    ),
  };
}

/** One facing's weapon type: null (the record's) or an `EQ_WEAPON_*` key. */
function parseWeaponType(value: unknown, path: string): string | null {
  if (value === null) return null;
  return patternString(
    value,
    path,
    MAX_WEAPON_TYPE_LENGTH,
    WEAPON_TYPE_PATTERN,
  );
}

function parseWeaponTypes(value: unknown, path: string): WeaponTypesSnapshot {
  const o = asObject(value, path, ["fore", "aft", "port", "starboard"]);
  return {
    fore: parseWeaponType(read(o, "fore"), `${path}.fore`),
    aft: parseWeaponType(read(o, "aft"), `${path}.aft`),
    port: parseWeaponType(read(o, "port"), `${path}.port`),
    starboard: parseWeaponType(read(o, "starboard"), `${path}.starboard`),
  };
}

function parseStaticHealth(value: unknown, path: string): StaticHealthSnapshot {
  const o = asObject(value, path, ["station", "witchpoint", "navBuoy"]);
  return {
    station: limitedNumber(
      read(o, "station"),
      `${path}.station`,
      STATION_MAX_ENERGY,
    ),
    witchpoint: limitedNumber(
      read(o, "witchpoint"),
      `${path}.witchpoint`,
      BUOY_MAX_ENERGY,
    ),
    navBuoy: limitedNumber(
      read(o, "navBuoy"),
      `${path}.navBuoy`,
      BUOY_MAX_ENERGY,
    ),
  };
}

/** A buoy offset: finite components of magnitude at most `MAX_BUOY_OFFSET`. */
function parseBuoyOffset(value: unknown, path: string): VectorSnapshot {
  const o = asObject(value, path, ["x", "y", "z"]);
  return {
    x: symmetricNumber(read(o, "x"), `${path}.x`, MAX_BUOY_OFFSET),
    y: symmetricNumber(read(o, "y"), `${path}.y`, MAX_BUOY_OFFSET),
    z: symmetricNumber(read(o, "z"), `${path}.z`, MAX_BUOY_OFFSET),
  };
}

/**
 * One buoy (PD-01, PD-02, T-18-39, T-18-51): the offset within
 * `MAX_BUOY_OFFSET`, the velocity within `MAX_ENTITY_VELOCITY`, the subentity
 * energy in `0..BUOY_SUBENTITY_MAX_ENERGY` and a boolean routing flag that is
 * never set on a detached subentity (energy 0), because Oolite clears it when
 * the subentity dies (`ShipEntity.m:8187-8188`).
 */
function parseBuoy(value: unknown, path: string): BuoyStateSnapshot {
  const o = asObject(value, path, [
    "offset",
    "velocity",
    "subentityEnergy",
    "subentityTakingDamage",
  ]);
  const offset = parseBuoyOffset(read(o, "offset"), `${path}.offset`);
  const velocity = parseVelocity(read(o, "velocity"), `${path}.velocity`);
  const subentityEnergy = limitedNumber(
    read(o, "subentityEnergy"),
    `${path}.subentityEnergy`,
    BUOY_SUBENTITY_MAX_ENERGY,
  );
  const subentityTakingDamage = flag(
    read(o, "subentityTakingDamage"),
    `${path}.subentityTakingDamage`,
  );
  if (subentityTakingDamage && subentityEnergy === 0) {
    fail(
      "range",
      `${path}.subentityTakingDamage`,
      "set on a detached subentity",
    );
  }
  return { offset, velocity, subentityEnergy, subentityTakingDamage };
}

function parseBuoys(value: unknown, path: string): BuoyStatesSnapshot {
  const o = asObject(value, path, ["witchpoint", "navBuoy"]);
  return {
    witchpoint: parseBuoy(read(o, "witchpoint"), `${path}.witchpoint`),
    navBuoy: parseBuoy(read(o, "navBuoy"), `${path}.navBuoy`),
  };
}

/** Fail at the first problem with a world-level id list. */
function parseIdList(
  value: unknown,
  path: string,
  min: number,
  maxLength: number,
): number[] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > maxLength) {
    fail("range", path, `more than ${String(maxLength)} ids`);
  }
  const out: number[] = [];
  let previous = min - 1;
  for (let i = 0; i < source.length; i += 1) {
    const at = `${path}[${String(i)}]`;
    const n = finiteNumber(source[i], at);
    if (!Number.isSafeInteger(n) || n < min || n > MAX_UINT32) {
      fail("entity-id", at, "not an entity id in range");
    }
    if (n <= previous) fail("entity-order", at, "not strictly ascending");
    previous = n;
    out.push(noNegativeZero(n));
  }
  return out;
}

/**
 * `World.station` (FOUND-20, plan 21-06): alert 0 to 3, launched, ascending
 * marks; the optional launch block (plan 23-18, a widening of the v5 shape) a
 * uint32 tick, absent meaning none. Plan 25-12's optional fields widen it
 * again, each absent meaning none: `target` an id from the player's up,
 * `distress` all three of aggressor, sender (ids from the player's up) and a
 * uint32 tick, `wakeAt` a uint32 tick, `pending` a list of queued launches,
 * each as `parseStationPendingEntry` reads it, at most `MAX_STATION_PENDING`
 * police, defence and patrol launches and `MAX_STATION_TRAFFIC_PENDING`
 * traffic launches (widened by plan 26-07); an empty `pending` reads as
 * absent. Plan 34-04's `ecmDueTick` is a uint32 tick, absent meaning none.
 */
function parseStation(value: unknown, path: string): StationSnapshot {
  const o = asObject(value, path, [
    "alert",
    "launched",
    "marks",
    "launchBlockedUntil",
    "target",
    "distress",
    "wakeAt",
    "pending",
    "ecmDueTick",
  ]);
  const block = read(o, "launchBlockedUntil");
  return {
    ...parseStationLaw(o, path),
    ...(block === undefined
      ? {}
      : {
          launchBlockedUntil: integerIn(
            block,
            `${path}.launchBlockedUntil`,
            0,
            MAX_UINT32,
          ),
        }),
    alert: integerIn(read(o, "alert"), `${path}.alert`, 0, STATION_ALERT_RED),
    launched: integerIn(
      read(o, "launched"),
      `${path}.launched`,
      0,
      MAX_STATION_LAUNCHED,
    ),
    marks: parseIdList(
      read(o, "marks"),
      `${path}.marks`,
      PLAYER_ID,
      MAX_STATION_MARKS,
    ),
  };
}

/** The optional station fields (plans 25-12 and 34-04) of the object `o` at `path`. */
function parseStationLaw(
  o: Record<string, unknown>,
  path: string,
): StationLawSnapshot {
  const target = read(o, "target");
  const distress = read(o, "distress");
  const wakeAt = read(o, "wakeAt");
  const pending = read(o, "pending");
  const ecmDueTick = read(o, "ecmDueTick");
  const queue =
    pending === undefined
      ? undefined
      : parseStationPending(pending, `${path}.pending`);
  return {
    ...(target === undefined
      ? {}
      : {
          target: integerIn(target, `${path}.target`, PLAYER_ID, MAX_UINT32),
        }),
    ...(distress === undefined
      ? {}
      : { distress: parseStationDistress(distress, `${path}.distress`) }),
    ...(wakeAt === undefined
      ? {}
      : { wakeAt: integerIn(wakeAt, `${path}.wakeAt`, 0, MAX_UINT32) }),
    ...(queue === undefined || queue.length === 0 ? {} : { pending: queue }),
    ...(ecmDueTick === undefined
      ? {}
      : {
          ecmDueTick: integerIn(
            ecmDueTick,
            `${path}.ecmDueTick`,
            0,
            MAX_UINT32,
          ),
        }),
  };
}

function parseStationDistress(
  value: unknown,
  path: string,
): NonNullable<StationSnapshot["distress"]> {
  const o = asObject(value, path, ["aggressor", "sender", "tick"]);
  return {
    aggressor: integerIn(
      read(o, "aggressor"),
      `${path}.aggressor`,
      PLAYER_ID,
      MAX_UINT32,
    ),
    sender: integerIn(
      read(o, "sender"),
      `${path}.sender`,
      PLAYER_ID,
      MAX_UINT32,
    ),
    tick: integerIn(read(o, "tick"), `${path}.tick`, 0, MAX_UINT32),
  };
}

function parseStationPending(
  value: unknown,
  path: string,
): NonNullable<StationSnapshot["pending"]> {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > MAX_STATION_PENDING + MAX_STATION_TRAFFIC_PENDING) {
    fail("range", path, "more launches than the two bounds allow");
  }
  let traffic = 0;
  let others = 0;
  return source.map((item, i) => {
    const entry = parseStationPendingEntry(item, `${path}[${String(i)}]`);
    if (entry.kind === "traffic") {
      traffic += 1;
      if (traffic > MAX_STATION_TRAFFIC_PENDING) {
        fail(
          "range",
          path,
          `more than ${String(MAX_STATION_TRAFFIC_PENDING)} traffic launches`,
        );
      }
    } else {
      others += 1;
      if (others > MAX_STATION_PENDING) {
        fail(
          "range",
          path,
          `more than ${String(MAX_STATION_PENDING)} police, defence and patrol launches`,
        );
      }
    }
    return entry;
  });
}

/**
 * One queued launch at `at`: its kind first (a known name), then exactly the
 * keys of that kind. A police or defence launch: a known role and a target id
 * from the player's up. A patrol launch: a known role, no target. A traffic
 * launch (plan 26-07): a uint32 roll, a gate index below `REPOP_GATE_COUNT`, a
 * member 0 to `MAX_ESCORTS` and, when present, a group id in
 * `FIRST_DYNAMIC_ID..MAX_UINT32` or `NO_ENTITY`, the group of an escort its
 * mother released by abandoning her ship (Phase 32, widen-only inside
 * version 6).
 */
function parseStationPendingEntry(
  item: unknown,
  at: string,
): StationPendingSnapshot {
  const kind = vocabulary(
    read(asObject(item, at, undefined), "kind"),
    `${at}.kind`,
    STATION_PENDING_KINDS,
  ) as StationPendingKind;
  switch (kind) {
    case "police":
    case "defence": {
      const o = asObject(item, at, ["kind", "role", "target"]);
      return {
        kind,
        role: pendingRole(o, at),
        target: integerIn(
          read(o, "target"),
          `${at}.target`,
          PLAYER_ID,
          MAX_UINT32,
        ),
      };
    }
    case "patrol": {
      const o = asObject(item, at, ["kind", "role"]);
      return { kind, role: pendingRole(o, at) };
    }
    case "traffic": {
      const o = asObject(item, at, ["kind", "roll", "gate", "member", "group"]);
      const group = read(o, "group");
      return {
        kind,
        roll: integerIn(read(o, "roll"), `${at}.roll`, 0, MAX_UINT32),
        gate: integerIn(read(o, "gate"), `${at}.gate`, 0, REPOP_GATE_COUNT - 1),
        member: integerIn(read(o, "member"), `${at}.member`, 0, MAX_ESCORTS),
        ...(group === undefined
          ? {}
          : {
              group:
                group === NO_ENTITY
                  ? NO_ENTITY
                  : integerIn(
                      group,
                      `${at}.group`,
                      FIRST_DYNAMIC_ID,
                      MAX_UINT32,
                    ),
            }),
      };
    }
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

/** The known role of the queued launch `o` at `at`. */
function pendingRole(
  o: Record<string, unknown>,
  at: string,
): StationPendingRole {
  return vocabulary(
    read(o, "role"),
    `${at}.role`,
    STATION_PENDING_ROLES,
  ) as StationPendingRole;
}

/** The optional station fields for the snapshot, each omitted when absent. */
function snapshotStationLaw(station: StationRecord): StationLawSnapshot {
  const { target, distress, wakeAt, pending, ecmDueTick } = station;
  return {
    ...(target === undefined ? {} : { target: noNegativeZero(target) }),
    ...(distress === undefined
      ? {}
      : {
          distress: {
            aggressor: noNegativeZero(distress.aggressor),
            sender: noNegativeZero(distress.sender),
            tick: noNegativeZero(distress.tick),
          },
        }),
    ...(wakeAt === undefined ? {} : { wakeAt: noNegativeZero(wakeAt) }),
    ...(pending === undefined || pending.length === 0
      ? {}
      : {
          pending: pending.map(snapshotPendingEntry),
        }),
    ...(ecmDueTick === undefined
      ? {}
      : { ecmDueTick: noNegativeZero(ecmDueTick) }),
  };
}

/** One queued launch for the snapshot: exactly the keys of its kind, the group only when present. */
function snapshotPendingEntry(entry: StationPending): StationPendingSnapshot {
  switch (entry.kind) {
    case "police":
    case "defence":
      return {
        kind: entry.kind,
        role: entry.role,
        target: noNegativeZero(entry.target),
      };
    case "patrol":
      return { kind: entry.kind, role: entry.role };
    case "traffic":
      return {
        kind: entry.kind,
        roll: noNegativeZero(entry.roll),
        gate: noNegativeZero(entry.gate),
        member: noNegativeZero(entry.member),
        ...(entry.group === undefined
          ? {}
          : { group: noNegativeZero(entry.group) }),
      };
    default: {
      const exhaustive: never = entry;
      return exhaustive;
    }
  }
}

/**
 * `World.groups`: ascending unique group ids, each with a dynamic leader id
 * and an optional member order (plan 23.1-23, widen-only: a snapshot without
 * the key parses as before). The main station's group (plan 25-12) is the one
 * static id: `{ id: 3, leader: 3 }`, always first by the ascending rule; id 3
 * with another leader, and a dynamic group led by 3, are refused. A
 * cross-reference disagreement between the order and the entities is the
 * sanitiser's repair, not a parse failure.
 */
function parseGroups(value: unknown, path: string): GroupSnapshot[] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > MAX_WORLD_GROUPS) {
    fail("range", path, `more than ${String(MAX_WORLD_GROUPS)} groups`);
  }
  const out: GroupSnapshot[] = [];
  let previous = STATION_GROUP_ID - 1;
  for (let i = 0; i < source.length; i += 1) {
    const at = `${path}[${String(i)}]`;
    const o = asObject(source[i], at, [
      "id",
      "leader",
      "memberOrder",
      "addedAsGroup",
    ]);
    const id = groupRecordId(read(o, "id"), `${at}.id`);
    if (id <= previous) {
      fail("entity-order", `${at}.id`, "not strictly ascending");
    }
    previous = id;
    const leader = groupRecordId(read(o, "leader"), `${at}.leader`);
    if ((id === STATION_GROUP_ID) !== (leader === STATION_GROUP_ID)) {
      fail("range", `${at}.leader`, "the station leads exactly group 3");
    }
    const order = read(o, "memberOrder");
    const mark = parseAddedAsGroup(
      read(o, "addedAsGroup"),
      id,
      `${at}.addedAsGroup`,
    );
    out.push({
      id,
      leader,
      ...(order === undefined
        ? {}
        : { memberOrder: parseMemberOrder(order, `${at}.memberOrder`) }),
      ...(mark ? { addedAsGroup: true } : {}),
    });
  }
  return out;
}

/**
 * A group record's `addedAsGroup` mark (plan 25-12): absent, or `true` on a
 * dynamic group. Any other value is refused as a type error; the mark on the
 * main station's group, which `system.addGroup` never makes, as out of range.
 */
function parseAddedAsGroup(value: unknown, id: number, path: string): boolean {
  if (value === undefined) return false;
  if (value !== true) return fail("type", path, "expected true");
  if (id === STATION_GROUP_ID) {
    return fail("range", path, "the station's group is not added as a group");
  }
  return true;
}

/** A group record's id or leader: the station's group id 3 or a dynamic id. */
function groupRecordId(value: unknown, path: string): number {
  if (value === STATION_GROUP_ID) return STATION_GROUP_ID;
  return integerIn(value, path, FIRST_DYNAMIC_ID, MAX_UINT32);
}

/**
 * A group's member order: an array of at most `MAX_ENTITIES` dynamic entity
 * ids (a group holds at most every entity), each from `FIRST_DYNAMIC_ID` to
 * `MAX_UINT32`, with no repeat; any order.
 */
function parseMemberOrder(value: unknown, path: string): number[] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > MAX_ENTITIES) {
    fail("range", path, `more than ${String(MAX_ENTITIES)} ids`);
  }
  const seen = new Set<number>();
  const out: number[] = [];
  for (let i = 0; i < source.length; i += 1) {
    const at = `${path}[${String(i)}]`;
    const n = finiteNumber(source[i], at);
    if (!Number.isSafeInteger(n) || n < FIRST_DYNAMIC_ID || n > MAX_UINT32) {
      fail("entity-id", at, "not an entity id in range");
    }
    if (seen.has(n)) fail("entity-id", at, "repeated id");
    seen.add(n);
    out.push(noNegativeZero(n));
  }
  return out;
}

/** One blast for the snapshot, a deep copy. */
function snapshotEcmBlast(blast: EcmBlast): EcmBlastSnapshot {
  const { x, y, z } = blast.position;
  return {
    ownerId: blast.ownerId,
    position: {
      x: noNegativeZero(x),
      y: noNegativeZero(y),
      z: noNegativeZero(z),
    },
    startTick: noNegativeZero(blast.startTick),
    pulsesLeft: blast.pulsesLeft,
  };
}

/**
 * `World.ecmBlasts` (FOUND-23, plan 34-04): at most `MAX_ECM_BLASTS` blasts in
 * the order they were fired, the length checked before any entry is read. The
 * owner is the main station or an id from the player's up below `nextId`, the
 * snapshot's own id counter; it need not name a live entity. No owner starts
 * two blasts in one tick.
 */
function parseEcmBlasts(
  value: unknown,
  path: string,
  nextId: number,
): EcmBlastSnapshot[] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > MAX_ECM_BLASTS) {
    fail("range", path, `more than ${String(MAX_ECM_BLASTS)} blasts`);
  }
  const started = new Set<string>();
  const out: EcmBlastSnapshot[] = [];
  for (let i = 0; i < source.length; i += 1) {
    const at = `${path}[${String(i)}]`;
    const o = asObject(source[i], at, [
      "ownerId",
      "position",
      "startTick",
      "pulsesLeft",
    ]);
    const ownerId = ecmBlastOwner(read(o, "ownerId"), `${at}.ownerId`, nextId);
    const position = parseVector(read(o, "position"), `${at}.position`);
    const startTick = uint32(
      read(o, "startTick"),
      `${at}.startTick`,
      "counter",
    );
    const pulsesLeft = integerIn(
      read(o, "pulsesLeft"),
      `${at}.pulsesLeft`,
      1,
      ECM_BLAST_PULSES,
    );
    const start = `${String(ownerId)}:${String(startTick)}`;
    if (started.has(start)) {
      fail("entity-id", at, "a second blast of one owner and start tick");
    }
    started.add(start);
    out.push({ ownerId, position, startTick, pulsesLeft });
  }
  return out;
}

/** The owner of a blast: the main station, or an issued id from the player's up. */
function ecmBlastOwner(value: unknown, path: string, nextId: number): number {
  const n = finiteNumber(value, path);
  if (n === MAIN_STATION_ID) return n;
  if (
    !Number.isSafeInteger(n) ||
    n < PLAYER_ID ||
    n > MAX_UINT32 ||
    n >= nextId
  ) {
    return fail("entity-id", path, "neither the station nor an issued id");
  }
  return n;
}

/**
 * The target and the owner of a missile (AI-06, plan 35-14), by the rule of
 * `ecmBlastOwner`: nobody, the main station or an issued id from the player's
 * up, which need not name a live entity; the target may also be a buoy. A
 * missile steers by its target and answers to its owner, and an id that nobody
 * had yet would name a later ship. No other kind is checked. No player save
 * holds a world, so no saved game is refused.
 */
function missileIds(
  entity: EntitySnapshot,
  path: string,
  nextId: number,
): void {
  if (entity.kind !== "missile") return;
  const { nav, ownerId } = entity;
  const issued = (id: number): boolean =>
    id === NO_ENTITY || (id >= PLAYER_ID && id < nextId);
  if (
    !issued(nav.targetId) &&
    !STATIC_TARGETS.some((body) => body.id === nav.targetId)
  ) {
    fail("entity-id", `${path}.nav.targetId`, "neither a target nor issued");
  }
  if (!issued(ownerId) && ownerId !== MAIN_STATION_ID) {
    fail("entity-id", `${path}.ownerId`, "neither the station nor issued");
  }
}

/** `World.populator`: two uint32 clock leaves. */
function parsePopulator(value: unknown, path: string): PopulatorSnapshot {
  const o = asObject(value, path, ["nextTick", "rolls"]);
  return {
    nextTick: uint32(read(o, "nextTick"), `${path}.nextTick`, "counter"),
    rolls: uint32(read(o, "rolls"), `${path}.rolls`, "counter"),
  };
}

/** A string of at most `max` characters, all in `pattern`'s class (FOUND-20). */
function patternString(
  value: unknown,
  path: string,
  max: number,
  pattern: RegExp,
): string {
  if (typeof value !== "string") return fail("type", path, "expected a string");
  if (value.length > max || !pattern.test(value)) {
    return fail("string", path, "not a legal key");
  }
  return value;
}

/** An integer in `min..max`; a non-integer or an out-of-range value is `range`. */
function integerIn(
  value: unknown,
  path: string,
  min: number,
  max: number,
): number {
  const n = finiteNumber(value, path);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    return fail(
      "range",
      path,
      `expected an integer in ${String(min)}..${String(max)}`,
    );
  }
  return noNegativeZero(n);
}

/** The group's founding leader: 0 (none), the station's group 3 or a dynamic entity id. */
function parseGroupId(value: unknown, path: string): EntityId {
  const n = finiteNumber(value, path);
  if (n === 0) return 0;
  if (n === STATION_GROUP_ID) return STATION_GROUP_ID;
  if (!Number.isSafeInteger(n) || n < FIRST_DYNAMIC_ID || n > MAX_UINT32) {
    return fail("entity-id", path, "not 0 or a dynamic entity id");
  }
  return n;
}

/**
 * The scooped pods (plan 24-06): an array of at most `max` pods, each a
 * non-empty commodity key and an integer amount of 1 to `MAX_POD_AMOUNT`.
 */
function parseScooped(
  value: unknown,
  path: string,
  max: number,
): HoldPodSnapshot[] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > max) fail("range", path, `more than ${String(max)} pods`);
  return Array.from(source, (element, i) => {
    const at = `${path}[${String(i)}]`;
    const o = asObject(element, at, ["commodity", "amount", "crew"]);
    const commodity = patternString(
      read(o, "commodity"),
      `${at}.commodity`,
      MAX_COMMODITY_KEY_LENGTH,
      COMMODITY_KEY_PATTERN,
    );
    if (commodity.length === 0) fail("string", `${at}.commodity`, "is empty");
    const amount = integerIn(
      read(o, "amount"),
      `${at}.amount`,
      1,
      MAX_POD_AMOUNT,
    );
    // The crew of a scooped capsule (FOUND-21): optional, absent for none.
    const crewValue = read(o, "crew");
    return crewValue === undefined
      ? { commodity, amount }
      : { commodity, amount, crew: parseCrew(crewValue, `${at}.crew`) };
  });
}

/**
 * A crew record (`isCrewRecord` in `./crew.ts`): exactly its four keys, a seed
 * of six integers in `0..MAX_CREW_SEED_BYTE`, an origin system and a legal
 * status that are integers within `MAX_SYSTEM_INDEX` and
 * `MAX_CREW_LEGAL_STATUS`, and an insurance of `CREW_INSURANCE_VALUES` (plan
 * 32-02, T-32-04).
 */
function parseCrew(value: unknown, path: string): CrewSnapshot {
  const o = asObject(value, path, [
    "seed",
    "originSystem",
    "legalStatus",
    "insuranceCredits",
  ]);
  const seedValue = read(o, "seed");
  if (!Array.isArray(seedValue)) {
    return fail("type", `${path}.seed`, "expected an array");
  }
  const source = seedValue as readonly unknown[];
  if (source.length !== SEED_BYTES) {
    fail("range", `${path}.seed`, `expected ${String(SEED_BYTES)} bytes`);
  }
  const byte = (i: number): number =>
    boundedInteger(source[i], `${path}.seed[${String(i)}]`, MAX_CREW_SEED_BYTE);
  return {
    seed: [byte(0), byte(1), byte(2), byte(3), byte(4), byte(5)],
    originSystem: boundedInteger(
      read(o, "originSystem"),
      `${path}.originSystem`,
      MAX_SYSTEM_INDEX,
    ),
    legalStatus: boundedInteger(
      read(o, "legalStatus"),
      `${path}.legalStatus`,
      MAX_CREW_LEGAL_STATUS,
    ),
    insuranceCredits: crewInsurance(
      read(o, "insuranceCredits"),
      `${path}.insuranceCredits`,
    ),
  };
}

/** A crew insurance: one of `CREW_INSURANCE_VALUES` (T-32-04). */
function crewInsurance(value: unknown, path: string): number {
  const n = finiteNumber(value, path);
  if (!CREW_INSURANCE_VALUES.includes(n)) {
    return fail(
      "range",
      path,
      `expected one of ${CREW_INSURANCE_VALUES.join(", ")}`,
    );
  }
  return noNegativeZero(n);
}

/**
 * A missile load (FOUND-23, D-10; T-34-04, T-34-05): an array of at most
 * `MAX_ENTITY_MISSILES` entries, the length refused before any entry is read,
 * each entry one of `MISSILE_KEYS`. The order is kept.
 */
function parseMissiles(value: unknown, path: string): MissileKey[] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > MAX_ENTITY_MISSILES) {
    fail("range", path, `more than ${String(MAX_ENTITY_MISSILES)} missiles`);
  }
  return Array.from(source, (element, i) =>
    isMissileKey(element)
      ? element
      : fail("range", `${path}[${String(i)}]`, "unknown missile key"),
  );
}

/** The ticks of the queued dumps: at most `MAX_NPC_DUMP_QUEUE`, ascending. */
function parseDumpDue(value: unknown, path: string): number[] {
  if (!Array.isArray(value)) return fail("type", path, "expected an array");
  const source = value as readonly unknown[];
  if (source.length > MAX_NPC_DUMP_QUEUE) {
    fail("range", path, `more than ${String(MAX_NPC_DUMP_QUEUE)} ticks`);
  }
  let previous = 0;
  return Array.from(source, (element, i) => {
    const at = `${path}[${String(i)}]`;
    const due = uint32(element, at, "counter");
    if (due < previous) fail("range", at, "is before the tick in front of it");
    previous = due;
    return due;
  });
}

function parseEntity(value: unknown, path: string): EntitySnapshot {
  const o = asObject(value, path, [
    "id",
    "kind",
    "position",
    "orientation",
    "radius",
    "speed",
    "scanClass",
    "specKey",
    "ownerId",
    "spawnTick",
    "rng",
    "nav",
    "ai",
    "repairs",
    "energy",
    "maxEnergy",
    "energyRechargeRate",
    "steer",
    "velocity",
    "weapon",
    "cargo",
    "bounty",
    "role",
    "groupId",
    "cargoKind",
    "podCommodity",
    "podAmount",
    "fuel",
    "homeSystem",
    "destinationSystem",
    "hasInjectors",
    "fuelAccumulator",
    "weaponTypes",
    "markedForFines",
    "odometer",
    "holdScooped",
    "holdDumped",
    "dumpDue",
    "lastDumpTick",
    "lightsActive",
    "temperature",
    "heatInsulation",
    "crew",
    "hulk",
    "selfDestructTick",
    "escapePodsLaunched",
    "missiles",
    "nextMissileTick",
    "hasEcm",
  ]);
  const id = read(o, "id");
  if (
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    id < FIRST_DYNAMIC_ID ||
    id > MAX_UINT32
  ) {
    return fail("entity-id", `${path}.id`, "not a dynamic entity id");
  }
  const kind = vocabulary(
    read(o, "kind"),
    `${path}.kind`,
    ENTITY_KINDS,
  ) as EntityKind;
  const position = parseVector(read(o, "position"), `${path}.position`);
  const orientation = parseQuaternion(
    read(o, "orientation"),
    `${path}.orientation`,
  );
  const radius = parseRadius(read(o, "radius"), `${path}.radius`);
  const speed = nonNegativeNumber(read(o, "speed"), `${path}.speed`);
  const scanClass = vocabulary(
    read(o, "scanClass"),
    `${path}.scanClass`,
    SCAN_CLASSES,
  ) as ScanClass;
  const specKey = legalString(read(o, "specKey"), `${path}.specKey`);
  if (specKey.length === 0) fail("string", `${path}.specKey`, "is empty");
  const ownerId = uint32(read(o, "ownerId"), `${path}.ownerId`, "counter");
  const spawnTick = uint32(
    read(o, "spawnTick"),
    `${path}.spawnTick`,
    "counter",
  );
  const rng = parseStreams(read(o, "rng"), `${path}.rng`);
  const nav = parseNav(read(o, "nav"), `${path}.nav`);
  const ai = parseAi(read(o, "ai"), `${path}.ai`);
  const repairs = uint32(read(o, "repairs"), `${path}.repairs`, "counter");
  const maxEnergy = limitedNumber(
    read(o, "maxEnergy"),
    `${path}.maxEnergy`,
    MAX_ENTITY_ENERGY,
  );
  const energy = limitedNumber(read(o, "energy"), `${path}.energy`, maxEnergy);
  const energyRechargeRate = limitedNumber(
    read(o, "energyRechargeRate"),
    `${path}.energyRechargeRate`,
    MAX_ENERGY_RECHARGE_RATE,
  );
  const steer = parseSteer(read(o, "steer"), `${path}.steer`);
  const velocity = parseVelocity(read(o, "velocity"), `${path}.velocity`);
  const weapon = parseWeapon(read(o, "weapon"), `${path}.weapon`);
  const cargo = uint32(read(o, "cargo"), `${path}.cargo`, "counter");
  if (cargo > MAX_ENTITY_CARGO) {
    fail("magnitude", `${path}.cargo`, "exceeds its limit");
  }
  const bounty = boundedInteger(
    read(o, "bounty"),
    `${path}.bounty`,
    MAX_BOUNTY,
  );
  const role = patternString(
    read(o, "role"),
    `${path}.role`,
    MAX_ROLE_LENGTH,
    ROLE_PATTERN,
  );
  const groupId = parseGroupId(read(o, "groupId"), `${path}.groupId`);
  const cargoKind = boundedInteger(
    read(o, "cargoKind"),
    `${path}.cargoKind`,
    CARGO_KINDS.length - 1,
  );
  const podCommodity = patternString(
    read(o, "podCommodity"),
    `${path}.podCommodity`,
    MAX_COMMODITY_KEY_LENGTH,
    COMMODITY_KEY_PATTERN,
  );
  const podAmount = boundedInteger(
    read(o, "podAmount"),
    `${path}.podAmount`,
    MAX_POD_AMOUNT,
  );
  const fuel = boundedInteger(read(o, "fuel"), `${path}.fuel`, MAX_SHIP_FUEL);
  const homeSystem = integerIn(
    read(o, "homeSystem"),
    `${path}.homeSystem`,
    NO_SYSTEM_INDEX,
    MAX_SYSTEM_INDEX,
  );
  const destinationSystem = integerIn(
    read(o, "destinationSystem"),
    `${path}.destinationSystem`,
    NO_SYSTEM_INDEX,
    MAX_SYSTEM_INDEX,
  );
  // The injectors and the per-ship accumulator (D-07, version 6): always present.
  const hasInjectors = flag(read(o, "hasInjectors"), `${path}.hasInjectors`);
  const fuelAccumulator = limitedNumber(
    read(o, "fuelAccumulator"),
    `${path}.fuelAccumulator`,
    MAX_FUEL_ACCUMULATOR,
  );
  const weaponTypes = parseWeaponTypes(
    read(o, "weaponTypes"),
    `${path}.weaponTypes`,
  );
  const markedForFines = flag(
    read(o, "markedForFines"),
    `${path}.markedForFines`,
  );
  // The odometer (plan 23.1-08, a D-08 widen-only amendment inside version
  // 5): optional, absent meaning 0, else finite and not negative (T-23.1-15).
  const odometerValue = read(o, "odometer");
  const odometer =
    odometerValue === undefined
      ? 0
      : parseOdometer(odometerValue, `${path}.odometer`);
  // The hold deltas (plan 24-06, a D-08 widen-only amendment inside version
  // 5): optional, absent meaning a hold as it spawned; `cargo` bounds both.
  const dumpedValue = read(o, "holdDumped");
  const holdDumped =
    dumpedValue === undefined
      ? 0
      : boundedInteger(dumpedValue, `${path}.holdDumped`, cargo);
  const scoopedValue = read(o, "holdScooped");
  const holdScooped =
    scoopedValue === undefined
      ? []
      : parseScooped(
          scoopedValue,
          `${path}.holdScooped`,
          MAX_ENTITY_CARGO - (cargo - holdDumped),
        );
  // The dump schedule (plan 24-12, a D-08 widen-only amendment inside version
  // 5): optional, absent meaning a ship that never dumped.
  const dueValue = read(o, "dumpDue");
  const dumpDue =
    dueValue === undefined ? [] : parseDumpDue(dueValue, `${path}.dumpDue`);
  const lastDumpValue = read(o, "lastDumpTick");
  const lastDumpTick =
    lastDumpValue === undefined
      ? undefined
      : uint32(lastDumpValue, `${path}.lastDumpTick`, "counter");
  // The lamps (plan 25-07, a D-08 widen-only amendment inside version 5):
  // optional, absent meaning dark, else a boolean (T-25-17).
  const lightsValue = read(o, "lightsActive");
  const lightsActive =
    lightsValue !== undefined && flag(lightsValue, `${path}.lightsActive`);
  // The v6 fields (FOUND-21): always present.
  const temperature = limitedNumber(
    read(o, "temperature"),
    `${path}.temperature`,
    MAX_SHIP_TEMPERATURE,
  );
  const heatInsulation = finiteNumber(
    read(o, "heatInsulation"),
    `${path}.heatInsulation`,
  );
  if (
    heatInsulation < MIN_HEAT_INSULATION ||
    heatInsulation > MAX_HEAT_INSULATION
  ) {
    fail(
      "range",
      `${path}.heatInsulation`,
      `expected ${String(MIN_HEAT_INSULATION)}..${String(MAX_HEAT_INSULATION)}`,
    );
  }
  const crewValue = read(o, "crew");
  if (crewValue === undefined) fail("type", `${path}.crew`, "is missing");
  const crew = crewValue === null ? null : parseCrew(crewValue, `${path}.crew`);
  // The abandoned-ship state (plan 27-03): the hulk and the pod count always
  // present, the self-destruct tick optional and only on a hulk (T-27-07).
  const hulk = flag(read(o, "hulk"), `${path}.hulk`);
  const tickValue = read(o, "selfDestructTick");
  const selfDestructTick =
    tickValue === undefined
      ? undefined
      : uint32(tickValue, `${path}.selfDestructTick`, "counter");
  if (selfDestructTick !== undefined && !hulk) {
    fail(
      "range",
      `${path}.selfDestructTick`,
      "a self-destruct tick needs a hulk",
    );
  }
  const escapePodsLaunched = boundedInteger(
    read(o, "escapePodsLaunched"),
    `${path}.escapePodsLaunched`,
    MAX_ESCAPE_PODS,
  );
  // The v7 fields (FOUND-23): always present.
  const missiles = parseMissiles(read(o, "missiles"), `${path}.missiles`);
  const nextMissileTick = uint32(
    read(o, "nextMissileTick"),
    `${path}.nextMissileTick`,
    "counter",
  );
  const hasEcm = flag(read(o, "hasEcm"), `${path}.hasEcm`);
  return {
    id,
    kind,
    position,
    orientation,
    radius,
    speed,
    scanClass,
    specKey,
    ownerId,
    spawnTick,
    rng,
    nav,
    ai,
    repairs,
    energy,
    maxEnergy,
    energyRechargeRate,
    steer,
    velocity,
    weapon,
    cargo,
    bounty,
    role,
    groupId,
    cargoKind,
    podCommodity,
    podAmount,
    fuel,
    homeSystem,
    destinationSystem,
    hasInjectors,
    fuelAccumulator,
    weaponTypes,
    markedForFines,
    ...(odometer === 0 ? {} : { odometer }),
    ...(holdScooped.length === 0 ? {} : { holdScooped }),
    ...(holdDumped === 0 ? {} : { holdDumped }),
    ...(dumpDue.length === 0 ? {} : { dumpDue }),
    ...(lastDumpTick === undefined ? {} : { lastDumpTick }),
    ...(lightsActive ? { lightsActive } : {}),
    temperature,
    heatInsulation,
    crew,
    hulk,
    ...(selfDestructTick === undefined ? {} : { selfDestructTick }),
    escapePodsLaunched,
    missiles,
    nextMissileTick,
    hasEcm,
  };
}

/**
 * Validate `input` and return a fresh `WorldSnapshot` that shares no reference
 * with it. Throws a `SnapshotError` whose `reason` names the first violation.
 * Never trusts a prototype: only own properties are read.
 */
export function parseWorldSnapshot(input: unknown): WorldSnapshot {
  const root = asObject(input, "snapshot", [
    "format",
    "version",
    "worldSeed",
    "nextId",
    "rng",
    "aiDropped",
    "staticHealth",
    "buoys",
    "station",
    "groups",
    "populator",
    "ecmBlasts",
    "entities",
  ]);
  if (read(root, "format") !== WORLD_SNAPSHOT_FORMAT) {
    fail("format", "snapshot.format", "unknown format tag");
  }
  if (read(root, "version") !== WORLD_SNAPSHOT_VERSION) {
    fail("version", "snapshot.version", "unsupported version");
  }
  const worldSeed = uint32(
    read(root, "worldSeed"),
    "snapshot.worldSeed",
    "world-seed",
  );
  const nextId = read(root, "nextId");
  if (
    typeof nextId !== "number" ||
    !Number.isSafeInteger(nextId) ||
    nextId < FIRST_DYNAMIC_ID ||
    nextId > MAX_UINT32 + 1
  ) {
    fail("next-id", "snapshot.nextId", "outside the id counter range");
  }
  const rng = uint32(read(root, "rng"), "snapshot.rng", "stream");
  const aiDropped = uint32(
    read(root, "aiDropped"),
    "snapshot.aiDropped",
    "counter",
  );
  const staticHealth = parseStaticHealth(
    read(root, "staticHealth"),
    "snapshot.staticHealth",
  );
  // Optional (PD-01, PD-02): absent means pristine buoys.
  const buoysValue = read(root, "buoys");
  const buoys =
    buoysValue === undefined
      ? undefined
      : parseBuoys(buoysValue, "snapshot.buoys");
  // Optional (FOUND-20, plan 21-06): an absent key means the pristine record.
  const stationValue = read(root, "station");
  const station =
    stationValue === undefined
      ? undefined
      : parseStation(stationValue, "snapshot.station");
  const groupsValue = read(root, "groups");
  const groups =
    groupsValue === undefined
      ? undefined
      : parseGroups(groupsValue, "snapshot.groups");
  const populatorValue = read(root, "populator");
  const populator =
    populatorValue === undefined
      ? undefined
      : parsePopulator(populatorValue, "snapshot.populator");
  // Optional (FOUND-23, plan 34-04): an absent and an empty list both mean none.
  const blastsValue = read(root, "ecmBlasts");
  const ecmBlasts =
    blastsValue === undefined
      ? []
      : parseEcmBlasts(blastsValue, "snapshot.ecmBlasts", nextId);
  const source = read(root, "entities");
  if (!Array.isArray(source)) {
    return fail("entities", "snapshot.entities", "expected an array");
  }
  const list = source as readonly unknown[];
  if (list.length > MAX_ENTITIES) {
    fail("too-many-entities", "snapshot.entities", "over the entity cap");
  }
  const entities: EntitySnapshot[] = [];
  let maxId = FIRST_DYNAMIC_ID - 1;
  for (let i = 0; i < list.length; i += 1) {
    const path = `snapshot.entities[${String(i)}]`;
    const entity = parseEntity(list[i], path);
    missileIds(entity, path, nextId);
    if (entity.id <= maxId) {
      fail(
        "entity-order",
        `snapshot.entities[${String(i)}].id`,
        "not ascending",
      );
    }
    maxId = entity.id;
    entities.push(entity);
  }
  if (nextId <= maxId) {
    fail("next-id", "snapshot.nextId", "does not exceed the highest id");
  }
  return {
    format: WORLD_SNAPSHOT_FORMAT,
    version: WORLD_SNAPSHOT_VERSION,
    worldSeed,
    nextId,
    rng,
    aiDropped,
    staticHealth,
    ...(buoys === undefined ? {} : { buoys }),
    ...(station === undefined ? {} : { station }),
    ...(groups === undefined ? {} : { groups }),
    ...(populator === undefined ? {} : { populator }),
    ...(ecmBlasts.length === 0 ? {} : { ecmBlasts }),
    entities,
  };
}

// ---------------------------------------------------------------------------
// restoreWorld

/**
 * Rebuild a world from `snapshot`. The input is validated through
 * `parseWorldSnapshot` first and the world is built from the validated deep
 * copy, so it shares no reference with the caller's object. The five static
 * entities are recreated as `createWorld` sets them; the AI queue starts empty.
 */
export function restoreWorld(snapshot: WorldSnapshot): World {
  const parsed = parseWorldSnapshot(snapshot);
  const entities: Entity[] = parsed.entities.map((e) => ({
    id: e.id,
    kind: e.kind,
    dead: false,
    position: e.position,
    orientation: e.orientation,
    radius: e.radius,
    speed: e.speed,
    scanClass: e.scanClass,
    specKey: e.specKey,
    ownerId: e.ownerId,
    spawnTick: e.spawnTick,
    rng: e.rng,
    nav: e.nav,
    ai: e.ai,
    repairs: e.repairs,
    energy: e.energy,
    maxEnergy: e.maxEnergy,
    energyRechargeRate: e.energyRechargeRate,
    steer: e.steer,
    velocity: e.velocity,
    weapon: {
      temperature: e.weapon.temperature,
      lastShotTick: e.weapon.lastShotTick,
      missedShots: e.weapon.missedShots,
      aftTemperature: e.weapon.aftTemperature,
      portTemperature: e.weapon.portTemperature,
      starboardTemperature: e.weapon.starboardTemperature,
      loadedFacing: e.weapon.loadedFacing ?? "fore",
    },
    cargo: e.cargo,
    bounty: e.bounty,
    role: e.role,
    groupId: e.groupId,
    cargoKind: e.cargoKind,
    podCommodity: e.podCommodity,
    podAmount: e.podAmount,
    fuel: e.fuel,
    homeSystem: e.homeSystem,
    destinationSystem: e.destinationSystem,
    hasInjectors: e.hasInjectors,
    fuelAccumulator: e.fuelAccumulator,
    weaponTypes: e.weaponTypes,
    markedForFines: e.markedForFines,
    odometer: e.odometer ?? 0,
    holdScooped: (e.holdScooped ?? []).map(({ commodity, amount, crew }) =>
      crew === undefined
        ? { commodity, amount }
        : { commodity, amount, crew: copyCrew(crew) },
    ),
    holdDumped: e.holdDumped ?? 0,
    dumpDue: e.dumpDue ?? [],
    ...(e.lastDumpTick === undefined ? {} : { lastDumpTick: e.lastDumpTick }),
    ...(e.lightsActive === true ? { lightsActive: true } : {}),
    temperature: e.temperature,
    heatInsulation: e.heatInsulation,
    crew: e.crew === null ? null : copyCrew(e.crew),
    hulk: e.hulk,
    ...(e.selfDestructTick === undefined
      ? {}
      : { selfDestructTick: e.selfDestructTick }),
    escapePodsLaunched: e.escapePodsLaunched,
    missiles: [...e.missiles],
    nextMissileTick: e.nextMissileTick,
    hasEcm: e.hasEcm,
  }));
  return {
    worldSeed: parsed.worldSeed,
    statics: STATIC_ENTITIES,
    store: createEntityStore({ nextId: parsed.nextId, entities }),
    rng: createRngState(parsed.rng),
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
    aiDropped: parsed.aiDropped,
    staticHealth: parsed.staticHealth,
    buoys:
      parsed.buoys === undefined
        ? createBuoyStates()
        : restoreBuoys(parsed.buoys),
    station:
      parsed.station === undefined
        ? createStationRecord()
        : restoreStation(parsed.station),
    groups: parsed.groups === undefined ? [] : restoreGroups(parsed.groups),
    populator:
      parsed.populator === undefined
        ? createPopulatorClock()
        : restorePopulator(parsed.populator),
    ecmBlasts: (parsed.ecmBlasts ?? []).map((blast) => ({
      ...blast,
      position: { ...blast.position },
    })),
  };
}

function restoreStation(station: StationSnapshot): StationRecord {
  return {
    alert: station.alert,
    launched: station.launched,
    marks: station.marks,
    ...(station.launchBlockedUntil === undefined
      ? {}
      : { launchBlockedUntil: station.launchBlockedUntil }),
    ...(station.target === undefined ? {} : { target: station.target }),
    ...(station.distress === undefined
      ? {}
      : { distress: { ...station.distress } }),
    ...(station.wakeAt === undefined ? {} : { wakeAt: station.wakeAt }),
    ...(station.pending === undefined
      ? {}
      : { pending: station.pending.map((entry) => ({ ...entry })) }),
    ...(station.ecmDueTick === undefined
      ? {}
      : { ecmDueTick: station.ecmDueTick }),
  };
}

function restoreGroups(groups: readonly GroupSnapshot[]): GroupRecord[] {
  return groups.map((group) => ({
    id: group.id,
    leader: group.leader,
    ...(group.memberOrder === undefined
      ? {}
      : { memberOrder: [...group.memberOrder] }),
    ...(group.addedAsGroup === true ? { addedAsGroup: true as const } : {}),
  }));
}

function restorePopulator(populator: PopulatorSnapshot): PopulatorClock {
  return { nextTick: populator.nextTick, rolls: populator.rolls };
}

function restoreBuoy(buoy: BuoyStateSnapshot): BuoyState {
  return {
    offset: buoy.offset,
    velocity: buoy.velocity,
    subentityEnergy: buoy.subentityEnergy,
    subentityTakingDamage: buoy.subentityTakingDamage,
  };
}

function restoreBuoys(buoys: BuoyStatesSnapshot): BuoyStates {
  return {
    witchpoint: restoreBuoy(buoys.witchpoint),
    navBuoy: restoreBuoy(buoys.navBuoy),
  };
}
