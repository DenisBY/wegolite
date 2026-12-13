// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The traffic acceptance thresholds of Phase 26 (ROADMAP Phase 26 "First
 * plan", QUAL-12, AI-13; plan 26-01, Task 2) and every definition they are
 * judged by.
 *
 * FROZEN. Committed before any traffic run exists, and never changed after
 * its commit: its SHA-256 is pinned in `tests/guards/frozen-harness.test.ts`
 * (`TRAFFIC_HARNESS_FILES`). A dispute about a value goes to the model
 * consensus through the orchestrator before the first run, never to a
 * loosening after a run (D-02). It imports nothing from `src/` and nothing
 * from the frozen detectors (`tests/acceptance/detectors.ts`), so the numbers
 * of record cannot move with the code they judge.
 *
 * ## The run
 *
 * The Node twin of a `?test=1&traffic=1&ai=1&repop=1` session: fire on,
 * collisions on as in ordinary play, repopulation on, the player parked as the
 * populated soak parks it (`tests/measure/soak.measure.ts`) and never
 * targeted. One run per seed of `TRAFFIC_SEEDS`, `TRAFFIC_HORIZON_TICKS` steps
 * each, every step checked. The runner, the spec, its Vitest config and the
 * npm script `test:acceptance:traffic` belong to plan 26-15 and are pinned in
 * the guard before their first run.
 *
 * ## Per-seed rules (`TRAFFIC_RULES`), each violation fails the seed
 *
 * - R1: no `aiFaulted` event at any site, `think`, `event`, `idleFallback` or `noBehaviour`
 *   (`src/sim/events.ts`, `AiFaultSite`). AI-13: no silent idle fallback.
 * - R2: no `aiDropped` (the world's dropped-event count stays 0) and no
 *   world-record repair (the sum of `entity.repairs` over the live entities
 *   stays 0).
 * - R3: every live entity's position, velocity and orientation finite after
 *   every step.
 * - R4: every live priority ship holds a pending wake in
 *   `tick..MAX_AI_TICK` (exclusive of `MAX_AI_TICK`) after every step, with
 *   exactly the soak header's two sanctioned exemptions, applied by the same
 *   predicates: a landing ship whose wake is cancelled (quick task
 *   261206-ft3) and a ship the main station launched while it is still in its
 *   launch pause (quick task 261209-ode). A ship at its launch end must hold a
 *   wake on that step.
 * - R5, the idle-window rule (folded todo `2026-11-16-phase-14-review-followups.md`,
 *   IN-05; it lives in this file and touches no frozen detector, so no owner
 *   trailer is needed). A ship counts as idle at a step when its native
 *   behaviour is IDLE and it is not launching, docking or landing. A ship that
 *   has a primary target, or a group leader other than itself, and stays idle
 *   for more than `IDLE_WINDOW_TICKS` consecutive steps is a violation
 *   (`MAX_IDLE_WINDOWS` is 0); idle for exactly `IDLE_WINDOW_TICKS` steps
 *   passes. What it catches: with a 300 s horizon and a 180 s window, a ship
 *   idle from before 120 s to the end of the run. A ship that turns idle later
 *   is judged by R1 and R4 only. The window is kept at 180 s, three times the
 *   longest reconsider period of an entry that can end in IDLE (60 s,
 *   `behaviourEscortMothership` in `oolite-escortAI.js:77-80`, pin 7437f22),
 *   because Oolite's own behaviours idle legitimately while they wait:
 *   `behaviourDockWithStation` (`oolite-priorityai.js:2953-2963`),
 *   `behaviourFineCurrentTarget` (:3146-3159), `behaviourFollowGroupLeader`
 *   (:3341-3348), `behaviourJoinTargetGroup` (:3377-3384) and
 *   `behaviourMissileInterceptTarget` (:3733-3753) each call `performIdle`;
 *   a legitimate long wait is never a violation.
 * - R6: live entities at most `MAX_LIVE_ENTITIES` (`MAX_ENTITIES`, 256) after
 *   every step.
 * - R7: no repopulator group is admitted (created in flight or queued at the
 *   station) while the D-01 predicate says there is no room: live entities,
 *   plus the queued traffic and patrol entries, plus the group's size, within
 *   the repopulation limit. The check is at admission, because the queued
 *   ships are counted from then on and the release does not re-check (plan
 *   26-09).
 * - R8: a second run of the seed ends with the same `hashWorld` (the run time
 *   per seed doubles, about 47 s twice).
 *
 * ## Run floors over the 20 seeds (`TRAFFIC_RUN_FLOORS`)
 *
 * At least one witchpoint arrival, one station traffic launch, one planet
 * launch and one `shipDestroyed`; and every priority ship that lives at least
 * `THINK_FLOOR_MIN_LIFE_TICKS` (one second) thinks at least once. A run in
 * which a live priority ship never thinks fails the floor.
 *
 * The trees that thought and any patrol replacement are readings, not floors.
 * The research suggested a floor per behaviour tree and a forced patrol kill,
 * but a defence ship appears only when the station fights, which a parked
 * player never causes, so a per-tree floor would fail without a defect. The
 * per-ship think rule covers every tree that exists in the run, and plan 26-11
 * asserts the patrol replacement in its own scenario.
 *
 * ## The seeds
 *
 * Ten seeds of Onisqu (galaxy 0 system 219, government 0, tech level 5) and
 * ten of Teanrebi (galaxy 0 system 18, government 7), each at lifecycle
 * epochs 1 to 10. Onisqu is the only galaxy-0 system in the anarchy tail of
 * the census golden (`tests/golden/world/population-census.json`, 119 ships at
 * epoch 13); its tech level below 8 lets the Aegis raiders fire, and Qudira
 * stays the comparison system (plans 26-04, 26-16), so the acceptance covers
 * a second anarchy. An anarchy has almost no police traffic, so police packs,
 * interceptors and the station's patrol would barely think in an anarchy-only
 * run; Teanrebi's half brings them, and the anarchy half keeps the caps, the
 * ceiling, the planet launches and the raiders. The research's 20 seeds of
 * g0-s166 (Dizaoner) were dropped: it is government 2, not an anarchy (plan
 * 26-01, research open question 3).
 */

/** One seed of the traffic run: a galaxy-0 system at a lifecycle epoch. */
export interface TrafficSeed {
  /** The system id, `g<galaxy>-s<system>`. */
  readonly systemId: string;
  /** The lifecycle epoch, from 1. */
  readonly epoch: number;
}

/** Onisqu: galaxy 0 system 219, government 0 (anarchy), tech level 5. */
export const ANARCHY_SYSTEM_ID = "g0-s219";

/** Teanrebi: galaxy 0 system 18, government 7 (corporate state). */
export const POLICED_SYSTEM_ID = "g0-s18";

/** The lifecycle epochs each system is run at. */
export const TRAFFIC_EPOCHS: readonly number[] = Object.freeze([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
]);

/** The 20 seeds: Onisqu at epochs 1 to 10, then Teanrebi at epochs 1 to 10. */
export const TRAFFIC_SEEDS: readonly TrafficSeed[] = Object.freeze(
  [ANARCHY_SYSTEM_ID, POLICED_SYSTEM_ID].flatMap((systemId) =>
    TRAFFIC_EPOCHS.map((epoch) => Object.freeze({ systemId, epoch })),
  ),
);

/** The horizon: 36,000 steps, 300 simulated seconds at 120 steps a second. */
export const TRAFFIC_HORIZON_TICKS = 36_000;

/**
 * R5's window: 21,600 steps, 180 simulated seconds, three times the longest
 * reconsider period (60 s) of an entry that can end in IDLE. Idle for more
 * than this many consecutive steps is a violation.
 */
export const IDLE_WINDOW_TICKS = 21_600;

/** R5: the idle windows a seed may hold. */
export const MAX_IDLE_WINDOWS = 0;

/** R6: the live-entity bound, `MAX_ENTITIES` restated. */
export const MAX_LIVE_ENTITIES = 256;

/** R2: the AI events a seed may drop. */
export const MAX_AI_DROPPED = 0;

/** R2: the world-record repairs a seed may make. */
export const MAX_REPAIRS = 0;

/** The think floor's life threshold: one simulated second. */
export const THINK_FLOOR_MIN_LIFE_TICKS = 120;

/** One run floor over the 20 seeds. */
export interface RunFloor {
  readonly id: string;
  readonly minimum: number;
  readonly text: string;
}

/** The run floors over the 20 seeds. */
export const TRAFFIC_RUN_FLOORS: readonly RunFloor[] = Object.freeze([
  Object.freeze({
    id: "witchpointArrivals",
    minimum: 1,
    text: "repopulator arrivals at the witchpoint",
  }),
  Object.freeze({
    id: "stationTrafficLaunches",
    minimum: 1,
    text: "repopulator traffic launched by the main station",
  }),
  Object.freeze({
    id: "planetLaunches",
    minimum: 1,
    text: "repopulator ships launched from the planet",
  }),
  Object.freeze({
    id: "shipsDestroyed",
    minimum: 1,
    text: "shipDestroyed events",
  }),
  Object.freeze({
    id: "thinksPerLivedPriorityShip",
    minimum: 1,
    text: "thinks of every priority ship that lives at least THINK_FLOOR_MIN_LIFE_TICKS steps",
  }),
]);

/** One per-seed rule. */
export interface TrafficRule {
  readonly id: "R1" | "R2" | "R3" | "R4" | "R5" | "R6" | "R7" | "R8";
  readonly text: string;
}

/** The per-seed rules (see the module comment for each in full). */
export const TRAFFIC_RULES: readonly TrafficRule[] = Object.freeze([
  Object.freeze({
    id: "R1",
    text: "no aiFaulted event at any site: think, event, idleFallback or noBehaviour",
  }),
  Object.freeze({
    id: "R2",
    text: "no aiDropped and no world-record repair",
  }),
  Object.freeze({
    id: "R3",
    text: "every live entity's position, velocity and orientation finite after every step",
  }),
  Object.freeze({
    id: "R4",
    text:
      "every live priority ship holds a pending wake in tick..MAX_AI_TICK after every step, " +
      "except a landing ship with its wake cancelled and a station launch in its launch pause",
  }),
  Object.freeze({
    id: "R5",
    text:
      "no ship with a primary target or a group leader other than itself stays idle " +
      "(native IDLE, not launching, docking or landing) for more than IDLE_WINDOW_TICKS consecutive steps",
  }),
  Object.freeze({
    id: "R6",
    text: "live entities at most MAX_LIVE_ENTITIES after every step",
  }),
  Object.freeze({
    id: "R7",
    text:
      "no repopulator group admitted (created in flight or queued at the station) while live entities " +
      "plus queued traffic and patrol entries plus the group's size exceed the repopulation limit",
  }),
  Object.freeze({
    id: "R8",
    text: "a second run of the seed ends with the same hashWorld",
  }),
]);
