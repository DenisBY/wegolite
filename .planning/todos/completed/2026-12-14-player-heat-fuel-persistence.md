---
created: 2026-12-14T06:00:00.000Z
title: Persist or reset the player's fuelAccumulator and airResistanceFactor before Phase 30 writes them
source: Phase 27 code review IN-01 (27-REVIEW.md), deferred to Phase 30 by the review-fix round
area: sim
resolves_phase: 30
severity: minor
files:
  - src/sim/combat/state.ts
  - tests/guards/player-heat-fuel-persistence-tripwire.test.ts
---

## Problem

Phase 27 added the player's `fuelAccumulator` and `airResistanceFactor` to `PlayerCombatState`
(`src/sim/combat/state.ts`) in the type, the sanitiser and the combat hash. The hash prints each one while it
is not 0, but neither field is saved (saves are docked-only, format 7) and `dockReset` clears neither. Nothing
writes them in Phase 27, so both stay 0 and no hash moves.

Once the first writer lands (the sun skim and the cabin heat of Phase 30), a docked session that carries on
would hash differently from the same docked state reloaded from its save, which rebuilds a pristine combat
state. In Oolite, `airResistanceFactor` returns to 0 as soon as the ship is outside the mesosphere
(`OOPlanetEntity.m:586`), and a docked ship always is.

## Solution

The first writer (Phase 30) must persist or reset both fields so that a continued docked session hashes like
its reload: at least zero `airResistanceFactor` in `dockReset`, and decide whether `fuelAccumulator` survives
docking (reset it there, or save it). Record the rule in both field docs.

`tests/guards/player-heat-fuel-persistence-tripwire.test.ts` fails as soon as a `src/` file outside the
declaring, sanitising and hashing modules writes either field. The plan that adds the writer settles the rule
above, updates or retires that guard, and moves this todo to `.planning/todos/completed/`.

## Closed (Phase 30, plan 30-02)

`dockReset` sets both fields to 0, so neither is saved and a docked session hashes like its reload; a jump
keeps the partial fuel unit and clears the air factor. `tests/sim/combat/state.test.ts` proves it and replaces
the tripwire guard, which is deleted (PROJECT.md: "The partial fuel unit and the air factor end at docking
(Phase 30)", FIDELITY E-415).
