// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The forked streams of the repopulator (Phase 26, WORLD-19).
 *
 * Oolite's `systemWillRepopulate` (`oolite-populator.js:1027-1307`) draws
 * every gate, sub-branch, launch-place and builder draw from the one global
 * `Math.random` sequence, so a cut gate (the medium and heavy hunters, the
 * Thargoids, the assassins, the shuttle) or a launch-place selector that
 * chooses nothing in Wegolite would shift every later draw. The port follows
 * the initial population's rule (Phase 22 A8, `streams.ts`; the Key
 * Decisions row "Initial population port (WORLD-08, Phase 22)") and keys every
 * draw by where it is taken, with no state kept between rolls:
 *
 * - `gateDraw(worldSeed, roll, gate, slot)`: slot 0 is the gate's Bernoulli
 *   draw, slot 1 its sub-branch draw: the first value of
 *   `createRngState(mix32(mix32(gateSeed, GATE_DRAW_TAG), slot))`;
 * - `repopDraws(worldSeed, roll, gate)`: the group draws of the builder the
 *   gate calls, one stream per population tag, from
 *   `mix32(gateSeed, POPULATION_TAG_CODES[tag])`;
 * - `repopStream(worldSeed, roll, gate, tag)`: one of those streams on its
 *   own, for the spawn's placement sites, which the builder never draws from;
 *
 * with `gateSeed = mix32(forkSeed(worldSeed, roll, "repop"), gate + 1)`,
 * `roll` the populator clock's roll counter and `gate` the gate's ordinal in
 * `REPOPULATOR_GATES`. Purpose "repop" (code 8) is apart from the initial
 * population's "pop" (code 10), and `GATE_DRAW_TAG` (0) is no population tag
 * (their codes start at 1 and are append-only), so no repopulation stream is
 * an initial-population stream and adding or cutting a gate moves no other
 * gate's draws.
 *
 * The draws are therefore statistically equal to Oolite's, not draw-identical
 * (FIDELITY E-388): the replay feeds the recorded draws through the same
 * interfaces and is exact. The draws Oolite's launch-place selectors take are
 * not taken at all: with one station and one planet they choose nothing.
 *
 * Changing a code, the salt or the derivation re-rolls every repopulation;
 * `tests/sim/world/population/repop-streams.test.ts` pins literal vectors.
 * The module is pure: no clock, no platform randomness, no `Math.random`.
 */

import { createRngState, forkSeed, mix32, rngNext } from "../../rng.js";
import type { RngState } from "../../rng.js";
import {
  POPULATION_TAG_CODES,
  type PopulationDraws,
  type PopulationTag,
} from "./streams.js";

/** The number of gates of `systemWillRepopulate` (15 in, 14 out, 1 shuttle). */
export const REPOP_GATE_COUNT = 30;

/** A gate's draw slots: its Bernoulli draw, then its sub-branch draw. */
export const REPOP_SLOT_GATE = 0;
export const REPOP_SLOT_BRANCH = 1;

/** The salt of the gate draws under a gate's seed; no population tag is 0. */
const GATE_DRAW_TAG = 0;

const U32_RANGE = 4_294_967_296;
const MAX_UINT32 = 0xffffffff;

function requireIndex(name: string, value: number, max: number): void {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(
      `${name} must be an integer in [0, ${String(max)}], got ${String(value)}`,
    );
  }
}

/** The seed of one gate of one roll; throws on a bad roll or gate. */
function gateSeedOf(worldSeed: number, roll: number, gate: number): number {
  requireIndex("gate", gate, MAX_UINT32 - 1);
  // forkSeed checks the world seed and the roll (an unsigned 32-bit id).
  return mix32(forkSeed(worldSeed, roll, "repop"), gate + 1);
}

/**
 * The draw of slot `slot` of gate `gate` in roll `roll`, in `[0, 1)`.
 * Stateless: the same arguments always give the same draw.
 */
export function gateDraw(
  worldSeed: number,
  roll: number,
  gate: number,
  slot: number,
): number {
  requireIndex("slot", slot, MAX_UINT32);
  const seed = mix32(
    mix32(gateSeedOf(worldSeed, roll, gate), GATE_DRAW_TAG),
    slot,
  );
  return rngNext(createRngState(seed));
}

/** The stream of one tag under a gate's seed; throws on an unknown tag. */
function tagStream(gateSeed: number, tag: PopulationTag): RngState {
  if (!Object.hasOwn(POPULATION_TAG_CODES, tag)) {
    throw new RangeError(`tag must be a known PopulationTag, got ${tag}`);
  }
  return createRngState(mix32(gateSeed, POPULATION_TAG_CODES[tag]));
}

/**
 * The stream of tag `tag` of gate `gate` in roll `roll`, from its start: the
 * spawn's source for the placement tags (`location`, `scatter`, `orient`,
 * `cargo`) of a repopulated group.
 */
export function repopStream(
  worldSeed: number,
  roll: number,
  gate: number,
  tag: PopulationTag,
): RngState {
  return tagStream(gateSeedOf(worldSeed, roll, gate), tag);
}

/**
 * The group draws of the builder gate `gate` calls in roll `roll`: every tag
 * has its own stream, created on first use, so one site's draws never shift
 * another's. A station launch rebuilds the same group later from the same
 * arguments. An unknown tag throws a `RangeError` naming it.
 */
export function repopDraws(
  worldSeed: number,
  roll: number,
  gate: number,
): PopulationDraws {
  const gateSeed = gateSeedOf(worldSeed, roll, gate);
  const streams = new Map<PopulationTag, RngState>();
  const streamOf = (tag: PopulationTag): RngState => {
    let state = streams.get(tag);
    if (state === undefined) {
      state = tagStream(gateSeed, tag);
      streams.set(tag, state);
    }
    return state;
  };
  return {
    next: (tag) => rngNext(streamOf(tag)),
    nextU32: (tag) => rngNext(streamOf(tag)) * U32_RANGE,
  };
}
