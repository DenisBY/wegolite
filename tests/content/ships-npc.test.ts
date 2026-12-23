// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The lazy NPC ship catalogue (DATA-13).
 *
 * The loader reads `generated/ships-npc.json` as a non-eager `?raw` chunk and
 * validates it with the strict schema. Nothing on the boot path may import it
 * in this phase: Phase 12's populator is its first consumer, and this guard is
 * relaxed in the same commit that adds that consumer.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { findNpcShip, loadNpcCatalogue } from "../../src/content/ships-npc.js";
import {
  MAX_ESCORT_ROLE_ENTRIES,
  MAX_ESCORT_ROLE_LENGTH,
  MAX_FLIGHT_MAGNITUDE_BOUND,
  MAX_FLIGHT_RATE_BOUND,
  MAX_LAUNCH_POSITION_MAGNITUDE,
  MAX_RECORD_BOUNTY,
  MAX_RECORD_HEAT_INSULATION,
  MAX_TURRET_COUNT,
  MIN_RECORD_HEAT_INSULATION,
  NpcShipCatalogueSchema,
} from "../../src/content/schemas/ship-npc.js";
import { aiShipKindsFrom } from "../../src/sim/npc/stats.js";
import {
  MAX_BOUNTY,
  MAX_ENTITY_MAGNITUDE,
  MAX_HEAT_INSULATION,
  MAX_STEER_RATE,
  MIN_HEAT_INSULATION,
} from "../../src/sim/world/limits.js";
import { NPC_SHIP_KEYS } from "../../tools/oolite-ingest/convert/npc-ships.js";
import { MODEL_BOUNDS } from "../../tools/oolite-ingest/convert/dat.js";

const REPO_ROOT = process.cwd();
const LOADER = "src/content/ships-npc.ts";
const GENERATED = "src/content/generated/ships-npc.json";

const generated: unknown = JSON.parse(
  readFileSync(join(REPO_ROOT, GENERATED), "utf8"),
);

function firstRecord(): Record<string, unknown> {
  const records = generated as Record<string, unknown>[];
  const record = records[0];
  if (record === undefined) throw new Error("generated file has no record");
  return record;
}

function sourceFiles(directory: string, found: string[] = []): string[] {
  for (const entry of readdirSync(join(REPO_ROOT, directory), {
    withFileTypes: true,
  })) {
    // Skip the guard probes tests/guards/ writes into src/sim while it runs
    // (they import content on purpose; tests/compliance.test.ts does the same).
    if (entry.name.startsWith("__purity_")) continue;
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      if (relative === "src/content/generated") continue;
      sourceFiles(relative, found);
    } else if (
      /\.tsx?$/.test(entry.name) &&
      !/\.test\.tsx?$/.test(entry.name)
    ) {
      found.push(relative);
    }
  }
  return found;
}

describe("loadNpcCatalogue", () => {
  it("resolves every record, equal to the parsed generated file", async () => {
    const catalogue = await loadNpcCatalogue();
    expect(catalogue.map((record) => record.key)).toEqual([...NPC_SHIP_KEYS]);
    expect(catalogue).toHaveLength(NPC_SHIP_KEYS.length);
    expect(catalogue).toEqual(generated);
  });

  it("returns the same promise on every call", () => {
    expect(loadNpcCatalogue()).toBe(loadNpcCatalogue());
  });
});

describe("findNpcShip", () => {
  it("finds the Viper, whose scan class is authored", async () => {
    const catalogue = await loadNpcCatalogue();
    expect(findNpcShip(catalogue, "viper").scanClass).toBe("CLASS_POLICE");
  });

  it("throws an error naming a key that is not in the catalogue", async () => {
    const catalogue = await loadNpcCatalogue();
    expect(() => findNpcShip(catalogue, "nosuchship")).toThrow(/nosuchship/);
  });
});

/** The six hulls that author an aft weapon (plan 21-08) and its equipment key. */
const AFT_ARMED: Readonly<Record<string, string>> = {
  anaconda: "EQ_WEAPON_PULSE_LASER",
  "anaconda-pirate": "EQ_WEAPON_BEAM_LASER",
  boa: "EQ_WEAPON_BEAM_LASER",
  "boa-mk2": "EQ_WEAPON_BEAM_LASER",
  "boa-mk2-pirate": "EQ_WEAPON_BEAM_LASER",
  "boa-pirate": "EQ_WEAPON_BEAM_LASER",
};

