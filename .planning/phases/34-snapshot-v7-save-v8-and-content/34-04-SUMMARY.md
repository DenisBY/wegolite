---
phase: 34-snapshot-v7-save-v8-and-content
plan: 04
subsystem: sim
tags: [world-snapshot, hash, sanitizer, ecm, station, tripwire, vitest, fast-check]

requires:
  - phase: 34 plan 01
    provides: baseline/ (checksums of the goldens and fixtures, the hash-literal inventory)
  - phase: 34 plan 03
    provides: WORLD_SNAPSHOT_VERSION 7 and the bounds MAX_ECM_BLASTS and ECM_BLAST_PULSES in limits.ts
provides:
  - "EcmBlast, World.ecmBlasts and isPristineEcmBlasts in src/sim/world/world.ts"
  - "sanitizeEcmBlasts, called by repairWorldFields, hashWorld and snapshotWorld"
  - "The world line ecm: (serializeEcmBlasts) after station: and before the combat line"
  - "The optional snapshot key ecmBlasts (EcmBlastSnapshot)"
  - "StationRecord.ecmDueTick, the station tag ;ecm: after ;pend: and the optional snapshot key station.ecmDueTick"
  - tests/sim/world/v7-world-records.test.ts
  - "The world-record-repair guard requires sanitizeEcmBlasts once ecmBlasts is written"
affects: [34-06, 34-07, 37, 38, world-snapshot, hash, ecm]

actuals:
  tokens: 16398
  tasks: 2
  commits: 2
plan_head_before: da02aa1f6b8cc7a68ffb8ff9a4d568148e2904a9
plan_head_after: 924fd0e28548471f73698ab7b3f7bdefa305ee43

tech-stack:
  added: []
  patterns:
    - "A world list of version 7 follows groups: created empty, one hash line and one optional root key while not empty, one sanitizer called from three places"
    - "A property test holds the sanitizer and the parser to the same verdict on one list entry"

key-files:
  created:
    - tests/sim/world/v7-world-records.test.ts
  modified:
    - src/sim/world/world.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/sanitize.ts
    - src/sim/world/step.ts
    - tests/guards/world-record-repair.test.ts
    - tests/sim/world/snapshot-codec.test.ts

key-decisions:
  - "Every refusal of a blast's owner, and a second blast of one owner and start tick, has the reason entity-id, as a repeated id in a group's member order has"
  - "sanitizeEcmBlasts returns 1 for a changed list, however many entries it dropped, as sanitizeGroups does"
  - "The finite-number check of snapshotWorld passes over a list or an entry of another shape, so the sanitizer repairs it instead of the check throwing a TypeError"

requirements-completed: [FOUND-23]

coverage:
  - id: D1
    description: "A world without blasts prints no ecm: line and writes no key; an empty and an absent list restore the same world"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/v7-world-records.test.ts#a world without E.C.M. blasts (D-02)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/v7-hash.test.ts#should print the pinned pristine section"
        status: pass
    human_judgment: false
  - id: D2
    description: "Running blasts print in append order after the station line and before the combat line, and round-trip through the snapshot with an equal hash"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/v7-world-records.test.ts#the ecm: line of the hash"
        status: pass
      - kind: unit
        ref: "tests/sim/world/v7-world-records.test.ts#the blasts through the snapshot"
        status: pass
    human_judgment: false
  - id: D3
    description: "The parser refuses and the sanitizer drops a forged blast: 256 pass and 257 do not; owners 3 and 100 up to the last issued id only; 1 to 4 pulses only"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#the E.C.M. blasts at the snapshot boundary (FOUND-23, D-09, T-34-08, T-34-09)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/v7-world-records.test.ts#sanitizeEcmBlasts"
        status: pass
    human_judgment: false
  - id: D4
    description: "A snapshot taken in the middle of two blasts restores a world whose hash equals the original's at each of the next 300 steps"
    requirement: FOUND-23
    verification:
      - kind: integration
        ref: "tests/sim/world/v7-world-records.test.ts#should restore a world that keeps the same hash over the next 300 steps"
        status: pass
    human_judgment: false
  - id: D5
    description: "The hash, the snapshot and the per-tick repair all repair the list, and the guard fails without the sanitizer call in repairWorldFields"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/guards/world-record-repair.test.ts"
        status: pass
    human_judgment: false
  - id: D6
    description: "The station's E.C.M. tick prints as the last tag, 0 included, round-trips, and is refused or removed outside the uint32 ticks"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/v7-world-records.test.ts#the tick of the station's E.C.M. (FOUND-23, D-09)"
        status: pass
    human_judgment: false

duration: 37min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 04: E.C.M. Blasts and the Station's E.C.M. Tick Summary

**World snapshot 7 carries the list of running E.C.M. blasts and the tick at which the station's own E.C.M. fires; both are absent from the hash and the snapshot at rest, so no golden, fixture or hash literal moved**

## Performance

- **Duration:** 37 min, most of it the wait for the shared test machine and the full run there
- **Started:** 2026-12-23T14:22Z
- **Completed:** 2026-12-23T15:00Z
- **Tasks:** 2
- **Files modified:** 8 (5 source modules, 3 test files of which 1 new)
- **Start commit (`$START`):** `da02aa1f6b8cc7a68ffb8ff9a4d568148e2904a9`

