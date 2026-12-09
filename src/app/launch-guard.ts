// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The question before a launch that raises the legal status (D-07, LAW-07;
 * FIDELITY "Question before a launch with restricted cargo"). Oolite launches
 * at once and marks the player for the exported goods
 * (`PlayerEntity.m:6409-6416`); here the first press with such a hold only
 * names the goods and the status the launch leads to, and the second press
 * launches. It asks only when the number would rise: the penalty is ORed in
 * (`markAsOffender:`, `PlayerEntity.m:6024-6032`), so a status that already
 * has its bits launches at once.
 *
 * The second press confirms only what the question named: after a change of
 * the goods or of the resulting number it asks again. The question has no
 * time limit. It is app state on no clock: never saved, never hashed, and
 * forgotten when the player leaves Home, docks, launches or loads.
 *
 * The sim driver asks it on a launch press from Home, before the pre-roll and
 * the pre-launch save, and never while the pre-roll runs.
 */

import { markOffender } from "../sim/law/legal-status.js";
import type { RestrictedGood } from "../sim/law/contraband.js";

/** What an open question named. */
interface ArmedLaunch {
  readonly goods: readonly RestrictedGood[];
  /** The status the launch leads to. */
  readonly resulting: number;
  /** The text Home shows. */
  readonly warning: string;
}

export interface LaunchGuardState {
  /** The question the last press asked, if it is still open. */
  readonly armed: ArmedLaunch | undefined;
}

export interface LaunchGuardInput {
  /** The player's legal status now. */
  readonly status: number;
  /** What the launch adds (`manifestPenalty` on export). */
  readonly penalty: number;
  /** The goods that make up the penalty, in catalogue order. */
  readonly goods: readonly RestrictedGood[];
  /** The status as F5 shows it: "Offender (10)". */
  readonly formatStatus: (status: number) => string;
}

export interface LaunchGuardResult {
  readonly state: LaunchGuardState;
  /** Whether the press goes on to the launch. */
  readonly forward: boolean;
  /** The question of a press that was held back. */
  readonly warning?: string;
}

export function createLaunchGuardState(): LaunchGuardState {
  return { armed: undefined };
}

/** The question Home shows; empty when none is open. */
export function launchWarningText(state: LaunchGuardState): string {
  return state.armed?.warning ?? "";
}

function sameGoods(
  a: readonly RestrictedGood[],
  b: readonly RestrictedGood[],
): boolean {
  return (
    a.length === b.length &&
    a.every((good, index) => {
      const other = b[index];
      return (
        other !== undefined &&
        good.key === other.key &&
        good.quantity === other.quantity
      );
    })
  );
}

/** One launch press from Home. */
export function stepLaunchGuard(
  state: LaunchGuardState,
  { status, penalty, goods, formatStatus }: LaunchGuardInput,
): LaunchGuardResult {
  const resulting = markOffender(status, penalty);
  const { armed } = state;
  if (
    resulting <= status ||
    (armed !== undefined &&
      armed.resulting === resulting &&
      sameGoods(armed.goods, goods))
  ) {
    return { state: createLaunchGuardState(), forward: true };
  }
  const named = goods
    .map(({ name, quantity, unit }) => `${name} (${String(quantity)} ${unit})`)
    .join(", ");
  const warning = `Restricted cargo: ${named}. Launching will make your legal status ${formatStatus(resulting)}. Press again to launch.`;
  return {
    state: { armed: { goods, resulting, warning } },
    forward: false,
    warning,
  };
}
