// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape capsule's spawn facts (plan 32-04, AI-17): `src/sim` may not
 * import the ship catalogue, so the capsule reaches the world as
 * `DebrisContent.capsule`, built by the app's `debrisContentFrom` from the
 * compiled `escape-capsule` record. Pinned here to that record and to Oolite's
 * template (`shipdata.plist:2085-2126`: `max_energy` 25, `energy_recharge_rate`
 * 2, `max_flight_speed` 50, `thrust` 5, `scan_class` `CLASS_CARGO`).
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { debrisContentFrom } from "../../src/app/session/traffic.js";
import { DebrisCatalogueSchema } from "../../src/content/schemas/ship-debris.js";
import { NpcShipCatalogueSchema } from "../../src/content/schemas/ship-npc.js";
import type { NpcShip } from "../../src/content/types.js";
import { ESCAPE_CAPSULE_KEY } from "../../src/sim/world/capsule.js";

const CATALOGUE: readonly NpcShip[] = NpcShipCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/ships-npc.json", "utf8")),
);

const DEBRIS = DebrisCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/ships-debris.json", "utf8")),
);

describe("DebrisContent.capsule", () => {
  it("holds the compiled escape capsule record's values", () => {
    const capsule = debrisContentFrom(CATALOGUE, DEBRIS)?.capsule;
    expect(capsule).toEqual({
      key: ESCAPE_CAPSULE_KEY,
      mass: 618.8812255859375,
      radius: 5.892836570739746,
      maxEnergy: 25,
      energyRechargeRate: 2,
      heatInsulation: 1,
      scanClass: "CLASS_CARGO",
      thrust: 5,
      maxSpeed: 50,
    });
  });

  it("is absent when the catalogue has no capsule record", () => {
    const content = debrisContentFrom(
      CATALOGUE.filter((ship) => ship.key !== ESCAPE_CAPSULE_KEY),
      DEBRIS,
    );
    expect(content).toBeDefined();
    expect(content).not.toHaveProperty("capsule");
  });
});
