---
phase: 34-snapshot-v7-save-v8-and-content
plan: 01
subsystem: testing
tags: [baseline, goldens, sha256, acceptance, traffic]

requires:
  - phase: 33-milestone-acceptance
    provides: the final v2.5 code tree (last code commit bf06ea64) and the totals of its runs
provides:
  - checksums of the 21 behaviour goldens, the 14 content goldens and the 334 recorded fixtures
  - inventory of the 157 source lines that hold a quoted 8-hex hash literal
  - per-seed lines of the 20-seed, collisions and traffic runs at the phase's starting code tree
  - the commands and comparison rules that plans 34-07 and 34-14 repeat
affects: [34-07, 34-14]

actuals:
  tokens: 27000
  tasks: 2
  commits: 2
plan_head_before: 74f48a636b73ecab90d2848c4b7dbe178e51dfe4
plan_head_after: 0ce5b254bf5dc7930b929a9d71a2c3e4afae9add

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/COMMANDS.md
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/goldens.sha256
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/content-goldens.sha256
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/fixtures.sha256
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/hash-literals.txt
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/acceptance.lines
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/collisions.lines
    - .planning/phases/34-snapshot-v7-save-v8-and-content/baseline/traffic.lines
  modified: []

key-decisions:
  - "Baseline measured at the phase's starting code tree, not taken from the v2.5 final runs (D-08)"

patterns-established: []

requirements-completed: [FOUND-23]

duration: 53min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 01: Starting-State Baseline Summary

**Checksums of every golden and recorded fixture, the hash-literal inventory and the per-seed lines of the three long runs, all taken at the starting code tree so that rounds 1 and 2 can compare seed by seed**

FOUND-23 is listed above because it is this plan's `requirements` field. This plan only lays its baseline; later plans of the phase carry the requirement.

## Performance

- **Duration:** 53 min, of which the traffic run is 36 min
- **Started:** 2026-12-23T12:46:04Z
- **Completed:** 2026-12-23T13:39:37Z
- **Tasks:** 2
- **Files modified:** 8, all new, all under `baseline/`

## Accomplishments

- `goldens.sha256` (21), `content-goldens.sha256` (14), `fixtures.sha256` (334) and `hash-literals.txt` (157 lines) verify against the starting tree.
- The three long runs passed 21 of 21, and their per-seed lines are committed with only `elapsedMs` removed.
- `COMMANDS.md` holds the capture, run, normalisation and comparison commands.

## Acceptance runs

| Run | Command (through `wegolite-remote-run.sh run --rm test`) | Snapshot | Duration (wrapper / Vitest) | Result |
|-----|----------------------------------------------------------|----------|-----------------------------|--------|
| 20-seed | `npm run test:acceptance` | `f6162a5c` | 109 s / 100.71 s | exit 0, 21 passed |
| collisions | `npm run test:acceptance:collisions` | `f6162a5c` | 111 s / 105.90 s | exit 0, 21 passed |
| traffic | `npm run test:acceptance:traffic` | `f6162a5c` | 2174 s / 2167.51 s | exit 0, 21 passed |

The todo `2026-11-16-phase-14-review-followups.md` asks for this record; it stays pending.

## Task Commits

1. **Task 1: checksums and hash-literal inventory** - `f6162a5c` (docs)
2. **Task 2: per-seed lines of the three runs** - `0ce5b254` (docs)

## Decisions Made

None beyond the plan.

## Deviations from Plan

- The traffic run was started as a background task, as the dispatch notes allow, because it outlasts a foreground call. The other two ran in the foreground.
- Commit trailers name Claude Sonnet 5.6, the model that made the commits, not the Claude Opus 5.6 of the plan's brief.
- `COMMANDS.md` also spells out how a round writes its `*.check` files (the form plans 34-07 and 34-14 ask for) and names the output directory with `P` and `OUT`, because the checksum files hold paths relative to the repository root.
- Extra check, not asked by the plan: `npx vitest run tests/guards` on the remote at `0ce5b254`, 49 files and 692 tests passed.

No auto-fixes under rules 1-3, and no code changed.

## Issues Encountered

- The skill gate refused the first `Write` because the skill files had been read with `cat`; reading them with the Read tool cleared it.

## User Setup Required

None.

## Next Phase Readiness

- The baseline exists before any Phase 34 code change. Plans 34-07 and 34-14 start from `baseline/COMMANDS.md`.
- The logs `baseline-acceptance.log`, `baseline-collisions.log` and `baseline-traffic.log` are kept under `/tmp/wegolite-34/`.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*

## Self-Check: PASSED

The 8 baseline files exist, commits `f6162a5c` and `0ce5b254` are ancestors of HEAD, and `74f48a63..HEAD` lists only files under `baseline/`.
