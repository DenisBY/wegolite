---
phase: 25-police-legal-status-bounty-and-rating
plan: 12
subsystem: simulation
tags: [police, station, groups, odds, threat, snapshot, hash, fidelity]
status: complete

requires:
  - phase: 25-10
    provides: "the police trees and the escort offer of the police list"
  - phase: 25-11
    provides: "the offence broadcast"
provides:
  - "STATION_GROUP_ID (3): the main station's group, led by the station; the station patrol joins it"
  - "StationRecord.target/distress/wakeAt/pending with the codec, the sanitiser and the view (stationTarget, alertCondition(3), defenseTargets(3), hasHostileTarget(3))"
  - "GroupRecord.addedAsGroup and the shared group rules in src/sim/world/view.ts (escortGroupIsApart, wingmanOwner, shipGroupOf, shipGroupShips, shipGroupLeader, sameShipGroup)"
  - "rejoinGroupAtEnd (src/sim/world/group-members.ts)"
  - "STATION_THREAT_HULL, BUOY_THREAT_HULL, staticAccuracy and stationAccuracy (src/sim/world/threat.ts); RNG purpose 'station' (13)"
affects: [25-13, 25-14, 25-15]

actuals:
  tokens: 46300 # chars/4 over the realized code and test diff (185,197 bytes); without the regenerated census golden (4,102 lines) and FIDELITY.md's table re-padding, which prettier redoes when a cell widens
  tasks: 4
  commits: 8 # git rev-list --count c7906b55..56cffdb1 (the SUMMARY commit follows)
plan_head_before: c7906b5516b29969bb9d7249b884123df92c5a1c
plan_head_after: 56cffdb1d03a32998ae1ff85b06c8e1c0e40505a

tech-stack:
  added: []
  patterns:
    - "A group made by system.addGroup is marked on its record; one rule in world/view.ts answers a ship's Oolite group for the AI and the world alike"
    - "A static body's setup draw is the first draw of a stateless fork (world seed, id, purpose), never stored"

key-files:
  created:
    - tests/sim/world/station-law-record.test.ts
    - tests/sim/ai/priority/patrol-odds.test.ts
  modified:
    - src/sim/world/ids.ts
    - src/sim/world/world.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/sanitize.ts
    - src/sim/world/serialize.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/group-members.ts
    - src/sim/world/escort-order.ts
    - src/sim/world/requests.ts
    - src/sim/world/threat.ts
    - src/sim/world/population/spawn.ts
    - src/sim/world/population/police.ts
    - src/sim/ai/priority/helpers.ts
    - src/sim/rng.ts
    - tests/app/session/tick-parity.test.ts
    - tests/e2e/combat.spec.ts
    - tests/e2e/traffic.spec.ts
    - tests/golden/world/population-census.json
    - FIDELITY.md
    - .planning/PROJECT.md
  removed:
    - tests/guards/patrol-wingmen-tripwire.test.ts

key-decisions:
  - "The station patrol joins group 3, whose leader is the station with or without its record (FIDELITY E-209 faithful)"
  - "A patrol wingman is a member of both of its groups, as in Oolite, measured in the real Oolite first (Key Decisions row 'Patrol wingmen in two groups (Phase 25, plan 25-12)'; E-301 point 3 closed for patrols; pirate packs stay E-206)"
  - "The main station and the buoys are assessed from their shipdata with a setup accuracy drawn from a stateless fork, purpose 'station' (E-330 faithful)"

metrics:
  duration: "about 2 h 30 min (base 04:49Z, last task commit 07:15Z)"
  completed: 2026-12-09
---

# Phase 25 Plan 12: The station's group, its law record, the patrol's two groups and the station's threat

The main station leads group 3 with the station patrol in it, its record carries a target, a distress call, a wake tick and a launch queue, a patrol wingman counts in both of its groups as Oolite counts it, and the station and the buoys are assessed from their shipdata.

## Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1 The station patrol joins the main station's group | `cf02057d` | `dc453b40` |
| 2 The station record carries target, distress, wake and launch queue | `92d82c9c` | `23983e8e` |
| 3 The wingman of a patrol counts in both of its groups | `9d1f468d` | `83e8398b` |
| 4 The threat of the station and the buoys | `e78b5c4b` | `56cffdb1` |

RED evidence was checked with `gsd-tools check tdd-red-evidence` for each task (RED_EVIDENCE_OK).

## What was built

**Task 1.** `STATION_GROUP_ID = MAIN_STATION_ID = 3` (`ids.ts`, re-exported by `world.ts`). The record `{ 3, 3 }` is the only static group: the codec and the sanitiser admit 3 only as both the id and the leader of that record (T-25-32), and `ensureStationGroup` re-creates the record, because Wegolite prunes it with its last ship. `groupMembers(3)` lists the station first, `groupLeader(3)` answers the station, and `sharedParam(3, ...)` answers only `prole`. The police station patrol (`police.ts:166`) gets `staticGroup = 3`. FIDELITY E-209 is now faithful.

**Task 2.** `StationRecord` gains `target?`, `distress?`, `wakeAt?` and `pending?` (at most `MAX_STATION_PENDING = 8`, T-25-31). Each is hashed (`;tgt:`, `;dis:`, `;wake:`, `;pend:`) and snapshotted only when present, parsed strictly with paths, and removed by the sanitiser with one repair each. The view answers:
- `stationTarget()`: the record's target while it is a valid ship;
- `hasHostileTarget(3)`: a target and alert 2 or 3 (`StationEntity.m:1110-1113`);
- `alertCondition(3)`: the raw alert;
- `defenseTargets(3)`: the live marks.

**Task 3.** `GroupRecord.addedAsGroup?: true` marks a group that `system.addGroup` made. The populator writes it for the record of a leaderless group only. Shared rules in `src/sim/world/view.ts` answer two questions:
- whether a ship's escort group is apart from its group: it did not found its group, or it founded a marked group;
- the ships of a ship's Oolite group: for a wingman, its live owner and the owner's escorts; for any other ship, its record's members.

`oddsAssessment` (both sides), `cruiseSpeed`, both `hasSeparateEscortGroup` functions and `postHelpRequest` read these rules. A patrol ship that joins its leader is swapped out of the patrol and appended again (`rejoinGroupAtEnd`). An apart escort group reads its escorts by slot, which is join order. The tripwire guard is removed and the todo is closed.

**Task 4.** `STATION_THREAT_HULL` (shared by the three stock station templates) and `BUOY_THREAT_HULL` are compared with the vendored `shipdata.plist`. `staticAccuracy(world, id)` and `stationAccuracy(world)` take the first draw of `forkSeed(worldSeed, id, "station")`, as `Math.fround(r * 10 - 5)`. `"station"` is the new RNG purpose 13; no existing code or stream changes. `threatAssessment` answers the main station and a live buoy through `shipThreatAssessment`, and a destroyed buoy, the planet and the sun answer 0. A Coriolis station scores 24.6 plus its accuracy over 5 (full) and 27.1 (quick). E-330 is now faithful and its todo is closed.

## The real-Oolite measurement (Task 3)

Oolite 1.93.1 (pin 7437f22) ran in the reference container (`tools/oolite-reference/run-remote.sh`, image `wegolite-oolite-reference:1.93.1-255`, run 2026-12-09T06:33Z). A probe OXP added four interceptors with `system.addGroup("interceptor", 4, pos, 2E3)` and logged both groups every 3 s; 25 probe lines were read. Before any join, at spawn, `group.leader` was `null` (`PATROL-SPAWN count=4 leader=null`). After the three wingmen joined, every line from t=42 s to t=75 s reads the same:

