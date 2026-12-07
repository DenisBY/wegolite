---
phase: 24-loot-scooping-and-jettison
plan: 08
subsystem: simulation
tags: [jettison, cargo, pods, eject, fleeing, rng, determinism]

requires:
  - phase: 24-04
    provides: "The player's stored hold in the combat state (combat.hold), index 0 the eject position"
  - phase: 24-06
    provides: "podCommodity and podAmount on every pod; commit-after-spawn for a hold"
  - phase: 24-07
    provides: "tests/helpers/scoop-scenario.ts, whose player and options the jettison scenes reuse"
provides:
  - "src/sim/world/eject.ts: ejectPod, flushPodEjections, EjectDumper, EjectSource, PLAYER_AFT_EJECT_POSITION, CARGO_EJECT_SPEED"
  - "src/sim/combat/jettison.ts: stepPlayerJettison, advanceCargoDumpClock, CARGO_DUMP_SPACING_TICKS"
  - "InputFrame.jettison and ControlIntent.jettison (held, optional)"
  - "PlayerCombatState.cargoDumpedSinceShot (dsl:) and cargoDumpTicks (dump:), both pristine-omit and not saved"
  - "World.podEjections, the transient queue behind the podEjected event"
  - "The RNG purpose eject (code 12); spawnCargoPiece exported and returning the entity or undefined"
  - "tests/helpers/jettison-scenario.ts: a jettison scene with one intent per stepSim tick"
affects: [24-10, 24-11, 24-12, 24-13, 24-18]

actuals:
  tokens: 16534
  tasks: 2
  commits: 6
plan_head_before: af7fb89d89ece5ba59ce03dd9cd304be872d302e
plan_head_after: 91448ad2060fd8a39a7512bece05532e61aa7b4a

tech-stack:
  added: []
  patterns:
    - "An event produced inside an AI call waits on a transient World queue that stepWorld and drainAiEventsNow flush, as jumpOuts does"

key-files:
  created:
    - src/sim/world/eject.ts
    - src/sim/combat/jettison.ts
    - tests/sim/combat/jettison.test.ts
    - tests/contract/player-eject-position.test.ts
    - tests/helpers/jettison-scenario.ts
  modified:
    - src/sim/state.ts
    - src/sim/flight/controller.ts
    - src/sim/rng.ts
    - src/sim/events.ts
    - src/sim/sim.ts
    - src/sim/combat/state.ts
    - src/sim/combat/step.ts
    - src/sim/combat/weapons.ts
    - src/sim/combat/fleeing.ts
    - src/sim/world/debris.ts
    - src/sim/world/step.ts
    - src/sim/world/world.ts
    - src/sim/world/snapshot.ts
    - tests/sim/combat/state.test.ts
    - tests/sim/combat/fleeing.property.test.ts
    - tests/sim/flight-controller.test.ts
    - tests/sim/rng.test.ts
    - tests/render/debris-layer.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
  deleted:
    - tests/guards/player-flee-cargo-tripwire.test.ts

key-decisions:
  - "podEjected leaves ejectPod through World.podEjections, so ejectPod keeps the planned five parameters and an NPC dump inside an AI call can emit it"
  - "The jettison runs before the tick's NPC facts are built, so the AI and the tractor read the hold after the dump"
  - "A jettisoned pod gets Oolite's random orientation from the eject fork, so the render rule tumbles it (coordinator decision, overrides R4-18)"
  - "The dump clock advances in stepPlayerCombat beside the last-shot clock, docked and jump ticks included"

patterns-established:
  - "A pod leaves the hold only after its entity exists (commit after spawn), for the player as for an NPC"

requirements-completed: []

