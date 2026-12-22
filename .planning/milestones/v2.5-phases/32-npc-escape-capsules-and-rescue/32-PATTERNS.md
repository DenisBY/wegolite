# Phase 32: NPC Escape Capsules and Rescue - Pattern Map

**Mapped:** 2026-12-19
**Files analyzed:** 30 (new and modified, from 32-CONTEXT.md D-01..D-16 and 32-RESEARCH.md "Recommended module layout" and "Plan Estimate")
**Analogs found:** 28 / 30

All analog paths below are git-tracked source (checked with `git ls-files`). The amended CONTEXT decisions win over older RESEARCH
text: D-05 = option (a) (drop the separate wreck gate), D-06 = the "Collapse" look (`32-EXPLOSION-MOCKUP.md`), D-07 = vendor
`oolite-particle-blur.png` plus the two fragment textures.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/sim/world/crew.ts` (add `genRndNumber`, `makeCrew`, `basicSetUp`/`castInRole` port) | model + utility | transform (keyed draw) | same file (`isCrewRecord`, `copyCrew`) + `src/sim/law/dock-check.ts` `dockFineDraw` | exact |
| `src/sim/world/abandon.ts` (NEW) | service (sim) | event-driven (per hit) | `src/sim/combat/step.ts` `postHitReaction` / `postStationHitReaction` (1102-1173) | role-match |
| `src/sim/combat/step.ts` (call abandonment in `postHitReaction`) | service | event-driven | same file | exact |
| `src/sim/world/eject.ts` (crew branch of `ejectPod`) | service | event-driven / spawn | same file `ejectPod` (197-245) | exact |
| `src/sim/combat/scoop.ts` (`canScoop` widening, `scoopUp`/`stowCaptures` carry `crew`, tow `ai = null`) | service | event-driven | same file (139-156, 363-401) | exact |
| `src/sim/npc/behaviours/collect.ts` (`npcHoldScoop` carries crew) | service | event-driven | `src/sim/combat/scoop.ts` `stowCaptures` | role-match |
| `src/sim/law/bounty.ts` (hulk pays full, counted) | utility (pure) | transform | same file `killReward` | exact |
| `src/sim/law/rescue.ts` (NEW, `settleRescuees`) | utility (pure) | transform | `src/sim/law/fine.ts` `dockingFine` + `src/sim/law/dock-check.ts` `dockFineDraw` | exact (role + flow) |
| `src/sim/rng.ts` (new purpose code 20, e.g. `settle`) | config | n/a | same file `RNG_PURPOSE_CODES` (170-190) | exact |
| `src/sim/world/debris.ts` (drop `wreckAdmitted` gate, E-74) | service | batch | same file 282-289, 469-479 | exact |
| `src/sim/world/limits.ts` (debris reserve stays 104; crew bounds) | config | n/a | same file | exact |
| `src/sim/ai/priority/trees.ts` (shuttle tree) | config (data tree) | event-driven | same file, escort/trader lists (~520-553) | exact |
| `src/sim/ai/priority/configurations.ts` (`configurationSelectShuttleDestination`) | service | request-response (AiContext) | `configurationSelectWitchspaceDestination` (186-213) | exact |
| `src/sim/ai/priority/responses.ts` (remove `selfDestructAbandonedShip` from `SET_BUT_CUT_FLAGS`, `standardApproachingPlanetSurface`) | config | event-driven | same file | exact |
| police self-destruct (in `abandon.ts` or the world step) | service | batch (tick-timed) | `src/sim/world/kill.ts` `killShip` (189-); `selfDestructTick` already in `entity.ts:386`, `serialize.ts:301`, `sanitize.ts:949` | role-match |
| `src/app/session/event-router.ts` docked arm (settlement before `unloadHold`) | controller (app) | event-driven | same file 556-600 (`unloadHold`, `checkManifest`, `payFine`) | exact |
| `src/app/session/event-router.ts` `shipDestroyed`/`wreckExploded` arms (capsule collapse, wreck fragments) | controller | event-driven | same file 1160-1192 | exact |
| `src/app/session/context.ts` + `src/ui/station-model.ts` + `src/ui/docked.ts` (widen `dockReport` to a docking report with rescue lines) | model + component | request-response | `FineReport` (`station-model.ts:1391-1411`), `fineReport` (`event-router.ts:377-410`), `docked.ts:78-150` | exact |
| `src/ui/crew-name.ts` (NEW, name + short description walker) | utility (UI) | transform | `src/ui/comms-text.ts` `expandComms` (178) | role-match |
| `src/settings/schema.ts` + `src/app/hints.ts` (new `HintId` "capsule") | config + controller | event-driven | "altitude" hint (Phase 30) in both files | exact |
| `src/render/bodies/explosions.ts` (collapse sprite mesh, cloud mesh per texture) | component (render) | streaming (per-frame) | same file 420-540 (`createExplosionLayer`, InstancedMesh pool, `loadOnce`) | exact |
| `tools/oolite-ingest/convert/comms.ts` (`COMMS_ROOT_KEYS` + `nom*`, `character-generic-description`, rescue/capture/scoop texts) | config (build) | file-I/O | same file 55-120 | exact |
| `tools/oolite-ingest/convert/explosions.ts` (`EXPLOSION_KEYS` + fragment settings) | config (build) | file-I/O | same file 49-52, 132-195 | exact |
| `tools/oolite-ingest/convert/textures.ts` (`PARTICLE_TEXTURES` + 3 textures) | config (build) | file-I/O | same file 434-445 | exact |
| `tools/oolite-ingest/convert/debris.ts` (`explosionType` on wreck records) | config (build) | file-I/O | same file + `ship-npc` schema `explosionType` | role-match |
| `scripts/vendor-oolite.sh`, `third_party/oolite/CHECKSUMS.sha256`, `ASSETS.md`, `NOTICE` | config (licence) | n/a | rows for `oolite-particle-cloud2.png` / `-flash.png` (vendor 144-145; CHECKSUMS 86-87; ASSETS 102-103, 313-314; NOTICE 73-74) | exact |
| `tests/guards/capsule-explosion-tripwire.test.ts` (update) | test (guard) | n/a | same file | exact |
| `tests/sim/world/abandon.test.ts`, `tests/sim/law/rescue.test.ts` (NEW) | test | n/a | `tests/sim/law/bounty.test.ts`, `tests/sim/law/dock-check.test.ts`, `tests/sim/law/fine.test.ts` | role-match |
| `tests/sim/ai/priority/shuttle.test.ts` + shuttle oracle fixtures (NEW) | test (oracle) | n/a | `tests/oracles/ai/fixtures/{trader,police,...}` + `manifest.json`, recorded with `tools/ai-harness/ai-record.ts` | role-match |
| browser specs (docking report, collapse draw calls) (NEW) | test (e2e) | n/a | `tests/e2e/law-docking.spec.ts` (fine report), `tests/e2e/docking.spec.ts` | role-match |

## Pattern Assignments

### `src/sim/world/crew.ts` (model + keyed draw)

**Analog:** same file (module doc 1-22, validation 64-116, `copyCrew` 136-144) and `src/sim/law/dock-check.ts:92-97`.

Validation style to extend (crew bounds come from `limits.ts`, never declared locally):
```typescript
import { MAX_CREW_INSURANCE, MAX_CREW_LEGAL_STATUS, MAX_CREW_SEED_BYTE, MAX_SYSTEM_INDEX } from "./limits.js";

