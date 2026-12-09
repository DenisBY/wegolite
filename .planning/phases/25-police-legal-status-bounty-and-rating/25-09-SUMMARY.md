---
phase: 25-police-legal-status-bounty-and-rating
plan: 09
subsystem: simulation
tags: [priority-ai, police, legal-status, responses, replay, fidelity]

requires:
  - phase: 25-03
    provides: "ShipControl.markOffender and ShipControl.reduceOffence"
  - phase: 25-04
    provides: "the police, hunter and defence fixtures"
  - phase: 25-07
    provides: "TREE_CONSTANTS of the five law trees, and engineSideAt with the law's writes"
provides:
  - "standard_offenceCommittedNearby in full: swap, friendly fire, announcement at priority 4, mark 7, defence target"
  - "The police marks for a hit (15) and a distress call (8), and the reduction for a helper"
  - "SET_BUT_CUT_FLAGS: the flags a tree sets although their branch is cut, each with its FIDELITY row"
  - "Every recorded response of the police, hunter and defence fixtures replayed, with the legal statuses it wrote"
affects: [25-10, 25-11, 25-13, 26]

actuals:
  tokens: 58000 # chars/4 over the realized diff (233,099 bytes, much of it long table rows of FIDELITY.md and PROJECT.md), this SUMMARY not included
  tasks: 2
  commits: 4 # git rev-list --count 15383428..5160a6da (the SUMMARY commit follows)
plan_head_before: 15383428f2d12af1dd15dbd2ff0cfc7b6e8f0d47
plan_head_after: 5160a6da9d41f99925a57745d1731dce2d743026

tech-stack:
  added: []
  patterns:
    - "The reach tool relabels a committed engine call to cut through the list NOW_CUT, as NOW_PORTED does for port"

key-files:
  created: []
  modified:
    - src/sim/ai/priority/responses.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/oracles/ai/ai.self.test.ts
    - tests/guards/ai-reachability.test.ts
    - tests/sim/ai/priority/responses.replay.test.ts
    - tests/sim/ai/priority/responses.property.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - .planning/todos/pending/2026-12-08-station-patrol-replacement.md

key-decisions:
  - "The line attacker.bounty & 7 != 7 is ported as JS evaluates it: priority 4 always (E-366)"
  - "The patrolReportIn engine call stays cut with the owner Phase 26: no main station of the base game reads the report (E-328)"
  - "An offence whose attacker is gone is ignored, and one whose victim is gone still marks the attacker, without a swap"

patterns-established:
  - "A replay compares a legal status as marked ship, way of the write and resulting value, computed with the functions of src/sim/law/legal-status.ts"

requirements-completed: [LAW-01, AI-05]

coverage:
  - id: D1
    description: "Police who see an offence announce it at priority 4, mark the attacker with 7 and take it as a defence target"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/responses.replay.test.ts#standard_offenceCommittedNearby of the law scripts (:5123-5176)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A hit on a police ship, a helper and a distress call change the legal status as Oolite does"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/responses.replay.test.ts#the other responses of the law scripts"
        status: pass
    human_judgment: false
  - id: D3
    description: "No tree sets a cut flag, and each flag set although cut names an existing FIDELITY row"
    requirement: AI-05
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/responses.property.test.ts#the cut flags"
        status: pass
    human_judgment: false
  - id: D4
    description: "A ship that is no police and whose tree marks nobody writes no legal status"
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/responses.property.test.ts#the legal status (T-25-24)"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 09: Police Responses Summary

**Police ships now mark an offender they see (7), an attacker (15) and the aggressor of a distress call (8), and reduce the status of a helper by a fifth, equal to every recorded response of the law scripts.**

Nothing in the running game uses these branches yet. Plan 25-10 builds the law trees, and plan 25-11 adds the producer of `offenceCommittedNearby`. LAW-01 and AI-05 are listed above because the plan's frontmatter names them; this plan delivers the response bodies, not the visible behaviour.

## Performance

