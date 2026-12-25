// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC ship record (DATA-10, DATA-11 stage 1, DATA-13).
 *
 * One record per compiled NPC model, taken from `shipdata.plist` with
 * `like_ship` resolved: the roles (every authored token, probability suffixes
 * kept), the AI name, the scan class, the authored model and the URL of the
 * GLB the client fetches on demand. DATA-11 completes in Phase 10: the record
 * also carries the ship's mass, computed at build time from the hull octree as
 * Oolite computes it (see `tools/oolite-ingest/convert/ship-mass.ts`), and its
 * collision radius, the distance of the farthest hull vertex from the model
 * origin (WORLD-15, `tools/oolite-ingest/convert/ship-radius.ts`). Phase 13
 * adds the minimum of DATA-15 that a hit target, a firing NPC and the ident
 * message consume: the display name, max energy, energy recharge rate, forward
 * weapon and forward weapon position (CBT-07). Phase 14 adds the four flight
 * constants the NPC flight model reads (AI-01): maximum speed, roll and pitch
 * rate, and thrust. Phase 15 adds the rest of DATA-14: the aft, port and
 * starboard weapon types and positions beside the forward pair, `likely_cargo`
 * and `max_cargo`, `fragment_chance` and `explosion_type`. Phase 16 adds the
 * hull's bounding box (D16-23), the box the debris rule samples for pods and
 * plates. Quick 261119-i9g adds `laserColor`, the colour of the ship's laser shots.
 * Plan 21-05 (DATA-17) adds the role fields: bounty, auto-AI and auto-weapons,
 * scoop, fuel injection, fuel, scoop position, `countsAsKill`, escorts and
 * escort roles, and the missile counts (data only). Plan 22-05 (WORLD-08) adds
 * `hyperspaceMotor`, read by the system populator. Plan 23-37 adds
 * `weaponFacings` and `turretCount`, the two hull facts Oolite's
 * `ShipThreatAssessment` reads that no other field holds. Plan 34-12 (DATA-19)
 * adds `hasEcm`, `missileLaunchPosition` and `exhaust` (data only). No other
 * combat or flight stat is compiled here, and the strict object rejects any
 * extra field.
 *
 * `glb` is a locator, not inert-world data: it is never copied from the plist
 * but derived from the model by the one naming rule, and both it and `model`
 * are pattern-checked because they become fetch paths (T-09-16).
 */

import { z } from "zod";

import { NPC_GLB_PATH_PATTERN } from "../npc-glb-path.js";
import { ExhaustPlumeSchema, MAX_EXHAUST_PLUMES } from "./exhaust.js";

/**
 * The domains the sim's `statsFor` accepts (`src/sim/npc/stats.ts`, limits
 * `MAX_STEER_RATE` and `MAX_ENTITY_MAGNITUDE` in `src/sim/world/limits.ts`). Content
 * never imports the sim, so the bounds are restated here and a test pins them
 * equal to the sim's constants. A compiled value above them would be replaced
 * at run time by Oolite's stock defaults with no diagnostic, so the build
 * refuses it instead. `maxFlightSpeed` stays non-negative, not positive: Oolite
 * authors hulls with speed 0 (buoys).
 */
export const MAX_FLIGHT_RATE_BOUND = 1e3;
export const MAX_FLIGHT_MAGNITUDE_BOUND = 1e12;

/** The largest record `bounty`, equal to the sim's `MAX_BOUNTY` (pinned by a test). */
export const MAX_RECORD_BOUNTY = 65535;

/**
 * The record bounds of `heat_insulation` (DATA-10, plan 27-07). The entity
 * owns its own bounds, `MIN_HEAT_INSULATION` and `MAX_HEAT_INSULATION` in
 * `src/sim/world/limits.ts` (plan 27-02), and refuses a `SpawnInit` value
 * outside them. Content never imports the sim, so the bounds are restated here
 * and a test pins them equal, as `MAX_RECORD_BOUNTY` is pinned to `MAX_BOUNTY`:
 * a compiled record can then never be refused at spawn. Oolite reads any float;
 * no stock record comes near either bound.
 */
