---
phase: 34-snapshot-v7-save-v8-and-content
plan: 03
subsystem: sim
tags: [world-snapshot, hash, sanitizer, spawn-gate, missiles, ecm, tripwire, vitest, fast-check]

requires:
  - phase: 34 plan 01
    provides: baseline/ (checksums of the goldens and fixtures, the hash-literal inventory, COMMANDS.md)
  - phase: 27 (v2.5)
    provides: world snapshot version 6, cleanV6Fields, the v6 hash and cadence tests this plan copies
provides:
  - WORLD_SNAPSHOT_VERSION 7; a version-6 snapshot is refused with the reason version
  - "Every v7 bound in src/sim/world/limits.ts: MISSILE_KEYS, MissileKey, isMissileKey, MAX_ENTITY_MISSILES, MAX_PLAYER_PYLONS, MAX_ECM_BLASTS, ECM_BLAST_PULSES, PLAYER_TARGET_MEMORY_SIZE, MAX_ECM_TICKS_LEFT"
  - "Entity, SpawnInit and EntitySnapshot members missiles, nextMissileTick and hasEcm, in the spawn gate, the hash, the codec and cleanV7Fields"
  - "Hash segments mis:, mnx: and ecm:1 after facc:, each omitted at its pristine value"
  - tests/sim/world/v7-hash.test.ts and tests/sim/world/v7-cadence.test.ts
  - "The missiles tripwire with the typed members allowed, the four codec modules exempt and rule (g) against any fill outside them"
  - "Four PROJECT.md Key Decisions rows: snapshot version 7, the v2.6 re-pin approval, the three approved frozen-file edits, the repopulation ceiling"
affects: [34-04, 34-05, 34-06, 34-07, 34-08, 34-09, 35, 37, 38, world-snapshot, hash, missiles, ecm]

actuals:
  tokens: 52436
  tasks: 3
  commits: 5
plan_head_before: 662caa3f2484697e78628ca3df65b71775a5ab47
plan_head_after: c649323997ab997e433e03b9662f2532dd32d3a5

tech-stack:
  added: []
  patterns:
    - "A v7 field follows the six places of a v6 field: limits, entity and SpawnInit, spawn gate, hash segment, codec, sanitizer"
    - "The missiles tripwire keeps one list of exact member lines the entity may declare, and a separate rule for a property filled outside the codec"

key-files:
  created:
    - tests/sim/world/v7-hash.test.ts
    - tests/sim/world/v7-cadence.test.ts
  modified:
    - src/sim/world/limits.ts
    - src/sim/world/entity.ts
    - src/sim/world/world.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/sanitize.ts
    - tests/guards/npc-missiles-tripwire.test.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/sim/world/sanitize.test.ts
    - tests/sim/world/spawn-refusal.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "No lower bound of its own for the player's fuel accumulator: the burn and the leak add 1 before they take fuel and run only with fuel above 0, so 0 stays the bound; the MAX_FUEL_ACCUMULATOR doc is corrected"
  - "The spawn gate looks for a hole only among the first MAX_ENTITY_MISSILES entries, so a forged length costs no more than a legal load; a longer array is outOfDomain anyway"
  - "The sanitizer drops unknown entries and holes and keeps the first 32 valid keys in order; the parser refuses the length before it reads any entry"
  - "Rule (g) of the tripwire watches a filled hasEcm only in the spawn paths, because hasEcm is also a fact of the threat assessment in sim.ts, threat.ts and view-impl.ts"
  - "nextMissileTick is the earliest tick of the next launch (Oolite refuses a launch before missile_launch_time), a uint32, parsed with the reason counter"

requirements-completed: [FOUND-23]

