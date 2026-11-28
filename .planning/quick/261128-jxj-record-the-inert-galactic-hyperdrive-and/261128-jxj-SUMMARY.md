---
quick_id: 261128-jxj
status: complete
date: 2026-11-28
commit: 128d24c4
---

# Quick 261128-jxj: record the inert Galactic Hyperdrive and ANA in FIDELITY

Todo `2026-11-27-inert-galactic-equipment-fidelity` (closed), owner decision D15 (ROADMAP, 2026-11-27).

- FIDELITY.md: a divergence row ("sold and fitted but do nothing") pointing at `src/sim/player/outfitting.ts:85` and Oolite's galactic jump `src/Core/Entities/PlayerEntity.m:6709-6714` (excerpt E-217 at 7437f22), quoting the D15 sentence of PROJECT.md.
- Tripwire: none added; `tests/guards/damaged-equipment-in-use.test.ts` already fails on any new `EQ_GAL_DRIVE` or `EQ_ADVANCED_NAVIGATIONAL_ARRAY` token in `src/` outside the pinned outfitting lists, so the row names it.
- Checks: `tests/contract/fidelity.test.ts` and the guard pass in the container; lint (prettier) clean.
