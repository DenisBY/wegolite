---
created: 2026-11-27T12:00:00.000Z
title: Measure Wegolite's calibrated-LDR exposure against Oolite's ACES final pass and decide the tone mapping
area: render
severity: medium
files:
  - src/render/exposure.ts
  - src/render/color.ts
  - tests/render/exposure.test.ts
  - FIDELITY.md
  - .planning/PROJECT.md
---

## Problem

Oolite 1.93 tone-maps the whole frame in a final pass: `oolite-final.fragment` applies `ACESFilm`
(`:187-215`, selected at `:817-819`), and the default SDR tone mapper is ACES
(`MyOpenGLView.m:257`, `sdr-tone-mapper` default `OOSDR_TONEMAPPER_ACES`; `Universe.m:492-496` builds the
pass). Wegolite renders with `NoToneMapping` and one sRGB encode, calibrated so one sample (the lit Coriolis
face, byte 190) matches Oolite (PROJECT.md Key Decisions, "Calibrated-LDR exposure contract", Phase 3).

Concerns, owner question 2026-11-27:

- The Phase 3 reason ("ACES would shift Lave's authored land and sea bytes") compares against the authored
  palette, but Oolite shows that palette after ACES too, so the unshifted palette is not what Oolite displays.
- A one-point calibration matches brightness at one value only; ACES compresses highlights and shifts
  saturated colours, so the sun, explosions, nebulae, planet and bright hull texels likely differ from Oolite.
- The divergence has no FIDELITY.md row (the fidelity rule of 2026-11-21 postdates the decision).

## Solution

1. With the reference Oolite container (`tools/oolite-reference/run-remote.sh`), capture a fixed scene
   (Lave, after launch, fixed view) and read 8-bit values at several points: Lave land, sea and polar white,
   the lit and shaded Coriolis faces, the sun disc and its halo, a nebula, an explosion if reachable.
   Capture the same points in Wegolite with `NoToneMapping` and with ACES (Three r187
   `ACESFilmicToneMapping`, exposure set so the Coriolis face still lands on Oolite's byte). Commit only the
   numbers (a fixture), never the screenshots.
2. Decide from the numbers which contract is closer to Oolite overall, with the reviewer models; record it in
   PROJECT.md Key Decisions (superseding the Phase 3 row if it changes).
3. Either way add a FIDELITY.md row for the tone-mapping contract against `oolite-final.fragment`.
4. If ACES wins: change `applyOutputContract`, re-derive `DISPLAY_SUN_INTENSITY`, and re-pin the visual
   goldens it moves (cause measured, Node = browser).

Do it after Phase 22.1, not inside it: the switch moves visual goldens in every system.

Tripwire: `tests/render/exposure.test.ts` already pins `NoToneMapping`; any change to the tone mapping
fails it, which forces this todo to be read.

## Closed

Closed by Phase 22.3 (WORLD-22), across five plans:

- **22.3-01** captured the reference: the fixture `tests/fixtures/oolite-reference/scene-colour.json`
  (Oolite 1.93.1 in the reference container, the calibration card and the real-scene points in four
  systems), numbers only.
- **22.3-05** scored the three contracts on Oolite's own HDR input against Oolite's card, by a rule a
  three-model vote fixed before scoring: Oolite's ACESFilm 0.036 levels mean and 0.220 at most, Three's
  ACES 5.057 and 71.004 at its best exposure 0.589, the calibrated LDR 16.492 and 104.800 at its best
  gain 0.659 (`MEASURED_CLOSEST_CONTRACT = "oolite-aces"`), and chose the output architecture
  (`OUTPUT_ARCHITECTURE = "hdr-buffer"`, applied by plan 22.3-15).
- **22.3-07** took the decision: Oolite's final-pass `ACESFilm` with `highlightsFixLMT` and its
  `pow(1/2.2)` encode, installed as Three's `CustomToneMapping` at exposure 1
  (`src/render/shaders/tonemap.glsl.ts`, `applyOutputContract`); `DISPLAY_SUN_INTENSITY` re-derived as
  pi x 3.75 x 2.484 and emission at the pre-exposure 2.484; the browser reads the Node model to 0 levels
  on the card. It supersedes the Phase 3 calibrated-LDR row (PROJECT.md Key Decisions, "Oolite's
  final-pass tone map is the one output contract"); FIDELITY E-226 to E-228 and E-241 to E-243 record
  the contract and its differences. This todo's tripwire, `tests/render/exposure.test.ts`, now pins
  `CustomToneMapping` instead of `NoToneMapping`.
- **22.3-08** moved the sun disc, the corona, the nebulae, the explosions and the laser shots onto it
  with Oolite's own colour values (E-230 to E-233).
- **22.3-09** moved the last material drawn outside it, the buoy flasher sprites, with Oolite's raw
  colours (the station batch was built on it in plan 22.3-06), and added
  `tests/guards/tone-map-coverage.test.ts`, which fails when a material in `src/` sets `toneMapped` to
  anything but `true` or a `ShaderMaterial` fragment lacks `<tonemapping_fragment>` followed by
  `<colorspace_fragment>`.
