---
phase: 24-loot-scooping-and-jettison
plan: 13
subsystem: simulation
tags: [npc, ai, pirates, cargo, pods, jettison, pay-off]

requires:
  - phase: 24-08
    provides: "the player's jettison and the CARGO branch of the fleeing status"
  - phase: 24-10
    provides: "ejectPod with the cargoDumpedNearby broadcast and the debris gate"
  - phase: 24-12
    provides: "scheduleNpcDump and the stored dump schedule"
provides:
  - "ShipControl.dumpCargo(id, count), the AI's call into scheduleNpcDump"
  - "behaviourPayOffPirates drops the demanded pods"
  - "tests/sim/ai/priority/pay-off.test.ts: traders and the player buying a pirate off"
  - "The dumpCargo engine call is ported in the reachability manifest and compared in the AI replays"
affects: [24-15, 24-18]

actuals:
  tokens: 10219
  tasks: 2
  commits: 3
plan_head_before: cab4e4048e96c680f3c2651c58fda94eedfb3586
plan_head_after: 4b50b16f32be48bff16310573ec6b127f8094b18

tech-stack:
  added: []
  patterns:
    - "A condition that writes (conditionCargoDemandsMet marks a met demand) is read on a restored copy of the world in a scenario"
    - "A small AI scene carries the real aiSystem facts, because an unknown hull counts as unarmed and its pilot flees"

key-files:
  created:
    - tests/sim/ai/priority/pay-off.test.ts
  modified:
    - src/sim/ai/priority/behaviours.ts
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/departure.ts
    - src/sim/world/eject.ts
    - tests/sim/world/control.test.ts
    - tests/sim/world/ai-cadence.test.ts
    - tests/sim/ai/scenarios/pirate.scenario.test.ts
    - tests/sim/ai/priority/behaviours.replay.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/guards/ai-reachability.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tools/ai-harness/ai-reach.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "The salvage half of the pay-off row is not a second row: E-342 already records that cut in full, so E-325 is faithful and points there"
  - "The cadence fight moved from Lave epoch 25 to epoch 19, where the trader pays under fire"

patterns-established: []

requirements-completed: []

coverage:
  - id: D1
    description: "A trader that pays a pirate off drops the demanded pods, 0.75 s apart, and the pirate breaks off once it has counted them"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/pay-off.test.ts#a trader that pays a pirate off"
        status: pass
      - kind: integration
        ref: "tests/sim/ai/scenarios/pirate.scenario.test.ts#a pirate robbery in an anarchy, from the demand to the break-off (R1-H3, LAW-06)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A running player is attacked one pod short of the demand and let go at the demand; pods out of scan do not count"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/pay-off.test.ts#a player that pays a pirate off"
        status: pass
    human_judgment: false
  - id: D3
    description: "A pay-off dump refused at the debris limit keeps the pod and does not count"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/pay-off.test.ts#a trader's pay-off in a world at the debris limit (E-354)"
        status: pass
    human_judgment: false
  - id: D4
    description: "dumpCargo does nothing for another id, a bad count, or a control without a view or debris content"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#dumpCargo (LAW-06, plan 24-13; OOJSShip.m:2157-2190)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The port makes the recorded dumpCargo(2) call where Oolite's trace has it"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/behaviours.replay.test.ts"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 13: Pirate pay-off Summary

**A trader that gives in to pirates now really drops the demanded pods, and pirates whose demand is met break off, for a trader and for a player who runs.**

## Performance

- **Started:** 2026-12-07T20:19:11Z
- **Completed:** 2026-12-07T21:04Z, of which about 16 minutes were two remote suite runs
- **Tasks:** 2 of 2
- **Files changed:** 19 (this file not)

`actuals.tokens` is the changed lines with table padding collapsed (40,876 characters / 4). `actuals.commits` does not include the commit of this file.

## Accomplishments

- `ShipControl.dumpCargo` calls `scheduleNpcDump` with the step's exit facts and the control's own view.
- `behaviourPayOffPirates` makes the call first, as Oolite does (`:3455-3462`).
- In the populated robbery scenario (Riedquat) the trader drops 12 pods 90 ticks apart, the pack attacks until the twelfth, every member breaks off within one reconsideration (5 s), and the trader is not destroyed.
- The AI replays compare the dump call with its count. It used to be on their list of ignored calls.

## Task Commits

1. **Task 1: the trader's pay-off (tracer)** - `f4d2c87f` (feat). Its vitest list passed again after the commit (55 files, 1027 tests).
2. **Task 2: the player and the boundary** - `621999d4` (test)
3. **The cadence fight's world** - `4b50b16f` (test), see deviation 1

## TDD evidence

