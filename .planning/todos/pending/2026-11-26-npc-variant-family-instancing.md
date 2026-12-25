---
created: 2026-11-26T09:00:00.000Z
title: Variant family instancing (deferred plan 21-18) when the anarchy draw calls exceed the budget
area: render
severity: minor
resolves_phase: null
files:
  - .planning/phases/21-roster-state-shape-and-seams/21-18-PLAN.md
  - .planning/phases/21-roster-state-shape-and-seams/21-18-SUMMARY.md
  - src/render/bodies/npc-ships.ts
  - tests/e2e/anarchy.spec.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

D-05 fix (2) was deferred (21-18-SUMMARY.md): after the per-hull atlas merge the
full anarchy draws 39 / 42 calls against `DRAW_CALL_BUDGET` (50 then, 80 since 2026-11-27). Variant hulls
(pirate pairs, Cobra, Mamba, Viper, Moray, Python variants) still draw one
instanced mesh set per record key.

## Trigger (tripwire)

`tests/e2e/anarchy.spec.ts` asserts the calls before and after the kill against
`DRAW_CALL_BUDGET` 80 (plan 21-19). On a reading of anarchy.spec.ts or
population-anarchy.spec.ts above 80, run plan 21-18 as written, re-measured on
the remote machine, before any budget raise (D-05 order).

The earlier trigger, "when a later phase adds render keys", fired in Phase 35
(the two missile hulls and the missile's burst) and was measured on 2026-12-25
(plan 35-15): 42 calls for the anarchy, 45 after the kill, 45 with ten pods, 44
with four missiles in flight, 45 with both looks of the missile's explosion as
well; 33 and 36 for the populated anarchy. Nothing to do yet: this todo stays
pending.

## Solution

Execute `21-18-PLAN.md` (renderKey / variantKey families, `createVariantMaterial`).
