---
status: fixing
trigger: "Sun corona about 2.8x dimmer than Oolite's capture (Phase 22.3, plan 22.3-08, FIDELITY E-230)"
created: 2026-11-30
updated: 2026-11-30
---

# Debug: sun corona dimmer than Oolite's capture

## Symptoms

- **Expected:** Wegolite's corona, ported from Oolite's ring table (`OOSunEntity.m:440-545`: five ring radii `R`, `R + w/15`, `R + w/3`, `R + w/1.5`, `R + w` with `w = 8 x corona_flare x R`; rings 0 and 1 the disc colour at alpha 1.0 and 0.95, rings 2 and 3 the outer corona colour at 0.6 and 0.1, ring 4 black at 0; every alpha x `_sunCoronaAlphaFactor` 0.005; colours x `_sunBrightnessFactor` 80; additive `GL_SRC_ALPHA, GL_ONE`), drawn through Oolite's ACESFilm tone map, should match plan 22.3-01's bloom-off `sun-corona` patches of the Oolite reference capture with a fitted scale k near 1.
- **Actual:** `tests/render/sun.test.ts` prints a fitted k (Wegolite's `coronaProfile` in `src/render/bodies/sun.ts` against `tests/fixtures/oolite-reference/scene-colour.json`) of 3.29 in Lave, 2.23 in Oresri, 2.46 in Isence, 3.38 in Biramabi, 2.79 pooled over 20 patches. The residual changes sign along the band: Oolite is brighter than the fit near the sun's limb and at ring 3, darker at ring 2. 11 of 20 patches lie outside their uncertainty. Example: at k = 1, Lave's ring-2 patch is predicted at about 90 levels; the capture reads 141.
- **Errors:** none; the comparison is recorded, not gated (plan 22.3-08 review round 1: "the corona comparison is recorded with the glare noted, not gated").
- **Timeline:** first measured by plan 22.3-08 (merged at 0d21a29e on 2026-11-30). Before that, Wegolite's corona was an invented canvas gradient, so there is no earlier faithful baseline.
- **Reproduction:** `docker compose run --rm test npx vitest run tests/render/sun.test.ts` prints the per-system k and the per-patch table; the full table is in `.planning/phases/22.3-scene-visual-fidelity-tone-mapping-sun-colour-lighting-and-s/22.3-08-SUMMARY.md`.

## Already ruled out (orchestrator, from source)

- Double drawing: Oolite draws one ring set per frame (`Universe.m` opaque pass with `lastDrawCounter`; `OOSunEntity.m:307-436`, `drawImmediate` draws opaque then translucent parts once; `glDrawElements(GL_TRIANGLES, 24 * 360, ...)` is 8640 indices = 2880 triangles = four bands, one ring set).
- Blend mode: `OPENGL_STATE_ADDITIVE_BLENDING` is `GL_SRC_ALPHA, GL_ONE` (`OOOpenGLStateManager.m:559-578`).
- `drawStarGlare` is only drawn when the camera is inside the corona (plan 22.3-08 executor).

## Candidate areas (not yet checked)

- Oolite's ring geometry: each ring vertex sits at `z = -r^2 * rm^2 / z_distance` (`calculateGLArrays`), so the rings are not on a flat camera-facing plane; perspective may move the projected radii relative to Wegolite's flat plane.
- `drawDirectVisionSunGlare` (`SUN_DIRECT_VISION_GLARE`): a full-screen quad of `discColor` at alpha up to `0.0085 x factors`; is it compiled in, and did plan 22.3-08's glare reference patch measure it?
- Vertex colour handling in Oolite's fixed-function path: clamping (`GL_CLAMP_VERTEX_COLOR` / `glClampColor`) of colours of 80, and Gouraud interpolation of colour and alpha separately (Oolite's `lerp(colour) x lerp(alpha)`) versus Wegolite's profile.
- The capture's camera pose and patch radii (projection fact from plan 22.3-01: Oolite's `fovValue` 57.2 is the HORIZONTAL field of view; the eye is offset (0, 7.25, 31) m from the ship centre).
- The fixture reader and the tone-map decode used for the fit (`src/render/oolite-output.ts`).
- Oolite's sun `collision_radius` vs the radius Wegolite uses for `R`, and `cor16k` vs `8 x corona_flare x R` (`OOSunEntity.m:399-402, 675`).