Task 2 has no RED phase: Task 1 had already shipped the behaviour. As a check, `demand <= seen` was changed to `demand < seen` for one run, and two cases failed. Removing the `demand === 0` branch fails nothing, because with a count of 0 or more `0 <= count` gives the same answer.

## What a player has to do

Meeting the demand is not enough. With the demand met, the pirate's tree still fights a target that is aggressive, and the player is aggressive unless it is fleeing (`isAggressive`, `oolite-priorityai.js:1030-1037`). Dropping cargo counts as fleeing above 75 % of top speed at red alert with no shot in the last 10 s (`PlayerEntity.m:3086-3093`). A player who pays but stands still is attacked on, as in Oolite. Both cases are tested, and the CHANGELOG entry says to run.

## Goldens

No twin hash, debris golden or fight golden moved, so nothing was re-pinned. The soak was therefore not run, and there are no readings to record.

## FIDELITY

- **E-325** (line 245) is now `faithful`. The salvage half was already recorded in full as **E-342** (line 261), which stays a cut until 24-15. Plan 24-15 cites lines 241 and 257 for these rows; only E-342 is left for it to close.
- The **E-265** row cited `control.ts:206` and `control-impl.ts:499` for `requestDockingInstructions`. Both were already wrong at the base. They now read `224` and `534`.
- The Key Decisions row in PROJECT.md that listed the NPC `dumpCargo` cut says it is closed.

## Deviations from Plan

**1. [Rule 1 - Broken test] The cadence fight needed another world.**

- **Found during:** the first remote full suite, after Task 2. `tests/sim/world/ai-cadence.test.ts` failed because no pirate fired.
- **Cause, measured:** the same world (Lave epoch 25) was run with and without the one `dumpCargo` line. Without it the pirates first fire at tick 738. With it the trader drops its first pod at tick 192 and no pirate fires within 3000 ticks.
- **Fix:** of the epochs 1 to 40, only 5 and 19 still have a pirate hit on a trader. Epoch 19 was taken because its trader also pays (first shot 697, first pod 808, first hit 997), so the dump schedule runs at 30, 60 and 144 Hz. The assertions are unchanged and no hash is pinned there.
- **Consequence:** `f4d2c87f` and `621999d4` are red on this one test. The plan's verify list does not contain it.

**2. Files beyond the plan's list.**

- `pirate.scenario.test.ts` asserted that the attack goes on because no pod is released. It now follows the robbery to the break-off.
- `replay.ts`, `flight-script.test.ts` and `test-pilot.test.ts` needed the new control member.
- `departure.ts` and `eject.ts` changed in comments only. PROJECT.md is described above.

**3. The demand of 0 is observed through a new demand.** A lone pirate done with one robbery goes on to its mission and robs the same trader again, so "it stops attacking" cannot be seen. The case asserts that a new demand of 2 or more is made, which the tree reaches only when it takes the old one for none.

**4. The commit ledger file was not written.** The worktree hook refuses writes into the git directory, so `plan_head_before` is the base verified at the start and `commits` is counted from it.

## Left as it is

Three texts still say that the pod release is a cut until Phase 24: `tools/ai-harness/ai-record.ts:2050`, `tools/ai-harness/ai-host.ts:1347` and the description in `tests/oracles/ai/fixtures/trader/pays-off-pirates.json`. The fixture was not to be changed, and its text comes from `ai-record.ts`. They describe the harness, which records the call and releases nothing.

## Verification

- Local, in Docker: both tasks' test lists and `typecheck` pass, and the full `lint` passed on the state of `621999d4`. The later commit changes one constant and comments in `ai-cadence.test.ts`; that file was linted, format-checked and run alone.
- FIDELITY contract with the Oolite sources and `ai-reach.test.ts` with `OOLITE_SRC`: 33 passed.
- Remote full unit suite at `621999d4`: 1 failed (deviation 1), 14,728 passed. At `4b50b16f`: 458 files passed, 1 skipped; 14,729 tests passed, 87 skipped; exit 0.
- No browser run: no pinned hash moved in Node.
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so the plan's "21 of 21" criterion is still open. This plan changes how pirate fights end, and in some worlds whether a shot is fired at all, so the totals may move.

## Known Stubs

None.

## Next Phase Readiness

- **24-15:** pods from pay-offs now lie in space near the pirates, and the pirates leave them there until salvage is ported.
- LAW-06 stays open in `requirements-completed`, because 24-18 declares it too. Its behaviour is complete with this plan.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest` and `javascript-testing-expert` (its first 220 lines).

## Self-Check: PASSED

The created file exists, the three commits are on the branch, no file was deleted, and the plan's acceptance greps hold.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit 73a3275e (`npm run test:acceptance`): 21/21 passed, exit 0, 88 s. The
totals did not move from those of the earlier plans of this phase.
