---
phase: 35-missile-flight-and-blast
plan: 07
subsystem: simulation
status: complete
tags: [missile, detonation, tick-order, damage-ledger, kill, events, determinism]

requires:
  - phase: 35-missile-flight-and-blast (35-02)
    provides: the launch drain, World.missileLaunches and the missile scenes
  - phase: 35-missile-flight-and-blast (35-05)
    provides: missileBlastRecords, MissileEndEntry and LethalHit.detonated
  - phase: 35-missile-flight-and-blast (35-20)
    provides: the missile branch of killShip, missileDestroyed and placeMissile
provides:
  - "The order of the tick for missiles, one numbered list in the header of src/sim/world/missile-ends.ts"
  - "ShipControl.detonate(id) and selfDestruct(id), for the acting missile alone"
  - "World.missileEnds with requestMissileEnd, takeMissileEnds, hasOpenEnd, missilePoseOf and restoreMissilePose"
  - "missileDetonated has its producer: killShip, through its last parameter detonated"
  - "Test helpers stepWithEnds, stepWorldWithEnds and stepWithRegistry"
affects: [35-09, 35-10, 35-11, 35-12, 35-13, 35-14, 35-16]

estimate:
  tokens: 125000
  tasks: 3
actuals:
  tokens: 22066
  tasks: 3
  commits: 3
plan_head_before: ab85a6a462ff86b811abf704237a6a730f667a90
plan_head_after: e6d3262c627a0286f42c503c2bc6d1697d28a3b9

tech-stack:
  added: []
  patterns:
    - "A request made in the world step waits in a transient queue and is carried out once by resolveShots, at a pose kept by value"

key-files:
  created:
    - src/sim/world/missile-ends.ts
    - tests/sim/world/missile-end-queue.test.ts
    - .planning/phases/35-missile-flight-and-blast/round/early-acceptance.lines
  modified:
    - src/sim/combat/step.ts
    - src/sim/events.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/control.ts
    - src/sim/world/kill.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/step.ts
    - src/sim/world/world.ts
    - tests/helpers/missile-scenario.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/world/control.test.ts
    - tests/sim/world/kill.test.ts
    - tests/sim/world/snapshot-codec.test.ts

key-decisions:
  - "A missile without a row in the warhead table that asks to detonate ends without a blast: it posts missileDestroyed, not missileDetonated."

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "A missile asks for one of two ends, once per step, with the pose from before its move; a ship, another actor and a dead missile write nothing"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-end-queue.test.ts, the queue of ends"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts, detonate and selfDestruct"
        status: pass
    human_judgment: false
  - id: D2
    description: "No request outlives its step: the late drains cut it off, a dead player empties both queues, a snapshot refuses an open end"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-end-queue.test.ts, drops a request made after the ledger; a dead player leaves no launch and no end behind"
        status: pass
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts, refuses a missile's end that is not carried out"
        status: pass
    human_judgment: false
  - id: D3
    description: "The blast, the event, the wreckage and the push start from the pose before the move, also when an earlier explosion of the step pushes the missile"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-end-queue.test.ts, a detonation; pushes a ship near it once; a target that dies by the blast and explodes first"
        status: pass
    human_judgment: false
  - id: D4
    description: "Ends run by ascending id after the laser hits; a missile that is shot down, or that a lower id's blast destroys, does not detonate"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-end-queue.test.ts, two missiles that detonate in one step; random ends and shots (200 runs)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every end posts exactly one missileDetonated or missileDestroyed and no shipDestroyed"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-end-queue.test.ts, every end posts one event for the renderer"
        status: pass
    human_judgment: false
  - id: D6
    description: "Without a missile nothing moves (D-10)"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "full Vitest suite and the 20-seed acceptance run on test-machine; round/early-acceptance.lines equals the lines of Phase 34 round2"
        status: pass
    human_judgment: false

duration: 50min
completed: 2026-12-24
---

# Phase 35 Plan 07: The ends of a missile Summary

**A missile's AI asks for a detonation or a quiet end, and `resolveShots` carries it out in the same step from the pose before the move, through the one ledger and `killShip`, with one event per missile**

## Performance

- **Duration:** about 50 min, about 32 of them the queue, the full suite and the 20-seed run on the test machine
- **Completed:** 2026-12-24
- **Tasks:** 3
- **Files:** 18 with the acceptance lines (3 new)
- **`$START`:** `ab85a6a462ff86b811abf704237a6a730f667a90`

## Accomplishments

- `missile-ends.ts` holds the queue, the kept pose and the order of the tick in 12 steps, the one place in the code where it is written.
- `stepWorld` keeps the pose of each missile directly before it is steered, in a map that exists only when there is a missile and is gone when the step returns. Nothing hashed was added.
- A missile whose module faulted ends without a blast in the next step instead of coasting for ever.
- `resolveShots` puts every missile that asked back to its pose, then adds the blast records and one `missileEnd` per missile between the laser hits and the collisions. It puts a missile back once more directly before its kill.
- `killShip` posts `missileDetonated` for a missile that detonated and `missileDestroyed` for every other end.

## Task Commits

