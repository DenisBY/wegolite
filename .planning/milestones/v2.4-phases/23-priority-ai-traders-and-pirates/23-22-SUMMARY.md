---
phase: 23-priority-ai-traders-and-pirates
plan: 22
subsystem: sim/ai priority responses and the D-17 kill notification
tags: [priority-ai, oolite-port, responses, d-17, d-21, d-22, r2-h3, r3-m2, r4-m2, fast-check]
status: complete
requires:
  - phase: 23-11
    provides: HANDLER_SETS, STANDARD_SET_IDS, ResponseId, applyHandlers, the argument mapping, engine effects
  - phase: 23-35
    provides: requestHelpFromGroup, broadcastDistressMessage, offerToEscort, the script-side target clear
  - phase: 23-06
    provides: noteDistraction, writeShared
  - phase: 23-07
    provides: the trader, escort and group fixtures (attacked-while-docking, attacker-distracted, help-self, ...)
  - phase: 23-12
    provides: the helpers (allied, threatAssessment, respondToThargoids, cruiseSpeed, ...)
  - phase: 23-15
    provides: communicate, noteCommsHeard, broadcastDistressMessage helper, COMMS_SETTINGS
  - phase: 23-16
    provides: the eval-replay decoding of the witchspace and docking parameters
provides:
  - "src/sim/ai/priority/responses.ts: RESPONSES (every ResponseId, frozen), STANDARD_KILL_ENTRY, RESPONSE_CUTS, CUT_FLAGS"
  - "PRIORITY_TABLES.handlerSets: HANDLER_SETS with the kill entry spread into every set of STANDARD_SET_IDS; PRIORITY_TABLES.responses: RESPONSES"
  - "RESPONSE_IDS gains expectWitchspace_shipTargetLost and standard_shipKilledOther; TREE_FLAG_NAMES gains the five response-side flags"
  - "kill-credit-consumers: a per-name allow-list, shipKilledOther in responses.ts only (D-17)"
  - "tests/guards/comms-killed-template.test.ts, tests/sim/ai/priority/import-order.test.ts, tests/sim/world/mutual-kill-ai.test.ts"
  - "replay harness: recordingControl/replayEval targetSets, replayRecorded module and wrapControl options (additive)"
affects: [23-17, 23-19, 23-20, 23-21, 23-23, 23-25, 23-33]
actuals:
  tokens: 35000 # chars/4 over the realized diff (140088 chars, code and tests; the SUMMARY excluded)
  tasks: 3
  commits: 5
plan_head_before: 74b3600a4976fdc52a3879346b12d90d63e5a909
plan_head_after: 5a75a505
tech-stack:
  added: []
  patterns:
    - "Responses replayed through the module's own event entry (handler set from the oracle's last handlers entry, engine effect, response) with nested self events delivered at the matching control call or target clear"
    - "A response is a recorded cut (a no-op with its reason in RESPONSE_CUTS) when its event has no producer in Phase 23; a flag whose branch has no control is in CUT_FLAGS, with a tripwire on the trees"
    - "A fragment exported by the one allowed file and spread by the composition root keeps a guarded name in one file"
key-files:
  created:
    - src/sim/ai/priority/responses.ts
    - tests/sim/ai/priority/responses.replay.test.ts
    - tests/sim/ai/priority/responses.property.test.ts
    - tests/sim/ai/priority/import-order.test.ts
    - tests/sim/world/mutual-kill-ai.test.ts
    - tests/guards/comms-killed-template.test.ts
  modified:
    - src/sim/ai/priority.ts
    - src/sim/ai/priority/handlers.ts
    - src/sim/ai/priority/flags.ts
    - tests/guards/kill-credit-consumers.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/eval-replay.ts
    - tests/sim/ai/priority/handlers.test.ts
    - tests/sim/ai/priority-params.test.ts
    - .planning/todos/pending/2026-11-18-mutual-kill-credit-symmetry.md
