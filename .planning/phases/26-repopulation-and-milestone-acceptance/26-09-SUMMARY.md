---
phase: 26-repopulation-and-milestone-acceptance
plan: 09
subsystem: sim-world-population
status: complete
tags: [repopulation, station-launch, launch-queue, sunskim-trader, escorts, fidelity, WORLD-19]

requires:
  - phase: 25-14
    provides: the main station's launch queue, its 6 s block and launchFromStation's use in ordinary play
  - phase: 26-07
    provides: the traffic kind of the station queue and its codec, MAX_STATION_TRAFFIC_PENDING
  - phase: 26-08
    provides: planForGate, the repopulator's gate walk, hasRoomFor
provides:
  - "queueTraffic(world, roll, gate, plan): a whole group at the back of the station's queue, or nothing (the gate reports queue-full)"
  - "releasePending(..., repopulation): the release rebuilds a traffic entry's ship from the seed, the roll, the gate and the member, launches it and founds its group"
  - "planForGate answers for the six station gates (15, 16, 17, 23, 27, 28)"
  - "the station branch of the trade builders: launchIndependentShip's hull, writes, group and escorts (traders.ts)"
affects: [26-11 (patrol entries and the station-launch rows), 26-12 (switches repop on), 26-13 (ceiling measurement), 26-16 (queue-full counts per gate)]

actuals:
  tokens: 30300
  tasks: 3
  commits: 5
plan_head_before: def487ff7369c4fd115c2ec75e96855d43f5d5e3
plan_head_after: 81ff685e14e024e7e136d92b1cc4bcca9a039be0

tech-stack:
  added: []
  patterns:
    - "A queued ship is stored as roll, gate and member and rebuilt at its release by planForGate, so the queue holds no ship data"
    - "A group's record is founded by the first of its ships to launch, never before, so no snapshot holds a group id the store has not reached"

key-files:
  created:
    - tests/helpers/repop-fire.ts
    - tests/sim/world/population/repop-station.test.ts
  modified:
    - src/sim/world/station-launch.ts
    - src/sim/world/step.ts
    - src/sim/world/population/repopulate.ts
    - src/sim/world/population/repop-plans.ts
    - src/sim/world/population/spawn.ts
    - src/sim/world/population/traders.ts
    - src/sim/world/population/police.ts
    - src/sim/world/population/groups.ts
    - src/sim/world/population/streams.ts
    - tests/sim/world/launch.test.ts
    - tests/sim/world/station-launch.test.ts
    - tests/sim/world/population/repopulate.test.ts
    - tests/sim/world/population/plan.oracle.test.ts
    - tests/sim/world/population/traders.oracle.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "Station traffic queue bound (Phase 26): at most 16 traffic launches wait, a group queues whole or not at all, and a release does not test the entity ceiling again (PROJECT.md, FIDELITY E-398)"
  - "The sunskim draw has its own append-only population tag (sunskim: 13), so it moves no other draw"
  - "A station-launched interceptor pack has the primary role interceptor except its leader, which is police, as Oolite's first priority evaluation leaves it (FIDELITY E-397)"

patterns-established:
  - "A refusal that no later tick can lift drops the entry and the escorts it leads; a refusal at the entity cap defers"

requirements-completed: [WORLD-19]

coverage:
  - id: D1
    description: "Each station gate that passes queues its whole group behind any police launch, and the dock releases the mother and then each escort at least 6 s apart, in her group and owned by her"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-station.test.ts#should let the freighter out first and then each escort, at least 6 s apart, in her group and owned by her"
        status: pass
      - kind: unit
        ref: "tests/sim/world/population/repop-station.test.ts#the station's queue of a repopulated group"
        status: pass
    human_judgment: false
  - id: D2
    description: "A launch replayed from a snapshot of the whole queue or of its rest puts the same ships in the same groups on the same ticks"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-station.test.ts#should launch the same ships in the same groups on the same ticks after a snapshot of the whole queue or of its rest"
        status: pass
    human_judgment: false
  - id: D3
    description: "launchIndependentShip's station part: the sunskim hull, the trader's writes, escorts kept, the escort group"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-station.test.ts#a trader launched from the station (launchIndependentShip, StationEntity.m:1225-1295)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The bound of 16 and the founder rules (refused mother, refused pack member, vanished group, dead mother, full group table) (T-26-16)"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/repop-station.test.ts#the groups of the station's launches"
        status: pass
      - kind: integration
        ref: "wegolite-remote-run.sh on 81ff685e: run --rm test (exit 0), npm run test:acceptance (21 of 21), npm run test:acceptance:collisions (21 of 21)"
        status: pass
    human_judgment: false

