---
phase: 26-repopulation-and-milestone-acceptance
plan: 17
subsystem: testing
status: complete
tags: [playwright, node-twin, player-pilot, milestone, QUAL-13]

requires:
  - phase: 26-14
    provides: "the stories' epoch, rules, budgets, the shared player pilot, continue-session and inFlightSaveAt's epoch"
provides:
  - "tests/e2e/milestone-journey.spec.ts: criterion 2's browser journey in two legs"
  - "tests/e2e/helpers/milestone-journey.ts: the legs' rules, saves, budgets and frozen input segments"
  - "tests/app/session/milestone-journey.twin.test.ts: the Node twin and, under MILESTONE_JOURNEY_RECORD=1, the recorder"
affects: [26-18]

actuals:
  tokens: 26000
  tasks: 2
  commits: 3
plan_head_before: c668b7d671bf081bcccebb2e496b847d2fd0cb04
plan_head_after: fe8ee11444b19c102cd26433af35ec39ac4e9b20

tech-stack:
  added: []
  patterns:
    - "Frozen keyboard segments recorded by the shared pilot in Node, replayed through the browser's keyboard and the manual clock"

key-files:
  created:
    - tests/e2e/milestone-journey.spec.ts
    - tests/e2e/helpers/milestone-journey.ts
    - tests/app/session/milestone-journey.twin.test.ts
  modified:
    - .planning/todos/pending/2026-11-16-ci-e2e-timeout-margins.md

key-decisions:
  - "MAX_SEGMENTS is 1,100, set before the recording: 26-14's flight changed its keys 1,003 times; the recording needs 1,006"
  - "The flight's bound per segment is 1 s, not the 250 ms of the first run: a segment cost 0.29 s on the remote, and CI is 2 to 4 times slower"

requirements-completed: [QUAL-13]

coverage:
  - id: D1
    description: "The Node twin replays both legs' frozen segments from the exact save bytes and pins every tick and value the browser uses"
    requirement: QUAL-13
    verification:
      - kind: integration
        ref: "tests/app/session/milestone-journey.twin.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Leg A in the browser: an unprompted pirate attack on a clean player, the kill's bounty, the scooped pod"
    requirement: QUAL-13
    verification:
      - kind: e2e
        ref: "tests/e2e/milestone-journey.spec.ts#leg A (remote, --repeat-each=3)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Leg B in the browser: firing on a clean trader makes the player an Offender and the station's police attack"
    requirement: QUAL-13
    verification:
      - kind: e2e
        ref: "tests/e2e/milestone-journey.spec.ts#leg B (remote, --repeat-each=3)"
        status: pass
    human_judgment: false

duration: 72 min
completed: 2026-12-11
---

# Phase 26 Plan 17: The milestone journey in the browser Summary

**The whole milestone story plays in the browser, three times on the remote: an unprompted pirate attack, the kill's 270 decicredit bounty and the scooped liquor pod, then the Offender mark and the station's police. The player flies 26-14's exact flight from frozen keyboard segments.**

## Performance

- **Duration:** 72 min (2026-12-11T18:43:25Z to 19:55:03Z), about 10 min of it remote runs
- **Tasks:** 2 of 2
- **Files:** 3 created, 1 modified

## The values, and how they compare with 26-14

The recorder (`MILESTONE_JOURNEY_RECORD=1`) flew 26-14's shared pilot, which it imports unchanged. It saw exactly 26-14's flight: attempts 0 and 1 at pirate 132 left no pod (kills at 3856 and 4395), and attempt 2 did. **Every id matches 26-14-SUMMARY.md**, so there is no difference to report.

| Value | This plan | 26-14 |
| ----- | --------- | ----- |
| Epoch | 2 | 2 |
| `LEG_A_LEADER_ID`, `LEG_A_KILL_ID` | 132, 132 (attempt 2) | 132, 132 (attempt 2) |
| `LEG_B_TRADER_ID` | 112 | 112 |
| `ATTACK_TICK` | 83 | 83 |
| Wingman 133 destroyed | 1418 (a segment boundary) | 1418 |
| `KILL_TICK`, `KILL_REWARD_DC` | 4345, 270 | 4345, 270 |
| `LEG_A_POD_ID`, contents | 206, one `liquor_wines` | 206, one `liquor_wines` |
| `SCOOP_TICK`, `SCOOP_HOLD` | 5764, one `liquor_wines` | 5764 |
| `OFFENDER_TICK` | 1 | 1 |
| `POLICE_TICK` | 2459 | 2459 |
| Segments | leg A 1,006, leg B 3 (`MAX_SEGMENTS` 1,100) | 1,003 key changes, 2 |

