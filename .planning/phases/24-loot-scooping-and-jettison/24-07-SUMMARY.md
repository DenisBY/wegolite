---
phase: 24-loot-scooping-and-jettison
plan: 07
subsystem: simulation
tags: [scoop, tractor, cargo, pods, collision, hud, ident, fast-check]

requires:
  - phase: 24-04
    provides: "The player's stored hold in the combat state (combat.hold), unloaded at docking"
  - phase: 24-05
    provides: "providesCargoScoop in src/sim/player/outfitting.ts; Fuel Scoops at F3"
  - phase: 24-06
    provides: "podCommodity and podAmount on every pod and plate"
provides:
  - "src/sim/combat/scoop.ts: canScoop, scoopIn, releaseTow, tractorStep, outOfTractorRange, playerTractorHauler, scoopUp, stowCaptures, PLAYER_SCOOP_POSITION and the types ScoopFitting, ScoopFacts, ScoopHauler, TractorHauler, PlayerCapture"
  - "CombatOptions.scoop (the app's fitting) and NpcStepFacts.playerScoop (the fitting with the held count)"
  - "stepWorld's trailing playerCaptures accumulator"
  - "The cargoScooped event with holdFull, routed to hudMessages"
  - "tests/helpers/scoop-scenario.ts: the scooping scene through the real stepSim"
affects: [24-09, 24-14, 24-15, 24-17, 24-18]

actuals:
  tokens: 18946
  tasks: 3
  commits: 5
plan_head_before: 670aa8062abb3c211cc18aa9fffa4c71f119f16c
plan_head_after: 7747054464fa99c24f0136b0ab2816e50eea0f77

tech-stack:
  added: []
  patterns:
    - "The world step appends captures to the caller's accumulator and stepSim writes the player's hold, as it does with playerPush"

key-files:
  created:
    - src/sim/combat/scoop.ts
    - tests/sim/combat/scoop.test.ts
    - tests/sim/combat/tractor.test.ts
    - tests/sim/world/scoop-cadence.test.ts
    - tests/contract/player-scoop-position.test.ts
    - tests/app/session/event-router-scoop.test.ts
    - tests/helpers/scoop-scenario.ts
  modified:
    - src/sim/combat/collide.ts
    - src/sim/combat/response.ts
    - src/sim/combat/step.ts
    - src/sim/world/step.ts
    - src/sim/sim.ts
    - src/sim/events.ts
    - src/sim/npc/stats.ts
    - src/app/session/step-options.ts
    - src/app/session/sim-driver.ts
    - src/app/session/event-router.ts
    - tests/app/session-order.test.ts
    - tests/app/session/sim-driver.test.ts
    - tests/sim/combat/collide.test.ts
    - tests/sim/world/step.test.ts
    - FIDELITY.md
    - CHANGELOG.md

key-decisions:
  - "A tow is nav.behaviour TRACTORED with nav.targetId the hauler; no hashed field was added"
  - "A full hold lets go of a pod at the scoop (PD-05); Oolite keeps it following the hauler"
  - "The scooped pod's ident lock is cleared in stepSim at the capture, with no flag and no event"

patterns-established:
  - "The hold count a tow reads is facts.held plus this tick's captures"

requirements-completed: []

coverage:
  - id: D1
    description: "A pod a slow player touches from ahead and below is towed in, put at hold index 0 and announced"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/combat/tractor.test.ts#should be towed in and land at index 0 of the hold, announced with its contents"
        status: pass
    human_judgment: false
  - id: D2
    description: "The pull is Oolite's three velocity terms, against hand-computed numbers"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/combat/tractor.test.ts#tractorStep"
        status: pass
    human_judgment: false
  - id: D3
    description: "canScoop's refusals in Oolite's order and its two planes"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/combat/scoop.test.ts#canScoop"
        status: pass
    human_judgment: false
  - id: D4
    description: "Capture and release boundaries, two captures on one tick, a full hold, no collision in tow"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/combat/tractor.test.ts#the capture"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/tractor.test.ts#a pod in tow"
        status: pass
    human_judgment: false
  - id: D5
    description: "A refused pod is rammed as before"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/combat/collide.test.ts#a pod the player's scoop refuses (PD-05, ShipEntity.m:11035-11042)"
        status: pass
    human_judgment: false
  - id: D6
    description: "The HUD names the scooped goods in Oolite's words and says when the hold is full"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/app/session/event-router-scoop.test.ts#the HUD lines of a scoop"
        status: pass
    human_judgment: false
  - id: D7
    description: "A scooped pod leaves the ident lock without 'Target lost.'; other locks are unaffected"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/combat/tractor.test.ts#the ident lock when a pod is scooped"
        status: pass
    human_judgment: false
  - id: D8
    description: "A scoop hashes the same on every tick at 30, 60 and 144 Hz"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/world/scoop-cadence.test.ts#a scoop across frame rates"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 07: Player scooping Summary

**With working Fuel Scoops the player tows a pod or plate it touches by Oolite's three tractor terms, captures it at hold index 0 and reads "1 ton Food" on the HUD.**

## Performance

- **Started:** 2026-12-07T15:40:14Z
- **Completed:** 2026-12-07T16:24:47Z
- **Tasks:** 3 of 3
- **Files changed:** 23

`actuals.tokens` is the diff without FIDELITY.md (75,784 characters / 4). One longer table row and 60 moved line numbers re-pad FIDELITY.md's table, which alone makes about 955,000 characters of diff.

## Accomplishments