duration: about 47 min (first commit 10:48Z to the last remote gate 11:35Z; the exact start was not recorded)
completed: 2026-12-11
---

# Phase 26 Plan 09: Station launches of repopulated traffic Summary

**The main station now launches the repopulator's freighters, couriers, smugglers, hunters, police and interceptors through its launch queue as Oolite's `launchIndependentShip` does, each ship rebuilt from the seed at its release and each trader's escorts queued right behind her.**

Nothing changes in play yet: no production caller passes `repop` until 26-12.

## Accomplishments

- `queueTraffic` puts a gate's group at the back of the queue, whole or not at all. Past 16 waiting traffic launches the gate reports `queue-full`.
- `releaseTraffic` rebuilds the ship from the roll, the gate and the member, launches it, and writes the group id to the entries of its group that still wait.
- All six station gates have a plan. The trade builders' station branch is `launchIndependentShip` in its own order: the hull (one trader in ten takes a `sunskim-trader` hull), the trader's writes, the escort group, the escorts without the in-flight removal; then the script's writes.
- The founder rules: a mother the dock can never launch takes her queued escorts with her; a pack's next ship founds the group when the first is refused or every ship that left is gone; an escort of a dead mother launches without an owner; at `MAX_WORLD_GROUPS` a ship launches without a group.
- FIDELITY E-395 to E-397 (faithful), E-398 (divergence) and a sentence in E-321; the Key Decisions row "Station traffic queue bound (Phase 26)".

## Task Commits

1. **Task 1: a freighter and her escorts leave the station (tracer)**: `a8b2e166` (test), `d1940046` (feat)
2. **Task 2: every station gate, the sunskim hull, the founder rules**: `04eed2b2` (test), `25151f97` (feat)
3. **Task 3: the FIDELITY and Key Decisions rows**: `81ff685e` (docs)

## TDD Gate Compliance

| Task | RED commit | RED failure | Classifier | GREEN commit |
| ---- | ---------- | ----------- | ---------- | ------------ |
| 1 | `a8b2e166` | nothing launched: 0 launches where more than 2 were expected | RED_EVIDENCE_OK | `d1940046` |
| 2 | `04eed2b2` | 22 tests failed on their assertions; the classified one: a lone freighter had no group instead of her own | RED_EVIDENCE_OK | `25151f97` |

Tracer gate: Task 1's verify command passed again before Task 2 started.

Two expectations were wrong or too narrow in RED and were corrected with the Task 2 GREEN commit:

- `repopulate.test.ts`, every gate firing: gate 28 (the interceptors) is `queue-full`, because the 16 places of the queue are nearly taken by then. The RED commit expected `created`.
- `traders.oracle.test.ts`, the existing station-branch test: its recorded draws hold no `sunskim` draw, because the recorded freighter arrived. The test now feeds 0.1 (a trader's own hull) for that tag.

Mutations, one at a time on the final source, all caught by `repop-station.test.ts` and all restored: no founder-role check, no group-table check, a refused mother leaving her escorts, a vanished group id kept, the bound off by one, the escort removal applied, a sunskim share of 0.2, the interceptors' leader given the pack's role.

## Verification

Local (Docker, this worktree):

| Command | Result |
| ------- | ------ |
| `vitest run tests/sim/world tests/guards` (Task 2, before the tripwire update) | exit 1: 4336 passed, 2 skipped, 1 failed: the launch caller tripwire (deviation 4) |
| `vitest run` of `launch.test.ts`, `plan.oracle.test.ts`, `repop-station.test.ts` after it | 169 passed |
| `vitest run tests/contract/fidelity.test.ts` with `OOLITE_SRC` at the pin 7437f22 | 24 passed, excerpts verbatim |
| `lint`, `typecheck` on `81ff685e` | exit 0, exit 0 |

The local command was not repeated whole after the tripwire update; the remote full suite below covers it.

Remote (`wegolite-remote-run.sh`, each log ends in `exit=0` and `snapshot=81ff685e`):

| Command | Result |
| ------- | ------ |
| `run --rm test` (full suite) | exit 0: 497 files passed, 1 skipped; 16692 tests passed, 174 skipped (520 s) |
| `run --rm test npm run test:acceptance` | exit 0: **21 of 21** (98 s) |
| `run --rm test npm run test:acceptance:collisions` | exit 0: **21 of 21** (103 s) |

Acceptance greps: `queue-full` in repopulate.ts 2; `sunskim-trader` in traders.ts 2; `Station traffic queue bound (Phase 26)` in PROJECT.md 1; `launchIndependentShip` in FIDELITY.md 2.

No golden, twin hash, frozen threshold or detector changed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Fidelity] An interceptor pack's primary roles**

