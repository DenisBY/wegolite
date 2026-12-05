---
created: 2026-12-02T05:00:00.000Z
title: Port the player's fleeing status, so the AI's isFleeing reads Oolite's answer for the player
source: Phase 23 plan 23-34 (WorldView.isFleeing), carried into Phase 23.1 by plan 23-01
area: sim/combat, sim/world
severity: minor
resolves_phase: 23.1
files:
  - src/sim/combat/state.ts (the fleeing status across updates and the time the player last fired)
  - src/sim/combat/step.ts (the per-update status machine)
  - src/sim/world/view-impl.ts (`isFleeing(PLAYER_ID)`)
  - src/sim/npc/stats.ts (a fact carrying the status to the view)
  - tests/sim/world/view.test.ts ("should never call the player fleeing", the tripwire: it fails once the machine answers)
  - FIDELITY.md (the divergence row plan 23-25 adds)
---

## Problem

`WorldView.isFleeing(PLAYER_ID)` answers false in Phase 23. Oolite's `ship.isFleeing` for the player is
`fleeingStatus >= PLAYER_FLEEING_CARGO` (`OOJSShip.m:982-984`), and the status is a small machine the player's
update runs every frame (`PlayerEntity.m:3075-3100`):

- NONE when docked, at green, or at yellow with full energy; UNLIKELY falls back to NONE above 60 % energy or below red;
- MAYBE or UNLIKELY becomes CARGO when the last cargo dump is later than the last shot;
- MAYBE falls back to NONE, and LIKELY to UNLIKELY, when the player fired in the last 10 seconds;
- NONE becomes MAYBE at red when the player has not fired for 10 seconds and flies above 75 % of its top speed;
- MAYBE or CARGO becomes LIKELY on the same terms plus energy below 50 % and a shield below 25 %.

What it reads: the alert condition (`WorldView.alertCondition`, plan 23-34), the time the player last fired
(`last_shot_time`, set whenever a ship fires, `ShipEntity.m:10381`), the speed, the energy and the shields; the cargo
dump time only for the CARGO state. So the likely-fleeing state is reachable from the maybe state with no cargo dump
at all (`PlayerEntity.m:3092-3096`): a player at red who stops firing and runs at speed with low energy and a weak
shield is fleeing to Oolite's AI.

The AI's readers are `isAggressive`, `isFighting` and `isEscaping` (`oolite-priorityai.js:1030-1057`). The trader
and escort reach of Phase 23 meets them when the player is the target: `RepelCurrentTarget` (`:3514`) and the
escort's defensive target choice (`:4046-4056`).

## Why Phase 23 answers false

The machine is player state Wegolite does not keep: the status across updates and a last-fired time the AI can read.
Both are new persisted player state under D-08, which belongs with the phase that needs it. In Phase 23 NPCs meet the
player only in Vitest scenarios, because the AI stays off in ordinary play until Phase 23.1, where the pirates read
the status. Plan 23-25 adds the FIDELITY row for the divergence.

## Trigger

Phase 23.1 (pirates in ordinary play), or any earlier change that gives the player a fleeing status: the test
"should never call the player fleeing" in `tests/sim/world/view.test.ts` then fails and points here.

## Fix

Keep the status and the last-fired tick in the player's combat state, run the machine after the player's combat
step with Oolite's order and thresholds, carry the status to the view as a step fact, and answer
`isFleeing(PLAYER_ID)` as `status >= CARGO`. Replace the false-pinning test with Oolite's cases, and close the
FIDELITY row.

## Closed

Closed by plan 23.1-06 (Phase 23.1, 2026-12-05). `PlayerCombatState.fleeing` holds Oolite's status, stepped once per
stepped tick by `stepFleeing` (`src/sim/combat/fleeing.ts`, `PlayerEntity.m:3081-3097`) with the shot time as the
update start sees it; `NpcStepFacts.playerFleeing` carries `status >= CARGO` to `WorldView.isFleeing(PLAYER_ID)` and the
player's threat hull. The tripwire test is replaced by positive cases, and the combat line prints `|flee:<n>` only
when the status is not NONE. Only the CARGO branch stays open (no jettison before Phase 24): FIDELITY E-329 is narrowed
to it, with the todo `2026-12-04-player-fleeing-cargo-branch.md` and the guard
`tests/guards/player-flee-cargo-tripwire.test.ts`.
