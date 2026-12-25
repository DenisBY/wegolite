---
created: 2026-12-23T12:00:00.000Z
title: Port the extra energy unit and the shield boosters (CBT-13b)
source: v2.6 milestone scoping, owner decision 2026-12-23 (REQUIREMENTS.md S1); carried in Future Requirements since v2.5
area: combat
severity: minor
files:
  - src/sim/player/outfitting.ts
  - src/sim/combat/shields.ts
---

## Problem

The player cannot buy Oolite's Extra Energy Unit (`EQ_ENERGY_UNIT`, tech level 8, 1,500 Cr, energy recharge x 1.8) or Shield Boosters
(`EQ_SHIELD_BOOSTER`, tech level 10, 14,750 Cr, 128 more shield), both in `Resources/Config/equipment.plist` at pin 7437f22. The naval
versions are blocked by Oolite's condition script in an ordinary game. The item lived only in the archived Future Requirements and had no todo.

## Solution

Sell both at F3, apply their `script_info` values to the recharge rate and the shield maximum, and make them damageable and repairable.
Check the HUD shield bars and the threat assessment, which reads shield equipment.

## When to act

At the next milestone triage. It blocks nothing.
