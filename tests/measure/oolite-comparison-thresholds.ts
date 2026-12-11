// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The thresholds of the comparison with headless Oolite (ROADMAP Phase 26,
 * criterion 4; QUAL-13, D-02, D-03; plan 26-01, Task 3), committed before any
 * comparison run.
 *
 * FROZEN. Its SHA-256 is pinned in `tests/guards/frozen-harness.test.ts`
 * (`PHASE_26_PINS`). Per D-02 the thresholds are never loosened after a run: a
 * later change is a tightening or a correction agreed by the model consensus.
 * A breach is classified under D-02 as a port defect (fixed with a test) or
 * another difference (reported, with a pending todo). The comparison runs
 * several tests per class and gate at 99 %, so a few failures by chance are
 * expected; they are classified as sampling noise (report and todo), never
 * answered by loosening. It imports nothing from `src/`.
 *
 * ## The samples
 *
 * Two systems (`COMPARISON_SYSTEMS`): Qudira (galaxy 0 system 116, an anarchy)
 * and Teanrebi (galaxy 0 system 18, government 7). At least
 * `MIN_RUNS_PER_SYSTEM` (20) runs per system on each side. Every time is game
 * time (Oolite's `clock.seconds`, Wegolite's ticks / 120), never wall time
 * (PITFALLS "How comparing against headless Oolite can mislead", item 3); a
 * run ends at `T_END_SECONDS` (300) on the game clock. The Oolite side runs
 * the probe of plan 26-04 in the reference container (docked player; the
 * universe keeps updating while docked), the Wegolite side the measure file of
 * plan 26-16 over the same systems.
 *
 * ## Exclusions, on both sides (`EXCLUDED_ROLES`, item 4 of the PITFALLS list)
 *
 * The player, asteroids, buoys, stations, thargoids, scavengers, shuttles,
 * miners, assassins, medium and heavy hunter leaders and every ship whose
 * group leader's primary role is `hunter-medium` or `hunter-heavy` (their
 * `hunter` wingmen), and rock hermits. Light hunters count by their group
 * leader's role (`hunter`), not by their own.
 *
 * Entities that are not ships are excluded too: cargo pods, missiles, escape
 * capsules and wreckage chunks (`cargopod`, `EQ_MISSILE`,
 * `EQ_HARDENED_MISSILE`, `escape-capsule`, `oolite-wreckage-chunk`). This is a
 * correction of 2026-12-11, agreed by the model consensus (2 of 2) after plan
 * 26-04 sampled Oolite and before any Wegolite comparison run: Oolite's probe
 * logs these entities as ships, while Wegolite holds pods and wreckage under
 * another kind and has no NPC missiles or escape capsules, so counting them
 * would breach by construction. The recorded samples keep the counts; a
 * comparison drops every class of them that `countedRole` excludes, on both
 * sides, and prints the dropped counts as a reading, never a verdict.
 *
 * ## The tests
 *
 * - T1, rates (deterministic). Every rate of Wegolite's `repopulatorRates`
 *   equals the rate the probe recorded from Oolite's
 *   `$repopulatorFrequencyIncoming` and `$repopulatorFrequencyOutgoing` within
 *   `RATE_RELATIVE_TOLERANCE` (1e-12) relative; a non-finite rate equals only
 *   the same non-finite rate (research Pitfall 3: never zero an `Infinity`).
 *   Two named exceptions (`T1_EXCEPTIONS`):
 *   1. Per D-03, the outgoing smuggler rate of a system with no system in
 *      range: only galaxy 7 system 162. Oolite divides by `locals.length` 0
 *      (`oolite-populator.js:326-327`, pin 7437f22) and records +Infinity;
 *      Wegolite records 0, the divergence the FIDELITY row of plan 26-05
 *      records. It is compared as that exact pair, not by the tolerance.
 *   2. The outgoing assassin rate of every system, recorded and not compared.
 *      Oolite's value is couriers x (Math.random() + Math.random()), plus
 *      couriers in a bottleneck, times 2 / (government + 1)
 *      (`oolite-populator.js:595-601`), so it differs per start-up; Wegolite
 *      replaces the two draws by their mean, and the assassins' gate is a cut.
 *      Plan 26-05 adds a structural check of the recorded value instead.
 * - T2, composition by class at `T_END_SECONDS`: |meanW - meanO| <=
 *   2 x sqrt(sW^2 / nW + sO^2 / nO) + 1 ship (`compositionWithinBound`;
 *   sample standard deviations).
 * - T3, gate firings per gate over [0, T_END_SECONDS]. A bucket is one ported
 *   gate, identified by its builder (both builders of a sub-branch gate) and
 *   its place kind. On the Oolite side a firing is a builder invocation made by
 *   the populator's `systemWillRepopulate` at the outermost builder depth (the
 *   initial population's calls and nested calls are not firings), logged by
 *   plan 26-04's probe, which wraps every ported builder (`_addAegisRaiders`
 *   included, whose gate has no debug line) and logs the builder, the place
 *   kind and the clock seconds, because `_debugR` is printed after the cap and
 *   is missing for the raiders. On the Wegolite side a firing is a listed gate
 *   with the outcome created, empty, ceiling-skipped or queue-full (a gate
 *   whose builder Oolite would have called). The two counts meet in the
 *   conditional binomial form of the two-sample Poisson test at
 *   `COMPARISON_ALPHA` (0.01) two-sided (`poissonCountsAgree`). Separately, a
 *   Wegolite-only draw-level check: per gate, the listed gates (draws passed)
 *   lie inside the 99 % central Poisson interval of the gate's rate times the
 *   number of fires (`poissonInterval`).
 * - T4, ships added by the repopulator by class over [0, T_END_SECONDS], with
 *   the T2 bound.
 * - T5, behaviour, for a class with at least `BEHAVIOUR_MIN_SHIPS` (20) ships
 *   on each side: the fraction in each behaviour bucket (attacking: a hostile
 *   target; bound for the station, the witchpoint or the planet: a destination
 *   within `BEHAVIOUR_DESTINATION_METRES` (10 km) of it; other) differs by at
 *   most `BEHAVIOUR_FRACTION_TOLERANCE` (0.25) (`behaviourFractionsAgree`).
 * - T6 (PITFALLS M8): the fraction of clean player arrivals at the Qudira
 *   witchpoint locked as a pirate's hostile target within
 *   `ATTACK_WINDOW_SECONDS` (120): a two-proportion test at 99 %
 *   (`proportionsAgree`). If the Oolite side cannot put the player in flight
 *   (assumption A8 of plan 26-04), T6 is reported as not measured and becomes
 *   a todo, never a pass (`T6_NOT_MEASURED`).
 */

