---
phase: 24-loot-scooping-and-jettison
plan: 10
subsystem: simulation
tags: [jettison, cargo, pods, broadcast, pirates, torus, entity-cap, rotate]

requires:
  - phase: 24-08
    provides: "ejectPod, stepPlayerJettison, the dump latch and spacing, World.podEjections, tests/helpers/jettison-scenario.ts"
  - phase: 24-04
    provides: "combat.hold, index 0 the eject position"
provides:
  - "ejectPod(world, dumper, pod, tick, source, getView): posts cargoDumpedNearby to every scanned ship with an AI after the spawn, and pushes the dumper back"
  - "EjectSource.mass, the dumper's mass in kg (required)"
  - "debrisAdmitted exported from src/sim/world/debris.ts"
  - "SimEvent jettisonRefused (reason torus or cap) and cargoRotated (commodity)"
  - "Command rotateCargo and rotatePlayerCargo(combat)"
  - "stepPlayerJettison returns the refusal events and takes layout and config"
affects: [24-11, 24-12, 24-13]

actuals:
  tokens: 8799
  tasks: 3
  commits: 5
plan_head_before: 9bfdabfe3f7440baa1d930d550c4b17500bb74f8
plan_head_after: 6ecfdde7dc083fb4d96cdbf4c5ebacc71e7d510b

tech-stack:
  added: []
  patterns:
    - "A function that needs a world view only on success takes a getter, so a refusal builds no view"

key-files:
  created:
    - tests/sim/combat/jettison-broadcast.test.ts
    - tests/sim/combat/rotate.test.ts
  modified:
    - src/sim/world/eject.ts
    - src/sim/world/debris.ts
    - src/sim/combat/jettison.ts
    - src/sim/sim.ts
    - src/sim/events.ts
    - src/sim/commands.ts
    - tests/sim/combat/jettison.test.ts
    - tests/helpers/jettison-scenario.ts
    - tests/oracles/ai/fixtures/manifest.json
    - FIDELITY.md

key-decisions:
  - "A dump into a full world is refused at the debris gate and the pod stays in the hold (FIDELITY E-354)"
  - "cargoDumpedNearby carries the dumper as its second argument, as Oolite's script event does"
  - "rotateCargo runs right after the jettison of the same tick, as Oolite polls the two keys"
  - "rotatePlayerCargo is a stable partition; a property test compares it with Oolite's two loops"

patterns-established:
  - "The eject reaction belongs to ejectPod, so a new dumper only supplies its mass"

requirements-completed: []

coverage:
  - id: D1
    description: "A dump raises cargoDropped of a pirate in scan by one; a pirate out of scan, an inert ship and the player hear nothing"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison-broadcast.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "32 nearer pods do not hide a ship from the broadcast"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison-broadcast.test.ts#should reach a ship behind 32 nearer pods, which are unpowered"
        status: pass
    human_judgment: false
  - id: D3
    description: "Refusals at the boundaries: strictly above 4 x the maximum speed (torus), 244 live entities (cap); an empty hold is silent"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#a refused jettison"
        status: pass
    human_judgment: false
  - id: D4
    description: "The throw pushes the player's drift or the NPC's velocity by the mass ratio"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#the eject reaction (ShipEntity.m:10955)"
        status: pass
    human_judgment: false
  - id: D5
    description: "rotateCargo orders the hold as Oolite's loops and names the commodity at the eject position"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/rotate.test.ts"
        status: pass
    human_judgment: false

duration: 34min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 10: Jettison broadcast, refusals, reaction and rotate Summary

**Every dumped pod now reaches the pirates in scan as `cargoDumpedNearby` and pushes its ship back, the jettison refuses at torus speed and in a full world without losing the pod, and `rotateCargo` chooses what leaves next.**

## Performance

- **Started:** 2026-12-07T18:13:02Z
- **Completed:** 2026-12-07T18:46:35Z
- **Tasks:** 3 of 3
- **Files changed:** 12 (this file not)

`actuals.tokens` is the changed lines without FIDELITY.md (35,199 characters / 4), as in 24-08. `actuals.commits` does not include the commit of this file.

## Accomplishments

- `ejectPod` scans from the dumper with `scanner(dumper, true)` after a successful spawn and posts one event per scanned ship with an AI. `getView` is called only then.
- `stepPlayerJettison` tests the hold, the speed and the spacing in Oolite's order and returns `jettisonRefused` for the torus or the cap.
- `ejectPod` asks `debrisAdmitted` before any draw, so a refusal changes nothing.
- The reaction goes into the player's drift or the NPC's velocity: about 0.463 m/s for a barrel out of the Cobra.
- `rotateCargo` moves the first commodity behind all others and names the one now in front.
- Nothing is visible to the player yet. The keys, the confirmation and the HUD lines are plan 24-11's, so there is no CHANGELOG entry.

