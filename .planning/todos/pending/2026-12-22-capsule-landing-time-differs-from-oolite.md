---
created: 2026-12-22
title: An escape capsule lands about 106 s sooner than Oolite's
area: simulation
origin: Phase 33 plan 33-07 (a reading beside scenario C5; no rule judged it)
files:
  - src/sim/npc/behaviours/land.ts (`nosePointsAway`, FIDELITY E-273)
  - src/sim/npc/track.ts (`noOvershoot`)
  - .planning/phases/33-milestone-acceptance/33-COMPARISON.md ("The landing time")
---

## Problem

From 3,000 m above the surface, nose at the planet, a capsule is down after 184.5 to 193.8 s in Oolite (mean 188.7,
30 capsules) and after 81.8 to 82.7 s in Wegolite (mean 82.3, 30 capsules). Up to the stop 100 m above the surface
(about 67 s) both fly alike. Then:

- About 74 s come from the recorded divergence E-273 (owner decision 2026-12-06): Oolite reads "turned away from the
  planet" from the squared cosine (`ShipEntity.m:9581-9582`, `:4987-4995`), which a capsule nosed at the planet passes
  too. It cuts its thrust, backs away from the planet at about 11 m/s to some 700 m above the surface while it turns,
  and only then comes down. Wegolite's backs in only once its nose points away.
- About 32 s come from Oolite's frame step in the reference container (mean 0.178 s). On the axis `trackDestination`
  uses `d_up = 0.008` and limits the pitch rate to `d_up / delta_t` (`ShipEntity.m:9516-9518`, `:9556-9557`): 0.045
  rad/s at 0.178 s, but the unlimited 0.0625 rad/s at 1/120 s. Wegolite has the same lines (`track.ts`).

Wegolite's own landing code, run alone from the stop: 14.8 s as it is; without the E-273 condition 88.8 s at a step
of 1/120 s and 121.0 s at 0.1779 s. 67.4 s to the stop and 121.0 s make 188.4 s, Oolite's mean.

A player who watches a capsule at the planet sees Oolite's move away and come back, and Wegolite's turn and go in.

## What would settle it

Nothing has to change: both causes are known and neither is a port error. The row E-273 describes ships that drift off
for good; it could add that a slow ship such as the capsule comes back and lands about 74 s later. Reopen the question
only if the owner takes E-273 back.
