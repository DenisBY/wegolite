---
phase: 25-police-legal-status-bounty-and-rating
plan: 14
subsystem: simulation
tags: [station, police, defence, launch-queue, docking, ai-status, fidelity, tripwire, twin-hash]
status: complete

requires:
  - phase: 25-12
    provides: "STATION_GROUP_ID, ensureStationGroup, World.station.pending/launched/launchBlockedUntil and their codec and sanitiser bounds"
  - phase: 25-13
    provides: "the station responder and its StationLaunchPort, hitMainStation, the defence and distress evaluations"
  - phase: 23-18
    provides: "launchFromStation and the launch block"
provides:
  - "src/sim/world/station-launch.ts: queuePolice (launchPolice), queueDefender (launchDefenseShip, answers queued | refused | targetLost), releasePending (one queued ship per tick through launchFromStation), stationLaunchPort, and abortAllDockings after the decisions"
  - "World.station.launched is Oolite's defenders_launched: counted at queueing, lowered only when a police non-escort or a defense_ship docks (captureDockingShips), never below 0"
  - "buildStationLaunchShip in population/spawn.ts (the defence-ship tree, primary role police or defense_ship)"
  - "WorldView.shipStatus(id): STATUS_LAUNCHING while a ship's launch end is ahead; statusOf in the priority AI reads it"
  - "notePlayerLaunch: the player's launch blocks the station's slot for 6 s (traffic on)"
  - "deferLaunch and holdLaunchesAfterAbort in departure.ts: the 2 s entity-cap retry and the abort's 6 s block, through the one block write"
  - "StepOptions.stationLaunch / NpcStepFacts.launch: the police and interceptor records, the raw tech level and the system index, present with traffic and AI on"
  - "ROLE_PATTERN admits underscores (not leading), so defense_ship survives the spawn, the snapshot and the clean-up"
affects: [25-15, 25-18, 26]

actuals:
  tokens: 31800 # chars/4 over the added lines of the realized diff (127,155 characters), without the regenerated manifest
  tasks: 3
  commits: 7 # git rev-list --count 932eb4bb..9d9b3691 (the SUMMARY commit follows)
plan_head_before: 932eb4bb4cf37d832cbb42c43487767842383d36
plan_head_after: 9d9b3691ca24d8e777a1599b8c1d4c2abc09ba1b

tech-stack:
  added: []
  patterns:
    - "A static body's decisions write a hashed queue; one release per tick in the departure phase is the only caller of the launch"
    - "Draws of a new subsystem come from a stateless fork of the world seed mixed with tick, salt and position, so no existing stream moves"
    - "A port answer (targetLost) lets the world tell the responder to run its own lost-target path in Oolite's order"

key-files:
  created:
    - src/sim/world/station-launch.ts
    - .planning/todos/completed/2026-12-02-ai-ship-status-launching-and-exiting.md
    - .planning/todos/completed/2026-12-02-player-launch-and-dock-block-npc-launches.md
  modified:
    - src/sim/world/departure.ts
    - src/sim/world/station-responder.ts
    - src/sim/world/step.ts
    - src/sim/combat/step.ts
    - src/sim/world/population/spawn.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/ai/priority/helpers.ts
    - src/sim/world/limits.ts
    - src/sim/world/world.ts
    - src/sim/npc/stats.ts
    - src/sim/flight/step.ts
    - src/sim/sim.ts
    - src/app/session/step-options.ts
    - src/app/session/traffic.ts
    - src/app/session/sim-driver.ts
    - src/app/session/event-router.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/sim/world/station-launch.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

