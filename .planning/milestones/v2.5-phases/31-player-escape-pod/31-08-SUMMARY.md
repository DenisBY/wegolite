---
phase: 31-player-escape-pod
plan: 08
subsystem: fidelity-records
tags: [fidelity, escape-pod, project-decisions, tripwire, docs]
requires:
  - phase: 31-player-escape-pod
    provides: "the escape sequence built by plans 31-03 to 31-07 (eject, ride, explosion, rescue, input, HUD)"
provides:
  - "FIDELITY rows E-430 to E-445: seven divergences quoting one Key Decisions row, nine faithful rows (D-05 among them, two rows)"
  - "the HUD, autosave-on-docking and skim-text rows amended in place"
  - "the Key Decisions row \"The player's escape sequence (Phase 31, D-01, D-03, D-06, D-07, D-09)\""
  - "PROJECT.md lines 39, 93, 195 and 247, DEATH-02, FEATURES.md and the Phase 27 deferral made true"
  - "tests/guards/escape-pod-life-support-tripwire.test.ts"
affects: [phase-31-verification, phase-32]
actuals:
  tokens: 81000
  tasks: 3
  commits: 4
plan_head_before: fa647eb036fd591594ec5b07433e224310b24bb5
plan_head_after: 8aaa1ec5
tech-stack:
  added: []
  patterns:
    - "One Key Decisions row for a phase's divergences, each FIDELITY divergence quoting it first in its Fidelity cell"
key-files:
  created:
    - tests/guards/escape-pod-life-support-tripwire.test.ts
  modified:
    - FIDELITY.md
    - .planning/PROJECT.md
    - .planning/REQUIREMENTS.md
    - .planning/research/FEATURES.md
    - .planning/phases/27-snapshot-v6-and-content/27-CONTEXT.md
    - tests/e2e/budget.spec.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/sim/v6-player-cadence.test.ts
key-decisions:
  - "The phase's seven divergences (D-01, D-03, D-06, D-07, D-09, the eject's place in the tick, the pod's target-lost frame order) share one Key Decisions row; D-05 is two faithful rows"
  - "The docking-tunnel citation is Universe.m:3516-3520 (breakPatternHide at 7437f22), not the 3514-3518 of 31-CONTEXT"
  - "The guard's station case also fails with the review text when destroyBuoy throws, because removing the station refusal makes it throw on the station's missing buoy state"
requirements-completed: [DEATH-02, DEATH-09]
coverage:
  - id: D1
    description: "Every divergence and faithful mechanic of the phase is a FIDELITY row whose excerpt matches 7437f22 verbatim, at most 20 lines each"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "OOLITE_SRC=/oolite npx vitest run tests/contract/fidelity.test.ts (24 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "PROJECT.md, REQUIREMENTS.md, FEATURES.md and the Phase 27 note say what was built"
    verification:
      - kind: other
        ref: "Task 2 acceptance rg checks (all pass)"
        status: pass
    human_judgment: true
    rationale: "Whether the reworded prose and the newcomer-text rows read well is a reviewer judgment"
  - id: D3
    description: "The Life Support Failure tripwire fails when a layout may lack its main station or the station can be destroyed"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/guards/escape-pod-life-support-tripwire.test.ts (5 passed; station-refusal mutation fails it with the review text)"
        status: pass
    human_judgment: false
duration: 56min
completed: 2026-12-19
status: complete
---

# Phase 31 Plan 08: Fidelity records and the Life Support Failure tripwire Summary

**The escape sequence's fidelity record: sixteen FIDELITY rows (E-430 to E-445: seven divergences under one new Key Decisions row, D-05 as two faithful rows), three amended rows, the PROJECT.md, DEATH-02, FEATURES.md and Phase 27 texts made true, and a guard for Oolite's unreachable no-station game over.**

## Performance

- Started 2026-12-19T01:20:22Z, completed 2026-12-19T02:16:42Z (56 min, most of it waiting for the remote machine)
- 3 tasks, 4 commits, 9 files

## Accomplishments

