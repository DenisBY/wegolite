// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Per-entity repair (FOUND-11, FOUND-12, T-08-21, T-08-44).
 *
 * `stepWorld` calls `sanitizeEntity` on every live entity once per tick before
 * the commit. It is field-complete across every value that `serializeEntity`
 * (`canon`) and `snapshotWorld` / `parseWorldSnapshot` read, so `canon` never
 * throws inside the frame loop and every sanitized world snapshots to JSON the
 * parser accepts. Every bound is imported from `./limits.js`; this module
 * declares and exports no constant.
 *
 * The energy bank (CBT-07) is repaired in the same pass: a non-finite or
 * out-of-domain `maxEnergy` or `energyRechargeRate` becomes the Oolite default,
 * and `energy` is held inside `0..maxEnergy` (a non-finite energy becomes a full
 * bank).
 *
 * The steering record (AI-01, plan 14-08) is repaired in the same pass, field
 * by field: a non-finite or out-of-domain rate, stick, frustration, success
 * factor or jink becomes 0, an accuracy outside `MIN_ACCURACY..MAX_ACCURACY`
 * that is not the `ACCURACY_UNRESOLVED` sentinel becomes the sentinel, a slot
 * outside `0..MAX_ESCORT_SLOT` becomes 0, a malformed `saved` condition becomes
 * null, and a tracking curve outside its domain (a count other than 0 or 4, a
 * tick that is not a safe integer within `MAX_UINT32`, a count of 4 whose ticks
 * are not strictly decreasing, an unbounded sample position) becomes the empty
 * curve, count 0 with every tick and position zeroed, as one repair. At count 0
 * a stale in-domain tick or position is zeroed without a repair: a curve the
 * steering abandoned must hash like one that never existed. The id fields
 * (`proximityAlert`, `saved.targetId`) get the uint32 domain check only: this
 * module has no store, so whether an id names a live ship is the steering's
 * question through the view.
 *
 * The v4 fields (Phase 15, FOUND-18) follow the steering record. `velocity`: a
 * non-object becomes a fresh zero vector, and a component that is non-finite or
 * above `MAX_ENTITY_VELOCITY` in magnitude becomes 0, each a repair. `weapon`:
 * a non-object becomes a fresh zero record, `temperature` is held inside
 * `0..MAX_WEAPON_TEMPERATURE` (out of domain becomes 0), `lastShotTick` and
 * `missedShots` must be uint32 (else 0), each a repair. `cargo` must be a safe
 * integer in `0..MAX_ENTITY_CARGO`, else 0 (a repair). A pristine or in-domain
 * value is never a repair, and `-0` becomes `0` without one.
 *
 * The v5 fields (Phase 21, FOUND-20) follow the v4 fields in `cleanV5Fields`,
 * again leaf by leaf: a value outside its bound in `./limits.ts` (or of the
 * wrong type) becomes the field's pristine value, each a repair, and `-0`
 * becomes `0` without one. Pristine is 0 for `bounty`, `groupId`, `cargoKind`,
 * `podAmount`, `fuel` and the three per-facing temperatures, "" for `role` and
 * `podCommodity`, -1 for `homeSystem` and `destinationSystem`, null for a bad
 * weapon type (that facing only), false for a `hasInjectors` that is not a
 * boolean and for `markedForFines`, and `"fore"` for a `weapon.loadedFacing`
 * that is not one of the four facings (plan 23.1-04); a non-finite or negative
 * `odometer` becomes 0 (plan 23.1-08). Of the hold deltas (plan 24-06),
 * `holdDumped` is held to `0..cargo` (not an integer becomes 0), and
 * `holdScooped` loses every pod with a bad key or amount, and its oldest pods
 * past `MAX_ENTITY_CARGO` held in all (no array becomes empty). Of the dump
 * schedule (plan 24-12), `dumpDue` becomes empty unless it is an ascending array
 * of at most `MAX_NPC_DUMP_QUEUE` uint32 ticks, and a `lastDumpTick` that is no
 * uint32 is unset. A `lightsActive` that is no boolean is unset (plan 25-07).
 * A bad `fuelAccumulator` becomes 1 (D-07), the value Oolite starts every ship
 * at (`ShipEntity.m:557`), so a repair never erases the equipment. A non-object
 * `weaponTypes` becomes all null.
 *
 * The v6 fields (Phase 27, FOUND-21) follow in `cleanV6Fields`, leaf by leaf
 * in the same way: a `temperature` that is not finite in
 * `0..MAX_SHIP_TEMPERATURE` becomes `SHIP_MIN_CABIN_TEMP` (60), a repair; a
 * `heatInsulation` that is not finite in
 * `MIN_HEAT_INSULATION..MAX_HEAT_INSULATION` becomes `DEFAULT_HEAT_INSULATION`
 * (1), a repair; a `crew` that is not null and not a valid `CrewRecord`
 * (`./crew.ts`) becomes null, a repair. A scooped pod whose crew is invalid
 * loses the crew and keeps the pod (`cleanHoldDeltas`), a repair. A `hulk`
 * that is not a boolean becomes false; a `selfDestructTick` that is no uint32,
 * or that sits on a ship that is not a hulk, is unset; an `escapePodsLaunched`
 * that is not an integer in `0..MAX_ESCAPE_PODS` becomes 0; each a repair.
 *
 * The v7 fields (Phase 34, FOUND-23) follow in `cleanV7Fields`. `missiles`
 * (D-10): a value that is no array becomes the empty list, an entry that is no
 * key of `MISSILE_KEYS` is dropped, and the rest is cut to its first
 * `MAX_ENTITY_MISSILES` entries, the order kept; each a repair. A
 * `nextMissileTick` that is no uint32 becomes 0 and a `hasEcm` that is not a
 * boolean becomes false, each a repair; `-0` becomes 0 without one.
 *
 * `sanitizeStaticHealth` repairs `World.staticHealth` (FOUND-18, D-08): a
 * non-object becomes a fresh pristine record, each value is held inside
 * `0..its maximum` (non-finite becomes the maximum, negative becomes 0, above
 * the maximum becomes the maximum), and `-0` becomes 0 without a repair. The
 * repair is not counted in any hashed counter.
 *
 * Counting. `repairs` grows by one per call that repaired anything, however
 * many fields it repaired, saturating at `MAX_UINT32`. Normalisations never
 * count: `-0` becomes `0`, an AI param at rest is left out (`isParamAtRest`),
 * and an orientation outside `QUAT_UNIT_TOLERANCE` that renormalises back
 * inside it is not a repair. The return value is true exactly when `repairs`
 * grew.
 *
 * Idempotent: a second call right after the first returns false and changes no
 * bit (per numeric leaf, compared with `Object.is`), and a clean entity is left
 * bit-identical. An unknown `kind` marks the entity dead once (`kind` is
 * readonly and identity-bearing, so it is never rewritten; the tick's commit
 * removes the entity); an already-dead entity with an unknown kind is left
 * alone, which keeps the second call a no-op.
 *
 * `ai.params` keys are enumerated with `Object.keys` (own enumerable keys
 * only, so an inherited name never appears; an own `__proto__` made by
 * `JSON.parse` is refused by name) in code-unit order.
 */

import type { AiComponent, ParamValue } from "../ai/types.js";
import { AI_KEYS, isParamAtRest } from "../ai/types.js";
import { SHIP_MIN_CABIN_TEMP } from "../combat/constants.js";
import { isFacing } from "../combat/mounts.js";
import { isHeldPod, stripInvalidPodCrew } from "../combat/state.js";
import { identity, normalize, quat, vec } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { ACCURACY_UNRESOLVED, createSteerComponent } from "../npc/state.js";
import type { SavedCondition, SteerComponent } from "../npc/state.js";
import { isCrewRecord } from "./crew.js";
import { CARGO_KINDS } from "./entity.js";
import type { BuoyStates, Entity } from "./entity.js";
import { isStrictlyAscending, orderOverMembers } from "./group-members.js";
import {
  BEHAVIOUR_IDS,
  ENTITY_KINDS,
  FIRST_DYNAMIC_ID,
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  SCAN_CLASSES,
} from "./ids.js";
import type { EntityId } from "./ids.js";
import {
  BUOY_MAX_ENERGY,
  BUOY_SUBENTITY_MAX_ENERGY,
  COMMODITY_KEY_PATTERN,
  ECM_BLAST_PULSES,
  MAX_ACCURACY,
  MAX_AI_PARAMS_KEYS,
  MAX_BOUNTY,
  MAX_BUOY_OFFSET,
  MAX_COMMODITY_KEY_LENGTH,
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
  DEFAULT_HEAT_INSULATION,
  MAX_HEAT_INSULATION,
  MIN_HEAT_INSULATION,
  MAX_SNAPSHOT_PARAM_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
  MAX_STEER_RATE,
  MAX_SYSTEM_INDEX,
  MAX_STATION_LAUNCHED,
  MAX_STATION_MARKS,
  MAX_STATION_PENDING,
  MAX_STATION_TRAFFIC_PENDING,
  MAX_UINT32,
  MAX_WEAPON_TEMPERATURE,
  MAX_WEAPON_TYPE_LENGTH,
  MAX_WORLD_GROUPS,
  MIN_ACCURACY,
  MIN_QUAT_NORM_SQ,
  NO_SYSTEM_INDEX,
  NPC_DEFAULT_ENERGY_RECHARGE_RATE,
  NPC_DEFAULT_MAX_ENERGY,
  NPC_START_FUEL_ACCUMULATOR,
  QUAT_UNIT_TOLERANCE,
  ROLE_PATTERN,
  STATION_ALERT_GREEN,
  STATION_ALERT_RED,
  STATION_MAX_ENERGY,
  TRACKING_SAMPLES,
  WEAPON_TYPE_PATTERN,
  isMissileKey,
} from "./limits.js";
import type { MissileKey } from "./limits.js";
import { MAX_ESCORTS } from "./population/escorts.js";
import { REPOP_GATE_COUNT } from "./population/repop-streams.js";
import {
  STATION_GROUP_ID,
  STATION_PENDING_ROLES,
  createBuoyStates,
  createPopulatorClock,
  createStaticHealth,
  createStationRecord,
} from "./world.js";
import type {
  EcmBlast,
  GroupRecord,
  StationPending,
  StationRecord,
  World,
} from "./world.js";

