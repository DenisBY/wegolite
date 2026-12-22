---
created: 2026-12-13T12:00:00.000Z
title: Tint the sky and fog distant objects when flying low through a planet's atmosphere, as Oolite does
source: v2.5 research (FEATURES.md, differentiators), owner deferred 2026-12-13
area: render
severity: minor
files:
  - src/render/bodies/atmosphere.ts
  - src/render/sync.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

Oolite changes the scene inside a planet's atmosphere: the sky colour shifts with the air resistance factor and
non-stellar objects are fogged (`src/Core/Universe.m:4528-4578`, `fogFactor = 0.5 / airResistanceFactor`,
`fogging = inAtmosphere && ![drawthing isStellarObject]`). v2.5 brings atmospheric friction heat below 5 km, so the
player now has a reason to fly that low, but the owner deferred the sky tint and fog at the v2.5 scoping
(2026-12-13). The planet's look at that altitude has never been tuned.

## Solution

Port the fog and sky tint from `Universe.m` and the sky entity, through the output contract (`src/render/exposure.ts`),
and validate against a low-altitude capture from the headless Oolite on the remote (`tools/oolite-reference`).
