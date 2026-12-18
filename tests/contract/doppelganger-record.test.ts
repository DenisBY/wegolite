// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The abandoned ship's spawn constants (Phase 31, DEATH-02): `src/sim` may not
 * import the ship catalogue and sees a record's radius, energy and insulation
 * nowhere, so `DOPPELGANGER_SPAWN` holds literals, pinned here to the compiled
 * `cobra3-player` record of the NPC catalogue, the record Oolite's
 * `createDoppelganger` builds the proxy from (`[self shipDataKey]`,
 * `PlayerEntity.m:5787`).
 *
 * The same holds for the radius the NPCs see while the pod rides:
 * `ESCAPE_CAPSULE_RADIUS_M` is pinned to the compiled capsule, whose mesh
 * Oolite puts on the player (`setMesh:`, `PlayerEntity.m:5856-5860`).
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { NpcShipCatalogueSchema } from "../../src/content/schemas/ship-npc.js";
import { ShipCatalogueSchema } from "../../src/content/schemas/ship.js";
import type { NpcShip } from "../../src/content/types.js";
import { ESCAPE_CAPSULE_RADIUS_M } from "../../src/sim/npc/stats.js";
import {
  DOPPELGANGER_SPAWN,
  DOPPELGANGER_SPEC_KEY,
} from "../../src/sim/world/doppelganger.js";

const CATALOGUE: readonly NpcShip[] = NpcShipCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/ships-npc.json", "utf8")),
);

describe("DOPPELGANGER_SPAWN", () => {
  it("should equal the compiled cobra3-player record's radius, energy, recharge rate, heat insulation and scan class", () => {
    const record = playerHull();

    expect(DOPPELGANGER_SPAWN).toEqual({
      radius: record.radius,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
      heatInsulation: record.heatInsulation,
      scanClass: record.scanClass,
    });
  });

  it("should find the record's likely cargo still 15, which the abandoned ship does not carry", () => {
    // Oolite fills a ship's hold only through `setCargoFlag:`
    // (`ShipEntity.m:7323-7345`), which `createDoppelganger`
    // (`PlayerEntity.m:5785-5804`) never calls, so the doppelganger carries
    // nothing whatever `likely_cargo` says; `tests/sim/world/doppelganger.test.ts`
    // shows the empty hold. Pinned here so a changed record is seen.
    expect(playerHull().likelyCargo).toBe(15);
  });
});

describe("ESCAPE_CAPSULE_RADIUS_M", () => {
  it("should equal the compiled escape capsule's collision radius", () => {
    const capsule = ShipCatalogueSchema.parse(
      JSON.parse(
        readFileSync("src/content/generated/ships-client.json", "utf8"),
      ),
    ).find((ship) => ship.key === "escape-capsule");

    expect(capsule?.collisionRadius).toBe(5.892836570739746);
    expect(ESCAPE_CAPSULE_RADIUS_M).toBe(capsule?.collisionRadius);
  });
});

// Helpers

function playerHull(): NpcShip {
  const record = CATALOGUE.find((ship) => ship.key === DOPPELGANGER_SPEC_KEY);
  if (record === undefined) {
    throw new Error(`no ${DOPPELGANGER_SPEC_KEY} record in ships-npc.json`);
  }
  return record;
}
