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

---

# Round 2 — the replan diff (plans at f50456d7)

Reviewers: fable, opus, deepseek, step-5-preview, nemotron (all answered). Raw reports:
`.review-diagnostics/20261206-round2/out-*.md`. Verdicts: fable BLOCKING (1 HIGH), opus NON-BLOCKING (0 HIGH),
deepseek BLOCKING (1 HIGH, rejected below), step BLOCKING (1 HIGH), nemotron BLOCKING (1 HIGH). The orchestrator
checked the load-bearing claims ("verified").

## Actionable findings

### HIGH
- **R2-1 Pod speed and commodity are not readable by the collect steering or the salvage predicate** — fable (HIGH),
  opus, deepseek; verified (`SteerContext` holds only the view, `dispatch.ts:123`; `BodyView.speed` is `entity.speed`,
  and `spawnCargoPiece` sets `speed: 0` with the motion in `velocity`). Oolite's `[target speed]` is the velocity
  magnitude (`Entity.m:713-716`; `ShipEntity.m:3836-3856`; `oolite-priorityai.js:2374`). Fix: in 24-14 Task 2 add a
  `BodyView` member for the velocity magnitude (with `view.ts`, `view-impl.ts`, `view.test.ts`), build fixtures with a
  drifting pod, read it in the 24-15 salvage predicates; move the `CARGO_NOT_CARGO` (commodity) exit and its fixture to
  24-15 Task 1, where the commodity reaches `BodyView`; 24-14 keeps the "gone" and "not CLASS_CARGO" exits; rewrite
  A-11/A-12 as facts; add a fixture for flight speed at or below the target speed (`ShipEntity.m:3837`).
- **R2-2 Do not post CARGO_DUMPED, CARGO_SCOOPED, HOLD_FULL** — step (HIGH), opus, fable; verified (legacy
  `[shipAI message:]`, `ShipEntity.m:11346-11348`; not in the closed `AI_EVENT_NAMES`, pinned by
  `priority-params.test.ts`; no priority-AI handler; precedent `target.ts:181-183` TARGET_LOST, `intercept.ts:14-15`,
  `track.ts:99-106`). Fix: do not post them; say so in the `eject.ts` and `scoop.ts` headers; 24-10 truth names
  `cargoDumpedNearby` only; 24-14 drops the HOLD_FULL post (keep "the hold is full after the capture"); reword A-09.

### MEDIUM
- **R2-3 F5 CSS re-scope cannot keep the docked computed styles** — opus (`#docked dl` index.html:269 and
  `#docked .station-equipment` :404 beat class-only selectors). Fix 24-02: keep the generic docked rules from matching
  inside `.status-panel` (`:not(...)` or `:where(#docked)`), name the rules, drop "raise it with a compound class".
- **R2-4 probe-shape fixture has six economy blocks** — opus (`tests/fixtures/probe-shape.json` docked, paused,
  chart, inFlight, testHookDocked, testHookManualDocked). Fix 24-04: `pods` in all six (gate EXPECT==6), add
  `tests/e2e/probe-shape.spec.ts` to its remote browser gate; 24-18 `spawnTestPods` appears in two hook blocks.
