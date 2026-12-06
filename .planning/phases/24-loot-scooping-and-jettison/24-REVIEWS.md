# Phase 24 — Cross-AI plan review, round 1 (plans at 0fef3545)

Reviewers: opus, fable, deepseek-v4.1-flash (answered); nemotron-3-ultra (answered off-format, claims checked and
rejected below); step-5-preview (still running when this was written; its unique findings go to round 2).
Raw reports: `.review-diagnostics/20261206-round1/out-*.md` (untracked).

The orchestrator checked the load-bearing claims against the source before triage (marked "verified").

## Actionable findings (incorporate each, or record a disposition in the plan)

### HIGH
1. **Alloy plates are scoopable cargo (1 t Alloys)** — opus, fable; verified (`ShipEntity.m:949-953` CARGO_ALLOY →
   alloys 1; `:8105` `[plate setCommodity:@"alloys" andAmount:1]`). Wegolite plates have no contents
   (`debris.ts` `spawnCargoPiece`), so a literal scoop port either inserts an empty-commodity pod (v6 refuses the next
   save, the sanitizer drops it) or skips plates with no FIDELITY row. Fix (fidelity default): plates spawn with
   `podCommodity "alloys"`, `podAmount 1` (debris goldens move once, measured cause, standing approval); scoop case
   "1 ton Alloys" at index 0 (24-07); salvage predicate matches a plate (24-14); the v6 validator accepts an alloys pod.
2. **COLLECT_TARGET is the separate collect half of `behaviour_intercept_target:`** — fable; verified
   (`ShipEntity.m:3827-3880`: lost-target exit, eta slow-down, `desired_range = 0.5 r`, `trackDestination:`, frustration).
   24-14 wires COLLECT_TARGET onto the INTERCEPT half. Fix: new `src/sim/npc/behaviours/collect.ts` porting 3827-3880
   line by line with hand-derived fixtures (slow-down boundary, desired range, target faster than max speed loses it,
   frustration exit), registered for COLLECT_TARGET; update truth, key link, T-24-27.
3. **24-04 breaks `tests/e2e/core-loop.spec.ts`** — fable. The probe's `economy.cargo` reads `profile.cargo`; after the
   launch load the in-flight snapshot loses the tonnage and `toEqual(arrival)` after Continue fails. Fix: decide the
   in-flight probe meaning in 24-04 (recommended: `economy.cargo`/`holdPods` publish the merged manifest; a new ordered
   `economy.pods`), add `probe-publisher.ts`, `tests/fixtures/probe-shape.json`, `core-loop.spec.ts` to the plan, and a
   remote browser gate (verify-full or those specs plus `save-load`/`autosave`) in its last task.
4. **Kill release counts the spawn cargo, not the current hold** — opus, fable, deepseek (24-06). `releaseDebris` loops
   `capsuleCount(victim)` from `victim.cargo` (`debris.ts:426-431`, `:1307`); Oolite iterates the current `cargo`
   (`ShipEntity.m:7814-7879`). Fix: loop over `currentHold(...)` (bounded by `MAX_ENTITY_CARGO`), keep each survivor's
   original index, release `hold[originalIndex]`; cases "dumped 3 of 5 rolls 2 draws", "survivor at index 3 releases
   hold[3]", "scooped pods are released".
5. **24-17 order check cannot see order** — opus, fable, deepseek. F5 page 2 merges per commodity. Fix: observe the
   ordered hold (probe `economy.pods`, or Shift+R / Shift+D lines after the reload), from a launch order that differs
   from sort order (a scooped pod at index 0, or a rotate before saving).

### MEDIUM
6. **`MAX_POD_AMOUNT` widened a task after 1,000-unit pods exist** — opus, fable, deepseek. The 24-01 hold sanitizer
   drops amounts above 255 on every step and hash. Fix: widen it in 24-01 Task 2 with the hold sanitizer (or bound by
   unit); add "a 1,000,000 g held pod survives a stepped tick" and a v6 round-trip case.
7. **F5 CSS is scoped to `#docked`** — opus, fable (`index.html:404-499`, `:976`). The flight mount renders unstyled
   and the text-only e2e passes. Fix: 24-02 re-scopes the F5 rules to the component root class with the docked
   computed styles unchanged; 24-09 asserts a few computed properties equal in both mounts.
8. **F5 page toggle while the overlay is open** — deepseek; verified (`actions.ts:428` `stationStatus` contexts
   exclude any flight-status context). Fix: add `stationStatus` to the new overlay context and handle it as the page
   toggle (or keep the overlay in "flight"), with a test.
9. **Blocker naming is nearest-first, ties by id** — opus, deepseek (`ship-field.ts:221-234`, Universe.m:5084-5099).
   Fix 24-03 truth and case: a nearer pod with the higher id is named.
10. **Goldens re-pinned one task after the change** — opus, fable: 24-06 Task 1 (pod contents fork; also
    `tick-parity`, `v5-hash`, `v5-cadence` not listed), 24-13 Task 1 (traders really dump), 24-14 Task 1 (NPC
    scooping). Fix: re-pin in the task that changes behaviour with the matching suites in its verify; list every golden
    file that moves; the soak clause runs before the 24-13 re-pin.
11. **Entity-cap refusal (24-10)** — opus, fable. The planned FIDELITY row says "Oolite adds the entity regardless";
    in fact `addEntity` fails at the cap while `dumpCargoItem` still removes the pod and broadcasts
    (`Universe.m:5004-5011`, `ShipEntity.m:10890-10899`, `:10987`). The eject path refuses at `DEBRIS_ENTITY_LIMIT`
    (0.95 × 256) not `MAX_ENTITIES`. Fix: correct the row, name the real threshold and pin its boundary, state whether
    the refusal is silent (or add a line with its own row), and note that an NPC pay-off at the cap does not count
    toward the demand (24-12/24-13).
