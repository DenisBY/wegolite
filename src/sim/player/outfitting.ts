// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Outfitting availability and transactions (ECON-05, ECON-08, D-10..D-16).
 *
 * The F3 screen may only ever offer the peaceful D-11 set. That set is a
 * **money-path invariant**, not a display filter: `checkFit` and `applyFit`
 * both refuse any key outside `VISIBLE_EQUIPMENT_KEYS` with `notOffered`, so a
 * forged caller cannot install an ECM, a laser or any other catalogue record.
 *
 * Lasers (Phase 13, CBT-05) are the one amendment, and they have their own
 * door: `checkLaserFit` and `applyLaserFit` accept only the `LASER_FIT_KEYS` x
 * `FACINGS` allow-list. `checkFit` and `applyFit` still refuse every laser, and
 * every other record stays `notOffered` on both paths.
 *
 * Repair (Phase 19, D-08..D-10) is the third door: `checkRepair` and
 * `applyRepair` accept only a key of `REPAIRABLE_EQUIPMENT_KEYS` (the one
 * damageable set) that is in `profile.damagedEquipment`, at half the catalogue
 * price and one raw tech level lower, applied at once with no clock advance. A
 * damaged item cannot be bought again (`canPurchase` refuses `damaged`); only
 * the repair row is offered for it, as in Oolite.
 *
 * F3 lists an item only when it could be fitted here and now, as Oolite's
 * `equipmentAllowed` does (`isListedForPurchase`): an item above the system's
 * tech level, already fitted or with no room to add it is not shown. Only an
 * item the commander cannot afford stays listed, refused with
 * `insufficientCredits`. The listing rule is presentation; the checks below
 * stay the boundary.
 *
 * Everything the module reads comes from the validated equipment record and
 * the session's **raw** `System.techLevelRaw`. The displayed tech level (raw +
 * 1) belongs to the view model and must never gate an item: Oolite compares the
 * raw value (`PlayerEntity.m:8226-8295`).
 *
 * There is no condition-script evaluator. Only the five v1 rules are read from
 * the catalogue conditions, and their values fail closed: a flag is `true` or
 * `"true"` and nothing else, and `requires_cargo_space` is a finite integer in
 * 0..35. A malformed value is `invalidCondition`, never "no requirement".
 *
 * A purchase or removal applies immediately, at the catalogue price, with no
 * install delay and no clock advance (D-12). Credits, fuel, missiles and berths
 * stay inside their save-schema bounds. Every function is pure and never
 * mutates or throws.
 */

import type { Equipment } from "../../content/types.js";
import { PLAYER_HEAT_INSULATION } from "../combat/constants.js";
import {
  LASER_KEYS,
  NO_LASER,
  isFacing,
  isMountKey,
} from "../combat/mounts.js";
import type { Facing, MountKey } from "../combat/mounts.js";
import { PASSENGER_BERTH_PODS } from "../economy/cargo.js";
import { MAX_PLAYER_PYLONS, isMissileKey } from "../world/limits.js";
import type { MissileKey } from "../world/limits.js";
import {
  MAX_EQUIPMENT_KEY_LENGTH,
  MAX_EQUIPMENT_PRICE,
  canPurchase,
  isValidPrice,
  purchase,
} from "./profile.js";
import type { PlayerProfile } from "./profile.js";

/** Oolite's `PLAYER_MAX_FUEL`, in tenths of a light year. */
export const FUEL_CAPACITY = 70;

/**
 * The Cobra's missile pylons: Oolite's `PLAYER_STARTING_MAX_MISSILES`
 * (`PlayerEntity.h:285`) and the compiled Cobra record's `max_missiles`. A new
 * commander starts with three (`NEW_GAME_RACK`) and can buy the fourth.
 */
export const MAX_MISSILES = MAX_PLAYER_PYLONS;

/** Seven berths consume a fully extended 35 t hold. */
export const MAX_PASSENGER_BERTHS = 7;

/**
 * The exact F3 set, in D-11's display order. Anything else is `notOffered`.
 * Fuel Scoops (Phase 24, CBT-11) sit right after the Large Cargo Bay, their
 * place in Oolite's `equipment.plist` order among the items F3 sells (the bay
 * at lines 26-34, the unsold E.C.M. at 35-42, Fuel Scoops at 43-51), and the
 * Escape Pod (Phase 31, DEATH-02) right after Fuel Scoops, its place there
 * (lines 52-59). External Heat Shielding (Phase 30, CBT-13) stands last, after
 * the two removal rows: our list has its own order and claims no plist order
 * for it.
 */
export const VISIBLE_EQUIPMENT_KEYS = [
  "EQ_FUEL",
  "EQ_CARGO_BAY",
  "EQ_FUEL_SCOOPS",
  "EQ_ESCAPE_POD",
  "EQ_DOCK_COMP",
  "EQ_GAL_DRIVE",
  "EQ_ADVANCED_COMPASS",
  "EQ_ADVANCED_NAVIGATIONAL_ARRAY",
  "EQ_MISSILE",
  "EQ_PASSENGER_BERTH",
  "EQ_PASSENGER_BERTH_REMOVAL",
  "EQ_MISSILE_REMOVAL",
  "EQ_HEAT_SHIELD",
] as const;

export type VisibleEquipmentKey = (typeof VISIBLE_EQUIPMENT_KEYS)[number];

