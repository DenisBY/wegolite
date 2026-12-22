---
phase: 32-npc-escape-capsules-and-rescue
plan: 01
subsystem: content
tags: [content, comms, descriptions-plist, explosions, textures, licensing, debris, sim-events]

requires:
  - phase: 29
    provides: the five wreck models, the render-only wreckExploded event and the wreckage cloud setting
  - phase: 27
    provides: the NPC record's explosionType shape and the capsule tripwire
provides:
  - comms.json with the crew surname tables (nom and the eight tables it reaches), character-generic-description, the rescue and capture rewards and their -@-alt lists, and the three scoop texts
  - CommsStringsSchema list alternatives that may be empty, MAX_COMMS_ALTERNATIVES 64
  - tests/contract/crew-texts.test.ts
  - vendored oolite-particle-blur.png, -fragments.png, -fragments2.png with byte-identical public copies and full provenance
  - explosions.json with oolite-fragment-explosion and oolite-fragment-explosion-b
  - explosionType on DebrisRecordSchema and every ships-debris.json record
  - specKey on the render-only wreckExploded event
  - the capsule tripwire's rule (b) allowing the two record schemas
affects: [32-02, 32-04, 32-05, 32-08, 32-12]

actuals:
  tokens: 23500
  tasks: 3
  commits: 4

plan_head_before: 43962e54f540ed5276672c3243a92d70f80c60c3
plan_head_after: 692cb17ae39a2e93cb27ff242066d0816fc31ef2

tech-stack:
  added: []
  patterns:
    - "A content regeneration moves its content golden, exact-value case and ASSETS.md digest in the same commit"

key-files:
  created:
    - tests/contract/crew-texts.test.ts
    - third_party/oolite/Textures/oolite-particle-blur.png
    - third_party/oolite/Textures/oolite-particle-fragments.png
    - third_party/oolite/Textures/oolite-particle-fragments2.png
    - public/textures/oolite-particle-blur.png
    - public/textures/oolite-particle-fragments.png
    - public/textures/oolite-particle-fragments2.png
  modified:
    - tools/oolite-ingest/convert/comms.ts
    - src/content/schemas/comms.ts
    - tools/oolite-ingest/convert/textures.ts
    - tools/oolite-ingest/convert/explosions.ts
    - tools/oolite-ingest/convert/debris.ts
    - src/content/schemas/ship-debris.ts
    - src/sim/events.ts
    - src/sim/world/kill.ts
    - tests/guards/capsule-explosion-tripwire.test.ts
    - scripts/vendor-oolite.sh
    - third_party/oolite/CHECKSUMS.sha256
    - ASSETS.md
    - NOTICE
    - src/content/generated/comms.json
    - src/content/generated/explosions.json
    - src/content/generated/ships-debris.json
    - src/content/generated/manifest.json
    - tests/golden/content/comms.json
    - tests/golden/content/explosions.json
    - tests/golden/content/ships-debris.json

key-decisions:
  - "The comms-text property case skips the one draw cycle that keeps picking nom1's self-references (draws all >= 34/36), which recurses to Oolite's recursion limit and leaves [nom1] as written in Oolite too"
  - "The ships-debris content golden is kept in Prettier form (lint), so it equals the generated file by value, not byte for byte, once records carry arrays"

patterns-established:
  - "Content goldens with arrays are Prettier-formatted and compared by parsed value"

requirements-completed: [AI-17, LAW-05]

coverage:
  - id: D1
    description: "The crew surname tables, crew description, rescue and capture rewards and scoop texts compile verbatim into comms.json under a schema that accepts nom1's 36 and nom2's empty alternative"
    requirement: "LAW-05"
    verification:
      - kind: test
        ref: "tests/contract/crew-texts.test.ts"
        status: pass
      - kind: test
        ref: "tests/content/ai-map.test.ts#CommsStringsSchema"
        status: pass
      - kind: test
        ref: "tools/oolite-ingest/convert/comms.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Three particle textures vendored from the pinned blobs with CHECKSUMS, six ASSETS.md rows, the NOTICE sentence and byte-identical public copies"
    verification:
      - kind: test
        ref: "tests/compliance-assets.test.ts"
        status: pass
      - kind: test
        ref: "tools/oolite-ingest/convert/textures.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "oolite-fragment-explosion and -b compiled with explosions.plist:24-43's values"
    verification:
      - kind: test
        ref: "tests/content/explosions.test.ts"
        status: pass
      - kind: test
        ref: "tools/oolite-ingest/convert/explosions.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Debris records carry explosionType; a burnt-out wreck's wreckExploded carries its specKey; no sim hash or golden moved"
    requirement: "AI-17"
    verification:
      - kind: test
        ref: "tools/oolite-ingest/convert/debris.test.ts"
        status: pass
      - kind: test
        ref: "tests/sim/world/kill.test.ts"
        status: pass
      - kind: test
        ref: "tests/sim + tests/golden (312 files)"
        status: pass
    human_judgment: false

