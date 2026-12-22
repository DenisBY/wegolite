---
phase: 27-snapshot-v6-and-content
plan: 09
subsystem: content
tags: [client-catalogue, escape-capsule, explosions, first-load, budget-spec, performance]
status: complete
requires:
  - phase: 27-08
    provides: escape-capsule NPC record, GLB and textures; cobra3-player record; first-load and anarchy readings
provides:
  - escape-capsule in CLIENT_SHIP_KEYS and ships-client.json (mass 618.8812255859375, radius 5.892836570739746, modelVendored true, no dock)
  - oolite-wreckage-explosion in EXPLOSION_KEYS and explosions.json, for Phase 29 (nothing draws it yet)
  - the named capsule case (vacuity) of budget.spec.ts's traffic-off NPC-asset check (D-05)
  - docs/PERFORMANCE.md first-load and prefetch paragraph for plan 27-09 and the anarchy-count paragraph "Catalogue growth (Phase 27, plan 27-08)"
affects: [27-10, phase-29, phase-31]
estimate:
  tokens: 65000
  tasks: 2
actuals:
  tokens: 8407
  tasks: 2
  commits: 4
plan_head_before: 112fbf075b8c5e2047bb6c1fa469b83caeb4258d
plan_head_after: 19113722a3b0050382ffb908b2030450091ffc90
tech-stack:
  added: []
  patterns: [named vacuity case inside an existing request-log check]
key-files:
  created: []
  modified:
    - tools/oolite-ingest/convert/ships.ts
    - tools/oolite-ingest/convert/explosions.ts
    - tools/oolite-ingest/convert/explosions.test.ts
    - src/content/ships.ts
    - src/content/schemas/explosion.ts
    - src/content/generated/ships-client.json
    - src/content/generated/explosions.json
    - src/content/generated/manifest.json
    - tests/content/ships-client.test.ts
    - tests/content/explosions.test.ts
    - tests/golden/content/explosions.json
    - tests/e2e/budget.spec.ts
    - docs/PERFORMANCE.md
key-decisions:
  - "The capsule case in budget.spec.ts reads its paths through a small npcRecordAssetPaths(key) helper that parses the record's GLB exactly as npcAssetPaths does, and asserts the exact path /models/escape-capsule.glb; the other path helpers were left unrefactored (surgical)"
  - "MAX_EXPLOSION_RECORDS doc now says the stock set is two (it said one); the bound itself stays 16"
requirements-completed: [DATA-10]
coverage:
  - id: D1
    description: "escape-capsule in the client catalogue, in sorted place, with computed mass and radius and modelVendored true; the dock allow-list stays the three stations"
    requirement: DATA-10
    verification:
      - kind: unit
        ref: "tests/content/ships-client.test.ts#carries the escape capsule with its computed mass and radius and its vendored model (plan 27-09)"
        status: pass
      - kind: unit
        ref: "tests/content/ships-client.test.ts#derives the station allow-list (entries with a dock) as the three main stations only"
        status: pass
    human_judgment: false
  - id: D2
    description: "oolite-wreckage-explosion compiled with explosions.plist lines 14-22; the default ship explosion unchanged"
    requirement: DATA-10
    verification:
      - kind: unit
        ref: "tools/oolite-ingest/convert/explosions.test.ts#compiles the default ship explosion and then the wreckage cloud from the vendored plist"
        status: pass
      - kind: unit
        ref: "tests/content/explosions.test.ts#equals the golden"
        status: pass
    human_judgment: false
  - id: D3
    description: "A traffic-off cold start requests no capsule GLB or texture (D-05), as a named vacuity case of the NPC-asset check; both first-load ceilings hold"
    requirement: DATA-10
    verification:
      - kind: e2e
        ref: "tests/e2e/budget.spec.ts#a cold start to the first in-flight frame stays under the first-load bytes ceiling (remote, snapshot e6169313)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/traffic.spec.ts#a traffic-on cold start requests no NPC model before the prefetch trigger (remote, snapshot e6169313)"
        status: pass
    human_judgment: false
  - id: D4
    description: "docs/PERFORMANCE.md records the plan 27-09 first-load and prefetch numbers and plan 27-08's anarchy counts"
    verification:
      - kind: other
        ref: "rg -q 'plan 27-09' docs/PERFORMANCE.md && rg -q -F '**Catalogue growth (Phase 27, plan 27-08).**' docs/PERFORMANCE.md"
        status: pass
    human_judgment: true
    rationale: "Prose record; a reader should check the wording and the copied numbers against the 27-08 SUMMARY"
duration: 41min
completed: 2026-12-14
---

# Phase 27 Plan 09: The capsule in the client catalogue, the wreckage explosion, and the first-load record Summary

