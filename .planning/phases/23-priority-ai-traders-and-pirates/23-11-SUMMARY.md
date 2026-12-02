---
phase: 23-priority-ai-traders-and-pirates
plan: 11
subsystem: sim/world event delivery and sim/ai priority handlers
tags: [priority-ai, oolite-port, d-16, d-21, event-drain, fast-check]
requires:
  - phase: 23-08
    provides: makePriorityAi, PriorityTables, state.ts engine-side accessors, the replay helpers
  - phase: 23-05
    provides: priorityOnEvent and the empty handler-set table (deleted here)
provides:
  - "AiModule.drainAfterThink: a per-think drain from a queue watermark (D-16) and inline self-delivery (D-21)"
  - "MAX_AI_EVENTS_PER_TICK (16384) and MAX_AI_INLINE_DEPTH (1) in src/sim/world/limits.ts"
  - "World.aiTickBudget and World.aiInline: transient, never hashed or snapshotted; stepWorld resets the budget"
  - "inlineActorIs(world, id) in src/sim/world/world.ts, for plan 23-35's script-side target clear (R2-H3)"
  - "src/sim/ai/priority/handlers.ts: RESPONSE_IDS, ResponseId, HandlerSet, HandlerSetId, HANDLER_SETS, STANDARD_SET_IDS, applyHandlers, RESPONSE_ARGUMENTS, responseArguments, ENGINE_EFFECTS, applyEngineEffect, ResponseTable, PriorityResponse"
  - "PriorityTables.responses; PRIORITY_TABLES hands HANDLER_SETS and an empty frozen response table"
affects: [23-06, 23-15, 23-19, 23-20, 23-21, 23-22, 23-33, 23-35]
actuals:
  tokens: 24650 # chars/4 over the realized diff (98609 chars)
  tasks: 3
  commits: 5
plan_head_before: f4d9509e36aee7bc9232557cb8ab53259bd457b6
plan_head_after: 42a9f6a99a90c6e094786e8dba95ec6217fa4998
tech-stack:
  added: []
  patterns:
    - "Handler sets as frozen data (event name to response id), composed from the responsesAdd* builders; one composition step yields HANDLER_SETS and STANDARD_SET_IDS"
    - "Engine-side writes at delivery from a closed effect table, before the response"
    - "Inline self-delivery through a transient sink that invoke installs and restores"
key-files:
  created:
    - src/sim/ai/priority/handlers.ts
    - tests/sim/world/self-delivery.test.ts
    - tests/sim/world/ai-drain.property.test.ts
    - tests/sim/ai/priority/handlers.test.ts
  modified:
    - src/sim/ai/types.ts
    - src/sim/ai/priority.ts
    - src/sim/ai/priority/engine.ts
    - src/sim/world/step.ts
    - src/sim/world/world.ts
    - src/sim/world/limits.ts
    - src/sim/world/snapshot.ts
    - tests/sim/world/step.test.ts
    - tests/sim/ai/priority-params.test.ts
    - tests/sim/ai/priority/core.replay.test.ts
key-decisions:
  - "MAX_AI_EVENTS_PER_TICK = 16384: at least the 3 x 4096 a tick could dequeue before D-16, so no world without a drainAfterThink module meets it before a drain cap, and it covers a 256-ship help fan-out (512) and a 60-ship distress storm (3540) with their first replies. MAX_AI_EVENTS_PER_DRAIN (4096) and MAX_AI_EVENT_PASSES (8) stay per drain."
  - "The tick budget counts down (World.aiTickBudget); a drain takes min(per-drain remainder, tick remainder) per pass and drops and counts everything at or after its watermark once a bound is reached."
  - "An inline delivery spends one unit of the budget before the handler runs; a self event past the depth cap or the budget is queued as before (the drain then delivers or drops it)."
  - "Response arguments default to [a, b, n] with null for an absent field; commsMessageReceived is [n, a], helpRequestReceived [a, b], shipTargetLost [a]."
  - "Handler set ids: standard, approachDestination, docking, escort, witchspaceTrackPlayer, witchspaceJump, sunskim. Only the non-pursuit branch of responsesAddStandard is ported (only the assassin AI sets oolite_flag_witchspacePursuit)."
