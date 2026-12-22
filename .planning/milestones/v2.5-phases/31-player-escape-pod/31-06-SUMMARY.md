---
phase: 31-player-escape-pod
plan: 06
subsystem: app-session
tags: [escape-pod, eject, rescue, event-router, leave-guard, save, changelog, tdd]

requires:
  - phase: 31-player-escape-pod plan 05
    provides: "the escapePodLaunched routing and the arm that removes the pod; the escapeSequence input context; the double-press key"
  - phase: 31-player-escape-pod plan 03
    provides: "the eject and the rescue on tick E+1380 through enterDocked with via escapePod and the rescue's clock delta; rescueDeltaForDraw"
  - phase: 31-player-escape-pod plan 04
    provides: "the abandoned ship that the ride steps through"
provides:
  - "The rest of the escapePodLaunched arm: ESCAPE_SEQUENCE_TEXT (Escape sequence active., 4.5 s), chart and status overlay closed, the escapeSequence context, the hyperspace target reset to the current system with the chart selection cleared, the pose collapse onto the pod"
  - "rescueLine(clockDelta) and the rescue branch of the docked arm: the line on the station home and the message rows"
  - "leaveNeedsConfirm asks during the ride"
  - "The escape-pod-mode tripwire allows src/app/session/event-router.ts and src/app/leave-guard.ts"
  - "The CHANGELOG entry for the whole loop (F3 sale, double Escape, rescue)"
  - "tests/app/session/escape-pod-flow.test.ts: the session-level journey from the eject to the rescue"
affects: [31-07, 31-08]

actuals:
  tokens: 10679
  tasks: 3
  commits: 4
plan_head_before: 04aa935620506994f1926dd1d8ce7c74e2085b81
plan_head_after: 9d0ebdb0e9585d736abfdd24eacb9cdd81786440

tech-stack:
  added: []
  patterns:
    - "A session journey harness that loads a docked save, launches through the real drain (the pre-launch autosave) and counts committed slot writes after it"

key-files:
  created:
    - tests/app/session/escape-pod-flow.test.ts
  modified:
    - src/app/session/event-router.ts
    - src/app/leave-guard.ts
    - tests/app/session-order.test.ts
    - tests/app/leave-guard.test.ts
    - tests/guards/escape-pod-mode-tripwire.test.ts
    - CHANGELOG.md

key-decisions:
  - "The eject arm closes the chart and the status overlay before it sets the escapeSequence context, as the docked arm does, so a restored context cannot overwrite the ride's"
  - "The rescue line is shown for MESSAGE_DURATION_SECONDS (Oolite has no such line); the Escape sequence line keeps Oolite's 4.5 s"
  - "The tripwire's review message no longer names the event router and the leave guard; it still lists screenForMode, snapshotForSave, the save-controller skips and the render driver for plan 31-07"

patterns-established:
  - "An allow-list of reviewed app files beside the src/sim prefix in the escape-pod-mode tripwire, one plan comment per file"

requirements-completed: [DEATH-02, DEATH-09]

coverage:
  - id: D1
    description: "At the eject the pod leaves the profile, Escape sequence active. shows, the input context is escapeSequence, the target is the current system with the chart selection cleared, and both poses are the pod's"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#the eject (DEATH-02, D-03, D-12)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The rescue on tick E+1380 docks at the same system's main station with the same equipment (the damaged scoop included), credits, fuel and safe; the hold and the pod are gone; the status is Clean; the context is dockHome"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#the rescue (DEATH-02, D-07, D-08, D-12)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Nothing is written during the ride; the rescue writes the slot exactly once after the pre-launch autosave, and the committed blob is the rescued profile"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#should write the slot exactly once after the pre-launch autosave, with the rescued profile"
        status: pass
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#saving during the ride (D-12)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The rescue line reads 12 hours to 23 hours below a day and 1 day to 8 days from a day on, for every delta of the draw"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/app/session/escape-pod-flow.test.ts#rescueLine (D-07)"
        status: pass
      - kind: unit
        ref: "tests/app/session-order.test.ts#docked (escape pod): shows the rescue line and renders a second time before the pose and autosave (D-07)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The rescue is not a death; no status line during the ride and Clean named once at the next launch; the other dockings show no rescue line"
    requirement: DEATH-09
    verification:
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#the rescue is not a death (D-11)"
        status: pass
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#the legal status around the ride (D-03 of Phase 25)"
        status: pass
    human_judgment: false
  - id: D6
    description: "A pause stops the ride and a resume continues it in its context on the same rescue tick; focus loss pauses; leaving asks; a reload returns the last docked save with the pod fitted"
    requirement: DEATH-09
    verification:
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#pausing during the ride (D-03)"
        status: pass
      - kind: unit
        ref: "tests/app/leave-guard.test.ts#leaveNeedsConfirm"
        status: pass
    human_judgment: false
  - id: D7
    description: "The rescue line's words and the CHANGELOG entry are new newcomer text for the reviewers and plan 31-08's FIDELITY row"
    verification: []
    human_judgment: true
    rationale: "Wording is a reviewer judgement; no test can decide whether the text reads right for a newcomer"