**The escape capsule is now a client catalogue entry (its computed mass 618.88 and radius 5.89, model vendored, no dock), `oolite-wreckage-explosion` is compiled for Phase 29 from explosions.plist lines 14-22, `budget.spec.ts` names the capsule inside its traffic-off NPC-asset check (D-05), and both first-load ceilings hold on the remote: 9,000,260 bytes with traffic off and 9,032,818 with traffic on, against 9,437,184.**

## Performance

- **Duration:** 41 min
- **Started:** 2026-12-14T02:53:04Z
- **Completed:** 2026-12-14T03:34Z
- **Tasks:** 2
- **Files modified:** 13

## Accomplishments

- `CLIENT_SHIP_KEYS` gains `escape-capsule` between `dodecahedron-station` and `icosahedron-station`. `ships-client.json` now holds buoy, coriolis-station, dodecahedron-station, escape-capsule, icosahedron-station and oolite_template_cobra3-player. The station allow-list (entries with a dock) is unchanged at three keys, and a test now pins it.
- `EXPLOSION_KEYS` gains `oolite-wreckage-explosion`: alpha fround(0.85), colour order rgb, count 10, duration 4.5, growth rate fround(0.6), size 2.5, spread 1 and brightness 1 (the Oolite defaults), texture `oolite-particle-cloud2.png`. The default ship explosion record is byte-identical. `src/render/bodies/explosions.ts` is not edited, so nothing draws the new record.
- `budget.spec.ts`: a named capsule case follows the existing traffic-off NPC check. It asserts that the capsule GLB is `/models/escape-capsule.glb`, that at least one capsule texture outside the first-load set exists, and that every capsule path is in the NPC set the existing check forbids (the vacuity condition). It then asserts that none of them was requested, with a message that names D-05 and Phase 31. Its comment says that this case cannot fail while the NPC check passes. The stale "29 GLBs today" comment now reads 31.
- `docs/PERFORMANCE.md` has two new paragraphs. The plan 27-09 first-load paragraph (with a table) sits after the Phase 22.1 load record. The dated paragraph "Catalogue growth (Phase 27, plan 27-08)" sits at the end of the full-anarchy section.

## Task Commits

1. **Task 1 RED:** `ca3381eb`, test(27-09): add failing tests for the client capsule entry and the wreckage explosion
2. **Task 1 GREEN:** `d1d9863b`, feat(27-09): add the escape capsule to the client catalogue and compile oolite-wreckage-explosion
3. **Task 2 spec:** `e6169313`, test(27-09): name the escape capsule inside the traffic-off NPC-asset check of budget.spec.ts
4. **Task 2 record:** `19113722`, docs(27-09): record the plan 27-09 first-load and prefetch numbers and plan 27-08's anarchy counts

`git rev-list --count 112fbf07..19113722` = 4.

## TDD (Task 1)

- **RED:** the new and changed assertions in `tests/content/ships-client.test.ts`, `tests/content/explosions.test.ts`, `tools/oolite-ingest/convert/explosions.test.ts` and the hand-written golden. The wide run failed 8 of 51 tests, every one on a planned assertion: the client key list, the capsule entry, the allow-list case, the golden, the two-record list and the missing-wreckage-entry error. The full TAP report of that run was malformed, because Vitest's tap-flat writes multi-line diffs unindented. So the evidence record uses a rerun of the target test alone (`-t "carries the escape capsule"`), which failed on "ships-client.json has no escape-capsule: expected undefined to be defined". `gsd_run check tdd-red-evidence` returned `RED_EVIDENCE_OK` (target_test_failed). Semantic assessment: the target ran and failed on its planned assertion, with no load, syntax or fixture fault.
- **GREEN:** the two key arrays, the doc updates and the regeneration. The targeted set passed: 5 files, 82 tests.
- **REFACTOR:** none.

## Changed goldens and generated files (with reasons)

- `tests/golden/content/explosions.json`: a content golden, changed by design (criterion 3 and the scope note). It was written by hand from explosions.plist lines 14-22. It is the only file from `baseline/content-goldens.sha256` that this plan changed. The other three mismatches there (ships-hulls, ships-npc, ships) belong to plan 27-08.
- Task 1's GREEN commit changed exactly three generated files: `explosions.json`, `manifest.json` and `ships-client.json` (acceptance check exit 0). `assets:check` reports no differences.
- `sha256sum -c --quiet baseline/goldens.sha256` exits 0, so no behaviour golden moved. `comm -23 baseline/hash-literals.txt <now>` prints nothing, so every hash literal is present. `baseline/fixtures.sha256` differs only in `ship-facts.json`, which plan 27-08 re-recorded. No twin hash or pin moved (D-02), and the traffic.spec.ts hash literals stay.

## Remote measurements (snapshot e6169313, browser-test bundle, budget.spec.ts and traffic.spec.ts, 8 of 8 passed)