key-decisions:
  - "The kill response's id standard_shipKilledOther is listed in RESPONSE_IDS (handlers.ts): it is a response id, not the event name, and the guard and the plan gates match the event name as a whole word; the event key lives only in responses.ts' STANDARD_KILL_ENTRY"
  - "standard_playerWillEnterWitchspace and expectWitchspace_shipTargetLost are recorded cuts besides the scooping responses and trackPlayer_playerWillEnterWitchspace: the world is replaced at the player's jump, and only the assassin AI uses the pursuit branch"
  - "Branches gated by flags only other role scripts set (markOffenders, allowPlanetaryLanding, selfDestructAbandonedShip, patrolStation) are CUT_FLAGS, set by no tree, with a tripwire; the flags join TREE_FLAG_NAMES so a response can read them"
  - "Controls Phase 23 lacks (fireECM, setBounty, player.setPlayerRole, abortDockingForShip, the escape-pod self-destruct timer) are omitted where Oolite calls them, each commented; none has a producer or a tree in Phase 23"
  - "wormholeSuggested reads the hole's position from the view body of the event's `a`; plan 23-19 gives the follower's wormhole that position (or changes this read)"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "The attack responses (shipBeingAttacked with noteDistraction and the setTarget clear, shipAttackerDistracted, helpRequestReceived, shipTargetLost) reproduce every recorded eval"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/responses.replay.test.ts#the attack responses against the oracle (Task 1)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/responses.replay.test.ts#the target clear of a docking trader under attack (trader/attacked-while-docking, round-2 R2-H3)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/responses.replay.test.ts#the distraction of the old target (group/attacker-distracted, D-22)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The remaining trader, escort and docking responses: recorded evals replayed, unrecorded ones pinned by source-derived unit cases, cuts registered and inert, every response total"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/responses.replay.test.ts#the remaining recorded responses against the oracle (Task 2)"
        status: pass
      - kind: property
        ref: "tests/sim/ai/priority/responses.property.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "D-17: no shipKilledOther in a same-tick mutual kill, once per kill for a survivor on the standard and docking sets, the guard's per-name allow-list, the comms tripwire, the import order and the kill entry in exactly the standard-composed sets"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/mutual-kill-ai.test.ts"
        status: pass
      - kind: unit
        ref: "tests/guards/kill-credit-consumers.test.ts"
        status: pass
      - kind: unit
        ref: "tests/guards/comms-killed-template.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/import-order.test.ts"
        status: pass
    human_judgment: false
duration: about 3 h
completed: 2026-12-02
---

# Phase 23 Plan 22: The response components and the D-17 kill notification Summary

**Every `responseComponent_*` the trader and escort handler sets use is ported into a frozen `RESPONSES` table and replayed against the oracle through the module's own event entry. The response-side target clear and the `noteDistraction` call land at the oracle's points. The kill notification is handled under D-17: the event name lives in `responses.ts` alone, the composition root spreads its entry into every standard-composed set, and the guards prove that a same-tick mutual kill tells nobody.**

## Performance

- **Duration:** about 3 h
- **Started:** 2026-12-02 (worktree base 74b3600a)
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 15 (6 created, 9 modified)

## Accomplishments

- **`src/sim/ai/priority/responses.ts`.**
  - The attack responses (Task 1):
    - `standard_shipBeingAttacked` (`:5330-5502`), with the friendly-fire returns and their draw at `:5349`;
    - the station-target clear through `ctl.setTarget(self, NO_ENTITY)` (`:5374-5378`, R2-H3);
    - the target switch with `ctl.noteDistraction` before each switch (`:5445-5473`, D-22, the draws at `:5456` and `:5466` in that order);
    - the help call that always goes out (`escortGroup` always exists);
    - `standard_shipAttackerDistracted`, `standard_shipAttackedOther`, `standard_helpRequestReceived` and `standard_shipTargetLost`.
  - Task 2: every other standard response the sets use, the three docking responses, `escort_escortDock` and `escort_helpRequestReceived`.
  - Recorded cuts in `RESPONSE_CUTS`, each a no-op with its reason: both scooping responses, `trackPlayer_playerWillEnterWitchspace`, `standard_playerWillEnterWitchspace` and `expectWitchspace_shipTargetLost`.
  - `CUT_FLAGS`: `markOffenders`, `allowPlanetaryLanding`, `selfDestructAbandonedShip` and `patrolStation`. No tree sets them, and a tripwire fails on the first tree that does.
  - Task 3: `standard_shipKilledOther` (comms only) and the frozen `STANDARD_KILL_ENTRY`.
  - `ResponseId` and `HandlerSet` come in with `import type`. Neither `engine.ts` nor `handlers.ts` imports this file.
- **The composition root (`src/sim/ai/priority.ts`).**
  - `PRIORITY_TABLES.handlerSets` is `HANDLER_SETS` with `STANDARD_KILL_ENTRY` spread into every set of `STANDARD_SET_IDS`, each frozen. The root does not spell the event name.
  - `PRIORITY_TABLES.responses` is `RESPONSES`.