const isIntegerIn = (value: unknown, max: number): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
```
Security domain: tighten `insuranceCredits` to the set {0, 25, 125, 250, 500} in `isCrewRecord` (and the hold copy goes through the same check).

Stateless keyed draw (copy for `makeCrew` from purpose `crew`, abandon roll from `abandon`, settlement from the new code):
```typescript
export function dockFineDraw(worldSeed: number, tick: number): number {
  const state = createRngState(
    mix32(forkSeed(worldSeed, PLAYER_ID, "dockfine"), tick >>> 0),
  );
  return Math.floor(rngNext(state) * DOCK_FINE_DRAWS);
}
```
`genRndNumber` port: RESEARCH "Code Examples" (lines 876-890). Every comment cites the Oolite source line (`OOCharacter.m`, `legacy_random.c:201-217`).

---

### `src/sim/world/abandon.ts` (NEW) and the hook in `src/sim/combat/step.ts`

**Analog:** `src/sim/combat/step.ts:1102-1137` (`postHitReaction`) and `:1144-1173` (`postStationHitReaction`, which uses inline delivery).

Insertion point (after the offence broadcast, Oolite order 11477-11483):
```typescript
  // Firing on an innocent ship is an offence (ShipEntity.m:11477-11478).
  broadcastOffenceNow(context, hit);
  // respondToAttackFrom only while energy > 0 after the damage (11481-11483).
  if (!(hit.energyRemaining > 0)) return;
  if (hasAi(world, victim)) {
    postAiEvent(world, { to: victim, name: "shipAttacked", a: aggressor });
  }
