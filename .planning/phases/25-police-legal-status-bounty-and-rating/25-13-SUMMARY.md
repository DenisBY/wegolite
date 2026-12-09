---
phase: 25-police-legal-status-bounty-and-rating
plan: 13
subsystem: simulation
tags: [station, police, alert, distress, offence, ai-manifest, fidelity, tripwire]
status: complete

requires:
  - phase: 25-06
    provides: "the 36 recorded station traces (tests/oracles/ai/fixtures/station/)"
  - phase: 25-11
    provides: "the offence broadcast"
  - phase: 25-12
    provides: "STATION_GROUP_ID, the StationRecord fields, the group helpers in world/view.ts, stationAccuracy and the RNG purpose 'station' (13)"
provides:
  - "src/sim/world/station-responder.ts: hitMainStation, deliverStationEvent and thinkStation over World.station (the station's offences, hits, distress calls, help requests, fight entry, distress entry and calm step)"
  - "StationLaunchPort { launchPolice(target: EntityId): void; launchDefenseShip(target: EntityId): void }: every launch decision goes through it; the world step passes none until plan 25-14"
  - "StationEntry ('fight' | 'distress' | 'calm'), returned by thinkStation"
  - "hostilesNearPlayer(world, playerPosition, layout): a yellow or red station targeting the player within 25,600 m makes the player's alert red (K8)"
  - "postHelpRequest/postDistress reach the main station; the station's help request goes to group 3, station first, and its evaluation's events drain before group 3 thinks"
  - "An AI manifest with no deferred status: the station reach is port, cut (E-373, E-374, E-375) or unreached (the traffic entry)"
  - "tests/guards/station-patrol-tripwire.test.ts (D-02)"
affects: [25-14, 25-15, 25-18, 26]

actuals:
  tokens: 45600 # chars/4 over the added lines of the realized diff (182,383 characters), without the regenerated manifest
  tasks: 3
  commits: 6 # git rev-list --count 40944404..ede775a0 (the SUMMARY commit follows)
plan_head_before: 40944404ba50b9bcaa69697130557a980c90daaf
plan_head_after: ede775a0

tech-stack:
  added: []
  patterns:
    - "A static body's AI is one responder over its hashed record, with its launches behind a port the world implements later"
    - "Events an evaluation posts drain from a watermark taken before it, so the receivers hear them in the same think phase"
    - "A tripwire guard holds a deferred fix to its todo: it fails on the first consumer and once the todo leaves pending"

key-files:
  created:
    - src/sim/world/station-responder.ts
    - tests/sim/world/station-responder.test.ts
    - tests/guards/station-patrol-tripwire.test.ts
  modified:
    - src/sim/world/step.ts
    - src/sim/world/requests.ts
    - src/sim/world/offence.ts
    - src/sim/world/world.ts
    - src/sim/combat/step.ts
    - src/sim/combat/alert.ts
    - src/sim/sim.ts
    - src/sim/ai/priority/helpers.ts
    - src/sim/rng.ts
    - src/app/session/render-driver.ts
    - src/app/session/flight-status-controller.ts
    - tools/ai-harness/ai-reach.ts
    - tools/ai-harness/ai-reach.test.ts
    - tests/oracles/ai/schema.ts
    - tests/oracles/ai/ai.self.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/guards/ai-reachability.test.ts
    - tests/sim/world/requests.test.ts
    - tests/sim/combat/alert.test.ts
    - tests/sim/combat/offence-broadcast.test.ts
    - tests/sim/combat/step.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/e2e/combat.spec.ts
    - tests/e2e/traffic.spec.ts
    - .planning/todos/pending/2026-12-08-station-patrol-replacement.md
    - .planning/ROADMAP.md
    - .planning/REQUIREMENTS.md
    - .planning/PROJECT.md
    - FIDELITY.md
    - CHANGELOG.md

