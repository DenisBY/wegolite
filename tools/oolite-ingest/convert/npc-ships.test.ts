// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC ship records (DATA-10, DATA-11 stage 1, DATA-13, D-02, D-05, D-06).
 *
 * The expected values live in `tests/golden/content/ships-npc.json`, which was
 * written by hand from `shipdata.plist` and is never generated. The compiled
 * records (fifty fields: the Phase 9 six, the Phase 10 `mass`, the Phase 12
 * `radius`, the five Phase 13 combat fields, the four Phase 14 flight fields,
 * the ten Phase 15 DATA-14 fields, the Phase 16 `boundingBox`, the quick
 * 261119-i9g `laserColor`, the twelve plan 21-05 DATA-17 role fields, the
 * plan 22-05 `hyperspaceMotor`, the plan 23-37 `weaponFacings` and
 * `turretCount`, the plan 24-12 `aftEjectPosition`, the plan 27-07 DATA-10
 * `hasEscapePod` and `heatInsulation` and the plan 34-12 DATA-19 `hasEcm`,
 * `missileLaunchPosition` and `exhaust`)
 * are compared with it, with the resolved template parents, and with the committed generated
 * file, so a drift in any one of the four fails.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  NpcShipSchema,
  type NpcShip,
} from "../../../src/content/schemas/ship-npc.js";
import { isContentError } from "../content-error.js";
import type { ContentError } from "../content-error.js";
import { parseOpenStep } from "../openstep/parser.js";
import type { PlistValue } from "../openstep/plist-value.js";
import { getEntry, getString } from "../openstep/plist-value.js";
import { parseDat } from "./dat.js";
import type { ParsedMesh } from "./dat.js";
import {
  EMITTED_ENTRIES,
  MODEL_SOURCE_FILES,
  NPC_SHIP_GLBS,
  npcGlbFile,
} from "./glb.js";
import { NPC_GLB_PATH_PATTERN } from "../../../src/content/npc-glb-path.js";
import {
  DEFAULT_AI_TYPE,
  DEFAULT_AUTO_AI,
  DEFAULT_AUTO_WEAPONS,
  DEFAULT_BOUNTY,
  DEFAULT_COUNTS_AS_KILL,
  DEFAULT_ENERGY_RECHARGE_RATE,
  DEFAULT_ESCORTS,
  DEFAULT_ESCORT_ROLES,
  DEFAULT_FUEL,
  DEFAULT_HAS_ECM,
  DEFAULT_HAS_ESCAPE_POD,
  DEFAULT_HAS_FUEL_INJECTION,
  DEFAULT_HAS_SCOOP,
  DEFAULT_HEAT_INSULATION,
  DEFAULT_HYPERSPACE_MOTOR,
  DEFAULT_MISSILES,
  DEFAULT_EXPLOSION_TYPE,
  DEFAULT_FACING_WEAPON,
  DEFAULT_FORWARD_WEAPON,
  DEFAULT_FRAGMENT_CHANCE,
  DEFAULT_LASER_COLOR,
  DEFAULT_LIKELY_CARGO,
  DEFAULT_MAX_CARGO,
  DEFAULT_MAX_ENERGY,
  DEFAULT_MAX_FLIGHT_PITCH,
  DEFAULT_MAX_FLIGHT_ROLL,
  DEFAULT_MAX_FLIGHT_SPEED,
  DEFAULT_SCAN_CLASS,
  DEFAULT_THRUST,
  DEFAULT_WEAPON_FACINGS,
  FORWARD_WEAPON_KEYS,
  MISSILE_ASSUMED_ABSENT_KEYS,
  NPC_SHIP_KEYS,
  NPC_SHIPS_PATH,
  OOCOLOR_NAMED_RGB,
  STEERING_ASSUMED_ABSENT_KEYS,
  compileNpcShips,
  emitNpcShips,
  facingWeapon,
  laserColorExtra,
} from "./npc-ships.js";
import { computeShipMasses, shipMass } from "./ship-mass.js";
import { computeShipRadii } from "./ship-radius.js";
import { compileShips } from "./ships.js";
import type { ShipCatalogue } from "./ships.js";
import { aiShipKindsFrom } from "../../../src/sim/npc/stats.js";

const REPO = new URL("../../../", import.meta.url);
const SHIPDATA = "third_party/oolite/Config/shipdata.plist";
const OVERRIDES = "third_party/oolite/Config/shipdata-overrides.plist";

function readText(relative: string): string {
  return readFileSync(new URL(relative, REPO), "utf8");
}

function load(relative: string): PlistValue {
  return parseOpenStep(readText(relative), relative);
}

const shipdata = load(SHIPDATA);
const catalogue: ShipCatalogue = compileShips(shipdata, load(OVERRIDES));

/** Every vendored mesh a GLB is built from, parsed once. */
function loadMeshes(): Record<string, ParsedMesh> {
  const names = new Set<string>();
  for (const files of Object.values(MODEL_SOURCE_FILES)) {
    for (const file of files) names.add(file);
  }
  const meshes: Record<string, ParsedMesh> = {};
  for (const name of [...names].sort()) {
    const file = `third_party/oolite/Models/${name}`;
    meshes[name] = parseDat(readText(file), file);
  }
  return meshes;
}

const meshes = loadMeshes();
const masses = computeShipMasses(NPC_SHIP_KEYS, catalogue, meshes);
const radii = computeShipRadii(NPC_SHIP_KEYS, catalogue, meshes);
const records = compileNpcShips(catalogue, masses, radii, meshes);

interface Golden {
  readonly version: number;
  readonly keys: string[];
  readonly fields: string[];
  readonly defaults: {
    readonly aiType: string;
    readonly scanClass: string;
    readonly maxEnergy: number;
    readonly energyRechargeRate: number;
    readonly forwardWeapon: string;
    readonly forwardWeaponPosition: number[];
    readonly maxFlightSpeed: number;
    readonly maxFlightRoll: number;
    readonly maxFlightPitch: number;
    readonly thrust: number;
    readonly likelyCargo: number;
    readonly maxCargo: number;
    readonly weaponFacings: number;
    readonly turretCount: number;
    readonly aftWeapon: string;
    readonly portWeapon: string;
    readonly starboardWeapon: string;
    readonly aftWeaponPosition: number[];
    readonly portWeaponPosition: number[];
    readonly starboardWeaponPosition: number[];
    readonly fragmentChance: number;
    readonly explosionType: string[] | null;
    readonly laserColor: number[] | null;
    readonly bounty: number;
    readonly autoAi: number;
    readonly autoWeapons: number;
    readonly hasScoop: number;
    readonly hasFuelInjection: number;
    readonly hyperspaceMotor: boolean;
    readonly fuel: number;
    readonly scoopPosition: number[];
    readonly countsAsKill: boolean;
    readonly escorts: number;
    readonly escortRoles: null;
    readonly missiles: number;
    readonly hasEscapePod: number;
    readonly heatInsulation: number;
    readonly hasEcm: number;
  };
  readonly examples: NpcShip[];
  readonly sources: string[];
}

const golden = JSON.parse(
  readText("tests/golden/content/ships-npc.json"),
) as Golden;

function requireEntry(key: string): ShipCatalogue["entries"][number] {
  const match = catalogue.entries.find((item) => item.key === key);
  if (match === undefined) throw new Error(`catalogue entry "${key}" missing`);
  return match;
}

function requireRecord(key: string): NpcShip {
  const match = records.find((item) => item.key === key);
  if (match === undefined) throw new Error(`NPC record "${key}" missing`);
  return match;
}

/**
 * The role tokens the milestone's populator and AI resolve (probability
 * suffixes stripped): traders, hunters, pirates, police and their escorts.
 */
const ROSTER_ROLES: ReadonlySet<string> = new Set([
  "trader",
  "trader-courier",
  "trader-smuggler",
  "hunter",
  "hunter-medium",
  "hunter-heavy",
  "pirate",
  "pirate-light-fighter",
  "pirate-medium-fighter",
  "pirate-heavy-fighter",
  "pirate-interceptor",
  "pirate-light-freighter",
  "pirate-medium-freighter",
  "pirate-heavy-freighter",
  "police",
  "interceptor",
  "wingman",
  "escort",
  "escort-medium",
  "escort-heavy",
]);

/** The three Viper variants: `scan_class` and `laser_color` are authored on them only. */
const VIPER_VARIANTS = ["viper", "viper-interceptor", "viper-pursuit"];

/** The six hulls that author an aft weapon, and the equipment key it compiles to. */
const AFT_ARMED: Readonly<Record<string, string>> = {
  anaconda: "EQ_WEAPON_PULSE_LASER",
  "anaconda-pirate": "EQ_WEAPON_BEAM_LASER",
  boa: "EQ_WEAPON_BEAM_LASER",
  "boa-mk2": "EQ_WEAPON_BEAM_LASER",
  "boa-mk2-pirate": "EQ_WEAPON_BEAM_LASER",
  "boa-pirate": "EQ_WEAPON_BEAM_LASER",
};

function capture(fn: () => unknown): ContentError {
  try {
    fn();
  } catch (error) {
    if (isContentError(error)) return error;
    throw error;
  }
  throw new Error("expected a ContentError, but no error was thrown");
}

function walk(directory: URL, found: string[] = []): string[] {
  for (const name of readdirSync(directory).sort()) {
    const child = new URL(`${name}`, directory);
    if (statSync(child).isDirectory()) {
      walk(new URL(`${name}/`, directory), found);
    } else {
      found.push(name);
    }
  }
  return found;
}

