// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile catalogue compiler (DATA-19, D-11).
 *
 * The records are compiled from the vendored catalogue and compared with the
 * figures of `shipdata.plist`, written here as literals. Each rule that refuses
 * an entry is shown on a changed copy of the vendored one.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { CatalogEntry } from "../../../src/content/types.js";
import { isContentError } from "../content-error.js";
import type { ContentError } from "../content-error.js";
import { parseOpenStep } from "../openstep/parser.js";
import type { PlistValue } from "../openstep/plist-value.js";
import { parseDat } from "./dat.js";
import type { ParsedMesh } from "./dat.js";
import {
  MISSILE_SHIP_KEYS,
  compileMissiles,
  emitMissiles,
} from "./missiles.js";
import { computeShipMasses } from "./ship-mass.js";
import { computeShipRadii } from "./ship-radius.js";
import { compileShips } from "./ships.js";
import type { ShipCatalogue } from "./ships.js";

const REPO = new URL("../../../", import.meta.url);

function readText(relative: string): string {
  return readFileSync(new URL(relative, REPO), "utf8");
}

function load(relative: string): PlistValue {
  return parseOpenStep(readText(relative), relative);
}

const catalogue: ShipCatalogue = compileShips(
  load("third_party/oolite/Config/shipdata.plist"),
  load("third_party/oolite/Config/shipdata-overrides.plist"),
);

// Stand-in measurements: the compile step only carries them.
const masses = new Map([
  ["missile", 100],
  ["ecm-proof-missile", 200],
]);
const radii = new Map([
  ["missile", 10],
  ["ecm-proof-missile", 20],
]);

type MissileKey = (typeof MISSILE_SHIP_KEYS)[number];

function entryOf(key: MissileKey): CatalogEntry {
  const entry = catalogue.entries.find((candidate) => candidate.key === key);
  if (entry === undefined) throw new Error(`no ${key} in the catalogue`);
  return entry;
}

/** The catalogue with the entry `key` replaced by `change` of it. */
function changed(
  key: MissileKey,
  change: (entry: CatalogEntry) => CatalogEntry,
): ShipCatalogue {
  return {
    ...catalogue,
    entries: catalogue.entries.map((entry) =>
      entry.key === key ? change(entry) : entry,
    ),
  };
}

/** The catalogue with extras of `key` replaced; `undefined` removes the extra. */
function withExtras(
  key: MissileKey,
  patch: Record<string, unknown>,
): ShipCatalogue {
  return changed(key, (entry) => ({
    ...entry,
    extras: patched(entry.extras, patch),
  }));
}

/** The catalogue with `script_info` members of `key` replaced or removed. */
function withScriptInfo(
  key: MissileKey,
  patch: Record<string, unknown>,
): ShipCatalogue {
  const info = entryOf(key).extras["script_info"] as Record<string, unknown>;
  return withExtras(key, { script_info: patched(info, patch) });
}

function patched(
  values: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({ ...values, ...patch }).filter(
      ([, value]) => value !== undefined,
    ),
  );
}

/** The failure of compiling `changedCatalogue`. */
function refusal(changedCatalogue: ShipCatalogue): ContentError {
  try {
    compileMissiles(changedCatalogue, masses, radii);
  } catch (error) {
    if (isContentError(error)) return error;
    throw error;
  }
  throw new Error("expected a content error");
}

/** Expect a SCHEMA failure that names `key` and holds `detail`. */
function expectRefused(
  changedCatalogue: ShipCatalogue,
  key: MissileKey,
  detail: string,
): void {
  const error = refusal(changedCatalogue);
  expect(error.code).toBe("SCHEMA");
  expect(error.construct.split(".")[0]).toBe(key);
  expect(error.message).toContain(detail);
}

/** What `shipdata.plist:2053-2084` and `:2680-2721` give both missiles. */
const SHARED = {
  scanClass: "CLASS_MISSILE",
  maxFlightSpeed: 750,
  thrust: 250,
  maxFlightPitch: 8,
  maxFlightRoll: 10,
  maxEnergy: 5,
  energyRechargeRate: 0,
  blastPower: 180,
  blastRadius: 32.5,
  blastShaping: Math.fround(0.1),
  proximity: 25,
  range: 30000,
  explosionType: [
    "oolite-builtin-slowcloud",
    "oolite-builtin-fastspark",
    "oolite-builtin-flash",
  ],
};

