---
phase: 25-police-legal-status-bounty-and-rating
plan: 17
subsystem: render/bodies, sim/world/contacts, app/session, tools/oolite-ingest
tags: [flashers, police, render, instancing, draw-calls, fidelity]
status: complete
requires:
  - 25-07 (Entity.lightsActive and configurationLightsOn/Off)
  - 25-15 (populated police fly their trees)
  - 25-16 (NpcContact.hostile)
provides:
  - the eight flasher lists of viper, viper-interceptor and viper-pursuit in the GLB scene extras
  - NpcContact.lights, set exactly for a ship whose lightsActive is set
  - createNpcFlashers, one instanced mesh for every lit NPC ship's lights
  - probe world.npcFlashers
affects:
  - every frame with NPC traffic (one extra draw call while any police lamp is lit)
  - the three Viper GLBs and their ASSETS.md hashes
tech-stack:
  added: []
  patterns: [one instanced light mesh for all lit ships, camera-relative float64 offsets written to float32, nearest-first fill to a fixed capacity]
key-files:
  created:
    - src/render/bodies/npc-flashers.ts
    - tests/render/npc-flashers.test.ts
    - tests/e2e/police-flashers.spec.ts
  modified:
    - tools/oolite-ingest/convert/glb.ts
    - tools/oolite-ingest/convert/glb.test.ts
    - public/models/viper.glb
    - public/models/viper-interceptor.glb
    - public/models/viper-pursuit.glb
    - src/content/generated/manifest.json
    - ASSETS.md
    - src/sim/world/contacts.ts
    - src/render/bodies/flashers.ts
    - src/render/system-scene.ts
    - src/app/session/render-driver.ts
    - src/app/session/probe-publisher.ts
    - src/app/probe.ts
    - tests/sim/world/contacts.test.ts
    - tests/app/dispose.test.ts
    - tests/app/session/render-driver.test.ts
    - tests/app/session/probe-publisher.test.ts
    - tests/fixtures/probe-shape.json
    - docs/PERFORMANCE.md
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
  deleted:
    - tests/guards/npc-flashers-tripwire.test.ts
