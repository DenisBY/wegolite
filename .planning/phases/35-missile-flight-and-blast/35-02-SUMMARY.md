---
phase: 35-missile-flight-and-blast
plan: 02
subsystem: simulation
status: complete
tags: [missile, launch, world-step, priority-ai, drift, tripwire]

requires:
  - phase: 34-snapshot-v7-save-v8-and-content
    provides: the missile catalogue, the tree id, the packed AI key, the launch positions of the NPC records and the v2.6 seam guard
provides:
  - "requestMissileLaunch, releaseMissiles and missileLaunchPose: a requested missile leaves through one drain of stepWorld and flies"
  - "MissileFacts, WarheadTable and warheadFor, handed in through StepOptions.warheads and NpcStepFacts.warheads"
  - "createMissileAi, isCraftKind, an exported clearOfBox and NpcFlightStats.missileLaunchPosition"
  - "tests/helpers/missile-scenario.ts: missileWorld, missileWarheads, launchAndStep, missilesOf, stepMissiles"
affects: [35-04, 35-05, 35-06, 35-07, 35-08, 35-09, 35-13, 35-17, 35-20, phase-36, phase-38]

estimate:
  tokens: 105000
  tasks: 2
actuals:
  tokens: 19895
  tasks: 2
  commits: 3
plan_head_before: d9877bea1e1e7eadcf88eabe16eae34794c82d4d
plan_head_after: 07a44cfd473594925018f9fd7dc83be4b7885fff

tech-stack:
  added: []
  patterns:
    - "A transient launch queue on World, served and emptied once per step and refused by snapshotWorld, as the fire queue is"
    - "A missing warhead row refuses the launch; there are no default facts"

key-files:
  created:
    - src/sim/world/warheads.ts
    - src/sim/world/missile-launch.ts
    - tests/helpers/missile-scenario.ts
    - tests/sim/world/missile-launch.test.ts
  modified:
    - src/sim/ai/priority.ts
    - src/sim/flight/step.ts
    - src/sim/npc/escort.ts
    - src/sim/npc/stats.ts
    - src/sim/sim.ts
    - src/sim/world/drift.ts
    - src/sim/world/eject.ts
    - src/sim/world/entity.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/step.ts
    - src/sim/world/world.ts
    - tests/guards/priority-ai-unspawned.test.ts
    - tests/guards/v26-seams-tripwire.test.ts
    - tests/sim/npc/escort-refresh.test.ts

key-decisions:
  - "The role of a launched missile is `missile` for both types; it is our word, not Oolite's primary role, which is the equipment key. The spec key tells the types apart."
  - "clearOfBox takes a point, a box and a radius, so the pod's eject and the missile's launch share one push."

requirements-completed: [AI-06]

coverage:
  - id: D1
    description: "A requested missile of either type leaves the player or an NPC through the drain of the step with Oolite's speed, drift, owner and target, and flies"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-launch.test.ts (whole steps through stepSim)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The launch point is Oolite's for every compiled hull and clear of the launcher's box"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/sim/world/missile-launch.test.ts, the launch pose"
        status: pass
    human_judgment: false
  - id: D3
    description: "A launcher that leads escorts never writes its own missile's destination"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/npc/escort-refresh.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Worlds without a missile hash as before; no golden, twin hash or frozen run moved"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "full Vitest suite on test-machine, snapshot 07a44cfd; git diff on tests/golden, tests/oracles, tests/acceptance and tests/measure is empty"
        status: pass
    human_judgment: false

duration: 39min
completed: 2026-12-24
---

# Phase 35 Plan 02: Missile launch Summary

**A requested missile leaves the player or an NPC through one drain of the world step, at Oolite's launch point, with 150 m/s and a drift of the launcher's speed plus 250 m/s, and flies straight under its own thrust**

## Performance

- **Duration:** about 39 min, a good part of it waiting for lint and for the test machine
- **Completed:** 2026-12-24
- **Tasks:** 2
- **Files:** 18 (4 new)
- **`$START`:** `d9877bea1e1e7eadcf88eabe16eae34794c82d4d`

## Accomplishments

- `requestMissileLaunch` queues ids and a type; `stepWorld` serves and empties the queue once, right after the station launches. An unknown launcher or target, a type without a warhead row and a full store spawn nothing and do not throw. An open queue refuses a snapshot.
- Both types are really spawned through the drain, with an energy recharge rate of 0. The missile's drift is braked with 1250 m/s2 and is gone after 60 ticks, at more than 700 m/s.
- `missileLaunchPose` takes the hull's own launch position or Oolite's default and pushes it out of the box. The player's Cobra gives (0, -26.73, -42.25) in Oolite's axes; all 31 compiled hulls start clear.
- `refreshEscorts` takes ships only, so a launcher with escorts leaves its missile's destination alone.
- Three guard rules of the v2.6 tripwire were narrowed by name, none was deleted, and the priority AI guard got a rule for `createMissileAi`.

