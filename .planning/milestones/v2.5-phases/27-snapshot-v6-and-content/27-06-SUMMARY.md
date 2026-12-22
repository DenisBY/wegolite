---
phase: 27-snapshot-v6-and-content
plan: 06
subsystem: testing
tags: [acceptance, round-1, goldens, sha256, hash-literals, remote-run]

requires:
  - phase: 27-snapshot-v6-and-content
    provides: "baseline/ of 27-01 and the merged wave-3 tree (27-02 to 27-05)"
provides:
  - "round1/ evidence: golden, content-golden and fixture checks, hash-literal inventory, and normalised per-seed lines of the 20-seed, collisions and traffic runs after the v6 bump, all identical to the baseline"
affects: [27-07, 27-08, 27-09, 27-10]

actuals:
  tokens: 6000
  tasks: 2
  commits: 3
plan_head_before: d6dddb996405be5e186dfcc73fd4b1e19fefdd41
plan_head_after: af5aeecb07012b026a8c66793427b96768b0cabd

tech-stack:
  added: []
  patterns:
    - "Round-by-round isolation (D-03): round 1 after the bump and before any catalogue change, compared line by line with the baseline"

key-files:
  created:
    - .planning/phases/27-snapshot-v6-and-content/round1/goldens.check
    - .planning/phases/27-snapshot-v6-and-content/round1/content-goldens.check
    - .planning/phases/27-snapshot-v6-and-content/round1/fixtures.check
    - .planning/phases/27-snapshot-v6-and-content/round1/hash-literals.txt
    - .planning/phases/27-snapshot-v6-and-content/round1/acceptance.lines
    - .planning/phases/27-snapshot-v6-and-content/round1/collisions.lines
    - .planning/phases/27-snapshot-v6-and-content/round1/traffic.lines
  modified: []

key-decisions:
  - "No decision beyond the plan: nothing differed from the baseline, so no stop, no investigation and no re-pin was needed."

patterns-established: []

requirements-completed: [FOUND-21]

coverage:
  - id: D1
    description: "After the v6 bump (27-02 to 27-05) every behaviour golden, content golden and recorded oracle fixture still verifies against the baseline checksums, and every baseline hash literal is still present"
    requirement: FOUND-21
    verification:
      - kind: other
        ref: "sha256sum -c --quiet baseline/{goldens,content-goldens,fixtures}.sha256 (exit 0); comm -23 baseline/hash-literals.txt round1/hash-literals.txt prints nothing"
        status: pass
    human_judgment: false
  - id: D2
    description: "The 20-seed, collisions and traffic acceptance runs after the bump are identical to the baseline seed by seed (every TRAFFIC-SEED finalHash included), each 21 of 21 on the remote"
    requirement: FOUND-21
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance / :collisions / :traffic (each exit 0, 21 passed); diff -u baseline/<run>.lines round1/<run>.lines prints nothing"
        status: pass
    human_judgment: false
  - id: D3
    description: "The merged wave-3 tree passes the full Vitest suite on the remote before any acceptance run"
    requirement: FOUND-21
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test (exit 0, 529 files passed, 17465 tests passed, snapshot d6dddb99)"
        status: pass
    human_judgment: false

duration: 55min
completed: 2026-12-14
status: complete
---

# Phase 27 Plan 06: Acceptance Round 1 Summary

**Round 1 (after the v6 bump): identical to the baseline. The goldens, content goldens, recorded oracle fixtures, hash literals and the per-seed lines of the 20-seed, collisions and traffic runs (all 20 traffic `finalHash` values included) did not move.**

## Performance

- **Duration:** about 55 min (about 33 min of it the traffic run)
- **Started:** 2026-12-14T00:30Z (approx.)
- **Completed:** 2026-12-14T01:30Z (approx.)
- **Tasks:** 2
- **Files modified:** 7 created, all under `.planning/phases/27-snapshot-v6-and-content/round1/`; no file under src/, tests/, tools/, public/, scripts/ or third_party/ changed

## Accomplishments

- No catalogue plan had committed at the start: the vendored tree holds no `oolite_escape_capsule`, `ships-npc.json` has no `hasEscapePod` or `"escape-capsule"`, `ships-client.json` has no `escape-capsule`, `explosions.json` has no `oolite-wreckage-explosion`. Round 1 therefore isolates the bump (27-02 to 27-05).
- Full Vitest suite on the remote at the merged wave-3 HEAD `d6dddb99`: exit 0, 529 test files passed (1 skipped), 17465 tests passed (175 skipped), 573.6 s. A wave-3 merge defect would have shown here; none did.
- Static checks all pass against the baseline (see the table below).
- The three acceptance runs each exited 0 with 1 file and 21 tests passed, and each normalised lines file equals its baseline (`diff -u` exit 0, nothing printed).

