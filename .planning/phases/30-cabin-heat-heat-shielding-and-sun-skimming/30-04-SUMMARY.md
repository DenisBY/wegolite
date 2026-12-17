---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 04
subsystem: simulation
tags: [sun-skim, fuel-scoops, fuel, events, step-options, replay, determinism, fidelity]

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: the player's heat step, the jump tick that skips it, the partial fuel unit that ends at docking, the heat insulation fact (plans 30-01 to 30-03)
  - phase: 27-seams
    provides: combat.fuelAccumulator with its bound MAX_FUEL_ACCUMULATOR
  - phase: 24-cargo-scooping
    provides: scoopFittingFor and providesCargoScoop, the live scoop fact of the step options
provides:
  - "stepPlayerSkim: Oolite's skim block for one tick, whole tenths that fit into the tank"
  - "isSkimming(position, speed, sun, fact): does fuel flow now, for the signs of plan 30-05"
  - "SkimFacts and CombatOptions.skim, built by buildStepOptions whenever the scoop fact is there, with or without a jump target"
  - "the event kind fuelScooped, without a payload, one for each whole tenth, routed to damageFlow"
  - "addScoopedFuel(profile): the one rule by which a scooped tenth fills the tank"
  - "runTickScript options profile and flightStart, results fuel and fuelScoopedTicks"
  - "FIDELITY E-417, faithful"
affects: [30-05, 30-06, 30-08]

actuals:
  tokens: 273561
  tasks: 2
  commits: 2
plan_head_before: e0ae6df6e615f6007a1610915e324b69eb5faac7
plan_head_after: 03944c8315f1467ac97c973507225db6723d00f4

tech-stack:
  added: []
  patterns:
    - "Fuel crosses from the simulation to the profile as one event per whole tenth, added before the next fixed step by one shared function"
    - "A replay starts in flight with its own profile through applyFlightStart, the function the session's seam start uses"

key-files:
  created:
    - tests/app/session/sun-skim.scenario.test.ts
    - tests/app/session/event-router-heat.test.ts
  modified:
    - src/sim/combat/heat.ts
    - src/sim/combat/constants.ts
    - src/sim/combat/step.ts
    - src/sim/events.ts
    - src/sim/player/outfitting.ts
    - src/app/session/step-options.ts
    - src/app/session/event-router.ts
    - tests/sim/combat/heat.test.ts
    - tests/sim/combat/heat.property.test.ts
    - tests/sim/combat/constants.test.ts
    - tests/sim/heat-cadence.test.ts
    - tests/sim/player/outfitting.test.ts
    - tests/app/session-order.test.ts
    - tests/app/session/step-options.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/helpers/tick-script.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "Sun skimming fills the profile's tank by one event per tenth (Phase 30, D-11): PROJECT.md row and FIDELITY E-417 added"

patterns-established:
  - "addScoopedFuel is the only writer of scooped fuel, in live play and in the replay"

requirements-completed: [DEATH-05, QUAL-16]

coverage:
  - id: D1
    description: "A ship with working Fuel Scoops and an empty tank at 1.12 sun radii and 350 m/s gains the first tenth on step 35 and the 70th on step 2401, gains nothing more, and a jump that was refused starts"
    requirement: DEATH-05
    verification:
      - kind: unit
        ref: "tests/app/session/sun-skim.scenario.test.ts#a ship with an empty tank that skims the sun at 350 m/s"
        status: pass
    human_judgment: false
  - id: D2
    description: "No scoops, damaged scoops, 1.16 radii or speed 0 give no fuel; neither does a point at exactly 0.75, a full tank or the tick of a jump"
    requirement: DEATH-05
    verification:
      - kind: unit
        ref: "tests/app/session/sun-skim.scenario.test.ts#a ship that gains nothing"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/heat.test.ts#stepPlayerSkim"
        status: pass
    human_judgment: false
  - id: D3
    description: "The same hashes, the same step of each of the 70 tenths and the same fuel at 30, 60 and 144 Hz; the live driver and the Node replay agree on fuel, ticks and hash"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/sim/heat-cadence.test.ts#the skim over the sun across frame rates (QUAL-16, DEATH-05)"
        status: pass
      - kind: unit
        ref: "tests/app/session/tick-parity.test.ts#the sun skim's twin (plan 30-04, DEATH-05, D-11)"
        status: pass
    human_judgment: false

duration: 47min
completed: 2026-12-17
status: complete
---

# Phase 30 Plan 04: Sun Skimming Summary

**With working Fuel Scoops a ship nearer to the sun than 1.1547 sun radii collects 0.010 tenths of a light year for each metre flown; each whole tenth crosses to the profile as one `fuelScooped` event before the next fixed step, so the tank stops at exactly 70 and the jump works again.**

## Performance

- **Duration:** about 47 min (remote gates included)
- **Started:** 2026-12-17T21:08Z
- **Completed:** 2026-12-17T21:55Z
- **Tasks:** 2 of 2
- **Files:** 21 (2 created)

## Accomplishments

