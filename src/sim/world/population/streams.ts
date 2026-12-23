// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The forked streams of the initial populator (Phase 22, WORLD-08, pitfall C4).
 *
 * Oolite's populator draws everything from one global `Math.random` stream, so
 * the whole population depends on how many draws every earlier entry took. The
 * port gives every entry, every group of an entry and every draw site of a
 * group a stream of its own, all stateless forks of the world seed:
 *
 * - `countDraws(worldSeed, ordinal)`: the entry's `count` stream, the three
 *   draws of its `randomise`: `createRngState(mix32(forkSeed(worldSeed,
 *   ordinal, "pop"), 0))`;
 * - `populationDraws(worldSeed, ordinal, groupIndex)`: one stream per tag,
 *   created on first use from `mix32(mix32(forkSeed(worldSeed, ordinal,
 *   "pop"), groupIndex + 1), POPULATION_TAG_CODES[tag])`.
 *
 * `ordinal` is the registration index of the entry in `POPULATOR_ENTRIES`, so
 * no stream depends on an entity id, on another entry's count or on the order
 * the groups are placed. The port is therefore statistically equal to Oolite,
 * not stream-equal; the replay tests feed the recorded draws through the same
 * {@link PopulationDraws} interface and are exact (assumption A8).
 *
 * The module is pure: no clock, no platform randomness, no `Math.random`.
 */

import { createRngState, forkSeed, mix32, rngNext } from "../../rng.js";
import type { RngState } from "../../rng.js";
import type { CountDraws } from "./plan.js";

/**
 * The tag codes of the group streams, by key. Append-only: a code is part of
 * the stream contract (changing one re-rolls every population) and a new tag
 * takes the next number. The compared tags are the draw sites the fixtures
 * record (`body`, `system`, `weapons`, `skill`, `pick`, `escort`, `accuracy`,
 * `injector`); `location`, `scatter`, `orient` and `cargo` are port-only sites
 * the fixtures do not compare, and `sunskim` (plan 26-09) decides a
 * sun-skimmer: a station launch's hull, which no initial population makes,
 * and, at the spawn, an arriving trader's insulation (plan 30-08), which the
 * fixtures do not record. `missiles` (the populator's `_setMissiles`,
 * `oolite-populator.js:2301-2319`) and `ecm` (the populator's own E.C.M.
 * award, `:1832`, `:1974`, `:2007`) are reserved for Phase 38 by plan 34-06
 * and nothing draws from them yet. The entry's `count` draws are not a group tag: they come from
 * {@link countDraws}.
 */
export const POPULATION_TAG_CODES = Object.freeze({
  body: 1,
  system: 2,
  weapons: 3,
  skill: 4,
  pick: 5,
  escort: 6,
  accuracy: 7,
  injector: 8,
  location: 9,
  scatter: 10,
  orient: 11,
  cargo: 12,
  sunskim: 13,
  missiles: 14,
  ecm: 15,
} as const);

export type PopulationTag = keyof typeof POPULATION_TAG_CODES;

/** The draws of one group, per site. */
export interface PopulationDraws {
  /** The next draw of the tag's stream, in `[0, 1)`. */
  next(tag: PopulationTag): number;
  /** The next draw as the unsigned 32-bit integer it was made from. */
  nextU32(tag: PopulationTag): number;
}

const U32_RANGE = 4_294_967_296;
const MAX_GROUP_INDEX = 0xfffffffe;

/**
 * The `count` stream of one entry: the three draws of its `randomise`, in
 * order, then any further draw.
 */
export function countDraws(worldSeed: number, ordinal: number): () => number {
  const state = createRngState(mix32(forkSeed(worldSeed, ordinal, "pop"), 0));
  return () => rngNext(state);
}

/**
 * The count source `planCounts` takes for a world: each call for an ordinal
 * returns the next draw of that entry's own stream. The streams are created on
 * first use and kept for the life of the source.
 */
export function countDrawSource(worldSeed: number): CountDraws {
  const streams = new Map<number, () => number>();
  return (ordinal) => {
    let next = streams.get(ordinal);
    if (next === undefined) {
      next = countDraws(worldSeed, ordinal);
      streams.set(ordinal, next);
    }
    return next();
  };
}

/** The seed of group `groupIndex` of the entry `ordinal`; throws on a bad index. */
function groupSeedOf(
  worldSeed: number,
  ordinal: number,
  groupIndex: number,
): number {
  if (
    !Number.isInteger(groupIndex) ||
    groupIndex < 0 ||
    groupIndex > MAX_GROUP_INDEX
  ) {
    throw new RangeError(
      `groupIndex must be an integer in [0, ${String(MAX_GROUP_INDEX)}], got ${String(groupIndex)}`,
    );
  }
  return mix32(forkSeed(worldSeed, ordinal, "pop"), groupIndex + 1);
}

/** The state of one tag's stream of a group; throws on an unknown tag. */
function tagStream(groupSeed: number, tag: string): RngState {
  if (!Object.hasOwn(POPULATION_TAG_CODES, tag)) {
    throw new RangeError(`tag must be a known PopulationTag, got ${tag}`);
  }
  return createRngState(
    mix32(groupSeed, POPULATION_TAG_CODES[tag as PopulationTag]),
  );
}

/**
 * A fresh state of the stream of one tag of group `groupIndex` of the entry
 * `ordinal`: the stream {@link populationDraws} reads for the same tag, for the
 * placement samplers (`placement.ts`), which take an `RngState`. Stateless:
 * every call starts the stream at its beginning, so a caller that needs the
 * stream to continue keeps the returned state. Never keyed by an entity id
 * (pitfall C4): adding or skipping a group moves no other group's draws.
 */
export function populationStream(
  worldSeed: number,
  ordinal: number,
  groupIndex: number,
  tag: PopulationTag,
): RngState {
  return tagStream(groupSeedOf(worldSeed, ordinal, groupIndex), tag);
}

/**
 * The draws of group `groupIndex` of the entry `ordinal`. Every tag has its own
 * stream, so a group's draws at one site never shift another site's. An
 * unknown tag is a programming error at a module boundary and throws a
 * `RangeError` naming it (an inherited key such as `constructor` is unknown).
 */
export function populationDraws(
  worldSeed: number,
  ordinal: number,
  groupIndex: number,
): PopulationDraws {
  const groupSeed = groupSeedOf(worldSeed, ordinal, groupIndex);
  const streams = new Map<string, RngState>();
  const streamOf = (tag: string): RngState => {
    let state = streams.get(tag);
    if (state === undefined) {
      state = tagStream(groupSeed, tag);
      streams.set(tag, state);
    }
    return state;
  };
  return {
    next: (tag) => rngNext(streamOf(tag)),
    nextU32: (tag) => rngNext(streamOf(tag)) * U32_RANGE,
  };
}
