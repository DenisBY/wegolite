---
phase: 28-close-range-sun
plan: 03
subsystem: rendering
tags: [sun, corona, three.js, shader-material, billboard, draw-calls, fidelity, tripwire]

requires:
  - phase: 28-close-range-sun (plan 28-02)
    provides: "sun-corona.ts: the corona arrays, index list, billboard basis and bounding radius"
  - phase: 28-close-range-sun (plan 28-01)
    provides: "the sun-close fixture, SUN_CLOSE_RULE and rule-guard.sh"
  - phase: 22.3-scene-colour
    provides: "coronaProfile, the gated 7 R fit, rule P and the output contract"
provides:
  - "src/render/bodies/sun.ts: the sun as one mesh, an opaque disc fan and additive corona bands, shaped by the camera's distance"
  - "CORONA_BAND_VERTEX_SHADER and CORONA_BAND_FRAGMENT_SHADER"
  - "tests/helpers/sun-close.ts: coronaArraysProfile and drawnCoronaRings, the profile read from a mesh's drawn attributes"
  - "FIDELITY E-230 (rewritten) and E-406 (billboard basis); the Key Decisions row 'Close-range sun ported (Phase 28, WORLD-29; owner decisions 2026-12-14)'"
affects: [28-04, 28-05, 28-06, 28-07, 28-08, phase-28-verification]

actuals:
  tokens: 38455 # chars/4 of the diff (153823 chars)
  tasks: 3
  commits: 3
plan_head_before: d0ad716dcc694465a32bb432a3a9a8edb1ce52ff
plan_head_after: b8e56ce991eff175686d19f86ef07cb65e5b0075

tech-stack:
  added: []
  patterns:
    - "Dynamic geometry: BufferAttributes over caller-owned typed arrays, rewritten only when the camera distance changes, with an analytic bounding sphere"
    - "A fit against a capture reads its model from the drawn attributes, not from a parallel formula"

key-files:
  created: []
  modified:
    - src/render/bodies/sun.ts
    - src/render/sync.ts
    - src/render/system-scene.ts
    - tests/render/sun.test.ts
    - tests/render/sync.test.ts
    - tests/helpers/sun-close.ts
    - tests/app/dispose.test.ts
    - tests/app/session/render-driver.test.ts
    - tests/guards/tone-map-coverage.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - docs/PERFORMANCE.md

key-decisions:
  - "SunBody.sun stays typed as THREE.Mesh, so the scene fakes of other tests need no material pair; the sun tests narrow the two materials at run time"

patterns-established:
  - "The sun's update reads the position placed in the same frame and never moves the mesh (D-08)"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "The sun is one mesh with Oolite's disc fan and corona bands; after update its attributes equal writeCoronaArrays at the camera's distance"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun.test.ts#the sun mesh: Oolite's disc fan and corona bands"
        status: pass
      - kind: unit
        ref: "tests/render/sun.test.ts#the corona band material"
        status: pass
    human_judgment: false
  - id: D2
    description: "The gated 7 R fit against the Oolite capture reads the drawn attributes, with its constants unchanged; the drawn profile equals coronaProfile"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun.test.ts#corona band fit against the capture"
        status: pass
      - kind: unit
        ref: "tests/render/sun.test.ts#the corona profile read from the drawn arrays"
        status: pass
    human_judgment: false
  - id: D3
    description: "Place then update (D-08), no flip over world Y and Oolite's half turn over world Z (D-10), finite values and bound (D-05), one upload per new distance"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun.test.ts#the sun mesh's distance, basis, bound and uploads"
        status: pass
      - kind: unit
        ref: "tests/render/sync.test.ts#applyFrame and the sun: place, then update"
        status: pass
    human_judgment: false
  - id: D4
    description: "The sun-proximity tripwire is retired in the port's own commit (D-11)"
    requirement: WORLD-29
    verification:
      - kind: other
        ref: "git log --diff-filter=D d0ad716d..HEAD -- tests/guards/sun-proximity-tripwire.test.ts names only a7af1051"
        status: pass
    human_judgment: false
  - id: D5
    description: "The draw calls and triangles with the sun in view are measured before and after, and the fixed scenes did not move"
    requirement: WORLD-29
    verification:
      - kind: e2e
        ref: "tests/e2e/budget.spec.ts, stations.spec.ts, scene.spec.ts, traffic.spec.ts (remote, 24ec9a80)"
        status: pass
    human_judgment: false

