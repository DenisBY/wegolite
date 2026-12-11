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
  tokens: 14200
  tasks: 1
  commits: 7
plan_head_before: cbcb922623c5189b7254878b164d860cc7bf82cf
plan_head_after: e372d253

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
  - "The scoop story stays failing; no pose, budget, equipment or pilot value was changed to make it pass"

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

**Halted. The cadence proof and three of the four stories pass. The scoop story fails: the pod drifts away at 309 m/s, and the second pirate destroys the player while it chases the pod.**

## The finding (stop and report, D-02)

`tests/app/session/milestone.scenario.test.ts` is red on purpose: 6 pass, 1 fails (`A destroyed pirate's cargo can be scooped`). The kill order has one pirate, its kill leaves a pod, and the pod is not scooped.

| Tick | What happens |
| ---- | ------------ |
| 83 | a pirate has the clean player as its hostile target; 132 makes its demand |
| 1427 | 132 surrenders and flees at its top speed, 300 m/s |
| 2245 | the player destroys 132, about 2.9 km ahead; the pod (206, 1 t of liquor and wines) keeps its velocity, 309 m/s |
| 2400 to 7200 | the player follows at 344 m/s, on the pod's line all the way, and closes at 36 m/s |
| 7227 | pirate 133 destroys the player, 1.6 km short of the pod and 9,400 ticks before the budget ends |

- **The chase is long.** At 36 m/s the 3.0 km take about 84 s; the 120 s budget covers 4.3 km at most.
- **The wingman is free to fire.** 133 is at full energy at the kill, the pilot's approach neither fires nor evades, and 133 lands 35 hits of 15 in the flight.
- **The pilot adds to the distance.** Inside 3 km it slows to 100 m/s (`PILOT_FIGHT_SPEED_MPS`, my value), so the fleeing gecko opens the range from 2.0 to 2.9 km before it dies.
- **No port defect seen in the pod's drift.** Oolite gives the pod its ship's velocity plus a kick (`ShipEntity.m:7855-7859`), and a barrel has thrust 0, so `applyThrust:` never brakes it (`shipdata.plist`, `ShipEntity.m:5819`).
- **Not explained:** 132 was down to 5 energy at tick 1680 and died only at tick 2245. I did not look into it.

Every rule is as the plan has it, so I changed nothing. Untested directions:

1. Fight at the target's speed instead of 100 m/s, so a kill comes at shorter range. It shortens the chase; it does not stop 133.
2. Let the story destroy the attackers that remain before it scoops. The pod gains 306 m on the player for every second spent at rest, so this alone will overrun the budget.
3. Fit the save for the chase: shield boosters, or fuel injectors with their key added to the pilot.
4. Take the pod from a ship that is not fleeing, which would be another rule.

### History of the rule

| Run | Rule | Leader | Outcome |
| --- | ---- | ------ | ------- |
| 1 | (a) to (c) | 117 | eight pirates of two groups destroyed the player in all four trials (ticks 935 to 1094); no kill |
| 2 | with (d), the leader's group stands alone | 132 | kill, bounty and pod; the pod not scooped |

Run 1 also went on to the next victim after the player's death; since run 2 a failed trial ends the story. Before run 2 the first-tick state of the group was read: 132 (gecko, 250 energy, pulse laser, accuracy 4.96) and 133 (sidewinder, 240 energy, pulse laser, accuracy 4.95), both idle.

## Values for 26-17

