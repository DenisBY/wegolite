// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The `?test=1` family of URL flags (Phase 8, D-09, D-10).
 *
 * The flags are parsed once, at start-up, into `ctx.runtime.testFlags`, and
 * never re-read from the URL afterwards (D-10). Every comparison is exact: only
 * `test=1` enables the hook, and `clock=manual` and `traffic=1` mean nothing
 * without it, so a crafted link cannot change a normal session.
 *
 * `traffic` is the effective setting rather than the raw flag. Without the hook
 * it is the bundle's build-time default (`trafficDefault`), which is true in
 * every deployed bundle and false in the browser-test bundles (vite.e2e.config.ts,
 * vite.seams.config.ts), so plain browser specs run with no NPC traffic
 * (WORLD-16, owner decision 1). With the hook it is exactly `traffic=1`. The URL
 * never overrides the build default without the hook.
 *
 * `ai` (Phase 23, D-19, plan 23-24) is "traffic on, AI off": without the hook
 * it is `AI_DEFAULT`, false, so ordinary play spawns every populated ship
 * inert (`ai: null`) and every world, twin hash and browser spec stays
 * byte-identical; with the hook it is exactly `ai=1`. Phase 23.1's single
 * switch-on flips `AI_DEFAULT`.
 */

/**
 * The AI setting of a session without the hook: off until Phase 23.1 turns AI
 * and fire on in ordinary play (D-19, CBT-19).
 */
export const AI_DEFAULT = false;

export interface TestFlags {
  /** Exactly `test=1`. */
  readonly hook: boolean;
  /** Exactly `test=1&clock=manual`: the frame loop never self-steps. */
  readonly manualClock: boolean;
  /** The effective traffic setting (see the module comment). */
  readonly traffic: boolean;
  /**
   * Whether populated traders and their escorts fly their priority AI:
   * exactly `test=1&ai=1`, else `AI_DEFAULT` (see the module comment).
   */
  readonly ai: boolean;
}

export function parseTestFlags(
  search: string,
  trafficDefault = true,
): TestFlags {
  const params = new URLSearchParams(search);
  const hook = params.get("test") === "1";
  return {
    hook,
    manualClock: hook && params.get("clock") === "manual",
    traffic: hook ? params.get("traffic") === "1" : trafficDefault,
    ai: hook ? params.get("ai") === "1" : AI_DEFAULT,
  };
}
