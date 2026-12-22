---
phase: 27-snapshot-v6-and-content
plan: 01
subsystem: testing
tags: [baseline, acceptance, goldens, sha256, hash-literals]

requires:
  - phase: 26.1-post-audit-fixes
    provides: acceptance harness and the 21-passed result at c1fe4d92 (pass counts only)
provides:
  - "baseline/ directory: checksums of behaviour goldens, content goldens and oracle fixtures, the hash-literal inventory, and normalised per-seed lines of the 20-seed, collisions and traffic acceptance runs at the starting tree"
  - "COMMANDS.md: the exact capture, normalisation and comparison commands that plans 27-06 and 27-10 repeat"
affects: [27-02, 27-03, 27-04, 27-05, 27-06, 27-07, 27-08, 27-09, 27-10]

actuals:
  tokens: 40000
  tasks: 2
  commits: 2
plan_head_before: f4c76b66e8c497bd936446218efddb09733f1aa1
plan_head_after: 1b94163b

tech-stack:
  added: []
  patterns:
    - "Baseline-before-change: normalised per-seed acceptance lines (only elapsedMs removed) diffed seed by seed in later rounds"

key-files:
  created:
    - .planning/phases/27-snapshot-v6-and-content/baseline/goldens.sha256
    - .planning/phases/27-snapshot-v6-and-content/baseline/content-goldens.sha256
    - .planning/phases/27-snapshot-v6-and-content/baseline/fixtures.sha256
    - .planning/phases/27-snapshot-v6-and-content/baseline/hash-literals.txt
    - .planning/phases/27-snapshot-v6-and-content/baseline/acceptance.lines
    - .planning/phases/27-snapshot-v6-and-content/baseline/collisions.lines
    - .planning/phases/27-snapshot-v6-and-content/baseline/traffic.lines
    - .planning/phases/27-snapshot-v6-and-content/baseline/COMMANDS.md
  modified: []

key-decisions:
  - "No decision beyond the plan: the baseline is recorded at the starting code tree (last code commit 0b540529, HEAD f4c76b66), with no code commit since b7ae1e79."

patterns-established:
  - "Normalisation pipeline: rg -o '(ACCEPTANCE|TRAFFIC)(-[A-Z]+)+ .*' | sed (drop elapsedMs) | LC_ALL=C sort"

requirements-completed: [FOUND-21]

coverage:
  - id: D1
    description: "Behaviour-golden (21), content-golden (14) and oracle-fixture (322) sha256 baselines plus the 103-line hash-literal inventory, all verifying against the starting tree"
    requirement: FOUND-21
    verification:
      - kind: other
        ref: "sha256sum -c --quiet baseline/{goldens,content-goldens,fixtures}.sha256 (exit 0)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Per-seed lines of the 20-seed, collisions and traffic acceptance runs at the starting tree, each run 21 passed on the remote, comparable seed by seed (20 seed lines plus totals each, finalHash kept, elapsedMs removed)"
    requirement: FOUND-21
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance / :collisions / :traffic (each exit 0, 21 passed)"
        status: pass
    human_judgment: false

duration: 75min
completed: 2026-12-13
status: complete
---

# Phase 27 Plan 01: Baseline Summary

**Pre-change baseline for Phase 27: sha256 of every behaviour golden, content golden and oracle fixture, an 103-line hash-literal inventory, and seed-by-seed normalised lines of the 20-seed, collisions and traffic acceptance runs, all measured at the unchanged starting tree.**

## Performance

- **Duration:** about 75 min (about 40 min of it the traffic run)
- **Started:** 2026-12-13T21:20Z (approx.)
- **Completed:** 2026-12-13T22:25Z (approx.)
- **Tasks:** 2
- **Files modified:** 8 created, none outside `.planning/phases/27-snapshot-v6-and-content/baseline/`

## Accomplishments

