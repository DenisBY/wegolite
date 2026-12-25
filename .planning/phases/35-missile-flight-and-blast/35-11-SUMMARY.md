---
phase: 35-missile-flight-and-blast
plan: 11
subsystem: app
status: complete
tags: [missile, event-router, explosion, textures, vitest]

requires:
  - phase: 35-missile-flight-and-blast (35-03)
    provides: ExplosionLayer.addMissileBurst, loadMissileBurst and missileBurstCounts
  - phase: 35-missile-flight-and-blast (35-07)
    provides: the producer of missileDetonated and stepWithEnds
  - phase: 35-missile-flight-and-blast (35-20)
    provides: missileDestroyed and the laser that shoots a missile down
provides:
  - "The routes missileLaunched, missileDetonated and missileDestroyed to dockFeedback"
  - "A detonation draws the detonation look, every other end the break-up look; a launch asks for the textures"
affects: [35-15, 35-22, 35-23]

estimate:
  tokens: 55000
  tasks: 2
actuals:
  tokens: 4423
  tasks: 2
  commits: 2
plan_head_before: f2ff497ca8028390abf02ed09156dbce90b937f7
plan_head_after: 21f05f165404ac51fbcadb3bbcb6f2700338fc3a

tech-stack:
  added: []
  patterns:
    - "A router test that takes its events from whole steps of a world and draws them with the real layer, with a double for the texture loader alone"

key-files:
  created:
    - tests/app/session/event-router-missile.test.ts
  modified:
    - src/app/session/event-router.ts
    - tests/app/session-order.test.ts

key-decisions:
  - "None - followed the plan as specified."

requirements-completed: [CBT-22]

coverage:
  - id: D1
    description: "A detonation asks for the detonation look and every other end for the break-up look, with position, nose, look and time only"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/app/session/event-router-missile.test.ts, a missile's events reach the explosion layer"
        status: pass
    human_judgment: false
  - id: D2
    description: "The events of real steps draw sprites where the missile ended, textures are asked for at the launch and not before, and nine ends leave eight bursts"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/app/session/event-router-missile.test.ts, from a real step to the drawn sprites"
        status: pass
    human_judgment: false

duration: 58min
completed: 2026-12-24
---

# Phase 35 Plan 11: From a missile's events to its explosion Summary

**The router sends a missile's launch to `loadMissileBurst()` and its two ends to `addMissileBurst` with the matching look, tested from a whole step of a world to the drawn sprites**

## Performance

- **Duration:** about 58 min, most of it the two `verify` runs on the test machine
- **Tasks:** 2
- **Files:** 1 created, 2 modified
- **`$START`:** `f2ff497ca8028390abf02ed09156dbce90b937f7`

## Accomplishments

- Three new routed kinds (40 in all), heard by `dockFeedback` alone.
- The arms pass the position, the nose, the look and the flight time. They pass no velocity (D-06a) and read no id and nothing of the world.
- They need no traffic content, so no compiled ship explosion setting either.
- No ship explosion, no message and no other event's arm changed.

## Task Commits

1. **Task 1: three routed kinds and their arms** - `78903603` (feat)
2. **Task 2: from a real step to the layer** - `21f05f16` (test)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1, the new test before the arms | 1 | 8 failed, 2 passed (the two that assert that nothing happens) |
| Task 1 `<automated>`: `test -f`, 5 test files | 0 | 5 files, 158 tests passed |
| Task 1: typecheck; lint; all guards | 0 | clean; "All matched files use Prettier code style!"; 51 files, 804 tests passed |
| Task 2 `<automated>`: 3 test files; lint; typecheck | 0 | 119 tests passed; "All matched files use Prettier code style!"; clean |
| Task 2: all guards | 0 | 51 files, 804 tests passed |
| `rg -c 'missileLaunched\|missileDetonated\|missileDestroyed'` in the router | 0 | 10 (at least 9) |
| `rg -c 'toHaveLength\(40\)'` in the session-order test | 0 | 1 |
| `rg -c 'launchAndStep\|stepWithEnds'` in the new test | 0 | 7 (at least 1) |
| `git diff $START --stat` for `tests/golden`, `tests/oracles`, `tests/acceptance`, `tests/measure` | 0 | prints nothing |
| `verify`, `snapshot=21f05f16`, first run | 1 | "Tests 3 failed, 20686 passed, 184 skipped": three 180 s timeouts in `tools/oolite-ingest/drift.test.ts`; `elapsed=1053s`; the steps after the unit tests did not run |
| `verify`, `snapshot=21f05f16`, second run | 0 | 626 files and 20,689 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 348 passed; browser subset "34 passed (2.2m)"; `exit=0 elapsed=965s` |

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit.

- Task 1 was written test first: the failing run is in the table.
- Task 2 tests what Task 1 had built, so all of it passed at once. Two temporary mutants of the committed router showed that it can fail, and the file was restored after each: without the `loadMissileBurst` call 8 of 14 cases failed, with the two looks swapped 7 of 14.

## Decisions Made

None - followed the plan as specified.

## Deviations from Plan

None in the code or the tests.

## Issues Encountered

- The first `verify` failed on three timeouts of the content drift test, with no assertion failure. The second run of the same commit passed; there the same three cases took 122, 120 and 99 s of their 180 s. This plan changes no content or ingest file. My reading is load from the parallel work on the test machine; I did not measure that load. The margin of this test is worth watching at the phase gate.

## Known Stubs

None.

## Next Phase Readiness

- "Once only" holds for one explosion layer, not for a whole session. Every system scene has its own layer (`createSystemScene`), so after a jump or a Load into a new scene the first launch asks for the three files again, as every other explosion texture does. The plan's truth says "of a session"; the router calls `loadMissileBurst()` at each launch and leaves the rest to the layer, as the plan's action says.
- The new test reads the mesh `explosionMissileBurst` and its `iCentre` attribute by name.
- A scene double for a test that dispatches the events of a step with the player's laser needs `shots` as well as `explosions`.

## Self-Check: PASSED

The three files exist, both task commits are ancestors of HEAD, and the checks above were run. No stub and no new threat surface.
