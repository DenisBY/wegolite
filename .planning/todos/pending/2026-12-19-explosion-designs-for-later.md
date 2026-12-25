---
created: 2026-12-19T18:00:00.000Z
title: Consider the "Fireball" and "Decompression" explosion designs for later explosion work
source: Phase 32 discussion (owner, 2026-12-19), capsule explosion mockups; the owner chose "Collapse" for the capsule and asked to keep these two
area: render
severity: minor
files:
  - .planning/phases/32-npc-escape-capsules-and-rescue/32-EXPLOSION-MOCKUP.md
  - src/render/bodies/explosions.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

While choosing the escape capsule's explosion (32-CONTEXT.md D-06), the owner compared mockups and picked design 5, "Collapse",
for the capsule. Two other designs from the same blind Fable page were liked and may be chosen later, for the capsule or for other
explosions:

- **Design 3, "Fireball"** (`createFireball`, seed 3204, 2.3 s, at most 42 sprites): Oolite's fire cloud texture, but nine puffs burn
  away in tatters (noise erosion in the fragment shader) and are coloured per pixel by temperature; five burning shards fly out with
  trails and outlive the fire; twelve short sparks; eight flakes of hull plating glint as they tumble.
- **Design 3+, "Fireball" with bloom**: the same design through a bloom pass (three.js `UnrealBloomPass`, strength 0.65, radius 0.3,
  threshold 0.35, demo values, not Oolite's). It depends on the bloom decision (todo `2026-12-19-oolite-bloom`, FIDELITY E-229).
- **Design 4, "Decompression"** (`createDecompression`, seed 3205, 2.1 s, at most 57 sprites): a small cold-white flash, then the air
  leaves as two opposed jets along a seeded axis and freezes into glittering ice dust and tumbling crystals; a small warm spot where
  the hull broke; six hot sparks.

The verbatim source, with the shared sprite list and shaders, is in `32-EXPLOSION-MOCKUP.md`. The comparison page itself is the
owner's private claude.ai artifact `bb7fb1ef-35e4-4fee-bbce-e2d70ae91ead`.

## Solution

When explosion looks come up again (another ship class, the player's explosion, the heat-and-damage sparks, or bloom), show these
designs to the owner beside the current look and let them choose. Each one is a divergence from Oolite and needs a FIDELITY row and
the reviewer models' agreement. After Phase 32 the explosion layer already has the shader sprite mesh and the blur texture that
"Collapse" needs; "Fireball" adds the cloud-texture fire shape, the streak and glint shapes, "Decompression" the streak, glitter and
glint shapes.

## When to act

Only when the owner asks, or with later work on explosions. It blocks nothing.

## Notes

- 2026-12-24 (Phase 35 discussion): the owner chose "Fireball", retuned for a warhead, for the missile (35-CONTEXT.md D-06, `35-EXPLOSION-MOCKUP.md`). "Decompression" is still unused. Seven new candidates were not chosen and are only on the owner's private artifact pages: `60bce577-65bd-47fd-b94d-a21880f0638f` (Lance, Shock disc, Vector) and `75d485ca-2915-44f6-b423-22020931807a` (Lance, Sphere, Cluster, Vector). This todo stays pending.
- 2026-12-25 (Phase 35, plan 35-15): "Fireball" is now the missile's explosion, in two looks (`src/render/bodies/missile-burst.ts`, FIDELITY E-465). This todo stays open for "Decompression" and the bloom variant alone.