key-decisions:
  - "The main station's script runs as one responder over World.station, not through the priority tables; the reach guard holds its functions and engine calls to station-responder.ts (STATION_PORTS)"
  - "The salvager entry (E-374, AI-14) and the patrol launch (E-375, D-02) are cut; their 60 s reconsideration and alert step are the calm step"
  - "The traffic entry (behaviourStationManageTraffic, configurationStationReduceAlertLevel) is unreached: the patrol entry in front of it has a condition defined nowhere and always runs"
  - "The helpRequestReceived quirk (the negated comparison) and the unreachable low-energy branch of shipBeingAttacked are faithful rows (E-371, E-372); the missile and cascade handlers are cut (E-373)"

requirements-completed: [AI-05, LAW-01]

duration: ~1 session
completed: 2026-12-09
---

# Phase 25 Plan 13: The main station as an authority Summary

**The main station now answers hits, offences, distress calls and help requests by the rules of `oolite-stationAI.js` (without the salvager and patrol entries), on its one hashed record. Every launch decision goes through `StationLaunchPort` for plan 25-14, a hostile station turns the player's alert red, and the AI manifest has no deferred entry left.**

## Performance

- Tasks: 3 of 3
- Commits: 6 (two RED, three GREEN, one re-pin), then this SUMMARY
- Files: 30 changed (3 created)

## Accomplishments

