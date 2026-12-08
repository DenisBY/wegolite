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

## Solution

Add it in Phase 26 with the repopulation, under the same measured traffic ceiling: the patrol check on the station's
record, the launch through `launchFromStation` with the role `police-station-patrol`, and the shared launch counter. Then
close the FIDELITY row that Phase 25 writes for the cut.

## Tripwire

None yet. Phase 25's station plan adds one with the FIDELITY row, for example on the first repopulation launch from the
station.
