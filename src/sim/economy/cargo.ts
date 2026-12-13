// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cargo, pods and hold accounting (ECON-03, D-07).
 *
 * Oolite measures hold usage in **pods**, not physical mass. A tonne is one
 * pod; gold and platinum (kg) and gem-stones (g) ride in a pod that has a
 * "safe" half-unit, so 499 kg / 499,999 g fit without consuming a new pod.
 * The boundaries are Oolite's own (`PlayerEntity.h:1294-1297`):
 *
 *   KILOGRAMS_PER_POD = 1000, MAX_KILOGRAMS_IN_SAFE = 499
 *   GRAMS_PER_POD = 1_000_000, MAX_GRAMS_IN_SAFE = 499_999
 *
 * Every function is pure, takes plain data and never mutates its input. The
 * capacity function is deliberately unclamped so a saved over-capacity hold
 * stays visible to the save validator instead of being silently fixed.
 */

import type { Commodity, CommodityUnit } from "../../content/types.js";
import type { CrewRecord } from "../world/crew.js";

export const KILOGRAMS_PER_POD = 1000;
export const MAX_KILOGRAMS_IN_SAFE = 499;
export const GRAMS_PER_POD = 1_000_000;
export const MAX_GRAMS_IN_SAFE = 499_999;

/** The Cobra Mk III's base hold. */
export const BASE_CAPACITY_PODS = 20;
/** The Large Cargo Bay's extra hold (`extra_cargo = 15`). */
export const CARGO_BAY_PODS = 15;
/** A passenger berth consumes five tonnes of total capacity. */
export const PASSENGER_BERTH_PODS = 5;

export const CARGO_BAY_KEY = "EQ_CARGO_BAY";

/** A null-prototype cargo map keyed by commodity identity. */
export type Cargo = Readonly<Record<string, number>>;

/** The pod size and safe allowance for a unit, or `undefined` for tonnes. */
function podRule(
  unit: CommodityUnit,
): { readonly podSize: number; readonly safe: number } | undefined {
  if (unit === "kg") {
    return { podSize: KILOGRAMS_PER_POD, safe: MAX_KILOGRAMS_IN_SAFE };
  }
  if (unit === "g") {
    return { podSize: GRAMS_PER_POD, safe: MAX_GRAMS_IN_SAFE };
  }
  return undefined;
}

/**
 * Pods consumed by `quantity` units of a commodity.
 *
 * A bulk commodity (`t`) counts one pod per unit. A kg/g quantity uses Oolite's
 * integer rule `floor((podSize - safe - 1 + quantity) / podSize)`, which is
 * `floor((500 + qty) / 1000)` for kg and `floor((500000 + qty) / 1000000)` for
 * grams.
 */
export function podsFor(unit: CommodityUnit, quantity: number): number {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    return Number.NaN;
  }
  const rule = podRule(unit);
  if (rule === undefined) return quantity;
  return Math.floor((rule.podSize - rule.safe - 1 + quantity) / rule.podSize);
}

/**
 * Sum the pods of every cargo entry, optionally skipping one key.
 *
 * An unknown commodity is conservatively counted as a tonne per unit: the save
 * allow-list rejects it first, and an unknown must never be free space.
 */
function sumPods(
  cargo: Cargo,
  units: ReadonlyMap<string, CommodityUnit>,
  exceptKey?: string,
): number {
  let pods = 0;
  for (const [key, quantity] of Object.entries(cargo)) {
    if (key === exceptKey) continue;
    const unit = units.get(key) ?? "t";
    const used = podsFor(unit, quantity);
    if (!Number.isSafeInteger(used)) return Number.NaN;
    pods += used;
  }
  return pods;
}

/** Pods used by a whole cargo map. */
export function holdPodsUsed(
  cargo: Cargo,
  units: ReadonlyMap<string, CommodityUnit>,
): number {
  return sumPods(cargo, units);
}

/** One cargo pod of the player's hold: a commodity and its amount in its unit. */
export interface HoldPod {
  readonly commodity: string;
  readonly amount: number;
  /**
   * The crew of a scooped escape capsule (FOUND-21, plan 27-02): Oolite's
   * cargo pod holds the capsule's `crew` (`PlayerEntityContracts.m:71-80`),
   * settled at docking by Phase 32. Absent means none; nothing sets it in
   * Phase 27.
   */
  readonly crew?: CrewRecord;
}

