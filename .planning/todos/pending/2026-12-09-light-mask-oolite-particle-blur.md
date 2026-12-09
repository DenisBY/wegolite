---
created: 2026-12-09T16:30:00.000Z
title: Draw buoy, station and police lights with Oolite's own light mask (oolite-particle-blur.png)
source: Phase 25 execution, plan 25-17 (FIDELITY E-225); owner, 2026-12-09
area: render
severity: minor
resolves_phase: the next phase with rendering work, or a quick task
files:
  - src/render/bodies/buoy.ts
  - src/render/bodies/flashers.ts
  - src/render/bodies/npc-flashers.ts
  - third_party/oolite/
  - ASSETS.md
  - NOTICE
  - FIDELITY.md
---

## Problem

Oolite draws every flasher and buoy light with the texture `oolite-particle-blur.png` (512 x 512, 8-bit grayscale,
about 20 KB, `Resources/Textures/` of the pinned checkout 7437f22). Wegolite draws them with a procedural
`(1 - r)^2` blob (`createBlobTexture` in `src/render/bodies/buoy.ts`, shared by the station flashers in
`src/render/bodies/flashers.ts` and the police Viper flashers in `src/render/bodies/npc-flashers.ts`). Phase 22.3 chose
the blob to avoid vendoring one more file (22.3-RESEARCH.md, "Vendoring `oolite-particle-blur.png`"; 22.3-PATTERNS.md),
under the technical-minimum rule; the owner was not asked about it.

The difference is recorded as a divergence in FIDELITY E-214 (station flashers) and E-225 (police flashers, corrected
on 2026-12-09), quoting the PROJECT.md row "Station flashers drawn in one batch per station (Phase 22.3, WORLD-26;
closes the flashers half of the Phase 22.1 owner decision D-C)".

There is a measured reason to revisit it: plan 22.3-11 (READ_RUN 11-r1) read light A of the Coriolis at brightness 1 as
(255, 255, 255), above the brightest of the reference capture's peaks (192, 205, 173), and named the blob mask as the
first cause to check.

## Proposal

Owner, 2026-12-09: do it in the next phase with rendering work, or as a separate small task; not in Phase 25.

- Vendor `oolite-particle-blur.png` from the pinned checkout into `third_party/oolite/` through the sanctioned vendor
  script, with its `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows (CC BY-NC-SA 3.0, as the other Oolite textures).
- Use it in place of the procedural blob for the buoy lights, the station flashers and the police flashers; keep the
  first-load bytes within the budget (it loads only with the scenes that draw lights).
- Re-measure the station light against the 22.3-11 capture, and close or narrow E-214 and E-225 (the `MAX_FLASHERS`
  safety cap stays recorded).
- Load the `render-skills-pointer` skill and the three.js skills it names before planning the render change.
