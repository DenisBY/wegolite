---
created: 2026-12-02T07:00:00.000Z
title: Gate the populator's weapon writes by the hull's weapon_facings, as Oolite's setWeaponMount does
source: Phase 23 plan 23-37
area: sim/world, tools/ai-harness
severity: minor
resolves_phase: 23.1
files:
  - src/sim/world/population/kit.ts (`setWeapons`: gate each write by the record's `weaponFacings`)
  - tools/ai-harness/populator-host.ts (the stub `forwardWeapon` and `aftWeapon` setters: model the refusal)
  - tests/oracles/population/fixtures/ (the population fixtures, re-recorded with the refusal)
  - tests/guards/aft-weapon-tripwire.test.ts (the first consumer's guard: the aft attack branches of CBT-19)
---

## Problem

Oolite's `setWeaponMount:toWeapon:` writes a facing only when the hull's `weapon_facings` bit for it is set, and
returns NO without writing otherwise (`ShipEntity.m:3137-3166`). The populator's `_setWeapons`
(`oolite-populator.js:2217-2273`) sets `ship.aftWeapon` (and `forwardWeapon`) through the script property, whose
setter calls that method (`OOJSShip.m:1755-1778`). So a hull whose mask lacks the aft bit never receives the aft
beam or military laser of weapon levels 3 to 5. In the roster those are the hulls with mask 1 (the adder, gecko,
krait, mamba and mamba-escort, morayMED, sidewinder and sidewinder-escort, and the three vipers) and the shuttle
(mask 0); the asp and the two cobramk1 hulls (mask 3) and the fourteen hulls with mask 15 have the aft bit.

Wegolite's `setWeapons` (`src/sim/world/population/kit.ts`) writes `weaponTypes.aft` on any hull, and the population
host's stub setter (`tools/ai-harness/populator-host.ts`) records the same write without the refusal, so the
population fixtures recorded the override too. The port and the oracle agree, and both differ from Oolite.

## Why it waits

Today no AI reads the aft override. The aft attack branches (RUNNING_DEFENSE, ATTACK_BROADSIDE) are cut behind
`tests/guards/aft-weapon-tripwire.test.ts`, and the threat assessment of plan 23-38 gates every facing by the kind's
`weaponFacings` (compiled by plan 23-37), so it does not see a weapon on a closed facing. The fix re-records
population fixtures, which is out of plan 23-37's data-only scope. Plan 23-25 adds the FIDELITY row.

## When to act

With CBT-19's aft attack branches in Phase 23.1, the first consumer of the aft override: removing the
`AFT_ATTACK_BRANCHES_PORTED` marker and the aft-weapon tripwire is the trigger.

## Fix

Gate each of the kit's writes by the record's `weaponFacings` (forward bit 1, aft bit 2), model the refusal in the
host's stub setters, re-record the population fixtures, and re-pin any moved twin with its measured cause.

## Resolution

Closed by plan 23.1-10, 2026-12-05. `setWeapons` (`src/sim/world/population/kit.ts`) gates each write by the
record's `weaponFacings` with the same one draw, and the population host's `forwardWeapon` and `aftWeapon` setters
refuse a closed facing. Re-recording every population fixture changed none of the 66 system fixtures: no committed
sample holds a hull without the aft bit at a weapon level of 3 or more, so two new recorder edge cases
(`set-weapons-aft-refused`, `set-weapons-aft-written` in `edge-draws.json`) pin the refusal and the write from the
pinned script. FIDELITY E-333 reads faithful. The aft-weapon tripwire stays for plan 23.1-16 to retire.