- The collision stage asks `canScoop` before any response. A pod it accepts is taken in tow; a pod it refuses is rammed as before.
- `stepDebris` pulls a pod in tow before it drifts and captures it within twice its radius of the scoop.
- `stepSim` puts each capture at index 0 of `combat.hold` and emits `cargoScooped` with `holdFull`. The event left `RESERVED_EVENT_KINDS` (15 to 14) and joined the routed kinds (26 to 27).
- The HUD shows Oolite's commodity line for 4.5 s and, for the pod that fills the hold, "Cargo hold full." for 4.5 s.
- The scooped pod's ident lock is dropped without "Target lost.".

## Task Commits

1. **Task 1: one pod towed, captured and announced (tracer)** - `ac38af79` (feat). Its targeted verify passed again after the commit without `tests/guards`, which had passed on the same tree just before it.
2. **Task 2: refusals, releases, no collision in tow** - `1a287ebe` (test), `59b950ee` (feat)
3. **Task 3: hold-full line, silent lock drop, cadence** - `056ea6f7` (test), `77470544` (feat)

## TDD evidence

The output files are under `.gsd/tdd-evidence/24-07/` in the worktree, which git ignores.

| Task | RED | GREEN |
| --- | --- | --- |
| 2 | 11 of 41 cases failed, each on its own assertion | `tests/sim/combat`, the fidelity contract and the guards: 1432 passed, 1 skipped |
| 3 | 3 of 30 failed: the hold-full line and two ident cases that saw `identLost` | the plan's verify list plus `tests/contract` and `session-order`: 1604 passed, 1 skipped |

Some cases passed at RED because Task 1 already gave the behaviour: the capture boundary, the two planes for the player, the order of two captures, the refusal-then-ram cases and the whole cadence file. The zero-distance case of `tractorStep` was added after the Task 2 RED run and never ran red.

## Assumptions checked

- **A-05 holds.** The callback of `runContactCalls` in `resolveCollisions` hosts the branch right after its dead check and returns false, Oolite's `return NO`.
- **A-06 holds, at another line.** `tractor_position` is read from `scoop_position` at `ShipEntity.m:483`, not near 1801. The player's is "0.0 -5.5 25.0", pinned by `tests/contract/player-scoop-position.test.ts`.
- **A-07 holds.** The tow uses `nav.behaviour` and `nav.targetId` only, both hashed and in the snapshot already.

## How the round 8 notes were applied

- **R8-1:** a pod in reach of a full hold goes back to `IDLE` with its target cleared and is a collider again. The PD-05 row says that Oolite keeps it following the hauler. The case with two pods at capacity - 1 runs `stepSim` without the collision stage and asserts that the second pod is live and `IDLE`.
- **R8-2:** `playerScoop.held` is `combat.hold.length` and does not need the internal-damage facts. Both the capture test and the mid-pull release compare `held + captures.length` with the capacity. The PD-05 row records the one-frame difference from `scoopsActive`.
- **R8-6:** the scoop branch does nothing when `combat` or `options.combat.scoop` is absent.

## Deviations from Plan

**1. The end-to-end pod starts 60 m ahead and 10 m below, not 30 m and 20 m.** At 20 m below, the player's real octree never touches the pod. In a probe on the real hulls no pod 14 m or more below was touched, and pods 6 and 10 m below were scooped at 10 m/s.

**2. `src/app/session/sim-driver.ts` also changed, with a case in its test.** It is not in `files_modified`, but it is the caller that hands the live profile's scoop to `buildStepOptions`. `src/sim/combat/step.ts` and `src/sim/npc/stats.ts` carry the two new optional facts.

**3. The lost-contact and full-hold rules sit beside `tractorStep`, not inside it.** `towPod` in `src/sim/world/step.ts` applies them in Oolite's order, so `tractorStep` stays the velocity step alone and takes the pod's mass as a parameter.

**4. FIDELITY.md line citations were moved with the code** in each `feat` commit (42, 16 and 2), because the insertions shifted the lines they name.

**5. Two extra test files:** `tests/app/session/event-router-scoop.test.ts` for the HUD lines and `tests/helpers/scoop-scenario.ts` for the shared scene.

**6. The commit ledger file was not written.** The worktree hook refuses writes into the git directory, so `plan_head_before` is the base that was verified at the start, and `commits` is `git rev-list --count` from it.

No golden and no twin hash was re-pinned.

## Verification

- Local, in Docker: the targeted tests above, `typecheck` and the full `lint` pass.
- `tests/contract/fidelity.test.ts` with `OOLITE_SRC` set to the 7437f22 tree passed all 24 cases at Task 1. The later commits changed only a Fidelity cell and Wegolite line numbers, and the always-on cases passed on them.
- Remote full unit suite at `77470544`: 449 files passed, 1 skipped; 14,461 tests passed, 87 skipped; exit 0.
- Remote `verify` at `77470544`: exit 0; the same unit counts and 28 Chromium smoke tests passed.
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so this plan records no 21 of 21 result.

## Issues Encountered

None beyond the deviations.

## Next Phase Readiness

- 24-14 can call `canScoop` with an NPC's scan class (the underside rule is the player's only) and `tractorStep` with its tractor point. `towPod` still ignores a pod whose hauler is not the player.
- 24-15 changes `scoopIn` for the "dibs" loop.
- CBT-11 stays open: plans 24-09, 24-17 and 24-18 also declare it.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `javascript-testing-expert` and `vitest`.

## Self-Check: PASSED

The seven created files exist, the five commits are on the branch, no tracked file was deleted, and the plan's acceptance greps hold.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit c6659acb (`npm run test:acceptance`): 21/21 passed, exit 0, 88 s. The
totals are the same as after plans 24-03 and 24-06.