/** One system of the comparison. */
export interface ComparisonSystem {
  readonly systemId: string;
  readonly name: string;
  readonly government: number;
}

/** Qudira (anarchy) and Teanrebi (government 7). */
export const COMPARISON_SYSTEMS: readonly ComparisonSystem[] = Object.freeze([
  Object.freeze({ systemId: "g0-s116", name: "Qudira", government: 0 }),
  Object.freeze({ systemId: "g0-s18", name: "Teanrebi", government: 7 }),
]);

/** The fewest runs per system on each side. */
export const MIN_RUNS_PER_SYSTEM = 20;

/** The end of a run on the game clock, in seconds. */
export const T_END_SECONDS = 300;

/** T1: the relative tolerance of a finite rate. */
export const RATE_RELATIVE_TOLERANCE = 1e-12;

/** T2 and T4: the standard errors of the bound. */
export const COMPOSITION_STANDARD_ERRORS = 2;

/** T2 and T4: the slack of the bound, in ships. */
export const COMPOSITION_SLACK_SHIPS = 1;

/** T3 and T6: the two-sided significance level (a 99 % test). */
export const COMPARISON_ALPHA = 0.01;

/** T5: the fewest ships of a class on each side for the class to be judged. */
export const BEHAVIOUR_MIN_SHIPS = 20;