const FORBIDDEN_PARAM_KEYS: readonly string[] = [
  "__proto__",
  "constructor",
  "prototype",
];

const compareCodeUnits = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** `-0` as `0`; every other value unchanged. */
const noNegativeZero = (v: number): number => (v === 0 ? 0 : v);

const isUint32 = (v: number): boolean =>
  Number.isSafeInteger(v) && v >= 0 && v <= MAX_UINT32;

const isBounded = (v: number): boolean =>
  Number.isFinite(v) && Math.abs(v) <= MAX_ENTITY_MAGNITUDE;

/** The outcome of cleaning one value: the clean value and whether it was a repair. */
interface Cleaned<T> {
  value: T;
  repaired: boolean;
}

/** A bounded finite number, else 0 (a repair); `-0` becomes 0 (not a repair). */
function cleanBounded(v: number): Cleaned<number> {
  return isBounded(v)
    ? { value: noNegativeZero(v), repaired: false }
    : { value: 0, repaired: true };
}

/** A bounded non-negative number, else 0 (a repair). */
function cleanNonNegative(v: number): Cleaned<number> {
  return isBounded(v) && v >= 0
    ? { value: noNegativeZero(v), repaired: false }
    : { value: 0, repaired: true };
}

/**
 * A finite number in `0..limit`, else `fallback` (a repair); `-0` becomes 0
 * (not a repair).
 */
function cleanRange(
  v: number,
  limit: number,
  fallback: number,
): Cleaned<number> {
  return Number.isFinite(v) && v >= 0 && v <= limit
    ? { value: noNegativeZero(v), repaired: false }
    : { value: fallback, repaired: true };
}

/**
 * `energy` held inside `0..maxEnergy`: negative becomes 0, above the bank
 * becomes `maxEnergy`, non-finite becomes `maxEnergy` (each a repair); `-0`
 * becomes 0 (not a repair).
 */
function cleanEnergy(energy: number, maxEnergy: number): Cleaned<number> {
  if (!Number.isFinite(energy)) return { value: maxEnergy, repaired: true };
  if (energy < 0) return { value: 0, repaired: true };
  if (energy > maxEnergy) return { value: maxEnergy, repaired: true };
  return { value: noNegativeZero(energy), repaired: false };
}

/** A uint32 integer, else 0 (a repair). */
function cleanUint32(v: number): Cleaned<number> {
  return isUint32(v)
    ? { value: noNegativeZero(v), repaired: false }
    : { value: 0, repaired: true };
}

/** A safe integer in `0..max`, else 0 (a repair); `-0` becomes 0 (not a repair). */
function cleanBoundedInteger(v: number, max: number): Cleaned<number> {
  return Number.isSafeInteger(v) && v >= 0 && v <= max
    ? { value: noNegativeZero(v), repaired: false }
    : { value: 0, repaired: true };
}

/**
 * A ship's group id: 0, the main station's group `STATION_GROUP_ID` (plan
 * 25-12) or a dynamic id (101 up to `MAX_UINT32`), else 0 (a repair).
 */
function cleanGroupId(v: number): Cleaned<number> {
  return v === 0 ||
    v === STATION_GROUP_ID ||
    (Number.isSafeInteger(v) && v >= FIRST_DYNAMIC_ID && v <= MAX_UINT32)
    ? { value: noNegativeZero(v), repaired: false }
    : { value: 0, repaired: true };
}

/** A system index: `NO_SYSTEM_INDEX` to `MAX_SYSTEM_INDEX`, else unset (a repair). */
function cleanSystemIndex(v: number): Cleaned<number> {
  return Number.isSafeInteger(v) &&
    v >= NO_SYSTEM_INDEX &&
    v <= MAX_SYSTEM_INDEX
    ? { value: noNegativeZero(v), repaired: false }
    : { value: NO_SYSTEM_INDEX, repaired: true };
}

/** A weapon type: null or an `EQ_WEAPON_*` key within the length cap, else null (a repair). */
function cleanWeaponType(v: string | null): Cleaned<string | null> {
  if (v === null) return { value: null, repaired: false };
  return typeof v === "string" &&
    v.length <= MAX_WEAPON_TYPE_LENGTH &&
    WEAPON_TYPE_PATTERN.test(v)
    ? { value: v, repaired: false }
    : { value: null, repaired: true };
}

/** A key string of at most `max` characters in `pattern`'s class, else "" (a repair). */
function cleanKeyString(
  v: string,
  max: number,
  pattern: RegExp,
): Cleaned<string> {
  return typeof v === "string" && v.length <= max && pattern.test(v)
    ? { value: v, repaired: false }
    : { value: "", repaired: true };
}

/** A string of at most `MAX_SNAPSHOT_STRING_LENGTH` units, truncated otherwise. */
function cleanString(s: string): Cleaned<string> {
  return s.length > MAX_SNAPSHOT_STRING_LENGTH
    ? { value: s.slice(0, MAX_SNAPSHOT_STRING_LENGTH), repaired: true }
    : { value: s, repaired: false };
}

/** Clean one array element; undefined drops it (a repair). */
function cleanElement(el: unknown): Cleaned<number | string> | undefined {
  if (typeof el === "number") return cleanBounded(el);
  if (typeof el === "string") return cleanString(el);
  return undefined;
}

/** The outcome for one param value: the clean value, or undefined to strip. */
interface CleanedParam {
  value: ParamValue | undefined;
  /** A repair that counts. */
  repaired: boolean;
  /** Whether the value differs from the original in any bit. */
  changed: boolean;
}

function cleanParam(value: unknown): CleanedParam {
  if (value === null || typeof value === "boolean") {
    return { value, repaired: false, changed: false };
  }
  if (typeof value === "number") {
    const cleaned = cleanBounded(value);
    return {
      value: cleaned.value,
      repaired: cleaned.repaired,
      changed: !Object.is(cleaned.value, value),
    };
  }
  if (typeof value === "string") {
    const cleaned = cleanString(value);
    return {
      value: cleaned.value,
      repaired: cleaned.repaired,
      changed: cleaned.repaired,
    };
  }
  if (!Array.isArray(value)) {
    return { value: undefined, repaired: true, changed: true };
  }
  const source = value as readonly unknown[];
  const kept: (number | string)[] = [];
  let repaired = source.length > MAX_SNAPSHOT_PARAM_LENGTH;
  let changed = repaired;
  for (const el of source.slice(0, MAX_SNAPSHOT_PARAM_LENGTH)) {
    const cleaned = cleanElement(el);
    if (cleaned === undefined) {
      repaired = true;
      changed = true;
      continue;
    }
    if (cleaned.repaired) repaired = true;
    if (!Object.is(cleaned.value, el)) changed = true;
    kept.push(cleaned.value);
  }
  return { value: changed ? kept : (value as ParamValue), repaired, changed };
}

/**
 * Clean `ai.params`. `value` is a fresh null-prototype dictionary only when
 * something changed (a repair, a `-0` normalisation or a param at rest left
 * out, `isParamAtRest`); undefined means the original is already clean.
 * `repaired` is true for a counted change.
 */
