---
phase: 25-police-legal-status-bounty-and-rating
plan: 03
subsystem: simulation
tags: [law, legal-status, fines-mark, ship-control, world-view, hyperspace]

requires:
  - phase: 25-police-legal-status-bounty-and-rating
    provides: "25-01: src/sim/law/legal-status.ts with markOffender and mayBeMarkedAsOffender; 25-02: the measured 4/5 rounding"
  - phase: 24-loot-scooping-and-jettison
    provides: "PlayerStanding in the combat state, saved in v6; noteLostTarget in src/sim/world/lost-target.ts"
provides:
  - "PlayerLaw (src/sim/law/legal-status.ts) and NpcStepFacts.playerLaw: the live combat state, not a copy"
  - "stepView (src/sim/world/view-impl.ts): the one maker of production views, with a required law argument"
  - "WorldView.markedForFines(id) for the player and for ships"
  - "PlayerCombatState.markedForFines: optional, hashed as |fine:true only when set, not saved"
  - "ShipControl.markOffender, reduceOffence and markTargetForFines, with the closed type ScriptOffence"
  - "assistedPolice, halveOnArrival, legalStatusWord, mayRaiseBountyProperty and the offence bits 7, 8 and 15"
  - "The halving of the legal status and the clearing of the fines mark on the tick of a jump"
  - "The police reset in a ship's own update"
affects: [25-04, 25-05, 25-06, 25-08, 25-09, 25-10, 25-11, 25-13, 25-16, 25-18]

actuals:
  tokens: 22964
  tasks: 3
  commits: 5
plan_head_before: 145c6922514684fd62be9a5614f6f38d831bae42
plan_head_after: a60e0f30255b67d2ec8f3e526b7b99a8c987af5c

tech-stack:
  added: []
  patterns:
    - "A production view is made by stepView, whose law argument is required, so a call site that forgets the standing does not compile"
    - "A script's write to a status is a closed offence name on ShipControl; the target rule is that of its own Oolite path"

key-files:
  created:
    - tests/sim/law/player-law-view.test.ts
    - tests/sim/law/arrival.test.ts
    - tests/sim/law/legal-status.property.test.ts
  modified:
    - src/sim/law/legal-status.ts
    - src/sim/combat/state.ts
    - src/sim/combat/step.ts
    - src/sim/combat/collide.ts
    - src/sim/combat/jettison.ts
    - src/sim/npc/stats.ts
    - src/sim/sim.ts
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/lost-target.ts
    - src/sim/world/step.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/sim/world/control.test.ts
    - tests/sim/ai/priority/replay.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - .planning/ROADMAP.md
    - CHANGELOG.md

key-decisions:
  - "The fines mark is not saved, so a Load in flight forgets it (PROJECT.md, FIDELITY E-359)"
  - "A dead player takes no law write; a docked one takes an offence but no fines mark, as Oolite's setBounty and markTargetForFines differ"
  - "markTargetForFines reads the bounty; Oolite's special legalStatus of a Thargoid or a rock is not ported, because the one caller never targets them"

patterns-established:
  - "Law writes on the player go through the step facts' playerLaw; a step without a combat state writes nothing"

requirements-completed: []

