---
created: 2026-11-20T00:00:00.000Z
title: Port Oolite's 1 m/s separating push from the other body's own collision call (E-131)
source: Phase 18 UAT owner decision 2026-11-20
area: sim
severity: minor
files:
  - src/sim/combat/collide.ts
  - src/sim/combat/step.ts
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

FIDELITY.md row E-131 (`src/Core/Entities/ShipEntity.m:11149-11150`): Oolite's other body pushes a separating
player 1 m/s in the same frame; Wegolite runs collisions once after all motion so it does not.

Key sentence from the row: "the stage runs once after every body has moved, not between the bodies' own
updates, so the other side's call sees the same relative velocity as the first call and also returns early.
The 1 m/s push that plan 18-20 measured in Oolite ... therefore does not occur."

Goal: decide with the owner, when this is scheduled, whether to port Oolite's behaviour or keep the recorded divergence (owner undecided, 2026-11-20).

## Closed

Closed by plan 22.2-06 (Phase 22.2) on the owner's decision of 2026-11-28 (CONTEXT D-03b): **keep** the recorded divergence. Plan 22.2-01 measured real Oolite 1.93.1-255 (`tests/fixtures/oolite-reference/station-collision.json`): in a Cobra bumping an inert Python at 3 and 10 m/s, 24 of 24 push frames were the player's own call and none the other body's call, and the station never moves, so a port would rewrite the tick for no measured effect. FIDELITY E-131 carries the measured reason. The rotated-Python jam observation is the separate todo `.planning/todos/pending/2026-11-28-slow-bump-jam-against-rotated-ship.md`.