coverage:
  - id: D1
    description: "The world snapshot is version 7; versions 4, 5, 6 and 8 are refused with the reason version"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#writes version 7"
        status: pass
    human_judgment: false
  - id: D2
    description: "A world that sets no v7 field prints the text it printed in version 6 (PRISTINE_SECTION copied verbatim from v6-hash.test.ts)"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/v7-hash.test.ts#should print the pinned pristine section"
        status: pass
      - kind: other
        ref: "sha256sum -c of baseline/goldens.sha256, content-goldens.sha256 and fixtures.sha256; comm -23 of baseline/hash-literals.txt"
        status: pass
    human_judgment: false
  - id: D3
    description: "The missile load is an ordered typed list, never a count: refused at the spawn, hashed as mis:, always written, cut and cleaned by the sanitizer; 32 accepted, 33 refused"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/spawn-refusal.test.ts#the missiles SpawnInit member (FOUND-23, D-10)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#the missile load in the snapshot (FOUND-23, D-10)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/sanitize.test.ts#sanitizeEntity on the missile load (FOUND-23, D-10)"
        status: pass
    human_judgment: false
  - id: D4
    description: "nextMissileTick and hasEcm in all six places; the segments print in the order mis, mnx, ecm after every v6 segment"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/v7-hash.test.ts#should print mis:, mnx: and ecm: in that order after every v6 segment"
        status: pass
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#the next launch tick and the E.C.M. fitting in the snapshot (FOUND-23, D-09)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/sanitize.test.ts#should always repair the three v7 fields in one pass, keep every valid value and leave a world the parser accepts"
        status: pass
    human_judgment: false
  - id: D5
    description: "An entity of kind missile round-trips with its owner, target, flown distance, spawn tick and velocity in existing fields"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/world/v7-hash.test.ts#should round-trip an entity of kind missile with its owner, target, flown distance, spawn tick and velocity"
        status: pass
    human_judgment: false
  - id: D6
    description: "Equal hashes at 30, 60 and 144 Hz with every v7 entity field set, also when the world is restored from a snapshot at half the run"
    requirement: FOUND-23
    verification:
      - kind: integration
        ref: "tests/sim/world/v7-cadence.test.ts"
        status: pass
    human_judgment: false
  - id: D7
    description: "The missiles tripwire allows the typed members and the codec, and fails on any fill of the load, the launch tick or (in the spawn paths) the E.C.M. fitting"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/guards/npc-missiles-tripwire.test.ts"
        status: pass
    human_judgment: false
  - id: D8
    description: "PROJECT.md records snapshot version 7 and the owner decisions D-01 to D-06 with the plans that owe each approved edit"
    verification:
      - kind: other
        ref: "rg -c of the four row titles in .planning/PROJECT.md, each 1; tests/contract/fidelity.test.ts"
        status: pass
    human_judgment: false

duration: 38min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 03: World Snapshot 7 and the Entity Fields Summary

**World snapshot version 7 with the typed missile load, the tick of the next launch and the E.C.M. fitting on every entity, each omitted from the hash at its pristine value, so that no golden, fixture or hash literal moved**

## Performance

- **Duration:** 38 min, about 21 of them the two full runs on the test machine
- **Started:** 2026-12-23T13:43Z
- **Completed:** 2026-12-23T14:21Z
- **Tasks:** 3
- **Files modified:** 14 (6 source modules, 6 test files of which 2 new, FIDELITY.md, PROJECT.md)
- **Start commit (`$START`):** `662caa3f2484697e78628ca3df65b71775a5ab47`

## Accomplishments

- `WORLD_SNAPSHOT_VERSION` is 7. A version-6 snapshot is refused with the reason `version`.
- `limits.ts` declares every v7 bound of the phase, so plans 34-04 to 34-06 add fields without editing it.
- `Entity.missiles` is an ordered list of `MissileKey`s (D-10), `Entity.nextMissileTick` a uint32 world tick and `Entity.hasEcm` a boolean. Each is refused at the spawn outside its bound, hashed as `mis:`, `mnx:` or `ecm:1` after `facc:`, always written by the codec and repaired by `cleanV7Fields`.
- A pristine world prints exactly the text it printed before: `PRISTINE_SECTION` in `v7-hash.test.ts` is the text of `v6-hash.test.ts`, extracted by a script and checked identical with `diff`.
- A missile in flight needs no field of its own (D-11): an entity of kind `missile` round-trips with an equal hash.
- 30, 60 and 144 Hz give one hash, and so does a run whose world is restored from its JSON snapshot at half the run.
- The missiles tripwire now allows the four typed member lines and the four codec modules, and its new rule (g) fails on the first spawn path that fills the load.
- PROJECT.md holds the four rows; FIDELITY E-194 and the row "NPCs carry no missiles and no escape pod in v2.4" say what the entity holds now.

## Task Commits