/**
 * The eight keys that live in `profile.equipment` and are held at most once.
 * Missiles are the rack and berths a count, never keys here. F3 sells all
 * eight; the escape pod and the heat shield joined in Oolite's
 * `equipment.plist` order (D-10, Phase 27: the pod right after Fuel Scoops at
 * lines 52-59, the heat shield at 417-430). The heat shield reached the F3 sale
 * in Phase 30 and the pod with its eject (Phase 31), the roadmap's
 * no-inert-sale rule.
 */
export const SINGLE_INSTANCE_KEYS: ReadonlySet<string> = new Set([
  "EQ_CARGO_BAY",
  "EQ_FUEL_SCOOPS",
  "EQ_ESCAPE_POD",
  "EQ_DOCK_COMP",
  "EQ_GAL_DRIVE",
  "EQ_ADVANCED_COMPASS",
  "EQ_ADVANCED_NAVIGATIONAL_ARRAY",
  "EQ_HEAT_SHIELD",
]);

/**
 * The one damageable set (Phase 19, D-03): Oolite's `canBeDamaged`
 * (`damage_probability` above 0, never a missile or mine;
 * `OOEquipmentType.m:247, 504-520`) applied to the only keys a profile can hold
 * in `equipment` (`SINGLE_INSTANCE_KEYS`). Lasers live in `laserMounts`, never
 * in `equipment`, as in Oolite, so no laser is damageable. The commit
 * (`applyEquipmentDamaged`), the repair door (19-05) and the save allow-list
 * (19-08) all read this one array. It is the only `src` file besides the F3
 * lists that the in-use tripwire (19-15) lets name the drive and ANA keys.
 * The escape pod and the heat shield (D-10, Phase 27) are still `canBeDamaged`
 * over the single-instance keys (both compile `damageProbability` 1) and keep
 * their `equipment.plist` places, so the damage roll and the repair door see
 * the existing keys in the existing order.
 */
export const DAMAGEABLE_EQUIPMENT_KEYS = Object.freeze([
  "EQ_FUEL_SCOOPS",
  "EQ_ESCAPE_POD",
  "EQ_DOCK_COMP",
  "EQ_GAL_DRIVE",
  "EQ_ADVANCED_COMPASS",
  "EQ_ADVANCED_NAVIGATIONAL_ARRAY",
  "EQ_HEAT_SHIELD",
] as const);

export type DamageableKey = (typeof DAMAGEABLE_EQUIPMENT_KEYS)[number];

/** Whether `value` is a damageable key (by membership, never `in`). */
export function isDamageableKey(value: unknown): value is DamageableKey {
  return DAMAGEABLE_EQUIPMENT_KEYS.some((key) => key === value);
}

/**
 * Whether the ship has a working cargo scoop (Phase 24, CBT-11, D-01).
 *
 * Oolite's `hasCargoScoop` asks for equipment providing `EQ_CARGO_SCOOPS`
 * (`ShipEntity.m:3543-3546`), and Fuel Scoops provide it
 * (`equipment.plist:43-51`, `provides = ("EQ_CARGO_SCOOPS")`). The one item
 * Wegolite sells that provides it is `EQ_FUEL_SCOOPS`. A damaged item provides
 * nothing: Oolite holds it as `<key>_DAMAGED` (`ShipEntity.m:3189-3197`), a key
 * that neither equals the asked type nor names an equipment type, so
 * `hasEquipmentItemProviding` passes it by (`ShipEntity.m:2803-2818`).
 * Wegolite moves a damaged key from `equipment` to `damagedEquipment`
 * (`applyEquipmentDamaged`), so the scoop works exactly when it is fitted and
 * not damaged.
 */
export function providesCargoScoop(
  equipment: readonly string[],
  damaged: readonly string[],
): boolean {
  return (
    equipment.includes("EQ_FUEL_SCOOPS") && !damaged.includes("EQ_FUEL_SCOOPS")
  );
}

/**
 * The player's heat insulation (Phase 30, CBT-13, D-09): the base insulation
 * plus the strength of External Heat Shielding while it works. The item's
 * script raises the player's insulation by `oolite_heat_insulation_strength`
 * (1.0) when the item is added and lowers it when the item is removed or
 * damaged (`Resources/Scripts/oolite-equipment-control.js:229-239`), so the
 * insulation is exactly 1 without the shield and exactly 2 with it.
 *
 * The shield counts exactly when it is fitted and not damaged, as for
 * `providesCargoScoop`: Wegolite moves a damaged key from `equipment` to
 * `damagedEquipment`, and a key forged into both lists counts as damaged.
 * The key stays spelled in this file only (guard rule (d) of
 * `v25-seams-tripwire`).
 */
export function heatInsulationFor(
  equipment: readonly string[],
  damaged: readonly string[],
): number {
  const working =
    equipment.includes("EQ_HEAT_SHIELD") && !damaged.includes("EQ_HEAT_SHIELD");
  return working ? PLAYER_HEAT_INSULATION + 1 : PLAYER_HEAT_INSULATION;
}

/**
 * What the eject key finds (Phase 31, DEATH-02, D-09): a working escape pod, a
 * damaged one, or none.
 */
export type EscapePodStatus = "working" | "damaged" | "none";

