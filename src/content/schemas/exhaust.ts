// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * One exhaust plume of a ship or missile (DATA-19): `shipdata.plist` `exhaust`,
 * six numbers per plume, of which `OOExhaustPlumeEntity.m:69-83` reads the first
 * three as the position in the hull's frame and the last three as the scale.
 *
 * Oolite replaces a z scale outside 0.5 to 2.0 by 1.0 (`setScale:`,
 * `OOExhaustPlumeEntity.m:86-92`). No compiled record authors one, so the build
 * refuses it instead of storing a value the game would not use.
 *
 * DATA ONLY: Phase 41 draws the plumes.
 */

import { z } from "zod";

/** The most plumes a record may carry; the compiled ones author one to three. */
export const MAX_EXHAUST_PLUMES = 4;

/** Defensive bound on a plume's coordinates and widths, not an Oolite rule. */
export const EXHAUST_MAGNITUDE_BOUND = 1e3;

/** The z scales `setScale:` keeps. */
export const MIN_EXHAUST_SCALE_Z = 0.5;
export const MAX_EXHAUST_SCALE_Z = 2;

// `z.number()` already rejects NaN and Infinity.
const COORDINATE = z
  .number()
  .min(-EXHAUST_MAGNITUDE_BOUND)
  .max(EXHAUST_MAGNITUDE_BOUND);
const WIDTH = z.number().nonnegative().max(EXHAUST_MAGNITUDE_BOUND);

export const ExhaustPlumeSchema = z.strictObject({
  position: z.tuple([COORDINATE, COORDINATE, COORDINATE]),
  scale: z.tuple([
    WIDTH,
    WIDTH,
    z.number().min(MIN_EXHAUST_SCALE_Z).max(MAX_EXHAUST_SCALE_Z),
  ]),
});

export type ExhaustPlume = z.infer<typeof ExhaustPlumeSchema>;
