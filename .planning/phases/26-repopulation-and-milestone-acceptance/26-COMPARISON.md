# Phase 26: the repopulation compared with headless Oolite

Plan 26-16, 2026-12-11. ROADMAP Phase 26 criterion 4; QUAL-13, WORLD-19; decisions D-02 and D-03
(`26-CONTEXT.md`).

**Verdict.** Every judged test agrees with Oolite within the thresholds frozen before the first run, except
five T5 behaviour rows. None of the five traces to a clear port error: two are explained by recorded
divergences (no NPC sun-skimming, E-321; no rock hermit, E-203), the rest are left as measured differences,
each with a pending todo. No port bug was found, so no code changed after the measurement.

## Method

- **Thresholds.** `tests/measure/oolite-comparison-thresholds.ts` (plan 26-01, frozen and pinned by
  `tests/guards/frozen-harness.test.ts`): T1 to T6 as pure functions, `MIN_RUNS_PER_SYSTEM` 20,
  `T_END_SECONDS` 300, `ATTACK_WINDOW_SECONDS` 120, the behaviour buckets (`BEHAVIOUR_DESTINATION_METRES`
  10 km, `BEHAVIOUR_MIN_SHIPS` 20), `T1_EXCEPTIONS` (D-03). Unchanged by this plan.
- **Oolite side.** `tests/measure/oolite-repop-samples.ts` (plan 26-04, frozen): 20 composition runs per
  system and 20 arrival runs, Oolite 1.93.1-255 in the reference container (image
  `wegolite-oolite-reference:1.93.1-255`, ID `f59a379015e8`). The 25 scripts the comparison reads were
  hashed inside the image and equal the checkout at pin `7437f22` (`tools/oolite-reference/README.md`,
  "Repopulation comparison (Phase 26)"): `oolite-populator.js` `96a734a6…`, `oolite-priorityai.js`
  `fc3fe2a7…`, `oolite-stationAI.js` `4868185c…`, and the 22 AI files listed there.
- **Wegolite side.** `tests/measure/oolite-comparison.measure.ts` (this plan), the Node twin
  (`tests/helpers/ai-world.ts`) with repopulation on, run by hand on the remote test machine
  (`vitest.measure.config.ts`, outside every gate).
- **Systems.** Qudira (g0-s116, anarchy) and Teanrebi (g0-s18, corporate state), the frozen
  `COMPARISON_SYSTEMS`.
- **Runs.** 20 composition runs per system at the lifecycle epochs 1 to 20, and a repeat of epoch 1 that
  must match exactly; 20 arrival runs at Qudira, epochs 1 to 20. No run was dropped.
- **Window.** From the world's first step to 300 s of game clock, a census every 20 s (0, 20, ..., 300),
  as the probe's. T4 counts a ship at its first census after the one at 0, as the Oolite side does.
