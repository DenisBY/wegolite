# Phase 28: Close-Range Sun - Research

**Researched:** 2026-12-14
**Domain:** Three r187 custom geometry and materials (WebGL2, log depth, HDR output contract), a line-for-line port of Oolite's `OOSunEntity` corona and star glare, and headless-Oolite reference captures
**Confidence:** HIGH for the formulas, the blast radius and capture feasibility (Oolite source read line by line, one feasibility capture run and checked against a computed prediction). MEDIUM for the shimmer comparison method and the cost of the D-03 candidate (not measured yet; both need model consensus and a measurement).

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Corona shimmer and hue drift (owner, 2026-12-14)
- **D-01:** Port Oolite's corona shimmer in full. This reverses the "time means only" part of FIDELITY E-230:
  - the per-vertex noise of rings 1-3: the radius factor `rm = 1 + (0.04 / j) x ...` and the colour activity term `activity[j-1] + rv x activity[j+3]`, `OOSunEntity.m:476-480, 528-536`;
  - the per-vertex green clamp (`:537-539`), which replaces today's mean clamp;
  - the blend of two noise sets by `corona_stage` (`pt0`, `pt1`, `:452-453`);
  - the stage's drift, `corona_stage += corona_speed_factor x dt`, with the second set refreshed at each wrap (`:295-301`);
  - the speed from `corona_shimmer` by Oolite's init rule (`:141-147`); the compiled per-system `corona_shimmer` and `corona_hues` already exist in `src/content/schemas/system.ts:79-80`.

  The noise comes from a render-only generator, never a sim RNG stream: the render stays downstream of the sim, and nothing hashed moves. Oolite's noise comes from its session `randf`, so no frame-for-frame match is possible. The comparison against the captures must therefore separate the means from the noise (see D-09).
- **D-02:** Port the random corona hue drift with the shimmer: `hue_drift = 0.0038 x |randf - randf|`, tripled for the outer corona colour (`OOSunEntity.m:76-83, 114-116`), drawn from the same render-only generator. Tests pin the generator's seed. The existing gated 7 R fit (`tests/render/sun.test.ts`) must still pass (success criterion 3).
- **D-03:** Two shimmer variants; the owner picks by eye (owner, 2026-12-14, after asking whether Fable or Opus could design a more realistic one).
  - **The baseline.** Oolite's shimmer (D-01 and D-02) is built first. It is the variant compared against the captures.
  - **The candidate.** A separate, later plan builds one Wegolite-designed, more realistic shimmer on the same geometry.
  - **What the candidate may change.** It works only inside the corona band, because the disc saturates to white under the tone map and any surface detail there would be invisible. It keeps Oolite's ring radii, ring colours and mean strength, so the capture comparisons and the 7 R fit still hold for its means. It may change only how the band moves and varies.
  - **The cost.** The candidate's GPU cost, including the fill rate of a wide band close to the sun, is measured against the draw-call and frame budget before the owner sees it.
  - **The owner's pick.** The owner sees both variants as video, side by side with headless-Oolite footage of the same pose, on the remote test machine's GPU browser (Lave and one more system, at 2 R or so). This is the phase's one owner checkpoint (`checkpoint:decision`).
  - **If the candidate wins.** A FIDELITY row records the owner's visual choice as the reason. The fidelity rule still needs reviewer agreement in plan or code review, as for the light mask (todo `2026-12-09-light-mask-oolite-particle-blur`, the same "decide by how it looks" precedent).
  - **After the pick.** The losing variant's code is removed, not kept behind a flag. There is one shimmer path.

  **Reversibility:** reversible. A shimmer variant is local to the corona shader and its inputs.

#### Oolite's close-range artefacts (owner, 2026-12-14)
- **D-04:** By default, draw what Oolite draws close to the sun, including a ring behind the eye. Oolite's guard `inner_radius >= z_distance` is commented out (`OOSunEntity.m:440`), so it lets the GPU clip the triangles; Wegolite does not cull them either (Pitfall 12). If the captures show a clear visual artefact in Oolite (torn triangles, wedges, a brightness jump at the eye plane), Wegolite fixes it without an owner checkpoint:
  1. the reviewer models agree on the fix;
  2. a FIDELITY row records the artefact, the fix and the capture that showed it.

#### Inside the sun before Phase 29 (owner, 2026-12-14)
- **D-05:** No special case for an eye inside the sun (`d < R`), which the player can reach until Phase 29 makes contact lethal. The render follows Oolite's formulas:
  - the star glare returns at a negative altitude (`if (alt < 0) return`, `OOSunEntity.m:592-594`);
  - the disc fan and the rings are drawn as the formulas place them, and the GPU clips them.

  The only guarantees are finite values (no NaN in a uniform or an attribute), no exception and no error-black frame, covered by a test at `d` below 1 and at `d` equal to 1. Phase 29 closes the window.

