---
phase: 23-priority-ai-traders-and-pirates
plan: 17
subsystem: sim/world (the D-01 docking stand-in) and sim/npc (the docking steering branches)
tags: [world-09, d-01, docking, stand-in, retire-ship, steering, oolite-port, fast-check]
requires:
  - phase: 23-08
    provides: the `dock` param slot and its `dockInstruction` / `setDockInstruction` accessors
  - phase: 23-11
    provides: the per-think drain and `invoke`, which now hand the docking port facts to the control
  - phase: 23-14
    provides: the merged base (no direct consumer)
  - phase: 23-15
    provides: the latest `ShipControl` member set (`commsMessage`) this plan extends
provides:
  - "src/sim/world/departure.ts: dockingPortOf, DockingPort, dockingInstructionsFor, dockingSteerFor, isCaptured, stepDepartures, shipBoxOf, ON_AXIS_STAGES, UNLISTED, LISTED_PRE_QUEUE, PRE_QUEUE_DOCKING_STAGE"
  - "ShipControl.requestDockingInstructions(id, station): DockingInstructions | null, and the DockingInstructions type (control.ts)"
  - "createShipControl(world, actorId, tick, view?, port?): the step's docking port facts"
  - "NpcStepFacts.dock (StepOptions.dock) and NpcStepFacts.hulls (CombatOptions.debris.hulls), filled by npcStepFactsFor"
  - "SteerContext.docking (DockingSteer), present only for a ship holding docking instructions"
  - "rollToMatchUp and rollMatched in src/sim/npc/track.ts"
  - "the docking-instruction station exemption of setProximityAlert (ShipEntity.m:6112) in proximityAlertFor"
affects: [23-18, 23-19, 23-20, 23-28, 23-30]
actuals:
  tokens: 25500 # chars/4 over the realized diff (about 102,000 chars)
  tasks: 2
  commits: 3
plan_head_before: 8d372e0a1b56abd5d87739d7508643c0fc767a36
plan_head_after: 4bb0bf648491bdcadeb8044308a7ec2dc53ce7d3
tech-stack:
  added: []
  patterns:
    - "The station's per-ship docking state packed into the engine side of the AI's dock slot: stage 0 none, -1 unlisted pre-queue, -4 listed pre-queue, 4..9 the stack top"
    - "Optional SteerContext member built only for ships it concerns (as `fire`), so every other ship steers byte-identically"
    - "Step-level facts (DockingPort) built once per tick and threaded through invoke into the control"
key-files:
  created:
    - src/sim/world/departure.ts
    - tests/sim/world/departure.test.ts
    - tests/sim/npc/docking-steer.test.ts
    - tests/helpers/docking-port.ts
  modified:
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/step.ts
    - src/sim/npc/stats.ts
    - src/sim/sim.ts
    - src/sim/npc/track.ts
    - src/sim/npc/behaviours/fly-to-destination.ts
    - src/sim/npc/dispatch.ts
    - src/sim/npc/constants.ts
    - src/sim/npc/proximity.ts
    - tests/sim/world/control.test.ts
    - tests/guards/departure-path.test.ts
    - tests/guards/npc-docking-corridor-tripwire.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/test-pilot.test.ts
key-decisions:
  - "The stand-in keeps Oolite's approach-list membership per ship in the dock slot's stage entry (0 none, -1 a pre-queue APPROACH from beyond scanner range, unlisted; -4 a pre-queue answer, listed with stage 4 on top; 4..9 the stack top), so the pre-queue answers are given once, as Oolite does, and never loop at the side point"
  - "The stand-in answers and captures only when the step has the station's port (StepOptions.dock) and the NPC hull boxes (CombatOptions.debris.hulls); both reach the world step through NpcStepFacts, filled by npcStepFactsFor"
  - "requestDockingInstructions returns the answer (aiMessage, destination, speed, range, matchRotation, dockingStage) and also recalls it into the ship (recallDockingInstructions), so plan 23-20's behaviourDockWithStation can read ai_message and docking_stage"
  - "Only the main station has a port: a request for any other station id is refused"
  - "The capture uses the ship's own compiled box and its own aperture (apertureHalfExtents), the same box the 22.2 corridor exemption reads"
patterns-established:
  - "A docking ship is one whose AI holds a dock instruction: steering (SteerContext.docking), proximity (6112) and the capture all key on dockInstruction(ai) !== null"
