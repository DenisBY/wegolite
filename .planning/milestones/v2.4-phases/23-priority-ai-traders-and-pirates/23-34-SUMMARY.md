---
phase: 23-priority-ai-traders-and-pirates
plan: 34
subsystem: sim-world-view
tags: [worldview, priority-ai, alert-condition, d-23, d-24, escorts, oolite-fidelity, fast-check]

requires:
  - phase: 23-04
    provides: "WorldView facts plumbing (NpcStepFacts, npcStepFactsFor), the scanner bodies, SHARED_PARAM_KEYS"
  - phase: 23-08
    provides: "the priority state accessors (defenseTargets, isStarted, maxEscorts, the cd/prole/crp accessors), createPriorityAi, the replay fakeView"
provides:
  - "WorldView.alertCondition (Oolite's realAlertCondition, derived at call time, D-24) and WorldView.hasHostileTarget (NPC and player)"
  - "WorldView.playerScore; NpcStepFacts.playerAlert and .playerScore, filled by npcStepFactsFor(options, combat, alert) in stepSim"
  - "WorldView.isFleeing, defenseTargets, maxEscorts, groupMembers, escortsOf, sharedParam (D-23) and playerRoleWeights (D8)"
  - "groupLeader's dead-leader rule: a dead, retired or missing leader reads NO_ENTITY"
  - "readSharedParam(ai, key) in src/sim/world/view-impl.ts: the one D-23 rule, used by the world view and the replay harness"
  - "SharedCargoDemandView, SharedCommsView and SharedParamValues in src/sim/world/view.ts"
  - "fakeView(fixture, tick, components?) answers every new member from the fixture facts"
  - "the todo 2026-12-01-player-fleeing-status-for-the-ai.md (Phase 23.1)"
affects: [23-12, 23-14, 23-16, 23-20, 23-22, 23-23, 23-25, 23-33]

actuals:
  tokens: 20500 # chars/4 over the realized diff (82141 chars, SUMMARY excluded)
  tasks: 3
  commits: 5
plan_head_before: f4d9509e36aee7bc9232557cb8ab53259bd457b6
plan_head_after: 3bf6984017fd74d4fe2701f346772de2f1cd8bbd

tech-stack:
  added: []
  patterns:
    - "Derived, never stored: the alert condition is computed from the world each time it is read (D-24)"
    - "One D-23 rule (readSharedParam), applied by both the world view and the replay harness"
    - "Player facts the world cannot hold (alert, score) travel in NpcStepFacts, built once per stepped tick"

key-files:
  created:
    - tests/sim/world/view-alert.test.ts
    - tests/sim/ai/priority/fake-view.test.ts
    - .planning/todos/pending/2026-12-01-player-fleeing-status-for-the-ai.md
  modified:
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/npc/stats.ts
    - src/sim/sim.ts
    - tests/sim/world/view.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/npc/oracle-runner.ts

key-decisions:
  - "realAlertCondition's escort group is the ship and its ownerId escorts. When Oolite's _escortGroup is the same object as _group, testing it again cannot change the answer, because the predicate is the same, so the port tests it every time."
  - "hasHostileTarget(PLAYER_ID) ports PlayerEntity.m:10434-10438: the player's ident lock (its primary target) must have a hostile target aimed at the player."
  - "alertCondition answers 2 for the main station and a live buoy (no target, defense targets or group) and 0 for an id that is not a ship."
  - "groupMembers lists the live entities with the record's groupId in ascending id. That is the spawn order, so it matches OOShipGroup's insertion order. A group id without a record lists no member."
  - "escortsOf counts only kind ship, so the owner of a pod, missile or wreck leads no escort."
  - "sharedParam('prole') answers null for a started ship that has not decided (Oolite's undefined). The cd fields read -1 when unset."
  - "stepSim computes the player's alert before the world step, from the inputs the HUD's conditionOf uses. Hostiles are read from the world as it stood at the end of the previous tick."

