// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The versioned save blob (D-13, D-14, D-15, T-04-24…T-04-27).
 *
 * A save is a plain JSON string in IndexedDB, exactly like the settings blob is
 * a plain JSON string in `localStorage`: one `JSON.parse` and one strict schema,
 * no structured-clone object and no object merge. `version` is a literal, so a
 * blob from a future build is recognised *before* the schema runs and is then
 * left untouched — the same rule `src/settings/store.ts` applies to newer
 * settings versions.
 *
 * Three separate resource bounds run in this order, and the order is the
 * contract (T-04-27/T-04-49):
 *
 * 1. `MAX_SAVE_CHARS` is checked before `JSON.parse`, so boot never parses an
 *    unbounded string. A bounded prefix sniff still recognises an oversized
 *    newer-version blob before any destructive classification;
 * 2. the strict schema caps every field;
 * 3. the allow-lists reject an equipment key, system id or station key this
 *    build does not know, so a forged value can never reach `findShip` or the
 *    equipment catalogue.
 *
 * An older numeric version, or a current-version blob that breaks a schema or
 * semantic rule, is `corrupt`: it is backed up once and cleared by New game
 * (T-04-47). There is no migration since Phase 19 (D-11). An oversized,
 * unparseable or unrecognised blob stays `unreadable`: it is never backed up,
 * cleared or overwritten.
 *
 * The save carries no docked pose, no timestamp and no host data: a docked pose
 * is derived from the layout on restore. An in-flight save additionally carries
 * the sanitized flight pose and the market snapshot (D-13).
 *
 * The two leg-anchor fields (Phase 11, SAVE-07) are the lifecycle `epoch` and
 * the anchor world's `nextEntityId`. No entity field exists in the save (Key
 * Decision 2026-11-13): the world is rebuilt from the market seed and the
 * epoch, never stored, so NPCs are regenerated. Since v6 (Phase 24, D-02) the
 * save carries the player's legal status, kill tally and the ordered list of
 * cargo pods held in flight; the rest of the combat state (shields, energy,
 * temperatures, view, fleeing) is not saved, and neither is a cargo cost basis.
 */

import { z } from "zod";

import type { Commodity, CommodityUnit } from "../content/types.js";
import {
  FACINGS,
  LASER_KEYS,
  NO_LASER,
  isMountKey,
} from "../sim/combat/mounts.js";
import type { LaserMounts } from "../sim/combat/mounts.js";
import {
  GRAMS_PER_POD,
  KILOGRAMS_PER_POD,
  MAX_GRAMS_IN_SAFE,
  MAX_KILOGRAMS_IN_SAFE,
  capacityPodsFor,
  emptyCargo,
  holdPodsUsed,
} from "../sim/economy/cargo.js";
import type { HoldPod } from "../sim/economy/cargo.js";
import { MARKET_LIMIT } from "../sim/economy/market.js";
import type { Market } from "../sim/economy/market.js";
import { MAX_HELD_PODS } from "../sim/combat/state.js";
import { CLOCK_START } from "../sim/flight/state.js";
import {
  DAMAGEABLE_EQUIPMENT_KEYS,
  VISIBLE_EQUIPMENT_KEYS,
} from "../sim/player/outfitting.js";
import {
  COMMODITY_KEY_PATTERN,
  MAX_BOUNTY,
  MAX_COMMODITY_KEY_LENGTH,
  MAX_KILL_TALLY,
  MAX_POD_AMOUNT,
} from "../sim/world/limits.js";

/**
 * The schema version this build writes and the only one it reads (D-13, D-11).
 * It is 6 since Phase 24 (D-02), which added the legal status, the kill tally
 * and the ordered list of held pods in one bump. There is no migration: a blob
 * of any older version is `corrupt` (backed up once, cleared by New game).
 */
export const SAVE_VERSION = 6 as const;

/**
 * The largest raw blob the parser will even attempt to parse (D-15, T-06-04).
 *
 * It sits above the schema-maxima bound: what `encodeSave` produces when every
 * field is at its schema bound at once, with worst-case JSON escaping. That
 * bound is not a save that parses (see below), so it overstates the largest
 * valid save; it is the figure the limit is sized against. The v6 schema
 * maxima are:
 *
 * - equipment, 64 keys of 64 characters: 64 × 64 × 6 = 24,576 characters
 *   (a control character encodes to six characters, `\u00XX`);
 * - cargo, 17 entries: 17 × (64 × 6 + 8) ≈ 6,664;
 * - market, 17 goods: 17 × (64 × 6 + 28) ≈ 7,004;
 * - pose: about 250; scalar/system/station envelope: about 400;
 * - the two v3 numbers, `epoch` and `nextEntityId`: about 40;
 * - the v4 `laserMounts` object, four mount keys of at most 24 characters:
 *   about 170;
 * - the v5 `damagedEquipment` list, 16 keys of 64 characters:
 *   16 × (64 × 6 + 3) = 6,192 characters;
 * - the v6 standing and held pods: `legalStatus` and `kills` about 40, and
 *   35 pods of a 64-character key (the pod key alphabet needs no escaping)
 *   holding 1,000,000: 35 × 98 ≈ 3,430 characters.
 *
 * Measured by tests/persistence/save-v6.test.ts: 50,274 characters at the v6
 * schema maxima (46,796 at v5). Under the old limit of 65,536 that would leave
 * 23% headroom against the 28.6% the v5 figure had, so save v6 (Phase 24, plan
 * 24-01) raises the limit to 72 KiB, 73,728 characters: 31.8% headroom, at
 * least the v5 margin in absolute (23,454 against 18,740) and relative terms.
 * It stays a hard resource bound checked before `JSON.parse`. No parseable
 * save reaches it: the combined 64-key rule rejects 64 equipment plus 16
 * damaged keys, and the allow-lists cut a real save far lower still. Size the
 * limit against the schema-maxima figure, not the reachable one. An older
 * build sees a v6 blob above its own 65,536 as oversized and sniffs its
 * version, which is above its own, so the blob stays inert there. The version
 * sniff copies at most `MAX_VERSION_SNIFF_CHARS` characters, never the whole
 * stored string.
 */