describe("NPC ship records", () => {
  it("holds one record per key, in code-unit order, equal to the golden keys", () => {
    expect(records.map((record) => record.key)).toEqual([...NPC_SHIP_KEYS]);
    expect([...NPC_SHIP_KEYS]).toEqual(golden.keys);
    expect([...NPC_SHIP_KEYS]).toEqual(
      [...NPC_SHIP_KEYS].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    );
    expect(records).toHaveLength(NPC_SHIP_KEYS.length);
    expect(records).toHaveLength(golden.keys.length);
  });

  it("holds the 28 records the in-scope roles resolve to over the like_ship-resolved catalogue, plus shuttle, cobra3-player and escape-capsule (DATA-17, D-09, D-08)", () => {
    const resolved = (
      JSON.parse(readText("src/content/generated/ships.json")) as {
        key: string;
        isTemplate: boolean;
        model: string | null;
        roles: string[] | null;
      }[]
    ).filter(
      (entry) =>
        !entry.isTemplate &&
        (entry.roles ?? []).some((token) =>
          ROSTER_ROLES.has(token.replace(/\([^)]*\)$/, "")),
        ),
    );
    expect(resolved.map((entry) => entry.key)).toHaveLength(28);
    // 18 distinct models carry the 28 records.
    expect(new Set(resolved.map((entry) => entry.model)).size).toBe(18);
    const expected = [
      ...resolved.map((entry) => entry.key),
      "shuttle",
      "cobra3-player",
      "escape-capsule",
    ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect([...NPC_SHIP_KEYS]).toEqual(expected);
    expect(NPC_SHIP_KEYS).toHaveLength(31);
    // Each extra's only role is outside the in-scope set, so the populator
    // never draws it. shuttle stays for INERT_POPULATION and the ?test=1 flyer
    // hook (RESEARCH A1); cobra3-player is the doppelganger record of Phase 31
    // (D-09); escape-capsule is the capsule of Phases 31 and 32 (D-08).
    expect(requireRecord("shuttle").roles).toEqual(["shuttle"]);
    expect(requireRecord("cobra3-player").roles).toEqual(["player"]);
    expect(requireRecord("escape-capsule").roles).toEqual(["escape-capsule"]);
    for (const extra of ["shuttle", "cobra3-player", "escape-capsule"]) {
      expect(resolved.map((entry) => entry.key)).not.toContain(extra);
    }
  });

  it("carries exactly the golden's fifty fields and passes the strict schema", () => {
    for (const record of records) {
      expect(Object.keys(record).sort()).toEqual(golden.fields);
      expect(golden.fields).toHaveLength(50);
      expect(NpcShipSchema.safeParse(record).success).toBe(true);
    }
  });

  it("pins the compiled defaults to the golden", () => {
    expect(DEFAULT_AI_TYPE).toBe(golden.defaults.aiType);
    expect(DEFAULT_SCAN_CLASS).toBe(golden.defaults.scanClass);
    expect(DEFAULT_MAX_ENERGY).toBe(golden.defaults.maxEnergy);
    expect(DEFAULT_ENERGY_RECHARGE_RATE).toBe(
      golden.defaults.energyRechargeRate,
    );
    expect(DEFAULT_FORWARD_WEAPON).toBe(golden.defaults.forwardWeapon);
    expect(DEFAULT_MAX_FLIGHT_SPEED).toBe(golden.defaults.maxFlightSpeed);
    expect(DEFAULT_MAX_FLIGHT_ROLL).toBe(golden.defaults.maxFlightRoll);
    expect(DEFAULT_MAX_FLIGHT_PITCH).toBe(golden.defaults.maxFlightPitch);
    expect(DEFAULT_THRUST).toBe(golden.defaults.thrust);
    expect(DEFAULT_LIKELY_CARGO).toBe(golden.defaults.likelyCargo);
    expect(DEFAULT_MAX_CARGO).toBe(golden.defaults.maxCargo);
    expect(DEFAULT_WEAPON_FACINGS).toBe(golden.defaults.weaponFacings);
    expect(DEFAULT_FACING_WEAPON).toBe(golden.defaults.aftWeapon);
    expect(DEFAULT_FACING_WEAPON).toBe(golden.defaults.portWeapon);
    expect(DEFAULT_FACING_WEAPON).toBe(golden.defaults.starboardWeapon);
    expect(DEFAULT_FRAGMENT_CHANCE).toBe(golden.defaults.fragmentChance);
    expect(DEFAULT_FRAGMENT_CHANCE).toBe(Math.fround(0.9));
    expect(DEFAULT_EXPLOSION_TYPE).toBe(golden.defaults.explosionType);
    expect(DEFAULT_LASER_COLOR).toBe(golden.defaults.laserColor);
    expect(DEFAULT_BOUNTY).toBe(golden.defaults.bounty);
    expect(DEFAULT_AUTO_AI).toBe(golden.defaults.autoAi);
    expect(DEFAULT_AUTO_WEAPONS).toBe(golden.defaults.autoWeapons);
    expect(DEFAULT_HAS_SCOOP).toBe(golden.defaults.hasScoop);
    expect(DEFAULT_HAS_FUEL_INJECTION).toBe(golden.defaults.hasFuelInjection);
    expect(DEFAULT_HYPERSPACE_MOTOR).toBe(golden.defaults.hyperspaceMotor);
    expect(DEFAULT_HYPERSPACE_MOTOR).toBe(true);
    expect(DEFAULT_FUEL).toBe(golden.defaults.fuel);
    expect(DEFAULT_COUNTS_AS_KILL).toBe(golden.defaults.countsAsKill);
    expect(DEFAULT_ESCORTS).toBe(golden.defaults.escorts);
    expect(DEFAULT_ESCORT_ROLES).toBe(golden.defaults.escortRoles);
    expect(DEFAULT_MISSILES).toBe(golden.defaults.missiles);
    expect(DEFAULT_HAS_ESCAPE_POD).toBe(golden.defaults.hasEscapePod);
    expect(DEFAULT_HEAT_INSULATION).toBe(golden.defaults.heatInsulation);
    expect(DEFAULT_HAS_ECM).toBe(golden.defaults.hasEcm);
  });

  it.each(golden.examples.map((example) => [example.key, example] as const))(
    "compiles %s to the hand-written worked example",
    (key, example) => {
      expect(requireRecord(key)).toEqual(example);
    },
  );

  it("resolves like_ship: each record equals its template parent", () => {
    const root = shipdata;
    if (root.kind !== "dict") throw new Error("shipdata root is not a dict");
    for (const key of NPC_SHIP_KEYS) {
      const raw = getEntry(root, key);
      if (raw === undefined || raw.value.kind !== "dict") {
        throw new Error(`raw shipdata entry "${key}" is not a dictionary`);
      }
      expect(raw.value.entries.map((field) => field.key)).toEqual([
        "like_ship",
      ]);
      const like = getEntry(raw.value, "like_ship");
      expect(like?.value).toMatchObject({
        kind: "string",
        value: `oolite_template_${key}`,
      });

      const template = requireEntry(`oolite_template_${key}`);
      const record = requireRecord(key);
      expect(record.roles).toEqual(template.roles);
      expect(record.model).toBe(template.model);
      expect(record.aiType).toBe(template.extras["ai_type"]);
    }
  });

  it("authors the three Viper variants' and the capsule's scan class and defaults the other 27", () => {
    for (const key of VIPER_VARIANTS) {
      expect(requireEntry(`oolite_template_${key}`).extras["scan_class"]).toBe(
        "CLASS_POLICE",
      );
      expect(requireRecord(key).scanClass).toBe("CLASS_POLICE");
    }
    // The capsule is a cargo-class ship (D-08, shipdata.plist:2126).
    expect(
      requireEntry("oolite_template_escape-capsule").extras["scan_class"],
    ).toBe("CLASS_CARGO");
    expect(requireRecord("escape-capsule").scanClass).toBe("CLASS_CARGO");
    for (const key of NPC_SHIP_KEYS) {
      if (VIPER_VARIANTS.includes(key) || key === "escape-capsule") continue;
      expect(requireEntry(`oolite_template_${key}`).extras).not.toHaveProperty(
        "scan_class",
      );
      expect(requireRecord(key).scanClass).toBe(DEFAULT_SCAN_CLASS);
    }
  });

  it("names each glb after its record key in lower case and finds the file under public/", () => {
    for (const record of records) {
      expect(record.glb).toBe(`models/${npcGlbFile(record.key)}`);
      expect(NPC_GLB_PATH_PATTERN.test(record.glb), record.key).toBe(true);
      // One GLB per record: its row has this record as the only owner.
      expect(EMITTED_ENTRIES[record.glb.slice("models/".length)]).toEqual([
        record.key,
      ]);
      expect(existsSync(new URL(`public/${record.glb}`, REPO))).toBe(true);
      expect(NPC_SHIP_GLBS).toContain(record.glb.slice("models/".length));
    }
    expect(
      records.map((record) => record.glb.slice("models/".length)).sort(),
    ).toEqual([...NPC_SHIP_GLBS]);
  });

  it("regenerates the committed file byte for byte", () => {
    const emitted = emitNpcShips(catalogue, masses, radii, meshes);
    expect(emitted.path).toBe(NPC_SHIPS_PATH);
    expect(
      Buffer.from(emitted.bytes).equals(
        readFileSync(new URL(NPC_SHIPS_PATH, REPO)),
      ),
    ).toBe(true);
  });

  it("compiles no cargo, rock, wreckage or missile role and ships no audio", () => {
    // D-12: `escape-capsule` left this set by recorded decision (ROADMAP
    // "Recorded decisions this milestone changes", Phase 27): plans 27-07 and
    // 27-08 compile the capsule as an NPC record, a ship of role
    // escape-capsule (D-08). The capsule record is the only one with the role.
    const forbidden = new Set([
      "1t-cargopod",
      "alloy",
      "asteroid",
      "boulder",
      "cargopod",
      "missile",
      "oolite-template-cargopod",
      "oolite-wreckage-chunk",
      "rockhermit",
      "rockhermit-chaotic",
      "rockhermit-pirate",
      "splinter",
      "tutorial-asteroid",
      "wreckage",
    ]);
    for (const record of records) {
      for (const role of record.roles) {
        expect(forbidden.has(role.split("(")[0] ?? "")).toBe(false);
      }
    }
    expect(
      records
        .filter((record) =>
          record.roles.some((role) => role.split("(")[0] === "escape-capsule"),
        )
        .map((record) => record.key),
    ).toEqual(["escape-capsule"]);

    const audio = /\.(ogg|wav|mp3|flac|oga|m4a)$/i;
    for (const root of ["public/", "third_party/oolite/"]) {
      const files = walk(new URL(root, REPO));
      expect(files.filter((name) => audio.test(name))).toEqual([]);
    }
  });

  it("fails naming the key when the catalogue has no viper entry", () => {
    const without: ShipCatalogue = {
      ...catalogue,
      entries: catalogue.entries.filter((entry) => entry.key !== "viper"),
    };
    const error = capture(() =>
      compileNpcShips(without, masses, radii, meshes),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.file).toBe(NPC_SHIPS_PATH);
    expect(error.construct).toBe("viper");
  });

  it("fails when a record's model is a GLB row owned by another key", () => {
    const swapped: ShipCatalogue = {
      ...catalogue,
      entries: catalogue.entries.map((entry) =>
        entry.key === "viper" ? { ...entry, model: "oolite_adder.dat" } : entry,
      ),
    };
    const error = capture(() =>
      compileNpcShips(swapped, masses, radii, meshes),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.construct).toBe("viper");
  });

  it("falls back to the Oolite defaults when ai_type and scan_class are absent", () => {
    const bare: ShipCatalogue = {
      ...catalogue,
      entries: catalogue.entries.map((entry) => {
        if (entry.key !== "viper") return entry;
        const { ai_type: _ai, scan_class: _scan, ...extras } = entry.extras;
        void _ai;
        void _scan;
        return { ...entry, extras };
      }),
    };
    const viper = compileNpcShips(bare, masses, radii, meshes).find(
      (item) => item.key === "viper",
    );
    expect(viper?.aiType).toBe(DEFAULT_AI_TYPE);
    expect(viper?.scanClass).toBe(DEFAULT_SCAN_CLASS);
  });

  it("fails when an entry has no roles", () => {
    const noRoles: ShipCatalogue = {
      ...catalogue,
      entries: catalogue.entries.map((entry) =>
        entry.key === "viper" ? { ...entry, roles: null } : entry,
      ),
    };
    expect(
      capture(() => compileNpcShips(noRoles, masses, radii, meshes)).construct,
    ).toBe("viper");
  });

  it("fails naming the mass when a record has none", () => {
    const error = capture(() =>
      compileNpcShips(catalogue, new Map(), radii, meshes),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.file).toBe(NPC_SHIPS_PATH);
    expect(error.construct).toBe("adder.mass");
  });

  it("fails naming the radius when a record has none", () => {
    const error = capture(() =>
      compileNpcShips(catalogue, masses, new Map(), meshes),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.file).toBe(NPC_SHIPS_PATH);
    expect(error.construct).toBe("adder.radius");
  });

  it("fails naming the radius when one is zero", () => {
    const error = capture(() =>
      compileNpcShips(catalogue, masses, new Map([["adder", 0]]), meshes),
    );
    expect(error.construct).toBe("adder.radius");
  });

  it("records the radius computeShipRadii computes for each key", () => {
    for (const record of records) {
      expect(record.radius).toBe(radii.get(record.key));
    }
  });

  it("records the mass shipMass computes for each key", () => {
    for (const record of records) {
      expect(record.mass).toBe(shipMass(record.key, catalogue, meshes));
    }
  });

  it("fails naming the field when a value breaks the schema", () => {
    const badScan: ShipCatalogue = {
      ...catalogue,
      entries: catalogue.entries.map((entry) =>
        entry.key === "viper"
          ? { ...entry, extras: { ...entry.extras, scan_class: "police" } }
          : entry,
      ),
    };
    expect(
      capture(() => compileNpcShips(badScan, masses, radii, meshes)).construct,
    ).toBe("viper.scanClass");
  });
});

