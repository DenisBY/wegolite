---
created: 2026-12-01T14:50:00.000Z
title: Light the planet's terrain relief by the sun, as Oolite's normal map does, instead of the shade from straight above
source: Owner, Phase 22.3 UAT (2026-12-01), comparing real Oolite 1.92 views of Diso (land masses read as raised, sun-lit relief) and of Lave close up (the land shows dense sun-lit relief texture right up to the terminator)
area: render
severity: minor
files:
  - src/render/shaders/planet.glsl.ts
  - src/render/bodies/planet.ts
  - src/render/planet-noise.ts
  - tests/render/planet*.test.ts
  - FIDELITY.md
  - docs/PERFORMANCE.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Oolite's planet generator (`OOPlanetTextureGenerator.m:405-480`) has two branches:

- with shaders (Oolite's default), it writes a **normal map** from the same height field `q` that
  draws the land: `norm = normalize(normalScale x (yE - yW), normalScale x (yN - yS), 1)` with
  `normalScale = 1 << planetScale`, flattens it over the sea (`OOVectorInterpolate(norm, Z, color.a)`),
  and the planet shader lights that normal by the sun, so mountains are lit on the sun side and
  shaded on the far side;
- without shaders, it bakes `shade = norm.z` ("lambertian lighting from straight above") into the
  diffuse texture, with `normalScale x 3`.

Wegolite ports the second branch (`src/render/shaders/planet.glsl.ts:339-362`): a Lambert shade from
straight above, from a separate one-octave relief field (three on High) with `RELIEF_SCALE` 80, not
from `q`. The terrain therefore never shows sun-directional relief, and Oolite's raised land masses
read flat. No FIDELITY row records this choice.

## Solution

1. Read `OOPlanetTextureGenerator.m` (`normalScale`, `_planetScale`, the normal and specular
   channels) and Oolite's planet shader (`Resources/Shaders/oolite-default-planet.fragment` and `.vertex`) in `/home/opencode/git/oolite`, to see how the normal map is sampled and lit.
2. Decide by measurement: compute the normal from the gradient of `q` in the fragment shader (four
   extra `q` evaluations on land: a cost against the frame budget) or bake a normal map per system
   on load as Oolite does (memory, load time).
3. Light it with the sun direction in the existing lighting (Phase 22.3 sun colour, ambient and
   terminator) and keep the sea flat.
4. Compare with a real Oolite capture of the same system (`tools/oolite-reference/`); record the
   result in FIDELITY.md.

## Tripwire

None: a fidelity gap, not deferred work behind a consumer. Triage it at the next milestone planning
(AGENTS.md "Todo triage before planning").
