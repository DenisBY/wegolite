# Performance

This document records the frame budget Wegolite is held to, what the container measures against it, and the manual reference-desktop run that is the only evidence for a frame rate. It answers QUAL-01 and follows decisions D-10 to D-14 in `.planning/phases/07-hardening-community-release/07-CONTEXT.md`.

## Budget

Each rendered frame must stay inside these limits. Each row names the gate that enforces it.

| Quantity                      | Budget          | Source                                                                                      | Enforced by                                                                                                                                                                                               |
| ----------------------------- | --------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draw calls per rendered frame | at most 80      | STACK.md lines 442-443 (50, research target); raised to 80 by the owner on 2026-11-27 (D14) | `DRAW_CALL_BUDGET` in `tests/e2e/helpers/budgets.ts`, asserted by `budget.spec.ts`, `traffic.spec.ts` (traffic on), `npc-flight.spec.ts`, `combat.spec.ts` and `anarchy.spec.ts` (the full anarchy, D-05) |
| Triangles per rendered frame  | at most 250 000 | STACK.md lines 442-443 (research target)                                                    | `TRIANGLE_BUDGET` in `tests/e2e/helpers/budgets.ts`, asserted by `budget.spec.ts` and `anarchy.spec.ts`                                                                                                   |
| Planet noise evaluations      | at most 9       | `BUDGET_CEILING` (D-12, unchanged)                                                          | `tests/render/planet-budget.test.ts` (`BUDGET_CEILING = 9`)                                                                                                                                               |

The budget applies to the default Standard quality, which is what every test renders. The opt-in High quality (the "High-quality graphics" setting) spends up to 17 planet noise evaluations (`HIGH_NOISE_EVAL_BUDGET`) and adds up to five draw calls: one for the atmosphere shell and one per nebula texture. It has no frame-rate evidence yet; measure it with the reference-desktop protocol below before changing the default.

The Settings "Show FPS counter" option shows the animation-frame rate over 500 ms windows, the same interval the sampler below measures, as a quick on-screen reading. It is not QUAL-01 evidence and does not replace the reference-desktop protocol. It is a DOM text element in the document footer, so it adds no draw call and no triangles. Docked, it reports the loop rate, while the redraw gate skips unchanged GPU draws.

Both draw-call and triangle comparisons are inclusive: 80 calls and 250 000 triangles pass, while 81 calls and 250 001 triangles fail. A scene that reports zero calls or zero triangles also fails, so a blank frame cannot pass the budget. Since code review WR-03 (Phase 22.3), `budget.spec.ts` also bounds each scene from below (at least 8 calls, and 20 000 triangles docked and in flight or 2 000 while launching, against the recorded counts below), so a frame that counts only the output pass (1 call, 1 triangle) fails, and a `?test=1` read checks that each drawn frame runs two three.js renders, the scene and the HDR output pass.

The draw-call budget stayed at 50 through Phase 21's full-anarchy spike (D-05, plan 21-19, 2026-11-26): after fix (1), the per-hull primitive merge of plan 21-17, the 29-hull anarchy draws 39 calls and 42 after a kill with its debris and explosion live, and the bound with all seven debris models present is 49. Fix (2), variant instancing (plan 21-18), is deferred. On 2026-11-27 the owner raised the budget to 80 calls (ROADMAP D14, D-05's ceiling of about 80 with the fight's p95 at most 16.7 ms on the remote GPU) without waiting for it, to give v2.4's later phases headroom. The numbers are in "Full-anarchy draw-call spike (Phase 21, D-05)" below. The browser budgets and `withinBudget`, the inclusive comparison with the zero rule, have one source, `tests/e2e/helpers/budgets.ts`, proven at the boundary by `tests/app/e2e-budgets.test.ts`.

## Container measurements

These are the per-scene counts from the `budget.spec.ts` annotations, recorded in the containerised build on the dates shown. The two buoys add four draw calls and about 2 700 triangles to every scene that draws them. They are SwiftShader counts of draw calls and triangles per rendered frame. They are not frame rates, and they say nothing about how fast a player's GPU renders these scenes.

| Scene                                                                | Draw calls | Triangles | Recorded   |
| -------------------------------------------------------------------- | ---------- | --------- | ---------- |
| Lave docked                                                          | 13         | 41418     | 2026-11-11 |
| Lave launching                                                       | 8          | 3302      | 2026-11-11 |
| Lave in flight                                                       | 10         | 41012     | 2026-11-11 |
| Diso docked                                                          | 13         | 41418     | 2026-11-11 |
| Diso in flight                                                       | 10         | 41012     | 2026-11-11 |
| Lave in flight, traffic on (opt-in)                                  | 17         | 49095     | 2026-11-14 |
| Lave in flight, traffic on, after a kill (debris and explosion live) | 21         | 51423     | 2026-11-17 |

The traffic-on row is the scene after a launch and 600 manual ticks with the 12 inert ships present and their models loaded; with the models still held it is 9 calls and 39192 triangles, so the NPC layer added 8 calls and 9903 triangles there. The layer adds one call per (model, primitive) present; since plan 21-17 (D-05 fix 1) every NPC hull is one primitive (the 22 hulls that had two or three were merged through a per-hull texture atlas, and no validity condition refused any of them), so it adds one call per model present, at most 29 for the 29 hulls. It is measured only by the opt-in `tests/e2e/traffic.spec.ts`, because the browser-test bundle defaults traffic off and `budget.spec.ts` therefore stays an empty-world measurement. The spec asserts the loaded scene is above the held one and within `DRAW_CALL_BUDGET`; the figures are counts in the container build, not frame rates.

The after-a-kill row (Phase 16, plan 16-09) is the scene of `tests/e2e/combat.spec.ts` step 5: the hook-spawned Viper with 20 cargo capsules destroyed by the player's laser, read 60 ticks after the kill with the explosion cloud, 3 pods, 1 alloy plate and the remaining wrecks drawn and their models loaded. On the tick before the kill the same scene drew 19 calls and 51614 triangles. The debris layer adds at most one call per (model, primitive) present, at most 7 for the seven stock debris models, however many pieces exist; the explosion layer adds at most 2 (the cloud and the flash, each one instanced draw object for a pool of 8 explosions). The spec asserts the count is above 0 and within `DRAW_CALL_BUDGET`, and that the world hash 60 ticks after the kill equals the Node twin's, which has no render layer.

Since quick task 261110-a3k a docked or paused scene is drawn when it is entered and then left alone until something changes (`src/app/redraw-gate.ts`). The docked rows above are the counts of that last draw; they are no longer a per-frame cost. `budget.spec.ts` therefore settles on loop frames (`probe.frames`), not on rendered frames.

The Diso scenes are reached through an IndexedDB save fixture (`tests/e2e/helpers/save-fixtures.ts`) and the spec asserts the live `systemId` is Diso's before reading the counts. Their counts match Lave's because the docked and in-flight scenes have the same structure.

### Full-anarchy draw-call spike (Phase 21, D-05)

`tests/e2e/anarchy.spec.ts` (plan 21-16) spawns one inert ship of every one of the 29 catalogue keys on a ring ahead of the player (`?test=1&traffic=1&clock=manual`), waits until every key's model and textures have arrived and the counters hold still, reads the frame, then kills the `?test=1` cargo shooter with the player's laser and reads again 60 ticks after the kill, with its debris and explosion live. The spec asserts both triangle counts within `TRIANGLE_BUDGET` and both call counts within `DRAW_CALL_BUDGET` through `withinBudget` (`tests/e2e/helpers/budgets.ts`, plan 21-19). SwiftShader counts in the browser-test bundle on the remote test machine.

| D-05 step                                                          | Worst case calls | Worst case triangles | After kill calls | After kill triangles | Run                          |
| ------------------------------------------------------------------ | ---------------- | -------------------- | ---------------- | -------------------- | ---------------------------- |
| 21-16 baseline, before any fix                                     | 65               | 77 934               | 68               | 78 598               | plan 21-16                   |
| After fix (1), every NPC hull merged to one primitive (plan 21-17) | 39               | 77 934               | 42               | 78 598               | `90c5f209`, again `985b9049` |
| After fix (2a) and (2b), variant families instanced (plan 21-18)   | deferred         | deferred             | deferred         | deferred             | see `21-18-SUMMARY.md`       |
| Plan 21-19, fix (1) only, with the budget assertions               | 39               | 77 934               | 42               | 78 598               | `f8ea61cb`, 2026-11-26       |

Fix (1) merged all 22 multi-primitive hulls; no hull was refused by a validity condition and the 7 single-primitive hulls were already one primitive, so every NPC key costs exactly one call: 39 = 29 hull calls and the 10 calls of the scene without ships (the `Lave in flight` row above). Fix (2) was deferred by the orchestrator on 2026-11-26 (owner offline, independent reviewer consulted): with the anarchy at 39 and 42 calls no raise is needed, so D-05's precondition for a raise never triggers, and the variant instancing would save about 10 calls with a low-confidence shader patch and no texture-memory benefit. No variant family is split and no hull is refused, because fix (2) did not run. The deferral is recorded under D-05 in `21-CONTEXT.md` and in the Key Decisions row "Draw-call budget and NPC model loading for the v2.4 roster", flagged for owner review; its tripwire is the calls assertion of the anarchy spec, and its work is todo `2026-11-26-npc-variant-family-instancing`.

**Seven-debris upper bound.** The kill shows only the debris models its own pieces use (5 debris entities in this run), and the probe does not name them, so the bound counts all seven stock debris models (`barrel`, `alloy`, `wreck1` to `wreck5`, one primitive each in their GLBs) as not shown: 42 + 7 = **49 calls**. The bound by layer maxima agrees: the 39-call anarchy, plus the laser-shot layer (1 call while any shot is live), the explosion layer (2: cloud and flash) and the debris layer (at most 7) is 49 calls. Both were within the then 50-call budget with one call to spare, at the Standard quality the budget applies to (the opt-in High quality adds up to 5 calls). On 2026-11-27 the owner raised the budget to 80 calls (ROADMAP D14, D-05's ceiling) without the deferred plan 21-18, which leaves 31 calls above this bound; instancing (todo `2026-11-26-npc-variant-family-instancing`) comes back if a later phase approaches 80.

**Triangles.** 77 934 before the kill and 78 598 after it, 31 % of the 250 000-triangle budget. No authorisation covers a triangle raise and none was needed.

**Ten cargo pods in view (plan 24-17).** Since Phase 24 the spec takes a third reading: one tick after the after-kill one, with ten more pods 200 to 380 m ahead (`test.spawnTestPods(10)`). Measured on 2026-12-08 on the remote test machine at `b59ea2dc`: 40 calls and 92 687 triangles before the kill, 42 and 93 175 after it, 42 and 94 735 with the pods. The pods add 1 560 triangles (156 each) and no call: pods are instanced, and the kill had already put the pod model in the frame. In a scene without a pod the first one adds one call.

**Budget decision.** `DRAW_CALL_BUDGET` stayed **50** in Phase 21: the worst measured count after fix (1) is 42 and the seven-debris bound is 49, both within 50. The owner raised it to **80** on 2026-11-27 (ROADMAP D14). The browser budgets have one source, `tests/e2e/helpers/budgets.ts`, which all five specs import.

**GPU frame time (D-06, one-off).** Measured on 2026-11-26 on the remote test machine's NVIDIA GeForce RTX 4060, renderer string `ANGLE (Microsoft Corporation, D3D12 (NVIDIA GeForce RTX 4060), OpenGL 4.6)`, read from the game page itself, in Chromium 159.0.8154.6 running headed under Xvfb (the `wegolite-pw-mcp` container's GPU recipe), viewport 1920x1080 at `devicePixelRatio` 1, against the production preview (`npm run build`) of `f8ea61cb` served on the same machine. The sampler is the one of "Scenarios and sampler" below, 30 s per row. Fight: `?test=1&traffic=1` on the real clock, launch, speed 0, `spawnTestAnarchy()`, wait until the counters hold at 39 calls (29 ships drawn), then hold the fire key, spawn the 20-capsule cargo shooter and start the sampler at once (start delay 0); the shooter died inside the window and the per-second reads ran 39 to 43 calls. Baseline: `?test=1` (traffic off), Lave in flight after launch, start delay 5 s.

| Row (remote RTX 4060, Chromium 159)                     | Count  | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | Share above 16.7 ms | Share above 33.3 ms |
| ------------------------------------------------------- | ------ | -------- | -------- | -------- | -------- | ------------------- | ------------------- |
| Full-anarchy fight, 60 Hz paced                         | 1 794  | 16.70    | 16.70    | 16.80    | 83.30    | 43.31 %             | 0.11 %              |
| Baseline, Lave in flight, traffic off, 60 Hz paced      | 1 800  | 16.70    | 16.70    | 16.80    | 16.80    | 41.83 %             | 0 %                 |
| Full-anarchy fight, unpaced (vsync and frame limit off) | 13 581 | 2.00     | 3.40     | 6.90     | 71.80    | 0.04 %              | 0.03 %              |
| Baseline, Lave in flight, traffic off, unpaced          | 20 933 | 1.40     | 1.70     | 2.40     | 670.40   | 0.005 %             | 0.005 %             |

The paced rows meet D-05's condition (fight p95 at most 16.7 ms), but they cannot discriminate: Chromium paces rAF at 60 Hz, so the fight and the baseline both read the frame interval (p95 16.70 ms, p99 16.80 ms, the same as the Chrome rows of "Results"). The unpaced rows (launched with `--disable-gpu-vsync --disable-frame-rate-limit`, an addition to the protocol for this reading only) show the headroom the paced rows hide: the fight's p95 is 3.4 ms against the baseline's 1.7 ms. The baseline's unpaced max is one 670 ms stall, outside p99. These readings inform D-05 only. They are **not QUAL-01 evidence** (D-06): QUAL-01's 60 fps evidence remains the reference-desktop protocol below, which is still deferred.

