---
phase: 26-repopulation-and-milestone-acceptance
plan: 01
subsystem: testing
tags: [acceptance, thresholds, guard, sha256, statistics, vitest]

requires:
  - phase: 14-npc-flight
    provides: "FROZEN_HARNESS_FILES, DETECTOR_CHANGE_TRAILER and the frozen 20-seed acceptance harness"
  - phase: 23.1-ai-fight-soak
    provides: "the frozen soak (tests/measure/soak.measure.ts): RAISE_PEAK_ENTITIES 200, STEP_P99_BUDGET_MS 8.3, the two sanctioned wake exemptions"
provides:
  - "tests/guards/frozen-harness.test.ts: SHA-256 pins of the frozen harness (spawnTestFlyers by its text), thresholds.ts, thresholds-collisions.ts and the Phase 26 thresholds files; TRAFFIC_HARNESS_FILES"
  - "tests/acceptance/thresholds-traffic.ts: TRAFFIC_SEEDS (Onisqu and Teanrebi, epochs 1 to 10), TRAFFIC_HORIZON_TICKS 36,000, IDLE_WINDOW_TICKS 21,600, rules R1 to R8, the run floors"
  - "tests/measure/oolite-comparison-thresholds.ts: T1 to T6, COMPARISON_SYSTEMS, MIN_RUNS_PER_SYSTEM 20, T_END_SECONDS 300, T1_EXCEPTIONS, the exclusions (countedRole) and the statistical tests as pure functions"
  - "tests/measure/repop-soak-rules.ts: the soak world (Onisqu epoch 13), the worst-load reading, the kill injector, the readings and D-01's outcomes (classifySoakReading)"
affects: [26-04, 26-05, 26-08, 26-13, 26-15, 26-16, 26-18]

actuals:
  tokens: 16500
  tasks: 3
  commits: 3

plan_head_before: 62af863737c8f7bd2a959054090a205f725e9c0d
plan_head_after: a4411983

tech-stack:
  added: []
  patterns:
    - "A frozen thresholds module is pinned by SHA-256 in one guard; a list that grows (TRAFFIC_HARNESS_FILES) lives in the guard, never in a pinned file"
    - "A function inside a file with other changeable code is pinned by its own text (export line to the closing brace at column 0)"
    - "Statistical acceptance tests are pure functions with hand-worked boundary examples and a mutation check"

key-files:
  created:
    - tests/guards/frozen-harness.test.ts
    - tests/acceptance/thresholds-traffic.ts
    - tests/acceptance/thresholds-traffic.test.ts
    - tests/measure/oolite-comparison-thresholds.ts
    - tests/measure/repop-soak-rules.ts
  modified: []

key-decisions:
  - "The self-tests of all three thresholds modules live in tests/acceptance/thresholds-traffic.test.ts, as the plan's files list and verify command name it (no separate test file per measure module)"
  - "T1's exclusions are role families (a role equal to the family or starting with family-), so buoy-witchpoint, asteroid-alternative, thargoid-mothership, assassin-light and rockhermit-pirate are covered without listing every Oolite role"
  - "The worst-load reading (g0-s166) has its own classifier, classifyWorstLoadReading, that drops the starvation stop, as the plan judges it by the peak and cost rules only"
  - "A void timing reading classifies as retake: it neither fires nor clears a stop rule"

patterns-established:
  - "Pin update rule: a pinned text changes only in a commit that carries Detector-change-approved-by-owner and updates its pin in the same commit; Phase 26 thresholds files change only by a consensus-agreed tightening or correction"
  - "The first run of the traffic harness is the first remote run of npm run test:acceptance:traffic, with or without -t"

requirements-completed: [QUAL-12, QUAL-13, AI-13, WORLD-19]

coverage:
  - id: D1
    description: "The frozen acceptance harness and both existing thresholds files are pinned by SHA-256 (spawnTestFlyers by its text); a change fails with a message naming the trailer"
    requirement: "QUAL-12"
    verification:
      - kind: unit
        ref: "tests/guards/frozen-harness.test.ts#frozen harness pins (security item 5, D-02)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The traffic acceptance thresholds (20 seeds, 300 s horizon, 180 s idle window, R1 to R8, run floors) are committed and pinned before any traffic run"
    requirement: "AI-13"
    verification:
      - kind: unit
        ref: "tests/acceptance/thresholds-traffic.test.ts#TRAFFIC_SEEDS"
        status: pass
      - kind: unit
        ref: "tests/acceptance/thresholds-traffic.test.ts#the traffic horizon and the idle window"
        status: pass
    human_judgment: false
  - id: D3
    description: "The Oolite comparison thresholds T1 to T6 are committed and pinned, with the statistical tests judging hand-worked examples"
    requirement: "QUAL-13"
    verification:
      - kind: unit
        ref: "tests/acceptance/thresholds-traffic.test.ts#poissonCountsAgree"
        status: pass
      - kind: unit
        ref: "tests/acceptance/thresholds-traffic.test.ts#compositionWithinBound"
        status: pass
    human_judgment: false
  - id: D4
    description: "The soak's outcome rules of D-01 are committed and pinned and classify example readings into starvation, peak, cost and commit"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/acceptance/thresholds-traffic.test.ts#classifySoakReading"
        status: pass
    human_judgment: false

