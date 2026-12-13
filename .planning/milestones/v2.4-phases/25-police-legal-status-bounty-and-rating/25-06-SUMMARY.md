---
phase: 25-police-legal-status-bounty-and-rating
plan: 06
subsystem: testing
tags: [ai-harness, oracle, station, alert-level, distress, manifest]

requires:
  - phase: 25-04
    provides: "the law roles in the harness, the station's group and the pinned hash of the station script"
provides:
  - "36 fixtures recorded from Oolite's own oolite-stationAI.js (tests/oracles/ai/fixtures/station/)"
  - "Harness role station: a station whose facts name a script runs it"
  - "Trace entry stationState: raw alert level, target, defence targets and next wake after each entry into the station's script"
  - "Answers: ORDER DOES NOT MATTER for the defence targets, and the station does not excuse the player's fire"
affects: [25-07, 25-12, 25-13]

actuals:
  tokens: 209700 # chars/4 over the realized diff (838,654 chars), recorded fixture JSON and the manifest included
  tasks: 2
  commits: 2 # git rev-list --count 1a1b501d..e9f44636 (the SUMMARY commit follows)
plan_head_before: 1a1b501d735b410ebe1fdcf5dfd93ed06614644d
plan_head_after: e9f4463631b4260796d8142d517affc451475a14

tech-stack:
  added: []
  patterns:
    - "A scripted station is an optional nested fact, so the committed fixtures of the other families keep their bytes"
    - "An unmodelled read or write of a scripted station is a miss, which refuses the fixture"

key-files:
  created:
    - tests/oracles/ai/fixtures/station/
  modified:
    - tests/oracles/ai/schema.ts
    - tests/oracles/ai/ai.self.test.ts
    - tests/oracles/ai/new-fixtures.self.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/sim/ai/priority/trees.replay.test.ts
    - tools/ai-harness/ai-host.ts
    - tools/ai-harness/ai-record.ts
    - tools/ai-harness/ai-record.test.ts
    - tools/ai-harness/ai-reach.ts
    - tools/ai-harness/ai-reach.test.ts

key-decisions:
  - "The station's state is recorded as its own trace entry, because the alert calls return nothing and no other entry shows the raw level"
  - "A launch answer is the fact launched or refused; no ship appears in the harness"
  - "What only the station's script reaches is deferred-25 with the owner plan 25-13"

patterns-established:
  - "Station scenarios use stationWorld of ai-record.ts and inject their events after the first evaluation (tick 61)"

requirements-completed: [AI-05]

coverage:
  - id: D1
    description: "Oolite's station script runs as an actor; each of the 36 traces is read by a self-test that names its branch"
    requirement: AI-05
    verification:
      - kind: unit
        ref: "tests/oracles/ai/new-fixtures.self.test.ts#the station fixtures (plan 25-06)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The raw alert level and the computed condition are kept apart in the host"
    requirement: AI-05
    verification:
      - kind: unit
        ref: "tools/ai-harness/ai-record.test.ts#ai-host: a station that runs its script (plan 25-06)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A rerun from the pinned tree gives every committed fixture and the manifest byte for byte"
    verification:
      - kind: integration
        ref: "docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tools/ai-harness"
        status: pass
    human_judgment: false

duration: 60min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 06: Station Script in the AI Harness Summary

**Oolite's own station script runs in the harness as an actor; 36 traces are committed, no other fixture changed, and the two open questions of the research have recorded answers.**

These are recordings. The simulation is unchanged (no file under `src/`): plan 25-13 writes the responder. AI-05 is listed above because the plan's frontmatter names it; this plan delivers only its evidence. AI-05 is unclassified in the edge probe, so it stays flagged for the verifier.

`tests/oracles/ai/fixtures/station/` holds **36 files**. The replay of 25-13 asserts this number.

## Performance

- **Duration:** about 60 min, of which about 30 min waiting for the shared remote machine and its run
- **Started:** about 2026-12-08T23:59Z
- **Tasks:** 2 of 2
- **Files:** 46 changed, 36 of them recorded fixtures and one the manifest

## Task Commits

