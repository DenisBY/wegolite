---
phase: 24-loot-scooping-and-jettison
plan: 05
subsystem: economy
tags: [outfitting, f3, equipment, fuel-scoops, cargo-scoop, damage, repair, playwright]

requires:
  - phase: 19
    provides: "the one damageable set, the repair door and applyEquipmentDamaged"
  - phase: 24-03
    provides: "CHANGELOG ordering (file order only)"
provides:
  - "EQ_FUEL_SCOOPS in VISIBLE_EQUIPMENT_KEYS (after EQ_CARGO_BAY), SINGLE_INSTANCE_KEYS and DAMAGEABLE_EQUIPMENT_KEYS"
  - "providesCargoScoop(equipment, damaged): the player's cargo scoop predicate for the scoop pipeline (24-07)"
  - "A browser check that F3 at Diso (raw 7) lists Fuel Scoops at 525.0 credits right after the Large Cargo Bay"
affects: [24-07, scooping, save allow-lists, internal damage roll]

actuals:
  tokens: 82675    # chars/4 over the 11 changed files (330,699 chars); the realized diff alone is 20,672 chars (about 5,200)
  tasks: 2
  commits: 2
plan_head_before: 85c8c2824888d9cba0d3baa0f61ed128576a7d74
plan_head_after: f7fc26043e5b8aab7aa35c35479f4c2d2e1b0101

tech-stack:
  added: []
  patterns:
    - "A provided-equipment predicate reads the fitted and damaged lists, never a separate flag"

key-files:
  created: []
  modified:
    - src/sim/player/outfitting.ts
    - src/persistence/save.ts
    - tests/sim/player/outfitting.test.ts
    - tests/ui/station-outfitting.test.ts
    - tests/guards/damageable-equipment.test.ts
    - tests/guards/damaged-equipment-in-use.test.ts
    - tests/sim/player/damage.test.ts
    - tests/app/session/step-options.test.ts
    - tests/persistence/save-v6.test.ts
    - tests/e2e/station.spec.ts
    - CHANGELOG.md

key-decisions:
  - "No guard pin moved: the damaged-equipment-in-use pins count only EQ_GAL_DRIVE and the ANA; Fuel Scoops' damaged-item clause (a damaged item provides nothing) is implemented in providesCargoScoop, not deferred"
  - "The predicate is true only for EQ_FUEL_SCOOPS fitted and not damaged; EQ_CARGO_SCOOPS is never installable in Wegolite (the save allow-list refuses it), so it is not checked"
  - "The CHANGELOG states the player-visible tech level (6 on F7, raw 5) and the 525-credit price"

patterns-established:
  - "Pattern: a new F3 single-instance key updates five pinned list tests (outfitting order, damageable order, F3 row order, boot allow-list, step-options F3 keys)"

requirements-completed: [CBT-11]

coverage:
  - id: D1
    description: "Fuel Scoops are sold at F3 from raw tech level 5, right after the Large Cargo Bay, at 5,250 dc, once per ship"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#Fuel Scoops (Phase 24, CBT-11)"
        status: pass
      - kind: unit
        ref: "tests/ui/station-outfitting.test.ts#Fuel Scoops at F3 (Phase 24, CBT-11)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/station.spec.ts#F3 at Diso (raw tech level 7) offers Fuel Scoops right after the Large Cargo Bay"
        status: pass
    human_judgment: false
  - id: D2
    description: "Fuel Scoops are damageable and repairable at F3 (half price, one raw tech level lower)"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/ui/station-outfitting.test.ts#shows damaged Fuel Scoops as a repair row, and the repair restores the scoop"
        status: pass
      - kind: unit
        ref: "tests/guards/damageable-equipment.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "providesCargoScoop is true exactly when Fuel Scoops are fitted and not damaged"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/player/outfitting.test.ts#providesCargoScoop (Oolite hasCargoScoop, D-01)"
        status: pass
    human_judgment: false

duration: 32min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 05: Fuel Scoops at F3 and the cargo scoop predicate Summary