- **Player.** Composition runs: the player at rest 4 scanner ranges off the plane of the witchpoint, the
  planet and the sun (Oolite's player was docked; nothing sees either). A ship that targets it would make
  the run not a reading and fail it: none did. Arrival runs: the player is put at an exit point drawn as
  the probe draws it (`PlayerEntity.m:6913-6927`; 1.02 to 11.7 km from the buoy over the 20 epochs),
  facing the planet, at the launch speed (175 m/s), idle, with an empty hold of its real capacity (a
  pirate victim needs a hold, `oolite-priorityai.js:2295-2304`), energy refilled every 0.25 s.
- **Exclusions.** The frozen `countedRole`: the player, asteroids, buoys, stations, thargoids, scavengers,
  shuttles, miners, assassins, medium and heavy hunter leaders and their `hunter` wingmen, rock hermits, and
  every entity that is not a ship (`cargopod`, missiles, escape capsules, wreckage chunks; the 2026-12-11
  consensus correction). On the Wegolite side only `kind === "ship"` is admitted. Dropped at 300 s, a
  reading: Qudira Wegolite 52 cargo, Oolite 63 `cargopod`; Teanrebi Wegolite 22 cargo, Oolite 24 `cargopod`
  and 1 escape capsule. Police and wingmen stay separate classes (the frozen rule reads the primary role).
- **The light-hunter rule.** A ship whose group leader's primary role is `hunter` counts as `hunter`
  (`LIGHT_HUNTER_LEADER_ROLE`); on the Wegolite side the leader is `WorldView.groupLeader` of the ship's
  group.
- **T3's firing, both sides.** Oolite: a gate whose draw passed and whose builder ran, keyed
  `<builders>@<place>` by the probe (`gateFirings`). Wegolite: a listed gate whose outcome is `created`,
  `empty`, `ceiling-skipped` or `queue-full` (the builder ran in Oolite's terms); never `cap-skipped` or
  `cut`. The exposure is runs x 300 s on both sides. An Oolite firing of a ported builder at a place no
  ported gate has (a pirate group launched from a rock hermit) is judged as its own bucket against 0. Cut
  gates are printed, not judged. The draw-level check compares every gate's listed count with
  `poissonInterval(rate x fires)`.
- **T5.** Judged on both Oolite readings: the census at 300 s (each ship once) and the censuses from 20 s
  pooled. A ship's bucket: `attacking` if it has a hostile target, else its destination within 10 km of the
  station, the witchpoint or the planet's centre, else `other`.
- **T6.** An attack is a live ship of the category `oolite-pirate` whose target is the player with a hostile
  target, read every 0.25 s for 120 s.
- **Determinism.** The measure was run twice on the remote (commit `01f526da`); both runs printed the same
  tables and the same per-run lines byte for byte, and each repeat of epoch 1 matched its first run.

## Results

| Test | What                                                     | Qudira                                     | Teanrebi                                    | Verdict                    |
| ---- | -------------------------------------------------------- | ------------------------------------------ | ------------------------------------------- | -------------------------- |
| T1   | Rates: 35 recorded fixtures and the two sampled tables   | 28 compared, 0 misses                      | 28 compared, 0 misses                       | agree (37 of 37 tables)    |
| T2   | Composition at 300 s, per class                          | 14 classes within                          | 16 classes within                           | agree                      |
| T3   | Gate firings, per ported bucket                          | 22 buckets agree                           | 20 buckets agree                            | agree                      |
| T4   | Ships added after 0, per class                           | 12 classes within                          | 14 classes within                           | agree                      |
| T5   | Behaviour buckets, per class, two readings               | 2 rows differ (courier, smuggler, pooled)  | 3 rows differ (courier, light freighter pooled; medium fighter at 300 s) | 5 rows differ, classed below |
| T6   | Pirate attack on a clean arrival at Qudira within 120 s  | Wegolite 0 of 20, Oolite 3 of 20           | not measured (Qudira only)                  | agree                      |

T1 holds D-03's one pair: g7-s162's outgoing smugglers, Wegolite 0 against Oolite `+Infinity`, the only
"pairs" entry. The assassin rate is recorded, not compared ("not compared" 1 per table).

T6 agrees by the frozen test, but the Wegolite side saw no attack at all, where Oolite's three came at 31.1,
32.2 and 56.7 s (`pirate`, `pirate`, `pirate-medium-freighter`). It is inside the threshold, so it is no
failure; it stays a reading for the arrival acceptance (Pitfall M8).

### Queue-full count per gate (a reading, not a test)

0 for every gate in both systems over 300 fires each: the station traffic queue bound of plan 26-09 refused
nothing in these runs.

### Draw-level check (a reading)

59 of 60 gate rows are inside their 99 % interval. Outside: Teanrebi gate 15 `_addFreighter@station`,
listed 29 against 15.27 expected (6..26); see difference 6 below.

## Differences and their D-02 class

| #   | Where                                                         | Numbers (Wegolite against Oolite)                                                                                     | D-02 class                                   | Todo                                                                                                 |
| --- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | T5 pooled, Qudira, `trader-courier`                           | n 262 / 299; boundForStation 0.50 / 0.10, other 0.13 / 0.59                                                           | recorded divergences E-321, E-203            | [courier destinations](../../todos/pending/2026-12-11-repop-comparison-courier-destinations.md)       |
| 2   | T5 pooled, Teanrebi, `trader-courier`                         | n 233 / 292; boundForStation 0.60 / 0.12, other 0.03 / 0.69                                                           | recorded divergence E-321                    | [courier destinations](../../todos/pending/2026-12-11-repop-comparison-courier-destinations.md)       |
| 3   | T5 pooled, Qudira, `trader-smuggler`                          | n 195 / 114; boundForPlanet 0.87 / 0.50, other 0.07 / 0.49                                                            | not a clear port bug; few ships              | [smuggler behaviour](../../todos/pending/2026-12-11-repop-comparison-smuggler-behaviour.md)           |
| 4   | T5 at 300 s, Teanrebi, `pirate-medium-fighter`                | n 25 / 33; attacking 0.28 / 0.48                                                                                      | not traced to a port error                   | [Teanrebi pirates](../../todos/pending/2026-12-11-repop-comparison-teanrebi-pirates.md)               |
| 5   | T5 pooled, Teanrebi, `pirate-light-freighter`                 | n 96 / 199; attacking 0.05 / 0.29, boundForWitchpoint 0 / 0.10                                                        | not traced to a port error                   | [Teanrebi pirates](../../todos/pending/2026-12-11-repop-comparison-teanrebi-pirates.md)               |
| 6   | Draw-level, Teanrebi gate 15 (reading)                        | 29 listed against 15.27 expected                                                                                      | sampling noise                               | [station freighter draws](../../todos/pending/2026-12-11-repop-comparison-station-freighter-draws.md) |
| 7   | Composition at 0, Teanrebi, `pirate` (reading)                | 7.95 / 4.85, difference 3.10 over the bound 2.60 (at 300 s: 7.80 / 5.25, within)                                       | not traced to a port error                   | [Teanrebi pirates](../../todos/pending/2026-12-11-repop-comparison-teanrebi-pirates.md)               |
| 8   | T3, Qudira, pirate groups launched from a station             | `_addIndependentPirate@station` 0 / 4, `_addLightPirateLocal+_addLightPirateOutbound@station` 0 / 1; both agree as buckets | recorded divergences E-203, E-399 (no rock hermit; every pirate launch at the planet) | none (agrees; the divergences are recorded)                                                          |

Evidence:

- **1 and 2, couriers.** In the raw Oolite logs (`/home/opencode/oolite-probes/runs-26-04`, read only, not
  committed) the "other" courier destinations sit exactly on the sun's centre: 75 of 175 censuses at Qudira
  (dW 1428310, dP 1009750, dS 1054073, the sun's distances in Wegolite's layout) and 202 of 202 at Teanrebi
  (dW 1773001, dP 1219812, dS 1175662). That is `configurationSetDestinationToSunskimStart`
  (`oolite-priorityai.js:4662-4671`, destination `system.sun.position`), reached from
  `templateWitchspaceJumpOutbound` (`:6443-6466`). Wegolite has no NPC sun-skimming (E-321,
  `src/sim/ai/priority/conditions-route.ts:234`), so the courier falls through to the nearest friendly
  station. Qudira's other 30 "other" censuses sit on one fixed point in two different runs (dW 1049571,
  dP 548260, dS 593576), most likely the off-lane rock hermit (`oolite-populator.js:188-210`, E-203). The
  ports of `_addCourierShort` and `_addCourierLong` (`src/sim/world/population/traders.ts:332-395`) and of
  `conditionCargoIsProfitableHere` (`conditions-route.ts:290`, `oolite-priorityai.js:2500-2523`) read as
  Oolite's.
- **3, smugglers.** One ship is counted up to 15 times. Qudira's Oolite side has 8 smugglers past 20 s: 3
  almost always `boundForPlanet`, 5 mostly "other" on moving destinations (leaving a target's vicinity after
  the smuggler's caution scan, `oolite-traderAI.js:43-50`). Wegolite's smugglers flee too (`FLEE_TARGET` in a
  diagnostic dump), but less of the time. No predicate was found that differs. Teanrebi agrees; its Oolite
  "other" is mostly one fixed point (the rock hermit, "for smugglers to dock at", `oolite-populator.js:188`).
- **4, 5 and 7, Teanrebi pirates.** The initial population is replay-exact against Oolite's script under
  recorded draws (`tests/sim/world/population/plan.oracle.test.ts`); Oolite's census at 0 is taken 0.7 s
  after start-up, before any fight. Known differences in the same direction: E-401 (a planet pack leader's
  escort capacity), the pack fighters' unexplained thinning in Oolite (plan 26-10), NPCs flying through the
  planet (todo of 2026-11-10). No Oolite line and Wegolite line were found that differ.
- **6, gate 15.** The 29 are the gate's own stateless draws for these 20 world seeds, recomputed outside
  the run; over 30,000 other (seed, roll) pairs the same draw passes at 0.0520 against 0.0509 (sd 0.0013).
  One row of 60 outside a 99 % interval is about what chance gives.
- **8, pirates from a station.** Oolite's `_pirateLaunch` picks a pirate or chaotic station such as a rock
  hermit; Wegolite places no hermit (E-203) and launches every pirate group at the planet (E-399). The
  buckets agree against 0 by T3.

A difference the station traffic queue bound explains: none (no `queue-full`).

## Port bugs

No port bug found. No difference beyond the thresholds traced to a clear error in the port (a wrong rate,
a missing role, a misread cap), so Task 3 of plan 26-16 changed no code under `src/sim/`, no test failed
first, no FIDELITY.md row moved and the verdicts above stand unchanged (no rerun needed). The one
classification left open to doubt, the Qudira smugglers (difference 3), is recorded as not a clear port
bug with its own todo; a later measurement can still reclassify it.

## Appendix: the printed tables

The tables as the measure printed them (both remote runs identical), class means with the standard
deviation in brackets.
### T1 rates

| table | compared | pairs | not compared | misses | verdict |
| --- | --- | --- | --- | --- | --- |
| fixture g0-s219 | 28 | 0 | 1 | none | agree |
| fixture g0-s29 | 28 | 0 | 1 | none | agree |
| fixture g0-s4 | 28 | 0 | 1 | none | agree |
| fixture g0-s7 | 28 | 0 | 1 | none | agree |
| fixture g0-s92 | 28 | 0 | 1 | none | agree |
| fixture g1-s185 | 28 | 0 | 1 | none | agree |
| fixture g1-s189 | 28 | 0 | 1 | none | agree |
| fixture g1-s219 | 28 | 0 | 1 | none | agree |
| fixture g1-s227 | 28 | 0 | 1 | none | agree |
| fixture g1-s26 | 28 | 0 | 1 | none | agree |
| fixture g1-s56 | 28 | 0 | 1 | none | agree |
| fixture g2-s134 | 28 | 0 | 1 | none | agree |
| fixture g2-s138 | 28 | 0 | 1 | none | agree |
| fixture g2-s35 | 28 | 0 | 1 | none | agree |
| fixture g2-s49 | 28 | 0 | 1 | none | agree |
| fixture g2-s60 | 28 | 0 | 1 | none | agree |
| fixture g3-s123 | 28 | 0 | 1 | none | agree |
| fixture g3-s13 | 28 | 0 | 1 | none | agree |
| fixture g3-s173 | 28 | 0 | 1 | none | agree |
| fixture g3-s239 | 28 | 0 | 1 | none | agree |
| fixture g3-s71 | 28 | 0 | 1 | none | agree |
| fixture g4-s134 | 28 | 0 | 1 | none | agree |
| fixture g4-s18 | 28 | 0 | 1 | none | agree |
| fixture g4-s20 | 28 | 0 | 1 | none | agree |
| fixture g5-s121 | 28 | 0 | 1 | none | agree |
| fixture g5-s152 | 28 | 0 | 1 | none | agree |
| fixture g5-s183 | 28 | 0 | 1 | none | agree |
| fixture g5-s197 | 28 | 0 | 1 | none | agree |
| fixture g5-s239 | 28 | 0 | 1 | none | agree |
| fixture g6-s238 | 28 | 0 | 1 | none | agree |
| fixture g6-s53 | 28 | 0 | 1 | none | agree |
| fixture g6-s57 | 28 | 0 | 1 | none | agree |
| fixture g7-s162 | 27 | 1 | 1 | none | agree |
| fixture g7-s202 | 28 | 0 | 1 | none | agree |
| fixture g7-s216 | 28 | 0 | 1 | none | agree |
| probe Qudira | 28 | 0 | 1 | none | agree |
| probe Teanrebi | 28 | 0 | 1 | none | agree |

### T2 Qudira

| class | Wegolite | Oolite | difference | bound | verdict |
| --- | --- | --- | --- | --- | --- |
| escort | 13.80 (6.86) | 12.60 (5.99) | 1.20 | 5.08 | within |
| hunter | 2.90 (2.29) | 1.80 (1.58) | 1.10 | 2.24 | within |
| pirate | 28.10 (8.60) | 29.85 (6.82) | -1.75 | 5.91 | within |
| pirate-heavy-fighter | 0.80 (1.01) | 0.90 (1.17) | -0.10 | 1.69 | within |
| pirate-heavy-freighter | 0.25 (0.44) | 0.30 (0.47) | -0.05 | 1.29 | within |
| pirate-interceptor | 2.65 (1.63) | 2.05 (1.23) | 0.60 | 1.91 | within |
| pirate-light-fighter | 13.70 (3.23) | 12.90 (2.94) | 0.80 | 2.95 | within |
| pirate-light-freighter | 4.05 (0.94) | 3.95 (1.05) | 0.10 | 1.63 | within |
| pirate-medium-fighter | 8.20 (2.76) | 7.35 (2.85) | 0.85 | 2.78 | within |
| pirate-medium-freighter | 1.55 (0.69) | 1.20 (0.62) | 0.35 | 1.41 | within |
| police-station-patrol | 1.00 (0.00) | 1.00 (0.00) | 0.00 | 1.00 | within |
| trader | 4.60 (1.64) | 5.40 (1.93) | -0.80 | 2.13 | within |
| trader-courier | 0.90 (0.55) | 1.00 (0.56) | -0.10 | 1.35 | within |
| trader-smuggler | 0.65 (0.49) | 0.40 (0.50) | 0.25 | 1.31 | within |

### reading, composition at 0: Qudira

| class | Wegolite | Oolite | difference | bound | verdict |
| --- | --- | --- | --- | --- | --- |
| escort | 13.30 (6.64) | 11.80 (6.01) | 1.50 | 5.01 | within |
| hunter | 2.65 (1.57) | 1.85 (1.81) | 0.80 | 2.07 | within |
| pirate | 24.95 (8.59) | 27.25 (6.49) | -2.30 | 5.81 | within |
| pirate-heavy-fighter | 0.75 (0.97) | 0.90 (1.17) | -0.15 | 1.68 | within |
| pirate-heavy-freighter | 0.25 (0.44) | 0.30 (0.47) | -0.05 | 1.29 | within |
| pirate-interceptor | 2.50 (1.64) | 2.05 (1.23) | 0.45 | 1.92 | within |
| pirate-light-fighter | 12.65 (3.13) | 12.50 (2.91) | 0.15 | 2.91 | within |
| pirate-light-freighter | 3.70 (1.03) | 3.75 (0.91) | -0.05 | 1.62 | within |
| pirate-medium-fighter | 7.60 (2.68) | 7.10 (2.95) | 0.50 | 2.78 | within |
| pirate-medium-freighter | 1.45 (0.69) | 1.20 (0.62) | 0.25 | 1.41 | within |
| police-station-patrol | 1.00 (0.00) | 1.00 (0.00) | 0.00 | 1.00 | within |
| trader | 4.65 (1.66) | 5.75 (1.65) | -1.10 | 2.05 | within |
| trader-courier | 1.05 (0.39) | 1.15 (0.75) | -0.10 | 1.38 | within |
| trader-smuggler | 0.65 (0.49) | 0.40 (0.50) | 0.25 | 1.31 | within |

reading, killed by class, Qudira: Wegolite {"hunter":4,"escort":2,"trader":1}; gone otherwise: {"trader":25,"escort":22,"pirate-medium-freighter":2,"pirate-interceptor":2,"pirate-medium-fighter":4,"pirate-light-fighter":5,"trader-courier":5,"pirate-heavy-fighter":1}

reading, dropped at T_END_SECONDS, Qudira: Wegolite {"cargo":52}, Oolite {"cargopod":63}

### T2 Teanrebi

| class | Wegolite | Oolite | difference | bound | verdict |
| --- | --- | --- | --- | --- | --- |
| escort | 0.75 (1.48) | 1.15 (1.35) | -0.40 | 1.90 | within |
| hunter | 8.90 (3.29) | 6.70 (2.79) | 2.20 | 2.93 | within |
| pirate | 7.80 (2.82) | 5.25 (2.86) | 2.55 | 2.80 | within |
| pirate-heavy-fighter | 0.15 (0.49) | 0.15 (0.49) | 0.00 | 1.31 | within |
| pirate-heavy-freighter | 0.00 (0.00) | 0.05 (0.22) | -0.05 | 1.10 | within |
| pirate-interceptor | 0.30 (0.92) | 0.50 (0.76) | -0.20 | 1.54 | within |
| pirate-light-fighter | 1.75 (2.22) | 2.95 (2.14) | -1.20 | 2.38 | within |
| pirate-light-freighter | 0.30 (0.47) | 0.60 (0.50) | -0.30 | 1.31 | within |
| pirate-medium-fighter | 1.25 (1.94) | 1.65 (1.60) | -0.40 | 2.13 | within |
| pirate-medium-freighter | 0.30 (0.47) | 0.50 (0.61) | -0.20 | 1.34 | within |
| police | 9.95 (2.91) | 10.35 (2.13) | -0.40 | 2.61 | within |
| police-station-patrol | 1.00 (0.00) | 1.00 (0.00) | 0.00 | 1.00 | within |
| trader | 14.15 (4.53) | 17.05 (3.73) | -2.90 | 3.63 | within |
| trader-courier | 0.80 (0.83) | 0.95 (0.69) | -0.15 | 1.48 | within |
| trader-smuggler | 0.25 (0.44) | 0.55 (0.51) | -0.30 | 1.30 | within |
| wingman | 18.40 (5.18) | 18.45 (3.30) | -0.05 | 3.75 | within |

### reading, composition at 0: Teanrebi

| class | Wegolite | Oolite | difference | bound | verdict |
| --- | --- | --- | --- | --- | --- |
| escort | 0.70 (1.17) | 0.90 (1.02) | -0.20 | 1.70 | within |
| hunter | 8.65 (3.13) | 6.70 (2.79) | 1.95 | 2.88 | within |
| pirate | 7.95 (2.56) | 4.85 (2.50) | 3.10 | 2.60 | BREACH |
| pirate-heavy-fighter | 0.15 (0.49) | 0.15 (0.37) | 0.00 | 1.27 | within |
| pirate-heavy-freighter | 0.05 (0.22) | 0.05 (0.22) | 0.00 | 1.14 | within |
| pirate-interceptor | 0.45 (0.94) | 0.50 (0.69) | -0.05 | 1.52 | within |
| pirate-light-fighter | 1.80 (2.21) | 2.75 (1.83) | -0.95 | 2.29 | within |
| pirate-light-freighter | 0.40 (0.50) | 0.65 (0.49) | -0.25 | 1.31 | within |
| pirate-medium-fighter | 1.25 (1.94) | 1.50 (1.24) | -0.25 | 2.03 | within |
| pirate-medium-freighter | 0.30 (0.47) | 0.40 (0.50) | -0.10 | 1.31 | within |
| police | 27.85 (8.14) | 27.95 (5.17) | -0.10 | 5.31 | within |
| police-station-patrol | 1.00 (0.00) | 1.00 (0.00) | 0.00 | 1.00 | within |
| trader | 15.00 (4.92) | 17.00 (3.60) | -2.00 | 3.73 | within |
| trader-courier | 1.00 (0.79) | 1.25 (0.64) | -0.25 | 1.46 | within |
| trader-smuggler | 0.45 (0.51) | 0.60 (0.50) | -0.15 | 1.32 | within |

reading, killed by class, Teanrebi: Wegolite {"pirate":13,"wingman":3,"pirate-light-fighter":1,"police":5,"escort":1}; gone otherwise: {"trader-courier":6,"trader":55,"trader-smuggler":4,"escort":10,"pirate-interceptor":3,"pirate-light-freighter":2,"pirate-heavy-freighter":1}

reading, dropped at T_END_SECONDS, Teanrebi: Wegolite {"cargo":22}, Oolite {"cargopod":24,"escape-capsule":1}

### T3 Qudira, firings over 20 and 20 runs

| bucket | Wegolite | Oolite | Wegolite outcomes | verdict |
| --- | --- | --- | --- | --- |
| _addFreighter@wormhole | 10 | 10 | {"created":10} | agree |
| _addCourierShort+_addCourierLong@wormhole | 2 | 1 | {"created":2} | agree |
| _addSmuggler@wormhole | 0 | 1 | {} | agree |
| _addLightPirateRemote@wormhole | 0 | 0 | {} | agree |
| _addLightPirateReturn@wormhole | 0 | 0 | {} | agree |
| _addMediumPirateRemote@wormhole | 0 | 0 | {} | agree |
| _addMediumPirateReturn@wormhole | 0 | 0 | {} | agree |
| _addHeavyPirateRemote@wormhole | 0 | 0 | {} | agree |
| _addHeavyPirateReturn@wormhole | 0 | 0 | {} | agree |
| _addFreighter@station | 15 | 18 | {"created":15} | agree |
| _addCourierShort+_addCourierLong@station | 0 | 0 | {} | agree |
| _addSmuggler@station | 0 | 0 | {} | agree |
| _addIndependentPirate@planet | 16 | 10 | {"created":16} | agree |
| _addLightPirateLocal+_addLightPirateOutbound@planet | 7 | 4 | {"created":7} | agree |
| _addMediumPirateLocal+_addMediumPirateOutbound@planet | 4 | 0 | {"created":4} | agree |
| _addHeavyPirateLocal+_addHeavyPirateOutbound@planet | 0 | 0 | {} | agree |
| _addAegisRaiders@planet | 0 | 0 | {} | agree |
| _addLightHunter@station | 3 | 2 | {"created":3} | agree |
| _addPolicePatrol@station | 0 | 0 | {} | agree |
| _addInterceptors@station | 0 | 0 | {} | agree |
| _addIndependentPirate@station (no such place) | 0 | 4 | {} | agree |
| _addLightPirateLocal+_addLightPirateOutbound@station (no such place) | 0 | 1 | {} | agree |

### reading, cut gates Qudira (not judged)

| bucket | Wegolite listed | Oolite firings |
| --- | --- | --- |
| _addMediumHunterRemote@wormhole | {} | 0 |
| _addMediumHunterReturn@wormhole | {} | 0 |
| _addHeavyHunterRemote@wormhole | {"cut":4} | 2 |
| _addHeavyHunterReturn@wormhole | {} | 0 |
| _addThargoidScout@triangle | {} | 0 |
| _addThargoidStrike@triangle | {} | 0 |
| _addMediumHunterOutbound@station | {} | 0 |
| _addHeavyHunterOutbound@station | {} | 0 |
| _addAssassin@station | {"cut":2} | 3 |
| launchShuttle@station | {} | 0 |

### T3 draw-level check Qudira, 300 fires (Oolite 299 calls)

| gate | listed | rate x fires | 99 % interval | queue-full | verdict |
| --- | --- | --- | --- | --- | --- |
| 0 _addFreighter@wormhole | 10 | 15.504 | 6..27 | 0 | inside |
| 1 _addCourierShort+_addCourierLong@wormhole | 2 | 1.050 | 0..4 | 0 | inside |
| 2 _addSmuggler@wormhole | 0 | 0.648 | 0..3 | 0 | inside |
| 3 _addLightPirateRemote@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 4 _addLightPirateReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 5 _addMediumPirateRemote@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 6 _addMediumPirateReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 7 _addHeavyPirateRemote@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 8 _addHeavyPirateReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 9 _addMediumHunterRemote@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 10 _addMediumHunterReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 11 _addHeavyHunterRemote@wormhole | 4 | 3.333 | 0..9 | 0 | inside |
| 12 _addHeavyHunterReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 13 _addThargoidScout@triangle | 0 | 0.128 | 0..2 | 0 | inside |
| 14 _addThargoidStrike@triangle | 0 | 0.000 | 0..0 | 0 | inside |
| 15 _addFreighter@station | 15 | 15.504 | 6..27 | 0 | inside |
| 16 _addCourierShort+_addCourierLong@station | 0 | 0.417 | 0..3 | 0 | inside |
| 17 _addSmuggler@station | 0 | 0.417 | 0..3 | 0 | inside |
| 18 _addIndependentPirate@planet | 16 | 12.386 | 4..22 | 0 | inside |
| 19 _addLightPirateLocal+_addLightPirateOutbound@planet | 7 | 6.000 | 1..13 | 0 | inside |
| 20 _addMediumPirateLocal+_addMediumPirateOutbound@planet | 4 | 1.875 | 0..6 | 0 | inside |
| 21 _addHeavyPirateLocal+_addHeavyPirateOutbound@planet | 0 | 0.417 | 0..3 | 0 | inside |
| 22 _addAegisRaiders@planet | 0 | 0.208 | 0..2 | 0 | inside |
| 23 _addLightHunter@station | 3 | 1.944 | 0..6 | 0 | inside |
| 24 _addMediumHunterOutbound@station | 0 | 0.000 | 0..0 | 0 | inside |
| 25 _addHeavyHunterOutbound@station | 0 | 0.000 | 0..0 | 0 | inside |
| 26 _addAssassin@station | 2 | 2.101 | 0..7 | 0 | inside |
| 27 _addPolicePatrol@station | 0 | 0.000 | 0..0 | 0 | inside |
| 28 _addInterceptors@station | 0 | 0.000 | 0..0 | 0 | inside |
| 29 launchShuttle@station | 0 | 0.000 | 0..0 | 0 | inside |

### T3 Teanrebi, firings over 20 and 20 runs

| bucket | Wegolite | Oolite | Wegolite outcomes | verdict |
| --- | --- | --- | --- | --- |
| _addFreighter@wormhole | 12 | 16 | {"created":12} | agree |
| _addCourierShort+_addCourierLong@wormhole | 1 | 0 | {"created":1} | agree |
| _addSmuggler@wormhole | 0 | 1 | {} | agree |
| _addLightPirateRemote@wormhole | 0 | 1 | {} | agree |
| _addLightPirateReturn@wormhole | 0 | 0 | {} | agree |
| _addMediumPirateRemote@wormhole | 0 | 2 | {} | agree |
| _addMediumPirateReturn@wormhole | 0 | 0 | {} | agree |
| _addHeavyPirateRemote@wormhole | 0 | 0 | {} | agree |
| _addHeavyPirateReturn@wormhole | 0 | 0 | {} | agree |
| _addFreighter@station | 29 | 21 | {"created":29} | agree |
| _addCourierShort+_addCourierLong@station | 1 | 1 | {"created":1} | agree |
| _addSmuggler@station | 0 | 0 | {} | agree |
| _addIndependentPirate@planet | 5 | 6 | {"created":5} | agree |
| _addLightPirateLocal+_addLightPirateOutbound@planet | 0 | 0 | {} | agree |
| _addMediumPirateLocal+_addMediumPirateOutbound@planet | 0 | 0 | {} | agree |
| _addHeavyPirateLocal+_addHeavyPirateOutbound@planet | 0 | 0 | {} | agree |
| _addAegisRaiders@planet | 0 | 0 | {} | agree |
| _addLightHunter@station | 2 | 0 | {"created":2} | agree |
| _addPolicePatrol@station | 8 | 8 | {"created":8} | agree |
| _addInterceptors@station | 0 | 0 | {} | agree |

### reading, cut gates Teanrebi (not judged)

| bucket | Wegolite listed | Oolite firings |
| --- | --- | --- |
| _addMediumHunterRemote@wormhole | {} | 0 |
| _addMediumHunterReturn@wormhole | {"cut":6} | 6 |
| _addHeavyHunterRemote@wormhole | {} | 0 |
| _addHeavyHunterReturn@wormhole | {"cut":3} | 0 |
| _addThargoidScout@triangle | {} | 0 |
| _addThargoidStrike@triangle | {} | 0 |
| _addMediumHunterOutbound@station | {"cut":10} | 6 |
| _addHeavyHunterOutbound@station | {"cut":6} | 3 |
| _addAssassin@station | {} | 1 |
| launchShuttle@station | {"cut":12} | 0 |

### T3 draw-level check Teanrebi, 300 fires (Oolite 299 calls)

| gate | listed | rate x fires | 99 % interval | queue-full | verdict |
| --- | --- | --- | --- | --- | --- |
| 0 _addFreighter@wormhole | 12 | 15.269 | 6..26 | 0 | inside |
| 1 _addCourierShort+_addCourierLong@wormhole | 1 | 0.880 | 0..4 | 0 | inside |
| 2 _addSmuggler@wormhole | 0 | 0.704 | 0..4 | 0 | inside |
| 3 _addLightPirateRemote@wormhole | 0 | 0.750 | 0..4 | 0 | inside |
| 4 _addLightPirateReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 5 _addMediumPirateRemote@wormhole | 0 | 0.833 | 0..4 | 0 | inside |
| 6 _addMediumPirateReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 7 _addHeavyPirateRemote@wormhole | 0 | 0.087 | 0..1 | 0 | inside |
| 8 _addHeavyPirateReturn@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 9 _addMediumHunterRemote@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 10 _addMediumHunterReturn@wormhole | 6 | 6.667 | 1..14 | 0 | inside |
| 11 _addHeavyHunterRemote@wormhole | 0 | 0.000 | 0..0 | 0 | inside |
| 12 _addHeavyHunterReturn@wormhole | 3 | 2.222 | 0..7 | 0 | inside |
| 13 _addThargoidScout@triangle | 0 | 0.128 | 0..2 | 0 | inside |
| 14 _addThargoidStrike@triangle | 0 | 0.000 | 0..0 | 0 | inside |
| 15 _addFreighter@station | 29 | 15.269 | 6..26 | 0 | OUTSIDE |
| 16 _addCourierShort+_addCourierLong@station | 1 | 0.667 | 0..3 | 0 | inside |
| 17 _addSmuggler@station | 0 | 0.104 | 0..2 | 0 | inside |
| 18 _addIndependentPirate@planet | 5 | 7.022 | 1..15 | 0 | inside |
| 19 _addLightPirateLocal+_addLightPirateOutbound@planet | 0 | 0.000 | 0..0 | 0 | inside |
| 20 _addMediumPirateLocal+_addMediumPirateOutbound@planet | 0 | 0.000 | 0..0 | 0 | inside |
| 21 _addHeavyPirateLocal+_addHeavyPirateOutbound@planet | 0 | 0.000 | 0..0 | 0 | inside |
| 22 _addAegisRaiders@planet | 0 | 0.000 | 0..0 | 0 | inside |
| 23 _addLightHunter@station | 2 | 1.667 | 0..6 | 0 | inside |
| 24 _addMediumHunterOutbound@station | 10 | 10.000 | 3..19 | 0 | inside |
| 25 _addHeavyHunterOutbound@station | 6 | 3.333 | 0..9 | 0 | inside |
| 26 _addAssassin@station | 0 | 0.220 | 0..2 | 0 | inside |
| 27 _addPolicePatrol@station | 8 | 6.667 | 1..14 | 0 | inside |
| 28 _addInterceptors@station | 0 | 0.000 | 0..0 | 0 | inside |
| 29 launchShuttle@station | 12 | 9.000 | 2..18 | 0 | inside |

### T4 Qudira

| class | Wegolite | Oolite | difference | bound | verdict |
| --- | --- | --- | --- | --- | --- |
| escort | 1.70 (2.00) | 2.10 (2.40) | -0.40 | 2.40 | within |
| hunter | 0.45 (1.10) | 0.10 (0.45) | 0.35 | 1.53 | within |
| pirate | 3.15 (3.60) | 2.75 (3.86) | 0.40 | 3.36 | within |
| pirate-heavy-fighter | 0.10 (0.31) | 0.00 (0.00) | 0.10 | 1.14 | within |
| pirate-interceptor | 0.25 (0.44) | 0.00 (0.00) | 0.25 | 1.20 | within |
| pirate-light-fighter | 1.30 (1.89) | 0.45 (0.94) | 0.85 | 1.95 | within |
| pirate-light-freighter | 0.35 (0.59) | 0.20 (0.41) | 0.15 | 1.32 | within |
| pirate-medium-fighter | 0.80 (1.11) | 0.25 (0.55) | 0.55 | 1.55 | within |
| pirate-medium-freighter | 0.20 (0.41) | 0.00 (0.00) | 0.20 | 1.18 | within |
| trader | 1.25 (1.07) | 1.25 (1.16) | 0.00 | 1.71 | within |
| trader-courier | 0.10 (0.31) | 0.05 (0.22) | 0.05 | 1.17 | within |
| trader-smuggler | 0.00 (0.00) | 0.05 (0.22) | -0.05 | 1.10 | within |

### T4 Teanrebi

| class | Wegolite | Oolite | difference | bound | verdict |
| --- | --- | --- | --- | --- | --- |
| escort | 0.60 (1.23) | 0.40 (0.99) | 0.20 | 1.71 | within |
| hunter | 0.25 (0.79) | 0.00 (0.00) | 0.25 | 1.35 | within |
| pirate | 0.50 (1.00) | 0.60 (1.10) | -0.10 | 1.66 | within |
| pirate-heavy-fighter | 0.00 (0.00) | 0.05 (0.22) | -0.05 | 1.10 | within |
| pirate-interceptor | 0.00 (0.00) | 0.15 (0.49) | -0.15 | 1.22 | within |
| pirate-light-fighter | 0.00 (0.00) | 0.40 (0.99) | -0.40 | 1.44 | within |
| pirate-light-freighter | 0.00 (0.00) | 0.05 (0.22) | -0.05 | 1.10 | within |
| pirate-medium-fighter | 0.00 (0.00) | 0.25 (0.64) | -0.25 | 1.29 | within |
| pirate-medium-freighter | 0.00 (0.00) | 0.10 (0.31) | -0.10 | 1.14 | within |
| police | 0.50 (0.69) | 0.50 (0.83) | 0.00 | 1.48 | within |
| trader | 1.90 (1.41) | 1.55 (1.39) | 0.35 | 1.89 | within |
| trader-courier | 0.10 (0.31) | 0.05 (0.22) | 0.05 | 1.17 | within |
| trader-smuggler | 0.00 (0.00) | 0.05 (0.22) | -0.05 | 1.10 | within |
| wingman | 0.40 (0.68) | 0.40 (0.75) | 0.00 | 1.45 | within |

### T5 Qudira, census at T_END_SECONDS

| class | Wegolite | Oolite | verdict |
| --- | --- | --- | --- |
| escort | n 276: attacking 0.01, boundForStation 0.07, other 0.92 | n 252: attacking 0.01, boundForStation 0.07, boundForWitchpoint 0.03, other 0.89 | agree |
| hunter | n 58: attacking 0.12, boundForStation 0.02, boundForWitchpoint 0.19, boundForPlanet 0.07, other 0.60 | n 36: attacking 0.25, boundForWitchpoint 0.17, boundForPlanet 0.17, other 0.42 | agree |
| pirate | n 562: attacking 0.02, boundForPlanet 0.00, other 0.98 | n 597: attacking 0.02, other 0.98 | agree |
| pirate-heavy-fighter | n 16: other 1.00 | n 18: attacking 0.11, other 0.89 | unjudged |
| pirate-heavy-freighter | n 5: other 1.00 | n 6: attacking 0.17, other 0.83 | unjudged |
| pirate-interceptor | n 53: attacking 0.02, boundForWitchpoint 0.36, boundForPlanet 0.42, other 0.21 | n 41: attacking 0.07, boundForWitchpoint 0.44, boundForPlanet 0.39, other 0.10 | agree |
| pirate-light-fighter | n 274: attacking 0.04, other 0.96 | n 258: attacking 0.02, other 0.98 | agree |
| pirate-light-freighter | n 81: attacking 0.02, other 0.98 | n 79: attacking 0.04, other 0.96 | agree |
| pirate-medium-fighter | n 164: attacking 0.03, other 0.97 | n 147: attacking 0.04, other 0.96 | agree |
| pirate-medium-freighter | n 31: attacking 0.03, other 0.97 | n 24: other 1.00 | agree |
| police-station-patrol | n 20: other 1.00 | n 20: other 1.00 | agree |
| trader | n 92: attacking 0.01, boundForStation 0.17, boundForWitchpoint 0.01, boundForPlanet 0.57, other 0.24 | n 108: boundForStation 0.17, boundForWitchpoint 0.01, boundForPlanet 0.44, other 0.39 | agree |
| trader-courier | n 18: boundForStation 0.56, boundForPlanet 0.28, other 0.17 | n 20: boundForStation 0.10, boundForPlanet 0.15, other 0.75 | unjudged |
| trader-smuggler | n 13: boundForPlanet 0.85, other 0.15 | n 8: boundForPlanet 0.25, other 0.75 | unjudged |

### T5 Qudira, censuses from 20 s pooled

| class | Wegolite | Oolite | verdict |
| --- | --- | --- | --- |
| escort | n 4093: attacking 0.01, boundForStation 0.04, boundForWitchpoint 0.01, other 0.94 | n 3663: attacking 0.01, boundForStation 0.04, boundForWitchpoint 0.02, other 0.94 | agree |
| hunter | n 811: attacking 0.14, boundForStation 0.01, boundForWitchpoint 0.17, boundForPlanet 0.10, other 0.58 | n 542: attacking 0.30, boundForWitchpoint 0.09, boundForPlanet 0.15, other 0.46 | agree |
| pirate | n 8042: attacking 0.01, boundForPlanet 0.00, other 0.99 | n 8625: attacking 0.02, boundForWitchpoint 0.02, other 0.96 | agree |
| pirate-heavy-fighter | n 240: attacking 0.00, other 1.00 | n 270: attacking 0.10, other 0.90 | agree |
| pirate-heavy-freighter | n 75: other 1.00 | n 90: attacking 0.08, boundForWitchpoint 0.08, other 0.84 | agree |
| pirate-interceptor | n 777: attacking 0.04, boundForWitchpoint 0.38, boundForPlanet 0.38, other 0.21 | n 615: attacking 0.04, boundForWitchpoint 0.48, boundForPlanet 0.40, other 0.08 | agree |
| pirate-light-fighter | n 3950: attacking 0.03, other 0.97 | n 3852: attacking 0.03, other 0.97 | agree |
| pirate-light-freighter | n 1152: attacking 0.01, other 0.99 | n 1175: attacking 0.03, boundForWitchpoint 0.07, other 0.91 | agree |
| pirate-medium-fighter | n 2358: attacking 0.03, other 0.97 | n 2192: attacking 0.04, other 0.96 | agree |
| pirate-medium-freighter | n 457: attacking 0.04, other 0.96 | n 360: attacking 0.01, boundForWitchpoint 0.06, other 0.92 | agree |
| police-station-patrol | n 300: other 1.00 | n 300: other 1.00 | agree |
| trader | n 1433: attacking 0.02, boundForStation 0.21, boundForWitchpoint 0.00, boundForPlanet 0.58, other 0.18 | n 1683: attacking 0.02, boundForStation 0.19, boundForWitchpoint 0.00, boundForPlanet 0.53, other 0.26 | agree |
| trader-courier | n 262: boundForStation 0.50, boundForPlanet 0.37, other 0.13 | n 299: boundForStation 0.10, boundForPlanet 0.31, other 0.59 | BREACH |
| trader-smuggler | n 195: attacking 0.06, boundForPlanet 0.87, other 0.07 | n 114: attacking 0.01, boundForPlanet 0.50, other 0.49 | BREACH |

### T5 Teanrebi, census at T_END_SECONDS

| class | Wegolite | Oolite | verdict |
| --- | --- | --- | --- |
| escort | n 15: attacking 0.13, other 0.87 | n 23: attacking 0.26, boundForWitchpoint 0.09, other 0.65 | unjudged |
| hunter | n 178: attacking 0.02, boundForWitchpoint 0.12, boundForPlanet 0.14, other 0.71 | n 134: attacking 0.07, boundForWitchpoint 0.13, boundForPlanet 0.13, other 0.67 | agree |
| pirate | n 156: attacking 0.04, boundForPlanet 0.01, other 0.94 | n 105: attacking 0.17, boundForPlanet 0.03, other 0.80 | agree |
| pirate-heavy-fighter | n 3: attacking 1.00 | n 3: attacking 0.67, other 0.33 | unjudged |
| pirate-heavy-freighter | n 0:  | n 1: attacking 1.00 | unjudged |
| pirate-interceptor | n 6: boundForWitchpoint 0.17, boundForPlanet 0.83 | n 10: attacking 0.40, boundForWitchpoint 0.10, boundForPlanet 0.50 | unjudged |
| pirate-light-fighter | n 35: attacking 0.31, other 0.69 | n 59: attacking 0.39, boundForWitchpoint 0.05, other 0.56 | agree |
| pirate-light-freighter | n 6: other 1.00 | n 12: attacking 0.50, other 0.50 | unjudged |
| pirate-medium-fighter | n 25: attacking 0.28, other 0.72 | n 33: attacking 0.48, boundForWitchpoint 0.06, other 0.45 | BREACH |
| pirate-medium-freighter | n 6: attacking 0.17, other 0.83 | n 10: attacking 0.20, boundForWitchpoint 0.10, other 0.70 | unjudged |
| police | n 199: attacking 0.07, boundForWitchpoint 0.38, boundForPlanet 0.42, other 0.14 | n 207: attacking 0.15, boundForWitchpoint 0.39, boundForPlanet 0.35, other 0.11 | agree |
| police-station-patrol | n 20: other 1.00 | n 20: other 1.00 | agree |
| trader | n 283: attacking 0.00, boundForStation 0.21, boundForWitchpoint 0.00, boundForPlanet 0.70, other 0.08 | n 341: attacking 0.01, boundForStation 0.15, boundForWitchpoint 0.01, boundForPlanet 0.69, other 0.13 | agree |
| trader-courier | n 16: boundForStation 0.69, boundForPlanet 0.31 | n 19: boundForStation 0.16, boundForPlanet 0.16, other 0.68 | unjudged |
| trader-smuggler | n 5: boundForPlanet 0.40, other 0.60 | n 11: attacking 0.09, boundForStation 0.09, boundForPlanet 0.18, other 0.64 | unjudged |
| wingman | n 368: attacking 0.04, boundForStation 0.01, boundForWitchpoint 0.01, other 0.93 | n 369: attacking 0.08, boundForStation 0.01, boundForWitchpoint 0.01, other 0.90 | agree |

### T5 Teanrebi, censuses from 20 s pooled

| class | Wegolite | Oolite | verdict |
| --- | --- | --- | --- |
| escort | n 241: attacking 0.09, boundForStation 0.11, other 0.80 | n 324: attacking 0.19, boundForStation 0.01, boundForWitchpoint 0.08, other 0.71 | agree |
| hunter | n 2640: attacking 0.06, boundForStation 0.00, boundForWitchpoint 0.12, boundForPlanet 0.13, other 0.69 | n 2010: attacking 0.04, boundForWitchpoint 0.14, boundForPlanet 0.13, other 0.69 | agree |
| pirate | n 2336: attacking 0.10, boundForPlanet 0.01, other 0.90 | n 1539: attacking 0.13, boundForWitchpoint 0.02, boundForPlanet 0.03, other 0.82 | agree |
| pirate-heavy-fighter | n 45: attacking 0.38, other 0.62 | n 51: attacking 0.37, boundForWitchpoint 0.10, other 0.53 | agree |
| pirate-heavy-freighter | n 14: attacking 0.29, other 0.71 | n 15: attacking 0.67, boundForWitchpoint 0.07, other 0.27 | unjudged |
| pirate-interceptor | n 106: attacking 0.14, boundForWitchpoint 0.28, boundForPlanet 0.58 | n 153: attacking 0.22, boundForWitchpoint 0.26, boundForPlanet 0.52 | agree |
| pirate-light-fighter | n 530: attacking 0.23, other 0.77 | n 896: attacking 0.25, boundForWitchpoint 0.10, other 0.65 | agree |
| pirate-light-freighter | n 96: attacking 0.05, other 0.95 | n 199: attacking 0.29, boundForWitchpoint 0.10, other 0.61 | BREACH |
| pirate-medium-fighter | n 375: attacking 0.22, other 0.78 | n 492: attacking 0.32, boundForWitchpoint 0.11, other 0.58 | agree |
| pirate-medium-freighter | n 90: attacking 0.18, other 0.82 | n 140: attacking 0.19, boundForWitchpoint 0.13, other 0.69 | agree |
| police | n 2941: attacking 0.07, boundForStation 0.00, boundForWitchpoint 0.39, boundForPlanet 0.43, other 0.12 | n 3080: attacking 0.14, boundForWitchpoint 0.40, boundForPlanet 0.36, other 0.10 | agree |
| police-station-patrol | n 300: other 1.00 | n 300: other 1.00 | agree |
| trader | n 4417: attacking 0.01, boundForStation 0.20, boundForWitchpoint 0.00, boundForPlanet 0.72, other 0.06 | n 5096: attacking 0.01, boundForStation 0.15, boundForWitchpoint 0.01, boundForPlanet 0.72, other 0.11 | agree |
| trader-courier | n 233: boundForStation 0.60, boundForPlanet 0.38, other 0.03 | n 292: boundForStation 0.12, boundForPlanet 0.19, other 0.69 | BREACH |
| trader-smuggler | n 79: boundForPlanet 0.42, other 0.58 | n 178: attacking 0.02, boundForStation 0.06, boundForPlanet 0.19, other 0.73 | agree |
| wingman | n 5428: attacking 0.03, boundForStation 0.00, boundForWitchpoint 0.00, other 0.97 | n 5436: attacking 0.05, boundForStation 0.00, boundForWitchpoint 0.00, other 0.94 | agree |

### T6 Qudira

| side | attacked | arrivals | attack seconds | attackers |
| --- | --- | --- | --- | --- |
| Wegolite | 0 | 20 | - | - |
| Oolite | 3 | 20 | 31.131439208984375, 32.2347412109375, 56.69036865234375 | pirate, pirate, pirate-medium-freighter |

T6 verdict: agree
