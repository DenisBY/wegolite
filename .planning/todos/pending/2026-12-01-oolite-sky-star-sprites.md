---
created: 2026-12-01T14:00:00.000Z
title: Draw the sky's stars as Oolite's textured quads of varied size and brightness, not uniform 2 px points
source: Owner, Phase 22.3 UAT (2026-12-01), comparing a real Oolite 1.92 screenshot ("in Oolite space is alive, stars differ in size, brightness and density; ours are just points")
area: render
severity: minor
files:
  - src/render/bodies/starfield.ts
  - tests/render/starfield.test.ts
  - third_party/oolite/ (vendored star textures, CHECKSUMS.sha256)
  - NOTICE
  - ASSETS.md
  - FIDELITY.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Wegolite draws the system sky as one `THREE.Points` of `sky_n_stars` uniform 2 px points
(`src/render/bodies/starfield.ts`, `PointsMaterial({ size: 2, sizeAttenuation: false })`), placed on a
golden-angle spiral with small jitter, 20 % tinted by `sun_color`.

Oolite draws each star as a billboard quad (`OOSkyDrawable.m:270-318`, `setUpStarsWithColor1:color2:`):

- a random direction (`OORandomQuaternion`), not a spiral, so the density varies across the sky;
- a size of `(1 + ranrot_rand() % 6) x SKY_ELEMENT_SCALE_FACTOR` (six size steps,
  `SKY_ELEMENT_SCALE_FACTOR = BILLBOARD_DEPTH / 500`);
- a texture picked by `OOProbabilisticTextureManager` from `Resources/Config/startextures.plist`
  (`oolite-star-1.png` ... `oolite-star-9.png`, `-large`, `-alt`; 128 and 256 px greyscale), several of
  which have a halo or ring, which is what makes Oolite's sky read as "alive";
- a colour blended between the system's two sky colours (`color1 blendedColorWithFraction:randf() ofColor:color2`).

None of the star textures is vendored in `third_party/oolite/` yet.

## Solution

1. Read `OOSkyDrawable.m` (`initWithColor1:color2:...`, the stars and the shared quad sets),
   `startextures.plist` and where the two sky colours come from (the `OOSkyDrawable` caller) in
   `/home/opencode/git/oolite`.
2. Vendor the star textures and `startextures.plist` with provenance (CC BY-NC-SA 3.0; `NOTICE`,
   `ASSETS.md`, `CHECKSUMS.sha256`) through the content build.
3. Draw the stars as instanced or batched textured quads (one draw call per texture, as Oolite's quad
   sets do, or a texture atlas for one call), with Oolite's size steps, texture probabilities and
   two-colour blend, seeded deterministically from the system seed (never `Math.random`).
4. Keep the tone-mapped HDR route (Phase 22.3) and check the draw-call and memory budget
   (`docs/PERFORMANCE.md`, the 80-call budget, the census `SCENE_CALLS`).
5. Replace FIDELITY row E-242's "Wegolite's own star colours" divergence or update it.

Measure against the kept real-Oolite captures (`~/wegolite-reference-captures/22.3-01/`, the
`stars` records in `tests/fixtures/oolite-reference/scene-colour.json`).

## Tripwire

None: this is a feature gap, not deferred work behind a consumer. Triage it at the next milestone
planning (AGENTS.md "Todo triage before planning").
