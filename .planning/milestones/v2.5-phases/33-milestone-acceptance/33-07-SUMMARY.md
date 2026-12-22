---
phase: 33-milestone-acceptance
plan: 07
subsystem: simulation
tags: [oolite-reference, escape-capsule, shuttle-ai, measure, fidelity]

requires:
  - phase: 33-01
    provides: the frozen rules, tolerances and verdict functions of C0 to C7
  - phase: 33-05
    provides: the judged Oolite sample (tests/fixtures/oolite-reference/abandonment.json)
  - phase: 33-06
    provides: Wegolite's side of the measure and the freeze of the eight instruments
provides:
  - 33-COMPARISON.md, every scenario C0 to C7 with both sides, rule, verdict and class
  - the section "Established divergences", none on the current code
  - a new escape capsule starts with the witchpoint as its destination, as in Oolite
  - two todos, the capsule's landing time and the default destination of other new ships
affects: [33-08, 33-09, 33-10]

actuals:
  tokens: 6862
  tasks: 3
  commits: 3
plan_head_before: daf0df50929f346036a2ec68628ec2fcac1e48f0
plan_head_after: 6a6a4f699dd89b72774e876d153685ad7155bef4

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/33-milestone-acceptance/33-COMPARISON.md
    - .planning/todos/pending/2026-12-22-capsule-landing-time-differs-from-oolite.md
    - .planning/todos/pending/2026-12-22-new-ship-destination-default.md
  modified:
    - .planning/phases/33-milestone-acceptance/33-RUNS.md
    - .planning/todos/pending/2026-12-19-population-shuttles-shuttle-tree.md
    - src/sim/world/capsule.ts
    - tests/sim/world/capsule.test.ts
    - tests/sim/ai/priority/shuttle.test.ts

key-decisions:
  - "The initial destination is fixed for escape capsules only; the same default of every other new ship is a todo, because no other ship flies the shuttle AI and changing it moves every world hash"
  - "The landing time is no port error: FIDELITY E-273 (owner decision 2026-12-06) and Oolite's frame step in the reference container explain it"

patterns-established: []

requirements-completed: [QUAL-16]

coverage:
  - id: D1
    description: "The comparison report with every scenario C0 to C7, the classes and the established divergences"
    requirement: QUAL-16
    verification:
      - kind: other
        ref: "Task 2's verify: hash check 8 OK; rows C0 to C7 and the section present"
        status: pass
      - kind: unit
        ref: "tests/guards/frozen-harness.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A new escape capsule heads for the witchpoint in the second between its choice and its next think, as in Oolite"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/sim/world/capsule.test.ts#starts with the witchpoint as its destination, not the point it was launched at"
        status: pass
      - kind: integration
        ref: "tests/sim/ai/priority/shuttle.test.ts#should head for the witchpoint for the second between its choice and its next think, then for the station"
        status: pass
      - kind: other
        ref: "tests/measure/abandonment.measure.ts at 74933ee8, run judged 3 of 33-RUNS.md: every scenario agrees"
        status: pass
    human_judgment: false

duration: 37 min
completed: 2026-12-22
status: complete
---

# Phase 33 Plan 07: The Abandonment Comparison and the Capsule's First Destination Summary

**Abandonment and capsules compared with headless Oolite: every scenario agrees, after one port error, the capsule's initial destination, was found by scenario C3 and fixed**

QUAL-16 is shared with later plans of this phase; this plan delivers its comparison part.

## Task Commits

1. **Task 1: the judged run, twice** - `daf0df50` (docs), by the orchestrator, before this plan's commit ledger starts
2. **Task 2: the report** - `53efdd65` (docs)
3. **Task 3: the fix with its tests** - `74933ee8` (fix); its rerun of the judged measure - `6a6a4f69` (docs)

## What was found