export const MIN_RECORD_HEAT_INSULATION = 0.125;
export const MAX_RECORD_HEAT_INSULATION = 1e7;

/** Defensive bound on `missileLaunchPosition`, in metres, not an Oolite rule. */
export const MAX_LAUNCH_POSITION_MAGNITUDE = 1e3;

/**
 * The most `escort_roles` entries a record may author. This is a defensive
 * input bound of this schema, not an Oolite rule: Oolite leaves the list
 * length unbounded. The number happens to equal `MAX_ESCORTS` (16,
 * `ShipEntity.h:76`), but that constant caps a different thing, the escorts
 * placed: `setUpMixedEscorts` stops at 16 escorts inside the loop
 * (`ShipEntity.m:1647`, `:1664`), so an entry that yields no escort takes no
 * slot and a longer list is still read. The longest stock list has 4 entries
 * (the Boa), so this bound never refuses stock data. The placement cap of 16
 * escorts is gameplay and belongs to the Phase 22 populator, not to this
 * schema.
 */
export const MAX_ESCORT_ROLE_ENTRIES = 16;

/**
 * The most `ball_turret` subentities a record may count. Like
 * `MAX_ESCORT_ROLE_ENTRIES`, this is a defensive input bound of this schema,
 * not an Oolite rule: Oolite leaves the subentity list unbounded. No stock NPC
 * hull declares a turret, so the bound never refuses stock data.
 */
export const MAX_TURRET_COUNT = 64;

/** The longest escort role name accepted (the role-categories bound). */
export const MAX_ESCORT_ROLE_LENGTH = 64;

/**
 * An escort role as authored: empty (the Boa's spare wandering escorts), or a
 * role token of letters, digits, `_` and `-` with an optional `+`, the
 * role-categories `ROLE_PATTERN`.
 */
export const ESCORT_ROLE_PATTERN = /^(?:[A-Za-z0-9][A-Za-z0-9_-]*\+?)?$/;

export { NPC_GLB_PATH_PATTERN };

const WEAPON_KEY = z.enum([
  "EQ_WEAPON_NONE",
  "EQ_WEAPON_PULSE_LASER",
  "EQ_WEAPON_BEAM_LASER",
  "EQ_WEAPON_MINING_LASER",
  "EQ_WEAPON_MILITARY_LASER",
]);

const POSITION = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
]);

const LAUNCH_COORDINATE = z
  .number()
  .min(-MAX_LAUNCH_POSITION_MAGNITUDE)
  .max(MAX_LAUNCH_POSITION_MAGNITUDE);

