---
phase: 34-snapshot-v7-save-v8-and-content
plan: 09
subsystem: persistence
tags: [save-format, missiles, rack, zod, indexeddb, vitest, fast-check, playwright]

requires:
  - phase: 34 plan 03
    provides: MISSILE_KEYS, MissileKey and MAX_PLAYER_PYLONS in src/sim/world/limits.ts
  - phase: 34 plan 08
    provides: PlayerProfile.missiles as an ordered MissileKey[], NEW_GAME_RACK, plainRack and the marked format-7 bridge
provides:
  - "SAVE_VERSION 8, SaveV8Schema, SaveV8: missiles is a list of at most four missile keys in pylon order"
  - "tests/golden/save/v7-docked.json, a save of the format-7 writer, as a rejection fixture"
  - "tests/persistence/save-v8.test.ts, the format-8 contract"
  - "DockedSaveOptions.missiles for browser fixtures"
affects: [34-12, 34-14, 36, 37, save-format]

actuals:
  tokens: 37204
  tasks: 3
  commits: 3
plan_head_before: fd08d658076bd5d979ec813934ca27a97f24a7d8
plan_head_after: c7fbb64dc04fa033604c976ef99bad9591c128e9

tech-stack:
  added: []
  patterns:
    - "Before a save bump, capture one save with the old writer and commit it alone; the bump then turns it into a rejection fixture"

key-files:
  created:
    - tests/golden/save/v7-docked.json
    - tests/persistence/save-v8.test.ts
  modified:
    - src/persistence/save.ts
    - src/persistence/autosave.ts
    - src/app/game-session.ts
    - src/main.ts
    - tests/persistence/save.test.ts
    - tests/persistence/save-v2.test.ts
    - tests/persistence/save-v3.test.ts
    - tests/persistence/autosave.test.ts
    - tests/helpers/save-builders.ts
    - tests/app/session/save-controller.test.ts
    - tests/app/session/death-twin.test.ts
    - tests/app/session/world-lifecycle.test.ts
    - tests/app/session/flight-start-parity.test.ts
    - tests/e2e/save-load.spec.ts
    - tests/e2e/hyperspace.spec.ts
    - tests/e2e/helpers/save-fixtures.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "Save format 8 stores the rack as an ordered list of at most four missile keys; a format-7 save is corrupt, with no migration (D-10, D-12)"
  - "EQ_HARDENED_MISSILE is valid in a saved rack before F3 sells it, and refused inside equipment like EQ_MISSILE (D-13)"
  - "MAX_SAVE_CHARS stays 73,728: the format-8 schema maxima measure 46,601 characters, 36.8% headroom"

requirements-completed: [FOUND-23]

coverage:
  - id: D1
    description: "A format-8 save stores the missiles in pylon order and a Continue gives back the same missiles in the same order"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/persistence/save-v8.test.ts#should always give back the saved rack, entry by entry, and write the same text again"
        status: pass
      - kind: e2e
        ref: "tests/e2e/save-load.spec.ts#a mixed missile rack survives Continue and a manual Save in pylon order"
        status: pass
    human_judgment: false
  - id: D2
    description: "An empty rack stays empty; a save without the field gives the new-game rack of three plain missiles"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/persistence/save-v8.test.ts#should save an empty rack as an empty list and give it back empty"
        status: pass
      - kind: unit
        ref: "tests/persistence/save-v8.test.ts#should give the new-game rack, a list of its own, when the save has no missiles field"
        status: pass
    human_judgment: false
  - id: D3
    description: "Forged racks (five entries, unknown or lower-case key, a non-missile, a number, a nested list, null) and a missile key in equipment are corrupt on read and refused on write"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/persistence/save-v8.test.ts#the missile rack in a format-8 save (D-10, D-13)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A format-7 save is refused through the existing path: the known title sentence, one backup of the exact text, and a new game that saves again"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/persistence/save-v8.test.ts#a format-7 blob is corrupt, never loaded (D-12)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/save-load.spec.ts#a format-6 in-flight save and a format-7 docked save are reported on the title as ones that can't be continued"
        status: pass
    human_judgment: false

duration: 1h 8m
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 09: Save Format 8 with the Typed Rack Summary

**The save now stores each missile's type in pylon order as format 8, forged racks and every format-7 save are corrupt, and a save captured from the old writer proves the refusal in Node and in the browser**

## Performance

- **Duration:** 1h 8m, most of it the runs on the test machine
- **Started:** 2026-12-23T17:35Z
- **Completed:** 2026-12-23T18:44Z
- **Tasks:** 3
- **Files modified:** 21
- **Start commit (`$START`):** `fd08d658076bd5d979ec813934ca27a97f24a7d8`

## Accomplishments

- `tests/golden/save/v7-docked.json` is the format-7 writer's own output (a docked Lave save after some play). It was accepted by the format-7 reader in its own commit and is corrupt since the bump.
- `SAVE_VERSION` is 8. `missiles` is an optional array of `z.enum(MISSILE_KEYS)`, at most `MAX_SAVE_MISSILES`, now an alias of `MAX_PLAYER_PYLONS`. Writer and reader copy the list; the bridge of plan 34-08 is gone.
- Both missile keys are refused inside `equipment`, by the reader and by the writer gate.
- The schema maxima measure 46,601 characters (46,513 at format 7): 36.8% headroom, above the 28.6% that format 5 had.
- Every pin of the current format moved in the bump commit, with one CHANGELOG entry, one Key Decisions row and the reworded FIDELITY row E-456.