/** The catalogue with `extras` of one key rewritten. */
function withExtras(
  key: string,
  edit: (extras: Record<string, unknown>) => Record<string, unknown>,
): ShipCatalogue {
  return {
    ...catalogue,
    entries: catalogue.entries.map((entry) =>
      entry.key === key
        ? { ...entry, extras: edit({ ...entry.extras }) }
        : entry,
    ),
  };
}

function compiled(source: ShipCatalogue, key: string): NpcShip {
  const match = compileNpcShips(source, masses, radii, meshes).find(
    (item) => item.key === key,
  );
  if (match === undefined) throw new Error(`NPC record "${key}" missing`);
  return match;
}

describe("NPC laser_color (quick 261119-i9g, ShipEntity.m:421-427, 6469-6474)", () => {
  it("compiles the three Viper variants to magenta and the other 26 to null", () => {
    expect(requireEntry("viper").extras["laser_color"]).toBe("magentaColor");
    for (const key of VIPER_VARIANTS) {
      expect(requireEntry(`oolite_template_${key}`).extras["laser_color"]).toBe(
        "magentaColor",
      );
      expect(requireRecord(key).laserColor).toEqual([1, 0, 1]);
    }
    for (const key of NPC_SHIP_KEYS) {
      if (VIPER_VARIANTS.includes(key)) continue;
      expect(requireEntry(`oolite_template_${key}`).extras).not.toHaveProperty(
        "laser_color",
      );
      expect(requireRecord(key).laserColor).toBeNull();
    }
  });

  it("maps an absent key to null and the named colours to their float32 RGB", () => {
    expect(laserColorExtra("k", {})).toBeNull();
    expect(laserColorExtra("k", { laser_color: "magentaColor" })).toEqual([
      1, 0, 1,
    ]);
    expect(laserColorExtra("k", { laser_color: "greenColor" })).toEqual([
      0, 1, 0,
    ]);
    // Brightness exactly 0.5 is kept (0.5f <= brightness, OOColor.m:202-209).
    expect(laserColorExtra("k", { laser_color: "grayColor" })).toEqual([
      0.5, 0.5, 0.5,
    ]);
    expect(laserColorExtra("k", { laser_color: "purpleColor" })).toEqual([
      0.5, 0, 0.5,
    ]);
    expect(laserColorExtra("k", { laser_color: "brownColor" })).toEqual([
      Math.fround(0.6),
      Math.fround(0.4),
      Math.fround(0.2),
    ]);
    expect(Object.keys(OOCOLOR_NAMED_RGB)).toHaveLength(15);
  });

  it("refuses a colour below brightness 0.5, naming laser_color", () => {
    for (const name of ["blackColor", "darkGrayColor", "clearColor"]) {
      const error = capture(() => laserColorExtra("k", { laser_color: name }));
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("k");
      expect(error.excerpt).toContain("laser_color");
      expect(error.excerpt).toContain("not port");
    }
  });

  it("refuses every other form, naming laser_color", () => {
    const forms: unknown[] = [
      "fooColor",
      "1 0 1",
      "255 0 255",
      "",
      1,
      [1, 0, 1],
      { red: 1, green: 0, blue: 1 },
      "toString",
    ];
    for (const value of forms) {
      const error = capture(() => laserColorExtra("k", { laser_color: value }));
      expect(error.code).toBe("SCHEMA");
      expect(error.file).toBe(NPC_SHIPS_PATH);
      expect(error.construct).toBe("k");
      expect(error.excerpt).toContain("laser_color");
    }
  });

  it("compiles an authored name through the catalogue and refuses a numeric string", () => {
    const authored = withExtras("adder", (extras) => ({
      ...extras,
      laser_color: "magentaColor",
    }));
    expect(compiled(authored, "adder").laserColor).toEqual([1, 0, 1]);
    const numeric = withExtras("adder", (extras) => ({
      ...extras,
      laser_color: "1 0 1",
    }));
    const error = capture(() =>
      compileNpcShips(numeric, masses, radii, meshes),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.construct).toBe("adder");
    expect(error.excerpt).toContain("laser_color");
  });
});

describe("NPC combat fields (CBT-07, minimum of DATA-15)", () => {
  const EXPECTED: Record<string, readonly [string, number, number, string]> = {
    adder: ["Adder", 85, 2, "EQ_WEAPON_PULSE_LASER"],
    anaconda: ["Anaconda", 500, 3, "EQ_WEAPON_PULSE_LASER"],
    "anaconda-pirate": ["Anaconda", 500, 3, "EQ_WEAPON_BEAM_LASER"],
    asp: ["Asp Mark II", 350, 4, "EQ_WEAPON_BEAM_LASER"],
    boa: ["Boa", 450, 3, "EQ_WEAPON_PULSE_LASER"],
    "boa-mk2": ["Boa Class Cruiser", 525, 3.2, "EQ_WEAPON_BEAM_LASER"],
    "boa-mk2-pirate": ["Boa Class Cruiser", 525, 3.2, "EQ_WEAPON_BEAM_LASER"],
    "boa-pirate": ["Boa", 450, 3, "EQ_WEAPON_BEAM_LASER"],
    "cobra3-alternate": ["Cobra Mark III", 256, 4, "EQ_WEAPON_BEAM_LASER"],
    "cobra3-pirate": ["Cobra Mark III", 256, 4, "EQ_WEAPON_PULSE_LASER"],
    "cobra3-player": ["Cobra Mark III", 256, 4, "EQ_WEAPON_PULSE_LASER"],
    "cobra3-trader": ["Cobra Mark III", 256, 4, "EQ_WEAPON_BEAM_LASER"],
    cobramk1: ["Cobra Mark I", 150, 2.5, "EQ_WEAPON_PULSE_LASER"],
    "cobramk1-alt": ["Cobra Mark I", 200, 3.75, "EQ_WEAPON_BEAM_LASER"],
    "escape-capsule": ["Escape capsule", 25, 2, "EQ_WEAPON_NONE"],
    ferdelance: ["Fer-de-Lance", 150, 4.5, "EQ_WEAPON_BEAM_LASER"],
    gecko: ["Gecko", 250, 4, "EQ_WEAPON_BEAM_LASER"],
    krait: ["Krait", 250, 2.5, "EQ_WEAPON_BEAM_LASER"],
    mamba: ["Mamba", 240, 3, "EQ_WEAPON_PULSE_LASER"],
    "mamba-escort": ["Mamba Escort", 240, 3, "EQ_WEAPON_BEAM_LASER"],
    moray: ["Moray Star Boat", 240, 3, "EQ_WEAPON_PULSE_LASER"],
    morayMED: ["Moray Medical Boat", 240, 3, "EQ_WEAPON_PULSE_LASER"],
    python: ["Python", 450, 2.5, "EQ_WEAPON_BEAM_LASER"],
    "python-blackdog": ["Python", 450, 3.5, "EQ_WEAPON_BEAM_LASER"],
    "python-trader": ["Python", 450, 2.5, "EQ_WEAPON_BEAM_LASER"],
    shuttle: ["Orbital Shuttle", 120, 1, "EQ_WEAPON_NONE"],
    sidewinder: ["Sidewinder Scout Ship", 240, 2, "EQ_WEAPON_PULSE_LASER"],
    "sidewinder-escort": [
      "Sidewinder Scout Ship",
      240,
      2.5,
      "EQ_WEAPON_BEAM_LASER",
    ],
    viper: ["GalCop Viper", 180, 4, "EQ_WEAPON_BEAM_LASER"],
    "viper-interceptor": [
      "GalCop Viper Interceptor",
      280,
      6,
      "EQ_WEAPON_MILITARY_LASER",
    ],
    "viper-pursuit": ["GalCop Viper", 180, 4, "EQ_WEAPON_BEAM_LASER"],
  };

  it("pins the name, energy and forward weapon of all nine records", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...NPC_SHIP_KEYS]);
    for (const [key, [name, maxEnergy, recharge, weapon]] of Object.entries(
      EXPECTED,
    )) {
      const record = requireRecord(key);
      expect(record.name).toBe(name);
      expect(record.maxEnergy).toBe(Math.fround(maxEnergy));
      expect(record.energyRechargeRate).toBe(Math.fround(recharge));
      expect(record.forwardWeapon).toBe(weapon);
    }
  });

  it("takes the authored name when no display_name is authored", () => {
    for (const key of NPC_SHIP_KEYS) {
      expect(requireEntry(key).extras).not.toHaveProperty("display_name");
      expect(requireRecord(key).name).toBe(requireEntry(key).extras["name"]);
    }
  });

  it("takes display_name over name when it is authored", () => {
    const named = withExtras("viper", (extras) => ({
      ...extras,
      display_name: "Patrol Viper",
    }));
    expect(compiled(named, "viper").name).toBe("Patrol Viper");
  });

  it("records weapon_position_forward as three float32 numbers", () => {
    for (const key of NPC_SHIP_KEYS) {
      const authored = String(
        requireEntry(key).extras["weapon_position_forward"],
      )
        .split(/\s+/)
        .map((part) => Math.fround(Number(part)));
      const position = requireRecord(key).forwardWeaponPosition;
      expect(position).toHaveLength(3);
      expect([...position]).toEqual(authored.map((n) => (n === 0 ? 0 : n)));
      for (const component of position) {
        expect(Math.fround(component)).toBe(component);
        expect(Object.is(component, -0)).toBe(false);
      }
    }
    expect(requireRecord("viper").forwardWeaponPosition).toEqual([
      0,
      Math.fround(-0.15),
      Math.fround(35.0344),
    ]);
  });

  it("takes Oolite's defaults when the keys are absent", () => {
    const bare = withExtras("viper", (extras) => {
      delete extras["max_energy"];
      delete extras["energy_recharge_rate"];
      delete extras["forward_weapon_type"];
      delete extras["weapon_position_forward"];
      return extras;
    });
    const viper = compiled(bare, "viper");
    expect(viper.maxEnergy).toBe(200);
    expect(viper.energyRechargeRate).toBe(1);
    expect(viper.forwardWeapon).toBe("EQ_WEAPON_NONE");
    expect(viper.forwardWeaponPosition).toEqual([0, 0, 0]);
  });

  it("maps the four laser types and WEAPON_NONE to the equipment keys", () => {
    expect(FORWARD_WEAPON_KEYS).toEqual({
      WEAPON_NONE: "EQ_WEAPON_NONE",
      WEAPON_PULSE_LASER: "EQ_WEAPON_PULSE_LASER",
      WEAPON_BEAM_LASER: "EQ_WEAPON_BEAM_LASER",
      WEAPON_MINING_LASER: "EQ_WEAPON_MINING_LASER",
      WEAPON_MILITARY_LASER: "EQ_WEAPON_MILITARY_LASER",
    });
    for (const [type, key] of Object.entries(FORWARD_WEAPON_KEYS)) {
      const swapped = withExtras("viper", (extras) => ({
        ...extras,
        forward_weapon_type: type,
      }));
      expect(compiled(swapped, "viper").forwardWeapon).toBe(key);
    }
  });

  it("fails the build with SCHEMA on an unknown forward_weapon_type", () => {
    for (const type of [
      "WEAPON_THARGOID",
      "EQ_WEAPON_PULSE_LASER",
      "toString",
      7,
    ]) {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        forward_weapon_type: type,
      }));
      const error = capture(() => compileNpcShips(bad, masses, radii, meshes));
      expect(error.code).toBe("SCHEMA");
      expect(error.file).toBe(NPC_SHIPS_PATH);
      expect(error.construct).toBe("viper");
    }
  });

  it("fails the build on a malformed position or a non-numeric energy", () => {
    for (const position of ["1 2", "1 2 3 4", "a b c", 5]) {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        weapon_position_forward: position,
      }));
      expect(
        capture(() => compileNpcShips(bad, masses, radii, meshes)).code,
      ).toBe("SCHEMA");
    }
    for (const field of ["max_energy", "energy_recharge_rate"]) {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        [field]: "lots",
      }));
      expect(
        capture(() => compileNpcShips(bad, masses, radii, meshes)).code,
      ).toBe("SCHEMA");
    }
  });

  it("fails naming the field when an energy value breaks the schema", () => {
    const negative = withExtras("viper", (extras) => ({
      ...extras,
      max_energy: -1,
    }));
    expect(
      capture(() => compileNpcShips(negative, masses, radii, meshes)).construct,
    ).toBe("viper.maxEnergy");
  });
});

