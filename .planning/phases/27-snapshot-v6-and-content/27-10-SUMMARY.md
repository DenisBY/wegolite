---
phase: 27-snapshot-v6-and-content
plan: 10
subsystem: testing
tags: [acceptance, round-2, phase-gate, goldens, sha256, hash-literals, verify-full, oolite-src, remote-run]

requires:
  - phase: 27-snapshot-v6-and-content
    provides: "baseline/ of 27-01, round1/ of 27-06 and the merged catalogue plans 27-07 to 27-09"
provides:
  - "round2/ evidence: golden, content-golden and fixture checks, hash-literal inventory and normalised per-seed lines of the 20-seed, collisions and traffic runs after the catalogue change, all equal to the baseline"
  - "round2/GATE.md: the phase-gate record (verify-full and test:oolite-src included)"
affects: [phase-27-verification, phase-28]

actuals:
  tokens: 9000
  tasks: 2
  commits: 4
plan_head_before: ce72ac643d27a496acae3565365393da2e817f76
plan_head_after: fda5abe20e4b11f4b31471a31836b6630bd99b4d

tech-stack:
  added: []
  patterns:
    - "Round-by-round isolation (D-03): round 2 after the catalogue change, compared line by line with the same baseline as round 1"

key-files:
  created:
    - .planning/phases/27-snapshot-v6-and-content/round2/goldens.check
    - .planning/phases/27-snapshot-v6-and-content/round2/content-goldens.check
    - .planning/phases/27-snapshot-v6-and-content/round2/fixtures.check
    - .planning/phases/27-snapshot-v6-and-content/round2/hash-literals.txt
    - .planning/phases/27-snapshot-v6-and-content/round2/acceptance.lines
    - .planning/phases/27-snapshot-v6-and-content/round2/collisions.lines
    - .planning/phases/27-snapshot-v6-and-content/round2/traffic.lines
    - .planning/phases/27-snapshot-v6-and-content/round2/GATE.md
  modified: []

key-decisions:
  - "No decision beyond the plan: nothing differed from the baseline, so no stop, no investigation and no re-pin was needed."

patterns-established: []

requirements-completed: [FOUND-21, DATA-10]

coverage:
  - id: D1
    description: "After the catalogue change (27-07 to 27-09) every behaviour golden verifies, every baseline hash literal is present, and only the pinned content goldens (explosions, ships-hulls, ships-npc, ships) and the fixture ship-facts.json differ from the baseline"
    requirement: FOUND-21
    verification:
      - kind: other
        ref: "sha256sum -c baseline/goldens.sha256 (exit 0, 21 of 21 OK); comm -3 of the pinned set and the FAILED content goldens prints nothing, ship-bounds.json OK; fixtures.check has exactly one FAILED (ship-facts.json); comm -23 baseline/hash-literals.txt round2/hash-literals.txt prints nothing"
        status: pass
    human_judgment: false
  - id: D2
    description: "The 20-seed, collisions and traffic acceptance runs after the catalogue change are identical to the baseline seed by seed (every TRAFFIC-SEED finalHash included), each 21 of 21 on the remote"
    requirement: FOUND-21
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance / :collisions / :traffic (each exit 0, 21 passed); diff -u baseline/<run>.lines round2/<run>.lines prints nothing"
        status: pass
    human_judgment: false
  - id: D3
    description: "verify-full passes on the remote at the phase's final tree, and test:oolite-src passes against the pinned Oolite tree 7437f22 (every FIDELITY quote including E-195 and E-196, and the re-recorded ship-facts.json, reproduce from the pinned source)"
    requirement: DATA-10
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm verify-full (exit 0, snapshot 778fbe89); docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src (exit 0, 8 files, 1620 tests)"
        status: pass
    human_judgment: false

duration: 86min
completed: 2026-12-14
status: complete
---

# Phase 27 Plan 10: Acceptance Round 2 and Phase Gate Summary

