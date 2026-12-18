// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one docked entry (D-12, DEATH-09).
 *
 * The manual capture (`./step.ts`), the docking computer (`./computer.ts`) and
 * the escape pod's rescue all set the docked state through `enterDocked`, so a
 * rescue docks through the ordinary path and nothing sets the docked mode on
 * the side. `tests/guards/docked-entry.test.ts` fails on any other assignment
 * of the docked mode, except the save restore, which rebuilds a saved docked
 * state and is not a docking (no `dockCount`, no clock advance, no event).
 */

import type { SimEvent } from "../events.js";
import { clearHyperspaceAttempt, dockMouthPosition } from "../flight/state.js";
import type { FlightState } from "../flight/state.js";
import { vec } from "../math.js";
import { NO_ENTITY } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";

/** How a docking happened: the `via` of the `docked` event. */
export type DockVia = Extract<SimEvent, { kind: "docked" }>["via"];

/**
 * Put the ship into the docked state at the dock mouth, at rest, with the
 * station's base orientation, and report the docking.
 *
 * @param clockDelta seconds the docking adds to the ship clock: 0 for a manual
 *   docking, the computer's fixed 1,200 s, the rescue's drawn delay.
 * @returns exactly one `docked` event carrying `via` and `clockDelta`.
 */
export function enterDocked(
  state: FlightState,
  layout: SystemLayout,
  via: DockVia,
  clockDelta: number,
): SimEvent[] {
  state.mode = "docked";
  state.speed = 0;
  state.pitchRate = 0;
  state.rollRate = 0;
  state.impulse = vec(0, 0, 0);
  // A docked ship carries no drift (D-02); Oolite's `leaveDock:` zeroes it
  // again on the way out (PlayerEntity.m:6465), and the docking computer zeroes
  // the velocity when it engages (PlayerEntity.m:3295).
  state.drift = vec(0, 0, 0);
  state.position = dockMouthPosition(layout);
  state.orientation = layout.stationBaseQuat;
  // A docked ship never carries an engaged drive or residual mass-lock state.
  state.torus = {
    engaged: false,
    factor: 1,
    massLocked: false,
    lastFactor: 1,
  };
  state.dockArmed = false;
  state.clockSeconds += clockDelta;
  state.dockCount += 1;
  // A dock ends the jump attempt; a relaunch must not resume the countdown
  // (gap G-2). Refused docks return before they reach this helper and leave the
  // attempt untouched.
  clearHyperspaceAttempt(state);
  // The abandoned ship's entity id is unique only within the world that issued
  // it, and a docking ends that world (`FlightState.doppelgangerId`).
  state.doppelgangerId = NO_ENTITY;
  return [{ kind: "docked", via, clockDelta }];
}
