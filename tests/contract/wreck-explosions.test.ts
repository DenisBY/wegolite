// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Every explosion a debris record lists can be drawn or is an Oolite builtin
 * (Phase 32, D-08, plan 32-05; review R1-3).
 *
 * A burnt-out wreck draws the settings its model lists (Oolite's
 * `explosion_type`, `shipdata.plist:4232, 4564-4583`): the router looks each
 * key up among the compiled explosion settings and skips a key it does not
 * find, so a wreck record that lists an uncompiled setting would silently
 * lose that cloud. The barrel and the alloy list Oolite's builtins instead,
 * `oolite-builtin-slowcloud` and `oolite-builtin-fastspark`, two of the three
 * special cases `ShipEntity.m:7969-7976` draws without a setting (the flash,
 * `OOBigFragmentBurstEntity` and `OOSmallFragmentBurstEntity`), never settings
 * of `explosions.plist`. The contract reads the two generated catalogues and
 * holds both halves: the wreck records' keys against the compiled settings,
 * the other records' keys against the builtins.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { ExplosionCatalogueSchema } from "../../src/content/schemas/explosion.js";
import { DebrisCatalogueSchema } from "../../src/content/schemas/ship-debris.js";

const debris = DebrisCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/ships-debris.json", "utf8")),
);
const settings = ExplosionCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/explosions.json", "utf8")),
);

/** Oolite's three special-case builtins (`ShipEntity.m:7969-7976`). */
const OOLITE_BUILTINS: readonly string[] = [
  "oolite-builtin-flash",
  "oolite-builtin-slowcloud",
  "oolite-builtin-fastspark",
];

const compiledKeys = new Set(settings.map((record) => record.key));
const wrecks = debris.filter((record) => record.role === "wreck");
const others = debris.filter((record) => record.role !== "wreck");

describe("the explosions the debris records list (Phase 32, D-08)", () => {
  it("finds the five wreck models and the barrel and the alloy, so neither half passes on an empty list", () => {
    expect(wrecks.map((record) => record.key)).toEqual([
      "wreckage-component",
      "more-wreckage2",
      "more-wreckage3",
      "more-wreckage4",
      "more-wreckage5",
    ]);
    expect(others.map((record) => record.key)).toEqual(["barrel", "alloy"]);
  });

  it.each(wrecks.map((record) => [record.key, record.explosionType] as const))(
    "the wreck %s lists only compiled explosion settings",
    (key, listed) => {
      expect(listed, key).not.toBeNull();
      expect(listed?.length ?? 0, key).toBeGreaterThan(0);
      for (const setting of listed ?? []) {
        expect(compiledKeys.has(setting), `${key}: ${setting}`).toBe(true);
      }
    },
  );

  it.each(others.map((record) => [record.key, record.explosionType] as const))(
    "the %s lists only Oolite builtins (oolite-builtin-), which the render does not draw from settings",
    (key, listed) => {
      expect(listed?.length ?? 0, key).toBeGreaterThan(0);
      for (const builtin of listed ?? []) {
        expect(
          builtin.startsWith("oolite-builtin-"),
          `${key}: ${builtin}`,
        ).toBe(true);
        expect(OOLITE_BUILTINS, `${key}: ${builtin}`).toContain(builtin);
        expect(compiledKeys.has(builtin), `${key}: ${builtin}`).toBe(false);
      }
    },
  );
});
