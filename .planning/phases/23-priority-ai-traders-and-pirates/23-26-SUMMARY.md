---
phase: 23-priority-ai-traders-and-pirates
plan: 26
subsystem: testing
tags: [phase-gate, verify-full, qual-12, criterion-5, validation]

requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: all 37 other Phase 23 plans merged at 5046276c
provides:
  - "The phase gate's runs at the phase HEAD, recorded in 23-VALIDATION.md (verify-full not green: timeouts only)"
  - "The phase's re-pin list matched to criterion 5's named moves: no world was re-pinned"
affects: [23-26 continuation, 23.1]

actuals:
  tokens: 1300   # chars/4 over the committed diff of Task 1 (the SUMMARY excluded)
  tasks: 1       # of 3; halted at the tracer gate after Task 1
  commits: 1     # measured before this SUMMARY's commit: git rev-list --count 5046276c..HEAD
plan_head_before: 5046276c96cc620a18805079b01e1a55f99a3393
plan_head_after: 1c414b69

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/23-priority-ai-traders-and-pirates/23-26-SUMMARY.md
  modified:
    - .planning/phases/23-priority-ai-traders-and-pirates/23-VALIDATION.md

key-decisions:
  - "Halted at the tracer gate: verify-full exited 1 in its run and in the one rerun the brief allows, so Tasks 2 and 3 (the validated map, the end state) were not committed; their text is prepared in the scratchpad for the continuation"
  - "Every verify-full failure was a timeout, a different set each run, and the eight files pass alone on the remote: suite-internal contention, not a regression; the plan patches no code, so the next step is the orchestrator's"

requirements-completed: []

coverage:
  - id: D1
    description: "The frozen 20-seed run at the phase HEAD is 21 of 21 (QUAL-12)"
    verification:
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance (exit=0 elapsed=118s snapshot=5046276c)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Criterion 5: the Phase 14 and 17 worlds replay byte-identically (Node twins and the remote browser twin); no world re-pinned in the phase"
    verification:
      - kind: integration
        ref: "docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts (8 files, 555 passed)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/combat.spec.ts on the remote (2 passed, exit=0 elapsed=55s snapshot=5046276c)"
        status: pass
    human_judgment: false
  - id: D3
    description: "verify-full exits 0 on the remote at the phase HEAD"
    verification:
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm verify-full (exit=1 twice, timeouts only)"
        status: fail
    human_judgment: true
    rationale: "The gate is not green; whether to rerun or to treat the suite's timeouts first is the orchestrator's call"

duration: 45min
completed: 2026-12-02
status: halted
---

# Phase 23 Plan 26: The Phase Gate Summary

**Halted at the gate: at the phase HEAD 5046276c the frozen run is 21 of 21 and criterion 5's Node and browser twins pass with no world re-pinned in the phase, but `verify-full` exited 1 twice. Both runs stopped in the unit stage, and every failure was a timeout.**

## Performance

- **Duration:** about 45 min of wall time (most of it the remote runs)
- **Started:** 2026-12-02T16:30Z (approx.)
- **Completed:** 2026-12-02T17:15Z
- **Tasks:** 1 of 3 (halted at the tracer gate after Task 1)
- **Files modified:** 1 (plus this SUMMARY)

## Gate Results (Task 1)

All remote runs at snapshot `5046276c`, equal to the worktree HEAD before this plan's commits (the plan changes records only).

