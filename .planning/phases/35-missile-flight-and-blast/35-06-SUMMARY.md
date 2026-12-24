---
phase: 35-missile-flight-and-blast
plan: 06
subsystem: app
status: complete
tags: [missile, content, lazy-loading, prefetch, warheads, cold-start]

requires:
  - phase: 35-missile-flight-and-blast
    provides: "WarheadTable and StepOptions.warheads (plan 35-02)"
  - phase: 34-snapshot-v7-save-v8-and-content
    provides: "the lazy missile catalogue and hull chunks and the two missile models"
provides:
  - "TrafficContent.warheads and TrafficContent.missileModels, both missiles in the flight, mass, debris hull and hull tables"
  - "warheadTableFrom and MISSILE_BOUNDING_BOXES (src/app/session/traffic.ts), StepOptionsInput.warheads"
  - "trafficModelGlb resolves both missile keys; the docked prefetch queues them behind the ship hulls"
affects: [35-07, 35-13, 35-15, 35-18, phase-36]

estimate:
  tokens: 90000
  tasks: 2
actuals:
  tokens: 12028
  tasks: 2
  commits: 2
plan_head_before: a3bae60eb91b17790ebf946e403af92339a7e331
plan_head_after: 2de131ad83671073e3d38a74f9e96128a2064ff6

tech-stack:
  added: []
  patterns:
    - "Missile records join the session's lookup tables but never the lists the populator draws from"

key-files:
  created:
    - tests/app/session/missile-content.test.ts
  modified:
    - src/app/session/traffic.ts
    - src/app/session/start-session.ts
    - src/app/session/step-options.ts
    - src/app/session/sim-driver.ts
    - src/app/session/render-driver.ts
    - src/app/npc-models.ts
    - tests/app/npc-models.test.ts
    - tests/app/session/render-driver.test.ts
    - tests/app/session/sim-driver.test.ts
    - tests/app/session/start-session.test.ts
    - tests/content/ships-missiles.test.ts
    - tests/e2e/budget.spec.ts
    - tests/e2e/traffic.spec.ts
    - tests/e2e/helpers/missile-assets.ts
    - tests/guards/v26-seams-tripwire.test.ts

key-decisions:
  - "A missile's flight record is mapped from the compiled record with no laser; FlightRecord is unchanged."
  - "The boot load in start-session.ts is the one importer of the missile content; rule (k) of the v2.6 tripwire names it."

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "Both missile hulls are found by spec key and prefetched while docked, behind the ship hulls"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/app/npc-models.test.ts, tests/app/session/render-driver.test.ts"
        status: pass
      - kind: e2e
        ref: "tests/e2e/traffic.spec.ts, the traffic-on cold start, test-machine, 2de131ad"
        status: pass
    human_judgment: false
  - id: D2
    description: "A session with traffic has each missile's flight stats, mass, debris row, box, hull and warhead facts, and the live step gets the warhead table"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/app/session/missile-content.test.ts, tests/app/session/sim-driver.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "With traffic off nothing of a missile is requested; with traffic on no missile asset is in the first load"
    requirement: CBT-22
    verification:
      - kind: e2e
        ref: "tests/e2e/budget.spec.ts and tests/e2e/traffic.spec.ts, test-machine, 2de131ad"
        status: pass
    human_judgment: false
  - id: D4
    description: "Neither missile is in the populator's lists"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/app/session/missile-content.test.ts"
        status: pass
    human_judgment: false

duration: about 65min
completed: 2026-12-24
---

# Phase 35 Plan 06: Missile content in the session Summary

## Remote browser runs

| spec | command | commit | counts | exit status | last line |
| --- | --- | --- | --- | --- | --- |
| budget.spec.ts | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test budget.spec.ts traffic.spec.ts --project=chromium"` | 2de131ad | 4 passed, 0 failed | exit 0 | `exit=0 elapsed=284s snapshot=2de131ad` |
| traffic.spec.ts | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test budget.spec.ts traffic.spec.ts --project=chromium"` | 2de131ad | 4 passed, 0 failed | exit 0 | `exit=0 elapsed=284s snapshot=2de131ad` |

One command ran both specs: 10 tests passed in 4.7 min. The filter `traffic.spec.ts` also matches `docking-traffic.spec.ts`, whose 2 tests are the other two.

First-load bytes to the first in-flight frame, before at `a3bae60e` and after at `2de131ad`, ceiling 9,437,184:

| cold start | before | after | difference |
| --- | --- | --- | --- |
| Traffic off (`budget.spec.ts`): the changed code alone | 9,022,056 | 9,023,512 | +1,456 |
| Traffic on (`traffic.spec.ts`): the code and the two JSON chunks | 9,055,895 | 9,058,481 | +2,586 |

The baseline build has no missile chunk. The build at `2de131ad` has `ships-missiles-*.js` (1,917 bytes) and `ships-missile-hulls-*.js` (2,441 bytes) before compression, so the traffic-off pattern of `budget.spec.ts` has chunks to match. The totals come from a second run of the two specs' cold starts with the JSON reporter, at the same commits.

