---
created: 2026-12-01T14:20:00.000Z
title: Draw Oolite's engine exhaust plumes on the player's Cobra and on NPC ships
source: Owner, Phase 22.3 UAT (2026-12-01), comparing a real Oolite 1.92 aft-view screenshot with the Cobra's two blue-white plumes at full speed
area: render
severity: minor
resolves_phase: 41
files:
  - src/render/ (a new plume body, wired where ship hulls are drawn)
  - src/content/generated/ships-client.json (already carries `extras.exhaust`)
  - third_party/oolite/ (vendored oolite-exhaust-blur.png, CHECKSUMS.sha256)
  - NOTICE
  - ASSETS.md
  - docs/PERFORMANCE.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Wegolite draws no exhaust plumes. The content build already carries each hull's `exhaust`
definitions from `shipdata.plist` (for example the Cobra Mk III's two plumes,
`"10.7601 6.3008 -33.8587 6.3 5.6 1.0"` and its mirror, in `src/content/generated/ships-client.json`
`extras.exhaust`), but no render code reads them.

Oolite draws each plume with `OOExhaustPlumeEntity` (`src/Core/Entities/OOExhaustPlumeEntity.m`):

- a trail of segments sampled every `kTimeStep` 0.05 s along the ship's recent track, so the plume
  bends on a turn;
- three cross-section levels (`kScaleLevel1..3`, `kFadeLevel1..3`) fading towards the rear, scaled by
  the exhaust size and `speedScale = min(1, speedFactor x 5)`;
- a colour from the ship's exhaust emissive colour (pale blue by default) with a randomly flickering
  red term, a `hyper_fade = 8 / (8 + speed^3)`, and an afterburner branch above speed factor 1;
- the `oolite-exhaust-blur.png` texture; nothing drawn below speed factor 0.001.

## Solution

1. Read `OOExhaustPlumeEntity.m` in full in `/home/opencode/git/oolite`, plus where plumes are
   created (`ShipEntity` `exhaust` handling) and whether the player's own plumes show in the aft and
   side views.
2. Vendor `oolite-exhaust-blur.png` with provenance (CC BY-NC-SA 3.0; `NOTICE`, `ASSETS.md`,
   `CHECKSUMS.sha256`).
3. Port the plume geometry and colour rule as a render-only body fed by the ship's speed factor and
   recent track; keep the flicker's randomness seeded or render-only so the simulation stays
   deterministic (`src/sim/` stays Three-free).
4. Draw it in the tone-mapped HDR route (Phase 22.3) and check the draw-call budget with NPC traffic
   (`docs/PERFORMANCE.md`, the 80-call budget); batch plumes if traffic multiplies the calls.
5. Compare against a real Oolite capture (`tools/oolite-reference/`).

## Tripwire

None: a feature gap, not deferred work. Triage it at the next milestone planning (AGENTS.md "Todo
triage before planning").
