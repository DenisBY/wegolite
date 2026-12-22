---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 03
subsystem: simulation
tags: [heat-shielding, outfitting, f3, insulation, cabin-heat, fidelity, step-options]

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: stepPlayerCabin, stepPlayerHeat and heatSource with the insulation as an input, the air friction (plans 30-01, 30-02)
  - phase: 27-seams
    provides: EQ_HEAT_SHIELD as a single-instance, damageable key that a save may hold
provides:
  - "heatInsulationFor(equipment, damaged): 1 bare, 2 with a working External Heat Shielding, damaged wins"
  - "EQ_HEAT_SHIELD in the visible F3 list, after Remove Missile, bought through checkFit and applyFit and repaired through checkRepair and applyRepair"
  - "the optional heatInsulation of the combat step options, filled by sim-driver from the live profile on every step"
  - "playerInsulation: a value that is not finite or below 1 counts as 1"
  - "the trailing insulation parameter of applyLedger and routeDamage (default 1): the hit heat is divided by it"
  - "FIDELITY E-416 for the insulation, one timing divergence"
affects: [30-06, 30-08]

actuals:
  tokens: 244240
  tasks: 2
  commits: 3
plan_head_before: b46ea8d86e41592541916a36904ef245816010bb
plan_head_after: a59433bcc8b765b5c2b9a38925f2d15c69f60400

tech-stack:
  added: []
  patterns:
    - "A live fact of the step options is derived from the profile by one helper beside the item's lists, as for the cargo scoop"
    - "The insulation is read once for each fixed step and passed to every heat rule of that step as one number"

key-files:
  created:
    - tests/app/session/heat-shield.scenario.test.ts
  modified:
    - src/sim/player/outfitting.ts
    - src/app/session/step-options.ts
    - src/app/session/sim-driver.ts
    - src/app/session/probe-publisher.ts
    - src/persistence/save.ts
    - src/sim/combat/step.ts
    - src/sim/combat/ledger.ts
    - src/sim/combat/shields.ts
    - src/sim/combat/heat.ts
    - tests/sim/player/outfitting.test.ts
    - tests/ui/station-outfitting.test.ts
    - tests/app/session/step-options.test.ts
    - tests/app/session/sim-driver.test.ts
    - tests/sim/combat/shields.test.ts
    - tests/sim/combat/ledger.test.ts
    - tests/sim/combat/heat.property.test.ts
    - tests/sim/combat/npc-fire.test.ts
    - tests/guards/damaged-equipment-in-use.test.ts
    - tests/e2e/station.spec.ts
    - tests/e2e/autosave.spec.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "The player's heat insulation is read once for each fixed step (PROJECT.md row 'Cabin heat near the sun and in the air' gains the sentence; FIDELITY E-416)"

patterns-established:
  - "heatInsulationFor is the one place that decides the player's insulation; the key EQ_HEAT_SHIELD stays spelled in outfitting.ts only"

requirements-completed: [CBT-13]

coverage:
  - id: D1
    description: "F3 sells External Heat Shielding for 1,500 credits from raw tech level 4 (Lave included), once, after Remove Missile; a purse of exactly 15,000 decicredits buys it and one less does not"
    requirement: CBT-13
    verification:
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#External Heat Shielding (Phase 30, CBT-13)"
        status: pass
      - kind: unit
        ref: "tests/ui/station-outfitting.test.ts#External Heat Shielding at F3 (Phase 30, CBT-13)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/station.spec.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "With the shield every heat term halves: at 1.10 sun radii the cabin reads 85.21 after 30 s instead of 109.77, the sun starts to heat at 2.50 radii instead of 3.54, a 350 m/s dive burns up at 640 m instead of 1,762 m, and a laser hit heats by half"
    requirement: CBT-13
    verification:
      - kind: unit
        ref: "tests/app/session/heat-shield.scenario.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/shields.test.ts#routeDamage"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/npc-fire.test.ts#a hit that spills into energy heats the cabin half as much"
        status: pass
    human_judgment: false
  - id: D3
    description: "A shield damaged in one step insulates nothing in the next, F3 offers its repair from raw 3 at half price, and the repaired shield insulates again; a second hit of the step that breaks it still heats by half"
    requirement: CBT-13
    verification:
      - kind: unit
        ref: "tests/app/session/heat-shield.scenario.test.ts#a shield that breaks and is repaired"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/ledger.test.ts#applyLedger laser heat and the insulation (CBT-13)"
        status: pass
      - kind: unit
        ref: "tests/app/session/sim-driver.test.ts#should hand the live profile's heat insulation to the next step"
        status: pass
    human_judgment: false

duration: 70min
completed: 2026-12-17
status: complete
---