coverage:
  - id: D1
    description: "An NPC that thinks or handles an event in stepSim reads the player's live status and fines mark, and sees what another ship wrote earlier in the tick"
    requirement: LAW-01
    verification:
      - kind: integration
        ref: "tests/sim/law/player-law-view.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A hyperspace arrival halves the status and clears the fines mark; a dock, a launch and an ordinary tick change neither"
    requirement: LAW-02
    verification:
      - kind: integration
        ref: "tests/sim/law/arrival.test.ts"
        status: pass
      - kind: integration
        ref: "tests/app/session/save-controller.test.ts#should hold the halved status in the save made after a jump"
        status: pass
    human_judgment: false
  - id: D3
    description: "The fines mark is hashed only when set, repaired when corrupt and absent after a Load"
    requirement: LAW-02
    verification:
      - kind: unit
        ref: "tests/sim/combat/state.test.ts#serializeCombat on the fines mark (T-25-07)"
        status: pass
      - kind: integration
        ref: "tests/app/session/save-controller.test.ts#should load the status of an in-flight save without a fines mark (FIDELITY E-359)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A script can mark for a closed list of offences, reduce a status by a fifth and mark its target for fines; every other call writes nothing"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#the law writes refuse what they must (T-25-06)"
        status: pass
    human_judgment: false
  - id: D5
    description: "A police ship's own update sets its bounty to 0 and loses a police target, with an AI and without one"
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#the police reset of a ship's own update (ShipEntity.m:2141-2151)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Over any sequence of law operations the status falls only by an arrival, a help or a fine, and an offence never clears a bit"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/law/legal-status.property.test.ts"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 03: The Law Core and the Live Standing Summary

**Every ship's script now reads the player's real legal status, can change it only through three closed writes, and a hyperspace arrival halves it.**

## Performance

- **Duration:** about 45 min
- **Started:** 2026-12-08T22:49Z
- **Completed:** 2026-12-08T23:34Z (the local date was already 2026-12-09)
- **Tasks:** 3
- **Commits:** 5 (measured from the plan's base), before this SUMMARY

`actuals.tokens` is chars/4 over the diff without `FIDELITY.md`, as in 25-01: its table rows carry thousands of padding spaces.

## Accomplishments

- The combat state itself travels in the step facts as `playerLaw`. All five production views are made by `stepView`, which cannot be called without a law argument (K5).
- The player has a fines mark, `markedForFines`. Only a hyperspace arrival clears it (K3).
- `ShipControl` has `markOffender`, `reduceOffence` and `markTargetForFines`. Each follows the target rule of its own Oolite path, from the plan's table "The write paths". There is no general write of a bounty.
- A police ship that was marked is clean again at its own next update, and it loses a police target.
- A property test pins the three allowed falls, and the roadmap bullet names all three (K4).

## The rounding rule

The 4/5 reduction rounds to nearest, `Math.floor(x + 0.5)`, as measured in 25-02 (`tools/oolite-reference/README.md`, "Law measurement (Phase 25)"): 64 becomes 51, 7 becomes 6, and 1 and 2 stay. The halving is C's integer division: 7 becomes 3.

## Task Commits

1. **Task 1 (tracer): the live standing and the arrival**: `7f282577` (failing tests), `d2d574b4` (implementation, documents)
2. **Task 2: the closed law writes and the police reset**: `feda81c5` (failing tests), `d7402004` (implementation)
3. **Task 3: the property, the save proof and the roadmap sentence**: `a60e0f30`

## Failing tests first

- Task 1: 16 cases failed before the implementation, 8 in the two new law files and 8 in `state.test.ts`, `view.test.ts` and `step-options.test.ts`. One of them failed because the view member did not exist yet, the others on assertions. The cases that expect nothing to change passed at once.
- Task 2: 34 of 138 cases failed. Most failed because the control members did not exist; the three police-reset cases failed on assertions.
- Task 3: the tests passed at once, because Tasks 1 and 2 had built what they check. To see that they can fail, I broke the source for one run (the arrival rule tied to a launch, an offence XORed in instead of ORed). The property, the arrival cases and the save case failed. The "Load starts without the mark" case was not seen failing: no save field for the mark exists.
- Tracer gate: Task 1's verify command ran again in full on `d2d574b4` and passed before Task 2 changed any source file.

## Checks

| Check | Where | Result |
| --- | --- | --- |
| Task 1 verify on `d2d574b4` (76 files, 1778 tests; typecheck; FIDELITY contract against pin `7437f22`, 24 tests) | local, Docker | pass |
| Task 2 verify, first run | local, Docker | **exit 1**: two guards failed (deviations 1 and 2) |
| Task 2 verify, second run, the code of `d7402004` (83 files, 1797 tests; typecheck; lint) | local, Docker | pass |
| Task 3 targeted tests (5 files, 93 tests), typecheck | local, Docker | pass |
| Lint and the FIDELITY contract on `a60e0f30` | local, Docker | pass |
| Full unit suite, `a60e0f30` | remote | exit 0: 15,017 passed, 87 skipped |
| `test:acceptance`, `a60e0f30` | remote | exit 0 (21 tests) |
| `test:acceptance:collisions`, `a60e0f30` | remote | exit 0 (21 tests) |

`verify` and the browser specs were not run; the plan does not ask for them.

**Re-pins:** none. No twin hash, golden or recorded fixture moved.

## FIDELITY rows

- **E-358** (new, faithful): the halving and the cleared mark at an arrival.
- **E-359** (new, divergence): a Load of an in-flight save forgets the fines mark. It quotes the new Key Decision "The fines mark is not saved, so a Load in flight forgets it (K3, Phase 25)".
- Cited `src` lines in other rows were re-pointed where the code moved.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Duplicate] The police reset uses the existing `noteLostTarget`**
- **Found during:** Task 2
- **Issue:** My first version posted `shipTargetLost` itself in `step.ts`. `src/sim/world/lost-target.ts` (plan 24-15) already holds that function with the same arguments, and `ai-reachability.test.ts` failed because the manifest lists the files that post the event.
- **Fix:** The reset calls `noteLostTarget`. The manifest, which belongs to plan 25-04, is untouched. The header of `lost-target.ts` names the new caller.
- **Commit:** `d7402004`

