---
created: 2026-12-13T05:30:00.000Z
title: Drop the unused SaveControllerDeps.syncEconomyProbe member
source: Phase 26.1 plan 26.1-11 SUMMARY (follow-ups); carried by 26.1-12 to 26.1-16 as out of scope
area: session
resolves_phase: 31
severity: trivial
files:
  - src/app/session/save-controller.ts
  - src/app/game-session.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Since save format 7 (26.1-11) the save controller no longer calls `SaveControllerDeps.syncEconomyProbe`
(`src/app/session/save-controller.ts:86`): the in-flight restore that refreshed the economy probe after a Load is
gone. The member is still declared and still supplied by `src/app/game-session.ts` and by about eight test
callers, so the dependency list claims a need the controller no longer has.

## Solution

Remove the member from `SaveControllerDeps` and from every caller that builds the deps (the game session and the
session test doubles). `StationController`'s own `syncEconomyProbe` dependency is unrelated and stays. No behaviour
change; `typecheck` finds every caller.