1. **Task 1 (tracer): snapshot 7 with the missile load, end to end** - `cb31dd23` (feat)
2. **Task 2 RED: failing tests for the two fields** - `88a3d8fa` (test)
3. **Task 2 GREEN: the next launch tick and the E.C.M. fitting** - `116ac002` (feat)
4. **Task 2: rewrap one doc comment** - `649eebb8` (style)
5. **Task 3: the four PROJECT.md rows** - `c6493239` (docs)

## TDD record (Task 2)

- **RED:** `docker compose run --rm -T test npx vitest run --reporter=tap-flat` over the six files of the task's verify: exit 1, 1595 passed, 60 failed. Every failure is a new Task 2 case and fails on its assertion.
- **Target:** `tests/sim/world/v7-hash.test.ts > a v7 world that sets no new field hashes as v6 did (FOUND-23, D-02) > should spawn with a next launch tick of 0, print no mnx: at 0 and mnx:1 at 1`, `AssertionError: expected undefined to be +0` at line 229.
- **Classifier:** the six-file report is not valid TAP (multi-line diff messages), so `check tdd-red-evidence` answered `invalid_record` for it. The target was rerun alone with the same reporter (exit 1, 1 failed, 22 skipped) and that record got `RED_EVIDENCE_OK`. Semantic assessment: the target ran and failed on the planned assertion; no load, syntax or fixture fault.
- **GREEN:** the same six files, 1655 passed, exit 0.

## Scratch Proofs

Each edit of `src/` was made once, run, undone with `git checkout -- <file>` and never committed.

| Break | Caught by |
|-------|-----------|
| `mis:` printed only above one missile | `v7-hash.test.ts`, 5 cases |
| `ecm:1` printed before the last segment | `v7-hash.test.ts`, 4 cases |
| `nextMissileTick` left out of `requireFiniteEntity` | `snapshot-codec.test.ts`, "should refuse a non-finite next launch tick when snapshotting" |
| the sanitizer's cut to 32 removed | `sanitize.test.ts`, "should cut a load of 33 to its first 32" |
| the spawn gate accepts 33 missiles | `spawn-refusal.test.ts`, "one entry over MAX_ENTITY_MISSILES" |
| `restoreWorld` restores `nextMissileTick` as 0 | `v7-cadence.test.ts`, the interrupted run |
| `restoreWorld` takes `e.missiles` without a copy | nothing, and rightly: `restoreWorld` builds from the private copy of `parseWorldSnapshot`, so the spread there changes nothing a caller can see |

## Verification