# Phase 30 Plan 03: Heat Shielding at F3 Summary

**External Heat Shielding is sold at F3 for 1,500 credits and halves every heat term while it works: the cabin reads 85.21 instead of 109.77 after 30 s at 1.10 sun radii, a 350 m/s dive burns up at 640 m instead of 1,762 m, and a damaged shield insulates nothing until it is repaired.**

## Performance

- **Duration:** about 70 min (remote gates included)
- **Started:** 2026-12-17T20:14Z
- **Completed:** 2026-12-17T21:25Z
- **Tasks:** 2 of 2
- **Files:** 24 (1 created, 23 modified)

## Accomplishments

- `heatInsulationFor(equipment, damaged)` gives exactly 1 or exactly 2: the base `PLAYER_HEAT_INSULATION` plus 1 while the shield is fitted and not damaged, and a key held in both lists counts as damaged (`oolite-equipment-control.js:229-239`). The key is spelled only in `outfitting.ts`.
- `EQ_HEAT_SHIELD` joined `VISIBLE_EQUIPMENT_KEYS` after Remove Missile. No new purchase code: the row goes through `checkFit`, `applyFit`, `checkRepair` and `applyRepair`, so the price, the raw tech level 4 (repair from 3) and the single-instance rule are the existing ones.
- The combat step options carry an optional `heatInsulation`. `sim-driver.ts` fills it from the live profile on every step beside the scoop, `buildStepOptions` passes it on, and `step.ts` hands one number (`playerInsulation`: not finite or below 1 reads as 1) to the cabin step, `heatSource` and `applyLedger`.
- `routeDamage` divides the laser-hit heat by the insulation (`ShipEntity.m:11432-11440`, `PlayerEntity.m:5673`); the shield and energy losses are untouched.
- The scenario test buys the item through `applyFit`, builds the options through `buildStepOptions` as the session does and flies `stepSim`: 85.21 against 109.77 at 1.10 radii, the sun starting to heat at 3.5 radii bare and 2.5 with the shield, and the dive.

## Task Commits

1. **Task 1: end-to-end "buy the shield, fly to the sun, stay cooler" (tracer)** - `a4e25909` (feat)
2. **Task 1 follow-up: type the combat options of a test** - `9d570e24` (fix)
3. **Task 2: sold, damaged and repaired like any other item** - `a59433bc` (test, with the FIDELITY and PROJECT.md rows)

The tracer gate (verify only, no human check) was met by the Task 1 verify: 2649 tests in the plan's list, lint and typecheck, then the remote `verify` after the last commit.

## Pins that moved

None. No hash, golden, fixture or acceptance threshold moved; `package.json`, `package-lock.json`, `tests/golden`, `tests/acceptance` and `src/content/generated` are untouched (`git diff --name-only 72a6ff36 -- ...` prints nothing). The commits touch neither `tests/app/session/tick-parity.test.ts` nor `tests/e2e/combat.spec.ts`, nor the two guard files `v25-seams-tripwire.test.ts` and `player-death-producer.test.ts`.

## Verification

All runs are in Docker; Vitest is 5.1.2 in every remote run. The two remote runs are on `a59433bc`, the commit with all code, test and document changes.

