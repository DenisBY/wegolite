---
created: 2026-12-13T12:00:00.000Z
title: Port Oolite's station launch and dock queue and NPC docking (WORLD-13), deferred again from v2.5
source: v2.5 milestone scoping, owner decision 2026-12-13
area: sim/world
severity: minor
files:
  - src/sim/world/
  - src/sim/npc/
---

## Problem

WORLD-13 (faithful port of Oolite's station launch/dock queue and NPC docking) was placed in milestone v2.5 by the
owner on 2026-12-05 (ROADMAP D18, `milestones/v2.4-REQUIREMENTS.md` Future Requirements). At the v2.5 scoping on
2026-12-13 the owner deferred it again: v2.5 "Sun, Planet and Pod" is already seven phases. Until it lands, the
docking stand-in's missing approach queue lets docking traders crowd the station mouth (Phase 23.1 D-28, FIDELITY
E-343), and the NPC escape capsules of v2.5 dock through the same stand-in.

## When to act

At the next milestone triage. Closing it also closes `2026-12-05-station-queue-congestion-deaths.md` and unblocks
`2026-12-09-station-salvager-with-scavengers.md`; check the capsule docking of v2.5 against the faithful queue then.