function cleanParams(params: unknown): {
  value: Record<string, ParamValue> | undefined;
  repaired: boolean;
} {
  if (typeof params !== "object" || params === null) {
    return {
      value: Object.create(null) as Record<string, ParamValue>,
      repaired: true,
    };
  }
  const source = params as Record<string, unknown>;
  const keys = Object.keys(source).sort(compareCodeUnits);
  const kept: [string, ParamValue][] = [];
  let repaired = false;
  let changed = false;
  for (const key of keys) {
    if (
      key.length === 0 ||
      key.length > MAX_SNAPSHOT_STRING_LENGTH ||
      FORBIDDEN_PARAM_KEYS.includes(key)
    ) {
      repaired = true;
      changed = true;
      continue;
    }
    const cleaned = cleanParam(source[key]);
    if (cleaned.value === undefined) {
      repaired = true;
      changed = true;
      continue;
    }
    if (cleaned.repaired) repaired = true;
    if (isParamAtRest(key, cleaned.value)) {
      changed = true;
      continue;
    }
    if (cleaned.changed) changed = true;
    kept.push([key, cleaned.value]);
  }
  if (kept.length > MAX_AI_PARAMS_KEYS) {
    kept.length = MAX_AI_PARAMS_KEYS;
    repaired = true;
    changed = true;
  }
  if (!changed) return { value: undefined, repaired };
  const dictionary = Object.create(null) as Record<string, ParamValue>;
  for (const [key, value] of kept) dictionary[key] = value;
  return { value: dictionary, repaired };
}

/**
 * The cleaned vector: `value` is `v` itself when no component changed, else a
 * fresh vector (`Vec3` components are readonly). `repaired` is true for a
 * counted repair.
 */
function cleanVec(v: Vec3): Cleaned<Vec3> {
  const x = cleanBounded(v.x);
  const y = cleanBounded(v.y);
  const z = cleanBounded(v.z);
  const unchanged =
    Object.is(x.value, v.x) &&
    Object.is(y.value, v.y) &&
    Object.is(z.value, v.z);
  return {
    value: unchanged ? v : vec(x.value, y.value, z.value),
    repaired: x.repaired || y.repaired || z.repaired,
  };
}

const squaredNorm = (q: Quat): number =>
  q.w * q.w + q.x * q.x + q.y * q.y + q.z * q.z;

/** `q` with `-0` components as `0`; `q` itself when it has none. */
function withoutNegativeZero(q: Quat): Quat {
  const w = noNegativeZero(q.w);
  const x = noNegativeZero(q.x);
  const y = noNegativeZero(q.y);
  const z = noNegativeZero(q.z);
  return Object.is(w, q.w) &&
    Object.is(x, q.x) &&
    Object.is(y, q.y) &&
    Object.is(z, q.z)
    ? q
    : quat(w, x, y, z);
}

/**
 * The cleaned orientation: `value` is `q` itself when nothing changed.
 * `repaired` is true for a degenerate orientation (identity) and false for a
 * normalisation (`-0`, or a renormalisation that lands inside the tolerance).
 */
function cleanOrientation(q: Quat): Cleaned<Quat> {
  const normSq = squaredNorm(q);
  const finite =
    Number.isFinite(q.w) &&
    Number.isFinite(q.x) &&
    Number.isFinite(q.y) &&
    Number.isFinite(q.z);
  if (!finite || !Number.isFinite(normSq) || normSq < MIN_QUAT_NORM_SQ) {
    return { value: identity(), repaired: true };
  }
  if (Math.abs(normSq - 1) > QUAT_UNIT_TOLERANCE) {
    const unit = normalize(q);
    // Renormalising a tiny norm can still land outside the tolerance.
    if (Math.abs(squaredNorm(unit) - 1) > QUAT_UNIT_TOLERANCE) {
      return { value: identity(), repaired: true };
    }
    return { value: withoutNegativeZero(unit), repaired: false };
  }
  return { value: withoutNegativeZero(q), repaired: false };
}

/**
 * Repair the AI component in place; an unknown `aiKey` drops the component
 * (`entity.ai = null`). True when a repair counted.
 */
function cleanAi(entity: Entity, ai: AiComponent): boolean {
  if (!(AI_KEYS as readonly string[]).includes(ai.aiKey)) {
    entity.ai = null;
    return true;
  }
  const wake = cleanUint32(ai.wakeTick);
  const next = cleanUint32(ai.nextThinkTick);
  ai.wakeTick = wake.value;
  ai.nextThinkTick = next.value;
  const params = cleanParams(ai.params);
  if (params.value !== undefined) ai.params = params.value;
  return wake.repaired || next.repaired || params.repaired;
}

/** A finite number with `|v| <= limit`, else 0 (a repair); `-0` becomes 0. */
function cleanSymmetric(v: number, limit: number): Cleaned<number> {
  return Number.isFinite(v) && Math.abs(v) <= limit
    ? { value: noNegativeZero(v), repaired: false }
    : { value: 0, repaired: true };
}

/**
 * The resolved accuracy range or the unresolved sentinel; anything else becomes
 * the sentinel (a repair, the value is drawn again on the next use).
 */
function cleanAccuracy(v: number): Cleaned<number> {
  if (v === ACCURACY_UNRESOLVED) return { value: v, repaired: false };
  return Number.isFinite(v) && v >= MIN_ACCURACY && v <= MAX_ACCURACY
    ? { value: noNegativeZero(v), repaired: false }
    : { value: ACCURACY_UNRESOLVED, repaired: true };
}

/** An integer escort slot in `0..MAX_ESCORT_SLOT`, else 0 (a repair). */
function cleanEscortSlot(v: number): Cleaned<number> {
  return Number.isSafeInteger(v) && v >= 0 && v <= MAX_ESCORT_SLOT
    ? { value: noNegativeZero(v), repaired: false }
    : { value: 0, repaired: true };
}

