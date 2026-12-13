---
phase: 23-priority-ai-traders-and-pirates
plan: 08
subsystem: sim/ai (priority AI engine core)
tags: [priority-ai, oolite-port, d-24, replay-harness, fast-check, eslint]
requires:
  - phase: 23-03
    provides: the AI oracle schema and the core fixtures
  - phase: 23-04
    provides: the WorldView members the replay harness answers
  - phase: 23-05
    provides: priorityOnEvent and the empty handler-set table
  - phase: 23-36
    provides: wakeTickAfter and MAX_AI_TICK
provides:
  - "src/sim/ai/priority/engine.ts: makePriorityAi(tables), PriorityTables, startPriority, setPriorities, walkPriorities, reconsider, reconsiderCaches, resetReconsideration, reconsiderNow, reconsiderIn, getParameter, setParameter, distance, priorityOnEvent"
  - "src/sim/ai/priority/state.ts: the D-24 30-key list with sides, readState/writeState, isPriorityBuilt/isStarted, MAX_DEFENSE_TARGETS, engine-side and script-side accessors, caches, the constructor state"
  - "src/sim/ai/priority.ts: the composition root (PRIORITY_TABLES, priorityAi) and createPriorityAi(tree, dueTick, maxEscorts = 0)"
  - "tests/sim/ai/priority/replay.ts: loadAiFixture, fakeView, recordingControl, scriptedRandom, replayEval, restoreEntryState, wakeTimeline"
affects: [23-11, 23-12, 23-15, 23-17, 23-18, 23-19, 23-20, 23-22, 23-23, 23-24, 23-33, 23-34, 23-35]
actuals:
  tokens: 41000 # chars/4 over the realized diff (163512 chars)
  tasks: 3
  commits: 5
plan_head_before: 2c990d71d12baca81e8a931a3182dac88b3357da
plan_head_after: 9e6c257a3fedcc8734c98d5ac6df73100a476078
tech-stack:
  added: []
  patterns:
    - "Priority trees as frozen data with Oolite's entry field names; tables handed in through makePriorityAi (composition root)"
    - "Packed state by lifetime with typed per-entry accessors gated by side (engine: isPriorityBuilt, script/shared: isStarted)"
    - "Every wake through wakeTickAfter; earlier-wins is ShipControl.scheduleWake's rule"
key-files:
  created:
    - src/sim/ai/priority/engine.ts
    - src/sim/ai/priority/state.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/core.replay.test.ts
    - tests/sim/ai/priority/engine.property.test.ts
    - tests/sim/ai/priority-state.property.test.ts
  modified:
    - src/sim/ai/priority.ts
    - tests/sim/ai/priority-params.test.ts
    - eslint.config.js
    - tests/guards/ai-zone.test.ts
key-decisions:
  - "Fixture size: no codec for the AI fixtures. core/reconsider-bands.json (259 KB) parses with AiFixtureSchema and replays in about 100 ms; the replays read the recorded JSON as is. Revisit when a fixture passes about 1 MB or the suite's import time shows it."
  - "Entries keep Oolite's field names (preconfiguration, condition, notcondition, configuration, behaviour, reconsider, truebranch, falsebranch) so the tree ports in plans 23-23 and 23-33 read line for line against the role scripts."
  - "A priority AI's think on a component without a string tree does nothing but set nextThinkTick to MAX_AI_TICK (it never thinks again); on an unstarted one it runs the start; on a started one it clears the wake and reconsiders."
  - "findNearestStation (_reconsider :211) is the main station when valid, else 0: a v2.4 system has exactly one station, so this is Oolite's answer, not a divergence."
  - "getParameter/setParameter reach whole script-side keys only; mixed tuples (dock, refs, gp) and the shared keys have named accessors."
patterns-established:
  - "Write-through rule stated in the headers of state.ts and engine.ts (round-2 R2-M7)"
  - "def liveness rule: one rule, WorldView.isValid, passed as (id) => ctx.view.isValid(id)"
