---
phase: quick-261201-jk3
plan: 01
subsystem: render
status: complete
tags: [dust, fidelity, fixture, tripwire, phase-22.3-uat]
requires: [Phase 22.3 UAT gaps G-22.3-1 and G-22.3-2]
provides:
  - One-CSS-pixel dust points at full intensity (G-22.3-1, FIDELITY E-246)
  - source.placementAudit in scene-colour.json, its tripwire guard and todo (G-22.3-2)
affects: [src/render/bodies/dust.ts, src/app/session/render-driver.ts, FIDELITY.md, .planning/PROJECT.md]
tech-stack:
  added: []
  patterns: [textual tripwire guard over src/tests/tools with comment-stripped code computed once per file]
key-files:
  created:
    - tests/guards/scene-colour-capture-tripwire.test.ts
    - .planning/todos/pending/2026-12-01-scene-colour-capture-placement.md
  modified:
    - src/render/bodies/dust.ts
    - tests/render/dust.test.ts
    - src/app/session/render-driver.ts
    - tests/app/session/render-driver.test.ts
    - CHANGELOG.md
    - tests/fixtures/oolite-reference/scene-colour.json
    - tests/render/scene-colour.oolite.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - .planning/phases/22.3-scene-visual-fidelity-tone-mapping-sun-colour-lighting-and-s/22.3-11-SUMMARY.md
    - .planning/phases/22.3-scene-visual-fidelity-tone-mapping-sun-colour-lighting-and-s/22.3-01-SUMMARY.md
decisions:
  - "Dust points are one CSS pixel at full intensity (Phase 22.3 UAT, G-22.3-1): new PROJECT.md Key Decision, FIDELITY E-246"
  - "source.placementAudit is a required key of the strict Source schema: removing it needs the todo's step 3, not a silent edit"
metrics:
  duration: 14min
  completed: 2026-12-01
actuals:
  tokens: 54300
  tasks: 3
  commits: 3
plan_head_before: bc08a223c07aec5c9e30505536850f18bd9ba780
plan_head_after: 8eda41803b9c8458f3844658a075a7bb9df51643
---

# Quick 261201-jk3: Close the Phase 22.3 UAT gaps (one-pixel dust, capture placement) Summary

Dust points now draw at one CSS pixel at full intensity on every screen (Oolite's 800 px look held
constant, recorded as FIDELITY E-246). The misplaced scene-colour capture records are annotated in
place and guarded by a tripwire that names their correction todo.

## Commits

| Task | Commit | Message |
| ---- | ------ | ------- |
| 1 | b8825c6d | fix(quick-261201-jk3): draw dust points at one CSS pixel (G-22.3-1) |
| 2 | f5696ea7 | test(quick-261201-jk3): annotate the misplaced scene-colour records and guard them (G-22.3-2) |
| 3 | 8eda4180 | docs(quick-261201-jk3): record the one-pixel dust divergence and the flasher-A corrections |

## What was done

**Task 1 (G-22.3-1), a tracer task.** The tests came first and failed as expected: 4 failures, the alpha
at 1920 px was 0.8 and the material size was 2. Then the code:
- `dust.ts` no longer has the point-size helper or its interface. The `DustFrame` pixel-ratio field
  is gone, and nothing writes the material size each frame: it stays `size: 1, sizeAttenuation: false`.
- The point intensity is 1 for a finite width above 0, otherwise 0. One private `isDrawableWidth`
  function decides this for both the points and `dustLineIntensity`.
- The header and the constant docs cite E-246.
- `render-driver.ts` no longer passes `renderer.getPixelRatio()`. The render-driver test lost that
  assertion, and its renderer double lost `getPixelRatio`: `rg -n getPixelRatio src` prints nothing.
- The Unreleased "Changed" dust bullet in CHANGELOG now describes one-pixel points. The speed-bar
  bullet from commit 8a43967c is kept.
- Tracer gate (auto mode): the verify chain was run again and passed before Task 2 started.

**Task 2 (G-22.3-2).**
- `scene-colour.json` gained `source.placementAudit`, strings only. It holds the date, the origin, the
  rule, 8 misplaced entries (5 scene, 1 flashers, 1 overlaps, 1 dust), 5 doubtful entries, `flasherA`
  and `captures`.
- The strict schema test accepts the block and resolves each entry against the records: 5 entries
  match 1 bloom-on record each, plus 8 overlaps, 1 dust record and 16 flashers.
- New guard `tests/guards/scene-colour-capture-tripwire.test.ts` with four rules:
  - (a) it reads the flashers, overlaps or dust array;
  - (b) it names `overlap-flasher-hull` or `dust-card`;
  - (c) it selects bloom-on or pass-1 records;
  - (d) it reads `scene` with no bloom-off selection.
- The guard has 12 positive controls. Negative controls cover a file that does not load the fixture,
  lines that sit only in comments, bloom-off and dust-over-card, gammaCorrect, a scene read paired
  with a bloom-off selection, and the exempt shape test. It also checks that the todo's Tripwire
  section names the guard.
- New todo `2026-12-01-scene-colour-capture-placement.md`.

**Task 3.**
- New PROJECT.md Key Decision. The existing "Dust form follows Oolite's DustEntity (Phase 22.3)" row
  keeps its Decision and Rationale cells byte-identical; only its Outcome cell got an appended note.