- Key Decisions row "The player's escape sequence (Phase 31, D-01, D-03, D-06, D-07, D-09)". It has one sentence for each divergence, the eject's place in the tick and the pod's target-lost, and its outcome is "✓ Phase 31 plans 31-03 to 31-07".
- Divergence rows: E-430 (D-01), E-431 (D-03), E-432 (D-06), E-433 (D-07), E-434 (D-09), E-435 (the eject's place, `PlayerEntity.m:2400-2405`) and E-436 (target-lost, `PlayerEntity.m:2835-2839`, residuals (a) to (e)).
- Faithful rows: E-437 (double press), E-438 and E-439 (the eject in two excerpts: `5833-5844` and `5846-5853`), E-440 (launch vector, pod removal, target reset), E-441 (the rescue draw from the stateless `rescue` stream, in the wording of E-380), E-442 (the timer's end on tick E+1200 with `>=`), E-443 (capsule radius), and E-444 and E-445 (D-05: `Universe.m:5576-5581`; `PlayerEntity.m:2242-2255`, whose text also cites `:5609-5610` and `:2658`).
- Amended rows: HUD (E-116; message rows only in the pod; the forward view; sun and star glare as in flight, `Universe.m:4661-4665`; cell now `src/render/hud/draw.ts:1541`), autosave on docking (the rescue now among the docks that write the slot) and skim text (no text in the pod; Oolite shows it there).
- PROJECT.md lines 39 (D-08), 93 (D-11: no "continue on insurance"), 195 (D-09) and 247 (the hold's cargo, the safe kept, ✓ Phase 31). REQUIREMENTS.md DEATH-02 now says "the cargo in the hold". FEATURES.md line 118 carries a bracketed correction. The 27-CONTEXT deferral is marked obsolete, and so are the comment and the message in `budget.spec.ts` (the assertion is unchanged).
- `tests/guards/escape-pod-life-support-tripwire.test.ts`: (a) `SystemLayout.station` must stay required; (b) `destroyBuoy` must refuse the main station at `staticHealth.station = 0`. It also has synthetic optional and missing cases, and a buoy control case that shows a destruction can be seen.

## Task Commits

1. Task 1 (tracer): `26ed8ea1` docs(31-08): the D-01 row, E-430 and the Key Decisions row
2. Task 2: `3654f827` docs(31-08): the remaining rows, the amended rows and the planning records
3. Task 3: `ab8026c1` test(31-08): the Life Support Failure tripwire
4. Deviation: `8aaa1ec5` docs(31-08): two stale test doc comments

## Verification

| Check | Where | Result |
| ----- | ----- | ------ |
| `tests/contract/fidelity.test.ts` | local | 23 passed, 1 skipped (the verbatim case, no OOLITE_SRC) |
| The same with `OOLITE_SRC` (tree `git archive 7437f22 src Resources` in `/tmp/oolite-7437f22-3108`, removed afterwards) | local, after Task 1 and after Task 2 | 24 passed, including "reproduces every excerpt verbatim at its cited lines of the pinned tree (OOLITE_SRC)" |
| `lint`, `typecheck` | local, after each task | exit 0 |
| The tripwire file plus `tests/guards` | local | 48 files, 675 tests passed |
| Mutation: the station refusal removed from `destroyBuoy` | local | the station case fails with the review text (the call throws on the station's missing buoy state, and the guard reports that as a failure); reverted |
| Mutation: `readonly station?: Body;` in `layout.ts` | local | 3 cases fail; reverted |
| Full Vitest suite, `wegolite-remote-run.sh run --rm test` | remote, snapshot `8aaa1ec5` | 564 files passed, 1 skipped; 18,688 tests passed, 176 skipped; exit 0 |
| `budget.spec.ts` (`build:e2e` + playwright) | remote, `8aaa1ec5` | 4 passed; exit 0 |
| Preservation gate: `PLAN_START=fa647eb0…`, no diff under `src`, `package.json`, lockfile, `tests/golden` | local | exit 0 |

All acceptance criteria of the three tasks pass. Two examples: `The player's escape sequence (Phase 31` appears 7 times in FIDELITY.md, and `PlayerEntity.m:2658` appears 2 times.

## Notes from plans 31-01 to 31-07

- The five target-lost residuals (31-03) are in E-436. The D-01 roll wording (31-04) is in E-430. The refusal lines (31-05) are in E-434. The rescue line and the hyperspace target reset (31-06) are in E-433 and E-440. The HUD-hidden row, the forward view and the sun and star glare (31-07) are in E-116, amended.
- `probe.sim.doppelganger`: none of this plan's files lists the probe's fields, so nothing changed. Whoever next edits a probe field list may add it.
- The CHANGELOG ride line: it is changelog text, not game text, so it gets no FIDELITY row.
- The two stale doc comments: both fixed, comments only (see Deviations).

## Deviations from Plan

**1. [Rule 1 - Bug] Two stale test doc comments**
- `tests/guards/dead-mode-gates.test.ts` cited `src/sim/npc/proximity.ts:375`, but the counted comparison `player.mode !== "docked"` is on line 379. The comment now cites 379.
- `tests/sim/v6-player-cadence.test.ts` still said the pod mode had no defined step and that the world stepped only while launching or in flight. It now says the scenario never ejects and names `tests/sim/escape-pod-cadence.test.ts` as the ride's replay.
- Comments only; both files pass. Commit `8aaa1ec5`.

**2. [Rule 1 - Citation] The docking-tunnel lines**
- `breakPatternHide` is at `Universe.m:3516-3520` at 7437f22. 31-CONTEXT gives 3514-3518, which is stale. The new text cites 3516-3520.

**3. Adjustment in the tripwire**
- With the station refusal removed, `destroyBuoy` throws a TypeError on the station before it could return true.
- The guard catches the throw and asserts with the review text, so every failure still names the Oolite branch.

**Total deviations:** 1 Rule 1 fix of two comments, 1 citation fix, 1 adjustment. **Impact:** none on behaviour; `src/` is untouched.

## TDD Notes

Task 3 is a guard over behaviour that already exists, so it has no RED-then-GREEN cycle and no `feat` commit. Its cases passed on their first run. The mutations above show that they bite: the station-refusal mutation is the one the plan names. `workflow.tdd_mode` gates no plan-level check here.

## Issues Encountered

- The remote full-suite run queued for about 25 minutes behind another caller's `verify-full`.
- No advisor model was available in this session, so the advisor consults that the user's global instructions ask for were not made.

## Known Stubs

None.

## Next Phase Readiness

The phase's records are complete. The orchestrator still owns D-15: `verify-full` on the remote, `npm run test:oolite-src` with the pinned tree, and the human check of plan 31-07. It also owns the STATE.md and ROADMAP.md updates and the DEATH-02 and DEATH-09 traceability status.

Skills read: `.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`. Loaded through the Skill tool: `vitest`.

## Self-Check: PASSED

- Created file found: `tests/guards/escape-pod-life-support-tripwire.test.ts`.
- Commits found in HEAD's history: `26ed8ea1`, `3654f827`, `ab8026c1`, `8aaa1ec5`.
