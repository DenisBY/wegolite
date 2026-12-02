---
phase: 23-priority-ai-traders-and-pirates
plan: 31
subsystem: ui
tags: [hud, word-wrap, canvas2d, guard, fidelity]
status: complete

requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: "plan 23-13: wrapMessage (format.ts) and the wrapping MessageQueue.enqueue (messages.ts)"
provides:
  - "HUD model passes every message row through whole and wraps the absent-rows fallback with wrapMessage; `message` is uncut"
  - "MAX_MESSAGE_CHARS and clampMessage deleted from src/render/hud/format.ts"
  - "tests/guards/hud-message-length.test.ts rewritten as a wrap tripwire (120-character message, overlong word, synthetic clamp)"
  - "tests/helpers/hud-message-path.ts: throughHud (queue then HUD model) and cutsOf (the whole-message check)"
  - "PROJECT.md WORLD-10, Phase 18 D-09 and message-rows rows amended; CHANGELOG Changed line"
affects: [23-32]

actuals:
  tokens: 48000
  tasks: 2
  commits: 3
plan_head_before: e06d2b62382c7811f6721984dc1bb772a1ef3c8c
plan_head_after: efbe1b66

tech-stack:
  added: []
  patterns:
    - "Consumers assert a HUD message arrives whole through the real queue and model (throughHud + cutsOf) instead of budgeting its length"

key-files:
  created:
    - tests/helpers/hud-message-path.ts
  modified:
    - src/app/hud-model.ts
    - src/render/hud/format.ts
    - src/app/session/hyperspace-controller.ts
    - src/content/stations.ts
    - tests/guards/hud-message-length.test.ts
    - tests/ui/hud-model.test.ts
    - tests/hud/format.test.ts
    - tests/app/hints.test.ts
    - tests/app/session/hyperspace-controller.test.ts
    - tests/e2e/hud.spec.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md

key-decisions:
  - "The whole-message check trims each row's trailing space before joining with single spaces: printLongText: keeps the space after a wrapped row's last word, so a plain join would double it"
  - "The absent-rows fallback of buildHudModel wraps the message with HUD_MESSAGE_WRAP rather than returning one uncut row, so the model and the queue agree"

patterns-established:
  - "tests/helpers/hud-message-path.ts is the single HUD-path check every message consumer uses"

requirements-completed: [AI-02]

duration: 45min
completed: 2026-12-02
---

# Phase 23 Plan 31: retire the HUD message clamp Summary

**The 60-character HUD message clamp is gone: the HUD model passes the queue's wrapped rows through whole, `MAX_MESSAGE_CHARS` and `clampMessage` are deleted, and the old length-budget guard is now a tripwire that fails if any cut returns to the queue-to-model path.**

## Performance

- **Duration:** about 45 min (including one queued remote `verify`)
- **Completed:** 2026-12-02
- **Tasks:** 2 of 2
- **Files modified:** 14 (1 created)

## Accomplishments

- `buildHudModel` passes `messageRows` through as the queue wrapped them (comms tone kept), `message` is the message itself, and with no rows a non-empty message is wrapped with `wrapMessage` against `HUD_MESSAGE_WRAP` into rows at full alpha. Before this, only one case was still cut after plan 23-13: a single word wider than the row. It now shows whole and overflows its row, as in Oolite.
- `tests/guards/hud-message-length.test.ts` no longer budgets literals and keeps no witnesses. Through the real queue and model it checks that a 120-character message gives more than one row and is not cut, that a 70-character word shows whole on its own row, and that the check fails on a synthetic one-row clamp (the HUD path before this plan).
- Every former consumer now asserts the message arrives whole through `throughHud` and `cutsOf`: the LT and D-04 gauge hints plus every hint with the default bindings (`hints.test.ts`), the buoy and station witch-blocked lines (`hyperspace-controller.test.ts`), the 120-character case (`hud-model.test.ts`). The HUD browser spec checks that the probe's newest message is one of the drawn rows, with no ellipsis and no line break.
- `MAX_MESSAGE_CHARS`, `clampMessage` and their suite are deleted. The comments in `hyperspace-controller.ts` and `stations.ts` say the line is no longer bounded by a clamp and that Oolite's string follows in plan 23-32.
- PROJECT.md: the WORLD-10 and Phase 18 D-09 rows record that the 55 and 60 character budgets are superseded by Oolite's word wrap (plans 23-13 and 23-31). CHANGELOG `[Unreleased]` Changed: "HUD messages wrap onto extra lines as in Oolite instead of being cut, with no length limit left".

## Task Commits

1. **Task 1: one long message reaches the HUD whole through the model, and the guard says so (tracer)** - `72f1c13b` (feat)
2. **Task 2: every other consumer's assertion replaced** - `f41f6287` (test)
3. **Task 2: the clamp deleted; the records** - `efbe1b66` (refactor)

## TDD record