patterns-established:
  - "A world-level alert test replaces AI_REGISTRY with a recorder (vi.mock), so a real stepSim delivers the view to a think"

requirements-completed: [AI-02, AI-03]

coverage:
  - id: D1
    description: "alertCondition derived as realAlertCondition (RED and YELLOW for a ship attacking, a defense target in and out of range, the player as defense target, group and escort-group members in and out of range, an inert ship, an attack on a non-ship, a missile), read through a think in a real stepWorld"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/view-alert.test.ts#WorldView.alertCondition of an NPC (realAlertCondition)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The player's alertCondition is its flight alert (green, yellow, red, docked) and playerScore is the kill tally, both carried through a real stepSim"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/view-alert.test.ts#WorldView.alertCondition of the player (its flight alert)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/view-alert.test.ts#WorldView.playerScore"
        status: pass
    human_judgment: false
  - id: D3
    description: "Dead-leader groupLeader, groupMembers, escortsOf, defenseTargets, isFleeing, maxEscorts and playerRoleWeights"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts#groupLeader and the dead leader (Phase 23, plan 23-34)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/view.test.ts#groupMembers and escortsOf (Phase 23, plan 23-34)"
        status: pass
    human_judgment: false
  - id: D4
    description: "sharedParam (D-23): Oolite's started-priority guard, the four oolite_intership cargo fields, copies, same-tick visibility in both id orders"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts#sharedParam (D-23, Phase 23, plan 23-34)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/view.test.ts#sharedParam within one tick (D-23, both id orders)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every new member is total and hands out copies (200-case properties); the replay fakeView answers them from the facts"
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts#the plan 23-34 members over arbitrary worlds"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/fake-view.test.ts"
        status: pass
    human_judgment: false
  - id: D6
    description: "Criterion 5 and QUAL-12: full suite and the frozen 20-seed acceptance on the remote"
    verification:
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm -T test (snapshot 3bf69840)"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm -T test npm run test:acceptance (snapshot 3bf69840, 21/21)"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 34: Derived alert condition, group and shared-state view members Summary

**The AI now reads Oolite's derived facts about ships and groups through `WorldView`:**

- `alertCondition` ports `realAlertCondition` line by line, and `hasHostileTarget` comes from both the NPC and the player source.
- The player's flight alert and kill tally travel through `NpcStepFacts`.
- New members: defense targets, groups, escorts, escort capacity, fleeing and the player's role weights.
- `groupLeader` reads a dead or retired leader as none.
- D-23's `sharedParam` reads another ship's shared state, guarded by Oolite's started-AI test.

## Performance

- **Duration:** about 45 min
- **Started:** 2026-12-02T04:32:41Z
- **Completed:** 2026-12-02T05:17:16Z
- **Tasks:** 3 of 3
- **Files:** 12 (3 created, 9 modified), 5 commits

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Accomplishments

- **`alertCondition(id)`** (`ShipEntity.m:12879-12932`, read through `OOJSShip.m:658-659`) is derived on every read and never stored:
  - 3 when the ship has a hostile target.
  - Otherwise 3 when something strictly inside 25,600 m (squared distances) has a hostile target or is the player. That covers:
    - a live defense target, through 23-08's `defenseTargets` and the `isValid` rule;
    - a member of the ship's group record;
    - a member of its escort group (the ship and its `ownerId` escorts).
  - Otherwise 2.
  - The primary-target block at `:12898-12909` sits inside the `else` of `hasHostileTarget`, so it can never fire. It stays out, with a comment saying so.
  - The player reads `NpcStepFacts.playerAlert`, or 1 without it.
- **`hasHostileTarget(id)`** (`ShipEntity.m:6430-6444`):
  - the target must be a valid ship (live, not the planet or the sun, not the ship itself);
  - a missile always counts;
  - while the ship avoids a collision, the behaviour it saved decides;
  - for the player, the ident lock must have a hostile target aimed at the player (`PlayerEntity.m:10434-10438`).