| Check | Result |
|-------|--------|
| Task 1 verify (plan's list: scenario, step-options, sim-driver, station-controller, ui, sim/player, sim/combat, guards) | exit 0: 121 files, 2649 passed; lint exit 0; typecheck exit 0 |
| Task 2 verify (ledger, station-outfitting, scenario, station-controller, guards, fidelity contract) with `OOLITE_SRC` on the pinned tree (`git archive 7437f22 src Resources/Scripts Resources/Shaders`) | exit 0: 52 files, 867 passed, the verbatim excerpt check ran (not skipped); lint exit 0; typecheck exit 0 |
| remote `verify` on `a59433bc` | exit 0 in 852 s: 18163 unit tests passed, 175 skipped (542 files passed, 1 skipped); second Vitest run 348 passed; 33 browser tests passed |
| remote `e2e` with `station.spec.ts` and `autosave.spec.ts` on `a59433bc` | exit 0 in 334 s: 33 passed |
| `git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` | prints nothing |

`verify` contains the full unit suite, so no separate remote `test` run was made, as the brief says.

### Dive heights

The code measured 1,762.5 m (bare) and 639.6 m (shield), against RESEARCH 5.3's 1,765 m and 643 m. The test pins 1,765 within 30 m and 643 within 5 m. The scenario uses a layout with the sun 1e12 m away, as `heat-death.test.ts` does, because RESEARCH's numbers assume an outside temperature of 0 and Lave's planet has 10.86 degrees.

### Guard mutations

Each ran on a scratch copy outside the repository, mounted read-only over the file; the copies are deleted.

| Mutation | Result |
|----------|--------|
| `sim-driver.ts` does not pass the fact | fails the new case of `sim-driver.test.ts` (1 failed, 98 passed) |
| `routeDamage` divides by 1 instead of the insulation | fails the new case of `shields.test.ts` and the one of `ledger.test.ts` |
| `step.ts` does not pass the insulation to `applyLedger` | fails the new twin in `npc-fire.test.ts` |
| the helper ignores the damaged list | fails the forged-profile case of the scenario (T-30-05); a first, weaker mutation that left the `damaged` clause as dead code survived the scenario and was caught only by `outfitting.test.ts`, so the forged case was added |

## Decisions Made

PROJECT.md: the row "Cabin heat near the sun and in the air" gains one sentence (the insulation is read once for each fixed step, so a shield that a hit breaks still counts for the later hits of that step) and names plan 30-03. FIDELITY E-416 quotes that sentence as its divergence; E-45's mechanic names the division by the insulation and its cell points at the division line.

## Deviations from Plan

**1. [Rule 3 - Blocking] A typecheck error in a test I added to Task 1**
- **Found during:** Task 2 (the final typecheck)
- **Issue:** `tests/sim/combat/npc-fire.test.ts` is not in the plan's file list. I added a twin there because no other test drives a real NPC hit through `resolveShots` into the ledger, so the mutation "step.ts drops the insulation" would have survived. Under `exactOptionalPropertyTypes` its spread of `options().combat` did not type.
- **Fix:** the options are written out in full. The Task 1 commit was already made, so the fix is its own commit.
- **Files modified:** `tests/sim/combat/npc-fire.test.ts`
- **Commit:** `9d570e24`

**2. [Rule 2 - Documentation] FIDELITY cells follow the moved lines**
- The 26 cells that cited lines of `shields.ts`, `ledger.ts`, `step.ts`, `outfitting.ts` and `sim-driver.ts` below the lines I inserted now point at the same text again (found by comparing the base line's text with the new file, one unique match each). E-45's cell points at the division line.
- **Commit:** `a59433bc`

**3. [Note] The shield describe block of `station-outfitting.test.ts` is in the Task 2 commit**
- The plan puts the pinned lists in Task 1 and the new describe block in Task 2; I kept that split, so the Task 1 commit has the three pinned lists and the Task 2 commit the block.

**4. [Note] Added tests beyond the plan's list**
- `heat.property.test.ts` also gets a totality property for `playerInsulation` and feeds `stepPlayerHeat` a hostile insulation through it.
- `outfitting.test.ts` has the edge probes of CBT-13 (boundary at raw 3 and 4 and at 15,000 and 14,999 decicredits, ordering, empty, precision).

**Total deviations:** 1 auto-fixed (Rule 3), 1 documentation (Rule 2). **Impact:** none on the plan's goal.

## Issues Encountered

- The first mutation for the damaged list (a no-op rewrite of the expression) was a bad mutation, not a weak test; the second one removed the clause and the forged-profile case caught it.
- The Docker mount of a scratch test file left an empty `tests/scratch-dive.test.ts` in the worktree and the compose volume left an empty root-owned `node_modules` directory; both were removed (the second with the host's `rmdir`), and `git status` is clean.

## Known Stubs

None. `PLAYER_HEAT_INSULATION` is now only the base of the two insulations and the default of the new trailing parameters.

## Threat Flags

None. The only new input is the insulation number in the step options, which the step reads as at least 1 and finite (T-30-07); the profile boundary (T-30-05) and the purchase path (T-30-06) have tests as the plan asks.

## User Setup Required

None.

## Next Phase Readiness

- Plan 30-08 gives NPC ships insulation values between 4.33 and 6 through the same kind of number; `heatSource`, `stepPlayerCabin` and the thresholds already take it as an input.
- Plan 30-06 can read `heatInsulationFor` for the first-use hint texts if they should differ with the shield; none is needed now.
- The acceptance runs that AGENTS.md asks for after a change under `src/sim/combat/**` were not run here; plan 30-08 runs all three and its result covers plans 30-01 to 30-08.

## Self-Check: PASSED

`tests/app/session/heat-shield.scenario.test.ts` exists; the three commits `a4e25909`, `9d570e24` and `a59433bc` are ancestors of HEAD; the prohibitions hold: the key `EQ_HEAT_SHIELD` is spelled in `src/` only in `outfitting.ts` and in an older comment of `world/limits.ts` (the guard `v25-seams-tripwire` is green and unedited), no shield, energy or damage amount reads the insulation, and a damaged or missing shield gives 1.