```
Inline-delivery pattern to use for the victim's `shipAttacked` and `shipLaunchedEscapePod` (the AI is nulled right after):
```typescript
  deliverAiEventNow(context, {
    to: MAIN_STATION_ID,
    name: "shipAttacked",
    a: hit.aggressor,
  });
```
Shape of the test: RESEARCH "Code Examples" 858-873. Hulk hand-off clears `nav.targetId` (Pitfall A); exclude `cobra3-player` (Pitfall D). Switch "ejection on" gated off until the last plan.

---

### `src/sim/world/eject.ts` (crew branch)

**Analog:** same file, `ejectPod` 197-245. Keep the gate, box push, recoil, `podEjections` queue and `broadcastDump`; the crew branch draws from `abandon`/`crew`, never `eject` (Pitfall C), spawns the capsule ship (not `spawnCargoPiece`) with a fresh shuttle AI, and has no tumble draws.
```typescript
  if (!debrisAdmitted(world)) return undefined;
  const { id, position, orientation, speed } = motionOf(dumper);
  const offset = rotate(orientation, clearOfBox(source));
  const stream = createRngState(
    mix32(forkSeed(world.worldSeed, id, "eject"), tick >>> 0),
  );
  ...
  if (spawned === undefined) return undefined;
  recoil(dumper, direction, source);
  world.podEjections.push({ kind: "podEjected", pod: spawned.id, owner: id, commodity: spawned.podCommodity });
  broadcastDump(world, getView(), id, spawned.id);
  return spawned;
```

---

### `src/sim/combat/scoop.ts` (+ `src/sim/npc/behaviours/collect.ts`)

**Analog:** same file. `canScoop` (139-156) refuses `pod.kind !== "cargo"`; widen to the capsule ship (CLASS_CARGO, holds one tonne Slaves):
```typescript
  if (hauler.scanClass === "CLASS_CARGO") return false;
  if (pod.kind !== "cargo" || pod.scanClass !== "CLASS_CARGO") return false;
  if (pod.podCommodity === "" || pod.podAmount <= 0) return false;