describe("compileMissiles", () => {
  it("should compile both missiles with the figures of shipdata.plist", () => {
    expect(compileMissiles(catalogue, masses, radii)).toEqual([
      {
        ...SHARED,
        key: "missile",
        missileType: "EQ_MISSILE",
        name: "Missile",
        model: "oolite_missile.dat",
        glb: "models/missile.glb",
        mass: 100,
        radius: 10,
        ecmResponse: "explode",
        exhaust: [
          {
            position: [0, Math.fround(0.32581), Math.fround(-9.87154)],
            scale: [2, 2, 1.5],
          },
        ],
      },
      {
        ...SHARED,
        key: "ecm-proof-missile",
        missileType: "EQ_HARDENED_MISSILE",
        name: "ECM Hardened Missile",
        model: "oolite_missile_hardhead.dat",
        glb: "models/ecm-proof-missile.glb",
        mass: 200,
        radius: 20,
        ecmResponse: "hardened",
        exhaust: [
          { position: [0, 0, Math.fround(-8.36243)], scale: [2, 2, 1.5] },
        ],
      },
    ]);
  });

  it("should never compile weapon_energy, which the entry does author", () => {
    expect(entryOf("missile").extras["weapon_energy"]).toBe(4500);
    expect(
      JSON.stringify(compileMissiles(catalogue, masses, radii)),
    ).not.toContain("4500");
  });

  it("should refuse a catalogue without the entry", () => {
    expectRefused(
      {
        ...catalogue,
        entries: catalogue.entries.filter((entry) => entry.key !== "missile"),
      },
      "missile",
      "has no",
    );
  });

  it("should refuse a template", () => {
    expectRefused(
      changed("missile", (entry) => ({ ...entry, isTemplate: true })),
      "missile",
      "template",
    );
  });

  it("should refuse an entry without a model", () => {
    expectRefused(
      changed("missile", (entry) => ({ ...entry, model: null })),
      "missile",
      "no model",
    );
  });

  it("should refuse a model that its own GLB is not built from", () => {
    expectRefused(
      changed("missile", (entry) => ({
        ...entry,
        model: "oolite_missile_hardhead.dat",
      })),
      "missile",
      "missile.glb is not emitted from oolite_missile_hardhead.dat",
    );
  });

  it("should refuse the two entries swapped, each keeping its own model", () => {
    const standard = entryOf("missile");
    const hardened = entryOf("ecm-proof-missile");
    const swapped: ShipCatalogue = {
      ...catalogue,
      entries: catalogue.entries.map((entry) => {
        if (entry.key === "missile")
          return { ...hardened, key: entry.key, model: entry.model };
        if (entry.key === "ecm-proof-missile") {
          return { ...standard, key: entry.key, model: entry.model };
        }
        return entry;
      }),
    };
    expectRefused(swapped, "missile", "does not belong to this key");
  });

  it("should refuse the equipment key of the other missile", () => {
    expectRefused(
      changed("ecm-proof-missile", (entry) => ({
        ...entry,
        roles: ["missile", "EQ_MISSILE"],
      })),
      "ecm-proof-missile",
      "does not belong to this key",
    );
  });

  it("should refuse the E.C.M. answer of the other missile", () => {
    expectRefused(
      withScriptInfo("missile", {
        oolite_missile_ecmResponse: "_ecmProofMissileResponse",
      }),
      "missile",
      "does not belong to this key",
    );
    expectRefused(
      withScriptInfo("ecm-proof-missile", {
        oolite_missile_ecmResponse: undefined,
      }),
      "ecm-proof-missile",
      "does not belong to this key",
    );
  });

  it.each([
    { name: "none", roles: ["missile"] },
    { name: "two", roles: ["EQ_MISSILE", "EQ_HARDENED_MISSILE"] },
  ])("should refuse an entry with $name EQ_ role", ({ roles }) => {
    expectRefused(
      changed("missile", (entry) => ({ ...entry, roles })),
      "missile",
      "exactly one EQ_ role",
    );
  });

  it("should refuse an unknown E.C.M. answer", () => {
    expectRefused(
      withScriptInfo("ecm-proof-missile", {
        oolite_missile_ecmResponse: "_somethingElse",
      }),
      "ecm-proof-missile",
      "_somethingElse",
    );
  });

  it("should refuse a scan class other than CLASS_MISSILE, or none", () => {
    for (const scanClass of ["CLASS_NEUTRAL", undefined]) {
      expectRefused(
        withExtras("missile", { scan_class: scanClass }),
        "missile",
        "missile.scanClass",
      );
    }
  });

  it.each([
    "oolite_missile_blastPower",
    "oolite_missile_blastRadius",
    "oolite_missile_blastShaping",
    "oolite_missile_proximity",
    "oolite_missile_range",
  ])(
    "should refuse a missing %s, and a 0, which the script would replace too",
    (field) => {
      for (const key of MISSILE_SHIP_KEYS) {
        for (const value of [undefined, 0]) {
          expectRefused(withScriptInfo(key, { [field]: value }), key, field);
        }
      }
    },
  );

  it("should refuse an entry without script_info", () => {
    expectRefused(
      withExtras("missile", { script_info: undefined }),
      "missile",
      "script_info",
    );
  });

  it.each([
    "max_flight_speed",
    "thrust",
    "max_flight_pitch",
    "max_flight_roll",
    "max_energy",
    "energy_recharge_rate",
  ])("should refuse a missing or non-numeric %s", (field) => {
    for (const value of [undefined, "fast"]) {
      expectRefused(
        withExtras("missile", { [field]: value }),
        "missile",
        field,
      );
    }
  });

  it("should refuse a detonation of its own", () => {
    expectRefused(
      withScriptInfo("missile", { oolite_missile_detonation: "_bigBang" }),
      "missile",
      "oolite_missile_detonation",
    );
  });

  it("should refuse a missing mass and a missing radius", () => {
    expect(() => compileMissiles(catalogue, new Map(), radii)).toThrow(
      "missile.mass",
    );
    expect(() => compileMissiles(catalogue, masses, new Map())).toThrow(
      "missile.radius",
    );
  });
});