duration: 2h 5m
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 01: Crew texts, particle textures, fragment settings and wreck explosion types Summary

**Oolite's crew surname tables and rescue, capture and scoop texts compiled into comms.json under a widened list schema; the blur and two fragment particle textures vendored with full provenance; the two fragment explosion settings compiled; the wreck records carry their explosion types and the wreck event its model.**

## Performance

- **Duration:** 2h 5m (2026-12-20T05:20:49Z to 07:25:33Z; about 70 min of it waiting for and running the remote full suite and acceptance runs)
- **Tasks:** 3 of 3
- **Files:** 39 changed (953 insertions, 63 deletions)

## Accomplishments

- **Task 1 (tracer):** `COMMS_ROOT_KEYS` gains nine roots in the plist's order (the three scoop texts after `right-on-commander`; `nom`, `character-generic-description` and the four reward keys after `fined-@-credits`), so 22 roots. The closure reaches `nom1`, `nom11`, `nom2`, `enom2`, `nomvowelie`, `nomvowelar`, `nomvowelur`, `nomvoweliy`: **35 entries**, as the plan predicted. Variables are now `%H`, `%R`, `[characterName]`, `[credits|dcr]`, `[oolite_demandSize]`, `[oolite_entityName]`, `[planet]`, `[score|dcr]`, `[species]`. `CommsStringsSchema` list items may be empty (`CommsAlternativeSchema`), a single string keeps `min(1)`, `MAX_COMMS_ALTERNATIVES` 32 to 64; `MAX_COMMS_ENTRIES` stays 64. `tests/contract/crew-texts.test.ts` pins the tables' sizes and order against the plist (`nom1` 36, `nom2[0] === ""`), the description, both rewards with their trailing newline and no-break spaces, the two `-@-alt` lists, the scoop texts and the runtime variables.
- **Task 2:** the three textures vendored by `vendor-oolite.sh` local mode from the 7437f22 blobs (blur 512x512 greyscale, fragments RGB, fragments2 RGBA), three CHECKSUMS lines, six ASSETS.md rows, the NOTICE sentence names all five particle textures; `PARTICLE_TEXTURES` writes byte-identical public copies (three distinct digests over six files). `EXPLOSION_KEYS` compiles the two fragment settings (alpha float32 0.25, count 5, durations 1.85 and 1.75, growth 7 and 5, size 1, spread float32 0.3 and default 1, brightness 1, colour order rgb); all values fit `ExplosionRecordSchema` unchanged. `pin.json` did not change (the script rewrote it with the same bytes).
- **Task 3 (TDD, RED 2312fb2e then GREEN 692cb17a):** `DebrisRecordSchema.explosionType` (the NPC shape); the converter compiles the resolved `explosion_type`: wreckage-component [wreckage, fragment], more-wreckage2 [wreckage, fragment-b], more-wreckage3 [wreckage], more-wreckage4 [fragment], more-wreckage5 [fragment-b], barrel and alloy [oolite-builtin-slowcloud, oolite-builtin-fastspark]. `wreckExploded` carries `specKey`, set by `killShip` from the wreck entity. The tripwire's rule (b) allows `ship-npc.ts` and `ship-debris.ts` and asserts both declare the token; rule (a), `TODO`, `CAPSULE_LITERAL` and the synthetic inputs are unchanged.

## Content regenerations (not sim re-pins)

`tests/golden/content/comms.json`, `explosions.json` and `ships-debris.json` follow the regenerated content in the commit of their content. The explosions golden was written by hand from `explosions.plist:24-43` and is byte-identical to the generated file (`cmp` exit 0). No sim golden, world hash or twin moved: `tests/sim` and `tests/golden` (312 files, 10,156 tests) pass locally, and the remote full suite passes.

## Verification