```
`scoopUp` (363-376) pushes `{pod, commodity, amount}` into `captures`; `stowCaptures` (384-401) unshifts `{commodity, amount}` into `combat.hold`. Both add `crew` (copy with `copyCrew`). Tow: set `ai = null` while towed, build a fresh shuttle AI on release (`releaseTow` 237, RESEARCH T3).

---

### `src/sim/law/bounty.ts`

**Analog:** same file `killReward`. Add a `hulk` flag to `KillVictim` and branch before the CLASS_CARGO case (Pitfall E: pass it through `killVictimOf`):
```typescript
export function killReward(victim: KillVictim): KillReward {
  const score = 10 * victim.bounty;
  switch (victim.scanClass) {
    case "CLASS_CARGO":
    case "CLASS_BUOY":
    case "CLASS_ROCK":
      return { decicredits: Math.trunc(score / 10), counted: false };
    default:
      return { decicredits: score, counted: true };
  }
}
```
A capsule pays 0 and does not count (D-03); its bounty is 0 so the CLASS_CARGO branch already gives 0.

---

### `src/sim/law/rescue.ts` (NEW, pure `settleRescuees`)

**Analog:** `src/sim/law/fine.ts` (whole file, 41 lines): SPDX header, one-line module doc with the requirement id, a readonly result interface, a pure function citing `PlayerEntityContracts.m:61-140`; integers in decicredits. Draw via a `dockFineDraw`-style helper with the new purpose code. Returns amounts and branch ids only; text stays in the UI ("Text out of the sim").
```typescript
export interface DockingFine {
  readonly fine: number;
  readonly paid: number;
  readonly credits: number;
  readonly status: number;
}
export function dockingFine(status: number, credits: number, government: number): DockingFine | undefined {
  if (status === 0) return undefined;
  const perPoint = government < 2 || government > 5 ? 1000 : 500;
  ...
}
```

---

### `src/sim/rng.ts`

**Analog:** `RNG_PURPOSE_CODES` (170-190): append `settle: 20` (name is an assumption, A3); update the doc block 150-162 ("not listed" stateless purposes). Never renumber.

---

### `src/sim/world/debris.ts` (wreck gate, D-05 option a)

**Analog:** same file.
```typescript
export const DEBRIS_ENTITY_LIMIT = 0.95 * MAX_ENTITIES;            // 282
export const WRECKAGE_ENTITY_LIMIT = 0.5 * MAX_ENTITIES;           // 289  -> remove / stop gating
export function debrisAdmitted(world: World): boolean {             // 469
  return liveEntityCount(world) < DEBRIS_ENTITY_LIMIT;
}
function wreckAdmitted(world: World): boolean {                     // 477  -> use the debris limit
  return liveEntityCount(world) < WRECKAGE_ENTITY_LIMIT;
}
```
Also the module doc at line 73. Rewrite FIDELITY E-74 and the PROJECT.md row in the same commit; rerun `tests/sim/world/population/debris-reserve.test.ts` (expect W 21, reserve 104).

---

### `src/sim/ai/priority/trees.ts` + `configurations.ts` (shuttle tree)

**Analog:** frozen priority lists in `trees.ts` (~520-553):
```typescript
  Object.freeze({
    condition: conditionFriendlyStationNearby,
    configuration: configurationSetNearbyFriendlyStationForDocking,
    behaviour: behaviourDockWithStation,
    reconsider: 30,
  }),