/** T5: a ship is bound for a place when its destination lies this close to it. */
export const BEHAVIOUR_DESTINATION_METRES = 10_000;

/** T5: the largest difference of a behaviour bucket's fraction. */
export const BEHAVIOUR_FRACTION_TOLERANCE = 0.25;

/** T6: the window after a clean arrival in which a pirate's lock counts. */
export const ATTACK_WINDOW_SECONDS = 120;

/** T6's verdict when the Oolite side cannot fly the player: a todo, never a pass. */
export const T6_NOT_MEASURED = "not measured";

/** The behaviour buckets of T5. */
export const BEHAVIOUR_BUCKETS: readonly string[] = Object.freeze([
  "attacking",
  "boundForStation",
  "boundForWitchpoint",
  "boundForPlanet",
  "other",
]);

/**
 * The primary-role families excluded on both sides: a role is excluded when
 * it equals a family or starts with the family and a hyphen (`asteroid`,
 * `asteroid-alternative`; `buoy`, `buoy-witchpoint`; `thargoid`,
 * `thargoid-mothership`; `assassin-light`; `rockhermit-pirate`). The player and
 * the stations are excluded by kind, not by role.
 */
export const EXCLUDED_ROLES: readonly string[] = Object.freeze([
  "asteroid",
  "buoy",
  "thargoid",
  "thargon",
  "scavenger",
  "shuttle",
  "miner",
  "assassin",
  "hunter-medium",
  "hunter-heavy",
  "rockhermit",
  // Entities that are not ships (the correction of 2026-12-11).
  "cargopod",
  "EQ_MISSILE",
  "EQ_HARDENED_MISSILE",
  "escape-capsule",
  "oolite-wreckage-chunk",
]);

/** The group-leader roles whose wingmen are excluded with their leader. */
export const EXCLUDED_LEADER_ROLES: readonly string[] = Object.freeze([
  "hunter-medium",
  "hunter-heavy",
]);

/** The group-leader role by which light hunters are counted. */
export const LIGHT_HUNTER_LEADER_ROLE = "hunter";

/** One ship of a census, on either side. */
export interface CensusShip {
  readonly kind: "player" | "station" | "ship";
  readonly primaryRole: string;
  /** The primary role of the ship's group leader, or undefined without a group. */
  readonly leaderRole: string | undefined;
}

/**
 * The role a census ship is counted under, or undefined when it is excluded:
 * the player, a station, an excluded role family, or a wingman of an excluded
 * leader. A light hunter (a ship led by a `hunter`) counts under its leader's
 * role.
 */
export function countedRole(ship: CensusShip): string | undefined {
  if (ship.kind !== "ship") return undefined;
  if (inFamily(ship.primaryRole, EXCLUDED_ROLES)) return undefined;
  if (
    ship.leaderRole !== undefined &&
    EXCLUDED_LEADER_ROLES.includes(ship.leaderRole)
  ) {
    return undefined;
  }
  return ship.leaderRole === LIGHT_HUNTER_LEADER_ROLE
    ? LIGHT_HUNTER_LEADER_ROLE
    : ship.primaryRole;
}

/** A role equal to a family, or the family followed by a hyphen. */
function inFamily(role: string, families: readonly string[]): boolean {
  return families.some(
    (family) => role === family || role.startsWith(`${family}-`),
  );
}

/** One rate key: the direction table and the key within it. */
export interface RateKey {
  readonly direction: "incoming" | "outgoing";
  readonly key: string;
}

/** A T1 exception: compared as an exact pair, or recorded and not compared. */
export type T1Exception =
  | {
      readonly kind: "pair";
      readonly rate: RateKey;
      /** The systems the pair applies to. */
      readonly systemIds: readonly string[];
      readonly oolite: number;
      readonly wegolite: number;
      readonly reason: string;
    }
  | {
      readonly kind: "recordedNotCompared";
      readonly rate: RateKey;
      /** Every system. */
      readonly systemIds: "all";
      readonly reason: string;
    };