export const MAX_SAVE_CHARS = 73_728;

/** The most equipment keys one profile may carry. */
export const MAX_SAVE_EQUIPMENT = 64;

/**
 * The most damaged-equipment keys one save may carry (Phase 19, D-11). Far above
 * the four damageable items; the combined 64-key rule with `equipment` applies
 * on top.
 */
export const MAX_SAVE_DAMAGED_EQUIPMENT = 16;

/** The longest equipment key accepted. */
export const MAX_SAVE_EQUIPMENT_KEY_CHARS = 64;

/**
 * The schema ceiling for the cargo array: one entry for each of the 17
 * commodities, because the hold can carry any of them.
 */
export const MAX_SAVE_CARGO_ENTRIES = 17;

/** The largest quantity one cargo entry may hold. */
export const MAX_SAVE_CARGO_QUANTITY = 36_000_000;

/** The fuel tank cap in tenths of a light year. */
export const MAX_SAVE_FUEL = 70;

/**
 * The missile pylon cap, equal to `MAX_MISSILES`. It was 3 until 2026-11-10;
 * raising it keeps every older save valid.
 */
export const MAX_SAVE_MISSILES = 4;

/** The passenger berth cap (a hard resource bound). */
export const MAX_SAVE_BERTHS = 7;

/** The longest system id accepted (`g0-s7` is the real shape). */
export const MAX_SAVE_SYSTEM_ID_CHARS = 16;

/** The longest station key accepted (`coriolis-station` is the real shape). */
export const MAX_SAVE_STATION_KEY_CHARS = 64;

/** A clock more than this far ahead of `CLOCK_START` is not credible. */
export const MAX_SAVE_CLOCK_DELTA = 1_000_000_000_000;

/**
 * The largest credit balance the schema accepts.
 *
 * Aligned with `isSafeCredits` (`Number.isSafeInteger` and non-negative), so
 * every balance `setCredits`/`grantCredits` can represent is also encodable.
 * The writer still validates the encoded blob before committing.
 */
export const MAX_SAVE_CREDITS = Number.MAX_SAFE_INTEGER;

/**
 * The largest position magnitude a save may carry, in metres (Pitfall 8).
 *
 * A finite-but-absurd position (1e30) is still finite, so `sanitizeFlightState`
 * would not repair it; the save schema and validator bound it instead. The
 * largest real coordinate is the system extent (tens of thousands of metres),
 * so 1e9 leaves a very wide margin while keeping camera arithmetic sane.
 */
export const MAX_SAVE_POSITION_MAGNITUDE = 1e9;

/** The largest scalar speed accepted (torus cap is 350 × 1024). */
export const MAX_SAVE_SPEED = 1_000_000;

/** The largest absolute pitch/roll rate accepted, in radians per second. */
export const MAX_SAVE_RATE = 10;

/** The exact number of market goods a snapshot carries (MARKET_LIMIT stock). */
export const MAX_SAVE_MARKET_GOODS = 17;

/**
 * The largest epoch a save may carry. These are exactly the epochs from which
 * `WorldLifecycle.begin` can still bump and that `resetForRestore` accepts.
 * 0xffffffff, and every other value outside the bound, makes the blob corrupt
 * (D-04).
 */
export const MAX_SAVE_EPOCH = 0xfffffffe;

/**
 * The counter of a world in which nothing has spawned yet. It equals the sim's
 * first dynamic id; that module may not be imported outside `src/sim` (per-world
 * id scope), so a test pins the equality. A docked save writes this value
 * (D-05).
 */
export const FRESH_WORLD_NEXT_ENTITY_ID = 101;

/**
 * The counter once every uint32 id has been issued: the same ceiling
 * `parseWorldSnapshot` applies to `nextId`.
 */
export const MAX_SAVE_NEXT_ENTITY_ID = 0x1_0000_0000;

