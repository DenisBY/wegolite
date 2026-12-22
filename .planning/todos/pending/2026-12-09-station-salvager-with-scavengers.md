---
created: 2026-12-09T10:00:00.000Z
title: Let the main station launch a scavenger for salvage near it, with the scavenger role and the faithful dock queue
source: Phase 25 execution, plan 25-13 (FIDELITY E-374); owner, 2026-12-09
area: sim/world
severity: minor
resolves_phase: v2.5 milestone planning
files:
  - src/sim/world/station-responder.ts
  - FIDELITY.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Oolite's main station script has a scan entry: with salvage (cargo pods) on its scanner it lowers its alert from red,
launches a scavenger (`launchScavenger`, role `scavenger`) and reconsiders in 60 s
(`Resources/AIs/oolite-stationAI.js`, the "Scan" entry; `behaviourStationLaunchSalvager`,
`oolite-priorityai.js:3881-3897`, pin 7437f22). The scavenger flies its own AI: it collects the pods and docks again.

Plan 25-13 did not port the entry (FIDELITY E-374, requirement AI-14): the station makes no scan for salvage and runs
its calm step instead, whose 60 s reconsideration and alert lowering are the same. Pods never expire
(`src/sim/world/debris.ts`, `src/sim/world/limits.ts`), so the player sees the pods near the station stay, where Oolite's
scavenger would pick them up.

## Why it waits

The entry itself is small, but it needs a ship type Wegolite does not have yet:

- the scavenger role and its AI (WORLD-08b, deferred with shuttles at milestone v2.4 scoping, 2026-11-25);
- the scavenger's return to the dock, which should go through the faithful station launch and dock queue
  (WORLD-13, placed in v2.5 by the owner, 2026-12-05, ROADMAP D18, and deferred again on 2026-12-13, S10); the docking stand-in's missing approach queue
  already causes station-mouth deaths (Phase 23.1 D-28), and another docking stream would add to them.

## Proposal

Owner, 2026-12-09: bring this up when milestone v2.5 is planned, and plan the salvager entry (AI-14's salvager part)
together with WORLD-13 and the scavenger role of WORLD-08b. Closing it removes E-374 and turns the reachability manifest entry
`behaviourStationLaunchSalvager` (`tests/oracles/ai/fixtures/manifest.json`, cut with E-374) into a port.

## Note (2026-12-11, plan 26-11)

Since plan 26-11 the calm step launches the station's patrol. With salvage in range it therefore queues a patrol where
Oolite's salvager entry takes the evaluation. Porting the salvager retires that fall-through: the sentence about it in
FIDELITY E-374, and the replay's one excuse (the salvage excuse of `replayStation`,
`tests/sim/world/station-responder.test.ts`, with `launchScavenger` in its `CUT_CALLS`).
