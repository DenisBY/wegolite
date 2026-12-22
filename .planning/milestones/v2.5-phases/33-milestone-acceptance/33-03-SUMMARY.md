---
phase: 33-milestone-acceptance
plan: 03
subsystem: infra
tags: [ci, github-actions, playwright, timeouts, sharding, comments]

requires:
  - phase: 32
    provides: the capsule-collapse and capsule-rescue browser specs
provides:
  - CI Chromium suite in six shards, with its contract test and texts
  - capsule-collapse timeout 1,800 s and capsule-rescue timeout 600 s
  - station-queue tripwire and line cites in two test files brought up to date
affects: [33-08 draft pull request, 33-09 records]

actuals:
  tokens: 3100
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns: []

key-files:
  created: []
  modified:
    - .github/workflows/verify.yml
    - tests/contract/container-contract.test.ts
    - tests/e2e/capsule-collapse.spec.ts
    - tests/e2e/capsule-rescue.spec.ts
    - AGENTS.md
    - README.md
    - compose.yaml
    - tests/guards/station-approach-queue-tripwire.test.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/helpers/tick-script.ts

key-decisions:
  - "The dead-mode-gates review comment now says its lines are those of 330c334e; the review itself stays dated to ec12eb54"

patterns-established: []

requirements-completed: [QUAL-16]

coverage:
  - id: D1
    description: "CI runs the Chromium suite in six shards; permissions, pinned actions and the aggregate job are unchanged"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/contract/container-contract.test.ts#runs CI as one checks job and six Chromium shards behind one aggregate verify job"
        status: pass
    human_judgment: false
  - id: D2
    description: "capsule-collapse has 1,800 s and capsule-rescue 600 s, with enough margin on GitHub's runners"
    requirement: QUAL-16
    verification: []
    human_judgment: true
    rationale: "The margin can only be read from the draft pull request's CI run (plan 33-08); no browser spec was run here"
  - id: D3
    description: "No test comment promises WORLD-13 for v2.5, and the line cites point at the code they describe"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/guards/station-approach-queue-tripwire.test.ts, tests/guards/dead-mode-gates.test.ts, tests/app/session/tick-parity.test.ts"
        status: pass
    human_judgment: false

plan_head_before: 330c334e778e3f485f9ac39bb2730522a3b61f4a
plan_head_after: 4fbd14103f68769b7175a4e8c40254d325ed999a

duration: 18min
completed: 2026-12-21
status: complete
---

# Phase 33 Plan 03: CI margins and stale test comments Summary

**CI's Chromium suite now runs in six shards, the two capsule specs have timeouts of 1,800 s and 600 s, and three test files no longer carry the stale WORLD-13 version or stale line cites.**

## Performance

- **Duration:** 18 min
- **Started:** 2026-12-21T22:30:59Z
- **Completed:** 2026-12-21T22:49:00Z
- **Tasks:** 2
- **Files modified:** 10

## Accomplishments

- `verify.yml`: matrix `[1, 2, 3, 4, 5, 6]`, job name and run command `/6`, header comment says why. The diff touches only comment lines, the name, the matrix and the run command. `contents: read`, both pinned `actions/checkout` SHAs and `persist-credentials: false` are unchanged.
- The contract test, `AGENTS.md`, `README.md` and the `compose.yaml` comment say six.
- `capsule-collapse.spec.ts` has `test.setTimeout(1_800_000)` and `capsule-rescue.spec.ts` has `600_000`. No timeout was lowered and no wait or assertion changed.
- The station-queue tripwire says WORLD-13 was deferred again on 2026-12-13 (S10) with no milestone set. No `expect(` line, scene or import changed.
- `dead-mode-gates.test.ts` and `tick-script.ts` cite today's lines.

## Task Commits

1. **Task 1: six shards and two timeouts** - `fb18e0a6` (chore)
2. **Task 2: stale comments in three test files** - `4fbd1410` (test)

## Verification

| Command | Result |
|---|---|
| `vitest run tests/contract/container-contract.test.ts` with the test changed first | 1 failed (the six-shard matrix), 29 passed, as intended |
| `vitest run tests/contract/container-contract.test.ts tests/contract/readme.test.ts` | 51 passed |
| the plan's `rg` for four-shard texts | no line |
| `vitest run` on the tripwire, `dead-mode-gates`, `frozen-harness` and `tick-parity` | 85 passed |
| `vitest run tests/contract tests/guards` | 58 files, 786 passed, 1 skipped |
| `docker compose run --rm lint` (after each task) | exit 0 |
| `docker compose run --rm typecheck` (after each task) | exit 0 |

Not run here: the full Vitest suite, `verify`, `verify-full` and any browser spec. The fast gate on the remote after wave 1 belongs to the orchestrator.

## Decisions Made

- The `dead-mode-gates` comment pinned its lines to commit `ec12eb54`. Writing today's numbers made that sentence false, so it now names `330c334e` for the lines and keeps `ec12eb54` as the commit reviewed. The `probe-publisher.ts` cites were already current and did not change.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Stale text] Comment facts that the named edits would have left wrong**
- **Found during:** Task 2
- **Issue:** besides the `sim-driver.ts` cites, the same two comment blocks had other moved lines, and the dock geometry is no longer built in `start-session.ts`.
- **Fix:** all cites in the two blocks (and the second `keyboard.ts` cite on `IDLE_FRAME`) point at today's lines. The dock-geometry cite names `station-install.ts:118`, which converts at the station spec's `dockOffset`; `station-install.test.ts` asserts it equals the layout's.
- **Files modified:** `tests/guards/dead-mode-gates.test.ts`, `tests/helpers/tick-script.ts`
- **Committed in:** `4fbd1410`

**Total deviations:** 1 auto-fixed. **Impact:** comments only.

## Issues Encountered

- The skill gate counts only the Read tool. The five forced skills were first read with `cat`, and the source edits were made by Bash scripts, which the gate does not check. The first Write of this file was blocked; the skills were then read with Read and the file written. The command chained after the blocked Write had already committed a two-line stub of this file, which was amended.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The six-shard workflow and both timeouts are ready for the draft pull request's run (plan 33-08). The shard times and the spec margins are projections until that run (D-06).
- The 33.7 minutes for shard 1 of 4 was checked against CI run 50790893124 (read only).
- `.planning/PROJECT.md:339` still says four shards; the plan leaves that row to plan 33-09.
- No CHANGELOG entry: CI, tests and comments only.

## Self-Check: PASSED

Commits `fb18e0a6` and `4fbd1410` are on the branch; all ten modified files are in them.

---
*Phase: 33-milestone-acceptance*
*Completed: 2026-12-21*
