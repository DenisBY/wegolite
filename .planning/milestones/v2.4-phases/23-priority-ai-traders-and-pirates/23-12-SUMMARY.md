---
phase: 23-priority-ai-traders-and-pirates
plan: 12
subsystem: sim/ai (priority AI engine helpers and combat conditions)
tags: [priority-ai, oolite-port, replay, fast-check, d8, d-23, r2-m6]
requires:
  - phase: 23-08
    provides: engine, packed state, replay harness (replayEval, fakeView, recordingControl)
  - phase: 23-38
    provides: WorldView.threatAssessment, ShipView.maxSpeed, roleInCategory, the fakeView answers
  - phase: 23-15
    provides: communicate
  - phase: 23-35
    provides: ShipControl.requestHelpFromGroup
  - phase: 23-06
    provides: ShipControl.writeShared, noteDistraction
  - phase: 23-34
    provides: the derived alertCondition, hasHostileTarget, isFleeing, defenseTargets, groupLeader (weak), sharedParam, playerScore
provides:
  - "src/sim/ai/priority/helpers.ts: HELPERS (16 helpers by Oolite name), checkScannerWithPredicate, oddsAssessment, threatAssessment, playerRoleAssessment, shipInRoleCategory, cruiseSpeed, fineThreshold, friendlyStation, hostileStation, stationAllegiance, allied, ignorePlayerFriendlyFire, isAggressive, isFighting, isEscaping, respondToThargoids; the fact readers (targetOf, groupOf, leaderOf, escortGroupShips, statusOf, ...)"
  - "src/sim/ai/priority/conditions-combat.ts: COMBAT_CONDITIONS (13 conditions by Oolite name)"
  - "src/sim/ai/priority/flags.ts: TREE_CONSTANTS (the oolite_flag_* and friendly roles of the trader, trader-smuggler, trader-courier and escort trees), treeFlag, friendlyRoles"
  - "tests/sim/ai/priority/eval-replay.ts: replayRecorded (one recorded eval with its tree, intership and engine-side state), the Oolite-name decoders"
affects: [23-14, 23-16, 23-20, 23-22, 23-23, 23-25, 23-33]
actuals:
  tokens: 34300 # chars/4 over the realized diff (137351 chars)
  tasks: 3
  commits: 5
plan_head_before: d0b1790f58263ee75a25f17644458ea48593c208
plan_head_after: bd4e73fa
tech-stack:
  added: []
  patterns:
    - "Tree constants by tree id (flags.ts): a condition reads its tree's oolite_flag_* through params.tree, never a params slot"
    - "Recorded-eval replay: the entry state, the intership writes and the engine side (targets, defense targets, escorts) rebuilt from the trace, compared under Oolite's names"
key-files:
  created:
    - src/sim/ai/priority/helpers.ts
    - src/sim/ai/priority/conditions-combat.ts
    - src/sim/ai/priority/flags.ts
    - tests/sim/ai/priority/eval-replay.ts
    - tests/sim/ai/priority/conditions-combat.replay.test.ts
    - tests/sim/ai/priority/helpers.replay.test.ts
    - tests/sim/ai/priority/helpers.property.test.ts
    - .planning/todos/pending/2026-12-02-ai-ship-status-launching-and-exiting.md
  modified:
    - tests/sim/ai/priority/replay.ts
key-decisions:
  - "Tree flags live in a frozen TREE_CONSTANTS table keyed by tree id (src/sim/ai/priority/flags.ts), read through params.tree; plans 23-23 and 23-33 use the ids trader, trader-smuggler, trader-courier and escort the table already lists"
  - "Every live ship reads STATUS_IN_FLIGHT to the AI in Phase 23 (no production NPC launch, no witchspace-exit status); a todo with a tripwire on the first production launchFromStation caller (resolves Phase 25)"
  - "A held wormhole counts as no target in oddsAssessment (Oolite divides by 0); unreachable in the trader and escort reach because conditionInCombat is false for a wormhole target"
  - "MothershipUnderAttack answers false for a dead leader where Oolite would throw reading leader.defenseTargets (:1752)"
