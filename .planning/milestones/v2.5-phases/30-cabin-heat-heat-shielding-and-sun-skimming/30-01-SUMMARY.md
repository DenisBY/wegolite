---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 01
subsystem: simulation
tags: [combat, cabin-heat, sun, float32, death, game-over, fidelity]

requires:
  - phase: 29-planet-and-sun-contact
    provides: the culprit keys planet and sun, the contact records and the cause line as a switch over every damage kind
  - phase: 27-seams
    provides: the damage kind heat, MAX_SHIP_TEMPERATURE and the tripwire that guarded the kind
provides:
  - "outsideTemperature, stepPlayerCabin and stepPlayerHeat: Oolite's cabin rule near the sun, as a float32"
  - "routeHeatDamage and the heat branch of applyLedger for the player"
  - "the source rule of a heat death: planet below 10 km, else the sun while it heats, else no body"
  - "the layout parameter and heatRecords of stepPlayerCombat, the trailing heatRecords of resolveShots"
  - "two game-over lines, Burned up near the sun and Burned up in the atmosphere"
affects: [30-02, 30-03, 30-04, 30-07, 30-08]

actuals:
  tokens: 102530
  tasks: 2
  commits: 3
plan_head_before: 8b61dd32d9f6470b58b1b0af32620b40a74b7a75
plan_head_after: bbe51c72481a4bdc78fabc9fa08e7d0e7a9025e7

tech-stack:
  added: []
  patterns:
    - "Math.fround stands exactly where Oolite's C code stores or casts to a float"
    - "The heat step returns a HitRecord; only the ledger turns it into damage and death"

key-files:
  created:
    - src/sim/combat/heat.ts
    - tests/sim/combat/heat.test.ts
    - tests/sim/combat/heat-death.test.ts
  modified:
    - src/sim/combat/constants.ts
    - src/sim/combat/shields.ts
    - src/sim/combat/state.ts
    - src/sim/combat/ledger.ts
    - src/sim/combat/step.ts
    - src/sim/sim.ts
    - src/sim/events.ts
    - src/ui/game-over.ts
    - tests/sim/combat/constants.test.ts
    - tests/sim/combat/ident.test.ts
    - tests/sim/combat/ledger.test.ts
    - tests/sim/combat/shields.test.ts
    - tests/sim/combat/state.test.ts
    - tests/sim/combat/step.test.ts
    - tests/ui/game-over.test.ts
    - tests/guards/v25-seams-tripwire.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/e2e/combat.spec.ts
    - tests/e2e/traffic.spec.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "Cabin heat near the sun and in the air (Phase 30, D-09, D-10, D-13, D-14): PROJECT.md row added; a heat death names the place, which refines D-10"

patterns-established:
  - "heatSource is the one place that decides which body a heat death names"

requirements-completed: [DEATH-07, QUAL-16]

coverage:
  - id: D1
    description: "The cabin heats and cools near the sun by Oolite's rule, 109.77 degrees after 30 s at 1.10 sun radii"
    requirement: DEATH-07
    verification:
      - kind: unit
        ref: "tests/sim/combat/heat.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Above 256 degrees both shields fall alike, then the energy, and the ship dies once, with nobody credited and no equipment lost"
    requirement: DEATH-07
    verification:
      - kind: unit
        ref: "tests/sim/combat/heat-death.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/ledger.test.ts#applyLedger heat records"
        status: pass
    human_judgment: false
  - id: D3
    description: "The game-over screen reads Burned up near the sun, Burned up in the atmosphere, or Destroyed far from both"
    requirement: DEATH-07
    verification:
      - kind: unit
        ref: "tests/ui/game-over.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "The three moved hashes have one measured cause each and are equal in Node and the browser"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/app/session/tick-parity.test.ts"
        status: pass
      - kind: e2e
        ref: "tests/e2e/combat.spec.ts, tests/e2e/traffic.spec.ts"
        status: pass
    human_judgment: false

duration: 55min
completed: 2026-12-17
status: complete
---

# Phase 30 Plan 01: Cabin heat near the sun Summary

**The player's cabin heats near the sun by Oolite's float32 rule, and above 256 degrees the ship loses both shields alike, then its energy, and dies once through the existing ledger with a line that names the place.**

## Performance

- **Duration:** 55 min (remote gates included)
- **Started:** 2026-12-17T18:30:36Z
- **Completed:** 2026-12-17T19:26:24Z
- **Tasks:** 2 of 2
- **Files:** 25 (3 created, 22 modified)

## Accomplishments

- `src/sim/combat/heat.ts` ports `PlayerEntity.m:2627-2676`: the outside temperature as a double, the cabin as a float32, no clamp at 60 or 256. Oolite's own C statements, compiled with gcc, gave the same result as `stepPlayerCabin` on 200,000 random states.
- `stepPlayerCombat` takes the layout and skips the heat step on the tick of a jump (D-14).
- Above 256 degrees `stepPlayerHeat` returns one `"heat"` record. The ledger takes half from each shield and the rest from the energy, with the same lethal test as for the other kinds. It posts no `shipHit`, makes no reaction, rolls no internal damage and credits nobody.
- The heat record is the last of the step, so a ship that touches a body while it burns reads the line of the contact.
- The death names the planet below 10 km, else the sun while its heat is above the threshold, else no body ("Destroyed").

## Task Commits

1. **Task 1: the cabin near the sun** - `efaaec92` (feat)
2. **Task 2, tests first: 38 cases fail** - `6a538810` (test)
3. **Task 2: the burn, the death and the lines** - `bbe51c72` (feat)

## Pins that moved