1. **Task 1: the queue of ends, the pose before the move and the two control verbs** - `bcc63b9b` (feat)
2. **Task 2: ends become blasts, kills and one event each** - `eb81e10e` (feat)
3. **Task 3: early proof that ordinary play has not moved** - `e6d3262c` (test)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>`, 8 files (first run 1 failed: the test wanted an event that only `stepSim` posts; corrected) | 1 | 1,121 of 1,122 tests passed |
| Task 1 after the correction: `missile-end-queue.test.ts`; `tests/sim/world`, `tests/sim/combat` and `tests/sim/npc` | 0 | 9 tests passed; 223 files, 8,448 tests passed, 2 skipped |
| Task 1: lint; typecheck; all guards | 0 | clean; clean; 50 files, 753 tests passed |
| Task 2 `<automated>`: 10 files; lint; typecheck | 0 | 309 tests passed; clean; clean |
| Task 2: all guards | 0 | 50 files, 753 tests passed |
| Full Vitest suite, `run --rm test`, `snapshot=eb81e10e` | 0 | 622 files and 20,578 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 348 tests passed; `exit=0 elapsed=715s` |
| 20-seed run, `run --rm test npm run test:acceptance`, `snapshot=eb81e10e` | 0 | 21 tests passed; `exit=0 elapsed=108s` |
| `diff -u` of Phase 34 `round2/acceptance.lines` and `round/early-acceptance.lines` | 0 | prints nothing; 21 lines each |
| `sha256sum -c round/phase-start.sha256` | - | exactly `tests/measure/ejection-staging.measure.ts` and `tests/oracles/ai/fixtures/manifest.json` differ, as the plan expects |
| Phase 34 checksum lists | - | goldens: nothing differs; content goldens: `ships.json` and `ships-npc.json`, as in its round 2; fixtures: the manifest of plan 35-17 |
| Hash literals, `comm -23` with Phase 34 `round2/hash-literals.txt` | 0 | prints nothing |
| Task 3: `missile-end-queue.test.ts`; all guards | 0 | 28 tests passed; 753 tests passed |

Acceptance criteria, all met: `missileEnds` 11 times over `world.ts`, `snapshot.ts` and `step.ts`; two verb lines in `control.ts`; `takeMissileEnds(` once in `combat/step.ts`; `kind: "missileDetonated"` once in `kill.ts`; `fc.assert` once in the test; `git diff $START -- src/sim/world/serialize.ts` prints nothing.

Not run here: the collisions run, the traffic run and the ejection run, which AGENTS.md asks for after changes under `src/sim/combat/**` and `src/sim/world/**` (plan 35-21 has the collisions run, as plan 35-20 notes). No browser test was run.

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit.

- Task 1: the test was run first after the code existed, so its red was shown afterwards by taking parts of the code out. Five mutants, each caught: the verbs do nothing, the present pose instead of the kept one, no cut in the late drains, no end for a faulted missile, a helper that swallows the handlers of the scene.
- Task 2: written test first. 14 of the 17 new cases failed for the missing drain. The other three (the laser, the planet, a missile shot down while asking) passed at once, because plan 35-20 already covers those ends.
- Task 2, eight mutants after the code, each caught: no restore in step 8, no restore before the kill, restoring one missile at a time, the end entry before the blast, the shots left out of the list, the queue of a dead player kept, descending ids, the two events swapped.

## Decisions Made

- A detonation without a warhead row is an end without a blast and shows as one (`missileDestroyed`).

## Deviations from Plan

1. **[Plan claim corrected] The push is not read from the Python 60 m away.** An explosion pushes only what lies within 2.5 collision radii of the missile (`ShipEntity.m:8123-8126`, `:7680-7698`; `blastFrom`), which is 26 m to a ship's hull. A Python 60 m away is hurt by the blast and not pushed. The push has its own case for both verbs, with an Adder 15 m away, and is compared in direction and size with Oolite's formula.
2. `src/sim/events.ts` was changed too: two comments said that `missileDetonated` has no producer yet.
3. `tests/sim/ai/priority/handlers.test.ts` was not changed: its fakes of the control are proxies and need no list of verbs.
4. The helper file has two more exports than the plan names, `stepWorldWithEnds` (the world step alone, to look into the queue) and `stepWithRegistry` (the same step with any registry, for the comparison with the real one). `missile-ends.ts` also exports `missilePoseOf` and `restoreMissilePose`.
5. The case without a warhead table is an addition.

## Issues Encountered

- The first remote run waited about 16 minutes for the lock of the test machine behind another job.
- The case of the police scene first expected `legalStatusChanged`, which `stepSim` posts and the helper does not. It now compares the legal status itself and the police ship's radio message.

## Known Stubs

None. No tree calls the two verbs until plan 35-09, and `missileDetonated` has no route in the app until plan 35-11, as planned.

## Next Phase Readiness

- **35-09:** `ctl.detonate(self)` and `ctl.selfDestruct(self)` are ready. The first call of a step wins, whether a handler or the think makes it.
- **35-10, 35-11:** ask for an end with `stepWithEnds(scene, new Map([[missile.id, "detonate"]]), shots)`. A blast reaches 436 m and takes about 3 energy from another missile 260 m away, so a second hit can finish a missile at that distance; use more than 450 m to keep two missiles wholly apart.
- **35-13:** `hasOpenEnd(world, id)` is there for the docking capture. Until that plan a missile with an end is still a collider in step 9.
- **Phase 37:** an E.C.M. pulse must reach the missiles from inside the world step, because a request made in a drain after the ledger is dropped. The comment of `ShipControl.detonate` says so.
- `FIDELITY.md` was not touched. The two lines of `kill.ts` that it cites (146 and 194) still point at `notifyKill` and `killShip`.

## Self-Check: PASSED

The three new files exist, the three commits are ancestors of HEAD, and the checks above were run.
