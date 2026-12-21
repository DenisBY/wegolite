---
phase: 33-milestone-acceptance
plan: 01
subsystem: testing
tags: [oolite-reference, thresholds, binomial, frozen-harness, vitest, fast-check]

requires:
  - phase: 26-repopulation-and-milestone-acceptance
    provides: proportionsAgree, COMPARISON_ALPHA and the pin guard
  - phase: 32
    provides: the abandonment, the capsule and the shuttle tree that are compared
provides:
  - the frozen staging contract, constants and verdict functions of C0 to C7
  - PHASE_33_PINS in the frozen harness guard, to which plan 33-05 adds the fixture
affects: [33-04, 33-05, 33-06, 33-07, 33-09, 33-10]

actuals:
  tokens: 17255
  tasks: 2
  commits: 1
plan_head_before: 330c334e778e3f485f9ac39bb2730522a3b61f4a
plan_head_after: e65857f9bf258e8516e4ebb80c639d42fed8f6ef

tech-stack:
  added: []
  patterns:
    - "Thresholds as pure functions and constants, committed with their SHA-256 pin before any measurement"

key-files:
  created:
    - tests/measure/abandonment-thresholds.ts
    - tests/measure/abandonment-thresholds.test.ts
  modified:
    - tests/guards/frozen-harness.test.ts

key-decisions:
  - "journeyVerdict judges the two C5 tests one at a time: without an Oolite docking the docking test is not measured, while the landing test keeps its own verdict"
  - "A side without trials never agrees in podFitAgrees, hitCaseVerdict and choiceVerdict"

patterns-established:
  - "The module comment of the thresholds file is the staging contract for both sides"

requirements-completed: [QUAL-16]

coverage:
  - id: D1
    description: "The rules of C0 to C7 exist as tested pure functions and named constants, with the staging contract in the module comment"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "docker compose run --rm test npx vitest run tests/measure/abandonment-thresholds.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The thresholds file is pinned in the commit that creates it, and a changed digit fails the guard"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "docker compose run --rm test npx vitest run tests/guards/frozen-harness.test.ts"
        status: pass
    human_judgment: false

duration: 21 min
completed: 2026-12-21
status: complete
---

# Phase 33 Plan 01: Frozen Thresholds of the Abandonment Comparison Summary

**The staging contract, sample sizes, tolerances and verdict functions of the comparison C0 to C7 with headless Oolite, committed with their SHA-256 pin before any probe exists**

## Performance

- **Duration:** about 21 min
- **Started:** 2026-12-21T22:30Z
- **Completed:** 2026-12-21T22:51Z
- **Tasks:** 2
- **Files:** 3

## Accomplishments

- `tests/measure/abandonment-thresholds.ts` holds Parts 1 to 3 of the plan, the reading, session and instrument rules, the correction route and the expected differences in its module comment, and every value as an exported constant. Its only import is `./oolite-comparison-thresholds.js`.
- The eleven verdict functions the plan names, with 58 tests, two groups of them property tests.
- `PHASE_33_PINS` pins the file at `779a92500e964f065cfb1df0409ee5ca5a415ec65694af552c48b34990f4596e`.

## Task Commits

Both tasks share one commit, as the plan asks:

1. **Task 1: the thresholds file and its tests** - `e65857f9` (test)
2. **Task 2: the pin, in the same commit as the file** - `e65857f9` (test)

## Verification

| Check | Result |
|---|---|
| Test file run before the source file existed | failed, "Cannot find module './abandonment-thresholds.js'" |
| `vitest run tests/guards/frozen-harness.test.ts tests/measure/abandonment-thresholds.test.ts` | 104 passed (46 and 58) |
| `vitest run tests/guards tests/contract tests/measure` | 849 passed, 1 skipped, 60 files |
| `docker compose run --rm typecheck`, `lint` | exit 0, both also after the pin was added |
| Guard mutation: `POD_FIT_PER_HULL` 100 to 101 | the guard failed on this file; reverted, hash equal again |
| `rg 'from "\.\./\.\./src'` in the thresholds file | nothing |
| `rg -c PHASE_33_PINS tests/guards/frozen-harness.test.ts` | 3 |
| `git log -1 --name-only` at the commit | exactly the three files |

Compared before the commit, by scratch scripts outside the repository:

- every paragraph and table row of Parts 1 to 3 and of the rules in Task 1 stands word for word in the module comment, without the plan's own lead-ins such as "The reading rules, in the module comment and in `readRandomTest`";
- every constant that Task 1 names exists; its value was read against the plan;
- the intervals, test sizes, family figures (14.1 %, 16.7 %, 11.8 %, 0.125 %) and detectable differences were computed again with separate code and agree;
- the Lave distances agree with `deriveSystemLayout` (41,160 m, 82,273.476 m, 452,760 m), the pod chances and the energy 256 with the compiled hulls, and most of the cited Oolite lines were read in the checkout at 7437f22.

The numbers of Part 3 that come from the plan's simulation of C3 (0.58, 0.76, 1.13, 1.25, 2.24, 4.73 and so on) were copied, not computed again.

## Decisions Made

- `journeyVerdict(body, wegolite, oolite)` judges docking and landing one at a time. The plan's examples are per test, and its "No Oolite docking or no landing" is read per test too.
- `choiceVerdict` answers "differs" for a capsule without a choice, as the plan says. At N and W0 that finding is not one of the 18 random tests, so a caller that passes the verdict to `readRandomTest` has to look at `none` first.

## Deviations from Plan

No number or rule was changed. Small technical additions:

- **Extra constants.** The acceptance criterion asks for every number of Parts 1 and 2 as a constant, and the plan's list leaves some out. Added: `HIT_GRID_SIDE`, `HIT_EMITTER_HULL`, `HIT_WAIT_SECONDS`, `HIT_ENERGY_TOLERANCE`, `POD_FIT_WAIT_SECONDS`, `ABANDON_CHANCE`, `LAUNCH_BATCH_PER_HULL`, `SHIP_SPEED_TOLERANCE`, `RECOIL_AXIS_SLACK`, `DELAY_READING_SECONDS`, `STATION_CHOICE_CHANCE`, `JOURNEY_STATION_CAPSULES`, `JOURNEY_PLANET_CAPSULES`, `JOURNEY_TRACE_SECONDS`, `HULK_HULLS`, `SELF_DESTRUCT_TICKS`, `NATURAL_CAPSULES`, `STATED_INTERVALS`. Pooled counts and derived figures (300, 1,440, 48 places, 4,243 m) stay in the comment.
- **Empty samples.** A side without trials never agrees; the plan does not mention the case.

**Total deviations:** 0 auto-fixed. **Impact on plan:** none.

## Issues Encountered

None.

## Next Phase Readiness

- Plans 33-04 and 33-06 can read the contract and the constants from the file.
- For the probe of C6: Oolite's clock is about 1.8e11 s, where a double resolves about 0.00003 s. `explodedOnTime` has no slack below 10 s, as the plan states it, so an elapsed time should come from frame steps or another small clock, not from the difference of two absolute clock values.
- Not run here: the full unit suite (the orchestrator's step after the merge), any probe, Oolite session or Wegolite reading.

## Self-Check: PASSED

The three files exist, `e65857f9` is an ancestor of HEAD, and the committed thresholds file has the pinned hash.

---
*Phase: 33-milestone-acceptance*
*Completed: 2026-12-21*
