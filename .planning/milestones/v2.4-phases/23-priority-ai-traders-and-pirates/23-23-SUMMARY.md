---
phase: 23-priority-ai-traders-and-pirates
plan: 23
subsystem: sim/ai (the priority AI's trader tree and its whole-timeline replay)
tags: [ai-02, ai-03, d-16, d-19, d-21, priority-ai, oolite-port, replay, fast-check, trader-tree]
requires:
  - phase: 23-20
    provides: BEHAVIOURS, the replay harness's docking answers and nested-event window
  - phase: 23-21
    provides: the hit reactions and ident lock the responses read
  - phase: 23-22
    provides: RESPONSES, the composed handler sets, the import-order test
  - phase: 23-12
    provides: TREE_CONSTANTS keyed by tree id (trader, trader-courier, trader-smuggler)
  - phase: 23-15
    provides: setCommunicationsRole, communicate
  - phase: 23-16
    provides: CONFIGURATIONS
provides:
  - "src/sim/ai/priority/templates.ts: TEMPLATES (templateReturnToBase, templateWitchspaceJumpAnywhere, templateWitchspaceJumpOutbound) as frozen lists"
  - "src/sim/ai/priority/trees.ts: TREES and TREE_STARTS for trader, trader-courier and trader-smuggler; TRADER_TREE_IDS, traderTreeFor, traderCommsRole"
  - "src/sim/ai/priority.ts: PRIORITY_TABLES holds the trader trees and starts"
  - "tests/sim/ai/priority/replay.ts: replayTimeline (the per-think comparison unit, the residual list, explicit exclusions), oracleThinks, wakeTickOfSeconds"
  - "tests/sim/ai/priority/trees.replay.test.ts: every core and trader fixture replayed whole, the start by role, the trees' totality"
  - "engine.ts nearestStation: Oolite's findNearestStation (the nearest station body)"
affects: [23-24, 23-25, 23-33, 23.1]
actuals:
  tokens: 25700 # chars/4 over the realized diff (102,938 chars of git diff)
  tasks: 3
  commits: 4
plan_head_before: 6c4c81263a3c0c77dd78b411509e9daa3d4c4f66
plan_head_after: 576236bf
tech-stack:
  added: []
  patterns:
    - "Whole-timeline replay: one component and one scripted stream per ship from its start to the fixture's end, the recorder's per-tick order, inline self-delivery one deep and the per-think FIFO drain, compared think by think against the oracle's span of that think"
    - "The replay's control stands in for the world: Wegolite's own rules for the script-side target clear and standDownEscorts, the oracle's recorded answer and in-call events for every other answering or posting call"
    - "An injected list (a core scenario's setPriorities) takes the place of the ship's own tree in that ship's tables, so the tree constants (Oolite's parameters, which a new list keeps) stay"
key-files:
  created:
    - src/sim/ai/priority/templates.ts
    - src/sim/ai/priority/trees.ts
    - tests/sim/ai/priority/trees.replay.test.ts
  modified:
    - src/sim/ai/priority.ts
    - src/sim/ai/priority/engine.ts
    - tests/sim/ai/priority/replay.ts
key-decisions:
  - "The three trader tree ids share one list for trader and trader-courier (the same caution scan, oolite-traderAI.js:40); trader-smuggler has its own list with conditionScannerContainsTraderSmugglerEnemy (:49). Flags and friendly roles stay TREE_CONSTANTS, never state"
  - "sunskim-trader runs the plain trader tree: Oolite's script tests trader-smuggler and trader-courier only (:43, :52); traderTreeFor is the branch, for plan 23-24's spawn table"
  - "The start keeps the constructor's quirk: playerRoleAssessment runs (its draw and its intership write), then playerRoleKnown is set back to false, as :63 stores the function's undefined return"
  - "findNearestStation is the nearest station body (OOJSShip.m:2781-2805), not the main station: identical in a v2.4 system (one station), and it makes trader/hostile-station replay whole"
  - "The comparison unit: one think with what its own drain delivers; the residual is an oracle event nested at depth 1 or more to another ship that Wegolite delivers in the drain, matched by tick, sender, recipient and name. Only trader/repels-attacker has one (two shipTargetLost to its escorts at tick 61); every other fixture replays with an empty list"
  - "A ship whose exitSystem answers true leaves the replay (D-02's retireShip), as it leaves the world: losing-flees-witchspace's trader has no wake after its jump in the oracle either"
patterns-established:
  - "replayTimeline is the whole-tree harness plan 23-33 reuses for the escort tree and the D-16 replays: pass treeOf, the exclusions and the synthetic functions; the residual list comes back per fixture"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "The trader tree (oolite-traderAI.js) with its templates under three tree ids, wired through PRIORITY_TABLES; its start in Oolite's order replays core/first-wake and trader/calm-dock whole, and a start without playerRoleAssessment fails at the start's draws"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/trees.replay.test.ts#the trader starts and flies the calm-dock trace tick by tick (Task 1, tracer)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/import-order.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every core and trader fixture (26) replays think by think through the whole module: walk, draws, sets, calls, cross-ship effects, decoded parameters, handler set, wake and events to other ships; residuals pinned (repels-attacker only), the empty-list rule with its mutation, the one exclusion explicit and still differing, the module's own think leaving the same components"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/trees.replay.test.ts#every core and trader fixture replays whole (Task 2)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/trees.replay.test.ts#the explicit exclusion and the families replayed elsewhere"
        status: pass
    human_judgment: false
  - id: D3
    description: "Each trader-script role gets the tree Oolite's script gives it, each start sets its role's flags and comms role, the caution scan follows the role, and every tree's start and walk is total inside the v5 bounds (200 cases per tree)"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/trees.replay.test.ts#traderTreeFor (Task 3)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/trees.replay.test.ts#the trader trees' totality (Task 3, T-23-47)"
        status: pass
      - kind: unit
        ref: "tests/guards/ai-zone.test.ts"
        status: pass
    human_judgment: false
duration: about 41 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 23: The trader tree and the whole-timeline replay Summary

**Oolite's trader AI is frozen data under three tree ids with its start in Oolite's order, and a whole-timeline replay with the review's per-think comparison unit runs all 26 core and trader fixtures through the priority module tick by tick: 25 match with no residual, repels-attacker matches up to its two pinned escort losses, and jump-waits-for-escorts keeps its one explicit exclusion.**

## Performance

- **Duration:** about 41 min
- **Started:** 2026-12-02T13:36:51Z
- **Completed:** 2026-12-02T14:17:42Z
- **Tasks:** 3 of 3
- **Files:** 6 (3 created, 3 modified)

## Accomplishments

- **Templates and trees.** `TEMPLATES` holds `templateReturnToBase`, `templateWitchspaceJumpAnywhere` and `templateWitchspaceJumpOutbound` (`oolite-priorityai.js:6299-6466`) line for line. `TREES` holds the trader list (`oolite-traderAI.js:64-133`) under `trader`, `trader-courier` (the same list) and `trader-smuggler` (the smuggler caution scan). The functions are referenced by direct import; the top levels read only exported declarations of modules that never import them back (the import-order test covers both new files without an edit).
- **The start.** `TREE_STARTS[id]`: `playerRoleAssessment` (the constructor's `:63`) with `playerRoleKnown` set back to false, the flags and friendly roles as `TREE_CONSTANTS`, `setCommunicationsRole(commsrole, null)`, then `setPriorities(id)` with its `:578` draw. The tables reach the engine through the composition root only (`engine.ts` imports no table module).
- **`replayTimeline`** (`tests/sim/ai/priority/replay.ts`): every ship whose tree the tables hold runs from its start to the fixture's last tick on its own component and one scripted stream, in the recorder's per-tick order (starts, injections, wakes, ascending id; the harness throws on a tick that starts one ship and wakes another, where the step's single pass would differ). Self-addressed events are delivered inline one deep (`MAX_AI_INLINE_DEPTH`), every other event is queued and delivered by the per-think FIFO drain. Per think it compares the walk path and behaviour, the draws (stream index and value, the oracle's sites named on a difference), the ship sets, the ship calls, the cross-ship effects of the ship's script, the decoded parameters with `oolite_intership` and the defense targets, the handler set, the wake and the events posted to other ships. It returns the first divergence (tick, ship, site), the residual list, the excluded thinks with their first difference, and the oracle thinks it did not run.
- **The replays.** All 26 core and trader fixtures run whole, one test case per fixture file (a count against the directory), the scenarios' synthetic functions re-implemented in the test as `scenario.synthetic` defines them. The plain, courier and smuggler fixtures run under the tree their role selects. Running the module's own `think` instead of the harness's walk-recording copy leaves identical components on every fixture.
- **The start by role and totality.** `traderTreeFor` for every role the generated auto-AI map gives the trader script; the shared and role flags per start, the `trader` comms role (the pin's comms settings list no smuggler or courier personality), the role assessed with `this.playerRole` unset; the caution scan by role (a smuggler leaves a police ship and ignores a pirate, a plain trader the other way round); 200 generated cases per tree, start and walk total, every call addressed to the actor, the state inside the v5 bounds and stable under decode and encode.

## Task Commits

1. **Task 1: the trader starts and flies the calm-dock trace (tracer)** - `f52569a1` (feat)
2. **Task 2: every core and trader fixture replays whole** - `6ef51b06` (test, RED), `becd2b2e` (fix, GREEN)
3. **Task 3: the trader start by role and the totality of the trees** - `576236bf` (test)

Tracer gate (Task 1): the tracer's `<verify>` (`trees.replay.test.ts`, `import-order.test.ts`, 19 tests) and `tests/sim/ai` (24 files, 686 tests) were re-run green before Task 2.

## The fixes the replays found

| Fixture | Divergence | Fix (module that owns the function) |
|---|---|---|
| `trader/hostile-station` | tick 61, ship 1: a draw at index 2 (the trade-station pick) where the oracle drew none; the engine took the main station as the nearest station, Oolite the nearer pirate rock hermit | `src/sim/ai/priority/engine.ts` `nearestStation`: the nearest station body of the view's scan, as `ShipFindNearestStation` (`OOJSShip.m:2781-2805`); one station in a v2.4 system, so ordinary play is unchanged |

No fixture was edited. The trees and starts themselves needed no fix after the first run.

## Residuals (pinned per fixture)

| Fixture | Residual | Why |
|---|---|---|
| `trader/repels-attacker` | tick 61, 1 to 2, `shipTargetLost` | the escort-group walk (`:3522-3525`) clears escort 2's target; Oolite's `noteLostTarget` runs escort 2's handler inside the walk, Wegolite's `standDownEscorts` queues it for the per-think drain |
| `trader/repels-attacker` | tick 61, 1 to 3, `shipTargetLost` | the same for escort 3, in the walk's order |

Every other core and trader fixture replays with an empty residual list. A test checks that each pinned residual is an oracle event at depth 1 or more to another ship, and a mutation pins an extra residual on `trader/calm-dock` (which has no nested event to another ship) and sees the check fail.

## Exclusions and what is not replayed here

- **The one exclusion (explicit, tested):** `trader/jump-waits-for-escorts` ship 1 tick 61. The escorts are `STATUS_LAUNCHING` until tick 600, so Oolite's `conditionAllEscortsInFlight` is false and the trader flies 300 km ahead without the countdown; no AI-visible launch status exists before Phase 25 (todo `2026-12-02-ai-ship-status-launching-and-exiting.md`). The think still runs and the test asserts it still differs at tick 61 ship 1 (Wegolite starts the countdown and flies to the near clearance point, so the sets differ). Its later thinks (ticks 2462 and 4863) depend on it and are not compared; the result lists them as not replayed.
- **Not replayed here:** `trader/repels-attacker`'s escorts 2 and 3 run `oolite-escortAI.js` (plan 23-33's tree); the test pins them as the only ships a trader or core fixture does not replay. The escort and group fixture families are plan 23-33's, the pirate family Phase 23.1's (D-19); a test lists the fixture directories and fails on a new one.
- **Calls not compared as calls:** the view reads (`findNearestStation`, `threatAssessment`, `checkScanner`, `checkCourseToDestination`, answered by the view, the course checks as recorded), the defense-target writes (compared as the state they leave), and plan 23-20's two recorded cuts, `dockEscorts` (D-01 stand-in) and `dumpCargo` (Phase 24).

## Mutations

- A start without `playerRoleAssessment` fails `trader/calm-dock` at tick 0 on the draws (in the test).
- A residual pinned on `trader/calm-dock` fails the empty-list rule (in the test).
- Manual, reverted: the template docking entry's `reconsider: 30` as 31 fails 20 tests (the calm-dock, docking and core replays); `setPlayerRoleKnown(false)` dropped from the start fails `core/player-threat` and the three start tests; the smuggler tree given the plain caution scan fails both smuggler caution cases.
- Manual, reverted, and worth knowing: the same `reconsider` change on the trader list's own docking entry (entry 6, `conditionFriendlyStationNearby`) fails nothing, because no recorded walk reaches it. The recorded walks reach `[0,t,0]`, `[0,t,1]`, `[1]`, `[2]`, `[3,f,0]`, `[4,t,0,t,0]`, `[4,t,0,f,0]` and `[4,f,0]`; the main-planet and selected-station approaches of `templateReturnToBase`, the sun-skim entries, entries 5 to 7 and the `templateWitchspaceJumpAnywhere` entries are covered by the totality property only.

## TDD Gate Compliance

- **Task 2 RED** `6ef51b06`: 2 of 63 failed, the target "should replay trader/hostile-station think by think up to its pinned residuals" on `expected 'tick 61 ship 1 draws (oracle sites: none): [{"index":2,"value":0.375}] != []' to be 'none'`. Classifier: `RED_EVIDENCE_OK` (`target_test_failed`, TAP flat). Semantic assessment: the target ran and failed on its planned assertion, the replay's first divergence, for the intended reason (the port walked to the trade-station pick because its nearest station was the main station); the other failure is the same fixture under the module's own think. The assertion was rewritten as one line so the TAP report stays well-formed.
- **Task 2 GREEN** `becd2b2e`: 63 of 63.
- **Task 3:** unexpected GREEN. `traderTreeFor` and the starts by role were already built in Task 1, because the replay's default tree choice needs `traderTreeFor` and Task 1's three tree ids need their starts. The Task 3 tests were green on their first run; the three manual mutations above show they bite. There is no `feat`/`fix` commit for Task 3, so it has a `test(23-23)` commit only.
- **REFACTOR:** none.

## Files Created/Modified

- `src/sim/ai/priority/templates.ts` - `TEMPLATES`.
- `src/sim/ai/priority/trees.ts` - `TREES`, `TREE_STARTS`, `TRADER_TREE_IDS`, `traderTreeFor`, `traderCommsRole`; the `sunskim-trader` choice named in the header with its citation.
- `src/sim/ai/priority.ts` - `PRIORITY_TABLES` holds the trader trees and starts.
- `src/sim/ai/priority/engine.ts` - `nearestStation` as Oolite's `findNearestStation`.
- `tests/sim/ai/priority/replay.ts` - `replayTimeline`, `oracleThinks`, `wakeTickOfSeconds` and their types (additive; no existing helper changed).
- `tests/sim/ai/priority/trees.replay.test.ts` - the tracer, the 26 whole replays, the residual and exclusion checks, the start by role and the totality property.

## Decisions Made

See `key-decisions`. No FIDELITY.md row: the nearest-station fix moves the port onto Oolite's behaviour, and every other difference the replays meet is already recorded (D-01, D-02, the launching-status todo, the recorded cuts of plan 23-20). No PROJECT.md row. No CHANGELOG entry: AI ships stay off in ordinary play until Phase 23.1's switch-on.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The engine's nearest station was always the main station**
- **Found during:** Task 2
- **Issue:** `trader/hostile-station` diverged at tick 61: Oolite's `findNearestStation` picks the nearer rock hermit, the engine the main station.
- **Fix:** `engine.ts` `nearestStation` scans for the nearest station body (`OOJSShip.m:2781-2805`).
- **Files modified:** `src/sim/ai/priority/engine.ts`
- **Verification:** the fixture replays whole; `tests/sim/ai`, the world tests that run a priority AI (`launch`, `mutual-kill-ai`, `hit-reaction`) and the remote suite stay green.
- **Committed in:** `becd2b2e`

**2. [Rule 3 - Blocking] The harness had to retire a ship that jumped**
- **Found during:** Task 2
- **Issue:** `trader/losing-flees-witchspace` scheduled a wake at tick 2464 after the trader's successful `exitSystem` at 1863; the oracle has none (the ship left).
- **Fix:** the replay's control marks a ship whose `exitSystem` answers true as departed (D-02's `retireShip(id, "jumped")`): it thinks no more and hears nothing; a later oracle think of it would still fail the schedule check.
- **Files modified:** `tests/sim/ai/priority/replay.ts`
- **Committed in:** `6ef51b06`

---

**Total deviations:** 2 (1 bug in the port, 1 harness rule). **Impact on plan:** one fidelity fix in the engine, no scope change.

## Issues Encountered

- The worktree guard refuses some compound shell commands and heredocs; edits went through the Write and Edit tools and small Python scripts from the scratchpad.
- The TAP reporter's multi-line `actual` for an object made the RED report malformed for the classifier (as plan 23-20 met); the per-fixture assertion compares a one-line divergence string instead.

## Open questions (for the model consensus, not the owner)

- The replay follows plan 23-20's convention for calls that answer: their nested events come from the oracle's record. For a successful `exitSystem` that includes the leaving ship's own `shipWillEnterWormhole` (`WormholeEntity.m:298`), which Wegolite's D-02 stand-in does not post (the ship has left). The handler only clears the witchspace wormhole and the handlers of a ship that is gone, so no later think can see it; plan 23-25 or 23-33 may want the replay to drop that delivery and record the difference against the D-02 row instead.

## Verification

- Local (Docker): `tests/sim/ai/priority/trees.replay.test.ts` and `tests/guards/ai-zone.test.ts` (2 files, 195 tests); `tests/guards`, `tests/sim/ai` and `tests/oracles/ai` (63 files, 1,499 tests); `docker compose run --rm lint` (full, after the last code change) and `typecheck` clean.
- Remote (`~/.claude/scripts/wegolite-remote-run.sh run --rm -T test`, snapshot `576236bf`, equal to the worktree HEAD): `exit=0`, 375 s; 411 files passed, 1 skipped; 13,478 tests passed, 83 skipped (run twice, both exit 0; the first run's summary lines were cut by a `tail`).
- QUAL-12: not applicable; this plan touches no file under `src/sim/world/**`, `src/sim/npc/**` or `ships-npc.json`.
- No hash, snapshot, golden or fixture moved; no re-pin.

## For later plans

- **23-33:** `replayTimeline(fixture, { treeOf, exclusions, synthetic })` replays the escort tree: give `treeOf` the escort role, and `trader/repels-attacker`'s escorts become replayed ships (its two residuals then reach replayed recipients, whose drain-time handler runs are compared against the oracle's nested handler entries). The group fixtures' startup pairs exercise the "start one, wake another" guard; the harness throws there today rather than pick an order.
- **23-24:** spawn with `createPriorityAi(traderTreeFor(primaryRole), dueTick)`.
- **23-25:** the reachability tables can read `TEMPLATES` and `TREES`; the unreached tree entries listed under Mutations have no recorded walk.

## Known Stubs

None.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced, `.claude/skills/`); vitest and javascript-testing-expert (Skill tool).

## Next Phase Readiness

Plan 23-33 can add the escort tree and replay the escort and group fixtures with `replayTimeline`; plan 23-24 can map roles to the trader trees.

## Self-Check: PASSED

- Files found: src/sim/ai/priority/templates.ts, src/sim/ai/priority/trees.ts, tests/sim/ai/priority/trees.replay.test.ts.
- Commits found on HEAD (`git log 6c4c8126..HEAD`, 4 before this SUMMARY): f52569a1, 6ef51b06, becd2b2e, 576236bf.
- Acceptance re-run: `trees.ts` exists; `rg -c TREE_STARTS src/sim/ai/priority.ts` prints 4; `engine.ts` imports nothing from `./trees.js`; `rg -c traderTreeFor src/sim/ai/priority/trees.ts` is at least 1; the calm-dock replay compares the start and every think, and fails without `playerRoleAssessment`; one case per core and trader fixture file; the residual mutation fails; the property runs 200 cases per tree; typecheck and full lint clean.
