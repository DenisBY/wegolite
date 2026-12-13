---
created: 2026-12-11T21:30:00.000Z
title: Smugglers in Qudira keep to the planet more than Oolite's (T5 behaviour, few ships)
source: plan 26-16, the comparison with headless Oolite (26-COMPARISON.md, T5)
area: ai
severity: minor
files:
  - src/sim/ai/priority/trees.ts (trader tree, trader-smuggler flags)
  - .planning/phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

T5 differs for `trader-smuggler` in Qudira (anarchy) on the pooled censuses from 20 s:

| Side     | Censuses | attacking | boundForPlanet | other |
| -------- | -------- | --------- | -------------- | ----- |
| Wegolite | 195      | 0.06      | 0.87           | 0.07  |
| Oolite   | 114      | 0.01      | 0.50           | 0.49  |

Teanrebi agrees (Wegolite 79 censuses, other 0.58; Oolite 178, other 0.73); the census at 300 s is
unjudged in both systems (fewer than 20 ships a side).

Class (D-02): not a clear port bug; few independent ships.

- The censuses are not independent: one ship is counted up to 15 times. In the raw Oolite logs
  (`/home/opencode/oolite-probes/runs-26-04`, read only) Qudira has 8 smugglers past 20 s: 3 almost always
  `boundForPlanet`, 5 mostly "other" on moving destinations, which is what a ship leaving the vicinity of a
  target writes (`behaviourLeaveVicinityOfTarget` after `conditionScannerContainsTraderSmugglerEnemy`, the
  smuggler's caution scan, `oolite-traderAI.js:43-50`; the smuggler also flees pre-emptively).
- Wegolite smugglers do flee (`FLEE_TARGET` seen in a diagnostic dump of Qudira epochs 1 and 3), but fewer
  of them, or for shorter spells, while counted.
- In Teanrebi most of Oolite's smuggler "other" is one fixed point in 10 of 13 smugglers (dW 1289758,
  dP 657955, dS 617427), most likely the off-lane rock hermit smugglers dock at
  (`oolite-populator.js:188`, "for smugglers to dock at"; Wegolite has none, E-203).

## Solution

Measure before deciding: per smuggler, the time spent fleeing or leaving a target's vicinity in Wegolite
against Oolite's, over more runs (40 or more per side), with the caution scan's hits logged. If the
Wegolite smuggler scans or flees less, find the predicate.

Tripwire suggestion: none cheap; rerun `tests/measure/oolite-comparison.measure.ts` after any change to
the trader tree's caution scan or the flee behaviour and compare this row.
