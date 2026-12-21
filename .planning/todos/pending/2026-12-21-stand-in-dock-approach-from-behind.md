---
created: 2026-12-21
title: A ship that starts behind the main station flies through it on its way to the dock
area: simulation
origin: Phase 32 plan 32-06 (deferred-items.md item 2; pre-existing, found while porting the shuttle tree)
files:
  - src/sim/world/departure.ts (the stand-in dock; its header records that Oolite's holding lanes are dropped)
  - tests/sim/ai/priority/shuttle.test.ts (the docking journey starts on the dock's side, and says why)
  - tests/sim/ai/priority/shuttle.test.ts (the case "the populator's shuttles": the tripwire, see below)
---

## Problem

A capsule that starts 30 km from the main station on the side away from the planet (behind the dock) is first sent to
the side point the stand-in dock gives a ship before it is queued, and 30 s later (the entry's reconsider time) to the
on-axis point of stage 4. Its straight course there crosses the station: on the Lave twin (epoch 1, no traffic) it was
destroyed by the collision at tick 74,928, 629 m from the station's centre (`shipHit` of 19,189 from the station). From
the dock's side and from the three sides across the axis the same capsule docks (87,000 to 99,000 ticks).

Cause: the stand-in dock keeps no holding lanes around the station, so nothing routes an approach from behind around
the hull. Measured for the capsule only; a trader approaching from behind was not measured.

Today the case is rare: capsules launch where a fight was, and the traffic run saw three natural capsules in 20 seeds
(Phase 32 plan 32-14). It becomes common once ships start from the planet side, which is what the populator's shuttles
would do (todo `2026-12-19-population-shuttles-shuttle-tree.md`: a planet launches its shuttles toward the station).

## Solution

1. Measure a trader from the same start (Lave twin, 30 km behind the dock). If it also dies, the defect is the stand-in
   dock's, not the shuttle tree's.
2. Give the stand-in an approach that goes round the station (a waypoint off the hull before the on-axis point), or
   port Oolite's holding lanes; record either in FIDELITY.md.
3. Add a docking-journey case that starts behind the dock, next to the existing one on the dock's side.

## Tripwire

The case "the populator's shuttles" in `tests/sim/ai/priority/shuttle.test.ts` pins that the populator launches no
shuttle flying the shuttle tree. The plan that changes that expectation (the populator-shuttles todo) must take this
todo in: its shuttles start on the planet side and would cross the station.
