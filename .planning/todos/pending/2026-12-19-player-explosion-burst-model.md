---
created: 2026-12-19T18:00:00.000Z
title: Draw the player's explosion with Oolite's burst model and blur texture
source: Phase 32 top-up research T2 and discussion (owner, 2026-12-19: leave the player's explosion untouched in Phase 32)
area: render
severity: minor
files:
  - src/render/bodies/explosions.ts
  - src/app/session/event-router.ts
  - FIDELITY.md (E-173)
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

The player's explosion is eight Phase 16 clouds, four of kind small and four of kind big, drawn with the cloud texture
`oolite-particle-cloud2.png` (owner decisions of 2026-11-22, FIDELITY E-173). Oolite draws four small and four big
`OOParticleSystem` bursts with `oolite-particle-blur.png` (`OOParticleSystem.m:230-233, 244-353`). E-173 lists what remains different:
the per-particle fade, the colours, the particle counts (29 small and 15 big at r = 72.7 m, against the cloud's 10) and the texture.

Phase 32 vendors `oolite-particle-blur.png` for the capsule's "Collapse" explosion (32-CONTEXT.md D-07), but does not port the burst
model: the capsule's look is not Oolite's (D-06). The owner chose to leave the player's explosion as it is in Phase 32.

## Solution

Port the burst model (32-RESEARCH.md T2 table: counts, speeds, colours with jitter and normalisation, sizes, per-particle alpha,
lives, drift) as a new add kind of the explosion layer, with its own per-slot capacity (up to 64), using the blur texture. Switch the
player's explosion to it, show the owner the result beside today's look (it changes an approved look), and narrow or close E-173 in
the same commit.

## When to act

Only after the owner asks for it; it is an owner-approved look today. It blocks nothing.
