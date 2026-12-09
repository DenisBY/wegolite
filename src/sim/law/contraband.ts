// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The legal status of a manifest (LAW-07): what the main station adds to the
 * player's status for restricted goods, on docking (import) and on launch
 * (export). Oolite's `legalStatusOfManifest:export:`
 * (`StationEntity.m:150-165`) sums the legality of every good of the station's
 * market times its quantity in the manifest; `quantityForGood:` counts grams
 * and kilograms as units, as the manifest stores them. The caller ORs the sum
 * into the status with `markOffender` (`PlayerEntity.m:6024-6032`).
 */

import type { Commodity } from "../../content/types.js";
import type { Cargo } from "../economy/cargo.js";

/** Which rule the station checks: on docking `import`, on launch `export`. */
export type ManifestCheck = "import" | "export";

/** The commodity fields the check reads. */
export type LegalityRecord = Pick<
  Commodity,
  "key" | "name" | "unit" | "legalityExport" | "legalityImport"
>;

/** A good in the hold that the check charges for. */
export interface RestrictedGood {
  readonly key: string;
  readonly name: string;
  readonly quantity: number;
  readonly unit: Commodity["unit"];
}

function legality(record: LegalityRecord, check: ManifestCheck): number {
  return check === "export" ? record.legalityExport : record.legalityImport;
}

/**
 * The penalty of `cargo` under the `check` rule: the sum over the catalogue
 * of legality times quantity. A key the catalogue does not know counts 0, as
 * Oolite iterates the market's goods, not the manifest's.
 */
export function manifestPenalty(
  cargo: Cargo,
  commodities: readonly LegalityRecord[],
  check: ManifestCheck,
): number {
  let penalty = 0;
  for (const record of commodities) {
    penalty += legality(record, check) * (cargo[record.key] ?? 0);
  }
  return penalty;
}

/** The goods of `cargo` that cost status under `check`, in catalogue order. */
export function restrictedGoods(
  cargo: Cargo,
  commodities: readonly LegalityRecord[],
  check: ManifestCheck,
): readonly RestrictedGood[] {
  const goods: RestrictedGood[] = [];
  for (const record of commodities) {
    const quantity = cargo[record.key] ?? 0;
    if (legality(record, check) > 0 && quantity > 0) {
      goods.push({
        key: record.key,
        name: record.name,
        quantity,
        unit: record.unit,
      });
    }
  }
  return goods;
}