| Gate | Result |
|------|--------|
| `verify-full` | `exit=1 elapsed=619s snapshot=5046276c`. Unit stage: 7 of 422 files failed, every one on a timeout. Six hit their 5 s or 30 s test limit: `tests/guards/damaged-equipment-in-use.test.ts`, `tests/guards/entity-shadows-tripwire.test.ts`, `tests/guards/tools-determinism.test.ts`, `tests/app/session/tick-flyers.test.ts`, `tests/app/session/tick-parity.test.ts` (populated case) and `tools/oolite-ingest/convert/glb.test.ts`. The seventh, `tests/guards/sim-purity.test.ts`, timed out on the guard probe lock. The e2e stage was not reached. |
| `verify-full`, the one rerun | `exit=1 elapsed=525s snapshot=5046276c`. 1 failed of 13,716 tests (13,632 passed, 83 skipped; 420 of 422 files passed): `tests/guards/ai-zone.test.ts` "depth 1: a value import from the flight step module" timed out at 120 s, and the file took 155 s. The remote load average was 0.94 at the start, with no container but `wegolite-pw-mcp`. The e2e stage was not reached. |
| Diagnosis: the 8 timed-out files alone | `exit=0 elapsed=28s snapshot=5046276c`: 299 tests passed in 25 s. The `ai-zone` probe that hit 120 s in the suite took 15 s alone. |
| Frozen 20-seed run (QUAL-12) | `exit=0 elapsed=118s snapshot=5046276c`: **21 of 21** passed (epochs 1 to 20 and the file). |
| Criterion 5, Node twins (local Docker) | `tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts`: 8 files, 555 passed, exit 0. |
| Criterion 5, browser twin (remote) | `npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts`: 2 passed, `exit=0 elapsed=55s snapshot=5046276c`. |

The full logs were kept in the session scratchpad (`/tmp/claude-1027/-home-opencode-git-wegolite/e440c03f-e15b-408e-b536-43a83fe2dc6a/scratchpad/23-26-verify-full.log`, `23-26-verify-full-2.log`, `23-26-iso.log`, `23-26-acceptance.log`, `23-26-twin.log`).

## Re-pins of the phase (criterion 5, R2-M10)

Every `23-*-SUMMARY.md` was read. **The list of world re-pins is empty.** No twin hash, flight-hash pin, v5 hash, debris golden or oracle fixture moved in Phase 23:

