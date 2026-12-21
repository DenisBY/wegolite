// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * What a kill pays the player and whether it counts (LAW-04, LAW-08): the
 * arithmetic of Oolite's `collectBountyFor:` (`PlayerEntity.m:6062-6094`).
 *
 * Oolite also asks the victim's `countsAsKill`. Every compiled NPC record has
 * it true (pinned by `tests/sim/law/bounty.test.ts`), so it is not read here;
 * the first record with false must bring it into `KillVictim`.
 */

import type { ScanClass } from "../world/ids.js";

/**
 * The shipdata bounty of the cargo barrel and the alloy plate, in credits
 * (`oolite_template_barrel`, `oolite_template_alloy`). Wegolite's debris
 * entities carry no bounty of their own.
 */
export const DEBRIS_BOUNTY = 1;

/** What the reward needs to know about a victim. */
export interface KillVictim {
  readonly scanClass: ScanClass;
  /** In credits, an integer of 0 or more. */
  readonly bounty: number;
  /**
   * Whether the victim is an abandoned hulk (Oolite's `isHulk`); absent means
   * not a hulk. A hulk is `CLASS_CARGO` but no cargo to the reward (D-03).
   */
  readonly hulk?: boolean;
}

export interface KillReward {
  /** An integer of 0 or more. */
  readonly decicredits: number;
  /** Whether the kill raises the tally. */
  readonly counted: boolean;
}

/**
 * The reward for destroying `victim`: ten decicredits per credit of bounty. A
 * cargo pod or plate, a buoy and a rock pay a tenth of that and do not count
 * (`PlayerEntity.m:6071-6078`). Oolite counts an empty barrel as a full kill;
 * Wegolite's pods and plates all hold something.
 *
 * A hulk pays its full bounty and counts (D-03): Oolite's `killIsCargo` is
 * `CLASS_CARGO` with contents and not a hulk (`PlayerEntity.m:6071`), so the
 * hulk branch comes before the cargo class. An escape capsule is
 * `CLASS_CARGO` with one slave aboard and no hulk, so it pays a tenth of its
 * bounty and does not count (0 for the stock capsule, whose bounty is 0).
 */
export function killReward(victim: KillVictim): KillReward {
  const score = 10 * victim.bounty;
  if (victim.hulk === true) return { decicredits: score, counted: true };
  switch (victim.scanClass) {
    case "CLASS_CARGO":
    case "CLASS_BUOY":
    case "CLASS_ROCK":
      return { decicredits: Math.trunc(score / 10), counted: false };
    default:
      return { decicredits: score, counted: true };
  }
}
