---
phase: 32-npc-escape-capsules-and-rescue
plan: 04
subsystem: render/explosions, sim/world capsule, test hooks
tags: [escape-capsule, explosion, collapse, instanced-sprites, tone-map, fidelity, test-hook]

requires:
  - phase: 32-01
    provides: "explosionType allow list in the schema; crew records and texts"
  - phase: 32-03
    provides: "the shared 0.95 debris gate (debrisAdmitted) the capsule spawn asks first"
provides:
  - "ESCAPE_CAPSULE_KEY, the one quoted spelling of the capsule key in src, and isEscapeCapsule (src/sim/world/capsule.ts)"
  - "CapsuleModel and spawnCapsule(world, model, init): the one capsule spawn primitive, behind the debris gate"
  - "DebrisContent.capsule, built by debrisContentFrom from the compiled escape-capsule record"
  - "TEST_CAPSULE_CREWS and spawnTestCapsules; the ?test=1 hook spawnTestCapsules(count, line)"
  - "src/render/bodies/collapse.ts: the owner's Collapse as one instanced sprite mesh in the explosion layer (ExplosionLayer.addCollapse)"
  - "the router sends a destroyed capsule to addCollapse and nothing else"
  - "FIDELITY E-446 (the Collapse divergence) and ROADMAP Phase 32 SC4 reworded"
  - "the capsule tripwire rewritten for one spelling; todo 2026-12-13-capsule-explosion-type completed"
affects: [32-05 abandonment, 32-08 jettison relaunch, 32-12 docking spec, 32-14 entity budget and CHANGELOG]

actuals:
  tokens: 26300 # chars/4 over the realized diff (105,186 changed chars; the padded FIDELITY row is about 6,500)
  tasks: 3
  commits: 4 # measured before the SUMMARY commit: git rev-list --count plan_head_before..HEAD

plan_head_before: 853d4a78a243284688e1edc7e4a54dae752b96d5
plan_head_after: 7c77966e2f40d581895359a201db2fd33a227506

tech-stack:
  added: []
  patterns:
    - "One instanced ShaderMaterial sprite mesh over a fixed pool, instance arrays written in place, instanceCount set per frame"
    - "Per-segment colour gains solved on the CPU twin of the tone map (ooliteAcesFilm + ooliteEncode) to land a mockup's display values"

key-files:
  created:
    - src/sim/world/capsule.ts
    - src/render/bodies/collapse.ts
    - tests/render/collapse.test.ts
    - tests/render/collapse-tone.test.ts
    - tests/app/session/event-router-capsule.test.ts
    - tests/sim/world/capsule.test.ts
    - tests/contract/capsule-model.test.ts
    - tests/e2e/capsule-collapse.spec.ts
    - .planning/todos/completed/2026-12-13-capsule-explosion-type.md
  modified:
    - src/render/bodies/explosions.ts
    - src/app/session/event-router.ts
    - src/sim/world/debris.ts
    - src/app/session/traffic.ts
    - src/sim/ai/test-spawn.ts
    - src/app/session/probe-publisher.ts
    - src/app/probe.ts
    - tests/fixtures/probe-shape.json
    - tests/guards/capsule-explosion-tripwire.test.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/app/session-order.test.ts
    - tests/app/dispose.test.ts
    - tests/render/explosion-layer.test.ts
    - FIDELITY.md
    - .planning/ROADMAP.md

key-decisions:
  - "The collapse's colours carry one gain triple per segment, not one scalar: a scalar fits the white segments but not the tinted ones (the afterglow's best scalar misses the mockup by 11.4%), because ACESFilm and the pow(1/2.2) encode change their channel ratios"
  - "DARK reads the colour before the gain, so no segment's end moves with the gains"
  - "The capsule spec's scene needed no test pods: the first pinned scene (market seed 3545325333, epoch 1, spawn tick 301, 29 live entities) kills the capsule without debris"

patterns-established:
  - "A browser spec that reads the probe after single manual ticks goes through one advanceOneTick helper that waits for the published tick"

requirements-completed: [AI-17]

