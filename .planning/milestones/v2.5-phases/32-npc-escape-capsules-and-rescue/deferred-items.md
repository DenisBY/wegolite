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
  status: acknowledged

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
  status: acknowledged

## 3. One repopulation case times out in the remote full suite under load (found by plan 32-08, pre-existing)

- **Seen in:** four remote full-suite runs at snapshot `7dbdda9f` (two `run --rm test`, two inside `run --rm verify`):
  `tests/sim/world/population/repop-station.test.ts` "should put a pack in one group, led by the first ship out,
  whose ships have no owner" hit Vitest's 15 s timeout at 15.1 s, 16.7 s, 19.4 s and 15.6 s; every other case passed
  (19,425). Plan 32-06 saw it once (18.5 s at `d05d5228`) and its rerun was green.
- **Not caused by plan 32-08:** the file alone on the remote at the same snapshot ran that case in 1.6 s; locally, the
  case alone took 3.2 to 3.5 s at plan 32-08's head and 3.2 to 3.4 s with `src/` checked out at the plan's base
  `bc6e93f8` (three runs each), so the plan does not slow it.
- **Fix (not made by 32-08, timeouts are not changed without a decision):** give the case its own timeout, or make the
  twin it launches from cheaper; until then a remote full-suite failure of this one case alone is load.

**Item 3 resolved by the orchestrator after the wave 6 merge:** the case simulates three minutes of play and failed
the remote full suite again at the merge (15.98 s); it now carries its own 60 s limit, as other long simulation
cases do (`spawn.test.ts`, `census.test.ts`). It asserts nothing about speed.
  status: acknowledged
