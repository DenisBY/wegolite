---
created: 2026-12-13T12:00:00.000Z
title: Port the escape capsule's authored explosion_type when capsules spawn (Phase 32)
source: Phase 27 plan 27-08, REVIEWS item 6
area: render
severity: minor
resolves_phase: 32
files:
  - src/render/bodies/explosions.ts
  - tools/oolite-ingest/convert/explosions.ts
  - src/content/schemas/explosion.ts
---

## Problem

Plan 27-08 compiles the escape capsule into the NPC catalogue. Its record carries `explosionType` = `oolite-builtin-slowcloud`,
`oolite-builtin-fastspark`, `oolite-builtin-flash` (`shipdata.plist:2096`), the only non-null `explosionType` in the catalogue. In Oolite
an authored `explosion_type` replaces the default cloud for that ship (`becomeExplosion`, `ShipEntity.m:7956-7963`). Wegolite's render
draws the default cloud and flash for every hull and reads no `explosionType`, and `explosions.json` compiles no builtin effect of
those names. Until Phase 32 spawns capsules, nothing is wrong in play.

## When to act

When the first src code spawns or draws a capsule, or reads `explosionType`: `tests/guards/capsule-explosion-tripwire.test.ts` fails then
and names this todo. Port Oolite's explosion choice for the capsule (compile the three builtin effects and draw them in
`src/render/bodies/explosions.ts`), or record a FIDELITY divergence, and update the guard in the same commit.

## Closed

Closed by plan 32-04 (D-06, D-09): the escape capsule draws the owner's "Collapse" (`src/render/bodies/collapse.ts`), a recorded FIDELITY divergence from Oolite's `[slowcloud, fastspark, flash]`; no code reads the record's `explosionType`. The tripwire now keeps the capsule key to one spelling (`ESCAPE_CAPSULE_KEY` in `src/sim/world/capsule.ts`).