- **Duration:** about 30 min
- **Started:** 2026-12-09T02:23Z
- **Completed:** 2026-12-09T02:53Z
- **Tasks:** 2 of 2
- **Files:** 10 changed

## Task Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1: the offence handler (tracer) | `641892fe` | `de243697` |
| 2: attacked police, the helper, the distress mark, the patrol report | `9ab76e58` | `5160a6da` |

## TDD Evidence

Both RED commits typecheck, and the tests failed on their assertions.

| Task | RED | GREEN |
|------|-----|-------|
| 1 | 10 tests: 8 of the replay, 2 of the cut flags | all pass |
| 2 | 12 tests: 10 of the replay, 2 of the manifest labels of `patrolReportIn` | all pass |

- The tests of `standard_shipAchievedDesiredRange` passed before the GREEN commit of Task 2 as well. The waypoint was already cleared, and `oolite_patrolReportIn` has no text in any comms role at the pin, so nothing is sent in Oolite or here. No test can therefore tell whether the port makes that comms call.
- Task 1's GREEN commit changes one test of its RED commit. The case for a gone attacker expected an empty list where the defence targets are unset (`null`). It now also checks that the same event marks the attacker while it lives.

## FIDELITY Rows

| Row | Change |
|-----|--------|
| E-366 | New, faithful: `attacker.bounty & 7 != 7` always gives priority 4, and it must not be repaired |
| E-367 | New, faithful: the branch with 63 for the main station is out of reach in the standard response |
| E-320 | Amended: the police trees and the defence ship's tree set the self-destruct flag; it stays cut because there are no capsules (AI-10) |
| E-328 | Amended: what `patrolReportIn` writes and who reads it; the owner is Phase 26 (D-02) |
| E-324, E-327 | Only the cited line changed |

## Remaining `deferred-25` Entries

Unchanged from plan 25-07, read from the manifest after the last run of `ai-reach.ts`:

| Section | Owner | Entries |
|---------|-------|---------|
| functions | 25-10 | `conditionScannerContainsEscapePods` |
| functions | 25-13 | `behaviourStationLaunchDefenseShips`, `behaviourStationLaunchPatrol`, `behaviourStationLaunchSalvager`, `behaviourStationManageTraffic`, `behaviourStationRespondToDistressCall`, `conditionScannerContainsSalvage`, `configurationStationReduceAlertLevel`, `configurationStationValidateTarget`, `responsesAddStation`, and the eleven `responseComponent_station_*` |
| draw sites | 25-13 | `oolite-priorityai.js:5844:13`, `:5887:13` |
| engine calls | 25-13 | `decreaseAlertLevel`, `increaseAlertLevel`, `launchDefenseShip`, `launchPatrol`, `launchScavenger` |

## Deviations from Plan

No behaviour differs from the plan.

### A fact in the plan that does not hold

The plan asks the Phase 26 todo to say that the engine launches patrols too (`StationEntity.m:642-643`, `:849-852`). That launch stands inside `if (![self hasNewAI])` (`:825-827`), so it runs only for a station without a JS AI. The three main station templates of the base game all have `oolite-stationAI.js`. The patrol's report therefore changes nothing in the base game, and Phase 26 has only the script's launch to port. The todo, E-328 and the manifest say this. The cut and its owner are as planned.

### Files of the plan's list without a change

- `src/sim/ai/priority/flags.ts`: the constants of plan 25-07 are complete.
- `tests/sim/ai/priority/law.replay.test.ts`: the responses are replayed in `responses.replay.test.ts`, which has the event entry and the nested `shipTargetLost`.
- The manifest had no `deferred-25` label for the ported responses to move: `responseComponent_standard_offenceCommittedNearby` was already `port` (noted by plan 25-07).

### Files outside the plan's list

- `tests/oracles/ai/ai.self.test.ts`: it pinned the old label of `patrolReportIn`.
- `.planning/PROJECT.md`: the Key Decisions row that E-328 quotes named Phase 25 as the owner.

### Auto-fixed Issues

