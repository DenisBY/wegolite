---
phase: 25-police-legal-status-bounty-and-rating
plan: 20
subsystem: ui
tags: [docked-home, fine-report, legal-status, css, playwright]
gap_closure: true
gap_ids: [G-25-4]

requires:
  - phase: 25-police-legal-status-bounty-and-rating
    provides: the D-05 fine block on docked Home (plan 25-08) and the D-06 partial-payment sentence
provides:
  - the fine report as one structured session value (lines and the legal status after the fine), null without a fine
  - the red "GalCop Fine" block on docked Home with a legal-status tag (green CLEAN after a full payment, red OFFENDER or FUGITIVE otherwise)
affects: [docked Home, FIDELITY E-364, PROJECT.md D-05]

actuals:
  tokens: 21700
  tasks: 2
  commits: 3
plan_head_before: e944226d9cc0f3e4d574d705fe9014661b69a5d8
plan_head_after: 646b3cb886d137200261c78a68d17c02246b5991

tech-stack:
  added: []
  patterns:
    - "One report value per fine: the tag and the D-06 sentence read the same status word, written once by payFine"
    - "One CSS rule for every status but clean (:not([data-legal-status=\"clean\"])), so FUGITIVE looks as OFFENDER does"

key-files:
  created: []
  modified:
    - src/app/session/event-router.ts
    - src/app/session/context.ts
    - src/app/session/save-controller.ts
    - src/ui/station-model.ts
    - src/ui/docked.ts
    - index.html
    - tests/app/session/dock-fine.test.ts
    - tests/ui/station-status.test.ts
    - tests/e2e/law-docking.spec.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md

key-decisions:
  - "The session keeps one FineReport (lines plus LegalStatus) or null, not two fields; HomeFineReport adds the capitalised tag text in buildHomeModel"
  - "Planner's discretion, as the plan fixed it: the header's bottom rule is #ff3b3b and the red tag's background is #3c0000"
  - "The browser's paid-in-full case patches the in-flight save's credits before writeRaw instead of the ?test=1 setCredits hook, so the session is not tainted"

requirements-completed: [LAW-02]

coverage:
  - id: D1
    description: "After a partial fine the docked Home block is red (frame, corner marks, tint) with the GalCop Fine header and a red OFFENDER tag, the sentences unchanged and yellow"
    requirement: LAW-02
    verification:
      - kind: e2e
        ref: "tests/e2e/law-docking.spec.ts#an offender's Shift+C in a corporate state, on a tick whose roll marks, docks and is fined on Home"
        status: pass
    human_judgment: false
  - id: D2
    description: "After a fine paid in full the tag reads CLEAN in the plain green .home-card-tag colours inside the red block"
    requirement: LAW-02
    verification:
      - kind: e2e
        ref: "tests/e2e/law-docking.spec.ts#a fine paid in full docks with the green CLEAN tag on the red GalCop Fine block"
        status: pass
      - kind: unit
        ref: "tests/app/session/dock-fine.test.ts#should be Oolite's sentence for a draw of $draw"
        status: pass
    human_judgment: false
  - id: D3
    description: "The tag shows the word of the D-06 sentence (OFFENDER or FUGITIVE after a partial payment); the block is hidden without a fine, kept across station screens, gone after the launch and after a Load"
    requirement: LAW-02
    verification:
      - kind: unit
        ref: "tests/app/session/dock-fine.test.ts#the report of a fine on docked Home (D-05, D-06)"
        status: pass
      - kind: unit
        ref: "tests/ui/station-status.test.ts#buildHomeModel"
        status: pass
      - kind: e2e
        ref: "tests/e2e/law-docking.spec.ts#a clean docking at Leesti shows Home without the GalCop Fine block"
        status: pass
    human_judgment: false
  - id: D4
    description: "The look follows the owner's sketch variant E; whether it reads as noticeable on a real screen is the owner's call"
    verification: []
    human_judgment: true
    rationale: "Colours are asserted as computed styles, but noticeability is a visual judgement"

duration: about 1h 30m
completed: 2026-12-10
status: complete
---

# Phase 25 Plan 20: The red GalCop Fine block (G-25-4) Summary

**The fine report on docked Home is a red-framed "GalCop Fine" card whose tag shows the legal status after the fine: green CLEAN after a full payment, one shared red rule for OFFENDER and FUGITIVE.**

## Performance

- **Duration:** about 1h 30m
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments

