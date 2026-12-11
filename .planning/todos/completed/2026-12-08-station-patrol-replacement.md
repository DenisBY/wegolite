---
created: 2026-12-08T12:30:00.000Z
title: Let the main station replace a lost police patrol, as Oolite's station AI does
source: Phase 25 discussion, D-02 (owner, 2026-12-08)
area: sim/world
severity: minor
resolves_phase: 26
files:
  - src/sim/world/departure.ts
  - src/sim/world/world.ts
  - FIDELITY.md
---

## Problem

Oolite's main station launches a new patrol ship when its group has none, reconsidered every 60 s while it is calm. The
script means to ask the scanner, but its condition `conditionScannerContainsPatrol` is defined nowhere, so a patrol that is
only on the scanner does not stop the launch
(`Resources/AIs/oolite-stationAI.js`; `behaviourStationLaunchPatrol`, `oolite-priorityai.js:3851-3878`; `launchPatrol`,
`StationEntity.m:1664-1712`, pin 7437f22). It launches nothing while its group already has a patrol in flight, or while
8 defenders (`max_police`) are out. Phase 25 ports the station's police launches for an attack, an offence and a distress
call (25-CONTEXT.md D-01), but not this one, so a killed patrol does not come back.

The engine has a patrol launch too, apart from the script (found by plan 25-09): `StationEntity` starts with a patrol
interval of 300 s and a report time one interval in the past (`StationEntity.m:642-643`), and launches a patrol when the
last report is older than the interval (`:849-852`). `patrolReportIn` belongs to this second way: a patrol that reaches
its waypoint (`oolite-priorityai.js:5226-5235`) writes `last_patrol_report_time` (`StationEntity.m:1778-1781`), which
nothing else reads. But the engine's launch runs only for a station without a JS AI (`:825-827`, `hasNewAI`), and every
main station of the base game has `oolite-stationAI.js`. Only the script's launch above is therefore to be ported, and
the report has no effect on it. Wegolite clears the waypoint and makes no such call (FIDELITY E-328,
`SET_BUT_CUT_FLAGS` in `src/sim/ai/priority/responses.ts`). Phase 26 confirms that cut when it adds the launch.

## Solution

Add it in Phase 26 with the repopulation, under the same measured traffic ceiling: the patrol check on the station's
record, the launch through `launchFromStation` with the role `police-station-patrol`, and the shared launch counter. Then
close the FIDELITY row that Phase 25 writes for the cut.

## Tripwire

`tests/guards/station-patrol-tripwire.test.ts` (plan 25-13, FIDELITY E-375): it fails, naming this todo, on the first
writer of `populator.nextTick` or `populator.rolls` under `src/sim/` outside the sanitiser, the codec and the creation
code, or on a station launch of the role `police-station-patrol`; and it fails once this todo is no longer pending.

## Closed

Closed on 2026-12-11 by plan 26-11. The calm station asks for a patrol when its group holds none and none waits in its
launch queue (`thinkStation`, `src/sim/world/station-responder.ts`); `queuePatrol` (`src/sim/world/station-launch.ts`)
queues it under the shared counter and the repopulation ceiling, and the release launches it into the station's group. The
tripwire guard went with the launch. `patrolReportIn` stays cut (FIDELITY E-328).