coverage:
  - id: D1
    description: "A jettison request moves the index-0 pod from the hold to behind the ship, flying away, and podEjected names it"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#the player's jettison through stepSim"
        status: pass
    human_judgment: false
  - id: D2
    description: "The eject point, the push out of the hull box and the velocity (no drift, the fork's jitter, clamped) against hand-derived values"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#ejectPod"
        status: pass
      - kind: unit
        ref: "tests/contract/player-eject-position.test.ts#PLAYER_AFT_EJECT_POSITION"
        status: pass
    human_judgment: false
  - id: D3
    description: "A request changes nothing while launching, with an empty hold, without debris or dock content, or in a full world"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#the player's jettison through stepSim"
        status: pass
    human_judgment: false
  - id: D4
    description: "The dump latch: set by a dump, not on the tick of a shot, cleared by a shot and by a launch"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#the dump latch (cargo_dump_time > last_shot_time)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The CARGO fleeing branch is reached on the tick after a dump, also 200 s later, and not after a shot or a launch"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/fleeing.property.test.ts#the CARGO branch through a real dump (plan 24-08)"
        status: pass
    human_judgment: false
  - id: D6
    description: "A held request dumps at t, t+61 and t+122, and at once after a launch"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#the spacing of a held request (ShipEntity.m:10871)"
        status: pass
    human_judgment: false
  - id: D7
    description: "Three held dumps and the drift after them hash the same on every tick at 30, 60 and 144 Hz"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#a held jettison across frame rates"
        status: pass
    human_judgment: false
  - id: D8
    description: "A jettisoned pod leaves with a random orientation from its own fork and tumbles on screen"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison.test.ts#ejectPod"
        status: pass
      - kind: unit
        ref: "tests/render/debris-layer.test.ts#the tumble of a jettisoned pod (D-03, ShipEntity.m:10962-10967)"
        status: pass
    human_judgment: false

duration: 53min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 08: The core jettison dump Summary

**A held jettison request throws the index-0 pod out behind the ship with Oolite's `dumpItem:` physics, at most every 61 ticks, and a dump after the last shot makes a running player read as fleeing (CARGO) to the AI.**

## Performance

- **Started:** 2026-12-07T16:27:53Z
- **Completed:** 2026-12-07T17:20:26Z, with the follow-up below (the two tasks: 17:04:45Z)
- **Tasks:** 2 of 2
- **Files changed:** 27 (the moved todo included, this file not)

`actuals.tokens` is the changed lines without FIDELITY.md (66,137 characters / 4), as in 24-07. `actuals.commits` includes the first commit of this file (`48228f6e`).

## Accomplishments

- `ejectPod` ports `dumpItem:` for the player and for an NPC dumper: the push out of the hull box, 100 m/s plus the forward motion, six jitter draws and a random orientation on a stateless `eject` fork.
- `stepPlayerJettison` takes the pod out of the hold only when its entity exists. `stepSim` calls it in flight only, after the combat step and before the world step.
- The latch `cargoDumpedSinceShot` replaces the constant `false`, so the CARGO branch of the fleeing machine works. The tripwire guard and the todo closed in the same commit, and FIDELITY E-329 is faithful.
- `cargoDumpTicks` spaces the dumps. Both new fields are hashed only while not pristine, so no golden moved.
- Nothing sends a jettison request yet: the key, the confirmation and the HUD lines are plan 24-11's.

## Task Commits

1. **Task 1: the dump, the latch, the tripwire retired (tracer)** - `e570adb6` (feat). The whole unit suite passed on this commit on the remote machine, which contains the task's verify list. Its result arrived after Task 2 was committed. Before that commit, Task 2's own verify had passed on a tree that contains Task 1.
2. **Task 2: the 0.5 s spacing and the cadence proof** - `1ffdb2f1` (test), `93ed48c1` (feat)
3. **Follow-up: the pod tumbles** - `dee168e3` (test), `91448ad2` (fix)

## Follow-up: a jettisoned pod tumbles

The first version gave the pod the identity orientation, as the plan says (R4-18), and reported that the pod then never tumbles on screen: the render rule (E-86) derives the rate from the orientation, and the identity gives zero. The coordinator decided to match Oolite, which overrides the plan's text.

- `ejectPod` now draws the orientation with `randomQuaternion` (`src/sim/world/placement.ts`), the port of `quaternion_set_random` that every released piece uses. The four draws follow the six jitter draws on the same fork. The velocity cases were not changed and pass before and after the fix.
- The roll and pitch rates and the temperature stay undrawn.
- **RED:** 4 of 50 cases failed, each on the identity orientation: the fork's draws, the unit-and-not-identity property, two dumps that differ, and the render tumble. **GREEN:** the targeted list, 1676 passed.

## TDD evidence (Task 2)

- **RED:** 8 of 116 cases failed, each on its own assertion. The held request dumped at ticks 0, 1, 2 and 3 instead of 0, 61 and 122.
- **GREEN:** `tests/sim/combat`, the guards, the twin tests and the fidelity contract: 1507 passed.
- Four new behaviour cases passed at RED: the dump right after a launch, the dump after a refused request, and the 30 and 144 Hz hash comparisons. They hold without a spacing too and guard it from now on.

