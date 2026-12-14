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
