---
phase: 23-priority-ai-traders-and-pirates
plan: 05
subsystem: sim
tags: [ai-events, kill-path, priority-ai, oolite-fidelity, d-13]

requires:
  - phase: 21-roster-state-shape-and-seams
    provides: the inert priority AI module and its `hs` params key (plan 21-07)
provides:
  - "notifyKill narrowed to Oolite's rule: only a killer whose target was the victim hears shipTargetLost (a = b = victim) then shipTargetDestroyed, its target cleared; shipKilledOther to every NPC killer"
  - "retireShip posts no AI event; tracking holders learn from their own steering"
  - "shipTargetLost from noteLostTargetAndGoIdle carries the held id in b (absent when none held)"
  - "priorityAi.onEvent dispatching by params.hs through PRIORITY_HANDLER_SETS (empty), and the priorityOnEvent factory"
  - "tests/guards/on-event-handlers: MAX_ON_EVENT_HANDLERS = 2"
  - "v2.3 Phase 15 criterion 1 edited to Oolite's rule (D-13)"
affects: [23-08, 23-11, 23-21, 23-22, 23-29]

actuals:
  tokens: 9200
  tasks: 2
  commits: 3
plan_head_before: 1c04fdc8c116079c568b71b979e1153609f7edbe
plan_head_after: d078712ce0ae305ef215ac71b797b877587d02bf

tech-stack:
  added: []
  patterns:
    - "Kill notifications follow Oolite's per-recipient rule (noteTargetDestroyed for the killer; third parties through their own steering)"
    - "Priority AI event dispatch: params.hs names a handler set; own keys only (Object.hasOwn)"

key-files:
  created: []
  modified:
    - src/sim/world/kill.ts
    - src/sim/world/retire.ts
    - src/sim/npc/target.ts
    - src/sim/npc/dispatch.ts
    - src/sim/world/step.ts
    - src/sim/ai/priority.ts
    - tests/guards/on-event-handlers.test.ts
    - tests/sim/world/kill.test.ts
    - tests/sim/world/retire.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/priority-params.test.ts
    - .planning/milestones/v2.3-ROADMAP.md
    - .planning/todos/completed/2026-11-18-narrow-kill-time-ship-target-lost.md

key-decisions:
  - "shipTargetLost's b is absent when the ship held no target or its own id (Oolite's primaryTarget is nil there and noteLostTarget skips its clears, ShipEntity.m:8725-8730, 8777)"
  - "priorityOnEvent(sets) is an exported factory so plan 23-11's table and the dispatch rule are testable; priorityAi.onEvent = priorityOnEvent(PRIORITY_HANDLER_SETS)"
  - "Tracking test holders use ATTACK_FLY_TO_TARGET / FLEE_TARGET, not ATTACK_TARGET: ATTACK_TARGET is a dispatcher that picks a sub-behaviour first and notices the loss one update later (as Oolite's behaviour_attack_target)"

patterns-established:
  - "A third onEvent handler must show it receives the kill and retire events exactly as Oolite delivers them before raising MAX_ON_EVENT_HANDLERS"

requirements-completed: [AI-02]

coverage:
  - id: D1
    description: "Kill-time shipTargetLost narrowed to Oolite's rule; killer order and target clear; third-party holders told once by their own steering"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/kill.test.ts#kill notifications (D-04, narrowed by Phase 23 D-13)"
        status: pass
      - kind: integration
        ref: "tests/sim/combat/kill.property.test.ts, tests/sim/combat/npc-vs-npc.scenario.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "retireShip posts no AI event; tracking holders hear one shipTargetLost on the next update"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/retire.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "priorityAi.onEvent dispatch by hs, total on any params and event; MAX_ON_EVENT_HANDLERS = 2"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts#priorityOnEvent, priorityAi.onEvent is total"
        status: pass
      - kind: unit
        ref: "tests/guards/on-event-handlers.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Phase 15 criterion 1 edited in .planning/milestones/v2.3-ROADMAP.md (D-13)"
    verification:
      - kind: other
        ref: "grep -c 'Phase 23 D-13' .planning/milestones/v2.3-ROADMAP.md -> 1; old wording -> 0"
        status: pass
    human_judgment: false

duration: 76min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 05: Kill-time shipTargetLost narrowed to Oolite (D-13) and the priority AI's onEvent Summary

**The kill path now tells only the killer, in Oolite's `noteTargetDestroyed` order (shipTargetLost with a = b = victim, shipTargetDestroyed, target cleared, then shipKilledOther), third-party and retire holders learn once from their own steering, and `priorityAi` gets a total `onEvent` that dispatches by `params.hs`, in the same commit that raises the tripwire to two handlers.**

