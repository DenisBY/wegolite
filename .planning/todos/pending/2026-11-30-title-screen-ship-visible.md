---
created: 2026-11-30T12:00:00.000Z
title: Show the ship on the title screen as Oolite does (its light is ported but hidden by the title overlay)
source: Phase 22.3 plan 10 (owner decision 2026-11-30; FIDELITY E-236)
area: ui
severity: minor
files:
  - index.html
  - src/ui/title.ts
  - src/render/menu-scene.ts
  - tests/render/menu-scene.test.ts
  - tests/e2e/title-overlay.spec.ts
  - FIDELITY.md
  - CHANGELOG.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Oolite shows its demo ship on the title screen, lit by the demo light: the sun light moved to
`DEMO_LIGHT_POSITION` (`Universe.h:160`, `Universe.m:6103-6105`) with the sun's diffuse and specular
colours and the docked ambient 0.2 (`Universe.m:272-274, 4513`).

Wegolite draws the menu scene's Cobra (`src/render/menu-scene.ts`, lit as Oolite's since plan 22.3-10)
behind `#title-screen`, an opaque full-viewport overlay (`index.html:76-87`, after
`<canvas id="view">` at `:1501`, the overlay at `:1508`), which is hidden only when a session installs
a system scene (`src/ui/title.ts:157-162`, `src/app/session/start-session.ts:899`). Players therefore
never see the ship or its light. By the owner's decision of 2026-11-30 plan 22.3-10 kept the light and
its Node pins, took no browser reading of it and wrote no CHANGELOG line for it.

## Solution

Show the ship on the title screen as Oolite does. That is an owner decision on the title design (the
overlay's layout, its background, where the ship sits), so ask first. Then take the browser reading
of the title light that plan 22.3-10 skipped (the light's Node pins in `tests/render/menu-scene.test.ts`
stay), update FIDELITY E-236, and add a CHANGELOG line.

## Tripwire

`tests/e2e/title-overlay.spec.ts` boots the game as a player does and asks the browser whether
`#title-screen` is displayed, opaque and on top of `#view` at the centre and at four points a quarter
of the way in from its corners (`document.elementFromPoint`). It fails, naming this todo, when the
overlay stops covering the canvas; three injected styles (display none, a `z-index` on `#view`, a
translucent background) give each of its reasons a failing input. Its limits: it checks Chromium at
the suite's 1280 x 720 viewport at boot, before any session, and does not see Firefox, another viewport
size, a CSS `filter` or `mix-blend-mode` on the overlay, a translucent child drawn over an opaque
overlay, or a later path that returns to the title after a session, so a change of the title design
must still read this todo. It runs in the full Chromium suite (`verify-full` and every CI run), not in
`verify`'s fast subset.