```
Tree selector style: `traderTreeFor`/`policeTreeFor` (318-335). Configuration style: `configurationSelectWitchspaceDestination` (`configurations.ts:186-213`, reads `ctx.view`, draws `ctx.random()`, cites the JS line). Comms role function: `traderCommsRole` (`trees.ts:1317`). Fixtures: record with `tools/ai-harness/ai-record.ts` into `tests/oracles/ai/fixtures/<tree>/` and add to `manifest.json`; update `tests/guards/ai-reachability.test.ts` for `shipLaunchedEscapePod`. Approaching-planet-surface: port the never-firing handler (todo `2026-12-16-approaching-planet-surface-event`).

---

### Police self-destruct

**Analog:** `killShip(world, id, NO_ENTITY, events, debris)` (`src/sim/world/kill.ts:189`); the field `selfDestructTick` already exists and is hashed/sanitised (`entity.ts:386`, `serialize.ts:301-302`, `sanitize.ts:949-954`). Tick-timed comparison style: `collapseTick` in `src/sim/world/departure.ts:1475-1481`. Remove `selfDestructAbandonedShip` from `SET_BUT_CUT_FLAGS` (`responses.ts`) and close E-320; reword ROADMAP SC1 / AI-10 in the same commit (D-02).

---

### `src/app/session/event-router.ts` docked arm (settlement and report)

**Analog:** same file 556-562 and the helpers above it (`unloadHold` 459-465, `checkManifest` 475-482, `payFine` 489-502):
```typescript
      case "docked": {
        unloadHold();
        checkManifest("import");
        payFine();
```
Insert `settleRescues()` before `unloadHold()` (D-12), written like `payFine`: read `ctx.core`, compute with the pure sim function, `commitProfile(...)`, then set `ctx.core.dockReport`. Report text built like `fineReport` (377-410) with `expandComms(key, {}, {strings: comms, systemDescription, systemName, random})`; rescue lines go first, the fine lines after. `dockReport` is cleared in the `launched` arm (`ctx.core.dockReport = null`, line 508) and in `save-controller.ts:694`; Phase 31's rescue line (`event.via === "escapePod"`, 590-600) sits in the same area (31-CONTEXT D-07).

### `src/ui/station-model.ts` / `src/ui/docked.ts` / `src/app/session/context.ts`

**Analog:** `FineReport { lines; status }` and `HomeFineReport` (`station-model.ts:1391-1411`), model build at 1623-1630, `context.ts:243` (`dockReport: FineReport | null`), and the DOM writer `docked.ts:78-150` (`home-report`, `home-report-tag`, `home-report-lines`, a live region updated only on a new `reportKey`). Widen to a docking report whose `status` is optional (rescue-only report has no fine tag).

### `src/ui/crew-name.ts` (NEW)

**Analog:** `src/ui/comms-text.ts` `expandComms` (178) for the description-key walk over compiled `comms.json`. Differs: no `%R`/UI random (anti-pattern); a deterministic walker driven by `genRndNumber` on the crew seed, shared with the sim so legal status and insurance follow the same draw count (T4). `%H` needs a FIDELITY row.

---

### `src/settings/schema.ts` + `src/app/hints.ts` (capsule hint, D-13)

**Analog:** the "altitude" hint added in Phase 30. Append `"capsule"` to `HintId` (schema 39-51) and to the end of `HINT_IDS` (62-75; 13 of `MAX_HINTS_SEEN = 16`, additive, old blobs stay valid; extend the doc comment 54-61). In `hints.ts`, add a field to `HintContext` (116-) such as "a capsule within 25,600 m", a `hintText` case (88-118), and a `take("capsule")` branch in `maybeShow` (the "aegis" branch shows `take` then `markSeen`). Feed the field from `src/app/session/render-driver.ts`. Test: `tests/app/hints.test.ts`.

---

### `src/render/bodies/explosions.ts` (collapse + fragment clouds)

**Analog:** same file, `createExplosionLayer` (420-540). Pool + one InstancedMesh per look, dynamic usage, never culled, preallocated scratch objects, lazy texture via `loadOnce`:
```typescript
  const flash = new THREE.InstancedMesh(geometry, flashMaterial, EXPLOSION_POOL);
  flash.name = "explosionFlash";
  flash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flash.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(EXPLOSION_POOL * 3), 3);
  flash.instanceColor.setUsage(THREE.DynamicDrawUsage);
  flash.frustumCulled = false;
  flash.count = 0;
  flash.visible = false;
  ...
  // Reused for every instance: no allocation per particle.
  const place = new THREE.Vector3();
  ...
  function loadOnce(file: string): THREE.Texture {
    const texture = loadTexture(`${baseUrl}textures/${file}`);
    texture.colorSpace = THREE.NoColorSpace;
    textures.push(texture);
    return texture;
  }
```
Materials: `AdditiveBlending`, `depthWrite: false`, `toneMapped: true`, `fog: false` (461-495). The collapse is one instanced `ShaderMaterial` (shapes `ring`, `rays`, `glint` and the timings from `32-EXPLOSION-MOCKUP.md` `createCollapse`, `FRAGMENT_SHADER`, `uploadSprites`), max 18 sprites, seeded by entity id; check against `src/render/exposure.ts`. Widen `ExplosionAddOptions` (249) rather than a new layer. Load skills `threejs-shaders`, `threejs-performance`. Tests: `tests/render/explosion-layer.test.ts`.

### `src/app/session/event-router.ts` `shipDestroyed` / `wreckExploded` arms

**Analog:** 1160-1192:
```typescript
      case "wreckExploded": {
        const setting = ctx.core.npcTraffic?.wreckageExplosion;
        const scene = ctx.core.scene;
        if (scene !== undefined && setting !== undefined) {
          scene.explosions.add(event.position, event.radius, setting,
            ctx.core.state?.flightTime ?? 0, { flash: false, velocity: event.velocity });
        }
        break;
      }
