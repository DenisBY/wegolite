// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The question before the page is left in flight (Phase 26.1, D-03).
 *
 * Since plan 26.1-08 nothing in flight is saved: only a docked state is
 * written, so a reload or a closed tab in flight discards the flight. The
 * browser's own `beforeunload` prompt asks first; this module owns the
 * decision and the listener, with no window access (the target is injected).
 * No custom text is possible or wanted: the browser shows its own wording.
 *
 * The prompt is armed only while there is a flight to lose: "launching",
 * "inFlight" and the ride in the escape pod (Phase 31: the ride is
 * never saved either, so leaving it returns to the last docked save) with the
 * game-over latch clear on a live session. Docked, on the
 * title, dead (the death never saves), after the game is over (its exit
 * reloads on purpose) and behind a failure surface that asks for a reload it
 * asks nothing, so it cannot trap a player who has nothing to lose.
 */

import type { FlightMode } from "../sim/flight/state.js";

/** What the guard needs of a `beforeunload` event. */
export interface LeaveEvent {
  preventDefault(): void;
}

/** The part of `window` the guard uses, so no module global is touched. */
export interface LeaveGuardTarget {
  addEventListener(
    type: "beforeunload",
    listener: (event: LeaveEvent) => void,
    options: { readonly signal: AbortSignal },
  ): void;
}

/**
 * Whether leaving the page now loses an unsaved flight. `mode` is the live
 * flight mode, undefined on the title. A disposed session, or one frozen
 * behind a failure surface that asks for a reload, has nothing left to lose.
 */
export function leaveNeedsConfirm(
  mode: FlightMode | undefined,
  gameOver: boolean,
  disposed: boolean,
): boolean {
  if (disposed || gameOver) return false;
  return mode === "launching" || mode === "inFlight" || mode === "escapePod";
}

/**
 * Cancel a `beforeunload` event (which makes the browser ask) whenever
 * `needsConfirm()` is true at that moment; it is read per event, never cached.
 * The listener is removed when `signal` aborts.
 */
export function installLeaveGuard(
  target: LeaveGuardTarget,
  needsConfirm: () => boolean,
  signal: AbortSignal,
): void {
  target.addEventListener(
    "beforeunload",
    (event) => {
      if (needsConfirm()) event.preventDefault();
    },
    { signal },
  );
}