- **R2-5 Dibs helper** — opus, fable, deepseek; verified (only `noteLostTargetAndGoIdle`, `target.ts:185`, which
  idles; Oolite's `noteLostTarget`, `ShipEntity.m:8774-8797`, does not). Fix 24-15: a world-level
  `noteLostTarget(world, entity)` (clear the target, post `shipTargetLost` as `kill.ts:131-146` does, behaviour and
  frustration unchanged); gate `noteLostTarget\(` and `noteLostTargetAndGoIdle` EXPECT==0 in `scoop.ts`; update the
  `shipTargetLost` producer list in `tests/oracles/ai/fixtures/manifest.json` in the same commit (D-18 guard); a case
  that the rival's behaviour is unchanged.
- **R2-6 Release count vs contents** — fable; verified (`podContentsOf` returns `[]` with no goods/market,
  `debris.ts:1264-1272`). Fix 24-06: count = `holdScooped.length + max(0, cargo - holdDumped)` (bounded) drives the
  survival loop and `cargoSpace`; contents per index, anonymous when the content cannot draw them; case "content
  without goods: same survival draws and pod count as before"; one signature for `currentHold`/`npcHoldDump` and a
  commit/rollback contract for the cap refusal (deepseek, step).
- **R2-7 Dropping `InternalDamageFacts.pods`** — fable; verified (`sim.ts:392-399` builds `playerHold.held` from
  `hold.pods.length`). Fix 24-04: `playerHold.held = combat.hold.length`; add `src/sim/sim.ts` and the test files that
  build the facts (`tests/helpers/ai-world.ts`, `view.test.ts`, `ledger.test.ts`, `internal-damage.property.test.ts`,
  `internal-damage-cadence.test.ts`, `sim-driver.test.ts`, `tick-parity.test.ts`); case "after launching with 3 t of
  Food a pirate sees used 3"; keep Task 1's commit consistent (pass `combat.hold` as the facts' pods, or merge).
- **R2-8 The `stationStatus … flightStatus` gate breaks under Prettier** — deepseek, fable, step. Fix 24-09:
  `rg -U -c 'stationStatus: contexts\([^)]*"flightStatus"'` or a binding test; gate the pause/chart/view-key contexts too.
- **R2-9 Blockage early returns** — step; verified (`ship-field.ts:147,166` return before any loop when `masses` is
  undefined/empty). Fix 24-03: both early returns consider debris; case `createShipField(world, undefined, debris)`.
- **R2-10 Pinned lists and unlisted test files** — deepseek, step, opus: `tests/helpers/v5-fields.ts:78-82` (podAmount
  255/256, verified; drives sanitize, snapshot-codec, spawn-refusal) in 24-01; `tests/content/ships-static-hulls.test.ts`
  (24-03); `tests/sim/world/control.test.ts` (`keyof ShipControl`, 24-13); `response.test.ts` (24-07);
  `chord-keys`, `station-actions`, `hud-model` tests (24-09); `view.test.ts` (24-16); `autosave.ts` and
  `autosave.test.ts` in the SaveV5 rename (24-01).
- **R2-11 The draw-call re-measure repeats HEAD's measurement** — step. Fix 24-17: measure with pods placed in view
  (the `spawnTestPods` hook moves to 24-17 or earlier), correct the `anarchy.spec.ts` header and `24-RESEARCH.md:417`
  to 80 (D14).
- **R2-12 Stop-and-report branches** — nemotron. 24-17 Task 3 / 24-18 Task 3 express the tripwire stop as a verify
  failure and `&&`-chain the gate runs. Fix: run and record each gate separately; the tripwire firing ends the plan
  with a report, not a retry.

### LOW
- R2-13 Collect port reads `rangeToDestination` before the destination moves (3839-3842 before 3862-3864); moving pod
  in the frustration fixture — opus.
- R2-14 How to place the "rival in the pod's scan only" fixture (far side of the pod along the hauler–pod axis,
  between R − |pod − hauler| and R; z-window) — opus.
- R2-15 24-18 presses Shift+D with F5 open, where jettison is not bound (faithful): close F5 first — opus.
- R2-16 `shipScoopedOther` must deliver the commodity after the pod is removed (deliver before removal as `kill.ts`
  does, or carry it in the event) — fable.
- R2-17 A refused scheduled NPC dump still consumes its slot (`OOJSShip.m:2185-2187`) — fable.
- R2-18 Typecheck and lint in the last verify of 24-06 and 24-12 (and Task 2 of each) — fable.
- R2-19 24-04 must_have still states the kg formula for g; 24-08 bounding-box push-out has no box (drop with reason or
  pass `wegoliteShipBox`); 24-11 names the app-layer source of `holdEmpty`; FIDELITY ids from the highest at commit
  time in 24-08/24-10/24-11; 24-10 gates on `eject.ts` marked "after 24-08" — deepseek, step, nemotron.
- R2-20 24-07 at 150k: split Task 1 at the sim/app seam, or tell the executor to hand back at the task boundary — fable.

## Rejected
- deepseek "cargo eject speed is 20": the ternary gives 20 only for a crewed player jetto; the source comment says
  "cargo is ejected at higher speed from any ship" (ShipEntity.m:10918-10920, verified). 100 stands.
- nemotron: split seven plans (already dispositioned), the 24-14 no-caller gap and the large 24-15 commit (required by
  the tripwire rule), 24-01 verify order (no defect).

---

# Round 3 — the round-2 replan diff (plans at c38dc0a8), opencode reviewers

Reviewers so far: deepseek (BLOCKING, 3 HIGH), step-5 (NON-BLOCKING), nemotron (NON-BLOCKING). fable and opus are
paused for the Claude pace and review the next replan instead. Raw reports: `.review-diagnostics/20261206-round3/`.

## Actionable findings

### HIGH
- **R3-1 F5 in flight never reaches the overlay controller** — deepseek; verified. In flight `stationStatus` is
  queued as a station action (`keyboard.ts:285-288`) and `frame-loop.ts:209-212` discards station actions unless
  docked; only the chart has its own flight queue (`keyboard.ts:273`). In the overlay's own context the key takes the
  synchronous `onStationScreen` sink (`keyboard.ts:259`, installed in `start-session.ts`). 24-09 lists neither
  `keyboard.ts` nor `start-session.ts`, and its unit gates pass on the queue push alone. Fix 24-09: a dedicated route
  (queue or sink) for `stationStatus` in "flight" and "flightStatus" that the overlay controller consumes (open, page
  toggle), with a test that the controller receives the action and the browser spec opens the overlay with F5.
- **R3-2 `ejectPod` has no pod model, masses or content** — deepseek, step; verified (`spawnCargoPiece`,
  `debris.ts:880`, and `debrisAdmitted`, `:476`, are module-private; `spawnCargoPiece` returns void and needs a
  `DebrisModel`). Fix 24-08 (and 24-12 `dumpOneNpcPod`, 24-17 `spawnTestPods`): add `src/sim/world/debris.ts` to the
  plans, export a typed spawn helper that returns the spawned entity (or use `spawnEntity`), name the admission
  pre-check, thread the pod model/mass and the content from `stepSim`/`stepWorld` to the eject and NPC dump paths.
- **R3-3 Internal damage runs through `src/sim/combat/ledger.ts`** — deepseek, step (`applyLedger` →
  `internalDamageWork`, `ledger.ts:241,318-329`). 24-04 lists neither the file nor `ledger.test.ts` in Task 1, so the
  Task 1 commit leaves the `FACTS_WITH_PODS` case red (or cargo damage silently stops after Task 2). Fix: add
  `ledger.ts` and `ledger.test.ts` to Task 1 with its verify; `applyLedger` takes the pods from `combat.hold` and splices
  the destroyed pod there.

### MEDIUM
- **R3-4 Content threading for the NPC hold** — deepseek, step. `currentHold(world, entity, content)` takes
  `DebrisContent`, but `holdComposition` has only `AiSystemFacts`, and `dumpOneNpcPod`/`scheduleNpcDump`/`dumpCargo`
  have no content. `currentHold`'s `null` entries cannot reach `spawnCargoPiece` (`contents?: PodContents`, guarded by
  `=== undefined`), and `drawPodContents` can return fewer entries than requested. Fix: type the parameter
  `Pick<DebrisContent, "goods" | "market">`, thread it into the NPC dump path (or defer the first dump to
  `stepNpcDumps`, which has it), map `null` → `undefined`, pad per index.