/**
 * The state of the player's escape pod (Phase 31, DEATH-02, D-09).
 *
 * Oolite arms the eject key only for a ship with equipment providing
 * `EQ_ESCAPE_POD` (`PlayerEntityControls.m:1434-1463`), and a damaged item
 * provides nothing, as for `providesCargoScoop`. Wegolite tells "damaged" from
 * "none" so the refusal can say which (D-09). The pod works exactly when it is
 * fitted and not damaged; a key forged into both lists counts as damaged, as for
 * `heatInsulationFor`. The key stays spelled in this file only (guard rule (d)
 * of `v25-seams-tripwire`).
 */
export function escapePodStatusFor(
  equipment: readonly string[],
  damaged: readonly string[],
): EscapePodStatus {
  if (damaged.includes("EQ_ESCAPE_POD")) return "damaged";
  return equipment.includes("EQ_ESCAPE_POD") ? "working" : "none";
}

/**
 * The profile after an ejection used up its escape pod (Phase 31, DEATH-02):
 * the first pod key is removed from `equipment`, and everything else, the order
 * of the other keys included, is unchanged. Oolite removes the first item
 * providing the pod (`PlayerEntity.m:5883`). The same profile comes back when
 * no pod is fitted.
 */
export function withoutEscapePod(profile: PlayerProfile): PlayerProfile {
  const index = profile.equipment.indexOf("EQ_ESCAPE_POD");
  if (index < 0) return profile;
  return {
    ...profile,
    equipment: [
      ...profile.equipment.slice(0, index),
      ...profile.equipment.slice(index + 1),
    ],
  };
}

/**
 * The profile after its Fuel Scoops skimmed one tenth of a light year (Phase 30,
 * DEATH-05, D-11): the one rule by which a `fuelScooped` event fills the tank,
 * in live play and in the Node replay. The same profile comes back when the tank
 * is full or does not hold whole tenths, so the tank never goes above
 * `FUEL_CAPACITY` and never holds a fraction.
 */
export function addScoopedFuel(profile: PlayerProfile): PlayerProfile {
  const { fuel } = profile;
  if (!Number.isSafeInteger(fuel) || fuel < 0 || fuel >= FUEL_CAPACITY) {
    return profile;
  }
  return { ...profile, fuel: fuel + 1 };
}

/** Player-facing copy that overrides the catalogue description in the F3 detail. */
export const REMOVAL_DESCRIPTIONS: ReadonlyMap<string, string> = new Map([
  [
    "EQ_MISSILE_REMOVAL",
    "Removes all missiles from the pylons and re-sells them at full catalogue value.",
  ],
  [
    "EQ_PASSENGER_BERTH_REMOVAL",
    "Removes one passenger berth and frees 5 t of cargo space. No refund is paid.",
  ],
]);

/**
 * Everything `checkFit`/`applyFit` needs from the session.
 *
 * `availablePods` is trusted derived input: the session computes it from the
 * loaded commodity units and the profile (`availablePods` in `cargo.ts`). The
 * module documents it instead of re-deriving it, so capacity stays the one
 * cargo rule.
 */
export interface FitContext {
  /** The session's raw `System.techLevelRaw`; never the displayed +1. */
  readonly techLevelRaw: number;
  /** The ship's fuel tank in tenths of a light year (70 for the Cobra). */
  readonly fuelCapacity: number;
  /** The ship's pylon count (3 for the Cobra in v1). */
  readonly missileCapacity: number;
  /** Free pods in the hold, from `availablePods`. */
  readonly availablePods: number;
  /**
   * The catalogue price of each missile type, used for the removal trade-in.
   * Not trusted: `missileTradeIn` checks the price of every entry again.
   */
  readonly missilePrices: ReadonlyMap<MissileKey, number>;
}

/** Every refusal reason F3 can render copy for. */
export type FitRefusal =
  | "notOffered"
  | "techLevel"
  | "owned"
  | "maxInstances"
  | "cargoSpace"
  | "pylonsFull"
  | "nothingToRemove"
  | "noLaser"
  | "insufficientCredits"
  | "fullFuel"
  | "invalidPrice"
  | "invalidCondition"
  | "damaged"
  | "notDamaged";

export type FitCheck =
  { readonly ok: true } | { readonly ok: false; readonly reason: FitRefusal };

/**
 * Which refusals still leave an item on the F3 list. Only a shortfall of
 * credits does; every other refusal hides the row. The `Record` type forces a
 * future refusal to be classified here before the module compiles.
 */
const LISTED_REFUSALS: Readonly<Record<FitRefusal, boolean>> = Object.freeze({
  notOffered: false,
  techLevel: false,
  owned: false,
  maxInstances: false,
  cargoSpace: false,
  pylonsFull: false,
  nothingToRemove: false,
  noLaser: false,
  insufficientCredits: true,
  fullFuel: false,
  invalidPrice: false,
  invalidCondition: false,
  damaged: false,
  notDamaged: false,
});

