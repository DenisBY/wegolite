---
phase: 26-repopulation-and-milestone-acceptance
plan: 16
subsystem: testing
tags: [oolite-comparison, repopulation, measure, vitest, fidelity]
status: complete

requires:
  - phase: 26-repopulation-and-milestone-acceptance
    provides: "26-01 frozen thresholds; 26-04 frozen Oolite samples and digests; 26-13 the soak's far point and measure shape"
provides:
  - "tests/measure/oolite-comparison.measure.ts: the Wegolite side of the comparison, T1 to T6, both systems, printed verdicts"
  - "26-COMPARISON.md: method, results, D-02 class of every difference, No port bug found"
  - "four pending todos, one per difference topic"
affects: [26-18 close-out, milestone acceptance, phase verification]

actuals:
  tokens: 21722
  tasks: 3
  commits: 4
plan_head_before: c668b7d671bf081bcccebb2e496b847d2fd0cb04
plan_head_after: ddccddf9

tech-stack:
  added: []
  patterns:
    - "A measurement prints its verdicts and asserts only that it is a reading (run count, determinism, hidden player never targeted)"

key-files:
  created:
    - tests/measure/oolite-comparison.measure.ts
    - .planning/phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md
    - .planning/todos/pending/2026-12-11-repop-comparison-courier-destinations.md
    - .planning/todos/pending/2026-12-11-repop-comparison-smuggler-behaviour.md
    - .planning/todos/pending/2026-12-11-repop-comparison-teanrebi-pirates.md
    - .planning/todos/pending/2026-12-11-repop-comparison-station-freighter-draws.md
  modified:
    - .planning/todos/pending/2026-11-14-measure-oolite-reference-in-docker.md

key-decisions:
  - "Composition runs hide the player at rest at the far point (4 scanner ranges off the witchpoint-planet-sun plane) as the reading of Oolite's docked player; a ship targeting it fails the run"
  - "T3 Oolite firings of a ported builder at a place Wegolite has no gate for (pirates from a rock hermit) are judged as their own bucket against 0"
  - "T5 judged on both Oolite readings (census at 300 s and pooled from 20 s)"
  - "No difference traced to a clear port error: no source change; five T5 rows and two readings recorded with todos"

requirements-completed: [QUAL-13, WORLD-19]

coverage:
  - id: D1
    description: "Wegolite side of the Oolite comparison for Qudira and Teanrebi, 20 epochs each plus a determinism repeat, and 20 Qudira arrivals"
    requirement: QUAL-13
    verification:
      - kind: other
        ref: "remote: npx vitest run --config vitest.measure.config.ts tests/measure/oolite-comparison.measure.ts (72 of 72, twice, identical output)"
        status: pass
  - id: D2
    description: "Comparison report with every test's verdict and the D-02 class of each difference"
    requirement: WORLD-19
    verification:
      - kind: other
        ref: ".planning/phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md"
        status: pass

metrics:
  duration: "2h58m"
  started: 2026-12-11T18:40:00Z
  completed: 2026-12-11T21:38:00Z
---

# Phase 26 Plan 16: The comparison with headless Oolite Summary

Wegolite's repopulation, measured over 40 composition runs and 20 arrivals, agrees with headless Oolite on T1,
T2, T3, T4 and T6 under the thresholds frozen in 26-01. Five T5 behaviour rows differ. None of them is a port
bug: the courier rows come from cuts already recorded (no NPC sun-skimming, E-321; no rock hermit, E-203).
The rest are measured differences, each with a todo. No code changed.

## What was built

- `tests/measure/oolite-comparison.measure.ts`: Wegolite twins with repopulation on, a census every 20 s to
  300 s. Each step that does not depend on the side is one function: census and classify (`countedRole`),
  bucket a ship, and count a run (classes, added ships, gate outcomes, kills). Every class, bucket, exclusion
  and test is imported from the frozen module, never restated. It prints T1 (37 tables), T2, T3 (per ported
  bucket, cut gates as a reading, a draw-level check of all 30 gates, queue-full per gate), T4, T5 (both
  readings) and T6 (20 clean Qudira arrivals).
