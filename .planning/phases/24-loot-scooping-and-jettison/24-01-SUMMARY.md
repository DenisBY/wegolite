---
phase: 24-loot-scooping-and-jettison
plan: 01
subsystem: persistence
status: complete
tags: [save-v6, persistence, combat-state, held-pods, standing, zod, fast-check]

requires:
  - phase: 21-combat-state-and-hit-reaction
    provides: PlayerCombatState.standing (legal status, kill tally) and the pod commodity/amount fields
  - phase: 19-equipment-damage-and-repair
    provides: save v5, the shared semantic validator and the no-migration rule (D-11)
provides:
  - save v6 (SAVE_VERSION 6) with legalStatus, kills and the ordered pods list
  - PlayerCombatState.hold, the ordered held pods (index 0 the eject position), hashed with a pristine-omit hold part
  - combatFromSave, used by the F2 Load and the Continue
  - MAX_POD_AMOUNT 1,000,000 (the gram pod bound) and MAX_HELD_PODS 35
  - v6 semantics (docked pods corrupt, capacity, per-unit amounts) and the retired Phase 4 alias tolerance
  - MAX_SAVE_CHARS 73,728, measured at the v6 schema maxima
affects: [24-02, 24-03, 24-04, 24-05, 24-10, 24-12, 25]

actuals:
  tokens: 31300
  tasks: 2
  commits: 3
plan_head_before: a7808c152d6992b2dbd861e0116a96dc887cbcbb
plan_head_after: 4a5bb53b39d6416844900a9f511c4f818480f021

tech-stack:
  added: []
  patterns:
    - "A per-flight list that later saves join through the combat state: pristine-omit hash part, sanitizer repair, combatFromSave on both restore paths"

key-files:
  created:
    - tests/persistence/save-v6.test.ts (git mv from save-v5.test.ts)
    - .planning/todos/completed/2026-11-21-retire-legacy-equipment-alias-read-tolerance.md (git mv from pending)
  modified:
    - src/sim/combat/state.ts
    - src/sim/world/limits.ts
    - src/persistence/save.ts
    - src/persistence/autosave.ts
    - src/app/session/save-controller.ts
    - src/app/session/start-session.ts
    - src/main.ts
    - src/app/game-session.ts
    - tests/helpers/save-builders.ts
    - tests/helpers/v5-fields.ts
    - tests/persistence/autosave.test.ts
    - tests/persistence/restore-drift.test.ts
    - tests/persistence/save-v3.test.ts
    - tests/persistence/save.test.ts
    - tests/sim/combat/state.test.ts
    - tests/sim/combat/step.test.ts
    - tests/app/session/save-controller.test.ts
    - tests/app/session/start-session.test.ts
    - tests/app/session/station-controller.test.ts
    - tests/app/session/world-lifecycle.test.ts
    - tests/app/session/death-twin.test.ts
    - tests/app/session/death-flow.test.ts
    - .planning/PROJECT.md
    - CHANGELOG.md
  deleted:
    - tests/guards/legacy-equipment-alias.test.ts

key-decisions:
  - "Save v6 is one bump: legalStatus, kills and the ordered pods list; a docked save has no pods; no migration, so v5 and older are corrupt (Key Decisions row)"
  - "Saving keeps the player, not the world: NPCs are regenerated, standing, kills and held pods persist (Key Decisions row)"
  - "MAX_SAVE_CHARS rises from 65,536 to 73,728: the v6 worst case measures 50,274 characters, which would leave 23% headroom under 65,536 against v5's 28.6%; 72 KiB keeps 31.8%"
  - "The Phase 4 alias keys are refused in the reader and the writer gate alike and leave the production equipment allow-list; validateSaveSemantics loses its mode parameter"

requirements-completed: [SAVE-11]

