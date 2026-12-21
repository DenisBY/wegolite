// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The companion ejection run's worlds, schedule, cohorts and floors (Phase
 * 32, plan 32-14, Task 3 step 2), committed alone, after the staging proofs
 * (`./ejection-staging.measure.ts`) and before the run
 * (`./ejection-soak.measure.ts`) exists.
 *
 * FROZEN from its first run: a rule here is never loosened to fit a result.
 * A run that misses a rule is reported with its numbers.
 *
 * The traffic run (`tests/acceptance/traffic.traffic.ts`) parks the player
 * and watches whatever the world does, so on its own it may see no
 * abandonment at all. This run carries the evidence of Phase 32's success
 * criterion 2: it starts fights with the staging module
 * (`./ejection-staging.ts`) on two worlds, moves a few capsules close to the
 * body each one selected, and judges every hulk and capsule that occurs.
 */

import type { ShipClass } from "./ejection-staging.js";

/** One world of the run: a system at a lifecycle epoch. */
export interface EjectionSoakWorld {
  readonly systemId: string;
  readonly name: string;
  readonly government: number;
  readonly epoch: number;
  readonly label: string;
}

/**
 * The worlds, in run order. Dizaoner at epoch 2 is the census peak
 * (`tests/measure/repop-soak-rules.ts:23-25`, `:96-103`;
 * `tests/acceptance/thresholds-traffic.ts:97-99`); Lave at epoch 1 is the
 * player's first system, a quiet one.
 */
export const EJECTION_SOAK_WORLDS: readonly EjectionSoakWorld[] = Object.freeze(
  [
    {
      systemId: "g0-s166",
      name: "Dizaoner",
      government: 2,
      epoch: 2,
      label:
        "galaxy 0 system 166, government 2, epoch 2, the census peak of 134 ships; not an anarchy",
    },
    {
      systemId: "g0-s7",
      name: "Lave",
      government: 3,
      epoch: 1,
      label: "galaxy 0 system 7, government 3, epoch 1",
    },
  ],
);

/** The steps of one run: 10 simulated minutes at 120 steps a second (plan 32-14). */
export const EJECTION_SOAK_TICKS = 72_000;

/**
 * The runs per world, with the same staging, so R8 of the traffic rules
 * compares their final hashes (`tests/acceptance/thresholds-traffic.ts`). The
 * floors count the first run of each world.
 */
export const EJECTION_SOAK_RUNS = 2;

/** The commit of the staging module and its proofs, whose remote run named the proven classes. */
export const STAGING_COMMIT = "0a16104a55f6f991d4772badbb0b580c7d1ea7f7";

/**
 * The classes whose staging proof passed at `STAGING_COMMIT` (remote run of
 * `./ejection-staging.measure.ts`, 2026-12-21): only these carry a per-class
 * floor. A class is unproven for one of two accepted reasons, "no pair" and
 * "the primitive does not hold"; among the latter,
 * "the primitive does not hold near the station" names a plain pirate,
 * fighter or freighter attacker, taken only when no interceptor-tree ship was
 * eligible, that flees inside 51,200 m of the main station, as Oolite's own
 * pirates break off near a hostile station (`oolite-priorityai.js:1667-1672`).
 */
export const PROVEN_CLASSES: readonly ShipClass[] = Object.freeze([
  "trader mother",
]);

/**
 * The unproven classes with the reason their proof is skipped for. They are
 * readings: the run prints their abandonments and holds every hulk of theirs
 * to its cohort's rule, and the unit cases carry their rules, plan 32-07's
 * `tests/sim/world/abandon.test.ts` and
 * `tests/sim/world/abandon.property.test.ts` and plan 32-09's
 * `tests/sim/world/self-destruct.test.ts`.
 */
export const UNPROVEN_CLASSES: Readonly<
  Partial<Record<ShipClass, "no pair" | "the primitive does not hold">>
> = Object.freeze({
  escort: "no pair",
  pirate: "the primitive does not hold",
  police: "the primitive does not hold",
  defender: "no pair",
});

/** A schedule of step boundaries: `first`, then every `every` ticks up to `last`. */
export interface Schedule {
  readonly first: number;
  readonly every: number;
  readonly last: number;
}

