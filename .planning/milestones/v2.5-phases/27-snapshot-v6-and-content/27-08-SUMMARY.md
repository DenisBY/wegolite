---
phase: 27-snapshot-v6-and-content
plan: 08
subsystem: content
tags: [npc-catalogue, escape-capsule, doppelganger, content-build, tripwire]
status: complete
requires:
  - 27-02 (crew record, heat insulation and the v6 snapshot)
  - 27-07 (vendored capsule model and textures; hasEscapePod and heatInsulation on every record)
provides:
  - escape-capsule NPC record and GLB (D-08)
  - cobra3-player doppelganger record and GLB (D-09)
  - capsule explosion tripwire and the Phase 32 todo
affects:
  - 27-09 (first-load numbers and anarchy counts to record in docs/PERFORMANCE.md)
  - Phase 32 (capsule spawning, explosion_type)
tech-stack:
  added: []
  patterns: [source-token tripwire with synthetic cases, catalogue pins taken from regenerated files]
key-files:
  created:
    - public/models/cobra3-player.glb
    - public/models/escape-capsule.glb
    - public/textures/oolite_escape_capsule_diffuse.webp
    - public/textures/oolite_escape_capsule_diffuse_emissive.png
    - public/textures/oolite_escape_capsule_normal.webp
    - public/textures/oolite_escape_capsule_specular.webp
    - tests/sim/world/capsule-records.test.ts
    - tests/guards/capsule-explosion-tripwire.test.ts
    - .planning/todos/pending/2026-12-13-capsule-explosion-type.md
  modified:
    - tools/oolite-ingest/convert/npc-ships.ts
    - tools/oolite-ingest/convert/glb.ts
    - tools/oolite-ingest/convert/textures.ts
    - tools/oolite-ingest/convert/dat.ts
    - src/content/generated/ships-npc.json
    - src/content/generated/ships-hulls.json
    - src/content/schemas/explosion.ts
    - ASSETS.md
    - NOTICE
decisions:
  - "cobra3-player owns its own GLB (cobra3-player.glb): each EMITTED_ENTRIES row has one owner list, compileNpcShips needs [key], and cobra3.glb stays the player's unmerged build, byte-identical"
  - "resolveReferencedTextures walks the distinct owner keys once, so cobra3-player's two GLB rows do not double its texture references"
  - "The capsule's MODEL_BOUNDS row in dat.ts is measured from the vendored .dat (spans 7.15892 x 7.55275 x 6.16592)"
metrics:
  duration: 55min
  completed: 2026-12-14
estimate:
  tokens: 110000
  tasks: 3
actuals:
  tokens: 37757
  tasks: 3
  commits: 2
plan_head_before: 62b13165c5ac2fe0bda150e2e787a7c495a2b615
plan_head_after: be4e7623fb675e13c300b12618e049887c9cf3df
---

# Phase 27 Plan 08: The escape capsule and the cobra3-player doppelganger in the NPC catalogue Summary

The escape capsule (D-08: a CLASS_CARGO ship carrying its authored explosion_type) and the player's Cobra Mk III doppelganger (D-09: hasEscapePod 0.95) are now compiled NPC records with their own GLBs. That makes 31 records and 32 hull keys on 20 hulls. Both spawn and round-trip through the v6 snapshot with equal hashes, the populator never draws either one, and a tripwire covers the capsule's explosion until Phase 32. No behaviour hash, twin hash or census moved.

Start commit: 62b13165c5ac2fe0bda150e2e787a7c495a2b615
Last code commit: be4e7623fb675e13c300b12618e049887c9cf3df

## Commits

| Task | Commit | Description |
| ---- | ------ | ----------- |
| 1 + 2 | 7735b1144f51d73feaac0d791ef8848f4625796a | compile both records, the D-12 guard revision, the assets, ship facts, the explosion clause and every catalogue pin (one commit, R2-3) |
| 3 | be4e7623fb675e13c300b12618e049887c9cf3df | capsule-records test, capsule-explosion tripwire, Phase 32 todo |

Task 1 made no commit of its own. Exactly one commit of this plan touches the catalogue paths, so there is no RED, GREEN or fix commit: `git rev-list --count --no-merges 62b13165..be4e7623 -- tools/oolite-ingest/convert tests/content src/content/generated` = 1.

## What was built

