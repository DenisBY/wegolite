---
phase: 28-close-range-sun
plan: 02
subsystem: rendering
tags: [sun, corona, calculateGLArrays, billboard, geometry, pure-typescript, rule-t1, fast-check]

requires:
  - phase: 28-close-range-sun (plan 28-01)
    provides: "the sun-close.json fixture with the measured disc edges, SUN_CLOSE_RULE and rule-guard.sh"
  - phase: 22.3-scene-colour
    provides: "coronaProfile (the time-mean corona model) and the 7 R fit the arrays must agree with"
provides:
  - "src/render/bodies/sun-corona.ts: Oolite's corona arrays, index list, billboard basis and a bounding radius as pure TypeScript with no three import"
  - "rule T1 in tests/render/sun-close.oolite.test.ts: ring 0 of the arrays against the measured disc edge at 12 poses"
  - "tests/helpers/sun-close.ts: ringRadiusOfTangent and coronaRingAngleDegrees"
affects: [28-03, 28-04, 28-05, 28-06, 28-07, phase-28-verification]

actuals:
  tokens: 11653 # chars/4 of the diff (46612 chars)
  tasks: 2
  commits: 4
plan_head_before: 74d09160fc3e9788c59a3723904633b5afb3a23b
plan_head_after: 13129d19093bca625502df259125b1a45e5b6090

tech-stack:
  added: []
  patterns:
    - "Geometry as a pure module that fills caller-owned typed arrays; three.js types fit its output structurally"

key-files:
  created:
    - src/render/bodies/sun-corona.ts
    - tests/helpers/sun-close.ts
    - tests/render/sun-corona.test.ts
  modified:
    - src/render/bodies/sun.ts
    - tests/render/sun.test.ts
    - tests/render/sun-close.oolite.test.ts

key-decisions:
  - "The billboard basis scales its vector by the largest component before Math.hypot, so every finite input gives a unit vector"
  - "One scalar green-clamp rule serves both greenClamp and the per-vertex loop, so a frame allocates nothing"

patterns-established:
  - "T1 reads the port's arrays through coronaRingAngleDegrees, never through the analytic angle"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "writeCoronaArrays reproduces Oolite's calculateGLArrays: ring radii, two-set noise with the seam quirk, pull toward the eye, colours, per-vertex green clamp and alphas"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-corona.test.ts#writeCoronaArrays"
        status: pass
    human_judgment: false
  - id: D2
    description: "Ring 0 of the arrays lies within the 2 px tolerance angle of Oolite's measured disc edge at all 12 poses that have one (rule T1)"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts#rule T1, the disc edge of the ported arrays"
        status: pass
    human_judgment: false
  - id: D3
    description: "coronaIndex gives 1080 disc indices then 8640 band indices in Oolite's triangle order, and the two groups share no vertex"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-corona.test.ts#coronaIndex"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every position, colour and alpha is finite for eye distances from 0 to 50 R, and coronaBoundingRadius contains every vertex (D-05)"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-corona.test.ts#coronaBoundingRadius"
        status: pass
    human_judgment: false
  - id: D5
    description: "billboardBasis applies Oolite's rule and stays orthonormal and right-handed for every direction"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-corona.test.ts#billboardBasis"
        status: pass
    human_judgment: false

duration: 41min
completed: 2026-12-15
status: complete
---

# Phase 28 Plan 02: Corona arrays, index, billboard and bound Summary

**Oolite's `calculateGLArrays`, its index list and its billboard rule ported as a pure TypeScript module; ring 0 meets the captured disc edge at all 12 measured poses, the largest difference being 18.5 % of its tolerance. Nothing is drawn differently yet.**

## Performance

- **Duration:** about 41 min, most of it two remote `verify` runs
- **Started:** 2026-12-15T14:20:50Z
- **Completed:** 2026-12-15T15:01Z (approx.)
- **Tasks:** 2
- **Files modified:** 6 (3 created, 3 modified); 1127 insertions, 61 deletions

`PLAN_BASE` = `74d09160fc3e9788c59a3723904633b5afb3a23b`.

## Accomplishments

- `writeCoronaArrays` fills 2161 vertices (the centre, a disc copy of ring 0, then five rings of 360) from Oolite's formulas, including the noise seam with no modulo and the green clamp per vertex.
- At constant noise 0.5 the arrays equal `coronaProfile`, the Phase 22.3 time-mean model. The 7 R fit is unchanged and passes.
- The only special case for a near eye is a 1 m floor on the distance (D-05). A property test covers 0 to 50 R.
- `coronaIndex`, `billboardBasis` and `coronaBoundingRadius` are ready for 28-03.
- The corona constants moved out of `sun.ts`; `createSun` is unchanged.

## Rule T1

Ring 0's angle in Wegolite's arrays against Oolite's measured disc edge. The difference is measured minus ported, in degrees.

