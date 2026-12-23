---
phase: 34-snapshot-v7-save-v8-and-content
plan: 11
subsystem: content
tags: [missile, content-build, glb, octree, exhaust, schema, licensing]

requires:
  - phase: 34 plan 10
    provides: the two missile models, their diffuse textures and the exhaust texture in the vendored copy
provides:
  - "src/content/generated/ships-missiles.json and ships-missile-hulls.json: the records and the octrees of the standard and the hardened missile"
  - "loadMissileCatalogue and loadMissileHulls, two lazy loaders that nothing imports yet"
  - "missile.glb, ecm-proof-missile.glb, their textures and the byte copy of the exhaust texture"
  - "ExhaustPlumeSchema and exhaustExtra, shared with plan 34-12"
affects: [34-12, 34-13, 34-14, phase-35, phase-41]

estimate:
  tokens: 100000
  tasks: 3
actuals:
  tokens: 30323
  tasks: 3
  commits: 4
plan_head_before: dda3ca3656311c399f6a3da65e64f5e6c6355cad
plan_head_after: 40ac5af961692243a2df65c8ebb90de1fbc66157

tech-stack:
  added: []
  patterns:
    - "A catalogue of fixed members is an ordered tuple of strict objects, each key tied to its own type and answer"
    - "compileShipHulls and emitShipHulls take the output path, so a second hull file needs no second converter"

key-files:
  created:
    - src/content/schemas/exhaust.ts
    - src/content/schemas/ship-missile.ts
    - src/content/ships-missiles.ts
    - tools/oolite-ingest/convert/exhaust.ts
    - tools/oolite-ingest/convert/missiles.ts
    - tools/oolite-ingest/convert/missiles.test.ts
    - tests/content/ships-missiles.test.ts
    - src/content/generated/ships-missiles.json
    - src/content/generated/ships-missile-hulls.json
    - tests/golden/content/ships-missiles.json
    - tests/golden/content/ships-missile-hulls.json
    - public/models/missile.glb
    - public/models/ecm-proof-missile.glb
    - public/textures/oolite_missile_diffuse.webp
    - public/textures/oolite_missile_diffuse_emissive.png
    - public/textures/oolite_missile_hardhead_diffuse.webp
    - public/textures/oolite_missile_hardhead_diffuse_emissive.png
    - public/textures/oolite-exhaust-blur.png
  modified:
    - src/content/types.ts
    - tools/oolite-ingest/generate.ts
    - tools/oolite-ingest/convert/dat.ts
    - tools/oolite-ingest/convert/glb.ts
    - tools/oolite-ingest/convert/textures.ts
    - tools/oolite-ingest/convert/ship-hulls.ts
    - tests/golden/content/ships.json
    - tests/guards/capsule-explosion-tripwire.test.ts
    - ASSETS.md
    - NOTICE

key-decisions:
  - "Figures are stored as float32, as Oolite's GLfloat parameters hold them: blastShaping is 0.10000000149011612"
  - "A warhead figure of 0 fails the build too, because Oolite's missile script tests truthiness and would use its fallback"
  - "The flight and energy figures have no default either; a missing one fails the build with the key named"

requirements-completed: [DATA-19]

coverage:
  - id: D1
    description: "Both missiles compile from the vendored shipdata.plist with Oolite's figures, and a missing or swapped value fails the build with the key named"
    requirement: DATA-19
    verification:
      - kind: unit
        ref: "tools/oolite-ingest/convert/missiles.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The models, textures, hulls and the exhaust copy are built, byte-stable, with a provenance row each"
    requirement: DATA-19
    verification:
      - kind: unit
        ref: "tools/oolite-ingest (glb, textures, ship-hulls, ship-mass, ships tests), tests/compliance-assets.test.ts, tests/compliance.test.ts"
        status: pass
      - kind: other
        ref: "npm run assets:check"
        status: pass
    human_judgment: false
  - id: D3
    description: "The lazy loaders validate both files, and nothing imports them yet"
    requirement: DATA-19
    verification:
      - kind: unit
        ref: "tests/content/ships-missiles.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "No behaviour golden, fixture or hash literal moved; of the content goldens only ships.json changed, by the two names"
    requirement: DATA-19
    verification:
      - kind: other
        ref: "sha256sum -c of the three baseline files; diff of the hash-literal inventory"
        status: pass
      - kind: unit
        ref: "full Vitest suite on test-machine at 40ac5af9"
        status: pass
    human_judgment: false

duration: 64min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 11: Missile Catalogue, Models and Hulls Summary

**The standard and the hardened missile are compiled from Oolite's own data into a lazy catalogue of their own, with models, textures, octrees and the exhaust texture built beside them; nothing loads any of it until Phase 35.**

## Performance

