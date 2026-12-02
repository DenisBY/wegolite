---
phase: 23-priority-ai-traders-and-pirates
plan: 36
subsystem: sim-ai
tags: [priority-ai, timing, float64, fast-check, property-test]

requires: []
provides:
  - "wakeTickAfter(nowTick, delaySeconds): Oolite's strict-greater float64 wake tick, total and clamped to the uint32 domain"
  - "MAX_AI_TICK = 0xffffffff, the AI zone's spelling of MAX_UINT32 (pinned by test)"
  - "brute-force property tests/sim/ai/priority/wake.property.test.ts"
affects: [23-08, 23-18]

actuals:
  tokens: 3900
  tasks: 2
  commits: 2
plan_head_before: 1c04fdc8c116079c568b71b979e1153609f7edbe
plan_head_after: e04d4d1f

tech-stack:
  added: []
  patterns:
    - "Wake times convert to ticks only through wakeTickAfter; ticks() stays for durations"

key-files:
  created:
    - tests/sim/ai/priority/wake.property.test.ts
  modified:
    - src/sim/ai/time.ts
    - tests/sim/ai/time.test.ts

key-decisions:
  - "A nowTick outside the uint32 tick domain (non-integer, negative, NaN, past the bound) gives MAX_AI_TICK, so wakeTickAfter is total and its search always terminates; the plan named only the delay and result-clamp totality cases"

patterns-established:
  - "Strict wake: the first tick T with T/120 > now/120 + delay in float64, scheduled as ctl.scheduleWake(self, wakeTickAfter(now, d) - now)"

requirements-completed: [AI-02]

coverage:
  - id: D1
    description: "wakeTickAfter returns the tick Oolite's strict float64 clock comparison gives (0.5 s from tick 0 is 61; every reconsiderNow band from four start ticks, including 0.1 + 0.7 from tick 0 giving 96)"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/time.test.ts#wakeTickAfter"
        status: pass
    human_judgment: false
  - id: D2
    description: "A wake scheduled with wakeTickAfter fires on exactly that tick in a real stepWorld (thinks [120, 181], not 180)"
    requirement: AI-02
    verification:
      - kind: integration
        ref: "tests/sim/ai/time.test.ts#a wake scheduled with wakeTickAfter in a real stepWorld"
        status: pass
    human_judgment: false
  - id: D3
    description: "Brute-force property (1000 runs) and totality property over arbitrary doubles; both fail on the >= mutant"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/wake.property.test.ts#wakeTickAfter"
        status: pass
    human_judgment: false
  - id: D4
    description: "MAX_AI_TICK exported once from src/sim/ai/time.ts and pinned equal to MAX_UINT32"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/time.test.ts#MAX_AI_TICK is the world's uint32 bound, MAX_UINT32"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 36: The strict-greater wake tick Summary

**`wakeTickAfter` turns a priority-AI delay into the tick on which Oolite's strict float64 clock comparison wakes the ship. It is checked against a brute-force search and through one real `stepWorld` wake, and `MAX_AI_TICK` gives the AI zone its uint32 bound.**

## Performance

- **Duration:** about 25 min of work (wall clock longer: remote queue)
- **Started:** 2026-12-02T01:45Z
- **Completed:** 2026-12-02T02:25Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- `src/sim/ai/time.ts`: `wakeTickAfter(nowTick, delaySeconds)` returns the first tick T with `T / 120 > nowTick / 120 + delaySeconds` in float64. This follows `_resetReconsideration` (oolite-priorityai.js:231-241) and the wake check at ShipEntity.m:2479-2482. The search starts from the rounded estimate and moves at most a step or two each way. It is total: a non-finite or negative delay gives `nowTick + 1`, a result past the bound gives `MAX_AI_TICK`, and a `nowTick` outside the tick domain gives `MAX_AI_TICK`. The module header now says that `ticks()` converts durations and `wakeTickAfter` converts wake times.
- `export const MAX_AI_TICK = 0xffffffff` is defined once, and its doc names `MAX_UINT32` and the AI-zone import ban. A test pins it equal to `MAX_UINT32` from `src/sim/world/limits.ts`.
- Unit cases with literal expected ticks worked out from the strict rule:
  - 0.5 s from tick 0 gives 61.
  - 0.5 s from tick 120 gives 181.
  - A delay of 0 gives the next tick.
  - Every `reconsiderNow` band (accuracy -5..10) from start ticks 0, 7, 1 000 003 and 4 294 000 000. From tick 0 at accuracy 3, `0.1 + 0.7` = 0.7999999999999999 falls just below 96/120, so the wake fires on tick 96, not 97. This is the C5 pitfall in a real band.
  - The totality cases.
- World case: a synthetic module first thinks at tick 120 and schedules `wakeTickAfter(tick, 0.5) - tick`. In a real `stepWorld` it thinks on `[120, 181]`, with the expected value a literal.
- Property file: (1) for any uint32 `nowTick` and any delay in [0, 3600] s, the result equals a linear search from `nowTick` written in the test, capped at the bound. It runs 1000 times, and the arbitraries weight in whole-tick delays, the band delays, whole-second ticks and the bounds. (2) For arbitrary doubles, NaN and infinities included, the result is an integer in `0..MAX_UINT32` and either greater than `nowTick` or the bound.