| Reading | Value | Bound |
| ------- | ----- | ----- |
| first-load-bytes (traffic off) | 9,000,260 bytes | 9,437,184 (95.4 %, 436,924 headroom) |
| first-load-bytes-traffic-on | 9,032,818 bytes | 9,437,184 (95.7 %, 404,366 headroom) |
| traffic-prefetch | 38,313,745 bytes in 24,325 ms (31 GLBs, 136 texture responses) | 240,000 ms wait (10.1 %) |
| explosions chunk (traffic on) | 634 bytes | none |

- **Changes since plan 27-08** (8,999,915 and 9,032,191 bytes). Traffic off is 345 bytes higher: the capsule's client entry as served. Traffic on is 627 bytes higher: the same entry plus 282 bytes of growth in the explosions chunk, which loads with traffic on only. The prefetch did not change.
- **Capsule assets.** The prefetch carries the two new GLBs (206,820 bytes) and the four capsule textures (973,775 bytes). The traffic-off cold start requested no capsule asset, the 30 settled frames included.

### 60 % rule (D-13, todo 2026-11-16-ci-e2e-timeout-margins)

| Wait | Measured | Timeout | Share |
| ---- | -------- | ------- | ----- |
| budget.spec.ts cold-start test (the 30-frame settle wait, 60 s, lies inside it) | 27.3 s | 420 s (test) / 60 s (settle) | 6.5 % of the test; the settle wait is at most 27.3 s of 60 s, 45 % |
| budget.spec.ts scene tests | 18.9 s, 20.8 s, 21.3 s | 420 s | at most 5.1 % |
| traffic.spec.ts traffic-on cold start | 114.0 s | 900 s | 12.7 % |
| its prefetch drain | 24.3 s | 240 s | 10.1 % |
| its 600-frame window (bounded by the test) | at most 114 s | 600 s | at most 19 % |
| traffic.spec.ts launch and replay | 30.8 s | 360 s | 8.6 % |
| traffic.spec.ts AI-on attacker | 5.7 s | 60 s | 9.5 % |
| traffic.spec.ts reload | 2.6 s | 360 s | 0.7 % |

Every wait is under 60 %. No timeout was changed.

## Verification

- Local: `assets:check` reported no differences; the targeted Task 1 set passed (5 files, 82 tests); a wider targeted set passed (tests/content, tests/guards, src/content, tools/oolite-ingest, tests/app/session, tests/contract and the station, layout, drift and constants tests that read ships-client.json: 142 files, 3,506 passed, 2 skipped); typecheck and lint exit 0.
- Remote `run --rm test` at snapshot 19113722: exit 0, 531 files passed (1 skipped), 17,517 tests passed.
- Remote `run --rm verify` at snapshot 19113722: exit 0. Unit tests as above, and the e2e smoke subset passed 33.
- Acceptance runs: not run. This plan changes no file under `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`. Plan 27-10 runs round 2.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Stale doc] MAX_EXPLOSION_RECORDS comment**
- **Found during:** Task 1, step 3a
- **Issue:** the comment on `MAX_EXPLOSION_RECORDS` said "the stock set is one", which is false with two records.
- **Fix:** it now says "the stock set is two". The bound is unchanged.
- **Files modified:** src/content/schemas/explosion.ts
- **Commit:** d1d9863b

**2. Test helper in the explosion converter test**
- `withDefault` now also writes an empty `oolite-wreckage-explosion` entry, because every compiled key must be present. A shared `ALL_DEFAULTS` object replaces the inline defaults record, and a new case covers a missing wreckage entry.
- The D16-22 "nothing drawn" check no longer forbids `oolite-wreckage-`. Fragment and spark entries stay forbidden.
- These are test adjustments that the change in the key set requires.

**3. Prettier reformatted one line of the RED test** (in the GREEN commit). This is formatting only.

**Total deviations:** 1 auto-fixed (stale doc) and 2 test-side adjustments. **Impact:** none on behaviour; no scope creep.

## Issues Encountered

- Vitest's `tap-flat` reporter writes multi-line diff strings unindented, so the classifier rejected the wide RED report as malformed TAP. A rerun of the single target test produced a clean report.

## Notes for 27-10

- The client catalogue change loads at boot, and `verify` passed on the remote. `verify-full` is still due at the phase gate.
- The traffic-on first load leaves 404,366 bytes of headroom.

## Known Stubs

None. `oolite-wreckage-explosion` is compiled data with no consumer until Phase 29. The roadmap scope note and the explosion.ts doc record that; it is not a stub.

## Threat Flags

None. No new network, storage or trust-boundary surface. T-27-24 is mitigated by the two remote ceilings and the named capsule case. T-27-25 is mitigated by assets:check and the content golden.

## Self-Check: PASSED

- All 13 modified files exist; no file was created apart from this SUMMARY.
- Commits ca3381eb, d1d9863b, e6169313 and 19113722 are ancestors of HEAD.
- Task 1 and Task 2 acceptance checks were all re-run and passed: a-g for Task 1; the four rg checks for Task 2, plus the remote runs.

---
*Phase: 27-snapshot-v6-and-content*
*Completed: 2026-12-14*
