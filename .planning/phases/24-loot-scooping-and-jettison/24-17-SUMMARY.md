---
phase: 24-loot-scooping-and-jettison
plan: 17
subsystem: ui
tags: [scanner, hud, cargo, debris, draw-calls, test-hook]

requires:
  - phase: 24-08
    provides: "spawnCargoPiece with its placement type, and pods that carry contents"
  - phase: 24-16
    provides: "the phase's finished pod behaviour"
provides:
  - "cargoContacts(debris, origin, range): the pods and plates on the scanner"
  - "HUD contacts of kind cargo, in Oolite's cargo colour"
  - "window.__wegolite.test.spawnTestPods(count?) under ?test=1"
  - "Draw calls and triangles of the full anarchy with ten pods in view"
affects: [24-18]

actuals:
  tokens: 7490
  tasks: 3
  commits: 4
plan_head_before: 746f40147bf28ed4d02a23e706e123d7f6d9e44f
plan_head_after: 8264974918300ad53b72d06f48495df96d669a96

tech-stack:
  added: []
  patterns:
    - "A debris contact's kind comes from the entity's scan class, so the scanner needs no list of models"

key-files:
  created: []
  modified:
    - src/sim/world/contacts.ts
    - src/app/hud-model.ts
    - src/render/hud/draw.ts
    - src/app/session/render-driver.ts
    - src/sim/ai/test-spawn.ts
    - src/app/session/probe-publisher.ts
    - src/app/probe.ts
    - tests/sim/world/contacts.test.ts
    - tests/ui/hud-model.test.ts
    - tests/hud/projection.test.ts
    - tests/app/session/render-driver.test.ts
    - tests/render/debris-layer.test.ts
    - tests/app/dispose.test.ts
    - tests/sim/ai/test-spawn.test.ts
    - tests/app/session/probe-publisher.test.ts
    - tests/app/probe-shape-compare.test.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/fixtures/probe-shape.json
    - tests/e2e/anarchy.spec.ts
    - docs/PERFORMANCE.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - FIDELITY.md

key-decisions:
  - "D16-26 (debris is not on the scanner) is superseded: pods and plates show as CLASS_CARGO, wrecks stay off as CLASS_NO_DRAW"

patterns-established: []

requirements-completed: []

coverage:
  - id: D1
    description: "Pods and plates in scanner range are cargo contacts in Oolite's cargo colour, and wrecks are not contacts"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/world/contacts.test.ts#cargoContacts (CBT-11)"
        status: pass
      - kind: unit
        ref: "tests/hud/projection.test.ts"
        status: pass
      - kind: integration
        ref: "tests/app/session/render-driver.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A pod in tow stays on the scanner until the scoop takes it"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/world/contacts.test.ts#keeps a pod in tow on the scanner until it is scooped"
        status: pass
    human_judgment: false
  - id: D3
    description: "spawnTestPods works only in flight, taints the session before the world changes, spawns all pods or none and returns a boolean"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/app/session/probe-publisher.test.ts#the spawnTestPods hook (plan 24-17, CBT-11, T-24-28)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/test-spawn.test.ts#spawnTestPods"
        status: pass
      - kind: e2e
        ref: "tests/e2e/probe-shape.spec.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "The full anarchy with ten pods in view stays within the draw-call and triangle budgets"
    requirement: CBT-11
    verification:
      - kind: e2e
        ref: "tests/e2e/anarchy.spec.ts"
        status: pass
    human_judgment: false

duration: 39min
completed: 2026-12-08
status: complete
---

# Phase 24 Plan 17: Cargo on the scanner Summary

**Cargo pods and metal plates show on the scanner in Oolite's light grey, wrecks stay off it, and the full anarchy with ten pods in view draws 42 calls of the 80 allowed.**

## Performance

- **Started:** 2026-12-08T00:04:12Z
- **Completed:** 2026-12-08T00:43Z, including the remote runs
- **Tasks:** 3 of 3
- **Files changed:** 23 (this file not)

`actuals.tokens` is the added lines (29,958 characters / 4) without `FIDELITY.md`, where only line numbers moved. `actuals.commits` does not include the commit of this file.

## Draw calls with pods in view

`tests/e2e/anarchy.spec.ts` in Chromium on the remote test machine, at `b59ea2dc`, run once:

| Reading | Calls (budget 80) | Triangles (budget 250,000) |
| --- | --- | --- |
| Before the kill, 29 hulls drawn | 40 | 92,687 |
| After the kill, debris and explosion live | 42 | 93,175 |
| The same scene one tick later, with ten more pods 200 to 380 m ahead | 42 | 94,735 |

- **The instancing tripwire did not fire.** `DRAW_CALL_BUDGET` is unchanged, with 38 calls to spare.
- The pods add 1,560 triangles, which is ten times the 156 triangles of `barrel.glb`, so all ten are drawn.
- They add no call, because pods are instanced and the model was already in the frame after the kill. In a scene without a pod the first one costs one call.
- The first two readings equal those that `docs/PERFORMANCE.md` records for Phase 22.3.