patterns-established:
  - "A module flag (drainAfterThink) selects the delivery rules; step.ts and world.ts never name an AI key"
requirements-completed: [AI-02]
coverage:
  - id: D1
    description: "Per-think drain (D-16): a flagged think's events reach a higher-id recipient before it thinks and a lower-id one right after the sender; unflagged modules keep today's timing"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/step.test.ts#per-think delivery (Phase 23 D-16)"
        status: pass
    human_judgment: false
  - id: D2
    description: "One per-tick budget shared by every drain and drainAiEventsNow; transient, unhashed, unsnapshotted, reset each tick"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/step.test.ts#should share one tick budget across the per-think drains and drainAiEventsNow"
        status: pass
      - kind: unit
        ref: "tests/sim/world/step.test.ts#should hash and snapshot a world the same whatever its tick budget holds"
        status: pass
    human_judgment: false
  - id: D3
    description: "Inline self-delivery (D-21) on the caller's context, never also queued, depth 1, budgeted, gated by the flag; inlineActorIs"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/self-delivery.test.ts"
        status: pass
      - kind: property
        ref: "tests/sim/world/ai-drain.property.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Handler sets as data, STANDARD_SET_IDS, applyHandlers, Oolite's argument mapping, engine effects before the response, the write-through case"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/handlers.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts#priorityOnEvent"
        status: pass
      - kind: unit
        ref: "tests/guards/kill-credit-consumers.test.ts (unchanged)"
        status: pass
    human_judgment: false
duration: about 75 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 11: Per-think drain, inline self-delivery and handler sets as data Summary

**A priority think's events now reach the next ships before they decide, a priority ship's own events reach it at the call on its own context, every drain of a tick shares one budget of 16384 events, and Oolite's `applyHandlers` is ported as frozen data that applies the engine-side writes before the response, with Oolite's arguments.**

## Performance

- **Duration:** about 75 min
- **Started:** 2026-12-02T04:31:38Z (worktree base f4d9509e)
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 14 (4 created, 10 modified)

## Accomplishments

- **D-16, the per-think drain (`src/sim/world/step.ts`).** `stepWorld` records the queue length before each think. After the think of a module that declares `drainAfterThink`, it delivers the events from that watermark on, and what their handlers post, in FIFO passes. Events queued before the watermark wait for the drain after the thinks.
- **The tick budget.** `MAX_AI_EVENTS_PER_TICK = 16384` lives in `limits.ts`, with its derivation. `World.aiTickBudget` is reset by `stepWorld` at the start of each tick. Every drain draws on it: the drain before the thinks, each per-think drain, the drain after the thinks and `drainAiEventsNow`. So does every inline delivery. Events past it are dropped and counted in `aiDropped`. The field is transient: it is not in `hashWorld`, not in `snapshotWorld`, and `restoreWorld` starts a fresh budget. `MAX_AI_EVENT_PASSES` and `MAX_AI_EVENTS_PER_DRAIN` still bound each drain.
- **D-21, inline self-delivery.**
  - When the running module declares `drainAfterThink` and has an `onEvent`, `invoke` installs a transient sink on `World` (`aiInline`): the actor id, a closure that calls `module.onEvent(ctx, event)` on the same `ctx`, and the inline depth. It restores the previous sink after the call, also when the call throws.
  - `postAiEvent` hands a well-formed event addressed to the sink's actor to the sink when the depth is below `MAX_AI_INLINE_DEPTH = 1` and the budget has a unit left. The event is delivered exactly once and never also queued. Otherwise it is queued as before.
  - `inlineActorIs(world, id)` is the read-only predicate for plan 23-35's script-side target clear.
  - The doc comments say that `drainAiEventsNow` shares the tick budget, and that a throw inside an inline handler is the caller's fault (one containment point, the caller's site).
