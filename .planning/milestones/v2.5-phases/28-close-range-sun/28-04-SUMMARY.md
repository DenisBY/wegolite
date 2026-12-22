---
phase: 28-close-range-sun
plan: 04
subsystem: rendering
tags: [sun, star-glare, three.js, full-screen-overlay, render-order, fidelity, oolite-capture]

requires:
  - phase: 28-close-range-sun (plan 28-03)
    provides: "createSun as one mesh with the direct-vision glare overlay, and the Key Decisions row of the close-range sun"
  - phase: 28-close-range-sun (plan 28-02)
    provides: "coronaWidth and SUN_CORONA_ALPHA_FACTOR in sun-corona.ts"
  - phase: 28-close-range-sun (plan 28-01)
    provides: "the sun-close fixture with the four Lave glare poses, SUN_CLOSE_RULE, backgroundHdr and rule-guard.sh"
provides:
  - "src/render/bodies/star-glare.ts: starGlareAlpha, STAR_GLARE_RENDER_ORDER, SUN_GLARE_CORONA_FACTOR, createStarGlareOverlay"
  - "createSunGlareOverlay(discColour, options?) with a name and a render order, one factory for both glares"
  - "SunBody.starGlare, setStarGlare, starGlareAlpha and coronaFlare"
  - "FIDELITY E-407 (star glare)"
affects: [28-05, 28-06, 28-07, 28-08, phase-28-verification]

actuals:
  tokens: 20487 # chars/4 of the diff (81946 chars)
  tasks: 3
  commits: 4
plan_head_before: 1d9bd1c492d64c93d9540b515a988baabfd925f1
plan_head_after: 3bf7e4b80a3b3b103a8b04b28ab4e41f221fc975

tech-stack:
  added: []
  patterns:
    - "A draw-order test walks a scene built by createSystemScene over synthetic models, instead of restating the constants"

key-files:
  created:
    - src/render/bodies/star-glare.ts
    - tests/render/star-glare.test.ts
  modified:
    - src/render/bodies/sun-glare.ts
    - src/render/bodies/sun.ts
    - src/render/system-scene.ts
    - src/app/session/render-driver.ts
    - tests/app/dispose.test.ts
    - tests/app/session/render-driver.test.ts
    - tests/render/sun-glare.test.ts
    - tests/render/sun-close.oolite.test.ts
    - tests/guards/tone-map-coverage.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md

key-decisions:
  - "FIDELITY E-407 is faithful: the one code difference, Oolite hiding the glare during its break pattern, never shows, because no main station or witchpoint lies within twice the glare's reach"

patterns-established:
  - "Both glares come from createSunGlareOverlay and differ in name, render order and alpha only"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "The star glare's alpha follows Oolite's formula, is 0 inside the sun, beyond the glare altitude and for non-finite input, and stays in [0, 0.005]"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/star-glare.test.ts#starGlareAlpha"
        status: pass
    human_judgment: false
  - id: D2
    description: "The driver sets it every frame from the camera's distance, 0 while docked"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#hands the star glare's alpha from the camera's distance looking away from the sun at 1.1 sun radii, and 0 docked"
        status: pass
    human_judgment: false
  - id: D3
    description: "The overlay is drawn in the disc colour with the direct-vision overlay's material, and is freed with the sun body"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/star-glare.test.ts#createStarGlareOverlay; #createSun: the sun body owns the star glare"
        status: pass
    human_judgment: false
  - id: D4
    description: "The star glare draws after the direct-vision glare, and that after every other object of a built scene"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-glare.test.ts#the two glares' draw order in a built system scene"
        status: pass
    human_judgment: false
  - id: D5
    description: "Rule T4: the built overlay gives Oolite's captured levels at 1.1 to 1.4 R within 1.5 levels"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts#rule T4, the star glare of the built overlay"
        status: pass
    human_judgment: false
  - id: D6
    description: "The direct-vision glare keeps its browser behaviour with its new render order"
    requirement: WORLD-29
    verification:
      - kind: e2e
        ref: "tests/e2e/sun-glare.spec.ts (remote, 3bf7e4b8)"
        status: pass
    human_judgment: false

duration: 33min
completed: 2026-12-15
status: complete
---

# Phase 28 Plan 04: Oolite's star glare Summary

**Close to the sun the whole view now washes over in the sun's colour, whichever way the player looks. The built overlay gives Oolite's four captured Lave levels within 0.37 level, against a limit of 1.5.**

## Performance

- **Duration:** about 33 min, about 14 of it remote runs
- **Base:** `PLAN_BASE` = `1d9bd1c492d64c93d9540b515a988baabfd925f1`
- **Tasks:** 3
- **Files:** 2 created, 12 modified; 806 insertions, 30 deletions

## Accomplishments

