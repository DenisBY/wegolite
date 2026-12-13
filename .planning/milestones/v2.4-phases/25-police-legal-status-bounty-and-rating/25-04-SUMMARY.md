---
phase: 25-police-legal-status-bounty-and-rating
plan: 04
subsystem: testing
tags: [ai-harness, oracle, police, bounty-hunter, defence-ship, legal-status, manifest]

requires:
  - phase: 23
    provides: "the AI harness, its schema, the reach walker and the 66 recorded fixtures"
  - phase: 25-02
    provides: "outcome NEAREST: a converted bounty is Math.floor(x + 0.5)"
provides:
  - "50 fixtures recorded from Oolite's own scripts: 29 police, 13 hunter, 8 defence"
  - "Harness roles police, hunter and defence; the hash of the station script is pinned for plan 25-06"
  - "Manifest status deferred-25 with an owner plan, and the reach of nine role files"
  - "Host model of setBounty, the bounty setter, the fines mark, lights, role writes, station groups, owner and commodity"
affects: [25-06, 25-07, 25-09, 25-10, 25-12]

actuals:
  tokens: 1749000 # chars/4 over the realized diff (6,996,182 chars): about 45,200 code and tests, the rest recorded fixture JSON and the manifest
  tasks: 3
  commits: 4 # git rev-list --count 145c6922..3c06aab5 (the SUMMARY commit follows)
plan_head_before: 145c6922514684fd62be9a5614f6f38d831bae42
plan_head_after: 3c06aab5093d073531e898c06975597158e8a34e

tech-stack:
  added: []
  patterns:
    - "A manifest entry that only law roles reach is deferred-25 and names the plan that ports it; a non-law role on the entry makes the status an error"
    - "A station in a group is its leader and first ship; every other shape is refused when the host is made"

key-files:
  created:
    - tests/oracles/ai/fixtures/police/
    - tests/oracles/ai/fixtures/hunter/
    - tests/oracles/ai/fixtures/defence/
  modified:
    - tests/oracles/ai/schema.ts
    - tests/oracles/ai/ai.self.test.ts
    - tests/oracles/ai/new-fixtures.self.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tools/ai-harness/ai-host.ts
    - tools/ai-harness/ai-record.ts
    - tools/ai-harness/ai-record.test.ts
    - tools/ai-harness/ai-reach.ts
    - tools/ai-harness/ai-reach.test.ts
    - tools/ai-harness/load.ts
    - tests/guards/ai-reachability.test.ts
    - tests/sim/ai/priority/trees.replay.test.ts

key-decisions:
  - "ship.owner and ship.commodity are optional facts; a read without the fact is a miss, never a default"
  - "The station that leads a group stays passive: its script answers two intership keys only, until plan 25-06"
  - "The reach walker ends a function at its closing brace, so allied (:601-658) has its own manifest entry"

patterns-established:
  - "Law scenarios use lawWorld, police, hunter, defence, outlaw and playerShip of ai-record.ts"

requirements-completed: [AI-04, AI-05]

coverage:
  - id: D1
    description: "Police traces recorded from Oolite's script, each read by a self-test"
    requirement: AI-04
    verification:
      - kind: unit
        ref: "tests/oracles/ai/new-fixtures.self.test.ts#police describes"
        status: pass
    human_judgment: false
  - id: D2
    description: "Hunter traces, including a bounty of exactly half the fine threshold (not hunted) and one above it (hunted)"
    requirement: AI-04
    verification:
      - kind: unit
        ref: "tests/oracles/ai/new-fixtures.self.test.ts#the hunter fixtures (plan 25-04)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Defence-ship traces: repel with the station in the odds, the mothership's target, home station near, far and absent"
    requirement: AI-05
    verification:
      - kind: unit
        ref: "tests/oracles/ai/new-fixtures.self.test.ts#the defence-ship fixtures (plan 25-04)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every function the three scripts reach has a manifest entry, and a rerun from the pinned tree gives the committed fixtures and manifest byte for byte"
    verification:
      - kind: integration
        ref: "docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tools/ai-harness"
        status: pass
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts"
        status: pass
    human_judgment: false

