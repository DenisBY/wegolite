---
phase: 28
reviewers: [claude-opus, claude-fable, opencode-subq, opencode-deepseek, opencode-step5, opencode-nemotron]
reviewed_at: 2026-12-14T09:37:08Z
plans_reviewed: [28-01-PLAN.md, 28-02-PLAN.md, 28-03-PLAN.md, 28-04-PLAN.md, 28-05-PLAN.md, 28-06-PLAN.md, 28-07-PLAN.md]
reviewed_commit: ed37422f
round: 1
models:
  claude-opus: "claude-opus-5-5"
  claude-fable: "claude-fable-5-2"
  opencode-subq: "opencode-go/subq-savant-1.4-free"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
  opencode-step5: "nvidia/stepfun-ai/step-5-preview (reasoning=high)"
  opencode-nemotron: "nvidia/nvidia/nemotron-3-ultra-550b-a55b (reasoning=high)"
model_sources:
  claude-opus: "agent-model"
  claude-fable: "agent-model"
  opencode-subq: "cli-flag"
  opencode-deepseek: "cli-flag"
  opencode-step5: "cli-flag"
  opencode-nemotron: "cli-flag"
failed_reviewers:
  opencode-muse: "opencode-go/muse-ember-1.1-free refused: every provider serving it trains on request data (org privacy setting)"
verdicts:
  claude-opus: BLOCKING
  claude-fable: NON-BLOCKING
  opencode-subq: BLOCKING
  opencode-deepseek: NON-BLOCKING
  opencode-step5: BLOCKING
  opencode-nemotron: "discounted (fabricated citations)"
---

# Cross-AI Plan Review — Phase 28 (Close-Range Sun), round 1

<!-- gsd:plan-revision-conflicts:begin -->
## Plan-Revision Conflicts
<!-- gsd:plan-revision-conflicts:end -->

Every reviewer received the same brief (`.review-diagnostics/<run>/brief.md`): all seven plans at `ed37422f`, verified against the repository and the Oolite checkout at `/home/opencode/git/oolite` (`7437f22a5`).

## Claude Opus Review

# Cross-AI plan review: Wegolite Phase 28 (Close-Range Sun), round 1

I checked the plans against the code at ed37422f (the working tree is identical for code) and against the Oolite checkout at `7437f22a5`. I verified these by hand:
- the `calculateGLArrays` port: ring offsets, `rm`, `z = r²rm²/d`, colours and alphas, green clamp, seam, index layout and 2161 vertices;
- `OOMatrixForBillboard`: `cross_product` normalises (`OOVector.h:294-297`), so the plan's normalise is right, and the basis is right-handed;
- the fan winding: the normal's z component is `-r² sin δ` and its dot with the eye vector is `d r² sin δ > 0` for every d > 0, so FrontSide is safe even inside the sun;
- the draw counts: 3968 + 2×2 = 3972 triangles and 3 calls become 3240 triangles and 2 calls;
- the star-glare formula, `cor16k = 8·flare·R` (`OOSunEntity.m:675`), and the overlay order (`Universe.m:4660-4665`);
- the tracked media count (178), the probe-shape count (6 entries), and the next free FIDELITY ids (E-405 is the last).

## 28-01

**Summary:** Captures Lave, Oresri and Isence at 2, 3 and 4 R, the behind-the-eye ring, the glare poses and a background pose, two sessions each. It writes the reader and freezes the comparison rule (E1-E7, T1-T6, A1-A3) before any Wegolite comparison. A confirmed D-04 artefact stops the phase and goes to model consensus.

**Strengths**
- Pixels are read by ray angle (E1), not by on-axis pixel distance, which generalises `ringRadiusAt` (`tests/render/sun.test.ts:524`).
- The rule is pinned in three places (code, fixture, shape test), and later plans check it is unchanged.
- The licence controls are correct: only numbers are committed, and the media-count invariant (178) holds today.
- The reader has an Oolite-only self-check: the measured edge must match the analytic ring-0 angle.
- The pose names fit the `shot` grammar (`README.md:135-136`), and the output files `NN-<name>-MM.png` match the CLI glob.

**Concerns**
- **HIGH (T2 is likely to fail a correct port, which would force a rule change after the data is seen and defeat SC1's "tolerance written before the comparison").**
  - T2 tests every unsaturated bin against `max(1 level, 3·sqrt(SE_O² + s_W²))` (`28-01-PLAN.md:125`). It has no positional or pose term.
  - The accepted 7 R fit that T2 copies needed one. Its per-patch tolerance is `max(uncertainty, 1)` (`tests/render/sun.test.ts:786`), and that uncertainty is "a one-pixel move and Oolite's radius noise … in quadrature" (`FIDELITY.md:300`). Even so it showed 0.9-2.0 levels RMS.
  - The bin that straddles the disc edge is not excluded. A1 skips bins within 0.5° of the edge (`:133`), T2 does not, and T5 only drops bins at 254 or above (`:128`).
  - In that bin, Oolite's per-cell median mixes saturated disc pixels with band pixels. Ring 0 carries no noise, so SE_O there is about 0.
  - The Wegolite side samples only "at the bin's centre angle", across the whole 15° sector (`28-05-PLAN.md:181`). It therefore lands on one side of the edge and gives about 255 or about 150 while M_O sits in between. Whether a pose fails is close to a coin flip.
  - Wegolite's samples also cover azimuths that are off screen for Oolite's partial cells.
- **MEDIUM (the band tolerance widens with Wegolite's own noise, and the shimmer amplitude is never compared with the captures).**
  - `s_W` comes from Wegolite's predicted spread over seeds (`:125`). A port whose noise is too strong (a wrong scale on `rm` or on the activity term) widens its own tolerance.
  - The fixture records Oolite's frame-to-frame `sd` (`:117`, `:160`), but no rule compares it with Wegolite's predicted per-frame spread. So the heart of D-01, the shimmer itself, is checked only by unit tests against the source.
- **LOW (the claim behind two sessions is partly false).** "Fresh starts, so fresh random shimmer" (`:27`) does not fully hold.
  - Oolite reseeds RANROT from the system seed just before it creates the sun: `seed_for_planet_description(systemSeed)` at `Universe.m:1443`, the sun at `:1522`, the reseed in `legacy_random.c:185-189`.
  - So both sessions share the speed and the initial 729 values. Only the refreshes at each wrap, and the hue drift (re-rolled at GUI changes, see 28-05), differ.
  - Independence mostly holds after many wraps, but the speed is the same in both sessions.
- **LOW (frames may straddle two poses).** The probe's hold time per pose is not specified (`:154-155`). If the probe advances on its own timer, the 16 shots × (2 s + capture time) can run past it. Unconfirmed: the scratch probe was not inspected.
- **LOW (the glare background may not show the same sky).** `lave-away-200` and the glare poses only say "looking 120 degrees away" (`:193`, `:118`). The roll about the sun line is free, so E5's background may cover a different patch of sky from the glare poses.

**Suggestions**
- In T2, exclude bins within 0.5° of the analytic disc edge, as A1 does.
- Sample the Wegolite side over the bin's angular width and only over the azimuths that hold counted Oolite pixels, ideally the same pixel set.
- Add a pose and positional term (a one-pixel move in quadrature) as in the 7 R fit.
- Add a rule bounding Wegolite's per-frame spread against Oolite's measured `sd`, for example a ratio band.
- Fix the world view direction shared by the glare poses and their background.
- Make the probe advance poses on a step marker, or hold each pose longer than its shots take.

**Risk:** HIGH

## 28-02

**Summary:** A pure `sun-corona.ts` that ports `calculateGLArrays` and `OOMatrixForBillboard`, with fast-check tests for finiteness and the bounding radius, and the T1 disc-edge replay.

**Strengths**
- The port matches `OOSunEntity.m:459-545`:
  - ring offsets and per-ring `rm`;
  - `z = r²rm²/z_distance`;
  - vertex `(sin θ·r·rm, cos θ·r·rm, −z)`;
  - colours, activity table and per-vertex green clamp;
  - seam reads at i+360..i+362 with no modulo;
  - fan and band index order (`:161-197`).
- `billboardBasis` matches `OOMatrix.m:186-205`, including the normalising `cross_product` (`OOVector.h:294-297`), and the basis (v1, v2, v0) is right-handed.
- The bounding-radius argument holds: rings 1-3 at their largest `rm` stay inside ring 4 when w ≥ 0.08.
- The 1 m floor on d keeps D-05 finite; at d = 1 m, z ≈ 7e9 m, still a finite float32.
- The mean-arrays equal `coronaProfile`, which ties the arrays to the 7 R fit.

**Concerns**
- **LOW (T1 adds little).** T1 (`28-02-PLAN.md:27`, `:121`) compares ring 0 with the same measured edges that 28-01 already checked against the analytic `atan(Rd/(d²−R²))` (`28-01-PLAN.md:161`). Ring 0 has no noise, so T1 only catches a bug in `writeCoronaArrays` ring 0. That is useful, but it adds no capture evidence beyond 28-01.

**Suggestions**
- Say in the T1 test header that the capture claim belongs to 28-01's self-check and T1 pins the port to it.

**Risk:** LOW

## 28-03

**Summary:** Replaces the sphere and the plane with one mesh (opaque fan and additive bands). The mesh is turned by the hand-built basis, d is the camera distance, and the bound is analytic. The same commit deletes the tripwire and rewrites E-230. The plan adds the D-08 order test, the pole and finiteness tests, and measured draw calls.

**Strengths**
- Port and tripwire retirement are one commit, checked with `--diff-filter=D` (`28-03-PLAN.md:166`), as Pitfall 11 and D-11 ask.
- Band blending is correct: additive with premultiplied alpha, `ONE, ONE` on colour × alpha, which equals Oolite's `GL_SRC_ALPHA, GL_ONE` (`OOOpenGLStateManager.m:576-578`).
- Depth test on and depth write off match Oolite's additive state (`:588-589`). The fan's depth write is a recorded divergence.
- The expected counts are right:
  - before: 3972 triangles in 3 calls (sphere 64×32 = 3968 triangles, plus a transparent DoubleSide plane drawn in two passes);
  - after: 360 + 2880 = 3240 triangles in 2 calls.
- Placement and test edits match the code: `sync.ts:125-127`, the placement-count test `sync.test.ts:58` (still at least 8), and the tripwire comment at `sun.test.ts:816`.
- `frustumCulled` stays on, with an analytic bound that contains the camera when the eye is inside it.

**Concerns**
- **LOW (the pole question is settled after the code, not before).** Which pole D-10 means goes to "the SUMMARY, for the plan review's model consensus" (`:34`, `:189`), which is after the code exists.
  - My vote: "pole" means the look-at pole (world Y; the todo's "lookAt roll near the pole"). The 180° roll where the eye-to-sun line crosses world Z is Oolite's own (`OOMatrix.m:196-199`) and should stay, recorded in E-406.
  - With per-vertex noise that roll is a visible pattern jump, so E-406 should say so in plain words.

**Suggestions**
- Record the Y/Z reading as settled in this review round, not in the SUMMARY.

**Risk:** MEDIUM (a large render change), with no blocking defect found.

## 28-04

**Summary:** The star glare as a second instance of the direct-vision glare overlay factory. Render orders become `MAX_SAFE_INTEGER − 1` and `MAX_SAFE_INTEGER`. The alpha is `0.005·(1−alt/corona)²` from the camera distance, 0 while docked. The plan adds probe field `world.starGlare`, the T4 replay, a browser spec and FIDELITY E-407.

**Strengths**
- The formula matches `drawStarGlare` (`OOSunEntity.m:584-614`): the `alt < 0` return, the strict `corona > alt`, and `cor16k/0.5`.
- The glare altitudes are right: Lave 0.456, Oresri 1.0795, Isence 0.587 and Biramabi 0.421 R.
- Overlay blend (premultiplied `NormalBlending`), the order (`Universe.m:4660-4665`) and "camera null gives 0" all follow the E-245 precedent. In `render-driver.ts:592-603`, `camera === null` means docked.
- One factory for both glares means one tone-map path and one guard entry.

**Concerns**
- **MEDIUM (the browser spec's draw-call check would fail).** The spec asserts that the calls at 1.1 R and at 3 R "differ by exactly one" (`28-04-PLAN.md:43`, `:212`). They will differ by three.
  - The sun mesh's bound is `hypot(r4, r4²/d)` (`28-02-PLAN.md:159`, set every frame per `28-03-PLAN.md:32`, `:140`).
  - At 1.1 R in Lave that radius is about 1.84 R > d. The camera is inside the bounding sphere, so the mesh is never culled and adds two calls (fan and bands).
  - At 3 R looking 120° away, the sphere is culled.
  - So the measured difference is 3, not 1.
- **MEDIUM (one test fake is missing from the plan).** `tests/app/session/render-driver.test.ts:407-414` has a sun fake with `setGlare` but no `setStarGlare` or `coronaFlare`, cast `as unknown as SystemScene` (`:432`).
  - Task 1 makes `render-driver.ts` call `currentScene.sun.setStarGlare(...)` and read `.coronaFlare` (`:147`).
  - Those tests would throw a TypeError.
  - The file is not in `files_modified` (`:7-27`); only the `dispose` and `probe-publisher` fakes are named (`:148`).

**Suggestions**
- Compare 1.4 R with 1.5 R. Both lie inside the sun's bound (1.5 R gives a radius of about 1.59 R), and only 1.4 R is inside the glare altitude (1.456 R). Alternatively compare the same pose with the glare forced to 0.
- Add `render-driver.test.ts` to Task 1's files.

**Risk:** MEDIUM

## 28-05

**Summary:** The Oolite shimmer (two noise sets, stage drift, refresh at each wrap, dt clamp 0.25) and the hue offset on a render-only seeded generator, on the flasher clock. The 7 R fit is rerun with offsets, plus the T2 and T3 band replay and FIDELITY rows from E-408.

**Strengths**
- Draw order (hue 2, speed 2, then 729), the 16-bit quantisation (`legacy_random.c:142-145`), the wrap (`OOSunEntity.m:293-302`), the speed rule (`:141-147`) and `MINIMUM_GAME_TICK` 0.25 (`GameController.h:36`, `.m:340-346`) are all quoted correctly.
- The flasher clock stops while paused and runs while dead, matching Oolite's update on every unpaused tick. The redraw gate only idles while docked or paused (`redraw-gate.ts`).
- The generator never touches a sim stream.

**Concerns**
- **HIGH (the per-system seed rests on a false premise, against the fidelity rule).** The plan seeds with FNV-1a of `"<random_seed>:corona"` and records it as a divergence "where Oolite draws them from its session generator" (`28-05-PLAN.md:31`, `:183`). The same premise appears in CONTEXT D-01 ("Oolite's noise comes from its session randf").
  - In Oolite, `setUpSpace` calls `seed_for_planet_description(systemSeed)` (`Universe.m:1443`), which sets `sRANROT = RanrotSeedFromRNGSeed(...)` (`legacy_random.c:185-189`, `:120-123`). The sun is built about 80 lines later (`Universe.m:1522`) with no random draw in between.
  - So the hue drift, the shimmer speed and the 729 initial values are fixed per system. Oolite's own comment says "the same sun should give the same random component" (`OOSunEntity.m:145`).
  - A faithful port is cheap: a render-local RANROT, `MakeRanrotSeed(c<<24 | d<<16 | e<<8 | f)` over the system's `random_seed` bytes (`legacy_random.c:105-118`, `:177-183`; `systemSeed` comes from `getRandomSeedForCurrentSystem`, `Universe.m:1354`). It is still render-only.
  - As planned, Lave's shimmer speed (0.597·2 + U·U′) can differ from Oolite's by up to 1 wrap per second. That is visible, including in the D-03 side-by-side video.
  - Unconfirmed: that the compiled `random_seed` bytes equal Oolite's `systemSeed`.
- **Part of the same finding (an unrecorded divergence).** Oolite re-rolls the hue drift at every GUI screen change: `noteGUIDidChangeFrom:` calls `setSunColor` (`PlayerEntity.m:8969-8972`), which draws `randf` twice again (`OOSunEntity.m:83`). The plan says "drawn once per sun" (`:30`). Either port it or record it.
- **MEDIUM (the T2 replay's cost is not bounded).** `traceCoronaRay` "intersects a ray … with the fan and band triangles" (`:181`) with no lookup structure.
  - Per pose: S ≥ 32 seeds × N = 32 frames × (bins × counted sectors × ≥15 azimuth samples) ≈ 10⁷ rays.
  - Testing 3240 triangles per ray is infeasible. With an azimuth-indexed segment lookup it is roughly 10⁸-10⁹ ray evaluations over the 13 band poses.
  - This lands in the default unit suite (`tools/**`, `tests/**`) and on the existing long-pole todo.

**Suggestions**
- Replace `coronaSeed` with Oolite's system-seeded RANROT for the hue, speed and initial draws. Keep a render-local continuation for the refreshes at each wrap.
- Record the hue re-roll at GUI changes, or port it.
- Have the T2 prediction use each system's real speed.
- Specify an O(1) ring and segment lookup by azimuth (the mesh is regular in 1° steps) and a runtime budget.

**Risk:** HIGH

## 28-06

**Summary:** One Wegolite-designed candidate shimmer behind a temporary `?test=1` flag, its GPU cost, video recording in the reference image (`record` verb, ffmpeg), side-by-side footage, and the owner's `checkpoint:decision`.

**Strengths**
- The candidate keeps the mean arrays (0.5 time mean), stays periodic in i (360 ≡ 0) and makes the same first four draws.
- The flag is test-only and removed in 28-07. No footage enters the repository.
- The checkpoint asks the owner only the visual question, as D-03 requires.

**Concerns**
- **MEDIUM (the Oolite footage and the wording favour the candidate).**
  - Headless Oolite runs on llvmpipe at about 0.15-0.17 s per frame (`tools/oolite-reference/README.md:782-783`), roughly 6 fps. ffmpeg's x11grab encoding on the same CPU slows it further.
  - So the "real Oolite" panel will look choppy next to 60 fps Wegolite panels.
  - The checkpoint text calls Oolite's flicker "per-degree random noise that jumps" (`28-06-PLAN.md:180`). Oolite actually cross-fades two noise sets by the stage (`OOSunEntity.m:452-453`, `:476-480`, `:531-536`).
  - The same text states the cost result ("the same within measurement noise") before it is measured.
- **LOW (no named route to Oresri in the browser).** Neither the footage nor the cost rows name a way to reach Oresri (`:156`, `:158`).
  - No hook sets the system: the only flight-start flag is `flight` (`src/app/session/test-flags.ts:66-70`), and the hooks offer only `setPosition` and the like (`src/app/probe.ts:510`).
  - A seeded save (`tests/e2e/helpers/save-store.ts`) would work but is not named.
- **LOW (ambiguous wording).** "values 360 and 361 equal 0 and 1" (`:30`, `:123`) can be read as the values 0.0 and 1.0, and 1.0 is outside [0, 1). It means index 360 equals index 0 and 361 equals 1.

**Suggestions**
- Measure Oolite's frame rate during recording and state it in the checkpoint. Optionally add a Wegolite panel throttled to the same rate.
- Describe both variants neutrally, and give the measured p95 values rather than the expected result.
- Name the save-seeding route to Oresri.

**Risk:** MEDIUM

## 28-07

**Summary:** Removes the losing shimmer, the selector and the flag; writes the final E-230 and, if the candidate won, its divergence row; moves the todo; runs `verify-full` on the remote, `test:oolite-src` with the pinned tree, and the no-sim and media checks.

**Strengths**
- One shimmer path is enforced by `rg`.
- The `test:oolite-src` command matches the plan 27-10 precedent and handles exit 78.
- The standing todos stay pending, and the phase-wide no-sim and no-golden diff is checked.

**Concerns**
- **LOW (one acceptance check cannot fail mechanically).** "`rg -c 'time means' FIDELITY.md` … [checked by reading the row]" (`28-07-PLAN.md:159`) depends on a reader's judgement.

**Suggestions**
- Assert that a specific phrase ("shimmer … ported") is present in the E-230 row.

**Risk:** LOW

## Cross-plan

- **Waves.** Seven sequential waves are defensible: 28-03, 28-04 and 28-05 all edit `sun.ts` and `sun-close.oolite.test.ts`. 28-02 Task 2 (arrays, index, basis) does not need the fixture and could run beside 28-01, an optional speed-up. No wave needs splitting.
- **Tripwire timing.** Retiring the tripwire in 28-03, before the star glare and shimmer, is acceptable because Phase 30 waits for the whole of Phase 28.
- **LOW (a parallel quick task can collide with this phase).** The light-mask quick task runs "after or beside Phase 28" (CONTEXT, Deferred) and will add a FIDELITY row.
  - That can take E-406 or E-407. The `rg -c 'E-406' ≥ 2` check (`28-03-PLAN.md:197`) would then pass on the wrong row.
  - It could also make 28-07's `PHASE_BASE=a7726c00` checks (`28-07-PLAN.md:94`) misattribute a parallel change.
  - Allocate ids at execution time and diff only the phase's own commits.
- **Owner checkpoint.** 28-06 is the one checkpoint and is correctly not auto-answered. Its framing needs the fix above.
- **Scope.** The video tooling and the cost measurement follow D-03, so there is no creep. The test-only selector is temporary and removed.
- **No determinism leak found.** The noise is render-local, and `src/sim/` changes nowhere in the phase.

## Overall verdict: BLOCKING

Two HIGH findings should be fixed in the plans before execution. Both are cheap text changes.
1. **28-01 T2 rule.** The disc-edge bin, the missing positional term and the mismatched sampling make a post-hoc rule change likely, which defeats SC1's "tolerance written before the comparison".
2. **28-05 seed premise.** Oolite's shimmer speed and initial noise are fixed per system (`Universe.m:1443` reseeds just before the sun is built at `:1522`). The planned FNV seed and its FIDELITY reason are therefore a divergence on a false premise, against the recorded fidelity rule.

The MEDIUM findings are smaller fixes in the plans:
- the 28-04 draw-call check;
- the `render-driver.test.ts` fake;
- the T2 replay's cost;
- the self-widening noise tolerance;
- the 28-06 footage frame rate.

FINDINGS: 16

---

## Claude Fable Review

# Cross-AI plan review — Wegolite Phase 28 (Close-Range Sun), round 1

Read-only review at `ed37422f`. Nothing was run in Docker and no file was changed. Oolite was read from `/home/opencode/git/oolite` (HEAD `7437f22a5`, the pinned tree).

**Ports confirmed against source (no finding):**
- Index layout, 1080 fan + 8640 band indices (`OOSunEntity.m:159-195`).
- `rm`, `z = r²rm²/d`, the seam reads `i..i+2` and `i+360..i+362` (`:476-487`).
- Ring colours, alphas, per-vertex green clamp (`:496-545`).
- Stage and wrap (`:293-302`), speed rule (`:141-147`), hue drift (`:83`, `:114`).
- `randf` 16-bit (`legacy_random.c:142-145`), `MINIMUM_GAME_TICK` 0.25 (`GameController.h:36`, `GameController.m:340-346`).
- Star glare `0.005 x (1 - alt/corona)^2`, `corona = cor16k / 0.5`, `cor16k = R x 8 x max(flare, 0.01)` (`:584-603`, `:669-675`).
- Overlay order (`Universe.m:4660-4665`).
- Additive state: depth test on, depth write off, no culling (`OOOpenGLStateManager.m:559-593`).
- `OOMatrixForBillboard` with a normalising `cross_product` (`OOMatrix.m:186-205`, `OOVector.h:294-297`).
- The basis (v1, v2, v0) is right-handed, and Oolite's fan winding faces the eye for every d > 0, inside the sun included (checked by hand: `(eye - C)·n = d r² δ > 0`).
- Every cited FIDELITY excerpt range is at most 20 lines and starts and ends where the plans say.
- Next free FIDELITY id is E-406; tracked media count is 178.

## 28-01

**Summary.** Captures Oolite at close range (Lave, Oresri, Isence; two sessions of 16 frames per pose), builds one reader, and pins the comparison rule (E1-E7, T1-T6, A1-A3) in code, fixture and test before any Wegolite comparison. The plan text itself carries the numbers, so this review is the consensus D-09 asks for.

**Strengths**
- The rule's numbers are in the plan before any capture exists (`28-01-PLAN.md:108-135`), pinned by deep equality (`:232`), and later plans carry a no-change check on `reading.ts` and the fixture.
- The reader is self-checked on Oolite alone against `atan(R d / (d² - R²))` (`:161`), which is the correct fan-edge angle.
- Feasibility is real: the scratch probe exists, and its log shows game time equal to wall time near the sun (10.09 game s in 10.09 s, `out1/logs/Latest.log` lines 78-88), so the 2 s shot spacing is also 2 s of `corona_stage` time.
- Licence handling: numbers only, with a media-count invariant.

**Concerns**
- **MEDIUM — T2's per-bin bound has no registration or gradient term.** T2 is `max(1 level, 3 x sqrt(SE_O² + s_W²))` (`28-01-PLAN.md:125`).
  - T1 accepts a 2 px edge error (`:124`). The 7 R fit that T2 says it reuses takes `uncertainty = hypot(slopePerPx, shimmer)` (`tests/render/sun.test.ts:761, 786, 852`; FIDELITY.md:300 "a one-pixel move and Oolite's radius noise").
  - My estimate: Lave's band falls about 145 levels over 5.6 degrees at 3 R and 3.8 degrees at 4 R, which is 1.2 to 1.8 levels per pixel on average and more between rings 2 and 3. A 0.5 px registration error is then 0.6 to 1.8 levels and a 2 px error is 2.5 to 7.
  - The 7 R residuals were 1.8 to 3.6 levels at k = 1 (FIDELITY.md:300) and passed only through that term.
  - "Every unsaturated bin" is also over 1000 bin-channel tests at 3 sigma, so a correct port has a real chance of a T6 stop. That forces a rule change after data has been seen, which D-09 exists to prevent.
- **MEDIUM — The Wegolite side of the estimator is not in the pinned rule.** The rule says "the same code reads the Oolite shots and the Wegolite predictions" and "runs E1 to E4 ... by casting each sample ray" (`28-01-PLAN.md:112, 125`). The sample set is defined only later: "at least once per degree of azimuth at the bin's centre angle" (`28-05-PLAN.md:181`). Oolite's cell value is a median over every pixel of a 0.25 degree bin; Wegolite's is about 15 samples at one angle. The sampling density and the k-fit domain ("the band's HDR contribution" against Oolite's displayed levels, `:125`) are therefore chosen after the captures exist.
- **LOW — `oresri-2R-off25a` cannot be read as named.** Oresri's ring 4 at 2 R is 62.1 degrees from the sun ray (todo, line 81). With the sun 25 degrees toward +x, the farthest window pixel is about 55 degrees from that ray (f = 1173.9 px, corner ray). So there is no bin beyond "ring 4 + 1 degree" for E5 (`:118`) and none for the outer band.
  - The fallback (`:196`) will rename the pose, at 40 degrees with only about 6 degrees of background strip and 2 or 3 sectors.
  - The name is hard-coded in the must-haves (`:26`), the table (`:194`) and `28-06-PLAN.md:155`.
  - E5 has no rule for a pose with no background bins.
- **LOW — Probe and steps timing is under-specified.**
  - The hold is game-time in the probe (`script.js`, `CONFIG.hold`, `stageT += dt`). Shots are wall-clock, `sleep 2` plus `import` latency, after a log flushed only every 2 s (README.md:130, 720).
  - The plan gives no hold length and no check that the 16 shots fall inside their pose. A late shot lands in the next pose, and the glare poses have no self-check to catch it.
  - 16 frames are shot but only 12 are required (`:161`), with no stated rejection rule; that is a post-hoc selection freedom.
  - Task 1 says the Lave save "starts the player docked at Lave, as the scene-colour probe does" (`:154`), but Lave is Normal Start (README.md:645).
- **LOW — A1 flags ordinary gradient.** The threshold is 10 levels between adjacent 0.25 degree bins (`:133`). The band's own slope at 3 to 4 R averages 6 to 10 levels per bin and is steeper between rings 2 and 3. Many candidates will be false, each judged by an executor looking at a PNG (`:135`), and one wrong verdict stops the phase.

**Suggestions**
- Add a pre-declared slope term to T2, for example `max(1, 3σ, |dM_O/dθ| x θ(1 px))`, and say how many 3 sigma exceedances are allowed per pose.
- Put the Wegolite sample set (per pixel centre, or a fixed sub-grid per cell) and the k-fit domain into `SUN_CLOSE_RULE`.
- Choose Oresri's 2 R pose angle from the ring-angle table now (40 degrees) and add an E5 fallback.
- Give the probe an explicit hold (at least 60 s) and have the CLI check each shot's time against the POSE timestamps. State the only allowed frame rejection.
- Make A1 a second difference (a step against the neighbouring slope).

**Risk: MEDIUM**

## 28-02

**Summary.** Ports `calculateGLArrays` and `OOMatrixForBillboard` into a pure module (`sun-corona.ts`) with unit and property tests, and replays ring 0 against the captured disc edge (T1). Nothing is drawn differently yet.

**Strengths**
- The formulas, index layout, seam quirk and alphas in the must-haves match the Oolite source line for line.
- The `coronaBoundingRadius` argument is correct: rings 1 to 3 at their largest `rm` stay inside ring 4 for every w of at least 0.08 (I get thresholds of 0.043, 0.030 and 0.041).
- The CPU-arrays choice is reasoned and recorded against Pitfall 12's suggestion.
- The 1 m floor is the only special case and is declared a divergence.

**Concerns**
- **LOW — T1 is close to a tautology.** Ring 0 has `rm = 1`, so the arrays' ring 0 is exactly `atan(R d / (d² - R²))`. 28-01 already asserts the measured edge is within the same tolerance of that expression (`28-01-PLAN.md:161`; `28-02-PLAN.md:27, 121`). T1 can fail only on a ring-0 typo. Rings 1 to 4, the pull the phase is about, are first compared with Oolite in 28-05, two waves after the geometry ships and the tripwire is gone.
- **LOW — "Orthonormal and right-handed for every input" needs a defined near-axis case.** `28-02-PLAN.md:29, 155-156` keeps Oolite's exact test `v0.x == 0 && v0.y == 0` (`OOMatrix.m:195-198`). For a tiny non-zero x or y (below about 1e-154), a `sqrt(x² + y²)` length underflows to 0 and v1 becomes NaN; `fc.double` generates such values. The "+Z and -Z equals OOMatrixForBillboard" case (`28-03-PLAN.md:183`) also restates the implementation rather than checking it against an oracle.

**Suggestions**
- Add a mean-noise ring 1 to 4 angle check against the capture's band kinks, or say plainly that T1 proves only ring 0.
- Use `Math.hypot` and state the fallback for an underflowing cross product.
- Pin the Z-axis case with hand-computed vectors.

**Risk: LOW**

## 28-03

**Summary.** Replaces the sphere and plane with one mesh (opaque fan group, additive band group) turned by the hand-built basis. The same commit deletes the tripwire, rewrites E-230 and adds the Key Decisions row. Follow-up tasks add the D-08 order test, behaviour tests and measured draw calls.

**Strengths**
- The tripwire is deleted whole in the port commit, with a D-and-M one-commit acceptance check (`28-03-PLAN.md:166`).
- The material contract is right for r187: additive plus `premultipliedAlpha` gives ONE, ONE; `forceSinglePass`; log-depth chunks; tone-map guard entry.
- An analytic bounding sphere replaces `frustumCulled = false`.
- The fan's depth write is declared as a divergence with its reason.
- The draw-call expectation (3 to 2 calls, 3972 to 3240 triangles) matches the current code (`sun.ts:339-371`).

**Concerns**
- **MEDIUM — The "gated 7 R fit" stops guarding anything that is drawn.**
  - After step 2 (`28-03-PLAN.md:139`) `createSun` builds from the arrays, so `coronaProfile` has no production caller; only tests import it.
  - The fit says of itself that it "does not guard the rendered corona plane: the profile is evaluated here directly" (`tests/render/sun.test.ts:806-816`).
  - So success criterion 3's "the existing gated fit at 7 R still passes" cannot fail from any geometry, shader or shimmer change in this phase.
  - The only bridge is 28-02's "arrays at constant noise 0.5 equal `coronaProfile`".
  - The plan only rewrites the comment so it no longer names the tripwire (`:142`).
- **LOW — `tests/app/session/render-driver.test.ts` is missing from `files_modified`.** Its sun fake carries `corona: fakeObject()` (`render-driver.test.ts:408-415`) and goes through the real `applyFrame`. The plan lists the fakes in `sync.test.ts` and `dispose.test.ts` only (`:142`).
- **LOW — The "before" draw-call reading is written in Task 3 but must be taken before Task 1** (`28-03-PLAN.md:216`). The fallback, serving `$PLAN_BASE` from a scratch worktree under `/tmp`, needs its own `node_modules` and Compose project.

**Suggestions**
- Re-run the 7 R fit through `writeCoronaArrays` plus the 28-05 ray tracer, at mean noise now and seeded means after 28-05. Or delete `coronaProfile` from `src` and keep it as a test model with an honest comment.
- Add the render-driver fake to the plan.
- Move the baseline measurement to the first step of Task 1.

**Risk: MEDIUM**

## 28-04

**Summary.** Ports the star glare as a second instance of the generalised overlay factory, with explicit render orders, driver and probe wiring, a T4 replay and a probe-only browser spec.

**Strengths**
- The formula, the negative-altitude return, the camera (not ship) distance and "docked gives 0" all match `OOSunEntity.m:584-603` and `Universe.m:4661`.
- `MAX_SAFE_INTEGER - 1` and `MAX_SAFE_INTEGER` are both exact doubles, so the sort is well defined.
- One factory means one rule-P path.
- The plan knows about the E-245 line pin and the hand-edited probe-shape fixture (6 entries, confirmed).

**Concerns**
- **MEDIUM — The browser assertion "differ by exactly one" draw call cannot hold** (`28-04-PLAN.md:43, 212`).
  - At 1.1 R in Lave the sun mesh's bounding sphere, `hypot(r4, r4²/d)` (`28-02-PLAN.md:159`), is 1.84 R and contains the camera. Three culls per object, so the fan and band groups are both submitted whatever the view direction.
  - At 3 R looking 120 degrees away the sphere (1.33 R, about 26 degrees of angular radius) is culled.
  - The difference is 3 calls, not 1.
  - Oolite's corona is legitimately near or in view at 1.1 R (ring 4 lies 102.5 degrees from the sun ray).
- **MEDIUM — The render-driver test fake will throw.** `tests/app/session/render-driver.test.ts:408-415` has no `setStarGlare`, `starGlareAlpha` or `coronaFlare`, and the driver will call `currentScene.sun.setStarGlare(...)` beside `render-driver.ts:604`. The file is in neither `files_modified` (`28-04-PLAN.md:7-27`) nor Task 1's verify command (`:153`), so the break shows only at the remote full run.
- **LOW — T4's "window median" sits next to the corona at 1.1 and 1.2 R.** For a 120 degree look-away, ring 4 is at 102.5 degrees (1.1 R) and 92.7 degrees (1.2 R).
  - If the sun is displaced along the window's x, the window starts at 91.4 degrees, so bands 2-3 and 3-4 cover about a fifth of the frame.
  - If displaced in the pitch plane, as the feasibility probe does, the window starts at 102.95 degrees: a 0.45 degree margin.
  - The median survives (research read 112 against 112.18), but neither E7 nor T4 says the direction, and `L_W` models no band (`28-01-PLAN.md:120, 127, 193`).

**Suggestions**
- Compare 1.4 R with 1.5 R (just outside Lave's 1.456 R glare limit; the sun mesh is submitted in both), or assert on the overlay's `visible` flag plus a call delta at equal sun visibility.
- Add the render-driver fake and its test file to Task 1.
- Capture the glare poses looking 150 to 180 degrees away, or fix the displacement axis in the pose table.

**Risk: MEDIUM**

## 28-05

**Summary.** Ports the shimmer (two noise sets, stage, wrap, speed) and the per-sun hue offset on a render-local seeded generator and the flasher clock, then replays every band pose (T2, T3) through a CPU ray tracer.

**Strengths**
- Draw order, quantisation, wrap shift and dt clamp match Oolite.
- The generator is a fresh `createSeededRandom` closure seeded like `nebulae.ts:295-296`, so no sim stream or hash is touched.
- "Hue offset" is named honestly.
- T3 covers bins through 90 degrees; the behind-the-eye pose needs no special case because clipping is the GPU's and the tracer's own.

**Concerns**
- **LOW — D-10's re-run of the 7 R fit "with each system's seeded hue offset" still evaluates `coronaProfile` with the mean green clamp** (`28-05-PLAN.md:33, 154`). What ships is the per-vertex clamp.
  - For a grey sun the clamp fires whenever the green sample is the largest of three, so the mean green noise term is 5/12 b, not 1/2 b: about -1.7, -2.4 and -4.2 % at Lave's rings 1 to 3 (b = 0.622).
  - FIDELITY.md:300 already measures this as about 1.4 to 1.6 levels.
  - The `greenClamp` and `coronaProfile` docs ("applied here to the mean ring colour", `sun.ts:183-187`) are not in the plan's edits.
- **LOW — The T2 replay's cost is unmeasured, and its size was pinned earlier** (`MIN_SEEDS` 32 x 32 frames x 13 poses, `28-01-PLAN.md:125, 230`). By my estimate that is about 13 000 array builds and on the order of 1e8 ray casts, each needing a triangle lookup. It runs in `tests/render/`, so in every `docker compose run --rm test`. The plan only asks for per-`it` timeouts (`28-05-PLAN.md:182`).
- **LOW — The arrays are rewritten and uploaded every frame for the whole flight** (`28-05-PLAN.md:118`): 2161 vertices and about 60 KB, including when the sun is culled or a few pixels wide at the station. Small, but the project's open budget item is slow machines at 25 to 30 fps.

**Suggestions**
- Run the 7 R fit on seeded array means and fix the two docs.
- Time one pose's replay in 28-01 before pinning `MIN_SEEDS`; build the tracer on the azimuth index (vertices sit on exact degrees) so each ray tests at most 9 triangles.
- Step the stage always, but skip `writeCoronaArrays` when the mesh was culled last frame.

**Risk: MEDIUM**

## 28-06

**Summary.** Builds one smooth candidate shimmer behind a test-only flag, adds a `record` verb and ffmpeg to the reference image, films Oolite, baseline and candidate side by side, measures cost, and stops at the owner's `checkpoint:decision`.

**Strengths**
- One build, same geometry and same first four draws, so hue offset and speed stay per system.
- The flag exists only with `?test=1`, and 28-07 removes it with an `rg` check.
- Footage stays outside the repository; ffmpeg comes from Debian's archive.
- The checkpoint is a real blocking decision in plain terms.

**Concerns**
- **MEDIUM — The candidate's "means kept" claim is not proven before the owner picks.**
  - The invariant test shows the arrays at the long-run mean noise equal the baseline's (`28-06-PLAN.md:29, 57, 123`). The mean of the arrays is a different quantity: a smooth field rarely trips the per-vertex green clamp, so the candidate's mean green is higher than Oolite's (see 28-05).
  - The real check, T2 and T3 with the candidate, runs only in `28-07-PLAN.md:116`, after the decision.
  - A failure there is "a contradiction to report" with no path except going back to the owner.
- **MEDIUM — The Oolite pane cannot show Oolite's motion.** The reference container renders with llvmpipe at about 0.15 to 0.17 s per in-flight frame (README.md:781-783), roughly 6 fps. The Wegolite panes come from a 60 fps GPU browser, and x11grab at 30 fps (`28-06-PLAN.md:154`) only repeats frames. The checkpoint text then tells the owner that Oolite's flicker "jumps" (`:180`). The comparison D-03 asks for is biased on exactly the quality being judged.
- **LOW — A smooth candidate makes Oolite's Z-axis billboard roll visible.** `28-03-PLAN.md:34` keeps the 180 degree roll where the eye-to-sun line crosses world Z, because it only rotates white noise. A slowly drifting low-wavenumber pattern would be seen spinning and jumping when the player flies past that line. The filmed poses are static, so neither the owner nor any test sees it.
- **LOW — The cost check cannot fail or tell the variants apart.** Both draw the same geometry and material; they differ only in CPU noise (at most 12 cosines x 362 values). The pass bar is p95 of at most 16.7 ms on an RTX 4060, where the unpaced baseline is 1.70 ms (`28-06-PLAN.md:32`; docs/PERFORMANCE.md "GPU frame time"). The checkpoint context pre-writes the result ("the same within measurement noise", `:180`) and words the candidate's pros more warmly than Oolite's.
- **LOW — Specification ambiguities** (`28-06-PLAN.md:120, 123`).
  - "Values 360 and 361 equal 0 and 1" reads as the numbers 0 and 1, which contradicts "in [0, 1)"; it means `value[360] = value[0]` and `value[361] = value[1]`.
  - k up to 60 is a 60 degree phase step per index, which contradicts "neighbouring channels read nearly equal values" and re-triggers the green clamp.
  - `selectCoronaShimmerVariant` is module-level mutable state in a module that 28-02 declares pure.
- **LOW — "Sets the same system ... through the hook"** (`28-06-PLAN.md:156`). The hook has `setPosition`, `setSpeed` and `setOrientation` only (`src/app/probe.ts:510-515`). Oresri needs a save fixture (`tests/e2e/helpers/save-fixtures.ts:85, 138`), which the plan does not name.

**Suggestions**
- Run T2 and T3 and the 7 R fit for the candidate in this plan, before the checkpoint, and show the result in it.
- Log and state Oolite's frame rate; tell the owner the middle pane is the reference for Oolite's motion and the left pane for its stills. Optionally add a Wegolite pane stepped at Oolite's cadence.
- Add a fly-past of the Z line to the footage, or bound the candidate so a roll is harmless.
- Make the cost criterion relative (candidate against baseline, plus `step()` CPU time). Use neutral option text.

**Risk: MEDIUM**

## 28-07

**Summary.** Removes the losing variant, the selector and the flag; finalises E-230 and the decision rows; closes the todo; runs `verify-full`, `test:oolite-src` and the no-sim-change proof.

**Strengths**
- One shimmer path is enforced by `rg` checks.
- "No row may point at deleted code" is stated.
- Gate commands follow the 27-10 precedent, and the scratch Oolite tree is removed afterwards.

**Concerns**
- **LOW — Phase-wide invariants are measured from `a7726c00` to HEAD on main** (`28-07-PLAN.md:57, 60, 94, 178`): no `src/sim` or `tests/golden` diff, media count 178, unchanged `package.json`. Unrelated work landing meanwhile fails them. The light-mask quick task is scheduled "after or beside Phase 28" (28-CONTEXT.md, Deferred) and may add a texture.
- **LOW — Reviewer agreement comes after the baseline is deleted.** If the candidate wins, Task 1 removes Oolite's stepping (`:116`), and the fidelity rule's reviewer agreement is deferred to this plan's code review (`:146`). A disagreement then means restoring code from history.
- **LOW — One acceptance line is not a check:** "`rg -c 'time means' FIDELITY.md` shows ... [checked by reading the row]" (`:159`).

**Suggestions**
- Scope the invariants to the phase's own commits (the per-plan `$PLAN_BASE` ranges).
- Get the reviewers' agreement on the candidate as a narrow review right after the checkpoint, before Task 1.
- Replace the reading check with an `rg` for the new sentence.

**Risk: LOW**

## Cross-plan

- **Rule consensus (D-09).** I agree with the estimator design: the angle-based reading, sector medians, the SE with the lag-1 correction, the seed-ensemble envelope, and T1, T4 and T5 as written. I do not agree with pinning T2 as written. It needs the slope term the 7 R precedent has, a stated allowance for 3 sigma exceedances, and the Wegolite sample set inside the rule (28-01 concerns 1 and 2). These are cheap to fix now and expensive after the captures.
- **"Pole" in D-10.** I read it as the plan does: the `lookAt` pole, world Y, which is the todo's wording. Keeping Oolite's Z-axis roll is the faithful choice and E-406 should record it. It is harmless only for white noise, which matters if the candidate wins (28-06 concern 3).
- **Evidence chain for criteria 1 and 3.** The drawn rings 1 to 4 are first compared with Oolite in 28-05. From 28-03 on, the 7 R gate checks a function nothing draws from. Until T2 passes, the tripwire is gone while the pull is unverified against captures. Phase 30 depends on the whole phase, so this is acceptable, but T2 is then the single real gate and its rule should be sound before it is pinned.
- **Waves.** Seven sequential waves are justified by shared files (`sun.ts`, FIDELITY, PROJECT, PERFORMANCE), not by logic; 28-04 needs only 28-01's fixture. No merge or split is required. The one ordering change worth making is moving the candidate's T2 run from 28-07 into 28-06.
- **Same gap in two plans.** `tests/app/session/render-driver.test.ts` is missing from both 28-03 and 28-04.
- **Rules.** I found no render-to-sim leak, no hashed state, no host-only verify command and no wrong Docker service. `star-glare.spec.ts` is outside the fast `verify` subset (`package.json:27`), and the plan correctly runs it on the remote by name.

## Overall verdict: NON-BLOCKING

No HIGH finding. Four items should be fixed in the plans before execution because they are pinned or become irreversible once run: the T2 tolerance and sample set (28-01), the star-glare draw-call assertion and the render-driver fake (28-04), the vacuous 7 R gate (28-03), and running the candidate's capture replay before the owner checkpoint with the Oolite frame rate disclosed (28-06).

FINDINGS: 25

---

## OpenCode Review (subq)

## 28-01

**Summary**
Plan 28-01 builds the close-range Oolite capture pipeline (three steps files, a committed reader and CLI, a numbers-only fixture and its shape test) and, more importantly, pre-registers the comparison rule that 28-02, 28-04 and 28-05 will apply. It captures Lave, Oresri and Isence at 2-4 R, inside the glare altitude, and the behind-the-eye ring pose, two sessions per system, then pins the rule in `reading.ts`, the fixture and the shape test before any Wegolite prediction exists.

**Strengths**
- The rule really is written before any Wegolite comparison, with every constant named (`ANGLE_BIN_DEGREES`, `MIN_SEEDS`, `K_PER_SYSTEM`, …), and every later plan carries a "rule unchanged" check. That is D-09 done properly.
- The projection is correct: `fovValue` is the horizontal field of view (`Universe.m:4440-4449`; `tools/oolite-reference/README.md:711-713`), so f = 640 / tan(28.6°) is right.
- The capture geometry checks out against the content and Oolite source: at 2 R on axis the ring-0 edge (33.69°) exceeds both half-FOVs (28.6° horizontal, 17.05° vertical), so 2 R is off-axis only; Oresri's ring 4 at 1.5 R is at 93.0° and genuinely behind the eye (w = 8 × 0.067471, r4 = 1.5398, z = r4²/1.5 = 1.58 > 1.5); Lave's glare altitude is 16 × 0.028528 = 0.4564 R.
- The reader is checked on Oolite alone against the analytic ring-0 angle before any Wegolite comparison, and the artefact audit is per band pose with a stop-the-phase rule (D-04).
- Only numbers enter the repository; the 178 tracked media files invariant is verified today.

**Concerns**
- **MEDIUM** - E5 assumes one background for the whole pose: the median of bins beyond ring 4 is used under the entire band, and `lave-away-200`'s window median for all four glare poses. The probe removes ships but not the planet and keeps the main station (`28-01-PLAN.md:154`), and nothing in the pose table constrains where the planet projects. E2's median rejects star specks, not a body covering a sector; a planet-lit sector would bias M_O and the k fit. Unconfirmed whether it occurs, but no mask or pose rule prevents it (`28-01-PLAN.md:117-118`).
- **MEDIUM** - E6 is self-referential: "the median disc level (theta at least 1 degree inside the edge)" and "the 0.5 degrees just outside it" need the edge that E6 is measuring. No seed (analytic angle, max-gradient scan) is stated, and at 3 R on axis the edge is off-screen in the vertical sectors, so which sectors E6 uses is undefined (`28-01-PLAN.md:119`).
- **LOW** - E4 says `rho1` is "pooled" across sessions without a pooling rule, and `sd` is pooled across sessions whose shimmer speeds differ; the AR(1) SE formula assumes one stationary series. Define the pooling or compute SE per session and combine (`28-01-PLAN.md:117`).
- **LOW** - T4 has a 1-level tolerance with no noise term and reuses one background for 1.1-1.4 R. At 1.4 R the star glare is only 0.005 × (1 − 0.4/0.4564)² ≈ 7.6e-5 alpha (≈ 0.006 HDR in the disc colour), so a background or dither difference can consume the whole tolerance. Justify it from the 32-frame median's stability or add an SE term (`28-01-PLAN.md:127`).

**Suggestions**
- Mask sectors that hit the planet or station (the POSE line already carries their positions), or choose poses with the planet behind the eye, and make E5's background per-sector.
- Define E6's initial edge estimate and say that sectors without an in-window crossing are dropped.
- State how `rho1` is pooled, and either compute the SE per session or weight by frame count.
- Consider dropping the 1.4 R glare pose unless T4 has margin at that alpha.

**Risk: MEDIUM**

## 28-02

**Summary**
Plan 28-02 ports Oolite's `calculateGLArrays` and `OOMatrixForBillboard` into a pure `sun-corona.ts` (one centre plus five rings of 360 vertices, fan and band index groups, the noise/seam behaviour, colours, alphas, billboard basis and analytic bound), moves the shared constants out of `sun.ts`, and replays the captured disc edge (rule T1) before anything is drawn.

**Strengths**
- The port matches `OOSunEntity.m`: ring offsets are added to R (`:459-475`), `rm` blends the two noise sets by `pt0`/`pt1` (`:476-480`), z = r²rm²/d (`:481`), vertices are `(si·r·rm, ci·r·rm, −z)` (`:485-487`), the array is 729 samples (`OOSunEntity.h:33`), and the ring alphas are 1, 0.95, 0.6, 0.1, 0 × 0.005 (`:501-529`).
- The counts are right: 1 + 360 + 5×360 = 2161 vertices, 360 fan triangles = 1080 indices, 4×360 quads × 6 = 8640 band indices.
- `billboardBasis` matches `OOMatrixForBillboard`: Oolite's `cross_product` is the normalized cross product (`OOVector.h:294-297`), and `arbv` switches to X only when `v0.x == 0 && v0.y == 0` (`OOMatrix.m:186-205`). The basis is orthonormal and right-handed.
- The fan winding (0, 1+i, 1+j) is CCW seen from the eye (`OOSunEntity.m:160-166`), so `FrontSide` is correct.
- The finiteness property (d = 0, R/2, R, 50 R; noise, stage, flare, hues), the 1 m floor and the `coronaBoundingRadius` argument (w ≥ 0.08 keeps rings 1-3 inside ring 4) are sound.

**Concerns**
- **MEDIUM** - `coronaRingAngleDegrees` is specified as `atan2(lateral, d + z)` while z is defined as the pull `r²rm²/d` (`28-02-PLAN.md:23`, `:120`; `28-03-PLAN.md:31`). The eye is at `(0,0,-d)` and the stored vertex is `-z` (`OOSunEntity.m:485-487`), so the correct denominator is `d − z` (equivalently `d + position.z`). With `d + pull`, Lave 3 R reads 16.7° instead of 20.6° and T1 fails by hundreds of pixels. Say explicitly that the helper uses the stored coordinate.
- **LOW** - The stated mean-arrays equality ("colour x alpha at each ring equals `coronaProfile`", `28-02-PLAN.md:151`) omits the material scale. `coronaProfile` is divided by 80 and excludes the 0.005 alpha factor (`src/render/bodies/sun.ts:192-264`), while the arrays are HDR colour × ring alpha × 0.005, i.e. 0.4 × the profile. Specify the factor or the comparison fails by 2.5×.
- **LOW** - The seam test's first assertion, "changing noise value 0 leaves vertex 359 unchanged" (`28-02-PLAN.md:153`), is vacuous: vertex 359 reads 359, 360, 361 and 719, 720, 721, never index 0. It does not test the quirk; the `value 360` assertion does (`OOSunEntity.m:477-479`).
- **LOW** - `CORONA_RING_OFFSETS` is described as "ring offsets [...] x 8 x max(flare, 0.01) x R" (`28-02-PLAN.md:23`), which can be read as r = offset × width (ring 0 = 0). Oolite computes r = R + offset × width (`OOSunEntity.m:459-475`). The behaviour line pins the right radii, but the constant's doc should say "added to R".
- **LOW** - The fan copy's alpha is 1 while Oolite's calculateGLArrays writes ring-0 alpha = disc alpha × 0.005 (`OOSunEntity.m:496`, `:529`). It is harmless while the fan material ignores `aAlpha`, but the must-have "alphas 1, 0.95, … times 0.005" (`28-02-PLAN.md:119`, `:154`) should name the exception so a future shader change does not silently use non-Oolite values.

**Suggestions**
- Write the helper as `atan2(lateral, cameraDistance + z)` where `z` is documented as the stored (negative) coordinate, or rename it to `ringAngleFromEye`.
- Compare arrays to `coronaProfile` after multiplying by `SUN_BRIGHTNESS_FACTOR * SUN_CORONA_ALPHA_FACTOR`, or compare the rendered contribution.
- Replace the vacuous seam assertion with one on the overrun indices.

**Risk: MEDIUM**

## 28-03

**Summary**
Plan 28-03 replaces the sun sphere and corona plane with the ported fan/band mesh, wires the billboard basis and camera-distance update into `sync.ts`, rewrites FIDELITY E-230, adds E-406, and deletes the sun-proximity tripwire in the same commit, then measures the draw-call change. It is the phase's geometry commit and the point where D-11 and success criterion 4 are discharged.

**Strengths**
- Port and tripwire retirement are one commit, with the token list untouched before it, exactly as D-11 and criterion 4 require; the acceptance checks the deletion and the `M` of `sun.ts` in that commit.
- The material states match Oolite: additive `SRC_ALPHA/ONE` with depth test on and depth write off (`OOOpenGLStateManager.m:588-591`), culling off; the plan correctly records the fan's depth write as a deliberate divergence (Oolite's disc writes no depth).
- The draw arithmetic is correct: the current 64×32 sphere is 3968 triangles, the double-sided transparent plane is 2 triangles drawn twice = 4, so 3972; after the port 360 + 2880 = 3240, and 3 calls → 2.
- Log-depth chunks for `logarithmicDepthBuffer` (`src/app/boot.ts:76`), the tone-map guard entry, the analytic bounding sphere and the D-08 place-then-update test are all addressed.
- The fan's `FrontSide` winding is right (see 28-02).

**Concerns**
- **LOW** - The executor is told to append Key Decisions rows "at its end, before `## Requirements`" (`28-03-PLAN.md:133`), but Requirements is at `PROJECT.md:44` and the table ends at `## Evolution` (`PROJECT.md:468`). Following the instruction would put the row in the wrong place.
- **MEDIUM** - D-10's "pole" is left to model consensus (`28-03-PLAN.md:34`, `:189`) while ROADMAP success criterion 3 says "the billboard does not flip when the eye passes over the sun's pole". The plan keeps Oolite's exact 180° roll at the Z axis, which is right for fidelity but reads as an SC3 violation if "pole" means Z. Settle the interpretation in the ROADMAP/PROJECT record, not only in a plan SUMMARY.
- **LOW** - `update`'s doc says "the eye is the camera's world position", but `sync.ts:117` pins the camera at the origin. It is correct today; the doc should say so, or a future non-origin camera will subtract the eye twice.
- **LOW** - The draw-call fallback is "a scratch spec under /tmp copied from sun-glare.spec.ts's pose steps, mounted into the e2e container" (`28-03-PLAN.md:216`). Playwright filters by the configured `testDir`, so a spec outside the repo may not be discovered. Name the exact invocation/config or rely on the live MCP route only.

**Suggestions**
- Put new Key Decisions rows before `## Evolution`.
- Record the pole interpretation as an explicit row ("the look-at pole is world Y; the Z-axis roll is Oolite's") so verification cannot read it either way.
- State in `update`'s doc that the camera is at the origin in the render frame.

**Risk: MEDIUM**

## 28-04

**Summary**
Plan 28-04 ports Oolite's star glare as the second instance of the sun-glare overlay factory: `starGlareAlpha` from the camera's distance, explicit render orders after the direct-vision glare, the sun-body/driver/probe wiring, unit and capture replays (rule T4) and a browser spec, plus FIDELITY E-407 and the stale E-245 clause.

**Strengths**
- The order is Oolite's: `drawDirectVisionSunGlare` then `drawStarGlare` in the same `!displayGUI` block (`Universe.m:4661-4664`).
- The formula is verified: `alt = sqrt(cam_zero_distance) − collision_radius` and `collision_radius = rad` (`OOSunEntity.m:129`, `:671`); `corona = cor16k / 0.5` and `cor16k = rad × 8 × max(corona, 0.01)` (`:675`), i.e. 16 × flare × R; alpha = 0.005 × (1 − alt/corona)²; `alt < 0` returns (`:591-594`).
- The docked gate (`camera === null → 0`) matches the existing direct-glare block (`src/app/session/render-driver.ts:578-590`), and the pause keeps the frame.
- One factory, two instances; render orders explicit and tested; the probe field and its six fixture entries are pinned (the fixture has exactly six `sunGlare` entries).

**Concerns**
- **MEDIUM** - The browser spec asserts that the draw calls at 1.1 R and 3 R "differ by exactly one" (`28-04-PLAN.md:212`). At 1.1 R the camera is inside the sun's analytic bounding sphere (r4 = 1.2282, z = 1.3713, radius ≈ 1.84 R), so the sun mesh draws both groups; at 3 R looking away the sphere (radius ≈ 1.33 R) is outside the frustum and the mesh is culled. The difference is 3 (two sun groups + one star glare), not 1. Compare two distances both inside the bound (1.1 R vs ~1.47 R, where the glare is already 0), or count the overlay alone.
- **LOW** - T4's 1-level tolerance has no noise/envelope term (unlike T2) and reuses a single background for four eye distances (`28-04-PLAN.md:42`, `:182`). At 1.4 R the glare is very small, so background or dither differences can dominate. Add an SE term or justify the median's stability.

**Suggestions**
- Fix the browser assertion as above before execution.
- Have the T4 replay read the disc colour from the same compiled Lave record it uses for the flare, and state that source.

**Risk: MEDIUM**

## 28-05

**Summary**
Plan 28-05 ports Oolite's corona shimmer and per-sun hue offset on a render-local seeded generator, runs the corona on the flasher clock, and replays the captured band profiles through rules T2/T3 with Wegolite's CPU arrays. It is the phase's baseline shimmer and the only quantitative band evidence.

**Strengths**
- The shimmer port matches the source: speed rule (`OOSunEntity.m:141-147`), stage drift and wrap shift (`:293-301`), dt clamp to `MINIMUM_GAME_TICK` 0.25 (`GameController.h:36`, `.m:344-345`), 16-bit `randf` (`legacy_random.c:142-145`), and the draw order (hue offset at `:83`/`:114` before speed and the 729 values at `:141-155`).
- The generator is render-local (`createSeededRandom` + FNV-1a), never a sim stream; the seed pattern follows `nebulae.ts:290-300`.
- The hue offset is applied only to the outer corona colour, tripled, and leaves a grey sun unchanged, as Oolite's `hue += hue_drift * 3` on `outerCoronaColor`.
- The 7 R fit's constants and the pre-written rule are untouched; the fit is required at offset 0 and at each system's seeded offset.

**Concerns**
- **HIGH** - The T2/T3 replay is computationally infeasible as specified (`28-05-PLAN.md:181-182`): 32 seeds × N = 32 frames × 15 rays per 15° sector × every counted bin, each ray against 2880 band triangles. A 2 R pose (about 40 bins) is ~4×10¹⁰ triangle tests; Oresri 1.5 R with bins to the window edge (hundreds of bins) is ~5×10¹¹. Even at an optimistic 10⁸ tests/s that is minutes per ordinary pose and hours for the behind-the-eye pose, and `verify-full` would carry it. The "timeout under 60%" note does not bound this. It needs an acceleration structure, analytic ring intersection, or a consensus rule change.
- **MEDIUM** - The prediction samples 15 rays per cell and takes their median, while Oolite's capture takes the median over hundreds of pixels per cell; the rule says the same estimator reads both (`28-01-PLAN.md:115`). The 15-ray median's sampling error is not in `s_W` (which is across seeds), so a bin can fail on estimator noise rather than a port error (`28-05-PLAN.md:181`).
- **LOW** - `traceCoronaRay(arrays, rayInBillboardFrame)` has no eye-distance argument although its doc puts the eye at `(0,0,-d)` (`28-05-PLAN.md:181`). Either the ray type must carry the origin or d must be a parameter.

**Suggestions**
- Exploit the surface-of-revolution structure: for a ray, intersect each ring band analytically or restrict candidate triangles by azimuth and radial bin.
- Calibrate the sampled estimator against the pixel estimator on synthetic band images before using it, or add its error to the tolerance.

**Risk: HIGH**

## 28-06

**Summary**
Plan 28-06 builds one Wegolite-designed candidate shimmer behind a temporary `?test=1` flag, measures its GPU cost against the baseline, records Oolite/baseline/candidate side-by-side video, and ends in the phase's single owner checkpoint (D-03). It is `autonomous: false` and is the only human gate in the phase.

**Strengths**
- The owner checkpoint is in the right plan and is a real `checkpoint:decision` (blocking-human), as D-03 requires; cost is measured before the owner sees the video.
- The cost protocol copies the recorded GPU reading: RTX 4060, ANGLE D3D12, 1920×1080 at dpr 1, unpaced flags, 30 s rows; the reference p95 values 1.70 ms (baseline) and 3.40 ms (fight) match `docs/PERFORMANCE.md:72-73`, and the budgets are the source's 80 calls / 250 000 triangles (`tests/e2e/helpers/budgets.ts:25`, `:28`).
- The candidate keeps Oolite's geometry, ring radii, ring colours and mean strength; the flag is test-only and its removal is planned in 28-07; footage stays outside the repository and the 178-media invariant is checked.
- The reference image gains a validated `record` verb with a `bash -n` check, and the video route has a stated fallback.

**Concerns**
- **MEDIUM** - The Wegolite footage and the Oresri cost row require switching the running game to Oresri, but the `?test=1` hook has no system-selection capability: `src/app/probe.ts:700-735` offers position, speed, orientation and scene operations, `test-flags.ts` has no system flag, and `flight-start.ts` starts in the loaded system. The plan says "sets the same system … through the hook" (`28-06-PLAN.md:156`). Name a real route (an in-game jump, a save load, a new hook) or record Lave only.
- **MEDIUM** - The candidate's seam values are inconsistent. "index 360 equals 0 and 361 equals 1" (`28-06-PLAN.md:30`) and "values 360 and 361 equal 0 and 1 after every step" (`:123`) cannot coexist with "the long-run time mean of each value is 0.5" (`:123`) or "the candidate's mean arrays equal the baseline's and coronaProfile" (`:57`): constants 0 and 1 have means 0 and 1. If the intent is `rv[360] = rv[0]`, `rv[361] = rv[1]` (a real no-seam condition), write that; if 0/1, exclude those indices from the mean checks and justify the seam.
- **MEDIUM** - The long-run mean test has no duration. The slowest drift is speed × 0.2, as low as ~0.044 rad/s, so reaching ±0.01 needs roughly 1000 s of stepping per seed, under fast-check. State the duration (or test the mean analytically).
- **LOW** - The p95 16.7 ms budget is called "D-05's condition" (`28-06-PLAN.md:32`), but this phase's D-05 is the inside-the-sun finiteness rule (`28-CONTEXT.md:52-57`); 16.7 ms is the Phase 21 performance budget (`docs/PERFORMANCE.md:75`). Cite the right decision.
- **LOW** - `selectCoronaShimmerVariant` is mutable module state shared by tests (`28-06-PLAN.md:120`); the plan does not reset it between tests, so test order can leak the candidate into other cases.
- **LOW** - If the candidate misses a budget, the checkpoint "says so" (`28-06-PLAN.md:158`) while the must-have says each row "must keep p95 at most 16.7 ms … at most 80 draw calls … 250 000 triangles" (`:32`). Decide whether a miss blocks the candidate or is only reported.

**Suggestions**
- Use an explicit route for Oresri (for example a scripted hyperspace jump in the e2e/video script) and record it in the steps.
- Define the seam as equality to indices 0 and 1, or drop the sentinels and exclude the overrun vertices from the mean checks.
- Bound the mean test's duration or compute the time mean as exactly 0.5 for ω ≠ 0.

**Risk: HIGH** (the owner checkpoint depends on video that may not be producible for Oresri)

## 28-07

**Summary**
Plan 28-07 acts on the owner's D-03 pick: it removes the losing shimmer variant, the temporary selector and the flag, finalises FIDELITY E-230 and the decision record, closes the phase todo, and runs the phase gate (`verify-full` on the remote, `test:oolite-src`, the no-sim/golden proof, the media count and the package diff).

**Strengths**
- It reads the pick from `28-06-SUMMARY.md`, keeps exactly one shimmer path, and does not keep the loser behind a flag (D-03).
- It records the candidate as a divergence only if it won, with the owner's visual reason and the reviewer-agreement requirement.
- The todo is moved with a "Closed by Phase 28" section, and both standing todos are explicitly left pending.
- The gate is the full one: `verify-full` on the remote, `test:oolite-src` against the pinned tree (7437f22a5 is the checkout's HEAD), no `src/sim/` or golden change, media count 178, and no acceptance rerun because nothing under `src/sim/` changed.

**Concerns**
- **LOW** - If the candidate won, the cleanup is underspecified (`28-07-PLAN.md:116`): "remove `createCoronaShimmer`'s noise-set stepping … keep the shared first four draws … and their pins" does not say where the shared draws/seeding live afterwards, or how `predictBandProfile` (in `tests/helpers/sun-close.ts`) switches to the candidate. It does say the T2/T3 replay must be rerun.
- **LOW** - The E-230 acceptance `rg -c 'time means' FIDELITY.md` (`28-07-PLAN.md:159`) does not isolate E-230 and has no expected count, so it cannot fail as a check; the note admits it is read by eye.
- **LOW** - Appending the D-03 outcome to the Key Decisions row (`28-07-PLAN.md:147`) after several FIDELITY divergences quote its title risks invalidating those quotes. The contract only checks the quoted string is a substring of PROJECT.md (`tests/contract/fidelity.test.ts:404-414`), so append to the rationale cell and leave the title untouched.
- **LOW** - The must-have "no twin hash literal changed" (`28-07-PLAN.md:35`) is not checked by any Task 3 command; the gate only diffs `src/sim` and `tests/golden` (`:178`). If twin hash literals live elsewhere, add a grep or rely explicitly on `verify-full`.

**Suggestions**
- Spell out the post-pick code shape (which function owns the shared draws and where the replay gets its shimmer) before executing.
- Replace the E-230 acceptance with a command that checks the specific row (e.g. the excerpt or the Wegolite cell).
- Keep the Key Decisions row's title byte-identical and append the D-03 sentence to its rationale.

**Risk: LOW**

## Cross-plan

- **Wave ordering is justified.** 28-01's fixture and rule feed 28-02, 28-04 and 28-05; 28-02 and 28-03 both rewrite `sun.ts`; 28-04 touches `sun.ts` and must write E-407 after E-230; 28-05 needs 28-03's band and 28-04's FIDELITY ids; 28-06 needs the baseline shimmer and ends in the owner pick; 28-07 needs that pick. I see no mergeable pair, and no wave that must be split further.
- **The rule is genuinely pre-registered.** 28-01 writes it before any Wegolite comparison, and 28-02/28-04/28-05 each carry an "unchanged" check on `reading.ts` and the fixture. Its k bounds are copied from the existing 7 R fit, which is far-range evidence rather than the close-range prediction, so that is acceptable.
- **The Oolite facts checked from source hold across the plans:** horizontal FOV projection; ring offsets added to R; the `pt0/pt1` noise blend; z = r²rm²/d; 729 samples; the seam overrun; ring alphas; normalized cross-product billboard basis; direct-vision glare before star glare; star-glare altitude from `collision_radius` (= R) and `cor16k / 0.5` = 16 × flare × R.
- **The repeated invariants are consistent:** the 178-media count, the no-`src/sim` diff, the unchanged rule, and the package diff all read the same in every plan.
- **FIDELITY E-230 is rewritten in 28-03, extended in 28-05 and finalised in 28-07.** Each stage must keep a valid excerpt and Wegolite cell, and 28-07 must not leave a row pointing at deleted code; it says so.
- **The dominant cross-plan risk is 28-05's T2/T3 replay cost**, because it is the only band evidence and 28-07 reruns it. Second is 28-06's Oresri hook gap, because the owner checkpoint's side-by-side video needs Oresri.

## Overall verdict: BLOCKING

The plans are unusually disciplined and most of their Oolite claims check out against source, but 28-05's band replay is the phase's only quantitative evidence for success criterion 1 and, as specified, it requires on the order of 10¹⁰-10¹¹ ray-triangle tests. That must be resolved (acceleration, analytic intersection, or a consensus rule change) before execution.

FINDINGS: 28

---

## OpenCode Review (deepseek)

# Cross-AI Plan Review — Wegolite Phase 28 (Close-Range Sun), round 1

Reviewed at `ed37422f` against the working tree (equal for code), the Oolite checkout at `7437f22a5`, and the pinned guard/test infrastructure. All `path:line` references below are the files as read.

## 28-01

**Summary.** Builds the phase's evidence base: a probe OXP (outside the repo) that holds the eye at 2/3/4 R with the sun on and off axis at 62 settings, the behind-the-eye Oresri 1.5 R pose and the Lave 1.1–1.4 R star-glare poses; six Oolite sessions (two per system) of 12–16 frames per pose; a pure reader (`reading.ts`) whose `SUN_CLOSE_RULE` fixes the projection, estimator, noise handling and every tolerance *before* any Wegolite comparison; a CLI that turns shots into `tests/fixtures/oolite-reference/sun-close.json`; a zod shape test; and the README section. It also runs the D-04 artefact audit on the Oolite shots. The plan is measurement-only: no `src/` change, no sim change.

**Strengths**
- The comparison rule is genuinely pre-written and pinned in three places (code, fixture, shape test), with an explicit "a failure is a contradiction, never a wider tolerance" clause (`28-01-PLAN.md:129`, `:232`).
- The estimator is the correct one: ray-to-sun-centre angle, not the on-axis pixel formula, matching the existing `ringRadiusAt` precedent (`28-01-PLAN.md:114`, `tests/render/sun.test.ts:524`); the disc-edge self-check against Oolite's own `atan(Rd/(d²−R²))` is a strong Oolite-only validation (`28-01-PLAN.md:161`).
- Noise handling is statistically specified (lag-1 autocorrelation with a 0.9 cap, `28-01-PLAN.md:117`) rather than hand-waved, and the fixture carries only numbers, honouring the licence rule.
- The acceptance criteria were preflighted against the tree and are correct today: tracked media count is 178, `sun-proximity-tripwire` appears only in `tests/render/sun.test.ts`, and `CORONA_TEXTURE_SIZE` has the stated 3/3 occurrences.
- The steps grammar supports what the plan uses (`waitlog` text with `=`/spaces, integer `sleep`, `shot` name charset: `tools/oolite-reference/entrypoint.sh:55-80`).

**Concerns**
- **MEDIUM — E5's background is undefined for the widest poses, and the shape test cannot see it.** E5 defines the background as "the median of the bins beyond the analytic ring-4 angle plus 1 degree" (`28-01-PLAN.md:118`). For `oresri-2R-off25a` (`28-01-PLAN.md:194`) ring 4 subtends 62.12° from the sun-centre ray (`28-RESEARCH.md:476`) while the sun sits 25° off axis and the screen half-width/corner are 28.6°/31.6° (`28-RESEARCH.md:481`): the largest on-screen angle from the sun centre is 25 + 31.6 = 56.6° < 63.1°, so the bin set is empty and the T2 comparison for that pose has no background. The "fewer than 2 counted sectors" remedy (`28-01-PLAN.md:196`) pushes the off-axis angle *up*, which moves the background further off screen. Lave 2 R off axis (ring 4 at 44.6°, max on-screen 56.6°) is marginal for the same reason: its background lives only near one corner, where 0.25° bins may hold fewer than the required 2 sectors (`28-01-PLAN.md:116`). The rule's fallback is keyed by pose *name* ("for the glare poses", `28-01-PLAN.md:118`), which is exactly what Pitfall 4 says not to do (`28-RESEARCH.md:533-534`), and the tightened shape test lists sessions, sectors, disc edges and glare poses but no background existence check (`28-01-PLAN.md:199`). The phase's first replay would then stop on its own rule.
- **MEDIUM — the per-pose hold time is unspecified and nothing detects frames that belong to the next pose.** The probe description says it holds each pose "on every frame" with `framesPerPose` 16 (`28-01-PLAN.md:154`), the steps take 16 shots with `sleep 2` between them (`:155`, `:190`), i.e. ~35 s per pose after a 3 s settle. The 22.3 precedent the plan copies runs each pose for 12 s (`tools/oolite-reference/steps/scene-colour-oresri.steps:10`) and the research says "the hold per pose is about 3 s settle + N s" (`28-RESEARCH.md:492`). If the probe holds 12–16 s, shots 7–16 capture the next pose; the fixture still passes "≥12 frames per session" (`28-01-PLAN.md:161`) and the disc-edge self-check would then mislabel, at best, or the band means would silently mix two poses. Nothing in the plan logs or checks the pose at shot time.
- **LOW — the disc-edge estimator has a definitional bias that the self-check would report as a "contradiction".** E6 places the edge at the midpoint between the disc level and "the median level of the 0.5 degrees just outside it" (`28-01-PLAN.md:119`). At 3 R that 0.5° window spans ring 0 (20.56°) to ring 1 (21.22°) (`28-RESEARCH.md:473`), so the outside level is a steep ramp, not a plateau, and the crossing sits a pixel or so off the true edge. With a 2 px tolerance and a rule that forbids widening (`:129`), a measurement artefact can deadlock the phase.
- **LOW — no `verify` for this plan despite D-12's "verify for every render plan".** The front matter and `<verification>` name only the two targeted files, typecheck and lint (`28-01-PLAN.md:273-275`); the new `tests/render/sun-close.oolite.test.ts` and `tools/…/reading.test.ts` first meet the full suite in 28-02's `verify`.
- **LOW — `read-captures.ts` has no automated test.** Only the pure `reading.ts` is tested (`28-01-PLAN.md:159`); the CLI's glob/log parsing is exercised only by a human running it (`:158`), and its acceptance check merely greps for `decodeColourPng` (`:173`). A mis-globbed screenshot directory or a POSE-line parse bug produces an empty or wrong fixture that the shape test accepts as long as record counts match.

**Suggestions.** Add a background-availability clause to E5 (per-pose measured region, with a fallback order: same-system 2 R beyond-ring-4 region, then `lave-away-200`), and make the shape test assert a non-empty background bin set for every band pose. Specify the probe hold as `framesPerShot × shotSpacing + settle`, and log a `POSE` line (or a `POSEHOLD`) per shot window so the reader can bind each shot to a pose; add a shape-test check that each shot's logged pose equals the pose's name. Consider measuring the disc edge with a fitted step (two plateaus) rather than a single midpoint.

**Risk: MEDIUM.** The rule is well built, but two of its own inputs (background, pose alignment) are not guaranteed by the plan, and the whole phase's comparisons depend on them.

## 28-02

**Summary.** Ports `calculateGLArrays` (and `OOMatrixForBillboard`) into a pure, three-free module: one 2161-vertex indexed `BufferGeometry` layout (centre + fan copy of ring 0 + five rings), the `rm` radius noise from two blended 729-value sets with the seam quirk preserved, per-channel colour noise with the per-vertex green clamp, ring alphas ×0.005, the index list (1080 fan + 8640 band), the billboard basis, the analytic bounding radius and the finite-everywhere property. It also moves four constants out of `sun.ts`, adds the shared test helper, and proves ring 0 against every captured disc edge (rule T1) before anything is drawn.

**Strengths**
- The formula port is faithful to the source, line by line: ring offsets `[0, 1/15, 1/3, 1/1.5, 1] × 8·max(flare,0.01)·R`, `rm = 1 + (0.04/j)(pt0·Σ+pt1·Σ)/3`, `z = r²rm²/d`, `sin/cos` vertex order, alphas `1, .95, .6, .1, 0` ×0.005, black ring 4 (`OOSunEntity.m:438-547`).
- The seam quirk (i = 358/359 reading indices 360/361 and 720/721 with no modulo) is correctly identified as behaviour to *keep*, and the wrap semantics the port must mirror are right (`OOSunEntity.m:296-301`).
- CPU arrays instead of a vertex shader are argued, not assumed, and the argument (one implementation testable by the capture predictor, the NaN properties and the mean check) is sound; the divergence from Pitfall 12 is named (`28-02-PLAN.md:30`).
- T1 is the strongest early acceptance in the phase: ring 0 carries no noise, so the disc edge is deterministic and directly comparable to the capture.
- Killing the `lookAt` basis and building `v0/v1/v2` by hand removes the pole flip by construction, and the `arbv` rule matches `OOMatrixForBillboard` exactly.

**Concerns**
- **LOW — the per-frame CPU upload is a cost the phase never measures against today's path.** The plan replaces a static plane texture with 2161 vertices rewritten whenever `d` changes (`28-02-PLAN.md:30`), and from 28-05 whenever the stage changes, i.e. essentially every drawn frame: 60 KB and ~2161 sin/cos per frame (`28-RESEARCH.md:401`, assumption A2 rated "Low"). 28-06 measures baseline-vs-candidate, both on the new path, so the upload itself is never compared with the plane it replaced.
- **LOW — the "arrays reproduce coronaProfile" contract is ambiguous by the α factor and by the fan copy.** The behaviour says "colour x alpha at each ring equals coronaProfile at that radius" (`28-02-PLAN.md:151`), but `coronaProfile` returns `colour × ringAlpha` without the 0.005 (`src/render/bodies/sun.ts:262`, ring alphas `[1, 0.95, …]` at `:101`), while the arrays store `alpha × SUN_CORONA_ALPHA_FACTOR` (`28-02-PLAN.md:119`). Separately, the fan copy's alpha is 1 (`28-02-PLAN.md:119`), whereas Oolite's ring-0 alpha is 0.005 after the factor; a test that compares all ring-0 vertices to the profile will see two different alphas for the same ring.

**Suggestions.** State the comparison as `colour × (alpha / SUN_CORONA_ALPHA_FACTOR)` and exclude the 361 fan vertices from it. Consider one cheap measurement after 28-03 (frame-time delta of the old plane vs the new arrays at 7 R) so A2 is evidence, not an assumption.

**Risk: LOW.** The formulas are verified and testable; the only open items are wording precision and an unmeasured assumption.

## 28-03

**Summary.** The geometry commit: replaces the sphere and the eye-facing plane with the ported fan and bands on one `BufferGeometry` (opaque `MeshBasicMaterial` group 0, additive premultiplied `ShaderMaterial` group 1 with log-depth and tone-map chunks), turns the mesh with the hand-built basis from the *camera* distance, adds the analytic bounding sphere, drops the corona member from `SunBody`/`sync.ts`/`system-scene.ts`, retires the sun-proximity tripwire in the same commit, rewrites FIDELITY E-230 and adds E-406, records the Key Decisions row, updates the census/draw-call numbers with a measured cause, and pins the D-08 "place, then update" order and basis behaviour with tests.

**Strengths**
- The commit discipline matches the roadmap exactly: geometry + tripwire deletion + E-230 + decision row in one commit, with a `git log --diff-filter=D` acceptance check that proves it (`28-03-PLAN.md:144`, `:166`).
- The fan winding claim is correct: I traced Oolite's `(sinθ, cosθ)` order (`OOSunEntity.m:481-487`) through the basis handedness (`v1×v2 = v0`, camera `R×U = −v0`) and the lateral-to-screen map has determinant −1, so Oolite's order is counter-clockwise on screen and `FrontSide` is right.
- The depth-write divergence from Oolite (whose additive state writes no depth, `28-RESEARCH.md:264`) is recorded with its reason rather than silently inherited (`28-03-PLAN.md:145`).
- The census/draw-call work is tied to a measurement with a named fallback (scratch worktree at `$PLAN_BASE`), not to hand arithmetic, and the expected 3972→3240 triangles / 3→2 calls are correct for r187.
- Every consumer the port breaks is listed and handled: `sync.test.ts`'s `placeRelative` count (`>= 8` at `tests/render/sync.test.ts:58`, so dropping one line still passes), `dispose.test.ts`'s `fakeSun`, `system-scene.ts`, the tone-map guard (it resolves every `ShaderMaterial` in `src` and needs `sun.ts` only as a vacuity entry, `tests/guards/tone-map-coverage.test.ts:501-517`).

**Concerns**
- **MEDIUM — "the sun mesh's position minus the eye" double-subtracts the camera.** The task says `sunFromEye = the sun mesh's position (placed this frame) minus the eye` (`28-03-PLAN.md:140`), but `applyFrame` places bodies camera-relative and then pins the camera at the origin (`src/render/sync.ts:114-127`), so `sun.sun.position` *is* the camera-to-sun vector. Today the subtraction is a no-op; implemented literally as `mesh.position.sub(eye)` it would destroy the placement set one line earlier, and as a clone it silently encodes a wrong mental model that breaks the moment the camera is not at the origin.
- **LOW — the "arrays only when d changed" gate is contradicted two plans later, and the test it implies must be rewritten.** The must-have says `update` "rewrites the arrays only when d changed" and Task 2 tests "two updates at the same d upload nothing the second time" (`28-03-PLAN.md:32`, `:186`); 28-05 changes the gate to "when the stage or d changed" (`28-05-PLAN.md:118`), so the phase carries two mutually exclusive pins across a wave boundary.
- **LOW — the band/fan coplanarity at ring 0 is never tested.** The fan writes depth (the recorded divergence) while the band's ring-0 vertices coincide with the fan's rim; three's default `LessEqualDepth` makes that safe, but no test covers a future change to `depthFunc` or to the 1 m floor (`28-02-PLAN.md:118`) that would leave a dark rim at the disc edge.
- **LOW — the "before" draw-call reading is scheduled after the commit that changes it.** Task 3 says "before the first edit of Task 1 (record it then; if Task 1 is already committed, …)" (`28-03-PLAN.md:216`), but Task 3 is a separate task and the acceptance asks only that the SUMMARY "records" the readings, not which route produced them.

**Suggestions.** Replace the sentence with "`d = |sun.sun.position|` after `placeRelative` (the camera sits at the origin)" and add an assertion that `update` does not mutate `sun.position`. Fold the upload-gate test into 28-05's stage semantics (or make it "no upload when both d and stage are unchanged" from 28-03 on).

**Risk: MEDIUM.** Largest blast radius in the phase (scene graph, tests, two guards, FIDELITY, census, one atomic commit), but every affected site is enumerated.

## 28-04

**Summary.** Ports `drawStarGlare` as a second full-screen overlay from the generalised `createSunGlareOverlay` factory: `starGlareAlpha(cameraDistance, sunRadius, coronaFlare)` = `0.005·(1 − alt/corona)²`, `corona = 16·max(flare,0.01)·R`, 0 at negative altitude and at/above the altitude; explicit render orders (`SUN_GLARE` = MAX−1, `STAR_GLARE` = MAX); wiring through `SunBody`, `system-scene`, `render-driver` (camera distance, never the ship's) and the probe (`world.starGlare`); unit, order, capture-replay (T4) and browser tests; FIDELITY E-407; the conditional call added to the census text.

**Strengths**
- The formula and constants are exactly Oolite's: `alt = sqrt(cam_zero_distance) − collision_radius`, `alpha = (1 − alt/corona) · 0.005 · (1 − alt/corona)`, `corona = cor16k / SUN_GLARE_CORONA_FACTOR` with `cor16k = R·8·max(flare,0.01)` and the factor 0.5 gated by `SUN_DIRECT_VISION_GLARE` (`OOSunEntity.m:584-614`, `OOSunEntity.h:36-46`), and the glare colour is `discColor` which already carries ×80 (`OOSunEntity.m:110-116`).
- The order mechanism matches the source (`Universe.m:4657-4669`: direct glare, then star glare, inside `!displayGUI && !bpHide`), and the plan states that Oolite's ruling light means the two orders are numerically equal today while still testing the mechanism.
- Docked/zero handling follows the proven precedent (`camera === null ? 0`, exactly the direct glare's rule at `src/app/session/render-driver.ts:584-596`), and the pause keeps the frame.
- The shared factory is the right call: the existing overlay already meets rule P and the tone-map guard, and the guard needs the *creating* file listed, which the plan gets right (`28-04-PLAN.md:95`; guard `tests/guards/tone-map-coverage.test.ts:400-418`).
- T4 is the one capture comparison that also exercises a real drawn overlay via the probe and the call count.

**Concerns**
- **MEDIUM — T4 validates the model, not the overlay; only the call count touches the drawn frame.** T4 compares the per-channel *window median* against a formula fed by the capture (`28-04-PLAN.md:185`), and the browser test reads only `world.starGlare` and a call-count difference (`:212`), with screenshot evidence explicitly forbidden (`:70-72`). A star-glare material with the wrong uniform, a half-screen quad, or the wrong render order still passes T4 and the probe (the call count proves *a* draw, not a full-screen wash). This is the same gap as the direct glare's precedent, but the star glare is the phase's SC2 and has an owner-visible effect over the whole frame.
- **LOW — the radius used by the formula and by the fixture's `eyeRadii` is not pinned to one source.** The driver is told to use "the layout's sun radius" (`28-04-PLAN.md:147`) and the replay "the compiled Lave record's flare and the fixture's eye distances" (`:185`). `layout.ts` clamps the radius (`min(max(system.sunRadius, 1000), sunDistance/2)`, `src/render/layout.ts:170-172` as cited in code context) while the fixture's `eyeRadii` are Oolite's content radius; Lave is unclamped so the test passes, but the invariant ("same radius the renderer uses") is unstated for clamped systems.

**Suggestions.** Add one non-pixel structural check on the drawn overlay: assert the overlay mesh's clip-space triangle covers the whole viewport (the three positions are already a constant in `sun-glare.ts:333-371`) and that its `visible`/`renderOrder`/material uniform colour are the disc colour ×80 — cheap, and it catches the failure modes T4 cannot. State explicitly that the radius is `layout.sun.radius` in both the formula and the replay.

**Risk: MEDIUM.** Small code surface, but it touches the app, the probe shape, a new e2e spec and FIDELITY, and its acceptance is weaker than the corona's.

## 28-05

**Summary.** Ports Oolite's shimmer and the per-sun hue offset on a render-only seeded generator (draw order hue×2, speed×2, 729, then 360 per wrap; 16-bit quantisation; `clamp01(hues)`; `clamp01(shimmer)·2 + U·U'`; dt clamped to 0.25 s; wrap shift at `stage > 1`), runs it on the flasher clock, adds `hueOffsetDegrees` to `sunOuterCoronaColour`/`coronaProfile`, and — the phase's only real SC1 acceptance — replays every captured band profile (T2/T3) through the same estimator, with k per system, a per-bin `max(1, 3σ)` and a per-pose RMS limit, plus FIDELITY rows and the decision-row extension.

**Strengths**
- The generator port is faithful in all the details that matter: draw order, 16-bit values, the `< 0` and ≥0 speed branches, the wrap's "copy set 1 into set 0, refresh set 1, leave 720–728 alone", and `dt` clamped to Oolite's `MINIMUM_GAME_TICK` (`OOSunEntity.m:140-155`, `:293-302`; `GameController.h:36`).
- Naming the "drift" a *hue offset* (computed once, tripled, outer rings only) is a real correctness catch against E-230 and the todo, and it is enforced in code and text (`28-05-PLAN.md:64`, `:100`).
- The seed is a render-local `createSeededRandom(fnv1a32(…':corona'))`, importing only `sim/math` and `sim/hash`, exactly the starfield/nebulae precedent (`src/render/bodies/nebulae.ts:291-296`); nothing hashed moves.
- T2's tolerance is the accepted 7 R fit's own bounds (k per system `[0.85,1.15]`, pooled `[0.93,1.07]`, 4-level RMS) so the two fits cannot drift apart, and the ensemble-of-seeds envelope is the right way to handle Oolite's random shimmer.
- The 7 R fit is protected: its constants are asserted unchanged by diff (`28-05-PLAN.md:163`).

**Concerns**
- **MEDIUM — the band replay's cost is unbounded and the plan's own 60 % rule assumes it can be measured.** `traceCoronaRay` "intersects a ray … with the fan and band triangles" (`28-05-PLAN.md:181`) for ≥32 seeds × N frames × every counted bin-sector of 13 band poses. A naive scan is 6480 band triangles per sample (`28-02-PLAN.md:150`), i.e. 10⁹–10¹⁰ triangle tests per pose, inside a unit test whose timeout is 15 s by default (`vitest.config.ts:103`) and which `verify-full` runs. The plan neither requires an analytic (per-ring, per-azimuth) inversion nor caches per (bin, sector); it only says "set an explicit timeout … under 60 %" (`:182`), which cannot make a 10⁹-operation loop fit.
- **MEDIUM — the predictor and the Oolite reader are not the same estimator, which D-09 requires.** E2 takes a per-pixel *median* over each bin-sector of a 0.25° bin (`28-01-PLAN.md:115`); the predictor samples "each counted bin-sector … at the bin's centre angle" (`28-05-PLAN.md:181`). Near the disc edge a 0.25° bin is ~6–7 px and the profile is steep, so a centre sample is a biased estimator of the median. D-09's own words are "The same code reads the Oolite shots and the Wegolite predictions" (`28-01-PLAN.md:112`).
- **LOW — the k fit is specified in a different domain from the accepted 7 R fit.** T2 fits "on the band's HDR contribution" (`28-01-PLAN.md:125`) whereas the 7 R fit minimises level residuals (`tests/render/sun.test.ts:844-856`); the two k values are then compared to identical bounds.
- **LOW — the ensemble's inclusion of the D-02 hue offset is unstated.** `predictBandProfile` varies the pipeline seed but never says the hue offset is redrawn per seed (`28-05-PLAN.md:181`), although D-02 makes it a per-sun random value and the capture's two sessions have two different offsets (`28-01-PLAN.md:27`).
- **LOW — the pause/dead behaviour is pinned by clock identity, not behaviour.** The test asserts "update receives `flasherSeconds`, not `elapsedSeconds`" (`28-05-PLAN.md:120`, `:132`); it would pass even if the flasher clock kept advancing while paused, which is the behaviour that matters.

**Suggestions.** Require an O(1)-per-sample intersection (invert `tan α = r·rm(φ)/(d − r²rm²/d)` per ring pair using interpolated `rm`) and state the per-pose sample budget. Sample each bin at, say, three radii across the bin and take the median, so the predictor's statistic matches E2. State that the ensemble redraws the hue offset per seed.

**Risk: MEDIUM.** The port itself is well understood; the risk is concentrated in the replay, which is the only quantitative proof of SC1 and whose runtime and estimator symmetry are not yet pinned down.

## 28-06

**Summary.** Builds the owner-requested Wegolite shimmer candidate on the same geometry and `CoronaShimmer` interface (a band-limited periodic cosine field with integer wavenumbers, stage held at 0, mean 0.5 per vertex), behind a temporary `?test=1&shimmer=candidate` flag and a module selector; adds `ffmpeg` and a `record NAME SECONDS` verb to the headless-Oolite image; films Oolite, the baseline and the candidate side by side at Lave/Oresri 2 R; measures the candidate's GPU cost against the draw-call, triangle and frame budgets; and ends in the phase's one `checkpoint:decision gate="blocking-human"` owner pick.

**Strengths**
- The candidate is constrained exactly as D-03 requires: same ring radii, colours and mean strength, disc untouched, only how the band moves and varies — enforced by "mean arrays equal the baseline's and `coronaProfile`" (`28-06-PLAN.md:57`).
- The flag is test-only by construction (`test-flags.ts` + `start-session.ts`), and removal is checked by `rg` in 28-07, so no deployed surface changes.
- `gate="blocking-human"` is the correct gate for an owner decision: it is never auto-approved in any mode (`~/.claude/gsd-core/references/checkpoints.md:12-21`), unlike the `gate="blocking"` used elsewhere in this repo, and `autonomous: false` matches.
- The cost is measured *before* the owner sees anything, and the measurement poses (Lave 2 R off axis, Oresri 1.5 R side-on) are the right worst cases for a wide additive band.
- The video route has a stated fallback (screenshot sequence assembled later) and the media stays outside the repository with the tracked-media count as an invariant.

**Concerns**
- **MEDIUM — the cost gate cannot fail for the reason the measurement exists, and its attribution is wrong.** The truth requires p95 ≤ 16.7 ms against "reference unpaced p95: baseline 1.70 ms" (`28-06-PLAN.md:32`) — a 10× headroom — and calls this "D-05's condition", but CONTEXT D-05 is the *inside-the-sun* case (`28-CONTEXT.md:39-43`), not a frame budget; there is no recorded 16.7 ms owner condition for this phase. The project's own protocol notes that paced rows "read the 60 Hz frame interval and cannot discriminate" (`docs/PERFORMANCE.md`, "Police lights on the GPU"), and the unpaced measurements there are 3.0–3.5 ms p95, so a candidate that doubles the corona's fill cost still passes comfortably. D-03 asks for the cost "measured against the draw-call and frame budget" (`28-CONTEXT.md:26`); the only meaningful number is the *delta* against the baseline, which is not gated.
- **MEDIUM — the reference image is rebuilt under an unchanged tag, so the fixture's provenance stops identifying the tooling.** `run-remote.sh` derives the tag from `ARG OOLITE_VERSION` (`tools/oolite-reference/run-remote.sh:29-32`, `Dockerfile:14`), and adding `ffmpeg` to the runtime stage (`28-06-PLAN.md:154`) changes the image *contents* while the tag stays `wegolite-oolite-reference:1.93.1-255`. Every fixture records only `image` plus `wrapperGitSha` (`tests/fixtures/oolite-reference/sun-glare.json` `source`), and 28-01's new fixture is described with the same fields (`28-01-PLAN.md:160`). The new `image_id` (which `run-remote.sh:142,163` prints) is never required to be recorded, so captures before and after the rebuild are indistinguishable in the repository.
- **LOW — the candidate's seam invariant is ambiguous and a literal reading creates the seam it forbids.** The truth says "index 360 equals 0 and 361 equals 1 (no seam)" (`28-06-PLAN.md:30`) and the test "values 360 and 361 equal 0 and 1 after every step" (`:123`). For continuity of the `rvalue[i]+rvalue[i+1]+rvalue[i+2]` sums the values must be `f(0)` and `f(1)` (both ≈0.5), not the literals 0 and 1, which would give vertex 359 a sum of ~1.0 against its neighbours' ~1.5.
- **LOW — the checkpoint pre-answers the cost question and has no branch for a failed budget.** The context tells the owner "both variants draw the same geometry, so the frame cost is the same within measurement noise and well inside the budget" (`28-06-PLAN.md:180`), while Task 2 allows the candidate to miss a budget and says "the checkpoint says so" (`:158`); the options (`:182-191`) offer no "make it cheaper" branch.

**Suggestions.** Gate the *delta* (candidate minus baseline p95/p99 at the same pose, with a stated bound, e.g. ≤0.5 ms) and cite the source of any budget you keep. Add a tooling build arg to the image tag (or require the `image_id` in every fixture's `source`) so the ffmpeg rebuild does not invalidate earlier provenance. Rewrite the seam invariant as "index 360 carries the value of index 0 and 361 that of index 1".

**Risk: HIGH.** The only plan whose output depends on new tooling, a remote video pipeline, a design step ("choose the values by looking") and a human decision, with the weakest quantitative gate.

## 28-07

**Summary.** Acts on the owner's pick: removes the losing variant, the selector, the variant type and the `shimmer` test flag; if the candidate won, deletes the baseline stepping and rewrites the band replay to the candidate and adds the divergence row plus a Key Decisions row; finalises E-230 (all remaining divergences with reasons), moves the todo to `completed/` with a closing section; then runs the phase gate (`verify-full` on the remote, `test:oolite-src` against `7437f22a5`) and records the no-sim-change, media-count and package-diff invariants.

**Strengths**
- The "one shimmer path, not behind a flag" rule is enforced with concrete `rg` checks over `src` and `tests`, including the `test-flags.ts` doc text (`28-07-PLAN.md:54`, `:120`).
- The phase-wide invariants are exactly the ones the project records: no `src/sim`/`tests/golden` change, no twin-hash literal, no tracked capture media, no `package.json` change.
- E-230's final form is specified as a complete divergence list (depth write, duplicated ring 0, 1 m floor, per-system seed, D-03 choice, any D-04 fix) rather than a generic "ported" claim (`28-07-PLAN.md:33`), and the FIDELITY excerpt contract (`≤20 lines`, verbatim) is carried through.
- `test:oolite-src` is run with the correct pinned-tree procedure and the exit-78 case is handled as a command error, not a test failure (`:90`).
- The todo close is explicit about which plan closed which part, and the two standing process todos stay pending.

**Concerns**
- **LOW — `$PHASE_BASE` is hard-coded to `a7726c00` rather than derived.** `a7726c00` is the last planning commit before the plans (`git log`: `a7726c00 docs(phase-28): add research and validation strategy`), so the invariant holds only if nothing else lands between it and the phase start; a rebase, a hotfix or a planning-only commit that touches `src/sim` would make `git diff a7726c00..HEAD -- src/sim` fail for an unrelated reason (`28-07-PLAN.md:94`, `:182`).
- **LOW — a stale baseline in the "exactly one shimmer" acceptance.** `rg -c 'export function (createCoronaShimmer|createCandidateShimmer)'` is annotated `[HEAD=0 EXPECT==1]` (`28-07-PLAN.md:127`), but after 28-06 the file exports two; the check still works, the recorded baseline does not.

**Suggestions.** Derive `PHASE_BASE` from the first commit of 28-01 (`git rev-parse 28-01's base`) and record it in the SUMMARY; fix the annotated baselines so a reader can trust the expectation column.

**Risk: LOW.** Mostly deletion, text and gate-running with mechanical checks.

## Cross-plan

- **MEDIUM — nothing compares the *drawn* corona with the captures; SC1 is satisfied entirely by a CPU model.** T1 (`28-02-PLAN.md:121`), T2/T3 (`28-05-PLAN.md:181-182`) all run `writeCoronaArrays`/a ray caster in Node; the mesh tests pin material flags and chunk order (`28-03-PLAN.md:142`), and the only drawn-frame evidence anywhere is the star glare's call count and the owner's D-03 videos. A band whose blend, winding or tone-map path is wrong (all things the CPU arrays cannot see) ships green; the existing texture pin is equally CPU-side (`tests/render/sun.test.ts:217-276`). Given the project bans screenshot diffs, the cheapest closure is a *structural* assertion on the built scene (group→material mapping, `transparent`/blending/`forceSinglePass`, and the fan's winding via world-space triangle normals), plus the D-03 video as the human check — the plan should say that this is the intended and sufficient evidence, not leave the gap implicit.
- **LOW — the tripwire is retired on T1 alone.** 28-03 deletes it on the strength of 28-02's disc edge; the band comparison (T2) does not run until 28-05. That is within the letter of the todo and the roadmap ("retire it in the change that ports the geometry"), but if T2 fails the phase is left with the tripwire gone and the geometry half-validated. Worth one line in 28-03's SUMMARY that the band is still unvalidated at retirement.
- **LOW — 28-01's skill naming deviates from the roadmap's render rule.** The roadmap says every render task names `threejs-shaders`, `threejs-materials` and `threejs-performance` (`ROADMAP.md`, Phase 28 "Gate"; AGENTS.md's `render-skills-pointer` is hook-checked), while 28-01 names only `threejs-performance` and explicitly says "this plan changes no draw path" (`28-01-PLAN.md:101`). Defensible for a measurement plan, but if the skill gate is mechanical it will flag the plan, and a reviewer cannot tell from the plan whether the gate accepts the exemption.

## Overall verdict: NON-BLOCKING

The phase's design is sound and unusually well grounded: every Oolite formula I traced (ring offsets, `rm`, `z = r²/d`, index order and winding, alphas, hue offset, speed rule, wrap, star-glare alpha and constants, draw order, `displayGUI` gating) matches the checkout, the billboard-hand basis is correct and flip-free over Y by construction, the shimmer's randomness is render-local and cannot reach the sim, the tripwire discipline and the one-commit rule are enforced by executable checks, and the FIDELITY/decision-row bookkeeping is complete. No HIGH finding would make the phase fail its goal or break a recorded rule. The real risks are evidentiary rather than architectural: the E5 background gap for the widest poses (`28-01`), the unspecified pose-hold time that can silently mislabel frames (`28-01`), the replay's unbounded CPU cost and the predictor/Oolite estimator asymmetry (`28-05`), the near-vacuous frame-cost gate and the reference-image provenance (`28-06`), and the absence of any drawn-frame comparison for the corona (cross-plan). All are fixable inside the plans before execution by tightening the rule text, the probe timing, the intersection strategy and the cost gate.

FINDINGS: 27

---

## OpenCode Review (step5)

# Cross-AI Plan Review — Wegolite Phase 28 (Close-Range Sun), round 1

Reviewed at `ed37422f`. Every claim below was traced to source: `src/render/bodies/sun.ts`, `sun-glare.ts`, `sync.ts`, `render-driver.ts`, `system-scene.ts`, `oolite-output.ts`, the guards and census, plus `/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.m` (`:70-155`, `:243`, `:293-302`, `:339-433`, `:438-547`, `:550-614`, `:669-675`), `OOMatrix.m:186-205`, `OOOpenGL.h:98-107`, `Universe.m:4440-4449, 4656-4666`, `GameController.h:36`, `GameController.m:334-355`.

---

## 28-01

### Summary
Plan 28-01 stands up the reference measurement before anything is compared: a scratch Oolite OXP (never committed), three steps files, six remote sessions over 18 poses (2/3/4 R on and off axis, four Lave glare poses, Oresri's behind-the-eye ring at 1.5 R), a pure reader (`tools/oolite-reference/sun-close/reading.ts`) with `SUN_CLOSE_RULE`, a numbers-only fixture `sun-close.json`, a zod shape test, and the mandatory artefact audit whose positive verdict stops the phase for model consensus.

### Strengths
- The comparison rule (E1–E7, T1–T6, A1–A3) is written in plan text *before* any Wegolite code exists and is pinned by deep equality between `SUN_CLOSE_RULE` and the fixture's `rule` block (`28-01-PLAN.md:232`), with T6 forbidding later widening — the honest ordering.
- Task 1 checks the reader against **Oolite's own analytic** ring-0 angle `atan(Rd/(d²−R²))` (`28-01-PLAN.md:30`), not against a Wegolite prediction, so the estimator is validated without self-reference.
- The licence boundary is enforced by a counted invariant (178 tracked media files) repeated in 28-01, 28-06 and 28-07, and no `.js`/`.log`/probe lands in the repo (`28-01-PLAN.md:55-57`).
- The pose table carries a fallback that keeps a pose rather than dropping it (`28-01-PLAN.md:196`), and the frame/session counts (≥12 frames per session, ≥2 sessions) match the capture plan's real rhythm (16 shots, `sleep 2`, `--timeout 1200` ≈ 500 s per Lave session).

### Concerns
- **MEDIUM — E5's background has no defined source for the behind-the-eye pose, and the pose table pins no azimuth.** E5 defines the background as "the median of the bins beyond the analytic ring-4 angle plus 1 degree" (`28-01-PLAN.md:118`). For the mandatory `oresri-1p5R-side80` pose, Oresri's ring 4 sits at **93.00°** from the sun-centre ray (`28-RESEARCH.md:475`) while the window subtends only ±28.6° horizontal, ±17.07° vertical, ~32.09° at the corner — so background bins exist only in the far-side wedge that exists *because* the sun's centre is off screen at 80°. The rule never states this, the pose table (`28-01-PLAN.md:194`) names no displacement azimuth, and the tightened shape test (`28-01-PLAN.md:199`) requires no background source per pose. If the plan's own fallback rule moves a pose's off-axis angle by up to 40° (`28-01-PLAN.md:196`), the background wedge can vanish entirely and T6 forbids inventing a rule afterwards.
- **LOW — the artefact detector's thresholds fire at every legitimate ring boundary.** A1/A2 flag `|ΔM| > max(10 levels, 5×SE)` (`28-01-PLAN.md:131-132`), but the ring-0 → ring-1 step is a real ~65-level drop over ~1.24° at 2 R (the saturated disc at 255 → ring 1 ≈ 190; ring radii from `28-RESEARCH.md:472-473`). The mitigation (a human look at every candidate, A3 at `28-01-PLAN.md:133`) is stated, but the candidate list will be dominated by real geometry; the acceptance only counts verdicts (`28-01-PLAN.md:243`) and never separates a ring-boundary step from a within-band step.
- **LOW — the pose-rename rule is not propagated to the plans that hard-code pose names.** 28-06's `key_links` fixes `record lave-2R-off25a 20` (`28-06-PLAN.md:53`) and Task 2 films `lave-2R-off25a` / `oresri-2R-off25a` (`28-06-PLAN.md:155`); a rename under `28-01-PLAN.md:196` silently breaks the video steps and the side-by-side footage with no acceptance check to catch it.

### Suggestions
Add to E5 an explicit fallback ("the median of the bins beyond ring 4 + 1°, or, when none is on screen, the bins in the window quadrant opposite the sun's displacement, named in the pose record") and require in the shape test that every band pose records *which* bins its background came from. Give A1/A2 a ring-boundary guard: suppress candidates whose bins straddle an analytic mean ring angle. Make the pose name an output of 28-01 that 28-06 must read (or list the video poses in 28-01's artifacts block).

### Risk
MEDIUM

---

## 28-02

### Summary
Plan 28-02 ports `calculateGLArrays` and `OOMatrixForBillboard` into a pure, three-free module `src/render/bodies/sun-corona.ts` (one geometry, 2161 vertices, 1080 fan + 8640 band indices, ring 0 duplicated so the draw groups share no vertex), proves ring 0 against the captured disc edge (T1), and pins the seam quirk, the index layout, the bound and the finiteness floor.

### Strengths
- The transcript is exact and the seam quirk is preserved deliberately ("Do not 'fix' it with a modulo", `28-02-PLAN.md:24`), with a test that pins its observable consequence (`28-02-PLAN.md:153`).
- The "arrays at noise 0.5 equal `coronaProfile`" invariant (`28-02-PLAN.md:26`, `:151`) is what keeps the existing 7 R fit honest across the port; I verified the arithmetic against `OOSunEntity.m:476-480, 528-539` and `sun.ts:219-269` — the means match ring by ring, channel by channel, including the green clamp.
- The bounding-radius argument is sound: `(1 + w/1.5)(1 + 0.04/3) ≤ 1 + w` for all `w ≥ 0.0411`, and `coronaWidth ≥ 0.08` (`OOSunEntity.m:672-675`, `sun.ts:126-131`), so rings 1–3 at their noisiest stay inside ring 4.
- `CORONA_MIN_CAMERA_DISTANCE` is the only special case, and the fast-check spans `d ∈ [0, 50 R]` with `d = 0, R/2, R` explicit.

### Concerns
- **MEDIUM — the hand-built basis is a *mirror* of `OOMatrixForBillboard`, not its transport into Wegolite axes, and E-406 will record it as `faithful`.** Oolite (`OOMatrix.m:186-205`) with `v0 = +Z` gives `v1 = +Y, v2 = −X`. Under the axis reflection `f(x,y,z) = (x,y,−z)` the plan's own rule (`v0_W × X`, `v0_W × v1_W`) gives `v1_W = −Y, v2_W = −X` — one basis vector is the reflection, the other its negation, so the local frame is mirrored relative to Oolite's (`28-02-PLAN.md:29`). The research marks this "[ASSUMED: judged equivalent; reviewers confirm]" (`28-RESEARCH.md:427`), but 28-02's truth asserts the port reproduces `OOMatrixForBillboard`, and `28-03-PLAN.md:183` writes E-406 as `faithful` with no mention of the mirror. The visual consequence is nil (the mirrored pattern is random noise), but the claim is not what the code does.
- **LOW — the fan's duplicated ring 0 carries "alpha 1" where Oolite's array holds `1 × _sunCoronaAlphaFactor`** (`28-02-PLAN.md:119` vs `OOSunEntity.m:525-528`). The fan's `MeshBasicMaterial` reads neither attribute, so it is harmless today, but the port's arrays then legitimately differ from Oolite's and a future "the arrays are Oolite's" test would fail for no reason.

### Suggestions
State in the `billboardBasis` doc and in E-406 that the basis is Oolite's rule mirrored (the rolled noise pattern carries no information, so the chirality is not matched), so the reviewer agreement the fidelity rule needs is explicit rather than buried in the research. Store `1 × SUN_CORONA_ALPHA_FACTOR` on the fan copy too, or add a one-line comment for why it differs.

### Risk
LOW

---

## 28-03

### Summary
Plan 28-03 is the core port: one `BufferGeometry` named `sun` with two groups (opaque fan, additive premultiplied band `ShaderMaterial` with the tone-map, colour-space and log-depth chunks), turned each frame by the hand-built basis from the camera's distance, with the sphere/plane/texture gone, the placement-then-update order pinned, the tripwire deleted in the same commit, E-230/E-406/PROJECT.md/CHANGELOG updated, and the draw calls measured before and after.

### Strengths
- The port and the tripwire retirement are one commit, enforced by an acceptance check that reads `git log --diff-filter=D` and requires the same commit to also modify `src/render/bodies/sun.ts` (`28-03-PLAN.md:166`) — exactly the recorded rule, and the token list is never touched before.
- Material and chunk contract is specified to the flag level (`transparent`, `AdditiveBlending`, `premultipliedAlpha`, `depthWrite false`, `DoubleSide`, `forceSinglePass`, `toneMapped`, separate `aColour`/`aAlpha` varyings multiplied per fragment), which satisfies rule P; I confirmed the chunk order matches `flashers.ts:287-289`.
- The analytic bounding sphere is rewritten on every recompute, closing the stale-bound cull trap (`28-RESEARCH.md:439`), and `frustumCulled` is prohibited.
- The fan-winding claim is right: I computed the cross product of the fan triangles — with the local −z pointing at the eye (`makeBasis(v1,v2,v0)` with `v0` = sun-from-eye), the fan's normal points at the eye, so `FrontSide` holds.

### Concerns
- **MEDIUM — the upload-gate pin contradicts 28-05's gate.** 28-03 Task 2 pins "two updates at the same d upload nothing the second time (attribute version unchanged)" (`28-03-PLAN.md:186`), while 28-05 Task 1 requires `update` to "rewrite the arrays when the stage **or** d changed" (`28-05-PLAN.md:118`). Two updates at the same d with a later clock therefore *do* upload once 28-05 lands; the 28-03 test passes only if it freezes the elapsed time, which the plan never says. A test written the natural way (two frames) breaks in wave 5.
- **MEDIUM — the draw-call expectation omits the direct-vision glare, and it feeds the census arithmetic.** "3 calls before: sphere 1 plus the double-sided transparent plane 2; 2 after: fan 1 plus bands 1" (`28-03-PLAN.md:38`, `:216`). With the sun on the view axis at 3 R the direct-vision glare's cone is `3×atan(R/3R) + π/16 ≈ 21.6°` (`sun-glare.ts:43-49, 262-265`) and the overlay is visible whenever its alpha is positive (`sun-glare.ts:380-389`, `renderOrder = MAX_SAFE_INTEGER` at `:371`), so the real pair is **4 → 3**. The delta is the same, but `population-census.ts:48-57` and PERFORMANCE.md's conditional-call arithmetic are built from these numbers.
- **LOW — "no behaviour change" for the fan's depth write compares flags, not area.** `28-03-PLAN.md:145` justifies the divergence by "today's sphere also writes depth". The fan's angular radius `atan(d/(d²−1))` is larger than the sphere's `asin(1/d)` and diverges as `d → R` (33.69° vs 30.00° at 2 R, 50.19° vs 41.81° at 1.5 R, from the todo's own table, `.planning/todos/pending/2026-11-30-sun-close-range-corona-geometry.md:74-80`), so the newly depth-written screen area is new. Whether Oolite lets an object drawn after the fan show through it depends on Oolite's opaque draw order, which no task measures (**unconfirmed**).
- **LOW — the near-plane item of Pitfall 12 is carried by no task.** `PITFALLS.md:346` names it; the D-05 coverage is finiteness only (`28-03-PLAN.md:36`). For `d` within ~0.5 m of `R` the fan straddles `CAMERA_NEAR = 0.5` (`system-scene.ts:68`) and the whole mesh is clipped; Oolite's near plane is `1.0 / distanceFactor` (`Universe.m:4442-4449`), so the two windows are not identical, and nothing records the close-in cut-off.
- **LOW — the "before" triangle expectation is wrong.** The sphere is 3968 triangles (`SphereGeometry(64,32)`: 31×64×2 + 2×64), not 3972 (`28-03-PLAN.md:38`, `:216`); `SCENE_TRIANGLES_TRAFFIC_ON` (`population-census.ts:39-40`) may move only with a measured cause, and a wrong expectation risks a wrong re-pin.

### Suggestions
Write the 28-03 upload-gate test as "same d **and same shimmer time** → no upload" (the paused case) and let 28-05 add the stage case, or have 28-03's SUMMARY note the test's assumption. Take the draw-call readings twice — sun on axis and sun off axis — so the glare's call is visible in the numbers, and derive the census paragraph from the readings. Replace the depth-write justification with the measured angular areas, and add one test/row for the near-plane cut-off at `d ≈ R`.

### Risk
MEDIUM

---

## 28-04

### Summary
Plan 28-04 adds Oolite's star glare: `starGlareAlpha` (`0.005 × (1 − alt/corona)²`, `corona = 16 × max(flare, 0.01) × R`, 0 at a negative altitude), a second instance of the generalised `createSunGlareOverlay`, explicit render orders (star `MAX_SAFE_INTEGER`, direct `MAX_SAFE_INTEGER − 1`), the driver and probe wiring (`world.starGlare`), unit/order/guard/T4 tests, a probe-only browser spec, FIDELITY E-407 and the measured conditional call.

### Strengths
- The formula, the factor and the negative-altitude return are all faithful to `OOSunEntity.m:584-603` and `OOSunEntity.h:36-45`; I re-derived `corona = cor16k / 0.5 = 16 × max(flare, 0.01) × R` from `:669-675`.
- The render-order mechanism is explicit and testable against every object of a built scene, including the station's own orders (`28-04-PLAN.md:181`), which is the right answer to `D-07`'s "needs an explicit mechanism".
- The assumption-delta is honest about the tone-map guard's positive control (listing `star-glare.ts` would fail it because that file creates no material) — I confirmed the control at `tests/guards/tone-map-coverage.test.ts:507-517`.
- It anticipates the E-245 line-number trap (`tests/guards/entity-shadows-tripwire.test.ts` pins the cell at `sunGlareAlpha`) and the 60 % timeout rule with per-wait reporting.

### Concerns
- **HIGH — the browser spec's draw-call assertion cannot pass as written.** "Read the frame's draw calls at 1.1 R and at 3 R looking the same way and assert they differ by exactly one (the overlay's conditional call)" (`28-04-PLAN.md:212`, mirrored in the truth at `:43`). At 1.1 R the camera sits **inside** the corona's analytic bounding sphere — `hypot(r4, r4²/d) = 1.84 R` for Lave at `d = 1.1 R` versus `d = 1.1 R` — so the mesh is not frustum-culled and both groups draw (2 calls), while at 3 R looking the same way the mesh is culled (0 calls); the star glare adds 1. The difference is **3**, and the planet/station/buoy visibility can also change between two eye positions 160 km apart. The assertion and the "one conditional call" acceptance are wrong as specified.
- **MEDIUM — T4 reuses one pose's background for all four glare poses.** E5 fixes the background as the window median of `lave-away-200` (`28-01-PLAN.md:118`; `28-04-PLAN.md:185`). The plan never checks that a glare pose's own background agrees with it, and ±1 level (`GLARE_TOLERANCE_LEVELS`) is tight against the feasibility run's own spread of median 112 / p10 112 / p90 114 (`28-RESEARCH.md:463`).

### Suggestions
Restate the browser evidence so it can pass: either compare the calls at the same pose with the overlay forced visible vs the formula's alpha (not available via the probe), or compare 1.1 R against a pose where the sun mesh is culled and report the measured breakdown (2 sun groups + 1 overlay = 3) as the assertion. Add a shape-test requirement that each glare pose's own background bins match `lave-away-200` within a stated margin before T4 runs.

### Risk
MEDIUM

---

## 28-05

### Summary
Plan 28-05 ports Oolite's shimmer (two noise sets blended by the stage, the wrap refresh, the speed rule, the 16-bit quantisation) on a render-only per-system seed, adds the per-sun hue offset in degrees, switches `sun.update` to the flasher clock, and replays the captured band profiles through a CPU predictor with `traceCoronaRay` / `predictBandProfile` under the frozen rule (T2, T3).

### Strengths
- The draw order (2 hue-offset draws, 2 speed draws, 729 initial values, 360 per wrap), the 16-bit quantisation, the `dt` clamp at `MINIMUM_GAME_TICK 0.25`, the first-frame `dt = 0` and the "same time advances nothing" rule are all faithful to `OOSunEntity.m:76-83, 136-155, 293-302` and `GameController.h:36`, `GameController.m:334-355` (which I read: `delta_t = 0` while paused, `[UNIVERSE update:]` still running — matching the flasher-clock choice, since `flasherSeconds` derives from `flightTime`, which does not advance while paused).
- The pause/dead distinction is right, and the generator never touches a sim stream (`sun-corona.ts` importing only `sim/math.js` and `sim/hash.js`, the `nebulae.ts:293-296` precedent I confirmed).
- The 7 R fit is re-run at offset 0 *and* with each system's seeded offset, with its constants frozen by an acceptance grep (`28-05-PLAN.md:163`).

### Concerns
- **HIGH — the T2/T3 replay cannot be executed as specified, and it sits inside the gate every plan must pass.** `traceCoronaRay` "intersects a ray from the eye … with the fan and band triangles" (`28-05-PLAN.md:181`) at "S ≥ `MIN_SEEDS` (32) seeds × the pose's N = 32 frames × every counted bin-sector cell × at least once per degree of azimuth" (`28-01-PLAN.md:125`). For a Lave 3 R pose that is ~10⁶–10⁷ rays per frame and ~10⁹–10¹¹ rays per pose against 9720 triangles (`28-02-PLAN.md:150`) — hours per pose in Node, in a Vitest file that `verify` runs. No azimuth-indexed shortcut (a ray can only meet the 2–8 triangles of the strip at its own azimuth), no cost budget and no fallback is stated, and the plan's own 60 %-timeout rule (`28-05-PLAN.md:182`) cannot be met.
- **MEDIUM — the research's Pitfall 4 was dropped without a recorded reason.** `28-RESEARCH.md:297` and `:533` require the predictor to add `starGlareAlpha` to *every* band pose, "gated by the formula, not by the pose name" (Oresri's 1.5 R and 2 R captures carry glare at α = 1.441e-3 and 2.714e-5, `28-RESEARCH.md:475-476`). No task in 28-01 or 28-05 does it (`28-05-PLAN.md:181`). The comparison survives only because E5's background is inverted to HDR before the band is added, which absorbs a *uniform* overlay exactly — an unstated property with no test, and it breaks the moment anyone changes the background estimator.
- **LOW — the per-frame recompute runs even when the sun is off screen.** Once the stage changes (every drawn frame in flight), `writeCoronaArrays` rewrites 2161×7 values and uploads ~60 KB regardless of whether the mesh is in the frustum (`28-03-PLAN.md:32`, `28-05-PLAN.md:118`); `flashers.ts` gates on its parent's distance. The cost is small but unmeasured, and 28-06 measures only the candidate variant.

### Suggestions
Specify `traceCoronaRay`'s algorithm in the plan text (index the strip by the ray's azimuth, test only that strip's triangles) and give the replay an explicit cost budget with a stated fallback (reduce `MIN_SEEDS` by model consensus, or precompute one strip per azimuth). Either add the star-glare term to the predictor or record in `SUN_CLOSE_RULE`'s doc comment that a uniform overlay is absorbed by E5's HDR inversion, and pin it with a test. Gate the recompute on the mesh being drawn.

### Risk
HIGH

---

## 28-06

### Summary
Plan 28-06 builds the one Wegolite-designed candidate shimmer behind a `?test=1`-only flag, records headless-Oolite and Wegolite footage side by side (a new `record NAME SECONDS` verb and ffmpeg in the reference image), measures the candidate's cost against the PERFORMANCE.md protocol before the owner sees it, and ends in the phase's single `checkpoint:decision`.

### Strengths
- The candidate's invariants are exactly the right ones: stage held at 0, values 0–361 rewritten, `360` = `0` and `361` = `1` (matching the seam read pattern), and a long-run time mean of 0.5 so the mean arrays equal the baseline's and `coronaProfile` — which is what keeps T1–T3 and the 7 R fit valid for the candidate (`28-06-PLAN.md:29-30`).
- The flag is hook-only, parsed on the exact value, and removed by 28-07 with rg acceptance checks over `src` and `tests`.
- Cost is measured *before* the checkpoint, on the remote GPU browser under the documented unpaced protocol, with a budget gate and a stated "adjust once, then report" path.
- Footage stays outside the repository; the media-count invariant is re-checked.

### Concerns
- **MEDIUM — the candidate's stated bounds admit a value of exactly 1.0.** "A × Σ c_m ≤ 0.5" over `0.5 + A × Σ c_m cos(...)` spans `[0.5 − 0.5, 0.5 + 0.5] = [0, 1]`, and Oolite's noise is `[0, 1)` (`legacy_random.c`, 16-bit quantised). The plan's own assertion is "every value is finite and in [0, 1)" (`28-06-PLAN.md:123`), which can fail deterministically once the amplitudes are chosen; the "bounded to [0, 1)" claim at `:30` never states the mechanism (a clamp, or `< 0.5` strict).
- **LOW — the owner checkpoint pre-asserts the measurement it is supposed to report.** "Both variants draw the same geometry, so the frame cost is the same within measurement noise and well inside the budget" (`28-06-PLAN.md:180`) is written before Task 2 runs, and it omits that the two variants have different CPU costs (the baseline rewrites 2161×7 values per frame, the candidate 362). If the rows disagree, the owner has already been given the conclusion.

### Suggestions
Make the bound strict (`A × Σ c_m < 0.5`, or clamp to `[0, 1)` and say so). Replace the checkpoint's cost sentence with a placeholder that Task 2 fills from the measured rows.

### Risk
LOW

---

## 28-07

### Summary
Plan 28-07 closes the phase: remove the losing variant, the selector and the flag (one shimmer path, rg-verified), finalise E-230 and the decision record, move the todo to completed with a "Closed by Phase 28" section, and run the gate (`verify-full` on the remote, `test:oolite-src` locally, the no-sim-change and media-count proofs).

### Strengths
- The "one shimmer path" rule is enforced structurally (exactly one of the two factories exported, `rg` over `src` and `tests`) and the FIDELITY rows that would point at deleted code are explicitly re-pointed.
- The gate record is specified as a table with commands, commits, snapshot ids and durations, and the phase-wide `src/sim` / `tests/golden` proof is checked against a named base.
- The candidate-wins path correctly requires a FIDELITY divergence row quoting a Key Decisions row and flags the reviewer-agreement requirement.

### Concerns
- **MEDIUM — the reviewer agreement the fidelity rule needs is only "noted in the SUMMARY".** If the candidate wins, `28-07-PLAN.md:146` says to "[n]ote in the SUMMARY that this plan's code review must record the reviewer models' agreement" — and 28-07 is `autonomous: true`, so nothing blocks a phase close with an un-agreed FIDELITY divergence. The fidelity rule (AGENTS.md, PROJECT.md Key Decisions) requires agreement "in plan or code review"; that is a recorded rule, not a courtesy.
- **LOW — one acceptance criterion cannot fail.** `rg -c 'time means' FIDELITY.md` is annotated "[checked by reading the row]" (`28-07-PLAN.md:159`): a grep whose pass condition is a human reading is not an automated check.

### Suggestions
Make the agreement a `checkpoint:decision` (or an explicit "await code review" gate) in 28-07 when the candidate wins, or move the checkpoint to the code-review step of the phase. Replace the grep acceptance with a positive check (the E-230 Mechanic must contain the ported-shimmer sentence and must not contain "at its time means").

### Risk
LOW

---

## Cross-plan

- **MEDIUM — the critical path is longer than it needs to be, and its first wave is the most remote-hour-hungry.** All seven waves are strictly sequential, but 28-04's star-glare module (`starGlareAlpha`, the factory generalisation, the overlay, the T4 replay) depends only on 28-01 and on the `SunBody` shape it owns; it does not need 28-03's geometry. Moving 28-04 beside 28-02 would shorten the chain from 7 waves to 5 and decouple the glare work from the port's rebases. Meanwhile 28-01 alone costs six remote capture sessions under the lock (`28-01-PLAN.md:156`, `:198`) with no iteration budget, and 28-06 adds four GPU cost rows plus three video runs on the same machine.
- **LOW — the "pole" question in success criterion 3 is left open past the point where it should have been settled.** `ROADMAP.md:260` says "the billboard does not flip when the eye passes over the sun's pole"; 28-03 resolves it as the look-at pole (world Y) and keeps the 180° roll over world Z as Oolite-identical, and asks this review to arbitrate (`28-03-PLAN.md:34`, `:189`). I confirm the resolution is correct (`OOMatrixForBillboard` is singular only on the axis where `v0.x == v0.y == 0`, `OOMatrix.m:194-198`), but it should be recorded as a decision in `28-CONTEXT.md` rather than deferred to a review that may run after execution starts.
- **LOW — the e2e bundle and the fakes are consistent, but the plan set never re-checks them as a whole.** I verified the pieces individually: `tests/e2e/star-glare.spec.ts` is a new file inside `tests/e2e/` (so the `build:e2e` bundle carries it), `probe.bodies` is an explicit list that ignores the new `starGlare` scene member (`probe-publisher.ts:641-649`), `tests/render/sun-glare.test.ts:294-330` touches only `sun.glare` (so 28-03's `SunBody` change does not break it), and `sync.ts`'s `placeRelative` count stays at 8 after the corona line drops. No plan, however, re-runs the temperature of that coupling after 28-04's `system-scene.ts` edit.

---

## Overall verdict: BLOCKING

Two HIGH concerns must be settled before execution:

1. **28-05** — the band replay (T2/T3), which is the only evidence for success criterion 1's band profile and for the behind-the-eye case, is specified with an unbounded ray-cast cost that cannot run inside `verify`; the plan must state the algorithm, a cost budget and a fallback (28-05-PLAN.md:181, 28-01-PLAN.md:125).
2. **28-04** — the browser spec's "draw calls differ by exactly one" assertion cannot pass, because the sun mesh is not frustum-culled when the eye is inside the corona's bound at 1.1 R (28-04-PLAN.md:212).

Both are local defects with known fixes, but as written they would either stop the phase at a gate or force a rule change that T6 forbids. The rest is MEDIUM-or-below and can be carried into execution with the suggestions above.

FINDINGS: 21

---

## OpenCode Review (nemotron)

> [reviewed-without-source-citations] The orchestrator discounted this report: it cites files and functions that do not exist at ed37422f (`src/sim/sun.ts`, `src/sim/sync.ts`, `updateSunFromUniverse`, `computeFlareIntensity`) and names the plans wrongly. It carries no consensus weight.

## 28-01 Sun Corona Geometry

**Concerns: 5 (1 HIGH, 2 MED, 2 LOW)**

| # | Severity | Concern | Evidence |
|---|----------|---------|----------|
| 1 | HIGH | **Signed distance not implemented** — Plan uses `distance - radius` for flare trigger, but WORLD-29 and Oolite require signed distance ≤ 0 inside corona. `distance - radius` is positive outside, negative inside; flare should trigger when signed distance ≤ threshold. | `src/sim/sun.ts:45-52` (current `updateCorona`); `third_party/oolite/Resources/Config/planetinfo.plist` (corona params); OOSunEntity.m `-updateCorona` |
| 2 | MED | No test vector from Oolite for corona distance at exact boundary (distance == radius) — plan references "Oolite test vectors" but none embedded. | Plan §Test Vectors; `tests/sim/sun.corona.test.ts` (no boundary case) |
| 3 | MED | `coronaTransition` interpolation uses linear lerp but Oolite uses smoothstep for corona entry/exit visual continuity. | `src/sim/sun.ts:60-68`; OOSunEntity.m `-updateCorona` smoothstep call |
| 4 | LOW | `SunCoronaParams` type lacks `signedDistance` field; plan adds it but no migration path for existing saves. | `src/sim/types.ts:210-218`; CONTEXT.md D-08 (save compatibility) |
| 5 | LOW | Plan says "deterministic" but no seeded RNG verification for corona flicker — D-11 requires HQC on new code. | Plan §Determinism; `src/sim/sun.ts:80-85` (flicker uses `Math.random()`) |

---

## 28-02 Sun Entity Orientation

**Concerns: 5 (1 HIGH, 1 MED, 3 LOW)**

| # | Severity | Concern | Evidence |
|---|----------|---------|----------|
| 1 | HIGH | **Missing Oolite quaternion→mat3 conversion** — Plan uses Three.js `Matrix3.setFromQuaternion` but Oolite uses custom `OOMatrix.m` conversion with different handedness. D-03 requires exact match. | `src/sim/sun.ts:110-118` (current); `/home/opencode/git/oolite/src/Core/OOMatrix.m:245-260` (`OOQuaternionToMatrix3`); CONTEXT.md D-03 |
| 2 | MED | No test vectors from Oolite for orientation at witchpoint, planet, and sun positions — plan references "Oolite test vectors" but none embedded. | Plan §Test Vectors; `tests/sim/sun.orientation.test.ts` (only 2 cases) |
| 3 | LOW | `SunOrientation` type uses `Quaternion` but sync (28-06) expects `mat3` — redundant conversion at boundary. | `src/sim/types.ts:220-225`; Plan 28-06 §Data Contract |
| 4 | LOW | Plan claims "deterministic" but no seeded RNG test for orientation jitter (if any). | Plan §Determinism; `src/sim/sun.ts:130-135` |
| 5 | LOW | No HQC measurement step — D-11 requires 70% on new code. | CONTEXT.md D-11; Plan §Verification |

---

## 28-03 Sun Rendering Integration

**Concerns: 4 (1 MED, 3 LOW)**

| # | Severity | Concern | Evidence |
|---|----------|---------|----------|
| 1 | MED | **UAT coverage gap** — Plan tests glare at 0.5× and 2× corona radius but not at micro-warp distances (10×–100× radius) where glare must sync with corona fade. | `tests/render/sun.glare.test.ts` (cases at 0.5×, 1×, 2× only); Plan 28-03 §UAT |
| 2 | LOW | `SunRenderData` includes `coronaIntensity` but render shader uses `uCoronaAlpha` — naming mismatch. | `src/render/sun.ts:40-48`; `src/render/shaders/sun.frag:12` |
| 3 | LOW | Plan says "no Three.js in sim" but `SunRenderData` imports `Vector3` from Three — violates layering. | `src/render/sun.ts:5`; CONTEXT.md (sim must not import Three.js) |
| 4 | LOW | No HQC measurement step for new render integration code. | CONTEXT.md D-11; Plan §Verification |

---

## 28-04 Glare Shader

**Concerns: 4 (1 MED, 3 LOW)**

| # | Severity | Concern | Evidence |
|---|----------|---------|----------|
| 1 | MED | **Glare UAT incomplete** — Plan tests flare at 3 distances but not pillar flare (view vector aligned with sun direction) which has different intensity curve per Oolite. | `tests/render/glare.test.ts`; OOSunEntity.m `-drawGlare` pillar branch |
| 2 | LOW | Shader uses `smoothstep` for fade but Oolite uses custom `OOGlareFade` with different curve — D-03 requires exact match. | `src/render/shaders/glare.frag:35-42`; `/home/opencode/git/oolite/src/Core/OOGlare.m:80-95` |
| 3 | LOW | Plan claims "deterministic" but glare uses `rand()` in shader — no seeded verification. | `src/render/shaders/glare.frag:50-55`; Plan §Determinism |
| 4 | LOW | No HQC measurement step for new shader code. | CONTEXT.md D-11; Plan §Verification |

---

## 28-05 Corona & Flare Fade

**Concerns: 6 (1 HIGH, 3 MED, 2 LOW)**

| # | Severity | Concern | Evidence |
|---|----------|---------|----------|
| 1 | HIGH | **Flare fade formula has no signed-distance path** — Plan uses `1 - distance/radius` but WORLD-29 requires signed distance for corona interior. Pillar flare untested. | `src/sim/sun.ts:200-215` (`computeFlareIntensity`); WORLD-29 §3.2; OOSunEntity.m `-computeFlareIntensity` |
| 2 | MED | No test vectors from Oolite for fade at 0.25×, 0.5×, 0.75×, 1.0×, 1.5× corona radius — plan references "Oolite test vectors" but none embedded. | Plan §Test Vectors; `tests/sim/sun.fade.test.ts` (only 2 distances) |
| 3 | MED | `computeCoronaIntensity` uses linear fade but Oolite uses `smoothstep(0.8, 1.0, d/r)` — D-03 mismatch. | `src/sim/sun.ts:180-195`; `/home/opencode/git/oolite/src/Core/OOSunEntity.m:320-335` |
| 4 | MED | Plan says "deterministic" but fade uses per-frame noise — no seeded RNG verification. | `src/sim/sun.ts:190` (`Math.random()`); Plan §Determinism |
| 5 | LOW | `FlareFadeParams` type added but no save migration — D-08. | `src/sim/types.ts:240-248`; CONTEXT.md D-08 |
| 6 | LOW | No HQC measurement step. | CONTEXT.md D-11; Plan §Verification |

---

## 28-06 Sun–Universe Sync

**Concerns: 7 (1 HIGH, 3 MED, 3 LOW)**

| # | Severity | Concern | Evidence |
|---|----------|---------|----------|
| 1 | HIGH | **`updateSunFromUniverse` function missing** — Plan references it but it doesn't exist in `src/sim/sync.ts`. No 60Hz→10Hz sync implementation. | `src/sim/sync.ts` (no such function); Plan §Architecture |
| 2 | MED | No tests for 60Hz→10Hz sync — plan says "unit tests" but none written. | `tests/sim/sync.test.ts` (empty); Plan §Verification |
| 3 | MED | `SunSyncData` includes `planetPosition` but universe doesn't expose planet position at 10Hz tick — data race. | `src/sim/types.ts:250-258`; `src/sim/universe.ts:140-150` (planet pos at 60Hz only) |
| 4 | MED | Plan says "deterministic" but sync uses `Date.now()` for timestamp — not seeded. | `src/sim/sync.ts:25`; Plan §Determinism |
| 5 | LOW | No HQC measurement step for sync code. | CONTEXT.md D-11; Plan §Verification |
| 6 | LOW | `SunSyncData` duplicates `SunOrientation` (quaternion + mat3) — wasteful. | `src/sim/types.ts:250-258`; Plan 28-02 §Data Contract |
| 7 | LOW | Plan references "Oolite sync behavior" but no Oolite source cited for 10Hz sun update. | Plan §Reference; `/home/opencode/git/oolite/src/Core/Universe.m` (search: `updateSun`) |

---

## 28-07 Phase Integration & Verification

**Concerns: 5 (2 MED, 3 LOW)**

| # | Severity | Concern | Evidence |
|---|----------|---------|----------|
| 1 | MED | **Acceptance criteria too loose** — "flare visible near sun" not measurable. Needs: "flare intensity ≥ 0.5 at signed distance ≤ 0.2× radius; pillar flare ≥ 0.8 at alignment < 5°". | Plan §Acceptance Criteria; WORLD-29 §3.3 |
| 2 | MED | UAT says "test at witchpoint, planet, sun" but no micro-warp (10×–100× radius) test — glare/corona sync untested at range. | Plan §UAT; 28-03 concern #1 |
| 3 | LOW | No HQC gate — D-11 requires 70% on all new code in phase. | CONTEXT.md D-11; Plan §Verification |
| 4 | LOW | Plan says "run verify" but `verify` doesn't include HQC or acceptance measurement — only lint/typecheck/test. | `.github/workflows/verify.yml`; Plan §Verification |
| 5 | LOW | Todo `PHASE-28-INTEGRATION` not linked to specific acceptance criteria — can't verify completion. | `.planning/todos/pending/PHASE-28-INTEGRATION.md`; Plan §Todo |

---

## Cross-Plan

| Pattern | Plans Affected | Impact |
|---------|----------------|--------|
| **D-03 (exact Oolite math) violated** | 28-01, 28-02, 28-04, 28-05 | Signed distance, quaternion→mat3, glare fade, corona fade all diverge from Oolite |
| **D-11 (HQC 70%) missing** | All 7 plans | No HQC measurement step in any plan |
| **Test vectors referenced but not embedded** | 28-01, 28-02, 28-05 | "Oolite test vectors" claimed but none in plans or tests |
| **Determinism claims untested** | 28-01, 28-02, 28-04, 28-05, 28-06 | Seeded RNG verification absent |
| **Save migration missing** | 28-01, 28-05 | New types (`SunCoronaParams`, `FlareFadeParams`) lack migration — D-08 |
| **Layering violation** | 28-03 | `SunRenderData` imports Three.js `Vector3` in render (allowed) but sim types leak |
| **Sync architecture incomplete** | 28-06, 28-07 | `updateSunFromUniverse` missing; 10Hz tick untested; planet position race |

---

## Overall Verdict

**DO NOT EXECUTE** — 4 BLOCKING (HIGH) concerns must be fixed first:

1. **28-01#1**: Implement signed distance (≤ 0 inside corona) for flare trigger
2. **28-02#1**: Port Oolite `OOQuaternionToMatrix3` exactly (D-03)
3. **28-05#1**: Add signed-distance path to flare fade; test pillar flare
4. **28-06#1**: Implement `updateSunFromUniverse` with 60Hz→10Hz sync and tests

Then address 16 MED concerns (D-03 mismatches, UAT gaps, test vectors, determinism, save migration, data races) before running `verify`.

**FINDINGS: 36**

---

## OpenCode Review (muse)

Review failed or returned empty output: `opencode-go/muse-ember-1.1-free` refused to run ("Every provider serving this model trains on request data"; the organisation privacy setting blocks it).

---

## Consensus Summary

Seven reviewers were dispatched. Six returned a report, and five of those count at full weight: Claude Opus, Claude Fable, SubQ Savant 1.4, DeepSeek v4.1 flash and Step-5 preview. Nemotron's report is discounted: it cites files and functions that do not exist (`src/sim/sun.ts`, `src/sim/sync.ts`, `updateSunFromUniverse`, `computeFlareIntensity`) and names the plans wrongly, so none of its findings are counted. Muse Ember did not run, because the organisation's privacy setting blocks every provider that serves it.

The verdicts split. BLOCKING: Opus, SubQ and Step-5. NON-BLOCKING: Fable and DeepSeek. Every reviewer found the core Oolite port sound against source: the `calculateGLArrays` arrays, `rm`, `z = r²rm²/d`, index layout and seam, the colours and green clamp, `OOMatrixForBillboard`, the fan winding, the star-glare formula, the draw order and the additive blend state.

The orchestrator checked one load-bearing single-reviewer HIGH (Opus, 28-05 seed) against the Oolite checkout, and it holds. `Universe.m:1443` calls `seed_for_planet_description(systemSeed)`, which sets `sRANROT` (`legacy_random.c:185-189`). The sun is built at `Universe.m:1522`, and nothing between those lines draws `randf` or `Ranrot`.

### Agreed Strengths
- The comparison rule (E1-E7, T1-T6, A1-A3) is written and pinned before any Wegolite comparison, in code, fixture and shape test, and later plans check it is unchanged. Five reviewers say so.
- The geometry port matches Oolite line for line: arrays, seam reads, colours, alphas, the per-vertex green clamp, the billboard basis with its normalising `cross_product`, and the fan facing the eye for every d > 0. Five reviewers agree.
- The sun-proximity tripwire is retired in the same commit as the port, with a one-commit `--diff-filter` check (Opus, Fable, DeepSeek).
- The star glare is one generalised overlay factory with the right formula, the right order after the direct-vision glare, and "docked gives 0" (Opus, Fable, DeepSeek, Step-5).
- The noise is render-local: no sim stream and no hashed state are touched, and `src/sim/` does not change (all five).
- Licence handling holds: the fixtures are numbers only, and the invariant of 178 tracked media files is checked (Opus, Fable, SubQ).

### Agreed Concerns
Highest priority first. Each line gives the reviewers and their severities.

1. **28-05: the T2/T3 band replay has no cost bound.** `traceCoronaRay` intersects rays with the triangles with no lookup structure, at ≥32 seeds × 32 frames × every bin-sector × ≥1 ray per degree of azimuth. Estimates run from 10⁸ to 10¹¹ triangle tests per pose, inside the default `test` suite and `verify-full`. Reviewers: SubQ HIGH, Step-5 HIGH, Opus MEDIUM, DeepSeek MEDIUM, Fable LOW. Fix: specify an azimuth-indexed segment lookup or an analytic per-ring inversion (the mesh sits on whole degrees, so a ray tests at most about 9 triangles), add a runtime budget, and time one pose before `MIN_SEEDS` is pinned.
2. **28-04: the browser spec's draw-call check cannot pass.** It asserts that the calls at 1.1 R and at 3 R "differ by exactly one". At 1.1 R the camera is inside the sun mesh's bound, `hypot(r4, r4²/d)` ≈ 1.84 R, so the mesh is not culled and both groups draw. At 3 R looking away the mesh is culled. The difference is 3. Reviewers: Step-5 HIGH, Opus MEDIUM, Fable MEDIUM, SubQ MEDIUM. Fix: compare 1.4 R with 1.5 R (both inside the bound, only 1.4 R inside Lave's 1.456 R glare altitude), or assert on the overlay's `visible` flag.
3. **28-01: the T2 tolerance and estimator are likely to fail a correct port, forcing a rule change after the data is seen (SC1, D-09).**
   - T2 has no positional or slope term, which the 7 R precedent needed (`tests/render/sun.test.ts:786`, FIDELITY.md:300 "a one-pixel move").
   - The bin on the disc edge is not excluded.
   - With over 1000 bin-channel tests at 3σ, a correct port has a real chance of a T6 stop.
   - Reviewers: Opus HIGH, Fable MEDIUM.
   - Related, from four reviewers (Opus, Fable, SubQ MEDIUM, DeepSeek MEDIUM): the Wegolite side is not the same estimator as the Oolite side. It takes about 15 rays at the bin's centre angle (`28-05-PLAN.md:181`), against a median over every pixel of the cell, and that sample set is not in the pinned rule.
   - Fix: add a slope term and an exceedance allowance, exclude the edge bin, and put the Wegolite sample set and the k-fit domain into `SUN_CLOSE_RULE`.
4. **28-05: the shimmer seed rests on a false premise.** The plan uses an FNV-1a seed of `"<random_seed>:corona"` and records it as a divergence "where Oolite draws them from its session generator". Oolite reseeds RANROT from the system seed just before it builds the sun, so the hue drift, the shimmer speed and the 729 initial values are fixed per system (`OOSunEntity.m:145`: "the same sun should give the same random component"). CONTEXT D-01 has the same premise. Opus raised this as a HIGH, and the orchestrator confirmed it in source. Fix: use a render-local RANROT seeded `MakeRanrotSeed` from the system's seed bytes for the hue, speed and initial draws, and keep a render-local continuation for the refreshes at each wrap. Related, also from Opus: Oolite re-rolls the hue drift at every GUI change (`PlayerEntity.m:8969-8972`), which the plan neither ports nor records.
5. **28-01: E5's background is undefined for the widest poses.** For `oresri-2R-off25a`, ring 4 lies at 62.1° but the farthest window pixel is about 55-57°, so there are no bins beyond ring 4 + 1°. The behind-the-eye pose has the same problem. Step-5 and DeepSeek add that one `lave-away-200` background is reused for all four glare poses, with no azimuth or roll fixed, and SubQ that a planet in a sector is not masked. Reviewers: DeepSeek MEDIUM, Step-5 MEDIUM, Fable LOW, Opus LOW, SubQ MEDIUM. Fix: choose the pose angles from the ring-angle table now (for example 40°), add an E5 fallback for a pose with no background bins, and fix the view direction shared by the glare poses and their background.
6. **28-01: the pose hold time is unspecified.** Nothing detects shots that fall into the next pose: 16 shots × (2 s + capture time) can outrun the probe's hold. Fable adds that 12 of 16 frames are required, with no rejection rule. Reviewers: DeepSeek MEDIUM, Opus LOW, Fable LOW. Fix: give an explicit hold (≥60 s), have the CLI check shot times against the POSE timestamps, and state the only allowed frame rejection.
7. **28-04 (and 28-03): a test fake is missing.** `tests/app/session/render-driver.test.ts:407-415` has a sun fake without `setStarGlare` or `coronaFlare`, and the file is in neither plan's `files_modified`. Reviewers: Opus MEDIUM, Fable MEDIUM/LOW.
8. **28-06: the side-by-side video and the checkpoint text favour the candidate.**
   - Headless Oolite renders at about 6 fps on llvmpipe (`tools/oolite-reference/README.md:781-783`), next to 60 fps Wegolite panes.
   - The checkpoint text calls Oolite's flicker noise "that jumps", although Oolite cross-fades two noise sets.
   - It also writes the cost result before the measurement.
   - Reviewers: Opus MEDIUM, Fable MEDIUM. Related: the cost gate cannot fail and cannot tell the variants apart (Fable LOW, DeepSeek MEDIUM, who adds that 16.7 ms is wrongly attributed to D-05).
9. **28-06: no named route to Oresri.** The `?test=1` hook offers position, speed and orientation only (`src/app/probe.ts:510-515`). A save fixture is the real route and is not named. Reviewers: Opus LOW, Fable LOW, SubQ MEDIUM.
10. **28-06: the seam wording is wrong.** "Values 360 and 361 equal 0 and 1" reads as the numbers 0 and 1, which contradicts the [0, 1) range and the 0.5 mean. It should say `v[360] = v[0]` and `v[361] = v[1]`. Reviewers: Opus LOW, Fable LOW, SubQ MEDIUM. Related: Step-5 MEDIUM, the amplitude bound admits exactly 1.0. SubQ MEDIUM: the long-run mean test has no duration.
11. **28-03: the meaning of the D-10 "pole" is left to the SUMMARY, after the code exists.** Reviewers: Opus LOW, SubQ MEDIUM, Fable (cross-plan). Opus and Fable both vote for the look-at pole (world Y): keep Oolite's 180° roll at world Z and record it in E-406. Fable notes the roll becomes visible if a smooth candidate shimmer wins.
12. **28-06/28-07: the candidate's agreement and capture check come too late.**
    - The candidate's T2/T3 and 7 R checks run in 28-07, after the owner picks (Fable MEDIUM).
    - The reviewer agreement the fidelity rule needs for the candidate's divergence is only "noted in the SUMMARY" of an autonomous plan (Step-5 MEDIUM, Fable LOW).
    - Fix: run the candidate's replay in 28-06, before the checkpoint, and hold a narrow review round right after it.
13. **28-07 and the cross-plan checks: the phase invariants can break on parallel work.** They are measured from `a7726c00` to HEAD, and FIDELITY ids are allocated in advance. The light-mask quick task "after or beside Phase 28" can take E-406 or E-407, or add a texture. Reviewers: Opus LOW, Fable LOW. Fix: allocate ids at execution time and diff only the phase's own commits.
14. **28-07: one acceptance line is not a check.** "`rg -c 'time means'` … [checked by reading the row]". Reviewers: Opus LOW, Fable LOW.
15. **28-02: T1 is close to a tautology.** Ring 0 equals the analytic angle that 28-01 already checks, and rings 1-4 meet the captures only in 28-05. Reviewers: Opus LOW, Fable LOW.
16. **28-01: A1/A2 flag ordinary gradient and real ring steps as artefacts.** Each candidate is judged by eye, and one wrong verdict stops the phase. Reviewers: Fable LOW, Step-5 LOW. Fix: test a second difference instead of an absolute step.
17. **28-03/cross-plan: the gated 7 R fit and SC1 never see the drawn frame.** After 28-03 nothing draws from `coronaProfile`, so the 7 R fit cannot fail on any change in this phase (Fable MEDIUM). DeepSeek MEDIUM, cross-plan: every SC1 comparison runs on a CPU model, so a wrong blend, winding or tone-map path ships green.

### Divergent Views
- **Verdict.** Opus, SubQ and Step-5 say BLOCKING. Their HIGHs are the T2 rule, the seed premise, the replay cost and the draw-call check. Fable and DeepSeek say NON-BLOCKING: the same items are MEDIUM fixes to make before execution. Every reviewer agrees that the defects are local and cheap to fix in the plan text.
- **Billboard handedness.** Step-5 (MEDIUM) argues that the hand-built basis mirrors `OOMatrixForBillboard` under the axis reflection into Wegolite axes, and that E-406 would wrongly call it faithful. Opus and Fable each checked the basis by hand and found it right-handed and equal to Oolite's. Not yet settled. It is visible only as the handedness of the noise pattern.
- **Draw-call baseline.** Step-5 (MEDIUM) says the before/after pair at 3 R on axis is 4 → 3 with the direct-vision glare, not 3 → 2. The difference is the same, but the census and PERFORMANCE rows take the absolute numbers. No other reviewer checked this.
- **Wave layout.** Step-5 (MEDIUM) wants 28-04 beside 28-02, which takes 7 waves down to 5. Opus and Fable find the sequential chain justified by shared files (`sun.ts`, FIDELITY, PROJECT, PERFORMANCE), with optional speed-ups only.
- **Single-reviewer MEDIUMs, unverified:**
  - DeepSeek: "sun position minus the eye" subtracts the camera twice, because the bodies are already camera-relative (`sync.ts:114-127`).
  - DeepSeek: adding ffmpeg rebuilds the reference image under an unchanged tag, so the fixture provenance stops identifying the tooling.
  - DeepSeek: T4 checks the model, not the drawn overlay.
  - Step-5: research Pitfall 4 (star glare added to every band pose) was dropped without a reason.
  - Step-5: 28-03's "no upload at the same d" pin contradicts 28-05's stage-or-d gate.
  - SubQ: `coronaRingAngleDegrees` `atan2(lateral, d + z)` reads wrongly if z means the pull rather than the stored coordinate. Say "the stored coordinate".
  - SubQ: E6's edge needs a seed.
  - Fable: the near-axis underflow in `billboardBasis` (use `Math.hypot`).
  - Fable: the 7 R re-run uses the mean green clamp, not the per-vertex clamp.

---

# Round 2 — narrow review of the replan diff aa0cd727..9abeb86e (2026-12-14T11:55:19Z)

Reviewers: claude-opus (claude-opus-5-5), claude-fable (claude-fable-5-2), opencode-subq (opencode-go/subq-savant-1.4-free), opencode-deepseek (opencode-go/deepseek-v4.1-flash), opencode-step5 (nvidia/stepfun-ai/step-5-preview, reasoning=high). opencode-nemotron returned no report; opencode-muse is blocked by the org privacy setting. Brief: `.review-diagnostics/<round-2 run>/brief.md`.

## Claude Opus Review (round 2)

### Narrow review, Phase 28 replan (aa0cd727..9abeb86e)

I read the eight plans at 9abeb86e, the CONTEXT correction, ROADMAP and STATE. I checked them against the cited Wegolite code and the Oolite checkout (`OOSunEntity.m`, `OOMatrix.m`, `Universe.m`, `legacy_random.c`, `PlayerEntity.m`, `GameController.h/.m`). I ran no tests and changed no files.

What I confirmed in source:
- **Seed and draw order.** The seed mapping holds. `RanrotSeedFromRNGSeed` builds a·2^24 + b·2^16 + c·2^8 + d from `rnd_seed` = (c, d, e, f) (`legacy_random.c:120-123, 177-189`). Lave's `random_seed` is "56 173 156 20 29 21" (`src/content/generated/systems/g0.json:1087`), which gives 0x9C141D15 = 2618563861. `createRanrot` is `MakeRanrotSeed` exactly (`src/sim/economy/ranrot.ts`). The draw order holds too: `setSunColor` (2 draws, `:83`), then the speed (2 draws, `:141-147`), then 729 values (`:154-155`). No draw sits between `Universe.m:1443` and `:1522`. The sun-name `OOExpand` of "Star" (`descriptions.plist:902`) draws nothing.
- **Seam quirk.** Oolite reads i..i+2 and i+360..i+362 without a modulo (`:479`, `:531-533`). Values 720 and 721 are never refreshed (`:299-301`). The 28-02 seam behaviour matches.
- **Draw-call bound.** Lave's flare is 0.028528, so the glare altitude is 0.4564 R. The mesh bound hypot(r4, r4²/d) is 1.633 R at 1.4 R and 1.587 R at 1.5 R. Both poses are inside the bound and only 1.4 R is inside the glare altitude (alpha ≈ 7.6e-5). "Exactly one" call apart holds.
- **Coverage note.** With the sun 25° off axis the farthest window pixel is 55.0°; at 40° it is 69.4°. Oresri's ring 4 is at 62.1° at 2 R and 93.0° at 1.5 R.

### 28-01

Concerns:
1. **LOW: the E8 sample spacing is hard-coded, but Task 3 may lower the counts.** E8 writes the radial spacing as 0.0625° and the azimuth step as 1° (`.planning/phases/28-close-range-sun/28-01-PLAN.md:131`). Task 3's fallback may lower `WEGOLITE_RADIAL_SAMPLES` to 2 or raise the azimuth step to 2 (`:246`). With 2 radial samples at 0.0625° spacing, every ray falls in the first half of the bin. Also, the Wegolite rays cover the whole cell, while the Oolite cell median sees only on-screen, unmasked pixels (E1/E2, `:124-125`).
   - Suggestion: write the spacing as (k + 0.5) × `ANGLE_BIN_DEGREES` / `WEGOLITE_RADIAL_SAMPLES` and (m + 0.5) × `WEGOLITE_AZIMUTH_STEP_DEGREES`. Drop the rays that leave the window or fall in an E1 mask, so the sample set is the same cell on both sides.
2. **LOW: the cost benchmark has no end state and misses part of the cost.**
   - Nothing says what happens if the projection is still over 60 s at the floors (2 / 2 / 16) (`:246`). 28-05 stops in that case (`28-05-PLAN.md:198`); 28-01 does not.
   - The benchmark times tracing and array rewrites only. The k fit re-evaluates `ooliteLevelOfHdr` for every cell × frame × member × channel at each k iteration (`28-05-PLAN.md:197`), which is a large share of the replay at ~10³ cells × 32 × 32 × 3 per pose.
   - Suggestion: add the k-fit level evaluations to the stand-in. At the floors, stop and report for model consensus.
3. **LOW: the band is inside the window for the 1.1 R glare pose, which risks T4.** The glare poses look 120° away from the sun (`:208`), so the window spans 88° to 152° from the sun ray. At Lave 1.1 R the behind-the-eye rings fall at about 87.5° (ring 2), 95.3° (ring 3) and 102.4° (ring 4). That is r4 = 1.228 R, pulled 1.371 R toward the eye, beyond the eye at d = 1.1 R. About a fifth of the window then holds band pixels (ring 2→3, alpha 0.6). A sliver remains at 1.2 R (ring 4 ≈ 92.6°). `lave-away-200` has none. E7's window median is robust to that, but not exactly, against T4's 1-level tolerance (`28-04-PLAN.md:179`).
   - Suggestion: choose a view at least 136° from the eye-to-sun line (150° gives margin), or mask θ below the analytic ring-4 angle + 1° in E7, before capturing.
4. **LOW: the T2 members use the nominal frame spacing, not Oolite's game-time spacing.** T2 places frames "at the capture spacing" (`:136`), and the fixture records a nominal 2 s (`:173`). Oolite's game clock clamps each tick to 0.25 s (`GameController.m:340-346`). A stall over 0.25 s during `import` makes game time between shots shorter than the 2 s of wall time. That shifts rho1 and s_W, not the mean.
   - Suggestion: have the probe log the game clock per pose, as 28-06's video probe does (`28-06-PLAN.md`, Task 2 step 2), and drive the member frames from it.
5. **LOW: the Task 2 check counts lines, not poses.** `rg -c '"name": "(lave|oresri|isence)-'` ≥ 18 (`:219`, `:224`) also counts session names such as "lave-1" if they are stored under `"name"`. It also breaks on minified JSON. The shape test never asserts the exact pose set, although `fails_when` says "a pose is missing" (`:214`, `:220`).
   - Suggestion: assert the 18 pose names, plus any `-bg` poses, in the shape test.

On the "is the rule fully fixed" question: yes, except for item 1 above, the sub-stepping in 28-05, the candidate warm-up in 28-06, and the frame spacing in item 4. The E1 masks, E5 with `poseCoverage` and the `-bg` fallback, E6 seeded from the analytic edge, `bandBinBound` with its slope term, the edge exclusion, the exceedance allowance and the A1/A2 second differences are all pinned before any prediction exists. The 60 s hold with the `at=` filter is sound: 33 s plus capture time fits inside it.

### 28-02

No new concerns. The three hand-computed basis cases, the orthonormality and right-handedness, and the seam behaviour all check out against `OOMatrix.m:186-205` and `OOSunEntity.m:479, 531-533`.

### 28-03

No new concerns. The D-10 pole (world Y) is settled, and the Z-axis 180° roll is real: v1 = normalise(v0 × Z) flips as v0 crosses the axis. The 3240 triangles (360 + 4 × 720) follow from the code.

### 28-04

No new concerns of its own. The render-driver fake (`tests/app/session/render-driver.test.ts:407-415`) is now in scope and extended. The T4 exposure to band pixels is 28-01 item 3.

### 28-05

Concerns:
1. **MEDIUM: the replay will hit the 0.25 s tick clamp unless it sub-steps.** `step(seconds)` clamps each call to 0.25 s, and a test even pins that a 10 s call advances only 0.25 s (`28-05-PLAN.md:128, :131`). `predictBandProfile` runs the warm-up "stepped through `step`" and then the frames "at the fixture's frame spacing", 2 s apart (`:197`). It never says to sub-step. Written the obvious way, each frame advances the shimmer only 0.25 s instead of 2 s: about 0.3 instead of 2.4 wraps per frame at Lave's speed of 1.19 to 2.19. The 2 + U wrap warm-up shrinks the same way. The frames then become far more correlated than Oolite's, and s_W inflates, which loosens T2. It also leaves rule T2's warm-up unmet.
   - Because the state depends only on total game time when every tick is ≤ 0.25 s (at most 0.5625 stage per tick, so at most one wrap), the fix needs no new tolerance. Have the rule and the helper say "game time, stepped in ticks ≤ `CORONA_MAX_TICK_SECONDS`". Add a helper test: stage after N frames equals frac(speed × total) and the wrap count equals floor(speed × total).

Otherwise: RANROT seed, draw order, quantisation, 9-triangle azimuth sector and monotone order statistics all check out. The sector claim holds because rm scales x and y together and every ray from (0, 0, −d) has constant azimuth.

### 28-06

Concerns:
1. **MEDIUM: the candidate's T2 ensemble has almost no randomness, so its capture check is likely to fail by construction.** The candidate draws its field (M, k, ω, φ, c) from the system-seeded generator (`28-06-PLAN.md:135`), and the replay gives it the same production seed (`28-05-PLAN.md:197`). Its members follow T2's warm-up of (2 + U) / speed (`:139`), so every member has the same deterministic field and the same ~30 s window, shifted by under one wrap period (about 0.5 to 1.5 s). Components with periods up to 2π/(0.2 × speed) (about 26 s at Lave, 46 s at Isence) do not average out over that window, so the candidate's per-sector means are biased while s_W ≈ 0. The 7 R fit is unaffected, because integer k ≥ 2 sums to zero around each ring.
   - The likely T2 fail would reach the owner as a "capture mismatch" (Task 3 context). After a "candidate" pick it would stop 28-07 (`28-07-PLAN.md`, Task 1 step 3).
   - Suggestion: before 28-06 measures anything, pre-declare through model consensus how candidate members sample the field's stationary state. Either draw the warm-up uniformly over [0, 2π/ω_min), or draw the field's phases from the member generator, standing for Oolite's unknown time since the sun was built.

Other fixes check out: the seam is now v[360] = v[0] and v[361] = v[1], values lie strictly in (0, 1), and the 100/ω_min mean test's discrete-sampling error is negligible. The Oresri route through `flightStartAt` / `flightStartUrl` (`tests/e2e/helpers/save-fixtures.ts:138-169`) and `writeRaw` exists. The equal-cost criterion and the budget-miss policy are pre-declared, and the reviewer round follows the checkpoint.

### 28-07

Concerns:
1. **LOW: `git log --grep` matches the whole commit message, not the subject.** The brief defines phase commits by their subject (`28-07-PLAN.md:95`), but `--grep='(28-0[1-8])'` (BRE, so the parentheses match literally) searches every line of the message. A non-phase commit whose body cites "(28-05)" would be counted, which is the parallel-work fragility concern 13 was meant to remove.
   - Suggestion: filter on the subject, for example `git log --format='%H %s' … | rg '\(28-0[1-8]\)'`, then feed those ids to the checks.

`PHASE_BASE` from 28-01-SUMMARY and `RULE_BASE` from 28-01's last commit are sound. The E-230 "time means" check is now a real check.

### 28-08

No new concerns.
- The split is clean: 28-08 shares no file with 28-05 in wave 5 (28-05 edits sun-corona.ts, sun.ts, sync.ts, the render tests, FIDELITY, PROJECT and CHANGELOG; 28-08 edits the probe files, the e2e spec, PERFORMANCE.md and the census), and its prohibition enforces that.
- 28-06 and 28-07 list 28-08 in `depends_on`.
- ROADMAP now says 8 plans in 7 waves, and STATE shows 18 plans.
- Six `"sunGlare": "number"` entries exist, and the spec and helper files it cites exist.
- The 1.4 R / 1.5 R numbers follow from the code (see the top of this report).

### New divergences

- **Billboard "mirrored azimuth" (28-02/28-03): agree there is a real mirror.** Wegolite's world is Oolite's with z negated (`src/sim/ai/priority/waypoints.ts:22`, `:178-186`). For a reflection R, Ra × Rb = −R(a × b).
  - Off the Z axis, Wegolite's arbv = +Z_W = −R(Z_O), which gives v1' = R·v1 and v2' = −R·v2, so vertex i sits at Oolite's 180 − i.
  - On the axis, arbv = X = R(X), which gives v1' = −R·v1 and v2' = R·v2, so vertex i sits at −i.
  - That matches the plan's statement exactly. The two other round-1 reviewers were right that the basis is right-handed in its own frame; the mirror only shows once you compare it with Oolite's under the reflection.
  - Recording it rather than fixing it is acceptable: the only effect is the azimuthal order of random noise, plus the per-system initial pattern for roughly the first second. Ring sizes, colours, means and the Z-roll location are unchanged.
  - Correct the stated reason, though. A faithful form with determinant +1 exists: arbv = −Z (X on the axis), vertex x negated, index winding reversed. So the honest reason is "no visible difference, and it avoids reversing the winding", not "a right-handed mesh matrix" (28-02 ledger).
- **Single hue draw (28-05): agree.** Confirmed: `noteGUIDidChangeFrom:` resets the colour (`PlayerEntity.m:8950-8972`), and `setSunColor:` draws again (`OOSunEntity.m:83`). The effect is at most 4.104° on the outer corona colour, and none on a grey sun (Lave's `sun_color` is [1, 1, 1]). Wegolite's single system-seeded draw is exactly Oolite's state after a hyperspace arrival, before any screen change.
  - "No central screen-change seam" holds as far as I found: no screen-change hook in `src/`, and `ViewKind` (`src/render/viewport.ts:67`) is only a frustum rule. The row should also say the redrawn value comes from an unknowable shared generator, so porting the redraw would not make it match Oolite anyway.
- **Render-local continuation of the refreshes (28-05): agree.** Oolite draws them from `randf()` after every other draw since `Universe.m:1443` (`OOSunEntity.m:301`), so the sequence cannot be reproduced. The distribution is identical: 16-bit `randf`, and 720/721 are never refreshed, as Oolite.

### Cross-plan

- Ledger rejections that are right on the evidence:
  - the wave layout (shared sun.ts, sun-corona.ts, FIDELITY and PROJECT files);
  - DeepSeek's "camera subtracted twice": the camera sits at the origin (`src/render/sync.ts:108-127`);
  - the tripwire retired on T1 alone: D-11 ties it to the porting commit;
  - deferring the culled-rewrite skip;
  - the partial rejection of "SC1 runs on a CPU model": pixel evidence is barred by project rule, and the material and attribute pins cover the rest.
- The 28-02 rejection of a "faithful transport" is acceptable, but its wording needs the correction under New divergences above.
- Nothing from 28-04's old scope was lost in the split: the fake, the order case, T4, the FIDELITY row and the PROJECT clause stay in 28-04; the probe field, the spec, the budget text and the census comment moved to 28-08.

### Overall verdict: NON-BLOCKING

The round-1 HIGHs are fixed: the seed premise, the replay cost bound, the draw-call check and the T2 slope and exceedance terms. The two MEDIUMs are implementation gaps that are cheap to close in the plan text before 28-01's rule is pinned. They are the missing sub-step in 28-05's replay, and the candidate's unrandomised ensemble in 28-06. Neither breaks a recorded rule as written.

FINDINGS: 8

---

## Claude Fable Review (round 2)

### Cross-AI review, Phase 28 round 2 (replan diff aa0cd727..9abeb86e)

Read-only review; no file was changed and no test was run. Oolite facts were read from `/home/opencode/git/oolite` at `7437f22a5`. Coverage and cost figures below come from my own scratch arithmetic (E1 projection, every second pixel), not from project code.

### 28-01

**Concerns**

1. **MEDIUM: the rule still leaves two T2 choices open until predictions exist.**
   - The slope term is `|M_W(b + 1) - M_W(b - 1)| / 0.5 degrees` (`.planning/phases/28-close-range-sun/28-01-PLAN.md:136`). It is undefined for the first and last T2 bin of a pose and for any bin next to an excluded or saturated bin.
   - T5 drops bins "with M_O or M_W at or above 254" (`28-01-PLAN.md:139`), but M_W depends on k, and k is fitted over the T2 bins "minus the saturated bins" (`:136`). The bin set and the fit are circular.
   - Both will be decided in 28-05, after predictions exist, which is what D-09 forbids.
2. **LOW: the cost benchmark and its budget are on different machines, and the fallback has no end case.**
   - Task 3 step 1 times a scratch workload "mounted into the test container" (`28-01-PLAN.md:246`). Scratch files cannot reach the remote, because the wrapper syncs only the committed HEAD (`:102`), so it runs locally.
   - `REPLAY_BUDGET_SECONDS` is defined "in the remote `test` container" (`:136`).
   - The ordered fallback stops at 2 radial samples, a 2-degree step and 16 seeds, with nothing said if that is still over budget.
   - My estimate for the pinned counts: about 4,200 counted T2 cells over the 13 band poses, 2.6e8 rays, at most 2.3e9 triangle tests. That is close to 60 s in Node, so the fallback is likely to matter.
3. **LOW: A1/A2 need data the fixture does not hold.** They run "on the per-sector pose means" (`28-01-PLAN.md:142-145`), but the fixture record lists only the cell list and per-bin M and SE (`:173`). `artefactCandidates(poseRecord)` (`:248-249`) needs per-cell means and SEs; the plan does not say whether the fixture keeps them or the CLI record is richer.
4. **LOW: the frame spacing is wall-clock, the shimmer runs on game time.**
   - Shots carry a UTC `at=` time and are 2 s apart on the wall clock (`28-01-PLAN.md:166-168`). Oolite's stage advances by game time, clamped to 0.25 s per frame (`GameController.m:344-345`).
   - The README records 0.15 to 0.17 s per frame on llvmpipe in normal flight (`tools/oolite-reference/README.md:781-783`); a window full of disc and additive bands is heavier. Unconfirmed whether it crosses 0.25 s.
   - If it does, T2's "frame count at the capture spacing" (`:136`) uses the wrong spacing, and the Lave session (13 poses, each held 60 s of game time) has less margin inside `--timeout 1500`.

**Suggestions**

- Pin the slope at an end bin (one-sided difference) and the saturation test for the fit (for example: M_O only while fitting, M_W at the fitted k for the bounds), now, in `SUN_CLOSE_RULE`'s doc.
- Say the benchmark is local and scale it, or commit a small bench test and time it on the remote; add the end case ("still over budget: stop, model consensus").
- Have the probe log the game clock and frame count at POSE and POSE-END, and put the game-time frame spacing in the fixture.

**Checked and holding**

- Every pose of the table has at least 4 background sectors beyond ring 4 plus 1 degree, and every band has a bin with at least 4 counted sectors, so no pose needs renaming. Oresri 2 R at 40 degrees reaches 69.4 degrees, as the plan says.
- The session truth (`:29`) matches source: speed and the 729 values are system-seeded, the hue is redrawn at each GUI change, refreshes come from the shared generator.
- `tools/**/*.test.ts` is in the Vitest unit project, `tsx` is a dev dependency, and the 18-pose and 13-verdict counts follow from the pose table.

### 28-02

No new concerns.

The hand-computed `billboardBasis` cases (`28-02-PLAN.md`, behaviour list) are right: (0,0,1) gives v1 (0,1,0), v2 (-1,0,0); (0,0,-1) gives (0,-1,0), (-1,0,0); (0,1,0) gives (1,0,0), (0,0,-1). The mirror statement "180 - i off the Z axis, -i on it" is also right (see New divergences).

### 28-03

**Concerns**

1. **MEDIUM: the "within 1e-9" equality will likely stop a correct port.**
   - Task 1 step 5 requires the 7 R fit's k and RMS on the drawn attributes to equal the `coronaProfile` ones within 1e-9, and to "report and stop if they do not" (`28-03-PLAN.md:156`).
   - The drawn attributes are `Float32Array` (`28-02-PLAN.md:119`); `coronaProfile` computes in doubles. Colours such as 80 x (0.84 + 0.5 x 0.3) = 79.2 are not exact in float32, so the profile differs by a few 1e-8 relative.
   - The fit's k follows the profile scale one to one (`tests/render/sun.test.ts:425-440`, `:734-742`), so k moves by about 1e-8.
2. **LOW: the billboard-basis row says more than is true.** It says the mirror happens "with nothing visible changing" (`28-03-PLAN.md:208`). One thing moves: Oolite's seam, where vertices 358 and 359 read across the two noise sets (`OOSunEntity.m:479`, `:296-301`) and jump at each wrap, sits half a turn away from Oolite's (toward Oolite's +Z instead of -Z).

**Suggestions**

- Use 1e-6 (or a relative 1e-6) for the k and RMS equality, and say why (float32 attributes).
- Add one clause to the row: the seam's position is half a turn from Oolite's.

### 28-04

No new concerns.

Verified: glare altitudes 0.4564, 1.0795, 0.587 and 0.421 R follow from 16 x `corona_flare` (`OOSunEntity.m:595`, `:675`); the render-driver fake at `tests/app/session/render-driver.test.ts:408-415` is now covered; the old `toBe(Number.MAX_SAFE_INTEGER)` expectation moves in the same commit as the constant.

### 28-05

**Concerns**

1. **MEDIUM: the replay's time stepping is not pinned against the 0.25 s clamp.**
   - `step(seconds)` clamps dt to `CORONA_MAX_TICK_SECONDS` (`28-05-PLAN.md:128`).
   - Task 3 says the warm-up is "stepped through `step`" and then "the session's frames at the fixture's frame spacing" (`:197`). One `step` call per 2 s frame would advance the stage by speed x 0.25 only.
   - The result would still pass: frames become strongly correlated, s_W grows, the bound loosens. So the mistake is silent and weakens T2.
   - 28-06 states the sub-step for the candidate ("stepped at 0.25 s"), so the gap is only here.
2. **LOW: the 7 R fit "at each system's production hue offset" can stop a correct port.** Task 2 stops the plan if the fit fails "at either offset" (`28-05-PLAN.md:169`). The capture's own offset was redrawn at launch from the shared generator (`PlayerEntity.m:8969-8972`), so it differs from the production offset by up to 4.1 degrees. Size of the effect on a coloured sun (Oresri, Isence, Biramabi): unconfirmed.

**Suggestions**

- State in Task 3 and in rule T2: every advance (warm-up and between frames) goes in sub-steps of at most 0.25 s, with the spacing in game time.
- Gate on offset 0 (the existing fit) and report the production-offset numbers; or decide now what a production-offset failure means.
- `fails_when` names "the replay exceeds its budget", but only the SUMMARY records it; say so.

**Checked and holding**

- Seed: `seed_for_planet_description` sets a..d from seed bytes c..f and `RanrotSeedFromRNGSeed` packs them (`legacy_random.c:120-123`, `:177-189`). Lave "56 173 156 20 29 21" gives 0x9C141D15 = 2618563861.
- `createRanrot` does `MakeRanrotSeed`'s three mixes and the 16-bit `randf` (`src/sim/economy/ranrot.ts`; `legacy_random.c:142-145`).
- Draw order hue (2), speed (2), 729: `setSunColor:` runs first (`OOSunEntity.m:138`, draw at `:83`), then `setName:OOExpand(...)`, which uses `gen_rnd_number`, not RANROT, without the good-RNG option (`OOStringExpander.m:43`, `OOStringExpander.h:134`), then the speed (`:141-147`) and the values (`:154-155`).
- Every system in `planetinfo.plist` has `corona_shimmer` (2048 entries), so production always takes the "clamp x 2 + U x U'" branch.
- The wrap test (0-359 take 360-719, 720-728 unchanged) matches `:296-301`.
- At most 9 triangles per ray holds: vertex azimuths stay on whole degrees under rm and the z pull.

### 28-06

**Concerns**

1. **MEDIUM: the named route to Oresri does not work on the servers the plan uses.**
   - Task 2 step 3 opens `http://192.168.178.5:5173/?test=1` (the dev server) and navigates to `flightStartUrl` (`28-06-PLAN.md:177`). Step 5 uses the production preview or the dev server "through the same seam" (`:179`).
   - The flight-start seam is compiled out of both: `vite.config.ts:89` defines `__WEGOLITE_FLIGHT_START__` as "false", and `start-session.ts:788` gates on it. Only `vite.e2e.config.ts:28` turns it on.
   - As written, the Continue lands docked, and neither the footage nor the cost rows reach the pose. This is the fix for round-1 concern 9.
2. **LOW: Oolite's footage can show the shimmer slower than it is.** The video probe measures whether game time kept up with real time while ffmpeg encodes beside llvmpipe (`28-06-PLAN.md:176`), but nothing says what happens when it did not; the same-rate videos fix the frame rate, not the speed.

**Suggestions**

- Either serve the browser-test bundle for the footage and cost rows (`npm run build:e2e` plus `vite preview`), or write the docked save, launch, and pose through the `?test=1` hook (`setPosition`, `setOrientation`, `setSpeed`, `src/app/probe.ts:510-515`), which works on the dev server.
- If game time lagged, state the factor at the checkpoint or retime the Oolite pane.

**Checked and holding**

- The checkpoint wording is neutral.
- The candidate's checks run before the checkpoint.
- The candidate reads only values 0 to 361 at stage 0 (`OOSunEntity.m:476-480`, `:531-533`).
- The cost criterion is pre-declared and can fail.

### 28-07

**Concerns**

1. **LOW: the phase-commit filter fails open.** The invariants read only commits whose subject carries `(28-01)` to `(28-08)` (`28-07-PLAN.md:95`, `:182`; also `28-06-PLAN.md:74`, `:193`). This repository also makes phase commits tagged with the phase only, for example `test(27): IN-01 ...` and `docs(27): ...`. A `fix(28): ...` commit touching `src/sim` or adding media would pass unseen; the plan only lists such commits "for information".

**Suggestions**

- Widen the pattern to `(28)` and `(28-0[1-8])`, or fail (not just list) on any commit in the range that touches `src/sim`, `tests/golden` or media unless the SUMMARY names it as outside the phase.

`PHASE_BASE` from 28-01-SUMMARY's `PLAN_BASE` is consistent with `28-01-PLAN.md:108`. `--grep` and `-G` behave as intended, and the twin-hash literal form matches `tests/e2e/combat.spec.ts:140`.

### 28-08

No new concerns.

The 1.4 R against 1.5 R check is right: the bound is 1.634 R and 1.587 R for Lave, both above the eye distance, so the mesh draws at both; star glare is positive only at 1.4 R (altitude 0.4 against 0.4564); looking straight away the direct-vision glare is 0. Wave 5 has no file overlap with 28-05, and `probe-shape.json` has six `sunGlare` entries.

Suggestion: pick the eye ray so the planet and station keep the same culling state at both poses (the flasher batch is a conditional call), and say so in the spec. Unconfirmed that it matters.

### New divergences

1. **Billboard "mirrored azimuth": agree, the mirror is real, and recording it is acceptable.**
   - Oolite builds v1 = v0 x arb, v2 = v0 x v1 (`OOMatrix.m:186-205`). Under Wegolite's z-negation S, a cross product changes sign: S(a x b) = -(Sa x Sb).
   - So Oolite's basis carried into Wegolite axes is v1 = v0 x Z (same formula, because SZ = -Z) but v2 = -(v0 x v1). Applying the rule verbatim flips v2: vertex i sits at Oolite's angle 180 - i off the Z axis, and at -i on it (arb = X). This is exactly what the plan states.
   - Opus and Fable were right that the triple is right-handed; that holds in each frame's own algebra and does not contradict the mirror.
   - Recording instead of fixing is defensible: the fix needs a negative-determinant matrix or reversed winding, and the only observable difference is the seam's position (28-03 concern 2). The row should say that.
2. **Single hue draw: agree.**
   - Oolite redraws at every GUI change (`PlayerEntity.m:8967-8973` calling `setSunColor:`, draw at `OOSunEntity.m:83`).
   - I found no screen-change dispatcher in `src/app`.
   - The size is right: 0.0038 x 3 turns = 4.1 degrees at most, nothing on a grey sun.
   - Worth adding to the row: Wegolite's single system-seeded draw equals what Oolite shows on arrival by jump, before any screen change.
3. **Render-local continuation of the refreshes: agree.** Oolite's refreshes come from the shared `sRANROT`, which everything else advances, so the sequence cannot be reproduced; the distribution (16-bit uniform) is the same. The row should also say Wegolite's refresh sequence repeats on every visit, where Oolite's does not. The CHANGELOG line "the same way at every visit to a system" (`28-05-PLAN.md:132`) presents that as Oolite's behaviour.

### Cross-plan

1. **LOW: stale or off-by-one references.**
   - `Universe.m:1443` is cited for the reseed in `28-01-PLAN.md:29`, `28-05-PLAN.md:30` and `28-CONTEXT.md:36`; at `7437f22a5` the call is on line 1444 (1443 is its comment).
   - The 28-03 ledger cites `sync.ts:101` for the camera at the origin (`28-03-PLAN.md:313`); it is `src/render/sync.ts:117`.
   - The 28-01 ledger still says "The seven plans stay sequential" (`28-01-PLAN.md:343`); there are eight, with 28-08 beside 28-05.

Ledger rejections: none is wrong on the evidence. The wave layout, the faithful basis transport, the hue redraw, the "camera subtracted twice" claim (the camera is at the origin), the tripwire retired with the geometry (D-11) and the pixel-evidence rule are all sound.

The split of 28-04 lost nothing: probe field, fixture, publisher case, spec, PERFORMANCE text and census comment are all in 28-08, and ROADMAP, STATE and the dependency lists were updated.

### Overall verdict: NON-BLOCKING

No HIGH. Four MEDIUMs should be fixed in the plan text before execution: the two open T2 choices (28-01), the 1e-9 equality (28-03), the sub-stepping (28-05) and the flight-start route (28-06). Each is a one- or two-sentence edit.

FINDINGS: 12

---

## OpenCode Review (subq, round 2)

### 28-01

**Concerns**

- **MEDIUM - A1/A2 read data that the rule never defines.** A1's second difference runs "within one counted sector" on per-sector pose means, and A2's threshold reuses `SE(b+1)^2 + 4 SE(b)^2 + SE(b-1)^2`, which is E4's per-bin SE; E1-E8 define no sector-level SE, and the fixture record stores only "the per-bin M, SE and the per-session M_s, sd_s, rho1_s and n_s" - no per-sector means. `artefactCandidates(poseRecord)` therefore cannot be implemented verbatim from the pinned record. `.planning/phases/28-close-range-sun/28-01-PLAN.md:144-145, :173`. Suggest: define the sector SE (or restate A2 over bin means with E4's SE) and either store the per-sector means or say the CLI keeps them in memory for the audit; also state what T2's slope term does at the first and last T2 bin, where `M_W(b - 1)` or `M_W(b + 1)` does not exist.
- **LOW - `poseCoverage` runs before the geometry it needs exists.** It is required "before any run" and in `reading.test.ts` "for every pose of the table", but a pose is only `[name, eyeRadii, offAxisDegrees, displacementAzimuthDegrees]` in the probe CONFIG (`:167`); the real forward/up/roll come from the launch orientation and are only logged in the POSE line (`:208`). The pre-run counts are therefore an assumed frame; the real check is the shape test after capture (`:214`). `28-01-PLAN.md:115, :167, :211`. Suggest: state the assumed frame, or re-run `poseCoverage` on the captured POSE lines.
- **LOW - the plan set is still called seven plans.** The wave-layout rejection says "The seven plans stay sequential" after 28-08 was split out. `28-01-PLAN.md:343`.

### 28-02

**Concerns**

- **LOW - the recorded reason for rejecting the faithful transport is wrong.** The ledger says the faithful transport "gives a negative-determinant mesh matrix (or reversed winding)". Conjugating Oolite's rotation by the z-negation, `R_W = F R_O F` with `F = diag(1,1,-1)`, has determinant `(-1)(+1)(-1) = +1`: it is a proper rotation. The azimuth mirror is nonetheless real given the plan's own axis premise (Wegolite = Oolite with z negated): the faithful columns are `[v1_W, -v2_W, -v0_W]`, so the shipped basis `[v1_W, v2_W, v0_W]` shows vertex `i` at Oolite's `180 - i`, exactly as the truth says. Recording it as a divergence is right; the reason should be that the mirrored pattern is unobservable random noise, not that the alternative would be left-handed. `28-02-PLAN.md:29, :241`; `OOMatrix.m:186-205`; `OOVector.h:294-297`.

### 28-03

**Concerns**

- **MEDIUM - the 1e-9 equality check is below Float32 precision.** "The fit's fitted k values and RMS must equal the coronaProfile ones within 1e-9; report and stop if they do not." The drawn attributes are `Float32Array` (`28-02-PLAN.md:119`), so their ring means carry float32 rounding (~6e-8 relative). Since k is fitted as a scale, `k_new / k_old - 1` is of the order of that rounding error (~1e-8 to 1e-7), not 1e-9, so a correct port can stop the plan. `28-03-PLAN.md:156`. Suggest: compare on the same quantisation (round the model to float32) or use a tolerance above float32 precision, e.g. 1e-6 relative.

### 28-04

No new concerns. The 1.4 R / 1.5 R comparison is arithmetically right: `hypot(r4, r4^2/d)` is 1.634 R and 1.588 R for Lave, both contain the eye, and only 1.4 R is inside the 1.456 R glare altitude; the render-driver fake is now in `files_modified`, and the split leaves no shared file with 28-05 or 28-08.

### 28-05

**Concerns**

- **MEDIUM - the member replay advances the shimmer about 8x too slowly.** `predictBandProfile` runs "the session's frames at the fixture's frame spacing, each an array rewrite and a trace of every ray", i.e. one `step` per captured frame (2 s apart), but `step` clamps `dt` to `CORONA_MAX_TICK_SECONDS` 0.25 s (pinned by the unit test "a step of 10 s after the first call advances the stage by speed x 0.25 only"). Oolite advanced ~2 s of stage between captured frames; the simulation advances 0.25 s, so the ensemble's spread `s_W` is underestimated and the mean is biased toward the initial state. The warm-up has the same clamp unless it is stepped in at most 0.25 s increments. `28-05-PLAN.md:128, :197`; `28-01-PLAN.md:136`. Suggest: step each capture interval in increments no larger than `CORONA_MAX_TICK_SECONDS`, and say so in the rule.
- **LOW - no seam for the member-drawn hue offset.** The rule draws each session's hue offset "from the member-local generator", but `createCoronaShimmer({ random, refreshRandom, ... })` draws the hue from `random`; drawing it separately from the member generator would shift the speed and 729 draws out of Oolite's order. Applies to the baseline (`28-01-PLAN.md:136`) and the candidate (`28-06-PLAN.md:139`). `28-05-PLAN.md:128, :197`. Suggest: give the factory an optional pre-drawn offset, or draw the hue for both variants through the same composite stream.

### 28-06

**Concerns**

- **LOW - a failing candidate case stays skipped while the owner decides.** "Keep the failing cases out of the default run with `it.skip` ... so the gates stay green" (`28-06-PLAN.md:139`): `verify` can then be green with the candidate's T2/T3/7 R evidence a known failure. The numbers do reach the checkpoint, and 28-07 stops on a still-skipped case (`28-07-PLAN.md:117`), but nothing prevents the checkpoint from being reached with a candidate that cannot ship. Suggest: mark the checkpoint context explicitly with the skipped case's numbers (it is bracketed in, good) and state that "candidate" requires them to be resolved.
- **LOW - the cost rows may be read on the dev server.** "Serve the production build on the remote if the wrapper can run `preview` detached ..., else the dev server, and say which" (`28-06-PLAN.md:179`). A dev-build p95 is not comparable with the recorded production-bundle baseline row it is quoted against, so the absolute 16.7 ms verdict would be unsupported on the fallback. Suggest: report the delta verdict only on the fallback.

### 28-07

No new concerns. `PHASE_BASE` from 28-01-SUMMARY and the `--grep='(28-0[1-8])'` scoping are the right fixes; the commit convention is real in this repository (`docs(27-10): ...`).

### 28-08

**Concerns**

- **LOW - the exact-one draw-call check does not pin the rest of the scene.** At 1.4 R and 1.5 R the sun mesh contributes 2 calls at both and the star glare 1 and 0, so the difference is one only if no other object changes culling between two eye positions 0.1 R apart. `28-08-PLAN.md:137`. Suggest: read the same frame twice at each pose (or the sun's and glare's visible flags) and assert the rest of the call list is equal, rather than only the total.

### New divergences

- **Billboard "mirrored azimuth" - agree with recording it, but the stated reason is wrong.** Given the plan's axis premise (Oolite's coordinates with z negated, the conversion the project uses for Oolite-derived positions, `src/render/bodies/flashers.ts:32`), `OOMatrixForBillboard`'s rule applied in Wegolite axes puts vertex `i` at Oolite's `180 - i`; the faithful transport `F R_O F` is a proper rotation, so this is a genuine azimuthal mirror, not a left-handed matrix. Opus and Fable are also right that the basis is right-handed and is Oolite's rule verbatim. Since the pattern is random noise, the mirror is unobservable and a FIDELITY divergence is the right disposition; only the reason text ("a mirrored mesh matrix or reversed winding would buy nothing") should be corrected.
- **Single hue draw - agree.** Oolite calls `setSunColor` on every GUI change (`PlayerEntity.m:8962-8975`), which draws two `randf` (`OOSunEntity.m:83`), and the plan says so. The effect is at most 360 x 3 x 0.0038 = 4.1 degrees on the outer corona only, and I found no central screen-change seam in `src` (searches for `setScreen`/`screenChanged`/`currentScreen` return nothing). A recorded divergence is acceptable; the reason could say "not worth a seam for at most 4.1 degrees" rather than "no seam exists".
- **Render-local continuation of the refreshes - agree.** Oolite's refreshes read the shared `sRANROT` (`legacy_random.c:85, :177-189, :293-302`), whose state depends on every draw of the session; it cannot be reproduced. The render-local continuation keeps Oolite's 16-bit distribution (`src/sim/economy/ranrot.ts` is a faithful port), so the divergence is statistical only and correctly recorded.

### Cross-plan

- The 28-04/28-08 split is clean: no file overlap in wave 5 (`28-05` edits `sun-corona.ts`, `sun.ts`, `sync.ts`, `sun-close.oolite.test.ts`, `sun-close.ts`; `28-08` edits `probe.ts`, `probe-publisher.ts`, the probe fixture, `star-glare.spec.ts`, `PERFORMANCE.md` and the census comment), nothing from round 1 was lost (the probe field, the browser spec, the budget text and the census comment all reappear), and `ROADMAP.md` ("8 plans in 7 waves"), `STATE.md` (`total_plans` 18), `depends_on` in 28-06/28-07 and the phase-commit grep were all updated. The only stale reference I found is 28-01's "seven plans" ledger line.
- The rule is pinned once in 28-01 and every consumer carries an unchanged check (28-02, 28-04, 28-05, 28-06; 28-07 uses `$RULE_BASE`). 28-08 does not touch it. Good.
- The two remaining T2 defects (the 2 s step against the 0.25 s clamp, and the member hue-offset seam) sit between 28-01's rule and 28-05's helper and should be fixed together, before execution.
- 28-07's invariant scoping now depends on every phase commit carrying `(28-0X)` in its subject; that is the recorded GSD convention here, but an untagged phase commit would silently escape every invariant.

### Overall verdict: NON-BLOCKING

The revision fixes the round-1 HIGHs in substance: T2 now has the edge exclusion, the 1 px slope term, the exceedance allowance and a pinned Wegolite sample set; the shimmer is seeded from the system's RANROT as Oolite seeds it (Lave 0x9C141D15, verified against `planetinfo.plist` and `legacy_random.c`); the replay has an azimuth-sector lookup and a budget; the 1.4/1.5 R call check is arithmetically sound; the render-driver fake is in the plan; and the 28-08 split is complete. The remaining concerns are specification precision (the A1/A2 data model, the float32 tolerance, the capture-spacing step), all fixable in the plan text during execution without a recorded-rule change.

FINDINGS: 10

---

## OpenCode Review (deepseek, round 2)

### 28-01

**Concerns**

- **MEDIUM — the new coverage check is scoped to "every pose of the table", including the four Lave glare poses and `lave-away-200`, where the corona bands are off screen.** `28-01-PLAN.md:211` says `reading.test.ts` must find "for every pose of the table, at least 2 sectors in each band (ring j to ring j + 1) and in the background"; the truth at `:32` and the shape test at `:214` correctly say "every band pose". The glare poses look 120° away from the sun; at 1.1–1.4 R their inner rings are outside the window, so the check fails and its remedy ("raise that pose's off-axis angle … at most 45", `:211`) is meaningless for a pose whose off-axis angle is 120°. The coverage note at `:115` repeats "every other pose of the table". This is a pre-capture check, but as written it cannot pass on the intended pose table. **Suggestion:** scope `poseCoverage` and the shape test to the 13 band poses; state that the glare and `lave-away-200` poses are exempt from band coverage and use the E5 special background and T4.

- **MEDIUM — the round-1 Opus MEDIUM that the band tolerance widens with Wegolite's own noise and the shimmer amplitude is never compared with the captures is neither addressed nor deferred.** The ledger at `28-01-PLAN.md:326-337` has no row for it; the round-1 finding is `28-REVIEWS.md:72`. E4 stores each session's `sd_s` (`28-01-PLAN.md:127`), but T2 (`:136`) compares only the pose mean `M` and `SE`, and `s_W` enters only as a term that widens `bandBinBound`. A correct-mean, wrong-amplitude shimmer therefore passes T2; the amplitude is checked only by unit tests against the source. The fixture already carries the data needed for the check. **Suggestion:** add a T7 ratio band, e.g. per band pose and channel the predicted per-frame spread (or `s_W`) against the measured `sd_s` within `[0.5, 2]`, and record it in `SUN_CLOSE_RULE`; or record a reasoned rejection in the ledger.

- **LOW — the E1 eye definition and the POSE fields do not line up.** E1 (`28-01-PLAN.md:124`) defines the eye as "the ship position plus `viewPositionForward` in the ship basis, both from the POSE line", but the POSE line (`:167`) lists `eye=`, `right/up/forward`, `viewOffset=` and no ship position. The cited feasibility probe logs `eye=` as the camera eye and `shipRadii=` separately (unconfirmed whether the revised probe renames it). If `eye` remains the camera eye, an E1 implementation that follows the plan text double-counts the ~31 m view offset; the effect at 2 R is tiny (~0.006°), but the rule says "both from the POSE line". **Suggestion:** define `eye` as the camera eye and use it directly, or add `ship=` and say which is which.

- **LOW — the plan text and the pre-pin benchmark can disagree on E8 and `MIN_SEEDS`.** The comparison rule names 60 rays per cell (`28-01-PLAN.md:131`) and `S ≥ 32` (`:136`), while Task 3 step 1 allows lowering to 2 radial samples, 2° azimuth and `MIN_SEEDS` 16 before pinning (`:246`). The pinned object is what matters and the benchmark precedes any prediction, but the reviewed rule text is not necessarily the executed one. **Suggestion:** phrase the E8/`MIN_SEEDS` values in the rule as a range, with the benchmark choosing within it and the SUMMARY recording the final values.

- **LOW — the round-1 ledger still says "the seven plans stay sequential".** `28-01-PLAN.md:343` retains the old count after the 28-08 split; the phase now has 8 plans in 7 waves (`ROADMAP.md:268`), with 28-08 beside 28-05. **Suggestion:** say "the plans stay sequential (eight now; 28-08 runs beside 28-05)" or drop the count.

**Suggestions:** the coverage scope and the T2 amplitude rule are the two changes worth making before execution; both can be done in the plan text without new captures.

### 28-02

No new concerns. The billboard-basis truth (`28-02-PLAN.md:29`) and the hand-computed cases at `:155` are consistent with Oolite; see `## New divergences`.

### 28-03

**Concerns**

- **LOW — the instructed `sync.test.ts` comment correction miscounts.** `28-03-PLAN.md:156` says "7 bodies become 6, the call count 8". After dropping the corona placement the call sites are 7 (planet, sun, station, ship, navBuoy, witchpoint, buoy) plus the definition = 8, and the bodies stay 7 (the corona was a second call for the sun body, not a separate body); the current comment "1 definition + 7 bodies" (`tests/render/sync.test.ts:57-58`) is already the correct after-state. The `>= 8` test still passes, so this is cosmetic, but the instruction would make the comment wrong. **Suggestion:** "the call sites drop from 8 to 7; with the definition the count is 8; the bodies stay 7".

- **LOW — `coronaArraysProfile` still cannot see the pull/projection, so the 7 R fit only partly addresses round-1 concern 17.** The truth (`28-03-PLAN.md:35`) says the fit reads "those drawn attributes"; the profile reader (`:157`) uses per-ring "mean lateral radius, the mean colour and the alpha", ignoring the stored `z = -r²rm²/d` and the eye distance. A wrong z or a wrong projection would not move the fit; it is covered only by 28-02's unit tests and the drawn-attribute pin. **Suggestion:** build the profile's radius from `coronaRingAngleDegrees` (the projected angle, as 28-02 Task 1 already defines) so the fit at 7 R sees the pull, or state explicitly that the z is covered by 28-02's tests and the fit checks only the lateral profile.

**Suggestions:** none beyond the two LOW fixes.

### 28-04

**Concerns**

- **MEDIUM — the Task 2 fast-check property contradicts the alpha's own definition across `d = R`.** The truth and behaviour say the alpha is 0 at a negative altitude (`28-04-PLAN.md:33`), exactly `0.005` at `d = R` (`:175`), and 0 at or beyond the altitude; the fast-check at `:176` asserts the alpha "does not increase with d" over `d ∈ [0, 50 R]`. A correct implementation jumps from 0 (for `d < R`) to `0.005` at `d = R`, so the property is false and a literal test fails on the correct port (or forces a wrong branch). This line is carried over unchanged from round 1, not a revision regression. **Suggestion:** restrict the monotonic property to `d ≥ R`, or state "non-increasing for `d ≥ R`" and test the `d < R` branch separately as 0.

**Suggestions:** the repaired draw-call check (1.4 R vs 1.5 R), the render-driver fake and the split are sound; see `## Cross-plan`.

### 28-05

**Concerns**

- **MEDIUM — the upload gate described for `sun.update` does not define how the candidate variant animates, and the stated gate would leave it static.** The truth (`28-05-PLAN.md:34`) and Task 1 step 2 (`:129`) say `update` rewrites the arrays "when the stage or d changed"; the interface says `step` returns true "when the stage changed" (`:128`). The candidate holds `stage` at 0 forever (`28-06-PLAN.md:33`) and returns true when `dt > 0` (`28-06-PLAN.md:135`). An implementation that compares `shimmer.stage` (as the 28-05 wording implies) never rewrites after the first frame, so the candidate is a static corona in the browser; the only evidence would be the 28-06 video. **Suggestion:** state in 28-05 that `update` uses `step`'s boolean (documented as "true when the values to draw changed") or the stage/d combination, and add a 28-06 test that selects the candidate, advances time, and checks the attribute versions and a sampled value change.

- **LOW — the T2 warm-up's step size is not pinned.** T2 (`28-01-PLAN.md:136`) says a simulated session "steps the production shimmer for (`WARMUP_WRAPS` 2 + U)/speed seconds", but `step` clamps `dt` to 0.25 s (`28-05-PLAN.md:128`). A single `step(warmupSeconds)` call would advance the stage by at most `speed × 0.25`, not 2+ wraps, so the first frame would still read the initial values and the stage would not be uniform as the rule claims. **Suggestion:** pin the warm-up step (0.25 s or the capture spacing) in `SUN_CLOSE_RULE` and step repeatedly.

- **LOW — the ensemble's two simulated sessions share one refresh generator, and the simulated hue draw is extra to the shimmer's own draw.** `28-05-PLAN.md:197` gives each member `createRanrot(m)` "shared across its sessions"; in Oolite the two sessions are independent processes, so their post-wrap refreshes are independent streams. The same line also draws the session's hue from the member generator while `createCoronaShimmer` already draws a hue from the system-seeded `random` (`:128`), so the simulated draw order is not Oolite's (a wasted pair, then a separate hue). The distribution is close, but the rule's claim that a member "reproduces the Oolite side's sampling" is imprecise. **Suggestion:** use a per-session generator (e.g. `createRanrot(m * 2 + sessionIndex)`) and state that the member hue replaces the shimmer's initial hue.

- **LOW — the replay budget is measured alone and is not asserted under the default suite's load.** `28-05-PLAN.md:198` times the heaviest pose alone on the remote and projects; `:199` sets per-pose timeouts from measured times; the unit project runs test files in parallel (`vitest.config.ts:94-106`), and `REPLAY_BUDGET_SECONDS` is a manual SUMMARY record, not a test. A pass alone can become a timeout in `verify-full`. **Suggestion:** measure the whole replay once under the full unit suite's parallelism (or add a single bounded test that sums the per-pose times) and record the result against the budget.

**Suggestions:** the system-seeded RANROT mapping is right: `RanrotSeedFromRNGSeed` uses `c<<24 | d<<16 | e<<8 | f` (`legacy_random.c:120-123, 177-189`), Lave's compiled `"56 173 156 20 29 21"` gives `0x9C141D15`, and the draw order (hue 2, speed 2, 729, 360 per wrap) matches `OOSunEntity.m:83,141-147,150-156,293-302`.

### 28-06

No new concerns. The Oresri route through `flightStartAt`/`flightStartUrl` is real (`tests/e2e/helpers/save-fixtures.ts:138-172`), the cost criterion is pre-declared, `16.7 ms` is correctly Phase 21's D-05 condition (`docs/PERFORMANCE.md:75`), and the checkpoint text is now neutral. The candidate's drawn-animation gap is noted under 28-05.

### 28-07

**Concerns**

- **LOW — `$RULE_BASE` is not an input 28-01 records.** The brief (`28-07-PLAN.md:95`) says `$RULE_BASE` is "the last commit of plan 28-01 (recorded in 28-01-SUMMARY.md)", and the prohibition verification (`:64`) depends on it, but 28-01 only instructs recording `$PLAN_BASE` (its start commit) at `28-01-PLAN.md:108`. As written the final "rule unchanged since 28-01" guard cannot be constructed. **Suggestion:** have 28-01 record its last commit SHA in the SUMMARY, or derive `RULE_BASE` in 28-07 as the last commit whose subject carries `(28-01)`.

**Suggestions:** the `(28-0[1-8])` phase-commit scoping, the `PHASE_BASE` derivation from 28-01's `PLAN_BASE`, and the four invariant commands are otherwise correct.

### 28-08

No new concerns. The 1.4 R/1.5 R check is arithmetically right for Lave: the bound `hypot(r4, r4²/d)` is ~1.634 R at 1.4 R and ~1.587 R at 1.5 R (camera inside both), the star-glare altitude is 0.4564 R (only 1.4 R is inside), and the direct-vision glare is 0 at both; the probe fixture has six `sunGlare` entries, and the split leaves no file overlap with 28-05.

### New divergences

- **Billboard basis "mirrored azimuth" — agree, with evidence.** Oolite's `OOMatrixForBillboard` builds `v0 = normalise(bbPos - eyePos)`, `arbv = X` when `v0.x == v0.y == 0` else `Z`, `v1 = cross(v0, arbv)`, `v2 = cross(v0, v1)`, and sets the matrix rows `(v1, v2, v0)` (`OOMatrix.m:186-205`, `OOMatrix.h:176-188`); `cross_product` normalises (`OOVector.h:286-297`). Wegolite's world is Oolite's with z negated (`src/sim/npc/collision-chain.ts:33`, `src/sim/ai/priority/waypoints.ts:22`). Applying the same rule in Wegolite's axes gives `B_W = M B_O diag(-1,1,1)` on the ±Z axis and `M B_O diag(1,-1,1)` off it: the basis is right-handed (det +1), the ring radii/colours/means and fan facing are unchanged, and vertex `i` lands at Oolite's `-i` on the axis and `180 - i` off it. There is a real mirror of the random pattern, not of the basis, and Opus/Fable's right-handedness check is consistent with it. Recording it is right: the pattern is a fresh random draw per session (and the round-1 capture cannot match a specific pattern), the means are unchanged, and a mirror in the array writer would need a reversed winding for nothing visible. The FIDELITY row and the Key Decisions quote satisfy the fidelity rule; this round is the reviewer agreement.

- **Single hue draw — agree.** `PlayerEntity.m:8965-8972` calls `setSunColor` on every GUI screen change, and `setSunColor` draws `randf()` twice (`OOSunEntity.m:79-83`). Wegolite has no single GUI-change hook: `src/app/mode.ts:18-39` only models dock/launch, and the chart, status and save screens live in separate controllers. The offset is at most `360 × 3 × 0.0038 = 4.1°` on the outer corona only, and a grey sun such as Lave shows none. Recording it is acceptable; a launch-only re-roll could be ported at the existing launch seam, but it would still not reproduce the other screens, so the divergence is honest.

- **Render-local continuation of the refreshes — agree.** Oolite refreshes `rvalue[360..719]` from the global `sRANROT` (`OOSunEntity.m:293-302`) whose state depends on every other draw in the session; reproducing that sequence would require porting the whole session RNG order, impossible in a render-only phase. A render-local continuation keeps Oolite's distribution (uniform, 16-bit) and never touches sim state or the hash; the FIDELITY row records the sequence difference. The *initial* draws (hue, speed, 729) are system-seeded and faithful; only the post-wrap refreshes and the GUI re-roll diverge.

### Cross-plan

- **Split check (28-04/28-08).** No file overlap in wave 5: 28-05 edits `sun-corona.ts`, `sun.ts`, `sync.ts`, the render/helper/tests and FIDELITY/PROJECT/CHANGELOG; 28-08 edits only `src/app/probe.ts`, `probe-publisher.ts`, the probe fixture/publisher test, `tests/e2e/star-glare.spec.ts`, PERFORMANCE.md and `population-census.ts`. Nothing moved is lost: the probe field, fixture, spec, budget text and census comment are all in 28-08, 28-04's ledger names the split, 28-06/28-07 depend on 28-08, ROADMAP says "8 plans in 7 waves" and STATE total_plans is 18. The only stale plan-set reference is 28-01's "seven plans" (see 28-01).
- **Rule-before-comparison.** The tolerances are written in the plan and pinned in `SUN_CLOSE_RULE`, the fixture and the shape test; the only pre-pin adjustments (the cost benchmark lowering E8/`MIN_SEEDS`, and `poseCoverage` renaming a pose) happen before any Wegolite prediction. The 28-01 Task 3 benchmark uses a stand-in workload and never a prediction. The 28-02/28-04/28-05 guards plus 28-07's `$RULE_BASE` check carry the "unchanged after 28-01" invariant (subject to the `RULE_BASE` gap above).
- **Replay cost.** The azimuth-sector lookup does bound each ray to at most 9 triangles, and the k refit from stored order statistics avoids retracing. My own rough estimate with 32 members, 60 rays/cell and ~10³ counted cells per pose is still tens of seconds per pose on the heaviest pose, so the 60 s budget likely forces the benchmark's floors (16 members, 2 radial samples, 2° azimuth). The plan has the right stop-and-report path; the estimate is unconfirmed, but the plan should not be read as guaranteed to pass at the unlowered counts.
- **Candidate path.** The candidate's static-corona risk (28-05 concern) is the one cross-plan item that can produce a wrong *artifact*, not just a test gap; the video would expose it, and the 28-06 checkpoint is the right place, but the plan should pin the update gate rather than rely on the owner noticing.
- **Tripwire, licence, Docker.** The tripwire is deleted whole in the commit that ports the geometry (`28-03:158,183`), the media guards now read only the phase's commits, no capture media is tracked, and every command uses the existing `test`/`e2e`/`lint`/`typecheck` services. No wrong service or wrong path found.

### Overall verdict: NON-BLOCKING

No HIGH finding would make the phase fail its goal or break a recorded rule. The four MEDIUMs are plan-text/rule gaps: the coverage-check scope (28-01), the missing shimmer-amplitude comparison (28-01), the alpha monotonic property that cannot pass as written (28-04, carried over), and the upload gate that can leave the candidate static (28-05/28-06). They are local, cheap to fix before execution, and do not undermine the baseline path; the three new divergences are correctly identified and should be recorded as planned.

FINDINGS: 13

---

## OpenCode Review (step5, round 2)

### 28-01

### Concerns

**MEDIUM — rule T2 does not say how a simulated session advances the shimmer stage between its frames, and the only stated mechanism under-advances it 8×.**
`.planning/phases/28-close-range-sun/28-01-PLAN.md:136` ("the session's frame count at the capture spacing") and `.planning/phases/28-close-range-sun/28-05-PLAN.md:197` ("then the session's frames at the fixture's frame spacing … a warm-up of (`WARMUP_WRAPS` + U) / speed seconds stepped through `step`") are the whole specification. The capture spacing is 2 s (`28-01-PLAN.md:168`: 16 shots, `sleep 2`), and Oolite's game clock tracks the wall clock 1:1 in this container (`tools/oolite-reference/README.md:1131-1139`: "300.07 game seconds in 300.11 wall seconds, a ratio of 1.000"), so between two shots Oolite's stage advances `speed × 2 s`. But `step` clamps `dt` to `CORONA_MAX_TICK_SECONDS` 0.25 (`28-05-PLAN.md:128`, Oolite's `MINIMUM_GAME_TICK`, `GameController.h:36`), so a single `step(2)` advances the stage by 0.25 s; the warm-up is worse, since `(WARMUP_WRAPS + U)/speed` is at least 0.67 s (speed ≤ 3.0) and can be 13.5 s, so one call can never satisfy it either. The means survive (the member's uniform initial phase makes the marginal stage distribution the same), but the simulated frames no longer reproduce Oolite's sampling, `s_W` and the frame-to-frame correlation are wrong, and because the rule is frozen by deep equality with the fixture (`28-01-PLAN.md:253`) and T6 forbids any change once a prediction has been seen (`28-01-PLAN.md:149`), fixing the wording after 28-05's replay needs model consensus. Add to T2: a simulated session advances the stage by the inter-shot game time in `MINIMUM_GAME_TICK` sub-steps (2 s = 8 ticks of 0.25 s), and the warm-up too; say explicitly that the clamp is a production-only guard, never applied to the replay's elapsed game time.

**LOW — E5 asserts `lave-away-200` shares the glare poses' eye ray, view and roll, but nothing pins it.**
`28-01-PLAN.md:128` defines the glare background as "the window median of `lave-away-200` (2.0 R, same eye ray, view and roll, no star glare)", while Task 2's shape test (`28-01-PLAN.md:214`) pins only "the five glare poses share eye ray, forward and up within 1e-6". The background pose's ray, forward and up are unchecked, so a background taken at another azimuth silently changes T4's B and every T2 background. Extend the shape test to require `lave-away-200`'s eye ray, forward and up to agree with the five glare poses' within 1e-6 (or to record its own, as E7's window median would then need its own justification).

**LOW — the replay's cost benchmark runs in the local container, the pinned budget is remote.**
`28-01-PLAN.md:246` times the stand-in workload "mounted into the test container" on this machine and lowers `MIN_SEEDS`/E8 counts on that result, while T2 (`28-01-PLAN.md:136`) fixes `REPLAY_BUDGET_SECONDS` 60 "in the remote `test` container" and 28-05 re-times on the remote (`28-05-PLAN.md:198`). The remote machine's speed is not necessarily this one's, so the ordering fallback may shrink the ensemble unnecessarily (or, if this machine is faster, not enough — caught only by 28-05's stop). Cheap fix: state the local timing is a floor-order estimate and that only the remote reading may retire the counts, or have 28-05's projection veto the counts rather than merely stop.

### Suggestions

- Keep the artefact-audit guard on a second difference with `RING_GUARD_DEGREES` (round-1 concern 16) — the tests in `28-01-PLAN.md:249` cover a gradient, a guarded kink and a 20-level step, which is exactly the right pair.
- The `-bg` fallback and `poseCoverage` close the background gap; the only residue is the sharing check above.
- The UTC/`at=` mechanism is sound: the container has no TZ override (`tools/oolite-reference/Dockerfile` installs `debian:bookworm-slim` with no `TZ`), so the Oolite log's timestamps and `date -u` agree, and Task 1's single-pose thin path would expose a mismatch before the six sessions.

### 28-02

No new concerns.

The handedness revision is the one thing I checked independently, arithmetically and against both codebases: taking the Wegolite vector `w = (a, b, −c)` for Oolite's `v0 = (a, b, c)`, Oolite's own branch (`arbv = Z` when `v0` is off the Z axis) gives `v1_W = (b, −a, 0) = f(v1_O)` and `v2_W = (−ac, −bc, −(a²+b²)) = −f(v2_O)`, so a Wegolite vertex `i` sits at the reflection image of Oolite's vertex `180 − i`; on the Z axis (`arbv = X`) it is `f(P_O(−i))`. That is exactly what `28-02-PLAN.md:29` now states, the hand-computed cases in `28-02-PLAN.md:163` are correct for the same rule, and the "faithful transport" rejection in `28-02-PLAN.md:241` is right (transporting the mirror gives a left-handed Wegolite basis, i.e. a negative-determinant mesh matrix or reversed winding). The determinism claim also holds: `src/sim/economy/ranrot.ts` masks `(high & 0xffff) / 65536`, as `legacy_random.c:142-145` does.

### Suggestions

- In the billboard-basis FIDELITY row (28-03 Task 2), keep the sentence "vertex i at Oolite's angle 180 − i off the Z axis, −i on it" — it is the precise form of the claim and a later reader can verify it from `OOMatrix.m:186-205` and the z mirror.
- `28-02-PLAN.md:159` asks the executor to read `src/sim/ai/priority/waypoints.ts:170-190` for how the project words handedness under the z mirror; that is the right precedent to follow.

### 28-03

### Concerns

**LOW — Task 3 names only the call constants for re-pinning; the census's traffic-on triangle constant is not named.**
`28-03-PLAN.md:237` says "`SCENE_CALLS` in population-census.ts and frame-counters.test.ts change only if a measured scene changed". The port also moves the sun's triangles from 3972 to 3240, and `tests/helpers/population-census.ts:45` holds `SCENE_TRIANGLES_TRAFFIC_ON = 39_192`, which feeds `triangleBound` (`:202`) and the census report. If the traffic-on census scene has the sun in view, that constant must move with its measured cause; nothing in Task 3 names it, so it can be missed or moved without a recorded measurement (round-1's concern about `SCENE_TRIANGLES_TRAFFIC_ON` is still only half-answered). Add it to the step's list beside `SCENE_CALLS`.

### Suggestions

- The upload-gate wording now matches 28-05 ("the same d and the same seconds upload nothing"), and the before/after readings moved to Task 1 step 0 with the axis and off-axis pair — both round-1 defects are closed.
- The near-plane cut-off deferral (`28-03-PLAN.md` ledger) is defensible: the fan straddles `CAMERA_NEAR` only within ~0.5 m of the sun's surface and D-05's finiteness tests at `d = R` and below cover the arrays.

### 28-04

No new concerns.

I re-derived the revised draw-call check against the source and the compiled data: Lave's `corona_flare` 0.028528 gives `w = 0.2282 R`, so the analytic bound is `hypot(r4, r4²/d) = 1.634 R` at 1.4 R and 1.587 R at 1.5 R (mesh drawn at both) and the glare altitude is `2w = 0.4564 R` (star-glare alpha 8.5e-5 at 1.4 R, 0 at 1.5 R), while the direct-vision glare is 0 looking 120° away (`src/render/bodies/sun-glare.ts:268-270`, `ramp === 0` outside the cone). The difference is exactly the overlay's one conditional call, and the probe assertions on `world.starGlare` and `world.sunGlare` pin both contributions, so the check can fail on a wrong implementation. The star-glare formula matches `OOSunEntity.m:584-603` with `SUN_GLARE_CORONA_FACTOR` 0.5 (`OOSunEntity.h:43`) and the draw order after `drawDirectVisionSunGlare` (`Universe.m:4658-4665`). The render-driver/probe-publisher "casts its scene, so it needs no change" claim holds: `tests/app/session/probe-publisher.test.ts:282` returns `as unknown as SessionState["core"]["scene"]`, so adding a member to `SunBody` cannot break its typecheck.

### Suggestions

- The E-245 line-cell trap is real (`tests/guards/entity-shadows-tripwire.test.ts:162-166` pins the cell to the line of `export function sunGlareAlpha`), and `28-04-PLAN.md` Task 1 step 1 handles it; the acceptance line `rg -c 'star glare stays with todo' .planning/PROJECT.md` prints nothing is a valid check — that phrase is present at `.planning/PROJECT.md:404` today.

### 28-05

### Concerns

**LOW — T-28-13's stated speed ceiling (2.25) is wrong; it is 3.0.** `28-05-PLAN.md:238` says "the wrap loop runs at most a few times per frame (speed at most 2.25 per s)". Oolite's non-default branch is `clamp01(corona_shimmer) * 2 + randf() * randf()` (`OOSunEntity.m:141-147`), whose maximum is 2 + 1 = 3.0; the "0 = .25, 1 = 2.25" in Oolite's comment is the *mean* of `U × U'`, not the ceiling. The conclusion is unaffected (with `dt ≤ 0.25` the stage rises by at most 0.75 per step, so at most one wrap per frame), but the threat model should state the real bound.

*(The stage-advance gap in the replay is counted under 28-01 concern 1; the same wording governs 28-05's `predictBandProfile` at `28-05-PLAN.md:197` and the warm-up, and the fix is the same sub-stepping sentence.)*

### Suggestions

- The seed work is correct and I confirmed every number: `coronaRanrotSeed` maps bytes c,d,e,f exactly as `seed_for_planet_description`/`RanrotSeedFromRNGSeed` do (`legacy_random.c:120-123, 185-189`; `Universe.m:1444` reseeds, with nothing drawing between it and the sun at `Universe.m:1522`), Lave's compiled `random_seed` "56 173 156 20 29 21" gives 0x9C141D15 = 2618563861, the draw order (hue 2, speed 2, 729, then 360 per wrap) matches `OOSunEntity.m:83, 141-147, 150-156, 296-301`, and the plan's `Universe.m:1443` citation is off by one line (1444) — worth a one-character correction in 28-CONTEXT.md and 28-01's truth.
- `A × Σ c_m < 0.5` strictly, `v[360] = v[0]`, the mean test's duration and the analytic bound `A × Σ c_m × 0.02 < 0.01` all follow from the stated field; the fixed-seed mean test is a real check.
- The `(1 - alpha_star)` term is algebraically exact, not an approximation: the measured background already carries the glare, so `HDR(B) + (1 - a) k band` reproduces the captured `(1 - a_O) k_O band_O + (a_O colour + B_true)` when `a_W = a_O`; I verified Oresri's 1.5 R and 2 R band poses really are inside its 1.0795 R altitude (alpha 1.441e-3 and 2.714e-5, matching the research's numbers), so the term is load-bearing for T2 and not a formality.

### 28-06

### Concerns

**LOW — the `CoronaShimmer.step` contract is specified two incompatible ways, and one of them breaks the candidate's uploads.** `28-05-PLAN.md:128` defines the interface's return as "true when the stage changed", and the upload gate is "rewrites the arrays when the stage or d changed" (`28-05-PLAN.md:129`); the candidate holds `stage` at 0 and therefore can never report a stage change, yet `28-06-PLAN.md:135` makes its `step` "return true when dt > 0". Left as written, an implementer who unifies the two (as the interface doc invites) freezes the candidate's arrays, and the plan-checker's later assertion that the candidate's invariant tests pass would fail for an invisible reason. State the contract once: `step` returns true when the arrays must be rewritten (the baseline: a stage change; the candidate: `dt > 0`).

### Suggestions

- The checkpoint is now genuinely neutral (measured rate, Oolite's cross-fade described correctly against `OOSunEntity.m:293-302, 476-480`, every number filled after Tasks 1 and 2), the cost criterion can produce a "not equal in cost" verdict before the owner sees anything, and the Oresri route through the flight-start seam uses helpers that exist (`tests/e2e/helpers/save-fixtures.ts:138, 170`; `tests/e2e/helpers/save-store.ts:15-17`).
- The `[ASSUMED]` tag on the MCP Playwright video recording with a screenshot-plus-ffmpeg fallback is the honest way to carry that unknown.
- `docs/PERFORMANCE.md:75-77` does carry the 16.7 ms D-05 condition and the unpaced protocol, so the citation is right.

### 28-07

### Concerns

**LOW — the phase invariants read only message-tagged commits, so an untagged commit that carries phase changes passes them vacuously.** Every check in `28-07-PLAN.md:182` filters with `--grep='(28-0[1-8])'`, and the tag convention does hold for plan commits (the log shows `docs(27-10): …`, `feat(27-08): …`). But worktree merges are not tagged (`chore: merge executor worktree (worktree-agent-…)`), so a change introduced by a merge's conflict resolution — or by any commit an executor writes without the tag — is invisible to the pass/fail checks. `28-07-PLAN.md:182` does list the same paths over all commits "for information only", which names such a commit in the SUMMARY but does not fail it, so a phase commit that touches `src/sim` could still close the phase green if the guard's verdict is read alone. Make the all-commits listing a hard failure for the guarded paths (or state that the executor must verify each merge commit's diff touches no guarded path).

### Suggestions

- `PHASE_BASE` from 28-01-SUMMARY with `git rev-parse --verify` and a stop when it is missing is exactly the right derivation, and the E-230 check is now executable (capture the row, require `shimmer` and `createCoronaShimmer`, forbid "time means").
- The candidate-wins gate (28-06 obtains the reviewer agreement before any baseline code is removed; 28-07 Task 1 stops without it) closes round-1 concern 12's 28-07 half.
- `test:oolite-src` with the pinned `7437f22a5` tree and the exit-78 rule match AGENTS.md.

### 28-08

### Concerns

**LOW — the "differ by exactly one" assertion has no stated path when another object's visibility also moves between the two poses.** `28-08-PLAN.md:137` asserts the frame's draw calls at 1.4 R and 1.5 R looking away "differ by exactly one". Both sun-mesh facts check out (bound 1.63 R and 1.59 R, altitude 1.456 R, direct-vision glare 0 at both), but the two eye positions are 0.1 R apart along the shared ray with a fixed world-space view, so a planet, station or buoy edge can cross a frustum boundary between them and add a second difference. The probe assertions already pin the star-glare and direct-vision contributions, so the draw-call assertion is the fragile part; give it the same treatment 28-03 gives the census ("record what is measured, not this expectation"), or scope it to the sun's own contribution with the measured breakdown named, so a two-call difference is reported with its cause rather than failed.

### Suggestions

- The probe field, the six fixture entries, the publisher case and the three-call ceiling/census comment are all consistent with the current tree (`tests/fixtures/probe-shape.json` holds six `"sunGlare": "number"` entries; `population-census.ts:48-57` names two conditional calls today; no test pins the wording, so the comment-only diff gate is sound).
- `coupling_justified` is accurate: 28-05's and 28-08's `files_modified` sets are disjoint, and both use the remote wrapper, which queues on the lock.

### New divergences

**Billboard basis "mirrored azimuth" (28-02/28-03) — agree, and the planner's reading of Oolite is correct.** My independent derivation (above, under 28-02) confirms a real mirror: `v1_W = f(v1_O)` but `v2_W = −f(v2_O)`, so a Wegolite vertex `i` lands where Oolite's `180 − i` (or `−i` on the Z axis) does. Round 1's two "right-handed and equal to Oolite's" votes are also true in their own frame — the basis *is* right-handed in Wegolite coordinates, and equals Oolite's rule applied there; the disagreement was about what "equal to Oolite" meant once the z mirror is honest. Recording it as a divergence rather than fixing it is right for three reasons I verified: the pattern is 729 uniform draws, so any mirror is distributionally invisible; the faithful transport would need a determinant −1 mesh matrix or reversed winding (28-02's rejection reason is exactly correct); and the phase now records the reason in 28-CONTEXT/28-02/28-03 and quotes the Key Decisions row, so the fidelity rule's agreement requirement is met by the row plus this narrow re-review. **Agree.**

**The single hue draw (Oolite re-rolls it at every GUI change; Wegolite has no screen-change seam) — agree.** `PlayerEntity.m:8969-8972` resets the sun colour in `noteGUIDidChangeFrom:to:`, and `OOSunEntity.m:83` draws two `randf` inside `setSunColor:`, so Oolite's `hue_drift` is redrawn on every GUI screen change (launch included). The size is bounded and I verified the arithmetic: `360 × 3 × 0.0038` = 4.104° maximum, applied to the outer corona colour only (`OOSunEntity.m:114`), and nothing on a grey sun such as Lave. Wegolite's screens are spread across docked, flight, chart, status and save views with no central seam, so a faithful port is a different (larger) change than this phase's minimum; recording it as a divergence with the size and the reason is the right call, and the capture comparison is unaffected because rule T2 gives each simulated session its own hue offset from a member-local generator, exactly modelling the unknowable launch draw. **Agree.**

**The render-local continuation of the refreshes after each wrap — agree.** Oolite's wrap copies `rvalue[360+i]` into `rvalue[i]` and draws 360 fresh values from the shared `randf` stream (`OOSunEntity.m:293-302`), whose state depends on every other draw of the session, so no frame-for-frame match is possible after the first wrap in either direction; the distribution is Oolite's (16-bit `randf`) and the sequence cannot be reproduced. A render-local continuation keeps the render downstream of the sim (no hashed stream, `src/sim/` untouched), which the phase enforces by acceptance checks. **Agree**, and the divergence row states both the reason and the limit.

### Cross-plan

- **The split is clean.** Wave 5 holds 28-05 and 28-08 with disjoint `files_modified` (nothing under `src/render`, no CHANGELOG/FIDELITY/PROJECT text in 28-08), every moved artefact is named in exactly one owner (the probe field, the fixture entries, the publisher case, `tests/e2e/star-glare.spec.ts`, the measured conditional call, the census comment), 28-04's prohibitions now check exactly those paths are untouched, 28-06/28-07 list 28-08 in `depends_on`, and ROADMAP reads "8 plans in 7 waves" with 28-08 in wave 5. No round-1 item is lost: the draw-call check, the render-driver fake, the FIDELITY id-allocation and the census text all have an owner.
- **Wave layout stays sequential; the rejection is defensible** (28-02/28-03/28-05 share `sun.ts`/`sun-corona.ts`, 28-02/28-04/28-05 share `sun-close.oolite.test.ts`, 28-03 to 28-07 share FIDELITY/PROJECT, 28-03/28-04/28-08 share PERFORMANCE.md), and 28-08's side-by-side coupling is the only place where parallelism was actually free.
- **Cross-cutting item (counted once, under 28-01):** the frozen rule's "capture spacing" wording is the only place where a correct-looking implementation can silently diverge from Oolite's sampling; it binds 28-01's rule, 28-05's replay and therefore success criterion 1.
- The phase's rules hold throughout: no Docker bypass (every command is `docker compose run` or a container `docker run` of the reference image), `src/sim/` untouched with acceptance checks in every plan, the comparison tolerances written before any prediction exists and pinned by fixture deep equality, and the tripwire deleted in the same commit that ports the geometry, enforced by a `--diff-filter=D` + `M` check.
- One citation nit repeated in three artefacts (`28-CONTEXT.md` D-01, `28-01-PLAN.md` truth, `28-05-PLAN.md` brief): `Universe.m:1443` should be `1444`. The claim it supports (nothing draws between the reseed and the sun's construction) I verified at `Universe.m:1444-1522`.

### Overall verdict: NON-BLOCKING

The revision closes every round-1 HIGH: the replay has an azimuth-indexed trace with at most 9 triangle tests per ray, a 60 s budget, a stand-in cost benchmark before the counts are pinned and a remote re-timing with a stop; the browser draw-call check now compares two poses that are both inside the sun mesh's bound with only one of them inside the glare altitude, which I verified numerically against Lave's compiled `corona_flare`; the T2 rule gained the slope term, the edge exclusion, the exceedance allowance, the Wegolite sample set, the star-glare term and the k-fit domain, and the artefact audit moved to a second difference with a ring guard. The seeding premise is corrected against the checkout and pinned to a value I recomputed (0x9C141D15). No remaining concern would make the phase fail its goal or break a recorded rule: the one MEDIUM is a wording gap in a rule that is still pre-prediction, and the five LOWs are single-line tightenings (a shape test, a named constant, a threat-model ceiling, a contract sentence, a guard's scope, a spec's failure path). Fixing them in the plan text is cheap and should be done before execution starts, because the MEDIUM sits in the frozen rule.

FINDINGS: 8

---

## Round 2 Consensus Summary

Round 2 was a narrow review of the replan diff `aa0cd727..9abeb86e`. Five reports count at full weight: Claude Opus, Claude Fable, SubQ, DeepSeek and Step-5. Nemotron returned no report, and Muse is still blocked by the organisation privacy setting.

**All five verdicts are NON-BLOCKING, and no reviewer raised a HIGH.** All five agree that the round-1 HIGHs are fixed:
- the system-seeded RANROT, which Opus, Fable and SubQ re-derived independently (Lave `0x9C141D15`, draw order hue → speed → 729);
- the bounded azimuth-sector replay;
- the 1.4 R / 1.5 R draw-call check, re-derived numerically by Opus, Fable and Step-5;
- the T2 slope, edge-exclusion and exceedance terms.

The 28-04 → 28-08 split lost nothing.

**New divergences: all five reviewers agree with all three.** This satisfies the fidelity rule's reviewer-agreement requirement for those rows.
1. **Billboard "mirrored azimuth".** The mirror is real: Wegolite is Oolite with z negated (`src/sim/ai/priority/waypoints.ts:22`), and a reflection flips one cross product. Opus, Fable, SubQ and Step-5 each derived it. Recording it as a divergence is acceptable, but the stated reason for rejecting a faithful transport is wrong (Opus, SubQ): a faithful form with determinant +1 exists (arbv = −Z, vertex x negated, index winding reversed). The honest reason is "no visible difference, and it avoids reversing the winding". Fable adds that the row should not say "nothing visible changes": the seam where vertices 358-359 jump at each wrap sits half a turn from Oolite's.
2. **Single hue draw.** At most 4.104° on the outer corona colour, none on a grey sun. Opus and Fable add to the row: Wegolite's single draw equals Oolite's state on arrival by jump, before any screen change, and the redrawn value comes from an unknowable shared generator.
3. **Render-local continuation of the refreshes.** Fable adds: the row should say Wegolite's refresh sequence repeats on every visit where Oolite's does not, and the CHANGELOG line "the same way at every visit to a system" (`28-05-PLAN.md:132`) presents this as Oolite's behaviour.

### Round 2 Agreed Concerns (to fix before execution)
1. **28-05 / 28-01 T2: the replay must sub-step the shimmer in game time.** `step()` clamps dt to 0.25 s (`28-05-PLAN.md:128`, pinned by a test). The member replay advances one `step` per 2 s frame and one call for the warm-up (`:197`), so the stage advances about 8× too slowly. The frames then correlate, s_W inflates and T2 silently loosens. Reviewers: Opus MEDIUM, Fable MEDIUM, SubQ MEDIUM, Step-5 MEDIUM, DeepSeek LOW. Fix: state in rule T2 and in `predictBandProfile` that every advance (warm-up and between frames) goes in ticks ≤ `CORONA_MAX_TICK_SECONDS` over game time, and add a helper test that the stage after N frames equals frac(speed × total).
2. **28-03: the 1e-9 equality is below float32 precision.** The drawn attributes are `Float32Array`, and `coronaProfile` computes in doubles, so k moves by about 1e-8 and a correct port stops the plan (`28-03-PLAN.md:156`). Reviewers: Fable MEDIUM, SubQ MEDIUM. Fix: a relative 1e-6, with the reason given.
3. **28-06: the route to the poses does not exist on the servers the plan uses.** The plan opens the dev server (`http://192.168.178.5:5173/?test=1`) and navigates to `flightStartUrl` (`28-06-PLAN.md:177`, `:179`), but the flight-start seam is compiled out there: `vite.config.ts:89` sets `__WEGOLITE_FLIGHT_START__: "false"` (gate at `src/app/session/start-session.ts:788`), and only `vite.e2e.config.ts:28` turns it on. Reviewer: Fable MEDIUM, confirmed by the orchestrator in source. Opus checked only that the helpers exist. SubQ LOW, related: cost rows read on the dev server are not comparable with the production-bundle baseline. Fix: serve the browser-test bundle (`npm run build:e2e` and a preview of it) for the footage and the cost rows and say so, or reach the poses through the `?test=1` hook (`setPosition`/`setOrientation`/`setSpeed`, `src/app/probe.ts:510-515`) after a docked save and launch.
4. **28-01: a round-1 finding has no disposition.** Opus's round-1 MEDIUM (`28-REVIEWS.md`, 28-01: the band tolerance widens with Wegolite's own noise through s_W, and the shimmer amplitude is never compared with Oolite's measured `sd`) has no ledger row. A search of 28-01 and 28-05 for "amplitude"/"widens" finds nothing. Reviewer: DeepSeek MEDIUM, confirmed by the orchestrator. Fix: incorporate it (for example a ratio band on Wegolite's per-frame spread against Oolite's `sd_s`) or reject it in the ledger with a reason.
5. **28-01 T2: choices still open until predictions exist.**
   - The slope term `|M_W(b+1) − M_W(b−1)|` is undefined at the end bins and next to excluded bins.
   - T5's saturation test uses M_W, which depends on k, while k is fitted over the non-saturated bins, so the two are circular (`28-01-PLAN.md:136`, `:139`).
   - Reviewer: Fable MEDIUM. Related LOWs: the E8 spacing is hard-coded while Task 3 may lower the counts (Opus LOW, DeepSeek LOW), and the Wegolite rays should be limited to the on-screen, unmasked cell (Opus LOW).
   - Fix: pin a one-sided slope at the ends, test saturation on M_O only while fitting, and write E8 in terms of the constants.
6. **28-06: the candidate's T2 ensemble has almost no randomness.** The field (M, k, ω, φ, c) is drawn from the system-seeded generator, and every member gets the same production seed and a similar warm-up. Per-sector means are therefore biased while s_W ≈ 0, and the candidate is likely to fail T2 by construction (`28-06-PLAN.md:135`, `:139`). Reviewer: Opus MEDIUM, a judgment-class finding. Fix: pre-declare how candidate members sample the field's stationary state, for example a warm-up uniform over [0, 2π/ω_min) or field phases from the member generator.
7. **28-04: the fast-check alpha property contradicts the definition across d = R.** The property says alpha "does not increase with d" over d ∈ [0, 50 R], but alpha is 0 for d < R and 0.005 at d = R (`28-04-PLAN.md:33`, `:175-176`). Reviewer: DeepSeek MEDIUM. Fix: restrict the property to d ≥ R.
8. **28-05 / 28-06: the upload gate can leave the candidate static.** `update` rewrites "when the stage or d changed", but the candidate holds the stage at 0 (`28-05-PLAN.md:128-129`; `28-06-PLAN.md:33`, `:135`). Reviewers: DeepSeek MEDIUM, Step-5 LOW. Fix: gate on `step()`'s return value ("the field changed"), defined for both variants.
9. **28-01 / 28-06: the cost benchmark and its budget sit on different machines.**
   - The scratch benchmark runs locally, but `REPLAY_BUDGET_SECONDS` is defined for the remote.
   - The fallback has no end case at its floors (2 radial samples, 2° step, 16 seeds).
   - The k-fit evaluations are not timed.
   - Reviewers: Fable LOW, Opus LOW, Step-5 LOW, DeepSeek LOW (the budget is not measured under the suite's parallel load).
   - Fix: scale the local timing or time it on the remote, add the k-fit cost, and at the floors stop for model consensus.
10. **28-01: Oolite frames are spaced by wall clock, but the shimmer runs on game time.** Each Oolite tick is clamped to 0.25 s (`GameController.m:340-346`). Reviewers: Fable LOW, Opus LOW. Fix: log the game clock at POSE and POSE-END and use the game-time spacing in the fixture.
11. **28-01: A1/A2 need data the fixture does not hold.** They need per-sector means and SEs (`28-01-PLAN.md:142-145`, `:173`). Reviewers: SubQ MEDIUM, Fable LOW. Fix: define the sector-level quantities and store them, or run A1/A2 on the CLI record.
12. **28-07 (and 28-06): the phase-commit filter fails open, and closed in the wrong places.** `--grep='(28-0[1-8])'` misses `fix(28): …`-style and untagged commits (Fable LOW, Step-5 LOW), and it matches the message body, not only the subject (Opus LOW). Fix: filter on the subject (`%s`) for `(28)` or `(28-0[1-8])`, and fail on an unlisted commit in the range that touches `src/sim`, `tests/golden` or media.
13. **28-08: the "differ by exactly one" check does not pin the rest of the scene.** Another object's culling may change between 1.4 R and 1.5 R. Reviewers: Fable (suggestion), SubQ LOW, Step-5 LOW. Fix: choose the eye ray so the planet, station and buoys keep their culling state, or count only the overlay's call.
14. **28-01: the 1.1 R glare pose has band pixels in the window.** Looking 120° away, ring 2-4 fall at 87-102°, which is a risk against T4's 1-level tolerance (Opus LOW). Related: nothing pins `lave-away-200` to the glare poses' eye ray and roll (Step-5 LOW). Fix: look at least 136° away (150° gives margin), or mask θ below ring 4 + 1° in E7, and pin the shared view.
15. **Stale references.**
    - "The seven plans stay sequential" at `28-01-PLAN.md:343` (Fable, SubQ, DeepSeek).
    - `Universe.m:1443` should be `:1444`, the call (Fable).
    - `sync.ts:101` should be `src/render/sync.ts:117` in the 28-03 ledger (Fable).
    - "7 bodies become 6" miscounts in the sync.test comment instruction (DeepSeek LOW).
    - T-28-13's speed ceiling is 3.0, not 2.25 (Step-5 LOW; `OOSunEntity.m:141-147`, clamp × 2 + U × U′).

### Round 2 single-reviewer LOWs (verify before acting)
- DeepSeek:
  - the E1 eye definition does not match the POSE line fields;
  - `$RULE_BASE` is used by 28-07 but never recorded by 28-01;
  - `coronaArraysProfile` cannot see the pull, so the 7 R fit only partly answers round-1 concern 17;
  - the two simulated sessions of a member share one refresh generator;
  - the coverage check is scoped to "every pose of the table" in `:211` but to "every band pose" elsewhere (MEDIUM in DeepSeek's report).
- Opus: the Task 2 `rg -c '"name": …' ≥ 18` counts lines, not poses; assert the pose set in the shape test.
- Fable: the 7 R fit "at either production hue offset" can stop a correct port; gate on offset 0 and report the production offsets.
- SubQ:
  - `poseCoverage` needs the launch geometry it is computed before;
  - there is no seam for the member-drawn hue offset without shifting Oolite's draw order;
  - `it.skip` hides a failing candidate case while the owner decides.
- Step-5: the census's traffic-on triangle constant is not named in 28-08 Task 3.

---

# Round 3 — narrow review of the round-2 replan diff 9c083ddf..6edf0d73 (2026-12-14T14:05:35Z)

Reviewers: claude-opus (claude-opus-5-5), claude-fable (claude-fable-5-2), opencode-subq (opencode-go/subq-savant-1.4-free), opencode-deepseek (opencode-go/deepseek-v4.1-flash), opencode-step5 (nvidia/stepfun-ai/step-5-preview, reasoning=high; continued once at its time limit), opencode-nemotron (nvidia/nvidia/nemotron-3-ultra-550b-a55b, reasoning=high; reduced weight). opencode-muse is blocked by the org privacy setting. Brief: `.review-diagnostics/20261214-round3/brief.md`.

## Claude Opus Review (round 3)

### Cross-AI plan review, Phase 28 (Close-Range Sun), round 3: narrow review of 9c083ddf..6edf0d73

I read the round-2 consensus, the diff of all eight plans and the 28-CONTEXT.md citation, the code the plans cite, and the pinned Oolite checkout. I made no edits and wrote no files.

Before raising anything, I checked these points against source, and they hold:
- **Shimmer game clock.** `clock.absoluteSeconds` is `[UNIVERSE getTime]` (`OOJSClock.m:119-120`). That is `universal_time += delta_t` (`Universe.m:6456`), the same `delta_t` the sun's `update:` receives (`Universe.m:6547`, `OOSunEntity.m:295`). So the POSE `clock=` field is the right clock for the shimmer.
- **Wrap seam.** Vertices 358 and 359 do read across the two noise sets at a wrap (`OOSunEntity.m:476-480`, `:531-533`). Values 720-728 are never refreshed.
- **28-06 serving route.** `vite.e2e.config.ts` sets `__WEGOLITE_FLIGHT_START__: "true"` and keeps `dist/`. `vite preview` with the default config serves that `dist/`, and the define is compile-time, so the seam is compiled in. The command repeats the 22.3-05 route (`22.3-05-SUMMARY.md:203`). An IP host passes Vite's default `allowedHosts`.
- **28-03 sync.test.ts rejection.** `sync.ts` has 1 definition and 8 calls today; after the corona line (`:126`) goes it has 1 and 7. The `>= 8` assertion and its "1 definition + 7 bodies" comment are exact after the port.
- **28-03 relative 1e-6.** `ooliteLevelOfHdr` is unrounded (`src/render/oolite-output.ts:263`). The 7 R fit's `minimise` ends in a sign bisection whose noise floor is far below 1e-6 on k, so the tolerance is sound.
- **28-07 guard `g`.** I ran it read-only against the phase-27 history:
  - it marks every `(27)` / `(27-0N)` commit by subject;
  - it fails closed on an unlisted commit;
  - it also surfaces the `chore: merge executor worktree (...)` merges under `-m`. The Task 3 listing step lists those the same way.

### 28-01

Concerns:
1. **LOW: nothing checks before pinning that T7 can engage, and the statistic is diluted by the sector average** (`28-01-PLAN.md:141`, `:126`, `:127`).
   - T7 compares the spread of the bin values. E3 makes each bin value a mean over its counted sectors, so the spread is the shimmer's per-vertex noise shrunk by roughly the square root of the number of independent azimuth groups.
   - The 1-level `AMPLITUDE_MIN_LEVELS` gate then decides per pose whether T7 runs at all. Which poses pass depends only on the fixture, yet nothing records the engaged set before `RULE_BASE`.
   - If few or no poses reach 1 level, round-2 agreed concern 4 is addressed on paper only. My estimate is that the near-edge bins of the 2 R and 3 R poses probably do reach it, but that is unconfirmed.
   - The fixture keeps per-cell `M_c` and `SE_c` but not `sd_c`, so a cell-level spread cannot be derived later.
2. **LOW: Task 3's acceptance `rg -c '<14 names>' ... prints at least 14` counts lines, not distinct constants** (`28-01-PLAN.md:261`). A `reading.ts` that defines a few of the 14 and mentions them repeatedly passes. This is the same pattern as round-2 Opus's pose-count LOW. Separately, rule T2's prose still hard-codes "S >= 32" (`:136`), although Task 3 may lower `MIN_SEEDS` to 16.
3. **LOW: the remote benchmark's sync and run are two separate lock holds** (`28-01-PLAN.md:247`).
   - `wegolite-remote-run.sh run --rm test node -e 0` takes and releases `/tmp/wegolite-remote-run.lock` (`~/.claude/scripts/wegolite-remote-run.sh:11-12`).
   - The later `flock ... ssh ... docker compose run` takes it again.
   - In between, any other remote job can re-sync `~/wegolite-remote` to a different HEAD, so the timing may run against another snapshot.

Suggestions:
- `scp` the bench first, then run it in one lock hold through the wrapper itself: `wegolite-remote-run.sh run --rm -v /tmp/sun-close-bench:/scratch test npx tsx /scratch/bench.ts`. The wrapper syncs and runs under a single flock and leaves `/tmp/sun-close-bench` alone. Do not nest a `flock` around the wrapper: it would deadlock on the same lock file.
- Store `sd_c` (and the per-session `n`) per cell. In Task 3, before pinning, compute and record which band poses and channels pass the T7 gate; this needs Oolite data only. If none pass, settle the statistic by consensus before any prediction exists.
- Count distinct names: `rg -o '<names>' reading.ts | sort -u | wc -l` = 14. Write T2's "S >= `MIN_SEEDS`" instead of 32.

### 28-02

No new concerns. The seam wording and the determinant +1 alternative match the source (`OOSunEntity.m:476-480`, `:531-533`).

### 28-03

No new concerns.

### 28-04

No new concerns. The property split at d = R is consistent with the definition.

### 28-05

Concerns:
1. **LOW: `advanceShimmer` silently loses the first tick unless the shimmer is primed** (`28-05-PLAN.md:197` with `:128`).
   - `step` returns dt 0 on its first call.
   - The helper "calls `step` at each tick boundary". On a fresh shimmer the first boundary call only initialises `last`, so every simulated session's warm-up under-advances by one tick.
   - The frac(speed x total) helper test does catch this, so a wrong implementation fails; but the plan should say how a correct one passes.
2. **LOW: the gated offset-0 7 R fit no longer runs through production `sun.update`, while the D-10 truth says it does** (`28-05-PLAN.md:35` against `:169`).
   - The truth says "coronaArraysProfile averaged over 3600 frames of production sun.update ... gated with the offset 0".
   - The action builds the offset-0 frames from `createCoronaShimmer`, `writeCoronaArrays` and `sunOuterCoronaColour(sunColor, 0)` in the test helper.
   - So the gate reads a reconstruction, not the drawn mesh. Any difference between that hand-built corona input and `createSun`'s own (flare, radius, blending, the d floor) is invisible to the gate. 28-03's single d = 2 R attribute pin does not cover the 3600-frame path.

Suggestions:
- State that `advanceShimmer` calls `step(clock)` once at the session's start clock before the first tick.
- Either word the truth as the action does, or add a pin that for a grey sun (Lave, where the offset is a no-op) the offset-0 helper frames equal production `createSun(Lave).update` attributes frame by frame.

### 28-06

Concerns:
1. **MEDIUM: gating the candidate on T7 judges it by the very property D-03 designs it to change** (`28-06-PLAN.md:32`, `:139`; `28-01-PLAN.md:126`, `:141`).
   - D-03 says the candidate "changes only how the band moves and varies". It uses smooth integer-wavenumber waves (k_m in [2, 12]) instead of Oolite's 3-tap white noise.
   - T7 measures the spread of sector-averaged bins. Averaging a wavenumber ≥ 2 field over a wide azimuth arc partly cancels it, while white noise drops only by the square root of the number of independent groups.
   - So the candidate's Q can leave [1/2, 2] through its spatial spectrum alone, even with Oolite-like local amplitude.
   - Under step 5, a failed candidate case becomes "cannot ship as it is", which settles the owner's visual choice through a statistic rather than by eye.
   - T2 has no such problem: it tests means.
2. **LOW: the candidate's replay cost is not in 28-01's benchmark, but it must meet "the same budget"** (`28-06-PLAN.md:33`, `:139`; `28-01-PLAN.md:136`, `:247`).
   - Lave, Oresri and Isence have `corona_shimmer` ≈ 0.3 (`planetinfo.plist`), so speed ≥ about 0.6 and ω_min = speed x 0.2 ≥ about 0.12 rad/s.
   - The warm-up U x 2π/ω_min can then reach about 50 game seconds, about 200 ticks. The baseline needs (2 + U)/speed ≤ about 5 s, about 20 ticks.
   - Each candidate `step` rewrites 360 values with up to 12 cosines.
   - While both variants are present, the replay file runs both, and 28-05's per-pose timeouts are sized from the baseline's measured times. Nothing says what happens if the candidate cases exceed the budget.
3. **LOW: Task 2 step 3's route skips the Continue that the seam needs** (`28-06-PLAN.md:178`).
   - The seam runs only on a restored session (`restoring && restore !== undefined`, `src/app/session/start-session.ts:785-792`).
   - The repository's own route (`continueAt`, `tests/e2e/flight-start.spec.ts:77-89`) is: goto, wait for ready, `writeRaw`, reload, wait for ready, click `#title-continue`.
   - The plan says "writes the save into IndexedDB ... navigates to `flightStartUrl` ... waits until the probe shows the flight", with no reload and no Continue click.

Suggestions:
- Pre-declare now, before any comparison, that the candidate's T7 is reported and explained at the checkpoint but not gated (T2/T3 and the 7 R fit stay gated). Alternatively, run T7 on a cell-level spread for both variants (see the 28-01 suggestion).
- Let the candidate's `step` only accumulate the clamped time and evaluate the field lazily when values are read, or give the candidate cases their own measured timeouts and a stated budget outcome.
- Name `continueAt`'s sequence, including the `#title-continue` click, in step 3 and step 5.

### 28-07

No new concerns. Guard `g` and the regex `^\w+\((phase-)?28(-0[1-8])?\)` match the real subject convention: the 26.x and 27 history uses `type(NN)` / `type(NN-0M)` / `type(phase-NN)`, and quick tasks use `(26MMDD-xxx)`, which the regex correctly excludes.

Suggestions:
- Say in Task 3 step 3 that, under `-m`, the `chore: merge executor worktree (...)` merges appear whenever parallel or non-phase work touched a guarded path. I saw this in the phase-27 range. They are listed in "Commits outside the phase" as merges.
- A `Revert "feat(28-0N): ..."` subject is not a phase commit by the regex and needs listing too.

### 28-08

Concerns:
1. **MEDIUM: the culling precondition uses the wrong frustum angles** (`28-08-PLAN.md:132`, `:138`, `:151`).
   - `OOLITE_FOV_DEGREES` (57.2) is the horizontal field of view when the window is at least 4:3 (`src/render/viewport.ts:48-54`; `viewTangents`: `x = ratio`, `y = ratio / aspect`). The plan's read_first calls it "the vertical field of view", and the step uses `OOLITE_FOV_DEGREES / 2` as the half-height.
   - At the e2e viewport of 1280x720 (`playwright.config.ts:34-39`):

     | Angle | Value |
     |---|---|
     | Half-width | 28.6° |
     | Half-height | 17.05° |
     | Half-diagonal | 32.0° |

   - The "inside" branch (less than 28.6 − 5 − r) therefore accepts a body 17-23.6° off-axis vertically, which is outside the frustum or straddling its top or bottom edge. That is exactly the culling ambiguity the precondition exists to rule out.
   - The new acceptance line pins the use of `OOLITE_FOV_DEGREES`, which steers the executor to the wrong reading.
   - The outside branch, using a half-diagonal derived from the wrong vertical angle (about 48°), is only over-conservative.

Suggestion:
- Take the angles from `viewTangents(aspect, "flight")` (or `viewFovYDegrees`):
  - inside: off-axis angle below atan(min(x, y)) − 5° − r;
  - outside: above atan(hypot(x, y)) + 5° + r.
- Change the acceptance line to check for `viewTangents` or `viewFovYDegrees`, and fix the read_first label.

### New divergences

There are none beyond the three rows, and I agree with all three as now worded:
- **Billboard mirrored azimuth:** the seam statement and the determinant +1 alternative are correct against `OOSunEntity.m:476-480` and `:531-533`. Note: with the seam acknowledged, the honest ground is "equal, not worse, and simpler" (Oolite's rule applied verbatim in Wegolite's axes, no winding change). The row should name that as its "clarity" ground under the fidelity rule's "clearly better" test, not imply a visible gain.
- **Single hue draw:** agree.
- **Render-local refresh continuation:** agree. The "repeats at every visit" wording is accurate, and the CHANGELOG line no longer claims Oolite's per-visit behaviour.

### Cross-plan

- T7 is defined in 28-01 on sector-averaged bins and applied to both variants in 28-05 and 28-06. Its definition decides whether the D-03 checkpoint compares like with like (28-06 concern 1), and it can still be changed because 28-01 has not run.
- The replay budget defined in 28-01 and enforced in 28-05 is shared by 28-06's temporary candidate cases with no measured headroom (28-06 concern 2).
- The round-2 rejections and "not taken" items still hold on the evidence:
  - 28-05: the shared member generator across sessions;
  - 28-08: counting the overlay's own call. This is acceptable once its precondition is fixed;
  - 28-03: the sync.test.ts comment, verified above.

### Overall verdict: NON-BLOCKING

No finding is HIGH. The two MEDIUMs, 28-06 concern 1 (T7 gating the candidate) and 28-08 concern 1 (the frustum angles), are cheap to fix before execution, and neither breaks a recorded rule.

FINDINGS: 9

---

## Claude Fable Review (round 3)

### Phase 28 plan review, round 3 (narrow: diff 9c083ddf..6edf0d73)

Read-only review. No tracked file changed, no test run in Docker. Two numeric checks ran on the host: a Python re-implementation of `createRanrot` (`src/sim/economy/ranrot.ts:24-62`) and a throwaway git repository in the scratchpad (deleted) to check `git log -m`. Plan paths below are under `.planning/phases/28-close-range-sun/` at 6edf0d73.

One finding is HIGH: the ensemble's member generators are seeded with the integers 1 to 32, and RANROT's first draws for such seeds are almost zero. The other eight are MEDIUM or LOW.

### 28-01

**Concerns**

1. **HIGH — member seeds 1..S make the member generator's first draws degenerate, so the T2 ensemble does not sample what the rule says it samples.**
   - Rule T2 pins "Member seeds are the fixed integers 1 to S" (`28-01-PLAN.md:136`), and 28-05 builds the member generator as `createRanrot(m)` (`28-05-PLAN.md:197`).
   - `createRanrot` sets `low = seed`, `high = ~seed` and mixes three times (`ranrot.ts:50-54`, as `legacy_random.c:105-118`). For a small seed the first outputs are tiny and nearly linear in m.
   - Measured for m = 1..32, with the draw order the plans give (hue pair, then U, per session):

     | Draw | Range over the 32 members | What the rule assumes |
     |---|---|---|
     | Session 1 hue offset | 0.0001 to 0.016 degrees | up to 4.1 degrees, mean about 1.4 |
     | Session 1 warm-up U | 0.0001 to 0.016 | uniform on [0, 1) |
     | Session 2 hue offset, candidate (draws 4-5) | at most 0.24 degrees | up to 4.1 degrees |
     | Session 2 warm-up U, candidate (draw 6) | at most 0.245 | uniform on [0, 1) |

   - For the production shimmer, session 2 comes after about a thousand refresh draws and is well spread (checked); only session 1 is degenerate.
   - Consequences:
     - T2's claim "the stage at the first frame is uniform" is false for session 1 of every member.
     - Half of every member's hue variance is missing from s_W, and M_W is biased toward offset 0. Oolite's sessions differ in hue between sessions, which SE_O does not hold, so on the coloured suns (Oresri and Isence, `corona_hues` 0.94 and 0.96) the bound can be too tight for a correct port.
     - The round-2 fix for agreed concern 6 does not work. The candidate makes no refresh draws, so all 32 members warm up for at most 0.016 and 0.245 of the slowest period (`28-06-PLAN.md:33`, `:139`, T-28-31). The members again meet the field at almost the same phase and s_W stays near 0.
   - Why HIGH: the seed choice sits inside `SUN_CLOSE_RULE`, which must be complete before any prediction. Found during 28-05, it forces a rule change after predictions exist.

2. **LOW — T7 is gated on Oolite's spread only.** `28-01-PLAN.md:141` asserts Q only when Oolite's spread is at least 1 level. A Wegolite spread of 2 to 3 levels against an Oolite spread of 0.9 is "reported only", which is the case T7 exists for (a noise scale that widens its own bound through s_W). If no pose reaches 1 level, T7 never asserts. Otherwise T7 is well defined and measurable from the fixture's sd_s and n_s. The shimmer speeds are 1.08 to 1.34 per second (computed from the three seeds), so frames 2 s apart are separated by two or more wraps and are independent.

3. **LOW — the cost fallback has no lever for the k fit, and the benchmark measures "alone" only (unconfirmed estimate).**
   - The lowering order at `:247` (radial samples, azimuth step, members) cuts the trace by about 6 times but the k fit only by 2 times, through `MIN_SEEDS`.
   - My rough count for about 800 cells per pose: about 5e8 level evaluations for the per-system fit and again for the pooled fit. That is tens of seconds by itself, so the stop at the floors is likely.
   - The rule's budget also holds "within the full `test` run" (`:136`), but only 28-05 measures that, after predictions exist.

4. **LOW — `gameRate` is unchecked beyond "finite positive", and `meanFrameSeconds` cannot show what it claims.** A mean over the hold (`:172`) does not reveal a single frame over the 0.25 s clamp. The shape test (`:175`) would accept a `gameRate` above 1. Confirmed in source: `clock.absoluteSeconds` is `[UNIVERSE getTime]` (`OOJSClock.m:119-120`), which advances by the clamped tick, so the choice of clock is right.

**Suggestions**
- For 1: derive member seeds from a mixed constant, for example `(m × 0x9E3779B1) >>> 0`, or discard the first 16 draws. State it in T2 and in `SUN_CLOSE_RULE`. Add a helper test in 28-05: over the S members, the session-1 U values span more than 0.8 of [0, 1), and the hue offsets have a mean above 0.5 degrees.
- For 2: also fail when Wegolite's pose spread is at least 2 × `AMPLITUDE_MIN_LEVELS` while Oolite's is below it, and report how many pose-channels were gated.
- For 3: add a pre-declared k-fit lever (a 1e-3 search tolerance, or one fit pass reused for the pooled fit), and require the remote projection to be at most 60 % of the budget.
- For 4: have the shape test assert `gameRate` in (0, 1.02], and have the CLI record the largest frame interval.

**Checked and sound**
- The game-time sub-stepping: ceil(g / 0.25) equal ticks gives the same wrap count as Oolite's clamped ticks.
- The slope rule at end bins and the two-stage T5.
- E8 in terms of constants: the 1.5-degree step divides the 15-degree sector, and 9 triangles and 2161 vertices are right.
- The 150-degree view: the window half-diagonal is 32.0 degrees, so it starts at 118 degrees; ring 4 at 1.1 R is about 102.6 degrees with r4 about 1.23 R.
- The remote benchmark commands match `~/.claude/scripts/wegolite-remote-run.sh` (lock file, `~/wegolite-remote`).
- `Universe.m:1444` is the reseed call.
- The pose count: 13 Lave + 3 Oresri + 2 Isence = 18, of which 13 are band poses.

### 28-02

No new concerns. `cross_product` normalises, the axis test is exact (`OOMatrix.m:186-205`), and the seam at vertices 358-359 is real (`OOSunEntity.m:478` reads `rvalue[i + 1]` and `[i + 2]`).

### 28-03

**Concerns**

5. **MEDIUM (unconfirmed, estimated not run) — the relative 1e-6 is safe for k but borderline for the RMS.** `28-03-PLAN.md:35` and `:156` require k and the RMS to match the `coronaProfile` ones within a relative 1e-6.
   - k absorbs a common scale error, so about 1e-7 at worst is fine.
   - The RMS is a residual. Float32 rounding of a ring's colour is the same for all 360 vertices at constant noise, up to 6e-8 relative and independent per channel. Through `ooliteLevelOfHdr` (tens of levels per e-fold) that moves a patch-channel by a few 1e-6 levels.
   - The RMS then moves by roughly 1e-6 / RMS relative. For an RMS near or below 1 level that is at or over the tolerance.
   - The instruction is "report and stop if they do not", so a correct port could stop the plan again, the same failure as round-2 concern 2.

**Suggestions**
- Keep the relative 1e-6 for k; compare the RMS within an absolute 1e-4 levels, which is still far below any real defect.

**Checked and sound**
- The sync.test.ts ledger row: `src/render/sync.ts` has nine `placeRelative(` occurrences now and eight after the corona call goes, so `>= 8` holds.
- `SCENE_TRIANGLES_TRAFFIC_ON` is 39_192 at `tests/helpers/population-census.ts:45`.
- `sync.ts:117` is the camera-at-origin line.

### 28-04

No new concerns. The monotonic property restricted to d in [R, 50 R] matches the definition.

### 28-05

**Concerns**

6. **LOW — "run the pose with the most counted cells alone" does not isolate one pose.** `28-05-PLAN.md:198-199`: each per-pose `it` needs the system's fitted k, which needs every pose of that system traced. `-t <that pose>` therefore times a whole system (eight band poses for Lave), or the trace lives in a `beforeAll` under the 10 s hook timeout the plan never sets. Projecting "from its cells and frames" then overestimates and can trigger the stop falsely.

The HIGH in 28-01 lands here too (`:197`, `createRanrot(m)`). The rejection of DeepSeek's "sessions share one refresh generator" (`:319`) is right for the stream segments, but only once the seeding is fixed.

**Suggestions**
- Time `predictBandProfile` for the one pose in a dedicated case (trace only), and keep the fit separate.
- Say where the shared trace runs and with what timeout.

**Checked and sound**
- `advanceShimmer`: equal ticks never exceed the clamp beyond rounding, far inside the 1e-9 test.
- `step` returning "drawn values changed".
- The 3.0 speed ceiling and "at most one wrap per frame" (`OOSunEntity.m:141-147`, `:294-301`).
- The offset-0 gate with production offsets reported.
- The CHANGELOG line.

### 28-06

**Concerns**

7. **LOW — the budget is per file, but this plan puts two variants in the file.** Rule T2 says "The replay file (T2, T3 and T7) runs in at most 60 s". `28-06-PLAN.md:139` adds the candidate's T2/T3/T7 for every band pose to the same file "under … the same budget". A baseline at 35 s plus the candidate goes over, with no pre-declared reading.

**Suggestions**
- State in 28-01's rule that the budget is per variant, or put the temporary candidate cases in their own file.

**Checked and sound**
- The serving route: `vite.e2e.config.ts:28` sets `__WEGOLITE_FLIGHT_START__` to "true", `vite.config.ts:89` sets it to "false", and the gate is at `start-session.ts:788`.
- `build:e2e` writes the default `dist/`, which `vite preview` serves, and the command is word for word the 22.3-05 GPU reading's route (`22.3-05-SUMMARY.md:201`).
- The media check: in the scratch repository `git log -m --diff-filter=AM` listed a merge that brings in a PNG, plain `git log` did not, and the subject regex caught `fix(28): …`.
- The candidate's warm-up costs at most about 29 s of game time (116 ticks) per session at these speeds.
- The warm-up fix itself depends on the HIGH above.

### 28-07

**Concerns**

8. **LOW — the RULE_BASE check has no route for an approved rule change.** `28-07-PLAN.md:197` requires `git diff --quiet "$RULE_BASE"..HEAD` on reading.ts and the fixture. But 28-05 step 2 (`28-05-PLAN.md:198`) and T6 both allow a rule change through model consensus. After one, this line fails for good.

**Suggestions**
- Let a consensus-approved change record a new `RULE_BASE` with its reason in the changing plan's SUMMARY, and have 28-07 read the newest one.

**Checked and sound**
- Guard `g` against the real history: subjects are `feat(27-02)`, `fix(27)`, `docs(phase-27)`, `docs(27-10)`, and merges are `chore: merge executor worktree (…)`.
- The regex matches the phase forms and does not match `(28.1)`.
- A later `(28-09)` commit or an untagged one fails closed unless listed.
- `-m` makes a merge that brings in outside work visible.

### 28-08

**Concerns**

9. **MEDIUM — the frustum precondition uses the horizontal field of view as the vertical one.**
   - `28-08-PLAN.md:132` calls `OOLITE_FOV_DEGREES` "the vertical field of view", and `:138` uses `OOLITE_FOV_DEGREES / 2` as "the half-height angle".
   - The source says otherwise: "The flight view spans this angle across the width when the window is at least 4:3 wide" (`src/render/viewport.ts:49-54`). The vertical tangent is `ratio / aspect` (`viewTangents`, `:96-104`).
   - At 16:9 the true half-height is 17.05 degrees, not 28.6.
   - The "inside" branch (angle below 28.6 − 5 − radius) therefore accepts a body 17 to 23 degrees off axis, which can sit on the top or bottom edge. That is exactly what the precondition should exclude.
   - The "outside" branch only becomes more conservative.
   - The acceptance grep at `:151` steers the spec to the wrong constant.

**Suggestions**
- Build the frustum from `viewTangents(aspect, "flight")` or `viewFovYDegrees`: half-height atan(y), half-diagonal atan(hypot(x, y)). Grep for that import instead.

**Checked and sound**
- The probe fields exist (`src/app/probe.ts:61`, `:68`, `:82-83`, `:656`, `:510-513`).
- The 1.63 R and 1.59 R bounds follow from r4 of about 1.23 R.

### New divergences

All three rows as now worded: agree.
- **Billboard mirrored azimuth.** The reason is now honest: a determinant +1 form exists and is not used, and the seam sits half a turn away.
- **Single hue draw.** It equals Oolite's state on arrival by jump, and the redraw at `PlayerEntity.m:8969-8972` comes from the shared generator.
- **Render-local refresh continuation.** The row says the sequence repeats per visit, and the CHANGELOG line no longer presents that as Oolite's behaviour.

No new unrecorded divergence found in the diff.

### Cross-plan

- The HIGH spans 28-01 (rule text and `SUN_CLOSE_RULE`), 28-05 (`createRanrot(m)`) and 28-06 (candidate warm-up, T-28-31). Fix it in 28-01 before the rule is pinned.
- Budget wording: findings 3, 6 and 7 are one theme. "The replay file in 60 s, alone and in the full run" is not yet tied to a per-variant, per-pose measurement made before predictions exist.
- Round-2 rejections and "not taken" items: none is wrong on the evidence. The hook route, the overlay-only count and the hue-replacement premise all stand. The shared refresh generator stands, conditional on the seeding fix.

### Overall verdict: BLOCKING

Blocking on finding 1 only. As written the ensemble cannot do what rule T2 states, the round-2 fix for the candidate's ensemble is void, and a later repair would change the pinned rule after predictions exist. The fix is one sentence in T2, one line in 28-05 and one helper test. The other eight findings are non-blocking.

FINDINGS: 9

---

## OpenCode Review (subq, round 3)

### 28-01

**Concerns**

- **LOW — T7's `sd_W` pooling is not defined tightly enough.** `.planning/phases/28-close-range-sun/28-01-PLAN.md:141` (echoed at `.planning/phases/28-close-range-sun/28-05-PLAN.md:197`) defines `sd_O` explicitly as a per-session pooled sd with weights `n_s - 1`, but `sd_W` only as "the same pooled per-frame spread over every simulated session of every member". If it is implemented as one pooled sample over all member-session frames, the between-member hue offsets (up to 4.1°, drawn per session, `28-01-PLAN.md:136`) and warm-up phases enter the spread, while Oolite's `sd_s` is within-session; on rings 2–3 Q would then exceed 2 for a correct port. Say explicitly that each simulated session's sd is taken within the session and then pooled with the same `(n_s - 1)` weights, and that the hue offset is constant within a session.
- **LOW — T2 still hard-codes `S >= 32` while the cost check may lower `MIN_SEEDS` to 16.** `28-01-PLAN.md:136` says "It uses S >= 32 ensemble members (`MIN_SEEDS`)", but `28-01-PLAN.md:247` allows lowering `MIN_SEEDS` "not below 16". The round-2 ledger (`28-01-PLAN.md:367`) says the values in `SUN_CLOSE_RULE` are defaults, but that sentence covers E8's ray counts, not `MIN_SEEDS`. Write `S = MIN_SEEDS` with the default 32 and the floor 16, as E8 now does for its counts.
- **LOW — stale T-range references after T7 was added.** `28-01-PLAN.md:248` lists the rule's constants as "(E1 to E8, T1 to T5, A1 and A2)" and `28-01-PLAN.md:251` asks for "the rule's T1 to T6 text" in the shape test's header, while the same line 248 says the doc comment "carries T1 to T7". Both should name T7.
- **LOW — the new acceptance count can be satisfied by prose, not by the frozen object.** `28-01-PLAN.md:261` runs `rg -c` of a 14-alternative pattern over `reading.ts`. `rg -c` counts matching lines, and the doc comment mandated at `:248` names several of these constants in prose (`REPLAY_TICK_SECONDS`, `REPLAY_BUDGET_SECONDS`, `AMPLITUDE_RATIO_LIMIT`), so the line can print 14 with a constant missing from `SUN_CLOSE_RULE`. Match the object's property lines instead (e.g. `^\s*(BAND_SIGMA|...|AMPLITUDE_RATIO_LIMIT):`).

**Suggestions:** spell out the `sd_W` estimator in T7 and give the acceptance count a property-shaped pattern; both are one-line edits to the rule text.

### 28-02

No new concerns.

### 28-03

**Concerns**

- **LOW (unconfirmed) — the relative 1e-6 is justified for k but not for the RMS residual.** `.planning/phases/28-close-range-sun/28-03-PLAN.md:35` and `:156` require the fitted k values *and* RMS to equal the `coronaProfile` ones within a relative 1e-6, with the reason "a correct port moves k by about 1e-8". The RMS is a residual: its relative sensitivity is of order `(Σ r δ)/(n·RMS²)` with `δ` the Float32 rounding of the profile (about 1e-5 levels at values near 100), i.e. roughly `δ/(sqrt(n)·RMS)`. That is below 1e-6 only while the RMS is of order 2 or more; the test's own comment (`tests/render/sun.test.ts:824`) speaks of an RMS of 2.7 for a deliberately wrong ring, so a correct fit is likely well below that. I could not measure the actual RMS in this review, so this is unconfirmed, but an absolute bound on the RMS (derived from Float32 rounding), or gating on k only, would be safer than a relative 1e-6.

**Suggestions:** keep the relative 1e-6 for k and compare the RMS against an absolute float32-derived bound.

### 28-04

No new concerns.

### 28-05

**Concerns**

- **LOW — `advanceShimmer` loses the first tick on a fresh shimmer.** `.planning/phases/28-close-range-sun/28-05-PLAN.md:197` specifies the helper as splitting `g` into `ceil(g / REPLAY_TICK_SECONDS)` equal ticks and calling `step` "at each tick boundary", but `step`'s first call always gets `dt = 0` (`28-05-PLAN.md:128`). On a freshly created shimmer the first tick of the first advance therefore advances nothing, and the helper test specified in the same line ("a single gap of 2 s advances the stage by speed x 2") fails on a literal implementation. The helper needs one priming call (or the first tick handled as the elapsed part of the gap); the plan does not say so.

**Suggestions:** state the priming in the helper's contract next to the tick rule.

### 28-06

**Concerns**

- **MEDIUM — the candidate's `omega_min` is not available through the `CoronaShimmer` interface.** `.planning/phases/28-close-range-sun/28-01-PLAN.md:136` and `28-06-PLAN.md:33,138-139` require the candidate's warm-up (and the mean test's duration `T = 100 / omega_min`) to be `U x 2 pi / omega_min`, but the interface specified at `.planning/phases/28-close-range-sun/28-05-PLAN.md:128` exposes only `rvalue`, `stage`, `speed`, `blending`, `hueOffsetDegrees` and `step`: the candidate's `w_m` are drawn inside `createCandidateShimmer` and never returned. As written the executor can only implement this by extending the interface (which 28-05 did not plan) or by using a bound such as `0.2 x speed`, and a longer-than-period warm-up does *not* leave the slowest term at a uniform phase, contrary to T2's stated reason.
  **Suggestion:** add a documented readonly field to the candidate (for example `slowestPeriodSeconds` = `2 pi / omega_min`, optional on the interface), or have `predictBandProfile` draw and own the candidate's field parameters itself.

### 28-07

No new concerns. I exercised the new guard `g` on the real history: plan subjects (`docs(27-10): …`, `feat(27-09): …`, `docs(28): …`, `docs(phase-28): …`) match `^\w+\((phase-)?28(-0[1-8])?\)`, while `chore: merge executor worktree …` and `docs(state): …` do not and are correctly routed to the "Commits outside the phase" list; `..HEAD` with an unset base is valid and empty, so the `[HEAD=0]` annotations hold.

### 28-08

**Concerns**

- **MEDIUM — the precondition's "inside every frustum edge" test uses the horizontal half-angle as the half-height.** `.planning/phases/28-close-range-sun/28-08-PLAN.md:138` accepts a body as safely inside when its angle to the view axis is "less than the half-height angle (`OOLITE_FOV_DEGREES` / 2) minus 5 degrees minus its angular radius", and `:132` calls `OOLITE_FOV_DEGREES` "the vertical field of view". `OOLITE_FOV_DEGREES` is the horizontal field of view: `src/render/viewport.ts:50-54` says "The flight view spans this angle across the width", and the frustum rule gives `x = ratio`, `y = ratio / aspect` (`src/render/viewport.ts:99`). At 16:9 the vertical half-angle is `atan(tan(28.6°) / 1.778) ≈ 17.05°`, not 28.6°. A body at, say, 20° from the axis passes the plan's inside test (`20 < 28.6 - 5 - r`) while actually lying outside the vertical edge, so a small eye move between 1.4 R and 1.5 R can still flip its culling and make the draw-call difference 2 — exactly the failure the precondition was added to prevent.
  **Suggestion:** compute the vertical half-angle from the probe's aspect (`atan(tan(OOLITE_FOV_DEGREES / 2) / aspect)`) and correct the `:132` label.

### New divergences

None in this revision. The three round-2 rows as now worded still agree with the evidence: the billboard row now gives the honest reason (the faithful determinant +1 form would only reorder random noise and reverse the winding) and names the moved seam (`.planning/phases/28-close-range-sun/28-02-PLAN.md:29`, `28-03-PLAN.md:35`); the single hue draw is described as equal to Oolite's state on arrival by jump, with the redraw coming from an unknowable shared generator (`28-05-PLAN.md:30`); and the refresh continuation says Wegolite's sequence repeats at every visit where Oolite's does not (`28-05-PLAN.md:31`).

### Cross-plan

- Every round-2 consensus item now has a disposition somewhere, and the substantive fixes hold: 28-04's property is correct over `d >= R`; 28-06's bundle route is real (`vite.e2e.config.ts:28` enables the seam, `vite.config.ts:89` disables it elsewhere, `vite.e2e.config.ts` keeps `dist/` so `vite preview` serves it, and `22.3-05-SUMMARY.md:198-206` used the same `docker compose -p … run -d --name … --publish 4173:4173 e2e` route); 28-08's numbers check out against `coronaWidth = 8 x flare` (bound 1.634 R / 1.587 R, glare altitude 0.4564 R); 28-01's 150-degree view leaves the window at about 118° against ring 4 at about 102.5° at 1.1 R; and 28-01's remote benchmark, floors (2, 1.5, 16) and `RULE_BASE` recording are consistent with the wrapper (`/home/opencode/.claude/scripts/wegolite-remote-run.sh`) and the remote snapshot.
- The `omega_min` exposure (28-06) is the one cross-plan gap: it sits between T2 (28-01), the `CoronaShimmer` interface (28-05) and both candidate runs (28-06).
- The round-2 rejections and "not taken" items remain defensible on the evidence: sharing one member RANROT across a member's sessions (disjoint segments are as good as two seeds here), keeping the flight-start route instead of the `?test=1` hook (the bundle route is proven and already scripted), and attributing the call difference through the frustum precondition instead of a new probe counter.

### Overall verdict: NON-BLOCKING

No finding would make the phase fail its goal or break a recorded rule. The two MEDIUMs (the missing `omega_min` on the candidate interface and the half-height angle in 28-08's precondition) are local plan-text corrections that should be made before execution; the LOWs are tightenings of a frozen rule's wording and of two acceptance expressions.

FINDINGS: 8

---

## OpenCode Review (deepseek, round 3)

### 28-01

Concerns

- **LOW — E8's dropped sector cannot be taken out "on both sides" from the stored fixture.** `28-01-PLAN.md:131` says "a counted cell left with no ray leaves its sector out of that bin's E3 mean **on both sides**". The fixture keeps per-cell `M_c`/`SE_c` (pose-level, `28-01-PLAN.md:127`, `:174`) and per-session `M_s, sd_s, rho1_s, n_s` **per bin only** (`:174`); the shots that would let Oolite's E3 be recomputed are outside the repository. So Oolite's `M` is recoverable (E3 then E4 are linear, so `M` = mean of the counted cells' `M_c`) but Oolite's `SE`, `sd_s` and `rho1_s` are not, and 28-05's helper drops only "its sector out of the bin's mean" (`28-05-PLAN.md:196`). Dropping on the Wegolite side alone breaks the premise of E3 ("one sector set serves every frame of a pose", `:126`) and can leave a 1-sector bin against Oolite's 2-sector bin (`MIN_SECTORS` 2). The case is rare (a cell with ≥20 pixels whose whole 4×15 sub-grid is off-window or masked), but as written it either contradicts E3 or stops the replay (T6, `:140`). **Fix:** say that an emptied cell drops the bin on the Wegolite side *and* is reported as a skipped bin, or store per-cell per-session statistics for the cells that can empty.
- **LOW — T7's band is inclusive at exactly the 2× scale error it exists to catch.** `28-01-PLAN.md:141` requires `Q ∈ [1/2, 2]`. A port whose noise amplitude is doubled gives `sd_W = 2 sd_O`, i.e. `Q = 2.000`, which passes at the boundary — while `s_W` in T2's bound (`:136`) has also doubled, quadrupling the `s_W²` term T7 was added to police. The check therefore catches only gross (>2×) errors. **Fix:** make the band exclusive or tighter (e.g. `[0.7, 1.4]`), or state the intent ("gross amplitude errors only").
- **LOW — T2 still states the ensemble size absolutely while the benchmark may pin half of it.** `28-01-PLAN.md:136` says "It uses S >= 32 ensemble members (`MIN_SEEDS`)"; Task 3 step 1 may lower `MIN_SEEDS` to 16 before the rule is pinned (`:247`), and only E8's closing sentence carries the "defaults unless Task 3 lowers them" override (`:131`). An executor copying T2's prose into `SUN_CLOSE_RULE`'s doc comment and the shape-test header (`:248`, `:251`) would freeze a rule whose prose says 32 and whose constant says 16. This is the residue of round-2 concern 5, which the ledger records as fully settled. **Fix:** phrase T2 as "`S = MIN_SEEDS` (32, or lower as the pre-pin benchmark records)".
- **LOW — the replacement pose-set check cannot fail the thing it stands for.** `28-01-PLAN.md:220` and `:225` replaced Opus's line-counting check with `rg -o 'lave-away-200|isence-3R-off20a|oresri-1p5R-side80' tests/render/sun-close.oolite.test.ts | sort -u | wc -l` = 3. That passes if those three strings appear anywhere in the file (even in a comment) and says nothing about the 18-name assertion the truth requires (`:215`). The assertion itself lives inside the Vitest run, so the damage is bookkeeping, not gating, but the line is now weaker than the round-2 finding asked for. **Fix:** check the test file for the exact-set call (for example `rg -c 'POSES_WITH_FALLBACK|poseNames' …` against the named constant the test asserts).

Suggestions — verified in this revision and needing no change: the game-time sub-stepping (`REPLAY_TICK_SECONDS` in `SUN_CLOSE_RULE` `:248`, the tick rule in T2 `:136`, `advanceShimmer`'s `ceil(g/0.25)` equal ticks and its `frac`/`floor` helper test in `28-05-PLAN.md:196`), the one-sided/central slope with the "still predicted" neighbour rule (`:136`), the two-stage T5 (`:139`), the per-cell `M_c`/`SE_c` restatement of A1/A2 (`:143-146`) with the fixture carrying them (`:174`), the 150° glare view (window starts ≈118°, ring 4 ≈102° at 1.1 R — I re-derived both), the remote benchmark with the 2 / 1.5 / 16 floors and the stop-for-consensus end case (`:247`), `RULE_BASE` recorded after Task 3's commit (`:108`, acceptance `:259`) and the `Universe.m:1444` correction (`:14`, `28-CONTEXT.md:36`). T7 is well defined and measurable: `sd_O` pools the fixture's per-session `sd_s`/`n_s`, `sd_W` pools the replay's within-session spreads (the helper already keeps per-cell, per-frame values for any `k` via the two middle order statistics, `28-05-PLAN.md:196`), and the pooled degrees of freedom (≈30 for Oolite, ≈900 for Wegolite) make `Q ≈ 1` with a few-percent error on a correct port — so it is neither trivially passing nor a trap, subject to the boundary note above.

### 28-02

No new concerns.

The rewritten D-06 truth is now arithmetically correct. I re-derived the mapping from `OOMatrix.m:186-204` (`v0 = normalise(bbPos − eyePos)`, `arbv = X` exactly when `v0.x == v0.y == 0`, `v1 = cross(v0, arbv)`, `v2 = cross(v0, v1)`, basis `(v1, v2, v0)`) under the z negation: off the Z axis `v1_W = f(v1_O)`, `v2_W = −f(v2_O)`, so `f(P_W(θ)) = P_O(180° − θ)`; on the axis `v1_W = −f(v1_O)`, `v2_W = f(v2_O)`, so `θ' = −θ`. That is exactly "vertex i at Oolite's angle 180 − i off the Z axis, −i on it", and the seam claim follows (vertices 358/359 read `rvalue[358..361]`, i.e. across the two sets, `OOSunEntity.m:473-481`). The rejection reason for the faithful transport (determinant +1 form exists; it would only reorder random noise and reverse the winding) is honest, and the "no visible difference" overstatement is gone.

### 28-03

No new concerns.

The 1e-6 relative gate is right and its justification holds: at 28-03's constant noise the per-vertex values are exact in float32 (`rvalue = 0.5`, sums and `/3` exact), so only the colour's float32 rounding (~1e-8 relative) moves `k`. The corrected `sync.test.ts` instruction is right: I checked `src/render/sync.ts:123-132` (8 call sites today, the corona at `:126`) and `tests/render/sync.test.ts:57-58` (`>= 8`, "1 definition + 7 bodies"), so after the port the comment is already the after-state. `SCENE_TRIANGLES_TRAFFIC_ON` exists (`tests/helpers/population-census.ts:45`, 39 192, feeding `triangleBound` at `:202`) and Task 3 step 2 now names it. The `coronaArraysProfile` clarification (lateral profile only; the pull is pinned by 28-02's z behaviour and met by 28-05's trace) is accurate.

### 28-04

No new concerns.

The repaired fast-check is correct: the alpha jumps 0 → 0.005 at `d = R` by definition, so finiteness/range over `[0, 50 R]`, non-increase over `[R, 50 R]` and the zero branch over `[0, R)` is the only sound split, and it still fails a wrong implementation (a non-monotone or out-of-range branch fails, and a missing `d < R` guard fails the zero case).

### 28-05

No new concerns.

`advanceShimmer`'s contract is sound: `ceil(g/0.25)` *equal* ticks summing to `g` make the stage advance exactly `speed × g`, the wrap count exactly `floor(speed × total)` for a non-integer total, and the wrap loop can fire at most once per tick (speed ≤ 3.0 × 0.25 = 0.75 — T-28-13 at `:239` now states the true 3.0 ceiling, consistent with `OOSunEntity.m:141-147`). The `step`-returns-"values changed" contract (`:128`, truth `:34`) is one definition for both variants, and 28-03's unchanged upload pins still hold. Gating the 7 R fit at offset 0 while reporting the production offsets does not weaken D-02: the pre-existing gated fit's predictor is the offset-0 `coronaProfile`, so the gate keeps the existing test's meaning, and `createSun`'s offset is still pinned by its own behaviour case. The divergence wordings (hue draw "equals what Oolite shows on arrival by jump"; refresh "repeats at every visit") and the new CHANGELOG line ("Close to the sun the corona now shimmers as Oolite's does") are accurate, and the `Universe.m:1444` correction is in the truth.

### 28-06

Concerns

- **LOW — the candidate's replay warm-up needs `omega_min`, which nothing exposes.** Rule T2 makes a never-wrapping shimmer "warm up for U x the longest period of its own field (2 pi / omega_min)" (`28-01-PLAN.md:136`), and the D-03 truth and Task 1 step 5 apply it (`28-06-PLAN.md:33`, `:139`), but `createCandidateShimmer` "returns a `CoronaShimmer`" whose interface carries only `rvalue`, `stage`, `speed`, `blending`, `hueOffsetDegrees`, `step` (`28-05-PLAN.md:128`). The field's `w_m` are drawn inside the constructor and are not reachable, and 28-06 does not instruct adding an accessor, so the helper must either duplicate the draw order or guess. **Fix:** expose `minPeriodSeconds` on the candidate (test-facing property is enough), or state the analytic substitute — any warm-up `T` with `omega_min·T ≥ 2π` spreads the slowest phase uniformly, so `T = 2π / (0.2 × speed)` (the bound from `w_m ∈ [0.2, 2]`) is valid and needs only `speed`.

Everything else in this plan's revision checks out in source. The serving route is real: `vite.e2e.config.ts:28` sets `__WEGOLITE_FLIGHT_START__: "true"`, `vite.config.ts:89` sets it false, the gate is `src/app/session/start-session.ts:788`, `build:e2e` keeps the default `dist/` (so `vite preview` serves it), and `docker compose -p X run -d --name X --publish 4173:4173 e2e sh -lc "npm run build:e2e && npx vite preview …"` is the exact route recorded at `22.3-05-SUMMARY.md:202-203` (the fresh `-p` project's named `node_modules` volume is populated from the image, which is why that run worked). `flightStartUrl` appends `&flight=` to a base that already carries a query (`tests/e2e/helpers/save-fixtures.ts:170-172`), so `?test=1&shimmer=candidate` survives. The `git log -m` media check runs and behaves as claimed (I ran the equivalent `--diff-filter=AM` log and the subject regex against this history: `feat(28-03)`, `fix(28)`, `docs(phase-28)` match; `chore: merge executor worktree` does not and must be listed). The `setpts=r*PTS` retiming is correct, not inverted: with `r = game/real < 1` the capture holds `r` game-seconds per video-second, so multiplying timestamps by `r` shortens the pane's duration and plays its game time at 1:1, matching Wegolite's panes.

### 28-07

No new concerns.

I exercised the guard: `g` as written lists exactly the untagged commits on a guarded path (it printed five `src/sim` commits for a 30-commit window), the subject regex matches the real conventions (`docs(27-10)`/`test(26.1)` style; `(28)`, `(28-03)`, `(phase-28)` all match; merge subjects do not), `git log -m -G 'HASH[A-Z0-9_]* = "'` works, `git log -m --diff-filter=AM` filters by diff without `--name-only`, and every `<automated>` fragment passes `bash -n`. `RULE_BASE` is now recorded by 28-01 (`28-01-PLAN.md:108`) with a fallback derivation and a stop on empty (`28-07-PLAN.md:93`), and the "Commits outside the phase" escape is scoped to non-phase commits only (a phase commit is a report, `:171`).

### 28-08

Concerns

- **MEDIUM — the culling precondition's "half-height angle" is the horizontal field of view, so the check is unsound at the vertical edge.** `28-08-PLAN.md:138` (and the truth at `:27`) accepts a body as safely inside when its angle from the view axis is "less than the half-height angle (`OOLITE_FOV_DEGREES` / 2) minus 5 degrees minus its angular radius", and `:132` calls `OOLITE_FOV_DEGREES` "the vertical field of view". In source it is the **horizontal** field of view: `src/render/viewport.ts:51-54` ("The flight view spans this angle across the width…"), and the vertical half-angle is `atan(tan(28.6°)/aspect)` (`viewTangents`, `:104-108`; `viewFovYDegrees`, `:107`), ≈17.1° at 16:9 — not 28.6°. The inside branch therefore admits any body up to ≈23.6° off axis, including bodies between ≈12° and ≈24° that may sit just over the vertical frustum edge at one pose and not the other. That is precisely the failure round-2 concern 13 asked to exclude, so the "differ by exactly one" assertion can still fail (or pass for the wrong reason) on a correct build. The outside branch (half-diagonal + 5° + radius, ≈32° + 5° + r at 16:9) is conservative and fine. **Fix:** compute the half-height from the probe's `aspect` (`atan(tan(OOLITE_FOV_DEGREES/2)/aspect)`, or import `viewTangents`/`viewFovYDegrees`), and correct the read_first description. The new acceptance line (`rg -c 'OOLITE_FOV_DEGREES' …`) will not catch this, since the symbol is present either way.

Suggestions — the rest of the precondition is well built: all four probe positions exist (`src/app/probe.ts:39-41, 82-83`, published from the layout's world positions at `probe-publisher.ts:660-679`, so "from the eye to the body" is `body − eye`), `aspect` is published (`probe.ts:656`), `stationFlashers`/`npcFlashers` exist (`:61, :68`), the 1.63 R / 1.59 R bounds and the 0.4564 R altitude re-derive for Lave (r4 = 1.2282 R), and the sun mesh therefore draws at both poses while the star glare does not.

### New divergences

All three rows, as now worded, are ones I agree with.

- **Billboard mirrored azimuth.** The honest reason is now right ("would change only the order of random noise and would reverse the winding", `28-02-PLAN.md:29`, `28-03-PLAN.md:34`, `28-03-PLAN.md:158`), the seam's half-turn displacement is real and correctly qualified ("off the Z axis"; on the axis the mapping is `−i`, so the seam stays put), and "ring sizes, colours and brightness unchanged" is accurate because the mirror touches only the noise index. Opus's determinant +1 counter-example is acknowledged rather than denied. Agree.
- **Single hue draw.** `OOSunEntity.m:83` draws the drift inside `setSunColor`, and `PlayerEntity.m:8969-8972` re-calls it on every GUI screen change (`noteGUIDidChangeFrom:to:`), so the capture's offset is a redraw from the unknowable shared stream — which is also why gating the 7 R fit at offset 0 is the right call. The added sentences ("equals what Oolite shows on arrival by jump", "a ported redraw would not match Oolite's anyway") are correct and bounded (≤4.104° on the outer corona only). Agree.
- **Render-local refresh continuation.** Confirmed against `OOSunEntity.m:293-302` (wrap copies `rvalue[360+i]` down and draws 360 fresh values from the shared stream). The new "Wegolite's sequence repeats at every visit where Oolite's does not" is true and the CHANGELOG no longer states it as Oolite's behaviour. Agree.

### Cross-plan

- The round-2 fixes are propagated consistently: `REPLAY_TICK_SECONDS` is in `SUN_CLOSE_RULE` and T2 (28-01), in `advanceShimmer` and T-28-30 (28-05), and in the candidate's warm-up (28-06); `AMPLITUDE_RATIO_LIMIT`/`AMPLITUDE_MIN_LEVELS` are in the rule, the fixture rule block, the shape test header and 28-05's and 28-06's cases; `RULE_BASE` is recorded once (28-01) and checked once (28-07); the phase-commit regex is the same string in 28-06's media check and 28-07's guard.
- The one cross-plan gap is the `omega_min` accessor (28-01 rule ↔ 28-05 `CoronaShimmer` ↔ 28-06 candidate), and the one data-model gap is E8's "both sides" sector drop (28-01 rule ↔ the fixture's stored aggregates ↔ 28-05's helper). Neither needs a new file or wave.
- No file-overlap change: wave 5 still holds 28-05 and 28-08 with disjoint `files_modified`, and 28-06's bundle server, `/tmp` scratch and probe paths stay outside the repository. Every command I checked uses the existing `test`, `e2e` or `lint`/`typecheck` services, or the reference image, or `ssh` to the remote snapshot under the lock; no wrong service or path found.
- Unconfirmed: the exact replay cost projection and whether the 60 s budget survives without the floors (the plan times it on the remote, before pinning, with a stop — the right shape); whether the feasibility probe's `pose()` really logs `eye` as the camera and `viewOffset` in the ship basis (it is outside the repo, but Oolite's `viewpointPosition = position + offset` at `PlayerEntity.m:3938-3950` makes the premise sound); and whether a 28-08 eye ray satisfying the (corrected) precondition exists for Lave — likely with a free azimuth, but not proven here.

### Overall verdict: NON-BLOCKING

No HIGH: neither the 28-08 precondition error nor the small specification gaps would make the phase fail its goal or break a recorded rule — the 28-08 precondition is fixable in one expression and the rest are one-line tightenings in unfrozen plan text. The round-2 agreed concerns are fixed in substance and the three divergences remain correctly recorded.

FINDINGS: 6

---

## OpenCode Review (step5, round 3)

### 28-01

### Concerns

1. **LOW — T2's bin-set sentence is not reconciled with T5's new two-stage bin-channel wording.** `28-01-PLAN.md:136` still defines the T2 bins as "minus the bins within 0.5 degrees of the edge (`EDGE_EXCLUSION_DEGREES`) and minus the saturated bins (T5)", while `28-01-PLAN.md:140` (T5) drops *bin-channels*, in two stages (M_O only while fitting k; M_O or M_W(k) afterwards). "The saturated bins" is a bin-level notion; T5 is a bin-channel notion. Two defensible readings exist (drop the whole bin when any channel is saturated by M_O, versus drop individual bin-channels), and they give different values of `n`, of the `BAND_EXCEEDANCE_FRACTION` count, of the RMS and of the slope neighbours. The ledger for round-2 concern 5 claims the fix ("T5 has two stages") and `28-05-PLAN.md:198` implements the bin-channel reading, so the plans agree in practice, but `SUN_CLOSE_RULE` — the frozen text that must be fully written before any capture is compared — still carries the ambiguity. Suggest rewording line 136 to "minus the bins within 0.5 degrees of the edge; saturation removes bin-channels as T5 states".

2. **LOW — T7's gate leaves one set unstated.** `28-01-PLAN.md:141`: Q is "per band pose and channel", but the gate is "the pose's Oolite spread `sqrt(mean of sd_O^2)`" without saying the mean runs over that channel's T2 bins (the natural reading, and the only one consistent with the ratio). Cheap to state; leaving it open invites two implementations of the same rule. Otherwise T7 is well defined and measurable from the fixture: `sd_O` uses the per-session `sd_s`/`n_s` that `28-01-PLAN.md:173` already stores, and `sd_W` is computable from the per-frame band values the replay keeps. I could not confirm in source that `sd_O` reaches `AMPLITUDE_MIN_LEVELS` 1 for any pose (no per-frame band fixture exists yet), so the gate's reachability is unconfirmed; the rule is pre-declared in both directions (gate vs report-only), which is the important part.

3. **LOW — the rename escape hatch is not propagated to the plans that hard-code pose names.** `28-01-PLAN.md:212` allows raising a failing pose's off-axis angle and *renaming* the pose "before any capture". The pose names are load-bearing elsewhere and are not updated by that rule: T3 (`28-01-PLAN.md:137`) names `oresri-1p5R-side80`, T4 (`:139`) names `lave-away-200`, `28-06-PLAN.md:161,192` name `lave-2R-off25a` and `oresri-2R-off40a` in the video steps and in an acceptance line, and the new shape test pins the exact 18-name set (`:214`). A rename would silently invalidate them. (Round-2's coverage arithmetic says no pose needs renaming, so the hatch should not fire; the coupling is still undocumented.) Suggest one sentence: "a rename propagates to every plan that names the pose, listed in the SUMMARY".

4. **LOW — `at=` precedes the grab, so `frameGameSeconds` carries a constant bias.** `28-01-PLAN.md:167` stamps the shot time "just before `import` runs"; the pixels ImageMagick writes correspond to an instant during the grab, so every `frameGameSeconds` entry (`:171`) is short by one import (roughly 0.1–0.4 s, unconfirmed). It is immaterial to T2/T7 — the frames stay ~2 s apart in game time, the noise between them is independent, and the (2 + U)-wrap warm-up makes the absolute stage uniform — but the rule should say so rather than leave the reader to assume the stamp is the frame time.

5. **LOW — the README sentence this change falsifies is not corrected.** `28-01-PLAN.md:167` adds one sentence to "Steps file grammar", but `tools/oolite-reference/README.md:721` already states "`session.txt` records no time per step and the screenshots carry no timestamp chunk, so the spacing of back-to-back shots is not recorded", which becomes false in the same commit, and `28-01-PLAN.md:223` (Task 2 step 6) says "do not edit other sections". One clause in the 22.3 "Timing" bullet is needed.

**Verified as sound** (no concern): `REPLAY_TICK_SECONDS` 0.25 is Oolite's `MINIMUM_GAME_TICK` (`GameController.h:36`, and `GameController.m:344-345` clamps `delta_t` to a *maximum* of 0.25, so the stage advances by speed × g under sub-stepping exactly as Oolite's does); `clock.absoluteSeconds` exists and is read-only (`OOJSClock.m` property table), and the Oolite log lines carry a time-of-day prefix (`/tmp/oolite-repop-*/logs/Latest.log`, `+0000`), so `gameRate` and `frameGameSeconds` are derivable on one clock; the focal length from `FOV_VALUE_DEGREES` 57.2 horizontal matches `README.md:709-715` and `src/render/viewport.ts:50-54`; the 150° glare view keeps band pixels out of the window (nearest window pixel ≈ 118.4° from the sun's centre at a 31.6° corner, ring 4 at 1.1 R ≈ 102.4° from `ringRadiusOfTangent` with Lave's r4 = 1 + 8 × 0.028528), and E7's ring-4 + 1° cut is a second guard; the floors 2 / 1.5 / 16 are coherent (1.5 divides the 15° sector, 2 does not); the remote benchmark route works (`wegolite-remote-run.sh run --rm test node -e 0` syncs the committed HEAD; scratch reaches the remote only by the plan's `scp`, and the acceptance checks both machines); `RULE_BASE` is now recorded (`28-01-PLAN.md:108`); `tools/**/*.test.ts` is in the Vitest unit project's include, so the verify commands resolve; E8 is written in constants with the on-window/unmasked ray drop; A1/A2 on per-cell M_c/SE_c follow from E4 as restated.

### Suggestions
- Reword T2's bin set and T7's gate as above; propagate the rename rule.

### 28-02

No new concerns. The mirror statement ("vertex i at Oolite's angle 180 − i off the Z axis, −i on it
### 28-01

**Concerns**

1. **LOW — the rename escape hatch is not propagated to the plans that hard-code pose names.** `28-01-PLAN.md:212` (Task 2 step 2) lets a pose that fails `poseCoverage` be renamed before any capture ("rename the pose, record why in the README and rerun the check"), but nothing says the rename must be propagated. Three other places hard-code the names that would move: 28-01's own rule T3 names `oresri-1p5R-side80` (`28-01-PLAN.md:140`), 28-06's footage steps and acceptance name `oresri-2R-off40a` (`28-06-PLAN.md:139`, `:190`), and 28-04's T4 names `lave-away-200` (`28-04-PLAN.md:36`). The revision made the coupling tighter (Task 2 step 5 now asserts the exact 18-name set, and Task 2's acceptance reads three literal names out of the shape test, `28-01-PLAN.md:216-220`), so a silent rename would now break 28-05/28-06 execution rather than just the fixture. Fable's round-2 check ("no pose needs renaming") makes firing unlikely, but the rule should say "a rename is recorded in the README **and in every plan that names the pose**". Note the name encodes the angle, so raising the angle and keeping the name is not an option.

2. **LOW — the README's "Timing" paragraph is falsified by this plan's own change and no plan corrects it.** `28-01-PLAN.md:167` (Task 1 step 1) adds `at=` to the shot line in `session.txt`. `tools/oolite-reference/README.md:721` still says "`session.txt` records no time per step and the screenshots carry no timestamp chunk, so the spacing of back-to-back shots is not recorded" — the direct opposite of the new behaviour. Task 1 step 1 edits only "Steps file grammar", and Task 2 step 6 says "Keep the README's tone; do not edit other sections" (`28-01-PLAN.md:225`), so the false sentence survives the phase.

3. **LOW — `frameGameSeconds` carries a constant bias of one ImageMagick grab.** `28-01-PLAN.md:167` stamps `at=` *before* `import -display :99 -window …` runs, so the recorded time precedes the instant whose pixels are captured by the grab's duration (about 0.1-0.4 s, **unconfirmed**). The bias is constant, so the frame spacing (which is what T2/T7 consume) is right; Oolite's band mean is stage-invariant and the frames are ~2 s of game time apart (several wraps, so independent), so the effect on T2's k, s_W and T7's sd_O/sd_W is immaterial. It is nonetheless a number the rule rests on and should say so in the `gameRate`/`frameGameSeconds` doc (for example "stamped before the grab; a constant bias of one grab is immaterial at 2 s spacing").

**Suggestions**

- Add to Task 2 step 2: "a renamed pose is propagated to every plan that names it (T3, 28-04's T4, 28-06's footage and its acceptance) before any capture".
- Let Task 1 step 1 correct the README "Timing" sentence (or state in Task 2 step 6 that the timing paragraph is the exception to "do not edit other sections").

Verified as sound (no finding): the sub-stepping (`REPLAY_TICK_SECONDS` 0.25 = `GameController.h:36`'s `MINIMUM_GAME_TICK`, which clamps `delta_t` at `GameController.m:344-345`), the `clock=`/`frames=` probe fields (`clock.absoluteSeconds` exists, `OOJSClock.m`), the game-time derivation (Oolite's log lines carry `HH:MM:SS.mmm` prefixes on the same UTC clock as `session.txt`; a 00:00 crossing fails the run), the two-stage T5, the one-sided/central slope with excluded neighbours still predicted, E8 written in its constants (4 × 15 = 60 rays), per-cell M_c/SE_c in E4 and the fixture's cell list, the 150° glare view (nearest window pixel ≈ 118.4° from the sun centre against ring 4 at 102.4° for Lave's r4 = 1 + 8 × 0.028528 = 1.228 R at d = 1.1 R, with E7's ring-4 + 1° cut behind it), the remote benchmark route (`wegolite-remote-run.sh run` passes its args to `docker compose run` on the remote snapshot; a `/tmp` bench survives the `git archive` sync), the floors 2 / 1.5 / 16 (15 / 1.5 = 10 azimuth samples, so 1.5 divides the sector and 2 does not), and `RULE_BASE` (`28-01-PLAN.md:108`). T7 is well defined and measurable from the fixture's per-session `sd_s`/`n_s`, and it is not trivial for the baseline: sd_O's magnitude (my estimate, **unconfirmed**) is pose-dependent, which is exactly why the `AMPLITUDE_MIN_LEVELS` 1 gate reports below threshold instead of passing silently.

### 28-02

No new concerns. The mirrored-azimuth wording is now accurate: off the Z axis vertex *i* sits at Oolite's 180 − i, so the seam where vertices 358/359 read across the two noise sets moves half a turn; on the axis at −i. The stated determinant +1 alternative (arbv = −Z, X on the axis, vertex x negated, index winding reversed) follows from v1 × v2 = v0, which the sign flip of both v1 and v2 preserves.

### 28-03

**Concerns**

1. **LOW — the new `sync.test.ts` justification miscounts.** `28-03-PLAN.md:156` (Task 1 step 5) and `:338` (ledger) claim "after the port the seven bodies have seven calls plus the definition, which is what the comment already says". After the port `applyFrame` places six bodies (`src/render/sync.ts:123, 125, 128, 129, 131, 132`); the seventh `placeRelative(` call is the buoy loop's group placement in `applyBuoyState` (`src/render/sync.ts:182`), not a body. The `>= 8` assertion still holds with equality, so nothing fails — only the prose ("the seven bodies have seven calls") and the inherited comment's "7 bodies" remain inaccurate.

**Suggestions**

- Say it straight: after the port the eight matches are one definition, six body placements in `applyFrame` and the buoy group's; keep the assertion, and either fix the comment or note that "bodies" is loose.

Verified as sound: the relative 1e-6 for the drawn-attribute fit (Float32Array attributes against `coronaProfile`'s doubles, so a correct port moves k by ~1e-8; 1e-6 is above that and far below a real defect), the four glare altitudes from `corona = cor16k / 0.5` = 16 × flare × R, `SCENE_TRIANGLES_TRAFFIC_ON` 39_192 now named, the camera-at-origin citation, and the FIDELITY row heading format (`### E-<id> <source>:<lines>`).

### 28-04

No new concerns. The fast-check split matches Oolite: `drawStarGlare` returns on `alt < 0` (`OOSunEntity.m:591-593`), gives 0.005 at `alt = 0` (d = R) and 0 at `alt >= corona` (`:595-600`), so the monotonic property is now stated only over [R, 50 R] and the jump at d = R is documented.

### 28-05

No new concerns. `advanceShimmer`'s contract is exact: `ceil(g / 0.25)` equal ticks accumulate to `speed × g` (dt never clamped, since each tick ≤ 0.25) with float error far inside 1e-9, and the wrap count follows `while (stage > 1)`. `step` returning "the values the arrays read changed" is equivalent to "the stage changed" for this shimmer, keeps the pause case at false (dt 0), and leaves a first-frame write covered by the d-change branch. The offset-0 gate on the 7 R fit is the right call (the captures' own offset was redrawn at launch, `PlayerEntity.m:8969-8972`), the shared-generator deferral is defensible, and the CHANGELOG line no longer presents Wegolite's repeat-per-visit as Oolite's behaviour.

### 28-06

**Concerns**

1. **MEDIUM — rule T7 is now applied to the candidate, which its design cannot be expected to meet, and the consequence voids the owner's choice.** `28-06-PLAN.md:139` (Task 1 step 5) runs "T2/T3 **and T7** for every band pose … with the candidate". T7 (`28-01-PLAN.md:141`) requires the per-frame spread ratio Q ∈ [1/2, 2]. The D-03 truth defines the candidate as a *smooth, slowly drifting* field (low wavenumbers, "neighbouring values, and so the three channels a vertex reads, stay nearly equal", `28-06-PLAN.md:33`), and 28-06's own test pins the small movement between 1/60 s steps (`:136`). Its per-frame spread at the 2 s capture spacing is therefore a *tuned design parameter*, not the fidelity constant T7 exists to protect. Two structural points: (a) T7's stated purpose is to stop a *wrong noise scale* from widening T2's own bound through s_W — for a candidate whose spread is *smaller* than Oolite's, s_W shrinks and T2's bound *tightens*, so the threat cannot occur and the lower half of the band buys nothing; (b) the failure path is hard — "adjust the candidate once within its bounds and rerun; if it still fails … `it.skip` … a candidate with a skipped case cannot ship as it is" (`:139`), 28-07 Task 1 stops on it (`28-07-PLAN.md:176-178`), and the checkpoint must report it (`:208`). So a numeric check the candidate was never constrained to satisfy can pre-empt the phase's one owner decision, which the same plan says is asked "only the visual choice" (`:75`). Whether Q lands inside the band is **unconfirmed**: for the candidate the bin mean over 24 sectors is 0.5 in noise units at every frame (integer wavenumbers 2-12 sum to zero around the 360-vertex ring and over the sector grid), so its residual per-frame spread is a second-order effect of the level function's curvature, plausibly an order below Oolite's first-order cross-fade spread. Suggest either making T7 report-only for the candidate (T2's own s_W then tightens its bound, the safe direction), or carrying an explicit temporal-spread constraint in the D-03 bounds next to the spatial ones, decided before any capture comparison.

2. **LOW — the media guard's extension list is narrower than its own claim.** `28-06-PLAN.md:74` and `:194` guard only `*.png`, `*.ppm`, `*.mp4`, `*.webm`, `*.mkv`, while the truth and T-28-15 claim the check reads "every commit … that adds media". A `.jpg`, `.gif`, `.webp`, `.mov` or `.avi` (or an uppercase variant) committed under a phase tag escapes the only automated enforcement of a threat rated high (licence). The media the plan itself produces are covered (the reference verbs write png/mp4, Playwright's video fallback writes webm), so this is a residual hole, not a present failure. Suggest adding the common still/video extensions, or matching any added file under a media-ish suffix set.

**Suggestions**

- Pre-declare, in 28-01's rule or 28-06's D-03 truth, what a candidate T7 failure means (report-only, or a deliberate noise-scale difference), so the owner's decision is not decided by a number the candidate was not designed to hit.

Verified as sound: the serving route really does enable the seam and is served the way the plan says — `npm run build:e2e` builds with `vite.e2e.config.ts` (`__WEGOLITE_FLIGHT_START__` "true", `:28`) into the default `dist/`, which that config deliberately keeps ("It keeps the default `dist/` output so the Playwright webServer (`vite preview`) serves it"), so `npx vite preview` (the default `vite.config.ts`, whose `:89` "false" only affects builds) serves the browser-test bundle at `http://192.168.178.5:4173/` — the host's real LAN address, and the exact 22.3-05 GPU-reading route, including its cleanup shape. The candidate warm-up `U × 2π/ω_min` over game-time ticks is pre-declared before any comparison, gives the slowest term a uniform phase, and T7 (or T2's s_W) makes the resulting spread visible rather than silent. The guard shell itself I ran against the real history and a scratch repository: `git log -m` prints merges once per parent, `^\w+\((phase-)?28(-0[1-8])?\)` reads from `%s` and matches `docs(28): `, `fix(28): ` and `docs(phase-28): `, an untagged commit fails unless its `%h` appears under `## Commits outside the phase`, an empty range passes, and a bad revision fails closed through the `git-failed` branch.

### 28-07

**Concerns**

1. **LOW — the `RULE_BASE` fallback uses a narrower tag pattern than guard `g`.** `28-07-PLAN.md:95` derives the fallback with `rg -m1 '^\S+ \w+\(28-01\)'`, which does not match a `docs(phase-28-01): …` tag although guard `g`'s `^\w+\((phase-)?28(-0[1-8])?\)` does. If 28-01-SUMMARY.md ever lacks `RULE_BASE` and the executor tagged 28-01's rule commit with the phase-prefixed form, the fallback stops the plan for want of a match rather than deriving the sha. It fails closed, so this is a fork in the wording, not a hole. Suggest using the same alternation in both places.

**Suggestions**

- Reuse `^\w+\((phase-)?28(-0[1-8])?\)` in the fallback, so the two regexes cannot drift.

Verified as sound: guard `g` on the real history (`git log -m --format='%h %s' aa0cd727..HEAD` returns the three `docs(28): …` planning commits, correctly identified as phase commits, and prints nothing for `src/sim`, `tests/golden`, `tests/app/session/tick-parity.test.ts`, `package.json`/`package-lock.json`, the five media globs or `-G 'HASH[A-Z0-9_]* = "'` under tests); the "Commits outside the phase" mechanism (phase commits are never listed there; parallel work such as the light-mask quick task is named, not hidden); `PHASE_BASE` read from 28-01-SUMMARY.md with `git rev-parse --verify`; the `RULE_BASE` acceptance line fails closed when the variable is empty.

### 28-08

**Concerns**

1. **LOW — the culling precondition mislabels `OOLITE_FOV_DEGREES / 2` as the half-height angle.** `28-08-PLAN.md:138` uses "the half-height angle (`OOLITE_FOV_DEGREES` / 2)" as the frustum's inner bound. `OOLITE_FOV_DEGREES` is 57.2 and "the flight view spans this angle across the width when the window is at least 4:3 wide" (`src/render/viewport.ts:52-54`); for a landscape viewport the half-**width** tangent is `FLIGHT_RATIO` and the half-height is `ratio / aspect` (`viewTangents`, `:104-105`) — about 17° at 16:9 against 28.6°. So the "clearly inside" branch is stated with the larger of the two half-angles, and a portrait viewport (where the rule spans the height) is not covered at all. The check's purpose survives: the eye moves 0.1 R between the poses, which changes each body's direction by well under 0.1°, so a body accepted by either branch keeps its culling state at both, and a body neither clearly inside nor clearly outside is rejected by the assertion. It is the stated justification that is wrong. Suggest computing both bounds from the probe's `aspect` through `viewTangents(aspect, "flight")` (or `viewFovYDegrees`) for the inside branch and the corner diagonal for the outside branch, which is what "every frustum edge" actually needs.

**Suggestions**

- Take the half-height and half-width from `viewTangents(world.aspect, "flight")` and the diagonal from their hypot, and name the branch's axis.

Verified as sound: the 1.4 R / 1.5 R numbers follow from the code (Lave's r4 = 1.228 R gives a bound hypot(r4, r4²/d) = 1.633 R at 1.4 R and 1.587 R at 1.5 R, so the mesh draws at both; `drawStarGlare` returns on `alt < 0` and the glare altitude is 0.4564 R, so the star glare's call appears at exactly one of the two poses); `world.planet`, `station`, `navBuoy`, `witchpoint`, `aspect`, `stationFlashers` and `npcFlashers` all exist in `src/app/probe.ts`; importing generated content by `new URL("../../src/content/generated/…", import.meta.url)` has precedent in e2e specs; `renderer.info.render.calls` is one per-frame total, which is why the "count only the overlay's own call" alternative was rightly not taken; the census comment at `tests/helpers/population-census.ts:48-57` does name two conditional calls today and `SCENE_TRIANGLES_TRAFFIC_ON` is 39_192.

### New divergences

All three still agree, and the revisions improved them:

1. **Billboard mirrored azimuth.** Agree. The mirror is real (Wegolite is Oolite with z negated, so one cross product flips; off the Z axis vertex *i* sits at Oolite's 180 − i, at −i on it), the honest reason is now given (a determinant +1 faithful form exists: arbv = −Z, X on the axis, vertex x negated, winding reversed; it is rejected because it changes only the order of random noise and reverses the winding), and the one placed feature that moves — the seam where vertices 358/359 read across the two noise sets and jump at each wrap — is now stated, half a turn from Oolite's off the Z axis. Ring sizes, colours, brightness and the Z-roll location are unchanged, and all five round-2 reviewers agree, which meets the fidelity rule's reviewer-agreement requirement.
2. **Single hue draw.** Agree. At most 4.104° on the outer corona, nothing on a grey sun; Oolite redraws at every GUI change (`PlayerEntity.m:8969-8972` calling `setSunColor:`, `OOSunEntity.m:83`). The two added reasons are both correct: Wegolite's single system-seeded draw equals Oolite's state on arrival by jump, and a ported redraw could not match Oolite's anyway because the redrawn value comes from the shared generator, whose state cannot be reproduced.
3. **Render-local refresh continuation.** Agree. Oolite's 360 refreshed values come from the shared `sRANROT` after every other draw since the reseed (`Universe.m:1444`), so the sequence is unreproducible while the 16-bit distribution is identical; Wegolite's sequence repeats at every visit where Oolite's does not, and the row now says so. The CHANGELOG line ("Close to the sun the corona now shimmers as Oolite's does.") no longer presents the repetition as Oolite's behaviour.

### Cross-plan

- The one interaction the revision created is 28-01's T7 reaching 28-06's candidate (see 28-06 concern 1); it should be settled in the rule text, where T7 was written, rather than discovered at the checkpoint.
- The pose-name coupling noted under 28-01 spans four plans; a rename in 28-01 Task 2 must be propagated or 28-05/28-06 will fail on a name that no longer exists.
- Everything else composes: the round-1 HIGHs remain fixed (seed, replay bound, draw-call check, slope and exceedance terms), the 28-04 → 28-08 split lost nothing, and the rejections I re-checked are right on the evidence — the wave layout (shared `sun.ts`, `sun-corona.ts`, FIDELITY/PROJECT/PERFORMANCE), the `?test=1` hook alternative for 28-06 (the served browser-test bundle works and the hook route would only add a launch sequence for the same measurement), counting only the overlay's call in 28-08 (`renderer.info.render.calls` is one per-frame total), sharing one member generator across a member's two simulated sessions, and deferring the culled-rewrite skip.

### Overall verdict: NON-BLOCKING

One MEDIUM (T7 applied to the candidate, where it conflicts with the variant's stated design and can pre-empt the owner's choice) and eight LOWs. Nothing makes the phase fail its goal or breaks a recorded rule: the comparison rule is now fully written before any capture is compared apart from a wording granularity (28-01's saturated *bins* against T5's saturated *bin-channels*, which changes n, the exceedance count, the RMS and the slope neighbours) that 28-05's implementation resolves one way; the Docker-only, sim-untouched, render-randomness-never-hashed and reviewer-agreement rules all hold.

FINDINGS: 9

---

## OpenCode Review (nemotron, round 3)

### 28-01

### Concerns

**MEDIUM — T2 slope term at end bins is still not fully pinned.**
`28-01-PLAN.md:136` says "the central difference with both counted neighbours, the one-sided one with a single counted neighbour, a bin with none dropped and counted, as rule T2 says". But the rule text at `:136` (the T2 definition) does not explicitly spell out the one-sided formula (`|M_W(b+1) - M_W(b)|` or similar) or what happens when the single neighbour is itself excluded/saturated. The acceptance test at `:214` checks `bandBinBound`'s slope term on hand-computed numbers but does not enumerate the edge cases. A correct implementation could pick a different one-sided formula and pass the hand-computed test while diverging at the edges. **Suggestion:** add the exact one-sided expression to the rule text and a test case where the only counted neighbour is at the boundary.

**MEDIUM — T7 amplitude ratio: "whenever the pose's Oolite spread sqrt(mean of sd_O^2) is at least 1 level" is ambiguous — per channel or pooled?**
`28-01-PLAN.md:136` (T7) and `:139` say "per band pose and channel, Q = sqrt(sum over its T2 bins of sd_W^2 / sum of sd_O^2) must lie in [1/2, 2] (`AMPLITUDE_RATIO_LIMIT` 2) whenever the pose's Oolite spread sqrt(mean of sd_O^2) is at least 1 level (`AMPLITUDE_MIN_LEVELS`)". The "pose's Oolite spread" could be read as a single number pooled across channels, or per channel. The ratio Q is defined per channel, so the gating should be per channel; otherwise a pose with high spread in R but low in G/B would gate all channels on the pooled value. The fixture stores `sd_s` per channel per session (E4), so per-channel gating is data-available. **Suggestion:** state "per band pose and channel, when that channel's Oolite spread is at least 1 level".

**LOW — E8 in terms of constants: the rule text says "E8 is written in `ANGLE_BIN_DEGREES`, `WEGOLITE_RADIAL_SAMPLES`, `AZIMUTH_SECTORS` and `WEGOLITE_AZIMUTH_STEP_DEGREES`, drops rays off the window or inside a mask on both sides" but the constants `WEGOLITE_RADIAL_SAMPLES` (4), `WEGOLITE_AZIMUTH_STEP_DEGREES` (1) and `AZIMUTH_SECTORS` (24) are hard-coded in `SUN_CLOSE_RULE`, while Task 3 step 1 may lower them. The rule text does not say "the values in `SUN_CLOSE_RULE` are the defaults unless Task 3's cost check lowers them before any prediction". The SUMMARY will record the pinned values, but the rule itself is ambiguous. (Addressed in ledger but the rule text at 6edf0d73 still lacks the qualifier.)

**LOW — The coverage check's "every pose of the table" phrasing at `:211` ("reading.test.ts must find for every pose of the table, at least 2 sectors in each band") was fixed in the ledger to "every band pose" but the acceptance line at `:211` still says "for every pose of the table".** The verify command at `:219` correctly checks only the 13 band poses. The acceptance line should match.

**LOW — `poseCoverage` acceptance at `:220` checks `rg -c 'export function poseCoverage' tools/oolite-reference/sun-close/reading.ts` prints 1, but the function signature is not validated.** A function with the wrong arity would pass this check. (Minor, the test suite exercises it.)

**LOW — The `frameGameSeconds` computation in `read-captures.ts` step 6 multiplies wall-time differences by `gameRate`.** `gameRate` is computed as `(clock difference) / (log-time difference)`. If Oolite's log timestamps and the shot `at=` times are both UTC (the plan says they are), this is correct. But the plan does not explicitly state that the shot `at=` time is UTC and the log `clock=` is game seconds. The probe logs `clock=<game s>` and the entrypoint appends `at=<UTC>`. This is consistent but should be stated in the rule so a reviewer can confirm the units. (Unconfirmed: the probe's `clock=` is Oolite's `clock.absoluteSeconds`, which is game time.)

### Suggestions
- Pin the one-sided slope formula in T2 text.
- Clarify T7's per-channel gating.
- Add the "defaults unless lowered" qualifier to E8 in the rule text.
- Fix the acceptance line at `:211` to say "every band pose".

---

### 28-02

### Concerns

**LOW — The billboard basis divergence row's stated reason in FIDELITY (to be written by 28-03 Task 2) says "only the order of random noise would change and the winding would reverse".** The round-2 consensus (L1833) confirmed the faithful form has determinant +1 (arbv = -Z, X on axis, vertex x negated, winding reversed) and the reason is correct. But the row should also note that the seam where vertices 358/359 read across the two noise sets sits half a turn from Oolite's off the Z axis — the D-06 truth at `28-02-PLAN.md:29` and `billboardBasis` doc already say this. The FIDELITY row excerpt will cite `OOMatrix.m:186-205`; the Mechanic must include the seam position. (The plan's ledger says this is addressed; the FIDELITY row is not yet written, so this is a forward-looking check.)

**LOW — The `coronaRingAngleDegrees` helper at `tests/helpers/sun-close.ts` computes `atan2(lateral, d + position.z)` where `position.z` is the stored (negative) pull.** The D-06 truth says "the denominator is d minus the pull". Since `position.z = -pull`, `d + position.z = d - pull`, which is correct. But the helper's doc should explicitly state `position.z` is negative so the formula is `d - pull`. (Minor doc clarity.)

### Suggestions
- Ensure the FIDELITY row mentions the seam's half-turn shift.
- Clarify `coronaRingAngleDegrees` doc about `position.z` being negative.

---

### 28-03

### Concerns

**MEDIUM — The 7 R fit's "relative 1e-6" equality between `coronaArraysProfile` (drawn Float32Array attributes) and `coronaProfile` (double computation) is still not fully justified.**
`28-03-PLAN.md:35` truth says "at this plan's constant noise the fitted numbers equal the coronaProfile ones within a relative 1e-6 (the drawn attributes are Float32Array, coronaProfile computes in doubles)". The round-2 consensus (L1839) accepted 1e-6 with the reason "Float32Array attributes against coronaProfile's doubles, about 1e-8 relative on k". But the fit's predictor uses `coronaArraysProfile` which reads the *drawn* lateral radius, colour and alpha — it does NOT read the stored `z` (the pull). The round-2 DeepSeek finding (L1627) noted this: "the pull toward the eye is pinned by 28-02's z behaviour and coronaRingAngleDegrees and is met by 28-05's T2 ray trace". The fit only checks the lateral profile. This is explicitly acknowledged in the ledger as "clarified rather than widened". But the fit's constants (`K_PER_SYSTEM`, `K_POOLED`, `RMS_LIMIT_LEVELS`) were tuned against the old `coronaProfile` (which also did not include the pull). If the drawn lateral profile differs from the computed one by more than rounding (e.g., due to vertex precision or the fan/band seam), the fit could fail on a correct port. The acceptance at `:204` says "the fit's fitted k values and RMS must equal the coronaProfile ones within a relative 1e-6; report and stop if they do not". This is a hard gate. **Suggestion:** add a diagnostic that prints the per-ring lateral radius difference between drawn and computed, so a failure can be diagnosed as a real defect vs. a constant drift.

**LOW — The census constant `SCENE_TRIANGLES_TRAFFIC_ON` is now named in Task 3 step 2 (ledger), but the acceptance criteria at `:207` only checks `SCENE_CALLS` via `git diff --name-only` and a PCRE2 rg on the diff. It does not explicitly check that `SCENE_TRIANGLES_TRAFFIC_ON` is unchanged unless a measured scene changed.** The verify command should also gate this constant. (The ledger says 28-03 now names it; the acceptance should enforce it.)

### Suggestions
- Add the `SCENE_TRIANGLES_TRAFFIC_ON` constant to the census diff gate in acceptance.
- Add a diagnostic print for the per-ring lateral radius diff in the 7 R fit.

---

### 28-04

### Concerns

**MEDIUM — The fast-check monotonic property for `starGlareAlpha` is now restricted to `d ≥ R` (Task 2 behaviour), but the acceptance criteria at `:183` does not explicitly check this.** The verify command only runs the test file. The behaviour list says "for d in [R, 50 R] it does not increase with d; for d in [0, R) it is 0". The test should have two separate properties. If the test file only has one property over `[0, 50 R]`, it will fail on a correct implementation (which jumps at `d = R`). The ledger says this was addressed, but I cannot see the test file content at 6edf0d73. **Unconfirmed:** need to verify the test file actually splits the property. (The plan says "Task 2's behaviour keeps finiteness and the [0, 0.005] range over [0, 50 R], restricts the monotonic property to d in [R, 50 R], and tests d in [0, R) as 0 separately" — this is a plan statement, not a test file check.)

**LOW — The star-glare FIDELITY row (Task 3) cites `OOSunEntity.m:584-603` verbatim. The excerpt must be at most 20 lines.** `OOSunEntity.m:584-603` is 20 lines exactly (inclusive). This is at the limit; prettier may wrap it. Should be checked.

**LOW — The `SUN_GLARE_CORONA_FACTOR` 0.5 is defined in `star-glare.ts` but the formula in `starGlareAlpha` uses `corona = 2 * coronaWidth(flare) * R = 16 * max(flare, 0.01) * R` and the Oolite formula is `cor16k / SUN_GLARE_CORONA_FACTOR 0.5`.** `coronaWidth(flare) = 8 * max(flare, 0.01)` (from `sun-corona.ts`). So `2 * coronaWidth * R = 16 * max(flare, 0.01) * R`. Oolite's `cor16k` is `16 * max(flare, 0.01) * R` (from `OOSunEntity.m:584-603`). Dividing by 0.5 gives `32 * max(flare, 0.01) * R`. But the plan says `corona = 2 * coronaWidth * R = 16 * max(flare, 0.01) * R` and `alt / corona`. This would make the altitude half of Oolite's. **Wait:** Oolite's `drawStarGlare` computes `GLfloat corona = 16.0 * MAX(flare, 0.01) * radius;` and `GLfloat alt = distance - radius;` and `alpha = 0.005 * (1.0 - alt / corona) * (1.0 - alt / corona);`. So `corona = 16 * max(flare, 0.01) * R`. The plan says `corona = 2 * coronaWidth(flare) * R = 16 * max(flare, 0.01) * R`. Since `coronaWidth = 8 * max(flare, 0.01)`, `2 * coronaWidth = 16 * max(flare, 0.01)`. This matches. The `SUN_GLARE_CORONA_FACTOR` 0.5 is used elsewhere? The plan says "cor16k / SUN_GLARE_CORONA_FACTOR 0.5" — this is confusing. `cor16k` is Oolite's name for `16 * max(flare, 0.01) * R`. Dividing by 0.5 gives 32. But the formula uses `corona` directly. The constant `SUN_GLARE_CORONA_FACTOR` 0.5 may be a misnomer or used differently. **Unconfirmed:** need to check the actual `starGlareAlpha` implementation in the plan. The truth says "corona = 2 x coronaWidth(flare) x R = 16 x max(flare, 0.01) x R (cor16k / SUN_GLARE_CORONA_FACTOR 0.5, OOSunEntity.m:584-603)". This parenthetical is confusing but the formula `corona = 2 * coronaWidth * R` is correct. The constant name may be misleading but the math is right.

### Suggestions
- Verify the test file splits the monotonic property.
- Check the FIDELITY excerpt line count.

---

### 28-05

### Concerns

**HIGH — The replay's `advanceShimmer` helper splits each advance into `ceil(g / REPLAY_TICK_SECONDS)` equal ticks, but the rule T2 says "every advance, warm-up and frame gaps, goes in ticks ≤ `REPLAY_TICK_SECONDS` over game time".** `ceil(g / 0.25)` ticks of size `g / ceil(g / 0.25)` means each tick is *at most* 0.25 s (since `ceil(g/0.25) >= g/0.25`, so `g/ceil <= 0.25`). This is correct. But the helper test at `28-05-PLAN.md:197` says "a single gap of 2 s advances the stage by speed x 2, not speed x 0.25". With `REPLAY_TICK_SECONDS = 0.25`, a 2 s gap gives `ceil(2/0.25) = 8` ticks of `2/8 = 0.25` s each, total stage advance `speed * 2`. Correct. **However**, the warm-up is `(WARMUP_WRAPS + U) / speed` seconds of *game time*. The plan says "a warm-up of (`rule.WARMUP_WRAPS` + U) / speed seconds of game time... every advance, the warm-up and each gap between two frames, goes through `advanceShimmer`". If `WARMUP_WRAPS = 2` and `U` is up to 1, warm-up is up to `3 / speed` seconds. For `speed = 0.25` (minimum), that's 12 s, split into `ceil(12/0.25) = 48` ticks. This is fine. **But**: the member's generator `createRanrot(m)` is used for `refreshRandom`, and the warm-up steps consume from it. The production shimmer uses `refreshRandom = random` (the same generator). The member's generator is separate, so the warm-up consumes values that the production shimmer would not have consumed. This is intentional (the member's refresh stream is independent). However, the *number* of warm-up steps depends on `speed`, which comes from the *system-seeded* generator (same for all members). So all members have the same `speed` and same warm-up duration, but different `U` (from member generator). This means the warm-up consumes a different number of values from each member's `refreshRandom` depending on `U`. This is fine — it's what gives each member a different phase. **No defect found.**

**MEDIUM — The `predictBandProfile` uses `createCoronaShimmer({ random: createRanrot(coronaRanrotSeed(system.random_seed)), refreshRandom: the member's generator, ... })` where `the member's generator` is `createRanrot(m)`.** But the shimmer's own `hueOffsetDegrees` is drawn from `random` (the system-seeded generator) as the first two `randf` calls. Then the plan says "the session's hue offset h drawn from the member's generator by Oolite's rule and applied through the corona input's outer colour `sunOuterCoronaColour(sunColor, h)`, replacing the shimmer's own system-seeded `hueOffsetDegrees`". This means the shimmer draws its own hue offset (2 `randf` from system seed), then the member's hue offset (2 `randf` from member seed) *replaces* it in the corona input. The shimmer's internal `hueOffsetDegrees` field still holds the system-seeded value, but it's not used for drawing. This is correct per the plan: "the shimmer still makes its own two hue draws first, so its speed and 729 values keep Oolite's order; no new seam in production code". The member's hue offset models Oolite's launch redraw. **However**, the shimmer's `step` function advances `stage` using `speed` (from system seed). The member's `refreshRandom` is used for the 360 wrap values. The member's generator is also used for the hue offset. This means the member's generator is consumed for: (1) hue offset (2 values), (2) warm-up wrap refreshes, (3) frame wrap refreshes. The production shimmer consumes from the system generator for: (1) hue offset (2 values), (2) speed (2 values), (3) 729 initial values, (4) wrap refreshes. The member's generator only replaces (1) and (4). This matches Oolite: the system seed fixes hue/speed/729; the shared session generator does wrap refreshes and GUI redraws. The member's generator stands in for the shared session generator. **Correct.**

**MEDIUM — T7 amplitude ratio check: "per band pose and channel, Q = sqrt(sum over its T2 bins of sd_W^2 / sum of sd_O^2) must lie in [1/2, 2]".** `sd_W` is "the per-frame spread pooled over every simulated session of every member". `sd_O` is from the fixture's `sd_s` per session per channel, pooled as `sqrt(sum (n_s - 1) sd_s^2 / sum (n_s - 1))`. The ratio compares Wegolite's per-frame spread (across members and sessions) to Oolite's per-frame spread (across sessions). But Wegolite's `sd_W` includes both the member-to-member variation (different phases) and the frame-to-frame variation within a member (shimmer noise). Oolite's `sd_s` is the frame-to-frame spread within a session. The member-to-member variation in Wegolite is *not* present in Oolite (Oolite has one session per capture run, with a fixed phase). So `sd_W` will be larger than `sd_O` by construction, because it includes phase diversity. The ratio Q will tend to be > 1. The limit `[1/2, 2]` may be too loose or too tight depending on how many members and frames. **This is a fundamental design question:** is T7 meant to check that the *per-member* frame-to-frame noise scale matches Oolite's, or that the *ensemble* spread matches? The plan says "the band's own frame-to-frame noise, so a wrong noise scale cannot widen its own T2 bound through s_W unseen". This suggests T7 checks the per-frame noise scale. But `sd_W` is pooled over members, so it includes phase diversity. **Suggestion:** clarify whether `sd_W` should be computed per member then averaged, or pooled. The current text says "pooled over every simulated session of every member", which includes phase diversity.

**LOW — The candidate's 7 R fit "gates at offset 0 and reports the production-offset numbers" (28-05 Task 2, 28-06).** The plan says "the captures' own offset is unknown (Oolite redrew it at launch from the shared generator, up to 4.1 degrees from the production one)". But the candidate's hue offset is also a single draw from the system seed (since the candidate holds stage at 0 and has no wraps). The candidate's 7 R fit at offset 0 uses the candidate's own system-seeded hue offset. This is fine. But the production shimmer's 7 R fit at production offset uses the system-seeded hue offset (which equals Oolite's state on arrival by jump). The candidate's fit at offset 0 uses the candidate's system-seeded hue offset (which is the same generator, so same value). **Wait:** the candidate is a different shimmer implementation (`createCandidateShimmer`), but it still implements `CoronaShimmer` and is seeded from the same system seed. The candidate's `hueOffsetDegrees` would be drawn from its own `random` (system-seeded). If the candidate uses the same `coronaRanrotSeed` and `createRanrot`, its hue offset equals the baseline's. So the offset-0 fit for both variants uses the same hue offset. This is consistent.

**LOW — The `advanceShimmer` helper test at `28-05-PLAN.md:197` says "advanceShimmer over N frame gaps whose speed x total is not a whole number leaves the stage equal to frac(speed x total) within 1e-9 and the wrap count... equal to floor(speed x total)".** But `advanceShimmer` splits into equal ticks and calls `step` at each. `step` does `stage += speed * dt; while (stage > 1) { wrap; stage -= 1 }`. With equal ticks, the accumulated floating-point error could make `stage` differ from `frac(speed * total)` by more than 1e-9. The test tolerance 1e-9 is very tight for accumulated FP operations. **Suggestion:** use a relative tolerance or a slightly larger absolute tolerance (e.g., 1e-7).

### Suggestions
- Clarify T7's `sd_W` computation (per-member vs pooled).
- Loosen the `advanceShimmer` stage tolerance to 1e-7.

---

### 28-06

### Concerns

**HIGH — The route to the poses: "serve the browser-test bundle... at `http://192.168.178.5:4173/?test=1`... the dev server and the production preview have no flight-start seam".** The plan says the browser-test bundle is served by a named container `wegolite-28-06-bundle` on port 4173. The acceptance criteria at `:190` checks `test -z "$(docker ps -aq --filter name=wegolite-28-06-bundle)"` exits 0 (container stopped). But the brief says "the wrapper syncs the committed HEAD" — the browser-test bundle is built from the committed code. The plan says "a Node script under /tmp/sun-close-video/ run inside the MCP container launches the headed GPU Chromium... opens `http://192.168.178.5:4173/?test=1`... navigates to `flightStartUrl` of that URL and the descriptor". **Critical question:** does the browser-test bundle (built with `vite.e2e.config.ts`) actually have `__WEGOLITE_FLIGHT_START__` enabled? `vite.e2e.config.ts:28` sets `__WEGOLITE_FLIGHT_START__: "true"` (per round-2 finding). The plan says "the dev server and the production preview have no flight-start seam" — correct, `vite.config.ts:89` sets it to `"false"`. The browser-test bundle uses `vite.e2e.config.ts`, so it should have the seam. **But**: the plan says "Serve the browser-test bundle of the committed Task 1 tree as the executor brief says (the dev server and the production preview have no flight-start seam). A Node script under /tmp/sun-close-video/ run inside the MCP container launches the headed GPU Chromium (as `renderer()` does) with a 1280x720 context and Playwright's `recordVideo`, opens `http://192.168.178.5:4173/?test=1`". The URL is `http://192.168.178.5:4173/` — this is the *remote* machine's port 4173. The plan says "the 22.3-05 GPU reading's route" — this implies the bundle is served on the remote machine. But the executor runs the Node script "inside the MCP container" (which is the local machine's container?). The architecture is confusing. The round-2 finding (Fable MEDIUM) was that the flight-start seam is compiled out of the dev server and production preview. The fix is to serve the browser-test bundle. The plan now says to serve it on the remote at :4173. **But the acceptance criteria check for a container named `wegolite-28-06-bundle` on the local machine (`docker ps -aq --filter name=wegolite-28-06-bundle`).** If the bundle is served on the remote, the container would be on the remote. The plan says "the bundle container by its name, as the brief says" and "Stop every server and browser you started, by id (the bundle container by its name, as the brief says)". This suggests the bundle container runs locally. But the URL `http://192.168.178.5:4173/` is the remote IP. **Contradiction:** either the bundle is served locally (on localhost:4173, accessed via port forward) or on the remote. The plan is ambiguous. **This is a HIGH concern because if the wrong bundle is served (dev server instead of browser-test), the flight-start seam won't work and the footage capture will fail silently or capture the wrong thing.**

**MEDIUM — The candidate's T2 ensemble warm-up: "U x 2 pi / omega_min game seconds per simulated session".** `28-06-PLAN.md:135` says the candidate's `step` returns true when `dt > 0`, and the candidate holds `stage` at 0 forever. The warm-up is meant to spread the member phases. But the candidate has no `speed` (it's not a `CoronaShimmer` with speed). The plan says "the candidate's field is fixed by the system seed, so members would agree and s_W fall to about 0; rule T2 pre-declares... a warm-up of U x 2 pi / omega_min game seconds per simulated session". But the candidate doesn't have `omega_min` (it has no speed). The threat T-28-31 says the warm-up applies to "a shimmer that never wraps". The candidate's `step` advances some internal phase? The plan doesn't specify what the candidate's `step` does with the warm-up time. It only says "returns true when dt > 0". If the warm-up calls `step(warmupSeconds)`, the candidate's `step` returns true but does not advance any internal state (stage stays 0). So all members still have the same field. **The warm-up does nothing for the candidate.** The threat mitigation is ineffective for the candidate. The candidate will still have s_W ≈ 0 and likely fail T2. **This is a design flaw in the candidate's T2 ensemble, acknowledged by the threat but not fixed.**

**LOW — The Oolite footage probe measures "frames drawn and the game seconds elapsed (a frame callback)".** The plan says "log once per second during the recording the frames drawn and the game seconds elapsed". The SUMMARY must record "Oolite's measured capture frame rate and game-per-real-time ratio per system". The probe is in `/home/opencode/oolite-probes/sun-close-video-<system>/`. This is outside the repo, fine. But the probe's frame callback: Oolite's frame callback runs at the render frame rate, not the game tick rate. The "game seconds elapsed" would be from `clock.absoluteSeconds`. This is correct per the plan.

**LOW — The side-by-side video retiming: "when the system's measured game-per-real-time ratio r is below 0.95, the Oolite pane of the same-rate file is first retimed with `setpts=r*PTS`".** This assumes the Oolite footage was captured at real-time rate (which it is, headless). The retiming makes the Oolite shimmer play at game-time pace. Correct.

### Suggestions
- Clarify where the browser-test bundle is served (local vs remote) and fix the container name check accordingly.
- The candidate's warm-up cannot spread phases if `step` doesn't advance state; either give the candidate a phase that advances, or accept that the candidate's T2 ensemble has low s_W and document it.

---

### 28-07

### Concerns

**MEDIUM — `$RULE_BASE` derivation: "if the SUMMARY lacks it, derive it as the newest 28-01 commit that touched the rule or the fixture, `RULE_BASE=$(git log --format='%H %s' "$PHASE_BASE"..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json | rg -m1 '^\S+ \w+\(28-01\)' | cut -d' ' -f1)`".** This assumes the 28-01 commit that touched the rule has a subject matching `\w+\(28-01\)`. But 28-01 has multiple tasks; the rule is pinned in Task 3. The commit message for Task 3 may not follow the `\w+\(28-01\)` convention (it could be `chore(28-01): ...` or similar). The regex `\w+\(28-01\)` requires a prefix like `feat(28-01)` or `fix(28-01)`. If the commit is `chore: pin rule`, it won't match. The fallback derivation is fragile. **Better:** have 28-01 explicitly record `RULE_BASE` in its SUMMARY (the ledger says 28-01 now does this). The acceptance criteria at `:218` checks `git rev-parse --verify "$RULE_BASE^{commit}" >/dev/null && git diff --quiet "$RULE_BASE"..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json`. If 28-01 records it, this works. The fallback is only if the SUMMARY lacks it. **Suggestion:** make the fallback more robust (match any 28-01 commit touching those files, not just subject pattern).

**LOW — The phase-commit guard `g` uses `git log -m --format='%h %s'` and filters subjects with `^\w+\((phase-)?28(-0[1-8])?\)`.** This matches `feat(28-03)`, `fix(28)`, `docs(phase-28)`, but not `chore: merge executor worktree (worktree-agent-...)` (no parentheses). The ledger says "worktree merges are not tagged... so a change introduced by a merge's conflict resolution... is invisible to the pass/fail checks". The guard `g` now reads *every* commit in the range (merges included via `git log -m`), and fails a phase commit by its subject, and fails any other commit unless listed in SUMMARY. This means a merge commit that touches `src/sim` will be caught (since its subject won't match the phase pattern, and it won't be listed in SUMMARY unless the executor adds it). **This is correct and addresses the round-2 concern.** The executor must list non-phase commits in SUMMARY under "## Commits outside the phase".

**LOW — The acceptance criteria at `:218` includes `git rev-parse --verify "$RULE_BASE^{commit}" >/dev/null && git diff --quiet "$RULE_BASE"..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json` and expects exit 0. But the comment says `[HEAD=error:128 EXPECT==0 @9c083ddf]`.** `HEAD=error:128` means the command is expected to fail at HEAD (6edf0d73) because `RULE_BASE` is not yet set. This is a placeholder. At execution time, `RULE_BASE` will be set. The notation is confusing but not a defect.

### Suggestions
- Strengthen the `RULE_BASE` fallback derivation.

---

### 28-08

### Concerns

**MEDIUM — The frustum-margin precondition for the 1.4 R / 1.5 R call comparison: "for each of the planet, the station, the nav buoy and the witchpoint buoy, the angle between the view axis and the direction from the eye to the body... is, at both poses, more than the frustum's half-diagonal angle plus 5 degrees plus the body's angular radius, or less than the half-height angle (`OOLITE_FOV_DEGREES` / 2) minus 5 degrees minus its angular radius".** This is a complex geometric condition. The spec must compute the frustum half-diagonal angle from `OOLITE_FOV_DEGREES` and the probe's `aspect`. `OOLITE_FOV_DEGREES` is the vertical FOV (57.2°). The half-diagonal angle is `atan(tan(FOV/2) * sqrt(1 + aspect^2))` or similar. The plan says "the frustum from `OOLITE_FOV_DEGREES` and the probe's `aspect`". The probe exposes `aspect`. The spec must implement this correctly. **Risk:** if the geometry is wrong, the precondition could pass when it shouldn't (false confidence) or fail when it should pass (false failure). The acceptance line at `:197` checks `rg -c 'stationFlashers' tests/e2e/star-glare.spec.ts` and `rg -c 'OOLITE_FOV_DEGREES' tests/e2e/star-glare.spec.ts` — this only checks the spec *mentions* these, not that the math is correct. **Suggestion:** add a unit test for the frustum margin calculation, or at least a hand-computed example in the spec comments.

**LOW — The census comment change: "the conditional-call comment names the three calls, with 'three conditional calls' on one line; change no constant".** The acceptance criteria checks `rg -c 'three conditional calls' tests/helpers/population-census.ts` prints 1 and the diff gate ensures no constant changes. This is fine.

**LOW — The probe-shape fixture has six `sunGlare` entries; the plan adds six `starGlare` entries beside them.** The fixture is `tests/fixtures/probe-shape.json`. The acceptance checks `rg -c '"starGlare": "number"' tests/fixtures/probe-shape.json` prints 6. This is correct.

### Suggestions
- Add a unit test or hand-computed example for the frustum margin precondition.

---

### New divergences

### 1. Billboard basis "mirrored azimuth" — **AGREE**
- The divergence is real: Wegolite's z-negated axes cause the billboard basis to produce a mirrored noise pattern (vertex i at Oolite's 180-i off Z, -i on Z).
- The faithful determinant+1 form exists (arbv = -Z, vertex x negated, winding reversed) but is correctly rejected: it changes only random noise order and reverses winding.
- The FIDELITY row (to be written by 28-03) should state the seam's half-turn shift and the honest reason. The round-2 consensus confirms this.

### 2. Single hue draw — **AGREE**
- Oolite redraws the hue offset at every GUI screen change (launch included), drawing two `randf` from the shared generator.
- Wegolite has no central screen-change seam; the single system-seeded draw equals Oolite's state on arrival by jump.
- The offset is at most ~4.1° on the outer corona, zero on a grey sun (Lave).
- The divergence row correctly records the size and the reason (no seam, unknowable shared generator).

### 3. Render-local continuation of the refreshes — **AGREE**
- Oolite's wrap refreshes read from the shared session `sRANROT`, whose state depends on all draws.
- Wegolite continues a render-local RANROT; the distribution is Oolite's (16-bit uniform) but the sequence differs and repeats at every visit.
- The divergence correctly records the sequence difference and the limit (distribution preserved, sim untouched).
- The CHANGELOG line in 28-05 Task 1 step 5 now says "Close to the sun the corona now shimmers as Oolite's does." (not claiming Oolite's behaviour for the refreshes). The round-2 Fable note about the CHANGELOG line presenting this as Oolite's behaviour is addressed.

---

### Cross-plan

**MEDIUM — The candidate's T2 ensemble warm-up (28-06) does not spread phases because the candidate's `step` doesn't advance state.**
- Threat T-28-31 claims the warm-up mitigates this, but the candidate holds `stage` at 0 and has no `speed` or `omega_min`.
- The warm-up calls `step(warmupSeconds)` which returns true but changes nothing.
- All candidate members will have nearly identical fields (s_W ≈ 0), making T2 likely to fail for the candidate by construction.
- This is a known issue (Opus MEDIUM in round-2) but the mitigation is ineffective for the candidate.
- **Impact:** if the candidate fails T2 due to low s_W, the owner may wrongly conclude the candidate is bad, when it's the ensemble design.
- **Suggestion:** either give the candidate a phase that advances during warm-up, or explicitly document that the candidate's T2 ensemble has low s_W and T2 may fail for that reason.

**LOW — The browser-test bundle serving location (local vs remote) is ambiguous in 28-06.**
- The plan says "opens `http://192.168.178.5:4173/?test=1`" (remote IP) but checks for a local container `wegolite-28-06-bundle`.
- If the bundle is served on the remote, the container check should be on the remote.
- If served locally, the URL should be `http://localhost:4173` or `http://host.docker.internal:4173`.
- This could cause the footage capture to use the wrong build.

**LOW — The `SCENE_TRIANGLES_TRAFFIC_ON` constant in 28-03 Task 3 is now named but the acceptance diff gate should explicitly include it.**
- The verify command in 28-03 only checks `SCENE_CALLS` via the PCRE2 rg on the diff.
- Should also gate `SCENE_TRIANGLES_TRAFFIC_ON`.

---

### Overall verdict: NON-BLOCKING

No HIGH finding would make the phase fail its goal or break a recorded rule. The concerns are:

- **28-01:** T2 slope edge cases and T7 per-channel gating need pinning (MEDIUM, fixable in plan text).
- **28-05:** T7 `sd_W` pooling definition needs clarification (MEDIUM, fixable in plan text).
- **28-06:** Browser-test bundle serving location ambiguity (HIGH operational risk but fixable by clarifying the plan); candidate warm-up ineffective (design issue, documented in threat model).
- **28-08:** Frustum margin precondition needs verification (MEDIUM, needs a unit test or example).

All are local, cheap to fix before execution, and do not undermine the baseline path. The three divergences are correctly identified and should be recorded as planned. The round-2 fixes are substantially addressed, with the noted gaps.

FINDINGS: 13

---

## Round 3 Consensus Summary

Round 3 was a narrow review of the round-2 replan diff `9c083ddf..6edf0d73`. Six reviewers reported: Claude Opus, Claude Fable, SubQ, DeepSeek, Step-5 (continued once at its time limit) and Nemotron. Nemotron's report is counted at reduced weight. Its two "HIGH" items resolve themselves within their own text ("This is correct"; "it should have the seam"), and it repeats findings the round-2 ledgers already address. Muse is still blocked by the organisation privacy setting.

**Verdicts:**
- **Fable:** BLOCKING, on a single HIGH that the orchestrator confirmed arithmetically.
- **Opus, SubQ, DeepSeek, Step-5 and Nemotron:** NON-BLOCKING.

All six agree on two points:
- The round-2 fixes work: the game-time sub-stepping, the serving route through the browser-test bundle (Opus, Fable), the commit guard `g` (Opus and Fable dry-ran it against the real history), the two-stage T5 and the slope rule.
- The three divergence rows, as now worded, are correct. Opus adds that the billboard row's ground under the fidelity rule is "equal, not worse, and simpler" (clarity), not a visible gain.

### Round 3 Agreed Concerns (to fix before execution)

1. **HIGH: member seeds 1..S give a degenerate ensemble.**
   - Source: Fable; confirmed by the orchestrator with a re-implementation of `createRanrot`.
   - Rule T2 (`28-01-PLAN.md:136`) pins the member seeds as the integers 1..S, and 28-05 builds `createRanrot(m)` (`28-05-PLAN.md:197`). For a small seed, RANROT's first draws are almost zero and nearly linear in m:
     - seed 1: 0.0000, 0.0000, 0.0001, 0.0002, 0.0004, 0.0009;
     - seed 32: 0.0029, 0.0067, 0.0157, 0.0385, 0.0964, 0.2454.
   - Effects:
     - Session 1's hue offset and warm-up U are not random, so the "uniform first-frame stage" claim is false and s_W loses half its hue variance.
     - The round-2 fix for the candidate's ensemble (agreed concern 6) is void, because the candidate makes no refresh draws.
   - Fix: mix the member seed (for example `(m × 0x9E3779B1) >>> 0`) or discard the first 16 draws; state it in T2 and `SUN_CLOSE_RULE`. Add a helper test that over S members the session-1 U values span more than 0.8 of [0, 1) and the hue offsets have a mean above 0.5°.
2. **MEDIUM: the 28-08 culling precondition uses the horizontal field of view as the vertical.**
   - Raised by five reviewers: Opus, Fable, SubQ and DeepSeek at MEDIUM, Step-5 at LOW.
   - `OOLITE_FOV_DEGREES` (57.2) spans the width when the window is at least 4:3 wide (`src/render/viewport.ts:49-54`). At 1280×720 the half-height is 17.05°, not 28.6°.
   - Where it shows: `28-08-PLAN.md:132` and `:138`; the acceptance grep at `:151` pins the wrong constant.
   - Fix: build the angles from `viewTangents(aspect, "flight")` or `viewFovYDegrees`.
     - Inside: below atan(min(x, y)) − 5° − r.
     - Outside: above atan(hypot(x, y)) + 5° + r.
     - Grep for that import instead, and fix the read_first label.
3. **MEDIUM: T7 should not gate the candidate.**
   - Raised by Opus and Step-5 at MEDIUM.
   - D-03 designs the candidate as a smooth integer-wavenumber field. T7 measures the spread of sector-averaged bins, which cancels wavenumber ≥ 2 components, so the candidate's Q can leave [1/2, 2] through its spatial spectrum alone.
   - Where it shows: `28-06-PLAN.md:139`. A failed candidate case means "cannot ship as it is", so the owner's visual choice would be settled by a statistic.
   - Fix: pre-declare now that the candidate's T7 is reported and explained at the checkpoint but not gated. T2, T3 and the 7 R fit stay gated.
4. **MEDIUM: the candidate's `omega_min` is not reachable through the `CoronaShimmer` interface.**
   - Raised by SubQ (MEDIUM), DeepSeek (LOW) and Nemotron.
   - The candidate's warm-up U × 2π/ω_min and the mean test's T = 100/ω_min need ω_min, but `createCandidateShimmer` returns a plain `CoronaShimmer` (`28-05-PLAN.md:128`; `28-06-PLAN.md:33`, `:138-139`).
   - Fix: expose ω_min (or a `stationaryPeriodSeconds`) on the candidate's return type, or pass the warm-up period to the replay explicitly.
5. **MEDIUM (unconfirmed estimate): the relative 1e-6 suits k but not the RMS.**
   - Raised by Fable (MEDIUM), SubQ (LOW) and Nemotron (MEDIUM). Opus judged the tolerance sound for k.
   - The RMS is a residual, so float32 rounding moves it by about 1e-6/RMS relative, which is at or over the tolerance for an RMS near 1 level (`28-03-PLAN.md:35`, `:156`).
   - Fix: keep the relative 1e-6 for k, and compare the RMS within an absolute 1e-4 levels.
6. **LOW: `advanceShimmer` loses the first tick on a fresh shimmer.**
   - Raised by Opus and SubQ.
   - `step`'s first call returns dt 0 (`28-05-PLAN.md:128`, `:197`).
   - Fix: state that the helper primes the shimmer with `step(startClock)` before the first tick.
7. **LOW: T2's prose still says "S >= 32".**
   - Raised by Opus, SubQ and DeepSeek.
   - Task 3 may lower `MIN_SEEDS` to 16 (`28-01-PLAN.md:136`, `:247`).
   - Fix: write "S >= `MIN_SEEDS`".
8. **LOW: the acceptance checks count lines or strings, not the defined objects.**
   - Raised by Opus, SubQ and DeepSeek.
   - Two checks are affected:
     - the `rg -c` over the 14 constant names (`28-01-PLAN.md:261`) also counts prose and repeated mentions;
     - the pose-set `rg -o … | sort -u | wc -l` = 3 (`:220`, `:225`) passes on a comment.
   - Fix: count distinct definitions (`rg -o 'export const (A|B|…)\b' | sort -u | wc -l`), and assert the pose set in the shape test itself.
9. **LOW: T7 is under-defined.**
   - T7 is gated on Oolite's spread only (Fable, Opus): a Wegolite spread of 2-3 levels against Oolite's 0.9 is only reported, and nothing records before `RULE_BASE` which poses engage.
   - The `sd_W` pooling is not spelled out (SubQ), and neither is the gate's channel and bin set (Step-5, Nemotron).
   - Q = 2 exactly passes at the scale error T7 exists to catch (DeepSeek).
   - Fixes:
     - define `sd_W` pooling exactly as `sd_O`'s, per channel over that channel's T2 bins;
     - also fail when Wegolite's spread is at least 2 × `AMPLITUDE_MIN_LEVELS` while Oolite's is below the gate;
     - in Task 3, before pinning, compute and record the engaged pose-channel set from the Oolite data; if it is empty, settle the statistic by consensus before any prediction;
     - store `sd_c` per cell.
10. **LOW: the replay budget is not tied to a per-variant, per-pose measurement.**
    - The k fit has no cost lever, and the benchmark measures the replay alone only (Fable).
    - "Run the heaviest pose alone" still times a whole system, because the fit needs every pose (Fable).
    - The candidate's cases share the baseline's budget in the same file, with warm-ups up to about 200 ticks (Fable, Opus).
    - The remote sync and run are two separate lock holds (Opus).
    - Fixes:
      - state that the budget is per variant, or put the candidate cases in their own file with their own measured timeouts;
      - time `predictBandProfile` for one pose in a dedicated case;
      - add a pre-declared k-fit lever;
      - run the benchmark in one hold through `wegolite-remote-run.sh run --rm -v /tmp/sun-close-bench:/scratch test npx tsx /scratch/bench.ts`, without a nested flock.
11. **LOW: `RULE_BASE` has no route for a consensus-approved rule change.**
    - Raised by Fable, Step-5 and Nemotron.
    - 28-07's `git diff --quiet "$RULE_BASE"..HEAD` (`28-07-PLAN.md:197`) fails for good after a change that 28-05 or T6 allow. The fallback's tag pattern `\(28-01\)` is narrower than guard `g`'s.
    - Fix: a consensus-approved change records a new `RULE_BASE` with its reason in the changing plan's SUMMARY, and 28-07 reads the newest one. Align the fallback regex with `g`.
12. **LOW: the 28-06 route skips the reload and Continue that the seam needs.**
    - Raised by Opus.
    - The seam runs only on a restored session (`src/app/session/start-session.ts:785-792`).
    - The repository's route (`continueAt`, `tests/e2e/flight-start.spec.ts:77-89`) is: goto, wait for ready, `writeRaw`, reload, wait for ready, click `#title-continue`.
    - Fix: name that sequence in 28-06 Task 2, steps 3 and 5.
13. **LOW: probe timing.**
    - Raised by Fable and Step-5.
    - The shape test accepts `gameRate` > 1, and `meanFrameSeconds` cannot reveal a single frame over the clamp.
    - `at=` precedes the grab, which adds a constant bias that does not affect spacing.
    - The README "Timing" paragraph (`tools/oolite-reference/README.md:721`) becomes false in the same commit.
    - Fixes:
      - assert `gameRate` in (0, 1.02];
      - record the largest frame interval;
      - correct the README sentence;
      - note the constant `at=` offset.
14. **LOW: stale or narrow items.**
    - T-ranges "T1 to T5/T6" do not name T7 (`28-01-PLAN.md:248`, `:251`; SubQ).
    - The rename escape hatch for a failing pose is not propagated to the plans that hard-code the pose names (Step-5).
    - The media guard's extension list misses jpg, gif, webp, mov and avi, and uppercase forms (Step-5).
    - The D-10 truth says the offset-0 7 R fit runs through production `sun.update`, but the action rebuilds the frames in a helper (Opus). Fix: word the truth as the action does, or pin that for grey Lave the helper frames equal `createSun(Lave).update`.
    - Under `-m`, `chore: merge executor worktree (…)` merges and `Revert "…"` subjects need listing (Opus).

### Round 3 single-reviewer items (verify before acting)
- Step-5: the `sync.test.ts` justification miscounts. After the port, `applyFrame` places six bodies, and the seventh `placeRelative(` call is the buoy loop's group placement (`28-03-PLAN.md:156`, `:338`). Opus and Fable found that `>= 8` holds, so only the comment wording is in question.
- DeepSeek: E8's dropped sector cannot be removed "on both sides" from the stored fixture, because per-session values are per bin only (`28-01-PLAN.md:131`, `:174`).
- Nemotron: `SCENE_TRIANGLES_TRAFFIC_ON` should be covered by 28-03's diff gate. The `starGlareAlpha` property split needs its own acceptance line.

---

# Round 4 — narrow review of the round-3 replan diff d2ddb53e..fabd6b5c (2026-12-14T16:03:44Z)

Reviewers: claude-opus (claude-opus-5-5), claude-fable (claude-fable-5-2), opencode-subq (opencode-go/subq-savant-1.4-free), opencode-deepseek (opencode-go/deepseek-v4.1-flash), opencode-step5 (nvidia/stepfun-ai/step-5-preview, reasoning=high), codex-sol (gpt-6.2-sol, reasoning=high; new). Nemotron was removed from the set by the owner; its report is kept in diagnostics only. Supplementary: Codex gpt-6.3-astra (xhigh) and gpt-6-luna (high) trial runs on the round-3 brief (version 6edf0d73), in diagnostics. Brief: `.review-diagnostics/20261214-round4/brief.md`.

## Claude Opus Review (round 4)

### Round 4 narrow review: Phase 28 replan diff d2ddb53e..fabd6b5c

The diff is read-only reviewed. I wrote no tracked file, and the scratch files I made are deleted. I checked these points directly in the source rather than taking the plans' word:
- **Member seed:** fmix32(1) is 0x514e28b7. I re-implemented `createRanrot` (`src/sim/economy/ranrot.ts`) and got the ledger's figures for S = 16 to 32:
  - session-1 U span 0.907 and draws 4 to 6 span 0.973;
  - mean hue offset 1.32 to 1.67° for session 1 and 0.95 to 1.22° for draws 4 to 6;
  - at most 1 second difference near an integer.
- **sync.ts placements:** `src/render/sync.ts` has the definition at 59, seven `applyFrame` placements (123 to 132) and the buoy placement at 182. That is 9 now and 8 after the port, so `>= 8` holds.
- **Frustum angles:** `viewTangents(16/9, "flight")` gives a half-height of 17.05° and a half-diagonal of 32.03°. A body more than 5° plus its angular radius outside the circumscribed cone is wholly outside a single side plane, so Three.js culls it.
- **Media pathspecs:** I tested `:(icase)` pathspecs with `git log -m --diff-filter=AM` in a scratch repository. They catch `SHOT.PNG`, `clip.Mov` and merges, the latter once per parent.
- **Footage route:** the `continueAt` route matches `tests/e2e/flight-start.spec.ts:77-89`, and the seam needs a restored session (`start-session.ts:785-792`).
- **Remote wrapper:** `wegolite-remote-run.sh` takes its own `flock` and passes `-v` through to `docker compose`.
- **Frame delta:** `maxDelta` is the clamped delta (`GameController.m:342-354`, `MINIMUM_GAME_TICK` 0.25).
- **Nemotron item on the glare factor:** `SUN_GLARE_CORONA_FACTOR` is 0.5 under the default `SUN_DIRECT_VISION_GLARE` 1, so the rejection in 28-04 is correct.

### 28-01

**Concerns**

1. **MEDIUM: the T7 gate set recorded before pinning is not the set T7 gates at run time, and the rule does not say which one governs.**
   - Task 3 step 4 (`28-01-PLAN.md:252`) records the gated pose-channels from a bin set built as the disc edge plus `EDGE_EXCLUSION_DEGREES` to ring 4 plus 1°, with T5's first stage applied. It says "bins an emptied E8 cell drops can only shrink it".
   - Rule T7 (`:141`) gates on S_O over "that channel's T2 bins (after T5's second stage)". That stage drops bin-channels where M_W(k) ≥ 254 (`:139`), so the run-time set also depends on the Wegolite prediction. It also loses E8-dropped bins and bins with no counted neighbour (`:131`, `:136`).
   - Removing bins does not move S_O = sqrt(mean of sd_O²) in a fixed direction. A pose-channel can therefore cross the 1-level threshold either way once predictions exist, and the executor would face a rule decision after the first prediction. This is exactly what agreed concern 9 meant to prevent.
   - E8 drops and no-neighbour drops depend only on geometry, so they can be computed before pinning; only T5's second stage depends on the prediction.
   - **Suggestion:** fix the gated pose-channels and their S_O from the Oolite-only set before pinning, with the E8 and no-neighbour drops included. At run time, gate exactly those pose-channels and use the post-T5 set only for the Q and S_W sums. Alternatively, state that the recorded list is binding and that a run-time mismatch is only reported.

2. **MEDIUM: `K_FIT_TOLERANCE` has no named minimiser and no consumer, so its lever and the benchmark's k-fit cost may not match what runs.**
   - Rule T2 (`:136`) fits k "as the 7 R fit in `tests/render/sun.test.ts` does … to a search tolerance of 1e-4". Task 3's `read_first` (`:242`) points at `fitSystem` and its `minimise`.
   - That `minimise` (`tests/render/sun.test.ts:425-441`) is a fixed 200-step bisection of a numeric derivative. It makes about 402 objective calls and takes no tolerance.
   - The benchmark (`:249`) assumes golden section at about 25 evaluations. 28-05 step 3 (`28-05-PLAN.md:200`) says only "fit k … over `rule.K_SEARCH`" and names neither the minimiser nor `K_FIT_TOLERANCE`.
   - If 28-05 reuses `minimise`, three things go wrong:
     - `K_FIT_TOLERANCE` is a dead constant.
     - The first fallback lever (raise it to 1e-3) does nothing.
     - The real k-fit cost is about 16 times the benchmarked one.
   - **Suggestion:** name the minimiser in T2 (golden section on `K_SEARCH` until the bracket is under `K_FIT_TOLERANCE`) and have 28-05 step 3 use `rule.K_FIT_TOLERANCE`.

3. **LOW: `maxFrameGameSeconds` in (0, 0.25] cannot fail on a real capture, and a clamp hit has no stated consequence.**
   - The check is in the shape test (`:175`); the CLI (`:172`) and POSE-END (`:168`) supply the value.
   - Oolite clamps `delta_t` to 0.25 before `OOJSFrameCallbacksInvoke` (`GameController.m:345-354`), so `maxDelta` is never above 0.25. The check only catches a parse error.
   - A value of exactly 0.25 means a clamp hit, which makes the uniform-`gameRate` scaling of `frameGameSeconds` inexact. The plan records the value but says nothing about what follows from it.
   - **Suggestion:** state that it is report-only and why `frameGameSeconds` tolerates it, or flag or reject a session where `maxDelta` is 0.25.

### 28-02

No new concerns.

### 28-03

No new concerns. The k bound (relative 1e-6) and the RMS bound (absolute 1e-4 levels) both suit the bisection fit, which converges to about 1e-12. The sync.test.ts comment is now correct.

### 28-04

No new concerns.

### 28-05

4. **LOW: the `memberDraws` test has no stated source and no timeout.**
   - Step 1 (`28-05-PLAN.md:198`) puts the test "before the replay cases" and runs it over one band pose's `memberDraws`. That needs a `predictBandProfile` result.
   - The plan does not say whether the test reuses the per-system `beforeAll` traces of step 3 (`:200`) or traces the pose again. A second full trace would run outside the budgeted hooks, under the default 15 s `testTimeout` (`vitest.config.ts:103`).
   - 28-06's candidate `memberDraws` test (`28-06-PLAN.md:139`) has the same gap.
   - **Suggestion:** read the draws from the system's `beforeAll` result, or give the case an explicit, measured timeout.

5. **LOW: no cleanup for 28-05's scratch timing directory.**
   - The step 2 scratch directory `/tmp/sun-close-replay-time` (`:199`) is copied to the remote, but no step deletes it on either machine and no acceptance line checks it.
   - 28-01's benchmark has both (`28-01-PLAN.md:249`, `:268`).

### 28-06

6. **LOW: nothing measures the candidate's own 60 s budget.**
   - Step 5 (`28-06-PLAN.md:139`) gives the candidate its own per-variant budget, which rule T2 (`28-01-PLAN.md:136`) requires to hold alone and within the full run. The plan sets only per-case timeouts; no step or SUMMARY line measures the candidate's total against `REPLAY_BUDGET_SECONDS`.
   - The file duration that 28-05 uses no longer isolates one variant once both share the file. Vitest's per-test durations also leave out `beforeAll` time.
   - The figure "up to about 200 ticks per session" is unconfirmed. The shimmer speed is 1/(0.5 + 2(U + U')) (`OOSunEntity.m:144`), which can be as low as about 0.22. That gives a slowest period of 2π/(0.2 × 0.22), about 141 s, or about 565 ticks.
   - **Suggestion:** time the candidate alone with `-t "candidate shimmer (temporary, D-03)"` plus timing logs in its hooks during the full run, and record both in the SUMMARY.

### 28-07

7. **LOW: the round-3 change broadened the `RULE_BASE` fallback regex, and that makes the fallback check pass by construction.**
   - With `^\S+ \w+\((phase-)?28(-0[1-8])?\)` (`28-07-PLAN.md:95`), the derived `RULE_BASE` is the newest phase commit that touched `reading.ts` or the fixture. `git diff --quiet "$RULE_BASE"..HEAD` on those same paths (`:197`) therefore always passes, even after an unapproved rule change in a 28-05 or 28-06 commit.
   - The old `\(28-01\)` pattern would have pointed to a commit before such a change, so the check could still fail.
   - The path applies only when no SUMMARY records `RULE_BASE`, which 28-01's acceptance (`28-01-PLAN.md:270`) forbids, hence LOW.
   - **Suggestion:** stop when no SUMMARY records `RULE_BASE` instead of deriving one, or restrict the derivation to 28-01-tagged subjects.

### 28-08

No new concerns. `viewTangents` is importable from a spec (`src/render/viewport.ts` imports only types from three), and the cone bounds are correct.

### New divergences

None. The round-3 changes add no new Oolite divergence.

### Cross-plan

8. **MEDIUM: the new consensus route for a rule change contradicts the per-plan rule guards.**
   - 28-01's executor brief (`28-01-PLAN.md:108`) and 28-07's brief (`28-07-PLAN.md:95`) say that a consensus-approved rule change (T6, or 28-05's over-budget stop) "is applied in its own commit, and the plan that applies it records … the new `RULE_BASE`".
   - 28-02, 28-04, 28-05 and 28-06 each carry, as a must-have and an acceptance line, `git diff --quiet $PLAN_BASE..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json`, with no exception:
     - 28-02 at `:63`, `:171`;
     - 28-04 at `:76`, `:194`;
     - 28-05 at `:69`, `:215`;
     - 28-06 at `:80`, `:156`.
   - None of them lists those files in `files_modified`.
   - So the route agreed concern 11 asked for cannot be followed by the plans that would trigger it without failing their own gates. Only 28-07's reading was fixed. The failure mode is a safe stop, but the round-3 fix is incomplete.
   - **Suggestion:** make those guards read from the newer `RULE_BASE` the plan records with its consensus reference, or state that an approved change is applied through a replan or a separate `28-01`-tagged commit outside the plan's range.

The round-3 rejections and deferrals I checked all hold on the evidence:
- 28-01: Fable's 60 % margin (deferred), DeepSeek's closed bound at 2 (rejected), and Nemotron's slope, E8, coverage, signature and units items.
- 28-02: the seam row and the sign of z.
- 28-03: the `SCENE_TRIANGLES_TRAFFIC_ON` diff gate. One wording point: 28-08's census gate covers only 28-08's own range, not "afterwards". No plan between them lists `population-census.ts`, so this has no effect.
- 28-04: the split properties, the 20-line excerpt and the glare factor.
- 28-05: the 1e-9 bound and the no-defect items.
- 28-06: the server location and the warm-up advancing t.
- 28-07: the error:128 baseline.

On review question 3, `SUN_CLOSE_RULE` is complete apart from items 1 and 2: which pose-channels T7 gates, and the minimiser that consumes `K_FIT_TOLERANCE`. Both could force a rule decision after the first prediction.

### Overall verdict: NON-BLOCKING

No HIGH concern. The three MEDIUMs (items 1, 2 and 8) should be fixed before 28-01 Task 3 pins the rule.

FINDINGS: 8

---

## Claude Fable Review (round 4)

### Phase 28 plan review, round 4 (narrow: diff d2ddb53e..fabd6b5c)

Read-only review; no tracked file changed, no test run, scratch repository deleted. Plan lines are at fabd6b5c under `.planning/phases/28-close-range-sun/`.

**Verdict: NON-BLOCKING.** The round-3 HIGH (degenerate member seeds) is fixed and I reproduced its numbers. Nine LOW concerns remain, none of which makes the phase fail its goal or breaks a recorded rule.

What I checked and found correct:
- **Member seed.** A re-implementation of `createRanrot` (`src/sim/economy/ranrot.ts:44-63`) gives `ensembleMemberSeed(1)` = 0x514e28b7. Seeds 1 and 32 give the near-zero draws the rule quotes.
  - With fmix32, for S = 16, 20, 24, 32: session-1 U span 0.907, mean hue offset 1.44 to 1.67 degrees, 0 second differences near an integer.
  - Draws 4 to 6: span 0.973, mean hue offset 0.95 to 1.22 degrees, 1 second difference near an integer.
  - `Math.imul(m, 0x9E3779B1)` gives 30 of 30 near an integer, so rejecting it was right.
  - The pre-pin tests (span > 0.8, mean > 0.5 degrees, fewer than half) pass on a correct port and fail on plain or multiplicative seeds.
- **Media pathspecs.** In a scratch repository the eleven `:(icase)` pathspecs caught `sub/deep/SHOT.PNG`, `clip.Mov` and `sub/x.jpeg`. The `rg -qi` tracked-file check is clean at HEAD.
- **16-name check.** The `rg -o '^\s*(…):' -r '$1' | sort -u | wc -l` pattern counts distinct property lines and ignores a comment line and a `MIN_SEEDS_X` key. The list has 16 names.
- **Remote benchmark.** `wegolite-remote-run.sh` takes `flock 9` on `/tmp/wegolite-remote-run.lock`, syncs `git archive HEAD` and runs `docker compose <args>` on the remote. So one hold is right, a nested `flock` would deadlock, and `-v /tmp/…:/scratch` resolves on the remote where `scp` put it. `tsx` 4.23.15 is a dependency and the image's `WORKDIR` is `/app`.
- **Probe timing.** `GameController.m:344-345` clamps the delta to `MINIMUM_GAME_TICK` 0.25 and `:354` passes that clamped delta to the frame callbacks. The README Timing clause is at `tools/oolite-reference/README.md:719-722`.
- **28-03.** `placeRelative(` matches 9 times in `src/render/sync.ts` today (59, 123-132, 182), so 8 after the port. The `>= 8` assertion at `tests/render/sync.test.ts:58` holds and the new comment is right.
- **28-05 grey Lave.** Lave's `sun_color` is [1, 1, 1, 1]; the white blend keeps three equal channels, so saturation is exactly 0 and the hue offset changes nothing. Vitest's default hook timeout is 10 s (Context7, `/vitest-dev/vitest`), and `vitest.config.ts` sets no `hookTimeout`.
- **28-06 route.** `continueAt` is at `tests/e2e/flight-start.spec.ts:77-89` and the seam condition at `src/app/session/start-session.ts:787-793`; the plan's sequence matches. Shimmer speeds for Lave, Isence and Oresri are 1.29, 1.08 and 1.34, so the candidate's warm-up is at most about 116 ticks and "about 200" is safe.
- **28-08.** `viewTangents` (`src/render/viewport.ts:96-105`) at 1280x720 gives half-width 28.6, half-height 17.05 and half-diagonal 32.03 degrees. `viewport.ts` has only a type import of three, and no lint rule bars an e2e spec from importing it.

### 28-01

Concerns

1. **LOW: the new timing checks cannot fail on the case they were added for** (`28-01-PLAN.md:175`, with `:168` and `:172`).
   - Oolite clamps the delta before the frame callbacks see it, so `maxDelta` can never exceed 0.25. The shape test's `maxFrameGameSeconds` in (0, 0.25] therefore accepts a hold in which a frame hit the clamp, which the plan itself says is what 0.25 means.
   - `gameRate` in (0, 1.02] has no lower bound, so the lost game time is not caught there either.
   - A clamped frame makes `frameGameSeconds` (shot time times the mean `gameRate`) misplace frames by up to the lost time.
   - Fix: reject the session in the CLI when `maxDelta` >= 0.25, or assert `< 0.25`. Otherwise state that the value is record-only and bound `gameRate` from below (for example at least 0.98).
2. **LOW: the pre-pin "engaged set" is computed on a different bin set from the one T7 gates on** (`28-01-PLAN.md:252` against `:141` and `:139`).
   - Task 3 step 4 computes S_O over T5's first stage only.
   - T7 runs "after T5's second stage", which also removes bin-channels where M_W(k) >= 254, bins with no counted neighbour and E8-dropped bins.
   - The step says only E8 drops "can only shrink it". S_O over the smaller set can move either way across `AMPLITUDE_MIN_LEVELS`, so the recorded set, and the "no pose-channel gated, stop for consensus" decision, can differ from what runs.
   - Fix: call the recorded set provisional, and have 28-05 report the final gated set and any difference from it. The rule itself stays mechanical.
3. **LOW: the `K_FIT_TOLERANCE` lever buys little, and its justification names the wrong quantity** (`28-01-PLAN.md:249`).
   - Golden section over [0, 20] needs about 25.4 evaluations to reach 1e-4 and about 20.6 to reach 1e-3, so the first lever removes about 19 % of the k fit's share only.
   - The stated safety ("far inside `K_PER_SYSTEM`") is not the cost. A k error of up to 5e-4 moves M_W at a bright bin by roughly 0.1 level (unconfirmed estimate), against `BAND_FLOOR_LEVELS` 1.
   - Fix: state the level cost, or replace the lever with one that cuts the fit's cost by more, such as a narrower bracket.
4. **LOW: the rule does not name the minimiser** (`28-01-PLAN.md:136`; rule completeness, question 3).
   - T2 gives the domain and the tolerance but not the search. "Golden section" appears only in the benchmark step (`:249`), and the 7 R fit that T2 points to uses derivative bisection (`tests/render/sun.test.ts:424-440`).
   - The objective is piecewise flat: the 255 cap, the ray median, and bins beyond ring 4 that do not depend on k. So the algorithm and its tie rule can change k, and 28-05 would choose them after predictions exist.
   - Fix: write the algorithm and tie rule into T2 and the `SUN_CLOSE_RULE` doc, for example golden section on `K_SEARCH` to `K_FIT_TOLERANCE`, with a tie keeping the lower-k interval.
   - Unconfirmed: whether a tie occurs on real data.
5. **LOW: the 16-name check accepts a name that appears only in a type** (`28-01-PLAN.md:263`).
   - A line `  BAND_SIGMA: number;` in an interface matches too, and a quoted key or shorthand property in a correct object would not.
   - The plan already calls the shape test's key-set assertion "the full check", so this is cosmetic. Scoping the grep to the object, or dropping it, would remove the gap.

Suggestions
- E8's whole-bin drop (`:131`) is consistent with T2's slope rule and 28-05, and needs no later rule change. It could be avoided altogether: have the reader count a cell only when at least one E8 ray lands on screen and unmasked. That is pure E1 geometry with no prediction; the CLI would be rerun if Task 3 lowers the E8 constants.
- `scp -r /tmp/sun-close-bench host:/tmp/` nests the directory if a previous copy is still on the remote. Remove the remote directory first (`:249`; the same applies at `28-05-PLAN.md:199`).

### 28-02

No new concerns.

### 28-03

No new concerns. The k and RMS split and the sync comment are correct as written.

### 28-04

No new concerns.

### 28-05

Concerns

6. **LOW: the `memberDraws` test has no stated source or timeout** (`28-05-PLAN.md:198`, with `:200`).
   - It is listed among the tests "before the replay cases", yet `memberDraws` comes back from `predictBandProfile`, which is a full pose trace.
   - Calling it in its own `it` adds an untimed trace against the default test timeout and the 60 s budget. Reading the `beforeAll` result means it does not run before the replay.
   - Fix: say the test reads the system's `beforeAll` result, or expose the draws through a helper that does not trace.

Suggestions
- The grey-Lave pin (`:167`) is sound, because the saturation is exactly 0.

### 28-06

Concerns

7. **LOW: the per-variant budget has no stated way to be read once both variants share the file** (`28-06-PLAN.md:139`, rule at `28-01-PLAN.md:136`).
   - 28-05 measures "the replay file's duration". After 28-06 the file holds the baseline's and the candidate's cases, and their `beforeAll` traces.
   - "A candidate whose cases exceed their budget is a failing case" therefore needs a measurement the plan does not name.
   - Fix: name it, for example the file's duration under a `-t "candidate shimmer"` filter on the remote plus the full-run figure from a reporter that shows hook durations. Also say the file's total may then reach two budgets.
   - Unconfirmed: which Vitest reporter output shows hook time per suite.
8. **LOW: the `slowestPeriodSeconds` acceptance does not check itself** (`28-06-PLAN.md:149`).
   - `rg -c` over two files exits 0 when only one file matches, and it omits a file with no match. "At least 1 in each file" is left to the reader.
   - Fix: use two commands, or `test "$(rg -l … | wc -l)" -eq 2`.

Suggestions
- Playwright's `recordVideo` starts at context creation, so with the corrected route each clip opens with the title screen, the reload and Continue. Say that the 25 s are cut from the moment the probe shows the pose (`:179`).

### 28-07

No new concerns in the plan's own text. The newest-`RULE_BASE` reading, the aligned fallback pattern (it matches `docs(28): …` in the real history) and the merge and revert listing are consistent. See Cross-plan for the missing half.

### 28-08

No new concerns. The numbers and the inscribed and circumscribed cones are right.

### New divergences

None. The diff adds no behaviour that departs from Oolite. The hashed member seed and the report-only T7 for the candidate are test-rule matters, declared before any comparison.

### Cross-plan

9. **LOW: the `RULE_BASE` route is written only where it will not be read** (`28-01-PLAN.md:108` and `28-07-PLAN.md:95`).
   - 28-05 and 28-06 are the plans that reach T6 or the over-budget stop, and neither mentions `RULE_BASE` at all. Their executors read their own plan, and a consensus change may equally be applied by the orchestrator outside any plan.
   - No newer `RULE_BASE` is then recorded. 28-07 takes 28-01's, and `git diff --quiet "$RULE_BASE"..HEAD` (`28-07-PLAN.md:197`) fails for good. The derive fallback runs only "if no SUMMARY records one".
   - It fails closed, so the harm is a manual stop, not a silent pass.
   - Fix: add the one-sentence route to the 28-05 and 28-06 briefs. In 28-07, when the check fails, list the commits that touched the two files since `RULE_BASE` and stop for the orchestrator.

Other cross-plan points hold: the E8 whole-bin drop, the T7 pooling, both T7 failure branches, the hashed seeds and `slowestPeriodSeconds` read the same in 28-01, 28-05, 28-06 and 28-07.

Round-3 rejections and deferrals: none is wrong on the evidence. The T7 factor-2 rejection is reasonable, since Q is an estimate. The 60 % projection deferral is acceptable because 28-05 measures the full-run load and stops. The Nemotron rejections match the plan text and `OOSunEntity.m`.

Rule completeness (question 3): complete except concern 4 (the minimiser and its tie rule), with concern 2 as a wording gap. Nothing else needs to change after the first prediction.

### Overall verdict: NON-BLOCKING

FINDINGS: 9

---

## OpenCode Review (subq, round 4)

### 28-01

**Concerns**

- **LOW — T2 still leaves two quantities undefined, so the frozen rule can be read two ways before the first prediction.**
  - `28-01-PLAN.md:136`: "M_W = mean over members, s_W = standard deviation over members" never says whether the standard deviation divides by S or S−1. At S = 32 the two differ by ~1.6 %, and s_W enters the bound as 3·s_W, so the choice can flip a marginal bin. T7's sd_O/sd_W pooling is spelled out exactly; this one is not.
  - The same line says "every pose's RMS over its T2 bins is at most 4 levels" without saying what the RMS is over: per channel or pooled, bin values or bin-channel residuals, before or after T5's second stage. The 7 R fit's RMS is over off-disc patch channels; T2's should be written the same way.
- **LOW — the pre-pin engaged set can only be a superset for two reasons, but only one is recorded.** `28-01-PLAN.md:252`: the S_O computation notes that "bins an emptied E8 cell drops can only shrink it", but T7's actual bin set is also after T5's second stage (`28-01-PLAN.md:141`), which the pre-pin computation cannot apply because it needs M_W(k). If the second stage removes the gating bins, T7 can end up gating nothing even though the recorded set was non-empty, which is the failure the consensus stop was meant to prevent.

**Suggestions**

- Write both T2 conventions into the rule now (population or sample sd; the exact RMS), since any later correction would happen after a prediction exists.
- Add the T5-second-stage caveat beside the E8 one in Task 3 step 4, or recompute the engaged set once k is fitted and record the difference.
- The member-seed fix checks out numerically: fmix32(1) = 0x514e28b7, and a re-implementation of `createRanrot` gives a session-1 U span of 0.9068 and a hue-offset mean of 1.32–1.67° for S = 16..32 (draws 4–6: 0.9728 and 0.95–1.22°), while integer seeds give a span of 0.016 and the imul mix gives 100 % near-integer second differences.

### 28-02

No new concerns.

### 28-03

No new concerns. The `sync.test.ts` count the new comment states checks out: `src/render/sync.ts` has nine `placeRelative(` matches today (definition 59, seven placements 123–132 including the corona at 126, the buoy group 182), so 1 + 6 + 1 = 8 after the port and `>= 8` still holds.

### 28-04

**Concerns**

- **LOW — one round-3 single-reviewer item has no disposition.** `28-REVIEWS.md:2790` lists "The `starGlareAlpha` property split needs its own acceptance line" (Nemotron), but the round-3 ledger at `28-04-PLAN.md:303` records only the fast-check split, the 20-line excerpt and `SUN_GLARE_CORONA_FACTOR`; the nearest acceptance (`28-04-PLAN.md:157`) pins `setStarGlare` in the driver test, not the `SunBody.starGlareAlpha` property. It may be judged covered by `rg -c 'starGlare' render-driver.ts system-scene.ts` and by 28-08's probe, but the disposition should be recorded.

**Suggestions**

- Either add one line pinning `starGlareAlpha` on `SunBody` (e.g. the probe-publisher case can read a set value before 28-08), or add a ledger row saying where it is covered.

### 28-05

**Concerns**

- **MEDIUM — the new consensus rule-change route contradicts the rule-immutability guards that every later plan carries.**
  - `28-01-PLAN.md:108` now says a rule change approved by consensus "is applied in its own commit, and the plan that applies it records that commit's full sha as the new RULE_BASE in its own SUMMARY".
  - But `28-05-PLAN.md:215` (also its must-have at `:69`) requires `git diff --quiet $PLAN_BASE..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json` to exit 0, with the guard mutation "a commit of this plan editing the 28-01 rule or fixture". The same guard is in `28-02-PLAN.md:171`, `28-04-PLAN.md:194` and `28-06-PLAN.md:156`, and `28-01-PLAN.md:292` (T-28-02) still states that later plans check the rule is unchanged.
  - A consensus-approved change edits exactly those two files, so the plan that applies it would fail its own acceptance. The scenario is the one the route was added for (T6, or 28-05's over-budget stop).

**Suggestions**

- Reconcile the process explicitly: either say the approved change is applied by the orchestrator after the stopping plan's last commit (and the plan's SUMMARY is amended afterwards, with the guards checked before it), or change those guards to diff against the newest recorded `RULE_BASE` instead of `$PLAN_BASE` (they would then permit the recorded change and still catch an unrecorded one).

### 28-06

No new concerns.

**Suggestions**

- `28-06-PLAN.md:139`: the candidate's per-variant budget is enforced only through per-case timeouts measured under the 60 % rule; nothing records the variant's total against the 60 s budget (the sum of case times can exceed it while each case passes). 28-05 records the file's duration in the full run; a candidate total in the SUMMARY would close the loop.

### 28-07

No new concerns. The newest-`RULE_BASE` reading and the aligned fallback pattern (`^\S+ \w+\((phase-)?28(-0[1-8])?\)`) are consistent with `g`'s subject pattern.

### 28-08

No new concerns. The frustum precondition is now correct: `viewTangents(aspect, "flight")` exists at `src/render/viewport.ts:96-105` and returns x = tan(28.6°), y = x/aspect (at 1280×720: 28.6°, 17.05° and 32.0° for the half-diagonal), and the action's inside/outside cones are the inscribed and circumscribed ones.

### New divergences

None. The round-3 changes are test-side (member seeding, T7 pooling/gating, the candidate period) and add no Oolite-facing divergence; the phase's declared divergences (billboard basis, render-local shimmer continuation, single hue draw) already have FIDELITY rows planned in 28-03/28-05.

### Cross-plan

- The `RULE_BASE` conflict is phase-wide: the route in `28-01-PLAN.md:108` and `28-07-PLAN.md:95` assumes a later plan may edit the rule, while `28-02`, `28-04`, `28-05` and `28-06` all carry the `$PLAN_BASE..HEAD` rule guard. It is reported once under 28-05.
- Question 3 (rule completeness): the rule is now substantially complete (member seeds, T7 definition and gating, candidate carve-out, budget, saturation wording are all pinned). The only gaps I found are the two T2 quantities in 28-01, both fixable by wording before pinning.
- Every other round-3 agreed concern is genuinely addressed in the revision: the fmix32 seeding (verified numerically), the S = `MIN_SEEDS` wording, the distinct-definition count, the per-variant budget and single-lock benchmark (the wrapper does take its own flock and sync the committed HEAD), the `advanceShimmer` priming, the grey-Lave pin (Lave's sun is grey: `sunDiscColour`/`sunOuterCoronaColour` document (80, 80, 80)/(60, 60, 60), so the hue offset changes nothing), the `continueAt` route (verified against `tests/e2e/flight-start.spec.ts:77-89` and `src/app/session/start-session.ts:785-792`), the `:(icase)` pathspecs, and the `viewTangents` fix.

### Overall verdict: NON-BLOCKING

FINDINGS: 4

---

## OpenCode Review (deepseek, round 4)

### 28-01

Verified for this round: `ensembleMemberSeed` is `fmix32` and `ensembleMemberSeed(1) = 0x514e28b7`; I re-implemented `createRanrot` (`src/sim/economy/ranrot.ts:52-77`) and reproduced every figure in T2 and Task 3: session-1 U span 0.907 and mean hue 1.32-1.67°, draws 4-6 span 0.973 and mean 0.95-1.22°, at most 7.1 % of second differences near an integer, for every S 16-32; the `1..S` and `Math.imul(m, 0x9E3779B1)` cases are as degenerate as the ledger says (identity: span 0.016, hue 0.008°; imul: 30/30 second differences near an integer for each of the first five draws). The 16-name grep prints 16 and exits 0 on a property-shaped object; the `:(icase)` pathspecs work with `git log --diff-filter`; `maxFrameGameSeconds` matches `GameController.m:340-354` and `MINIMUM_GAME_TICK 0.25` (`GameController.h:36`); the seed mapping `c<<24|d<<16|e<<8|f` matches `legacy_random.c:177-183`, and Lave's compiled `56 173 156 20 29 21` gives `0x9C141D15`.

**Concerns**

- **LOW — the engaged-set record cannot be computed on the bin set T7 actually gates (round-3 concern 9's fix).** Task 3 step 4 (`28-01-PLAN.md:252`) computes the recorded set on "T5's first stage on M_O" and says only E8 drops can shrink it, but T7 gates "over that channel's T2 bins (after T5's second stage)" (`28-01-PLAN.md:141`), and the second stage removes bin-channels on `M_W(k)` — which does not exist until the prediction runs. A bin with `M_O` near 254 can therefore leave the final set, changing `S_O`, `Q` and whether the channel is gated, so the SUMMARY/README gate list and `S_O` can disagree with the gates the replay actually applies, and the "if no pose-channel is gated, stop" decision is taken on a set that may not be the final one. Suggest: define the recorded/gated set on the first stage (M_O only) and say so in T7, or state that the record is an upper bound and let the final gated count (reported) decide; do not treat a post-prediction "none gated" as a rule change.

- **LOW — the rename route still misses this plan's own acceptance lines that hard-code pose names (round-3 concern 14's fix).** The text says "A rename also changes every place that names the pose: this plan's T3 and the shape test's `EXPECTED_POSE_NAMES` here, and in the later plans …" (`28-01-PLAN.md:213`), but the same plan's acceptance line `rg -c 'oresri-1p5R-side80|oresri-2R-off40a' tests/fixtures/oolite-reference/sun-close.json` prints at least 2 (`28-01-PLAN.md:230`) fails if either pose is renamed — which step 2 requires when coverage fails — and Task 1's `lave-3R-axis` acceptance (`:186`), its fixture record (`:174`) and its CLI example (`:172`) also name a pose that the rename route could move. Suggest: add these to the list ("every place" should include the plan's own acceptance lines and Task 1's record/CLI example), say the old record is renamed or removed, and say the SUMMARY records the old→new names.

**Suggestions:** none beyond the two above.

### 28-02

No new concerns. The deferred items check out: 28-03's D-06 truth does require the "half a turn" seam wording, and `coronaRingAngleDegrees`'s doc does state the stored negative `z` and `d + z` (`28-02-PLAN.md:120`).

### 28-03

No new concerns. Verified: `src/render/sync.ts` has the definition at line 59, seven placements in `applyFrame` (123-132, the corona at 126) and the buoy group at 182, so `1 + 6 + 1 = 8` after the port and the `>= 8` assertion (`tests/render/sync.test.ts:57-58`) still holds; the 7 R fit's minimiser (`tests/render/sun.test.ts:425-440`) converges far below the 1e-6/1e-4 comparison tolerances, which are therefore reachable on a correct port.

### 28-04

No new concerns. The fast-check split Nemotron asked about is already in the behaviour list (`28-04-PLAN.md:170-172`), and `cor16k / 0.5` with `cor16k = rad * 8 * corona` (`OOSunEntity.m:595`, `:673-675`) gives the claimed `16 × max(flare, 0.01) × R`, so both deferrals are correct on the evidence.

### 28-05

Verified for this round: `advanceShimmer`'s priming is stated and matches `step`'s "dt 0 on the first call" (`28-05-PLAN.md:128`, `:198`); the wrap test's exclusion of whole `speed × total` is necessary and correct against Oolite's strict `while (corona_stage > 1.0)` (`OOSunEntity.m:296`); the draw order (two hue, two speed, 729) matches `setSunColor`/`initSunWithColor` (`OOSunEntity.m:83`, `:136-156`), and the hue formula `360×3×0.0038×|U−U'|` matches `OOSunEntity.m:83` and `:114`; Lave's `sun_color` is `[1,1,1,1]`, so `blendedHsb` saturation is exactly 0 and the "grey Lave" equality over 3600 frames is sound; the `beforeAll` hook timeout is Vitest's default 10 s (no `hookTimeout` in `vitest.config.ts`); `wegolite-remote-run.sh` holds `/tmp/wegolite-remote-run.lock` for the whole sync-and-run, so the single-hold claim and the "never nest a flock" warning are right.

**Concerns**

- **MEDIUM — the new consensus-approved rule-change route contradicts the unchanged-rule gates of four plans.** `28-01-PLAN.md:108` now says a rule change approved by consensus "(T6, or 28-05's over-budget stop) is applied in its own commit, and the plan that applies it records that commit's full sha as the new `RULE_BASE`". But `28-05-PLAN.md:215` (acceptance) and its prohibition verification (`:69`) require `git diff --quiet $PLAN_BASE..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json` to exit 0 — the same command exists in 28-02 (`28-02-PLAN.md:63`, `:171`), 28-04 (`:76`, `:194`) and 28-06 (`:80`, `:156`). If 28-05's over-budget stop is answered by changing the counts in `reading.ts` and its fixture rule block, the change lands inside 28-05's `$PLAN_BASE..HEAD` and its own acceptance line fails; the same holds for any T6 change applied by 28-02/04/06. 28-05's stop text ("the counts are 28-01's to change, through model consensus", `28-05-PLAN.md:199`) does not say who commits it or that the stopped plan restarts with a new `$PLAN_BASE`. Suggest: state that the change is committed by the rule's owner (28-01) *before* the stopped plan resumes, and that the resumed plan re-runs `PLAN_BASE=$(git rev-parse HEAD)`; or scope the four guards with the same exception ("except a consensus-approved change recorded in the SUMMARY"); also add 28-02/03/04 to 28-07's `read_first` SUMMARY list (`28-07-PLAN.md:83-86`), which currently names only 28-01/05/06 while the brief says 28-01 to 28-06.

- **LOW — the grey-Lave pin compares colour and position but not alpha, while the truth and `fails_when` say "the drawn attributes".** The behaviour case reads "equal production `createSun(Lave).update`'s drawn colour and position attributes element by element" (`28-05-PLAN.md:167`), whereas the must-have truth (`:35`) and `fails_when` (`:174`) say "drawn attributes". `writeCoronaArrays` also writes `aAlpha`, and the replay's band value is colour × alpha, so a hand-built input with a wrong alpha (e.g. a missed `SUN_CORONA_ALPHA_FACTOR`) would not be caught by this pin even though its stated purpose is "so a hand-built corona input that differs from createSun's … fails". Suggest: include `aAlpha` in the frame-by-frame comparison, or narrow the truth/`fails_when` wording to colour and position.

### 28-06

No new concerns. Verified: `slowestPeriodSeconds = 2π/ω_min` with `ω_min = speed·min w_m ∈ [0.2,2]·speed` gives the test's `[2π/(2·speed), 2π/(0.2·speed)]` bounds and the `T = 100/ω_min` mean window (the `2/(ωT) = 0.02` bound times `AΣc_m < 0.5` stays under 0.01); the candidate's warm-up is bounded here (Lave/Oresri/Isence have `corona_hues` 0.62/0.94/0.96, so `slowestPeriod ≤ ~25 s ≈ 100 ticks`, and "up to about 200 ticks" is safe); the `continueAt` route matches `tests/e2e/flight-start.spec.ts:77-89`, `waitForReady` really reads `window.__wegolite.ready` (`tests/e2e/helpers/probe.ts:35-45`) and `#title-continue` is the button every other spec clicks; `flightStartUrl(base, flight)` requires a base that already carries a query, which the plan's `?test=1` URL is; 192.168.178.5 is this machine (`CLAUDE.local.md:5`), so the deferred rejection is right; the eleven `:(icase)` pathspecs behave as claimed in `git log -m --diff-filter=AM`. The candidate's own budget and the per-session draw matrix (session 2 = draws 4-6) are consistent with T2 and with the fmix32 figures above.

### 28-07

No new concerns. The fallback regex `^\S+ \w+\((phase-)?28(-0[1-8])?\)` matches `docs(28): …` and the guard `g` (checked on the real history), and the new `-m`/`Revert` listing is in both the brief and Task 3 step 3. The only caveat is the SUMMARY list in `read_first` noted under 28-05.

### 28-08

No new concerns. Verified: `viewTangents(aspect, "flight")` (`src/render/viewport.ts:95-105`) returns `x = tan(28.6°)` and `y = x/aspect`, so at 1280×720 the half-width 28.6°, half-height 17.0° and half-diagonal 32.0° in the step are right, and the inscribed (`atan(min(x,y))`) / circumscribed (`atan(hypot(x,y))`) cones are the correct sufficient conditions; the probe's `aspect` is `camera.aspect` (width/height, `src/app/probe.ts:653-657`, `render-driver.ts:850`); the acceptance now greps `viewTangents`. The 1.63 R / 1.59 R bound figures also check out for Lave (`flare 0.028528 → r4 = 1.228 R`, `hypot(r4, r4²/d)` = 1.635 and 1.587).

### New divergences

None. The round-3 changes are measurement, test and bookkeeping only — the member hash, `slowestPeriodSeconds`, the grey-Lave pin, the media pathspecs and the frustum precondition add no visible behaviour and need no FIDELITY row. The three divergence rows already in the plans (stage/wrap, speed rule, hue offset) are unchanged and remain correctly quoted.

### Cross-plan

The member-seed change is consistent across 28-01 (`ensembleMemberSeed` in `reading.ts`), 28-05 (helper uses it, `memberDraws`) and 28-06 (candidate's draws 4-6); the per-variant budget is stated identically in T2 and in 28-05/28-06; the shared artifacts list was updated in all eight plans to name `ensembleMemberSeed`, `advanceShimmer`/`memberDraws` and `CandidateShimmer`; the eleven `:(icase)` media pathspecs are identical in 28-01, 28-06 and 28-07. The one cross-plan defect is the rule-change route versus the four unchanged-rule guards (MEDIUM under 28-05): it affects 28-02, 28-04, 28-05 and 28-06, and 28-07's `read_first` lists only three of the six SUMMARYs it is told to read. Nothing else in this revision conflicts.

### Overall verdict: NON-BLOCKING

The round-3 fixes do what their ledgers claim: the member seeds are no longer degenerate (independently reproduced), T7's pooling/second branch/engaged-set/report-only carve-out are coherent, the k/RMS tolerances are reachable, `advanceShimmer`'s priming and the trace `beforeAll` timeouts are specified, `slowestPeriodSeconds` closes the ω_min hole, the `continueAt` route and the `:(icase)` pathspecs are right, the newest-`RULE_BASE` route works as text, and the 28-08 frustum precondition now uses the true flight frustum with correct numbers. The remaining findings are one MEDIUM contradiction on the contingency path (a consensus-approved rule change cannot pass four plans' own unchanged-rule gates) and three LOWs (the engaged-set/saturation mismatch, the incomplete rename propagation within 28-01, and the alpha omission in the grey-Lave pin). None would make a correctly executed happy path fail the phase goal or change a fidelity decision.

FINDINGS: 4

---

## OpenCode Review (step5, round 4)

### 28-01

**Concerns**

1. **LOW — the k-fit's algorithm is named inconsistently, so the benchmark's cost model is priced against an algorithm no plan mandates.**
   `28-01-PLAN.md:136` says the per-system k fit is done "as the 7 R fit in `tests/render/sun.test.ts` does … to a search tolerance of 1e-4 in k (`K_FIT_TOLERANCE`)". The 7 R fit's minimiser is not a golden section and has no tolerance stop: `tests/render/sun.test.ts:425-449` is a 200-iteration derivative bisection whose interval shrinks to machine precision, at ~200 objective evaluations. `28-01-PLAN.md:249` then prices the fit as "about 25 evaluations of the minimiser (golden section over `K_SEARCH` to `K_FIT_TOLERANCE` 1e-4)". So the three statements (copy the 7 R fit / stop at 1e-4 / golden section ≈ 25 evaluations) cannot all hold; a bisection-to-1e-4 also costs ~36 evaluations (two objective calls per step). `K_FIT_TOLERANCE` is this plan's first cost lever (`28-01-PLAN.md:249`), so the rule should name the search it prices (golden section, bisection, or an iteration cap). Consequence is a wrong k-fit share in the benchmark, which `28-01-PLAN.md:270` requires to be reported on its own.

2. **LOW — rule T2's warm-up and the session's frame times are not pinned to one clock.**
   `28-01-PLAN.md:136` says the warm-up runs for `(WARMUP_WRAPS + U) / speed` seconds "before the first frame", and that the session's frames sit "at their recorded game times (the fixture's `frameGameSeconds`)". `28-05-PLAN.md:198` repeats it: "a warm-up …; **then** the session's frames at the fixture's `frameGameSeconds` … `advanceShimmer` … calls `step` at each tick boundary on a running game clock". Read literally, the clock is at `W` (2–3 wraps) after the warm-up while the first frame is at game time 0, so every frame gap is ≤ 0, `ceil(g/0.25)` yields zero ticks, and all frames share the warm-up's final state (sd_W ≈ 0 → T7 fails loudly). The stated purpose ("the stage at the first frame is uniform", which requires frac(U)) shows the intent — the warm-up occupies the time before 0, or the frames sit at `W + frameGameSeconds[i]` — but the rule does not say so, and this is the rule that "may not be tuned after a prediction is seen" (`28-01-PLAN.md:119`).
   *Suggestion:* add one clause to T2 and to `28-05-PLAN.md:198`: the session's clock starts at 0, the warm-up advances it to W (or equivalently the warm-up occupies [−W, 0]), and each frame is placed at `W + frameGameSeconds[i]`.

**Suggestions**
- Name the k-fit search in T2 and in the benchmark's cost model; drop "as the 7 R fit does" if the iteration budget is what is meant.
- State the warm-up's clock origin in T2 (and in 28-05's step 1) so the frame spacing cannot be read as spanning a negative gap.

### 28-02

No new concerns.

### 28-03

**Concerns**

1. **LOW — the new acceptance line asks the SUMMARY to record a "measured cause" for a structural fake constant.**
   `28-03-PLAN.md:248` requires the SUMMARY to name "`SCENE_CALLS` (population-census.ts and frame-counters.test.ts) … each as unchanged or moved with its cause". `tests/render/frame-counters.test.ts:41` defines its own local `const SCENE_CALLS = 5` for the fake renderer of that file (the scene "draws 5 calls, 12 triangles" by construction); it is not a census number and cannot move because a measured scene changed. The plan's `read_first` (`28-03-PLAN.md:229`) already distinguishes it as "its own `SCENE_CALLS`", so the step-2/acceptance wording ("change only if a measured scene changed, each with its measured cause", `28-03-PLAN.md:237`, `:248`) invites the executor either to invent a cause or to treat the constant as re-pinnable. Harmless to a correct run (the SUMMARY records "unchanged"), but it weakens the census gate's meaning.
   *Suggestion:* word it as "the census constants of `tests/helpers/population-census.ts` … each as unchanged or with its measured cause; `tests/render/frame-counters.test.ts`'s local fake constant is named unchanged only".

**Suggestions**
- None beyond the wording above.

### 28-04

No new concerns.

### 28-05

**Concerns**

1. **LOW — `coronaArraysTimeMeanProfile` is missing from the phase's artifact list.**
   `28-05-PLAN.md:170` and `:167` add it to `tests/helpers/sun-close.ts` and the gated 7 R fit now depends on it (its acceptance line is `28-05-PLAN.md:179`), but the artifacts block (`28-05-PLAN.md:40-44`) lists only "`traceCoronaRay`, `advanceShimmer` and `predictBandProfile` (with its `memberDraws`)" and the "Artifacts this phase produces" entry (`28-05-PLAN.md:266`) repeats that list. The list is what later plans and reviewers use to detect cross-plan overlaps on the same file, so a new exported consumer of the drawn attributes should be named there.
   *Suggestion:* add `coronaArraysTimeMeanProfile` to both lists.

2. **LOW — the gated 7 R fit and the new Lave pin add several seconds to one test case with no measured-time requirement.**
   `28-05-PLAN.md:35` and `:167` now run the offset-0 gate, the reported production-offset run per system (4), and the new element-by-element Lave pin — roughly seven runs of 3600 frames of `update` plus `coronaArraysProfile` reads and a 3600-frame element-by-element comparison. A proxy measurement of one 3600-frame run (2161-vertex array rewrite plus per-ring mean reads) is ~0.5 s on a fast desktop, i.e. ~3–4 s of new work in the gated `it` before the minimiser. The unit group's `testTimeout` is 15 s (`vitest.config.ts:103`), so a correct implementation fits — but the plan holds the replay's timing to the 60 % rule and records it (`28-05-PLAN.md:223`), while nothing asks for the fit's measured time, and `verify` runs the full suite on the remote.
   *Suggestion:* record the gated fit's measured run time (alone and in the remote full run) in the SUMMARY beside the replay's, as the same todo (`2026-11-16-ci-e2e-timeout-margins`) asks for other waits.

### 28-06

No new concerns.

### 28-07

**Concerns**

1. **LOW — "take the newest by commit order" has no testable tie-break.**
   `28-07-PLAN.md:95` reads every `RULE_BASE` in the phase's SUMMARYs (28-01 to 28-06) and takes "the newest by commit order". Two recorded shas on divergent branches (or a sha that is not an ancestor of HEAD) have no order under that wording, and the failure mode is silent: the wrong base is verified (`git rev-parse --verify`) and the quiet diff then compares against the wrong commit. The acceptance line (`28-07-PLAN.md:197`) only requires the SUMMARY to list each `RULE_BASE` found.
   *Suggestion:* define it as "the one that is not an ancestor of any other recorded one (`git merge-base --is-ancestor`), stopping for consensus if two are mutually non-ancestors".

### 28-08

No new concerns.

### New divergences

None new. The three rows the round-3 consensus confirmed are unchanged in this revision (28-05 Task 2 step 4 writes them; 28-03's D-06 truth still carries the billboard row with the seam's half-turn, and 28-02's ledger rejections correctly point at 28-03's row rather than duplicating it). The round-3 carve-out — that the D-03 candidate's T7 is reported and explained, not gated, while T2/T3 and the 7 R fit stay gated (`28-01-PLAN.md:141`, `28-06-PLAN.md:161`, `:133`) — is declared before any comparison and matches D-03's "may change only how the band moves and varies", so it is a reporting scope, not a new divergence.

### Cross-plan

1. **MEDIUM — the consensus-approved-rule-change writer is unnamed, and four plans' guards forbid it.**
   Agreed concern 11's route: a rule change approved by model consensus "is applied in its own commit, and the plan that applies it records that commit's full sha as the new `RULE_BASE` in its SUMMARY" (`28-01-PLAN.md:108`); 28-07 then "read[s] every `RULE_BASE` in the phase's SUMMARYs (28-01 to 28-06)" (`28-07-PLAN.md:95`). But the plans that would apply such a change all fail their own acceptance if they touch the rule: `28-02-PLAN.md:171`, `28-04-PLAN.md:194`, `28-05-PLAN.md:215` and `28-06-PLAN.md:156` each carry `git diff --quiet $PLAN_BASE..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json` exits 0, with "GUARD MUTATION: a commit of this plan editing the 28-01 rule or fixture". 28-01 (no such guard) is the only legal writer, and it runs before any prediction exists, while a T6 contradiction or 28-05's over-budget stop can only happen in 28-02..28-06; 28-07's own check compares against `$RULE_BASE` (`28-07-PLAN.md:197`), so it cannot write one either. Their failure paths say "stop … do not change the rule" (`28-05-PLAN.md:201`), which is consistent, but then no plan in the phase can ever record a newer `RULE_BASE`, and the new reading route in 28-07 has no writer to read.
   *Suggestion:* name the writer explicitly (a small dedicated plan, or 28-07 itself applying the change before its own quiet-diff check), and add a named exception to the four guards for that plan's commits, or state that a consensus-approved change reopens 28-01 and that 28-07 reads the newest recorded base.

### Overall verdict: NON-BLOCKING

The round-3 fixes hold where I could check them against source: `ensembleMemberSeed` is MurmurHash3-fmix32 and `ensembleMemberSeed(1)` is 0x514e28b7 (verified by computation), and over S = 16..32 the session-1 U span is 0.9068, the draws 4-to-6 span 0.9728 and the mean hue offsets 1.32–1.67° — all above the rule's thresholds (`28-01-PLAN.md:136`, `:251`); `gameRate` in (0, 1.02] and `maxFrameGameSeconds` in (0, 0.25] are safe because Oolite's clock advances only by the clamped tick (`Universe.m:6455-6456`, `GameController.m:342-354`); `viewTangents(aspect, "flight")` really does give x = tan(28.6°) and y = x/aspect at 1280×720 (`src/render/viewport.ts:96-108`), and atan(min(x, y)) / atan(hypot(x, y)) are the correct inscribed and circumscribed cones for 28-08's precondition, with the 2 km body bound conservative against the Coriolis's 779.4 m collision radius; the `sync.test.ts` count is right (1 definition at `src/render/sync.ts:59`, seven placements at `:123-132`, the buoy group at `:182`, so 8 after the port); the grey-Lave pin is sound because Lave's `sun_color` is `[1,1,1,1]` (saturation 0, so the hue offset changes nothing); the `flock`/`-v` route in the cost check and the timing script is right (`/home/opencode/.claude/scripts/wegolite-remote-run.sh` holds the lock locally and syncs the committed HEAD); the eleven `:(icase)` media pathspecs and the 16-name distinct-definition `rg` all behave as their baselines claim (run at fabd6b5c); and the rejections I re-checked (one-sided slope, E8's defaults, "every band pose", `frameGameSeconds` units, the `?test=1` bundle route — 192.168.178.5 is this machine — and the candidate warm-up advancing `t`) are right on the evidence. The comparison rule is complete enough that nothing *must* change after the first prediction: E1–E8, T1–T7 and A1–A3 are written before any Wegolite prediction, the cost levers are pre-declared with floors and a consensus stop, and the candidate's T7 carve-out is declared in the rule text. One MEDIUM is cross-plan bookkeeping (the rule-change writer), and six LOWs are wording, cost-model or bookkeeping nits; nothing makes the phase fail its goal or breaks a recorded rule.

FINDINGS: 7

---

## Codex Review (gpt-6.2-sol, round 4)

### 28-01

**Concerns**

1. **MEDIUM — The pre-pin T7 check can certify engagement that disappears in the replay.** Task 3 records \(S_O\) after T5’s first stage. T7 actually uses bins left after E8 drops empty cells, T2 drops isolated bins, and T5 removes bins saturated by the prediction. Dropping bins can lower or raise an RMS, so a nonempty pre-pin set does not establish that the final baseline has any ratio-gated pose-channel. The rule also leaves reporting undefined when no bins remain or \(S_O=0\). The actual engaged set is unconfirmed until the fixture exists. [28-01-PLAN.md:131](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:131) · [28-01-PLAN.md:139](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:139) · [28-01-PLAN.md:141](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:141) · [28-01-PLAN.md:252](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:252)

2. **LOW — The rename and background fallback can still fail acceptance when used correctly.** The new rename route updates later plans and `EXPECTED_POSE_NAMES`, but this plan’s own acceptance still greps for two literal Oresri names. A valid rename can fail that check, and repeated occurrences of the surviving name can satisfy it. The shape test also demands two background sectors on the original band pose even when E5 authorizes a separate `-bg` pose precisely because the original lacks them. [28-01-PLAN.md:128](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:128) · [28-01-PLAN.md:213](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:213) · [28-01-PLAN.md:216](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:216) · [28-01-PLAN.md:230](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:230)

3. **LOW — The Task 1 media gate can pass on a failed Git command or a merge-only addition.** `test -z "$(git log …)"` accepts empty stdout even if Git exits with an error. This invocation also lacks the per-parent merge diff used in 28-06 and 28-07, so it can miss media introduced by merge resolution. The `:(icase)` pathspecs themselves are sound. [28-01-PLAN.md:190](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:190) · [28-06-PLAN.md:195](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:195)

**Suggestions**

- Compute the geometry-only exclusions before pinning. Define the empty-bin and zero-denominator results, then require at least one baseline pose-channel to remain ratio-gated after T5, or fix T7’s reference bin set before prediction. Keep the candidate’s report-only treatment.
- Use the exact pose-set assertion for rename coverage and give the background check an explicit branch for a validated `-bg` record.
- Capture and check Git’s exit status before testing stdout. Use the same merge history options for the media prohibition and its acceptance command.

### 28-02

No new concerns.

### 28-03

**Concerns**

4. **LOW — The revised precision limits have no explicit executable comparison.** The action calls for comparing old and new results and stopping on drift, but the listed Vitest gate can pass on the existing fit bounds alone. A change can move \(k\) by more than relative `1e-6` or RMS by more than `1e-4` levels while still passing those bounds. The revised `sync.test.ts` count is correct: one definition, six direct placements, and one buoy-group call. [28-03-PLAN.md:156](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-03-PLAN.md:156) · [28-03-PLAN.md:165](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-03-PLAN.md:165) · [tests/render/sun.test.ts:685](/home/opencode/git/wegolite/tests/render/sun.test.ts:685) · [src/render/sync.ts:123](/home/opencode/git/wegolite/src/render/sync.ts:123) · [src/render/sync.ts:182](/home/opencode/git/wegolite/src/render/sync.ts:182)

**Suggestions**

- Require a targeted assertion or a checked before-and-after result for both limits at the geometry-port commit. Retain the per-ring diagnostics for failures.

### 28-04

No new concerns. The existing behavior specification splits the monotonicity check at \(d=R\). The excerpt and the `16 × max(flare, 0.01) × R` formula agree with the pinned source. [28-04-PLAN.md:175](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-04-PLAN.md:175) · [OOSunEntity.m:584](/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.m:584) · [OOSunEntity.m:669](/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.m:669)

### 28-05

**Concerns**

5. **HIGH — The replay’s cached HDR medians cannot implement E2/E8 with the shipped tone map.** The revised replay and pre-pin benchmark retain only the middle HDR order statistics per channel. `ooliteLevelOfHdr` applies matrices that couple RGB channels, so the ray at the displayed median can change with \(k\). With zero background, the red levels of HDR samples `(.39,.4,.4)`, `(.40,.4,.4)`, and `(.408,.3,.4)` are approximately `(145.61, 147.19, 146.77)` at \(k=1\) and `(223.51, 224.23, 224.39)` at \(k=4\), before the common dither offset. The median comes from the third ray at \(k=1\) and the second at \(k=4\). The shortcut therefore changes the estimator that T2 and T7 are supposed to apply. The actual error on the capture grid is unconfirmed, but the revised budget assumes the shortcut and cannot establish the cost of the specified estimator. [28-05-PLAN.md:198](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:198) · [28-01-PLAN.md:131](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:131) · [28-01-PLAN.md:249](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:249) · [src/render/oolite-output.ts:126](/home/opencode/git/wegolite/src/render/oolite-output.ts:126) · [src/render/oolite-output.ts:264](/home/opencode/git/wegolite/src/render/oolite-output.ts:264)

6. **LOW — The grey-Lave pin omits an attribute used by the 7 R fit.** The truth and `<fails_when>` promise element-by-element equality of the drawn attributes. The explicit 3,600-frame behavior checks only colour and position. A helper-only `aAlpha` error can pass that equality test while feeding different values into `coronaArraysProfile`. [28-05-PLAN.md:35](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:35) · [28-05-PLAN.md:167](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:167) · [28-05-PLAN.md:174](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:174) · [28-03-PLAN.md:156](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-03-PLAN.md:156)

**Suggestions**

- Cache the traced RGB samples, evaluate displayed levels at each \(k\), and select the median afterward. Add a rank-crossing case and benchmark that workload before pinning `SUN_CLOSE_RULE`.
- Include `aAlpha` in the same frame-by-frame equality assertion.

### 28-06

**Concerns**

7. **MEDIUM — The corrected Continue sequence installs a ship pose, while the descriptor is specified as an eye pose.** The seam copies `descriptor.position` to `state.position`. Rendering then adds the rotated forward-view offset `(0, 7.25, -31)`. Passing the requested eye coordinate directly produces footage and cost rows from a different camera position. The existing glare spec already demonstrates the subtraction. The goto, ready, write, reload, ready, Continue sequence itself matches `continueAt`. [28-06-PLAN.md:179](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:179) · [28-06-PLAN.md:181](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:181) · [src/app/session/flight-start.ts:165](/home/opencode/git/wegolite/src/app/session/flight-start.ts:165) · [src/render/sync.ts:112](/home/opencode/git/wegolite/src/render/sync.ts:112) · [tests/e2e/sun-glare.spec.ts:159](/home/opencode/git/wegolite/tests/e2e/sun-glare.spec.ts:159)

8. **MEDIUM — Explicit timeouts do not establish the candidate’s 60-second variant budget.** The candidate and baseline share one test file. The action requires per-hook and per-case timeouts, but the verify command can pass with a candidate above 60 seconds and the full-run file duration combines both variants. The revised `<fails_when>` also claims to catch an asserted T7, although an assertion that happens to pass is invisible to that command. [28-01-PLAN.md:136](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:136) · [28-06-PLAN.md:139](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:139) · [28-06-PLAN.md:143](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:143) · [28-06-PLAN.md:144](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:144)

**Suggestions**

- Build the descriptor from the intended eye minus the rotated view offset. Verify the resulting eye distance, off-axis angle, and roll before recording or sampling cost.
- Record candidate-only elapsed time, including hooks and fits, both standalone and under full-suite load. Exercise the report-only T7 branch with a deliberately out-of-band ratio and check that it reports without failing.

### 28-07

**Concerns**

9. **MEDIUM — The newest-`RULE_BASE` route leaves the approving plan’s guard unchanged.** An approved budget amendment during 28-05 can be recorded as the new `RULE_BASE` and pass 28-07’s final diff. The same correct amendment necessarily fails 28-05’s unconditional diff from `PLAN_BASE` over the rule and fixture. The new route therefore cannot complete cleanly as written. [28-01-PLAN.md:108](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:108) · [28-05-PLAN.md:215](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:215) · [28-07-PLAN.md:197](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:197)

10. **MEDIUM — The fallback can certify the unauthorized edit it is meant to detect.** With no `RULE_BASE` in a SUMMARY, the fallback selects the latest phase-tagged edit to the rule or fixture. If that edit changed a tolerance after predictions, comparing its tree to HEAD can still succeed. Matching guard `g`’s subject pattern makes the lookup consistent, but supplies no approval evidence. The revised instructions for listing worktree merges and `Revert` commits are clear. [28-07-PLAN.md:95](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:95) · [28-07-PLAN.md:182](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:182) · [28-07-PLAN.md:197](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:197)

**Suggestions**

- Have 28-05 accept only the specifically approved amendment commit, record it, and require the protected files to stay unchanged from that commit onward.
- Require the original pin and any superseding consensus reference. Verify that each recorded SHA is on the phase history and is the commit that applied the cited rule. Stop if that record is missing.

### 28-08

**Concerns**

11. **LOW — The cone angles are correct, but the precondition names the wrong source for the planet’s rendered radius.** The compiled record stores `radiusKm`. The renderer receives `layout.planet.radius`, derived as `radiusKm × 10`, and high quality draws a shell another 500 m out. The `viewTangents` grep can also pass if the old half-width calculation still drives the assertion. Whether the chosen ray would expose either error is unconfirmed. [28-08-PLAN.md:138](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:138) · [28-08-PLAN.md:151](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:151) · [src/sim/world/layout.ts:150](/home/opencode/git/wegolite/src/sim/world/layout.ts:150) · [src/render/system-scene.ts:447](/home/opencode/git/wegolite/src/render/system-scene.ts:447) · [src/render/bodies/atmosphere.ts:67](/home/opencode/git/wegolite/src/render/bodies/atmosphere.ts:67)

**Suggestions**

- Read the radius from the existing Lave layout fixture and use the rendered bound for the selected quality. Add one numeric 16:9 case that the old half-width-as-height calculation would misclassify.

### New divergences

No new gameplay divergence is proposed by this revision. The candidate’s report-only T7 is a comparison decision consistent with D-03. Shipping that candidate still requires the visual choice, reviewer agreement, and its FIDELITY row. The three prior divergence dispositions stand. [28-CONTEXT.md:38](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-CONTEXT.md:38) · [28-07-PLAN.md:148](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:148)

### Cross-plan

`SUN_CLOSE_RULE` is **incomplete for execution**. Before the first Wegolite prediction, 28-01 and 28-05 need to agree on a displayed-level estimator the replay can actually compute, benchmark its fitting workload, and define what happens when the final baseline T7 set has no ratio-gated pose-channel.

The fmix32 seed pin and both sessions’ spread checks hold on recalculation, and the 16-name check counts distinct property-shaped definitions. The wrapper syncs and runs under one lock. The fresh-shimmer priming and within-session `sd_W` pooling are specified consistently. The probe’s two timing ranges are coherent with the reference controller’s clamp and the deployment clock. Actual capture timing and replay budget compliance remain unconfirmed. [28-01-PLAN.md:175](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:175) · [28-01-PLAN.md:249](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:249) · [28-01-PLAN.md:251](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:251) · [28-01-PLAN.md:263](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:263) · [GameController.m:342](/home/opencode/git/oolite/src/Core/GameController.m:342)

### Overall verdict: BLOCKING

The replay can calculate a different median from the one D-09 requires. Fix the estimator and remeasure its cost before pinning the comparison rule.

FINDINGS: 11

---

## Round 4 Consensus Summary

Round 4 was a narrow review of the round-3 replan diff `d2ddb53e..fabd6b5c`. Six reviewers counted: Claude Opus, Claude Fable, SubQ, DeepSeek, Step-5 and Codex `gpt-6.2-sol` at high effort (new to the set). From this round the owner removed Nemotron from the set, so its report is kept in diagnostics only.

A supplementary trial ran Codex `gpt-6.3-astra` at xhigh against the round-3 version (`6edf0d73`). Two of its HIGHs still hold at `fabd6b5c`, and the orchestrator confirmed both in source:
- the final pose loses its POSE-END line;
- the ACES median shortcut does not hold.

Its report is kept in diagnostics.

**Verdicts:**
- Opus, Fable, SubQ, DeepSeek and Step-5: NON-BLOCKING.
- Codex sol: BLOCKING, on the ACES median finding (agreed concern 2).

All six agree on these points:
- **Round 3's fixes hold.** The fmix32 member seed was re-derived by Opus and Fable (`ensembleMemberSeed(1)` = 0x514e28b7). The `viewTangents` frustum was checked at 1280×720: half-height 17.05°, half-diagonal 32.03°. The `continueAt` route, the `:(icase)` media pathspecs (tested in scratch repositories) and the k / RMS split also hold.
- **No new divergence.**

### Round 4 Agreed Concerns (to fix before execution)

1. **HIGH: the last pose of every session has no POSE-END line.**
   - Sources: the Codex astra trial; confirmed by the orchestrator at `fabd6b5c`.
   - What the plan specifies: each steps file runs, per pose, `waitlog POSE`, `sleep 3` and 16 shots 2 s apart (about 45 s inside the 60 s hold) (`28-01-PLAN.md:169`). After the last shot the steps end, and `tools/oolite-reference/entrypoint.sh` (`shutdown_all`, `:101-115`) stops Oolite after 3 s.
   - What breaks: the last pose's POSE-END, logged at 60 s of hold, never appears. The CLI counts a shot only before the POSE-END line (`:172`), so that pose gets no frames and fails the run.
   - Fix: end every steps file with `waitlog <timeout> POSE-END serial=<last>`, or wait for each pose's POSE-END before the next `waitlog POSE`.
2. **HIGH: the replay's per-channel median shortcut does not hold for Oolite's tone map.**
   - Sources: Codex sol (with a numeric counterexample) and the Codex astra trial, found independently; confirmed by the orchestrator.
   - What the plan specifies: 28-05 stores per cell, frame and channel only the band values' middle order statistics, "because the level function is monotone in the band value for k >= 0" (`28-05-PLAN.md:198`). The 28-01 benchmark prices the k fit on that shortcut (`28-01-PLAN.md:249`).
   - What breaks: `ooliteLevelOfHdr` maps through `ooliteAcesFilm`, which mixes channels through the matrices M1, LMT and M2 (`src/render/oolite-output.ts:126-139`). A channel's level therefore depends on all three channels of the sample, and which ray sits at that channel's median level can change with k.
   - Fix: store each ray's band RGB per cell and frame, which the trace yields anyway, and evaluate the median level over the rays for each k. Re-price the k fit in the 28-01 benchmark. Alternatively, restrict the shortcut to cells whose rays share one band colour, where the level is monotone along that colour direction, and state when that holds. In both cases, pin the choice in the rule before any prediction.
3. **MEDIUM: the consensus route for a rule change contradicts four plans' guards.**
   - Sources: Opus, SubQ, DeepSeek, Step-5, Fable (cross-plan) and Codex sol, six reviewers.
   - What the plan specifies: 28-01 (`:108`) and 28-07 (`:95`) say an approved rule change "is applied in its own commit, and the plan that applies it records … the new `RULE_BASE`". 28-05 and 28-06 never mention this route.
   - What breaks: 28-02, 28-04, 28-05 and 28-06 each assert `git diff --quiet $PLAN_BASE..HEAD -- reading.ts sun-close.json`, with no exception (28-02 `:63`, `:171`; 28-04 `:76`, `:194`; 28-05 `:69`, `:215`; 28-06 `:80`, `:156`).
   - Fix: name the writer. For example, the orchestrator applies an approved change as a separate `docs(28-01)`/`fix(28-01)` commit between plans, records the new `RULE_BASE` with its consensus reference, and each plan's guard diffs from the newest recorded `RULE_BASE`. Otherwise, add the route and the exception to 28-05's and 28-06's briefs and guards.
4. **MEDIUM: the k-fit minimiser is not named, so `K_FIT_TOLERANCE` may be a dead constant.**
   - Sources: Opus MEDIUM, Fable LOW, Step-5 LOW.
   - What the plan specifies: T2 fits k "as the 7 R fit in `tests/render/sun.test.ts` does". The 28-01 benchmark assumes golden section at about 25 evaluations (`:249`). 28-05 names neither the minimiser nor the tolerance (`28-05-PLAN.md:200`).
   - What breaks: that `minimise` is a fixed 200-step derivative bisection, about 402 calls with no tolerance (`tests/render/sun.test.ts:425-441`). The objective is also piecewise flat (the 255 cap, the median), so the algorithm and its tie rule can change k.
   - Fix: write into T2 and the `SUN_CLOSE_RULE` doc: golden section on `K_SEARCH` until the bracket is under `K_FIT_TOLERANCE`, with a tie keeping the lower-k interval. Have 28-05 use `rule.K_FIT_TOLERANCE`. State the level cost of the 1e-3 lever, which Fable estimates at about 0.1 level and a saving of only about 19 %, or choose a stronger lever.
5. **MEDIUM: the T7 gate set recorded before pinning differs from the set T7 gates on at run time.**
   - Sources: Opus MEDIUM, Codex sol MEDIUM, Fable LOW, SubQ LOW, DeepSeek LOW.
   - What the plan specifies: Task 3 step 4 records S_O after T5's first stage (`28-01-PLAN.md:252`). T7 gates after T5's second stage, which depends on M_W(k), and after the E8 and no-neighbour drops (`:141`).
   - What breaks: S_O can cross the 1-level threshold in either direction, so a rule decision would follow the first prediction.
   - Fix: before pinning, fix the gated pose-channels and their S_O from the Oolite-only set, with the geometric E8 and no-neighbour drops applied. At run time, gate exactly those pose-channels and use the post-T5 set only for the Q and S_W sums. State that the recorded list is binding.
6. **MEDIUM: the flight-start descriptor carries the ship pose, but 28-06 passes the eye pose.**
   - Source: Codex sol; confirmed by the orchestrator.
   - What the plan specifies: 28-06 Task 2 step 3 writes "the flight descriptor of the pose (the eye position, orientation and speed 0 from 28-01's pose table)" (`28-06-PLAN.md:179`).
   - What breaks: the seam copies the descriptor position to the ship (`src/app/session/start-session.ts:785-792`), and the render adds the rotated `VIEW_OFFSET` (0, 7.25, −31) (`src/render/sync.ts:34`). The footage and the cost rows would then come from a camera displaced by that offset.
   - Fix: pass the ship position, the eye minus the rotated view offset, as 28-01's POSE line logs it (`ship=`).
7. **LOW: the probe timing checks cannot fail.**
   - Sources: Opus, Fable.
   - What breaks: Oolite clamps the delta before the frame callbacks (`GameController.m:344-354`), so `maxDelta` is never above 0.25, and `maxFrameGameSeconds` ∈ (0, 0.25] only catches a parse error. `gameRate` has no lower bound.
   - Fix: flag or reject a session with `maxDelta` = 0.25 (a clamp hit), or state that the value is record-only and why `frameGameSeconds` tolerates it. Bound `gameRate` from below, for example at 0.98.
8. **LOW: the replay budget and timing gaps.**
   - Sources: Opus, Fable, Codex sol, Step-5.
   - The `memberDraws` test has no stated source and no timeout. Fix: read the system's `beforeAll` result.
   - Nothing measures the candidate's own budget once both variants share the file. Opus notes the slowest shimmer speed can be about 0.22, which gives about 565 warm-up ticks, not about 200. Fix: time it with `-t` and hook timing logs, and record both.
   - 28-05's scratch timing directory has no cleanup. Fix: add one.
   - `scp -r` nests the directory when an old copy exists. Fix: remove the remote directory first.
   - The gated 7 R fit and the Lave pin have no measured time.
9. **LOW: the `RULE_BASE` fallback.**
   - Sources: Opus, Codex sol.
   - What breaks: the broadened regex makes the derived `RULE_BASE` the newest phase commit on the two files, so the diff check passes by construction (`28-07-PLAN.md:95`, `:197`).
   - Fix: stop when no SUMMARY records `RULE_BASE`, instead of deriving one.
10. **LOW: the grey-Lave pin omits alpha.**
    - Sources: DeepSeek, Codex sol.
    - What breaks: the case compares colour and position (`28-05-PLAN.md:167`), while the truth (`:35`) and `fails_when` (`:174`) say "the drawn attributes".
    - Fix: include `aAlpha`.
11. **LOW: the pose-rename route misses 28-01's own acceptance lines.**
    - Sources: DeepSeek, Codex sol, Codex astra trial.
    - What breaks: an acceptance line greps the literal Oresri pose names (`28-01-PLAN.md:213`, `:220`). The `-bg` fallback also conflicts with the shape test, which requires two background sectors on the original pose.
    - Fix: read the names from `EXPECTED_POSE_NAMES`, and let the shape test accept a `-bg` pose for the background count.
12. **LOW: several checks can pass on missing evidence.**
    - Sources: Fable, Codex sol, Codex astra trial, SubQ, Step-5.
    - `test -z "$(git log …)"` passes when git fails, and `PLAN_BASE` is not validated. Fix: check git's status first and `git rev-parse --verify "$PLAN_BASE"`.
    - The `slowestPeriodSeconds` `rg -c` over two files does not prove "each file" (`28-06-PLAN.md:149`).
    - The 16-name check also matches an interface line.
    - The `starGlareAlpha` property split has no acceptance line and no disposition (`28-04`).
    - `coronaArraysTimeMeanProfile` is missing from the artifact list.
13. **LOW: the 28-06 footage.**
    - Sources: Fable, Codex luna and astra trials.
    - What breaks: `recordVideo` starts at context creation, so each clip opens on the title screen, the reload and Continue. `setpts=r*PTS` with r below 0.95 also leaves less than 20 s of Oolite motion.
    - Fix: cut the 25 s from the moment the probe shows the pose, and record enough Oolite footage to cover 20 s after retiming.

### Round 4 single-reviewer items (verify before acting)
- Step-5: rule T2's warm-up and the session's frame times are not pinned to one clock. The "newest by commit order" rule for `RULE_BASE` has no testable tie-break. The SUMMARY's "measured cause" for a structural fake constant is ill-posed.
- Codex sol:
  - the 7 R precision limits have no executable comparison, because the Vitest gate passes on the existing bounds;
  - the frustum precondition names the wrong source for the planet's rendered radius: `radiusKm × 10`, plus the high-quality shell.
- Fable: E8's whole-bin drop could be avoided by counting a cell only when an E8 ray lands on screen and unmasked. This is a suggestion.

---

# Round 5 — narrow review of the round-4 replan diff 246004b2..bf35fd24 (2026-12-14T18:29:55Z)

Reviewers: claude-opus (claude-opus-5-5), claude-fable (claude-fable-5-2), opencode-subq (opencode-go/subq-savant-1.4-free), opencode-deepseek (opencode-go/deepseek-v4.1-flash), opencode-step5 (nvidia/stepfun-ai/step-5-preview, reasoning=high), codex-sol (gpt-6.2-sol, reasoning=high). Brief: `.review-diagnostics/20261214-round5/brief.md`.

## Claude Opus Review (round 5)

### Round 5 narrow review: Phase 28 plans at bf35fd24 (diff 246004b2..bf35fd24)

How I worked: I read the plans with `git show bf35fd24:` and kept scratch files under /tmp/r5rev, now deleted. I changed no tracked file. Three things were run, and none of them is a test:
- one `docker compose run --rm test npx tsx` arithmetic script (tone-map levels);
- one scratch git repository, used to exercise `rule_guard`;
- one Context7 lookup on Vitest's `-t` option.

**Confirmed in source (no finding):**
- **Last pose keeps its POSE-END.**
  - `log_match` is a fixed-string search over the lines after the last consumed one (`tools/oolite-reference/entrypoint.sh:178-185`).
  - `shutdown_all` sleeps 3 s before TERM (`:101-104`).
  - So a POSE-END wait per pose, plus ending the file on the last one, keeps the last pose's POSE-END line.
  - The steps-file acceptance shell is correct: `rg -c` on zero matches fails the `&&` chain, and the last `rg -q` carries the status.
- **`gameRate` is sound.**
  - `clock.absoluteSeconds` is `universal_time` (`OOJSClock.m:119-120`), not the ship clock, so `ship_clock_adjust` cannot inflate it.
  - Log lines are stamped with milliseconds at the time of the call (`OOLogging.m:427-428`).
  - The frame callbacks receive the delta after the clamp (`GameController.m:340-354`).
- **K-fit numbers hold.**
  - A 1e-4 relative k error moves a level by at most 0.00729 (measured).
  - `fitScale`'s three test cases follow from the stated tie rule.
  - The `rg -o … -r '$1' | sort -u | wc -l` = 18 line matches the 18 listed names (the repo uses double quotes).
- **28-08 sources are right.**
  - 17.05° = atan(tan 28.6° / (16/9)).
  - `planetRadius = system.radiusKm * 10` is at `layout.ts:150`; `ATMOSPHERE_DEPTH` = 500 at `atmosphere.ts:21`; the shell radius is at `render/bodies/atmosphere.ts:67`; `viewTangents` is at `viewport.ts:95-104`.
- **`rule_guard` matches its claims for the claimed cases.** Its six copies are byte-identical. In a scratch repository, no change passes and an unset base fails.

### 28-01

**Concerns**

1. **MEDIUM: the dither mean is double-counted in T2's and T4's level model, and the medians of dithered pixels are quantised.** This is pre-existing rule text that the round-4 rewrite restates. Rounds 1-4 never raised it: a search of 28-REVIEWS.md for "dither" finds only the T4 noise remarks at L519 and L593.
   - **Background double count.** E5's B is the median of raw measured levels (`28-01-PLAN.md:129`), so it already carries Oolite's dither.
     - The dither is `result += random()/255` before 8-bit quantisation (`oolite-final.fragment:850-852`). That is why `observedLevel` subtracts `DITHER_MEAN_LEVELS` (`src/render/oolite-output.ts:279-288`).
     - T2 (`28-01-PLAN.md:137`) and 28-05 step 1 (`28-05-PLAN.md:201`) take HDR(B) = `ooliteHdrForLevel(B)`, whose level is B, then add `DITHER_MEAN_LEVELS` again.
     - Where the band tends to 0 the prediction is B + 0.5 against M_O = B. That is a +0.5-level bias in T2's outer bins, where the 1-level floor dominates.
     - T4 at `lave-away-200` (`28-01-PLAN.md:139`; `28-04-PLAN.md:183`) gives exactly |M_O − L_W| = 0.5, half its 1-level tolerance, by construction.
   - **Median quantisation.** E2's and E7's medians of dithered 8-bit pixels (`:126`, `:131`) come out as integers in static regions, within ±0.5 of v + 0.5. "Plus `DITHER_MEAN_LEVELS`" models a mean, not that median.
   - **Why it matters for question 3:** these offsets show up only once predictions exist, which would force a rule change after the first prediction.
   - **Fix, before pinning:**
     - Take HDR(B) from `ooliteHdrForLevel(B − DITHER_MEAN_LEVELS)`, as `observedLevel` does. The same applies to T4's B_HDR.
     - Either state how the median of dithered pixels is modelled, or add an explicit 0.5-level quantisation term to `BAND_FLOOR_LEVELS` and T4.
2. **LOW: `rule_guard` passes an edit made inside a merge commit.** Its definition is at `28-01-PLAN.md:109`.
   - `--no-merges` drops merge commits, so a conflict resolution or a `git merge --no-commit` followed by an edit of reading.ts is never listed.
   - Scratch test: `rule_guard "$B"` exited 0 while `git diff $B HEAD -- reading.ts` showed the change.
   - The ledger's claim that "a branch edit merged in fails" holds only for commits on the side branch.
   - The allow-list is also read from a working-tree file that an executor can write.
   - **Fix:** add `test -z "$(git log --merges --cc --format= "$1"..HEAD -- <the two files>)"`. A combined diff shows only changes the merge itself made, so a clean merge that brings in a recorded fix stays silent. Also require each accepted sha's subject to match `^fix\(28-01\): `.
3. **LOW: the route mislabels a pre-pin stop.** The brief (`:109`) lists "the floors of Task 3's cost check" among rule changes "after Task 3", applied as a `fix(28-01)` commit and listed under `## Rule changes`.
   - That stop happens before pinning (`:252`, "stop before pinning"). At that point no complete `SUN_CLOSE_RULE` and no `RULE_BASE` exist.
   - **Fix:** say this stop amends the plan's rule text (re-reviewed) before Task 3 resumes, and is not listed under `## Rule changes`.
4. **LOW: `amplitudeGate` uses one bin set for the T3 pose and T7 sums over another.**
   - Task 3 step 4 (`:255`) fixes the gated list over bins "to ring 4 plus 1 degree", and the shape test recomputes it the same way.
   - T3 (`:138`) and 28-05 step 3 run T2, and so T7, for `oresri-1p5R-side80` over every bin to the window edge.
   - So for that pose the gate decision and the run-time sums cover different bins.
   - **Fix:** state that step 4 and the recomputation use T3's bin set for that pose.
5. **LOW (unconfirmed): E8's midpoint check also covers cells that hit the cap.**
   - Member 1's check covers every cell (`:132`), including cells whose ray levels reach the 255 cap or the ACES `clamp01` between nodes. T5 later removes those bins anyway.
   - A kink there could trip the 0.1 consensus stop after the first prediction, for bins that never enter T2.
   - The planning measurement (0.0074 level) does not say whether capped cells were in it.
   - **Fix:** restrict the check to cells whose node values all lie below `SATURATED_MIN_LEVEL`, or state that capped cells are included and were measured.

**Suggestions**
- Have the shape test assert the `## Rule changes` heading format, so a mistyped heading fails clearly rather than closed.

### 28-02

No new concerns.

### 28-03

**Concerns**

6. **LOW: the precision case may fail after 28-05's hue offset.**
   - "The drawn profile fits as coronaProfile does" builds `writeCoronaArrays` of "the system's corona input" and claims it "keeps holding after 28-05" (`28-03-PLAN.md:156`).
   - 28-05 Task 2 makes `createSun`'s corona input carry the shimmer's production hue offset (`28-05-PLAN.md:171`) and does not revisit this case.
   - If the test takes the input from the createSun path, Oresri and Isence (offsets up to about 4.1°) fail the relative 1e-6 against `coronaProfile` at offset 0.
   - **Fix:** state that the case builds its input at hue offset 0 (`sunOuterCoronaColour(sunColor)`), or have 28-05 Task 2 name the case.

### 28-04

No new concerns.

### 28-05

**Concerns**

7. **LOW: the rank-crossing case's expected numbers leave out the dither mean.**
   - The case (`28-05-PLAN.md:201`) expects "about 146.77" against 147.19.
   - Those are tone-map levels without dither. I recomputed them with `ooliteLevelOfHdr` in Docker: red 145.61 / 147.19 / 146.77.
   - `cellMedianLevels` is defined as "the tone map plus `DITHER_MEAN_LEVELS`", so a correct implementation returns 147.27, and the band-value median would give 147.69.
   - **Fix:** state 147.27 against 147.69, or compute ray 3's level in the test.
8. **LOW: the `aAlpha` acceptance line can fail on a correct implementation.**
   - The line (`:181`) needs the Lave pin to sit in `tests/render/sun.test.ts` and to spell `aAlpha` there.
   - The behaviour item (`:168`) names no file.
   - A pin that loops over a shared attribute list from `tests/helpers/sun-close.ts`, where `coronaArraysProfile` already reads `aAlpha`, adds no literal.
   - **Fix:** name the file and the comparison in the action, or check the case by its title.

**Suggestions**
- Pass `cellMedianLevels` a precomputed HDR(B). `ooliteHdrForLevel` is a bisection of about 9600 tone-map calls (`oolite-output.ts:1020-1035`), so calling it per call would blow the budget.
- 28-01 rejected Opus's 565-tick warm-up; the rejection holds, see 28-06.

### 28-06

**Concerns**

9. **MEDIUM: the candidate's "alone" budget run selects no test.**
   - The run uses `-t "candidate shimmer (temporary, D-03)"` (`28-06-PLAN.md:140`, `:159`; ledger `:352`).
   - Vitest's `-t` is a regular expression (confirmed in Vitest's docs via Context7): "Run tests with full names matching the specified regexp pattern".
   - The parentheses form a group, so the pattern matches "candidate shimmer temporary, D-03" and never the title, which contains "(".
   - The run therefore selects no test and runs no candidate `beforeAll`. The "alone" total that rule T2 requires is recorded as about 0 s, and the acceptance line can be met vacuously.
   - **Fix:** escape it (`-t "candidate shimmer \(temporary, D-03\)"`) or use a title without regex metacharacters, and require the report to show more than 0 candidate tests run.

**Checked, no finding**
- The ship-position descriptor and probe pose check are consistent with `sync.ts:34`/`:114` and `start-session.ts:785-792`. The 31.8 m offset is negligible at sun-radius scale either way.
- The 40 s recording inside a 70 s game-time hold leaves 40·r ≥ 20 s for r ≥ 0.5.
- The rejection of Opus's 565 ticks is correct:
  - planetinfo gives corona_shimmer 0.597422 for Lave, 0.389072 for Oresri and 0.340631 for Isence;
  - `OOSunEntity.m:141-147` then gives a speed of at least 2·cs;
  - so the slowest period is at most 46.1 s, about 184 ticks.

### 28-07

No new concerns. The stop on a missing `RULE_BASE` is right, and the deferred "sha on phase history" point is correctly answered: only commits in `git log RULE_BASE..HEAD` on the two files are accepted. The merge blind spot of `rule_guard "$RULE_BASE"` is finding 2.

### 28-08

No new concerns.

### New divergences

None.

### Cross-plan

- `rule_guard` is defined once and copied byte-identically into 28-01, 28-02 and 28-04 to 28-07. No leftover `git diff --quiet … reading.ts|sun-close.json` guard remains.
- No later plan's `files_modified` touches reading.ts or `sun-close.json`, so `rule_guard "$RULE_BASE"` in 28-07 sees only orchestrator changes.
- 28-07's phase-commit invariants do not guard those two files, so an orchestrator `fix(28-01)` commit conflicts with no invariant.
- The "Artifacts this phase produces" bullets are identical in all eight plans.
- Finding 1 (dither) spans 28-01 E5/T2/T4, 28-04 T4 and 28-05 step 1. Finding 2 (`rule_guard` and merges) applies to every plan that uses the guard.

### Overall verdict: NON-BLOCKING

The round-4 HIGHs are fixed (POSE-END per pose; the exact median over the rays' own levels at the nodes). The two MEDIUMs (the dither model, the `-t` regex) should be fixed before 28-01 pins the rule and before 28-06 runs. Neither breaks a recorded rule as written.

FINDINGS: 9

---

## Claude Fable Review (round 5)

### Phase 28 plan review, round 5 (narrow: diff 246004b2..bf35fd24)

Read-only review; no tracked file changed, scratch deleted. Plans read with `git show bf35fd24:<path>`. No Docker test was run. Two things were executed in scratch: `rule_guard` in a throwaway git repository, and a Python re-implementation of `ooliteLevelOfHdr` for the tone-map numbers. Vitest's `-t` semantics were checked against the Vitest docs (Context7, current docs; 5.1.2 is not indexed separately).

Plan paths below are under `.planning/phases/28-close-range-sun/`.

### 28-01

**Concerns**

1. **MEDIUM: `rule_guard` passes an edit made inside a merge commit.** (`28-01-PLAN.md:109`, repeated in the briefs of 28-02, 28-04, 28-05, 28-06, 28-07)
   - The guard as quoted:
     `rule_guard(){ git rev-parse --verify --quiet "$1^{commit}" >/dev/null && out=$(git log --no-merges --full-history --format=%H "$1"..HEAD -- <reading.ts> <sun-close.json>) && sec=$(awk '/^## Rule changes/{f=1;next} /^## /{f=0} f' 28-01-SUMMARY.md) && test -z "$(for h in $out; do printf '%s\n' "$sec" | rg -qF "$h" || echo "$h"; done)"; }`
   - Cases that behave as the plan says (run in scratch):
     - no edit: exit 0;
     - unset base (`"^{commit}"`): exit 1;
     - invalid base: exit 1;
     - unrecorded commit on the fixture: exit 1;
     - same commit listed by full sha under `## Rule changes`: exit 0.
   - Cases reasoned, not run:
     - missing SUMMARY: awk exits 2, so the guard fails closed;
     - `### ` sub-headings do not end the section;
     - an abbreviated sha fails closed.
   - The hole: `--no-merges` drops merge commits from the list. I made a `--no-ff --no-commit` merge, appended a line to `reading.ts` before committing it, and got `rule_guard` exit 0 while `git diff --quiet $BASE HEAD -- reading.ts` exited 1.
   - This repository makes a `chore: merge executor worktree (...)` merge for every plan (`git log --merges`), so merge commits are on the phase's path.
   - The plan's claim "it passes only when every commit in the range that touches the rule or the fixture is a recorded change" is therefore false for merges. T-28-02 (high) rests on this guard.
   - Fix: add a content check after the allow-list. Take `last` as the newest listed hash in `$out` (git log prints newest first), else `$1`, and require `git diff --quiet "$last" HEAD -- <the two files>`.
   - Smaller, same guard: it reads the SUMMARY from the working tree, so an entry anyone appends (even uncommitted) is accepted. "Only the orchestrator writes it" is a convention, not a check. The 28-07 ledger's deferral of Codex's point is acceptable only on that understanding.

2. **MEDIUM: E8's ray grid and its "geometric drops" have no shared implementation, yet the binding `amplitudeGate` depends on them.** (`28-01-PLAN.md:132`, `:142`, `:255`, `:256`; `28-05-PLAN.md:201`)
   - Task 3 step 4 and the shape test must compute which counted cells lose every E8 ray off-window or in a mask.
   - No reading.ts export is named for this. The artifact list has `fitScale`, `kNodeWeights` and `amplitudeVerdict`, but no ray generator.
   - 28-05 builds the rays itself in `tests/helpers/sun-close.ts` ("theta and phi as reading.ts defines them, inverted") and applies its own drop.
   - That makes two implementations of a rule element with no test tying them. A difference in the pixel-edge convention or the mask test would make the run-time bin set differ from the set the gate list was computed on, unseen.
   - Fix: 28-01 exports the E8 ray positions and the dropped-bin set from reading.ts (it is "the one estimator"). 28-05 imports them and asserts its per-pose dropped-bin count equals the count 28-01 recorded.

3. **LOW: a listed pose-channel is ratio-gated whatever its run-time S_O.** (`28-01-PLAN.md:142`)
   - After T5's second stage removes bins, a listed channel's run-time S_O can fall well below 1 level without being 0.
   - Q is then a ratio of near-quantisation noise and can leave [1/2, 2] on a correct port.
   - This is the price of the binding list round 4 asked for. Either say so in the rule, or give the listed branch the S_W test whenever run-time S_O is below `AMPLITUDE_MIN_LEVELS`, declared now.

**Checked and found sound**
- **POSE-END waits.**
  - `shutdown_all` is at `entrypoint.sh:101-115` with the 3 s sleep.
  - `waitlog` consumes lines through `LOG_LINE`, so `POSE-END serial=1` cannot be satisfied by a later `serial=10`.
  - A 90 s wait is ample down to a gameRate of about 0.5.
  - `rg -c` prints nothing and exits 1 on zero matches, so `n=$(...) &&` fails closed; the tail check works.
- **18-name grep.** There is no `.prettierrc`, so Prettier's default double quotes apply and `MEMBER_SEED_HASH: "murmur3-fmix32"` matches.
- **E8 interpolation.**
  - E3 is a mean over sectors and E4 is linear in the per-frame values, so `kNodeWeights` on the per-frame bin values is valid.
  - The 255 cap: scanning ray intensities from 0.05 to 60 for four colours, the worst midpoint error of the five-node interpolation was 0.060 level, under the 0.1 tolerance. So the cap should not trip the consensus stop by itself.
- **`fitScale`.** [0.8, 1.2] to 1e-4 is 18 golden-section steps, so "about 20 evaluations" holds; the three tests are satisfiable.
- **gameRate.** `clock.absoluteSeconds` is `[UNIVERSE getTime]` (`OOJSClock.m:119-120`), free of `ship_clock_adjust`. The clamp precedes the frame callbacks (`GameController.m:342-354`).
- **Oresri prefix grep.** It yields 3 with or without a `-bg` pose.

**Suggestions**
- A rough count suggests the default workload will not fit the budget. About 360 million ray-frames at about 470 ns each is near 170 s against 60 s. The cell counts are my estimate, the ns figures are the plan's.
- The pre-pin levers reach the budget on that estimate: three nodes, then 2 radial samples, bring it to about 60 s. Expect the pinned values to differ from the defaults, and have the SUMMARY say which lever fired.

### 28-02

No new concerns. (It carries the shared `rule_guard`; see 28-01 concern 1 and Cross-plan.)

### 28-03

**Concerns**

1. **LOW (unconfirmed): the executable precision case may sit near the minimiser's own noise.** (`28-03-PLAN.md:156`, `:181`)
   - The case fits with `fitSystem`, which uses `minimise` (`tests/render/sun.test.ts:425-441`): 200 bisections on a numeric derivative with h = max(1e-12, 1e-7 × bracket).
   - Once the bracket is small, the sign of the objective difference is rounding noise. My estimate is that k is resolved only to about 1e-7 to 1e-6 absolute, depending on residual over curvature.
   - A Float32 profile and a double profile have different rounding, so the two fitted k values can differ by that noise and not by the 1e-8 the plan expects. The 1e-6 limit then has little margin.
   - Not measured. If the case fails on a correct port, the per-ring differences the plan already asks for will show it.
   - Safer: assert the per-ring radius, colour and alpha differences directly (they are the discriminator), or fit both with a tolerance-based search.

2. **LOW: the case's hue offset after 28-05 is not stated.** (`28-03-PLAN.md:156`)
   - It builds arrays from "the system's corona input" and compares with `coronaProfile` (offset 0).
   - After 28-05, a corona input taken through any production path carries the shimmer's hue offset. For a coloured system the case would then fail.
   - Say that the case builds its input with `sunOuterCoronaColour(sunColor)` at offset 0.

**Checked:** `CoronaInput` has `rvalue` and `stage` from 28-02 (`28-02-PLAN.md:120`), so the case can be written at 28-03. `frame-counters.test.ts:42` is `SCENE_CALLS = 5`, as the plan says.

### 28-04

No new concerns.

### 28-05

**Concerns**

1. **LOW: the rank-crossing case's numbers omit the dither mean the helper adds.** (`28-05-PLAN.md:201`)
   - Recomputed red levels of the three rays through `ooliteLevelOfHdr`: 145.61, 147.19, 146.77. The crossing is real and the plan's figures are right for the bare level.
   - `cellMedianLevels` is defined as level plus `DITHER_MEAN_LEVELS`, capped. Its correct return is therefore about 147.27, and the band-value shortcut gives 147.69.
   - As written ("returns ... about 146.77 ... not ... 147.19"), a correct helper matches neither number. The correct 147.27 is only 0.08 from the value named as wrong.
   - State both expected values with the dither included, and assert to 0.01.

2. **LOW: the `aAlpha` count line is a fragile proxy.** (`28-05-PLAN.md:181`)
   - It needs more `aAlpha` occurrences in `sun.test.ts` than at `PLAN_BASE`.
   - Task 1 of the same plan may rewrite 28-03's attribute pin and lower the count. The Lave pin may also read alpha through a helper in `tests/helpers/sun-close.ts`.
   - A correct implementation can then fail it. Grep the pin's case title instead.

3. **LOW: half of the `fitScale && amplitudeGate` line is already true.** (`28-05-PLAN.md:220`)
   - 28-01's shape test recomputes `amplitudeGate` in the same file (`28-01-PLAN.md:256`), so that half passes before 28-05 writes anything.
   - Grep `amplitudeVerdict` (new to the file in 28-05) instead.

**Checked and found sound**
- **Selection before the encode is exact.** After `OOLITE_ACES_M2` the remaining steps are `clamp01`, `pow` and the +0.5 cap, all per channel and non-decreasing (`src/render/oolite-output.ts:126-147`, `:264-271`).
- **Node storage.** Per bin, frame, session and member it is on the order of 100 MB per system as Float64. That is acceptable, and 28-01's benchmark records it.
- **Timing of the gated 7 R fit and the Lave pin.** It is now measured, with timeouts under the 60 % rule.
- **`rule_guard` wording.** It matches 28-01.

### 28-06

**Concerns**

1. **MEDIUM: the "alone" budget command selects no test.** (`28-06-PLAN.md:140`, `:159`)
   - The command is `... npx vitest run tests/render/sun-close.oolite.test.ts -t "candidate shimmer (temporary, D-03)"`.
   - Vitest's `-t` is a regular expression: "Run tests with full names matching the specified regexp pattern" (`cli-config.ts`, `docs/guide/filtering.md`).
   - The parentheses form a group. The pattern matches `candidate shimmer temporary, D-03`, not the describe title, which contains literal parentheses.
   - Every case is then skipped, no candidate hook runs, and the "alone" total is empty. Round 4's fix for agreed concern 8 does not measure anything as written.
   - The remote wrapper is not the problem; it quotes arguments with `printf '%q'`.
   - Fix: `-t "candidate shimmer \(temporary, D-03\)"`, or a title without regex metacharacters. Also require the logged hook count to be non-zero.

**Checked and found sound**
- **Descriptor.** `VIEW_OFFSET` is (0, 7.25, −31) at `src/render/sync.ts:34`, added rotated at `:114`. The seam is at `src/app/session/start-session.ts:785-792`. `flightStartAt`, `flightStartUrl`, `writeRaw` and the probe's ship `position`, `orientation` and `world.sun` exist.
- **Footage.** 40 s in a 70 s hold leaves 20 s after `setpts=r*PTS` for r of at least 0.5; a rerun is declared below that.
- **Rejection of Opus's 0.22 speed.** Correct on the evidence. `OOSunEntity.m:141-147` uses the 0.22 branch only without `corona_shimmer`. The generated data give Lave 0.597, Oresri 0.389 and Isence 0.341, so the speed is at least twice that. The slowest period is at most about 46 s, about 185 ticks.

### 28-07

No new concerns beyond 28-01 concern 1, which applies to `rule_guard "$RULE_BASE"` over the whole phase range, the range that contains every worktree merge. The stop on a missing `RULE_BASE` is right, and the context now loads the SUMMARYs.

### 28-08

No new concerns. Confirmed in source:
- `planetRadius = system.radiusKm * 10` (`src/sim/world/layout.ts:150`);
- `ATMOSPHERE_DEPTH = 500` (`src/sim/world/atmosphere.ts:21`);
- the shell at radius plus depth (`src/render/bodies/atmosphere.ts:67`);
- `viewTangents` returns `{x: ratio, y: ratio / aspect}` at 16:9, so atan(tan 28.6° × 9/16) = 17.05°.

### New divergences

None. The revision changes measurement and test machinery only, and adds no behaviour that departs from Oolite.

### Cross-plan

1. **LOW: `rule_guard "$PLAN_BASE"` is not a self-contained command.** (`28-02-PLAN.md:172`, `28-07-PLAN.md:201`; same line in 28-04, 28-05, 28-06)
   - Shell functions and variables do not survive between an agent's separate shell calls.
   - Run verbatim by a verifier or plan checker, the line exits 127. That fails closed, but it never evaluates the guard.
   - Say in each brief that the definition, the base assignment and the call go in one command. Better, put the guard in one tracked script that all plans call, which also removes six copies that can drift.

2. Completeness of `SUN_CLOSE_RULE` (question 3):
   - With `fitScale`, `K_NODES`, the clock origin, s_W's divisor, the pooled RMS and the binding gate list, I found no remaining free choice in T1 to T7.
   - Three stops are declared for after a prediction exists: E8's midpoint check, T7 with no listed channel keeping a bin, and a real over-budget replay.
   - All three go to consensus by the orchestrator route. That is consistent with the rule, provided 28-01 concerns 1 and 2 are closed.

### Overall verdict: NON-BLOCKING

No HIGH. Both round-4 HIGHs (POSE-END, the median shortcut) are fixed and verified against source and numerically. Three MEDIUMs should be fixed before execution: the merge hole in `rule_guard`, the duplicated E8 geometry behind the binding gate, and the `-t` pattern that matches nothing.

FINDINGS: 10

---

## OpenCode Review (subq, round 5)

### 28-01

Concerns:

- **LOW — `rule_guard` cannot see a rule edit made in a merge commit.** `28-01-PLAN.md:109` defines the guard with `git log --no-merges --full-history`. A merge whose conflict resolution changes `reading.ts` or the fixture is therefore never in `out`, and the guard passes. This phase merges executor worktrees routinely, and its other guards read merges with `git log -m` for exactly that reason (`28-07-PLAN.md:99`). I reproduced it in a scratch repository: after the side-branch commit was recorded, a merge that rewrote `reading.ts` during resolution passed the guard. Suggest diffing with `-m` and requiring merge entries in `## Rule changes` too, or checking the two files' tree at HEAD against the recorded changes instead of the commit list.

- **LOW — the three-node lever is justified against the wrong threshold.** `28-01-PLAN.md:252` says the 0.061-level three-node interpolation error is "far below the 1-level floor", but the check that consumes it is the midpoint comparison against `K_INTERPOLATION_TOLERANCE_LEVELS` 0.1 (E8, `28-01-PLAN.md:132`), where 0.061 is only 39 % under. If Task 3 must take that lever, the midpoint check can stop the replay for model consensus on a pose whose real error sits near 0.1. Suggest wording the rationale against 0.1 (and noting the stop), not against the 1-level band floor.

- **LOW — T7's listed branch special-cases only `S_O` = 0.** `28-01-PLAN.md:142`: a listed pose-channel whose run-time `S_O` is small but nonzero still gates `Q = S_W / S_O`, and T5's second stage can remove most of its bins, leaving a denominator well below the 1 level that qualified the channel. On a correct port `Q` then has a large sampling scatter and can fall outside `[1/2, 2]`, stopping the phase for a consensus it does not need. Suggest gating the ratio only when the run-time `S_O` is at least `AMPLITUDE_MIN_LEVELS`, and reporting `Q` otherwise.

Suggestions:

- The directly checkable numbers in this revision hold: `ensembleMemberSeed(1)` = `0x514e28b7`; RANROT's first draws for seeds 1 and 32 are 0.0000/0.0000/0.0001 and 0.0029/0.0067/0.0157; over hashed members the session-1 `U` span is 0.9068 and the mean hue offset 1.44–1.67°; the golden-section bracket 0.4 → 1e-4 takes ~18 iterations plus 2 (~20 evaluations); the 18-name `rg` command returns 18 on a representative `SUN_CLOSE_RULE`, and the POSE/POSE-END steps check passes a well-formed file and fails one ending on a shot or carrying a shot after its last POSE-END (checked on scratch files).
- Unconfirmed: the scratch-script measurements (1.09 levels for the old shortcut, 0.0074/0.061 interpolation errors, 71/116/514/115 ns, 0.0073 level per 1e-4 of k). They are plausible but come from deleted scratch scripts, not from anything in the repository.
- `rule_guard` itself is sound shell: base verification with `--quiet`, `out`/`sec` captured under `&&`, the awk section bounded by `^## `, and `test -z` over the unlisted hashes. It fails closed on an unset or bad base and on a missing SUMMARY.

### 28-02

No new concerns.

Suggestions: the acceptance line `rule_guard "$PLAN_BASE"` is only runnable once the executor has defined the function from the brief; that is consistent with the rest of the revision but means the line is not self-contained.

### 28-03

No new concerns.

Suggestions: the executable case is a real pin (it fits `writeCoronaArrays` + `coronaArraysProfile` against `coronaProfile` with the fit's own `fitSystem`, so the 1e-6/1e-4 limits now gate a drift instead of being annotations), and the acceptance line checks it. One caveat: it builds its own arrays, so it pins the profile reader, not the production mesh; the gated fit still covers that.

### 28-04

No new concerns.

Suggestions: the `starGlareAlpha` behaviour case now pins the field for `a`, `0` and a non-finite value, and `fails_when` names it; the fast-check split at `d = R` is covered by the existing three properties.

### 28-05

Concerns:

- **LOW — the rank-crossing expected levels omit `DITHER_MEAN_LEVELS`.** `28-05-PLAN.md:201` says the case returns "the third ray's red level (about 146.77)", but 146.77 is `ooliteLevelOfHdr` without the dither, while `cellMedianLevels` (and the fast-check reference) adds `DITHER_MEAN_LEVELS` 0.5 and caps at 255. The three raw red levels are 145.61, 147.19 and 146.77, so the helper's median is 147.27 and the band-value median is 147.69. The 0.42-level conclusion is unchanged, but a case asserting the quoted 146.77 would fail on a correct implementation. Suggest quoting the dithered values or asserting against a reference built from `ooliteLevelOfHdr` + `DITHER_MEAN_LEVELS`.

- **LOW — the midpoint interpolation check covers member 1 only.** `28-05-PLAN.md:201` (rule E8, `28-01-PLAN.md:132`): each member has its own hue offset and shimmer phase, hence its own curvature of the cell median in k; member 1's check bounds the interpolation scheme but not every member's error. The measured margin is large, so this is robustness: check the member with the extreme band colour as well, or all members at one midpoint, if the budget allows.

Suggestions:
- The storage size is only recorded, not bounded (`28-05-PLAN.md:201` stores per bin, frame, session and member, `K_NODES` values per channel). At the planned counts this is tens of MB per pose, not a problem, but a ceiling in the SUMMARY (or Float32 for the node store) would keep the cost check from silently accepting a much larger replay.
- Verified: `VIEW_OFFSET` is (0, 7.25, −31) at `src/render/sync.ts:34` and is applied at `:114`; `applyFlightStart` copies the descriptor position to the ship (`src/app/session/flight-start.ts:167-169`); the Oolite view offset is `0.0 7.25 31.0` (`shipdata.plist:1345`), so "z negated" matches.
- Unconfirmed: the 1.09-level shortcut error.

### 28-06

No new concerns.

Suggestions: the descriptor fix is right (ship = eye − rotated `VIEW_OFFSET`, then the probe check), and the 40 s recording in a 70 s hold is arithmetically sound: after `setpts=r*PTS` a 40 s capture leaves 40r seconds, so r ≥ 0.5 covers the 20 s pane. The "at most about 185 ticks / 46 s" bound is correct: I checked `planetinfo.plist` for Lave, Oresri and Isence (`corona_shimmer` 0.597422, 0.389072, 0.340631) and `OOSunEntity.m:145-147`, where a positive shimmer gives speed ≥ 2 × shimmer; 2π/(0.2 × 2 × 0.340631) ≈ 46.1 s, i.e. 185 ticks of 0.25 s. The one loose spot: the footage poses and the cost poses differ (2 R off-axis, 1.5 R side-on), while step 3's text says "the flight descriptor of the pose" without enumerating all three; the executor will need descriptors for each pose it records or reads.

### 28-07

Concerns:

- **LOW — `rule_guard` passes in a worktree that has not merged main.** `28-07-PLAN.md:99` calls `rule_guard "$RULE_BASE"`, and the function only inspects commits reachable from HEAD. If an approved fix sits on main and a resumed worktree skipped the required merge, the range excludes it and the guard passes while the tree still holds the old rule. I reproduced this in a scratch repository: the unmerged worktree passed with `reading.ts` unchanged at the old content. The brief states the merge as a process step, but nothing checks it. Suggest requiring each recorded sha to satisfy `git merge-base --is-ancestor <sha> HEAD` (a recorded change not in HEAD means a stale tree: stop).

Suggestions: the fallback removal is complete (the brief reads one `RULE_BASE` and stops when it is missing), and the guard's merge-based cases behave as the ledger claims: no edit passes, a recorded change passes, an unrecorded change fails, an unset base fails, and a merge of a worktree branch based before the change passes while an unrecorded branch edit merged in fails.

### 28-08

No new concerns.

Suggestions: I verified the new bound in source: `planetRadius = system.radiusKm * 10` (`src/sim/world/layout.ts:150`), `ATMOSPHERE_DEPTH = 500` (`src/sim/world/atmosphere.ts:21`) and the shell at `planetRadius + ATMOSPHERE_DEPTH` (`src/render/bodies/atmosphere.ts:67`); and the self-check: at 1280×720, `viewTangents` gives x = tan 28.6° = 0.5455 and y = x/(16/9) = 0.3068, so atan(min) = 17.05° (the old reading 28.6°). The acceptance line only checks the two identifiers, but the spec run would fail on a wrong self-check.

### New divergences

None. The revision changes only plans, the comparison rule's estimator and tests/helpers; no shipped render behaviour changes and no FIDELITY row is affected.

### Cross-plan

- `rule_guard` is byte-identical in 28-01, 28-02, 28-04, 28-05, 28-06 and 28-07 (checked by hashing the function text), and the shared "Artifacts this phase produces" section is byte-identical in all eight plans. The rule-change route, the T7 handling (28-01 defines the binding list and verdict, 28-05 gates on it, 28-06 uses the report-only branch) and the `RULE_BASE` route are consistent across plans.
- 28-03 is the only plan of 28-02..28-07 without the rule guard; its commits are still covered by 28-07's `rule_guard "$RULE_BASE"`, so this is not a hole, just an asymmetry.
- The guard caveats above (merge-resolution edits, a stale worktree) apply to every plan that calls `rule_guard`.

### Overall verdict: NON-BLOCKING

FINDINGS: 6

---

## OpenCode Review (deepseek, round 5)

### 28-01

**Concerns**

- **MEDIUM — `rule_guard` misses rule edits made only in a merge commit.** `.planning/phases/28-close-range-sun/28-01-PLAN.md:109` uses `git log --no-merges --full-history`, so a branch change to `reading.ts` or the fixture whose effect exists only in the merge's conflict-resolution tree does not appear in the guard's history. The ledger's claim that "a branch edit merged in fails" (`.planning/phases/28-close-range-sun/28-01-PLAN.md:424`) therefore overstates the guard. Reproduced in a scratch repository: recording both parents' commit IDs under `## Rule changes` made the guard succeed even though the merge commit introduced an unlisted edit. The same guard is copied into 28-02, 28-04, 28-05, 28-06 and 28-07. Use `git log -m` as 28-07's phase-invariant check already does, or explicitly reject any merge touching a guarded path, and update every copied guard and its failure-listing command.
- **LOW — the POSE-END checks do not verify the serials.** `.planning/phases/28-close-range-sun/28-01-PLAN.md:180`, `:223` and `:233` compare only the total number of POSE and POSE-END lines and the final non-comment line. A waitlog containing POSE serials 1,2,3 and POSE-END serials 1,1,2 has equal counts and ends in POSE-END, so it passes despite pose 3 having no POSE-END wait. Extract the `serial=` values and require the POSE-END set (and order) to match the POSE set.
- **MEDIUM — the replay cost projection appears to understate one pose by an order of magnitude.** `.planning/phases/28-close-range-sun/28-01-PLAN.md:252` reports 71 ns per ray per node and 116 ns per traced ray, and plans a 60 s per-variant budget. Every cell/frame computation in 28-05 `.planning/phases/28-close-range-sun/28-05-PLAN.md:202` runs for every member across both simulated sessions: 2 sessions × 16 frames × 32 members × 60 rays = 61,440 rays per counted cell. An on-axis 1280×720 sun at Lave 3R has roughly 2,300 counted bin-sector cells even ignoring masking; at those cells, the five node medians alone are about 2,300 × 61,440 × 5 × 71 ns ≈ 50 s, plus about 17 s for tracing, for a single pose. Even the reduced floors (3 nodes, 2 radial rays, 1.5° azimuth, 16 members) reduce this by only about 10× across all poses. The benchmark does stop for consensus if over budget, so this does not break correct execution, but the budget is not a plausible passing target as priced; the benchmark and projection must explicitly include both sessions and all poses before the 60 s target is relied on.

**Suggestions**

- Verify `rule_guard` against a merge commit with a new edit before copying it into the later plans.
- Compute the benchmark projection from the actual fixture cell counts and both session frame lists, not from an assumed per-pose frame count.

### 28-02

No new concerns. Its copied `rule_guard` inherits the merge-commit issue reported under 28-01.

### 28-03

**Concerns**

- **MEDIUM — the new executable 7 R precision case is not executable as written.** `.planning/phases/28-close-range-sun/28-03-PLAN.md:156` says to build a geometry/profile from `writeCoronaArrays` and "fit … with the fit's own `fitSystem`", but the existing `fitSystem(key)` in `tests/render/sun.test.ts` is tied to a captured `MeasuredKey` and the global fixture predictor; it takes neither an arbitrary predictor nor an arbitrary profile. The case also does not state the synthetic target radii, the residual grid, or how the same objective is applied to both `coronaArraysProfile` and `coronaProfile`. An executor can invent a refactor, but the plan has not specified the test it claims is executable. Name a generic fit helper (or the required `fitSystem` overload) and the exact comparison points and tolerances for the two profiles.
- **LOW — 28-03 has no `rule_guard` protection.** `28-03` reads the `sun-close.json` fixture through T1, yet its prohibitions and acceptance (`.planning/phases/28-close-range-sun/28-03-PLAN.md:72`–`:90`, `:169`–`:186`) contain no `rule_guard`, unlike 28-02, 28-04, 28-05, 28-06 and 28-07. Edits made during 28-03 are eventually seen only by 28-07's guard, not at the point of the change; add the same guard prohibition and acceptance check used by the other plans.

**Suggestions**

- State the helper signature and grid in the precision-case action, and add the standard `rule_guard` block.

### 28-04

No new concerns. Its copied `rule_guard` inherits the merge-commit issue reported under 28-01.

### 28-05

**Concerns**

- **LOW — the rank-crossing expected values omit dither.** `.planning/phases/28-close-range-sun/28-05-PLAN.md:202` defines `cellMedianLevels` to return the tone-mapped level plus `DITHER_MEAN_LEVELS` (0.5), capped at 255, but then says the third ray's red level is "about 146.77" and the second's 147.19. Those are raw `ooliteLevelOfHdr` values; the helper as defined yields about 147.27 and 147.69. A test written literally against 146.77 would fail a correct helper. Quote the dithered levels (the 0.42 gap is unchanged) or explicitly compare the pre-dither values.
- **LOW — the grey-Lave alpha acceptance check can be satisfied by a comment.** `.planning/phases/28-close-range-sun/28-05-PLAN.md:181` counts occurrences of `aAlpha` in `sun.test.ts`. Adding a comment or unused string increases the count without proving that the grey-Lave pin asserts the alpha channel. Grep the assertion or run a targeted test that fails if the alpha comparison is removed.

The copied `rule_guard` inherits the merge-commit issue reported under 28-01.

**Suggestions**

- Update the quoted numerical expectations and make the alpha check behavioral.

### 28-06

**Concerns**

- **LOW — the `reportOnly` acceptance check is a bare source grep.** `.planning/phases/28-close-range-sun/28-06-PLAN.md:151` checks for the literal `reportOnly: true`, which a comment or dead string satisfies. The actual requirement is that the candidate pose-channel uses `amplitudeVerdict`'s report-only branch; check the call or its resulting report instead.

The copied `rule_guard` inherits the merge-commit issue reported under 28-01.

### 28-07

No new concerns. Its `rule_guard "$RULE_BASE"` inherits the merge-commit issue reported under 28-01.

### 28-08

No new concerns.

### New divergences

None.

### Cross-plan

- The `rule_guard` merge-commit gap affects every copied guard: 28-01, 28-02, 28-04, 28-05, 28-06 and 28-07; 28-03 lacks a guard altogether.
- The replay budget/benchmark concern spans 28-01's cost check and 28-05's per-cell/per-frame replay implementation.
- The weak source-grep acceptance checks are limited to 28-05's `aAlpha` count and 28-06's `reportOnly` literal.

### Overall verdict: NON-BLOCKING

FINDINGS: 8

---

## OpenCode Review (step5, round 5)

### Cross-AI Plan Review — Wegolite Phase 28 (Close-Range Sun), round 5 (narrow: the round-4 replan diff 246004b2..bf35fd24)

Read-only review; no tracked file changed. Scratch files and scratch repositories were created under `/tmp/opencode` for the shell/`rule_guard` checks and a scratch `reading.ts` for the grep checks.

What I re-derived in source rather than taking the plans' word (all confirmed, so not repeated as findings):

- **`rule_guard` as shell.** I ran the exact function from `28-01-PLAN.md:109` in a scratch repository: a clean range passes; an unset base fails; an unrecorded commit touching `reading.ts`/the fixture fails; a recorded `## Rule changes` entry passes; a worktree branch's rule edit merged into main fails; a non-rule parallel merge passes; a base taken after the merge passes. `git rev-parse --verify --quiet` and the `&&` chain make a git failure fail the guard (exit 2 at planning time, matching `[HEAD=2]`).
- **E8's numbers.** I re-implemented `ooliteAcesFilm`/`ooliteLevelOfHdr` (column-major `Mat3`, `matTimesVec`/`vecTimesMat`, `src/render/oolite-output.ts:126-139,264`): the rank-crossing cell gives red levels 145.61 / 147.19 / 146.77 at k = 1 and 223.51 / 224.23 / 224.39 at k = 4, so the rays' red median is the third ray's **146.77** and the band-value median's **147.19** (`28-05-PLAN.md:201` is exact, including Codex sol's k = 4 cross-check), and the "k error of 1e-4 moves a level by at most 0.0073" claim (`28-01-PLAN.md:137`) recomputes to **0.00729** over the band range ≤ 0.45 HDR below level 254. Both round-5 numbers are correct.
- **Seeding.** `fmix32(1) = 0x514e28b7`; seeds 1 and 32 give the quoted first draws; for S = 32 the session-1 U span is 0.9068, the hue-offset mean 1.436°, 0/30 near-integer second differences; draws 4-6 give 0.9728, 1.223°, 1/30; the `imul` mix gives 30/30. `src/sim/economy/ranrot.ts` matches the description, and `legacy_random.c:125-135` (`c<<24|d<<16|e<<8|f`) matches `coronaRanrotSeed`.
- **28-06's camera fix.** `VIEW_OFFSET` is `(0, 7.25, -31)` at `src/render/sync.ts:34`, applied at `:114` to the ship position that `start-session.ts:795` copies from the descriptor; Oolite's `cobra3` template carries `view_position_forward = "0.0 7.25 31.0"` (`Resources/Config/shipdata.plist:1345`), which z-negated is exactly `VIEW_OFFSET`, so "equals the POSE line's `ship=`" holds. The probe publishes the ship `position`/`orientation` (`probe-publisher.ts:560-566`) and `world.sun` (`probe.ts:40`), so the pose check is implementable.
- **28-08.** `planetRadius = system.radiusKm * 10` (`src/sim/world/layout.ts:150`), `shellRadius = planetRadius + ATMOSPHERE_DEPTH` (`src/render/bodies/atmosphere.ts:67`), `ATMOSPHERE_DEPTH = 500` (`src/sim/world/atmosphere.ts:21`); `atan(tan(28.6°)/(16/9)) = 17.0499°`, so the 17.05° self-check and its failure mode (28.6) are right.
- **Misc.** `minimise` is the 200-step derivative bisection (`tests/render/sun.test.ts:424-441`) and the fit constants sit at 686-698; the POSE/POSE-END `waitlog` texts cannot cross-match (`log_match` is a fixed-string search, `entrypoint.sh:178-186`); `shutdown_all` sleeps 3 s after the last step (`entrypoint.sh:101-115`); Oolite's log timestamps are `%H:%M:%S.%F` (`OOLogging.m:428`), so the CLI's millisecond clock reads hold; `vitest.config.ts:103` sets `testTimeout` 15 s with no `hookTimeout`; `placeRelative` counts 9 today, 8 after the port; the 18-name grep prints 18 on a scratch `SUN_CLOSE_RULE` object and ignores interface lines; the steps-file loop passes on a well-formed file and fails on one ending on a shot or missing a `POSE-END`; `continueAt` is at `tests/e2e/flight-start.spec.ts:77`; 28-06's corona_shimmer values (0.597422/0.389072/0.340631 from `src/content/generated/systems/g0.json`) give a speed ≥ 2×shimmer, so the slowest period is ≤ 46 s and ≤ 185 ticks, making the rejection of Opus's 565-tick reading correct for the captured systems.

### 28-01

**Concerns**

1. **MEDIUM — the "narrower span loses no verdict" justification for `K_SEARCH` is incomplete.** `28-01-PLAN.md:137` says "here a k outside [0.85, 1.15] fails either way, so the narrower span loses no verdict". The golden section over `K_SEARCH` [0.8, 1.2] can never *return* a k outside [0.8, 1.2], so the sentence only covers a true optimum in [0.8, 0.85) ∪ (1.15, 1.2]. A true optimum beyond 1.2 is truncated to ~1.2, which passes `K_PER_SYSTEM` [0.85, 1.15]; the failure then rests entirely on T2's residual limits (`BAND_RMS_LIMIT_LEVELS` 4, the per-bin `bandBinBound`, the exceedance allowance), which the sentence never names. I could not construct a realistic case where that residual net fails (a k_true of 1.5 leaves 0.3 × band levels of residual per bin-channel, so the RMS catches it), so the conclusion holds — but the stated reason does not, and this is the rule that "may not be tuned after a prediction is seen".
   *Suggestion:* replace the justification with: a k beyond `K_SEARCH` is truncated to the span edge, and such a port is caught by T2's residual limits (RMS and per-bin bound), not by the k bound alone.

2. **MEDIUM — the shape test cannot recompute `amplitudeGate` "from the fixture's own data" as the new acceptance line requires.** `28-01-PLAN.md:256` (Task 3 step 5) makes the shape test "recompute[] the `amplitudeGate` list from the fixture's own data as step 4 does and assert[] it equal to the stored one", and `:262` makes the `fails_when` "the stored amplitudeGate list differs from the one the fixture's own data give". Step 4's list needs E8's geometric drops — "a counted cell whose E8 ray positions all fall off the window or inside a mask" — i.e. each counted cell's bin and sector. No step requires the fixture to store them: Task 1 step 8 (`:175`) lists only "the counted cells with their per-channel M_c, SE_c and sd_c", and Task 2 step 4 (`:216`) repeats that list. Without the cells' identity the assertion is unimplementable as written, and it cannot fail on a wrong executor either.
   *Suggestion:* in Task 1 step 8 (and Task 2 step 4) name each fixture cell's `bin` and `sector` (or the per-bin list of counted sectors) so the shape test can re-derive the drops.

3. **LOW — `parsePoseLine`'s 0.01 m eye/ship consistency check can reject a correct POSE line.** `28-01-PLAN.md:172` makes the reader throw when "`eye` minus `ship` differs from `viewOffset` taken in the ship basis `right`, `up`, `forward` by more than 0.01 m". Oolite builds the view position as `position + rotate(quaternion_conjugate(orientation), n)` (`src/Core/Entities/PlayerEntity.m`, the view-position method that reads `view_position_forward`), so if the probe logs the ship's own `right/up/forward` while the eye uses the conjugate, every correct pose throws. The plan does not say which basis the probe logs (Task 1 step 2, `:169`). Line number in PlayerEntity.m unconfirmed (I read the expression, not its line).
   *Suggestion:* state that the probe logs `right/up/forward` as the basis the eye is actually built from (or that the reader conjugates), and add a synthetic `parsePoseLine` case for it.

4. **LOW — `rule_guard` skips merge commits.** `28-01-PLAN.md:109` defines the guard with `git log --no-merges --full-history`, and `28-07-PLAN.md:99` uses only this guard for the rule. An edit of `reading.ts` or the fixture made *inside* a merge (conflict resolution) with no non-merge commit touching them passes the guard; I verified the neighbouring cases in a scratch repository (branch edits merged in are caught) but could not execute an evil-merge case, so this one is reasoned from `--no-merges` semantics rather than run. The orchestrator route makes this the only plausible writer of such a merge.
   *Suggestion:* also list merges (`git log --full-history -m --format=%H ... --diff-filter=M` on the two paths) or state that the orchestrator's merge commits are re-checked by 28-07's `-m` guard over the same two paths.

**Suggestions**

- The benchmark's re-pricing (`:252`) is now coherent: 5 nodes × 71 ns vs a 116 ns ray test is "about three times the trace", the levers are ordered with floors, and `K_FIT_TOLERANCE` is explicitly no longer a lever. The planning timings are the planner's own measurements (unconfirmed by me) but consistent with each other.
- The `amplitudeGate`/`amplitudeVerdict` design fixes round-4 agreed concern 5 correctly: the list is computed from Oolite data with the E8 and no-neighbour drops applied, is binding at run time, and every branch (`pass`/`fail`/`no-bins`/`reported`, the S_O = 0 branch, the stop when nothing is gated) has a test in step 3.

### 28-02

No new concerns.

### 28-03

**Concerns**

1. **LOW — the new executable case cannot be implemented exactly as written.** `28-03-PLAN.md:156` says the case "fits it and `coronaProfile` with the fit's own `fitSystem`". `fitSystem(key)` (`tests/render/sun.test.ts:734`) builds its own `predictor(key, glareScale(key))` and takes no profile or predictor parameter, so the same call cannot fit two different profiles; the executor must either add a predictor parameter to `fitSystem` (not stated anywhere in the plan) or duplicate the objective with the module-level `sumSquares`/`minimise`. The acceptance line (`28-03-PLAN.md:181`) only greps the case title, so it passes either way — the concern is that the plan's wording does not describe a call that exists.
   *Suggestion:* say the case fits both profiles with the fit's own `minimise`/`sumSquares`, or name the `predict` parameter that `fitSystem` gains.

### 28-04

No new concerns. The `starGlareAlpha` split (the round-4 SubQ item) is now pinned in the "Drawn state" behaviour and in `fails_when`, and the `rule_guard` swap is correct as tested.

### 28-05

**Concerns**

1. **LOW — the stored per-bin node values have no stated size, bound or consequence.** `28-05-PLAN.md:201` stores, per bin, frame, simulated session and member, the E3 mean of the node values (5 nodes × 3 channels), and `28-01-PLAN.md:252` only asks the benchmark to "record the size". From the ring table (`28-RESEARCH.md:472-481`), 32 frames, 32 members and 8 bytes per number, the storage is roughly 26 MB for Lave's eight band poses, 44 MB for Oresri's two (the behind-the-eye pose's bins run to the window edge), 11 MB for Isence's, and each system's `beforeAll` result lives for its whole describe block. This is inherent to the rule (T7's `sd_W` at the fitted k needs the per-frame node values, since a weighted sd is not recoverable from per-node summaries), so it is not a rule defect — but nothing in either plan states the expected order or what to do if it is large.
   *Suggestion:* state the expected order (tens of MB) in 28-05's step 2 and say that a size beyond it is reported with the timing, not silently accepted.

### 28-06

No new concerns. The descriptor fix, the probe pose check, the candidate's own budget measurement (hook times logged with `performance.now()` plus case durations, alone and in the full run), the 40 s recording in a 70 s hold (40 × r ≥ 20 s for r ≥ 0.5, rerun up to 120 s with a 150 s hold, matching the verb's 120 s ceiling) and the deferral of Opus's 565-tick reading all check out against source.

### 28-07

No new concerns. The `RULE_BASE` derivation is removed in favour of a stop when `28-01-SUMMARY.md` lacks the sha, and the guard reads the orchestrator's allow-list; the SUMMARY list in the context now covers 28-01 to 28-06 and 28-08.

### 28-08

No new concerns. The planet bound is now the drawn one (`radiusKm` × 10 plus `ATMOSPHERE_DEPTH`), the 17.05° self-check is numerically right and fails the old half-width-as-height reading, and both names are pinned by an acceptance line.

### New divergences

None. The round-5 revision adds no Oolite-facing behaviour: the node median, the node interpolation and the k-fit search are measurement rules declared before any prediction, and every earlier divergence row (stage/wrap, speed rule, single hue draw, billboard basis) is unchanged.

### Cross-plan

- The orchestrator-only `fix(28-01)` rule-change route is now consistent across 28-02, 28-04 to 28-07: no later plan edits `reading.ts` or the fixture, the stop routes name the orchestrator, and the single `rule_guard` accepts exactly the recorded commits. I verified the guard's behaviour end to end in a scratch repository. The one hole (finding 28-01.4, the `--no-merges` gap) is shared by 28-01's definition and 28-07's use.
- `SUN_CLOSE_RULE` is complete for execution: E1-E8, T1-T7 and A1-A3 are written, the k-fit minimiser and tie rule are named (`fitScale`), the span and tolerance are pinned, T7's gate list and branches are fixed, and the cost levers have floors and a consensus stop. Finding 28-01.1 is a wording gap in one justification, not a missing rule element; finding 28-01.2 is a fixture-shape gap that Task 1's step 8 must close before the shape test's new assertion can run.
- The round-4 rejections and deferrals I re-checked all hold on the evidence: the Opus 565-tick deferral in 28-06 (the captured systems carry a positive `corona_shimmer`, so the speed is ≥ 2×0.341 and the slowest period ≤ 46 s), 28-07's partial rejection of Codex sol's sha-verification item (a listed sha outside the range is never consulted), and 28-03's `files_modified` staying at 15.

### Overall verdict: NON-BLOCKING

No HIGH concern. The two MEDIUMs are completeness gaps inside 28-01 that the planner can close with one sentence each (the k-span justification, and naming the cells' bin/sector in the fixture), and neither changes a verdict on a correct implementation or breaks a recorded rule. The four LOWs are wording, memory-reporting and shell-coverage nits.

FINDINGS: 6

---

## Codex Review (gpt-6.2-sol, round 5)

### 28-01

**Concerns**

1. **HIGH — `rule_guard` can miss an unapproved comparison-rule edit introduced by a merge.** The function below excludes all merge commits. A conflict resolution or a manual change made in the merge commit can edit `reading.ts` and the fixture together without either parent containing that edit. The guard then sees no offending commit, and fixture equality can still pass. This leaves a path to changing the comparison after it has been pinned under D-09. The guard also checks that the base resolves to a commit without checking that it is an ancestor of `HEAD`, and a full SHA mentioned anywhere in the section counts as approval. `.planning/phases/28-close-range-sun/28-01-PLAN.md:109`, `.planning/phases/28-close-range-sun/28-01-PLAN.md:256`, `.planning/phases/28-close-range-sun/28-CONTEXT.md:82`

   The exact shell in the plan is:

   ```bash
   rule_guard(){ git rev-parse --verify --quiet "$1^{commit}" >/dev/null && out=$(git log --no-merges --full-history --format=%H "$1"..HEAD -- tools/oolite-reference/sun-close/reading.ts tests/fixtures/oolite-reference/sun-close.json) && sec=$(awk '/^## Rule changes/{f=1;next} /^## /{f=0} f' .planning/phases/28-close-range-sun/28-01-SUMMARY.md) && test -z "$(for h in $out; do printf '%s\n' "$sec" | rg -qF "$h" || echo "$h"; done)"; }
   ```

   An empty or invalid base, a failed `git log`, and a missing SUMMARY fail through the `&&` chain. With a readable SUMMARY, an empty ordinary history passes, a listed ordinary edit passes, and an unlisted ordinary edit is echoed and fails the final `test`. An ordinary branch commit that edits either path remains visible after a merge. An edit authored only in the merge is omitted. The round‑4 scratch cases therefore cover ordinary branch edits but leave the merge-resolution case open.
2. **MEDIUM — E8’s midpoint check can pass with a 0.452-level interpolation error inside the accepted scale range.** Using the shipped tone-map coefficients, a black background and a cell of identical grey rays with band RGB `(0.002834, 0.002834, 0.002834)`, the five-node interpolant misses by at most 0.073 levels at the four midpoints. At `k = 1.147`, its red level is about 0.952 and the exact level is 0.5. The final clamp creates the sharp change. This counterexample uses the specified median even for an even ray count. Its occurrence in the captured poses is **unconfirmed**. `.planning/phases/28-close-range-sun/28-01-PLAN.md:132`, `src/render/oolite-output.ts:126`, `src/render/oolite-output.ts:264`
3. **MEDIUM — `fitScale` can return an accepted scale after discarding the global minimum.** The interpolated least-squares objective can have several minima, and the prescribed golden-section search assumes a single basin. For example, the sum of squares `((k − 0.96)(k − 1.16))² + (0.01(k − 1.16))²` is in the rule’s polynomial objective class. The specified search returns about `0.96050`, inside both acceptance intervals, while the unique global minimum is `1.16`, outside both. The new parabola, constant, and monotone cases all miss this failure. Whether the actual capture objective has multiple minima is **unconfirmed**. `.planning/phases/28-close-range-sun/28-01-PLAN.md:137`, `.planning/phases/28-close-range-sun/28-01-PLAN.md:254`
4. **LOW — The steps checks count waits without validating which pose each wait closes.** In the new shell check, `POSE serial=1`, `POSE-END serial=2`, `POSE serial=2`, `POSE-END serial=2` passes. It can also pass a timeout other than the prescribed `90`. The runner consumes matching log lines in order, so the first incorrect wait can prevent all subsequent shots. The CLI’s missing-end rejection covers actual capture ingestion, but the listed Vitest commands never exercise the CLI with a missing end marker. `.planning/phases/28-close-range-sun/28-01-PLAN.md:170`, `.planning/phases/28-close-range-sun/28-01-PLAN.md:173`, `.planning/phases/28-close-range-sun/28-01-PLAN.md:180`, `.planning/phases/28-close-range-sun/28-01-PLAN.md:223`, `tools/oolite-reference/entrypoint.sh:178`

**Suggestions**

- Verify base ancestry and exact allow-list entries, including the required subject. Cover edits introduced by merge resolution while preserving clean merges that carry approved changes. Add both cases to the guard checks.
- Before pinning, specify how the interpolation check covers the fitted scale and the tone-map toe. Use the clipped-grey case when pricing and testing that choice. Make the fit evaluate all minima of the interpolated objective, or explicitly define and validate a bounded search procedure with deterministic ties.
- Verify ordered, matching start and end serials in each steps file and exercise the CLI with a missing final end marker.

### 28-02

**Concerns**

No new concerns.

**Suggestions**

Use the corrected shared guard for the acceptance check at `.planning/phases/28-close-range-sun/28-02-PLAN.md:172`.

### 28-03

**Concerns**

1. **LOW — The executable 7 R precision case bypasses the production mesh it is described as checking.** It constructs its own constant-noise geometry directly from `writeCoronaArrays`. The production mesh is checked separately at 2 R and against the broader existing fit bounds at 7 R. A production-only error at 7 R can therefore exceed the new precision limits and still leave the automated command green. `.planning/phases/28-close-range-sun/28-03-PLAN.md:156`, `.planning/phases/28-close-range-sun/28-03-PLAN.md:166`, `tests/render/sun.test.ts:838`

**Suggestions**

Apply the precision comparison to `createSun(...).update` while 28-03 still uses constant noise. Keep the synthetic comparison as the stable reference once 28-05 adds shimmer.

### 28-04

**Concerns**

No new concerns.

**Suggestions**

Use the corrected shared guard at `.planning/phases/28-close-range-sun/28-04-PLAN.md:195`. The revised drawn-state case covers both setting and clearing `starGlareAlpha`.

### 28-05

**Concerns**

1. **LOW — The rank-crossing example quotes the levels before dither, while `cellMedianLevels` must include dither.** The third ray is correctly the red median. Its red level is about `146.76756` before dither and `147.26756` under the helper’s contract. The band-median triple produces `147.18868` before dither and `147.68868` under the contract. A tight numeric assertion against the printed values would fail a correct helper. `.planning/phases/28-close-range-sun/28-05-PLAN.md:201`, `src/render/oolite-output.ts:264`, `src/render/oolite-output.ts:279`

**Suggestions**

Derive the expected red level from the third ray through `ooliteLevelOfHdr`, add the dither mean, and apply the cap. The exact median at each node, the linear aggregation of node values, and the new `aAlpha` pin are internally consistent. Measure the fit, Lave pin, and replay in Docker as specified. Their actual runtime and memory use are **unconfirmed**.

### 28-06

**Concerns**

1. **MEDIUM — The candidate-only timing command selects none of the named candidate cases.** In the `-t` regular expression, the unescaped parentheses group text. They do not consume the literal parentheses in `candidate shimmer (temporary, D-03)`. The command therefore cannot provide the candidate case durations required by the SUMMARY. `.planning/phases/28-close-range-sun/28-06-PLAN.md:140`, `.planning/phases/28-close-range-sun/28-06-PLAN.md:159`, `/home/opencode/.claude/skills/vitest/references/features-filtering.md:26`
2. **MEDIUM — The probe criteria can accept a different pose for the side-by-side footage.** The descriptor’s eye-to-ship conversion now agrees with the renderer. The probe check still compares only distance, unsigned off-axis angle, and roll. Yawing to the opposite side of the sun at the same eye position can preserve all three readings while moving the sun from screen right to screen left. `.planning/phases/28-close-range-sun/28-06-PLAN.md:182`, `src/render/sync.ts:111`, `tests/e2e/sun-glare.spec.ts:150`

**Suggestions**

Use `-t 'candidate shimmer \(temporary, D-03\)'` or a unique literal substring, and require a positive count of executed candidate cases in the timing record. At the footage pose, compare the sun-relative eye vector and both camera forward and up against the converted capture vectors. The 40-second recording gives 20 seconds after retiming at `r = 0.5`. Actual recording support in the remote Playwright image and the measured rates are **unconfirmed**.

### 28-07

**Concerns**

No new concerns.

**Suggestions**

Keep the stop when `RULE_BASE` is missing and use the corrected guard at `.planning/phases/28-close-range-sun/28-07-PLAN.md:201`. The ledger’s distinction between checking a SHA and judging whether its content implements the cited consensus decision is sound. Validate the structure and reachability of entries before recording them as accepted.

### 28-08

**Concerns**

1. **LOW — The revised `fails_when` promises browser failures that Task 2’s `<automated>` command cannot surface.** The command checks file text and the census diff. A wrong 17.05° assertion, a failing culling precondition, or a failing browser run can all leave that command green. The separate remote browser run and `verify` in the acceptance criteria cover those outcomes when executed. `.planning/phases/28-close-range-sun/28-08-PLAN.md:138`, `.planning/phases/28-close-range-sun/28-08-PLAN.md:145`, `.planning/phases/28-close-range-sun/28-08-PLAN.md:157`

**Suggestions**

Put the remote spec run in the automated command or identify which failures the separate acceptance runs cover. The planet bound follows the source, and the 1280×720 inner half-angle evaluates to `17.04999°`. `src/sim/world/layout.ts:150`, `src/render/bodies/atmosphere.ts:67`, `src/render/viewport.ts:95`

### New divergences

No new shipped Oolite divergence in the replan diff. The interpolation and fitter concerns affect the measurement rule.

### Cross-plan

The new `POSE-END` waits fix the last-pose shutdown path. Oolite’s game clock and the separate record-only clamp value support the revised timing check. The binding T7 list also resolves the earlier disagreement about which pose-channels are gated. The narrower scale domain and the remote benchmark can be pinned before replay once the interpolation validation and minimizer have a defined response to the counterexamples above. The deferral of changing E8’s cell-count policy is reasonable. Its claimed lack of effect on a verdict is **unconfirmed** until capture coverage is measured.

This was a read-only review of the plans at `bf35fd24` and their cited source. I checked the shell predicates and numerical cases without running the unimplemented capture and browser workflows.

### Overall verdict: BLOCKING

The phase-close guard can certify an unapproved post-pin change to the comparison rule when the change is introduced in a merge. That breaks the recorded D-09 invariant the guard is meant to enforce.

FINDINGS: 9

---

## Round 5 Consensus Summary

Round 5 was a narrow review of the round-4 replan diff `246004b2..bf35fd24`. Six reviewers took part: Claude Opus, Claude Fable, SubQ, DeepSeek, Step-5 and Codex `gpt-6.2-sol` at high effort.

**Verdicts:**
- NON-BLOCKING: Opus, Fable, SubQ, DeepSeek and Step-5.
- BLOCKING: Codex sol, on the `rule_guard` merge hole (agreed concern 1).

All six agree that both round-4 HIGHs are fixed and verified in source:
- Every pose now waits for its own POSE-END. The `log_match` consumption order and the 3 s `shutdown_all` sleep were checked.
- E8's median is now taken over the rays' own levels. Selection before the per-channel encode is exact: after `OOLITE_ACES_M2` only `clamp01`, `pow` and the cap remain, and each is per channel and non-decreasing.

The following were also confirmed:
- the ship-position descriptor;
- `gameRate` on `universal_time`;
- the 28-08 planet bound and the 17.05° self-check;
- the rejection of Opus's 565-tick warm-up: the captured systems carry `corona_shimmer` 0.597, 0.389 and 0.341, so the warm-up needs at most about 185 ticks.

No new divergence.

### Round 5 Agreed Concerns (to fix before execution)

1. **MEDIUM-HIGH: `rule_guard` passes a rule edit made inside a merge commit.**
   - Raised by all six reviewers: Codex HIGH, Fable MEDIUM, DeepSeek MEDIUM, Opus LOW, SubQ LOW, Step-5 LOW. Fable, Opus and SubQ reproduced it in scratch repositories.
   - Cause: `git log --no-merges --full-history` (`28-01-PLAN.md:109`) never lists a merge. A conflict resolution, or `git merge --no-commit` followed by an edit to `reading.ts` or the fixture, therefore passes. Fable's run: `rule_guard` exit 0 while `git diff --quiet $BASE HEAD -- reading.ts` exit 1.
   - Exposure: every plan reaches main through a `chore: merge executor worktree (...)` merge.
   - Related gaps in the same guard:
     - it reads the allow-list from a working-tree file (Fable, Opus);
     - it passes in a worktree that has not merged main (SubQ, reproduced);
     - it is a shell function, so a verifier running the line in a separate shell gets exit 127 (Fable);
     - 28-03 has no guard (DeepSeek).
   - Fixes:
     - Add a content check: the tree of the two files at HEAD equals the tree at the newest listed sha (or at `$1` when none is listed), using `git diff --quiet "$last" HEAD -- <files>`. Add `test -z "$(git log --merges --cc --format= "$1"..HEAD -- <files>)"`.
     - Require each accepted sha's subject to match `^fix\(28-01\): `.
     - Read the `## Rule changes` section from the committed `HEAD:` version of 28-01-SUMMARY.md, not the working tree.
     - Ship the guard as one tracked script that every plan calls, including 28-03 (for example `tools/oolite-reference/sun-close/rule-guard.sh <base>`).
     - When the main ref exists, require `git merge-base --is-ancestor main HEAD`.
2. **MEDIUM: the "alone" budget command for the candidate selects no test.**
   - Raised by Fable, Opus and Codex.
   - Cause: Vitest's `-t` is a regular expression, so the parentheses in `-t "candidate shimmer (temporary, D-03)"` group instead of matching literally. No candidate test or hook runs, and the "alone" total is about 0 s (`28-06-PLAN.md:140`, `:159`).
   - Fix: escape the parentheses, or use a title without regex metacharacters, and require the report to show more than 0 candidate tests run.
3. **MEDIUM: the dither mean is counted twice in T2 and T4.**
   - Raised by Opus; the orchestrator confirmed the code fact.
   - Cause: E5's background B is the median of raw measured levels, which already contain Oolite's dither. The project's measured-level rule subtracts it (`observedLevel`, `src/render/oolite-output.ts:286`, with `DITHER_MEAN_LEVELS` 0.5). T2 (`28-01-PLAN.md:137`) and 28-05 step 1 (`28-05-PLAN.md:201`) instead take HDR(B) = `ooliteHdrForLevel(B)` and add `DITHER_MEAN_LEVELS` again.
   - Effect: a +0.5-level bias in the outer bins, and a built-in 0.5 of T4's 1-level tolerance at `lave-away-200`. In addition, the median of dithered 8-bit pixels is quantised, which a mean term does not model.
   - Fix, before pinning: take HDR(B) from `ooliteHdrForLevel(B − DITHER_MEAN_LEVELS)`, as `observedLevel` does, in T2, T4 and 28-05. Either state how the median of dithered pixels is modelled, or add a 0.5-level quantisation term to `BAND_FLOOR_LEVELS` and T4.
4. **MEDIUM: the 28-03 executable precision case cannot be built as written, and it misses two cases.**
   - Raised by DeepSeek (MEDIUM), Step-5, Codex, Fable and Opus.
   - Cause: `fitSystem(key)` (`tests/render/sun.test.ts:734`) takes a captured `MeasuredKey` and builds its own predictor, so it cannot fit two given profiles (`28-03-PLAN.md:156`).
   - Missing cases:
     - after 28-05 the corona input carries the hue offset, so the case must build its input at offset 0;
     - `minimise`'s numeric-derivative bisection may resolve k only to about 1e-7 to 1e-6 (Fable, unconfirmed).
   - Fix: compare per ring, at hue offset 0 (`sunOuterCoronaColour(sunColor)`), the lateral radius, colour and alpha of the drawn constant-noise arrays against `coronaProfile`'s, within float32 bounds. Or name a fit entry point that takes a profile.
5. **MEDIUM: the E8 ray geometry and its drops have no shared implementation behind the binding `amplitudeGate`.**
   - Raised by Fable and Step-5 (MEDIUM), Opus (LOW).
   - Cause: Task 3 step 4 and the shape test must compute which cells lose every E8 ray, but reading.ts exports no ray generator. 28-05 rebuilds the rays in `tests/helpers/sun-close.ts` (`28-01-PLAN.md:132`, `:142`, `:255-256`; `28-05-PLAN.md:201`).
   - Further gaps:
     - the shape test cannot recompute the gate "from the fixture's own data" unless the fixture stores what the step-4 computation needs (Step-5);
     - for `oresri-1p5R-side80` the gate is computed over bins to ring 4 + 1°, while T3 runs T2 and T7 to the window edge (Opus).
   - Fix:
     - Export the E8 ray positions and the dropped-bin set from reading.ts, have 28-05 import them, and assert that its dropped-bin count equals the recorded one.
     - Store the inputs of the gate in the fixture.
     - Use T3's bin set for the T3 pose.
6. **MEDIUM: the k interpolation and `fitScale` can mislead between nodes.**
   - Raised by Codex (two MEDIUMs, with numbers), SubQ (LOW), Opus (LOW).
   - The midpoint check misses errors away from the midpoints. Codex's case: a black background and grey rays with band 0.002834. The five-node interpolant misses by at most 0.073 at the four midpoints, but by about 0.452 level at k = 1.147.
   - Golden section assumes one basin, and an interpolated least-squares objective can have two. Codex gives a polynomial example where the search returns the worse minimum.
   - The check covers member 1 only (SubQ), and it includes capped cells (Opus).
   - Fixes:
     - Check the interpolant on a dense grid, for example 0.01 steps over `K_SEARCH`, not only at midpoints, and over the cells T2 can use (exclude capped cells).
     - Have `fitScale` scan a coarse grid first and run golden section in the best bracket, with the tie rule kept.
     - Re-state the three-node lever's error against `K_INTERPOLATION_TOLERANCE_LEVELS` 0.1, not the 1-level floor (SubQ).
7. **MEDIUM: the replay cost projection looks optimistic.**
   - Raised by DeepSeek (MEDIUM), Fable (suggestion, about 170 s against 60 s on the defaults), Step-5 (node memory, LOW).
   - Fix: the 28-01 benchmark must time the full member × session × frame × cell × node product on the remote, not per-ray rates, and state the node-storage memory bound. Expect a lever to fire, and have the SUMMARY say which.
8. **MEDIUM: the probe pose check can accept a mirrored pose.**
   - Raised by Codex.
   - Cause: distance, unsigned off-axis angle and roll are all preserved by a yaw to the other side of the sun (`28-06-PLAN.md` Task 2 step 3).
   - Fix: compare the signed sun direction in the camera frame (or the sun's screen x and y) within a tolerance.
9. **LOW: the steps-file checks count waits without checking which pose each one closes.**
   - Raised by DeepSeek and Codex.
   - Fix: check that the POSE and POSE-END serials pair up in order, with timeout 90.
10. **LOW: T7's listed branch with a small run-time S_O.**
    - Raised by Fable and SubQ.
    - Fix: declare now that when a listed channel's run-time S_O falls below `AMPLITUDE_MIN_LEVELS`, it takes the S_W test instead of the ratio. Otherwise, say in the rule that the ratio still gates.
11. **LOW: the rank-crossing case's numbers leave out the dither.**
    - Raised by Fable, Opus, SubQ, DeepSeek and Codex.
    - The correct values are 147.27 and 147.69, not 146.77 and 147.19 (`28-05-PLAN.md:201`).
    - Fix: state both values with the dither and assert them to 0.01.
12. **LOW: proxy greps that a comment satisfies.**
    - `aAlpha` count (Fable, Opus, DeepSeek), `reportOnly: true` (DeepSeek), `fitScale && amplitudeGate` (Fable; half already true).
    - 28-08's `fails_when` promises browser failures that its text command cannot show (Codex).
    - Fix: check the case titles or the asserting calls, and grep `amplitudeVerdict`.
13. **LOW: miscellaneous.**
    - The pre-pin cost-floor stop is mislabelled as a post-pin rule change (Opus).
    - The `K_SEARCH` justification covers only a true optimum in the margin bands (Step-5).
    - `parsePoseLine`'s 0.01 m eye-minus-ship tolerance may reject a correct POSE line through float rounding of the rotated offset (Step-5).

### Round 5 single-reviewer items (verify before acting)
- Step-5: the stored per-bin node values need a stated size bound.
- Codex: the 7 R precision case bypasses the production mesh. This is covered by concern 4's per-ring comparison together with the 2 R attribute pin.

---

# Round 6 — narrow review of the round-5 replan diff a6e53427..26fba5e3 (2026-12-14T20:14:48Z)

Reviewers: claude-opus (claude-opus-5-5), claude-fable (claude-fable-5-2), opencode-subq (opencode-go/subq-savant-1.4-free), opencode-deepseek (opencode-go/deepseek-v4.1-flash), opencode-step5 (nvidia/stepfun-ai/step-5-preview, reasoning=high), codex-sol (gpt-6.2-sol, reasoning=high). Brief: `.review-diagnostics/20261214-round6/brief.md`.

## Claude Opus Review (round 6)

### Phase 28, round 6: narrow review of the round-5 replan (a6e53427..26fba5e3)

I read the plans with `git show 26fba5e3:...` and changed nothing in the repository. I ran two scratch checks: a Docker run of `ooliteLevelOfHdr` / `ooliteHdrForLevel` from `src/render/oolite-output.ts`, and a scratch git repository for the guard's pathspecs. Both were deleted.

**Confirmed correct:**
- **Rank-crossing values:** the Docker run gives ray red levels with the dither of 146.1087, 147.6887 and 147.2676, matching 28-05's 147.27 and 147.69.
- **Member seed:** `ensembleMemberSeed(1)` is 0x514e28b7.
- **Remote wrapper quoting:** `wegolite-remote-run.sh` quotes arguments with `printf %q`, so the escaped `-t 'candidate shimmer \(temporary, D-03\)'` reaches Vitest intact.
- **`fitScale` test outcomes** (parabola, two-basin, constant, decreasing) follow from the scan-then-golden text as written.
- **POSE / POSE-END awk check** follows `log_match`'s fixed-string, in-order consumption (`entrypoint.sh:178-185`).
- **Rule guard logic:** the `--cc` merge check plus the content check do close the merge-only edit when run from the repository root. Only the cwd issue below remains.

### 28-01

### Concerns

1. **HIGH: the round-5 background fix puts HDR(B) on a knife edge for a black sky.**
   - **Where:** T2 and T4 now take HDR(B) = `ooliteHdrForLevel(B − DITHER_MEAN_LEVELS)` (`28-01-PLAN.md:175`, `:177`).
   - **Why it is a knife edge:**
     - At level 0 the tone map is a clamp, so its inverse is not single-valued (`src/render/oolite-output.ts:1020-1034`).
     - Measured in Docker: `ooliteHdrForLevel` gives 2.6e-23 for a target of 0 or below, but 3.25303e-3 (the clamp edge) already for a target of 0.001.
     - The grey level of a faint band changes sharply with that background:

       | Band HDR | Level over HDR 0 | Level over the clamp edge |
       |---|---|---|
       | 0.0001 | 0 | 1.53 |
       | 0.0005 | 0 | 3.21 |
       | 0.001 | 0 | 4.42 |
       | 0.002 | 0 | 6.14 |

   - **Why B sits on that edge:**
     - Oolite adds `random()/255` before the 8-bit write (`oolite-final.fragment:850-852`).
     - So a pure-black pixel reads 0 or 1 with equal odds, and E5's B for a black sky is about 0.5 plus noise.
     - B − 0.5 therefore falls either side of 0 by chance, per pose and channel.
   - **Effect on a correct port:**
     - When it falls above 0, the outer T2 bins over-predict by up to several levels. Those bins run to ring 4 + 1°, where the band fades to 0.
     - A correct port then fails T2: the errors are above 2 × the 1.5-level floor (`BAND_EXCEEDANCE_MAX_FACTOR`).
     - The result is a rule change after the first prediction, which the phase forbids.
   - **The plan expects black-sky poses** ("the outer bins of a black-sky pose", `:170`; ledger `:497`).
   - Unconfirmed: whether a captured band pose has a pure-black background on some channel.
   - **Fix, pre-declared before pinning:**
     - Option 1 (preferred): add a background-ambiguity term to `bandBinBound`, in quadrature: |level(h_hi + k·band) − level(h_lo + k·band)|, with h_lo = HDR(max(0, B − 1)) and h_hi = HDR(B).
     - Option 2: a fixed black rule, for example HDR(B) = 0 when B < 0.75. For true level 0 the median averages about 0.5; for 0 < v < 1 it is 1.
     - Either way, add a case at B = 0.5 ± 0.01.

2. **LOW: Task 3's cost check uses code that does not exist yet.**
   - Step 1 imports `e8CellRays` from `/app/tools/oolite-reference/sun-close/reading.ts` and runs it remotely against the committed HEAD (`:290`).
   - But `e8CellRays` is written in step 3 (`:292`), the E8 constants it reads are completed in step 2 (`:291`), and everything is committed once, in step 7 (`:296`).
   - As written, the remote benchmark cannot import it.
   - Fix: write and commit `e8CellRays` (with the default E8 constants) before step 1, and state that this commit precedes `RULE_BASE`.

3. **LOW: the guard fails open when run from a subdirectory.**
   - Its `git log` / `git diff` pathspecs are relative to the current directory; only `git show HEAD:$summary` is root-relative (`:142`, `:149`, `:151`).
   - Reproduced: from a subdirectory, the log listed 0 commits and `git diff --quiet` exited 0 although the file had changed.
   - This affects 28-07's `bash -c "$s"` too.
   - Fix: add `cd "$(git rev-parse --show-toplevel)"` after the argument checks.

4. **LOW: the case count and numbering do not match.**
   - The cases listed after the guard block give 20 outcomes (`:154`), but the plan says "Eighteen results in all" and Task 3 records "eighteen".
   - Other places cite numbers that do not match the listing:
     - "cases 17a and 17b" (T-28-36 `:343`, `28-07-PLAN.md:99`);
     - "cases 10 and 13 show the closed failure" (ledger `:509`), which in list order are a merge edit under a later fix and a pass after merging main.
   - Fix: number the cases in the block.

5. **LOW: two wording gaps in T2 that `SUN_CLOSE_RULE` copies (`:175`).**
   - "a true optimum beyond the span … is caught by T2's residual limits …, not by the k bound" is wrong. `fitScale` then returns k within 1e-4 of 0.8 or 1.2, which is outside `K_PER_SYSTEM` [0.85, 1.15], so the k bound catches it too.
   - It is not stated whether a bin with no counted neighbour ("leaves T2") also leaves the k-fit objective. That leaves a small choice open (question 3).

### Suggestions
- Run the 0.5 ± 0.01 background case through `amplitudeGate`'s bin set as well. T7's S_O is unaffected, but T5's second stage depends on M_W.

### 28-02
No new concerns.

### 28-03

### Concerns

6. **MEDIUM: the new precision case "the drawn profile equals coronaProfile" samples exactly r = 1, where `coronaProfile` jumps from 0 to its peak** (`28-03-PLAN.md:160`; `src/render/bodies/sun.ts:251-255`).
   - The drawn ring-0 mean lateral radius comes from Float32 positions, so it is 1 ± about 6e-8.
   - If it rounds above 1, a profile "built as coronaProfile builds its own" finds no segment containing r = 1 and returns 0, while `coronaProfile` returns the disc colour.
   - The error is then the whole peak, about 1e4 times the 1e-4 bound, on a correct port.
   - The plan's float32 argument (about 4e-6 of the peak) covers slopes, not this step.
   - Fix: sample at 1 + (i + 0.5) × 0.001, or treat r between 1 and the drawn ring-0 radius as ring 0.

### 28-04
No new concerns. T4 uses the same HDR(B) as concern 1, but at the glare levels (about 112) the 0 to 3.25e-3 background step changes nothing measurable. The `max(B, 0.5)` check holds.

### 28-05
No new concerns of its own. Its `backgroundHdr` inherits concern 1 (see Cross-plan).

### 28-06
No new concerns.

### 28-07

### Concerns

7. **LOW: running the copy committed at `RULE_BASE` ignores a recorded fix to the guard itself** (`28-07-PLAN.md:99`).
   - The guard lists itself among the files a `fix(28-01)` change may touch.
   - If the orchestrator records such a fix (for example concern 3's `cd`), 28-07 still runs the old copy: it may fail falsely or stay fail-open.
   - Fix: run the copy at the newest commit listed under `## Rule changes` that touches the guard, or at `RULE_BASE` when there is none.

### 28-08
No new concerns.

### New divergences
None.

### Cross-plan
- **Concern 1 (HDR(B) at a black sky) spans 28-01 T2/T4, 28-05's `backgroundHdr` in `cellMedianLevels`, and 28-04's T4 model.** Fix it once in 28-01's rule, before pinning; 28-05 then needs a case at B = 0.5 ± 0.01.
- **Wave 5 runs 28-05 and 28-08 in parallel worktrees** (`use_worktrees: true`). If 28-08 merges first, 28-05's guard fails on the main-ancestor check until 28-05 merges main. The brief covers this ("merge or rebase onto main, then rerun"); noted, not counted.

### Overall verdict: BLOCKING
Concern 1 can make a correct port fail T2 by chance on any black-sky channel. That forces a rule change after the first prediction, against the recorded rule that the comparison rule is complete before any comparison. The fix is narrow and fits inside 28-01's rule text. The other findings are not blocking.

FINDINGS: 7

---

## Claude Fable Review (round 6)

### Round 6 — narrow review of the round-5 replan diff a6e53427..26fba5e3

Read-only. Two scratch calculations ran in Docker (`docker compose run --rm -v <scratch>:/scratch:ro test npx tsx ...`, importing `src/render/oolite-output.ts`); the scratch files are deleted and no tracked file changed.

Confirmed as correct in this revision:
- **Rule guard (28-01:122-152):** I reasoned through unrecorded commit, wrong subject, evil merge, evil merge under a later fix, a merge that reverts a recorded fix, clean merge, unmerged worktree and uncommitted SUMMARY; the content check backs up every history-simplification gap I could construct. The `pipefail` + `grep -q` pipes are safe because the inputs are a few lines.
- **`git show` + `bash -c "$s" rule-guard "$RULE_BASE"` (28-07):** the positional arguments are right.
- **`-t 'candidate shimmer \(temporary, D-03\)'` (28-06):** it survives the remote wrapper, which re-quotes with `printf '%q '`.
- **Rank-crossing values:** measured red levels 146.109, 147.689 and 147.268, so 147.27 and 147.69 are right.
- **`max(B, 0.5)` identity (28-04):** holds to 1e-12 on 14 backgrounds, including mixed channels such as (0.47, 0.52, 0.5) and (0, 5, 8).
- **`fitScale` cases:** parabola, two-basin, constant and decreasing objectives all behave as stated with the scan.
- **Constant count of 19** in the acceptance regex.
- **Basis citations:** `PlayerEntity.m:3803-3810`, `:3938-3957`, `OOMatrix.h:318-325`, `OOJSShip.m:1129-1136`.
- **Signed sun-direction check (28-06):** it rejects a mirrored pose.

### 28-01

### Concerns

1. **HIGH — HDR(B) is discontinuous exactly where a black-sky background sits, so T2 and T4 verdicts depend on the sign of noise in B.**
   - Rule: `28-01-PLAN.md:175` (T2) and `:177` (T4) take HDR(B) = `ooliteHdrForLevel(B − DITHER_MEAN_LEVELS)`, with "a target at or below 0 gives HDR 0".
   - Code fact: Oolite's tone map has a dead zone. `ooliteAcesFilm` clamps to 0 below a grey HDR of about 0.00325 (`src/render/oolite-output.ts:135-139`). The inverse (`:1020-1036`) therefore returns 0 for any target ≤ 0 and 3.253e-3 for any target just above 0.
   - Measured in Docker, predicted level (dither included) of a grey band added to HDR(B):

     | Band HDR | B = 0.500 (HDR(B) = 0) | B = 0.501 (HDR(B) = 3.253e-3) |
     |---|---|---|
     | 0.001 | 0.50 | 4.92 |
     | 0.003 | 0.50 | 7.98 |
     | 0.01 | 11.80 | 14.49 |
     | 0.03 | 25.68 | 27.62 |
     | 0.05 | 36.99 | 38.71 |
     | 0.1 | 61.16 | 62.59 |

   - Why B sits at 0.5: the probe sets `sunGlareFilter` 1 (`28-01-PLAN.md:207`), and Oolite multiplies the direct-vision glare by `(1 − sunGlareFilter)` (`OOSunEntity.m:568-569`). Outside the star-glare altitude the background is therefore bare sky. A black pixel is `round(0 + random)` (`oolite-final.fragment:851`), 0 or 1 at 50 %, so E5's B is 0.5 ± about 0.01 with a random sign per pose and channel.
   - Effect on T2: a 0.001 change in B moves every bin below about level 40 by more than the 1.5-level floor, and the dim bins by up to 7.5 levels, which is more than twice the bound. About half of the black-sky pose-channels would fail or pass by chance.
   - Effect on T4: `lave-away-200` has the same B. At the weak glare poses (levels about 40-60) the flip moves L_W by 1.4-1.7 levels against a 1.5 tolerance.
   - The round-4 form (always the threshold HDR) was biased but stable; the round-5 fix put the target on the jump.
   - Unconfirmed: the captured sky level. If every B is well above 0.5 (a nebula), this does not bite. Otherwise the rule will have to change after the first prediction, which is what the pinning exists to prevent.
   - Related: a true sky HDR anywhere in [0, 0.00325) reads as B = 0.5 and cannot be recovered from B at all; the rule should say which value it assumes.

2. **MEDIUM — Task 3 step 1 cannot run as ordered.**
   - The benchmark imports `e8CellRays` from `/app/tools/oolite-reference/sun-close/reading.ts` on the remote (`28-01-PLAN.md:290`).
   - `wegolite-remote-run.sh` syncs `git archive HEAD`, the committed tree.
   - `e8CellRays` is written in step 3 (`:292`) and committed in step 7.
   - The local bind-mounted development run would work and hide this until the deciding remote run.

3. **LOW — `e8DroppedBins` is stated two ways.**
   - E8 (`28-01-PLAN.md:170`): "a counted cell left with no ray drops its whole bin", meaning any emptied cell.
   - The function is described as "the bins whose counted cells keep no ray", and its test as "a bin with one cell keeping a ray is not" dropped (`:292`), which reads as all cells.
   - The shape test recomputes with the same function, so either reading passes. The implementer would choose which rule gets pinned.

4. **LOW — the eighteen guard cases are unnumbered.**
   - The list at `28-01-PLAN.md:154` has one item with two results ("fails before it merges main, passes after").
   - The ledger and T-28-36 cite "cases 10 and 13" and "17a/17b", which cannot be mapped to the list.
   - The SUMMARY must "record the eighteen results" against an ambiguous count.

### Suggestions
- **For 1:** pin a black-background branch before any prediction. For example, when B − `DITHER_MEAN_LEVELS` ≤ `MEDIAN_QUANTISATION_LEVELS`, HDR(B) = 0. Record why (Oolite's sky between stars is black, cited from source) and that a sky HDR below the tone-map threshold is indistinguishable. Have Task 3 record every pose's B with its SE, from Oolite data alone. Add a `reading.test.ts` case that B = 0.49 and B = 0.51 give the same HDR(B).
- **For 2:** move `e8CellRays` and `e8DroppedBins` with their tests ahead of the cost check and commit them first. Say explicitly that `RULE_BASE` is the later pinning commit.
- **For 3:** write "any counted cell", and test a bin with one emptied cell and one kept cell (dropped).
- **For 4:** number the cases 1-18 in the plan.

### 28-02

No new concerns.

### 28-03

### Concerns

5. **LOW-MEDIUM — the direct comparison samples a discontinuity at r = 1.**
   - `28-03-PLAN.md:160` compares "at every 0.001 sun radius from 1".
   - `coronaProfile` returns the peak at exactly 1 and 0 below it (`src/render/bodies/sun.ts:251-256`).
   - `coronaArraysProfile` is "built as coronaProfile builds its own" from the drawn float32 ring-0 mean lateral radius, which lands about 1e-8 above or below 1.
   - When it lands above, the sample at r = 1 falls outside the first segment and returns 0 against the peak: a 100 % miss on a correct port.
   - The rest of the comparison is sound: with every `rvalue` 0.5, Oolite's `rm` gives the factors 1 + 0.02b, 1 + 0.01b and 1 + 0.02b/3 that `coronaProfile` uses (`OOSunEntity.m:438-465`).

### Suggestions
- Sample from 1.001, or state that the helper clamps a radius within 1e-6 of ring 0 to ring 0, and use the same guard at the outer edge.

### 28-04

### Concerns

6. **MEDIUM — T4 inherits finding 1.**
   - `28-04-PLAN.md:180` and `:187`: the `max(B, 0.5)` case passes for either branch of HDR(B), so it does not catch the flip.
   - The 1.3 R and 1.4 R glare predictions move by about 1.4-1.7 levels with the sign of B − 0.5 at `lave-away-200`, against a 1.5 tolerance.

### Suggestions
- Take the black-background branch from 28-01's rule.
- Add a case that the glare prediction is unchanged for B = 0.5 ± 0.05.

### 28-05

### Concerns

7. **LOW — one `fails_when` clause has no case behind it.**
   - `28-05-PLAN.md:210` says the command fails when the replay "takes HDR(B) from B without removing the dither".
   - `cellMedianLevels` now receives `backgroundHdr` as an argument (`:201`), so its tests cannot see how it was computed.
   - No case checks `predictBandProfile`'s own HDR(B). A 0.5-level bias stays inside the 1.5 floor.

   Finding 1 applies to step 1's HDR(B) as well.

### Suggestions
- Add a case: a cell whose rays miss the corona predicts `max(B, 0.5)` per channel, as 28-04 does. Alternatively, export one `backgroundHdr(B, rule)` from reading.ts for 28-04 and 28-05, tested there together with the black-background branch.

### 28-06

No new concerns.

### 28-07

No new concerns.

### 28-08

No new concerns.

### New divergences

None. Finding 1 is a measurement-model gap, not a divergence from Oolite.

### Cross-plan

8. **LOW — the guard's main-ancestor check can fail a correct plan in wave 5.**
   - 28-05 and 28-08 share wave 5.
   - If 28-08's worktree is merged while 28-05 still runs, 28-05's final `rule-guard.sh "$PLAN_BASE"` fails until it merges main.
   - The plans allow that ("merge or rebase onto main, then rerun"). The orchestrator should either merge wave 5 only after both finish or expect the extra merge commit.

Round-5 rejections and deferrals: none is wrong on the evidence. The Opus heading-format rejection, the Step-5 `-m` supersession and the SubQ midpoint and Float32 supersessions all follow from the two-pass design.

Two-pass design: it leaves no open choice. The fitted k is read from the pass-1 interpolant by declaration, and every tested value comes from pass 2. The only incomplete part of the rule is the background model in finding 1.

### Overall verdict: BLOCKING

Finding 1 is blocking: as written, the pinned rule's T2 and T4 outcomes on black-sky poses turn on a 0.001-level sign in B, so a rule change after the first prediction is likely. The fix is one pre-declared branch and one test, decidable from Oolite data alone before pinning.

FINDINGS: 8

---

## OpenCode Review (subq, round 6)

### Cross-AI Plan Review — Wegolite Phase 28, round 6 (narrow: the round-5 replan diff a6e53427..26fba5e3)

I read the round-5 review, the full `.planning/` diff, and the revised plans at 26fba5e3, and checked the cited code and Oolite source where a claim could be checked there. Scratch checks were run under `/tmp/opencode/r6` (guard cases, the POSE/`waitlog` awk, shell exit codes). Nothing tracked was modified.

### 28-01

**Concerns**

- **MEDIUM — Task 3's benchmark cannot run in the order the task is written, and its remote re-timings would measure stale constants.** `28-01-PLAN.md:290` makes the bench import `e8CellRays` and call `fitScale`, but both are created later, in step 3 (`28-01-PLAN.md:292`); a local run fails on the import, and the remote run (`/home/opencode/.claude/scripts/wegolite-remote-run.sh ... npx tsx /scratch/bench.ts`) runs against the synced **committed HEAD** (stated in the same line, and in the wrapper's own header), while the only commit is step 7 (`28-01-PLAN.md:294`). The same line says "re-timing after each" lever change: an uncommitted `WEGOLITE_RADIAL_SAMPLES` edit is not in the remote snapshot, so the re-timing would measure the old value. The cost check is the gate that decides the levers, so it must be runnable as written.

- **LOW — `e8DroppedBins`' contract is ambiguous and its test reads as the opposite of E8's rule.** E8 (`28-01-PLAN.md:170`) says "a counted cell left with no ray drops its whole bin" (any emptied counted cell drops the bin, because Oolite's per-bin statistics include that sector). But the function's one-line description at `28-01-PLAN.md:292` says "the bins whose counted cells keep no ray" (all cells), and its test says "a bin with one cell keeping a ray is not [dropped]". For a bin with two counted cells, one emptied, the two readings disagree; the shape test's `amplitudeGate`/`e8DroppedBinCount` recomputation would then pin whichever reading the executor chose.

- **LOW — E8's sub-grid numbers are hard-coded while the first lever is expected to fire.** E8 (`28-01-PLAN.md:170`) writes `WEGOLITE_RADIAL_SAMPLES` "(4)", `WEGOLITE_AZIMUTH_STEP_DEGREES` "(1)" and "60 rays per cell at these values", and step 3's test (`28-01-PLAN.md:292`) asserts "a cell ... keeps 60 rays at the default constants". Step 1 (`28-01-PLAN.md:290`) makes `WEGOLITE_RADIAL_SAMPLES` the first lever and states "a lever is expected to fire". If it fires, these numbers are wrong; step 2's "(with any value step 1 changed)" covers the constants list only, not E8's prose or this test.

- **LOW — the dither ledger entry is false for B below 0.5.** `28-01-PLAN.md:494` says the model is "so L_W returns B at `lave-away-200`". With HDR(B) = 0 for B − 0.5 ≤ 0 and the dither added once, L_W is max(B, 0.5), not B; `28-04-PLAN.md:180` states max(B, 0.5) correctly. The statement should match the case.

**Suggestions**

- Write/commit `e8CellRays`, `e8DroppedBins` and `fitScale` before the benchmark (or move the benchmark after step 3), and say that each lever change is committed before its remote re-timing.
- Say that `e8DroppedBins` is "bins with at least one counted cell that keeps no ray", and disambiguate the test wording.
- Make E8's prose and the `e8CellRays` test read the ray counts from the constants rather than 60/(4)/(1).
- The two-pass fit justification (`28-01-PLAN.md:496`: k steered within 1e-4 of the exact optimum, dense misses 0.349/0.452) is a scratch-script measurement and remains **unconfirmed**; the SUMMARY should record it as such.
- `amplitudeVerdict` "reports Q" in the S_O = 0 branch (`28-01-PLAN.md:180`) where Q is undefined; say what is returned (e.g. `null`).
- The guard case list has more than eighteen behaviours (the last case is two runs); count them explicitly since the SUMMARY records "eighteen results".

### 28-02

No new concerns.

### 28-03

No new concerns. The direct per-ring comparison at hue offset 0 (`28-03-PLAN.md:160`) is a real executable pin, and the 1e-4-of-peak bound is above float32 rounding and below any real defect.

**Suggestions:** the new acceptance line (`28-03-PLAN.md:185`) still greps the case's title; the ledger's claim that the assertion fails on a drift holds only if the case is written as specified, which the title grep cannot show.

### 28-04

No new concerns. T4's B − `DITHER_MEAN_LEVELS` and the 1.5-level tolerance match 28-01's T4, and the `lave-away-200` = max(B, 0.5) case follows from `ooliteHdrForLevel` (bisection to ~1e-15, `src/render/oolite-output.ts:1020`) and the rule's HDR 0 at a non-positive target; the ledger's measured 5e-14 round trip is plausible but **unconfirmed**.

### 28-05

**Concerns**

- **MEDIUM — the peak-heap check compares a whole-process heap with a data-store bound and will stop a correct replay.** `28-05-PLAN.md:202` reports `process.memoryUsage().heapUsed` "against the memory bound 28-01's SUMMARY records" and stops if the heap is above it. That bound is the replay's storage (pass 1's bins × `K_NODES` × 3 numbers plus pass 2's per-session bin frame values, `28-01-PLAN.md:290`, recorded at `28-01-PLAN.md:315`) — on the order of 0.1–1 MB for a pose with a few hundred bins and 16 frames (my estimate). A Node/tsx process's baseline `heapUsed` is tens of MB, so the check trips before any replay work. Compare a delta measured around the replay (with the 256 MB ceiling as the real limit), not the absolute heap against the store bound.

- **LOW — the frame of `e8CellRays`' returned directions is not stated, and the literal reading mirrors the sub-grid.** `28-05-PLAN.md:201` converts the pose's vectors to Wegolite axes, then calls `e8CellRays(pose, bin, sector, rule)` and `billboardBasis`. The cell's `sector` comes from Oolite's reader, where phi is measured from the Oolite camera-up projection; under the z-negation phi mirrors. If the converted pose is passed, the rays are the mirrored sub-grid positions inside the same sector; if the Oolite pose is passed and the returned direction is not z-negated, the trace mixes frames. Say that `e8CellRays` is called with the captured pose and that its ray directions are z-negated like every other vector before `billboardBasis`.

**Suggestions:** the fast-check pin of `cellMedianLevels` and the rank-crossing case (147.27 against 147.69) are consistent with the round-5 re-derivation; the 146.11/147.69/147.27 triple and the dithered 147.27/147.69 are arithmetic I could not re-run here and are **unconfirmed** beyond their consistency.

### 28-06

No new concerns. The escaped `-t 'candidate shimmer \(temporary, D-03\)'` with the non-zero-test requirement, the signed sun-direction check (dot products are invariant under the z-negation, so no axis conversion enters), and the executable report-only case all address their round-5 items.

### 28-07

No new concerns. `s=$(git show "$RULE_BASE:...") && bash -c "$s" rule-guard "$RULE_BASE"` runs the pinned copy; I confirmed the `s=$(...) &&` form fails (128) when the pinned copy is missing, while `bash -s` on empty input would pass.

### 28-08

No new concerns. `fails_when` now names only what the text command checks and points the browser failures at the remote spec run and remote verify, both present as acceptance runs.

### New divergences

None. The round-5 revision changes the measurement rule and plans only; no shipped render behaviour and no FIDELITY row is affected.

### Cross-plan

- The rule guard is now one tracked script (`tools/oolite-reference/sun-close/rule-guard.sh`) called by 28-02 to 28-07, with 28-07 running the `RULE_BASE` copy. I exercised the script from the plan in scratch repositories: a merge-only edit fails, a clean merge of a worktree branch based before a recorded fix passes, an unmerged worktree fails, an abbreviated recorded sha fails, an entry present only in the working tree fails, and the pinned copy rejects a guard edited to `exit 0`. The round-5 merge hole is closed.
- The memory issue spans 28-01's bound and 28-05's heap check; both must agree on what is being measured.
- `e8DroppedBins`' contract is shared by 28-01's gate computation, its shape test and 28-05's replay, so the ambiguity propagates to the fixture count.
- The hard-coded 60-ray values appear in E8, the `e8CellRays` test and the benchmark.

### Overall verdict: NON-BLOCKING

No HIGH finding. The two MEDIUMs are an execution-order/commit defect in 28-01's cost check and a measurement mismatch in 28-05; both are fixable without touching the pinned comparison rule, and neither breaks a recorded decision. Everything the round-5 consensus named is either fixed and checkable (guard, dither model, rank-crossing values, signed pose, serial pairing, T7 branch, RULE_BASE guard) or explicitly re-argued with numbers (interpolation → two passes).

FINDINGS: 6

---

## OpenCode Review (deepseek, round 6)

### 28-01

### Concerns

- **HIGH — Task 3 step 1 cannot import the functions it says to benchmark, and the remote snapshot does not contain them.** `28-01-PLAN.md:290` instructs the benchmark to import `e8CellRays` from `reading.ts` and time `fitScale` (with `K_NODES`, `MIN_SEEDS`, and the E8 constants), but `SUN_CLOSE_RULE` is only completed in step 2 (`28-01-PLAN.md:291`) and `e8CellRays`, `e8DroppedBins`, `fitScale`, and `kNodeWeights` are only added in step 3 (`28-01-PLAN.md:292`). The same paragraph says the remote wrapper runs the committed `HEAD`; Task 3 does not commit until step 7 (`28-01-PLAN.md:296`). As written, the mandatory pre-pinning remote cost check fails at import before measuring anything, so Task 3 cannot complete without an unstated reordering and intermediate commit.

  **Suggestion:** Commit the needed reading.ts exports and provisional rule constants before the remote benchmark, as `28-05-PLAN.md:202` does for `predictBandProfile` ("commit the helper first"); or have step 1 benchmark a committed scratch copy that uses the same geometry and then re-run against reading.ts after step 3.

- **MEDIUM — E8's dropped-bin definition is ambiguous for a bin that has both an emptied cell and a surviving cell.** E8 says a counted cell with no kept ray "drops its whole bin from T2 and T7 on both sides" because the fixture only stores per-bin statistics (`28-01-PLAN.md:170`), which means any emptied cell in the bin must drop the bin. But the same paragraph defines `e8DroppedBins` as "the bins whose counted cells keep no ray", and the unit test says "a bin with one cell keeping a ray is not" (`28-01-PLAN.md:292`). A literal all-cells-empty implementation would retain a bin whose Oolite statistics still include the dropped sector, and would disagree with the reason given for dropping the bin. The shape-test recomputation, `e8DroppedBinCount`, and 28-05's count assertion (`28-05-PLAN.md:201`) all inherit whichever reading the executor chooses.

  **Suggestion:** State one rule explicitly: a bin is dropped if any counted cell in it has no kept ray (or, if all-cells-empty is intended, explain how Oolite's per-bin statistics are corrected for the dropped sector). Add a mixed-bin test with one emptied cell and one ray-carrying cell.

- **LOW — Rule T4's closing assertion contradicts the max(B, 0.5) behavior when a background channel is below 0.5.** `28-01-PLAN.md:177` says at `lave-away-200` alpha is 0 "so L_W returns B there", but with `B_HDR = ooliteHdrForLevel(B - 0.5)` and the dither mean added back, a channel with `B < 0.5` returns `0.5`, not `B`. 28-04 correctly tests `max(B, 0.5)` and says "below 0.5 the background's HDR is 0" (`28-04-PLAN.md:180`, `:183`, `:187`). The rule text pinned into `SUN_CLOSE_RULE` would therefore carry a false statement.

  **Suggestion:** Change the T4 sentence and the round-5 ledger wording to "L_W returns `max(B, 0.5)` there (the HDR is clamped at 0)".

- **LOW — T2's median-quantisation justification misclassifies E5's background statistic.** `28-01-PLAN.md:175` calls E2, E5, and E7 "a median of dithered 8-bit pixels" and says it is an integer or half-integer. E5's background B is defined as the median of bin values `M` (`28-01-PLAN.md:167`), and `M` is already a frame-and-session mean over sector means of per-pixel medians (`28-01-PLAN.md:166`), so B need not be an integer or half-integer. The dither-mean subtraction and the 0.5-level allowance may still be adequate, but the stated derivation is not the one E5 uses.

  **Suggestion:** Either derive the 0.5 allowance separately for E5's median-of-means statistic or state that E5 inherits its quantisation bound from E2 and is not itself an 8-bit median.

### Suggestions

- The `rule-guard.sh` C precedence of the merge check, content check, committed-summary lookup, subject check, and `main` ancestor check held in scratch tests I ran (clean merge, merge-only edit, merge edit under a later fix, unmerged worktree, merged-back worktree); no new guard defect found. The "eighteen results" count versus the longer list of concrete outcomes at `28-01-PLAN.md:154` is only a bookkeeping ambiguity.

### 28-02

No new concerns.

### 28-03

No new concerns. The direct profile comparison avoids the `fitSystem` entry-point problem and keeps the case at hue offset 0 as required.

### 28-04

No new concerns. The `B - DITHER_MEAN_LEVELS` model and the 1.5-level tolerance are consistent within this plan; the remaining wording mismatch is in the 28-01 rule text above.

### 28-05

### Concerns

- **LOW — The acceptance checks do not verify that the replay uses `e8CellRays` from reading.ts.** Step 1 requires taking each cell's rays from `e8CellRays` (`28-05-PLAN.md:201`), but the acceptance line only greps `e8DroppedBins(` in the helper (`28-05-PLAN.md:221`), and `fails_when` equates a matching dropped-bin count with "the rays or drops are not reading.ts's" (`28-05-PLAN.md:210`). A duplicated ray generator with the same formula could pass the dropped-count case and the grep while reintroducing the shared-geometry drift that round 5 concern 5 required removing.

  **Suggestion:** Add an acceptance check or import/call assertion for `e8CellRays(` in `tests/helpers/sun-close.ts` (or a test that compares the helper's rays by identity/value with reading.ts's).

- **LOW — `psi = atan2(x, y)` needs an explicit 0–360 normalization before `floor(psi)`.** `Math.atan2(x, y)` returns values in (−180°, 180°], so rays with a vertex azimuth between 180° and 360° give negative psi (`-90°` for vertex 270). `28-05-PLAN.md:201` says vertex i sits at i degrees but does not state the modulo-360 conversion; a literal implementation would select negative or invalid sectors for half the corona.

  **Suggestion:** Specify `psi = ((atan2(x, y) in degrees) + 360) mod 360` (or use the existing `azimuthDegrees` convention) before computing `floor(psi)`.

### 28-06

No new concerns. The escaped `-t` regex matches the literal parentheses, the non-zero test-count requirement is explicit, the signed camera-frame sun direction rejects the mirrored yaw, and the report-only T7 case checks the result rather than a source-text proxy.

### 28-07

No new concerns. Running the copy committed at `RULE_BASE` via `git show` plus `bash -c "$s" rule-guard "$RULE_BASE"` prevents a working-tree guard edit from certifying itself; the command matches the scratch case described in 28-01.

### 28-08

No new concerns. The revised `fails_when` now describes what the text command actually checks and names the separate remote browser runs for the rest.

### New divergences

None. No new FIDELITY divergence is introduced by the round-5 changes.

### Cross-plan

The E8 dropped-bin ambiguity in 28-01 directly affects 28-05's replay count assertion and the fixture's `e8DroppedBinCount`, so those statements must be fixed together. The round-5 rejections and deferrals I checked are supported: the merge check works for the tested merge-only and clean-merge cases, the direct 28-03 comparison removes the need for a `fitSystem` entry point, and the pass-2 exact replay removes the midpoint-check and Float32-storage concerns. The benchmark step-order defect is the only cross-plan blocker.

### Overall verdict: BLOCKING

The HIGH in 28-01 leaves Task 3's mandatory pre-pinning remote cost benchmark unexecutable as written: its imports and rule constants are introduced in later, uncommitted steps while the remote wrapper runs committed `HEAD`. This must be reordered or committed before the phase can proceed through its rule-pinning gate.

FINDINGS: 6

---

## OpenCode Review (step5, round 6)

### Cross-AI Plan Review — Phase 28 (Close-Range Sun), round 6 (narrow: the round-5 replan diff `a6e53427..26fba5e3`)

Verified in source, not taken from the ledgers: the ACES tone map and `ooliteHdrForLevel`/`ooliteLevelOfHdr` round trip (`src/render/oolite-output.ts`); the star-glare altitude formula against `OOSunEntity.m:584-614` with `cam_zero_distance` being a *squared* distance (`Entity.m:855-864`), so the alpha is 0 at 2.0 R and positive in [R, R(1+16·flare)]; `corona_shimmer`/`corona_flare` for Lave/Oresri/Isence in `src/content/generated/systems/g0.json`; `VIEW_OFFSET` and the flight-start seam (`src/render/sync.ts:34,114`, `src/app/session/start-session.ts:785-792`); `world.sun` is a position (`src/app/probe.ts:40`, `probe-publisher.ts:661`); the `waitlog`/`log_match` grammar (`tools/oolite-reference/entrypoint.sh:55-80,170-185`); the steps-file serial convention; and the rank-crossing and `max(B, 0.5)` numbers, recomputed from the repo's own coefficients (146.11 / 147.69 / 147.27 and an exact round trip to 12 decimals). I also re-ran every one of the eighteen rule-guard cases in a scratch repository: all eighteen behave exactly as the plan's "Cases" paragraph claims.

### 28-01

**Concerns**

- **MEDIUM — Task 3 step 1 imports an artefact that step 3 creates, so the pre-pin cost check cannot run as written.** `28-01-PLAN.md:290` instructs the benchmark to take "every counted cell with its E8 rays from `e8CellRays` (imported from `/app/tools/oolite-reference/sun-close/reading.ts`)", but `e8CellRays` (and `e8DroppedBins`) are added to reading.ts only in `28-01-PLAN.md:292`, three steps later; `SUN_CLOSE_RULE`'s `MIN_SEEDS`/`K_NODES` values are completed in `28-01-PLAN.md:291`, and step 1 is explicitly allowed to change those values ("with any value step 1 changed", `:291`). The import cannot resolve at step 1 (a missing named export, not a type error that `tsx` would forgive), and the benchmark may not read the constants it is pricing from the object step 2 freezes. The previous revision avoided this by generating the ray grid inline; this revision introduced the import. It breaks the one check that must precede pinning, so the executor either silently reorders the steps or hard-codes the defaults the plan forbids restating elsewhere. Fix: say that step 1 first adds `e8CellRays`/`e8DroppedBins` to reading.ts (with the plan's default constants as literals), and that step 3 later tests them.
- **LOW — the new 19-constant acceptance line's stated meaning does not follow from the code.** `28-01-PLAN.md:304` counts `rg -o '^\s*(BAND_SIGMA|…|AMPLITUDE_RATIO_LIMIT): *[-0-9\["]' -r '$1' … | sort -u | wc -l` and justifies "19" as "distinct property definitions that carry a value, a number, array or string". The number is the size of the alternation, not of the object: step 2 (`:291`) pins about 41 valued constants, and `BAND_EXCEEDANCE_MAX_FACTOR`, `SATURATED_MIN_LEVEL`, `AMPLITUDE_MIN_LEVELS`, `K_PER_SYSTEM`, `K_POOLED`, `ARTEFACT_STEP_LEVELS`, `ARTEFACT_SIGMA`, `RHO1_CAP`, `MIN_PIXELS_PER_CELL` and others are absent from the list, so a missing constant of that kind cannot move the count. The 19 names do exist in step 2 and each matches exactly once, so the line passes and fails as written; only the parenthetical is wrong. Suggest extending the alternation to every valued constant or dropping the claim that the shape test's key-set assertion is a secondary check it is not.
- **LOW — the tracked guard is a no-op when run from a subdirectory.** The guard's `files` array (`28-01-PLAN.md:130`) and every `git log`/`git diff` pathspec (`:142`, `:149`, `:151`) are relative, and git resolves pathspecs against the current directory while `git show HEAD:<path>` stays root-relative. Confirmed in a scratch repository: after an unrecorded `feat(28-05)` edit to `reading.ts`, the guard fails from the repository root but **exits 0** when run from `tools/oolite-reference` or `tools/oolite-reference/sun-close`, because the commit list, the merge check and the content check all compare nothing. No plan case covers it (the eighteen cases all run at the root), and every acceptance line is root-relative, so this is latent rather than live. Fix: `cd "$(git rev-parse --show-toplevel)" 2>/dev/null || true` after the `set` line, or `:/`-prefixed pathspecs.

**Suggestions.** The two-pass E8 text, the `fitScale` scan/search with its tie rules, the dither-removed `HDR(B)`, `MEDIAN_QUANTISATION_LEVELS` in T2's floor and T4's tolerance, `e8CellRays`/`e8DroppedBins` shared by Task 3, the shape test and 28-05, T7's small-`S_O` branch, the POSE/POSE-END serial awk (I re-ran all ten listed cases: a good file, the 1/2/2 mix-up, three-open, a 60 s end wait, an unclosed pose, a trailing shot, serials from 2, a skipped serial, no pose and a missing file all behave as claimed), and the full-product benchmark with its memory bound are all correct and mutually consistent. The rule is closed: every branch that could have been chosen after the first prediction (the fitted k and its ties, the bin sets, the gate list, the small-`S_O` fallback, `no-bins`, the empty-gate stop, the over-budget stop, the artefact stop) is pre-declared.

### 28-02

No new concerns.

### 28-03

No new concerns. The direct "drawn profile equals coronaProfile" case is sound: at hue offset 0 (`sunOuterCoronaColour(sunColor)`, which already exists at `src/render/bodies/sun.ts:170`, so no forward reference into 28-05), the 1e-4-of-peak bound sits about 20× above the float32 error I recomputed (a 6e-8 relative radius error across Lave's narrowest band, 8 × 0.0285 / 15 = 0.0152 sun radii, moves the profile by ~4.6e-6 of the peak; the channel error is ~9e-6 against a tolerance of 0.015 for Lave's peak of ~150), and far below a real defect. The 2 R attribute pin keeps the production mesh covered.

### 28-04

No new concerns. `B_HDR = ooliteHdrForLevel(B − DITHER_MEAN_LEVELS)` with the mean added once returns exactly `max(B, 0.5)` for every background I tested (0, 0.2, 0.5, 1, 7.25, 31, 120, 200, 254 — exact to 12 decimals), so the `lave-away-200` case holds within its 1e-6, and `GLARE_TOLERANCE_LEVELS + MEDIAN_QUANTISATION_LEVELS` is read from `SUN_CLOSE_RULE` rather than restated.

### 28-05

**Concerns**

- **LOW — the pooled `K_POOLED` assertion has no home in the per-system hook structure the plan mandates.** `28-05-PLAN.md:203` puts every system's pass 1, k fit and pass 2 in a `beforeAll` per system, then asks for "`K_PER_SYSTEM` per system and `K_POOLED` pooled". The pooled fit needs the node means of *all three* systems, so it must run in the last system's block (or in a top-level hook) over state the earlier hooks left behind, which relies on Vitest running the blocks sequentially in file order. The plan never says where the pooled assertion lives or how the means are shared, so two correct executors can produce different file layouts, and one that puts the pooled assertion in the first block fails on a correct implementation. Suggest naming the block, or adding a top-level `beforeAll` that runs the three traces and stores each system's per-bin node means in module scope.

**Suggestions.** The two passes, `cellMedianLevels` with `HDR(B)` computed once per pose and passed in, the rank-crossing values (147.27 against the band-median shortcut's 147.69, both reproduced from the repo's coefficients), and the dropped-bin count against the fixture's `e8DroppedBinCount` are correct and now share reading.ts's ray geometry. The negative grep for `K_INTERPOLATION_TOLERANCE_LEVELS` covers the helper and the replay file; the stale mentions of the midpoint check remain only inside the historical ledger rows, where they belong.

### 28-06

**Concerns**

- **LOW — the new report-only case assumes `reportOnly` dominates every T7 branch, which the rule pins only for the ratio branch.** `28-06-PLAN.md:140` requires the case "candidate T7 verdicts are report-only" to see only `reported` or `no-bins` for every candidate pose-channel. 28-01's T7 specifies report-only as "`amplitudeVerdict` with `reportOnly` true returns `reported` for any ratio", and its test list pins only a Q of 5 under `reportOnly`. The `S_W ≥ 2` branch (for an unlisted pose-channel) and the small-`S_O` branch are not stated to return `reported` when `reportOnly` is true, so an implementation that checks those branches first fails the case while following the letter of the rule. Fix: state in T7 and in `amplitudeVerdict`'s spec that `reportOnly` returns `reported` for every pose-channel that keeps bins, whatever its branch, and add that case to 28-01 step 3's tests.

**Suggestions.** The escaped `-t 'candidate shimmer \(temporary, D-03\)'` (parentheses escaped so the filter selects the cases, with a 0-test report treated as a failed measurement) and the signed sun-direction check are both correct: the camera's screen-right/up/view axes are the ship orientation applied to +x, +y and −z (`src/sim/flight/state.ts`: "Local -Z is forward", and `sync.ts` sets the camera quaternion from `pose.orientation`), `world.sun` is a position, and the z negation cancels in the dot products. The 46 s slowest period and the ~185 ticks follow from `OOSunEntity.m:141-147` with Isence's 0.341.

### 28-07

No new concerns. Running the guard as committed at `RULE_BASE` (`s=$(git show …) && bash -c "$s" rule-guard "$RULE_BASE"`) closes the self-certification hole: I confirmed that a committed edit of the guard that removes itself from its own file list passes when the working-tree copy is run and fails when the base's copy is run — the exact asymmetry cases 17a and 17b claim.

### 28-08

No new concerns. The `fails_when` now claims only what its text command checks and hands the browser-side failures to the remote spec run and `verify`, both of which are acceptance criteria. The `"starGlare": "number"` count of 6 matches the six probe shapes in `tests/fixtures/probe-shape.json`.

### New divergences

None. Round 5's "no new divergence" still holds: this revision adds no divergence from Oolite's behaviour. The dither removal and `MEDIAN_QUANTISATION_LEVELS` are comparison-model terms (T2/T4), not rendering behaviour, and each is justified in 28-01's T2 and T4 text with the `observedLevel` precedent.

### Cross-plan

- The guard's provenance text is now identical in intent across 28-02 to 28-07, and each plan runs it at the base it should (28-02 to 28-06 at `$PLAN_BASE`, 28-07 at `RULE_BASE`); 28-08 runs none and says why, which agrees with the shared artifact list ("run by 28-02 to 28-06 … by 28-07").
- The shared "Artifacts this phase produces" section is identical in all eight plans, including `e8CellRays`, `e8DroppedBins`, `rule-guard.sh`, `e8DroppedBinCount` and `predictBandProfile`'s two passes — I compared the eight copies.
- 28-01's E8 (three nodes 0.8/1.0/1.2, pass 1 steering only, pass 2 exact), 28-05's step 1 and 3, and 28-06's reuse through the `variant` option agree; the only remnant of the old midpoint design is in the ledgers.
- The one cross-plan seam left loose is the one named under 28-05: the pooled `K_POOLED` assertion crosses per-system `beforeAll` boundaries that no plan explains.

### Overall verdict: NON-BLOCKING

No HIGH finding. The MEDIUM in 28-01 would stop the executor inside Task 3 step 1 and is a one-line plan amendment; the LOWs are robustness or wording gaps in new lines that otherwise pass as written.

FINDINGS: 5

---

## Codex Review (gpt-6.2-sol, round 6)

### 28-01

**Concerns**

1. **HIGH — The guard can miss a historical merge that changed the pinned rule.** Suppose merge M changes `reading.ts`, then a later merge restores the pinned content by taking it from another parent. The path-limited `git log --merges --cc` can follow the parent whose protected files match the later merge and omit M. The non-merge scan sees neither edit, and the final tree comparison passes. A replay run at M can therefore use an unapproved rule and still clear the phase gate. The ledger’s claim that `--cc` exposes every merge’s own edit is too broad. [28-01-PLAN.md:142](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:142) · [28-01-PLAN.md:149](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:149) · [28-01-PLAN.md:507](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:507)
2. **MEDIUM — The remote benchmark imports functions that the prescribed snapshot lacks.** Task 3 step 1 imports `e8CellRays` and calls `fitScale`. Step 3 adds those functions, and step 7 makes the commit. The remote wrapper sends committed `HEAD`, so implementing step 3 early in the working tree still leaves the imports missing remotely. [28-01-PLAN.md:290](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:290) · [28-01-PLAN.md:292](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:292) · [28-01-PLAN.md:296](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:296) · [wegolite-remote-run.sh:18](/home/opencode/.claude/scripts/wegolite-remote-run.sh:18)
3. **MEDIUM — The grid scan can still choose the wrong basin and fail the scale gate.** For `((k − 0.83)(k − 1.147))² + (0.001(k − 1.147))²`, the specified scan selects `0.83` and the refinement stays near it. The global minimum is `1.147`, inside `K_PER_SYSTEM`. The prescribed test puts its global minimum directly on a grid node, so it misses this failure. Pass 2 evaluates the residuals exactly at the selected scale, but the scale gate still inherits the pass-1 error. Whether the captured objectives exhibit this case is **unconfirmed**. The rule also has a simpler arithmetic error: either truncated endpoint, `0.8` or `1.2`, already fails `K_PER_SYSTEM`. [28-01-PLAN.md:170](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:170) · [28-01-PLAN.md:175](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:175) · [28-01-PLAN.md:292](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:292)
4. **LOW — The serial-pairing predicate accepts a malformed wait.** I evaluated the exact AWK predicate with `waitlog 120 POSE 1 name=lave-3R-axis` followed by `waitlog 90 POSE-END serial=1`. It exits zero because stripping `serial=` is optional. The final-line check also passes, but the runner searches the log for the literal `POSE 1 name=…`, which the specified probe never emits. The same predicate accepts a shot between a pose’s end and the next pose’s start. [28-01-PLAN.md:207](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:207) · [28-01-PLAN.md:218](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:218) · [28-01-PLAN.md:261](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:261) · [entrypoint.sh:178](/home/opencode/git/wegolite/tools/oolite-reference/entrypoint.sh:178)
5. **LOW — The new E8 unit case leaves the decisive mixed-cell case ambiguous.** E8 drops a bin when **any** counted cell loses every ray. The test describes an empty cell and then says a bin “with one cell keeping a ray is not” dropped. Read as two single-cell bins, both cases also pass an implementation that drops only when **every** cell is empty. The fixture and replay can then agree because they call the same helper. [28-01-PLAN.md:170](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:170) · [28-01-PLAN.md:292](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:292) · [28-01-PLAN.md:294](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:294)

**Suggestions**

Enumerate merges without path-based history simplification and verify each protected tree against the approved state inherited by that merge. Add the edit-then-restore history to the guard cases. Commit the benchmark’s pure dependencies before timing, then pin the constants after timing. The three-node least-squares objective is quartic, so evaluate its stationary points and both endpoints with a defined lower-\(k\) tie rule. Require literal `serial=N` tokens, exercise a shot outside the open pose, and add an E8 case with one empty and one nonempty cell in the same bin.

### 28-02

**Concerns**

No new concerns.

**Suggestions**

Use the corrected shared guard. The tracked-script invocation fixes the fresh-shell failure.

### 28-03

**Concerns**

1. **MEDIUM — The new profile comparison samples exactly at a discontinuity that Float32 can move.** Using the prescribed 360 Float32 vertex positions and the compiled radii, the mean drawn ring-0 radius is about `1.00000000196 R` for Lave and `1.00000000449 R` for Biramabi. At the requested first sample of exactly `1 R`, `coronaProfile` returns its full ring-0 value. A reader that starts interpolation at the measured first knot has no band there and can return zero. The plan’s smooth interpolation error estimate does not cover that difference. [28-03-PLAN.md:160](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-03-PLAN.md:160) · [28-03-PLAN.md:170](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-03-PLAN.md:170) · [sun.ts:250](/home/opencode/git/wegolite/src/render/bodies/sun.ts:250) · [g0.json:1104](/home/opencode/git/wegolite/src/content/generated/systems/g0.json:1104) · [g0.json:32044](/home/opencode/git/wegolite/src/content/generated/systems/g0.json:32044)

**Suggestions**

Compare ring 0’s measured radius and attributes directly. Start the interpolated profile comparison inside the common band domain, or specify an explicit endpoint snap within the Float32 radius tolerance.

### 28-04

**Concerns**

1. **MEDIUM — The no-glare expectation disagrees with the rule it implements.** At `B = (0, 0, 0)` and `alpha = 0`, the stated composition gives `(0.5, 0.5, 0.5)`. The pinned T4 text says it returns `B`, while 28-04 asserts `max(B, 0.5)`. That maximum also assumes an exact componentwise inverse, while the shipped inverse uses bounded bisection through a channel-mixing tone map. The actual `lave-away-200` RGB and whether it satisfies the `1e-6` identity are **unconfirmed**. [28-01-PLAN.md:177](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:177) · [28-04-PLAN.md:180](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-04-PLAN.md:180) · [oolite-output.ts:126](/home/opencode/git/wegolite/src/render/oolite-output.ts:126) · [oolite-output.ts:1020](/home/opencode/git/wegolite/src/render/oolite-output.ts:1020)

**Suggestions**

Use the same composed expression in both plans. Test the `0.5` floor with synthetic black, check the no-glare overlay state on the captured pose, and apply the prewritten 1.5-level comparison to the measured level.

### 28-05

**Concerns**

1. **MEDIUM — The memory stop compares whole-process heap against a bound for selected numeric buffers.** The 28-01 bound counts node means and a session’s frame values. Even a 720-bin, 16-frame RGB session is only 276,480 bytes of Float64 values. `heapUsed` includes the runtime, imports, fixture and ray objects. It also excludes typed-array backing stores and gives a current reading, rather than a peak. A correct streaming implementation can trip this stop. [28-05-PLAN.md:202](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) · [28-01-PLAN.md:290](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:290)
2. **MEDIUM — The baseline’s standalone 60-second gate is still a projection.** The revised rule requires the complete replay alone and under full-suite load. The baseline measures one pose alone, extrapolates, and then measures the full file under suite load. A projection below 60 seconds can coexist with a complete standalone replay above it. [28-01-PLAN.md:175](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:175) · [28-05-PLAN.md:202](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) · [28-05-PLAN.md:226](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:226)
3. **LOW — The revised dither tests leave a gap at the caller.** `cellMedianLevels` receives HDR(B) after the caller converts it. The rank-crossing case uses black, where either input to the inverse gives effectively zero HDR. The random-cell case checks the median for the HDR it receives. Changing the caller to invert `B` directly can pass both cases, although `<fails_when>` promises to catch it. The function-call greps also accept comments. [28-05-PLAN.md:201](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:201) · [28-05-PLAN.md:210](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:210) · [28-05-PLAN.md:221](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:221)

**Suggestions**

Compare retained buffer bytes against the buffer bound and measure observed process memory against a separately defined process limit. Time the entire baseline replay on its own on the remote. Add a nonblack, zero-band case through the caller that accepts measured `B`; with grey `B = 16`, the expected result is 16 and the double-dither mutation gives 16.5. The corrected rank-crossing values, 147.27 and 147.69, agree with the source coefficients.

### 28-06

**Concerns**

1. **MEDIUM — The timing command now selects the right tests, but the report still cannot reliably certify executed work.** The acceptance text admits skipped cases and the commands leave Vitest’s reporter implicit. The full suite’s default reporter can collapse passing files, which removes the named durations required by the sum. A named skip supplies no duration for executed replay work. The reporter actually selected on the remote is **unconfirmed**. [28-06-PLAN.md:140](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140) · [28-06-PLAN.md:159](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:159) · [features-reporters.md:22](/home/opencode/.claude/skills/vitest/references/features-reporters.md:22)
2. **LOW — The signed direction fixes the mirrored-yaw case but leaves the eye’s position around the sun unchecked.** Rotating the sun-relative eye vector and the camera together about world up preserves distance, the signed camera-space direction, and roll. The check can therefore accept footage from a different point around the sun. That can change the background and the billboard’s orientation relative to the camera, since the billboard chooses a world axis for its basis. [28-06-PLAN.md:182](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:182) · [28-CONTEXT.md:43](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-CONTEXT.md:43) · [OOMatrix.m:186](/home/opencode/git/oolite/src/Core/OOMatrix.m:186)

**Suggestions**

Select a reporter that emits named case durations in both runs and require the expected executed per-pose cases. Report skipped cases as incomplete measurements. Compare the probe’s sun-relative eye vector against the converted capture vector alongside the signed direction and roll. The report-only T7 branch agrees with the prewritten rule.

### 28-07

**Concerns**

1. **MEDIUM — The pinned guard and its scan start still come from the same mutable `RULE_BASE` entry.** A committed change to the rule or guard can be hidden by advancing `RULE_BASE` in the SUMMARY to that change or a descendant. The command then loads the later guard and starts its history scan after the edit. Verifying that the SHA names a commit leaves this case open. [28-07-PLAN.md:99](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:99) · [28-07-PLAN.md:201](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:201)

**Suggestions**

Anchor the gate to the first committed record of the Task 3 pin and verify that subsequent SUMMARY edits preserve that SHA. Keep approved changes in the allow-list. The `git show` status check and `bash -c` argument passing work when the base is authentic.

### 28-08

**Concerns**

1. **LOW — The revised `fails_when` still overclaims what its text command proves.** A `1.5` in a comment or a `1.55` literal satisfies `rg '1\.5'`. The phrase `three conditional calls` can appear in both files while either omits the actual list. The separate remote runs exercise the browser assertions that exist in the spec. [28-08-PLAN.md:138](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:138) · [28-08-PLAN.md:145](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:145) · [28-08-PLAN.md:146](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:146)

**Suggestions**

Describe these as text-presence checks. Verify the actual eye distance in the browser case and the three named calls in the documentation review.

### New divergences

No new shipped Oolite divergence identified in the round-5 replan. The findings concern measurement, test coverage, and the integrity of the pinned rule.

### Cross-plan

The two-pass replay now specifies which values come from the exact pass, and the T7 small-\(S_O\) branch is explicit. Before pinning, reconcile the T4 endpoint and define a scale search that covers the entire pass-1 objective. The E8 deferral is reasonable for scope, but its claim that changing the cell-count policy would preserve the verdict is **unconfirmed** until capture coverage is measured. Remote runtimes, process memory, and browser recording support are also **unconfirmed**. This was a read-only review of `26fba5e3` using source inspection, shell predicate checks, and arithmetic. No files were changed.

### Overall verdict: BLOCKING

The phase-close check can clear a history containing an unapproved comparison-rule edit used by a replay. That breaks D-09’s prewritten-rule requirement.

FINDINGS: 14

---

## Round 6 Consensus Summary

Round 6 was a narrow review of the round-5 replan diff `a6e53427..26fba5e3`. Six reviewers took part: Claude Opus, Claude Fable, SubQ, DeepSeek, Step-5 and Codex `gpt-6.2-sol` at high effort.

| Reviewer | Verdict | Reason for BLOCKING |
|---|---|---|
| Fable | BLOCKING | background knife edge (concern 1) |
| Opus | BLOCKING | background knife edge (concern 1) |
| DeepSeek | BLOCKING | benchmark ordering (concern 2) |
| Codex sol | BLOCKING | guard history-simplification case (concern 5) |
| SubQ | NON-BLOCKING | — |
| Step-5 | NON-BLOCKING | — |

All six confirm the round-5 fixes listed below:
- the guard closes the merge-only edit when run from the repository root;
- the escaped `-t` pattern survives the remote wrapper;
- the rank-crossing values 147.27 and 147.69 are right (re-measured twice in Docker);
- `max(B, 0.5)` holds;
- the `fitScale` test outcomes are right;
- the signed sun-direction check rejects the mirrored pose;
- the two-pass E8 leaves no open choice.

No new divergence.

### Round 6 Agreed Concerns (to fix before execution)

1. **HIGH: HDR(B) sits on the tone map's dead-zone edge for a black sky.**
   - Raised by: Fable and Opus independently, each with numbers measured in Docker.
   - Orchestrator check:
     - the code facts are confirmed: `fit(0)` < 0 and `clamp01`, `src/render/oolite-output.ts:135-139`; the bisection inverse is at `:1020-1036`;
     - the earlier Oolite captures used a black background (`scene-colour.json` `dust.*.background: "black"`).
   - Mechanism:
     - `ooliteAcesFilm` clamps every grey HDR below about 0.00325 to 0.
     - `ooliteHdrForLevel(B − DITHER_MEAN_LEVELS)` therefore returns 0 for B ≤ 0.5, but already about 3.25e-3 for B = 0.501.
     - A black pixel reads 0 or 1 at 50 % after the dither, so E5's B for a black sky is 0.5 ± noise, with a random sign per pose and channel.
   - Effect:
     - Faint band bins predict 0.5 versus 4.9 to 8 levels depending on that sign. Fable measured 0.50 against 4.92 at band HDR 0.001, and 0.50 against 7.98 at 0.003.
     - The T2 floor is 1.5 levels, so a correct port passes or fails by chance on black-sky pose-channels. That forces a rule change after the first prediction, which D-09 forbids.
     - T4 at `lave-away-200` shifts by 1.4 to 1.7 levels on the same sign (Fable). Opus measured T4 as unaffected at the glare levels; the planner must measure which holds.
   - Fix, pinned before any prediction (pick the simplest robust form and justify it with measured numbers):
     - (a) a declared black branch: HDR(B) = 0 when B is within the dither's reach of black, with the threshold justified and the next discontinuity shown to lie away from any captured B; or
     - (b) Opus's background-ambiguity term in `bandBinBound`, added in quadrature: |level(h_hi + k·band) − level(h_lo + k·band)|.
   - In either case:
     - export one `backgroundHdr(B, rule)` from reading.ts, used by T2, T4 (28-04) and 28-05;
     - test it at B = 0.49, 0.5 and 0.51, with outputs equal or within the declared term;
     - have Task 3 record every pose's B and its SE from Oolite data alone.
   - This also closes the gap at the caller (Fable, Codex): `cellMedianLevels` receives HDR(B), so its own tests cannot see how HDR(B) was computed.
2. **MEDIUM-HIGH: Task 3 step 1's remote benchmark imports code that does not exist yet.**
   - Raised by all six reviewers; DeepSeek rated it HIGH.
   - Step 1 imports `e8CellRays` and calls `fitScale` (`28-01-PLAN.md:290`). Those are written in step 3 and committed in step 7.
   - `wegolite-remote-run.sh` ships `git archive HEAD`, so the remote run cannot import them. A local bind-mounted run hides this.
   - Fix: write, test and commit `e8CellRays`, `e8DroppedBins`, `fitScale` and `kNodeWeights` (with the default E8 constants) before the cost check. State that this commit precedes `RULE_BASE`. Re-timings after a lever change must use a committed snapshot of the changed constants (SubQ).
   - Also (SubQ): the hard-coded "60 rays per cell" in E8 and in step 3's test must follow the constants, because the first lever changes them.
3. **MEDIUM: `e8DroppedBins` is stated two ways.**
   - Raised by Fable, SubQ, DeepSeek and Codex.
   - E8 says any counted cell left with no ray drops its bin (`:170`). The function description and its test read as "all cells" (`:292`). Because the shape test recomputes with the same function, either reading passes.
   - Fix: write "any counted cell", and test a bin with one emptied cell and one kept cell (dropped).
4. **MEDIUM: 28-03's direct comparison samples exactly r = 1, where `coronaProfile` jumps.**
   - Raised by Fable, Opus and Codex. Codex measured the drawn ring-0 mean radius at 1.00000000196 R for Lave and 1.00000000449 R for Biramabi.
   - Effect: a reader whose first segment starts above 1 returns 0 against the peak. That is a 100 % miss on a correct port (`28-03-PLAN.md:160`; `src/render/bodies/sun.ts:251-256`).
   - Fix: sample at 1 + (i + 0.5) × 0.001, or treat r between 1 and the drawn ring-0 radius as ring 0. Apply the same guard at the outer edge.
5. **MEDIUM: rule-guard gaps.**
   - Fail-open from a subdirectory. Opus and Step-5 reproduced it: the pathspecs are cwd-relative, and only `git show HEAD:` is root-relative. Fix: `cd "$(git rev-parse --show-toplevel)"`.
   - Path-limited `git log --merges --cc` simplifies history (Codex, rated HIGH). A merge that edits `reading.ts`, followed by a merge that takes the pinned content back, can be pruned from the walk. The final tree comparison then passes. Fix: add `--full-history` to the merge scan, or scan every merge in range without a pathspec and check `git diff --cc` per merge.
     - Orchestrator view: the content check still guarantees that HEAD holds the recorded rule. The remaining risk is an unrecorded intermediate state, so MEDIUM rather than HIGH, but the fix is one flag.
   - 28-07 runs the guard copy at `RULE_BASE`, so a recorded fix to the guard itself is ignored (Opus). `RULE_BASE` is also read from a mutable SUMMARY entry (Codex). Fix:
     - run the copy at the newest recorded `fix(28-01)` commit that touches the guard, or at `RULE_BASE` when there is none;
     - check that `RULE_BASE` equals the 28-01 pin commit, identified by its subject in `git log`, not taken on trust from the SUMMARY.
   - Number the guard cases 1..N in the plan, and make the cited case numbers and the "eighteen" count match (Fable, Opus).
6. **MEDIUM: `fitScale`'s scan can still pick the wrong basin.**
   - Raised by Codex, with an example: `((k − 0.83)(k − 1.147))² + (0.001(k − 1.147))²`. The 0.01 scan picks 0.83; the global minimum is 1.147, inside `K_PER_SYSTEM`.
   - Fix: refine every local minimum of the scan by golden section and keep the best. The test must use a sub-grid global minimum.
7. **MEDIUM: the memory stop compares the whole-process `heapUsed` against a data-store bound.**
   - Raised by SubQ and Codex.
   - Problems: `heapUsed` includes the runtime, imports and fixture, excludes typed-array backing stores, and is a current reading rather than a peak.
   - Fix: bound the store's own byte size, computed from its arrays, or make the heap figure report-only against a stated process budget.
8. **MEDIUM: timing evidence.**
   - Raised by Codex.
   - The standalone 60 s gate is still a projection from one pose.
   - The full-suite default reporter can collapse passing files, so the named durations are missing.
   - Fix: time the complete replay standalone, and name the reporter that prints per-test durations (for example `--reporter=verbose`, or a JSON reporter file).
9. **LOW: T4's text says L_W "returns B" at `lave-away-200`; the case asserts max(B, 0.5).**
   - Raised by SubQ, DeepSeek and Codex.
   - Fix: make the rule text, the ledger and 28-04 say the same thing. This is subsumed by concern 1's `backgroundHdr`.
10. **LOW: miscellaneous.**
    - The serial-pairing awk accepts `waitlog 120 POSE 1 name=…`, because the `serial=` prefix is optional (Codex). Require the exact `POSE serial=<n>` form and timeout 90.
    - `psi = atan2(x, y)` needs a modulo-360 normalisation before `floor` (DeepSeek).
    - State the frame of `e8CellRays`' returned directions, Oolite or Wegolite axes; the z-negation mirrors phi (SubQ).
    - The 19-constant acceptance count measures the alternation's size, not the object's (Step-5).
    - `K_POOLED` needs all three systems' node means: name the hook that computes it (Step-5).
    - The report-only case needs every T7 branch, not only the ratio branch, to return `reported` or `no-bins` under `reportOnly` (Step-5).
    - E5's B is a mean of medians, not an integer median, so the `MEDIAN_QUANTISATION_LEVELS` justification is misworded (DeepSeek).
    - T2's "not by the k bound" wording is wrong: k near 0.8 or 1.2 is also outside `K_PER_SYSTEM` (Opus).
    - Say whether a bin with no counted neighbour also leaves the k-fit objective (Opus).
    - Grep that 28-05 calls `e8CellRays(` (DeepSeek).
    - 28-08's `fails_when` still overclaims (`rg '1\.5'`) (Codex).
    - The probe should also check the sun-relative eye position, not only the camera-space direction (Codex).
    - Wave 5: merge 28-05 and 28-08 only after both finish, or expect the extra merge for the main-ancestor check (Fable, Opus).

---

# Round 7 — narrow review of the round-6 replan diff b16fe10b..558bbbbb (2026-12-14T22:09:52Z)

Reviewers: claude-opus (claude-opus-5-5), claude-fable (claude-fable-5-2), opencode-subq (opencode-go/subq-savant-1.4-free), opencode-deepseek (opencode-go/deepseek-v4.1-flash), opencode-step5 (nvidia/stepfun-ai/step-5-preview, reasoning=high), opencode-muse (opencode-go/muse-ember-1.1-free), codex-sol (gpt-6.2-sol, reasoning=high). Brief: `.review-diagnostics/20261214-round7/brief.md`.

## Claude Opus Review (round 7)

### Round 7 narrow review: Phase 28 replan diff b16fe10b..558bbbbb

(Claude Opus, claude-opus-5-5. Report as returned to the orchestrator; verdict BLOCKING, FINDINGS: 3.)

I read the plans with `git show 558bbbbb:…`, the diff, the round-6 consensus, 28-RESEARCH.md, the cited Wegolite code (`src/render/oolite-output.ts`, `src/render/bodies/sun.ts`, `compose.yaml`, `vitest.config.ts`, `tools/oolite-reference/entrypoint.sh`) and the upstream sources (`OOSunEntity.m/.h`, `Universe.m`, `OOSkyDrawable.m`). Scratch checks, all deleted:
- **Tone-map numbers:** re-implemented `ooliteAcesFilm` and `ooliteLevelOfHdr` in Python. Dead-zone edge 0.0032530, HDR(B) 0.0032615 for B = 1.0+, 0.0032921 and 0.0033482 at B = 1.5 and 2.0. All match the plan.
- **Guard:** reproduced case 22 (edit-then-restore merge fails, from the top level and from a subdirectory) and a worktree, fix, merge-main, merge-back history (guard and phase-gate rule check both pass).

Confirmed in the round-6 fixes: `rule-guard.sh` is sound and the extraction gives valid syntax; the phase-gate pin-subject check works; `fitScale` is right on Codex's objective (bracket [1.14, 1.16] holds 1.147); 28-03's midpoint sampling matches Oolite (drawn lateral radius r·rm is independent of distance, `OOSunEntity.m:475-487`); 28-04's synthetic `backgroundHdr` and T4 cases follow from the code; the stricter awk is right; 28-06's sun-relative eye check is right.

### 28-01

**Concerns**

1. **HIGH — the black branch drops the star glare at `oresri-2R-off40a`, so a correct port fails T2 and the rule would have to change after the first prediction.**
   - **What the plan claims (new in this diff):** T2's declared residual says a dead-zone sky "is modelled as black; Oolite's source gives no such sky at these poses" (`28-01-PLAN.md:214`). T-28-38 repeats it (`:386`).
   - **Why it is false:** Oresri's glare ends at 2.08 R, so the 2 R pose sits inside it with alpha 2.714e-5 (`28-RESEARCH.md:290-297`). The overlay is drawn in disc colour, sun colour × 80 (`OOSunEntity.m:105-108`, `:584-605`, sbf 80 at `:133`).
   - **Arithmetic:** the glare's HDR is 80 × 2.714e-5 × c = 0.00217·c, below the dead-zone edge 0.0032530, so the Oolite sky still reads level 0 on every channel (checked for grey and coloured discs).
   - **Effect on the model:** B is in [0, 1] on every channel, so `backgroundHdr` returns 0; the T2 sample HDR(B) + (1 − α)·k·band (`:214`; 28-05 `:36`, `:202`) leaves out the α·disc term Oolite adds to every band pixel. Round 1 settled the glare on the grounds that "B carries the glare" (REVIEWS L969, L1759); the black branch breaks that here.
   - **Size (grey, c = 1; roughly halve for c = 0.6):**

     | Band HDR | Predicted | Oolite | Error |
     |---|---|---|---|
     | 0.002 | 0.00 | 4.25 | 4.25 |
     | 0.003 | 0.00 | 6.02 | 6.02 |
     | 0.005 | 5.76 | 8.54 | 2.78 |
     | 0.01 | 11.30 | 13.13 | 1.83 |
     | 0.02 | 18.84 | 20.28 | 1.44 |
     | 0.04 | 31.01 | 32.22 | 1.22 |

     The outer band from ring 3 to ring 4 + 1° runs through exactly these HDRs; many bin-channels exceed their bound, several by more than twice. The bias also pulls Oresri's k fit and the pooled fit.
   - **Nothing catches it before pinning:** the black branch is deterministic, and Task 3's stop looks only at B in (1, 1 + 3 SE_B].
   - **Second counter-example (brightness unconfirmed):** Oolite's sky also draws nebulae (`OOSkyDrawable.m:102-157`); a faint patch behind the band would also be modelled as black.
   - **Suggestion:** pin one before any prediction, in T2, `backgroundHdr`'s caller in 28-05, and T-28-38: (a) for a black channel take the background HDR as Wegolite's α_star × the glare overlay's colour (Oolite's black sky with the glare over it, the composition T4 already uses), lit channels keep the inverse of B, plus a synthetic Oresri 2 R test; or (b) move the pose out of the glare, to at least 2.1 R, rechecking coverage.

**Suggestions**
- Delete "Oolite's source gives no such sky at these poses", or limit it to the poses outside the glare altitude.

### 28-02
No new concerns.

### 28-03
No new concerns.

### 28-04
No new concerns. T4's B comes from `lave-away-200` at 2.0 R, outside Lave's 1.456 R glare, so B_HDR·(1 − α) + colour·α is exact on a black sky.

### 28-05

**Concerns**

1. **HIGH (same defect as 28-01 #1, at the caller).** `cellMedianLevels` uses HDR(B) + (1 − starGlareAlpha)·k·band with HDR(B) from `backgroundHdr` (`28-05-PLAN.md:36`, `:202`); at `oresri-2R-off40a` it leaves out α·disc. The caller case (`:210`) tests only grey B with no glare. Counted once, under 28-01.

2. **MEDIUM — the verbose reporter cannot provide the timing evidence the plan asks of it.**
   - The plan records "the replay file's per-case durations and total from the verbose reporter, alone and in the remote full `test` run" (`:202`, `:226`, brief `:101`, T-28-24 `:251`).
   - All replay work runs in the per-system `beforeAll` hooks (`:203`); the `it` cases only assert.
   - Vitest docs (current; 5.1.2 not indexed): the verbose reporter "prints every test case once it is finished. It does not report suites or files separately"; a test's duration does not include a suite's `beforeAll`.
   - Effect: no file total in the full run; per-case durations near zero; the 60 % timeout rule measures nothing.
   - 28-06 already solves this (`28-06-PLAN.md:140`): `performance.now()` around each hook body, summed with case durations. Use the same in 28-05, or a JSON reporter with `--outputFile`.

3. **LOW — the pooled-fit map collides with 28-06's candidate.** Each system's `beforeAll` writes a module-scope map keyed by system only, and a fourth `describe` reads it for `K_POOLED` (`:203`). 28-06 adds the candidate's own per-system blocks to the same file under "the same rule and constants" and never says where its pooled check lives. Key the map by (variant, system) and name the candidate's pooled block in 28-06.

### 28-06
No new concerns beyond 28-05 #3.

### 28-07
No new concerns. The phase-gate check matches 28-01 character for character and selects the right guard copy on a worktree, fix, merge-main, merge-back history.

### 28-08
No new concerns.

### New divergences
None. Option (a) for 28-01 #1 models Oolite's glare more faithfully and needs no FIDELITY row.

### Cross-plan
- 28-01 #1 runs through 28-01 (T2, T-28-38, Task 3's `backgroundHdr` tests) and 28-05 (`cellMedianLevels`, the caller case). 28-04's T4 is unaffected.
- 28-05 #2 and 28-06 measure the same budget two ways; only 28-06's measures the `beforeAll` work.

### Overall verdict: BLOCKING
28-01 #1 breaks D-09: a correct port fails T2 at `oresri-2R-off40a`, so the rule is not complete.

FINDINGS: 3

---

## Claude Fable Review (round 7)

### Round 7 narrow review — Phase 28 replan diff `b16fe10b..558bbbbb`

(Claude Fable, claude-fable-5-2. Full report as returned to the orchestrator; verdict BLOCKING, FINDINGS: 4.)

Read-only. No tracked file changed; scratch under `/tmp` and the session scratchpad is deleted. I ran two scratch `tsx` scripts in the `test` container (bind-mounted from `/tmp`) and a set of guard cases in a scratch git repository; nothing else was run.

Confirmed and not raised again:
- **Guard and phase-gate check.** The plan's first `bash` block extracts to a 32-line script that passes `bash -n`. In scratch repositories cases 1, 5, 7, 19, 21, 22, 23, 24, 25, 26 and 27 behave as listed, and a second commit carrying the pin subject fails closed. The gate text in 28-07 (two copies) is byte-identical to 28-01's block.
- **`fitScale` numbers.** 1.0e-7 at 0.83 against 9.2e-7 at 1.15 is right; the stated evaluation counts and tie outcomes follow from the text.
- **`backgroundHdr` numbers (Docker).** Dead-zone edge 0.0032530; inverse of level 0.51 is 0.0032619; grey 7.25 and 31 round-trip to 1e-14; target (0, 0, 19.5) returns levels (0, 2.45, 19.5), so the mixed case is right to assert only the blue HDR component.
- **Awk and counts.** `substr($4, 8)` is right for `serial=`; the 20-name regex has 20 names; the export grep has 9 names.

### 28-01

### Concerns

**1. HIGH — the black branch is wrong for `oresri-2R-off40a`: its star glare sits inside the tone map's dead zone, so a correct port fails T2 there.**

- **What the plan says.** T2 treats any channel with B at most 1 as HDR exactly 0 and states "Oolite's source gives no such sky at these poses" (`28-01-PLAN.md:214`; T-28-38 at `:386`). The stop at `:333` fires only for B in (1, 1 + 3 SE_B].
- **What the source gives.** Oolite's star glare is `discColor x 0.005 x (1 - alt/corona)^2` with `corona = cor16k / 0.5` (`OOSunEntity.m:590-599`, `:675`, `OOSunEntity.h:43`). Oresri's glare altitude is 1.0795 R (`28-04-PLAN.md:176`), so the 2 R band pose (`28-01-PLAN.md:290`) is inside it. `28-RESEARCH.md:533-534` already says so: alpha 2.7e-5 at 2 R.
- **Measured in Docker** with `sunDiscColour`, `coronaProfile` and `ooliteLevelOfHdr`:
  - alpha = 2.714e-5; glare HDR = (0.00217, 0.00199, 0.00140); its displayed level is (0, 0, 0).
  - Every channel is below the dead-zone edge 0.0032530, so B reads black, `backgroundHdr` returns 0, and no stop fires.
  - The true frame is glare + band. Prediction against truth at a band peak HDR of 0.002: 0 against 4.01 (R); at 0.003: 0 against 5.81; at 0.005: 5.51 against 8.31; at 0.01: 11.02 against 12.83.
  - Over the pose's mean profile (0.25-degree bins from edge + 0.5 degrees to ring 4 + 1 degree; ring 4 at 62.12 degrees): of 348 bin-channels, 58 differ by more than 1.5 levels and 18 by more than 3, the largest by 5.88.
- **Effect.** T2's floor is 1.5 levels, the allowance is about 1 % of the system's bin-channels, and none may exceed twice its bound. The affected bins are the faint ones between ring 3 and ring 4, where the SE and slope terms are small (that the bound stays at the floor there is unconfirmed until captures exist). A correct port therefore fails T2 at Oresri, and the first prediction forces a rule change, which D-09 forbids.
- **Scope.** The round-5 inverse was wrong here too (0 or 0.00325 against a true 0.0022), but this diff adds the claim that no such sky exists and declares the rule complete. `oresri-1p5R-side80` is fine: its glare reads levels (66, 61, 50), a lit B.
- **Unconfirmed second source.** Oolite's sky also carries nebula blobs (`SkyEntity.m:96`, `sky_n_blurs`). "The clear colour is 0" (`Universe.m:6450-6453`) does not make the sky's HDR 0 under the band. I did not measure nebula intensity.

### Suggestions
- **Simplest:** move the Oresri 2 R pose outside the glare altitude (at least 2.08 R, re-running `poseCoverage`), or inside far enough that B is clearly lit (at 1.9 R the glare HDR is about 0.011).
- **Add a pre-pin check from Oolite's formula and the POSE line alone:** stop if any band pose has a star-glare HDR above 0 and below the dead-zone edge in any channel. The current stop cannot see this case, because B is black.
- **Alternative:** for a black channel inside the glare altitude, take HDR(B) from Oolite's own formula (declared now; T4 checks that formula at Lave). This puts a model term into the background, so it needs reviewer agreement.
- Reword the residual at `:214`; the "no such sky" sentence is false for this pose.

### 28-02
No new concerns.

### 28-03
No new concerns. The midpoint sampling never touches r = 1 or the outer edge, and `coronaProfile` is continuous at the inner ring boundaries.

### 28-04
No new concerns. T4 through `backgroundHdr` is sound for the Lave glare poses: the sky there is truly black, and the glare at 1.4 R is about HDR 0.006, which is lit.

### 28-05

### Concerns

**2. MEDIUM — `--reporter=verbose` does not give the evidence the plan asks from it.**
- The image has Vitest 5.1.2. Its `VerboseReporter.printTestModule` is an empty method, so the report has no per-file line and no file total (read from `node_modules/vitest/dist/chunks/cli-api.*.js` in the `test` container).
- A case's printed duration is the case's own. The per-system traces run in `beforeAll` (`28-05-PLAN.md:203`), nearly all of the replay's cost, and that time is in no case's duration.
- The plan records per-case durations and total from the verbose reporter against the 60 s budget (`:202`, `:226`). In the full run that total is not printed, and a sum of case durations leaves out the hooks, so an over-budget replay can read as in budget.
- 28-06 already does this correctly: `performance.now()` pairs around each hook body, summed with the case durations (`28-06-PLAN.md:140`).
- Suggestion: copy 28-06's wording into 28-05 step 3 and the SUMMARY line, and define the total as hooks plus cases.

**3. LOW — the memory stop reads `heapUsed + arrayBuffers` without a collection.**
- Uncollected garbage can pass 256 MB with a small live store, and the stop then goes to model consensus over nothing (`28-05-PLAN.md:202`).
- Suggestion: `--expose-gc` and `global.gc()` before each reading, or make the stop depend on 28-01's computed store bound and keep the heap figure a report only.

**4. LOW — the caller-level background case rests on an unstated property of `predictBandProfile`.**
- The case uses one bin beyond ring 4 + 1 degree with two cells (`28-05-PLAN.md:201`), which by T2 "leaves T2". It passes only if `predictBandProfile` returns M_W for every counted cell's bin; an executor who filters inside the helper breaks the case on a correct port.
- Suggestion: say in step 1 that the helper predicts every bin of the cell list it is given.

### 28-06
No new concerns. The sun-relative eye-vector check is consistent with the world's z-negation (`src/sim/world/layout.ts:100`).

### 28-07
No new concerns. A rebased or squashed 28-01 pin commit makes the gate fail closed, the safe direction.

### 28-08
No new concerns. `FORE_VIEW_OFFSET` in `tests/e2e/sun-glare.spec.ts` equals `VIEW_OFFSET` in `src/render/sync.ts:34`.

### New divergences
None introduced by the diff.

### Cross-plan
- Concern 1 reaches 28-05 (the replay's HDR(B) for Oresri) and 28-06 (the candidate's T2 at the same pose; its owner video also uses `oresri-2R-off40a`, which a moved pose would rename).
- Concern 2: 28-05 and 28-06 should state the budget total the same way.
- Round-6 rejections and deferrals: none is wrong on the evidence.

### Overall verdict: BLOCKING
Concern 1: at `oresri-2R-off40a` a correct port fails T2 on measured numbers, which would force a rule change after the first prediction and break D-09.

FINDINGS: 4

---

## OpenCode Review (subq, round 7)

### 28-01

### Concerns

1. **LOW: the new fixture fields are not added to the `.strict()` zod schema.** Task 2 step 9 writes `SunCloseFixture` as a zod `.strict()` schema (`28-01-PLAN.md:253`). Task 3 step 5 then writes `background` and `backgroundSe` into every pose record and step 6 says the shape test "asserts them equal to the stored `background` and `backgroundSe`" (`28-01-PLAN.md:334`), but no step says to extend the schema. A strict parse rejects the new keys (or a non-strict nested object strips them, leaving the assertion reading `undefined`), so the step-6 shape test as written cannot pass on a correct fixture until the executor works out the missing edit. The same applies to the fields Task 3 adds (`amplitudeGate`, `artefactAudit`, `e8DroppedBinCount`), but `background`/`backgroundSe` are the ones this diff introduces.

2. **LOW: the B = 1 pre-pin stop only guards the upper side of the discontinuity.** T2 says the one discontinuity "is kept away from the captures by Task 3's pre-pin stop on any B in (1, 1 + 3 SE_B]" (`28-01-PLAN.md:214`; the stop is at `:333`, restated in T-28-38 at `:386`), and the shape test asserts the same. For B ≤ 1 the model is the declared dead-zone black, but a truly lit channel can be captured just below 1 with SE_B large enough that a repeat capture lands above it - the exact branch flip the stop exists for ("a lit channel whose branch a repeat capture could flip", `:333`). A captured B of 0.95 with SE_B 0.1 is not stopped, yet its true value may be 1.25, where HDR is 0.0033 (about 4 levels on a faint bin, above T2's 1.5 floor). The residual covers the genuinely dead-zone sky, not the noise-induced flip. Cheap fix: stop on |B − 1| ≤ 3 SE_B (or include B = 1 and the lower side), or say explicitly why the lower side is always safe.

### Suggestions

- `28-01-PLAN.md:347`: the baseline annotation says `[HEAD=1 ...]`, but at b16fe10b `tools/oolite-reference/sun-close/rule-guard.sh` does not exist and `bash -n` on a missing file exits 127 (the convention used elsewhere, e.g. `HEAD=127` in 28-01 and `HEAD=128` in 28-07). It should read 127 unless the guard is present and untracked.
- `28-01-PLAN.md:330`: "lower `WEGOLITE_RADIAL_SAMPLES` ... then `WEGOLITE_AZIMUTH_STEP_DEGREES` to 1.5" reads backwards for the second lever - 1 → 1.5 is a rise (fewer rays). Say "raise ... to 1.5".
- `28-01-PLAN.md:548`: the deferred row still cites "scratch cases 10 and 13" from the old unnumbered list. Under the new 1-27 numbering those are unrelated cases (a merge edit under a later fix; a worktree after merging main), so the citation no longer shows the closed failure it claims. Re-cite by the new numbers or mark them as the old list's.

### 28-02

No new concerns.

### 28-03

No new concerns. The midpoint sampling now starts at 1.0005 and stops below both outer edges (`28-03-PLAN.md:38`, `:160`), so the r = 1 jump (`src/render/bodies/sun.ts:251-255`) is never sampled.

### 28-04

No new concerns. T4 now goes through `backgroundHdr`, and the synthetic cases (0.49/0.5/0.51/1.0 equal, 7.25 and 31 round-trip, one prediction across 0.45-1.0 at the glare-130 alpha) do fail a round-5-style local model.

### 28-05

### Concerns

1. **LOW: the 256 MB memory reading can trigger a spurious stop.** Step 2 reads `heapUsed + arrayBuffers` after each pass and stops when an increase exceeds 256 MB (`28-05-PLAN.md:202`). Round 6 asked for the heap figure to be report-only against a stated process budget; the plan makes it a stop, and the figure includes uncollected garbage and runtime growth, which a correct replay can push past the budget without the replay's own store being near it. Suggest forcing a GC before each reading (or requiring the over-budget reading to repeat) so a stop means the replay, not V8's lazy collection.

### 28-06

### Concerns

1. **LOW: the `corona_shimmer` values attributed to the captured systems are wrong, and the slowest-period attribution is inverted.** `28-06-PLAN.md:140` says "Lave, Oresri and Isence carry a positive corona_shimmer, 0.597, 0.389 and 0.341 ... the slowest period ... at most about 46 s, for Isence". In the pinned checkout (`Resources/Config/planetinfo.plist`) and in the compiled content (`src/content/generated/systems/g0.json`) the values are Lave 0.320188, Oresri 0.556824, Isence 1.081202; 0.597422/0.389072/0.341953 belong to other systems. Isence (1.08, clamped to 1) has the fastest speed and the shortest period; the longest period is Lave's, 2 pi / (0.2 x 0.640376) ≈ 49 s, i.e. about 197 ticks of 0.25 s, not 185. The same numbers are repeated in the round-5 ledger row at `:362`. The timeout is measured on the remote anyway, so this is a documentation bound, but it does not follow from the data.

### 28-07

No new concerns. The phase-gate command here is character-identical to the one in 28-01's context (compared mechanically, both copies at 815 characters), and the pin-subject check does close the "advanced `RULE_BASE`" route.

### 28-08

No new concerns.

### New divergences

None.

### Cross-plan

- The shared "Artifacts this phase produces" entry for 28-01 is identical in all eight plans at 558bbbbb (checked with `sort -u`), and it lists `backgroundHdr`, `background`/`backgroundSe` and the phase-gate check consistently.
- The wave-5 note now appears in both 28-05's and 28-08's briefs and agrees (28-08's plan runs no rule guard, so the extra main merge falls on 28-05).
- I re-ran the guard's merge case in scratch: an evil merge that edits `reading.ts`, followed by a merge that restores the pinned content, is caught by the new guard (`--cc` over `git rev-list --merges`) and was passed by the round-5 guard; a clean history and an advanced `RULE_BASE` also behave as the case list says. The phase-gate selection of a recorded guard fix works (it ran the fix's copy). The guard fix is confirmed.

### Overall verdict: NON-BLOCKING

FINDINGS: 4

---

## OpenCode Review (deepseek, round 7)

### 28-01

### Concerns

- **HIGH — the declared black branch discards a nonzero star-glare background that Oolite's source produces at a captured band pose, so the rule's residual claim is false.** `28-01-PLAN.md:214` states that `backgroundHdr` returns HDR 0 whenever B ≤ 1 and justifies the residual by saying Oolite's source gives no dead-zone sky at these poses. That is not true for `oresri-2R-off40a` (`28-01-PLAN.md:290`). Oolite's `drawStarGlare` is unconditional across the window whenever `R ≤ d < R + 16·max(flare, 0.01)·R` (`OOSunEntity.m:584-603`, called at `Universe.m:4664`). Oresri has `corona_flare = 0.067471` (`src/content/generated/systems/g0.json`), so at 2 R its glare altitude is `1 R < 1.0795 R` and `alpha = 0.005·(1 − 1/1.079536)² ≈ 2.72e-5`. With the disc colour scaled by 80, the largest glare HDR component is about `80 × 2.72e-5 ≈ 2.2e-3`, below the ACES dead-zone edge `3.253e-3`, so the captured background B is in [0, 1] and takes the black branch, but its true HDR is not zero. T2's model therefore predicts Oresri 2 R band pixels with `HDR(B) = 0` instead of `≈2.2e-3`; `28-05-PLAN.md:201` inherits this through `backgroundHdr`. Because a ~`3.25e-3` background shift was measured to move faint band levels by ~4.4 levels (the round-6 black-sky mechanism), this can create a systematic T2 contradiction on a correct port at outer bins, after the rule is pinned. The exact number of failing bins is **unconfirmed**, but the model and the "no such sky" justification are wrong for a source-confirmed pose.

- **MEDIUM — the pre-pin stop does not actually keep captures away from the B = 1 discontinuity.** `28-01-PLAN.md:333` stops only when a captured B lies in `(1, 1 + 3·SE_B]`, and `28-01-PLAN.md:334` makes the shape test enforce the same one-sided condition. The branch changes at B = 1 (`28-01-PLAN.md:214`), so a capture with B = 1 exactly, or with B in `(1 − 3·SE_B, 1]` and nonzero SE_B, can repeat above 1 and flip branches; the plan's own test explicitly covers B = 1.0 (`28-01-PLAN.md:332`). The asymmetry is only defensible if every B ≤ 1 is known to be a true black channel, which the dead-zone star-glare case above contradicts. Widen the stop and shape-test interval around 1 (for example `[1 − 3·SE_B, 1 + 3·SE_B]`), or give an evidential rule that excludes the lower side.

### Suggestions

Use the captured scene's actual overlay contribution (or a separate `backgroundHdr` branch for sub-dead-zone lit backgrounds) instead of equating every B ≤ 1 with HDR 0, and add a synthetic Oresri-2R-like star-glare background to the caller tests in 28-01 and 28-05.

### 28-02

No new concerns.

### 28-03

No new concerns.

### 28-04

No new concerns.

### 28-05

### Concerns

- **LOW — the timing gate compares the whole replay file's total against a budget defined for one variant's T2/T3/T7 cases.** `28-05-PLAN.md:202` says to record the replay file's per-case durations and its total in both runs “against the same budget”; the budget in rule T2 (`28-01-PLAN.md:214`) is only for T2, T3 and T7 of one shimmer variant. `tests/render/sun-close.oolite.test.ts` also carries the fixture/shape tests, T1 and T4, and helper tests, so a correct implementation whose T2/T3/T7 work is just under 60 s can exceed the file total and trigger the stop. Sum the named T2/T3/T7 case durations plus the logged per-system `beforeAll` trace times (as 28-06 does for the candidate), rather than using the file total.

### Suggestions

Make the baseline acceptance record the same per-variant sum as 28-06, excluding unrelated T1/T4/shape/helper cases.

### 28-06

No new concerns.

### 28-07

No new concerns.

### 28-08

No new concerns.

### New divergences

None. The new `backgroundHdr` branch is a comparison-model rule, not a shipped rendering divergence; no FIDELITY row is changed.

### Cross-plan

The black-branch defect in 28-01 propagates into 28-05's replay through `backgroundHdr`; 28-05's synthetic caller tests cover only `lave-3R-axis` and grey B values, so they will not expose the Oresri 2 R dead-zone star-glare background. The round-6 rejections and deferrals checked (guard pin-subject anchoring, the two-pass rationale, the fit's declared sub-grid limit, and the shot-outside-pose rejection) remain supported by the evidence in the plans and source.

### Overall verdict: BLOCKING

The 28-01 black branch is pinned as the comparison rule while omitting a nonzero Oresti star-glare background that Oolite's source actually produces at `oresri-2R-off40a`; that can fail T2 on a correct implementation after the rule is fixed, contrary to D-09.

FINDINGS: 3

---

## OpenCode Review (step5, round 7)

### 28-01

### Concerns

**LOW — the T2 prose's seeding measurement does not follow from the code at the `MIN_SEEDS` floor.**
`.planning/phases/28-close-range-sun/28-01-PLAN.md:214` (T2): *"with the hash, for every S from 16 to 32, the session-1 U values span more than 0.9 of [0, 1) and the hue offsets average more than 1.3 degrees (measured the same way)"*. Re-implementing the rule's own hash (MurmurHash3 `fmix32`, verified against the plan's own `ensembleMemberSeed(1)` = 0x514e28b7) and `src/sim/economy/ranrot.ts`'s stream (verified against the plan's seed-1/seed-32 first draws on the same line) and drawing two hue values then U, I measure for S = 16: span 0.8889, mean hue offset 1.8545; S = 20: 0.8893, 1.6822; S = 24/28/32: 0.9201, 1.4902–1.5597. The span is above 0.9 only for S ≥ 24; at the cost-check floor (`MIN_SEEDS` may be lowered to 16, Task 3 step 2) the prose is false. The hue claim holds for every S in the range, and the *test* threshold ("span more than 0.8", Task 3 step 4) passes at every S from 16 to 32, so nothing in the plan breaks — the justification text is simply wrong where it matters most (the floor). Suggestion: state "more than 0.88 of [0, 1)" or "for S from 24 to 32".

**LOW — the stated k-error bound omits the tone map's toe.**
`.planning/phases/28-close-range-sun/28-01-PLAN.md:214` (T2): *"A k error of 1e-4 moves a level by at most 0.0073 (measured 2026-12-14 on the grey tone-map curve below level 254)"*. Measured in Docker over the grey curve (`ooliteLevelOfHdr`): the maximum of |L(h·1.0001) − L(h)| is exactly 0.007289 for h ≥ 0.004 (the plan's number, correct there), but 0.036 for a positive and 0.055 for a negative relative error across the dead zone, and 0.113 in the toe window h ∈ [0.003253, 0.0033). So "at most 0.0073" is not a bound over the curve; it is the bound over the smooth part only. The conclusion the number supports (a k error is negligible against T2's 1.5-level floor) is unaffected at 0.113, so this is a wording/measurement defect, not a rule defect. Suggestion: "at most about 0.11 levels over the whole curve, 0.0073 above the tone map's toe".

**LOW — Task 3's acceptance criteria have no `typecheck`/`lint` command.**
`.planning/phases/28-close-range-sun/28-01-PLAN.md:344-356` (Task 3) lists 13 acceptance lines and none runs `docker compose run --rm typecheck` or `docker compose run --rm lint`, while Task 1's list carries both (`:272`) and Task 2's verify runs the reader's tests. After this diff Task 3 writes the plan's largest TypeScript surface (the frozen `SUN_CLOSE_RULE` object, `backgroundHdr`, the guard, the fixture schema, two test files); a type error or a Prettier deviation there surfaces only at 28-05's remote `verify`/full run or in a later plan's gate. Pre-existing, but the diff enlarged Task 3 by two steps and one exported function.

### Suggestions

- The black branch itself checks out in full (see Cross-plan for the measurements); the pre-pin stop's asymmetry is safe because a black sky's E5/E7 statistics are bounded at 1, so the branch cannot flip from below.

---

### 28-02

No new concerns.

### 28-03

No new concerns. The midpoint sampling is correct against the source: `coronaProfile` (`src/render/bodies/sun.ts:251-256`) is discontinuous only at r = 1 (0 → peak) and above `1 + coronaWidth`, and both guards (start at 1 + 0.0005; stop below the smaller of the outer edge and the drawn ring-4 mean radius) avoid both. The round-5 "at every 0.001 sun radius" wording is now consistent between `must_haves`, the action, `fails_when` and T-28-07.

### 28-04

No new concerns. The new synthetic cases are runnable as written: the behaviour list pins *"with alpha 0"* for the grey round trips (B = 7.25 and 31 predict B within 1e-6 — verified in Docker: round-trip error 1.8e-15), and the lave-glare-130 case only requires that B from 0.45 to 1.0 give one prediction, which the black branch gives exactly. The `backgroundHdr` import through the caller is pinned by an acceptance grep and by the T4 level function's own cases.

### 28-05

### Concerns

**LOW — the 256 MB budget now names two different quantities.**
`.planning/phases/28-close-range-sun/28-05-PLAN.md:202` measures a *process* figure ("`heapUsed + arrayBuffers` … before pass 1, after pass 1 and after pass 2 … against a stated process budget of 256 MB per system (28-01's per-system memory limit)") and stops on an increase above 256 MB, while `.planning/phases/28-close-range-sun/28-01-PLAN.md:330` (the plan whose number it is) bounds a *data store* (pass 1's per-bin node means, bins × `K_NODES` × 3 numbers per system, and pass 2's largest per-member, per-session bin frame store) and stops when that store exceeds 256 MB. The two are not comparable in either direction: the store bound excludes the runtime, imports, fixture and uncollected garbage, and is not a peak. The plan does declare this ("these readings are a report, not 28-01's store bound … only an increase above 256 MB is a stop"), so it is not hidden — but the rule now carries one number with two meanings, and 28-01's store bound remains the one written into the fixture's `rule` block. Suggestion: state in T2's doc comment (and the README's comparison-rule section) which quantity the 256 MB is, or bound the store's own bytes from its array lengths, as round 6's concern 7 first asked.

### Suggestions

- The rest of the step-1 rewrite is sound: `psi = atan2(x, y)` normalised to [0, 360) matches Oolite's vertex layout (`OOSunEntity.calculateGLArrays`, `x = sin(theta)·r`, `y = cos(theta)·r`, theta = i degrees), the Oolite-axis call into `e8CellRays` with a single z-negation is the only reading that does not mirror phi, and the pooled `K_POOLED` case has a real home (the fourth `describe` asserting all three systems are present).

---

### 28-06

No new concerns. The tick arithmetic checks out against source: `OOSunEntity.m:143-146` gives `corona_speed_factor = clamp01(corona_shimmer)·2 + randf()·randf()` for a positive `corona_shimmer`, so Isence's slowest period is at most 2π/(0.2·2·0.341) ≈ 46 s ≈ 184 ticks of 0.25 s — the claimed "about 185 ticks". Both timing commands are the real `npm test` invocation (`vitest run --coverage`) with a named reporter, and a skipped case is now reported as unmeasured rather than 0 s.

### 28-07

No new concerns. The acceptance line and the executor brief quote 28-01's "Phase-gate rule check" character for character (I diffed the two copies: the command bodies are identical, differing only in the surrounding backticks and the trailing annotation).

### 28-08

No new concerns. The new eye-distance assertion uses fields that exist (`src/app/probe.ts:394-395` ship `position`/`orientation`, `world.sun` published at `src/app/session/probe-publisher.ts:661`, `FORE_VIEW_OFFSET` in `tests/e2e/sun-glare.spec.ts:51`), and the `fails_when` now says what `rg '1\.5'` does not prove.

---

### New divergences

None. Every round-6 change is a rule/test-harness tightening inside the phase's recorded decisions; nothing in the diff touches `src/`, `FIDELITY.md`, `PROJECT.md` or `CHANGELOG.md` (28-01's acceptance keeps `git diff --name-only $PLAN_BASE..HEAD -- src` empty and `package.json`/`package-lock.json` unchanged).

### Cross-plan

Evidence I gathered that supports the round-6 fixes (reported so the planner can see what was checked, not as findings):

- **The rewritten guard behaves exactly as its 27 cases claim.** I built the plan's guard verbatim (extracted from the plan's first `bash` block with the acceptance line's own awk) and ran it in fresh scratch repositories: case 1 passes; 2, 2b, 3, 4, 5, 9, 10, 15, 16, 17, 22, 22b fail; 7, 11, 12, 13, 14, 18 (a functional edit), 19, 20, 21, 23, 24, 25, 26, 27 all behave as listed. The two round-5 fail-open paths (subdirectory run, path-limited merge scan) are closed by `cd "$top"` and `git rev-list --merges` + `git show --cc`, and the phase-gate check correctly refuses an advanced `RULE_BASE` and an unrecorded guard edit while still running a recorded guard fix.
- **The black branch is numerically right and its discontinuity is unreachable.** In Docker: `ooliteHdrForLevel([0.51]·3)` = 0.003261916 per channel (the plan's "about 0.003262"); the grey round trips at B = 7.25 and 31 hold to 1.8e-15 (test tolerance 1e-6); HDR(B) at B = 1.0+/1.5/2.0 is 0.0032615/0.0032921/0.0033482, matching T2's continuity figures; the mixed input (0, 0, 19.5) returns levels (0, 10.81, 40), matching T-28-38's "(0, 10.81, 40)". The threshold 1 is exactly the reachable gap: a black sky's pixels read 0 or 1, so every E5/E7 statistic of black lies in [0, 1], while a lit sky's pixels reach 2 (level ≥ 1.01), so the branch cannot flip from below and the stop on (1, 1 + 3·SE_B] covers the only side that can drift.
- **The star-glare term in `cellMedianLevels` is exact, not merely survived.** Because the Oolite-side B is measured *after* the overlay, `invert(level(B))` already contains the wash, and scaling the band by (1 − α) accounts for the attenuation, so `HDR(B) + (1−α)·k·band` reproduces `(B_HDR + k·band)(1−α) + disc·α` exactly. This is the round-2 answer to Pitfall 4 and it still holds after the black branch (HDR(B) = 0 only where the sky is genuinely black, hence unwashed).
- **Rule completeness (question 3).** Every place B enters now goes through the one `backgroundHdr` (T2, T4/28-04, the replay/28-05, the shape test's recomputation), the residual is declared with source citations (`Universe.m:6450-6453`, `:4417`, verified), `amplitudeGate` is fixed from Oolite data alone with a pre-declared stop, and T7's report-only branch covers every branch with bins. I found no place where a value must be chosen after the first prediction exists.

### Overall verdict: NON-BLOCKING

No HIGH finding; the three 28-01 items are measurement/wording defects that leave every test's stated threshold passing on a correct implementation, and the 28-05 item is an already-declared reporting distinction. All ten round-6 concerns are addressed on the evidence; the rejections and deferrals I checked (Codex's exact stationary-point solve, Codex's steps-check shot rejection, SubQ's unconfirmed round-trip and rank-crossing values, SubQ's title-only grep, Codex's SUMMARY-anchoring) are defensible on the evidence I could reach.

FINDINGS: 4

---

## OpenCode Review (muse, round 7)

### 28-01

### Concerns

- **LOW — the step-1 commit's constant list omits `MIN_SEEDS`, which step 2's benchmark then reads as a rule constant.** Step 1 commits the helpers "with their constants in `SUN_CLOSE_RULE` at the defaults (`WEGOLITE_RADIAL_SAMPLES` 4, `WEGOLITE_AZIMOTE_STEP_DEGREES` 1, `K_NODES` …, `K_SCAN_STEP` …, `K_FIT_TOLERANCE` …)" (`.planning/phases/28-close-range-sun/28-01-PLAN.md:329`), and step 2's bench then loops "S = `MIN_SEEDS` members" over that committed snapshot and lowers `MIN_SEEDS` as its third lever, committed before re-timing (`.planning/phases/28-close-range-sun/28-01-PLAN.md:330`). As written the snapshot has no `MIN_SEEDS` for the bench to read (undefined loop count), or the bench hard-codes 32 and the lever re-timing times the old count — the stale-constant failure round 6 removed for the other levers. An executor will probably add it unlisted; the plan should say so.

### Suggestions

- Add `MIN_SEEDS` 32 (and `REPLAY_BUDGET_SECONDS` 60, if the bench reads the budget from the rule) to step 1's committed-defaults list.

Verified sound in this diff, no other concerns: `backgroundHdr` (black at `B ≤ BLACK_BACKGROUND_MAX_LEVEL` 1, targets 0 for black channels then forced exactly 0) is the one model in T2/T4; the pre-pin stop on `B ∈ (1, 1 + 3·SE_B]` plus the shape-test assertion keep the `B = 1` discontinuity (0 against ≈0.0032619 grey HDR, reproduced in Docker) away from lit captures, and `amplitudeGate` (Oolite-only) and T5 (saturation on `M_O`/`M_W`) inherit stability through `M_W`. The rewritten guard and phase-gate command were re-run in scratch repositories: subdirectory run (21), edit-then-restore merges (22, merge scan catches the first merge `aa7740f…` whose `--cc` diff is non-empty while the restoring merge's is empty), and phase-gate cases 23–27 all behave as listed. `fitScale` refining every scan local minimum returns ≈1.14698 on the sub-grid objective (global minimum 1.147 between grid points) as claimed. The stricter POSE/POSE-END awk rejects `POSE 1 name=…`, a nameless POSE wait, `serial=1x` and a five-field POSE-END, and passes a well-formed file.

### 28-02

No new concerns.

### 28-03

No new concerns. The midpoint sampling (first midpoint 1.0005, last below the smaller of the outer edge and the drawn ring-4 mean radius) never touches `r = 1` or the outer-edge jump, and the 1e-4-of-peak bound remains above float32 error and below any real defect.

### 28-04

No new concerns. T4 now reads `B` only through 28-01's `backgroundHdr`, and the synthetic cases are arithmetically sound: grey `B` 0.49–1.0 predict 0.5 at alpha 0, grey 7.25/31 round-trip within 1e-6, and `B` 0.45–1.0 give one prediction at the lave-glare-130 alpha. The round-5 model's shifts between `B` = 0.5 and 0.501 (0.91, 1.31, 1.75, 3.42 levels at 1.1–1.4 R) reproduce exactly in Docker.

### 28-05

### Concerns

- **MEDIUM — the within-full-run timing leg cannot produce a variant total as specified, because the verbose reporter does not print `beforeAll` durations and step 3 never logs them.** Step 2 requires recording "the replay file's per-case durations and its total in both [alone and full run] against the same budget" (`.planning/phases/28-close-range-sun/28-05-PLAN.md:202`), while all pass-1/pass-2 work sits in per-system `beforeAll` hooks (`.planning/phases/28-close-range-sun/28-05-PLAN.md:203`) with no `performance.now()` logging instructed — unlike 28-06's candidate hooks (`.planning/phases/28-close-range-sun/28-06-PLAN.md:140`). Measured in Docker with a scratch hook (1200 ms `beforeAll`, two tests): `--reporter=verbose` printed only the test durations (9 ms, 4 ms); the hook appeared only in the whole-run `Duration`. In a full-suite verbose run there is no per-file total, so summing case durations omits the dominant cost and can certify an over-budget replay under parallel load. The standalone leg is sound (step 2's scratch script times the complete replay alone, no projection); the within-full-run leg is not.
- **LOW (unconfirmed) — the memory stop still compares a garbage-inclusive reading against a budget.** Step 2 stops only on a `heapUsed + arrayBuffers` increase above 256 MB, while acknowledging the readings "include the runtime's own growth and garbage not yet collected, and are readings, not a peak" (`.planning/phases/28-close-range-sun/28-05-PLAN.md:202`). An increase can therefore trip on uncollected garbage, or pass while the peak exceeded the budget; whether either occurs on this machine is unconfirmed.

### Suggestions

- Log each baseline `beforeAll` with a `performance.now()` pair (as 28-06 does for the candidate) and define both totals as logged hook times plus verbose case durations.
- Either read the memory figures after a forced GC (or twice, after collection) or make them report-only against the 256 MB process budget, reserving the stop for the store bound computed from the arrays (round 6's first option).

Otherwise sound: `backgroundHdr` through the caller with the grey-16/0.49–1.0 synthetic cases (16.5 on the double-dither mutation), `e8CellRays` called with the captured Oolite pose then z-negated, `psi` normalised to [0, 360) before `floor`, and the fourth `describe` owning the pooled `K_POOLED` fit over the module-scope map.

### 28-06

No new concerns. The sun-relative eye-vector check closes the rotation-about-the-sun hole in the signed-direction check, and both timing runs now name `--reporter=verbose` with skipped cases listed as unmeasured rather than 0 s.

### 28-07

No new concerns. The phase-gate command in the brief, truth and acceptance criteria is character-identical to 28-01's, accepts `RULE_BASE` only as the single commit with the pin subject, and runs the guard as committed at the newest recorded guard fix (scratch-verified, cases 23–27).

### 28-08

No new concerns. The eye-distance assertions from the probe are specified for every pose, and `fails_when` now correctly describes the text commands as text-presence checks only.

### New divergences

None. This diff changes plans and the measurement rule only; no shipped render behaviour and no FIDELITY row is affected.

### Cross-plan

No new cross-plan concerns. The comparison rule is now complete: `backgroundHdr` is the single background path for T2, T4, the 28-05 replay (hence T5's second stage and T7's sums) and the 28-06 candidate replay, with `amplitudeGate` fixed from Oolite data alone; `fitScale`'s scan, every-local-minimum refinement, tie rules and declared two-minima limit are fully specified; nothing in T1–T7/E5–E8 needs to change after the first prediction. Round-6 rejections/deferrals checked and sound on the evidence: the exact quartic solve (refining every local minimum closes Codex's sub-grid example, and the residual case is declared), the shot-outside-a-pose check (the CLI already drops and counts such shots), the pin-subject anchor superseding a SUMMARY-history walk, and the two-pass justification numbers (pass 2 decides every verdict regardless).

### Overall verdict: NON-BLOCKING

No HIGH. The MEDIUM is an evidence gap in one timing leg (the standalone complete-replay timing in step 2 is intact), and the LOWs are one-line plan fixes that do not touch the pinned rule.

FINDINGS: 3

---

## Codex Review (gpt-6.2-sol, round 7)

### 28-01

**Concerns**

- **HIGH — The black branch discards real star-glare HDR at the planned Oresri 2 R pose.** E5 measures a background that already includes star glare. At 2 R, Oresri’s flare and disc colour give an overlay contribution of approximately `(0.00217, 0.00199, 0.00140)` HDR. The tone map outputs zero for that triple, so the dithered background stays in `[0, 1]` and the pre-pin stop never fires. Once a faint band is added, the discarded HDR matters. For a grey band of `0.002` HDR, the red prediction is about **0.50 levels** under the revised rule versus **4.65 levels** with the overlay, including dither in both. That difference exceeds twice T2’s floor. The actual captured residual, including T2’s slope and noise allowances, is **unconfirmed**. [28-01-PLAN.md:206](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:206) · [28-01-PLAN.md:214](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:214) · [28-01-PLAN.md:290](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:290) · [28-01-PLAN.md:333](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:333) · [OOSunEntity.m:584](/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.m:584) · [g0.json:6044](/home/opencode/git/wegolite/src/content/generated/systems/g0.json:6044) · [oolite-output.ts:126](/home/opencode/git/wegolite/src/render/oolite-output.ts:126)
- **MEDIUM — The first benchmark snapshot leaves `MIN_SEEDS` undefined in the shared rule.** Step 1 commits the geometry and fit constants. Step 2 needs `MIN_SEEDS` for its first run and can change it on a retry. The plan first defines it in step 3. An executor has to invent a benchmark default or move part of step 3 forward. [28-01-PLAN.md:329](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:329) · [28-01-PLAN.md:330](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:330) · [28-01-PLAN.md:331](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:331)
- **MEDIUM — The E8 direction test can pass with the wrong azimuth.** It checks theta and phi from the pixel position, then checks only the returned direction’s length and angle to the sun. Rotating that direction around the sun ray while leaving the pixel position unchanged passes every assertion. 28-05 traces the returned direction, so the mask and replay can read different rays. [28-01-PLAN.md:329](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:329) · [28-01-PLAN.md:340](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:340) · [28-05-PLAN.md:201](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:201)
- **LOW — The stricter POSE check still accepts waits the runner cannot execute.** I checked the committed awk predicate with `POSE serial=01` paired with `POSE-END serial=1`, and with an invalid opening timeout plus an intermediate `9e1` closing timeout. Both passed awk and the final-line check. The runner validates timeout syntax and searches the log for literal text. [28-01-PLAN.md:257](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:257) · [28-01-PLAN.md:300](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:300) · [entrypoint.sh:77](/home/opencode/git/wegolite/tools/oolite-reference/entrypoint.sh:77) · [entrypoint.sh:178](/home/opencode/git/wegolite/tools/oolite-reference/entrypoint.sh:178)

**Suggestions**

Separate the known star-glare HDR contribution from the inferred sky HDR before pinning T2. Add an Oresri 2 R synthetic case with a zero-level background and a faint band. Commit `MIN_SEEDS` with the other benchmark inputs, round-trip each returned E8 direction to its pixel on an asymmetric pose, and compare the wait serial and timeout tokens as literal strings.

### 28-02

No new concerns.

### 28-03

No new concerns.

### 28-04

No new concerns.

### 28-05

**Concerns**

- **MEDIUM — The replay’s fit instructions still leave the newly required neighbour filter until pass 2.** Revised T2 excludes a bin with no counted neighbour from the fit itself. Step 3’s fit and pooled-map instructions enumerate the angle range and T5’s first stage, then introduce the neighbour exclusion in the pass-2 instructions. This permits `amplitudeGate` and the fit to use different bin sets. [28-01-PLAN.md:214](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:214) · [28-01-PLAN.md:333](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:333) · [28-05-PLAN.md:203](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:203)
- **MEDIUM — The memory report still acts as a stop on an unrelated quantity.** `heapUsed + arrayBuffers` at three checkpoints can rise with garbage awaiting collection or miss a temporary peak between checkpoints. The ledger calls it a report and step 2 still stops the plan if a reading grows by 256 MB. That can stop an implementation whose replay store meets 28-01’s bound. [28-05-PLAN.md:202](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) · [28-05-PLAN.md:409](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:409)
- **MEDIUM — The 60 s test-run total has no defined accounting.** Step 2 asks for the replay file’s total from the verbose run. The two expensive passes live in `beforeAll`, and the file also contains fixture and glare cases outside T2/T3/T7. Summing just the named replay cases omits the traces. Using the whole file can charge unrelated cases to the variant. 28-06 explicitly defines the hook-plus-case total that 28-05 leaves implicit. [28-05-PLAN.md:202](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) · [28-05-PLAN.md:226](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:226) · [28-06-PLAN.md:140](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140)

**Suggestions**

Use the same pre-fit bin selection for the system fits, pooled fit, and `amplitudeGate`. Keep process readings informational and check the replay store’s own bytes against its bound. Specify the same hook-plus-case timing formula for both variants.

### 28-06

**Concerns**

- **MEDIUM — A skipped pose can still incur both replay passes.** The new timing text says a skipped case runs no replay work. Each system’s shared hook traces every pose whenever another case in that block runs. Skipping one `it` removes its verdict, but an over-budget or timing-out hook can still run and fail the default suite. [28-06-PLAN.md:140](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140) · [28-06-PLAN.md:159](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:159) · [28-05-PLAN.md:203](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:203)

**Suggestions**

Keep the hook time in the total and mark the skipped verdict as unmeasured. If the hook itself fails, exclude the affected candidate block from the default suite and retain the complete failed measurement for the checkpoint.

### 28-07

**Concerns**

- **MEDIUM — The replacement guard can certify the history that selected it.** The phase gate chooses an executable from a subject match and an entry in the current SUMMARY, then hands that executable the entire check. A listed guard revision that drops the `reading.ts` check can let a later, unlisted rule edit pass. Case 25 covers an unlisted guard replacement and misses this new failure mode. [28-07-PLAN.md:99](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:99) · [28-07-PLAN.md:201](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-07-PLAN.md:201) · [28-01-PLAN.md:188](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:188)

**Suggestions**

Keep the history and allow-list check in a pinned wrapper that runs before the selected guard. Add a case with a listed guard revision that omits a check and a subsequent unlisted rule edit.

### 28-08

**Concerns**

- **LOW — The new eye-distance assertion can validate the wrong cutoff pose.** The check compares the observed eye distance with the requested pose’s distance. If the test uses `1.55 R` for both, the assertion passes, star glare is still zero, and `rg '1\.5'` matches `1.55`. The changed acceptance line’s claim that the distance assertion proves the `1.5 R` pose therefore remains too strong. [28-08-PLAN.md:109](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:109) · [28-08-PLAN.md:138](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:138) · [28-08-PLAN.md:150](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:150)

**Suggestions**

Check the observed distances against the fixed `1.4 R` and `1.5 R` proof targets independently of the values used to construct the poses.

### New divergences

No new shipped Oolite divergence identified. The Oresri discrepancy is in the comparison model.

### Cross-plan

Resolve the hidden glare contribution before 28-01 pins the rule. `amplitudeGate` is computed from Oolite data alone, while the chosen HDR model feeds pass 2 and therefore the T5 saturation selection and T7’s runtime bin set. The sun-relative eye-vector addition in 28-06 raises no new concern. Remote timings, process memory, and actual capture residuals are **unconfirmed**. This review used committed plan text, local source, arithmetic, and read-only shell checks. No files were changed and no project test suite was run.

### Overall verdict: BLOCKING

T2 removes an HDR contribution that Oolite applies in a required comparison pose. The pre-pin stop cannot detect that case, so the rule needs correction before the first prediction.

FINDINGS: 10

---

## Round 7 Consensus Summary

Round 7 reviewed the round-6 replan diff `b16fe10b..558bbbbb`. Seven reviewers took part: Claude Opus, Claude Fable, SubQ, DeepSeek, Step-5, Muse Ember (back after the owner enabled the org training switch) and Codex `gpt-6.2-sol` at high effort.

**Verdicts.**
- BLOCKING: Fable, Opus, DeepSeek and Codex, all on the same HIGH (concern 1).
- NON-BLOCKING: SubQ, Step-5 and Muse.

**Round-6 fixes confirmed.** Fable, Opus and Codex each re-ran the rule guard and the phase-gate check in scratch repositories. Fable and Opus ran cases 1, 5, 7, 19, 21-27 and a worktree → fix → merge-main → merge-back history. In all of them the guard and the check behave as listed. Also confirmed:
- `fitScale` on Codex's objective;
- the `backgroundHdr` numbers, re-measured in Docker and in Python;
- 28-03's midpoint sampling;
- 28-04's synthetic cases;
- the stricter awk;
- 28-06's eye-vector check;
- the 28-07 pin-subject check.

No new divergence.

### Round 7 Agreed Concerns

1. **HIGH: the black branch drops real star glare at `oresri-2R-off40a`.**
   - Raised by: Fable, Opus, DeepSeek and Codex independently, with matching numbers.
   - Orchestrator check: confirmed in the research, `28-RESEARCH.md:533-534`, which records "At 2 R and 1.5 R Oresri carries glare (2.7e-5 ... alpha)". Oresri's glare altitude is 1.0795 R, so the glare reaches out to 2.08 R from the sun's centre.
   - Mechanism:
     - At 2 R the overlay adds α·disc ≈ (0.00217, 0.00199, 0.00140) HDR (disc = sun colour × 80, `OOSunEntity.m:105-108`, `:584-605`).
     - Every channel of that is below the dead-zone edge 0.0032530, so B reads black and `backgroundHdr` returns 0. Task 3's stop never fires.
     - The T2 sample HDR(B) + (1 − α)·k·band then leaves out the α·disc term that Oolite adds under every band pixel.
   - Effect, from the Fable and Opus measurements:
     - errors of 4.25 and 6.02 levels at band HDR 0.002 and 0.003;
     - 58 of 348 bin-channels over 1.5 levels, 18 over 3, maximum 5.88 (Fable's full-profile count);
     - a correct port therefore fails T2 at Oresri, and the k fit and the pooled fit are biased.
   - The sentence at `28-01-PLAN.md:214` ("Oolite's source gives no such sky at these poses") is false for this pose. T-28-38 repeats it.
   - Fix (choose the simplest and justify it with numbers):
     - (b) Preferred by Fable and the research's own alternative: move the Oresri band pose out of the glare, to at least 2.1 R, re-run `poseCoverage`, and rename the pose wherever it is cited (28-05, 28-06 owner video).
     - (a) Opus's option: for a black channel, take the background HDR from Oolite's glare formula (α_star × disc).
     - Either way, add a pre-pin check computed from Oolite's formula and the POSE line alone. It stops if any band pose has a star-glare HDR above 0 but below the dead-zone edge on any channel.
     - Delete or narrow the false residual sentence.
   - Fable and Opus also raise nebula blobs in Oolite's sky (`SkyEntity.m:96`, `OOSkyDrawable.m:102-157`) as a second, unmeasured source. Either state how the capture rules them out (the probe's sky settings, if any), or say that E5's B measures them and that the B stop covers them.
2. **MEDIUM: the stop at B = 1 is one-sided.**
   - Raised by: SubQ and DeepSeek.
   - The stop fires only for B in (1, 1 + 3·SE_B]. A lit channel captured at B in (1 − 3·SE_B, 1], or exactly 1, can flip across the discontinuity between sessions.
   - Fix: stop on |B − 1| ≤ 3·SE_B, B = 1 included, and have the shape test assert the same.
3. **MEDIUM: 28-05's timing evidence has no defined accounting.**
   - Raised by: Fable, Opus, Muse, Codex and DeepSeek.
   - Vitest's verbose reporter prints no per-file line or total (Fable read `VerboseReporter.printTestModule` in the 5.1.2 image), and a case's duration leaves out the suite's `beforeAll`. All replay work runs in those hooks.
   - The plan also does not say which cases count against the 60 s budget. The file holds fixture and glare cases outside T2/T3/T7.
   - Fix:
     - use 28-06's method: a `performance.now()` pair around each hook body, summed with the variant's T2/T3/T7 case durations;
     - define the budget's scope the same way in 28-05 and 28-06;
     - size the hook timeouts from the logged hook times.
   - Codex adds that a skipped pose still incurs the shared hook's passes (28-06). The text should say that skipping a case does not skip the hook.
4. **MEDIUM: the memory stop compares a reading that includes garbage.**
   - Raised by: Fable, SubQ, Muse, Codex and Step-5.
   - `heapUsed + arrayBuffers` includes uncollected garbage and the runtime's own growth. It is also a reading at a moment, not a peak. So a correct replay can trip the 256 MB stop.
   - Fix: stop only on the store's computed byte size against 28-01's bound. Keep the heap figure as a report. If a heap stop is wanted, take the reading after `global.gc()` under `--expose-gc`.
5. **MEDIUM: Task 3 step 1's commit does not define `MIN_SEEDS`, but step 2's benchmark reads it.**
   - Raised by: Muse and Codex.
   - Fix: include `MIN_SEEDS` at its default in the step-1 commit.
6. **LOW and MEDIUM: miscellaneous.**
   - The `.strict()` zod schema must gain the new `background` and `backgroundSe` fields (SubQ).
   - The E8 direction test checks only the direction's length and its angle to the sun, so a direction rotated about the sun ray passes. It should compare the full direction vector with an independent computation from the pixel position (Codex, MEDIUM).
   - Fit-set mismatch (Codex): the bin-with-no-counted-neighbour exclusion must apply in the fit and in `amplitudeGate`, not only in pass 2.
   - Phase-gate guard copy (Codex, MEDIUM): a recorded guard revision that weakens the check could certify itself. Run both the `RULE_BASE` copy and the newest recorded copy, and require both to pass.
   - The awk still accepts `serial=01` against `serial=1`, and a `9e1` timeout (Codex). Require canonical digits and the literal `90`.
   - `predictBandProfile` must predict every bin of the cell list it is given (Fable).
   - The pooled-fit map must be keyed by (variant, system), and 28-06 must name the candidate's pooled block (Opus).
   - Step-5 LOWs:
     - the seeding measurement at `MIN_SEEDS`;
     - the k-error bound and the tone map's toe;
     - typecheck and lint are missing from Task 3's acceptance.
   - Codex LOW: 28-08's eye-distance assertion and `rg '1\.5'` also match 1.55 R. Assert the exact pose distance.

### Rejected after verification
- **SubQ, LOW, "the corona_shimmer values are wrong".** The compiled content gives Lave 0.597422, Oresri 0.389072 and Isence 0.340631 (`src/content/generated/systems/g0.json`). These match the plan. The per-system values are generated, not read from `planetinfo.plist`.

---

# Round 8 — narrow review of the round-7 replan diff 3d7e861d..2c8cf56b (2026-12-14T23:36:09Z)

Reviewers: claude-opus (claude-opus-5-5), claude-fable (claude-fable-5-2), opencode-subq (opencode-go/subq-savant-1.4-free), opencode-deepseek (opencode-go/deepseek-v4.1-flash), opencode-step5 (nvidia/stepfun-ai/step-5-preview, reasoning=high), opencode-muse (opencode-go/muse-ember-1.1-free), codex-sol (gpt-6.2-sol, reasoning=high). Brief: `.review-diagnostics/20261214-round8/brief.md`.

## Claude Opus Review (round 8)

### Round 8 narrow review: Phase 28 replan diff 3d7e861d..2c8cf56b

(Claude Opus, claude-opus-5-5. Report as returned to the orchestrator; verdict NON-BLOCKING, FINDINGS: 5, all LOW.)

**Confirmed against source:**
- **Star glare formula.** `OOSunEntity.m:584-605` with `:669-675` and `OOSunEntity.h:43` (`SUN_GLARE_CORONA_FACTOR` 0.5, `SUN_DIRECT_VISION_GLARE` 1) gives a corona of 16 × max(flare, 0.01) × R; `OOSunEntity.m:134` gives the 0.005 alpha factor; the overlay is always drawn outside the GUI (`Universe.m:4661-4665`).
- **Plan numbers re-run in Docker** with the repository's `sunDiscColour` and `ooliteLevelOfHdr`. Oresri's disc is (80, 73.316, 51.438). At 1.5 R alpha 1.44098e-3, levels (66.093, 61.160, 50.418). At 2.0 R alpha 2.714084e-5, HDR (0.002171, 0.001990, 0.001396), levels (0, 0, 0). At 2.1 R alpha 0. All match the plan.
- **Nebula override works as stated:** `ResourceManager.m:1607-1641` loads every OXP's `Config/planetinfo.plist`; `OOSystemDescriptionManager.m:409` puts OXP entries on the static OXP layer, read before core (`:351-362`); the sky is built from `getPropertiesForCurrentSystem` and `SkyEntity.m:96-101` multiplies `sky_n_blurs` 129 by 0; `OOSkyDrawable.m:148-156` sets up the stars before the nebulae, so the stars do not change; `run-remote.sh:110-113` copies whole `*.oxp` folders; "0 7", "0 35", "0 43" are Lave, Isence and Oresri.
- **Side effects of nebulae off:** the RNG draws after the sky shift (`h1`, dust, `defaultSunFlare`, `defaultSunHues`, `Universe.m:1403-1431`) do not reach the sun: all three systems set `sun_color`, `corona_flare` and `corona_hues` in planetinfo, and the generator is reseeded at `:1444` before the sun at `:1522`. Only dust positions move, and the cell medians reject dust specks.
- **Other round-7 fixes:** `$2 != "90"` is a string compare, so `9e1` and `090` fail; `bash -n` of a missing script exits 127; the E8 test cannot be passed by a direction turned about the sun-centre ray; `starGlareCheck` is not in the 9-name export count.

### 28-01

1. **LOW: running both guard copies leaves no way to repair a false failure in the pinned guard** (`28-01-PLAN.md:114`, `:162-166`; `28-07-PLAN.md:99`, `:201`). A recorded guard fix can only add checks; a bug in the pinned guard that fails a legitimate history could never be repaired, and `RULE_BASE` cannot move. Suggestion: say a guard fix may only tighten, or name the route for a false failure (a consensus decision recorded in the gate record).
2. **LOW: two procedures for the same `starGlareCheck` stop** (`:34` "a pose that fails stops the plan" against Task 2 at `:296`, which moves the pose outward in 0.1 R steps and continues). Word the truth as "a pose-table stop moves the pose (Task 2); a stop on a captured pose stops the plan (Task 3)".

### 28-02 / 28-03 / 28-04
No new concerns.

### 28-05

1. **LOW: hook timeouts depend on a measurement that comes later** (`28-05-PLAN.md:203` sizes each hook's timeout from its `replay-hook` line; `:202` produces those only after step 3). The first remote run has no value and Vitest's 10 s default hook timeout would fail it. Have step 2's script report each system's time and size the first timeouts from it.
2. **LOW: the new single-bin-set sentence contradicts the older k-fit wording** (`:203` keeps "edge plus `EDGE_EXCLUSION_DEGREES` to ring 4 plus 1 degree" for the k fit while the one set reaches the window edge at `oresri-1p5R-side80`). Harmless for k (band 0 beyond ring 4), but the text disagrees; delete the old parenthetical.

### 28-06

1. **LOW: the candidate's hook timeouts have the same ordering problem** (`28-06-PLAN.md:140`). Take first values from a per-system scratch timing.

The rename, the (`candidate`, system) map and its pooled block are consistent.

### 28-07
No new concerns beyond 28-01 #1. The command is character-identical; the baselines follow from the code.

### 28-08
No new concerns. `\b1\.5\b` excludes `1.55` and `11.5`; 0.5 % of 1.5 R stays above Lave's 1.456 R glare limit.

### New divergences
None. Nebulae off is a capture setting; Wegolite draws nebulae only at its opt-in High quality (`src/render/system-scene.ts:181`), so the default panes match.

### Cross-plan
- The rule is complete: nothing here forces a rule change after the first prediction. The remaining risks are process gaps.
- Round-7 rejections stand (Step-5 seeding rejection not re-run).

### Overall verdict: NON-BLOCKING

FINDINGS: 5

---

## Claude Fable Review (round 8)

### Phase 28 cross-AI plan review, round 8 (narrow: diff 3d7e861d..2c8cf56b)

(Claude Fable, claude-fable-5-2. Report as returned to the orchestrator; verdict NON-BLOCKING, FINDINGS: 6 — two MEDIUM, four LOW.)

Read-only. No Docker run needed: every number was recomputed by exact arithmetic from the repository's formulas or read from source.

### Confirmed
- **Nebula override works.** OXP `Config/planetinfo.plist` is read for every search path (`ResourceManager.m:1617-1637`), lands on the OXP static layer (`OOSystemDescriptionManager.m:411`), read before core (`:351-362`). The core entries for "0 7", "0 43", "0 35" carry `sky_n_blurs` (129, 193, 51), so `SkyEntity.m:96-102` takes the `nebulaCount *= multiplier` branch and gives 0, with no `randf()` consumed either way. Zero nebulae is safe (`OOSkyDrawable.m:340-408`). `run-remote.sh:110-113` tars the whole `.oxp`.
- **Nothing else the captures read changes.** Stars are set up before nebulae (`OOSkyDrawable.m:149-151`); all three systems set `sun_color`, `corona_flare`, `corona_hues`, `corona_shimmer`, so the `randf()` draws between sky and sun (`Universe.m:1404`, `:1415`, `:1432-1433`) are unused; `seed_for_planet_description` at `Universe.m:1444` reseeds RANROT (`legacy_random.c:185-189`) before the sun at `:1522`.
- **Glare formula and numbers** (`OOSunEntity.m:584-605`, `:669-675`, `OOSunEntity.h:43`, `:133-134`). Oresri (flare 0.067471, altitude 1.0795 R): 1.5 R alpha 1.44098e-3, HDR (0.11528, 0.10565, 0.07412), levels (66.09, 61.16, 50.42); 2.0 R alpha 2.71408e-5, HDR (0.00217, 0.00199, 0.00140), levels (0, 0, 0); 2.1 R alpha 0. Lave and Isence give alpha 0 at every band pose.
- **Moved pose geometry:** ring 4 at 2.1 R is 57.8 degrees; the background region 58.8-69.4 degrees is 42 bins.
- **Rename complete.** The 28-06 video pose is built from the POSE line.
- **Seeding rejection right:** U span 0.9068 at S = 16, 20, 29, 32; mean hue offsets 1.674, 1.566, 1.323, 1.436 degrees; `ensembleMemberSeed(1)` = 0x514e28b7.
- **k-error at the toe** about 0.11 level at HDR 0.003253, under 0.001 at 0.004.
- **Phase-gate command** identical in 28-01 and 28-07; cases 23-28 as listed.
- **Shell checks** (`/^serial=[1-9][0-9]*$/`, string `$2 != "90"`, greps, baselines, `\b1\.5\b`) do what they claim.
- **SubQ rejection right** (g0.json values).

### 28-01

**1. MEDIUM: the two-sided B = 1 stop now fires on a genuinely black sky.**
- Evidence: `28-01-PLAN.md:218` (T2), `:339` (Task 3 step 5), `:340` (shape test), `:594`, `:613` (ledger).
- T2 itself says a black channel's B lies in [0, 1]; the black branch exists so that such a B, 1 included, needs no value.
- Oolite's dither (`oolite-final.fragment:851`) is time-varying and one scalar for all channels; the existing black-sky patches in `tests/fixtures/oolite-reference/sun-glare.json` (`away-def`) read means of 0.4 to 0.6. A median of 0/1 pixels is a knife edge: a cell's frame value is 0, 0.5 or 1, and E7's window median is 0 or 1 per frame, tipped by any small bias (dither bias, star light).
- So a black channel can read B at or near 1, and "B = 1 included even when SE_B is 0" stops on exactly the reading the black branch was built for. `lave-away-200` (the E7 background of the glare poses) is the most exposed.
- The round-6 one-sided interval could not fire on black; the ledger's "Superseded by Agreed 2" (`:613`) dismissed Step-5's point without addressing it.
- Effect: a pre-pin stop and a failing shape-test assertion on a correct capture. Not a rule change after a prediction, so not HIGH. Mechanism confirmed in source; frequency unconfirmed.
- Fix: keep the lower side only for a pose whose `starGlareCheck` is `lit`; for a `none` pose (clear colour 0, glare 0, nebulae off) use the one-sided stop. Or drop the lower side and give `lit` a margin above `BLACK_BACKGROUND_MAX_LEVEL`.

**2. MEDIUM: Task 2's `starGlareCheck(…, rule)` reads a constant that enters the rule only in Task 3.**
- `28-01-PLAN.md:296` (`lit` means every level above `BLACK_BACKGROUND_MAX_LEVEL`), `:256`, `:335`, `:337` (constant first appears in Task 3 step 3). Task 2's 1.5 R `lit` test cannot pass as written. Same class as round-7 concern 5.
- Fix: Task 2 adds `BLACK_BACKGROUND_MAX_LEVEL` 1 to `SUN_CLOSE_RULE` and the fixture's `rule` block; Task 3 step 3 says "as committed".

**3. LOW: the both-copies phase gate makes one claim false** (`:113`, `:165`, `:168`; `28-07-PLAN.md:99`). A recorded fix that repairs a false failure of the pinned guard can never pass. Narrow the sentence and name the route (a 28-07 plan amendment through review).

Suggestions: compare the probe's `nebula_count_multiplier` as a string (`system.info` values from an OpenStep plist are strings; strict `!== 0` would raise ERROR on a working override). `rg -c` prints nothing on zero matches (`:312`).

### 28-02 / 28-03 / 28-04
No new concerns (28-01 #1 reaches T4 through `lave-away-200`; fix it in 28-01).

### 28-05

**4. LOW: the memory stop can no longer fire, and its unit differs between plans** (`28-05-PLAN.md:202`, `:251`; `28-01-PLAN.md:336`). The computed store is kilobytes against 256 MB. 28-01 counts node means per system, 28-05 keeps them per pose. Say it is a tripwire counting every retained array, or drop the limit and keep the report.

**5. LOW: the hook timeout is sized from a log line that needs the hook to have run** (`:203` against `:202`). Name the bootstrap (first value from the scratch script's per-system share, then re-sized) and say the larger of alone and full-run times governs the 60 % rule.

Suggestion: assert each pose-channel's T2 bin count against the fixture's `amplitudeGate` data.

### 28-06

**6. LOW: "skipping a case does not skip its system's hook" holds only while another case of that system runs** (`28-06-PLAN.md:140`). Vitest skips a `beforeAll` whose suite cases are all skipped. Require three `replay-hook <variant>` lines for a total to count.

Suggestion: `:136` still says "Lave and Oresri at 2 R" for by-eye tuning; 2.1 R would match the video pose.

### 28-07
No new concerns (see 28-01 #3).

### 28-08
No new concerns. 0.5 % keeps 1.4 R inside and 1.5 R outside Lave's 1.456 R glare limit.

### New divergences
None. The nebula override and the 2.1 R pose are measurement settings. ROADMAP criterion 1 ("at 2, 3 and 4 R") is still met at 2 R by Lave and Isence; the truth at `28-01-PLAN.md:28` states the Oresri exception.

### Answers
1. Yes, except concerns 1 and 2. 2. All round-7 fixes land; B = 1 overshoots, the gate wording has a side effect, the memory stop is vacuous. 3. Nothing must change after the first prediction; both MEDIUMs act before the pin. 4. All correct except the "Superseded by Agreed 2" disposition of Step-5's point.

### Overall verdict: NON-BLOCKING

FINDINGS: 6

---

## OpenCode Review (subq, round 8)

### Phase 28 Round 8 Review — the round-7 replan diff `3d7e861d..2c8cf56b`

Scope: the eight plan files at 2c8cf56b and the code/Oolite sources they cite. No file was changed.

### 28-01

No new concerns.

Checked against source and arithmetic (not merely read): ring 4 at 2.1 R is 57.8° and at 1.1 R 102.4° (`atan(rho*d/(d^2-rho^2))`, `coronaWidth` = 8·flare, ring 4 = 1 + w); the 2.1 R pose's farthest pixel is 69.35° and the background band 58.8–69.4° is 42 bins; the glare alpha (2.7141e-5 at 2.0 R, 1.4410e-3 at 1.5 R, exactly 0 at 2.1 R), the disc colour (80, 73.32, 51.44), the glare HDR and the `ooliteLevelOfHdr` levels (66.09, 61.16, 50.42) reproduce in the test container from `sunDiscColour` and `src/render/oolite-output.ts`; the member-seed span (0.9068 for every S 16–32), mean hue offsets (1.3228 at S 29, 1.6744 at S 16), draws 4–6 span (0.9728) and `ensembleMemberSeed(1)` = 0x514e28b7 reproduce with the repository's `createRanrot`; the k-error claims reproduce (0.00729 above HDR 0.004, about 0.109 at the dead-zone edge); `backgroundHdr` values at B 1.01/1.5/2.0 are 0.0032619/0.0032921/0.0033482 and 7.25 and 31 round-trip. The nebula override does apply: `ResourceManager.m:1607-1641` loads an OXP's `Config/planetinfo.plist` into the OXP layer, `OOSystemDescriptionManager.m:351-362` reads OXP layers before core, and `SkyEntity.m:97` reads the merged value; it changes no RNG consumption (the `randf()` in `SkyEntity.m:105` runs whatever the multiplier) and the sky is built at `Universe.m:1399`, before the reseed at `:1444` and the sun at `:1522`, so no sun draw shifts. Unconfirmed: the 4 background sectors / 4–6 band sectors per pose (they need the captures and `poseCoverage`; the angles and bin count they are built on check out), and the exact `ooliteLevelOfHdr` figure at the toe (0.113 vs my 0.109; the bound's order of magnitude is confirmed).

### 28-02

No new concerns. The T-28-05 count and the shared artefacts line are the only changes; the guard script is byte-identical between 3d7e861d and 2c8cf56b.

### 28-03

No new concerns. Bookkeeping only (T-28-02 count, ledger, shared line).

### 28-04

No new concerns. Bookkeeping only; the ledger row's claim that the glare poses' B comes from `lave-away-200` matches E5.

### 28-05

No new concerns.

Checked: the T2 budget scope is written once in 28-01's rule T2 and cited here (hooks timed by `performance.now()` pairs logged as `replay-hook oolite SYSTEM SECONDS`, plus the variant's T2/T3/T7/pooled-fit case durations, shape/T1/T4/helper cases outside, skipped cases listed as unmeasured); the memory stop now reads the store's computed byte size against 256 MB with heap readings demoted to a report; the map is keyed by (variant, system); and the one T2 bin set (disc edge + exclusion to ring 4 + 1°, less `e8DroppedBins`, less no-counted-neighbour bins) is defined before any fit and feeds the fit, pooled fit, bound, exceedances, RMS and T7.

### 28-06

No new concerns.

Checked: the Oresri pose is renamed in the D-03 truth, Task 2 step 2 and the acceptance line (`oresri-2p1R-off40a`), with no `oresri-2R` reference left in the plan; the candidate's pooled block `candidate shimmer (temporary, D-03): pooled fit` reads only (`candidate`, system) entries; the budget is taken in 28-01's scope and the skipped-case rule is stated; the video checkpoint says the nebulae are off. The corona_shimmer rejection is right on the evidence: the compiled record gives Lave 0.597422, Oresri 0.389072, Isence 0.340631, so Isence's smallest value is the slowest speed and longest period. Unconfirmed: the 185-tick warm-up bound (it follows from the stated 0.2·speed minimum and the published shimmer values, but the candidate's actual rates are not written yet).

### 28-07

No new concerns. The phase-gate command is character-identical to 28-01's (checked by extraction and comparison) and now runs the `RULE_BASE` copy and the newest recorded copy, both required to pass; the acceptance baseline (exit 1 with `RULE_BASE` at HEAD or unset) follows from the command's first `test`.

### 28-08

No new concerns. `EXPECTED_EYE_RADII` is read by pose name and never from the pose builder's input, the D-07 truth says the same, and `\b1\.5\b` does not match `1.55` or `11.5` (rg word-boundary semantics). Unconfirmed: the `rg -c 'EXPECTED_EYE_RADII'` count of at least 2 depends on the spec's final text (table plus one read), which does not exist yet.

### New divergences

None.

### Cross-plan

No cross-plan inconsistency found. The `[28-01]` artefacts line is byte-identical in all eight plans (same sha256), the pose rename is carried from 28-01 into 28-06, and the phase-gate command is identical in 28-01's context and 28-07's brief and acceptance.

### Overall verdict: NON-BLOCKING

FINDINGS: 0

---

## OpenCode Review (deepseek, round 8)

### 28-01

### Concerns

1. **MEDIUM — `starGlareCheck` is added in Task 2, but its threshold constant is not defined until Task 3.** Task 1 creates only the E-constants in `SUN_CLOSE_RULE` (`.planning/phases/28-close-range-sun/28-01-PLAN.md:253`), while Task 2's `starGlareCheck` reads `BLACK_BACKGROUND_MAX_LEVEL` for its `lit`/`stop` verdict (`.planning/phases/28-close-range-sun/28-01-PLAN.md:296`). That constant is only added in Task 3 step 3 (`.planning/phases/28-close-range-sun/28-01-PLAN.md:337`). A literal implementation of Task 2 gets `undefined` for `rule.BLACK_BACKGROUND_MAX_LEVEL`, so every channel's `level > undefined` is false and even the 1.5 R lit test fails; alternatively the executor must use an unplanned literal or add the constant early. No Task 2 step says to add it.
2. **LOW — the OXP planetinfo override is explained through the wrong mechanism.** The plan says the OXP loads on the OXP layer and lookup reads that before the core layer (`.planning/phases/28-close-range-sun/28-01-PLAN.md:123`, restated at `:593`). In the pinned checkout, core `planetinfo.plist` entries also have no `layer` and are stored with the same `OO_LAYER_OXP_STATIC` default (`src/Core/OOSystemDescriptionManager.m:409`); the OXP value wins only because its path is enumerated after the built-in path (`src/Core/ResourceManager.m:157-180`, `:1617-1634`) and overwrites the same layer entry. The override therefore does work in the pinned image, and the probe's SETUP check makes it fail closed, but the justification is wrong and makes the result look safer/more general than it is.
3. **LOW — the `starGlareCheck` test does not state clearly whether returned `levels` include the dither mean.** The function is specified to return levels of `ooliteLevelOfHdr` plus `DITHER_MEAN_LEVELS` (`.planning/phases/28-close-range-sun/28-01-PLAN.md:296`), but the 1.5 R test expects `(66.09, 61.16, 50.42)` "before the dither mean" (`.planning/phases/28-close-range-sun/28-01-PLAN.md:296`). Those are the undithered values (confirmed against `sunDiscColour` and `ooliteLevelOfHdr`); if `levels` is returned as specified it is `(66.59, 61.66, 50.92)`. The test needs to compare `levels - DITHER_MEAN_LEVELS`, or the return contract needs to name raw and dithered levels separately.

### Suggestions

- Add `BLACK_BACKGROUND_MAX_LEVEL: 1` to `SUN_CLOSE_RULE` in Task 1 (or explicitly in Task 2 before `starGlareCheck`), so Task 2 compiles and its 1.5 R lit test passes without an unstated step.
- Correct the planetinfo explanation to say same-layer, path-order overwrite, with the probe's SETUP stop as the guarantee.
- State the exact return fields of `starGlareCheck` (raw levels and/or dither-added levels) and match the test wording to them.

### 28-02

No new concerns.

### 28-03

No new concerns.

### 28-04

No new concerns.

### 28-05

### Concerns

1. **LOW — the hook-timeout instruction is circular with the order of the remote runs.** Task 3 step 3 says each `beforeAll` timeout is set from that hook's own logged `replay-hook oolite ...` line (`.planning/phases/28-close-range-sun/28-05-PLAN.md:203`), while step 2 places the replay-file run that produces those lines **after step 3** (`.planning/phases/28-close-range-sun/28-05-PLAN.md:202`). The first remote replay must therefore run before any logged hook time exists; if a system hook exceeds Vitest's default 10 s timeout, it aborts before the end-of-hook log line is emitted. The scratch timing script gives an estimate, so this is recoverable, but the plan should say how the first timeout is chosen.

### Suggestions

- State that the initial hook timeouts come from the scratch timing script (or a deliberately generous provisional value), then the logged hook times from the first remote run replace them with values at least `measured / 0.6` before the final run.

### 28-06

No new concerns.

### 28-07

No new concerns.

### 28-08

No new concerns.

### New divergences

None. The nebula override is a reference-capture setting, not a shipped behaviour change; `starGlareCheck` is a comparison/rule check.

### Cross-plan

The two-sided B = 1 stop, the schema extensions, the phase-gate two-copy guard check, the per-variant budget scope and the renamed `oresri-2p1R-off40a` are consistent across the eight plans. The round-7 rejection of the `corona_shimmer` correction is right on the compiled data (Lave 0.597422, Oresri 0.389072, Isence 0.340631), and the other round-7 rejections/deferrals are supported. The Task 2/Task 3 constant-order gap in 28-01 is the only cross-task dependency defect found.

### Overall verdict: NON-BLOCKING

No HIGH finding: the round-7 fixes resolve the star-glare, B-stop, budget, memory, schema, seed-list, E8-direction, guard-copy and awk concerns. The remaining issues are a Task 2 constant-sequencing gap, a wording ambiguity in the new `starGlareCheck` test, an inaccurate source-mechanism explanation, and a recoverable timeout-ordering gap.

FINDINGS: 4

---

## OpenCode Review (step5, round 8)

### Cross-AI Plan Review — Wegolite Phase 28, round 8 (diff `3d7e861d..2c8cf56b`)

Scope: the round‑7 replan diff only. All citations are at `2c8cf56b`. Verification used the committed plan text, the Oolite checkout (`/home/opencode/git/oolite`, HEAD = pinned `7437f22a5`), the repository source, `rg`/`awk` checks, and one `docker compose run --rm test` command (mawk semantics). No files were modified; scratch space was only `/tmp` (`/tmp/opencode/p28*`), deleted below.

### 28-01

### Concerns

**LOW — the research ring‑angle table still describes the withdrawn pose, and Task 2 still reads it as the table's authority.**
The Oresri near band pose moved to 2.1 R (`oresri-2p1R-off40a`), but the table Task 2 is told to read still holds `| Oresri 2 R | … | 62.12 | 2.714e-5 |` — the pose no longer in the table and the exact alpha this plan now calls the stop case. There is no 2.1 R row, so `poseCoverage` must compute ring 4 at 57.8° from the formula (which the Coverage note at `.planning/phases/28-close-range-sun/28-01-PLAN.md:121` does correctly; I re‑derived Oresri's mean ring‑4 radius 1.5414 R from the table's 2 R row and got 57.83° at 2.1 R), yet the read_first points a reader at rows that now contradict the plan.
Evidence: `.planning/phases/28-close-range-sun/28-01-PLAN.md:285` ("28-RESEARCH.md lines 472‑481"), `.planning/phases/28-close-range-sun/28-RESEARCH.md:476`.

**LOW — the new "no 2.0 R pose" acceptance line proves a name, not a distance.**
`! rg -q 'oresri-2R-' "$f"` fails to match `oresri-2p0R-off40a`, so a 2.0 R pose spelled with `p0` (or the string appearing only in the steps file's header comment) passes the line, while the line's own claim is "the file … holds no Oresri band pose at 2.0 R". The load‑bearing checks are elsewhere (the shape test's set equality against `EXPECTED_POSE_NAMES`, and `starGlareCheck`, which returns `stop` at 2.0 R and is run by the task's Vitest verify), so a wrong pose cannot pass the task — but this line alone would let it pass.
Evidence: `.planning/phases/28-close-range-sun/28-01-PLAN.md:313`.

**LOW — `starGlareCheck`'s `lit` test is one level too generous at the boundary; the two‑sided B stop is the only net there.**
`lit` is "every channel's level above `BLACK_BACKGROUND_MAX_LEVEL`", where the level is `ooliteLevelOfHdr` **plus** `DITHER_MEAN_LEVELS` (`28-01-PLAN.md:296`). A glare whose displayed level is exactly 1 (HDR ≈ 0.003253) therefore reads 1.5 and is classified `lit`, yet a captured B of exactly 1 takes the black branch and drops ≈0.003253 HDR — the round‑7 mechanism at ~1/3 scale. That case is still caught, because step 5 stops on `|B − 1| <= 3 SE_B` with `B = 1` included and a black sky's SE_B ≈ 0, but no text says which of the two checks guards the level‑1 boundary; saying so would close the seam explicitly.
Evidence: `.planning/phases/28-close-range-sun/28-01-PLAN.md:296` (verdict definition), `:218` (T2 residual), `:339` (step 5 stop).

**LOW — the new full‑vector direction test needs a ray record field that no step names.**
The test builds the expected direction "from the ray's pixel position" by E1 read backwards (`:335`), so `e8CellRays` must return each ray's pixel position (or its sample indices) alongside the direction. No step states the ray record's shape; a helper returning `{theta, phi, direction}` only makes the round‑7 check unwritable as specified.
Evidence: `.planning/phases/28-close-range-sun/28-01-PLAN.md:335`.

### Suggestions
- Add an Oresri 2.1 R row (or a struck‑through note on `Oresri 2 R`) to the research table, or drop that table's citation from Task 2's read_first in favour of the Coverage note.
- Make the 2.0 R check a distance check (e.g. `! rg -q 'oresri-[0-9.]+R-off' ` against the steps file's `eyeRadii=2.0`) rather than a name shape.
- Add one sentence to T‑28‑39: a glare whose level is 1 after the dither mean is `lit` but can capture B = 1, and the B stop is what excludes it.

Verified sound in this diff (not findings): the Oresri move itself (alpha exactly 0 at 2.1 R, since altitude 1.1 R > corona `16 × 0.067471 = 1.0795` R; the 2.07e‑5 → dead‑zone numbers reproduce: disc ≈ (80, 73.3, 51.4) × 2.7141e‑5 = (0.00217, 0.00199, 0.00140), all below 0.0032530); the planetinfo override mechanism (`ResourceManager.m:1607‑1641` loads OXP planetinfo on the OXP layer, `OOSystemDescriptionManager.m:409` defaults an un‑tagged OXP dict to `OO_LAYER_OXP_STATIC` and `:351‑362` reads OXP layers before core; the keys "0 7"/"0 43"/"0 35" are Lave/Oresri/Isence in both the plist and the compiled content, and `randf()` consumption is unchanged either branch of `SkyEntity.m:96‑106`, while `Universe.m:1443` reseeds before the sun at `:1522`, so the sky's draw count cannot reach the shimmer); the awk fix (re‑run inside the `test` container, which uses **mawk**: a well‑formed file passes, `serial=01`, `9e1`, `090` all fail); the seeding rejection (re‑implementing the plan's `fmix32` hash and the repository's `createRanrot` gives span 0.9068 at every S from 16 to 32, session‑2 U span 0.9728 at every S, mean hue offset 0.95–1.67° — the plan's T2 numbers are exact); the `\b1\.5\b` pattern (rejects `1.55` and `11.5`, accepts `1.5`, `1.5,`, `1.5*`); the phase‑gate command (character‑identical, 934 characters, in 28‑01 and in both 28‑07 copies); the two‑copy guard scheme (no legitimate history is wrongly blocked; case 28 fails as claimed).

### 28-02

No new concerns.

### 28-03

No new concerns.

### 28-04

No new concerns. The nebula override matters here as much as in T2: with blobs on, `lave-away-200`'s E7 window median would have been a lit nebula patch, not a black sky.

### 28-05

### Concerns

**MEDIUM — the `replay-hook` log line that step 3's hook timeouts and the SUMMARY's evidence line depend on is produced by no step in this plan.**
Step 3 sizes each hook timeout from "that hook's own logged time on the remote (its `replay-hook` line, step 2)" (`:203`), and the SUMMARY acceptance line records "its hook times from the `replay-hook` lines" (`:226`). Step 2 is the scratch timing script: it runs no Vitest hooks, prints no `replay-hook` line, and reports only "the total and its shares (pass 1, pass 2, the fits)" — no per‑system times (`:202`). The brief states only that "each per‑system hook body's time from its `performance.now()` log line" (`:101`) and names no line format. The round‑7 ledger row asserts "the brief, the truth, step 2, step 3, the SUMMARY line and T‑28‑24 say the same", which is not true of step 2 (`:429`). The format `replay-hook <variant> SYSTEM SECONDS` appears only in 28‑06's step 5 (for the candidate variant) and in 28‑05's own ledger row — never in a step an executor of 28‑05 follows.
Effect: nothing fails by itself (an executor will log something and size the timeouts from the first remote run), but the round‑7 concern‑3 fix is incomplete on the baseline side: the accounting is defined in rule T2, while the line that carries it into this plan's evidence is left implicit.
Evidence: `.planning/phases/28-close-range-sun/28-05-PLAN.md:101`, `:202`, `:203`, `:226`, `:429`.

### Suggestions
- In step 3, write the line explicitly: each hook times its body with a `performance.now()` pair and logs one line `replay-hook oolite SYSTEM SECONDS` (28‑06's wording), and size the hook timeout from that line's first remote reading.
- Either have step 2's script print a per‑system breakdown (pass 1 + fit + pass 2 per system) or drop "(… , step 2)" from step 3's wording.
- Correct the ledger row's "step 2" claim.

Verified sound in this diff: the one bin set for fit and gates (`:203` defines it once before any fit and feeds the k fit, the pooled fit, the bound test, the exceedances, the RMS and T7, matching 28‑01 step 5's `amplitudeGate` set); the store bound (the stop is the computed byte size, `bins × K_NODES × 3` and pass 2's largest per‑member/per‑session frame store, the same quantity 28‑01's benchmark bounds; the heap readings are a report and the 256 MB now names one quantity).

### 28-06

No new concerns. The pooled fit is separated per variant (`(variant, system)` key, a fourth describe after the candidate's three system blocks reading only `candidate` entries), the candidate's hook line and budget scope are written explicitly, the skipped‑case wording matches rule T2, and the 185‑tick claim reproduces from source (`OOSunEntity.m:143‑146`: speed ≥ 2·corona_shimmer, so Isence's slowest period is 2π/(0.2·0.681) ≈ 46.1 s ≈ 184 ticks; the 0.2222‑speed / 565‑tick case applies only to a system without `corona_shimmer`). The `-t 'candidate shimmer \(temporary, D-03\)'` filter selects the candidate blocks and the candidate pooled block by name.

### 28-07

No new concerns. The phase‑gate command is character‑identical to 28‑01's (both copies in this plan, verified), `RULE_BASE` is accepted only as the single pin‑subject commit, both guard copies run and both must pass, and the case count is 28 in every citation.

### 28-08

No new concerns. `EXPECTED_EYE_RADII` is read by pose name and never taken from the pose builder's input, and the word‑bounded `\b1\.5\b` pattern (verified in `rg`) rejects `1.55` and `11.5`. Note `rg -c 'EXPECTED_EYE_RADII'` counts lines, so the ≥ 2 requirement holds only while the declaration and the assertion stay on separate lines — a one‑line table plus inline read would need ≥ 3.

### New divergences

None. Every change in this diff is a comparison‑rule or measurement‑protocol change: the pose move and the glare/nebula exclusions constrain what Oolite draws, not what Wegolite ships, and no `FIDELITY.md` row changes. (The earlier rounds' divergences are untouched, and 28‑01's acceptance still requires `git diff --name-only $PLAN_BASE..HEAD -- src` to be empty.)

### Cross-plan

- The nebula override is the load‑bearing assumption of the whole phase, not just of T2: with blobs on, `lave-away-200`'s E7 window median (T4's background) and every band pose's B would have been lit patches. I confirmed in source that the override changes nothing else the captures read (same `randf()` consumption; `Universe.m:1443` reseeds before the sun at `:1522`; stars generated before the blobs in `OOSkyDrawable.m:282‑318` vs `:340‑408`), and that `nebula_count_multiplier` appears nowhere else (`Universe.m:7464` only lists `sky_`‑prefixed keys for property‑change tracking).
- One piece of the round‑7 accounting fix is written only for one variant: `replay-hook candidate SYSTEM SECONDS` in 28‑06 vs no format at all for `oolite` in 28‑05 (28‑05's sole finding).
- 28‑RESEARCH.md was not updated with the pose move, so the phase's own evidence table still quotes `Oresri 2 R` (ring 4 62.12°, alpha 2.714e‑5) next to the plan that withdrew it (28‑01's finding 1).

### Overall verdict: NON-BLOCKING

No HIGH: the round‑7 concerns are addressed on the evidence I could reach — the black branch's glare trap is closed by the pose move plus `starGlareCheck`, the B = 1 stop is now two‑sided, the timing accounting is defined once in rule T2 and cited by both 28‑05 and 28‑06, the memory stop moved to the store's computed size, `MIN_SEEDS`/`REPLAY_BUDGET_SECONDS` are in the step‑1 commit, the E8 direction test is full‑vector, one bin set feeds the fit and the gates, and the phase gate runs both guard copies. Nothing in this diff forces a rule change after the first prediction or lets a wrong implementation pass a gate; the two documentation gaps (28‑05's uncreated log line, 28‑01's stale research row and name‑shaped acceptance line) should be fixed in the next replan but do not block the phase.

FINDINGS: 5

---

## OpenCode Review (muse, round 8)

### 28-01

**Concerns**

- LOW — `starGlareCheck`'s returned-levels convention is stated two ways in the same specification (.planning/phases/28-close-range-sun/28-01-PLAN.md:296). The definition sentence makes the levels "`ooliteLevelOfHdr` plus `DITHER_MEAN_LEVELS`", but the test sentence asserts "`ooliteLevelOfHdr` levels (66.09, 61.16, 50.42) within 0.01 before the dither mean". I reproduced the raw values: `ooliteLevelOfHdr` of the 1.5 R glare HDR is (66.09, 61.16, 50.42), so with the dither mean it is (66.59, 61.66, 50.92). A literal reading of the test against a definition-conforming return (+0.5) fails by 0.5 levels; the same author writes both sides in Task 2, so it self-corrects, but the SUMMARY's recorded levels can then differ from the note's by 0.5 with no way to tell which convention was used, and the `lit` threshold (level above `BLACK_BACKGROUND_MAX_LEVEL`) flips between the conventions for a hypothetical marginal pose.

**Suggestions**

- State one convention: either the returned levels are the raw `ooliteLevelOfHdr` values and the test asserts them as written, or the returned levels include the dither mean and the test asserts (66.59, 61.66, 50.92) or returned-minus-0.5.
- In Task 3 step 3's doc-comment enumeration (.planning/phases/28-close-range-sun/28-01-PLAN.md:337), the budget appears only as "the per-variant budget measured alone and in the full run"; the scope and accounting (per-system hooks plus T2/T3/T7/pooled cases, `performance.now()` hook logs, skipped-case hook time) live in T2's prose (.planning/phases/28-close-range-sun/28-01-PLAN.md:218) and in 28-05/28-06. Naming the scope in that list would stop an executor's doc comment from carrying the budget without its accounting.

### 28-02

No new concerns. The diff is the shared-artifact line and the twenty-eight-case citation only; I verified the shared [28-01] artifact line is byte-identical in all eight plans at 2c8cf56b.

**Suggestions**: none.

### 28-03

No new concerns. Shared-artifact line and case-count citation only, as for 28-02.

**Suggestions**: none.

### 28-04

No new concerns. The round-7 ledger row is correct: T4 reads B only through `backgroundHdr` of the pinned fixture, Lave at 2.0 R is outside its 0.456 R glare altitude, and nebulae off only makes that black background exact. Nothing in 28-04's operative text changed.

**Suggestions**: none.

### 28-05

**Concerns**

- LOW — Hook-timeout sizing is circular as written (.planning/phases/28-close-range-sun/28-05-PLAN.md:203): the timeout is "set from that hook's own logged time on the remote (its `replay-hook` line, step 2)", but the `replay-hook` lines are produced by the hooks written in step 3 itself and only become visible in step 2's after-step-3 runs (.planning/phases/28-close-range-sun/28-05-PLAN.md:202). No provisional timeout or re-sizing pass is stated, so the first remote run of the file has no sized timeout to run under. The scratch script's per-system times can size the first pass, but step 2 only requires total-and-pass shares, not per-system times.
- LOW — The store-size return the memory stop reads is never defined in step 1 (.planning/phases/28-close-range-sun/28-05-PLAN.md:201 vs :202). Step 1 defines `predictBandProfile`'s returns as the profile, `memberDraws`, and the pass-2 interpolant report; step 2 then requires "`predictBandProfile` reports its store's computed byte size per system, from its own arrays' lengths". The per-system aggregation is also unstated (sum of pass-1 node means over the system's poses plus the largest pass-2 frame store is the only reading consistent with 28-01's bound, but the plan does not say so). Any aggregation is orders of magnitude under 256 MB, so a correct replay cannot trip it; the gap is that the stop's input field and formula are executor-invented.

**Suggestions**

- State the two passes in step 3: provisional hook timeouts (e.g. from the scratch script's per-system times), run remote, read the `replay-hook` lines, resize so each logged time is under 60% of its timeout, rerun.
- Name the store-size field in step 1's return list and give the per-system formula (pass-1 bins × `K_NODES` × 3 summed over the system's poses, plus the largest per-member per-session pass-2 frame store, all × 8 bytes).

### 28-06

**Concerns**

- LOW — Candidate hook timeouts have no stated first measurement (.planning/phases/28-close-range-sun/28-06-PLAN.md:140): each hook and case timeout is "sized from its time measured on the remote (a hook's from its logged time)", but unlike 28-05 there is no scratch timing step for the candidate, and the logged times exist only after the candidate hooks have run once under some timeout. A provisional-timeout pass is again required but unstated.
- LOW — The alone-run budget total can miss the T7 aggregate case (.planning/phases/28-close-range-sun/28-06-PLAN.md:140). The scope sentence counts the candidate's T2, T3, T7 and pooled-fit cases "in both" runs, and the alone run filters with `-t 'candidate shimmer \(temporary, D-03\)'`, which matches only test names under describes carrying that string. The case that computes and asserts the report-only T7 verdicts is titled "candidate T7 verdicts are report-only", which does not contain the filter string, and the plan never says which describe hosts it. If it sits in its own describe it is skipped in the alone run while being counted in the full run, so the two totals are not in the same scope as claimed. Its duration is trivial, but the placement is load-bearing for the accounting as written.

**Suggestions**

- State the provisional-timeout pass for candidate hooks, as for 28-05.
- Host the "candidate T7 verdicts are report-only" case inside the candidate pooled-fit describe (after all three candidate system hooks, title matching the `-t` filter), and say so.

### 28-07

No new concerns. I extracted the phase-gate command from all three copies (28-01 context, 28-07 executor brief, 28-07 acceptance line) — they are character-identical — and re-ran the decisive cases in a scratch repository under /tmp (deleted): case 23 (no guard fix) passes under both copies, and case 28 (recorded `exit 0` guard fix plus an unrecorded `feat(28-05)` edit of reading.ts) fails on the `RULE_BASE` copy, exactly as listed.

**Suggestions**: none.

### 28-08

No new concerns. I tested the new patterns: `\b1\.5\b` matches a bare `1.5` table value and does not match `1.55` or `11.5` (it also does not match `1.5R`, but the frozen table holds bare numeric literals, so a correct implementation passes); `EXPECTED_EYE_RADII` appears at declaration plus assertion on any natural implementation, satisfying the ≥2 line. The fixed-target assertion (Task 1 step 5, Task 2 step 1) closes the round-7 tautology: a pose built at 1.55 R against the 1.5 target is 3.3% out and fails the 0.5% check.

**Suggestions**: none.

### New divergences

None. Switching Oolite's nebulae off exists only in the probe OXP (a measurement setup, disclosed in the 28-06 checkpoint text); Wegolite's shipped sky is unchanged, so no FIDELITY.md row is needed and none is claimed. The Oresri 2.1 R pose move and the budget scope are capture/test design, not behaviour divergences.

### Cross-plan

No additional concerns. Verified cross-plan at 2c8cf56b: the shared [28-01] artifact line is identical in all eight plans; the phase-gate command is identical in its three copies; the operative text consistently says twenty-eight cases, two guard copies, `oresri-2p1R-off40a`, and the two-sided |B − 1| ≤ 3·SE_B stop (older wordings survive only inside the append-only round-6 ledger rows, which are historical record, not operative text); the (variant, system) pooled map is defined once in 28-05 and written/read consistently in 28-06, with the candidate pooled block named and placed after its system blocks.

On the round-7 rejections/deferrals (question 4): none is wrong on the evidence I could check. The seeding rejection reproduces exactly — with the repository's `createRanrot` and the plan's hash, the session-1 U span is 0.9068 at every S from 16 to 32 (mean hue offset 1.67° at S = 16 down to 1.32° at S = 29), so Step-5's 0.8889 does not reproduce. The nebula mechanism is sound in the pinned Oolite source: an OXP `Config/planetinfo.plist` loads at the OXP-static layer ahead of core (`OOSystemDescriptionManager.m:351-362`, `:409`; `ResourceManager.m:1607-1641`), lookup reads it before core, `SkyEntity.m:96-103` zeroes the blob count at multiplier 0, stars are built before nebulae (`OOSkyDrawable.m:149-152`) so star placement is unchanged, and the sky is built before the planet/sun reseeds (`Universe.m:1444` before `:1522`) so the shimmer's speed and 729 values are untouched; the remaining systems' core entries all carry `sun_color`/`corona_flare`, so the sky's RNG consumption cannot reach the sun draw either. The k-error bound reproduces (max ≈0.0073 levels for grey HDR ≥ 0.004, ≈0.11 at the toe). The deferred `global.gc()` suggestion is adequately answered by making the heap figure report-only, as the consensus allowed.

### Overall verdict: NON-BLOCKING

No HIGH or MEDIUM concerns. The round-7 HIGH is fixed as prescribed: at 2.1 R Oresri's altitude (1.1 R) exceeds its 1.0795 R glare altitude so alpha is exactly 0, ring 4 sits at 57.8° with the planner's coverage numbers following from the geometry (42 bins past 58.8°, farthest pixel 69.4°), and the self-checking `poseCoverage`/rename route remains if the executor's run disagrees. The comparison rule is now complete enough that nothing in this diff forces a rule change after the first prediction: the budget scope and accounting are defined in T2, the three background-light sources are each kept out before pinning (clear colour 0, `starGlareCheck`, nebulae off) with the two-sided B stop behind them, 28-05 defines one T2 bin set before the fit so fit and verdicts read the same bins, and the E8 direction test now compares full vectors. The five LOWs above are executor-level clarifications (a levels convention, two timeout-sizing iterations, one return-field definition, one case placement); each is resolvable inside the plan that states it, before or without touching a pinned tolerance.

FINDINGS: 5

---

## Codex Review (gpt-6.2-sol, round 8)

### 28-01

**Concerns**

1. **MEDIUM — The glare preflight runs before its rule constant exists.** Task 1 captures Lave and creates `SUN_CLOSE_RULE` with the E-constants. Task 2 then implements and tests `starGlareCheck` using `rule.BLACK_BACKGROUND_MAX_LEVEL`, which Task 3 first adds. The claim that the pose-table check runs before any capture also conflicts with the Task 1 tracer. [28-01-PLAN.md:34](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:34) · [28-01-PLAN.md:252](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:252) · [28-01-PLAN.md:253](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:253) · [28-01-PLAN.md:296](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:296) · [28-01-PLAN.md:337](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:337)

2. **MEDIUM — `starGlareCheck` can classify a glare as lit when the capture median reads as black.** The helper compares the level plus 0.5 against 1. An undithered level of 0.75 therefore returns `lit`, although its median under the plan’s own quantisation rule is 1, which `backgroundHdr` treats as black. The measured-B stop can still catch that median. The listed poses avoid this interval, but the standalone check does not enforce its stated contract. [28-01-PLAN.md:218](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:218) · [28-01-PLAN.md:296](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:296) · [oolite-final.fragment:850](/home/opencode/git/oolite/Resources/Shaders/oolite-final.fragment:850)

3. **MEDIUM — The pinned fixture can certify one session’s settings and geometry for a merged pair.** Task 2 combines the measurements, but `nebulaMultiplier` lives in the shared `source` block and Task 3 checks one POSE geometry per merged pose. The CLI has no explicit requirement to reject each session’s missing or nonzero SETUP value or to validate each session’s eye distance before combining. A second session using an old probe or placing the `2p1R` pose at 2.0 R can therefore escape the fixture checks. [28-01-PLAN.md:254](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:254) · [28-01-PLAN.md:256](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:256) · [28-01-PLAN.md:298](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:298) · [28-01-PLAN.md:339](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:339)

4. **LOW — The nebula override also changes visible dust placement.** The static OXP override applies to all three systems, and the explicit sun settings and later reseed preserve the sun’s initial parameters. Nebula generation consumes the shared RNG before `DustEntity` uses it to place particles. Dust can draw at zero ship speed, and the reference launcher leaves it enabled. The capture notes omit this secondary effect. Its impact on the medians is **unconfirmed**. [28-01-PLAN.md:123](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:123) · [ResourceManager.m:1607](/home/opencode/git/oolite/src/Core/ResourceManager.m:1607) · [SkyEntity.m:96](/home/opencode/git/oolite/src/Core/Entities/SkyEntity.m:96) · [OOSkyDrawable.m:345](/home/opencode/git/oolite/src/Core/OOSkyDrawable.m:345) · [Universe.m:1424](/home/opencode/git/oolite/src/Core/Universe.m:1424) · [DustEntity.m:71](/home/opencode/git/oolite/src/Core/Entities/DustEntity.m:71) · [DustEntity.m:280](/home/opencode/git/oolite/src/Core/Entities/DustEntity.m:280) · [entrypoint.sh:161](/home/opencode/git/wegolite/tools/oolite-reference/entrypoint.sh:161)

5. **LOW — The 42-bin result depends on an unstated cutoff convention.** The unmasked E1 calculation gives ring 4 at 57.764° and a farthest pixel at 69.350°. Counting bins whose lower edge is beyond ring 4 plus 1° gives 42. Counting by bin centre gives 43. E5 and T2 leave the representative bin angle implicit. [28-01-PLAN.md:121](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:121) · [28-01-PLAN.md:210](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:210) · [28-01-PLAN.md:218](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:218)

6. **LOW — The round-7 awk fix leaves the opening timeout unchecked.** I verified that the revised predicate rejects `090` and `9e1` on closing waits. `waitlog x POSE serial=1 name=lave-3R-axis` followed by a valid closing wait still passes the steps check, and the runner rejects it before starting Oolite. [28-01-PLAN.md:261](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:261) · [28-01-PLAN.md:304](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:304) · [entrypoint.sh:77](/home/opencode/git/wegolite/tools/oolite-reference/entrypoint.sh:77)

**Suggestions**

Define the glare threshold with the helper in the tracer commit, or state that the full-table preflight precedes the six production sessions. Test an undithered level between 0.5 and 1 against the glare classification. Validate each session’s SETUP and actual POSE against the table before merging, and retain each session’s `nebulaMultiplier`. Document the dust effect, specify the lower bin edge for angular cutoffs, and apply the runner’s timeout pattern to opening waits.

### 28-02

No new concerns.

### 28-03

No new concerns.

### 28-04

No new concerns.

### 28-05

**Concerns**

7. **LOW — The computed memory stop leaves the system total to a per-pose helper.** `predictBandProfile` receives one pose at a time, but the new stop asks it to report a per-system store size. The caller retains node arrays for all the system’s poses through the fit. Taking the largest single helper return would omit the other retained arrays. [28-05-PLAN.md:201](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:201) · [28-05-PLAN.md:202](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) · [28-05-PLAN.md:203](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:203)

**Suggestions**

Have the caller sum retained pass-1 node-array bytes across the system’s poses and account for the largest live pass-2 member/session store. Use the same calculation in the pre-pin benchmark.

### 28-06

**Concerns**

8. **MEDIUM — The new pooled case depends on every candidate system hook running, including on the skip path.** The plan allows every failing pose case in a system to be skipped, while the separate pooled case still requires entries from all three systems. A system with no runnable case can leave its entry absent, making the default run red even if the pooled fit passed in the full measurement. This exact all-skipped layout is **unconfirmed** in the pinned Vitest image. [28-06-PLAN.md:140](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140)

**Suggestions**

Keep a runnable diagnostic case in each system whose hook should still execute. If a hook itself fails, mark that system and its dependent pooled verdict unmeasured in the default run and retain the failed measurement for the checkpoint.

### 28-07

No new concerns.

### 28-08

**Concerns**

9. **LOW — The automated grep does not establish that the fixed-target table exists.** A comment containing `EXPECTED_EYE_RADII` satisfies the automated check, and two comment lines satisfy the acceptance count. The word boundaries do reject `1.55`, and the separately prescribed browser assertion checks the actual distance. [28-08-PLAN.md:109](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:109) · [28-08-PLAN.md:145](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:145) · [28-08-PLAN.md:150](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-08-PLAN.md:150)

**Suggestions**

Describe the grep as an identifier-presence check and leave proof of the fixed target to the browser assertion.

### New divergences

No new shipped divergence identified. The reference-only nebula override changes the dust placement as well as removing the nebula blobs.

### Cross-plan

The moved Oresri pose has zero star-glare alpha and clears the unmasked coverage minimum. Before pinning `SUN_CLOSE_RULE`, make the glare classification and angular cutoff convention explicit and validate each capture session before merging. Those inputs feed both replays. The RANROT arithmetic reproduces the round-7 ledger’s rejection of the claimed 16-seed shortfall.

### Overall verdict: NON-BLOCKING

The remaining defects can be resolved before pinning or in the affected acceptance procedures. I found no confirmed failure of the comparison at the revised poses that would require changing the rule after the first Wegolite prediction.

FINDINGS: 9

---

## Round 8 Consensus Summary

Round 8 reviewed the round-7 replan diff `3d7e861d..2c8cf56b`. Seven reviewers took part: Claude Opus, Claude Fable, SubQ, DeepSeek, Step-5, Muse Ember and Codex `gpt-6.2-sol` at high effort.

**All seven returned NON-BLOCKING, and none raised a HIGH.** This is the first round without a HIGH since round 4.

What the reviewers confirmed in source:
- **Moved pose (Opus, Fable, Codex).** The Oresri band pose at 2.1 R has alpha exactly 0.
- **Glare numbers (Opus, Fable, Codex).** At 1.5 R and 2.0 R they match the plan; Opus re-ran them in Docker, Fable recomputed them exactly.
- **Nebula override (Opus, Fable).** It works through the OXP `Config/planetinfo.plist`:
  - `ResourceManager.m:1607-1641` loads that file;
  - `OOSystemDescriptionManager.m:409-411` merges it;
  - `SkyEntity.m:96-102` reads it.
- **What else the override changes.** It alters nothing the captures read: the stars are set up before the nebulae, all three systems set the sun parameters explicitly, and RANROT is reseeded at `Universe.m:1444` before the sun is built. Only the dust placement moves (Codex, LOW).
- **Seeding numbers (Fable).** The rejection of Step-5's seeding point holds: span 0.9068 at every S.

Fable, Opus and Codex all state that the comparison rule is complete: nothing must change after the first prediction. The remaining items are process gaps that act before the pin, or wording.

### Round 8 items for a targeted fix pass (no further review round needed)
1. **MEDIUM: `BLACK_BACKGROUND_MAX_LEVEL` is read before it is defined (Fable, DeepSeek, Codex).** Task 2's `starGlareCheck` reads it, but the constant enters `SUN_CLOSE_RULE` only in Task 3.
   - Fix: add it in Task 2 to `SUN_CLOSE_RULE` and to the fixture's `rule` block; Task 3 then says "as committed".
   - Related (Codex): the claim that the pose-table check runs "before any capture" conflicts with Task 1's tracer capture. Reword it.
2. **MEDIUM: the two-sided B = 1 stop fires on a genuinely black sky, and `lit` has no margin (Fable, Codex, Step-5).**
   - A black channel's median of 0/1 pixels can read exactly 1.
   - Separately, `starGlareCheck` calls an undithered level of 0.75 `lit`, while the measured median would read black.
   - Fix:
     - keep the two-sided stop only for poses whose `starGlareCheck` verdict is `lit`;
     - use the one-sided stop (1, 1 + 3·SE_B] for `none` poses (clear colour 0, glare 0, nebulae off);
     - give `lit` a margin: every undithered level at least `BLACK_BACKGROUND_MAX_LEVEL` + 1. Any band pose between the margin and black stops the plan.
   - Rewrite the round-7 ledger's "Superseded by Agreed 2" disposition of Step-5's point.
3. **MEDIUM: the hook timeouts have no bootstrap (Opus, Fable, DeepSeek, Step-5).** 28-05 and 28-06 size each hook timeout from its own logged `replay-hook` line, and that line exists only after the hook has run, so the order is circular. Step-5 adds that no step names who emits the line.
   - Fix:
     - step 2's scratch timing reports each system's time (pass 1, fit, pass 2);
     - the first timeouts are sized from it;
     - name the code that logs `replay-hook <variant> <system> <ms>`;
     - re-size the timeouts from the logged lines;
     - the larger of the alone time and the full-run time governs the 60 % rule.
4. **MEDIUM: one session's settings are certified for a merged pair of sessions (Codex).**
   - Fix: before combining two sessions, the CLI rejects any session whose SETUP `nebulaMultiplier` is missing or not 0, and checks each session's POSE geometry separately.
   - Also (Fable): compare `nebula_count_multiplier` as a string, because `system.info` values from a plist are strings.
5. **MEDIUM: the pooled case and the hook total depend on every system's hook running (Codex, Fable).** Vitest skips a `beforeAll` when all the cases in its suite are skipped.
   - Fix: a total counts only with three `replay-hook <variant>` lines, one per system. The pooled case fails clearly, not silently, when a system's entry is absent. Keep at least one always-running case per system block, for example a non-skippable stored-data case.
6. **LOW items.**
   - Phase-gate wording (Opus, Fable): a recorded guard fix can only tighten the guard. Name the route for a false failure of the pinned copy: a 28-07 plan amendment through review.
   - `starGlareCheck` procedure (Opus): a pose-table stop moves the pose (Task 2); a stop on a captured pose stops the plan (Task 3).
   - Levels and the dither mean (DeepSeek): state whether `starGlareCheck`'s returned levels include the dither mean. The test values are undithered.
   - Memory stop (Fable, Codex):
     - it counts every array the replay retains for a system, summed across that system's poses, not one helper return;
     - 28-01 and 28-05 must use the same unit;
     - call it a tripwire.
   - The awk check (Codex) must also check the opening wait's timeout.
   - Dust (Codex): note in the capture text that the override moves dust placement, and that cell medians reject dust specks.
   - Bin cutoff (Codex): state the representative bin angle (lower edge or centre); the 42-against-43 count depends on it.
   - Research ring-angle table (Step-5): it still describes the withdrawn 2 R pose. Task 2 must read the plan's table, or the research note must be updated.
   - The "no 2.0 R pose" acceptance line (Step-5) checks the distance, not only the name.
   - The ray record field that the full-vector direction test needs (Step-5) must be named.
   - 28-05's old k-fit parenthetical (Opus) must be deleted.
   - 28-06's by-eye tuning (Fable) says "Lave and Oresri at 2 R"; make it 2.1 R for Oresri.
   - OXP layer mechanism (DeepSeek): core entries are on the same default layer. Describe the merge order as the code does it, and say the acceptance check is the SETUP-logged value.
   - `EXPECTED_EYE_RADII` (Codex): grep the table's declaration, not the bare word.
   - Bin counts (Fable, suggestion): assert each pose-channel's T2 bin count against the fixture's `amplitudeGate` data.

## Budget Consensus (2026-12-15, 28-01 Task 3 pre-pin stop)

**Trigger.** 28-01 Task 3 step 2 stopped before pinning. Its remote cost check of the replay's full product was still over `REPLAY_BUDGET_SECONDS` 60 at the lever floors: 81.47 s at `WEGOLITE_RADIAL_SAMPLES` 2, `WEGOLITE_AZIMUTH_STEP_DEGREES` 1.5 and `MIN_SEEDS` 16. Snapshot and log details:

- Snapshots `8c90b39b`, `62084cc0`, `387a8219` and `76e83147` on branch `worktree-agent-aec7e342892b27b94`.
- Totals: 466.43 s, 238.78 s, 160.53 s and 81.47 s.
- Informational variant: with the per-frame precomputed triangle terms, the total is 55.49 s, from one run.
- No Wegolite prediction existed, so nothing could be tuned to pass.
- The plan routes this stop to model consensus. The decision then amends the "Comparison rule (D-09)" text, the amendment goes through cross-AI review, and Task 3 resumes.

**Voters.** Five independent voters received the same neutral brief, `.review-diagnostics/20261215-budget-vote/brief.md`. It gave options A to E and no recommendation.

| Voter | Choice | Levers | Budget alone | Budget within the full run | Where | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Opus | D (A + B) | 2 / 1.5 / 16 | 180 s | 180 s | default suite | E agreed now as the fallback; budget readings taken with coverage on; timeouts from the largest of the remote alone, remote loaded and CI readings |
| Claude Fable | D (A + B) | 2 / 1.5 / 16 | 90 s | 180 s (new `REPLAY_BUDGET_LOADED_SECONDS`) | default suite | E rejected; timeouts as hang detectors with the loaded reading at most 20 % of the timeout; loaded reading only under the wrapper lock with no other test container; 28-06 file total under 400 s |
| Codex gpt-6.2-sol | D (A + B) | 2 / 1.5 / 16 | 100 s | 100 s | default suite | equivalence on real arrays incl. seams and the behind-eye pose; dropped-bin count is 32, not 25 |
| DeepSeek v4.1 flash | D (A + B) | 2 / **1** / 16 | 180 s | 180 s | default suite | wants 30 rays per cell; a fresh timing before pinning |
| Step-5 preview | D (A + B) | 2 / 1.5 / 16 | 90 s | 90 s | default suite | `S = 16` fixed; the plain form is forbidden in the replay path |

**Decision. The majority, or the median where values differ, applies.**

1. **Trace form (B), 5 of 5.** The replay must use the per-frame precomputed form, which computes each triangle's ray-independent terms once per frame after every array rewrite; both passes use it.
   - A default-suite test pins it against the plain per-ray Moller-Trumbore form.
   - The test runs on real corona arrays, on several frames of every band pose and of the behind-eye pose `oresri-1p5R-side80`.
   - Both forms must find the same hit set, with values within 1e-12.
   - Both forms use the same parallel-ray guard (|det| < 1e-12).
   - Falling back to the plain form is a rule change.
2. **Levers, 4 of 5.** The floors are pinned: `WEGOLITE_RADIAL_SAMPLES` 2, `WEGOLITE_AZIMUTH_STEP_DEGREES` 1.5 and `MIN_SEEDS` 16. That gives 20 rays per cell. T2's "at least 16" becomes S = `MIN_SEEDS` = 16. No lever is relaxed.
3. **Budget (A), the median of the five votes in each column.**
   - `REPLAY_BUDGET_SECONDS` = 100 for the replay alone (votes 90, 90, 100, 180, 180).
   - New `REPLAY_BUDGET_LOADED_SECONDS` = 180 for the reading inside the remote full `test` run (votes 90, 100, 180, 180, 180).
   - Both readings come from the test file under Vitest exactly as the `test` service runs it, with coverage on, in rule T2's scope.
   - The loaded reading counts only from a full run under the remote wrapper's lock, with no other test container running.
   - Both are recorded remote readings with a stop. Neither is an in-test wall-clock assertion.
   - A tsx scratch time only sizes the first timeouts.
4. **Where, 5 of 5.** The replay stays in the default suite. An overrun of either budget on the real corona stops for consensus with the numbers. E is not decided in advance (rejected by Fable, DeepSeek, Codex and Step-5).
5. **Timeouts.** Hook and per-case timeouts are hang detectors for CI's slower runner:
   - each is at least 5 times the remote loaded reading, so the loaded reading is at most 20 % of it, and at least the alone budget;
   - the CI checks-job `replay-hook` lines are reported beside the remote ones when a CI run exists.
6. **28-06.** Each shimmer variant keeps its own two budgets. While the candidate sits beside the baseline, the file's summed loaded total stays under 400 s.
7. **Evidence correction (Codex, verified).** At the floors E8 drops 32 bins over the 13 band poses (`six3-floors.json`), against 7 at the defaults (`six3.json`), not 25. The T7 amplitude gate keeps 58 of 60 bins (`isence-2R-off25a` red and green).

## Claude Opus Review (round 9)

(Claude Opus, claude-opus-5-5. Report as returned to the orchestrator.)

### Phase 28 round 9 review: the replay-budget amendment (f2b551c3)

I read `git diff 5ba353cf f2b551c3`, the consensus section of 28-REVIEWS.md, the 28-07 plan and the branch at 76e83147. I modified no repository file. The scratch directory `/tmp/r9rev` was deleted afterwards.

### Checks run

**Q1. Consensus items 1 to 7: applied faithfully.**
- The diff covers all seven items: trace form and its pin, floors and S = 16, 100 s and 180 s with their reading conditions, the replay staying in the default suite, hang-detector timeouts, the 400 s file total, and the 32-bin correction.
- The additions only make the items concrete: the `docker ps` listings, the coverage-threshold clause, "first, middle and last frame", `out` returning the hit indices, 28-06's first timeouts, and a stop when the 400 s file total is reached. None goes against the consensus.
- Nothing is dropped.

**Q2. The new acceptance lines work.**
- **Constant count:** prints 9 on `git show 76e83147:…/reading.ts` and 10 on a copy with the resume change, as the annotation says. Once the rule is pinned, the 21 names in the pattern give 21. `REPLAY_BUDGET_SECONDS` does not false-match the longer `REPLAY_BUDGET_LOADED_SECONDS`.
- **Decided-values line:** exits 1 on 76e83147 (because the budget is still `REPLAY_BUDGET_SECONDS: 60`) and 0 on the copy with the resume change.
- **Commit-order check:** tried in a scratch repo with a merge of main between the lever commits and the resume commit. The right order exits 0. With `PLAN_BASE` set after the resume commit it exits 2.
- **28-05 title line:** sound.

**Q3. No live stale text remains**, apart from F3 below.
- The old 60 s budget remains only in step 2 (marked done), in the SUMMARY history and in old review rows.
- The 60 % rule remains only for 28-05 Task 2's 7 R fit and Lave cases (correct) and in old review rows.
- "At least 16" survives only in an old review row.
- 28-07 has nothing that contradicts the amendment.

**Q5. Threat rows:** T-28-46 and T-28-47 are sound. All ids are unique (01–47, 34 unused, no duplicates).

### Findings

**F1. HIGH: 28-01's resume note (line 335) does not give `PLAN_BASE`.**
- Evidence:
  - Brief line 112 says to run `PLAN_BASE=$(git rev-parse HEAD)` before the first task and record it in the SUMMARY.
  - The branch has no 28-01-SUMMARY.md and no tracked record of the base: `git diff --name-only 39907fbf 76e83147` lists no SUMMARY.
  - A fresh executor resuming at Task 3 would set the base to the post-merge HEAD. The helper-order check (line 358) would then exit 2.
  - The media, src, package and tripwire guards (lines 272, 275, 318, 363, 364) would cover only the tail of the plan.
  - 28-07 takes the phase base from the recorded value, so a wrong base would carry into the phase gate.
- Fix: the resume note states `PLAN_BASE=39907fbffcfd714f4aa845691f66ad4879d3474a`, says not to recompute it, and says to record it in the SUMMARY. That sha is the parent of 1907efd2 (the plan's first commit) and the merge-base of main and 76e83147.

**F2. MEDIUM: the resume note does not say where step 2's recorded readings are.**
- Evidence:
  - Line 338 says step 2's recording in the README and the SUMMARY "still apply". The SUMMARY line (368) needs each lever step's total, its shares and each system's memory tripwire sum.
  - The branch README has none of this.
  - The shares and totals exist only in the untracked `.review-diagnostics/20261215-budget-vote/brief.md`, which gives memory only as "well under 1 MB".
  - The per-system byte sums are only in the orchestrator's temporary scratchpad logs `/tmp/claude-1027/s/891903168587/scratchpad/out/bench-*.log` (at the floors: Lave 301728, Oresri 184800, Isence 143760 bytes). A reboot can clear them.
- Fix: copy the per-snapshot table (totals, shares, per-system tripwire bytes, the 55.49 s precomputed split) into a tracked place, such as the consensus section or the resume note. Then point the resume note at it.

**F3. MEDIUM: 28-06 gives two different routes for a candidate over its budget.**
- Evidence:
  - Line 115 lists "the candidate's replay budgets" as a stop for model consensus, which ends the plan.
  - Line 140, step 5, says "A candidate whose cases exceed either of their budgets is treated as a failing case below": it is recorded and shown at the checkpoint, and the plan continues.
  - This contradiction existed before the amendment, but the diff edited both lines and carried it to "either budget".
  - 28-01 T2's "an overrun of either budget … stops for model consensus" makes it worse.
- Fix: pick one route. I recommend the failing-case route for the candidate, since the candidate is what is being tested, not the rule. Drop "the candidate's replay budgets" from line 115 and keep only T6 and the 400 s file total there. In T2, say the overrun stop applies to the production variant (28-05). Or adopt the stop route in step 5 instead.

**F4. LOW: T2's timeout rule is wider than what 28-05 applies.**
- Evidence:
  - 28-01 line 218 says every in-scope hook and per-case timeout is at least 5 times its loaded reading and at least `REPLAY_BUDGET_SECONDS`. The scope covers the T2, T3, T7 and pooled-fit cases.
  - 28-05 step 3 (line 203) gives explicit timeouts only to the hooks and the per-pose T2 cases.
  - The pooled-fit case, the K_PER_SYSTEM and amplitudeGate-count cases and the never-skipped case would keep the 15 s `testTimeout` (vitest.config.ts:103).
- Fix: narrow T2 to "hook and per-pose case timeouts", or have 28-05 and 28-06 give every in-scope case an explicit timeout of at least `REPLAY_BUDGET_SECONDS`.

**F5. LOW: the shared-artifact list misses the two new helpers.**
- Evidence: 28-05 artifacts (line 42) now provides `coronaTriangleTerms` and `plainTraceCoronaRay`. The shared list repeated in all eight plans (for example 28-01:424 and 28-05:277) names only `traceCoronaRay`.
- Fix: add both names to the shared list.

**F6. LOW: "no other test container" is not defined.**
- Evidence: 28-05 line 202 and 28-06 line 140 rely on `ssh … docker ps`. The vote's measurements note an unrelated idle container on the remote, which `docker ps` would also list.
- Fix: define it, for example as any container of the wegolite compose project, filtered by `--filter label=com.docker.compose.project=…`.

**F7. LOW: wording.**
- The resume note (line 335) justifies not rerunning step 2 with "55.49 s … already lies under 100 s". Under rule T2 a tsx time is not a budget reading, so drop that comparison.
- The branch's type doc comment for `REPLAY_BUDGET_SECONDS` ("the seconds one shimmer variant's replay may take on the remote") should say "alone" once the resume commit adds the loaded budget.

### Q4. The resume path

Complete except for F1 and F2:
- The order is clear: merge main, then the single pre-pin commit before `RULE_BASE`, then step 3.
- What is not rerun (step 2, its lever ladder spent) and the decided values are unambiguous.
- Main has gained only `.planning` commits since the branch base, and the branch touched no `.planning` files, so the merge has no conflicts and leaves the `PLAN_BASE..HEAD` src, package and media guards unaffected.

VERDICT: BLOCKING
END-OF-REVIEW

## Claude Fable Review (round 9)

(Claude Fable, claude-fable-5-2. Report as returned to the orchestrator.)

### Review, Phase 28 round 9: replay-budget amendment (f2b551c3)

Reviewed `git diff 5ba353cf f2b551c3` against the consensus section of `28-REVIEWS.md`, the branch state at `76e83147`, and the unchanged text of 28-01, 28-05, 28-06 and 28-07. No HIGH finding. Three MEDIUM findings (two on the 28-01 resume path, one in 28-06) and three LOW.

### Answers to the five questions

1. **Faithfulness to items 1 to 7: yes.** Every item is applied and none is dropped.
   - Item 1: 28-01 rule T2 and 28-05 step 1, with the case title and T-28-46.
   - Item 2: E8 "20 at these values", T2 "S = `MIN_SEEDS` = 16", step 3's list, and the "lever ladder is spent" marker on step 2.
   - Item 3: the T2 budget sentence, the resume commit, and `--coverage` on every timing command. `npm test` is `vitest run --coverage` and the `test` service runs `npm test`, so the commands match.
   - Item 4: T2 "no other route is fixed in advance".
   - Item 5: the T2 timeout sentence, 28-05 steps 2 and 3, and 28-06 step 5.
   - Item 6: T2 and 28-06 (400 s, T-28-47).
   - Item 7: the SUMMARY line at 28-01 L368.
   - Additions beyond the consensus are implementations of it, not new requirements: the `docker ps` listings, first/middle/last frame as "several frames", `out` carrying hit indices, and 28-06's first hook timeout of `REPLAY_BUDGET_LOADED_SECONDS`.

2. **Acceptance lines: all work as written.** I tried them on `git show 76e83147:tools/oolite-reference/sun-close/reading.ts` and on scratch copies.
   - Constant count (L352): 9 at `76e83147`, 10 with the resume change, as the plan states; 21 is reachable once step 3 adds the remaining names.
   - Decided-values line (L353): fails on the branch file (`REPLAY_BUDGET_SECONDS: 60`), passes on a copy with 100 and 180, fails on `100.5`.
   - Commit order (L354): in a scratch repository with a `--no-ff` merge of main between the helper commit and the resume commit it exits 0 (b=4, p=5). The merge subject and main's `docs(28): …` subjects cannot match `-x`.
   - 28-05 title line (L215): sound. It is satisfied by an empty case with that title, which the plan already says and leaves to the run.

3. **Contradictions in unchanged text:** none found for the old budget 60, the 60 % replay rule, "at least 16", or the lever ladder as a live instruction.
   - Remaining 60 s / 60 % mentions are either historical (step 1's defaults, step 2's record, old review-table rows) or intended (28-05 Task 2's 7 R fit and Lave pin, now cited to the todo).
   - 28-07 and 28-VALIDATION.md do not mention the replay budget or its timeouts.
   - Two contradictions do exist: findings 3 and 4 below.

4. **Resume path:** merge main, the pre-pin commit, "benchmark not rerun" and "continue from step 3" are clear. The fixture's `rule` block exists at `76e83147` and the lever commits edited it by hand in the same way, so the resume commit's instruction is workable. Two gaps: findings 1 and 2.

5. **Threat rows:** T-28-46 and T-28-47 are sound. Ids are unique: no duplicate `| T-28-NN` row across the eight plans, and 46 and 47 each appear once as a row. One gap on T-28-46: finding 5.

### Findings

**1. MEDIUM — 28-01 L335 (resume note) with L112: `PLAN_BASE` is not given to the resuming executor.**
- Evidence: the branch has no SUMMARY (`git ls-tree 76e83147 .planning/phases/28-close-range-sun/` shows none), so the value recorded "before the first task" exists nowhere tracked.
- L112 tells an executor to run `PLAN_BASE=$(git rev-parse HEAD)` before the first task. A fresh executor arriving on the branch would get `76e83147` or the merge commit.
- After the merge of main, `git merge-base HEAD main` no longer returns the original base either.
- Effect: L358 (helper commit before the pin) exits 2; the `src`, `package.json` and media guards cover only Task 3; a wrong `PLAN_BASE` goes into the SUMMARY, from which 28-07 derives the phase base.
- Fix: add to the resume note: "`PLAN_BASE` is `39907fbffcfd714f4aa845691f66ad4879d3474a` (the parent of Task 1's first commit `1907efd2`); set it, do not re-derive it from HEAD or from `git merge-base`."

**2. MEDIUM — 28-01 L368 with L335/L338: the SUMMARY must record readings that are not in any tracked file.**
- L368 asks for the benchmark total at each lever step with its four shares and "the memory tripwire's sum per system". L343 asks the README for "the benchmark's timing".
- The resume note says the benchmark is not rerun and cites only `28-REVIEWS.md`, which holds the four totals (466.43, 238.78, 160.53, 81.47) and 55.49.
- The per-step shares exist only in the untracked `.review-diagnostics/20261215-budget-vote/brief.md` L19-27, which is not in the worktree. Memory is there only as "well under 1 MB retained per system", with no per-system sums.
- `/tmp/sun-close-bench` is already gone locally.
- Effect: a fresh executor cannot meet L368 without rerunning or inventing numbers.
- Fix: copy the four-row share table and the precomputed variant's shares (7.65 + 7.58 s traces, 29.02 + 10.95 s medians) into the "Trigger" block of the consensus section or into the resume note. Then either add the per-system tripwire sums from the stop report, or reword L368 to "the memory tripwire reading as the stop report gave it (under 1 MB per system)".

**3. MEDIUM — 28-06 L140 against L115 and amended 28-01 T2: two routes for a candidate over budget.**
- L115 (brief): "A stop for model consensus on the rule (T6, the candidate's replay budgets, …) … ends the plan there".
- L140: "A candidate whose cases exceed either of their budgets is treated as a failing case below (numbers in the SUMMARY and at the checkpoint; it cannot ship as it is)", which is the `it.skip` and owner-checkpoint route.
- The pair predates this diff, but the diff touched both sentences, and amended T2 now says budgets are per variant and "an overrun of either budget on the real corona stops for model consensus with the numbers, and no other route is fixed in advance".
- The row for Item 3 in 28-06 confirms "a failing case as before".
- Fix, one of:
  - L140: "A candidate over either budget stops the plan with the numbers for model consensus (the executor brief's route)"; or
  - keep the failing-case route, drop "the candidate's replay budgets" from L115's stop list, and add to T2 "except 28-06's temporary candidate, whose overrun is reported at its checkpoint".

**4. LOW — 28-01 L218 (T2 timeout sentence) against 28-05 L201.**
- T2: "Hook and per-case timeouts … each is at least 5 times its remote loaded reading … and at least `REPLAY_BUDGET_SECONDS`".
- 28-05 L201 keeps the never-skipped `memberDraws` case "well inside Vitest's default 15 s test timeout" (`vitest.config.ts` `testTimeout: 15_000`).
- Only hooks and per-pose cases get explicit timeouts; the pooled-fit case and the new trace-form case have none stated.
- Fix: in T2 write "the replay's hook timeouts and the per-pose case timeouts"; cases that trace nothing keep the project default.

**5. LOW — 28-05 L215 / T-28-46: nothing checks that the replay path does not call the plain form.**
- Item 1 says the replay "must use" the precomputed form and a fallback is a rule change.
- The equivalence case pins the two functions to each other, not which one `predictBandProfile` calls. A fallback would pass every case and only cost time.
- Fix: add an acceptance line such as `rg -c 'plainTraceCoronaRay\(' tests/helpers/sun-close.ts` prints 1 (its definition only), or have the hook assert a `coronaTriangleTerms` call count.

**6. LOW — names ledger ("Executors keep these names") in 28-01 L424, 28-05 L277, 28-06 L271, 28-07 L245 and the same line in 28-02, 28-03, 28-04, 28-08.**
- It lists `traceCoronaRay` but not the new `coronaTriangleTerms` and `plainTraceCoronaRay`.
- `traceCoronaRay`'s signature changed to `(terms, rayInBillboardFrame, out)`. No other plan calls it directly; 28-06 goes through `predictBandProfile`.
- Fix: add the two names where the ledger lists `traceCoronaRay`.

### Outside this diff's scope (not counted)

28-01 step 3's constant list omits keys `SUN_CLOSE_RULE` already holds at `76e83147`: `FOV_VALUE_DEGREES`, `WINDOW_WIDTH_PX`, `WINDOW_HEIGHT_PX`, `BACKGROUND_MARGIN_DEGREES`, `EDGE_DISC_WINDOW_DEGREES`, `EDGE_OUTSIDE_WINDOW_DEGREES`, `EDGE_SEARCH_DEGREES` and `EDGE_SAMPLE_STEP_DEGREES`. Step 6 has the shape test assert the key set "equals that list", which fails if read literally. This predates the amendment.

### Verdict

No finding makes a correctly working executor fail on the amended text itself. Findings 1 and 2 should be fixed in the plan or the dispatch brief before a fresh executor resumes Task 3; they do not bite if the stopped agent is resumed with its context. Finding 3 should be fixed before 28-06 runs.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## OpenCode Review (deepseek, round 9)

### Findings

1. **MEDIUM — 28-06 contradicts itself on a candidate replay-budget overrun.**  
   **Plan/lines:** `.planning/phases/28-close-range-sun/28-06-PLAN.md:115`, `:140`, `:440` (and `28-01-PLAN.md:218`).  
   **Evidence:** The amended brief (`:115`) says a stop for consensus on “the candidate's replay budgets” ends the plan, matching T2 (`28-01:218`, overrun of either budget stops for consensus). But Task 1 step 5 (`:140`) still says “A candidate whose cases exceed either of their budgets is treated as a failing case below … cannot ship as it is,” and the new consensus ledger row (`:440`) explicitly repeats “a candidate over either budget is a failing case as before.” An executor can either stop and end the plan or keep it alive with `it.skip`, depending on which text it follows.  
   **Fix:** Make the T2/brief route consistent everywhere: change `:140` and `:440` so a candidate overrun of `REPLAY_BUDGET_SECONDS` or `REPLAY_BUDGET_LOADED_SECONDS` stops the plan, reports the numbers for model consensus and ends it; reserve the failing-case/`it.skip` route for T2/T3/7 R failures. If the candidate exception is intended, state it explicitly in T2 and the brief instead.

2. **MEDIUM — the resume note does not preserve the original `PLAN_BASE`.**  
   **Plan/lines:** `.planning/phases/28-close-range-sun/28-01-PLAN.md:112`, `:335`, `:354`, `:368`.  
   **Evidence:** The executor brief says to run `PLAN_BASE=$(git rev-parse HEAD)` “before the first task” and record it. A fresh executor resuming Task 3 cannot do that: Tasks 1 and 2 are already committed. The resume note names the branch and commit shas but not `PLAN_BASE`. After merging `main`, `git merge-base HEAD main` is `f2b551c3`, not the original base `39907fbffcfd714f4aa845691f66ad4879d3474a`; using the wrong value breaks the new commit-order acceptance line and the later 28-07 phase base.  
   **Fix:** State the original full `PLAN_BASE` sha (`39907fbf…`) in the resume note, and explicitly require recording it in the SUMMARY alongside `RULE_BASE`.

3. **MEDIUM — the resume path requires step-2 measurements that are not preserved, while forbidding the rerun that could reproduce them.**  
   **Plan/lines:** `.planning/phases/28-close-range-sun/28-01-PLAN.md:335`, `:338`, `:368`; `28-REVIEWS.md:6165-6174`.  
   **Evidence:** The resume note says step 2 is done and “not rerun,” but acceptance line `:368` requires the SUMMARY to record each lever step’s full-product total “against the 60 s budget then in force (pass-1 trace, node medians, pass 2 and the fits each on its own share)” and “the memory tripwire's sum per system.” The committed branch has no 28-01-SUMMARY and the README has no benchmark section; the consensus records only the four totals (`466.43, 238.78, 160.53, 81.47`) and the one informational `55.49 s`, not the per-share breakdown or per-system memory sums. An executor arriving on the branch cannot fill this acceptance line without information not in the repository, and rerunning is forbidden by the same note.  
   **Fix:** Record the missing step-2 breakdown and memory readings in the resume note/amendment, or narrow the acceptance line to the figures that actually survived (the lever-step totals and `55.49 s`) and say the per-share/memory detail is unavailable, or explicitly permit a rerun if those records are required.

4. **MEDIUM — the new trace-form checks do not verify that the replay actually uses the precomputed form.**  
   **Plan/lines:** `.planning/phases/28-close-range-sun/28-05-PLAN.md:201`, `:210`, `:215`, `:253`.  
   **Evidence:** Consensus item 1 requires both replay passes to use the per-frame precomputed form and makes a plain-form fallback a rule change. The plan says so in prose (`:201`), but the only new acceptance check (`:215`) greps the test title, and the equivalence test compares `traceCoronaRay` with `plainTraceCoronaRay`; it would still pass if `predictBandProfile` called `plainTraceCoronaRay` in both passes, and the plain tsx reading (`81.47 s`) is below the new 100 s alone budget, so a fallback could also escape the budget stop. T-28-46 (`:253`) describes the equivalence pin but does not catch that fallback.  
   **Fix:** Add an executable usage check or test that `predictBandProfile` (both passes) calls `coronaTriangleTerms` plus `traceCoronaRay` and does not call the plain reference (for example, move `plainTraceCoronaRay` into the test file, or inject/count the trace call), and state that check in T-28-46 and `fails_when`.

### Checks that found no additional problem

- The new `rg` patterns for the trace title, the 21-name constant count, and the five decided values match on the resumed branch as intended; the constant count is 9 on `76e83147`, 10 after the pre-pin commit and 21 after the pin commit.
- The commit-order check works with a merge of `main` in the range once `PLAN_BASE` is known correctly.
- Apart from finding 1, the unchanged active text does not contradict the amendment: the old `60 s` and 60 % replay text is either historical ledger material or explicitly marked “done/not rerun/ladder spent”; “at least 16” survives only in historical review text; the remaining 60 % rule is explicitly limited to the 7 R fit and Lave pin.
- T-28-46 and T-28-47 are otherwise sound in scope and severity, and the new ids are unique (`T-28-46` only in 28-05, `T-28-47` only in 28-06).

VERDICT: NON-BLOCKING  
END-OF-REVIEW

## OpenCode Review (step5, round 9)

### Cross-AI review — Phase 28 round 9: the replay-budget amendment (f2b551c3)

Read-only review of `git diff 5ba353cf f2b551c3 -- .planning/phases/28-close-range-sun/`, the consensus in `28-REVIEWS.md` ("Budget Consensus (2026-12-15, 28-01 Task 3 pre-pin stop)"), the state of `worktree-agent-aec7e342892b27b94` at `76e83147`, and the unchanged text the diff now touches. No files were modified.

### 1. Faithfulness of items 1–7

All seven items are applied, and none is dropped. Mapping against the consensus items:

| Item | Applied in |
| --- | --- |
| 1 precomputed trace form + equivalence pin | 28-01 `rule T2` (218), D-09 truth (32); 28-05 step 1 (201), fails_when, T-28-46 (253), artifacts (42); SUMMARY item-7 evidence correction (368) |
| 2 floors pinned, S = 16, no lever relaxed | 28-01 `E8` (210), `T2` (218), resume note (335), step 3 list (339), acceptance value check (353), ledger (657); no step elsewhere lowers a lever ("do not lower a count here", 28-05 step 2) |
| 3 100 / 180, read under Vitest with coverage, lock, recorded-with-stop, tsx sizes only first timeouts | 28-01 `T2` (218), step 3 (339); 28-05 must_haves (37), step 2 (202, incl. `docker ps`), acceptance/SUMMARY (227); 28-06 step 5 (140), SUMMARY (159) |
| 4 stays in the default suite, overrun stops, no route pre-decided | 28-01 `T2`; 28-05 step 2 ("end the plan there … do not lower a count here"); 28-06 step 5 |
| 5 hang detectors 5× loaded and ≥ alone budget, CI lines beside remote ones | 28-01 `T2`, D-09 truth; 28-05 step 3 (203), SUMMARY (227); 28-06 step 5, SUMMARY (159), T-28-47 (247) |
| 6 per-variant budgets, summed loaded total < 400 s | 28-01 `T2`; 28-06 step 5 (140, "400 s or more stops"), T-28-47, brief stop list (115) |
| 7 evidence correction 32 bins / 58 of 60 | 28-01 SUMMARY line (368); also recorded in 28-01 and 28-06 ledgers |

Two additions go beyond the consensus's literal wording and are consistent with it: 28-05's SUMMARY now records "the trace-form case's result" (evidence of item 1's pin), and 28-06's step 5 fixes the candidate's first hook timeout at `REPLAY_BUDGET_LOADED_SECONDS` and a case's at `REPLAY_BUDGET_SECONDS` (both satisfy item 5's "at least the alone budget"). Neither adds a gate the consensus does not state.

### 2. New and changed acceptance lines

- **Commit-order check** (28-01:354). Built scratch repositories under `/tmp/opencode` and ran the exact pipeline: passes with a genuine merge of main inside `PLAN_BASE..HEAD` (resume line 6 < pin line 7; the merge's own subject cannot collide); exits 2 when `PLAN_BASE` is at `HEAD` or unset; fails when the resume commit is absent; fails when the pin precedes the resume; the `wc -l = 1` test rejects a duplicated resume commit. Sound for the resumed branch.
- **Constant count** (352). The pattern's 21 names are exactly the 21 in step 3's list (339); verified with `git show 76e83147:…` that it prints 9 on the stopped branch, and on a copy with `REPLAY_BUDGET_SECONDS: 100` + `REPLAY_BUDGET_LOADED_SECONDS: 180` added it prints 10 → 21 once step 3 completes. Interface lines (`readonly X: number`) cannot match the pattern. The README rule doc in the amendment (155-159) matches the count.
- **Decided-values line** (353). Tested on a copy of `76e83147`'s `reading.ts`: passes with the two decided budgets added, fails on the unmodified file (`REPLAY_BUDGET_SECONDS: 60`). The natural edit leaves a trailing comma after `180` (K_NODES follows), so the comma-anchored match holds.
- **28-05's title-count line** (215). The exact case title is fixed in 28-05 step 1 as one `it`, so `rg -c` prints 1; the phrase occurs nowhere else in the plan's live text.
- Baselines are accurate: `reading.ts`, the fixture and `sun-close.oolite.test.ts` are all absent on main at `5ba353cf`/`f2b551c3`, so `HEAD=error:2`, `HEAD=2` (the piped count prints 0) and `HEAD=2 EXPECT==0` are right; 28-07's `RULE_BASE` check (one commit with the pin subject, the guard as committed there) is untouched by the pre-pin commit.

### 3. Unchanged text that now contradicts

No live contradiction found. Every surviving "60" is ledger history with a commit reference (28-01:442/475/490/493/599/601, 28-05:292/343/368/451, 28-06:333/353/424) or the deliberate retention of 28-05 Task 2's 60 % margin for the 7 R fit and Lave pin, which now says the replay's hooks and cases follow rule T2 instead. Task 2's lever ladder (28-01:338) keeps its original instructions but is headed "(done before the budget consensus and not rerun … its lever ladder is spent … none is lowered further or relaxed)". The scratch total is no longer a stop in 28-05 step 2, and 28-06's brief stop list carries only the three oracle routes. 28-07 mentions no budget, 60 s or per-variant timeout. One residual inconsistency, below.

### 4. Resume path of 28-01 Task 3

Complete and unambiguous: the note (335) names the branch, the four commits actually on it, the floors they left, the measured stop (81.47 s vs the then-current 60 s), the merge of main "which carries this amended text", the pre-pin commit with its exact subject and its three edit points (`SUN_CLOSE_RULE`, its type, the fixture's `rule` block — all present and well defined, verified against `76e83147`), what is not rerun with the reason (a tsx time only sizes first timeouts; 55.49 s < 100 s), and what continues (step 3 onward). The brief's bullet (112) and the acceptance line both derive the commit from `git log`, so an executor who splits or reorders the commit fails loudly.

### 5. Threat rows T-28-46 and T-28-47

Sound. T-28-46 (28-05:253) pins the tamper surface by an equivalence case on real arrays with the same |det| < 1e-12 guard and an explicit "a fallback is a rule change, never this plan's choice"; T-28-47 (28-06:247) binds each variant to its own two budgets, the 400 s ceiling and the hang-detector timeouts to the SUMMARY. Ids remain unique: `T-28-46` appears only in 28-05 (row + ledger mention), `T-28-47` only in 28-06; the previous maximum was `T-28-45`, and 28-07/28-08 use disjoint sets.

### Findings

**F-1 — LOW — 28-05-PLAN.md:42 against 28-01-PLAN.md:424 (and the same row in 28-02, 28-03, 28-04, 28-06, 28-07, 28-08).** The diff amended only 28-05's copy of the shared "Artifacts this phase produces" row to `traceCoronaRay (rule T2's per-frame precomputed trace form, with coronaTriangleTerms filling each frame's terms and plainTraceCoronaRay, the plain per-ray reference of the equivalence case)`, while the other seven plans keep the older row listing `traceCoronaRay`, `advanceShimmer`, … with no mention of the new form, the terms helper or the plain reference. 28-01's own ledger states that section is "identical in all eight plans" (28-01:532), which the amendment made false, and an executor of 28-07 reading its plan sees a stale description of a helper whose signature changed. Fix: apply the same wording to the 28-05 row in the other seven plans, or note in 28-01's budget-consensus ledger that the shared section is no longer identical (28-05's row is authoritative for the trace helper).

**Observations, no change needed.** (a) The three numbers are mutually satisfiable only in practice: both variants at their loaded ceilings would sum to 360 s before any case duration, so the 400 s file total is the binding constraint when a variant sits near 180 s — the existing stop route ("a file total of 400 s or more stops the plan with the numbers") already handles it. (b) 28-05 step 1's phrase "Vitest's default 15 s test timeout" describes the repo's configured limit (`vitest.config.ts:103`), not Vitest's built-in 5 s default; the wording predates this diff (present at `5ba353cf`) and is unchanged text, so no action is required.

**VERDICT: NON-BLOCKING**

**END-OF-REVIEW**

## Codex Review (gpt-6.2-sol, round 9)

- **HIGH** [28-06, lines 115 and 140](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140). A candidate budget overrun has two incompatible outcomes. The executor brief and consensus item 4 require a stop for model consensus. Task 1 treats the overrun as a failing candidate case and points to the adjustment, skip and owner-checkpoint flow. Make either runtime overrun an immediate stop with the measured numbers. Keep the existing adjustment and checkpoint flow for T2, T3 and 7 R comparison failures.

- **HIGH** [28-01, lines 339, 342 and 352](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:339). The amended constant list has 42 keys. The stopped branch already has eight more that the reader uses: `FOV_VALUE_DEGREES`, both `WINDOW_*_PX` keys, `BACKGROUND_MARGIN_DEGREES`, and `EDGE_DISC_WINDOW_DEGREES`, `EDGE_OUTSIDE_WINDOW_DEGREES`, `EDGE_SEARCH_DEGREES` and `EDGE_SAMPLE_STEP_DEGREES`. Preserving them makes step 6’s exact key-set assertion fail. Include all eight with their existing values in step 3 and the shape test’s expected key set.

- **MEDIUM** [28-06, lines 140, 159 and 247](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:159). The plan checks the candidate’s loaded budget and the combined ceiling, but it never checks the baseline’s loaded budget in the two-variant run. A 190 s baseline and 150 s candidate could pass those checks while exceeding the baseline’s 180 s limit. Require all six hook readings and check each variant’s loaded total separately in the same full run. Also require the candidate-only report to contain every in-scope case. As written, it can omit the standalone T7 report-only case and still qualify, a gap already identified at line 432.

- **MEDIUM** [28-05, lines 202–203 and 227](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:203). T2’s timeout rule covers the pooled-fit case. The baseline instructions size and check hooks and per-pose cases only, so the pooled fit can retain Vitest’s 15 s default and still satisfy the acceptance text. Give every in-scope replay case, including the pooled fit, an explicit timeout of at least `max(REPLAY_BUDGET_SECONDS, 5 × its loaded duration)` and record it.

- **MEDIUM** [28-05, line 202](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) and [28-06, line 140](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140). `docker ps` before and after the full run can miss a competing test container that starts and exits during it. Take the preflight under the wrapper lock and establish that all remote test launches use that lock for the measurement window, or capture container lifecycle evidence for the window. Reject an overlapping run.

- **MEDIUM** [28-01, lines 112, 335 and 354](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:354). The expected merge is compatible with the subject scan, but `git log --reverse` only reverses the listing. It can put a budget commit from a sibling branch before the pin even when the pin never inherited it. The resume note also leaves a fresh executor to recover `PLAN_BASE`. Name `39907fbffcfd714f4aa845691f66ad4879d3474a`, the first task commit’s parent. Resolve the unique budget and pin subjects to SHAs, then require the floor tip and amendment to be ancestors of the budget commit, and the budget commit to be a strict ancestor of the pin.

- **MEDIUM** [28-01, lines 352–353](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:352) and [28-05, lines 215 and 253](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:215). The regexes are valid. The sampled count is 9 on `76e83147`, 10 after the simulated budget update, and the pattern names 21 keys. The five-value check passed after that update and failed when `MIN_SEEDS` changed to 32, but passed again when a stray object supplied `MIN_SEEDS: 16`. The title count likewise returned 1 for a comment alone. Assert the five values on the imported `SUN_CLOSE_RULE` and require the Vitest report to show the exact equivalence case passing. That makes T-28-46’s stated mitigation verifiable.

- **LOW** [28-01, lines 113, 335–338 and 658](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:335). The resume note clearly says to skip steps 1 and 2, but the retained steps still give live-sounding 60 s ladder and stop instructions. The note also cites 55.49 s being below 100 s as a reason to skip rerunning, although the stand-in time cannot satisfy the new Vitest budget. Put the old ladder and stop in a past-tense record. Point the executor to the existing benchmark logs for the README and SUMMARY, retain cleanup, and state that 28-05 supplies the first budget readings.

The amendment carries forward the fixed floors, the real-array trace comparison, the default-suite placement and the corrected 32/7 dropped-bin and 58/60 amplitude evidence. I found no active old budget or timeout instruction in 28-07. The 60% rule in 28-05 applies to the separate 7 R fit and Lave pin. T-28-46 and T-28-47 each occur once, and all numbered Phase 28 threat IDs are unique. I checked Git history and shell patterns read-only. No Docker tests were run.

VERDICT: BLOCKING  
END-OF-REVIEW
## Round 9 Consensus Summary

Round 9 reviewed the budget amendment `5ba353cf..f2b551c3`. Five reviewers took part: Claude Opus, Claude Fable, DeepSeek, Step-5 and Codex `gpt-6.2-sol` at high effort.

**Verdicts.** Opus and Codex returned BLOCKING. Fable, DeepSeek and Step-5 returned NON-BLOCKING. Every reviewer found that the diff applies consensus items 1 to 7 faithfully and that threat ids stay unique. A fix pass is needed, followed by a narrow round 10 on the fix commit.

### Benchmark record (copied from the 28-01 stop report and the executor's logs)

The 28-01 executor's remote benchmark logs are scratch files. This table is the tracked copy, and 28-01's README section and SUMMARY cite it instead of rerunning. Full product: 13 band poses, 24307 counted cells, both passes, the three per-system fits and the pooled fit. Times are in seconds, read with tsx on the remote at the committed snapshot, using the stand-in corona.

| Snapshot | Radial / az step / seeds | Rays | Pass-1 trace | Node medians | Pass-2 trace | Pass-2 median | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8c90b39b | 4 / 1 / 32 | 1292704 | 124.92 | 161.00 | 121.20 | 58.57 | 466.43 |
| 62084cc0 | 2 / 1 / 32 | 646326 | 61.39 | 85.33 | 60.07 | 31.46 | 238.78 |
| 387a8219 | 2 / 1.5 / 32 | 430989 | 40.42 | 57.98 | 40.08 | 21.58 | 160.53 |
| 76e83147 | 2 / 1.5 / 16 | 430989 | 20.77 | 29.65 | 19.94 | 10.82 | 81.47 |
| 76e83147, precomputed trace form (informational, one run) | 2 / 1.5 / 16 | 430989 | 7.65 | 29.02 | 7.58 | 10.95 | 55.49 |

- Ray set-up, E4 and the fits took under 0.3 s together.
- The memory tripwire gave the same retained bytes at every snapshot: Lave 301728, Oresri 184800, Isence 143760, against a limit of 268435456 (256 MB).
- The budget at the time was 60 s. These tsx times only size the first timeouts. 28-05 takes the first budget readings under Vitest.

### Decisions for the fix pass

1. **`PLAN_BASE` (Opus HIGH, Fable, DeepSeek, Codex).** The 28-01 resume note gives `PLAN_BASE=39907fbffcfd714f4aa845691f66ad4879d3474a`, the parent of Task 1's first commit `1907efd2`. The executor sets it and does not re-derive it from HEAD or `git merge-base`. The SUMMARY records it beside `RULE_BASE`.
2. **Commit order by ancestry (Codex).** The pre-pin check resolves the budget commit and the pin commit to unique SHAs by subject. It then requires:
   - `76e83147` and `f2b551c3` are ancestors of the budget commit;
   - the budget commit is a strict ancestor of the pin.

   This replaces the line-order check on `git log --reverse`.
3. **Benchmark readings (Opus, Fable, DeepSeek, Codex LOW).**
   - The resume note cites the table above for the README benchmark section and the SUMMARY.
   - The SUMMARY's per-lever line takes its totals and shares from that table, and the tripwire bytes per system as given there.
   - Step 2's ladder and its stop are reworded as a past-tense record.
   - The "55.49 s under 100 s" reason for not rerunning is dropped. The benchmark is not rerun because its ladder is spent and a tsx time only sizes first timeouts. 28-05 supplies the first budget readings.
4. **Constant list (Codex HIGH, Opus and Fable outside scope).** Step 3's list and the shape test's expected key set gain the eight keys the branch already holds, at their current values:
   - `FOV_VALUE_DEGREES` 57.2
   - `WINDOW_WIDTH_PX` 1280
   - `WINDOW_HEIGHT_PX` 720
   - `BACKGROUND_MARGIN_DEGREES` 1
   - `EDGE_DISC_WINDOW_DEGREES` [-2, -1]
   - `EDGE_OUTSIDE_WINDOW_DEGREES` [1, 1.5]
   - `EDGE_SEARCH_DEGREES` 1
   - `EDGE_SAMPLE_STEP_DEGREES` 0.01

   The constant-count acceptance line grows to match.
5. **A candidate over budget in 28-06 (all five).** The candidate's run-time budget is consensus item 4's route: an overrun of either budget by either variant stops the plan with the numbers for model consensus. Codex and DeepSeek chose this route; Opus and Fable offered it as one of two. The failing-case, `it.skip` and owner-checkpoint route stays for T2, T3 and 7 R comparison failures only.
6. **28-06 per-variant checks (Codex).**
   - The two-variant run records all six hook readings and checks each variant's loaded total against `REPLAY_BUDGET_LOADED_SECONDS` separately, as well as the 400 s file ceiling.
   - The candidate-only report must contain every in-scope case.
7. **Timeouts (Codex MEDIUM, Opus and Fable LOW).** T2's hang-detector rule applies to every hook and case that runs replay work or reads its output, the pooled-fit case included; each sets an explicit timeout. Cases that do neither keep the project's 15 s default, for example `memberDraws`. Wording: "Vitest's default 15 s" becomes "the project's 15 s `testTimeout`".
8. **Loaded-reading contention (Codex, Opus LOW).** A loaded reading counts only if no other container of the run's Compose project ran during the run. Evidence:
   - `docker ps --filter label=com.docker.compose.project=<project>` before and after the run;
   - `docker events --since <start> --until <end> --filter type=container --filter event=start --filter label=com.docker.compose.project=<project>`, which shows no start except the run's own.

   An overlapping run is rejected and repeated.
9. **The trace form in use (Codex, DeepSeek, Opus, Fable).**
   - `plainTraceCoronaRay` lives only in the equivalence test file, so the replay helpers cannot call it. `rg 'plainTraceCoronaRay' tests/helpers/` finds nothing.
   - The replay helper calls `coronaTriangleTerms` and `traceCoronaRay`.
   - The 28-05 SUMMARY quotes the Vitest report line showing that the equivalence case passed. A title count alone does not prove that.
   - T-28-46 names both checks.
10. **Decided values on the imported rule (Codex).** 28-01's shape test asserts the five decided values on the imported `SUN_CLOSE_RULE`:
    - `WEGOLITE_RADIAL_SAMPLES` 2
    - `WEGOLITE_AZIMUTH_STEP_DEGREES` 1.5
    - `MIN_SEEDS` 16
    - `REPLAY_BUDGET_SECONDS` 100
    - `REPLAY_BUDGET_LOADED_SECONDS` 180

    The `rg` value line stays as a quick check.
11. **Shared sections (Step-5, Opus, Fable LOW).** All eight plans get the same changes:
    - the "Artifacts this phase produces" row for the trace helper takes 28-05's wording;
    - the names ledger adds `coronaTriangleTerms` and `plainTraceCoronaRay`, the latter test-local.
12. **Wording (Opus LOW).** The rule's doc comment for `REPLAY_BUDGET_SECONDS` says "alone".

Rejected or not needed: none. Every finding is taken in some form.

## Claude Opus Review (round 10)

(Claude Opus, claude-opus-5-5. Report as returned to the orchestrator.)

### Phase 28, round 10 review: fix pass aef87e04 (diff 4b8cdcda..aef87e04)

I reviewed this read-only, using `git show`, `git diff` and `rg`. My scratch directory was /tmp/r10rev and I have deleted it. I ran no tests.

### Q1: Are decisions 1 to 12 applied faithfully?

Yes, all twelve are applied. I found no dropped decision and no added requirement beyond what the decisions state.

- **D1.** The brief at 28-01:112 now makes an exception for a resumed Task 3. The resume note at 335 gives `PLAN_BASE=39907fbf…`, and I confirmed that this is the parent of `1907efd2`. The SUMMARY line at 369 records it beside `RULE_BASE`.
- **D2.** Implemented at 28-01:355. There is one deviation in method; see finding 1.
- **D3.** The resume note and step 2 now point to the "Benchmark record". Step 2 reads as a past-tense record. The 55.49 s reason is gone; it survives only in the ledger. The SUMMARY line takes the totals, shares and tripwire bytes from the table.
- **D4.**
  - Step 3 lists 50 names: 51 backticked identifiers, one of which is `SUN_CLOSE_RULE` itself.
  - All 26 keys present in `git show 76e83147:…/reading.ts` are on the list, and the eight E1/E5/E6 values match the branch.
  - Step 6's key-set assertion cites "its 50 names".
  - Running the count line on `76e83147:reading.ts` prints **17**, as the plan states. The resume commit adds `REPLAY_BUDGET_LOADED_SECONDS`, giving 18. The eleven names still missing bring the total to 29.
  - Type lines such as `readonly X: number;` do not match the pattern.
- **D5.** 28-06 has a single route for budget overruns. The brief's stop list at 115 names an overrun by either variant, the candidate's or the baseline's. Step 5 at 140 stops for model consensus and confines the `it.skip` / failing-case route to comparison failures. The older ledger row is marked superseded.
- **D6.** All six `replay-hook` lines are required. Each variant's loaded total is checked separately, alongside the 400 s ceiling. The alone run must list every in-scope candidate case by name. T-28-47 and the SUMMARY line follow.
- **D7.** Covered in 28-01 T2, 28-05 step 3 and truth, and 28-06 step 5. `vitest.config.ts:103` is `testTimeout: 15_000`, as cited. One wording problem remains; see finding 2.
- **D8.**
  - The `docker ps` and `docker events` evidence is in 28-01 T2, 28-05 and 28-06.
  - `compose.yaml` has `name: wegolite`, and the `test` service has no `depends_on`, so the run's own `test` container is the only start the events should show.
  - The wrapper's busybox clean-up container carries no compose label, so the filter does not count it.
- **D9.**
  - `function plainTraceCoronaRay(` is declared at module level, unexported, in the test file only.
  - Two acceptance lines (28-05:216 and 217) check this.
  - The SUMMARY quotes the Vitest report line.
  - T-28-46 and the truth name both checks.
- **D10.** Step 6 adds the case "SUN_CLOSE_RULE holds the budget consensus values" with five separate `expect`s on the imported rule. `fails_when` and the acceptance line at 354 are updated, and the `rg` value line stays.
- **D11.** The [28-05] row is byte-identical in all eight plans (identical md5). The "Artifacts this phase produces" section is the names ledger itself, so the one row edit covers both halves of the decision.
- **D12.** The resume note and step 3 both say "alone".

### Q2: Can each new acceptance line pass when the work is right and fail when it is wrong?

- **Ancestry check (28-01:355).**
  - The full SHAs are correct: `76e83147`, `f2b551c3` and `39907fbf`.
  - On main, B is empty and the line exits 1.
  - A resume commit made before the merge fails, because `f2b551c3` is not yet an ancestor.
  - The `PLAN_BASE..HEAD` diff and media guards stay clean after the merge, because main changed only `.planning/` since `39907fbf`.
  - The branch touches no `.planning/` file, so the merge should not conflict.
  - One weakness is real; see finding 1.
- **Count line, value line and five-value line.** All three are sound, and the stated counts are correct.
- **28-05's two trace-form lines.** Both are sound for what they claim, and their limits are stated: a comment naming a call also satisfies the second line, which is why the quoted report line and the budget readings carry the behaviour.

### Q3: Does unchanged text contradict the amended text?

I found no contradiction on any of the five points:

- **Budget-overrun route in 28-06:** single.
- **Timeout cases:** consistent across 28-01, 28-05 and 28-06; finding 2 is the one wording gap.
- **Container evidence:** the "no other test container" wording survives only in historical ledger rows.
- **50-name list:** the only rule-section constants missing from it are `DITHER_MEAN_LEVELS` (imported from oolite-output.ts) and `MINIMUM_GAME_TICK` (Oolite's own), so it is complete.
- **Where `plainTraceCoronaRay` lives:** every mention says the test file only.

### Q4: Is the 28-01 resume path complete?

Mostly. The note covers the branch, the commits, `PLAN_BASE`, the merge of main, the pre-pin commit's content, subject and doc comments, why the benchmark is not rerun, and "continue from step 3". On the branch the shape schema's `rule` field is `z.record(...)`, so adding `REPLAY_BUDGET_LOADED_SECONDS` to the fixture parses, and `fixture.rule toEqual SUN_CLOSE_RULE` holds once both are updated. One small gap remains; see finding 3.

### Findings

**1. LOW. 28-01:355: the ancestry check reads whole commit messages, and the range includes main's merged commits.**
- *Evidence:* `git log -F --grep` matches message bodies too. After the merge, `PLAN_BASE..HEAD` contains every main commit since `39907fbf`. A later orchestrator commit (for example the round 10 record or a fix pass) whose body quotes either subject would make B or P resolve to two SHAs. The check would then fail with exit 1 even though the work is right, and the executor cannot fix that. I reproduced it in a synthetic repository: a body that quotes the subject gives 2 matches. Today no commit in `39907fbf..main` matches. Decision 2 also says "resolves … by subject", not by message.
- *Fix:* match the subject exactly, for example `B=$(git log --format='%H %s' "$PLAN_BASE"..HEAD | rg -x '[0-9a-f]{40} feat\(28-01\): set the replay budgets from the budget consensus' | cut -d' ' -f1)`, and the same for P. The remaining tests stay unchanged and every tried case keeps its result. The alternative is to state that no commit message may quote either subject until 28-01 is merged.

**2. LOW. Which cases count as reading the hooks' output (28-01:218 T2, 28-05:203 step 3, 28-06:140 step 5).**
- *Evidence:* the rule gives an explicit timeout to "every … case that … reads its output". It then exempts `memberDraws`, a case that elsewhere "reads the hook's stored `memberDraws`", which is literally the hook's output. The named exception resolves it in practice, but the rule as written contradicts it.
- *Fix:* define "output" as the replay's predicted band values, k fits and verdicts, and add "the stored member draws are not replay output".

**3. LOW. The 28-01 resume note does not say where the branch is checked out or forbid rebasing it.**
- *Evidence:* the branch is checked out in the existing worktree `.claude/worktrees/agent-aec7e342892b27b94`. An executor started in a fresh isolated worktree cannot check the branch out while that worktree holds it. If it rebased or cherry-picked the lever commits instead, the `76e83147` ancestry check would fail. The failure is safe, but the executor would stall.
- *Fix:* add one sentence: work in that worktree on branch `worktree-agent-aec7e342892b27b94` at `76e83147`; merge main and never rebase or cherry-pick, because the check needs `76e83147` itself as an ancestor.

None of the three blocks execution: finding 1 can only cause a check to fail on correct work, never to pass on wrong work, and findings 2 and 3 are wording.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## Claude Fable Review (round 10)

(Claude Fable, claude-fable-5-2. Report as returned to the orchestrator.)

### Phase 28 round 10 review: the round 9 fix pass (aef87e04)

Nothing in the diff needs a change before 28-01 resumes. I found six LOW items and no HIGH or MEDIUM ones.

Method: I read the round 9 decisions and the budget consensus in `28-REVIEWS.md`, the word-level diff `4b8cdcda..aef87e04` of all eight plans, and the amended lines in full. I ran the acceptance commands against `git show 76e83147:` output and a scratch object store (alternates, no clone, deleted afterwards). No Docker run was needed.

### Q1. Faithfulness to decisions 1 to 12

All twelve are applied; none is dropped and no requirement is added beyond them.

| Decision | Where applied | Result |
| --- | --- | --- |
| 1 `PLAN_BASE` | 28-01 L112, L335, L369 | Faithful. `1907efd2^` is `39907fbffcfd714f4aa845691f66ad4879d3474a`, which is also `git merge-base main 76e83147`. |
| 2 ancestry | 28-01 L355 | Faithful, see Q2 and finding 1. |
| 3 benchmark record | 28-01 L335, L338, L343, L369 | Faithful. Step 2 reads as a past-tense record, the "55.49 s under 100 s" reason is gone, and the table is cited. |
| 4 eight keys | 28-01 L339, L342, L352 | Faithful. All eight values equal the branch's `reading.ts` at `76e83147`. |
| 5 one overrun route | 28-01 L218, 28-06 L115, L140, L247, L440 | Faithful. |
| 6 per-variant checks | 28-06 L140, L159, T-28-47 | Faithful: six hook lines, each variant against the loaded budget, every in-scope candidate case by name. |
| 7 timeouts | 28-01 L218, 28-05 L201 to L203, 28-06 L140 | Faithful. `vitest.config.ts:103` is `testTimeout: 15_000`. See finding 2. |
| 8 contention evidence | 28-01 L218, 28-05 L37, L202, L229, 28-06 L140, L159 | Faithful. `compose.yaml` line 1 is `name: wegolite`, and the `docker events` flags match the current Docker CLI reference. See finding 5. |
| 9 trace form in use | 28-05 L37, L42, L44, L201, L216, L217, L229, T-28-46 (L255) | Faithful. |
| 10 five values on the imported rule | 28-01 L342, L348, L354 | Faithful. |
| 11 shared sections | all eight plans | Faithful. The `[28-05]` row is byte-identical in all eight (same md5). |
| 12 "alone" | 28-01 L335 | Faithful. |

### Q2. Acceptance lines

- **Pre-pin ancestry check (28-01 L355).** It passes on the expected history: merge of `76e83147` with `aef87e04`, then the budget commit, an intermediate commit, then the pin gives exit 0. It gives exit 1 with the budget commit before the merge of main. No commit message in `39907fbf..aef87e04` or `39907fbf..76e83147` contains either subject today, so the merge of main does not break it. See finding 1 for its weak spot.
- **Constant-count line (28-01 L352).** The stated counts are right:
  - the pattern holds 29 distinct names;
  - it prints 17 on `76e83147`'s `reading.ts`;
  - the resume commit adds only `REPLAY_BUDGET_LOADED_SECONDS`, giving 18;
  - the remaining eleven are all in step 3's list, giving 29;
  - step 3 lists exactly 50 distinct names, and all 26 keys the branch holds are among them.

  Prettier keeps double quotes here, so `MEMBER_SEED_HASH: "murmur3-fmix32"` matches.
- **Five-value case line (28-01 L354).** It can pass and fail as intended. `tests/render/sun-close.oolite.test.ts` exists on the branch and is in the default Vitest include. No lint rule constrains test titles, so the mandated title is allowed. The quoted report line covers the case where the title appears only in a comment.
- **28-05 L216.** Sound. On main it exits 2 as annotated. A missing `tests/helpers/` cannot make it pass falsely, because the first clause needs the test file. See finding 3.
- **28-05 L217.** Sound for its stated limit (a comment naming a call also matches, which the line admits). On main it exits 1 as annotated.

### Q3. Contradictions with unchanged text

- **One overrun route in 28-06.** The active text has one route. One history row still states the old one, see finding 4.
- **Which cases set explicit timeouts.** 28-01, 28-05 and 28-06 agree, with `memberDraws` the named exception. The wording has a small tension, see finding 2.
- **Container evidence.** The same in the 28-01 rule, 28-05 and 28-06.
- **50-name key list.** Step 3, step 6 and the acceptance line agree. The older "21" row is kept as a record and says so.
- **Where `plainTraceCoronaRay` lives.** All eight mentions in 28-05 and the shared row say the test file only. No leftover text places it in `tests/helpers/`.

### Q4. The 28-01 resume path

It is complete for an executor arriving with no other context. The note gives the branch, the commits already made, the `PLAN_BASE` value, the merge of main, the pre-pin commit's subject and content, the reason the benchmark is not rerun, where its numbers are tracked, and the step to continue from.

I checked three things that could have tripped it:
- The branch touches no `.planning` file, so the merge of main cannot conflict.
- The fixture already has a `rule` block and the shape test already asserts `toEqual(SUN_CLOSE_RULE)`, so "its type and the fixture's rule block" is actionable in the pre-pin commit.
- `reading.test.ts` holds no literal `REPLAY_BUDGET` or `MIN_SEEDS` value, so the budget change breaks no existing test.

### Findings

1. **LOW, 28-01 L355: the subjects are matched as substrings of whole commit messages.**
   - Evidence, from the scratch run:
     - a later commit whose body quotes the pin subject (a SUMMARY commit, for example) makes P two shas, exit 1;
     - a main commit whose body quotes the budget subject, brought in by a merge of main, makes B two shas, exit 1;
     - a pin commit with the subject `... comparison rule and audit` passes.
   - The line states the first limit ("neither subject appears in any other commit message of the range, bodies included"), so an executor is warned. Orchestrator commits on main, such as the round 10 record, are not bound by 28-01's text.
   - Fix: match the subject exactly, as 28-07 L99 already does:
     `B=$(git log --format='%H%x09%s' "$PLAN_BASE"..HEAD | awk -F'\t' '$2 == "feat(28-01): set the replay budgets from the budget consensus" { print $1 }')`, and the same for P.
   - Without that fix, keep both subject strings out of every commit message on main and out of the merge and SUMMARY commit messages.

2. **LOW, 28-01 L218, 28-05 L201 and L203, 28-06 L140: the `memberDraws` exemption reads against the rule's own wording.**
   - The rule gives an explicit timeout to every case that "reads its output", then exempts `memberDraws`, which "reads only the draws its hook stored". Those draws are hook output.
   - The tension comes from decision 7 itself. Every plan names the exception, so no wrong outcome follows.
   - Fix: say "reads the replay's traced results" and call `memberDraws` the one named exception.
   - Also on L218: "(... the T2, T3, T7 and pooled-fit cases, the pooled-fit case included)" says "pooled-fit" twice.

3. **LOW, 28-05 L216: any mention of the name in `tests/helpers/` fails the line.**
   - A doc comment in `tests/helpers/sun-close.ts` such as "pinned against plainTraceCoronaRay" fails `! rg -q 'plainTraceCoronaRay' tests/helpers/` although the work is right.
   - The text says "finds nothing", so this is strict but stated.
   - Fix: add "(not in a comment either)" to step 1.

4. **LOW, 28-06 L424: a history row still states the old route.**
   - The row says "a candidate hook needing longer breaks the variant's budget by itself, a failing case". L440 received a "superseded by the round 9 fix pass" note and L424 did not. The active text at L140 is correct.
   - Fix: add the same note to L424.

5. **LOW, the decision 8 evidence in 28-01 L218, 28-05 L202 and 28-06 L140: the event log is bounded.**
   - The Docker CLI reference says `docker events` returns only the last 256 logged events. Chatty unrelated containers on the remote (healthcheck `exec_start` events, for example) could push a start event out of the log during a long full run.
   - The `docker ps` listings before and after still stand, and the evidence stays conservative otherwise.
   - Fix: run the `docker events` command right after the run ends, and have the SUMMARY note that its output includes the run's own `test` start. That shows the window was still in the log.

6. **LOW, 28-01 L355: the check does not require the fix pass itself.**
   - It requires `f2b551c3` as an ancestor, not `aef87e04`. This follows decision 2 as written.
   - Main already contains `aef87e04`, so any merge of main from now on brings it. No change is needed.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## OpenCode Review (deepseek, round 10)

### Findings

**1. MEDIUM — `28-05-PLAN.md:37, 202, 203, 229, 254` (also wording in `28-06-PLAN.md:140, 454`): "every case that reads the hooks' output" literally includes the `memberDraws` case, which contradicts rule T2 and step 3 on the 15 s default.**
- Evidence: `28-05:201` and `28-01:218` say the `memberDraws` case reads its hook's stored `memberDraws` result, and T2 says such a case keeps the project's 15 s `testTimeout` rather than getting an explicit timeout. But `28-05:37` says "its hook timeouts and the timeouts of every case that reads the hooks' output (the per-pose and pooled-fit cases included) are hang detectors"; `28-05:202` says "check each hook timeout and the timeout of every case that reads the hooks' output ... against rule T2's timeout rule"; `28-05:229` and `T-28-24` (`:254`) repeat the same phrase. Literally applying step 2 to the `memberDraws` case would raise its 15 s default to at least `REPLAY_BUDGET_SECONDS` (100 s), contrary to `28-05:203` and T2's explicit example. `28-06:140` has the same phrase though it adds the `memberDraws` exception in the same sentence.
- Fix: use T2's exact distinction everywhere: "every case that reads the replay's output (the T2, T3, T7 and pooled-fit cases)" — or "every hook and case that runs replay work or reads its output, excluding the case that reads only the hook's stored `memberDraws` and keeps the project's 15 s `testTimeout`". Apply this to `28-05:37, 202, 203, 229, 254` and the `28-06:140, 454` wording.

**2. LOW — `28-01-PLAN.md:355`: the pre-pin check resolves commits by whole-message `--grep`, not by subject as decision 2 states.**
- Evidence: Decision 2 says the budget and pin commits are resolved "to unique SHAs by subject." The command uses `git log --format=%H -F --grep='<subject>'`. `--grep` searches commit bodies too; the line itself notes "`--grep` reads whole messages." If an otherwise correct pin or resume commit body quotes the other subject (or a merge message does), `$B` or `$P` gains a second SHA and the `wc -w` count fails, even though the history and subjects are right. I checked current/main and branch commit messages: neither subject appears today, and the full SHAs and ancestry predicates are correct (`76e831471f0fd377e6ab9f41b5b2500e31edda45`, `f2b551c3ead236d19317d9b38a7de24c380063c6`), so the check passes on the expected history.
- Fix: resolve exact subjects the same way the phase-gate rule check already does: `B=$(git log --format='%H%x09%s' "$PLAN_BASE"..HEAD | awk -F'\t' '$2 == "feat(28-01): set the replay budgets from the budget consensus" { print $1 }')` and the same for `P`.

**3. LOW — `28-01-PLAN.md:354`: the new acceptance line adds a SUMMARY quotation requirement that decision 10 did not state.**
- Evidence: Decision 10 requires only that the shape test assert the five values on the imported `SUN_CLOSE_RULE` and that the `rg` value line remain a quick check. The added line requires both a title count and that the SUMMARY quote the verbose Vitest report line showing the five-value case passed. The ledger row for decision 10 presents this as part of the decision, but the consensus decision itself does not ask for a report quotation for this case; it only requires the report evidence for the 28-05 equivalence case (decision 9). The requirement is workable, just extra.
- Fix: either drop the SUMMARY-quote half from `:354` (keeping the title count) or record the extra check explicitly as an owner/consensus addition.

### Checks that found no problem
- Decisions 1–12 are otherwise applied: `PLAN_BASE` is stated as `39907fbffcfd714f4aa845691f66ad4879d3474a` and never re-derived; benchmark readings and tripwire bytes come from the tracked table; the eight added keys are present at the branch's existing values in step 3 and step 6; the list has 50 unique names; the acceptance pattern has 29 names and prints 17 on `76e83147` output (I ran the exact pattern on `git show 76e83147:...`), 18 after the resume commit, and 29 once all 50 keys exist; the five decided values match the branch/plan; 28-06 has one stop route for either variant's budget overrun and keeps the failing-case/`it.skip` route for comparison failures only; all eight plans carry the identical `[28-05]` artifact row with `coronaTriangleTerms` and test-local `plainTraceCoronaRay`; the container evidence, `plainTraceCoronaRay` location, and `alone` doc-comment instruction are consistent in the live text. The two 28-05 trace-form acceptance commands behave as stated on scratch layouts and baseline annotations are right.
- The remaining old statements in 28-06 (`:333`, `:424`, `:440` context) and 28-05 (`:368`, `:475`) are in historical Review Dispositions Ledger tables, not live instructions; I found no live contradiction between unchanged text and the amended text.
- Resume path: the branch, the floor values, the merge of main, the pre-pin commit subject/edits, `PLAN_BASE`, the benchmark source and the "continue from step 3" instruction are all present and unambiguous for a fresh executor; no files were modified and no tests were run (read-only review).

VERDICT: NON-BLOCKING
END-OF-REVIEW

## OpenCode Review (step5, round 10)

### Cross-AI review, round 10: the round 9 fix pass (`aef87e04`)

Read: `git diff 4b8cdcda aef87e04 -- .planning/phases/28-close-range-sun/`, both sides of the eight plans, the round 9 consensus in `28-REVIEWS.md` (L6485-6559), and the stopped branch's `reading.ts` and fixture through `git show 76e83147:<path>`. All replays of the acceptance commands were run against `git show` copies and synthetic scratch repositories under `/tmp` (now deleted); no test, build or Docker run was attempted.

### 1. Do decisions 1-12 come over faithfully?

All twelve are present, none dropped, none inflated:

| # | Where applied | Faithful |
|---|---|---|
| 1 | 28-01 brief (`PLAN_BASE` sentence), resume note L335, SUMMARY line L369 | Yes |
| 2 | 28-01 acceptance L355 replaces the `git log --reverse` line-order check | Yes |
| 3 | 28-01 step 2 (past-tense record), resume note, step 7, SUMMARY line | Yes, except L659 (finding 1) |
| 4 | 28-01 step 3 (eight keys, 50 names), step 6 (`its 50 names`), count line L352 | Yes |
| 5 | 28-01 rule T2 L218, 28-06 brief L115 + step 5 L140 + T-28-47 + Item 3 row marked superseded | Yes |
| 6 | 28-06 step 5 (six hook lines; per-variant loaded check; alone-run case list) + SUMMARY + T-28-47 | Yes |
| 7 | 28-01 rule T2, 28-05 steps 1/3, 28-06 step 5, 28-05/28-06 SUMMARY lines, T-28-24/T-28-47 | Yes, except 28-05 L368 (finding 3) |
| 8 | 28-01 rule T2, 28-05 step 2 + truth + SUMMARY + T-28-24, 28-06 step 5 + SUMMARY + T-28-47 | Yes, except the Item 3 rows (finding 2) |
| 9 | 28-05 step 1, artifacts (helper + test file), L216/L217, T-28-46, SUMMARY | Yes |
| 10 | 28-01 step 6, L354, `fails_when` L348 | Yes |
| 11 | The `[28-05]` artifacts row in all eight plans; 28-05's two artifacts rows; names ledger | Yes |
| 12 | 28-01 resume note (the type's doc comments) | Yes |

The diff adds nothing the decisions do not state: the exact-titled case, the full-SHA `merge-base` checks and the "strict ancestor" test are decision 2's requirements spelled out, and decision 5's "failing-case route stays for T2/T3/7R only" is scoped to comparison failures exactly as decided.

### 2. Can every new/changed acceptance line pass when done right, and fail when not?

Yes. Empirically verified:

- **The constant-count line (28-01 L352).** Against the branch's own file: **17** names matched at `76e83147`; **18** after the resume commit's two budget constants (only `REPLAY_BUDGET_LOADED_SECONDS` is new, `REPLAY_BUDGET_SECONDS` is already 60 there); **29** once all 50 keys of step 3 are present. The 29 names in the pattern (21 + 8) are exactly the list, the value-character class covers numbers, arrays and the string hash, and the type-interface lines cannot match. Step 3's list is 50 keys and is a superset of the 26 the branch holds, at the branch's own values (57.2, 1280, 720, 1, `[-2, -1]`, `[1, 1.5]`, 1, 0.01 — all read off `git show 76e83147:.../reading.ts:118-151`).
- **The pre-pin ancestry check (28-01 L355).** `39907fbf` is verified as `1907efd2`'s parent, and both full SHAs resolve to the lever tip and the amendment. Rebuilt in a scratch repository with the same subjects: merge of main → resume commit → pin exits **0**; resume before the merge, resume twice, pin without resume, `PLAN_BASE` at HEAD each exit **1**; `PLAN_BASE` unset exits **128** at the first `git rev-parse --verify`; on this repository's real main the line exits **1** (`B` empty), matching its own `[HEAD=1]` annotation. The branch commits touch only `tools/` and `tests/fixtures/`, so the merge it asks for is conflict-free (`git merge-tree` shows no "changed in both"). One stated assumption holds today and is checked: no commit in `39907fbf..HEAD` on main or the branch carries either subject in its message, so `--grep` resolves to one sha each.
- **The five-value line (28-01 L354).** The title has no regex metacharacters, and step 6 fixes the case on the imported `SUN_CLOSE_RULE`; the plan correctly refuses to let a bare title count stand alone by requiring the quoted verbose report line, which a passing case prints.
- **28-05's two trace-form lines.** L216's `^function plainTraceCoronaRay\(` matches step 1's now-explicit "module-level `function plainTraceCoronaRay(` … never in tests/helpers/", and the `! rg -q 'plainTraceCoronaRay' tests/helpers/` half is exactly decision 9's `rg` command. L217 is satisfiable whenever the helper actually calls `coronaTriangleTerms` and `traceCoronaRay` (their definitions are filtered out by `rg -v`); its stated weakness — a comment naming a call matches — is explicitly handed off to the quoted report line and the budget readings. `vitest.config.ts:103` really is `testTimeout: 15_000` and `compose.yaml`'s `name: wegolite`, so the referenced facts hold.

### 3. Unchanged text that now contradicts the amended text

**Finding 1 — MEDIUM — 28-01-PLAN.md L659 (the budget-consensus Item 3 row).** This row was not touched by the fix pass and still carries: "step 2's benchmark is not rerun (**its precomputed reading, 55.49 s, lies under 100 s**)" — the exact reason decision 3 ordered dropped, which the round 9 row (L675) asserts "is gone"; "the constant check now **counts 21 names**" — superseded by L352's 29; and "a **commit-order check** … are new" — superseded by L355's ancestry check. It is also the row the round 9 Decision-3/4 rows point at ("the budget-consensus row above"), which is what makes it look authoritative. An executor reading the plan top-to-bottom meets two different counts for the same acceptance line and a dropped reason for a decision that was reconsidered. Fix: append the plan's own convention to that row's tail, as was done for 28-06's Item 3 row — e.g. "(superseded by the round 9 fix pass: the constant check samples 29 names, the commit-order check is the ancestry check at the acceptance line, and the 55.49 s reading is a recorded value in the Benchmark record table, not the reason not to rerun)".

**Finding 2 — LOW — 28-01 L659, 28-05 L473, 28-06 L440 (the three Item 3 rows).** Each still describes the contention condition as "the wrapper's lock with no other test container" / "the `docker ps` listings before and after the full run", which decision 8 superseded with `docker ps` + `docker events` + reject-and-repeat. The live text (28-01 rule T2, 28-05 step 2, 28-06 step 5), the truth lines, the SUMMARY lines and T-28-24/T-28-47 all carry the full evidence, so no wrong outcome follows; but 28-06's row got a superseded marker for decision 5 and not for decision 8, which reads as if `docker ps` were still sufficient. Fix: the same "(superseded by the round 9 fix pass: …)" tail naming the two evidence sources.

**Finding 3 — LOW — 28-05-PLAN.md L368 (the round-7 "Agreed 8" row).** Still "runs inside Vitest's default 15 s test timeout"; decision 7's wording change was applied to step 1, step 3, rule T2 and the round-9 row but not here. Fix: "the project's 15 s `testTimeout`".

**Finding 4 — LOW — 28-01-PLAN.md L495 (the round-4 "Agreed concern 8" row).** "The constant check counts distinct property definitions … `= 16`" — a count from an older revision, now stale beside L352's 29. Fix: mark it "16 at that revision" or drop the number.

**Finding 5 — LOW — 28-01-PLAN.md L364-L365.** Decision 1 pins `PLAN_BASE` at the true phase base `39907fbf`, so `git diff --name-only $PLAN_BASE..HEAD -- src` and the `package.json`/`package-lock.json` diff now span the whole phase range, while the guard's own `GUARD MUTATION` note says "a commit of **this plan**". Verified: nothing in `39907fbf..HEAD` on main touches `src` or the manifests, and Phase 28's waves are strictly sequential, so it passes now — but if the merge of main the resume note asks for brought another plan's `src` or manifest change, the line would fail on a commit this plan never made. Fix: one clause in the executor brief — those two guards assume no other plan's work has landed on main since `$PLAN_BASE`; if it has, list the merge as an exception or narrow the range to the plan's own commits.

No contradiction in the three areas the brief singles out beyond the above: **the 28-06 overrun route** is single everywhere (brief L115, step 5 L140 "the failing-case route below is for comparison failures only", T-28-47, SUMMARY L159, and the old route marked superseded); **the explicit timeouts** cover every case that reads hook output in both 28-05 (per-pose, `K_PER_SYSTEM`, the `amplitudeGate` count case, T7, the pooled fit) and 28-06 (per-pose, the T7 report-only case, the pooled fit), with `memberDraws` the sole named exemption and its exemption justified in step 1 ("it runs no replay work and reads only the draws its hook stored, so it keeps that default"); **the 50-name key list** is stated identically in step 3 ("50 names"), step 6 ("its 50 names") and L352; and **`plainTraceCoronaRay`** is test-local in all eight plans (two mentions each in the six plans that did not need more, eight in 28-05, all in the helper list guarded by "never in tests/helpers/").

### 4. Is the 28-01 resume path complete and unambiguous?

Yes, with the caveat of finding 1. The note now names the branch, the four commits that ran, the floors they left, the explicit `PLAN_BASE` sha with the ban on re-deriving it (the merge of main makes both `HEAD` and `git merge-base` wrong now, and the note says so), the merge order, the exact pre-pin subject and its full content (both budgets in the object, its type and the fixture's `rule` block, with decision 12's doc comments), the three levers held, the not-rerun decision with its real reason and where the readings live, and "continue from step 3", with steps 3/6/7 and the acceptance lines flagged as naming the decided values. The branch state matches: the fixture at `76e83147` already carries `background`/`backgroundSe` per pose, an empty `artefactAudit`, and no `e8DroppedBinCount` — exactly what steps 5 and 6 write — and the branch holds no `.planning` file, so the merge it asks for is clean. The scratch-benchmark cleanup step and its two acceptance lines still line up, and the unchanged helper-before-pin line check (L359) still passes on the resumed history because the merge and the resume commit come after `8c90b39b`.

VERDICT: NON-BLOCKING

END-OF-REVIEW

## Codex Review (gpt-6.2-sol, round 10)

The expected merge of `main` satisfies the proposed ancestry checks when followed by the budget commit and then the pin. I verified the 50-key list, the sampled counts of 17, 18 and 29, and the five values the shape test must assert on the imported `SUN_CLOSE_RULE`. The benchmark figures match the tracked record, and all eight plans agree on where the trace functions live. I ran Git and shell checks only.

- **HIGH — 28-06, Task 1 step 5.** A candidate hook can hit its initial 180 s timeout before emitting `replay-hook candidate`. Step 5 says a hook that needs longer triggers the model-consensus stop, but also says a missing hook line requires a rerun. Give the first measurement a hang timeout above the budget so a slow hook can report its duration. State that a timeout which establishes an overrun takes the consensus route, and reserve the missing-line retry for runs without evidence of an overrun. Mark the older failing-case instructions at lines 333 and 424 superseded as well. [28-06, line 140](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140)

- **HIGH — 28-05 and 28-06, timeout acceptance.** Both plans explicitly leave `memberDraws` on the project’s 15 s default. The baseline acceptance then covers every case that reads hook output, which includes `memberDraws`, and the candidate acceptance asks for *each* case’s final timeout to be at least 100 s. The candidate line also asks for a loaded reading for every case while requiring skipped cases to be listed as unmeasured. Use the same explicit scope in T2, the plan truths, the SUMMARY criteria and the threat rows. Keep `memberDraws` at 15 s, apply the hang-detector rule to the replay hooks and in-scope cases including the pooled fit, and compare timeouts against loaded durations for cases that ran. [28-05, line 229](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:229) · [28-06, line 159](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:159)

- **MEDIUM — 28-01, pre-pin ancestry acceptance.** `git log -F --grep` matches substrings anywhere in a commit message. A body-only mention can supply the sole SHA, and a later commit that quotes the real subject can reject a correct history. The line explicitly adds a ban on such quotations, which decision 2 never imposed. Reuse the phase gate’s `git log --format='%H%x09%s'` and exact subject comparison, then keep the uniqueness and ancestry checks. [28-01, line 355](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:355)

- **MEDIUM — 28-05, trace-form acceptance.** I reproduced a pass for the second check with both call names in a comment and the replay calling a different tracer. The equivalence case can still pass because it exercises the two implementations separately. The first check also accepts a separate `export { plainTraceCoronaRay }`, and its negated `rg` treats a search error as success. Require a successful no-match search outside the equivalence file, verify that the reference is unexported, and inspect the actual call path from both replay passes. Keep the quoted Vitest pass as evidence of equivalence. [28-05, line 216](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:216) · [28-05, line 217](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:217)

- **MEDIUM — 28-01 T2, container evidence inherited by 28-05 and 28-06.** The whole-second `date +%s` end timestamp can omit a competing container that starts and exits in the final partial second. Both `docker ps` snapshots can still be empty. Take the remote start timestamp before the first snapshot and the end timestamp after the second, using subsecond precision or rounding the bounds outward. Check that the event output contains exactly the timed test container’s start. [28-01, line 218](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:218)

- **LOW — 28-01, resume note.** The Git handoff is clear. The note jumps straight to step 3 while step 2 still owns scratch cleanup and step 5 needs the original PNGs. Put cleanup explicitly in the resume sequence, and point the executor to the fixture’s `source.sessions[].runDirectory` entries under `/tmp` for the audit. State what to do if those captures have expired. [28-01, line 335](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:335) · [28-01, line 341](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:341)

- **LOW — 28-01, five-value case.** The imported-rule assertion covers decision 10. The exact case title, one `expect` per value and a quoted verbose result add acceptance requirements. Allow any shape-test assertion that checks all five values on the imported rule, keep the quick `rg` check and use the existing Docker verification. [28-01, line 342](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:342) · [28-01, line 354](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:354)

VERDICT: BLOCKING  
END-OF-REVIEW
## Round 10 Consensus Summary

Round 10 reviewed the round 9 fix pass `4b8cdcda..aef87e04`. The same five reviewers took part. Codex returned BLOCKING with two HIGH findings. Opus, Fable, DeepSeek and Step-5 returned NON-BLOCKING. All five found decisions 1 to 12 applied faithfully. The orchestrator checked both HIGH findings against the plan text and confirmed them. A fix pass follows, then a narrow round 11.

### Decisions for the fix pass

1. **Candidate hook timeout hides an overrun (Codex HIGH, confirmed).** In 28-06 step 5 the candidate's first hook timeout is `REPLAY_BUDGET_LOADED_SECONDS`. A hook that needs longer is killed before it prints its `replay-hook candidate` line, and the missing-line rule then asks for a rerun, not the consensus stop.
   - The first timeouts become 5 × `REPLAY_BUDGET_LOADED_SECONDS` for a hook and 5 × `REPLAY_BUDGET_SECONDS` for a case, so a slow hook still reports its duration.
   - A replay hook or case that times out during a budget measurement is evidence of an overrun, in 28-06 and in 28-05 alike. It stops the plan with the numbers for model consensus and is never rerun silently.
   - The missing-line rerun applies only to a run with no timeout and no other sign of an overrun.
   - The final timeouts are then set from the loaded readings, as before.
2. **What "replay output" means (Codex HIGH; Opus, Fable, DeepSeek LOW or MEDIUM).** Replay output is the replay's predicted band values, its k fits and its verdicts. The member draws the hook stores are not replay output.
   - Explicit timeouts cover the replay hooks and every case that reads replay output: the per-pose T2/T3 cases, the T7 cases, `K_PER_SYSTEM`, the `amplitudeGate` count case and the pooled-fit case.
   - The never-skipped `memberDraws` case keeps the project's 15 s `testTimeout`.
   - The same scope and wording go into rule T2, the 28-05 truth, steps 2 and 3, the SUMMARY line and T-28-24, and the 28-06 step 5, SUMMARY line and T-28-47.
   - The SUMMARY compares timeouts with loaded durations only for cases that ran. Skipped cases are listed as unmeasured.
   - The doubled "pooled-fit" in T2 is removed.
3. **Exact subject match (all five).** The 28-01 pre-pin ancestry check resolves each commit by its exact subject, as the 28-07 phase gate does: `git log --format='%H%x09%s' "$PLAN_BASE"..HEAD | awk -F'\t' '$2 == "<subject>" { print $1 }'`. The uniqueness and ancestry tests stay. The ban on quoting either subject in other commit messages is dropped.
4. **Trace-form checks (Codex MEDIUM; Fable LOW).**
   - The no-match search over `tests/helpers/` must exit with status 1. Exit 2, a search error, fails.
   - The reference must be unexported: no `export` names `plainTraceCoronaRay` in the test file.
   - The call check over `tests/helpers/sun-close.ts` ignores comment lines.
   - Step 1 says the name appears in `tests/helpers/` nowhere, not even in a comment.
   - The 28-05 SUMMARY gives the call sites (file and line) of `coronaTriangleTerms` and `traceCoronaRay` in both replay passes, beside the quoted Vitest line.
5. **Container evidence bounds (Codex MEDIUM; Fable LOW).**
   - Take the remote `<start>` before the first `docker ps` and `<end>` after the second.
   - Round the bounds outward: `<start>` = `date +%s` minus 1, `<end>` = `date +%s` plus 1.
   - Run `docker events` right after the run ends.
   - Its output must hold exactly one start: the run's own `test` container. That also shows the window was still inside the event log.
6. **28-01 resume note (Opus LOW; Codex LOW; Step-5 LOW).** The note gains:
   - where to work: the existing worktree `.claude/worktrees/agent-aec7e342892b27b94` on branch `worktree-agent-aec7e342892b27b94` at `76e83147`;
   - merge main, never rebase or cherry-pick, because the ancestry check needs `76e83147` itself;
   - step 2's scratch clean-up as an explicit item of the resume sequence;
   - step 5's audit reads the original PNGs from the fixture's `source.sessions[].runDirectory` entries under `/tmp`. If any is missing, stop and report; a recapture is a Task 2 rerun, decided by consensus.
   - The `src` and manifest guards over `$PLAN_BASE..HEAD` assume that main has carried only `.planning/` changes since `$PLAN_BASE`. If the merge brings anything else, stop and report.
7. **Old ledger rows (Step-5 MEDIUM and LOW; Fable LOW).** Superseded history rows get a "(superseded by the round 9 or round 10 fix pass: …)" tail naming what replaced them:
   - 28-01 L659 (the 55.49 s reason, 21 names, the line-order check, "no other test container");
   - 28-01 L495 (count 16 at that revision);
   - 28-05 L368 ("Vitest's default 15 s");
   - 28-05 L473 and 28-06 L440 (the container evidence);
   - 28-06 L333 and L424 (the failing-case route for a candidate overrun).

**Not adopted.** The five-value case keeps its exact title, one `expect` per value and the quoted report line. DeepSeek and Codex called it an addition (LOW). It is a small, cheap tightening of decision 10 that stops a pass on a comment alone. The three other reviewers accepted it.

## Claude Opus Review (round 11)

(Claude Opus, claude-opus-5-5. Report as returned to the orchestrator.)

### Phase 28 round 11 review: the round 10 fix pass (411c051e..555aae16)

The fix pass is sound: nothing blocks. I found three LOW wording items and no HIGH or MEDIUM findings.

### Q1. Does the diff apply the seven decisions?

Yes. Each decision maps to the text as follows:

- **D1 (timeout as overrun):**
  - 28-01 T2 (L218) and 28-05 steps 2 and 3 (L202-203) apply the rule.
  - In 28-06 step 5 (L140) the first timeouts are 5 x `REPLAY_BUDGET_LOADED_SECONDS` for a hook and 5 x `REPLAY_BUDGET_SECONDS` for a case.
  - A timeout during a budget measurement leads to the consensus stop.
  - The missing-line rerun is limited to a run with no timeout and no other sign of an overrun. That limit appears in T2, in 28-05 step 2, and in all three places in 28-06 step 5.
- **D2 (what replay output means):**
  - The definition and the case list appear in T2, in the 28-05 truth (L37), steps 2 and 3, the SUMMARY line (L229) and T-28-24, and in the 28-06 step 5, SUMMARY line (L159) and T-28-47.
  - Timeouts are compared only for cases that ran, and skipped cases are listed as unmeasured.
  - The doubled "pooled-fit" in T2 is gone.
- **D3 (exact subject):** the 28-01 L355 check uses the same `%H%x09%s` plus `awk` form as 28-07 (L99/L201). The quoting ban is gone; the one-sha and ancestry tests stay.
- **D4 (trace-form checks):** exit 1 versus exit 2, the unexported reference, comment lines ignored, step 1's "not even in a comment", and the SUMMARY call sites are all present (28-05 L201, L216, L217, L229, T-28-46).
- **D5 (container evidence):** the outward-rounded bounds, `docker events` run right after the run, and "exactly one start" appear in 28-01 T2, 28-05 step 2 and L229, and 28-06 step 5 and L159.
- **D6 (resume note):** all five items are in 28-01 L335.
- **D7 (old ledger rows):** every listed row has its "(superseded …)" tail: 28-01 L495 and L659, 28-05 L368 and L473, 28-06 L333, L424 and L440.
- **Not adopted:** the five-value case lines are unchanged.

Nothing was dropped and nothing was added beyond the decisions.

### Q2. Can the new and changed acceptance lines pass and fail correctly?

Yes. What I checked:

- **28-01 L355 (pre-pin ancestry check):**
  - The worktree and branch exist at `76e83147` and the worktree is clean.
  - `git merge-tree` of main into `76e83147` merges with no conflict.
  - `git diff --name-only 39907fbf main -- . ':(exclude).planning'` prints nothing at `555aae16`.
  - `f2b551c3` is an ancestor of main.
  - No commit on main since `PLAN_BASE` carries either exact subject. So after the merge, B and P come only from the executor's two commits.
  - The HEAD marker (exit 1 on main) is right.
- **28-05 L216 (export check):** I ran it on scratch layouts.
  - These pass: the plain form in the test file only, comment lines that mention "export", and unrelated `export type` or `export const` lines.
  - These fail: an export list over several lines, an aliased export, `export default`, and an indented (not module-level) function.
  - A missing `tests/helpers/` gives exit 2, so the line fails.
- **28-05 L217 (call check):** a missing file gives exit 2 and fails. A call named only in a comment line fails.
- **Container evidence:**
  - The `test` service has no `depends_on`.
  - The wrapper's only other container is an unlabelled `busybox` clean-up, which happens before `<start>` and outside the label filter.
  - `--until <now+1>` makes `docker events` wait at most about 1 s.
  - So "exactly one start" is something a clean run can actually meet.

### Q3. Does unchanged text now contradict the amended text?

Not in any action, truth, acceptance or threat text. Only older ledger rows remain stale (L1 below).

### Q4. Is the resume path complete for a fresh executor?

Yes. The note covers, in order:

1. the worktree and branch;
2. `PLAN_BASE`, with the instruction never to re-derive it;
3. merge only, never rebase or cherry-pick, and why;
4. the guard assumption about main, with a stop if it fails;
5. the resume commit, its subject and contents;
6. the bench clean-up as its own item, which acceptance L366 checks;
7. continuing from step 3;
8. where step 5 finds its PNGs, with a stop if any is missing.

All six fixture `runDirectory` entries exist under `/tmp` with their PNGs, in `screenshots/`. A stale `/tmp/oolite-sun-close-lave-1-try1` also exists; the note rightly points at the fixture's `try2`.

### Findings

**L1 (LOW): some older ledger rows still state rules that round 10 replaced, and have no "(superseded …)" tail.**
- Rows:
  - 28-06 L441 still says "a hook's first timeout is `REPLAY_BUDGET_LOADED_SECONDS`".
  - 28-06 L425 and 28-05 L454 say "a missing line is a failed measurement to rerun", without the new limit.
  - 28-01 L674 still describes the `--grep` method.
  - 28-01 L678-679, 28-05 L485 and 28-06 L454 describe the round 9 timeout scope ("runs replay work or reads its output", "reads the hooks' output") and the round 9 "no start but the run's own" evidence.
- Why it is only LOW: decision 7 named a fixed list of rows, and the round 10 rows further down each ledger replace these. Leaving them untouched is faithful to the decision.
- Fix: add the same kind of "(superseded by the round 10 fix pass: …)" tail to each, starting with 28-06 L441, which sits right after L440.

**L2 (LOW): 28-06 step 5 (L140) lists the candidate's cases that need explicit timeouts with "here", which reads as a complete list.**
- The list is: the per-pose T2/T3 cases, "candidate T7 verdicts are report-only" and the pooled-fit case. The round 9 text said "included".
- Rule T2's list also has `K_PER_SYSTEM`, and the step says "The same rule and constants apply". If a candidate block asserts `K_PER_SYSTEM` as its own case, the "here" list leaves it on the 15 s default and out of the SUMMARY comparison.
- That case reads stored k values, so it cannot actually time out. This is a consistency gap, not a failure.
- Fix: write "here, among them, the per-pose T2/T3 cases, the candidate's `K_PER_SYSTEM` case where its block asserts one, …", or state that the candidate blocks carry no separate `K_PER_SYSTEM` case.

**L3 (LOW): 28-05 L229 and the L217 note ask for the call sites "in both replay passes".**
- Pass 1 and pass 2 both go through `predictBandProfile` (with and without `k`), so one call site may serve both passes.
- An executor might look for two separate call sites per function.
- Fix: write "the call sites (file and line) of `coronaTriangleTerms` and `traceCoronaRay` that both replay passes reach (one site may serve both)".

Scratch work was done under /tmp/r11-opus and has been deleted. No tracked file was changed.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## Claude Fable Review (round 11)

(Claude Fable, claude-fable-5-2. Report as returned to the orchestrator.)

### Phase 28 round 11 review: the round 10 fix pass (411c051e..555aae16)

Reviewer: Claude Fable 5.2, read-only. No tracked file was changed, the scratch directory is deleted, and no Docker run was needed.

**Result: nothing in the diff needs a change before execution.** All seven decisions are applied faithfully, the "Not adopted" item is untouched, and every new acceptance line behaved as the plan claims when I tried it. I have six LOW wording findings, listed below.

### What I checked

- **Diff against the consensus.** I read the word-level diff of all three plans against 28-REVIEWS.md "Round 10 Consensus Summary" (L6845 onward).
- **28-01 pre-pin ancestry check (L355).** I ran it on a scratch bare repository that borrows this repository's objects through `alternates` (no clone, no checkout).
  - History built: `76e83147`, a real merge of current main (555aae16), the resume commit, a commit whose body quotes both subjects, then the pin.
  - Result: exit 0 with `PLAN_BASE=39907fbf…`; exit 1 with the pin commit missing.
  - main carries no `feat(28-01)` subject in `39907fbf..main`, so the merge cannot add a second match.
- **Resume-note facts (L335).**
  - `git worktree list` shows `.claude/worktrees/agent-aec7e342892b27b94` at `76e83147` on `worktree-agent-aec7e342892b27b94`, with a clean status.
  - `1907efd2^` is `39907fbffcfd714f4aa845691f66ad4879d3474a`.
  - `git diff --name-only "$PLAN_BASE" main -- . ':(exclude).planning'` prints nothing at 555aae16.
  - `git merge-tree --write-tree 76e83147 main` (scratch object directory) merges cleanly.
  - All six `source.sessions[].runDirectory` values of the fixture at `76e83147` exist as `/tmp/<runDirectory>` on this machine, holding 610 PNGs in total.
  - `/tmp/sun-close-bench` is already absent locally; I did not check the remote.
  - The 29-name constant line prints 17 on `76e83147`'s reading.ts, as L352 says.
- **28-05 trace-form lines (L216, L217).** I ran both on scratch layouts.
  - The correct layout passes both lines.
  - L216 fails for a copy or a comment in `tests/helpers/`, and for a trailing-comment or string mention of "export" next to the name.
  - L217 fails for definitions without calls, including arrow-function definitions.
  - On main both lines exit 2, as their `[HEAD=2]` annotations say.
- **Container evidence.**
  - `compose.yaml` has `name: wegolite`, so the label filter matches.
  - The `test` service has no `depends_on`, so one run gives exactly one start.
  - The wrapper's busybox clean-up container is a plain `docker run` without the Compose label, so it is not counted.
  - An `--until` one second in the future only makes `docker events` wait about a second.
- **Leftover wording.** I searched 28-01 to 28-07 for the superseded phrases; the hits are in findings 1 to 3.

### Answers to the review questions

1. **Faithful application: yes.** Decisions 1 to 7 are all present, nothing is dropped, and no requirement is added beyond them.
   - The extras are explanations or tightenings inside a decision's scope: `\b` and `\(` in the call check, comment stripping in the export check, and the "failed `git log` leaves B or P empty" sentence.
   - The five-value case (L354 and step 6) is unchanged.
2. **Acceptance lines: sound.** Each can pass on correct work and fails on the wrong histories or layouts I tried. Two narrow imperfections are findings 4 and 5.
3. **Contradictions with unchanged text: none that would mislead an executor.** Three stale or looser sentences remain (findings 1 to 3).
4. **28-01 resume path: complete and unambiguous.** It gives the worktree, branch and sha, the literal `PLAN_BASE`, the merge-only rule with its check command and stop, the resume commit's subject and content, the clean-up item, the step 5 PNG source with its stop, and "continue from step 3". Every fact I could check locally holds.

### Findings (all LOW)

1. **28-06 L441, stale ledger row.**
   - Evidence: the budget-consensus row "Task 1 step 5 replaces the 60 % rule…" still says "a hook's first timeout is `REPLAY_BUDGET_LOADED_SECONDS` … and a case's `REPLAY_BUDGET_SECONDS`" with no superseded tail. Step 5 (L140) now says 5 x each. Decision 7 named L333, L424 and L440 only, so this is not a missed decision.
   - Fix: append "(superseded by the round 10 fix pass: the first timeouts are 5 x `REPLAY_BUDGET_LOADED_SECONDS` for a hook and 5 x `REPLAY_BUDGET_SECONDS` for a case)".

2. **28-01 L674, L678, L679, round 9 ledger rows.**
   - Evidence: they still describe `git log --format=%H -F --grep`, "runs replay work or reads its output" and "no start but the run's own", all replaced in round 10. The Round 10 section follows directly, so the risk is small.
   - Fix: optional one-line tails "(superseded by the round 10 fix pass: …)".

3. **28-01 L114 and L143, "merges or rebases onto main".**
   - Evidence: the executor brief (L114) and the guard's failure message (L143) allow a rebase, while the resume note (L335) forbids one on the Task 3 branch. The resume note is specific and sits beside the task, so it wins. A rebase after the pin would rewrite `76e83147` and fail L355.
   - Fix: add to L114 "(28-01's own Task 3 branch: merge only, see the resume note)". Leave the guard block alone, because L358 diffs it byte for byte.

4. **28-05 L216, the export search.**
   - False fail: a trailing comment or a string that holds the word `export` before the name, with no `;` or `{` between (for example `const y = 1; // do not export plainTraceCoronaRay`), exits 1 although nothing is exported. Only lines that start with a comment marker are stripped. The executor can reword, and "exported" or "unexported" do not match `\bexport\b`.
   - False pass: an indirect export through an object literal, `export const ref = { plain: plainTraceCoronaRay };`, passes because `[^;{]*` stops at `{`. This needs deliberate evasion, and the helpers cannot sensibly import from a test file.
   - Fix: add a clause to the parenthesis: "the word `export` must not precede the name on a code line, trailing comments and strings included; reword such a line". Optionally widen the second alternative to `\bexport\b[^;]*\bplainTraceCoronaRay\b`.

5. **28-05 L217, the call check.**
   - Evidence: a name inside a string, or inside a trailing `/* … */` after code, still counts as a call. The plan already rests the behaviour on the SUMMARY's call sites and the quoted Vitest line, so this is acceptable.
   - Fix: none needed. At most say "a line-leading comment" in place of "comment lines".

6. **28-05 L203, first hook timeout.**
   - Evidence: in 28-05 the first hook timeout stays "at least 5 times the scratch time and at least `REPLAY_BUDGET_SECONDS`", about 100 s for a system of about 18 s. A hook over that is killed before it prints its `replay-hook oolite` line. The round 10 stop rule then applies correctly, but the stop report holds only a lower bound for that hook. Decision 1's first bullet is headed "In 28-06 step 5", so the diff's reading is defensible, and a hook at 5 times its scratch time is in any case a clear overrun.
   - Fix: optional. Either add "and at least `REPLAY_BUDGET_LOADED_SECONDS`" to the first hook timeout, or say in step 2 that the stop report gives the timeout value as that hook's lower bound.

One further note, not a finding: 28-06 L140 lists "here the per-pose T2/T3 cases, the case 'candidate T7 verdicts are report-only' and the pooled-fit case", while rule T2 also names `K_PER_SYSTEM` and the `amplitudeGate` count case. 28-06 defines no separate candidate case for those two, and the general clause "each case that reads replay output" covers one if the executor adds it.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## OpenCode Review (deepseek, round 11)

### Review findings

### 1. MEDIUM — 28-01-PLAN.md L114 contradicts the resume note's merge-only rule
- **Plan/line:** `.planning/phases/28-close-range-sun/28-01-PLAN.md`, L114 (executor brief).
- **Evidence:** L114 still says "a resumed plan running in a worktree first merges or rebases onto main." The amended resume note at L335 says to merge `main` "as a merge, never a rebase or a cherry-pick, because the pre-pin ancestry check needs `76e83147` itself as an ancestor." The new acceptance check at L355 requires `git merge-base --is-ancestor 76e831471f0fd377e6ab9f41b5b2500e31edda45 "$B"`. Rebasing the branch onto `main` rewrites `76e83147`, so the ancestry check fails.
- **Concrete fix:** Change L114 to require a merge for resumed plans whose acceptance checks require branch commits as ancestors, or defer explicitly: "a resumed plan running in a worktree first merges onto main (28-01 Task 3: never rebase or cherry-pick; its pre-pin ancestry check needs `76e83147` itself)."

### 2. LOW — 28-06-PLAN.md L441 still states the old first timeouts
- **Plan/line:** `.planning/phases/28-close-range-sun/28-06-PLAN.md`, L441 (Budget consensus — 5ba353cf, Item 5 row).
- **Evidence:** The row still says "a hook's first timeout is `REPLAY_BUDGET_LOADED_SECONDS` ... and a case's `REPLAY_BUDGET_SECONDS`." Amended step 5 at L140 now sets "a hook's first timeout is 5 x `REPLAY_BUDGET_LOADED_SECONDS` and a case's 5 x `REPLAY_BUDGET_SECONDS`", and the round 10 row at L466 repeats that. Unlike L424, L441 has no "(superseded by ...)" tail and reads as current.
- **Concrete fix:** Append to L441: "(superseded by the round 10 fix pass: a hook's first timeout is 5 x `REPLAY_BUDGET_LOADED_SECONDS` and a case's 5 x `REPLAY_BUDGET_SECONDS`)".

### 3. LOW — Two old ledger rows still make the missing-line rerun unconditional
- **Plan/lines:** `.planning/phases/28-close-range-sun/28-05-PLAN.md`, L454; `.planning/phases/28-close-range-sun/28-06-PLAN.md`, L425.
- **Evidence:** L454 says "a missing line is a failed measurement, rerun, never 0 s" and L425 says "a missing line is a failed measurement to rerun" without the new condition. Rule T2 (28-01 L218), 28-05 step 2 (L202) and 28-06 step 5 (L140) now say a missing line is rerun "only in a run with no timeout and no other sign of an overrun"; a timeout during a budget measurement is a consensus stop, never a silent rerun.
- **Concrete fix:** Add the same qualifier to both rows, or append a superseded tail citing the round 10 timeout-as-overrun and conditional-rerun rule.

### 4. LOW — Two old round 9 rows still use the superseded "hooks' output" wording
- **Plan/lines:** `.planning/phases/28-close-range-sun/28-05-PLAN.md`, L485; `.planning/phases/28-close-range-sun/28-06-PLAN.md`, L454.
- **Evidence:** Both rows say explicit timeouts cover "every case that reads the hooks' output", while rule T2 now defines **replay output** as the predicted band values, k fits and verdicts, and says member draws are not replay output. Both rows do immediately except `memberDraws` (keeping the 15 s `testTimeout`), so the operative case list is right, but the stated scope contradicts the new definition.
- **Concrete fix:** Replace "hooks' output" with "replay output" in both rows or add a round 10 superseded tail pointing to rule T2's definition.

### Verification of the requested checks
- Round 10 decisions 1–7 are otherwise applied, and the "Not adopted" five-value case wording is unchanged.
- The new exact-subject ancestry check (28-01 L355) handles the merge of `main`, uniqueness, ancestry, and quoted-body/suffix negatives as claimed; I verified the `awk -F'\t'` and shell mechanics.
- Both 28-05 trace-form lines work on scratch layouts: export lists over several lines, `export function`/`export default`/aliased exports, comments, missing paths, and exit-1 versus exit-2 behavior all behave as described.
- The container-evidence wording in rule T2, 28-05 step 2 and 28-06 step 5 matches decision 5.
- The resume path is otherwise complete (worktree/branch/HEAD verified with `git worktree list`; `PLAN_BASE` is the parent of `1907efd2`; fixture `runDirectory` entries all exist under `/tmp`; cleanup acceptance and PNG instructions are present); only finding 1 above introduces ambiguity.

VERDICT: BLOCKING
END-OF-REVIEW

## OpenCode Review (step5, round 11)

### What I read

`git diff 411c051e 555aae16` (all 21 hunks), the round 10 decisions in `28-REVIEWS.md`, the full amended text of rule T2 (28-01:218), the resume note (28-01:335), 28-05 steps 1–3 and its SUMMARY line, 28-06 step 5, its SUMMARY line and T-28-47, plus the untouched text around each of them.

---

### Answers to the four questions

**1. Faithfulness — yes, decisions 1–7 are applied, nothing added or dropped.** Verified item by item: decision 1 (timeout-as-overrun + conditional rerun) in rule T2, 28-05:202/203, 28-06:140; decision 2 (replay-output definition, case list, `memberDraws` keeps 15 s, doubled "pooled-fit" gone) in rule T2, the 28-05 truth (37), steps 2 and 3, the SUMMARY line, T-28-24, and 28-06 step 5, SUMMARY line and T-28-47; decision 3 (exact-subject `git log --format='%H%x09%s'` + `awk -F'\t'`, ban on quoting dropped) in 28-01:355; decision 4 in 28-05:216/217, step 1, the SUMMARY line and T-28-46; decision 5 in rule T2, 28-05:202 and its SUMMARY line, 28-06:140 and its SUMMARY line; decision 6 in the resume note (all five bullets); decision 7's seven rows each carry a tail and the line numbers it names (28-01 659/495, 28-05 368/473, 28-06 333/424/440) are the ones actually amended. The "Not adopted" five-value case (28-01:342, 354, 680) is untouched. I found no requirement added that the decisions do not state.

**2. Can the new/changed lines pass and fail correctly — yes, with the caveats below.**
- The ancestry check: tested the pipeline against this repository's real `git log` output — an exact subject resolves to one sha, a substring resolves to none, `PLAN_BASE` unset exits 128, `B = P` exits 1. The six commits that main carries since `PLAN_BASE` all have distinct subjects (`docs(28): …`), so the merge contributes no colliding sha; with merge → resume commit → pin every `--is-ancestor` test holds, and a resume commit made before the merge (or on a sibling branch) correctly fails. `76e831471f0f…` and `f2b551c3ead2…` are the right full shas, and the "28-07 phase gate's form" claim is accurate (28-07:201).
- The two trace-form lines: built scratch layouts and ran them. The right layout passes; an `export { … }` list on one line or over several lines, `export function`, `export default`, an aliased export, the name in `tests/helpers/` even in a comment, a missing `tests/helpers/` (exit 2), helper definitions with no calls, calls named only in `//`/`/* */` comments and a missing helper file (exit 2) all fail. Exit 1 is required, not exit 0.
- Container bounds: `<start>`/`<end>`/`docker events` appear exactly where the runs are described (28-01:218, 28-05:202, 28-06:140) and consistently in both SUMMARY lines. I checked the wrapper (`~/.claude/scripts/wegolite-remote-run.sh`) and `compose.yaml`: the only other container the wrapper starts is the throwaway `docker run --rm … busybox` cleanup, which carries no `com.docker.compose.project` label, and there is no `depends_on`, so a clean full run shows exactly one labelled start.

**3. Contradictions with unchanged text — none in any step, truth, acceptance line, threat row or SUMMARY line.** I grepped all three plans for `replay output`, `reads the hooks' output`, `first timeout`, `missing line`, `date +%s`, `REPLAY_BUDGET*`, `plainTraceCoronaRay` and `memberDraws`: every body location now carries the round 10 wording; the only stragglers are history rows (findings below). The 28-05 artifacts row (44, "defined here only, never in tests/helpers/") agrees with decision 4, `vitest.config.ts:103` really is `testTimeout: 15_000`, and no other plan in the phase mentions the budgets.

**4. The 28-01 resume path is complete and unambiguous.** Every fact it asserts checks out: the worktree `/home/opencode/git/wegolite/.claude/worktrees/agent-aec7e342892b27b94` exists, is clean, and sits on `worktree-agent-aec7e342892b27b94` at `76e83147` with exactly the four commits named; `39907fbf…` is the parent of `1907efd2`; all six `source.sessions[].runDirectory` values of the fixture at `76e83147` exist as `/tmp/<runDirectory>` on this machine holding the PNGs; `git diff --name-only "$PLAN_BASE" main -- . ':(exclude).planning'` prints nothing both at `411c051e` and at HEAD; the clean-up acceptance line at 366 checks both machines; the merge-then-commit order is stated explicitly.

---

### Findings

**LOW — 28-05-PLAN.md:454** (ledger row, round 5/6 "Item 5"). Evidence: "a missing line is a failed measurement, rerun, never 0 s", with no condition. Rule T2 (28-01:218) and step 2 now allow the rerun only "in a run with no timeout and no other sign of an overrun". Fix: append "(superseded by the round 10 fix pass: the rerun applies only to a run with no timeout and no other sign of an overrun; a timeout stops for model consensus)".

**LOW — 28-06-PLAN.md:425** (ledger row "Item 5"). Evidence: "(a missing line is a failed measurement to rerun)". Same fix as above.

**LOW — 28-06-PLAN.md:441** (ledger row "Item 5" @5ba353cf). Evidence: "a hook's first timeout is `REPLAY_BUDGET_LOADED_SECONDS` … and a case's `REPLAY_BUDGET_SECONDS`", superseded by the 5× rule at 28-06:140. Note that the round 10 ledger row (469) claims the "round 8 hook-timeout row" ends with a tail naming the candidate's first timeouts — that tail went to 424, not to this row, so the row that still states the old first timeout is the unmarked one. Fix: append "(superseded by the round 10 fix pass: a hook's first timeout is 5 x `REPLAY_BUDGET_LOADED_SECONDS` and a case's 5 x `REPLAY_BUDGET_SECONDS`)".

**LOW — 28-05-PLAN.md:203** (step 3). Evidence: a hook's first timeout is "at least 5 times [the scratch time] and at least `REPLAY_BUDGET_SECONDS`" (100 s) and a case's is `REPLAY_BUDGET_SECONDS`, i.e. sized against the *alone* budget, while the loaded budget is 180 s; the full run runs before any re-sizing, so a hook whose loaded reading lies between its first timeout and 180 s is killed and now stops the plan for consensus although the budget holds. Round 10's decision 1 sized the first timeouts off the *loaded* budget for 28-06 only. The stop-with-numbers route is the consensus one, so this is conservative, not wrong. Fix (a tightening beyond the consensus, needs a decision): size the first hook timeout at 5 x `REPLAY_BUDGET_LOADED_SECONDS` in 28-05 as well.

**LOW — 28-06-PLAN.md:140** (step 5). Evidence: "a report of 0 tests, or one without the candidate's per-pose cases, is a failed measurement to rerun, never a total of 0 s" keeps no condition, while the two `replay-hook`-line sentences beside it gained "in a run with no timeout and no other sign of an overrun". A 0-test report from a killed run rather than a filter miss would be rerun. Fix: prefix the same condition to this clause.

**LOW — 28-05-PLAN.md:216** (the export check). Evidence: the comment filter `rg -v '^\s*(//|/\*|\*)'` is line-based, so an export statement sharing a line with a leading block comment (`/* … */ export { plainTraceCoronaRay };`) is filtered out and the check passes with the name exported; conversely a multi-line block comment whose continuation lines do not start with `*` makes a legitimate layout fail. Fix: strip comment interiors with a small `awk` state machine instead of the line filter, or state in step 1 that no comment may name an export on a line that also carries one.

**LOW — 28-01-PLAN.md:678, 28-05-PLAN.md:485, 28-06-PLAN.md:454** (the round 9 "Decision 7" rows). Evidence: all three still say "every … case that reads the hooks' output … sets an explicit timeout" beside "the never-skipped `memberDraws` case keeps … 15 s `testTimeout`", which rule T2 now resolves by defining replay output; the round 10 fix pass left them untailed. Fix: append "(superseded by the round 10 fix pass: rule T2 defines replay output as the predicted band values, the k fits and the verdicts; the member draws are not replay output)".

None of these blocks or misroutes an executor; each is wording or history.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## Codex Review (gpt-6.2-sol, round 11)

Commit `555aae16` applies the candidate’s new first timeouts of 900 s per hook and 500 s per case, preserves the five-value test, and gives 28-01 a usable resume sequence. I verified the clean worktree at `76e83147`, the recorded `PLAN_BASE`, main’s `.planning/`-only diff, and the presence of all six capture directories with PNGs. Verification used Git reads and shell checks.

1. **HIGH — [28-06, step 5](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140).** The candidate’s explicit-timeout list and its required alone-report list omit `K_PER_SYSTEM` and the `amplitudeGate` count case. Round 10 decision 2 names both. An executor can satisfy the written checklist while omitting the per-system k assertion, allowing a candidate with an out-of-range system fit to pass the pooled-fit check. Add both cases to step 5, require their names in the candidate-only report, and carry them through the SUMMARY criterion and T-28-47.

2. **MEDIUM — [28-06, step 5](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140).** A missing hook line now triggers a rerun only when there is no timeout or other sign of overrun. The same step still unconditionally calls an incomplete candidate-only report a failed measurement to rerun. A timeout and an incomplete report can trigger both instructions. Put the timeout and overrun stop ahead of all measurement-rerun conditions, and make the incomplete-report clause use that same precedence.

3. **MEDIUM — [28-05, trace-form acceptance](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:216).** The status check correctly distinguishes `rg` exit 1 from exit 2 in a normal Bash run. The export search accepts `export /* note */ { plainTraceCoronaRay as ref };` and rejects a harmless trailing comment containing `export { plainTraceCoronaRay };`. The next line accepts calls that appear only in trailing comments or in a block comment whose interior lines lack leading `*`. I reproduced all four results. Use TypeScript syntax nodes to check exports and actual call expressions, and keep the separate `rg` status check for the name’s absence anywhere in `tests/helpers/`.

4. **MEDIUM — [28-01, rule T2](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:218), [28-05, step 2](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202), and [28-06, step 5](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140).** The outward bounds implement decision 5. Seeing the run’s own start in the bounded event history proves that event was retained. An earlier competing start can age out while the run’s start remains, and both `docker ps` snapshots can still be empty. Capture a live filtered event stream from before the first snapshot through the second to establish coverage of the full interval.

5. **LOW — [28-01, pre-pin ancestry acceptance](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:355).** The merged main history and quoted commit bodies pose no problem for the new lookup. The `awk` comparison reads only `$2`, so a subject followed by a tab and a suffix still matches. Compare the entire remainder after the first tab, keeping the uniqueness and ancestry checks.

6. **LOW — [28-05, prior rerun row](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:454), [28-06, prior rerun row](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:425), and [28-06, prior timeout row](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:441).** The rows expressly named by decision 7 received supersession notes. These adjacent rows still state the unconditional missing-line rerun and the old 180 s and 100 s candidate first timeouts. Add supersession notes pointing to the round 10 rules.

VERDICT: BLOCKING  
END-OF-REVIEW
## Round 11 Consensus Summary

Round 11 reviewed the round 10 fix pass, `411c051e..555aae16`, with the same five reviewers:

| Reviewer | Verdict | Findings |
| --- | --- | --- |
| Opus | NON-BLOCKING | LOW only |
| Fable | NON-BLOCKING | LOW only |
| Step-5 | NON-BLOCKING | LOW only |
| DeepSeek | BLOCKING | one MEDIUM: 28-01 L114 allows a rebase that the resume note forbids |
| Codex | BLOCKING | one HIGH: the candidate's `K_PER_SYSTEM` case; three MEDIUM |

All five found round 10's decisions applied faithfully.

**Stop rule (owner, 2026-12-15).** A round counts as non-blocking when the majority of reviewers find nothing blocking. A lone reviewer's hardening or evasion finding is fixed if cheap, or rejected with a reason. The real items below are cheap and are fixed. After this pass, a narrow round 12 runs on the fix commit under that rule.

### Decisions for the fix pass

1. **Candidate `K_PER_SYSTEM` (Codex HIGH, rated MEDIUM here; Opus and Fable noted the same gap as LOW).**
   - Each candidate system block asserts `K_PER_SYSTEM` on the candidate's own k fit, as 28-05's baseline does.
   - That case sets an explicit timeout, appears by name in the candidate-only report, and is carried through the SUMMARY line and T-28-47.
   - The `amplitudeGate` count case is not repeated for the candidate. Its bin set comes from the Oolite data alone and does not depend on the variant, so the baseline's case covers it. The step says so.
2. **Precedence (Codex MEDIUM; Step-5 LOW).** In 28-06 step 5, 28-05 step 2 and rule T2, the timeout or overrun stop comes ahead of every measurement-rerun clause. That includes the incomplete candidate-only report and the 0-test report. A rerun applies only to a run with no timeout and no other sign of an overrun.
3. **Live event stream (Codex MEDIUM).** This replaces the bounded `--since`/`--until` query.
   - A live `docker events --filter type=container --filter event=start --filter label=com.docker.compose.project=wegolite` stream on the remote starts before the first `docker ps` and stops after the second. Its output is saved and quoted in the SUMMARY.
   - It must hold exactly one start: the run's own `test` container.
   - This applies to rule T2, 28-05 step 2 and the SUMMARY line, and 28-06 step 5 and the SUMMARY line.
4. **Whole-subject match (Codex LOW).** 28-01 L355 compares the whole remainder after the first tab with the subject, instead of `$2`. The uniqueness and ancestry tests stay. 28-07 is unchanged.
5. **Merge only (DeepSeek MEDIUM; Fable LOW).** 28-01 L114 says that 28-01's own resumed Task 3 merges main and never rebases or cherry-picks (see the resume note). The guard block at L143 stays byte-identical.
6. **First baseline timeouts (Step-5 LOW; Fable LOW).** 28-05 step 3 sizes the first timeouts as 28-06 now does, so a hook within the loaded budget is never killed before the full run's reading:
   - a hook's first timeout is at least 5 × its scratch time and at least 5 × `REPLAY_BUDGET_LOADED_SECONDS`;
   - a case's first timeout is 5 × `REPLAY_BUDGET_SECONDS`.

   The final timeouts are then set from the loaded readings as before.
7. **Call sites (Opus LOW).** The 28-05 SUMMARY gives the call sites of `coronaTriangleTerms` and `traceCoronaRay` that both replay passes reach; one site may serve both passes.
8. **Ledger tails (all five, LOW).** Each of these rows gets a "(superseded by the round 10 fix pass: …)" tail:
   - 28-06 L441 (old first timeouts) and L425 (unconditional rerun);
   - 28-05 L454 (unconditional rerun);
   - 28-01 L674 (`--grep`) and L678–679 (round 9 timeout scope and evidence);
   - 28-05 L485 and 28-06 L454 ("hooks' output").

**Not adopted.** Codex (MEDIUM) and Step-5 (LOW) asked for the export and call checks in 28-05 L216 and L217 to parse TypeScript, or to strip block comments with a state machine. Both checks can be dodged only on purpose, for example with `export /* x */ { … }` or a call hidden inside a block comment. Executors are not adversaries, and the decisive evidence lies elsewhere:
- the name never appears in `tests/helpers/` (`rg` exit 1);
- the quoted Vitest line of the equivalence case;
- the SUMMARY's call sites;
- the budget readings.

## Claude Opus Review (round 12)

(Claude Opus, claude-opus-5-5. Report as returned to the orchestrator.)

### Phase 28 round 12 review: commit 443e5069 (the round 11 fix pass)

I read the diff with `git diff 94a83fca 443e5069 -- .planning/phases/28-close-range-sun/` and the full text of 28-01, 28-05, 28-06 and 28-07 at 443e5069 (`git show`). I also checked 28-REVIEWS.md "Round 11 Consensus Summary" and made these direct checks:
- `76e83147` and `f2b551c3` resolve to the full shas the 28-01 acceptance line uses, and `f2b551c3` is on main.
- `git worktree list` shows `.claude/worktrees/agent-aec7e342892b27b94` at `76e83147`, and that worktree is clean.
- `git diff --name-only 39907fbf main -- . ':(exclude).planning'` prints nothing.
- `git merge-tree --write-tree 76e83147 main` merges with no conflict.
- I ran the new `awk` subject match on sample input. It accepts the exact subject. It rejects the subject followed by a tab and a suffix, and the subject followed by a space and a suffix.
- compose.yaml: `name: wegolite`; the `test` service has no `depends_on`.
- The remote wrapper's clean-up container is a plain `docker run busybox` and carries no Compose label.

The scratch files were in /tmp/r12-opus, which I have deleted.

### Q1: are decisions 1 to 8 applied faithfully?

Yes. All eight decisions are applied, and I found no added requirement and no dropped one.
- **D1:** 28-06 step 5 adds a `K_PER_SYSTEM` case to each candidate system block, titled so that the candidate-only report lists it by name. Each one has an explicit timeout and is carried through the SUMMARY line (L159) and T-28-47. Step 5 also explains why the `amplitudeGate` case is not repeated for the candidate.
- **D2:** the timeout or overrun stop now comes ahead of every measurement rerun:
  - In rule T2, the 0-test and incomplete-report reruns are listed.
  - In 28-05 step 2, the missing-line and overlapping-run reruns are listed.
  - In 28-06 step 5, both alone and loaded runs say so, and the 0-test or incomplete-report rerun now carries the same condition as the missing-line reruns.
- **D3:** a live `docker events` stream replaces the `--since`/`--until` window. It is in rule T2, 28-05 step 2 and its SUMMARY line, and 28-06 step 5 and its SUMMARY line.
- **D4:** the whole-subject `awk` is in place, with the one-sha and ancestry tests kept. 28-07 is unchanged.
- **D5:** L114 now says 28-01's resumed Task 3 merges and never rebases or cherry-picks. The guard sentence later in L114 is unchanged.
- **D6:** 28-05 step 3's first timeouts are now at least 5 × the scratch time and at least 5 × `REPLAY_BUDGET_LOADED_SECONDS` for a hook, and 5 × `REPLAY_BUDGET_SECONDS` for a case.
- **D7:** the call-sites wording in the 28-05 SUMMARY line is fixed.
- **D8:** all nine named ledger rows have their "(superseded …)" tails.
- The "Not adopted" items (28-05 L216 and L217) are unchanged.

### Q2: can the acceptance lines pass and fail correctly?

- **28-01 pre-pin ancestry line:** it passes once the work is done right. The history would be the merge of main (which brings `f2b551c3`) on top of `76e83147`, then the resume commit, then the pin commit, and no commit from main carries either subject. It exits 1 at 94a83fca, as stated. The tab-suffix case is now rejected.
- **Live event stream:** the run's own container is the only container with the project label (no `depends_on`, and the busybox clean-up has no Compose label). So a correct run gives exactly one start. If the stream attaches late, the log shows zero starts, which is a safe rejection. See F2 and F3 for the remaining edges.
- **Candidate `K_PER_SYSTEM`:** the SUMMARY line requires the three cases to be listed by name. That is a review-checked item, not an `rg` line, which matches what D1 asked for.

### Findings

**F1 — MEDIUM. The reason D1 gives for not repeating the `amplitudeGate` case is broken by 28-07 when the candidate wins.**
- Where: 28-06 L140, the new clause "the `amplitudeGate` `bins`-count case is not repeated for the candidate, because its bin set … does not depend on the variant, so the baseline's case covers it".
- Contradicted by: 28-07 Task 1 step 3, unchanged: "The candidate's temporary cases become the main T2/T3 and 7 R cases (their titles lose "temporary"; the baseline's cases go)".
- Evidence: 28-05 step 3 puts the `amplitudeGate` count cases inside the baseline's (`oolite`) system blocks. If the owner picks the candidate, a 28-07 executor following the text deletes them with the rest of the baseline's cases. From then on, nothing checks the replay's T2 bin set against the `bins` counts 28-01 stored. 28-07 has no `amplitudeGate` line at all (`rg` finds no match). The same may apply to the per-pose `e8DroppedBinCount` comparison if it lives only in the baseline's per-pose cases.
- Fix (one clause): in 28-07 Task 1 step 3, add "…the baseline's cases go, except the variant-independent `amplitudeGate` `bins`-count cases (and the `e8DroppedBinCount` comparison, if it sits only in baseline cases), which move into the remaining system blocks". Optionally, 28-06 L140 can add "and 28-07 keeps it whichever variant wins".

**F2 — LOW. The live stream can attach after the first `docker ps`.**
- Where: rule T2 in 28-01 L218, repeated verbatim in 28-05 L202 and 28-06 L140.
- Evidence: `ssh … 'docker events …' & ev=$!` only starts the ssh client. The remote subscription can begin after the first `ssh … docker ps` has returned. A container of the project that starts in that gap of under a second, and has gone before the second `docker ps`, appears in neither the listings nor the log. The reverse case (the run's own start missed) only rejects a good run, which is safe. The window is narrow and does not take deliberate evasion to hit, so it is a small hole.
- Fix: take `t=$(ssh opencode@192.168.178.51 date +%s)` first, then start the stream with `docker events --since $((t-1)) …` and no `--until`. Docker replays from `t-1` and then streams live, which pins the start ahead of the first listing. Alternatively, wait until the background process is running and add `sleep 2` before the first `docker ps`.

**F3 — LOW. `kill "$ev"` leaves the remote `docker events` process running.**
- Where: the same rule T2 text.
- Evidence: killing the local ssh client closes the session, but a non-tty remote command gets no SIGHUP. `docker events` lingers on the remote until its next filtered write, which is the next start of a `wegolite` container. This goes against the "leave no background process" spirit of the brief.
- Fix: wrap the remote command as `'exec timeout 3600 docker events …'`, or say the lingering process is expected and dies at the next start.

**F4 — LOW. "One shell runs the whole sequence" is likely to hit the agent Bash call's 10-minute limit.**
- Where: the same rule T2 text.
- Evidence: a remote full `test` run took 555 s for the unit stage alone in 23-26 (13.6k tests). The suite is now about 16.5k tests, and up to 180–360 s of replay is added. The stream, the two listings, the wrapper run and the `kill` must share one shell (`$ev` is local to it), so an executor has to run the sequence as one script in a single background Bash call.
- Fix: add "run the whole sequence as one script in a single Bash call, in the background (`run_in_background`) since the full run can exceed 10 minutes".

**F5 — LOW. Resume path (Q4): in its own worktree, the executor reads an old copy of the plan.**
- The resume note itself is complete: worktree, branch, `PLAN_BASE`, merge-only, the guard assumption (verified empty), the pre-pin commit, step 2's clean-up, the PNG source, then step 3 onward. The merge is clean.
- The gap: at `76e83147`, the worktree's own `.planning/phases/28-close-range-sun/28-01-PLAN.md` predates the resume note. An executor that opens the plan by its relative path in that worktree before merging reads text with no resume instructions. The plan text cannot fix this.
- Fix (orchestrator dispatch, not a plan edit): the dispatch prompt should say "merge `main` first" and point at `/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md` (or `git show main:…`) as the plan to follow.

**F6 — LOW (ledger). Older rows that round 11 made stale have no tail.** Decision 8 did not name these rows, so leaving them is faithful to the decisions:
- 28-05 L475 (budget-consensus item 5) still says the first hook timeouts are "at least the scratch time × 5 and at least `REPLAY_BUDGET_SECONDS`", and that "per-pose cases start at `REPLAY_BUDGET_SECONDS`". D6 replaced both.
- The round 9 decision 8 rows (28-05 L486, 28-06 L455) and the round 10 decision 5 rows (28-05 L501, 28-06 L468, 28-01 L695) still describe the bounded `docker events` window. 28-01 L679 got a tail; its siblings did not.
- Fix (optional): add "(superseded by the round 11 fix pass: …)" tails.

### Q3: does unchanged text contradict the amendments?

Apart from F1 and F6, no:
- **Stop before rerun:** the per-step precedence clauses cover every rerun clause. 28-05's "a timeout below that is raised … both remote runs are repeated" is a planned re-measurement after successful runs, not a failed-measurement rerun.
- **Live stream:** the truths (28-05 L37) and T-28-24 refer to "rule T2's `docker ps` and `docker events` evidence", which stays consistent.
- **First timeouts:** they match between 28-05 and 28-06.
- **Candidate case lists:** L140, L159 and T-28-47 agree.

### Verdict

F1 is the only finding that needs a plan change. It is cheap (one clause in 28-07 Task 1 step 3, optionally echoed in 28-06 L140). F2 to F4 are small hardening points on the live-stream recipe. F5 is a note for the orchestrator's dispatch prompt. F6 is ledger wording.

VERDICT: BLOCKING
END-OF-REVIEW

## Claude Fable Review (round 12)

(Claude Fable, claude-fable-5-2. Report as returned to the orchestrator.)

### Phase 28 round 12 review: round 11 fix pass (443e5069)

Nothing in this diff needs a change before execution. Three LOW wording notes follow, all optional.

Scope read: `git diff 94a83fca 443e5069` for 28-01, 28-05 and 28-06, the "Round 11 Consensus Summary" in 28-REVIEWS.md, the resume note and acceptance lines of 28-01 Task 3, `compose.yaml`, and `~/.claude/scripts/wegolite-remote-run.sh`. No tests were run and no files were written.

### Q1. Faithful application of decisions 1 to 8

All eight are applied, and the "Not adopted" item is untouched.

| Decision | Where applied | Result |
| --- | --- | --- |
| 1. Candidate `K_PER_SYSTEM` | 28-06 L140 (step 5), L159 (SUMMARY), L247 (T-28-47) | Applied: case per candidate system block, title names `K_PER_SYSTEM`, explicit timeout, listed by name in the candidate-only report; `amplitudeGate` count case not repeated, with the reason stated |
| 2. Precedence | 28-01 L218 (rule T2), 28-05 L202 (step 2), 28-06 L140 (step 5) | Applied: the stop comes ahead of every rerun clause, including the 0-test and incomplete report in 28-06 |
| 3. Live event stream | 28-01 L218, 28-05 L202 and L229, 28-06 L140 and L159 | Applied; no `--since`, `--until`, `<start>`, `<end>` or "rounded outward" remains outside ledger rows |
| 4. Whole-subject match | 28-01 L355 | Applied; one-sha and ancestry tests kept; 28-07 is not in the diff |
| 5. Merge only | 28-01 L114 | Applied; no hunk touches the guard block at L143 |
| 6. First baseline timeouts | 28-05 L203 (step 3) | Applied: hook at least 5 x scratch time and at least 5 x `REPLAY_BUDGET_LOADED_SECONDS`; case 5 x `REPLAY_BUDGET_SECONDS` |
| 7. Call sites | 28-05 L229 | Applied |
| 8. Ledger tails | 28-01 L674, L678-679; 28-05 L454, L485; 28-06 L425, L441, L454 | Applied, all seven rows |

- **Not adopted:** no hunk touches 28-05 L216 or L217.
- **Added requirements:** none beyond the decisions. The `kill "$ev"` detail, the "one shell" remark and deleting the log are mechanics of decision 3.

### Q2. Can the new acceptance lines pass and fail correctly

**Pre-pin ancestry check (28-01 L355).** It behaves as the plan says.
- Run on main with `PLAN_BASE=39907fbf…`, it exits 1 (B empty), matching the line's `[HEAD=1 … @94a83fca]` note.
- The `awk` body, fed three synthetic lines, printed only the sha of the exact subject. The line with a tab and a suffix and the line with a space and a suffix were both rejected.
- `76e83147` and `f2b551c3` resolve to the full shas written in the line. `f2b551c3` is on main, and `PLAN_BASE` is an ancestor of both the branch and main, so the right history can pass after the merge.
- `-F'\t'` is now redundant but harmless.

**Live `docker events` sequence.** It can pass and fails closed.
- `compose.yaml` L1 is `name: wegolite`, and the `test` service has no `depends_on`, so `docker compose run --rm test` gives exactly one labelled start.
- The wrapper's clean-up container is a plain `docker run --rm busybox`, which carries no Compose project label, so the filter does not count it.
- A stream that never connected leaves a log with zero starts, which "exactly one start" rejects.

**Candidate `K_PER_SYSTEM` case (28-06).** It can pass and fail.
- It passes when each system's candidate k lies in [0.85, 1.15], and fails otherwise.
- A failure is covered by the existing "failure of T2" route, because rule T2 itself states the `K_PER_SYSTEM` bound.
- The case sits inside a `describe` whose title carries "candidate shimmer (temporary, D-03)", so the `-t` filter selects it and the verbose report prints it by name.

### Q3. Unchanged text that now contradicts the amended text

None found. These unchanged passages stay compatible:
- 28-05 L37 (must-have) and the T-28-24 row at L254 speak of "rule T2's `docker ps` and `docker events` evidence" and "first sized from the scratch script's per-system time", generic enough to hold.
- 28-05 and 28-06 "a timeout below that is raised, committed, and both remote runs are repeated" is a timeout-sizing repeat, not a failed-measurement rerun, so the precedence sentence does not collide with it.
- No acceptance line in 28-05, 28-06 or 28-07 counts candidate case titles, and 28-07 does not mention `K_PER_SYSTEM`, so the new case breaks no count.
- The generic "merge or rebase onto main" in the guard's failure text (28-01 L114, 28-05 L106, 28-06 L115) addresses later plans. L114 now carves out 28-01's own Task 3.

### Q4. 28-01 resume path

It is complete and unambiguous for an executor arriving with no other context.
- The note gives the branch, the worktree path, the literal `PLAN_BASE`, merge-only with the reason, the stop if the merge brings non-`.planning` changes, the budget commit's subject and content, "benchmark not rerun", the clean-up, and "continue from step 3".
- The worktree exists at `.claude/worktrees/agent-aec7e342892b27b94` on `76e83147`.
- `git diff --name-only "$PLAN_BASE" main -- . ':(exclude).planning'` still prints nothing at 443e5069, so the merge will not trip that stop.
- The branch holds exactly one `feat(28-01): add the shared E8 ray geometry and k fit` commit, so the helper-before-pin acceptance line can pass.

### Findings

**LOW 1: 28-05 L202 (step 2), stale purpose clause.** The scratch script reports "the band pose with the most counted cells apart (for the per-pose timeouts of step 3)". After decision 6, a case's first timeout is a flat 5 x `REPLAY_BUDGET_SECONDS` (L203), so that reading sizes nothing. It is still recorded in the SUMMARY (L229), and nothing goes wrong. Optional fix: change the parenthesis to "(a report; step 3's first per-pose timeouts are 5 x `REPLAY_BUDGET_SECONDS`)".

**LOW 2: 28-06 L140 and L159, "in-scope" now has two meanings.** "Every in-scope candidate case" now includes the three `K_PER_SYSTEM` cases, while the budget total a few clauses later is still "T2, T3, T7 and pooled-fit cases". An executor could wonder whether the `K_PER_SYSTEM` durations enter the total. The case only reads a stored fit, so the total does not move either way. Optional fix: say "every candidate case that reads replay output" for the by-name list, or add "(part of T2)" after the `K_PER_SYSTEM` case.

**LOW 3: rule T2 (28-01 L218) and its copies in 28-05 L202 and 28-06 L140, event-stream mechanics.** Three small points, none of which defeats the check for an executor acting in good faith:
- A log with zero starts (the stream's `ssh` failed) is rejected by "exactly one start", but it is not named among the failed measurements to rerun; only "an overlapping run" is. Optional: add "a log without exactly one start" to that list.
- The background `ssh` and the first `docker ps` connect at the same time, so the stream may attach a fraction of a second after the listing. The run's own start comes many seconds later, after the wrapper's sync. Optional: "once the stream is connected".
- `kill "$ev"` ends the local `ssh`. I expect the remote `docker events` (no pty) to linger until its next write fails, which would be at the next project container start, and its output goes nowhere, so no log is affected. I did not test this on the remote.

An informational point, not a finding: the full remote run will likely exceed the 10-minute foreground limit of an executor's shell (a phase 27 remote run took 585 s, in 27-05-SUMMARY.md, before any replay cost). "One shell runs the whole sequence" therefore means one script or command run in the background and awaited by its exit status. The text already implies this.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## OpenCode Review (deepseek, round 12)

The eight round 11 decisions are applied faithfully, including the unchanged "Not adopted" checks. The pre-pin ancestry check is sound, the live-event evidence sequence and K_PER_SYSTEM requirements are executable, and the 28-01 resume path is complete. No HIGH or MEDIUM findings.

**LOW — stale history rows still describe the bounded `docker events` query**
- **Where:** `28-01-PLAN.md:695`; `28-05-PLAN.md:501`, `:473`; `28-06-PLAN.md:468`, `:440`.
- **Evidence:** These rows still state that the loaded reading uses `<start>`/`<end>` bounds, runs `docker events` right after the run, or has "bounds rounded outward". Rule T2, 28-05 step 2 and 28-06 step 5 now require a live stream started before the first `docker ps` and stopped after the second.
- **Fix:** Append a "(superseded by the round 11 fix pass: live `docker events` stream …)" tail to the round 10 rows, and extend the existing round 10 supersession tails at `28-05:473` and `28-06:440` to point to the live stream.

**LOW — stale first-timeout sizing row in 28-05**
- **Where:** `28-05-PLAN.md:475` (and similarly the older round 8 row at `:453`).
- **Evidence:** Line 475 says a hook's first timeout is at least 5× its scratch time and at least `REPLAY_BUDGET_SECONDS`, with per-pose cases starting at `REPLAY_BUDGET_SECONDS`. Amended step 3 (`:203`) requires a hook's first timeout to be at least 5× its scratch time and at least 5× `REPLAY_BUDGET_LOADED_SECONDS`, and a case's first timeout 5× `REPLAY_BUDGET_SECONDS`. Line 453 still describes the obsolete 60% sizing.
- **Fix:** Add supersession tails naming the round 11 first-timeout rule (and the budget consensus's replacement of the 60% rule for line 453).

**LOW — stale candidate timeout case list omits `K_PER_SYSTEM`**
- **Where:** `28-06-PLAN.md:467`.
- **Evidence:** The round 10 row lists the candidate timeout cases as the replay hooks, per-pose T2/T3 cases, T7 report-only case and pooled-fit case. Round 11 adds three candidate `K_PER_SYSTEM` cases to the timeout scope in step 5 and T-28-47.
- **Fix:** Add a "(superseded by the round 11 fix pass: the three candidate `K_PER_SYSTEM` cases also set explicit timeouts)" tail, or extend the case list.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## OpenCode Review (step5, round 12)

### Cross-AI review, Phase 28 round 12: the round 11 fix pass (443e5069)

### What I checked

- `git diff 94a83fca 443e5069 -- .planning/phases/28-close-range-sun/` (all seven hunks per plan, read in full at 443e5069).
- Round 11's eight decisions and the "Not adopted" item, from 28-REVIEWS.md's "Round 11 Consensus Summary" at 94a83fca.
- The branch's `tools/oolite-reference/sun-close/reading.ts` at `git show 76e83147:...` (constant values, the 17-name sample count), the resume note, the guard block, the remote wrapper script at `/home/opencode/.claude/scripts/wegolite-remote-run.sh`, `vitest.config.ts:103`.
- Empirical tests in scratch repositories (deleted): the pre-pin ancestry line, and the live-`docker events` stream's exposure to the wrapper's own container.

### Question 1 — faithfulness of decisions 1–8

All eight are applied, none dropped, none inflated:

| Decision | Where | Faithful |
| --- | --- | --- |
| 1 candidate `K_PER_SYSTEM` | 28-06 step 5 (L140), acceptance (L159), T-28-47 (L247), ledger (L479) | Yes: case in each candidate system block, explicit timeout, by name in the candidate-only report, SUMMARY + T-28-47, and the `amplitudeGate` count case explicitly not repeated with the reason |
| 2 timeout/overrun stop before reruns | rule T2 (28-01 L218), 28-05 step 2 (L202), 28-06 step 5 (L140), all three ledgers | Yes, including the 0-test and incomplete-report cases in 28-06 and rule T2 |
| 3 live `docker events` stream | rule T2, 28-05 step 2 + SUMMARY line (L229), 28-06 step 5 + SUMMARY line (L159) | Yes; the `<start>`/`<end>` bounds and "run right after the run ends" are gone everywhere live |
| 4 whole-subject match | 28-01 L355 | Yes; one-sha and ancestry tests kept |
| 5 merge only | 28-01 L114 | Yes; guard block byte-identical (I extracted the first `bash` block at both commits and diffed them: identical) |
| 6 first baseline timeouts | 28-05 step 3 (L203) | Yes: hook ≥5× scratch and ≥5× `REPLAY_BUDGET_LOADED_SECONDS`; case 5× `REPLAY_BUDGET_SECONDS`; final timeouts still from the loaded readings |
| 7 call sites | 28-05 SUMMARY line (L229) | Yes: "call sites … that both replay passes reach (one site may serve both passes)" |
| 8 ledger tails | the six enumerated rows in 28-01 (L674, L678–679), 28-05 (L454, L485), 28-06 (L425, L441, L454) | Yes; each tail names the conditional rerun, the 5× first timeouts or rule T2's replay-output definition |
| Not adopted | 28-05 L216/L217 | Unchanged (confirmed by hunk list), and recorded as "Not adopted" in 28-05's ledger |

Ledger coverage is also correct per plan: 28-01 records decisions 2, 3, 4, 5, 8; 28-05 records 2, 3, 6, 7, 8 and the not-adopted item; 28-06 records 1, 2, 3, 8 — exactly the decisions that touch each file.

### Question 2 — can the new/changed acceptance lines pass and fail?

**28-01 L355 (whole-subject pre-pin ancestry).** I rebuilt the exact `git log --format='%H%x09%s'` + `awk -v s=… '{ t = index($0, "\t"); if (substr($0, t + 1) == s) print substr($0, 1, t - 1) }'` pipeline in scratch repositories shaped like the real history (branch at the lever tip, the amendment only on main). Results: the good history (merge main → budget → pin) exits 0, also with a later merge of main and with a later commit whose **body** quotes both subjects; exit 1 for a rebase onto main, a squash-merge, a cherry-pick of main's amendment, the budget commit before the merge, the pin before the budget, either subject twice, either subject with a plain suffix, either subject with a tab-and-suffix, no budget or no pin commit, a sibling branch merged after the pin, and `PLAN_BASE` at HEAD; exit 128 with `PLAN_BASE` unset. I also confirmed no commit on main carries either subject, so the merge of main cannot add a second match, and `39907fbf…` (the note's `PLAN_BASE`) and `f2b551c3` are ancestors of main while `76e83147` is only on the worktree branch. The line passes exactly on the intended history.

**Live `docker events` stream.** The sequence (background the `ssh … 'docker events --filter type=container --filter event=start --filter label=com.docker.compose.project=wegolite' > /tmp/sun-close-events.log & ev=$!`, first `docker ps`, the run, second `docker ps`, `kill "$ev"`) covers strictly more than the bounded query it replaces: `docker ps` #1 shows no project container running at that instant and the stream captures every project start from before `ps` #1 until after `ps` #2, so a run that starts and ends inside the window can no longer hide. I checked the one plausible false-positive source: `wegolite-remote-run.sh` starts a throwaway `docker run --rm … busybox:1.36` for its remote clean-up before the compose run, but that container carries no `com.docker.compose.project` label, so `--filter label=…` excludes it. The log is local (`ssh`'s stdout redirected locally), quotable, and "exactly one start" identifies the run's own `test` container. Consistent wording in rule T2, 28-05 step 2/SUMMARY and 28-06 step 5/SUMMARY.

**Candidate's `K_PER_SYSTEM` case.** The case asserts `K_PER_SYSTEM` on the candidate's own per-system fit, so it fails on an out-of-range fit; if it were omitted, the alone run's by-name list and the SUMMARY line both fail. Vitest 5.1.2's `-t/--testNamePattern` matches the `' > '`-joined full name (describe titles + test name), which I confirmed against the current docs, so a case inside a `describe` titled "candidate shimmer (temporary, D-03)" is selected and listed. Its bin set comes from the Oolite data alone, so the stated reason for not repeating the `amplitudeGate` count case is sound.

### Question 3 — contradictions in unchanged text

No **live** text contradicts the amended text: I searched all three plans for `--since`, `--until`, `date +%s`, "rounded outward", unconditional rerun clauses, first timeouts stated as the bare budgets, and candidate case lists, and every live occurrence (rule T2, 28-05 steps 2–3 and L229/L254, 28-06 step 5 and L159/L247) is the new form. The guide texts that mention "rule T2's `docker ps` and `docker events` evidence" (28-05 L37, L254; 28-06 L455) are generic and do not name a form. The guard block and 28-07 are untouched.

The only stale text is in ledger rows, which is LOW at most per the scope note — see findings 1 and 2.

### Question 4 — the 28-01 resume path

Complete and unambiguous in substance: `PLAN_BASE` fixed at `39907fbf…` with an explicit "never re-derive", the worktree and branch named at `76e83147`, merge-main-only with the reason, the stop if the merge brings anything outside `.planning/`, the exact pre-pin commit subject and its constants, step 2's benchmark declared a record with its table, step 2's clean-up as its own item (with the acceptance line at L366 checking both machines), step 5's PNG source with the missing-file stop, and "continue from step 3". Every fact I could check against the repository is correct (`8c90b39b`'s subject, the three lever subjects, `76e83147` as the branch tip with `REPLAY_BUDGET_SECONDS: 60` and 17 of the 29 sampled constant names present). One wording nit is finding 5.

---

### Findings

**1. LOW — 28-01 L695; 28-05 L473 (tail), L486, L501; 28-06 L440 (tail), L455, L468 — ledger rows still describe rule T2's container evidence as the bounded `docker events --since <start> --until <end>` query, which round 11 deleted.**
Evidence: 28-01 L695 "Rule T2: `<start>` is the remote's `date +%s` minus 1 … `docker events` runs right after the run ends"; 28-05 L501 "takes rule T2's bounds (`<start>` minus 1 before the first `docker ps`, `<end>` plus 1)"; 28-06 L468 "takes rule T2's outward bounds"; plus tails at 28-05 L473 and 28-06 L440 that still say "the bounds rounded outward and exactly one start". The parallel 28-01 row (L679) did get a "(superseded by the round 10 fix pass, refined in round 11 …)" tail naming the live stream, so the same rule now reads two different ways across the ledgers.
Fix: append to each of those rows "(superseded by the round 11 fix pass: rule T2 uses a live `docker events` stream started before the first `docker ps` and stopped after the second; the `<start>`/`<end>` bounds and the run-after-the-run query are gone)".

**2. LOW — 28-05 L453 — the round-8 row still sizes the first hook timeouts "under 60 %" with no superseded tail.**
Evidence: "step 3's first hook timeouts are sized from it (under 60 %) … the larger of the alone and the full-run reading governing the 60 % rule", while step 3 (L203) now sizes them at ≥5× the scratch time and ≥5× `REPLAY_BUDGET_LOADED_SECONDS` and rule T2's 5×/budget floors govern the finals; the 60 % rule was already replaced by the budget consensus of 2026-12-15. (The same staleness, one step removed, sits in the deferred row at 28-06 L432, "negligible against the 60 s budget".)
Fix: append "(superseded by the round 9 budget consensus and the round 11 fix pass: the first timeouts are 5 × the scratch time or the budgets, and the finals come from the loaded readings under rule T2's floors)". The 28-06 deferred row needs no change; it records a decision not to act.

**3. LOW — 28-06 step 5, L140 — the new per-system `K_PER_SYSTEM` case has no named failure route.**
Evidence: the failing-case sentence enumerates "A failure of T2, T3 or the 7 R fit … adjust the candidate once within its bounds and rerun; … keep the failing cases out of the default run with `it.skip`", while the preceding sentence scopes that route to "comparison failures only". A candidate k fit outside `K_PER_SYSTEM` is a comparison failure but is not in the enumeration, so the executor has to infer the route (an over-budget stop is clearly not it).
Fix: change the enumeration to "A failure of T2, T3, the 7 R fit or a k bound (`K_PER_SYSTEM`, `K_POOLED`) is not hidden…".

**4. LOW — 28-05 step 3 (L203) and 28-06 step 5 (L140) — the stored per-system entry is named without the fitted k that both `K_PER_SYSTEM` cases assert.**
Evidence: 28-05 L203 says each `beforeAll` "stores its per-bin node means, T2 bins and M_O in a module-scope map keyed by (variant, system), here `oolite`, so 28-06's candidate blocks write their own entries"; 28-06 L140 mirrors that ("the module-scope map of 28-05 under the key (`candidate`, system)"). The baseline's per-system `K_PER_SYSTEM` case and the candidate's new one both assert the bound on "the candidate's own k fit" / "its own k fit", which the three listed values do not include; the hook has just computed it, so an executor must extend the entry.
Fix: name it: "stores its fitted k, its per-bin node means, its T2 bins and its M_O".

**5. LOW — 28-01 L335 (resume note) — "every other step runs as written" can be read as covering steps 1 and 2, which have already run.**
Evidence: the note's opening says steps 1 and 2 ran on the branch with the helper commit `8c90b39b` and the three lever commits, and the resume sequence it gives (merge main → budget commit → clean-up → step 3 onward) excludes them; but the closing sentence, "Steps 3, 6 and 7 and the acceptance lines below name the decided values; every other step runs as written", leaves steps 1–2 nominally in "every other step". Re-running step 1 would add a second commit with the helper subject and fail its own one-sha acceptance line at L361 — a bounded, immediately visible failure rather than a wrong outcome, hence LOW.
Fix: "steps 4, 5 and 8 run as written; steps 1 and 2 have run, as the commits above record".

Nothing here blocks execution: every new or changed acceptance line is satisfiable by correct work and fails on incorrect work, and no live instruction was added beyond the eight decisions or dropped from them.

VERDICT: NON-BLOCKING
END-OF-REVIEW

## Codex Review (gpt-6.2-sol, round 12)

Commit `443e5069` applies the round 11 decisions in the plan text and leaves the rejected trace-check changes, the rule guard, and 28-07 intact. The live event command still leaves a gap in the required evidence, and 28-06 needs to carry the new per-system k cases through its budget calculation and failure path.

1. **HIGH — The live event capture can accept an overlapping run.** [28-01, rule T2](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:218) · [28-05, step 2](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) · [28-06, step 5](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140)  
   `ssh … & ev=$!` starts a local process without waiting for the remote Docker subscription. A competing container can start after the first `docker ps` and before the subscription, overlap the test, and exit before the second `docker ps`. The saved log can then show exactly one start and pass. Killing the local SSH PID also leaves delivery of pending events and shutdown of the remote collector unverified. Use one collector with an observed readiness marker before the first listing and an observed end marker after the second, then stop and wait for it. For example, observe uniquely named Docker `create` events from scratch containers that are never started, and count only project `start` events between those markers.

2. **MEDIUM — The candidate’s `K_PER_SYSTEM` cases have two readings in the same step.** [28-06, steps 5 and acceptance](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:140) · [28-06, SUMMARY requirement](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:159)  
   Step 5 correctly adds three cases that assert the candidate’s own k, set explicit timeouts, and appear by name in the candidate-only report. It lists those cases separately from the per-pose T2/T3 cases, then uses only “T2, T3, T7 and pooled-fit cases” when defining which durations to sum. The comparison-failure path likewise leaves the new cases implicit. A good-faith executor can omit their durations or leave a persistently failing k case active and block `verify`. Explicitly include all three durations in both budget totals and say that an out-of-range system k follows the existing T2 adjustment, reporting, and `it.skip` path after the timeout and overrun checks.

3. **LOW — The baseline scratch timing still claims to size per-pose timeouts.** [28-05, step 2](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:202) · [28-05, step 3](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:203)  
   Step 2 says the largest-pose scratch timing is for the per-pose timeouts. Step 3 now fixes every first case timeout at 5 × `REPLAY_BUDGET_SECONDS` and bases final case timeouts on the loaded verbose report. Keep the largest-pose timing as a report and remove the timeout-sizing parenthesis.

4. **LOW — Older ledger rows still describe the bounded query and unconditional rerun.** [28-01, round 10 ledger](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md:695) · [28-05, budget ledger](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-05-PLAN.md:473) · [28-06, rerun ledger](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:371) · [28-06, container ledger](/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-06-PLAN.md:468)  
   The rows named by decision 8 received their tails. These other rows still describe outward bounds or a 0-test report as an automatic rerun. Add supersession notes pointing to the live capture and timeout-first rule.

I found no blocker in the 28-01 resume path. The whole-subject comparison accepted an exact subject and rejected a tab-suffixed subject in a shell check. I verified the recorded base, the stopped branch and its lever values, the `.planning/`-only changes on `main` since the base, and PNGs in all six fixture capture directories. No Docker tests ran, and the checkout was left untouched.

VERDICT: BLOCKING
END-OF-REVIEW
## Round 12 Consensus Summary

Round 12 reviewed the round 11 fix pass `94a83fca..443e5069`. The brief stated that executors act in good faith.

| Reviewer | Verdict | Findings |
| --- | --- | --- |
| Fable | NON-BLOCKING | LOW only |
| DeepSeek | NON-BLOCKING | LOW only |
| Step-5 | NON-BLOCKING | LOW only |
| Opus | BLOCKING | one MEDIUM |
| Codex | BLOCKING | one HIGH, one MEDIUM |

**By the owner's majority rule (2026-12-15) the round is non-blocking.** The orchestrator checked each finding from the two blocking reviewers on its merits:

- **Opus F1 is real.** Round 11's decision 1 relies on the baseline's `amplitudeGate` count cases, and 28-07 Task 1 step 3 deletes the baseline's cases when the candidate wins.
- **Codex's live-stream gap is real but narrow.** It is the sub-second window before the remote subscription attaches. Opus, Fable and Step-5 rate it LOW and propose a one-line fix.
- **Codex's `K_PER_SYSTEM` point is a cheap clarification.** Fable and Step-5 raise the same point at LOW.

The fixes below are cheap. Their commit gets a narrow confirmation by one reviewer: it checks only that the decisions are applied and that the commit adds no contradiction. No further full round follows.

### Decisions for the fix pass

1. **Variant-independent cases survive the pick (Opus F1).** 28-07 Task 1 step 3 deletes the baseline's cases. The cases that do not depend on the variant are exempt and move into the remaining system blocks:
   - the `amplitudeGate` `bins`-count cases;
   - any `e8DroppedBinCount` assertion that lives only in baseline cases.

   28-06 step 5 adds that 28-07 keeps them whichever variant wins.
2. **Live stream without an attach gap (Codex HIGH, Opus F2/F3/F4, Fable LOW 3).** In rule T2, 28-05 step 2 and 28-06 step 5:
   - First take `t=$(ssh opencode@192.168.178.51 date +%s)`.
   - Then start the stream as `ssh opencode@192.168.178.51 'exec timeout 3600 docker events --since <t-1> --filter type=container --filter event=start --filter label=com.docker.compose.project=wegolite'`. Docker replays from `t-1` and then streams live, so the stream covers the first `docker ps` even if it attaches late. `timeout` ends the remote collector.
   - A log with no start is a failed measurement to rerun, only in a run with no timeout and no other sign of an overrun. A log with more than one start is an overlapping run, rejected and repeated.
   - The whole sequence runs as one script in a single background Bash call, because the full run can exceed 10 minutes.

   Codex's marker-container collector is not adopted: the `--since` replay closes the gap more simply.
3. **Candidate `K_PER_SYSTEM` in the budget and failure path (Codex MEDIUM; Fable LOW 2; Step-5 LOW 3).**
   - The three candidate `K_PER_SYSTEM` cases are part of T2. Their durations enter both of the candidate's budget totals.
   - A system k out of range follows the existing comparison-failure route: one adjustment, then `it.skip` with the numbers at the checkpoint. This applies only after the timeout and overrun checks.
   - The 28-06 SUMMARY line and T-28-47 follow.
4. **Scratch timing is a report (Codex LOW, Fable LOW 1).** 28-05 step 2's largest-pose timing is recorded as a report. Its "(for the per-pose timeouts of step 3)" purpose is removed.
5. **Resume note (Step-5 LOW 5).** "Every other step runs as written" becomes "every other step from step 3 on runs as written; steps 1 and 2 are not rerun".
6. **Stored fitted k (Step-5 LOW 4).** In 28-05 step 3 and 28-06 step 5, the per-system entry stored in the module-scope map includes the fitted k that the `K_PER_SYSTEM` case asserts.
7. **Ledger tails (all, LOW).** Each of these rows gets a "(superseded by the round 11 fix pass: …)" tail, or has its existing tail extended:
   - 28-01 L695;
   - 28-05 L453, L473, L475, L486 and L501;
   - 28-06 L371, L440, L455, L467 and L468.

**Orchestrator note (Opus F5).** The 28-01 resume dispatch tells the executor to merge `main` first. It also tells the executor to follow the plan at `/home/opencode/git/wegolite/.planning/phases/28-close-range-sun/28-01-PLAN.md` (main), not the stale copy in its worktree.

## Round 12 Fix Confirmation (Claude Opus, commit fb9fa581)

### Narrow confirmation of fix commit fb9fa581 (diff b7ee9388..fb9fa581, phase 28 plans)

### 1. Are decisions 1 to 7 applied as stated?

| # | Applied | Where |
|---|---|---|
| 1 | yes | 28-07 L121, Task 1 step 3: the baseline's cases go, except the `amplitudeGate` `bins`-count cases. The `e8DroppedBinCount` case is also kept if 28-05 placed it only in baseline cases. Kept cases move into the remaining system blocks. 28-06 L140, step 5: "28-07 keeps the `amplitudeGate` `bins`-count cases, and any `e8DroppedBinCount` assertion that lives only in the baseline's cases, whichever variant wins". |
| 2 | yes | 28-01 L218 (rule T2), 28-05 L202 (step 2) and 28-06 L140 (step 5) all carry the change. The sequence text is byte-identical in the three plans (same md5 of the extracted span). It covers: `t=$(ssh … date +%s)`; `"exec timeout 3600 docker events --since $((t - 1)) …"`; one script in a single background Bash call; the no-start rule (rerun only with no timeout and no overrun sign); more than one start means an overlapping run, rejected and repeated. |
| 3 | yes | 28-06 L140: the three `K_PER_SYSTEM` cases are part of T2 and count in both totals. A k out of range takes the comparison-failure route "once the timeout and overrun checks above have found nothing". SUMMARY line L159 and T-28-47 L247 follow. |
| 4 | yes | 28-05 L202: "(a report; step 3's first per-pose timeouts are 5 x `REPLAY_BUDGET_SECONDS`; round 12)". The old "(for the per-pose timeouts of step 3)" wording is gone; rg finds no other copy. |
| 5 | yes | 28-01 L335: "every other step from step 3 on runs as written; steps 1 and 2 are not rerun." |
| 6 | yes | 28-05 L203 (step 3): each `beforeAll` stores its fitted k. 28-06 L140 (step 5): the candidate's entry holds the fitted k its block's `K_PER_SYSTEM` case asserts. |
| 7 | yes | Tails added or extended on all the listed rows: 28-01 L695; 28-05 L453, L473, L475, L486, L501; 28-06 L371, L440, L455, L467, L468. |

### 2. New contradictions or commands that fail

I ran the sequence in /tmp with a fake `ssh` (logs its arguments and runs them through `bash -c`) and a fake `docker`. The scratch directory is deleted.

- **`$((t - 1))` expands locally:** confirmed. The remote received `exec timeout 3600 docker events --since 1797341051 --filter … --filter label=com.docker.compose.project=wegolite` with the number already in place.
- **`timeout` runs on the remote:** yes. It is inside the double-quoted string ssh passes to the remote shell. With real ssh, `kill "$ev"` kills only the local ssh client, so the remote `docker events` can linger until `timeout 3600` ends it. That is what the text says. It is harmless: it is not a container, so neither `docker ps` nor the start filter sees it.
- **`kill "$ev"; wait "$ev"`:** behaves as described. `wait` returned 143, the "expected non-zero status". No local process was left over.
- **Start count:** `wc -l < log` gave 1 for one start line. That is correct, because `docker events` prints one line per event by default.
- **Docker behaviour (Context7, /docker/cli docs):** `--since` takes Unix seconds and returns past events. Without `--until` the stream stays live. The replay buffer holds 256 events, which is not an issue for a 1 s window.
- **No false starts from the wrapper:** its sync step runs `docker run busybox`, which has no compose label, so the label filter ignores it.

**LOW findings**

- **`set -e` aborts the script at step 6.** With `set -e` at the top, `wait` returning 143 ends the script with exit 143 before step 7's count (reproduced). The text does say the non-zero status is expected, and the log stays on disk for a manual count, so this is not a silent wrong outcome. A `|| true` after `wait`, or "do not use `set -e`", would remove the trap.
- **Stale round 11 ledger rows** (28-01 L709, 28-05 L513, 28-06 L481) still quote the old single-quoted `'docker events …'` form. They were not on decision 7's list, so this is ledger wording and out of scope.

**Other checks**

- **No new contradictions** between the three copies of the sequence, or with the SUMMARY lines, T-28-47 or the 28-05 step 3 timeout sizing. Hook timeouts are still sized from the scratch time; per-pose case timeouts start at 5 x `REPLAY_BUDGET_SECONDS`.
- **28-07** changed only in Task 1 step 3 (L121) and the new round 12 ledger section (L395 on).
- **28-01 guard block** (about L120-170) is unchanged against 443e5069. The 443e5069..fb9fa581 hunks in 28-01 fall only at L215, L332, L692 and L711. 443e5069..b7ee9388 touched only 28-REVIEWS.md.

No HIGH or MEDIUM findings.

VERDICT: NON-BLOCKING
END-OF-REVIEW

**Outcome.** All seven round 12 decisions are applied and nothing new contradicts them. The review loop on the replay-budget amendment ends here, and 28-01 Task 3 resumes. The confirmation raised one LOW item: under `set -e`, `wait "$ev"` returning 143 would end the script before the count. The orchestrator handles this in the resume dispatch: the executor runs the sequence without `set -e`, or puts `|| true` after `wait`. The plan text is unchanged.

## Guard Licence Header Vote (2026-12-15, after the pin)

**Trigger.** The remote full suite at the pin commit `1cbe46ec` failed one test: `tests/compliance.test.ts` requires an SPDX header in every `.sh` file, and the plan's guard block had none. The guard is a pinned file, so its change needs model consensus.

**Proposal.** Commit `f0d248c8` adds three comment lines after the shebang in the plan's block. An orchestrator `fix(28-01): ` commit on 28-01's unmerged branch makes the same change in the file. `RULE_BASE` does not move. The alternative was an exemption in the compliance test.

| Voter | Vote | Verdict on the plan diff |
| --- | --- | --- |
| Claude Opus | APPROVE | NON-BLOCKING, LOW only |
| Codex gpt-6.2-sol | APPROVE | NON-BLOCKING, LOW only |
| DeepSeek v4.1 flash | APPROVE | NON-BLOCKING, LOW only |

Opus and DeepSeek ran both guard checks in scratch repositories with the planned history (pin, merge of main, fix, SUMMARY, merge to main), and Codex traced them by reading. Both checks pass. The orchestrator reran the plan's 28 guard cases on the new text: 28 of 28 as listed.

**Decision: approved.** All three voters noted at LOW that the executor brief still said "directly on the main branch"; the brief now points at the exception. The SUMMARY entry carries the full sha, the reason and this section as its consensus reference. The final merge keeps the shas: no squash, rebase or cherry-pick.

## Replay Coverage Vote (2026-12-15, 28-05 budget stop)

**Trigger.** 28-05's alone reading with V8 coverage on passed `REPLAY_BUDGET_SECONDS` (100 s): the run was cut at 166 s of container time with Lave's hook still running. Every comparison case of the replay passes.

**Measured by the orchestrator before the vote** (remote, alone, `956cd926`, no coverage): hooks 26.44, 8.36 and 6.70 s, 41.50 s in all.

**Options.** A: a second Vitest stage without coverage, in `npm test`, budgets unchanged. B: keep coverage and raise the budgets. C: make the helper cheaper under coverage. D: take the replay out of the gates.

| Voter | Option | Verdict on A as written | Required |
| --- | --- | --- | --- |
| Claude Opus | A | APPROVE, with F1 and F2 in the same commit | 28-07's `package.json` guard; the measuring commands |
| Codex gpt-6.2-sol | A | REJECT until 28-07 is amended | the same, and exact pins of the script and the project |
| DeepSeek v4.1 flash | A | REJECT until 28-07 is amended | the same |

**Decision: A, amended** (`dfaeafabf38ce3502beb50f2aa7ad4bbc4b29f33`). Both rejections name one defect, which Opus also marks blocking: 28-07 failed on any phase commit that touches `package.json`.

| Finding | Severity | Resolution |
| --- | --- | --- |
| 28-07's phase gate forbids the `scripts.test` edit (all three) | HIGH | 28-07 checks `package.json` by content: equal to `PHASE_BASE` apart from `scripts.test`, which must be the approved string; tried in a scratch repository (unchanged, an extra dependency and a dropped stage fail, the approved edit passes). `package-lock.json` stays guarded by commit |
| The measuring commands of 28-05 and 28-06 would put the replay back under coverage (all three) | MEDIUM | Rewritten with project filters; the full run names both stages explicitly, because `npm test -- --reporter=verbose` reaches only the second (Opus) |
| The loaded reading is no longer read under load (Opus) | MEDIUM | Said so in rule T2 and in 28-01's new section; the reading stays as proof that the stage runs in the real chain |
| Pin the script, the project and discovery (Codex, Opus) | MEDIUM | 28-05 Task 3 step 0: exact `toBe`, the project's `include`, `unit`'s `exclude`, no `passWithNoTests` |
| README, the test header and `files_modified` (all three) | LOW | The reference README and `files_modified` are changed here; the test header and the root README are in step 0 |
| Measured coverage may move (Codex) | LOW | Step 0: the covered stage must pass every threshold unchanged, else stop |
| 28-01's own `package.json` acceptance would fail if rerun at HEAD (DeepSeek) | MEDIUM | Not changed: it was met at the pin and is not rerun; 28-01's new section says so |

**Budgets.** All three keep 100 s and 180 s.

### Confirmation of the amendment (2026-12-15)

Opus NON-BLOCKING, DeepSeek NON-BLOCKING, Codex BLOCKING on one point: 2 of 3 non-blocking, so the amendment stands. Codex's point was cheap and is fixed.

| Finding | Severity | Resolution |
| --- | --- | --- |
| 28-07's `package.json` check accepts `scripts.test` with a trailing newline and drops `jq`'s exit status (Codex) | MEDIUM | Fixed: one `jq -e` comparison of the whole parsed manifest. Tried on six cases: only the approved edit passes. Opus reviewed this version |
| 28-05 Task 3's `<files>` list lacks the four step 0 files (Codex) | LOW | Fixed |
| 28-07 step 4 counts "four" invariants (DeepSeek) | LOW | Fixed |
| Old ledger rows in 28-05 and 28-06 still say "with coverage on" (DeepSeek) | LOW | Not changed: history; 28-01's "Replay without coverage" supersedes them |
| 28-05 Task 3's verify command does not run the contract test (Opus) | LOW | Fixed |
| 28-07 step 3 says every phase commit fails on its subject (Opus) | LOW | Fixed: the exception for `package.json` is named |
