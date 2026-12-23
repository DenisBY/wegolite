---
phase: 34-snapshot-v7-save-v8-and-content
plan: 08
subsystem: sim
tags: [player-profile, outfitting, missiles, rack, trade-in, station-ui, save-bridge, vitest, fast-check]

requires:
  - phase: 34 plan 03
    provides: MISSILE_KEYS, MissileKey, isMissileKey and MAX_PLAYER_PYLONS in src/sim/world/limits.ts
  - phase: 34 plan 01
    provides: baseline/ checksums and the hash-literal inventory
provides:
  - "PlayerProfile.missiles as an ordered readonly MissileKey[], and NEW_GAME_RACK"
  - "FitContext.missilePrices, missilePriceMap and missileTradeIn: a removal refund per missile type"
  - "F5 lines per missile type; F3 and the probe derive their count from the length"
  - "A marked format-7 bridge in src/persistence/autosave.ts for plan 34-09 to replace"
  - "tests/helpers/missile-rack.ts (plainRack)"
affects: [34-09, 34-12, 36, 37, save-format, outfitting, station-ui]

actuals:
  tokens: 13632
  tasks: 2
  commits: 2
plan_head_before: 8961e36bb5e90fadf7cef3148da1c79566ae2f3d
plan_head_after: 172417c33d0b30bf2cc449e54cdb2d128ca978eb

tech-stack:
  added: []
  patterns:
    - "A price map in FitContext is caller data: the money path checks the price of each entry again and refuses the whole trade on the first bad one"

key-files:
  created:
    - tests/helpers/missile-rack.ts
  modified:
    - src/sim/player/profile.ts
    - src/sim/player/outfitting.ts
    - src/ui/station-model.ts
    - src/app/session/station-controller.ts
    - src/app/session/probe-publisher.ts
    - src/app/probe.ts
    - src/persistence/autosave.ts
    - tests/sim/player/outfitting.test.ts
    - tests/sim/player/damage.property.test.ts
    - tests/sim/player/damage.test.ts
    - tests/sim/player-profile.test.ts
    - tests/ui/station-outfitting.test.ts
    - tests/ui/station-status.test.ts
    - tests/app/session/station-controller.test.ts
    - tests/app/session/heat-shield.scenario.test.ts
    - tests/app/session/save-controller.test.ts
    - tests/app/session/flight-start-parity.test.ts
    - tests/persistence/autosave.test.ts

key-decisions:
  - "The rack replaces the count at the same field name; no second stored count exists (D-10)"
  - "missileTradeIn returns undefined, not a partial sum, when any one price is missing or out of bounds"
  - "The tests and the code of the type change share one commit, because the plan wants every commit green"

requirements-completed: [FOUND-23]

coverage:
  - id: D1
    description: "The player's pylons are one ordered typed list of at most four; a new game carries three plain missiles in an array of its own"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/player-profile.test.ts#starts a new game with 1000 decicredits and no equipment"
        status: pass
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#never leaves any field outside its save-schema bounds"
        status: pass
    human_judgment: false
  - id: D2
    description: "A removal pays the full price of each entry by its own type, less the fee, and refuses with invalidPrice on any missing or bad price, also when the bad prices add up to a valid sum"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#applyFit: Oolite removal economics"
        status: pass
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#always pays exactly the sum of the mounted types' prices, less the fee, for a removal"
        status: pass
    human_judgment: false
  - id: D3
    description: "Empty rack: the removal row is hidden and a removal is refused; four mounted: a purchase is refused with pylonsFull; a purchase appends at the end"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/ui/station-outfitting.test.ts#omits each removal row at a zero count"
        status: pass
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#applyFit: missiles and berths"
        status: pass
    human_judgment: false
  - id: D4
    description: "Format 7 stays: a plain rack survives save and continue, and a rack with any other type is refused by the writer"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/persistence/autosave.test.ts#refuses a rack that is not plain only, because format 7 saves a count (D-10)"
        status: pass
      - kind: unit
        ref: "tests/persistence/autosave.test.ts#round-trips credits, cargo, counts and the seed exactly"
        status: pass
    human_judgment: false
  - id: D5
    description: "F5 shows a mixed rack one line per type, F3 counts every pylon in use, and the hardened missile is not offered"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/ui/station-status.test.ts#lists a mixed rack by type, in the order of each type's first pylon"
        status: pass
      - kind: unit
        ref: "tests/ui/station-outfitting.test.ts#a rack with hardened missiles (D-13, before their sale in Phase 37)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Nothing changes for a player with plain missiles; the browser smoke is green"
    verification:
      - kind: e2e
        ref: "wegolite-remote-run.sh run --rm verify, snapshot 172417c3, exit 0"
        status: pass
    human_judgment: false