**Round 2 (after the catalogue change) is identical to the baseline: all behaviour goldens, hash literals and the per-seed lines of the 20-seed, collisions and traffic runs (all 20 traffic `finalHash` values included) did not move; only the four pinned content goldens and `ship-facts.json` differ, verify-full and test:oolite-src pass. Phase 27 moved no golden, pin, twin or acceptance result.**

## Performance

- **Duration:** about 86 min (the traffic run about 33 min and verify-full about 44 min of it)
- **Started:** 2026-12-14T03:33Z (approx.)
- **Completed:** 2026-12-14T04:59Z (approx.)
- **Tasks:** 2
- **Files modified:** 8 created, all under `.planning/phases/27-snapshot-v6-and-content/round2/`; no file under src/, tests/, tools/, public/, scripts/ or third_party/ changed

## Accomplishments

- Static checks at the phase's final code tree (`e6169313`) all pass against the baseline (table below).
- The three acceptance runs each exited 0 with 1 file and 21 tests passed on the remote, and each normalised lines file equals its baseline (`diff -u` exit 0, nothing printed): 20-seed 21 lines, collisions 21 lines, traffic 21 lines (20 `TRAFFIC-SEED` with `finalHash` plus totals).
- `verify-full` on the remote at `778fbe89`: exit 0 (Vitest 531 files passed with 1 skipped, 17,517 tests passed with 175 skipped; Chromium e2e 223 passed; seam specs 2 passed; production-bundle smoke 2 passed), no flaky rerun.
- `npm run test:oolite-src` against the pinned Oolite tree 7437f22 (full commit 7437f22a543c442830774dea0f2cad4e59c04cbb, archived from the local checkout, mounted read-only, removed afterwards): exit 0, 8 files, 1620 tests passed. That includes the verbatim FIDELITY excerpt test (E-195 and E-196 included) and `populator-record.test.ts`, which reproduces `ship-facts.json` and every population fixture byte for byte.

## Round 2 results (and the round 1 results beside them)

| Check | Command (from the repository root) | Round 2 | Round 1 (27-06) |
|-------|------------------------------------|---------|-----------------|
| Behaviour goldens | `sha256sum -c baseline/goldens.sha256` | 21 of 21 OK | 21 of 21 OK |
| Content goldens | `sha256sum -c baseline/content-goldens.sha256` | 10 of 14 OK; FAILED: explosions, ships-hulls, ships-npc, ships | 14 of 14 OK |
| Oracle fixtures | `sha256sum -c baseline/fixtures.sha256` | 321 of 322 OK; FAILED: ship-facts.json only | 322 of 322 OK |
| Hash literals | baseline command; `comm -23 baseline/hash-literals.txt round2/hash-literals.txt` | 103 lines, identical to the baseline, `comm -23` prints nothing | identical |
| 20-seed | `npm run test:acceptance` (remote, snapshot `efa259ac`, 94 s) | exit 0, 21 passed, lines identical | identical |
| collisions | `npm run test:acceptance:collisions` (remote, `efa259ac`, 97 s) | exit 0, 21 passed, lines identical | identical |
| traffic | `npm run test:acceptance:traffic` (remote, `276b1ece`, 1988 s) | exit 0, 21 passed, lines identical | identical |
| verify-full | `run --rm verify-full` (remote, `778fbe89`, 2666 s) | exit 0 | not run in round 1 |
| test:oolite-src | the plan's `docker compose run --rm -e OOLITE_SRC=/oolite ...` command (local, 45 s) | exit 0, 1620 tests | not run in round 1 |

