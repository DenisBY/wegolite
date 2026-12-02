// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The AI time base (FOUND-13, D-11). Every AI timer is an integer tick.
 * Seconds become ticks in two places, one per meaning: `ticks()` converts a
 * duration (rounded, at least one tick), and `wakeTickAfter()` converts a wake
 * time by Oolite's strict float64 clock comparison. A wake is never a rounded
 * duration (Phase 23 pitfall C5).
 *
 * Timers are absolute player ticks bounded to `0..MAX_AI_TICK` by sanitize and
 * the snapshot parser, which at 120 Hz spans about 414 days of cumulative ticks.
 *
 * This module does not import `src/sim/time.ts` or `src/sim/world/limits.ts`
 * (both outside the AI lint zone's allow-list); tests/sim/ai/time.test.ts pins
 * `TICKS_PER_SECOND * DT === 1` against the real `DT` and `MAX_AI_TICK` against
 * the real `MAX_UINT32`.
 */

/** Simulation ticks per second: the fixed step is 1/120 s. */
export const TICKS_PER_SECOND = 120;

/**
 * The largest tick an AI timer may hold: `MAX_UINT32` of
 * `src/sim/world/limits.ts`, the domain of `ShipControl.scheduleWake`, the
 * world's timers and the snapshot parser. Spelled here once because the AI
 * zone may not import `world/limits.js` (eslint.config.js, the AI-zone
 * allow-lists). A priority AI with no think scheduled holds this tick.
 */
export const MAX_AI_TICK = 0xffffffff;

/**
 * Ticks between two AI thinks: Oolite's `AI_THINK_INTERVAL` of 0.125 s
 * (src/Core/AI.h, used by src/Core/AI.m) at 1/120 s per tick.
 */
export const THINK_INTERVAL_TICKS = 15;

/**
 * Whole ticks for the duration `seconds`, at least 1. Throws `RangeError` for
 * a negative or non-finite argument. Not for wake times: use `wakeTickAfter`.
 */
export function ticks(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(
      `ticks() needs a finite, non-negative number of seconds`,
    );
  }
  return Math.max(1, Math.round(seconds * TICKS_PER_SECOND));
}

/**
 * The tick on which a wake set `delaySeconds` after `nowTick` fires.
 *
 * Oolite's priority AI stores the wake as `clock.adjustedSeconds + delay`, a
 * float64 sum (`_resetReconsideration`, oolite-priorityai.js:231-241), and the
 * engine wakes the ship only when the clock is strictly greater
 * (`aiScriptWakeTime > 0 && clockTimeAdjusted > aiScriptWakeTime`,
 * ShipEntity.m:2479-2482). With the clock at `tick / TICKS_PER_SECOND`, the
 * result is the first tick T with
 * `T / TICKS_PER_SECOND > nowTick / TICKS_PER_SECOND + delaySeconds`, both
 * sides evaluated in float64 exactly as written. A sum that lands exactly on a
 * tick therefore fires one tick later (0.5 s from tick 0 fires on tick 61),
 * and a sum just below one fires on it (0.1 + 0.7 from tick 0 fires on 96).
 *
 * Total, never throws:
 * - a non-finite or negative `delaySeconds` gives `nowTick + 1`, the next
 *   tick (Oolite has no such delay; this keeps the function total);
 * - a result past `MAX_AI_TICK` is `MAX_AI_TICK`, so the tick count handed to
 *   `ShipControl.scheduleWake` (`result - nowTick`) never leaves its domain;
 *   at `nowTick === MAX_AI_TICK` that count is 0, which `scheduleWake` ignores;
 * - a `nowTick` that is not an integer in `0..MAX_AI_TICK` is outside the
 *   tick domain and gives `MAX_AI_TICK` (no wake inside the domain).
 *
 * A wake goes to the world as
 * `ctl.scheduleWake(self, wakeTickAfter(nowTick, delay) - nowTick)`.
 */
export function wakeTickAfter(nowTick: number, delaySeconds: number): number {
  if (!Number.isInteger(nowTick) || nowTick < 0 || nowTick > MAX_AI_TICK) {
    return MAX_AI_TICK;
  }
  if (!Number.isFinite(delaySeconds) || delaySeconds < 0) {
    return Math.min(nowTick + 1, MAX_AI_TICK);
  }
  // The stored wake time, as the JS computes it.
  const wake = nowTick / TICKS_PER_SECOND + delaySeconds;
  if (!(MAX_AI_TICK / TICKS_PER_SECOND > wake)) return MAX_AI_TICK;
  // From the rounded estimate, step down to the last tick not past the wake,
  // then up to the first tick strictly past it. Both loops take a step or two:
  // the estimate is within a tick of the answer for every wake below the bound.
  let t = Math.max(nowTick, Math.floor(wake * TICKS_PER_SECOND));
  while (t > nowTick && t / TICKS_PER_SECOND > wake) t -= 1;
  while (!(t / TICKS_PER_SECOND > wake)) t += 1;
  return t;
}