duration: 60min
completed: 2026-12-08
status: complete
---

# Phase 25 Plan 04: Law Scripts in the AI Harness Summary

**Oolite's own police, bounty-hunter and defence-ship scripts run in the harness; 50 traces are committed, the 66 old fixtures changed only in their script list, and 24 functions wait as `deferred-25`.**

These are recordings. The simulation is unchanged (no file under `src/`): plans 25-07, 25-09 and 25-10 port the behaviour. AI-04 and AI-05 are listed above because the plan's frontmatter names them; this plan delivers only their evidence.

## Performance

- **Duration:** about 60 min
- **Started:** 2026-12-08T22:49:48Z
- **Completed:** 2026-12-08T23:50Z
- **Tasks:** 3 of 3
- **Files:** 128 changed, 116 of them recorded fixtures and one the manifest

## Task Commits

1. **Task 1: the first police trace** - `d4fcc895` (test), and `7bfbb1c4` (fix: a typecheck error in the relabel test, found by the tracer gate)
2. **Task 2: the police scenarios** - `947ee247` (test)
3. **Task 3: the hunter and defence-ship scenarios** - `3c06aab5` (test)

## Header Comparison

The 66 fixtures of the base commit against the recorded ones, after Task 3:

```
old fixtures: 66; missing now: 0; header script list changed: 66 (entries before, after: [(7, 11)]); differences outside header.scripts: 0
new fixtures: 50
```

The result was the same after Tasks 1 and 2. The four new entries are the hashes of the police, hunter, defence-ship and station scripts.

## Function to Fixture Map

Functions that only the law scripts reach. A listed fixture is read by a self-test.

