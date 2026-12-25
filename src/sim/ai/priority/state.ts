// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The packed controller state of the priority AI (AI-02, Phase 23 D-24; plan
 * 23-08), as plain hashable data in `AiComponent.params`.
 *
 * Oolite's priority AI controller (`oolite-priorityai.js:38-63`, pin 7437f22)
 * keeps its state in closures (`parameters`, `lastCommSent`, the comms role
 * and personality), on itself (`__cache`, `__ltcache`, `__ltcachestart`), on
 * the ship's AI script (`oolite_intership`) and on the ship (the engine-side
 * ivars). The v5 snapshot bounds `params` to `MAX_AI_PARAMS_KEYS` (32) keys
 * and the sanitiser truncates past it (`src/sim/world/sanitize.ts:365-366`,
 * `src/sim/world/snapshot.ts:939`), so D-24 packs the state by lifetime into
 * the 31 keys of `PRIORITY_PARAM_KEYS` (a test caps the list at 31, one spare
 * under the 32; D-24's budget was 30, and plan 34-06 revised it with `msl`,
 * PROJECT.md row "World snapshot version 7"):
 *
 * - one `__cache` key (cleared only in `_reconsider`, `:202`, so a handler
 *   between two thinks reads what the last think cached, `distance()`
 *   `:786-790`) and one `__ltcache` key (60 s of game time, `:205-209`, its
 *   expiry tick first; the docking clearance point is folded in);
 * - the remembered references in one `refs` array; the scan results in one
 *   `scan` array, because `oolite_scanResults` persists in `parameters` until
 *   the next `configurationCheckScanner` (`:4203-4213`) and is not a per-think
 *   memo; the engine-side ticks in one `timers` array;
 * - `comm` = the constructor's controller scalars `[lastCommSent,
 *   lastCommHeard, playerRoleKnown]` (`:58-63`); no `alert` slot, because the
 *   view derives `alertCondition` (plan 23-34);
 * - `msl` = `[ecmDueTick, launchAdjust]` (plan 34-06, FOUND-23): the tick of
 *   the ship's own E.C.M. and the missile's launch-adjust flag. It is a key of
 *   its own, and `timers` was not lengthened, because a longer `timers` tuple
 *   would change the stored array, and so the hash, of every ship that has
 *   one. `msl` is stored only while one of its entries is not at its default,
 *   so an AI that never set one has the params it had before.
 *
 * D-24's "nothing private goes into `cd`, `prole` or `crp`" reads as "no new
 * private slot": no slot added here goes into the shared keys. `cd`'s
 * `cargodemandpaid`, which Oolite writes only on the ship itself while other
 * ships read it (`:1638`), is not cross-writable (plan 23-06 refuses it
 * cross-ship); `oolite_cargoDropped` is cross-writable with the value 0 only,
 * the group reset of `configurationForgetCargoDemand` (`:4808-4815`; the D-22
 * amendment of plan 23.1-11).
 *
 * An absent key or a malformed value reads as the documented default; a
 * packed array uses -1 (0 for an entity reference) for an unset entry.
 *
 * ## Engine-side and script-side state (round-2 R2-H2)
 *
 * | Side     | Keys and entries                                                    | Gate              | The start |
 * |----------|---------------------------------------------------------------------|-------------------|-----------|
 * | identity | `tree`                                                              | the builder       | keeps     |
 * | engine   | `fire`, `def`, `lead`, `timers`, `msl`, `refs` 3-4, `gp` 1, `dock` 1-4 | `isPriorityBuilt` | keeps  |
 * | script   | `beh`, `hs`, `tgt`, `stn`, `pln`, `wpgen`, `wp`, `wpi`, `wpcur`, `ws`, `dist`, `icpt`, `lurk`, `cscd`, `ff`, `scan`, `comm`, `__cache`, `__ltcache`, `refs` 0-2 and 5, `gp` 0, `dock` 0 | `isStarted` | resets |
 * | shared   | `cd`, `prole`, `crp` (D-23, `SHARED_PARAM_KEYS`)                    | `isStarted`       | resets    |
 *
 * Oolite's constructor never touches the engine-side ivars (`_primaryAggressor`,
 * `_foundTarget`, `_defenseTargets`, `messageTime`, the launch delay,
 * `_maxEscortCount`, `_primaryTarget`), so the engine-side accessors act on any
 * priority-built component, started or not: a launch end written before the
 * start (plan 23-18) and the escort capacity written at spawn (plan 23-24)
 * survive it. Every accessor is total and a no-op on any other component.
 *
 * ## The write-through rule (round-2 R2-M7)
 *
 * Accessors read and write `params` at call time. No engine or port function
 * holds a decoded `PriorityState`, or a slot value it will write back, across
 * a `ctx.ctl` call: an event delivered inline during the call (D-21, plan
 * 23-11) may write the same slot, and a stale copy written afterwards would
 * erase it. Read through the accessors where a value is used and write at
 * once. `readState` and `writeState` serve the start and the round trip only.
 *
 * ## The liveness rule of `def`
 *
 * `def` may hold ids that are no longer live, as Oolite's `_defenseTargets` is
 * a weak set that drops dead references when it is counted or tested
 * (`OOWeakSet.m:129-138`, `:214-235`) and that the JS getter validates
 * (`OOJSShip.m:708-710`). Every `def` reader and writer takes a liveness check
 * from its caller, and it is one rule, the one `WorldView.isValid` states
 * (`src/sim/world/view.ts:96`: true exactly when `body(id)` is defined). AI
 * code passes it as the closure `(id) => ctx.view.isValid(id)`, never as the
 * bare method (`isValid` is a method of the interface, so
 * `@typescript-eslint/unbound-method` rejects it); world code passes a closure
 * over its view or, without a view, a function with that same definition
 * (plans 23-06, 23-11 and 23-35). Readers filter through it and
 * `addDefenseTarget` counts live ids only against `MAX_DEFENSE_TARGETS`; every
 * write first drops the ids it rejects (round-3 R3-M1, `addDefenseTarget:`
 * counts before it adds, `ShipEntity.m:9669-9672`), so the stored array never
 * holds more than 24 ids, never reaches the sanitiser's 64-element truncation
 * (`src/sim/world/sanitize.ts:309-311`), and a snapshot round trip never
 * changes it.
 *
 * This module recognises a priority component by its own keys, never by the AI
 * key: `isPriorityBuilt` and `isStarted`, each defined once here.
 */

import type { Vec3 } from "../../math.js";
import type { EntityId } from "../../world/ids.js";
import type { AiComponent, ParamValue } from "../types.js";
import { MSL_DEFAULTS, isParamAtRest } from "../types.js";

/**
 * Oolite's `MAX_TARGETS` (`ShipEntity.h:38`): at most 24 defense targets. A
 * test pins it at or below `MAX_SNAPSHOT_PARAM_LENGTH` (the AI zone does not
 * import `world/limits.ts`).
 */
export const MAX_DEFENSE_TARGETS = 24;

/** Oolite's `MAX_SCAN_NUMBER` (`ShipEntity.h:99`): a scan reports at most 32 ships. */
export const MAX_SCAN_RESULTS = 32;

/**
 * The v5 params bounds, mirrored because the AI zone may not import
 * `world/limits.ts`; `tests/sim/ai/priority-params.test.ts` pins each against
 * the real constant (`MAX_ENTITY_MAGNITUDE`, `MAX_SNAPSHOT_PARAM_LENGTH`,
 * `MAX_SNAPSHOT_STRING_LENGTH`).
 */
export const PARAM_NUMBER_MAGNITUDE = 1e12;
export const PARAM_ARRAY_LENGTH = 64;
export const PARAM_STRING_LENGTH = 128;

/** The largest entity id or tick an entry holds (uint32, as `MAX_AI_TICK`). */
const MAX_ID = 0xffffffff;

/** The `params` keys of the priority AI, frozen, in documentation order (at most 31: D-24, revised by plan 34-06). */
export const PRIORITY_PARAM_KEYS = Object.freeze([
  "tree",
  "beh",
  "hs",
  "fire",
  "tgt",
  "def",
  "stn",
  "pln",
  "dock",
  "wpgen",
  "wp",
  "wpi",
  "wpcur",
  "lead",
  "cd",
  "comm",
  "crp",
  "ws",
  "dist",
  "icpt",
  "refs",
  "lurk",
  "cscd",
  "gp",
  "ff",
  "prole",
  "__cache",
  "__ltcache",
  "scan",
  "timers",
  "msl",
] as const);

export type PriorityParamKey = (typeof PRIORITY_PARAM_KEYS)[number];

/** The persisted shape of one key. */
export type PriorityParamShape =
  /** A closed id string (at most 128 code units). */
  | "id"
  /** A finite number: an entity id, a tick, a count. */
  | "number"
  /** A boolean. */
  | "flag"
  /** A flat array of finite numbers. */
  | "numbers"
  /** A flat array of strings. */
  | "strings";

/** Who owns a key: see the side table in the module header. */
export type PrioritySlotSide =
  "identity" | "engine" | "script" | "shared" | "mixed";

/** One key's documentation and its decoding contract. */
export interface PrioritySlotSource {
  readonly shape: PriorityParamShape;
  readonly side: PrioritySlotSide;
  /** For an array: its exact length (a packed tuple). */
  readonly length?: number;
  /** For an array without an exact length: its longest legal length (64 when absent). */
  readonly maxLength?: number;
  /**
   * For a packed tuple whose entries have a domain of their own: the largest
   * value of each entry, which is then an integer from 0 to it. The snapshot
   * codec checks a params number for its size only, so a tuple with an entry
   * outside this domain is malformed here.
   */
  readonly entryMax?: readonly number[];
  /** The Oolite parameter or controller state it stores (pin 7437f22). */
  readonly oolite: string;
}

/**
 * Each key's shape, side and Oolite source (`oolite-priorityai.js` at pin
 * 7437f22 unless named). `tests/sim/ai/priority-params.test.ts` pins this
 * table against the key list.
 */
export const PRIORITY_PARAM_SOURCES = Object.freeze({
  tree: {
    shape: "id",
    side: "identity",
    oolite:
      "the priority list a role script gives the controller (`priorityList`, :56, set by `setPriorities` :567), selected here by tree id; the tree start runs from it",
  },
  beh: {
    shape: "id",
    side: "script",
    oolite:
      "the current behaviour function (`applyHandlers` follows it; ARCHITECTURE 4.1)",
  },
  hs: {
    shape: "id",
    side: "script",
    oolite:
      "the active handler set built per behaviour (`applyHandlers`, :255-295); absent after `setPriorities` (`applyHandlers({})`, :570)",
  },
  fire: {
    shape: "flag",
    side: "engine",
    oolite:
      "the switch that gives the steering ctx.fire and ctx.fireAft; written true at creation for every priority ship, armed or not (rule A3, plan 23.1-18; CBT-19, plan 23.1-20)",
  },
  tgt: {
    shape: "number",
    side: "script",
    oolite: "oolite_rememberedTarget (:2621, :3332)",
  },
  def: {
    shape: "numbers",
    side: "engine",
    maxLength: MAX_DEFENSE_TARGETS,
    oolite:
      "ship.defenseTargets (:1229, :1531, :1620), Oolite's weak set `_defenseTargets` (OOWeakSet.m:129-138): at most MAX_DEFENSE_TARGETS (24, ShipEntity.h:38) ids, the dead ones dropped on every write",
  },
  stn: {
    shape: "number",
    side: "script",
    oolite: "oolite_selectedStation (:1884, :4264)",
  },
  pln: {
    shape: "number",
    side: "script",
    oolite: "oolite_selectedPlanet (:1872, :4223)",
  },
  dock: {
    shape: "numbers",
    side: "mixed",
    length: 5,
    oolite:
      "[oolite_dockingStation (:2971, :4732; script), then the stand-in's current docking instruction (engine; RESEARCH 'Where the instruction state lives', plan 23-17): stage, matchRotation, speed, range]",
  },
  wpgen: {
    shape: "id",
    side: "script",
    oolite:
      "the waypoint generator closure (`waypointgenerator`, :62, :2789, :5213): stationPatrol, witchpointPatrol or spacelanePatrol",
  },
  wp: {
    shape: "numbers",
    side: "script",
    oolite: "oolite_waypoints (:2789, :5213), flat [x,y,z,...]",
  },
  wpi: {
    shape: "number",
    side: "script",
    oolite: "the index into oolite_waypoints (ARCHITECTURE 4.2)",
  },
  wpcur: {
    shape: "numbers",
    side: "script",
    length: 4,
    oolite:
      "oolite_waypoint and oolite_waypointRange (:6482-6483, :6631-6632): [x, y, z, range]",
  },
  lead: {
    shape: "number",
    side: "engine",
    oolite:
      "the group leader hint, re-validated at use (ship.group.leader, :1178; the group is engine state the constructor never touches)",
  },
  cd: {
    shape: "numbers",
    side: "shared",
    length: 5,
    oolite:
      "oolite_intership cargo demand and oolite_cargoDropped: [cargodemand (:2138, :3681), cargodemanded (:2042, :3672), cargodemandmet (:2044, :2081), cargodemandpaid (:1519, :3460), oolite_cargoDropped (:5008, :5608)], -1 unset",
  },
  comm: {
    shape: "numbers",
    side: "script",
    length: 3,
    oolite:
      "the constructor's controller scalars (:58-63): [lastCommSent, lastCommHeard (:393, :454) in comms-clock ticks (the world tick plus the view's `commsClockStart`), playerRoleKnown (0 after the constructor, whose `this.playerRole = this.playerRoleAssessment()` stores undefined; 1 once `playerRoleAssessment` ran outside it, :1316-1322)]",
  },
  crp: {
    shape: "strings",
    side: "shared",
    length: 2,
    oolite:
      "commsRole and commsPersonality (:60-61, :480, :558): [role, personality], 'generic' after the constructor",
  },
  ws: {
    shape: "numbers",
    side: "script",
    length: 3,
    oolite:
      "the witchspace plan: [oolite_witchspaceEntry tick (:3105), oolite_witchspaceDestination system id (:1256, :4337; -1 for null, -2 for an explicit -1, :1250, :1266), oolite_witchspaceWormhole id (:2661, :5651)]",
  },
  dist: {
    shape: "numbers",
    side: "script",
    length: 3,
    oolite:
      "the distress trio (:2602-2604, :5055-5057): [oolite_distressSender, oolite_distressAggressor, oolite_distressTimestamp]",
  },
  icpt: {
    shape: "numbers",
    side: "script",
    length: 4,
    oolite:
      "oolite_interceptTarget and oolite_interceptCoordinates (:5720-5721): [target, x, y, z]",
  },
  refs: {
    shape: "numbers",
    side: "mixed",
    length: 6,
    oolite:
      "the remembered references, 0 for none: [oolite_lastFleeing (:3230), oolite_lastAssist (:5324), oolite_lastPirateVictim (:3690) (script), the primary aggressor `_primaryAggressor` and the found target `_foundTarget` (engine, ShipEntityAI.m), oolite_scanResultSpecific (:4212, script)]",
  },
  lurk: {
    shape: "numbers",
    side: "script",
    length: 3,
    oolite: "oolite_pirateLurk (:4605), the pirate lurk point: [x, y, z]",
  },
  cscd: {
    shape: "numbers",
    side: "script",
    length: 3,
    oolite:
      "oolite_cascadeDetected (:5017), the cascade weapon position: [x, y, z]; absent when none",
  },
  gp: {
    shape: "numbers",
    side: "mixed",
    length: 2,
    oolite:
      "[oolite_groupPower (:1471, :1476; script, -1 unset), the escort capacity `_maxEscortCount` (engine; read by the AI as ship.maxEscorts, :2392; its value comes from the spawn, plan 23-24, ShipEntity.m:1644-1678)]",
  },
  ff: {
    shape: "flag",
    side: "script",
    oolite: "oolite_playerFriendlyFireAlready (:1019)",
  },
  prole: {
    shape: "id",
    side: "shared",
    oolite:
      "oolite_intership.oolite_player_role (:1182-1201), the player role (an entry of player.roleWeights) this group decided",
  },
  __cache: {
    shape: "numbers",
    side: "script",
    length: 10,
    oolite:
      "this.__cache (:48, cleared only in _reconsider :202): [position set (-1/1), x, y, z (:786-790), odds kind (-1 unset, 0 finite, 1 +Infinity, 2 NaN, 3 -Infinity), odds (:1165), conditionInCombat (:1516), conditionCanScoopCargo (:2492-2495), friendlyStationExists (:1820-1824) as -1/0/1, wormholeNearby (:2017, -1 unset)]",
  },
  __ltcache: {
    shape: "numbers",
    side: "script",
    length: 17,
    oolite:
      "this.__ltcache and __ltcachestart (:49-50, :205-209): [expiry tick (the first tick past __ltcachestart), then one slot per long-term key, -1 unset: nearestStation, homeStation (0 for null), cruiseSpeed, fineThreshold, conditionCargoIsProfitableHere, conditionScannerContainsSalvageForGroup, conditionSuppliesLow, considerWitchspaceFlee (0 unset, else 1 or -1), witchspaceflee (expiry tick), sentDistressMessage, shipInRoleCategory, assassinPlayer, then the docking clearance point dockingclearpos (:2991): set (-1/1), x, y, z]",
  },
  scan: {
    shape: "numbers",
    side: "script",
    maxLength: MAX_SCAN_RESULTS,
    oolite:
      "oolite_scanResults (:4203-4213), persistent in `parameters` until the next scan: at most 32 ids (MAX_SCAN_NUMBER); absent for null",
  },
  timers: {
    shape: "numbers",
    side: "engine",
    length: 9,
    oolite:
      "engine-side ticks, 0 for none: [the message expiry `messageTime` (ShipEntityAI.m), the launch end (the launch delay, DockEntity.m:847; plan 23-18), the expiry tick of a held wormhole target (`_primaryTarget` after `addTarget:whole`, ShipEntityAI.m:615-626, :1428-1435; plan 23-19)], then the virtual wormhole the ship was given (plan 23-19, D-02; WormholeEntity.m:146-183): [its reference (the id of the ship that opened it, 0 for none), its destination system, its `expiry_time` in clock seconds, its position x, y, z]",
  },
  msl: {
    shape: "numbers",
    side: "engine",
    length: 2,
    entryMax: [MAX_ID, 1],
    oolite:
      "[the tick at which the ship's own E.C.M. fires, 0 for none (the ship's E.C.M. timer runs beside its script; written from Phase 38), oolite_flag_launchAdjustMissile as 0 or 1 (set by the missile script when the missile spawns with its target in its aft arc, Resources/AIs/oolite-missileAI.js:42-45, and cleared at the first reconsideration by configurationMissileAdjustLaunch, :4373; written from Phase 35)]; the key is absent while both entries are 0 (plan 34-06)",
  },
} as const satisfies Readonly<Record<PriorityParamKey, PrioritySlotSource>>);

type SourceOf<K extends PriorityParamKey> = (typeof PRIORITY_PARAM_SOURCES)[K];

/** The decoded value of one shape. */
type DecodedShape<S extends PriorityParamShape> = S extends "id"
  ? string
  : S extends "number"
    ? number
    : S extends "flag"
      ? boolean
      : S extends "numbers"
        ? readonly number[]
        : readonly string[];

/**
 * The decoded state: every key's value, or null when it is absent or
 * malformed (Oolite's `null` or `undefined`: the documented default).
 */
export type PriorityState = {
  readonly [K in PriorityParamKey]: DecodedShape<SourceOf<K>["shape"]> | null;
};

// ---------------------------------------------------------------------------
// Recognition

/** True for a component `createPriorityAi` built: its own `tree` is a string. */
export function isPriorityBuilt(ai: AiComponent): boolean {
  return typeof ownValue(ai.params, "tree") === "string";
}

/**
 * True once the initialisation think ran Oolite's constructor: the component
 * is priority-built and its own `__ltcache` key is present (as
 * `oolite_intership` exists only after `:52`).
 */
export function isStarted(ai: AiComponent): boolean {
  return isPriorityBuilt(ai) && Object.hasOwn(ai.params, "__ltcache");
}

// ---------------------------------------------------------------------------
// Decoding and encoding

function ownValue(
  params: Record<string, ParamValue>,
  key: string,
): ParamValue | undefined {
  return Object.hasOwn(params, key) ? params[key] : undefined;
}

/** A number the v5 params domain holds: finite, magnitude at most 1e12. */
export function isParamNumber(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= PARAM_NUMBER_MAGNITUDE
  );
}

function isParamString(value: unknown): value is string {
  return typeof value === "string" && value.length <= PARAM_STRING_LENGTH;
}

/** -0 written as 0, so the sanitiser never sees a change. */
function plain(value: number): number {
  return value === 0 ? 0 : value;
}

function arrayFits(
  source: PrioritySlotSource,
  list: readonly unknown[],
): boolean {
  if (source.length !== undefined) return list.length === source.length;
  return list.length <= (source.maxLength ?? PARAM_ARRAY_LENGTH);
}

/** True unless the key bounds its entries (`entryMax`) and one is outside its bound. */
function entriesInDomain(
  source: PrioritySlotSource,
  list: readonly number[],
): boolean {
  const { entryMax } = source;
  if (entryMax === undefined) return true;
  return list.every((value, index) => {
    const max = entryMax[index];
    return (
      max !== undefined && Number.isInteger(value) && value >= 0 && value <= max
    );
  });
}

type Decoded =
  string | number | boolean | readonly number[] | readonly string[] | null;

/** One key's decoded value, or null for absent or malformed. */
function decodeSlot(source: PrioritySlotSource, value: unknown): Decoded {
  switch (source.shape) {
    case "id":
      return isParamString(value) ? value : null;
    case "number":
      return isParamNumber(value) ? value : null;
    case "flag":
      return typeof value === "boolean" ? value : null;
    case "numbers":
      return Array.isArray(value) &&
        arrayFits(source, value) &&
        value.every(isParamNumber) &&
        entriesInDomain(source, value)
        ? value
        : null;
    case "strings":
      return Array.isArray(value) &&
        arrayFits(source, value) &&
        value.every(isParamString)
        ? value
        : null;
  }
}

/** The decoded value of `key` in `params` (null when absent or malformed). */
export function readSlot<K extends PriorityParamKey>(
  params: Record<string, ParamValue>,
  key: K,
): PriorityState[K] {
  return decodeSlot(
    PRIORITY_PARAM_SOURCES[key],
    ownValue(params, key),
  ) as PriorityState[K];
}

/**
 * Store `list` under `key`, on both ways a list is stored (`writeSlot`, which
 * `writeState` uses, and `setTupleEntries`, which `writeEntry` uses). An `msl`
 * with both entries at their defaults is removed (`isParamAtRest`, plan 34-06,
 * D-02), so never set, set then cleared, and cleared then restored give the
 * same params. Every other list is stored as it is.
 */
function storeList(
  params: Record<string, ParamValue>,
  key: PriorityParamKey,
  list: readonly (number | string)[],
): void {
  if (isParamAtRest(key, list)) {
    Reflect.deleteProperty(params, key);
    return;
  }
  params[key] = list;
}

/**
 * Write `value` under `key` as a fresh copy; null or a malformed value deletes
 * the key, and so does an `msl` at its defaults (`storeList`).
 */
export function writeSlot<K extends PriorityParamKey>(
  params: Record<string, ParamValue>,
  key: K,
  value: PriorityState[K],
): void {
  const decoded = decodeSlot(PRIORITY_PARAM_SOURCES[key], value);
  if (decoded === null) {
    Reflect.deleteProperty(params, key);
  } else if (typeof decoded === "number") {
    params[key] = plain(decoded);
  } else if (typeof decoded === "string" || typeof decoded === "boolean") {
    params[key] = decoded;
  } else {
    storeList(
      params,
      key,
      decoded.map((item: number | string) =>
        typeof item === "number" ? plain(item) : item,
      ),
    );
  }
}

/** Every key decoded from `params`; never throws, whatever `params` holds. */
export function readState(params: Record<string, ParamValue>): PriorityState {
  const state: Partial<Record<PriorityParamKey, Decoded>> = {};
  for (const key of PRIORITY_PARAM_KEYS) state[key] = readSlot(params, key);
  return state as PriorityState;
}

/** Write every key of `state` into `params`, inside the v5 bounds; other keys are left alone. */
export function writeState(
  params: Record<string, ParamValue>,
  state: PriorityState,
): void {
  for (const key of PRIORITY_PARAM_KEYS) writeSlot(params, key, state[key]);
}

// ---------------------------------------------------------------------------
// The witchspace destination (`ws` index 1)

/** The `ws` entry for Oolite's null destination (unset): -1. */
export const WS_DESTINATION_NULL = -1;

/**
 * The `ws` entry for Oolite's explicit -1 destination, which
 * `setWitchspaceRouteTo` writes for the current system and for a system with
 * no route (`oolite-priorityai.js:1250`, `:1266`). Oolite keeps it apart from
 * null: `System.infoForSystem` takes -1 as a system id (`kOOMinimumSystemID`,
 * `OOTypes.h:188`) whose chart coordinates are the origin
 * (`OOSystemDescriptionManager.m:470-475`), and `destID == null` is false for
 * it (`:3045`), where null reads as system 0 (`JS_ValueToInt32`). Review
 * finding F3.
 */
export const WS_DESTINATION_MINUS_ONE = -2;

/** `oolite_witchspaceDestination` from the `ws` entry: null, Oolite's -1, or a system id. */
export function witchspaceDestinationOf(entry: number): number | null {
  if (entry === WS_DESTINATION_MINUS_ONE) return -1;
  return entry < 0 ? null : entry;
}

/** The `ws` entry for `oolite_witchspaceDestination` (null, -1 or a system id). */
export function witchspaceDestinationEntry(destination: number | null): number {
  if (destination === null) return WS_DESTINATION_NULL;
  return destination === -1 ? WS_DESTINATION_MINUS_ONE : destination;
}

// ---------------------------------------------------------------------------
// Packed entries

/** How an entry's value is validated on write. */
type EntryKind =
  /** An entity id or a tick: an integer in 0..uint32. */
  | "id"
  /** Any finite number inside the params magnitude. */
  | "number";

interface EntrySlot {
  readonly key: TupleKey;
  readonly index: number;
  readonly side: "engine" | "script";
  readonly kind: EntryKind;
}

/** The tuple keys and the defaults of their entries. */
const TUPLE_DEFAULTS = Object.freeze({
  dock: Object.freeze([0, 0, 0, 0, 0]),
  cd: Object.freeze([-1, -1, -1, -1, -1]),
  comm: Object.freeze([0, 0, 0]),
  refs: Object.freeze([0, 0, 0, 0, 0, 0]),
  gp: Object.freeze([-1, 0]),
  timers: Object.freeze([0, 0, 0, 0, 0, 0, 0, 0, 0]),
  msl: MSL_DEFAULTS,
  __cache: Object.freeze([-1, 0, 0, 0, -1, 0, -1, -1, -1, -1]),
  __ltcache: Object.freeze([
    0, -1, -1, -1, -1, -1, -1, -1, 0, -1, -1, -1, -1, -1, 0, 0, 0,
  ]),
} satisfies Partial<Record<PriorityParamKey, readonly number[]>>);

type TupleKey = keyof typeof TUPLE_DEFAULTS;

/** Every named entry of a packed tuple: its key, index, side and kind. */
const ENTRIES = Object.freeze({
  dockingStation: { key: "dock", index: 0, side: "script", kind: "id" },
  dockStage: { key: "dock", index: 1, side: "engine", kind: "number" },
  dockMatchRotation: { key: "dock", index: 2, side: "engine", kind: "number" },
  dockSpeed: { key: "dock", index: 3, side: "engine", kind: "number" },
  dockRange: { key: "dock", index: 4, side: "engine", kind: "number" },
  cargodemand: { key: "cd", index: 0, side: "script", kind: "number" },
  cargodemanded: { key: "cd", index: 1, side: "script", kind: "number" },
  cargodemandmet: { key: "cd", index: 2, side: "script", kind: "number" },
  cargodemandpaid: { key: "cd", index: 3, side: "script", kind: "number" },
  cargoDropped: { key: "cd", index: 4, side: "script", kind: "number" },
  lastCommSent: { key: "comm", index: 0, side: "script", kind: "id" },
  lastCommHeard: { key: "comm", index: 1, side: "script", kind: "id" },
  playerRoleKnown: { key: "comm", index: 2, side: "script", kind: "id" },
  lastFleeing: { key: "refs", index: 0, side: "script", kind: "id" },
  lastAssist: { key: "refs", index: 1, side: "script", kind: "id" },
  lastPirateVictim: { key: "refs", index: 2, side: "script", kind: "id" },
  primaryAggressor: { key: "refs", index: 3, side: "engine", kind: "id" },
  foundTarget: { key: "refs", index: 4, side: "engine", kind: "id" },
  scanResultSpecific: { key: "refs", index: 5, side: "script", kind: "id" },
  groupPower: { key: "gp", index: 0, side: "script", kind: "number" },
  maxEscorts: { key: "gp", index: 1, side: "engine", kind: "id" },
  messageExpiryTick: { key: "timers", index: 0, side: "engine", kind: "id" },
  launchEndTick: { key: "timers", index: 1, side: "engine", kind: "id" },
  wormholeTargetUntil: { key: "timers", index: 2, side: "engine", kind: "id" },
  heldWormholeRef: { key: "timers", index: 3, side: "engine", kind: "id" },
  heldWormholeDestination: {
    key: "timers",
    index: 4,
    side: "engine",
    kind: "id",
  },
  heldWormholeExpiry: {
    key: "timers",
    index: 5,
    side: "engine",
    kind: "number",
  },
  heldWormholeX: { key: "timers", index: 6, side: "engine", kind: "number" },
  heldWormholeY: { key: "timers", index: 7, side: "engine", kind: "number" },
  heldWormholeZ: { key: "timers", index: 8, side: "engine", kind: "number" },
  ecmDueTick: { key: "msl", index: 0, side: "engine", kind: "id" },
  launchAdjust: { key: "msl", index: 1, side: "engine", kind: "id" },
} satisfies Record<string, EntrySlot>);

/** The name of one packed entry (an accessor name, never a params key). */
export type PriorityEntryName = keyof typeof ENTRIES;

/** Every packed entry name. */
export const PRIORITY_ENTRY_NAMES = Object.freeze(
  Object.keys(ENTRIES) as PriorityEntryName[],
);

/** The side of a packed entry: engine-side entries act before the start. */
export function entrySide(name: PriorityEntryName): "engine" | "script" {
  return ENTRIES[name].side;
}

function gate(ai: AiComponent, side: "engine" | "script"): boolean {
  return side === "engine" ? isPriorityBuilt(ai) : isStarted(ai);
}

function tupleOf(ai: AiComponent, key: TupleKey): readonly number[] {
  return readSlot(ai.params, key) ?? TUPLE_DEFAULTS[key];
}

function setTupleEntries(
  ai: AiComponent,
  key: TupleKey,
  writes: readonly (readonly [number, number])[],
): void {
  const next = [...tupleOf(ai, key)];
  for (const [index, value] of writes) next[index] = plain(value);
  storeList(ai.params, key, next);
}

function validEntry(kind: EntryKind, value: number): boolean {
  return kind === "id"
    ? Number.isInteger(value) && value >= 0 && value <= MAX_ID
    : isParamNumber(value);
}

function entryDefault(slot: EntrySlot): number {
  return TUPLE_DEFAULTS[slot.key][slot.index] ?? 0;
}

/** The value of a packed entry; its default when the gate refuses or the key is absent or malformed. */
export function readEntry(ai: AiComponent, name: PriorityEntryName): number {
  const slot: EntrySlot = ENTRIES[name];
  if (!gate(ai, slot.side)) return entryDefault(slot);
  return tupleOf(ai, slot.key)[slot.index] ?? entryDefault(slot);
}

/**
 * Write one packed entry, leaving every other entry and key as it was (a
 * malformed tuple is rebuilt from its defaults). A no-op when the gate refuses
 * or `value` is outside the entry's domain; the entry's default is always
 * accepted.
 */
export function writeEntry(
  ai: AiComponent,
  name: PriorityEntryName,
  value: number,
): void {
  const slot: EntrySlot = ENTRIES[name];
  if (!gate(ai, slot.side)) return;
  if (value !== entryDefault(slot) && !validEntry(slot.kind, value)) return;
  const source: PrioritySlotSource = PRIORITY_PARAM_SOURCES[slot.key];
  const max = source.entryMax?.[slot.index];
  if (max !== undefined && value > max) return;
  setTupleEntries(ai, slot.key, [[slot.index, value]]);
}

const GENERIC = "generic";

// ---------------------------------------------------------------------------
// Engine-side accessors (any priority-built component, started or not)

/** `_primaryAggressor` (ShipEntityAI.m), the last ship to attack; 0 for none. */
export function primaryAggressor(ai: AiComponent): EntityId {
  return readEntry(ai, "primaryAggressor");
}
export function setPrimaryAggressor(ai: AiComponent, id: EntityId): void {
  writeEntry(ai, "primaryAggressor", id);
}

/** `_foundTarget` (ShipEntityAI.m), the target a scan found; 0 for none. */
export function foundTarget(ai: AiComponent): EntityId {
  return readEntry(ai, "foundTarget");
}
export function setFoundTarget(ai: AiComponent, id: EntityId): void {
  writeEntry(ai, "foundTarget", id);
}

/** `messageTime` (ShipEntityAI.m): the comms message expiry as a tick, 0 for none. */
export function messageExpiryTick(ai: AiComponent): number {
  return readEntry(ai, "messageExpiryTick");
}
export function setMessageExpiryTick(ai: AiComponent, tick: number): void {
  writeEntry(ai, "messageExpiryTick", tick);
}

/**
 * The launch end (`launch_time + launch_delay`, DockEntity.m:847) as a tick,
 * 0 for none; written before the start by plan 23-18.
 */
export function launchEndTick(ai: AiComponent): number {
  return readEntry(ai, "launchEndTick");
}
export function setLaunchEndTick(ai: AiComponent, tick: number): void {
  writeEntry(ai, "launchEndTick", tick);
}

/**
 * The expiry tick of the wormhole `addTarget:whole` made the primary target
 * (`_primaryTarget`, ShipEntityAI.m:615-626, :1428-1435; round-3 R3-M4), 0 for
 * none: plan 23-19 writes it before `wormholeSuggested`, plan 23-35's target
 * clear reads it.
 */
export function wormholeTargetUntil(ai: AiComponent): number {
  return readEntry(ai, "wormholeTargetUntil");
}
export function setWormholeTargetUntil(ai: AiComponent, tick: number): void {
  writeEntry(ai, "wormholeTargetUntil", tick);
}

/**
 * The virtual wormhole a ship was given when its leader jumped (plan 23-19,
 * D-02): Wegolite keeps no wormhole entity, so each follower holds its own
 * copy of the one its leader opened (`WormholeEntity.m:146-183`), in the
 * engine side of `timers`.
 */
export interface HeldWormhole {
  /** The reference the AI holds (`oolite_witchspaceWormhole`): the opener's id, never 0. */
  readonly ref: EntityId;
  /** The destination system id. */
  readonly destination: number;
  /** `expiry_time`, in clock seconds (`tick / TICKS_PER_SECOND`). */
  readonly expiry: number;
  /** Where the wormhole opened, in world metres. */
  readonly position: Vec3;
}

/** The virtual wormhole `ai` holds, null for none (reference 0). */
export function heldWormhole(ai: AiComponent): HeldWormhole | null {
  const ref = readEntry(ai, "heldWormholeRef");
  if (ref === 0) return null;
  return {
    ref,
    destination: readEntry(ai, "heldWormholeDestination"),
    expiry: readEntry(ai, "heldWormholeExpiry"),
    position: {
      x: readEntry(ai, "heldWormholeX"),
      y: readEntry(ai, "heldWormholeY"),
      z: readEntry(ai, "heldWormholeZ"),
    },
  };
}

/** The six `timers` entries of a held wormhole, from index 3. */
const HELD_WORMHOLE_FIRST = 3;

/**
 * Give `ai` the virtual wormhole `hole`, or drop the one it holds (null): the
 * six entries at once, the other `timers` entries left as they were. A no-op
 * on a component that is not priority-built, and for a wormhole whose
 * reference is not a positive id or with an entry outside its domain.
 */
export function setHeldWormhole(
  ai: AiComponent,
  hole: HeldWormhole | null,
): void {
  if (!isPriorityBuilt(ai)) return;
  const values =
    hole === null
      ? [0, 0, 0, 0, 0, 0]
      : [
          hole.ref,
          hole.destination,
          hole.expiry,
          hole.position.x,
          hole.position.y,
          hole.position.z,
        ];
  if (hole !== null) {
    if (!(hole.ref > 0) || !validEntry("id", hole.ref)) return;
    if (!validEntry("id", hole.destination)) return;
    if (!values.slice(2).every((value) => validEntry("number", value))) {
      return;
    }
  }
  setTupleEntries(
    ai,
    "timers",
    values.map((value, i) => [HELD_WORMHOLE_FIRST + i, value] as const),
  );
}

/**
 * The tick at which the ship's own E.C.M. fires, 0 for none (`msl` entry 0,
 * plan 34-06). Nothing writes it before Phase 38.
 */
export function ecmDueTick(ai: AiComponent): number {
  return readEntry(ai, "ecmDueTick");
}
export function setEcmDueTick(ai: AiComponent, tick: number): void {
  writeEntry(ai, "ecmDueTick", tick);
}

/**
 * `oolite_flag_launchAdjustMissile` (`msl` entry 1, plan 34-06): Oolite's
 * missile script sets it when the missile spawns with its target in its aft
 * arc (`Resources/AIs/oolite-missileAI.js:42-45`), before the first
 * reconsideration, and `configurationMissileAdjustLaunch` clears it
 * (`oolite-priorityai.js:4373`). It is engine-side so that a write at the
 * spawn survives the start. The launch writes it
 * (`src/sim/world/missile-launch.ts`) and `conditionMissileNeedsLaunchEvasion`
 * (`./conditions-missile.ts`) reads it.
 */
export function launchAdjust(ai: AiComponent): boolean {
  return readEntry(ai, "launchAdjust") === 1;
}
export function setLaunchAdjust(ai: AiComponent, on: boolean): void {
  writeEntry(ai, "launchAdjust", on ? 1 : 0);
}

/** `_maxEscortCount` (ShipEntity.m:1644-1678; the AI reads ship.maxEscorts, :2392). */
export function maxEscorts(ai: AiComponent): number {
  return readEntry(ai, "maxEscorts");
}
export function setMaxEscorts(ai: AiComponent, count: number): void {
  writeEntry(ai, "maxEscorts", count);
}

/** The stand-in's current docking instruction (plan 23-17, D-01). */
export interface DockInstruction {
  readonly stage: number;
  readonly matchRotation: number;
  readonly speed: number;
  readonly range: number;
}

/** The docking instruction the station gave, null when there is none (stage 0). */
export function dockInstruction(ai: AiComponent): DockInstruction | null {
  const stage = readEntry(ai, "dockStage");
  if (stage === 0) return null;
  return {
    stage,
    matchRotation: readEntry(ai, "dockMatchRotation"),
    speed: readEntry(ai, "dockSpeed"),
    range: readEntry(ai, "dockRange"),
  };
}

/**
 * Write the docking instruction in one step (null clears it), leaving the
 * docking station entry as it was; refused whole when a value is outside the
 * params domain.
 */
export function setDockInstruction(
  ai: AiComponent,
  instruction: DockInstruction | null,
): void {
  if (!isPriorityBuilt(ai)) return;
  const values =
    instruction === null
      ? [0, 0, 0, 0]
      : [
          instruction.stage,
          instruction.matchRotation,
          instruction.speed,
          instruction.range,
        ];
  if (!values.every(isParamNumber)) return;
  setTupleEntries(
    ai,
    "dock",
    values.map((value, i) => [i + 1, value] as const),
  );
}

/** A liveness check: the rule of `WorldView.isValid` (see the module header). */
export type IsLive = (id: EntityId) => boolean;

function storedDefenseTargets(ai: AiComponent): readonly number[] {
  return readSlot(ai.params, "def") ?? [];
}

/** The live defense targets (`_defenseTargets` read through the weak set, OOJSShip.m:708-710). */
export function defenseTargets(
  ai: AiComponent,
  isLive: IsLive,
): readonly EntityId[] {
  if (!isPriorityBuilt(ai)) return [];
  return storedDefenseTargets(ai).filter((id) => isLive(id));
}

/** `isDefenseTarget:` (ShipEntity.m): true when `id` is a live defense target. */
export function isDefenseTarget(
  ai: AiComponent,
  id: EntityId,
  isLive: IsLive,
): boolean {
  return defenseTargets(ai, isLive).includes(id);
}

/** Store the live ids only: the weak set's compaction on every count (OOWeakSet.m:129-138). */
function compactDefenseTargets(
  ai: AiComponent,
  isLive: IsLive,
): readonly EntityId[] {
  const live = storedDefenseTargets(ai).filter(
    (id) => validEntry("id", id) && isLive(id),
  );
  if (live.length === 0) Reflect.deleteProperty(ai.params, "def");
  else ai.params["def"] = [...live];
  return live;
}

/**
 * `addDefenseTarget:` (ShipEntity.m:9669-9683): drop the stored ids `isLive`
 * rejects, then add `id` unless `MAX_DEFENSE_TARGETS` live ids are stored, `id`
 * is already there, or `id` is not a live entity. True when it was added.
 */
export function addDefenseTarget(
  ai: AiComponent,
  id: EntityId,
  isLive: IsLive,
): boolean {
  if (!isPriorityBuilt(ai)) return false;
  const live = compactDefenseTargets(ai, isLive);
  if (live.length >= MAX_DEFENSE_TARGETS) return false;
  if (!validEntry("id", id) || id === 0 || live.includes(id) || !isLive(id)) {
    return false;
  }
  ai.params["def"] = [...live, id];
  return true;
}

/** `removeDefenseTarget:` (ShipEntity.m): drop the stored ids `isLive` rejects, then `id`. */
export function removeDefenseTarget(
  ai: AiComponent,
  id: EntityId,
  isLive: IsLive,
): void {
  if (!isPriorityBuilt(ai)) return;
  const live = compactDefenseTargets(ai, isLive);
  if (!live.includes(id)) return;
  const rest = live.filter((other) => other !== id);
  if (rest.length === 0) Reflect.deleteProperty(ai.params, "def");
  else ai.params["def"] = rest;
}

/** `removeAllDefenseTargets` (ShipEntity.m): an empty list. */
export function clearDefenseTargets(ai: AiComponent): void {
  if (!isPriorityBuilt(ai)) return;
  Reflect.deleteProperty(ai.params, "def");
}

// ---------------------------------------------------------------------------
// Script-side and shared accessors (a started component only)

/**
 * `lastCommSent` (:58, :393), a comms-clock reading (the world tick plus the
 * view's `commsClockStart`), 0 for never.
 */
export function lastCommSent(ai: AiComponent): number {
  return readEntry(ai, "lastCommSent");
}
export function setLastCommSent(ai: AiComponent, tick: number): void {
  writeEntry(ai, "lastCommSent", tick);
}

/**
 * `lastCommHeard` (:59, `noteCommsHeard` :454), a comms-clock reading (the
 * world tick plus the view's `commsClockStart`), 0 for never.
 */
export function lastCommHeard(ai: AiComponent): number {
  return readEntry(ai, "lastCommHeard");
}
export function setLastCommHeard(ai: AiComponent, tick: number): void {
  writeEntry(ai, "lastCommHeard", tick);
}

/**
 * Whether `this.playerRole` holds the assessed role (round-2 R2-M6): false
 * after the constructor, whose `this.playerRole = this.playerRoleAssessment()`
 * (`:63`) stores the function's undefined return; true once
 * `playerRoleAssessment` ran outside it (`:1316-1322`). The role is `prole`.
 */
export function playerRoleKnown(ai: AiComponent): boolean {
  return readEntry(ai, "playerRoleKnown") === 1;
}
export function setPlayerRoleKnown(ai: AiComponent, known: boolean): void {
  writeEntry(ai, "playerRoleKnown", known ? 1 : 0);
}

/**
 * The fields of `cd` (D-23): plan 23-06 refuses `cargodemandpaid` cross-ship,
 * and plan 23.1-11 allows `cargoDropped` cross-ship with the value 0 only.
 */
export type CargoDemandField =
  | "cargodemand"
  | "cargodemanded"
  | "cargodemandmet"
  | "cargodemandpaid"
  | "cargoDropped";

/** One `cd` field, -1 unset. */
export function cargoDemand(ai: AiComponent, field: CargoDemandField): number {
  return readEntry(ai, field);
}
export function setCargoDemand(
  ai: AiComponent,
  field: CargoDemandField,
  value: number,
): void {
  writeEntry(ai, field, value);
}

/** `oolite_intership.oolite_player_role` (:1182-1201), null when undecided. */
export function playerRole(ai: AiComponent): string | null {
  return isStarted(ai) ? readSlot(ai.params, "prole") : null;
}
export function setPlayerRole(ai: AiComponent, role: string | null): void {
  if (!isStarted(ai)) return;
  writeSlot(ai.params, "prole", role);
}

function commsPair(ai: AiComponent): readonly string[] {
  return (
    (isStarted(ai) ? readSlot(ai.params, "crp") : null) ?? [GENERIC, GENERIC]
  );
}

function setCommsPair(ai: AiComponent, index: 0 | 1, value: string): void {
  if (!isStarted(ai) || !isParamString(value)) return;
  const next = [...commsPair(ai)];
  next[index] = value;
  ai.params["crp"] = next;
}

/** `commsRole` (:60, `communicationsRole` :410), "generic" by default. */
export function commsRole(ai: AiComponent): string {
  return commsPair(ai)[0] ?? GENERIC;
}
export function setCommsRole(ai: AiComponent, role: string): void {
  setCommsPair(ai, 0, role);
}

/** `commsPersonality` (:61, `communicationsPersonality` :404), "generic" by default. */
export function commsPersonality(ai: AiComponent): string {
  return commsPair(ai)[1] ?? GENERIC;
}
export function setCommsPersonality(
  ai: AiComponent,
  personality: string,
): void {
  setCommsPair(ai, 1, personality);
}

// ---------------------------------------------------------------------------
// The caches (script-side, written by the engine)

/** The `__cache` entries (see `PRIORITY_PARAM_SOURCES.__cache`). */
export const CACHE_INDEX = Object.freeze({
  positionSet: 0,
  positionX: 1,
  positionY: 2,
  positionZ: 3,
  oddsKind: 4,
  odds: 5,
  conditionInCombat: 6,
  conditionCanScoopCargo: 7,
  friendlyStationExists: 8,
  wormholeNearby: 9,
});
export type CacheEntryName = keyof typeof CACHE_INDEX;

/** The `__ltcache` entries (see `PRIORITY_PARAM_SOURCES.__ltcache`). */
export const LTCACHE_INDEX = Object.freeze({
  expiryTick: 0,
  nearestStation: 1,
  homeStation: 2,
  cruiseSpeed: 3,
  fineThreshold: 4,
  conditionCargoIsProfitableHere: 5,
  conditionScannerContainsSalvageForGroup: 6,
  conditionSuppliesLow: 7,
  considerWitchspaceFlee: 8,
  witchspaceflee: 9,
  sentDistressMessage: 10,
  shipInRoleCategory: 11,
  assassinPlayer: 12,
  dockingClearSet: 13,
  dockingClearX: 14,
  dockingClearY: 15,
  dockingClearZ: 16,
});
export type LtcacheEntryName = keyof typeof LTCACHE_INDEX;

/** One `__cache` entry; its default (-1 for a flag) on an unstarted component or an empty cache. */
export function cacheEntry(ai: AiComponent, name: CacheEntryName): number {
  const index = CACHE_INDEX[name];
  const fallback = TUPLE_DEFAULTS.__cache[index] ?? -1;
  if (!isStarted(ai)) return fallback;
  return tupleOf(ai, "__cache")[index] ?? fallback;
}

/** Write one `__cache` entry (a started component, a params number). */
export function setCacheEntry(
  ai: AiComponent,
  name: CacheEntryName,
  value: number,
): void {
  if (!isStarted(ai) || !isParamNumber(value)) return;
  setTupleEntries(ai, "__cache", [[CACHE_INDEX[name], value]]);
}

/** `this.__cache = {}` (:48, :202). */
export function clearCache(ai: AiComponent): void {
  if (!isStarted(ai)) return;
  Reflect.deleteProperty(ai.params, "__cache");
}

function isParamVec(position: Vec3): boolean {
  return (
    isParamNumber(position.x) &&
    isParamNumber(position.y) &&
    isParamNumber(position.z)
  );
}

/** `__cache.oolite_position` (:786-790), null when unset. */
export function cachedPosition(ai: AiComponent): Vec3 | null {
  if (cacheEntry(ai, "positionSet") !== 1) return null;
  return {
    x: cacheEntry(ai, "positionX"),
    y: cacheEntry(ai, "positionY"),
    z: cacheEntry(ai, "positionZ"),
  };
}

/** Cache `position`; refused when a component is outside the params domain. */
export function setCachedPosition(ai: AiComponent, position: Vec3): void {
  if (!isStarted(ai) || !isParamVec(position)) return;
  setTupleEntries(ai, "__cache", [
    [CACHE_INDEX.positionSet, 1],
    [CACHE_INDEX.positionX, position.x],
    [CACHE_INDEX.positionY, position.y],
    [CACHE_INDEX.positionZ, position.z],
  ]);
}

/** `__cache.oolite_oddsAssessment` (:1165), null when unset; the infinities and NaN are kept. */
export function cachedOdds(ai: AiComponent): number | null {
  switch (cacheEntry(ai, "oddsKind")) {
    case 0:
      return cacheEntry(ai, "odds");
    case 1:
      return Infinity;
    case 2:
      return Number.NaN;
    case 3:
      return -Infinity;
    default:
      return null;
  }
}

/** Cache the odds `us / them`, whatever IEEE value it is. */
export function setCachedOdds(ai: AiComponent, odds: number): void {
  if (!isStarted(ai)) return;
  const kind = Number.isNaN(odds)
    ? 2
    : odds === Infinity
      ? 1
      : odds === -Infinity
        ? 3
        : isParamNumber(odds)
          ? 0
          : -1;
  if (kind === -1) return;
  setTupleEntries(ai, "__cache", [
    [CACHE_INDEX.oddsKind, kind],
    [CACHE_INDEX.odds, kind === 0 ? odds : 0],
  ]);
}

/** One `__ltcache` entry; its default on an unstarted component. */
export function ltcacheEntry(ai: AiComponent, name: LtcacheEntryName): number {
  const index = LTCACHE_INDEX[name];
  const fallback = TUPLE_DEFAULTS.__ltcache[index] ?? -1;
  if (!isStarted(ai)) return fallback;
  return tupleOf(ai, "__ltcache")[index] ?? fallback;
}

/** Write one `__ltcache` entry (a started component, a params number). */
export function setLtcacheEntry(
  ai: AiComponent,
  name: LtcacheEntryName,
  value: number,
): void {
  if (!isStarted(ai) || !isParamNumber(value)) return;
  setTupleEntries(ai, "__ltcache", [[LTCACHE_INDEX[name], value]]);
}

/**
 * `this.__ltcache = {}; this.__ltcachestart = clock + 60` (:49-50, :207-208):
 * every long-term entry unset and the expiry at `expiryTick`. Acts on a
 * priority-built component, because this is what starts it.
 */
export function resetLtcache(ai: AiComponent, expiryTick: number): void {
  if (!isPriorityBuilt(ai) || !validEntry("id", expiryTick)) return;
  const next = [...TUPLE_DEFAULTS.__ltcache];
  next[LTCACHE_INDEX.expiryTick] = expiryTick;
  ai.params["__ltcache"] = next;
}

/** `__ltcache.oolite_dockingclearpos` (:2991), null when unset. */
export function dockingClearPos(ai: AiComponent): Vec3 | null {
  if (ltcacheEntry(ai, "dockingClearSet") !== 1) return null;
  return {
    x: ltcacheEntry(ai, "dockingClearX"),
    y: ltcacheEntry(ai, "dockingClearY"),
    z: ltcacheEntry(ai, "dockingClearZ"),
  };
}

/** Keep the docking clearance point; refused outside the params domain. */
export function setDockingClearPos(ai: AiComponent, position: Vec3): void {
  if (!isStarted(ai) || !isParamVec(position)) return;
  setTupleEntries(ai, "__ltcache", [
    [LTCACHE_INDEX.dockingClearSet, 1],
    [LTCACHE_INDEX.dockingClearX, position.x],
    [LTCACHE_INDEX.dockingClearY, position.y],
    [LTCACHE_INDEX.dockingClearZ, position.z],
  ]);
}

// ---------------------------------------------------------------------------
// The constructor's state

/** The mixed tuples: script entries reset by the start, engine entries kept. */
const MIXED_KEYS = Object.freeze(["dock", "refs", "gp"] as const);

/**
 * Oolite's constructor state (`oolite-priorityai.js:48-62`) on a
 * priority-built component: every script-side and shared key and entry is
 * reset (`__cache` and `parameters` empty, `oolite_intership` empty,
 * `lastCommSent` and `lastCommHeard` 0, the player-role flag 0, comms role
 * and personality "generic"), and `__ltcache` is empty with its expiry at
 * `ltcacheExpiryTick` (now + 60 s). `tree` and every engine-side key and
 * entry are kept as they were, as the constructor never touches the ship's
 * ivars. A no-op on any other component.
 */
export function writeConstructorState(
  ai: AiComponent,
  ltcacheExpiryTick: number,
): void {
  if (!isPriorityBuilt(ai) || !validEntry("id", ltcacheExpiryTick)) return;
  const params = ai.params;
  // The mixed tuples are read before anything is cleared.
  const kept = MIXED_KEYS.map((key) => {
    const before = tupleOf(ai, key);
    const next = before.map((value, index) => {
      const slot = Object.values(ENTRIES).find(
        (entry: EntrySlot) => entry.key === key && entry.index === index,
      );
      return slot?.side === "engine" ? value : TUPLE_DEFAULTS[key][index];
    });
    return { key, next, present: Object.hasOwn(params, key) };
  });
  for (const key of PRIORITY_PARAM_KEYS) {
    const side: PrioritySlotSide = PRIORITY_PARAM_SOURCES[key].side;
    if (side === "script" || side === "shared") {
      Reflect.deleteProperty(params, key);
    }
  }
  for (const { key, next, present } of kept) {
    if (present) params[key] = next.map((value) => plain(value ?? 0));
  }
  resetLtcache(ai, ltcacheExpiryTick);
  params["comm"] = [...TUPLE_DEFAULTS.comm];
  params["crp"] = [GENERIC, GENERIC];
}