duration: 47min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 08: The Typed Missile Rack in Memory Summary

**The player's missile count is now an ordered list of typed missiles, a removal refunds each one at its own catalogue price and refuses the whole trade on one bad price, while the save keeps format 7 through a marked bridge**

## Performance

- **Duration:** 47 min, about 28 of them the two runs on the test machine
- **Started:** 2026-12-23T16:44Z
- **Completed:** 2026-12-23T17:31Z
- **Tasks:** 2
- **Files modified:** 19 (7 source modules, 11 test files, 1 new test helper)
- **Start commit (`$START`):** `8961e36bb5e90fadf7cef3148da1c79566ae2f3d`

## Accomplishments

- `PlayerProfile.missiles` is `readonly MissileKey[]`; `NEW_GAME_RACK` (frozen, three plain) replaces `NEW_GAME_MISSILES`, and `newProfile` copies it. `MAX_MISSILES` is an alias of `MAX_PLAYER_PYLONS`.
- `missilePriceMap` reads the catalogue prices of both types; `missileTradeIn` checks the price of every entry again and returns `undefined` on the first missing or bad one, so `checkFit` answers `invalidPrice` and `applyFit` returns the same profile object (T-34-18).
- F3 keeps `Missile (n/4)`, with n the pylons in use. F5 prints one line per type in the order of its first pylon: `Missile ×2`, `ECM Hardened Missile ×1`.
- The probe still publishes a number.
- The bridge in `autosave.ts` writes the length, restores that many plain missiles, and `snapshotForSave` throws for a rack that is not plain only. Three comments name plan 34-09.

## Task Commits

1. **Task 1: the rack replaces the count, with the refund per type** - `48f86e85` (feat)
2. **Task 2: a rack with a hardened missile on F3 and F5** - `172417c3` (test)

## TDD record (Task 1)

- **RED:** the changed tests against the old source: exit 1. The recorded target is `tests/ui/station-outfitting.test.ts > labels, names and prices > labels missiles with the pylon count and hides the price suffix from the name`, `expected 'Missile (/4)' to be 'Missile (0/4)'`; classifier verdict `RED_EVIDENCE_OK`. Semantic assessment: the target ran and failed on the label of an empty list, for the planned reason. A first target (`player-profile.test.ts`, `missiles` 3 against the list) failed on its assertion too, but its multi-line diff is not valid TAP, so the classifier refused that record.
- Most failures of `outfitting.test.ts` in that run came from the missing export `missilePriceMap`, not from an assertion. The breaks below show that the money cases themselves can fail.
- **GREEN:** the same files, 506 passed.
- **No RED commit:** the plan asks for a green suite at every commit and for all literals of a widened type in one commit, so tests and code went in together. `workflow.tdd_mode` is off.

## Scratch Proofs

Each break of `outfitting.ts` was made once, run against `outfitting.test.ts`, undone and never committed.

| Break | Caught by |
|-------|-----------|
| no bound check per entry | the three "refuses ... although the sum is a valid amount" cases and the forged-price case |
| every entry priced as `EQ_MISSILE` | the refund per type, the missing price and the sum property |
| a purchase prepends | the append case and the bounds property |