/**
 * The most held pods one save may carry (Phase 24, D-02): the largest hold,
 * 20 t plus the Large Cargo Bay's 15 t, the bound `sanitizeCombat` shares.
 */
export const MAX_SAVE_PODS = MAX_HELD_PODS;

/**
 * One cargo pod held in flight (Phase 24, D-02): a commodity key of the
 * `COMMODITY_KEY_PATTERN` alphabet (which refuses `__proto__`, T-24-01) and an
 * amount in its unit. The schema bounds the amount by the shared pod bound;
 * the semantic validator applies the per-unit bound and the allow-list.
 */
export const SavePodSchema = z.strictObject({
  commodity: z
    .string()
    .min(1)
    .max(MAX_COMMODITY_KEY_LENGTH)
    .regex(COMMODITY_KEY_PATTERN),
  amount: z.number().int().min(1).max(MAX_POD_AMOUNT),
});

export const CargoEntrySchema = z.strictObject({
  key: z.string().min(1).max(MAX_SAVE_EQUIPMENT_KEY_CHARS),
  quantity: z.number().int().min(1).max(MAX_SAVE_CARGO_QUANTITY),
});

/** One persisted market good (D-13): key, decicredit price and shelf stock. */
export const MarketGoodSchema = z.strictObject({
  key: z.string().min(1).max(MAX_SAVE_EQUIPMENT_KEY_CHARS),
  price: z.number().int().min(0).max(MAX_SAVE_CREDITS),
  stock: z.number().int().min(0).max(MARKET_LIMIT),
});

/**
 * The current market snapshot (D-13).
 *
 * Exactly the 17 known goods, no duplicates, and a system id equal to the saved
 * system are enforced by the shared semantic validator, because `zod` alone
 * cannot express "allow-listed and unique" without a second parser.
 */
export const MarketSchema = z.strictObject({
  systemId: z.string().min(1).max(MAX_SAVE_SYSTEM_ID_CHARS),
  seed: z.number().int().min(0).max(0xffffffff),
  goods: z.array(MarketGoodSchema).length(MAX_SAVE_MARKET_GOODS),
});

const PositionComponentSchema = z
  .number()
  .min(-MAX_SAVE_POSITION_MAGNITUDE)
  .max(MAX_SAVE_POSITION_MAGNITUDE);

