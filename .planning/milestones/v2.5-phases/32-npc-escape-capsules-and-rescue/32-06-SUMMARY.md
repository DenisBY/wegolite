---
phase: 32-npc-escape-capsules-and-rescue
plan: 06
subsystem: simulation
tags: [priority-ai, shuttle-tree, escape-capsule, oracle-fixtures, reach-manifest, landing, fidelity]

requires:
  - phase: 32-04
    provides: src/sim/world/capsule.ts (ESCAPE_CAPSULE_KEY, isEscapeCapsule, spawnCapsule) and the capsule model in the debris content
  - phase: 32-05
    provides: the base of wave 4 (no code of 32-05 is used)
provides:
  - the shuttle tree (SHUTTLE_TREE_ID, shuttleStart, shuttleCommsRole) with TREE_CONSTANTS.shuttle and configurationSelectShuttleDestination
  - createShuttleAi(dueTick) in src/sim/ai/priority.ts, behind a createShuttleAi( rule of tests/guards/priority-ai-unspawned.test.ts
  - BodyView.escapeCapsule, the AI zone's capsule fact (set in view-impl.ts with isEscapeCapsule)
  - CUT_FLAGS empty (allowPlanetaryLanding is set by the shuttle tree)
  - AI_ROLE_FILES.shuttle with the pinned hash of oolite-shuttleAI.js; all 153 older fixtures re-recorded (header script list only); eight shuttle/* oracle fixtures; the reach manifest with a shuttle role
  - tests/sim/ai/priority/shuttle.replay.test.ts and tests/sim/ai/priority/shuttle.test.ts (dock and land journeys through stepSim)
  - approachingPlanetSurface no longer posted; its reach label has no producer; FIDELITY E-273 and the PROJECT.md landing row corrected
  - todo 2026-12-16-approaching-planet-surface-event completed; todo 2026-12-19-population-shuttles-shuttle-tree created
affects: [32-07, 32-08, 32-09, 32-10, 32-11, 32-14, priority-ai, departure-stand-in]

actuals:
  tokens: 2869920 # chars/4 over the whole realized diff; 210383 without tests/oracles/ai/fixtures (153 re-recorded files, 8 new, the manifest)
  tasks: 3
  commits: 3

plan_head_before: d0dce1d5894a6ca3e959900b5f79056f81ca69f6
plan_head_after: d05d522819293ceee8694c25e145a95b00934213

tech-stack:
  added: []
  patterns:
    - "The AI zone reads a world fact through an optional BodyView member set by one helper in view-impl.ts; the replay's fake view sets the same member from the recorded facts"
    - "A new AI factory gets its own spawn-site rule in the priority-ai guard, with a non-vacuity case and a synthetic violation"
    - "Removing an event's producer: change the seed in ai-reach.ts, drop the committed manifest entry, regenerate over the pinned tree"

key-files:
  created:
    - tests/sim/ai/priority/shuttle.test.ts
    - tests/sim/ai/priority/shuttle.replay.test.ts
    - tests/oracles/ai/fixtures/shuttle/ (8 fixtures)
    - .planning/todos/pending/2026-12-19-population-shuttles-shuttle-tree.md
  modified:
    - src/sim/ai/priority/trees.ts
    - src/sim/ai/priority/configurations.ts
    - src/sim/ai/priority/flags.ts
    - src/sim/ai/priority/responses.ts
    - src/sim/ai/priority.ts
    - src/sim/ai/types.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/departure.ts
    - src/sim/world/step.ts
    - tools/ai-harness/ai-record.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/schema.ts
    - tests/oracles/ai/ai.self.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/guards/priority-ai-unspawned.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/trees.replay.test.ts
    - tests/sim/ai/priority/configurations.replay.test.ts
    - tests/sim/ai/priority/responses.property.test.ts
    - tests/sim/npc/land.test.ts
    - tests/sim/world/view.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "The shuttle start passes the literal tree id to setPriorities, as tests/guards/odometer-readers.test.ts rule (c) requires"
  - "The near-surface watch of stepDepartures (nearSurfaceShips, the nearSurface hook) is removed with the event: nothing else read it"
  - "The capsule's docking journey starts on the dock's side of the station: from behind the station the stand-in dock flies a ship through the hull (deferred-items.md item 2, pre-existing)"
  - "No CHANGELOG entry: no caller builds a shuttle AI yet (plans 32-07, 32-08, 32-11), and the stopped event had no measured effect on play"
  - "The landed reason of retireShip is not observable, so the landing test asserts the removal under the planet's surface with no shipDestroyed and no shipHit, which only the landing gives"

patterns-established:
  - "Replay helper shuttleTreeOf(ship): a ship whose recorded role is shuttle flies the shuttle tree"

requirements-completed: [AI-17]

coverage:
  - id: D1
    description: "The shuttle tree replays all eight of Oolite's recorded shuttle scenarios think by think, with no divergence, no residual and no think left out"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/shuttle.replay.test.ts#every shuttle fixture replays whole"
        status: pass
    human_judgment: false
  - id: D2
    description: "A capsule with the shuttle AI selects the main station, approaches it and docks, leaving without a kill, a hit or debris"
    requirement: "AI-17"
    verification:
      - kind: integration
        ref: "tests/sim/ai/priority/shuttle.test.ts#a capsule with the shuttle AI near the main station"
        status: pass
    human_judgment: false
  - id: D3
    description: "A capsule bound for the planet approaches, lands through behaviourLandOnPlanet and leaves as landed; a capsule bound for the station that drifts into the near-surface zone does not land"
    requirement: "AI-17"
    verification:
      - kind: integration
        ref: "tests/sim/ai/priority/shuttle.test.ts#a capsule with the shuttle AI near the planet"
        status: pass
    human_judgment: false
  - id: D4
    description: "The AI zone knows a capsule by BodyView.escapeCapsule, set for a live capsule only"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts (the capsule fact cases)"
        status: pass
    human_judgment: false
  - id: D5
    description: "createShuttleAi is callable only from files the priority-ai guard lists"
    verification:
      - kind: unit
        ref: "tests/guards/priority-ai-unspawned.test.ts (the createShuttleAi rule, its non-vacuity and synthetic cases)"
        status: pass
    human_judgment: false
  - id: D6
    description: "No AI event is posted when a ship nears a stellar surface, and the reach manifest names no producer for it"
    verification:
      - kind: unit
        ref: "tests/sim/npc/land.test.ts#approachingPlanetSurface (plan 32-06)"
        status: pass
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts#D-18: every event names its real producer"
        status: pass
    human_judgment: false
  - id: D7
    description: "The full suite and the three by-hand acceptance runs pass on the remote at the last task commit"
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test; npm run test:acceptance; test:acceptance:collisions; test:acceptance:traffic (snapshot d05d5228)"
        status: pass
    human_judgment: false

duration: 141min
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 06: The shuttle tree of the escape capsule Summary

**Oolite's `oolite-shuttleAI.js` ported as the `shuttle` priority tree: a capsule picks the station or the planet with one draw, docks or lands and leaves; the tree replays eight Oolite recordings, and the surface event Oolite never delivers is no longer posted.**

## Performance

- **Duration:** 141 min (about an hour of it the remote suite and the three acceptance runs)
- **Started:** 2026-12-20T14:28:39Z
- **Completed:** 2026-12-20T16:49:00Z
- **Tasks:** 3
- **Files modified:** 27 outside `tests/oracles/ai/fixtures`, 162 inside it (153 re-recorded, 8 new, the manifest)

## Accomplishments

- **The tree.** `SHUTTLE_LIST` follows `oolite-shuttleAI.js:48-99` entry by entry; `shuttleStart` runs the constructor preamble, leaves the player's role unknown and sets the comms role `escapepod` for a capsule, `shuttle` for any other ship (`:37-44`). `TREE_CONSTANTS.shuttle` holds the two flags (`sendsDistressCalls`, `allowPlanetaryLanding`) and the friendly role `oolite-pirate-victim`. `configurationSelectShuttleDestination` is `oolite-priorityai.js:4269-4317`: the planet and the friendly stations slower than a fifth of the ship's top speed, more than 10 km beyond the body's radius away, one draw among those within five main-planet radii (the far ones when none is near).
- **The capsule fact.** `BodyView.escapeCapsule` is set by `capsuleFact` in `view-impl.ts` with `isEscapeCapsule`, so the AI zone neither imports `world/capsule.js` nor spells the key.
- **The factory and its guard.** `createShuttleAi(dueTick)`; the guard's third rule allows it only in `src/sim/ai/priority.ts` and names plans 32-07, 32-08 and 32-11 as the callers to come.
- **The oracle.** The shuttle script is pinned (`AI_ROLE_FILES.shuttle`, sha256 `5879c17e…bb86000`). Eight scenarios are recorded for a capsule: `select-station`, `select-planet`, `select-near-edge`, `no-destination`, `dock-near-station`, `land-near-planet`, `flee-combat` (with `shipBeingAttacked` from an attacker) and `hostile-station`; every probe reports no missing engine read. The replay needed no change to the tree or the configuration.
- **The journeys.** On the Lave twin with no traffic, a capsule 30 km from the station docks (epoch 1) or lands on the planet (epoch 2), with only `entityRemoved`.
- **The surface event.** `stepLandings` posts no `approachingPlanetSurface`; the near-surface watch is gone; the handler and its table entry stay, unreached, as in Oolite. E-273 and the PROJECT.md landing row say so.

## Task Commits

1. **Task 1 (tracer): the shuttle tree, the capsule fact, the factory and its guard, the pinned script and the regenerated manifest** - `050be7d9` (feat). Tracer gate: the task's verify re-run after the commit, exit 0.
2. **Task 2: the seven other shuttle scenarios and the replay** - `503e24da` (test)
3. **Task 3: the surface event stopped, the landing journey, E-273, the two todos** - `d05d5228` (fix)

## Measured facts the plan asked for

- **Header re-record (Task 1):** old fixtures 153; missing now 0; header script list changed in 153 (11 entries before, 12 after); differences outside `header.scripts` 0. A recorder run at the base reproduced the committed fixtures byte for byte before the change.
- **Reach manifest:** trader 124, escort 105, pirate 131, pirateFighter 120, pirateFreighter 139, pirateInterceptor 122, police 128, hunter 122, defence 95, **shuttle 91**, station 49; union 231 (was 230); draw sites 29 reachable of 36. The shuttle role's 91 functions: 80 port, 10 cut, 1 unreached.
- **The one function only the shuttle script adds to the union:** `configurationSelectShuttleDestination` (status `port`, `oolite-priorityai.js:4269-4317`).
- **The new draw site:** key `Resources/Scripts/oolite-priorityai.js:4305:50` (function `configurationSelectShuttleDestination`, roles `["shuttle"]`). `shuttle/select-station` holds a `draw` entry with that site (checked in the test container).
- **The near-edge scenario (R2-23):** the capsule is 4.5 planet radii from the planet (near) and more than 5 from the station (far); the candidate order is planet (0), station (1); the recorded draw at `:4305` is 0.75. With the near list it takes the planet (one candidate); with `4 *` instead of `5 *` both are far and `floor(0.75 x 2) = 1` takes the station.
- **Twin facts used by the journeys:** Lave's planet radius 41,160 m, station radius 779 m, station 82,273 m from the planet's centre. 30 km from the station toward the planet both bodies are on the near list, so the draw decides: epochs 1, 3, 5 and 6 take the station, epochs 2 and 4 the planet. The dock journey ends after about 87,000 to 99,000 ticks, the landing at tick 54,664 (LAND_ON_PLANET from tick 53,130).
- **Hashes:** no pinned hash or golden moved in any task (`tests/golden`, `tests/sim`, the remote full suite). No re-pin was made.

## Guard mutations run

| Mutation | Result |
|----------|--------|
| `shuttleCommsRole` always `escapepod` | "should give a ship that is no capsule the comms role shuttle" fails |
| the guard's `createShuttleAi(` scan neutralised | the non-vacuity and the synthetic cases fail |
| `SHUTTLE_NEAR_RADII` 5 to 4 | `shuttle/select-near-edge` diverges at tick 61 (`oolite_selectedStation: 100 != null`) |
| the replay view's `escapeCapsule` removed | all eight comms-role cases fail |
| seed owner changed, committed manifest entry left | the producer guard fails ("names src/sim/world/departure.ts but nothing produces it") |
| the event still posted (base `departure.ts` and `step.ts`) | the two `land.test.ts` cases and the drift-into-the-zone case fail (the capsule lands) |
| the `LAND_ON_PLANET` retire removed | the landing journey fails (never removed) |

## Verification

- Task verifies (local, pinned tree mounted): Task 1 90 files, 3,062 tests; Task 2 90 files, 2,950 tests; Task 3 366 files, 11,963 tests (11,961 passed, 1 skipped, 1 failed and fixed before the commit, deviation 4), then `tests/guards tests/contract` 58 files, 783 tests. Lint and typecheck exit 0 for each.
- Remote, snapshot `d05d5228`: `run --rm test` exit 0 on the second run (578 files passed, 1 skipped; 19,309 tests passed, 184 skipped). The first run had one failure, `tests/sim/world/population/repop-station.test.ts` "should put a pack in one group…", a 15 s timeout at 18.5 s while the machine was loaded; the file alone ran that case in 1.8 s on the same snapshot, and the rerun of the whole suite was green.
- `npm run test:acceptance`: exit 0, 21 tests, 20 epochs.
- `npm run test:acceptance:collisions`: exit 0, 21 tests, 20 epochs.
- `npm run test:acceptance:traffic`: exit 0, 21 tests, 20 seeds, 2,265 s; violations R1 to R8 and `player` all 0.
- Preservation gate: no change under `package.json`, `package-lock.json`, `src/sim/world/population`, `src/app`, `src/render`, `tests/acceptance` since `d0dce1d5`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The configuration registry pin needed the new name**
- **Found during:** Task 1
- **Issue:** `tests/sim/ai/priority/configurations.replay.test.ts` pins the registry's names and is not in the plan's file list.
- **Fix:** added `configurationSelectShuttleDestination` to `CONFIGURATION_NAMES` and to `UNREACHED` with its reason (only the shuttle tree runs it; replayed by `shuttle.replay.test.ts`).
- **Commit:** `050be7d9`

**2. [Rule 1 - Bug] `setPriorities` must take the literal tree id**
- **Found during:** Task 1
- **Issue:** `setPriorities(ctx, SHUTTLE_TREE_ID)` failed rule (c) of `tests/guards/odometer-readers.test.ts`.
- **Fix:** `setPriorities(ctx, "shuttle")`.
- **Commit:** `050be7d9`

**3. [Rule 1 - Bug] The first no-landing case did not tell the old behaviour from the new**
- **Found during:** Task 3
- **Issue:** a capsule moved into the zone between ticks got no event under the old code either (the watch read "before" from the same position), so the case passed with the event still posted.
- **Fix:** the capsule now starts 505 m up and drifts down at 50 m/s, entering the zone inside a tick; the case fails on the base code.
- **Commit:** `d05d5228`

**4. [Rule 1 - Bug] FIDELITY line references moved with the code**
- **Found during:** Task 3 (`tests/contract/fidelity.test.ts`: `departure.ts:1659` past the file's end)
- **Issue:** `departure.ts` lost 51 lines; Task 1 had also moved rows of `configurations.ts`, `view-impl.ts` and `responses.ts` without failing the contract, which checks only that a line exists.
- **Fix:** every FIDELITY reference to a file this plan changed was mapped from the base to the new line (21 references in 5 files).
- **Commit:** `d05d5228`

**5. [Rule 2 - Missing] The PROJECT.md landing row described the posted event**
- **Found during:** Task 3
- **Fix:** a dated amendment on the row "NPC landing stand-in (Phase 23, D-03)". Not in the plan's file list.
- **Commit:** `d05d5228`

### Plan details that differed

- The plan's pinned-tree mount `/tmp/oolite-7437f22` does not exist; the runs mounted a copy of the pin under the session scratch directory.
- The plan cites `oolite-shuttleAI.js:36` and `oolite-priorityai.js:2183`; the lines at the pin are `:37` and `:2184`.
- `tests/sim/ai/priority/handlers.test.ts` needed no change: it pins the handler table, which stays. `tests/golden` needed none either.
- `src/sim/world/step.ts` and `src/sim/ai/types.ts` changed with the event (the removed hook, a doc line); neither is in the plan's file list.

## Deferred Issues

- `deferred-items.md` item 2 (pre-existing, not fixed): a ship that starts behind the main station is flown through the hull by the stand-in dock and dies in the collision (measured for a capsule: tick 74,928, 629 m from the centre).

## Requirements

AI-17 is not marked complete: `requirements.ready-ids` reports it blocked by sibling plans of the phase.

## Skills read

- `.claude/skills/typescript-best-practices/SKILL.md`
- `.claude/skills/principle-type-system-discipline/SKILL.md`
- `.claude/skills/principle-boundary-discipline/SKILL.md`
- `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`
- `.claude/skills/render-skills-pointer/SKILL.md`
- the `vitest` skill (Skill tool)
- GSD references: `execute-plan.md`, `summary.compact.md`, `checkpoints.md`, `worktree-path-safety.md`, `executor-examples.md`

## Self-Check: PASSED

The created files and the fixtures directory (8 files) exist; commits `050be7d9`, `503e24da` and `d05d5228` are ancestors of HEAD; STATE.md and ROADMAP.md are unchanged since the base.