/** A boolean, else false (a repair). */
function cleanFlag(v: unknown): Cleaned<boolean> {
  return typeof v === "boolean"
    ? { value: v, repaired: false }
    : { value: false, repaired: true };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

/** `cleanVec` for a value that may not be a vector at all (a repair then). */
function cleanVecLike(v: unknown): Cleaned<Vec3> {
  return isObject(v)
    ? cleanVec(v as unknown as Vec3)
    : { value: vec(0, 0, 0), repaired: true };
}

/** The four tracking-sample indexes, as literal types for the tuples. */
const SAMPLE_INDEXES = [0, 1, 2, 3] as const;

/** A signed integer tick with `|tick| <= MAX_UINT32`. */
const isTrackingTick = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && Math.abs(v) <= MAX_UINT32;

const isZeroVec = (v: Vec3): boolean =>
  Object.is(v.x, 0) && Object.is(v.y, 0) && Object.is(v.z, 0);

/**
 * Repair the tracking curve in place. A started curve (count 4) must be inside
 * its domain: four signed integer ticks that strictly decrease, so
 * `calculateTrackingCurve` never divides by zero (`ShipEntity.m:5477-5487`),
 * and four bounded positions. Any other count, shape or value becomes the empty
 * curve, count 0 with everything zeroed, as one repair. A count-0 curve with a
 * stale in-domain tick or position is zeroed without a repair; one holding an
 * out-of-domain value or a wrong shape is repaired.
 */
function cleanTracking(steer: SteerComponent): boolean {
  const ticks: unknown = steer.trackingTicks;
  const positions: unknown = steer.trackingPositions;
  let domainOk =
    Array.isArray(ticks) &&
    ticks.length === TRACKING_SAMPLES &&
    Array.isArray(positions) &&
    positions.length === TRACKING_SAMPLES;
  // Whether every tick and position already is the canonical zero (no stale
  // sample); only meaningful when `domainOk` holds.
  let zeroed = domainOk;
  if (domainOk) {
    for (const i of SAMPLE_INDEXES) {
      const tick: unknown = steer.trackingTicks[i];
      const p: unknown = steer.trackingPositions[i];
      if (
        !isTrackingTick(tick) ||
        !isObject(p) ||
        !isBounded(p["x"] as number) ||
        !isBounded(p["y"] as number) ||
        !isBounded(p["z"] as number)
      ) {
        domainOk = false;
        zeroed = false;
        break;
      }
      if (!Object.is(tick, 0) || !isZeroVec(p as unknown as Vec3)) {
        zeroed = false;
      }
    }
  }
  if (steer.trackingCount === TRACKING_SAMPLES && domainOk) {
    const t = steer.trackingTicks;
    if (t[0] > t[1] && t[1] > t[2] && t[2] > t[3]) {
      const p = steer.trackingPositions;
      for (const i of SAMPLE_INDEXES) {
        t[i] = noNegativeZero(t[i]);
        p[i] = cleanVec(p[i]).value;
      }
      return false;
    }
  }
  // The empty curve. Only a clean count 0 (stale in-domain data included) is
  // not a repair.
  const repaired = steer.trackingCount !== 0 || !domainOk;
  steer.trackingCount = 0;
  if (!zeroed) {
    steer.trackingTicks = [0, 0, 0, 0];
    steer.trackingPositions = [
      vec(0, 0, 0),
      vec(0, 0, 0),
      vec(0, 0, 0),
      vec(0, 0, 0),
    ];
  }
  return repaired;
}

/**
 * Repair the saved pre-avoidance condition: a non-object, an unknown behaviour
 * or a non-finite, negative or over-large range, speed or destination becomes
 * null; a non-uint32 target id becomes 0. True when a repair counted.
 */
function cleanSaved(steer: SteerComponent): boolean {
  const saved: unknown = steer.saved;
  if (saved === null) return false;
  if (!isObject(saved)) {
    steer.saved = null;
    return true;
  }
  const record = saved as unknown as SavedCondition;
  const range = cleanNonNegative(record.desiredRange);
  const speed = cleanNonNegative(record.desiredSpeed);
  const destination = cleanVecLike(record.destination);
  if (
    !(BEHAVIOUR_IDS as readonly string[]).includes(record.behaviour) ||
    range.repaired ||
    speed.repaired ||
    destination.repaired
  ) {
    steer.saved = null;
    return true;
  }
  const targetId = cleanUint32(record.targetId);
  record.targetId = targetId.value;
  record.desiredRange = range.value;
  record.desiredSpeed = speed.value;
  record.destination = destination.value;
  return targetId.repaired;
}

/**
 * Repair the steering record in place; true when a repair counted. A record
 * that is not an object is replaced by the default one.
 */
function cleanSteer(entity: Entity): boolean {
  const current: unknown = entity.steer;
  if (!isObject(current)) {
    entity.steer = createSteerComponent(0);
    return true;
  }
  const steer = entity.steer;
  let repaired = false;
  const mark = (flag: boolean): void => {
    if (flag) repaired = true;
  };
  const flightRoll = cleanSymmetric(steer.flightRoll, MAX_STEER_RATE);
  steer.flightRoll = flightRoll.value;
  mark(flightRoll.repaired);
  const flightPitch = cleanSymmetric(steer.flightPitch, MAX_STEER_RATE);
  steer.flightPitch = flightPitch.value;
  mark(flightPitch.repaired);
  const stickRoll = cleanSymmetric(steer.stickRoll, MAX_STEER_RATE);
  steer.stickRoll = stickRoll.value;
  mark(stickRoll.repaired);
  const stickPitch = cleanSymmetric(steer.stickPitch, MAX_STEER_RATE);
  steer.stickPitch = stickPitch.value;
  mark(stickPitch.repaired);
  const accuracy = cleanAccuracy(steer.accuracy);
  steer.accuracy = accuracy.value;
  mark(accuracy.repaired);
  const frustration = cleanRange(steer.frustration, MAX_FRUSTRATION, 0);
  steer.frustration = frustration.value;
  mark(frustration.repaired);
  const successFactor = cleanBounded(steer.successFactor);
  steer.successFactor = successFactor.value;
  mark(successFactor.repaired);
  const pitchingOver = cleanFlag(steer.pitchingOver);
  steer.pitchingOver = pitchingOver.value;
  mark(pitchingOver.repaired);
  const jink = cleanVecLike(steer.jink);
  steer.jink = jink.value;
  mark(jink.repaired);
  const alert = cleanUint32(steer.proximityAlert);
  steer.proximityAlert = alert.value;
  mark(alert.repaired);
  const slot = cleanEscortSlot(steer.escortSlot);
  steer.escortSlot = slot.value;
  mark(slot.repaired);
  mark(cleanTracking(steer));
  mark(cleanSaved(steer));
  const entryPending = cleanFlag(steer.entryPending);
  steer.entryPending = entryPending.value;
  mark(entryPending.repaired);
  return repaired;
}

/**
 * Repair the v4 fields (FOUND-18) in place; true when a repair counted. Each
 * field is repaired on its own, so one bad leaf never resets its neighbours.
 */
function cleanV4Fields(entity: Entity): boolean {
  let repaired = false;
  const mark = (flag: boolean): void => {
    if (flag) repaired = true;
  };

  const velocity: unknown = entity.velocity;
  if (!isObject(velocity)) {
    entity.velocity = vec(0, 0, 0);
    repaired = true;
  } else {
    const v = entity.velocity;
    const x = cleanSymmetric(v.x, MAX_ENTITY_VELOCITY);
    const y = cleanSymmetric(v.y, MAX_ENTITY_VELOCITY);
    const z = cleanSymmetric(v.z, MAX_ENTITY_VELOCITY);
    if (
      !Object.is(x.value, v.x) ||
      !Object.is(y.value, v.y) ||
      !Object.is(z.value, v.z)
    ) {
      entity.velocity = vec(x.value, y.value, z.value);
    }
    mark(x.repaired || y.repaired || z.repaired);
  }

  const weapon: unknown = entity.weapon;
  if (!isObject(weapon)) {
    entity.weapon = {
      temperature: 0,
      lastShotTick: 0,
      missedShots: 0,
      aftTemperature: 0,
      portTemperature: 0,
      starboardTemperature: 0,
      loadedFacing: "fore",
    };
    repaired = true;
  } else {
    const w = entity.weapon;
    const temperature = cleanRange(w.temperature, MAX_WEAPON_TEMPERATURE, 0);
    w.temperature = temperature.value;
    mark(temperature.repaired);
    const lastShotTick = cleanUint32(w.lastShotTick);
    w.lastShotTick = lastShotTick.value;
    mark(lastShotTick.repaired);
    const missedShots = cleanUint32(w.missedShots);
    w.missedShots = missedShots.value;
    mark(missedShots.repaired);
  }

  const cargo = entity.cargo;
  if (!(
    Number.isSafeInteger(cargo) &&
    cargo >= 0 &&
    cargo <= MAX_ENTITY_CARGO
  )) {
    entity.cargo = 0;
    repaired = true;
  } else {
    entity.cargo = noNegativeZero(cargo);
  }
  return repaired;
}

/**
 * Repair the v5 fields (FOUND-20) in place; true when a repair counted. Each
 * leaf is repaired on its own, so one bad leaf never resets its neighbours: an
 * out-of-bound or wrong-typed value becomes the field's pristine value, each a
 * repair, and `-0` becomes 0 without one.
 */
function cleanV5Fields(entity: Entity): boolean {
  let repaired = false;
  const mark = (flag: boolean): void => {
    if (flag) repaired = true;
  };

  const bounty = cleanBoundedInteger(entity.bounty, MAX_BOUNTY);
  entity.bounty = bounty.value;
  mark(bounty.repaired);
  const role = cleanKeyString(entity.role, MAX_ROLE_LENGTH, ROLE_PATTERN);
  entity.role = role.value;
  mark(role.repaired);
  const groupId = cleanGroupId(entity.groupId);
  entity.groupId = groupId.value;
  mark(groupId.repaired);
  const cargoKind = cleanBoundedInteger(
    entity.cargoKind,
    CARGO_KINDS.length - 1,
  );
  entity.cargoKind = cargoKind.value;
  mark(cargoKind.repaired);
  const podCommodity = cleanKeyString(
    entity.podCommodity,
    MAX_COMMODITY_KEY_LENGTH,
    COMMODITY_KEY_PATTERN,
  );
  entity.podCommodity = podCommodity.value;
  mark(podCommodity.repaired);
  const podAmount = cleanBoundedInteger(entity.podAmount, MAX_POD_AMOUNT);
  entity.podAmount = podAmount.value;
  mark(podAmount.repaired);
  const fuel = cleanBoundedInteger(entity.fuel, MAX_SHIP_FUEL);
  entity.fuel = fuel.value;
  mark(fuel.repaired);
  const homeSystem = cleanSystemIndex(entity.homeSystem);
  entity.homeSystem = homeSystem.value;
  mark(homeSystem.repaired);
  const destinationSystem = cleanSystemIndex(entity.destinationSystem);
  entity.destinationSystem = destinationSystem.value;
  mark(destinationSystem.repaired);

  // The weapon record is an object by now (`cleanV4Fields` replaced a bad one).
  const w = entity.weapon;
  const aft = cleanRange(w.aftTemperature, MAX_WEAPON_TEMPERATURE, 0);
  w.aftTemperature = aft.value;
  mark(aft.repaired);
  const port = cleanRange(w.portTemperature, MAX_WEAPON_TEMPERATURE, 0);
  w.portTemperature = port.value;
  mark(port.repaired);
  const starboard = cleanRange(
    w.starboardTemperature,
    MAX_WEAPON_TEMPERATURE,
    0,
  );
  w.starboardTemperature = starboard.value;
  mark(starboard.repaired);
  // The loaded facing (plan 23.1-04): a value that is not one of the four
  // facings becomes "fore", its pristine value, as a repair.
  if (!isFacing(w.loadedFacing)) {
    w.loadedFacing = "fore";
    repaired = true;
  }

  // The injectors (D-07): a flag that is not a boolean becomes false; a bad
  // fuel accumulator the value Oolite starts every ship at (`ShipEntity.m:557`),
  // so a repair never erases the equipment.
  const injectors = cleanFlag(entity.hasInjectors);
  entity.hasInjectors = injectors.value;
  mark(injectors.repaired);
  const accumulator = cleanRange(
    entity.fuelAccumulator,
    MAX_FUEL_ACCUMULATOR,
    NPC_START_FUEL_ACCUMULATOR,
  );
  entity.fuelAccumulator = accumulator.value;
  mark(accumulator.repaired);

  // The per-facing weapon types: a non-object becomes all-null, a bad facing null.
  const types: unknown = entity.weaponTypes;
  if (!isObject(types)) {
    entity.weaponTypes = { fore: null, aft: null, port: null, starboard: null };
    repaired = true;
  } else {
    const t = entity.weaponTypes;
    for (const facing of ["fore", "aft", "port", "starboard"] as const) {
      const type = cleanWeaponType(t[facing]);
      t[facing] = type.value;
      mark(type.repaired);
    }
  }

  const fined = cleanFlag(entity.markedForFines);
  entity.markedForFines = fined.value;
  mark(fined.repaired);

  // The odometer (plan 23.1-08): finite and not negative, else 0.
  const odometer = cleanRange(entity.odometer, Number.MAX_VALUE, 0);
  entity.odometer = odometer.value;
  mark(odometer.repaired);

  mark(cleanHoldDeltas(entity));
  mark(cleanDumpSchedule(entity));

  // The lamps (plan 25-07): a boolean or absent, else absent.
  const lights: unknown = entity.lightsActive;
  if (lights !== undefined && typeof lights !== "boolean") {
    delete entity.lightsActive;
    repaired = true;
  }
  return repaired;
}

/**
 * Repair the v6 fields (FOUND-21, snapshot v6) in place, after the v5 fields;
 * true when a repair counted. As in `cleanV5Fields`, each leaf is repaired on
 * its own: a value outside its bound in `./limits.ts` (or of the wrong type)
 * becomes the field's pristine value, each a repair, and `-0` becomes 0
 * without one.
 */
function cleanV6Fields(entity: Entity): boolean {
  let repaired = false;
  const mark = (flag: boolean): void => {
    if (flag) repaired = true;
  };

  // The cabin temperature: finite in `0..MAX_SHIP_TEMPERATURE`, else the value
  // Oolite starts it at (`ShipEntity.m:209`).
  const temperature = cleanRange(
    entity.temperature,
    MAX_SHIP_TEMPERATURE,
    SHIP_MIN_CABIN_TEMP,
  );
  entity.temperature = temperature.value;
  mark(temperature.repaired);

  // The heat insulation (D-14): finite in its bounds, else Oolite's default 1
  // (`ShipEntity.m:697`). The lower bound keeps a divisor of 0 out (T-27-29).
  const insulation: unknown = entity.heatInsulation;
  if (
    typeof insulation !== "number" ||
    !Number.isFinite(insulation) ||
    insulation < MIN_HEAT_INSULATION ||
    insulation > MAX_HEAT_INSULATION
  ) {
    entity.heatInsulation = DEFAULT_HEAT_INSULATION;
    repaired = true;
  }

  // The crew: null or a valid record, else null (no crew).
  const crew: unknown = entity.crew;
  if (crew !== null && !isCrewRecord(crew)) {
    entity.crew = null;
    repaired = true;
  }

  // The abandoned-ship state (plan 27-03): the hulk flag first, so a tick is
  // checked against the repaired flag. A tick that is no uint32, or that sits
  // on a ship that is not a hulk, is unset (Oolite starts the timer only after
  // the main pod set the hulk, `ShipEntity.m:10838`).
  const hulk = cleanFlag(entity.hulk);
  entity.hulk = hulk.value;
  mark(hulk.repaired);
  const tick = entity.selfDestructTick;
  if (tick !== undefined && (!isUint32(tick) || !entity.hulk)) {
    delete entity.selfDestructTick;
    repaired = true;
  } else if (tick !== undefined) {
    entity.selfDestructTick = noNegativeZero(tick);
  }
  const pods: unknown = entity.escapePodsLaunched;
  if (
    typeof pods !== "number" ||
    !Number.isSafeInteger(pods) ||
    pods < 0 ||
    pods > MAX_ESCAPE_PODS
  ) {
    entity.escapePodsLaunched = 0;
    repaired = true;
  } else {
    entity.escapePodsLaunched = noNegativeZero(pods);
  }
  return repaired;
}

/**
 * Repair the v7 fields (FOUND-23, snapshot v7) in place, after the v6 fields;
 * true when a repair counted. Each field is repaired on its own, against its
 * bound in `./limits.ts`.
 */
function cleanV7Fields(entity: Entity): boolean {
  let repaired = false;

  // The missile load (D-10): no array becomes empty; an unknown entry (a hole
  // included) is dropped and the rest is cut to the bound, in order. This cut
  // is for corrupt state only: the rule of play is the spawn gate's refusal.
  const load: unknown = entity.missiles;
  if (!Array.isArray(load)) {
    entity.missiles = [];
    repaired = true;
  } else {
    const source: readonly unknown[] = load;
    const kept: MissileKey[] = [];
    for (
      let i = 0;
      i < source.length && kept.length < MAX_ENTITY_MISSILES;
      i += 1
    ) {
      const key = source[i];
      if (isMissileKey(key)) kept.push(key);
    }
    if (kept.length !== source.length) {
      entity.missiles = kept;
      repaired = true;
    }
  }

  // The tick of the next launch (D-09): a uint32, else the pristine 0.
  const tick: unknown = entity.nextMissileTick;
  if (typeof tick !== "number" || !isUint32(tick)) {
    entity.nextMissileTick = 0;
    repaired = true;
  } else {
    entity.nextMissileTick = noNegativeZero(tick);
  }

  // The E.C.M. fitting (D-09): a boolean, else none.
  const ecm = cleanFlag(entity.hasEcm);
  entity.hasEcm = ecm.value;
  if (ecm.repaired) repaired = true;
  return repaired;
}

/**
 * Repair the hold deltas (plan 24-06) in place, after `cargo` (`cleanV4Fields`),
 * which bounds both; true when a repair counted.
 */
function cleanHoldDeltas(entity: Entity): boolean {
  let repaired = false;
  const dumped = entity.holdDumped;
  if (!Number.isSafeInteger(dumped) || dumped < 0) {
    entity.holdDumped = 0;
    repaired = true;
  } else if (dumped > entity.cargo) {
    entity.holdDumped = entity.cargo;
    repaired = true;
  } else {
    entity.holdDumped = noNegativeZero(dumped);
  }

  const scooped: unknown = entity.holdScooped;
  if (!Array.isArray(scooped)) {
    entity.holdScooped = [];
    return true;
  }
  // An invalid crew (FOUND-21) is stripped first, so its pod survives.
  for (const pod of scooped as readonly unknown[]) {
    if (stripInvalidPodCrew(pod)) repaired = true;
  }
  const room = MAX_ENTITY_CARGO - (entity.cargo - entity.holdDumped);
  const valid = scooped.filter((pod) => isHeldPod(pod)).slice(0, room);
  if (valid.length !== scooped.length) {
    entity.holdScooped = valid;
    repaired = true;
  }
  return repaired;
}

/** Repair the dump schedule (plan 24-12) in place; true when a repair counted. */
function cleanDumpSchedule(entity: Entity): boolean {
  let repaired = false;
  if (!isDumpQueue(entity.dumpDue)) {
    entity.dumpDue = [];
    repaired = true;
  }
  const last = entity.lastDumpTick;
  if (last !== undefined && !isUint32(last)) {
    delete entity.lastDumpTick;
    repaired = true;
  }
  return repaired;
}

/** Whether `due` is an ascending list of at most `MAX_NPC_DUMP_QUEUE` ticks. */
function isDumpQueue(due: readonly number[]): boolean {
  return (
    Array.isArray(due) &&
    due.length <= MAX_NPC_DUMP_QUEUE &&
    due.every((tick: number, i) => isUint32(tick) && tick >= (due[i - 1] ?? 0))
  );
}

/**
 * Repair `entity` in place. Returns true exactly when at least one field was
 * repaired, in which case `repairs` grew by one (saturating at `MAX_UINT32`).
 * Never throws for any field value.
 */
export function sanitizeEntity(entity: Entity): boolean {
  let repaired = false;
  const mark = (flag: boolean): void => {
    if (flag) repaired = true;
  };

  const position = cleanVec(entity.position);
  entity.position = position.value;
  mark(position.repaired);
  const orientation = cleanOrientation(entity.orientation);
  entity.orientation = orientation.value;
  mark(orientation.repaired);

  const speed = cleanNonNegative(entity.speed);
  entity.speed = speed.value;
  mark(speed.repaired);
  const desiredSpeed = cleanNonNegative(entity.nav.desiredSpeed);
  entity.nav.desiredSpeed = desiredSpeed.value;
  mark(desiredSpeed.repaired);
  const desiredRange = cleanNonNegative(entity.nav.desiredRange);
  entity.nav.desiredRange = desiredRange.value;
  mark(desiredRange.repaired);
  const destination = cleanVec(entity.nav.destination);
  entity.nav.destination = destination.value;
  mark(destination.repaired);

  if (
    !Number.isFinite(entity.radius) ||
    !(entity.radius > 0) ||
    entity.radius > MAX_ENTITY_MAGNITUDE
  ) {
    entity.radius = 1;
    repaired = true;
  }
  if (typeof entity.specKey !== "string" || entity.specKey.length === 0) {
    entity.specKey = "unknown";
    repaired = true;
  } else {
    const specKey = cleanString(entity.specKey);
    entity.specKey = specKey.value;
    mark(specKey.repaired);
  }

  const ownerId = cleanUint32(entity.ownerId);
  entity.ownerId = ownerId.value;
  mark(ownerId.repaired);
  const spawnTick = cleanUint32(entity.spawnTick);
  entity.spawnTick = spawnTick.value;
  mark(spawnTick.repaired);
  const targetId = cleanUint32(entity.nav.targetId);
  entity.nav.targetId = targetId.value;
  mark(targetId.repaired);
  const rngAi = cleanUint32(entity.rng.ai);
  entity.rng.ai = rngAi.value;
  mark(rngAi.repaired);
  const rngCombat = cleanUint32(entity.rng.combat);
  entity.rng.combat = rngCombat.value;
  mark(rngCombat.repaired);

  // Closed vocabularies: membership by `includes`, never `in` or indexing.
  if (
    !(ENTITY_KINDS as readonly string[]).includes(entity.kind) &&
    !entity.dead
  ) {
    entity.dead = true;
    repaired = true;
  }
  if (!(SCAN_CLASSES as readonly string[]).includes(entity.scanClass)) {
    entity.scanClass = "CLASS_NOT_SET";
    repaired = true;
  }
  if (!(BEHAVIOUR_IDS as readonly string[]).includes(entity.nav.behaviour)) {
    entity.nav.behaviour = "IDLE";
    repaired = true;
  }
  if (entity.ai !== null) mark(cleanAi(entity, entity.ai));

  // The energy bank: a bad bound falls back to Oolite's default, and energy is
  // clamped into 0..maxEnergy (a non-finite energy becomes a full bank).
  const maxEnergy = cleanRange(
    entity.maxEnergy,
    MAX_ENTITY_ENERGY,
    NPC_DEFAULT_MAX_ENERGY,
  );
  entity.maxEnergy = maxEnergy.value;
  mark(maxEnergy.repaired);
  const rate = cleanRange(
    entity.energyRechargeRate,
    MAX_ENERGY_RECHARGE_RATE,
    NPC_DEFAULT_ENERGY_RECHARGE_RATE,
  );
  entity.energyRechargeRate = rate.value;
  mark(rate.repaired);
  const energy = cleanEnergy(entity.energy, entity.maxEnergy);
  entity.energy = energy.value;
  mark(energy.repaired);

  mark(cleanSteer(entity));
  mark(cleanV4Fields(entity));
  mark(cleanV5Fields(entity));
  mark(cleanV6Fields(entity));
  mark(cleanV7Fields(entity));

  let base = entity.repairs;
  if (!isUint32(base)) {
    base = 0;
    repaired = true;
  }
  entity.repairs = repaired
    ? Math.min(MAX_UINT32, base + 1)
    : noNegativeZero(base);
  return repaired;
}

/**
 * Repair `world.staticHealth` in place; true when a repair was needed. A record
 * that is not an object is replaced by the pristine one. Each value is held
 * inside `0..its maximum`: a non-finite value heals to the maximum (a
 * deliberate choice that keeps the world hashable), a negative one becomes 0
 * and one above the maximum becomes the maximum; `-0` becomes 0 without a
 * repair. Never throws. The repair is counted in no hashed counter, so the
 * acceptance run's `repairs` figure does not cover static health.
 */
export function sanitizeStaticHealth(world: World): boolean {
  const current: unknown = world.staticHealth;
  if (!isObject(current)) {
    world.staticHealth = createStaticHealth();
    return true;
  }
  const health = world.staticHealth;
  let repaired = false;
  const hold = (value: number, max: number): number => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      repaired = true;
      return max;
    }
    if (value < 0) {
      repaired = true;
      return 0;
    }
    if (value > max) {
      repaired = true;
      return max;
    }
    return noNegativeZero(value);
  };
  health.station = hold(health.station, STATION_MAX_ENERGY);
  health.witchpoint = hold(health.witchpoint, BUOY_MAX_ENERGY);
  health.navBuoy = hold(health.navBuoy, BUOY_MAX_ENERGY);
  return repaired;
}

