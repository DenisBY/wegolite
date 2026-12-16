---
phase: 29-planet-and-sun-contact
plan: 03
subsystem: simulation
tags: [render, events, torus, fidelity, acceptance, soak, landing]

requires:
  - phase: 29-planet-and-sun-contact
    provides: "plans 29-01 and 29-02: the contact pass for the player, NPC ships, pods and plates, and the landing exemption"
  - phase: 16-wreckage-cargo-and-the-entity-cap
    provides: "the wreck burn-out and the explosion layer"
provides:
  - "the render-only event wreckExploded and its routed arm: a burnt-out wreck shows the compiled oolite-wreckage-explosion cloud, no flash"
  - "nearestSurfaceDistance(position, layout, ships?): the torus drive and the dust effect read the live buoys"
  - "the Universe.m citations of the wreck code at the pinned tree, and the Phase 16 IN-02 wording of the explosion layer"
  - "the recorded results of the three acceptance runs and of the populated soak at the end of Phase 29"
affects: [phase-29-gate, 30-cabin-heat, 31-escape-capsules]

actuals:
  tokens: 38100
  tasks: 4
  commits: 4
plan_head_before: 495db6cadbdb1fbe546dad853c042a0b04285756
plan_head_after: 81f540a8a64589231a31ee3f20ccb15b77b0b6f4

tech-stack:
  added: []
  patterns:
    - "A render-only event carries a position, a radius and a velocity and no id; the router arm reads its setting at call time"
    - "A pure query takes an optional ship field: without it, the world is as the layout says"

key-files:
  created:
    - tests/app/session/event-router-wreck.test.ts
  modified:
    - src/sim/events.ts
    - src/sim/world/kill.ts
    - src/sim/world/step.ts
    - src/sim/world/debris.ts
    - src/app/session/event-router.ts
    - src/app/session/traffic.ts
    - src/app/session/render-driver.ts
    - src/render/bodies/explosions.ts
    - src/content/explosions.ts
    - src/content/schemas/explosion.ts
    - src/sim/flight/torus.ts
    - tests/sim/world/kill.test.ts
    - tests/sim/world/heat-death-blast.test.ts
    - tests/app/session-order.test.ts
    - tests/app/session/traffic.test.ts
    - tests/sim/torus.test.ts
    - tests/app/session/render-driver.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-12-02-burnt-out-wreck-visible-explosion.md
    - .planning/todos/completed/2026-11-20-torus-nearest-surface-live-buoys.md
    - .planning/todos/completed/2026-12-13-debris-universe-m-line-citations.md
    - .planning/todos/pending/2026-11-17-phase-16-review-info-items.md

key-decisions:
  - "Every burnt-out wreck shows Oolite's wreckage cloud (Phase 29, D-05, D-12): PROJECT.md row added; FIDELITY E-150 is now a recorded divergence (one cloud for all five models, no fragment sprites)"
  - "The torus drive and the dust read the live buoys (WORLD-30, D-13): FIDELITY E-32 is faithful; the two PROJECT.md rows name the live buoys"

patterns-established:
  - "The drive reads the world as its tick started with; the dust reads the world at draw time; a test compares the dust with a field over the same world, never with the factor of the tick that changed the buoy"

requirements-completed: [QUAL-14, WORLD-30, QUAL-16]

coverage:
  - id: D1
    description: "A wreck that burns out shows one wreckage cloud, for each of the five wreck models, with the compiled setting, no flash, at the wreck's place and drifting with it; a pod or plate shows none; the wreck still posts no shipDestroyed"
    requirement: QUAL-14
    verification:
      - kind: unit
        ref: "tests/sim/world/kill.test.ts#wreckExploded"
        status: pass
      - kind: unit
        ref: "tests/sim/world/heat-death-blast.test.ts"
        status: pass
      - kind: integration
        ref: "tests/app/session/event-router-wreck.test.ts"
        status: pass
      - kind: unit
        ref: "tests/app/session-order.test.ts"
        status: pass
    human_judgment: true
  - id: D2
    description: "A destroyed buoy no longer caps the torus factor, a moved buoy counts where it is, both buoys alive gives today's number, and the dust follows the same buoys"
    requirement: WORLD-30
    verification:
      - kind: unit
        ref: "tests/sim/torus.test.ts#the nearest surface over the live buoys (WORLD-30, D-13)"
        status: pass
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#renderFrame dust factor over the live buoys (WORLD-30, D-13)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The 20-seed, collisions and traffic acceptance runs pass on the remote; the populated soak is read once"
    requirement: QUAL-16
    verification:
      - kind: e2e
        ref: "npm run test:acceptance, :collisions, :traffic on the remote at 81f540a8 (each exit 0, 21 passed)"
        status: pass
      - kind: e2e
        ref: "tests/measure/soak.measure.ts on the remote at 81f540a8 (exit 1, class 5 is 2 in each run: see Soak)"
        status: fail
    human_judgment: false

