---
phase: 24-loot-scooping-and-jettison
plan: 04
subsystem: simulation, session, persistence
tags: [cargo, pods, internal-damage, probe, save-v6, fast-check]

requires:
  - phase: 24-01
    provides: "PlayerCombatState.hold (stored pods, hashed as |hold:), save v6 pods field, MAX_POD_AMOUNT for gram pods"
  - phase: 24-03
    provides: "src/sim/sim.ts file order (playerHold line)"
provides:
  - "loadCargoPods / unloadCargoPods in src/sim/economy/cargo.ts (Oolite PlayerEntity.m:299-357, 263-279)"
  - "Launch loads the whole hold into combat.hold, keeping only the safe in the manifest; docking merges it back before the station opens and before the docking autosave"
  - "Internal damage reads and edits only the stored hold; InternalDamageFacts carries no pods"
  - "Economy probe: merged cargo in flight, holdPods counts held pods, new ordered economy.pods, per-frame re-publish when the hold changes"
  - "In-flight save rule: the manifest holds only the safe"
affects: [24-05, 24-06, jettison, scooping, pirates-victim-scan]

actuals:
  tokens: 29265
  tasks: 3
  commits: 5
plan_head_before: 85c8c2824888d9cba0d3baa0f61ed128576a7d74
plan_head_after: 9e5274bb86c94d10d8b2d32da43af708161ebf9e

tech-stack:
  added: []
  patterns:
    - "The stored hold is the single source: the roll, the pirates' view, the probe and the save all read combat.hold"
    - "Per-frame probe resync with an allocation-free comparison against the published copy"

key-files:
  created:
    - tests/sim/economy/cargo-pods.test.ts
    - tests/app/session/hold-pods.test.ts
  modified:
    - src/sim/economy/cargo.ts
    - src/app/session/event-router.ts
    - src/app/session/probe-publisher.ts
    - src/app/probe.ts
    - src/sim/combat/internal-damage.ts
    - src/sim/combat/ledger.ts
    - src/app/session/step-options.ts
    - src/app/session/sim-driver.ts
    - src/sim/sim.ts
    - src/persistence/save.ts
    - tests/fixtures/probe-shape.json
    - tests/e2e/core-loop.spec.ts
    - tests/e2e/station.spec.ts

key-decisions:
  - "unloadCargoPods(manifest, pods) takes no commodity catalogue: Oolite's merge is a plain per-commodity sum (PlayerEntity.m:199-221)"
  - "internalDamageWork(facts, pods) takes the stored hold itself, so the roll removes a destroyed pod in place; capacityPods stays the n_considered term"
  - "The in-flight manifest rule tests save.mode === \"inFlight\" positively (the dead-mode-gates guard pins negative mode tests)"

patterns-established:
  - "A launch-time conversion runs on the per-step launched event, so it is cadence-free (proven at 30/60/144 Hz)"

requirements-completed: [CBT-11, SAVE-11]

