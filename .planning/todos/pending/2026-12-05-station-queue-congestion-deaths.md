---
created: 2026-12-05T15:00:00.000Z
title: Remove the station-mouth death allowance when the faithful docking queue (WORLD-13) lands
source: Phase 23.1 plan 23.1-03 (D-28; owner decision keep-divergence 2026-12-05)
area: sim/world
severity: minor
resolves_phase: null
resolves_milestone: v2.5
files:
  - src/sim/world/departure.ts (`dockingInstructionsFor`, the D-01 docking stand-in)
  - tests/guards/station-approach-queue-tripwire.test.ts (the tripwire)
  - FIDELITY.md (row E-343, written by plan 23.1-18)
  - .planning/PROJECT.md (the E-343 Key Decisions row, written by plan 23.1-18)
  - the populated soak's class-4 (station-mouth) allowance, added by plan 23.1-18
---

## Problem

The NPC docking stand-in (D-01, FIDELITY E-265, `src/sim/world/departure.ts`) keeps Oolite's
on-axis stage table but has no approach queue: no `shipsOnApproach`, no `id_lock` and no
`HOLD_POSITION`. Oolite hands a ship its next stage only while `id_lock[stage]`, `[stage + 1]`
and `[stage + 2]` are free, and otherwise holds it (`DockEntity.m:367-400` at pin 7437f22). In
Wegolite two or three ships can share the last stages, avoid each other inside the corridor, and
die at the mouth.

Plan 23.1-03 measured the cost on the populated soak (g0-s166 epoch 2, 45.2 min): 31 ships reached
stage 8 or 9, 28 docked and 3 died at the station mouth, 515.8-583.7 m from the station centre, at
96-299 m/s, while holding stage 8 or 9 and flying AVOID_COLLISION or FLY_TO_DESTINATION. The cause
is the missing queue (hypothesis H2 in `23.1-03-SUMMARY.md`); it is not a Wegolite bug.

The owner kept the divergence on 2026-12-05 and placed the faithful station launch/dock queue and
NPC docking (WORLD-13) in milestone v2.5. Plan 23.1-18 writes FIDELITY E-343 and its Key Decisions
row, and the soak counts these deaths as class 4, explained by keep-divergence.

## Solution

When WORLD-13 ports the queue, remove in the same change:

1. FIDELITY.md row E-343 and its Key Decisions row in `.planning/PROJECT.md`.
2. The populated soak's class-4 (station-mouth) allowance: the deaths it explains should no longer
   happen, so the soak must count any that remain as unexplained.
3. This todo (move it to `.planning/todos/completed/`).
4. The tripwire `tests/guards/station-approach-queue-tripwire.test.ts`.

## Tripwire

`tests/guards/station-approach-queue-tripwire.test.ts` asks the real stand-in, through
`ShipControl.requestDockingInstructions`, for ship B's next stage while ship A holds stage 9. Today
the stand-in hands B stage 7; Oolite's `id_lock` answers `HOLD_POSITION`. The guard fails the moment
the stand-in gains a queue, and its message names E-343, the soak allowance and this todo.