describe("NPC flight fields (AI-01, minimum of DATA-15)", () => {
  // The authored plist values (shipdata.plist, the nine templates), as plain
  // numbers; the record holds their float32.
  const EXPECTED: Record<string, readonly [number, number, number, number]> = {
    adder: [240, 2.8, 2, 30],
    anaconda: [140, 0.75, 0.4, 14],
    "anaconda-pirate": [140, 0.75, 0.4, 14],
    asp: [400, 2, 1, 50],
    boa: [240, 2.8, 1, 36],
    "boa-mk2": [312, 2.5, 1, 40],
    "boa-mk2-pirate": [312, 2.5, 1, 40],
    "boa-pirate": [240, 2.8, 1, 36],
    "cobra3-alternate": [300, 2, 1, 32],
    "cobra3-pirate": [300, 2, 1, 32],
    "cobra3-player": [350, 2, 1, 32],
    "cobra3-trader": [300, 2, 1, 30],
    cobramk1: [260, 2, 1.2, 25],
    "cobramk1-alt": [260, 2, 1.2, 30],
    "escape-capsule": [50, 0.5, 0.5, 5],
    ferdelance: [300, 3.6, 1, 36],
    gecko: [300, 3, 1.5, 45],
    krait: [300, 2.75, 1.5, 35],
    mamba: [320, 2.1, 1.4, 32],
    "mamba-escort": [320, 2.1, 1.4, 32],
    moray: [300, 2.5, 1.5, 32],
    morayMED: [300, 2.5, 1.5, 32],
    python: [200, 2, 0.8, 20],
    "python-blackdog": [200, 2, 0.8, 20],
    "python-trader": [200, 2, 0.8, 20],
    shuttle: [80, 2, 0.9, 16],
    sidewinder: [370, 2.8, 1.6, 37],
    "sidewinder-escort": [370, 2.8, 1.8, 37],
    viper: [320, 2.8, 1.8, 32],
    "viper-interceptor": [520, 4.2, 2, 50],
    "viper-pursuit": [360, 2.8, 1.8, 36],
  };

  it("pins the speed, roll, pitch and thrust of all nine records as float32", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...NPC_SHIP_KEYS]);
    for (const [key, [speed, roll, pitch, thrust]] of Object.entries(
      EXPECTED,
    )) {
      const record = requireRecord(key);
      expect(record.maxFlightSpeed).toBe(Math.fround(speed));
      expect(record.maxFlightRoll).toBe(Math.fround(roll));
      expect(record.maxFlightPitch).toBe(Math.fround(pitch));
      expect(record.thrust).toBe(Math.fround(thrust));
    }
  });

  it("reads each value from the resolved plist entry, not from the table above", () => {
    for (const key of NPC_SHIP_KEYS) {
      const extras = requireEntry(key).extras;
      const record = requireRecord(key);
      expect(record.maxFlightSpeed).toBe(
        Math.fround(Number(extras["max_flight_speed"])),
      );
      expect(record.maxFlightRoll).toBe(
        Math.fround(Number(extras["max_flight_roll"])),
      );
      expect(record.maxFlightPitch).toBe(
        Math.fround(Number(extras["max_flight_pitch"])),
      );
      expect(record.thrust).toBe(Math.fround(Number(extras["thrust"])));
    }
  });

  it("takes Oolite's defaults 160, 2.0, 1.0 and 15.0 when the keys are absent", () => {
    const bare = withExtras("viper", (extras) => {
      delete extras["max_flight_speed"];
      delete extras["max_flight_roll"];
      delete extras["max_flight_pitch"];
      delete extras["thrust"];
      return extras;
    });
    const viper = compiled(bare, "viper");
    expect(viper.maxFlightSpeed).toBe(160);
    expect(viper.maxFlightRoll).toBe(2);
    expect(viper.maxFlightPitch).toBe(1);
    expect(viper.thrust).toBe(15);
  });

  it("fails the build with SCHEMA on a non-finite or non-numeric flight field", () => {
    for (const field of [
      "max_flight_speed",
      "max_flight_roll",
      "max_flight_pitch",
      "thrust",
    ]) {
      for (const value of ["fast", Number.NaN, Number.POSITIVE_INFINITY]) {
        const bad = withExtras("viper", (extras) => ({
          ...extras,
          [field]: value,
        }));
        const error = capture(() =>
          compileNpcShips(bad, masses, radii, meshes),
        );
        expect(error.code).toBe("SCHEMA");
        expect(error.file).toBe(NPC_SHIPS_PATH);
        expect(error.construct).toBe("viper");
      }
    }
  });

  it("fails naming the field when a flight value is negative", () => {
    const negative = withExtras("viper", (extras) => ({
      ...extras,
      max_flight_speed: -1,
    }));
    expect(
      capture(() => compileNpcShips(negative, masses, radii, meshes)).construct,
    ).toBe("viper.maxFlightSpeed");
  });
});

describe("NPC cargo fields (DATA-14, D-06)", () => {
  // The authored plist values (shipdata.plist, the nine templates); an absent
  // key is Oolite's default 0 (oo_unsignedIntForKey, ShipEntity.m:566, :378).
  const EXPECTED: Record<string, readonly [number, number]> = {
    adder: [2, 5],
    anaconda: [125, 250],
    "anaconda-pirate": [125, 250],
    asp: [0, 0],
    boa: [100, 125],
    "boa-mk2": [125, 175],
    "boa-mk2-pirate": [125, 175],
    "boa-pirate": [100, 125],
    "cobra3-alternate": [15, 35],
    "cobra3-pirate": [15, 20],
    "cobra3-player": [15, 20],
    "cobra3-trader": [15, 20],
    cobramk1: [10, 10],
    "cobramk1-alt": [10, 10],
    "escape-capsule": [0, 0],
    ferdelance: [8, 12],
    gecko: [3, 3],
    krait: [2, 2],
    mamba: [3, 4],
    "mamba-escort": [3, 4],
    moray: [5, 7],
    morayMED: [15, 22],
    python: [75, 100],
    "python-blackdog": [75, 100],
    "python-trader": [75, 100],
    shuttle: [0, 30],
    sidewinder: [0, 0],
    "sidewinder-escort": [0, 0],
    viper: [0, 0],
    "viper-interceptor": [0, 0],
    "viper-pursuit": [0, 0],
  };

  it("pins likelyCargo and maxCargo of all nine records", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...NPC_SHIP_KEYS]);
    for (const [key, [likely, max]] of Object.entries(EXPECTED)) {
      const record = requireRecord(key);
      expect(record.likelyCargo).toBe(likely);
      expect(record.maxCargo).toBe(max);
    }
  });

  it("reads each value from the resolved plist entry, not from the table above", () => {
    for (const key of NPC_SHIP_KEYS) {
      const extras = requireEntry(key).extras;
      const record = requireRecord(key);
      expect(record.likelyCargo).toBe(Number(extras["likely_cargo"] ?? 0));
      expect(record.maxCargo).toBe(Number(extras["max_cargo"] ?? 0));
    }
  });

  it("takes the default 0 when the keys are absent", () => {
    const bare = withExtras("adder", (extras) => {
      delete extras["likely_cargo"];
      delete extras["max_cargo"];
      return extras;
    });
    const adder = compiled(bare, "adder");
    expect(adder.likelyCargo).toBe(0);
    expect(adder.maxCargo).toBe(0);
  });

  it("fails the build naming the key and field on a malformed authored value", () => {
    for (const field of ["likely_cargo", "max_cargo"]) {
      for (const value of [-1, 1.5, "3", Number.NaN, 2 ** 53]) {
        const bad = withExtras("adder", (extras) => ({
          ...extras,
          [field]: value,
        }));
        const error = capture(() =>
          compileNpcShips(bad, masses, radii, meshes),
        );
        expect(error.code).toBe("SCHEMA");
        expect(error.file).toBe(NPC_SHIPS_PATH);
        expect(error.construct).toBe("adder");
        expect(error.excerpt).toContain(field);
      }
    }
  });
});