- `payFine` now stores one `FineReport` (the sentences and `legalStatusWord(due.status)`), the same word the D-06 sentence uses, so the tag and the sentence cannot disagree; the launch and a Load reset it to `null`.
- `buildHomeModel` adds the tag text (the status label in capitals); `setHome` fills the header tag, its `data-legal-status` and the lines through `textContent` only, and re-renders only when the report changed.
- `index.html`: the block gets a card header (title "GalCop Fine", tag `data-field="home-report-tag"`) and a lines container; the owner's red values (#ff3b3b frame and corner marks, rgba(60, 0, 0, 0.78) tint, #ff5c5c header and tag text) win over the green `.home-card` rules by specificity, with no `!important`. The red tag is a single `:not([data-legal-status="clean"])` rule.
- PROJECT.md D-05 row amended under its unchanged title, FIDELITY E-364 re-pointed to `src/ui/docked.ts:139` and naming the header and tag, CHANGELOG bullet added.

## TDD record

- **RED** (`f72a77eb`): session tests rewritten to the `{lines, status, tagText}` shape, model tests for the tag text and null, two browser cases. Evidence: `docker compose run --rm test npx vitest run tests/app/session/dock-fine.test.ts -t "should be empty for a new game" --reporter=tap-flat` exit 1, classifier `RED_EVIDENCE_OK` (`target_test_failed`); the target failed on the planned assertion `expected [] to be null`. Semantic assessment: the target ran and failed because the session still returned the old empty array; no import, syntax or fixture fault (Vitest does not typecheck). A first attempt with the whole file gave `invalid_record` because multi-line fast-check and diff messages in the TAP report are not parseable, so a single-line failing target was used.
- **GREEN** (`85a7ac94`): the implementation above; `tests/app/session` (35 files, 1162 tests) and `tests/ui/station-status.test.ts` pass, typecheck and lint pass.
- No REFACTOR commit.

## Verification

- Local: targeted Vitest (`tests/app/session`, `tests/ui/station-status.test.ts`), `typecheck`, `lint` (eslint and prettier), FIDELITY contract check with `OOLITE_SRC` at the 7437f22 checkout (24 tests pass).
- Remote, after Task 1 (snapshot 85a7ac94, 69 s): `e2e` `law-docking.spec.ts` and `save-load.spec.ts`, 12 passed.
- Remote `verify` on the final HEAD (snapshot 646b3cb8, 739 s): exit 0, the full unit suite, build and the e2e smoke subset (28 browser tests, including law-docking and save-load) passed; it also covered 25-19's commits.

## Deviations from Plan

### Auto-fixed Issues

**1. [Project rule - changelog in the same commit] CHANGELOG bullet in Task 1's commit**
- **Found during:** Task 1
- **Issue:** AGENTS.md requires a user-visible change to be added to CHANGELOG.md in the same commit as the change; the plan puts the bullet in Task 2.
- **Fix:** The bullet went into the GREEN commit (`85a7ac94`); Task 2's acceptance (`rg -c 'GalCop Fine' CHANGELOG.md` is 1) still holds.
- **Files modified:** CHANGELOG.md

**2. [Formatting] prettier re-padded FIDELITY row E-364**
- **Found during:** Task 2
- **Issue:** The longer divergence text changed the table row's padding; `prettier --check` failed.
- **Fix:** `prettier --write FIDELITY.md` touched only that row.

**Total deviations:** 2 (both bookkeeping). **Impact:** none on behaviour.

## Decisions Made

See `key-decisions` above. The FUGITIVE look has no browser case, as the plan states (a docking roll never marks a fugitive): the session test proves FUGITIVE's word and tag text, and the single CSS rule makes its look the proven OFFENDER look.

## Known Stubs

None.

## Threat Flags

None. T-25-55 (textContent only; `data-legal-status` takes the closed `LegalStatus` union) and T-25-56 (tag and sentence from one report value) are mitigated as planned.

## Notes for the orchestrator

- No pinned hash or golden moved.
- STATE.md and ROADMAP.md were not touched (parallel worktree).

## Self-Check: PASSED

- Created files: none; modified files all present. Commits f72a77eb (RED), 85a7ac94 (GREEN), 646b3cb8 (docs) are ancestors of HEAD.
- Acceptance criteria of both tasks re-run and passing.
- Skills read: typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer; vitest and playwright-best-practices loaded through the Skill tool.
