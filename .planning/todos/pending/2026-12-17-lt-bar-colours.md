---
created: 2026-12-17
title: Give the LT bar Oolite's colours
source: Phase 30, plan 30-06
area: hud
severity: minor
resolves_phase: 36
files:
  - src/render/hud/draw.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

Our LT bar (laser temperature) is always green, while Oolite's `drawWeaponTempBar:` (`HeadUpDisplay.m:2229-2258`)
draws it green up to 0.25, yellow above 0.25 and red above 0.80, with no flash. Found in plan 30-06 while porting the
same colours for the CT bar (`cabinTempBarColor`, FIDELITY E-421), which that phase needed because the cabin now
gets hot. The phase does not change the LT bar, so it was left alone.

## Solution

One colour function beside `cabinTempBarColor` in `src/render/hud/draw.ts`, used by the LT bar, a table test in the
form of `tests/hud/cabin-temp-bar.test.ts` (the thresholds 0.25 and 0.80, no flash), and a FIDELITY row for
`HeadUpDisplay.m:2229-2258` that is faithful, since the yellow and red are the HUD's palette as for the other bars.