## Constraints

- Runs in parallel with the wave 5 executor (plan 22.3-15, HDR output route) in a worktree. Until the orchestrator says wave 5 is merged, do NOT edit `FIDELITY.md`, `CHANGELOG.md`, `.planning/PROJECT.md`, `src/render/exposure.ts`, `src/app/boot.ts`, or any file in plan 22.3-15's `files_modified`; write proposed record changes into this file instead. A code fix may touch `src/render/bodies/sun.ts` and `tests/render/sun.test.ts`.
- Any fix that changes the corona's displayed values needs FIDELITY E-230 rewritten after wave 5 merges.
- Oolite source: `/home/opencode/git/oolite` (codebase-memory project `oolite`). The real headless Oolite runs on the remote via `tools/oolite-reference/run-remote.sh` if a new capture is needed.
- Tests run in Docker only; the full suite and browser specs on the remote via `~/.claude/scripts/wegolite-remote-run.sh`. No push, no tag (deploy hold).

## Current Focus

bug_class: Bohrbug (deterministic: the fit is a pure Node computation on a committed fixture; the render gap is pure geometry)
hypothesis: H1 CONFIRMED (see Evidence). Second finding G1 (screen-parallel corona plane) confirmed by a Node geometry model; G2 (ring depth r^2/d and disc fan) confirmed, decided as D1 option B.
next_action: (continuation 2026-11-30) apply the answered decisions: (1) re-check the close-range hiding of the eye-facing plane with a Node scratch `/tmp/corona-debug/hidden.ts` run in the test container (d = 1.5, 2, 3, 4, 7, 12 R; all four systems); (2) D2 gate in tests/render/sun.test.ts; (3) D3 comments in tests/render/scene-colour.oolite.test.ts, sun.test.ts, tools/oolite-reference/README.md; (4) todo `.planning/todos/pending/2026-11-30-sun-close-range-corona-geometry.md`; (5) tripwire guard test on sun heat; (6) rewrite the proposed record changes; then targeted Docker runs, commit, close.

decisions_answered (2026-11-30, from the checkpoint response):
  - "D1: option B (owner; fable, opus and sonnet agreed independently). Keep the flat eye-facing plane and the sphere; record the close-range consequence in FIDELITY E-230 as a proposal applied after wave 5 merges; add a todo and a tripwire guard test. Re-check the claim 'at 2 R or closer the corona is completely hidden' (fable's hand figure: hidden only inside about 1.155 R at d = 2 R, while Lave's corona reaches 1.228 R and Oresri's 1.540 R)."
  - "D2 (three-model consensus): gate the corona fit in tests/render/sun.test.ts: exactly 5 bloom-off patches per system and 20 pooled; per-system k in [0.85, 1.15]; pooled k in [0.93, 1.07]; per patch and channel at the fitted k |residual| <= max(uncertainty, 1 level); per-system RMS residual over unsaturated patches <= 4 levels; saturated (ring1, on the disc) patches measured >= 254 and predicted 255. The test states what the gate guards (coronaProfile, 80 x 0.005, the tone-map model, content values) and what it does not (the rendered plane), and that the ring1 patches are not informative about k."
  - "D3 (majority 2 of 3, option b): leave the fixture's on-axis fields (`coronaProfile[].radiusSun`, `scene[sun-corona].geometry.radiusSun`, `sunClose.limbPxPredicted`, `sunClose.bandSpanPx`) unchanged as the record of plan 22.3-01's reader; document them as on-axis and not for ring radii (scene-colour.oolite.test.ts near the strict schema and the ordering check, sun.test.ts where `fixtureR` is printed, tools/oolite-reference/README.md 'Scene colour measurement (Phase 22.3)'); optionally assert that `fixtureR` equals the on-axis formula applied to `radiusPx`."