/**
 * A buoy vector held inside `-limit..limit` per component. Not an object, or
 * any component not a finite number: the zero vector (a repair; the buoy rests
 * at its layout position). A component beyond the limit is clamped to it (a
 * repair). `-0` becomes 0 without a repair. The vector object is replaced only
 * when a value changes.
 */
function cleanBuoyVector(v: unknown, limit: number): Cleaned<Vec3 | null> {
  if (!isObject(v)) return { value: vec(0, 0, 0), repaired: true };
  const { x, y, z } = v;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof z !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z)
  ) {
    return { value: vec(0, 0, 0), repaired: true };
  }
  const hold = (c: number): number =>
    noNegativeZero(Math.min(limit, Math.max(-limit, c)));
  const repaired =
    Math.abs(x) > limit || Math.abs(y) > limit || Math.abs(z) > limit;
  const cx = hold(x);
  const cy = hold(y);
  const cz = hold(z);
  const changed = !Object.is(cx, x) || !Object.is(cy, y) || !Object.is(cz, z);
  return { value: changed ? vec(cx, cy, cz) : null, repaired };
}

/** Repair one buoy in place; true when a repair was needed. */
function sanitizeBuoy(buoys: BuoyStates, key: keyof BuoyStates): boolean {
  const current: unknown = buoys[key];
  if (!isObject(current)) {
    buoys[key] = createBuoyStates()[key];
    return true;
  }
  const buoy = buoys[key];
  let repaired = false;

  const offset = cleanBuoyVector(buoy.offset, MAX_BUOY_OFFSET);
  if (offset.value !== null) buoy.offset = offset.value;
  if (offset.repaired) repaired = true;
  const velocity = cleanBuoyVector(buoy.velocity, MAX_ENTITY_VELOCITY);
  if (velocity.value !== null) buoy.velocity = velocity.value;
  if (velocity.repaired) repaired = true;

  const energy: unknown = buoy.subentityEnergy;
  if (typeof energy !== "number" || !Number.isFinite(energy)) {
    buoy.subentityEnergy = BUOY_SUBENTITY_MAX_ENERGY;
    repaired = true;
  } else if (energy < 0) {
    buoy.subentityEnergy = 0;
    repaired = true;
  } else if (energy > BUOY_SUBENTITY_MAX_ENERGY) {
    buoy.subentityEnergy = BUOY_SUBENTITY_MAX_ENERGY;
    repaired = true;
  } else {
    buoy.subentityEnergy = noNegativeZero(energy);
  }

  const taking: unknown = buoy.subentityTakingDamage;
  if (typeof taking !== "boolean") {
    buoy.subentityTakingDamage = false;
    repaired = true;
  } else if (taking && buoy.subentityEnergy === 0) {
    // Oolite clears the routing when the subentity dies (ShipEntity.m:8187-8188).
    buoy.subentityTakingDamage = false;
    repaired = true;
  }
  return repaired;
}