## Performance

- **Duration:** 76 min
- **Started:** 2026-12-02T01:48:26Z
- **Completed:** 2026-12-02T03:04:00Z
- **Tasks:** 2
- **Files modified:** 24 (23 in the code commits plus this SUMMARY)

## Accomplishments

- `notifyKill` (`src/sim/world/kill.ts`): the holder broadcast is gone. A killer whose `nav.targetId` is the victim gets `shipTargetLost` (`a` = `b` = victim), then `shipTargetDestroyed` (`a` = victim), and its target becomes `NO_ENTITY` (Oolite `ShipEntity.m:11560-11562`, `8806-8813`, `8673-8676`, `8774-8797`); every NPC killer then gets `shipKilledOther` (`7758-7762`). The killer's behaviour is left alone, so one still tracking hears a second, target-less `shipTargetLost` from its steering on its next update and goes IDLE (R2-M8).
- `retireShip`: posts no AI event (third-party rule).
- `noteLostTargetAndGoIdle`: `a` unchanged; `b` = the held id (read before the clear), absent for none or the ship's own id. `SteerEvent` gained `b`, and `steerEntity`'s emit forwards it.
- `priorityAi.onEvent` = `priorityOnEvent(PRIORITY_HANDLER_SETS)`: reads `params.hs`, looks up an own key of the (empty, frozen) table, calls the set's own handler for `event.name`. `think` stays inert until 23-08.
- Guard raised to `MAX_ON_EVENT_HANDLERS = 2`, rule names D-13 as settled and the next threshold, `ON_EVENT_TODO` points at the completed path.
- Phase 15 criterion 1 in `.planning/milestones/v2.3-ROADMAP.md` replaced with the plan's wording (cites "owner edit 2026-12-01, Phase 23 D-13").
- Todo `2026-11-18-narrow-kill-time-ship-target-lost.md` moved to `completed/` with a resolution note.

## Task Commits

1. **Task 1: narrowing, tests, criterion edit (tracer)** - `dbd862d7` (feat)
2. **Task 2 RED: failing onEvent tests** - `b62c7ead` (test)
3. **Task 2 GREEN: priority onEvent + tripwire raised to 2 + todo closed (one commit)** - `d078712c` (feat)

## Files Created/Modified

- `src/sim/world/kill.ts` - narrowed `notifyKill`, header rewritten with the Oolite lines
- `src/sim/world/retire.ts` - no holder broadcast; header cites D-13
- `src/sim/npc/target.ts` - `shipTargetLost` carries `b`
- `src/sim/npc/dispatch.ts` - `SteerEvent.b`
- `src/sim/world/step.ts` - emit forwards `b`; `drainAiEventsNow` doc updated
- `src/sim/ai/priority.ts` - `PriorityHandler`, `PRIORITY_HANDLER_SETS`, `priorityOnEvent`, `priorityAi.onEvent`
- `tests/guards/on-event-handlers.test.ts` - bound 2, three-module failure case
- `tests/sim/world/kill.test.ts`, `retire.test.ts`, `world-cadence.test.ts` - D-13 cases
- `tests/sim/ai/flight-script.test.ts` - double-delivery idempotence
- `tests/sim/ai/priority-params.test.ts` - dispatch and totality properties
- `tests/sim/combat/kill.property.test.ts`, `npc-vs-npc.scenario.test.ts` - holder invariant to Oolite's rule
- `tests/sim/npc/{attack-close,attack-evade,evasive,flee,fire-route,target}.test.ts`, `attack-support.ts` - `b` in the expectations; event capture records events verbatim

## Decisions Made

See `key-decisions` in the frontmatter. None needs a new locked decision; D-13 and its Key Decisions row (plan 23-01) cover the behaviour.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `b` needed a path through the steering emit**
- **Found during:** Task 1
- **Issue:** `SteerEvent` had only `a`, and `steerEntity` dropped every other field, so `b` could not reach the queue.
- **Fix:** `SteerEvent.b` (`src/sim/npc/dispatch.ts`) and the emit forwards it (`src/sim/world/step.ts`); neither file was in `files_modified`.
- **Verification:** kill.test two-holder case asserts `b: victim` on the delivered event.
- **Committed in:** `dbd862d7`

