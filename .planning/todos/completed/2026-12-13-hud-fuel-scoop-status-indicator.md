---
created: 2026-12-13T12:00:00.000Z
title: Draw Oolite's fuel scoop status indicator on the flight HUD
source: v2.5 research (FEATURES.md, differentiators), owner deferred 2026-12-13
area: ui
severity: minor
files:
  - src/render/hud/draw.ts
  - src/app/hud-model.ts
---

## Problem

Oolite's HUD has a fuel scoop status element (`Resources/Config/hud.plist:60`, drawn by `drawScoopStatus:`,
`src/Core/HeadUpDisplay.m:2857`) that shows whether the scoop is fitted and when it is scooping cargo or fuel.
Wegolite draws none, for cargo since v2.4 and for sun skimming in v2.5, where the player sees only the
"Fuel scoop active." message. The owner deferred the indicator at the v2.5 scoping (2026-12-13).

## Solution

Port the element's states, colours and position from `hud.plist` and `drawScoopStatus:`, fed from the sim's
scoop state through the HUD model, with a FIDELITY row closed or updated.

## Closed (Phase 30, plan 30-05)

The HUD draws Oolite's indicator as its twelfth element, `scoop`, at `hud.plist` x -132, y 92, with all four
states of `dialFuelScoopStatus`: nothing without a working scoop, ready, active (fuel flows or a pod is towed)
and a full hold (`src/render/hud/draw.ts`, `src/app/hud-model.ts`; FIDELITY E-418, D-03). The probe names the
state as `hud.scoop`. `tests/hud/scoop-status.test.ts` proves the states, shapes, colours and the pulse.
