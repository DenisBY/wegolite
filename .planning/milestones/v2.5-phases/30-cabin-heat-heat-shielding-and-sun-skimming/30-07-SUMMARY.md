---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 07
subsystem: sim-combat
tags: [npc, heat, sun, skim, fuel-scoops, ledger, cadence, fidelity]
status: complete

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: outsideTemperature, heatThreshold, the player's heat record and its place in resolveShots (plan 30-01), the player's skim loop (30-04)
provides:
  - "stepNpcTemperature(temperature, { outside, insulation, dt }) in src/sim/combat/heat.ts: ShipEntity's temperature step, double terms, one float32 store, held at 60, bounded by MAX_SHIP_TEMPERATURE"
  - "stepShipHeat(world, layout, dt, skim?) -> { records, scooped }: the skim, then the temperature step of every live ship in store order; one heat record from the sun per ship above 256; the whole tenths each ship skimmed, by id in store order (plan 30-09 reads them)"
  - "npcFuelChargeRate(mass), stepNpcSkim(fuel, accumulator, { speed, chargeRate, dt }), energyDamageHeatFactor(mass), npcHitHeat(temperature, { amount, mass, insulation }), types NpcSkimFacts, NpcSkimFit, ScoopedTenths"
  - "applyLedger: a heat record on a ship (energy alone, no hit, no reaction, lethal with NO_ENTITY); a laser record on a ship warms it after its energy loss; new optional trailing parameter massOf(id)"
  - "resolveShotHits runs stepShipHeat first in its recharge block and puts its records ahead of every laser record, on a tick without a shot too; skimFactsOf and shipMassOf build the lookups from the NPC step facts"
  - "constants NPC_FUEL_CAPACITY, FUEL_MASS_CHARGE, MAX_FUEL_CHARGE_RATE, MIN_FUEL_CHARGE_RATE, HEAVY_HULL_MASS, HEAVY_HULL_HEAT"
  - "FIDELITY E-196 (rewritten: the NPC heat step and the hit heat), E-422, E-423, E-425; PROJECT.md row 'NPC ships heat, burn and skim at the sun (Phase 30, D-09, D-12)' and the amended v2.4 row"
affects: [30-08, 30-09, 30-10, 30-11]

actuals:
  tokens: 25000
  tasks: 2
  commits: 3

plan_head_before: 5041d654415e74ced8ead197daf0c4a683f4fcf7
plan_head_after: 1ba63b36440c9a8ea44671ddfdff8e6f1692dd4c
commits: 3

tech-stack:
  added: []
  patterns:
    - "an NPC rule that needs per-kind facts takes a lazy lookup built by step.ts from the NPC step facts, so heat.ts imports nothing from src/sim/npc and asks only for the ships near the sun"
    - "a field of an entity is written only when its step changes it, so pristine records and every pinned hash stay as they were"

key-files:
  created:
    - tests/sim/combat/npc-heat.test.ts
    - tests/sim/world/npc-heat-cadence.test.ts
  modified:
    - src/sim/combat/heat.ts
    - src/sim/combat/step.ts
    - src/sim/combat/ledger.ts
    - src/sim/combat/constants.ts
    - src/sim/world/entity.ts
    - tests/sim/combat/heat.test.ts
    - tests/sim/combat/heat.property.test.ts
    - tests/sim/combat/ledger.test.ts
    - tests/sim/combat/constants.test.ts
    - tests/sim/world/v6-cadence.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "NPC heat goes through the one damage ledger after the recharge, at most one step later than Oolite (FIDELITY E-422); pods, plates and wrecks never heat (E-425), as the plan reviewers accepted"
  - "stepNpcTemperature holds its result at MAX_SHIP_TEMPERATURE, the entity bound; no ship outside the sun comes near it, and the totality property found a denormal insulation that passed it"
  - "The NPC skim loop stops at the room in the tank, as the player's does; at 1/120 s a step adds less than a tenth, so it never cuts Oolite's loop short (E-423 faithful)"

requirements-completed: [AI-16, QUAL-16]

duration: about 3 h
completed: 2026-12-18
---

# Phase 30 Plan 07: NPC Heat, Burn and Skim at the Sun Summary

**Every live NPC ship now heats and cools by ShipEntity's float32 rule, burns above 256 degrees through the one ledger with nobody credited, warms by mass-scaled laser hits capped at 256, and skims fuel at its mass's charge rate when it has scoops, identical at 30, 60 and 144 Hz and with no pinned hash moved.**