| Ship | `group` | `escortGroup` | `group == escortGroup` | `group == leader.escortGroup` | escorts | owner |
|------|---------|---------------|------------------------|-------------------------------|---------|-------|
| leader s0 | 4 `[s0, s2, s3, s1]`, leader s0 | 4 `[s0, s3, s2, s1]`, leader s0 | false | false | 3 | null |
| wingman s1 | 4 `[s0, s3, s2, s1]`, leader s0 | 1 `[s1]` | false | **true** | 0 | s0 |
| wingman s2 | 4 `[s0, s3, s2, s1]`, leader s0 | 1 `[s2]` | false | **true** | 0 | s0 |
| wingman s3 | 4 `[s0, s3, s2, s1]`, leader s0 | 1 `[s3]` | false | **true** | 0 | s0 |

This matches the source expectation: 4 and 4, two objects, and each wingman's `group` is the leader's `escortGroup`. The run exited 1 only because its last step (`waitlog PATROL-DONE`, 240 s) timed out before the probe had written all 30 of its lines; all 25 lines that were written agree.

## Populator entries that make marked groups

The builders that call `addGroupShips` (`kit.ts:593`, Oolite's `addGroup` lane spawn):
- `buildLightHunter`: entries 10 `oolite-hunters-triangle` and 11 `oolite-hunters-route1`;
- `buildIndependentPirate`: entries 16 to 18 `oolite-pirate-independent-route1..3` (Oolite's `_addIndependentPirate` uses `_addGroup`, `oolite-populator.js:1706`);
- `buildPolicePatrol`: entries 29 `oolite-police-route1` and 30 `oolite-police-triangle`;
- `buildInterceptors`: entries 32 `oolite-interceptors-route1` and 33 `oolite-interceptors-witchpoint`.

Not marked: the `setUpEscorts` mothers, the pirate packs (their lead links to itself), the station patrol (group 3) and any adopted escort group (`adoptEscortGroup` removes the mark from a record it reuses).

## Readers switched to the "ships of this ship's group" helper (Task 3)

- `oddsAssessment` (`helpers.ts`): the actor's group, the leader's group when that is another group, and the target's group, all through `shipGroupOf` / `shipGroupShips` / `shipGroupLeader` / `sameShipGroup`.
- `cruiseSpeed` (`helpers.ts`), through `shipGroupShipsOf`.
- `postHelpRequest` (`requests.ts`): it lists the members, in order, through `shipGroupShips(view, shipGroupOf(view, requester))`.
- Both `hasSeparateEscortGroup` functions read `escortGroupIsApart`. The one in `requests.ts` **keeps its `escortsOf(ship.id).length > 0` clause** (Oolite's `count > 1`).

The other readers of a ship's group in the police and hunter reach were checked against the second membership:

| Reader | Effect | Status |
|--------|--------|--------|
| `allied` (`helpers.ts`) | none: the leader's-group term finds an unjoined ship either way | unchanged |
| `findHomeStation` (`helpers.ts`) | none: it only finds stations | unchanged |
| every `leaderOf(groupOf(self))` reader | none: a wingman's escort-group leader is its owner, the patrol's leader | unchanged |
| `behaviourEnterWitchspace`'s `inGroupOrEscorted` | none: both counts exceed 1 | unchanged |
| `joinFight` in `configurationAcquireCombatTarget` (`configurations.ts:361`) | reads the whole patrol for a wingman where Oolite reads the escort group | **left**, outside this task's files |
| `conditionAllEscortsInFlight` (`conditions-combat.ts:299`) | same difference | **left**, outside this task's files |

Both left readers differ only while a patrol ship has not joined, and no populated ship flies a police tree before plan 25-15. Both are recorded in E-301 point 3.

## Twin hashes re-pinned, each cause measured

| Pin | Task 1 | Task 3 |
|-----|--------|--------|
| `POPULATED_AI_HASH` (`tick-parity.test.ts`, `traffic.spec.ts`) | b4773a16 → dd10b7ec | dd10b7ec → 142c8d10 |
| `HASH_60_AFTER_KILL` / `TWIN_HASH_60_AFTER_KILL` (`tick-parity.test.ts`, `combat.spec.ts`) | 230ee518 → abcb50e0 | abcb50e0 → 06cb1534 |
| `DAMAGE_HASH_60_AFTER_KILL` / `TWIN_` (same files) | d7cb5521 → b3d01257 | b3d01257 → f4bde9ab |

Each cause was measured by capturing the hashed world text (a scratch copy of tick-parity with `fnv1a32` mocked to write the text out; base sources mounted over `/app/src`) and diffing it line by line.

- **Task 1** (base c7906b55): the station patrol's entity gains `;grp:3`, and the `groups:` line gains `3,3` in front. Nothing else moves; the patrol is `ai:none`, so the role-draw and cruise-speed effects the plan predicted do not occur. Node equals the browser: remote e2e, 6/6, at dc453b40.
- **Task 3** (base 9d1f468d, measured on its own): six group records print `,added` (108 hunter, 110/114/117/118 independent pirates, 124 police patrol). No entity line moves. Node equals the browser: remote e2e, 6/6, at 83e8398b.
- **Task 4** moved no pin.

The population census golden (`tests/golden/world/population-census.json`) was regenerated through its writer (`tests/helpers/write-population-census.ts`) in Task 1, never by hand. Checked token by token: every one of the 40,960 digest tokens has exactly one more group and nothing else changes; `peakGroups.groups` goes from 31 to 32, and `largestAnarchy.groups` and `mostKeysAnarchy.groups` from 18 to 19.

## Checks

| Check | Result |
|-------|--------|
| Task 1 verify set (local) | 59 files, 2470 tests passed; typecheck, lint, FIDELITY contract (24) passed |
| Task 2 verify set (local) | 46 files, 2296 passed; session, world and guards: 148 files, 5012 passed; lint, typecheck passed; no twin hash moved |
| Task 3 verify set (local: `tests/sim/ai tests/sim/world tick-parity tests/guards`) | 155 files, 5392 passed, 2 skipped; typecheck, lint, FIDELITY contract (24) passed |
| Task 4 verify set (local: threat, view, rng, guards, tick-parity) | 46 files, 818 passed; lint, typecheck, FIDELITY contract (24) passed |
| Remote full unit suite at 56cffdb1 | passed: 478 files (1 skipped), 16,022 tests passed, 173 skipped (exit 0, 496 s) |
| Remote `npm run test:acceptance` at 56cffdb1 | passed: 21 of 21 tests (exit 0, 89 s) |
| Remote `npm run test:acceptance:collisions` at 56cffdb1 | passed: 21 of 21 (exit 0, 94 s) |
| Remote e2e `combat.spec.ts traffic.spec.ts` at 56cffdb1 | passed: 6 of 6 in Chromium (exit 0, 140 s); Node equals the browser for every pin |

## Deviations from Plan

### Auto-fixed issues

**1. [Rule 2 - Missing critical functionality] The player's ident target on the station (Task 2)**
- **Found during:** Task 2.
- **Issue:** the player's `hasHostileTarget`, with its ident target on the main station, had no rule for the station now that the station holds a target.
- **Fix:** it answers `stationHasHostileTarget() && stationTargetOf() === PLAYER_ID` (the station is hostile to the player), with a test.
- **Files:** `src/sim/world/view-impl.ts`. **Commit:** `23983e8e`.

**2. [Rule 3 - Blocking] `STATION_GROUP_ID` lives in `ids.ts` (Task 1)**
- **Issue:** defining it in `world.ts` made an import cycle `group-members.ts` ↔ `world.ts`.
- **Fix:** `ids.ts` holds it and `world.ts` re-exports it.
- **Files:** `src/sim/world/ids.ts`, `src/sim/world/entity.ts` (docs). **Commit:** `dc453b40`.

**3. [Rule 3 - Blocking] The shared group rules in `view.ts` without a value import (Task 3)**
- **Issue:** the AI zone lets AI code import only `world/ids`, `world/view` and `world/control`, and `tests/guards/ai-zone.test.ts` keeps `view.ts` to type-only imports.
- **Fix:** the rules are plain functions over a `Pick<WorldView, ...>`, with `NO_ENTITY` spelt as a documented local constant (0).
- **Files:** `src/sim/world/view.ts`. **Commit:** `83e8398b`.

**4. [Rule 1 - Bug, faithful order] Escort order of an apart escort group (Task 3)**
- **Issue:** with the patrol order re-appended as in Oolite, `escortsOf` (which orders by the mother's group index) gave a wingman's escort group as `[s2, s1, s3]`, where Oolite's escort array is the join order `[s1, s2, s3]`.
- **Fix:** an apart escort group (a mother that did not found its group, or founded a marked one) reads its escorts by slot, which is join order. The behaviour test "from a wingman ... as the wingmen joined" covers it.
- **Files:** `src/sim/world/escort-order.ts`, outside the task's file list. **Commit:** `83e8398b`.

**5. [Rule 2] The buoys draw their accuracy like the station (Task 4)**
- **Issue:** the plan names the station's accuracy only, but a buoy's full figure needs its own setup draw (`ShipEntity.m:665-672`).
- **Fix:** `staticAccuracy(world, id)` with the same purpose and the buoy's own id; `stationAccuracy(world)` is its id-3 case, which 25-13 reads.
- **Commit:** `56cffdb1`.

**6. Test corrections after RED, none of which changes the behaviour asserted**
- v5-hash: the ascending order `[102, 103]` I first compared is repaired away by the hash's sanitiser, so the distinctness case now compares marked and unmarked records, with and without a real order.
- threat: `Math.fround(r * 10 - 5)` can round up to 5 itself, so the upper bound is inclusive.
- view: a buoy's full figure is floored at 0.1 (`OOJSShip.m:3908-3911`); the station's case asserts the two figures one by one, so that the TAP evidence stays one line per message.
- The existing property "should always answer a finite threat of at least 0.1 ..." now counts the main station and a live buoy as assessed.

### Files outside the plan's lists

- Task 1:
  - `src/sim/world/entity.ts` (docs) and `src/sim/world/ids.ts` (deviation 2);
  - `tests/golden/world/population-census.json` (regenerated, see above);
  - `tests/helpers/v5-fields.ts` (3 accepted as a group id);
  - `tests/sim/world/population/groups.oracle.test.ts` (g7-s162 expects the patrol in group 3).
- Task 3:
  - `src/sim/world/escort-order.ts` (deviation 4);
  - `tests/sim/world/view.test.ts` (the `groupAddedAsGroup` entry of its method map).
- Tasks 2 and 4: none.

## Notes for later plans

- **25-13:** read `stationAccuracy(world)` from `src/sim/world/threat.ts`. The purpose `"station"` is code 13; mix the tick into the same purpose for the station's decisions.
- **25-14:** writers of group 3 call `ensureStationGroup` first, and the launch queue (`StationRecord.pending`, at most 8) is capped by its writer too.
- **25-15:** when the populated police get their trees, port the two readers left in E-301 point 3 (`joinFight` in `configurationAcquireCombatTarget`, `conditionAllEscortsInFlight`) to `shipGroupShipsOf`, or record them. The independent pirates already fly the priority AI in marked groups, so their offers to escort read two groups now. No twin window shows a change, and the acceptance runs above are the check.
- **Replay views:** `groupAddedAsGroup` answers from the recorded facts. A facts group is marked when its leader founds an escort group whose ships differ from the group's ships. No recorded fixture holds a grouped ship with escorts (all 169 were scanned), so every recording answers false and nothing was re-recorded. A future recording of a whole joined patrol, whose two groups hold the same ships, cannot be told from the merged form by its facts alone.

## Known Stubs

None.

## Threat Flags

None: the new snapshot fields are the plan's threats T-25-30, T-25-31, T-25-32 and T-25-51, each mitigated as registered.

## Self-Check: PASSED

- The files created exist; the removed guard and both pending todos are absent, and their completed copies are present.
- All eight task commits are on HEAD (`git log c7906b55..HEAD`).
- Acceptance criteria: `addedAsGroup` appears in `world.ts` (1), `spawn.ts` (3) and `snapshot.ts` (9); `STATION_THREAT_HULL` in `threat.ts`; the 0 pin is gone from `view.test.ts`.