- **Started:** 2026-12-23T17:02Z
- **Completed:** 2026-12-23T18:06Z
- **Duration:** 64 min, of which the two remote runs and the wait for the shared machine took about 35 min
- **Tasks:** 3
- **Start commit (`$START`):** `dda3ca3656311c399f6a3da65e64f5e6c6355cad`

## The two records

Both share every flight and warhead figure: top speed 750, thrust 250, pitch 8, roll 10, energy 5 with no recharge, blast 180 over 32.5 m with shaping 0.1, proximity 25, range 30000, exhaust scale (2, 2, 1.5).

| | `missile` | `ecm-proof-missile` |
|---|---|---|
| Type | `EQ_MISSILE` | `EQ_HARDENED_MISSILE` |
| E.C.M. answer | `explode` | `hardened` |
| Model | `oolite_missile.dat`, 190 faces | `oolite_missile_hardhead.dat`, 358 faces |
| Mass | 525.3114013671875 | 1015.2537841796875 |
| Collision radius | 10.50429916381836 | 10.048323631286621 |
| Exhaust point | (0, 0.32581, -9.87154) | (0, 0, -8.36243) |
| Octree depth | 4 | 4 |

## Verification

| Check | Result |
|-------|--------|
| Task 1: `missiles.test.ts`, `capsule-explosion-tripwire.test.ts`, `v26-seams-tripwire.test.ts` | 72 tests passed |
| Task 2: `tools/oolite-ingest` and the two compliance files | 30 files, 1082 tests passed |
| `assets:check` | no differences |
| Two missile records; two entries newly `modelVendored` in `ships.json` | 2 and 2 |
| Task 3: `ships-missiles.test.ts`, `ships-debris.test.ts`, `tests/guards` | 52 files, 761 tests passed |
| `tests/content` after the comment fix | 14 files, 289 tests passed |
| `typecheck`, `lint` | exit 0 at `40ac5af9` |
| Baseline `goldens`, `fixtures` | all verify |
| Baseline `content-goldens` | one failed line, `tests/golden/content/ships.json`, as planned; its diff is the two added names |
| Hash-literal inventory | no baseline line gone, 157 lines in both |
| Full suite on test-machine, first run | snapshot `8071dd79`, exit 1, 652 s: 1 test failed, 20144 passed, 184 skipped (see Deviations) |
| Full suite on test-machine, last code commit | snapshot `40ac5af9`, exit 0, 739 s: 612 files passed and 1 skipped, 20145 tests passed and 184 skipped; `sun-close-replay` 1 file, 348 tests passed |

No browser test was run: no browser code changed and nothing loads the new files.

## Task Commits

1. **Task 1: Schemas and converter** - `54f9409e` (feat)
2. **Task 2: Models, textures, hulls and the exhaust copy** - `c749bf08` (feat)
3. **Task 3: Lazy loaders** - `8071dd79` (feat), `40ac5af9` (fix)

## Decisions Made

The three key decisions above. The catalogue schema is an ordered tuple, so a missing, repeated or third record is refused as well as a swapped one.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] A doc comment tripped the boot-path guard**
- **Found during:** the first full remote run, after Task 3
- **Issue:** `tests/content/ships-hulls.test.ts` counts any mention of the file name `ships-hulls.json` in `src/` as an import. The new loader's doc comment named it.
- **Fix:** reworded the comment; the guard is unchanged.
- **Files modified:** `src/content/ships-missiles.ts`
- **Commit:** `40ac5af9`

### Differences from the plan's file list

- `atlas.test.ts` and `texture-encode.test.ts` needed no change: they list no missile key, and the missiles have no normal or specular map.
- The two generated JSON files have a NOTICE paragraph but no ASSETS.md row, like `ships-npc.json`, `ships-hulls.json` and `ships-debris.json`.

## Issues Encountered

The plan's Task 3 check runs only two content test files, so it could not see the guard failure above; the full suite did.

No advisor model was available to this executor, so none was consulted.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- **Plan 34-12:** `exhaustExtra(key, extras)` returns an empty list for a ship without `exhaust`; the caller or its schema decides whether that is allowed. The missile schema requires at least one plume.
- **Phase 35:** the first importer of `loadMissileCatalogue` or `loadMissileHulls` changes the importer list in `tests/content/ships-missiles.test.ts`, adds `ships-missiles` and `ships-missile-hulls` to the lazy-chunk pattern of `tests/e2e/budget.spec.ts`, and owes the prefetch while docked (D-14).
- **Phase 41:** the exhaust texture is `public/textures/oolite-exhaust-blur.png`, listed in `EXHAUST_TEXTURES` and not in the particle textures. Each missile's glow colour is in its GLB's material extras, as for the other hulls.
- **Plan 34-14:** the content-golden baseline now fails for `ships.json` only; `ships-npc.json` still verifies.
- DATA-19 is not finished here; the later content plans carry the rest.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*

## Self-Check: PASSED

- FOUND: every file listed under `created`
- FOUND: commits 54f9409e, c749bf08, 8071dd79, 40ac5af9
