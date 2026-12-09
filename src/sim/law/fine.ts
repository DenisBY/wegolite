// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The fine an offender marked by the police pays at the main station (LAW-02). */

/** What a docking costs an offender, in whole decicredits. */
export interface DockingFine {
  /** The full fine, also when the player could not pay it. */
  readonly fine: number;
  /** What the player paid: the fine, or every credit when that is less. */
  readonly paid: number;
  /** The balance after the payment. */
  readonly credits: number;
  /** The legal status after the payment. */
  readonly status: number;
}

/**
 * The fine of a player with legal `status` and a balance of `credits`
 * decicredits in a system of `government`: 50 credits per point, or 100 in the
 * governments 0, 1, 6 and 7 (`getFined`, `PlayerEntity.m:10450-10474`). A fine
 * the player cannot pay takes every credit and lowers the status in proportion,
 * rounded down, so at least one point stays. Undefined for a status of 0.
 */
export function dockingFine(
  status: number,
  credits: number,
  government: number,
): DockingFine | undefined {
  if (status === 0) return undefined;
  const perPoint = government < 2 || government > 5 ? 1000 : 500;
  const fine = perPoint * status;
  if (fine > credits) {
    // Both factors are below the largest fine, so the product is exact.
    const payback = Math.trunc((status * credits) / fine);
    return { fine, paid: credits, credits: 0, status: status - payback };
  }
  return { fine, paid: fine, credits: credits - fine, status: 0 };
}