- **The replay (`tests/sim/ai/priority/responses.replay.test.ts`).**
  - Every recorded response eval of the trader, escort, group and core fixtures (75 evals, 12 responses) runs through `makePriorityAi(PRIORITY_TABLES)`'s `onEvent`. Each eval uses:
    - the handler set from the oracle's last `handlers` entry;
    - the wake and the comms clock rebuilt from the trace;
    - an overlay for the actor's own target writes.
  - The replay is compared with the oracle on the handler, draws, parameters, ship sets, control calls (including `noteDistraction`), comms, defense targets, threat reads, wake, the handler set after, and the last heard message.
  - A self-addressed event the oracle delivered inside a call is delivered at that call. A target clear's `shipTargetLost` is delivered at the `setTarget` call (the new opt-in `targetSets` of `recordingControl`).
- **Unrecorded responses.** No fixture records 14 of the ported responses (for example `shipAttackedOther`, the docking responses, `escort_helpRequestReceived`, `shipLaunchedFromStation`, the missile responses, and the station branch of `shipWitchspaceBlocked`). Unit cases on the `escort/mother-attacked` world pin them, with the expected values derived from the Oolite source lines cited in each test name.
- **Totality** (`responses.property.test.ts`): every response, 200 cases each, over generated targets, hostility, fleeing, energy, scanner, station, ECM, packed params, handler sets and arguments. None throws, and every control call names the actor.
- **D-17.**
  - `tests/sim/world/mutual-kill-ai.test.ts` covers:
    - a mutual kill (a laser kill and a ram kill in one tick, both id orders) runs no `shipKilledOther` handler;
    - a surviving killer hears each kill once, on the standard-only set and on the docking set;
    - one killer hears a laser kill and a ram kill;
    - a handler sees every victim of the tick already gone.
  - `kill-credit-consumers` gains a per-name allow-list (`shipKilledOther` in `responses.ts` only) and a header that cites D-17 and the "dead killers get no events" argument. Synthetic inputs show that `handlers.ts`, `priority.ts`, `engine.ts` and `world/step.ts` still fail, and that `shipTargetDestroyed` and `killer` still fail in `responses.ts`.
  - `comms-killed-template` fails on any `oolite_killed*` or `oolite-comms-killed*` key in the compiled table or in `COMMS_SETTINGS`.
  - `import-order` imports every priority file first in a fresh graph. It checks that the tables are whole, that no value at any depth is `undefined`, that every response id names a function, and that the kill entry is in exactly the sets that map `shipAttacked` to `standard_shipBeingAttacked`.
  - The mutual-kill todo gains its "Phase 23 check (D-17)" note and stays pending for Phase 25.

## Task Commits

1. **Task 1: the attack responses (tracer)**: `4c884794` (feat)
2. **Task 2: the remaining responses**: `af0f761a` (test, RED), `00f87c06` (feat, GREEN)
3. **Task 3: shipKilledOther under D-17**: `a692a374` (test, RED), `5a75a505` (feat, GREEN)

## Verification

- Task 1 verify: `responses.replay.test.ts` passed, 10/10. The tracer gate re-ran it before Task 2: ⚡ Tracer verified end-to-end, expanding.
- Task 2 verify: `tests/sim/ai/priority` and `tests/sim/ai` with `tests/guards` all pass (58 files, 1110 tests). Typecheck exits 0.
- Task 3 verify: the four named files pass (33 tests). The AI, guard and kill tests together pass (62 files, 1192 tests).
- The full `docker compose run --rm lint` (eslint and prettier) exits 0 after the last code fix, and so does `typecheck`.
- Full suite on the remote (snapshot `5a75a505` = HEAD): `Test Files 401 passed | 1 skipped (402)`, `Tests 13195 passed | 83 skipped (13278)`, `exit=0 elapsed=369s`.
- QUAL-12: not applicable. The plan touches only the AI zone and tests, not `src/sim/world/**`, `src/sim/npc/**` or `ships-npc.json`.
- Acceptance greps (at `5a75a505`):
  - `responses.ts` and `import-order.test.ts` are present.
  - `grep -c "D-17" tests/guards/kill-credit-consumers.test.ts` prints 4.
  - `grep -c "Phase 23 check"` on the todo prints 1.
  - The PCRE value-import gate on `responses.ts` prints nothing.
  - `rg '\bshipKilledOther\b' src/sim/ai/priority.ts src/sim/ai/priority/handlers.ts` prints nothing.

### Mutations (made by hand, then reverted from copies; `git status` clean afterwards)

- **`standard_shipBeingAttacked` drops the station target without the `setTarget` call (Task 1).** The replay of `standard_shipBeingAttacked` fails on the sets of `trader/attacked-while-docking` #52 and `trader/losing-flees` #52 (`sets [] != ["setTarget 0"]`). The order case fails as well: the nested `standard_shipTargetLost` no longer runs at the clear.
  - **The plan's "the wake differs" does not hold.** Without the clear, the harness still delivers the recorded `shipTargetLost` at the next matching call (`broadcastDistressMessage`), and both `reconsiderNow` calls fall in the same tick. So the wake is the same (tick 213). The sets and the order comparison catch the mutation.