coverage:
  - id: T1
    description: "Held pods and the standing round-trip through snapshot, encode, parse and combatFromSave; the hold is hashed only when non-empty and repaired by the sanitizer"
    verification:
      - kind: unit
        ref: "tests/persistence/save-v6.test.ts#held pods and the standing through a v6 save (tracer, D-02)"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/state.test.ts#sanitizeCombat on the held pods"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/state.test.ts#serializeCombat on the held pods"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/step.test.ts#the held pods through a stepped tick"
        status: pass
  - id: T2
    description: "v6 semantics: v5 corrupt, docked pods corrupt, capacity shared with the manifest, per-unit pod bounds, alloys pod read, aliases refused, encode-parse-encode identity for 0..35 pods"
    verification:
      - kind: unit
        ref: "tests/persistence/save-v6.test.ts#the held pods in a v6 save (D-02, T-24-01, T-24-03)"
        status: pass
      - kind: unit
        ref: "tests/persistence/save.test.ts#rejects a lone Phase 4 missile alias (retired with save v6)"
        status: pass
      - kind: unit
        ref: "tests/persistence/save-v6.test.ts#worst-case v6 save"
        status: pass
      - kind: e2e
        ref: "tests/e2e/save-load.spec.ts, tests/e2e/autosave.spec.ts, tests/e2e/core-loop.spec.ts (remote)"
        status: pass

duration: 51min
completed: 2026-12-07
---

# Phase 24 Plan 01: Save v6 Summary

Save v6 stores the player's legal status, kill tally and the ordered cargo pods held in flight (`PlayerCombatState.hold`). The pod bound is now 1,000,000 g. The validator refuses docked pods, over-capacity holds and out-of-unit amounts. The Phase 4 equipment alias tolerance is retired. `MAX_SAVE_CHARS` is raised to 73,728, measured at the v6 maxima.

## What was built

**Task 1 (516f9d8b): v6 shape and the held pods.**
- `PlayerCombatState.hold` is an ordered `HoldPod[]`; index 0 is the eject position. In Oolite a scoop inserts at index 0 (`ShipEntity.m:11343`), and `dumpCargoItem:nil` takes index 0 (`ShipEntity.m:10866-10900`).
- `MAX_HELD_PODS` is `BASE_CAPACITY_PODS + CARGO_BAY_PODS` (35).
- `serializeCombat` adds a `|hold:commodity,amount;...` part only when the hold is non-empty, so no existing twin hash moves.
- `sanitizeCombat` drops every invalid pod (bad key, amount out of 1..`MAX_POD_AMOUNT`) and caps the list at 35. A non-array becomes `[]`.
- `MAX_POD_AMOUNT` is widened from 255 to 1,000,000, Oolite's `GRAMS_PER_POD` (`PlayerEntity.h:1294-1297`). The pinned field cases are updated to match.
- `SAVE_VERSION` is 6, with `legalStatus` (0..`MAX_BOUNTY`), `kills` (0..`MAX_KILL_TALLY`) and `pods` (strict `{commodity, amount}`, at most 35).
- `snapshotForSave` takes the combat state.
- `combatFromSave` builds a pristine combat state carrying the saved standing and pods. It is used by the F2 Load (`save-controller.ts`) and the Continue (`start-session.ts`).
- `buildSnapshotInputs` reports not-ready while `ctx.core.combat` is missing.
- `save-v5.test.ts` was moved to `save-v6.test.ts` and gained the tracer round trips. All 31 `snapshotForSave` callers now pass the combat state.
- PROJECT.md Key Decisions has two new rows: "Save v6" and "Saving keeps the player, not the world". CHANGELOG has a breaking-change entry under Unreleased/Changed.

**Task 2 (8390e663): v6 semantics, alias retirement, the v6 names and the size bound.**
- `validateSaveSemantics` now checks the held pods:
  - a docked save with any pod is corrupt;
  - each pod's commodity must be in the tradeable allow-list;
  - each amount must lie within its unit's bound: exactly 1 for t, 1..1000 for kg, 1..1,000,000 for g;
  - `holdPodsUsed(manifest) + pods.length` must not exceed `capacityPodsFor(equipment, berths)`.
- The alias tolerance is retired:
  - `LEGACY_BERTH_ALIAS`, `LEGACY_MISSILE_ALIAS`, the read-mode branch, the `mode` parameter, the `profileFromSave` fold and `effectiveCount` are removed;
  - a private `RETIRED_COUNT_KEYS` set refuses both keys in the reader and in the writer gate;
  - `equipmentAllowLists` leaves them out;
  - the alias cases in `save.test.ts` and `autosave.test.ts` now expect a refusal, or were replaced;
  - the guard is deleted and its todo moved to `completed/` with a closing note.
