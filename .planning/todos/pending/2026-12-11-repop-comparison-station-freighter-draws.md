---
created: 2026-12-11T21:30:00.000Z
title: Teanrebi's station freighter gate fired 29 times over 20 runs against 15.3 expected (draw-level check)
source: plan 26-16, the comparison with headless Oolite (26-COMPARISON.md, T3 draw-level check)
area: population
severity: minor
files:
  - src/sim/world/population/repop-streams.ts (gateDraw)
  - .planning/phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

The draw-level check of T3 (each gate's listed count against `poissonInterval(rate x fires)`) puts one of
60 gate rows outside the 99 % interval: Teanrebi gate 15, `_addFreighter@station` (outgoing
`traderFreighters`, rate 0.0509), listed 29 times in 300 fires against 15.27 expected (interval 6..26). The
same gate in Qudira listed 15 against 15.50, and T3 against Oolite agrees for this bucket (29 against 21).

Class (D-02): sampling noise, not a port bug.

- The 29 are exactly the gate's own stateless draws for these 20 world seeds (`gateDraw(worldSeed, roll,
  15, 0) < rate`, recomputed outside the run: 29 hits over rolls 1 to 15 of epochs 1 to 20).
- The same draw over 30,000 other (seed, roll) pairs passes at 0.0520 against 0.0509 (sd 0.0013), so the
  stream is not biased; one row of 60 outside a 99 % interval is about what chance gives (0.6 expected).

## Solution

None needed now. If a later comparison run shows the same gate outside again, test the stream: the hit
rate of `gateDraw` per gate over many seeds against its rate.

Tripwire suggestion: a property test in `tests/sim/world/population/repop-streams.test.ts` that the hit rate
of each gate's draw over 10,000 seeds stays within 4 sd of the rate (fails on a biased mix).
