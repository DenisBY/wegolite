---
phase: 35-missile-flight-and-blast
plan: 14
subsystem: simulation
status: complete
tags: [missile, determinism, cadence, snapshot, restore, world-lifecycle, death, escape-pod]

requires:
  - phase: 35-missile-flight-and-blast (35-02)
    provides: requestMissileLaunch, the drain sorted by launcher id, the missile scene helper
  - phase: 35-missile-flight-and-blast (35-07)
    provides: World.missileEnds, the order of the tick
  - phase: 35-missile-flight-and-blast (35-12)
    provides: the ends of a missile, the E.C.M. answer without a stored field
  - phase: 35-missile-flight-and-blast (35-13)
    provides: the fuse and the gates that let a laser and a hull meet a missile
provides:
  - "tests/sim/world/missile-cadence.test.ts: a missile's flight, blast and death are equal at 30, 60 and 144 Hz and after a restore at every single tick"
  - "missileIds() in parseWorldSnapshot: a missile that names a target or an owner nobody ever had is refused with entity-id"
  - "One case per boundary of a world with a missile in flight: docking, jump, new game, load, death, escape pod"
affects: [35-16, 36]

estimate:
  tokens: 85000
  tasks: 2
actuals:
  tokens: 10951
  tasks: 2
  commits: 3
plan_head_before: cc5cdee3866b0bf479897f11c5a199f10a2bc928
plan_head_after: c01a52bae91a2f9c209a221cc57bed087496e16b

tech-stack:
  added: []
  patterns:
    - "A scripted scenario whose step reads only the tick and the world, so that a restored run needs no memory of its own"
    - "One uninterrupted run keeps a snapshot, the hash and the events of every tick; every restore is compared with it"

key-files:
  created:
    - tests/sim/world/missile-cadence.test.ts
  modified:
    - src/sim/world/snapshot.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/app/session/world-lifecycle.test.ts

key-decisions:
  - "The owner of a missile may be nobody, the main station or an issued id from the player's up; only its target may also be a buoy"
  - "The full runs start within 2 ticks of each change (55 runs), not 5 (121 runs), because 121 took 81 s in the full suite"

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "Four launches with a detonation, a kill, a launch evasion and two missiles still flying give the same hash and events at every tick at 30, 60 and 144 Hz"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-cadence.test.ts, four missiles in flight at 30, 60 and 144 Hz"
        status: pass
    human_judgment: false
  - id: D2
    description: "A restore at any tick of the flights follows the run that was not interrupted"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-cadence.test.ts, the two cases that follow the uninterrupted run"
        status: pass
    human_judgment: false
  - id: D3
    description: "A store with room for one of two launches serves the lower launcher id, at every cadence and after a restore"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-cadence.test.ts, two launches into a store with room for one"
        status: pass
    human_judgment: false
  - id: D4
    description: "A forged missile cannot name a target or an owner that nobody ever had; every other kind is accepted as before"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts, the ids of a missile at the snapshot boundary"
        status: pass
    human_judgment: false
  - id: D5
    description: "No missile crosses the end of its world; death freezes it, the escape pod lets it fly on"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/app/session/world-lifecycle.test.ts, the cases docking, jump, new game and load; tests/sim/world/missile-cadence.test.ts, the cases death and escape pod"
        status: pass
    human_judgment: false
  - id: D6
    description: "No golden, oracle or fixture changed"
    verification:
      - kind: other
        ref: "full Vitest suite; git diff $START -- tests/golden tests/oracles tests/fixtures prints nothing"
        status: pass
    human_judgment: false

duration: 65 min
completed: 2026-12-25
---

# Phase 35 Plan 14: Equal hashes with a missile in flight Summary

**A missile's flight, blast and death are the same at 30, 60 and 144 Hz and after a snapshot and restore at every single tick, a forged missile cannot name a body nobody ever had, and no missile outlives its world.**

## Performance

- **Duration:** 65 min, a good part of it waiting for the shared test machine
- **Tasks:** 2 of 2
- **Files:** 1 created, 3 modified

## Accomplishments

- No restore differed from the uninterrupted run, so no state of a flight is missing from the snapshot and no field was added.
- `missileIds()` refuses a missile whose target or owner nobody ever had. It is the only change to `src/`.
- All six boundaries held without new code: no queue and no event survives the end of a world.

## The scenario

Ticks count from the start of the scenario; the tests assert them as literals.

| Tick | What happens |
| --- | --- |
| 10 | The player launches a missile at ship A, 2 km ahead |
| 40 | A viper launches a hardened missile at ship B |
| 70 | A second viper launches a missile at ship D, 5,000 m dead astern of it |
| 87, 145 | The first looks of the missiles at A and B |
| 111 | The first look of the missile at D: it starts its launch evasion, from the point 1 m above itself |
| 280 | The player shoots down the hardened missile with its pulse laser |
| 339 | The missile at A detonates; ship C, 200 m beside A, is hit too |
| 351 | The evasion ends |
| 430, 478 | The player launches a missile at ship E; its first look |
| 660 | The end: the missiles at D and E are still on their way |

