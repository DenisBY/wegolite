---
created: 2026-11-30T16:05:00.000Z
title: Port Oolite's close-range sun geometry (rings pulled toward the eye, disc fan, star glare) before sun proximity gameplay
source: Debug session sun-corona-dimmer-than-oolite, decision D1 option B (owner, 2026-11-30; fable, opus and sonnet agreed)
area: render
resolves_phase: 28
severity: minor
files:
  - src/render/bodies/sun.ts
  - src/render/sync.ts
  - tests/render/sun.test.ts
  - tests/guards/sun-proximity-tripwire.test.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Wegolite draws the sun as a true sphere of radius R (`THREE.SphereGeometry` in `src/render/bodies/sun.ts`)
and the corona as one flat textured plane through the sun's centre, turned to face the eye (since c7f7a2ea,
as Oolite's billboard `OOMatrixForBillboard(position, viewpointPosition)` faces it, `OOSunEntity.m:243`). The
plane carries Oolite's ring table at its time means (FIDELITY E-230). The colours and strength are right (the
gated fit in `tests/render/sun.test.ts` gives k = 0.996 pooled at 7 sun radii), but three parts of Oolite's
geometry are not ported, and all three matter only close to the sun:

1. **Rings pulled toward the eye.** `calculateGLArrays` (`OOSunEntity.m:438-545`) puts ring `j`'s vertex `i`
   at the lateral radius `r * rm` and at `z = -r^2 * rm^2 / z_distance` in the billboard frame (toward the eye;
   `z_distance` is the eye's distance from the sun's centre, `sqrt_zero_distance`). With every length in sun
   radii and the eye `d` radii from the centre, ring `rho` lies `d - rho^2 / d` ahead of the eye, so it appears at
   the angle `atan(rho d / (d^2 - rho^2))` from the eye-to-sun line. Wegolite's plane shows ring `rho` at
   `atan(rho / d)`. When `rho > d` the ring lies behind the eye (Oresri's ring 4, 1.540 R, at `d` 1.5 R); Oolite's
   own guard `if (EXPECT_NOT(inner_radius >= z_distance)) return; // inside the sphere` is commented out
   (`OOSunEntity.m:440`).
2. **The disc is a flat fan.** Oolite draws the disc as a triangle fan from the centre to ring 0, opaque with
   blending off (`OOSunEntity.m:395-409`, `glDrawElements(GL_TRIANGLES, 3 * 360, ...)`), so its edge is at
   `atan(d / (d^2 - 1))`, where Wegolite's sphere limb is at `asin(1/d)`. The capture confirms the fan: in Lave at
   7 R, 9.67 deg off axis, the saturated disc ends 181 px outward and 172.5 px inward of the projected centre;
   the fan predicts 180.6 and 171.9, the sphere 178.8 and 170.2.
3. **Star glare.** `drawStarGlare` (`OOSunEntity.m:584-614`, called after the scene from `Universe.m:4663-4664`
   in `OPENGL_STATE_OVERLAY`, blend `GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA`) draws a full-screen quad in the disc
   colour (x 80, `discColor`) with alpha `0.005 * (1 - alt / corona)^2`, where `alt` is the eye's height above
   the sun's surface and `corona = cor16k / SUN_GLARE_CORONA_FACTOR = 8 * corona_flare * R / 0.5`
   (`SUN_GLARE_CORONA_FACTOR` is 0.5 because `SUN_DIRECT_VISION_GLARE` is 1, `OOSunEntity.h:36-46`). In Lave
   that is an altitude below 0.456 R (`d` below 1.456 R). Not ported.

Not in this todo: `drawDirectVisionSunGlare` (`OOSunEntity.m:550-582`, the glare when looking at the sun). The
owner put it into Phase 22.3 as a new plan. It is ported by plan 22.3-16 (`src/render/bodies/sun-glare.ts`, FIDELITY
E-245); the star glare can use a second overlay of the same kind, drawn after it as Oolite draws `drawStarGlare` after
`drawDirectVisionSunGlare` (`Universe.m:4663-4664`).

## Measured consequence (Node model, debug session, 2026-11-30)

The eye-facing plane's point at radius `rho` is hidden behind the sphere when the ray to it hits the sphere
first: `d sin(alpha) < 1` with `tan(alpha) = rho / d`, that is `rho < d / sqrt(d^2 - 1)`. The orientation
makes this the same on every side of the sun, wherever it is on the screen (checked by ray casting at the
capture's 9.67 deg off axis: the first unhidden plane point is at `rho` 1.1547 on both sides at `d` 2, and
1.0104 at `d` 7). The whole corona, out to `r4 = 1 + 8 * corona_flare`, is hidden once
`d <= r4 / sqrt(r4^2 - 1)`: Lave (r4 1.2282) 1.722 R, Oresri (1.5398) 1.315 R, Isence (1.2935) 1.577 R,
Biramabi (1.2105) 1.775 R.

What stays visible of the plane, from the hiding radius out to `r4` (share of the band width `r4 - 1`), and its
brightest level, at the ray just outside the sphere's limb, where Oolite still shows its saturated disc (255):

| `d` (R) | hidden inside `rho` | Lave                        | Oresri                       | Isence                       | Biramabi                     |
| ------- | ------------------- | --------------------------- | ---------------------------- | ---------------------------- | ---------------------------- |
| 1.5     | 1.3416              | nothing                     | 1.342-1.540 (37 %), 32,29,22 | nothing                      | nothing                      |
| 1.722   | 1.2283              | nothing                     | 1.228-1.540 (58 %), 68,61,46 | 1.228-1.294 (22 %), 14,13,9  | nothing                      |
| 2       | 1.1547              | 1.155-1.228 (32 %), 25      | 1.155-1.540 (71 %), 95,87,69 | 1.155-1.294 (47 %), 54,50,37 | 1.155-1.211 (27 %), 12,18,19 |
| 3       | 1.0607              | 73 %, 107                   | 89 %, 138,130,112            | 79 %, 123,116,96             | 71 %, 78,104,106             |
| 4       | 1.0328              | 86 %, 134                   | 94 %, 143,135,116            | 89 %, 142,136,116            | 84 %, 115,139,141            |
| 7       | 1.0104              | 96 %, 144                   | 98 %, 145,137,118            | 97 %, 145,138,119            | 95 %, 118,142,145            |

At 2 R the sphere's limb is at 30.00 deg from the sun's centre and the plane's outer edge at 31.55 deg (Lave),
37.59 (Oresri), 32.89 (Isence) and 31.18 (Biramabi); Oolite's disc fan reaches 33.69 deg and its ring 4 44.59 deg
(Lave), 62.12 (Oresri), 48.03 (Isence) and 43.68 (Biramabi). So at 2 R Wegolite shows a smaller disc and a thin,
faint rim where Oolite shows a bright band about 11 deg wide (Lave). On axis at the capture's focal length
(1173.9 px, 1280 x 720) and 2 R: limb 677.7 px, Lave's plane edge 720.9 px, Oolite's disc 782.6 px and ring 4
1157.3 px (both beyond the 640 px half-width: looking straight at the sun from 2 R both fill the screen with the
disc, and the difference shows when the sun is off to the side).

RMS difference of the green level over Oolite's visible band (one sample per ray, uniform in the angle from the
sun's centre), Wegolite's eye-facing plane and sphere against Oolite's geometry:

| `d` (R)  | 1.5  | 2    | 3    | 4    | 7    | 12  | 30  |
| -------- | ---- | ---- | ---- | ---- | ---- | --- | --- |
| Lave     | 85.4 | 85.1 | 76.5 | 52.7 | 19.7 | 7.0 | 1.2 |
| Oresri   | 77.3 | 72.2 | 47.3 | 30.4 | 11.2 | 4.0 | 0.7 |
| Isence   | 81.1 | 80.5 | 65.3 | 44.0 | 16.3 | 5.8 | 1.0 |
| Biramabi | 86.2 | 85.9 | 79.7 | 56.4 | 21.4 | 7.6 | 1.3 |

Why it waits: Oolite's sun gameplay lives in exactly this range. `PlayerEntity.m:2627-2672` sets
`external_temp = SUN_TEMPERATURE * R^2 / d^2` (`SUN_TEMPERATURE` 1250, `ShipEntity.h:74`); the cabin heats once
it passes the threshold 100, at `d` below `sqrt(12.5)` = 3.54 R, and the fuel scoop works at `R^2 / d^2 > 0.75`,
`d` below 1.155 R. Wegolite keeps `EXTERNAL_TEMPERATURE = 0` (D-05, `src/sim/combat/constants.ts`), so the
player has no reason to fly that close yet. The owner chose to record the consequence (FIDELITY E-230) and port
the geometry with the first sun proximity gameplay.

## Fix

- Replace the plane with Oolite's ring geometry (decision D1 option A): a `BufferGeometry` of `1 + 5 x N` vertices
  (the centre and five rings), ring vertices at the lateral radius `r` and pulled toward the eye by `r^2 / d`,
  recomputed from the eye's distance every frame (or in a vertex shader with a uniform `d`), facing the eye,
  with the ring colours and alphas at their time means as vertex attributes (the colour and the alpha each
  interpolated, then multiplied, as `coronaProfile` already models). Decide what happens when a ring lies
  behind the eye.
- Draw the disc as Oolite's flat fan out to ring 0 instead of the sphere (option C keeps the sphere and leaves a
  gap between its limb and ring 0: 1.8 px at 7 R, about 105 px at 2 R on axis at 1173.9 px).
