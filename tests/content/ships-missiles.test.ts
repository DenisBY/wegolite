// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The lazy missile catalogue and hulls (DATA-19, D-11, T-34-27).
 *
 * The loaders read `generated/ships-missiles.json` and
 * `generated/ships-missile-hulls.json` as non-eager `?raw` chunks and validate
 * them with the strict schemas. The two goldens were written from the generated
 * files after `tools/oolite-ingest/convert/missiles.test.ts` compared every
 * figure with `shipdata.plist`.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  loadMissileCatalogue,
  loadMissileHulls,
} from "../../src/content/ships-missiles.js";
import {
  MissileCatalogueSchema,
  MissileRecordSchema,
} from "../../src/content/schemas/ship-missile.js";
import {
  MAX_FLIGHT_MAGNITUDE_BOUND,
  MAX_FLIGHT_RATE_BOUND,
} from "../../src/content/schemas/ship-npc.js";
import { MISSILE_KEYS } from "../../src/sim/world/limits.js";
import { listSrcFiles } from "../guards/source-scan.js";

const REPO_ROOT = process.cwd();

function readText(relative: string): string {
  return readFileSync(join(REPO_ROOT, relative), "utf8");
}

function readJson(relative: string): unknown {
  return JSON.parse(readText(relative));
}

const generated = readJson(
  "src/content/generated/ships-missiles.json",
) as Record<string, unknown>[];

describe("the missile loaders", () => {
  it("should resolve the generated records, which equal their golden", async () => {
    const catalogue = await loadMissileCatalogue();
    expect(catalogue).toEqual(generated);
    expect(catalogue).toEqual(
      readJson("tests/golden/content/ships-missiles.json"),
    );
  });

  it("should resolve the generated hulls, which equal their golden and hold exactly the two missiles", async () => {
    const hulls = await loadMissileHulls();
    expect(hulls).toEqual(
      readJson("src/content/generated/ships-missile-hulls.json"),
    );
    expect(hulls).toEqual(
      readJson("tests/golden/content/ships-missile-hulls.json"),
    );
    expect(hulls.map((hull) => hull.key)).toEqual([
      "missile",
      "ecm-proof-missile",
    ]);
  });

  it("should give each record the collision radius of its hull", async () => {
    const [catalogue, hulls] = await Promise.all([
      loadMissileCatalogue(),
      loadMissileHulls(),
    ]);
    expect(catalogue.map(({ key, radius }) => [key, radius])).toEqual(
      hulls.map(({ key, collisionRadius }) => [key, collisionRadius]),
    );
  });

  it("should return the same promise on every call", () => {
    expect(loadMissileCatalogue()).toBe(loadMissileCatalogue());
    expect(loadMissileHulls()).toBe(loadMissileHulls());
  });

  it("should cover the simulation's missile types, one record each", async () => {
    const catalogue = await loadMissileCatalogue();
    expect(catalogue.map((record) => record.missileType)).toEqual([
      ...MISSILE_KEYS,
    ]);
  });

  it("should have no importer yet", () => {
    // Phase 35 adds the first one (D-14) and changes this list. It then also
    // adds the two chunk names, ships-missiles and ships-missile-hulls, to the
    // lazy-chunk pattern of tests/e2e/budget.spec.ts, as rule (k) of
    // tests/guards/v26-seams-tripwire.test.ts asks.
    const files = listSrcFiles();
    expect(files).toContain("src/content/ships-missiles.ts");
    const importers = files.filter((file) =>
      /["'][^"'\n]*\/ships-missiles(?:\.js)?["']/.test(readText(file)),
    );
    expect(importers).toEqual([]);
  });
});

describe("loadMissileHulls on a file with other hulls", () => {
  const HULLS = "../../src/content/generated/ships-missile-hulls.json?raw";
  const committed = readJson(
    "src/content/generated/ships-missile-hulls.json",
  ) as readonly Record<string, unknown>[];
  const [standard = {}, hardened = {}] = committed;

  afterEach(() => {
    vi.doUnmock(HULLS);
    vi.resetModules();
  });

  /** The hulls a fresh loader gives when its file holds `hulls`. */
  const loadFrom = async (hulls: unknown): Promise<unknown> => {
    vi.resetModules();
    vi.doMock(HULLS, () => ({ default: JSON.stringify(hulls) }));
    const { loadMissileHulls: load } =
      await import("../../src/content/ships-missiles.js");
    return load();
  };

  it("should resolve the two committed hulls, so the replaced file is the one it reads", async () => {
    await expect(loadFrom([hardened, standard])).resolves.toEqual([
      hardened,
      standard,
    ]);
  });

  it.each<[string, unknown]>([
    ["only the standard hull", [standard]],
    ["only the hardened hull", [hardened]],
    [
      "a foreign hull in place of the hardened one",
      [standard, { ...hardened, key: "qbomb" }],
    ],
    ["a third hull", [standard, hardened, { ...hardened, key: "qbomb" }]],
  ])("should reject %s, naming the file", async (_name, hulls) => {
    await expect(loadFrom(hulls)).rejects.toThrow(
      /ships-missile-hulls\.json.*missile and ecm-proof-missile/,
    );
  });
});

