---
created: 2026-11-29T12:00:00.000Z
title: Switch the sun light off for a ship or station in a shadow (Oolite's isSunlit per entity)
source: Phase 22.3 plan 10 (fidelity rule; porting out of the phase's scope, owner's 2026-11-29 review; FIDELITY E-237)
area: render
severity: minor
files:
  - src/render/system-scene.ts
  - src/render/specular-tint.ts
  - src/render/shadow.ts
  - tests/guards/entity-shadows-tripwire.test.ts
  - FIDELITY.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Oolite switches the sun light off for a ship or station that is not sunlit. Its draw loop calls
`[self lightForEntity:demoShipMode || drawthing->isSunlit]` for every drawn entity
(`src/Core/Universe.m:4592` at 7437f22), and with shaders `-lightForEntity:` (`Universe.m:4149-4159`)
loads `sun_diffuse` and `sun_specular` into `GL_LIGHT1` for a lit entity and `sun_off` for an unlit
one, so a hull in shadow is lit by the ambient light alone. `isSunlit` comes from
`CollisionRegion.m:540-610`: an entity inside the shadow cone of the planet or of a body with a
collision radius of at least `MINIMUM_SHADOWING_ENTITY_RADIUS` (75 m, `CollisionRegion.h:33`) is not
sunlit.

Wegolite keeps its one sun light on for every hull (`src/render/system-scene.ts`, the directional
light of `assembleSystemScene`), so a ship or station behind the planet is lit as if in full sun.
FIDELITY.md records the divergence as E-237 ("Ships and stations are lit by the sun even inside a
planet's or a large ship's shadow").

## Solution

1. Port `CollisionRegion.m`'s `isSunlit` test for ships and stations: the occluders are the planet and
   every body of at least 75 m, with Oolite's cone test against the sun's position and radius.
2. Light a shadowed body by its ambient only: one light per scene cannot be switched per object, so
   the likely shape is a per-material (or per-instance) sunlit factor on the hull materials, next to
   the specular tint hook of `src/render/specular-tint.ts`, which already touches the direct terms of
   every hull program; the factor must also reach the NPC instances and the debris, which draw the
   cache's materials uncloned.
3. Plan 22.3-12 (planned) adds `playerSunlit` (`src/render/shadow.ts`), the same test for the player
   (it colours the dust), built on the occlusion primitive plan 22.3-16 writes for the sun glare;
   reuse it rather than writing a second shadow geometry. Plan 22.3-12's tripwire,
   `tests/guards/entity-shadows-tripwire.test.ts`, guards this todo once it lands.
4. Change FIDELITY E-237 to `faithful` or record what remains different, and measure a shadowed hull
   against the reference container (numbers only).

## The direct-vision sun glare (plan 22.3-16, E-245)

Oolite's direct-vision glare also tests sunlit, visible ships at the viewpoint before it draws
(`PlayerEntity.m:2282-2295`, `CollisionRegion.m:387-494`: ships at 0.9 x their radius with the
inside-box case, the player's own hull excluded in the internal views). Wegolite tests the planet and
the sunlit main station through the shared occlusion primitive in `src/render/shadow.ts`
(`shadowAtPointOcclusion`, moved there from `src/render/bodies/sun-glare.ts` by plan 22.3-12). Port
the other ships', buoys' and debris' occluders, and the station's own shading by them, through the
same primitive when entity shadows are ported, and correct FIDELITY E-245.

## Tripwire

`tests/guards/entity-shadows-tripwire.test.ts` (plan 22.3-12) fails, naming this todo,
`src/render/bodies/sun-glare.ts` and E-245, when any `src/` module other than the render driver
(`src/app/session/render-driver.ts`, the dust's sunlit test, E-240) and the glare imports
`src/render/shadow.ts`. Its limit: it is an import scan, so it fails on any new importer of
`src/render/shadow.ts` but not on a copy of the shadow geometry written elsewhere.