- Per-task verify commands: all green (targeted Vitest, `assets:check` "no differences", `lint`, `typecheck`).
- Guard mutations: `nom2` removed from comms.json fails the crew-texts and closure-reach cases; the list item back to `min(1)` fails the ai-map empty-alternative case; `specKey: ""` in `killShip` fails the kill.test five-model case. All restored.
- Remote full Vitest suite at 692cb17a: exit 0, 565 files passed (1 skipped), 18,715 tests passed (176 skipped), 684 s.
- Remote `npm run test:acceptance` (20-seed NPC flight) at 692cb17a: exit 0, 21 tests passed, 107 s; every seed stuck 0, frozen 0, frustration 0, stationSphere 0, hull crossings 0, repairs 0, aiFaulted 0, aiDropped 0, hashFailures 0.
- Remote `npm run test:acceptance:traffic` at 692cb17a: exit 0, 21 tests passed, 2257 s; every seed R1-R8 and player violations 0; TRAFFIC-TOTALS witchpointArrivals 12, stationTrafficLaunches 35, planetLaunches 41, shipsDestroyed 18, thinksPerLivedPriorityShip 2.
- Preservation gate with PLAN_START=43962e54: exit 0 (no change under package files, src/render, src/app, src/ui, or sim goldens; the content goldens that moved are exactly comms, explosions and ships-debris).
- No `verify` run: no browser-facing code changed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The comms-text property case could fail on Oolite's own surname table**
- **Found during:** Task 1
- **Issue:** `nom1`'s last two alternatives (`%R-[nom1]`, `[nom1]-[nom11]`) refer to `nom1`. A draw cycle whose every draw is at or above 34/36 recurses to the expander's limit of 100 and keeps `[nom1]` as written (measured: constant draw 0.95 ends in `...-[nom1]`), so the property "no bracket left" fails for such cycles. The case has no fixed seed, so it would flake.
- **Fix:** `fc.pre(draws.some((draw) => draw < NOM1_SELF_REFERENCE_DRAW))` with a comment; Oolite's expander behaves the same at its recursion limit, so no code change.
- **Files:** tests/ui/comms-text.test.ts. **Commit:** 81f91114

**2. [Rule 1 - Bug] An existing ai-map schema case refused `[""]`**
- **Found during:** Task 1. The case "refuses a value that is not a string or a list of strings" listed `[""]`, which R1-1 makes valid. Removed it from that list with a comment; the new case asserts acceptance. **Commit:** 81f91114

**3. [Rule 2 - Correctness] ASSETS.md comms.json row's description widened**
- **Found during:** Task 1. The row described only the oolite-comms, reward and fine texts; it now names the scoop, crew-name and rescue texts too (provenance accuracy), besides the new digest. **Commit:** 81f91114

**4. [Rule 3 - Blocking] Two tests outside the plan's file list build a `wreckExploded` value**
- **Found during:** Task 3. `tests/sim/world/heat-death-blast.test.ts` (an exact `toEqual`) and `tests/app/session-order.test.ts` (a typed literal) gained `specKey: "wreckage-component"`. **Commit:** 692cb17a

**5. [Acceptance criterion] `cmp src/content/generated/ships-debris.json tests/golden/content/ships-debris.json` no longer exits 0**
- **Found during:** Task 3. Once records carry arrays, the canonical generated JSON (one array item per line) and Prettier's form (short arrays on one line) differ in bytes; `lint` runs `prettier --check .` over `tests/golden/content` (only `dock-port.json` is ignored). The golden is kept in Prettier form, like `tests/golden/content/comms.json`; it equals the generated file by parsed value (checked with `JSON.stringify` equality, and the "equals the golden" case passes). Making it byte-identical would need a new `.prettierignore` entry, which the plan does not name.

**6. [Doc] `wreckExploded`'s `specKey` doc is one line** so the plan's `rg -A 5` criterion sees it within five lines of `kind`; the variant's doc block names it in full.

**Total deviations:** 6 (4 auto-fixed, 1 acceptance criterion met by value instead of bytes, 1 doc placement). **Impact:** none on behaviour; nothing a player sees changes.

## Issues Encountered

The remote queue was shared with another executor's traffic run, so the full suite waited about 25 minutes for the lock.

## Known Stubs

None. The new settings, textures and fields are intentionally unread until plans 32-02, 32-04 and 32-05 (plan prohibition).

## Next Phase Readiness

Ready for 32-02 (crew walker over the compiled tables), 32-04 (blur texture), 32-05 (fragment settings, explosion types, `specKey`).

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (all SKILL.md under .claude/skills/), and the on-demand `vitest` skill.

## TDD Gate Compliance

Task 3: RED `test(32-01)` 2312fb2e (three cases failing as expected), GREEN `feat(32-01)` 692cb17a. No refactor commit.

## Self-Check: PASSED

- Files: tests/contract/crew-texts.test.ts, the three third_party and three public textures: present.
- Commits 81f91114, 03f2a47b, 2312fb2e, 692cb17a: ancestors of HEAD.