duration: 61min
completed: 2026-12-19
status: complete
---

# Phase 31 Plan 06: The Eject and the Rescue at the Session Summary

**The eject now shows "Escape sequence active.", switches the input to the ride's context, resets the hyperspace target to the current system and collapses the interpolation window onto the pod; the rescue docks with "Rescued after N hours/days. Escape pod and hold cargo lost." on the station and the message rows, writes the slot once, and the page asks before it is left during the ride.**

## Performance

- **Duration:** 61 min (about 25 min of it waiting for the remote test and verify runs)
- **Started:** 2026-12-18T23:13:12Z
- **Completed:** 2026-12-19T00:13:43Z
- **Tasks:** 3
- **Files modified:** 7 (1 created, 6 modified)
- **PLAN_START:** `04aa935620506994f1926dd1d8ce7c74e2085b81`

## Accomplishments

- `escapePodLaunched` arm (after plan 31-05's `commitProfile(withoutEscapePod(...))`): `ESCAPE_SEQUENCE_TEXT` for 4.5 s (Oolite's `escape-sequence`, `descriptions.plist:538`, `PlayerEntity.m:5913`); the chart and the F5 overlay close; `setContext("escapeSequence")`; `hyperspaceTargetId` set to the current system and `chartSelectedId` cleared (`PlayerEntity.m:5886-5887`); `previousPose` and `currentPose` set to `poseOf(state)`. No save.
- `rescueLine(clockDelta)` (exported): hours below 86,400 s (`Math.round(delta / 3600)`), days from one day on (`Math.round(delta / 86400)`, "1 day" singular). The `docked` arm's `escapePod` branch, beside the computer one and before the autosave, enqueues it for `MESSAGE_DURATION_SECONDS`, sets `stationMessage` and renders the station. The rest of the arm is unchanged.
- `leaveNeedsConfirm` asks in the pod's mode, as in flight.
- The tripwire allows the two reviewed app files; its review message now names only what plan 31-07 still reviews.
- CHANGELOG, Added: one entry for the whole loop.

## Task Commits

1. **Task 1 (tracer): eject to rescue at the session** - `b9256f3f` (feat)
2. **Task 2: the rescue line's spans and what the rescue keeps** - `9ede4620` (test; no GREEN commit, see TDD notes)
3. **Task 3: pausing, leaving and reloading during the ride** - `888dc531` (test, RED), `9d0ebdb0` (feat, GREEN)

## Verification Results

| Check | Where | Result |
| ----- | ----- | ------ |
| Task 1 set: `escape-pod-flow`, `session-order`, `tests/app`, `tests/guards` | local | 117 files passed |
| Task 2 set: `escape-pod-flow`, `tests/app/session` | local | 46 files passed |
| Task 3 set: `leave-guard`, `escape-pod-flow`, `tests/app`, `tests/persistence`, `tests/guards` | local | 126 files passed |
| `lint`, `typecheck` | local, after each task | exit 0 |
| Full Vitest suite `wegolite-remote-run.sh run --rm test` | remote, `9d0ebdb0` | 562 files passed, 1 skipped; 18,676 tests passed, 176 skipped; sun-close replay 348 passed; exit 0 |
| `wegolite-remote-run.sh run --rm verify` | remote, `9d0ebdb0` | exit 0 (868 s) |
| Preservation gate (`package.json`, lockfile, `tests/golden`, `src/content/generated`, `src/sim`, `src/persistence`, `save-controller.ts`, `mode.ts`) against PLAN_START | local | exit 0 |

