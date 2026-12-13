---
phase: 25-police-legal-status-bounty-and-rating
plan: 10
subsystem: simulation
tags: [priority-ai, police, hunter, escort, legal-status, replay, fidelity]

requires:
  - phase: 25-03
    provides: "mayBeMarkedAsOffender and markOffender, and the player's fines mark"
  - phase: 25-04
    provides: "the police, hunter and defence fixtures"
  - phase: 25-07
    provides: "the law conditions, configurations and behaviours, the tree constants and ShipControl.setPrimaryRole"
  - phase: 25-09
    provides: "the police responses"
provides:
  - "LAW_TREE_IDS: police, police-station-patrol, police-witchpoint-patrol, hunter and defense-ship, with lists and starts"
  - "policeTreeFor(primaryRole): the tree of a police ship"
  - "leaderRole as a tree constant, written by configurationAppointGroupLeader"
  - "The escort capacity of a police or hunter leader, and the legal status an offender's escort takes on"
  - "law-patrol.scenario.test.ts: a police patrol and a hunter in a stepped world"
affects: [25-11, 25-13, 25-15]

actuals:
  tokens: 72500 # chars/4 over the realized diff (290,065 bytes, with long table rows of FIDELITY.md and PROJECT.md), this SUMMARY not included
  tasks: 3
  commits: 6 # git rev-list --count cb35c07a..cb2c45b3 (the SUMMARY commit follows)
plan_head_before: cb35c07a2daedb735b578ec957ed4f37f2b4f805
plan_head_after: cb2c45b3e5c30541e9eaf6df870fd3a97783adda

tech-stack:
  added: []
  patterns:
    - "A cut entry keeps its place in a tree with an always-false condition, because the recorded walk paths hold its index"
    - "The timeline replay applies the script's own writes (status, role, escort) to a mutable copy of the fixture"

key-files:
  created:
    - tests/sim/ai/scenarios/law-patrol.scenario.test.ts
    - tests/guards/patrol-wingmen-tripwire.test.ts
    - .planning/todos/pending/2026-12-09-patrol-wingmen-in-two-groups.md
  modified:
    - src/sim/ai/priority/trees.ts
    - src/sim/ai/priority/flags.ts
    - src/sim/ai/priority/odometer.ts
    - src/sim/ai/priority/conditions-law.ts
    - src/sim/ai/priority/configurations-pirate.ts
    - src/sim/world/requests.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/trees.replay.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "The police scan for escape capsules is a recorded cut (E-368), not a missing entry: the condition is always false and the entry stays in the list"
  - "The defence-ship constants stay unconditional: every ship of ours that can fly this tree is CLASS_POLICE"
  - "A ship already in the escort group shares the mother's status too, because acceptAsEscort: answers YES for it"
  - "Open: in Oolite a patrol's wingman is in two groups and counts twice in the odds, here once; to decide before 25-15"

patterns-established:
  - "The leader-role guard reads the role from the recorded fixtures, so a tree whose script sets one cannot miss it"

requirements-completed: [AI-04, AI-05]

coverage:
  - id: D1
    description: "The five law trees replay every police, hunter and defence fixture whole, with only the explained residuals"
    requirement: AI-04
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/trees.replay.test.ts#every fixture of the replayed families replays whole"
        status: pass
    human_judgment: false
  - id: D2
    description: "A police group without a leader appoints one and gives it the patrol's role"
    requirement: AI-04
    verification:
      - kind: unit
        ref: "tests/guards/leader-role-tripwire.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "A patrol in a stepped world forms up, fines small offenders and the player, attacks a fugitive, and flies its waypoints for ten minutes"
    requirement: AI-04
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/law-patrol.scenario.test.ts#a police patrol in a stepped world (AI-04)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A lone hunter attacks a fugitive and leaves an offender at half the threshold alone"
    requirement: AI-05
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/law-patrol.scenario.test.ts#a lone hunter in a stepped world (AI-05)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Police and hunter leaders take 16 escorts, and a clean escort of an offender gets an odd status from 1 to 15 by one combat draw"
    verification:
      - kind: unit
        ref: "tests/sim/world/requests.test.ts#offerToEscort"
        status: pass
    human_judgment: false

duration: 61min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 10: Law Trees Summary

**The police, bounty-hunter and defence-ship scripts of Oolite fly as five priority trees that replay all 50 recorded law fixtures, and a police leader now takes wingmen in a stepped world.**

No ship of the running game flies these trees yet. Plan 25-15 gives them to the populated ships. One point needs a decision before that: see "Open Question".

## Performance

