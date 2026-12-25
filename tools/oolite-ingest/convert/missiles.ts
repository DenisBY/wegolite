// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `shipdata.plist` (resolved catalogue) and the vendored `.dat` models → the
 * missile catalogue (DATA-19, D-11).
 *
 * Two records, the standard and the hardened missile. What each field is in
 * Oolite stands in `src/content/schemas/ship-missile.ts`; the numbers are
 * float32, as Oolite holds them (`dealEnergyDamage:atRange:withBias:` takes
 * GLfloats, ShipEntity.m:7599).
 *
 * No figure has a default here. Oolite would fill a missing flight figure with
 * its stock ship's, and the missile's script a missing warhead figure with
 * numbers of its own (170, 32.5 and 0.25, `oolite-priorityai.js:5753-5755`), so
 * a missing one fails the build instead. The script tests each figure for
 * truth, so an authored 0 would take the fallback too, and is refused as well.
 */

import { canonicalJson } from "../canonical/json.js";
import { contentError } from "../content-error.js";
import {
  MISSILE_IDENTITIES,
  MissileCatalogueSchema,
  type MissileCatalogue,
  type MissileRecord,
  type MissileShipKey,
} from "../../../src/content/schemas/ship-missile.js";
import { exhaustExtra } from "./exhaust.js";
import type { ParsedMesh } from "./dat.js";
import { EMITTED_ENTRIES, MODEL_SOURCE_FILES, npcGlbFile } from "./glb.js";
import { emitShipHulls } from "./ship-hulls.js";
import type { EmittedShips, ShipCatalogue } from "./ships.js";

/** Where the missile catalogue is written, repository-relative. */
export const MISSILES_PATH = "src/content/generated/ships-missiles.json";

/**
 * Where the missile hulls are written, repository-relative. Not in
 * `ships-hulls.json`, which every session start fetches.
 */
export const MISSILE_HULLS_PATH =
  "src/content/generated/ships-missile-hulls.json";

/** The compiled missiles, in catalogue order. */
export const MISSILE_SHIP_KEYS = [
  "missile",
  "ecm-proof-missile",
] as const satisfies readonly MissileShipKey[];

/** The script's answer to an E.C.M. pulse that `hardened` stands for. */
const HARDENED_RESPONSE = "_ecmProofMissileResponse";

function fail(key: string, detail: string): never {
  throw contentError("SCHEMA", MISSILES_PATH, key, { excerpt: detail });
}

/** An authored number as a float32; an absent or non-finite one fails the build. */
function requiredFloat(
  key: string,
  values: Record<string, unknown>,
  field: string,
): number {
  const value = values[field];
  if (value === undefined) return fail(key, `${field} is not authored`);
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fail(
      key,
      `${field} is not a finite number: ${JSON.stringify(value)}`,
    );
  }
  return Math.fround(value);
}

/** A warhead figure: an authored number above 0, see the header. */
function warheadFloat(
  key: string,
  scriptInfo: Record<string, unknown>,
  field: string,
): number {
  const value = requiredFloat(key, scriptInfo, field);
  if (value <= 0) {
    return fail(
      key,
      `${field} is not above 0, so the script would not use it: ${String(value)}`,
    );
  }
  return value;
}