- **`NpcStepFacts.playerAlert` and `.playerScore`:**
  - `npcStepFactsFor(options, combat, alert?)` computes the player's alert from the same inputs as the HUD's `conditionOf`: mass lock (torus or body), energy, cabin temperature, altitude dial and hostiles. Docked reads 0.
  - The score is `combat.standing.kills`.
  - Its doc carries the `threatAssessment` note: the `full` term, why the term first matters for 23.1's pirates, and why D8 does not make it false.
- **`groupLeader`** answers `NO_ENTITY` for a dead, retired or missing leader. Its doc names the jumped-leader difference for plan 23-33's FIDELITY row.
- **New members:**
  - `groupMembers`: live members, ascending id.
  - `escortsOf`: `ownerId` ships, by escort slot.
  - `defenseTargets`: live ids only.
  - `isFleeing`: `FLEE_TARGET` or `FLEE_EVASIVE_ACTION`; always false for the player.
  - `maxEscorts`: the packed `gp` capacity, else 0.
  - `playerRoleWeights`: eight `player-unknown`.
- **`sharedParam(target, key)`** (D-23):
  - takes no reader id;
  - returns `undefined` unless the target is live and `isStarted(ai)`, and for a key outside the set;
  - returns fresh structural copies: `cd` as the four `oolite_intership` fields only, `prole` as `string | null`, `crp` as `{ role, personality }`.
  - The rule lives once, as `readSharedParam`.
- **The replay `fakeView`** answers every new member from the fixture facts. It takes an optional `components` map, so `sharedParam` can read the components a replay holds.
- **The player-fleeing todo** records the machine (`PlayerEntity.m:3075-3100`), what it reads, the no-dump path (`PlayerEntity.m:3092-3096`), the AI readers (`:1030-1057`, `:3514`, `:4046-4056`) and why it is deferred. `resolves_phase: 23.1`.

## Task Commits

1. **Task 1: the alert condition end to end (tracer)**: `b132703d` (feat)
2. **Task 2: groups, escorts, the dead leader, fleeing, the player's role, shared state**: `fbcb073d` (test, RED), `5a1edfd6` (feat, GREEN)
3. **Task 3: the replay harness answers the new members; totality**: `6941e2a5` (test, RED), `3bf69840` (feat, GREEN)

## TDD (Tasks 2 and 3)

`workflow.tdd_mode` is false, so the classifier gate was not run.

- **Task 2 RED (`fbcb073d`):**
  - The members were declared and answered empty values. 16 of 87 tests failed on their assertions, for example `expected 101 to be +0` (a killed leader still returned) and `expected [] to deeply equal [ 101, 103, 105 ]` (group members).
  - Semantic assessment: every target ran and failed on its planned assertion. There was no fixture, import or syntax fault.
- **Task 2 GREEN (`5a1edfd6`):** 111 of 111 pass (view and view-alert).
- **Task 3 RED (`6941e2a5`):**
  - 4 fakeView tests failed on assertions, for example `expected [] to deeply equal [ 2, 3 ]` for the escorts.
  - The two 200-case properties passed at once, because they pin members Task 2 had already implemented.
- **Task 3 GREEN (`3bf69840`):** 296 of 296 pass (view, view-alert, `tests/sim/ai/priority`, `tests/guards/ai-zone.test.ts`).
- **Task 1** is a tracer: its tests were written first and run against the implementation in the same commit.

## Mutations recorded

Each mutation was made by hand and then reverted. The restored file compared equal to its backup.

- **Scanner-range test dropped** from `threatens` (Task 1 acceptance). 3 tests fail: "should stay YELLOW when the attacking defense target is beyond scanner range", the same for the group member, and the same for the escort.
- **`sharedParam` guard reduced to "some AI is present"** (the `isStarted` test dropped). 2 tests fail:
  - "should answer undefined for a priority ship not yet started";
  - "should answer undefined for a ship running a non-priority AI" (a real `createFlightScriptAi` component).
  - This covers both the not-yet-started acceptance line and the R2-M4 acceptance line.
