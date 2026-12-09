---
phase: 25-police-legal-status-bounty-and-rating
plan: 05
subsystem: ui
tags: [law, legal-status, combat-rating, hud, f5, game-over, save]

requires:
  - phase: 25-police-legal-status-bounty-and-rating
    provides: "25-01: the kill tally and the police mark in settleKill; 25-03: legalStatusWord, the halving at an arrival and the closed law writes"
  - phase: 24-loot-scooping-and-jettison
    provides: "PlayerStanding saved in v6; the F5 status model shared by the docked and the in-flight mount"
provides:
  - "stepSim posts legalStatusChanged, at most once per tick and last, when the word of the status changed"
  - "announceLegalStatus(ctx, messages) in src/app/session/event-router.ts: the one printer of \"Legal status: Offender\""
  - "SessionCoreState.announcedStatus: the word the player was last told, neither saved nor hashed"
  - "formatLegalStatus and legalStatusLabel (src/ui/station-model.ts)"
  - "ratingIndex(kills) (src/sim/law/rating.ts): 0 to 8 by Oolite's thresholds"
  - "buildStatusModel takes the PlayerStanding as a required argument, buildGameOverLines the tally"
  - "dockedSaveAt and inFlightSaveAt take an optional legalStatus and kills"
affects: [25-07, 25-10, 25-11, 25-13, 25-16, 25-18]

actuals:
  tokens: 19629
  tasks: 3
  commits: 6
plan_head_before: 1a1b501d735b410ebe1fdcf5dfd93ed06614644d
plan_head_after: c56cc417435f1960928005a35b18cb6c6114a4c9

tech-stack:
  added: []
  patterns:
    - "A change is announced by comparing the live word with the word last told, so every caller (event, launch, arrival) may call the same function and the line appears once"

key-files:
  created:
    - src/sim/law/rating.ts
    - tests/sim/law/rating.test.ts
    - tests/app/session/legal-status-line.test.ts
  modified:
    - src/sim/sim.ts
    - src/sim/events.ts
    - src/app/session/context.ts
    - src/app/session/event-router.ts
    - src/app/session/hyperspace-controller.ts
    - src/app/session/save-controller.ts
    - src/app/session/start-session.ts
    - src/app/session/station-controller.ts
    - src/app/session/flight-status-controller.ts
    - src/ui/station-model.ts
    - src/ui/game-over.ts
    - tests/e2e/flight-status.spec.ts
    - tests/e2e/helpers/save-fixtures.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md

key-decisions:
  - "Legal status line on the HUD when the word changes (D-03; PROJECT.md, FIDELITY E-360)"
  - "Legal status number beside the word on F5 (D-04; PROJECT.md, FIDELITY E-361)"

patterns-established:
  - "A status written outside flight needs no message code: the next launch announces a changed word"

requirements-completed: [LAW-08]

coverage:
  - id: D1
    description: "A new word in flight prints one line for 4 s, up and down alike; a new number under the same word prints none; two marks of one tick are one event, the tick's last"
    requirement: LAW-01
    verification:
      - kind: integration
        ref: "tests/app/session/legal-status-line.test.ts#the status line in flight (D-03)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A word changed while docked or in the launch tunnel is told after the flight hint; the halving is told after the arrival message and before the autosave"
    requirement: LAW-01
    verification:
      - kind: integration
        ref: "tests/app/session/legal-status-line.test.ts#the status line after a launch (D-03)"
        status: pass
      - kind: integration
        ref: "tests/app/session/legal-status-line.test.ts#the status line at a hyperspace arrival (D-03)"
        status: pass
      - kind: unit
        ref: "tests/app/session/hyperspace-controller.test.ts#names a legal status the halving changed after the arrival and before the autosave (D-03)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A Load and a Continue say nothing, then or at the next launch"
    requirement: LAW-01
    verification:
      - kind: integration
        ref: "tests/app/session/legal-status-line.test.ts#the status line after a Load (D-03)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/flight-status.spec.ts#the flight mount shows the docked F5: the same rows, buttons and styles, live and paged"
        status: pass
    human_judgment: false
  - id: D4
    description: "F5 shows Clean, Offender (N) and Fugitive (N) from the live standing, docked and in flight"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/ui/station-status.test.ts"
        status: pass
      - kind: e2e
        ref: "tests/e2e/flight-status.spec.ts#F5 shows the legal status with its number and the combat rating of the save"
        status: pass
    human_judgment: false
  - id: D5
    description: "The rating changes exactly at 8, 16, 32, 64, 128, 512, 2560 and 6400 kills, never falls, and F5 and the game-over score show it with the tally"
    requirement: LAW-08
    verification:
      - kind: unit
        ref: "tests/sim/law/rating.test.ts"
        status: pass
      - kind: integration
        ref: "tests/app/session/death-flow.test.ts#the score names the rating and the tally of the player's kills (LAW-08)"
        status: pass
    human_judgment: false
  - id: D6
    description: "A second save and load keeps the record, and a save after a police kill holds its tally and its mark"
    requirement: LAW-08
    verification:
      - kind: integration
        ref: "tests/app/session/legal-status-line.test.ts#the standing in a save (LAW-08)"
        status: pass
    human_judgment: false

