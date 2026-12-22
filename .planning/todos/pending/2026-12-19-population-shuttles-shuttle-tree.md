---
created: 2026-12-19
title: The populator's shuttles do not fly the shuttle tree
area: simulation
origin: Phase 32 plan 32-06 (the shuttle tree was ported for escape capsules only)
files:
  - 'src/sim/world/population/spawn.ts (`treeOfAiFile`: `oolite-shuttleAI.js` maps to no tree)'
  - src/sim/world/population/repop-table.ts (the shuttle gate, `CUT_SHUTTLE`, line 1299 of the script)
  - src/sim/ai/priority/trees.ts (`SHUTTLE_TREE_ID`, `shuttleStart`)
  - tests/guards/priority-ai-unspawned.test.ts (the spawn-site rules)
  - tests/sim/ai/priority/shuttle.test.ts (the case "the populator's shuttles")
  - FIDELITY.md (E-390), .planning/PROJECT.md ("Scavengers and shuttles in the populator")
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

Plan 32-06 ported Oolite's shuttle AI (`oolite-shuttleAI.js`) as the `shuttle` tree, and only escape capsules fly it
(`createShuttleAi`, used by the capsule launches of plans 32-07, 32-08 and 32-11). Oolite gives the same script to the shuttles of
its traffic: the repopulator launches one from the trade station (`oolite-populator.js:1298-1305`, `StationEntity.m:1606`), and a
planet launches its own toward the station (`OOPlanetEntity.m:729-760`, with `switchAITo:@"oolite-shuttleAI.js"`). Wegolite has
neither: the repopulator's shuttle gate is decided and launches nothing (FIDELITY E-390, WORLD-08b), planets launch nothing, and
`treeOfAiFile` returns no tree for the shuttle script, so a ship added with the role `shuttle` would stay inert.

## Solution

What it would take, in order:

1. Map `oolite-shuttleAI.js` to `SHUTTLE_TREE_ID` in `treeOfAiFile` (`autoAImap.plist` already names the script for the role
   `shuttle`), and change the expectation of the case "the populator's shuttles" in `tests/sim/ai/priority/shuttle.test.ts`.
2. Launch the shuttle of the repopulator's gate from the main station's dock (`launchShuttle`: role `shuttle`, a `trader` crew when
   it has none, scan class neutral, a full plentiful cargo flag), and remove `CUT_SHUTTLE`.
3. Decide the planet's own shuttles (`OOPlanetEntity.m:565-600`, `:729-760`): they are a separate source and need the planet's
   `_shuttlesOnGround` count and its launch timer.
4. Record a shuttle that is no capsule in the oracle (`tools/ai-harness/ai-record.ts`): today's eight `shuttle/*` scenarios all fly
   a capsule, so the comms role `shuttle` and a ship with cargo and a hyperdrive are unrecorded.
5. Check the landing stand-in with traffic present: a shuttle bound for the planet lands through `behaviourLandOnPlanet`, and the
   planet spares only a ship in LAND_ON_PLANET (E-412).
6. Rerun the 20-seed, collisions and traffic acceptance runs; the traffic run's population changes.
7. Close E-390 and amend the PROJECT.md row.

## When to act

Not before the owner brings shuttles (and the scavengers recorded with them) into scope: they were deferred with WORLD-08b. It
blocks nothing in Phase 32.

Take in `2026-12-21-stand-in-dock-approach-from-behind.md` with this todo: a slow ship on the shuttle tree that starts straight behind the station flies into it. The dock faces the planet, so shuttles launched from the planet arrive on the dock's side; measure their docking journeys from their own starts all the same.

Take in `2026-12-22-new-ship-destination-default.md` too: a shuttle flies to its initial destination for the first second after its choice, and Wegolite's default is not Oolite's.
