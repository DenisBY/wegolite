---
created: 2026-12-02T04:00:00.000Z
title: Give the world view the target's weapon range, so a sniper or fly-to ship closes on an outranging target at injector speed
source: Phase 23 plan 23-09 (CBT-20), found while porting the injector behaviour sites
area: sim/npc
severity: minor
files:
  - src/sim/world/view.ts (a weapon-range member on the body or ship view)
  - src/sim/world/view-impl.ts (an NPC's forward weapon range; the player's current weapon range)
  - src/sim/npc/behaviours/attack.ts (`targetOutrangesSelf`)
  - tests/guards/target-weapon-range-tripwire.test.ts (retire with the fix)
  - tests/sim/npc/injector.test.ts (the "target-weapon-range scope cut" block becomes ordinary replays)
  - FIDELITY.md (the scope-cut row)
---

## Problem

Two Oolite injector sites read the target's weapon range:

- `behaviour_attack_sniper:` (`ShipEntity.m:4419`): `canBurn && [target weaponRange] > weaponRange && range > weaponRange`
  closes at `max_available_speed` ("outside maximum weapon range, but inside target weapon range: close to fight ASAP");
- `behaviour_attack_fly_to_target:` (`ShipEntity.m:4647`): the same term makes `closeQuickly`, which shrinks the
  slow-down range to `weaponRange x 0.5` and approaches at `max_available_speed` (4680).

The port's world view carries no weapon range for another body: an NPC's is its forward weapon's range
(`setWeaponDataFromType:`, `ShipEntity.m:6460-6464`), the player's is the weapon of the current view
(`currentWeaponStats`, `PlayerEntity.m:5425-5432`). Plan 23-09 ports every other injector site and reads the term
as false (`targetOutrangesSelf()` in `attack.ts`), so both behaviours fly as against a target with their own weapon
range. The fixture `tests/oracles/npc/injector/fixtures/sites.json` already records the C's speed for an outranged
target (`site-sniper-*-far-outranged`, `site-flyToTarget-*-outranged`).

## Trigger

`tests/guards/target-weapon-range-tripwire.test.ts` fails as soon as `src/sim/world/view.ts` declares a weapon-range
member while `targetOutrangesSelf()` still answers false. Also revisit when Phase 23.1 switches fights on in ordinary
play (CBT-19): from then on a sniper or fly-to ship with injectors meets outranging targets.

## Fix

Add the member to the view (NPC: the forward weapon's range from the compiled record or `weaponTypes.forward`;
player: the current weapon's range), make `targetOutrangesSelf(view, targetId, weaponRange)` compare it, move the
cut cases of `injector.test.ts` into the ordinary replay, retire the tripwire and amend the FIDELITY row.

## Closed

Closed by plan 23.1-05 (Phase 23.1, 2026-12-05). `WorldView.targetWeaponRange` reports an NPC's forward weapon range
(the populator's override, else the compiled weapon) and the player's laser on the current view
(`NpcStepFacts.playerWeaponRange`, `PlayerEntity.m:5426-5433`); `targetOutrangesSelf(view, stats, target)` compares it
at the sniper (`ShipEntity.m:4419`) and fly-to (4647) sites. Every case of `sites.json` replays against the C's speed,
the tripwire is retired, and FIDELITY E-255 and E-257 read faithful.