- `26-COMPARISON.md`: the method (systems, runs, window, exclusions, the light-hunter rule, the 26-04
  digests, T3's firing on both sides), the result table (rows `| T1` to `| T6`), the queue-full readings,
  eight classified differences with evidence, and "No port bug found".

## Results (both remote runs identical)

| Test | Verdict                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------ |
| T1   | agree, 37 of 37 tables, D-03 pair held                                                           |
| T2   | agree, all 14 Qudira and 16 Teanrebi classes within                                              |
| T3   | agree, every bucket; draw-level 59 of 60 inside (Teanrebi gate 15 outside, noise); queue-full 0 |
| T4   | agree                                                                                            |
| T5   | 5 rows differ: couriers in both systems (E-321, E-203), Qudira smugglers, Teanrebi pirate freighter and medium fighter |
| T6   | agree: Wegolite 0 of 20, Oolite 3 of 20                                                          |

## Task Commits

1. **Task 1 (tracer): Qudira T2** - `f64d5c34` (test). Tracer gate in auto mode: the verify was rerun on the
   remote (22 of 22, exit 0, snapshot f64d5c34) and checked by hand against the samples: Oolite means equal
   the 26-04 digests (pirate 29.85, trader 5.40, hunter 1.80), all 14 classes within.
2. **Task 2: T1 to T6, both systems, report** - `01f526da` (test, measure), `62b3bc32` (docs, report and
   todos).
3. **Task 3: port bugs** - `ddccddf9` (docs): none found, no source change.

## Test evidence

- Local: `docker compose run --rm typecheck` exit 0; `docker compose run --rm lint` exit 0 (eslint and
  prettier over the repository); `docker compose run --rm test npx vitest run tests/sim` 266 files, 8834
  passed, 2 skipped, exit 0.
- Remote (wrapper): Task 1 measure 22 of 22, exit 0 (986 s, f64d5c34); Task 2 measure twice, 72 of 72 each,
  exit 0 (2290 s and 2254 s, 01f526da), tables and per-run lines byte-identical; full suite 502 files passed,
  1 skipped, 16788 tests, exit 0 (536 s, ddccddf9); `npm run test:acceptance` 21 of 21, exit 0 (89 s,
  ddccddf9). The collisions variant was not needed (nothing under `src/sim/combat/**` or the avoidance
  files changed).

## Behaviour changed after the soak

None. No source change: no rate, cap, gate, builder, place, lifetime or ceiling path moved.

## Deviations from Plan

- **Task 2 split into two commits** (the measure, then the report), because the report needs the remote run
  of the committed measure. Same task, no scope change.
- **Diagnostics outside the repository** (scratch tests under `/tmp/26-16-executor/scratch`, mounted at
  `/scratch`): recomputing gate 15's draws, a courier and smuggler state dump, and the sun's position,
  together with reads of the raw 26-04 Oolite logs (23 anarchy and 20 corporate directories), used only as
  evidence for the classifications. Nothing was committed from them.

## Stop-and-report items

None blocking. For the orchestrator: difference 3 (Qudira smugglers, T5 pooled, boundForPlanet 0.87
against 0.50) is classed as "not a clear port bug; few independent ships" because no differing predicate
was found. If the orchestrator wants that class confirmed, it is the one candidate for a model-consensus
vote. Its todo is `2026-12-11-repop-comparison-smuggler-behaviour.md`.

## Known Stubs

None.

## Threat Flags

None. The change is a test-only measure and planning documents.

## Next Phase Readiness

The close-out (26-18) can cite 26-COMPARISON.md for criterion 4. No new FIDELITY rows are needed (every
divergence cited is already recorded: E-203, E-321, E-399, E-401).

## Self-Check: PASSED

- FOUND: tests/measure/oolite-comparison.measure.ts, 26-COMPARISON.md, the four todos.
- FOUND commits: f64d5c34, 01f526da, 62b3bc32, ddccddf9 (ancestors of HEAD).
- `rg -c "OOLITE_REPOP_SAMPLES" tests/measure/oolite-comparison.measure.ts` 3; `rg -c "^\| T[1-6]"
  26-COMPARISON.md` 6; `rg -c "Port bugs fixed|No port bug found" 26-COMPARISON.md` 1.