- **`src/sim/ai/priority/handlers.ts` (a leaf: AI types and `state.ts` only).**
  - `RESPONSE_IDS`/`ResponseId`: the `responseComponent_*` names the sets use, without the kill entry.
  - `HANDLER_SETS`, composed from `responsesAddStandard` plus each behaviour's additions, each with its Oolite line:
    - `standard`;
    - `approachDestination` (`:2727-2733`);
    - `docking` (`:2953-2960`);
    - `escort` (`:3130-3140`, `:3476-3481`);
    - `witchspaceTrackPlayer` and `witchspaceJump` (`:3016-3057`);
    - `sunskim` (`responsesAddScooping`, `:3705-3710`).
  - `STANDARD_SET_IDS` comes from the same composition step.
  - `applyHandlers` writes `hs` only.
  - `RESPONSE_ARGUMENTS` and `responseArguments` map `a`, `b` and `n` to the JS handler's arguments.
  - `ENGINE_EFFECTS` and `applyEngineEffect` cover:
    - `shipAttacked` and `shipBeingAttackedUnsuccessfully`: the aggressor and the found target become `a`;
    - `helpRequestReceived`: the found target becomes `b`;
    - `shipWitchspaceBlocked`: the found target becomes `a`;
    - `shipTargetLost` with `b`: `b` is removed from the defense targets through `(id) => ctx.view.isValid(id)`, and the aggressor is cleared if it is `b`;
    - no row for either kill notification.
- **Engine and composition root.**
  - `priorityOnEvent(tables)` applies the engine effect first, then the active set's response with the mapped arguments. A response id with no function does nothing.
  - `PriorityTables` gains `responses`.
  - `makePriorityAi` returns a module with `drainAfterThink: true`.
  - `PRIORITY_TABLES.handlerSets` is `HANDLER_SETS`, and `PRIORITY_TABLES.responses` is a frozen empty table, which plan 23-22 fills.
  - Plan 23-05's `PRIORITY_HANDLER_SETS` and the function-valued `PriorityHandler`/`PriorityHandlerSet` types are deleted.

## Task Commits

1. **Task 1: per-think delivery within one tick budget (tracer)**: `27ec0365` (feat)
2. **Task 2: inline self-delivery and the bounded drain**: `feca2519` (test, RED), `2af6a6bd` (feat, GREEN)
3. **Task 3: handler sets, arguments and engine effects**: `786d28af` (test, RED), `42a9f6a9` (feat, GREEN)

## Verification

- **Task 1 verify:**
  - `tests/sim/world/step.test.ts`: 46/46.
  - The criterion-5 set (`tests/oracles/npc`, `tests/app/session/tick-parity.test.ts`, `tests/sim/world`, `tests/sim/ai`) and both named guards: 65 files and 3359 tests pass.
  - The tracer gate re-ran the verify before Task 2 and it passed.
- **Task 2 verify:** self-delivery, the drain property and step pass (59/59). Typecheck passes.
- **Broader local run after Task 2:** `tests/oracles/npc`, tick-parity, `tests/sim/world`, `tests/sim/ai`, `tests/sim/combat` and `tests/guards` all pass: 138 files, 4527 tests.
- **Task 3 verify:**
  - `tests/sim/ai`, `tests/guards/kill-credit-consumers.test.ts` (unchanged), ai-zone, on-event-handlers and priority-ai-unspawned: 14 files, 339 tests.
  - `docker compose run --rm lint` exits 0, and so does `typecheck`.
