// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The compiled facts of each missile type (Phase 35, AI-06, CBT-22): what the
 * launch point, the missile's tree and its blast read. `src/sim` may not import
 * the catalogue, so the app hands the table in through `StepOptions.warheads`,
 * as it does the flight table.
 *
 * There are two lookups, because the two askers know different names. A launch
 * request carries the missile type, the table's key (`EQ_MISSILE`):
 * `table.get(missileKey)`. An entity carries only its spec key (`missile`):
 * `warheadFor`. `table.get` with a spec key always misses.
 *
 * There are no defaults: a type without a row is not launched.
 */

import type { MissileKey } from "./limits.js";

/** One missile type's compiled record. */
export interface MissileFacts {
  /** The entity's spec key, which tells the two types apart in the world. */
  readonly specKey: string;
  readonly missileType: MissileKey;
  readonly blastPower: number;
  readonly blastRadius: number;
  readonly blastShaping: number;
  /** The distance to the target at which the missile detonates, in metres. */
  readonly proximity: number;
  /** The distance a missile flies before it gives up, in metres. */
  readonly range: number;
  readonly ecmResponse: "explode" | "hardened";
  readonly radius: number;
  readonly mass: number;
  readonly maxEnergy: number;
  readonly energyRechargeRate: number;
}

/** The facts by missile type. */
export type WarheadTable = ReadonlyMap<MissileKey, MissileFacts>;

/** The facts of the entity kind `specKey`; undefined when no row has it. */
export function warheadFor(
  table: WarheadTable | undefined,
  specKey: string,
): MissileFacts | undefined {
  if (table === undefined) return undefined;
  for (const facts of table.values()) {
    if (facts.specKey === specKey) return facts;
  }
  return undefined;
}