type PodCommodity = Pick<Commodity, "key" | "unit" | "sortOrder">;

/**
 * Oolite's in-flight `cargo` array for a hold (CBT-08, D-04): the pods the
 * player's internal-damage roll indexes (`PlayerEntity.m:6105-6113`).
 *
 * `loadCargoPods` (`PlayerEntity.m:410-418`) walks the manifest's goods and
 * `loadCargoPodsForType:fromManifest:` (`:299-357`) turns each into pods: one
 * 1 t pod per tonne for `t`; for `kg` and `g` the safe 499 kg / 499,999 g stays
 * in the manifest and the rest is split into full 1000 kg / 1,000,000 g pods
 * with a last pod for the dregs (an exact multiple makes no empty pod, `:338`).
 * The pod count therefore equals `podsFor` (`floor((500 + q) / 1000)`), and the
 * list is as long as `holdPodsUsed`. Re-deriving it from the hold after a pod is
 * lost gives the same multiset as Oolite's remaining pod objects.
 *
 * The order is deterministic: commodities in ascending `sortOrder` (ties by
 * key), then a key the list does not know as tonnes (the conservative rule of
 * `sumPods`). An invalid quantity (not a safe non-negative integer) makes no
 * pod. Pure; never mutates its inputs. The caller passes a validated hold: the
 * list is as long as the hold is heavy.
 */
export function holdPods(
  cargo: Cargo,
  commodities: readonly PodCommodity[],
): HoldPod[] {
  const known = new Map<string, PodCommodity>();
  for (const commodity of commodities) known.set(commodity.key, commodity);
  const ordered = [...known.values()].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  const unknown = Object.keys(cargo)
    .filter((key) => !known.has(key))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const pods: HoldPod[] = [];
  const load = (commodity: string, unit: CommodityUnit): void => {
    const quantity = cargo[commodity];
    if (
      quantity === undefined ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      return;
    }
    const rule = podRule(unit);
    if (rule === undefined) {
      for (let i = 0; i < quantity; i += 1) pods.push({ commodity, amount: 1 });
      return;
    }
    // The safe keeps up to `rule.safe` in the manifest; the rest goes into pods.
    let rest = quantity <= rule.safe ? 0 : quantity - rule.safe;
    while (rest > 0) {
      const amount = Math.min(rest, rule.podSize);
      pods.push({ commodity, amount });
      rest -= amount;
    }
  };
  for (const commodity of ordered) load(commodity.key, commodity.unit);
  for (const key of unknown) load(key, "t");
  return pods;
}

/**
 * Oolite's launch (`loadCargoPods`, `PlayerEntity.m:410-418`, D-01): the whole
 * hold becomes pods and the manifest keeps only the safe.
 *
 * `pods` is `holdPods(cargo, commodities)`, in that order (index 0 is the eject
 * position). `manifest` is what `loadCargoPodsForType:fromManifest:`
 * (`:299-357`) leaves behind: nothing of a good in tonnes (`:308-314`), and up
 * to 499 kg / 499,999 g of a good in kilograms or grams (`:315-355`). A key the
 * list does not know is loaded as tonnes, as `holdPods` does, so it leaves the
 * manifest too. An entry `holdPods` makes no pod of (an invalid or non-positive
 * quantity) stays in the manifest untouched, so nothing is lost:
 * `unloadCargoPods(manifest, pods)` is `cargo` again for every hold. Pure;
 * never mutates its inputs. Oolite also zeroes `cargo_dump_time` here
 * (`:418`); that clock belongs to the jettison (plan 24-08).
 */
export function loadCargoPods(
  cargo: Cargo,
  commodities: readonly PodCommodity[],
): { readonly manifest: Cargo; readonly pods: HoldPod[] } {
  const units = new Map<string, CommodityUnit>();
  for (const commodity of commodities) units.set(commodity.key, commodity.unit);
  const manifest = Object.create(null) as Record<string, number>;
  for (const [key, quantity] of Object.entries(cargo)) {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      manifest[key] = quantity;
      continue;
    }
    const rule = podRule(units.get(key) ?? "t");
    if (rule === undefined) continue;
    manifest[key] = Math.min(quantity, rule.safe);
  }
  return { manifest, pods: holdPods(cargo, commodities) };
}

