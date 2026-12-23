// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile record (DATA-19, D-11): the standard and the hardened missile, in
 * a catalogue of their own and not among the NPC ships.
 *
 * Where the figures come from in Oolite:
 *
 * - flight and energy: `max_flight_speed`, `thrust`, `max_flight_pitch`,
 *   `max_flight_roll`, `max_energy` and `energy_recharge_rate` of the entry
 *   (`shipdata.plist:2053-2084`, `:2680-2721`);
 * - the warhead: `script_info` `oolite_missile_blastPower`, `_blastRadius` and
 *   `_blastShaping`, which the missile's script hands to `dealEnergyDamage`
 *   (`oolite-priorityai.js:5753-5768`), `_proximity`, the distance at which it
 *   detonates (`:3738-3744`), and `_range`, the distance after which it is out
 *   of fuel (`:2687-2695`);
 * - the E.C.M. answer: `explode` when the entry names no
 *   `oolite_missile_ecmResponse`, `hardened` for `_ecmProofMissileResponse`
 *   (`oolite-missileAI.js:88-105`, looked up at `oolite-priorityai.js:5671`);
 * - the equipment key: the entry's one `EQ_` role;
 * - mass and collision radius: computed at build time from the vendored `.dat`,
 *   as for the debris record;
 * - `exhaust` and `explosion_type`: as authored, see `./exhaust.ts` and
 *   `./ship-debris.ts`.
 *
 * `weapon_energy` (4500) is not compiled: the script above deals the damage,
 * and never reads it.
 *
 * Each key exists only with its own equipment key and answer. The strict
 * objects reject any extra field; `glb` and `model` become fetch paths, so both
 * are pattern-checked. Phase 35 is the first consumer.
 */

import { z } from "zod";

import { ExhaustPlumeSchema, MAX_EXHAUST_PLUMES } from "./exhaust.js";
import {
  MAX_FLIGHT_MAGNITUDE_BOUND,
  MAX_FLIGHT_RATE_BOUND,
  NPC_GLB_PATH_PATTERN,
} from "./ship-npc.js";

/** The equipment key and the E.C.M. answer that belong to each missile's key. */
export const MISSILE_IDENTITIES = {
  missile: { missileType: "EQ_MISSILE", ecmResponse: "explode" },
  "ecm-proof-missile": {
    missileType: "EQ_HARDENED_MISSILE",
    ecmResponse: "hardened",
  },
} as const;

export type MissileShipKey = keyof typeof MISSILE_IDENTITIES;

// `z.number()` already rejects NaN and Infinity.
const MAGNITUDE = z.number().positive().max(MAX_FLIGHT_MAGNITUDE_BOUND);
const RATE = z.number().nonnegative().max(MAX_FLIGHT_RATE_BOUND);

/** The fields both missiles share. */
const SHARED_FIELDS = {
  name: z.string().min(1),
  model: z.string().regex(/^oolite_[a-z0-9_-]+\.dat$/),
  glb: z.string().regex(NPC_GLB_PATH_PATTERN),
  mass: MAGNITUDE,
  radius: MAGNITUDE,
  scanClass: z.literal("CLASS_MISSILE"),
  maxFlightSpeed: MAGNITUDE,
  thrust: MAGNITUDE,
  maxFlightPitch: RATE,
  maxFlightRoll: RATE,
  maxEnergy: MAGNITUDE,
  energyRechargeRate: z.number().nonnegative().max(MAX_FLIGHT_MAGNITUDE_BOUND),
  blastPower: MAGNITUDE,
  blastRadius: MAGNITUDE,
  blastShaping: z.number().min(0).max(1),
  proximity: MAGNITUDE,
  range: MAGNITUDE,
  exhaust: z.array(ExhaustPlumeSchema).min(1).max(MAX_EXHAUST_PLUMES),
  explosionType: z.array(z.string().min(1)).nullable(),
};

const StandardMissileSchema = z.strictObject({
  key: z.literal("missile"),
  missileType: z.literal(MISSILE_IDENTITIES.missile.missileType),
  ecmResponse: z.literal(MISSILE_IDENTITIES.missile.ecmResponse),
  ...SHARED_FIELDS,
});

const HardenedMissileSchema = z.strictObject({
  key: z.literal("ecm-proof-missile"),
  missileType: z.literal(MISSILE_IDENTITIES["ecm-proof-missile"].missileType),
  ecmResponse: z.literal(MISSILE_IDENTITIES["ecm-proof-missile"].ecmResponse),
  ...SHARED_FIELDS,
});

export const MissileRecordSchema = z.discriminatedUnion("key", [
  StandardMissileSchema,
  HardenedMissileSchema,
]);

/** Exactly the two missiles, the standard one first. */
export const MissileCatalogueSchema = z.tuple([
  StandardMissileSchema,
  HardenedMissileSchema,
]);

export type MissileRecord = z.infer<typeof MissileRecordSchema>;
export type MissileCatalogue = z.infer<typeof MissileCatalogueSchema>;