**Loading of the missile content is lazy behind the traffic flag: a session with traffic has every fact about both missiles and prefetches their hulls while docked**

## Performance

- **Duration:** about 65 min, much of it waiting for test runs
- **Completed:** 2026-12-24
- **Tasks:** 2
- **Files:** 16 (1 new)
- **`$START`:** `a3bae60eb91b17790ebf946e403af92339a7e331`

## Accomplishments

- With traffic on the boot loads the missile catalogue and hulls. Both missiles are in the flight, mass, debris hull and hull tables (38 hulls, was 36), with a warhead table and a model list. The live step receives the warhead table.
- `MISSILE_BOUNDING_BOXES` holds the float32 extremes of the two vendored models; the content test compares them with the `.dat` files.
- The first docked frame prefetches both missile hulls behind the ship catalogue's keys.
- With traffic off nothing of a missile is requested.
- Rule (k) of the v2.6 tripwire was narrowed to the one importer by name; no case was deleted.

## Task Commits

1. **Task 1: missile content behind the traffic flag** - `ac86402d` (feat)
2. **Task 2: prefetch and cold-start checks** - `2de131ad` (feat)

## Verification

| Check | Where | Exit | Last result |
| --- | --- | --- | --- |
| Task 1 test files, the two Task 2 unit files and all of `tests/guards` | test-machine, working tree | 0 | 58 files, 1,182 tests passed |
| `lint` | test-machine, same tree | 0 | "All matched files use Prettier code style!" |
| `typecheck` | test-machine, same tree | 0 | both `tsc` runs silent |
| `budget.spec.ts`, `traffic.spec.ts` | test-machine, `2de131ad` | 0 | table above |
| `verify` | test-machine, `2de131ad` | 0 | 617 files and 20,368 tests passed, 1 file and 184 tests skipped; sun-close run 348 passed; browser smoke 34 passed; `exit=0 elapsed=993s` |

The three working-tree checks were run on the content that became the two commits. The tree of `ac86402d` alone was not tested with the whole guard set.

Task 2's `<automated>` chain was not run as one command: its test, lint and typecheck parts are the rows above (the test row is a superset of its four files), and its two `rg` checks on this table are recorded under Self-Check.

Acceptance criteria: eight lines with a missile loader in `start-session.ts`; five with `warheads` in `step-options.ts`; four with `missileModels` in the two Task 2 sources; `git diff $START` is empty for `src/content`, `tests/guards/npc-missiles-tripwire.test.ts`, `tests/golden` and `tests/oracles`.

## TDD Gate Compliance

Both tasks were written test first and seen to fail; test and code share one commit, so there is no separate red commit.

- Task 1: `missile-content.test.ts` gave 10 failed, 2 passed, the failures on missing rows and warhead facts. The 2 that passed check the populator's lists, which must not change.
- Task 2: 2 failed, 147 passed: the model lookup returned undefined, and the prefetch queued the ship keys alone.

## Decisions Made

- The missile's debris hull record takes Oolite's default fragment chance, because the compiled record has none.

## Deviations from Plan

No behaviour differs from the plan. Additions outside `files_modified`:

1. `tests/app/session/sim-driver.test.ts` has a case for the warhead table reaching the step, because the plan's key link from `sim-driver.ts` had no test.
2. `tests/e2e/helpers/missile-assets.ts` now exports `EXHAUST_TEXTURE`, so the spec can keep the exhaust texture forbidden while the other missile assets move to the background set.

Also: the hull table count pinned in `start-session.test.ts` moved from 36 to 38 (the two missile hulls). Part way through, the caller moved all test, lint and typecheck runs from the dev-host to `wegolite-remote-quick.sh`; the plan's `docker compose run` commands were run through it.

## Issues Encountered

- Stopping a local `tests/guards` run left a root-owned `.probe-lock` directory and a `__purity_probe_*.ts` file in the worktree. The remote wrapper copied the lock over, and 17 probe tests timed out after 120 s each. Both were removed and the run repeated.

## Known Stubs

None. No missile exists in ordinary play until Phase 36; plan 35-18 lets the scene list one.

## Next Phase Readiness

- **35-18 and 35-15.** `trafficModelGlb` answers for `missile` and `ecm-proof-missile`, so a contact with either spec key gets its mesh from the same loader as a ship.
- **35-07, 35-13.** `TrafficContent.debris.hulls` and the mass table now have the two missile keys, and the hull table their octrees.
- **Any executor.** After an interrupted `tests/guards` run, look for `.probe-lock` in the worktree root before the next run.

## Self-Check: PASSED

`tests/app/session/missile-content.test.ts` exists, `ac86402d` and `2de131ad` are ancestors of HEAD, the `rg` check of the plan finds a passed row for each of the two specs, and `git diff --stat 2de131ad HEAD -- src tests` prints nothing.