/**
 * Whether F3 lists an item whose check came out as `check`.
 *
 * This is Oolite's `equipmentAllowed` (`PlayerEntity.m:8293-8302`): an item
 * the station offers is listed only when the system's tech level allows it,
 * `canAddEquipment:inContext:@"purchase"` accepts it (not already fitted, a free
 * pylon, cargo space, a non-full tank, something to remove), and, for a primary
 * weapon, the ship has a facing. Oolite's list never consults credits: they
 * are checked only when the purchase is tried (`tryBuyingItem`,
 * `PlayerEntity.m:9134` and `:9188`), so an unaffordable item stays listed.
 *
 * The predicate relies on affordability being the **last** gate of
 * `checkFit`, `checkLaserFit` and `canPurchase`: `insufficientCredits` is only
 * ever reported for an item that passes every other rule. Wegolite's
 * fail-closed integrity refusals (`invalidPrice`, `invalidCondition`) hide the
 * row too, because a row that can never be bought must never be advertised.
 *
 * It is presentation only. `checkFit`/`applyFit` and
 * `checkLaserFit`/`applyLaserFit` stay the money-path boundary.
 */
export function isListedForPurchase(check: FitCheck): boolean {
  return check.ok || LISTED_REFUSALS[check.reason];
}

/** The five condition values this v1 set understands. */
interface ParsedConditions {
  readonly requiresEmptyPylon: boolean;
  readonly requiresMountedPylon: boolean;
  readonly requiresFreePassengerBerth: boolean;
  readonly requiresNonFullFuel: boolean;
  readonly requiresCargoSpace: number;
}

type FlagResult =
  { readonly ok: true; readonly value: boolean } | { readonly ok: false };

function readFlag(
  conditions: Equipment["conditions"],
  key: string,
): FlagResult {
  if (!Object.prototype.hasOwnProperty.call(conditions, key)) {
    return { ok: true, value: false };
  }
  const value = conditions[key];
  if (value === true || value === "true") return { ok: true, value: true };
  return { ok: false };
}

/**
 * Read the five v1 conditions fail-closed.
 *
 * Returns `undefined` for any malformed value; the caller refuses with
 * `invalidCondition`. Other catalogue condition keys (`condition_script`,
 * `available_to_all`, `weapon_info`, …) are carried metadata and are
 * deliberately ignored.
 */
function parseConditions(
  conditions: Equipment["conditions"],
): ParsedConditions | undefined {
  const emptyPylon = readFlag(conditions, "requires_empty_pylon");
  const mountedPylon = readFlag(conditions, "requires_mounted_pylon");
  const freeBerth = readFlag(conditions, "requires_free_passenger_berth");
  const nonFullFuel = readFlag(conditions, "requires_non_full_fuel");
  if (!emptyPylon.ok || !mountedPylon.ok || !freeBerth.ok || !nonFullFuel.ok) {
    return undefined;
  }

  let requiresCargoSpace = 0;
  if (
    Object.prototype.hasOwnProperty.call(conditions, "requires_cargo_space")
  ) {
    const value = conditions.requires_cargo_space;
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > 35
    ) {
      return undefined;
    }
    requiresCargoSpace = value;
  }

  return {
    requiresEmptyPylon: emptyPylon.value,
    requiresMountedPylon: mountedPylon.value,
    requiresFreePassengerBerth: freeBerth.value,
    requiresNonFullFuel: nonFullFuel.value,
    requiresCargoSpace,
  };
}

function isValidKey(key: string): boolean {
  return key.length > 0 && key.length <= MAX_EQUIPMENT_KEY_LENGTH;
}

function isSafeCredits(credits: number): boolean {
  return Number.isSafeInteger(credits) && credits >= 0;
}

function isBoundedMissilePrice(price: number): boolean {
  return (
    Number.isSafeInteger(price) && price >= 0 && price <= MAX_EQUIPMENT_PRICE
  );
}

/** The catalogue price of each missile type, validated; bad rows are left out. */
export function missilePriceMap(
  catalogue: readonly Equipment[],
): ReadonlyMap<MissileKey, number> {
  const prices = new Map<MissileKey, number>();
  for (const record of catalogue) {
    if (isMissileKey(record.key) && isBoundedMissilePrice(record.price)) {
      prices.set(record.key, record.price);
    }
  }
  return prices;
}

/**
 * What the whole rack is re-sold for: the full catalogue price of each entry,
 * by its own type (`removeMissiles`, `PlayerEntity.m:9410-9427`). `undefined`
 * when any one price is missing or outside the bounds, so bad prices that add
 * up to a valid amount are refused too.
 */
export function missileTradeIn(
  rack: readonly MissileKey[],
  prices: ReadonlyMap<MissileKey, number>,
): number | undefined {
  let sum = 0;
  for (const key of rack) {
    const price = prices.get(key);
    if (price === undefined || !isBoundedMissilePrice(price)) return undefined;
    sum += price;
  }
  return sum;
}

/** The pylons available to a purchase, bounded by both the save schema and D-14. */
function pylonCapacity(ctx: FitContext): number {
  const capacity = Number.isSafeInteger(ctx.missileCapacity)
    ? ctx.missileCapacity
    : MAX_MISSILES;
  return Math.min(Math.max(capacity, 0), MAX_MISSILES);
}

/**
 * The price of one F3 row in integer decicredits.
 *
 * Fuel is the classic bug: the row shows the **fill cost**
 * `(capacity - fuel) * 2`, never the 2 dc unit price (D-12). A non-fuel row is
 * its catalogue price. An invalid cost returns `0`; `checkFit` refuses before
 * a caller can act on that zero.
 */
