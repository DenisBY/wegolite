// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The confirmation of a jettison (Phase 24, D-04). Oolite dumps on the first
 * Shift+D (`PlayerEntityControls.m:1466-1468`); here the first press only asks
 * for a second one, because an accidental dump can throw away cargo worth
 * thousands of credits (FIDELITY.md). The second press confirms only what the
 * prompt named: after a scooped pod or Shift+R put another commodity first, it
 * asks again. Once confirmed, a press or a held key
 * jettisons as in Oolite while the jettisons are at most 10 s apart.
 *
 * The sim driver runs it once per rendered frame and hands the sim only the
 * confirmed request. It counts sim ticks, so a pause does not run its windows.
 */

import { TICKS_PER_SECOND } from "../sim/ai/time.js";

/** How long the prompt is shown, and how long a second press confirms it. */
export const JETTISON_PROMPT_SECONDS = 3;

const CONFIRM_TICKS = JETTISON_PROMPT_SECONDS * TICKS_PER_SECOND;

/** How long after a jettison the next one needs no confirmation. */
const CONFIRMED_TICKS = 10 * TICKS_PER_SECOND;

interface ArmedJettison {
  readonly at: number;
  /** The commodity the prompt named. */
  readonly commodity: string;
}

export interface JettisonGuardState {
  /** Whether the key was held on the last frame, to tell a press from a hold. */
  readonly held: boolean;
  /** The press that asked for a confirmation, if one is open. */
  readonly armed: ArmedJettison | undefined;
  /** The tick of the confirming press or of the last jettison after it. */
  readonly confirmedAt: number | undefined;
}

export interface JettisonGuardInput {
  /** Whether the jettison key is held in flight. */
  readonly held: boolean;
  /** The sim tick before the frame's fixed steps. */
  readonly tick: number;
  /** Whether the ship is too fast for the hold to open (`isHoldLocked`). */
  readonly torus: boolean;
  /** The name of what a jettison throws out next; undefined for an empty hold. */
  readonly commodity: string | undefined;
  /** The bound key as the controls panel shows it. */
  readonly keyLabel: string;
}

export interface JettisonGuardResult {
  readonly state: JettisonGuardState;
  /** Whether the sim is asked to jettison on this frame. */
  readonly forward: boolean;
  /** Whether the key is held at torus speed. */
  readonly refused: boolean;
  /** The line of a press that needs a second one. */
  readonly prompt?: string;
}

export function createJettisonGuardState(): JettisonGuardState {
  return { held: false, armed: undefined, confirmedAt: undefined };
}

/** The guard after a pod of the player left the hold at `tick`. */
export function recordJettison(
  state: JettisonGuardState,
  tick: number,
): JettisonGuardState {
  return { ...state, confirmedAt: tick };
}

/** Whether `tick` is at most `ticks` after `since`. */
function within(
  since: number | undefined,
  tick: number,
  ticks: number,
): boolean {
  return since !== undefined && tick >= since && tick - since <= ticks;
}

/**
 * One rendered frame of the guard. The tests run in this order: the empty hold,
 * as in Oolite; the torus speed, before any arming; the confirmed window; the
 * press.
 *
 * At torus speed the request is refused here and not left to the sim: the ship
 * can slow down within the frame, and the sim would then take an unconfirmed
 * request.
 */
export function stepJettisonGuard(
  state: JettisonGuardState,
  { held, tick, torus, commodity, keyLabel }: JettisonGuardInput,
): JettisonGuardResult {
  const next = { ...state, held };
  if (!held || commodity === undefined) {
    return { state: next, forward: false, refused: false };
  }
  if (torus) {
    return {
      state: { ...next, armed: undefined },
      forward: false,
      refused: true,
    };
  }
  if (within(state.confirmedAt, tick, CONFIRMED_TICKS)) {
    return { state: next, forward: true, refused: false };
  }
  if (state.held) return { state: next, forward: false, refused: false };
  if (
    state.armed?.commodity === commodity &&
    within(state.armed.at, tick, CONFIRM_TICKS)
  ) {
    return {
      state: { held, armed: undefined, confirmedAt: tick },
      forward: true,
      refused: false,
    };
  }
  return {
    state: { ...next, armed: { at: tick, commodity } },
    forward: false,
    refused: false,
    prompt: `Press ${keyLabel} again to jettison ${commodity}.`,
  };
}
