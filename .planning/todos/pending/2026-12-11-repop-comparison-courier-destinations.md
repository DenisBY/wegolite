---
created: 2026-12-11T21:30:00.000Z
title: Couriers fly to the station where Oolite's fly to the sun or a rock hermit (T5 behaviour)
source: plan 26-16, the comparison with headless Oolite (26-COMPARISON.md, T5)
area: ai
severity: minor
files:
  - src/sim/ai/priority/conditions-route.ts (conditionSunskimPossible, E-321)
  - src/sim/ai/priority/configurations.ts (configurationSetDestinationToSunskimStart)
  - .planning/phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

T5 (behaviour buckets, frozen in `tests/measure/oolite-comparison-thresholds.ts`) differs for
`trader-courier` on the pooled censuses from 20 s, in both systems:

| System   | Side     | Censuses | boundForStation | boundForPlanet | other |
| -------- | -------- | -------- | --------------- | -------------- | ----- |
| Qudira   | Wegolite | 262      | 0.50            | 0.37           | 0.13  |
| Qudira   | Oolite   | 299      | 0.10            | 0.31           | 0.59  |
| Teanrebi | Wegolite | 233      | 0.60            | 0.38           | 0.03  |
| Teanrebi | Oolite   | 292      | 0.12            | 0.19           | 0.69  |

The census at 300 s alone is unjudged (fewer than 20 ships a side).

Class (D-02): explained by recorded divergences, not a port bug.

- The raw Oolite logs (`/home/opencode/oolite-probes/runs-26-04`, read only) put most of Oolite's "other"
  courier destinations exactly on the sun's centre: 75 of 175 at Qudira (dW 1428310, dP 1009750, dS 1054073,
  equal to the sun's distances in Wegolite's layout) and 202 of 202 at Teanrebi (dW 1773001, dP 1219812,
  dS 1175662). That is `configurationSetDestinationToSunskimStart` (`oolite-priorityai.js:4662-4671`,
  destination `system.sun.position`), reached from `templateWitchspaceJumpOutbound` (`:6443-6466`) by a
  long courier that cannot jump on its route. Wegolite has no NPC sun-skimming (E-321,
  `conditions-route.ts:234`), so such a courier falls through to `configurationSetDestinationToNearestFriendlyStation`
  and flies to the station.
- Most of the rest of Qudira's "other" (30 censuses over two runs) sit on one fixed point that is no
  bucket's (dW 1049571, dP 548260, dS 593576), in different runs: most likely the off-lane rock hermit
  (`oolite-populator.js:188-210`), which Wegolite does not place (E-203) and which
  `configurationSelectRandomTradeStation` can pick.

## Solution

Nothing to fix while sun-skimming and rock hermits stay cut. Revisit when either comes in: rerun
`tests/measure/oolite-comparison.measure.ts` and compare the courier rows again.

Tripwire suggestion: a test in `tests/sim/ai/priority/` that fails when `conditionSunskimPossible` can return
true (the first sun-skimming consumer), pointing here so the courier comparison is rerun.
