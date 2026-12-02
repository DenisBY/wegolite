// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC fuel-injector oracle fixture contract (Phase 23, plan 23-27, CBT-20)
 * as a strict zod schema: one `applyThrust:` call (`ShipEntity.m:5808-5854`)
 * with its `canBurn` clamp, the speed ramp (`increase_flight_speed:` and
 * `decrease_flight_speed:`, 7405-7429) and the fuel burn.
 *
 * This file imports `zod` and nothing else: the oracle tree never reads
 * Wegolite code (`tests/guards/oracle-independence.test.ts`). Oolite is read at
 * the pin `7437f22`; every line number is a pin line number.
 *
 * Conventions:
 *
 * - Oolite's frame and units (metres, seconds). A case starts at the origin
 *   with the identity orientation, so `distance` is the length `moveForward:`
 *   (5843) moved the ship.
 * - Speeds are float64: the reference runs in its `f64` mode, as the port
 *   does (`../reference/vec.ts`). The accumulator is a GLfloat and float32 in
 *   both (every write is `Math.fround`), so it compares exactly; `fuel` is an
 *   integer and compares exactly.
 * - `tolerance` is the absolute tolerance of `flightSpeed`, `desiredSpeed` and
 *   `distance`.
 * - `behaviour` is `TUMBLE` (5826-5827 returns before the ramp and the burn)
 *   or `OTHER` (any behaviour that flies).
 */

import { z } from "zod";

/** The pinned Oolite commit every line number refers to. */
export const INJECTOR_ORACLE_PIN = "7437f22";

/** The fixture file's format tag. */
export const INJECTOR_ORACLE_FORMAT = "wegolite-npc-injector-oracle/1";

/** A zod 4 number is finite (it refuses NaN and the infinities). */
const finite = z.number();

/** A float32 value: `Math.fround(x) === x` (a GLfloat store). */
const float32 = z.number().refine((value) => Math.fround(value) === value, {
  message: "the accumulator is a float32 value (Math.fround(x) === x)",
});

export const InjectorCaseInput = z.strictObject({
  hasFuelInjection: z.boolean(),
  /** `fuel` (`OOFuelQuantity`, uint16). */
  fuel: z.number().int().min(0).max(65535),
  /** `fuel_accumulator`, a float32 value in 0..1. */
  accumulator: float32.refine((value) => value >= 0 && value <= 1),
  maxFlightSpeed: finite.positive(),
  thrust: finite.positive(),
  flightSpeed: finite.min(0),
  desiredSpeed: finite.min(0),
  dt: finite.positive(),
  behaviour: z.enum(["TUMBLE", "OTHER"]),
});
export type InjectorCaseInput = z.infer<typeof InjectorCaseInput>;

export const InjectorCaseExpected = z.strictObject({
  flightSpeed: finite.min(0),
  /** The clamp of 5829-5831 is written back. */
  desiredSpeed: finite.min(0),
  fuel: z.number().int().min(0).max(65535),
  accumulator: float32.refine((value) => value >= 0 && value <= 1),
  distance: finite.min(0),
});
export type InjectorCaseExpected = z.infer<typeof InjectorCaseExpected>;

export const InjectorCase = z.strictObject({
  id: z.string().regex(/^thrust-[a-z0-9-]+$/),
  /** The pin lines this case exercises (`ShipEntity.m:NNNN-NNNN`). */
  oolite: z
    .array(z.string().regex(/^src\/Core\/Entities\/ShipEntity\.[mh]:\d+-\d+$/))
    .min(1),
  input: InjectorCaseInput,
  expected: InjectorCaseExpected,
});
export type InjectorCase = z.infer<typeof InjectorCase>;

export const ThrustFixture = z.strictObject({
  format: z.literal(INJECTOR_ORACLE_FORMAT),
  pin: z.literal(INJECTOR_ORACLE_PIN),
  tolerance: finite.min(0),
  cases: z.array(InjectorCase).min(1),
});
export type ThrustFixture = z.infer<typeof ThrustFixture>;

// ---------------------------------------------------------------------------
// the behaviour sites (plan 23-09): `fixtures/sites.json`

/** The sites fixture's format tag. */
export const SITES_ORACLE_FORMAT = "wegolite-npc-injector-sites/1";

/**
 * The input every site case shares. The steered ship sits at the origin; its
 * primary target is a ship `range` metres away (the centre distance minus both
 * radii) flying at `targetSpeed`. `desiredSpeed` is the ship's desired speed
 * before the update and `flightSpeed` its speed.
 */
const SiteCommon = {
  hasFuelInjection: z.boolean(),
  /** `fuel` (`OOFuelQuantity`, uint16). */
  fuel: z.number().int().min(0).max(65535),
  maxFlightSpeed: finite.positive(),
  flightSpeed: finite.min(0),
  desiredSpeed: finite.min(0),
  range: finite.positive(),
  targetSpeed: finite.min(0),
} as const;