/**
 * Repair `world.buoys` in place (Phase 18, PD-01, PD-02, T-18-39, T-18-51);
 * true when a repair was needed. A record or a buoy that is not an object is
 * replaced by the pristine one, and so is an offset or velocity that is not an
 * object. Per buoy:
 *  - an offset or velocity with a non-finite component becomes the zero
 *    vector (the buoy rests at its layout position); a component beyond
 *    `MAX_BUOY_OFFSET` or `MAX_ENTITY_VELOCITY` is clamped to it;
 *  - a non-finite `subentityEnergy` heals to `BUOY_SUBENTITY_MAX_ENERGY` 200,
 *    the same direction as `sanitizeStaticHealth` (heal to the maximum), a
 *    recorded choice: such input arrives only through the `?test=1` hook or a
 *    post-step corruption (review L742); a negative one becomes 0 and one above
 *    200 becomes 200;
 *  - `subentityTakingDamage` becomes false when it is not a boolean, and when
 *    the subentity is detached (energy 0), as Oolite clears it then.
 * `-0` becomes 0 without a repair. Never throws. Like the static-health repair,
 * it is counted in no hashed counter. It runs in `repairWorldFields` before
 * every world step and inside `hashWorld`, because the `?test=1` probe and the
 * acceptance detectors hash without stepping and `canon` throws on a
 * non-finite number.
 */
export function sanitizeBuoyStates(world: World): boolean {
  const current: unknown = world.buoys;
  if (!isObject(current)) {
    world.buoys = createBuoyStates();
    return true;
  }
  const witchpoint = sanitizeBuoy(world.buoys, "witchpoint");
  const navBuoy = sanitizeBuoy(world.buoys, "navBuoy");
  return witchpoint || navBuoy;
}

// ---------------------------------------------------------------------------
// The v5 world-level records (FOUND-20, plan 21-06): the station, the groups and
// the populator clock. Each sanitizer is total on any input shape, repairs in
// place and returns the number of repaired fields (0 for a valid record, and a
// second call right after a repair returns 0). `-0` becomes 0 without a repair.
// A repaired value is the record's pristine value, as the v5 entity fields do.

