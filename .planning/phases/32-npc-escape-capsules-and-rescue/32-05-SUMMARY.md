---
phase: 32-npc-escape-capsules-and-rescue
plan: 05
subsystem: render
tags: [explosions, instancing, draw-calls, wrecks, fragments, fidelity, tripwire]

requires:
  - phase: 32-01
    provides: the vendored fragment textures, the two compiled fragment settings, explosionType on the debris records, specKey on wreckExploded, the tripwire's rule (b) allowing the two schemas
  - phase: 32-04
    provides: the collapse layer inside the explosion layer and the rewritten capsule tripwire
provides:
  - one cloud InstancedMesh per particle texture in src/render/bodies/explosions.ts, made on the first add that names the texture
  - TrafficContent.explosionSettings (every compiled setting by key)
  - the wreckExploded arm drawing each wreck model's Oolite explosion_type
  - the tripwire's rule (b) allowing src/app/session/event-router.ts as the one reader
  - tests/contract/wreck-explosions.test.ts
  - FIDELITY E-150 faithful, E-84 narrowed, the PROJECT.md wreck row amended
  - todo 2026-12-16-explosion-fragment-sprites completed
affects: [32-13, explosions, heat-and-damage-sparks]

actuals:
  tokens: 38700
  tasks: 3
  commits: 3

plan_head_before: 4cee89eba861d385a931e5a52dd0ea59f51831ee
plan_head_after: 7b3f6af672dd391ce54f0c2ee928fb9803d7416f

tech-stack:
  added: []
  patterns:
    - "A render layer keeps one InstancedMesh per texture, made lazily, with its instance buffers allocated once and a per-slot index into the mesh list"

key-files:
  created:
    - tests/contract/wreck-explosions.test.ts
  modified:
    - src/render/bodies/explosions.ts
    - src/app/session/traffic.ts
    - src/app/session/event-router.ts
    - tests/guards/capsule-explosion-tripwire.test.ts
    - tests/render/explosion-layer.test.ts
    - tests/app/session/event-router-wreck.test.ts
    - tests/app/session/traffic.test.ts
    - CHANGELOG.md
    - FIDELITY.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-12-16-explosion-fragment-sprites.md

key-decisions:
  - "Each listed setting of a wreck is added with its list index as the seed variant, so the cloud and the fragments of one wreck draw different particles; index 0 keeps Phase 29's wreckage-cloud particles"
  - "A wreck record with no list (null) or no record keeps Phase 29's wreckage cloud; an empty list draws nothing, as Oolite's loop over an empty explosion_type does"
  - "The cloud meshes are named explosionCloud:<texture file>; the flash and collapse meshes are made at creation, the cloud meshes on first use"
  - "The PROJECT.md wreck row keeps its title, which row 333 cites; its body states each model's own explosions"

patterns-established:
  - "Per-texture lazy InstancedMesh under a fixed slot pool: the draw-call bound follows from the compiled catalogue's textures"

requirements-completed: [AI-17]

coverage:
  - id: D1
    description: "The explosion layer draws one cloud mesh per particle texture, made on the first add that names it, loading each texture once and never at cold start"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/render/explosion-layer.test.ts#createExplosionLayer: one cloud mesh per particle texture (Phase 32, D-07)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/budget.spec.ts and tests/e2e/traffic.spec.ts (cold-start texture guards), remote"
        status: pass
    human_judgment: false
  - id: D2
    description: "Each of the five wreck models draws exactly its Oolite explosions (cloud and/or fragments), without a flash, drifting with the wreck"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/app/session/event-router-wreck.test.ts#a wreck draws the explosions its model lists in Oolite (Phase 32, D-08)"
        status: pass
      - kind: unit
        ref: "tests/contract/wreck-explosions.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "The layer draws at most 5 meshes with every texture, the flash and the collapse live, 2 for a ship's explosion alone, and allocates no instance buffer over 600 updates"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/render/explosion-layer.test.ts#createExplosionLayer: the draw-call bound and no per-frame allocation (Phase 32, D-07, T-32-12)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/capsule-collapse.spec.ts, tests/e2e/combat.spec.ts (DRAW_CALL_BUDGET), remote"
        status: pass
    human_judgment: false
  - id: D4
    description: "The capsule tripwire allows the router as the one reader of explosionType and still fails on any other file"
    verification:
      - kind: unit
        ref: "tests/guards/capsule-explosion-tripwire.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "The fragment sprites look right in the game (colour, size, timing against Oolite)"
    verification: []
    human_judgment: true
    rationale: "No screenshot or pixel evidence is accepted (PROJECT.md D-08); the look of the fragments against Oolite is a visual judgement"

duration: 107min
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 05: Wreck fragment explosions Summary

**Burning wrecks draw their model's own Oolite explosions (wreckage cloud, fragments, fragments b) through one lazily made cloud InstancedMesh per particle texture, bounded at 5 draw calls.**

## Performance

- **Duration:** 107 min (most of it the remote gates)
- **Started:** 2026-12-20T12:39:11Z
- **Completed:** 2026-12-20T14:26:21Z
- **Tasks:** 3
- **Files modified:** 12

## Accomplishments