## Task Commits

1. **Task 1: end-to-end launch (tracer)** - `d748fbc0` (feat)
2. **Task 2: Oolite's launch point; a missile is nobody's escort** - `3b746302` (feat)
3. **Task 2, a further case: the launcher's own load is left alone** - `07a44cfd` (test)

## Verification

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1 `<automated>` (8 files, then typecheck); run again as the tracer gate | 0 | 8 files, 989 tests passed; typecheck clean |
| Task 2 `<automated>` (8 files, lint, typecheck) | 0 | 8 files, 259 tests passed; "All matched files use Prettier code style!"; typecheck clean |
| `missile-launch.test.ts` after the last commit's case, with eslint and prettier on the file, and typecheck | 0 | 28 tests passed |
| Full Vitest suite on test-machine, `snapshot 07a44cfd` | 0 | 613 files and 20,269 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 1 file, 348 tests passed; `exit=0 elapsed=709s` |

After the lint run of Task 2 had started, one comment in `src/sim/world/eject.ts` was re-wrapped; prettier and eslint were run again on that file and exit 0. No other code changed after it except the test of the last commit.

Acceptance criteria, all met: one `releaseMissiles(` in `step.ts`; five lines with `missileLaunches` in `world.ts` and `snapshot.ts`; one `export function createMissileAi`; `energyRechargeRate` in both new modules; one `export function clearOfBox`; five lines with `missileLaunchPosition` in `stats.ts`; no line of the guard joins the launch position with Phase 38; `kind !== "ship"` in `escort.ts`. `git diff $START` is empty for `src/sim/world/limits.ts`, `tests/guards/npc-missiles-tripwire.test.ts`, `tests/golden`, `tests/oracles`, `tests/acceptance` and `tests/measure`.

Not run, because the plan does not ask for it: the 20-seed, collisions and traffic runs (plans 35-07, 35-21 and 35-16 own them) and the browser tests.

## TDD Gate Compliance

The plan is `type: execute` with two `tdd="true"` tasks, and it wants the suite green at every commit. So each task was written test first and seen to fail, but test and code went into one commit and there is no separate red commit.

- Task 1, against a drain that only emptied the queue: 12 cases failed, all because no missile was spawned.
- Task 2, against Task 1's simple pose: 9 cases failed on assertions, for example "expected { x: -300, y: +0, …(1) } to deeply equal { x: 7, y: 8, z: 9 }" for the missile's destination and "anaconda: expected false to be true" for the clear start.

The case of commit `07a44cfd` was added afterwards and passed at once.

## Decisions Made

- **The role (for Phase 38).** A launched missile has the role `missile`. In Oolite its primary role is the equipment key (`Universe.m:3636`, `ShipEntity.m:10599-10611`), which `ROLE_PATTERN` refuses because it admits lower case only. Phase 38 must not look for an equipment key in the role: use the spec key, through `warheadFor(table, entity.specKey)`.
- `missileLaunchPose` takes a `MissileLauncher` (spec key, position, orientation, radius); for the player the drain fills in the spec key of the player's hull record.

## Deviations from Plan

None in behaviour. Two small additions: the helper also exports `stepMissiles` (steps a scene and collects its events), and the guard's "tree holds what the guard reads" cases also check the three new homes.

## Issues Encountered

- Some Oolite line numbers in the first draft of the comments were a few lines off; they were checked against the Oolite checkout and corrected before the commit.

## Known Stubs

None. Until plan 35-09 the missile's tree has no start and no list, so its thinks do nothing and it flies straight. That is this plan's design.

## Next Phase Readiness

- **35-17, a station as target.** The drain finds a target in the entity store or in the player. The main station is a static record whose position is in the layout, and `releaseMissiles(world, player, npc, tick, events)` receives no layout. A launch at the station spawns nothing today, while 35-17's behaviour block expects the station to be a possible target. That plan has to hand the drain the layout or the step's view.
- **35-17, refusals.** The mode of the player (docked, dead, escape pod), the target rules, the 25,600 m range and the order by launcher are not checked yet.
- **35-06.** The helper holds the two missiles' bounding boxes as literals. I compared them with the vendored `.dat` files, and they equal the numbers in 35-06's plan.
- No file under `src/` calls `requestMissileLaunch`, so no missile exists in ordinary play.

## Self-Check: PASSED

The four new files exist, the three commits are ancestors of HEAD, and the plan's gates above were run.