coverage:
  - id: D1
    description: "At launch the hold becomes ordered pods (1 t per tonne; kg/g above the 499 kg / 499,999 g safe in 1,000 / 1,000,000 pods, remainder last, no empty pod)"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/economy/cargo-pods.test.ts#loadCargoPods at launch (D-01)"
        status: pass
      - kind: integration
        ref: "tests/app/session/hold-pods.test.ts#the hold at launch (D-01)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Docking merges every held pod back before closeChart and the docking autosave; the merge never needs more pods than were held (kg and g property)"
    requirement: CBT-11
    verification:
      - kind: integration
        ref: "tests/app/session/hold-pods.test.ts#the hold at docking (D-01)"
        status: pass
      - kind: unit
        ref: "tests/sim/economy/cargo-pods.test.ts#the docking merge within capacity (D-01, T-24-08)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Internal damage destroys a pod of the stored hold, never the safe; the die is sized by capacity (die 5 misses 3 pods, hits pod 5 of 20)"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/combat/internal-damage.test.ts#the cargo branch (PlayerEntity.m:6105-6113)"
        status: pass
      - kind: unit
        ref: "tests/app/session/step-options.test.ts#the stored hold after a launch (D-01)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Economy probe publishes the merged manifest, holdPods and the ordered pods; core-loop asserts the in-flight pods against the arrival save"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/app/session/probe-publisher.test.ts#the economy probe and the stored hold (D-01)"
        status: pass
      - kind: e2e
        ref: "playwright:tests/e2e/core-loop.spec.ts (remote, chromium)"
        status: pass
    human_judgment: false
  - id: D5
    description: "An in-flight save whose manifest holds more than the safe is corrupt; docked saves keep the capacity rule"
    requirement: SAVE-11
    verification:
      - kind: unit
        ref: "tests/persistence/save-v6.test.ts#an in-flight manifest holds only the safe"
        status: pass
    human_judgment: false
  - id: D6
    description: "The launched hold hashes equal at 30, 60 and 144 Hz, and survives a witchspace arrival unchanged"
    requirement: CBT-11
    verification:
      - kind: integration
        ref: "tests/app/session/hold-pods.test.ts#the launched hold across frame rates (D-01)"
        status: pass
      - kind: integration
        ref: "tests/app/session/hold-pods.test.ts#the held pods through a witchspace jump (D-01)"
        status: pass
    human_judgment: false

duration: 50min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 04: The hold as pods in flight Summary

**At launch the whole hold becomes ordered 1 t / 1,000 kg / 1,000,000 g pods in `combat.hold` with only the 499 kg / 499,999 g safe left in the manifest (Oolite `loadCargoPods`), docking merges them back before the market and the autosave, internal damage and the pirates read only the stored hold, the probe shows the merged manifest plus the ordered pods, and an in-flight save may hold only the safe.**

## Performance

- **Duration:** about 50 min of execution (commits 14:46 to 15:12 local, plus the remote gates)
- **Completed:** 2026-12-07
- **Tasks:** 3 of 3 (Task 1 tracer, Tasks 2 and 3 TDD)
- **Files modified:** 32 (2 created)

## Accomplishments

- `loadCargoPods(cargo, commodities)` and `unloadCargoPods(manifest, pods)` in `src/sim/economy/cargo.ts`, ported from `PlayerEntity.m:299-357, 410-418` (load: one 1 t pod per tonne; kg/g keep `min(q, safe)`, the rest in full pods with the remainder last, no empty pod at `:338`) and `:263-279, 199-221` (merge: a plain per-commodity sum).
- The station flow loads the hold on `launched` and merges it on `docked`, first, before `closeChart` and the docking autosave; both commits are object literals through a new `commitProfile` dependency (npc-cargo tripwire stays green).
- Internal damage: `InternalDamageFacts` lost `pods`; `internalDamageWork(facts, pods)` takes `combat.hold` itself, so a destroyed pod leaves the stored hold at its index (`PlayerEntity.m:6105-6113`). The die stays sized by `capacityPods` (`:6099-6101`, review finding 21). The safe is never a candidate. The router's `cargoDestroyed` only prints the message.
- The pirates' view: `playerHold.held` is `combat?.hold.length ?? 0` (R2-7, R3-9); after a launch with 3 t of Food a pirate sees capacity 20, held 3.
- The economy probe: in flight `economy.cargo` is the merged manifest, `holdPods` counts the held pods plus the manifest's, and the new `economy.pods` is an ordered element-by-element copy of `combat.hold` (empty when docked, T-24-29). `updateProbe` re-publishes the economy in flight when the hold differs from the published pods, with an allocation-free comparison (R4-3, R5-12).
- `validateSaveSemantics`: an in-flight manifest with any tonne or more than 499 kg / 499,999 g of a good is corrupt (T-24-07); docked saves keep the capacity rule.
- Proofs: fast-check properties for the merge within capacity (kg and g, stated through `podsFor`) and the load/unload round trip; launch boundaries 499/500/1,499/1,500 kg; a launch with cargo flown 600 steps through the real sim step, router and station flow hashes the same at 30, 60 and 144 Hz; three held pods of two goods and the safe cross a witchspace arrival unchanged.

