---
phase: 33-milestone-acceptance
plan: 02
subsystem: testing
tags: [vitest, playwright, determinism, escape-capsule, stellar-contact]

requires:
  - phase: 32-npc-escape-capsules-and-rescue
    provides: NPC abandonment, the capsule on the shuttle AI, the staged fight of ejection-switch.test.ts
  - phase: 29
    provides: the stellar death and its line on the game-over page
  - phase: 30
    provides: cabin-heat.spec.ts and its flight-start helpers
provides:
  - "tests/helpers/staged-abandonment.ts: a laser hit that makes a trader abandon ship at a known tick, shared by two test files"
  - "A cadence case with a live NPC capsule at 30, 60 and 144 Hz"
  - "A browser story of a death at the planet"
affects: [33-04, 33-06, 33-09, 33-10]

actuals:
  tokens: 5320
  tasks: 2
  commits: 2
plan_head_before: 330c334e778e3f485f9ac39bb2730522a3b61f4a
plan_head_after: 9295adbc260feeef4738ba95e238cae8ad3f35f0

tech-stack:
  added: []
  patterns:
    - "A cadence scenario may stage its fight in the constructor; its log carries end-state facts that every cadence must satisfy"

key-files:
  created:
    - tests/helpers/staged-abandonment.ts
  modified:
    - tests/sim/world/ejection-switch.test.ts
    - tests/sim/world/ai-cadence.test.ts
    - tests/e2e/cabin-heat.spec.ts

key-decisions:
  - "None beyond the plan"

patterns-established:
  - "Tests that need a live NPC capsule within a few steps use stageFightForHitAt(twin, ABANDON_TICK)"

requirements-completed: [QUAL-16]

coverage:
  - id: D1
    description: "A real laser hit makes a trader abandon ship and its capsule flies the shuttle AI, with equal world hashes and event logs at 30, 60 and 144 Hz"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/sim/world/ai-cadence.test.ts#should launch one capsule on the shuttle AI, and hash and log the same at 30, 60 and 144 Hz"
        status: pass
    human_judgment: false
  - id: D2
    description: "The staged abandonment is a shared helper; the seven switch-on cases pass with unchanged assertions"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/sim/world/ejection-switch.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "In the browser bundle a player who dives into the planet dies there and reads \"Crashed into the planet\""
    requirement: QUAL-16
    verification:
      - kind: e2e
        ref: "tests/e2e/cabin-heat.spec.ts#a ship that dives into the planet crashes, and the page says so"
        status: pass
    human_judgment: false

duration: 22min
completed: 2026-12-21
status: complete
---

# Phase 33 Plan 02: Capsule Cadence Case and Planet Story Summary

**A live NPC escape capsule now replays to the same world hashes at 30, 60 and 144 Hz, and a browser test flies the player into the planet and reads "Crashed into the planet".**

## Performance

- **Duration:** 22 min
- **Started:** 2026-12-21T22:30:34Z
- **Completed:** 2026-12-21T22:52:12Z
- **Tasks:** 2
- **Files modified:** 4 (1 created)

## Accomplishments

- `tests/helpers/staged-abandonment.ts` holds the staged fight that `ejection-switch.test.ts` used to keep to itself. The code moved unchanged; no `expect(` line of that file changed.
- `CapsuleScenario` in `ai-cadence.test.ts` runs 1,503 steps (three to the hit, 1,500 after it). Hashes and event logs agree at the three cadences.
- The planet story in `cabin-heat.spec.ts` closes the last gap in the five player stories.
- No file under `src/` and no function of `tests/helpers/ai-world.ts` changed.

## Task Commits

1. **Task 1: the staged abandonment as a shared helper, and the capsule cadence case** - `5faae6a7` (test)
2. **Task 2: the planet story in the browser** - `9295adbc` (test)

## Files Created/Modified

- `tests/helpers/staged-abandonment.ts` - the staged fight, its constants, `stepToHit`, `hitsOn`, `capsulesOf`
- `tests/sim/world/ejection-switch.test.ts` - imports the helpers it used to hold
- `tests/sim/world/ai-cadence.test.ts` - `CAPSULE_STEPS`, `CapsuleScenario` and its case
- `tests/e2e/cabin-heat.spec.ts` - the pose `CRASH` and the planet case

## Verification

| Check | Result |
|---|---|
| `ai-cadence`, `ejection-switch` and all of `tests/guards` (frozen harness included), local container, final tree | 50 files, 698 tests passed |
| `docker compose run --rm lint` | exit 0 (the first run failed on one line's formatting in the new helper; formatted, then clean) |
| `docker compose run --rm typecheck` | exit 0 |
| `npm run build:e2e && npx playwright test cabin-heat`, remote, snapshot `9295adbc` | 5 passed (33.4 s); the planet case took 4.8 s |
| `rg -c "function stageFightForHitAt" tests/sim/world/ejection-switch.test.ts` | no line |
| `rg -c "Crashed into the planet" tests/e2e/cabin-heat.spec.ts` | 2 |

Each mutation made the new cadence case fail, and each was reverted:

| Mutation | Failure |
|---|---|
| the 144 Hz run stepped once more than the others | the hash samples differ |
| one ship moved by 1 mm at the start of the 144 Hz run | the hash samples differ from the first sample on |
| the hit staged on tick 5, whose abandon roll fails | no capsule: the vacuity check fails |

A one-off reading of the run on each cadence: the player is still in flight at tick 1508, the capsule has chosen the main station, and hits are logged on ticks 8 and 68.

Not run here: the full unit suite, `verify` and the other browser specs. The orchestrator runs them after the wave.

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written.

Task 1 is marked `tdd="true"`, but it tests code that already exists, so there was no failing test to commit first. The mutations above stand in for the RED step.

## Issues Encountered

None.

## Known Limits

- The case counts fixed steps. It proves that a scenario with a live capsule repeats exactly under three frame rates, not that the result is independent of the step's length (the plan's flagged assumption).
- That the four earlier cadence tests and this one cover all the new hazards remains an assumption: the sun's contact has no case of its own.
- `tests/measure/ejection-staging.measure.ts:220` says that `ejection-switch.test.ts` stages its pirate that way. The staging code is now in the helper. The comment was left alone because the file is outside this plan.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Criteria 1 and 2 of the phase have a test for every hazard and story they name. Nothing blocks the later plans.

---
*Phase: 33-milestone-acceptance*
*Completed: 2026-12-21*

## Self-Check: PASSED
