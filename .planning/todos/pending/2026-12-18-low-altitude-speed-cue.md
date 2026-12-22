---
created: 2026-12-18T09:00:00.000Z
title: Let the player judge speed when flying low over a planet (the surface shows no detail below about 5 km)
source: Phase 30, the D-16 looks (30-VALIDATION.md, Manual-Only Verifications); owner asked for this todo 2026-12-18
area: render
severity: minor
files:
  - src/render/bodies/ (the planet's surface and its textures)
  - src/render/bodies/atmosphere.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

Phase 30 brought atmospheric friction heat below 5 km (DEATH-08), so the player now has a reason to fly low over a
planet. In the D-16 looks (2026-12-18, remote GPU Chromium, default graphics, Lave day side) the surface at 40 km
shows its texture, but from about 5 km down it turns into a uniform lit haze: no holes, no flicker, no jump, but no
detail either. Speed can then be judged only from the one-pixel dust and the ALT bar. The danger is signalled (the ALT
hint, the "Cabin overheating" warning, the CT bar colours), but there is no sense of flying low and fast.

Not known yet: whether Oolite looks the same at that height. Its planet is one textured sphere with no detail
texture, so it may be just as bland; the fidelity rule then keeps our look unless a clearly better result is agreed
by the reviewer models and recorded in FIDELITY.md.

## Solution

1. Capture the same poses (Lave day side, 40, 10, 5, 2, 1 and 0.3 km) from the headless Oolite on the remote
   (`tools/oolite-reference`) and compare; also compare Standard and High graphics in Wegolite, which the Phase 30
   looks skipped.
2. If Oolite shows more detail, port what it does. If it is equally bland, decide with the owner whether a divergence
   is worth it (for example a detail texture or a cue near the surface), with a FIDELITY row.
3. Do it together with `2026-12-13-atmosphere-sky-tint-and-fog.md`: Oolite's fog and sky tint change the same
   low-altitude picture, and they may already give the missing cue.
