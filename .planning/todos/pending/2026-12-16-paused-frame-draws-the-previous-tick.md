---
created: 2026-12-16T00:00:00.000Z
title: Keep the last presented pose on screen when the game is paused
source: Phase 28 code review IN-06 (28-REVIEW.md), external review (Codex)
area: app
severity: minor
files:
  - src/app/session/frame-loop.ts
  - src/app/session/render-driver.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

`createFrameLoop` draws an unpaused frame at the interpolation alpha that `simDriver.advanceFrame` returns, and a
paused frame at alpha 0. Alpha 0 is the pose of the previous tick, so the first frame drawn after pausing moves the
picture back by up to one tick (1/60 s). At ordinary speeds nobody sees it. At a threshold it can switch something: an
eye that crossed the sun's surface in that tick loses the star glare for the length of the pause. The behaviour is
older than Phase 28 and touches every drawn body.

## Solution

Remember the alpha of the last unpaused frame and draw paused frames with it. Check the first frame of a session that
starts paused, a context restoration while paused, and the manual test clock (it draws at alpha 1).

## When to act

With the next change to the frame loop or the pause screen. It blocks nothing.
