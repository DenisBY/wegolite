---
phase: "28"
slug: "close-range-sun"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-14"
---

# Phase 28 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. The per-task map is filled from the eight plans
> and their SUMMARYs, and every row was checked against the test it names (not against the SUMMARY). Phase gate:
> `verify-full` exit 0 on the remote at 3a895df1 (17,854 + 347 unit tests, 224 Chromium tests) and `test:oolite-src`
> exit 0. The audit did not repeat the gate; it re-ran the targeted files in Docker (below).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with fast-check; Playwright (browsers baked into the image); headless Oolite in `tools/oolite-reference` for the captures |
| **Config file** | `vitest.config.ts` (projects `unit`, `guards`, `lint-probes`, and `sun-close-replay` for `tests/render/sun-close.oolite.test.ts` alone: no coverage, 347 tests); `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run tests/render/sun-corona.test.ts tests/render/sun.test.ts tests/render/star-glare.test.ts tests/render/sun-glare.test.ts tests/render/sync.test.ts` |
| **Replay command** | `docker compose run --rm test npx vitest run --project=sun-close-replay` (about 110 s; `npm test` runs it as its second, uncovered stage, pinned by `tests/contract/container-contract.test.ts`) |
| **Full suite command** | `docker compose run --rm verify` (per plan); `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close |
| **Capture reader** | `tools/oolite-reference/sun-close/reading.test.ts` (the frozen comparison rule `SUN_CLOSE_RULE`, E8, T1 to T7, A1 to A3) |
| **Estimated runtime** | targeted files about 12 s; replay about 110 s; verify several minutes |

---

## Sampling Rate

- **After every task commit:** the targeted Vitest files of the task, plus `typecheck` and `lint`; every plan also ran `tools/oolite-reference/sun-close/rule-guard.sh <base>` (the comparison rule never moves after its pin commit).
- **After every plan wave:** `docker compose run --rm verify` (render plans).
- **Before `/gsd-verify-work`:** `verify-full` on the remote green (3a895df1), then `npm run test:oolite-src` (exit 0).
- **Max feedback latency:** about 120 seconds for the targeted run including the replay.

---

## Per-Task Verification Map

Test files: `R/` = `tests/render/`, `A/` = `tests/app/session/`. Status is by reading the test; PARTIAL names the gap (G1 to G3 below).

| Task | Wave | Behavior | Test (by reading it) | Status |
|------|------|----------|----------------------|--------|
| 28-01-T1 | 1 | One pose end to end: probe, timed shot, checked fixture record | `reading.test.ts` (reader on synthetic edges and ramps); `R/sun-close.oolite.test.ts` "the captured pose" (2 sessions, 12 counted frames, game clock within 2 %, eye distance) | COVERED |
| 28-01-T2 | 1 | 18 poses, two sessions per system, coverage, fixture | `R/sun-close.oolite.test.ts` "fixture's source", "band pose" (bins, masks, disc edge within 2 px of the analytic ring-0 angle, E8 dropped bins), "window poses", "backgrounds and Oolite's star glare" | COVERED |
| 28-01-T3 | 1 | Comparison rule pinned before any prediction; artefact audit | `SUN_CLOSE_RULE` constants test, "the amplitude gate", "the artefact audit" in `R/sun-close.oolite.test.ts`; `reading.test.ts` (102 cases); `rule-guard.sh` (shell, run per plan, not in Vitest) | COVERED (guard: MANUAL-ONLY by design) |
| 28-02-T1 | 2 | Ring 0 through Oolite's formula against the captured disc edge | `R/sun-close.oolite.test.ts` "rule T1" (12 edge poses, the port's own arrays, 2 px) | COVERED |
| 28-02-T2 | 2 | Index layout, noise, seam, colours, green clamp, alphas, billboard basis, bound, finiteness | `R/sun-corona.test.ts`: `coronaIndex`, `writeCoronaArrays` (radii, 0.04/j noise, pull `-l²/d`, seam, alphas), `coronaBoundingRadius`, `billboardBasis`; fast-check finiteness for any eye distance | COVERED |
| 28-03-T1 | 3 | Sun as one mesh, sphere and corona plane replaced, tripwire retired in the same commit | `R/sun.test.ts` "the sun mesh" (2161 vertices, fan group 0, bands group 1), "the disc against the capture", "the corona profile read from the drawn arrays"; tripwire retirement: no test (absence only), see SC4 | COVERED (retirement MANUAL-ONLY) |
| 28-03-T2 | 3 | D-08 placement before update, billboard continuity and the Z roll, bound, finiteness | `R/sync.test.ts` "place, then update"; `R/sun.test.ts` "faces the eye" (three sun directions, ring angle spread < 1e-6 rad), pole sweep (half turn, signs ±1), pure rotation property, bound, finiteness at 0, 0.5, 1, 50 R | COVERED |
| 28-03-T3 | 3 | Draw calls after the port, census only with a measured cause | `R/sun.test.ts` (two groups = two calls); budget at 80 in `tests/e2e/helpers/budgets.ts` used by combat, traffic and anarchy specs; the close pose is held to both frame budgets in `tests/e2e/star-glare.spec.ts` (G2, 4386b54d) | COVERED |
| 28-04-T1 | 4 | Star glare from the camera's distance to the drawn overlay | `R/star-glare.test.ts` `starGlareAlpha` (formula per system, 0 at the altitude, 0 below the surface, monotone, finite, properties); `A/render-driver.test.ts` "hands the star glare's alpha ... at 1.1 sun radii, and 0 docked", "no star glare ... 1.46 R" | COVERED |
| 28-04-T2 | 4 | Drawn-overlay, guard and capture tests | `R/star-glare.test.ts` `createStarGlareOverlay` (blend, depth off, both output chunks); `R/sun-glare.test.ts` "draws the star glare after the direct-vision glare, and that after every other object" (walks a built system scene); `R/sun-close.oolite.test.ts` "rule T4" (4 Lave glare poses within tolerance, the built overlay) | COVERED |
| 28-04-T3 | 4 | E-407 row, stale E-245 clause, direct-glare spec | `tests/contract/fidelity.test.ts` (row structure); excerpts by `npm run test:oolite-src` | COVERED (excerpts MANUAL-ONLY) |
| 28-05-T1 | 5 | Oolite's shimmer from the seeded RANROT to the drawn corona, on the flasher clock | `R/sun-corona.test.ts` `coronaRanrotSeed` (8 seeds), `createCoronaShimmer` (speed, clamps, 729 draws, wrap, tick clamp, pause, finite stage); `R/sun.test.ts` upload cases (distance, time, pause); `R/sync.test.ts` "corona on the flashers' clock" | COVERED |
| 28-05-T2 | 5 | Hue offset in the outer corona; 7 R fit unchanged | `R/sun.test.ts` `sunOuterCoronaColour`, "ring 2 in the outer corona colour at its own hue offset", "corona band fit against the capture (gated)" (4 systems and pooled k in [0.93, 1.07]) | COVERED |
| 28-05-T3 | 5 | Band replay T2, T3, T7 within budget; FIDELITY E-408 to E-410 | `R/sun-close.oolite.test.ts` "rules T2, T3 and T7, the band replay" per system (k, residuals and exceedance fraction, RMS, amplitude), "over the three systems" (pooled k); T7 alone is a limited gate of the strength, `R/sun.test.ts` "the drawn shimmer's strength over time" holds it (G1, 83092023) | COVERED |
| 28-06-T1 | 6 | Candidate shimmer behind a test flag | Removed in 28-07 by design (temporary cases, none remain) | COVERED (n/a after removal) |
| 28-06-T2 | 6 | Footage of both variants, measured cost | `docs/PERFORMANCE.md` readings; footage outside the repository | MANUAL-ONLY (done) |
| 28-06-T3 | 6 | Owner picks the shimmer (D-03) | Owner, 2026-12-15, by eye from four side-by-side videos: Oolite's shimmer | MANUAL-ONLY (done) |
| 28-07-T1 | 7 | One shimmer path: candidate, selector and flag removed | `A/test-flags.test.ts`, `R/sun-corona.test.ts`, `R/sun.test.ts` equal the tree before 28-06; the typechecker rejects a leftover | COVERED |
| 28-07-T2 | 7 | Final E-230, decision record, todo closed | `tests/contract/fidelity.test.ts` (row form); todo moved to `.planning/todos/completed/2026-11-30-sun-close-range-corona-geometry.md` | COVERED (content MANUAL-ONLY) |
| 28-07-T3 | 7 | Phase gate | `verify-full` exit 0, `test:oolite-src` exit 0 (remote, 3a895df1) | COVERED (remote) |
| 28-08-T1 | 5 | `world.starGlare` from the drawn overlay to the probe | `A/probe-publisher.test.ts` "publishes the scene sun body's star-glare alpha as world.starGlare, apart from world.sunGlare"; `tests/fixtures/probe-shape.json` (six session states) via `probe-shape.spec.ts` | COVERED |
| 28-08-T2 | 5 | Alpha by distance, docked, the one conditional draw call, budget text | `tests/e2e/star-glare.spec.ts` (falls 1.1 to 1.4 R, 0 at 1.5 and 3 R, 0 docked, `calls` differ by exactly 1, culling equal, console guards); calls and triangles at 1.1 R within the budgets (G2, 4386b54d) | COVERED |

*Status: COVERED, PARTIAL, MISSING, MANUAL-ONLY.*

Targeted re-run in this audit (Docker, local): `sun-corona`, `sun`, `star-glare`, `sun-glare`, `sync`, `render-driver`, `probe-publisher`, `container-contract`, `reading` = 9 files, 588 tests passed; `--project=sun-close-replay` = 347 passed (110 s). The e2e spec was not run (remote only).

Requirement and success-criterion coverage, with the test that fails if the behaviour breaks:

| Item | What fails when it breaks | Class |
|------|---------------------------|-------|
| WORLD-29 | SC1 to SC3 below; SC4 is a record | COVERED (G3 by hand) |
| SC1 rings pulled toward the eye (`z = -l²/d`) | `R/sun-corona.test.ts` "pull every ring vertex toward the eye ... at d = R/2, R, 1.5 R, 7 R"; `R/sun.test.ts` "the sun faces the eye" (angular size on every side) | COVERED |
| SC1 ring positions at 2, 3, 4 R vs the capture | `R/sun-close.oolite.test.ts` band replay T2 (per pose residual bound, exceedance cap, RMS, k in range) over 13 band poses of Lave, Oresri, Isence. Ring 3 and the band out to ring 4 are not measured by the captures (a doubled ring-3 alpha still passes the replay); they are pinned by the transcribed alphas in `R/sun-corona.test.ts` "fade the rings by Oolite's alphas" | COVERED (ring 3 by source pin only) |
| SC1 disc edge where the flat opaque fan puts it | `R/sun-close.oolite.test.ts` rule T1 (12 poses, 2 px); `R/sun.test.ts` "the disc against the capture" | COVERED |
| SC1 tolerance written before the comparison | `SUN_CLOSE_RULE` pin test (constants, 50 keys), `rule-guard.sh` per plan | COVERED (guard MANUAL-ONLY) |
| SC1 Oresri ring 4 behind the eye at 1.5 R | `R/sun-close.oolite.test.ts` T3 on `oresri-1p5R-side80`; `R/sun-corona.test.ts` finiteness and bound for any eye distance; `R/sun.test.ts` finite at 0 to 50 R | COVERED |
| SC2 star glare inside its altitude, disc colour, stronger lower | `R/star-glare.test.ts` (formula, monotone, 0 at and above the altitude); `R/sun-close.oolite.test.ts` rule T4 (levels at 1.1 to 1.4 R against the capture) | COVERED |
| SC2 drawn after the direct-vision glare | `R/sun-glare.test.ts` draw-order walk of a built scene | COVERED |
| SC2 above the altitude the frame is unchanged | `A/render-driver.test.ts` (1.46 R gives 0, docked 0); `tests/e2e/star-glare.spec.ts` (1.5 R and 3 R give 0, 0 docked); T4 `lave-away-200` draws nothing | COVERED |
| SC3 7 R gated fit passes unchanged | `R/sun.test.ts` "corona band fit against the capture (gated)" | COVERED |
| SC3 billboard does not flip over the pole | `R/sun.test.ts` pole sweep (continuous through 0 degrees, half turn at the pole, both signs), pure rotation property | COVERED |
| SC3 draw-call budget holds | Two draw groups pinned in `R/sun.test.ts`; star glare costs one call (`star-glare.spec.ts`); the budget of 80 is asserted by the combat, traffic and anarchy specs and at 1.1 R by `star-glare.spec.ts`. A weak guard there: 6 calls against 80 | COVERED |
| SC4 tripwire retired, token list never weakened | No test: the file is absent (`rg sun-proximity` finds only the spec comment and planning files) | MANUAL-ONLY |
| SC4 E-230 rewritten, todo closed | `tests/contract/fidelity.test.ts` (form), `test:oolite-src` (excerpts); todo file moved | COVERED / MANUAL-ONLY |
| D-01/D-02 generator, wrap, dt clamp, pause | `R/sun-corona.test.ts` `createCoronaShimmer`; `R/sun.test.ts` upload and pause cases | COVERED |
| D-05 finite for d in [0, 50 R] | fast-check in `R/sun-corona.test.ts` and `R/sun.test.ts` | COVERED |
| D-08 `update` sees this frame's placement | `R/sync.test.ts` "hands the sun's update the position placed in the same frame" | COVERED |
| Shimmer strength | `R/sun.test.ts` "the drawn shimmer's strength over time" (rings 1 to 3 and ring 2's red, 5 %); T7 in the replay, see "Known limit" | COVERED |
| Rule P (both tone-map chunks) | `R/sun.test.ts` band material, `R/star-glare.test.ts`, `tests/guards/tone-map-coverage.test.ts` | COVERED |

Tasks mapped: 22 (8 plans). MISSING: 0. PARTIAL: 0 (three tasks until G1 and G2 were closed on 2026-12-15). MANUAL-ONLY: owner pick, footage, tripwire retirement, rule guard.

### Known limit: T7 gates shimmer strength in few pose-channels

Rule T7 (amplitude, only where Oolite's own spread is at least one level) gates few pose-channels. Planted faults showed it: a fault that halved the noise amplitude failed only the case "isence-2R-off25a should shimmer as strongly as Oolite's corona does"; a 30 % error in ring 2's varying activity failed only the exceedance cases of Oresri and Isence. The fast files now hold the strength too: `tests/render/sun.test.ts` "the drawn shimmer's strength over time" (83092023) failed on each of seven planted faults, among them the halved amplitude, ring 2's activity + 30 % and a stage that never advances. The fixer also found that older cases of `sun.test.ts` and `sun-corona.test.ts` fail on the same seven faults, so the audit's first reading, that such faults reach only the replay, was too pessimistic.

---

## Gaps (found by the audit; G1 and G2 closed after the code review)

**Outcome.** G1: closed by 83092023, with another formula than the one proposed below. The proposal left out `corona_hues` (Oolite's `corona_blending`) and took the sun's radius for the ring's own; it would have failed on correct code. The expected deviation is `0.04 / j x ring radius x corona_hues x sqrt(1/54)`, the tolerance 5 % from an error bound of 3.1 %, both fixed before the measurement; measured within 0.12 % (radii) and 0.71 % (ring 2's red). G2: closed by 4386b54d. G3: no test, checked by hand.

| ID | Gap | Proposed test (as the audit wrote it) | Fault it catches |
|----|-----|---------------|------------------|
| G1 | Shimmer amplitude through the whole chain (generator, stage, blend, vertex arrays) is gated only by T7 in a few pose-channels | `tests/render/sun.test.ts`, new case "drives the ring radii by Oolite's noise amplitude over time": `createSun` for Lave at 2 R, call `update` for 2,000 steps of 0.1 s (stage wraps many times), read ring j's lateral radius from the drawn attributes at one fixed vertex, and assert its standard deviation over time equals `0.04 / j * R * sd` within 15 %, where `sd = sqrt(1/54)` (analytic: noise uniform in [0, 1], three neighbours averaged, the two sets blended by a uniformly distributed stage), for j = 1, 2, 3. A second case reads ring 2's red channel on Oolite's colour rule the same way | Halved or doubled noise amplitude, a 30 % error in ring 2's varying activity, a stage that never advances, a generator that returns a constant: each fails in the fast `unit` project, not only in the replay |
| G2 | The draw-call budget is not asserted at the closest sun pose | `tests/e2e/star-glare.spec.ts`: after the pose reads, `expect(near110.calls).toBeLessThanOrEqual(DRAW_CALL_BUDGET)` and the same for `triangles` against its budget (import from `./helpers/budgets.js`) | A sun draw that grows (extra group, per-ring draws) while the 1.4 R versus 1.5 R difference stays 1 |
| G3 | SC4's tripwire retirement has no mechanical check | Not worth a test (a guard for an absent file would itself need a token list, which SC4 forbids weakening). Record only: `rg -n "sun-proximity" tests src` must find nothing but the spec comment | A reintroduced or half-deleted tripwire |

---

## Wave 0 Requirements

- [x] `tests/render/sun-corona.test.ts` — arrays, indices, generator, fast-check finiteness (28-02, 28-05)
- [x] `tests/render/star-glare.test.ts` (28-04)
- [x] `tests/fixtures/oolite-reference/sun-close.json` and `tests/render/sun-close.oolite.test.ts`, capture and rule first (28-01)
- [x] `tests/e2e/star-glare.spec.ts` (28-08; the 60 % timeout rule: every wait timed and reported against its timeout)
- [x] Shared helper for the ring-radius reader, the close pose and the replay (`tests/helpers/sun-close.ts`, 28-02, 28-03, 28-05)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Recorded result |
|----------|-------------|------------|-----------------|
| D-03 shimmer pick (Oolite's against the Wegolite candidate) | WORLD-29 | The owner judges by eye from side-by-side video | Done, owner, 2026-12-15, after four videos: Oolite's shimmer ships; the candidate was removed in 28-07 |
| Headless-Oolite captures at 2, 3, 4 R, in the glare altitude and behind the eye | WORLD-29 | Needs the remote and the reference image; only numbers enter the repository | `tests/fixtures/oolite-reference/sun-close.json` (18 poses, two sessions per system) |
| Comparison rule unchanged after its pin | WORLD-29 | Shell guard, not a Vitest case | `tools/oolite-reference/sun-close/rule-guard.sh <base>`, run by plans 28-02 to 28-07; the rule changes are listed in 28-01-SUMMARY |
| Tripwire retired, token list not weakened | WORLD-29 | Absence of a file | `git show` of the geometry commit (28-03-T1); `rg sun-proximity tests src` |
| Oolite source contract (E-230, E-407 to E-410 excerpts) | WORLD-29 | Needs the pinned Oolite tree via `OOLITE_SRC` | `npm run test:oolite-src` exit 0 at the close |
| Full browser suite and production smoke | WORLD-29 | Remote machine | `verify-full` exit 0 at 3a895df1 (224 Chromium tests) |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter (G1 and G2 closed)

**Approval:** approved 2026-12-16 (validate-phase 2026-12-15: 22 tasks, 0 missing, 3 gaps found, 2 closed by tests, 1 by hand)

## Validation Audit 2026-12-15

| Metric | Count |
|--------|-------|
| Gaps found | 3 (G1 shimmer amplitude outside T7, G2 draw-call budget at the close pose, G3 tripwire absence) |
| Resolved | 2 by tests after the code review (G1 83092023, G2 4386b54d); G3 stays a check by hand |
| Escalated | 0 (no implementation defect found; the 588 targeted and 347 replay tests pass) |