## How the round 8 note R8-3 was applied

`stepSim` passes `firedThisTick: shots.length > 0` literally, and `jettison.ts` does not read `lastShotTicks`. The same-tick case asserts the latch only. The mapping from the latch to CARGO is covered in `fleeing.property.test.ts`.

## FIDELITY

- **E-329** is faithful. Its placement note (the machine steps only on world ticks) moved into the mechanic cell.
- **E-353** is new. The roll and pitch rates (`ShipEntity.m:10964-10965`) are not drawn but derived from the orientation as in E-86, the temperature (10974) is not drawn, and `CARGO_DUMPED` (10893) is not posted. The follow-up rewrote the row in place, without re-padding the table.

No golden and no twin hash was re-pinned.

## Deviations from Plan

**1. [Rule 3] `src/sim/flight/controller.ts` also changed, with a case in its test.** `stepSim` receives a `ControlIntent`, not the `InputFrame`, so `PlayerController` passes `jettison` on as it does `fire`.

**2. [Rule 3] `podEjected` goes through a new transient queue, `World.podEjections`.** The planned signature of `ejectPod` has no event list, and an NPC will dump inside an AI call, which has none either. This is the mechanism `shipJumpedOut` uses: flushed by `stepWorld` and `drainAiEventsNow`, never hashed and never snapshotted. It touches `world.ts`, `snapshot.ts` and `step.ts`. In a step's events `podEjected` comes after the AI events and before the `entityRemoved` group.

**3. `src/sim/combat/step.ts` changed in Task 2.** The dump clock advances there beside the last-shot clock, so it also runs on the jump tick and while docked, as Oolite's absolute time does.

**4. `.planning/PROJECT.md`, one cell.** The key decision on the fleeing status still named the deleted guard and the open todo. It now says how CARGO is reached.

**5. FIDELITY.md line citations were moved with the code** in both `feat` commits (8 and 11), because the insertions shifted the lines they name. Some of those citations pointed a few lines off their subject before this plan; they were shifted, not corrected.

**6. One extra test file:** `tests/helpers/jettison-scenario.ts`.

**7. The identity orientation of the plan (R4-18) was replaced** by a random one; see the follow-up.

**8. The commit ledger file was not written.** The worktree hook refuses writes into the git directory, so `plan_head_before` is the base that was verified at the start, and `commits` is `git rev-list --count` from it.

## Verification

- Local, in Docker: both tasks' verify lists, `typecheck` and the full `lint` pass.
- `tests/contract/fidelity.test.ts` with `OOLITE_SRC` set to the 7437f22 tree: all 24 cases at both `feat` commits and at `91448ad2`.
- Remote full unit suite at `e570adb6`: 450 files passed, 1 skipped; 14,488 tests passed, 87 skipped; exit 0.
- Remote full unit suite at `93ed48c1`: 450 files passed, 1 skipped; 14,499 tests passed, 87 skipped; exit 0.
- Remote full unit suite at `91448ad2`: 450 files passed, 1 skipped; 14,503 tests passed, 87 skipped; exit 0.
- No browser run: the change is in `src/sim` only and no input reaches it yet.
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so this plan records no 21 of 21 result.

## Known Stubs

None. `InputFrame.jettison` has no producer until plan 24-11, as planned.

## Next Phase Readiness

- **24-10:** `ejectPod` calls `spawnCargoPiece` after the jitter and orientation draws, and `debrisAdmitted` is still private. The reaction on the dumper and the `cargoDumpedNearby` broadcast are not there yet. `PlayerJettisonInputs` is an object, so `layout` can be added to it.
- **24-11:** the guard can read `podEjected` with the owner `PLAYER_ID` from the step's events; the kind is still in `RESERVED_EVENT_KINDS`.
- **24-12:** call `ejectPod` with `{ kind: "npc", entity }`; the event needs no extra wiring.
- LAW-06 stays open: plans 24-10, 24-11 and 24-12 also declare it.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest` and `javascript-testing-expert`.

## Self-Check: PASSED

The five created files exist, the plan's commits are on the branch, the only deleted file is the tripwire guard, and the plan's acceptance greps hold.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit f3b40816, which holds plans 24-08 and 24-09 (`npm run test:acceptance`):
21/21 passed, exit 0, 90 s. The totals are the same as after plans 24-03, 24-06 and 24-07. `verify` at the same commit:
exit 0, 14,567 unit tests and 28 Chromium smoke tests passed.
