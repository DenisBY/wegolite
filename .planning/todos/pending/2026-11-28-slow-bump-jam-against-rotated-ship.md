---
created: 2026-11-28T18:00:00.000Z
title: Measure how long a slow bump against a rotated ship stays jammed, against Oolite
source: Phase 22.2 plan 22.2-01 (E-131 measurement), owner request 2026-11-28
area: sim
severity: minor
files:
  - src/sim/combat/collide.ts
  - src/sim/combat/response.ts
  - tools/oolite-reference/steps/station-bump.steps
---

## Problem

Plan 22.2-01 measured a Cobra bumping an inert Python in real Oolite 1.93.1-255
(`tests/fixtures/oolite-reference/station-collision.json`, bump-3 and bump-10): the pair stays
octree-overlapped ("jammed") for 7 frames / 1.344 s at 3 m/s and 19 frames / 3.549 s at 10 m/s, and
every push that separates them comes from the player's own call (the 1 m/s solution,
`ShipEntity.m:11096-11099`).

A Wegolite scratch of the same bump (`/tmp/wegolite-22.2-bump/`, not committed) gave very different
jams depending on the Python's pose:

- Python nose-aligned with the approach: 2 to 3 ticks (0.017 to 0.025 s).
- Python turned 1 rad: still overlapped when the run stopped at 1,502 ticks (12.5 s), in all 18
  contacts.

The scratch cut the player's engine after the first contact, so nothing drove the player apart
except the collision response; it may overstate the jam. Gameplay effect if real: a player who
slowly noses into a ship lying sideways may stay visibly interpenetrated with it for many seconds,
where Oolite separates them in 1 to 3 s. Damage is negligible (near-zero closing speed). It is not
related to E-131 or to the station (the station never moves).

## What to do

1. Re-measure in Wegolite with the engine running (idle and small thrust), Python at 0, 0.5 and
   1 rad, at 3 and 10 m/s, at 60 Hz and 120 Hz; record jam ticks/seconds.
2. If a jam is still far longer than Oolite's, run the matching rotated-Python bump in the reference
   container (`tools/oolite-reference/run-remote.sh`, steps like `station-bump.steps`) so both
   sides use the same pose, then find the cause (frame-time difference in the 1 m/s push and the
   10-tick nudge, `ShipEntity.m:11133-11146`, versus Wegolite's 1/120 s tick, or a response
   difference).
3. Fix or record a FIDELITY divergence with the measured reason.

## When to act

Before a phase that makes NPCs move into or ram the player (combat phases 23 to 25), or in any
collision-feel review.
