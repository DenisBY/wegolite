---
created: 2026-12-19T17:00:00.000Z
title: Port Oolite's bloom (threshold 1.0, strength 0.05, F9 toggle)
source: Phase 32 discussion (owner, 2026-12-19), while comparing capsule explosion mockups; the owner asked to record it
area: render
severity: minor
files:
  - src/render/exposure.ts
  - src/app/boot.ts
  - FIDELITY.md (E-229)
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

Oolite draws bloom; Wegolite does not. FIDELITY E-229 records the gap: "Oolite adds the blurred bright parts to the HDR frame
before the exposure (the `if(bloom)` branch), Wegolite draws no bloom (out of scope by the owner's 2026-11-29 review)". The
2026-11-29 scope review of Phase 22.3 left bloom out together with sun glare and exhaust plumes; sun glare was brought back the
next day, bloom never was, and no todo tracked it until now.

## Oolite behaviour (pin 7437f22)

- Bright pass: `Resources/Shaders/oolite-texture.fragment:11-19`. A pixel whose HDR luminance (Rec. 709 weights) exceeds
  `bloomThreshold = 1.0` contributes `colour * bloomStrength`, with `bloomStrength = 0.05`; others contribute black.
- Blur: a ping-pong Gaussian blur of that image (`Universe.m:452-488`, `oolite-blur.vertex`/`.fragment`).
- Composite: `Resources/Shaders/oolite-final.fragment:756-762`, `hdrColor += bloomColor` before the tone map, also in the FXAA,
  old-movie and CRT branches (`:779-793`).
- On when `detailLevel >= DETAIL_LEVEL_EXTRAS` (`Universe.m:284-287`, `:471`); toggled in flight with F9
  (`keyconfig2.plist:316` `key_bloom_toggle`, `PlayerEntityControls.m:449, 958-962`).

The effect is subtle: a 5 % glow around HDR-bright parts only (the sun, lasers, flashers, explosion cores). The capsule mockup's
demo panel used three's `UnrealBloomPass` at strength 0.65 and threshold 0.35, which is far stronger than Oolite's.

## Solution

- Wegolite's output architecture already matches Oolite's order: the scene draws into a half-float HDR buffer and one output pass
  applies Oolite's tone map (PROJECT.md "Output architecture: Oolite's single HDR frame pass"). Add Oolite's bright pass, blur and
  `hdrColor += bloomColor` before the tone map in that pass chain (`src/render/exposure.ts` owns tone mapping; load the
  `threejs-postprocessing` and `threejs-performance` skills).
- Decide the default (Oolite: on at the highest detail level) and whether F9 toggles it; record the key in the controls help.
- Measure the frame cost on SwiftShader and on the remote GPU against the bound used by plan 22.3-14, and the HDR target memory.
- Compare with the existing bloom-on headless-Oolite captures (`tests/fixtures/oolite-reference/scene-colour.json`, pass 1
  records; mind the placement tripwire of `2026-12-01-scene-colour-capture-placement.md`).
- Rewrite E-229 and the PROJECT.md output-architecture row in the same commit.

## When to act

Its own small render phase or quick task, when the owner schedules it. It blocks nothing and is not part of Phase 32 (the
capsule explosion is chosen without bloom).
