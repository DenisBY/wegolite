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