- **Restores at every tick:** ticks 10 to 349, 340 restores of 10 steps each.
- **Restores that run to the end:** the eleven ticks 10, 40, 70, 87, 111, 145, 280, 339, 351, 430 and 478, and the 2 ticks on either side of each: 55 runs.
- **The full store:** both requests at tick 5, the end at tick 150, restores at ticks 4, 5 and 6 that run to the end.

## Task Commits

1. **Task 1: equal hashes at three frame rates and after a restore at every tick** - `247dae1c` (test)
2. **Task 2: the ids of a restored missile, and the boundaries of its world** - `36e62c63` (feat)
3. **After the full suite: fewer full runs** - `c01a52ba` (test)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>`: `missile-cadence`, `v7-cadence`; typecheck | 0 | 21 tests passed; clean |
| Task 1: lint; all guards | 0 | clean; `exit=0` |
| Task 2 `<automated>`: 6 test files; lint; typecheck | 0 | 995 tests passed; clean; clean |
| Task 2: all guards | 0 | 842 tests passed |
| Full Vitest suite, `snapshot=36e62c63` | 0 | 632 files and 21,014 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 348 passed; `exit=0 elapsed=830s snapshot=36e62c63` |
| After the third commit's change: `missile-cadence`, `v7-cadence`; typecheck; lint; all guards | 0 | 23 tests passed; clean; clean; 842 passed |
| 20-seed run, `npm run test:acceptance` | 0 | 21 tests passed; `exit=0 elapsed=108s snapshot=c01a52ba`; the 21 normalised lines equal `round/early-acceptance.lines` |
| `git diff $START -- tests/golden tests/oracles tests/fixtures` | 0 | prints nothing |

`$START` is `cc5cdee3866b0bf479897f11c5a199f10a2bc928`.

The full suite ran on the second commit. The third changes one list of ticks, an assertion of its length, a test name and a comment in `missile-cadence.test.ts`; it had the targeted checks above and no second full run.

Acceptance criteria, all met: `30, 60, 144` in the cadence test; `missileIds` twice in `snapshot.ts`; 340 restores and 55 full runs asserted; 256 entities, one missile more and one refusal in the full store.

Not run here: the collisions run, the traffic run (about 35 minutes) and the ejection run (about 10 minutes), which AGENTS.md asks for after a change under `src/sim/world/**`. They are left to the phase gate. The change is a check in the snapshot parser, which no step calls. No browser test was run.

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit.

- **Task 1** is a proof about code that exists, so it was green as soon as its literals were measured. Four mutants show that it can fail: the drain without its sort (the full-store case), and a restore that loses the owner, the velocity or the spawn tick of an entity (both restore cases and the full store).
- **Task 2:** the twelve refusals were written first and failed, each with "accepted" in place of `entity-id`; the rows of accepted ids passed before and after. Three mutants of `missileIds` (the bound one too high, no buoy or station as a target, every kind checked) and three of the lifecycle (`end`, `begin` and `resetForRestore` keep the old world) were all caught.
- The six boundary cases passed at first sight, because the boundaries already held. The escape-pod case fails when the world is not stepped in the pod. The death case fails when the world steps on after the death; for that both gates of `stepSim` had to be opened (line 164 and the list of modes at 338 to 342), because either one alone keeps the world still.

## Decisions Made

- See `key-decisions`.

## Deviations from Plan

1. **55 full runs in place of about 90.** With 5 ticks on either side of a change the 121 full runs took 12 s alone but 81 s in the full suite with coverage. The plan's rule for more than 60 s is fewer neighbours, so it is 2 ticks now. The restore at every single tick is unchanged.
2. **A property test of the snapshot codec gives its missiles legal ids.** "sanitizer and parser agree across every entity leaf" writes any uint32 into the target and owner of any kind. `sanitizeEntity` has no id counter and cannot repair such an id, so with `missileIds` the property failed. A generated missile now gets nobody, the station, the player or a live entity; the other kinds keep their arbitrary ids.
3. **The cadence cases compare every tick, not every 60th.** The hash of every tick is recorded for the restores anyway, so the samples of the plan are included.

## Issues Encountered

None.

## Known Stubs

None.

## Notes for later plans

- `steer.saved.targetId` and `steer.proximityAlert` of a missile are not checked against `nextId`. The plan names only the target and the owner, and in play neither is set for a missile (35-13).
- `FIDELITY.md` cites no line number of `src/sim/world/snapshot.ts`, so this plan moves no citation.
- In the case death a viper's missile kills the player. The player's shields are down and its energy is 1, so the case says nothing about the strength of a blast.

## Self-Check: PASSED

The new file exists, the three commits are ancestors of HEAD, and the checks above were run.