- New FIDELITY row and excerpt E-246, with the excerpt copied byte-exact from 7437f22 through a file.
- E-224 no longer lists the point size as faithful, and its Wegolite cell was repointed.
- The E-179 clause was corrected.
- The station-flasher row got a dated correction.
- The correction blockquotes went in: 3 in 22.3-11-SUMMARY and 2 in 22.3-01-SUMMARY. Their original
  lines are unchanged and still pass the grep checks.

## Results requested by the plan

- **Targeted tests (Docker):**
  - Combined run over the plan's 8 files: 270 passed, 1 skipped (the OOLITE_SRC case of
    fidelity.test.ts without the source).
  - Per task: Task 1 148 passed (3 files), Task 2 99 passed (4 files), fidelity contract 23 passed and
    1 skipped.
- **OOLITE_SRC fidelity run** (git archive 7437f22 src Resources/Shaders Resources/Scripts): 24 of 24
  passed. This includes the verbatim check of E-246 against `DustEntity.m:271-286`.
- **Final Wegolite cells:** E-224 is `src/render/bodies/dust.ts:371` (`function writeLines(`). E-246 is
  `src/render/bodies/dust.ts:283` (`const pointMaterial = new THREE.PointsMaterial(`).
- **The render-driver double's `getPixelRatio`:** removed. The plan's condition held: no caller is left
  in `src/`.
- **Guard false positives:** none on the current tree. `oolite-output.test.ts` contains `dust-over-card`,
  `gammaCorrect === "on"` and bloom-off scene reads, and none of them trips the guard. `sun.test.ts`
  reads only bloom-off scene records.
- **Lint and typecheck** pass after each task. Every grep gate in the plan holds, including the jq diff
  against de0e89cc: it is empty apart from the new key, and the fixture has no JSON numbers.
- **Not run, by the plan:** the full Vitest suite, verify and verify-full. The orchestrator's next step
  is **verify-full on the remote**, which is required because `dust.ts` and `render-driver.ts` are
  browser-facing render code. The NPC acceptance run is not needed: nothing under `src/sim/npc`,
  `src/sim/world` or `ships-npc.json` changed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] E-179 wording shortened to keep FIDELITY.md's table padding unchanged**
- **Found during:** Task 3
- **Issue:** The E-179 Fidelity cell is the widest cell in its column. With the plan's wording
  ("drawn as points (...; Oolite's dust field and form since plan 22.3-04, E-224; one CSS pixel each
  since the Phase 22.3 UAT, a divergence recorded in E-246)") the cell grows by 78 characters, so
  Prettier re-pads every row of the table (a 550-line diff). That breaks the brief's rule that the
  diff touches only the intended rows.
- **Fix:** I used a wording with the same meaning and exactly the original length: "drawn as points
  (`src/Core/Entities/DustEntity.m:273`, `:365`, `:370`; Oolite's dust form, E-224; sized one CSS
  pixel, E-246)". It keeps the DustEntity.m line citations and passes the gate (no "drawn as Oolite's
  points"). The FIDELITY.md diff now touches only rows 213, 246 and 257, the new row and the
  excerpt.
- **Files modified:** FIDELITY.md
- **Commit:** 8eda4180

**2. [Rule 1 - Performance of the new test] The guard strips comments once per file**
- **Found during:** Task 2
- **Issue:** The first version called `withoutComments` on all 769 scanned files for every synthetic
  probe, about 1.7 s per control case.
- **Fix:** `SourceFile` now holds the comment-stripped `code`. It is computed once in the tree walk,
  and `withFile` computes it only for the probe file. The behaviour is unchanged.
- **Commit:** f5696ea7

### Not done (by instruction)

- I did not update STATE.md or ROADMAP.md, and did not commit any docs artifact: the orchestrator does
  that. 22.3-UAT.md gap statuses are left to the orchestrator (planner's discretion 5).
- I did not write the plan's commit ledger under `.git/`, because the prompt forbids writing there. The
  base bc08a223 was recorded in the scratchpad instead, and `commits:` is measured as
  `git rev-list --count bc08a223..HEAD` = 3.

## Known Stubs

None.

## Threat Flags

None. No new network, auth, file or schema surface. The guard and fixture note follow T-jk3-02 to
T-jk3-05 as planned: the capture path is home-relative, and no screenshot is committed.

## Notes for the orchestrator

- Two untracked todos showed up in the working tree during execution and are not this plan's:
  `.planning/todos/pending/2026-12-01-hyperspace-break-pattern-and-jump-rings.md` and
  `.planning/todos/pending/2026-12-01-planet-sunlit-relief-normal-map.md`. I left them untouched.
- `.planning/config.json` and the `.review-diagnostics/` directories were not staged.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline,
principle-test-behavior-not-implementation, render-skills-pointer (`.claude/skills/*/SKILL.md`);
threejs-materials and vitest loaded through the Skill tool, as the plan's actions require.

## Self-Check: PASSED

- FOUND: tests/guards/scene-colour-capture-tripwire.test.ts
- FOUND: .planning/todos/pending/2026-12-01-scene-colour-capture-placement.md
- FOUND: b8825c6d, f5696ea7, 8eda4180 (ancestors of HEAD)