describe("NPC weapon facings, fragment chance and explosion type (DATA-14)", () => {
  // [weapon_facings authored (undefined = absent), aft, port, starboard]
  // positions as authored in shipdata.plist; the record holds their float32.
  const POSITIONS: Record<string, readonly [string, string, string]> = {
    adder: ["0.0 0.0 -22.5", "-15.0 0.0 -14.5", "15.0 0.0 -14.5"],
    anaconda: [
      "0.0 12.111841 -78.506901",
      "-26.255348 9.75 -31.565586",
      "26.255348 9.75 -31.565586",
    ],
    "anaconda-pirate": [
      "0.0 12.111841 -78.506901",
      "-26.255348 9.75 -31.565586",
      "26.255348 9.75 -31.565586",
    ],
    asp: [
      "0.0 1.5 -39.5811",
      "-27.73195 7.75933 2.57624",
      "-27.73195 7.75933 2.57624",
    ],
    boa: [
      "0.0 -0.894413 -51.6227",
      "-16.75005 4.88388 15.119505",
      "16.75005 4.88388 15.119505",
    ],
    "boa-mk2": [
      "0.0 5.343195 -55.8465",
      "-21.7753 2.22895 -5.45145",
      "21.7753 2.22895 -5.45145",
    ],
    "boa-mk2-pirate": [
      "0.0 5.343195 -55.8465",
      "-21.7753 2.22895 -5.45145",
      "21.7753 2.22895 -5.45145",
    ],
    "boa-pirate": [
      "0.0 -0.894413 -51.6227",
      "-16.75005 4.88388 15.119505",
      "16.75005 4.88388 15.119505",
    ],
    "cobra3-alternate": ["0.0 0.0 -33.5", "-47.4 -2.3 0.0", "47.4 -2.3 0.0"],
    "cobra3-pirate": ["0.0 0.0 -33.5", "-47.4 -2.3 0.0", "47.4 -2.3 0.0"],
    "cobra3-player": ["0.0 0.0 -33.5", "-47.4 -2.3 0.0", "47.4 -2.3 0.0"],
    "cobra3-trader": ["0.0 0.0 -33.5", "-47.4 -2.3 0.0", "47.4 -2.3 0.0"],
    cobramk1: ["0.0 0.0 -27.5", "-35.0 -1.0 0.5", "35.0 -1.0 0.5"],
    "cobramk1-alt": ["0.0 0.0 -27.5", "-35.0 -1.0 0.5", "35.0 -1.0 0.5"],
    "escape-capsule": ["0.0 0.0 -1.67", "-1.31 0.76 0.34", "1.31 0.76 0.34"],
    ferdelance: ["0.0 0.0 -42.5", "-16.875 -4.0 3.5", "16.875 -4.0 3.5"],
    gecko: [
      "0.0 5.54957 -12.1558",
      "-13.75 -2.0625 -1.875",
      "13.75 -2.0625 -1.875",
    ],
    krait: ["0.0 0.0 -34.6", "-45.0 0.0 -13.5", "45.0 0.0 -13.5"],
    mamba: ["0.0 1.5184 -30.3193", "-16.5 -3.0 0.0", "16.5 -3.0 0.0"],
    "mamba-escort": ["0.0 1.5184 -30.3193", "-16.5 -3.0 0.0", "16.5 -3.0 0.0"],
    moray: ["0.0 -2.554795 -27.78225", "-30.0 -2.0 6.25", "30.0 -2.0 6.25"],
    morayMED: ["0.0 -2.554795 -27.78225", "-30.0 -2.0 6.25", "30.0 -2.0 6.25"],
    python: ["0.0 0.0 -70.0", "-26.67 0.0 4.33", "26.67 0.0 4.33"],
    "python-blackdog": ["0.0 0.0 -70.0", "-26.67 0.0 4.33", "26.67 0.0 4.33"],
    "python-trader": ["0.0 0.0 -70.0", "-26.67 0.0 4.33", "26.67 0.0 4.33"],
    shuttle: ["0.0 0.0 -17.5", "-9.0 0.0 11.5", "9.0 0.0 11.5"],
    sidewinder: ["0.0 -6.5 -17.5", "-24.25 0.0 0.0", "24.25 0.0 0.0"],
    "sidewinder-escort": ["0.0 -6.5 -17.5", "-24.25 0.0 0.0", "24.25 0.0 0.0"],
    viper: ["0.0 0.0 -27.5", "-12.5 0.0 0.0", "12.5 0.0 0.0"],
    "viper-interceptor": [
      "0.0 -8.0 -32.0",
      "-23.75 0.0 -1.75",
      "23.75 0.0 -1.75",
    ],
    "viper-pursuit": ["0.0 0.0 -27.5", "-12.5 0.0 0.0", "12.5 0.0 0.0"],
  };
  const MASKS: Record<string, number> = {
    adder: 1,
    anaconda: 15,
    "anaconda-pirate": 15,
    asp: 3,
    boa: 15,
    "boa-mk2": 15,
    "boa-mk2-pirate": 15,
    "boa-pirate": 15,
    "cobra3-alternate": 15,
    "cobra3-pirate": 15,
    "cobra3-player": 15,
    "cobra3-trader": 15,
    cobramk1: 3,
    "cobramk1-alt": 3,
    // The capsule authors no weapon_facings: Oolite's default,
    // VALID_WEAPON_FACINGS (15), applies.
    "escape-capsule": DEFAULT_WEAPON_FACINGS,
    ferdelance: 15,
    gecko: 1,
    krait: 1,
    mamba: 1,
    "mamba-escort": 1,
    moray: 15,
    morayMED: 1,
    python: 15,
    "python-blackdog": 15,
    "python-trader": 15,
    shuttle: 0,
    sidewinder: 1,
    "sidewinder-escort": 1,
    viper: 1,
    "viper-interceptor": 1,
    "viper-pursuit": 1,
  };
  /** The records whose entry authors no weapon_facings (MASKS holds the default). */
  const MASK_ABSENT: readonly string[] = ["escape-capsule"];
  const float32 = (text: string): number[] =>
    text.split(/\s+/).map((part) => {
      const single = Math.fround(Number(part));
      return single === 0 ? 0 : single;
    });

  it("pins the three new positions of all nine records as float32", () => {
    expect(Object.keys(POSITIONS).sort()).toEqual([...NPC_SHIP_KEYS]);
    for (const [key, [aft, port, starboard]] of Object.entries(POSITIONS)) {
      const record = requireRecord(key);
      expect([...record.aftWeaponPosition]).toEqual(float32(aft));
      expect([...record.portWeaponPosition]).toEqual(float32(port));
      expect([...record.starboardWeaponPosition]).toEqual(float32(starboard));
      for (const component of [
        ...record.aftWeaponPosition,
        ...record.portWeaponPosition,
        ...record.starboardWeaponPosition,
      ]) {
        expect(Math.fround(component)).toBe(component);
        expect(Object.is(component, -0)).toBe(false);
      }
    }
  });

  it("reads each position and mask from the resolved plist entry", () => {
    for (const key of NPC_SHIP_KEYS) {
      const extras = requireEntry(key).extras;
      expect(extras["weapon_facings"]).toBe(
        MASK_ABSENT.includes(key) ? undefined : MASKS[key],
      );
      for (const [field, text] of [
        ["weapon_position_aft", POSITIONS[key]?.[0]],
        ["weapon_position_port", POSITIONS[key]?.[1]],
        ["weapon_position_starboard", POSITIONS[key]?.[2]],
      ] as const) {
        expect(extras[field]).toBe(text);
      }
    }
  });

  it("compiles the port and starboard facing of every record to the facing default, and the aft facing of all but the six aft-armed hulls", () => {
    for (const record of records) {
      if (!Object.hasOwn(AFT_ARMED, record.key)) {
        expect(record.aftWeapon, record.key).toBe("EQ_WEAPON_NONE");
      }
      expect(record.portWeapon).toBe("EQ_WEAPON_NONE");
      expect(record.starboardWeapon).toBe("EQ_WEAPON_NONE");
    }
  });

  it("keeps the nine forward weapons unchanged by the facing mask", () => {
    const FORWARD: Record<string, string> = {
      adder: "EQ_WEAPON_PULSE_LASER",
      anaconda: "EQ_WEAPON_PULSE_LASER",
      "anaconda-pirate": "EQ_WEAPON_BEAM_LASER",
      asp: "EQ_WEAPON_BEAM_LASER",
      boa: "EQ_WEAPON_PULSE_LASER",
      "boa-mk2": "EQ_WEAPON_BEAM_LASER",
      "boa-mk2-pirate": "EQ_WEAPON_BEAM_LASER",
      "boa-pirate": "EQ_WEAPON_BEAM_LASER",
      "cobra3-alternate": "EQ_WEAPON_BEAM_LASER",
      "cobra3-pirate": "EQ_WEAPON_PULSE_LASER",
      "cobra3-player": "EQ_WEAPON_PULSE_LASER",
      "cobra3-trader": "EQ_WEAPON_BEAM_LASER",
      cobramk1: "EQ_WEAPON_PULSE_LASER",
      "cobramk1-alt": "EQ_WEAPON_BEAM_LASER",
      "escape-capsule": "EQ_WEAPON_NONE",
      ferdelance: "EQ_WEAPON_BEAM_LASER",
      gecko: "EQ_WEAPON_BEAM_LASER",
      krait: "EQ_WEAPON_BEAM_LASER",
      mamba: "EQ_WEAPON_PULSE_LASER",
      "mamba-escort": "EQ_WEAPON_BEAM_LASER",
      moray: "EQ_WEAPON_PULSE_LASER",
      morayMED: "EQ_WEAPON_PULSE_LASER",
      python: "EQ_WEAPON_BEAM_LASER",
      "python-blackdog": "EQ_WEAPON_BEAM_LASER",
      "python-trader": "EQ_WEAPON_BEAM_LASER",
      shuttle: "EQ_WEAPON_NONE",
      sidewinder: "EQ_WEAPON_PULSE_LASER",
      "sidewinder-escort": "EQ_WEAPON_BEAM_LASER",
      viper: "EQ_WEAPON_BEAM_LASER",
      "viper-interceptor": "EQ_WEAPON_MILITARY_LASER",
      "viper-pursuit": "EQ_WEAPON_BEAM_LASER",
    };
    for (const [key, weapon] of Object.entries(FORWARD)) {
      expect(requireRecord(key).forwardWeapon).toBe(weapon);
    }
  });

  it("gives the shuttle (mask 0, the one template without bit 1) four EQ_WEAPON_NONE facings", () => {
    expect(requireEntry("shuttle").extras["weapon_facings"]).toBe(0);
    const shuttle = requireRecord("shuttle");
    expect(shuttle.forwardWeapon).toBe("EQ_WEAPON_NONE");
    expect(shuttle.aftWeapon).toBe("EQ_WEAPON_NONE");
    expect(shuttle.portWeapon).toBe("EQ_WEAPON_NONE");
    expect(shuttle.starboardWeapon).toBe("EQ_WEAPON_NONE");
    for (const key of NPC_SHIP_KEYS) {
      if (key === "shuttle") continue;
      // An absent mask (the capsule) is the default 15, which has bit 1.
      const mask =
        requireEntry(key).extras["weapon_facings"] ?? DEFAULT_WEAPON_FACINGS;
      expect(Number(mask) & 1).toBe(1);
    }
  });

  it("gates the forward weapon by the weapon_facings mask", () => {
    for (const mask of [0, 14]) {
      const gated = withExtras("viper", (extras) => ({
        ...extras,
        weapon_facings: mask,
        forward_weapon_type: "WEAPON_BEAM_LASER",
      }));
      expect(compiled(gated, "viper").forwardWeapon).toBe("EQ_WEAPON_NONE");
    }
    const open = withExtras("viper", (extras) => {
      delete extras["weapon_facings"];
      return { ...extras, forward_weapon_type: "WEAPON_BEAM_LASER" };
    });
    expect(compiled(open, "viper").forwardWeapon).toBe("EQ_WEAPON_BEAM_LASER");
    const masked = withExtras("viper", (extras) => ({
      ...extras,
      weapon_facings: 17,
      forward_weapon_type: "WEAPON_BEAM_LASER",
    }));
    expect(compiled(masked, "viper").forwardWeapon).toBe(
      "EQ_WEAPON_BEAM_LASER",
    );
  });

  it("compiles weaponFacings, Oolite's masked weapon_facings, and hands it to the AI's kind facts (plan 23-37)", () => {
    for (const record of records) {
      expect(record.weaponFacings, record.key).toBe(MASKS[record.key]);
    }
    // ShipEntity.m:298 masks with VALID_WEAPON_FACINGS: 17 keeps the forward bit.
    const masked = compiled(
      withExtras("viper", (extras) => ({ ...extras, weapon_facings: 17 })),
      "viper",
    );
    expect(masked.weaponFacings).toBe(1);
    expect(aiShipKindsFrom([masked])[0]?.weaponFacings).toBe(1);
    // An absent key is Oolite's default, VALID_WEAPON_FACINGS (15).
    const open = compiled(
      withExtras("viper", (extras) => {
        delete extras["weapon_facings"];
        return extras;
      }),
      "viper",
    );
    expect(open.weaponFacings).toBe(15);
    expect(aiShipKindsFrom([open])[0]?.weaponFacings).toBe(15);
  });

  it("fails the build naming the key and field on a negative or malformed weapon_facings (the documented narrowing of Oolite's signed read)", () => {
    for (const value of [-1, 1.5, "15"]) {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        weapon_facings: value,
      }));
      const error = capture(() => compileNpcShips(bad, masses, radii, meshes));
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("weapon_facings");
    }
  });

  it("maps the aft, port and starboard types through facingWeapon", () => {
    const extras = {
      aft_weapon_type: "WEAPON_BEAM_LASER",
      port_weapon_type: "WEAPON_PULSE_LASER",
      starboard_weapon_type: "WEAPON_MILITARY_LASER",
    };
    expect(facingWeapon("k", extras, 15, 2, "aft_weapon_type")).toBe(
      "EQ_WEAPON_BEAM_LASER",
    );
    expect(facingWeapon("k", extras, 15, 4, "port_weapon_type")).toBe(
      "EQ_WEAPON_PULSE_LASER",
    );
    expect(facingWeapon("k", extras, 15, 8, "starboard_weapon_type")).toBe(
      "EQ_WEAPON_MILITARY_LASER",
    );
    // With only the forward bit set, each of the three reads the default.
    expect(facingWeapon("k", extras, 1, 2, "aft_weapon_type")).toBe(
      "EQ_WEAPON_NONE",
    );
    expect(facingWeapon("k", extras, 1, 4, "port_weapon_type")).toBe(
      "EQ_WEAPON_NONE",
    );
    expect(facingWeapon("k", extras, 1, 8, "starboard_weapon_type")).toBe(
      "EQ_WEAPON_NONE",
    );
    // An absent key with the bit set is the default too.
    expect(facingWeapon("k", {}, 15, 2, "aft_weapon_type")).toBe(
      "EQ_WEAPON_NONE",
    );
    const error = capture(() =>
      facingWeapon(
        "k",
        { aft_weapon_type: "WEAPON_THARGOID_LASER" },
        15,
        2,
        "aft_weapon_type",
      ),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.construct).toBe("k");
    expect(error.excerpt).toContain("aft_weapon_type");
  });

  it("takes fragment_chance as float32, 0.9 by default, and refuses a bad value", () => {
    for (const record of records) {
      expect(record.fragmentChance).toBe(Math.fround(0.9));
      expect(requireEntry(record.key).extras).not.toHaveProperty(
        "fragment_chance",
      );
    }
    const half = withExtras("viper", (extras) => ({
      ...extras,
      fragment_chance: 0.5,
    }));
    expect(compiled(half, "viper").fragmentChance).toBe(0.5);
    const tenth = withExtras("viper", (extras) => ({
      ...extras,
      fragment_chance: 0.1,
    }));
    expect(compiled(tenth, "viper").fragmentChance).toBe(Math.fround(0.1));

    const high = withExtras("viper", (extras) => ({
      ...extras,
      fragment_chance: 2,
    }));
    expect(
      capture(() => compileNpcShips(high, masses, radii, meshes)).construct,
    ).toBe("viper.fragmentChance");
    for (const value of [true, "0.5"]) {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        fragment_chance: value,
      }));
      const error = capture(() => compileNpcShips(bad, masses, radii, meshes));
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("fragment_chance");
    }
  });

  it("takes explosion_type as null when absent, the array when authored, and refuses anything else", () => {
    // The capsule is the one record that authors explosion_type
    // (shipdata.plist:2096); nothing draws it yet (todo
    // 2026-12-13-capsule-explosion-type, Phase 32).
    const CAPSULE_EXPLOSION = [
      "oolite-builtin-slowcloud",
      "oolite-builtin-fastspark",
      "oolite-builtin-flash",
    ];
    expect(requireRecord("escape-capsule").explosionType).toEqual(
      CAPSULE_EXPLOSION,
    );
    expect(requireEntry("escape-capsule").extras["explosion_type"]).toEqual(
      CAPSULE_EXPLOSION,
    );
    for (const record of records) {
      if (record.key === "escape-capsule") continue;
      expect(record.explosionType, record.key).toBeNull();
      expect(requireEntry(record.key).extras).not.toHaveProperty(
        "explosion_type",
      );
    }
    const authored = withExtras("viper", (extras) => ({
      ...extras,
      explosion_type: ["oolite-builtin-slowcloud", "oolite-builtin-flash"],
    }));
    expect(compiled(authored, "viper").explosionType).toEqual([
      "oolite-builtin-slowcloud",
      "oolite-builtin-flash",
    ]);
    // An authored empty array stays an empty array: Oolite treats it as
    // distinct from the nil an absent key gives (ShipEntity.m:491).
    const empty = withExtras("viper", (extras) => ({
      ...extras,
      explosion_type: [],
    }));
    expect(compiled(empty, "viper").explosionType).toEqual([]);
    for (const value of [
      "oolite-builtin-slowcloud",
      [1],
      { a: 1 },
      ["ok", ""],
    ]) {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        explosion_type: value,
      }));
      const error = capture(() => compileNpcShips(bad, masses, radii, meshes));
      expect(error.code).toBe("SCHEMA");
      expect(error.file).toBe(NPC_SHIPS_PATH);
      expect(error.construct.startsWith("viper")).toBe(true);
    }
  });

  it("reads a malformed aft, port or starboard position as a build failure naming the key", () => {
    for (const field of [
      "weapon_position_aft",
      "weapon_position_port",
      "weapon_position_starboard",
    ]) {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        [field]: "1 2",
      }));
      const error = capture(() => compileNpcShips(bad, masses, radii, meshes));
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain(field);
    }
  });
});

