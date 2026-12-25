---
phase: 35-missile-flight-and-blast
plan: 04
subsystem: simulation
status: complete
tags: [missile, steering, world-view, oolite-reference, oracle]

requires:
  - phase: 35-missile-flight-and-blast (plan 01)
    provides: six recorded flights, 200 recorded single steps and their tolerances
  - phase: 35-missile-flight-and-blast (plan 02)
    provides: a launched missile, the warhead table and the drift pass open to a missile
provides:
  - "trackMissileTarget: Oolite's missileTrackPrimaryTarget, taken by trackPrimaryTarget for CLASS_MISSILE"
  - "BodyView.velocity: the total velocity vector of every body, a pushed buoy included"
  - "WorldView.warhead(id): range and proximity of a live missile"
affects: [35-05, 35-07, 35-09, 35-12, phase-38]

estimate:
  tokens: 100000
  tasks: 2
actuals:
  tokens: 12235
  tasks: 2
  commits: 3
plan_head_before: a3bae60eb91b17790ebf946e403af92339a7e331
plan_head_after: 62ec0d66d73043be66b4e4323902730ea46ff151

tech-stack:
  added: []
  patterns:
    - "A replay of a recording steps the real steerShip and the real drift pass, at the recorded frame times"

key-files:
  created:
    - src/sim/npc/missile-track.ts
    - tests/sim/npc/missile-track.oracle.test.ts
  modified:
    - src/sim/npc/track.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - tests/sim/npc/track.test.ts
    - tests/sim/npc/oracle-runner.ts
    - tests/sim/npc/oracle-groups.ts
    - tests/sim/npc/oracle-coverage.test.ts
    - tests/sim/world/view.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/helpers.property.test.ts
    - tests/sim/ai/priority/behaviours.property.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts

key-decisions:
  - "The replay takes a moving target's nose from its recorded velocity, the finer print of the same direction; the fixture and the tolerances are untouched"

requirements-completed: [AI-06]

coverage:
  - id: D1
    description: "A missile steers as Oolite's does: 200 single steps and six whole flights within the tolerances fixed before the port"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/sim/npc/missile-track.oracle.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/npc/track.test.ts#trackPrimaryTarget of a missile"
        status: pass
    human_judgment: false
  - id: D2
    description: "The view gives the true velocity of every body, while totalSpeed keeps its meaning"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts#BodyView.velocity"
        status: pass
    human_judgment: false
  - id: D3
    description: "The view gives a live missile's range and proximity, and nothing for any other id or without the table"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts#WorldView.warhead"
        status: pass
    human_judgment: false
  - id: D4
    description: "No other ship steers differently: oracles, goldens and twin hashes are unchanged"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "full Vitest suite on test-machine, snapshot 62ec0d66"
        status: pass
    human_judgment: false

duration: 124min
completed: 2026-12-24
---

# Phase 35 Plan 04: Missile tracker Summary

**A missile now steers by a port of Oolite's `missileTrackPrimaryTarget`, which lands within 0.00004 m of every one of 200 recorded steps and stays within 0.0025 m over six whole recorded flights**

`$START` = `a3bae60eb91b17790ebf946e403af92339a7e331`

## Performance

- **Duration:** about 2 h, more than half of it waiting for the shared lock of the test-machine
- **Tasks:** 2
- **Files:** 15 (2 new)

## Accomplishments

- `trackMissileTarget` rolls and pitches at once by the two cosines, leads a target that flies the same way, pitches over for one astern and damps both rates. `trackPrimaryTarget` takes it for `CLASS_MISSILE`, after the range check.
- `BodyView.velocity` is the total velocity. `totalSpeed` is computed from the same vector, so the two agree by construction. A pushed buoy is the one exception: its vector is true, its `totalSpeed` stays 0.
- `WorldView.warhead(id)` gives `range` and `proximity`, copied from the step's table by spec key.

## The largest errors

| Comparison | Compared | Largest error | Tolerance |
| --- | --- | --- | --- |
| One step, position | 200 | 0.0000376 m | 0.001 m |
| One step, forward | 200 | 0.00000116 rad | 0.00001 rad |
| One step, up | 200 | 0.00000129 rad | 0.00001 rad |
| Free run `ahead0` | 231 frames | 0.00120 m | 0.01 m |
| Free run `cross0` | 245 frames | 0.00200 m | 0.01 m |
| Free run `cross5` | 199 frames | 0.00155 m | 0.01 m |
| Free run `side0` | 196 frames | 0.00243 m | 0.01 m |
| Free run `block` | 82 frames | 0.00074 m | 0.01 m |
| Free run `salvo5` | 46 frames | 0.00076 m | 0.01 m |

No row is a dispute. The numbers were printed by a temporary edit of the test, which was then undone.

To see that the tests can fail, three faults were put in and taken out again:

- without the drift pass, `salvo5` and the drift case fail;
- without the damping, the single steps and four flights fail;
- with the flight speed in place of the total speed, the hand-computed lead case fails. No recording catches this one, because the only flight with drift has a target at rest.

## Task Commits

1. **Task 1: velocity and warhead facts in the view** - `b87603eb` (feat)
2. **Task 2: the missile tracker** - `851e1c20` (feat)
3. **Task 2, the list of oracle test files** - `62ec0d66` (test)

