// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's eject point (D-03, plan 24-08): `src/sim` may not import the ship
 * catalogue, so `PLAYER_AFT_EJECT_POSITION` is a literal, pinned here to the
 * `aft_eject_position` of the compiled player ship, which Oolite's `dumpItem:`
 * reads (`ShipEntity.m:10933`). Wegolite's z is Oolite's negated.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { playerShip } from "../../src/content/ships.js";
import type { ShipCatalogue } from "../../src/content/schemas/ship.js";
import { PLAYER_AFT_EJECT_POSITION } from "../../src/sim/world/eject.js";

describe("PLAYER_AFT_EJECT_POSITION", () => {
  it("should be the compiled player ship's aft_eject_position with z negated", () => {
    const catalogue = JSON.parse(
      readFileSync("src/content/generated/ships-client.json", "utf8"),
    ) as ShipCatalogue;

    const raw = playerShip(catalogue).extras.aft_eject_position;

    expect(raw).toBe("0.0 -13.25 -23.8");
    const [x, y, z] = String(raw).split(" ").map(Number);
    expect(PLAYER_AFT_EJECT_POSITION).toEqual({ x, y, z: -Number(z) });
  });
});