export const NpcShipSchema = z.strictObject({
  key: z.string().min(1),
  roles: z.array(z.string().min(1)).min(1),
  aiType: z.string().min(1),
  scanClass: z.string().regex(/^CLASS_[A-Z_]+$/),
  // A hyphen is allowed inside the name (`oolite_boa-mk2.dat`, plan 21-05);
  // the pattern stays anchored and nothing else about the shape loosens.
  model: z.string().regex(/^oolite_[a-z0-9_-]+\.dat$/),
  glb: z.string().regex(NPC_GLB_PATH_PATTERN),
  // Oolite's float32 mass; `z.number()` already rejects NaN and Infinity, so
  // `positive()` leaves a finite number above zero; the upper bound keeps the
  // alloy count, which grows as the fourth root of the mass, finite and small
  // (T-16-31: a tampered catalogue must not stall a kill).
  mass: z.number().positive().max(MAX_FLIGHT_MAGNITUDE_BOUND),
  // Oolite's float32 collision radius of the hull, in metres (WORLD-15), computed
  // at build time by `tools/oolite-ingest/convert/ship-radius.ts`; the populator
  // spawns the ship with it.
  radius: z.number().positive(),
  // Oolite's `displayName` for the ship: the authored `display_name`, else the
  // `name` (ShipEntity.m:391-395). The ident lock message names the ship with
  // it ("Ident system locked onto [target].", descriptions.plist:527).
  name: z.string().min(1),
  // Oolite's `maxEnergy` (`max_energy`, default 200, ShipEntity.m:285-290) and
  // `energy_recharge_rate` (default 1.0): a hit drains the target's energy
  // (CBT-07). Finite and non-negative; `z.number()` already rejects NaN and
  // Infinity.
  maxEnergy: z.number().nonnegative(),
  energyRechargeRate: z.number().nonnegative(),
  // The forward weapon's equipment key (`forward_weapon_type`, default
  // EQ_WEAPON_NONE, ShipEntity.m:300). Closed: a build-time converter maps the
  // plist's WEAPON_* names and fails on any other value. Every facing's type is
  // read only when its `weapon_facings` bit is set (ShipEntity.m:298-306).
  forwardWeapon: WEAPON_KEY,
  // `weapon_position_forward` in Oolite's frame (default 0 0 0,
  // ShipEntity.m:1797-1817), float32 per component: where the NPC's beam starts.
  forwardWeaponPosition: POSITION,
  // The aft, port and starboard types (`aft_weapon_type` and so on, default
  // EQ_WEAPON_NONE, ShipEntity.m:302-306) and positions
  // (`weapon_position_aft`, `_port`, `_starboard`, ShipEntity.m:479-481).
  aftWeapon: WEAPON_KEY,
  aftWeaponPosition: POSITION,
  portWeapon: WEAPON_KEY,
  portWeaponPosition: POSITION,
  starboardWeapon: WEAPON_KEY,
  starboardWeaponPosition: POSITION,
  // `weapon_facings` (plan 23-37): Oolite reads it with `oo_intForKey`, default
  // `VALID_WEAPON_FACINGS` (15), and masks it with 15 (ShipEntity.m:298; the
  // bits forward 1, aft 2, port 4, starboard 8, OOTypes.h:196-206). The four
  // weapon types above are already gated by it; the record keeps the mask for
  // `ShipThreatAssessment` (OOJSShip.m:3797-3916, ported by plan 23-38), which
  // reads each facing's weapon only when its bit is set.
  weaponFacings: z.number().int().min(0).max(15),
  // The number of subentities declared with `type = ball_turret`
  // (OOShipRegistry.m:1419, :1450), which is what Oolite's `turretCount` counts
  // (ShipEntity.m:6076-6087). Read by `ShipThreatAssessment`
  // (OOJSShip.m:3797-3916, plan 23-38). Every stock NPC hull compiles 0.
  turretCount: z.number().int().min(0).max(MAX_TURRET_COUNT),
  // The flight constants of the NPC flight model (AI-01, the minimum of
  // DATA-15), float32, in Oolite's units. Finite and non-negative; `z.number()`
  // already rejects NaN and Infinity.
  //
  // `max_flight_speed`, default 160 for a non-station (ShipEntity.m:263-264).
  maxFlightSpeed: z.number().nonnegative().max(MAX_FLIGHT_MAGNITUDE_BOUND),
  // `max_flight_roll`, default 2.0 (ShipEntity.m:265).
  maxFlightRoll: z.number().nonnegative().max(MAX_FLIGHT_RATE_BOUND),
  // `max_flight_pitch`, default 1.0 (ShipEntity.m:266).
  maxFlightPitch: z.number().nonnegative().max(MAX_FLIGHT_RATE_BOUND),
  // `thrust`, default 15.0 (ShipEntity.m:270).
  thrust: z.number().nonnegative().max(MAX_FLIGHT_MAGNITUDE_BOUND),
  // `likely_cargo` (ShipEntity.m:566) and `max_cargo` (ShipEntity.m:378), both
  // read with `oo_unsignedIntForKey`, default 0: the inputs of the cargo capsule
  // count chosen at spawn (Phase 15, D-06) and read again at explosion time.
  likelyCargo: z.number().int().nonnegative(),
  maxCargo: z.number().int().nonnegative(),
  // `fragment_chance` (default 0.9, ShipEntity.m:372): the probability, as a
  // float32 like Oolite's `float` parameter (OOCollectionExtractors.h:152). Oolite
  // rolls it once at ship setup into `canFragment`; the record keeps the
  // probability and Phase 16 decides when to roll.
  fragmentChance: z.number().min(0).max(1),
  // `explosion_type` (ShipEntity.m:491): the authored list of explosion effect
  // names, or null when the key is absent. Oolite's default is nil, which
  // `becomeExplosion` treats differently from an empty array, so null is never
  // folded into [].
  explosionType: z.array(z.string().min(1)).nullable(),
  // `laser_color` as float32 RGB, or null when the key is absent (Oolite's nil,
  // `default_laser_color`, ShipEntity.m:421-427). With a colour, every shot the
  // ship fires takes it; with null the weapon_info colour applies
  // (ShipEntity.m:6469-6474). The build compiles OOColor's named colours only
  // (see `laserColorExtra`). The app maps it to the shot colour; the sim never
  // reads it. Each channel is bounded to [0, 1] so a tampered catalogue cannot
  // reach the vertex buffer (T-261119-i9g-02).
  laserColor: z
    .tuple([
      z.number().min(0).max(1),
      z.number().min(0).max(1),
      z.number().min(0).max(1),
    ])
    .nullable(),
  // The hull's bounding box in Oolite's model axes (D16-23): the float32
  // extremes of the vendored `.dat` vertices, as Oolite's drawable box
  // (OOEntityWithDrawable.m:55). `releaseCargoPodsDebris` and the plate loop
  // place each piece at `min + randf() * (max - min)` per axis
  // (OOVector.m:107-113); the sim converts it with `toWegoliteLocal` (D16-18).
  // Finite, closed, and `min <= max` on every axis (T-16-16).
  boundingBox: z
    .strictObject({ min: POSITION, max: POSITION })
    .refine(
      (box) =>
        box.min[0] <= box.max[0] &&
        box.min[1] <= box.max[1] &&
        box.min[2] <= box.max[2],
      { message: "boundingBox min must not exceed max on any axis" },
    ),
  // DATA-17 (plan 21-05): the fields the milestone's roles need, at Oolite's
  // defaults or authored values. Every fuzzy boolean is a float32 probability in
  // 0..1 (rolled per ship at spawn, never at compile time).
  //
  // `bounty` (default 0, ShipEntity.m:559). Oolite holds an unsigned int; the
  // record is bounded by the entity field's own limit (`MAX_BOUNTY`, 65535, in
  // `src/sim/world/limits.ts`; content never imports the sim, so the bound is
  // restated here and a test pins it equal), so a compiled record can never be
  // refused at spawn. The stock catalogue's largest bounty is 250.
  bounty: z.number().int().min(0).max(MAX_RECORD_BOUNTY),
  // `auto_ai` (default yes, ShipEntity.m:6915) and `auto_weapons` (default no,
  // ShipEntity.m:6925).
  autoAi: z.number().min(0).max(1),
  autoWeapons: z.number().min(0).max(1),
  // `has_scoop` (ShipEntity.m:338) and `has_fuel_injection` (ShipEntity.m:361),
  // both default no.
  hasScoop: z.number().min(0).max(1),
  hasFuelInjection: z.number().min(0).max(1),
  // `hyperspace_motor` (`oo_boolForKey` default YES, ShipEntity.m:382; a no
  // sets the spin time to -1, so the ship has no hyperspace motor). The system
  // populator reads it as `hasHyperspaceMotor` to choose an independent
  // pirate's weapon level, 1.75 or 1.3 (`oolite-populator.js:1714`, Phase 22).
  // A plain boolean, not a fuzzy probability: Oolite reads it with
  // `oo_boolForKey`, never `oo_fuzzyBooleanForKey`.
  hyperspaceMotor: z.boolean(),
  // `fuel` (default 0, an unsigned short, ShipEntity.m:555).
  fuel: z.number().int().min(0).max(65535),
  // `scoop_position` (default 0 0 0, ShipEntity.m:1801), float32 per component.
  scoopPosition: POSITION,
  // `aft_eject_position`, float32 per component; absent when the ship authors
  // none, and then a pod leaves from behind the bounding box
  // (ShipEntity.m:10929-10936).
  aftEjectPosition: POSITION.exactOptional(),
  // `counts_as_kill` (default true, ShipEntity.m:1529).
  countsAsKill: z.boolean(),
  // `escorts` (default 0, at most `MAX_ESCORTS`, 16: ShipEntity.m:680).
  escorts: z.number().int().min(0).max(16),
  // `escort_roles` (ShipEntity.m:1543, :1621): the authored list, or null for
  // Oolite's nil, at most `MAX_ESCORT_ROLE_ENTRIES` long. `min` may be
  // negative; `role` may be the empty string (the Boa authors one for its spare
  // wandering escorts) and is otherwise a bounded role token.
  escortRoles: z
    .array(
      z.strictObject({
        min: z.number().int().min(-128).max(127),
        max: z.number().int().min(-128).max(127),
        role: z.string().max(MAX_ESCORT_ROLE_LENGTH).regex(ESCORT_ROLE_PATTERN),
      }),
    )
    .max(MAX_ESCORT_ROLE_ENTRIES)
    .nullable(),
  // `missiles` and `max_missiles` (ShipEntity.m:313-328), DATA ONLY: no spawn
  // path reads them in v2.4, every NPC launches with none (FIDELITY E-194,
  // `tests/guards/npc-missiles-tripwire.test.ts`, CBT-19 in Phase 23).
  missiles: z.number().int().min(0).max(32),
  maxMissiles: z.number().int().min(0).max(32),
  // `has_escape_pod` (DATA-10, plan 27-07), DATA ONLY until Phase 32: a fuzzy
  // probability in 0..1, default no. Oolite reads it twice, as a fuzzy boolean
  // at setup (ShipEntity.m:340-341, the fitting roll Phase 32 makes through the
  // stateless `podfit` purpose) and as an unsigned pod count at launch
  // (ShipEntity.m:10821); every value in 0..1 gives a count of 0 or 1, so the
  // passenger count is 0 (FIDELITY E-195).
  hasEscapePod: z.number().min(0).max(1),
  // `heat_insulation` (DATA-10, plan 27-07), DATA ONLY: a float32 (Oolite's
  // GLfloat), default 1.0 (ShipEntity.m:697; 2.0 only with a heat shield,
  // which no roster ship has), bounded as the entity is (FIDELITY E-196). Every
  // record holds 1, so nothing reads it: the entity's writers are the
  // courier's 6 and the sun-skimmer's `1000 / maxFlightSpeed + 1` (plan 30-08),
  // and the two inheritance writers are not coming (FIDELITY E-426).
  heatInsulation: z
    .number()
    .min(MIN_RECORD_HEAT_INSULATION)
    .max(MAX_RECORD_HEAT_INSULATION),
  // `has_ecm` (DATA-19, plan 34-12), DATA ONLY until Phase 38: a fuzzy
  // probability in 0..1, default no. Oolite rolls it once at setup and fits an
  // `EQ_ECM` (ShipEntity.m:336-337).
  hasEcm: z.number().min(0).max(1),
  // `missile_launch_position` (DATA-19, plan 34-12), DATA ONLY until Phase 38:
  // where a launched missile starts, in Oolite's frame, float32 per component
  // (ShipEntity.m:10534-10556). Every record authors one, and the build refuses
  // a missing one and, as this schema does, the one Oolite calls illegal: on
  // the hull's axis and not ahead of its origin (ShipEntity.m:10548-10554).
  missileLaunchPosition: z
    .tuple([LAUNCH_COORDINATE, LAUNCH_COORDINATE, LAUNCH_COORDINATE])
    .refine(([x, y, z]) => x !== 0 || y !== 0 || z > 0, {
      message: "on the hull's axis and not ahead of its origin",
    }),
  // `exhaust` (DATA-19, plan 34-12), DATA ONLY until Phase 41 draws the plumes:
  // position and scale of each, in the authored order
  // (OOExhaustPlumeEntity.m:69-92).
  exhaust: z.array(ExhaustPlumeSchema).min(1).max(MAX_EXHAUST_PLUMES),
});

export const NpcShipCatalogueSchema = z.array(NpcShipSchema).min(1);

export type NpcShip = z.infer<typeof NpcShipSchema>;
export type NpcShipCatalogue = z.infer<typeof NpcShipCatalogueSchema>;