requirements-completed: [AI-02]
coverage:
  - id: D1
    description: "A priority ship starts on its due tick with Oolite's constructor state and the tree start, takes the :578 draw and wakes on the strict tick"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/core.replay.test.ts#setPriorities, the initialisation think, a priority ship in a real stepWorld"
        status: pass
    human_judgment: false
  - id: D2
    description: "walkPriorities reproduces _reconsiderList on core/walker (path, behaviour, call order, reconsider wake)"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/core.replay.test.ts#walkPriorities"
        status: pass
    human_judgment: false
  - id: D3
    description: "D-24 packing in 30 keys, engine-slot and script-slot accessors, the def liveness rule and bound, snapshot round trip"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority-state.property.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority-params.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Reconsideration timing and cache lifetimes match the four core timing fixtures; engine functions are total"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/core.replay.test.ts#reconsiderNow, reconsiderIn and the caches over a trader's wakes"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/engine.property.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "AI-zone lint admits ./priority/<name>.js at depth 1 and refuses ../priority.js at depth 2; the guard scans the outbound half"
    verification:
      - kind: unit
        ref: "tests/guards/ai-zone.test.ts"
        status: pass
      - kind: other
        ref: "docker compose run --rm lint"
        status: pass
    human_judgment: false
duration: about 90 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 08: The priority AI engine core Summary

**The priority AI now starts, wakes, walks and caches as `oolite-priorityai.js` does on all six core fixtures. A ship built by `createPriorityAi` thinks once at its due tick, runs Oolite's constructor state and its tree start, takes the `:578` draw and wakes on the strict-greater tick. Its state is packed into D-24's 30 keys, with typed engine-side and script-side accessors. A replay harness is ready for every port plan.**

## Performance

- **Duration:** about 90 min
- **Started:** 2026-12-02 (worktree base 2c990d71)
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 10 (6 created, 4 modified)

## Accomplishments

- **`src/sim/ai/priority/engine.ts`**
  - `makePriorityAi(tables)` builds the module over `PriorityTables` (`trees`, `treeStarts`, `handlerSets`).
    - `think` on an unstarted component runs `startPriority`.
    - `think` on a started one clears the wake and runs `reconsider`.
    - After every think, `nextThinkTick` is `MAX_AI_TICK`.
    - `onEvent` is plan 23-05's `priorityOnEvent`, moved here.
  - `startPriority` writes the constructor state (`:48-62`) and then runs `treeStarts[tree]`.
  - `setPriorities` stores the tree id, drops `hs`, and takes the `:578` draw unless given a positive delay.
  - `walkPriorities` follows `_reconsiderList`, `:84-195`. It returns the behaviour and the oracle-style path.
  - `reconsider` and `reconsiderCaches` cover:
    - `__cache` is cleared on every reconsideration.
    - `__ltcache` is cleared and restarted once its expiry tick (the first tick past start + 60 s) is reached.
    - The nearest station is refreshed.
  - Also: `resetReconsideration`, `reconsiderNow`, `reconsiderIn`, `getParameter`/`setParameter` (whole script-side keys) and `distance` (reads the cached position).
  - Every wake goes through `wakeTickAfter`. The header states the write-through rule and the composition-root rule.
- **`src/sim/ai/priority/state.ts`**
  - The D-24 key list (30 keys, no `alert`). Each entry records its shape, its side (identity, engine, script, shared or mixed) and its Oolite source.
  - `readState`/`writeState` are total and stay inside the v5 bounds.
  - `isPriorityBuilt` and `isStarted` are each defined once.
  - Engine-side accessors, gated on `isPriorityBuilt`:
    - aggressor, found target, message expiry, launch end and held-wormhole expiry;
    - escort capacity and dock instruction;
    - the `def` set (`addDefenseTarget`, `removeDefenseTarget`, `clearDefenseTargets`, `defenseTargets`, `isDefenseTarget`), with the liveness rule and `MAX_DEFENSE_TARGETS = 24`.
  - Script-side and shared accessors, gated on `isStarted`: the comm scalars and the player-role flag, the `cd` fields, `prole`, and `crp`.
  - The `__cache`/`__ltcache` layouts, with position, odds and docking-clearance helpers.
  - `writeConstructorState` resets the script-side and shared state and keeps `tree` and every engine-side key and entry.
  - The header states the side table, the write-through rule and the one liveness rule (`WorldView.isValid`).