- **Full suite on the remote** (snapshot `42a9f6a9` = HEAD): `Test Files 377 passed | 1 skipped (378)`, `Tests 12409 passed | 62 skipped (12471)`, `exit=0 elapsed=358s`.
- **QUAL-12 frozen 20-seed acceptance on the remote:** **21/21 passed** (`npm run test:acceptance`, snapshot `42a9f6a9`, `exit=0 elapsed=93s`). Every seed has stuck 0, aiFaulted 0, aiDropped 0 and hashFailures 0. Thresholds and detectors are unchanged.
- **No world moved.** No twin hash, golden or oracle was re-pinned. The tick-parity and NPC oracle replays pass unchanged. No module in the registry declared the flag before this plan, and nothing spawns a priority AI yet.
- **Acceptance greps (all at `42a9f6a9`):**
  - `MAX_AI_EVENTS_PER_TICK` in limits.ts: 2; `MAX_AI_INLINE_DEPTH`: 1; `drainAfterThink` in types.ts: 1; `handlers.ts` present.
  - The kill-name `rg` gate on `src/sim/ai/priority` and `src/sim/ai/priority.ts` prints nothing.
  - The PCRE leaf-import gate on `handlers.ts` prints nothing.
  - `PRIORITY_HANDLER_SETS` appears nowhere in `src` or `tests`.
  - No `"priority"` literal in `step.ts` or `world.ts`.
- No CHANGELOG entry: internal, nothing spawns a priority AI, so no user-visible change. No FIDELITY row: plan 23-33 writes the D-16/D-21 row with the measured residual.

### Mutations (made by hand, then reverted; the files were restored from copies and `git status` showed only the intended changes)

- **Per-think drain disabled** (the flag check never true): 4 step tests fail, including both id orders and the shared-budget case.
- **Tick budget never reset by `stepWorld`:** "should give the next tick a fresh budget" fails.
- **The sink also queues the inline event (Task 2 acceptance, "never also queued"):** 9 tests fail, among them "should never also queue the inline event…" (`expected 1 to be +0`), the inline-order cases and the property.
- **`MAX_AI_INLINE_DEPTH` raised to 2:** the depth-cap case and the property (`deepestOwnFrame <= 1`) fail.
- **Engine effect applied only when a response handles the event (Task 3 acceptance):** 6 tests fail, including "should still set the aggressor and the found target for a hit the response ignores (friendly fire)".
- **`STANDARD_SET_IDS` cut to one id (R4-M2 acceptance):** the standard-set case fails.
- **The engine decodes the params before `reconsider` and writes them back after (R2-M7 acceptance):** the write-through case fails.

## TDD

`workflow.tdd_mode` is false, so the classifier gate was not run. The RED evidence below comes from the actual runs.

- **Task 2 RED (`feca2519`):**
  - 9 of 12 targeted tests failed on their assertions. Examples:
    - `expected [ 'think:before', 'think:after', …(1) ] to deeply equal [ 'think:before', …(2) ]`;
    - `expected 1 to be +0` for never-also-queued;
    - `inlineActorIs is not a function`.
  - Three cases already held under queued delivery: the unflagged case, the budget case and the forever case. They pin rules that must not change.
  - The property timed out at the default 5 s.
  - Semantic assessment: the inline cases failed because the behaviour was missing, not because of a fixture fault.
- **Task 2 GREEN (`2af6a6bd`):**
  - The property was made affordable before this commit:
    - a per-ship handler fuel;
    - determinism split into its own 25-case property;
    - 120 s timeouts.
  - The main property keeps 100 cases, each with a self-posting handler. Both properties run in about 7 s locally.
- **Task 3 RED (`786d28af`):**
  - 13 targeted tests failed on assertions, because the engine was not wired yet. Examples: the response not called, the aggressor not set, `PRIORITY_TABLES.handlerSets` not being `HANDLER_SETS`, and `drainAfterThink` undefined.
  - `handlers.ts` was on disk, uncommitted, during that run, so the pure data cases (names, composition, `STANDARD_SET_IDS`) passed in RED. They are part of the GREEN deliverable.
  - Semantic assessment: the behaviour tests failed for the missing wiring.
- **Task 3 GREEN (`42a9f6a9`):** 21/21 in handlers.test.ts. The same commit corrects one RED expectation: an event with no `RESPONSE_ARGUMENTS` row gets the documented default `(null,null,null)`, not `()`.

## Decisions Made