Pinned content-golden set comparison (the plan's `comm -3` command), output:

```
(prints nothing)
```

So the FAILED set equals the pinned set exactly: no expected golden stayed unchanged and none changed outside the set. `ship-bounds.json: OK` (REVIEWS R2-4). The reasons per golden, from the 27-07 to 27-09 SUMMARYs: `ships-npc.json` (27-07: the new `hasEscapePod` and `heatInsulation` fields; 27-08: the `cobra3-player` and `escape-capsule` records), `ships-hulls.json` and `ships.json` (27-08: the `escape-capsule` hull and `vendoredModelEntries` entry), `explosions.json` (27-09: `oolite-wreckage-explosion`). `rg -n -i 're-pin'` over the Phase 27 SUMMARYs finds only statements that none happened (27-01, 27-03, 27-04, 27-06), the PROJECT.md row title "Standing re-pin approval for v2.5" (27-02), and this plan; no SUMMARY records a re-pin.

The remote snapshots `efa259ac`, `276b1ece` and `778fbe89` are this plan's own evidence commits on top of the plan 27-09 tree; they add only files under `.planning/`, so the code tree of every remote run is `e6169313`. test:oolite-src ran in the same worktree before the last two evidence commits; no code changed in between.

## Acceptance reruns recorded by hand (D-13)

- Round 1 (27-06, after the v6 bump): 20-seed 94 s, collisions 99 s, traffic 1984 s, all exit 0 with 21 passed and identical to the baseline.
- Round 2 (this plan, after the catalogue change): 20-seed 94 s, collisions 97 s, traffic 1988 s, all exit 0 with 21 passed and identical to the baseline.
- The 60 % rule result of plan 27-09 is carried into `round2/GATE.md`: every measured wait is under 60 % of its timeout, no timeout changed. Standing todos `2026-11-16-phase-14-review-followups.md` and `2026-11-16-ci-e2e-timeout-margins.md` stay pending (both files still under `.planning/todos/pending/`).

## Task Commits

1. **Task 1: static checks, 20-seed and collisions runs** - `efa259ac` (static checks), `276b1ece` (20-seed and collisions lines) (docs)
2. **Task 2: traffic run, verify-full, test:oolite-src and the gate record** - `778fbe89` (traffic lines), `fda5abe2` (GATE.md) (docs)

`git rev-list --count ce72ac64..fda5abe2` = 4.

**Plan metadata:** the SUMMARY commit follows this file (docs: complete plan).

## Files Created/Modified

- `.planning/phases/27-snapshot-v6-and-content/round2/goldens.check`, `content-goldens.check`, `fixtures.check` - `sha256sum -c` outputs
- `.planning/phases/27-snapshot-v6-and-content/round2/hash-literals.txt` - hash-literal inventory after the catalogue change
- `.planning/phases/27-snapshot-v6-and-content/round2/{acceptance,collisions,traffic}.lines` - normalised per-seed lines
- `.planning/phases/27-snapshot-v6-and-content/round2/GATE.md` - the phase-gate record

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written. Two small notes, neither a deviation: the commit trailer names Claude Sonnet 5.5, the model that ran this plan, not the Opus 5.5 named in the plan's executor brief (the session's attribution instruction applies); and the traffic and verify-full runs ran as backgrounded commands waited on through their own exit-code files (the foreground limit is 10 min), not as foreground commands.

## Issues Encountered

None. No known flake (textures.test.ts, launch.spec.ts:129, save-load.spec.ts:634) appeared; no rerun was needed.

## Known Stubs

None.

## Threat Flags

None. No source, test, tool, script or content file changed; no threshold, detector, golden, pin or twin hash was edited (T-27-27).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

The phase gate is met: Phase 27 moved no golden, pin, twin or acceptance result, and verify-full and test:oolite-src pass. The phase is ready for the orchestrator's merge, verification and close; STATE.md and ROADMAP.md are left to the orchestrator.

## Self-Check: PASSED

- All eight `round2/` files exist and are committed (`efa259ac`, `276b1ece`, `778fbe89`, `fda5abe2`, ancestors of HEAD).
- The plan-level verification of both tasks exits 0 after the last commit; `git diff --name-only ce72ac64 HEAD` lists only the eight `round2/` files; STATE.md and ROADMAP.md untouched.
- No acceptance criterion failed: `ship-bounds.json: OK`, exactly one FAILED in `fixtures.check` (`ship-facts.json`), both standing todos still in `.planning/todos/pending/`.

---
*Phase: 27-snapshot-v6-and-content*
*Completed: 2026-12-14*