- D-13 (23-05): nothing re-pinned; only behavioural assertions of `tests/sim/world/kill.test.ts` changed, each with its measured cause.
- Ident lock (23-21): no re-pin; the Node and browser twins pass unchanged.
- E-80 (23-02, conditional): verdict SAME against real Oolite, no code change.
- Corridor side effects (23-28, conditional): no hash, snapshot, golden or twin moved.
- E-150 (23-29, conditional): no golden or twin moved (the debris twin's kill releases no wreck).

What the SUMMARYs otherwise call a re-pin is a guard count: `tests/guards/dead-mode-gates.test.ts` (plans 23-04, 23-18, 23-29). Four other files changed on purpose, none of them a criterion-5 world: the content goldens `comms.json` (23-13) and `ships-npc.json` (23-37), and the HUD text expectations of `hud.spec.ts` and `hyperspace.spec.ts` (23-31, 23-32). The owner-approved follow-up after 23-18, which weighs wrecks in the launch occupancy test, is inside the tested HEAD and moved nothing.

## Pre-checks done for Tasks 2 and 3 (read-only, not committed)

- **Fidelity contract on the pinned tree:** `/tmp/oolite-7437f22` is byte-identical to `git -C /home/opencode/git/oolite archive 7437f22 src Resources` (`diff -r` clean). `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/contract/fidelity.test.ts`: 24 of 24, so the walk finds no missing row. Plan 23-28's owed pod and plate box row already exists (E-221, from the owner-approved follow-up).
- **AI off:** `src/app/session/test-flags.ts:30` reads `export const AI_DEFAULT = false;`. `tests/sim/world/ai-cadence.test.ts` pins no hash literal, and no golden under `tests/golden/world` changed in the phase.
- **Requirements:** `| AI-13 | Phase 26 | Pending |` and `| CBT-19 | Phase 23.1 | Pending |` are present, both checkboxes are unchecked, and no Phase 23 plan declares AI-13, CBT-19 or AI-04.
- **Phase 23.1's entry** carries D-05, the D-09 flood, D-12, the slow-bump owner question (raised by 23-02), A5, the player's fleeing status, `oolite_cargoDropped` and WR-05.
- **The eleven folded todos:** seven are completed (narrow kill-time, skip `shipHit`, ident lock, word wrap, E-147, E-150, NPC docking corridor). Four are pending, each with its continuation note: missiles and ECM (v2.5), guard-scanner hardening (WR-05 in 23.1), the Oolite reference measurements (Phase 26 captures), and the slow bump (owner question for 23.1).
- **Prepared but not committed:** the full validated `23-VALIDATION.md` (the map with one row per criterion clause, every cited file checked with `test -f`, `nyquist_compliant: true`, plus the end-state, todo and requirement lists) and a PROJECT.md Key Decisions row, "Escorts of a mother with no tree stay inert until Phase 23.1", for plan 23-24's unrecorded decision. Both are in the scratchpad:
  - `/tmp/claude-1027/-home-opencode-git-wegolite/e440c03f-e15b-408e-b536-43a83fe2dc6a/scratchpad/VALIDATION.final.md` (the full Tasks 2 and 3 text; its gate verdict paragraph must be rewritten once `verify-full` is green)
  - `/tmp/claude-1027/-home-opencode-git-wegolite/e440c03f-e15b-408e-b536-43a83fe2dc6a/scratchpad/VALIDATION.task2.md` (the Task 2 cut, without the end state)
  - `/tmp/claude-1027/-home-opencode-git-wegolite/e440c03f-e15b-408e-b536-43a83fe2dc6a/scratchpad/row.txt` (the Key Decisions row; it goes after the row "Priority AI recorded cuts and divergences of the trader and escort reach")

## Deviations from Plan

**1. [Gate failure - halt] `verify-full` not green; Tasks 2 and 3 not executed**
- **Found during:** Task 1 (the tracer's `<verify>`)
- **Issue:** `verify-full` exited 1 in the run and in the one rerun, on timeouts only.
- **Action:** stopped as the plan says ("a failing gate stops the plan ... never patched here"); recorded the runs; no code touched. The diagnosis run (the eight files alone) was added to show the failures are timing, not assertions.
- **Committed in:** `1c414b69`

## Open questions for the model consensus

Raised by executors and not settled by this plan (not for the owner):

- **23-23 and 23-33:** the replay delivers the leaving ship's own `shipWillEnterWormhole` inline at `exitSystem`, which the D-02 stand-in never posts to a ship that has left. Should the replay drop that delivery and record the difference against the D-02 row? 23-33 kept it, because dropping it changes the leader's last handler set.
- **23-33:** the replay keeps a jumped leader visible in the view while the world retires it. No recorded escort decision depends on it, and FIDELITY records the difference. Confirm this is acceptable as the pinned replay behaviour.
- **23-24:** no Node twin steps an AI-on populated world for long with `aiSystem` facts. 23-30's scenarios and cadence test now step one for minutes; confirm that coverage is enough or name a longer twin for 23.1.
- **23-30:** escorts reach their mother's attacker through more than one entry of the escort tree, so the defence scenario does not pin the defensive entry itself. Should 23.1 add a unit test of that configuration?
- **This plan:** `verify-full`'s unit stage timed out on different guard and twin tests in two runs, and those tests pass alone in 25 s. Should the suite's timeouts or the ESLint-probe guards' concurrency change, or the gate simply be rerun? This is a test-infrastructure question, outside this plan's read-only scope.

Records for 23.1, not test questions: FIDELITY E-204 still says Wegolite has no NPC AI, though with the AI flag on an opportunist flies the plain trader tree (23-24). The pirate-escort narrowing has no Key Decisions row yet (23-24); the row is prepared above.

## Issues Encountered

`verify-full` timeouts, as above. The remote's 16 cores and 13 GB of free memory were idle at the rerun's start, so the contention is inside the suite's own parallel unit stage.

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md` (the main checkout's copies, as the skill gate asks). No task named an on-demand skill, and this plan writes no code.

## Next Phase Readiness

Phase 23 is not closed. To finish this plan:

1. Get `verify-full` to exit 0 at the phase HEAD: a rerun, or a fix of the suite's timeouts in a separate plan or quick task.
2. Install the prepared `VALIDATION.final.md`, with its gate rows and verdict updated, as Tasks 2 and 3, together with the Key Decisions row.
3. Mark AI-02, AI-03, CBT-20 and WORLD-09 complete.

The frozen run and criterion 5 need no rerun unless the HEAD moves under `src/`.

## Self-Check: PASSED

- `.planning/phases/23-priority-ai-traders-and-pirates/23-VALIDATION.md` exists, with the Phase Gate section added.
- Commit `1c414b69` is an ancestor of HEAD; `git rev-list --count 5046276c..HEAD` was 1 before this SUMMARY's commit.
- STATE.md, ROADMAP.md, REQUIREMENTS.md and PROJECT.md are untouched (`git status` clean apart from this SUMMARY).