decisions:
  - "The station's launch decisions run abortAllDockings in full, including its write of last_launch_time (DockEntity.m:126): the first queued ship leaves 6 s after the decision, and each further queued defence ship moves the block again"
  - "A launch refused at the entity cap keeps its queue entry and blocks the slot 2 s (deferLaunch), so the queue never asks for a spawn every tick (FIDELITY E-376)"
  - "The abort sends stationWithdrewDockingClearance but leaves the ship's docking instructions in place; TRY_AGAIN_LATER while ships wait to launch stays cut with the approach queue (E-265)"
  - "The launch draws come from forkSeed(worldSeed, MAIN_STATION_ID, 'station') mixed with tick, a per-use salt and the queue position"
---

# Phase 25 Plan 14: The main station's police and defence launches Summary

The main station now launches the ships it decides on. A hit queues up to four
police or interceptor Vipers per call while fewer than 8 are out. A fighting or
distress-answering station queues one defence ship per evaluation while fewer
than 3 are out. All of them go into one front-inserted queue that the dock
releases one ship at a time through `launchFromStation`. They share Oolite's
`defenders_launched` counter, which only a docking lowers. Every decision aborts
the dockings, as `abortAllDockings` does in Oolite. The player's launch blocks
the slot, and a launching ship reads as `STATUS_LAUNCHING` to the AI.

## Tasks

| Task | Name | RED commit | GREEN commit |
| ---- | ---- | ---------- | ------------ |
| 1 (tracer) | The launch status and the player's launch block | cd52d367 | 56b8b423 |
| 2 | Both launch rules, the queue, the release, the role pattern, the launch facts, the tripwires, the todos, FIDELITY, CHANGELOG | bf4f8ed3 | 27ab4879 |
| 3 | The counter falls at docking, docking aborts, the manifest, E-265, the gates | 8b374130 | 7802913a, 9d9b3691 (SPDX fix) |

## Re-pinned hashes (standing v2.4 approval; cause measured each time, Node = browser on the remote)

| Pin | Old | New | Commit | Proof |
| --- | --- | --- | ------ | ----- |
| `POPULATED_AI_HASH` (tick-parity.test.ts and traffic.spec.ts) | 1409bbda | 0bdbb632 | 56b8b423 | Proof 1: with `notePlayerLaunch` made a no-op, all 32 tick-parity tests are green on the old pins. Proof 2: dropping only the station line's block suffix from the world text gives the old hash. Cause: the player's launch writes the block (`,<tick>` on the station line). |
| `HASH_60_AFTER_KILL` (tick-parity, combat.spec `TWIN_HASH_60_AFTER_KILL`) | 09be344f | e37407d7 | 56b8b423 | Same two proofs. The cause is the same block suffix. |
| `DAMAGE_HASH_60_AFTER_KILL` (tick-parity, combat.spec `TWIN_DAMAGE_HASH_60_AFTER_KILL`) | f1d3b87e | ee442d26 | 56b8b423 | Same two proofs. The cause is the same block suffix. |
| `POPULATED_AI_HASH` | 0bdbb632 | bef0508f | 27ab4879 | With the station's launch port switched off, the hash is 0bdbb632 again. A diff of the world text at N shows two changes: the station line becomes `station:3,3,129,1921;tgt:129;wake:2033;pend:defence.police.129/defence.police.129`, and one new line `e130` appears, a defence ship on a Viper hull owned by the station, launched at tick 721. Nothing else changes. |
| `POPULATED_AI_HASH` | bef0508f | ddf9b300 | 7802913a | With `abortAllDockings` switched off, the hash is bef0508f again. A diff shows `e130` leaving at tick 1632 (6 s after the third defence decision) instead of 721, and the station's block at 2352. Nothing else changes. |

The measurement hooks were temporary and were reverted before each commit
(`rg MEASURE` in src and tests finds none). The remote browser run on
9d9b3691 confirms that the browser matches Node for every pin above:
`combat.spec.ts` and `traffic.spec.ts`, 6 passed.

## Verification

