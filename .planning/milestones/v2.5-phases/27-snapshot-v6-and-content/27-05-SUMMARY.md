---
phase: 27-snapshot-v6-and-content
plan: 05
subsystem: sim
tags: [equipment, save, damage-kind, rng, tripwire, atmosphere, typescript, vitest]

requires:
  - phase: 27-snapshot-v6-and-content
    provides: "27-02's v6 snapshot fields (the ordinary \"crew\" key literal rule (c) must not trip on)"
provides:
  - "EQ_ESCAPE_POD and EQ_HEAT_SHIELD in SINGLE_INSTANCE_KEYS and DAMAGEABLE_EQUIPMENT_KEYS, in equipment.plist order"
  - "equipmentAllowLists widened to the eight single-instance keys (save format 7 unchanged)"
  - "DamageKind (laser, scrape, stellar, heat) used by HitRecord.kind, PlayerDeathCause.damage and WegoliteDeathProbe.cause.damage"
  - "docked.via member escapePod"
  - "RNG purposes podfit 16, abandon 17, crew 18, rescue 19 (stateless, never in ENTITY_RNG_PURPOSES)"
  - "src/sim/world/atmosphere.ts with ATMOSPHERE_DEPTH (500) and MESOSPHERE_DEPTH (10 x ATMOSPHERE_DEPTH)"
  - "tests/guards/v25-seams-tripwire.test.ts, rules (a) to (d)"
affects: [phase-28-close-range-sun, phase-29-stellar-damage, phase-30-heat-and-friction, phase-31-escape-pod, phase-32-npc-pods]

actuals:
  tokens: 22936
  tasks: 3
  commits: 5
plan_head_before: 5c24d8bacd365396dde00d06ac2bb2c13e13b2fb
plan_head_after: bd08d9f2

tech-stack:
  added: []
  patterns:
    - "Shared seams land with no producer and a first-producer tripwire that names the consuming phase"
    - "Atmosphere heights live in the sim; the renderer imports them (as the combat constants precedent)"

key-files:
  created:
    - src/sim/world/atmosphere.ts
    - tests/guards/v25-seams-tripwire.test.ts
  modified:
    - src/sim/player/outfitting.ts
    - src/persistence/save.ts
    - src/sim/events.ts
    - src/sim/combat/ledger.ts
    - src/app/probe.ts
    - src/sim/rng.ts
    - src/render/bodies/atmosphere.ts
    - src/render/bodies/sun-glare.ts
    - FIDELITY.md
    - tests/sim/player/damage.test.ts
    - tests/persistence/save-v7.test.ts
    - tests/app/session/step-options.test.ts
    - tests/ui/station-outfitting.test.ts
    - tests/sim/rng.test.ts
    - tests/render/planet-quality.test.ts
    - tests/render/oolite-output.test.ts

key-decisions:
  - "sun-glare.ts imports only MESOSPHERE_DEPTH from the sim module (it no longer reads ATMOSPHERE_DEPTH, and an unused import fails lint); a two-line comment at the import keeps the glare-fade explanation"
  - "FIDELITY E-245's code cell moved from sun-glare.ts:251 to :247 with sunGlareAlpha (the entity-shadows tripwire pins that cell to the function's line)"
  - "The seam checks for the widened unions (a stellar or heat record gives the same death-cause kind; expectTypeOf on HitRecord.kind, PlayerDeathCause.damage and docked.via) live in the tripwire file, the only new test file in files_modified"

patterns-established:
  - "Tripwire rule over a call shape: match forkSeed(...) argument lists across lines, so a purpose name that is also an ordinary key literal does not trip"

requirements-completed: [FOUND-21, DATA-10]

