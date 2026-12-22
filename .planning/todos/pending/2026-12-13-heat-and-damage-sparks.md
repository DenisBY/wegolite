---
created: 2026-12-13T12:00:00.000Z
title: Throw sparks from overheated and badly damaged ships, as Oolite does
source: v2.5 research (FEATURES.md, differentiators), deferred at the v2.5 scoping 2026-12-13
area: render
severity: minor
files:
  - src/render/
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

Oolite makes a ship throw sparks when it is overheated or low on energy (`src/Core/Entities/ShipEntity.m:2276-2281`,
`throw_sparks`, `next_spark_time`; the `throw_sparks` key of `shipdata.plist`, `:296`). v2.5 brings cabin heat
for the player and NPCs, but the sparks were left out of its scope (2026-12-13).

## Solution

Port the spark trigger and its timer as render-side state read from the sim's temperature and energy, with the
spark visual drawn in the existing instanced effect layers; record the look in FIDELITY.md.