- **Task 1 (hit on the main station).** `hitMainStation` applies the friend test (the station's own group, or a group it leads, does nothing at all). It then ORs 64 into the attacker's status, or 96 when the status is already at least 64, before that hit's broadcast. It makes `launchPolice`'s decision, without the case where the loss is below 8.
  - `deliverStationEvent` covers `shipBeingAttacked` and `shipTargetLost`.
  - `thinkStation` covers target validation, the fight entry every 5 s at red, and the calm step every 60 s.
  - The world step runs the station's wake first in the think phase, with its events contained (`runStation`).
  - A hit on id 3 runs `hitMainStation`, then the broadcast, then the station's attacked event at once, so the second of two hits in one tick finds the target set by the first.
  - `stepSim` makes one `station` random source per tick.
- **Task 2 (offences, distress calls, help requests, K8).**
  - `offenceCommittedNearby` sets mark 7 and runs the role swap and the forgiven friendly fire. Below red it raises the alert and sets the target.
  - `distressMessageReceived` sets mark 8 in range and remembers the call for 30 s. Police and GalCop-station aggressors are ignored.
  - `helpRequestReceived` makes the enemy a defence target and the target, with no reconsideration, because the never-true guard is ported as written.
  - The distress entry runs between the fight entry and the calm step.
  - The station's help request goes to group 3, station first. The evaluation's events drain from a watermark, so a group-3 ship hears the request before it thinks.
  - `hostilesNearPlayer` counts a yellow or red station that targets the player within 25,600 m (K8). Its three production callers pass the layout.
- **Task 3 (manifest, D-01, D-02, texts).**
  - Every station entry has its final status, and `deferred-25` is gone from the schema, the reach tool, its test and the guard. The guard refuses the word, and a rerun over the pinned tree is byte-identical.
  - `statusProblems` names exactly the two unreached traffic functions.
  - FIDELITY E-374 (salvager) and E-375 (patrol replacement) record the two cuts, and PROJECT.md has the D-02 row.
  - The D-02 tripwire guard is added.
  - The ROADMAP D2 row and the Phase 25 scope note, AI-05 and AI-14 are corrected.

## Station fixture replay

Every recorded station trace of plan 25-06 replays through the responder, in `tests/sim/world/station-responder.test.ts`. Each replay compares the alert level, target, defence targets, marks, launch decisions, entries and draw count at the same ticks. The start draws and the cut calm-entry calls are checked exclusions.

| Fixture | Result |
| --- | --- |
| attacked-accident-ignored | replayed |
| attacked-accident-taken | replayed |
| attacked-again | replayed |
| attacked-by-ally | replayed |
| attacked-by-player | replayed |
| attacked-player-unaimed | replayed |
| calm-empty | replayed |
| calm-foreign-patrol | replayed |
| calm-own-patrol | replayed |
| calm-salvage | replayed |
| distress | replayed |
| distress-beyond-scanner | replayed |
| distress-expired | replayed |
| distress-police-aggressor | replayed |
| distress-sender-beyond-scanner | replayed |
| distress-swapped | replayed |
| distress-then-hit | replayed |
| distress-then-offence | replayed |
| help-request | replayed |
| offence-at-red | replayed |
| offence-beyond-scanner | replayed |
| offence-by-police | replayed |
| offence-npc-friendly-fire | replayed |
| offence-player | replayed |
| offence-swapped | replayed |
| old-target-hit-kept | replayed |
| old-target-hit-switched | replayed |
| old-target-offence | replayed |
| stand-down-out-of-range | replayed |
| stand-down-target-calm | replayed |
| stand-down-target-gone | replayed |
| switch-fleeing | replayed |
| switch-kept | replayed |
| switch-taken | replayed |
| two-offenders-high-first | replayed |
| two-offenders-low-first | replayed |

## Task Commits

1. `6f87a827` test(25-13): add failing tests for a hit on the main station (RED)
2. `096a69c9` feat(25-13): the main station answers a hit with a mark, red alert and launch decisions (GREEN)
3. `a7a4541d` test(25-13): add failing tests for the station's offences, distress calls, help requests, decay and K8 (RED)
4. `8af4338f` feat(25-13): the station answers offences, distress calls and help requests, and a hostile station turns the alert red (GREEN)
5. `8fb78f0a` feat(25-13): close the station's AI reach, record D-01 and D-02, and trip on the patrol replacement
6. `ede775a0` test(25-13): re-pin three twin hashes for the station's answer to an offence

## FIDELITY rows

| Id | Kind | Mechanic |
| --- | --- | --- |
| E-370 (E-369 amended) | Task 1 | The hit on the main station: the engine's mark of 64 or 96 and `launchPolice`'s decision |
| E-371 | faithful | The `helpRequestReceived` quirk: the never-true guard is ported, not repaired |
| E-372 | faithful | The low-energy branch of `shipBeingAttacked` is unreachable, because the station's energy never drops |
| E-373 | divergence | The missile and cascade handlers are cut |
| E-374 | divergence | The salvager entry is cut (AI-14) |
| E-375 | divergence | The patrol replacement is cut (D-02): "a lost police patrol is not replaced" |

## Checks

Local (targeted, in Docker, on the working tree of each commit):

- Task 1 (`096a69c9`): `tests/sim/world`, `tests/sim/combat` and the responder tests passed (667 tests). Typecheck, lint and the FIDELITY contract (24/24) passed.
- Task 2 (`8af4338f`): station-responder, requests, alert, `tests/sim/ai/priority` and `tests/guards` passed (75 files, 2,007 tests). Typecheck, lint and the FIDELITY contract (24/24) passed.
- Task 3 (`8fb78f0a`):
  - `npx vitest run tests/guards tests/oracles/ai tools/ai-harness`: 49 files, 1,310 tests passed (170 skipped without `OOLITE_SRC`).
  - With `OOLITE_SRC`, `tests/contract/fidelity.test.ts` and `tools/ai-harness`: 6 files, 283 tests passed, including the byte-identical manifest rerun.
  - After the prettier pass, the four sets together: 51 files, 1,504 tests passed.
  - Lint and typecheck passed.

Remote (the committed HEAD, through `~/.claude/scripts/wegolite-remote-run.sh`):

- Full unit suite at `096a69c9`: 479 files, 16,055 tests passed, exit 0.
- At `8fb78f0a`:
  - Full unit suite: exit 1, with 4 failures (the twin hashes, see deviation 0).
  - `verify`: exit 1 at its unit step, for the same 4 failures.
  - `npm run test:acceptance`: 21/21 passed, exit 0.
  - `npm run test:acceptance:collisions`: 21/21 passed, exit 0.
  - The re-pin commit after it changes tests only, so both acceptance results stand for the final `src/`.
- At `ede775a0` (final code):
  - Browser twins (`npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts tests/e2e/traffic.spec.ts`): 6 passed, exit 0.
  - `verify`: exit 0. Unit 480 files, 16,134 tests passed (173 skipped); the e2e smoke subset passed 28/28.
  - Full unit suite: 480 files, 16,134 tests passed (173 skipped), exit 0.

Acceptance counts: in `src/sim/combat/alert.ts`, `rg -c "world\.station"` is 1. In `src/sim/world/requests.ts`, `rg -c MAIN_STATION_ID` is 5. In ROADMAP.md, "no defence ships, no full" and "There are no station defence ships" both count 0. In the todo, "station-patrol-tripwire" counts 1.

Mutation checks:

- Breaking the replay, the help quirk, K8 or the drain ordering each fails a test.
- In the reach guard, removing `onOffence` or `port?.launchDefenseShip(` from the responder's source fails it. A `deferred-25` status on a function, a draw site or an engine call fails it and the schema.
- The tripwire's two detectors are held to planted samples (clock writes, reads, patrol launches, a role written without a launch).

## TDD Gate Compliance

- RED Task 1 (`6f87a827`): `.gsd/tdd-evidence/25-13/red-task1.tap` shows 16 failing tests. The target is "should make a clean player a fugitive …": `expected +0 to be 64`. This is a semantic failure (no mark is written yet), not an import or compile error.
- GREEN Task 1 (`096a69c9`): the same tests pass.
- RED Task 2 (`a7a4541d`): `.gsd/tdd-evidence/25-13/red-task2.tap` shows 61 failing tests. The target is "should mark the aggressor 8" (RED_EVIDENCE_OK). Semantic assessment: the handlers did not exist yet, so the marks, alert and target assertions failed on values. The tests import the Task 1 module, which existed.
- GREEN Task 2 (`8af4338f`): the same tests pass, all 36 fixtures replay.
- Task 3 is not `tdd="true"`. Its new rules come with failing-input tests in the same commit: the `deferred-25` mutation, the listed-but-ported traffic entry, the station responder losing a handler, and the tripwire samples.

## Deviations from Plan

### Auto-fixed Issues

**0. [Standing approval - twin re-pin] Three twin hashes moved by the station's offence handler**
- **Found during:** the remote full unit suite at `8fb78f0a` (4 failures in `tests/app/session/tick-parity.test.ts`; the suite had passed at `096a69c9`)
- **Cause, measured:** switching off only the station's `offenceCommittedNearby` case (an overlay of `station-responder.ts`) brings back all old hashes (32/32). Switching off the help or the distress handler does not. The world-text diff (the dumped hash input, old against new) shows only these changes:
  - the populated AI fight gains the station line `station:3,0,129;tgt:129;wake:2033`;
  - the two kill twins gain `station:3,0,100;tgt:100;wake:...`, and the player's standing goes from `std:64,1` to `std:71,1` (the station's mark 7 on the player for the fire on the police Viper inside the aegis);
  - no entity line moves.