| Pose | Difference | Tolerance |
| --- | --- | --- |
| `lave-2R-off25a` | -0.0004 | 0.0932 |
| `lave-2R-off25b` | 0.0054 | 0.0902 |
| `lave-3R-axis` | 0.0081 | 0.0856 |
| `lave-3R-off20a` | 0.0052 | 0.0949 |
| `lave-3R-off25b` | 0.0118 | 0.0859 |
| `lave-4R-axis` | -0.0008 | 0.0911 |
| `lave-4R-off20a` | 0.0140 | 0.0786 |
| `lave-4R-off25b` | 0.0155 | 0.0842 |
| `oresri-2p1R-off40a` | 0.0033 | 0.0935 |
| `oresri-3R-off20a` | -0.0013 | 0.0949 |
| `isence-2R-off25a` | 0.0172 | 0.0932 |
| `isence-3R-off20a` | 0.0012 | 0.0949 |

`oresri-1p5R-side80` has no measured edge in the fixture (`discEdge` is null), so T1 does not cover it. A test pins the list of covered poses.

## Task Commits

1. **Task 1: the arrays and T1 (tracer)** - `42a7ccfa` (feat)
2. **Task 2: index, basis and bound** - `fc24c65f` (test, RED), `81d9a01c` (feat, GREEN)
3. **Comment correction** - `13129d19` (docs)

**Plan metadata:** the commit that adds this file.

The tracer gate reran Task 1's verify command after its commit: 2 files, 317 tests passed. In Task 2's RED run 16 tests failed on their assertions and 57 passed; the passing ones cover `writeCoronaArrays`, which Task 1 had already written whole. No refactor commit was needed.

## Files Created/Modified

- `src/render/bodies/sun-corona.ts` - the arrays, index, basis, bound and the moved constants
- `src/render/bodies/sun.ts` - imports the moved constants and functions
- `tests/helpers/sun-close.ts` - `ringRadiusOfTangent` (moved from `sun.test.ts`) and `coronaRingAngleDegrees`
- `tests/render/sun-corona.test.ts` - 73 tests, two of them fast-check properties
- `tests/render/sun-close.oolite.test.ts` - 13 T1 cases, and the header sentence that names T1's prediction
- `tests/render/sun.test.ts` - imports only

## Verification

| Check | Commit | Result |
| --- | --- | --- |
| Remote `verify` | `81d9a01c` | exit 0, 817 s; 535 files and 18013 unit tests passed (1 file, 175 tests skipped); 33 browser tests passed |
| Remote `verify` | `13129d19` | exit 0, 811 s; the same counts |
| `rule-guard.sh "$PLAN_BASE"` | `13129d19` | exit 0 |
| Local typecheck | `81d9a01c` | exit 0 |
| Local lint | `13129d19` | exit 0 |

Seven deliberate faults were put into `sun-corona.ts` one at a time and then removed: a modulo at the seam (two forms), no green clamp, radius noise not divided by the ring number, disc alpha 1, no distance floor, and a changed band triangle order. The tests caught all seven.

The NPC acceptance runs were not rerun: nothing under `src/sim/` changed.

## Decisions Made

See `key-decisions`. Both are local to the new module.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] A wrong figure in a comment**
- **Found during:** the check after Task 2
- **Issue:** a comment repeated the research's "about 1e-5 rad" for the drift of Oolite's summed ring angle. The measured value is 2.26e-5 rad.
- **Fix:** the comment states the measured value. This is the extra docs commit.
- **Commit:** `13129d19`

**2. [Rule 2 - Correctness] Unit vectors for every finite input**
- **Found during:** Task 2
- **Issue:** a plain `Math.hypot` division loses the result for extreme inputs.
- **Fix:** divide by the largest component first.
- **Commit:** `81d9a01c`

### Other deviations

- **Extra names:** the module also exports the types `MutableVec3` and `BillboardBasis`, and has a private `clampedGreen`, the scalar rule shared by `greenClamp` and the vertex loop.
- **Bound test:** it allows a relative 1e-6, because positions are stored as float32.
- **RED commit:** it used stubs that compile, which gave five unused-parameter lint errors at `fc24c65f` only.
- **Header sentence:** `sun-close.oolite.test.ts` said it reads no Wegolite prediction; it now names T1's as the one it reads.
- **Advisor:** the global instruction to consult an advisor model could not be followed; no advisor tool exists in this session.
- **WORLD-29 in REQUIREMENTS.md:** not ticked. Plans 28-03 to 28-08 also declare it and are not done.

## Issues Encountered

One RED failure was wrong test data: the chosen colours triggered Oolite's green clamp. The colours were changed, not the assertion.

## Known Stubs

None. The new module is not drawn yet by plan; 28-03 wires it into the sun body.

## Threat Flags

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 28-03 can build the sun mesh from `createCoronaArrays`, `coronaIndex`, `writeCoronaArrays`, `billboardBasis` and `coronaBoundingRadius`.
- Rings 1 to 4 have not been compared with the captures; that is rule T2 in 28-05.
- STATE.md and ROADMAP.md are left to the orchestrator.

## Self-Check: PASSED

- All six files above exist, and the four commits are ancestors of HEAD.
- No file was deleted since `PLAN_BASE`; `reading.ts`, `sun-close.json` and `rule-guard.sh` are unchanged.