patterns-established:
  - "Helpers read Oolite's ship.X through small readers that answer for the player through the view's player members (ident target, legal status)"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "LosingCombat, InCombat, the odds conditions and the caution scan reproduce trader/losing-flees and trader/caution-scan draw for draw, with the engine's threat reads and the lastFleeing writes"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/conditions-combat.replay.test.ts#conditionLosingCombat (trader/losing-flees, :1573-1679)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/conditions-combat.replay.test.ts#checkScannerWithPredicate (trader/caution-scan, :689-728)"
        status: pass
    human_judgment: false
  - id: D2
    description: "threatAssessment's player term (R2-M6) is replayed on core/player-threat at both thinks"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/conditions-combat.replay.test.ts#threatAssessment's player term (core/player-threat, :1380-1394, round-2 R2-M6)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The remaining helpers match their recorded effects (91 starts' player-role draws and intership writes, cruise speed and fine threshold writes, the station conditions, the :998 draw) or Oolite-line cases where no fixture reaches them"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/helpers.replay.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "All 13 combat and escort conditions reproduce every recorded eval of the core, trader, escort and group fixtures (one launching eval excluded with its todo; SmugglerEnemy unreached, pinned as such)"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/conditions-combat.replay.test.ts#every combat and escort condition over the trader, escort, group and core fixtures"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every helper and condition is total over generated worlds and params, 200 cases each"
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/helpers.property.test.ts"
        status: pass
    human_judgment: false
  - id: D6
    description: "Lint, typecheck, the AI-zone guard and the full suite on the remote"
    verification:
      - kind: other
        ref: "docker compose run --rm lint; docker compose run --rm typecheck; tests/guards/ai-zone.test.ts"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test (snapshot bd4e73fa)"
        status: pass
    human_judgment: false
duration: about 150 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 12: Engine helpers and combat and escort conditions Summary

**The priority AI's odds, threat, scan and player-role helpers and the 13 combat and escort conditions the trader and escort reach are ported from `oolite-priorityai.js` (pin 7437f22) and reproduce every recorded eval of the core, trader, escort and group fixtures: results, draws in order, the engine's threat reads with their `full` flag, the parameter writes and the cache entries. A trader decides it is losing, and an escort that its mother is under attack or gone, exactly as Oolite did.**

## Performance

- **Duration:** about 150 min
- **Started:** 2026-12-02 (worktree base d0b1790f)
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 9 (8 created, 1 modified)

## Accomplishments

