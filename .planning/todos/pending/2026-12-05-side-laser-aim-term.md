---
created: 2026-12-05T10:15:00.000Z
title: Port the port and starboard term of currentAimTolerance when a side weapon is first fired
source: Phase 23.1 plan 23.1-04
area: sim/npc
severity: minor
files:
  - src/sim/npc/target.ts (`currentAimTolerance`: the side term after the aft term)
  - src/sim/npc/constants.ts (the side factor and its `randf()` draw)
  - tests/sim/npc/fire-aft.test.ts (the side-facing tripwire: the first consumer's guard)
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Oolite's `currentAimTolerance` (`ShipEntity.m:9761-9810`) widens an awful pilot's aim for the loaded weapon facing:
`basic_aim *= 1.3` for the aft facing (9777-9778) and, for the port and starboard facings, a factor that draws
`randf()` (9779-9784). Plan 23.1-04 ports the aft term, because it adds the loaded facing
(`WeaponComponent.loadedFacing`) and the aft request (`ctx.fireAft`). It does not port the side term: no compiled
hull mounts a port or starboard weapon, and no steering path requests a side facing, so the term can never apply.

The side term also takes a draw, so porting it later moves the draw count of an awful pilot that fires sideways.
That has to be checked against an oracle at the time, not guessed now.

## Why it waits

Nothing reaches it today. ATTACK_BROADSIDE and the side weapons are not in the Phase 23.1 scope.

## Tripwire

`tests/sim/npc/fire-aft.test.ts`, "the side-facing tripwire": it fails when a compiled NPC record mounts a port or
starboard weapon, when any file under `src/` passes `"port"` or `"starboard"` to `requestFire` or `.fire`, or when
the steering context gains a `firePort` or `fireStarboard` callback. Port the term (with an oracle fixture for the
draw) in the plan that trips it.
