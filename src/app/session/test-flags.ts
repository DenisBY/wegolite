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
 * `ai` (Phase 23, D-19, plan 23-24) says whether populated traders, pirates
 * and their escorts fly their priority AI. Without the hook it is
 * `AI_DEFAULT`, true since Phase 23.1's single switch-on (CBT-19, plan
 * 23.1-20): ordinary play spawns every populated ship with its priority AI,
 * and every priority ship fires through the NPC fire gate. With the hook it
 * stays exactly `ai=1` (OQ2, decided 2026-12-04), so a `?test=1` session
 * keeps AI off unless it asks, and every hook spec and twin hash built
 * without `ai=1` is unchanged.
 *
 * `repop` (Phase 26, WORLD-19, plan 26-12) says whether the system is
 * repopulated. Without the hook it is on exactly when traffic and the AI are,
 * so no URL turns it on or off in ordinary play; with the hook it is exactly
 * `repop=1`, so every hook spec and twin hash built without it is unchanged.
 *
 * `flight` (Phase 26.1, D-14) is the raw flight-start descriptor: the pose and
 * speed the `?test=1` flight-start seam (`flight-start.ts`) turns a docked
 * Continue into, so a spec or twin can start in flight without a save made
 * in flight. It is present only with the hook and a `flight` parameter, and it is
 * carried raw: the seam parses it and refuses a malformed one loudly. Without
 * the hook a `flight` parameter is ignored, so no link can start an ordinary
 * session in flight.
 *
 * `shimmer` (Phase 28, D-03; temporary, removed by plan 28-07) draws the sun's
 * corona with Wegolite's candidate shimmer, so that both variants run from one
 * build. It is present only for exactly `test=1&shimmer=candidate`.
 */

/**
 * The AI setting of a session without the hook: on since Phase 23.1 turned AI
 * and fire on in ordinary play (CBT-19, plan 23.1-20; D-19 kept it off until
 * then).
 */
export const AI_DEFAULT = true;

export interface TestFlags {
  /** Exactly `test=1`. */
  readonly hook: boolean;
  /** Exactly `test=1&clock=manual`: the frame loop never self-steps. */
  readonly manualClock: boolean;
  /** The effective traffic setting (see the module comment). */
  readonly traffic: boolean;
  /**
   * Whether populated traders, pirates and their escorts fly their priority AI:
   * exactly `test=1&ai=1`, else `AI_DEFAULT` (see the module comment).
   */
  readonly ai: boolean;
  /**
   * Whether the system is repopulated: exactly `test=1&repop=1`, else whether
   * traffic and the AI are both on (see the module comment).
   */
  readonly repop: boolean;
  /**
   * The raw flight-start descriptor: exactly the `flight` parameter of a
   * `test=1` URL, absent otherwise (see the module comment).
   */
  readonly flight?: string;
  /**
   * Exactly `test=1&shimmer=candidate`, absent otherwise (temporary, D-03; see
   * the module comment).
   */
  readonly shimmer?: "candidate";
}

export function parseTestFlags(
  search: string,
  trafficDefault = true,
): TestFlags {
  const params = new URLSearchParams(search);
  const hook = params.get("test") === "1";
  const traffic = hook ? params.get("traffic") === "1" : trafficDefault;
  const ai = hook ? params.get("ai") === "1" : AI_DEFAULT;
  const flight = hook ? params.get("flight") : null;
  return {
    hook,
    manualClock: hook && params.get("clock") === "manual",
    traffic,
    ai,
    repop: hook ? params.get("repop") === "1" : traffic && ai,
    ...(flight === null ? {} : { flight }),
    ...(hook && params.get("shimmer") === "candidate"
      ? { shimmer: "candidate" }
      : {}),
  };
}
