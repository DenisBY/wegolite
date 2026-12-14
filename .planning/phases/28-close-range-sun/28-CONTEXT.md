# Phase 28: Close-Range Sun - Context

**Gathered:** 2026-12-14
**Status:** Ready for planning

<domain>
## Phase Boundary

Close to the sun the player sees the sun Oolite draws, so that Phase 30's heat and skimming are flown against the right picture:

- the corona rings pulled toward the eye (`calculateGLArrays`, `OOSunEntity.m:438-545`);
- the disc as a flat opaque fan out to ring 0 instead of the sphere;
- Oolite's star glare inside its altitude (`drawStarGlare`, `OOSunEntity.m:584-614`).

Each is matched against new headless-Oolite captures at 2, 3 and 4 sun radii and inside the glare altitude. The phase also ports the corona's shimmer and hue drift (D-01, D-02) and builds one Wegolite-designed shimmer candidate for the owner to judge by eye (D-03).

The phase is render-only: no `src/sim/` change, no hashed state and no acceptance reruns. The sun-proximity tripwire is retired in the commit that ports the geometry. Requirement: WORLD-29. The phase can run beside Phase 27, which is done, and must land before Phase 30.

Out of scope: sun heat, skimming and contact (Phases 29 and 30), bloom (out since Phase 22.3), Oolite's nova branch (`OOSunEntity.m:250-272`; Wegolite has no novas), and the light-mask todo (a separate quick task, see Deferred).

</domain>

<decisions>
## Implementation Decisions

### Corona shimmer and hue drift (owner, 2026-12-14)
- **D-01:** Port Oolite's corona shimmer in full. This reverses the "time means only" part of FIDELITY E-230:
  - the per-vertex noise of rings 1-3: the radius factor `rm = 1 + (0.04 / j) x ...` and the colour activity term `activity[j-1] + rv x activity[j+3]`, `OOSunEntity.m:476-480, 528-536`;
  - the per-vertex green clamp (`:537-539`), which replaces today's mean clamp;
  - the blend of two noise sets by `corona_stage` (`pt0`, `pt1`, `:452-453`);
  - the stage's drift, `corona_stage += corona_speed_factor x dt`, with the second set refreshed at each wrap (`:295-301`);
  - the speed from `corona_shimmer` by Oolite's init rule (`:141-147`); the compiled per-system `corona_shimmer` and `corona_hues` already exist in `src/content/schemas/system.ts:79-80`.

  The noise comes from a render-only generator, never a sim RNG stream: the render stays downstream of the sim, and nothing hashed moves. Oolite's noise comes from its session `randf`, so no frame-for-frame match is possible. The comparison against the captures must therefore separate the means from the noise (see D-09).

  **Correction (2026-12-14, plan review round 1, `28-REVIEWS.md` concern 4).** The sentence "Oolite's noise comes from its session `randf`" is only partly right. Just before Oolite builds the sun it reseeds its generator from the system's seed (`Universe.m:1443`, `seed_for_planet_description`; `legacy_random.c:185-189`), and nothing draws from it between that line and the sun's creation (`Universe.m:1522`). So the hue drift, the shimmer speed and the 729 initial noise values are fixed per system (`OOSunEntity.m:83, 141-147, 150-156`). Only the 360 values refreshed at each wrap (`:296-301`) and the hue drift redrawn at every GUI screen change (`PlayerEntity.m:8969-8972`, launch included) come from the shared generator, whose state depends on everything else that drew from it. The port therefore seeds a render-local RANROT from the system's seed bytes as Oolite does, and continues that render-local generator for the refreshes; no frame-for-frame match is possible after the first wrap, so the comparison still separates the means from the noise. The owner's decision is unchanged: port the shimmer in full.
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

### Oolite's close-range artefacts (owner, 2026-12-14)
- **D-04:** By default, draw what Oolite draws close to the sun, including a ring behind the eye. Oolite's guard `inner_radius >= z_distance` is commented out (`OOSunEntity.m:440`), so it lets the GPU clip the triangles; Wegolite does not cull them either (Pitfall 12). If the captures show a clear visual artefact in Oolite (torn triangles, wedges, a brightness jump at the eye plane), Wegolite fixes it without an owner checkpoint:
  1. the reviewer models agree on the fix;
  2. a FIDELITY row records the artefact, the fix and the capture that showed it.

