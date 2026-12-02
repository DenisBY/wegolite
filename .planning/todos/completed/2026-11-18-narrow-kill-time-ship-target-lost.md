---
created: 2026-11-18T09:00:00.000Z
title: Narrow the kill-time shipTargetLost before a second AI module defines onEvent
area: sim
severity: minor
resolves_phase: 23
files:
  - src/sim/world/kill.ts
  - src/sim/ai/pilots/flight-script.ts
  - src/sim/ai/registry.ts
  - tests/guards/on-event-handlers.test.ts
  - .planning/phases/17-npc-fire-and-hits-on-the-player/17-CONTEXT.md
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

When a ship dies, the kill path (`notifyKill` in `src/sim/world/kill.ts`, Phase 15 criterion 1) posts
`shipTargetLost` at kill time to every live ship whose `nav.targetId` is the victim, and tells the killer
regardless of its own target. Oolite gates `noteTargetDestroyed` on the primary target and tells third parties one
update later through `noteLostTargetAndGoIdle`. So a holder can receive `shipTargetLost` twice (at kill time, then
from its own steering on its next update), and every `onEvent` must be idempotent for that event.

That is harmless today: the one AI module with an `onEvent` handler, `flight-script`, takes `shipTargetLost`
idempotently (it finishes the script once; a second delivery finds the phase already done). `test-pilot` has
`think` only. Phase 17 (D-12) adds no second handler: fire reads its target from `nav`, and the gate and the
behaviours refuse a dead or missing target.

The risk is a later AI module with its own `onEvent`: it would receive the kill-time broadcast and could treat it
as news, or act twice.

## When to act

The first time a second module in `AI_REGISTRY` defines `onEvent` (a combat, escort or trader AI that reacts to
target loss). Narrowing the kill-time notification changes the wording of Phase 15 criterion 1, so it needs the
owner's edit to that criterion before any code change: this phase does not make that edit. The plan that adds the
handler must:

- put the owner edit in its `read_first` and get it approved,
- decide which recipients keep `shipTargetLost` (the killer, ships whose `nav` target is the victim, escort
  groups),
- test that a ship killed while two others target it queues exactly one `shipTargetLost` to each, and that
  `flight-script` stays idempotent when it receives it twice.

## Guard

`tests/guards/on-event-handlers.test.ts` (D-13.3) counts the modules in `AI_REGISTRY` that define `onEvent` and
fails above one. Its failure message names this file and the owner edit to Phase 15 criterion 1. The commit that
adds the second handler raises `MAX_ON_EVENT_HANDLERS` together with the narrowing decision.

## Resolution (2026-12-02, plan 23-05, Phase 23 D-13)

The owner approved the narrowing and the criterion edit (Phase 23 D-13). Recipients, as in Oolite:

- `notifyKill` (`src/sim/world/kill.ts`) tells only the normalised NPC killer. When the victim was its
  `nav.targetId` it gets `shipTargetLost` (`a` = `b` = the victim) and `shipTargetDestroyed`, and its target is
  cleared (`noteTargetDestroyed`, `ShipEntity.m:8806-8813`); then every NPC killer gets `shipKilledOther`
  (`:7758-7762`). A killer still in a tracking behaviour hears a second, target-less `shipTargetLost` from its own
  steering on its next update, as Oolite's `noteLostTargetAndGoIdle` does.
- Third-party holders are not told at kill time: one whose behaviour tracks its target learns one update later
  from its own steering, exactly once; one that does not track never hears of it. `retireShip`
  (`src/sim/world/retire.ts`) follows the same rule and posts no event.
- `shipTargetLost` from the steering now carries the held id in `b` (absent when none was held), for plan 23-11's
  `noteLostTarget` clears.

Tests: `tests/sim/world/kill.test.ts` (two tracking holders get exactly one each, a non-tracking holder none; the
killer's order and its second event), `tests/sim/world/retire.test.ts`, and `tests/sim/ai/flight-script.test.ts`
(idempotent on a double delivery). Phase 15 criterion 1 in `.planning/milestones/v2.3-ROADMAP.md` is edited to
Oolite's rule, citing D-13. `tests/guards/on-event-handlers.test.ts` now allows two handlers (`flight-script`,
`priority`), raised in the commit that gives `priorityAi` its `onEvent`.
