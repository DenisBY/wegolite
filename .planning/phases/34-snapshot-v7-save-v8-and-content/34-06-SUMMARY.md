---
phase: 34-snapshot-v7-save-v8-and-content
plan: 06
subsystem: sim
tags: [priority-ai, packed-params, rng-purposes, population-tags, seams-guard, tripwire, missiles, ecm, vitest, fast-check]

requires:
  - phase: 34 plan 01
    provides: baseline/ (checksums of the goldens and fixtures, the hash-literal inventory)
  - phase: 34 plan 03
    provides: world snapshot 7 with the missile, E.C.M. and launch-tick fields; the PROJECT.md row that lets the param list grow to 31 keys
  - phase: 34 plan 04
    provides: World.ecmBlasts and the station's ecmDueTick, with their sanitizers
  - phase: 34 plan 05
    provides: the player's six version-7 combat members and clearMissileState
provides:
  - "Packed AI param key msl = [ecmDueTick, launchAdjust], engine-side, absent while both entries are at their defaults"
  - "Accessors ecmDueTick, setEcmDueTick, launchAdjust and setLaunchAdjust in src/sim/ai/priority/state.ts"
  - "AI event name shipHitByECM (appended, no handler and no post) and MISSILE_TREE_ID (a name only, not in TREE_IDS)"
  - "RNG purposes ecmfit 21, missilefit 22, missilelaunch 23 and ecmproof 24, stateless, with no consumer"
  - "Population tags missiles 14 and ecm 15, with no draw"
  - "tests/guards/v26-seams-tripwire.test.ts: rules (a) to (k), each naming the phase that owes the producer or the reader"
  - ".planning/phases/34-snapshot-v7-save-v8-and-content/34-PHASE35-TABLES.md: 135 kind sites, 28 hit consumers, the oracle note"
affects: [34-07, 34-11, 34-12, 35, 36, 37, 38, 39, 40, 41, priority-ai, rng, population, guards]

estimate:
  tokens: 85000
  tasks: 3
actuals:
  tokens: 25007
  tasks: 3
  commits: 7
plan_head_before: 13106953ea056d602247dcb62dec42f36a37692a
plan_head_after: 4d61fecd8095981c763b0a93d8e12b88dfe91b22

tech-stack:
  added: []
  patterns:
    - "A packed param key that is absent at its defaults: every write path goes through one store function that removes the key when the tuple equals the defaults"
    - "A per-entry domain (entryMax) on a packed tuple, checked on the read and on the entry write"
    - "A seams guard exempts existing lines by their trimmed text per file, each once, so a moved line passes and a further line fails"

key-files:
  created:
    - tests/guards/v26-seams-tripwire.test.ts
    - .planning/phases/34-snapshot-v7-save-v8-and-content/34-PHASE35-TABLES.md
  modified:
    - src/sim/ai/priority/state.ts
    - src/sim/ai/priority/trees.ts
    - src/sim/ai/types.ts
    - src/sim/rng.ts
    - src/sim/world/population/streams.ts
    - tests/sim/ai/priority-params.test.ts
    - tests/sim/ai/priority-state.property.test.ts
    - tests/sim/rng.test.ts
    - tests/sim/world/population/plan.oracle.test.ts
    - tests/guards/npc-missiles-tripwire.test.ts

key-decisions:
  - "msl is removed by one private store function that both writeSlot and the entry writers use, so no write path can leave [0, 0] behind"
  - "The launch-adjust entry is bounded to 0 or 1 by a per-entry maximum (entryMax), on the read and on the direct entry write"
  - "Rule (j) of the seams guard lists the eight hasEcm lines by their trimmed text per file, not by line number"
  - "The pick of an NPC's missile draws from the missilelaunch stream after the launch roll, so no fifth purpose is reserved"

requirements-completed: [FOUND-23]

