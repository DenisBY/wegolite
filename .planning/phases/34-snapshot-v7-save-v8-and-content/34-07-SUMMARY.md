---
phase: 34-snapshot-v7-save-v8-and-content
plan: 07
subsystem: testing
tags: [acceptance-round, baseline-comparison, snapshot-v7, goldens, hash-literals, traffic-run]

requires:
  - phase: 34 plan 01
    provides: baseline/ (checksums, hash-literal inventory, the three runs' lines, COMMANDS.md)
  - phase: 34 plan 03
    provides: world snapshot 7 with the missile, E.C.M. and launch-tick fields
  - phase: 34 plan 04
    provides: the E.C.M. blasts of the world and the station's due tick
  - phase: 34 plan 05
    provides: the player's version-7 combat members
  - phase: 34 plan 06
    provides: the AI timer key, the reserved names and the seams guard
provides:
  - "Acceptance round 1 (D-07): the 20-seed, collisions and traffic runs after the snapshot bump equal the baseline line for line"
  - "round1/ under the phase directory: three check files, the hash-literal inventory and the three lines files"
affects: [34-08, 34-09, 34-10, 34-11, 34-12, 34-13, 34-14]

estimate:
  tokens: 30000
  tasks: 2
actuals:
  tokens: 19312
  tasks: 2
  commits: 2
plan_head_before: 36dc0e586b6809d3534d7bbe2cbb2464bbc22a07
plan_head_after: b0b70257139e845ddc55bdfebd94020cef44d1ec

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round1/goldens.check
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round1/content-goldens.check
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round1/fixtures.check
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round1/hash-literals.txt
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round1/acceptance.lines
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round1/collisions.lines
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round1/traffic.lines
  modified: []

key-decisions:
  - "The full Vitest suite was not rerun: the code outside .planning/ at the start commit is identical to d208efdd, whose remote suite exited 0"

requirements-completed: [FOUND-23]

coverage:
  - id: D1
    description: "The 20-seed, collisions and traffic runs give the baseline's per-seed lines after the snapshot bump and before any catalogue change"
    requirement: FOUND-23
    verification:
      - kind: integration
        ref: "npm run test:acceptance, test:acceptance:collisions and test:acceptance:traffic on test-machine at 81c0cd60, then diff -u against baseline/*.lines"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every behaviour golden, content golden and recorded fixture keeps its baseline sha256, and every baseline hash literal is still in the tree"
    requirement: FOUND-23
    verification:
      - kind: other
        ref: "sha256sum -c of the three baseline files (exit=0) and LC_ALL=C comm -23 of the inventories (empty)"
        status: pass
    human_judgment: false

duration: 40min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 07: Acceptance Round 1 Summary

**The snapshot bump moved nothing: the 20-seed, collisions and traffic runs equal the baseline at all 20 seeds, and no golden, fixture or hash literal changed.**

## Performance

- **Duration:** 40 min, of which the traffic run took 36 min
- **Started:** 2026-12-23T16:03:16Z
- **Completed:** 2026-12-23T16:43:34Z
- **Tasks:** 2
- **Files created:** 7 under `round1/` (no code changed)
- **Start commit (`$START`):** `36dc0e586b6809d3534d7bbe2cbb2464bbc22a07`

## The tree the round ran on

The three checks of Task 1 step 1 held: `WORLD_SNAPSHOT_VERSION = 7` is in `src/sim/world/snapshot.ts`, `git ls-files third_party/oolite` lists no `oolite_missile` file, and `ships-npc.json` holds no `missileLaunchPosition`. No catalogue plan has started, so this round sees only the format bump of plans 34-03 to 34-06.

## The full Vitest suite

Not rerun in this plan. `git diff --quiet d208efdd HEAD -- . ':!.planning'` exits 0 at the start commit, so the tree outside `.planning/` is the one plan 34-06 tested. Its remote run, from `/tmp/wegolite-34/34-06-suite.log`:

- `snapshot d208efdd`
- main run: 610 test files passed, 1 skipped; 20079 tests passed, 184 skipped
- `sun-close-replay` project: 1 test file and 348 tests passed
- last line: `exit=0 elapsed=697s snapshot=d208efdd`

## Static comparison

| File | Baseline entries | Last line | Result |
|------|------------------|-----------|--------|
| `goldens.check` | 21 | `exit=0` | every line OK |
| `content-goldens.check` | 14 | `exit=0` | every line OK |
| `fixtures.check` | 334 | `exit=0` | every line OK |

The file sets that the baseline's `git ls-files` commands give today equal the files named in the three checksum files.

`hash-literals.txt` has 157 lines, like the baseline's. `comm -23` exits 0 and prints nothing, and `comm -13` prints nothing too. The plan expected new lines from the new tests; there are none, so the two inventories are identical.

## Acceptance runs

All three ran on test-machine through the wrapper, one at a time, from this worktree at `81c0cd60` (the Task 1 commit on top of the start commit).

| Run | Command | Snapshot | Duration (wrapper / Vitest) | Result | Comparison |
|-----|---------|----------|-----------------------------|--------|------------|
| 20-seed | `run --rm test npm run test:acceptance` | `81c0cd60` | 104 s / 101.00 s | exit 0, 21 passed | equal to the baseline |
| collisions | `run --rm test npm run test:acceptance:collisions` | `81c0cd60` | 108 s / 105.06 s | exit 0, 21 passed | equal to the baseline |
| traffic | `run --rm test npm run test:acceptance:traffic` | `81c0cd60` | 2153 s / 2151.01 s | exit 0, 21 passed | equal to the baseline |

Each lines file has 21 lines (20 seeds and the totals). The 20 traffic seed lines carry `finalHash`. The logs are `/tmp/wegolite-34/round1-{acceptance,collisions,traffic}.log`. No line differed, so the rerun of the baseline commit that the plan describes for a difference was not needed.

## Task Commits

1. **Task 1: The static comparison on the merged tree** - `81c0cd60` (docs)
2. **Task 2: The three acceptance runs, compared seed by seed** - `b0b70257` (docs)

## Decisions Made

None beyond the plan, apart from the suite rerun below.

## Deviations from Plan

- **Task 1 step 2, the full suite:** the orchestrator's dispatch note allowed citing plan 34-06's run in place of a new one, provided the code diff is empty and the log ends green. Both were checked (see above).
- **Commit trailer:** the plan names `Claude Opus 5.6`; the commits carry `Claude Sonnet 5.6`, the model that ran the plan, as the phase's common executor brief asks.

No auto-fixes. No pin, golden, baseline file or normalisation was changed.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Success criterion 2 holds for the snapshot bump. A difference that appears in round 2 (plan 34-14) comes from the rack and the save (34-08, 34-09) or the content (34-10 to 34-13).
- In round 2 exactly `tests/golden/content/ships.json` and `tests/golden/content/ships-npc.json` are expected to fail the content-golden check (COMMANDS.md).

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*

## Self-Check: PASSED

- FOUND: round1/goldens.check
- FOUND: round1/content-goldens.check
- FOUND: round1/fixtures.check
- FOUND: round1/hash-literals.txt
- FOUND: round1/acceptance.lines
- FOUND: round1/collisions.lines
- FOUND: round1/traffic.lines
- FOUND: commit 81c0cd60
- FOUND: commit b0b70257