requirements-completed: [WORLD-09, AI-03]
coverage:
  - id: D1
    description: "A ship holding docking instructions is retired as docked through retireShip on the tick classifyCorridor first reports capture: one entityRemoved, no shipDestroyed, no debris, no AI event"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/departure.test.ts#retires the ship on the tick classifyCorridor first reports capture, with no kill, debris or AI event"
        status: pass
    human_judgment: false
  - id: D2
    description: "The station's answers: Oolite's pre-queue approach (APPROACH beyond scanner range or 12.5 km, BACK_OFF inside 1000 + both radii, the side point from behind) and the on-axis stages 4..9 with Oolite's speeds, ranges, roll matching and advance rule; no stage point includes port_corridor"
    requirement: WORLD-09
    verification:
      - kind: unit
        ref: "tests/sim/world/departure.test.ts#the station's pre-queue answers and the on-axis stages"
        status: pass
    human_judgment: false
  - id: D3
    description: "ShipControl.requestDockingInstructions answers the live actor and refuses every malformed argument without writing"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#requestDockingInstructions refuses what the stand-in cannot answer"
        status: pass
    human_judgment: false
  - id: D4
    description: "Docking steering: precision 0.25, rollToMatchUp, the stage >= 7 roll pause, the docking turn-speed floor, no IDLE at range while matching, the station proximity exemption; a ship from 5 km out flies stages 4..9, matches the roll and is captured without a hull contact"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/npc/docking-steer.test.ts"
        status: pass
    human_judgment: false
duration: 53min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 17: The D-01 docking stand-in Summary

**An NPC asks the main station through `ShipControl.requestDockingInstructions`, gets Oolite's pre-queue approach and on-axis corridor stages from `dockingInstructionsFor`, flies the slot axis with Oolite's roll matching, and is pulled in through `retireShip(world, id, "docked")` once `classifyCorridor` reports 90 % inside.**

## Performance

- **Duration:** 53 min
- **Started:** 2026-12-02T09:00:00Z
- **Completed:** 2026-12-02T09:53:00Z
- **Tasks:** 2
- **Files modified:** 19 (4 created)

## Accomplishments

- `src/sim/world/departure.ts`: the one seam a faithful station port replaces. `dockingInstructionsFor` answers a request with Oolite's pre-queue answers and the on-axis stages i = 5..0; `stepDepartures` captures every ship holding instructions at 90 % and retires it as docked.
- `ShipControl.requestDockingInstructions(id, station)` delegates to the stand-in and makes the ship recall the answer (destination, desired speed at most its maximum, desired range, the station as target).
- The Phase 14 docking branches of the steering are ported: `trackDestination` (precision 0.25, `rollToMatchUp:rotating:`), `behaviour_fly_to_destination` (no IDLE at range while matching, the docking turn-speed floor, the stage >= 7 roll pause) and the station exemption of `setProximityAlert:` (`:6112`).
- A ship given instructions 5 km out on the launch side flies stages 4 to 9, matches the station's roll and is captured with no tick at which the collision stage would test its hull against the station's.
- The departure-path guard allows `retireShip(` in `departure.ts`; the corridor tripwire records the stand-in's capture on an allow-list with a positive witness and a rule naming plan 23-28.

## For plan 23-18's D-01 FIDELITY row

