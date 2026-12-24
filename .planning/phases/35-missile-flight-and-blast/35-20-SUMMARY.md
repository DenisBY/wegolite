---
phase: 35-missile-flight-and-blast
plan: 20
subsystem: simulation
status: complete
tags: [missile, laser, kill, wreckage, explosion-push, events]

requires:
  - phase: 35-missile-flight-and-blast (35-02)
    provides: the launch drain, isCraftKind and the missile scenes
  - phase: 35-missile-flight-and-blast (35-05)
    provides: a ledger that takes damage on a missile, byOwner and the victim facts of a missile
provides:
  - "A laser hits a missile in its line as it hits a ship"
  - "killShip ends a missile (endMissile): one missileDestroyed, the notice to a killing NPC, wreckage and push, all from the missile's pose at that moment"
  - "The event kind missileDestroyed { position, forward }; missileDetonated.forward"
  - "An explosion pushes a missile by its hull mass"
  - "placeMissile(scene, pose, request) in tests/helpers/missile-scenario.ts"
affects: [35-07, 35-10, 35-11, 35-12, 35-13, 35-21]

estimate:
  tokens: 80000
  tasks: 2
actuals:
  tokens: 9681
  tasks: 2
  commits: 2
plan_head_before: a5f4dbfc8c0050f08a2bcb9157c0ee1fe2c9a69c
plan_head_after: 63f31cd980c7716be525bd8d736c7a1be8ae8dba

tech-stack:
  added: []
  patterns:
    - "A missile's end is its own branch of the one kill path, not a second path"

key-files:
  created:
    - tests/sim/world/missile-killed.test.ts
  modified:
    - src/sim/combat/step.ts
    - src/sim/events.ts
    - src/sim/world/debris.ts
    - src/sim/world/kill.ts
    - tests/app/session-order.test.ts
    - tests/helpers/missile-scenario.ts
    - tests/sim/world/kill.test.ts
    - tests/sim/world/step.test.ts

key-decisions:
  - "placeMissile takes the launch request as a third argument, so a test names launcher and target itself."

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "A laser shoots a missile down with one missileDestroyed; somebody else's missile counts as the player's kill and pays nothing, his own counts for nobody; a killing NPC hears of it; no offence"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-killed.test.ts, a laser shoots a missile down"
        status: pass
    human_judgment: false
  - id: D2
    description: "The planet and the sun end a missile without a blast and without a kill"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-killed.test.ts, a missile meets a body"
        status: pass
    human_judgment: false
  - id: D3
    description: "Wreckage between 0.5 and 0.9 pieces on average over 400 ends per type, never a pod or a plate"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/sim/world/kill.test.ts, the wreckage of a missile"
        status: pass
    human_judgment: false
  - id: D4
    description: "Event, wreckage and push share one origin, and an explosion pushes a missile by its own mass"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-killed.test.ts, the wreckage and the push of a missile"
        status: pass
    human_judgment: false
  - id: D5
    description: "Without a missile nothing moves (D-10)"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "full Vitest suite on test-machine, snapshot 63f31cd9; git diff on tests/golden, tests/oracles, tests/acceptance and tests/measure is empty"
        status: pass
    human_judgment: false

duration: 26min
completed: 2026-12-24
---

# Phase 35 Plan 20: A missile dies like every other body Summary

**A laser, the planet and the sun end a missile through the one ledger and `killShip`, with one `missileDestroyed` (position and nose), Oolite's wreckage draws and the ordinary explosion push**

## Performance

- **Duration:** about 26 min, 12 of them the full suite on the test machine
- **Completed:** 2026-12-24
- **Tasks:** 2
- **Files:** 9 (1 new)
- **`$START`:** `a5f4dbfc8c0050f08a2bcb9157c0ee1fe2c9a69c`

## Accomplishments

- The laser's candidates take a missile through `isCraftKind`. One pulse kills it.
- `killShip` has a branch for a missile, `endMissile`. It posts one `missileDestroyed` with copies of position and nose and no id, tells a killing NPC as for a ship, and calls `releaseDebris` with an empty hold.
- Credit needed no code, as the plan says: the class and bounty of a missile already give one kill and no money, and `byOwner` already keeps the owner's own missile out of the settlement.
- `blastFrom` pushes a missile by its hull mass.

