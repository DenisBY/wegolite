---
created: 2026-12-23T12:00:00.000Z
title: Port the Quirium Cascade Mine and the flight of NPC ships from it
source: v2.6 milestone scoping, owner decision 2026-12-23 (REQUIREMENTS.md S2, CBT-30)
area: combat
severity: minor
files:
  - src/sim/combat/
  - src/sim/ai/priority/responses.ts (`standardCascadeWeaponDetected`)
---

## Problem

Oolite sells `EQ_QC_MINE` (`Resources/Config/equipment.plist`, tech level 6, 2,500 Cr), a pylon weapon dropped behind the ship. Its blast
grows over time and can set off the ships it catches (`src/Core/Entities/OOQuiriumCascadeEntity.m`; `cascadeIfAppropriateWithDamageAmount:`,
`ShipEntity.m:11381`; `launchCascadeMine`, `:10755`; `launchMine:`, `PlayerEntity.m:5282`, pin 7437f22). NPC ships flee it
(`cascadeWeaponDetected`, `oolite-priorityai.js:5013-5021`). Wegolite has the ship's response only, with no weapon that causes it.

## Solution

Use the typed pylons and the launch path of v2.6. Port the cascade as its own growing blast through the damage ledger, the chain reaction,
the legal consequences, and the cut behaviours `behaviourAvoidCascadeExplosion` and the station's cascade handler.

## When to act

After v2.6 ships missiles. It blocks nothing.
