---
phase: 34-snapshot-v7-save-v8-and-content
plan: 14
subsystem: testing
tags: [acceptance-round, baseline-comparison, phase-gate, verify-full, companion-run, oolite-src]

requires:
  - phase: 34 plan 01
    provides: baseline/ (checksums, hash-literal inventory, the three runs' lines, COMMANDS.md)
  - phase: 34 plan 07
    provides: acceptance round 1 and its runs
  - phase: 34 plan 09
    provides: the browser times of the save format cases
  - phase: 34 plan 13
    provides: the first-load figures and the cold-start times
provides:
  - "Acceptance round 2 (D-07): on the finished phase the 20-seed, collisions and traffic runs equal the baseline line for line"
  - "round2/GATE.md: every check of both rounds with command, commit, snapshot, duration and result"
affects: [phase-35, phase-38]

estimate:
  tokens: 45000
  tasks: 3
actuals:
  tokens: 23791
  tasks: 2
  commits: 2
plan_head_before: 70970b864d40f3bb1c85b7eba1a1e66cc5e765f3
plan_head_after: d773aea3b5a888a0453f5d49451cd64b7442201c

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/goldens.check
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/content-goldens.check
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/fixtures.check
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/hash-literals.txt
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/acceptance.lines
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/collisions.lines
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/traffic.lines
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/companion.txt
    - .planning/phases/34-snapshot-v7-save-v8-and-content/round2/GATE.md
  modified: []

key-decisions: []

requirements-completed: [FOUND-23, DATA-19, QUAL-20]

coverage:
  - id: D1
    description: "The 20-seed, collisions and traffic runs on the finished phase give the baseline's per-seed lines"
    requirement: FOUND-23
    verification:
      - kind: integration
        ref: "npm run test:acceptance, test:acceptance:collisions and test:acceptance:traffic on test-machine at 70970b86 and 21ad9c8e, then diff -u against baseline/*.lines"
        status: pass
    human_judgment: false
  - id: D2
    description: "No behaviour golden, recorded fixture or baseline hash literal moved; exactly ships.json and ships-npc.json of the existing content goldens changed"
    requirement: DATA-19
    verification:
      - kind: other
        ref: "Task 1 verify command of plan 34-14"
        status: pass
    human_judgment: false
  - id: D3
    description: "The phase gate: verify-full and test:oolite-src pass, and the companion run misses only its known floor"
    requirement: QUAL-20
    verification:
      - kind: e2e
        ref: "run --rm verify-full on test-machine at 21ad9c8e"
        status: pass
      - kind: integration
        ref: "npm run test:oolite-src against Oolite 7437f22a"
        status: pass
      - kind: other
        ref: "Task 2 verify command of plan 34-14"
        status: pass
    human_judgment: false

status: complete
duration: 113min
completed: 2026-12-24
---

# Phase 34 Plan 14: Acceptance Round 2 and Phase Gate Summary

**The finished phase plays as the baseline does: the three acceptance runs are equal at all 20 seeds, no golden, fixture or hash literal of the simulation moved, `verify-full` and the Oolite source check pass, and the companion run misses only its known `placedDocked` floor.**

## Performance

- **Duration:** 113 min, mostly the remote runs
- **Started:** 2026-12-23T21:16:53Z
- **Completed (Task 2):** 2026-12-23T23:09:59Z
- **Tasks:** 3 of 3; the orchestrator ran Task 3
- **Files created:** 9 under `round2/` (no code changed)
- **Start commit (`$START`):** `70970b864d40f3bb1c85b7eba1a1e66cc5e765f3`

## Static comparison

| File | Baseline entries | Last line | Result |
|------|------------------|-----------|--------|
| `goldens.check` | 21 | `exit=0` | every line OK |
| `content-goldens.check` | 14 | `exit=1` | only `ships.json` and `ships-npc.json` fail, as expected |
| `fixtures.check` | 334 | `exit=0` | every line OK |

`hash-literals.txt` has 157 lines and is identical to the baseline's (`comm -23` and `comm -13` print nothing). The one `re-pin` hit in the phase's SUMMARY files, in 34-03, names the PROJECT.md approval row; no re-pin is recorded.

New files that are not in the baseline lists: `tests/golden/content/ships-missiles.json`, `tests/golden/content/ships-missile-hulls.json` and `tests/golden/save/v7-docked.json`.

## Reruns of both rounds (todo `2026-11-16-phase-14-review-followups`)

All on test-machine, one at a time. Each exited 0 with 21 passed and equalled the baseline.

| Run | Round 1 snapshot, duration | Round 2 snapshot, duration (wrapper) |
|-----|----------------------------|--------------------------------------|
| 20-seed (`test:acceptance`) | `81c0cd60`, 104 s | `70970b86`, 107 s |
| collisions (`test:acceptance:collisions`) | `81c0cd60`, 108 s | `70970b86`, 112 s |
| traffic (`test:acceptance:traffic`) | `81c0cd60`, 2153 s | `21ad9c8e`, 2219 s |

The companion ejection run ran once, in round 2, at `21ad9c8e` (525 s): exit 1, 1 failed, 6 passed, 4 skipped (11). The one miss is `placedDocked` (needed 1, got 0). The floors after it were judged from the printed line and all hold: 9 abandonments, 1 landed, 2 survived, 6 self-destructs observed with the floor not applied, 2 of the class "trader mother". Final hashes `869269d6` (Dizaoner) and `68b4c193` (Lave), no fault, no breach.

## Gate

| Check | Snapshot | Result |
|-------|----------|--------|
| Full Vitest suite (`run --rm test`) | `70970b86` | exit 0, 755 s; 20237 passed, 184 skipped; second project 348 passed |
| `run --rm verify-full` | `21ad9c8e` | exit 0, 2882 s; 236 Chromium, 2 seam and 2 production smoke tests passed, none flaky |
| `test:oolite-src`, local | `21ad9c8e` | exit 0, 55 s; 1629 passed |

`70970b86` and `21ad9c8e` are identical to the last code commit `0d62e345` outside `.planning/`. The logs are `/tmp/wegolite-34/round2-*.log`. The table with every command is in `round2/GATE.md`.

## Task Commits

1. **Task 1: Static comparison, the 20-seed and the collisions run** - `21ad9c8e` (docs)
2. **Task 2: The traffic run, the companion run, verify-full, the Oolite source check and the gate record** - `d773aea3` (docs)
3. **Task 3: The draft pull request that runs CI** - `5dc3b803` (docs, the owner's answer before the push); the result is committed with this SUMMARY

## Decisions Made

None.

## Deviations from Plan

No auto-fix; no code, test, pin, golden, baseline file or normalisation changed.

- GATE.md also has rows for the static checks of both rounds. The plan names only the run rows.
- The commit trailer is `Claude Sonnet 5.6`, the model that ran the plan, not the plan's `Claude Opus 5.6`, as the phase's common executor brief asks.

## Issues Encountered

- `/tmp/oolite-7437f22` existed before this plan's extraction. After the extraction it held 1116 files, the size of the pinned tree; it is removed.
- 34-09-SUMMARY.md gives 600 s as the limit of the changed `hyperspace.spec.ts` case. The case sets 1,920 s itself (`test.setTimeout(1_740_000 + FIRST_LAUNCH_WAIT_MS)`). Its time is far under 60 % of either; GATE.md uses 1,920 s.
- The first-load byte figures in GATE.md are those of plan 34-13, measured before the code review fixes. The ceiling check passed again in `verify-full`, which prints no byte count.

## Task 3

Run by the orchestrator from the main checkout. The owner said yes to the public branch on 2026-12-23. The scan of `origin/main..5dc3b803` (113 commits, 340 blobs, 264 paths) found nothing, the commit went to `ci/v2.6-draft`, and draft pull request 14 is open without a reviewer. CI run 51460845560 passed: 236 Chromium tests in nine shards and the checks job. `main` on GitHub did not move. The job times are in `round2/GATE.md`.

## Next Phase Readiness

- Success criterion 2 holds on the finished phase.
- The companion run's `placedDocked` floor stays for the first plan of Phase 38 (D-05, QUAL-19).
- The todos `2026-11-16-phase-14-review-followups`, `2026-11-16-ci-e2e-timeout-margins` and `2026-11-25-missiles-and-ecm` stay pending.
- STATE.md, ROADMAP.md and REQUIREMENTS.md were not touched.

## Self-Check: PASSED

- The nine files under `round2/` exist.
- Commits `21ad9c8e` and `d773aea3` are ancestors of HEAD.