12. **No thrust damping in the tractor** — opus, fable, deepseek (`ShipEntity.m:3797-3802`, `applyThrust` brakes only
    `if (thrust)`). Fix 24-07: port the three velocity terms of `behaviour_tractored` only; add a one-tick hand-computed
    velocity fixture.
13. **`cargoDumpTicks` saturation loses Oolite's `cargo_dump_time > last_shot_time`** — fable (`PlayerEntity.m:3086`;
    saturation at 100 s). Fix: an exact representation (for example a latch set by a dump and cleared by a shot and at
    launch, with the same-tick order cited) next to the spacing counter, or a FIDELITY row; and do not land a working
    dump in a commit where the player-flee-cargo guard still passes vacuously (merge 24-08 Tasks 1 and 2, or land the
    dump time and the CARGO branch with the dump).
14. **Dibs scans from the pod, and a second scan at capture** — fable (`ShipEntity.m:11223-11231` pod's scan at
    tractor start; `:11367-11374` scooper's scan at capture). Fix 24-15: port both loops with their origins (a pod-origin
    scan helper), case with a rival in the pod's scan but not the hauler's.
15. **Tests outside `files_modified`/verify** — opus, fable, deepseek: `tests/app/session-order.test.ts:187,1215,1236-1257`
    (routed event kinds; `cargoScooped` literals), `tests/sim/rng.test.ts:195-208` (purpose codes, 24-08),
    `tests/persistence/save.test.ts:327-360` (alias tolerance, 24-01), `tests/sim/world/step.test.ts:1061`
    (`cargoScooped` literal; make `holdFull` optional or update), every `snapshotForSave(` caller
    (`station-controller.test.ts:1353`, `save-controller.test.ts:334,349,1287`, `restore-drift.test.ts:70,99`,
    `save-v3.test.ts:131`). Fix: list and run them in the task that changes them.
16. **Docked fixture `cargo` option needed from 24-09 on** — fable (`tests/e2e/helpers/save-fixtures.ts:51-54`). Fix:
    add it in 24-09 Task 3 and adjust the 24-17 gate.
17. **NPC dumps get no eject reaction** — deepseek (`ShipEntity.m:10968-10969` applies to any dumper). Fix 24-10/24-12:
    apply the reaction to the NPC dumper's velocity too, or record a FIDELITY row.
18. **Aft-eject fallback in the wrong frame** — deepseek (`ShipEntity.m:10950-10953` uses `bbox.min.z` in Oolite's
    frame; `wegoliteShipBox`, `src/sim/dock/corridor.ts:506-514`). Fix 24-12: transform the fallback, pin a kind with no
    `aft_eject_position`.
19. **`DRAW_CALL_BUDGET` is 80 at HEAD, not 50** — deepseek; verified (`tests/e2e/helpers/budgets.ts:25`, D14). Fix
    24-16 text: 80; compare against the constant.
20. **Capacity property formula for grams** — deepseek (`cargo.ts:60-67`). Fix 24-04: state it with
    `podsFor(unit, q)` / `rule.safe` / `rule.podSize`.

### LOW
21. Internal damage `n_considered` uses capacity, not the hold length (`PlayerEntity.m:6099-6101`) — deepseek (24-04).
22. Ejected pod velocity = forward × flight speed + eject velocity; the dumper's drift is not added
    (`ShipEntity.m:10945-10946`) — opus, deepseek (24-08).
23. Empty hold before the torus refusal (`PlayerEntityControls.m:1467`); case "empty hold at torus speed: no line" —
    opus (24-10, 24-11).
24. 24-04 Task 1 verify runs `tests/guards` (npc-cargo tripwire live until 24-06) — opus.
25. CHANGELOG entries and FIDELITY rows in the same task commit as the change they record — fable (24-01, 24-03,
    24-05, 24-07, 24-09, 24-11, 24-13, 24-14, 24-16).
26. 24-01 changes persistence and `src/app/`: add a remote browser gate (`save-load`, `autosave`, `core-loop` specs or
    verify-full) — fable.
27. 24-01: the A-01 reason "already reset at dock and launch" is false; fix it and the `PlayerCombatState` header
    comment ("Neither saved nor snapshotted") — opus, fable, deepseek.

## Owner decision during the review
- **D-02a (2026-12-06):** no blocking owner checkpoint on the v6 field list. Remove 24-01 Task 1's
  `checkpoint:decision`, set the plan `autonomous: true`, and record the field list as settled by this review.

## Consensus votes
- Q1 (hold in `PlayerCombatState.hold`): agree — opus, fable, deepseek. Adopt, with finding 27.
- Q2 (compiled `aft_eject_position`): agree — opus, fable, deepseek. Adopt, with finding 18.
- Q3 (refuse at the cap, keep the pod): agree — opus, fable, deepseek. Adopt, with finding 11.
- Q4 (owner checkpoint on v6): opus and deepseek agree, fable disagrees; superseded by owner decision D-02a.

## Rejected
- nemotron: "CLASS_CARGO never blocks the witch jump" (the jump loop is class-free; mass lock is what skips cargo),
  "kg/g safe missing" (`holdPods` and 24-04 implement it), "rotateCargo only moves the first pod" (24-10 ports the
  sorting pass; hand-checked on [food, food, gold, food, gems] → [gold, gems, food, food, food]).