- `src/render/bodies/explosions.ts`: the single cloud mesh is replaced by a list of cloud meshes, one per particle texture (`explosionCloud:<file>`), each made on the first add whose setting names it (texture loaded once, `NoColorSpace`, buffers for the whole pool, hidden with count 0 until used). A slot keeps the index of its texture's mesh; `update` fills each mesh from its own slots; `clear` and `dispose` cover every mesh. The header now describes colour sprites (RGB and RGBA fragments) beside the greyscale cloud mask.
- `TrafficContent.explosionSettings`: every compiled setting by key.
- The router's `wreckExploded` arm finds the wreck's debris record by `specKey` and adds each listed setting with no flash, the wreck's velocity and its list index as the seed variant; no record or no list keeps Phase 29's wreckage cloud; an uncompiled key is skipped.
- The capsule tripwire's rule (b) allows `src/app/session/event-router.ts` (the schemas and the readers), checks that the router still reads the token, and still fails on a synthetic read in `src/render/bodies/explosions.ts` (R1-14).
- `tests/contract/wreck-explosions.test.ts`: the wreck records list only compiled settings; the barrel and the alloy list only Oolite builtins (R1-3).
- FIDELITY E-150 is now `faithful` (its single-cloud divergence is gone); E-84 names what still draws no fragments (the wreckage chunks, `explosions.plist:47-76`, and the hull sparks, `explosions.plist:78-98`, `Universe.m:5528-5536`). The PROJECT.md wreck row states each model's explosions. The todo is completed.

## Task Commits

1. **Task 1 (tracer): a wreckage-component wreck shows its cloud and its fragments** - `4e9b9e6d` (feat), with the tripwire and the CHANGELOG line in the same commit (R1-14, R1-19)
2. **Task 2: all five wreck models, the draw-call bound and the per-frame allocation check** - `1569679c` (test)
3. **Task 3: E-150, E-84, the PROJECT.md wreck row and the todo** - `7b3f6af6` (docs)

## Verification

- Task verifies (local Docker): the targeted Vitest sets of all three tasks, `lint` and `typecheck` exit 0.
- Guard mutations, run and reverted: the router removed from rule (b) fails the tree case on `src/app/session/event-router.ts:1200`; every setting routed to the first cloud mesh fails the texture-routing cases; the contract checking every record against the compiled settings fails on the barrel and the alloy.
- Acceptance greps: `explosionType` in the router 1; the router named in the tripwire 4; `oolite-particle-fragments` in `explosions.ts` none; `Wegolite has no fragment sprites` in FIDELITY.md and PROJECT.md 0; `more-wreckage[2345]|wreckage-component` in the router test 16; `oolite-builtin-` in the contract 6.
- Remote (snapshot `7b3f6af6`): full Vitest 576 files passed, 1 skipped; `capsule-collapse`, `combat`, `budget` and `traffic` specs 11 passed; `verify` exit 0; `verify-full` exit 0 (232 Chromium tests, the seam specs and the production smoke passed).
- Preservation gate with `PLAN_START=4cee89eb`: no change under `package.json`, `package-lock.json`, `src/sim`, `tests/golden`, `collapse.ts` or `exposure.ts`. No hash moved, no re-pin.
- No acceptance run is due: nothing under `src/sim/**` changed.

## Decisions Made

See `key-decisions`. The seed variant per listed setting is the one addition beyond the plan's wording: without it the cloud and the fragments of one wreck would draw their particles along the same random directions, since both seeds come from the same position and radius.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Stale FIDELITY anchor in the edited E-84 row**
- **Found during:** Task 3
- **Issue:** E-84's Wegolite cell pointed at `src/render/bodies/explosions.ts:135`, no longer `EXPLOSION_MAX_PARTICLES` (it was already off before this plan, and Task 1 moved the line again).
- **Fix:** the anchor now names line 166, the constant's line.
- **Files modified:** FIDELITY.md
- **Committed in:** `7b3f6af6`

**2. [Test update] Existing layer cases that read the cloud mesh before any add**
- **Found during:** Task 1
- **Issue:** with the cloud mesh made on first use, cases that read it before an add (or after a skipped add) had no mesh to read, and the case that expected a second texture to draw with the first now contradicts D-07.
- **Fix:** those cases add first or assert that no cloud mesh exists; the draw-object count before any add is 2 (flash, collapse), 3 after the first; the second-texture case now uses the wreckage setting, which shares cloud2.
- **Committed in:** `4e9b9e6d`

---

**Total deviations:** 2 (1 Rule 1, 1 test update forced by the planned behaviour change). **Impact:** none on scope.

Task 2 was marked `tdd="true"`; its cases passed at once because Task 1 already delivered the behaviour, so no layer fix was needed (the plan said to fix the layer only where a case shows a defect).

## Issues Encountered

None.

## Deferred Items (out of scope, not fixed)

- PROJECT.md row "Explosions and debris live only in the render layer" (line 333) still says "2 draw calls at most" for the explosion layer; it is now at most 5 (three cloud textures, the flash and the collapse). The plan forbade touching any other PROJECT.md row.
- FIDELITY.md anchors `src/render/bodies/explosions.ts:138` (the flash row) and `:802` (the tone-map colour row) were already stale before this plan and are further off now; only E-84, the row this plan edits, was fixed.

## Next Phase Readiness

Plan 32-13's FIDELITY rows and any later explosion work (`2026-12-13-heat-and-damage-sparks`) can reuse the per-texture meshes: a new setting with a new texture gets its own mesh with no layer change.

## Self-Check: PASSED

---
*Phase: 32-npc-escape-capsules-and-rescue*
*Completed: 2026-12-20*