- `SaveV5Schema`/`SaveV5` are renamed `SaveV6Schema`/`SaveV6` everywhere.
- `MAX_SAVE_CHARS` is raised to 73,728 (see below).
- New behaviour cases cover the listed refusals, the alloys, gold, platinum and gem-stone pods that must be read, and an encode-parse-encode identity: a fast-check property over 0..35 pods of any tradeable commodity with a random standing, plus fixed 0-, 1- and 35-pod cases.

## Assumption evidence

- **A-02 holds: a pod made from tonnes carries exactly 1 t.**
  - Oolite's `getRandomAmountOfCommodity` returns 1 for the TONNES unit (`Universe.m:3977-3996`). Only kg and g draw a larger amount; the largest draw is 34 (`Universe.m:3990-3994`).
  - In this build, `podAmountOf` (`src/sim/world/debris.ts:738`) gives tonnes 1, and `holdPods` in `cargo.ts` pushes one `{commodity, amount: 1}` per tonne.
  - So the validator's ton-pod bound is exactly 1, and a ton pod of 2 t is corrupt.
- **A-03 holds: nothing replaces the combat state on hyperspace, so the hold survives a jump.**
  - codebase-memory `trace_path` (inbound) shows `createPlayerCombatState` called only by `buildHudModel` (the HUD fallback), `save-controller.loadFromSave` and `start-session.startSession`.
  - `launchReset` and `dockReset` are called only from `stepPlayerCombat` ← `stepSim`, and neither touches `hold`. A test pins that dock and launch leave the hold unchanged.
  - The existing start-session source guard still holds: the combat state is created only at the two install points.

## Measured v6 maximum

- The worst case at the schema maxima (every field at its bound, worst-case escaping, 35 pods with 64-character keys holding 1,000,000) encodes to **50,274 characters**. At v5 it was 46,796.
- Under 65,536 that would leave 23.3% headroom, against the 28.6% the v5 figure had.
- The plan says to keep 65,536 only with the same headroom, so the limit is raised to **73,728 (72 KiB)**: 31.8% headroom, 23,454 characters (v5: 18,740).
- The test now asserts the headroom ratio is at least v5's. The `MAX_SAVE_CHARS` doc and the Key Decisions row record the measurement.
- An older build sees a v6 blob above its own 65,536 limit as oversized, sniffs its version (above its own) and leaves the blob inert.

## Verification

- Local, in Docker:
  - Task 1 targeted suites: 80 files, 3707 passed, 2 skipped. These are `tests/persistence`, `tests/sim/combat/state.test.ts`, `tests/sim/combat/step.test.ts`, `tests/sim/world`, and the session tests for save-controller, start-session, station-controller and world-lifecycle.
  - The tracer gate re-run after the Task 1 commit was green.
  - Task 2 targeted suites: 53 files, 1032 passed. These are `tests/persistence`, `tests/guards`, and the session tests for death-twin, world-lifecycle, save-controller and start-session.
  - death-flow after the fix: 21 passed.
  - `typecheck` and `lint` were green after each task.
- Remote browser gate (`save-load`, `autosave`, `core-loop` after `build:e2e`, snapshot 8390e663): **all 30 Chromium tests passed** (6.3 min). One Firefox test failed only because its browser is missing:
  - The command passes no `--project`, so `playwright.config.ts` also schedules its `firefox` project for `core-loop.spec.ts`.
  - The `e2e` image has no Firefox binary ("Executable doesn't exist ... npx playwright install"). Firefox runs only in `e2e-cross`.
  - This is the environment, not this change; Firefox is outside the gate.
- Remote full unit suite:
  - First run at 8390e663: 1 failed of 14,396. `tests/app/session/death-flow.test.ts` had a session harness without `ctx.core.combat`, which `buildSnapshotInputs` now requires. Fixed in 4a5bb53b (deviation 6).
  - Rerun at 4a5bb53b: **441 files passed, 1 skipped; 14,309 tests passed, 87 skipped, 0 failed** (475 s).
  - The fix touches only a test, and the Chromium e2e run above used the same `src` as 4a5bb53b.
- No twin hash moved: an empty hold is omitted from the combat line, and no golden or hash pin was touched.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `Reflect.get` replaced by `in`-operator narrowing in `isHeldPod`**
- **Found during:** Task 1
- **Issue:** Lint bans `Reflect.get` and `Reflect.apply` in `src/sim`.
- **Fix:** The `HoldPod` type guard narrows with `"commodity" in pod && "amount" in pod`.
- **Files modified:** src/sim/combat/state.ts
- **Commit:** 516f9d8b