### Inside the sun before Phase 29 (owner, 2026-12-14)
- **D-05:** No special case for an eye inside the sun (`d < R`), which the player can reach until Phase 29 makes contact lethal. The render follows Oolite's formulas:
  - the star glare returns at a negative altitude (`if (alt < 0) return`, `OOSunEntity.m:592-594`);
  - the disc fan and the rings are drawn as the formulas place them, and the GPU clips them.

  The only guarantees are finite values (no NaN in a uniform or an attribute), no exception and no error-black frame, covered by a test at `d` below 1 and at `d` equal to 1. Phase 29 closes the window.

### Settled by the roadmap, the todo and the research (recorded so nobody reopens them)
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

### Process steps and multi-rule decisions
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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` § Phase 28: goal, four success criteria, scope note, gate, research flag, pitfalls 11-13; § "Recorded decisions this milestone changes" (E-230 rewritten, tripwire retired in the geometry commit).
- `.planning/REQUIREMENTS.md`: WORLD-29; the S1-S10 scope notes (S2 takes the close-range sun in).
- `.planning/PROJECT.md` Key Decisions: "Oolite's final-pass tone map is the one output contract (Phase 22.3, WORLD-22)" and "Direct-vision sun glare ported (Phase 22.3, WORLD-28; owner decision 2026-11-30)"; the fidelity rule.
- `.planning/todos/pending/2026-11-30-sun-close-range-corona-geometry.md`: the geometry design, measured consequences, validation method and tripwire.

### Research
- `.planning/research/PITFALLS.md`: Pitfalls 11 (tripwire), 12 (basis, culled rings, depth, near plane) and 13 (placement order, camera vs ship distance, output contract).
- `.planning/research/ARCHITECTURE.md` § 3.4 "Close-range sun rendering" and § 1 row 10.

### Precedent
- `.planning/milestones/v2.4-phases/22.3-scene-visual-fidelity-tone-mapping-sun-colour-lighting-and-s/22.3-01-SUMMARY.md`: the scene-colour capture sessions, settings and reader.
- `.planning/milestones/v2.4-phases/22.3-scene-visual-fidelity-tone-mapping-sun-colour-lighting-and-s/22.3-16-SUMMARY.md`: the direct-vision glare overlay the star glare copies.
- `.planning/milestones/v2.4-phases/22.3-scene-visual-fidelity-tone-mapping-sun-colour-lighting-and-s/22.3-RESEARCH.md`: the corona, tone-map and capture background.
- `FIDELITY.md` E-230 (corona, to be rewritten) and E-245 (direct-vision glare).
- `tools/oolite-reference/README.md` § "Scene colour measurement (Phase 22.3)": the probe, the settings and the reader; `tools/oolite-reference/run-remote.sh`.
- `tests/fixtures/oolite-reference/sun-glare.json` and `scene-colour.json`: the existing capture fixtures (read only bloom-off `scene` records of the latter; see the tripwire in Reviewed Todos).
- `.planning/todos/pending/2026-12-09-light-mask-oolite-particle-blur.md`: the "owner picks by eye" precedent D-03 follows.

### Oolite reference (read behaviour from the checkout)
- `/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.m`: 76-83 and 114-116 (hue drift), 141-155 (shimmer speed, noise init), 243 (billboard), 250-301 (update, stage drift, noise refresh), 339-409 (opaque disc fan), 427-433 (translucent rings), 438-545 (`calculateGLArrays`), 550-582 (direct-vision glare), 584-614 (star glare).
- `/home/opencode/git/oolite/src/Core/Entities/OOSunEntity.h:36-46` (`SUN_GLARE_CORONA_FACTOR`, `SUN_DIRECT_VISION_GLARE`).
- `/home/opencode/git/oolite/src/Core/Universe.m:4656-4666` (overlay order, before the HUD, `displayGUI` and `bpHide`).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/render/bodies/sun.ts`: `coronaProfile`, `sunDiscColour`, `sunOuterCoronaColour`, `coronaWidth`, `CORONA_ACTIVITY`, `SUN_BRIGHTNESS_FACTOR` (80) and `SUN_CORONA_ALPHA_FACTOR` (0.005). The ring table and colours carry over; the `SphereGeometry` (line 340), the `PlaneGeometry`, the `DataTexture` and `corona.lookAt(eye)` (line 400) are replaced.
- `src/render/bodies/sun-glare.ts`: `createSunGlareOverlay` (a full-screen triangle, premultiplied fragment, hidden at alpha 0) is the pattern for the star glare; `SUN_GLARE_RENDER_ORDER` is at line 71.
- `src/render/bodies/nebulae.ts` and `starfield.ts`: seeded render-side randomness with no `Math.random`, the precedent for the shimmer generator.
- `src/render/shaders/planet.glsl.ts:101-122`: the log-depth chunk pattern for a custom `ShaderMaterial`.
- `tests/render/sun.test.ts`: `ringRadiusAt` and the gated 7 R fit (k per system in [0.85, 1.15], pooled in [0.93, 1.07]).