## Task Commits

1. **Task 1: one wake end to end (tracer)** - `9b88aae3` (feat)
2. **Task 2: the brute-force property and totality** - `e04d4d1f` (test)

## Mutation results (acceptance criteria)

I changed both strict `>` comparisons in `wakeTickAfter` to `>=` by hand, then restored the file from a backup copy (the diff is clean):
- `tests/sim/ai/time.test.ts`: 7 tests fail. These include 0.5 s from tick 0 (expected 61, got 60), a zero delay (got 0) and every band table. The world case fails with `[120, 180]` against `[120, 181]`, so the second think comes one tick early.
- `tests/sim/ai/priority/wake.property.test.ts`: both properties fail, and fast-check shrinks the counterexample to `[0, 0]` (expected 1, got 0).

## TDD Gate Compliance

Task 2 (`tdd="true"`) tests a function that Task 1, the tracer, had already shipped, as the plan intended. There was nothing to implement after RED, so there is no `feat` commit for Task 2. The plan says to fix `wakeTickAfter` only if the property finds a case, and it found none. RED was shown against the `>=` mutant:
- **RED:** `docker compose run --rm -T test npx vitest run tests/sim/ai/priority/wake.property.test.ts --reporter=junit` on the mutated source, exit 1. The record went through `gsd-tools check tdd-red-evidence`, which returned `RED_EVIDENCE_OK` (`target_test_failed`).
  - Matched test: `wakeTickAfter > should equal the first tick a linear search finds strictly past the float64 wake time`.
  - A first attempt with the `tap-flat` reporter was rejected as `invalid_record`, because Vitest's TAP output puts fast-check's multi-line message in YAML that the classifier cannot parse. The JUnit run replaced it.
  - Semantic assessment: the target test ran and failed on its planned assertion (`expected +0 to be 1`) for the intended reason. The non-strict comparison returns `nowTick` itself for a zero delay. There were no load, fixture or syntax faults.
- **GREEN:** the unmutated source passes both properties and all 15 time tests. The GREEN code is `feat(23-36)` `9b88aae3`, which is older than the `test(23-36)` commit `e04d4d1f`. The phase review will see a feat commit with no RED commit before it in git history. The mutant RED evidence is recorded here for that check.

## Files Created/Modified

- `src/sim/ai/time.ts`: `MAX_AI_TICK`, `wakeTickAfter`, updated header
- `tests/sim/ai/time.test.ts`: the `MAX_AI_TICK` pin, the wake unit cases and the `stepWorld` case
- `tests/sim/ai/priority/wake.property.test.ts`: the brute-force and totality properties (new)

## Decisions Made

- An out-of-domain `nowTick` returns `MAX_AI_TICK`. Without this guard, a NaN or infinite `nowTick` would loop forever in the search. "Total, never throws" is the plan's own truth, and this applies it to the second argument as well.
- The test-only "linear search" oracle starts at `nowTick`. `nowTick / 120` is never past the wake for a non-negative delay, and float64 division is monotone, so the first hit is the smallest tick.

## Deviations from Plan

None in behaviour. One mechanical fix: `fc.assert` is synchronous in fast-check 4.11, and lint (`@typescript-eslint/await-thenable`) rejects `await fc.assert`. The property tests therefore call it without `await`, as `tests/sim/ai/priority-params.test.ts` already does.

**Total deviations:** 0 auto-fixed.

## Verification

- `docker compose run --rm test npx vitest run tests/sim/ai/priority/wake.property.test.ts tests/sim/ai/time.test.ts tests/guards/ai-zone.test.ts`: 3 files, 124 tests passed
- `docker compose run --rm lint`: exit 0
- `docker compose run --rm typecheck`: exit 0
- Full suite on the remote (`wegolite-remote-run.sh run --rm test`, snapshot `e04d4d1f`): 362 files passed, 1 skipped; 11586 tests passed, 16 skipped; exit 0
- QUAL-12 20-seed acceptance: not due. `src/sim/ai/**` is not a QUAL-12 path and nothing calls `wakeTickAfter` yet (plan `<verification>`).
- No CHANGELOG entry: an internal function with no user-visible change. No FIDELITY row: this matches Oolite's rule, and the totality cases cover inputs Oolite never produces.

## Issues Encountered

None.

## User Setup Required

None.

## Next Phase Readiness

- Plan 23-08 can import `wakeTickAfter` and `MAX_AI_TICK` from `src/sim/ai/time.ts` (`./time.js` or `../time.js`, both inside the AI-zone allow-lists) for `setPriorities`, `reconsiderNow` and `reconsiderIn`. Plan 23-18 can do the same for the launch end tick.

Skills read: typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (all from `.claude/skills/`); `vitest` and `javascript-testing-expert` loaded through the Skill tool.

## Self-Check: PASSED

- FOUND: src/sim/ai/time.ts, tests/sim/ai/time.test.ts, tests/sim/ai/priority/wake.property.test.ts
- FOUND: 9b88aae3, e04d4d1f (ancestors of HEAD)

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*