**2. [Rule 3 - Blocking] `MAX_HELD_PODS` defined in `src/sim/combat/state.ts`**
- **Found during:** Task 1
- **Issue:** The sanitizer (sim) and the schema (persistence) need one shared 35-pod bound, and `src/sim` may not import persistence.
- **Fix:** `MAX_HELD_PODS = BASE_CAPACITY_PODS + CARGO_BAY_PODS` lives in the sim, and `MAX_SAVE_PODS` re-exports it.
- **Commit:** 516f9d8b

**3. [Rule 3 - Blocking] Tests outside `files_modified` updated for the v6 shape**
- **Found during:** Task 1 verify
- **Issue:**
  - `tests/app/session/start-session.test.ts` pinned the old literal `ctx.core.combat = createPlayerCombatState();`.
  - `save-v3.test.ts` listed `legalStatus` and `kills` as keys a save must never carry.
  - `save.test.ts` and `world-lifecycle.test.ts` pin the exact key sets.
  - The `save-controller` and `world-lifecycle` harnesses set no combat state, which `buildSnapshotInputs` now requires.
  - The frozen-classifier test relabelled a blob as `SAVE_VERSION - 1`, which is now 5.
- **Fix:**
  - The start-session guard pins the new one-assignment ternary.
  - The never-saved list in `save-v3.test.ts` now uses the per-flight `fleeing` and `fwdShield`.
  - The key sets include the three v6 keys.
  - The harnesses install `createPlayerCombatState()`.
  - The classifier test relabels as version 4.
- **Commit:** 516f9d8b

**4. [Rule 2 - Correctness] The alias keys leave the production equipment allow-list**
- **Found during:** Task 2
- **Issue:** The closed todo's step 3 requires it. The plan's step 2 did not name it.
- **Fix:** `equipmentAllowLists` filters `RETIRED_COUNT_KEYS`. The allow-list test expects the five F3 keys, and the production-list refusal table adds `EQ_MISSILE` and `EQ_PASSENGER_BERTH`.
- **Commit:** 8390e663

**5. [Plan step 4 outcome] `MAX_SAVE_CHARS` raised to 73,728**
- The plan's condition for keeping 65,536 (the same headroom as v5) does not hold at 50,274 characters, so the limit is raised as the plan directs. The measurement and the reason are recorded in the test, the constant's doc and the Key Decisions row.
- **Commit:** 8390e663

**6. [Rule 3 - Blocking] The death-flow session harness installs a combat state**
- **Found during:** the remote full suite after Task 2
- **Issue:** `tests/app/session/death-flow.test.ts` (not in `files_modified`) builds a session without `ctx.core.combat`, so its autosave was not-ready and wrote nothing.
- **Fix:** The harness sets `ctx.core.combat = createPlayerCombatState()` beside the flight state, as a real session does.
- **Commit:** 4a5bb53b

## Known Stubs

None. The pods list is wired end to end (snapshot, encode, parse, restore). Scooping, which fills the hold, is in plans 24-02 onward.

## Threat Flags

None. The only trust boundary is the save blob, and T-24-01 to T-24-04 are mitigated as the threat model plans: a strict schema, the pod cap, per-unit bounds, `COMMODITY_KEY_PATTERN` plus the allow-list, the docked and capacity checks, the re-measured size bound, and the sanitizer repair.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md
- .claude/skills/javascript-testing-expert/SKILL.md
- ~/.claude/skills/vitest/SKILL.md

## Self-Check: PASSED

- Files: `tests/persistence/save-v6.test.ts`, the todo in `.planning/todos/completed/`, and this SUMMARY exist. `tests/guards/legacy-equipment-alias.test.ts` and `tests/persistence/save-v5.test.ts` are gone.
- Commits 516f9d8b, 8390e663 and 4a5bb53b are on HEAD.
- Acceptance checks:
  - `SAVE_VERSION = 6 as const` appears once.
  - `MAX_POD_AMOUNT = 1_000_000` appears once.
  - No alias constant remains in `src`, and no `SaveV5` name remains in `src` or `tests`.
  - "Neither saved nor snapshotted" and "A combat state is not saved" appear 0 times.
  - `combatFromSave` is in both restore paths.
  - PROJECT.md has "Save v6".