/** An integer in `min..MAX_UINT32`, the shape of a station mark or a group id. */
const isIdAtLeast = (v: unknown, min: number): v is EntityId =>
  typeof v === "number" &&
  Number.isSafeInteger(v) &&
  v >= min &&
  v <= MAX_UINT32;

/**
 * An id list held ascending, unique and at most `max` long, every id in
 * `min..MAX_UINT32`. Not an array: empty. An invalid id is dropped, a repeated
 * id is collapsed to one and the list is sorted, each keeping the valid
 * neighbours; the lowest `max` ids stay. `value` is null for a list that is
 * already clean, so the array identity survives.
 */
function cleanIdList(
  value: unknown,
  min: number,
  max: number,
): Cleaned<EntityId[] | null> {
  if (!Array.isArray(value)) return { value: [], repaired: true };
  const source = value as readonly unknown[];
  const kept: EntityId[] = [];
  for (const item of source) {
    if (isIdAtLeast(item, min)) kept.push(item);
  }
  kept.sort((a, b) => a - b);
  const clean = kept
    .filter((id, i) => i === 0 || id !== kept[i - 1])
    .slice(0, max);
  const same =
    clean.length === source.length &&
    clean.every((id, i) => Object.is(id, source[i]));
  return same
    ? { value: null, repaired: false }
    : { value: clean, repaired: true };
}

/**
 * Repair `world.station` in place; returns the repaired field count (at most
 * 9: `alert`, `launched`, `marks`, `launchBlockedUntil`, plan 25-12's
 * `target`, `distress`, `wakeAt`, `pending` and plan 34-04's `ecmDueTick`). A
 * record that is not an object is replaced by the pristine one (1). `alert`
 * outside the integers
 * 0 to 3 becomes green; `launched` outside the integers 0 to
 * `MAX_STATION_LAUNCHED` becomes 0; `marks` is repaired by `cleanIdList` (ids
 * from `PLAYER_ID` up: the player and the dynamic ships are the offenders a
 * station can mark); a present `launchBlockedUntil` outside the uint32 ticks
 * is removed (absent, its pristine value). Plan 25-12's fields follow the same
 * rule, each removed as a whole when malformed: a `target` that is no id from
 * the player's up, a `distress` that is not exactly an aggressor and a sender
 * (ids from the player's up) and a uint32 tick, a `wakeAt` outside the uint32
 * ticks, a `pending` that is no list. A list `pending` is repaired entry by
 * entry (`cleanStationPending`, plan 26-07): a malformed or surplus entry is
 * dropped and a stale traffic group removed, one repair in all, and a queue
 * left empty is removed. An empty `pending` is removed without a repair: it
 * means absent. An `ecmDueTick` outside the uint32 ticks is removed. Never
 * throws.
 */
export function sanitizeStation(world: World): number {
  const current: unknown = world.station;
  if (!isObject(current)) {
    world.station = createStationRecord();
    return 1;
  }
  const station = world.station;
  let count = 0;

  const alert: unknown = station.alert;
  if (
    typeof alert === "number" &&
    Number.isSafeInteger(alert) &&
    alert >= 0 &&
    alert <= STATION_ALERT_RED
  ) {
    station.alert = noNegativeZero(alert);
  } else {
    station.alert = STATION_ALERT_GREEN;
    count += 1;
  }

  const launched = cleanBoundedInteger(station.launched, MAX_STATION_LAUNCHED);
  station.launched = launched.value;
  if (launched.repaired) count += 1;

  const marks = cleanIdList(station.marks, PLAYER_ID, MAX_STATION_MARKS);
  if (marks.value !== null) station.marks = marks.value;
  if (marks.repaired) count += 1;

  // The launch block (plan 23-18): absent, or a uint32 tick. Anything else is
  // repaired to its pristine value, absent (plan 21-06's rule for a record
  // leaf), which never blocks.
  if (Object.hasOwn(station, "launchBlockedUntil")) {
    const block: unknown = station.launchBlockedUntil;
    if (
      typeof block === "number" &&
      Number.isSafeInteger(block) &&
      block >= 0 &&
      block <= MAX_UINT32
    ) {
      station.launchBlockedUntil = noNegativeZero(block);
    } else {
      delete station.launchBlockedUntil;
      count += 1;
    }
  }
  return count + sanitizeStationLaw(station, world.store.nextId);
}

/**
 * The optional station fields of plans 25-12 and 34-04: each malformed one
 * removed, one repair each; the launch queue is repaired entry by entry
 * (`cleanStationPending`, against the store's `nextId`).
 */
function sanitizeStationLaw(station: StationRecord, nextId: number): number {
  let count = 0;
  if (
    Object.hasOwn(station, "target") &&
    !isIdAtLeast(station.target, PLAYER_ID)
  ) {
    delete station.target;
    count += 1;
  }
  if (
    Object.hasOwn(station, "distress") &&
    !isStationDistress(station.distress)
  ) {
    delete station.distress;
    count += 1;
  }
  if (Object.hasOwn(station, "wakeAt") && !isIdAtLeast(station.wakeAt, 0)) {
    delete station.wakeAt;
    count += 1;
  }
  if (
    Object.hasOwn(station, "ecmDueTick") &&
    !isIdAtLeast(station.ecmDueTick, 0)
  ) {
    delete station.ecmDueTick;
    count += 1;
  }
  if (Object.hasOwn(station, "pending")) {
    const pending: unknown = station.pending;
    if (!Array.isArray(pending)) {
      delete station.pending;
      count += 1;
    } else if (pending.length === 0) {
      delete station.pending;
    } else {
      const queue = cleanStationPending(pending as readonly unknown[], nextId);
      if (queue !== null) {
        if (queue.length === 0) {
          delete station.pending;
        } else {
          station.pending = queue;
        }
        count += 1;
      }
    }
  }
  return count;
}

/**
 * The launch queue `pending` repaired (plan 26-07, T-26-15), or null when it
 * is valid as it stands (it keeps its array identity then). An entry that is
 * not exactly a queued launch (`isStationPendingEntry`) is dropped, as are the
 * traffic entries past the first `MAX_STATION_TRAFFIC_PENDING` and the other
 * entries past the first `MAX_STATION_PENDING`; the rest keep their order. A
 * traffic group not below `nextId` (a forged or stale id) is removed and its
 * entry kept, ungrouped.
 */
function cleanStationPending(
  pending: readonly unknown[],
  nextId: number,
): StationPending[] | null {
  const kept: StationPending[] = [];
  let traffic = 0;
  let others = 0;
  let changed = false;
  for (const entry of pending) {
    if (!isStationPendingEntry(entry)) {
      changed = true;
      continue;
    }
    if (entry.kind !== "traffic") {
      if (others >= MAX_STATION_PENDING) {
        changed = true;
        continue;
      }
      others += 1;
      kept.push(entry);
      continue;
    }
    if (traffic >= MAX_STATION_TRAFFIC_PENDING) {
      changed = true;
      continue;
    }
    traffic += 1;
    if (entry.group !== undefined && !(entry.group < nextId)) {
      changed = true;
      kept.push({
        kind: "traffic",
        roll: entry.roll,
        gate: entry.gate,
        member: entry.member,
      });
      continue;
    }
    kept.push(entry);
  }
  return changed ? kept : null;
}