/**
 * The defender schedule. A defender exists only when the station fights,
 * which a parked player never causes
 * (`tests/acceptance/thresholds-traffic.ts:79-84`), so at tick 1,200 the run
 * calls `stageDefender`, then `engageDefender` at the first boundary at which
 * the released defender's `launchEndTick` is 0. It stages again every 7,200
 * ticks (60 s) up to tick 36,000 while no defender has abandoned and none is
 * alive or queued. Every answer (`queued`, `refused`, `targetLost`) and every
 * skip ("no attacker that fights near the station") is printed.
 */
export const DEFENDER_SCHEDULE: Schedule = Object.freeze({
  first: 1_200,
  every: 7_200,
  last: 36_000,
});

/**
 * The fight rotation. From tick 2,400, every 3,600 ticks (30 s) up to tick
 * 30,000, a staging round takes the fight classes with no abandonment yet, in
 * the order of `FIGHT_CLASSES` (`./ejection-staging.ts`) and starting after
 * the class the previous round staged, and stages the first one for which
 * `pairFor` gives a pair (the first victim of the class in id order that has
 * an attacker), through `stageFight`. Every class it skips is printed with
 * `pairFor`'s reason (no eligible victim, no hostile attacker, or no attacker
 * that fights near the station). The readings keep the abandonments of
 * natural fights and of staged ones apart.
 */
export const FIGHT_ROTATION: Schedule = Object.freeze({
  first: 2_400,
  every: 3_600,
  last: 30_000,
});

/**
 * The capsule placement. A capsule first thinks at its launch tick + 1 and
 * picks its body by `configurationSelectShuttleDestination`
 * (`oolite-priorityai.js:4269-4316`: only bodies farther than its collision
 * radius + 10 km; the near list within 5 planet radii, else the far list; one
 * random pick). At each step boundary the run reads each new capsule's
 * `readSlot(capsule.ai.params, "stn")` and `readSlot(capsule.ai.params,
 * "pln")` (`src/sim/ai/priority/state.ts:225-234`, `:482`).
 *
 * Of the capsules launched before tick `launchedBefore` and not in tow, the
 * first `stationCapsules` per run whose `stn` names the main station are
 * moved to `stationDistance` metres from the station's centre, inside the
 * 25,600 m scanner range, so `conditionSelectedStationNearby` sends them to
 * dock (`oolite-shuttleAI.js:30-97`, `oolite-priorityai.js:1963-1971`); and
 * the first `planetCapsules` whose `pln` names a planet to `planetAltitude`
 * metres above that planet's surface, from where it approaches to the radius
 * + 100 m and lands (`oolite-priorityai.js:1945-1948`, `:4624-4632`,
 * `:3388-3395`). Each is moved along the line from the body's centre to the
 * capsule, position only, once per capsule.
 */
export const CAPSULE_PLACEMENT = Object.freeze({
  launchedBefore: 36_000,
  stationCapsules: 2,
  planetCapsules: 1,
  stationDistance: 3_000,
  planetAltitude: 3_000,
});

/**
 * The self-destruct cohort's trees. The cohort is judged from what the
 * `shouldAbandon` wrapper records before it calls the real function (the
 * ship's class, scan class, tree and launch state), since the hand-off of
 * plan 32-07 then clears the AI and makes the hulk CLASS_CARGO. It is every
 * hulk whose ship flew a police tree, or the `defense-ship` tree with scan
 * class CLASS_POLICE (the trees that set `selfDestructAbandonedShip`, plan
 * 32-09; `src/sim/ai/priority/flags.ts`), abandoned at tick T at or after its
 * launch end, with an active `shipLaunchedEscapePod` handler.
 */
export const SELF_DESTRUCT_TREES = Object.freeze({
  police: ["police", "police-station-patrol", "police-witchpoint-patrol"],
  defender: { tree: "defense-ship", scanClass: "CLASS_POLICE" },
} as const);

/**
 * The self-destruct rule: a hulk of the cohort is destroyed at exactly T +
 * 1,200 (10 s, `src/sim/world/control-impl.ts:115`,
 * `oolite-priorityai.js:5583-5588`) with no killer and no kill-credit or
 * bounty event, unless any destruction of it is observed before T + 1,200,
 * whoever or whatever caused it (a `shipDestroyed` for it with or without a
 * killer, the heat's included, `src/sim/combat/ledger.ts:462-473`); such an
 * earlier end is printed and exempt. A police ship that abandons before its
 * launch ends gets no self-destruct tick (plan 32-09) and follows the
 * survival rule.
 */
