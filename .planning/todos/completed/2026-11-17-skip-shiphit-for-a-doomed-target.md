---
created: 2026-11-17T10:30:00.000Z
title: Skip shipHit for a target already lethal in the same tick, when shipHit gets its first consumer
area: sim, audio
severity: minor
resolves_phase: 23
files:
  - src/sim/combat/ledger.ts
  - src/sim/combat/step.ts
  - .planning/phases/16-wreckage-cargo-and-the-entity-cap/16-VERIFICATION.md
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

A ship doomed earlier in a tick still receives `shipHit` from a later hit in the same tick, so a hit sound or
hit flash would double over the explosion. Phase 15's review named the fix: skip `shipHit` for a target that is
already lethal inside `applyLedger`. Phase 16 did not change it, because `shipHit` has no consumer today (no
audio, no hit flash), so nothing can double. The owner accepted that on 2026-11-17 (UAT test 5, D16-14) on
condition that this is not forgotten.

## When to act

The first time anything subscribes to `shipHit`: audio (AUD-01..AUD-03, unscheduled), a hit flash or screen
shake on the player (check Phase 17, NPC fire and hits on the player), or a HUD hit indicator. Add this check
to that plan's `read_first` and acceptance criteria, with a test that a ship killed by two hits in one tick
emits one `shipDestroyed` and no `shipHit` after the lethal one.

## Guard

`tests/guards/ship-hit-consumers.test.ts` (Phase 17, D-13.2) fails as soon as any `src` file other than
`src/sim/events.ts` and `src/sim/combat/ledger.ts` names `shipHit`, which includes a subscriber row in the event
router. Its failure message names this file. The commit that adds the first consumer takes the skip with it and
updates the guard's allowlist. This todo stays pending until then.

## Closed

Closed by plan 23-21 (Phase 23), folded into the phase as a `resolves_phase: 23` todo. `applyLedger` now skips a
record on a ship, pod or buoy that an earlier record of the same call brought to 0, as Oolite's `takeEnergyDamage`
returns at once for a dead ship (`ShipEntity.m:11420-11421`): no write, no `shipHit`, no `HitReaction`. A ship
killed by two hits in one tick gets one `shipHit` and one `shipDestroyed`, and no AI event after the lethal hit
(`tests/sim/combat/ledger.test.ts`, `tests/sim/combat/hit-reaction.test.ts`). `shipHit` still has no consumer: the
priority AI reads the ledger's hit reactions, not `shipHit`, so `tests/guards/ship-hit-consumers.test.ts` keeps its
rule (its message still names this todo's old pending path; the next consumer's commit updates it).
