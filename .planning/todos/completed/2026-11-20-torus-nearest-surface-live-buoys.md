---
created: 2026-11-20T12:00:00.000Z
title: Let the torus factor's nearest surface read the live buoys
area: sim
resolves_phase: 29
severity: low
files:
  - src/sim/flight/torus.ts
  - FIDELITY.md
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

`nearestSurfaceDistance` (`src/sim/flight/torus.ts:53-71`, used by the torus step at :160 and :252) still reads
`layout.navBuoy` and `layout.witchpoint`. Since Phase 18 a buoy can be destroyed (D-04) or moved by a ram (PD-02), so a
destroyed witchpoint beacon still caps the torus factor within 102.4 km of where it was, and a moved buoy counts at its
layout position. Oolite takes the nearest live collidable entity (`PlayerEntity.m:2917-2924`; a dead buoy is gone from
the universe). Raised in the round-2 review of plan 18-07 (L148@2e0bfb3) and recorded as a FIDELITY divergence row by
plan 18-07, which was at its 14-file limit.

## Solution

Pass the live buoy state into the torus step the same way the jump blockage reads it (`ShipField.buoy(key)`: skip a
dead buoy, add the offset), and update the FIDELITY row "Torus factor's nearest surface reads the layout buoys" to
faithful. Deterministic, so no hash risk while the buoys are pristine; a moved or destroyed buoy changes the factor only
within 102.4 km of it. Run the 20-seed NPC acceptance if the change touches `src/sim/world/**`.

## Closed (Phase 29, plan 29-03)

`nearestSurfaceDistance` takes the optional `ships` (`Pick<ShipField, "buoy">`)
the drive already receives: a destroyed buoy is skipped and a pushed one is
measured from its layout position plus the field's offset; with no argument both
buoys count as alive and unmoved. The dust effect reads the world it is drawn
with through `createShipField(world, undefined, undefined)`, so the drive and the
dust share one reader of the buoys' state at different moments, as every field
query of the flight step does: after a tick that destroys a buoy the drive
follows on the next tick and the dust on the frame drawn after it. FIDELITY E-32
is faithful and the PROJECT.md rows name the live buoys.
