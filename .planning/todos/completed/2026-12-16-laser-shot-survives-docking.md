---
created: 2026-12-16
title: A laser shot fired just before docking is drawn again at the next launch
area: render
origin: Phase 29 review fix pass (beside IN-03), measured with the real layer and the real flight step
files:
  - src/render/bodies/laser-shots.ts (no `clear`)
  - src/app/session/event-router.ts (`createWorldLifecycleFlow`, the `docked` arm)
---

## Problem

The laser shot layer expires its shots by the flight clock, which stands still while docked, and nothing empties the layer at docking.
A shot fired within about 0.09 s before the dock therefore hangs in the launch view for the 1.5 s pre-roll and a few ticks more. The
explosion layer had the same fault and was fixed in Phase 29 (`clear()` on `docked`). Not seen in a browser.

## Solution

Give the shot layer the same `clear()` and call it beside `explosions.clear()`; a dock-and-relaunch test over the real layer.

## Triage

Can wait: rare and cosmetic. Take it with the next plan that edits `laser-shots.ts` or the `docked` arm.