duration: about 6 h (remote runs included)
completed: 2026-12-16
status: complete
---

# Phase 29 Plan 03: Wreck cloud, live buoys and the acceptance runs Summary

**A burnt-out wreck now shows Oolite's wreckage explosion through a render-only event, the torus drive and the dust effect read the live buoys, and the three acceptance runs pass on the remote; the populated soak ends with two class-5 kills per run, all of them within 50 m of the planet's surface.**

## Performance

- **Tasks:** 4 of 4 (Task 4 is runs and this record)
- **Commits:** 4 task and docs commits, plus this SUMMARY
- **Files:** 25 changed in the four commits (1 created, 24 modified, 3 todos moved)

## Accomplishments

- `killShip` posts `wreckExploded` (position, radius, velocity, no id, no killer) when a wreck burns out, with or without a debris context. The router arm adds one cloud to the explosion layer with the compiled `oolite-wreckage-explosion` setting and no flash. A pod, a plate, a missing scene or a missing setting draws nothing and throws nothing. The wreck still posts no `shipDestroyed`, and events are not hashed.
- `nearestSurfaceDistance` takes the ship field: a destroyed buoy is skipped, a pushed one is measured from its layout position plus the field's offset, and without the argument both buoys count as alive and unmoved. The drive reads the world as its tick started with; the dust reads the world at draw time.
- The wreck comments cite `Universe.m` at the pinned tree (5502, 5514, 5515, 5516), the explosion layer header says what it does (no per-particle or per-frame allocation, exact for fully opaque mask texels only), and the FIDELITY citations that this phase's edits shifted point at the same code as before.
- All three acceptance runs pass at the final tree. Two are identical to Phase 27's round 2 after normalisation; the traffic run differs in one seed.

## Task Commits

1. **Task 1 (tracer): show the wreckage cloud when a wreck burns out** - `166d6076` (feat)
2. **Task 2: the torus drive and the dust read the live buoys** - `78841761` (fix)
3. **Task 3: correct the Universe.m citations and the explosion layer claims** - `7d31ea47` (docs)
4. **Task 4 (docs part): move the FIDELITY citations that this phase's edits shifted** - `81f540a8` (docs)
5. **This SUMMARY** - the commit after `81f540a8`

All four runs below used the tree of `81f540a8`; nothing but this SUMMARY changed after them.

Task 1's tests were written first: 9 failed for the right reasons before the implementation. Task 2's torus tests failed 4 times before the implementation.

## Verification

All runs are in Docker. Remote runs go through `wegolite-remote-run.sh`, one at a time.

| Check | Result |
|-------|--------|
| Task 1 verify (tests, guards, fidelity contract, lint, typecheck) | exit 0, 55 files, 969 passed, 1 skipped |
| Tracer gate (the same verify, re-run after the commit) | exit 0, same counts |
| Task 2 verify | exit 0, 53 files, 888 passed, 1 skipped |
| Task 3 verify (guards, fidelity contract, explosion layer, lint, typecheck) | exit 0, 756 passed, 1 skipped |
| remote `verify` on `81f540a8` | exit 0 in 846 s: 538 files passed, 17,966 tests passed, 175 skipped; second Vitest run 348 passed; Chromium smoke subset 33 passed |
| remote `test` on `81f540a8` | exit 0 in 611 s: same counts |
| `git diff --name-only 0240c5c5 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` | prints nothing |

**No hash, golden or twin pin moved.** No threshold, detector or frozen file changed.

### Guard mutations

Each ran once on a scratch copy mounted over the file in the container; the copies are deleted. The repository was not edited.

| Mutation | Result |
|----------|--------|
| 1. The router arm reads an `explosionType` token | the capsule-explosion tripwire fails (5 cases, among them "passes on the current tree") |
| 2. The router arm reads `killer` | `kill-credit-consumers` fails |
| 3. `nearestSurfaceDistance` treats a missing third argument as "no buoys" | 4 cases fail: the two-argument cases in `torus.test.ts` and `mass-lock.test.ts` (never mass-locks on a buoy), the "today's number" case and the destroying-tick case |
| 4. The dust call passes no field | 2 cases fail: the destroyed buoy and the moved buoy |

## Acceptance runs (QUAL-16)

Through the wrapper's test service, one at a time, with `set -o pipefail`, on the remote at `81f540a8`. Logs: `/tmp/wegolite-29/acceptance.log`, `collisions.log`, `traffic.log`.