### Established Patterns
- Output contract, rule P (`src/render/exposure.ts`): colour x alpha in RGB before the tone map; `tests/guards/tone-map-coverage.test.ts` checks that no material bypasses it.
- Camera-relative placement (`placeRelative` in `src/render/sync.ts`); the camera sits at `VIEW_OFFSET` from the ship.
- The draw-call census and ceiling (`docs/PERFORMANCE.md`; the E-245 row names the conditional calls).

### Integration Points
- `src/render/sync.ts:122-125`: the sun and corona placement, then `scene.sun.update(elapsedSeconds, scene.camera)`. The order becomes load-bearing (D-08).
- `src/render/bodies/sun.ts:57-67`: the `SunBody` interface (`sun`, `corona`, `update`); its consumers in `src/render/system-scene.ts` and `sync.ts` change with it.
- `tests/guards/sun-proximity-tripwire.test.ts`: retired in the geometry commit (D-11).
- `FIDELITY.md` E-230 and `CHANGELOG.md` `[Unreleased]` (a user-visible change).

</code_context>

<specifics>
## Specific Ideas

- The owner wants the corona alive close to the sun: Oolite's shimmer and hue drift are ported in full (D-01, D-02), and the owner asked for a more realistic Wegolite shimmer to be tried against it, picked by eye from side-by-side video with real Oolite (D-03).
- Clear Oolite artefacts close to the sun are fixed by model consensus without bothering the owner (D-04).

</specifics>

<deferred>
## Deferred Ideas

- The light mask for buoy, station and police lights (`2026-12-09-light-mask-oolite-particle-blur`): a separate `/gsd-quick` task after or beside Phase 28 (owner, 2026-12-14), with candidate screenshots for the owner's pick.
- Oolite's nova shimmer speed-up and `corona_hues` change (`OOSunEntity.m:250-272`): Wegolite has no novas.

### Reviewed Todos (not folded)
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
- **Can wait, out of v2.5 scope (sim, UI, tooling, economy):** the rest: `2026-11-11-cargo-purchase-cost-basis-tracking`, `2026-11-11-terminal-color-palette-setting`, `2026-11-14-measure-oolite-reference-in-docker`, `2026-11-17-phase-16-review-info-items`, `2026-11-17-ui-flight-hud-differences-from-oolite`, `2026-11-18-outfitting-bargain-tech-days`, `2026-11-20-divergence-e126-compass-cycle`, `2026-11-20-divergence-e138-player-drift-edges`, `2026-11-21-damaged-equipment-in-use`, `2026-11-21-hull-wear-renovation-and-fuel-price`, `2026-11-22-home-screen-damaged-equipment-and-repair`, `2026-11-24-credits-glyph-legibility`, `2026-11-25-missiles-and-ecm`, `2026-11-25-move-to-node-26-lts`, `2026-11-25-osv-scanner-with-container-releases`, `2026-11-26-npc-atlas-texture-memory`, `2026-11-27-hud-message-texts-and-localisation`, `2026-11-27-lint-type-assertions-and-source-text-tests`, `2026-11-28-game-over-station-name-traffic-off`, `2026-12-02-speed-up-the-unit-suite-long-pole`, `2026-12-04-asteroids-mining-and-rock-hermits`, `2026-12-04-system-threat-level-on-data-screen`, `2026-12-05-side-laser-aim-term`, `2026-12-05-station-queue-congestion-deaths`, `2026-12-06-npc-player-alert-read-point`, `2026-12-07-target-lost-on-destroyed-or-vanished-lock`, `2026-12-08-market-row-without-stock-is-not-selectable`, `2026-12-09-station-salvager-with-scavengers`, `2026-12-10-flown-docking-computer`, `2026-12-11-repop-comparison-courier-destinations`, `2026-12-11-repop-comparison-smuggler-behaviour`, `2026-12-11-repop-comparison-station-freighter-draws`, `2026-12-11-repop-comparison-teanrebi-pirates`, `2026-12-11-wrecks-never-spawn-in-busy-systems`, `2026-12-12-repopulation-robustness-followups`, `2026-12-13-debris-universe-m-line-citations`, `2026-12-13-move-to-typescript-7`, `2026-12-13-phase-26.1-review-followups`, `2026-12-13-world-13-faithful-station-queue`.

</deferred>

---

*Phase: 28-close-range-sun*
*Context gathered: 2026-12-14*