## Task Commits

1. **Task 1: a laser, the planet and the sun destroy a missile** - `4f2b93e8` (feat)
2. **Task 2: wreckage, and the push on and from a missile** - `63f31cd9` (feat)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>`: 9 files, typecheck | 0 | 9 files, 463 tests passed; typecheck clean |
| Task 1: all guards with its other test files; lint | 0 | 56 files, 1,131 tests passed; "All matched files use Prettier code style!" |
| Task 2 `<automated>` with all guards; lint; typecheck | 0 | 67 files, 1,155 tests passed; "All matched files use Prettier code style!"; typecheck clean |
| Full Vitest suite, `snapshot=63f31cd9` | 0 | 621 files and 20,534 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 1 file, 348 tests passed; `exit=0 elapsed=738s` |
| `git diff $START -- tests/golden tests/oracles tests/acceptance tests/measure` | 0 | prints nothing |

After Task 1's test run, prettier re-wrapped its new test file; lint ran again on the result, the tests ran again with Task 2.

Acceptance criteria, all met: `isCraftKind(` once in `combat/step.ts` and once in `debris.ts`; `missileDestroyed` in `events.ts`; `kind: "missileDestroyed"` once in `kill.ts`; every case of Task 1 steps a full world; the wreckage test asserts 400 ends per missile type.

Not run here: the 20-seed run (plan 35-07 has it) and the collisions run (plan 35-21 has it), which AGENTS.md asks for after changes under `src/sim/combat/**` and `src/sim/world/**`. No browser test was run.

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit. Both tasks were written test first.

- Task 1: 6 of 8 cases failed first, all because no `missileDestroyed` came.
- Task 2: 6 cases failed first (no wreckage, no push). The case without a hull row passed at once: it guards against a throw.
- Five mutants after the commits, each caught: nose reversed, position aliased, killer not told, the player's own missile settled as a kill, a missile left out of the push.

## Claims checked against Oolite

- Hunter is nil for the owner (`ShipEntity.m:11454-11465`), `counts_as_kill` defaults to yes (`:1527-1530`) and the missile entries do not set it, and they have no bounty: one kill, no money.
- A hit on a missile is no offence: `broadcastHitByLaserFrom:` (`:12279-12305`) lists the active classes, and `CLASS_MISSILE` is not among them. The test puts a police ship nearby; it hears nothing for a missile and `offenceCommittedNearby` for a clean ship.
- Wreckage: with the compiled masses the draws give 0.739 pieces for the standard missile and 0.777 for the hardened one, and never a plate.

## Deviations from Plan

1. `placeMissile(scene, pose, request)` has a third parameter, the launch request: the drain needs a launcher and a target. It also clears the rest of the launch's drift and sets the desired speed to the pose's speed, so that the pose alone decides the flight.
2. The offence case is an addition, asked for by the coordinator.
3. The wreckage cases stand in `kill.test.ts`, the push cases in `missile-killed.test.ts`.

## Known Stubs

None. `missileDestroyed` has no route in the app until plan 35-11, and `missileDetonated` no producer until plan 35-07, as planned.

## Next Phase Readiness

- **35-07:** `endMissile` in `kill.ts` is the place for `missileDetonated`; it reads the entity's present pose, so a restored pose reaches event, wreckage and push together. Its doc comment says that it deals no blast and posts `missileDestroyed`; adapt it.
- **35-07, 35-10, 35-13, 35-21:** put a missile off the line of its launcher when a test shoots along its nose from behind: a missile set down straight ahead of the launcher hides behind it, and the beam hits the launcher.
- `FIDELITY.md` was not touched. The two lines of `kill.ts` that it cites for `notifyKill` (146) and `killShip` (194) still point at them.

## Self-Check: PASSED

The new file exists, both commits are ancestors of HEAD, and the gates above were run.