## Task Commits

1. **Task 1 (tracer): the hold as pods at launch, merged at docking, probe and damage on the stored hold** - `a734e65d` (feat)
2. **Task 2: the internal-damage roll reads only the stored hold**
   - RED `4f1341a1` (test): the facts carry no pods; the pirates and the roll read the stored hold
   - GREEN `6bc90eab` (feat)
3. **Task 3: merge within capacity, in-flight save holds only the safe, cadence and jump cases**
   - RED `a5a9ca2a` (test)
   - GREEN `9e5274bb` (feat)

## TDD Gate Compliance

- Task 2: RED `4f1341a1` failed for the stated reason (`internalDamageFactsFor` still derived pods from the manifest: three failing cases), GREEN `6bc90eab` passed them.
- Task 3: RED `a5a9ca2a` failed on the in-flight manifest rule (`expected { ok: true } to deeply equal { ok: false, reason: 'corrupt' }`); the property, boundary, cadence and jump cases pass against the Task 1 code by design (they prove existing behaviour). GREEN `9e5274bb` added the save rule.
- No refactor commits were needed.

## Files Created/Modified

- `src/sim/economy/cargo.ts` - `loadCargoPods`, `unloadCargoPods`
- `src/app/session/event-router.ts` - launch load, dock merge, message-only `cargoDestroyed`
- `src/app/game-session.ts` - passes `commitProfile` to the station flow
- `src/app/probe.ts`, `src/app/session/probe-publisher.ts` - `economy.pods`, merged cargo, per-frame resync
- `src/sim/combat/internal-damage.ts`, `src/sim/combat/ledger.ts`, `src/sim/combat/step.ts` - the roll on the stored hold
- `src/app/session/step-options.ts`, `src/app/session/sim-driver.ts` - facts without pods
- `src/sim/sim.ts` - `playerHold.held` from the stored hold
- `src/persistence/save.ts` - the in-flight safe-only manifest rule
- `tests/sim/economy/cargo-pods.test.ts`, `tests/app/session/hold-pods.test.ts` (new) and the updated builders and cases in the other test files listed in the frontmatter
- `tests/fixtures/probe-shape.json`, `tests/e2e/core-loop.spec.ts`, `tests/e2e/station.spec.ts` - the new `economy.pods` key
- `CHANGELOG.md` - Unreleased/Changed: cargo rides in pods in flight

## Decisions Made