- **First judged run:** C0, C1, C2, C4, C5 and C6 agree. C3 differs in 2 of 24 rows: at 30 s the capsules of `cobra3-trader` and `python` were 63.0 m and 74.1 m farther from the hulk than Oolite's (tolerances 60.6 m and 70.2 m). All 18 random tests agree, so no confirmation run was due.
- **Cause:** Oolite sets no destination for a new capsule, so it is the zero vector, the witchpoint (`ShipEntity.h:192`, `ShipEntity.m:2047-2072`). Wegolite's was the launch point. The shuttle AI flies to it for the second after its choice, so Wegolite's capsules came onto their course 1 to 2 s sooner.
- **After the fix:** the whole measure at `74933ee8` agrees in every scenario. C3 at 30 s is 10.7 m and 20.9 m. Only the twelve distances of C3 changed, out of 222 lines.

## The tests' failure on the code before the fix

```
FAIL tests/sim/world/capsule.test.ts > spawnCapsule > starts with the witchpoint as its destination, not the point it was launched at
AssertionError: expected { x: 100, y: 200, z: 300 } to deeply equal { x: +0, y: +0, z: +0 }

FAIL tests/sim/ai/priority/shuttle.test.ts > a capsule with the shuttle AI near the main station > should head for the witchpoint for the second between its choice and its next think, then for the station
AssertionError: expected { x: -31434.124408422005, …(2) } to deeply equal { x: +0, y: +0, z: +0 }

Tests  2 failed | 23 passed (25)
```

The first version of the second test failed on a wrong expectation of its own (the behaviour changes to `FLY_TO_DESTINATION` one update after the choice). It was corrected and run again on the unfixed code; the output above is from that run.

## Checks

| Check | Result |
|---|---|
| Hash check of the eight instruments, before the verdicts and before and after the rerun | 8 OK each time |
| `vitest run tests/guards/frozen-harness.test.ts` | 48 passed |
| `vitest run tests/sim/world tests/sim/ai/priority/shuttle.test.ts tests/guards` on the fix | 5,450 passed, 2 skipped |
| `lint`, `typecheck` | exit 0 |
| Judged measure at `74933ee8`, remote | exit 0, every scenario agrees |
| Full unit suite at `74933ee8`, remote | exit 0: 19,702 passed, 184 skipped (604 files, 1 skipped) |

No twin hash or golden moved, so nothing was re-pinned.

## Would a player see it?

- **The fix:** hardly. A capsule turns toward its goal 1 to 2 s later than before. No CHANGELOG line.
- **The landing:** yes, if the player watches a capsule at the planet. In Wegolite it stops above the surface, turns and goes in, 82 s from 3,000 m. In Oolite it backs away to about 700 m while it turns, and is down after 189 s. About 74 s of the 106 s follow from the owner's decision E-273; about 32 s are the slow frames of the reference container.
- **The docking:** yes. A capsule docks after 102 s instead of 276 s, because the stand-in dock has no holding lanes (E-265, todo WORLD-13).

No rule judged these two times, and neither is a port error.

## For plan 33-09

- "Established divergences" is empty on the current code: no new FIDELITY row comes from it.
- No FIDELITY row described the capsule's old initial destination.
- The row E-273 could name the measurement: a slow ship such as the capsule comes back and lands about 74 s later in Oolite; it does not drift off for good.
- The row "The relaunched capsule's forward speed" covers capsules launched from a hold. They now start with the witchpoint as well. Oolite relaunches the same ship object, so its destination is whatever it last held. This was read in the source, not measured.

## Deviations from Plan

None that changed the work. Two notes:

- For the diagnosis a probe of its own (`abandonment-diag/`) and one Oolite session (`runs-33/diag-trace-1/`) were made outside the repository. They are no sample; the eight instruments and all judged directories are untouched.
- The two journey times got a todo or a pointer to one although no rule judged them, because they differ far beyond chance.

## Not run

- `verify`, `verify-full` and the browser specs. No hash moved, and plan 33-10 runs them.
- The acceptance runs and the companion ejection run that `AGENTS.md` asks for after a change under `src/sim/world/`. They are part of plan 33-10.

## Next Phase Readiness

`src/sim/world/capsule.ts` changed after the first judged run. By the table of plan 33-10 the comparison was repeated at once; the final runs and CI follow in plans 33-08 and 33-10.

## Self-Check: PASSED
