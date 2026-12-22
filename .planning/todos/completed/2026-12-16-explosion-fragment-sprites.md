---
created: 2026-12-16T09:00:00.000Z
title: Draw Oolite's fragment sprites when a wreck explodes
source: Phase 29 discussion (owner, 2026-12-16), 29-CONTEXT.md D-05 and D-06
area: render
severity: minor
files:
  - src/render/bodies/explosions.ts
  - src/app/session/traffic.ts
  - src/app/session/event-router.ts
---

## Problem

Oolite gives each of the five burning wreck models its own explosion (`shipdata.plist:4232, 4560-4583`):

| Wreck model | Oolite draws |
| --- | --- |
| `wreckage-component` | the slow cloud and fragments |
| `more-wreckage2` | the slow cloud and fragments, variant b |
| `more-wreckage3` | the slow cloud |
| `more-wreckage4` | fragments only |
| `more-wreckage5` | fragments only, variant b |

Phase 29 draws the slow cloud for all five and no fragments. The owner chose this for now and asked for the fragments
as a separate, later task.

The fragments are decoration. They are particles of the same kind as the cloud, cannot collide
(`OOParticleSystem.m:92-95`) and last under two seconds. They are not the metal plates a ship can scoop.

## Solution

- Vendor `oolite-particle-fragments.png` and `oolite-particle-fragments2.png` from the pinned Oolite tree, with their
  rows in `NOTICE`, `ASSETS.md` and `CHECKSUMS.sha256`.
- Compile the settings `oolite-fragment-explosion` and `oolite-fragment-explosion-b` (`explosions.plist:24-43`). They
  use `spread` and a low `alpha`, so check that the compiled schema carries both.
- The explosion layer holds one cloud texture today. Let it draw more than one, and measure the draw calls.
- Choose the settings by wreck model, then remove Phase 29's FIDELITY row about the missing fragments.

## When to act

With the next work on explosions or ship effects, for example `2026-12-13-heat-and-damage-sparks` or
`2026-12-13-capsule-explosion-type`. It blocks nothing.

## Closed

Closed by plan 32-05 (D-07, D-08): the explosion layer draws one cloud mesh per particle texture, made on first use, and a burnt-out wreck draws the settings its model lists (`explosionType` on the debris records, looked up in `TrafficContent.explosionSettings` by the router's `wreckExploded` arm). FIDELITY E-150's divergence clause is removed (the row is faithful), E-84 names the fragment users still not drawn (the wreckage chunks and the hull sparks), and the PROJECT.md wreck row is amended.