- **The kill-entry spread moved into `handlers.ts` (Task 3).** `handlers.ts` imports `STANDARD_KILL_ENTRY` from `responses.ts` and spreads it in `composeStandard`. The import-order case "responses.ts first" fails with 7 problems: the fragment reads as missing in all seven standard-composed sets. Vitest's module transform turns the dead-zone read into an `undefined` property, not a throw.
- **The root spreads the fragment into the first id of `STANDARD_SET_IDS` only.** Every import-order case fails, and so do the docking surviving-killer case and the two-kill-sites case.
- **One `treeStarts` entry `undefined`** (`{ trader: undefined }`): every import-order case fails.
- **One response entry `undefined`** (`escort_escortDock`): every import-order case fails.

## TDD

`workflow.tdd_mode` is false (TDD_APPLICABLE task flags, no gate trip). The RED evidence below comes from the actual runs.

- **Task 2 RED (`af0f761a`).** 28 targeted replay and unit cases failed on their assertions. Examples: `escort_helpRequestReceived is not registered`, and "registered false != true" in every recorded eval of the eight remaining responses. `responses.property.test.ts` failed at import, because `CUT_FLAGS` and `RESPONSE_CUTS` did not exist yet.
  - Semantic assessment: the behaviour was missing, not broken by a fixture fault. The property file's load failure is a missing export of the planned module.
  - The first RED run showed that five recorded evals passed without any response registered, so the comparison was too loose. Before the RED commit it gained three checks: the response is registered, the handler set after the eval, and the last heard message.
- **Task 2 GREEN (`00f87c06`).** All replay, unit and property cases pass.
- **Task 3 RED (`a692a374`).** These cases failed on their assertions:
  - the four surviving-killer cases (`expected [] to deeply equal [ '101 heard 102' ]`);
  - every import-order case (7 problems, the kill entry missing);
  - the kill-entry set case.
  - The mutual-kill cases already passed: they pin "nobody is told", which must not change. The guard cases are the guard's own logic. The comms tripwire first failed on a vacuity floor set too high (15 keys, not more than 20); the floor was lowered to 10 in the RED commit.
- **Task 3 GREEN (`5a75a505`).** All pass.

## Decisions Made

See `key-decisions`. None needs a new locked decision.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Two earlier tests pinned the empty response table**
- **Found during:** Task 1 and Task 3
- **Issue:** `tests/sim/ai/priority/handlers.test.ts` (plan 23-11) expected `PRIORITY_TABLES.responses` to be empty and `handlerSets` to be `HANDLER_SETS`. Its dispatch-totality property drove `priorityAi`. `tests/sim/ai/priority-params.test.ts` (plan 23-05) asserted that `priorityAi.onEvent` touches no view or control. Real responses now read the view.
- **Fix:**
  - The table cases now expect `RESPONSES`, plus `HANDLER_SETS` with the kill entry.
  - The two dispatch properties run over the real handler sets with an empty response table, which was their original intent.
  - Response totality moved to `responses.property.test.ts`.
- **Commits:** `4c884794`, `00f87c06`, `5a75a505`

**2. [Rule 3 - Blocking] `flags.ts` outside the file list**
- **Issue:** the responses read `listenForDistressCall`, `markOffenders`, `allowPlanetaryLanding`, `patrolStation` and `selfDestructAbandonedShip`, which `TreeFlag` did not name.
- **Fix:** the five names were appended to `TREE_FLAG_NAMES`, and the doc comment says why. No tree sets them.
- **Commit:** `00f87c06`

**3. [Rule 3 - Blocking] Replay harness additions (additive)**
- **Fix:**
  - `recordingControl`/`replayEval` gained the opt-in `targetSets`. It matches a `setTarget` call against the recorded `target` set and delivers the self-addressed `shipTargetLost` recorded right after a clear. Only a clear runs `noteLostTarget` inside the setter.
  - `replayRecorded` gained `module`, which delivers on the replayed context, and `wrapControl`.
  - No existing call site changes behaviour, and the whole `tests/sim/ai` suite passes.
- **Commit:** `4c884794`

### Interpretation notes and gaps