| Run | Command | Exit | Tests | Wrapper time | Vitest time |
|-----|---------|------|-------|--------------|-------------|
| 20-seed | `npm run test:acceptance` | 0 | 21 passed | 93 s | 89.06 s |
| collisions | `npm run test:acceptance:collisions` | 0 | 21 passed | 97 s | 92.83 s |
| traffic | `npm run test:acceptance:traffic` | 0 | 21 passed | 1,941 s | 1,936.56 s |

### Comparison with Phase 27's round 2

The logs were normalised as `baseline/COMMANDS.md` says and compared with `round2/*.lines` (these lines are no pin).

- `acceptance.lines`: 21 lines, `diff` exit 0. No seed differs.
- `collisions.lines`: 21 lines, `diff` exit 0. No seed differs.
- `traffic.lines`: 21 lines, one line differs: **`seed g0-s219 epoch 6`**. `peakLive` went from 117 to 116 and `finalHash` from `80b74081` to `d1fec58e`. Every violation count, floor (`shipsDestroyed` 1, as before), reading (`longestIdle` 189, `launchPause` 2,852, `judgedPriorityShips` 110) and ship count per tree is equal. The line shows no changed death or exit count, so **the cause was not determined**. No test pins this hash (the full suite passes), and the plan treats the lines as no pin.

## Soak (a reading)

`npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts` through the wrapper's test service on the remote at `81f540a8`: **exit 1 in 2,662 s**, 3 of 9 cases failed (6 passed), log `/tmp/wegolite-29/soak.log`. Nothing in the soak file was changed.

**The failure is not the known baseline.** The three runs (reading 1, reading 2, listener) fail `expect(report.classes["5"]).toBe(0)` with 2 received, at `soak.measure.ts:1437`. That check comes before `d28OutsideShape`, so the baseline check was not reached in the two reading runs (their `d28OutsideShape` reading is 0); the listener run reads `d28OutsideShape` 1. Every other check passed: no AI fault, no drop, no repair, no non-finite value, nothing asleep or unaccounted, the destruction floor met, the player alive.

| Run | Final hash | Destroyed | Class 5 | Landers |
|-----|------------|-----------|---------|---------|
| reading 1 | `07a5056e` | 18 | 2 | 8 landed, 0 destroyed, 0 still landing |
| reading 2 | `07a5056e` (the same world, counted once) | 18 | 2 | the same 8 |
| listener | `e233cb53` | 23 | 2 | 5 landed, 0 destroyed, 0 still landing |

Counted once, the two independent hours hold **13 landers: 13 landed, none destroyed, none still landing.** No lander id appears among the kill victims of its run. Their landings took 621 to 970 ticks each. The sample is small: it can show that landers die, not how rare it is, and it cannot show that they never do.

### The class-5 kills (nobody credited, no lethal source)

The soak files an unattributed death in class 5. Each run has two, all pirates in the behaviour `FLY_TO_DESTINATION`, with no killer and no lethal source:

| Run | Tick | Victim | Position, from the planet's surface |
|-----|------|--------|-------------------------------------|
| reading 1 and 2 | 263,946 | 209 krait | 49.2 m |
| reading 1 and 2 | 364,100 | 205 sidewinder | 37.3 m |
| listener | 361,079 | 204 mamba | 44.3 m |
| listener | 363,481 | 205 sidewinder | 37.4 m |

The planet of this world (`g0-s166`) has radius 62,210 m at `(0, 0, -870940)`; the distances come from a scratch Vitest file over the same layout, now deleted. All four victims lie within 50 m of the surface, so by the plan's rule these are **planet deaths**: nobody credited, and the place within the planet's reach. Each died 255 to 2,700 ticks after a pirate lander had finished landing (207 at 263,271, 203 at 363,832 and 360,824), the pattern of a follower of a lander (D-02), which the plan expects in class 5. The report does not record whom they followed, so that reading rests on timing only; and the soak's rule of class 5 equal to 0 does not allow it. **No pirate lander itself was destroyed.** This goes to the orchestrator for the standing test-decision consensus.

## Decisions Made

- PROJECT.md: the row "Every burnt-out wreck shows Oolite's wreckage cloud (Phase 29, D-05, D-12)" and the amended rows for the wreck, the debris assets and the render-only explosions; the rows "Torus factor ignores NPC ships" and "Buoys block a completing jump (Phase 18, D-09)" now name the live buoys.
- FIDELITY: E-150 is a divergence with the explosion_type facts (one cloud for all five models; models 1 and 2 also show fragments in Oolite, models 4 and 5 fragments alone), and E-84 says that fragment sprites remain a deferred todo (`2026-12-16-explosion-fragment-sprites`); E-32 is faithful.

## Deviations from Plan

### Auto-fixed issues