describe("NPC steering assumptions (AI-01, T-14-06)", () => {
  // The Phase 14 steering port relies on Oolite's defaults for these keys
  // (14-RESEARCH, reachability analysis and Assumptions A1 and A2): a pin that
  // authors one for a compiled ship must fail the build, not change silently
  // which attack branches are reachable.
  const REFUSED: readonly (readonly [string, unknown])[] = [
    ["accuracy", 7],
    ["reaction_time", 0.5],
    ["scanner_range", 50000],
    ["port_weapon_type", "WEAPON_PULSE_LASER"],
    ["starboard_weapon_type", "WEAPON_PULSE_LASER"],
  ];

  it("pins the five refused keys; plan 21-05 lifted the aft weapon type (DATA-17)", () => {
    expect(REFUSED.map(([key]) => key)).toEqual([
      "accuracy",
      "reaction_time",
      "scanner_range",
      "port_weapon_type",
      "starboard_weapon_type",
    ]);
    expect([...STEERING_ASSUMED_ABSENT_KEYS]).toEqual(
      REFUSED.map(([key]) => key),
    );
  });

  it("compiles an authored aft_weapon_type with its position (DATA-17, plan 21-05)", () => {
    const aft = withExtras("viper", (extras) => ({
      ...extras,
      aft_weapon_type: "WEAPON_PULSE_LASER",
      weapon_position_aft: "0.0 1.5 -20.5",
      weapon_facings: 3,
    }));
    const record = compileNpcShips(aft, masses, radii, meshes).find(
      (item) => item.key === "viper",
    );
    expect(record?.aftWeapon).toBe("EQ_WEAPON_PULSE_LASER");
    expect(record?.aftWeaponPosition).toEqual([0, 1.5, -20.5]);
    // The refusal stays for port and starboard even with the aft key authored.
    const mixed = withExtras("viper", (extras) => ({
      ...extras,
      aft_weapon_type: "WEAPON_BEAM_LASER",
      port_weapon_type: "WEAPON_PULSE_LASER",
    }));
    expect(
      capture(() => compileNpcShips(mixed, masses, radii, meshes)).excerpt,
    ).toContain("port_weapon_type");
  });

  it("compiles an aft weapon for exactly the six aft-armed hulls (DATA-17, plan 21-08)", () => {
    const armed = records
      .filter((record) => record.aftWeapon !== "EQ_WEAPON_NONE")
      .map((record) => [record.key, record.aftWeapon]);
    expect(Object.fromEntries(armed)).toEqual(AFT_ARMED);
    // Each authored aft type and position survives the compile.
    for (const key of Object.keys(AFT_ARMED)) {
      const extras = requireEntry(key).extras;
      const record = requireRecord(key);
      expect(Number(extras["weapon_facings"]) & 2, key).toBe(2);
      expect([...record.aftWeaponPosition], key).toEqual(
        String(extras["weapon_position_aft"])
          .split(/\s+/)
          .map((part) => Math.fround(Number(part))),
      );
    }
    expect(requireRecord("anaconda").aftWeapon).toBe("EQ_WEAPON_PULSE_LASER");
    expect(requireRecord("boa").aftWeapon).toBe("EQ_WEAPON_BEAM_LASER");
  });

  it("authors no port, starboard, accuracy, reaction_time or scanner_range on any of the 31", () => {
    for (const key of NPC_SHIP_KEYS) {
      for (const field of [
        "port_weapon_type",
        "starboard_weapon_type",
        "accuracy",
        "reaction_time",
        "scanner_range",
      ]) {
        expect(requireEntry(key).extras, `${key} ${field}`).not.toHaveProperty(
          field,
        );
      }
    }
  });

  it.each(REFUSED.map(([key, value]) => [key, value] as const))(
    "fails the build with SCHEMA when a record authors %s",
    (field, value) => {
      const bad = withExtras("viper", (extras) => ({
        ...extras,
        [field]: value,
      }));
      const error = capture(() => compileNpcShips(bad, masses, radii, meshes));
      expect(error.code).toBe("SCHEMA");
      expect(error.file).toBe(NPC_SHIPS_PATH);
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain(field);
      expect(error.excerpt).toContain("steering");
    },
  );

  it("refuses the key whatever its value, even one equal to Oolite's default", () => {
    const bad = withExtras("adder", (extras) => ({
      ...extras,
      accuracy: -100,
    }));
    expect(
      capture(() => compileNpcShips(bad, masses, radii, meshes)).construct,
    ).toBe("adder");
  });

  it("finds none of the five keys on the stock records after like_ship", () => {
    for (const key of NPC_SHIP_KEYS) {
      for (const [field] of REFUSED) {
        expect(requireEntry(key).extras).not.toHaveProperty(field);
      }
    }
  });

  it("compiles has_fuel_injection and missiles as data (DATA-17, plan 21-05)", () => {
    for (const record of records) {
      expect(record).toHaveProperty("hasFuelInjection");
      expect(record).toHaveProperty("missiles");
      expect(record).toHaveProperty("maxMissiles");
    }
    expect(requireRecord("krait").hasFuelInjection).toBe(Math.fround(0.65));
    expect(requireRecord("moray").missiles).toBe(2);
  });
});

describe("the hull bounding box (D16-23)", () => {
  it("is the float32 extremes of the hull's own vertices, min <= max per axis", () => {
    for (const record of records) {
      const mesh = meshes[record.model];
      if (mesh === undefined) throw new Error(`no mesh for ${record.model}`);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (const vertex of mesh.vertices) {
        const components = [vertex.x, vertex.y, vertex.z];
        for (let axis = 0; axis < 3; axis++) {
          const value = Math.fround(components[axis] ?? Number.NaN);
          if (value < (min[axis] ?? Infinity)) min[axis] = value;
          if (value > (max[axis] ?? -Infinity)) max[axis] = value;
        }
      }
      expect(record.boundingBox, record.key).toEqual({ min, max });
      for (let axis = 0; axis < 3; axis++) {
        expect(
          record.boundingBox.min[axis] ?? Number.NaN,
          `${record.key} axis ${axis}`,
        ).toBeLessThanOrEqual(record.boundingBox.max[axis] ?? Number.NaN);
      }
    }
  });

  it("fails as a SCHEMA error naming the key when the hull's mesh is missing", () => {
    const withoutKrait: Record<string, ParsedMesh> = { ...meshes };
    delete withoutKrait["oolite_krait.dat"];
    const error = capture(() =>
      compileNpcShips(catalogue, masses, radii, withoutKrait),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.file).toBe(NPC_SHIPS_PATH);
    expect(error.construct).toBe("krait");
    expect(error.message).toContain("oolite_krait.dat");
  });

  it("fails at the first key when no mesh is supplied", () => {
    const bare = Object.create(null) as Record<string, ParsedMesh>;
    const error = capture(() =>
      compileNpcShips(catalogue, masses, radii, bare),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.construct).toBe("adder");
  });
});