## Task Commits

1. **Task 1: a real format-7 save, captured before the schema changes** - `be296585` (test)
2. **Task 2: format 8 with the typed rack** - `2068aa72` (feat)
3. **Task 3: the browser path of a refused format-7 save, and the rack** - `c7fbb64d` (test)

## TDD record (Task 2)

- **RED:** the changed tests against the format-7 source: exit 1, 26 failed. The semantic target is `tests/persistence/save.test.ts > accepts four missiles, the Cobra's pylon count, and rejects five`: a rack list was `corrupt`, for the planned reason. `save-v8.test.ts` could not be collected in that run, because `SaveV8Schema` did not exist; the breaks below show that its rack cases can fail.
- **GREEN:** `tests/persistence`, 356 passed.
- **No RED commit:** the plan asks for a green suite at every commit and for the bump and all its pins in one commit.

## Scratch Proofs

Each break was made once, run against `save-v8.test.ts`, undone and never committed.

| Break | Caught by |
|-------|-----------|
| the reader always gives the new-game rack | the order case, the empty rack and the property |
| the writer sorts the rack | the order case and the property |
| no cap on the list | four accepted, five refused |
| the hardened key not refused in `equipment` | the allow-listed equipment case |
| any string accepted as an entry | the unknown key, the lower-case key and `EQ_ECM` |

## Verification

| Command | Result |
|---------|--------|
| Task 1 verify (`save-v7.test.ts`) | exit 0, 147 passed |
| Task 2 verify (15 files) | exit 0, 635 passed, 1 skipped |
| `vitest run tests/guards tests/contract` | 832 passed, 1 skipped |
| `docker compose run --rm lint` | exit 0 after Task 1 and after Task 2; for Task 3 in `verify` |
| `docker compose run --rm typecheck` | exit 0 after Task 2 and after Task 3 |
| Task 3 verify: `save-load`, `autosave`, `station` and `hyperspace` specs on the test machine, snapshot `c7fbb64d` | exit 0 in 502 s; 51 passed |
| Full suite on the test machine, snapshot `c7fbb64d` | exit 0 in 725 s; 610 files passed, 1 skipped; 20120 tests passed, 184 skipped; second run 348 passed |
| `verify` on the test machine, snapshot `c7fbb64d` (the last code commit) | exit 0 in 983 s; the same unit counts; 34 browser tests passed |
| `goldens`, `content-goldens` and `fixtures.sha256` | all verify; the 11 older saves are in the list, the new golden is not |
| `comm -23` of the baseline's hash-literal inventory against this tree | prints nothing |

Browser times against the 216 s bound of D-15 (60 % of the 360 s of `save-load.spec.ts`):

| Changed case | Time |
|--------------|------|
| a format-6 in-flight save and a format-7 docked save are reported on the title | 3.9 s |
| a mixed missile rack survives Continue and a manual Save in pylon order (new) | 2.4 s |
| a manual Save writes the one committed slot | 12.6 s |
| an in-session Load of a docked save after a flight (comment only) | 23.5 s |

The changed case of `hyperspace.spec.ts` passed in 3.4 min under its own limit of 600 s; its other two cases passed too.

## Decisions Made

None beyond the plan. The three key decisions above are its D-10, D-12 and D-13, recorded in the PROJECT.md row "Save format 8: the typed missile rack".

## Deviations from Plan

- **The golden is laid out by Prettier.** `encodeSave` writes one line, and `lint` checks the JSON files of `tests/golden/save/`, so the file has the same content and key order over several lines, as the other goldens have. The comment in the describe says so.
- **`tests/app/session/station-controller.test.ts` did not change:** it names no schema type and compares with `SAVE_VERSION` already.
- **The test "refuses a rack that is not plain only" of `autosave.test.ts` is deleted** with the bridge it tested, as plan 34-08 announced.

**Total deviations:** 3 notes, no auto-fix. **Impact:** none on behaviour or scope.

## Issues Encountered

- The remote runs waited for another plan's run on the shared lock; nothing failed.
- No advisor model was available in this session.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- FOUND-23 is complete, in memory and in the save. Phase 37 can sell the hardened missile without a save bump.
- `src/persistence/save.ts` and `autosave.ts` moved some lines; plan 34-12 owns the re-pointed FIDELITY cells.
- Comments that say since which format a rule holds still name format 7, as the plan asks. So do two sentences of the form "a format-7 save carries its market" in `tests/helpers/save-builders.ts` and `tests/helpers/continue-session.ts`.
- STATE.md, ROADMAP.md and REQUIREMENTS.md were not touched.

## Self-Check: PASSED

- `tests/golden/save/v7-docked.json` and `tests/persistence/save-v8.test.ts` exist, `tests/persistence/save-v7.test.ts` does not; the three commits are ancestors of HEAD.
- `commits: 3` is `git rev-list --count fd08d658..c7fbb64d`, read from the ledger file.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*
