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
affects: [26-17 (blocked: it plays the pod and the scoop this plan could not)]

actuals:
  tokens: 15900
  tasks: 1
  commits: 13
plan_head_before: cbcb922623c5189b7254878b164d860cc7bf82cf
plan_head_after: 6841c6bb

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
  - "The player pilot is an instrument, so it was improved after a failed run (voted); the epoch rule, pose, budgets and equipment were not changed for it"
  - "The player destroys the victim's attacking wingmen before the victim (voted 2 of 2 after the improved pilot's run)"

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

**Halted. The cadence proof and three of the four stories pass. The scoop story fails: the player now wins the whole fight, but the only loaded pirate leaves no pod.**

## The finding (stop and report, D-02)

`tests/app/session/milestone.scenario.test.ts` is red on purpose: 6 pass, 1 fails (`A destroyed pirate's cargo can be scooped`, "no pirate of the kill order left a pod").

| Tick | What happens |
| ---- | ------------ |
| 83 | a pirate has the clean player as its hostile target; 132 makes its demand |
| 180 | 133 attacks too, so the player turns on it first |
| 1376 | the player destroys the wingman 133 (its own 260 decicredits and kill count for no story) |
| 3856 | the player destroys 132, 0.5 km ahead, with one pod in its hold; 270 decicredits paid, one kill counted; **no pod** |

- **It is the pod's own draw.** A held pod survives the explosion with 70 % (the first one), and 132 holds one. This kill drew the other 30 %. No cargo of that tick is left anywhere near, in or out of `POD_MATCH_RADIUS_M`; the kill's wreckage is. 132's earlier kills at ticks 2245 and 1535 each left one.
- **The flight itself works.** The player ends it at full energy, 0.5 km from the wreck.
- **Every change re-rolls the draw.** The draw comes from the combat stream, so any change of the flight rolls it again. A pass found by changing the flight once more would say little.
- **The pilot's approach to a pod in its last metres is still unexercised,** and the one correction kept for it is unused.

Untested directions, each outside what was allowed:

1. Carry the kill order on into the next leader the epoch rule accepts (nearest first) when a group is used up with no pod. It is written once, needs no re-roll, and is what the order already does inside a group. By the recorded starting positions the next one is 153 (336.1 km, four pirates, one of them loaded), a harder fight.
2. Ask clause (b) for a pirate with two or more pods: at least one survives with about 91 %. It is another rule, and it picks another leader.

**No port defect seen.** The draw is Oolite's. A pod's drift is too: it gets its ship's velocity plus a kick (`ShipEntity.m:7855-7859`), and a barrel has thrust 0, so `applyThrust:` never brakes it (`shipdata.plist`, `ShipEntity.m:5819`).

### Every run of a changed rule or pilot

| Run | Rule or order | Pilot | Outcome |
| --- | ------------- | ----- | ------- |
| 1 | (a) to (c), leader 117 | first (quantum 6, dead band 5 mrad) | eight pirates of two groups destroyed the player in all four trials; no kill |
| 2 | the same | finer aim (quantum 2, dead band 1 mrad) | the same, at ticks 935 to 1094; no kill |
| 3 | with (d), leader 132 | unchanged | kill at tick 2245, bounty and pod; the player died at tick 7227, 1.6 km short of the pod |
| 4 | unchanged | competent: version 1 below | kill at tick 1535, bounty and pod; the player died at tick 6686, 1.0 km short of the pod |
| 5 | the attacking wingmen first | unchanged | both pirates destroyed (ticks 1376 and 3856), bounty; no pod left |

Less able pilots died. The passes are no statement about how hard these fights are for a player.

Runs 1 and 2 also went on to the next victim after the player's death; since run 3 a failed trial ends the story. Before run 3 the first-tick state of the group was read: 132 (gecko, 250 energy, pulse laser, accuracy 4.96) and 133 (sidewinder, 240 energy, pulse laser, accuracy 4.95), both idle.

Run 5's order came after the earlier runs, by a vote: a pod keeps its ship's speed, about 305 m/s against the player's 350, so a scoop is a chase of a minute, and the pirate left behind it destroyed the player in both runs that reached the chase.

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
| Kill order | 132 (one pod); **picked pirate: none** |
| First attack | tick 83 |
| Kill | tick 3856, bounty 27, 270 decicredits paid; the wingman 133 at tick 1376 |
| Pod id | none |
| Scoop | **none** |
| Clean trader | 112 (python), 35.4 km from the station |
| `OFFENDER_TICK` | 1 (trader at 11.0 km from the player, player at 24.4 km from the station) |
| `POLICE_TICK` | 2459: ship 206, role `defense_ship`, spawned at tick 2029 |
| Key changes, stories 1 to 3 | 699 to the kill; **no figure to a scoop** |
| Key changes, story 4 | 2 |
| Ticks, stories 1 to 3 | 3,856 to the kill; **no figure to a scoop** |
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
2. **Task 2: the stories, incomplete**: `6c452f4a` (stories 1 and 4), `1a3849ab` (stories 2 and 3, both failing then), `e372d253` (clause (d)), `ec6ecc65` (the pilot), `6841c6bb` (the wingmen first; story 3 still fails)

A merge of this branch makes the unit suite red by one test. The measured commit count includes three halt SUMMARYs and four plan commits by the orchestrator.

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
| the same on the content of `ec6ecc65` | exit 1: 6 passed, 1 failed |
| the same on the content of `6841c6bb` | **exit 1: 6 passed, 1 failed** |
| local `typecheck` and `lint` on the content of `6841c6bb` | exit 0, exit 0 |
| remote `run --rm test` (full suite) | **not run** |

The remote full suite waits for a passing story 3, so nothing yet shows that the rest of the suite passes on these commits.

All acceptance greps of Task 2 hold.

## Threat Flags

None: tests only.

## Self-Check: PASSED

The five files and the six test commits exist. QUAL-13 is not met, and the plan is halted.
