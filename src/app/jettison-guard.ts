// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The confirmation of a jettison (Phase 24, D-04). Oolite dumps on the first
 * Shift+D (`PlayerEntityControls.m:1466-1468`); here the first press only asks
 * for a second one, because an accidental dump can throw away cargo worth
 * thousands of credits (FIDELITY.md).
 *
 * The sim driver runs it once per rendered frame and hands the sim only the
 * confirmed request. It counts sim ticks, so a pause does not run its window.
 */

import { TICKS_PER_SECOND } from "../sim/ai/time.js";

/** How long the prompt is shown, and how long a second press confirms it. */
export const JETTISON_PROMPT_SECONDS = 3;

const CONFIRM_TICKS = JETTISON_PROMPT_SECONDS * TICKS_PER_SECOND;

export interface JettisonGuardState {
  /** Whether the key was held on the last frame, to tell a press from a hold. */
  readonly held: boolean;
  /** The tick of the press that asked for a confirmation, if one is open. */
  readonly armedAt: number | undefined;
}

export interface JettisonGuardInput {
  /** Whether the jettison key is held in flight. */
  readonly held: boolean;
  /** The sim tick before the frame's fixed steps. */
  readonly tick: number;
  /** The name of what a jettison throws out next; undefined for an empty hold. */
  readonly commodity: string | undefined;
  /** The bound key as the controls panel shows it. */
  readonly keyLabel: string;
}

export interface JettisonGuardResult {
  readonly state: JettisonGuardState;
  /** Whether the sim is asked to jettison on this frame. */
  readonly forward: boolean;
  /** The line of a press that needs a second one. */
  readonly prompt?: string;
}

export function createJettisonGuardState(): JettisonGuardState {
  return { held: false, armedAt: undefined };
}

/** Whether `tick` is at most `ticks` after `since`. */
function within(
  since: number | undefined,
  tick: number,
  ticks: number,
): boolean {
  return since !== undefined && tick >= since && tick - since <= ticks;
}

/** One rendered frame of the guard. */
export function stepJettisonGuard(
  state: JettisonGuardState,
  { held, tick, commodity, keyLabel }: JettisonGuardInput,
): JettisonGuardResult {
  const pressed = held && !state.held;
  if (!pressed || commodity === undefined) {
    return { state: { ...state, held }, forward: false };
  }
  if (within(state.armedAt, tick, CONFIRM_TICKS)) {
    return { state: { held, armedAt: undefined }, forward: true };
  }
  return {
    state: { held, armedAt: tick },
    forward: false,
    prompt: `Press ${keyLabel} again to jettison ${commodity}.`,
  };
}