#### Settled by the roadmap, the todo and the research (recorded so nobody reopens them)
- **D-06:** The geometry follows the todo `2026-11-30-sun-close-range-corona-geometry` (decision D1, option A):
  - one indexed `BufferGeometry` holding the centre and five rings of 360 vertices;
  - the disc a flat opaque fan out to ring 0, with blending off;
  - the corona bands additive;
  - each ring vertex at the lateral radius `r x rm`, pulled toward the eye by `z = r^2 rm^2 / d`;
  - `d` taken from the **camera's** distance to the sun's centre (Oolite's `cam_zero_distance`), never the ship's (Pitfall 13);
  - a billboard basis built by hand, as `OOMatrixForBillboard` builds it, with no `lookAt` pole flip (Pitfall 12);
  - the log-depth shader chunks, because the renderer uses `logarithmicDepthBuffer: true` (`src/app/boot.ts:76`);
  - the new material(s) registered in `tests/guards/tone-map-coverage.test.ts`.

  The sphere goes, not "option C" (sphere plus rings).
- **D-07:** The star glare:
  - It is a second full-screen overlay of the `src/render/bodies/sun-glare.ts` kind: depth off, premultiplied colour x alpha in RGB (rule P, `src/render/exposure.ts`), Oolite's `GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA`.
  - It is drawn after the direct-vision glare and before the HUD, as in `Universe.m:4660-4665`. `SUN_GLARE_RENDER_ORDER` is already `Number.MAX_SAFE_INTEGER`, so the order of the two overlays needs an explicit mechanism and a test.
  - Its alpha is `0.005 x (1 - alt / corona)^2`, with `corona = cor16k / SUN_GLARE_CORONA_FACTOR` (0.5), that is `16 x corona_flare x R`, and the disc colour x 80.
  - It is not drawn while docked (`displayGUI`). The break-pattern hiding follows the owner's direct-vision decision of 2026-11-30 (by the formula in the launch and arrival views; the station and the witchpoint never lie inside the glare altitude, so the case is moot). The pause keeps the last frame.
- **D-08:** A new test pins the order "place, then update" in `src/render/sync.ts`: the corona is placed by `placeRelative`, then `scene.sun.update` turns it (Pitfall 13).
- **D-09:** Captures and comparison:
  - **What to capture.** New headless-Oolite captures (`tools/oolite-reference/run-remote.sh`; the probe follows "Scene colour measurement (Phase 22.3)" in `tools/oolite-reference/README.md`) at 2, 3 and 4 R, with the sun on and off the view axis, bloom off and `sunGlareFilter` 1. Add the behind-the-eye ring case (Oresri, ring 4 at 1.5 R) and one shot inside the glare altitude (below 0.456 R in Lave).
  - **How to read them.** Read each radial profile on several sides of the sun by the angle between the rays through the pixel and through the sun's centre (as `ringRadiusAt` in `tests/render/sun.test.ts`), never by the pixel distance with the on-axis formula.
  - **When to set the tolerances.** They are written before the comparison runs. Because of D-01 the captures carry Oolite's random shimmer, so the reading must handle it (several frames per pose, a mean over them, or a noise envelope).
  - **Who decides.** The tolerances and the noise handling are test decisions and go to model consensus, not to the owner.
  - **Where the data goes.** Into a new fixture of their own, not into `scene-colour.json` (see Reviewed Todos).
- **D-10:** Far from the sun nothing changes:
  - the existing gated fit at 7 R still passes (with the D-01 noise held at a pinned seed, or read by its mean);
  - the billboard does not flip over the sun's pole;
  - the draw-call budget holds (one geometry in place of today's sphere and plane; the star glare adds one conditional call inside its altitude only; the census ceiling and its named conditional calls are updated with a measured cause).
- **D-11:** The tripwire `tests/guards/sun-proximity-tripwire.test.ts` is retired in the commit that ports the geometry, and its token list is never weakened before then (Pitfall 11). FIDELITY E-230 is rewritten: the geometry and the shimmer are ported, and whichever divergence remains after D-03 and D-04 is recorded. The todo `2026-11-30-sun-close-range-corona-geometry` moves to `.planning/todos/completed/` when the closing plan is done.

#### Process steps and multi-rule decisions
- **D-12 [informational]:** Gates:
  - `verify` for every render plan;
  - `verify-full` on the remote test machine at the phase gate, automatically (a render change);
  - `npm run test:oolite-src` at the phase close;
  - no acceptance reruns (no `src/sim/` change).

  Every render task names the `threejs-shaders`, `threejs-materials` and `threejs-performance` skills (render-skills-pointer). The standing todos apply as process: `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for any new spec), and `2026-11-16-phase-14-review-followups.md`, which needs no rerun here.
- **D-13 [informational]:** Re-pins. Phase 27 D-01 extends the standing re-pin approval to all of v2.5, for twin hashes and the combat and debris goldens; no such pin should move in a render-only phase. Render pins in `tests/render/sun.test.ts` (the texture-per-texel case and others tied to the plane) move only with a measured cause. Open re-pin questions go to model consensus.

### Claude's Discretion
- How the render-only generator is seeded: per system, like `src/render/bodies/nebulae.ts` and `starfield.ts`, or per session, as Oolite's `randf` is. Either way tests pin it.
- Whether `rm`, the ring depth and the colour noise are computed in a vertex shader (two noise attributes and uniforms for `d`, the stage and the blend) or by a per-frame attribute upload. The research prefers uniforms.
- Whether the shimmer stops while paused (Oolite's update does not run while paused) and the time base it reads (`elapsedSeconds`, which `sun.update` takes and ignores today, `src/render/bodies/sun.ts:390`).
- Where the star glare lives (`sun-glare.ts` or a new `star-glare.ts`) and how the overlay order is enforced.
- The plan split, inside these constraints: the captures come first; the geometry port carries the tripwire retirement; the candidate shimmer plan comes after the baseline and ends in the D-03 checkpoint.
- Which systems the captures cover beyond Lave and Oresri (Phase 22.3 used Lave, Oresri, Isence and Biramabi).
- Oolite's `reducedDetail` ball-billboard branch (`OOSunEntity.m:360-391`) has no Wegolite counterpart unless a detail setting exists. The researcher confirms this; it is not ported.

### Folded Todos
- `2026-11-30-sun-close-range-corona-geometry.md`: the phase's own todo (`resolves_phase: 28`). Its Fix, Notes, Validation and Tripwire sections are the design input for D-06 to D-11; it is closed here.

### Deferred Ideas (OUT OF SCOPE)
- The light mask for buoy, station and police lights (`2026-12-09-light-mask-oolite-particle-blur`): a separate `/gsd-quick` task after or beside Phase 28 (owner, 2026-12-14), with candidate screenshots for the owner's pick.
- Oolite's nova shimmer speed-up and `corona_hues` change (`OOSunEntity.m:250-272`): Wegolite has no novas.

#### Reviewed Todos (not folded)
All 64 pending todos were sorted against this phase (owner rule 2026-12-01):
- **Must include:** `2026-11-30-sun-close-range-corona-geometry` (folded above). Standing, as process (D-12): `2026-11-16-ci-e2e-timeout-margins` and `2026-11-16-phase-14-review-followups`; both stay pending.
- **Worth including (proposed to the owner):** `2026-12-09-light-mask-oolite-particle-blur`, whose `resolves_phase` names "the next phase with rendering work, or a quick task". The owner chose a separate quick task (2026-12-14): different files (`buoy.ts`, `flashers.ts`, `npc-flashers.ts`) and its own capture-and-pick step.
- **Can wait, related but not touched:** `2026-12-01-scene-colour-capture-placement`. Phase 28's captures go into a fixture of their own, and `tests/guards/scene-colour-capture-tripwire.test.ts` fails any new reader of the misplaced records, so the todo stays pending.
- **Can wait, placed in later v2.5 phases:**
  - Phase 29: `2026-11-10-add-planet-and-sun-collision`, `2026-11-20-torus-nearest-surface-live-buoys`, `2026-12-02-burnt-out-wreck-visible-explosion`;
  - Phase 30: `2026-11-18-wire-the-hud-altitude-bar`, `2026-12-14-player-heat-fuel-persistence`;
  - Phase 31: `2026-12-13-unused-save-controller-economy-probe-dep`;
  - Phase 32: `2026-12-13-capsule-explosion-type`.
- **Can wait, render but unrelated files or decisions:** `2026-11-29-entity-shadows`, `2026-12-01-hdr-canvas-backbuffer`, `2026-12-01-hyperspace-break-pattern-and-jump-rings`, `2026-12-01-oolite-sky-star-sprites`, `2026-12-01-planet-sunlit-relief-normal-map`, `2026-12-01-ship-exhaust-plumes`, `2026-11-26-npc-variant-family-instancing`, `2026-11-30-title-screen-ship-visible`, `2026-12-01-comm-log-window`, `2026-11-21-planet-noise-polar-cap-one-off-ci-failure`, `2026-12-13-heat-and-damage-sparks`, and `2026-12-13-atmosphere-sky-tint-and-fog` and `2026-12-13-hud-fuel-scoop-status-indicator` (both deferred by owner S9).
- **Can wait, out of v2.5 scope (sim, UI, tooling, economy):** the remaining todos, listed one by one in CONTEXT.md.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| WORLD-29 | Close to the sun the player sees Oolite's sun: corona rings pulled toward the eye, the disc drawn as a flat opaque fan, and the star glare inside its altitude, matched against headless-Oolite captures at 2, 3 and 4 sun radii and inside the glare altitude; the sun-proximity tripwire is retired in the change that ports the geometry (todo `2026-11-30-sun-close-range-corona-geometry`). | §"Oolite's formulas, line by line" gives every constant and index the port needs. §"Capture feasibility" shows that a probe holds the eye at 1.1 to 2 R without heat death, and that one capture already confirms the star-glare formula to 0.2 level and the fan edge to 1 px. §"Blast radius" lists every consumer and pinned test that changes. §"Validation Architecture" maps the four success criteria to tests. |
</phase_requirements>

## Project Constraints (from CLAUDE.md / AGENTS.md)

- **Docker only.** Tests and builds run in containers. A green host run is not evidence. The commands are `docker compose run --rm test`, `... test npx vitest run <file>`, `... e2e sh -lc "npm run build:e2e && npx playwright test <spec>"`, `typecheck`, `lint`, `verify`, `verify-full` (remote) and `npm run test:oolite-src` (pinned tree, at the phase close).
- **Scratch files** live under `/tmp` and are mounted into the container (`-v /tmp/<dir>:/scratch`). Never add scratch files to the repository.
- **`src/sim/` must not import Three.js or touch the DOM.** The render stays downstream of the sim. The phase is render-only: no `src/sim/` change and no hashed state. Importing the seeded PRNG helpers from `src/sim/math.ts` and `src/sim/hash.ts` into render code is the established pattern (`starfield.ts:20-21`, `nebulae.ts:31-34`), and so is importing `LayoutError` (`sun.ts:46`).
- **Content data is compiled; do not hand-edit generated data.** `corona_flare`, `corona_hues` and `corona_shimmer` already exist.
- **Fidelity rule.** Oolite's behaviour is the default. A divergence needs agreement from the reviewer models in plan or code review, plus a `FIDELITY.md` row. Never diverge silently.
- **Licensing.** Oolite-derived art and config are CC BY-NC-SA 3.0. Screenshots, logs and probes stay outside the repository; only the measured numbers enter a fixture, as `sun-glare.json` does. Do not fetch Oolite files over the network: use `/home/opencode/git/oolite`.
- **Surgical changes.** Do not reformat or "improve" code outside the task. Report unrelated defects instead of fixing them.
- **English in every project file.** Add a CHANGELOG `[Unreleased]` entry in the same commit as a user-visible change.
- **Gate by change type.** Every render plan runs `verify`. `verify-full` runs on the remote at the phase gate.
- **Render tasks name skills.** Each one names `threejs-shaders`, `threejs-materials` and `threejs-performance`. Vitest and fast-check tasks name `vitest` and `javascript-testing-expert`. Browser specs name `playwright-best-practices`.
- **Never wait with `until ! pgrep -f <pattern>`.** One reference-container run at a time, under `flock /tmp/wegolite-remote-run.lock`.
- **codebase-memory.** When the MCP is available, use it before grepping, and use `rg` over `grep`.

## Summary

The phase replaces today's sun with a line-for-line port of Oolite's `calculateGLArrays`. Today's sun is a `SphereGeometry(R, 64, 32)` disc, plus a double-sided `PlaneGeometry` corona carrying a 256-texel `DataTexture` and turned by `corona.lookAt(eye)`. The port is 1801 vertices, a 360-triangle opaque disc fan and 2880 additive band triangles. Each ring vertex sits at the lateral radius `r·rm`, pulled toward the eye by `z = r²rm²/d`, where `d` is the camera's distance. The mesh is oriented by a hand port of `OOMatrixForBillboard`. Oolite's shimmer (a 729-float noise array, two blended sets, a stage that wraps at the per-sun speed) and its static hue offset come along, drawn from a per-system seeded render generator. A second full-screen overlay, the star glare (`0.005·(1 − alt/(16·flare·R))²` in the disc colour ×80), is drawn after the direct-vision glare.

Every formula was read from the Oolite checkout. One feasibility capture was run on the remote headless Oolite with a scratch probe outside the repo. A per-frame `player.ship.temperature = 0` hold keeps the eye alive at 1.1, 1.5 and 2 R. In Lave at 1.1 R, looking away from the sun, the whole frame is level 112 in green (median 112, p10 112, p90 114). Wegolite's own `ooliteLevelOfHdr`, given the formula, predicts 112.18. At 2 R the saturated disc edge lands on row 646 in all three frames; the fan predicts 645.98 and today's sphere would end at row 567. The shimmer is plainly visible: a mean |ΔG| of 2.9 levels and a maximum of 11 between frames 1 s apart. So the comparison must average several frames and several sides of the sun.

**Primary recommendation:** Port `calculateGLArrays` as a pure, DOM-free TypeScript function. It writes the position and colour/alpha arrays every frame into `DynamicDrawUsage` attributes of one `BufferGeometry` with two groups:
- an opaque `MeshBasicMaterial` fan with depth write on;
- an additive premultiplied `ShaderMaterial` for the bands, with log-depth and tone-map chunks.

The ring-0 vertices are duplicated for the fan so that the groups share no vertex. Keep `coronaProfile` as the analytic mean, so the 7 R fit stands. Add a test that the arrays at the mean noise reproduce it. Put the star glare in a new `star-glare.ts`, with explicit render orders: star glare `MAX_SAFE_INTEGER`, direct glare `MAX_SAFE_INTEGER − 1`. Capture first: 10 to 20 frames per pose, 1 s apart, read by mean over frames and azimuths, with tolerances set before the comparison from a seed-ensemble envelope of the ported noise.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Corona vertex and colour arrays (`calculateGLArrays` port) | Render, pure TS (`src/render/bodies/sun-corona.ts`, new) | Browser GPU (attribute upload) | Pure math. Node tests and the capture predictor must use the same code that draws. |
| Shimmer state (stage, two noise sets, wrap refresh, hue offset) | Render, pure TS (part of the same module) | — | Render-only randomness (D-01). Never a sim RNG stream. |
| Billboard orientation | Render (`sun.ts` `update`) | — | Depends on the camera-relative sun position after `placeRelative` (D-08). |
| Disc fan and band drawing, depth, blending | Browser GPU (Three materials) | — | Rule P, log depth, opaque and transparent lists. |
| Star-glare alpha | Render, pure TS (`star-glare.ts`, new) | App (`render-driver.ts` sets it per frame) | Same split as `sunGlareAlpha`. Docked means a null camera, so 0. |
| Overlay order | Render (`renderOrder` constants) | — | Three's transparent sort. |
| Probe publication of glare values | App (`probe-publisher.ts`, `probe.ts`) | — | Test evidence for browser specs (the `world.sunGlare` precedent). |
| Reference captures | Tooling (`tools/oolite-reference`, remote) | Test fixture (`tests/fixtures/oolite-reference/sun-close.json`) | Measured numbers only enter the repo. |

## Oolite's formulas, line by line (the port's specification)

All quotes are from `/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.m` at `7437f22a5`. That is the pinned tree; the checkout's HEAD is `7437f22a5`, 2026-11-01.

### Ring geometry (`calculateGLArrays`, :438-489) [VERIFIED: OOSunEntity.m:438-489]
```objc
    //	if (EXPECT_NOT(inner_radius >= z_distance))  return;	// inside the sphere
    GLfloat activity[8] = { 0.84, 0.74, 0.64, 0.54,
        0.3, 0.4, 0.7, 0.8 };
    delta = M_PI / 180.0f; // Convert step from degrees to radians
    pt0 = (1.0 - corona_stage) * corona_blending;
    pt1 = corona_stage * corona_blending;
    sunVertices[0] = 0.0; sunVertices[1] = 0.0; sunVertices[2] = 0.0;
        case 4: r += width; ... case 3: r += width / 1.5f; ... case 2: r += width / 3.0f; ... case 1: r += width / 15.0f;
            if (j >= 1 && j < 4) {
                rm = 1.0 + ((0.04 / j) * (pt0 * (rvalue[i] + rvalue[i + 1] + rvalue[i + 2]) + pt1 * (rvalue[i + 360] + rvalue[i + 361] + rvalue[i + 362]))) / 3;
            }
            GLfloat z = r * r * rm * rm / z_distance;
            si = sinf(theta); ci = cosf(theta); theta += delta;
            sunVertices[k++] = si * r * rm;
            sunVertices[k++] = ci * r * rm;
            sunVertices[k++] = -z;
```
- The inputs come from `drawOpaqueParts` (:341-343, :400-402): `inner_radius = collision_radius` (R), `width = cor16k = R·8·max(corona_flare, 0.01)` (:672-675), and `z_distance = sqrt(cam_zero_distance)`, the **camera** distance.
- `large_distance_compensator` (:349-354) only acts beyond 1e9 m. The Wegolite sun is at most `CAMERA_FAR` = 2.5e6 m away, so it is not ported.
- Ring 0 and ring 4 have `rm = 1`. The vertex `x` is `sin θ`, `y` is `cos θ` and `z` is `-z` (toward the eye, see the billboard below).
- **Seam quirk.** For i = 358 and 359 the `pt0` sum reads `rvalue[360..361]` (set 1), and the `pt1` sum reads `rvalue[720..721]`, which the refresh never touches, because it only writes `[360..719]`. A port that keeps one 729-float array (`SUN_CORONA_SAMPLES 729`, `OOSunEntity.h`) and identical indexing reproduces this for free. Do not "fix" it with a modulo.

### Ring colours and alphas (:491-547) [VERIFIED: OOSunEntity.m:491-547]
```objc
    sunColors[k++] = discColor[0]; ... sunColors[k++] = discColor[3] * _sunCoronaAlphaFactor;
        case 4: color = blackColor; alpha = 0.0;
        case 3: color = outerCoronaColor; alpha = 0.1;
        case 2: color = outerCoronaColor; alpha = 0.6;
        case 1: color = discColor; alpha = 0.95;
        case 0: color = discColor; alpha = 1.0;
                rv0 = pt0 * rvalue[i] + pt1 * rvalue[i + 360];
                rv1 = pt0 * rvalue[i + 1] + pt1 * rvalue[i + 361];
                rv2 = pt0 * rvalue[i + 2] + pt1 * rvalue[i + 362];
                c0 = color[0] * (activity[j - 1] + rv0 * activity[j + 3]);
                c1 = color[1] * (activity[j - 1] + rv1 * activity[j + 3]);
                c2 = color[2] * (activity[j - 1] + rv2 * activity[j + 3]);
                if (c1 > c2 && c1 > c0) {
                    c1 = fmaxf(c0, c2);
                }
                sunColors[k++] = alpha * _sunCoronaAlphaFactor;
```
- The noise applies to rings 1 to 4 (`j >= 1`), including ring 4. Ring 4's colour is black, so its noise is invisible, but the green clamp and the activity multiply still run on it.
- Red, green and blue take **different** noise samples (`rv0` uses i, `rv1` uses i+1, `rv2` uses i+2), so the colour noise has hue variation, and the per-vertex green clamp matters for a green-dominant sun. In galaxy 0 only Ribilebi (g0-s164, `sun_color` 0.697, 0.707, 0.221) is green-dominant [VERIFIED: content scan of `src/content/generated/systems/g0.json` this session].
- Alpha is the ring alpha × `_sunCoronaAlphaFactor` (0.005). Colour and alpha are interpolated **separately** by GL and multiplied at blend time (`SRC_ALPHA, ONE`). The port must therefore interpolate the colour and the alpha as separate varyings and output `vec4(c·a, a)` (rule P). It must not pre-multiply per vertex.

### Colours (`setSunColor`, :70-118) [VERIFIED: OOSunEntity.m:70-118]
```objc
    sun_color = [sun_color blendedColorWithFraction:0.3 ofColor:[OOColor whiteColor]];
    [sun_color getHue:&hue saturation:&sat brightness:&bri alpha:&alf];
    hue /= 360;
    float hue_drift = 0.0038f * fabsf(randf() - randf());
    color = [OOColor colorWithHue:hue saturation:sat * 0.75f brightness:1.0f alpha:1.0f];
    hue += hue_drift * 3;
    color = [OOColor colorWithHue:hue saturation:OOClamp_0_1_f(sat * 1.0f) brightness:bri * 0.75f alpha:0.45f];
```
- **"Hue drift" is a static per-sun offset, computed once at sun creation. It is not a drift over time.** It only shifts the outer corona colour (rings 2 and 3), never the disc. In Wegolite's degree hue (`fromHsb` takes degrees) the offset is `360·3·0.0038·|U−U'|`: a mean of about 1.37°, at most about 4.1°. A grey sun (Lave, `sun_color` [1,1,1]) has saturation 0, so the offset has no visible effect there. The todo and E-230 call it "drift". The plan should say "hue offset", so nobody adds a time term.
- `sunOuterCoronaColour` in `sun.ts` today has no offset. D-02 adds it as an argument (a hue offset in degrees), and the default 0 keeps the existing tests.

### Shimmer state (init :140-155; update :293-304) [VERIFIED: OOSunEntity.m:140-155, 293-304]
```objc
    corona_blending = OOClamp_0_1_f([dict oo_floatForKey:@"corona_hues" defaultValue:1.0f]);
    corona_speed_factor = [dict oo_floatForKey:@"corona_shimmer" defaultValue:-1.0];
    if (corona_speed_factor < 0) {
        corona_speed_factor = 1.0 / (0.5 + 2.0 * (randf() + randf()));
    } else {
        corona_speed_factor = OOClamp_0_1_f(corona_speed_factor) * 2.0 + randf() * randf();
    }
    corona_stage = 0.0;
    for (i = 0; i < SUN_CORONA_SAMPLES; i++)
        rvalue[i] = randf();
    ...
    if (![UNIVERSE reducedDetail]) {
        corona_stage += corona_speed_factor * delta_t;
        while (corona_stage > 1.0) {
            corona_stage -= 1.0;
            for (i = 0; i < 360; i++) {
                rvalue[i] = rvalue[360 + i];
                rvalue[360 + i] = randf();
            }
        }
    }
```
- The order of draws from one generator is: 2 for the hue offset (`setSunColor`, called from init at :136, before the speed), then 2 for the speed, then 729 noise values, then 360 per wrap. Every compiled `corona_shimmer` is at least 0 (range 0.2258 to 1.9739 across all galaxies), so the `< 0` branch is never taken with stock data. Port both branches anyway; the second is the live one. `clamp01` matters: values above 1 exist.
- Lave's speed is `0.597422·2 + U·U'`, about 1.19 to 2.19 wraps per second.
- `randf()` is `(Ranrot() & 0xffff) * (1/65536)`, uniform on [0,1) at 16-bit resolution [VERIFIED: legacy_random.c:142-145, read this session before the context summary]. Recommend quantising the seeded generator to 16 bits, `Math.floor(rand()·65536)/65536`. It costs nothing and makes the distribution identical.
- **Pause.** `GameController.m:336-355`: while paused `delta_t = 0`, but `[UNIVERSE update]` still runs, so the stage stops and the billboard still updates [VERIFIED: read this session before the summary]. `MINIMUM_GAME_TICK 0.25` caps `delta_t` (`GameController.h:36`).
- **`reducedDetail`** is `detailLevel == DETAIL_LEVEL_MINIMUM` (`Universe.m:9010-9013`). Wegolite's `GraphicsQuality` is `"standard" | "high"` (`src/settings/schema.ts:81`), with no minimum level. **Confirmed: the ball-billboard branch (:360-398) is not ported** [VERIFIED: both read this session before the summary].

### Index list (init :160-198) [VERIFIED: OOSunEntity.m:160-198]
```objc
        sunTriangles[k++] = 0; sunTriangles[k++] = 1 + i; sunTriangles[k++] = 1 + j;      // disc, j = (i + 1) % 360
        sunTriangles[k++] = 1 + i; sunTriangles[k++] = 1 + j; sunTriangles[k++] = 361 + i;
        sunTriangles[k++] = 1 + j; sunTriangles[k++] = 361 + i; sunTriangles[k++] = 361 + j;   // then 361/721, 721/1081, 1081/1441
```
- The fan is drawn with `glDrawElements(GL_TRIANGLES, 3 * 360, …)` under `glDisable(GL_BLEND)` (:403-409). The bands are drawn with `glDrawElements(GL_TRIANGLES, 24 * 360, …, sunTriangles + (3 * 360))` under `OPENGL_STATE_ADDITIVE_BLENDING` (:427-433) [VERIFIED: OOSunEntity.m:403-433].
- `ADDITIVE_BLENDING` is `SRC_ALPHA, ONE`, depth test on, **depth write off** and no culling (`OOOpenGLStateManager.m:559-626`, read this session before the summary). So in Oolite the fan writes no depth, and both windings are drawn.

### Billboard (`update` :243 → `OOMatrixForBillboard`, OOMatrix.m:186-205) [VERIFIED: read this session before the summary]
- `v0 = vector_normal_or_fallback(bbPos − eyePos, Z)`, `arbv = (v0.x == 0 && v0.y == 0) ? X : Z`, `v1 = cross_product(v0, arbv)`, `v2 = cross_product(v0, v1)`. `cross_product` normalises. `OOMatrixFromBasisVectors(v1, v2, v0)` maps local x to v1, y to v2 and z to v0 (eye toward sun), so the vertex `-z` points at the eye.
- **Hairy-ball limit.** The basis is singular only on the world Z axis. When the eye-to-sun line crosses it, v1 and v2 both flip sign, a 180° roll. `toWegolite(v) = (x, y, −z)` (`src/sim/world/layout.ts:100-103`) maps that axis to Wegolite's ±Z. Today's `lookAt` is singular on the camera's up axis (Y) instead. A faithful port flips exactly where Oolite flips. The flip is invisible in the disc and the ring geometry (both rotationally symmetric) and only rotates the noise pattern by 180°.

### Star glare (`drawStarGlare` :584-614) [VERIFIED: OOSunEntity.m:584-614, 669-675]
```objc
    float sqrt_zero_distance = sqrtf(cam_zero_distance);
    float alt = sqrt_zero_distance - collision_radius;
    if (EXPECT_NOT(alt < 0)) {
        return;
    }
    float corona = cor16k / SUN_GLARE_CORONA_FACTOR;
    if (corona > alt) {
        float alpha = (1 - (alt / corona));
        float alphaMult = _sunCoronaAlphaFactor * alpha;
        alpha *= alphaMult;
        GLfloat glareColor[4] = { discColor[0], discColor[1], discColor[2], alpha };
```
- With `SUN_GLARE_CORONA_FACTOR 0.5f` (OOSunEntity.h) and `cor16k = rad * 8 * corona` after `if (corona < 0.01f) corona = 0.01f;` (:672-675), the glare's corona is `16·max(flare, 0.01)·R`.
- The glare does not depend on `sunGlareFilter` or on the atmosphere. It reads the camera distance (`cam_zero_distance`, `Entity.m:850-866`) and is drawn under `OPENGL_STATE_OVERLAY` (`SRC_ALPHA, ONE_MINUS_SRC_ALPHA`, depth off).
- **Order:** `[cachedSun drawDirectVisionSunGlare]; [cachedSun drawStarGlare];` at `Universe.m:4663-4664`, inside `if (!displayGUI)` and `if (!bpHide && cachedSun)`, before the HUD pass at :4669 [VERIFIED: Universe.m:4657-4669 line numbers via rg this session; the body was read before the summary].

**Altitudes, from content:**

| System | `corona_flare` | Glare altitude (R) | Glare ends at d | Glare alpha at 2 R |
|---|---|---|---|---|
| Lave | 0.028528 | 0.4564 | 1.456 R | 0 |
| Oresri | 0.067471 | 1.0795 | 2.08 R | 2.714e-5 |
| Isence | 0.036688 | 0.587 | 1.587 R | 0 |
| Biramabi | 0.026309 | 0.421 | 1.421 R | 0 |

The maximum across all galaxies is Ditegere g7, flare 0.09994, altitude 1.599 R [VERIFIED: computed in a container scratch test this session]. **Oresri's 2 R and 1.5 R captures carry star glare.** The predictor must add it there, or the pose must move out of it.

## Today's code being replaced, and its blast radius

**`src/render/bodies/sun.ts`** [VERIFIED: sun.ts:57-73, 80-131, 320-411, read this session]
- `SunBody` has `sun`, `corona`, `glare`, `coronaRadius`, `update(elapsedSeconds, camera)`, `setGlare`, `glareAlpha` and `dispose`.
- `createSun` builds the disc as `new THREE.Mesh(new THREE.SphereGeometry(sunRadius, 64, 32), discMaterial)` with `sun.name = "sun"` (:339-343). It builds the corona as `PlaneGeometry(coronaRadius * 2, coronaRadius * 2)` with a `MeshBasicMaterial` (`transparent: true`, `blending: THREE.AdditiveBlending`, `depthWrite: false`, `side: THREE.DoubleSide`, colour `SUN_BRIGHTNESS_FACTOR * SUN_CORONA_ALPHA_FACTOR`) and `corona.name = "sun-corona"` (:351-372).
- `update(_elapsedSeconds, camera)` calls `camera.getWorldPosition(eye); corona.lookAt(eye);` (:390-401).
- Kept and reused: `SUN_BRIGHTNESS_FACTOR = 80`, `SUN_CORONA_ALPHA_FACTOR = 0.005`, `CORONA_ACTIVITY = [0.84, 0.74, 0.64, 0.54, 0.3, 0.4, 0.7, 0.8]`, `RING_ALPHAS = [1, 0.95, 0.6, 0.1, 0]`, `CORONA_FLARE_MIN = 0.01`, `coronaWidth(coronaFlare)` (returns `8 * flare`), `sunDiscColour` and `sunOuterCoronaColour` (the latter gains the hue offset), and `coronaProfile` (the mean model of the 7 R fit).
- Removed: `CORONA_TEXTURE_SIZE = 256`, `createCoronaTexture`, the `corona` member, the sphere and the plane.

**Consumers that change** (graph and `rg` this session):

| Site | Today | Change |
|---|---|---|
| `src/render/sync.ts:125-127` | `placeRelative(scene.sun.sun, …)`, `placeRelative(scene.sun.corona, …)`, `scene.sun.update(elapsedSeconds, scene.camera)` | Drop the corona line. `update` takes the effect time (see time base). |
| `src/render/system-scene.ts:342-347` and the factories/disposer | adds `parts.sun.sun, parts.sun.corona, parts.sun.glare` | Add `sun`, `glare` and `starGlare`. |
| `src/app/session/render-driver.ts:568-600` | `sun.setGlare(sunGlareAlpha(...))` | Also `sun.setStarGlare(camera === null ? 0 : starGlareAlpha(...))`. |
| `src/app/session/probe-publisher.ts:643, 671`; `src/app/probe.ts:70-75` | `sun.sun.name`, `sunGlare: currentScene.sun.glareAlpha` | Add `starGlare`. |
| `tests/app/dispose.test.ts:55, 280-330` | `fakeSun` with sphere, plane and glare | New body shape. |
| `tests/app/session/probe-publisher.test.ts:268` | `sun: { sun: named("sun"), glareAlpha }` | Add `starGlareAlpha`. |
| `tests/e2e/scene.spec.ts:66` | `bodies` contains `"sun"` | Unchanged if the mesh keeps the name `"sun"`. |
| `tests/render/sun-glare.test.ts:296, 320` | `createSun(...).glare` | Unchanged. |
| `tests/render/sun.test.ts` | Pins tied to the sphere and plane: disc material (:202-215), corona material and texture (:217-276), "the corona faces the eye" (:278-317), `coronaRadius` (:378-383) | Replace with geometry, basis and material tests. Keep the `coronaProfile` cases (:319-404) and the gated 7 R fit (:806-924), which evaluates `coronaProfile` directly with `ringRadiusOfTangent`, not the mesh. |
| `tests/render/sync.test.ts` "sync.ts structure" | `placeRelative(` occurs ≥ 8 times (comment "1 definition + 7 bodies"; 9 today) | 8 after dropping the corona line, so it still passes. Fix the comment. Add the D-08 behavioural test. |
| `tests/guards/tone-map-coverage.test.ts` | `KNOWN_SHADER_MATERIALS` lists planet, atmosphere, nebulae, laser-shots and flashers, but not `sun-glare.ts` | Add `sun.ts` (or `sun-corona.ts`) and `star-glare.ts`. Check whether `sun-glare.ts` should be listed too (report it, do not fix it in passing). |
| `tests/guards/sun-proximity-tripwire.test.ts` | Blocks the sun-heat tokens until the geometry lands | Delete it in the geometry commit (D-11). Nothing else imports it. `sun.test.ts:816` mentions it in a comment, so update that comment. |
| `tests/helpers/population-census.ts:40-60`, `docs/PERFORMANCE.md:155-172` | `SCENE_CALLS = 11`, the ceiling text "46 … true ceiling is 48 of the 80-call budget" | Re-measure. Name the star glare as a conditional call. |
| `FIDELITY.md` E-230 (row :300, excerpt :4376) | Plane corona, means only | Rewrite. The excerpt cites `OOSunEntity.m:502-521`, and `tests/contract/fidelity.test.ts` checks the excerpts against the pinned tree under `test:oolite-src`. |

**Draw calls and triangles.**
- In r187 a transparent `DoubleSide` material with `forceSinglePass: false` (the `Material` default) is drawn twice (`WebGLRenderer.js:1368, 2178`). With the sun in view, today's cost is the sphere (1 call) plus the plane (2 calls), 3 calls in total.
- The port costs 2 calls: the fan, plus the bands drawn single-pass (`forceSinglePass: true`). That is **−1 call** with the sun in view. The star glare adds +1 only inside its altitude.
- The sphere is 3968 triangles (64×32×2 − 2×64), plus 2×2 for the plane. The port is 360 + 2880 = 3240, about **−732**. Only `population-census.ts` pins triangle totals.
[VERIFIED: r187 source read in the container this session]

## Standard Stack

No new packages. Everything uses the installed stack.

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| three | 0.187.0 [VERIFIED: node_modules/three/package.json in the container] | `BufferGeometry` with groups, `BufferAttribute` with `DynamicDrawUsage`, `ShaderMaterial` and `MeshBasicMaterial` | Already the renderer. `laser-shots.ts:335` and `flashers.ts:365` already use `DynamicDrawUsage`. |
| vitest | 5.1.2 [VERIFIED: package.json] | Unit and property tests | Existing. |
| fast-check | 4.11.0 [VERIFIED: package.json] | Property tests (finite arrays for any d, stage or seed) | Existing. |
| @playwright/test | 1.65.2 [VERIFIED: package.json] | Probe-based browser spec for the star glare | Existing. |

`BufferGeometry.groups` documents that "every vertex and index must belong to exactly one group — groups must not share vertices or indices" [CITED: three.js docs BufferGeometry.groups, via Context7 /mrdoob/three.js]. r187 does not enforce this; it is doc-only, per a grep of the r187 source. Oolite's fan and bands share the ring-0 vertices, so **duplicate ring 0 for the fan**: 361 fan vertices plus 1800 band vertices, 2161 in total. The cost is tiny and the documented contract holds.

## Package Legitimacy Audit

No external packages are installed in this phase. **Packages removed:** none. **Packages flagged:** none.

## Architecture Patterns

### System Architecture Diagram

```
render-driver (per drawn frame)
  │ cameraWorld, camera pose, effect time t
  ▼
applyFrame (sync.ts)
  ├─ placeRelative(sun.sun, layout.sun.position, cameraWorld)    ← placement first (D-08)
  └─ sun.update(t, camera)
        │  p = sun.sun.position (camera-relative, camera at origin) → d = |p|
        ├─ shimmer.step(dt = clamp(t − tLast, 0, 0.25))   ── wraps: shift set 1→0, draw 360 new
        ├─ coronaArrays(R, width, max(d, ε), stage, blending, rvalue, colours)
        │      → positions[2161×3], colour[2161×3], alpha[2161]   (pure TS, Node-testable)
        ├─ attributes.needsUpdate; boundingSphere = analytic bound
        └─ quaternion = billboard(v0 = p/|p|; arbv = Z or X)
  ▼
render-driver
  ├─ sun.setGlare(sunGlareAlpha(...))                         (existing, E-245)
  └─ sun.setStarGlare(camera === null ? 0 : starGlareAlpha({viewpoint, sun, R, flare}))
  ▼
renderer.render (frame-counters.ts:81, the only render call)
  opaque list:      … sun fan (MeshBasic, depthWrite on) …
  transparent list: … corona bands (Shader, ONE/ONE, depthWrite off) …
                    direct glare (renderOrder MAX−1) → star glare (renderOrder MAX)
  ▼
HDR target → Oolite ACES output pass → canvas (HUD is outside the WebGL scene)
```

### Recommended file layout
```
src/render/bodies/
├── sun.ts            # SunBody, createSun (fan+bands mesh, billboard, update), colours, coronaProfile (kept)
├── sun-corona.ts     # NEW pure TS: coronaIndex(), coronaArrays(), createShimmer() (generator, stage, wraps)
├── sun-glare.ts      # existing direct-vision glare; overlay factory generalised by name + renderOrder
└── star-glare.ts     # NEW: starGlareAlpha() pure, STAR_GLARE_RENDER_ORDER
tests/render/
├── sun-corona.test.ts          # NEW arrays, indices, shimmer, finiteness (fast-check)
├── sun.test.ts                 # rewritten body tests; coronaProfile + 7 R fit kept
├── star-glare.test.ts          # NEW formula, zero above altitude and inside the sun
└── sun-close.oolite.test.ts    # NEW fixture replay
tests/fixtures/oolite-reference/sun-close.json   # NEW
tests/e2e/star-glare.spec.ts                      # NEW probe spec (sun-glare.spec.ts pattern)
```

### Pattern 1: A CPU-computed corona, uploaded per frame (recommended over the vertex-shader route)
**What:** `coronaArrays` is a direct transcription of `calculateGLArrays`. Each frame it writes into preallocated `Float32Array`s that back `DynamicDrawUsage` attributes, and the code sets `needsUpdate`.
**Why, against the research's stated preference for uniforms (Pitfall 12, CONTEXT discretion):**
1. The Node capture predictor, the NaN tests and the 7 R mean check all exercise the exact code that draws. A GLSL route needs a TS twin, plus a parity test that Node cannot run.
2. The seam quirk, per-channel noise indexing and the per-vertex green clamp port line for line. In a shader the green clamp still needs per-vertex data, and the stage blend needs six noise attributes per vertex.
3. The cost is small: 2161 × (3 + 3 + 1) × 4 B ≈ 60 KB per frame, about 3.6 MB/s at 60 fps, and about 2161 × 5 sin/cos multiply loops. `laser-shots.ts` and `flashers.ts` already upload per frame. `z = r²/d` changes every frame anyway when the camera moves, so a static-position route would still need uniforms per frame.

This is a recorded divergence from the research's preference. Flag it for the plan reviewers. If the reviewers insist on the shader route, keep `coronaArrays` as the oracle and add a GPU readback parity spec.
**Recompute gate:** skip the recompute when `t`, `d` and `stage` are unchanged. This follows the `flashers.ts` `lastTime` / `lastDistanceSquared` pattern [VERIFIED: flashers.ts:386-395 read this session].

### Pattern 2: Materials (rule P)
- **Fan (group 0):** `MeshBasicMaterial({ toneMapped: true })` in the disc colour (today's disc material, unchanged), with depth write on. It uses only the position attribute, and Three's built-in chunks already handle log depth.
  - Divergence from Oolite's depth-write-off state: Three draws the opaque list by `material.id` before depth (`painterSortStable`), so without depth write a planet or station behind the sun could overdraw it.
  - Today's sphere also writes depth, so this is no behaviour change. Mention it in E-230.
- **Bands (group 1):** `ShaderMaterial` with `transparent: true`, `blending: THREE.AdditiveBlending`, `premultipliedAlpha: true` (r187 maps it to `blendFunc(ONE, ONE)`), `depthWrite: false`, `depthTest: true`, `side: THREE.DoubleSide`, `forceSinglePass: true` and `toneMapped: true`.
  - Attributes: `aColour` (vec3) and `aAlpha` (float).
  - The fragment computes `gl_FragColor = vec4(vColour * vAlpha, vAlpha)`, then `#include <tonemapping_fragment>`, `#include <colorspace_fragment>` and `#include <logdepthbuf_fragment>`.
  - `MeshBasicMaterial` with RGBA vertex colours and `premultipliedAlpha: false` (`SRC_ALPHA, ONE`) would violate rule P, because the per-material tone map would then act on the colour before the alpha.
- **Both overlays:** the existing `createSunGlareOverlay` material (`NormalBlending` + `premultipliedAlpha`, `forceSinglePass`, depth off, `frustumCulled = false`, hidden at alpha 0) [VERIFIED: sun-glare.ts:333-371]. Generalise the factory to `(colour, name, renderOrder)`.

### Pattern 3: Billboard, by hand
```ts
// Port of OOMatrixForBillboard (OOMatrix.m:186-205), in Wegolite axes.
// p = sun position relative to the camera (camera at the origin after placeRelative).
const v0 = p.lengthSq() > 0 ? p.clone().normalize() : Z.clone();   // vector_normal_or_fallback(.., Z)
const arbv = v0.x === 0 && v0.y === 0 ? X : Z;
const v1 = new THREE.Vector3().crossVectors(v0, arbv).normalize();
const v2 = new THREE.Vector3().crossVectors(v0, v1).normalize();
basis.makeBasis(v1, v2, v0);              // columns: local x→v1, y→v2, z→v0; det = +1 (v1×v2 = v0)
sun.quaternion.setFromRotationMatrix(basis);  // local −z (the pulled rings) points at the eye
```
Using Wegolite axes rather than reflecting Oolite's: the reflection `(x, y, −z)` maps Oolite's singular Z axis onto Wegolite's Z axis, so the flip happens in the same place. The basis stays a proper rotation, which `setFromRotationMatrix` needs. The only visible difference is a mirror of the random noise pattern, which carries no information [ASSUMED: judged equivalent; reviewers confirm].

### Pattern 4: Shimmer generator and time base
- **Seed per system:** `createSeededRandom(Number.parseInt(fnv1a32(`${system.random_seed}:corona`), 16) >>> 0)`, the `nebulae.ts:295-296` pattern [VERIFIED: nebulae.ts:295-296, `src/sim/math.ts:248`], quantised to 16 bits.
  - Per system, so tests pin a seed and a revisit shows the same sun. Oolite's per-session `randf` makes the values session-dependent but the distribution identical. The CONTEXT discretion allows either.
  - The scene is rebuilt per system, so the state restarts on arrival, as Oolite's new sun does.
- **Time base:** the effect/flasher clock (`flasherSeconds` in `applyFrame`; `flasherTime` in `render-driver.ts:565-567`). It runs in the dead view and in the launch pre-roll, where Oolite still updates entities (the IN-05 rationale for flashers), and it stops with the frame while paused. Oolite's stage also stops while paused (`delta_t = 0`).
- `dt = clamp(t − tLast, 0, 0.25)`, Oolite's `MINIMUM_GAME_TICK`. The clamp absorbs a clock reset or a backwards jump. The first frame uses `dt = 0`.
- Today `sync.ts` passes `elapsedSeconds` (the flight time) to `sun.update`. Switch it to `flasherSeconds`.

### Anti-patterns to avoid
- **`lookAt` for the corona.** It is singular on Y and flips over the pole (Pitfall 12).
- **`frustumCulled = false` on the sun.** Set an analytic bounding sphere each frame instead: radius `≥ hypot(r4, r4²/d)` with `r4 = (1+w)R`. Three computes `boundingSphere` lazily **once**, when it is `null`, so a sphere computed at 7 R would wrongly cull the pulled rings at 1.5 R.
- **Using the ship distance for `d`.** Use `|sun.sun.position|` after placement, which is the camera distance.
- **Updating before placing.** D-08.
- **Per-vertex premultiplied colour.** It breaks GL's separate colour and alpha interpolation.
- **Dividing by `d` without a floor.** `d → 0` gives Infinity or NaN (D-05). Use `max(d, 1e-3·R)`.
- **A modulo for the seam indices.** It loses the seam quirk.
- **Equal `renderOrder` for the two overlays.** The tie then falls to `object.id` (`reversePainterSortStable`: groupOrder, renderOrder, z, id), which is implicit.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Seeded randomness | a new PRNG | `createSeededRandom` + `fnv1a32` (`src/sim/math.ts`, `src/sim/hash.ts`) | The ESLint zone and the starfield and nebulae precedent. |
| HSB conversion | new colour code | `toHsb` / `fromHsb` (`nebulae.ts`), `sunLightFor(...).specular` blend | Already matches Oolite's `OOColor`, with degree hue wrap. |
| Full-screen overlay | a new quad and material | generalised `createSunGlareOverlay` | It already meets rule P, has a clip-space triangle, is hidden at 0 and is tested. |
| Log depth in a custom shader | hand-written depth math | `#include <logdepthbuf_pars_vertex>` / `<logdepthbuf_vertex>` / `<logdepthbuf_pars_fragment>` / `<logdepthbuf_fragment>` | The `flashers.ts:242-289` and `planet.glsl.ts` pattern. |
| HDR-to-level prediction | a new tone-map model | `ooliteLevelOfHdr`, `DITHER_MEAN_LEVELS` (`src/render/oolite-output.ts:264, 279`) | Already reproduced the 1.1 R capture to 0.2 level. |
| Pixel-angle-to-ring-radius inversion | an on-axis pixel formula | `ringRadiusOfTangent(t, d) = d(√(1+4t²)−1)/(2t)` and the `sunClosePose` focal (`tests/render/sun.test.ts`) | Already the pulled geometry's inverse at any `d`. Move it into a shared test helper. |
| Fixture format | a new schema | the `sun-glare.json` shape (string metadata, shots with patches) | Precedent, and it has a replay test. |

## Capture feasibility and method (D-09)

**Feasibility run (scratch, outside the repo).** Probe `wegolite-sun-close` 0.0.1 at `/tmp/claude-1027/s/427385437247/scratchpad/sunclose/addons/sun-close.oxp/Config/script.js`, run with `run-remote.sh --no-build`: exit 0, container exit 0, 65 s, image `wegolite-oolite-reference:1.93.1-255`.
- **Heat:** a per-frame `player.ship.temperature = 0` and energy at maximum held the temperature at about 0.0004 to 0.0011, with no death at 1.1, 1.5 and 2 R [VERIFIED: run log this session].
- **Star glare** (Lave, d = 1.1 R, sun 120° off axis): uniform G median 112, p10 112, p90 114. The prediction is alpha 3.0492e-3, linear 0.2439, level 111.68 + 0.5 dither = 112.18 [VERIFIED: capture + container computation]. Predictions for later shots: 1.2 R → 71.76, 1.3 R → 34.87, 1.4 R → 7.31.
- **Fan edge** (Lave, 2 R, sun 20° above centre): saturated to row 646 in 3 of 3 frames. Predicted 645.98 (the fan edge at `atan(2/3)` = 33.69°, against the sphere's `asin(1/2)` = 30° → row 567) [VERIFIED].
- **Shimmer:** frames 1 s apart differ by a mean |ΔG| of 2.92 levels and a maximum of 11. The band shows visible radial streaks.
- **1.5 R at 25° off axis:** the whole frame is disc, a 607-byte uniform PNG. The disc edge is at 50.2°.

**Ring angles** (degrees from the sun-centre ray; `atan(r·d/(d²−r²))` with the mean `rm`) [VERIFIED: container scratch computation]:

| Pose | ring0 | ring1 | ring2 | ring3 | ring4 | Star-glare alpha |
|---|---|---|---|---|---|---|
| Lave 2 R | 33.69 | 34.93 | 37.45 | 41.00 | 44.59 | 0 |
| Lave 3 R | 20.56 | 21.22 | 22.54 | 24.37 | 26.19 | 0 |
| Lave 4 R | 14.93 | 15.38 | 16.28 | 17.52 | 18.73 | 0 |
| Oresri 1.5 R | 50.19 | 54.33 | 65.04 | 79.57 | **93.00 (behind the eye)** | 1.441e-3 |
| Oresri 2 R | 33.69 | 36.18 | 42.70 | 52.14 | 62.12 | 2.714e-5 |
| Oresri 3 R | 20.56 | 21.87 | 25.23 | 29.94 | 34.87 | 0 |
| Isence 2 R | 33.69 | 35.44 | 38.66 | 43.32 | 48.03 | 0 |
| Biramabi 2 R | 33.69 | 35.17 | 37.33 | 40.54 | 43.68 | 0 |

The window is 1280×720 with `fovValue` 57.2 horizontal, focal 1173.8 px. The screen half-width is 28.6° and the corner about 31.6°. **On-axis at 2 R the screen is all disc**, so the band is only seen with the sun off axis or at 3 to 4 R. At 3 R on axis the disc edge is at 440 px and Lave's ring 4 at about 577 px; at 4 R the disc is at 313 px and ring 4 at about 398 px. Oresri's behind-the-eye ring needs the sun 75° to 90° off axis (ring 3 at 79.6°), so the band runs to the screen edge.

**Recommended pose set** (two sessions, Lave and Oresri, each within `--timeout`):
- 3 R and 4 R on axis; 2 R, 3 R and 4 R off axis, with the sun at about 20° to 25° in two directions (right and up, so two azimuths of the band are on screen);
- Oresri 1.5 R side-on at about 80°, the behind-the-eye ring;
- Lave 1.1 R, 1.2 R and 1.3 R looking away, the star glare (alt 0.1 to 0.3 R, inside 0.456 R);
- Lave and Oresri as required. **Add Isence at 2 R and 3 R off axis** (its scenario saves already exist from 22.3, and it has a coloured sun with flare 0.037). Biramabi's flare (0.026) is too close to Lave's to add information.

**Probe changes over the 22.3 `scene-colour` probe:**
- `poseSun(distanceR, offAxisDeg, azimuthDeg)` places the eye at `S + n·d` and turns the ship so the sun sits `offAxisDeg` off the view axis. `placeEye` subtracts the view offset, as today.
- A per-frame heat and energy hold. `sunGlareFilter = 1` (direct glare off), HUD hidden, NPCs removed (`clean`).
- **12 to 20 shots per pose, 1 s apart.** Lave's stage wraps 1.2 to 2.2 times per second, so frames 1 s apart are near-independent. `sleep` takes integers only, so the hold per pose is about 3 s settle + N s. Two sessions of about 8 poses × 18 s fit the default 400 s timeout. Pass `--timeout` if not.
- Log the pose (eye, sun, R, d, off-axis angle) each second, as the existing probes do.

**Reading (decided by model consensus before the comparison; this is the proposal):**
1. For each pose, take the mean over N frames and over ≥ 4 azimuths (rays every 45° that stay on screen) of G (and R, B) per 0.25° angle bin, with the angle measured by the pixel-ray to centre-ray angle, never by the pixel radius.
2. **Disc edge:** the angle where the level leaves saturation (254, `SATURATED_MIN_LEVEL`). Tolerance ±2 px at 1173.8 px focal. It is deterministic: ring 0 has no noise (`rm = 1`).
3. **Band profile:** compare the Oolite mean with the Wegolite predictor fed by `coronaArrays`. The tolerance is the 5 % to 95 % envelope of the same N×azimuth estimator, run over ≥ 200 seeds of the ported shimmer in Node, widened by the 7 R fit's per-system k range [0.85, 1.15] where the band is unsaturated. This makes the noise handling exact rather than guessed.
4. **Star glare:** uniform frame. Tolerance ±1 level after the 0.5 dither (the `sun-glare.oolite.test.ts` precedent is 0.5 level).
5. **Behind-the-eye:** a qualitative criterion (the band reaches the screen edge with no tear or wedge, D-04) plus the profile up to the screen edge.

**Fixture:** `tests/fixtures/oolite-reference/sun-close.json`, in the `sun-glare.json` shape.
- `source`: Oolite version, AppImage sha, image, wrapper git sha, probe name and version (outside the repository), system, sunRadius, coronaFlare, coronaHues, coronaShimmer, fovValue, window.
- `poses[]`: name, system, `distanceR`, `offAxisDeg`, `azimuthDeg`, `frames`, and per azimuth the `profile[]` of `{angleDeg, meanR, meanG, meanB, sdG}`, plus `discEdgePx` and `uniformLevel` for the glare shots.

Only numbers go in; the PNGs stay in `/home/opencode/oolite-probes/sun-close-<session>/`. `scene-colour-capture-tripwire` only scans readers of `scene-colour.json`, so a new fixture is unaffected.

## Runtime State Inventory

The phase is not a rename or refactor, so the section is mostly not applicable:
- Stored data: none. The render is not hashed or saved.
- Live service config: none.
- OS-registered state: none.
- Secrets: none.
- Build artifacts: none.
- The reference image (`wegolite-oolite-reference:1.93.1-255`) is unchanged unless D-03 adds `ffmpeg` (see Open Questions).

## Common Pitfalls

### Pitfall 1: A stale bounding sphere culls the close-range rings
**What goes wrong:** the sun vanishes, or its band pops out, when the sun is near the screen edge at close range.
**Why:** Three computes `geometry.boundingSphere` once, lazily, when it is null.
**How to avoid:** assign an analytic sphere on every recompute. Test that the bound contains every vertex for d ∈ {0.5, 1, 1.1, 1.5, 2, 7, 40} R.
**Warning signs:** an e2e probe at 1.5 R reports the sun absent from the drawn list.

### Pitfall 2: Rule P broken by vertex RGBA under SRC_ALPHA blending
**What goes wrong:** the band is too bright and saturates, and its hue shifts.
**How to avoid:** use the ShaderMaterial route with separate varyings. `tone-map-coverage` must list the new materials.

### Pitfall 3: NaN at d ≤ R or d → 0
`z = r²/d`; at d = R ring 0 has z = R, so the vertex sits on the eye plane. Floor `d`, and fast-check over `d ∈ [0, 50R]`, every stage in [0, 1] and seeds: every attribute and the bounding radius stay finite. The star glare is 0 at alt < 0.

### Pitfall 4: Oresri's star glare leaks into "corona-only" captures
At 2 R and 1.5 R Oresri carries glare (2.7e-5 and 1.4e-3 alpha). The predictor must add `starGlareAlpha` to every pose. Gate it by the formula, not by the pose name.

### Pitfall 5: Comparing a single noisy frame
A single frame differs from the mean by up to 11 levels. Use the mean over frames and azimuths, and the seed-ensemble envelope. Write the tolerances first (D-09).

### Pitfall 6: The census and ceiling text drift
The −1 call (the plane's second pass) and the +1 conditional star glare change `docs/PERFORMANCE.md` and `population-census.ts`. Re-measure with the probe's `frameCounts`, do not compute by hand. Record the measured cause.

### Pitfall 7: The time base jumps
A flight-time or effect-time reset (a new flight, a death) would give a negative or huge `dt`. Clamp it to [0, 0.25].

### Pitfall 8: The FIDELITY excerpt contract
Rewriting E-230 with new `OOSunEntity.m` ranges means each excerpt must be ≤ 20 lines, match the pinned tree, and have one excerpt per citation (`tests/contract/fidelity.test.ts`, run by `test:oolite-src`). Several short excerpts beat one long one.

### Pitfall 9: The tripwire retired early or weakened
D-11. Delete it in the same commit as the geometry, never before, and never edit its token list. Phase 30 then adds the heat tokens freely.

## Code Examples

### The corona arrays (shape of the port; values from the verified quotes above)
```ts
// Source: transcription of OOSunEntity.m:438-547 (verified quotes above).
export const CORONA_SAMPLES = 729;          // SUN_CORONA_SAMPLES
const RING_OFFSETS = [0, 1 / 15, 1 / 3, 1 / 1.5, 1] as const; // × width
export function coronaArrays(out: CoronaArrays, s: CoronaInputs): void {
  const d = Math.max(s.distance, s.radius * 1e-3);          // D-05 finiteness floor
  const pt0 = (1 - s.stage) * s.blending, pt1 = s.stage * s.blending;
  const rv = s.rvalue;                                     // Float32Array(729)
  for (let j = 0; j <= 4; j++) {
    const r = s.radius + s.width * RING_OFFSETS[j]!;
    for (let i = 0; i < 360; i++) {
      let rm = 1;
      if (j >= 1 && j < 4) {
        rm = 1 + ((0.04 / j) * (pt0 * (rv[i]! + rv[i + 1]! + rv[i + 2]!)
                              + pt1 * (rv[i + 360]! + rv[i + 361]! + rv[i + 362]!))) / 3;
      }
      const theta = i * (Math.PI / 180);                  // Oolite accumulates theta += delta in float
      const z = (r * r * rm * rm) / d;
      // band vertex 360*j + i; the fan's own copy of ring 0 lives at 1801 + i (no shared vertices)
      // position (sin θ·r·rm, cos θ·r·rm, −z); colour/alpha per ring per the verified switch
    }
  }
}
```
Oolite accumulates `theta += delta` in single precision, and that drift over 360 steps is about 1e-5 rad. Compute `i·π/180` directly and note it in the test. It is far below one pixel.

### Star-glare alpha
```ts
// Source: OOSunEntity.m:590-599, :672-675 (verified quotes above).
export function starGlareAlpha(viewpoint: Vec3, sunCentre: Vec3, radius: number, coronaFlare: number): number {
  const alt = distance(viewpoint, sunCentre) - radius;
  if (!Number.isFinite(alt) || alt < 0) return 0;
  const corona = (radius * 8 * Math.max(coronaFlare, 0.01)) / 0.5;  // cor16k / SUN_GLARE_CORONA_FACTOR
  if (!(corona > alt)) return 0;
  const a = 1 - alt / corona;
  return a * (0.005 * a);
}
```

### Overlay order
```ts
export const STAR_GLARE_RENDER_ORDER = Number.MAX_SAFE_INTEGER;       // drawn last (Universe.m:4664)
export const SUN_GLARE_RENDER_ORDER = Number.MAX_SAFE_INTEGER - 1;    // changes from MAX_SAFE_INTEGER (sun-glare.ts:71)
```
Both overlays use the disc colour. For "over" compositing, A then B versus B then A differs by `aA·aB·(cB − cA)`, which is 0 here. The order is numerically irrelevant today, but D-07 asks for an explicit mechanism and a test, and the test also guards a future colour change.

## State of the Art

| Old Approach (Phase 22.3) | Current Approach (Phase 28) | Impact |
|--------------|------------------|--------|
| A `SphereGeometry` disc (edge at `asin(R/d)`) | An Oolite flat fan to the pulled ring 0 (edge at `atan(Rd/(d²−R²))`) | At 2 R the disc edge moves from 30° to 33.7° (row 567 to row 646, measured). At 7 R the change is 8.21° to 8.30°. |
| A plane corona with a radial texture, `lookAt` | 1800 pulled band vertices and a hand billboard | The rings track the eye at any `d`. No pole flip. |
| Mean noise and a mean green clamp | Full shimmer, per-vertex clamp, static hue offset | A live band. Captures need a statistical read. |
| No star glare | A star-glare overlay inside the altitude | The whole frame takes the disc colour at low altitude. |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Computing the billboard in Wegolite axes (singular on ±Z) is equivalent to Oolite's reflected basis, apart from an invisible noise-pattern mirror | Pattern 3 | Low. Reviewers may ask for an exact reflected port (then set `matrix` directly with `matrixAutoUpdate = false`). |
| A2 | A per-frame CPU upload of about 60 KB is cheaper than any visible cost | Pattern 1 | Low. Measure in the D-03 protocol run. |
| A3 | Writing depth from the fan (Oolite writes none) is the right Three choice | Pattern 2 | Low. Today's sphere writes depth too. |
| A4 | Isence adds information and Biramabi does not | Captures | Low. |
| A5 | The seed-ensemble envelope is an acceptable tolerance method | Captures | Medium. Model consensus decides (D-09). |
| A6 | Playwright can record video of the remote GPU browser for the D-03 side-by-side | Open Q2 | Medium. Fallback: a frame sequence of screenshots. |
| A7 | Using the effect/flasher clock (not the flight clock) for the shimmer matches Oolite's "entities update while dead" | Pattern 4 | Low. |

## Open Questions

1. **What "the sun's pole" means in success criterion 3.** A hand-ported Oolite basis does not flip over ±Y, where `lookAt` flips today. It does flip, exactly as Oolite does, where the eye-to-sun line crosses the world Z axis (hairy-ball). The flip only rotates the noise pattern. Recommendation: test continuity over ±Y and record the Oolite-identical Z flip in E-230. If anyone reads "pole" as Z, model consensus decides; the owner is not needed.
2. **Video for D-03.**
   - The reference image has only `import` screenshots (`entrypoint.sh:273`) and no `ffmpeg` (Dockerfile apt list); `sleep` takes integers only. Options: (a) add `ffmpeg` to `tools/oolite-reference/Dockerfile` and a `record <name> <seconds>` step using x11grab on `:99`; (b) back-to-back `shot` steps, a few fps, assembled later.
   - Recommendation: (a), in the D-03 plan, with the README updated.
   - On the Wegolite side, use the remote GPU browser (`wegolite-remote-mcp.sh`) with Playwright video or a screenshot sequence [ASSUMED].
3. **The D-03 frame budget.** Use the `docs/PERFORMANCE.md:66-75` unpaced protocol: remote RTX 4060, Chromium headed under Xvfb, `--disable-gpu-vsync --disable-frame-rate-limit`, 30 s, p95. Run it at Lave 2 R off axis and at Oresri 1.5 R side-on (the widest band plus star glare), baseline against the candidate, on the same build and pose. Pass criterion: within the documented frame budget and ≤ 80 calls. The planner names the exact budget numbers from PERFORMANCE.md.
4. **`sun-glare.ts` is missing from `KNOWN_SHADER_MATERIALS`.** It may be deliberate (the list is a vacuity floor) or an omission. Report it; do not fix it in passing unless the touching plan owns it.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker / Compose | all tests | ✓ | Compose 5.7.1 | — |
| three in container | render | ✓ | 0.187.0 | — |
| Remote headless Oolite (`run-remote.sh`) | captures | ✓ (ran this session) | image 1.93.1-255 | — |
| Oolite checkout, pinned tree | `test:oolite-src`, FIDELITY excerpts | ✓ | `7437f22a5` (= pinned) | — |
| Remote GPU browser (wegolite-remote-mcp) | D-03 cost and video | ✓ container up, RTX 4060 ANGLE | — | Start the dev server (`docker compose up -d app`); it was unreachable at check time. |
| `ffmpeg` in the reference image | D-03 Oolite video | ✗ | — | Back-to-back `shot` frames, or add it to the Dockerfile. |

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.2 + fast-check 4.11.0; Playwright 1.65.2 |
| Config file | existing `vitest.config.*`, `playwright.config.ts` |
| Quick run command | `docker compose run --rm test npx vitest run tests/render/sun-corona.test.ts tests/render/sun.test.ts tests/render/star-glare.test.ts` |
| Full suite command | `docker compose run --rm verify` (per plan); `verify-full` on the remote at the gate; `test:oolite-src` at the close |

### Phase Requirements → Test Map
| Req / SC | Behaviour | Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| WORLD-29 SC1 | Index list: 1080 fan + 8640 band indices, groups disjoint, Oolite triangle order | unit | `vitest run tests/render/sun-corona.test.ts` | ❌ Wave 0 |
| SC1 | Ring radii, `rm`, `z = r²rm²/d`, colours, alphas, per-vertex green clamp, seam quirk at i = 358 and 359 | unit | same | ❌ |
| SC1 | At the mean noise (rv = b/2 everywhere), the arrays reproduce `coronaProfile` radii and colours | unit | same | ❌ |
| SC1 | The fan edge and band profile match `sun-close.json` within the pre-written tolerances | replay | `vitest run tests/render/sun-close.oolite.test.ts` | ❌ (needs the capture plan) |
| SC1 | Oresri 1.5 R ring 4 behind the eye: vertices finite, bound contains them, profile to the screen edge | unit + replay | same | ❌ |
| SC2 | `starGlareAlpha`: formula, 0 above the altitude, 0 at alt < 0, flare clamp 0.01 | unit | `vitest run tests/render/star-glare.test.ts` | ❌ |
| SC2 | 1.1 to 1.3 R Lave levels match the capture (±1 level) | replay | `sun-close.oolite.test.ts` | ❌ |
| SC2 | Star-glare render order > direct glare > every other object in a built scene | unit | `vitest run tests/render/sun-glare.test.ts` (extend) | ✅ extend |
| SC2 | Browser: `world.starGlare` > 0 at 1.1 R, 0 at 3 R and docked | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/star-glare.spec.ts"` | ❌ (60 % timeout rule) |
| SC3 | 7 R gated fit passes unchanged | unit (gated) | `vitest run tests/render/sun.test.ts` | ✅ |
| SC3 | Billboard: det +1, local −z toward the eye, continuous over ±Y (sweep), the flip at the Z axis as Oolite's | unit | `sun.test.ts` | ❌ replace :278-317 |
| SC3 | Calls with the sun in view: 2 (was 3); census and ceiling updated | e2e census | existing census spec | ✅ re-pin with a measured cause |
| SC4 | The tripwire file is deleted in the geometry commit; no other file references it | guard | `vitest run tests/guards` | ✅ (deleted) |
| D-05 | Finite arrays and alpha for d ∈ [0, 50R], every stage and seed | property | `sun-corona.test.ts` (fast-check) | ❌ |
| D-08 | `sun.update` sees the position `placeRelative` set this frame | unit | `vitest run tests/render/sync.test.ts` | ❌ add |
| D-01/02 | Generator pinned: draw order (2 hue, 2 speed, 729, then 360 per wrap), 16-bit values, wrap shift, dt clamp, pause (dt = 0) | unit | `sun-corona.test.ts` | ❌ |
| Rule P | New ShaderMaterials carry both chunks | guard | `vitest run tests/guards/tone-map-coverage.test.ts` | ✅ extend |
| E-230 | Excerpts match the pinned tree | contract | `test:oolite-src` | ✅ |

### Sampling Rate
- **Per task commit:** the targeted Vitest files above, plus `typecheck` and `lint`.
- **Per plan:** `docker compose run --rm verify`.
- **Phase gate:** `verify-full` on the remote, then `npm run test:oolite-src`.

### Wave 0 Gaps
- [ ] `tests/render/sun-corona.test.ts`: arrays, indices, generator, fast-check finiteness.
- [ ] `tests/render/star-glare.test.ts`.
- [ ] `tests/fixtures/oolite-reference/sun-close.json` and `tests/render/sun-close.oolite.test.ts` (capture plan first).
- [ ] `tests/e2e/star-glare.spec.ts` (copy the `sun-glare.spec.ts` hook pattern: `setPosition`, `setOrientation`, `advance`, read the probe).
- [ ] A shared test helper for `ringRadiusOfTangent` and `sunClosePose` (moved out of `sun.test.ts`).

## Security Domain

The phase is render-only, with no input surface, auth, storage or network.

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | — |
| V3 Session Management | no | — |
| V4 Access Control | no | The test hooks exist only under `?test=1` in the e2e build (existing). |
| V5 Input Validation | yes (content and fixture numbers) | Content schema (`src/content/schemas/system.ts:79-81`, required numbers). Non-finite guards at the render boundary, as `coronaWidth` and `clamp01` already do. The fixture is parsed in the test with schema checks. |
| V6 Cryptography | no | `fnv1a32` is a seed hash, not security. |

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| A NaN or Infinity in an attribute or uniform turns the frame black (render DoS) | Denial of service | Floor `d`, guard the inputs, fast-check finiteness (D-05). |
| Licence leak (CC BY-NC-SA screenshots committed) | Information / compliance | Only numbers in the fixture; PNGs stay in `/home/opencode/oolite-probes/`. |
| A reference run left running on the remote | — | One run under `flock`; the wrapper removes the session. Verified clean after this session's run. |

## Sources

### Primary (HIGH confidence)
- `/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.m` :70-205, :237-304, :336-435, :436-614, :660-679 (read this session); `OOSunEntity.h`, `OOMatrix.m:186-205`, `Universe.m:4656-4669`, `OOOpenGLStateManager.m:559-626`, `GameController.m:336-355`, `Entity.m:850-866`, `legacy_random.c:142-145` (read this session before the context summary).
- Wegolite: `src/render/bodies/sun.ts`, `sun-glare.ts`, `flashers.ts`, `nebulae.ts`, `src/render/sync.ts`, `system-scene.ts`, `exposure.ts`, `oolite-output.ts`, `src/app/session/render-driver.ts`, the tests and guards listed in the blast radius, `docs/PERFORMANCE.md`, `FIDELITY.md` E-230 and E-245, and `tools/oolite-reference/README.md` and `run-remote.sh`.
- three r187 source in the container: `WebGLState.setBlending`, `ShaderMaterial.js:212`, `WebGLRenderer.js:1368, 2178`, the sort functions, the logdepth chunks, `BufferGeometry.js:159`.
- The remote headless-Oolite feasibility capture and the container scratch computations (this session).

### Secondary (MEDIUM confidence)
- Context7 `/mrdoob/three.js`: `BufferGeometry.addGroup` and `groups`, `BufferAttribute.setUsage` and `needsUpdate`.

### Tertiary (LOW confidence)
- None used for decisions.

## Metadata

**Confidence breakdown:**
- Formulas and constants: HIGH. Read line by line and two of them confirmed by capture.
- Blast radius: HIGH. Graph plus `rg` plus file reads.
- Capture method: MEDIUM. Feasible and partly confirmed; the tolerance method still awaits model consensus.
- D-03 cost: MEDIUM. Protocol known, not measured.

**Research date:** 2026-12-14
**Valid until:** 2027-01-13 (stable: pinned Oolite, pinned three r187)
