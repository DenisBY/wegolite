---
phase: 28-close-range-sun
plan: 08
subsystem: testing
tags: [sun, star-glare, probe, playwright, draw-calls, performance-budget]

requires:
  - phase: 28-close-range-sun (plan 28-04)
    provides: "SunBody.starGlareAlpha, the star-glare overlay and FIDELITY E-407"
  - phase: 28-close-range-sun (plan 28-03)
    provides: "the one-mesh sun (2 calls, 3240 triangles) and PERFORMANCE.md's close-range section"
provides:
  - "probe field world.starGlare, published from SunBody.starGlareAlpha, in all six session states of the probe-shape fixture"
  - "tests/e2e/star-glare.spec.ts: alpha by distance, and the one conditional draw call"
  - "PERFORMANCE.md: the star glare's readings and the ceiling with three conditional calls (49)"
affects: [28-06, 28-07, phase-28-verification]

actuals:
  tokens: 6841 # chars/4 of the diff (27364 bytes)
  tasks: 2
  commits: 3
plan_head_before: fb0c4b73f672566aa26bbdbf02800ab189400f2a
plan_head_after: 18f74a286df16987b9c457ed52f7ed73f9ca1505

tech-stack:
  added: []
  patterns:
    - "A pose spec proves the eye's real distance from the probe against a fixed table kept apart from the pose builder's input"
    - "A draw-call difference is claimed only after the spec shows that no other body changes its culling"

key-files:
  created:
    - tests/e2e/star-glare.spec.ts
  modified:
    - src/app/probe.ts
    - src/app/session/probe-publisher.ts
    - tests/fixtures/probe-shape.json
    - tests/app/session/probe-publisher.test.ts
    - docs/PERFORMANCE.md
    - tests/helpers/population-census.ts

key-decisions:
  - "The eye ray runs from the sun straight away from the planet, so the planet, the station and both buoys are all behind the view at every pose"
  - "The budget text gives 49 as the census ceiling plus the three conditional calls, and names what the census's one scene pose leaves out besides"

patterns-established:
  - "The spec times each kind of wait and reports the slowest against its timeout in an annotation"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "The probe publishes the star-glare overlay's alpha as world.starGlare, and the probe-shape contract lists it"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/app/session/probe-publisher.test.ts#publishes the scene sun body's star-glare alpha as world.starGlare, apart from world.sunGlare (plan 28-08)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/probe-shape.spec.ts (remote, caeac935)"
        status: pass
    human_judgment: false
  - id: D2
    description: "In the browser the alpha falls from 1.1 to 1.4 sun radii and is 0 at 1.5 R, at 3 R and docked"
    requirement: WORLD-29
    verification:
      - kind: e2e
        ref: "tests/e2e/star-glare.spec.ts (remote, caeac935)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The star glare costs exactly one draw call between 1.4 R and 1.5 R, with nothing else changing its culling"
    requirement: WORLD-29
    verification:
      - kind: e2e
        ref: "tests/e2e/star-glare.spec.ts (remote, caeac935)"
        status: pass
    human_judgment: false
  - id: D4
    description: "PERFORMANCE.md and the census comment name the three conditional calls; no census constant changed"
    requirement: WORLD-29
    verification:
      - kind: other
        ref: "Task 2's automated text and census-diff check at 18f74a28, exit 0"
        status: pass
    human_judgment: false

duration: 29min
completed: 2026-12-15
status: complete
---

# Phase 28 Plan 08: The star glare in the browser and its draw call Summary

**The probe now publishes the star glare's alpha as `world.starGlare`. A browser spec shows it falling from 3.0492e-3 at 1.1 sun radii to 0 at 1.5, at a cost of exactly one draw call (6 against 5).**

## Performance

- **Duration:** 29 min, about 15 of it remote runs
- **Started:** 2026-12-15T16:34:34Z
- **Completed:** 2026-12-15T17:03:14Z
- **Base:** `PLAN_BASE` = `fb0c4b73f672566aa26bbdbf02800ab189400f2a`
- **Tasks:** 2
- **Files:** 1 created, 6 modified; 434 insertions, 9 deletions

## Readings

Remote test machine, `caeac935`, Lave, traffic off, 1280x720, SwiftShader. The eye is on the line from the planet through the sun, beyond the sun, and looks straight away from both.

| Eye (sun radii) | `world.starGlare` | Calls | Triangles |
| --- | --- | --- | --- |
| 1.1 | 3.0492e-3 | 6 | 3242 |
| 1.2 | 1.5783e-3 | 6 | 3242 |
| 1.3 | 5.8739e-4 | 6 | 3242 |
| 1.4 | 7.6469e-5 | 6 | 3242 |
| 1.5 | 0 | 5 | 3241 |
| 3 | 0 | 3 | 1 |

