---
created: 2026-12-23T12:00:00.000Z
title: Port the Integrated Targeting System (dim frames on every remembered target)
source: v2.6 milestone scoping, owner decision 2026-12-23 (REQUIREMENTS.md S6, CBT-31)
area: render
severity: minor
files:
  - src/render/hud/draw.ts
  - src/sim/player/outfitting.ts
---

## Problem

Oolite sells `EQ_INTEGRATED_TARGETING_SYSTEM` (`Resources/Config/equipment.plist:343-352`, tech level 11, 1,500 Cr; it requires
`EQ_TARGET_MEMORY` and `EQ_SCANNER_SHOW_MISSILE_TARGET`). It draws a dim frame without text on every target in the target memory
(`src/Core/HeadUpDisplay.m:2495-2527`, pin 7437f22). v2.6 brings the two items it requires (CBT-28, CBT-29) but not this one.

## Solution

After CBT-28 and CBT-29: add the item to the F3 list with its `requires_equipment` condition, make it damageable like the others, and
draw the extra frames from the target memory. It needs no new simulation state.

## When to act

Any time after the targeting phase of v2.6. It blocks nothing.
