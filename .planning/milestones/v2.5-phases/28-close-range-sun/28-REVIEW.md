---
phase: 28-close-range-sun
reviewed: 2026-12-15T21:50:00Z
depth: standard
files_reviewed: 42
files_reviewed_list:
  - CHANGELOG.md
  - FIDELITY.md
  - README.md
  - docs/PERFORMANCE.md
  - package.json
  - src/app/probe.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/render/bodies/star-glare.ts
  - src/render/bodies/sun-corona.ts
  - src/render/bodies/sun-glare.ts
  - src/render/bodies/sun.ts
  - src/render/sync.ts
  - src/render/system-scene.ts
  - tests/app/dispose.test.ts
  - tests/app/session/probe-publisher.test.ts
  - tests/app/session/render-driver.test.ts
  - tests/contract/container-contract.test.ts
  - tests/e2e/star-glare.spec.ts
  - tests/fixtures/probe-shape.json
  - tests/guards/tone-map-coverage.test.ts
  - tests/helpers/population-census.ts
  - tests/helpers/sun-close.ts
  - tests/render/star-glare.test.ts
  - tests/render/sun-close.oolite.test.ts
  - tests/render/sun-corona.test.ts
  - tests/render/sun-glare.test.ts
  - tests/render/sun.test.ts
  - tests/render/sync.test.ts
  - tools/oolite-reference/Dockerfile
  - tools/oolite-reference/README.md
  - tools/oolite-reference/entrypoint.sh
  - tools/oolite-reference/steps/sun-close-isence.steps
  - tools/oolite-reference/steps/sun-close-lave.steps
  - tools/oolite-reference/steps/sun-close-oresri.steps
  - tools/oolite-reference/steps/sun-close-video-lave.steps
  - tools/oolite-reference/steps/sun-close-video-oresri.steps
  - tools/oolite-reference/sun-close/read-captures.ts
  - tools/oolite-reference/sun-close/reading.test.ts
  - tools/oolite-reference/sun-close/reading.ts
  - tools/oolite-reference/sun-close/rule-guard.sh
  - vitest.config.ts
findings:
  critical: 0
  warning: 2
  info: 7
  total: 9
  necessity: 0
status: issues_found
---

# Phase 28: Code Review Report

**Reviewed:** 2026-12-15T21:50:00Z
**Depth:** standard
**Files Reviewed:** 42
**Status:** issues_found

## Summary

The port was read against `OOSunEntity.m` (geometry, shimmer, both glares) and `OOMatrix.m:186-205`. The geometry, index list, ring colours and alphas, shimmer draws, star-glare formula and draw order match Oolite, apart from the divergences FIDELITY already records (E-230, E-406 to E-410).

One visible regression was found, at long range rather than close range. The flat disc fan lies up to one sun radius farther from the eye than the old sphere's near surface, so in some systems stars now draw on top of the sun's disc (WR-01). The other three findings are a stale sentence and two pieces of leftover code.

No defect was found in:

- frame order, pause, jump, docking, death and reload
- the eye at the sun's centre (values stay finite)
- the culling bound, per-frame allocation and disposal
- the order and gating of the two glares
- the two-stage test setup
- the pinned rule files (`reading.ts`, `rule-guard.sh`): nothing in them that could certify a wrong result, so no rule change is asked for

**Checks run, all in Docker:**

- Ten targeted test files passed, 616 tests: sun, corona, both glares, sync, dispose, probe publisher, render driver, container contract and the capture reader.
- A scratch count over all 2048 systems and a scratch Chromium render (SwiftShader) support WR-01. Both lived under `/tmp` and were deleted.
- Not run: the `sun-close-replay` project, the Playwright specs, lint, typecheck and `verify`.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: Stars are drawn over the sun's disc when the sun is farther than the star shell

**File:** `src/render/bodies/sun.ts:369-380` (with `src/render/bodies/starfield.ts:83-92` and `src/render/system-scene.ts:458-468`)
**Classification:** WARNING

**Issue:** The stars sit on a camera-locked shell at 1.5e6 m and are depth-tested. The sun's material is created before the starfield's, so Three draws the sun first (equal `renderOrder`, then material id). A star therefore covers the disc wherever the disc is deeper than 1.5e6 m.

The old sphere's near surface was at `D - R`, with `D` the distance to the sun's centre and `R` its radius. The new fan is centred at `D`. While `D - R < 1.5e6 < D`, the sphere hid the stars over part or all of the disc, and the fan hides none of them. The player sees grey specks on the white sun. Oolite draws the sky first, so its sun always covers the stars.

Evidence:

- **Count.** Over the witchpoint and station positions of all 2048 systems (4096 poses), 288 poses have more stars over the disc than with the old sphere. The total rises from 8,195 to 11,016 stars.
- **Render.** The table uses the real `createSun` and `createSystemStarfield`, with the production near and far planes, logarithmic depth, MSAA and half-float output, and a narrower field of view. The scene was built by hand in production order, not through the running app.

| System and position   | Distance to sun | Specked disc pixels, old sphere | New fan | New fan, stars drawn first |
| --------------------- | --------------- | ------------------------------- | ------- | -------------------------- |
| `g0-s163`, witchpoint | 1,519,725 m     | 0                               | 38      | 0                          |
| `g0-s51`, station     | 1,515,876 m     | 0                               | 41      | 0                          |
| `g0-s16`, witchpoint  | 1,519,616 m     | 0                               | 23      | 0                          |
| `g0-s7` (Lave)        | 1,140,077 m     | 0                               | 0       | 0                          |

