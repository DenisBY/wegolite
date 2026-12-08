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
 */
export function killReward(victim: KillVictim): KillReward {
  const score = 10 * victim.bounty;
  switch (victim.scanClass) {
    case "CLASS_CARGO":
    case "CLASS_BUOY":
    case "CLASS_ROCK":
      return { decicredits: Math.trunc(score / 10), counted: false };
    default:
      return { decicredits: score, counted: true };
  }
}
