---
created: 2026-12-06T08:00:00.000Z
title: A landing ship that stops nosed at the planet backs away and drifts off forever (Oolite quirk)
source: Phase 23.1 plan 23.1-18 (the populated soak's wake check; consensus 3:0 "faithful", 2026-12-06)
area: sim/npc
severity: minor
decision: fix (owner, 2026-12-06)
resolves_phase: null
resolves_milestone: null
files:
  - src/sim/npc/behaviours/land.ts (`behaviourLandOnPlanet`, the port of `ShipEntity.m:4966-5000`)
  - src/sim/npc/track.ts (`trackDestination`, the squared retreat confidence)
  - tests/measure/soak.measure.ts (its wake check reports the ship)
  - FIDELITY.md (row E-273, "NPC landing (D-03)")
---

## Problem

Oolite's `behaviour_land_on_planet:` waits until `trackDestination:retreat:YES` reports the ship
turned away from the planet (`confidence >= MAX_COS2`) and stopped, then backs it in by adding
`forwardVector x -max_thrust x dt` to its drift while the drift is under 50 m/s
(`ShipEntity.m:4987-4994` at pin 7437f22). In retreat mode `trackDestination` returns the squared
cosine (`:9579-9580`), so a ship whose nose points at the planet passes the check just as one facing
away does. If such a ship is already at speed 0 when the landing starts, it backs away from the
planet, reaches 50 m/s before its slow retreat turn finishes, and then drifts away forever with its
thrust cut (drift unbraked) and its AI wake cancelled (`behaviourLandOnPlanet`,
`oolite-priorityai.js:3388-3395`). It never lands and never reconsiders.

Wegolite ports the chain line for line. The populated soak of plan 23.1-18 (g0-s166 epoch 2, the
fire stand-in) met it once per run: pirate Mamba 203 chose the landing at tick 218 824, 96 m above
the surface, speed 0, nose at the planet (cos -0.998 against the outward radial); its drift reached
50.11 m/s outward by tick 219 024 and it was still drifting away, asleep, 30 simulated minutes later.
The soak's wake check ("every live AI has a pending wake") flags it in every run. A test-decision
consensus (deepseek, nemotron, step-5; 3:0, 2026-12-06) found the port faithful and the state
Oolite's own; the soak's verdict stands as passed with that vote (23.1-18-SUMMARY.md).

## Solution

An owner fidelity question, not a scheduled fix: keep Oolite's behaviour, or fix the upstream quirk
as a recorded divergence (for example test the unsquared cosine's sign before backing in, so a ship
nosed at the planet keeps turning). If it is fixed, add a unit case to `tests/sim/npc/land.test.ts`
with a lander at rest nose-down (the existing case starts at 40 m/s, so its turn finishes first),
amend FIDELITY E-273, and drop the soak's known asleep ship from the plan SUMMARY notes. If it is
kept, record it in E-273's divergence-free notes and teach the soak's wake check that a ship whose
landing cancelled its wake is Oolite's state (a header change of the soak, with its own commit).

## Owner decision (2026-12-06)

Fix it, as a recorded divergence: check the sign of the unsquared cosine before backing in, so a
ship nosed at the planet keeps turning and then lands. Do it as a separate quick task after Phase
23.1 completes, not inside the phase. The task adds the nose-down lander unit case to
`tests/sim/npc/land.test.ts`, amends FIDELITY E-273, and confirms the soak's wake check is clean
on a remote soak run.