coverage:
  - id: D1
    description: "EQ_ESCAPE_POD and EQ_HEAT_SHIELD are single-instance, damageable and savable in Oolite's equipment.plist order; F3 sells what it sold before"
    requirement: "DATA-10"
    verification:
      - kind: unit
        ref: "tests/sim/player/damage.test.ts#is frozen and holds the seven damageable keys in equipment.plist order"
        status: pass
      - kind: unit
        ref: "tests/persistence/save-v7.test.ts#under the production lists the heat shield and the escape pod load, installed or damaged, and a duplicate is corrupt"
        status: pass
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts (unchanged, EQ_ESCAPE_POD not offered)"
        status: pass
      - kind: unit
        ref: "tests/guards/damageable-equipment.test.ts (unchanged)"
        status: pass
      - kind: unit
        ref: "tests/ui/station-outfitting.test.ts#lists no repair row for a damaged escape pod or heat shield, which F3 does not list yet"
        status: pass
    human_judgment: false
  - id: D2
    description: "DamageKind, the widened death cause and probe cause, docked.via escapePod, and RNG purposes 16 to 19 with codes 1 to 15 unchanged"
    requirement: "FOUND-21"
    verification:
      - kind: unit
        ref: "tests/sim/rng.test.ts#pins the purpose codes by key and the entity purposes"
        status: pass
      - kind: unit
        ref: "tests/guards/v25-seams-tripwire.test.ts#a stellar or heat record gives a death cause with the same damage kind"
        status: pass
      - kind: other
        ref: "docker compose run --rm typecheck"
        status: pass
    human_judgment: false
  - id: D3
    description: "First-producer tripwire for the v2.5 seams, rules (a) to (d), each with a synthetic failing source"
    verification:
      - kind: unit
        ref: "tests/guards/v25-seams-tripwire.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "ATMOSPHERE_DEPTH and MESOSPHERE_DEPTH declared once in src/sim/world/atmosphere.ts; renderer and render tests import them with every number unchanged"
    verification:
      - kind: unit
        ref: "tests/render/planet-quality.test.ts, tests/render/oolite-output.test.ts (imports only changed)"
        status: pass
      - kind: integration
        ref: "/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm verify (snapshot bd08d9f2)"
        status: pass
    human_judgment: false

duration: 77min
completed: 2026-12-14
status: complete
---

# Phase 27 Plan 05: Shared v2.5 seams Summary

**The escape pod and heat shield join the single-instance, damageable and save sets in Oolite's order; `DamageKind`, `docked.via: "escapePod"` and RNG purposes 16 to 19 are reserved with no producer behind a four-rule tripwire; the atmosphere and mesosphere heights now live in the sim.**

## Performance

- **Duration:** about 77 min
- **Started:** 2026-12-13T23:05Z
- **Completed:** 2026-12-14T00:22Z
- **Tasks:** 3
- **Files modified:** 18 (2 created)

## Accomplishments