The defect is partly older than this phase: 820 of the 4096 poses have the sun beyond the shell, and many already showed stars on the sphere. The comment in `starfield.ts:9-10` ("outside the sun at 1.14e6 m") holds for Lave only. The tests miss this because the sun and the starfield are never checked together beyond Lave's distance.

It is a WARNING rather than a BLOCKER because the damage is a few small specks and no state is affected.

**Fix:** Draw the stars before every other opaque body. They write no depth, so everything then covers them, as in Oolite. This also removes the older cases:

```ts
const starfield = new THREE.Points(geometry, material);
starfield.name = "starfield";
// The sky is behind everything: drawn first and writing no depth, so a body
// farther than the shell (a sun past 1.5e6 m) still covers it.
starfield.renderOrder = -1;
```

Correct the shell comment, and add a test that the starfield's `renderOrder` is below the sun's. A pixel check in a system whose sun lies beyond 1.5e6 m (for example `g0-s163`) would prove the picture itself.

### WR-02: The artefact audit accepts a confirmed artefact

**File:** `tests/render/sun-close.oolite.test.ts:467, 880-884`
**Source:** external review (Codex gpt-6.2-sol), confirmed by the orchestrator
**Issue:** The schema accepts `verdict: "artefact"` and the only assertion compares the pose names, so a fixture that records a confirmed artefact passes the replay. Every recorded verdict is "none" today.
**Fix:** Assert that every pose's verdict is "none".

## Info

### IN-01: PERFORMANCE.md says the sun's arrays upload only when the distance changes

**File:** `docs/PERFORMANCE.md:178`
**Classification:** WARNING (Info tier: documentation only)
**Issue:** "The vertex arrays (60.5 kB) are rewritten and uploaded only on a frame in which the camera's distance from the sun changed." This stopped being true when plan 28-05 added the shimmer. `sun.ts:447-449` returns early only if the shimmer did not move and the distance is unchanged, so every unpaused frame rewrites and uploads the arrays. A reader budgeting upload cost would be misled.
**Fix:** "The vertex arrays (60.5 kB) are rewritten and uploaded on every frame in which the shimmer's clock or the camera's distance from the sun changed, so on every unpaused frame."

### IN-02: `SunBody.coronaRadius` has no production reader

**File:** `src/render/bodies/sun.ts:97-98, 383, 419`
**Classification:** WARNING (Info tier: dead code)
**Issue:** The field sized the old corona plane, which this phase removed. Only tests touch it now (`tests/render/sun.test.ts:807`, and the stub at `tests/app/dispose.test.ts:321`). The drawn extent comes from `writeCoronaArrays` and `coronaBoundingRadius`, so the test at `:807` checks a number nothing draws.
**Fix:** Remove the field, its computation and the stub entry. Point the assertion at ring 4 of the position array, or drop it if the corona tests already cover ring 4.

### IN-03: `coronaProfile` and `greenClamp` are production exports that only tests use

**File:** `src/render/bodies/sun.ts:191-274`, `src/render/bodies/sun-corona.ts:175`
**Classification:** WARNING (Info tier: dead code)
**Issue:** `coronaProfile` fed the removed corona texture, and its own comment now says "nothing draws from it". `greenClamp` is called in `src/` only by `coronaProfile`. About 80 lines restate the ring table beside the drawn arrays, so a later change to the corona must edit a second model that has no effect on the picture.
**Fix:** Move both to a test helper, for example `tests/helpers/`, and import them in `tests/render/sun.test.ts` and `tests/render/sun-corona.test.ts`. The comparison itself is useful and should stay.

### IN-04: The corona stands still while the flight view is not drawn

**File:** `src/render/bodies/sun-corona.ts:308`, `src/app/session/frame-loop.ts:183-205`
**Source:** external review (Codex), severity lowered by the orchestrator
**Issue:** Behind the charts and the flight-status screen, and while docked, the sun is not updated, and the next update covers at most 0.25 s. Oolite goes on moving the corona there. Nobody can see the difference, because the noise is random and the pattern was hidden, but E-408 does not record it.
**Fix:** One clause in FIDELITY E-408. No code change.

### IN-05: A recording can outlive Oolite

**File:** `tools/oolite-reference/entrypoint.sh:307`
**Source:** external review (Codex)
**Issue:** If Oolite exits during a `record` step, ffmpeg goes on filming the empty display and the step reports success.
**Fix:** Check that Oolite still runs after ffmpeg ends, and fail the step when it does not.

### IN-06: The first paused redraw shows the previous tick's pose

**File:** `src/app/session/frame-loop.ts:228-250`
**Source:** external review (Codex), severity lowered by the orchestrator
**Issue:** A paused frame is drawn at interpolation alpha 0, so pausing moves the picture back by up to one tick; within half a metre of the sun's surface that can switch the star glare off. The behaviour is older than this phase and touches every body.
**Fix:** Keep the last presented alpha while paused. A change of the frame loop, outside this phase: a todo.

### IN-07: The wash's screen coverage rests on the shader text

**File:** `tests/render/sun-glare.test.ts:200`, `tests/e2e/star-glare.spec.ts:354`
**Source:** external review (Codex)
**Issue:** A fault in the vertex shader both glares share, for example halving `position.xy`, would leave part of the screen without the wash and fail no test.
**Fix:** A pixel check of the screen's corners in the browser spec.

---

_Reviewed: 2026-12-15T21:50:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