- **The seam:** `ShipControl.requestDockingInstructions` (`src/sim/world/control.ts:206`, implemented at `src/sim/world/control-impl.ts:499`) delegates to `dockingInstructionsFor` (`src/sim/world/departure.ts:405`).
- **`dockingInstructionsFor`** (`departure.ts:405-438`, with `stationAnswer` at `:292-387` and `recall` at `:447-462`) follows `requestDockingCoordinates` and `recallDockingInstructions` (`ShipEntityAI.m:486-553`) and `dockingInstructionsForShip:` (`DockEntity.m:249-403`): the pre-queue answers of `:268-292`, the stage advance of `:328-388`, the on-axis table `ON_AXIS_STAGES` (`departure.ts:161`) from `DockEntity.m:405-416` with `docking_stage = corridor_count - i` (`:493`).
- **The `port_corridor` quirk** is kept: `stagePoint` (`departure.ts:247`) stores `rz = port_depth x corridor_distance[i]` as `DockEntity.m:457-461` does, before `:489-491` adds `port_corridor` to `corridor_length`.
- **The capture** in `stepDepartures` (`departure.ts:523-537`, the call at `:535`, with `isCaptured` at `:502`) follows `DockEntity.m:766-768` (`0.90 max.z + 0.10 min.z < 0`), `pullInShipIfPermitted:` (`:776-783`) and `enterDock:` (`ShipEntity.m:11706-11718`).
- **The steering** reads the instruction through `dockingSteerFor` (`departure.ts:474`): `portUpVectorForShip:` (`DockEntity.m:563-572`), `trackDestination` (`src/sim/npc/track.ts:145`, `:245-254`, `rollToMatchUp` at `:275`; `ShipEntity.m:9455-9600`), fly-to (`src/sim/npc/behaviours/fly-to-destination.ts`; `ShipEntity.m:5059`, `:5088-5115`), proximity (`src/sim/npc/proximity.ts`; `ShipEntity.m:6112`).
- **What the stand-in replaces** (for the row): the approach queue (`shipsOnApproach`), `id_lock` and `HOLD_POSITION`, `TRY_AGAIN_LATER`, the queued off-axis stages i = 6..8 (the holding lanes) and their personality-chosen offsets, the stage-1 half-speed rule (it belongs to docking stage 1, the dropped lane i = 8), the welcome and final-approach comms (`[station-welcome]`, `[station-begin-final-aproach]`), escort release on clearance (`dockEscorts`), the queue prune that withdraws clearance beyond scanner range (`pruneAndCountShipsOnApproach`, `DockEntity.m:60-86`) and `abortDockingForShip:`. A request for any station but the main one is refused (Oolite falls back to the nearest station, `ShipEntityAI.m:497-504`; the main station is the only one). The capture covers ships holding docking instructions; Oolite pulls in any ship whose box passes the corridor test.
- **Kept as Oolite has it:** the pre-queue answers are given once per listing, exactly as Oolite lists a ship before its `BACK_OFF`, side-point and 12.5 km answers (`:277`); the not-yet-reached re-answer carries `match_rotation NO` (`:337`), so a reconsider in mid-stage turns roll matching off until the next stage.

## Task Commits

1. **Task 1: one NPC on the slot axis is captured at 90 % and retired as docked (tracer)** - `e4a58c2e` (feat)
2. **Task 2: the slot-axis approach with roll matching** - `532f98f6` (test, RED), `4bb0bf64` (feat, GREEN)

## TDD Gate Compliance (Task 2)

