---
phase: 23-priority-ai-traders-and-pirates
plan: 18
subsystem: sim/world (the launch half of the D3 departure stand-in, the station record)
tags: [world-09, d-04, d-08, d-01, launch, docking, stand-in, snapshot-v5, fast-check, tripwire]
requires:
  - phase: 23-08
    provides: makePriorityAi, isPriorityBuilt, the engine-side launchEndTick/setLaunchEndTick accessors acting before the start
  - phase: 23-11
    provides: the per-think drain and invoke, reused for the launch-end initialisation think
  - phase: 23-17
    provides: departure.ts (DockingPort, dockingInstructionsFor, stepDepartures, the capture), the D-01 records handed over
  - phase: 23-36
    provides: wakeTickAfter and MAX_AI_TICK for the strict launch end tick
provides:
  - "src/sim/world/departure.ts: launchFromStation(world, port, player, init, tick) -> LaunchResult (launched id | wait with retryTick | refused), dockingCorridorIsEmpty(world, port, player, tick), LaunchPlayer, LaunchEndHooks, isLaunching, flyLaunching, LAUNCH_REFUSALS, LAUNCH_DELAY_TICKS, LAUNCH_RETRY_TICKS"
  - "stepDepartures(world, port, hooks): the launch ends (initialisation think, then shipLaunchedFromStation in the same tick) before the docking capture, which now moves the launch block"
  - "StationRecord.launchBlockedUntil (optional uint32 tick, pristine-omit) through world.ts, serialize.ts, snapshot.ts and sanitize.ts"
  - "DockingPort.masses (massFor's fallback for the occupancy test)"
  - "the launching halves of the 6112 proximity exemption (src/sim/npc/proximity.ts) and of the corridor's launching branch (src/sim/combat/collide.ts)"
  - "FIDELITY rows 'NPC launch from the main station (D-04)' and 'NPC docking stand-in (D-01)', excerpts E-264 and E-265"
  - "PROJECT.md Key Decisions rows for D-01, D-04 and the D-08 launch block; the Phase 14 row records the docking-branches reversal"
  - "todo 2026-12-02-player-launch-and-dock-block-npc-launches (resolves_phase 25) and its tripwire"
affects: [23-19, 23-20, 23-28, 23-30, 25, 26]
actuals:
  tokens: 39000 # chars/4 over the realized diff (156016 chars)
  tasks: 3
  commits: 5
plan_head_before: efe282be7fd02c3df66d012f87efa0a12b8e09da
plan_head_after: 53661890676094b30bfb686dadf7f4c9368e27a5
tech-stack:
  added: []
  patterns:
    - "A launch end as an engine-side AI timer: the world step skips the behaviour while it is set and runs the start through the step's own think path when it passes"
    - "Pristine-omit optional record leaf: absent is the default, printed and snapshotted only when present, repaired to absent"
    - "A tripwire whose only allowed occurrence is the definition, with synthetic callers inside and outside the defining file and a vacuity floor"
key-files:
  created:
    - tests/sim/world/launch.test.ts
    - tests/sim/world/station-launch-record.test.ts
    - .planning/todos/pending/2026-12-02-player-launch-and-dock-block-npc-launches.md
  modified:
    - src/sim/world/departure.ts
    - src/sim/world/step.ts
    - src/sim/world/world.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/sanitize.ts
    - src/sim/npc/proximity.ts
    - src/sim/combat/collide.ts
    - FIDELITY.md
    - .planning/PROJECT.md
key-decisions:
  - "A launched ship gets Oolite's launchVel as its drift velocity as well as the launch speed (DockEntity.m:834-838: setSpeed and setVelocity both), braked by its thrust like any drift"
  - "launchFromStation and dockingCorridorIsEmpty take the player's position and mode (LaunchPlayer): the occupancy test weighs the player, which the world does not hold"
  - "The occupancy test weighs the live NPC ships (massFor), the player (not docked, not at red alert) and each standing buoy; wrecks are not weighed (no debris masses in the step), recorded in the launch FIDELITY row"
  - "A launchBlockedUntil outside the uint32 ticks is repaired to absent, its pristine value (plan 21-06's rule for a record leaf)"
  - "The launch end runs in stepDepartures after the final drain, so the ship's move on the end tick is still the launching move; recorded in the launch FIDELITY row"