describe("NPC role fields (DATA-17, plan 21-05)", () => {
  const edited = (
    field: string,
    value: unknown,
    key = "viper",
  ): ShipCatalogue =>
    withExtras(key, (extras) => ({ ...extras, [field]: value }));

  it("compiles every field to Oolite's default or the authored value for the legacy nine records", () => {
    // Authored in the templates: the fuzzy has_scoop of adder, cobramk1,
    // gecko, krait, mamba and moray, auto_weapons, fuel, scoop_position.
    expect(requireRecord("adder")).toMatchObject({
      autoAi: 1,
      autoWeapons: 1,
      hasScoop: 1,
      hasFuelInjection: 0,
      fuel: 70,
      missiles: 1,
      maxMissiles: 1,
    });
    expect(requireRecord("cobramk1").hasScoop).toBe(Math.fround(0.95));
    expect(requireRecord("krait").hasFuelInjection).toBe(Math.fround(0.65));
    // The shuttle authors none of the twelve keys: every field is the default.
    expect(requireRecord("shuttle")).toMatchObject({
      bounty: DEFAULT_BOUNTY,
      autoAi: DEFAULT_AUTO_AI,
      autoWeapons: DEFAULT_AUTO_WEAPONS,
      hasScoop: DEFAULT_HAS_SCOOP,
      hasFuelInjection: DEFAULT_HAS_FUEL_INJECTION,
      fuel: DEFAULT_FUEL,
      scoopPosition: [0, 0, 0],
      countsAsKill: DEFAULT_COUNTS_AS_KILL,
      escorts: DEFAULT_ESCORTS,
      escortRoles: DEFAULT_ESCORT_ROLES,
      missiles: DEFAULT_MISSILES,
      maxMissiles: DEFAULT_MISSILES,
    });
    const ESCORTING = [
      "anaconda",
      "anaconda-pirate",
      "boa",
      "boa-mk2",
      "boa-mk2-pirate",
      "boa-pirate",
      "python-blackdog",
      "python-trader",
    ];
    for (const record of records) {
      expect(record.countsAsKill).toBe(true);
      expect(record.escortRoles !== null, record.key).toBe(
        ESCORTING.includes(record.key),
      );
    }
    expect(requireRecord("cobra3-pirate").bounty).toBe(50);
    expect(
      records.filter((record) => record.bounty !== 0).map((r) => r.key),
    ).toEqual(["cobra3-pirate"]);
  });

  it("takes max_missiles from missiles when absent and clamps both as Oolite does (ShipEntity.m:313-328)", () => {
    expect(compiled(edited("missiles", 3), "viper")).toMatchObject({
      missiles: 3,
      maxMissiles: 3,
    });
    expect(compiled(edited("max_missiles", 2), "viper")).toMatchObject({
      missiles: 1,
      maxMissiles: 2,
    });
    // missiles above max_missiles is clamped down to it.
    const clamped = withExtras("viper", (extras) => ({
      ...extras,
      missiles: 5,
      max_missiles: 2,
    }));
    expect(compiled(clamped, "viper")).toMatchObject({
      missiles: 2,
      maxMissiles: 2,
    });
    // max_missiles is capped at SHIPENTITY_MAX_MISSILES.
    expect(compiled(edited("max_missiles", 99), "viper").maxMissiles).toBe(32);
    for (const value of [-1, 1.5, "2", true]) {
      expect(
        capture(() =>
          compileNpcShips(edited("missiles", value), masses, radii, meshes),
        ).excerpt,
      ).toContain("missiles");
    }
  });

  it("compiles escorts 16 and fails the build at 17, -1, 1.5 and a string", () => {
    expect(compiled(edited("escorts", 16), "viper").escorts).toBe(16);
    expect(compiled(edited("escorts", 0), "viper").escorts).toBe(0);
    for (const value of [17, -1, 1.5, "2"]) {
      const error = capture(() =>
        compileNpcShips(edited("escorts", value), masses, radii, meshes),
      );
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("escorts");
    }
  });

  it("fails the build on a fuzzy probability outside 0..1 or not finite, and stores a boolean as 1 or 0", () => {
    for (const field of [
      "auto_ai",
      "auto_weapons",
      "has_scoop",
      "has_fuel_injection",
    ]) {
      for (const value of [1.5, -0.1, "0.5", null]) {
        const error = capture(() =>
          compileNpcShips(edited(field, value), masses, radii, meshes),
        );
        expect(error.code).toBe("SCHEMA");
        expect(error.construct).toBe("viper");
        expect(error.excerpt).toContain(field);
      }
    }
    expect(compiled(edited("has_scoop", true), "viper").hasScoop).toBe(1);
    expect(compiled(edited("has_scoop", false), "viper").hasScoop).toBe(0);
    expect(compiled(edited("has_scoop", 0.25), "viper").hasScoop).toBe(0.25);
    expect(compiled(edited("auto_ai", 0), "viper").autoAi).toBe(0);
    expect(compiled(edited("has_scoop", 0.1), "viper").hasScoop).toBe(
      Math.fround(0.1),
    );
  });

  it("compiles hyperspace_motor through like_ship: the ten no-motor hulls false, the rest the default true (plan 22-05)", () => {
    // `hyperspace_motor = no` is authored on the escape capsule, gecko, krait,
    // mamba, shuttle, sidewinder and viper templates (shipdata.plist 2098,
    // 2287, 2525, 2599, 3512, 3569, 3846); the escort and pursuit hulls reach
    // it through like_ship.
    const NO_MOTOR = [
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
    ];
    for (const record of records) {
      expect(record.hyperspaceMotor, record.key).toBe(
        !NO_MOTOR.includes(record.key),
      );
    }
    // The escort and pursuit hulls inherit it through like_ship.
    for (const key of ["mamba-escort", "sidewinder-escort", "viper-pursuit"]) {
      expect(requireEntry(key).extras["hyperspace_motor"], key).toBe(false);
    }
    expect(requireEntry("viper-interceptor").extras["hyperspace_motor"]).toBe(
      undefined,
    );
    // The default is the value of an absent key.
    expect(
      compiled(
        withExtras("viper", (extras) => {
          delete extras["hyperspace_motor"];
          return extras;
        }),
        "viper",
      ).hyperspaceMotor,
    ).toBe(DEFAULT_HYPERSPACE_MOTOR);
    expect(
      compiled(edited("hyperspace_motor", false, "adder"), "adder")
        .hyperspaceMotor,
    ).toBe(false);
    expect(
      compiled(edited("hyperspace_motor", true), "viper").hyperspaceMotor,
    ).toBe(true);
  });

  it("fails the build on a hyperspace_motor that is not a boolean, naming the record and the key", () => {
    for (const value of ["no", "yes", 1, 0, 0.5, null, []]) {
      const error = capture(() =>
        compileNpcShips(
          edited("hyperspace_motor", value),
          masses,
          radii,
          meshes,
        ),
      );
      expect(error.code, JSON.stringify(value)).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("hyperspace_motor");
    }
  });

  it("fails the build on a bounty of -1 or 1.5 and compiles a whole bounty", () => {
    for (const value of [-1, 1.5, "5", true]) {
      const error = capture(() =>
        compileNpcShips(edited("bounty", value), masses, radii, meshes),
      );
      expect(error.code).toBe("SCHEMA");
      expect(error.excerpt).toContain("bounty");
    }
    expect(compiled(edited("bounty", 250), "viper").bounty).toBe(250);
    expect(compiled(edited("bounty", 65535), "viper").bounty).toBe(65535);
    expect(
      capture(() =>
        compileNpcShips(edited("bounty", 65536), masses, radii, meshes),
      ).excerpt,
    ).toContain("bounty");
  });

  it("reads aft_eject_position, and leaves the field out of a ship that authors none (ShipEntity.m:10929-10936)", () => {
    expect(
      compiled(edited("aft_eject_position", "0.0 -5.1 -22.724"), "viper")
        .aftEjectPosition,
    ).toEqual([0, Math.fround(-5.1), Math.fround(-22.724)]);
    const without = withExtras("viper", (extras) =>
      Object.fromEntries(
        Object.entries(extras).filter(([k]) => k !== "aft_eject_position"),
      ),
    );
    expect(compiled(without, "viper")).not.toHaveProperty("aftEjectPosition");
    expect(
      capture(() =>
        compileNpcShips(
          edited("aft_eject_position", "1 2"),
          masses,
          radii,
          meshes,
        ),
      ).excerpt,
    ).toContain("aft_eject_position");
  });

  it("bounds fuel to an unsigned short and reads scoop_position and counts_as_kill", () => {
    expect(compiled(edited("fuel", 65535), "viper").fuel).toBe(65535);
    expect(
      capture(() =>
        compileNpcShips(edited("fuel", 65536), masses, radii, meshes),
      ).excerpt,
    ).toContain("fuel");
    expect(
      compiled(edited("scoop_position", "0.0 -5.1 22.724"), "viper")
        .scoopPosition,
    ).toEqual([0, Math.fround(-5.1), Math.fround(22.724)]);
    expect(
      capture(() =>
        compileNpcShips(edited("scoop_position", "1 2"), masses, radii, meshes),
      ).excerpt,
    ).toContain("scoop_position");
    expect(
      compiled(edited("counts_as_kill", false), "viper").countsAsKill,
    ).toBe(false);
    expect(
      capture(() =>
        compileNpcShips(edited("counts_as_kill", "no"), masses, radii, meshes),
      ).excerpt,
    ).toContain("counts_as_kill");
  });

  it("compiles escort_roles as authored, with an empty-string role, and refuses malformed entries", () => {
    const roles = [
      { role: "escort", min: -2, max: 2 },
      { role: "", min: 0, max: 2 },
    ];
    expect(
      compiled(edited("escort_roles", roles), "viper").escortRoles,
    ).toEqual(roles);
    expect(compiled(edited("escort_roles", []), "viper").escortRoles).toEqual(
      [],
    );
    for (const value of [
      "escort",
      [1],
      [{ role: "escort", min: 0 }],
      [{ role: 5, min: 0, max: 1 }],
      [{ role: "escort", min: 0.5, max: 1 }],
      [{ role: "escort", min: 0, max: 128 }],
    ]) {
      const error = capture(() =>
        compileNpcShips(edited("escort_roles", value), masses, radii, meshes),
      );
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("escort_roles");
    }
  });

  it("rejects an unknown extra key in the strict schema", () => {
    // Revised by plan 27-07 (D-12): `hasEscapePod` is now a compiled field, so
    // the unknown key is `scannerRange`, whose Oolite key `scanner_range` stays
    // refused by STEERING_ASSUMED_ABSENT_KEYS.
    expect(
      NpcShipSchema.safeParse({
        ...requireRecord("viper"),
        scannerRange: 25600,
      }).success,
    ).toBe(false);
  });
});

describe("escape pod and heat insulation as data (DATA-10, plan 27-07)", () => {
  const edited = (
    field: string,
    value: unknown,
    key = "viper",
  ): ShipCatalogue =>
    withExtras(key, (extras) => ({ ...extras, [field]: value }));

  /**
   * has_escape_pod per record, read by hand from shipdata.plist through
   * like_ship: anaconda 0.95 (line 296), boa 0.75 (721), boa-mk2 yes (882),
   * cobra3 0.95 (1306, which cobra3-player inherits through
   * oolite_template_cobra3-player), cobra3-pirate 0.85 (1404), ferdelance
   * 0.25 (2208),
   * python 0.75 (3018), python-trader yes (3191), viper yes (3845) and
   * viper-interceptor yes (3985); the children and pirate variants inherit
   * their template's value, and every other record authors none (0).
   */
  const AUTHORED_POD: Readonly<Record<string, number>> = {
    anaconda: Math.fround(0.95),
    "anaconda-pirate": Math.fround(0.95),
    boa: 0.75,
    "boa-mk2": 1,
    "boa-mk2-pirate": 1,
    "boa-pirate": 0.75,
    "cobra3-alternate": Math.fround(0.95),
    "cobra3-pirate": Math.fround(0.85),
    "cobra3-player": Math.fround(0.95),
    "cobra3-trader": Math.fround(0.95),
    ferdelance: 0.25,
    python: 0.75,
    "python-blackdog": 0.75,
    "python-trader": 1,
    viper: 1,
    "viper-interceptor": 1,
    "viper-pursuit": 1,
  };

  it("compiles each record's authored has_escape_pod and the default 1 heat insulation", () => {
    for (const record of records) {
      expect(record.hasEscapePod, record.key).toBe(
        AUTHORED_POD[record.key] ?? 0,
      );
      // No roster template authors heat_insulation (only the alloy, asteroid,
      // barrel, boulder and cinder templates do), so every record is 1.
      expect(record.heatInsulation, record.key).toBe(1);
    }
  });

  it("keeps both of Oolite's pod readings: the count is 0 or 1, so no passengers (ShipEntity.m:10821-10825)", () => {
    for (const record of records) {
      // `oo_unsignedIntForKey` truncates the probability to a pod count;
      // a count above 1 would make room for count - 1 passengers.
      const pods = Math.min(Math.trunc(record.hasEscapePod), 65);
      expect([0, 1], record.key).toContain(pods);
      expect(Math.max(pods - 1, 0), record.key).toBe(0);
    }
  });

  it("compiles an entry that authors neither key to hasEscapePod 0 and heatInsulation 1", () => {
    const bare = withExtras("viper", (extras) => {
      const rest = { ...extras };
      delete rest["has_escape_pod"];
      delete rest["heat_insulation"];
      return rest;
    });
    expect(compiled(bare, "viper")).toMatchObject({
      hasEscapePod: 0,
      heatInsulation: 1,
    });
  });

  it("stores a boolean pod as 1 or 0 and a probability as float32", () => {
    expect(compiled(edited("has_escape_pod", true), "viper").hasEscapePod).toBe(
      1,
    );
    expect(
      compiled(edited("has_escape_pod", false), "viper").hasEscapePod,
    ).toBe(0);
    expect(compiled(edited("has_escape_pod", 0.1), "viper").hasEscapePod).toBe(
      Math.fround(0.1),
    );
  });

  it("fails the build naming has_escape_pod on a value outside 0..1 or of another type", () => {
    for (const value of [1.5, -0.1, "maybe", Number.NaN]) {
      const error = capture(() =>
        compileNpcShips(edited("has_escape_pod", value), masses, radii, meshes),
      );
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("has_escape_pod");
    }
  });

  it("compiles heat_insulation as float32 inside 0.125..1e7, bounds included", () => {
    const insulation = (value: number): number =>
      compiled(edited("heat_insulation", value), "viper").heatInsulation;
    expect(insulation(2.5)).toBe(2.5);
    expect(insulation(0.2)).toBe(Math.fround(0.2));
    expect(insulation(0.125)).toBe(0.125);
    expect(insulation(1e7)).toBe(1e7);
  });

  it("fails the build naming heat_insulation below 0.125, above 1e7, non-finite or not a number", () => {
    for (const value of [0, -1, 0.1, 2e7, Number.POSITIVE_INFINITY, "x"]) {
      const error = capture(() =>
        compileNpcShips(
          edited("heat_insulation", value),
          masses,
          radii,
          meshes,
        ),
      );
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("heat_insulation");
    }
  });
});