describe("the exhaust of a missile", () => {
  it.each([
    { name: "no plume", exhaust: undefined, detail: "missile.exhaust" },
    { name: "five numbers", exhaust: ["0 0 -9 2 2"], detail: "six numbers" },
    {
      name: "seven numbers",
      exhaust: ["0 0 -9 2 2 1.5 1"],
      detail: "six numbers",
    },
    {
      name: "a number that is not finite",
      exhaust: ["0 0 Infinity 2 2 1.5"],
      detail: "six numbers",
    },
    {
      name: "a z scale of 2.5",
      exhaust: ["0 0 -9 2 2 2.5"],
      detail: "z scale",
    },
    {
      name: "a z scale of 0.4",
      exhaust: ["0 0 -9 2 2 0.4"],
      detail: "z scale",
    },
    {
      name: "five plumes",
      exhaust: Array.from({ length: 5 }, () => "0 0 -9 2 2 1.5"),
      detail: "5 plumes",
    },
    { name: "no list", exhaust: "0 0 -9 2 2 1.5", detail: "not a list" },
  ])("should be refused with $name", ({ exhaust, detail }) => {
    expectRefused(withExtras("missile", { exhaust }), "missile", detail);
  });

  it("should keep the authored order, read several spaces, and accept both ends of the z scale", () => {
    const [missile] = compileMissiles(
      withExtras("missile", {
        exhaust: ["1  2   3 4 5 2.0", "-0.0 0 -1 1 1 0.5"],
      }),
      masses,
      radii,
    );
    expect(missile.exhaust).toEqual([
      { position: [1, 2, 3], scale: [4, 5, 2] },
      { position: [0, 0, -1], scale: [1, 1, 0.5] },
    ]);
  });
});

describe("the emitted files", () => {
  const meshes: Record<string, ParsedMesh> = {};
  for (const key of MISSILE_SHIP_KEYS) {
    const model = entryOf(key).model ?? "";
    const file = `third_party/oolite/Models/${model}`;
    meshes[model] = parseDat(readText(file), file);
  }

  it("should be the committed catalogue, measured from the vendored meshes", () => {
    const emitted = emitMissiles(
      catalogue,
      computeShipMasses(MISSILE_SHIP_KEYS, catalogue, meshes),
      computeShipRadii(MISSILE_SHIP_KEYS, catalogue, meshes),
    );
    expect(emitted.path).toBe("src/content/generated/ships-missiles.json");
    expect(Buffer.from(emitted.bytes).toString("utf8")).toBe(
      readText(emitted.path),
    );
  });
});