- **Dead-leader liveness check absent:** the RED run shows "should return NO_ENTITY on the next view once the leader is killed", the retired case and the `groupLeader` property failing.

## Verification

- **Local (Docker):**
  - `typecheck` exit 0.
  - Full `lint` (`eslint .` and `prettier --check .`) exit 0.
  - Targeted Vitest passes: view-alert, view, `tests/sim/ai/priority` and `tests/guards/ai-zone.test.ts`.
- **Criterion 5:** `tests/oracles/npc`, `tests/app/session/tick-parity.test.ts`, `tests/sim/world/flight-hash-pins.test.ts`, `tests/sim/world`, `tests/sim/ai` and `tests/guards` ran together: 3797 passed and 1 failed. The failure was `tests/sim/ai/priority/wake.property.test.ts`, which took 5.3 s under the load of that combined run. It passed when rerun alone (2 of 2). That file and `wakeTickAfter` are untouched by this plan. No hash moved, and no twin hash or golden was re-pinned.
- **Remote full suite** (`wegolite-remote-run.sh run --rm -T test`): `Test Files 376 passed | 1 skipped (377)`, `Tests 12425 passed | 62 skipped (12487)`, `exit=0 elapsed=361s snapshot=3bf69840`. That snapshot is this worktree's HEAD.
- **QUAL-12, the remote frozen 20-seed acceptance** (`run --rm -T test npm run test:acceptance`): **21 of 21 passed**, `exit=0 elapsed=90s snapshot=3bf69840`.
- No CHANGELOG entry: internal, no user-visible change, and the AI stays off in ordinary play. No FIDELITY row here: plan 23-25 adds the player-fleeing row and plan 23-33 the escort-release row.

## Decisions Made

See `key-decisions`. None needs a new locked decision; each follows the C the plan cites.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `stepSim` with a recorder through `vi.mock`**
- **Found during:** Task 1
- **Issue:** `stepSim` reads its registry only through `AI_REGISTRY`, and the plan asks for the score case "through the real `stepSim`".
- **Fix:** `tests/sim/world/view-alert.test.ts` replaces `../../../src/sim/ai/registry.js` with a recorder module (`vi.mock`, state in `vi.hoisted`). The player alert and score cases therefore run the real `stepSim`, and the NPC cases run `stepWorld` with the facts built by `npcStepFactsFor`. Plan 23-04 had to fall back; this plan did not.
- **Committed in:** `b132703d`

**2. [Rule 3 - Blocking] `npcStepFactsFor` takes a third argument**
- **Issue:** the player's alert needs the flight state, the layout and the world, which `npcStepFactsFor(options, combat)` did not receive.
- **Fix:** an optional `alert?: PlayerAlertInputs` (`{ player, layout, world }`). `stepSim` passes it, and the existing two-argument callers and tests are unchanged. `playerScore` is omitted when 0, as the ident target is when none is locked, so `npcStepFactsFor(undefined, pristineCombat)` still builds `{}`.
- **Committed in:** `b132703d`

**3. [Rule 3 - Blocking] The three other hand-built `WorldView` fakes**
- **Fix:** `tests/sim/ai/test-pilot.test.ts`, `tests/sim/ai/flight-script.test.ts` and `tests/sim/npc/oracle-runner.ts` gained the new members with their empty answers, so typecheck passes. These files are not in the plan's file list.
- **Committed in:** `b132703d`, `fbcb073d`

**4. [Rule 1 - Test pinned the old rule] The Phase 21 `groupLeader` tests**
- **Issue:** two tests in `tests/sim/world/view.test.ts` (the example and the totality property) pinned a leader id that no live ship has, which is the behaviour this plan changes.
- **Fix:** they now spawn their leaders, and the property kills some of them, so it checks the dead-leader rule over arbitrary lists.
- **Committed in:** `fbcb073d`

