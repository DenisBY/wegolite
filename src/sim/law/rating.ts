// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The combat rating by the player's kill tally (LAW-08). */

/**
 * The tally each rating after Harmless starts at
 * (`OODisplayRatingStringFromKillCount`, `OOConstToString.m:378-387`).
 */
const RATING_FROM_KILLS = [8, 16, 32, 64, 128, 512, 2560, 6400] as const;

/** The index of the rating for `kills`: 0 is Harmless, 8 is Elite. */
export function ratingIndex(kills: number): number {
  const next = RATING_FROM_KILLS.findIndex((from) => kills < from);
  return next === -1 ? RATING_FROM_KILLS.length : next;
}
