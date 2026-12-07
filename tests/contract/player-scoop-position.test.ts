// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's tractor point (CBT-11, plan 24-07): `src/sim` may not import the
 * ship catalogue, so `PLAYER_SCOOP_POSITION` is a literal, pinned here to the
 * `scoop_position` of the compiled player ship, which Oolite reads into
 * `tractor_position` (`ShipEntity.m:483`). Wegolite's z is Oolite's negated.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { playerShip } from "../../src/content/ships.js";
import type { ShipCatalogue } from "../../src/content/schemas/ship.js";
import { PLAYER_SCOOP_POSITION } from "../../src/sim/combat/scoop.js";

describe("PLAYER_SCOOP_POSITION", () => {
  it("should be the compiled player ship's scoop_position with z negated", () => {
    const catalogue = JSON.parse(
      readFileSync("src/content/generated/ships-client.json", "utf8"),
    ) as ShipCatalogue;

    const raw = playerShip(catalogue).extras.scoop_position;

    expect(raw).toBe("0.0 -5.5 25.0");
    const [x, y, z] = String(raw).split(" ").map(Number);
    expect(PLAYER_SCOOP_POSITION).toEqual({ x, y, z: -Number(z) });
  });
});
