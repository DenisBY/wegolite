// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * What a hardened missile does when an E.C.M. pulse reaches it (Phase 35,
 * CBT-22, plan 35-12): `_ecmProofMissileResponse` (`oolite-missileAI.js:88-105`,
 * pin 7437f22).
 *
 * Oolite draws anew for each pulse. Here the draw is a stateless fork of the
 * world seed, so no stored stream moves. The missile's id alone would give every
 * pulse the same answer: the tick tells the pulses of one blast apart, the
 * source those of two blasts in one step.
 */

import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import type { EntityId } from "./ids.js";
import type { EcmAnswer } from "./view.js";

/** The chance of any effect, "10% chance per pulse" (`:90`). */
const EFFECT_CHANCE = 0.1;

/** The share of the effects that is a detonation (`:92`). */
const DETONATION_SHARE = 0.5;

/** The hardened `missile`'s answer to the pulse that `source` sends in `tick`. */
export function ecmProofAnswer(
  worldSeed: number,
  missile: EntityId,
  tick: number,
  source: EntityId,
): EcmAnswer {
  const state = createRngState(
    mix32(mix32(forkSeed(worldSeed, missile, "ecmproof"), tick), source),
  );
  if (rngNext(state) >= EFFECT_CHANCE) return "none";
  return rngNext(state) < DETONATION_SHARE ? "detonate" : "destroy";
}
