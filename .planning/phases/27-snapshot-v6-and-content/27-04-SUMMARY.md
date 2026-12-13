---
phase: 27-snapshot-v6-and-content
plan: 04
subsystem: sim
tags: [snapshot-v6, hash, sanitiser, flight-mode, combat-state, fast-check, cadence]

requires:
  - phase: 27-snapshot-v6-and-content
    provides: "27-02: MAX_FUEL_ACCUMULATOR and MAX_AIR_RESISTANCE_FACTOR in src/sim/world/limits.ts"
provides:
  - "PlayerCombatState.fuelAccumulator and .airResistanceFactor (pristine 0), sanitised and hashed as the combat parts facc: and air:"
  - "FlightMode member \"escapePod\" (type, sanitiser, hash only; no producer)"
  - "FlightState.doppelgangerId (NO_ENTITY at start), repaired by sanitizeFlightState, hashed as the flight line escape="
  - "tests/guards/escape-pod-mode-tripwire.test.ts: fails on the first escapePod producer outside the FlightMode and docked.via unions"
  - "tests/sim/v6-player-cadence.test.ts: the player half of success criterion 1 (30/60/144 Hz)"
affects: [phase-30-heat-and-skim, phase-31-escape-pod, cbt-21-player-injectors]

actuals:
  tokens: 11220
  tasks: 2
  commits: 5

plan_head_before: 5c24d8bacd365396dde00d06ac2bb2c13e13b2fb
plan_head_after: d55a98de

tech-stack:
  added: []
  patterns:
    - "Pristine-omit combat parts placed between fine: and hold: (hold stays last)"
    - "Pristine-omit flight line after the drift= position"
    - "Producer tripwire for a type-only union member, with an explicit allow-list for a second union naming the same word"

key-files:
  created:
    - tests/sim/combat/v6-player-fields.test.ts
    - tests/sim/flight-escape-pod-mode.test.ts
    - tests/guards/escape-pod-mode-tripwire.test.ts
    - tests/sim/v6-player-cadence.test.ts
  modified:
    - src/sim/combat/state.ts
    - src/sim/flight/state.ts
    - src/sim/flight/sanitize.ts
    - tests/sim/combat/state.test.ts
    - tests/app/session/flight-start-parity.test.ts

key-decisions:
  - "FlightState.doppelgangerId is typed EntityId (an alias of number) and stays inside src/sim; no src/app file names it, so entity-id-scope stays green untouched"
  - "The doppelganger id repair accepts a safe integer in 0..MAX_UINT32, the bound identTarget already uses; -0 passes unrepaired and prints nothing, as NO_ENTITY"
  - "The escape-pod tripwire matches the quoted literal in any quote style (\"', `) so a reader written with single quotes or a template is caught too"

patterns-established:
  - "Player-side v6 fields: state field + sanitiser repair + pristine check + pristine-omitted hash part, landed together with no producer"

requirements-completed: [FOUND-21]

coverage:
  - id: D1
    description: "Player fuel accumulator and air resistance factor in the combat state: pristine 0, sanitiser repair and clamp, facc:/air: parts between fine: and hold:, hashWorld moves with each and not at rest"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/sim/combat/v6-player-fields.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/state.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "FlightMode escapePod and FlightState.doppelgangerId in type, sanitiser and hash; fresh state text and every flight pin unchanged; sanitiser keeps mode escapePod"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/sim/flight-escape-pod-mode.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/world/flight-hash-pins.test.ts"
        status: pass
      - kind: unit
        ref: "tests/guards/dead-mode-gates.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Tripwire for the first escapePod producer naming stepSim, stepFlight, the dead-mode gates, the save gates and the doppelganger id's world-boundary clearing"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/guards/escape-pod-mode-tripwire.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Player-side v6 fields and mode=escapePod hash identically at 30, 60 and 144 Hz, with non-vacuity"
    requirement: FOUND-21
    verification:
      - kind: integration
        ref: "tests/sim/v6-player-cadence.test.ts"
        status: pass
      - kind: other
        ref: "/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test (snapshot d55a98de: 528 files passed, 1 skipped)"
        status: pass
    human_judgment: false

duration: 42min
completed: 2026-12-13
status: complete
---

# Phase 27 Plan 04: Player-side v6 fields Summary