- **R3-5 The 24-02 CSS scope misses the subnav buttons** — step, deepseek, nemotron. `#docked button`
  (index.html:503-513) and the grouped `#docked .station-subnav button` rules (973-1027, grouped with `#chart` and
  `#save-load` selectors) style the F5 page buttons. Fix: name them, split the groups, put `:not(.status-panel *)` on
  the subject selector (e.g. `#docked h2:not(.status-panel *)`), gate each rule, add a subnav button to both
  computed-style sets (24-02, 24-09).
- **R3-6 `ACTION_CONTEXTS.chart` exact pin** — deepseek (`tests/input/bindings.test.ts:516-522`). 24-09 Task 2 must
  update that assertion in the same commit.
- **R3-7 Capture dibs order** — step. Oolite sets STATUS_IN_HOLD (`ShipEntity.m:11344`) before the capture dibs loop
  (`:11366-11374`), so `shipTargetLost` goes out with a nil argument. Fix: 24-14 Task 1 states the order (remove the pod,
  then the capture dibs loop) so 24-15's "`a` only while it names a live entity" gives nil.
- **R3-8 `AiEvent.commodity` validation** — step, nemotron. Validate with the existing commodity-key rule
  (`isLegalCommodityKey`, `MAX_COMMODITY_KEY_LENGTH`, `COMMODITY_KEY_PATTERN`), copy it in `postAiEvent`, and gate both.

### LOW
- R3-9 24-04: `playerHold.held = combat?.hold.length ?? 0` (combat is a separate parameter) — deepseek.
- R3-10 24-17: gate the second stale "50" phrase in `anarchy.spec.ts:19-20` — deepseek; 24-RESEARCH.md:410 still
  carries the refuted speed assumption — step.
- R3-11 24-14 ledger row says "Task 2" for the collect port, now Task 3 — deepseek.
- R3-12 24-18 Task 3: assert each exit code separately and echo them, not a concatenated string — step, nemotron.
- R3-13 24-15 Task 1 must stay one commit (the new `BodyView.commodity` read and the tripwire deletion) — nemotron.

---

# Round 4 — the round-2 and round-3 replans (plans at 0e72d016)

Reviewers: fable (NON-BLOCKING, 6 MEDIUM, 4 LOW), opus (NON-BLOCKING, 4 MEDIUM, 3 LOW), step-5 (NON-BLOCKING, 3 LOW),
deepseek (BLOCKING, 2 HIGH), nemotron (BLOCKING; its two HIGHs rejected below). Raw reports and the opencode triage:
`.review-diagnostics/20261206-round4/`.

## Actionable findings

### HIGH
- **R4-1 `economy.pods` breaks the core-loop docked comparison** — deepseek; verified (`core-loop.spec.ts:330` reads
  the arrival in flight, `:383` compares after Continue docked; `pods` is empty when docked). Fix 24-04: keep `pods`
  out of the docked equality; assert the in-flight pods separately (a second in-flight read).