**Catalogue growth (Phase 27, plan 27-08).** Measured on 2026-12-14 on the remote test machine at snapshot `be4e7623` (browser-test bundle, SwiftShader counts, read from the annotations and the `anarchy-counts` report of `anarchy.spec.ts`) after plan 27-08 compiled two more NPC records, the player's Cobra Mk III doppelganger (`cobra3-player`) and the escape capsule (`escape-capsule`), so the spike now draws 31 catalogue keys. The worst case (`anarchy-worst-case`) draws 42 calls and 94 551 triangles, after the kill (`anarchy-after-kill`) 44 calls and 95 195 triangles, and with the ten pods (`anarchy-with-pods`) 44 calls and 96 755 triangles. Against the latest recorded figures, the plan 22.3-13 gate table (40 and 92 687, 42 and 93 175) and the plan 24-17 pod reading (42 and 94 735), every reading adds 2 calls, one per new key (each hull is one merged primitive). The worst case adds 1 864 triangles, exactly the GLB triangles of `cobra3-player` (1 076) and `escape-capsule` (788); the after-kill and pod readings add 2 020, which is those 1 864 plus 156, the triangle count of one cargo pod; that extra was not investigated further. All three readings stay within `DRAW_CALL_BUDGET` 80 (the largest, 44, is 36 under it) and `TRIANGLE_BUDGET` 250 000 (the largest, 96 755, is 39 %). This paragraph copies plan 27-08's readings (`27-08-SUMMARY.md`); plan 27-09 did not re-measure them, because it does not change the NPC catalogue.

### Populated anarchy (Phase 22, QUAL-09)