- `starGlareAlpha` is Oolite's `drawStarGlare` formula: 0.005 x (1 - altitude / (16 x max(corona_flare, 0.01) x R))^2.
- `createSunGlareOverlay` takes an optional name and render order, and both glares come from it. `SUN_GLARE_RENDER_ORDER` is now `Number.MAX_SAFE_INTEGER - 1`; the star glare takes `Number.MAX_SAFE_INTEGER`.
- The render driver sets the alpha on every frame from the camera's distance, and 0 while docked.

## Replay against the captures (rule T4)

Colour and alpha are read from the built overlay's uniforms. The three captured channels are equal in the glare poses. The prediction shown is red; green equals it, and blue is at most 0.0006 lower.

| Pose | Alpha | Predicted level | Captured level | Difference |
| --- | --- | --- | --- | --- |
| `lave-glare-110` | 3.0492e-3 | 112.18 | 112 | +0.18 |
| `lave-glare-120` | 1.5783e-3 | 72.26 | 72 | +0.26 |
| `lave-glare-130` | 5.8739e-4 | 35.37 | 35 | +0.37 |
| `lave-glare-140` | 7.6469e-5 | 7.81 | 8 | -0.19 |
| `lave-away-200` | 0 (hidden) | 0.50 | 0.78, 0.69, 0.75 | -0.28, -0.19, -0.25 |

The synthetic background cases pass too: 0.5 for a grey B from 0.49 to 1.0, B itself for 7.25 and 31, and one prediction under the `lave-glare-130` glare for B from 0.45 to 1.0.

## Task Commits

1. **Task 1: the star glare end to end (tracer)** - `c36ed470` (feat), with a lint fix in `3dd359a7` (test)
2. **Task 2: formula, overlay, guard and capture tests** - `54a5632a` (test)
3. **Task 3: FIDELITY E-407 and the decision row** - `3bf7e4b8` (docs)

**Plan metadata:** the commit that adds this file.

The tracer gate reran Task 1's verify command after `c36ed470`: 195 tests in 4 files, then the entity-shadow guard's 6 tests, all passed.

## Verification

| Check | Commit | Result |
| --- | --- | --- |
| Remote `tests/e2e/sun-glare.spec.ts` | `3bf7e4b8` | exit 0, 1 passed |
| Remote `verify` | `3bf7e4b8` | exit 0, 811 s; 535 test files and 18067 unit tests passed (1 file, 175 tests skipped); 33 browser tests passed |
| `rule-guard.sh "$PLAN_BASE"` | `3bf7e4b8` | exit 0 |
| Local lint | the tree of `3bf7e4b8` | exit 0 |

Nothing changed in `src/sim`, `src/content/generated`, the pinned rule files, the package files, or the probe files that plan 28-08 owns. The NPC acceptance runs were therefore not rerun.

Task 1 had already built the behaviour, so Task 2's tests passed on their first run; there was no RED run. To show that the tests can fail, ten faults were put in one at a time and removed, and each made at least one test fail:

- in the formula: no square, corona factor 1.5, no zero inside the sun;
- in the drawing: wrong colour, overlay not freed, star glare before the direct-vision glare, overlay not in the scene;
- in the driver: the ship's distance instead of the camera's, not 0 while docked;
- in the test's level model: the dither counted twice.

## FIDELITY rows

- **E-407**, new: "Star glare", cites `OOSunEntity.m:584-603`, faithful.
- **E-245**: unchanged; `sunGlareAlpha` stayed on line 247.
- **E-230**: does not mention the star glare, so it needed no pointer.

Oolite hides the star glare while its break pattern runs and Wegolite does not. I measured whether that can show, with a scratch script over the compiled layouts of all 2048 systems. The nearest main station lies 2.06 times the glare's reach from the sun's centre (`g6-s228`), and the nearest witchpoint 2.35 times (`g4-s250`). It never shows.

## Decisions Made

See `key-decisions`.

## Deviations from Plan

- **Lint error in the Task 1 commit:** `c36ed470` was committed although lint had failed on one line of its test (an unbound `dispose`), because the command chain did not stop on the failure. `3dd359a7` fixes it, so the plan has four commits for three tasks.
- **Draw calls:** not measured here; the plan gives that measurement to 28-08. By construction the overlay is one call and one triangle inside the glare altitude, and is hidden elsewhere.
- **Advisor:** the global instruction to consult an advisor model could not be followed; no advisor tool exists in this session.
- **WORLD-29 in REQUIREMENTS.md:** not ticked. Plans 28-05 to 28-08 also declare it and are not done.

## Issues Encountered

`docs/PERFORMANCE.md` ("Sun glare (Phase 22.3)") still says the direct-vision glare is "drawn last" and counts two conditional calls. Both are now dated. The file is not in this plan's list, and 28-08 measures the new conditional call.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

28-08 can publish `starGlareAlpha` from the sun body as the probe's `world.starGlare`. 28-05 is not affected: the overlay does not read the corona arrays.

## Self-Check: PASSED

Both created files exist, and the commits `c36ed470`, `3dd359a7`, `54a5632a` and `3bf7e4b8` are ancestors of HEAD.