- The four alphas equal 28-04's replay values to every digit shown.
- `world.starGlare` is 0 docked. `world.sunGlare` is 0 at 1.4 R and 1.5 R.
- The sun's mesh is drawn at 1.4 R and 1.5 R and culled at 3 R, where its 2 calls and 3240 triangles go.

## Draw-call ceiling

- The census's ceiling is 11 (scene) + 25 (hull keys, `g6-s125`) + 10 (fight layers) = 46.
- With the three conditional calls it is **49 of 80**.
- The census's 11 scene calls are one pose, with the station behind the camera and the sun 93 degrees off axis. That pose also leaves out the sun's mesh (2 calls), the lit police lights (1) and the station itself (3, estimated). PERFORMANCE.md now says so, and gives about 55 with all of them.

## Waits against their timeouts

The slowest of each kind in `star-glare.spec.ts`, remote, at `caeac935`. No timeout was raised.

| Wait | Measured | Timeout | Share |
| --- | --- | --- | --- |
| Probe ready | 114 ms | 20 s | 0.6 % |
| Docked | 246 ms | 30 s | 0.8 % |
| Loop frames | 285 ms | 30 s | 1.0 % |
| In flight | 287 ms | 30 s | 1.0 % |
| Whole test | 6.9 s | 240 s | 2.9 % |

The whole test took 24.5 s (10 %) in the local container, with another spec beside it.

## Task Commits

1. **Task 1: `world.starGlare` from the overlay to the browser (tracer)** - `c3b3eaca` (feat)
2. **Task 2: the distance profile and the draw call** - `caeac935` (test)
3. **Task 2: the budget text and the census comment** - `18f74a28` (docs)

**Plan metadata:** the commit that adds this file.

The tracer gate was met by Task 1's remote run at `c3b3eaca`, made after its commit; it was not run a second time.

## Verification

| Check | Commit | Result |
| --- | --- | --- |
| Remote `star-glare`, `sun-glare` and `probe-shape` specs | `c3b3eaca` | exit 0, 9 passed |
| The same three specs | `caeac935` | exit 0, 9 passed |
| Remote `verify` | `18f74a28` | exit 0, 810 s; 535 test files and 18068 unit tests passed (1 file, 175 tests skipped); 33 browser tests passed |
| Publisher and probe-shape unit tests, local | the tree of `c3b3eaca` | 100 passed |
| Task 2's text and census-diff check | `18f74a28` | exit 0 |
| Files under `src/render`, `src/sim`, CHANGELOG, FIDELITY, PROJECT | `18f74a28` | none changed |

`verify` does not run `star-glare.spec.ts`; its last run is at `caeac935`. The only later commit changes a document and comment lines.

Two broken copies of the spec were run once in the local container, beside the real one, which passed:

- the 1.5 R pose built at 1.55 R failed on its eye distance;
- the eye ray turned toward the planet failed because the witchpoint buoy came too near the frustum's edge.

## Decisions Made

See `key-decisions`.

## Deviations from Plan

No fix under rules 1 to 4 was needed. Differences from the plan's text:

- **"True ceiling":** the plan asks for the true ceiling. The text gives 49 as "the ceiling" with all three calls, because the census's scene pose leaves out more than those three. The paragraph listing the rest is an addition.
- **"Drawn last":** the brief asked for this fix in "Sun glare (Phase 22.3)"; the direct-vision glare is now described as drawn before the star glare.
- **28-03's closing sentence** in "Close-range sun (Phase 28)" now says that the census's 46-call ceiling stays, since the ceiling with conditional calls moved.
- **Three commits for two tasks:** the budget text cites the commit it was measured at, so the spec had to be committed first.
- **Skill reads:** the five configured skills were printed with `cat` before any code was written, which the skill gate does not count. The gate stopped the first attempt to write this file; they were then read again with the Read tool.
- **Advisor:** the global instruction to consult an advisor model could not be followed; no advisor tool exists in this session.
- **WORLD-29 in REQUIREMENTS.md:** not ticked. Plans 28-05 to 28-07 also declare it and are not done.

## Issues Encountered

None.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

28-06 and 28-07 can read `world.starGlare`. If 28-07 measures the sun again, the table above is its baseline for the star glare.

## Self-Check: PASSED

`tests/e2e/star-glare.spec.ts` exists, and `c3b3eaca`, `caeac935` and `18f74a28` are ancestors of HEAD.