**1. [Rule 1 - Bug] The expected defence targets of the response replay missed an engine step**
- **Found during:** Task 2, the first RED run (`police/attacked`, tick 100: `[2]` replayed, `[3,2]` expected)
- **Issue:** when a response clears its target, Oolite's `noteLostTarget` also takes the lost ship out of the defence targets (`ShipEntity.m:8774-8781`). The port, the oracle host and `engineSideAt` do this. The expectation in this file applied only the recorded script calls. No earlier fixture cleared a target that was a defence target.
- **Fix:** `expectedDefense` applies the step. No recorded value changed.
- **File:** tests/sim/ai/priority/responses.replay.test.ts
- **Commit:** `9ab76e58`

## Checks

| Check | Commit or tree | Result |
|-------|----------------|--------|
| Task 1 verify command, again after the commit (tracer gate) | `de243697` | 4 files, 162 tests passed; typecheck clean; FIDELITY contract 24 of 24 |
| `vitest run tests/sim/ai tests/guards` | `5160a6da` | 80 files, 1827 tests passed |
| `docker compose run --rm lint` | `5160a6da` | clean |
| `docker compose run --rm typecheck` | `5160a6da` | clean |
| `vitest run tests/contract/fidelity.test.ts tools/ai-harness` with the pinned Oolite tree | `5160a6da` | 6 files, 282 tests passed |
| `vitest run` of the FIDELITY contract, `ai-reach.test.ts`, `tests/oracles/ai` and the response replay, with the pinned tree | content of `5160a6da` before lint fixes in one test and one comment | 5 files, 746 tests passed |
| Full unit suite on the remote | `5160a6da` | exit 0; 474 files passed, 1 skipped; 15717 tests passed, 173 skipped |

Lint was not run before the RED and GREEN commits of Task 1 and the RED commit of Task 2. It found three type-aware errors in the replay test, which `5160a6da` fixes.

Not run, because the plan does not ask for them: `verify`, `verify-full`, browser specs and the acceptance runs (no file under `src/sim/npc/`, `src/sim/world/` or `src/sim/combat/` changed).

No twin hash, golden or recorded fixture was changed. The manifest was written by `ai-reach.ts`.

Acceptance greps:

| Pattern | File | Count | Needed |
|---------|------|-------|--------|
| `SET_BUT_CUT_FLAGS` | responses.ts | 3 | 1 |
| `seenByPolice` | responses.ts | 1 | 1 |
| `7 != 7` | FIDELITY.md | 2 | 1 |
| `attackedPolice\|attackedInnocent\|reduceOffence` | responses.ts | 3 | 3 |
| `patrolReportIn` | the Phase 26 todo | 1 | 1 |
| `last_patrol_report_time` | FIDELITY.md | 1 | 1 |

## Threat Register

- **T-25-23:** a gone attacker ends the offence response, and a gone victim prevents only the swap. The totality property now also runs the law trees, with a police ship as the actor.
- **T-25-24:** a property over every response shows that a ship that is no police and whose tree marks nobody writes no status. The helper's reduction asks only the police scan class, as the script does, and no flag.

No new surface outside the register.

## Known Stubs

None. The two cut branches are recorded in `SET_BUT_CUT_FLAGS` (E-320, E-328).

## For Later Plans

- **25-10:** `recordedCrossShipOf` in the timeline replay still does not translate the oracle's `setBounty` and `bounty` entries. The response replay compares the marks itself (`recordedMarks`, `replayedMarks`), so this plan did not need it; the timeline of the law trees will.
- **25-11:** `offenceCommittedNearby` still has no producer. The manifest says `none`, and `tests/guards/ai-reachability.test.ts` fails when one lands without its label.
- **25-13:** the mark of 63 for an attack on the main station is in neither the standard response (E-367) nor this module.
- **Phase 26:** see the todo `2026-12-08-station-patrol-replacement.md`: only the script's patrol launch is to be ported.

## Self-Check: PASSED

- The ten modified files exist, and no file was created or deleted besides this SUMMARY.
- The four commits are ancestors of HEAD.
- STATE.md, ROADMAP.md and REQUIREMENTS.md are unchanged.