Local runs, in Docker:
- Task 1: launch, view, AI, NPC and session tests: 121 files, 4444 tests passed. Typecheck and lint are clean.
- Task 2:
  - The station-launch, launch, station-responder, priority, session and guards tests, plus v5-hash, snapshot-codec, sanitize, control and spawn-refusal: 114 files, 4584 tests passed.
  - `tests/sim/combat tests/sim/npc tests/sim/world tests/oracles tests/sim/ai`: 216 files, 10213 passed.
  - Typecheck is clean.
  - Fidelity contract (OOLITE_SRC 7437f22): 24 passed.
- Task 3:
  - The station-launch, guards, `tests/oracles/ai`, fidelity contract, `tools/ai-harness` and session tests: 85 files, 2625 passed after the re-pin.
  - `tests/sim tests/oracles`: 264 files, 11026 passed.
  - The reach tool rerun reproduces the committed manifest byte for byte.
  - Lint is clean.
  - After the SPDX fix: compliance, fidelity, station-launch and guards, 660 passed.

Remote runs (`~/.claude/scripts/wegolite-remote-run.sh`):
- `run --rm verify` on 7802913a: **failed**. `tests/compliance.test.ts` found the SPDX header missing on the two new files, with 1 failed and 16179 passed. Fixed in 9d9b3691.
- `run --rm verify` on 9d9b3691: `Test Files 481 passed | 1 skipped (482)`, `Tests 16180 passed | 173 skipped (16353)`, e2e smoke `28 passed (2.2m)`, `exit=0 elapsed=723s snapshot=9d9b3691`. This is the full unit suite (`npm run test`).
- `run --rm test npm run test:acceptance` on 9d9b3691: `Tests 21 passed (21)`, `exit=0 elapsed=90s snapshot=9d9b3691`.
- `run --rm test npm run test:acceptance:collisions` on 9d9b3691: `Tests 21 passed (21)`, `exit=0 elapsed=94s snapshot=9d9b3691`.
- `run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts tests/e2e/traffic.spec.ts"` on 9d9b3691: `6 passed (2.3m)`, `exit=0 elapsed=140s`.

The acceptance thresholds and detectors were not touched.

## TDD Gate Compliance