- **`helpers.ts`** (`HELPERS`, 16 entries by Oolite name):
  - `checkScannerWithPredicate`: the persistent `scan` slot, the current target first, the offset draw at `:705` (taken even for an empty scan), the match kept in `oolite_scanResultSpecific`.
  - `oddsAssessment` with Oolite's group, leader-group and escort-group sums, `conditionInCombat` choosing `full` for the target side, the truthy-cache quirk (`:1080`).
  - `threatAssessment`: the station flag's 1, `view.threatAssessment(ship, full)` (plan 23-38), and the player term `player.score ^ 0.33 / 10` while `this.playerRole` is not `player-unknown` (undefined after the constructor, plan 23-08's flag).
  - `playerRoleAssessment` (D8, D-23): the leader's role through `sharedParam(leader, "prole")`, its decision written through `writeShared(..., "prole", "role", ...)` (own field when the ship leads), draws at `:1184` and `:1200`, then the `playerRoleKnown` flag.
  - `shipInRoleCategory`: the player branch re-assesses once per long-term cache period and reads `view.roleInCategory(role or "")`; the NPC branch reads `view.shipInRoleCategory`.
  - `cruiseSpeed` (reads `maxSpeed`), `fineThreshold`, `friendlyStation`, `hostileStation`, `stationAllegiance`, `allied`, `ignorePlayerFriendlyFire` (draw `:998`), `isAggressive`, `isFighting`, `isEscaping`, `respondToThargoids` (`noteDistraction`, `setTarget`, `requestHelpFromGroup`, `communicate` in the JS's order).
- **`conditions-combat.ts`** (`COMBAT_CONDITIONS`, 13 entries): `CombatOddsTerrible`, `CombatOddsBad`, `InCombat`, `LosingCombat` (its two `communicate` sends), `MothershipInCombat`, `MothershipIsAttacking`, `MothershipUnderAttack`, `IsEscorting`, `AllEscortsInFlight`, `ScannerContainsShipNeedingEscort`, `ScannerContainsTraderEnemy`, `ScannerContainsTraderSmugglerEnemy`, `PiratesCanBePaidOff`.
- **`flags.ts`**: the tree constants by tree id (see Deviations).
- **Replay harness**: `eval-replay.ts` replays one recorded eval with the tree whose flags match the entry, the ship's and its group's `oolite_intership` rebuilt from the trace's `intership` entries, and the engine side (targets, defense targets, escorts after `dockEscorts` or an accepted offer) rebuilt from the trace's writes. `replay.ts`'s `fakeView` now answers the player ship of the facts as the player, drops dead and docked ships, and founds escort groups as Wegolite's world does; `restoreEntryState` restores the cached odds and `oolite_witchspaceflee`.

## Task Commits

1. **Task 1: the scanner helper and LosingCombat end to end (tracer)**: `2eb01ecd` (feat). Tracer gate: the `<verify>` was re-run before Task 2 and passed (end-of-phase mode, automated verify only).
2. **Task 2: the remaining helpers** (TDD): RED `18db537b` (test), GREEN `e09cfb41` (feat).
3. **Task 3: the escort and scanner conditions and the totality properties** (TDD): RED `2ada1a46` (test), GREEN `bd4e73fa` (feat).

## TDD

`workflow.tdd_mode` is false, so the classifier gate was not run; RED and GREEN commits are in order for both TDD tasks.

- **Task 2 RED (`18db537b`)**: 12 of 107 failed, each on the missing behaviour (`TypeError: cruiseSpeed is not a function` and the same for `friendlyStation`, `ignorePlayerFriendlyFire`, `allied`, `isAggressive`, `isEscaping`, `respondToThargoids`). Semantic assessment: the targets ran and failed because the helpers did not exist. The 95 that passed at RED replay helpers Task 1 had to port for `LosingCombat` (`hostileStation` needs `fineThreshold`, `stationAllegiance`, `shipInRoleCategory` and with it `playerRoleAssessment`): the 91 start replays, `fineThreshold`, `HostileStationNearby` and the player branch.
- **Task 3 RED (`2ada1a46`)**: 12 of 48 failed: the registry case and the sweeps of the seven unported conditions (`TypeError`), the `IsEscorting` and `MothershipUnderAttack` cases, and the `SmugglerEnemy` sweep, which had no recorded eval (now pinned as unreached). The properties of the Task 1 and 2 functions passed at RED.

## Mutations (made by hand, run, reverted; the files compared equal to their backups)

| Mutation | Failing tests |
|----------|---------------|
| Offset draw moved after the scan loop (Task 1) | caution-scan replay: `draws [] != [0.375]` |
| Player term dropped from `threatAssessment` | both `core/player-threat` tick 61 cases |
| `this.playerRole` read as the stored `prole` before the flag (so `player-unknown` before the first `shipInRoleCategory(player)`) | both `core/player-threat` tick 61 cases |
| Wrapper passes `!full` to `view.threatAssessment` | `trader/losing-flees` LosingCombat (`threat reads [{1,false},{2,false}] != [{1,true},{2,true}]`) and the player-threat cases |
| `cruiseSpeed`'s group factor 0.95 dropped | the slower-escort case |
| `playerRoleAssessment` ignores the leader | 32 follower starts (`trader/repels-attacker`, the escort and group fixtures) |
| `ShipNeedingEscort`'s `<=` made `<` | `escort/offer-accepted` tick 91 |
| `MothershipInCombat` ignores a fighting leader | `escort/mother-attacking` tick 31, both escorts |

## Helpers without a fixture of their own (plan 23-25's manifest)

The recorder logs no helper evals, so each helper is replayed where its effect was recorded. These have no isolating fixture and are pinned by cases whose expected values are read off Oolite's lines:

- `allied` (`:601-657`): its callers (`:2238`, `:3957`, `:4038`, `:5075`, `:5337`, `:5548`) never show its answer alone; cases on `escort/mother-attacked`.
- `isAggressive`, `isFighting`: replayed inside the mothership conditions; direct cases too.
- `isEscaping` (`:1040-1047`): called only by `behaviourDestroyCurrentTarget` (`:2926`); no fixture has a fast ship over 15 km away; two cases.
- `respondToThargoids` (`:1209-1237`): no Thargoid exists in v2.4; one case with a ship made a Thargoid.
- `ignorePlayerFriendlyFire`'s forgetting branch (draw under 0.5): one case on the recorded state with that draw.
- `conditionScannerContainsTraderSmugglerEnemy`: no fixture records an eval (`trader/smuggler-calm-dock` docks calmly); the sweep pins it as unreached.
- `checkScannerWithPredicate`'s `STATUS_EXITING_WITCHSPACE` skip and `reconsiderIn(5)` (`:710-722`): unreachable (status, below).

## Decisions Made

See `key-decisions`. None needs a new locked decision; the tree-constant table and the status reading are recorded as deviations.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] No home for the tree flags**
- **Found during:** Task 1
- **Issue:** `CombatOddsTerrible`, `LosingCombat` and others read `oolite_flag_*`; RESEARCH Pattern 1 makes them tree constants, but no module held them and the conditions only get `ctx`.
- **Fix:** `src/sim/ai/priority/flags.ts`, a frozen `TREE_CONSTANTS` table keyed by tree id (from `oolite-traderAI.js:33-61` and `oolite-escortAI.js:35`), read through `params.tree`. The replay picks the tree whose constants equal the entry's recorded flags and friendly roles and throws for an unknown set. Plans 23-23 and 23-33 should keep the ids `trader`, `trader-smuggler`, `trader-courier`, `escort`.
- **Files:** `src/sim/ai/priority/flags.ts`
- **Commit:** `2eb01ecd`

