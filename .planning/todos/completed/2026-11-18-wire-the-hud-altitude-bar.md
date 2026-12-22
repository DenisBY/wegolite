---
created: 2026-11-18T12:00:00.000Z
title: Add the ALT first-use hint (the ALT bar itself is wired since 2026-12-01)
area: hud
resolves_phase: 30
severity: minor
files:
  - src/render/hud/draw.ts
  - src/app/hud-model.ts
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

The flight HUD draws the ALT bar as a constant 0.92 (`src/render/hud/draw.ts`), although the sim already computes
the altitude dial (`dialAltitude`) that Oolite's `drawAltitudeBar:` shows. The bar therefore never changes near a
planet or the sun. Found while planning the first-use gauge hints (quick task 261118-ioj), which skipped the ALT hint
for this reason.

## Solution

Feed the bar from the sim's altitude dial through the HUD model, as Oolite's `drawAltitudeBar:` does (check its
scale, colour change and the 40,000 m dial in `HeadUpDisplay.m` at the pin), pin it with unit tests, then add the
ALT first-use hint ("ALT: altitude above the planet …") to the hint table from 261118-ioj.

## Status (2026-12-01)

The bar half is done: the ALT bar reads `dialAltitude` through `HudBars.altitude` with Oolite's colours and
critical flash (`altitudeBarColor`, `tests/hud/altitude-bar.test.ts`), found again by the owner in the Phase 22.3
UAT. Left open: the ALT first-use hint from 261118-ioj.

## Closed (Phase 30, plan 30-06)

The ALT first-use hint is in the hint table as the id `altitude`, last in the list: "ALT: altitude — fly slowly near
a planet, or the ship overheats". It comes once, in flight, the first time the ship is below 10 km over the planet (the
ALT bar's red level, compared strictly below), and it reads the planet's dial alone (`planetAltitudeDial` in
`src/sim/combat/alert.ts`) and never the bar, which also reads the sun's surface (`src/app/hints.ts`, D-07, D-08).
`tests/app/hints.test.ts` and `tests/app/session/render-driver.test.ts` prove the levels, and a small sun does not
trigger it.
