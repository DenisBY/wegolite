---
phase: 26-repopulation-and-milestone-acceptance
plan: 06
subsystem: sim-world-population
status: complete
tags: [repopulator, clock, step-options, twin, tracer, fidelity, WORLD-19]

requires:
  - phase: 26-05
    provides: repopulatorRates, the "repop" stream purpose and the gate stream layout (gate + 1 under a roll's seed)
  - phase: 26-03
    provides: the stepWorld docblock and the departure guard this plan's step edit sits beside
provides:
  - RepopulationFacts (rates, SystemFacts, population records, AutoAiTable) on StepOptions.repopulation and NpcStepFacts.repopulation
  - repopulate(world, facts, tick, events), the 20 s clock (arm, fire, re-arm) called from stepWorld before the length snapshot
  - the repopulated event with the per-gate outcome codes (cap-skipped, cut, unplaced, empty, ceiling-skipped, queue-full, created)
  - repopulationFactsFor and StepOptionsInput.repop / .population (repop is off by default and set by no production caller)
  - aiWorldTwin({ repop, repopRates }), with repopRates a test-only rates override
affects: [26-08 (gates fill the event's list), 26-09 (station release reads NpcStepFacts.repopulation), 26-10, 26-11 (retires the narrowed tripwire), 26-12 (production switch), 26-13, 26-14]

actuals:
  tokens: 10000
  tasks: 3
  commits: 5
plan_head_before: 5a0dc4389bfeb2427c58edfa8c6e87eef5ec45b1
plan_head_after: dc4c9506d15a742cdcbebab13401c6a711c67eb1

tech-stack:
  added: []
  patterns:
    - "A sim stage that runs only when its facts are on NpcStepFacts: the app builds them in buildStepOptions behind an explicit flag, and npcStepFactsFor copies them as it copies launch"
    - "A constant tick period derived once (wakeTickAfter(0, 20)), not wakeTickAfter(fireTick, 20), where a cadence must not drift with the absolute tick"

key-files:
  created:
    - src/sim/world/population/repopulate.ts
    - tests/sim/world/population/repop-clock.test.ts
  modified:
    - src/sim/events.ts
    - src/sim/npc/stats.ts
    - src/sim/flight/step.ts
    - src/sim/sim.ts
    - src/sim/world/step.ts
    - src/app/session/step-options.ts
    - tests/helpers/ai-world.ts
    - tests/app/session/step-options.test.ts
    - tests/guards/station-patrol-tripwire.test.ts
    - FIDELITY.md

key-decisions:
  - "The re-arm is fire tick + 2401 (REPOPULATION_PERIOD_TICKS = wakeTickAfter(0, 20)), not wakeTickAfter(fireTick, 20): the latter gives 2400 for some fire ticks (tick/120 + 20 rounds below the next tick in float64), while Oolite's timer, reset to 20 and counted down by 1/120 s a frame, fires on the 2401st frame every time"
  - "The arming draw is the first value of createRngState(mix32(forkSeed(worldSeed, 0, \"repop\"), 0)), float64; roll 0 belongs to the arming alone (the first fire is roll 1) and tag 0 is no gate's (gates use gate + 1)"
  - "Traffic on is signalled by StepOptionsInput.population (the traffic content's records, AI table and the live layout), the AI by ai; repopulation facts need repop === true and both"
  - "FIDELITY E-391 records the timer and its call site as faithful (excerpt Universe.m:6410-6429)"

patterns-established:
  - "Tests force repopulator gates through aiWorldTwin({ repop: true, repopRates }) and never through a production path"

requirements-completed: [WORLD-19, QUAL-12]

coverage:
  - id: D1
    description: "The 20 s repopulation clock arms from the world seed, fires on the first tick past each deadline with roll 1, 2, ..., re-arms 2401 ticks after the fire (overshoot dropped) and posts one repopulated event per fire"
    requirement: WORLD-19
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-clock.test.ts#repopulate"
        status: pass
      - kind: integration
        ref: "tests/sim/world/population/repop-clock.test.ts#stepSim with repopulation facts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The app builds the repopulation facts only with repop, traffic and the AI on; npcStepFactsFor hands them to the world step; the twin opts in and its test-only rates reach the facts"
    requirement: WORLD-19
    verification:
      - kind: unit
        ref: "tests/app/session/step-options.test.ts#the repopulation facts (Phase 26, WORLD-19)"
        status: pass
      - kind: integration
        ref: "tests/sim/world/population/repop-clock.test.ts#aiWorldTwin with repop"
        status: pass
    human_judgment: false
  - id: D3
    description: "A relaunched or continued world starts with a pristine clock and arms from its own seed; a snapshot restored between two fires fires on the same tick with the same roll"
    requirement: WORLD-19
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-clock.test.ts#the clock across worlds and snapshots"
        status: pass
    human_judgment: false
  - id: D4
    description: "No world without the facts moves: the full suite (every pinned hash), the 20-seed acceptance run (21 of 21) and verify pass on the remote at dc4c9506"
    requirement: QUAL-12
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test (494 files passed, 1 skipped)"
        status: pass
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance (21 of 21)"
        status: pass
      - kind: other
        ref: "wegolite-remote-run.sh run --rm verify (exit 0)"
        status: pass
    human_judgment: false

duration: 70min
completed: 2026-12-11
---

# Phase 26 Plan 06: The repopulation clock Summary

**The 20 s repopulation clock fires inside `stepWorld`. It arms from the world seed and fires on the first tick past each deadline, then every 2401 ticks, as Oolite's own countdown does at 120 Hz. Each fire posts one `repopulated` event. The facts reach the world step from `buildStepOptions` only when the input asks for repop with traffic and the AI on, and no production caller asks yet.**

## Performance

- **Duration:** about 70 min (07:20Z to 08:31Z), of which about 25 min were waits on the remote lock
- **Tasks:** 3 (Task 1 tracer, TDD; Tasks 2 and 3 TDD)
- **Files:** 2 created, 10 modified

## Accomplishments

- `RepopulationFacts` is in `src/sim/npc/stats.ts` and holds the rates, the `SystemFacts`, the population records and the `AutoAiTable`. It sits on `StepOptions.repopulation` and `NpcStepFacts.repopulation`, and `npcStepFactsFor` copies it the way it copies `launch`.
- `repopulate(world, facts, tick, events)` is in `src/sim/world/population/repopulate.ts`:
  - It arms a pristine clock at `wakeTickAfter(tick, 20 * u)`, where `u` is the first value of the roll-0 repopulation stream under tag 0.
  - It fires when `tick >= nextTick`. The first fire is roll 1, and `rolls` saturates at uint32.
  - It re-arms at `tick + REPOPULATION_PERIOD_TICKS` (2401), clamped to uint32. A forged clock from a snapshot therefore fires at most once before it falls into the cadence (T-26-13).
  - It writes through `world.populator.nextTick =` and `world.populator.rolls =`.
- `stepWorld` calls `repopulate` right after `repairWorldFields` and before the length snapshot, and only when `npc?.repopulation` is present. The header gains the exception sentence (`Universe.m:6427-6433`, E-391).
- The `repopulated` event (`roll`, `gates: readonly RepopulatedGate[]`) and `RepopGateOutcome` are in `src/sim/events.ts`. The codes are documented in the 26-08 precedence: cap-skipped, cut, unplaced, empty, ceiling-skipped, queue-full, created. The kind is not reserved and not routed, and the router's table compiles unchanged.
- `StepOptionsInput` gains `repop` (false when absent) and `population` (the traffic content's records, its AI table and the live layout). `repopulationFactsFor(system, ai, population)` takes the neighbourhood from the AI facts and the lane lengths from the layout, and caches the frozen facts per content object and system.
- `aiWorldTwin` gains `repop` (off by default) and the test-only `repopRates`. The twin passes `population` whenever its content has the AI tables and `repop` as asked, so a twin without `repop` carries no repopulation key and its hash does not move.
- The tripwire's `POPULATOR_WRITERS` now includes `repopulate.ts`, with a comment naming 26-11. The planted samples still fail as before.
- FIDELITY E-391 records the timer and its call site as faithful. Its excerpt is `Universe.m:6410-6429` (20 lines).

## Task Commits

1. **Task 1: the clock (tracer)**: RED `d1784e23` test, GREEN `0e585ff0` feat
2. **Task 2: the step facts and the twin**: RED `22dd040e` test, GREEN `27639e5a` feat
3. **Task 3: worlds, snapshots, FIDELITY**: `dc4c9506` test (see TDD Gate Compliance)

## TDD Gate Compliance

| Task | RED commit | RED failure | GREEN commit |
| ---- | ---------- | ----------- | ------------ |
| 1 | `d1784e23` | The suite failed to load: `repopulate.ts` did not exist. This is the project's precedent (26-05, Tasks 2 and 3). It is a load failure, not an assertion failure | `0e585ff0` |
| 2 | `22dd040e` | 5 of 44 failed on their assertions, with the GREEN `step-options.ts` and `ai-world.ts` set aside and the HEAD versions checked out. The facts were undefined where the rates were expected, and the twin gave `[]` rolls where `[1]` was expected. The default and off cases passed, as they must | `27639e5a` |
| 3 | none | The cases check behaviour that Task 1's design already delivers: a new world has a pristine clock, and the clock is already in snapshot v5. A RED is impossible without breaking code. Mutation check instead: with the arming draw taken from seed 0 instead of the world seed, the relaunch, epochs and snapshot cases fail (3 of 4 in the group) | `dc4c9506` (test) |

Tracer gate: after the Task 1 GREEN commit, the tracer's verify command ran again before Task 2 started. That command covers the clock test, the tripwire and `tests/sim/world/population`, and 625 passed, 1 skipped. Typecheck exited 0.

## Verification

Local (Docker, this worktree):

| Command | Result |
| ------- | ------ |
| `vitest run` clock test, tripwire, world-record-repair, import-cycles, priority-ai-unspawned, frozen-harness, `tests/sim/world/population` | 21 files, 625 passed, 1 skipped |
| `vitest run tests/app/session/step-options.test.ts tests/sim/world/population/repop-clock.test.ts` | 2 files, 44 passed |
| `vitest run tests/sim/world/population/repop-clock.test.ts` (final) | 16 passed |
| FIDELITY contract with `OOLITE_SRC` (`/tmp/oolite-7437f22`) | 24 passed |
| `docker compose run --rm typecheck` | exit 0 |
| `docker compose run --rm lint` | exit 0 (eslint clean, Prettier clean); the final files were checked again with eslint and Prettier |

Remote (`wegolite-remote-run.sh`, committed HEAD `dc4c9506`):

| Command | Result |
| ------- | ------ |
| `run --rm test` (full Vitest suite) | exit 0: 494 files passed, 1 skipped; 16567 tests passed, 174 skipped (519 s) |
| `run --rm test npm run test:acceptance` (20-seed run) | exit 0: **21 of 21** (100 s) |
| `run --rm verify` | exit 0 (748 s; the e2e smoke ran 28 of 28) |

Acceptance greps:

- `rg -c "repopulate\(" src/sim/world/step.ts` = 1;
- `rg -c "repopulation" src/sim/npc/stats.ts` = 6;
- `rg -c "repopulated" src/sim/events.ts` = 2;
- `rg -c "repopulationFactsFor" src/app/session/step-options.ts` = 3;
- `rg -c "repop" tests/helpers/ai-world.ts` = 14 and `rg -c "repopRates" tests/helpers/ai-world.ts` = 5;
- `rg -c "Universe.m:6410" FIDELITY.md` = 2.

No production caller passes `repop`: `rg -n "repop" src/app/session/sim-driver.ts` finds nothing. No twin hash moved: the full suite passed with every pinned hash.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The re-arm is a constant 2401 ticks, not `wakeTickAfter(tick, 20)`**

- **Found during:** Task 1
- **Issue:** The plan's action re-arms at `nextTick = wakeTickAfter(tick, 20)`, and its truth says "then every 2401 ticks". These two disagree. For some fire ticks `tick / 120 + 20` rounds in float64 below the next whole tick, and the result is 2400. Measured: a fire at tick 1070 gave 3470. Oolite's timer is reset to 20 and counted down by 1/120 s a frame in float64, and it first drops below zero on the 2401st frame every time (checked with the same float64 arithmetic).
- **Fix:** `REPOPULATION_PERIOD_TICKS = wakeTickAfter(0, 20)` (2401), and `nextTick = min(tick + period, MAX_UINT32)`. The arming keeps `wakeTickAfter(tick, 20 * u)`. This follows the truth and Oolite's cadence. The overshoot case in the clock test failed against the plan's formula and passes against this one.
- **Files modified:** `src/sim/world/population/repopulate.ts`
- **Commit:** `0e585ff0`

**2. [Rule 2 - Missing functionality] `StepOptionsInput.population` carries the traffic content**

- **Found during:** Task 2
- **Issue:** The plan gives `buildStepOptions` a `repop` boolean and has it check "traffic and the AI on". The input had no traffic signal, no population records, no `AutoAiTable` and no layout, and the lane lengths of `SystemFacts` need the layout.
- **Fix:** `population?: RepopulationStepContent` (`records`, `autoAi`, `lanes`), present only with traffic on. The facts need `repop === true`, `population` and `ai`. 26-12 passes `population` from `npcTraffic` and the live layout.
- **Files modified:** `src/app/session/step-options.ts`, `tests/helpers/ai-world.ts`
- **Commit:** `27639e5a`

**3. [Rule 3 - Blocking] The FIDELITY row's text sits in the Mechanic cell**

- **Found during:** Task 3
- **Issue:** The contract test requires a faithful row's fidelity cell to be exactly `faithful`.
- **Fix:** The explanation moved into the Mechanic cell, as E-385 does.
- **Files modified:** `FIDELITY.md`
- **Commit:** `dc4c9506`

---

**Total deviations:** 3 auto-fixed (1 bug in the plan's formula, 1 missing input, 1 format).
**Impact on plan:** None on scope. Deviation 1 changes the plan's formula to the one its own truth and Oolite's cadence require. The orchestrator may want the model consensus to confirm it, because the plan text names `wakeTickAfter(tick, 20)`.

## Issues Encountered

- The worktree guard refused compound shell commands that named the checkout path, so some steps were split into separate commands. A scratch directory mounted into Docker was created root-owned, so the scratch files moved to `/tmp/26-06-executor/s2`.
- The remote verify waited about 15 min on the shared lock (26-04 and 26-07 runs).

## Notes for later plans

- 26-08: fill `gates` in `repopulate` (the `void facts;` line marks where the facts start to be read), using the roll from the event: `gateDraw(world.worldSeed, roll, g, s)`. Roll 0 is never a fire.
- 26-09: `npc?.repopulation` is the record for `releasePending`.
- 26-12: in `sim-driver.ts`, pass `population: { records: npcTraffic.populationRecords, autoAi: npcTraffic.ai.autoAiMap, lanes: liveLayout }` and `repop`.
- CHANGELOG: no entry. Nothing user-visible changes, because no production caller sets `repop`.

## Known Stubs

- `src/sim/world/population/repopulate.ts`: `gates: []` and `void facts;`. This is intentional: the plan says the list stays empty until 26-08 rolls the gates. It does not block this plan's goal, which is the clock.

## Threat Flags

None. T-26-13 is mitigated: a fire always moves `nextTick` 2401 ticks past the fire tick. T-26-29 is mitigated: `repop` defaults to false, and tests cover the default, repop off, traffic off and AI off.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (SKILL.md files); vitest and javascript-testing-expert (Skill tool).

## Self-Check: PASSED

- Files: `src/sim/world/population/repopulate.ts` and `tests/sim/world/population/repop-clock.test.ts` exist.
- Commits: d1784e23, 0e585ff0, 22dd040e, 27639e5a and dc4c9506 are in `5a0dc438..HEAD` (5 commits).
