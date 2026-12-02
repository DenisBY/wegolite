---
created: 2026-12-02T07:00:00.000Z
title: Resolve the comms entity params (`#<id>`) in the HUD before priority ships speak
source: Phase 23 plan 23-15 (entityCommsParams); found during execution
area: app
severity: major
files:
  - src/app/session/event-router.ts (the `commsMessage` arm: resolve `#<id>` params before `expandComms`)
  - src/ui/comms-text.ts (or a resolver beside it: class, name and crew name per param name)
  - src/sim/ai/priority/comms.ts (`commsEntityRef`, `entityCommsParams`: the reference format)
  - FIDELITY.md (a row for the crew name, which Oolite draws from the ship's crew)
---

## Problem

Oolite's `entityCommsParams(entity)` (`oolite-priorityai.js:795-835`, pin
7437f22) fills three template params from an entity: `oolite_entityClass`
(`shipClassName`), `oolite_entityName` (`shipUniqueName`, else `displayName`)
and `oolite_entityCrew` (the first crew member's name, `player.name` for the
player, the entity name when there is no crew). The compiled comms strings use
`[oolite_entityName]` (thanks for help, the pirate demand, the police lines).

The sim holds no names (PITFALLS C4 point 6): the ship's class and display
name are catalogue content and the commander's name is save data. So plan
23-15 gives each of the three params the entity's reference `#<id>`
(`commsEntityRef`), valid within the tick of the event (per-world id scope,
CONTEXT D-06). The router of plan 23-13 substitutes params as text, so today a
message naming an entity would show `#123` where Oolite shows a name.

Nothing spawns a priority AI yet (`tests/guards/priority-ai-unspawned.test.ts`),
so no such message reaches the HUD. The first plan that spawns priority ships
(plan 23-23 or 23-33) must land this first.

## Solution

In the router's `commsMessage` arm, before `expandComms`, replace each param
value of the form `#<digits>` with the entity's text by the param's name:
`oolite_entityClass` the catalogue name of the spec key, `oolite_entityName`
the same name (`identName`, as `commsSenderName` already does), and
`oolite_entityCrew` the commander's name for the player and the entity name
otherwise (Wegolite models no NPC crew; record that in FIDELITY.md). An id no
longer in the world resolves to nothing and the message is dropped, as for a
sender that left. Tripwire: the priority-ai-unspawned guard; add a router test
with a `#<id>` param in the same commit.

## Resolution

- 2026-12-02 (plan 23-24, the first plan that spawns priority ships): the
  router's `commsMessage` arm resolves every `#<id>` param before
  `expandComms` (`resolveCommsParams` in `src/app/session/event-router.ts`):
  `oolite_entityClass` and `oolite_entityName` the NPC's compiled name,
  `oolite_entityCrew` the same name (no NPC crew, FIDELITY E-310); the player
  is the Cobra Mark III with the commander's name as crew. A reference to an
  entity no longer in the live list, or to a static body, drops the message
  (FIDELITY E-311). Router tests in `tests/app/session/event-router-comms.test.ts`.