coverage:
  - id: D1
    description: "msl stores the E.C.M. due tick and the launch-adjust flag, and exists only while one of them is not at its default; an AI that never set one, or set and cleared one, has the params and the hash it had before"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts#should give one params text and one hash for never set, set then cleared, and cleared then restored (D-02)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts#should never store a tuple outside its domain, and store none exactly when both entries read their defaults"
        status: pass
      - kind: other
        ref: "local run of tests/app/session/tick-parity.test.ts, repop-session.test.ts, flight-start-parity.test.ts and tests/guards/ai-reachability.test.ts: the twin hash, POPULATED_AI_HASH and REPOP_HASH unmoved"
        status: pass
    human_judgment: false
  - id: D2
    description: "A stored msl with an entry outside its domain reads as the default, and a write outside the domain is refused"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts#should refuse a tick or a flag outside its domain and keep what is stored"
        status: pass
    human_judgment: false
  - id: D3
    description: "The param list has 31 keys under the snapshot's 32, and a component with every key at its largest value passes the parser"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts#should read the largest legal tuple as it stands, also after the codec"
        status: pass
    human_judgment: false
  - id: D4
    description: "shipHitByECM and the tree id missile exist as names only"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts#holds the 23 previous names in their order, then the 13 appended names, then shipHitByECM"
        status: pass
      - kind: unit
        ref: "tests/guards/v26-seams-tripwire.test.ts#(a) should fail on the literal \"shipHitByECM\" outside the event names"
        status: pass
    human_judgment: false
  - id: D5
    description: "Four purposes (21 to 24) and two population tags (14, 15) are appended; every existing code and pinned draw is unchanged"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/rng.test.ts#forks the reserved stateless %s purpose (code %i) apart from every other stream (plans 27-05 and 34-06)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/population/plan.oracle.test.ts (the literal tag table) and tests/sim/world/population/repop-streams.test.ts (the pinned vectors, unchanged)"
        status: pass
    human_judgment: false
  - id: D6
    description: "A guard fails, naming the owing phase, when a v2.6 seam gets a producer or a reader"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/guards/v26-seams-tripwire.test.ts (27 tests: the tree passes, each rule (a) to (k) fails on a synthetic input)"
        status: pass
    human_judgment: false
  - id: D7
    description: "34-PHASE35-TABLES.md has a verdict for every kind site and every hit consumer, and the lists equal the searches on the tree"
    requirement: FOUND-23
    verification:
      - kind: other
        ref: "the plan's Task 3 verify command: 135 sites, 28 files, no missing row, three sha256sum -c exit 0"
        status: pass
      - kind: other
        ref: "a script opened each of the 112 cited Oolite line ranges in the checkout and matched it against the text the row claims"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 06: The AI's Missile Timers, Reserved Names, the Seams Guard and the Tables Summary

**The packed AI key `msl` that is absent at its defaults, four reserved random purposes and two population tags, a guard with a rule for every v2.6 seam that has no producer, and the kind and hit tables Phase 35 builds from.**

## Performance

- **Duration:** about 45 min
- **Started:** 2026-12-23T15:14:13Z
- **Completed:** 2026-12-23T15:59Z
- **Tasks:** 3
- **Files modified:** 12 (2 created)
- **Start commit:** `13106953ea056d602247dcb62dec42f36a37692a`

## Accomplishments

