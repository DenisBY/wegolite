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

/** Not implemented yet. */
export const dockingFine: (
  status: number,
  credits: number,
  government: number,
) => DockingFine | undefined = () => undefined;
