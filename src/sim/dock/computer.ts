// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking computer (DOCK-05, D-11, D-12).
 *
 * Shift+C is Oolite's fast autopilot (`n_key_autodock`, `PlayerEntityControls.m`):
 * it needs the equipment, it engages only where the law allows it
 * (`dockComputerVerdict`, `../law/dock-check.ts`: no red alert, a station found
 * inside the aegis or the scanner, no refusal of a fugitive or by a hostile
 * station; LAW-03, plan 25-16), and it transitioned instantly in this phase by
 * decision (D-12) — no fly-in, no animation, no timer. The transition therefore
 * happens on the same tick as the command and adds exactly 1,200 s to the ship
 * clock.
 *
 * The aegis predicate is `aegisStatus` (inside 51,200 m, inclusive at the
 * boundary), never a local copy of the radius: the same number the HUD and the
 * compass read, so the three cannot drift.
 *
 * Ownership is an argument, not a command payload (T-04-19). The app derives
 * it from the player profile and passes a read-only set through
 * `StepOptions.equipment`; a stray command is a no-op the sim can explain.
 */

import { lengthSquared, sub, vec } from "../math.js";
import type { SimEvent } from "../events.js";
import { clearHyperspaceAttempt, dockMouthPosition } from "../flight/state.js";
import type { FlightState } from "../flight/state.js";
import { dockComputerVerdict } from "../law/dock-check.js";
import type { DockLawFacts } from "../law/dock-check.js";
import { aegisStatus } from "../world/aegis.js";
import type { SystemLayout } from "../world/layout.js";

/** The catalogue key that grants the computer (equipment.json). */
export const DOCK_COMPUTER_KEY = "EQ_DOCK_COMP";

/** D-12: exactly twenty minutes. */
export const DOCK_COMPUTER_CLOCK_DELTA = 1200;

/**
 * Dock instantly when the computer is fitted, the station is in range and the
 * law allows it.
 *
 * `law` is what `stepSim` read at the tick's start (LAW-03, D-08): with it the
 * order is Oolite's (`./law/dock-check.ts`): no computer, red alert, no
 * station found, the refusal. Without it (a step without a combat state) only
 * the station aegis decides, and nothing is refused for the law.
 *
 * @returns exactly one event: `docked` on success, otherwise `dockDenied`
 * naming the reason. A command outside `inFlight` is ignored silently, so a
 * same-tick dock cannot also launch.
 */
export function dockWithComputer(
  state: FlightState,
  layout: SystemLayout,
  hasComputer: boolean,
  law?: DockLawFacts,
): SimEvent[] {
  if (state.mode !== "inFlight") return [];
  if (!hasComputer) {
    return [{ kind: "dockDenied", reason: "notInstalled" }];
  }
  const inStationAegis = aegisStatus(state.position, layout) === "dockingRange";
  const verdict =
    law === undefined
      ? inStationAegis
        ? "accepted"
        : "outsideAegis"
      : dockComputerVerdict({
          law,
          stationDistanceSquared: lengthSquared(
            sub(state.position, layout.station.position),
          ),
          inStationAegis,
        });
  if (verdict !== "accepted") {
    return [{ kind: "dockDenied", reason: verdict }];
  }

  state.mode = "docked";
  state.speed = 0;
  state.pitchRate = 0;
  state.rollRate = 0;
  state.impulse = vec(0, 0, 0);
  // The drift (D-02): the docking computer zeroes the velocity when it engages
  // (PlayerEntity.m:3295), and a docked ship carries none.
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
  state.clockSeconds += DOCK_COMPUTER_CLOCK_DELTA;
  state.dockCount += 1;
  // A computer dock ends the jump attempt too (gap G-2). Refused docks return
  // above this point and leave the attempt untouched.
  clearHyperspaceAttempt(state);

  return [
    {
      kind: "docked",
      via: "computer",
      clockDelta: DOCK_COMPUTER_CLOCK_DELTA,
    },
  ];
}
