// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulation soak's world, readings and outcome rules (WORLD-19, D-01;
 * plan 26-01, Task 3), committed before the soak (`tests/measure/repop-soak.measure.ts`,
 * plan 26-13) exists.
 *
 * FROZEN. Its SHA-256 is pinned in `tests/guards/frozen-harness.test.ts`
 * (`PHASE_26_PINS`). Per D-02 a rule here is never loosened after a run: a
 * later change is a tightening or a correction agreed by the model consensus.
 * It imports nothing from `src/`.
 *
 * ## The world
 *
 * Onisqu (galaxy 0 system 219, government 0) at lifecycle epoch 13, the
 * highest-load anarchy epoch of the census golden
 * (`tests/golden/world/population-census.json`, 119 ships). Fire on,
 * repopulation on, collisions as in ordinary play, the player parked as in
 * `tests/measure/soak.measure.ts` (at rest off the witchpoint-planet-sun
 * plane, never targeted).
 *
 * An extra worst-load reading: galaxy 0 system 166 (Dizaoner, government 2) at
 * epoch 2, the census peak of 134 ships, labelled "worst load, not an
 * anarchy". One reading run, judged by the peak and cost rules only.
 *
 * ## Repeated kills
 *
 * The pre-declared kill injector: every `KILL_INTERVAL_SECONDS` (120) game
 * seconds the harness kills the lowest-id live pirate group leader through
 * the production `killShip` path, so debris accumulates as in a kill-heavy
 * session.
 *
 * ## The runs
 *
 * Two reading runs and one listener run (as in the frozen soak), each
 * `SOAK_STEPS` (432,000) steps, 60 simulated minutes; the two reading runs end
 * with equal final hashes.
 *
 * ## The readings each run reports (`SOAK_READINGS`)
 *
 * The live-count series and its peak, by kind; the listed, cap-skipped,
 * ceiling-skipped and queue-full gates per gate (the queue-full count is the
 * bound's refusal rate); the longest starvation window; the queued-traffic
 * peak; the p99, mean and max `stepSim` overall and on repopulation-fire ticks
 * alone; the wrecks suppressed by the 0.5 gate (`WRECKAGE_ENTITY_LIMIT`).
 *
 * ## Timing readings
 *
 * The `stepSim` p99 and the frame p95 of the remote GPU sample count only
 * when the remote ran nothing else while they were taken: inside the remote
 * wrapper, whose lock serialises remote jobs, or with that lock held for the
 * GPU sample. A reading taken otherwise is void and is retaken, never used to
 * fire or clear a stop rule (`classifySoakReading` returns "retake").
 *
 * ## Outcomes (D-01)
 *
 * Each of these stops the plan for the owner with the measured numbers:
 *
 * - starvation: a continuous window of more than `STARVATION_WINDOW_SECONDS`
 *   (120) game seconds in which every firing gate (a firing as the comparison's
 *   T3 defines it, `tests/measure/oolite-comparison-thresholds.ts`) was
 *   ceiling-skipped, or more than `STARVATION_SKIP_FRACTION` (0.5) of the
 *   firing gates of a run ceiling-skipped;
 * - peak: a peak of `RAISE_PEAK_ENTITIES` (200) or more live entities;
 * - cost: a p99 `stepSim` over `STEP_P99_BUDGET_MS` (8.3 ms), or a frame p95
 *   over `FRAME_P95_BUDGET_MS` (16.7 ms) in the remote GPU sample.
 *
 * Otherwise `REPOPULATION_ENTITY_LIMIT` stays at `POPULATION_ENTITY_LIMIT`
 * (152) and is recorded with its data ("commit"). A skipped arrival is not
 * created and not queued, nothing in the world is removed, and `MAX_ENTITIES`
 * stays 256 (D-01). `RAISE_PEAK_ENTITIES` and `STEP_P99_BUDGET_MS` restate the
 * frozen soak's constants (`tests/measure/soak.measure.ts`); a self-test reads
 * them from that file's text.
 */

/** One soak world: a system at a lifecycle epoch. */
export interface SoakWorld {
  readonly systemId: string;
  readonly name: string;
  readonly government: number;
  readonly epoch: number;
  readonly label: string;
}

/** The soak world: Onisqu at epoch 13. */
export const SOAK_WORLD: SoakWorld = Object.freeze({
  systemId: "g0-s219",
  name: "Onisqu",
  government: 0,
  epoch: 13,
  label: "highest-load anarchy epoch",
});

/** The extra reading: the census peak, judged by the peak and cost rules only. */
export const WORST_LOAD_WORLD: SoakWorld = Object.freeze({
  systemId: "g0-s166",
  name: "Dizaoner",
  government: 2,
  epoch: 2,
  label: "worst load, not an anarchy",
});

/** Steps per run: 60 simulated minutes at 120 steps a second. */
export const SOAK_STEPS = 432_000;

/** Reading runs of the soak world (equal final hashes). */
export const READING_RUNS = 2;

/** Listener runs of the soak world. */
export const LISTENER_RUNS = 1;

/** Reading runs of the worst-load world. */
export const WORST_LOAD_READING_RUNS = 1;

/** The kill injector's period on the game clock, in seconds. */
export const KILL_INTERVAL_SECONDS = 120;

/** Starvation: a ceiling-skipped window longer than this, in game seconds. */
export const STARVATION_WINDOW_SECONDS = 120;

/** Starvation: more than this fraction of a run's firing gates ceiling-skipped. */
export const STARVATION_SKIP_FRACTION = 0.5;

/** Peak: this many live entities or more (the frozen soak's raise rule). */
export const RAISE_PEAK_ENTITIES = 200;

/** Cost: a p99 `stepSim` above this, in ms (the frozen soak's budget). */
export const STEP_P99_BUDGET_MS = 8.3;

/** Cost: a frame p95 above this in the remote GPU sample, in ms (60 Hz). */
export const FRAME_P95_BUDGET_MS = 16.7;

/** The repopulation limit committed when no rule fires: `POPULATION_ENTITY_LIMIT`. */
export const COMMITTED_REPOPULATION_ENTITY_LIMIT = 152;

/** The readings every run reports. */
export const SOAK_READINGS: readonly string[] = Object.freeze([
  "live-count series and peak, by kind",
  "listed, cap-skipped, ceiling-skipped and queue-full gates per gate",
  "longest starvation window",
  "queued-traffic peak",
  "p99, mean and max stepSim overall and on repopulation-fire ticks",
  "wrecks suppressed by the 0.5 gate",
]);

/** The timing readings of a run, or void when the remote was shared. */
export type SoakTiming =
  | {
      readonly kind: "valid";
      readonly stepP99Ms: number;
      /** The remote GPU sample's frame p95, when one was taken. */
      readonly frameP95Ms: number | undefined;
    }
  | { readonly kind: "void" };

/** What the outcome rules read from a run. */
export interface SoakReading {
  readonly peakLiveEntities: number;
  readonly longestStarvationSeconds: number;
  readonly firingGates: number;
  readonly ceilingSkippedGates: number;
  readonly timing: SoakTiming;
}

/** A stop reason of D-01. */
export type SoakStop = "starvation" | "peak" | "cost";

/** The outcome of a reading. */
export type SoakOutcome =
  | { readonly kind: "stop"; readonly reasons: readonly SoakStop[] }
  | { readonly kind: "commit" }
  | { readonly kind: "retake" };

/**
 * D-01's outcome of a soak-world reading: a void timing is retaken (it neither
 * fires nor clears a rule); otherwise every rule that fires is a stop for the
 * owner, and no stop commits the limit.
 */
export function classifySoakReading(reading: SoakReading): SoakOutcome {
  if (reading.timing.kind === "void") return { kind: "retake" };
  const reasons: SoakStop[] = [];
  const skippedFraction =
    reading.firingGates === 0
      ? 0
      : reading.ceilingSkippedGates / reading.firingGates;
  if (
    reading.longestStarvationSeconds > STARVATION_WINDOW_SECONDS ||
    skippedFraction > STARVATION_SKIP_FRACTION
  ) {
    reasons.push("starvation");
  }
  if (reading.peakLiveEntities >= RAISE_PEAK_ENTITIES) reasons.push("peak");
  const frame = reading.timing.frameP95Ms;
  if (
    reading.timing.stepP99Ms > STEP_P99_BUDGET_MS ||
    (frame !== undefined && frame > FRAME_P95_BUDGET_MS)
  ) {
    reasons.push("cost");
  }
  return reasons.length === 0 ? { kind: "commit" } : { kind: "stop", reasons };
}

/**
 * The outcome of the worst-load reading: judged by the peak and cost rules
 * only, so starvation there is a reading, not a stop.
 */
export function classifyWorstLoadReading(reading: SoakReading): SoakOutcome {
  const outcome = classifySoakReading(reading);
  if (outcome.kind !== "stop") return outcome;
  const reasons = outcome.reasons.filter((reason) => reason !== "starvation");
  return reasons.length === 0 ? { kind: "commit" } : { kind: "stop", reasons };
}
