---
created: 2026-12-02T16:00:00.000Z
title: Show an explosion when a burnt-out wreck explodes
area: render
severity: minor
resolves_phase: 29
files:
  - src/sim/world/kill.ts
  - src/sim/world/step.ts
  - src/app/session/event-router.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Plan 23-29 ported FIDELITY E-150: a wreck whose energy burns down to 0 now
explodes through Oolite's destruction path with its blast's momentum
(`ShipEntity.m:11690-11697`, `:8123-8126`), crediting nobody. The blast pushes
debris, buoys and an in-flight player, but the wreck still posts no
`shipDestroyed` event, so nothing draws an explosion for it on screen. Oolite
shows one (the explosion cloud and flash of `becomeExplosion`).

## Solution

When Phase 26 works on the explosion look, give the burnt-out wreck's death a
render-side signal (an event the renderer reads, not a kill event: no killer,
no tally, no legal change), so the explosion cloud plays as in Oolite. Check
E-84 (the explosion-cloud row) for the detail level, and keep the sim-side
blast unchanged.

Source: open question in `.planning/phases/23-priority-ai-traders-and-pirates/23-29-SUMMARY.md`.

## Closed (Phase 29, plan 29-03)

A wreck that burns out posts the render-only event `wreckExploded` (no id, no
killer), and the router draws one wreckage cloud with the compiled
`oolite-wreckage-explosion` setting. Correction of the text above: Oolite shows
the cloud and fragment sprites, never a flash, and the detail-level check of
E-84 concerns only the sub-wreckage. All five models show the cloud (owner,
D-05); the fragments are the todo `2026-12-16-explosion-fragment-sprites`.
FIDELITY E-150 and E-84 and the PROJECT.md row "Every burnt-out wreck shows
Oolite's wreckage cloud (Phase 29, D-05, D-12)" record it.