| Task | RED evidence | Verdict | RED commit then GREEN commit |
| ---- | ------------ | ------- | ---------------------------- |
| 1 | `.gsd/tdd-evidence/25-14/red-task1b.json` | RED_EVIDENCE_OK | cd52d367 then 56b8b423 |
| 2 | `.gsd/tdd-evidence/25-14/red-task2c.json` (the control test's `defense_ship` row); every station-launch test failed on an assertion (`red-task2.tap`) | RED_EVIDENCE_OK | bf4f8ed3 then 27ab4879 |
| 3 | `.gsd/tdd-evidence/25-14/red-task3.json` ("should hold the first launch until 6 s after the decision"). Unfiltered, the withdrawal, docking-counter and 10-minute fight tests also failed on assertions. | RED_EVIDENCE_OK | 8b374130 then 7802913a |

The evidence directory is self-ignored. The verdicts were re-checked with
`gsd-tools check tdd-red-evidence` before this SUMMARY was written.

## Deviations from Plan

### Auto-fixed Issues

1. **[Rule 2, fidelity] `abortAllDockings` also writes the launch block (Task 3).** Oolite's abort ends with `last_launch_time = [UNIVERSE getTime]` (`DockEntity.m:126`). The plan named only the withdrawal. Without the write, the first police ship would leave on the tick after the decision instead of 6 s later. `holdLaunchesAfterAbort` goes through the one block write. Tests that expected an immediate launch now step to the first launch. This caused the third re-pin above. Recorded in E-264 and E-376.
2. **[Rule 1] The view test set its launch end on the passed AI instead of `ship.ai`.** `spawnEntity` copies the AI. Fixed in 56b8b423.
3. **[Rule 1] The dead-mode guard.** A first `isAlive` compared `FlightMode` literals in `station-launch.ts` and tripped the flight-mode gate pin. It now treats the player as always alive, as `WorldView.isValid` does: a queue is released only inside a world, which exists only while the player is out.
4. **[Rule 1] The populated-AI test needed an attacker that targets the station.** The first version of "a target that left the world after it was queued" used an inert ship whose hit read as stray fire. The test attacker now has `nav.targetId` set to the station.
5. **[Rule 3] SPDX header on the two new files.** The first remote verify failed on `tests/compliance.test.ts`. Fixed in 9d9b3691.
6. **[Rule 2] The responder runs `noteLostTarget` on the port's `targetLost` answer.** It does this for both defence paths, the aggressive target and the distress call. `StationLaunchPort.launchDefenseShip` now returns `StationDefenseAnswer`. The responder test fakes answer "queued".
7. **The RED commit of Task 1 (cd52d367) did not typecheck.** It referenced `shipStatus` before the GREEN commit added it. That is expected for a RED commit; GREEN fixed it.

### Files outside the plan's list

- `tests/helpers/v5-fields.ts`: the accepted and out-of-bound role values that the snapshot, sanitize and hash tests share (`defense_ship` and `a_b` accepted; `_a` refused).
- `tests/sim/world/station-responder.test.ts`: the two port fakes return "queued".
- `.planning/PROJECT.md`: the row "NPC launch stand-in (Phase 23, D-04)" is amended. The new E-376 row quotes it as its divergence decision, as the plan's FIDELITY rule requires.

### Other notes

- `tests/helpers/ai-world.ts` has no `notePlayerLaunch`. The twin starts in flight with no launch, so it carries no player launch block. The session (`event-router.ts`) and the Node tick script call `notePlayerLaunch`.
- FIDELITY now has E-376 (the two launch rules). E-264 and E-265 are amended. Citations that the edits moved are re-pointed: `departure.ts:1161`, `:1363`, `:1659`, `:489`, `stationAnswer` `:376`, `stepDepartures` `:651`, `station-launch.ts:111`.

## Known Stubs

None. The station launches no patrol, salvager or miner, by plan (D-02, AI-14). The patrol tripwire guards this.

## Threat Flags

None beyond the plan's register:
- T-25-37: caps 8 and 3, the queue cap of 8, one release per tick, the 6 s block, and the 2 s entity-cap retry.
- T-25-39: stateless draws. The snapshot replay test reaches the same hash.

## Notes for later plans

- Phase 26 (repopulation launches) is the next caller of `launchFromStation`. Both tripwires fail for it and name Phase 26:
  - "the launch caller tripwire" in `tests/sim/world/launch.test.ts`;
  - the status tripwire in `conditions-combat.replay.test.ts`.
- `STATUS_EXITING_WITCHSPACE` is never answered yet, because no ship arrives with an exit window.
- In the populated fight at N = 1804, the launched defence ship `e130` is IDLE with no target, although the station still targets 129. That is the defence-ship tree's own behaviour after its launch and is worth a look in 25-15 or 25-18. The counter, queue and launch are as designed.
- With a fighting station, each queued defence ship moves the launch block 6 s ahead again, so the first ship leaves about 6 s after the third defence decision. This is Oolite's behaviour (`abortAllDockings` at every successful `launchDefenseShip`).

## Self-Check: PASSED

- FOUND: src/sim/world/station-launch.ts, tests/sim/world/station-launch.test.ts, both completed todos, this SUMMARY.
- FOUND (ancestors of HEAD): cd52d367, 56b8b423, bf4f8ed3, 27ab4879, 8b374130, 7802913a, 9d9b3691.
- Acceptance greps on `station-launch.ts`:
  - `export function (queuePolice|queueDefender|releasePending)`: 3.
  - `launchFromStation\(`: 1.
  - `ensureStationGroup\(`: 1.
  - `stationWithdrewDockingClearance`: 2 or more.
- The manifest names `src/sim/world/station-launch.ts` as the producer of `stationWithdrewDockingClearance`.
