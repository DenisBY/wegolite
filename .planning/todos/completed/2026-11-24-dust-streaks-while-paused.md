---
created: 2026-11-24T00:00:00.000Z
title: Dust draws as still streaks while the game is paused in flight
area: render
severity: minor
files:
  - src/app/session/render-driver.ts
  - src/render/bodies/dust.ts
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

This is inferred from the code and has not been observed in the browser. While
paused in flight, after the first paused frame, `render-driver` passes
`dust.update` a zero camera delta with a non-zero speed. The stationary branch
in `dust.ts` then draws each mote as a still, randomly oriented streak of
`clamp(speed * 0.02, 0.5, 40)` m. This is the same defect seen on the Phase 20
death view.

A related point: dust drawn as streaks in normal flight may be an unrecorded
divergence. Oolite's `DustEntity` draws `GL_POINTS` except at hyperspeed.
Source: `.planning/debug/death-scene-frozen-and-flyer-no-wreckage.md`.

## Solution direction

Confirm the defect in the browser behind the pause overlay first. If it is
confirmed, pass speed 0 (or freeze the last streak geometry) while paused, and
add a test on the arguments passed to `dust.update`. Also check whether the
Phase 20 gap-closure fix for the dead view already covers this case. Separately,
decide whether the streak rendering in normal flight is a divergence from
Oolite that needs a FIDELITY.md row.

## Closed

Closed by plan 22.3-04 (Phase 22.3): the dust now has Oolite's form (`src/render/bodies/dust.ts`, FIDELITY E-224), so the defect is gone by construction. In ordinary flight it draws points, which a zero camera delta leaves still; above the maximum flight speed it draws lines from each mote to the mote minus velocity / the live hyperspeed factor, a motion that comes from the velocity and never from the camera delta. While dead it draws points (FIDELITY E-179). Covered by `tests/render/dust.test.ts` (the "dust still frames" cases: a repeated still frame leaves the points and the lines unchanged, and every line lies along the velocity) and `tests/app/session/render-driver.test.ts` (a paused redraw draws the same dust as the last live frame in both forms; the dead frames pass points with the coast velocity). The streaks-versus-points question is answered by E-224.
