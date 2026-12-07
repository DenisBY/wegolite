---
phase: 24-loot-scooping-and-jettison
plan: 14
subsystem: simulation
tags: [npc, ai, cargo, pods, scooping, steering]

requires:
  - phase: 24-06
    provides: "npcHoldScoop and npcHoldCount over the stored hold deltas"
  - phase: 24-07
    provides: "canScoop, scoopIn, tractorStep and the player's capture"
  - phase: 24-12
    provides: "the flight table's aftEjectPosition, the pattern for scoopPosition"
provides:
  - "NPC ships with a scoop tow in the pods they touch and store them at index 0 of their hold"
  - "shipScoopedOther is posted to the scooper, with the pod's commodity in AiEvent.commodity"
  - "BodyView.totalSpeed, Oolite's [entity speed], for every body in the AI view"
  - "behaviourCollectTarget (src/sim/npc/behaviours/collect.ts), not registered yet"
affects: [24-15, 24-16]

actuals:
  tokens: 23490
  tasks: 3
  commits: 5
plan_head_before: df5f92799345716f5d95e9177a29aae289a84a56
plan_head_after: c4ff4f28e0cb57dcb885ca395f3c26df2bfc35f9

tech-stack:
  added: []
  patterns:
    - "npcScoopFacts gives the contact test and the capture the same scoop, capacity and hold count"
    - "An event about a body that has left the world carries what its handler needs of it"

key-files:
  created:
    - src/sim/npc/behaviours/collect.ts
    - tests/sim/npc/collect.test.ts
    - tests/sim/npc/npc-scoop.test.ts
  modified:
    - src/sim/ai/types.ts
    - src/sim/combat/collide.ts
    - src/sim/combat/scoop.ts
    - src/sim/npc/behaviours/intercept.ts
    - src/sim/npc/constants.ts
    - src/sim/npc/stats.ts
    - src/sim/world/step.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/world.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/priority/behaviours.property.test.ts
    - tests/sim/ai/priority/helpers.property.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/npc/constants.test.ts
    - tests/sim/npc/oracle-runner.ts
    - tests/sim/world/view.test.ts
    - FIDELITY.md
    - CHANGELOG.md

key-decisions:
  - "A pod that reaches an NPC's full hold is let go and drifts free, the divergence the player already has (E-136)"
  - "An NPC's scoop capacity is its kind's max_cargo, at most 200 pods; only the Anaconda (250) is affected, recorded in E-136"
  - "A pod whose hauler has left the world is let go, as Oolite does (ShipEntity.m:2395-2405)"

patterns-established: []

requirements-completed: []

coverage:
  - id: D1
    description: "An NPC with a scoop tows in a pod it touches, stores it at index 0 and never exceeds its hull's capacity; a ship without a scoop or room rams it"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/npc-scoop.test.ts#an NPC with a scoop"
        status: pass
      - kind: unit
        ref: "tests/sim/npc/npc-scoop.test.ts#an NPC without a scoop"
        status: pass
    human_judgment: false
  - id: D2
    description: "The scooper hears shipScoopedOther once, with the commodity, after the pod has left the world; an illegal commodity drops the event"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/npc-scoop.test.ts#should hear once what it scooped, after the pod has left the world"
        status: pass
      - kind: unit
        ref: "tests/sim/npc/npc-scoop.test.ts#the commodity of an AI event"
        status: pass
    human_judgment: false
  - id: D3
    description: "A pod in tow by an NPC is pulled to the kind's scoop position and let go out of range, at a full hold or when its hauler is gone"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/npc-scoop.test.ts#a pod in tow by an NPC"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every body in the AI view reports the magnitude of its total velocity"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts#BodyView.totalSpeed is the magnitude of the total velocity"
        status: pass
    human_judgment: false
  - id: D5
    description: "The collect steering follows ShipEntity.m:3827-3882 over drifting pods"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/collect.test.ts"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 14: NPC scooping and the collect steering Summary

**An NPC ship with a cargo scoop now tows in the pods it touches and keeps them in its hold, and the steering that will make ships go after pods is ported but not yet switched on.**

## Performance

- **Started:** 2026-12-07T21:08:29Z
- **Completed:** 2026-12-07T21:53Z, of which 8 minutes were the remote suite
- **Tasks:** 3 of 3
- **Files changed:** 24 (this file not)

`actuals.tokens` is the changed lines with table padding collapsed (93,961 characters / 4). `actuals.commits` does not include the commit of this file.

## Accomplishments

- The collision stage asks `canScoop` for NPC ships as well as the player. The debris pass pulls the pod to the kind's `scoop_position` and captures it there.
- A capture runs in Oolite's order: into the hold at index 0, out of the world, then `shipScoopedOther` to the scooper.
- `AiEvent.commodity` carries the pod's commodity, because the pod is gone when the event arrives. `postAiEvent` drops an event whose key is empty or illegal.
- `BodyView.totalSpeed` comes from the drift helpers. A drifting pod has `speed` 0, so without it the AI would see every pod at rest.
- `behaviourCollectTarget` ports the collect half of `behaviour_intercept_target:`. Its numbers are in `constants.ts`.

## What an NPC hauler does with a pod at a full hold

