---
phase: 28-close-range-sun
verified: 2026-12-16T00:00:00Z
status: passed
score: 4/4 must-haves verified
covered_files:
  - ".planning/phases/28-close-range-sun/28-01-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-01-SUMMARY.md"
  - ".planning/phases/28-close-range-sun/28-02-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-02-SUMMARY.md"
  - ".planning/phases/28-close-range-sun/28-03-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-03-SUMMARY.md"
  - ".planning/phases/28-close-range-sun/28-04-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-04-SUMMARY.md"
  - ".planning/phases/28-close-range-sun/28-05-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-05-SUMMARY.md"
  - ".planning/phases/28-close-range-sun/28-06-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-06-SUMMARY.md"
  - ".planning/phases/28-close-range-sun/28-07-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-07-SUMMARY.md"
  - ".planning/phases/28-close-range-sun/28-08-PLAN.md"
  - ".planning/phases/28-close-range-sun/28-08-SUMMARY.md"
  - "CHANGELOG.md"
  - "FIDELITY.md"
  - "README.md"
  - "docs/PERFORMANCE.md"
  - "package.json"
  - "src/app/probe.ts"
  - "src/app/session/probe-publisher.ts"
  - "src/app/session/render-driver.ts"
  - "src/render/bodies/star-glare.ts"
  - "src/render/bodies/starfield.ts"
  - "src/render/bodies/sun-corona.ts"
  - "src/render/bodies/sun-glare.ts"
  - "src/render/bodies/sun.ts"
  - "src/render/sync.ts"
  - "src/render/system-scene.ts"
  - "tests/app/dispose.test.ts"
  - "tests/app/session/probe-publisher.test.ts"
  - "tests/app/session/render-driver.test.ts"
  - "tests/contract/container-contract.test.ts"
  - "tests/e2e/star-glare.spec.ts"
  - "tests/fixtures/oolite-reference/sun-close.json"
  - "tests/fixtures/probe-shape.json"
  - "tests/guards/tone-map-coverage.test.ts"
  - "tests/helpers/corona-profile.ts"
  - "tests/helpers/population-census.ts"
  - "tests/helpers/sun-close.ts"
  - "tests/render/star-glare.test.ts"
  - "tests/render/sun-close.oolite.test.ts"
  - "tests/render/sun-corona.test.ts"
  - "tests/render/sun-glare.test.ts"
  - "tests/render/sun.test.ts"
  - "tests/render/sync.test.ts"
  - "tools/oolite-reference/Dockerfile"
  - "tools/oolite-reference/README.md"
  - "tools/oolite-reference/entrypoint.sh"
  - "tools/oolite-reference/steps/sun-close-isence.steps"
  - "tools/oolite-reference/steps/sun-close-lave.steps"
  - "tools/oolite-reference/steps/sun-close-oresri.steps"
  - "tools/oolite-reference/steps/sun-close-video-lave.steps"
  - "tools/oolite-reference/steps/sun-close-video-oresri.steps"
  - "tools/oolite-reference/sun-close/read-captures.ts"
  - "tools/oolite-reference/sun-close/reading.test.ts"
  - "tools/oolite-reference/sun-close/reading.ts"
  - "tools/oolite-reference/sun-close/rule-guard.sh"
  - "vitest.config.ts"
covered_digest: "v4:sha256:0d44b3bbe4ef49a04b6e99a31a4079eeba357bbc952671274c1d85f9d5ca02b1"
behavior_unverified: 0
overrides_applied: 0
---

# Phase 28: Close-Range Sun Verification Report

**Phase Goal:** Close to the sun the player sees the sun Oolite draws, so the heat and skimming of Phase 30 are flown against the right picture: corona rings pulled toward the eye, the disc a flat opaque fan, and the star glare inside its altitude
**Verified:** 2026-12-16
**Status:** passed
**Re-verification:** No, initial verification

Stance: the starting hypothesis was that the tasks were done and the goal missed. Every truth below was checked against the working tree (HEAD `409e0648`; the last code commit is `f8c45b51`, and `git diff --name-only f8c45b51 HEAD` lists only `.planning/` files). The SUMMARY claims were not used as evidence. Nothing falsified a truth.

Scope of the live picture: the owner's by-eye choice of the shimmer (D-03) is recorded as done, and the real-browser check runs separately as `28-DEEP-VERIFY.md`. This report does not use the browser.