coverage:
  - id: D1
    description: "A destroyed capsule draws the Collapse (the mockup's timeline, at most 18 sprites, one draw call, textures loaded on first use) and nothing else; every other spec key draws as before"
    requirement: AI-17
    verification:
      - kind: unit
        ref: "tests/render/collapse.test.ts (15 cases)"
        status: pass
      - kind: unit
        ref: "tests/app/session/event-router-capsule.test.ts"
        status: pass
      - kind: e2e
        ref: "tests/e2e/capsule-collapse.spec.ts (remote alone at 663077b8; inside verify-full at 7c77966e)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Each segment's peak colour after the game's tone map is within 10% of the mockup's display value"
    requirement: AI-17
    verification:
      - kind: unit
        ref: "tests/render/collapse-tone.test.ts (6 cases)"
        status: pass
    human_judgment: true
    rationale: "The tone test checks the peaks against the mockup's numbers; whether the whole animation looks like the approved mockup on a real GPU needs the owner's eye at the phase UAT"
  - id: D3
    description: "spawnCapsule, DebrisContent.capsule and the ?test=1 hook spawnTestCapsules place deterministic capsules with fixed crews, behind the debris gate, all or none"
    requirement: AI-17
    verification:
      - kind: unit
        ref: "tests/sim/world/capsule.test.ts (15 cases)"
        status: pass
      - kind: unit
        ref: "tests/contract/capsule-model.test.ts"
        status: pass
      - kind: unit
        ref: "tests/app/probe-shape-compare.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "The capsule key has one quoted spelling in src (the tripwire), FIDELITY E-446 records the divergence and SC4 promises the Collapse"
    verification:
      - kind: unit
        ref: "tests/guards/capsule-explosion-tripwire.test.ts; tests/contract/fidelity.test.ts (verbatim with OOLITE_SRC)"
        status: pass
    human_judgment: false

duration: 280min
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 04: The capsule's Collapse, its spawn and its test hook Summary

**A destroyed escape capsule now draws the owner's "Collapse" (one instanced sprite mesh, at most 18 sprites, one draw call, colours fitted to the game's tone map), and every capsule spawns through one primitive, `spawnCapsule`, from the compiled record's facts, with a `?test=1` hook that places capsules with fixed crews.**

## Performance