## Verification

The commands ran on test-machine through the project's wrappers.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>`, with all of `tests/guards` and `tests/sim/ai/priority` | 0 | 89 files, 2385 tests passed |
| Task 1 typecheck; lint | 0; 0 | `tsc ... --noEmit`; "All matched files use Prettier code style!" |
| Task 2 `<automated>`, with all of `tests/guards` | 0 | 54 files, 870 tests passed |
| Task 2 typecheck; lint | 0; 0 | the same last lines |
| Full Vitest suite, snapshot `851e1c20` | 1 | 1 failed, 20393 passed, 184 skipped; the failure is deviation 3 |
| After its fix: `tests/sim/npc` and `tests/guards`; typecheck; lint | 0; 0; 0 | 99 files, 2568 tests passed |
| Full Vitest suite, snapshot `62ec0d66` | 0 | 617 files and 20394 tests passed, 1 file and 184 tests skipped (none added here); the separate sun-close run 348 passed; `exit=0 elapsed=724s snapshot=62ec0d66` |

Acceptance criteria, all met: one `readonly velocity: Vec3` in `view.ts`; no `length(shipVelocity(entity))` left in `view-impl.ts`; five lines with `warhead` in the five fakes; one `trackMissileTarget(` in `track.ts`; `git diff $START --stat` over `tests/helpers/missile-fixtures.ts`, `tests/fixtures`, `tests/golden` and `tests/oracles` prints nothing.

Not run, because the plan does not ask for it: the by-hand acceptance runs and the browser tests.

## TDD Gate Compliance

The plan wants the suite green at every commit, so test and code of a task share one commit and there is no separate red commit. Both were seen red first:

- Task 1: 18 of 176 tests failed, all on the missing `velocity` or `warhead`.
- Task 2, against the ordinary steering: 17 of 67 failed on assertions, among them all 200 recorded pairs and all six flights.

## Deviations from Plan

**1. [Rule 1 - Bug in the replay] The nose of a moving target comes from its recorded velocity.**
- **Found during:** Task 2. `cross5` was 0.29 m off after 10 steps and over 200 m off later, while all 200 pairs of the same flight passed.
- **Cause:** its target crosses the missile's nose at a right angle, and the missile leads only while the cosine is above 0. The velocity `(250, 0, -0.00003)` shows that Oolite's cosine was about -0.0000001, so no lead. The printed nose, six decimals, is exactly `(1, 0, 0)`, and turning it into the view's quaternion gave a cosine of about +1e-16, so a lead.
- **Fix:** in the test only. A case of its own checks that nose and velocity agree within the last printed decimal in every recorded sample. No tolerance, frame or order was changed, and the port was not touched.
- **Committed in:** `851e1c20`

**2. [Rule 3 - Blocking] The tracker computes its own total speed.** With `shipVelocity` from `drift.ts` the guard `import-cycles` found a cycle through `behaviours/land.ts`. The tracker adds drift and nose times speed itself, the same formula. **Committed in:** `851e1c20`

**3. [Rule 3 - Blocking] The new oracle test had to be named in `oracle-groups.ts`.**
- **Found during:** the full suite at `851e1c20`, so that commit alone is red in one test. `tests/sim/npc/oracle-coverage.test.ts` wants every `*.oracle.test.ts` in that folder in a manifest, and it is not under `tests/guards`, which I had run before the commit.
- **Fix:** a third list, `RECORDING_ORACLE_TESTS`, for a test that replays a recording and has no fixture of the two manifests. The check still names every file on disk, and no case was removed.
- **Files outside the plan's list:** `tests/sim/npc/oracle-groups.ts`, `tests/sim/npc/oracle-coverage.test.ts`.
- **Committed in:** `62ec0d66`; the history was not rewritten.

**4. [Coordinator] Checks moved to test-machine.** The dev-host was overloaded, so the plan's local commands ran through the quick wrapper.

## Issues Encountered

None that is open.

## Known Stubs

None. Until plan 35-09 gives the missile's tree its list, a launched missile does not take the intercept behaviour in play, so nothing steers by the tracker outside tests.

## Next Phase Readiness

- **35-05:** `BodyView.velocity` is the true velocity of a victim, a pushed buoy included. Do not take `totalSpeed` for a buoy.
- **35-09:** `view.warhead(id)` is undefined without the table, so the tree needs an answer for that case. `trackMissileTarget` emits nothing itself; `behaviourInterceptTarget` still posts `shipAchievedDesiredRange` and then `shipTargetLost` for a target that is gone.
- **Any plan that adds `tests/sim/npc/*.oracle.test.ts`:** name it in `oracle-groups.ts`, or `oracle-coverage.test.ts` fails outside the guards.
- **35-12:** the tests compare the two fields of `WarheadView` by name, so a further member breaks none of them.
- The tracker does not read or write `steer.pitchingOver`. In Oolite the flag never survives a call either.

## Self-Check: PASSED

The two new files exist, the three commits are ancestors of HEAD, the acceptance criteria were run again on the last commit, and no golden, twin hash, flight pin or frozen run moved.