- D-10: `SINGLE_INSTANCE_KEYS` holds eight keys and `DAMAGEABLE_EQUIPMENT_KEYS` seven, with `EQ_ESCAPE_POD` right after `EQ_FUEL_SCOOPS` and `EQ_HEAT_SHIELD` last (equipment.plist 43-59 and 417-430). `equipmentAllowLists` takes catalogue keys in `VISIBLE_EQUIPMENT_KEYS` or `SINGLE_INSTANCE_KEYS`, so a save holding either key loads; duplicates are still corrupt; `SAVE_VERSION` stays 7. `VISIBLE_EQUIPMENT_KEYS` is untouched, and the repair door shows no row for the two new keys because it builds repair rows only inside the F3 loop.
- `DamageKind = "laser" | "scrape" | "stellar" | "heat"` in `src/sim/events.ts` types `HitRecord.kind`, `PlayerDeathCause.damage` and the window probe's `cause.damage`, so `probe-publisher.ts` typechecks unchanged. `docked.via` accepts `"escapePod"`. Runtime is unchanged.
- RNG purposes `podfit` 16, `abandon` 17, `crew` 18 and `rescue` 19 are appended with docs. Codes 1 to 15 are unchanged and `ENTITY_RNG_PURPOSES` is still `["ai", "combat"]`.
- `tests/guards/v25-seams-tripwire.test.ts` fails on the first `kind: "stellar"`/`"heat"` literal (naming the ledger routing and `causeLine`'s culprit branch, DEATH-03), the first `via: "escapePod"`, the first `forkSeed(...)` with a reserved purpose (call shape across lines; an ordinary `"crew"` key does not trip it), and the first non-comment `EQ_HEAT_SHIELD`/`EQ_ESCAPE_POD` outside outfitting.ts, world/ids.ts and world/view-impl.ts (naming the damaged-item rule and `damaged-equipment-in-use.test.ts`).
- D-11: `src/sim/world/atmosphere.ts` exports `ATMOSPHERE_DEPTH = 500` (`OOStellarBody.h:48`) and `MESOSPHERE_DEPTH = 10 * ATMOSPHERE_DEPTH` (`OOPlanetEntity.m:82`). The atmosphere shell and the star-glare fade import them, and no render number changed.

## Task Commits

1. **Task 1: equipment sets (D-10)**: `e7bd72dd` (test, RED), `8a208b24` (feat, GREEN)
2. **Task 2: unions, RNG purposes, tripwire**: `4fc8af14` (test, RED), `5b153dca` (feat, GREEN)
3. **Task 3: ATMOSPHERE_DEPTH into the sim (D-11)**: `bd08d9f2` (refactor)

## TDD Gate Compliance

- **Task 1 RED:** the target `tests/sim/player/damage.test.ts > DAMAGEABLE_EQUIPMENT_KEYS (D-03, the one damageable set) > is frozen and holds the seven damageable keys in equipment.plist order` failed on its `toEqual`, getting five keys where seven were expected. The two new save-v7 cases failed too. Classifier: `RED_EVIDENCE_OK` on a JUnit report. Vitest's TAP output broke the parser on multi-line YAML diagnostics (`Malformed TAP`), so the run was repeated with `--reporter=junit`. Semantic check: the target ran and failed on the planned assertion, with no load or fixture fault. The step-options and station-outfitting edits passed at RED as intended: they make those tests stay correct once the sets grow.
- **Task 2 RED:** the target `worldSeedFor and forkSeed vectors (D-02, D-04) > pins the purpose codes by key and the entity purposes` failed on the code table, and the four new per-purpose cases failed as well. The run used the HEAD `rng.ts`, which was restored from git for that one run and then put back. Classifier: `RED_EVIDENCE_OK` (JUnit). The tripwire cases passed at RED by design, because no producer exists.
- **GREEN:** both `feat(27-05)` commits descend from their `test(27-05)` commits. The Task 2 GREEN commit also fixes two RED-test type errors that typecheck found (a three-element `it.each` tuple and `vec()` called without arguments).

## Files Created/Modified

- `src/sim/world/atmosphere.ts`: new. Holds the shell and mesosphere heights.
- `tests/guards/v25-seams-tripwire.test.ts`: new. Seam checks plus tripwire rules (a) to (d).
- `src/sim/player/outfitting.ts`, `src/persistence/save.ts`: the two keys, and the widened allow-list.
- `src/sim/events.ts`, `src/sim/combat/ledger.ts`, `src/app/probe.ts`: `DamageKind` and `docked.via`.
- `src/sim/rng.ts`: purposes 16 to 19.
- `src/render/bodies/atmosphere.ts`, `src/render/bodies/sun-glare.ts`: import the sim constants.
- `FIDELITY.md`: E-245's code cell now reads `src/render/bodies/sun-glare.ts:247`.
- Tests: damage, save-v7, step-options, station-outfitting, rng, planet-quality, oolite-output.

## Decisions Made

- `sun-glare.ts` imports only `MESOSPHERE_DEPTH`. The plan said "both constants", but the module no longer reads `ATMOSPHERE_DEPTH` once the local mesosphere declaration is gone, and an unused import fails lint. The acceptance check (`sim/world/atmosphere` appears in the file) holds.
- The damage-kind runtime and type checks live in the tripwire file, because files_modified lists no other new test file.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] FIDELITY E-245 line cell followed the moved function**
- **Found during:** Task 3
- **Issue:** removing the local `MESOSPHERE_DEPTH` moved `export function sunGlareAlpha` from line 251 to 247. `tests/guards/entity-shadows-tripwire.test.ts` pins E-245's Wegolite cell to that line, so the guard failed.
- **Fix:** changed the cell to `src/render/bodies/sun-glare.ts:247` (same width, one line of the table). FIDELITY.md is outside files_modified. No other line citation names either render file.
- **Files modified:** FIDELITY.md
- **Verification:** `tests/guards` passes (50 files, 778 tests)
- **Committed in:** `bd08d9f2`