**1. [Rule 3 - Blocking] The first Task 2 commit held only the staged rename**
- **Found during:** Task 2 commit
- **Issue:** the `git add` listing named the old pending path of the moved todo, which no longer exists; git aborted the whole `add`, and the commit that followed took only the rename that `git mv` had staged.
- **Fix:** staged the eight files and amended the unpushed commit; its final form is `78841761`.
- **Files modified:** none beyond the plan's.

### Other

- **The FIDELITY citation pass** (the orchestrator brief, not a task): a line mapping of `495db6ca` against the tree for the 11 `src` files this phase changed moved the `file:line` citations on 27 lines of FIDELITY.md (`event-router.ts` 10 lines, `render-driver.ts` 5, `traffic.ts` 1, `explosions.ts` 3, `torus.ts` 7, `kill.ts` 1) to the same code. Rows that were off before stay as they were. `prettier` re-pads one table row after the widening of its numbers.
- **Task 3, IN-02:** the explosion layer header no longer carried the sentence "lands exactly on Oolite's display value" of the 16-REVIEW text. The allocation claim was reworded as the plan says, and the sentence on the opaque mask texels was added where the header describes the colour product.
- **Task 3, the todo's own table:** the line it names for `rescaleBy:` (5504) is the `scale_factor` line; the call is 5505, which the comment at `debris.ts:928` already cited. That comment is unchanged, and the todo says so.

## Issues Encountered

- The soak ended with class 5 equal to 2 in each of its three runs (see Soak). It is a finding for the orchestrator, not a failure that this plan may work around; no rerun, no change.
- One traffic seed differs from Phase 27's round 2, cause not determined (see Comparison).

## Known Stubs

None.

## Threat Flags

None. The new event is render-only, carries no id and reaches no network, storage or save path.

## Open for the orchestrator

- The human check of Task 4: a wreck's cloud in a real browser with NPC traffic on (a second, slower cloud without a flash next to the ship's own explosion, fading over about 4.5 s).
- `verify-full`, `npm run test:oolite-src` at the pinned tree, and the live look at both death screens are the phase gate (D-15); none of them ran here.
- The class-5 kills of the soak, for the test-decision consensus (above).
- REQUIREMENTS.md and the shared tracking are the orchestrator's: STATE.md and ROADMAP.md were not touched.

## Addendum by the orchestrator (2026-12-16, after the merge)

- **The class-5 kills: voted "faithful", 3:0** (codex gpt-6.2-sol, deepseek-v4.1-flash, subq-savant-1.4). All four were followers whose leader had landed; unmodified headless Oolite loses followers at the same rate (`29-SOAK-DIAGNOSIS.md`). The soak files such deaths in a class of its own now (`8a487327`, PROJECT.md "Soak class for contact with the planet or the sun (Phase 29)").
- **The traffic seed `g0-s219 epoch 6`: cause found.** One drifting cargo barrel touches the planet at tick 21,521; with that one contact skipped the run gives Phase 27's values again.
- **D-01a (owner).** The diagnosis found that a lander that dodges another ship could hit the planet; the planet spares it now (`fd9e0247`, `2b171712`). The three acceptance runs on `0141c95d`: each exit 0, 21 passed, and the 60 hashes equal those of this plan's runs.
- **The phase gate on the final code.** `92a9694c` differs from `78fa7308` in documents only.

  | Run | Snapshot | Result |
  |-----|----------|--------|
  | `verify-full` | `92a9694c` | exit 0 in 2,746 s; 18,019 passed, 175 skipped; the second Vitest run 348 passed; 224 + 2 + 2 browser tests passed |
  | `test:acceptance:collisions` | `92a9694c` | exit 0, 21 passed |
  | `test:oolite-src`, pinned tree | `78fa7308` | exit 0, 1,620 passed |
  | soak | `78fa7308` | exit 1 in 2,773 s; 17 passed, 1 failed |

- **The soak's one failure is the known one.** The listener run reads `d28OutsideShape` 1: trader 101 dies at docking stage 7, as in 25-19. Both reading runs pass. Class 5 is 0 in each run, class 6 holds the two followers of each, and `landersHitPlanet` is empty (the listener's was read from the report, because its check comes after the failed one). The final hashes `07a5056e` and `e233cb53` are those of the soak before D-01a, so no ship of these two hours met the D-01a case; the unit and scenario tests and the 139 groups of the diagnosis cover it.

## Self-Check: PASSED

The created file `tests/app/session/event-router-wreck.test.ts` and the three moved todos exist; the four commits `166d6076`, `78841761`, `7d31ea47` and `81f540a8` are ancestors of HEAD; `/tmp/wegolite-29/{acceptance,collisions,traffic,soak}.log` exist and the Task 4 verify loop exits 0.