describe("E.C.M. chance, launch position and exhaust as data (DATA-19, plan 34-12)", () => {
  const edited = (
    field: string,
    value: unknown,
    key = "viper",
  ): ShipCatalogue =>
    withExtras(key, (extras) => ({ ...extras, [field]: value }));
  const refusal = (source: ShipCatalogue): ContentError =>
    capture(() => compileNpcShips(source, masses, radii, meshes));

  type ReadField = "has_ecm" | "missile_launch_position" | "exhaust";

  /**
   * The value of `field` in the raw plist, from the nearest entry of the
   * `like_ship` chain that authors it; undefined when none does. It is this
   * test's own reading: neither `like-ship.ts` nor the converter is asked. Only
   * the three fields are read through the chain, so the `is_template` of a
   * parent, which a child does not inherit, can never come back as a value.
   */
  function nearestAuthored(
    root: PlistValue,
    key: string,
    field: ReadField,
  ): PlistValue | undefined {
    if (root.kind !== "dict") throw new Error("the plist root is not a dict");
    const seen = new Set<string>();
    let at: string | undefined = key;
    while (at !== undefined) {
      if (seen.has(at)) throw new Error(`like_ship cycle at "${at}"`);
      seen.add(at);
      const ship = getEntry(root, at)?.value;
      if (ship?.kind !== "dict") throw new Error(`no plist entry "${at}"`);
      const own = getEntry(ship, field);
      if (own !== undefined) return own.value;
      at = getString(ship, "like_ship");
    }
    return undefined;
  }

  /** An authored string of numbers as float32, negative zero as zero. */
  function numbers(value: PlistValue | undefined): number[] {
    if (value?.kind !== "string") throw new Error("not an authored string");
    return value.value
      .trim()
      .split(/\s+/)
      .map((part) => Math.fround(Number(part)) + 0);
  }

  function plumes(value: PlistValue | undefined): NpcShip["exhaust"] {
    if (value?.kind !== "array") throw new Error("not an authored list");
    return value.values.map((line) => {
      const [x = NaN, y = NaN, z = NaN, width = NaN, height = NaN, ...rest] =
        numbers(line);
      const [length = NaN] = rest;
      expect(rest).toHaveLength(1);
      return { position: [x, y, z], scale: [width, height, length] };
    });
  }

  it("compiles each record's launch position and plumes as shipdata.plist authors them", () => {
    for (const record of records) {
      const read = (field: ReadField): PlistValue | undefined =>
        nearestAuthored(shipdata, record.key, field);
      expect(record.missileLaunchPosition, record.key).toEqual(
        numbers(read("missile_launch_position")),
      );
      expect(record.exhaust, record.key).toEqual(plumes(read("exhaust")));
      expect(record.exhaust.length, record.key).toBeGreaterThanOrEqual(1);
      expect(record.exhaust.length, record.key).toBeLessThanOrEqual(3);
    }
  });

  it("takes a child's own values over its template's, and the template's for the rest", () => {
    const own = parseOpenStep(
      '{ has_ecm = 0.5; missile_launch_position = "1.0 -2.0 3.0"; }',
      "own.plist",
    );
    if (shipdata.kind !== "dict" || own.kind !== "dict") {
      throw new Error("not a dictionary");
    }
    const overridden: PlistValue = {
      ...shipdata,
      entries: shipdata.entries.map((ship) =>
        ship.key === "viper" && ship.value.kind === "dict"
          ? {
              ...ship,
              value: {
                ...ship.value,
                entries: [...ship.value.entries, ...own.entries],
              },
            }
          : ship,
      ),
    };
    const record = compiled(compileShips(overridden, load(OVERRIDES)), "viper");
    expect(record.hasEcm).toBe(0.5);
    expect(record.missileLaunchPosition).toEqual([1, -2, 3]);
    expect(record.exhaust).toEqual(requireRecord("viper").exhaust);
    // The test's reader, which the case above relies on, agrees.
    expect(nearestAuthored(overridden, "viper", "has_ecm")).toMatchObject({
      value: 0.5,
    });
    expect(
      numbers(nearestAuthored(overridden, "viper", "missile_launch_position")),
    ).toEqual([1, -2, 3]);
    expect(plumes(nearestAuthored(overridden, "viper", "exhaust"))).toEqual(
      requireRecord("viper").exhaust,
    );
  });

  it("compiles has_ecm as a probability: a boolean as 1 or 0, a number as float32, absent as 0", () => {
    const chance = (value: unknown): number =>
      compiled(edited("has_ecm", value), "viper").hasEcm;
    expect(chance(true)).toBe(1);
    expect(chance(false)).toBe(0);
    expect(chance(0.95)).toBe(Math.fround(0.95));
    expect(chance(undefined)).toBe(0);
  });

  it("fails the build naming has_ecm on a value outside 0..1 or of another type", () => {
    for (const value of [1.5, -0.1, "maybe", Number.NaN]) {
      const error = refusal(edited("has_ecm", value));
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("has_ecm");
    }
  });

  it("fails the build on a missing launch position, on one Oolite calls illegal and on a malformed one", () => {
    const without = withExtras("viper", (extras) => {
      const rest = { ...extras };
      delete rest["missile_launch_position"];
      return rest;
    });
    for (const source of [
      without,
      // On the axis and not ahead of the origin (ShipEntity.m:10548-10554).
      edited("missile_launch_position", "0.0 0.0 0.0"),
      edited("missile_launch_position", "0.0 -0.0 -12.5"),
      edited("missile_launch_position", "0.0 -8.5"),
      edited("missile_launch_position", "0.0 -8.5 ahead"),
    ]) {
      const error = refusal(source);
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain("missile_launch_position");
    }
  });

  it("keeps a launch position behind the origin that is off the axis, or ahead of it on the axis", () => {
    const position = (value: string): readonly number[] =>
      compiled(edited("missile_launch_position", value), "viper")
        .missileLaunchPosition;
    expect(position("0.0 -8.5 -11.0")).toEqual([0, -8.5, -11]);
    expect(position("2.0 0.0 -11.0")).toEqual([2, 0, -11]);
    expect(position("0.0 0.0 4.5")).toEqual([0, 0, 4.5]);
  });

  it("fails the build naming exhaust when a record has no plume or a line without six numbers", () => {
    const without = withExtras("viper", (extras) => {
      const rest = { ...extras };
      delete rest["exhaust"];
      return rest;
    });
    for (const source of [without, edited("exhaust", [])]) {
      expect(refusal(source).construct).toBe("viper.exhaust");
    }
    const short = refusal(edited("exhaust", ["0.0 1.0 -20.0 3.6 2.4"]));
    expect(short.code).toBe("SCHEMA");
    expect(short.construct).toBe("viper");
    expect(short.excerpt).toContain("exhaust");
  });

  it.each([
    ["missile_role", "EQ_THARGON"],
    ["missile_load_time", 1.5],
  ])(
    "fails the build when a record authors %s, and says why",
    (field, value) => {
      expect(MISSILE_ASSUMED_ABSENT_KEYS).toContain(field);
      const error = refusal(edited(field, value));
      expect(error.code).toBe("SCHEMA");
      expect(error.construct).toBe("viper");
      expect(error.excerpt).toContain(field);
      expect(error.excerpt).toContain("missile the ship launches");
      expect(error.excerpt).not.toContain("steering");
    },
  );
});

describe("the model pattern (plan 21-05)", () => {
  const withModel = (model: string): unknown =>
    NpcShipSchema.safeParse({ ...requireRecord("viper"), model }).success;

  it("allows a hyphen inside the name and stays anchored", () => {
    expect(withModel("oolite_boa-mk2.dat")).toBe(true);
    expect(withModel("oolite_viper.dat")).toBe(true);
    expect(withModel("oolite_Boa.dat")).toBe(false);
    expect(withModel("oolite_boa.dat.bak")).toBe(false);
    expect(withModel("x_oolite_boa.dat")).toBe(false);
    expect(withModel("oolite_../boa.dat")).toBe(false);
  });
});

describe("the turret count (plan 23-37, OOShipRegistry.m:1419, ShipEntity.m:6076-6087)", () => {
  type Subentities = ShipCatalogue["entries"][number]["shipDef"]["subentities"];

  /** The catalogue with the resolved subentities of one key replaced. */
  function withSubentities(
    key: string,
    subentities: Subentities,
  ): ShipCatalogue {
    return {
      ...catalogue,
      entries: catalogue.entries.map((entry) =>
        entry.key === key
          ? { ...entry, shipDef: { ...entry.shipDef, subentities } }
          : entry,
      ),
    };
  }

  it("compiles 0 on every stock record: no NPC template declares a ball turret", () => {
    for (const record of records) {
      expect(record.turretCount, record.key).toBe(0);
    }
  });

  it("counts a ball_turret subentity and skips a flasher", () => {
    const source = withSubentities("viper", [
      {
        subentity_key: "probe-turret",
        type: "ball_turret",
        position: [0, 5, 0],
      },
      { type: "flasher", position: [0, 0, 10] },
    ]);
    expect(compiled(source, "viper").turretCount).toBe(1);
  });

  it("compiles 0 for an entry without subentities and for a subentity without a type", () => {
    expect(compiled(withSubentities("viper", []), "viper").turretCount).toBe(0);
    expect(
      compiled(
        withSubentities("viper", [
          { subentity_key: "plain", position: [0, 0, 0] },
        ]),
        "viper",
      ).turretCount,
    ).toBe(0);
  });

  it("counts every ball turret", () => {
    const turret = { subentity_key: "t", type: "ball_turret" };
    expect(
      compiled(withSubentities("viper", [turret, turret, turret]), "viper")
        .turretCount,
    ).toBe(3);
  });
});