open_decisions:
  - "D1 (fidelity, render): port Oolite's ring geometry (G2): rings pulled toward the eye by r^2/d and the disc as Oolite's flat fan to ring 0, instead of the flat plane through the centre and the true sphere. Remaining gap after F2 (Node model, Lave band RMS): 19.6 levels at 7 R, 7.0 at 12 R, 1.1 at 30 R; corona fully hidden at 2 R or closer while Oolite's fills the view. Options: A = full port (BufferGeometry of 1 + 5 x N vertices, z = r^2 scaled by 1/d per frame, eye-facing; disc fan replaces the sphere; ring colours at time means as now); B = keep the plane, record the consequence in E-230 (text proposed below); C = A for the corona only, keep the sphere (leaves a gap between the sphere's limb and ring 0: 1.8 px at 7 R, about 105 px at 2 R, at the capture's 1173.9 px focal length). Moves test pins in sun.test.ts (the texture-per-texel case) and revises E-230's recorded 'flat plane' divergence."
  - "D2 (test): gate the recorded fit, e.g. every system's k within [0.85, 1.15] and every patch within its uncertainty (today 0.934 to 1.069, all 20 within)."
  - "D3 (fixture): the fixture's `coronaProfile[].radiusSun` (and `scene[sun-corona].geometry.radiusSun`, `sunClose.limbPxPredicted`) hold the on-axis reading; correct them (values from the off-axis model: Lave ring2 1.0251 etc.) or leave them with the test no longer reading them (current state)."

reasoning_checkpoint:
  hypothesis: "The recorded k of 2.2 to 3.4 is caused by the comparison, not by Wegolite's corona values: plan 22.3-01's reader converted patch pixels to ring radii with the on-axis projection about the projected sun centre, while the sun was 9.67 deg off axis and all patches lie on its outward side, so each patch's true ring radius is 4 to 5 % smaller (e.g. 1.025 instead of 1.076) where Oolite's profile is brighter."
  confirming_evidence:
    - "Capture screenshot: disc edge at 181 px right, 172.5 left, 174 to 175 up/down of (840, 360); the off-axis projection of Oolite's ring 0 predicts 180.6 and 171.9"
    - "Refit with off-axis per-pixel radii and the unchanged coronaProfile: k = 1.070, 1.070, 0.935, 0.960, rms 0.8 to 1.8 levels; on-axis per-pixel radii reproduce k = 2.3 to 3.6"
    - "Independent screenshot lines (right, left, up) fit one k of 1.00 to 1.07 per system"
  falsification_test: "If the off-axis refit had left k near 2.8, or if the left and up lines had needed a different k from the right line, H1 would be wrong. Neither happened."
  fix_rationale: "F1 makes the recorded comparison use Oolite's actual geometry (eye-facing billboard, rings pulled toward the eye), which removes the false 2.8 at its source; no Wegolite brightness constant changes because the profile already matches at k = 1. F2 fixes the separate rendering bug that made the visible corona dim off axis."
  blind_spots: "Per-vertex noise and shimmer are still modelled by their time means (E-230); one capture pose (d = 7, 9.67 deg) for all systems; the principal point is assumed at the window centre (consistent with the disc edges to 0.5 px); Lave's nebula behind the far right of the line adds up to 19 levels there, outside the patches."
  candidate_causes:
    - "data/measurement: the fixture's radiusSun from an on-axis inverse projection (CONFIRMED)"
    - "code: a missing Oolite brightness factor or double draw in sun.ts (ELIMINATED by k = 1 with correct radii)"
    - "config/environment: bloom not off, glare not filtered, exposure != 1 in Oolite's final pass (ELIMINATED: glare-ref at the dither floor in three systems, exposure 1.0 in oolite-final.fragment, bloom-off rows differ from bloom-on rows)"
    - "code (render): screen-parallel corona orientation and missing ring depth (CONFIRMED as separate rendering gaps G1, G2; they do not affect the fit, which evaluates coronaProfile directly)"
  and_gate: "no for the fit (one cause fully explains k); the user-visible dimness has two independent contributors (G1 orientation, G2 ring depth), each sufficient on its own in its own regime"

## Evidence