- **NPC_SHIP_KEYS** gains `cobra3-player` (after `cobra3-pirate`) and `escape-capsule` (after `cobramk1-alt`), keeping code-unit order. The doc covers the Phase 32 hand-offs: no capsule may be ejected from the doppelganger, and the capsule's `oolite-shuttleAI.js` has no ported tree, so a spawned capsule is a traffic-run R1 trigger.
- **Compiled records** (from `docker compose run --rm assets`):
  - escape-capsule: CLASS_CARGO, maxEnergy 25, recharge 2, speed 50, thrust 5, no hyperspace motor, hasEscapePod 0, heatInsulation 1, explosionType [slowcloud, fastspark, flash], mass 618.8812255859375, radius 5.892836570739746.
  - cobra3-player: traderAI, PULSE laser forward, roles [player], hasEscapePod fround(0.95), heatInsulation 1, with the Cobra Mk III's mass and radius.
- **Assets**: `escape-capsule.glb`, `cobra3-player.glb` (it shares cobra3-trader's atlas), and the capsule's three WebP maps plus its baked emissive PNG. `public/models/cobra3.glb` is byte-identical (checked in the combined commit). No new atlas file was made.
- **D-12**: the forbidden-role set in `npc-ships.test.ts` no longer holds `escape-capsule`. A comment names the decision, and a new assertion checks that only the escape-capsule record carries that role.
- **explosion.ts**: the hull clause now says every hull but the escape capsule leaves `explosion_type` unset. It names the todo and says the default cloud plus flash is what the render draws for every hull.
- **ASSETS.md**: six generated-asset rows with SHA-256. **NOTICE**: names the capsule GLB and its four textures as derived from the vendored capsule files, and the doppelganger GLB as derived from `oolite_cobra3.dat`.
- **Task 3**:
  - `tests/sim/world/capsule-records.test.ts`: the capsule spawns with kind ship, role escape-capsule, CLASS_CARGO, slaves 1 and a crew. Its hash line carries `crew:` and no `ins:`. It round-trips, and a fast-check property (seed 0x2708, 200 runs) round-trips every valid crew record. cobra3-player spawns and round-trips, and no Entity key names a model or GLB. The populator draws neither key over 20 Lave seeds or in the first system of each of the eight galaxies, and a non-vacuity check confirms both keys are among the records offered.
  - `tests/guards/capsule-explosion-tripwire.test.ts`: fails on a non-comment `escape-capsule` string literal (any quote) in src, or a non-comment `explosionType` outside `src/content/schemas/ship-npc.ts`. It has a vacuity floor of 100 files and synthetic cases for each rule, the comment-only case and look-alike keys.
  - The todo `2026-12-13-capsule-explosion-type.md` has `resolves_phase: 32`.

## Changed goldens and fixtures (with reasons)

- `tests/golden/content/ships-npc.json`: written by hand from shipdata.plist. Keys are 31, and the two full 47-field examples were computed with float32 from the plist literals. The two sources entries cite every plist line (cobra3 template 1226-1352, cobra3-player template 1437-1443, child 4379; capsule template 2085-2132, child 4414). The capsule's bbox, radius and mass come from an independent scratch script and the float64 worked example.
- `tests/golden/content/ships-hulls.json`: new escape-capsule entry: depth 4, nodes 233, solidLeaves 51 (4 + 47 from the worked example), rootHalfWidth 5.85338020324707, collisionRadius 5.892836570739746.
- `tests/golden/content/ships.json`: `vendoredModelEntries` gains escape-capsule.
- `tests/oracles/population/fixtures/ship-facts.json`: re-recorded by the population recorder from the pinned Oolite tree 7437f22. It adds cobra3-player true and escape-capsule false. The other 68 recorded files `cmp` equal to the committed ones, and `git diff --name-only c66f7845 -- tests/oracles/population/fixtures tests/oracles/population/repop-fixtures` prints only ship-facts.json.
- `tests/golden/content/ship-bounds.json` is unchanged (its baseline checksum verifies), and `baseline/goldens.sha256` verifies (`sha256sum -c --quiet` exit 0).

## Debris reserve W

- W at HEAD before: 21 (anaconda), as recorded by the limits.ts doc and the debris-reserve test.
- W after, measured by a scratch script over all 31 records, 400 seeds each, through the production kill path: **21 (anaconda)**. The capsule's worst is 2, and cobra3-player's is 12 (equal to cobra3-trader's).
- `POPULATION_DEBRIS_RESERVE` stays 104.

## Verification

- Local:
  - `assets:check`: no differences.
  - Task 1 set (convert, content, population oracle, compliance and guards): 87 files and 3242 tests passed.
  - Task 2 pins plus census, capsule-records and asset-cache-npc: 11 files, 419 passed (1 skipped, the census full run).
  - Task 3 verify set: 4 files, 79 passed.
  - typecheck and lint: 0.
- The stale-count rg gate prints nothing (exit 1).
- Remote full suite after the combined commit 7735b114: exit 0, 529 files and 17,499 tests passed.
- Remote full suite after be4e7623: exit 0, 531 files and 17,514 tests passed.
- Remote first-load run, snapshot be4e7623: `budget.spec.ts`, `traffic.spec.ts` and `anarchy.spec.ts` gave 9 passed, exit 0. A second run of budget and traffic with a JSON reporter read the annotations: 8 passed, exit 0.

| Reading | Value | Bound |
| ------- | ----- | ----- |
| first-load-bytes (traffic off) | 8,999,915 bytes | 9,437,184 (95.4 %) |
| first-load-bytes-traffic-on | 9,032,191 bytes | 9,437,184 (95.7 %) |
| traffic-prefetch drain | 38,313,745 bytes in 24,869 ms (31 GLBs, 136 texture responses) | 240,000 ms (10.4 %, under the 60 % stop line) |

Anarchy spike, snapshot be4e7623 (`anarchy-counts`, 31 keys drawn):

| Annotation | Calls | Triangles | Previous (22.3-13 gate) |
| ---------- | ----- | --------- | ----------------------- |
| anarchy-worst-case | 42 | 94,551 | 40 / 92,687 |
| anarchy-after-kill | 44 | 95,195 | 42 / 93,175 |
| anarchy-with-pods | 44 | 96,755 | (no row) |

Every row is within DRAW_CALL_BUDGET 80 and TRIANGLE_BUDGET 250,000. The cause is the two more keys drawn: +2 calls (one primitive each), and +1,864 triangles in the worst case, exactly the GLB triangles of cobra3-player (1,076) plus escape-capsule (788). 27-09 records these in docs/PERFORMANCE.md.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] MODEL_BOUNDS row for the capsule mesh**
- **Found during:** Task 1 (the first assets run)
- **Issue:** `DAT_MESH Models oolite_escape_capsule.dat — no recorded bounding box`: the converter needs a recorded span for every vendored mesh.
- **Fix:** added `"oolite_escape_capsule.dat": { x: 7.15892, y: 7.55275, z: 6.16592 }` to MODEL_BOUNDS, measured from the .dat vertices.
- **Files modified:** tools/oolite-ingest/convert/dat.ts (not in files_modified)
- **Commit:** 7735b114

**2. [Rule 3 - Catalogue pin] census triangle-sum pin**
- **Found during:** Task 2 (`tests/sim/world/population/census.test.ts`, not in files_modified)
- **Issue:** "counts the committed hulls to within 1 % of the 27,019 triangles" sums the triangles per catalogue key, and the two new keys add 6.9 %.
- **Fix:** the pin is now 28,883 = 27,019 + 1,076 + 788, each read independently from the GLB index accessors, with a comment. The census golden did not move.
- **Commit:** 7735b114

**3. Test names and extra assertions in npc-ships.test.ts and tests/content/ships-npc.test.ts**
- Test names now count the compiled set: the roster "...plus shuttle, cobra3-player and escape-capsule", the scan-class test "...and the capsule's scan class and defaults the other 27", and "the ten no-motor hulls".
- The weapon-facings-15 count went from 14 to 16.
- `MASK_ABSENT` was added for the capsule, which has no authored weapon_facings.
- All of these are catalogue pins.

**4. tools/oolite-ingest/convert/glb.test.ts** is listed in files_modified but needed no change: it passes as is.

No other non-catalogue failure occurred, and no remote failure needed an amend.

## Threat Flags

None: no new network, auth, storage or trust-boundary surface. The new public assets carry their provenance (T-27-22).

## Known Stubs

None. The capsule's compiled `explosionType` is deliberately unused until Phase 32. A todo and a tripwire track it; it is not a stub.

## Notes for 27-09

The traffic-on first load is now 95.7 % of the 9 MiB ceiling, which leaves 404,993 bytes of headroom.

## Self-Check: PASSED

- All nine created files exist on disk (checked after writing).
- Commits 7735b114 and be4e7623 are ancestors of HEAD.