describe("MissileRecordSchema and MissileCatalogueSchema", () => {
  const [standard = {}, hardened = {}] = generated;
  const accepts = (catalogue: unknown): boolean =>
    MissileCatalogueSchema.safeParse(catalogue).success;
  const acceptsWith = (field: string, value: unknown): boolean =>
    MissileRecordSchema.safeParse({ ...standard, [field]: value }).success;

  it("should accept the generated catalogue and each of its records", () => {
    expect(accepts(generated)).toBe(true);
    for (const record of generated) {
      expect(MissileRecordSchema.safeParse(record).success).toBe(true);
    }
  });

  it("should refuse an extra field and a missing one", () => {
    expect(accepts([{ ...standard, weaponEnergy: 4500 }, hardened])).toBe(
      false,
    );
    const { blastPower: _dropped, ...rest } = standard;
    void _dropped;
    expect(accepts([rest, hardened])).toBe(false);
  });

  it("should refuse a missing, a repeated and a third record", () => {
    expect(accepts([])).toBe(false);
    expect(accepts([standard])).toBe(false);
    expect(accepts([hardened])).toBe(false);
    expect(accepts([standard, standard])).toBe(false);
    expect(accepts([standard, hardened, hardened])).toBe(false);
  });

  it("should refuse the types or the answers of the two records swapped", () => {
    for (const field of ["missileType", "ecmResponse"]) {
      expect(
        accepts([
          { ...standard, [field]: hardened[field] },
          { ...hardened, [field]: standard[field] },
        ]),
        field,
      ).toBe(false);
    }
    expect(
      accepts([
        { ...hardened, key: standard["key"] },
        { ...standard, key: hardened["key"] },
      ]),
    ).toBe(false);
  });

  it("should refuse an unknown type, answer, key or scan class", () => {
    expect(acceptsWith("missileType", "EQ_CASCADE_MINE")).toBe(false);
    expect(acceptsWith("ecmResponse", "ignore")).toBe(false);
    expect(acceptsWith("key", "qbomb")).toBe(false);
    expect(acceptsWith("scanClass", "CLASS_NEUTRAL")).toBe(false);
  });

  it("should refuse a figure that is zero, negative, not finite or unbounded", () => {
    for (const field of [
      "mass",
      "radius",
      "maxFlightSpeed",
      "thrust",
      "maxEnergy",
      "blastPower",
      "blastRadius",
      "proximity",
      "range",
    ]) {
      for (const value of [
        0,
        -1,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        MAX_FLIGHT_MAGNITUDE_BOUND * 2,
        "25",
      ]) {
        expect(acceptsWith(field, value), `${field}=${String(value)}`).toBe(
          false,
        );
      }
    }
    for (const field of ["maxFlightPitch", "maxFlightRoll"]) {
      expect(acceptsWith(field, -0.1), field).toBe(false);
      expect(acceptsWith(field, MAX_FLIGHT_RATE_BOUND + 1), field).toBe(false);
    }
    expect(acceptsWith("energyRechargeRate", -1)).toBe(false);
    expect(acceptsWith("blastShaping", -0.1)).toBe(false);
    expect(acceptsWith("blastShaping", 1.1)).toBe(false);
  });

  it("should refuse a model or a GLB path that could leave its folder", () => {
    for (const glb of [
      "models/../missile.glb",
      "/models/missile.glb",
      "https://example.com/models/missile.glb",
      "textures/missile.glb",
    ]) {
      expect(acceptsWith("glb", glb), glb).toBe(false);
    }
    for (const model of ["missile.dat", "../oolite_missile.dat"]) {
      expect(acceptsWith("model", model), model).toBe(false);
    }
  });

  it("should refuse no plume, five plumes and a z scale outside 0.5 to 2.0", () => {
    const plume = { position: [0, 0, -9], scale: [2, 2, 1.5] };
    expect(acceptsWith("exhaust", [plume, plume, plume, plume])).toBe(true);
    expect(acceptsWith("exhaust", [])).toBe(false);
    expect(acceptsWith("exhaust", [plume, plume, plume, plume, plume])).toBe(
      false,
    );
    for (const z of [0.4, 2.5]) {
      expect(acceptsWith("exhaust", [{ ...plume, scale: [2, 2, z] }])).toBe(
        false,
      );
    }
  });
});