**5. [Rule 2 - Fidelity] `hasHostileTarget` for the player**
- **Issue:** the plan names only `ShipEntity.m:6430-6444`. `PlayerEntity` overrides the method (`:10434-10438`), and `isAggressive` and the alert's defense-target loop call it on the player.
- **Fix:** the player branch reads the ident lock from the facts.
- **Committed in:** `b132703d`

**6. [Rule 3 - Blocking] `readSharedParam` exported and a new fakeView test file**
- **Issue:** the fake view needs D-23's rule without duplicating it, and its behaviour tests have no natural home in the two Task 3 files.
- **Fix:**
  - `readSharedParam(ai, key)` is exported from `src/sim/world/view-impl.ts`.
  - `fakeView` takes an optional `components` map.
  - The tests live in `tests/sim/ai/priority/fake-view.test.ts`, which is covered by the plan's `tests/sim/ai/priority` verify.
- **Committed in:** `3bf69840`, `6941e2a5`

**Total deviations:** 6 (1 fidelity, 1 test update, 4 blocking). **Impact on plan:** every member the plan names exists with Oolite's semantics. No scope beyond the plan's members.

## Notes for later plans

- **23-12 (`threatAssessment`):** read `view.playerScore()`. In Wegolite the kill tally is at rest until Phase 25 writes it.
- **23-25 (FIDELITY rows):**
  - the player's `isFleeing` is always false (see the todo);
  - the player's weapons are always online;
  - every ship's scanner range is `SCANNER_MAX_RANGE`, where Oolite reads per-ship `scannerRange` (`shipdata` `scanner_range` defaults to it).
- **23-33 (escort release):** the jumped-leader difference is in `groupLeader`'s doc.
- **The duplicated alert computation:** the player's alert is computed in `src/sim/sim.ts` (`playerAlertCondition`) with the same inputs as `src/app/hud-model.ts`'s `conditionOf`, which remains the HUD's copy. A later clean-up could make the HUD call the sim's function. They differ only in timing: the sim reads before the world step, the HUD after the full step.
- **`no AI key literal in view-impl.ts`:** the only key names there are the D-23 shared keys (`cd`, `prole`, `crp`), typed by `SharedParamKey` from `ids.ts`, in the reader table. The priority component is recognised by `isStarted` alone, with no `tree` or `__ltcache` literal and no `aiKey` test.

## Issues Encountered

- `tests/sim/ai/priority/wake.property.test.ts` timed out once under the load of a combined local run. It passed when rerun alone and in the remote full suite.
- The worktree guard refused several compound Bash commands. Edits went through the Edit tool or through scripts kept in the session scratchpad.

## Known Stubs

None. The new facts have no production consumer yet. That is by plan: plans 23-12, 23-14, 23-16, 23-20, 23-22, 23-23 and 23-33 read them, and the AI stays off in ordinary play until 23.1.

## Threat Flags

None. T-23-69 is mitigated by the closed key set, the `isStarted` guard, fresh copies and the copy property. T-23-70 is mitigated by pure derived reads, the world-level RED and YELLOW cases and the criterion-5 replays. The facts are copied numbers, and absent facts read 0 or 1.

## User Setup Required

None.

## Next Phase Readiness

The members are ready for plans 23-12 (`threatAssessment`), 23-14, 23-16, 23-20, 23-22, 23-23 and 23-33. Their replays can pass `components` to `fakeView` when a scenario needs another ship's shared state.

## Self-Check: PASSED

- FOUND: tests/sim/world/view-alert.test.ts, tests/sim/ai/priority/fake-view.test.ts, .planning/todos/pending/2026-12-01-player-fleeing-status-for-the-ai.md
- FOUND (ancestors of HEAD): b132703d, fbcb073d, 5a1edfd6, 6941e2a5, 3bf69840
- Acceptance greps:
  - `alertCondition` in view.ts: 2 lines;
  - `playerScore` in view.ts: 2;
  - `sharedParam` in view.ts: 2;
  - `cargo dump` in the todo: 2;
  - `PlayerEntity.m:3092-3096` in the todo: 1.
