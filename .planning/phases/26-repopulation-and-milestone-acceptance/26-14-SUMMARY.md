---
phase: 26-repopulation-and-milestone-acceptance
plan: 14
subsystem: testing
status: halted
tags: [repopulation, determinism, scenario, node-twin, player-pilot, QUAL-12, QUAL-13]

requires:
  - phase: 26-12
    provides: repopulation in ordinary play and in a repop=1 session
provides:
  - "tests/sim/world/population/repop-cadence.test.ts: full traffic, fire and repopulation hash the same at 30, 60 and 144 Hz"
  - "Two of the four acceptance stories (pirate attack, police response); the bounty and scoop stories are written and FAIL"
  - "inFlightSaveAt's optional epoch"
  - "tests/helpers/player-pilot.ts and tests/helpers/continue-session.ts"
affects: [26-17 (blocked: it plays the kill and the scoop this plan could not)]

actuals:
  tokens: 13900
  tasks: 1
  commits: 3
plan_head_before: cbcb922623c5189b7254878b164d860cc7bf82cf
plan_head_after: 1a3849ab

tech-stack:
  added: []
  patterns:
    - "A shared pilot that flies a Node session through the keyboard input state, one quantum of held keys per call"

key-files:
  created:
    - tests/sim/world/population/repop-cadence.test.ts
    - tests/app/session/milestone.scenario.test.ts
    - tests/helpers/player-pilot.ts
    - tests/helpers/continue-session.ts
  modified:
    - tests/e2e/helpers/save-fixtures.ts

key-decisions:
  - "The bounty and scoop stories stay failing in their own commit; no pose, budget, epoch or kill order was changed to make them pass"

requirements-completed: []

coverage:
  - id: D1
    description: "Full traffic with repopulation hashes and logs the same at 30, 60 and 144 Hz and over two runs; without repopulation it differs"
    requirement: QUAL-12
    verification:
      - kind: integration
        ref: "tests/sim/world/population/repop-cadence.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pirates attack a clean player unprompted"
    requirement: QUAL-13
    verification:
      - kind: integration
        ref: "tests/app/session/milestone.scenario.test.ts#Pirates attack an innocent player unprompted"
        status: pass
    human_judgment: false
  - id: D3
    description: "Destroying a pirate pays its bounty"
    requirement: QUAL-13
    verification:
      - kind: integration
        ref: "tests/app/session/milestone.scenario.test.ts#Destroying a pirate pays its bounty"
        status: fail
    human_judgment: false
  - id: D4
    description: "A destroyed pirate's cargo can be scooped"
    requirement: QUAL-13
    verification:
      - kind: integration
        ref: "tests/app/session/milestone.scenario.test.ts#A destroyed pirate's cargo can be scooped"
        status: fail
    human_judgment: false
  - id: D5
    description: "Firing on a clean trader makes the player an Offender and brings the station's police"
    requirement: QUAL-13
    verification:
      - kind: integration
        ref: "tests/app/session/milestone.scenario.test.ts#Firing on a clean trader brings the police"
        status: pass
    human_judgment: false
  - id: D6
    description: "inFlightSaveAt writes the same bytes without an epoch, and with one the Continue rebuilds that epoch's world"
    requirement: QUAL-13
    verification:
      - kind: integration
        ref: "tests/app/session/milestone.scenario.test.ts#the epoch option of inFlightSaveAt"
        status: pass
    human_judgment: false

completed: 2026-12-11
---

# Phase 26 Plan 14: Cadence and milestone stories Summary

**Halted. The cadence proof and two of the four stories pass. The bounty and scoop stories fail: at the written pose eight pirates destroy the player before it destroys any pirate of the kill order.**

## The finding (stop and report, D-02)

`tests/app/session/milestone.scenario.test.ts` is red on purpose: 5 pass, 2 fail. No pirate is destroyed in any trial, so no bounty is paid and no pod is left.

| Victim | Player's hits / shots | Victim's energy left | Player destroyed at tick |
| ------ | --------------------- | -------------------- | ------------------------ |
| 117 (moray, the leader) | 15 / 18 | 33 of 240 | 1094 |
| 118 (mamba) | 10 / 13 | 96 of 240 | 1029 |
| 119 (krait) | 8 / 12 | 128 of 250 | 935 |
| 121 (mamba) | 11 / 14 | 83 of 240 | 972 |

- The epoch rule's group (117 to 121) is not alone. A second group (143 to 145) has its leader 3.0 km farther from the station, and it is near the pose too. All eight pirates had the player as their target when it died.
- The second group does most of the damage: 39 of the 47 hits in the trial against 117.
- A pulse laser needs at least 16 hits, 8 s at its refire, to destroy one of them. The player lives 7.8 to 9.1 s in all.
- I found no sign of a defect in the port, but I did not check the pirates' accuracy or damage against Oolite.

