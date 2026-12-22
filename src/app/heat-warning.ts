// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The cabin overheating warning (DEATH-07, Phase 30, D-01): one line in the HUD
 * message area, "Cabin overheating", when the sun or the air drives the cabin to
 * half of the CT gauge. Oolite has no such line (its only warning is the alert
 * flag at 0.90, which stays as it is), so this is a divergence for clarity
 * (FIDELITY E-420).
 *
 * The rule is pure and knows nothing of modes, the message queue or the
 * simulation: the sim driver asks, once per fixed step, whether the cabin is
 * heating (`isCabinHeating`) and passes the answer in, so the line does not
 * depend on the frame rate (review WR-01). The state is session state, kept
 * nowhere else, never saved and never hashed.
 */

import { SHIP_MAX_CABIN_TEMP } from "../sim/combat/constants.js";

/**
 * The cabin temperature, in degrees, at which the line shows: half of the CT
 * gauge (128 of 256). At 0.9 of the gauge, where the red alert comes, a ship
 * without Heat Shielding can no longer leave the median sun (30-CONTEXT D-01
 * has the table), so the warning has to come while the pilot can still act.
 */
export const HEAT_WARNING_TEMPERATURE = SHIP_MAX_CABIN_TEMP / 2;

/**
 * The cabin temperature below which the line is ready again. Re-arming at 128
 * repeated the line after 125 s in flights that swing around 3 sun radii; at 120
 * it takes more than 12 minutes, so the line comes once per approach and not
 * once per swing.
 */
export const HEAT_WARNING_REARM_TEMPERATURE = 120;

/** Whether the next approach to `HEAT_WARNING_TEMPERATURE` shows the line. */
export interface HeatWarningState {
  armed: boolean;
}

/** A state that is ready: the first approach of a session warns. */
export function createHeatWarningState(): HeatWarningState {
  return { armed: true };
}

/**
 * One reading of the cabin: whether to show the line now. It shows when the
 * state is ready, the cabin is at 128 degrees or more and `heating` (the sun or
 * the air drives it up, never the heat of laser hits alone, which cannot burn
 * the ship); it is then spent. Below 120 degrees it is ready again. A
 * temperature that is not finite does nothing.
 */
export function stepHeatWarning(
  state: HeatWarningState,
  temperature: number,
  heating: boolean,
): boolean {
  if (!Number.isFinite(temperature)) return false;
  if (temperature < HEAT_WARNING_REARM_TEMPERATURE) {
    state.armed = true;
    return false;
  }
  if (state.armed && heating && temperature >= HEAT_WARNING_TEMPERATURE) {
    state.armed = false;
    return true;
  }
  return false;
}
