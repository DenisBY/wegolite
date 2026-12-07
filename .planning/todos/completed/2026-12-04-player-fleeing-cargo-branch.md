---
created: 2026-12-05T16:00:00.000Z
title: Reach the player's CARGO fleeing status once the player can jettison cargo
source: Phase 23.1 plan 23.1-06 (the player's fleeing status machine)
area: sim/combat, sim/world
severity: minor
resolves_phase: 24
files:
  - src/sim/sim.ts (`stepPlayerFleeing` passes `cargoDumpedSinceShot: false`)
  - src/sim/combat/fleeing.ts (the CARGO branch of `stepFleeing`, `PlayerEntity.m:3086-3087`)
  - src/sim/combat/state.ts (the player's last cargo-dump time, if kept in the combat state)
  - tests/guards/player-flee-cargo-tripwire.test.ts (the tripwire: it fails once a jettison command or a cargo-dump time appears in src/sim)
  - FIDELITY.md (E-329, the divergence row narrowed to the CARGO branch)
---

## Problem

Plan 23.1-06 ported the player's fleeing status machine (`PlayerEntity.m:3081-3097`) except one input. Oolite's
third branch turns MAYBE or UNLIKELY into CARGO when the player dumped cargo after its last shot
(`PlayerEntity.m:3086-3087`):

```objc
} else if ((fleeing_status == PLAYER_FLEEING_MAYBE || fleeing_status == PLAYER_FLEEING_UNLIKELY) && cargo_dump_time > last_shot_time) {
    fleeing_status = PLAYER_FLEEING_CARGO;
```

CARGO is the lowest status `ship.isFleeing` reports for the player (`fleeingStatus >= PLAYER_FLEEING_CARGO`,
`OOJSShip.m:982-984`), and the threat assessment cuts a fleeing player to a fifth (`OOJSShip.m:3904-3906`). So in Oolite
a player at red who stopped firing, flies fast and dumps cargo reads as fleeing to the pirates (`isAggressive`,
`isFighting`, `oolite-priorityai.js:1030-1055`) at once, without the low energy and weak shield that LIKELY needs.

Wegolite has no jettison before Phase 24, so `stepPlayerFleeing` in `src/sim/sim.ts` passes
`cargoDumpedSinceShot: false` and CARGO is unreachable. FIDELITY E-329 records the divergence.

## Trigger

Phase 24 (the player's jettison), or any earlier change that gives `src/sim` a jettison command kind or a cargo-dump
time: `tests/guards/player-flee-cargo-tripwire.test.ts` then fails and points here.

## Fix

Keep the tick of the player's last cargo dump (Oolite's `cargo_dump_time`, set when the player jettisons a pod) beside
the shot timers, compare it with the last shot time as `cargo_dump_time > last_shot_time`, and pass the result as
`cargoDumpedSinceShot` in `stepPlayerFleeing`. Add the MAYBE and UNLIKELY to CARGO rows and the CARGO to LIKELY row
through a real dump to `tests/sim/combat/fleeing.property.test.ts`, make FIDELITY E-329 faithful, and delete the
tripwire and this todo. If the dump time enters the hashed combat state, print it with pristine-omit.

## Resolution

Closed by plan 24-08 (Phase 24, D-03, 2026-12-07). The player's jettison sets the latch
`PlayerCombatState.cargoDumpedSinceShot`, a shot or a launch clears it, and `fleeingInputsAtStart` in `src/sim/sim.ts`
passes it, so MAYBE and UNLIKELY reach CARGO on the tick after a dump. A latch instead of the dump tick the fix above
proposes: both tick clocks saturate at 100 s and would lose the order. FIDELITY E-329 is faithful and
`tests/guards/player-flee-cargo-tripwire.test.ts` is deleted.
