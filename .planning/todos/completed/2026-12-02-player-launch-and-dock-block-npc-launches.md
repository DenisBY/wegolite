---
created: 2026-12-02T12:00:00.000Z
title: Let the player's own launch and docking move the station's launch block, as Oolite's do
source: Phase 23 plan 23-18 (round-2 review R2-M3)
area: sim/world
severity: minor
resolves_phase: 25
files:
  - src/sim/world/departure.ts (`launchFromStation`, `dockingCorridorIsEmpty`, the launch block writes)
  - src/sim/world/world.ts (`StationRecord.launchBlockedUntil`)
  - src/sim/flight/launch.ts (`beginLaunch`: the player's launch, outside the world step)
  - src/sim/dock/step.ts (the player's docking, outside the world step)
  - tests/sim/world/launch.test.ts ("the player launch-and-dock tripwire")
---

## Problem

Oolite's dock keeps one `last_launch_time`, and the player moves it as an NPC does:

- the player's launch: `leaveDock:` calls `[station launchShip:self]` (`PlayerEntity.m:6467`), which sets
  `last_launch_time = [UNIVERSE getTime]` (`DockEntity.m:846`), so no NPC launches in the next 6 s;
- the player's docking: `[station noteDockedShip:self]` (`PlayerEntity.m:6292`) moves it through
  `noteDockingForShip:` (`StationEntity.m:1022-1038`, `DockEntity.m:525-532`), unless the player holds docking
  clearance on another bay (`:1027`; Wegolite has no docking clearance, so the write always happens).

Plan 23-18 added `StationRecord.launchBlockedUntil` (Oolite's `last_launch_time + 6 s`) and moves it on an NPC
launch, a blocked slot and an NPC docking capture. Wegolite's player launch (`src/sim/flight/launch.ts`) and dock
(`src/sim/dock/step.ts`) run outside the world step and see no `World`, so they do not move it. In Phase 23 no
production code launches an NPC (`launchFromStation` has only Vitest consumers), so nothing observable differs yet.
The launch FIDELITY row ("NPC launch from the main station (D-04)") records the gap.

## Trigger

The first production caller of `launchFromStation(` in `src/` (Phase 25 police launches, Phase 26 repopulation):
the tripwire "should find no caller of launchFromStation in src, and see its one definition" in
`tests/sim/world/launch.test.ts` fails and names this todo.

## Fix

When the first launch consumer lands, plumb the player's launch and docking into the world (the session already
holds both the flight state and the world): on the player's launch set `launchBlockedUntil = now + 720` ticks, and
on the player's docking the same, through the one write helper in `departure.ts`. Then update the tripwire to allow
the new caller, add a test that an NPC launch within 6 s of the player's launch or docking waits, and amend the
launch FIDELITY row.

## Resolution (2026-12-09, plan 25-14)

- The player's launch moves the block: the world lifecycle's launch flow (and the Node tick script) calls
  `notePlayerLaunch(world, tick)` in `src/sim/world/departure.ts` when traffic is on, which writes
  `launchBlockedUntil = tick + 720` through the one write helper, so no NPC launches in the 6 s after the
  player's (`PlayerEntity.m:6467` into `DockEntity.m:846`). A test in `tests/sim/world/launch.test.ts` pins an
  NPC launch at 719 ticks after it waiting and at 720 launching.
- The player's docking needs no write: the `docked` event ends the world, and the next launch makes a new one
  whose own block is later than any docking block could be ("drops the world on the docked event",
  `tests/app/session/world-lifecycle.test.ts`). E-264 records both.
- The first production caller, `src/sim/world/station-launch.ts` (the station's police and defence launches),
  is the only one the launch caller tripwire in `tests/sim/world/launch.test.ts` allows; a second fails and
  names Phase 26.