- `unloadCargoPods` takes no commodity catalogue (Oolite's merge is a plain sum); the plan named a third parameter.
- `internalDamageWork(facts, pods)` receives the stored hold by reference; the ledger passes `combat.hold`, the tests pass a fresh copy.
- The in-flight rule tests `save.mode === "inFlight"` positively (the dead-mode-gates guard pins negative mode tests).
- `sim-driver` keeps its commodities gate and cache key for the internal-damage facts although the facts no longer read the commodities: removing the gate would let a roll run in a session without the commodity catalogue, a behaviour change outside this plan.
- No FIDELITY row: every change follows Oolite (the merge, the per-pod damage, the safe); the probe and save fields are internal.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Station-flow harnesses and the station spec key list**
- **Found during:** Task 1
- **Issue:** the new `commitProfile` station-flow dependency broke the typecheck of `tests/app/session-order.test.ts` and `tests/app/session/render-driver.test.ts`; the new `economy.pods` key broke the exact key list in `tests/e2e/station.spec.ts`.
- **Fix:** added the dependency to both harnesses and `"pods"` to the spec's key list; `src/app/game-session.ts` wires `commitProfile`.
- **Committed in:** `a734e65d`

**2. [Rule 3 - Blocking] Builders outside the plan's file list for the pod-less facts**
- **Found during:** Task 2
- **Issue:** `tests/sim/economy/cargo.test.ts` typed its pods as `InternalDamageFacts["pods"]`.
- **Fix:** typed as `readonly InternalDamagePod[]`.
- **Committed in:** `6bc90eab`

**3. [Rule 3 - Blocking] `tests/helpers/ai-world.ts` moved in Task 1, not Task 2**
- **Issue:** with the roll on the stored hold, the AI twin harness had to seed `combat.hold` from `playerCargo` in the same commit to keep the hold model consistent (R2-7).
- **Fix:** `combat.hold = loadCargoPods(cargo, commodities()).pods` in Task 1; Task 2 dropped the cargo from its facts call.

**4. [Rule 1 - Lint] fast-check `assert` is synchronous here**
- **Found during:** Task 3; `await fc.assert(...)` failed `@typescript-eslint/await-thenable`; the properties call it without `await`, as the rest of the suite does.
- **Committed in:** `9e5274bb`

**5. Test rewrite in `tests/persistence/save-v6.test.ts`**
- The old case "the manifest's pods and the held pods share the capacity" built an in-flight blob with 15 t of food in the manifest, which the new rule makes corrupt. It became the in-flight safe-only case plus a docked capacity case (20 t read, 21 t corrupt).

**Total deviations:** 5 (3 Rule 3, 1 Rule 1, 1 required test rewrite). **Impact:** none on scope; every change follows from the plan's own model change.

## Twin hashes and goldens

No twin hash, golden or debris pin moved in any commit: `tick-parity`, `death-twin`, `fight-twin` and the pirate scenario stayed green without a re-pin. No owner trailer was needed.

## Remote gates (after the last code commit `9e5274bb`)

- **Full suite** (`wegolite-remote-run.sh run --rm test`): 14,367 passed, 87 skipped, **1 failed**: `tests/sim/world/view-facts.property.test.ts` "should always answer a finite value ...", an unseeded fast-check property (seed -348603399) whose counterexample is an empty world with a denormal destination `{x: 0, y: 5e-324, z: -1.11e-154}` and desired range -452760: `safeCourse` returned a non-finite coordinate. This plan changes nothing under `src/sim/world/` or `src/sim/npc/` and the test passes locally on the same tree; it is a pre-existing flaky property, deferred below.
- **Browser specs** (`build:e2e`, then `core-loop`, `save-load`, `autosave`, `probe-shape` and `station`, `--project=chromium`, snapshot `9e5274bb`): **49 passed** (7.4 min), exit 0.
- Full-suite snapshot `9e5274bb`, 495 s, exit 1 for the one property above.

## Deferred Issues

- `tests/sim/world/view-facts.property.test.ts:42` is unseeded and found a counterexample on the remote (seed -348603399, `safeCourse` with a denormal destination and a negative desired range answers a non-finite coordinate). Out of scope for 24-04 (no world-view code touched); the orchestrator should file a todo with the seed so it can be reproduced and fixed.

## Known Stubs

None.

## Threat Flags

None: the probe copies the hold element by element (T-24-29), and the save rule closes T-24-07; no new endpoint or trust boundary.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md
- .claude/skills/playwright-best-practices/SKILL.md
- .claude/skills/javascript-testing-expert/SKILL.md
- vitest skill (loaded through the Skill tool, /home/opencode/.claude/skills/vitest/SKILL.md)


## Self-Check: PASSED

- Created files present: tests/sim/economy/cargo-pods.test.ts, tests/app/session/hold-pods.test.ts.
- Commits on HEAD: a734e65d, 4f1341a1, 6bc90eab, a5a9ca2a, 9e5274bb (5, measured from plan_head_before).