- **`src/sim/ai/priority.ts`** is now the composition root: `PRIORITY_TABLES`, `priorityAi = makePriorityAi(PRIORITY_TABLES)`, and `createPriorityAi(tree, dueTick, maxEscorts = 0)`. It re-exports the key list, the sources and `priorityOnEvent`. `registry.ts` is unchanged.
- **`tests/sim/ai/priority/replay.ts`**
  - `loadAiFixture` and `fakeView` (every `WorldView` member, typed `WorldView`).
  - `recordingControl`, a Proxy that:
    - records every call;
    - returns the oracle's `returned` value;
    - delivers nested self-addressed events to the module's own `onEvent`, as D-21 and R2-H3 require;
    - applies the world's earlier-wins wake rule.
  - `scriptedRandom` (`ai` draws only).
  - `restoreEntryState`, which packs a recorded eval entry. It throws on an unmapped Oolite name and skips the `oolite_flag_*` tree constants.
  - `replayEval` and `wakeTimeline`, which runs the recorder's per-tick order: start, injections, wake.
- **Lint (round-4 R4-M1):**
  - `AI_ZONE_IMPORT_REGEX_DEPTH1` admits `./priority/<name>.js`.
  - `AI_ZONE_IMPORT_REGEX_DEPTH2` refuses `../priority.js` with a nested lookahead, and the depth-2 message names the composition root.
  - `tests/guards/ai-zone.test.ts` adds:
    - table entries, a positive `DEPTH1` probe and a negative `NESTED` probe;
    - the three new modules in "the real AI modules lint clean";
    - an outbound source scan: no file directly in `src/sim/ai/` except `priority.ts` imports or re-exports from `./priority/`.

## Task Commits

1. **Task 1: one ship's start end to end (tracer)**: `b53611b2` (feat)
2. **Task 2: D-24 packing, the engine-slot and write-through rules**: `82c28e5c` (test, RED) and `7bffe774` (feat, GREEN)
3. **Task 3: reconsideration timing, caches, totality**: `7a5c36e9` (test)
4. **Remote-suite fix**: `9e6c257a` (fix)

## Verification

- Task 1 verify:
  - `tests/sim/ai/priority/core.replay.test.ts`, `tests/guards/ai-zone.test.ts` and `lint` pass.
  - The four AI guards pass: ai-zone, on-event-handlers, priority-ai-unspawned and fire-decision-source (139 tests).
  - The tracer gate re-ran the verify before Task 2 and it passed.