**2. [Rule 3 - Blocking] No ship status in `WorldView`**
- **Found during:** Task 1 (`checkScannerWithPredicate`), Task 3 (`AllEscortsInFlight`)
- **Issue:** Oolite reads `STATUS_EXITING_WITCHSPACE` (`:710-722`) and `STATUS_IN_FLIGHT` (`:2452-2482`); no view member gives a status.
- **Fix:** every live ship reads `STATUS_IN_FLIGHT` (`statusOf`), true of every ship the AI meets in Phase 23 (plan 23-18's launch has no production caller). The todo `2026-12-02-ai-ship-status-launching-and-exiting.md` (resolves Phase 25) and a tripwire on the first production `launchFromStation(` caller; the `trader/jump-waits-for-escorts` tick 61 eval (escorts launching) is excluded with that reason.
- **Commits:** `2eb01ecd`, `2ada1a46`, `bd4e73fa`

**3. [Rule 3 - Blocking] The replay harness could not reproduce the recorded state**
- **Found during:** Task 1
- **Issue:** the facts do not carry what the AI wrote during the run (targets, defense targets, dropped escorts), the eval entries do not carry `oolite_intership`, the fixtures' player ship was an ordinary ship to `fakeView`, and escort groups without a facts group were invisible.
- **Fix:** `eval-replay.ts` rebuilds the engine side and the intership from the trace; `fakeView` answers the player ship as the player (`ship` undefined, as the real view), drops `STATUS_DEAD`/`STATUS_DOCKED` ships and founds escort groups (`ShipEntity.m:1588-1592`, Wegolite's rule in `requests.ts`). Existing fake-view, comms and core replays pass unchanged.
- **Files:** `tests/sim/ai/priority/eval-replay.ts` (new, not in the plan's list), `tests/sim/ai/priority/replay.ts`
- **Commits:** `2eb01ecd`, `bd4e73fa`

**4. [Rule 3 - Ordering] Task 2 helpers ported in Task 1**
- `LosingCombat` calls `hostileStation`, which needs `fineThreshold`, `stationAllegiance` and `shipInRoleCategory` (and so `playerRoleAssessment`); they landed with the tracer, and their Task 2 replays passed at RED (see TDD). `ScannerContainsTraderEnemy` and `SmugglerEnemy` landed in Task 1 for the scan-offset mutation the tracer's acceptance asks for.

### Interpretation notes

- `oddsAssessment` with a held wormhole target answers 10 (no target); Oolite divides by 0. Unreachable in the trader and escort reach (`conditionInCombat` is false for a wormhole target). For plan 23-25.
- `MothershipUnderAttack` with a dead leader answers false; Oolite throws at `:1752`. For plan 23-25.
- `oddsAssessment` returns Infinity or NaN when the target side assesses to 0, as Oolite's JS does; the totality property asks for the cached number rather than a finite one.
- `stationAllegiance` answers "neutral" for a body the view gives no allegiance (only stations reach it in these trees); `allied` reads the view's derived allegiance where Oolite reads the station's `allegiance` property.

**Total deviations:** 4 auto-fixed (all blocking or ordering). **Impact:** no scope change; one new test-support file and one new todo.

## Verification

- Local (Docker): `tests/sim/ai/priority` and `tests/guards/ai-zone.test.ts` (12 files, 395 tests) pass; `lint` clean; `typecheck` clean.
- Remote full suite: snapshot `bd4e73fa` (equal to HEAD), `Test Files 391 passed | 1 skipped (392)`, `Tests 12926 passed | 83 skipped (13009)`, `exit=0 elapsed=367s`.
- QUAL-12: not due; only `src/sim/ai/**` changed (no `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`), and nothing spawns a priority AI yet.
- No CHANGELOG entry (no user-visible change) and no FIDELITY row here; the divergences above are listed for plan 23-25.

## Known Stubs

None. `statusOf` is a documented stand-in with its todo and tripwire (deviation 2).

## Threat Flags

None. T-23-24 (totality properties, 200 cases per function) and T-23-25 (draw counts and order per eval, the offset-draw mutation) are mitigated as planned.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Next Phase Readiness

- Plans 23-14, 23-16, 23-20 and 23-22 can import the helpers and conditions by name; `replayRecorded` replays their own evals the same way (extend `oolitePark` for new parameter names).
- Plans 23-23 and 23-33: start each tree with the ids `TREE_CONSTANTS` lists; the start sets `playerRoleKnown` back to 0 after `playerRoleAssessment` (it now sets it to 1).
- Plan 23-25: the manifest notes above and deviation 2's divergence.

## Self-Check: PASSED

- FOUND: the 3 source files, the 4 test files and the todo listed in `key-files`.
- FOUND on this branch (since d0b1790f): `2eb01ecd`, `18db537b`, `e09cfb41`, `2ada1a46`, `bd4e73fa`.
- Acceptance re-run: `conditions-combat.ts` present; `IsEscorting` appears 3 times in it; the properties run `numRuns: 200`; the four Task 1 mutations fail the replays (table above); `tests/guards/ai-zone.test.ts` passes; typecheck and lint clean.