patterns-established:
  - "World-step hooks: stepDepartures receives the step's think path and drain instead of importing step.ts"
requirements-completed: [WORLD-09, AI-03]
coverage:
  - id: D1
    description: "A ship launched from the slot starts at the dock in the twisted pose at half speed, flies out along the axis with the station's roll, never touches the hull outside the corridor exemption, takes no draw and runs no think before the launch end, then starts and receives shipLaunchedFromStation once, in the same tick; an aggressor set while launching survives the start"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/launch.test.ts#a launch through the world step (D-04, WORLD-09)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/launch.test.ts#launchFromStation"
        status: pass
    human_judgment: false
  - id: D2
    description: "An init with no AI or another module is refused with nothing spawned and the station record unchanged"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/launch.test.ts#should refuse an init with no AI, spawning nothing and leaving the station record alone"
        status: pass
    human_judgment: false
  - id: D3
    description: "dockingCorridorIsEmpty clause by clause (block, mass, 5 km, 2 km, cone, player and red alert), the 2 s retry, the 6 s block on a launch and on a docking capture, and totality over arbitrary inputs"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/launch.test.ts#dockingCorridorIsEmpty"
        status: pass
      - kind: unit
        ref: "tests/sim/world/launch.test.ts#the launch block and the occupancy wait (D-04, D-08)"
        status: pass
    human_judgment: false
  - id: D4
    description: "StationRecord.launchBlockedUntil: pristine-omit in the hash line and the snapshot, round trip of a block before the first launch, widening parser bound to uint32, sanitiser repair to absent; no existing hash moved"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/station-launch-record.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/world/snapshot.test.ts tests/sim/world/hash.test.ts tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "The D-01 and D-04 records (FIDELITY rows with verbatim excerpts, PROJECT.md rows, the Phase 14 amendment) and the player launch-and-dock todo with its tripwire"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (with OOLITE_SRC at the pinned tree)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/launch.test.ts#the player launch-and-dock tripwire (todo 2026-12-02-player-launch-and-dock-block-npc-launches)"
        status: pass
    human_judgment: false
duration: about 115 min (plus about 35 min of remote verify-full)
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 18: The launch half of the WORLD-09 stand-in and the D-01 records Summary

**`launchFromStation` launches a priority ship from the Coriolis slot as `DockEntity.launchShip:` does (dock position, the quarter turn for a twisted slot, half top speed with Oolite's drift velocity, the station's roll), keeps its AI paused until the strict launch end, then runs its initialisation think and only then delivers `shipLaunchedFromStation`; launches wait by Oolite's `dockingCorridorIsEmpty`, and the station remembers its launch block in the new pristine-omit `StationRecord.launchBlockedUntil`.**

## Performance

- **Duration:** about 95 min
- **Started:** 2026-12-02T09:59:01Z
- **Completed:** 2026-12-02T11:55Z
- **Tasks:** 3 of 3
- **Files:** 13 (3 created, 10 modified)

## Accomplishments