| Command | Result |
|---------|--------|
| Task 1 verify (8 files: v7-hash, v6-hash, v5-hash, snapshot-codec, sanitize, spawn-refusal, the tripwire, fidelity) | exit 0, 1712 passed, 1 skipped; run again after the commit as the tracer gate, same result |
| Task 2 verify (6 files, `v7-cadence.test.ts` present) | exit 0, 1655 passed |
| Task 3 verify (fidelity, frozen-harness, three `sha256sum -c --quiet`) | exit 0, 71 passed, 1 skipped; 21 goldens, 14 content goldens and 334 fixtures verify |
| `docker compose run --rm lint` | exit 0 (after Task 1 and after Task 2) |
| `docker compose run --rm typecheck` | exit 0 (after Task 1 and after Task 2) |
| Full suite on the test machine, snapshot `cb31dd23` (Task 1) | exit 0 in 628 s; 606 files passed, 1 skipped; 19773 tests passed, 184 skipped; second run 348 passed |
| Full suite on the test machine, snapshot `c6493239` (the plan's last commit) | exit 0 in 626 s; 607 files passed, 1 skipped; 19835 tests passed, 184 skipped; second run 348 passed |
| `LC_ALL=C comm -23 baseline/hash-literals.txt <new inventory>` | prints nothing; both files have 157 lines, and the new tests add no quoted hash literal |
| `git diff --name-only $START..HEAD -- tests/acceptance tests/measure tests/golden` | prints nothing |

Acceptance criteria by `rg -c`: `WORLD_SNAPSHOT_VERSION = 7` 1; `MISSILE_KEYS` in limits.ts 5; `missiles: MissileKey[];` in entity.ts 1; `nextMissileTick` in snapshot.ts 10; `hasEcm` in entity.ts 2; each of the four PROJECT.md row titles 1.

The 20-seed, collisions and traffic runs were not rerun by this plan: D-07 gives them to plan 34-07 (round 1), after the whole snapshot bump.

## Decisions Made

- The player's fuel accumulator gets no lower bound of its own (review item R1-3). The evidence is in the `MAX_FUEL_ACCUMULATOR` doc: `PlayerEntity.m:2775-2780`, `PlayerEntityControls.m:1112-1124` and `PlayerEntity.m:2802-2812`.
- `MAX_ECM_BLASTS` is the literal 256, equal to `MAX_ENTITIES`; `v7-hash.test.ts` pins the equality, because `limits.ts` takes no imports.
- Rule (g) is a function of its own (`loadFillViolations`), so the older synthetic cases of the guard keep their exact counts.
- The PROJECT.md rows state D-01 to D-06 in the words of 34-CONTEXT.md. Rows 3 and 4 carry no reversibility note beyond "cheap" for row 4, because CONTEXT gives none.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Two doc claims corrected before the first commit**
- **Found during:** Task 1
- **Issue:** My first doc of `Entity.missiles` said "in launch order", and the first doc of `MISSILE_KEYS` cited an owner decision S6. Oolite draws a random index at a launch (`ShipEntity.m:10597-10601`), and the cascade-mine deferral is REQUIREMENTS scope decision S2.
- **Fix:** the doc says the order is state because a launch draws an index into the list, and cites S2.
- **Committed in:** `cb31dd23`

**2. [Rule 3 - Blocking] The RED evidence was classified from a rerun of the target alone**
- **Found during:** Task 2
- **Issue:** Vitest's `tap-flat` report of the six files is not valid TAP once a failure prints a multi-line diff, so the classifier refused the record.
- **Fix:** the target test rerun alone with the same reporter, as the TDD reference allows; the six-file report was kept beside it under the ignored `.gsd/tdd-evidence/34-03/`.

### Other differences

- The commit trailer names Claude Fable 5.2, the model that ran, as the executor brief asks; the plan text names another model.
- Task 2 has one extra commit (`649eebb8`, style): my GREEN edit left one doc line of `snapshot.ts` too long.
- The tripwire's (b) case lists the two `missiles` members by hand instead of the whole allowed list: a second `nextMissileTick` line is no `missiles` member, so rule (f) is the one that catches it, and its case runs over the whole list.

**Total deviations:** 2 auto-fixed, 3 notes. **Impact:** none on behaviour or scope.

## Issues Encountered

- No advisor model was available in this session, so the consults that the user's global instructions ask for did not happen.
- `compose.yaml` fixes the project name, so `docker compose down` was never run; every container ran with `--rm`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plans 34-04 to 34-06 import the bounds from `limits.ts` and never declare them again. `MAX_ECM_BLASTS`, `ECM_BLAST_PULSES`, `MAX_PLAYER_PYLONS`, `PLAYER_TARGET_MEMORY_SIZE` and `MAX_ECM_TICKS_LEFT` have no consumer yet.
- A new entity field must follow the three v7 segments in `serializeEntity`, and `V7_ORDER` in `v7-hash.test.ts` lists the order. A world-line or station segment goes at the end of its own line (plan 34-04).
- The first spawn path that passes `missiles`, `nextMissileTick` or, in the populator, the departures, the population drafts or the traffic bridge, `hasEcm` trips rule (g) of `tests/guards/npc-missiles-tripwire.test.ts`. Phase 38 retires or rewrites the guard with `D29_MISSILE_TERM`.
- Rule (f) of the same guard fails on any entity member whose name holds `missile` and that is not one of the four allowed lines. A plan that adds such a member to `entity.ts` has to extend `ENTITY_MEMBERS_ALLOWED`.
- `restoreWorld` and the snapshot of a world mid-run are proven only for ships without an AI in `v7-cadence.test.ts`; the fields themselves have no writer before Phase 38.
- `.planning/STATE.md`, `ROADMAP.md` and `REQUIREMENTS.md` were not touched. FOUND-23 is shared with the save bump of plan 34-09, so it is complete only for the snapshot half.

## Self-Check: PASSED

- Created files exist: `tests/sim/world/v7-hash.test.ts`, `tests/sim/world/v7-cadence.test.ts`.
- Commits `cb31dd23`, `88a3d8fa`, `116ac002`, `649eebb8` and `c6493239` are ancestors of HEAD.
- `commits: 5` is `git rev-list --count 662caa3f..c6493239`, read from the ledger file.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*
