---
created: 2026-11-28T18:00:00.000Z
title: Measure how long a slow bump against a rotated ship stays jammed, against Oolite
source: Phase 22.2 plan 22.2-01 (E-131 measurement), owner request 2026-11-28
area: sim
severity: minor
files:
  - src/sim/combat/collide.ts
  - src/sim/combat/response.ts
  - tools/oolite-reference/steps/station-bump.steps
  - tools/oolite-reference/steps/bump-rotated.steps
---

## Problem

Plan 22.2-01 measured a Cobra bumping an inert Python in real Oolite 1.93.1-255
(`tests/fixtures/oolite-reference/station-collision.json`, bump-3 and bump-10): the pair stays
octree-overlapped ("jammed") for 7 frames / 1.344 s at 3 m/s and 19 frames / 3.549 s at 10 m/s, and
every push that separates them comes from the player's own call (the 1 m/s solution,
`ShipEntity.m:11096-11099`).

A Wegolite scratch of the same bump (`/tmp/wegolite-22.2-bump/`, not committed) gave very different
jams depending on the Python's pose:

- Python nose-aligned with the approach: 2 to 3 ticks (0.017 to 0.025 s).
- Python turned 1 rad: still overlapped when the run stopped at 1,502 ticks (12.5 s), in all 18
  contacts.

The scratch cut the player's engine after the first contact, so nothing drove the player apart
except the collision response; it may overstate the jam. Gameplay effect if real: a player who
slowly noses into a ship lying sideways may stay visibly interpenetrated with it for many seconds,
where Oolite separates them in 1 to 3 s. Damage is negligible (near-zero closing speed). It is not
related to E-131 or to the station (the station never moves).

## What to do

1. Re-measure in Wegolite with the engine running (idle and small thrust), Python at 0, 0.5 and
   1 rad, at 3 and 10 m/s, at 60 Hz and 120 Hz; record jam ticks/seconds.
2. If a jam is still far longer than Oolite's, run the matching rotated-Python bump in the reference
   container (`tools/oolite-reference/run-remote.sh`, steps like `station-bump.steps`) so both
   sides use the same pose, then find the cause (frame-time difference in the 1 m/s push and the
   10-tick nudge, `ShipEntity.m:11133-11146`, versus Wegolite's 1/120 s tick, or a response
   difference).
3. Fix or record a FIDELITY divergence with the measured reason.

## When to act

Before a phase that makes NPCs move into or ram the player (combat phases 23 to 25), or in any
collision-feel review.

## Measured in plan 23-02 (2026-12-02)

**Wegolite** (scratch harness under `/tmp/wegolite-23-bump/`, never committed: the real `stepSim`
with collisions on, `fullHullTable()`, an inert Python turned about its up axis, the player's Cobra
starting 1 m before the first octree contact; lateral offsets x of -20, 0, 20 and 40 m and y of 0 and
20 m, the longest per row shown; a jam is the run of consecutive overlapped ticks from the first
contact, watched for 1,500 ticks, 12.5 s). "Idle engine": engine speed 0, the approach a drift
asserted until the first contact. "Engine held": the engine at the approach speed all the time, as a
player holding the throttle. The frame rate goes through the fixed-step accumulator; the sim is
tick-indexed, so 60 and 120 Hz give identical results, as they must.

| Python yaw (rad) | Approach (m/s) | Frame rate (Hz) | Idle engine: longest jam | Engine held: longest jam |
| ---------------- | -------------- | --------------- | ------------------------ | ------------------------ |
| 0                | 3              | 60              | 3 ticks, 0.025 s         | 547 ticks, 4.558 s (y 20) |
| 0                | 3              | 120             | 3 ticks, 0.025 s         | 547 ticks, 4.558 s (y 20) |
| 0                | 10             | 60              | 2 ticks, 0.017 s         | 2 ticks, 0.017 s (73 contacts) |
| 0                | 10             | 120             | 2 ticks, 0.017 s         | 2 ticks, 0.017 s (73 contacts) |
| 0.5              | 3              | 60              | 4 ticks, 0.033 s (x 40)  | 433 ticks, 3.608 s (y 20) |
| 0.5              | 3              | 120             | 4 ticks, 0.033 s (x 40)  | 433 ticks, 3.608 s (y 20) |
| 0.5              | 10             | 60              | 13 ticks, 0.108 s (x 40) | 12 ticks, 0.100 s (x 40) |
| 0.5              | 10             | 120             | 13 ticks, 0.108 s (x 40) | 12 ticks, 0.100 s (x 40) |
| 1                | 3              | 60              | 3 ticks, 0.025 s         | over 1,501 ticks, 12.5 s, still overlapped (x -20); 1,279 ticks, 10.7 s at x 20 |
| 1                | 3              | 120             | 3 ticks, 0.025 s         | over 1,501 ticks, 12.5 s, still overlapped (x -20); 1,279 ticks, 10.7 s at x 20 |
| 1                | 10             | 60              | 3 ticks, 0.025 s (x 20)  | 3 ticks, 0.025 s (42 contacts) |
| 1                | 10             | 120             | 3 ticks, 0.025 s (x 20)  | 3 ticks, 0.025 s (42 contacts) |