The police ship at `POLICE_TICK` also has to be within 25.6 km of the player here (the plan's condition, so that the scanner shows it). 26-14's condition had no such bound, and the tick did not move.

## What the whole flight costs the browser

Leg A is 1,006 segments and 5,764 ticks. On the remote, each key event and each `advanceTicks` call takes about 0.1 s, so a segment costs about 0.29 s. **Leg A took 249 to 290 s.** Leg B takes 8 to 10 s.

That is inside the plan's rule: the worst share was 36.7 % of the 789 s budget the run had. GitHub's runners are 2 to 4 times slower, which would have used 74 to 147 % of that budget. So the bound per segment was raised from 250 ms to 1 s with the reason in a comment, and leg A's budget is now 1,544 s. That is about 19 % on the remote, and 37 to 75 % at CI's ratio. CI has not run the spec yet. **Leg A is the longest single browser test, at about 5 minutes on the remote.** The full Chromium suite in 26-18 will carry it.

## Accomplishments

- **The helper** (`tests/e2e/helpers/milestone-journey.ts`):
  - its header holds the pose rules, the epoch rule with its tie-breaks, the kill order, the pod rule, the segment rules and the finding rule, written before the recording;
  - it holds the saves (`inFlightSaveAt` with epoch 2, plus `EQ_FUEL_SCOOPS` for leg A), the budgets, `MAX_SEGMENTS` and the frozen segments.
- **The twin** (16 tests):
  - the saves continue at epoch 2 and tick 0, and leg A has the fuel scoops;
  - the rules pick 132, 132 and 112 and give the poses exactly in both legs' worlds;
  - the segments end at every pinned tick, hold only flight keys and change keys only on a quantum boundary;
  - the replays drive the keyboard's input state with one `advanceTicks` call per segment, as the browser does, and step each pinned segment tick by tick. They show that every pinned tick is the first at which its condition holds, with the OFFENDER_TICK distances, the police ship launched after the offence, the bounty and the hold.
- **The spec:**
  - leg A shows the hostile contact and a Clean F5 row at the attack, the "Bounty: " line with a 270 decicredit rise at the kill, and the pinned pod in `economy.pods` at the scoop;
  - leg B shows "Legal status: Offender" with an Offender F5 row, then a `policeHostile` contact;
  - both legs assert that no autosave was written and no console error was logged.

## Task Commits

1. **Task 1 (tracer): the helper, the twin with the recorder, and the spec's leg A up to the attack**: `189f506f`. The tracer gate passed on the remote, 6.9 s, before Task 2 began.
2. **Task 2: the rest of leg A, leg B, the CI bound and the todo note**: `51180641` (the spec) and `fe8ee114` (the bound per segment and the todo's status note).

## Verification

| Command | Result |
| ------- | ------ |
| local `MILESTONE_JOURNEY_RECORD=1 vitest run tests/app/session/milestone-journey.twin.test.ts` | exit 0: recorder passed (68 s), 16 skipped |
| local `vitest run tests/app/session/milestone-journey.twin.test.ts`, content of `189f506f` (unchanged since) | exit 0: 16 passed, 1 skipped (43 s) |
| local `typecheck`, and `eslint` plus `prettier` on the changed files, at every commit | exit 0 |
| remote `e2e ... playwright test tests/e2e/milestone-journey.spec.ts`, on `189f506f` | exit 0: 1 passed (6.9 s) |
| remote `e2e ... playwright test milestone-journey.spec.ts repopulation.spec.ts --repeat-each=3`, on `51180641` | exit 0: 9 passed (578 s) |

The last commit, `fe8ee114`, only raises the per-segment bound (a longer timeout) and adds the todo note. The three repeats were not run again on it.

Worst shares on the remote, from an inline step reporter mounted into that run (no repository file):

| Wait | Worst | Timeout | Share |
| ---- | ----- | ------- | ----- |
| leg A test | 289.5 s | 789 s (now 1,544 s) | 36.7 % (now about 19 %) |
| leg B test | 9.8 s | 325 s (now 327 s) | 3.0 % |
| repopulation test (26-12) | 16.6 s | 300 s | 5.5 % |
| F5 closing (`toBeHidden`) | 2.98 s | 30 s | 9.9 % |
| frames after a flight | 1.9 s | 30 s | 6.4 % |
| `waitForReady` | 0.27 s | 20 s | 1.4 % |

Every acceptance grep of both tasks holds, and the spec has no screenshot or pixel assertion.

## Decisions Made

- **`MAX_SEGMENTS` 1,100:** set before the recording from 26-14's 1,003 key changes, with a tenth of headroom. The recording needs 1,006.
- **Saves without a cargo list:** the victim rule asks only that the player can carry cargo.
- **F5 lets go of the keys:** the overlay's context switch releases the held keys, so the spec lets go of them before F5 and the next segment presses its own again. The keys of every tick are the twin's. This matters only at OFFENDER_TICK, where fire is held, and the laser cannot refire within that segment's one tick.

## Deviations from Plan

**1. [Rule 2 - CI margin] The bound per segment was raised after the first remote run.** The plan sizes the budget as the sum of named waits and advances and asks for less than 60 % on the remote. The first run used 36.7 %, but at CI's known ratio leg A would have timed out. The raise is about wall time only, as D-02 allows, and is recorded in the spec and the todo. Commit `fe8ee114`.

**2. The rule code is the twin's own copy.** The epoch rule, poses, pod rule and wingman order are written again in the twin, not imported from `milestone.scenario.test.ts`, whose helpers are module-private and outside this plan's files. The recorder reproduced 26-14's flight tick for tick, so the two copies agree today. Extracting a shared module would remove the copy: a candidate follow-up, not done here.

**Total deviations:** 2 (1 timeout margin, 1 duplication noted). **Impact:** none on behaviour; budgets were never raised to make a failing step pass.

## Issues Encountered

None. No port bug was found (D-02): every step passed on its first run in both Node and the browser.

## Stop-and-report items

None. No pose, epoch or system other than the rules' was tried, no recording needed more than `MAX_SEGMENTS`, and no threshold, detector, golden or `src/` file was touched.

## Known Stubs

None.

## Threat Flags

None: tests only (T-26-26 mitigated by the named budgets, three remote repeats and the shares in the todo).

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced); playwright-best-practices, vitest, javascript-testing-expert (on demand).

## Next Phase Readiness

26-18's verify-full carries the new spec. Leg A adds about 5 minutes to the Chromium shard that receives it.

## Self-Check: PASSED

The three created files exist, and commits `189f506f`, `51180641` and `fe8ee114` are in the branch's history.