## Accomplishments

- `World.ecmBlasts` holds each running blast as owner, position, start tick and pulses left. A blast in flight survives the hash, the snapshot and the restore, and both worlds stay equal over 300 further steps.
- The parser refuses a list past 256 before it reads an entry, a static, reserved or never issued owner, a second blast of one owner and tick, and any leaf outside its bounds. `sanitizeEcmBlasts` drops the same entries; a property test compares the two on 500 random entries.
- `StationRecord.ecmDueTick` follows `wakeAt` through the type, the hash (`;ecm:`), the codec and the sanitizer.
- The guard `world-record-repair` covers the new list.
- Nothing in the step creates, pulses or removes a blast.

## Task Commits

1. **Task 1: the list of running E.C.M. blasts** - `f1d02287` (feat)
2. **Task 2: the station's E.C.M. tick** - `924fd0e2` (feat)

## TDD record

The tests of each task were written and run before its code. They were committed with the code, not in a commit of their own, because the plan's executor brief says that every commit leaves the full suite green; `workflow.tdd_mode` is off, so no RED-commit gate applies.

- **Task 1 RED:** three files, exit 1, 71 failed, 770 passed. The failures of `v7-world-records.test.ts` include calls of functions that did not exist yet.
- **Task 2 RED:** two files, exit 1, 15 failed, 842 passed. Every failure is a new case and fails on its assertion.

## Scratch Proofs

Each edit of `src/` was made once, run, undone from a copy and never committed.

| Break | Caught by |
|-------|-----------|
| no `sanitizeEcmBlasts` in `repairWorldFields` | the guard, and "should run in every step" |
| no `sanitizeEcmBlasts` in `hashWorld` | "should repair the list before it prints" |
| the parser without the `nextId` check | the row "the next id, never issued" |
| the sanitizer without the cut at 256 | "should keep 256 blasts and cut 257 to the first 256" |
| `isPristineStation` without `ecmDueTick` | "should print, round-trip and survive the repair", 2 cases |
| `restoreStation` without `ecmDueTick` | the same 2 cases |

## Verification

| Command | Result |
|---------|--------|
| Task 1 verify (4 files) | exit 0, 866 passed |
| Task 2 verify (4 files, then `goldens.sha256`) | exit 0, 905 passed, 21 goldens verify |
| `docker compose run --rm typecheck` | exit 0 (after Task 1 and after Task 2) |
| `docker compose run --rm lint` | exit 0 (after Task 1 and at `924fd0e2`) |
| Full suite on the test machine, snapshot `924fd0e2` (the plan's last code commit) | exit 0 in 697 s; 608 files passed, 1 skipped; 19925 tests passed, 184 skipped; second run 348 passed |
| `sha256sum -c --quiet` of `goldens`, `content-goldens` and `fixtures` | exit 0 each |
| `LC_ALL=C comm -23 baseline/hash-literals.txt <new inventory>` | prints nothing; both files have 157 lines |

Acceptance criteria by `rg -c`: `sanitizeEcmBlasts\(world\)` 1 in each of step.ts, serialize.ts and snapshot.ts; `ecmDueTick` 3 in world.ts and 15 in snapshot.ts.

The 20-seed, collisions and traffic runs were not rerun by this plan: D-07 gives them to plan 34-07 (round 1).

## Decisions Made

- See `key-decisions`. The plan fixed the rules of the owner and of the repeated pair but not the reason codes.

## Deviations from Plan

### Differences

- The populated world of the mid-blast test gives its two ships the test pilot, where `v6-cadence.test.ts` has ships without an AI. A ship without an AI is not steered and stood still over the 300 steps, so the test would have compared two worlds at rest.
- The tests of each task share a commit with its code (see the TDD record).

**Total deviations:** 0 auto-fixed, 2 notes. **Impact:** none on behaviour or scope.

## Issues Encountered

- No advisor model was available in this session, so the consults that the user's global instructions ask for did not happen.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- **Plan 34-06:** the seams guard still has to name the producer's duty at the bound: at `MAX_ECM_BLASTS` the launch point refuses the new blast and reports it (Phase 37).
- **Phase 37:** one owner may start one blast per tick; a second one with the same start tick is dropped by the next repair. A spent blast has to be removed in the tick of its last pulse, because an entry with 0 pulses left is not legal state. The guard sees `world.ecmBlasts.push(...)` and an assignment, not a write through an index or an alias (`world.ecmBlasts[0].pulsesLeft -= 1`).
- **Phase 38:** `ecmDueTick` absent means that no timer runs; 0 is a value.
- FOUND-23 is shared with later plans of the phase, so it is complete only for this part. `STATE.md`, `ROADMAP.md` and `REQUIREMENTS.md` were not touched.

## Self-Check: PASSED

- The created file `tests/sim/world/v7-world-records.test.ts` exists.
- Commits `f1d02287` and `924fd0e2` are ancestors of HEAD.
- `commits: 2` is `git rev-list --count da02aa1f..924fd0e2`, read from the ledger file.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*