**The player's fuel accumulator and carried air resistance factor in `PlayerCombatState`, the `"escapePod"` flight mode and `FlightState.doppelgangerId`: each repaired by its sanitiser and hashed only when not pristine, with no producer. A tripwire catches the mode's first producer, and the fields replay identically at 30, 60 and 144 Hz.**

## Performance

- **Duration:** 42 min
- **Started:** 2026-12-13T23:15:41Z
- **Completed:** 2026-12-13T23:57:43Z
- **Tasks:** 2
- **Files modified:** 9 (4 created, 5 modified)

## Accomplishments

- `PlayerCombatState.fuelAccumulator` (D-07; Oolite's player `fuel_accumulator`, 0.0 at `PlayerEntity.m:1885`) and `.airResistanceFactor` (Oolite's Universe-level `airResistanceFactor`, written by the planet's update at `OOPlanetEntity.m:568`/`:586` and read at `PlayerEntity.m:2470-2475`). `createPlayerCombatState` sets both to 0 and `isPristineCombat` counts them. `sanitizeCombat` repairs a non-finite value to 0 and clamps a finite one to `0..MAX_FUEL_ACCUMULATOR` or `0..MAX_AIR_RESISTANCE_FACTOR`, one repair each. `serializeCombat` prints `facc:` then `air:` after `fine:` and before `hold:`, which is still the last part. The fuelAccumulator doc carries the CBT-21 note on the 0 lower bound (REVIEWS item 22). The airResistanceFactor doc explains why the sun's contribution to the cabin heat is not a field: Oolite computes it inside each update. No sun-heat token was added.
- `FlightMode` gains `"escapePod"` in the type only. The doc says it is Oolite's `STATUS_ESCAPE_SEQUENCE`, that only Phase 31's eject command will set it, that it must never be stepped as flight, and that it is never saved. No new mode comparison exists in `src`, so dead-mode-gates passes without edits.
- `FlightState.doppelgangerId` is `NO_ENTITY` in `initFlightState`. Its doc gives Phase 31 the rule to clear it at the jump, docking and death, as `identTarget` is cleared (REVIEWS item 21). `serializeFlight` prints `escape=<id>` after the `drift=` position, and only while the id is set. `sanitizeFlightState` clears an id that is not a safe integer in `0..MAX_UINT32`, and it compares no mode.
- `tests/guards/escape-pod-mode-tripwire.test.ts` allows the quoted literal only in `src/sim/flight/state.ts` and `src/sim/events.ts` (27-05's `docked.via`). Its failure message names `stepSim`/`stepFlight` and the world-step gate (REVIEWS items 13 and 28), the dead-mode gates, `leaveNeedsConfirm`, `screenForMode`, `snapshotForSave`, the save-controller skips, and the doppelganger id's world-boundary clearing with its `entity-id-scope` entry. It has a vacuity floor (100 or more files) and a synthetic producer case.
- `tests/sim/v6-player-cadence.test.ts` uses the v5-cadence scenario with pristine ships. It sets the three values at the start tick and checks equal hashes at every sampled tick (120, 300 and 600 included) across 30, 60 and 144 Hz. It also checks that the replay with the values at rest hashes differently at every sample, and that the values are unchanged at the end. Each rate's end state hashed in `"escapePod"` gives one hash across the three rates, which differs from the end state's hash in flight.

## Task Commits

1. **Task 1: player fuel accumulator and air resistance factor**
   - `525ec17d` test(27-04): add failing tests (RED)
   - `79ffb6b7` feat(27-04): combat state fields, sanitiser, pristine check, hash parts (GREEN)
2. **Task 2: escapePod mode and doppelganger id**
   - `f953f286` test(27-04): add failing tests (RED)
   - `1d4f0059` feat(27-04): mode member, doppelgangerId, escape= line, repair (GREEN)
   - `d55a98de` test(27-04): escape-pod tripwire and player-side cadence replay

## TDD Gate Compliance

- **Task 1 RED:** `tests/sim/combat/v6-player-fields.test.ts > hashWorld with the player v6 fields > should hash a state that differs only in its air resistance factor differently` failed with `expected '62e7e1cc' not to be '62e7e1cc'`. The classifier returned `RED_EVIDENCE_OK` (`target_test_failed`, TAP via `--reporter=tap-flat -t`). Semantic assessment: the target ran and failed on its planned assertion, because the field did not reach the hash. This was not a load, syntax or fixture fault. The first full-file run failed 17 of 22 tests for the planned reasons. Its TAP could not be parsed because fast-check's multi-line counterexample message breaks Vitest's TAP output, so the record comes from the narrowed rerun.
- **Task 2 RED:** `tests/sim/flight-escape-pod-mode.test.ts > serializeFlight with a doppelganger > should print escape= after the drift= line when drift is set` failed with `expected 'repairCount=0' to match /^drift=/`, which means no `escape=` line was printed. The classifier returned `RED_EVIDENCE_OK`. Semantic assessment: the planned assertion failed for the intended reason.
- In both tasks the GREEN commit follows its RED commit. No refactor commits were needed.
- The tripwire and cadence tests went into a `test(...)` commit after GREEN. A RED run could not show them failing for the right reason: the tripwire is green on a tree without a producer, before and after the change, and the cadence replay only fails typecheck before the field exists.

## Files Created/Modified

- `src/sim/combat/state.ts`: the two fields, their docs, the pristine check, the sanitiser repairs and the `facc:`/`air:` parts.
- `src/sim/flight/state.ts`: the `"escapePod"` member, `doppelgangerId`, and the `escape=` line.
- `src/sim/flight/sanitize.ts`: the `doppelgangerId` repair.
- `tests/sim/combat/v6-player-fields.test.ts`: behaviour list, fast-check iff and idempotence properties, hashWorld cases.
- `tests/sim/flight-escape-pod-mode.test.ts`: behaviour list, fast-check iff property, the flight-hash-pins recheck, and the sanitiser keeping mode escapePod.
- `tests/guards/escape-pod-mode-tripwire.test.ts`: the producer tripwire.
- `tests/sim/v6-player-cadence.test.ts`: the 30/60/144 Hz replay.
- `tests/sim/combat/state.test.ts`: the dirty state and the start-state literal carry the fields at 0. The single-field edit list gains both fields, so the injectivity and non-pristine checks cover them.
- `tests/app/session/flight-start-parity.test.ts`: the two `PlayerCombatState` literals carry the fields at 0, and the four frozen `FlightState` literals carry `doppelgangerId: 0`. Their pinned hashes are unchanged.

## Verification

- Targeted locally: Task 1's six files (201 passed, 1 skipped). Task 2's set, with flight-start-parity, sun-proximity and entity-id-scope added (91 passed). typecheck and lint pass.
- Remote full suite at `d55a98de`: exit 0, 528 test files passed, 1 skipped (575 s).
- `sha256sum -c --quiet baseline/goldens.sha256` passes. Every baseline hash literal is still present (`comm -23` is empty), and no new hash literal was added (D-02: nothing re-pinned).
- flight-hash-pins, tick-parity, dead-mode-gates, entity-id-scope and the sun-proximity tripwire pass without edits.
- `SAVE_VERSION`, `snapshotForSave` and every save path are untouched.

## Decisions Made

- `doppelgangerId` is typed `EntityId` and stays in `src/sim`. No `src/app` file names the type, so `entity-id-scope` needs no change in Phase 27. Phase 31 extends it when the id is set.
- The tripwire catches the literal in all three quote styles.

## Deviations from Plan

None in scope. Small adjustments made while working:

- [Rule 3 - Blocking] The fast-check properties in `v6-player-fields.test.ts` were first written with `await fc.assert`, which lint rejects (`await-thenable`: the project's fast-check returns void for a synchronous property). The `await` was removed in the Task 1 GREEN commit `79ffb6b7`.
- [Rule 3 - Blocking] Prettier reformatted `src/sim/flight/state.ts`, the tripwire and `flight-escape-pod-mode.test.ts` before the Task 2 GREEN commit `1d4f0059`. Only formatting changed.

**Total deviations:** 2 auto-fixed (both formatting or lint). **Impact:** none on behaviour.

## Issues Encountered

- Vitest's TAP reporter emits fast-check's multi-line failure message unindented, which the RED classifier rejects as malformed TAP. Narrowing each RED run with `-t` to a target whose failure fits on one line gave valid evidence.

## User Setup Required

None.

## Next Phase Readiness

- Phase 30 can write `fuelAccumulator` (sun skim) and `airResistanceFactor` (the planet's update) without moving a hash in its own field-adding commit.
- Phase 31 must review the gates named in the tripwire message before its eject command lands. It must also clear `doppelgangerId` at every world boundary.

## Self-Check: PASSED

- All 9 files exist; the 5 commits are ancestors of HEAD.
- Acceptance criteria of both tasks pass (rg and test -f checks, goldens sha256, remote full suite).