duration: 52min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 05: The Status Line, the F5 Standing and the Combat Rating Summary

**The HUD names a new legal status once ("Legal status: Offender"), F5 shows it with its number, and F5 and the game-over score show the rating of the real kill tally.**

## Performance

- **Duration:** about 52 min
- **Started:** 2026-12-08T23:59Z
- **Completed:** 2026-12-09T00:51Z
- **Tasks:** 3
- **Commits:** 6 (measured from the plan's base), before this SUMMARY

`actuals.tokens` is chars/4 over the diff without `FIDELITY.md`, as in 25-01 and 25-03.

## Accomplishments

- `stepSim` compares the word of the status before and after the tick and posts one `legalStatusChanged` as the tick's last event. The kind left the reserved list, which now has 12 entries, and is the 32nd routed kind.
- One function, `announceLegalStatus`, prints the line. It compares the live word with the word the player was last told and prints only in flight. The event, the end of a launch and an arrival all call it, so the line appears once.
- On the tick of a jump the arrival prints first. The tick's own event comes after it and finds the word already told.
- A new game, a Continue and a Load set the told word silently.
- F5 reads the live standing, docked and in flight: "Clean", "Offender (7)", "Fugitive (64)".
- `ratingIndex` maps the tally to Oolite's nine ratings. F5 and the game-over score use it with the tally printed in full.

## Task Commits

1. **Task 1 (tracer): the line in flight and the F5 status**: `eb565472` (failing tests), `a1ed16f9` (implementation, documents)
2. **Task 2: launch, arrival and Load**: `ab2cbb63` (failing tests), `d0f67690` (implementation)
3. **Task 3: the rating and the browser check**: `19f46948` (failing tests), `c56cc417` (implementation, documents)

## Failing tests first

- Task 1: 20 of 311 cases failed before the implementation. Seven of them failed only because the new argument of `buildStatusModel` shifted the later ones; the others failed on what the plan asks for.
- Task 2: 4 cases failed: two launch cases, the arrival from 1 to 0, and the order before the autosave. The arrival from 64 to 32 passed at once, because Task 1's event already printed after the arrival message. The Load and save cases also passed at once. To see that the Load cases can fail, I removed the line in `save-controller.ts` for one run: 6 cases failed. The file was restored. The two save cases were not seen failing; they prove what Phase 24 and 25-01 built.
- Task 3: 5 cases failed on assertions, and `rating.test.ts` failed because the module did not exist.
- The browser case for a silent Continue was not seen failing.
- Tracer gate: Task 1's verify ran again in full on `a1ed16f9` (48 files, 799 tests) and passed before Task 2 changed any source file.

## Checks

| Check | Where | Result |
| --- | --- | --- |
| Task 1 targeted tests and guards, first run | local, Docker | **exit 1**: 3 failures (deviation 1 and two errors in my test harness) |
| Task 1 verify on `a1ed16f9` (48 files, 799 tests); typecheck; lint | local, Docker | pass |
| Task 2: `tests/app`, `tests/persistence`, `tests/contract` (1736 passed, 1 skipped); typecheck | local, Docker | pass |
| Task 3 targeted tests, first run | local, Docker | **exit 1**: 1 failure (deviation 2) |
| Task 3: `tests/sim/law`, `tests/ui`, `tests/app`, `tests/persistence` (2057 tests); typecheck | local, Docker | pass |
| FIDELITY contract against pin `7437f22` (24 tests) | local, Docker | pass |
| `flight-status.spec.ts`, `c56cc417` | remote | exit 0 (4 tests) |
| `combat.spec.ts` and `station.spec.ts`, `c56cc417` | remote | exit 0 (15 tests) |
| Full unit suite, `c56cc417` | remote | exit 0: 15,324 passed, 137 skipped |
| `verify`, `c56cc417` | remote | exit 0 (28 browser smoke tests) |

`combat.spec.ts` and `station.spec.ts` are not in the plan. I ran them because the kill of a police ship now adds a HUD line where `combat.spec.ts` reads the rows, and because `station.spec.ts` reads F5. `verify-full` was not run.

**Re-pins:** none. No twin hash, golden or recorded fixture moved.

## FIDELITY rows

- **E-360** (new, divergence): the status line. It quotes the new Key Decision "Legal status line on the HUD when the word changes (D-03, Phase 25)".
- **E-361** (new, divergence): the number on F5. It quotes the new Key Decision "Legal status number beside the word on F5 (D-04, Phase 25)".
- **E-362** (new, faithful): the rating thresholds and text.
- No row recorded a fixed rating, so there was none to close.
- Cited `src` lines in other rows were re-pointed where the code moved.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The in-flight check is written as a positive comparison**
- **Found during:** Task 1
- **Issue:** `tests/guards/dead-mode-gates.test.ts` pins `event-router.ts` at 0 negative mode comparisons, and my first version added one.
- **Fix:** The function asks `mode === "inFlight"`, as `flight-status-controller.ts` does. Docked, launching, dead and any later mode stay silent. The guard is unchanged.
- **Commit:** `a1ed16f9`

**2. [Rule 1 - Bug] The Elite label in the tests**
- **Found during:** Task 3
- **Issue:** A hand-written label list in `death-flow.test.ts` named the last rating "---- E L I T E ----", and I copied that into two new expectations. Oolite's label and the compiled one are "★★★ E L I T E ★★★" (`descriptions.plist:132`).
- **Fix:** Both expectations use Oolite's label, and `death-flow.test.ts` reads the compiled labels instead of its own list.
- **Commit:** `c56cc417`

### Differences from the file list

- `tests/app/session/station-controller.test.ts` is not in the plan's list. It got one case for the docked F5.
- `tests/app/session/save-controller.test.ts` is in the list but unchanged. The Load and save cases are in `legal-status-line.test.ts`, which drives the real save controller together with the real router and message queue, as the task asks.
- The existing browser case that launches from a save now starts as a fugitive with 16 kills. It proves the silent Continue without a second launch. Its time budget is unchanged.

The plan's ledger file for the commit count was not written. The count is measured from the base commit that the orchestrator gave.

## Issues Encountered

None open.

## Known Stubs

None.

## Next Phase Readiness

- Code that changes `combat.standing.legalStatus` inside a tick needs no message: `stepSim` posts the event. Code that changes it while docked, such as the fine, needs none either: the next launch names a changed word. Do not print the word elsewhere.
- A tick that changes the word now ends with `legalStatusChanged`. A test that pins a tick's whole event list must expect it last.
- `buildStatusModel` needs the standing before the target name. The docked F5 has no model while the session has no combat state.
- A browser spec can seed a standing with `dockedSaveAt(name, { legalStatus, kills })`, and `inFlightSaveAt` takes the same options.
- E-360 to E-362 were the next free numbers on this branch. Plan 25-06 ran in parallel, so check for a clash at the merge.
- LAW-08 is complete with this plan. LAW-01 is not: the offences in sight of police and the station come later. I did not edit REQUIREMENTS.md, STATE.md or ROADMAP.md.

## Self-Check: PASSED

All three created files exist, all six commits are in the branch, no tracked file was deleted, and every count criterion of the three tasks was run and met.