- **On contact** a full ship does not take the pod in tow. It rams it, as in Oolite.
- **Already in tow** when another pod fills the hold: it is still pulled, because Oolite drops a pod on its way in only for the player (`ShipEntity.m:3768-3778`).
- **At the scoop** of a full ship it is let go, drifts free and can be hit again. Oolite leaves it in tow until room frees. The player has the same divergence, and E-136 now names both.

The capacity is the kind's `max_cargo`, at most 200 pods (`MAX_ENTITY_CARGO`). Only the Anaconda (250) is above that. E-136 records it.

## Which ships scoop today

Only kinds whose compiled `has_scoop` is exactly 1, for example the Adder, the pirate Cobra Mk III, the Gecko and the Python. Kinds with a fraction (the trader Cobra Mk III, the Boa, the Anaconda and others) still count as without a scoop until plan 24-16 rolls it per ship. No ship steers for a pod yet, so a scoop happens only when a ship and a pod happen to meet.

## Task Commits

1. **Task 1: NPC scooping (tracer)** - `1315c2c0` (feat). Its vitest list passed again after the commit (53 files, 678 tests).
2. **Task 2: BodyView.totalSpeed** - `da22b9bd` (test), `3cd78eb7` (feat)
3. **Task 3: the collect steering** - `b14d3783` (test), `c4ff4f28` (feat)

## TDD evidence

- **Task 2 RED** (`da22b9bd`): 12 failed, 124 passed, all failures assertions on the missing member. The typecheck is red at that commit, because the tests read a member that does not exist yet. GREEN: 136 passed.
- **Task 3 RED** (`b14d3783`): 23 failed of 23, all assertions, against an exported function that does nothing. GREEN: 23 passed.

## Goldens

No twin hash, debris golden, scenario or fight golden moved, so nothing was re-pinned and the soak rule did not apply.

## FIDELITY

- **E-136** (line 178) covers NPC haulers: the "an NPC ship does not scoop yet" text is gone, the full-hold divergence names both, and the 200-pod cap is added.
- 27 citation moves in `collide.ts`, `step.ts` and `view-impl.ts` follow the shifted lines (20 in Task 1, 7 in Task 2).
- **E-342** (salvage) is unchanged and stays a cut until 24-15.

## Deviations from Plan

**1. `collide.ts` does not read the flight table.** The plan has it read `scoopPosition` with `statsFor(options.npcFlight, ...)`. The contact test does not need the tractor point, only `step.ts` does, so only `step.ts` reads it.

**2. [Rule 2 - Missing critical] A pod is let go when its hauler leaves the world.** The plan does not mention it. Without it the pod would stay in tow for ever and never collide again. Oolite has the same rule (`ShipEntity.m:2395-2405`).

**3. Files beyond the plan's list.**

- `view-impl.ts` in Task 1: its kind lookup moved to `shipKindFor` in `stats.ts`, so that the scoop code does not repeat it.
- `constants.ts` and `constants.test.ts` in Task 3: steering numbers belong in that ledger.
- `FIDELITY.md`, for the row and the citations above.

**4. `trace_path` found neither `canScoop` nor `tractorStep`.** The code index is older than plan 24-07. The callers were found with `rg`.

**5. The commit ledger file was not written.** The worktree hook refuses writes into the git directory, so `plan_head_before` is the base verified at the start and `commits` is counted from it.

## Left as it is

- The manifest's entry for the handler `responseComponent_standard_shipScoopedOther` still gives as its reason that `shipScoopedOther` is never delivered. It is delivered now and no handler reads it. Only the event's `producer` and `owner` were to change here, so 24-15 should correct the text when it ports the handler.
- `totalSpeed` is 0 for a buoy that was pushed, as the plan sets for static bodies. Oolite would report its drift. The only reader is the collect steering, which takes cargo targets only.

## Verification

- Local, in Docker: the three tasks' test lists, `typecheck` and the full `lint` pass.
- One `lint` run failed with a missing `__purity_math_probe.ts`. It ran at the same time as the guard tests, and `tests/guards/tools-determinism.test.ts` writes and removes that file. Run alone, `lint` passed.
- FIDELITY contract with the Oolite sources: 24 passed.
- Remote full unit suite at `c4ff4f28`: 460 files passed, 1 skipped; 14,791 tests passed, 87 skipped; exit 0, 478 s.
- No browser run: no pinned hash moved in Node.
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so the plan's "21 of 21" criterion is still open.

## Known Stubs

None. `behaviourCollectTarget` is complete, and no behaviour id routes to it until 24-15 registers it, as the plan requires.

## Next Phase Readiness

- **24-15** registers the collect behaviour, adds the `CARGO_NOT_CARGO` exit and the dibs loops, and ports the handler that reads `AiEvent.commodity`. The capture to extend is `scoopUpByNpc` in `step.ts`.
- **24-16** replaces `kind.hasScoop` in `npcScoopFacts` (`src/sim/combat/scoop.ts`) with the ship's own roll. The contact test and the capture both read it there.
- AI-12 stays open in `requirements-completed`, because later plans declare it too.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest` and `javascript-testing-expert` (its first 230 lines).

## Self-Check: PASSED

The three created files exist, the five commits are on the branch, no file was deleted, and the plan's acceptance greps hold.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit cd818444 (`npm run test:acceptance`): 21/21 passed, exit 0, 91 s. This
closes the plan's "21 of 21" criterion. The totals did not move from those of the earlier plans of this phase.
