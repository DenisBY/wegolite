---
created: 2026-12-11T21:30:00.000Z
title: Teanrebi's pirates differ from Oolite's in number at start and in how often they attack (T5)
source: plan 26-16, the comparison with headless Oolite (26-COMPARISON.md, T2 reading at 0 and T5)
area: population
severity: minor
files:
  - src/sim/world/population/pirates.ts
  - src/sim/ai/priority/trees.ts (pirate freighter and fighter trees)
  - .planning/phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Teanrebi (g0-s18, corporate state) has three readings beyond the frozen bounds. None is in T2 at
300 s, which agrees for every class.

1. Composition at 0 (a reading, not judged): `pirate` 7.95 (sd 2.56) against Oolite 4.85 (sd 2.50),
   difference 3.10 over the bound 2.60. At 300 s the same class is 7.80 against 5.25, within the bound
   2.80. Oolite's census at 0 is taken 0.7 s after the start-up (`REPOP-START`), so no fight comes before it.
2. T5 at 300 s: `pirate-medium-fighter` attacking 0.28 (25 ships) against 0.48 (33); Oolite also has 0.06
   `boundForWitchpoint`, Wegolite none.
3. T5 pooled from 20 s: `pirate-light-freighter` attacking 0.05 (96 censuses) against 0.29 (199); Oolite
   also has 0.10 `boundForWitchpoint`, Wegolite none.

Class (D-02): not traced to a clear port error.

- The initial population is replay-exact against Oolite's script under recorded draws
  (`tests/sim/world/population/plan.oracle.test.ts`), so a wrong formula is unlikely; the run-to-run
  spread is large (sd 2.5 a side).
- Known differences that point the same way: a planet pirate pack's leader keeps escort capacity in Oolite
  and has 0 here (E-401); Oolite's pack fighters thin out in the first minute (13 to 10, 7 to 6 in 60 s,
  cause unknown, plan 26-10); Wegolite NPCs fly through the planet (todo of 2026-11-10). Wegolite has fewer
  light freighters counted (96 against 199 censuses), so its packs are smaller or shorter-lived.

## Solution

Measure first: the pirate group sizes and leaders at 0 per run on both sides (Oolite's raw logs carry the
leader per ship), then the attack fraction per pack. If the independent `pirate` count differs at 0 under
the same system facts, rerun the populator oracle on g0-s18's facts.

Tripwire suggestion: rerun `tests/measure/oolite-comparison.measure.ts` after any change to the pirate
builders or the pirate trees, and when E-401's escort capacity is revisited.
