---
phase: 27-snapshot-v6-and-content
plan: 07
subsystem: content
tags: [oolite-ingest, zod, vendoring, provenance, npc-catalogue, fidelity]

requires:
  - phase: 27-snapshot-v6-and-content
    provides: "plan 27-02 entity bounds MIN_HEAT_INSULATION / MAX_HEAT_INSULATION in src/sim/world/limits.ts; plan 27-06 acceptance round 1"
provides:
  - "vendored third_party/oolite/Models/oolite_escape_capsule.dat and Textures/oolite_escape_capsule_{diffuse,normal,specular}.png with CHECKSUMS, ASSETS and NOTICE rows"
  - "NPC record fields hasEscapePod (fuzzy 0..1) and heatInsulation (float32 in 0.125..1e7) on all 29 records"
  - "MIN_RECORD_HEAT_INSULATION / MAX_RECORD_HEAT_INSULATION in src/content/schemas/ship-npc.ts, pinned equal to the limits.ts bounds"
  - "converter helper positiveExtra and exported DEFAULT_HAS_ESCAPE_POD / DEFAULT_HEAT_INSULATION"
  - "FIDELITY E-195 / E-196 rewritten; PROJECT.md Key Decisions row 'NPC records compile has_escape_pod and heat_insulation as data (DATA-10, Phase 27 plan 27-07)'"
affects: [27-08, 27-09, 27-10, phase-30-npc-heat, phase-32-npc-escape-capsules]

actuals:
  tokens: 14574
  tasks: 2
  commits: 2
plan_head_before: 49563906d53ce6ba93095124018d45e9a819e95a
plan_head_after: f7c182ec19b4aaae8c867d27a005dc3ede659e33

tech-stack:
  added: []
  patterns:
    - "Restate-and-pin: a record bound the entity owns is restated in the content schema and a test pins it equal to the sim constant"

key-files:
  created:
    - third_party/oolite/Models/oolite_escape_capsule.dat
    - third_party/oolite/Textures/oolite_escape_capsule_diffuse.png
    - third_party/oolite/Textures/oolite_escape_capsule_normal.png
    - third_party/oolite/Textures/oolite_escape_capsule_specular.png
  modified:
    - scripts/vendor-oolite.sh
    - third_party/oolite/CHECKSUMS.sha256
    - ASSETS.md
    - NOTICE
    - tools/oolite-ingest/convert/npc-ships.ts
    - tools/oolite-ingest/convert/npc-ships.test.ts
    - src/content/schemas/ship-npc.ts
    - src/content/generated/ships-npc.json
    - src/content/generated/manifest.json
    - tests/golden/content/ships-npc.json
    - tests/content/ships-npc.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "has_escape_pod compiles through the existing fuzzyExtra (boolean or 0..1, Math.fround); a value above 1 fails the build, so Oolite's pod-count reading is always 0 or 1 and no passengers"
  - "heat_insulation compiles through the new positiveExtra: a finite number inside MIN/MAX_RECORD_HEAT_INSULATION (0.125..1e7, pinned to the entity bounds) as Math.fround, default 1; anything else fails the build"

patterns-established:
  - "Revised refusal guards keep an uncompiled key (scannerRange) for the unknown-field half, with a comment naming the plan and D-12"

requirements-completed: [DATA-10]

coverage:
  - id: D1
    description: "Escape capsule model and three textures vendored byte-identical from the pinned Oolite commit with checksums and provenance rows"
    requirement: DATA-10
    verification:
      - kind: unit
        ref: "tests/compliance-assets.test.ts; tests/compliance.test.ts"
        status: pass
      - kind: other
        ref: "sha256sum -c --quiet --ignore-missing third_party/oolite/CHECKSUMS.sha256; docker compose run --rm assets npm run assets:check"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every NPC record carries hasEscapePod and heatInsulation behind the strict schema, the drift gate and the hand-written golden, with the record bounds pinned to the entity bounds"
    requirement: DATA-10
    verification:
      - kind: unit
        ref: "tools/oolite-ingest/convert/npc-ships.test.ts#escape pod and heat insulation as data (DATA-10, plan 27-07)"
        status: pass
      - kind: unit
        ref: "tests/content/ships-npc.test.ts#takes hasEscapePod in 0..1 and heatInsulation in the record bounds (DATA-10, plan 27-07)"
        status: pass
      - kind: unit
        ref: "docker compose run --rm test (remote full suite, 529 files passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "FIDELITY E-195 and E-196 quote the new Key Decisions row; the two v2.4 rows keep their titles and gain amendment sentences"
    requirement: DATA-10
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts"
        status: pass
    human_judgment: false

duration: 36min
completed: 2026-12-14
status: complete
---

# Phase 27 Plan 07: Capsule vendoring and NPC pod/heat data Summary

**Escape capsule model and textures vendored from Oolite 7437f22 with full provenance, and every NPC record now compiles `has_escape_pod` (fuzzy 0..1) and `heat_insulation` (float32, 0.125..1e7, default 1) behind the strict schema, with FIDELITY E-195/E-196 rewritten in the same commit.**

Task 2 start commit: a47862bc9987024efa535ee70dc80ee813b9c478
Last code commit: f7c182ec19b4aaae8c867d27a005dc3ede659e33

## Performance

- **Duration:** about 36 min
- **Started:** 2026-12-14T01:15:00Z (approximate)
- **Completed:** 2026-12-14T01:51:10Z
- **Tasks:** 2
- **Files modified:** 17 (4 created, 13 modified)

## Accomplishments