- **Task 1 RED** (targeted Vitest, Docker, before the `hud-model.ts` change): 3 failed, 49 passed. The failures were the intended ones. The guard's overlong-word case: the row read `xxx…`, not the whole word. "passes the rows through whole": a 70-character row came back as 59 characters plus `…`. "wraps a 120-character message without rows": `message` came back cut at 59 characters plus `…`. The 120-character queue case already passed before the change, because the queue has wrapped since plan 23-13 and every row was under 60. That was expected; the guard case that bites is the overlong word. GREEN after the change: 68 passed (guard, HUD model, `tests/render/hud`).
- **Task 2** (`tdd="true"`): the new assertions passed as soon as they were written (the hints and witch-blocked lines are short enough that the clamp never bit them), so there was no RED to record. That is expected: the task replaces length budgets with whole-message checks for behaviour that already exists, then deletes dead code. The commits are split `test(23-31)` then `refactor(23-31)` so that each one typechecks. `workflow.tdd_mode` is off, so no gate is enforced.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Shared test helper**
- **Found during:** Task 1
- **Issue:** Six consumers need the same "post through the queue, read the model, check whole" logic; inlining it six times would duplicate the trailing-space rule.
- **Fix:** `tests/helpers/hud-message-path.ts` (`throughHud`, `cutsOf`). This file is not in `files_modified`.
- **Commit:** `72f1c13b`

**2. [Rule 1 - Bug] FIDELITY pointers shifted by the edits**
- **Issue:** E-08 pointed at `src/app/hud-model.ts:322` and E-258 at `src/render/hud/format.ts:138`; the edits moved both lines.
- **Fix:** E-08 now points at `:325` (Task 1) and E-258 at `:108`, `wrapMessage` (Task 2). `tests/contract/fidelity.test.ts` passes.
- **Commits:** `72f1c13b`, `efbe1b66`

**3. [Rule 2 - Records] Third PROJECT.md row**
- **Issue:** The message-rows row (quick 261117-pij) still said "Oolite's word wrap is not ported (the HUD clamps a long line)".
- **Fix:** A one-sentence amendment next to the two rows the plan names.
- **Commit:** `efbe1b66`

**4. Guard scope narrowed as the plan asks**
- The old guard also checked that each station witch-blocked line equals the prefix plus the compiled station name. That check was not a length budget, and `tests/app/session/hyperspace-controller.test.ts` (`BY_KIND`, through `stationSpecOf`, which reads the compiled catalogue) still makes it. The `stations.ts` comment now points there.

**5. CHANGELOG wording**
- Plan 23-13 already added "A HUD message too long for one row now continues on the next row...". This plan's line uses the plan's wording and adds what is new here: no length limit is left, so even a single word too long for a row is shown whole.

**Total deviations:** 3 auto-fixed (1 blocking, 1 bug, 1 records), plus 2 notes. **Impact:** none on scope; the helper is test-only.

## Verification

- Task 1: `docker compose run --rm test npx vitest run tests/guards/hud-message-length.test.ts tests/ui/hud-model.test.ts tests/render/hud`: 3 files, 68 tests passed. `typecheck` exited 0 and `lint` passed at the end of the task, so the Task 1 commit typechecks on its own.
- Task 2: `docker compose run --rm test npx vitest run tests/app/hints.test.ts tests/app/session/hyperspace-controller.test.ts tests/app tests/ui tests/hud tests/render/hud tests/guards/hud-message-length.test.ts tests/contract/fidelity.test.ts`: 67 files, 1620 passed, 1 skipped. `typecheck` exited 0; `lint` (ESLint and Prettier) passed.
- Remote `verify` (fast gate): `exit=0 elapsed=571s snapshot=efbe1b66`. Lint, typecheck and `assets:check` (no differences) passed; unit tests: 384 files passed and 1 skipped, 12626 tests passed and 83 skipped; e2e smoke: 28 passed. The snapshot was this branch's HEAD at the time of the run.
- Remote HUD spec (`run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/hud.spec.ts"`): `exit=0 elapsed=63s snapshot=efbe1b66`, 3 passed. That includes "the message line is never cut and expires on flightTime".
- The frozen 20-seed acceptance run is not due: nothing under `src/sim/**` or `ships-npc.json` changed.

## Acceptance criteria

- `rg -c "clampMessage" src/app/hud-model.ts` prints nothing: PASS
- The guard's synthetic clamp case fails as intended and is named in the test ("the check fails on a synthetic HUD path that clamps a message to one row"): PASS
- `typecheck` exits 0 at the end of Task 1 and of Task 2: PASS
- `rg -c "MAX_MESSAGE_CHARS" src tests` prints nothing: PASS
- `rg -c "clampMessage" src` prints nothing: PASS
- `grep -c "23-31" .planning/PROJECT.md` prints 4 (at least 1): PASS
- The remote `verify` exit line and the HUD spec result are recorded above: PASS

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation` and `render-skills-pointer` (Read tool), plus `vitest` and `playwright-best-practices` (Skill tool). No three.js skill was loaded: the HUD is Canvas 2D.

## Threat Flags

None beyond the plan's register. T-23-65: a many-row message keeps only the area's last ten rows (queue) and the draw slices to `HUD_MESSAGE_ROWS`; `wrapMessage` is linear. T-23-66: the guard keeps a behavioural wrap check with a synthetic clamp input.

## Next Phase Readiness

Plan 23-32 can name a long blocker in the witch-blocked line: it will wrap, and `hyperspace-controller.test.ts` already checks that the line reaches the HUD whole. The todo `2026-11-20-hud-message-word-wrap-like-oolite.md` stays pending until plan 23-32 (step 2 and the beacon pin) closes it.

## Self-Check: PASSED

- Created file present: tests/helpers/hud-message-path.ts
- Commits on this branch (git rev-list --count e06d2b62..HEAD = 3 before this SUMMARY): 72f1c13b, f41f6287, efbe1b66