## Round 1 results

Static checks (run from the repository root at the merged wave-3 HEAD):

| Check | Command | Result |
|-------|---------|--------|
| Behaviour goldens | `sha256sum -c baseline/goldens.sha256` > `round1/goldens.check` | 21 of 21 OK |
| Content goldens | `sha256sum -c baseline/content-goldens.sha256` > `round1/content-goldens.check` | 14 of 14 OK |
| Oracle fixtures | `sha256sum -c baseline/fixtures.sha256` > `round1/fixtures.check` | 322 of 322 OK |
| Hash literals | baseline command > `round1/hash-literals.txt`; `comm -23` baseline round1 | 103 lines, file identical to the baseline, `comm -23` prints nothing |

Remote runs (one at a time, through `/home/opencode/.claude/scripts/wegolite-remote-run.sh`, `set -o pipefail`, logs under the session scratchpad, never in the repository):

| Run | Command | Remote snapshot | Wrapper elapsed / Vitest duration | Result | Diff vs baseline |
|-----|---------|-----------------|-----------------------------------|--------|------------------|
| full suite (step 0) | `run --rm test` | d6dddb99 | 576 s / 573.63 s | exit 0, 529 files, 17465 tests passed | not applicable |
| 20-seed | `npm run test:acceptance` | 36cecbcd | 94 s / 91.85 s | exit 0, 21 passed | `acceptance.lines` identical (21 lines) |
| collisions | `npm run test:acceptance:collisions` | 36cecbcd | 99 s / 96.76 s | exit 0, 21 passed | `collisions.lines` identical (21 lines) |
| traffic | `npm run test:acceptance:traffic` | 4bc47efa | 1984 s / 1983.07 s | exit 0, 21 passed | `traffic.lines` identical (20 TRAFFIC-SEED lines plus totals, every finalHash equal) |

The snapshots `36cecbcd` and `4bc47efa` are this plan's own evidence commits on top of the merged wave-3 tree `d6dddb99`; they add only files under `.planning/`, so the code tree of every run is the wave-3 tree.

## Acceptance reruns recorded by hand (D-13)

The three reruns above are the manual record. Standing todo `2026-11-16-phase-14-review-followups.md` and the second standing todo stay pending (not moved to completed).

## Task Commits

1. **Task 1: static checks, 20-seed and collisions runs** - `36cecbcd` (static checks), `4bc47efa` (20-seed and collisions lines) (docs)
2. **Task 2: traffic run and round-1 record** - `af5aeecb` (docs)

**Plan metadata:** the SUMMARY commit follows this file (docs: complete plan).

## Files Created/Modified

- `.planning/phases/27-snapshot-v6-and-content/round1/goldens.check` - `sha256sum -c` output for the behaviour goldens
- `.planning/phases/27-snapshot-v6-and-content/round1/content-goldens.check` - same for the content goldens
- `.planning/phases/27-snapshot-v6-and-content/round1/fixtures.check` - same for the oracle fixtures
- `.planning/phases/27-snapshot-v6-and-content/round1/hash-literals.txt` - hash-literal inventory after the bump
- `.planning/phases/27-snapshot-v6-and-content/round1/{acceptance,collisions,traffic}.lines` - normalised per-seed lines after the bump

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written. The two-commit split of Task 1 (static files first, lines files after the remote runs) is the plan's own step 2 and step 6.

## Issues Encountered

None. The commit trailer names Claude Sonnet 5.5, the model that ran this plan, not the Opus 5.5 named in the plan's executor brief (the session's attribution instruction applies).

## Known Stubs

None.

## Threat Flags

None. No source, test, tool, script or content file changed; no threshold, detector, golden, pin or twin hash was edited (T-27-17).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

The v6 bump is proven to have moved nothing. Plans 27-07 to 27-09 (the catalogue) may now change content; 27-10 (round 2) repeats the same commands and compares against the same baseline, where exactly the files named in COMMANDS.md are allowed to differ.

## Self-Check: PASSED

- All seven `round1/` files exist and are committed (`36cecbcd`, `4bc47efa`, `af5aeecb`, ancestors of HEAD).
- The plan-level verification (checksums, hash-literal `comm -23`, three `diff -u`) exited 0 after the last commit.
- `git diff --name-only d6dddb99 HEAD` lists only the seven `round1/` files; STATE.md and ROADMAP.md untouched.

---
*Phase: 27-snapshot-v6-and-content*
*Completed: 2026-12-14*
