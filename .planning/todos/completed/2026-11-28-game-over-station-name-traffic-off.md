---
created: 2026-11-28T20:00:00.000Z
title: Name the Dodecahedron or Icosahedron on the game-over screen when traffic is off
source: Phase 22.2 plan 22.2-05 (heads-up), orchestrator 2026-11-28
area: ui
severity: low
files:
  - src/sim/combat/death.ts
  - src/app/session/station-install.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Plan 22.2-05 makes a lethal station record name its kind (`layout.stationKey`: `coriolis-station`,
`dodecahedron-station`, `icosahedron-station`). The game-over line resolves that key through
`ctx.core.targetNames`, which holds the Dodecahedron and Icosahedron names only once their hull
artifact is loaded, and that happens only with NPC traffic on. With traffic off (the e2e bundle,
`?test=1` without `traffic=1`) a death against those two stations reads "Destroyed in a collision"
instead of "Collided with <station>". The production bundle always runs with traffic on, so players
do not see it today.

## Fix

Give the game-over name lookup the station's display name independently of the lazy hull load
(for example from the station spec or the per-kind dock record), and test the traffic-off line for
all three kinds.

## When to act

When the game-over or HUD texts are reviewed (todo `2026-11-27-hud-message-texts-and-localisation.md`),
or if traffic-off play becomes user-facing.

## Closed by Phase 29 plan 29-01

The game-over line takes the station's name from the session's own spec (`ctx.core.stationDef`)
when the compiled tables have none, tested for all three kinds. Correction: the Coriolis was
unnamed with traffic off too, not only the other two, because the static names load only with
traffic on.