## Goal Achievement

### Observable Truths (ROADMAP success criteria, the contract)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | At 2, 3 and 4 sun radii the corona rings sit where Oolite's pulled-toward-the-eye geometry puts them and the disc edge where its flat opaque fan puts it, matched against new headless-Oolite captures within a tolerance written before the comparison; a ring behind the eye (Oresri ring 4 at 1.5 R) behaves as in Oolite | VERIFIED | Geometry: `src/render/bodies/sun-corona.ts` `writeCoronaArrays` computes `z = -lateral^2 / d` with `d` the camera's distance (lines around 380 to 395), 5 rings x 360 vertices, Oolite's noise `rm = 1 + (0.04/j)(...)/3`, Oolite's per-vertex green clamp, hand-built `billboardBasis` (no `lookAt`), and the disc a separate group-0 fan out to ring 0 (`CORONA_FAN_INDEX_COUNT` 1080) drawn in an opaque `MeshBasicMaterial`. Compared by reading against `OOSunEntity.m:438-545`. Captures: `tests/fixtures/oolite-reference/sun-close.json` (3.2 MB; 18 poses, two sessions per system, Lave, Oresri, Isence, the Oresri behind-the-eye pose, four Lave glare poses). Tolerance first: `SUN_CLOSE_RULE` was pinned in `1cbe46ec` (2026-12-15 14:34), which is an ancestor of the first port commit `42a7ccfa` (15:26); `rule-guard.sh 1cbe46ec` exit 0 here, and the two later rule edits (licence header, the replay-without-coverage doc comment) change no constant, per 28-01-SUMMARY "Rule changes" and the recorded votes. Replay: `docker compose run --rm test npx vitest run --project=sun-close-replay` 348 passed here (T1 disc edge within 2 px on 12 poses, T2 and T7 band replay per system and pooled k = 0.9989, T3 on `oresri-1p5R-side80`, the artefact audit finds none in any pose). |
| 2 | Inside the star-glare altitude the whole frame takes Oolite's star glare in the disc colour, stronger the lower the player flies, drawn after the direct-vision glare and matched against a capture inside that altitude; above it the frame is unchanged | VERIFIED | `src/render/bodies/star-glare.ts` `starGlareAlpha` equals Oolite's `OOSunEntity.m:590-599`: `0.005 x (1 - alt/corona)^2` with `corona = coronaWidth x R / 0.5` (that is 16 x flare x R), 0 at or above the altitude and below the surface, finite for non-finite input. Overlay is a second `createSunGlareOverlay` instance in the disc colour with `STAR_GLARE_RENDER_ORDER = MAX_SAFE_INTEGER` against the direct glare's `MAX_SAFE_INTEGER - 1`. Wired: `render-driver.ts:610-620` computes it from the camera's distance (never the ship's) and calls `sun.setStarGlare`; 0 while docked (`camera === null`); `system-scene.ts:350` adds it to the scene; `probe-publisher.ts:673` publishes `world.starGlare`. Tests: `tests/render/star-glare.test.ts`, "draws the star glare after the direct-vision glare, and that after every other object" in `sun-glare.test.ts` (walks a built scene), `render-driver.test.ts` (1.1 R glare, 1.46 R none, docked none), rule T4 in the replay (four Lave poses within tolerance, built overlay, `lave-away-200` draws nothing), and `tests/e2e/star-glare.spec.ts` (passed in the `verify-full` log: alpha falls 1.1 to 1.4 R, 0 at 1.5 and 3 R, 0 docked). |
| 3 | Far from the sun nothing changes: the gated fit at 7 R still passes, the billboard does not flip over the sun's pole, the draw-call budget holds | VERIFIED | Gated 7 R fit run here: `tests/render/sun.test.ts` 71 tests passed; per-system k in [0.85, 1.15] and pooled k = 1.0017 in [0.93, 1.07]; the constants `K_PER_SYSTEM` and `K_POOLED` are identical at the phase base `39907fbf` and at `f8c45b51`. Pole: the pole sweep and the pure-rotation property in `sun.test.ts` pass (half turn at the pole, signs +/-1, continuous). Budget: `DRAW_CALL_BUDGET` is still 80 and `TRIANGLE_BUDGET` 250 000 (`tests/e2e/helpers/budgets.ts`, untouched by the phase); the sun is one mesh with two groups (two calls, as the sphere plus plane were), the star glare adds one conditional call proven to be exactly 1 by `star-glare.spec.ts`, and G2 (4386b54d) holds the closest pose (1.1 R) to both budgets. |
| 4 | The sun-proximity tripwire is retired in the commit that ports the geometry, its token list never weakened; FIDELITY E-230 is rewritten; the todo `2026-11-30-sun-close-range-corona-geometry` is closed | VERIFIED | `git log --follow -- tests/guards/sun-proximity-tripwire.test.ts` shows exactly two commits: creation `7e976eab` and deletion in `a7af1051`, "feat(28-03): draw Oolite's corona fan and bands and retire the sun-proximity tripwire", the same commit that replaces the sphere and plane in `sun.ts`. No intermediate edit, so the token list was never weakened. `rg sun-proximity tests src` finds nothing. FIDELITY row at line 300 rewritten for the geometry, the shimmer and the hue offset, with divergences (1) to (4) recorded (E-230, E-406 to E-410 in the source-contract section); the todo is in `.planning/todos/completed/` and not in `pending/`; `PROJECT.md` gained the decision row; `CHANGELOG.md` `[Unreleased]` has the Added and Changed entries. |

**Score:** 4/4 truths verified (0 present-but-behavior-unverified).

### Owner decisions honoured (28-CONTEXT.md)

| Decision | Status | Evidence |
|----------|--------|----------|
| D-01, D-02 shimmer and hue drift ported in full, from a render-only generator | HONOURED | `createCoronaShimmer` draws in Oolite's order (hue, speed, 729 values), refreshes 360 values at each wrap, speed rule `corona_shimmer < 0 ? 1/(0.5+2(a+b)) : clamp01(shimmer) x 2 + a x b`, tick clamp 0.25 s; seeded by `coronaRanrotSeed` from the system's `random_seed` as the CONTEXT correction says; no `Math.random` in `sun*.ts` or `star-glare.ts`; no `src/sim` or `src/content` change in the phase (`git diff --name-only 1cbe46ec^ f8c45b51 -- src/sim src/content src/persistence` is empty). |
| D-03 two variants, owner picks by eye, loser removed | HONOURED | Recorded pick 2026-12-15: Oolite's shimmer. `rg` finds no candidate, flag or selector left in `src`, `tests` or `tools`. One shimmer path. |
| D-04 draw Oolite's artefacts unless clearly broken | HONOURED | Rings behind the eye are not culled; the audit (A1 to A3) holds one verdict per band pose and every verdict is "none"; WR-02 made a planted "artefact" fail the test. |
| D-05 no special case inside the sun, only finiteness | HONOURED | `CORONA_MIN_CAMERA_DISTANCE = 1` m is the single floor (FIDELITY divergence 3); `starGlareAlpha` returns 0 below the surface as Oolite does; fast-check finiteness for `d` in [0, 50 R] in `sun-corona.test.ts` and `sun.test.ts` passed here. |
| D-06 geometry per the todo, option A | HONOURED | One indexed `BufferGeometry` (2161 vertices), log-depth chunks in the band shader, both output chunks (tone map and colour space), the material registered in `tone-map-coverage.test.ts`, camera distance, hand-built basis. The sphere is gone. |
| D-07 star glare as a second overlay, order enforced and tested | HONOURED | See truth 2. |
| D-08 place, then update | HONOURED | `sync.ts:122-128` places the sun, then `scene.sun.update(flasherSeconds, scene.camera)` with a "load-bearing order" comment; `sync.test.ts` "hands the sun's update the position placed in the same frame" passed here. |
| D-09 captures, reading by angle, tolerances before comparison, own fixture | HONOURED | `sun-close.json`, not `scene-colour.json`; E1 to E8 read by angle from the sun-centre ray; rule pinned before the port (above). |
| D-10, D-11, D-13 far field, tripwire, re-pins | HONOURED | Truths 3 and 4. No golden, hash literal, budget or timeout moved (REVIEW-FIX; no `src/sim` change). |
| D-12 gates | HONOURED | `verify-full` and `test:oolite-src` recorded at the final code commit, see below. |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/render/bodies/sun-corona.ts` (557 lines) | Oolite's arrays, index list, shimmer, billboard basis, bound | VERIFIED | Substantive, imported by `sun.ts` and the tests; no stubs |
| `src/render/bodies/sun.ts` (377 lines) | One-mesh sun with `update`, glares | VERIFIED | Two-group mesh, band `ShaderMaterial` with both output chunks, per-frame upload only when the distance or the stage moves |
| `src/render/bodies/star-glare.ts` (60 lines) | Star glare formula and overlay | VERIFIED | Wired in `render-driver.ts`, `system-scene.ts`, `probe-publisher.ts` |
| `tests/fixtures/oolite-reference/sun-close.json` | 18 captured poses, rule, audit | VERIFIED | Keys `source`, `rule`, `poses` (18), `amplitudeGate` (2), `artefactAudit` (13) |
| `tools/oolite-reference/sun-close/{reading.ts,read-captures.ts,rule-guard.sh}` | Frozen reader and guard | VERIFIED | `reading.test.ts` passed; guard exit 0 |
| `tests/e2e/star-glare.spec.ts` | Browser proof of the glare, one call, budgets | VERIFIED | Passed in the remote `verify-full` log (line 2287) |
| `tests/guards/sun-proximity-tripwire.test.ts` | Retired | VERIFIED (absent) | Deleted in `a7af1051` |
| `.planning/todos/completed/2026-11-30-sun-close-range-corona-geometry.md` | Closed todo | VERIFIED | Present; pending copy absent |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `sync.ts` `applyFrame` | `sun.update` | placement, then update | WIRED | Order pinned by test |
| `render-driver.ts` | `sun.setStarGlare` | `starGlareAlpha` from the camera's distance | WIRED | Set every frame, 0 docked |
| `sun.ts` | `sun-corona.ts` | `writeCoronaArrays`, `createCoronaShimmer`, `billboardBasis`, `coronaIndex` | WIRED | Arrays rewritten only when the distance or stage changes |
| `star-glare.ts` | `sun-glare.ts` | second `createSunGlareOverlay` with a higher render order | WIRED | Order walk test over a built scene |
| `probe-publisher.ts` | `world.starGlare` | `sun.starGlareAlpha` | WIRED | `probe-shape.json` six session states |
| replay tests | production code | `tests/helpers/sun-close.ts` runs `writeCoronaArrays` and the built overlay | WIRED | The replay drives the code that draws, not a copy |

### Data-Flow Trace (Level 4)

| Artifact | Data variable | Source | Produces real data | Status |
|----------|---------------|--------|--------------------|--------|
| Sun mesh attributes | position, colour, alpha | `writeCoronaArrays(coronaInput, distance, arrays)` from the compiled system record (`corona_flare`, `corona_hues`, `corona_shimmer`, `random_seed`, `sun_color`) and the camera's distance | Yes | FLOWING |
| Star glare alpha | `starGlareAlpha` | camera distance from the live layout, `currentLayout.sun.radius`, `sun.coronaFlare` | Yes | FLOWING |

### Behavioral Spot-Checks (run here, Docker only)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Corona arrays, sun mesh, 7 R gate, star glare, glare order, sync order, render driver, probe publisher, tone-map coverage, capture reader, fidelity rows | `docker compose run --rm test npx vitest run tests/render/sun-corona.test.ts tests/render/sun.test.ts tests/render/star-glare.test.ts tests/render/sun-glare.test.ts tests/render/sync.test.ts tests/app/session/render-driver.test.ts tests/app/session/probe-publisher.test.ts tests/guards/tone-map-coverage.test.ts tools/oolite-reference/sun-close/reading.test.ts tests/contract/fidelity.test.ts` | 10 files, 618 passed, 1 skipped | PASS |
| Replay of the captures (T1, T2, T3, T4, T7, audit) | `docker compose run --rm test npx vitest run --project=sun-close-replay` | 348 passed in 110 s; pooled k 0.9989 | PASS |
| Comparison rule unchanged since its pin | `bash tools/oolite-reference/sun-close/rule-guard.sh 1cbe46ec` | exit 0 | PASS |
| Tripwire absent | `rg sun-proximity tests src` | no match | PASS |

The one skipped test in the first run was not identified as a phase test; it is outside the sun files' behaviour (the sun files report no `skip`/`todo` markers by `rg`).

Not repeated, by instruction: `verify-full`, `typecheck`, `lint`, `test:oolite-src`. Their evidence, checked here: the log `/tmp/claude-1027/s/891903168587/scratchpad/verify-full-fix.log` ends `exit=0 elapsed=2581s snapshot=f8c45b51`, shows 534 files / 17 859 unit tests passed, 348 replay tests, 224 Chromium tests (including `star-glare.spec.ts` and `sun-glare.spec.ts`), and 2 + 2 production-bundle tests. This run is also the regression gate for every earlier phase. `typecheck`, `lint` and `test:oolite-src` exit 0 are taken from `28-REVIEW-FIX.md` (not rerun; `test:oolite-src` needs the pinned Oolite tree).

### Probe Execution

SKIPPED: the phase declares no `probe-*.sh`; its guard `rule-guard.sh` was run above.

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| WORLD-29 | 28-01 to 28-08 (every plan's `requirements: [WORLD-29]`; every SUMMARY's `requirements-completed: [WORLD-29]`) | Close-range sun: rings pulled to the eye, flat opaque fan, star glare, matched against captures at 2, 3, 4 R and inside the glare altitude; tripwire retired with the geometry | SATISFIED | Truths 1 to 4 |

Cross-reference: `REQUIREMENTS.md` maps exactly WORLD-29 to Phase 28 (traceability row 91); no orphaned requirement. Bookkeeping left open, not a gap: `REQUIREMENTS.md` still shows WORLD-29 as `[ ]` and "Pending" (lines 17 and 91), and `ROADMAP.md` line 128 still shows Phase 28 as `[ ]`. The orchestrator closes these with the phase.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| none | | `TBD`, `FIXME`, `XXX`, `TODO`, `HACK`, `PLACEHOLDER` in the phase's changed source and test files | | clean |

Stub scan: no empty implementation or hardcoded-empty data reaches the render; the arrays are rewritten from real inputs. Disc depth-write is a recorded divergence (FIDELITY divergence 1), not a stub.

### Code review follow-up

`28-REVIEW.md` found 9 (0 critical, 2 warning, 7 info); `28-REVIEW-DISPOSITION.md` records 0 open: 7 fixed, IN-06 deferred, IN-07 skipped with a stated reason. WR-01 (the starfield drawn over a far sun) and WR-02 (artefact audit accepting an artefact) were fixed with tests that fail without the fix; G1 (shimmer strength) and G2 (budgets at 1.1 R) of `28-VALIDATION.md` were closed by tests `83092023` and `4386b54d`. Nothing in the dispositions contradicts a truth above.

### Deferred Items

| # | Item | Addressed in | Evidence |
|---|------|--------------|----------|
| 1 | The first paused redraw uses alpha 0 (the previous tick's pose), so an eye that crossed the star-glare altitude in that tick loses the glare for the length of the pause | todo `2026-12-16-paused-frame-draws-the-previous-tick` | Older than the phase and touches every drawn body; has no guard test. The project habit "a deferred fix is a todo plus a guard that fails on its first consumer" is not met by this todo. It blocks nothing here, and the owner may want a guard added; this is advisory only. |

### Advisory

- Reliance check (advisory, changes no score or status): truth 1's band comparison rests on the fixture's two sessions per system and the replay's own ensemble of simulated shimmer members; ring 3 and the band out to ring 4 are not measured by the captures (a doubled ring-3 alpha still passes the replay, per `28-VALIDATION.md`) and are pinned by transcribed alphas in `sun-corona.test.ts`. This is a declared limit of the measurement, not a hidden precondition, so no `coincidental_reliance_items` entry is made.

### Human Verification Required

None. The one human decision the phase needed, the owner's by-eye pick of the shimmer (D-03), is recorded as done on 2026-12-15 (Oolite's shimmer), and no program can add to it. The live-browser picture is checked separately and recorded in `28-DEEP-VERIFY.md`.

### Gaps Summary

No gaps. The one thing a skeptical reader could still question is that `verify-full`, `typecheck`, `lint` and `test:oolite-src` are recorded evidence at `f8c45b51`, not rerun here; the log's last line and file list were read here, the diff from that commit to HEAD touches only `.planning/`, and the targeted unit files, the 348-test capture replay and the rule guard were rerun here and agree.

---

_Verified: 2026-12-16_
_Verifier: Claude (gsd-verifier)_

Skills read: `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md` (render work: no skill beyond the pointer was needed, because the phase was verified by reading code and running tests, not by changing materials or shaders).
