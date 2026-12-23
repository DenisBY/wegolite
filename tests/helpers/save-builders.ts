// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shared current-version save builders (Phase 19, D-11, research Pitfall 9).
 *
 * Every persistence suite that needs a save blob builds it here, so a change to
 * the required fields of the schema (a version bump adds one) is a change to
 * this file and not to hundreds of literals. The helper imports no test
 * framework, so a Vitest suite and the Playwright runner can both load it.
 *
 * `currentSave` is the parsed output of `encodeSave(saveInputs(...))`: a test
 * blob is always one the production writer can write, never a hand-built shape
 * that drifted from it.
 *
 * The committed commodity and galaxy-0 records are read with `readFileSync`
 * and parsed with the loader's schema, never imported through
 * `src/content/commodities.ts` or `systems.ts`: those modules are built on the
 * Vite-only `import.meta.glob`, which the Playwright Node runner cannot
 * evaluate.
 */

import { readFileSync } from "node:fs";

import { z } from "zod";

import { CommoditySchema } from "../../src/content/schemas/commodity.js";
import type { Commodity, System } from "../../src/content/types.js";
import { encodeSave } from "../../src/persistence/save.js";
import type { SaveAllowLists, SaveInputs } from "../../src/persistence/save.js";
import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../src/sim/economy/market.js";
import type { Market } from "../../src/sim/economy/market.js";
import { CLOCK_START } from "../../src/sim/flight/state.js";
import { DAMAGEABLE_EQUIPMENT_KEYS } from "../../src/sim/player/outfitting.js";

/** The 17 commodity keys a market snapshot may carry (Alien Items included). */
export const MARKET_GOODS: readonly string[] = [
  "food",
  "textiles",
  "radioactives",
  "slaves",
  "liquor_wines",
  "luxuries",
  "narcotics",
  "computers",
  "machinery",
  "alloys",
  "firearms",
  "furs",
  "minerals",
  "gold",
  "platinum",
  "gem_stones",
  "alien_items",
];

function readJson(relativePath: string): unknown {
  return JSON.parse(
    readFileSync(new URL(relativePath, import.meta.url), "utf8"),
  ) as unknown;
}

/** The committed commodity records, through the loader's strict schema. */
const COMMODITIES: readonly Commodity[] = z
  .array(CommoditySchema)
  .parse(readJson("../../src/content/generated/commodities.json"));

/**
 * The canonical market of `system`: `generateMarket` at the system's own
 * derived seed (`marketSeedForSystem`), the market a fresh game installs there
 * (D-18). A format-7 save requires a market snapshot (D-02), so every builder
 * and fixture carries one.
 */
export function canonicalMarketOf(
  system: Pick<System, "id" | "economy">,
): Market {
  return generateMarket(system, COMMODITIES, marketSeedForSystem(system.id));
}

/** Lave (`g0-s7`) from the committed galaxy-0 records. */
function laveSystem(): System {
  const systems = readJson(
    "../../src/content/generated/systems/g0.json",
  ) as readonly System[];
  const lave = systems.find((system) => system.id === "g0-s7");
  if (lave === undefined) {
    throw new Error("the galaxy-0 records have no g0-s7");
  }
  return lave;
}

/** The canonical Lave market every default input carries. */
const LAVE_MARKET: Market = canonicalMarketOf(laveSystem());

/**
 * The boot allow-lists a small test catalogue gives: the seven Phase 4
 * equipment keys, Lave and its Coriolis station, three commodities and
 * the 17 market goods. A suite that needs more (a second system, another
 * equipment key) overrides the one field.
 */
export function saveAllowLists(
  overrides: Partial<SaveAllowLists> = {},
): SaveAllowLists {
  return {
    equipment: new Set([
      "EQ_CARGO_BAY",
      "EQ_DOCK_COMP",
      "EQ_FUEL",
      "EQ_MISSILE",
      "EQ_MISSILE_REMOVAL",
      "EQ_PASSENGER_BERTH",
      "EQ_PASSENGER_BERTH_REMOVAL",
    ]),
    damageableEquipment: new Set(DAMAGEABLE_EQUIPMENT_KEYS),
    systems: new Set(["g0-s7"]),
    stations: new Set(["coriolis-station"]),
    commodities: new Map([
      ["food", "t"],
      ["gold", "kg"],
      ["gem_stones", "g"],
    ]),
    marketGoods: new Set(MARKET_GOODS),
    ...overrides,
  };
}

/**
 * Encoder inputs for a fresh docked Lave save: the opening clock, 1000 credits,
 * no equipment, cargo, missiles or berths, a full tank, Lave's canonical market
 * (from its derived seed, what a fresh game installs), epoch 0, the stock laser
 * mounts and a clean standing (legal status 0, no kills).
 *
 * The market snapshot must describe the saved system, so an override of
 * `systemId` supplies that system's `market` too (`canonicalMarketOf`).
 */
export function saveInputs(overrides: Partial<SaveInputs> = {}): SaveInputs {
  return {
    clockSeconds: CLOCK_START,
    credits: 1000,
    equipment: [],
    damagedEquipment: [],
    cargo: [],
    fuel: 70,
    missiles: [],
    passengerBerths: 0,
    market: LAVE_MARKET,
    systemId: "g0-s7",
    stationKey: "coriolis-station",
    epoch: 0,
    laserMounts: DEFAULT_LASER_MOUNTS,
    legalStatus: 0,
    kills: 0,
    ...overrides,
  };
}

/**
 * A current-version save as a plain record, for refusal tables and edge cases:
 * `{ ...JSON.parse(encodeSave(saveInputs())), ...overrides }`. An override whose
 * value is `undefined` removes the key once the record is stringified.
 */
export function currentSave(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...(JSON.parse(encodeSave(saveInputs())) as Record<string, unknown>),
    ...overrides,
  };
}