| Function | Fixtures |
|----------|----------|
| `conditionScannerContainsFugitive` | police/fugitive, hunter/fugitive |
| `conditionScannerContainsSeriousOffender` | police/serious-offender-corporate (true), police/serious-offender-anarchy (false) |
| `conditionScannerContainsFineableOffender`, `behaviourFineCurrentTarget` | police/fine-offenders |
| `conditionScannerContainsHuntableOffender` | hunter/bounty-at-half-threshold (false), hunter/bounty-above-half-threshold, hunter/huntable-good-odds, hunter/huntable-bad-odds |
| `conditionScannerContainsSuspiciousShip`, `conditionCoinFlip`, `configurationSetDestinationToScannedTarget` | police/suspicious-ship |
| `conditionScannerContainsEscapePods` | false only, for example police/empty-scanner |
| `conditionGroupLeaderIsStation` | police/station-patrol |
| `conditionHasReceivedDistressCall`, `behaviourRespondToDistressCall` | police/distress-near, -far, -swapped; hunter/distress |
| `conditionMothershipIsAttackingHostileTarget` | defence/mothership-attacking (true), defence/mothership-attacking-fleeing (false) |
| `homeStation` | defence/home-dock (owner set, the same station as the group's), defence/home-approach (no owner, through the group), defence/no-home-station (null) |
| `conditionHomeStationNearby`, `configurationSetHomeStationForDocking` | defence/home-dock |
| `conditionHomeStationExists`, `configurationSetDestinationToHomeStation` | defence/home-approach |
| `behaviourCommenceAttackOnCurrentTarget` | police/fugitive, police/offence-npc, hunter/fugitive, hunter/huntable-good-odds |
| `configurationEscortGroupLeader` | police/wingman-accepted, police/wingman-refused |
| `configurationLightsOn`, `configurationLightsOff` | police/lights |
| `waypointsWitchpointPatrol` | police/witchpoint-patrol |
| `templateLeadHuntingMission` | hunter/lead-mission-lone, hunter/lead-mission-leader |

Already ported functions with a new case:

- `configurationAppointGroupLeader` with a leader role: police/lost-leader, police/lost-escort-leader. Without one it writes no role: hunter/lost-leader.
- The scan order of two equal offenders (AI-04): police/equal-offenders.
- Nothing on the scanner (AI-04): police/empty-scanner, hunter/empty-scanner.

`homeStation`, `templateLeadHuntingMission` and `waypointsWitchpointPatrol` have no `eval` entry of their own, because the recorder wraps only conditions, configurations, behaviours and responses. Their evidence is the result of the functions that call them: the home-station conditions and configurations, the recorded walk, and the waypoint parameters.

## Manifest

Functions by role: trader 124, escort 105, pirate 131, pirateFighter 120, pirateFreighter 139, pirateInterceptor 122, police 128, hunter 122, defence 95; union 210. Draw sites: 26 of 36 reachable, and `OPEN_DRAW_SITES` is empty.

| Status | Functions | Draw sites | Engine calls |
|--------|----------:|-----------:|-------------:|
| port | 166 | 25 | 25 |
| deferred-25 | 24 | 1 (`:2564`) | 1 (`markTargetForFines`) |
| cut | 19 | - | 4 |
| unreached | 1 | - | 1 (`patrolReportIn`) |

Every `deferred-25` entry names plan 25-07, except `conditionScannerContainsEscapePods` (plan 25-10).

### Comparison with the Q6 table

The 24 deferred functions are exactly the police, hunter and defence rows of the table in 25-RESEARCH.md, with the same roles. The other rows:

- `configurationAppointGroupLeader`: in the table as "extend". Its manifest status stays `port`, because the function is already ported; only the write of the leader role is missing.
- `allied`: "manifest entry only" in the table. It now has its entry, with status `port`.
- The station's functions are not in the reach list. The station role comes with plan 25-06.

## What the Schema and the Host Accept and Refuse

**Accepted**

- Roles `police`, `hunter`, `defence`; the manifest status `deferred-25` with an owner `plan 25-NN`, on an entry that only these roles reach.
- `ship.setBounty(value, reason)` on any ship, for a value of 0 or more and a string reason. The value is stored as the nearest integer, halves up.
- The `bounty` setter: a negative value is stored as 0, and a police ship keeps its value unless 0 is written.
- `markedForFines` as a fact or a change; `markTargetForFines()` returns a boolean.
- Writes to `lightsActive`, and to `primaryRole` of an NPC ship.
- `player.bounty` when there is a player ship. A broadcast near the player sets `messageTime` to 6 s.
- `StationFacts.group` and `StationFacts.engine.threatAssessment`; a station that is the leader and the first ship of its group.
- `patrolReportIn(station)`; 16 escorts for a leader with the primary role `police` or `hunter` and a `maxEscorts` of 0.
- `ship.owner`: a ship or station id, or null for a ship that owns itself. An accepted `offerToEscort` sets it to the mother, a refused one to null (`ShipEntityAI.m:641-675`).
- `ship.commodity`: a string, or null for an empty pod.

**Refused, or a miss that fails the fixture**

- `setBounty` without a string reason, or with a negative or non-finite value.
- `markTargetForFines` on a station or a Thargoid.
- A `primaryRole` write to the player or a station, or one that is not a string.
- `player.bounty` without a player ship.
- `ship.owner` and `ship.commodity` without the fact.
- A station in a group where it is not the leader, not the first ship or not in the list; a second station in the group; station facts that name no group, another group or a missing one.
- Every member of a passive station's `AIScript` except `oolite_intership.oolite_player_role` (`player-unknown`) and `oolite_intership.cargodemandpaid` (undefined), and every write to it. `oolite_priorityai` is therefore a miss.
- `station.group` and `station.threatAssessment` without a fact, `station.checkScanner`, and fact changes of a station.
- `offerToEscort` to a mother with a legal status (unchanged: the engine draws there).
- `deferred-25` on an entry that another role reaches, or without an owner.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The reach walker read `allied` as a part of the constructor**
- **Found during:** Task 1
- **Fix:** a function ends at its closing brace. The constructor is now 38-590 and `allied` has its own entry, so each old per-role count and the union rose by one.
- **Files:** tools/ai-harness/ai-reach.ts, manifest.json, ai.self.test.ts
- **Commit:** `d4fcc895`

**2. [Rule 1 - Bug] A lint fix broke the typecheck of `ai-reach.test.ts`**
- **Found during:** the tracer gate after Task 1
- **Commit:** `7bfbb1c4`

**3. [Rule 3 - Blocking] The station leader's `cargodemandpaid` was a miss**
- **Found during:** Task 3, in defence/repel
- **Issue:** `conditionLosingCombat` asks the group's leader for it (`:1638`).
- **Fix:** the passive station answers undefined. The only write is in `behaviourPayOffPirates` (`:3460`), which only the two trader scripts use, so a station never has the key.
- **Commit:** `3c06aab5`

### Differences from the plan's text

- **`deferred-25` count.** Task 1 expects at least 20 lines in the manifest. After Task 1 there were 18 (16 functions, one draw site, one engine call), which is the police column of Q6. After Task 3 there are 26. Nothing was added to reach the number earlier.
- **`OPEN_DRAW_SITES` was empty from Task 1 on**, because the first police fixture draws the only new site (`:2564`).
- **More scenarios than the plan lists.** Police: distress-swapped, station-patrol-separated, patrol-over, lost-escort-leader, group-separated, losing-combat. Hunter: offence-ignored, lost-leader. Defence: repel-without-station, mothership-attacking-fleeing, attacked.
- **`patrolReportIn` keeps the label `unreached`** although police/station-patrol records it twice. Plan 25-09 records the cut.
- **A file outside the plan's list:** tools/ai-harness/load.ts, one comment.

## Checks

| Check | Commit or tree | Result |
|-------|----------------|--------|
| `vitest run tests/oracles/ai tools/ai-harness tests/guards tests/sim/ai/priority` | content of `3c06aab5` | 76 files passed, 1 skipped; 2067 tests passed, 134 skipped (the reruns that need the pinned tree) |
| `vitest run tools/ai-harness` with the pinned tree | content of `3c06aab5` | 5 files, 213 tests passed, none skipped |
| `docker compose run --rm typecheck` | content of `3c06aab5` | clean |
| `docker compose run --rm lint` | content of `3c06aab5` | clean |
| Full unit suite on the remote | `3c06aab5` | exit 0; 466 files passed, 1 skipped; 15213 tests passed, 137 skipped |

Acceptance criteria of Task 3: `hunter/|defence/` in the self-test 36 (at least 12), law script names in the schema 7 (exactly 7), both fixture folders present.

Not run, because the plan does not ask for them: `verify`, `verify-full`, the acceptance run.

## For Later Plans

- **25-06:** the station script's hash is in every header already, so adding the role changes no old header. The passive station must become a running one; `checkStationGroup` in ai-host.ts holds the accepted group shape.
- **25-07:** 23 functions, the draw site `:2564` and `markTargetForFines` are labelled for it. `homeStation` reads the owner before the group. In defence/home-dock the owner is also the group's station, so a port that ignores the owner passes every replay: the owner branch needs a unit test of its own.
- **25-09:** the marks are `call` entries (`setBounty`) and `set` entries (`bounty`) whose `ship` is the marked ship, not the one that marks. A replay must take the actor from the open evaluation.
- **25-10:** `ELSEWHERE` in trees.replay.test.ts names this plan for the police, hunter and defence families. Remove each family and its pinned key when its tree is replayed.
- `conditionScannerContainsEscapePods` is recorded only with false.
- hunter/salvage-after-kill moves the two pods in from 100 km at the kill, because the harness cannot create a ship during a run. Its killed ship has no crew in the facts, so the message is `oolite_killedUncrewedTarget`.

## Known Stubs

None.

## Next Phase Readiness

The three flying law scripts are recorded. Only the station's own script is open, for plan 25-06.

## Self-Check: PASSED

- The three fixture folders exist: 29, 13 and 8 files.
- The commits `d4fcc895`, `7bfbb1c4`, `947ee247` and `3c06aab5` are ancestors of HEAD.
- No file under `src/`, and neither STATE.md nor ROADMAP.md, changed since the base commit.
