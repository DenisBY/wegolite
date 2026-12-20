# Phase 32 deferred items

Out-of-scope findings logged by executors; each names who found it and where it comes from.

## 1. Two browser vacuity guards pin the old particle texture list (found by plan 32-04, caused by plan 32-01)

- **Seen in:** the remote `verify-full` at snapshot `663077b8` (plan 32-04), and a lone local run of
  `tests/e2e/budget.spec.ts -g 'first-load bytes'`.
- **Failing cases:** `tests/e2e/budget.spec.ts:444` ("a cold start to the first in-flight frame stays under the
  first-load bytes ceiling", guard at `:551`) and `tests/e2e/traffic.spec.ts:537` ("a traffic-on cold start requests
  no NPC model before the prefetch trigger ...", guard at `:637`).
- **Cause:** both guards expect the particle textures of the compiled explosion settings to be exactly
  `oolite-particle-cloud2.png` and `oolite-particle-flash.png`. Plan 32-01 (`03f2a47b`, "vendor the blur and
  fragment particle textures and compile the fragment settings") added the fragment settings, so the list now also
  holds `oolite-particle-fragments.png` and `oolite-particle-fragments2.png`. The failure is in the base of plan
  32-04 (`853d4a78`); 32-04 does not touch either spec.
- **Fix (not made by 32-04):** update both guards to the compiled list, and decide whether the guards should also
  name `oolite-particle-blur.png`, which the collapse (32-04) and 32-01's settings load only after a kill.

**Resolved by the orchestrator after the wave 2 merge:** both guards now list the four compiled particle textures
(cloud2, flash, fragments, fragments2). `oolite-particle-blur.png` stays out of them: it is not a compiled explosion
setting, so the derived list never holds it.

## 2. A ship that starts behind the main station flies through it on its way to the dock (found by plan 32-06, pre-existing)

- **Seen in:** a scratch run of the shuttle tree on the Lave twin (epoch 1, no traffic) while choosing the start of
  the capsule's docking journey (`tests/sim/ai/priority/shuttle.test.ts`).
- **What happens:** a capsule that starts 30 km from the main station on the side away from the planet (behind the
  dock) is first sent to the side point the stand-in gives a ship before it is queued, and 30 s later (the entry's
  reconsider time) to the on-axis point of stage 4. Its straight course there crosses the station: it was destroyed by
  the collision at tick 74,928, 629 m from the station's centre (`shipHit` of 19,189 from the station). From the
  dock's side and from the three sides across the axis the same capsule docks (87,000 to 99,000 ticks).
- **Cause:** the stand-in dock keeps no holding lanes around the station (the header of
  `src/sim/world/departure.ts` records that Oolite's are dropped), so nothing routes an approach from behind
  around the hull. Not caused by plan 32-06: the tree only asks for docking instructions; measured for the capsule
  only, a trader approaching from behind was not measured.
- **Effect on plan 32-06:** the docking journey of the test starts on the dock's side, and says so.
- **Fix (not made by 32-06):** measure a trader from the same start first; if it also dies, give the stand-in an
  approach that goes round the station, or port the holding lanes.