- **Duration:** about 61 min (2026-12-09T02:54Z to 03:55Z)
- **Tasks:** 3 of 3
- **Files:** 25 changed

## Task Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1. Police trees, leader role (tracer) | `51779303` | `0d37cd75` |
| 2. Hunter and defence-ship trees | `5e9c5248` | `b3825e68` |
| 3. Wingmen, shared status, scenario | `676d7dc5` | `cb2c45b3` |

## TDD Evidence

Every RED commit typechecks.

| RED commit | Result | What failed |
|------------|--------|-------------|
| `51779303` | 82 failed, 1158 passed, 2 skipped | The police replays (the draws at tick 0), the leader role, the odometer list, the capsule cut. One failure is an error and not an assertion: `conditionScannerContainsEscapePods is not registered` |
| `5e9c5248` | 53 failed, 1259 passed | The hunter and defence replays, the odometer list, the behaviour of both trees |
| `676d7dc5` | 8 failed, 50 passed | Capacity, shared status, the patrol that forms up. The hunter and empty-scanner scenarios already passed, because the trees of Task 2 suffice for them |

Two tests of Task 2 were wrong in their RED commit and were corrected in GREEN. The replay world did not give a recorded pod its commodity. The odds test needs the hunter's target set first, because a one-off replay does not apply a target write.

## Residuals

All are the same kind. `configurationEscortGroupLeader` offers the ship to its leader (`oolite-priorityai.js:4784`). Oolite runs the leader's `shipAcceptedEscort` handler inside the offer (`ShipEntity.m:11971`), and Wegolite queues it until the end of the think (D-16).

| Fixture | Tick | From, to |
|---------|------|----------|
| police/wingman-accepted | 61 | 2 to 1 |
| police/lost-leader | 61 | 3 to 2 |
| police/lost-escort-leader | 61 | 2 to 1, and 3 to 1 |
| police/lost-escort-leader | 3662 | 2 to 3 |

The hunter and defence fixtures have none. `patrolReportIn` is not compared: it is a recorded cut (E-328).

## Pins

No twin hash, golden or recorded fixture changed. `tick-parity.test.ts`, `combat.spec.ts` and `traffic.spec.ts` are untouched. The reason: the escort script offers a clean ship only to a clean mother (`oolite-priorityai.js:2388-2400`), so the populated world never takes the new draw. The manifest was written by `ai-reach.ts`.

## Open Question: a Patrol's Wingman Is in Two Groups

**To decide before plan 25-15.** In Oolite a patrol is added as one group, and its leader's escort group is another. `acceptAsEscort:` moves the wingman to the escort group and then adds it to the patrol's group again (`ShipEntity.m:11959-11963`). `oddsAssessment` adds both groups (`oolite-priorityai.js:1094-1131`), so a leader with three equal wingmen counts 7 times one ship's threat. Wegolite has one group per ship and counts 4. Our police would flee and refuse fights earlier than Oolite's.

I read this in the source and did not measure it in a running Oolite. A port needs a change of the group model, with the snapshot and the world hash, so I did not make it here. The todo `2026-12-09-patrol-wingmen-in-two-groups.md` has both options and recommends the port. `tests/guards/patrol-wingmen-tripwire.test.ts` fails as soon as a populated police ship flies a tree, so plan 25-15 will meet it. FIDELITY E-301, point 3, records the state.

## The Defence-Ship Constants

`oolite-defenseShipAI.js:35-40` sets its friendly roles and two flags only for a `CLASS_POLICE` ship. No ship of ours can differ:

- A station launches the roles `police` and `interceptor` (`StationEntity.m:1338-1342`, `:1389-1392`). Both hulls, `viper` and `viper-interceptor`, are `CLASS_POLICE` in `ships-npc.json`.
- No station of the content names a `defense_ship` or a `defense_ship_role`.
- The other user is a rock hermit's `hermit-ship` (`:1394-1395`, `:1422-1424`), a `CLASS_NEUTRAL` hull. There is no rock hermit yet. It will need a tree id of its own.

The comment in `flags.ts` says so.

## Deviations from Plan

### Entries kept instead of left out

The plan leaves out an entry whose condition is a recorded cut. I kept the capsule entry of the police list and the nova entry of the hunter list, each with a condition that is always false. The recorded walk paths hold the index of each entry, and the trees of Phase 23.1 already do it this way (`conditionInNovaSpace`). The behaviour is the same.

### Additions the plan does not name