- timestamp: 2026-11-30 (this session)
  checked: Oolite `OOSunEntity.m:307-545`, `Universe.m:4540-4665`, `OOMatrix.m:186-205`, `Universe.m:343-345`, `oolite-final.fragment:754-856`
  found: one ring set per frame (the `lastDrawCounter` guard; the sun's translucent call draws nothing); vertex/fragment colour clamping is off (`glClampColor(..., GL_FALSE)`); the final pass has exposure 1.0 and nothing between the scene buffer and ACESFilm except bloom (off) and saturation 1; `OOMatrixForBillboard(position, viewpointPosition)` makes the ring plane perpendicular to the EYE-to-sun line (z axis = normalised sun - eye), and ring vertices sit at z = -r^2 rm^2 / d, i.e. pulled toward the eye; `SUN_GLARE_CORONA_FACTOR` 0.5 so `drawStarGlare` needs alt < 0.46 R in Lave (camera is at 6 R altitude): not drawn.
  implication: the Oolite side of the ring table (colours, alphas, factors, blend) is ported correctly in `coronaProfile`; nothing in Oolite's pipeline multiplies the corona by about 2.8.

- timestamp: 2026-11-30
  checked: the capture's own screenshot `/tmp/oolite-scene-lave-scene-accepted/screenshots/67-sun-close-bloom-toggled.png` (bloom off, pass 2), radial pixel lines from the logged projected centre (840, 360); the probe's POSE line (Latest.log:95: eye, pFwd, pRight, pUp, sun position, sunRadius 84449.09, sunDistance 591143.66 = 7.0 R)
  found: the saturated disc ends at 181 px to the RIGHT of (840, 360) but at 173 px to the left, 175 up, 174 down; the corona is far wider on the right (level 74 at 200 px right, 21 at 200 px left). The sun's direction is 9.66 deg off the view axis (dot with pFwd 0.98580), exactly 200 px to the right (f = 1173.9) and 0 px vertically. Off-axis projection of Oolite's disc edge (ring 0, tan phi = 7/48): right f tan(theta0 + phi) - 200 = 180.6 px, left 171.9 px — matches the measured 181 and 172.5. The fixture's `sunClose.limbPxMeasured` 181 against `limbPxPredicted` 171.183 is this effect, not a saturated inner corona.
  implication: every `coronaProfile` patch (rects x = 1012..1037, y = 358, all on the right side) was mapped to `radiusSun` with the on-axis formula; their true ring radii are smaller. Example: Lave "ring2" at 184.8 px is at rho = 1.022 (between ring 0 and ring 1), not 1.076.

- timestamp: 2026-11-30
  checked: H1 test. Scratch `/tmp/corona-debug/fit.ts` (tsx in the test container, imports the unchanged `coronaProfile`, `sunDiscColour`, `ooliteLevelOfHdr`): every pixel of each 5 x 5 bloom-off patch rect mapped to a ring radius, the predicted level averaged over the 25 pixels (pixels with rho < 1 take the disc colour, saturated), dither 0.5 per unsaturated pixel, k fitted by a grid over [0.05, 6]; no glare/background term. All four sessions share the pose: projected centre (840, 360), d = 7 R, f = 640 / tan(28.6 deg) = 1173.9 px, principal point (640, 360) (checked by hand from Lave's POSE line: sun direction . pRight / . pFwd = 0.17039 -> 200.0 px, . pUp = 0.0000).
  found: |
    on-axis radii (the fixture's mapping, per pixel): k = 3.570 Lave, 2.285 Oresri, 2.600 Isence, 3.620 Biramabi, rms 28 to 35 levels (reproduces plan 08's 2.2 to 3.4).
    off-axis radii (Oolite's eye-facing billboard): k = 1.070 Lave (rms 1.41 levels), 1.070 Oresri (0.84), 0.935 Isence (1.78), 0.960 Biramabi (1.53). At k = 1 every patch is within a few levels, including the edge-straddling ring1-2 patches: Lave ring1-2 measured 233.8, predicted 233.3; Lave ring2 141.7 vs 138.6 (true rho 1.025); Biramabi ring2 (116.4, 138.2, 142.8) vs (117.1, 141.2, 143.8); Oresri ring3 (54.8, 49.6, 37.9) vs (51.4, 46.2, 34.8). The "ring1" patches are inside the disc (rho 0.968 to 0.989), hence 255.
    independent check on the screenshots (row y 358..362 both sides of the sun, column x 838..842 upward; scratch `extract.py` -> `/tmp/corona-debug/lines.json`): k fitted over the right, left and up lines = 1.030 Lave (rms 6.67, the nebula adds 8 to 19 levels beyond 256 px right), 1.065 Oresri (1.94), 1.000 Isence (2.12), 1.015 Biramabi (3.35). The left side (compressed by perspective) and the up side (tangential) fit with the same k as the right side.
  implication: H1 CONFIRMED. Wegolite's `coronaProfile` (Oolite's ring table, colours, alphas, activity and radius factors at 80 x 0.005) reproduces Oolite's measured corona at k = 1 within about 7 % in every system; the 2.8 was a geometry error in the comparison, not a missing brightness factor. The sign-changing residual came from the patches sitting at rho 0.97 to 1.29 instead of the recorded 1.01 to 1.36.

- timestamp: 2026-11-30
  checked: the RENDERED geometry. Scratch `/tmp/corona-debug/render.ts`: per view direction along the radial line, Oolite (eye-facing billboard, rings pulled toward the eye by rho^2 R / d, disc = flat fan to ring 0) against Wegolite as built (true sphere of radius R, corona plane through the sun's centre with the camera's quaternion, i.e. screen-parallel, depth-tested against the sphere) and against Wegolite with an eye-facing plane; Lave's profile at k = 1, green level.
  found: |
    capture pose (9.67 deg off axis, d 7), px from the sun centre: Oolite / Wegolite screen-parallel / Wegolite eye-facing
      outward 184: 142/84/128, 192: 109/49/83, 200: 72/15/50, 208: 39/0/16
      inward -184: 98/84/75, -192: 60/49/36, -200: 21/15/8
    on axis, d 7: 184: 95/73/73, 192: 60/35/35, 200: 21/8/8 (orientation irrelevant on axis)
    on axis, d 12: 104: 112/104/104, 112: 44/35/35
    20 deg off axis, d 12: outward 120: 126/27/119, 128: 66/0/59; inward -116: 94/61/84
    25 deg off axis, d 7: inward -200: 139/85/119, -216: 64/18/41
    on axis, d 2: Oolite's disc fan reaches 760 px and its corona 255 -> 9 levels out to 1080 px; Wegolite's sphere ends at about 680 px and its corona is entirely hidden behind the sphere (0 everywhere)
  implication: |
    two geometric gaps make Wegolite's RENDERED corona dimmer and thinner than Oolite's even though the profile is right:
    (G1) orientation: `update` copies the camera quaternion, so the plane is screen-parallel; Oolite's `OOMatrixForBillboard(position, viewpointPosition)` faces the eye. Off axis the plane is foreshortened on the outward side, behind the sphere's radially stretched limb (capture pose outward 58 to 60 levels darker than Oolite; 20 deg off axis at 12 R up to 100). The module's own comment says "The corona always faces the viewer", so this is an implementation bug, not a recorded choice.
    (G2) depth of the rings: Oolite pulls ring rho toward the eye by rho^2 R / d (`calculateGLArrays`, z = -r^2 rm^2 / z_distance), so ring rho appears at atan(rho d / (d^2 - rho^2)); Wegolite's plane at the centre shows it at atan(rho / d), and the true sphere is smaller than Oolite's disc fan (asin(1/d) vs atan(d / (d^2 - 1))). About 20 levels darker on the band at 7 R, 8 to 10 at 12 R, and no corona at all at 2 R or closer. FIDELITY E-230 records the flat plane "in place of Oolite's ring geometry" but not these consequences.

- timestamp: 2026-11-30
  checked: which disc Oolite draws, from the same Lave bloom-off screenshot's disc edges against two models at the capture pose (theta0 9.669 deg, f 1173.9 px)
  found: measured edge 180.5 to 181 px right and 172.5 px left of (840, 360); Oolite's flat fan to ring 0 (angular radius atan(7/48) = 8.297 deg) predicts 180.6 and 171.9; a true sphere (asin(1/7) = 8.213 deg) predicts 178.8 and 170.2
  implication: the capture confirms Oolite's disc is the fan to ring 0, about 2 px wider than Wegolite's true sphere at 7 R (the gap grows to about 105 px at 2 R); relevant to decision D1, not to the fit (the fit's disc pixels use ring radius < 1, i.e. the fan)

## Eliminated

- hypothesis: Wegolite's corona lacks a brightness factor Oolite applies (a second ring set, a different alpha factor, clamped or doubled vertex colours, an exposure in the final pass)
  evidence: with Oolite's geometry the unchanged `coronaProfile` at 80 x 0.005 fits the capture at k 0.93 to 1.07 (rms 0.8 to 1.8 levels); Oolite draws one ring set (`lastDrawCounter`), disables colour clamping (`Universe.m:343-345`) and has exposure 1.0 (`oolite-final.fragment:756`)
  timestamp: 2026-11-30
- hypothesis: glare (direct-vision or star glare) adds light over the band
  evidence: `sunGlareFilter` 1 for the shot; the glare reference sits at the dither floor in Oresri, Isence, Biramabi (Lave's reads the nebula); `drawStarGlare` needs altitude below 0.46 R; and k is 1 without any glare term in the scratch fit
  timestamp: 2026-11-30
- hypothesis: the bloom-off rows are mislabelled
  evidence: bloom-on rows differ strongly (Lave ring2 219 on vs 141 off) and the off rows fit the bloom-free model to about 1.5 levels
  timestamp: 2026-11-30

## Resolution

root_cause: |
  The recorded k of about 2.8 was a geometry error in the comparison, not a missing brightness in Wegolite. Plan 22.3-01's capture put the sun 200 px right of the window centre (9.67 deg off the view axis) and placed all five corona patches on its outward side, then converted their pixel distance from the projected centre into ring radii with the ON-AXIS projection `atan(r d / (d^2 - r^2))` (the plan's own text specified it). Oolite's disc and rings sit on a billboard facing the eye (`OOMatrixForBillboard(position, viewpointPosition)`, `OOSunEntity.m:243`), and perspective stretches the outward side of an off-axis billboard, so every patch's true ring radius is 4 to 5 % smaller than the fixture's `radiusSun` (Lave "ring2": 1.025, not 1.076), where Oolite's profile is much brighter. With the true radii, Wegolite's `coronaProfile` at Oolite's 80 x 0.005 matches the capture: k = 1.045 Lave, 1.069 Oresri, 0.934 Isence, 0.947 Biramabi, 0.996 pooled, all 20 patches within their uncertainty.
  Separate rendering finding: Wegolite's corona plane copied the camera's quaternion (parallel to the screen) where Oolite's billboard faces the eye, so off axis the visible corona was foreshortened on its outward side and partly hidden behind the sphere's limb (Node model of the band, Lave: 35.6 levels RMS below Oolite at the capture pose, 54.0 at 20 deg off axis and 12 R, 31.8 at 15 deg and 20 R). A remaining geometric gap (G2, rings pulled toward the eye by r^2/d and the disc fan) is held for a decision.
fix: |
  F1 (tests/render/sun.test.ts, recorded fit): each patch pixel's ring radius is derived from the patch rectangle and the session's logged pose (horizontal fovValue, window centre, projected sun centre, distance in sun radii) through Oolite's eye-facing billboard geometry; the predicted patch mean averages the 25 pixels (pixels inside ring 0 show the opaque disc; dither per unsaturated pixel); the fixture's on-axis `radiusSun` is printed as `fixtureR` for comparison only; bloom-off rows are selected by their own `bloom` label (the old `bloomDefault`-based expression would have picked bloom-on rows had the default been off). Still recorded, not gated.
  F2 (src/render/bodies/sun.ts): `update` turns the corona plane to face the eye (`camera.getWorldPosition` + `corona.lookAt`), as Oolite's billboard does; header comment updated (eye-facing plane; the r^2/d pull named as not ported, E-230). New test "the corona faces the eye" (three sun positions, rotated camera): every corner of the plane at one angle from the eye-to-sun line within 1e-6 rad; fails on the old code by 0.8e-3 to 1.3e-3 rad.
verification:
  target_test: { result: pass, note: "orientation cases 3/3 pass; recorded fit prints k 1.0448 / 1.0690 / 0.9341 / 0.9466, pooled 0.9960, all 20 patches fits=yes (was 2.79 pooled, 11 of 20 outside)" }
  mutation_check: { result: skipped, reason_if_skipped: "no Stryker in the repository", mutant_killed: "manual mutant = the old `corona.quaternion.copy(camera.quaternion)`: killed by all three cases (corner-angle spread 1.06e-3, 0.84e-3, 1.35e-3 rad against the 1e-6 bound)" }
  no_op_deletion: { result: pass, deletion_justified_by_rca: "n/a: F2 replaces one orientation line with lookAt; F1 replaces the fixture-radius lookup with a per-pixel geometric model; nothing is skipped or weakened (the fit was and stays recorded)" }
  adjacent_tests: { result: pass, suites_run: ["docker compose run --rm test npx vitest run tests/render tests/app/dispose.test.ts: 27 files, 576 tests passed", "typecheck exit 0", "lint exit 0 (Prettier applied to sun.test.ts)", "remote verify at f8ed040f (contains c7f7a2ea): wrapper exit 0, 518 s; Vitest 347 files passed, 1 skipped; 11,295 tests passed, 16 skipped; e2e smoke 28 passed"] }
  revert_and_reconfirm: { result: pass, bug_returned_on_revert: true, fixed_on_reapply: true, note: "F2: old sun.ts restored from HEAD -> 3 failures; fixed sun.ts -> 21/21 pass. F1: the same per-pixel model with on-axis radii gives k 3.57 / 2.29 / 2.60 / 3.62, with Oolite's off-axis radii 1.07 / 1.07 / 0.94 / 0.96 (scratch fit.ts)" }
  guardrail_verdict: accepted
  commit: c7f7a2ea
files_changed: [tests/render/sun.test.ts, src/render/bodies/sun.ts]

## Proposed record changes (apply only after wave 5 merges; not applied here)

FIDELITY.md E-230, divergence cell — replace the geometry sentence and everything from "The disc saturates to white in every system" through "the test prints it (tests/render/sun.test.ts, corona band fit)." with:

> divergence: Wegolite's flat corona plane, through the sun's centre and facing the eye as Oolite's billboard does (`OOMatrixForBillboard`, `OOSunEntity.m:243`), carries Oolite's five ring radii, ring colours and strength (the disc colour x 80 at alpha 1 and 0.95, the outer corona colour at 0.6 and 0.1, black at the edge, every alpha x 0.005) in place of Oolite's ring geometry, which pulls each ring of radius r toward the eye by r^2/d (`OOSunEntity.m:481-487`) and draws the disc as a flat fan out to ring 0: from close by Oolite's ring rho lies at atan(rho d / (d^2 - rho^2)) and the plane's at atan(rho / d), and Oolite's disc reaches atan(d / (d^2 - 1)) where the sphere's limb is at asin(1/d), so in a Node model of Lave's band the plane reads about 20 levels (RMS) below Oolite at 7 sun radii, 7 at 12 and 1 at 30, and at 2 sun radii or closer the corona is hidden behind the sphere; the mean activity and radius factors are ported from corona_hues, and only the per-vertex noise around those means, its drift in time (the shimmer) and the random hue drift are not; [keep the green-clamp and ring-0 sentences as they are]. The disc saturates to white in every system as Oolite's own disc does (the capture's 7-radii disc reads 255, 255, 255, Biramabi 254.6), so the corona band is the non-saturating measurement. The capture's sun is 200 px right of the window centre with all five profile patches on its outward side, where perspective stretches Oolite's eye-facing billboard, so each patch pixel's ring radius is taken from that geometry and the logged pose (the fixture's on-axis `radiusSun` puts every patch 4 to 5 % too far out and gave the earlier k of 2.2 to 3.4). One scale k fitted on Oolite's displayed levels across the five bloom-off patches per system (k = 1 is Oolite's 80 x 0.005) gives k 1.045 in Lave, 1.069 in Oresri, 0.934 in Isence, 0.947 in Biramabi and 0.996 pooled over 20 patches, every patch within its uncertainty (a one-pixel move and Oolite's radius noise of 2 % of the sun's radius, in quadrature); at k = 1 Lave's ring-2 patch (ring radius 1.025) is predicted at 139.9 levels against 141.7 measured and Biramabi's at 117.7, 141.8, 144.4 against 116.4, 138.2, 142.8. The test prints the fit (tests/render/sun.test.ts, corona band fit).

(The E-230 Wegolite cell `src/render/bodies/sun.ts:200` must be checked against the new line of `coronaProfile` after the edit: the header grew by two lines, so it is now about :202.)

CHANGELOG.md, `## [Unreleased]` → `### Fixed`:

> - The sun's corona now surrounds the sun evenly wherever the sun is on the screen, as in Oolite: away from the screen centre it used to look squashed and partly hidden behind the sun on the side facing the screen's edge.

Facts for later waves (22.3-ORCHESTRATOR-NOTES.md, wave 4 corona bullet): replace "Cause not found ..." with "Cause found (debug session sun-corona-dimmer-than-oolite): the fit read ring radii with the on-axis projection while the capture's sun was 200 px off centre; with Oolite's eye-facing geometry k = 0.996 pooled. Any later replay of a capture patch must take angles between rays through the pixel and the object's centre, not pixel distances from its projected centre."