With the engine idle every jam is 2 to 13 ticks (at most 0.108 s), shorter than Oolite's 1.344 s and
3.549 s (bump-3 and bump-10, `station-collision.json`; that jam is a frame-time effect, the 1 m/s
push times a 0.19 s frame). Here the 12.5 s jam the 22.2 scratch saw needs the engine running:
holding the throttle at 3 m/s keeps the hulls overlapped for 2.1 to 12.5 s or more in 6 of the 18
poses at 3 m/s (all with a lateral offset), and continuously in the worst one (1 rad, the Python
20 m to the player's right); at 10 m/s every jam is at most 0.1 s and the player bounces off and
comes back (16 to 73 contacts in 12.5 s). There the player stays at the hull surface: in 15 s its centre goes from 97.05 m to 90.57 m
ahead of the Python's along its nose, it slides 10 m sideways, and it pushes the Python ahead at
0.23 m/s.

**Oolite** (`tools/oolite-reference/steps/bump-rotated.steps`, probe `wegolite-bump-rotated` 0.0.1
under `/tmp/oolite-probes/bump-rotated/`, never committed; the same worst pose, the engine held at
3 m/s, Oolite 1.93.1-255, measured 2026-12-02):

| Python yaw (rad) | Approach (m/s) | Frame time | Engine held: jam | What the bodies did |
| ---------------- | -------------- | ---------- | ---------------- | ------------------- |
| 1 | 3 | 0.25 s, every frame (the `MINIMUM_GAME_TICK` cap; the wall-clock frame was about 0.45 s) | 60 consecutive updates, 15.0 s, still in contact when the probe stopped (15 more contacts followed) | the player kept 3 m/s and went straight into the Python: its centre went from 95.78 m to 50.44 m ahead of the Python's along its nose in 15 s; the Python's velocity read 0 in every frame |

Both engines keep the hulls jammed for the whole window in this pose, so the jam itself is not a
divergence. How they jam differs: Wegolite holds the player at the hull and pushes the Python, real
Oolite at 4 frames per second lets the player pass into the Python with no resistance. The likely
cause is the frame time: Oolite brakes the player's drift at `thrust` 32 m/s^2 inside each update,
which at a 0.25 s frame removes 8 m/s, more than the bounce the response gives, so nothing is left
to push the player back; at a normal 60 frames per second the brake removes 0.53 m/s per frame and
the bounce would survive. The container cannot run Oolite faster on llvmpipe, so the 60 frames per
second behaviour stays unmeasured.

**Owner question for Phase 23.1** (port or keep, with these numbers): a player who holds the
throttle into a ship turned across its path stays jammed against it in both games. Keep Wegolite's
behaviour (the player stays at the hull and shoves the other ship along at about 0.2 m/s, measured at
120 Hz), or port what the slow reference container shows (the player sails into the other hull),
which is probably an artefact of its 4 frames per second? Recommendation: keep, and record a
FIDELITY row, because the reference run is far from Oolite at a normal frame rate. No collision code
changed in plan 23-02.

## Closed

Closed by plan 23.1-13 (Phase 23.1, 2026-12-05): the owner kept Wegolite's behaviour (D-25, 2026-12-04), recorded as
FIDELITY E-340 with both tables above and the reason the 4 frames per second reference run is not ported. No collision
code changed.