- **The escort count is written.** Oolite stores 16 in `_maxEscortCount` at the first offer (`ShipEntity.m:11952`), so the port writes it to the mother's AI component.
- **A member shares the status too.** `acceptAsEscort:` answers YES for a ship already in the group (`:11946-11947`), and `suggestEscortTo:` goes on to the copy. The old text said "no write" for this case.
- **The two-group todo and its tripwire** (above).

### Files outside the plan's list

`conditions-law.ts`, `law.replay.test.ts`, `eval-replay.ts`, `ai-reach.test.ts`, `PROJECT.md`, `patrol-wingmen-tripwire.test.ts` and the new todo.

### Files of the plan's list without a change

`tick-parity.test.ts`, `combat.spec.ts` and `traffic.spec.ts`, because no pin moved.

## FIDELITY Rows

| Row | Change |
|-----|--------|
| E-368 | New: the police scan for escape capsules is a cut, because no ship leaves a capsule (AI-10) |
| E-326 | From a recorded cut to the port, faithful |
| E-301 | The source line of `offerEscort` corrected; point 3 names the two groups of a wingman |

The Key Decisions row "Priority AI recorded cuts and divergences of the trader and escort reach" names E-368 and the closed E-326.

## Checks

| Check | Commit or tree | Result |
|-------|----------------|--------|
| Task 1 verify, again after the commit (tracer gate) | `0d37cd75` | 72 files, 1773 tests passed |
| `vitest run tests/sim/ai/priority tests/sim/npc/odometer.test.ts tests/guards tools/ai-harness tests/oracles/ai` | content of `b3825e68` | 78 files passed, 1 skipped; 2552 tests passed, 170 skipped |
| `vitest run tests/sim/world/requests.test.ts tests/sim/ai tests/guards` | content of `cb2c45b3`, before the last wording fix in FIDELITY.md | 83 files, 2027 tests passed |
| `docker compose run --rm typecheck` | content of `cb2c45b3`, before the same fix | clean |
| `docker compose run --rm lint` | content of `cb2c45b3`, before the same fix | clean; FIDELITY.md was formatted again after it |
| FIDELITY contract with the pinned Oolite tree | content of `cb2c45b3` | 24 of 24 |
| Full unit suite on the remote | `cb2c45b3` | exit 0; 476 files passed, 1 skipped; 15878 tests passed, 173 skipped |
| `npm run test:acceptance` on the remote | `cb2c45b3` | exit 0; 21 of 21 |

Not run: `verify`, `verify-full`, the browser specs (no pin moved and no browser-facing file changed) and `test:acceptance:collisions` (no collision or avoidance code changed).

Acceptance greps:

| Pattern | File | Count | Needed |
|---------|------|-------|--------|
| `police-witchpoint-patrol` | trees.ts | 7 (at `0d37cd75`) | 3 |
| `setPrimaryRole` | configurations-pirate.ts | 1 | 1 |
| `defense-ship` | trees.ts | 5 | 3 |
| `"hunter"` | trees.ts | 3 | 2 |
| `Phase 25` | requests.ts | 0 | 0 |
| `mayBeMarkedAsOffender` | requests.ts | 3 | 1 |
| `stepSim` | law-patrol.scenario.test.ts | 1 | 1 |

The only `stepSim` match is in the header comment. The scenario steps through `aiWorldTwin`, whose `step` calls `stepSim`.

The todo `2026-12-06-group-leader-role-parameter.md` is in `completed/` and gone from `pending/`.

## Threat Register

- **T-25-25:** all law fixtures replay whole, and two patrols fly ten simulated minutes with an empty scanner, at least 5 km in each minute, without an `aiFaulted` event.
- **T-25-26:** `priority-ai-unspawned.test.ts` and `src/sim/world/population/` are unchanged, and `treeOfAiFile` still answers null for the police and hunter scripts.

No new surface outside the register.

## Known Stubs

None.

## For Later Plans

- **25-11:** the scenario sets every legal status by hand, because nothing broadcasts an offence yet.
- **25-13:** the manifest's `deferred-25` list holds only the station's reach now, and `ai-reachability.test.ts` requires the owner "plan 25-13" for each entry.
- **25-15:** decide the two-group question first. A leader with the role `police-witchpoint-patrol` or `police-station-patrol` takes no wingmen until its planned ship has an escort count of 16, which that plan restores.
- **Rock hermits** (todo `2026-12-04-asteroids-mining-and-rock-hermits.md`): a `hermit-ship` needs its own defence tree id, without the police constants.

## Self-Check: PASSED

- The three created files exist, and the six commits are ancestors of HEAD.
- The one deleted path is the moved todo.
- STATE.md, ROADMAP.md and REQUIREMENTS.md are unchanged.