- Starting tree confirmed: no diff of the measured paths since b7ae1e79, no `(27-` code commit, `WORLD_SNAPSHOT_VERSION = 5`. Last code commit `0b54052900448009b69dbf1f333b4c7617e5e806`, HEAD at capture `f4c76b66e8c497bd936446218efddb09733f1aa1`, no code commits since b7ae1e79 (no Phase 28 render commit either).
- `goldens.sha256` 21 lines, `content-goldens.sha256` 14, `fixtures.sha256` 322, `hash-literals.txt` 103 (53 in tick-parity.test.ts, 23 in combat.spec.ts); all counts match the plan. No upper-case 8-hex literal exists.
- Three acceptance runs captured once each on the remote; per-seed lines normalised and committed (each file: 20 seed lines plus 1 totals line; traffic keeps `finalHash` for all 20).
- COMMANDS.md holds every command the two later rounds repeat, the comparison rules and the inventory's reach.

## Acceptance reruns recorded by hand (D-13)

Standing todo `2026-11-16-phase-14-review-followups.md` stays pending (not moved to completed).

| Run | Command | Remote snapshot | Duration (wrapper / vitest) | Result |
|-----|---------|-----------------|-----------------------------|--------|
| 20-seed | `npm run test:acceptance` | 60bd9ef7 | 119 s / 115.11 s | exit 0, 21 passed |
| collisions | `npm run test:acceptance:collisions` | 60bd9ef7 | 121 s / 116.50 s | exit 0, 21 passed |
| traffic | `npm run test:acceptance:traffic` | 60bd9ef7 | 2341 s / 2338.91 s | exit 0, 21 passed |

`60bd9ef7` is the Task 1 docs commit on top of `f4c76b66`; the code tree is the starting tree. No threshold, detector or harness file was touched. The acceptance TOTALS of the 20-seed run were stationArrivals 40, interceptArrivals 40, fleeArrivals 40, avoidCollisionEntries 23, attackTicksNearPlayer 61662, stuckWindowsEvaluated 175, frozenWindowsEvaluated 293; the traffic TOTALS were witchpointArrivals 12, stationTrafficLaunches 35, planetLaunches 41, shipsDestroyed 18, thinksPerLivedPriorityShip 2.

## Task Commits

1. **Task 1: golden, content-golden, fixture checksums and hash-literal inventory** - `60bd9ef7` (docs)
2. **Task 2: normalised per-seed acceptance lines for the three runs** - `1b94163b` (docs)

**Plan metadata:** the SUMMARY commit follows this file (docs: complete plan).

## Files Created/Modified

- `.planning/phases/27-snapshot-v6-and-content/baseline/goldens.sha256` - behaviour goldens, `sha256sum -c` input
- `.planning/phases/27-snapshot-v6-and-content/baseline/content-goldens.sha256` - content goldens
- `.planning/phases/27-snapshot-v6-and-content/baseline/fixtures.sha256` - recorded oracle fixtures (non-.ts files under tests/oracles and tests/fixtures/oolite-reference)
- `.planning/phases/27-snapshot-v6-and-content/baseline/hash-literals.txt` - sorted `file:literal` inventory
- `.planning/phases/27-snapshot-v6-and-content/baseline/{acceptance,collisions,traffic}.lines` - normalised per-seed lines
- `.planning/phases/27-snapshot-v6-and-content/baseline/COMMANDS.md` - commands, rules, run table

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written. The normalisation pipeline needed no extension (no date, path or ANSI residue in the lines).

## Issues Encountered

None. The wrapper's terminal output is ANSI-coloured; the `rg -o` pipeline strips it because the match begins at the `ACCEPTANCE`/`TRAFFIC` token and the JSON ends the line (verified: no escape byte in any lines file).

## Known Stubs

None.

## Threat Flags

None. No source, tool or script file changed.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Plans 27-02 to 27-05 can change code; 27-06 (round 1) and 27-10 (round 2) repeat COMMANDS.md and compare against this directory. Any baseline mismatch in a later round is a finding to report, not a re-pin (D-02).

## Self-Check: PASSED

- All eight baseline files exist; `sha256sum -c --quiet` passes for the three checksum files; lines files hold 20 seed lines each and no `elapsedMs`.
- Commits `60bd9ef7` and `1b94163b` are ancestors of HEAD; no file outside `.planning/phases/27-snapshot-v6-and-content/` changed.

---
*Phase: 27-snapshot-v6-and-content*
*Completed: 2026-12-13*