/** Whether `value` has exactly the keys `keys`, each its own. */
function hasExactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  return (
    Object.keys(value).every((key) => keys.includes(key)) &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function isStationDistress(value: unknown): boolean {
  return (
    isObject(value) &&
    hasExactKeys(value, ["aggressor", "sender", "tick"]) &&
    isIdAtLeast(value["aggressor"], PLAYER_ID) &&
    isIdAtLeast(value["sender"], PLAYER_ID) &&
    isIdAtLeast(value["tick"], 0)
  );
}

/**
 * Whether `entry` is exactly one queued launch: a police or defence launch (a
 * known role and a target id from the player's up), a patrol launch (a known
 * role, no target) or a traffic launch (plan 26-07: a uint32 roll, a gate
 * index below `REPOP_GATE_COUNT`, a member 0 to `MAX_ESCORTS` and, when
 * present, a group id from `FIRST_DYNAMIC_ID` up, or `NO_ENTITY` for a
 * released escort).
 */
function isStationPendingEntry(entry: unknown): entry is StationPending {
  if (!isObject(entry)) return false;
  const role = entry["role"];
  switch (entry["kind"]) {
    case "police":
    case "defence":
      return (
        hasExactKeys(entry, ["kind", "role", "target"]) &&
        isPendingRole(role) &&
        isIdAtLeast(entry["target"], PLAYER_ID)
      );
    case "patrol":
      return hasExactKeys(entry, ["kind", "role"]) && isPendingRole(role);
    case "traffic":
      return (
        hasExactKeys(
          entry,
          Object.hasOwn(entry, "group")
            ? ["kind", "roll", "gate", "member", "group"]
            : ["kind", "roll", "gate", "member"],
        ) &&
        isIdAtLeast(entry["roll"], 0) &&
        isIntegerIn(entry["gate"], 0, REPOP_GATE_COUNT - 1) &&
        isIntegerIn(entry["member"], 0, MAX_ESCORTS) &&
        (!Object.hasOwn(entry, "group") ||
          entry["group"] === NO_ENTITY ||
          isIdAtLeast(entry["group"], FIRST_DYNAMIC_ID))
      );
    default:
      return false;
  }
}

function isPendingRole(role: unknown): boolean {
  return (STATION_PENDING_ROLES as readonly unknown[]).includes(role);
}

/** An integer in `min..max`. */
function isIntegerIn(v: unknown, min: number, max: number): boolean {
  return (
    typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max
  );
}

/**
 * Repair `world.groups` in place; returns 1 when the list changed, else 0. A
 * list that is not an array becomes empty. A record that is not an object, or
 * whose `id` or `leader` is not a dynamic entity id (101 up to `MAX_UINT32`;
 * a leader equal to its id is the founding leader and valid), is dropped,
 * except the main station's group `{ id: 3, leader: 3 }` (plan 25-12; a
 * record pairing 3 with another id is dropped); a
 * second record with an id already seen is dropped (the first is kept); the
 * rest is sorted ascending by id and cut to `MAX_WORLD_GROUPS` (the lowest ids
 * stay). Extra keys on a record are removed, except `memberOrder` (plan
 * 23.1-23): a value that is not an array is deleted; a list is read over the
 * group's members in `store.live` as `groupOrderOf` reads it (ids no member
 * has, entities of another group and repeats dropped, missing members
 * appended in ascending id) and deleted when that comes out strictly
 * ascending. A maintained list changes nothing and keeps its array identity.
 * `addedAsGroup` (plan 25-12) stays only as `true` on a dynamic group; any
 * other value, and the mark on the main station's group, is removed (one
 * repair for the whole list, as every other change).
 * The member map is built in one pass over `store.live`, only when some record
 * carries a list, so the per-tick repair stays cheap. Never throws.
 */
export function sanitizeGroups(world: World): number {
  const current: unknown = world.groups;
  if (!Array.isArray(current)) {
    world.groups = [];
    return 1;
  }
  const source = current as readonly unknown[];
  const seen = new Set<number>();
  const kept: {
    record: GroupRecord;
    order: unknown;
    hasOrder: boolean;
    mark: boolean;
  }[] = [];
  for (const item of source) {
    if (!isObject(item)) continue;
    const pair = groupRecordPair(item.id, item.leader);
    if (pair === undefined) continue;
    const { id, leader } = pair;
    if (seen.has(id)) continue;
    seen.add(id);
    kept.push({
      record: { id, leader },
      order: item.memberOrder,
      hasOrder: Object.hasOwn(item, "memberOrder"),
      mark: item.addedAsGroup === true && id !== STATION_GROUP_ID,
    });
  }
  kept.sort((a, b) => a.record.id - b.record.id);
  kept.length = Math.min(kept.length, MAX_WORLD_GROUPS);
  const members = kept.some((entry) => entry.hasOrder)
    ? groupMembersById(world)
    : undefined;
  for (const entry of kept) {
    const list = entry.order;
    if (!entry.hasOrder || !isUnknownArray(list)) continue;
    const order = orderOverMembers(list, members?.get(entry.record.id) ?? []);
    if (isStrictlyAscending(order)) continue;
    entry.record.memberOrder = isSameIdList(list, order) ? list : order;
  }
  for (const entry of kept) {
    if (entry.mark) entry.record.addedAsGroup = true;
  }
  const same =
    kept.length === source.length &&
    kept.every(({ record: group }, i) => {
      const record = source[i] as Record<string, unknown>;
      const keys =
        2 +
        (group.memberOrder === undefined ? 0 : 1) +
        (group.addedAsGroup === undefined ? 0 : 1);
      return (
        Object.keys(record).length === keys &&
        Object.is(record.id, group.id) &&
        Object.is(record.leader, group.leader) &&
        Object.is(record.memberOrder, group.memberOrder) &&
        Object.is(record.addedAsGroup, group.addedAsGroup)
      );
    });
  if (same) return 0;
  world.groups = kept.map((entry) => entry.record);
  return 1;
}

/**
 * `id` and `leader` as a group record's pair, or undefined when they make
 * none: both must be dynamic ids, or both the main station's group id
 * (`{ id: 3, leader: 3 }`, plan 25-12). The station leads no other group and
 * group 3 has no other leader.
 */
function groupRecordPair(
  id: unknown,
  leader: unknown,
): { id: EntityId; leader: EntityId } | undefined {
  if (id === STATION_GROUP_ID || leader === STATION_GROUP_ID) {
    return id === STATION_GROUP_ID && leader === STATION_GROUP_ID
      ? { id, leader }
      : undefined;
  }
  return isIdAtLeast(id, FIRST_DYNAMIC_ID) &&
    isIdAtLeast(leader, FIRST_DYNAMIC_ID)
    ? { id, leader }
    : undefined;
}

/** Whether `value` is an array, typed as a list of unknown items. */
function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/**
 * Whether `list` holds exactly the ids of `order`, element for element
 * (`Object.is`): then every item is an id and the list can be kept as it is.
 */
function isSameIdList(
  list: readonly unknown[],
  order: readonly EntityId[],
): list is EntityId[] {
  return (
    list.length === order.length &&
    order.every((id, i) => Object.is(id, list[i]))
  );
}

/** The members of every group in `store.live`, dead or not, ascending by id, keyed by group id. */
function groupMembersById(world: World): Map<EntityId, EntityId[]> {
  const members = new Map<EntityId, EntityId[]>();
  for (const entity of world.store.live) {
    if (entity.groupId === NO_ENTITY) continue;
    const list = members.get(entity.groupId);
    if (list === undefined) members.set(entity.groupId, [entity.id]);
    else list.push(entity.id);
  }
  return members;
}

/**
 * Repair `world.populator` in place; returns the repaired field count (at most
 * 2: `nextTick`, `rolls`). A record that is not an object is replaced by the
 * pristine one (1); each clock leaf that is not a uint32 becomes 0. Never
 * throws.
 */
export function sanitizePopulator(world: World): number {
  const current: unknown = world.populator;
  if (!isObject(current)) {
    world.populator = createPopulatorClock();
    return 1;
  }
  const populator = world.populator;
  const nextTick = cleanUint32(populator.nextTick);
  populator.nextTick = nextTick.value;
  const rolls = cleanUint32(populator.rolls);
  populator.rolls = rolls.value;
  return (nextTick.repaired ? 1 : 0) + (rolls.repaired ? 1 : 0);
}

/**
 * Repair `world.ecmBlasts` in place (FOUND-23, plan 34-04); returns 1 when the
 * list changed, else 0. A list that is not an array becomes empty. An entry
 * the parser would refuse is dropped (`isEcmBlast`, read against the store's
 * `nextId`; the owner need not be alive), as is a second blast of one owner
 * and start tick (the first stays); the rest keeps its order and is cut to its
 * first `MAX_ECM_BLASTS`. A valid list keeps its array identity. Never throws.
 */
export function sanitizeEcmBlasts(world: World): number {
  const current: unknown = world.ecmBlasts;
  if (!isUnknownArray(current)) {
    world.ecmBlasts = [];
    return 1;
  }
  if (current.length === 0) return 0;
  const nextId = world.store.nextId;
  const started = new Set<string>();
  const kept: EcmBlast[] = [];
  for (const entry of current) {
    if (kept.length >= MAX_ECM_BLASTS) break;
    if (!isEcmBlast(entry, nextId)) continue;
    const start = `${String(entry.ownerId)}:${String(entry.startTick)}`;
    if (started.has(start)) continue;
    started.add(start);
    kept.push(entry);
  }
  if (kept.length === current.length) return 0;
  world.ecmBlasts = kept;
  return 1;
}

/**
 * Whether `entry` is exactly one running blast: an owner that is the main
 * station or an issued id from the player's up, a bounded position, a uint32
 * start tick and 1 to `ECM_BLAST_PULSES` pulses left. The entry and its
 * position are records, never arrays with the right keys, as for the parser.
 */
function isEcmBlast(entry: unknown, nextId: number): entry is EcmBlast {
  if (
    !isObject(entry) ||
    isUnknownArray(entry) ||
    !hasExactKeys(entry, ["ownerId", "position", "startTick", "pulsesLeft"])
  ) {
    return false;
  }
  const { ownerId, position } = entry;
  return (
    (ownerId === MAIN_STATION_ID ||
      (isIdAtLeast(ownerId, PLAYER_ID) && ownerId < nextId)) &&
    isObject(position) &&
    !isUnknownArray(position) &&
    hasExactKeys(position, ["x", "y", "z"]) &&
    [position["x"], position["y"], position["z"]].every(
      (v) => typeof v === "number" && isBounded(v),
    ) &&
    isIdAtLeast(entry["startTick"], 0) &&
    isIntegerIn(entry["pulsesLeft"], 1, ECM_BLAST_PULSES)
  );
}