const Vec3TupleSchema = z.tuple([
  PositionComponentSchema,
  PositionComponentSchema,
  PositionComponentSchema,
]);
const QuatTupleSchema = z.tuple([
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);

/**
 * A sanitized in-flight pose (D-13, D-16, Pitfall 8).
 *
 * Presence is tied to `mode` by the semantic validator; the numeric bounds are
 * in the schema so a finite-but-absurd value never reaches the renderer.
 */
export const FlightPoseSchema = z.strictObject({
  position: Vec3TupleSchema,
  orientation: QuatTupleSchema,
  speed: z.number().min(0).max(MAX_SAVE_SPEED),
  pitchRate: z.number().min(-MAX_SAVE_RATE).max(MAX_SAVE_RATE),
  rollRate: z.number().min(-MAX_SAVE_RATE).max(MAX_SAVE_RATE),
  torus: z.boolean(),
});

/**
 * One mount occupant: a laser key or the empty mount (CBT-05). A strict enum, so
 * a forged string never reaches the combat code.
 */
const MountKeySchema = z.enum([...LASER_KEYS, NO_LASER]);

/**
 * The laser fitted to each of the four facings (Phase 13, CBT-05). A strict
 * object: an extra or a missing facing is corrupt.
 */
export const LaserMountsSchema = z.strictObject({
  fore: MountKeySchema,
  aft: MountKeySchema,
  port: MountKeySchema,
  starboard: MountKeySchema,
});

/**
 * The current v6 schema (Phase 24, D-02), listing every key explicitly.
 *
 * One strict object: an unknown key is corrupt. `mode`, an optional committed
 * target, exactly one seed encoding (`market` or `marketSeed`, enforced by the
 * semantic validator) and, for `inFlight`, a flight pose; the two leg-anchor
 * fields `epoch` (0..`MAX_SAVE_EPOCH`) and `nextEntityId`
 * (`FRESH_WORLD_NEXT_ENTITY_ID`..`MAX_SAVE_NEXT_ENTITY_ID`), which are the only
 * world state a save carries (no entity field exists); and the required
 * `laserMounts`. Laser keys live there and never in `equipment` (the semantic
 * validator refuses a laser key there as double encoding); and the required
 * `damagedEquipment` (Phase 19): the damaged items, in damage order, never as a
 * `_DAMAGED` key and never also in `equipment`. Version 6 adds the required
 * `legalStatus` (0..`MAX_BOUNTY`), `kills` (0..`MAX_KILL_TALLY`) and `pods`:
 * the ordered held pods, at most `MAX_SAVE_PODS`, index 0 the eject position,
 * empty when docked (the semantic validator enforces the docked rule, the
 * capacity and the per-unit amounts).
 */
export const SaveV6Schema = z.strictObject({
  version: z.literal(SAVE_VERSION),
  mode: z.enum(["docked", "inFlight"]),
  clockSeconds: z
    .number()
    .int()
    .min(CLOCK_START)
    .max(CLOCK_START + MAX_SAVE_CLOCK_DELTA),
  credits: z.number().int().min(0).max(MAX_SAVE_CREDITS),
  equipment: z
    .array(z.string().min(1).max(MAX_SAVE_EQUIPMENT_KEY_CHARS))
    .max(MAX_SAVE_EQUIPMENT),
  damagedEquipment: z
    .array(z.string().min(1).max(MAX_SAVE_EQUIPMENT_KEY_CHARS))
    .max(MAX_SAVE_DAMAGED_EQUIPMENT),
  system: z.strictObject({
    id: z.string().min(1).max(MAX_SAVE_SYSTEM_ID_CHARS),
  }),
  station: z.strictObject({
    key: z.string().min(1).max(MAX_SAVE_STATION_KEY_CHARS),
  }),
  cargo: z.array(CargoEntrySchema).max(MAX_SAVE_CARGO_ENTRIES).optional(),
  fuel: z.number().int().min(0).max(MAX_SAVE_FUEL).optional(),
  missiles: z.number().int().min(0).max(MAX_SAVE_MISSILES).optional(),
  passengerBerths: z.number().int().min(0).max(MAX_SAVE_BERTHS).optional(),
  // Exactly one seed encoding: the canonical writer writes `market.seed`, a
  // seed-only save writes `marketSeed`. The validator rejects both and neither.
  marketSeed: z.number().int().min(0).max(0xffffffff).optional(),
  market: MarketSchema.optional(),
  targetSystem: z.string().min(1).max(MAX_SAVE_SYSTEM_ID_CHARS).optional(),
  // Required iff `mode === "inFlight"`; a docked save derives its pose.
  flight: FlightPoseSchema.optional(),
  epoch: z.number().int().min(0).max(MAX_SAVE_EPOCH),
  nextEntityId: z
    .number()
    .int()
    .min(FRESH_WORLD_NEXT_ENTITY_ID)
    .max(MAX_SAVE_NEXT_ENTITY_ID),
  laserMounts: LaserMountsSchema,
  legalStatus: z.number().int().min(0).max(MAX_BOUNTY),
  kills: z.number().int().min(0).max(MAX_KILL_TALLY),
  pods: z.array(SavePodSchema).max(MAX_SAVE_PODS),
});

export type SaveV6 = z.infer<typeof SaveV6Schema>;
export type SaveCargoEntry = z.infer<typeof CargoEntrySchema>;

/** The catalogue facts a boot must supply before a blob can be trusted. */
export interface SaveAllowLists {
  readonly equipment: ReadonlySet<string>;
  /**
   * The keys a damaged list may hold (D-03): the one damageable set the commit
   * and the repair door share.
   */
  readonly damageableEquipment: ReadonlySet<string>;
  readonly systems: ReadonlySet<string>;
  readonly stations: ReadonlySet<string>;
  /** Commodity key → unit, for the manifest and the held pods. */
  readonly commodities: ReadonlyMap<string, CommodityUnit>;
  /** Every commodity key a market snapshot may carry (D-15, T-06-07). */
  readonly marketGoods: ReadonlySet<string>;
}

export type SaveParseFailure =
  "corrupt" | "future-version" | "absent" | "unreadable";

export type SaveParseResult =
  | { readonly ok: true; readonly save: SaveV6 }
  | { readonly ok: false; readonly reason: SaveParseFailure };

/** A flight pose in the wire shape: tuples, not the sim's `{x,y,z}` objects. */
export interface SaveFlightPose {
  readonly position: readonly [number, number, number];
  readonly orientation: readonly [number, number, number, number];
  readonly speed: number;
  readonly pitchRate: number;
  readonly rollRate: number;
  readonly torus: boolean;
}

/** The trusted values `encodeSave` projects into a `SaveV6`. */
export interface SaveInputs {
  readonly clockSeconds: number;
  readonly credits: number;
  readonly equipment: readonly string[];
  /** The damaged items, in damage order (Phase 19, D-11). */
  readonly damagedEquipment: readonly string[];
  readonly cargo: readonly SaveCargoEntry[];
  readonly fuel: number;
  readonly missiles: number;
  readonly passengerBerths: number;
  readonly mode: "docked" | "inFlight";
  /** The committed hyperspace target, when one is selected (D-12). */
  readonly targetSystem?: string;
  /** The seed-only encoding, used when no market snapshot is supplied. */
  readonly marketSeed?: number;
  /** The canonical market snapshot; wins over `marketSeed` when present. */
  readonly market?: Market;
  /** Required iff `mode === "inFlight"`; never written for a docked save. */
  readonly flight?: SaveFlightPose;
  readonly systemId: string;
  readonly stationKey: string;
  /** The lifecycle epoch at the leg anchor (D-05). */
  readonly epoch: number;
  /** The anchor world's counter, or 101 for a docked save (D-01, D-05). */
  readonly nextEntityId: number;
  /** The laser fitted to each facing (CBT-05). */
  readonly laserMounts: LaserMounts;
  /** The player's legal status (Phase 24, D-02), `PlayerStanding.legalStatus`. */
  readonly legalStatus: number;
  /** The player's kill tally (Phase 24, D-02), `PlayerStanding.kills`. */
  readonly kills: number;
  /**
   * The cargo pods held in flight, in order: index 0 is the eject position
   * (Phase 24, D-02). Always empty for a docked save.
   */
  readonly pods: readonly HoldPod[];
}

/**
 * The Phase 4 equipment keys for one passenger berth and one missile. A
 * canonical save carries the counts instead; since save v6 (Phase 24) a key in
 * `equipment` is corrupt in the reader and refused by the writer gate.
 */
const RETIRED_COUNT_KEYS: ReadonlySet<string> = new Set([
  "EQ_PASSENGER_BERTH",
  "EQ_MISSILE",
]);

/**
 * Equipment keys a canonical snapshot never carries. Every `EQ_WEAPON_*` key
 * lives in `laserMounts`; one inside `equipment` is double encoding (T-13-11).
 */
const FORBIDDEN_EQUIPMENT: ReadonlySet<string> = new Set([
  "EQ_FUEL",
  "EQ_MISSILE_REMOVAL",
  "EQ_PASSENGER_BERTH_REMOVAL",
  ...LASER_KEYS,
  NO_LASER,
  "EQ_WEAPON_THARGOID_LASER",
]);

/**
 * The two equipment allow-lists a boot builds from the catalogue (D-03).
 *
 * `equipment` is the catalogue keys in `VISIBLE_EQUIPMENT_KEYS` that
 * `FORBIDDEN_EQUIPMENT` and `RETIRED_COUNT_KEYS` do not reject: the six F3
 * single-instance keys, the only keys play can put in a profile.
 * `damageableEquipment` is the catalogue keys in `DAMAGEABLE_EQUIPMENT_KEYS`. So
 * the roll never sees an installed key the repair door cannot repair, and a
 * forged key in either field is corrupt.
 */
export function equipmentAllowLists(
  catalogue: readonly { readonly key: string }[],
): Pick<SaveAllowLists, "equipment" | "damageableEquipment"> {
  const keys = new Set(catalogue.map((item) => item.key));
  const visible: ReadonlySet<string> = new Set(VISIBLE_EQUIPMENT_KEYS);
  const damageable: ReadonlySet<string> = new Set(DAMAGEABLE_EQUIPMENT_KEYS);
  return {
    equipment: new Set(
      [...keys].filter(
        (key) =>
          visible.has(key) &&
          !FORBIDDEN_EQUIPMENT.has(key) &&
          !RETIRED_COUNT_KEYS.has(key),
      ),
    ),
    damageableEquipment: new Set(
      [...keys].filter((key) => damageable.has(key)),
    ),
  };
}

/**
 * The two commodity allow-lists a boot builds from the catalogue: the hold and
 * the market snapshot both take every good, Alien Items included. An NPC's pod
 * can hold any of them, so whatever can be scooped can be saved.
 */
export function commodityAllowLists(
  catalogue: readonly Pick<Commodity, "key" | "unit">[],
): Pick<SaveAllowLists, "commodities" | "marketGoods"> {
  return {
    commodities: new Map(catalogue.map((item) => [item.key, item.unit])),
    marketGoods: new Set(catalogue.map((item) => item.key)),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * How much of an oversized blob is inspected for a future-version marker.
 *
 * The sniff is bounded and allocation-safe: `raw.slice` copies at most this
 * many characters, never the whole (potentially megabyte) string. It only
 * needs to see the canonical `{"version":N,…}` prefix this app writes.
 */
const MAX_VERSION_SNIFF_CHARS = 256;

const VERSION_SNIFF = /"version"\s*:\s*(\d{1,16})/;

/** Read the leading version marker, or `null` when there is none. */
function sniffVersion(raw: string): number | null {
  const match = VERSION_SNIFF.exec(raw.slice(0, MAX_VERSION_SNIFF_CHARS));
  if (match === null) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * Validate an untrusted blob against the schema and the boot allow-lists.
 *
 * The order is load-bearing: absent, size cap (+ bounded version sniff),
 * parse, future version, shape family, strict schema, allow-lists. A `null`
 * raw value is the only input that produces `absent`; a store read failure is
 * converted to `null` by the caller.
 *
 * "Unreadable" is deliberately distinct from "corrupt". Only a blob this build
 * can positively recognise as a save of its own family (a JSON object with a
 * numeric `version` not newer than this build) may be backed up and cleared.
 * Anything else — oversized, unparseable, a JSON scalar, an object with no
 * version — is `unreadable`: the caller must never clear or overwrite it.
 *
 * There is no migration since Phase 19 (D-11): only `SAVE_VERSION` is read. An
 * older save is `corrupt`, never `unreadable`, because `canOverwrite` and
 * `canClear` (`src/app/session/save-controller.ts`) would turn `unreadable`
 * into a session-long save lockout; `corrupt` is backed up once at boot and
 * cleared by New game.
 */
export function parseSave(
  raw: string | null,
  allow: SaveAllowLists,
): SaveParseResult {
  if (raw === null) return { ok: false, reason: "absent" };

  // T-04-27/T-04-49: reject an oversized blob *before* JSON.parse. The cap
  // that ran after parsing would still allocate the attacker's string. Before
  // classifying it as unreadable, sniff the bounded prefix so a newer build's
  // oversized blob is still recognised as future-version (T-04-47).
  if (raw.length > MAX_SAVE_CHARS) {
    const version = sniffVersion(raw);
    if (version !== null && version > SAVE_VERSION) {
      return { ok: false, reason: "future-version" };
    }
    return { ok: false, reason: "unreadable" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, reason: "unreadable" };
  }

  // A version newer than this build is not a save this build understands. It is
  // reported separately and the caller must never clear or overwrite it.
  if (isRecord(parsed)) {
    const version = parsed["version"];
    if (typeof version === "number" && version > SAVE_VERSION) {
      return { ok: false, reason: "future-version" };
    }
  }

  // A JSON value that does not carry this save family's numeric `version`
  // field is an unknown shape, not a corrupt save. Only a positively recognised
  // object of this family may be backed up and cleared by New game.
  if (!isRecord(parsed) || typeof parsed["version"] !== "number") {
    return { ok: false, reason: "unreadable" };
  }

  // D-11 (Phase 19): no migration. Only the current version is read, through the
  // current schema. Every other recognised numeric version not above it (an
  // older release's 1, 2 or 3, and also 0, a negative or a fractional number) is
  // positively this save family but is not one this build reads, so it is
  // `corrupt`: backed up once and cleared by New game. It is never `unreadable`,
  // which `canOverwrite`/`canClear` would turn into a session-long lockout.
  if (parsed["version"] !== SAVE_VERSION) {
    return { ok: false, reason: "corrupt" };
  }
  const current = SaveV6Schema.safeParse(parsed);
  if (!current.success) return { ok: false, reason: "corrupt" };
  const save: SaveV6 = current.data;

  // The schema proves the shape; the shared semantic validator proves the
  // referents, cargo accounting and canonical equipment. It is the same stage
  // the writer runs before committing, so a snapshot cannot be written that the
  // parser would reject (T-05-19).
  try {
    if (!validateSaveSemantics(save, allow)) {
      return { ok: false, reason: "corrupt" };
    }
  } catch {
    // `parseSave` never throws: an internal error is an untrusted blob.
    return { ok: false, reason: "corrupt" };
  }

  // The allow-lists prove the referents exist; a forged id or key can never
  // reach `findShip` or the system catalogue.
  if (!allow.systems.has(save.system.id)) {
    return { ok: false, reason: "corrupt" };
  }
  if (!allow.stations.has(save.station.key)) {
    return { ok: false, reason: "corrupt" };
  }

  return { ok: true, save };
}

/**
 * The largest amount one held pod of `unit` may carry. A ton pod is exactly
 * 1 t: Oolite's `getRandomAmountOfCommodity` returns 1 for tonnes
 * (`Universe.m:3977-3996`) and every pod this build makes from tonnes carries
 * 1. A kilogram or gram pod holds at most one full pod of its unit
 * (`KILOGRAMS_PER_POD`, `GRAMS_PER_POD`, `PlayerEntity.h:1294-1297`).
 */
function maxPodAmountFor(unit: CommodityUnit): number {
  if (unit === "kg") return KILOGRAMS_PER_POD;
  if (unit === "g") return GRAMS_PER_POD;
  return 1;
}

/**
 * The most of `unit` an in-flight manifest may hold: the safe the launch
 * leaves (Phase 24, D-01). Oolite's `loadCargoPods` moves every tonne into
 * pods and keeps at most 499 kg / 499,999 g of a precious good
 * (`PlayerEntity.m:308-355`, `MAX_KILOGRAMS_IN_SAFE`, `MAX_GRAMS_IN_SAFE`).
 */
function maxSafeAmountFor(unit: CommodityUnit): number {
  if (unit === "kg") return MAX_KILOGRAMS_IN_SAFE;
  if (unit === "g") return MAX_GRAMS_IN_SAFE;
  return 0;
}

/**
 * The one semantic validation stage shared by the reader and the writer.
 *
 * Rejects unknown/duplicate equipment keys, the canonical-only exclusions and
 * the retired Phase 4 count keys, unknown/duplicate/zero cargo keys, a held pod
 * that is not a valid pod of a known commodity, any held pod in a docked
 * save, and a hold whose manifest pods plus held pods exceed its capacity. The
 * reader and the writer gate run it alike: since save v6 there is no read-only
 * leniency.
 */
export function validateSaveSemantics(
  save: SaveV6,
  allow: SaveAllowLists,
): boolean {
  // CBT-05: every facing carries a known mount key (the schema proves it; this
  // keeps the writer gate and a hand-built value honest too).
  for (const facing of FACINGS) {
    if (!isMountKey(save.laserMounts[facing])) return false;
  }

  const seenEquipment = new Set<string>();
  for (const key of save.equipment) {
    if (seenEquipment.has(key) || !allow.equipment.has(key)) return false;
    seenEquipment.add(key);
    if (FORBIDDEN_EQUIPMENT.has(key) || RETIRED_COUNT_KEYS.has(key)) {
      return false;
    }
  }

  // SAVE-09: the damaged list is duplicate-free, damageable, disjoint from
  // `equipment` and not forbidden, and the two lists share the 64-key bound.
  const seenDamaged = new Set<string>();
  for (const key of save.damagedEquipment) {
    if (seenDamaged.has(key) || !allow.damageableEquipment.has(key)) {
      return false;
    }
    seenDamaged.add(key);
    if (FORBIDDEN_EQUIPMENT.has(key) || seenEquipment.has(key)) return false;
  }
  if (
    save.equipment.length + save.damagedEquipment.length >
    MAX_SAVE_EQUIPMENT
  ) {
    return false;
  }

  const capacityPods = capacityPodsFor(
    save.equipment,
    save.passengerBerths ?? 0,
  );
  if (capacityPods < 0) return false;

  const cargo = emptyCargo() as Record<string, number>;
  const seenCargo = new Set<string>();
  for (const entry of save.cargo ?? []) {
    if (seenCargo.has(entry.key)) return false;
    if (!allow.commodities.has(entry.key)) return false;
    if (!Number.isSafeInteger(entry.quantity) || entry.quantity <= 0) {
      return false;
    }
    seenCargo.add(entry.key);
    cargo[entry.key] = entry.quantity;
  }

  // D-01/D-02 (T-24-07): in flight the cargo rides in the held pods and the
  // manifest holds only the safe. More would come back a second time when the
  // pods merge at docking. A docked manifest keeps the capacity rule below.
  if (save.mode === "inFlight") {
    for (const entry of save.cargo ?? []) {
      const unit = allow.commodities.get(entry.key);
      if (unit === undefined || entry.quantity > maxSafeAmountFor(unit)) {
        return false;
      }
    }
  }

  // D-02: the held pods. A docked save holds none (docking merges them into the
  // manifest); in flight each is a valid pod of a known commodity, and the
  // pods plus the manifest's pods fit the hold.
  if (save.mode === "docked" && save.pods.length > 0) return false;
  for (const pod of save.pods) {
    const unit = allow.commodities.get(pod.commodity);
    if (unit === undefined) return false;
    if (pod.amount < 1 || pod.amount > maxPodAmountFor(unit)) return false;
  }

  const usedPods = holdPodsUsed(cargo, allow.commodities);
  if (!Number.isSafeInteger(usedPods)) return false;
  if (usedPods + save.pods.length > capacityPods) return false;

  // D-16/Pitfall 9: exactly one seed per encoding. Both present (a hand-edited
  // save where `marketSeed` and `market.seed` disagree) or neither present is
  // ambiguous, so it is corrupt.
  if ((save.market === undefined) === (save.marketSeed === undefined)) {
    return false;
  }

  if (save.market !== undefined) {
    // D-16: the snapshot must describe the saved system, carry exactly the 17
    // known goods with no duplicate, and stay inside the market bounds.
    if (save.market.systemId !== save.system.id) return false;
    if (save.market.goods.length !== MAX_SAVE_MARKET_GOODS) return false;
    const seenGoods = new Set<string>();
    for (const good of save.market.goods) {
      if (seenGoods.has(good.key)) return false;
      if (!allow.marketGoods.has(good.key)) return false;
      if (!Number.isSafeInteger(good.price) || good.price < 0) return false;
      if (
        !Number.isInteger(good.stock) ||
        good.stock < 0 ||
        good.stock > MARKET_LIMIT
      ) {
        return false;
      }
      seenGoods.add(good.key);
    }
  }

  // D-16: a committed target, when present, must be a system this build knows.
  if (
    save.targetSystem !== undefined &&
    !allow.systems.has(save.targetSystem)
  ) {
    return false;
  }

  // D-16: an in-flight save carries a pose, a docked save does not.
  if ((save.flight !== undefined) !== (save.mode === "inFlight")) return false;

  if (save.flight !== undefined) {
    const { position, orientation } = save.flight;
    if (!position.every((value) => Number.isFinite(value))) return false;
    // Pitfall 8: finite-but-absurd positions are rejected here, not left for
    // `sanitizeFlightState` (which only repairs non-finite values).
    if (
      Math.hypot(position[0], position[1], position[2]) >
      MAX_SAVE_POSITION_MAGNITUDE
    ) {
      return false;
    }
    if (!orientation.every((value) => Number.isFinite(value))) return false;
    const orientationLengthSquared =
      orientation[0] ** 2 +
      orientation[1] ** 2 +
      orientation[2] ** 2 +
      orientation[3] ** 2;
    // D-16: normalized on read; zero length is corrupt and a true unit
    // quaternion is exactly 1. The upper bound permits an unnormalized input.
    if (!(orientationLengthSquared > 0 && orientationLengthSquared <= 4)) {
      return false;
    }
    if (
      !Number.isFinite(save.flight.speed) ||
      !Number.isFinite(save.flight.pitchRate) ||
      !Number.isFinite(save.flight.rollRate)
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Validate an encoded blob against the writer's own contract.
 *
 * `queueAutosave` runs this before `store.write`: a snapshot that would encode
 * to a blob this build rejects must never replace the last good save. The
 * write-mode allow-lists and hold semantics are enforced through the same
 * `validateSaveSemantics` the parser uses, after the size cap and strict schema.
 */
export function isEncodedSaveValid(
  raw: string,
  allow: SaveAllowLists,
): boolean {
  if (raw.length > MAX_SAVE_CHARS) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return false;
  }
  const result = SaveV6Schema.safeParse(parsed);
  if (!result.success) return false;
  // The reader's referent allow-lists (see `parseSave`) apply here too, so the
  // writer can never replace a good blob with bytes the reader would classify as
  // corrupt (T-06-36).
  if (!allow.systems.has(result.data.system.id)) return false;
  if (!allow.stations.has(result.data.station.key)) return false;
  try {
    return validateSaveSemantics(result.data, allow);
  } catch {
    return false;
  }
}

/** Marker prefixed to a truncated `autosave.corrupt` backup. */
export const CORRUPT_BACKUP_MARKER = "wegolite-corrupt-save-truncated";

/**
 * Bound a corrupt blob before it is copied to the backup key.
 *
 * A short blob is stored verbatim. An oversized one keeps a bounded prefix plus
 * a marker carrying its original length, so the backup path cannot double the
 * storage of a huge blob or exhaust the origin's quota (WR-02). The copy is
 * never read back, so a prefix is enough for diagnosis.
 */
export function boundCorruptBackup(raw: string): string {
  if (raw.length <= MAX_SAVE_CHARS) return raw;
  const header = `${CORRUPT_BACKUP_MARKER}:${raw.length}:`;
  const budget = Math.max(0, MAX_SAVE_CHARS - header.length);
  return `${header}${raw.slice(0, budget)}`;
}

/**
 * Project trusted values into the canonical v6 blob.
 *
 * Exactly one seed is always emitted: the market snapshot wins when present
 * (and `marketSeed` is omitted), otherwise the seed is written. A docked save
 * never writes a pose; an in-flight save writes the sanitized pose the caller
 * supplied. `snapshotForSave` is the only caller in the app, so these values are
 * already trusted — the writer gate re-validates the encoded bytes anyway.
 */
export function encodeSave(inputs: SaveInputs): string {
  const market =
    inputs.market === undefined
      ? undefined
      : {
          systemId: inputs.market.systemId,
          seed: inputs.market.seed,
          goods: inputs.market.goods.map((good) => ({
            key: good.key,
            price: good.price,
            stock: good.stock,
          })),
        };

  const save: SaveV6 = {
    version: SAVE_VERSION,
    mode: inputs.mode,
    clockSeconds: inputs.clockSeconds,
    credits: inputs.credits,
    equipment: [...inputs.equipment],
    damagedEquipment: [...inputs.damagedEquipment],
    cargo: inputs.cargo.map((entry) => ({
      key: entry.key,
      quantity: entry.quantity,
    })),
    fuel: inputs.fuel,
    missiles: inputs.missiles,
    passengerBerths: inputs.passengerBerths,
    system: { id: inputs.systemId },
    station: { key: inputs.stationKey },
    epoch: inputs.epoch,
    nextEntityId: inputs.nextEntityId,
    laserMounts: {
      fore: inputs.laserMounts.fore,
      aft: inputs.laserMounts.aft,
      port: inputs.laserMounts.port,
      starboard: inputs.laserMounts.starboard,
    },
    legalStatus: inputs.legalStatus,
    kills: inputs.kills,
    pods: inputs.pods.map((pod) => ({
      commodity: pod.commodity,
      amount: pod.amount,
    })),
    ...(inputs.targetSystem === undefined
      ? {}
      : { targetSystem: inputs.targetSystem }),
    ...(market !== undefined
      ? { market }
      : inputs.marketSeed === undefined
        ? {}
        : { marketSeed: inputs.marketSeed }),
    ...(inputs.mode === "inFlight" && inputs.flight !== undefined
      ? {
          flight: {
            position: [...inputs.flight.position] as [number, number, number],
            orientation: [...inputs.flight.orientation] as [
              number,
              number,
              number,
              number,
            ],
            speed: inputs.flight.speed,
            pitchRate: inputs.flight.pitchRate,
            rollRate: inputs.flight.rollRate,
            torus: inputs.flight.torus,
          },
        }
      : {}),
  };
  return JSON.stringify(save);
}