`tests/e2e/population-anarchy.spec.ts` (plan 22-15) measures the real populator instead of the synthetic anarchy above. It boots the largest galaxy-0 anarchy the initial-population census found (`specSystems` of `tests/golden/world/population-census.json`, plan 22-12) the way a player does: a docked save at the system (`dockedSaveAt`, written with `writeRaw`), Continue, launch, under `?test=1&traffic=1&clock=manual` (the hook is only the manual clock and the fight's shooter). The ships are those `createSystemPopulate` places (plan 22-14). The spec asserts the populated entity count and the world epoch equal the census golden's, waits until every realised hull key's GLB and NPC textures have downloaded and the counters hold still across consecutive rendered frames, reads `probe.calls` and `probe.triangles` through `withinBudget`, then kills the `?test=1` cargo shooter with the player's lasers and reads again 60 ticks after the kill with the explosion, pods and wrecks live. SwiftShader counts in the browser-test bundle on the remote test machine (snapshot `83cd6fea`).

The census names one system for both choices (the anarchy with the most ships is also the one with the most distinct hull keys), so the spec runs it once. If a later census names two, the spec runs both; calls scale with the distinct keys and triangles with the ships (one instanced call per key, and an instanced mesh is not frustum culled, so every instance's triangles count).

| System (galaxy 0, government 0) | Epoch | Ships | Distinct keys | Calls before kill | Triangles before kill | Calls after kill | Triangles after kill |
| ------------------------------- | ----- | ----- | ------------- | ----------------- | --------------------- | ---------------- | -------------------- |
| Qudira (`g0-s116`)              | 1     | 96    | 22            | 32                | 132 468               | 35               | 132 976              |

The 32 calls are the 10 of the scene without ships plus one per distinct key (22): every realised hull is one primitive since plan 21-17, so the NPC layer adds exactly one call per key. The kill added 3 calls (35), and 4 debris entities were live at the read; the probe does not name which pooled layers were live. The analytic ceiling for this system is 10 + 22 + 1 (laser shots) + 2 (explosion) + 7 (debris, all seven stock models) = 42 calls. Measured and analytic were both within the then 50-call budget: the largest measured count (35) left a margin of 15, the ceiling (42) a margin of 8 (38 under the 80-call budget of 2026-11-27). The triangles are 53 % of the 250 000 budget: the realised ships' 91 456 triangles (the GLB accessor count, the census golden) on top of the scene's roughly 41 000, which the census's analytic total (131 312, with the 664-triangle fight delta) predicts to within 1 %. The census's worst worlds over all eight galaxies (162 014 triangles at most, 45 calls at most (46 since plan 22.3-16 counts plan 22.3-15's output pass in `SCENE_CALLS`)) are not galaxy-0 anarchies, so they are covered by the census's own arithmetic and not by this spec.

In Phase 22 `DRAW_CALL_BUDGET` stayed **50** and `TRIANGLE_BUDGET` **250 000**; no raise was made, traffic was not lowered and no ship was dropped or culled. On 2026-11-27 the owner raised the call budget to 80 (ROADMAP D14); plan 21-18 (variant-family instancing) stays deferred, and this spec's and `anarchy.spec.ts`'s calls assertions bring it back if a read passes 80.

### Station flashers (Phase 22.3)

Plan 22.3-06 draws each main station's 14 flashers (WORLD-26) as one batch: one `THREE.Mesh` over an `InstancedBufferGeometry` of a unit quad with 14 instances, a child of the station model, so it costs one draw call and 28 triangles wherever its bounding sphere meets the camera's frustum and none where it does not. The sphere is centred on the station and its radius is the largest `|position| + 2 x size` of the kind's lights, which holds each quad's corner and its view offset: 507.6 m for the Coriolis, 564.4 m for the Dodecahedron and 644.8 m for the Icosahedron. The batch is also hidden, and so costs nothing, past Oolite's no-draw distance for its lights (about 19.17 km for size 10).

Measured on 2026-11-30 on the remote test machine in one session, back to back: `budget.spec.ts`, `traffic.spec.ts`, `anarchy.spec.ts` and `stations.spec.ts` (`--project=chromium`, browser-test bundle, SwiftShader counts) at `2455379c` (the docked annotation of `stations.spec.ts` alone, before the batch) and at `0f2c976f` (the batch, its wiring and the `world.stationFlashers` probe fact). Both runs passed 12 of 12.

| Scene (annotation)                                          | Calls before | Calls after | Triangles before | Triangles after | Batch in view                                      |
| ----------------------------------------------------------- | ------------ | ----------- | ---------------- | --------------- | -------------------------------------------------- |
| Lave docked (`budget-lave-docked`)                          | 13           | 13          | 41418            | 41418           | no: the docked camera looks out of the dock mouth  |
| Lave launching (`budget-lave-launching`)                    | 13           | 14          | 41418            | 41446           | yes: the camera is inside the dock slot            |
| Lave in flight (`budget-lave-in-flight`)                    | 10           | 10          | 41012            | 41012           | no: the station is behind the camera               |
| Diso docked (`budget-diso-docked`)                          | 13           | 13          | 41418            | 41418           | no                                                 |
| Diso in flight (`budget-diso-in-flight`)                    | 10           | 10          | 41012            | 41012           | no                                                 |
| Coriolis docked (`budget-stations-docked-coriolis`)         | 13           | 13          | 41418            | 41418           | no                                                 |
| Dodecahedron docked (`budget-stations-docked-dodecahedron`) | 12           | 12          | 42104            | 42104           | no                                                 |
| Icosahedron docked (`budget-stations-docked-icosahedron`)   | 12           | 12          | 43890            | 43890           | no                                                 |
| Traffic on, models held (`traffic-calls-models-held`)       | 9            | 9           | 39192            | 39192           | no                                                 |
| Traffic on, models loaded (`traffic-calls-models-loaded`)   | 22           | 22          | 63847            | 63847           | no                                                 |
| Full anarchy, worst case (`anarchy-worst-case`)             | 39           | 39          | 92686            | 92686           | no: the ring of ships is ahead, the station behind |
| Full anarchy, after the kill (`anarchy-after-kill`)         | 41           | 41          | 93174            | 93174           | no                                                 |

Every head count equals its base count plus one where the batch was in view and plus zero where it was not, all within the 80-call budget; the launch view, the one scene here with the station ahead of the camera, adds exactly one call and 28 triangles (14 quads of two triangles). The docked rows are the last frame drawn while docking (a frozen docked session is not redrawn), read after three settle frames; both runs dock by the same script, so they are deterministic and plan 22.3-15 compares its own counts with these exactly. The `stations.spec.ts` journeys read `world.stationFlashers` 14 for the Coriolis, the Dodecahedron and the Icosahedron. The census's `SCENE_CALLS` (10, the Lave in-flight row; 11 since plan 22.3-16, for plan 22.3-15's output pass) is unchanged, because that pose has the station behind the camera. The largest scene, Qudira, is re-measured at the phase gate (plan 22.3-13): see "Phase gate (Phase 22.3)" below.

### Output architecture (Phase 22.3)

Plan 22.3-15 applies plan 22.3-05's `OUTPUT_ARCHITECTURE`, `"hdr-buffer"`: the renderer is built with `outputBufferType: OUTPUT_BUFFER_TYPE` (`HalfFloatType`, `src/render/exposure.ts`), so Three r187 draws the scene into a 4-sample RGBA16F target, resolves it, and draws one full-screen triangle that applies Oolite's tone map and encode once (`WebGLOutput.js:37-46, 270-292`), as Oolite's final pass does. Plan 22.3-14's synchronised frame cost of that route against per-material tone mapping was 2.21 times on SwiftShader (pooled medians 119.2 against 53.9 ms) and plan 22.3-05's GPU reading 1.067 times on the remote's RTX 4060 (1.600 against 1.500 ms), within the decision's bound of 2.0.

The output pass's triangle is a real draw call, so the budget counts it: every scene reports one call and one triangle more than before. The probe's counters stay correct on this route because they are owned by `src/render/frame-counters.ts`: Three's own counters are reset by the output pass's nested render (one drawn frame would read 1 call, 1 triangle and 2 renders), so `info.autoReset` is off, `drawFrame` resets them once per drawn frame, and `renders` is the app's count of drawn frames. `DRAW_CALL_BUDGET` stays 80.

Measured on 2026-11-30 on the remote test machine (`--project=chromium`, browser-test bundle, SwiftShader counts) at `4444f0b8` (the route-neutral counters, still per-material) and at `5785ef27` (the HDR route): `budget.spec.ts` and `stations.spec.ts` passed in both runs, and the memory columns are the probe's `memory` read on the same Lave path by a scratch copy of `budget.spec.ts`'s steps.

| Scene (annotation)                                          | Calls before | Calls after | Triangles before | Triangles after |
| ----------------------------------------------------------- | ------------ | ----------- | ---------------- | --------------- |
| Lave docked (`budget-lave-docked`)                          | 13           | 14          | 41418            | 41419           |
| Lave launching (`budget-lave-launching`)                    | 14           | 15          | 41446            | 41447           |
| Lave in flight (`budget-lave-in-flight`)                    | 10           | 11          | 41012            | 41013           |
| Diso docked (`budget-diso-docked`)                          | 13           | 14          | 41418            | 41419           |
| Diso in flight (`budget-diso-in-flight`)                    | 10           | 11          | 41012            | 41013           |
| Coriolis docked (`budget-stations-docked-coriolis`)         | 13           | 14          | 41418            | 41419           |
| Dodecahedron docked (`budget-stations-docked-dodecahedron`) | 12           | 13          | 42104            | 42105           |
| Icosahedron docked (`budget-stations-docked-icosahedron`)   | 12           | 13          | 43890            | 43891           |

| Lave scene | Geometries, textures, programs before | After     |
| ---------- | ------------------------------------- | --------- |
| Docked     | 10, 23, 7                             | 11, 24, 8 |
| Launching  | 11, 23, 8                             | 12, 24, 9 |
| In flight  | 11, 23, 8                             | 12, 24, 9 |

The extra geometry, texture and program are the output pass's triangle, the scene target and the output pass's material.

**GPU memory of the scene target.** The target costs 56 bytes per drawing-buffer pixel: a 4-sample RGBA16F colour buffer (32 bytes), its single-sample resolve texture (8) and a 4-sample 24-bit depth buffer (16), in MB of 10^6 bytes. It comes on top of the canvas's own antialiased framebuffer, which both routes keep.

| Canvas (CSS pixels) and pixel ratio | Drawing buffer | Corresponds to                                                    | Scene target |
| ----------------------------------- | -------------- | ----------------------------------------------------------------- | ------------ |
| 1280 x 720 at 1 (the probe's view)  | 1280 x 720     | the browser specs                                                 | 51.6 MB      |
| 1920 x 1080 at 1                    | 1920 x 1080    | a full-HD panel at 100 % scaling                                  | 116.1 MB     |
| 1920 x 1080 at the cap of 1.5       | 2880 x 1620    | a 4K panel at 200 % scaling (ratio 2, capped)                     | 261.3 MB     |
| 2560 x 1440 at the cap of 1.5       | 3840 x 2160    | a 5K panel at 200 % scaling (ratio 2, capped)                     | 464.5 MB     |
| 3840 x 2160 at the cap of 1.5       | 5760 x 3240    | an 8K-class panel at 200 % scaling (a 4K-wide CSS canvas, capped) | 1045.1 MB    |

**The pixel-ratio cap.** On this route the drawing buffer's pixel ratio is capped at 1.5 (`MAX_PIXEL_RATIO`), by the owner's decision of 2026-11-30 (PROJECT.md "HDR route scope (Phase 22.3)"); at the earlier cap of 2 the last three rows would cost 464.5, 825.8 and 1857.9 MB. The 2D HUD and chart canvases keep their own cap of 2. If the target cannot be allocated on a large canvas, the failure can show as a lost WebGL context, which the existing context-loss path handles, or as a black frame with no message (a multisampled RGBA16F renderbuffer that fails with `GL_OUT_OF_MEMORY` can leave an incomplete framebuffer); no fallback screen is promised for it. A browser whose WebGL2 context cannot render half-float colour at all (neither `EXT_color_buffer_float` nor `EXT_color_buffer_half_float`) gets the fallback screen at boot.

### Sun glare (Phase 22.3)

Plan 22.3-16 ports Oolite's direct-vision sun glare (FIDELITY E-245) as one full-screen triangle in the scene (`src/render/bodies/sun-glare.ts`), drawn into the HDR target after everything else but the star glare (plan 28-04, "Close-range sun (Phase 28)" below), before the output pass. A frame with glare (the sun inside the glare cone, the viewpoint not in the shadow of the planet or of the sunlit main station, not docked; behind the opaque galactic chart no frame is drawn at all) costs one draw call, one triangle and one full-screen blended pass over the HDR target; a frame without glare costs nothing, because the mesh is hidden at alpha 0. Both faces are drawn in one pass (`forceSinglePass`), so the overlay is never the two calls a transparent double-sided material would cost. The overlay's program and geometry appear in the probe's `memory` only after its first drawn frame.

Measured on 2026-11-30 on the remote test machine (`--project=chromium`, browser-test bundle, SwiftShader counts) at `9571acc7`: `budget.spec.ts` and `stations.spec.ts` passed with the counts below, each equal to plan 22.3-15's "after" column, and `world.sunGlare` read 0 on every one of these scenes (a scratch copy of `budget.spec.ts`'s steps; the three docked station rows read in the docked state reached by a docked save at Lave, Biarge and Zaonce), so these are the last recorded counts.

| Scene (annotation)                                          | Calls | Triangles | `world.sunGlare` |
| ----------------------------------------------------------- | ----- | --------- | ---------------- |
| Lave docked (`budget-lave-docked`)                          | 14    | 41419     | 0                |
| Lave launching (`budget-lave-launching`)                    | 15    | 41447     | 0                |
| Lave in flight (`budget-lave-in-flight`)                    | 11    | 41013     | 0                |
| Diso docked (`budget-diso-docked`)                          | 14    | 41419     | 0                |
| Diso in flight (`budget-diso-in-flight`)                    | 11    | 41013     | 0                |
| Coriolis docked (`budget-stations-docked-coriolis`)         | 14    | 41419     | 0                |
| Dodecahedron docked (`budget-stations-docked-dodecahedron`) | 13    | 42105     | 0                |
| Icosahedron docked (`budget-stations-docked-icosahedron`)   | 13    | 43891     | 0                |

The census's analytic ceiling is now 46 calls, with `SCENE_CALLS` 11 (plan 22.3-15's output pass, which every scene draws). That is 11 for the scene, 25 for the most hull keys any census world has (`g6-s125`) and 10 for the fight layers. It does not count three conditional calls: the station flasher batch's (while the station is in view), the direct-vision glare's (while the sun is in its cone) and the star glare's (while the eye is inside its altitude, 0.456 sun radii over Lave's sun; measured in "Close-range sun (Phase 28)" below). With all three the ceiling is 46 + 3 = 49 of the 80-call budget.

The 11 is one pose, Lave in flight after a launch, with the station behind the camera and the sun 93 degrees off the view axis, so three more things lie outside the 49: the sun's mesh (2 calls, "Close-range sun (Phase 28)"), the lit police lights (1 call, "Police lights (plan 25-17)") and the station itself (3 calls, estimated as the launching row's 15 less the in-flight row's 11 and the flasher batch). Adding all of them gives an estimated 55, 25 under the budget.

### Close-range sun (Phase 28)

Plan 28-03 replaces the sun's sphere and corona plane by Oolite's own geometry (FIDELITY E-230): one mesh of 2161 vertices with two draw groups, the opaque disc fan (360 triangles) and the additive corona bands (2880 triangles, drawn in one pass). The vertex arrays (60.5 kB) are rewritten and uploaded on every frame in which the shimmer's clock or the camera's distance from the sun changed, so on every unpaused frame.

Measured on 2026-12-15 in the local e2e container with one scratch Playwright spec (`--project=chromium`, browser-test bundle, traffic off, 1280x720, SwiftShader), the probe's calls and triangles of a frame at Lave with the eye 3 sun radii from the sun's centre. These counts are bookkeeping on the CPU after the frustum test, so they do not depend on the GPU.

| Pose at 3 sun radii         | Calls before (`d0ad716d`) | Calls after (`a7af1051`) | Triangles before | Triangles after | `world.sunGlare` |
| --------------------------- | ------------------------- | ------------------------ | ---------------- | --------------- | ---------------- |
| Sun on the view axis        | 7                         | 6                        | 3974             | 3242            | 2.550e-4         |
| Sun 20 degrees off the axis | 7                         | 6                        | 3974             | 3242            | 1.858e-4         |
| Sun out of view (120)       | 3                         | 3                        | 1                | 1               | 0                |

Against the pose with the sun out of view, the sun costs three calls and 3241 triangles, the direct-vision glare's call and triangle included (both in-view poses lie inside its cone), so the sun body itself went from 3 calls and 3972 triangles to 2 calls and 3240.

The fixed scenes did not move: on the remote test machine at `24ec9a80` (the port plus its tests), `budget.spec.ts`, `stations.spec.ts`, `scene.spec.ts` and `traffic.spec.ts` passed 17 of 17, the eight scenes of the "Sun glare (Phase 22.3)" table read the counts of that table, and the traffic-on scene read 10 calls and 39193 triangles with its models held, 23 and 63848 with them loaded, as at the Phase 22.3 gate. The census constants and the census's 46-call ceiling therefore stay.

**The star glare's call (plan 28-08).** Plan 28-04 draws Oolite's star glare (FIDELITY E-407) as a second full-screen triangle after the direct-vision glare, hidden at alpha 0. Measured on 2026-12-15 on the remote test machine at `caeac935` by `tests/e2e/star-glare.spec.ts` (`--project=chromium`, browser-test bundle, traffic off, 1280x720, SwiftShader), at Lave with the eye on the line from the planet through the sun, beyond the sun, looking straight away from both; `world.sunGlare` is 0 at 1.4 and 1.5 sun radii:

| Eye, in sun radii from the sun's centre | `world.starGlare` | Calls | Triangles |
| --------------------------------------- | ----------------- | ----- | --------- |
| 1.1                                     | 3.0492e-3         | 6     | 3242      |
| 1.2                                     | 1.5783e-3         | 6     | 3242      |
| 1.3                                     | 5.8739e-4         | 6     | 3242      |
| 1.4                                     | 7.6469e-5         | 6     | 3242      |
| 1.5                                     | 0                 | 5     | 3241      |
| 3                                       | 0                 | 3     | 1         |

Between 1.4 and 1.5 sun radii the frame loses exactly one call and one triangle, the star glare's. The spec first shows that no other body changes its culling between the two poses; the sun's mesh is drawn at both, because both eyes lie inside its bounding sphere, and is culled at 3, which takes away its 2 calls and 3240 triangles. Inside the glare altitude the overlay also costs one full-screen blended pass.

### Close-range sun shimmer cost (Phase 28, D-03)

Plan 28-06 compared two shimmers of the sun's corona, Oolite's and a candidate of a few slow waves, behind the test-only flag `shimmer`. The owner kept Oolite's shimmer on 2026-12-15 and plan 28-07 removed the candidate and the flag; the numbers below are the comparison that was made. Both wrote the same vertex arrays and drew through the same shader, so only the CPU work of a frame differed. Measured on 2026-12-15 on the remote test machine's NVIDIA GeForce RTX 4060 (`ANGLE (Microsoft Corporation, D3D12 (NVIDIA GeForce RTX 4060), OpenGL 4.6)`), in Chromium 159.0.8154.6 headed under Xvfb, viewport 1920x1080 at `devicePixelRatio` 1, unpaced (`--disable-gpu-vsync --disable-frame-rate-limit`), with the sampler of "Scenarios and sampler" below, 30 s per row. The page was the browser-test bundle (`npm run build:e2e`) of `fe20300d`, traffic off, served from the development machine over the LAN; both variants came from the same build. The flight-start seam put the ship at the two poses. All four rows were read twice.

| Reading | Scene                                  | Shimmer   | Count  | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | Share above 16.7 ms | Share above 33.3 ms | Calls | Triangles |
| ------- | -------------------------------------- | --------- | ------ | -------- | -------- | -------- | -------- | ------------------- | ------------------- | ----- | --------- |
| 1       | Lave, 2 sun radii, 25 degrees off axis | Oolite's  | 19 272 | 1.40     | 4.80     | 8.70     | 23.00    | 0.12 %              | 0.00 %              | 6     | 3 242     |
| 1       | Lave, 2 sun radii, 25 degrees off axis | candidate | 19 242 | 1.40     | 5.10     | 8.70     | 22.10    | 0.08 %              | 0.00 %              | 6     | 3 242     |
| 1       | Oresri, 1.5 sun radii, side-on         | Oolite's  | 19 398 | 1.40     | 4.50     | 8.50     | 22.00    | 0.12 %              | 0.00 %              | 7     | 3 243     |
| 1       | Oresri, 1.5 sun radii, side-on         | candidate | 19 517 | 1.40     | 4.60     | 8.50     | 26.40    | 0.11 %              | 0.00 %              | 7     | 3 243     |
| 2       | Lave, 2 sun radii, 25 degrees off axis | Oolite's  | 19 499 | 1.40     | 4.70     | 8.50     | 20.60    | 0.11 %              | 0.00 %              | 6     | 3 242     |
| 2       | Lave, 2 sun radii, 25 degrees off axis | candidate | 19 372 | 1.40     | 4.60     | 8.70     | 22.30    | 0.12 %              | 0.00 %              | 6     | 3 242     |
| 2       | Oresri, 1.5 sun radii, side-on         | Oolite's  | 19 730 | 1.40     | 4.40     | 8.30     | 21.50    | 0.11 %              | 0.00 %              | 7     | 3 243     |
| 2       | Oresri, 1.5 sun radii, side-on         | candidate | 19 163 | 1.40     | 4.70     | 8.70     | 23.80    | 0.10 %              | 0.00 %              | 7     | 3 243     |

**Equal cost: yes.** The criterion was fixed before measuring: the candidate's unpaced p95 lies within the larger of 0.2 ms and 10 % of the p95 with Oolite's shimmer, on the same row.

| Reading | Scene                                  | Candidate minus Oolite's, p95 (ms) | Allowed (ms) | Equal in cost |
| ------- | -------------------------------------- | ---------------------------------- | ------------ | ------------- |
| 1       | Lave, 2 sun radii, 25 degrees off axis | +0.30                              | 0.48         | yes           |
| 1       | Oresri, 1.5 sun radii, side-on         | +0.10                              | 0.45         | yes           |
| 2       | Lave, 2 sun radii, 25 degrees off axis | -0.10                              | 0.47         | yes           |
| 2       | Oresri, 1.5 sun radii, side-on         | +0.30                              | 0.44         | yes           |

**Budgets: met by both.** Every row keeps p95 at most 16.7 ms (the condition of Phase 21's D-05), at most 80 draw calls and at most 250 000 triangles. The seventh call at Oresri is the star glare's.

**CPU part alone.** One frame's `step` plus `writeCoronaArrays` in Node, in the test container on the same machine, 10 000 frames at 60 per second after 2 000 to warm up, two readings:

| Scene                 | Shimmer   | p50 (µs)   | p95 (µs)   | Of it `step`, p50 (µs) |
| --------------------- | --------- | ---------- | ---------- | ---------------------- |
| Lave, 2 sun radii     | Oolite's  | 14.4, 14.5 | 17.0, 17.4 | 0.1, 0.1               |
| Lave, 2 sun radii     | candidate | 16.9, 19.1 | 18.9, 21.3 | 3.0, 5.3               |
| Oresri, 1.5 sun radii | Oolite's  | 15.2, 15.2 | 18.2, 17.9 | 0.1, 0.1               |
| Oresri, 1.5 sun radii | candidate | 18.9, 19.1 | 20.9, 21.0 | 5.2, 5.2               |

The candidate evaluates its waves on every frame, 2.5 to 4.6 µs more per frame at the median, which the frame times above cannot show.

For context only: the unpaced baseline of "GPU frame time (D-06, one-off)" above (p50 1.40 ms, p95 1.70 ms) was read at `f8ea61cb`, before the sun's port, on the production preview served on the same machine and in another scene. It is not comparable with these rows.

### Phase gate (Phase 22.3)

Measured on 2026-11-30 on the remote test machine by plan 22.3-13, in one session, back to back: `budget.spec.ts`, `traffic.spec.ts`, `npc-flight.spec.ts`, `combat.spec.ts`, `anarchy.spec.ts`, `population-anarchy.spec.ts` and `stations.spec.ts` (`--project=chromium`, browser-test bundle, SwiftShader counts, JSON report) at the phase's base `05ff6601` (before any commit of the phase) and at the gated head `23922710`. Both runs passed 16 of 16. The eight scenes of the "Sun glare (Phase 22.3)" table read the same counts as there. Every other scene is its base count plus one call and one triangle, the output pass of plan 22.3-15; no scene of these specs had the station's flasher batch in view or any sun glare.

| Scene (annotation)                                         | Calls base | Calls head | Triangles base | Triangles head | Calls 25-17 |
| ---------------------------------------------------------- | ---------- | ---------- | -------------- | -------------- | ----------- |
| Traffic on, models held (`traffic-calls-models-held`)      | 9          | 10         | 39192          | 39193          | not re-run  |
| Traffic on, models loaded (`traffic-calls-models-loaded`)  | 22         | 23         | 63847          | 63848          | not re-run  |
| NPC flight, flyers loaded (`npc-flight-calls`)             | 23         | 24         | n/a            | n/a            | not re-run  |
| Combat, before the kill (`combat-before-kill`)             | 24         | 25         | 66368          | 66369          | not re-run  |
| Combat, after the kill (`combat-after-kill`)               | 26         | 27         | 66331          | 66332          | not re-run  |
| Full anarchy, worst case (`anarchy-worst-case`)            | 39         | 40         | 92686          | 92687          | 40          |
| Full anarchy, after the kill (`anarchy-after-kill`)        | 41         | 42         | 93174          | 93175          | 42          |
| Qudira, before the kill (`population-anarchy-before-kill`) | 32         | 33         | 132468         | 132469         | 33          |
| Qudira, after the kill (`population-anarchy-after-kill`)   | 35         | 36         | 132976         | 132977         | 36          |
| Leesti police fight, lamps lit (`police-flashers`)         | n/a        | n/a        | n/a            | n/a            | 26          |

The largest measured count is 42 calls (the full anarchy after its kill), 38 under the 80-call budget, and the largest triangle count 132 977 (Qudira after its kill), 53 % of the 250 000 budget. The combat rows at the base are already above the Phase 16 after-a-kill row of "Container measurements" (21 calls, 51 423 triangles, 2026-11-17): that difference predates this phase, which added only the output pass to them.

**Police lights (plan 25-17).** Measured on 2026-12-09 on the remote test machine at `f322a9e5` (browser-test bundle, SwiftShader counts), in one session with `police-flashers.spec.ts`, `anarchy.spec.ts`, `population-anarchy.spec.ts` and `probe-shape.spec.ts`: the column "Calls 25-17" holds the scenes that run re-read; the rows marked "not re-run" were not part of it. The anarchy specs fly no police with lamps lit, so their counts are the 22.3 head's. The police row is the fight of `tests/e2e/police-flashers.spec.ts`: Leesti (`g0-s55`) at epoch 0, a fugitive (status 64) at rest 4 km from the first police Viper of the populated world, under `?test=1&clock=manual&traffic=1&ai=1`; after 240 ticks the probe reported 24 lights (three Vipers), and the settled frame, with all 13 realised hull keys loaded, drew 26 calls and 69 602 triangles. Every lit ship's lights are one instanced mesh, so the lights add one call however many police ships are lit; 26 is 54 under the 80-call budget.

**Police lights on the GPU (Phase 25 check).** Measured on 2026-12-10 on the remote test machine's NVIDIA GeForce RTX 4060 (renderer `ANGLE (Microsoft Corporation, D3D12 (NVIDIA GeForce RTX 4060), OpenGL 4.6)`, read from the game page), Chromium 159 headed under Xvfb in the `wegolite-pw-mcp` container, viewport 1920x1080 at `devicePixelRatio` 1, against the dev server of `7c1c8c3b` with `?test=1&traffic=1&ai=1` on the real clock. The scene is the one of `police-flashers.spec.ts`, Continued from the same in-flight save: Leesti at epoch 0, the player at rest 4 km from the first police Viper. The sampler is the one of "Scenarios and sampler" below, started as soon as the probe reported lit lights.

| Row (remote RTX 4060, Chromium 159)                  | Count | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | Share above 16.7 ms | Calls (per-second reads) | Lights |
| ---------------------------------------------------- | ----- | -------- | -------- | -------- | -------- | ------------------- | ------------------------ | ------ |
| Fugitive, lamps lit, 60 Hz paced, 30 s, run 1        | 1 792 | 16.70    | 16.70    | 16.80    | 66.60    | 42.35 %             | 23 to 27                 | 24     |
| Fugitive, lamps lit, 60 Hz paced, 30 s, run 2        | 1 794 | 16.70    | 16.80    | 16.80    | 33.40    | 41.64 %             | 23 to 27                 | 24     |
| Fugitive, lamps lit, unpaced, 15 s in flight         | 6 425 | 2.10     | 3.50     | 7.10     | 124.50   | 0.016 %             | 26 to 27                 | 24     |
| Clean commander, same place, unpaced, 15 s in flight | 6 831 | 2.00     | 3.00     | 6.60     | 10.20    | 0 %                 | 25 to 26                 | 0      |

The police kill the resting fugitive about 20 s into a 30 s window, so the paced rows include about 10 s of the death view (`mode` "dead", 23 calls, lights still lit). The unpaced rows count only frames in flight and were launched with `--disable-gpu-vsync --disable-frame-rate-limit`, as in the Phase 21 reading above. As there, the paced rows read the 60 Hz frame interval and cannot discriminate (run 2's p95 of 16.80 ms is that interval on Chromium's 0.1 ms timer, the same as the Chrome rows of "Results"). The unpaced rows show the cost: the lit police scene's p95 is 3.5 ms against 3.0 ms for the same place with no lamps lit, far inside 16.7 ms. The one 124.5 ms frame of the fugitive row is a single stall, outside p99. These readings are not QUAL-01 evidence (D-06).

### Collision stage at the entity cap (informational)

One call of the collision stage (`resolveCollisions`, `src/sim/combat/collide.ts`, plan 18-18) over the scene of `tests/sim/combat/collision-cost.test.ts`: 256 live ships and pods at fixed-seed positions in a 3 km cube around the Lave nav buoy, plus the player and both buoys (259 colliders). This is a wall-time measurement for information only and not a gate. The gate is the deterministic counter test, which pins the stage's `CollisionStats` for this scene.

| Scene                                         | Swept pairs | Narrow tests | Contacts | Median per call | 90th percentile | Recorded   |
| --------------------------------------------- | ----------- | ------------ | -------- | --------------- | --------------- | ---------- |
| 259 colliders, 3 km cube (seed 1894), Node 24 | 1,373       | 5            | 0        | 2.09 to 2.17 ms | 2.29 to 2.38 ms | 2026-11-20 |

The figure is the median over 1,000 calls after 200 warm-up calls, from a scratch script run in the `test` container (two runs). The sorted sweep on x looks at 1,373 of the 33,411 pairs an all-pairs loop would test, and only the 5 pairs whose bounding spheres overlap reach the octree test. Those 5 octree tests cost about 1.34 ms of the call by themselves (about 0.27 ms each); gathering, ranking and the sweep take the rest. Nothing collides in this scene, so no response or record is in the figure. At the fixed 1/120 s step the stage would take about a quarter of a tick at this load; a populated system holds far fewer than 256 entities.

### Phase 23 early AI cost (A5)

The early warning for assumption A5 (Phase 23 D-19): the wall time of one fixed simulation step (`stepSim`) in a Node twin of a populated session with the priority AI on, recorded on 2026-12-02. It is a measurement, not a gate. Run it with `docker compose run --rm test npx vitest run --config vitest.measure.config.ts` (`tests/measure/ai-cost.measure.ts`), which no gate picks up.

The world is the Node twin of a `?test=1&ai=1` session (`tests/helpers/ai-world.ts`) in the busiest populated world scanned for plan 23-30: galaxy-0 system 166 at lifecycle epoch 2, 134 ships, the census peak of `22-12-SUMMARY.md`. Of these, 81 traders and escorts fly the priority AI. The pirates, hunters and police stay inert, as in Phase 23. The player launches, parks beside the station and idles. The AI ships fly for ten simulated minutes (72 000 steps) after the parking manoeuvre, which serves as the warm-up. No fight is staged. Four parts of each step are timed inside it through module wrappers in the measurement file:

- think: every AI module's `think` and `onEvent`, the event drains included;
- steer: `steerShip`, the native steering of every flown ship;
- proximity: `runProximityPass`, the all-pairs proximity alert pass;
- fire drain: `resolveShots`, the fire queue, hits and kills, with the AI handlers it delivers (so those count in think too).

"Rest" is the step less the four parts: the player's flight and combat step, the ship field, drift and debris, the departures, sanitising and the commit.

| Part       | Mean ms per step | p99 ms per step |
| ---------- | ---------------- | --------------- |
| Whole step | 0.938            | 1.610           |
| Think      | 0.005            | 0.122           |
| Steer      | 0.075            | 0.242           |
| Proximity  | 0.245            | 0.511           |
| Fire drain | 0.102            | 0.233           |
| Rest       | 0.509            | 0.987           |

The run started with 81 priority AIs and ended with 79 (two left by the stand-in's exits). The peak was 134 live entities. Machine: the remote test machine, a 13th Gen Intel Core i5-13400F with 16 threads, Node v24.22.2 in the `test` container, commit `9b98cac3`. A local run of the same commit on the development host measured a whole step at 2.149 ms mean and 3.024 ms p99.

At 120 steps per second the mean step takes about 11 % of the simulation's real-time budget. At the 60 Hz frame rate, a 16.7 ms frame runs two steps, which leaves about 15 ms for the rest of the frame at the mean and about 13 ms at the p99. A5 is not at risk at this load. The all-pairs proximity pass is the largest of the four timed parts. Its cost grows with the square of the ship count, so it is the part to watch when Phase 23.1 raises the counts. The thinks are rare (each tree reconsiders every 5 to 60 seconds), so their mean is small and their p99 is a single think's spike. The fight cost and the D-05 entity-cap soak are Phase 23.1's: they need the pirate trees, which fire, and are measured there.

### Phase 23.1 populated soak with fights (D-05, D-09, A5)

The AI-on populated soak of plan 23.1-18, recorded on 2026-12-06 on the remote test machine (13th Gen Intel Core i5-13400F, the `test` container, commit `6d429e2c`). It is a measurement, not a gate: `docker compose run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts` (`tests/measure/soak.measure.ts`, whose header fixes the world, the run modes, the raise rule and the budget before the first run). The world is the Node twin of a `?test=1&ai=1` session in galaxy-0 system 166 at lifecycle epoch 2 (the census peak, an anarchy) with the fire stand-in: every priority ship carries the `fire` param, so the pirate trees attack and fire. Each run flies 60 simulated minutes (432 000 steps). `stepSim` is timed through a module wrapper, so the soak's own bookkeeping is outside the reading.

Two reading runs put the player at rest at a far point before the first step, 102.4 km (four scanner ranges) off the plane of the witchpoint, the planet and the sun. No ship ever targeted the player and no shot reached it, so the readings are unbiased. A listener run parks the player, places it 8 km from the lowest-id pirate leader and restores its energy and shields before every step; its peak and cost are recorded but not judged, because the undying listener holds a pirate pack.

| Run       | Steps   | Peak live entities | Mean `stepSim` ms  | p99 `stepSim` ms   | Ships destroyed | Final hash |
| --------- | ------- | ------------------ | ------------------ | ------------------ | --------------- | ---------- |
| Reading 1 | 432 000 | 149                | 1.268              | 1.834              | 13              | `1eb91292` |
| Reading 2 | 432 000 | 149                | 1.296              | 1.861              | 13              | `1eb91292` |
| Listener  | 433 890 | 150 (not judged)   | 1.366 (not judged) | 2.030 (not judged) | 13              | `5bd5407c` |

- **D-05 entity cap.** The peak, 149 live entities of 256, is below the raise rule's 200 (`RAISE_PEAK_ENTITIES`), so the soak gives 23.1-19 no reason to measure at 512. Plan 23.1-19 applied the rule to these readings and kept the cap at 256 (PROJECT.md Key Decisions row "Entity cap after the AI fight soak (Phase 23.1, D-05, plan 23.1-19)"): with the most populated anarchy fighting for an hour, the store peaked 51 entities below the rule and 107 below the cap, so `MAX_ENTITIES` and every bound tied to it stay as they are, and the cost at 512 was never measured.
- **A5 per-tick cost.** The p99 `stepSim` of the reading runs, 1.834 and 1.861 ms, is well inside the 8.3 ms budget (`STEP_P99_BUDGET_MS`, two steps within one 16.7 ms frame at 60 Hz). Against the Phase 23 reading above (0.938 ms mean and 1.610 ms p99, 134 entities, no fight), the fights and the larger peak add about a third to the mean.
- **D-09 comms.** The listener received 1 message in the hour (0.017 per simulated minute): the pirate leader's demand (`oolite-comms-makePirateDemand`) when it first targeted the player, then none while the pack attacked it (8 150 hits). The most in any 4.5 s window was 1, far below the flood threshold of more than 10 (the 10-row message area). No flood.
- **Departures and kills.** Each reading run had 36 dockings, 3 witchspace jumps (each with its `shipJumpedOut` event) and 4 planet landings. Its 13 kills were 6 credited laser kills with hostility evidence, 2 ship-to-ship rams credited to the other ship (Oolite's `collideWithShip` credit), 1 kill whose rammer died in the same collision, 4 station-mouth deaths of docking traders on stages 8 and 9 (the kept D-28 divergence, FIDELITY E-343) and no unattributed kill.

- **Correctness.** No AI fault, no dropped AI event, no repair, no non-finite value and no departure without a kill or a retire reason in any run. The wake check flagged one ship in every run: a pirate Mamba that began a planet landing at rest with its nose at the planet, backed away and drifts off with its wake cancelled. A three-model consensus found that chain a line-for-line port of Oolite's own (the squared retreat confidence, `ShipEntity.m:9581-9582`), so the runs stood as passed; the quirk then waited for an owner fidelity question (todo `2026-12-06-landing-ship-nosed-at-planet-backs-away.md`). The owner chose to fix the quirk (2026-12-06, FIDELITY E-273): since quick task 261206-ft3 such a ship keeps turning and lands, and the soak's wake check exempts a ship landing with its wake cancelled, as Oolite cancels it, but requires it to leave through a landed retire or a kill by the end of the run (the second sanctioned header edit, consensus 3:0). The remote rerun on 2026-12-06 had a clean wake check: in each run six ships landed that way, after 659 to 1,267 ticks.

The run took 557, 569 and 604 s of wall time. The 30/60/144 Hz cadence check is not part of the soak; it lives in the short gated fight twin (`tests/sim/ai/scenarios/fight-twin.scenario.test.ts`).

### Phase 25 populated soak with the law

The populated soak of plan 25-15, after the switch-on that gives every populated police ship its police tree and every light bounty hunter the hunter tree from the spawn. Recorded on 2026-12-09 on the remote test machine (13th Gen Intel Core i5-13400F, the `test` container, commit `a3cfb840`), with `tests/measure/soak.measure.ts` unchanged: the same world (galaxy-0 system 166 at lifecycle epoch 2, an anarchy), the same run modes and the same rules as the Phase 23.1 reading above. Two extra runs came from throwaway variants on the remote copy, with only the reading case (`-t 'reading run 1'`): a control with the two new tree arms of `treeOfAiFile` switched off (the world as it was before the switch-on), and the most populated world with a government of 4 or more that the twin can build, Arazaes (`g0-s92`, a corporate state) at epoch 5 with 131 ships (the census's Timabi, `g3-s239`, 132 ships, is in galaxy 3, which the twin does not build).

| Run               | Steps   | Peak live entities | Mean `stepSim` ms  | p99 `stepSim` ms   | Ships destroyed | Class 4 (outside the D-28 shape) | Final hash |
| ----------------- | ------- | ------------------ | ------------------ | ------------------ | --------------- | -------------------------------- | ---------- |
| Reading 1         | 432 000 | 167                | 1.941              | 2.881              | 13              | 8 (1)                            | `af9249c5` |
| Reading 2         | 432 000 | 167                | 1.887              | 2.707              | 13              | 8 (1)                            | `af9249c5` |
| Listener          | 433 890 | 164 (not judged)   | 1.859 (not judged) | 2.852 (not judged) | 14              | 6 (1)                            | `db51b3af` |
| Control, arms off | 432 000 | 167                | 1.503              | 2.239              | 13              | 7 (0)                            | `80d07674` |
| Arazaes, epoch 5  | 432 000 | 163                | 2.048              | 3.098              | 29              | 19 (0)                           | `9b785a10` |

- **D-05 entity cap and A5 cost.** Every peak is below the raise rule's 200 and every p99 well inside the 8.3 ms budget. The law adds about 0.4 ms to the mean step and 0.6 ms to the p99 against the control; the peak does not move (167, as at the end of Phase 24).
- **Class 4.** Phase 23.1 had 4 station deaths with no fight, all inside the D-28 shape (docking stage 8 or 9). This reading has 8, the listener 6. One kill in each run is outside the shape, so the soak's frozen check `d28OutsideShape = 0` fails in all three runs: in the readings a sidewinder escort that the station's pre-queue `BACK_OFF` answer (stage -4) sends away from the dock point while it lies on the station's far side, so it flies through the hull (1 092 m to 613 m from the centre in 290 ticks; no police, hunter or launch nearby); in the listener a trader on stage 7. The control passes with 7 class-4 kills, all inside the shape: the new trees change who is where, not the docking stand-in that kills (WORLD-13, placed in v2.5 at the time and deferred again on 2026-12-13). The verdict on these kills is the consensus's (the header's rule for a class-4 kill outside the shape).
- **Arazaes.** 19 class-4 kills, all inside the shape, 5 of them police Vipers the station launched and that docked again. The run fails the wake check: the defence ship 287, launched at tick 196815, holds the launch pause (`wakeTick` 0, `nextThinkTick` at `MAX_AI_TICK`, `launchEndTick` 197191) for 376 ticks, the Phase 23 launch rule, which the check predates. Its first think drops its target, light hunter 189, and asks to dock. The station had queued police against the hunter, which was attacking a trader with bounty 9 (over half the corporate state's threshold of 14), up to its launch cap of 8. Since quick task 261209-ode the soak's wake check exempts a ship in its launch pause and judges it by the ordinary rule from its launch end on (the third sanctioned header edit, consensus 3:0, PROJECT.md Key Decisions "Soak wake check and station launches (quick task 261209-ode)"). The rerun of this reading on 2026-12-09 at `7afc8ab6` had no ship asleep, with 8 defence Vipers exempted for 376 ticks each, all released with a pending wake on their launch-end step (ship 287: launched 196815, released 197191 with wake 197205), and passed with exit 0 and the same final hash `9b785a10` (mean `stepSim` 2.297 ms, p99 3.568 ms, measured right after the remote machine rebooted).
- **Correctness otherwise.** No AI fault, no dropped AI event, no repair, no non-finite value and no departure without a kill or a retire reason in any run. Departures (docked, jumped, landed): readings 37, 4, 9; listener 39, 3, 7; control 36, 4, 6; Arazaes 55, 3, 6.
- **D-09 comms.** The listener heard 1 message in the hour (the pirate demand), with at most 1 in any 4.5 s window. No flood. Measured again on 2026-12-10 at `68076186` after plan 25-19 (G-25-2: no comms held at the start of a world): the listener heard 1 message (the pirate demand at tick 2707), with at most 1 in any 4.5 s window, so still no flood; the run's final hash became `daf6ec0a` with 21 ships destroyed, and its only failure was again the frozen `d28OutsideShape` check (one trader on docking stage 7).

### Phase 26 repopulation soak

The soak of plan 26-13, recorded on 2026-12-11 on the remote test machine (13th Gen Intel Core i5-13400F, the `test` container, inside the remote wrapper's lock, commit `248aa2ac`, exit 0, 11 of 11 cases, 3 787 s). It is a measurement, not a gate: `docker compose run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/repop-soak.measure.ts`. Its rules were frozen before it was written (`tests/measure/repop-soak-rules.ts`). The world is the Node twin with fire, collisions and repopulation on. Each run flies 60 simulated minutes, and every 120 s the harness kills the lowest-id live pirate group leader (30 kills a run, none missed). The judged world is Onisqu (`g0-s219`, an anarchy) at epoch 13. Dizaoner (`g0-s166` at epoch 2, government 2, the system the two soaks above call an anarchy) is the worst-load reading, judged by the peak and cost rules only.

| Reading                                                   | Onisqu 1                | Onisqu 2                | Onisqu listener (not judged) | Dizaoner                |
| --------------------------------------------------------- | ----------------------- | ----------------------- | ---------------------------- | ----------------------- |
| Steps                                                     | 432 000                 | 432 000                 | 433 890                      | 432 000                 |
| Final hash                                                | `20748945`              | `20748945`              | `aaf62ac5`                   | `15c73bec`              |
| Peak live entities (stop at 200)                          | 137                     | 137                     | 138                          | 168                     |
| Ships, pods, plates, wrecks at the peak                   | 105, 22, 10, 0          | 105, 22, 10, 0          | 108, 19, 11, 0               | 128, 38, 2, 0           |
| Tick of the peak                                          | 417 941                 | 417 941                 | 417 701                      | 43 203                  |
| Highest ships, pods, plates, wrecks at any time           | 119, 26, 11, 4          | 119, 26, 11, 4          | 119, 31, 11, 4               | 137, 39, 10, 0          |
| Live at minutes 0, 15, 30, 45, 60                         | 119, 112, 109, 108, 129 | 119, 112, 109, 108, 129 | 119, 110, 101, 122, 131      | 134, 131, 143, 146, 147 |
| Repopulation fires                                        | 180                     | 180                     | 181                          | 180                     |
| Firing gates: created, ceiling-skipped, queue-full, empty | 19, 0, 0, 0             | 19, 0, 0, 0             | 19, 0, 0, 0                  | 27, 8, 0, 0             |
| Not firings: cap-skipped, cut                             | 5, 12                   | 5, 12                   | 5, 12                        | 1, 23                   |
| Ceiling-skipped share of firing gates (stop above 50 %)   | 0 %                     | 0 %                     | 0 %                          | 22.9 % (not judged)     |
| Starvation window (stop above 120 s)                      | 0 s                     | 0 s                     | 0 s                          | 360.1 s (not judged)    |
| Longest time with no arrival                              | 503.6 s                 | 503.6 s                 | 503.6 s                      | 360.1 s                 |
| Queued traffic and patrols, peak                          | 6                       | 6                       | 6                            | 7                       |
| `stepSim` mean, p99, max, ms (stop above p99 8.3)         | 1.897, 2.553, 8.996     | 1.965, 2.661, 8.953     | 2.043, 3.308, 9.150          | 2.470, 3.287, 9.817     |
| On fire ticks alone                                       | 2.011, 3.413, 3.825     | 2.069, 3.407, 3.432     | 2.143, 3.465, 3.597          | 2.659, 4.075, 4.637     |
| Wrecks drawn, suppressed by the 0.5 gate                  | 47, 1                   | 47, 1                   | 49, 6                        | 57, 57                  |
| World groups, peak (bound 256)                            | 26                      | 26                      | 26                           | 28                      |
| Docked, jumped, landed                                    | 10, 15, 4               | 10, 15, 4               | 10, 15, 3                    | 40, 20, 2               |
| Natural kills, classes 1a, 1b, 4 (2, 3 and 5 are 0)       | 9, 4, 4                 | 9, 4, 4                 | 9, 3, 4                      | 5, 2, 9                 |

- **Gates, Onisqu, the same in all three runs.** Created: 6 freighters arriving, 5 freighters launched, 4 independent pirates, and 1 each of arriving courier, arriving smuggler, light pack and medium pack. Cap-skipped: 5 independent pirates. Cut: 5 medium and 4 heavy hunters, 2 shuttles, 1 assassin.
- **Gates, Dizaoner.** Created: 10 freighters arriving, 5 freighters launched, 7 independent pirates, 2 arriving couriers, and 1 each of arriving smuggler, light pack and light hunter. Ceiling-skipped: 2 freighters arriving, 2 freighters launched, 2 independent pirates, 1 courier, 1 light pack. Cap-skipped: 1 independent pirate. Cut: 15 assassins, and 2 each of medium hunter, outbound heavy hunter, returning heavy hunter and shuttle.
- **What refused them.** A `ceiling-skipped` outcome also covers the world's own bounds on groups and ids, but the groups never passed 28 of 256 and the ids ended near 420, so all 8 were the entity ceiling.
- **Onisqu did not test the ceiling.** It stayed below 152 throughout, so its 0 refusals say the limit was not reached, not how the system behaves at it. Its 503.6 s without an arrival had no refusal in it.
- **Dizaoner did.** From the first refusal to the next arrival took up to 240.1 s, and the 360.1 s without an arrival held refusals. At the refusals it held on average 120 ships, 29 pods and 4 plates. Over the hour it went from 134 ships to 100 ships, 37 pods and 10 plates (147 in all). Part of the fall in ships is the injector, docking and jumps. A longer stay was not measured.
- **Wrecks.** None appeared in Dizaoner: it starts above the 128 entities of the 0.5 gate. That predates the repopulation (todo `2026-12-11-wrecks-never-spawn-in-busy-systems.md`).
- **Correctness.** No AI fault, dropped event, repair, non-finite value, sleeping ship or unaccounted departure, and no ship targeted the player in the Onisqu or Dizaoner readings. Every class-4 kill is inside the D-28 shape.
- **Class 1b.** All are ship-to-ship rams, as `collideWithShip` credits them: the log shows that no credited killer had fired in its run, and a ship's only other damage to a ship is a collision.

**GPU frame sample.** Taken on 2026-12-11 from 18:08 to 18:10 UTC with the remote lock held, on the NVIDIA GeForce RTX 4060 (ANGLE D3D12), Chromium headed under Xvfb, 1920x1080 at `devicePixelRatio` 1, standard quality, against the dev server of `cbcb9226` with `?test=1&traffic=1&ai=1&repop=1` on the running clock: Onisqu at epoch 13, Continued from a save at rest at (2 000 000, 0, 0). Two sessions ran side by side, and each was paused while the other was sampled. In 1 800 s the live count reached 135 at most (88.8 % of 152), not the 90 % (137) the plan asked for. For the sample the player was moved to the ships and Vipers were spawned to attack it (two, and two more at each of nine moves), so part of the rise from 129 to 152 live during the 30 s is those test ships. The player's shields were hit only in the first seconds, because each move left the attackers behind; after that the fight is ships and fire nearby.

| Reading, 30 s                              | Frames | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | Draw calls |
| ------------------------------------------ | ------ | -------- | -------- | -------- | -------- | ---------- |
| Fight, 60 Hz paced                         | 1 806  | 16.7     | **16.8** | 16.8     | 16.8     | 27 to 38   |
| Fight, unpaced (vsync and frame limit off) | 12 759 | 2.3      | **3.3**  | 6.9      | 20.6     | 27 to 38   |
| Control: title screen, 60 Hz paced         | 1 801  | 16.7     | 16.7     | 16.8     | 16.8     | -          |

Taken literally, the paced p95 of 16.8 ms is over the rule's 16.7 ms. The evidence is that it is the 60 Hz interval on Chromium's 0.1 ms timer and not cost: no frame was longer than 16.8 ms, 1 806 frames came in 30 s, the empty title screen reads 16.7 and 16.8 ms, and unpaced the same fight reads 3.3 ms. "Police lights on the GPU" above was read the same way. An earlier sample (16:31 to 16:34 UTC, 131 live, no fight in its paced window) gave the same 16.8 and 3.3 ms.

**Outcome: 152 stays, by the owner's decision (2026-12-11).** On the CPU soak no stop rule fired. The frame rule, read literally, is over by 0.1 ms, as above. Dizaoner's refusals went to the owner although the rules do not judge them there, because they are what D-01 asked to be told about: debris holding arrivals back for minutes. The owner kept 152. The accepted cost is that in a busy system pods and plates push ships out over a long session of kills, until the player scoops them or leaves.

### Missiles in flight (Phase 35)

Draw calls and triangles of `anarchy.spec.ts` (plan 35-15) in the browser-test bundle on the remote test machine, at the Standard quality. The last two readings look at the ring from its other side, 2,500 m beyond its centre, with two standard and two hardened missiles in flight, 60 ticks after their launch; the last one also has a detonation and a break-up 500 m ahead. `missileCounts()` proves both scenes before the counters are read: four live missiles, two drawn hulls of each type, and in the last one a live burst of each look.

| Reading                                           | Draw calls | Triangles |
| ------------------------------------------------- | ---------- | --------- |
| Full anarchy                                      | 42         | 94 551    |
| After the kill, with debris and explosion         | 45         | 95 245    |
| The same with ten cargo pods                      | 45         | 96 805    |
| Full anarchy, four missiles in flight             | 44         | 59 143    |
| Full anarchy, four missiles in flight, both looks | 45         | 59 239    |

All five are within `DRAW_CALL_BUDGET` 80 and `TRIANGLE_BUDGET` 250 000. A hull of one type is one call however many fly (190 triangles for a standard missile, 358 for a hardened one), and all bursts of both looks are one more. The readings with missiles have fewer triangles mostly because the planet (36 480 triangles in one call) is behind the camera there. The pod scene with the two missile hulls and the bursts added, all in one view, would be 48 calls.

#### Frame time of a salvo

Draw calls say nothing about the cost of transparent sprites that fill the view, so plan 35-23 measures the frame time on the test machine's GPU (D-08): Chromium headed, 1920x1080 at `devicePixelRatio` 1, vsync and frame limit off, percentiles by the nearest rank as in "Scenarios and sampler" below. The two criteria were committed before the first measurement:

- **A salvo.** Over 30 s in which a group of four detonations starts every 3 s about 150 m in front of the camera, the unpaced p95 is at or below 16.7 ms. The reading counts only if `missileCounts()` shows four live detonations in at least five groups.
- **The first burst.** The longest frame of the first burst of a fresh session, read alone, is at or below 50 ms.

Both criteria hold. Measured on 2026-12-25 on the renderer `ANGLE (Microsoft Corporation, D3D12 (NVIDIA GeForce RTX 4060), OpenGL 4.6)` in Chromium 159.0.8154.6, headed under Xvfb, against the browser-test bundle of `6b666c55`, served on the same machine, with `?test=1&traffic=1` on the real clock. The player is parked at Lave with the planet filling half of the view and the 31 ships of the anarchy ring 2,500 m ahead (41 draw calls). The bursts are staged with `stageTestBursts`, a group 40 m to the side of and 25 m above and below the nose; the control is a real missile, sent from one ring ship to another with `launchTestMissile`. All rows come from one session, and every interval is in `.planning/phases/35-missile-flight-and-blast/round/salvo-frames.txt`.

| Row                                               | Count | p50 (ms) | p95 (ms) | p99 (ms) | Longest frame (ms) | Groups with four |
| ------------------------------------------------- | ----- | -------- | -------- | -------- | ------------------ | ---------------- |
| Warm-up: the 3 s after the textures are asked for | 1083  | 2.50     | 4.10     | 7.70     | 107.20             | -                |
| First detonation of a session, alone              | 931   | 2.30     | 4.10     | 7.00     | 7.70               | -                |
| The same scene without a burst, unpaced, 30 s     | 11525 | 2.40     | 4.00     | 7.40     | 8.90               | -                |
| Four detonations together, unpaced, 30 s          | 11560 | 2.30     | 4.00     | 7.20     | 11.10              | 10               |
| Control: one real missile, its detonation         | 879   | 2.40     | 4.20     | 7.00     | 7.50               | -                |

- **The salvo costs nothing that this reading can show.** Its p95 equals that of the empty scene. The interval between frames is set by the slower of processor and GPU, and the bursts leave it unchanged, so the GPU does not set it here: the row proves that the explosion fits, not what it costs. The method does see overdraw: in a check outside the record, eight detonations 45 m away raised the median to 6.8 ms between 0.25 and 0.5 s after their start, against 2.4 ms without them.
- **The first burst needed a fix.** At `c5fdf77e` the first burst of a session made one frame of 108.40 ms, and 89.70 ms for a group of four in another session: three.js compiles the shader and uploads the textures at the first draw. Since `6b666c55` the burst layer draws one sprite of size zero in the frame after its textures arrive. The long frame has moved, not gone: it is the 107.20 ms of the warm-up row, and it falls right after the first launch, while the missile flies.

## Load size

The first-load test in `tests/e2e/budget.spec.ts` records the same-origin response body bytes of every request from a cold start (a fresh browser context, no cache) to the first in-flight frame.

| Measure                                                                         | Value                      |
| ------------------------------------------------------------------------------- | -------------------------- |
| Cold-start transfer to the first in-flight frame                                | 8 835 212 bytes (8.43 MiB) |
| Cold-start transfer to the first in-flight frame, traffic on (production build) | 8 839 791 bytes (8.43 MiB) |
| Cold-start transfer, traffic off, browser-test bundle (2026-11-17, Phase 16)    | 8 866 124 bytes (8.46 MiB) |
| Cold-start transfer, traffic on, browser-test bundle (2026-11-17, Phase 16)     | 8 878 213 bytes (8.47 MiB) |
| Regression ceiling (`FIRST_LOAD_BYTES_CEILING`)                                 | 9 437 184 bytes (9 MiB)    |
| Entry chunk `dist/assets/index-*.js`, raw                                       | 1 615 497 bytes            |
| Entry chunk, gzip at level 9                                                    | 319 971 bytes              |
| Static hull chunk `dist/assets/ships-static-hulls-*.js`, raw (traffic on only)  | 205 628 bytes              |
| Static hull chunk, gzip at level 9                                              | 8 529 bytes                |
| STACK.md target for initial JavaScript                                          | 250 KB gzip                |

The transfer was measured on 2026-11-14 after Phase 10 added the navigation buoy entry with its mass to `ships-client.json` (15 244 to 19 518 bytes on disk); it was 8 834 862 bytes before that, measured the same day after Phase 9 added nine NPC ship models and their 43 texture files under `public/` (about 12 MB), none of which is requested on a cold start (asserted by the same test, which also logs every request path); it was 8 814 224 bytes on 2026-11-11. The entry chunk was measured on 2026-11-10. The transfer was 7 490 424 bytes on 2026-11-10; quick task 261111-g5n added the navigation buoy model and its six texture files (1 322 175 bytes on disk). It was 20 996 848 bytes (20.03 MiB) on 2026-11-08. Two quick tasks account for the difference: 261109-s8k trimmed the client ship catalogue from 706 617 to 15 196 bytes, and 261110-b7w re-encoded the sixteen ship and station textures from PNG (19 727 075 bytes) to WebP (6 251 016 bytes). The preview server does not compress responses, so these are uncompressed body sizes.

Since Phase 12 a production session has NPC traffic on and populates 12 inert ships at launch, but their models and textures (nine GLBs, 820 068 bytes; 43 textures, 11 528 725 bytes) are requested only after the first in-flight frame has been presented (plan 12-11; Key Decisions row "Defer NPC model requests until the first in-flight frame", owner decision 2026-11-14, option A), so the cold start adds only the NPC catalogue chunk and the Phase 12 code. `tests/e2e/budget.spec.ts` measures the cold start with traffic off (the browser-test bundle's default) and `tests/e2e/traffic.spec.ts` measures it with traffic on, in the browser-test bundle on every run and in the production bundle once. Both enforce the unchanged 9 437 184-byte ceiling, and raising it (option B) is revisited only on measured evidence. On 2026-11-14 the traffic-on transfer was 8 839 791 bytes in the browser-test bundle and 8 839 791 bytes in the production bundle (the two bundles differ only in the traffic default, which `?test=1&traffic=1` overrides), 4 579 bytes above the traffic-off figure; the same run requested 6 of the 9 GLBs and 26 of the 43 textures after the first in-flight frame (the models of the ship types present in that world), none before it, and every one finished within 600 loop frames.

On 2026-11-17 (Phase 16, plan 16-09, remote run at `178bdf5`) the traffic-on cold start was 8 878 213 bytes and the traffic-off one 8 866 124 bytes, both under the unchanged ceiling. With traffic on the boot now also fetches the debris catalogue chunk (`ships-debris-*.js`, 512 bytes on the wire) and the explosion catalogue chunk (`explosions-*.js`, 352 bytes); with traffic off neither is fetched. No debris model (seven GLBs), none of the six textures they reference and neither particle texture (`oolite-particle-cloud2.png`, `oolite-particle-flash.png`) is requested before the first in-flight frame, traffic off or on (`budget.spec.ts`, `traffic.spec.ts`); the combat spec shows them requested only after a kill.

On 2026-11-19 (Phase 18, plan 18-13, remote production build `npm run build` at `057be4c`) the boot with traffic on also fetches the static hull chunk (`ships-static-hulls-*.js`: the Coriolis station, buoy, barrel and alloy octrees with their subentities, DATA-15), 205 628 bytes raw and 8 529 bytes at gzip level 9; the preview server sends it uncompressed, so it adds about 205 KB to the traffic-on cold start (estimated 9 083 841 bytes against the 2026-11-17 figure, still under the ceiling; the same-day remote `traffic.spec.ts` run, which enforces the ceiling with traffic on, passed). A traffic-off session never fetches it. `budget.spec.ts` does not cover this chunk: its hull-chunk assertion names `ships-hulls-*.js` only, and Phase 18 edits no existing browser spec except the one D-06 sanctions. The traffic-off guard for the static chunk is therefore the unit boot-path scan in `tests/content/ships-static-hulls.test.ts` (one traffic-gated call from the session start-up, no importer under `src/sim`).

On 2026-11-26 (Phase 21, plan 21-08, remote run at `f88b64ce`, browser-test bundle) the 29-record roster measured a traffic-off cold start of 8 899 305 bytes (537 879 bytes below the ceiling) and a traffic-on one of 8 930 637 bytes (506 547 bytes below it), against 8 866 124 and 8 878 213 bytes on 2026-11-17. The compiled catalogue `ships-npc.json` grew from 12 701 to 52 028 bytes and the hull chunk `ships-hulls.json` from 89 673 to 162 546 bytes (19 entries for 30 keys through aliases); the traffic-on boot fetches both, which is the whole traffic-on increase. The 29 NPC GLBs total 3 030 300 bytes and the 116 NPC-owned texture files they reference 28 212 055 bytes (six more files are the player's Cobra maps, already part of the first load).

Plan 21-11 (D-07, 2026-11-26, remote run at `c83a3de5`) moves those NPC models off the first-flight path: with traffic on, the session downloads every catalogue GLB and the textures it references in the background, from the first docked frame, two requests at a time (`NPC_PREFETCH_CONCURRENCY`), so the hulls are ready before launch. The prefetch is outside the first-load ceiling. `traffic.spec.ts` asserts that no NPC asset is requested before that trigger (the first-load models and the hull chunk are all requested earlier) and measures the cold start to the first in-flight frame minus the bytes of the NPC asset set, identified by path. With traffic off the prefetch never starts: `budget.spec.ts` still sees no NPC model or texture requested, now also after the first in-flight frame.

| Measure (browser-test bundle, remote run, plan 21-11)                   | Value                                               |
| ----------------------------------------------------------------------- | --------------------------------------------------- |
| Cold start to the first in-flight frame, traffic off                    | 8 899 758 bytes, 537 426 bytes below the ceiling    |
| Cold start to the first in-flight frame, traffic on, without prefetch   | 8 931 090 bytes, 506 094 bytes below the ceiling    |
| Prefetch, GLBs (29)                                                     | 3 030 300 bytes                                     |
| Prefetch, NPC-owned textures (116 files)                                | 28 212 055 bytes                                    |
| Prefetch, total (measured on the wire, 29 GLBs and 157 texture replies) | 31 242 355 bytes (29.8 MiB)                         |
| Prefetch duration, first NPC request to last NPC response               | 13.5 s at concurrency 2 (remote machine, localhost) |

The prefetch total is about 30 MB, as the research expected (flagged assumption, RESEARCH A11). Plan 21-08's shared-geometry list shows how much of it is duplicated variant geometry: the nine families whose GLBs share an identical geometry chunk repeat about 1.11 MB of GLB bytes (anaconda-pirate, boa-mk2-pirate, boa-pirate, two of the three Cobra Mk III variants, cobramk1-alt, mamba-escort, morayMED, python-blackdog and viper-pursuit), 3.6 % of the total; the other 96 % is texture data, which a shared GLB with texture-only variants would not reduce either, because the variants differ in their diffuse maps. The fallbacks, if the owner objects to 30 MB in the background, are a per-system prefetch (only the keys the current system's populator can spawn) and merged variant geometry (plans 21-17 and 21-18 make the geometry shared at draw time but not on the wire); neither is applied. The duration is a localhost figure from the remote test machine and says nothing about a player's connection.

Plan 21-17 (D-05 fix 1, 2026-11-26, remote run at `90c5f209`, browser-test bundle) merges the primitives of each NPC hull into one primitive with one material at build time, through a per-hull texture atlas with the authored per-material values baked in (`tools/oolite-ingest/convert/atlas.ts`). The 22 multi-primitive hulls merged and none was refused by a validity condition; the 7 single-primitive hulls are unchanged. The first-load models (the player's Cobra, the Coriolis, the buoy) are byte-identical, so the cold start moved by 2 106 bytes only (the remote run measures it again with every change since plan 21-11 in the build). The prefetch grew by 1.80 MB because the Cobra variants no longer reuse the six maps the player's Cobra already loads: their atlases are NPC-owned files of their own.

| Measure (browser-test bundle, remote run, plan 21-17)                    | Value                                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------- |
| Cold start to the first in-flight frame, traffic off                     | 8 901 864 bytes, 535 320 bytes below the ceiling     |
| Cold start to the first in-flight frame, traffic on, without prefetch    | 8 933 196 bytes, 503 988 bytes below the ceiling     |
| Prefetch, GLBs (29)                                                      | 3 002 444 bytes (3 030 300 before)                   |
| Prefetch, NPC-owned textures (91 files, 65 of them atlas images)         | 30 043 947 bytes (28 212 055 in 116 files before)    |
| Prefetch, total (measured on the wire, 29 GLBs and 127 texture replies)  | 33 046 391 bytes (31.5 MiB), 12.4 s at concurrency 2 |
| Texture memory, summed over the 29 records (w x h x 4 x 4/3 per texture) | 1 023.2 MiB (601.0 MiB before)                       |
| Texture memory, each texture file counted once                           | 712.2 MiB (458.2 MiB before)                         |

The texture memory grew because an atlas is square and holds the largest map of the hull next to the smaller maps of its subentities, and because every slot has the hull's layout: the roughness atlas holds two or three constants and the specular, normal and emissive atlases hold neutral fill beside the maps of the primitives that lack them. A hull of a 1 024-texel map and a 256-texel subentity map needs a 1 280-texel atlas per slot (the layout is a multiple of the smallest region, not a power of two), the Anaconda and the Pythons, whose subentity maps are 512 texels, need 1 536 (the largest atlas), and the Vipers 1 024. The file bytes barely moved because the neutral fill compresses to almost nothing. Plan 21-19 reads this figure with its GPU measurement; two reductions are open and neither is applied here, because each changes what the atlas holds: a roughness map of one texel per region read with nearest filtering, and a layout per slot.

The atlas gutter (code review TOOLS-WR-01, 2026-11-26, remote run at `8e21fef8`, browser-test bundle) supersedes the plan 21-17 layout above. Without a gutter, a fetch at mip level 1 or above read across a region's edge: into the neutral fill (white diffuse, fully rough), or, through the GLB's default REPEAT wrap, into another region. Oolite samples ship maps with CLAMP_TO_EDGE. Every region now keeps a 32-texel gutter holding its own edge mirrored, on a 32-texel grid, so the atlas samples exactly like the separate clamped maps up to mip level 5: a hull map out to about 2 to 8 km at Oolite's 57.2 degree field of view across 1 920 pixels, where the ship is about 15 to 50 pixels long. The free atlas area holds the nearest region's outermost gutter texel instead of a neutral fill. The layouts grew by two gutters per region: 1 536 to 1 664 texels per side (the Anaconda and the Pythons), 1 280 to 1 408 (Boa, Boa Mk II, Asp, Cobra Mk III, Ferdelance, Gecko, Moray), 1 152 to 1 280 (Mamba) and 1 024 to 1 152 (the Vipers). The GLB bytes are unchanged (only the UVs moved), and the draw calls and triangles are unchanged.

| Measure (browser-test bundle, remote run, TOOLS-WR-01 gutter)            | Value                                                     |
| ------------------------------------------------------------------------ | --------------------------------------------------------- |
| Full anarchy, worst case / after a kill                                  | 39 calls, 77 934 triangles / 42 calls, 78 598 (unchanged) |
| Cold start to the first in-flight frame, traffic off                     | 8 901 862 bytes, 535 322 bytes below the ceiling          |
| Cold start to the first in-flight frame, traffic on, without prefetch    | 8 933 194 bytes, 503 990 bytes below the ceiling          |
| Prefetch, GLBs (29)                                                      | 3 002 444 bytes (unchanged)                               |
| Prefetch, NPC-owned textures (91 files, 65 of them atlas images)         | 32 751 988 bytes (30 043 947 in plan 21-17, +9.0 %)       |
| Prefetch, total (measured on the wire, 29 GLBs and 127 texture replies)  | 35 754 432 bytes (34.1 MiB), 12.1 s at concurrency 2      |
| Texture memory, summed over the 29 records (w x h x 4 x 4/3 per texture) | 1 200.1 MiB (1 023.2 MiB in plan 21-17, +17.3 %)          |
| Texture memory, each texture file counted once                           | 828.3 MiB (712.2 MiB in plan 21-17, +16.3 %)              |

The prefetch grew by 2 708 041 bytes, the growth of the atlas files: the mirrored gutters and the edge-filled free area compress less well than the constant fill did. The first-load models are byte-identical, so the cold start is unchanged within 2 bytes and both ceilings hold. Past mip level 5, an edge that faces free space still blends only with its own content; an edge that faces another region's gutter, or the opposite atlas edge, can blend with that neighbour over less than one screen pixel of a ship a few dozen pixels long.

Phase 22.1 (plan 22.1-13, 2026-11-27, remote run at `614d0849`, browser-test bundle) gives each system its own main station. The Coriolis model and its textures stay on the first-load path; the Dodecahedron and the Icosahedron are requested lazily, and only when a session starts in or is about to enter a system of that kind (plan 22.1-11): `AssetCache.loadStation` loads the starting system's kind before its first scene, and the hyperspace countdown prefetches the destination's kind. A Lave cold start requests neither. `budget.spec.ts` asserts that no Dodecahedron or Icosahedron GLB or texture appears in the whole request log, the 30 settled in-flight frames included (plan 22.1-12). There is no background prefetch of every kind: the two models, about 6.5 MB each, would land inside the first-load window this section gates.

| Measure (browser-test bundle, remote run, plan 22.1-13)               | Value                                                           |
| --------------------------------------------------------------------- | --------------------------------------------------------------- |
| Lave cold start to the first in-flight frame, traffic off             | 8 914 450 bytes (8.50 MiB), 522 734 bytes below the ceiling     |
| Lave cold start to the first in-flight frame, traffic on, no prefetch | 8 945 824 bytes (8.53 MiB), 491 360 bytes below the ceiling     |
| Continue at Zaonce, reload to the first in-flight frame, traffic off  | 15 385 990 bytes (14.67 MiB), not gated, no ceiling applies     |
| Continue at Zaonce minus the Lave cold start (the Icosahedron)        | 6 471 540 bytes, equal to the Icosahedron row of the next table |

The Lave cold start grew by 12 588 bytes with traffic off and 12 630 with traffic on since the TOOLS-WR-01 gutter run above (8 901 862 and 8 933 194); that interval covers Phase 22 and Phase 22.1 together and the growth is not split between them. The ceiling is unchanged and holds. The Continue at Zaonce case is the one that grows: a save made in a Dodecahedron or Icosahedron system downloads that kind's model on top of the default Coriolis preload before its first scene (the Coriolis preload is part of every start, so the Zaonce figure is exactly the Lave start plus the Icosahedron). It is annotated by `tests/e2e/stations.spec.ts` (`continue-zaonce-first-load-bytes`) and not gated, because no ceiling is meant to apply to a start that needs a larger model. The spec installs a pass-through route so Chromium bypasses its HTTP cache: the figure is a cold load, not a warm one.

| Station model, raw bytes as served (plan 22.1-10) | GLB     | Textures (count, bytes) | Total                      |
| ------------------------------------------------- | ------- | ----------------------- | -------------------------- |
| Coriolis (first load, unchanged)                  | 249 112 | 15, 5 176 262           | 5 425 374 bytes (5.17 MiB) |
| Dodecahedron (lazy)                               | 321 044 | 11, 6 139 484           | 6 460 528 bytes (6.16 MiB) |
| Icosahedron (lazy)                                | 513 876 | 11, 5 957 664           | 6 471 540 bytes (6.17 MiB) |

Each new station is about 19 % above the Coriolis, slightly over the 4 to 6 MB the research expected (RESEARCH A4); the dominant files are the normal maps (the Dodecahedron faceplate 2.07 MB, the Icosahedron hull 1.56 MB). Plan 22.1-10 timed the whole Icosahedron set at 0.12 s sequentially from the remote test machine over the LAN (about 1 s at 50 Mbit/s and 5 s at 10 Mbit/s by arithmetic). The browser-side decode and GPU upload are not measured here, except that the Lave to Zaonce jump journey of `stations.spec.ts` found the Icosahedron already attached at the first probe in the arrival system (the countdown prefetch won; 4 loop frames passed before the spec's second read in this run), and a model that is not yet loaded when the scene is built draws a meshless station and attaches the model when it resolves (plan 22.1-11).

The scene counts do not move for a Coriolis system and stay far inside the budget for the other two. On the GPU Chromium of the remote test machine (a manual read of `probe.calls` and `probe.triangles`, the dev server of this checkout, traffic off, 30 loop frames docked and 60 in flight after a launch; not a gated spec, because `budget.spec.ts` measures Lave and Diso only):

| Scene                 | Docked calls | Docked triangles | In flight calls | In flight triangles |
| --------------------- | ------------ | ---------------- | --------------- | ------------------- |
| Lave (Coriolis)       | 13           | 41418            | 10              | 41012               |
| Biarge (Dodecahedron) | 12           | 42104            | 10              | 41556               |
| Zaonce (Icosahedron)  | 12           | 43890            | 10              | 42708               |

Lave reads the recorded figures of the container table above exactly (13 and 41418 docked, 10 and 41012 in flight), so the manual read measures what the specs measure. The new stations draw one call fewer docked than the Coriolis and the same 10 calls in flight; they draw 1.7 % and 6.0 % more triangles docked and 1.3 % and 4.1 % more in flight, against the 80-call and 250 000-triangle budgets.

Phase 27 (plan 27-09, 2026-12-14, remote run at snapshot `e6169313`, browser-test bundle, `budget.spec.ts` and `traffic.spec.ts`, 8 of 8 passed) adds the escape capsule to the client catalogue (`ships-client.json`, 39 286 to 41 615 bytes on disk) after plan 27-08 compiled the capsule and the player's Cobra Mk III doppelganger (`cobra3-player`) as NPC records (31 records). The capsule's model and textures stay off the first-load path (Phase 27 D-05): the traffic-off cold start requests no capsule asset, the 30 settled in-flight frames included, which `budget.spec.ts` asserts as a named case of its NPC-asset check; with traffic on they join the background prefetch like every catalogue hull.

| Measure (browser-test bundle, remote run, plan 27-09)                  | Value                                                       |
| ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| Lave cold start to the first in-flight frame, traffic off              | 9 000 260 bytes (8.58 MiB), 436 924 bytes below the ceiling |
| Lave cold start to the first in-flight frame, traffic on, no prefetch  | 9 032 818 bytes (8.61 MiB), 404 366 bytes below the ceiling |
| Explosion catalogue chunk `explosions-*.js` (traffic on only)          | 634 bytes (352 on 2026-11-17)                               |
| Prefetch, GLBs (31) and texture responses (136), measured on the wire  | 38 313 745 bytes (36.5 MiB)                                 |
| Prefetch, the two new GLBs (`escape-capsule.glb`, `cobra3-player.glb`) | 206 820 bytes (87 584 and 119 236)                          |
| Prefetch, the four capsule textures (`oolite_escape_capsule_*`)        | 973 775 bytes                                               |
| Prefetch duration, first NPC request to last NPC response              | 24.3 s at concurrency 2, 10.1 % of the 240 s wait bound     |

Against plan 27-08's run at `be4e7623` (8 999 915 and 9 032 191 bytes, the same prefetch of 38 313 745 bytes), plan 27-09 adds 345 bytes with traffic off, the capsule's client entry as served, and 627 bytes with traffic on, that entry plus the 282-byte growth of the explosion catalogue chunk, which now also holds `oolite-wreckage-explosion` (compiled for Phase 29, drawn by nothing yet) and loads with traffic on only. Against the latest figures recorded here, plan 22.1-13 (8 914 450 and 8 945 824 bytes), the cold start grew by 85 810 bytes with traffic off and 86 994 with traffic on; that interval covers Phases 22.3 to 27 and the growth is not split between them, beyond the plan 27-08 and 27-09 parts above. The prefetch grew by 2 559 313 bytes over the last recorded total (35 754 432 bytes, 29 GLBs and 127 texture replies, the TOOLS-WR-01 gutter run); the two new GLBs and the capsule textures account for 1 180 595 bytes of it, and the rest, with five more texture responses, falls in the same unsplit interval. Both ceilings hold, the prefetch drained in 24.3 s against its 240 s bound, and the cobra3-player textures add nothing, because its GLB shares `cobra3-trader`'s atlas.

Phase 34 (plan 34-13, 2026-12-23, remote run at snapshot `f7065680`, browser-test bundle, `budget.spec.ts` and `traffic.spec.ts`, 8 of 8 passed) adds the two missile models, their four textures and the exhaust texture to `public/`. None of them is on the first-load path (Phase 34 D-14): both cold starts assert that no request names one of the seven files.

| Measure (browser-test bundle, remote run, plan 34-13)                 | Value                                                       |
| --------------------------------------------------------------------- | ----------------------------------------------------------- |
| Lave cold start to the first in-flight frame, traffic off             | 9 018 019 bytes (8.60 MiB), 419 165 bytes below the ceiling |
| Lave cold start to the first in-flight frame, traffic on, no prefetch | 9 051 858 bytes (8.63 MiB), 385 326 bytes below the ceiling |
| Not loaded: `missile.glb` and `ecm-proof-missile.glb`                 | 63 092 bytes on disk (22 436 and 40 656)                    |
| Not loaded: the two diffuse and two emissive missile textures         | 121 629 bytes on disk                                       |
| Not loaded: `oolite-exhaust-blur.png`                                 | 187 832 bytes on disk                                       |

Against plan 27-09 above, the cold start grew by 17 759 bytes with traffic off and 19 040 with traffic on. To place the growth, the bundles of `e6169313`, of `9a6bd43e` (before the first code change of Phase 34) and of `f7065680` were built with the same current dependencies and their files compared as `vite preview` serves them (gzip). The entry chunk grew by 20 294 bytes from `e6169313`, 18 375 of them before Phase 34 and 1 919 in it, and the message catalogue chunk (`comms-*.js`) by 812, all before Phase 34. With traffic on, the NPC catalogue chunk grew by 1 467 bytes, all in Phase 34 (`has_ecm`, the missile launch position and `exhaust`), the debris chunk by 80, and the explosion chunk shrank by 281, because it now passes the size from which the server compresses. The files under `public/` that a cold start loads did not change. The recorded growth is about 3 300 bytes smaller than the growth between these builds; `e6169313` was measured then with older build dependencies (Vite 8.4.2, now 8.4.4), and that remainder was not traced further.

The ceiling is the measured transfer rounded up to the next MiB, so it is a regression ceiling and not a load budget. The entry chunk was measured inside the container with `node:zlib` `gzipSync`.

The entry chunk is over the STACK.md target of 250 KB gzip. That finding is recorded here and is not gated or fixed. It is outside QUAL-01's draw-call and triangle budget. About 700 KB of the raw chunk is the galaxy 0 data, which is imported eagerly; loading it like galaxies 1 to 7 would bring the chunk under the target but would not reduce what a player downloads before the first flight, so it was left as it is.

## Reference-desktop protocol

This protocol produces QUAL-01's only frame-rate evidence (D-10b). The container renders on SwiftShader, so a frame rate taken there is not evidence and must not be recorded as one. Run this protocol on the reference desktop, never in Docker.

### Setup

1. Start the production preview from this commit with `docker compose up preview` (Docker only; no host Node), then open http://localhost:4173.
2. Use current stable Chrome and current stable Firefox on the owner's desktop.
3. Set the window client area to 1920x1080, with OS scaling and browser zoom at 100 %.
4. Close every other tab. Open the console and confirm `window.devicePixelRatio` prints `1` before measuring.
5. Record the machine: GPU and driver version, CPU, RAM, OS and version, browser and exact version, and monitor refresh rate. Enter these in the Machine block below.

### Scenarios and sampler

Each row is sampled for 30 seconds. The row labels are exact.

| Row label          | How to reach it                    | Sampling                                                                                                                  |
| ------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Lave docked        | New game, the docked panel at Lave | Settle 5 s, then sample 30 s                                                                                              |
| Launch sequence    | Press the launch key (`Digit1`)    | Start the sampler with start delay 0 and press the launch key as it starts, so the animation falls inside the 30 s window |
| Lave in flight     | After launch, facing the planet    | Settle 5 s, then sample 30 s                                                                                              |
| Hyperspace arrival | In flight after a completed jump   | Settle 5 s, then sample 30 s                                                                                              |

The sampler measures the interval between animation frames. In the `Lave docked` row the session now draws nothing after the first frames, so that row shows the cost of the loop and the station screen, not of the scene; docked figures recorded before 2026-11-10 included a full scene draw per frame and are not comparable with later ones.

Paste this sampler into the console for each row. Set `START_DELAY_MS` to `5000` for the settled rows and to `0` for `Launch sequence`.

```javascript
(async () => {
  const START_DELAY_MS = 5000; // use 0 for the Launch sequence row
  const WINDOW_MS = 30000;
  const FLOOR_MS = 1000 / 24; // below 24 fps the fixed step runs slow (research Pitfall 2)
  await new Promise((resolve) => setTimeout(resolve, START_DELAY_MS));
  const intervals = [];
  await new Promise((resolve) => {
    let last;
    const started = performance.now();
    const tick = (now) => {
      if (last !== undefined) intervals.push(now - last);
      last = now;
      if (now - started < WINDOW_MS) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  const sorted = intervals.slice().sort((a, b) => a - b);
  const n = sorted.length;
  const pct = (p) =>
    sorted[Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1))];
  const sharePercent = (limit) =>
    (100 * sorted.filter((ms) => ms > limit).length) / n;
  console.log(
    JSON.stringify({
      count: n,
      p50: pct(50),
      p95: pct(95),
      p99: pct(99),
      max: sorted[n - 1],
      shareAbove16_7Percent: sharePercent(16.7),
      shareAbove33_3Percent: sharePercent(33.3),
    }),
  );
  console.log(
    `simulation-rate note: share of frames slower than ${FLOOR_MS.toFixed(1)} ms (below 24 fps): ${sharePercent(FLOOR_MS).toFixed(2)} %`,
  );
})();
```

The percentiles are nearest-rank values from the sorted frame intervals. A mean is never recorded in place of them.

### Pass criterion

The criterion below is a proposal. The owner confirms it or replaces it at the Task 3 checkpoint, and the confirmed criterion is recorded with its date. Each scenario in each browser passes when:

- p95 is at or below 17.5 ms, and
- p99 is at or below 33.3 ms.

### Missed criterion (D-13)

If a scenario misses the criterion, measure further and record the result. Further measurement means repeating that scenario's 30 s sample twice, and recording one 10 s DevTools Performance capture with a note on whether the long frames are main-thread or GPU time. Antialiasing, the pixel ratio, the resolution and the planet shader are not changed without a new owner decision (D-12, D-13); the pixel-ratio cap of 1.5 on the HDR output route is such a decision (owner, 2026-11-30; see the output-architecture section under the container measurements). A miss is answered by measurement, never by a change to the look.

### First load

Record the DevTools Network "Load" time of a cold start, with the cache disabled, on the reference desktop. The load-time budget is for the owner to state, and none is set here. Texture compression stays deferred unless that stated budget fails (D-14).

Cold-start Load time, cache disabled: not supplied by the owner, who skipped this measurement.

### Results

Status: manual reference-desktop run deferred by the owner on 2026-11-08 to a later phase; results recorded above are partial; QUAL-01 is not evidenced in this phase.

| Scenario           | Browser | Count | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | Share above 16.7 ms | Share above 33.3 ms | Pass |
| ------------------ | ------- | ----- | -------- | -------- | -------- | -------- | ------------------- | ------------------- | ---- |
| Lave docked        | Chrome  | 1800  | 16.70    | 16.80    | 16.80    | 18.20    | 21.61 %             | 0 %                 | pass |
| Lave docked        | Firefox | 1800  | 16.66    | 16.68    | 16.68    | 16.68    | 0 %                 | 0 %                 | pass |
| Launch sequence    | Chrome  | 1795  | 16.70    | 16.80    | 16.80    | 66.50    | 40.11 %             | 0.11 %              | pass |
| Launch sequence    | Firefox | 1798  | 16.66    | 16.68    | 16.68    | 50.00    | 0.11 %              | 0.11 %              | pass |
| Lave in flight     | Chrome  | 1800  | 16.70    | 16.80    | 16.80    | 18.10    | 39.28 %             | 0 %                 | pass |
| Lave in flight     | Firefox | 1790  | 16.66    | 16.68    | 16.68    | 183.32   | 0.06 %              | 0.06 %              | pass |
| Hyperspace arrival | Chrome  | 1800  | 16.70    | 16.80    | 16.80    | 16.90    | 50.89 %             | 0 %                 | pass |
| Hyperspace arrival | Firefox | 1798  | 16.66    | 16.68    | 16.68    | 33.34    | 0.11 %              | 0.11 %              | pass |

The four Firefox rows are the owner's readings, taken in Firefox 159.0.1 at 100 % display scaling and `devicePixelRatio` 1, with the Launch sequence sampled at start delay 0. The Pass column is judged against the proposed criterion (p95 at or below 17.5 ms and p99 at or below 33.3 ms). The owner confirmed that criterion on 2026-11-08, so the Pass column is confirmed. The max column is recorded as given and is not part of the criterion.

The simulation-rate note (share of frames slower than 41.7 ms, that is below 24 fps) was 0.00 %, 0.06 %, 0.06 % and 0.00 % for Lave docked, Launch sequence, Lave in flight and Hyperspace arrival respectively.

The four Chrome rows are the owner's readings, taken in Chrome 157.0.8103.39 at 100 % display scaling and `devicePixelRatio` 1, with the Launch sequence sampled at start delay 0. The Chrome version is the one recorded in the owner's machine record in `07-CONTEXT.md`; it was not separately verified in this run. The Pass column is confirmed, as for Firefox, by the owner's criterion confirmation on 2026-11-08.

The simulation-rate shares (frames slower than 41.7 ms, below 24 fps) were 0.00 %, 0.11 %, 0.00 % and 0.00 % for Lave docked, Launch sequence, Lave in flight and Hyperspace arrival respectively.

Chrome's share of frames above 16.7 ms is 21 to 51 % while p50 is 16.70 ms and p95 is 16.80 ms. The proposed criterion does not gate on the 16.7 ms share, so those rows pass the criterion, but the owner should decide whether the 16.7 ms share is acceptable. Firefox's share above 16.7 ms is 0 to 0.11 %. The criterion has not been changed.

### Preliminary runs (not official)

Recorded 2026-11-07, 20:48 to 21:00, from the owner's session 9675446a. These readings are informational only. They were taken at display scaling 175 % (`devicePixelRatio` 1.7647058823529411), not at 100 % scaling with a 1920x1080 client area (DPR 1), so they do not fill the Results rows above and are not evidence for QUAL-01. The official 1920x1080 DPR 1 run is still pending.

Machine: the owner's reference desktop named in `.planning/phases/07-hardening-community-release/07-CONTEXT.md` (open item, line 67). CPU Intel Core i5-13400F 2.50 GHz; RAM 32 GB; GPU NVIDIA GeForce RTX 4060 8 GB, driver 32.0.16.1088; OS Windows 10 Pro 22H2; display 3840x2160 at 60 Hz; Chrome 157.0.8103.39 and Firefox 159.0.1. The owner's pastes do not record which browser each reading came from.

Labelled readings, with the owner's label as written:

| Owner label                                                                        | Count | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | Over 16.7 ms | Over 33.3 ms |
| ---------------------------------------------------------------------------------- | ----- | -------- | -------- | -------- | -------- | ------------ | ------------ |
| "in the station menu, docked"                                                      | 1800  | 16.66    | 16.68    | 16.68    | 16.68    | 0.0%         | 0.0%         |
| "launch out of the station, facing the planet"                                     | 1797  | 16.66    | 16.68    | 16.68    | 33.34    | 0.2%         | 0.2%         |
| "lave in flight" (the owner notes it is not clearly different from the launch row) | 1800  | 16.66    | 16.68    | 16.68    | 16.68    | 0.0%         | 0.0%         |
| "arrival at leetsi after a jump"                                                   | 1799  | 16.66    | 16.68    | 16.68    | 33.32    | 0.1%         | 0.1%         |

Unlabelled readings, with timing uncertain. The owner wrote that it is unclear when the sampler script was started, so these readings may be inaccurate. They are not assigned to any scenario, and fields the paste did not include are marked as not recorded.

| Reading | Count | p50 (ms)     | p95 (ms) | p99 (ms)     | max (ms) | Over 16.7 ms | Over 33.3 ms |
| ------- | ----- | ------------ | -------- | ------------ | -------- | ------------ | ------------ |
| A       | 1800  | not recorded | 16.68    | not recorded | 16.68    | not recorded | not recorded |
| B       | 1774  | not recorded | 16.68    | not recorded | 450      | 0.1%         | 0.1%         |

These readings are not evaluated against the proposed pass criterion. The official run at 1920x1080 and DPR 1, per the protocol above, is still required.

### Machine

The owner's desktop, from the reference machine named in `07-CONTEXT.md` line 67. The values below are for the Firefox and Chrome runs. Display scaling was 100 % and `devicePixelRatio` 1, per the owner. The preview was served from Docker on an Intel N150 host over the LAN, as the owner confirmed for this setup. That location is not otherwise recorded.

- GPU and driver version: NVIDIA GeForce RTX 4060 8 GB, driver 32.0.16.1088
- CPU: Intel Core i5-13400F 2.50 GHz
- RAM: 32 GB
- OS and version: Windows 10 Pro 22H2, build 19045.6466
- Browser and exact version (Chrome): Chrome 157.0.8103.39 (recorded from the owner's machine record in `07-CONTEXT.md`; not separately verified in this run)
- Browser and exact version (Firefox): Firefox 159.0.1
- Monitor refresh rate: 60 Hz (display 3840x2160 at 60 Hz)