export function fitPrice(
  profile: PlayerProfile,
  item: Equipment,
  ctx: FitContext,
): number {
  if (item.key === "EQ_FUEL") {
    // Fractional fuel must never reach the view model as a fractional-looking
    // fill cost, let alone fractional credits. Fail closed like `checkFit`.
    if (
      !Number.isSafeInteger(profile.fuel) ||
      !Number.isSafeInteger(ctx.fuelCapacity)
    ) {
      return 0;
    }
    const cost = (ctx.fuelCapacity - profile.fuel) * item.price;
    return isValidPrice(cost) ? cost : 0;
  }
  return isValidPrice(item.price) ? item.price : 0;
}

/**
 * Whether `item` may be bought right now, and if not, the one fixed reason.
 *
 * The order is deliberate and differs from `canPurchase`: price is validated
 * before the tech gate, so a corrupt catalogue row can never reach arithmetic
 * (T-05-09). The eight single-instance keys F3 sells delegate tech,
 * ownership and affordability to `canPurchase`, keeping Phase 4's tested
 * predicate on the production path. Price and fuel are already valid by then, so its own
 * `invalidPrice` branch is unreachable here on purpose — do not drop the early
 * price check if this call order is refactored.
 */
export function checkFit(
  profile: PlayerProfile,
  item: Equipment,
  ctx: FitContext,
): FitCheck {
  // 1. The visible set is the money-path boundary.
  if (!(VISIBLE_EQUIPMENT_KEYS as readonly string[]).includes(item.key)) {
    return { ok: false, reason: "notOffered" };
  }

  // 2. Key and catalogue price, before any arithmetic can use them.
  if (!isValidKey(item.key) || !isValidPrice(item.price)) {
    return { ok: false, reason: "invalidPrice" };
  }

  // 3. Fuel integrity. The full-tank refusal comes before the zero fill cost
  //    so a full tank is `fullFuel`, never `invalidPrice`.
  if (item.key === "EQ_FUEL") {
    if (
      !Number.isSafeInteger(profile.fuel) ||
      !Number.isSafeInteger(ctx.fuelCapacity) ||
      ctx.fuelCapacity < 0 ||
      ctx.fuelCapacity > FUEL_CAPACITY ||
      profile.fuel < 0 ||
      profile.fuel > ctx.fuelCapacity
    ) {
      return { ok: false, reason: "invalidPrice" };
    }
    if (profile.fuel >= ctx.fuelCapacity) {
      return { ok: false, reason: "fullFuel" };
    }
    if (!isValidPrice(fitPrice(profile, item, ctx))) {
      return { ok: false, reason: "invalidPrice" };
    }
  }

  // 4-5-8. Single-instance keys: one tested predicate, one production path.
  if (SINGLE_INSTANCE_KEYS.has(item.key)) {
    const check = canPurchase(profile, item, ctx.techLevelRaw);
    return check.ok ? { ok: true } : { ok: false, reason: check.reason };
  }

  // 4. Raw tech level gates; equality is allowed.
  if (
    !Number.isSafeInteger(item.techLevel) ||
    !Number.isSafeInteger(ctx.techLevelRaw) ||
    ctx.techLevelRaw < item.techLevel
  ) {
    return { ok: false, reason: "techLevel" };
  }

  // 7. The five explicit condition rules, values fail-closed.
  const conditions = parseConditions(item.conditions);
  if (conditions === undefined) {
    return { ok: false, reason: "invalidCondition" };
  }

  // 6. Multiplicity. The rack's length and the berth count, never duplicate keys.
  if (
    item.key === "EQ_MISSILE" &&
    profile.missiles.length >= pylonCapacity(ctx)
  ) {
    return { ok: false, reason: "pylonsFull" };
  }
  if (
    item.key === "EQ_PASSENGER_BERTH" &&
    profile.passengerBerths >= MAX_PASSENGER_BERTHS
  ) {
    return { ok: false, reason: "maxInstances" };
  }

  // 7. Condition refusals.
  if (
    item.key === "EQ_MISSILE_REMOVAL" &&
    conditions.requiresMountedPylon &&
    profile.missiles.length === 0
  ) {
    return { ok: false, reason: "nothingToRemove" };
  }
  if (
    item.key === "EQ_PASSENGER_BERTH_REMOVAL" &&
    conditions.requiresFreePassengerBerth &&
    profile.passengerBerths === 0
  ) {
    return { ok: false, reason: "nothingToRemove" };
  }

  const requiredCargoSpace =
    item.key === "EQ_PASSENGER_BERTH"
      ? Math.max(conditions.requiresCargoSpace, PASSENGER_BERTH_PODS)
      : conditions.requiresCargoSpace;
  if (
    requiredCargoSpace > 0 &&
    (!Number.isSafeInteger(ctx.availablePods) ||
      ctx.availablePods < requiredCargoSpace)
  ) {
    return { ok: false, reason: "cargoSpace" };
  }

  // A forged/malformed trade-in price must surface as a reason, not a silent
  // apply-time no-op (T-05-31).
  if (
    item.key === "EQ_MISSILE_REMOVAL" &&
    missileTradeIn(profile.missiles, ctx.missilePrices) === undefined
  ) {
    return { ok: false, reason: "invalidPrice" };
  }

  // 8. Affordability. For a removal this is the fee only; the trade-in is
  //    never counted as available money (Oolite's `price > credits` gate).
  const cost = fitPrice(profile, item, ctx);
  if (!isSafeCredits(profile.credits) || profile.credits < cost) {
    return { ok: false, reason: "insufficientCredits" };
  }

  return { ok: true };
}