## Verification

| Command | Result |
|---------|--------|
| Task 1 verify (13 files) | exit 0, 506 passed |
| `vitest run tests/guards tests/contract tests/ui tests/persistence tests/app/session` | exit 0, 3034 passed, 2 skipped |
| Task 2 verify (3 files and `goldens.sha256`) | exit 0, 114 passed, 1 skipped; no golden moved |
| `docker compose run --rm lint` | exit 0 after Task 1 and after Task 2 |
| `docker compose run --rm typecheck` | exit 0 after Task 1 and after Task 2 (one run in between failed, see Issues) |
| Full suite on the test machine, snapshot `172417c3` | exit 0 in 696 s; 610 files passed, 1 skipped; 20095 tests passed, 184 skipped; second run 348 passed |
| `verify` on the test machine, snapshot `172417c3` (the last code commit) | exit 0 in 971 s; the same unit counts; 33 browser tests passed |
| `goldens`, `content-goldens` and `fixtures.sha256` | all verify |
| `comm -23` of the hash-literal inventory against the baseline | prints nothing |

Acceptance criteria: `NEW_GAME_MISSILES` in `src` 0; `missilePrice\b` in `src` 0; `missileTradeIn` in `outfitting.ts` 4; `EQ_HARDENED_MISSILE` in `station-status.test.ts` 2; the four `worldHash` values of `flight-start-parity.test.ts` unchanged.

The FIDELITY rows "Missile removal trade-in" and "Missile cap" stay true and `faithful`; the file was not edited.

## Decisions Made

- `missileTradeIn` returns 0 for an empty rack; the refusal of an empty rack stays `nothingToRemove` in `checkFit`.
- The two callers that looked up `EQ_MISSILE` only for its price (`fitContext` in the station controller, the refuel button of `buildHomeModel`) no longer do. With a catalogue that lacks `EQ_MISSILE` they would now allow other purchases; the compiled catalogue always has the record. `buildOutfittingModel` keeps its error for that case.

## Deviations from Plan

- **New file outside `files_modified`:** the "small helper" of the plan is `tests/helpers/missile-rack.ts`, because five test files use it.
- **`flight-start-parity.test.ts`:** the two frozen profile records hold `missiles: []` instead of `0`. This is the changed type only; no hash moved.

**Total deviations:** 2 notes, no auto-fix. **Impact:** none on behaviour or scope.

## Issues Encountered

- One typecheck run ended with exit 2 (`TS6053`, `src/sim/ai/__purity_probe_51.ts` not found): it ran beside the guard tests, which write probe files into `src/` for a moment. Alone it passed.
- No advisor model was available in this session.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 34-09 replaces the bridge in `src/persistence/autosave.ts`: the check in `snapshotForSave`, the length in its return value and the restore in `profileFromSave`, each marked with its number. The test "refuses a rack that is not plain only" goes with the check.
- `SaveInputs.missiles`, `tests/helpers/save-builders.ts` and `save-controller.test.ts` (`profile.missiles.length`) still hold a number.
- Until then any code that puts a hardened missile on a docked player makes `snapshotForSave` throw. Nothing in the app does so.
- Phase 37 has to generalise the purchase branch of `applyFit`, which appends the literal `EQ_MISSILE`.
- Plan 34-12 points the FIDELITY cells of `outfitting.ts`, `station-model.ts` and `station-controller.ts` at their lines again.
- FOUND-23 is complete in memory; its save form is plan 34-09. STATE.md, ROADMAP.md and REQUIREMENTS.md were not touched.

## Self-Check: PASSED

- `tests/helpers/missile-rack.ts` exists; `48f86e85` and `172417c3` are ancestors of HEAD.
- `commits: 2` is `git rev-list --count 8961e36b..172417c3`, read from the ledger file.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*