1. **Task 1: the first station trace** - `14f52807` (test). The tracer gate (the task's verify command, run again on the commit) passed.
2. **Task 2: the station scenarios** - `e9f44636` (test)

## The Order Question

**ORDER DOES NOT MATTER.** The station never picks a target from its defence targets. `marks` may stay in ascending order in 25-12.

Two pirates (#3 and #4) hit a trader; the first becomes the target, the second only a defence target; the first dies and the engine's `shipTargetLost` arrives. The `stationState` entries of both id orders, from the loss on:

```
two-offenders-low-first  (#3 was the target)
  tick 300  alertLevel 3  target null  defenseTargets [4]
  tick 373  alertLevel 2  target null  defenseTargets [4]
  tick 974  alertLevel 1  target null  defenseTargets [4]
two-offenders-high-first (#4 was the target)
  tick 300  alertLevel 3  target null  defenseTargets [3]
  tick 373  alertLevel 2  target null  defenseTargets [3]
  tick 974  alertLevel 1  target null  defenseTargets [3]
```

The source agrees. `noteLostTarget` (`ShipEntity.m:8774-8797`) only drops the target. The station's script reads `defenseTargets` in one place, as `indexOf(whom) < 0` (`oolite-priorityai.js:5862`). Three functions of the library walk the defence targets of a group's leader (`:1700`, `:1752`, `:4068`), and by the manifest only the escort script reaches them: no police, hunter or defence ship does. The harness lists the set in the order of the additions for the script and by ascending id in the trace, so the traces show the missing choice; that the set has no order is a fact of the source (`OOWeakSet`).

## The Friendly-Fire Assumption

**It holds: the station did not excuse the player's hit or offence.** No branch for it needs a port in 25-13.

- station/attacked-player-unaimed is the case that favours the player most: the alert is yellow, the player is clean as the station is, and aims at nothing. The hit counts: red, defence target, target, and no `oolite_friendlyFire` message.
- station/offence-player shows the same for the offence handler.
- In the real order the engine marks the player with 64 before the script hears of a hit, so the legal statuses differ and `ignorePlayerFriendlyFire` (`:988-1028`) does not even ask for the role.

The limit of the answer: the player's role is `player-unknown` in the harness, which is in none of the station's four friendly categories. Oolite can give a player another role through its role weights (`PlayerEntity.m:4522-4536`), for example `trader`, which is in `oolite-trader`. Such a role is not recorded.

## The Fixtures of the Other Families

`git status --porcelain` after the re-record of Task 1 (`ai-record.ts --all` and `ai-reach.ts`), before its commit:

```
 M tests/oracles/ai/ai.self.test.ts
 M tests/oracles/ai/fixtures/manifest.json
 M tests/oracles/ai/new-fixtures.self.test.ts
 M tests/oracles/ai/schema.ts
 M tests/sim/ai/priority/trees.replay.test.ts
 M tools/ai-harness/ai-host.ts
 M tools/ai-harness/ai-reach.test.ts
 M tools/ai-harness/ai-reach.ts
 M tools/ai-harness/ai-record.test.ts
 M tools/ai-harness/ai-record.ts
?? tests/oracles/ai/fixtures/station/
```

After the re-record of Task 2 it listed `tools/ai-harness/ai-record.ts` and the 35 new files of `fixtures/station/`, nothing else. The manifest was the same as after Task 1.

## The Station Traces

Every event comes at tick 120 unless noted, after the first evaluation at tick 61. Levels are the raw alert: 1 green, 2 yellow, 3 red.

| Fixture | What it shows |
|---------|---------------|
| offence-player | clean player marked 7; 1 to 3; target; a defence ship 0.6 s later and again after 5 s |
| offence-at-red | second offender marked 23 and a defence target; the target stays |
| offence-beyond-scanner | ignored |
| offence-swapped | both clean: the fighting pirate that was hit is marked |
| offence-npc-friendly-fire | the pirate becomes a defence target without a mark; no alert, no new wake |
| offence-by-police | a police ship is marked 7 and attacked |
| attacked-by-player | 1 to 3, target, reconsider |
| attacked-again | two more hits of the known attacker: nothing changes, no draw |
| attacked-accident-ignored, attacked-accident-taken | draw 0.11 and 0.09 at `:5844` |
| attacked-by-ally | a police ship's stray shot is ignored before the draw |
| switch-kept, switch-taken | red, draw 0.21 and 0.19 at `:5887` |
| switch-fleeing | red, the target runs away: switched without a draw |
| attacked-player-unaimed | the friendly-fire test above |
| old-target-offence | green with an old target: stops at yellow, offender becomes the target, no draw |
| old-target-hit-kept, old-target-hit-switched | green with an old target: stops at yellow; draw 0.21 and 0.19 at `:5887` |
| distress | yellow and a launch at tick 193, again at 2594, green at 4995 with the target still set |
| distress-then-offence, distress-then-hit | event at tick 600: stays yellow, the target changes, no fight entry; the next evaluation answers the call again and turns back to the first aggressor |
| distress-beyond-scanner | aggressor out of range: the caller is answered, no launch |
| distress-sender-beyond-scanner | caller out of range: the aggressor is marked, the call is dropped |
| distress-swapped | the caller has the higher bounty and becomes the target |
| distress-expired | a fight holds the call back for more than 30 s; it is dropped unanswered |
| distress-police-aggressor | ignored |
| help-request | target and defence target set, nothing reconsidered |
| stand-down-out-of-range | target dropped, also from the defence targets; yellow at 661, green at 794 (accuracy 0: 1.1 s) |
| stand-down-target-gone | yellow at 661, green at 1262 |
| stand-down-target-calm | the same ticks, the target kept |
| calm-empty | one scan, one draw, `launchPatrol`, 60 s |
| calm-foreign-patrol | a patrol outside the group: still `launchPatrol` |
| calm-own-patrol | a patrol in the group: the entry runs, no launch |
| calm-salvage | `launchScavenger` |
| two-offenders-low-first, two-offenders-high-first | the order question above |

Not evaluated in any station fixture:

- `behaviourStationManageTraffic` and `configurationStationReduceAlertLevel`. The patrol entry before them has no working condition; a self-test pins that the behaviour is never reached.
- The handlers for a missile, a fired missile and a cascade weapon, and those for comms, a hit on another ship and a kill. The last two only send messages, and the role `station` has no message templates, so the station is silent.
- The branch of the attacked handler below a quarter of the energy (`:5868-5876`). The scenarios keep the energy full.

## Manifest

The role `station` reaches 49 functions; the union is 230 (210 before) and 28 of 36 draw sites are reachable (26 before). No status of an existing entry changed.

| Status | Functions | Draw sites | Engine calls |
|--------|----------:|-----------:|-------------:|
| port | 166 | 25 | 25 |
| deferred-25 | 44 | 3 | 6 |
| cut | 19 | - | 4 |
| unreached | 1 | - | 1 |

Plan 25-13 owns 20 of the deferred functions, the draw sites `:5844` and `:5887`, and the calls `increaseAlertLevel`, `decreaseAlertLevel`, `launchDefenseShip`, `launchPatrol` and `launchScavenger`. The salvager and patrol functions are among them and wait for their cut.

## What the Schema and the Host Accept and Refuse

**Accepted**

- `StationFacts.script`: role, raw `alertLevel`, primary role, energy, maximum energy, accuracy, scanner range, equipment, defence targets and the launch answers.
- A scripted station as an actor with its own start, wakes, draws and injected events.
- `alertCondition` is the raw level. `hasHostileTarget` is a live target at yellow or red. Only the two alert calls ask the computed condition.
- A level change sends `alertConditionChanged`; the station's script has no handler for it.
- Defence targets of ships and stations: each ship once, at most 24, without ships that are gone.

**Refused, or a miss that fails the fixture**

- A scripted station without a group it leads, and a `hasHostileTarget` fact that its target and level do not give.
- A launch without an answer in the facts, and `launchDefenseShip` without a target.
- Every other read of a scripted station, and every write except the ones its script makes today.
- Fact changes of a station (unchanged from 25-04).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The reach tool took a call behind a one-line `if (...)` for one whose result is used**
- **Found during:** Task 1
- **Issue:** `if (this.ship.alertCondition == 1) this.ship.increaseAlertLevel();` (`:3805` and others) made the tool ask for a return type and stop.
- **Fix:** a closing parenthesis right before the call also marks a statement. No existing manifest entry changed its `resultUsed`.
- **Files:** tools/ai-harness/ai-reach.ts, ai-reach.test.ts
- **Commit:** `14f52807`

### Differences from the plan's text

- **A new trace entry, `stationState`.** The plan asks for the raw level of each evaluation; no existing entry shows it.
- **`addDefenseTarget` has one implementation for ships and stations**, with Oolite's cap of 24. The fixtures of the ships did not change.
- **"No launch" on the way down.** The three stand-down traces start with a fight, because the script has no handlers before its first evaluation. They have one `launchDefenseShip` at tick 61, before the target leaves at tick 120, and none after it. Their last evaluation is the patrol entry, which calls `launchPatrol`.
- **Four scenarios more than the plan lists:** attacked-by-ally, switch-fleeing, distress-sender-beyond-scanner and the split of the expired call from station/distress.
- **calm-empty has one trader 31 km away**, because the schema wants at least one ship.
- **tests/guards/ai-reachability.test.ts is in the plan's list and did not change.** It reads `AI_LAW_ROLES`, which now holds the station.

## Checks

| Check | Commit or tree | Result |
|-------|----------------|--------|
| Task 1 verify (oracle, harness, two guards, trees replay; typecheck) | `14f52807` | 9 files passed, 1 skipped; 774 tests passed, 135 skipped; typecheck clean |
| `vitest run tests/oracles/ai tools/ai-harness tests/guards tests/sim/ai/priority` | content of `e9f44636` | 76 files passed, 1 skipped; 2221 tests passed, 170 skipped (the reruns that need the pinned tree) |
| `vitest run tools/ai-harness` with the pinned tree | content of `e9f44636` | 5 files, 258 tests passed, none skipped |
| `docker compose run --rm typecheck` | content of `e9f44636` | clean |
| `docker compose run --rm lint` | content of `e9f44636` | clean |
| Full unit suite on the remote | `e9f44636` | exit 0 in 481 s; the kept log is the last 60 lines (the coverage table), so the test counts are not quoted |

Acceptance criteria: alert and launch calls in the host 8 lines (at least 5), law script names in the schema 8 (exactly 8), `station/` in the self-test 64 lines (at least 27), `checkScanner` in 30 station fixtures (at least 4), `OPEN_DRAW_SITES` gone.

`/tmp/oolite-7437f22` existed from plan 25-04 and was not extracted again. The harness checks the hash of each script it runs.

Not run, because no file under `src/` changed: `verify`, `verify-full`, the acceptance runs.

## For Later Plans

**What a replay view must answer for a station.** The station's script and its handlers read:

- of the station: the raw alert level, the target, whether the target is hostile (a live target at yellow or red), the defence targets (only "is this ship in it"), energy and maximum energy, accuracy (`reconsiderNow` is 0.1 + (10 - accuracy)/10 s and only brings a wake forward), scanner range, position, bounty, allegiance, the main-station flag, the group with its members and their primary roles, and ECM (only for a missile);
- of another ship: scan class, primary role, bounty, position, target, `hasHostileTarget`, `isFleeing`, `isDerelict`, whether it is the player, whether it is in space, its group;
- of the player: the target, the bounty and the role.

It writes: the target, the next wake, defence targets, one level up or down, `setBounty` on another ship (7 "seen by police", 8 "attacked innocent"), the three distress parameters, the help request to its group, and the launches.

- **25-07:** the passive station facts did not change. `tests/sim/ai/priority/replay.ts` answers `hasHostileTarget` and `alertCondition` only from ships today, so it gives false and 0 for a station, while defence/mothership-attacking has a station with a target and `hasHostileTarget: true`.
- **25-12:** the marks need no order (above). Oolite also keeps unmarked ships there: offence-npc-friendly-fire and help-request.
- **25-13, the help request comes back.** `requestHelpFromGroup` reaches the station itself, so every fight or distress evaluation also adds its target to the defence targets. The very first evaluation of a script does not, because it sets its handlers last.
- **25-13, hits.** The hit scenarios inject `shipBeingAttacked` alone. The engine part before it (the mark of 64 or 96, the police launch, and the `shipTargetLost` that a police launch without a target sends) is not run; the mark is a fact change in the scenarios where the attacker did not have it at the start, except in attacked-player-unaimed, which leaves the player clean on purpose.
- **25-13, draws.** Each station has two draws at its start (`:1184` and `:578`), one at `:705` for each calm evaluation, and the two of the attacked handler. All scenarios have accuracy 5 except stand-down-out-of-range (0).
- **25-13, `ELSEWHERE`** in trees.replay.test.ts names `tests/sim/world/station-responder.test.ts` as the place of the replay. Change the text if the file gets another name.

## Known Stubs

None.

## Next Phase Readiness

Every law script of Oolite that this phase ports is recorded.

## Self-Check: PASSED

- `tests/oracles/ai/fixtures/station/` exists with 36 files.
- The commits `14f52807` and `e9f44636` are ancestors of HEAD.
- No file under `src/`, and neither STATE.md nor ROADMAP.md, changed since the base commit.