/**
 * Buy or remove `item`, applying its effect immediately.
 *
 * `checkFit` is re-run first, so an out-of-set key, a stale context or a
 * forged price is refused here too. A refusal returns the **same** profile
 * object; the caller can compare identity instead of re-reading every field.
 * The eight single-instance keys F3 sells delegate their append-and-charge
 * to `purchase`, keeping exactly one implementation on the production path.
 *
 * Fuel fills to capacity, a missile goes on the next free pylon, a berth
 * increments its count, and the removal entries follow Oolite:
 * `EQ_MISSILE_REMOVAL` charges 200 dc and then refunds the full catalogue value
 * of each type for every mounted missile
 * (`PlayerEntity.m:9326-9330`, `:9410-9427`, `:9431-9438`); a passenger berth
 * removal charges 1000 dc with no refund. Nothing advances the clock (D-12).
 */
export function applyFit(
  profile: PlayerProfile,
  item: Equipment,
  ctx: FitContext,
): PlayerProfile {
  const check = checkFit(profile, item, ctx);
  if (!check.ok) return profile;
  if (SINGLE_INSTANCE_KEYS.has(item.key)) return purchase(profile, item);

  const cost = fitPrice(profile, item, ctx);
  if (!isValidPrice(cost)) return profile;

  if (item.key === "EQ_FUEL") {
    if (!Number.isSafeInteger(ctx.fuelCapacity)) return profile;
    const credits = profile.credits - cost;
    if (!isSafeCredits(credits)) return profile;
    return { ...profile, credits, fuel: ctx.fuelCapacity };
  }

  if (item.key === "EQ_MISSILE") {
    const missiles: readonly MissileKey[] = [...profile.missiles, "EQ_MISSILE"];
    if (missiles.length > MAX_MISSILES) return profile;
    const credits = profile.credits - cost;
    if (!isSafeCredits(credits)) return profile;
    return { ...profile, credits, missiles };
  }

  if (item.key === "EQ_PASSENGER_BERTH") {
    const passengerBerths = profile.passengerBerths + 1;
    if (
      !Number.isSafeInteger(passengerBerths) ||
      passengerBerths > MAX_PASSENGER_BERTHS
    ) {
      return profile;
    }
    const credits = profile.credits - cost;
    if (!isSafeCredits(credits)) return profile;
    return { ...profile, credits, passengerBerths };
  }

  if (item.key === "EQ_PASSENGER_BERTH_REMOVAL") {
    const passengerBerths = profile.passengerBerths - 1;
    if (!Number.isSafeInteger(passengerBerths) || passengerBerths < 0) {
      return profile;
    }
    const credits = profile.credits - cost;
    if (!isSafeCredits(credits)) return profile;
    return { ...profile, credits, passengerBerths };
  }

  if (item.key === "EQ_MISSILE_REMOVAL") {
    // Compute the trade-in before emptying the rack: Oolite charges the fee,
    // collects the full catalogue value of each type for every mounted missile,
    // then adds it back. The refund is never counted toward affordability.
    const tradeIn = missileTradeIn(profile.missiles, ctx.missilePrices);
    if (tradeIn === undefined) return profile;
    const credits = profile.credits - cost + tradeIn;
    if (!isSafeCredits(credits)) return profile;
    return { ...profile, credits, missiles: [] };
  }

  return profile;
}

/**
 * The laser keys F3 can fit, in Oolite's `equipment.plist` order: Remove Laser
 * (`EQ_WEAPON_NONE`, line 109), then pulse, beam, mining and military
 * (lines 126-185). The Thargoid laser is `available_to_player false` and is
 * not offered. This list and `FACINGS` are the laser money path's allow-lists.
 */
export const LASER_FIT_KEYS = Object.freeze([NO_LASER, ...LASER_KEYS] as const);

export type LaserFitKey = (typeof LASER_FIT_KEYS)[number];

/** Whether `value` is a member of the laser allow-list (by membership, never `in`). */
export function isLaserFitKey(value: unknown): value is LaserFitKey {
  return LASER_FIT_KEYS.some((key) => key === value);
}

/** The separator of a composite F3 row key (`EQ_WEAPON_BEAM_LASER@aft`). */
const LASER_FIT_SEPARATOR = "@";

/** One F3 row key for a laser on a facing. */
export function laserFitKey(key: LaserFitKey, facing: Facing): string {
  return `${key}${LASER_FIT_SEPARATOR}${facing}`;
}

export interface ParsedLaserFitKey {
  readonly key: LaserFitKey;
  readonly facing: Facing;
}

/**
 * Parse a composite F3 row key through both allow-lists, or `null`.
 *
 * `T-13-18`: a row key is a plain string, so a forged one (`EQ_ECM@fore`,
 * `EQ_WEAPON_PULSE_LASER@up`, a bare laser key, a Thargoid laser) must not reach
 * the money path. Anything but exactly `<LASER_FIT_KEYS member>@<FACINGS
 * member>` is refused.
 */
export function parseLaserFitKey(value: string): ParsedLaserFitKey | null {
  const parts = value.split(LASER_FIT_SEPARATOR);
  if (parts.length !== 2) return null;
  const [key, facing] = parts;
  if (!isLaserFitKey(key) || !isFacing(facing)) return null;
  return { key, facing };
}