**2. [Rule 3 - Blocking] The flight-mode guard lists `control-impl.ts`**
- **Found during:** Task 2
- **Issue:** `tests/guards/dead-mode-gates.test.ts` asks for a review and a new entry when a file starts to compare a flight mode. It is not in the plan's file list.
- **Fix:** Reviewed for all four modes and listed with the reason: "dead" takes no law write, "docked" takes no fines mark (`OOJSShip.m:3361`).
- **Commit:** `d7402004`

**3. [Rule 3 - Blocking] A case in `view-scanner.test.ts`**
- **Found during:** Task 1
- **Issue:** It expected the step facts of a pristine combat state to be an empty object. They now hold `playerLaw`. The file is not in the plan's list.
- **Fix:** The case asserts what its name says, that the ident target is absent.
- **Commit:** `d2d574b4`

The plan's ledger file for the commit count was not written, because the worktree hook refused the command. The count above is measured from the base commit that the orchestrator gave.

## Issues Encountered

None open.

## Known Stubs

None. No ship's script calls the three control writes yet; that is the work of the plans named below.

## Next Phase Readiness

- The station and engine marks (25-10, 25-13, 25-18) use `markOffender(status, offence)` after `mayBeMarkedAsOffender`. The police handlers use the control members.
- The replay's control in `tests/sim/ai/priority/replay.ts` records `markOffender` and `reduceOffence` as cross-ship effects (`2.markOffender seenByPolice`) and `markTargetForFines` as a call with the oracle's answer. `recordedCrossShipOf` does not translate the oracle's `setBounty` and `bounty` entries yet, so the first replay of a police handler that marks will report a difference until its plan adds that.
- `reduceOffence` does not ask who deserves it. The handler must check for a target that is not police, not a Thargoid and above 0 (`oolite-priorityai.js:5316-5320`).
- LAW-01 and LAW-02 are not complete with this plan: the offences in sight of police, the F5 word and the fine at docking come later. I did not edit REQUIREMENTS.md, STATE.md or the progress marks of ROADMAP.md.

## Self-Check: PASSED

All created files exist, all five commits are in the branch, no tracked file was deleted, and every count criterion of the three tasks was run and met.