- **Found during:** Task 2
- **Issue:** `launchIndependentShip` writes the role it was asked for over `newShipWithRole:`'s (`StationEntity.m:1256`), so a station-launched pack is `interceptor`, and the police AI's first evaluation makes its appointed leader `police`. The plan did not mention it; keeping `police` for all would have been a silent divergence.
- **Fix:** `buildPolicePatrol`'s station branch; recorded in E-397.
- **Files modified:** `src/sim/world/population/police.ts` (not in the plan's list)
- **Commit:** `25151f97`

**2. [Rule 2 - T-26-16] A queued entry must name a station gate**

- **Found during:** Task 1
- **Issue:** The decoder bounds the gate's number, so a hostile snapshot could name an incoming gate, and the release would launch a witchpoint group from the dock.
- **Fix:** `trafficPlan` rebuilds only a gate whose place is the station; any other entry is dropped.
- **Commit:** `d1940046`

**3. [Rule 3 - Blocking] A stream tag and an AI file**

- **Found during:** Task 2
- **Issue:** The sunskim draw needs a stream of its own, and the sunskim trader's `switchAI` a file name the type admits.
- **Fix:** `sunskim: 13` appended to `POPULATION_TAG_CODES` (append-only; its pinned test updated) and `oolite-traderAI.js` added to `SwitchedAiFile`.
- **Files modified:** `streams.ts`, `groups.ts`, `plan.oracle.test.ts` (not in the plan's list)
- **Commits:** `04eed2b2`, `25151f97`

**4. [Rule 3 - Blocking] The launch caller tripwire fired**

- **Found during:** Task 2
- **Issue:** The guard in `launch.test.ts` counts the calls of `launchFromStation` and asks whoever adds one (it names Phase 26's repopulation) to check the block and queue rules and then update it. The traffic release is the second call.
- **Check:** the call is in the queue's own file, reached only through `releasePending`, behind the same launch block; `launchFromStation` applies the corridor rules.
- **Fix:** the expected count is 2 and the comment says why. The rule that no other file may call it is unchanged.
- **Files modified:** `tests/sim/world/launch.test.ts` (not in the plan's list)
- **Commit:** `25151f97`

**5. [Rule 3 - Blocking] Shared code**

- `plannedShipInit` extracted in `spawn.ts`, so the initial population and a release build the same ship; `tests/helpers/repop-fire.ts`, the fire helpers two test files share; `traders.oracle.test.ts` as above.
- **Commits:** `a8b2e166`, `d1940046`, `25151f97`

The Wegolite lines of FIDELITY E-376, E-384, E-391 and E-393 were repointed, because this plan's edits moved them.

## Issues Noticed, Not Fixed

Some older FIDELITY rows pointed at stale Wegolite lines before this plan (E-204 at `traders.ts:127`, E-209 at `police.ts:166`, E-211 at `spawn.ts:486`). They stay inside their files, so the contract passes.

## Known Stubs

None from this plan. A `patrol` queue entry still leaves the queue unlaunched, as 26-07 left it; 26-11 builds it.

## Changelog

No entry: nothing is visible to the player until 26-12.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer, javascript-testing-expert, vitest.

## Self-Check: PASSED

The two created files exist; the five commits are ancestors of HEAD; each remote log carries its exit code.