- Four capsule files vendored through `scripts/vendor-oolite.sh` local mode. The script wrote the checksums and all four ASSETS.md digests; no `pending` placeholder is left. Measured source sizes at the pin: 117,256 (`.dat`), 1,236,346 (diffuse), 743,966 (normal) and 1,703,701 (specular) bytes. These match the plan. `pin.json` is unchanged and nothing generated changed (`assets:check`: no differences).
- `hasEscapePod` and `heatInsulation` are on all 29 records. The per-record pod values were derived by hand from shipdata.plist and match the compiled values. Ten records get a non-zero pod value: anaconda/anaconda-pirate/cobra3-alternate/cobra3-trader 0.95f, cobra3-pirate 0.85f, boa/boa-pirate/python/python-blackdog 0.75, ferdelance 0.25. Six get 1: boa-mk2/boa-mk2-pirate, python-trader and the three Vipers. Every other record gets 0. Every record's `heatInsulation` is 1.
- `MIN_RECORD_HEAT_INSULATION` (0.125) and `MAX_RECORD_HEAT_INSULATION` (1e7) are pinned equal to `MIN_HEAT_INSULATION` / `MAX_HEAT_INSULATION`.
- The four refusal guards that used to feed these keys as unknown fields were revised in the compile commit. The two fields are now refused when out of range and when missing, and `scannerRange` stays as the unknown key.
- PROJECT.md gained the new Key Decisions row at the end of the table. The rows "NPCs carry no missiles and no escape pod in v2.4" and "NPCs have no cabin temperature or heat insulation in v2.4" were amended in place and keep their titles. FIDELITY rows 238, 240 and 353 were not touched.

## Task Commits

1. **Task 1: Vendor the escape capsule model and its three textures** - `a47862bc` (chore)
2. **Task 2: Compile has_escape_pod and heat_insulation and rewrite E-195/E-196 (D-12, one commit)** - `f7c182ec` (feat)

## Files Created/Modified

- `scripts/vendor-oolite.sh`: four FILES entries, in sorted position within their blocks
- `third_party/oolite/...`: the four vendored files and four CHECKSUMS lines
- `ASSETS.md`, `NOTICE`: four vendored-input rows (digests written by the script) and one NOTICE paragraph
- `tools/oolite-ingest/convert/npc-ships.ts`: `positiveExtra`, `DEFAULT_HAS_ESCAPE_POD`, `DEFAULT_HEAT_INSULATION`, the two record fields, and the rewritten docs
- `src/content/schemas/ship-npc.ts`: the two record bounds and the two schema fields
- `src/content/generated/ships-npc.json` (56,404 to 57,892 bytes) and `manifest.json`: regenerated with `docker compose run --rm assets`. These are the only two generated files that changed.
- `tests/golden/content/ships-npc.json`: changed by design (success criterion 3). Edited by hand from shipdata.plist: 47 fields, the two defaults, values on all 15 examples, and a new sources entry.
- `tools/oolite-ingest/convert/npc-ships.test.ts`, `tests/content/ships-npc.test.ts`: the behaviour cases, the bound pins and the revised guards
- `FIDELITY.md`: E-195 and E-196 rewritten and anchored at `ship-npc.ts:291` and `:297`
- `.planning/PROJECT.md`: the new row and the two amendments

## Decisions Made

- The new defaults are exported next to the other `DEFAULT_*` constants, so the golden default pins can import them, as they already do for the other fields.
- The pod-count test mirrors `ShipEntity.m:10821-10825`: it truncates the value, caps it at 65 and requires zero passengers for every compiled record.

## Deviations from Plan

None. The plan was executed as written.

## Issues Encountered

- I first added a header sentence to `src/content/schemas/ship-npc.ts`, then reverted it before committing. It would have shifted the existing FIDELITY anchors `ship-npc.ts:36` and `:42`. Without it, the new FIDELITY anchors are 291 and 297.
- Pre-existing problem, not fixed (out of scope, and row 238 must stay untouched): the FIDELITY anchors `ship-npc.ts:137` (row 106, bounding box) and `:211` (row 238, missiles) already pointed at unrelated lines at the base commit. The 12-line block this plan adds next to `MAX_RECORD_BOUNTY` moves them further away. The fidelity contract only checks that an anchor is inside the file, so it still passes. These two anchors should be refreshed in a later documentation pass.

## Verification

- Local: `assets:check` reports no differences. The targeted tests pass (npc-ships, the content schema, the fidelity contract, the missiles tripwire and `tests/sim/world/population`: 25 files, 916 passed). Typecheck and lint are clean.
- Remote full suite at `f7c182ec`: 529 files passed, 1 skipped; 17,473 tests passed, 175 skipped (exit 0).
- `sha256sum -c .planning/phases/27-snapshot-v6-and-content/baseline/goldens.sha256` passes, so no behaviour golden moved (D-02). `tests/measure/oolite-comparison-thresholds.ts` is unchanged.
- Acceptance runs (20-seed, collisions, traffic) were not rerun here. This plan changes no code under `src/sim/npc/**` or `src/sim/world/**`, and `ships-npc.json` gains data fields that no spawn path reads. Acceptance round 2 belongs to plan 27-10 (D-03).

## User Setup Required

None. No external service needs configuration.

## Next Phase Readiness

- Plan 27-08 can compile the capsule GLB from the vendored inputs and add the `escape-capsule` and `cobra3-player` records. Both will need the two new fields, which the strict schema now requires.

## Self-Check: PASSED

- All four vendored files exist; commits a47862bc and f7c182ec are ancestors of HEAD.
- Exactly one commit between the Task 2 start and the last code commit touches the converter, the tests, the generated files and FIDELITY.md.
- The compile commit changes only `manifest.json` and `ships-npc.json` among the generated files.

---
*Phase: 27-snapshot-v6-and-content*
*Completed: 2026-12-14*