- Port `drawStarGlare` as a full-screen tint inside `16 * corona_flare * R` of the surface, through the output
  contract (rule P in `src/render/exposure.ts`); check where Oolite's overlay sits relative to the final pass
  (`Universe.m:4656-4666`, before the HUD).
- Moves test pins in `tests/render/sun.test.ts` (the texture-per-texel case) and rewrites FIDELITY E-230's
  geometry sentence.

Notes for whoever ports it:

- **`lookAt` roll near the pole.** `corona.lookAt(eye)` builds its basis from `up` (0, 1, 0); when the
  eye-to-sun line passes that pole the basis is degenerate (Three nudges it by 1e-4) and the plane's roll flips
  by 180 deg. Harmless while the texture is radially symmetric; a port with per-vertex noise or any asymmetric
  pattern must build the basis itself, as `OOMatrixForBillboard` does.
- **Placement before update.** `src/render/sync.ts:119-121` places the corona (`placeRelative`) before
  `scene.sun.update(elapsedSeconds, scene.camera)` turns it to the eye, and `update` reads the corona's
  position. No test enforces the order. A port that takes `d` from the eye-to-sun distance each frame depends
  on it in the same way.

## Validation

A close-range Oolite capture: the headless Oolite on the remote (`tools/oolite-reference/run-remote.sh`, a probe
like plan 22.3-01's scene-colour sessions, see `tools/oolite-reference/README.md` "Scene colour measurement
(Phase 22.3)") at `d` 2, 3 and 4 R, with the sun on and off the view axis, bloom off and `sunGlareFilter` 1, plus
one shot inside 0.456 R altitude with the star glare. Read the band's radial profile on several sides of the sun
and replay it through the ported geometry: take the angle between the rays through each pixel and through the
sun's centre (as `ringRadiusAt` in `tests/render/sun.test.ts` does for 7 R), never the pixel distance with the
on-axis formula. The 7 R capture of plan 22.3-01 cannot tell the two geometries apart well enough: its
patches all lie on one side and its outermost patch stops between rings 2 and 3.

## Tripwire

`tests/guards/sun-proximity-tripwire.test.ts` fails, naming this todo, on the first sign of sun heat: the
declaration `export const EXTERNAL_TEMPERATURE = 0;` in `src/sim/combat/constants.ts` changed, a reader of
`EXTERNAL_TEMPERATURE` outside `src/sim/combat/shields.ts`, or a non-comment sun-heat token
(`SUN_TEMPERATURE`, `SHIP_INSULATION_FACTOR`, `externalTemperature`, `external_temp`, `sunTemperature`) in a `.ts`
file under `src`. It keys on sun heat, not on scooping: cargo scooping lands in Phase 24 and does not bring the
player close to the sun. Retire the tripwire in the change that ports the geometry, or in a change that records
why the gameplay may go ahead without it.

## When to act

With, or before, the first sun proximity gameplay (sun heat, sun skimming for fuel), when the tripwire fires.
