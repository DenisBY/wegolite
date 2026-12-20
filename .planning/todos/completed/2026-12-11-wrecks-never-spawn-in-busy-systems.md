---
created: 2026-12-11T17:55:00.000Z
title: Ships leave no wrecks in systems with more than 127 live entities
source: plan 26-13 soak, read by a reviewer during the ceiling decision, 2026-12-11
area: combat
severity: minor
files:
  - src/sim/world/debris.ts (WRECKAGE_ENTITY_LIMIT)
  - FIDELITY.md (E-74)
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

A wreck spawns only while at most 127 entities are live (half of `MAX_ENTITIES` 256, FIDELITY E-74). A busy
system starts above that: Dizaoner (galaxy 0 system 166, epoch 2) starts at 134. In the 26-13 soak all 57 wrecks
drawn there in one simulated hour were refused, so no destroyed ship left a wreck. In Onisqu (119 at the start)
1 of 47 was refused.

## Oolite behaviour (pin 7437f22)

The same gate (`ShipEntity.m:8047`), but half of a universe of 2048 entities, so a stock system does not reach it.

## Why not now

It predates Phase 26 and the repopulation ceiling does not change it. A fix needs its own choice (a gate that
counts wrecks alone, or a higher share) and a measurement of the entity peak and cost.

Closed by plan 32-03: `wreckAdmitted` now uses the debris gate (`DEBRIS_ENTITY_LIMIT`, 243.2), `WRECKAGE_ENTITY_LIMIT` is gone, and FIDELITY E-74 and the PROJECT.md debris row say why (Phase 32 D-04, D-05).
