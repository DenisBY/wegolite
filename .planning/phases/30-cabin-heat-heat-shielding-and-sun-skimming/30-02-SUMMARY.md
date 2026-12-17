---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 02
subsystem: simulation
tags: [combat, cabin-heat, atmosphere, float32, docking, property-tests, cadence, fidelity]

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: stepPlayerCabin with its friction input, the heat record and the source rule of a heat death (plan 30-01)
  - phase: 27-seams
    provides: the state fields fuelAccumulator and airResistanceFactor, and the tripwire that guarded them
provides:
  - "airResistanceAt(position, planet): Oolite's air factor from the height over the planet, 5,000 m deep"
  - "airFriction(airResistanceFactor): half the factor, 0 strictly below 0.005 as a float32"
  - "stepPlayerHeat uses the air factor that the step before left, then writes its own"
  - "dockReset clears the partial fuel unit and the air factor; a jump clears the air factor"
  - "heat.property.test.ts: hostile input and a float32 reference for the heat kernels"
  - "heat-cadence.test.ts: scenarios replayed at 30, 60 and 144 Hz"
affects: [30-03, 30-04, 30-06, 30-08]

actuals:
  tokens: 67288
  tasks: 2
  commits: 2
plan_head_before: 54637510bc6a0f4b6175dacc2e2d470e6132fdc0
plan_head_after: c8fe52f7eb744c70d15faea72ace48b00ce31325

tech-stack:
  added: []
  patterns:
    - "One helper owns the air factor; the heat rule and the sun glare both read it"
    - "A property compares the kernel with a float32 reference written from Oolite's lines, bit for bit"

key-files:
  created:
    - tests/sim/combat/heat.property.test.ts
    - tests/sim/heat-cadence.test.ts
  modified:
    - src/sim/world/atmosphere.ts
    - src/render/bodies/sun-glare.ts
    - src/sim/combat/constants.ts
    - src/sim/combat/heat.ts
    - src/sim/combat/step.ts
    - src/sim/combat/state.ts
    - tests/sim/combat/constants.test.ts
    - tests/sim/combat/heat.test.ts
    - tests/sim/combat/heat-death.test.ts
    - tests/sim/combat/state.test.ts
    - tests/sim/v6-player-cadence.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-12-14-player-heat-fuel-persistence.md
  deleted:
    - tests/guards/player-heat-fuel-persistence-tripwire.test.ts

key-decisions:
  - "The partial fuel unit and the air factor end at docking (Phase 30): PROJECT.md row and FIDELITY E-415 added"

patterns-established:
  - "heat-cadence.test.ts takes a HeatScenario, so a later plan adds its scenario beside BURN"

requirements-completed: [DEATH-08, DEATH-07, QUAL-16]

coverage:
  - id: D1
    description: "Below 5,000 m a dive at 350 m/s burns the ship up before the ground, and a dive at 50 m/s reaches the ground"
    requirement: DEATH-08
    verification:
      - kind: unit
        ref: "tests/sim/combat/heat-death.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The air acts at exactly 4,950 m and does nothing above it; after a jump the air factor is 0"
    requirement: DEATH-08
    verification:
      - kind: unit
        ref: "tests/sim/combat/heat.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "A docked session hashes like the same state rebuilt from its save"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/sim/combat/state.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "The heat kernels give a finite temperature for any input and equal the float32 reference bit for bit for plausible input"
    requirement: DEATH-07
    verification:
      - kind: unit
        ref: "tests/sim/combat/heat.property.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "The atmospheric burn gives the same hashes and the same death step, 1167, at 30, 60 and 144 Hz"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/sim/heat-cadence.test.ts"
        status: pass
    human_judgment: false

duration: 48min
completed: 2026-12-17
status: complete
---

# Phase 30 Plan 02: Cabin heat in the air Summary

**Below 5,000 m over the planet the cabin heats by speed times Oolite's air friction, so a 350 m/s dive burns up before the ground while a 50 m/s dive reaches it; docking clears the two heat and fuel fields that no save holds.**

## Performance

- **Duration:** 48 min (remote gates included)
- **Started:** 2026-12-17T19:28:05Z
- **Completed:** 2026-12-17T20:16Z
- **Tasks:** 2 of 2
- **Files:** 18 (2 created, 14 modified, 1 deleted, 1 todo moved)

## Accomplishments

- `airResistanceAt` ports the factor of `OOPlanetEntity.m:513-514, 568`: 1 at the ground, 0 at 5,000 m and above, from the ship's height. The sun glare reads the same helper; its test file is unedited and passes.
- `airFriction` ports `PlayerEntity.m:2471-2477`: half the factor, and 0 strictly below 0.005. Both sides are float32, so the air still acts at exactly 4,950 m.
- `stepPlayerHeat` uses the factor that the step before left and then writes its own, as Oolite does. A jump sets the factor to 0.
- `dockReset` clears `fuelAccumulator` and `airResistanceFactor`, so a docked session hashes like the state rebuilt from its save. A behaviour test replaces the source-text tripwire, and its todo is closed.
- The property tests check the kernels with hostile input and against a float32 reference. The cadence test replays the burn at 30, 60 and 144 Hz: the same hashes, and death on step 1167 as `heat/planet`.

## Task Commits

