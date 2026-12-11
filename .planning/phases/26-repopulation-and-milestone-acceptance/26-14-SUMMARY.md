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
  - "Three of the four acceptance stories (pirate attack, bounty, police response); the scoop story is written and FAILS"
  - "inFlightSaveAt's optional epoch"
  - "tests/helpers/player-pilot.ts and tests/helpers/continue-session.ts"
affects: [26-17 (blocked: it plays the scoop this plan could not)]

actuals:
  tokens: 15500
  tasks: 1
  commits: 9
plan_head_before: cbcb922623c5189b7254878b164d860cc7bf82cf
plan_head_after: ec6ecc65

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
  - "The epoch rule gains clause (d), the leader's group stands alone, and a failed trial ends the story (voted 2 of 2 after the first run)"
  - "The player pilot is an instrument, so it was improved after a failed run (voted); the epoch rule, pose, budgets, equipment and flight order were not changed for it"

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
        status: pass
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

**Halted. The cadence proof and three of the four stories pass. The scoop story fails: the pod drifts away at 305 m/s, and the second pirate destroys the player while it chases the pod.**

## The finding (stop and report, D-02)

`tests/app/session/milestone.scenario.test.ts` is red on purpose: 6 pass, 1 fails (`A destroyed pirate's cargo can be scooped`). The kill order has one pirate, its kill leaves a pod, and the pod is not scooped. With the improved pilot:

| Tick | What happens |
| ---- | ------------ |
| 83 | a pirate has the clean player as its hostile target; 132 makes its demand |
| 1020 | 132 is fleeing at its top speed, 300 m/s, 3.9 km ahead |
| 1535 | the player destroys 132 with its 20th hit of 23 shots, about 2.9 km ahead; the player has full energy; the pod (206, 1 t of liquor and wines) keeps its velocity, 305 m/s |
| 1800 to 6600 | the player follows at 349 m/s, on the pod's line all the way, and closes at 45 m/s |
| 6686 | pirate 133 destroys the player, 1.0 km short of the pod and 9,200 ticks before the budget ends |

**The fault** is the chase itself: 65 s dead straight with an unharmed pirate behind. 133 lands 36 hits of 15 in the flight, and the player dies about 22 s short.

The second run was not spent. The corrections allowed for it are the attack speed, the aim and the fire cone, and by the trace none of them can close the gap:

- A faultless end to the fight would move the kill from tick 1535 to about 1260. 132 is then 3.1 km ahead, so the chase is as long.
- In the chase the pilot already flies at full speed with an aim error of 1 to 2 m, and it fires at nothing.

**No port defect seen in the pod's drift.** Oolite gives the pod its ship's velocity plus a kick (`ShipEntity.m:7855-7859`), and a barrel has thrust 0, so `applyThrust:` never brakes it (`shipdata.plist`, `ShipEntity.m:5819`).

Untested directions, each outside what was allowed:

1. Let the player destroy 133 first, then 132. The chase then runs undisturbed, and its 65 s fit the 120 s budget. The order of the flights is frozen today.
2. Fit the save with shield boosters. It has to buy about 22 s, so this may not be enough alone.
3. Let the approach evade. It costs closing speed, and only 45 m/s is there: a course 15 degrees off the pod's line closes at about 33.

### Every run of a changed rule or pilot

| Run | Rule | Pilot | Outcome |
| --- | ---- | ----- | ------- |
| 1 | (a) to (c), leader 117 | first (quantum 6, dead band 5 mrad) | eight pirates of two groups destroyed the player in all four trials; no kill |
| 2 | the same | finer aim (quantum 2, dead band 1 mrad) | the same, at ticks 935 to 1094; no kill |
| 3 | with (d), leader 132 | unchanged | kill at tick 2245, bounty and pod; the player died at tick 7227, 1.6 km short of the pod |
| 4 | unchanged | competent: version 1 below | kill at tick 1535, bounty and pod; the player died at tick 6686, 1.0 km short of the pod |

Less able pilots died, and the present one still does after the kill. The passes are no statement about how hard these fights are for a player.

Runs 1 and 2 also went on to the next victim after the player's death; since run 3 a failed trial ends the story. Before run 3 the first-tick state of the group was read: 132 (gecko, 250 energy, pulse laser, accuracy 4.96) and 133 (sidewinder, 240 energy, pulse laser, accuracy 4.95), both idle.

### Pilot version 1

- **Speed:** full speed beyond 1,000 m; inside it the target's speed along the nose. The speed keys' dead band fell from 8 to 1.4 m/s, because 8 kept the ship at 344 of its 350 m/s.
- **Aim:** it feeds the turn of the line of sight forward, rolls before it pitches, and keeps a held key on a near tie.
- **Fire:** only inside the target's own angular radius, 15 mrad at most.
- **Checked before the run** on made-up targets (no session and no world). That found one bug, pitching before the roll was lined up, which was fixed before the story run.

## Values for 26-17