## Task Commits

1. **Task 1: the broadcast (tracer)** - `f30df8dd` (feat). Its vitest list passed again after the commit (596 tests).
2. **Task 2: the refusals and the reaction** - `59dee203` (test), `6075eff5` (feat)
3. **Task 3: rotate** - `38f91d53` (test), `6ecfdde7` (feat)

## TDD evidence

- **Task 2 RED:** 9 of 44 cases failed. Eight cover the missing refusal events or reaction. The ninth, the wait for the spacing, failed only because `stepPlayerJettison` returned nothing instead of an empty list. The new cases for an empty hold at torus speed, 243 entities, an unusable mass and a refused throw without a push passed already; they guard those boundaries. **GREEN:** the combat tests, the guards and the two event-kind files, 1593 passed.
- **Task 3 RED:** 7 of 8 cases failed, five of them because `rotatePlayerCargo` did not exist. The docked case passed already. **GREEN:** the task's list, 2522 passed.

## The assumptions

- **A-08 holds.** `WorldView.scanner` accepts `PLAYER_ID` as its origin: `scannerBody` (`src/sim/world/view-impl.ts`) refuses the player only when docked or dead. No scan helper was needed. The 32-pod case asserts both scans from the player directly.
- **A-09 holds.** `AI_EVENT_NAMES` has no `CARGO_DUMPED`, so only `cargoDumpedNearby` is posted (D-03b). The case on the queue asserts exactly one event per dump and ship.
- **A-10 holds.** `FlightState.drift` is Oolite's player `velocity`, and the reaction is added to it.

## FIDELITY

- **E-354** is new: the refused dump at the debris gate, against Oolite's pod that vanishes at its cap and is still counted by pirates.
- The citation of E-353 moved with the code (`eject.ts:160` to `:218`).
- The row on the world that is frozen while the player is dead cites `src/sim/sim.ts:91`, but the check is at line 118. It was already wrong at this plan's base, and this plan does not move that line, so it was left alone.

No golden and no twin hash was re-pinned.

## Deviations from Plan

**1. The event also carries the dumper (`b`).** Oolite sends `cargoDumpedNearby` with the pod and the dumper (`ShipEntity.m:10899`); the plan names the pod only. The ported handler reads neither.

**2. `stepPlayerJettison` passes a plain getter, without the `view ??=` cache.** `ejectPod` calls it at most once.

**3. `rotatePlayerCargo` is a stable partition, not the two C loops.** The result is the same. A property test compares it with a line-by-line copy of the loops on generated holds.

**4. No event-kind pin changed.** `tests/app/session-order.test.ts` pins the routed and the reserved kinds and `tests/sim/world/step.test.ts` the reserved ones; neither lists all of `SimEvent`. `jettisonRefused` and `cargoRotated` are neither reserved nor routed yet.

**5. `tests/helpers/jettison-scenario.ts` also changed:** it gained `sceneView`, which both jettison test files use.

**6. The commit ledger file was not written.** The worktree hook refuses writes into the git directory, so `plan_head_before` is the base verified at the start and `commits` is `git rev-list --count` from it.

## Verification

- Local, in Docker: all three tasks' test lists, `typecheck` and the full `lint` pass.
- `tests/contract/fidelity.test.ts` with `OOLITE_SRC` set to the 7437f22 tree: 24 of 24. The tree under `/tmp/oolite-7437f22` was already there from an earlier plan and was reused, not extracted again.
- Remote full unit suite at `6ecfdde7`: 453 files passed, 1 skipped; 14,592 tests passed, 87 skipped; exit 0.
- No browser run: the change is in `src/sim` only and no input reaches it yet.
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so this plan records no 21 of 21 result.

## Known Stubs

None. `rotateCargo` has no sender, and `jettisonRefused` and `cargoRotated` have no router arm, until plan 24-11, as planned.

## Next Phase Readiness

- **24-11:** send `{ kind: "rotateCargo" }` once per key press. `jettisonRefused` comes on every tick of a held request that is refused, so the HUD line needs the message log's own repeat rule or an edge. The reason `cap` prints nothing. A rotate or dump on the tick of a hyperspace jump is dropped, because the world is not stepped then.
- **24-12 and 24-13:** pass the step's `getView` and the hull mass as `EjectSource.mass`. An undefined result means that the pod was not thrown and nobody was told.
- LAW-06 stays open: plans 24-11 and 24-12 also declare it.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest` and `javascript-testing-expert`.

## Self-Check: PASSED

Both created files exist, the five commits are on the branch, no file was deleted, and the plan's acceptance greps hold.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit 273f08e6 (`npm run test:acceptance`): 21/21 passed, exit 0, 89 s. This
closes the plan's "21 of 21" criterion. The totals are the same as after plans 24-03 to 24-09.
