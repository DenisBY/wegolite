---
phase: 23-priority-ai-traders-and-pirates
plan: 20
subsystem: sim/ai (the priority AI's behaviour layer for the trader and escort reach)
tags: [ai-02, ai-03, d-01, d-02, d-19, d-21, d-22, cbt-20, priority-ai, oolite-port, replay, fast-check]
requires:
  - phase: 23-06
    provides: ShipControl.standDownEscorts (the actor first) and noteDistraction
  - phase: 23-09
    provides: flee, evasive and fly-from asking for injector speed, the native clamp FleeCombat's 10x and 7x speeds reach
  - phase: 23-11
    provides: applyHandlers and HANDLER_SETS, the inline self-delivery (D-21)
  - phase: 23-15
    provides: communicate, broadcastAttackMessage
  - phase: 23-16
    provides: the configurations the trees run before these behaviours
  - phase: 23-17
    provides: ShipControl.requestDockingInstructions (the D-01 seam) and the stand-in's capture
  - phase: 23-19
    provides: ShipControl.exitSystem, notifyGroupOfWormhole, the held wormhole and WorldView.wormhole
  - phase: 23-35
    provides: setTarget's script-side clear, requestHelpFromGroup, offerToEscort
provides:
  - "src/sim/ai/priority/behaviours.ts: BEHAVIOURS (frozen, by Oolite name) and the fourteen behaviours: ApproachDestination, DestroyCurrentTarget, DockWithStation, EnterWitchspace, EscortMothership, FleeCombat, LeaveVicinityOfDestination, LeaveVicinityOfTarget, OfferToEscort, PayOffPirates, Reconsider, RejoinMothership, RepelCurrentTarget, Sunskim (recorded cut)"
  - "the Behaviour type"
  - "replay harness (additive, opt-in): the recorded dockingInstructions dictionary as the seam returns it; RecordingOptions.nestedFrom / ReplayOptions.nestedFromEval, a nested-event window that starts at the replayed eval"
affects: [23-23, 23-25, 23-28, 23-30, 23.1]
actuals:
  tokens: 25500 # chars/4 over the realized diff (about 102,000 chars)
  tasks: 3
  commits: 5
plan_head_before: da61a065c7f895ac26086adb02791694e1a4d200
plan_head_after: 39a72b15
tech-stack:
  added: []
  patterns:
    - "Behaviour replay: the recorded eval replayed through the behaviour on the module over PRIORITY_TABLES, with the actor's control calls compared in return order (as the oracle records a call) and its sets in call order (as the oracle records a set)"
    - "The replay control emulates plan 23-35's script-side clear and plan 23-06's standDownEscorts walk, so the actor's own shipTargetLost is attributed to the call that delivers it"
key-files:
  created:
    - src/sim/ai/priority/behaviours.ts
    - tests/sim/ai/priority/behaviours.replay.test.ts
    - tests/sim/ai/priority/behaviours.property.test.ts
  modified:
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/eval-replay.ts
    - .planning/todos/pending/2026-12-02-ai-ship-status-launching-and-exiting.md
key-decisions:
  - "DockWithStation does not release a cleared mother's escorts (oolite_dockEscorts and dockEscorts, :2997-3005): CONTEXT D-01 has the stand-in replace escort release on clearance, as FIDELITY 'NPC docking stand-in (D-01)' (E-265) records; the replay excludes dockEscorts by name for that reason"
  - "DockWithStation switches on the answer's message as a string, so Oolite's TOO_BIG_TO_DOCK, DOCKING_REFUSED, HOLD_POSITION and TRY_AGAIN_LATER branches are ported behind the one seam although the stand-in never gives them; TRY_AGAIN_LATER without a kept clearance point keeps the destination, because Vector3D.randomDirection is an engine draw with no seam yet (unreachable with the stand-in)"
  - "Timers Oolite keeps in clock seconds (oolite_witchspaceEntry, __ltcache.oolite_witchspaceflee) are kept as ticks (now + 1800 for 15 s), compared tick against tick, which is exact because both sides are tick/120"
  - "FleeCombat's departed-leader wormhole branch (:3261-3281) reads the wormhole the ship holds (plan 23-19), because the D-02 stand-in retires a jumping leader at once and the view reads it as no leader; it flies in at 7x top speed as Oolite does"
  - "ApproachDestination keeps Oolite's blocker test as written: `!blocker.group.leader == this.ship` compares a boolean with a ship and is never true, so only an ungrouped blocker adds a safe-course waypoint"
patterns-established:
  - "A behaviour applies its handler set at Oolite's point in the function (DockWithStation last, EnterWitchspace before exitSystem), so an inline self-delivered event reaches the set Oolite's would"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "behaviourDockWithStation asks the D-01 stand-in through requestDockingInstructions and follows its answer; every recorded eval of it replays (calm-dock, attacked-while-docking and the escort, group and core fixtures); a refusal forgets the station and clears the target with the ship's own shipTargetLost at the call"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/behaviours.replay.test.ts#behaviourDockWithStation against the oracle (Task 1, tracer)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A ship docks from 5 km out through stepWorld and the stand-in under a synthetic tree whose only entry is the behaviour, retired with an entityRemoved and no shipDestroyed"
    requirement: AI-03
    verification:
      - kind: integration
        ref: "tests/sim/ai/priority/behaviours.replay.test.ts#should dock a ship from 5 km out and retire it as docked with no shipDestroyed"
        status: pass
    human_judgment: false
  - id: D3
    description: "The route, flight and help behaviours reproduce their recorded evals: EnterWitchspace (blocked exitSystem with the handler before the return, notify only on true), FleeCombat (argument-less exitSystem after 15 s), RepelCurrentTarget (own loss inside standDownEscorts, none in the :3530 clear, with the R3-M5 mutation), the self-addressed help request (D-21)"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/behaviours.replay.test.ts#the route, flight and help behaviours against the oracle (Task 2)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The escort behaviours reproduce their recorded evals (EscortMothership, OfferToEscort, DestroyCurrentTarget), RejoinMothership and a refused offer behave as Oolite's"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/behaviours.replay.test.ts#the escort behaviours against the oracle (Task 3)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every behaviour is total, addresses every call to the actor and never fires or writes the fire param (200 cases each); FleeCombat asks for 10x and 7x top speed (CBT-20)"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/behaviours.property.test.ts"
        status: pass
      - kind: unit
        ref: "tests/guards/fire-decision-source.test.ts, tests/guards/ai-zone.test.ts"
        status: pass
    human_judgment: false
duration: about 75 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 20: The trader and escort behaviours Summary

**The fourteen behaviours the trader and escort trees reach are ported into `BEHAVIOURS` and replayed against every recorded eval of the trader, escort, group and core fixtures: DockWithStation through the D-01 seam, EnterWitchspace and FleeCombat through the D-02 jump with Oolite's booleans, RepelCurrentTarget's escort stand-down with the actor's own loss inside `standDownEscorts`, the self-addressed help request inline (D-21), all total and fire-free.**

## Performance

- **Duration:** about 75 min
- **Started:** 2026-12-02T11:40:00Z
- **Completed:** 2026-12-02T13:00:00Z
- **Tasks:** 3 of 3
- **Files:** 6 (3 created, 3 modified)

## Accomplishments

- `src/sim/ai/priority/behaviours.ts` with `BEHAVIOURS` frozen by Oolite name.
- **DockWithStation (D-01):** target the docking station, `requestDockingInstructions` (the stand-in recalls the answer into the ship), IDLE and reconsider without an answer (and without the docking set, as Oolite returns first), fly to range on `APPROACH`, `BACK_OFF` and `APPROACH_COORDINATES`; the refusals forget the station and clear the target through the control (R2-H3); the docking set applied last.
- **EnterWitchspace (D-02):** a held wormhole through `WorldView.wormhole` (forgotten once collapsed), the player-tracking set without a destination, the jump set before trying, the escorts-in-flight wait (12 km and 30 km off a station within 15 km, or 300 km ahead), the 15 s entry kept as a tick, `exitSystem(destination)` with `notifyGroupOfWormhole` and the entry cleared only on true (`:3085-3091`), else the engage announcement and the 8 km / 30 km or 30 km clear-flight.
- **FleeCombat:** the cascade branch (10x top speed), target from the primary aggressor or the first fighting defense target, the continuing/starting announcements, `oolite_lastFleeing`, the once-per-period witchspace flight with the argument-less `exitSystem()` after 15 s (`:3245-3259`), the departed leader's wormhole at 7x top speed, else a flee to scanner range.
- **RepelCurrentTarget (D-22, R3-M5):** `standDownEscorts` (the actor first), the defense target removed, then the `:3530` clear that posts nothing; still aggressive: the attack announced with `requestHelpFromGroup` (own handler inline, D-21), the escorts-cover-retreat flee or `performAttack`.
- **DestroyCurrentTarget, EscortMothership, RejoinMothership, OfferToEscort, ApproachDestination, LeaveVicinityOfDestination, LeaveVicinityOfTarget, PayOffPirates, Reconsider**, and **Sunskim** registered as a recorded cut.
- Replays (`behaviours.replay.test.ts`): every recorded eval of each behaviour in the four families is compared with the oracle's draws, parameter writes, ship sets, control calls, comms, defense targets, course checks, handlers and wake.

## Task Commits

1. **Task 1: DockWithStation end to end (tracer)** - `0565d0df` (feat)
2. **Task 2: witchspace, flight and help behaviours** - `23180487` (test, RED), `be476d61` (feat, GREEN)
3. **Task 3: escort behaviours and the totality property** - `9ea10ed9` (test, RED), `39a72b15` (feat, GREEN)

Tracer gate (Task 1): the tracer's `<verify>` (`behaviours.replay.test.ts`) and `tests/sim/ai/priority` (515 tests) were re-run green before Task 2 started.

## TDD Gate Compliance

- **Task 2 RED** `23180487`: 17 of 24 failed, the target "should reproduce every recorded eval of behaviourEnterWitchspace" on `expected [ 'behaviourDockWithStation' ] to include 'behaviourEnterWitchspace'`. Classifier: `RED_EVIDENCE_OK` (`target_test_failed`, TAP). Semantic assessment: the target ran and failed on its planned registration assertion before any replay; four specific tests (R3-M5 pair, help-self pair) failed by the `behaviourNamed` lookup throwing, which is the same missing registration, not a fixture fault.
- **Task 2 GREEN** `be476d61`: 25 of 25.
- **Task 3 RED** `9ea10ed9`: 7 of 32 replay tests and the registration test of the property file failed, the target "should reproduce every recorded eval of behaviourEscortMothership" on `expected [ …(10) ] to include 'behaviourEscortMothership'`. Classifier: `RED_EVIDENCE_OK` (`target_test_failed`, TAP; run on the replay file alone, because the property file's multi-line array diff is not well-formed TAP). Semantic assessment: the target ran and failed on its planned assertion. The totality property passed for the ten behaviours of Task 2 already; it bites on the escort behaviours once they are registered.
- **Task 3 GREEN** `39a72b15`: 50 of 50 (both files).
- **REFACTOR:** none.

## Mutations

- **R3-M5 (plan acceptance):** the replayed `standDownEscorts` with the actor skipped delivers the trader's `shipTargetLost` at the `:3530` clear instead of inside the walk; "should fail the replay when the replayed standDownEscorts skips the actor (mutation)" pins that the attribution then differs from the oracle's (the oracle's first self clear, followed by the event, is the walk's own entry at `:3525`; its last, at `:3530`, is followed by none). Plan 23-06's lone-leader case pins the real control.
- **exitSystem handled regardless of its result, and the flee's jump given a destination:** fails the EnterWitchspace sweep, the jump-blocked test and the argument-less-flee test. Restored.
- **requestHelpFromGroup removed:** fails the RepelCurrentTarget and DestroyCurrentTarget sweeps and both self-help tests (the wake differs). Restored.

## Files Created/Modified

- `src/sim/ai/priority/behaviours.ts` - the behaviours and `BEHAVIOURS`.
- `tests/sim/ai/priority/behaviours.replay.test.ts` - the replays, the world-level docking, the R3-M5 attribution and mutation, the D-21 help tests, the sweep's exclusion check.
- `tests/sim/ai/priority/behaviours.property.test.ts` - totality (200 cases per behaviour), the registration, the 10x and 7x injector speeds.
- `tests/sim/ai/priority/replay.ts`, `eval-replay.ts` - additive: the `{ o: dockingInstructions }` return value, the opt-in `nestedFrom` / `nestedFromEval` window.
- `.planning/todos/pending/2026-12-02-ai-ship-status-launching-and-exiting.md` - names the new exclusion of the same eval.

## Decisions Made

See `key-decisions`. No FIDELITY.md or PROJECT.md edit: every divergence here is already recorded (D-01 escort release, E-265; the D-02 exit rows of plan 23-19) or a recorded cut for plan 23-25 (below). No CHANGELOG entry: AI ships stay off in ordinary play until 23.1's switch-on.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The replay harness could not return a docking answer or confine nested events to the eval**
- **Found during:** Task 1
- **Issue:** `recordingControl` threw on the recorded `{ o: {...} }` docking dictionary, and its nested-event window started at the trace's beginning, so a self-addressed event of an earlier tick (attacked-while-docking's tick 140) was delivered inside a call at tick 213.
- **Fix:** an `o`-with-`ai_message` conversion to `DockingInstructions`; an opt-in `RecordingOptions.nestedFrom` (and `ReplayOptions.nestedFromEval`) that starts the window after the replayed eval. Both additive; no existing replay changes behaviour.
- **Files modified:** `tests/sim/ai/priority/replay.ts`, `tests/sim/ai/priority/eval-replay.ts`
- **Committed in:** `0565d0df`

**2. [Rule 1 - Fidelity record] DockWithStation's escort release left to the D-01 stand-in**
- **Found during:** Task 1
- **Issue:** the plan lists DockWithStation's calls without `dockEscorts`; Oolite announces and releases a cleared mother's escorts on `APPROACH_COORDINATES` at stage >= 2, which the stand-in gives on the slot axis. ShipControl has no `dockEscorts`, and D-01 names escort release on clearance among what the stand-in replaces.
- **Fix:** the release block (announcement and release) is not run, with the D-01 reason in the code; the replay's `NOT_CONTROL_CALLS` names `dockEscorts` with that reason.
- **Committed in:** `0565d0df`

**3. [Rule 3 - Blocking] One EnterWitchspace eval needs an AI-visible launch status**
- **Found during:** Task 2
- **Issue:** `trader/jump-waits-for-escorts` tick 61: Oolite's escorts are `STATUS_LAUNCHING`, so `conditionAllEscortsInFlight` is false and the trader flies 300 km ahead; Wegolite reads every live ship as in flight (plan 23-12, todo `2026-12-02-ai-ship-status-launching-and-exiting.md`), so the trader engages the drive.
- **Fix:** the eval is excluded from the sweep with that todo as the reason (the same exclusion plan 23-12 made for the condition), "the sweep's exclusions" checks that it still differs, and the todo names this test.
- **Committed in:** `be476d61`

---

**Total deviations:** 3 (2 blocking, 1 fidelity record). **Impact on plan:** test plumbing and two recorded stand-in differences; no new divergence, no world or npc code touched.

## Issues Encountered

- The worktree guard refuses heredocs and some compound commands; files went through the Write and Edit tools and small Python edits.

## Verification

- Local (Docker): `tests/sim/ai/priority`, `tests/guards/fire-decision-source.test.ts`, `tests/guards/ai-zone.test.ts` (21 files, 685 tests passed); `tests/guards` (38 files, 495 passed); `docker compose run --rm lint` (full, after the last code change) and `typecheck` clean.
- Remote (`~/.claude/scripts/wegolite-remote-run.sh run --rm -T test`, snapshot `39a72b15`, equal to the worktree HEAD): `exit=0`, 376 s; 409 files passed, 1 skipped; 13,370 tests passed, 83 skipped.
- QUAL-12: not applicable; this plan touches no file under `src/sim/world/**`, `src/sim/npc/**` or `ships-npc.json`.
- No hash, snapshot, golden or replay moved; no re-pin.

## For later plans

- **23-23 (trees):** take the behaviours from `BEHAVIOURS` by Oolite name; the trees' `reconsider` values are the role scripts'. The synthetic one-entry tree in the replay test shows the wiring (`makePriorityAi({ ...PRIORITY_TABLES, trees, treeStarts })`).
- **23-25 (reachability cut rows):** `behaviourSunskim` (sun-skimming, `conditionSunskimPossible` false); `dumpCargo` in `behaviourPayOffPirates` (Phase 24, NPC jettison: the demand is announced and marked paid, no pod leaves); `dockEscorts` in `behaviourDockWithStation` (D-01 stand-in). The manifest's `escortDock` owner text in `tools/ai-harness/ai-reach.ts` ("plan 23-20: behaviourDockWithStation calls dockEscorts") is stale: no producer exists, by D-01. `behaviourLandOnPlanet` (the JS one) is pirate reach and waits for 23.1.
- **23-17 hand-off checked:** `canAcceptEscort:`'s refusal while docking (`ShipEntity.m:11907`) is already in `src/sim/world/requests.ts` (`canAcceptEscort`, `dockInstruction(mother.ai) !== null`).
- **23-28 / 23-30:** with escort release replaced, a docking mother's escorts keep formation until the mother is retired, then dock themselves (`escort/mother-retired`); the corridor scenarios should include an escorted docking.

## Known Stubs

None that block the plan's goal. The recorded cuts above are intentional and listed for plan 23-25.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced, `.claude/skills/`); vitest and javascript-testing-expert (Skill tool).

## Next Phase Readiness

Plan 23-23 can assemble the trader and escort trees from `CONFIGURATIONS`, the conditions and `BEHAVIOURS`.

## Self-Check: PASSED

- Files found: src/sim/ai/priority/behaviours.ts, tests/sim/ai/priority/behaviours.replay.test.ts, tests/sim/ai/priority/behaviours.property.test.ts.
- Commits found on HEAD (`git log da61a065..HEAD`, 5 before this SUMMARY): 0565d0df, 23180487, be476d61, 9ea10ed9, 39a72b15.
- Acceptance re-run: `behaviours.ts` exists; `rg -c EscortMothership` prints 4; the world-level docking ends with `entityRemoved` and no `shipDestroyed`; jump-blocked, losing-flees-witchspace and repels-attacker assertions and the R3-M5 mutation pass; the property runs 200 cases per behaviour; typecheck and full lint clean.