/** `weaponRange` (`ShipEntity.m:6451-6464`): none, pulse or mining, beam, military. */
const WeaponRange = z.union([
  z.literal(0),
  z.literal(12500),
  z.literal(15000),
  z.literal(30000),
]);
export type WeaponRange = z.infer<typeof WeaponRange>;

/** `randf()` draws in call order. */
const Draws = z.array(finite.min(0).lt(1));

export const SiteCaseInput = z.discriminatedUnion("site", [
  /** `behaviour_flee_target:` (4840-4901). */
  z.strictObject({
    site: z.literal("flee"),
    ...SiteCommon,
    desiredRange: finite.min(0),
  }),
  /**
   * `behaviour_attack_fly_from_target:` (4733-4799). The ship's last
   * `success_factor` is 0, so the target is "not getting away fast enough"
   * (4747: `frustration += delta_t / 4.0`), and its accuracy is below
   * `COMBAT_AI_ISNT_AWFUL`, so `setEvasiveJink:` draws nothing (8980-8983)
   * and the dodge of 4790-4797 is off.
   */
  z.strictObject({
    site: z.literal("flyFrom"),
    ...SiteCommon,
    weaponRange: WeaponRange,
    frustration: finite.min(0),
    draws: Draws,
  }),
  /** `behaviour_attack_break_off_target:` (3886-3942). */
  z.strictObject({
    site: z.literal("breakOff"),
    ...SiteCommon,
    accuracy: finite,
    frustration: finite.min(0),
  }),
  /** `behaviour_evasive_action:` (3996-4036). */
  z.strictObject({
    site: z.literal("evasive"),
    ...SiteCommon,
  }),
  /** `behaviour_attack_sniper:` (4397-4459). */
  z.strictObject({
    site: z.literal("sniper"),
    ...SiteCommon,
    weaponRange: WeaponRange,
    /** `[target weaponRange]` (4419). */
    targetWeaponRange: WeaponRange,
  }),
  /**
   * `behaviour_fly_to_target_six:` (4461-4580). `distance` is
   * `rangeToDestination` before the update; `universalId` is the ship's id,
   * read by the standstill test of 4522.
   */
  z.strictObject({
    site: z.literal("flyToTargetSix"),
    ...SiteCommon,
    weaponRange: WeaponRange,
    behaviour: z.enum(["SIX", "TWELVE"]),
    distance: finite.min(0),
    universalId: z.number().int().min(0),
  }),
  /**
   * `behaviour_attack_fly_to_target:` (4611-4731). `aspect` is
   * `approachAspectToPrimaryTarget`; `targetTargetsSelf` is
   * `[target primaryTarget] == self`.
   */
  z.strictObject({
    site: z.literal("flyToTarget"),
    ...SiteCommon,
    weaponRange: WeaponRange,
    /** `[target weaponRange]` (4647). */
    targetWeaponRange: WeaponRange,
    accuracy: finite,
    aspect: finite.min(-1).max(1),
    targetTargetsSelf: z.boolean(),
  }),
  /** `behaviour_intercept_target:` (3817-3826), the contrast: never injectors. */
  z.strictObject({
    site: z.literal("intercept"),
    ...SiteCommon,
    desiredRange: finite.min(0),
  }),
]);
export type SiteCaseInput = z.infer<typeof SiteCaseInput>;
export type SiteName = SiteCaseInput["site"];

/**
 * The desired speed the C writes. `exact`: the value after the update
 * (float64, within `tolerance`). `atMost`: an upper bound, for intercept, whose
 * `maxFlightSpeed x trackPrimaryTarget:` (3826) this oracle does not
 * transliterate; the bound is `maxFlightSpeed`, since the tracking factor is at
 * most 1.
 */
export const SiteCaseExpected = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("exact"), desiredSpeed: finite.min(0) }),
  z.strictObject({ kind: z.literal("atMost"), desiredSpeed: finite.min(0) }),
]);
export type SiteCaseExpected = z.infer<typeof SiteCaseExpected>;

export const SiteCase = z.strictObject({
  id: z.string().regex(/^site-[a-zA-Z6]+-[a-z0-9-]+$/),
  /** The pin lines this case exercises (`ShipEntity.m:NNNN-NNNN`). */
  oolite: z
    .array(z.string().regex(/^src\/Core\/Entities\/ShipEntity\.[mh]:\d+-\d+$/))
    .min(1),
  /** True when `canBurn` changes the desired speed the C writes (the same case without injectors writes another). */
  injectorSpeed: z.boolean(),
  input: SiteCaseInput,
  expected: SiteCaseExpected,
});
export type SiteCase = z.infer<typeof SiteCase>;

export const SitesFixture = z.strictObject({
  format: z.literal(SITES_ORACLE_FORMAT),
  pin: z.literal(INJECTOR_ORACLE_PIN),
  tolerance: finite.min(0),
  cases: z.array(SiteCase).min(1),
});
export type SitesFixture = z.infer<typeof SitesFixture>;