/**
 * What the laser path needs beyond `FitContext`: the catalogue price of every
 * allow-listed laser, so a replaced laser can be refunded at its own price
 * (`doTradeIn`, `PlayerEntity.m:9431-9438`).
 */
export interface LaserFitContext extends FitContext {
  readonly laserPrices: ReadonlyMap<string, number>;
}

function isLaserPrice(price: number): boolean {
  return (
    Number.isSafeInteger(price) && price >= 0 && price <= MAX_EQUIPMENT_PRICE
  );
}

/** The catalogue price of each allow-listed laser, validated; bad rows are left out. */
export function laserPriceMap(
  catalogue: readonly Equipment[],
): ReadonlyMap<string, number> {
  const prices = new Map<string, number>();
  for (const record of catalogue) {
    if (isLaserFitKey(record.key) && isLaserPrice(record.price)) {
      prices.set(record.key, record.price);
    }
  }
  return prices;
}

/**
 * The price of fitting `item` in integer decicredits. Remove Laser costs 0
 * whatever the record says; an invalid price returns `0` and `checkLaserFit`
 * refuses before a caller can act on that zero.
 */
export function laserFitPrice(item: Equipment): number {
  if (item.key === NO_LASER) return 0;
  return isValidPrice(item.price) ? item.price : 0;
}

/**
 * Whether `item` may be fitted on `facing` right now, and if not, the reason.
 *
 * Oolite's rules (`PlayerEntity.m:9139-9217`): the full price is compared with
 * the credits **before** any trade-in (`price > credits` returns NO), so the
 * refund for the laser being replaced never counts as available money. The
 * station price factor is 1 at the Coriolis. The tech gate is the raw level,
 * the same rule `checkFit` applies. Removing a laser from an empty facing has
 * nothing to remove.
 */
export function checkLaserFit(
  profile: PlayerProfile,
  item: Equipment,
  facing: Facing,
  ctx: LaserFitContext,
): FitCheck {
  // 1. The laser allow-lists are the money-path boundary (T-13-18).
  if (!isLaserFitKey(item.key) || !isFacing(facing)) {
    return { ok: false, reason: "notOffered" };
  }

  // 2. Key and catalogue price, before any arithmetic can use them.
  if (
    !isValidKey(item.key) ||
    (item.key !== NO_LASER && !isValidPrice(item.price))
  ) {
    return { ok: false, reason: "invalidPrice" };
  }

  // 3. Raw tech level gates; equality is allowed.
  if (
    !Number.isSafeInteger(item.techLevel) ||
    !Number.isSafeInteger(ctx.techLevelRaw) ||
    ctx.techLevelRaw < item.techLevel
  ) {
    return { ok: false, reason: "techLevel" };
  }

  // 4. The occupant of the facing must be a mount, and a laser being replaced
  //    needs a trusted catalogue price for its refund (T-13-19).
  const current: unknown = profile.laserMounts[facing];
  if (!isMountKey(current)) return { ok: false, reason: "invalidCondition" };
  if (item.key === NO_LASER && current === NO_LASER) {
    return { ok: false, reason: "noLaser" };
  }
  if (current !== NO_LASER) {
    const refund = ctx.laserPrices.get(current);
    if (refund === undefined || !isLaserPrice(refund)) {
      return { ok: false, reason: "invalidPrice" };
    }
  }

  // 5. Affordability against the credits before any refund (`price > credits`).
  const cost = laserFitPrice(item);
  if (!isSafeCredits(profile.credits) || profile.credits < cost) {
    return { ok: false, reason: "insufficientCredits" };
  }

  return { ok: true };
}

/**
 * Fit (or remove) a laser on one facing.
 *
 * `checkLaserFit` is re-run first, so an out-of-set key, a stale context or a
 * forged price is refused here too. A refusal returns the **same** profile
 * object. A success pays the price and refunds the laser it replaces at its
 * full catalogue price (`doTradeIn`, `PlayerEntity.m:9431-9438`); Remove Laser
 * costs 0 and refunds the removed laser. It returns a new profile even when the
 * net is zero (a pulse over a pulse), so a caller can compare identity.
 */
export function applyLaserFit(
  profile: PlayerProfile,
  item: Equipment,
  facing: Facing,
  ctx: LaserFitContext,
): PlayerProfile {
  const check = checkLaserFit(profile, item, facing, ctx);
  if (!check.ok) return profile;
  if (!isMountKey(item.key)) return profile;

  const current = profile.laserMounts[facing];
  const tradeIn = current === NO_LASER ? 0 : ctx.laserPrices.get(current);
  if (tradeIn === undefined) return profile;

  const credits = profile.credits - laserFitPrice(item) + tradeIn;
  if (!isSafeCredits(credits)) return profile;

  const laserMounts: Record<Facing, MountKey> = { ...profile.laserMounts };
  laserMounts[facing] = item.key;
  return { ...profile, credits, laserMounts };
}

/**
 * The keys the repair door mends (Phase 19, D-03): the very
 * `DAMAGEABLE_EQUIPMENT_KEYS` array, not a second literal, so every key the
 * roll can damage, the commit can record and the save can hold is a key this
 * door repairs. `tests/guards/damageable-equipment.test.ts` pins the set.
 */
export const REPAIRABLE_EQUIPMENT_KEYS = DAMAGEABLE_EQUIPMENT_KEYS;

export type RepairableKey = DamageableKey;