describe("NpcShipCatalogueSchema", () => {
  const accepts = (records: unknown): boolean =>
    NpcShipCatalogueSchema.safeParse(records).success;

  it("accepts the generated file", () => {
    expect(accepts(generated)).toBe(true);
  });

  it("bounds the flight constants by the sim's domains and refuses a value the run time would replace (WR-04)", () => {
    expect(MAX_FLIGHT_RATE_BOUND).toBe(MAX_STEER_RATE);
    expect(MAX_FLIGHT_MAGNITUDE_BOUND).toBe(MAX_ENTITY_MAGNITUDE);
    const withField = (field: string, value: number): unknown[] => [
      { ...firstRecord(), [field]: value },
    ];
    expect(accepts(withField("maxFlightRoll", MAX_STEER_RATE))).toBe(true);
    expect(accepts(withField("maxFlightRoll", MAX_STEER_RATE + 1))).toBe(false);
    expect(accepts(withField("maxFlightPitch", MAX_STEER_RATE + 1))).toBe(
      false,
    );
    expect(accepts(withField("maxFlightSpeed", MAX_ENTITY_MAGNITUDE + 1))).toBe(
      false,
    );
    expect(accepts(withField("thrust", MAX_ENTITY_MAGNITUDE + 1))).toBe(false);
    // Oolite authors speed-0 hulls (buoys): zero stays legal.
    expect(accepts(withField("maxFlightSpeed", 0))).toBe(true);
  });

  it("carries the Adder's name, energy and forward weapon", () => {
    const adder = (generated as Record<string, unknown>[]).find(
      (record) => record["key"] === "adder",
    );
    expect(adder).toMatchObject({
      name: "Adder",
      maxEnergy: 85,
      energyRechargeRate: 2,
      forwardWeapon: "EQ_WEAPON_PULSE_LASER",
    });
    expect(adder?.["forwardWeaponPosition"]).toHaveLength(3);
  });

  it("carries the five combat fields on every record", () => {
    for (const record of generated as Record<string, unknown>[]) {
      expect(typeof record["name"]).toBe("string");
      expect(record["maxEnergy"] as number).toBeGreaterThanOrEqual(0);
      expect(record["energyRechargeRate"] as number).toBeGreaterThanOrEqual(0);
      expect(typeof record["forwardWeapon"]).toBe("string");
      expect(record["forwardWeaponPosition"]).toHaveLength(3);
    }
  });

  it("rejects a record missing any combat field", () => {
    for (const field of [
      "name",
      "maxEnergy",
      "energyRechargeRate",
      "forwardWeapon",
      "forwardWeaponPosition",
    ]) {
      const record = { ...firstRecord() };
      delete record[field];
      expect(accepts([record])).toBe(false);
    }
  });

  it("rejects an unknown forward weapon", () => {
    for (const forwardWeapon of [
      "WEAPON_PULSE_LASER",
      "EQ_WEAPON_THARGOID",
      "",
      7,
    ]) {
      expect(accepts([{ ...firstRecord(), forwardWeapon }])).toBe(false);
    }
  });

  it("rejects a negative or non-finite energy field", () => {
    for (const field of ["maxEnergy", "energyRechargeRate"]) {
      for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, "85"]) {
        expect(accepts([{ ...firstRecord(), [field]: value }])).toBe(false);
      }
    }
  });

  it("rejects a position that is not three finite numbers", () => {
    for (const forwardWeaponPosition of [
      [0, 0],
      [0, 0, 0, 0],
      [0, Number.NaN, 0],
      [0, 0, Number.POSITIVE_INFINITY],
      "0 0 0",
    ]) {
      expect(accepts([{ ...firstRecord(), forwardWeaponPosition }])).toBe(
        false,
      );
    }
  });

  it("rejects an extra field, so no stat can be compiled in", () => {
    // Revised by plan 27-07 (D-12): `hasEscapePod` is now compiled, so
    // `scannerRange` (Oolite's `scanner_range`, still refused by the converter's
    // STEERING_ASSUMED_ABSENT_KEYS) keeps the list at three uncompiled stats.
    for (const field of ["accuracy", "maxFlightYaw", "scannerRange"]) {
      expect(accepts([{ ...firstRecord(), [field]: 1 }])).toBe(false);
    }
  });

  it("carries the four flight fields on every record", () => {
    for (const record of generated as Record<string, unknown>[]) {
      for (const field of [
        "maxFlightSpeed",
        "maxFlightRoll",
        "maxFlightPitch",
        "thrust",
      ]) {
        expect(Number.isFinite(record[field])).toBe(true);
        expect(record[field] as number).toBeGreaterThanOrEqual(0);
        expect(Math.fround(record[field] as number)).toBe(record[field]);
      }
    }
  });

  it("carries the Viper's and the Shuttle's flight limits", () => {
    const find = (key: string): unknown =>
      (generated as Record<string, unknown>[]).find(
        (record) => record["key"] === key,
      );
    expect(find("viper")).toMatchObject({
      maxFlightSpeed: 320,
      maxFlightRoll: Math.fround(2.8),
      maxFlightPitch: Math.fround(1.8),
      thrust: 32,
    });
    expect(find("shuttle")).toMatchObject({
      maxFlightSpeed: 80,
      maxFlightRoll: 2,
      maxFlightPitch: Math.fround(0.9),
      thrust: 16,
    });
  });

  it("rejects a record missing a flight field or carrying a bad one", () => {
    for (const field of [
      "maxFlightSpeed",
      "maxFlightRoll",
      "maxFlightPitch",
      "thrust",
    ]) {
      const record = { ...firstRecord() };
      delete record[field];
      expect(accepts([record])).toBe(false);
      for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, "1"]) {
        expect(accepts([{ ...firstRecord(), [field]: value }])).toBe(false);
      }
    }
  });

  it("carries likelyCargo and maxCargo on every record", () => {
    for (const record of generated as Record<string, unknown>[]) {
      for (const field of ["likelyCargo", "maxCargo"]) {
        expect(Number.isInteger(record[field])).toBe(true);
        expect(record[field] as number).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("rejects a record missing a cargo field or carrying a bad one", () => {
    for (const field of ["likelyCargo", "maxCargo"]) {
      const record = { ...firstRecord() };
      delete record[field];
      expect(accepts([record])).toBe(false);
      for (const value of [
        -1,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        "1",
      ]) {
        expect(accepts([{ ...firstRecord(), [field]: value }])).toBe(false);
      }
    }
  });

  it("carries the DATA-14 fields on every record", () => {
    for (const record of generated as Record<string, unknown>[]) {
      // Plan 21-08: six hulls author an aft weapon; port and starboard stay refused.
      expect(record["aftWeapon"], String(record["key"])).toBe(
        AFT_ARMED[String(record["key"])] ?? "EQ_WEAPON_NONE",
      );
      for (const field of ["portWeapon", "starboardWeapon"]) {
        expect(record[field]).toBe("EQ_WEAPON_NONE");
      }
      for (const field of [
        "aftWeaponPosition",
        "portWeaponPosition",
        "starboardWeaponPosition",
      ]) {
        expect(record[field]).toHaveLength(3);
      }
      expect(record["fragmentChance"]).toBe(Math.fround(0.9));
      // The escape capsule is the one record that authors explosion_type
      // (shipdata.plist:2096, plan 27-08); every other record leaves it unset.
      expect(record["explosionType"], String(record["key"])).toEqual(
        record["key"] === "escape-capsule"
          ? [
              "oolite-builtin-slowcloud",
              "oolite-builtin-fastspark",
              "oolite-builtin-flash",
            ]
          : null,
      );
    }
  });

  it("rejects a record missing a DATA-14 field", () => {
    for (const field of [
      "aftWeapon",
      "portWeapon",
      "starboardWeapon",
      "aftWeaponPosition",
      "portWeaponPosition",
      "starboardWeaponPosition",
      "fragmentChance",
      "explosionType",
    ]) {
      const record = { ...firstRecord() };
      delete record[field];
      expect(accepts([record])).toBe(false);
    }
  });

  it("rejects an unknown aft, port or starboard weapon", () => {
    for (const field of ["aftWeapon", "portWeapon", "starboardWeapon"]) {
      for (const value of ["WEAPON_PULSE_LASER", "EQ_WEAPON_THARGOID", "", 7]) {
        expect(accepts([{ ...firstRecord(), [field]: value }])).toBe(false);
      }
      expect(
        accepts([{ ...firstRecord(), [field]: "EQ_WEAPON_BEAM_LASER" }]),
      ).toBe(true);
    }
  });

  it("rejects a facing position that is not three finite numbers", () => {
    for (const field of [
      "aftWeaponPosition",
      "portWeaponPosition",
      "starboardWeaponPosition",
    ]) {
      for (const value of [[0, 0], [0, Number.NaN, 0], "0 0 0"]) {
        expect(accepts([{ ...firstRecord(), [field]: value }])).toBe(false);
      }
    }
  });

  it("rejects a fragmentChance outside 0..1 or not a number", () => {
    for (const value of [-0.1, 1.1, Number.NaN, "0.9", true]) {
      expect(accepts([{ ...firstRecord(), fragmentChance: value }])).toBe(
        false,
      );
    }
    for (const value of [0, 1, 0.5]) {
      expect(accepts([{ ...firstRecord(), fragmentChance: value }])).toBe(true);
    }
  });

  it("rejects an explosionType that is neither null nor an array of strings", () => {
    for (const value of ["slowcloud", 1, {}, [1], [""], undefined]) {
      expect(accepts([{ ...firstRecord(), explosionType: value }])).toBe(false);
    }
    for (const value of [null, [], ["oolite-builtin-slowcloud"]]) {
      expect(accepts([{ ...firstRecord(), explosionType: value }])).toBe(true);
    }
  });

  it("carries laserColor on every record: [1, 0, 1] for the three Viper variants, null for the rest (quick 261119-i9g)", () => {
    const records = generated as Record<string, unknown>[];
    expect(records).toHaveLength(NPC_SHIP_KEYS.length);
    for (const record of records) {
      expect(record["laserColor"]).toEqual(
        ["viper", "viper-interceptor", "viper-pursuit"].includes(
          String(record["key"]),
        )
          ? [1, 0, 1]
          : null,
      );
    }
  });

  it("accepts a laserColor of null or three channels in [0, 1]", () => {
    for (const value of [null, [1, 0, 1], [0, 0, 0], [0.5, 0.25, 1]]) {
      expect(accepts([{ ...firstRecord(), laserColor: value }])).toBe(true);
    }
  });

  it("rejects a record without laserColor and a laserColor that is not a bounded triple or null", () => {
    const record = { ...firstRecord() };
    delete record["laserColor"];
    expect(accepts([record])).toBe(false);
    for (const value of [
      [1.5, 0, 0],
      [-0.1, 0, 0],
      [1, 0],
      [1, 0, 1, 1],
      "magentaColor",
      [Number.NaN, 0, 0],
      undefined,
    ]) {
      expect(accepts([{ ...firstRecord(), laserColor: value }])).toBe(false);
    }
  });

  it("rejects a missing, zero, negative or non-finite mass", () => {
    const { mass: _mass, ...withoutMass } = firstRecord();
    void _mass;
    expect(accepts([withoutMass])).toBe(false);
    for (const mass of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(accepts([{ ...firstRecord(), mass }])).toBe(false);
    }
  });

  it("rejects a mass above the flight magnitude bound (T-16-31)", () => {
    expect(accepts([{ ...firstRecord(), mass: 1e12 }])).toBe(true);
    for (const mass of [1e12 + 1e6, 1e24, 1e300]) {
      expect(accepts([{ ...firstRecord(), mass }])).toBe(false);
    }
  });

  it("carries a positive mass on every record", () => {
    for (const record of generated as Record<string, unknown>[]) {
      expect(typeof record["mass"]).toBe("number");
      expect(record["mass"] as number).toBeGreaterThan(0);
    }
  });

  it("rejects a missing, zero, negative or non-finite radius", () => {
    const { radius: _radius, ...withoutRadius } = firstRecord();
    void _radius;
    expect(accepts([withoutRadius])).toBe(false);
    for (const radius of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(accepts([{ ...firstRecord(), radius }])).toBe(false);
    }
  });

  it("carries a positive finite radius on every record", () => {
    for (const record of generated as Record<string, unknown>[]) {
      expect(typeof record["radius"]).toBe("number");
      expect(Number.isFinite(record["radius"])).toBe(true);
      expect(record["radius"] as number).toBeGreaterThan(0);
    }
  });

  it("rejects a glb that climbs out of models/ or names another origin", () => {
    expect(accepts([{ ...firstRecord(), glb: "../models/viper.glb" }])).toBe(
      false,
    );
    expect(
      accepts([{ ...firstRecord(), glb: "https://example.invalid/viper.glb" }]),
    ).toBe(false);
  });

  it("rejects empty roles and an empty catalogue", () => {
    expect(accepts([{ ...firstRecord(), roles: [] }])).toBe(false);
    expect(accepts([])).toBe(false);
  });
});

describe("the hull bounding box (D16-23)", () => {
  const accepts = (records: unknown): boolean =>
    NpcShipCatalogueSchema.safeParse(records).success;
  const box = (): { min: number[]; max: number[] } => {
    const value = firstRecord()["boundingBox"] as {
      min: number[];
      max: number[];
    };
    return { min: [...value.min], max: [...value.max] };
  };
  const withBox = (value: unknown): unknown[] => [
    { ...firstRecord(), boundingBox: value },
  ];

  it("spans each hull's recorded MODEL_BOUNDS within 1e-3 relative", () => {
    for (const record of generated as Record<string, unknown>[]) {
      const value = record["boundingBox"] as { min: number[]; max: number[] };
      const recorded = MODEL_BOUNDS[record["model"] as string];
      expect(recorded, String(record["key"])).toBeDefined();
      if (recorded === undefined) continue;
      const spans = [recorded.x, recorded.y, recorded.z];
      for (let axis = 0; axis < 3; axis++) {
        const min = value.min[axis] ?? Number.NaN;
        const max = value.max[axis] ?? Number.NaN;
        const want = spans[axis] ?? Number.NaN;
        expect(min, `${String(record["key"])} ${axis}`).toBeLessThanOrEqual(
          max,
        );
        expect(
          Math.abs(max - min - want),
          `${String(record["key"])} axis ${axis}`,
        ).toBeLessThanOrEqual(1e-3 * Math.max(1, Math.abs(want)));
      }
    }
  });

  it("accepts the generated box and a flat one (min equal to max)", () => {
    expect(accepts(withBox(box()))).toBe(true);
    const flat = box();
    flat.max[1] = flat.min[1] ?? 0;
    expect(accepts(withBox(flat))).toBe(true);
  });

  it("rejects a record without a boundingBox", () => {
    const record = { ...firstRecord() };
    delete record["boundingBox"];
    expect(accepts([record])).toBe(false);
  });

  it("rejects a non-finite or malformed corner", () => {
    for (const corner of ["min", "max"] as const) {
      for (const value of [
        [0, Number.NaN, 0],
        [0, 0, Number.POSITIVE_INFINITY],
        [0, 0],
        [0, 0, 0, 0],
        "0 0 0",
      ]) {
        expect(accepts(withBox({ ...box(), [corner]: value }))).toBe(false);
      }
    }
  });

  it("rejects an extra key inside the box", () => {
    expect(accepts(withBox({ ...box(), centre: [0, 0, 0] }))).toBe(false);
  });

  it("rejects min above max on any axis", () => {
    for (let axis = 0; axis < 3; axis++) {
      const swapped = box();
      swapped.min[axis] = (swapped.max[axis] ?? 0) + 1;
      expect(accepts(withBox(swapped)), `axis ${axis}`).toBe(false);
    }
  });
});

describe("NpcShipSchema role fields (DATA-17, plan 21-05)", () => {
  const accepts = (records: unknown): boolean =>
    NpcShipCatalogueSchema.safeParse(records).success;
  const withField = (field: string, value: unknown): unknown[] => [
    { ...firstRecord(), [field]: value },
  ];

  it("carries every new field on every generated record", () => {
    const fields = [
      "bounty",
      "autoAi",
      "autoWeapons",
      "hasScoop",
      "hasFuelInjection",
      "hyperspaceMotor",
      "fuel",
      "scoopPosition",
      "countsAsKill",
      "escorts",
      "escortRoles",
      "missiles",
      "maxMissiles",
    ];
    for (const record of generated as Record<string, unknown>[]) {
      for (const field of fields) expect(record).toHaveProperty(field);
    }
  });

  it("takes aftEjectPosition as three finite numbers or not at all (plan 24-12)", () => {
    expect(accepts(withField("aftEjectPosition", [0, -7.5, -23]))).toBe(true);
    const without = { ...firstRecord() };
    delete without["aftEjectPosition"];
    expect(accepts([without])).toBe(true);
    for (const bad of [null, [0, 0], [0, 0, Number.NaN], "0 0 0"]) {
      expect(accepts(withField("aftEjectPosition", bad)), String(bad)).toBe(
        false,
      );
    }
  });

  it("takes hyperspaceMotor as a plain boolean, never a number or a probability", () => {
    expect(accepts(withField("hyperspaceMotor", true))).toBe(true);
    expect(accepts(withField("hyperspaceMotor", false))).toBe(true);
    for (const bad of [0, 1, 0.5, "no", "yes", null]) {
      expect(accepts(withField("hyperspaceMotor", bad)), String(bad)).toBe(
        false,
      );
    }
    const without = { ...firstRecord() };
    delete without["hyperspaceMotor"];
    expect(accepts([without])).toBe(false);
  });

  it("compiles hyperspaceMotor equal to the recorder's independent reading of shipdata.plist (plan 22-02)", () => {
    // The recorder read each ship's `hasHyperspaceMotor` through Oolite's own
    // populator script and a stub host, with no import of the converter; the
    // catalogue compiles `hyperspace_motor` through `like_ship`. They must agree
    // for every key, the ten hulls that author `no` included.
    const facts = JSON.parse(
      readFileSync(
        join(REPO_ROOT, "tests/oracles/population/fixtures/ship-facts.json"),
        "utf8",
      ),
    ) as { ships: { key: string; hasHyperspaceMotor: boolean }[] };
    const records = generated as { key: string; hyperspaceMotor: boolean }[];
    expect(records.map((record) => record.key)).toEqual(
      facts.ships.map((ship) => ship.key),
    );
    for (const record of records) {
      const fact = facts.ships.find((ship) => ship.key === record.key);
      expect(
        record.hyperspaceMotor,
        `${record.key} against the recorder's fact`,
      ).toBe(fact?.hasHyperspaceMotor);
    }
    expect(
      records.filter((record) => !record.hyperspaceMotor).map((r) => r.key),
    ).toEqual([
      "escape-capsule",
      "gecko",
      "krait",
      "mamba",
      "mamba-escort",
      "shuttle",
      "sidewinder",
      "sidewinder-escort",
      "viper",
      "viper-pursuit",
    ]);
  });

  it("bounds the fuzzy probabilities to 0..1", () => {
    for (const field of [
      "autoAi",
      "autoWeapons",
      "hasScoop",
      "hasFuelInjection",
    ]) {
      expect(accepts(withField(field, 0))).toBe(true);
      expect(accepts(withField(field, 1))).toBe(true);
      expect(accepts(withField(field, 0.5))).toBe(true);
      expect(accepts(withField(field, 1.1))).toBe(false);
      expect(accepts(withField(field, -0.1))).toBe(false);
      expect(accepts(withField(field, Number.NaN))).toBe(false);
      expect(accepts(withField(field, true))).toBe(false);
    }
  });

  it("bounds bounty, fuel, escorts and the missile counts", () => {
    expect(accepts(withField("bounty", 65535))).toBe(true);
    expect(accepts(withField("bounty", 65536))).toBe(false);
    expect(MAX_RECORD_BOUNTY).toBe(MAX_BOUNTY);
    // The heat-insulation record bounds are the entity's own (plan 27-07), so a
    // compiled record can never be refused at spawn (plan 27-02).
    expect(MIN_RECORD_HEAT_INSULATION).toBe(MIN_HEAT_INSULATION);
    expect(MAX_RECORD_HEAT_INSULATION).toBe(MAX_HEAT_INSULATION);
    expect(accepts(withField("bounty", -1))).toBe(false);
    expect(accepts(withField("bounty", 1.5))).toBe(false);
    expect(accepts(withField("fuel", 65535))).toBe(true);
    expect(accepts(withField("fuel", 65536))).toBe(false);
    expect(accepts(withField("escorts", 16))).toBe(true);
    expect(accepts(withField("escorts", 17))).toBe(false);
    expect(accepts(withField("escorts", -1))).toBe(false);
    for (const field of ["missiles", "maxMissiles"]) {
      expect(accepts(withField(field, 32))).toBe(true);
      expect(accepts(withField(field, 33))).toBe(false);
      expect(accepts(withField(field, -1))).toBe(false);
    }
  });

  it("accepts escortRoles as null or authored entries, an empty-string role included", () => {
    expect(accepts(withField("escortRoles", null))).toBe(true);
    expect(
      accepts(
        withField("escortRoles", [
          { min: -2, max: 2, role: "escort" },
          { min: 0, max: 2, role: "" },
        ]),
      ),
    ).toBe(true);
    expect(accepts(withField("escortRoles", [{ min: 0, max: 2 }]))).toBe(false);
    expect(
      accepts(withField("escortRoles", [{ min: 0, max: 2, role: 3 }])),
    ).toBe(false);
    expect(
      accepts(
        withField("escortRoles", [{ min: 0, max: 2, role: "a", extra: 1 }]),
      ),
    ).toBe(false);
  });

  it("bounds escortRoles at MAX_ESCORTS entries and each role's length and shape (review APP-WR-02)", () => {
    expect(MAX_ESCORT_ROLE_ENTRIES).toBe(16);
    const entries = (count: number): unknown[] =>
      Array.from({ length: count }, () => ({ min: 0, max: 2, role: "escort" }));
    expect(
      accepts(withField("escortRoles", entries(MAX_ESCORT_ROLE_ENTRIES))),
    ).toBe(true);
    expect(
      accepts(withField("escortRoles", entries(MAX_ESCORT_ROLE_ENTRIES + 1))),
    ).toBe(false);
    const role = (name: string): boolean =>
      accepts(withField("escortRoles", [{ min: 0, max: 2, role: name }]));
    for (const ok of [
      "",
      "escort",
      "escort-heavy",
      "pirate-light-fighter",
      "Escort_2+",
      "a".repeat(MAX_ESCORT_ROLE_LENGTH),
    ]) {
      expect(role(ok), JSON.stringify(ok)).toBe(true);
    }
    for (const bad of [
      "a".repeat(MAX_ESCORT_ROLE_LENGTH + 1),
      "-escort",
      "escort role",
      "escort++",
      "escort(0.5)",
      "[viper]",
    ]) {
      expect(role(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it("refuses a record that leaves a new field out or carries an unknown one", () => {
    const without = { ...firstRecord() };
    delete without["countsAsKill"];
    expect(accepts([without])).toBe(false);
    // Revised by plan 27-07 (D-12): `hasEscapePod` and `heatInsulation` are
    // compiled fields now, so each is refused out of range and when missing,
    // and the unknown-field half keeps one uncompiled key, `scannerRange`.
    expect(accepts(withField("hasEscapePod", 1.5))).toBe(false);
    const withoutPod = { ...firstRecord() };
    delete withoutPod["hasEscapePod"];
    expect(accepts([withoutPod])).toBe(false);
    expect(accepts(withField("heatInsulation", 0.1))).toBe(false);
    const withoutInsulation = { ...firstRecord() };
    delete withoutInsulation["heatInsulation"];
    expect(accepts([withoutInsulation])).toBe(false);
    expect(accepts(withField("scannerRange", 25600))).toBe(false);
  });

  it("takes hasEscapePod in 0..1 and heatInsulation in the record bounds (DATA-10, plan 27-07)", () => {
    for (const ok of [0, 0.25, 1]) {
      expect(accepts(withField("hasEscapePod", ok)), String(ok)).toBe(true);
    }
    for (const bad of [-0.1, 1.5, Number.NaN, true]) {
      expect(accepts(withField("hasEscapePod", bad)), String(bad)).toBe(false);
    }
    for (const ok of [0.125, 1, 2.5, 1e7]) {
      expect(accepts(withField("heatInsulation", ok)), String(ok)).toBe(true);
    }
    for (const bad of [0, 0.1, 2e7, Number.POSITIVE_INFINITY, "1"]) {
      expect(accepts(withField("heatInsulation", bad)), String(bad)).toBe(
        false,
      );
    }
  });
});

describe("NpcShipSchema missile and exhaust data (DATA-19, plan 34-12)", () => {
  const accepts = (records: unknown): boolean =>
    NpcShipCatalogueSchema.safeParse(records).success;
  const withField = (field: string, value: unknown): unknown[] => [
    { ...firstRecord(), [field]: value },
  ];

  /**
   * has_ecm per record, read by hand from shipdata.plist through like_ship:
   * adder 0.01 (line 121), anaconda 0.95 (295), asp 0.85 (462), boa 0.75
   * (720), boa-mk2 0.95 (881), cobra3 0.15 (1305), cobra3-alternate 0.95
   * (1365), cobra3-pirate 0.1 (1403), ferdelance yes (2207), python-blackdog
   * 0.75 (3092), viper yes (3844) and viper-interceptor yes (3984). The other
   * records author none.
   */
  const HAS_ECM: Readonly<Record<string, number>> = {
    adder: Math.fround(0.01),
    anaconda: Math.fround(0.95),
    "anaconda-pirate": Math.fround(0.95),
    asp: Math.fround(0.85),
    boa: 0.75,
    "boa-mk2": Math.fround(0.95),
    "boa-mk2-pirate": Math.fround(0.95),
    "boa-pirate": 0.75,
    "cobra3-alternate": Math.fround(0.95),
    "cobra3-pirate": Math.fround(0.1),
    "cobra3-player": Math.fround(0.15),
    "cobra3-trader": Math.fround(0.15),
    cobramk1: 0,
    "cobramk1-alt": 0,
    "escape-capsule": 0,
    ferdelance: 1,
    gecko: 0,
    krait: 0,
    mamba: 0,
    "mamba-escort": 0,
    moray: 0,
    morayMED: 0,
    python: 0,
    "python-blackdog": 0.75,
    "python-trader": 0,
    shuttle: 0,
    sidewinder: 0,
    "sidewinder-escort": 0,
    viper: 1,
    "viper-interceptor": 1,
    "viper-pursuit": 1,
  };

  it("carries Oolite's has_ecm chance on every generated record", () => {
    const chances = (generated as { key: string; hasEcm: number }[]).map(
      (record) => [record.key, record.hasEcm],
    );
    expect(Object.fromEntries(chances)).toEqual(HAS_ECM);
  });

  it("refuses a record without one of the three fields", () => {
    for (const field of ["hasEcm", "missileLaunchPosition", "exhaust"]) {
      expect(firstRecord()).toHaveProperty(field);
      const without = { ...firstRecord() };
      Reflect.deleteProperty(without, field);
      expect(accepts([without]), field).toBe(false);
    }
  });

  it("takes hasEcm in 0..1 only", () => {
    for (const ok of [0, 0.25, 1]) {
      expect(accepts(withField("hasEcm", ok)), String(ok)).toBe(true);
    }
    for (const bad of [-0.1, 1.5, Number.NaN, true]) {
      expect(accepts(withField("hasEcm", bad)), String(bad)).toBe(false);
    }
  });

  it("takes the launch position as three bounded finite numbers", () => {
    const bound = MAX_LAUNCH_POSITION_MAGNITUDE;
    expect(
      accepts(withField("missileLaunchPosition", [0, -bound, bound])),
    ).toBe(true);
    for (const bad of [
      null,
      "0 -5 10",
      [0, -5],
      [0, -5, 10, 1],
      [0, -5, bound + 1],
      [-bound - 1, -5, 10],
      [0, Number.NaN, 10],
      [0, Number.NEGATIVE_INFINITY, 10],
    ]) {
      expect(
        accepts(withField("missileLaunchPosition", bad)),
        JSON.stringify(bad),
      ).toBe(false);
    }
  });

  it("refuses the launch position Oolite calls illegal, on the axis and not ahead of the origin", () => {
    for (const illegal of [
      [0, 0, 0],
      [0, 0, -12.5],
      [-0, 0, -0],
    ]) {
      expect(
        accepts(withField("missileLaunchPosition", illegal)),
        JSON.stringify(illegal),
      ).toBe(false);
    }
    for (const legal of [
      [0, 0, 4.5],
      [0, -8.5, -11],
      [2, 0, -11],
    ]) {
      expect(
        accepts(withField("missileLaunchPosition", legal)),
        JSON.stringify(legal),
      ).toBe(true);
    }
  });

  it("takes one to four plumes, each a position and a scale", () => {
    const plume = { position: [0, 1, -20], scale: [3, 3, 1] };
    for (const count of [1, 4]) {
      const plumes = Array.from({ length: count }, () => plume);
      expect(accepts(withField("exhaust", plumes)), String(count)).toBe(true);
    }
    for (const bad of [
      null,
      [],
      Array.from({ length: 5 }, () => plume),
      [{ position: [0, 1, -20] }],
      [{ ...plume, colour: [1, 0, 0] }],
    ]) {
      expect(accepts(withField("exhaust", bad)), JSON.stringify(bad)).toBe(
        false,
      );
    }
  });
});

describe("NpcShipSchema threat-assessment hull facts (plan 23-37)", () => {
  const accepts = (records: unknown): boolean =>
    NpcShipCatalogueSchema.safeParse(records).success;
  const withField = (field: string, value: unknown): unknown[] => [
    { ...firstRecord(), [field]: value },
  ];

  it("takes weaponFacings as an integer mask within 0..15", () => {
    for (const ok of [0, 1, 3, 15]) {
      expect(accepts(withField("weaponFacings", ok)), String(ok)).toBe(true);
    }
    for (const bad of [16, -1, 1.5]) {
      expect(accepts(withField("weaponFacings", bad)), String(bad)).toBe(false);
    }
  });

  it("takes turretCount as an integer within 0..MAX_TURRET_COUNT", () => {
    expect(MAX_TURRET_COUNT).toBe(64);
    expect(accepts(withField("turretCount", 0))).toBe(true);
    expect(accepts(withField("turretCount", MAX_TURRET_COUNT))).toBe(true);
    for (const bad of [-1, 65, 1.5]) {
      expect(accepts(withField("turretCount", bad)), String(bad)).toBe(false);
    }
  });

  it("refuses a record that leaves either field out", () => {
    for (const field of ["weaponFacings", "turretCount"]) {
      const without = { ...firstRecord() };
      delete without[field];
      expect(accepts([without]), field).toBe(false);
    }
  });
});

describe("the AI's kind facts of the compiled catalogue (aiShipKindsFrom, plan 23-37)", () => {
  // Expected values read from third_party/oolite/Config/shipdata.plist through
  // like_ship, never from a converter run: `weapon_facings` is 1 on the adder,
  // gecko, krait, mamba, morayMED, sidewinder and viper templates (and the
  // mamba-escort, sidewinder-escort, viper-interceptor and viper-pursuit hulls
  // that reach or author it), 3 on the asp and cobramk1 templates (cobramk1-alt
  // through like_ship), 0 on the shuttle, and 15 or absent (Oolite's default
  // 15, ShipEntity.m:298) on the other fourteen. No NPC template declares a
  // `ball_turret` subentity.
  const FACINGS_ONE = [
    "adder",
    "gecko",
    "krait",
    "mamba",
    "mamba-escort",
    "morayMED",
    "sidewinder",
    "sidewinder-escort",
    "viper",
    "viper-interceptor",
    "viper-pursuit",
  ];
  const FACINGS_THREE = ["asp", "cobramk1", "cobramk1-alt"];

  function expectedFacings(key: string): number {
    if (key === "shuttle") return 0;
    if (FACINGS_ONE.includes(key)) return 1;
    if (FACINGS_THREE.includes(key)) return 3;
    return 15;
  }

  async function kinds(): Promise<ReturnType<typeof aiShipKindsFrom>> {
    return aiShipKindsFrom(await loadNpcCatalogue());
  }

  function kindOf(
    list: ReturnType<typeof aiShipKindsFrom>,
    key: string,
  ): ReturnType<typeof aiShipKindsFrom>[number] {
    const kind = list.find((candidate) => candidate.specKey === key);
    if (kind === undefined) throw new Error(`no kind facts for "${key}"`);
    return kind;
  }

  it("gives every roster hull Oolite's weapon facings and a turret count of 0", async () => {
    const list = await kinds();
    expect(list.map((kind) => kind.specKey)).toEqual([...NPC_SHIP_KEYS]);
    // 16 with plan 27-08: cobra3-player inherits weapon_facings 15 from
    // oolite_template_cobra3 (shipdata.plist:1348) and the capsule authors
    // none, so it takes DEFAULT_WEAPON_FACINGS 15.
    const fifteen = list.filter((kind) => kind.weaponFacings === 15);
    expect(fifteen).toHaveLength(16);
    for (const kind of list) {
      expect(kind.weaponFacings, kind.specKey).toBe(
        expectedFacings(kind.specKey),
      );
      expect(kind.turretCount, kind.specKey).toBe(0);
    }
  });

  it("hands the asp a fore beam and nothing else, the shuttle no weapon, and the anaconda a fore and an aft pulse laser", async () => {
    const list = await kinds();
    expect(kindOf(list, "asp").weapons).toEqual({
      fore: "EQ_WEAPON_BEAM_LASER",
      aft: "EQ_WEAPON_NONE",
      port: "EQ_WEAPON_NONE",
      starboard: "EQ_WEAPON_NONE",
    });
    expect(kindOf(list, "shuttle").weaponFacings).toBe(0);
    expect(kindOf(list, "shuttle").weapons).toEqual({
      fore: "EQ_WEAPON_NONE",
      aft: "EQ_WEAPON_NONE",
      port: "EQ_WEAPON_NONE",
      starboard: "EQ_WEAPON_NONE",
    });
    expect(kindOf(list, "anaconda").weapons).toEqual({
      fore: "EQ_WEAPON_PULSE_LASER",
      aft: "EQ_WEAPON_PULSE_LASER",
      port: "EQ_WEAPON_NONE",
      starboard: "EQ_WEAPON_NONE",
    });
  });

  it("falls back to Oolite's default for a value outside its domain", () => {
    const base = {
      key: "probe",
      maxCargo: 0,
      hasScoop: 0,
      weaponFacings: 15,
      turretCount: 0,
      forwardWeapon: "EQ_WEAPON_NONE",
      aftWeapon: "EQ_WEAPON_NONE",
      portWeapon: "EQ_WEAPON_NONE",
      starboardWeapon: "EQ_WEAPON_NONE",
      maxMissiles: 0,
      hyperspaceMotor: true,
    };
    const facingsOf = (weaponFacings: number): number =>
      aiShipKindsFrom([{ ...base, weaponFacings }])[0]?.weaponFacings ?? -1;
    // Masked with 15 as ShipEntity.m:298 masks Oolite's signed int read.
    expect(facingsOf(17)).toBe(1);
    expect(facingsOf(-1)).toBe(15);
    expect(facingsOf(3)).toBe(3);
    expect(facingsOf(0)).toBe(0);
    // Not an integer: Oolite's default, VALID_WEAPON_FACINGS.
    for (const bad of [Number.NaN, 1.5, Number.POSITIVE_INFINITY]) {
      expect(facingsOf(bad), String(bad)).toBe(15);
    }
    const turretsOf = (turretCount: number): number =>
      aiShipKindsFrom([{ ...base, turretCount }])[0]?.turretCount ?? -1;
    expect(turretsOf(2)).toBe(2);
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(turretsOf(bad), String(bad)).toBe(0);
    }
    const unknown = aiShipKindsFrom([
      {
        ...base,
        forwardWeapon: "WEAPON_PULSE_LASER",
        aftWeapon: "EQ_WEAPON_THARGOID_LASER",
        portWeapon: "",
        starboardWeapon: "EQ_WEAPON_MINING_LASER",
      },
    ])[0];
    expect(unknown?.weapons).toEqual({
      fore: "EQ_WEAPON_NONE",
      aft: "EQ_WEAPON_NONE",
      port: "EQ_WEAPON_NONE",
      starboard: "EQ_WEAPON_MINING_LASER",
    });
  });

  it("gives each hull Oolite's missile capacity, its max_missiles (ShipEntity.m:3521-3524)", async () => {
    // shipdata.plist: the anaconda template authors max_missiles 7 (349), the
    // cobra3 template 4 (1337, which cobra3-trader reaches through like_ship),
    // the boa-mk2 template 5 (923). The gecko authors missiles 1 (2324) and no
    // max_missiles, so it defaults to missiles (ShipEntity.m:326): 1. The krait
    // authors missiles 0 (2555) and no max_missiles: 0. Every NPC still spawns
    // with no missile (E-194): the capacity is read, the load is not.
    const list = await kinds();
    expect(kindOf(list, "anaconda").missileCapacity).toBe(7);
    expect(kindOf(list, "cobra3-trader").missileCapacity).toBe(4);
    expect(kindOf(list, "boa-mk2").missileCapacity).toBe(5);
    expect(kindOf(list, "gecko").missileCapacity).toBe(1);
    expect(kindOf(list, "krait").missileCapacity).toBe(0);
  });

  it("gives each hull Oolite's hasHyperspaceMotor (plan 23-14)", async () => {
    // shipdata.plist: the gecko (2287), sidewinder (3569) and viper (3846)
    // templates author hyperspace_motor = no; the anaconda and cobra3
    // templates author none, Oolite's default YES.
    const list = await kinds();
    expect(kindOf(list, "gecko").hyperspaceMotor).toBe(false);
    expect(kindOf(list, "sidewinder").hyperspaceMotor).toBe(false);
    expect(kindOf(list, "viper").hyperspaceMotor).toBe(false);
    expect(kindOf(list, "anaconda").hyperspaceMotor).toBe(true);
    expect(kindOf(list, "cobra3-trader").hyperspaceMotor).toBe(true);
  });

  it("reads a missile capacity outside its domain as 0, floors a fraction and bounds it by SHIPENTITY_MAX_MISSILES", () => {
    const base = {
      key: "probe",
      maxCargo: 0,
      hasScoop: 0,
      weaponFacings: 15,
      turretCount: 0,
      forwardWeapon: "EQ_WEAPON_NONE",
      aftWeapon: "EQ_WEAPON_NONE",
      portWeapon: "EQ_WEAPON_NONE",
      starboardWeapon: "EQ_WEAPON_NONE",
      maxMissiles: 0,
      hyperspaceMotor: true,
    };
    const capacityOf = (maxMissiles: number): number =>
      aiShipKindsFrom([{ ...base, maxMissiles }])[0]?.missileCapacity ?? -1;
    expect(capacityOf(3)).toBe(3);
    expect(capacityOf(2.7)).toBe(2);
    expect(capacityOf(32)).toBe(32);
    expect(capacityOf(33)).toBe(32);
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(capacityOf(bad), String(bad)).toBe(0);
    }
  });
});

describe("boot-path isolation", () => {
  it("names the generated file and no other ship catalogue", () => {
    const source = readFileSync(join(REPO_ROOT, LOADER), "utf8");
    expect(source).toContain("./generated/ships-npc.json");
    expect(source).not.toMatch(/generated\/ships\.json/);
    expect(source).not.toMatch(/generated\/ships-client\.json/);
  });

  it("is named by no non-test source file other than the loader and the start-up that loads it", () => {
    // Start-up imports the loader and calls it only when traffic is on, so a
    // traffic-off session (every plain browser spec, plan 12-03) never fetches
    // the chunk. No other source file may name the catalogue.
    const named = sourceFiles("src").filter((file) =>
      readFileSync(join(REPO_ROOT, file), "utf8").includes("ships-npc"),
    );
    expect([...named].sort()).toEqual(
      ["src/app/session/start-session.ts", LOADER].sort(),
    );
  });
});