## Accomplishments

- A debris contact is `cargo` when its entity is `CLASS_CARGO`, else `hidden`. `cargoContacts` keeps the cargo ones within scanner range, measured to the hull as Oolite does (`HeadUpDisplay.m:1167-1176`).
- The HUD draws them in `cargo_color`, 0.9 grey (`ShipEntity.m:5580`, `5655-5657`).
- The scan classes come from `shipdata.plist`: `barrel` and `alloy` are `CLASS_CARGO` (lines 633 and 205), and the five wreckage models are `CLASS_NO_DRAW` (4243).
- `spawnTestPods(count?)` puts 1 to 10 pods of 1 t of Food at rest in line with the player's scoop, the first 200 m ahead and the others 20 m apart. Plan 24-18's scoop journey needs it.

## Task Commits

1. **Task 1: pods and plates on the scanner (tracer)** - `b3ce3599` (feat)
2. **Task 2: scan classes, tow and order** - `c7d1dd11` (test)
3. **Task 3: the hook and the re-measure** - `b59ea2dc` (test), and the recorded reading `82649749` (docs)

## TDD evidence

Task 2 adds only tests. Task 1 reads the scan class, so the behaviour was already there and there is no RED commit. Instead I ran the new cases against three changed copies of the sources, mounted from a scratch directory. Each made exactly one case fail, on an assertion:

| Change | Case that fails |
| --- | --- |
| Every debris piece is `cargo` | "shows the pods and plates of a kill and none of its wrecks, in id order" |
| A `TRACTORED` pod is left out | "keeps a pod in tow on the scanner until it is scooped" |
| The HUD reverses the pods | "plots the pods after the ships, in the given order, each where it is" |

## Records

- `PROJECT.md`: D16-26 is marked superseded by this plan.
- `CHANGELOG.md`: one line under Unreleased / Added.
- `FIDELITY.md`: no new row, because the scanner now does what Oolite does. Citations into the sources that Task 1 edited moved with their lines. Some pointed at odd lines before this plan (one at a closing brace); I moved those too and did not correct them.

## Deviations from Plan

**1. `verify` ran instead of `verify-full`, and the 20-seed acceptance did not run here.** Both follow the dispatch: 24-18 runs `verify-full`, and the orchestrator runs the acceptance after the merge. The plan's criterion for those two is still open.

**2. Files beyond the plan's list.**

- `FIDELITY.md`: the moved citations.
- `docs/PERFORMANCE.md`: the third reading, because the spec's header says that the document records its counts.
- `tests/hud/projection.test.ts` and `tests/app/session/render-driver.test.ts`: the colour and the wiring.
- `tests/app/probe-shape-compare.test.ts`: the new hook member.
- `tests/render/debris-layer.test.ts` and `tests/app/dispose.test.ts`: their contact literals need `kind`.

**3. The commit ledger file was not written.** `plan_head_before` is the base verified at the start, and `commits` is counted from it, as in the earlier plans of this phase.

**4. `PROJECT.md` and `STATE.md` were read only in part,** because of their size.

## Verification

- Local, in Docker:
  - `lint` and `typecheck` pass on Task 3's tree. After that only `docs/PERFORMANCE.md` changed, and its formatting check passes.
  - Task 2's list: 3 files, 87 tests passed.
  - Task 3's list: 705 passed and 1 failed. The failure was a wrong call in my new test. After the fix I reran that file (52 passed), not the whole list; the remote suite below covers the rest.
  - FIDELITY contract against the Oolite sources: passed in Task 1. `FIDELITY.md` has not changed since.
- Remote:
  - `anarchy.spec.ts` and `probe-shape.spec.ts` in Chromium, at `b59ea2dc`: 8 passed, exit 0, 58 s.
  - Full unit suite, at `82649749`: 463 files passed, 1 skipped; 14,857 tests passed, 87 skipped; exit 0, 480 s.
  - `verify`, at `82649749`: exit 0, 702 s, with 28 browser tests passed.
- No golden or twin hash moved.

## Threats

- T-24-23: the reading above.
- T-24-28: the hook exists only under `?test=1`, and its cases check the refusals and that the taint comes before the spawn. `tests/guards/test-spawn-import.test.ts` still passes.
- No security-relevant surface beyond the plan's threat model.

## Known Stubs

None.

## Next Phase Readiness

- 24-18 can call `spawnTestPods` with `traffic=1` in the URL; without traffic the pod model is not loaded and the hook returns false.
- CBT-11 stays open in `requirements-completed`, because 24-18 declares it too.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer`, `threejs-performance`, `vitest` and `playwright-best-practices`.

## Self-Check: PASSED

The four commits are on the branch and no file was deleted. `tests/e2e/helpers/budgets.ts`, `STATE.md` and `ROADMAP.md` are unchanged. The acceptance searches of Task 3 hold, except the two runs named under Deviations.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit 0b1ecc33 (`npm run test:acceptance`): 21/21 passed, exit 0, 89 s. The
totals did not move from those of the earlier plans of this phase.