See `key-decisions`. None needs a new locked decision.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `src/sim/world/snapshot.ts` constructs `World`**
- **Found during:** Task 1
- **Issue:** `restoreWorld` builds the `World` literal, so the two new transient fields need initial values there. The file is not in `files_modified`.
- **Fix:** `aiTickBudget: MAX_AI_EVENTS_PER_TICK` and `aiInline: null` were added. Nothing is parsed or written to the snapshot.
- **Committed in:** `27ec0365`, `2af6a6bd`

**2. [Rule 3 - Blocking] Test tables outside the file list**
- **Issue:** `PriorityTables.responses` is a required member, so the two test table literals in `tests/sim/ai/priority/core.replay.test.ts` gained `responses: {}`.
- **Also:** plan 23-05's dispatch cases in `tests/sim/ai/priority-params.test.ts` build their tables as response ids plus a response table. All their assertions are unchanged, as the plan asks.
- **Committed in:** `786d28af`

**3. [Rule 1 - Test bug] Default-argument expectation**
- **Issue:** a RED expectation assumed no arguments for an event without a mapping row. The documented default is `a, b, n` with null.
- **Fix:** the expectation was corrected.
- **Committed in:** `42a9f6a9`

**Total deviations:** 3 auto-fixed (2 blocking, 1 test bug). **Impact:** no scope change.

### Interpretation notes

- **No `AI_EVENT_NAMES` append was needed.** Every name the four `responsesAdd*` builders and the trader and escort behaviours use already exists. Oolite's `shipBeingAttacked` is Wegolite's `shipAttacked`. `aiAwoken` and `shipDied`, which `applyHandlers` adds itself, are the think and the death, not events.
- **`commsMessageReceived(message, sender)` maps to `[n, a]`.** The message travels in `n`. Plan 23-15, which posts the event, must use that field or change the row.
- **The kill-credit allow-list was not changed** (round-2 R2-H1). No file of this plan names either kill notification, and the guard runs unchanged.

## Known Stubs

- `PRIORITY_TABLES.responses` is empty by plan: plan 23-22 ports the response functions. Until then a set's response id does nothing. The engine effects still apply.
- `PRIORITY_TABLES.trees` and `treeStarts` are still empty (plans 23-23, 23-33). Nothing spawns a priority AI yet (`tests/guards/priority-ai-unspawned.test.ts`).

## Threat Flags

None. T-23-22 is mitigated by the shared budget, the pass and per-drain caps, the depth cap and the property. T-23-23 by FIFO order and the caller's one stream, both pinned. T-23-63 by the hash and snapshot case. T-23-64 by the closed effect table over the recipient's own slots, with no kill row.

## Open questions

- **Tick-budget derivation.** The derivation counts a 256-ship help fan-out and a 60-ship distress storm with their first round of replies. Plan 23-15's comms fan-out and the 23.1 fight measurements should confirm that `aiDropped` stays 0 under real load (23-RESEARCH's distress-storm scenario).

## User Setup Required

None.

## Next Phase Readiness

- Plans 23-06 and 23-35: their self-addressed events are now inline for priority ships. Plan 23-35 gates its target clear on `inlineActorIs`.
- Plan 23-20: behaviours call `applyHandlers(ctx, id)` with a `HandlerSetId`.
- Plan 23-22: fill `PRIORITY_RESPONSES` and spread the kill entry into every set of `STANDARD_SET_IDS` in `src/sim/ai/priority.ts`.
- Plan 23-33: the D-16/D-21 FIDELITY row.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Self-Check: PASSED

- FOUND: src/sim/ai/priority/handlers.ts, tests/sim/world/self-delivery.test.ts, tests/sim/world/ai-drain.property.test.ts, tests/sim/ai/priority/handlers.test.ts
- FOUND (on this branch since f4d9509e): 27ec0365, feca2519, 2af6a6bd, 786d28af, 42a9f6a9
- Acceptance criteria of all three tasks rerun at 42a9f6a9: pass (see Verification)