- `stepPlayerSkim` runs Oolite's block (`PlayerEntity.m:2643-2653`) between the recharge and the cabin step, with a float32 partial unit and a loop that the room in the tank bounds.
- `isSkimming` answers "does fuel flow now" without an event, for plan 30-05.
- The skim fact travels in the combat options whenever the scoop fact does. The sim driver needed no change.
- The router adds each tenth through `addScoopedFuel`, without a message. The Node replay uses the same function.
- The steps of all 70 tenths are pinned at three frame rates. The literals were measured once and equal the count by hand, step `floor(240 k / 7)` for the k-th tenth.

## Task Commits

1. **Task 1: empty tank, skim the sun, jump** - `5ea1892d` (feat)
2. **Task 2: the same fuel at every frame rate and in the replay, and the documents** - `03944c83` (test, with the FIDELITY and PROJECT.md rows)

## Verification

| Check | Result |
|-------|--------|
| Task 1 verify | 107 files, 2239 tests passed; lint and typecheck exit 0 |
| Task 2 verify (plus two contract and guard files) | 8 files, 121 passed, 1 skipped (it needs `OOLITE_SRC`); lint and typecheck exit 0 |
| FIDELITY excerpts against the pinned tree `7437f22` (`OOLITE_SRC`) | 24 passed |
| Remote `verify` on `03944c83` | exit 0 in 858 s: 544 files passed, 1 skipped; 18208 tests passed, 175 skipped; second Vitest run 348 passed; 33 browser tests passed |
| Remote `test` on `03944c83` | exit 0 in 623 s: 544 files passed, 1 skipped; 18208 tests passed, 175 skipped; second Vitest run 348 passed |
| `package.json`, lock file, goldens, acceptance, generated content against `72a6ff36` | no change |

## Pins that moved

None. No pinned hash, golden or fixture moved.

## Guard mutations

Each ran on a scratch copy outside the repository, mounted read-only over the file; the copies are deleted.

| Mutation | Result |
|----------|--------|
| the router arm of `fuelScooped` removed | the scenario never leaves 0 tenths (3 failed, 4 passed) |
| the scenario's options built once per flight | the events go on: 87 instead of 70 (1 failed) |
| `sim-driver.ts` dispatches the events after the frame | only the two-steps case fails, on the partial unit: 0.0483 instead of 0.0192 |
| `addScoopedFuel` removed from `tick-script.ts` | the parity case fails: 10 tenths instead of 18 |

## Decisions Made

PROJECT.md has the new row "Sun skimming fills the profile's tank by one event per tenth (Phase 30, D-11)". FIDELITY has the row and excerpt E-417, `faithful`. E-418 and E-419 stay free for plan 30-05.

## Deviations from Plan

**1. [Process] The property and cadence tests of Task 2 came after the code they test**
- The code is Task 1's, as the plan splits it, so these tests had no failing first run of their own against missing behaviour. The first run of the cadence test failed only on the literals that were still empty.

**2. [Rule 2 - Documentation] FIDELITY cells follow the moved lines**
- The cells that cite `heat.ts`, `step.ts`, `outfitting.ts` and `event-router.ts` below the inserted lines moved with their text. Cells that already pointed at an unrelated line keep pointing at that same line.
- **Commit:** `03944c83`

**3. [Note] Additions beyond the plan's list**
- `tests/sim/combat/constants.test.ts` pins the three new constants beside the older ones.
- `tick-script.ts` also passes the heat insulation of the profile, as the session does, because a script may now bring a profile with a shield. For a New game it is 1, the default.

**Impact:** none on the plan's goal.

## Issues Encountered

The first two versions of the hostile-input generator almost never filled a part of the tank, and the test's own check against a vacuous property caught it. The generator now draws steps of some seconds; no assertion was loosened.

## Known Stubs

None. `isSkimming` has no caller in `src/` until plan 30-05 reads it for the HUD.

## Threat Flags

None. T-30-08, T-30-09 and T-30-10 have the mitigations and tests of the plan.

## User Setup Required

None.

## Next Phase Readiness

- Plan 30-05: `isSkimming` takes the same `SkimFacts` that `buildStepOptions` puts into `combat.skim` (`working`, `fuel`, `capacity`). It is false at or below 0.1 m/s and with a full tank. Do not drive a sign from `fuelScooped`.
- `stepPlayerSkim` leaves the partial unit between 0 and 1, both included. It stays when the tank is full, over a jump, and outside the zone; docking clears it.
- The acceptance runs that AGENTS.md asks for after a change under `src/sim/combat/**` were not run here; plan 30-08 runs them for plans 30-01 to 30-08.

## Self-Check: PASSED

`tests/app/session/sun-skim.scenario.test.ts` and `tests/app/session/event-router-heat.test.ts` exist; the commits `5ea1892d` and `03944c83` are ancestors of HEAD. The prohibitions hold: `addScoopedFuel` is the only writer of scooped fuel and never goes past 70 or writes a fraction, no message or sound reads `fuelScooped`, the skim loop is bounded by the room in the tank, and no code names the trade-in factor or hull wear (the doc comment says only that our ship does not wear).