/** T1's two named exceptions. */
export const T1_EXCEPTIONS: readonly T1Exception[] = Object.freeze([
  Object.freeze({
    kind: "pair",
    rate: Object.freeze({ direction: "outgoing", key: "traderSmugglers" }),
    systemIds: Object.freeze(["g7-s162"]),
    oolite: Number.POSITIVE_INFINITY,
    wegolite: 0,
    reason:
      "D-03: no system in range, Oolite divides by locals.length 0 " +
      "(oolite-populator.js:326-327); FIDELITY row of plan 26-05",
  }),
  Object.freeze({
    kind: "recordedNotCompared",
    rate: Object.freeze({ direction: "outgoing", key: "assassins" }),
    systemIds: "all",
    reason:
      "Oolite draws it with Math.random() + Math.random() per start-up " +
      "(oolite-populator.js:595-601); Wegolite uses their mean; the gate is a cut",
  }),
] satisfies readonly T1Exception[]);

/**
 * T1: a Wegolite rate equals the recorded Oolite rate. Finite rates agree
 * within `RATE_RELATIVE_TOLERANCE` of the larger magnitude; a non-finite rate
 * agrees only with the same non-finite rate (NaN agrees with nothing).
 */
export function ratesAgree(wegolite: number, oolite: number): boolean {
  if (!Number.isFinite(wegolite) || !Number.isFinite(oolite)) {
    return wegolite === oolite;
  }
  const scale = Math.max(Math.abs(wegolite), Math.abs(oolite));
  return Math.abs(wegolite - oolite) <= RATE_RELATIVE_TOLERANCE * scale;
}

/** A sample of per-run counts, summarised. */
export interface SampleSummary {
  readonly mean: number;
  /** The sample standard deviation (n - 1 in the denominator). */
  readonly sd: number;
  readonly n: number;
}

/** The mean, sample standard deviation and size of a sample of at least two. */
export function summarise(sample: readonly number[]): SampleSummary {
  const n = sample.length;
  if (n < 2) {
    throw new Error(`a sample needs at least two values, got ${n}`);
  }
  const mean = sample.reduce((sum, value) => sum + value, 0) / n;
  const squares = sample.reduce(
    (sum, value) => sum + (value - mean) * (value - mean),
    0,
  );
  return { mean, sd: Math.sqrt(squares / (n - 1)), n };
}

/**
 * T2 and T4: the two means differ by at most
 * 2 x sqrt(sW^2 / nW + sO^2 / nO) + 1 ship.
 */
export function compositionWithinBound(
  wegolite: SampleSummary,
  oolite: SampleSummary,
): boolean {
  const standardError = Math.sqrt(
    (wegolite.sd * wegolite.sd) / wegolite.n +
      (oolite.sd * oolite.sd) / oolite.n,
  );
  const bound =
    COMPOSITION_STANDARD_ERRORS * standardError + COMPOSITION_SLACK_SHIPS;
  return Math.abs(wegolite.mean - oolite.mean) <= bound;
}

/** Event counts over an exposure (runs x game seconds, or fires). */
export interface PoissonCount {
  readonly count: number;
  readonly exposure: number;
}

/**
 * T3: the two-sample Poisson test in its conditional binomial form. Given
 * the total k = kW + kO, kW is Binomial(k, eW / (eW + eO)) under equal rates;
 * the two-sided p-value is twice the smaller tail, at most 1. The counts agree
 * when the p-value is at least `COMPARISON_ALPHA`.
 */
export function poissonCountsAgree(
  wegolite: PoissonCount,
  oolite: PoissonCount,
): boolean {
  const total = wegolite.count + oolite.count;
  if (total === 0) return true;
  const p = wegolite.exposure / (wegolite.exposure + oolite.exposure);
  const pmf = binomialPmf(total, p);
  const lower = sum(pmf.slice(0, wegolite.count + 1));
  const upper = sum(pmf.slice(wegolite.count));
  const pValue = Math.min(1, 2 * Math.min(lower, upper));
  return pValue >= COMPARISON_ALPHA;
}