- **`standard_shipAttackedOther` has no recorded eval.** No fixture records the event, so Task 1's "at least one eval of each of the five" holds for four. `shipAttackedOther` has a unit case instead: no `oolite_hitTarget` template exists, so it sends nothing and changes nothing, in Oolite as here.
- **Two extra recorded cuts.** The plan names the scooping responses and `trackPlayer_playerWillEnterWitchspace`. `standard_playerWillEnterWitchspace` is cut for the same reason (the world is replaced at the player's jump, so nothing posts the event). `expectWitchspace_shipTargetLost` is cut because only the assassin AI's pursuit branch uses it (`:4917-4921`) and no wormhole list exists. Both reasons are in `RESPONSE_CUTS` for plan 23-25.
- **The ram kill in `mutual-kill-ai`.** The ram's damage enters as the collision stage's `"scrape"` `HitRecord` (and the laser's as a `"laser"` record) through `resolveShots`' record input. The ledger, the kill loop and the one drain are the real path. The collision geometry is already pinned by `collision-stage.test.ts` ("two Kraits that kill each other in one ram").
- **The kill response id in `handlers.ts`.** `standard_shipKilledOther` is in `RESPONSE_IDS`, so `RESPONSES` and the composed sets stay fully typed. It is a response id, not the event name, and `\bshipKilledOther\b` does not match it. The event key appears only in `responses.ts`.
- **Hand-offs:**
  - **Plan 23-19:** `standard_wormholeSuggested` reads the hole's position from `view.body(a)`. The replay gives fixture wormholes a body at the opener's position. Plan 23-19 must post the follower's wormhole with a readable position, or change this read.
  - **Plans 23-17 and 23-20:** `docking_shipAchievedDesiredRange` reconsiders on every range reached. That is exact while the stand-in answers only APPROACH, BACK_OFF and the corridor stages. If the stand-in ever answers HOLD_POSITION, TRY_AGAIN_LATER or a refusal, the response must read the instruction.
- **Controls Phase 23 lacks.** The ports omit `fireECM`, `setBounty`, `player.setPlayerRole`, `abortDockingForShip` and the self-destruct timer where Oolite calls them, each commented. None has a producer event or a tree in Phase 23.

**Total deviations:** 3 auto-fixed (all blocking). **Impact:** no scope change. Nothing spawns a priority AI yet (`priority-ai-unspawned` guard), so no world moved and no hash or golden was re-pinned.

## FIDELITY row for plan 23-33 (D-17, text only; plan 23-18 owns FIDELITY.md in this wave)

> **Same-tick mutual kill: the kill notification (D-17).** Divergence. Oolite tells the killer that dies second in a frame: it is still alive when its victim dies first, so its `shipKilledOther` handler runs (`ShipEntity.m:7745-7762`, inside `getDestroyedBy`). Wegolite resolves every kill of a tick before the one drain that delivers the notifications, and a dead entity gets no event, so neither killer of a same-tick mutual kill is told. A surviving killer is told once per kill, as in Oolite. The handler is comms only, and no `oolite_killed*` template exists, so nothing a player sees differs today. `tests/guards/comms-killed-template.test.ts` fails on the first such template, where the credit (todo `2026-11-18-mutual-kill-credit-symmetry.md`, Phase 25 D11) is settled. Tests: `tests/sim/world/mutual-kill-ai.test.ts`.

## Known Stubs

- `PRIORITY_TABLES.trees` and `treeStarts` stay empty (plans 23-23 and 23-33), and nothing spawns a priority AI yet. The responses are reached only by tests until then.
- The recorded cuts in `RESPONSE_CUTS` are intentional, each with its reason, for plan 23-25's manifest.

## Threat Flags

None beyond the register. T-23-44 is mitigated by the per-name allow-list, the synthetic inputs and the three D-17 tests. T-23-84 by the composition root, the import-order test and its three mutations. T-23-45 by the totality property and the world's fault containment at `invoke`.

## Next Phase Readiness

- **23-23:** the trees and whole-tree replays can rely on `RESPONSES` and the composed sets, and can reuse the replay's `targetSets` and `module` options.
- **23-19, 23-17 and 23-20:** see the hand-offs above.
- **23-25:** `RESPONSE_CUTS` and `CUT_FLAGS` are the cut rows.
- **23-33:** the FIDELITY row above.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Self-Check: PASSED

- FOUND: src/sim/ai/priority/responses.ts, tests/sim/ai/priority/responses.replay.test.ts, tests/sim/ai/priority/responses.property.test.ts, tests/sim/ai/priority/import-order.test.ts, tests/sim/world/mutual-kill-ai.test.ts, tests/guards/comms-killed-template.test.ts
- FOUND (on this branch since 74b3600a): 4c884794, af0f761a, 00f87c06, a692a374, 5a75a505
- Acceptance criteria of all three tasks rerun at 5a75a505: pass (see Verification)