The written rules fix the epoch, pose, kill order and budgets, so I tried no other value of them. The choice is the orchestrator's. Untested directions:

1. Add a clause to the epoch rule: no pirate of another group within scanner range of the leader (a lone, small group).
2. Change the stories' pose, for example farther than 8 km. That was my value, not the plan's.
3. Fit more in the save, for example shield boosters or a better laser.
4. Let the pilot evade, which its contract does not allow today.

## Values for 26-17

| Value | Is |
| ----- | -- |
| Epoch | 2 (the first the rule accepts) |
| Pirate leader | 117, 209.2 km from the station |
| Kill order | 117, 118, 119, 121, one pod each; **picked pirate: none** |
| Pod id | none |
| First attack | tick 8 |
| Clean trader | 112 (python), 35.4 km from the station |
| `OFFENDER_TICK` | 1 (trader at 11.0 km from the player, player at 24.4 km from the station) |
| `POLICE_TICK` | 2459: ship 206, role `defense_ship`, spawned at tick 2029 |
| `PILOT_QUANTUM_TICKS` | 2 |
| `PILOT_DEADBAND_RAD` | 0.001 |
| `PILOT_FIRE_CONE_RAD` | 0.015 |
| `PILOT_FIRE_RANGE_M` | 12,500 (the pulse laser's range) |
| `PILOT_CLOSE_RANGE_M`, `PILOT_FIGHT_SPEED_MPS` | 3,000, 100 |
| `PILOT_SCOOP_SPEED_MPS` | 100 |
| `PILOT_SPEED_DEADBAND_MPS` | 8 |
| `POD_MATCH_RADIUS_M` | 73 (never used by a run: no kill) |
| `STORY1_OFFSET_M` | 8,000 |
| `STORY4_OFFSET_M`, `STORY4_MIN_STATION_M` | 11,000, 6,000 |
| Budgets in ticks | attack 7,200; kill 21,600; scoop 14,400; Offender 3,600; police 14,400 |

The pilot's approach to a pod has never run either: no trial reached it.

## Accomplishments

- **Cadence (QUAL-12):** Onisqu with the AI, fire, collisions and repopulation, 7,500 ticks. Hash samples and the full event log are equal over two 60 Hz runs and at 30 and 144 Hz, with at least two fires, one created group and shots on each. Without repopulation the hash differs after the first fire.
- **Stories 1 and 4 (QUAL-13):** both are Continues of in-flight saves; story 4 is flown through the keyboard, and story 1 holds no key.

## Task Commits

1. **Task 1: the cadence test (tracer)**: `1af6f745`. Its verify passed before Task 2 began.
2. **Task 2: the stories, incomplete**: `6c452f4a` (everything that passes), `1a3849ab` (the two failing stories alone)

A merge of this branch makes the unit suite red. Merging up to `6c452f4a` keeps this plan's tests green.

## Deviations from Plan

**1. The pilot's aim was changed after the first run.** With `PILOT_QUANTUM_TICKS` 6 and `PILOT_DEADBAND_RAD` 0.005 the player hit almost nothing at 8 km: a key held for six ticks turns the ship about 7 mrad, and the dead band is 40 m wide there. Both were my values, and I judged this a defect of the new helper. I set them once, from the target's size at the laser's range, to 2 and 0.001. The result did not change: the player dies in all four trials either way. Stories 1 and 4 pass either way.

**2. `POD_MATCH_RADIUS_M` was 200 in the first draft.** I replaced it with the plan's formula (73) before the first run.

**3. One more file than planned.** `tests/helpers/continue-session.ts` holds the session wiring, so that 26-17's twin can use it.

**4. A local full-suite run, by mistake.** A Vitest option swallowed the file name, and the full suite ran in this worktree for about three minutes until I stopped its container. The brief allows only targeted runs locally. The trial tallies and the story 4 values above come from the scenario file's own output in that run; nothing else of it is used.

## TDD Gate Compliance

No RED commit: both tasks test behaviour that already exists.

## Verification

| Command | Result |
| ------- | ------ |
| local `vitest run tests/sim/world/population/repop-cadence.test.ts`, on the content of `1af6f745` | exit 0: 2 passed (139 s) |
| local `vitest run tests/app/session/milestone.scenario.test.ts`, on the content of `6c452f4a` | exit 0: 5 passed |
| the same on the content of `1a3849ab` | **exit 1: 5 passed, 2 failed** |
| local `typecheck` and `lint` on the content of `1a3849ab` | exit 0, exit 0 |
| remote `run --rm test` (full suite) | **not run** |

The remote full suite was queued behind 26-13's soak, which holds the lock for hours, and I withdrew it before it started: its result cannot lift the halt, and the resolution needs a fresh run. Until then nothing shows that the rest of the suite passes on these commits.

All acceptance greps of Task 2 hold.

## Threat Flags

None: tests only.

## Self-Check: PASSED

The five files and the three commits exist. QUAL-13 is not met, and the plan is halted.