/**
 * T3's draw-level check: the central interval of a Poisson count with the
 * given mean at 1 - `COMPARISON_ALPHA` confidence: the smallest k whose
 * cumulative probability reaches alpha / 2, and the smallest k whose
 * cumulative probability reaches 1 - alpha / 2.
 */
export function poissonInterval(mean: number): readonly [number, number] {
  if (mean === 0) return [0, 0];
  const lowerTail = COMPARISON_ALPHA / 2;
  const upperTail = 1 - COMPARISON_ALPHA / 2;
  let k = 0;
  let term = Math.exp(-mean);
  let cumulative = term;
  let low: number | undefined;
  for (;;) {
    if (low === undefined && cumulative >= lowerTail) low = k;
    if (cumulative >= upperTail) return [low ?? k, k];
    k += 1;
    term *= mean / k;
    cumulative += term;
  }
}

/** One side's T5 reading of a class: ships per behaviour bucket. */
export type BehaviourCounts = Readonly<Record<string, number>>;

/**
 * T5: the class is judged only with at least `BEHAVIOUR_MIN_SHIPS` ships on
 * each side ("unjudged"); then every bucket's fraction differs by at most
 * `BEHAVIOUR_FRACTION_TOLERANCE`.
 */
export function behaviourFractionsAgree(
  wegolite: BehaviourCounts,
  oolite: BehaviourCounts,
): "agree" | "differ" | "unjudged" {
  const totalW = BEHAVIOUR_BUCKETS.reduce((s, b) => s + (wegolite[b] ?? 0), 0);
  const totalO = BEHAVIOUR_BUCKETS.reduce((s, b) => s + (oolite[b] ?? 0), 0);
  if (totalW < BEHAVIOUR_MIN_SHIPS || totalO < BEHAVIOUR_MIN_SHIPS) {
    return "unjudged";
  }
  const differ = BEHAVIOUR_BUCKETS.some(
    (bucket) =>
      Math.abs(
        (wegolite[bucket] ?? 0) / totalW - (oolite[bucket] ?? 0) / totalO,
      ) > BEHAVIOUR_FRACTION_TOLERANCE,
  );
  return differ ? "differ" : "agree";
}

/** Successes out of trials. */
export interface Proportion {
  readonly successes: number;
  readonly trials: number;
}

/**
 * T6: the pooled two-proportion z test at `COMPARISON_ALPHA` two-sided. The
 * proportions agree when |z| is at most the 99.5th percentile of the standard
 * normal, 2.5758293035489; equal proportions always agree.
 */
export function proportionsAgree(
  wegolite: Proportion,
  oolite: Proportion,
): boolean {
  const pW = wegolite.successes / wegolite.trials;
  const pO = oolite.successes / oolite.trials;
  if (pW === pO) return true;
  const pooled =
    (wegolite.successes + oolite.successes) / (wegolite.trials + oolite.trials);
  const standardError = Math.sqrt(
    pooled * (1 - pooled) * (1 / wegolite.trials + 1 / oolite.trials),
  );
  return Math.abs(pW - pO) / standardError <= Z_TWO_SIDED_99;
}

/** The 99.5th percentile of the standard normal distribution. */
const Z_TWO_SIDED_99 = 2.5758293035489;

/** The Binomial(n, p) probabilities of 0..n, computed in log space. */
function binomialPmf(n: number, p: number): number[] {
  if (p === 0 || p === 1) {
    return Array.from({ length: n + 1 }, (_, k) =>
      (p === 0 ? k === 0 : k === n) ? 1 : 0,
    );
  }
  const logs: number[] = [];
  let logChoose = 0;
  for (let k = 0; k <= n; k += 1) {
    if (k > 0) logChoose += Math.log((n - k + 1) / k);
    logs.push(logChoose + k * Math.log(p) + (n - k) * Math.log(1 - p));
  }
  return logs.map((value) => Math.exp(value));
}

/** The sum of the values. */
function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