1. **Task 1: the air over the planet and the docking reset** - `6534cf29` (feat)
2. **Task 2: the properties and the cadence proof** - `c8fe52f7` (test)

Task 1's tests were written first: 30 failed and 179 passed before the code existed. That red run has no commit of its own.

## Pins that moved

None. No pinned hash, golden, acceptance threshold or frozen file changed, as the plan predicted. The last-value case of `v6-player-cadence.test.ts` now expects the air factor 0 after docking, which the plan names.

## Verification

All runs are in Docker. Both remote runs are on `c8fe52f7`, the commit with all code, test and document changes.

| Check | Result |
|-------|--------|
| Task 1 verify | 2028 passed, 1 skipped; lint and typecheck exit 0 (final run, with the Task 2 files present) |
| Task 2 verify | 16 passed; lint and typecheck exit 0 |
| FIDELITY excerpts against the pinned tree (`OOLITE_SRC`) | 24 passed |
| remote `verify` | exit 0 in 850 s: 18131 unit tests passed, 175 skipped; the second Vitest run 348 passed; 33 browser tests passed |
| remote `test` | exit 0 in 617 s: 18131 passed, 175 skipped; then 348 passed |
| `git diff --quiet 72a6ff36 -- tests/render/sun-glare.test.ts tests/sim/world/stellar-cadence.test.ts` | exit 0 |
| `git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` | prints nothing |

The first run of Task 1's verify had one failure: `entity-shadows-tripwire.test.ts` wanted the FIDELITY cell of the sun-glare row to follow a moved line. The cell was corrected, and the rerun passed.

### Guard mutations

Each ran on a scratch copy outside the repository; the copies are deleted.

| Mutation | Result |
|----------|--------|
| `airResistanceAt` uses the drawn shell's 500 m | fails 5 cases of `heat-death.test.ts`, the 350 m/s dive included |
| `dockReset` without the fuel line, or without the air line | fails the docked-session case of `state.test.ts` |
| `step.ts` writes the air factor while docked | fails the same case |
| each `Math.fround` of `stepPlayerCabin` removed, one at a time (11 sites) | the reference property finds a counterexample for 10; `Math.fround(friction)` survives |

`Math.fround(friction)` survives because `airFriction` already returns a float32, so it changes nothing for that input. The removal of `Math.fround(temperature)` survived at first too: the property only drew cabins that were float32 already. It now draws doubles, as a laser hit leaves them, and catches it.

## Decisions Made

PROJECT.md has the new row "The partial fuel unit and the air factor end at docking (Phase 30)". The row "Cabin heat near the sun and in the air" now names plans 30-01 and 30-02. FIDELITY has E-414 (the air rule, faithful) and E-415 (the docking reset, a divergence).

## Deviations from Plan

**1. [Measured] Two numbers of RESEARCH hold only without the sun's warmth**
- The first tests expected a cabin peak of 145 in the 50 m/s dive, and a level flight at 350 m/s that never passes 256 above 3,983 m. Both failed at Lave.
- RESEARCH 5.3's model takes the outside temperature as 0. At Lave's planet it is 10.86 degrees, which moves the level-flight limit to about 4,013 m. Without the sun the limit is between 3,981 and 3,983 m, as RESEARCH says.
- A straight 50 m/s dive peaks at 122 to 124 without the sun and 132 to 134 at Lave. I did not find where 145 comes from; a slanted dive is likely, but not confirmed.
- The code was not changed for this. The tests for these numbers use a layout with the sun 1e12 m away and a hand-derived peak of 122.2 ± 1. The plan's truths hold: the fast dive burns up, the slow one lands.

**2. [Rule 2 - Documentation] FIDELITY cells follow the moved lines**
- The cells of E-46, E-359 and the sun-glare row (E-245) point at the new lines.
- **Commit:** `6534cf29`

**3. [Note] The glare factor for a broken planet**
- `insideAtmosphereFraction` now gives 0 for a planet without a finite positive radius. No real layout has one.

## Issues Encountered

Seen and left alone, because they predate this plan: the cell of E-47 and several older cells for `step.ts` point at unrelated lines.

Not run here: the acceptance runs that AGENTS.md asks for after a change under `src/sim/combat/**` and `src/sim/world/**`. Plan 30-08 runs all three, and its result covers plans 30-01 to 30-08. The mutation "a line added to an unedited guard file" was not repeated; plan 30-01 showed that such a diff exits 1.

## Known Stubs

The insulation is still the constant `PLAYER_HEAT_INSULATION`. Plan 30-03 reads it from the equipment.

## User Setup Required

None.

## Next Phase Readiness

- 30-03 replaces the constant insulation. The wind term, the cooling and the threshold already take it as an input.
- 30-04 writes `combat.fuelAccumulator`. Docking already clears it, and a jump keeps it. Its skim scenario goes beside `BURN` in `tests/sim/heat-cadence.test.ts`.
- 30-06 can read `airFriction(combat.airResistanceFactor)` for a warning; a positive value means that the air heats the ship.

## Self-Check: PASSED

The two created files exist, the tripwire is gone, the todo is in `completed/`, and both commits are ancestors of HEAD. The air friction uses the 5,000 m height, never the 500 m shell, and the ship's height, never the camera's.