No hash, golden, twin or fixture moved.

Guard mutations, each applied, observed and reverted:

| Mutation | Failing cases |
| -------- | ------------- |
| The pose collapse removed from the `escapePodLaunched` arm | "should collapse the interpolation window onto the pod's pose" |
| The write baseline taken before the launch | "should write the slot exactly once after the pre-launch autosave" (the pre-launch autosave is counted) |
| `Math.floor` in the days branch | "should read 2 days for 129600 s" |
| The rescue branch taken for every docking but the computer's | "should show no rescue line after a manual docking" |
| `announceLegalStatus` also in the pod | "Escape sequence active." case and "should print no status line during the ride" |
| No `announceLegalStatus` at the launch completion | "should name Clean once at the next launch ..." |
| The pod's mode removed from `leaveNeedsConfirm` | the RED run of Task 3: the `leaveNeedsConfirm` escapePod case and "should ask before the page is left, as in flight" |

## Acceptance criteria

- Task 1: the test file exists; `ESCAPE_SEQUENCE_TEXT` 2; `Escape Pod` in CHANGELOG 1; `export function rescueLine` 1; `Escape sequence active\.` 1; `picked up and docked at the main station` 1; both guard mutations fail as stated. PASS.
- Task 2: `fc\.` 2; `gameOver` 2; the `Math.floor` mutation fails the 129,600 s case. PASS.
- Task 3: `src/app/leave-guard.ts` in the tripwire 3; `"escapePod"` in `leave-guard.ts` 1; the mutation is the RED run. PASS.

## Save format

Unchanged. No field, format number or allow-list moved; `src/persistence` and the save controller are untouched. The rescue writes through the docked arm's existing autosave; the saved `targetSystem` after a rescue is the current system, as in Oolite.

## TDD notes

- **Task 2 has no GREEN commit.** Its cases passed on their first run: the Task 1 tracer already holds `rescueLine` and the arms, as the plan's task order makes it ("fix what fails"). Each case is shown to discriminate by a mutation in the table above. No RED evidence exists for it, because no case failed.
- **Task 3 RED.** `-t "should ask while escapePod" --reporter=tap-flat` on `tests/app/leave-guard.test.ts`: `RED_EVIDENCE_OK` (`target_test_failed`), expected true, actual false. Semantic assessment: the target ran and failed on the planned assertion, the missing pod mode in `leaveNeedsConfirm`; the session case "should ask before the page is left, as in flight" failed the same way. The pause, save and reload cases passed in RED, as the plan expects ("the tests prove it").

## Decisions Made

- The eject arm closes the chart and the status overlay before it sets the ride's context, so a restored context does not replace it.
- The rescue line lasts `MESSAGE_DURATION_SECONDS`; "Escape sequence active." keeps Oolite's 4.5 s.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The tripwire's review message still named the reviewed readers**
- **Found during:** Tasks 1 and 3
- **Issue:** the failure message listed the event router and `leaveNeedsConfirm` as unreviewed after this plan reviewed them.
- **Fix:** both are dropped from the message and the doc list; the message test no longer expects them, and a new case shows the allow-list passes the two files and still fails another app file.
- **Files modified:** `tests/guards/escape-pod-mode-tripwire.test.ts`
- **Committed in:** `b9256f3f`, `9d0ebdb0`

**Total deviations:** 1 auto-fixed (guard message). **Impact on plan:** none on behaviour or scope.

## Issues Encountered

None.

## Known Stubs

None.

## Notes for Later Plans

- Plan 31-07 retires the escape-pod-mode tripwire; the readers still listed are `screenForMode`, `snapshotForSave`, the save-controller skips and the render driver.
- Plan 31-08: the rescue line ("Rescued after N hours/days. Escape pod and hold cargo lost.") is newcomer text with no Oolite source, and the hyperspace target reset is Oolite's (`PlayerEntity.m:5886-5887`); both want their FIDELITY rows.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Plan 31-07 can draw the ride's HUD and camera on a session that ejects, rides in the `escapeSequence` context and is rescued with its line.

## Self-Check: PASSED

- Created file found: `tests/app/session/escape-pod-flow.test.ts`.
- Commits found on the branch: `b9256f3f`, `9ede4620`, `888dc531`, `9d0ebdb0`.

---
*Phase: 31-player-escape-pod*
*Completed: 2026-12-19*