## Performance

- **Duration:** about 3 h (across a context compaction)
- **Completed:** 2026-12-18
- **Tasks:** 2 of 2
- **Files changed:** 15 (2 created)

## Accomplishments

- `stepNpcTemperature` gives Oolite's numbers: 156.99 after 7,200 steps at 1.10 sun radii with insulation 1 (Oolite 156.98) and 83.29 with a 300 m/s sun-skimmer's float32 insulation (Oolite 83.26); 4.5 radii cools 200 to exactly 60 and holds it.
- A Cobra Mk III at 250 degrees at 1.10 radii burns on step 648 (5.4 s, Oolite 5.3 s), credited to nobody; a ship that burns while the player's laser hits it dies of the heat and pays nothing; a doomed ship is collected once.
- Laser hits warm a ship by `amount x factor(mass) / insulation`, rounded once, never past 256; `resolveShots` hands the ledger a mass lookup from the NPC step facts.
- A ship with Fuel Scoops at 1.1547 radii or nearer takes its first tenth on its first step (accumulator 1.0), an Adder (rate 0.4) two and a half times as fast as a Cobra (rate 1), and stops at 70; no scoops or no step facts means no fuel.

## Task Commits

1. **Task 1 (tracer): NPC heat step, burn through the ledger, docs** - `b46924fd` (feat)
2. **Task 2 RED: tests for hit heat, skim, charge rate, cadence** - `75930289` (test)
3. **Task 2 GREEN: hit heat, skim, mass lookup, E-423** - `1ba63b36` (feat)

## Verification

| Check | Where | Result |
|-------|-------|--------|
| Task 1 RED (heat, npc-heat, ledger, v6-cadence) | local | exit 1, 28 failing as expected (`30-07-t1-red.log`) |
| Task 1 verify (combat, v5/v6 cadence, npc, tick-parity, repop-session, flight-start-parity, guards, fidelity contract) | local | exit 0, 150 files, 3,819 passed, 1 skipped (`30-07-t1-verify2.log`) |
| Task 1 lint / typecheck | local | exit 0 / exit 0 |
| Tracer gate | local | the verify above ran on the exact tree of `b46924fd` (no change between the run and the commit); passed |
| Task 2 RED (6 files) | local | exit 1, every new case failing (`30-07-t2-red.log`) |
| Task 2 verify (same set plus npc-heat-cadence) | local | exit 0, 151 files, 3,870 passed, 1 skipped (`30-07-t2-verify.log`) |
| Task 2 lint / typecheck | local | exit 0 / exit 0 |
| Full `test` service on `1ba63b36` | remote (`wegolite-remote-run.sh run --rm test`) | exit 0, elapsed 615 s: unit 549 files passed, 1 skipped (18,410 tests passed, 175 skipped); second project 1 file, 348 passed (`30-07-test.log`) |
| `git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` | local | empty |

Logs are in `/tmp/wegolite-30/` (names start with `30-07-`).

### Guard mutations (scratch copies under /tmp, mounted read-only over the file; scratch deleted)

| Mutation | Result |
|----------|--------|
| `resolveShotHits` early return gives `records: []` (drops the heat records) | `npc-heat.test.ts` fails 2 (the Cobra at 250 never burns: "the ship never burned"; the burn posts no damage) |
| Division by the insulation removed from `npcHitHeat` | 2 fail: "should add a sixth of that with insulation 6" (`heat.test.ts`) and "should divide the heat by the ship's insulation" (`ledger.test.ts`) |
| A new ship's accumulator starts at 0 instead of 1.0 (`world.ts` spawn default) | `npc-heat-cadence.test.ts` fails at 30, 60 and 144 Hz on the pinned skim steps |

### Pins

No pin moved: no hash literal, golden, fixture, acceptance threshold or detector changed. The tick-parity twin, `POPULATED_AI_HASH`, `REPOP_HASH`, `PLAIN_HASH` and the four flight-start hashes passed unchanged in both verifies and on the remote. New literals (not re-pins): the burn's death step 648 and the skim steps 0, 16, ..., 144 in the new cadence test; the skim steps are counted by hand, the death step was measured once and matches Oolite's 5.3 s within a tenth of a second.

### Acceptance runs

