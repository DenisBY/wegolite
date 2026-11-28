---
created: 2026-11-20T17:30:00.000Z
title: Decide whether a dock straddle should resolve in one contact event instead of two
area: sim
severity: low
files:
  - src/sim/dock/step.ts
  - tests/sim/flight-drift.test.ts
  - .planning/phases/18-stations-buoys-and-collisions/deferred-items.md
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

Found by plan 18-10 (logged in the Phase 18 `deferred-items.md`), pre-existing dock behaviour. The straddle
branch of `stepDocking` (`src/sim/dock/step.ts`) pushes the ship's box only to the mouth plane (`box.min.z`
= 0 plus a micron), but the contact proxy's outward face is `contactPort.zMax` = 34.04 m. On the next tick
the classifier returns `outside` and the hull SAT pushes the ship out to `zMax`, emitting a second `bounce`
(cause `hull`). Its reported `speed` is the outward normal speed (7.89 m/s at rest, 41.49 m/s with a 68 m/s
drift), because `respondToContact` reports `|v . n|` whether the ship approaches or leaves. Measured at speed
0, at 68 m/s forward and with a 68 m/s drift: ticks 0 (`straddle`) and 1 (`hull`) every time, then nothing.
18-10 pinned the pair rather than change the dock path (the zero-drift dock path must stay byte-identical
and the dock tests are diff-gated).

## When to act

In a dock-feel review, or when anything consumes the `bounce` event's count or speed (a sound, a HUD
message, a damage rule). Decide whether the straddle push should clear the proxy face, or the second event
should be suppressed; either moves the dock pins.

## Closed

Closed by plan 22.2-07 (Phase 22.2) on the owner decisions D-04 and D-05a of 2026-11-28. With the station's and the player's hulls loaded the dock straddle is resolved on the octree path: `stepDocking` runs no straddle push and no hull SAT (`octreeContact`), and the collision stage answers the pose with one contact and no `bounce` event (`tests/sim/dock-octree-path.test.ts`). The double event (a `straddle` bounce, then a `hull` bounce on the next tick) stays only on the fallback path, the D-06 contact box used while the station's or the player's hull is not loaded (D-05a, the traffic-off bundle and `?test=1`), where `tests/sim/flight-drift.test.ts` still pins the pair; the four diff-gated dock tests are unchanged.