decisions:
  - Every lit ship's lights are one instanced mesh and one draw call, with the station batch's shader, wave, colours, fade and session flasher clock; FIDELITY E-225 is faithful with that remark.
  - The layer fills nearest ship first up to 2,048 lights (eight for each of the world's 256 entities); each ship fades by its own distance.
  - A malformed light list is refused by name, logged once, and the hull is drawn without lights.
metrics:
  duration: about 2.5 h
  completed: 2026-12-09
actuals:
  tokens: 41700
  tasks: 3
  commits: 6
plan_head_before: 373fd24cdd39bfd01ef6b39c86085037bfe28632
plan_head_after: 7a345c7237d9ff9f7371b7f09af6f4dc9f6f97b1
---

# Phase 25 Plan 17: Police Viper flashers Summary

Police Vipers now show Oolite's eight purple and magenta flashers whenever the police AI has their lamps lit. The converter compiles the light lists into the three Viper GLBs, the contacts carry the `lightsActive` switch, and one instanced mesh draws every lit ship's lights in a single draw call.

## What was built

- **Task 1 (tracer):**
  - The converter's single-mesh path writes `extras.oolite.flashers[key]` (`singleMeshExtras` in `tools/oolite-ingest/convert/glb.ts`), and the content build regenerated `viper.glb`, `viper-interceptor.glb` and `viper-pursuit.glb`.
  - `NpcContact.lights` is `true` exactly for a ship whose lamps are lit.
  - `createNpcFlashers` draws the lights with the shaders exported from `flashers.ts`. Its mesh is additive, tone-mapped and not frustum-culled.
  - The system scene owns the layer and disposes it.
  - The render driver updates the layer after the NPC layer, on the station flashers' clock.
  - The tripwire guard was deleted.
- **Task 2:**
  - Lit ships are drawn nearest first up to `NPC_FLASHER_CAPACITY` (2,048); past it the farthest ships drop.
  - Each ship fades by its own distance; a size-6 light is gone at about 13.4 km, and the mesh hides when no light is left.
  - A malformed list is refused by name once, and that hull is drawn without lights.
  - The probe reports the drawn count as `world.npcFlashers`.
- **Task 3:**
  - New browser spec `tests/e2e/police-flashers.spec.ts`:
    - It Continues an in-flight save at epoch 0 in Leesti (`g0-s55`), with the player at rest 4 km on +x from the first police Viper of the populated world.
    - The spec checks that this pose matches `censusWorld(Leesti, 0)`.
    - A fugitive (status 64) sees the lamps lit within the police list's 20 s reconsider, all eight on each Viper, and the settled draw calls stay within 80.
    - A clean commander at the same spot sees 0 lights over the same ticks.
  - Records updated:
    - FIDELITY E-225 is `faithful`.
    - The PROJECT.md Key Decisions row is amended.
    - The todo moved to completed, with a closing note.
    - The PERFORMANCE table has a new column and a police row.
    - CHANGELOG has an Added entry.

The pose came from a Node search on the production populator. I wrote an in-flight Continue twin (`resetForRestore(0)`, `resume`, `createSystemPopulate` with the AI on, `stepSim` with the session's step options) as a scratch script outside the repository:

- **Leesti:** police Viper 0 lit its lamps on tick 23, with up to 3 lit ships within 12 km over 20 s. At status 0, nothing was lit in 7,200 ticks, and the player survived.
- **Lave:** the station patrol lit only at tick 3,188.
- **Diso and Zaonce:** police at the tried pose lit nothing within 60 s.

## Draw calls against the 80-call budget

Remote test machine, browser-test bundle, SwiftShader counts, snapshot `f322a9e5`:

| Scene (annotation) | Calls | Triangles | Budget 80 |
| --- | --- | --- | --- |
| Leesti police fight, lamps lit, 24 lights (`police-flashers`) | 26 | 69 602 | within |
| Full anarchy, worst case (`anarchy-worst-case`) | 40 | 92 687 | within |
| Full anarchy, after the kill (`anarchy-after-kill`) | 42 | 93 175 | within |
| Full anarchy, with pods | 42 | 94 735 | within |
| Qudira, before the kill (`population-anarchy-before-kill`) | 33 | 132 469 | within |
| Qudira, after the kill (`population-anarchy-after-kill`) | 36 | 132 977 | within |

The anarchy specs fly no police with lamps lit, so their counts equal the 22.3 head's.

## Checks (all real results)

| Check | Where | Commit | Result |
| --- | --- | --- | --- |
| Targeted Task 1 run (glb.test, contacts, tests/render, render-driver, tests/guards) | local Docker | b02fd5ce | 79 files, 1,528 tests passed |
| compliance-assets, compliance, dispose | local Docker | b02fd5ce | 57 passed |
| `assets:check` | local Docker | b02fd5ce | no drift |
| `vitest run tests/render tests/app` | local Docker | 45544f38 | 84 files, 2,112 tests passed |
| typecheck, lint | local Docker | each task | clean |
| police-flashers, anarchy, population-anarchy and probe-shape specs | remote | f322a9e5 | 11 passed |
| `verify` | remote | 7a345c72 | exit 0 (485 files: 484 passed, 1 skipped; 16,285 tests passed, 173 skipped; e2e smoke 28 passed) |
| `test:acceptance` (20 seeds) | remote | 7a345c72 | 21 passed |
| Full unit suite | remote | 7a345c72 | exit 0 (485 files: 484 passed, 1 skipped; 16,285 tests passed, 173 skipped) |
| FIDELITY contract (`OOLITE_SRC=/oolite`, 7437f22) | local Docker | working tree = 7a345c72 | 24 passed |

## TDD Gate Compliance

- **Task 1:** RED `f8f231be` (`.gsd/tdd-evidence/25-17/red-task1.json`, RED_EVIDENCE_OK), then GREEN `b02fd5ce`.
- **Task 2:** RED `a2a8ce18` (`red-task2.json`, RED_EVIDENCE_OK). The target "should put out a size-6 light 13.5 km away and hide the mesh when no light is left" failed with 8 lights where 0 were expected. GREEN is `45544f38`.
- No refactor commit was needed.
- Task 3 is not TDD (`type="auto"`).

## Deviations from Plan

1. **[Rule 3] Provenance files outside the list.**
   - `ASSETS.md` (rows of the three Viper GLBs: new sha256 values and the note "flasher subentities compiled into the scene extras") and `src/content/generated/manifest.json` changed with the converter run.
   - The GLBs come only from `docker compose run --rm assets`. Their bytes changed:

     | GLB | Bytes before | Bytes after |
     | --- | --- | --- |
     | `viper.glb` | 78,044 | 79,076 |
     | `viper-interceptor.glb` | 84,464 | 85,508 |
     | `viper-pursuit.glb` | 78,100 | 79,140 |

   - A test proves the mesh and textures are unchanged against a build without the lights.
   - NOTICE is generic and did not change. `assets:check` shows no drift.
2. **[Rule 3] `tests/fixtures/probe-shape.json` instead of `tests/e2e/probe-shape.spec.ts`.** The pinned probe shape gained `"npcFlashers": "number"` in all six world objects. The spec itself needed no change and passed on the remote.
3. **[Rule 1] The lights' list read.** In Task 1 an unreadable list threw out of the frame. Task 2 now catches it, as T-25-46 asks.

## Notes for later plans

- **E-225 is `faithful`, as the plan asks, but please check it.** The row's mechanic is the eight lights per Viper and the AI's switch. How each light is drawn (shared shader, procedural `(1 - r)^2` mask in place of `oolite-particle-blur.png`, full-detail fade scale, a malformed list refused whole) is E-214's. E-214 is a `divergence`, and the E-225 text says those differences apply. If reviewers want E-225 to be a divergence that cites E-214's Key Decisions row instead, it is a one-cell change.
- **Remote GPU check is pending, for the phase check.** In a police fight: the lights should sit on the hull, blink purple and magenta, and go out after the fight. The 30 s fight frame-time sample should have p95 ≤ 16.7 ms.
- **The spec's pose depends on the epoch-0 Leesti world.** A change to the populator or to the Leesti police groups breaks the `censusWorld` assertion first, with a clear message. Rerun the Node search when that happens: the twin is described in the spec header.
- **The layer's distance is measured from the camera position the render driver passes.** In external views, lights fade by distance to the camera, which matches Oolite's eye-based fade.

## Known Stubs

None.

## Threat Flags

None. The only new input is the GLB extras list, already in the threat model (T-25-46), and it is mitigated.

## Self-Check: PASSED

- Files exist: `src/render/bodies/npc-flashers.ts`, `tests/render/npc-flashers.test.ts`, `tests/e2e/police-flashers.spec.ts`, `.planning/todos/completed/2026-11-29-police-viper-flashers.md`.
- `tests/guards/npc-flashers-tripwire.test.ts` is absent, as intended.
- Commits in history: f8f231be, b02fd5ce, a2a8ce18, 45544f38, f322a9e5, 7a345c72.
- Acceptance greps:
  - `rg -c "are not drawn \(Phase 22.3" FIDELITY.md` finds 0.
  - `rg -c "police-flashers" docs/PERFORMANCE.md` finds at least 1.
  - The todo is present under completed.