Not run in this plan, by the plan: the 20-seed run, its collisions-on variant and the traffic run are plan 30-08's last task, which covers 30-07 and 30-08 together.

## Files Created/Modified

- `src/sim/combat/heat.ts` - the NPC temperature step, charge rate, skim, hit heat and `stepShipHeat`
- `src/sim/combat/step.ts` - the call first in the recharge block, records ahead of lasers and on the empty-shot path, the two lookups
- `src/sim/combat/ledger.ts` - the heat branch for ships, the hit heat, `massOf`
- `src/sim/combat/constants.ts` - six Oolite constants, pinned in `constants.test.ts`
- `src/sim/world/entity.ts` - the `temperature` doc names its writer
- `tests/sim/combat/npc-heat.test.ts`, `tests/sim/world/npc-heat-cadence.test.ts` - new
- `tests/sim/combat/heat.test.ts`, `heat.property.test.ts`, `ledger.test.ts`, `constants.test.ts`, `tests/sim/world/v6-cadence.test.ts` - extended
- `FIDELITY.md`, `CHANGELOG.md`, `.planning/PROJECT.md` - E-196, E-422, E-423, E-425; the Added entry; the new and the amended row

## Decisions Made

- Hit heat applies to ships only and to laser records only; `npcHitHeat` reads the full damage, as NPCs have no shields.
- The skim lookup is lazy: `npcHasScoop` rolls only for a ship near the sun with room in its tank, so the ships far from the sun cost nothing.
- `stepShipHeat` writes `fuel`, `fuelAccumulator` and `temperature` only when they change.
- See also `key-decisions` above.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The NPC temperature step could leave its bound**
- **Found during:** Task 2 (the totality property)
- **Issue:** with a denormal insulation (7e-46) and a tiny outside temperature the heating step ended at 1.4e6, above `MAX_SHIP_TEMPERATURE` (1e6), the entity's bound.
- **Fix:** the step's result is held at `MAX_SHIP_TEMPERATURE`; no plausible input reaches it, and the float32 reference property still holds.
- **Files modified:** `src/sim/combat/heat.ts`
- **Commit:** `1ba63b36`

**2. [Rule 1 - Bug] A full tank passed a bad accumulator through**
- **Found during:** Task 2 (the skim property)
- **Issue:** `stepNpcSkim` returned the incoming accumulator unchanged for a full tank, so a negative or oversized value left the kernel.
- **Fix:** the accumulator is held to `0..MAX_FUEL_ACCUMULATOR` on every path.
- **Files modified:** `src/sim/combat/heat.ts`
- **Commit:** `1ba63b36`

**3. [Rule 3 - Blocking] FIDELITY line cells moved**
- The edits shifted lines that FIDELITY rows cite in `heat.ts`, `step.ts` and `ledger.ts`; they were remapped from the previous commit's lines by diff and spot-checked line by line. The E-422 cell, whose line changed, was set by hand to the `stepShipHeat` call.

### Other notes

- The non-vacuity bound of the new reference property is 500 runs per branch (the cooling branch has 841 of 20,000), not the 1,000 of the player's property.
- The plan's `HitRecord` doc said "Only the player has one so far"; it now names the NPC heat record.

**Total deviations:** 3 auto-fixed (2 bugs, 1 blocking). **Impact:** none on scope.

## Issues Encountered

- A skill-gate hook rejected the first edits until the five forced skill files were read with the Read tool; no file had changed.
- One typecheck run raced the guards test of a parallel verify run (a transient `__purity_probe_46.ts`); rerun alone, it passed.

## Known Stubs

None. The tenths that `stepShipHeat` returns are not read yet by design: plan 30-09 posts `shipScoopedFuel` from them.

## Next Phase Readiness

- Plan 30-08 can move the insulation writes on top; its nine re-pins are its own, and its acceptance runs cover this plan too.
- Plan 30-09 reads `stepShipHeat(...).scooped` (ids in store order, whole tenths); today `resolveShotHits` drops it.
- FIDELITY cells that cite `heat.ts`, `step.ts` and `ledger.ts` by line need remapping after any edit there.

## Self-Check: PASSED

- Files: `tests/sim/combat/npc-heat.test.ts`, `tests/sim/world/npc-heat-cadence.test.ts` present.
- Commits: `b46924fd`, `75930289`, `1ba63b36` are ancestors of HEAD.
