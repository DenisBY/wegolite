---
created: 2026-12-13T20:30:00.000Z
title: Correct the off-by-one Universe.m line citations in debris.ts
area: docs
severity: minor
files:
  - src/sim/world/debris.ts
---

## Problem

The wreck comments in `src/sim/world/debris.ts` cite `Universe.m` one line
too late. Checked against the pinned Oolite tree (7437f22a5) on 2026-12-13:

| debris.ts | cites | actual line | code |
| --- | --- | --- | --- |
| :314, :318, :321 | `Universe.m:5503` | 5502 | `expected_mass = 0.1f * [ship mass] * (0.75 + 0.5 * randf())` |
| :928 | `Universe.m:5505` | 5504 | `scale_factor = powf(expected_mass / wreck_mass, 0.33333333f) * scale` |
| :332 | `Universe.m:5515` | 5514 | `[wreck setTemperature:1000.0]` |
| :339 | `Universe.m:5516` | 5515 | `[wreck setHeatInsulation:1.0e7]` |

The behaviour is right; only the citations are wrong. Found by the Phase 27
round-2 planner. The Phase 27 plans already cite `Universe.m:5515` correctly
for the wreck insulation, and no Phase 27 plan edits `debris.ts`.

## Fix

Change the six citations to the actual lines above (comment-only edit). Run
`docker compose run --rm lint` and `typecheck`. No hash, golden or test moves.

Triage: can wait. Fold it into any later plan that edits `debris.ts`.

## Closed (Phase 29, plan 29-03)

Checked against `/home/opencode/git/oolite/src/Core/Universe.m` at the pin and
corrected as comments only: `debris.ts` `5503` to `5502` (three places), `5515`
to `5514` (the 1000 degrees), `5516` to `5515` (the insulation 1e7). The
`rescaleBy:` citation at `debris.ts:928` (`5505`) was right as it stood: the
table above named line 5504, which is the `scale_factor` line, not the
`rescaleBy:` call. `setEnergy:lifetime` is line 5516, not 5517: corrected in the
wreck paragraph of the `debris.ts` module doc and in the `stepDebris` paragraph
of `step.ts`, which the todo did not list.
