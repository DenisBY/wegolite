---
created: 2026-12-11T10:30:00.000Z
title: Initial-population ships near the witchpoint take Oolite's witchspace exit pose
source: plan 26-08 executor finding (stop-and-report), confirmed by the orchestrator, 2026-12-11
area: npc
severity: minor
files:
  - src/sim/world/population/spawn.ts
  - FIDELITY.md (E-393)
---

## Problem

Plan 26-08 gave repopulated arrivals Oolite's witchspace exit pose (FIDELITY E-393): facing the
planet, 50 m/s. The initial population does not have it. A ship the initial population places within
scanner range of the witchpoint (for example the "oolite-interceptors-witchpoint" police wing,
`oolite-populator.js:963`) starts at a random orientation and speed 0 in Wegolite.

## Oolite behaviour (pin 7437f22)

`Universe.m:2676-2690` (`addShipAt:`): any ship added within `SCANNER_MAX_RANGE` of the witchspace
exit position goes through `witchspaceLeavingEffects` (`ShipEntity.m:11800-11814`), which sets the
exit rotation and a 50 m/s flight speed. The initial population uses the same call, so it applies
there too.

## Why not in 26-08

The fix moves the twin hashes of the initial population, and plan 26-08 forbids moving any hash.
Re-pin under the standing twin-hash approval when this is done, with the cause measured.

## Closed by Phase 26.1

Plan 26.1-04: the initial population's ships near the witchpoint leave witchspace facing the planet at 50 m/s, as a repopulated arrival does (FIDELITY E-393 now covers both). The twins this moved were re-pinned with the cause measured.