duration: 38min
completed: 2026-12-15
status: complete
---

# Phase 28 Plan 03: The close-range sun in the scene Summary

**The game now draws Oolite's sun geometry: one mesh with an opaque disc fan and four additive corona bands that bend toward the camera, replacing the sphere and the corona plane. The 7 R fit reads the drawn attributes and gives the same k and RMS as before, and the sun costs one draw call less.**

## Performance

- **Duration:** about 38 min, about half of it remote runs
- **Base:** `PLAN_BASE` = `d0ad716dcc694465a32bb432a3a9a8edb1ce52ff`
- **Tasks:** 3
- **Files:** 13 modified, 1 deleted; 832 insertions, 474 deletions

## Accomplishments

- `createSun` builds one `BufferGeometry` (2161 vertices, groups of 1080 and 8640 indices) over 28-02's arrays. The sphere, the plane, its data texture and `CORONA_TEXTURE_SIZE` are gone.
- `update` takes the distance from the camera to the sun's centre and turns the mesh by Oolite's billboard rule. It rewrites the arrays and the bounding sphere, and uploads, only when the distance changed.
- The sun-proximity tripwire went in the port's own commit.
- The noise is still held at its mean; plan 28-05 replaces it. E-230 says so.

## Draw calls and triangles

One scratch Playwright spec in the local e2e container (Lave, eye 3 R from the sun, traffic off). No console or page errors in either run.

| Pose | Before (`d0ad716d`) | After (`a7af1051`) | `world.sunGlare` |
| --- | --- | --- | --- |
| Sun on the view axis | 7 calls, 3974 triangles | 6 calls, 3242 triangles | 2.550e-4 |
| Sun 20 degrees off axis | 7 calls, 3974 triangles | 6 calls, 3242 triangles | 1.858e-4 |
| Sun 120 degrees off axis (extra control) | 3 calls, 1 triangle | 3 calls, 1 triangle | 0 |

The sun body alone went from 3 calls and 3972 triangles to 2 and 3240. The direct-vision glare adds one call and one triangle in both in-view poses.

On the remote at `24ec9a80`, all eight rows of PERFORMANCE.md's last table and both traffic-on rows read their recorded counts. So:

- `SCENE_CALLS` (11) in `tests/helpers/population-census.ts`: unchanged.
- `SCENE_TRIANGLES_TRAFFIC_ON` (39 192) in the same file: unchanged.
- `SCENE_CALLS` (5, the fake renderer's) in `tests/render/frame-counters.test.ts`: unchanged.

## The 7 R fit

| System | k at `PLAN_BASE` (`coronaProfile`) | k drawn | RMS at `PLAN_BASE` | RMS drawn |
| --- | --- | --- | --- | --- |
| Lave | 1.0448 | 1.0448 | 1.377 | 1.377 |
| Oresri | 1.0690 | 1.0690 | 0.939 | 0.939 |
| Isence | 0.9341 | 0.9341 | 1.991 | 1.991 |
| Biramabi | 0.9466 | 0.9466 | 1.869 | 1.869 |
| Pooled (20 patches) | 0.9960 | 0.9960 | - | - |

The values are equal to every digit the test prints. The fit's limits are unchanged.

## Task Commits

1. **Task 1: the port and the tripwire's retirement (tracer)** - `a7af1051` (feat)
2. **Task 2: behaviour tests and FIDELITY E-406** - `24ec9a80` (test)
3. **Task 3: the measured draw calls** - `b8e56ce9` (docs)

**Plan metadata:** the commit that adds this file.

The tracer gate reran Task 1's verify command after its commit: 7 files with 550 tests, then 48 guard files with 674 tests, all passed.

## Pins that changed, with the cause

Each change follows from one mesh replacing the sphere and the plane.

- `sun.test.ts`: the corona material and "faces the eye" cases read the band material and the mesh; the disc pin reads the first of two materials; the fit's predictor reads the drawn attributes.
- `sync.test.ts`: the placement-count comment (8 = 1 definition + 6 body placements + the buoy group); the limit is the same.
- `dispose.test.ts`, `render-driver.test.ts`, `sync.test.ts`: the fakes lose `corona`.
- `tone-map-coverage.test.ts`: `sun.ts` joins the known shader materials.

## Verification

| Check | Commit | Result |
| --- | --- | --- |
| Remote `verify` | `b8e56ce9` | exit 0, 809 s; 534 test files and 18029 unit tests passed (1 file, 175 tests skipped); 33 browser tests passed |
| Remote `budget`, `stations` and `scene` specs | `24ec9a80` | exit 0, 13 passed |
| The same three plus `traffic.spec.ts`, JSON report for the counts | `24ec9a80` | exit 0, 17 passed |
| `rule-guard.sh "$PLAN_BASE"` | `b8e56ce9` | exit 0 |
| Local lint | the tree of `24ec9a80` | exit 0 |

Nothing under `src/sim`, `src/content/generated` or `tests/golden` changed, so the NPC acceptance runs were not rerun.

Task 2's tests passed on their first run, because Task 1 had already built the behaviour; there was no RED run. To show that they can fail, seven faults were put into the source one at a time and then removed: update before place, the eye not subtracted, a look-at turn, a bound fixed at 7 R, no distance gate, swapped axes, and one attribute not uploaded. Each made at least one test fail.

I also looked at three scratch screenshots (3 R, 2 R and 1.3 R) as a sanity check. They are not evidence (D-08 of PROJECT.md), were not kept, and were not compared with Oolite's captures; that comparison belongs to the later plans.

## FIDELITY rows

- **E-230**, rewritten: cites `OOSunEntity.m:476-487`, a divergence.
- **E-406**, new: "Billboard basis of the sun's disc and corona", cites `OOMatrix.m:186-205`, a divergence (the mirrored azimuth).

## Decisions Made

See `key-decisions`.

## Deviations from Plan

No fix under rules 1 to 4 was needed. Differences from the plan's text:

- **Draw-call route:** both readings used the fallback scratch spec, with a third pose as a control. `/tmp/sun-calls` is deleted.
- **`population-census.ts`:** it is in the plan's file list but did not change, because no measured scene moved.
- **`traffic.spec.ts`:** run as well, because `SCENE_TRIANGLES_TRAFFIC_ON` belongs to its scene.
- **Scene counts:** read at `24ec9a80`, not at the port commit. It adds only tests and a FIDELITY row.
- **Extra helper:** `drawnCoronaRings` is exported beside `coronaArraysProfile`, so that a failed comparison can report the per-ring differences.
- **Advisor:** the global instruction to consult an advisor model could not be followed; no advisor tool exists in this session.
- **WORLD-29 in REQUIREMENTS.md:** not ticked. Plans 28-04 to 28-08 also declare it and are not done.

## Issues Encountered

The comment on `billboardBasis` in `src/render/bodies/sun-corona.ts` still says that its FIDELITY row "lands with the mesh (plan 28-03)". That is now dated. The file was not in this plan's list, so it was left; 28-05 could trim it.

## Known Stubs

None. The constant noise is the plan's stated interim state, is recorded in E-230, and is replaced by plan 28-05.

## User Setup Required

None.

## Next Phase Readiness

28-04 and 28-05 can build on the mesh. `createSun`'s corona input holds the noise array and the stage that 28-05 animates; the upload gate must then react to time as well as distance.

## Self-Check: PASSED

Every listed file exists, the tripwire is gone, and the commits `a7af1051`, `24ec9a80` and `b8e56ce9` are ancestors of HEAD.
