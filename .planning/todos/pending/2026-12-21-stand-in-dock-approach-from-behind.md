---
created: 2026-12-21
title: An escape capsule that starts straight behind the main station flies into it on its way to the dock
area: simulation
origin: Phase 32 plan 32-06 (deferred-items.md item 2; pre-existing, found while porting the shuttle tree)
files:
  - src/sim/world/departure.ts (the stand-in dock; its header records that Oolite's holding lanes are dropped)
  - tests/sim/ai/priority/shuttle.test.ts (the docking journey starts on the dock's side, and says why)
  - 'tests/sim/ai/priority/shuttle.test.ts (the case "the populator''s shuttles": the tripwire, see below)'
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

A capsule that starts 30 km from the main station on the side away from the planet (behind the dock) is first sent to
the side point the stand-in dock gives a ship before it is queued, and 30 s later (the entry's reconsider time) to the
on-axis point of stage 4. Its straight course there crosses the station: on the Lave twin (epoch 1, no traffic) it was
destroyed by the collision at tick 74,928, 629 m from the station's centre (`shipHit` of 19,189 from the station). From
the dock's side and from the three sides across the axis the same capsule docks (87,000 to 99,000 ticks).

Measured again on 2026-12-21 on the Node twin (no traffic, player parked, start at rest 30 km from the station's centre,
HEAD `929b6617`, a scratch run). The angle is from the axis straight behind the dock:

| Ship | System | Start | Result |
|---|---|---|---|
| capsule | Lave (g0-s7) | 0, 5, 10, 15 degrees | destroyed by the station after about 73,000 ticks, 519 to 629 m from its centre |
| capsule | Lave | 20 degrees | docked after 97,629 ticks, with one hit on the way |
| capsule | Lave | 30, 45 degrees | docked, no hit |
| trader (`cobra3-trader`, tree `trader`) | Lave | 0, 20, 45 degrees | docked after about 28,000 ticks, no hit |
| capsule | g0-s7, 12, 25, 31, 33, 120 | on the line to the witchpoint | docked in 6 of 6, no hit |

One run per case: these are readings, not rates. In g0-s33 the last start is 10 degrees from straight behind and the
capsule still docked, so the width of the cone at Lave does not carry over to every system.

Cause: the capsule's slow approach along the stand-in's points, which keep no holding lanes around the station. It is not
the stand-in alone, since a trader docks from the same starts.

The case is rare: capsules launch where a fight was, and the traffic run saw three natural capsules in 20 seeds (Phase 32
plan 32-14). A ship from the planet does not meet it: the dock faces the planet (`src/sim/dock/port-frame.ts`), so such a
ship arrives on the dock's side.

**Decision (owner, 2026-12-21, Phase 33 D-01):** not fixed now. It goes with the faithful docking queue
(`2026-12-13-world-13-faithful-station-queue.md`, WORLD-13). Recorded in FIDELITY.md E-458 and PROJECT.md, "A capsule
from straight behind the station is lost in the stand-in dock (Phase 33, D-01)".

## Solution

1. Done (2026-12-21): a trader from the same start docks, see the table. So the cause is the capsule's slow approach along
   the stand-in's points, not the stand-in alone.
2. Give the stand-in an approach that goes round the station (a waypoint off the hull before the on-axis point), or
   port Oolite's holding lanes; record either in FIDELITY.md (E-458).
3. Add a docking-journey case that starts behind the dock, next to the existing one on the dock's side.

## Tripwire

The case "the populator's shuttles" in `tests/sim/ai/priority/shuttle.test.ts` pins that the populator launches no
shuttle flying the shuttle tree. The plan that changes that expectation (the populator-shuttles todo) must take this
todo in: a new source of ships that fly the shuttle tree needs its docking journeys measured from its own starts.