- **Duration:** about 280 min (most of it waiting on remote gate and acceptance runs)
- **Started:** 2026-12-20T07:40:32Z
- **Completed:** 2026-12-20T12:21:02Z
- **Tasks:** 3
- **Files modified:** 25 (one of them the todo, moved; one the phase's `deferred-items.md`)

## Accomplishments

- `src/render/bodies/collapse.ts`: the mockup's `createCollapse` ported (pinch, flash, blur, rays, shock and echo rings, afterglow, 12 motes), the ring, rays and glint shapes in the fragment shader, camera-relative billboards, a pool of 8 collapses in one `InstancedBufferGeometry`, `instanceCount` set per frame, no allocation in `update`, the blur and flash textures loaded on the first add. The mote seed is a hash of the event position, so no entity id reaches the app.
- `ExplosionLayer.addCollapse`, sharing the flash texture with the layer through a URL cache; the router's `shipDestroyed` arm sends the capsule's spec key to `addCollapse` and returns, and draws every other key as before.
- `src/sim/world/capsule.ts`: `ESCAPE_CAPSULE_KEY`, `isEscapeCapsule`, `CapsuleModel`, `spawnCapsule` (debris gate first, `NO_ENTITY` and an unchanged world on any refusal).
- `DebrisContent.capsule` from `debrisContentFrom`, pinned to the compiled record (radius 5.8928, energy 25, recharge 2, mass 618.88, CLASS_CARGO, thrust 5, max speed 50).
- `TEST_CAPSULE_CREWS` (insured 0/125, legal 40/0, neither 0/0, origin Lave) and `spawnTestCapsules(world, player, model, tick, count, line)`; the probe hook `spawnTestCapsules(count?, line?)` taints first and is all or nothing.
- Tone fit (D-06b): per-segment gain triples so each peak shows the mockup's display value after `ACESFilm` and the encode; the module doc gives the reason and the rule.
- FIDELITY E-446 beside E-173, with its excerpt `ShipEntity.m:7966-7980`; ROADMAP SC4's first clause reworded.

## Verification

- Task 1 (local Docker): the collapse, explosion layer, router, dispose and guard tests, 53 files and 801 tests passed; lint and typecheck exit 0. Guard mutations: the router branch disabled, 13 motes, the echo ending at 0.66 s and no `instanceCount` each failed the unit tests.
- Task 2 (local Docker): `tests/sim/world/capsule.test.ts`, `tests/contract`, `tests/app`, `tests/guards`: 129 files, 2,640 tests passed after the two fixes below; lint and typecheck exit 0. Guard mutation: without the `debrisAdmitted` check the debris-gate case fails.
- Task 3 (local Docker): `collapse-tone`, `collapse` and `tests/contract`: 11 files, 113 passed, 1 skipped (the verbatim case); the verbatim FIDELITY case with `OOLITE_SRC` mounted from the pinned checkout (7437f22): 24 of 24. Guard mutation: with the white and afterglow gains set to 1, four tone cases fail.
- Remote browser (`capsule-collapse.spec.ts` and `combat.spec.ts`, snapshot `663077b8`): 3 of 3 passed (the capsule spec 3.3 min).
- Remote guard mutation 1 (an extra `spawnTestPods(1)` after the capsule's spawn, snapshot `7a9d2fb5` on a throwaway branch): failed with "the kill tick 302 removes exactly the capsule; the capsule scene must be re-pinned", expected 28, received 30.
- Remote guard mutation 2 (the router's capsule branch returning before `addCollapse`, snapshot `5702d985` on a throwaway branch): failed check (c), "0.2 s after the kill draws the collapse's call over 2 s after it", expected at least 25, received 24.
- Remote full Vitest suite (snapshot `663077b8`): exit 0 in 697 s; 570 files passed and 1 skipped; 18,763 tests passed and 176 skipped; the second project 348 of 348.
- Remote `verify` (snapshot `663077b8`): exit 0 in 999 s.
- Remote `verify-full`, first run (snapshot `663077b8`): exit 1 with 3 failures in the Chromium suite (229 passed). The capsule spec hit its 240 s bound under the suite's parallel load (deviation 8, fixed in `7c77966e`). The other two are the particle-texture vacuity guards of `budget.spec.ts:444` and `traffic.spec.ts:537`, which fail since plan 32-01 vendored the fragment textures (`03f2a47b`, in this plan's base); a lone local run of the budget case shows the same guard failing. They are out of scope and logged in `deferred-items.md`.
- Remote `verify-full`, second run (snapshot `7c77966e`): exit 1 with only those two pre-existing failures; 230 passed, the capsule spec among them in 4.6 min. The chain stops at `test:e2e`, so its later stages did not run there; `verify-checks` covers them: exit 0 in 862 s at `7c77966e` (lint, typecheck, content drift, the full Vitest suite with 570 files and 18,763 tests passed and the second project 348 of 348, the e2e build and `check:dist`, the seam specs 2 of 2, and the production-bundle smoke 2 of 2).
- 20-seed acceptance (`npm run test:acceptance`, remote, `663077b8`): exit 0, 21 of 21 passed, 107 s.
- Collisions-on acceptance (`npm run test:acceptance:collisions`, remote, `663077b8`): exit 0, 21 of 21 passed, 111 s.
- Traffic acceptance (`npm run test:acceptance:traffic`, remote, `7c77966e`): exit 0, 21 of 21 passed, 2242 s.
- Preservation gate (`PLAN_START=853d4a78`): no change in `package.json`, `package-lock.json`, `tests/golden`, `src/sim/events.ts`, `src/sim/world/kill.ts`, `src/render/exposure.ts`.

## Task Commits

1. **Task 1: the collapse, the router branch, one spelling of the key, the tripwire and the todo**: `7ac9e433` (feat)
2. **Task 2: the capsule spawn, its content model, the test hook and the browser spec**: `9b79fe0f` (feat)
3. **Task 3: the tone fit, the FIDELITY row and SC4**: `663077b8` (feat)
4. **Plan verification fix: the capsule spec's bound inside verify-full, and the deferred items**: `7c77966e` (fix)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Existing tests of the touched surfaces] The explosion layer now has three draw objects**
- **Found during:** Task 1
- **Issue:** `tests/render/explosion-layer.test.ts` pinned two meshes (cloud, flash) and the `ExplosionLayer` double in `tests/app/dispose.test.ts` lacked `addCollapse`.
- **Fix:** three meshes (cloud, flash, collapse); the double gains `addCollapse`.
- **Committed in:** `7ac9e433`

**2. [Rule 3 - Test pinned the old router contract] `session-order.test.ts` asserted the arm never reads the spec key**
- **Found during:** Task 2 (the wider local run; Task 1's verify set did not include this file)
- **Issue:** D-06 makes the arm read `specKey` to route the capsule, so the getter that threw on a spec-key read failed.
- **Fix:** the case is now "never reads the id or the killer", with a plain non-capsule spec key and a comment naming plan 32-04.
- **Committed in:** `9b79fe0f`

**3. [Rule 3 - Mode-gate tripwire] `dead-mode-gates.test.ts` pins five negative `inFlight` comparisons in `probe-publisher.ts`**
- **Found during:** Task 2
- **Issue:** the capsule hook adds a sixth, which stops in the pod as the other spawn hooks do.
- **Fix:** the pin is 6 and the doc names the new line (`:399`) and the shifted ones.
- **Committed in:** `9b79fe0f`

**4. [Rule 1 - The plan's tone-fit rule cannot be met for tinted colours] One gain triple per segment instead of one scalar**
- **Found during:** Task 3
- **Issue:** the plan says to scale each segment by one factor until its peak is within 10% of the mockup. Measured on the CPU twin, the white segments fit with a scalar (3.49), but no scalar brings the afterglow within 10% (best 11.4% at 0.512), nor the echo (17%) or the motes (14.7%): the tone curve changes the channel ratios of a tinted colour.
- **Fix:** each segment's colour is multiplied by one gain triple, solved so its peak lands on the mockup's value (a full channel on 0.95). Sizes, radii, timings and shapes are untouched, and `DARK` reads the ungained colour. The test checks every segment's peak, not only the three the plan names. `collapse.test.ts`'s flash case now checks the flash's fade relative to its own release value instead of the raw mockup level.
- **Committed in:** `663077b8`

**5. [Plan detail] The echo ring's last frame**
- The plan's unit check put the echo at t0 + 0.78 s. With the ported `DARK` cut-off the echo falls below 1/512 at about t0 + 0.7665 s, so the test checks it present at PINCH + 0.7 - 0.025 and gone at PINCH + 0.7 + 0.005; the port's values did not move, and the echo-end mutation (0.66) still fails the test.

**6. [Plan detail] Texture sharing**
- The plan said the collapse loads its textures through the asset cache the explosion layer uses; the layer uses an injected loader, so the sharing is a URL cache in `explosions.ts` that both use.

**7. [Plan detail] `MIN_SPRITE_PIXELS`**
- The mockup's minimum sprite size is dropped because the layer's `update` gets no projection; the module doc says so.

---

**8. [Rule 3 - The spec's bound did not hold inside verify-full] `test.setTimeout(240_000)` raised to 600 000**
- **Found during:** plan verification (remote `verify-full` at `663077b8`)
- **Issue:** the spec took 3.3 min beside one other spec but ran past 240 s in the gate's parallel Chromium suite (it failed in `readFrame` in the post-kill loop).
- **Fix:** the bound is 10 min, with the measurement in its comment; it is a correctness bound, not a time assertion. The rerun passed in 4.6 min.
- **Committed in:** `7c77966e`

---

**Total deviations:** 5 auto-fixed (4 Rule 3, 1 Rule 1) and 3 recorded plan details.
**Impact on plan:** the three test fixes follow from the planned changes; the gain triples change only colours and keep the approved look.

## Issues Encountered

- `verify-full` cannot exit 0 on this branch until the two particle-texture vacuity guards broken by plan 32-01 are updated (`deferred-items.md` item 1); every other stage it reached passed.
- The discovery run for the spec's pins used soft assertions in a commit that was then amended into `9b79fe0f` with the measured pins (market seed 3545325333, epoch 1, spawn tick 301, 29 live entities) as hard assertions.

## Known Stubs

None.

## Notes for later plans

- `spawnCapsule` takes `ai` from the caller; plan 32-05 passes the shuttle AI.
- No CHANGELOG entry, as planned: plan 32-14's entry covers the first capsules in normal play.

## Self-Check: PASSED

- The created and changed files named above exist: `src/render/bodies/collapse.ts`, `src/sim/world/capsule.ts`, `tests/render/collapse.test.ts`, `tests/render/collapse-tone.test.ts`, `tests/e2e/capsule-collapse.spec.ts`, `tests/sim/world/capsule.test.ts`, `tests/contract/capsule-model.test.ts`, `tests/app/session/event-router-capsule.test.ts`, the completed todo and `deferred-items.md`.
- The commits `7ac9e433`, `9b79fe0f`, `663077b8` and `7c77966e` are ancestors of HEAD; `git rev-list --count 853d4a78..HEAD` is 4 before the SUMMARY commit.