| Value | Is |
| ----- | -- |
| Epoch | 2 (the first the rule accepts) |
| Pirate leader | 132 (gecko), 326.5 km from the station; its group is 132 and 133 |
| Kill order | 132 (one pod); **picked pirate: 132** |
| First attack | tick 83 |
| Kill | tick 1535, bounty 27, 270 decicredits paid |
| Pod id | 206, `barrel`, 1 `liquor_wines` |
| Scoop | **none** |
| Clean trader | 112 (python), 35.4 km from the station |
| `OFFENDER_TICK` | 1 (trader at 11.0 km from the player, player at 24.4 km from the station) |
| `POLICE_TICK` | 2459: ship 206, role `defense_ship`, spawned at tick 2029 |
| Key changes, stories 1 to 3 | 510 to the player's death; **no figure to a scoop** |
| Key changes, story 4 | 2 |
| Ticks, stories 1 to 3 | 1,535 to the kill, 6,686 to the death; **no figure to a scoop** |
| Ticks, story 4 | 2,459 |
| `PILOT_QUANTUM_TICKS` | 2 |
| `PILOT_DEADBAND_RAD` | 0.001 |
| `PILOT_AIM_SECONDS` (new) | 0.05 |
| `PILOT_ROLL_FIRST_RAD` (new) | 0.3 |
| `PILOT_FIRE_CONE_RAD` | 0.015, now an upper bound |
| `PILOT_FIRE_RANGE_M` | 12,500 (the pulse laser's range) |
| `PILOT_CLOSE_RANGE_M` | 1,000 (was 3,000) |
| `PILOT_FIGHT_SPEED_MPS` | removed |
| `PILOT_SCOOP_SPEED_MPS` | 100 |
| `PILOT_SPEED_DEADBAND_MPS` | 1.4 (was 8) |
| `POD_MATCH_RADIUS_M` | 73 (the gecko needs 50) |
| `STORY1_OFFSET_M` | 8,000 |
| `STORY4_OFFSET_M`, `STORY4_MIN_STATION_M` | 11,000, 6,000 |
| Budgets in ticks | attack 7,200; kill 21,600; scoop 14,400; Offender 3,600; police 14,400 |

A key change is a quantum at whose start the held keys differ from the last.

## Accomplishments

- **Cadence (QUAL-12):** Onisqu with the AI, fire, collisions and repopulation, 7,500 ticks. Hash samples and the full event log are equal over two 60 Hz runs and at 30 and 144 Hz, with at least two fires, one created group and shots on each. Without repopulation the hash differs after the first fire.
- **Stories 1, 2 and 4 (QUAL-13):** Continues of in-flight saves, flown through the keyboard (story 1 holds no key).

## Task Commits

1. **Task 1: the cadence test (tracer)**: `1af6f745`. Its verify passed before Task 2 began.
2. **Task 2: the stories, incomplete**: `6c452f4a` (stories 1 and 4), `1a3849ab` (stories 2 and 3, both failing then), `e372d253` (clause (d)), `ec6ecc65` (the pilot; story 3 still fails)

A merge of this branch makes the unit suite red by one test. The measured commit count includes two halt SUMMARYs and two plan commits by the orchestrator.

## Deviations from Plan

**1. The pilot's aim was changed after the first run.** With `PILOT_QUANTUM_TICKS` 6 and `PILOT_DEADBAND_RAD` 0.005 the player hit almost nothing at 8 km: a key held for six ticks turns the ship about 7 mrad, and the dead band is 40 m wide there. Both were my values, and I judged this a defect of the new helper. I set them once, from the target's size at the laser's range, to 2 and 0.001. Run 1's result did not change: the player died in all four trials either way. Stories 1 and 4 pass either way. Its later change was voted (pilot version 1).

**2. `POD_MATCH_RADIUS_M` was 200 in the first draft.** I replaced it with the plan's formula (73) before the first run, and kept 73 for leader 132's group, whose candidate needs less.

**3. One more file than planned.** `tests/helpers/continue-session.ts` holds the session wiring, so that 26-17's twin can use it.

**4. A local full-suite run, by mistake.** A Vitest option swallowed the file name, and the full suite ran in this worktree for about three minutes until I stopped its container. The brief allows only targeted runs locally. Run 2's figures came from the scenario file's own output in that run; nothing else of it is used.

## TDD Gate Compliance

No RED commit: both tasks test behaviour that already exists.

## Verification

| Command | Result |
| ------- | ------ |
| local `vitest run tests/sim/world/population/repop-cadence.test.ts`, on the content of `1af6f745` | exit 0: 2 passed (139 s) |
| local `vitest run tests/app/session/milestone.scenario.test.ts`, on the content of `6c452f4a` | exit 0: 5 passed |
| the same on the content of `1a3849ab` | exit 1: 5 passed, 2 failed |
| the same on the content of `e372d253` | exit 1: 6 passed, 1 failed |
| the same on the content of `ec6ecc65` | **exit 1: 6 passed, 1 failed** |
| local `typecheck` and `lint` on the content of `ec6ecc65` | exit 0, exit 0 |
| remote `run --rm test` (full suite) | **not run** |

The remote full suite waits for a passing story 3, so nothing yet shows that the rest of the suite passes on these commits.

All acceptance greps of Task 2 hold.

## Threat Flags

None: tests only.

## Self-Check: PASSED

The five files and the five test commits exist. QUAL-13 is not met, and the plan is halted.