/** Whether `value` is a repairable key (by membership, never `in`). */
export function isRepairableKey(value: unknown): value is RepairableKey {
  return isDamageableKey(value);
}

/** The literal second part of a composite repair row key. */
const REPAIR_ROW_SUFFIX = "repair";

/** One F3 row key for the repair of `key` (`<key>@repair`). */
export function repairFitKey(key: RepairableKey): string {
  return `${key}${LASER_FIT_SEPARATOR}${REPAIR_ROW_SUFFIX}`;
}

/**
 * Parse a composite repair row key through the allow-list, or `null`.
 *
 * A row key is a plain string, so a forged one (`EQ_ECM@repair`, a bare key,
 * `EQ_DOCK_COMP@fore`, a laser, `__proto__@repair`) must not reach the money
 * path. Anything but exactly `<REPAIRABLE key>@repair` is refused.
 */
export function parseRepairFitKey(value: string): RepairableKey | null {
  const parts = value.split(LASER_FIT_SEPARATOR);
  if (parts.length !== 2) return null;
  const [key, suffix] = parts;
  if (!isRepairableKey(key) || suffix !== REPAIR_ROW_SUFFIX) return null;
  return key;
}

/**
 * The raw tech level at which a damaged item is offered for repair: one lower
 * than buying it requires, unless that requirement is 0
 * (`PlayerEntity.m:8270-8271`).
 */
export function repairTechLevel(techLevel: number): number {
  return techLevel > 0 ? techLevel - 1 : 0;
}

/**
 * The repair price in integer decicredits: half the catalogue price, rounded
 * up (`tryBuyingItem` halves in a double and truncates the credit balance,
 * `PlayerEntity.m:9115-9118`, so rounding the charge up matches the balance
 * truncation; the four compiled prices are even and halve exactly). An invalid
 * catalogue price returns `0`; `checkRepair` refuses before a caller can act on
 * that zero.
 *
 * Oolite applies the halving and the docked station's `equipmentPriceFactor` in
 * both orders with the same product: `tryBuyingItem` halves, applies the script
 * adjustment, then multiplies by the factor (`PlayerEntity.m:9115-9132`), while
 * the F3 listing multiplies by the factor first and halves after
 * (`:8395-8405`). Wegolite applies no station price factor to any purchase
 * today, so a factor added later multiplies in the same place as for a
 * purchase.
 */
export function repairPrice(item: Equipment): number {
  return isValidPrice(item.price) ? Math.ceil(item.price / 2) : 0;
}

/**
 * Whether the damaged `item` may be repaired right now, and if not, the one
 * fixed reason (D-08, D-09).
 *
 * The order: the allow-list (`notOffered`), key and prices valid
 * (`invalidPrice`), the key is damaged (`notDamaged`), it is not also installed
 * (`owned`, so a forged profile holding it in both lists is refused), the raw
 * tech level reaches `repairTechLevel` (`techLevel`) and the credits cover the
 * repair price (`insufficientCredits`, last, so `isListedForPurchase` keeps the
 * row listed).
 */
export function checkRepair(
  profile: PlayerProfile,
  item: Equipment,
  ctx: FitContext,
): FitCheck {
  // 1. The repairable set is the money-path boundary (T-19-08).
  if (!isRepairableKey(item.key)) return { ok: false, reason: "notOffered" };

  // 2. Key and both prices, before any arithmetic can use them (T-19-09).
  if (
    !isValidKey(item.key) ||
    !isValidPrice(item.price) ||
    !isValidPrice(repairPrice(item))
  ) {
    return { ok: false, reason: "invalidPrice" };
  }

  // 3. Only a damaged item has a repair row; an installed one is `owned`.
  if (!profile.damagedEquipment.includes(item.key)) {
    return { ok: false, reason: "notDamaged" };
  }
  if (profile.equipment.includes(item.key)) {
    return { ok: false, reason: "owned" };
  }

  // 4. Raw tech level one lower than buying; equality is allowed.
  if (
    !Number.isSafeInteger(item.techLevel) ||
    item.techLevel < 0 ||
    !Number.isSafeInteger(ctx.techLevelRaw) ||
    ctx.techLevelRaw < repairTechLevel(item.techLevel)
  ) {
    return { ok: false, reason: "techLevel" };
  }

  // 5. Affordability, last.
  if (!isSafeCredits(profile.credits) || profile.credits < repairPrice(item)) {
    return { ok: false, reason: "insufficientCredits" };
  }

  return { ok: true };
}

/**
 * Repair `item`, applying it at once (D-10).
 *
 * `checkRepair` is re-run first, so a forged key, an undamaged key or a stale
 * context is refused here too, and a refusal returns the **same** profile
 * object. A success charges `repairPrice(item)`, removes the key from
 * `damagedEquipment` and appends it to the end of `equipment` (Oolite re-adds
 * the repaired item last). It takes no time input and never advances the clock.
 */
export function applyRepair(
  profile: PlayerProfile,
  item: Equipment,
  ctx: FitContext,
): PlayerProfile {
  const check = checkRepair(profile, item, ctx);
  if (!check.ok) return profile;

  const credits = profile.credits - repairPrice(item);
  if (!isSafeCredits(credits)) return profile;

  return {
    ...profile,
    credits,
    equipment: [...profile.equipment, item.key],
    damagedEquipment: profile.damagedEquipment.filter(
      (key) => key !== item.key,
    ),
  };
}