- `msl = [ecmDueTick, launchAdjust]` is the 31st packed param key. It is engine-side, so it survives the start of the script. No write path can store `[0, 0]`: `writeSlot` and the entry writers share one store function that removes the key at its defaults. No other packed key changed what it stores, and no twin or populated-AI hash moved.
- `shipHitByECM` is appended to the AI event names and `MISSILE_TREE_ID` is declared. Nothing handles, posts or builds either.
- The purposes `ecmfit` 21, `missilefit` 22, `missilelaunch` 23 and `ecmproof` 24 and the tags `missiles` 14 and `ecm` 15 are appended. No stream moved: the pinned vectors of `rng.test.ts` and `repop-streams.test.ts` pass unchanged.
- `tests/guards/v26-seams-tripwire.test.ts` holds rules (a) to (k). Each message names the phase, the seam and the requirement, and what the merged plans say that phase owes (the refusal at `MAX_ECM_BLASTS`, the FIDELITY.md row for `activePylon` and `ecmTicksLeft`, the injector switch at the player's death, both chunk names in the budget spec).
- `34-PHASE35-TABLES.md` gives a verdict for all 135 kind sites (16 yes, 3 own branch, 25 already, 68 no, 23 not a body kind) and all 28 hit consumers, and says what the recorded population can prove for Phase 38.

## Task Commits

1. **Task 1: the key msl, the event name and the tree id** - `3e5c98de` (test, RED), `5417cc7f` (feat, GREEN), `937e3c78` (test: the launch-adjust bound on a direct entry write)
2. **Task 2: reserved purposes and tags, and the seams guard** - `c3c8d51e` (test, RED), `39b3e37b` (feat, GREEN, with the amended missiles tripwire), `d208efdd` (test: the seams guard)
3. **Task 3: the tables for Phase 35** - `4d61fecd` (docs)

`d208efdd` is the last code commit. The remote suite ran at it.

## TDD record

| | RED run | Target | Classifier |
|---|---|---|---|
| Task 1 | exit 1, 34 failed, 39 passed | `priority-params.test.ts > AI_EVENT_NAMES > holds the 23 previous names in their order, then the 13 appended names, then shipHitByECM`; expected a length of 37, got 36 | `RED_EVIDENCE_OK` |
| Task 2 | exit 1, 11 failed, 138 passed | `rng.test.ts > worldSeedFor and forkSeed vectors (D-02, D-04) > forks the reserved stateless ecmfit purpose (code 21) apart from every other stream`; expected undefined to be 21 | `RED_EVIDENCE_OK` |

Semantic assessment: both targets ran and failed on the planned assertion, not on a load, syntax or fixture fault. For Task 1 the first recording gave a multi-line diff, which the TAP adapter refuses (`invalid_record`), so a one-line length assertion was added to the same test and recorded. The seams guard has no RED commit of its own: it is a guard that must pass on the tree, and each of its rules is shown to fail by a synthetic input in the same file.

## Scratch Proofs

Broken copies were mounted into the container over the real file; the worktree was never edited for a proof.

| Proof | Broken copy | Result |
|---|---|---|
| m1 | the store function never removes `msl` | 13 tests fail |
| m2 | no domain check on the read of `msl` | 10 tests fail |
| m3 | the entry writers bypass the store function | 11 tests fail |
| m4 | `ecmDueTick` declared script-side | 13 tests fail |
| m5 | no `entryMax` check on the entry write | 0 tests failed at first; after `937e3c78` 1 test fails |
| t1 | the missiles tripwire of `c3c8d51e` (before the amendment) over the new `streams.ts` | 12 tests fail; rules (f) and (g) both name `streams.ts:61`, so the amendment is needed and is not vacuous |

## Verification

| Command | Result |
|---|---|
| Task 1 verify: `docker compose run --rm test npx vitest run` on `priority-params`, `priority-state.property`, `priority/handlers`, `priority/responses.replay`, `guards/ai-reachability`, `guards/npc-missiles-tripwire` | exit 0, 6 files, 235 passed |
| `docker compose run --rm test npx vitest run tests/sim/ai` | exit 0, 46 files, 1540 passed |
| Local D-02 pins: `tests/app/session/tick-parity.test.ts`, `repop-session.test.ts`, `flight-start-parity.test.ts`, `tests/guards/ai-reachability.test.ts` | exit 0, 4 files, 76 passed |
| Task 2 verify: `test -f tests/guards/v26-seams-tripwire.test.ts && docker compose run --rm test npx vitest run tests/sim/rng.test.ts tests/sim/world/population tests/guards/npc-missiles-tripwire.test.ts tests/guards/v26-seams-tripwire.test.ts tests/guards/v25-seams-tripwire.test.ts` | exit 0, 26 files, 850 passed, 1 skipped |
| `docker compose run --rm typecheck` (after Task 1 and after Task 2) | exit 0 both times |
| `docker compose run --rm lint` (after Task 1 and after Task 2) | exit 0 both times |
| Task 3 verify (the plan's one-liner) | exit 0; 135 sites and 28 files found; it prints no missing site and no missing file |
| `sha256sum -c --quiet` of `baseline/goldens.sha256`, `content-goldens.sha256`, `fixtures.sha256` | exit 0, 0, 0 |
| Hash-literal inventory against `baseline/hash-literals.txt` | 157 lines both; `comm -23` and `comm -13` print nothing |
| `git diff --name-only 13106953..HEAD -- tests/acceptance tests/measure tests/golden` | prints nothing |
| Remote: `~/.claude/scripts/wegolite-remote-run.sh run --rm test` | snapshot `d208efdd`, exit 0; 610 files passed, 1 skipped (611); 20079 tests passed, 184 skipped (20263); 645.76 s. Second project `sun-close-replay`: 1 file, 348 passed |

Acceptance criteria by `rg -c`: `^  "msl",$` in state.ts 1; `shipHitByECM` in types.ts 2; `MISSILE_TREE_ID = "missile"` in trees.ts 1; `missilelaunch: 23` in rng.ts 1; `missiles: 14` in streams.ts 1. The literal key list of the test differs from before only by the appended `"msl"`.

The 20-seed, collisions and traffic runs were not rerun by this plan: D-07 gives them to plan 34-07 (round 1), after the whole snapshot bump.

**Five rows of the tables, picked with a seeded random choice, opened and checked** in the Wegolite file and in the Oolite checkout:

1. `src/sim/ai/priority/helpers.ts:804` (`isDerelict`, no; `ShipEntity.m:7702-7705`): correct.
2. `src/sim/ai/pilots/test-pilot.ts:44` and `:97` (`TEST_PILOT_SCAN_KINDS`, `seek`, already; `ShipEntity.m:8486-8493`): correct; the list names the missile at `:51`.
3. `src/sim/world/departure.ts:1272` (`witchspaceBlocker`, yes; `ShipEntity.m:12519-12521`, `:12528`): correct.
4. `src/app/hud-model.ts:193` (`buildContacts`, own branch; `ShipEntity.m:5663-5664`): correct; the compared value is the kind of a scanner contact.
5. `src/sim/combat/alert.ts:193` and `src/sim/world/view-impl.ts:802` (already; `ShipEntity.m:6436-6438`): the verdict was right, the description was not. `alert.ts` does not ask for a ship target; it is called for a target known to be the player. The row was corrected before the commit.

## Decisions Made

- **One store function for `msl`.** The plan asks that the key be absent at its defaults on every write path. A private `storeList` is the last step of `writeSlot` and of the entry writers, so there is one place that decides.
- **A per-entry maximum.** `PrioritySlotSource.entryMax` bounds the flag to 0 or 1 and the tick to a uint32. The read rejects a stored tuple outside it, and `writeEntry` refuses a value above it. No other key has one, so no other key changed.
- **The eight `hasEcm` lines are listed by text.** Rule (j) exempts the first exact copy of each listed line in its file. A line that only moves still passes; a second copy, a changed line and a line in another file fail.
- **`ids.ts` is the home of the kind in rule (d).** The plan says "outside the type's own declaration"; `ENTITY_KINDS` and `BODY_KINDS` live there. The file holds no object literal of the kind today.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - plan statement about Oolite] `shipHitByECM` is not posted only to missiles**
- **Found during:** Task 1
- **Issue:** The plan describes the event as "posted to a missile by an E.C.M. pulse". Oolite sends it to every ship in the pulse radius (`OOECMBlastEntity.m:75-88`); only the missile's handler set answers (`oolite-priorityai.js:4967`).
- **Fix:** The comment at the event name says what Oolite does. No behaviour and no decision is touched.
- **Files modified:** src/sim/ai/types.ts
- **Commit:** `5417cc7f`

**2. [Rule 2 - missing test] A direct entry write of the launch adjust above 1 was not pinned**
- **Found during:** Task 1, scratch proof m5
- **Issue:** Removing the `entryMax` check from `writeEntry` failed no test.
- **Fix:** One assertion in the domain-refusal test.
- **Files modified:** tests/sim/ai/priority-params.test.ts
- **Commit:** `937e3c78`

**3. [Rule 1 - own draft] Corrections to the tables before their commit**
- **Found during:** Task 3
- **Issue:** The cite check found 8 of 109 Oolite line references off by one to five lines (for example `Universe.m:5577` for `5578`, `PlayerEntity.m:5687` for `5689`). The random-row check found one wrong description (row 5 above), and following it up found `contacts.ts:190` in the wrong group (it compares the kind of a debris contact, not of a body) and one wrong function name (`writeShared`, not `fire`). One sentence said that every end of a missile is `ship.explode()`; a shot missile dies in `takeEnergyDamage` directly.
- **Fix:** All corrected and the checks rerun before the commit: every cited range matches, every site is in exactly one row.
- **Files modified:** .planning/phases/34-snapshot-v7-save-v8-and-content/34-PHASE35-TABLES.md
- **Commit:** `4d61fecd`

### Other differences

- **Commit trailer.** The plan's brief names Opus; the commits carry `Co-Authored-By: Claude Fable 5.2`, the model that ran the plan, as plan 34-03 did.
- **`tests/sim/world/population/repop-streams.test.ts` is unchanged.** The plan lists it and says it changes only if it pins a count. It pins none.
- **The remote run started before the tables were committed.** It ran at `d208efdd`, the last code commit; `4d61fecd` adds one planning document and no code or test.
- **`.planning/WINDOWS.md` was not written.** The plan leaves no stub, no skipped test and no verify that was not run.

## Issues Encountered

- No advisor model was available in this session, so the consults that the user's global instructions ask for did not happen.
- Rule (k) of the seams guard catches a property `exhaust` as a member access, a bracket access, a key and a name inside braces. A later bare use of the destructured name on another line is not caught; the destructuring line itself is. This is the usual limit of a text tripwire and is stated in the test.
- The research files cite two Oolite lines that differ from the checkout at the pin: `collideWithShip:` is at `ShipEntity.m:11020` (the research says `11013`), and the blast's `takeEnergyDamage` call is at `:7639-7643` (the research says `:7636-7640`). The tables use the checked lines.

## Known Stubs

None. The reserved names have no consumer by design, and the seams guard fails on the first one.

## User Setup Required

None.

## Next Phase Readiness

- **Plan 34-07** runs round 1 of the acceptance comparison on the finished snapshot bump.
- **Plan 34-12** adds `hasEcm`, `missileLaunchPosition` and `exhaust` to the NPC records under `src/content/`, which rules (j) and (k) leave alone. Its verify already runs both guards.
- **Phase 35** starts from `34-PHASE35-TABLES.md`. Line numbers there are those of `d208efdd`; rerun the searches of sections 1 and 2 first. It removes or narrows rules (a) to (d), the `ecmproof` half of (h) and the catalogue part of (k) in the commits that add the producers. Seven gaps are listed in the tables (five under section 1, two under section 2) and belong in the headless reference before they are relied on: the scanner colour of a missile, its mass, whether a destroyed missile throws wreckage, what its `explosion_type` draws, the order of a laser hit and a detonation in one frame, what the death screen prints when a missile kills the player, and where a blast's records stand in the tick.
- **Phase 38** needs a new population recording only to compare the type choice of a starting missile and the `has_ecm` roll; the present fixtures can check the populator's own rule and its E.C.M. awards.
- Two out-of-scope observations are in `deferred-items.md`.

## Self-Check: PASSED

Every file of `key-files` and the two planning files exist; the seven commits `3e5c98de`, `5417cc7f`, `937e3c78`, `c3c8d51e`, `39b3e37b`, `d208efdd` and `4d61fecd` are ancestors of HEAD; `git rev-list --count 13106953..HEAD` printed 7 before this summary's own commit.