All three moved in Task 1. Switching the two changes off one at a time measured each cause; with both off every old value comes back. In the text that is hashed, only the player's `cabin:` value differs.

| Pin (with its browser copy) | Old | New | float32 alone | sun alone |
|---|---|---|---|---|
| `HASH_60_AFTER_KILL`, `TWIN_HASH_60_AFTER_KILL` | 9c90e249 | e7cbdb18 | 1553bf45 | 9107c952 |
| `DAMAGE_HASH_60_AFTER_KILL`, `TWIN_DAMAGE_HASH_60_AFTER_KILL` | 62b24238 | 5574ee2d | 0135d460 | f6550283 |
| `POPULATED_AI_HASH`, its copy in `traffic.spec.ts` | f454d865 | bef7e8f0 | 4ea094bb | 5bd26611 |

The outside temperature at Lave's station is about 11 degrees. That is far below the heating threshold of 100, but it slows the cooling, so a cabin warmed by a hit ends at another value. Node equals the browser for all three. Task 2 moved no pin, as predicted.

## Verification

All runs are in Docker. Vitest is 5.1.2 in every remote run (`RUN v5.1.2 /app`).

| Check | Result |
|-------|--------|
| Task 1 verify | 1892 passed, 1 skipped; typecheck exit 0; lint first failed on one number literal in `heat.test.ts`, which was then fixed |
| remote `combat.spec.ts` and `traffic.spec.ts` on `efaaec92` | exit 0, 6 passed |
| Task 2 verify | exit 0: 1947 passed; then, with the documents, the contract tests and guards 808 passed, 1 skipped; lint and typecheck exit 0 |
| FIDELITY excerpts against the pinned tree `7437f22` (`OOLITE_SRC`) | 24 passed |
| remote `verify` on `bbe51c72` | exit 0 in 925 s: 18094 unit tests passed, 175 skipped; the second Vitest run 348 passed; 33 browser tests passed |
| remote `test` on `bbe51c72` | exit 0 in 621 s: 18094 passed, 175 skipped; then 348 passed |
| `git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` | prints nothing |

After Task 2's verify two small edits followed: a comment in `constants.ts` and one line number in `FIDELITY.md`. Targeted tests and the formatter passed on them before the commit, and both remote runs include them.

### Guard mutations

Each ran on a scratch copy outside the repository; the copies are deleted.

| Mutation | Result |
|----------|--------|
| Task 1: the heat step also runs on the jump tick (`step.ts`) | fails both jump cases of `step.test.ts` |
| Task 2: `sanitizeCombat` bounds the cabin at 256 again | fails 6 cases of `heat-death.test.ts` (contact, low over the planet, jump), but not the held ones, see below |
| Task 2: `SUN_ID` as the last answer of the source rule | fails the jump case and the case at 11 km of `heat-death.test.ts` |
| Task 2: a line added to either unedited guard file | `git diff --quiet 72a6ff36` exits 1 |

**One prediction of the plan is wrong.** With the bound back at 256 the ship held at 1.10 sun radii still dies. The bound applies at the start of a step, and the heat step of the same step then passes 256 again, so the ship burns. What the old bound breaks is a cabin well above 256, such as the one carried through a jump. The mutation still fails the test file, as the acceptance criterion asks.

## Decisions Made

PROJECT.md has the new row "Cabin heat near the sun and in the air (Phase 30, D-09, D-10, D-13, D-14)". The rows on the external cabin temperature, the `playerDestroyed` payload and the game-over view are updated.

## Deviations from Plan

**1. [Process] No separate remote `test` run after Task 1**
- The plan asks for one run of `test` right after Task 1's commit, to show the Vitest version. Only the browser specs ran on that commit. The full `test` ran once, on the last code commit, and shows v5.1.2.

**2. [Rule 2 - Documentation] Line numbers and one comment follow the code**
- The FIDELITY cells that pointed at the right line in `shields.ts`, `heat.ts` and `game-over.ts` moved with it. The cell of E-281 pointed at an unrelated line of `ledger.ts` and now points at its rule.
- The comment of `SHIP_MAX_CABIN_TEMP` no longer calls it a cap. `constants.ts` is in the plan's file list, but not in Task 2's.
- **Commits:** `efaaec92`, `bbe51c72`

## Issues Encountered

Seen and left alone, because they predate this plan: several other FIDELITY cells for `ledger.ts`, `step.ts`, `state.ts` and `sim.ts` point at unrelated lines. The contract test does not catch it.

The acceptance runs that AGENTS.md asks for after a change under `src/sim/combat/**` were not run here. Plan 30-08 runs all three, and its result covers plans 30-01 to 30-08.

## Known Stubs

Two inputs of `stepPlayerHeat` are constants that later plans of this phase replace: the friction is 0 until plan 30-02 brings the air, and the insulation is `PLAYER_HEAT_INSULATION` until plan 30-03 reads the equipment. Until 30-02 a ship can burn up "in the atmosphere" only if it arrives there with a hot cabin.

## User Setup Required

None.

## Next Phase Readiness

- 30-02 passes the friction in `stepPlayerHeat`; `stepPlayerCabin` already applies it. The source rule needs no change.
- 30-03 replaces the constant insulation. `heatSource` takes the insulation too, because the threshold grows with it. Rule (d) of `v25-seams-tripwire.test.ts` still fails on `EQ_HEAT_SHIELD` in `heat.ts`.
- 30-07 adds the ledger half for ships. A heat record on another target than the player would today take that half's general route and post a `shipHit`; nothing queues one yet.

## Self-Check: PASSED

The three created files exist, the three commits are ancestors of HEAD, and the prohibitions hold: the two guard files are unedited and no heat code calls `killPlayer`.