- **Fix:** Node pins re-pinned, with the cause in a comment: `POPULATED_AI_HASH` 142c8d10 to 1409bbda, `HASH_60_AFTER_KILL` 06cb1534 to 09be344f, `DAMAGE_HASH_60_AFTER_KILL` f4bde9ab to f1d3b87e. The browser twins follow them in `tests/e2e/combat.spec.ts` and `tests/e2e/traffic.spec.ts`. Node equals the browser: `tests/e2e/combat.spec.ts` and `tests/e2e/traffic.spec.ts` passed on the remote at `ede775a0` (6/6), including the two kill twins and the populated AI fight.
- **Files modified:** `tests/app/session/tick-parity.test.ts`, `tests/e2e/combat.spec.ts`, `tests/e2e/traffic.spec.ts` (outside the plan's list)
- **Commit:** `ede775a0`

**1. [Rule 3 - Blocking] `tests/sim/combat/step.test.ts` hash check**
- **Found during:** Task 1
- **Issue:** The Coriolis dock-subentity hash test compared the world hash after a station hit, which the responder's record now changes by design.
- **Fix:** The test asserts the station's red alert, resets `world.station`, then compares the hash.
- **Files modified:** `tests/sim/combat/step.test.ts` (outside the plan's list)
- **Commit:** `096a69c9`

**2. [Rule 3 - Blocking] `src/sim/ai/priority/helpers.ts` and `src/sim/rng.ts`**
- **Found during:** Tasks 1 and 2
- **Issue:** The responder reads the priority helpers through a view only, and it needs `isShipBody`.
- **Fix:** The view-only readers take a `ViewContext` (widened), and `isShipBody` is exported. `rng.ts` gets a doc line for the `station` purpose's per-tick source.
- **Files modified:** `src/sim/ai/priority/helpers.ts`, `src/sim/rng.ts` (outside the plan's list)
- **Commits:** `096a69c9`, `8af4338f`

**3. [Ordering] PROJECT.md D-01 row in Task 1**
- **Issue:** FIDELITY E-370 is a divergence and quotes the D-01 row, and the contract needs that quote in PROJECT.md in the same commit.
- **Fix:** The D-01 row moved from Task 3 to Task 1 (`096a69c9`). Task 3 added the D-02 row.

**4. [Method] RED evidence with overlay mounts**
- **Issue:** Task 2's RED tests were written after Task 1's GREEN in the same files, so the RED run needed the HEAD sources.
- **Fix:** The RED run mounted the HEAD copies of the four Task 2 sources read-only over the working tree. The commands are recorded in the evidence JSON.

**5. [Rule 2 - Coverage] Reach guard holds the station's port to its source**
- **Issue:** The guard checks a `port` function against the priority tables. The station's script is ported as one responder, so 13 station functions and 3 engine calls failed as "in no port table".
- **Fix:** `STATION_PORTS` maps each station function to the code in `station-responder.ts` that ports it, and `ENGINE_CALL_PORTS` gains `increaseAlertLevel`, `decreaseAlertLevel` and `launchDefenseShip`. A mutation test is added. The four comms-only handlers are the responder's default branch, because the station sends no comms.
- **Commit:** `8fb78f0a`

## Notes for later plans

- **25-14** implements `StationLaunchPort` on the world: `launchPolice(target: EntityId): void` and `launchDefenseShip(target: EntityId): void`. The world step passes no port today, so the decisions, marks and alert already run and only the launches are missing.
  - Count only police and defence launches in `world.station.launched`, which is Oolite's `defenders_launched` for these two.
  - The station patrol is not launched (D-02, E-375). The tripwire fails on a `launchFromStation` call in a file that names `police-station-patrol` or `STATION_PATROL_ROLE`, and on that role in `STATION_PENDING_ROLES`.
- The engine's super-damage skip in `launchPolice` (the case where the loss is below 8) is not ported. The station's energy never drops.
- **Phase 26** closes the D-02 todo. The tripwire fails on the first writer of `populator.nextTick` or `populator.rolls` outside `sanitize.ts`, `serialize.ts`, `snapshot.ts` and `world.ts`. It also fails once the todo leaves pending.
- The AI manifest has no deferred status left. A new entry is `port` by rule unless `FUNCTION_CUTS`, `FUNCTION_UNREACHED` or `ENGINE_CALL_SEEDS` seed it.

## Known Stubs

None. The launch port is intentionally unimplemented on the world (plan 25-14 owns it, as the plan's notes say). Every decision is tested through a recording port.

## Threat Flags

None. No network, auth, file or storage surface.

## Self-Check: PASSED

- FOUND: src/sim/world/station-responder.ts, tests/sim/world/station-responder.test.ts, tests/guards/station-patrol-tripwire.test.ts
- FOUND: 6f87a827, 096a69c9, a7a4541d, 8af4338f, 8fb78f0a, ede775a0 (ancestors of HEAD); git rev-list --count 40944404..ede775a0 = 6
- Stub scan: the only TODO hits are the tripwire's constant naming the todo file (intended)
