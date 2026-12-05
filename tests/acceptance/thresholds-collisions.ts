// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The thresholds of the collisions-on 20-seed acceptance variant (Phase 23.1
 * D-26, owner approval 2026-12-04; `npm run test:acceptance:collisions`).
 *
 * Committed before the variant's first run and never edited after it, with
 * the discipline of `./thresholds.ts`: a breach of the variant becomes a todo
 * for the model consensus, never a change to this file. A change after the
 * first run needs a new commit carrying the owner's approval.
 *
 * Every frozen value is re-exported from `./thresholds.ts` unchanged (imported,
 * never restated), so the variant measures by exactly the frozen numbers and
 * definitions. The variant adds two firm values of its own, both fixed before
 * the first run (R1-L11) and never tuned to a result:
 *
 * - `MAX_FLYER_DEATHS`: the number of the 12 flyers the collision stage may
 *   destroy in one seed. A destroyed flyer ends the seed: it is reported as a
 *   breach `flyer N destroyed at tick T`, never as a thrown error.
 * - `ACCEPTED_COLLISION_CROSSINGS`: the accepted hull-crossing episodes of the
 *   variant (the same entry shape and matching rule as
 *   `ACCEPTED_HULL_CROSSINGS`). Empty.
 */

import type { AcceptedHullCrossing } from "./accepted-crossings.js";

export * from "./thresholds.js";

/** The flyers the collision stage may destroy in one seed. */
export const MAX_FLYER_DEATHS = 0;

/** The accepted hull-crossing episodes of the variant (none). */
export const ACCEPTED_COLLISION_CROSSINGS: readonly AcceptedHullCrossing[] =
  Object.freeze([]);