duration: 85min
completed: 2026-12-11
status: complete
---

# Phase 26 Plan 01: Thresholds First and the Frozen-Harness Guard Summary

**A SHA-256 guard over the frozen acceptance harness (spawnTestFlyers pinned by its text) and the three Phase 26 thresholds modules (traffic acceptance R1 to R8 with the IN-05 idle window, Oolite comparison T1 to T6 as pure statistical tests, the soak's D-01 outcome rules), all committed and pinned before any run.**

## Performance

- **Duration:** about 1 h 25 min (about 35 min of work, the rest waiting on the shared remote queue)
- **Started:** 2026-12-11T02:17:00Z
- **Completed:** 2026-12-11T03:45:00Z
- **Tasks:** 3
- **Files modified:** 5 (all created)

## Accomplishments

- Security-audit item 5 closed: `tests/guards/frozen-harness.test.ts` reads `FROZEN_HARNESS_FILES` and pins each file, plus `thresholds.ts` and `thresholds-collisions.ts`; `src/sim/ai/test-spawn.ts` is pinned only by the text of `spawnTestFlyers`, so its other `?test=1` hooks can still change. The failure message names the path and `Detector-change-approved-by-owner`. Planted one-character changes of every pinned text and an extraction that cannot find the function are refused.
- `tests/acceptance/thresholds-traffic.ts`: 10 seeds of Onisqu (g0-s219, government 0, tech level 5) and 10 of Teanrebi (g0-s18, government 7) at epochs 1 to 10; horizon 36,000 steps (300 s), idle window 21,600 steps (180 s, three times the 60 s `behaviourEscortMothership` reconsider, `oolite-escortAI.js:77-80`), `MAX_IDLE_WINDOWS` 0; rules R1 (every `aiFaulted` site, `think`, `event`, `idleFallback`) to R8; the run floors. The self-test checks every seed against the committed galaxy-0 records.
- `tests/measure/oolite-comparison-thresholds.ts`: Qudira and Teanrebi, 20 runs per side, 300 game seconds; T1 within 1e-12 relative with the two named exceptions (D-03 smuggler pair for g7-s162, assassins recorded not compared, `oolite-populator.js:326-327` and `:595-601`); T2/T4 bound; T3 conditional binomial Poisson test at alpha 0.01 and the 99 % Poisson interval; T5 bucket fractions within 0.25 for classes of 20 or more; T6 two-proportion test or "not measured"; exclusions by role family, light hunters by their leader's role.
- `tests/measure/repop-soak-rules.ts`: Onisqu at epoch 13, the labelled worst-load reading (g0-s166 epoch 2), the 120 s kill injector, two reading runs and one listener run of 432,000 steps, the readings, the void-timing rule, and D-01's outcomes (starvation over 120 s or over half the gates skipped, peak 200, p99 8.3 ms or frame p95 16.7 ms, otherwise 152 committed). The restated constants are read back from the frozen soak's text.
- The guard pins all three new modules (`TRAFFIC_HARNESS_FILES` inside `PHASE_26_PINS`), and its header carries the pin update rule for 26-15 and the definition of the traffic harness's first run.

## Task Commits

1. **Task 1: A guard pins the frozen harness files end to end (security item 5)** - `492c9ee9` (test)
2. **Task 2: The traffic acceptance thresholds, the idle window and the run floors** - `167fb8c0` (test)
3. **Task 3: The Oolite comparison thresholds (T1 to T6) and the soak's outcome rules** - `a4411983` (test)

## Files Created/Modified

- `tests/guards/frozen-harness.test.ts` - the pin table, the Phase 26 table and `TRAFFIC_HARNESS_FILES`, the extraction of `spawnTestFlyers`, planted samples.
- `tests/acceptance/thresholds-traffic.ts` - the traffic run's seeds, horizon, idle window, rules and floors (frozen).
- `tests/acceptance/thresholds-traffic.test.ts` - self-tests of all three thresholds modules.
- `tests/measure/oolite-comparison-thresholds.ts` - T1 to T6, the systems, the exclusions and the statistical tests (frozen).
- `tests/measure/repop-soak-rules.ts` - the soak world, readings and D-01 outcome rules (frozen).

## Pins (SHA-256 at their commits)

| Text | SHA-256 |
|------|---------|
| tests/acceptance/detectors.ts | d9c798c0bd99604b35e29086ed230450e8c36261ec271ce8083103a2d63d7707 |
| tests/acceptance/detectors.test.ts | 1ef16d4920f8dba9b7e978a327d2acf8be5f81c79ae25f798cbef55d4cdd5173 |
| tests/acceptance/npc-flight.acceptance.ts | 99404b5da5156a00f5d9fc3ddf19975113c0dd486b3ce5a1455bfa00cd9f4cae |
| src/sim/ai/pilots/flight-script.ts | 7db80b13ad90e26ff87f844d297d79f786d00e9a486b89607aee151ba989bf98 |
| src/sim/ai/test-spawn.ts#spawnTestFlyers | 0f2e2bac60ed1dc5a263ff3bba055a300658e60c6ef7e646d39baae351e4e1de |
| tests/acceptance/thresholds.ts | 0ec54c0a4cf0980a83ef8ea842927db2bf9d813a08651ab801303e8ab0e52acb |
| tests/acceptance/thresholds-collisions.ts | 87f8fe13165cb0c5dab75a2550da7a9ac32f5a765e3667b3c89cd668287eddcf |
| tests/acceptance/thresholds-traffic.ts | 1bfae6d870363bbb8bb4bcf3e563d066225aad15076eb9b17a746e6ea7460bd1 |
| tests/measure/oolite-comparison-thresholds.ts | d1bbc35973d7cb924496210806ef5390f3452f846693020793d0a38968df1c3e |
| tests/measure/repop-soak-rules.ts | 04551fa34190d84c16c693b988f8028b8611b0dc2983e321cd5cb90e7fd37c89 |

## Decisions Made

See `key-decisions` in the frontmatter. In short: all self-tests sit in the one test file the plan names; exclusions are matched by role family; the worst-load reading has its own classifier without the starvation stop; a void timing reading is retaken.

## Deviations from Plan

### Finding (stop-and-report, no change made)

**`spawnTestFlyers` is NOT unchanged since the harness commit.** The plan asked to record that it is unchanged (the todo says so) after confirming with `git log -L` (read only). The confirmation fails: `git log -L '/^export function spawnTestFlyers(/,/^}/:src/sim/ai/test-spawn.ts'` shows one change after the harness commit `ab7343bf` (2026-11-16): `72b6a190` (2026-11-17, `fix(16): route cbrt, sin and cos through src/sim/math.ts in world-core (WR-02)`) replaced `Math.cos`/`Math.sin` of `FLYER_SPREAD_ANGLE` with `mathCos`/`mathSin`. Its message says "no value changes and no golden moves", and it carries no owner trailer. The guard pins today's text (with that change), as the plan says. Whether this needs a retroactive owner note is for the orchestrator; no file was changed for it. The todo's sentence "The frozen function `spawnTestFlyers` itself is unchanged" is therefore inaccurate (26-18 closes the todo).

### Other notes

- **Task-level TDD (`tdd="true"`):** each task is test-only (a guard and frozen thresholds modules with their self-tests), so there is no separate implementation to put behind a RED commit. Applied as test-first in-session: the guard was shown to fail on a wrong pin with the trailer message before the commit, and the statistical tests were shown to catch four loosened thresholds (a slack of 2 ships, alpha 0.005, z 3.5, a starvation window at >=) in a mutation run before the pins were taken. One commit per task, as the executor brief says.
- **Tracer gate (Task 1):** automated-only verify, end-of-phase mode: re-run after the commit, green, continued.

**Total deviations:** 0 auto-fixed. **Impact on plan:** none; one factual finding reported above.

## Issues Encountered

- ESLint refused `expect.any(Number)` inside `toEqual` (`no-unsafe-assignment`); replaced by an explicit assertion before the commit.
- Shared scratchpad collision (for the orchestrator): my first remote run wrote to the session scratchpad's `remote-test.log`, the same path another job chain of this session uses (`$R run --rm test > $O/remote-test.log; ... remote-acc.log; ... remote-vf.log`). My redirect truncated that file at about 02:47Z, after that chain's test step had written to it, so that chain's `remote-test.log` result is lost (its `remote-acc.log` and `remote-vf.log` are untouched). I stopped my queued run while it was still waiting on the remote lock, so nothing of mine was written there, and reran under `scratchpad/26-01-executor/remote-full-test.log`. That chain's full-suite result should be taken again if it is needed.

## Test Evidence

- Local (Docker): `docker compose run --rm test npx vitest run tests/acceptance/thresholds-traffic.test.ts tests/guards/frozen-harness.test.ts` exit 0, 115 tests; `docker compose run --rm test npx vitest run tests/guards` exit 0, 43 files, 598 tests; `docker compose run --rm typecheck` exit 0; `docker compose run --rm lint` exit 0.
- Remote full suite (`wegolite-remote-run.sh run --rm test` at `a4411983`): exit 0, 489 files passed and 1 skipped, 16,480 tests passed and 173 skipped (`snapshot a4411983`).
- No traffic, soak or comparison run was made (prohibited by the plan); no `src/` change, so no 20-seed acceptance rerun.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 26-15 adds its runner, spec, Vitest config and npm script to `TRAFFIC_HARNESS_FILES` in the guard (the npm script needs a new pin kind for a `package.json` entry), in its creating commit and before the first run.
- 26-13 and 26-16 read their rules from `repop-soak-rules.ts` and `oolite-comparison-thresholds.ts`.

---
*Phase: 26-repopulation-and-milestone-acceptance*
*Completed: 2026-12-11*

## Self-Check: PASSED

- All five created files exist; task commits 492c9ee9, 167fb8c0 and a4411983 are ancestors of HEAD.
- Acceptance criteria of all three tasks re-run: PASS (rg counts 5/3/clean diff; 4/2/2/3; 2/2/6/2/3/2).