export const SELF_DESTRUCT_DELAY_TICKS = 1_200;

/**
 * The survival rule: every hulk outside the self-destruct cohort is never
 * retired, never given a self-destruct tick, and alive at T + 21,601 unless a
 * `shipDestroyed` event ended it before. 21,600 steps is R5's idle window of
 * the traffic rules (`tests/acceptance/thresholds-traffic.ts:132`), so a hulk
 * alive a step later has drifted through a whole window.
 *
 * A handlerless hulk is held to this rule and belongs to neither cohort: a
 * hulk whose ship had no active `shipLaunchedEscapePod` handler when it
 * abandoned (as the wrapper records it before the hand-off). The start-up
 * think at a launch end runs `setPriorities`
 * (`src/sim/world/departure.ts:758-778`,
 * `src/sim/ai/priority/trees.ts:1506-1510`), which clears the handler set
 * until the ship's next reconsideration
 * (`src/sim/ai/priority/engine.ts:186-198`), and an event delivered then
 * finds no handler (`engine.ts:456-470`), as in Oolite's `setPriorities`
 * (`oolite-priorityai.js:567-583`). No response ran, so it is never given a
 * self-destruct tick. It is printed apart and counts toward neither cohort's
 * floor.
 *
 * A hulk whose T + 1,200 or T + 21,601 lies past the horizon is checked up to
 * the horizon only.
 */
export const SURVIVAL_TICKS = 21_601;

/**
 * The floors, counted over the first run of each world.
 *
 * - `abandonments`: hit-triggered abandonments over both worlds, each a
 *   `shouldAbandon` pass on a real hit (none injected);
 * - `perProvenClass`: of those, for each class of `PROVEN_CLASSES`;
 * - `placedDocked`, `placedLanded`: placed capsules retired `docked` and
 *   `landed`;
 * - `survivalObserved`: survival-cohort hulks observed alive at T + 21,601;
 * - `selfDestructObserved`: self-destruct-cohort hulks fully observed
 *   (abandoned at or after the launch end with an active handler, not
 *   destroyed earlier, and destroyed on time at T + 1,200 with no killer).
 *   This floor applies only when at least one of the police and defender
 *   staging proofs passed, the two classes that feed the cohort
 *   (`SELF_DESTRUCT_FLOOR_APPLIES`). When neither passed it is a reading: the
 *   cohort's rule still judges every such hulk that occurs, and plan 32-09's
 *   unit cases (`tests/sim/world/self-destruct.test.ts`) carry the
 *   self-destruct's rules.
 */
export const EJECTION_SOAK_FLOORS = Object.freeze({
  abandonments: 8,
  perProvenClass: 1,
  placedDocked: 1,
  placedLanded: 1,
  survivalObserved: 1,
  selfDestructObserved: 1,
});

/**
 * Whether the self-destruct floor applies: false, because neither the police
 * nor the defender staging proof passed at `STAGING_COMMIT` (see
 * `UNPROVEN_CLASSES`). The fallback is `tests/sim/world/self-destruct.test.ts`.
 */
export const SELF_DESTRUCT_FLOOR_APPLIES: boolean = (
  ["police", "defender"] as const
).some((cls) => PROVEN_CLASSES.includes(cls));

/**
 * The instrumentation. The debris gate is `shouldAbandon`'s last check
 * (`debrisAdmitted`, plan 32-07, `src/sim/world/abandon.ts`), so a refused
 * capsule launch is counted there, not at the spawn. The peak live entity
 * count and the peak `occupiedRoom` (live entities plus queued traffic and
 * patrols, `tests/acceptance/traffic-run.ts:150`) are read apart.
 */
export const EJECTION_SOAK_READINGS = Object.freeze([
  "peak live entities",
  "peak occupiedRoom",
  "debris-gate refusals of capsules",
  "abandonments per class, natural and staged apart",
  "staging rounds with each skipped class and its reason",
  "defender staging answers and skips",
  "self-destruct-cohort hulks exempt for an earlier end",
  "handlerless hulks",
  "whether the self-destruct floor applied",
  "placements",
  "readings.shipsPerTree.shuttle",
] as const);