**2. [Rule 3 - Blocking] Tests outside the plan's file list pinned the old behaviour**
- **Found during:** Task 1 (criterion-5 run)
- **Issue:** `tests/sim/combat/kill.property.test.ts` required every holder to be told on the kill tick; `npc-vs-npc.scenario.test.ts` expected `[a, holdsB]` told at kill time and a target-less killer event; `world-cadence.test.ts` expected the Viper to hold the Sidewinder through the kill tick; eleven steering unit tests expected no `b`, and four test emit helpers stripped `b` whenever `a` was absent (which would hide it).
- **Fix:** The property now checks Oolite's rule: a killer that held its victim is told on the kill tick, and any other holder is told no later than the step that drops the dead id from its `nav.targetId` (only steering's `noteLostTargetAndGoIdle` clears it). The scenario expects `a: adder, b: adder` and the order `shipTargetLost, shipTargetDestroyed, shipKilledOther` for the Viper, and only the killer told at kill time. Cadence: held until `sidewinder.tick - 1`. Helpers record events verbatim, and the expectations gain `b`.
- **Committed in:** `dbd862d7`

**3. [Rule 1 - Accuracy] Stale comments**
- `drainAiEventsNow`'s note on double delivery and `priority.ts`'s "killShip never rewrites references" were rewritten for D-13.

**Total deviations:** 3 auto-fixed (2 blocking, 1 accuracy). **Impact:** all required by D-13. No scope creep.

## Criterion 5 (replays) and re-pins

`tests/oracles/npc`, `tests/app/session/tick-parity.test.ts`, `tests/sim/combat` and `tests/sim/world` were run on the D-13 change. **No twin hash, flight-hash pin, v5 hash or oracle moved**, so nothing was re-pinned. Only the behavioural assertions listed in deviation 2 changed, each for its measured cause: a third-party holder learns one update later, and a killer's target is cleared in the kill tick.

## Mutations (Task 1 acceptance)

Each mutation was run against `tests/sim/world/kill.test.ts`, then reverted, and the file was confirmed back to its committed bytes:

- **M1, the kill-time holder loop restored:** 9 tests fail, including the two-holder test ("tells only a live NPC killer...", "gives each third-party holder ... exactly one shipTargetLost").
- **M2, the killer's target left set:** 2 tests fail, the targeting-killer order test and the tracking-killer test.
- **M3, the kill path sets the killer IDLE:** 1 test fails, the tracking-killer test. That mutation would suppress Oolite's second event.

## TDD (Task 2)

- **RED** `b62c7ead`: 16 tests fail. The target assertions fail as planned: `expected 'undefined' to be 'function'` for `priorityAi.onEvent` in the registry test and the totality property, and `priorityOnEvent is not a function` for the dispatch cases, because the export did not exist yet. Semantic assessment: the onEvent tests failed because the entry was missing, not because of a fixture or syntax fault. `workflow.tdd_mode` is false, so the classifier gate was not run.
- **GREEN** `d078712c`: 27 of 27 in `priority-params.test.ts`; the Task 2 verify ran 151 of 151.
- **REFACTOR:** none.

## Verification

- Task 1 verify (kill, retire, flight-script): 108 of 108 locally.
- Task 2 verify (guards on-event and priority-unspawned, plus `tests/sim/ai`): 151 of 151.
- `docker compose run --rm typecheck` and `lint`: exit 0.
- Full suite on the remote (`wegolite-remote-run.sh run --rm test`, snapshot `d078712c`): 361 files passed, 1 skipped; 11596 tests passed, 16 skipped; exit 0.
- **QUAL-12 frozen 20-seed acceptance on the remote** (`npm run test:acceptance`, snapshot `d078712c`): **21/21 passed**, with every seed at stuck 0, frozen 0, aiFaulted 0, aiDropped 0 and hashFailures 0.
- Acceptance greps: the old criterion wording returns 0 matches, `Phase 23 D-13` returns 1, `b: ` in `target.ts` returns 1, and `MAX_ON_EVENT_HANDLERS = 2`. The completed todo exists.

## Issues Encountered

- A local `--reporter=json` run left a root-owned `.vitest/json/output.json` (the config's outputFile). It was removed through a container. Nothing was committed from it.
- A local `tests/sim/npc` run once timed out the attack-dispatch grid test under parallel load. It passed alone and on the remote.

## Open questions (for 23-11)

- The kill-credit tripwire (`tests/guards/kill-credit-consumers.test.ts`) does not fire yet: the handler table is empty and names no `shipKilledOther`. Plan 23-11, which adds that handler, owns the allow-list change (RESEARCH "Events and the Folded Todos").

## User Setup Required

None.

## Next Phase Readiness

Plan 23-08 can replace `think` and keep `onEvent`, and plan 23-11 fills `PRIORITY_HANDLER_SETS`. It applies `noteLostTarget`'s defense-target and aggressor clears from `shipTargetLost.b`.

Skills read: typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (project, forced); vitest and javascript-testing-expert (on demand, via the Skill tool).

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*

## Self-Check: PASSED
