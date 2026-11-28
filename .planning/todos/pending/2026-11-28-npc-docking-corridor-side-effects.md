---
created: 2026-11-28T00:00:00.000Z
title: Run Oolite's docking-corridor side effects for NPC ships, and exempt pods and plates in the corridor
area: sim
severity: minor
source: Phase 22.2 plan 22.2-03
files:
  - src/sim/dock/corridor.ts
  - src/sim/dock/step.ts
  - src/sim/combat/collide.ts
  - src/sim/world/debris.ts
  - tests/guards/npc-docking-corridor-tripwire.test.ts
---

## Problem

Plan 22.2-03 ported only Oolite's boolean `-[DockEntity shipIsInDockingCorridor:]` (`DockEntity.m:604-774`) as `shipIsInDockingCorridor`, which the collision stage asks before the narrow phase (`CollisionRegion.m:327-340`). Two things the C does are not ported:

1. **The side effects, for NPC ships.** Oolite calls the function with its side effects for every ship near the station (`CollisionRegion.m:314-321`): in the 1.5 x band the scrape damage `5 x dt x flightSpeed` and the auto-centring, the docking-clearance message, and `pullInShipIfPermitted:` that docks a ship once it is 90 % inside (`DockEntity.m:726-771`). Wegolite runs them for the player only (`stepDocking`, with the band damage of plan 22.2-05) and only the boolean for NPC ships (the stage, plan 22.2-06). Today no NPC docks or launches, so nothing consumes the missing effects.
2. **Pods and plates.** A cargo pod and an alloy plate carry no compiled bounding box (`DebrisModel { key, mass, radius }`), so they get no corridor exemption, where Oolite treats them as ships and docks a pod that drifts into the lane.

## When to act

The first NPC docking or launching behaviour (the WORLD-09 stand-in of Phase 23, NPC docking in Phases 23 and 25), or a pod or plate bounding box compiled into the debris record (then `ships-debris.json`, its schema and its golden move). `tests/guards/npc-docking-corridor-tripwire.test.ts` fails on the first of these.

## Fix

Run the side effects for NPC ships through the same predicate and the one damage ledger (the band's scrape damage and centring, the pull-in), and pass the pod and plate box to the exemption. Then move this todo to `.planning/todos/completed` and delete the guard.