**Fuel Scoops (5,250 dc, raw tech level 5) are on sale at F3 right after the Large Cargo Bay, single-instance, damageable and repairable, and `providesCargoScoop` answers whether the player can scoop (fitted and not damaged, as Oolite's `hasCargoScoop`).**

## Performance

- **Duration:** about 32 min of work, plus remote gate runs
- **Started:** 2026-12-07T13:05Z (approx.)
- **Completed:** 2026-12-07T14:00Z
- **Tasks:** 2
- **Files modified:** 11

## Accomplishments

- `EQ_FUEL_SCOOPS` added to `VISIBLE_EQUIPMENT_KEYS` after `EQ_CARGO_BAY` (equipment.plist order among the items F3 sells: bay 26-34, the unsold E.C.M. 35-42, Fuel Scoops 43-51), to `SINGLE_INSTANCE_KEYS` (so the existing save duplicate check refuses a doubled key, T-24-09) and to `DAMAGEABLE_EQUIPMENT_KEYS` (compiled `damageProbability` 1, so the damageable guard's compiled comparison requires it).
- `providesCargoScoop(equipment, damaged)` exported, citing Oolite `ShipEntity.m:3543-3546` (`hasCargoScoop`), `equipment.plist:43-51` (`provides = ("EQ_CARGO_SCOOPS")`), `ShipEntity.m:2803-2818` and `3189-3197` (a damaged item is held as `<key>_DAMAGED` and provides nothing).
- Browser check at Diso (raw 7): the row follows the Large Cargo Bay, reads "Fuel Scoops" at 525.0 credits and is dimmed with "Not enough credits" for a new commander. The Lave F3 test keeps its six rows; the Lave unit test now also lists `EQ_FUEL_SCOOPS` among the items hidden above raw tech level 4.
- CHANGELOG `Unreleased / Added` line in the Task 1 commit (review round 1 finding 25).
- Sun scooping stays out, and that is not silent: PROJECT.md Deferred lists "fuel scooping and the hazards" (line 38; line 33 scopes cargo scooping only), and the CHANGELOG line says "Scooping fuel at the sun is not available yet."

## Task Commits

1. **Task 1: Fuel Scoops can be bought at F3 and the scoop predicate reads them** - `a4606c37` (feat)
2. **Task 2: The F3 row in the browser at a tech-5 system, and the fast gate** - `f7fc2604` (test)

## Files Created/Modified

- `src/sim/player/outfitting.ts` - the key in the three lists, the "six keys" comments, `providesCargoScoop`
- `src/persistence/save.ts` - comment only: "the five F3 single-instance keys" now "six"
- `tests/sim/player/outfitting.test.ts` - visible-order pin; Fuel Scoops price, tech gate, buy once, repair; the predicate cases
- `tests/ui/station-outfitting.test.ts` - full D-11 order pin; hidden at Lave; listed after the bay from raw 5; buy once; repair row and repair
- `tests/guards/damageable-equipment.test.ts`, `tests/guards/damaged-equipment-in-use.test.ts` - header notes on why no pin moved
- `tests/sim/player/damage.test.ts`, `tests/app/session/step-options.test.ts`, `tests/persistence/save-v6.test.ts` - pinned lists updated for the new key
- `tests/e2e/station.spec.ts` - the Diso F3 test
- `CHANGELOG.md` - the Added line

## Decisions Made

- No guard pin moved (see key-decisions). The plan expected the two guard lists to change; on inspection neither guard has a list that enumerates Fuel Scoops: the damageable guard compares against the compiled catalogue and passed unchanged, and the in-use guard pins only the drive and ANA counts. Only their header comments changed, recording why.
- The new key sits at the front of `DAMAGEABLE_EQUIPMENT_KEYS` and second in `SINGLE_INSTANCE_KEYS`, so both lists stay in visible order (the damage test's "in visible order" pin).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Three pinned list tests outside the plan's file list**
- **Found during:** Task 1
- **Issue:** `tests/sim/player/damage.test.ts` (damageable order), `tests/app/session/step-options.test.ts` (F3 keys vs the damageable set) and `tests/persistence/save-v6.test.ts` (boot equipment allow-list) pin the lists and went red with the new key.
- **Fix:** each pin now includes `EQ_FUEL_SCOOPS`; `src/persistence/save.ts`'s comment says six keys.
- **Files modified:** the three tests and `src/persistence/save.ts` (comment only)
- **Verification:** targeted runs, then the remote full suite (14342 passed)
- **Committed in:** `a4606c37`

**2. [Rule 1 - Wording] CHANGELOG tech level**
- **Found during:** Task 1
- **Issue:** the plan said "Oolite's price and tech level"; the player sees tech level raw + 1.
- **Fix:** the line says "stations of tech level 6 or higher" (raw 5, as F7 shows it) and "525 credits".
- **Committed in:** `a4606c37`

No Round 8 execution note names plan 24-05.

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 wording). **Impact:** no scope change; the pins follow the new key.

## Verification

- Local: targeted Vitest on the plan's four files plus the three extra pinned tests (all green), `typecheck` and `lint` green.
- Tracer gate: the Task 1 `<verify>` re-ran green on the committed content before Task 2.
- Remote: `station.spec.ts` + `station-tabs.spec.ts` on Chromium, 27 passed (snapshot `f7fc2604`); full unit suite 442 files / 14342 tests passed, 87 skipped (snapshot `f7fc2604`); `verify` (fast gate) exit 0 (snapshot `f7fc2604`, 28 e2e smoke specs passed).
- The 20-seed NPC acceptance run does not apply: nothing under `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` changed.

## Skills read

- `.claude/skills/typescript-best-practices/SKILL.md`
- `.claude/skills/principle-type-system-discipline/SKILL.md`
- `.claude/skills/principle-boundary-discipline/SKILL.md`
- `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`
- `.claude/skills/render-skills-pointer/SKILL.md`
- `playwright-best-practices` (on demand, Task 2, loaded through the Skill tool)

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Plan 24-07 can gate scooping on `providesCargoScoop(profile.equipment, profile.damagedEquipment)`.

## Self-Check: PASSED

- FOUND: src/sim/player/outfitting.ts (`"EQ_FUEL_SCOOPS"` 4 times, `export function providesCargoScoop` once)
- FOUND: CHANGELOG.md "Fuel Scoops" (in `a4606c37`)
- FOUND: tests/e2e/station.spec.ts `EQ_FUEL_SCOOPS`
- FOUND: commits `a4606c37`, `f7fc2604` on HEAD
