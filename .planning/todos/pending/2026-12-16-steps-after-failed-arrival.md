---
created: 2026-12-16T12:00:00.000Z
title: The rest of a frame's fixed steps still run after a failed hyperspace arrival
area: app
severity: minor
files:
  - src/app/session/hyperspace-controller.ts
  - src/app/game-loop.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

When the destination cannot be built, the hyperspace controller shows the
failure surface and sets `paused` and `failed`
(`src/app/session/hyperspace-controller.ts:301-311`), with the comment "no
further steps". The accumulator loop does not read either flag inside a frame
(`src/app/game-loop.ts:61-73`), so the steps that the same frame still owes (at
most four) run on the old system. From Phase 29 on one of them can kill the
player at the planet and open the game-over screen over the failure surface.
Found by Codex in the Phase 29 plan review, round 2; read in the code, not
reproduced.

## Fix

Reset the loop when the arrival fails (`reset()` already stops the running
frame), and test a frame that still owes a step.

Triage: can wait. It needs a failed arrival, which only a defect or the injected
test fault produces.