- **RED** `532f98f6`: `tests/sim/npc/docking-steer.test.ts`, 11 cases; 9 failed on their planned assertions (stickRoll, stickPitch, desiredSpeed, behaviour, proximity alert, and the 5 km scenario's roll match `expected 0.8205849971442414 to be greater than or equal to 0.995`), 2 control cases passed. Classifier: `RED_EVIDENCE_OK` (`target_test_failed`, TAP). Semantic assessment: the target (the 5 km scenario) ran and failed on the roll-match assertion; without the docking branches the ship was captured unmatched in the band. A first RED run without that assertion showed the scenario passing, because `classifyCorridor` also captures in the 1.5x band; the roll-match assertion was added so the scenario proves the matching.
- **GREEN** `4bb0bf64`: all 11 pass.
- **REFACTOR:** none.

## Files Created/Modified

- `src/sim/world/departure.ts` - the D-01 stand-in: port facts, answers, recall, steering facts, capture.
- `src/sim/world/control.ts`, `control-impl.ts` - `DockingInstructions`, the `requestDockingInstructions` member, the `port` parameter.
- `src/sim/world/step.ts` - builds `DockingPort` once per tick, threads it through `invoke` and `steerEntity`, runs `stepDepartures` after the final drain; `drainAiEventsNow` builds it too.
- `src/sim/npc/stats.ts`, `src/sim/sim.ts` - `NpcStepFacts.dock` and `.hulls`.
- `src/sim/npc/track.ts`, `behaviours/fly-to-destination.ts`, `dispatch.ts`, `constants.ts`, `proximity.ts` - the docking branches.
- Tests: `tests/sim/world/departure.test.ts`, `tests/sim/npc/docking-steer.test.ts`, `tests/helpers/docking-port.ts`, `tests/sim/world/control.test.ts`, the two guards, and the two recording fakes in `tests/sim/ai/`.

## Decisions Made

See `key-decisions` above. No PROJECT.md or FIDELITY.md edit here: plan 23-18 writes the D-01 row and the Phase 14 amendment from this SUMMARY.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The world step had no port dimensions or ship boxes**
- **Found during:** Task 1
- **Issue:** The plan's `stepDepartures(world, layout, tick)` and `dockingInstructionsFor(world, layout, id, station)` cannot reach the port depth (`dock-port.json`) or a ship's bounding box: neither is on `SystemLayout`, and the sim may not import content.
- **Fix:** `NpcStepFacts` gains `dock` (from `StepOptions.dock`) and `hulls` (from `CombatOptions.debris.hulls`), filled by `npcStepFactsFor`; `dockingPortOf(layout, stationAngle, npc)` bundles them with the layout and station angle. The signatures became `dockingInstructionsFor(world, port, id, station)` and `stepDepartures(world, port)`; `createShipControl` takes the port as an optional fifth argument.
- **Files modified:** `src/sim/npc/stats.ts`, `src/sim/sim.ts`, `src/sim/world/step.ts`, `src/sim/world/control-impl.ts`
- **Committed in:** `e4a58c2e`

**2. [Rule 2 - Missing critical] The station proximity exemption of a docking ship (`ShipEntity.m:6112`)**
- **Found during:** Task 2
- **Issue:** Without it a docking ship's proximity alert names the station from about stage 6 on and `avoidCollision` turns it away from the slot.
- **Fix:** `proximityAlertFor` returns for the main station when the ship holds a dock instruction; the launching half is left to plan 23-18.
- **Files modified:** `src/sim/npc/proximity.ts`
- **Committed in:** `4bb0bf64`

**3. [Rule 3 - Blocking] `SteerContext.docking` and the `DockingSteer` type**
- **Found during:** Task 2
- **Issue:** The tracker needs the port's up vector and the station's roll at steering time, which neither the entity nor the view carries.
- **Fix:** an optional `SteerContext.docking`, built in `steerEntity` by `dockingSteerFor` only for a ship holding instructions (the `fire` precedent), and new named constants in `src/sim/npc/constants.ts`.
- **Files modified:** `src/sim/npc/dispatch.ts`, `src/sim/npc/constants.ts`, `src/sim/world/step.ts`
- **Committed in:** `4bb0bf64`

**4. [Rule 3 - Blocking] The two recording `ShipControl` fakes**
- **Found during:** Task 1 (typecheck)
- **Fix:** `tests/sim/ai/flight-script.test.ts` and `tests/sim/ai/test-pilot.test.ts` record the new member.
- **Committed in:** `e4a58c2e`

---

**Total deviations:** 4 auto-fixed (1 missing critical, 3 blocking). **Impact on plan:** plumbing and one missing Oolite line needed for the scenario; no scope creep, no new hashed field.

## Issues Encountered

None beyond the deviations.

## Verification

- Local (Docker): typecheck, lint, and the targeted set `tests/sim/world tests/sim/npc tests/oracles/npc tests/sim/combat tests/guards tests/contract/fidelity.test.ts tests/app/session/tick-parity.test.ts`: 173 files passed. No existing world moved: no re-pin.
- Remote (`~/.claude/scripts/wegolite-remote-run.sh`, snapshot `4bb0bf64`, equal to the worktree HEAD): the frozen 20-seed acceptance (`npm run test:acceptance`, QUAL-12) **21 of 21** passed (90 s); the full suite (`run --rm test`) 396 files passed, 1 skipped; 13,037 tests passed, 83 skipped.

## Open items for later plans

- 23-20: `behaviourDockWithStation` reads `aiMessage` and `dockingStage` from the returned answer; the stand-in never answers `HOLD_POSITION`, `TRY_AGAIN_LATER`, `TOO_BIG_TO_DOCK` or `DOCKING_REFUSED`. `responseComponent_docking_shipAIFrustrated` calls `abortDockingForShip:`: the stand-in has no such member yet; dropping the instruction (`setDockInstruction(ai, null)`) is the equivalent.
- Oolite's `canAcceptEscort:` refuses escorts while docking (`ShipEntity.m:11907`); `offerEscort` (`src/sim/world/requests.ts`) does not check the dock instruction yet.
- 23-28: the corridor side effects for NPC ships build on `isCaptured` and `shipBoxOf`.

## Known Stubs

None.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced, `.claude/skills/`); vitest and javascript-testing-expert (Skill tool).

## Next Phase Readiness

Plans 23-18 (launch and the D-01 records), 23-19 (jump, land) and 23-20 (`behaviourDockWithStation`) can build on `departure.ts` and the control member.

## Self-Check: PASSED

- Files found: src/sim/world/departure.ts, tests/sim/world/departure.test.ts, tests/sim/npc/docking-steer.test.ts, tests/helpers/docking-port.ts.
- Commits found on HEAD: e4a58c2e, 532f98f6, 4bb0bf64.