| Value | Is |
| ----- | -- |
| Epoch | 2 (the first the rule accepts) |
| Pirate leader | 132 (gecko), 326.5 km from the station; its group is 132 and 133 |
| Kill order | 132 (one pod); **picked pirate: 132** |
| First attack | tick 83 |
| Kill | tick 2245, bounty 27, 270 decicredits paid |
| Pod id | 206, `barrel`, 1 `liquor_wines` |
| Scoop | **none** |
| Clean trader | 112 (python), 35.4 km from the station |
| `OFFENDER_TICK` | 1 (trader at 11.0 km from the player, player at 24.4 km from the station) |
| `POLICE_TICK` | 2459: ship 206, role `defense_ship`, spawned at tick 2029 |
| Key changes, stories 1 to 3 | 306 to the kill, 687 to the player's death; **no figure to a scoop** |
| Key changes, story 4 | 2 |
| Ticks, stories 1 to 3 | 2,245 to the kill, 7,227 to the death; **no figure to a scoop** |
| Ticks, story 4 | 2,459 |
| `PILOT_QUANTUM_TICKS` | 2 |
| `PILOT_DEADBAND_RAD` | 0.001 |
| `PILOT_FIRE_CONE_RAD` | 0.015 |
| `PILOT_FIRE_RANGE_M` | 12,500 (the pulse laser's range) |
| `PILOT_CLOSE_RANGE_M`, `PILOT_FIGHT_SPEED_MPS` | 3,000, 100 |
| `PILOT_SCOOP_SPEED_MPS` | 100 |
| `PILOT_SPEED_DEADBAND_MPS` | 8 |
| `POD_MATCH_RADIUS_M` | 73 (the gecko needs 50) |
| `STORY1_OFFSET_M` | 8,000 |
| `STORY4_OFFSET_M`, `STORY4_MIN_STATION_M` | 11,000, 6,000 |
| Budgets in ticks | attack 7,200; kill 21,600; scoop 14,400; Offender 3,600; police 14,400 |

A key change is a quantum at whose start the held keys differ from the last. Most of the approach's changes are the roll key going on and off near the dead band.

## Accomplishments

- **Cadence (QUAL-12):** Onisqu with the AI, fire, collisions and repopulation, 7,500 ticks. Hash samples and the full event log are equal over two 60 Hz runs and at 30 and 144 Hz, with at least two fires, one created group and shots on each. Without repopulation the hash differs after the first fire.
- **Stories 1, 2 and 4 (QUAL-13):** Continues of in-flight saves, flown through the keyboard (story 1 holds no key).

## Task Commits

1. **Task 1: the cadence test (tracer)**: `1af6f745`. Its verify passed before Task 2 began.
2. **Task 2: the stories, incomplete**: `6c452f4a` (stories 1 and 4), `1a3849ab` (stories 2 and 3, both failing then), `e372d253` (clause (d); story 3 still fails)

A merge of this branch makes the unit suite red by one test. The measured count of seven commits includes the halt's SUMMARY and two plan commits by the orchestrator.

## Deviations from Plan

**1. The pilot's aim was changed after the first run.** With `PILOT_QUANTUM_TICKS` 6 and `PILOT_DEADBAND_RAD` 0.005 the player hit almost nothing at 8 km: a key held for six ticks turns the ship about 7 mrad, and the dead band is 40 m wide there. Both were my values, and I judged this a defect of the new helper. I set them once, from the target's size at the laser's range, to 2 and 0.001. Run 1's result did not change: the player died in all four trials either way. Stories 1 and 4 pass either way. Nothing of the pilot changed for run 2.

**2. `POD_MATCH_RADIUS_M` was 200 in the first draft.** I replaced it with the plan's formula (73) before the first run, and kept 73 for run 2, whose candidate needs less.

**3. One more file than planned.** `tests/helpers/continue-session.ts` holds the session wiring, so that 26-17's twin can use it.

**4. A local full-suite run, by mistake.** A Vitest option swallowed the file name, and the full suite ran in this worktree for about three minutes until I stopped its container. The brief allows only targeted runs locally. Run 1's figures came from the scenario file's own output in that run; nothing else of it is used.

## TDD Gate Compliance

No RED commit: both tasks test behaviour that already exists.

## Verification

| Command | Result |
| ------- | ------ |
| local `vitest run tests/sim/world/population/repop-cadence.test.ts`, on the content of `1af6f745` | exit 0: 2 passed (139 s) |
| local `vitest run tests/app/session/milestone.scenario.test.ts`, on the content of `6c452f4a` | exit 0: 5 passed |
| the same on the content of `1a3849ab` | exit 1: 5 passed, 2 failed |
| the same on the content of `e372d253` | **exit 1: 6 passed, 1 failed** |
| local `typecheck` and `lint` on the content of `e372d253` | exit 0, exit 0 |
| remote `run --rm test` (full suite) | **not run** |

The remote full suite waits for a passing story 3, so nothing yet shows that the rest of the suite passes on these commits.

All acceptance greps of Task 2 hold.

## Threat Flags

None: tests only.

## Self-Check: PASSED

The five files and the four test commits exist. QUAL-13 is not met, and the plan is halted.