function isDictionary(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The equipment key: the entry's one `EQ_` role. */
function missileTypeOf(key: string, roles: readonly string[] | null): string {
  const types = (roles ?? []).filter((role) => role.startsWith("EQ_"));
  const [type] = types;
  if (type === undefined || types.length !== 1) {
    return fail(
      key,
      `the entry needs exactly one EQ_ role: ${JSON.stringify(roles)}`,
    );
  }
  return type;
}

/** The answer to an E.C.M. pulse; without the key the missile explodes. */
function ecmResponseOf(
  key: string,
  scriptInfo: Record<string, unknown>,
): MissileRecord["ecmResponse"] {
  const value = scriptInfo["oolite_missile_ecmResponse"];
  if (value === undefined) return "explode";
  if (value === HARDENED_RESPONSE) return "hardened";
  return fail(
    key,
    `unknown oolite_missile_ecmResponse ${JSON.stringify(value)}`,
  );
}

function compileMissile(
  key: MissileShipKey,
  catalogue: ShipCatalogue,
  masses: ReadonlyMap<string, number>,
  radii: ReadonlyMap<string, number>,
): unknown {
  const entry = catalogue.entries.find((candidate) => candidate.key === key);
  if (entry === undefined) {
    return fail(key, `the compiled ship catalogue has no "${key}" entry`);
  }
  if (entry.isTemplate) {
    return fail(key, "the entry is a template (is_template)");
  }
  if (entry.model === null) {
    return fail(key, "the entry has no model");
  }

  // The GLB is built from this record's own model and owned by this key alone.
  const file = npcGlbFile(key);
  const owners = EMITTED_ENTRIES[file] ?? [];
  const sources = MODEL_SOURCE_FILES[file] ?? [];
  if (
    owners.length !== 1 ||
    owners[0] !== key ||
    sources.length !== 1 ||
    sources[0] !== entry.model
  ) {
    return fail(
      key,
      `${file} is not emitted from ${entry.model} alone for "${key}"`,
    );
  }

  const { extras } = entry;
  const scriptInfo = extras["script_info"];
  if (!isDictionary(scriptInfo)) {
    return fail(key, "script_info is not authored as a dictionary");
  }
  // It would swap the detonation for another effect, which nobody ported
  // (oolite-priorityai.js:5735).
  if (scriptInfo["oolite_missile_detonation"] !== undefined) {
    return fail(key, "oolite_missile_detonation is not supported");
  }

  const missileType = missileTypeOf(key, entry.roles);
  const ecmResponse = ecmResponseOf(key, scriptInfo);
  const own = MISSILE_IDENTITIES[key];
  if (missileType !== own.missileType || ecmResponse !== own.ecmResponse) {
    return fail(
      key,
      `"${missileType}" with the answer "${ecmResponse}" does not belong to ` +
        `this key, expected "${own.missileType}" with "${own.ecmResponse}"`,
    );
  }

  return {
    key,
    missileType,
    name: extras["name"],
    model: entry.model,
    glb: `models/${file}`,
    mass: masses.get(key),
    radius: radii.get(key),
    scanClass: extras["scan_class"],
    maxFlightSpeed: requiredFloat(key, extras, "max_flight_speed"),
    thrust: requiredFloat(key, extras, "thrust"),
    maxFlightPitch: requiredFloat(key, extras, "max_flight_pitch"),
    maxFlightRoll: requiredFloat(key, extras, "max_flight_roll"),
    maxEnergy: requiredFloat(key, extras, "max_energy"),
    energyRechargeRate: requiredFloat(key, extras, "energy_recharge_rate"),
    blastPower: warheadFloat(key, scriptInfo, "oolite_missile_blastPower"),
    blastRadius: warheadFloat(key, scriptInfo, "oolite_missile_blastRadius"),
    blastShaping: warheadFloat(key, scriptInfo, "oolite_missile_blastShaping"),
    proximity: warheadFloat(key, scriptInfo, "oolite_missile_proximity"),
    range: warheadFloat(key, scriptInfo, "oolite_missile_range"),
    ecmResponse,
    exhaust: exhaustExtra(key, extras),
    // Oolite's nil when the key is absent (ShipEntity.m:491), as on the debris record.
    explosionType: extras["explosion_type"] ?? null,
  };
}

/**
 * Compile the two missiles from the resolved catalogue, in `MISSILE_SHIP_KEYS`
 * order.
 *
 * @throws {ContentError} SCHEMA naming the key when an entry is missing, breaks
 * one of the rules of the header, or fails `MissileCatalogueSchema` (a missing
 * mass fails as `<key>.mass`, a wrong scan class as `<key>.scanClass`).
 */
export function compileMissiles(
  catalogue: ShipCatalogue,
  masses: ReadonlyMap<string, number>,
  radii: ReadonlyMap<string, number>,
): MissileCatalogue {
  const parsed = MissileCatalogueSchema.safeParse(
    MISSILE_SHIP_KEYS.map((key) =>
      compileMissile(key, catalogue, masses, radii),
    ),
  );
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const [index, ...field] = issue?.path ?? [];
    const key =
      typeof index === "number" ? MISSILE_SHIP_KEYS[index] : undefined;
    return fail(
      [key ?? "missiles", ...field].join("."),
      issue === undefined ? "invalid missile catalogue" : issue.message,
    );
  }
  return parsed.data;
}

/** Serialise the missile records as canonical JSON, in `MISSILE_SHIP_KEYS` order. */
export function emitMissiles(
  catalogue: ShipCatalogue,
  masses: ReadonlyMap<string, number>,
  radii: ReadonlyMap<string, number>,
): EmittedShips {
  return {
    path: MISSILES_PATH,
    bytes: Buffer.from(
      canonicalJson(compileMissiles(catalogue, masses, radii)),
      "utf8",
    ),
  };
}

/**
 * Serialise the missiles' octrees and collision radii in the format of
 * `ships-hulls.json`, in `MISSILE_SHIP_KEYS` order.
 */
export function emitMissileHulls(
  catalogue: ShipCatalogue,
  models: Readonly<Record<string, ParsedMesh>>,
): EmittedShips {
  return emitShipHulls(
    catalogue,
    models,
    MISSILE_SHIP_KEYS,
    MISSILE_HULLS_PATH,
  );
}
