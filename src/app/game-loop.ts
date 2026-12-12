// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The real-time accumulator (Pattern 2, FOUND-07).
 *
 * Same contract as `src/sim/loop.ts` — clamp the frame delta, run whole 1/120 s
 * steps, cap catch-up at five steps and drop a real backlog — but this sibling
 * samples devices once per frame and carries commands to the first step only,
 * so a click applied on a frame that ran three steps is still applied once.
 * Unlike `clampFrameDelta`, a non-finite delta counts as zero here instead of
 * throwing: a live frame must never stop the game (D-08).
 *
 * The replay harness in `loop.ts` is untouched: its tests pin its
 * stop-on-step-count semantics.
 */

import type { Command } from "../sim/commands.js";
import { DT, MAX_FRAME_DELTA, MAX_STEPS_PER_FRAME } from "../sim/time.js";

export interface GameLoop {
  /**
   * Advance by `delta` seconds, invoking `step` once per fixed step with the
   * commands that step owns (only the first step of a frame gets any).
   *
   * @returns the interpolation alpha in [0, 1).
   */
  advance(
    delta: number,
    commands: readonly Command[],
    step: (commands: readonly Command[]) => void,
  ): number;
  /**
   * Drop any backlog and undrained commands (pause, focus loss). Safe to call
   * from inside a `step` callback: `advance` then stops stepping, leaves the
   * accumulator at zero and returns alpha 0.
   */
  reset(): void;
}

export function createGameLoop(): GameLoop {
  let accumulator = 0;
  let pending: Command[] = [];
  // Bumped by every `reset()`. `advance` compares it across a step to notice a
  // reset made from inside that step: a terminal sim event dispatched in a step
  // (a dock or an arrival that completes behind the galactic chart, WORLD-11)
  // closes the chart, and `closeChart` resets this loop. Without the guard the
  // `accumulator -= DT` after that step would leave the accumulator at minus
  // one step (T-12-31).
  let resetGeneration = 0;

  return {
    advance(delta, commands, step): number {
      pending = pending.concat(commands);
      // A NaN or infinite delta (a broken timer) adds no time. It would
      // poison the accumulator and freeze the loop; `clampFrameDelta` throws
      // on it instead because a replay log holding one is damaged data.
      const finiteDelta = Number.isFinite(delta) ? delta : 0;
      accumulator += Math.min(Math.max(finiteDelta, 0), MAX_FRAME_DELTA);

      let steps = 0;
      while (accumulator >= DT && steps < MAX_STEPS_PER_FRAME) {
        const drained = pending;
        pending = [];
        const generation = resetGeneration;
        step(drained);
        if (resetGeneration !== generation) {
          // The step reset the loop: the accumulator and pending are already
          // zero and empty. Hidden time is never replayed, so stop here.
          return 0;
        }
        accumulator -= DT;
        steps += 1;
      }

      // A stalled frame (tab switch, debugger) must not replay hidden time:
      // drop the backlog only when the cap stopped a step that was still owed.
      // A 34 to 41 ms frame (25 to 30 fps) that ran five steps keeps its
      // remainder, so game time stays at real time (D-08).
      if (steps === MAX_STEPS_PER_FRAME && accumulator >= DT) accumulator = 0;

      return accumulator / DT;
    },
    reset(): void {
      resetGeneration += 1;
      accumulator = 0;
      pending = [];
    },
  };
}