**2. [Rule 1 - Bug] RED test type errors**
- **Found during:** Task 2 typecheck
- **Issue:** a three-element `it.each` tuple did not match a two-parameter callback, and `vec()` was called without its three arguments.
- **Fix:** made the tuples two elements (the descriptions moved into a comment) and called `vec(0, 0, 0)`.
- **Files modified:** tests/sim/rng.test.ts, tests/guards/v25-seams-tripwire.test.ts
- **Committed in:** `5b153dca`

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug). **Impact:** no scope change; the FIDELITY edit is one cell that tracks a line number.

## Issues Encountered

- `damage.property.test.ts` needed no change. It buys keys through `purchase` with synthetic records, not through the F3 door, so the two unoffered keys are bought directly. Its repair expectation already follows the damageable set.
- Observation (not fixed, outside files_modified): the `?test=1` seam `applyTestEquipment` in `src/app/session/probe-publisher.ts:419-431` gates on `SINGLE_INSTANCE_KEYS`, so it can now grant `EQ_ESCAPE_POD` or `EQ_HEAT_SHIELD`. The save accepts both, so the hook still cannot build a profile the save would refuse. Its doc says "F3 can install", which is now loose wording.
- The shared session scratchpad filename `remote-test.log` was also used by a sibling executor, and its run appended a trailing line (`snapshot=d55a98de`). My run's own lines are unambiguous: header `snapshot bd08d9f2`, 525 files and 17331 tests passed, `exit=0 elapsed=585s snapshot=bd08d9f2`.

## Verification

- Targeted Vitest for each task, `typecheck` and `lint`: green locally.
- Remote full suite (`wegolite-remote-run.sh run --rm test`, snapshot `bd08d9f2`): exit 0, 525 files and 17331 tests passed (1 file and 175 tests skipped).
- Remote `verify` (snapshot `bd08d9f2`): exit 0. Lint, typecheck, unit tests (17331 passed), build and the e2e smoke (33 passed).
- D-02: `sha256sum -c --quiet baseline/goldens.sha256`, `content-goldens.sha256` and `fixtures.sha256` all exit 0. `comm -23 baseline/hash-literals.txt <now>` prints nothing. No hash or golden moved.
- render-skills-pointer: Task 3 moves a constant and changes no draw path, material or GPU cost, so no three.js skill was loaded.

## Phase 28 coordination

This plan's commit landed first: Phase 28 has no phase directory and no commit touches either render file. Phase 28 plans must import `ATMOSPHERE_DEPTH` and `MESOSPHERE_DEPTH` from `src/sim/world/atmosphere.ts` and must not declare them again. Phase 30's air friction uses `MESOSPHERE_DEPTH` (5,000 m), never the 500 m shell.

## User Setup Required

None.

## Next Phase Readiness

The seams for Phases 29 to 32 are in place. The tripwire names, for each first producer, the phase that must add its routing, its text or its guard extension.

## Self-Check: PASSED

- FOUND: src/sim/world/atmosphere.ts, tests/guards/v25-seams-tripwire.test.ts
- FOUND commits: e7bd72dd, 8a208b24, 4fc8af14, 5b153dca, bd08d9f2

---
*Phase: 27-snapshot-v6-and-content*
*Completed: 2026-12-14*