- Task 2 verify: `priority-params`, `priority-state.property` and `tests/sim/world/snapshot.test.ts` pass (50 tests).
- Task 3 verify: `tests/sim/ai/priority` passes, and so do `typecheck` and `lint`.
- **Full suite on the remote:**
  - The first run (snapshot `7a5c36e9`) failed 2 tests:
    - `tools/ai-harness/dist-check.test.ts` found the oracle marker word, the Oolite controller class name, in two doc comments under `src/`;
    - the walk totality property, which took 2.5 s locally with lists nested three deep, failed on the loaded remote;
    - a local rerun of the property file also surfaced a counterexample in the reconsider properties at the last uint32 tick, where the test reference expected a wake that cannot exist.
  - All three are fixed in `9e6c257a`.
  - Rerun at snapshot `9e6c257a` (this worktree's HEAD): `Test Files 372 passed | 1 skipped (373)`, `Tests 12049 passed | 26 skipped (12075)`, `exit=0 elapsed=358s snapshot=9e6c257a`.
- **QUAL-12:** not due. `src/sim/ai/**` is not a QUAL-12 path, and nothing spawns a priority AI yet, so no world moves (plan `<verification>`).
- No CHANGELOG entry (internal, no user-visible change) and no FIDELITY row (no divergence).

### Mutations (made by hand, then reverted; the files compared equal to their backups)

- **First-wake strict `>` changed to `>=` in `wakeTickAfter`:** 4 replays fail. Examples:
  - "should take its first wake from one draw and wake on the oracle's strict tick (core/first-wake)": expected 61, got 60.
  - the walker timeline: `[60, 900]` against `[61, 901]`.
- **`createPriorityAi` sets `nextThinkTick` to `0xffffffff`:** the stepWorld case fails, because the ship never thinks.
- **The `./priority/` alternative dropped from the depth-1 regex:** the allow-list table case and the positive `DEPTH1` probe fail.
- **The `(?!priority\.js$)` lookahead dropped from the depth-2 regex:** the `NESTED` probe ("fails with the composition-root clause") and the pilots table case fail.
- **`src/sim/ai/registry.ts` gains `import { isStarted } from "./priority/state.js"`:** the outbound scan fails, received `["src/sim/ai/registry.ts"]`.
- **`launchEndTick` made script-side (gated on `isStarted`):** 3 tests fail, the unstarted-write property among them. Plan 23-18's launch would never end.
- **`writeConstructorState` also deletes `timers`:** the start-keeps-engine-slots case fails (expected 900, got 0), and the unstarted-write property fails too.
- **`addDefenseTarget` stops dropping dead ids:**
  - The example case fails, and so does the `def` bound property: "a write left a dead id" counted 1 where 0 was expected.
  - The first version of the property checked only the final length, with short histories, and did not catch this mutant.
  - It now uses histories up to 100 operations, a 32-id pool and weighted adds, and it checks after every write that no dead id is stored and that the list never passes 24.
- **`__ltcache` never expires:** the ltcache-expiry cache case fails.
- **`distance` ignores the cache:** the stale-cache-handler case fails, because the handler reads 27 km and flies.
- **`reconsiderIn` takes any delta (`>= 0`):** the `reconsiderIn` property fails with counterexample `[0, 0]`.

## TDD (Tasks 2 and 3)

`workflow.tdd_mode` is false, so the classifier gate was not run.

- **Task 2 RED (`82c28e5c`):** 9 tests fail with `TypeError: setLaunchEndTick is not a function` and similar errors, because the accessor exports did not exist yet. The 33 tests that passed already were the key list, the `alert` check, the bound mirrors and the `readState`/`writeState` property, which Task 1 had brought forward (see deviation 1). Semantic assessment: the target tests ran and failed because the behaviour was missing, not because of a fixture or syntax fault.
- **Task 2 GREEN (`7bffe774`):** 50 of 50. The commit also strengthens the `def` bound property after its first version missed a mutant (see the mutations above).
- **Task 3:** there was no RED. Task 1's tracer already had to implement `reconsider`, `reconsiderNow`, `reconsiderIn` and the cache lifetimes, because the think it ships cannot run without them. The Task 3 tests passed on first run. The mutations above show that they bite. Only a `test(23-08)` commit exists for Task 3.

## Decisions Made

See `key-decisions`. None needs a new locked decision.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The D-24 key list moved into Task 1**
- **Found during:** Task 1
- **Issue:** the start writes `__ltcache`, `comm` (three entries) and `crp`. That needs D-24's list, which Task 2 was to bring. Changing the think also breaks the old "inert think" totality test and the 28-key cap in `priority-params.test.ts`.
- **Fix:** Task 1 moved `PRIORITY_PARAM_KEYS` and `PRIORITY_PARAM_SOURCES` to `state.ts`, with the 30 keys and the per-key sides, and raised the cap to 30, citing D-24. The inert-think test became a totality property: it never throws, `nextThinkTick` is `MAX_AI_TICK` afterwards, and a component with no tree touches nothing. Task 2 added the accessors, the `def` rule and their tests.
- **Committed in:** `b53611b2`

**2. [Rule 1 - Bug] Oracle marker in `src/` doc comments**
- The dist-check guard forbids the Oolite controller class name under `src/`, so the comments now say "priority AI controller".
- **Committed in:** `9e6c257a`

**3. [Rule 1 - Test bug] Test reference at the last tick**
- At `nowTick = MAX_AI_TICK`, no later tick exists, and `wakeTickAfter`'s documented count of 0 means no wake. The properties' linear reference now expects none.
- **Committed in:** `9e6c257a`

### Interpretation notes

- **`replayEval` of the first wake:** `core/first-wake` records no eval entry for `setPriorities`. The replay therefore starts at a given point (tick 0) from the `:578` draw (index 1). Its whole start, the `:1200` draw included, is replayed through a test start whose first draw stands in for `playerRoleAssessment` on a lone ship. Plan 23-23 replays the real one.
- **The timing fixtures run the real trader tree, which is not ported yet.** Their replays use a stand-in list that copies the recorded paths:
  - `[4,t,0,f,0]`: the trade-station configuration with its `:4233` draw, then `behaviourReconsider`, which calls `reconsiderNow`;
  - `[4,t,0,t,0]`: `behaviourDockWithStation` with `reconsider: 30` (`oolite-traderAI.js:121-126`).
  - The `helpRequestReceived` handler is stood in by its no-hostile-target branch (`:5093-5107`).
  - Every recorded wake of all four fixtures is matched tick for tick: 16 + 2 + 1 + 1 ships.
- **`recordingControl`'s nested-event rule:** the oracle records a call after it returns, so the events nested in it come before its entry. The harness delivers the self-addressed events between the ship's previous consumed call entry at that tick and this one, at the shallowest depth among them. The current fixtures hold no self-addressed event, so this path is unexercised until plans 23-20 and 23-22.

**Total deviations:** 3 auto-fixed (1 blocking, 2 bugs). **Impact:** no scope change. The key list landed one task early.

## Known Stubs

- `PRIORITY_TABLES` holds no tree, no start and no handler set. This is by plan: plans 23-11, 23-22, 23-23 and 23-33 hand theirs in. Nothing spawns a priority AI yet (`tests/guards/priority-ai-unspawned.test.ts`).

## Threat Flags

None. The mitigations T-23-16, T-23-17, T-23-61, T-23-62, T-23-79, T-23-83 and T-23-86 are implemented as planned: the totality properties, wakes only through `wakeTickAfter`, the side-gated accessors, the 30-key cap, the write-through headers, the `def` bound property, and the lint and guard probes.

## Open questions

- **Accuracy sentinel:** `reconsiderNow` reads `ShipView.accuracy`. A ship whose accuracy is still `ACCURACY_UNRESOLVED` (-100, drawn lazily by the steering) would wait 11.1 s. Oolite draws accuracy at spawn. Plan 23-24 (spawn) should resolve accuracy before the first think, or the engine should treat the sentinel specially. Raised for 23-24 and the consensus; not changed here.
- **Fixture size:** no codec (key decision 1). `core/reconsider-bands.json` (259 KB) costs nothing measurable in the replays.

## User Setup Required

None.

## Next Phase Readiness

- Plan 23-11 can pass its `HANDLER_SETS` as `PRIORITY_TABLES.handlerSets` and add `responses` to `PriorityTables`. It can use `addDefenseTarget`/`removeDefenseTarget` with `(id) => ctx.view.isValid(id)`.
- Plans 23-12 to 23-23 can use `replayEval` with `kind: "eval"`, extending the name maps in `restoreEntryState` as they meet new parameters.
- Plan 23-17 has `setDockInstruction`, plan 23-18 has `setLaunchEndTick` and `createPriorityAi(tree, launchEnd)`, plan 23-19 has `setWormholeTargetUntil`, and plan 23-24 has `createPriorityAi(tree, spawnTick, maxEscorts)`.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Self-Check: PASSED

- FOUND: src/sim/ai/priority/engine.ts, src/sim/ai/priority/state.ts, tests/sim/ai/priority/replay.ts, tests/sim/ai/priority/core.replay.test.ts, tests/sim/ai/priority/engine.property.test.ts, tests/sim/ai/priority-state.property.test.ts
- FOUND (ancestors of HEAD): b53611b2, 82c28e5c, 7bffe774, 7a5c36e9, 9e6c257a
- Acceptance greps (rerun at 9e6c257a):
  - `\./priority/[a-z0-9-]+` 1;
  - `(?!priority\.js$)` 1;
  - engine.ts present;
  - `createPriorityAi` in priority.ts 2;
  - the `isStarted` definition only in `src/sim/ai/priority/state.ts:1`;
  - `MAX_AI_TICK` in engine.ts 5;
  - `export function makePriorityAi` 1;
  - no `../priority.js` import under `src/sim/ai/priority`;
  - `"alert"` absent from state.ts;
  - `MAX_DEFENSE_TARGETS = 24` 1;
  - "at most 8 ids" absent from src/sim/ai;
  - `isValid` in state.ts 4.
