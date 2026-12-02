---
created: 2026-11-19T03:00:00.000Z
title: Let targetTargetsSelf see the player's ident lock
area: sim
severity: minor
resolves_phase: 23
files:
  - src/sim/npc/behaviours/attack.ts
  - src/sim/npc/target.ts
  - .planning/phases/17-npc-fire-and-hits-on-the-player/17-REVIEW.md
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

Phase 17 code review WR-01. `targetTargetsSelf` (`src/sim/npc/behaviours/attack.ts:90-106`) always reports
that the player does not target the NPC; its doc says the player "never targets an NPC". Since Phase 13 the
player can ident-lock an NPC, and in Oolite that lock sets the player's `primaryTarget`
(`PlayerEntity.m:3739-3746`). Phase 17 made weapon heat live, so the ATTACK_TARGET weapons-heating back-off
(`ShipEntity.m:4122`) is now reachable: an opted-in attacker (the `?test=1` attacker hook) backs off once its
weapon heats even while the player has it locked, where Oolite would keep attacking.

No effect in ordinary play: populated ships have `ai: null` and never steer or fire.

## Fix

Expose the player's ident target to the NPC view and read it in `targetTargetsSelf`, or record the divergence
explicitly in the Phase 14 divergences row. Fixing it moves the attacker's trajectory once it heats, so the Node
twin and browser pins that depend on a heated attacker need re-measuring. Owner decision (raised at Phase 17
sign-off).

## Closed

Closed by plan 23-21 (Phase 23), folded into the phase because escorts and traders attack too. The fix took the
first option: `targetTargetsSelf` (`src/sim/npc/behaviours/attack.ts`) reads the player's ident lock through
`WorldView.playerIdentTarget`, which `NpcStepFacts.playerIdentTarget` carries from `stepSim` (plan 23-04), as
Oolite's lock makes the locked ship the player's primary target (`PlayerEntity.m:3739-3746`). A heated attacker
the player has locked keeps attacking (`ShipEntity.m:4122-4126`); `tests/sim/npc/attack.test.ts` proves it through
the real `stepSim` with the player's combat state. The Phase 14 cut "the player never targeting an NPC" is
reversed in `.planning/PROJECT.md`, with FIDELITY.md row E-283. The Node twin (`tests/app/session/tick-parity.test.ts`)
did not move; the browser twin's re-measure is in `23-21-SUMMARY.md`.