```
Capsule: pick the collapse by spec key (the first `"escape-capsule"` / `explosionType` consumer in `src`, so update the tripwire in the same commit). Wrecks: read the new render-only `specKey` on `wreckExploded` and the compiled `explosionType` list.

---

### Content build (`tools/oolite-ingest/convert/comms.ts`, `explosions.ts`, `textures.ts`, `debris.ts`)

**Analogs:** `COMMS_ROOT_KEYS` (`comms.ts:55-`, transitive closure from 120); `EXPLOSION_KEYS` (`explosions.ts:49-52`, validation that each texture is in `PARTICLE_TEXTURES` at 183-188); `PARTICLE_TEXTURES` (`textures.ts:434-437`, byte-for-byte copy via `copyNamedTextures`). Add `oolite-particle-blur.png`, `-fragments.png`, `-fragments2.png`; add `oolite-fragment-explosion`, `-b`. Regenerate with `docker compose run --rm assets`; tests `tools/oolite-ingest/convert/{explosions,textures,comms,debris}.test.ts`.

### Licence rows

**Analog:** the two existing particle texture rows: `scripts/vendor-oolite.sh:144-145`, `third_party/oolite/CHECKSUMS.sha256:86-87`, `ASSETS.md:102-103` (vendored-input) and `:313-314` (generated-asset, "byte-identical copy"), `NOTICE:73-74` sentence. Three new textures, two `ASSETS.md` rows each.

---

### `tests/guards/capsule-explosion-tripwire.test.ts`

**Analog:** same file. Rules (a) `"escape-capsule"` literal and (b) `explosionType` outside `src/content/schemas/ship-npc.ts`; rewrite to allow the consuming modules, keep a synthetic failing input per rule, close todo `2026-12-13-capsule-explosion-type` in the same commit (D-09).

## Shared Patterns

### Module header and doc
**Source:** every sim/law file, e.g. `src/sim/law/fine.ts:1-4`, `src/sim/world/crew.ts:1-22`.
```typescript
// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** What it does (REQ-ID): the Oolite rule (`File.m:lines`). */
```
Imports use relative paths with `.js` suffixes; `import type` for types.

### Stateless keyed RNG
**Source:** `src/sim/law/dock-check.ts:92-97`, `src/sim/world/eject.ts:205-207`, `src/sim/rng.ts:170-190`.
**Apply to:** abandon roll and capsule jitter (`abandon`, with a hit ordinal), crew character (`crew`), settlement (new code 20).

### Inline AI delivery
**Source:** `src/sim/world/step.ts:1102` `deliverAiEventNow`, used at `src/sim/combat/step.ts:1153`.
**Apply to:** `shipAttacked` and `shipLaunchedEscapePod` on a ship whose AI is nulled in the same step.

### Text never in the sim
**Source:** `fineReport` (`event-router.ts:377-410`) builds strings in the app from compiled comms; the sim returns numbers.
**Apply to:** rescue lines, scoop messages, crew names.

### Limits and validation
**Source:** `src/sim/world/limits.ts` (constants owned there, never redeclared), `isCrewRecord` in `crew.ts`, `sanitize.ts:949-954`.
**Apply to:** hold crew on load, legal status 0..255, insurance set.

### Render pooling
**Source:** `src/render/bodies/explosions.ts:461-530`: preallocated instanced meshes, no per-frame allocation, lazy textures with `NoColorSpace`.
**Apply to:** the collapse mesh and the per-texture fragment clouds; browser spec checks `window.__wegolite.calls` against `DRAW_CALL_BUDGET`.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| collapse `ShaderMaterial` (inside `explosions.ts`) | render shader | streaming | no custom-shader explosion exists; use `32-EXPLOSION-MOCKUP.md` (`createCollapse`, `FRAGMENT_SHADER`) as the source |
| crew name walker (`src/ui/crew-name.ts` + shared sim walker) | utility | transform | `comms-text.ts` uses UI random; a seed-driven `gen_rnd_number` expander is new; port from `OOStringExpander.m` / `OOCharacter.m` |

## Metadata

**Analog search scope:** `src/sim/{world,combat,law,ai/priority,npc}`, `src/app/session`, `src/app/hints.ts`, `src/settings`, `src/ui`, `src/render/bodies`, `tools/oolite-ingest/convert`, `tests/{guards,sim,app,render,e2e,oracles}`, licence files.
**Files scanned:** about 30.
**Pattern extraction date:** 2026-12-19.
