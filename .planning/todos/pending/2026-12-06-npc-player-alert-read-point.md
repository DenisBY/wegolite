---
created: 2026-12-06T10:30:00.000Z
title: NPCs read the player's alert computed after the tick's steps; check Oolite's read point
source: Phase 23.1 code review fix F1 (23.1-REVIEW-FIX.md, "For you to decide")
area: sim/npc
severity: minor
resolves_phase: null
resolves_milestone: null
files:
  - src/sim/sim.ts (NpcStepFacts.playerAlert, computed after the flight and combat step)
  - src/sim/npc/stats.ts (NpcStepFacts)
  - FIDELITY.md (row E-329, the player fleeing status)
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Review fix F1 moved the inputs of the player's fleeing machine to the start of the tick, where
Oolite's `updateAlertCondition` reads them (`PlayerEntity.m:2384-2432`, `:3081-3097` at pin
7437f22). The fact the NPCs read as the player's alert (`NpcStepFacts.playerAlert`) is still
computed after the tick's steps. Nobody has established where the player falls in Oolite's
per-frame entity update order relative to the NPCs, so the NPC read may be a tick early or late
against Oolite.

## Solution

Find the player's place in `Universe.m`'s update loop at the pin, relative to the NPC ships. Then
either move `playerAlert` to the same read point as the fleeing inputs, or record the difference
in FIDELITY E-329. Use the test-decision consensus for any hash re-pin.