- **The launch (D-04).** `launchFromStation(world, port, player, init, tick)`:
  - refuses, with nothing spawned and the station unchanged, a tick outside uint32, a non-ship, an AI that is not priority-built (`ai: null` or another module, round-2 R2-H2), a kind with no usable box, a kind with no launch speed, and every `spawnEntity` refusal;
  - waits (`{ kind: "wait", retryTick }`) while `dockingCorridorIsEmpty` is false;
  - spawns at the dock's position in the port quaternion at the station's angle, turned -pi/2 about the nose for a twisted slot (the player's `launchOrientation` sign), with speed, desired speed and drift velocity `0.5 x maxFlightSpeed` along the launch vector, the station's roll and no pitch;
  - pauses the AI (`nextThinkTick` at the bound, no wake) and stores the launch end `wakeTickAfter(tick, (port_corridor + 2 x depth) / launchSpeed)` through `setLaunchEndTick` (engine side, before the start); `port_corridor` is computed from the dock offset and the hull box as `DockEntity.m:1046-1055` does (0 for the three stations);
  - counts the launch on the station and sets the block to now + 720.
- **The world step.** A launching ship skips `steerShip` (no draw) and flies `flyLaunching` (attitude step, thrust ramp). `stepDepartures(world, port, hooks)` ends launches first: clear the launch end, run `hooks.think` (the step's `invoke` plus the per-think drain, factored into `thinkNow`), post `shipLaunchedFromStation(a = station)` and drain it from its watermark. The docking capture then moves the block 6 s ahead.
- **The occupancy wait.** `dockingCorridorIsEmpty` in Oolite's order: `tick < launchBlockedUntil`; the player-reserved dock (a function returning false); then live NPC ships over 1000 kg (`massFor`), the player unless docked or the station is at red alert, and each standing buoy, inside 5 km of the station, 2 km of the port and the `cos > 0.86` cone (a body at the entrance takes Oolite's `z = 1`, Wegolite's -z). A block sets the launch block to now + 240.
- **The record (D-08).** `StationRecord.launchBlockedUntil?`: `isPristineStation` counts it; `serializeStation` appends `,N` after the marks only when present; the snapshot writes, parses (an optional `integerIn(0, MAX_UINT32)`) and restores it only when present; `sanitizeStation` deletes an out-of-domain value (count 1).
- **Corridor and proximity.** `collide.ts` passes `launching` for an NPC whose AI holds a launch end (`DockEntity.m:718-720`); `proximity.ts` adds the launching half of `ShipEntity.m:6112`.
- **Records.** FIDELITY rows "NPC launch from the main station (D-04)" (E-264, `DockEntity.m:837-849`) and "NPC docking stand-in (D-01)" (E-265, `DockEntity.m:405-416`), both checked verbatim against the pinned tree; PROJECT.md rows "NPC docking stand-in (Phase 23, D-01)", "NPC launch stand-in (Phase 23, D-04)" and "Station launch block inside snapshot v5 (Phase 23, D-08)"; the Phase 14 steering row records that plan 23-17 reversed the docking-branches cut.
- **Todo and tripwire.** `.planning/todos/pending/2026-12-02-player-launch-and-dock-block-npc-launches.md` (resolves_phase 25); in `launch.test.ts` the only `launchFromStation(` in comment-stripped `src/**` is the definition in `departure.ts` (vacuity floor), and synthetic callers inside `departure.ts` and in another file both fail.

## Task Commits

1. **Task 1: one ship launched from the slot to free flight, its AI started at the launch end (tracer)** - `601c549c` (feat)
2. **Task 2: the launch block on the station record and the occupancy wait** - `e864f861` (test, RED), `c2b9898b` (feat, GREEN)
3. **Task 3: the launch and docking records, the player-side todo and its tripwire** - `4411f4dd` (docs), `53661890` (fix: the dead-mode guard re-pin found by the remote `verify-full`)

## Mutations (acceptance criteria)

- **Order (Task 1):** posting and draining `shipLaunchedFromStation` before `hooks.think` in `endLaunches` fails "should start the AI and only then deliver shipLaunchedFromStation, once, in the same tick" (1 of 12 failed). Restored.
- **End tick (Task 1, R2-H2):** `setLaunchEndTick` made a no-op before the start (`if (!isStarted(ai)) return;`) fails 5 of 12: the axis/roll flight, no think before the end and the start at the end, the event order, no draw while launching, the aggressor kept (the launch never ends). Restored.
- **Block before the first launch (Task 2, R2-M3):** omitting the snapshot's `launchBlockedUntil` while `launched` is 0 fails the round-trip case and the uint32 round-trip property (2 of 11). Restored.

## TDD Gate Compliance (Task 2)

- **RED** `e864f861`: `station-launch-record.test.ts` 11 cases, 5 failed on their planned assertions (pristine rule, hash line `expected 'station:1,0,' to be 'station:1,0,,720'`, the round trip `expected undefined to be 240`, the uint32 round-trip property, the sanitiser repair); `launch.test.ts` failed throughout on the new `launchFromStation` signature and the missing `dockingCorridorIsEmpty`. Classifier on the target ("should round-trip a block set before any launch, with the same hash", rerun alone with `-t` because the full-file TAP carries fast-check's multi-line messages the TAP adapter refuses): `RED_EVIDENCE_OK` (`target_test_failed`). Semantic assessment: the target ran and failed on its planned assertion, the restored `launchBlockedUntil`; no load, syntax or fixture fault (a first RED run had two fixture errors, `fc.integer({ min: 2 ** 32 })` above fast-check's integer range, fixed before the recorded run).
- **GREEN** `c2b9898b`: 37 of 37 in both files; the verify sets pass.
- **REFACTOR:** none.

## Verification

- Local (Docker): typecheck, lint (re-run after the last code change), targeted Vitest:
  - Task 1: `tests/sim/world tests/sim/npc tests/oracles/npc tests/sim/combat tests/guards tests/app/session/tick-parity.test.ts`: 173 files, 6118 passed, 2 skipped.
  - Task 2: `station-launch-record`, `launch`, `snapshot`, `hash`: 4 files, 75 passed, 1 skipped; `tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts`: 8 files, 555 passed (no existing hash moved, no re-pin).
  - Task 3: `tests/contract/fidelity.test.ts` (with `OOLITE_SRC` at the pinned tree: the verbatim case ran and passed) `tests/sim/world tests/sim/ai/priority/conditions-combat.replay.test.ts`: 60 files, 2870 passed, 1 skipped.
- Remote (`~/.claude/scripts/wegolite-remote-run.sh`, each snapshot checked against the worktree HEAD):
  - QUAL-12, the frozen 20-seed acceptance (`run --rm test npm run test:acceptance`), snapshot `4411f4dd`: **21 of 21** passed (89 s), `exit=0`. The only commit after it (`53661890`) changes a guard test, not `src/`.
  - `verify-full`, snapshot `4411f4dd`: `exit=1 elapsed=455s` (1 failed of 13,243 unit tests, the dead-mode guard; deviation 7).
  - `verify-full`, snapshot `53661890`: unit 400 files passed, 1 skipped (13,160 tests passed, 83 skipped); Chromium e2e 182 passed (24.5 min); the fault-seam e2e 2 passed; last line `exit=0 elapsed=1976s snapshot=53661890`.
- No hash, snapshot or golden moved; no twin-hash re-pin.

## Files Created/Modified

- `src/sim/world/departure.ts` - the launch half, the occupancy test, the launch-end hooks, the capture's block write.
- `src/sim/world/step.ts` - the launching flight branch, `thinkNow`, the hooks passed to `stepDepartures`.
- `src/sim/world/world.ts`, `serialize.ts`, `snapshot.ts`, `sanitize.ts` - `StationRecord.launchBlockedUntil`.
- `src/sim/npc/proximity.ts`, `src/sim/combat/collide.ts` - the launching halves of the station exemptions.
- `tests/sim/world/launch.test.ts`, `tests/sim/world/station-launch-record.test.ts` - the scenarios, properties and the tripwire.
- `FIDELITY.md`, `.planning/PROJECT.md`, the todo - the records.

## Decisions Made

See `key-decisions`. No CHANGELOG entry: nothing launches an NPC in ordinary play until Phases 25 and 26, so no change is user-visible yet.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Signatures adapted to plan 23-17's code**
- **Found during:** Tasks 1 and 2
- **Issue:** the plan's `launchFromStation(world, layout, init, tick)` and `dockingCorridorIsEmpty(world, layout, tick)` cannot reach the port depth, the ship boxes, the flight table or the player.
- **Fix:** `launchFromStation(world, port, player, init, tick)` and `dockingCorridorIsEmpty(world, port, player, tick)` over 23-17's `DockingPort` (which gains `masses`) and a `LaunchPlayer` (`position`, `mode`); `stepDepartures(world, port, hooks)` receives the tick, the think path and the drain.
- **Commits:** `601c549c`, `c2b9898b`

**2. [Rule 2 - Missing critical] Oolite's launch drift velocity**
- **Found during:** Task 1 (reading `DockEntity.m:834-838`)
- **Issue:** Oolite sets both `setSpeed:launchSpeed` and `setVelocity:launchVel`; the plan named only the speed.
- **Fix:** the spawn carries `velocity = k x launchSpeed`, braked by the ship's thrust by the existing drift pass. Recorded in the FIDELITY row's mechanic.
- **Commit:** `601c549c`

**3. [Rule 2 - Missing critical] The launching halves of two station exemptions**
- **Found during:** Task 1
- **Issue:** `proximity.ts` left the launching half of `ShipEntity.m:6112` to this plan, and `collide.ts` always passed `launching = false` ("an NPC is never launching"), against D-04's "the corridor exemption covers it".
- **Fix:** both read the AI's launch end (`launchEndTick(ai) !== 0`); files outside the plan's list.
- **Commit:** `601c549c`

**4. [Rule 2 - Missing critical] The buoys in the occupancy test**
- **Found during:** Task 2
- **Issue:** Oolite weighs every `isShip` over 1000 kg, the buoys included; wrecks need debris masses the step does not have.
- **Fix:** standing buoys are weighed; wrecks are not, recorded in the launch FIDELITY row.
- **Commit:** `c2b9898b`

**5. [Rule 1 - Bug] Test type error in the Task 1 commit**
- **Found during:** Task 2 typecheck
- **Issue:** the test-pilot fixture in `launch.test.ts` was an untyped object (`aiKey: string`), so `601c549c` alone fails typecheck (Vitest passed).
- **Fix:** typed as `AiComponent` in `c2b9898b`.

**6. [Rule 1 - Bug] Three Oolite line citations**
- **Found during:** Task 3
- **Fix:** the launch pose is `DockEntity.m:819-827` (not `:815-827`), half speed `:814`, the corridor's launching branch `:718-720`.
- **Commit:** `4411f4dd`

**7. [Rule 3 - Blocking] The dead-mode guard re-pin**
- **Found during:** the first remote `verify-full` (snapshot `4411f4dd`, exit 1: 1 failed of 13,243, `tests/guards/dead-mode-gates.test.ts`)
- **Issue:** `dockingCorridorIsEmpty` compares `player.mode !== "docked"`, a new file comparing a flight-mode literal; the local guard run predated that comparison.
- **Fix:** reviewed for every mode (the player blocks a launch in "launching", "inFlight" and "dead", as Oolite weighs every ship not `STATUS_DOCKED`, `DockEntity.m:939`; a later mode fails toward a waiting launch) and pinned `src/sim/world/departure.ts: 1` with that note, as the guard's header asks of the plan that adds the gate.
- **Files modified:** `tests/guards/dead-mode-gates.test.ts`
- **Commit:** `53661890`

---

**Total deviations:** 7 auto-fixed (2 blocking, 3 missing critical, 2 bugs). **Impact on plan:** plumbing and three Oolite lines the plan's text left out; no new hashed field beyond the planned one, no hash or golden moved.

## Issues Encountered

- The worktree guard refuses shell commands whose text contains the scratchpad path or long heredocs; edits went through the Edit tool and mutations were applied and reverted in place.

## Open items for later plans

- Phase 25 (todo above): wire the player's launch (`PlayerEntity.m:6467`) and docking (`PlayerEntity.m:6292`) into `launchBlockedUntil` when the first production caller lands; two tripwires fire then (this plan's and 23-12's `conditions-combat.replay.test.ts`).
- 23-28: the corridor side effects should keep a launching ship exempt (it is, through `collide.ts`'s launching flag).
- Wreck masses for the occupancy test, if a later plan gives the step debris masses.

## Known Stubs

None.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced, `.claude/skills/`, read in full); vitest and javascript-testing-expert (Skill tool, as the plan's actions name).

## Next Phase Readiness

The launch half of WORLD-09 is proven in Vitest; plans 23-19 (jump, land), 23-20 (`behaviourDockWithStation`), 23-28 and 23-30 can build on `departure.ts`.

## Self-Check: PASSED

- Files found: src/sim/world/departure.ts, tests/sim/world/launch.test.ts, tests/sim/world/station-launch-record.test.ts, .planning/todos/pending/2026-12-02-player-launch-and-dock-block-npc-launches.md.
- Commits found on HEAD: 601c549c, e864f861, c2b9898b, 4411f4dd, 53661890 (5 commits from the base efe282be before this SUMMARY).
