---
created: 2026-12-22
title: A new ship's destination is its own position; Oolite's is the witchpoint
area: simulation
origin: Phase 33 plan 33-07 (the cause of the C3 miss, fixed there for escape capsules only)
files:
  - src/sim/world/world.ts (`spawnEntity`, `nav.destination`)
  - src/sim/world/abandon.ts (`abandonShip`, a launched capsule's own value)
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

`spawnEntity` sets `nav.destination` to the spawn position. Oolite never sets a new ship's `_destination`
(`ShipEntity.h:192`; `initWithKey:definition:`, `ShipEntity.m:190`, assigns nothing), so it is the zero vector, the
witchpoint. It matters only for a ship that flies to its destination before its AI has set one. The shuttle AI does so
for one second after its choice (`oolite-shuttleAI.js`, last entry, `reconsider: 1`). In Wegolite only escape capsules
fly that AI, and plan 33-07 gave them Oolite's value.

Measured in headless Oolite at the pin: a shuttle launched by the main station still reads destination 0,0,0 after it
has chosen its body, as a capsule does (`runs-33/diag-trace-1`, lines `SHUTTLE`, outside the repository).

A capsule relaunched from a hold is a new entity in Wegolite and starts with its launch point, while Oolite's is the
scooped entity and keeps the point its tow wrote last (`ShipEntity.m:3734`). That is recorded in FIDELITY.md E-455, read
from both sources and not measured. The witchpoint would be worse there: when the station blocks the course to it, the
capsule takes a waypoint and flies a detour of minutes (33-REVIEW.md, WR-01), so a new default must spare a relaunch.

The other trees set a destination before they fly as far as is known; they were not checked one by one.

2026-12-24: Phase 35 (plan 35-17) checked the missile: its launch sets the destination to the target's position before
the missile's first think, and a test holds that. The question stays open for the shuttles.

## Solution

Give `spawnEntity` the zero vector as the default, or give it to every ship that starts to fly the shuttle tree. The
first moves the hash of every world, so it needs new twin hashes and goldens.

## When to act

With `2026-12-19-population-shuttles-shuttle-tree.md`: the populator's shuttles would be the next ships to fly the
shuttle tree.
