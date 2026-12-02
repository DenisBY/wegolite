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
