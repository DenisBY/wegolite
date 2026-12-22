# Phase 28: Close-Range Sun - Pattern Map

**Mapped:** 2026-12-14
**Files analyzed:** 27 (6 new, 21 modified or deleted)
**Analogs found:** 26 / 27 (all analog paths are git-tracked)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/render/bodies/sun-corona.ts` (NEW) | utility (pure TS geometry + render-only RNG) | transform, per frame | `src/render/bodies/nebulae.ts` (seeded generator) + `src/render/bodies/flashers.ts` (per-frame dynamic attributes, recompute gate) | role-match |
| `src/render/bodies/sun.ts` (MOD) | component (render body) | per-frame update | itself (`createSun`, :320-411) + `flashers.ts` ShaderMaterial | exact |
| `src/render/bodies/star-glare.ts` (NEW) | utility + overlay | request-response (pure alpha) | `src/render/bodies/sun-glare.ts` | exact |
| `src/render/bodies/sun-glare.ts` (MOD) | overlay factory | - | itself (:320-380) | exact |
| `src/render/sync.ts` (MOD) | sync | per frame | itself (:110-135) | exact |
| `src/render/system-scene.ts` (MOD) | scene assembly | - | itself (:340-350) | exact |
| `src/app/session/render-driver.ts` (MOD) | driver | per frame | itself (:560-600, `sunGlareAlpha` call) | exact |
| `src/app/session/probe-publisher.ts`, `src/app/probe.ts` (MOD) | probe | publish | `sunGlare` field (probe-publisher.ts:671, probe.ts:75) | exact |
| `tests/render/sun-corona.test.ts` (NEW) | test (unit + fast-check) | - | `tests/render/sun-glare.test.ts` | role-match |
| `tests/render/star-glare.test.ts` (NEW) | test | - | `tests/render/sun-glare.test.ts` :113-290 | exact |
| `tests/render/sun-close.oolite.test.ts` (NEW) | test (fixture replay) | file-I/O | `tests/render/sun-glare.oolite.test.ts` | exact |
| `tests/fixtures/oolite-reference/sun-close.json` (NEW) | fixture | - | `tests/fixtures/oolite-reference/sun-glare.json` | exact |
| `tests/e2e/star-glare.spec.ts` (NEW) | e2e probe spec | - | `tests/e2e/sun-glare.spec.ts` | exact |
| `tests/render/sun.test.ts` (MOD) | test | - | itself (keep :319-404 and :806-924) | exact |
| `tests/render/sun-glare.test.ts` (MOD, render order) | test | - | itself :226-230 | exact |
| `tests/render/sync.test.ts` (MOD, D-08) | test | - | itself :191-237 (`flasherScene`) | exact |
| `tests/guards/tone-map-coverage.test.ts` (MOD) | guard | - | itself :142-148 | exact |
| `tests/guards/sun-proximity-tripwire.test.ts` (DELETE) | guard | - | - | n/a |
| `tests/app/dispose.test.ts`, `tests/app/session/probe-publisher.test.ts` (MOD) | test fakes | - | themselves (:55, :280-330; :268) | exact |
| `tests/helpers/population-census.ts`, `docs/PERFORMANCE.md` (MOD) | census constants/docs | - | `SCENE_CALLS` comment block (population-census.ts:47-57) | exact |
| `FIDELITY.md` E-230 (MOD) | docs | - | E-245 row/excerpts | exact |
| `tools/oolite-reference/steps/sun-close-*.steps` (NEW) + README section | tooling | batch | `tools/oolite-reference/steps/scene-colour-lave-scene.steps`, README "Scene colour measurement (Phase 22.3)" (:587-700) | exact |
| Shimmer candidate (D-03, later plan) | shader/variant | per frame | none in repo | no analog |

## Pattern Assignments

### `src/render/bodies/sun-corona.ts` (NEW, pure TS)

**Seeded render-only generator** - copy `src/render/bodies/nebulae.ts:293-296`:
```ts
const random = createSeededRandom(
  Number.parseInt(fnv1a32(`${seed}:nebulae`), 16) >>> 0,
);
```
Use the salt `:corona`. Imports as `starfield.ts:20-21`:
```ts
import { fnv1a32 } from "../../sim/hash.js";
import { createSeededRandom } from "../../sim/math.js";
```
No `three` import in this module (keeps it Node-testable and the capture predictor identical to the draw code). Port body: RESEARCH.md "Code Examples / The corona arrays".

**Recompute gate** - copy `flashers.ts:385-395`:
```ts
let lastTime = Number.NaN;
let lastDistanceSquared = Number.NaN;
function update(elapsedSeconds: number, cameraDistanceSquared: number): void {
  const time = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
  ...
  if (time === lastTime && distanceSquared === lastDistanceSquared) return;
```
Add `stage` to the gate key; non-finite inputs fall to 0 as here (D-05 finiteness).

### `src/render/bodies/sun.ts` (MOD)

**Keep** the `LayoutError` radius guard (:325-329), `discMaterial = new THREE.MeshBasicMaterial({ toneMapped: true })` with `setRGB(..., THREE.LinearSRGBColorSpace)` (:331-338), `sun.name = "sun"` (:343, `tests/e2e/scene.spec.ts:66` depends on it), and the glare wiring (:374-387). **Remove** `SphereGeometry`, `PlaneGeometry`, `createCoronaTexture`, `corona` member, `coronaRadius`, and the `corona.lookAt(eye)` update (:390-401).

**Dynamic attributes** - copy `flashers.ts:361-367`:
```ts
const tint = new THREE.InstancedBufferAttribute(new Float32Array(lights.length * 3), 3);
tint.setUsage(THREE.DynamicDrawUsage);
geometry.setAttribute("aTint", tint);
// Culled with the body, not by the unit quad.
geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
```
Use plain `THREE.BufferAttribute` (not instanced), set `needsUpdate = true` after each recompute (as `laser-shots.ts:609-612`), and rewrite `boundingSphere.radius` every frame (RESEARCH anti-pattern: no `frustumCulled = false`).

**Band ShaderMaterial** - copy the shader skeleton from `flashers.ts:239-291` (log-depth + rule P chunks, in this order):
```glsl
#include <common>
#include <logdepthbuf_pars_vertex>
...
  gl_Position = projectionMatrix * ...;
  #include <logdepthbuf_vertex>
```
```glsl
#include <common>
#include <logdepthbuf_pars_fragment>
...
  gl_FragColor = vec4(vColour * vAlpha, vAlpha);   // premultiplied (rule P)
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <logdepthbuf_fragment>
```
Material options from `flashers.ts:371-380` plus RESEARCH Pattern 2 (`premultipliedAlpha: true`, `side: DoubleSide`, `forceSinglePass: true`). Give it `name:` like `name: "flashers"`. Billboard: RESEARCH Pattern 3 (`makeBasis` + `setFromRotationMatrix`), not `lookAt`.

**Dispose** - extend the existing pattern (:403-410): one `dispose()` per geometry/material, plus `glare.dispose()` and `starGlare.dispose()`.

### `src/render/bodies/star-glare.ts` (NEW) and `sun-glare.ts` (MOD)

**Analog:** `src/render/bodies/sun-glare.ts`.
- File header: SPDX + copyright, doc block citing `OOSunEntity.m` line ranges and the FIDELITY id (sun-glare.ts:1-24).
- Constants as documented `export const` with Oolite source citation (:41-71), e.g. `SUN_GLARE_RENDER_ORDER = Number.MAX_SAFE_INTEGER` (:71) - becomes `MAX_SAFE_INTEGER - 1`, star glare gets `MAX_SAFE_INTEGER`.
- Pure alpha function returning 0 (never NaN) for non-finite input (tested at sun-glare.test.ts:152).
- Overlay factory to generalise to `(colour, name, renderOrder)` - sun-glare.ts:346-380:
```ts
const material = new THREE.ShaderMaterial({
  uniforms: { uColour: { value: new THREE.Vector3(...) }, uAlpha: { value: 0 } },
  vertexShader: SUN_GLARE_VERTEX_SHADER, fragmentShader: SUN_GLARE_FRAGMENT_SHADER,
  transparent: true, blending: THREE.NormalBlending, premultipliedAlpha: true,
  side: THREE.DoubleSide, forceSinglePass: true, depthTest: false, depthWrite: false,
});
const mesh = new THREE.Mesh(geometry, material);
mesh.name = "sun-glare";
mesh.frustumCulled = false;
mesh.renderOrder = SUN_GLARE_RENDER_ORDER;
mesh.visible = false;
```
Interface `SunGlareOverlay { mesh; set(alpha); readonly alpha; dispose() }` (:289-296) is reused as-is for the star glare. Note: the overlay fragment (:306-314) has no log-depth chunks (depth off, clip-space positions) - fine for an overlay.

### `src/render/sync.ts` (MOD)

Current (:124-127):
```ts
placeRelative(scene.sun.sun, layout.sun.position, cameraWorld);
placeRelative(scene.sun.corona, layout.sun.position, cameraWorld);
scene.sun.update(elapsedSeconds, scene.camera);
```
Drop the corona line; pass `flasherSeconds` (the effect clock already used at `buoy.update(elapsedSeconds, flasherSeconds)`, :132) to `sun.update`. Fix the "1 definition + 7 bodies" comment in `tests/render/sync.test.ts:53-67`.

### `src/render/system-scene.ts` (MOD)
`scene.add(..., parts.sun.sun, parts.sun.corona, parts.sun.glare, ...)` (:340-350): remove `corona`, add `parts.sun.starGlare` with a comment of the same kind as the glare's (:344-346).

### `src/app/session/render-driver.ts` (MOD)
Copy the `const glare = camera === null ? 0 : sunGlareAlpha({...})` shape (:592-600) for `starGlareAlpha`, then `sun.setStarGlare(...)`. Use `cameraWorld` returned by `applyFrame` (:568-577) as viewpoint (camera distance, Pitfall 13). Comment block about docked/GUI gating (:578-590) applies identically.

### Probe (`probe.ts:75`, `probe-publisher.ts:671`)
Add `starGlare: number` beside `sunGlare: number`; publish `currentScene.sun.starGlareAlpha` beside `sunGlare: currentScene.sun.glareAlpha`.

### `tests/render/star-glare.test.ts`, `tests/render/sun-corona.test.ts` (NEW)
**Analog:** `tests/render/sun-glare.test.ts`. One `describe` per function with Oolite-citing names (:113, :192); material assertions by property (:210-224):
```ts
expect(material).toBeInstanceOf(THREE.ShaderMaterial);
if (!(material instanceof THREE.ShaderMaterial)) return;
expect(material.premultipliedAlpha).toBe(true);
expect(material.forceSinglePass).toBe(true);
expect(material.depthTest).toBe(false);
```
Render-order test (:226-230) is extended to assert star > direct glare. Dispose test: "frees its geometry and material once each" (:279). Property tests use `fast-check` (load `javascript-testing-expert`/`vitest` skills in the task).

### `tests/render/sun-close.oolite.test.ts` + `tests/fixtures/oolite-reference/sun-close.json` (NEW)
**Analog:** `tests/render/sun-glare.oolite.test.ts:1-70` + `sun-glare.json`.
- Header states: "A failure here is a contradiction ... goes to the orchestrator ..., never to a wider tolerance" (:18-20).
- `readFileSync` + `zod` schema with `MeasuredNumber` (strings equal to `String(Number(text))`, :49-55), `.strict()` objects, enum of shot names (:58-66).
- Predict via `sunDiscColour`, `ooliteAcesFilm`, `ooliteEncode` (`src/render/oolite-output.ts`) and `laveFixture()` (`tests/helpers/lave.js`).
- Fixture `source` block keys to copy: `oolite`, `appimageSha256`, `image`, `wrapperGitSha`, `measured`, `startUtc`, `endUtc`, `probe` ("outside the repository"), `system`, `detailLevel`, `sdrToneMapper`, `fovValue`, `window`, `sunRadius`, `coronaFlare`, `defaultSunGlareFilter`, `ditherMeanLevels`, `passes`, `note`. Numbers only, as strings.
- Ring-radius inversion: move `ringRadiusOfTangent` and `sunClosePose` (`tests/render/sun.test.ts:458`) into a shared helper under `tests/helpers/` (RESEARCH "Don't Hand-Roll").

### `tests/e2e/star-glare.spec.ts` (NEW)
**Analog:** `tests/e2e/sun-glare.spec.ts`. Copy: imports (:24-41: `watchConsole`, `waitForReady`, `startNewGame`, `laveFixture`, sim math), constants `SLOW = 30_000`, `NO_TRAFFIC_URL = "/?test=1&clock=manual"`, `LAUNCH_TICKS = 300`, `FORE_VIEW_OFFSET` (:44-51), file-local `advance` (:76) and the pose helper (:165-185):
```ts
await page.evaluate(({ position, orientation }) => {
  const hook = window.__wegolite?.test;
  hook?.setSpeed(0);
  hook?.setOrientation(orientation.w, orientation.x, orientation.y, orientation.z);
  hook?.setPosition(position.x, position.y, position.z);
}, pose);
await advance(page, 1);
const glare = await page.evaluate(() => window.__wegolite?.world?.sunGlare);
```
Read `world.starGlare` instead. Probe-only evidence, no pixels. Apply the 60 % timeout rule (todo `2026-11-16-ci-e2e-timeout-margins`).

### `tests/render/sync.test.ts` (MOD, D-08)
Copy the `flasherScene()` fake (:193-218: real `THREE.Object3D`s cast `as unknown as SystemScene`) and the `applyFrame(scene, pose, pose, 1, layout, camera, 12.5)` call (:232). For D-08 make `sun.update` record `scene.sun.sun.position.clone()` and assert it equals the camera-relative sun position. Drop `corona` from the fake.

### `tests/guards/tone-map-coverage.test.ts` (MOD)
Append to `KNOWN_SHADER_MATERIALS` (:142-148) `"src/render/bodies/sun.ts"` (or `sun-corona.ts` if the material lives there) and `"src/render/bodies/star-glare.ts"`. `sun-glare.ts` is absent today: report, do not fix in passing.

### Census (`tests/helpers/population-census.ts:47-57`, `docs/PERFORMANCE.md:155-172`)
Edit the comment block that names conditional calls ("the station's flasher batch ... and the sun glare overlay ..."): add the star glare as a third conditional call; `SCENE_CALLS = 11` and `SCENE_TRIANGLES_TRAFFIC_ON = 39_192` change only with a measured value (RESEARCH: -1 call, about -732 triangles with the sun in view).

### Capture tooling (`tools/oolite-reference/`)
Copy `steps/scene-colour-lave-scene.steps` grammar: header comment with the exact `flock ... run-remote.sh --steps ... --addons /home/opencode/oolite-probes/<session> --out /tmp/oolite-<session>-try<k> --timeout 900 --no-build` line, then `window 120`, `sleep 10`, `key Return`, and per pose `waitlog 90 POSE serial=N pass=P name=<pose>` / `sleep 3` / `shot <name>`. `sleep` takes integers only, `shot` names `[A-Za-z0-9_-]+` (entrypoint.sh:65-69); several frames per pose = repeated `shot` lines (no `ffmpeg` in the image; adding it is a Dockerfile change, RESEARCH Open Question). Probe OXP stays outside the repo. Document under a new README section modelled on "Scene colour measurement (Phase 22.3)" (:587-700): What and why / The probe (not committed) / Repeat the runs / Settings recorded with the numbers / Result.

## Shared Patterns

- **Rule P + log depth:** every new `ShaderMaterial` in world space carries `logdepthbuf_*` chunks and ends with `tonemapping_fragment`, `colorspace_fragment` (`flashers.ts:239-291`); full-screen overlays skip log depth (`sun-glare.ts:306-322`). Register each in `tone-map-coverage.test.ts`.
- **Single draw per transparent DoubleSide mesh:** `forceSinglePass: true` (sun-glare.ts:333-341 comment explains the r187 double draw).
- **Render-only randomness:** `createSeededRandom(Number.parseInt(fnv1a32(\`${seed}:<salt>\`), 16) >>> 0)` from `src/sim/math.ts` / `src/sim/hash.ts`; never a sim RNG stream.
- **Finiteness:** non-finite inputs map to 0 / hidden (`flashers.ts:388-391`, `sunGlareAlpha` tests :152).
- **Doc style:** SPDX header, Oolite file:line citations, FIDELITY id in the module doc.

## No Analog Found

| File | Role | Reason |
|---|---|---|
| D-03 Wegolite shimmer candidate | shader variant | No existing "designed" variant shader; use RESEARCH plus the band material above as base, measure GPU cost per `docs/PERFORMANCE.md`. |
| Hand-built billboard basis | math | No `makeBasis` billboard in repo; use RESEARCH Pattern 3. |

## Metadata

**Analog search scope:** `src/render/bodies/`, `src/render/sync.ts`, `src/render/system-scene.ts`, `src/app/session/`, `tests/render/`, `tests/e2e/`, `tests/guards/`, `tests/helpers/`, `tests/fixtures/oolite-reference/`, `tools/oolite-reference/`
**Files scanned:** ~22
**Pattern extraction date:** 2026-12-14