- **R4-2 `#flight-status` has no overlay CSS and the F5 nodes inherit their type from `#docked`** — deepseek (HIGH),
  opus, fable (`index.html:152-161` `#docked` colour and font; `#chart` overlay rule `:1091-1102`). Fix: 24-02 puts
  `color: #33ff66; font: 18px/1.7 monospace` on `.status-panel` (docked computed styles unchanged; add `line-height`
  to the readings); 24-09 Task 1 styles `#flight-status` like `#chart` (position, inset, z-index, background, padding)
  and Task 3 asserts the container's position/z-index/background and compares `line-height` too.

### MEDIUM
- **R4-3 The economy probe goes stale in flight** — opus (`syncEconomyProbe` runs only from `commitProfile` and fixed
  points; 24-04 removes the in-flight `cargoDestroyed` commit). Fix 24-04: refresh the probe on every hold change
  (per-frame in flight, or from the router on `podEjected`, `cargoRotated`, the scoop event and `cargoDestroyed`); a
  test that after a jettison the probe's `pods` is one shorter.
- **R4-4 `ejectPod` has no view for the `cargoDumpedNearby` scan** — opus. Type the dumper (player variant with its
  `FlightState`, or an NPC id); pass a `WorldView` (the player path builds it from `player` and `layout`; NPC paths
  pass the step's lazy view); scan with `view.scanner(dumperId, true)` (ignore unpowered, ShipEntity.m:10896); skip the
  player id and recipients with `ai === null` (as `broadcastComms`, comms.ts:147-151); a case with 32+ pods nearer than
  the pirate. (24-08, 24-10, 24-12, 24-13.)
- **R4-5 The dibs loops need a view in `scoopIn`** — opus. Name the signature (`scoopIn(world, view, pod, haulerId)`
  or a lazy getter), add `src/sim/combat/collide.ts` and `src/sim/world/step.ts` to 24-15. (24-07, 24-14, 24-15.)
- **R4-6 The flight mount has no subnav page buttons** — fable (`createStationNav` fills the first
  `[data-station-subnav="status"]` only, `station-nav.ts:41,63-110`, `start-session.ts:809`). Build the page buttons in
  `createStatusPanel` (its `setPage` sets `aria-pressed`), keep the docked click wiring in `station-nav.ts`, list both
  files, gate that both mounts hold the same buttons, state whether they are clickable in flight.
- **R4-7 No data path for the NPC eject point and scoop position** — fable. The per-kind table is `NpcFlightStats`
  (`stats.ts:38-58`, `flightTableFrom` 478), not "NpcStats"; `scoopPosition` is never consumed by the sim. Add
  `aftEjectPosition?` and `scoopPosition?` to the flight record/table (and `tests/helpers/npc-flight.ts`); pass the
  flight facts to the dump functions; add `src/sim/npc/stats.ts` to 24-14.
- **R4-8 `tests/guards/dead-mode-gates.test.ts` pins** — fable (`probe-publisher.ts: 4` negative mode comparisons;
  new `flight-status-controller.ts`). Re-pin in 24-09 Task 1 and 24-17 Task 3 with their comments; run `tests/guards`
  in 24-09 Tasks 1-2.
- **R4-9 Hook cases belong in `tests/app/session/probe-publisher.test.ts`** — fable (24-17 Task 3).
- **R4-10 Scooping the locked pod prints "Target lost."** — fable (Oolite `suppressTargetLost`, ShipEntity.m:11377,
  PlayerEntity.m:3704-3716, 10771-10774; Wegolite `ident.ts:271-275`, `event-router.ts:623-626`). Fix 24-07: clear the
  ident target silently when it is the scooped pod, with a test; 24-15 states the player-as-rival dibs case.
- **R4-11 README Controls rows in 24-11 Task 1** — fable (`tests/contract/readme.test.ts:96-99`).
- **R4-12 Clear the flight-status queue in `clearAll`, `setPaused(true)`, and `hasQueuedEdges`; reset the overlay on
  `dispose` and save restore; queued-edge-flush case "F5 then F6 in flight"** — deepseek, opus, fable, step, nemotron.
- **R4-13 `tests/helpers/ai-facts.ts` and a fractional `hasScoop` kind** (24-16) — deepseek.
- **R4-14 Typing follow-through** — nemotron, deepseek: 24-10 `stepPlayerJettison` passes `mass`; 24-14 Task 2 lists
  every BodyView builder file and the inline `toEqual` literals (`view.test.ts:322,361`).

### LOW
- R4-15 24-09 Task 1 ships an overlay that cannot be closed or paused: move `pause`/`flightStatusBack` (and README row)
  into Task 1, or the CHANGELOG line to Task 2; state the `advanceTicks` branch with the overlay open — opus, fable.
- R4-16 24-01 phase table stale (waves, `spawnTestPods` row) — opus; MAX_POD_AMOUNT readers incl. `entity.ts`,
  `world.ts:820-824` — step.
- R4-17 24-02: retire `#docked .station-equipment` (no F3 equipment list exists) and drop its gate; correct the template
  element list (one h2, one h3, one dl, two ul, the subnav) — step, fable.
- R4-18 24-08: clamp the eject velocity with `clampDebrisVelocity`, name the orientation, jettison in flight only — fable.
- R4-19 24-12: a second schedule adds to the pending count; NPC dumps keep the 0.5 s spacing — fable; the import cycle
  debris → npc-hold → eject → debris — deepseek; gate the null → undefined mapping — nemotron.
- R4-20 24-17: the `DRAW_CALL_BUDGET. \(50, kept` gate — use a fixed string — nemotron.

## Rejected
- nemotron "applyLedger crashes when combat is undefined": the internal-damage branch already reads `combat.energy`
  (ledger.ts:316), so `combat` is narrowed there.
- nemotron "24-18 verify stops on the first failure": the gates run with `;` and the statuses are checked at the end.

---

# Round 5 — the round-4 replan (plans at ad9dae29)

Reviewers: fable (BLOCKING, 1 HIGH, 4 MEDIUM, 4 LOW), opus (BLOCKING, 1 HIGH, 2 MEDIUM, 4 LOW), step-5 (BLOCKING,
2 HIGH), deepseek (NON-BLOCKING, 6 MEDIUM, 2 LOW), nemotron (BLOCKING; its HIGHs reduced or rejected below). Raw
reports and the opencode triage: `.review-diagnostics/20261207-round5/`.

## Actionable findings

### HIGH
- **R5-1 `rotateCargo` KeyR clashes with `ident` KeyR** — step (verified: actions.ts:226 `ident: ["KeyR"]`, flight;
  `createBindingMap` drops the later action, bindings.ts:65-87, `isExemptPair` is Escape-only, 102-110;
  `tests/input/bindings.test.ts:208-224` fails). Oolite: R idents, Shift+R rotates. Fix 24-11 Task 1: a Shift-required
  action may share its code with a non-Shift action in an overlapping context (exemption in `isExemptPair` /
  `createBindingMap` and the clash test, resolved by the chord in `keyboard.ts`); list `tests/input/bindings.test.ts`
  and `src/input/bindings.ts`; cases: R alone idents, Shift+R rotates, both bindings survive `createBindingMap`. Check
  that KeyD has no other flight owner.
- **R5-2 The dump latch never clears on a shot** — step (verified: the only `lastShotTicks = 0` is `applyShot`,
  `src/sim/combat/weapons.ts:79`, not in 24-08's files). Fix 24-08 Task 1: clear `cargoDumpedSinceShot` in `applyShot`,
  add `weapons.ts`, and a case that a shot after a dump drops the latch.
- **R5-3 `suppressTargetLost` is not Oolite's behaviour** — fable (verified: `-[ShipEntity primaryTarget]`,
  ShipEntity.m:8718-8733, already returns nil for an invalid target, so the block at PlayerEntity.m:3704-3716 that
  reads the flag cannot run; a vanished target is silent; the flag would swallow the next out-of-range "Target lost.").
  Fix 24-07 Task 3: drop the field (and its sanitize/hash/pristine work); on a player capture, clear `combat.identTarget`
  silently when it is the scooped pod, right after `stepWorld` returns and before `resolveShots` (the hold insertion
  point; opus R5-7), with a `stepSim`-level case "scoop the locked pod: no `identLost`" and a case "a target leaving
  scanner range after a scoop still prints". Update 24-15 Task 3's wording that relied on the flag.
- **R5-4 The flight mount duplicates every F5 node in the DOM** — opus (Playwright strict mode in `station.spec.ts`
  291-745 and `station-tabs.spec.ts:584`; no 24-09 verify runs them). Fix 24-09: build the flight panel on open and
  remove it on close (only one F5 instance while docked), or scope those selectors to `#docked` in Task 1; either way
  add both specs to Task 1 and Task 3 browser verify, and reach the flight mount through `#flight-status`.

### MEDIUM
- **R5-5 `playerDibs` and `restoreWorld`** — deepseek, opus, fable, nemotron. Add `src/sim/world/snapshot.ts`
  (`restoreWorld` literal, 1973-2031) to 24-15 Task 3 and the frontmatter; gates `playerDibs: []` in snapshot.ts == 1 and
  `playerDibs` in `serialize.ts` == 0; a "not in snapshot or hash" case.
- **R5-6 `aftEjectPosition?` under `exactOptionalPropertyTypes`** — opus (zod 4 `.optional()` infers `| undefined`;
  `traffic.ts:377` passes the inferred rows). Type the field `?: readonly [number, number, number] | undefined` (and
  `scoopPosition` in 24-14), or name the schema form; state whether `traffic.ts` changes.
- **R5-7 Same-tick order of the capture and the ident update** — opus, deepseek (covered by R5-3's fix).
- **R5-8 `#flight-status` needs `#station-screen`'s padding and `overflow-y: auto` (`index.html:245-251`)** — fable,
  opus; assert the padding or the first row's left offset in the spec.
- **R5-9 The 32-pod scan case can pass with the wrong call** — fable (`scanner` walks z-sorted, view-impl.ts:856-890).
  Place the pods so `scanner(id, false)` lacks the pirate and `scanner(id, true)` holds it, and assert both (24-10).
- **R5-10 24-09 size** — fable, deepseek, step, nemotron. Split Task 1 at its seam: (a) the input route (keyboard queue,
  frame drain, flush, fakes and pins; no UI), (b) the mount, controller, CSS, `advanceTicks` and guard pin; make the
  hand-back after Task 1 unconditional. Name where the flight mount is created and its `dispose` (fable LOW).
- **R5-11 Import-cycle guard drops type-only imports** — step (50 type cycles today, 0 runtime). State it (24-12).
- **R5-12 Probe refresh** — deepseek, opus, fable, nemotron: the in-flight test is written positively (`probe-publisher.ts`
  stays pinned at 4; 24-17 re-pins to 5), and an unpublished economy (`probe-publisher.ts:133-135`) counts as no
  difference (24-04).

### LOW
- R5-13 24-02: the `.status-panel` gate uses `[[:space:]]` (mawk has no `\s`) and also checks `color: #33ff66`.
- R5-14 24-09: the F5-then-F6 bullet states two outcomes; `frame-loop.ts` (pinned 0) in `read_first`.
- R5-15 24-12: `MAX_NPC_DUMP_CALLS` 64 is Oolite's per-call bound; say what bounds the queue.
- R5-16 Stale names: `createPlayerCombatState` (24-07), "NpcStats" (24-14:124, 24-16:115 → `AiShipKind.hasScoop`).
- R5-17 24-11: the `podEjected` fixture literal in `tests/sim/world/step.test.ts:1066`.
- R5-18 24-15 Task 2: list the `scoopIn` test callers (scoop, tractor, npc-scoop tests).

## Rejected
- nemotron "24-09 dispose/restore resets missing": the plan adds them in Task 2 with their gates.
- nemotron "`EjectDumper` needs an id on the player variant": the player id is `PLAYER_ID`, a constant.

---

# Round 6 — the round-5 replan (plans at 3007b39b)

Reviewers: fable (NON-BLOCKING, 3 MEDIUM, 5 LOW), opus (NON-BLOCKING, 4 MEDIUM, 3 LOW), deepseek (BLOCKING on one HIGH,
which fable and opus rate MEDIUM; 3 MEDIUM, 3 LOW), nemotron (18 table rows; its HIGHs rejected below), step-5 (stalled
over two hours, stopped; no report). Raw reports: `.review-diagnostics/20261207-round6/`.

## Actionable findings

### HIGH (deepseek; MEDIUM for fable and opus) — verified
- **R6-1 The same-tick dump rule reads `lastShotTicks === 0`, which is 1 by then** — `stepPlayerCombat` calls
  `applyShot` (step.ts:255, weapons.ts:79) and then `advanceLastShotClock` unconditionally (step.ts:279) before
  `stepPlayerJettison` runs, so a shot-and-dump tick sets the latch (CARGO next tick), unlike Oolite's equal-times
  `cargo_dump_time > last_shot_time`. Fix 24-08 Task 1: decide "fired this tick" from the combat step's own result
  (a player shot in `stepped.shots`, sim.ts:166, or a `firedThisTick` in the result) passed to `stepPlayerJettison`;
  the case runs through `stepSim` (fire and Shift+D on one tick); add step.ts:232-280 to `read_first`.

### MEDIUM
- **R6-2 The silent clear needs the captured pod's id** — opus, fable. `cargoScooped` carries no pod id and the pod is
  gone when `stepWorld` returns. Fix 24-07 Task 1: the player's capture record that `stepWorld` hands to `stepSim`
  carries `pod: EntityId` (or `cargoScooped` gains it, with the fixture literals in `session-order.test.ts` ~1215-1257
  and `step.test.ts:1061` updated in Task 1); Task 3 compares against it.
- **R6-3 Gate `rg -c "createFlightStatus" start-session.ts` EXPECT==1 cannot pass (import + call)** — fable, opus,
  deepseek. Use EXPECT==2 or match the call only.
- **R6-4 DOM cases in a Node-only Vitest suite; click delegation has no route to the container** — fable, deepseek, opus
  (`vitest.config.ts` `environment: "node"`, no jsdom; `chart-controller.test.ts:8-11`). The controller test uses a
  recording mount double; "one panel / none docked / none after close" and the click/focus/abort cases live in
  `tests/e2e/flight-status.spec.ts`; `createFlightStatus(root, { signal, onPage })` owns the delegation (move the gate
  to `src/ui/flight-status.ts`).
- **R6-5 F5 over the in-flight chart is dead** — opus (Oolite: F5 on any GUI screen opens status,
  PlayerEntityControls.m:1623, 3903-3913; Wegolite `stationStatus` in "chart" takes the sink, keyboard.ts:259-275,
  `navigateByKey` returns unless docked). Fix 24-09 Task 3: in flight, `stationStatus` from the chart closes the chart
  and opens the overlay on page 1, with a case.
- **R6-6 The 24-09 split reintroduced R4-15** — deepseek: Tasks 1-2 ship an overlay that cannot be closed or paused.
  Either make the overlay unreachable until Task 3 (the route lands but `stationStatus` stays unbound in "flight") or
  bring `flightStatusBack`/`pause` into Task 1.

### LOW
- R6-7 24-08 gate `cargoDumpedSinceShot` in weapons.ts: count the assignment `cargoDumpedSinceShot = false` (doc comment).
- R6-8 24-09: the same-frame F5-then-F6 edge is dropped by `setContext("chart")` clearing the queue (chart-controller.ts:135),
  not refused; assert the end state and an empty drain.
- R6-9 24-09: `tests/e2e/station.spec.ts:852-873` ("station F-keys are inert in flight") presses F5; take F5 out or
  assert the overlay and close it; list the spec in Task 3.
- R6-10 24-07/24-15: record the known HEAD divergence (Wegolite prints "Target lost." for a destroyed or vanished lock;
  Oolite only for out-of-range, PlayerEntity.m:2836-2839) as a pending todo with the evidence, not a Phase 24 change.
- R6-11 24-15: the "player outside the scooper's scan" case needs a margin (non-zero `scoopPosition` or approach from
  the player's side) and asserts its preconditions.
- R6-12 Stale 24-09 task numbers in disposition tables and in 24-18's cross-reference to the fixture `cargo` option;
  the fixture `cargo` option for in-flight fixtures (deepseek).

## Rejected
- nemotron "24-15 double-processing of the player's lock": `noteLostTarget` on the player prints nothing and the
  `playerDibs` drop is idempotent (clearing an already-cleared lock).
- nemotron "24-15 rival-scan fails_when missing the pod-scan condition", and its spec-name findings
  (`flight-overlay.spec.ts`, `flight-panel.spec.ts`): the plans name `flight-status.spec.ts`; the scans follow
  ShipEntity.m:11211-11233 and 11364-11375 as round 5 verified.

---

# Round 7 — the round-6 replan, narrow (plans at 20ec6da6)

Reviewers: fable (NON-BLOCKING, 2 MEDIUM, 4 LOW), opus (NON-BLOCKING, 1 MEDIUM, 5 LOW), step-5 (NON-BLOCKING,
3 MEDIUM, 2 LOW), deepseek (BLOCKING on one HIGH that fable and opus rate MEDIUM; 3 LOW), nemotron (429 twice, no
report). All twelve R6 fixes verified correct. Raw reports: `.review-diagnostics/20261207-round7/`.

## Actionable findings

### HIGH (deepseek; MEDIUM for fable and opus) — verified
- **R7-1 Two captures on one tick overfill the hold** — the insert is deferred to `stepSim`, and the capture-time
  check in `stepDebris` reads `playerHold.held` from the facts built before `stepWorld` (sim.ts:175, 393-399); Oolite
  inserts at once (ShipEntity.m:11343) so its next `scoopUpProcess` sees the grown count (11258-11261). Fix 24-07
  Task 1: the capture and the mid-pull release compare `playerHold.held + captures.length` with the capacity; Task 2:
  at capacity - 1, two pods at the capture distance on one tick: the first is captured (`holdFull: true`), the second
  returns to flight and stays a world entity, `combat.hold.length` equals the capacity.

### MEDIUM
- **R7-2 24-09 Task 3 turns `station-controller.test.ts:452-465` red** — fable ("in flight no key acts on the open
  chart", `calls` toEqual []). Extend `read_first` to 353-470; rewrite the case: F5 records exactly
  `["openFlightStatusFromChart"]`, the other keys nothing.
- **R7-3 24-09 page state for `refreshFlightStatus`** — step: `buildStatusModel` needs the page
  (station-model.ts:645-653); state that the controller holds the page `setFlightStatusPage` sets and refresh uses it.
- **R7-4 24-09 browser spec boot and timeout** — step: name the boot helper and a per-test timeout as the other
  launching specs do (`flight.spec.ts:34`, `station.spec.ts:846`).
- **R7-5 24-09 CDP listener case** — step: name the steps (`newCDPSession`, `DOM.getDocument`, `querySelector`,
  `resolveNode`, `DOMDebugger.getEventListeners`, detach), or replace it with a behaviour check (a click after dispose
  changes nothing).

### LOW
- R7-6 24-08: the same-tick case's fleeing half needs a red alert (or yellow below full energy) and MAYBE, or drop it;
  gate `firedThisTick` on the derivation (`shots.length > 0`) not the name — fable, opus, step.
- R7-7 24-09: `openFlightStatusFromChart` checks its refusals before closing the chart (paused: chart stays open) — opus.
- R7-8 24-09: the browser "F6 then F5" waits for `#chart` visible before F5; pin or resolve the same-frame F6-then-F5
  edge — opus, fable.
- R7-9 24-09: the mousedown focus case uses a real pointer press — opus.
- R7-10 24-09: CHANGELOG line in Task 2 (the overlay is visible there); correct Task 1's sentence — opus.
- R7-11 24-09: `@ts-expect-error` on an `InFlightSaveOptions` literal with `cargo`, or drop the clause — fable.
- R7-12 24-15: the R6-11 lock is seeded (`identTarget`), not acquired (IDENT_ACQUIRE_RANGE = R - 100); cite the
  converted `[0, -5.1, -22.724]` or a hand-built point on the forward axis — fable, deepseek.
- R7-13 24-09: the dead-mode guard note (dead-mode-gates.test.ts:87-89) and the station.spec.ts:844 title — deepseek.
- R7-14 24-09: the Node controller test names its content seeds (labels, catalogue) — step.

---

# Round 8 — the round-7 replan, narrow (plans at 01abc64f) — NON-BLOCKING

Reviewers: fable (NON-BLOCKING, 4 LOW), opus (NON-BLOCKING, 1 MEDIUM, 6 LOW), step-5 (NON-BLOCKING, 1 MEDIUM, 3 LOW),
deepseek (NON-BLOCKING, 3 MEDIUM, 2 LOW), nemotron (429, no report). All fourteen R7 fixes verified correct by every
reviewer. No HIGH: the review loop ends here and the phase goes to execution (owner's standing authorisation,
2026-12-06). Raw reports: `.review-diagnostics/20261207-round8/`.

## Execution notes (binding on the executors of the named plans; no replan)

The plans are not edited again for these; each executor applies the note in the task named and records it in its
SUMMARY as a review-note deviation.

- **24-07 Task 2 (R8-1, opus MEDIUM, fidelity):** a pod refused at capture because the hold is full returns to flight
  as plan text says (behaviour idle, target cleared, a collider again; A-07 cannot express Oolite's "IN_FLIGHT but
  still TRACTORED"). Oolite keeps it tractored (ShipEntity.m:3736-3740, 11258-11261, 3765), so it follows the hauler
  and is scooped once room frees. Add one sentence saying so to the PD-05 FIDELITY row text in the same commit. The
  R7-1 case runs `stepSim` without the collision stage (no `collisions`/hulls) and asserts the second pod's end state
  (live, `nav.behaviour` not "TRACTORED") — fable.
- **24-07 Task 1/2 (R8-2):** carry the held count inside the player scoop fact (`combat.hold.length`), not only via
  `playerHold` (built only with `internalDamage`, sim.ts:392-399); name the plumbing (`stepDebris` takes the facts and
  the capture accumulator; the capture and mid-pull tests compare `held + captures.length` with the capacity) — opus,
  step. The mid-pull release ignores Oolite's `scoopsActive` precedence (PlayerEntity.m:4442-4445); record the
  one-tick difference in the same PD-05 sentence — opus.
- **24-08 Task 1 (R8-3):** write the derivation literally as `firedThisTick: shots.length > 0` (the gate pins it);
  the R6-1 ledger row's CARGO half is superseded by R7-6 (latch-only case) — opus, step.
- **24-09 (R8-4):** `openFlightStatusFromChart`'s "not in flight" refusal is written positively (the file's dead-mode
  pin is 0) — deepseek, opus. The `@ts-expect-error` sits directly above the `cargo` property of a literal that is
  used, e.g. `void ({ cargo: ... } satisfies InFlightSaveOptions)` (`noUnusedLocals` would otherwise satisfy it) —
  fable, opus. Comments in station.spec.ts name F5 without quotes and do not repeat the new title (exact-count gates) —
  fable. Retitle the rewritten station-controller case ("F5 opens the flight status over the chart; every other key
  does nothing"); in it, `stationStatus` records exactly `["openFlightStatusFromChart"]` and the other section keys,
  F2 and F6 record nothing — deepseek, fable. The station.spec.ts:844 case is titled for what it proves: F3 is the
  port view in flight (`actions.ts:223`), so name it "F8 opens no station screen in flight; F3 selects a view" or
  assert only F8 — deepseek. CDP: `Runtime.evaluate` with `returnByValue` left at its default so the result carries
  the `objectId` — step.
- **24-15 Task 3 (R8-5):** the hand-built scoop point is an `NpcFlightStats` entry (after conversion) with
  `scoopPosition: { x: 0, y: 0, z: -30 }`, keyed by the scooper's spec key and reachable through `npc.flight`, or a
  `FlightRecord` with `[0, 0, 30]` passed through `flightTableFrom` — step, deepseek, opus.
- **24-07 collision stage (R8-6):** `resolveCollisions` takes `combat: PlayerCombatState | undefined`; read
  `combat?.hold.length` or skip the scoop branch when combat is absent — deepseek.