/**
 * Oolite's docking merge (`unloadCargoPods`, `PlayerEntity.m:263-279`, through
 * `unloadAllCargoPodsForType:toManifest:` at `:199-221`, D-01): every pod's
 * amount is added back to its good in the manifest. The result is a new
 * null-prototype map: the manifest's entries in their order, then each good a
 * pod brings that the manifest lacked, in pod order. Pure; never mutates its
 * inputs. With no pods the result equals the manifest.
 */
export function unloadCargoPods(
  manifest: Cargo,
  pods: readonly HoldPod[],
): Cargo {
  const merged = Object.create(null) as Record<string, number>;
  for (const [key, quantity] of Object.entries(manifest)) {
    merged[key] = quantity;
  }
  for (const pod of pods) {
    merged[pod.commodity] = (merged[pod.commodity] ?? 0) + pod.amount;
  }
  return merged;
}

/**
 * Pods used by every cargo entry **except** `exceptKey`.
 *
 * The kg/g buy limit needs the space taken by the other goods only: the pod
 * already occupied by the good being bought is part of the feasible room
 * (`maxAdditional` counts it), so subtracting it twice would under-allow.
 */
export function otherPodsFor(
  cargo: Cargo,
  units: ReadonlyMap<string, CommodityUnit>,
  exceptKey: string,
): number {
  return sumPods(cargo, units, exceptKey);
}

/**
 * The hold's capacity in pods: 20 t, plus 15 t for a Large Cargo Bay, minus
 * five tonnes per passenger berth. Deliberately **unclamped** — a negative
 * capacity is corrupt state, not something to hide at zero.
 */
export function capacityPodsFor(
  equipment: readonly string[],
  passengerBerths: number,
): number {
  const cargoBay = equipment.includes(CARGO_BAY_KEY) ? CARGO_BAY_PODS : 0;
  return BASE_CAPACITY_PODS + cargoBay - PASSENGER_BERTH_PODS * passengerBerths;
}

/** Free pods in the profile's hold (may be negative for corrupt data). */
export function availablePods(
  profile: {
    readonly cargo: Cargo;
    readonly equipment: readonly string[];
    readonly passengerBerths: number;
  },
  units: ReadonlyMap<string, CommodityUnit>,
): number {
  return (
    capacityPodsFor(profile.equipment, profile.passengerBerths) -
    holdPodsUsed(profile.cargo, units)
  );
}

/**
 * The largest additional kg/g quantity that fits the remaining hold.
 *
 * `podsFor` uses the safe half-unit, so `n` pods hold `n * podSize + safe`
 * units and the *additional* room is
 *
 *   `max(0, (capacityPods - otherPods + 1) * podSize - (podSize - safe - 1)
 *         - alreadyHeld - 1)`
 *
 * The `+1` pod is the one the held good already occupies: when the hold is full
 * of other cargo, 499 kg / 499,999 g still fit in that pod's safe. Subtracting
 * `alreadyHeld` from `availablePods * podSize` instead would under-allow by a
 * whole pod. Never negative.
 */
export function maxAdditional(
  unit: CommodityUnit,
  alreadyHeld: number,
  otherPods: number,
  capacityPods: number,
): number {
  const rule = podRule(unit);
  if (rule === undefined) {
    return Math.max(0, capacityPods - otherPods);
  }
  const raw =
    (capacityPods - otherPods + 1) * rule.podSize -
    (rule.podSize - rule.safe - 1) -
    alreadyHeld -
    1;
  return Math.max(0, raw);
}

/** An empty null-prototype cargo map. */
export function emptyCargo(): Cargo {
  return Object.create(null) as Cargo;
}

/**
 * Set one commodity's quantity, omitting zero entries. Returns a new
 * null-prototype map; the input is never mutated.
 */
export function setCargo(cargo: Cargo, key: string, quantity: number): Cargo {
  const next = Object.create(null) as Record<string, number>;
  for (const [entryKey, held] of Object.entries(cargo)) {
    if (entryKey !== key && held !== 0) next[entryKey] = held;
  }
  if (quantity !== 0) next[key] = quantity;
  return next;
}
