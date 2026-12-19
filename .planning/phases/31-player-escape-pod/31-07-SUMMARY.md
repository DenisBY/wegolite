---
phase: 31-player-escape-pod
plan: 07
subsystem: render-hud-and-browser-proof
tags: [escape-pod, hud, camera, probe, e2e, tripwire, changelog]

requires:
  - phase: 31-player-escape-pod plan 04
    provides: "doppelgangerAlive and the abandoned ship's explosion on tick E+1200"
  - phase: 31-player-escape-pod plan 06
    provides: "the escapePodLaunched and rescue arms, the leave prompt, the tripwire's allow-list"
  - phase: 31-player-escape-pod plan 05
    provides: "the F3 row, the double-press tracker and the escapeSequence context"
provides:
  - "drawHudMessages (src/render/hud/draw.ts): the message rows alone under the HUD lift"
  - "Hud.drawMessages; Hud.elements names what the last draw drew (HUD_ELEMENTS or [message])"
  - "the render driver's in-flight camera branch serves the pod; the pod draws the message rows only (D-04)"
  - "probe.sim.doppelganger, the boolean of doppelgangerAlive"
  - "tests/e2e/escape-pod.spec.ts: F3 purchase to rescue on the real-time clock, the refusal, the exact ticks with traffic"
  - "the escape-pod-mode tripwire retired"
affects: [31-08]

actuals:
  tokens: 14114
  tasks: 3
  commits: 3
plan_head_before: 01072b5113ab5a0910a24d73db8581497cd5add4
plan_head_after: d47325c2

tech-stack:
  added: []
  patterns:
    - "A Hud draw that records the element list it drew, read by the HUD probe"

key-files:
  created:
    - tests/hud/messages-only.test.ts
    - tests/app/session/escape-pod-explosion.test.ts
    - tests/e2e/escape-pod.spec.ts
  modified:
    - src/render/hud/draw.ts
    - src/render/hud/hud.ts
    - src/app/session/render-driver.ts
    - src/app/probe.ts
    - src/app/session/probe-publisher.ts
    - tests/app/session/render-driver.test.ts
    - tests/app/session/probe-publisher.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/fixtures/probe-shape.json
    - CHANGELOG.md
  deleted:
    - tests/guards/escape-pod-mode-tripwire.test.ts

key-decisions:
  - "The pod's camera is the in-flight branch with the sim's view (fore after the eject), so the sun glare and the dust colour follow the pod's view as in flight"
  - "The HUD model is still built and kept during the ride; only the draw changes, so the probe keeps fresh rows and contacts"
  - "The traffic case of the spec steps the 1,199 ticks in chunks of at most 600 per advanceTicks call (the repopulation spec's CHUNK_TICKS), the same tick totals the plan names"

requirements-completed: [DEATH-02]

coverage:
  - id: D1
    description: "During the ride the message rows are drawn where drawHud draws them, under the same lift, and nothing else; the HUD reports [message] and the full list after the next full draw"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/hud/messages-only.test.ts"
        status: pass
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#renderFrame escape pod ride (Phase 31, D-04)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The camera looks forward from the pod's interpolated pose, with the view's sun glare"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#should look forward from the pod's interpolated pose, with the sun glare of that view"
        status: pass
    human_judgment: false
  - id: D3
    description: "The abandoned ship's shipDestroyed on tick E+1200 puts the ship explosion into the real layer; still shown on tick E+1379; the rescue's docked event on E+1380 empties it"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/app/session/escape-pod-explosion.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "probe.sim.doppelganger: false with no world and in flight, true while the abandoned ship lives, false once destroyed; six probe shapes carry it"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/app/session/probe-publisher.test.ts#probe.sim.doppelganger (Phase 31, DEATH-02)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/probe-shape.spec.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "In a real browser: F3 purchase at Diso, double Escape, the ride with [message], the rescue with its line and one write, the pod on sale again, the full HUD at the next launch; the refusal without a pod; with traffic the abandoned ship lives to E+1199, explodes on E+1200 and the rescue docks on E+1380"
    requirement: DEATH-02
    verification:
      - kind: e2e
        ref: "tests/e2e/escape-pod.spec.ts (4 passing runs of each case on the remote)"
        status: pass
    human_judgment: false
  - id: D6
    description: "What the player sees of the abandoned ship drifting ahead and its cloud (the plan's human check on the dev server)"
    verification: []
    human_judgment: true
    rationale: "D-08 forbids pixel evidence; the drawn cloud and the view are covered by the layer test and the camera test, the look itself only by a human"

duration: 85min
completed: 2026-12-19
status: complete
---

# Phase 31 Plan 07: The Ride Drawn and the Browser Journey Summary

**During the escape pod's ride the HUD draws only the message rows and the camera looks forward from the pod; `probe.sim.doppelganger` publishes the abandoned ship's life as a boolean; a browser spec buys the pod at F3, ejects, rides and is rescued with one committed write, and pins ticks E+1200 and E+1380 with traffic; the escape-pod-mode tripwire is retired.**

## Performance

- **Duration:** about 85 min (about 40 min of it on the remote runs)
- **Started:** about 2026-12-19T00:10Z
- **Completed:** 2026-12-19T01:35Z
- **Tasks:** 3, **files:** 14 (3 created, 10 modified, 1 deleted)
- **PLAN_START:** `01072b5113ab5a0910a24d73db8581497cd5add4`

## Accomplishments

- `drawHudMessages(context, rows, lift)` clears the design space and draws `drawMessageRows` under the lift; `drawHud` is unchanged.
- `Hud.drawMessages(rows)` skips a 0x0 canvas, applies the transform and sets `drawn`; `elements` is `HUD_ELEMENTS` after `draw` and `["message"]` after `drawMessages`.
- The render driver: the in-flight camera branch also serves `"escapePod"` (`computeViewCamera` with the sim's view, fore after the eject); in the HUD block the pod still builds and keeps the model and calls `drawMessages(model.messageRows)`. `hudHidden`, the skim, the heat warning and the hints are unchanged (each gated on flight or docked).
- `probe.sim.doppelganger = lifecycle.world !== undefined && doppelgangerAlive(world, state)`; no entity id leaves the sim.
- The browser spec (three cases) and the retired tripwire.
- CHANGELOG, Added: the ride line next to 31-06's loop entry.

## Task Commits

1. **Task 1 (tracer): the ride is drawn** - `a7ae57b7` (feat). Tracer gate: its `<verify>` set passed on the committed tree (62 files, 1,064 tests; lint and typecheck exit 0) before Task 2 started.
2. **Task 2: the probe fact and the browser journey** - `40b50670` (feat)
3. **Task 3: retire the escape-pod-mode tripwire** - `d47325c2` (test; deletion of `tests/guards/escape-pod-mode-tripwire.test.ts`, intended)

## Verification Results

| Check | Where | Result |
| --- | --- | --- |
| Task 1 set: `tests/hud`, `render-driver`, `escape-pod-explosion`, `probe-publisher`, `tests/guards` | local | 62 files, 1,064 tests passed |
| Task 2 set: `probe-publisher`, `tick-parity`, `probe-shape-compare`, `tests/guards` | local | 51 files, 813 tests passed |
| Task 3 set: `tests/guards` (tripwire deleted) | local | 47 files, 670 tests passed |
| `lint`, `typecheck` | local, after each task | exit 0 |
| `wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/escape-pod.spec.ts tests/e2e/hud.spec.ts tests/e2e/leave-guard.spec.ts tests/e2e/probe-shape.spec.ts"` | remote, `40b50670` | 17 passed (1.9 m), exit 0 |
| `wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/escape-pod.spec.ts --repeat-each=3"` | remote, `d47325c2` | 9 passed (2.7 m), exit 0; with the run above, each case passed 4 times (F3 journey 1.3 m, 1.3 m, 1.3 m, 58 s; refusal about 2 s; traffic case about 10 s) |
| Full Vitest suite `run --rm test` | remote, `d47325c2` | 563 files passed, 1 skipped; 18,683 tests passed, 176 skipped; second project 348 passed; exit 0 |
| `run --rm verify` | remote, `d47325c2` | exit 0 (874 s) |
| Preservation gates (verification step 3, `PLAN_START=01072b51...`) | local | both exit 0: nothing under `package.json`, the lockfile, `tests/golden`, `src/content/generated`, `src/sim`; the fixture gains only `"doppelganger": "boolean"` |

Guard mutations, each applied, seen to fail and reverted:

| Mutation | Failing cases |
| --- | --- |
| The `shipDestroyed` arm of the dock-feedback flow adds nothing (the plan's mutation) | the explosion test (nothing on tick E+1200) |
| The pod removed from the camera branch | "should look forward from the pod's interpolated pose ..." (no glare: the no-camera fallback) |
| The pod drawn through `draw(model)` | "should draw the message rows alone, never the full HUD ..." |

Acceptance criteria: all PASS (`drawHudMessages` 1; `drawMessages` in `hud.ts` 4; `drawMessages(` in the driver 1; both test files exist; `"escapePod"` in the driver 2 with the tripwire green on `a7ae57b7`; the CHANGELOG phrase 1; the spec exists, `traffic=1` 1, no `waitForTimeout`, `Diso` 4, `"/?test=1"` 1, `tainted` 5, `Onisqu` 4, `360_000` 1, `data-station-tab` 1, `dispatchEvent` 2, no `keyboard.press("Escape"`; `"doppelganger": "boolean"` 6; `doppelgangerAlive` in the publisher 2; `Reviewed for the escape pod` 1 and `escapePod` 3 in `dead-mode-gates`; the tripwire absent).

No hash, golden or twin moved. **Probe shape:** `probe.sim` gains `doppelganger: boolean`; `tests/fixtures/probe-shape.json` gains it in its six `sim` shapes and nothing else. **Save format:** unchanged (no file under `src/persistence` or the save controller touched).

## Decisions Made

- The pod's camera reuses the in-flight branch and the sim's view; the eject sets it fore.
- The model is still built during the ride (only the draw changes).
- The traffic case steps in chunks of at most 600 ticks per call; the tick totals are the plan's.

## Deviations from Plan

### Adjustments

- **The tripwire's message and cases were updated in Task 1**, not only its allow-list: the message no longer names the render driver, its message test no longer expects it, and the "allow the reviewed app files and no other" case now names `src/app/mode.ts` as the file still refused. The guard was deleted in Task 3 anyway.
- **A `createHud` test was added** to `tests/hud/messages-only.test.ts` (the elements list after `draw`, `drawMessages` and `draw` again, and the 0x0 skip); no unit test of `createHud` existed.
- **Case (a)'s purchase cursor** walks down with ArrowDown until `station.selectedKey` is `EQ_ESCAPE_POD`, after asserting the row follows Fuel Scoops; Diso is given 2,000 credits (20,000 decicredits).

**Total deviations:** 0 auto-fixed, 3 adjustments. **Impact:** none on scope or behaviour.

## Issues Encountered

- No advisor model was available in this session, so the advisor consults of the user's global instructions were not made.

## Known Stubs

None.

## Notes for Plan 31-08

- The HUD-hidden FIDELITY row (around `FIDELITY.md:162`) can now say: during the ride only the message rows are drawn (`Universe.m:4718-4736`), and the view is forward from the pod (in-flight camera with the fore view).
- The ride view follows the sim's combat view, which the eject sets fore (`PlayerEntity.m:5813`); the sun glare and the star glare are computed in the pod as in flight (Oolite draws them whenever no GUI screen is shown).
- `probe.sim.doppelganger` is a new probe field (boolean only); the docs that list the probe may name it.
- The CHANGELOG line for the ride is newcomer text (no Oolite source).

## User Setup Required

None.

## Next Phase Readiness

The phase's code is complete; plan 31-08 writes the FIDELITY rows and the docs. `STATE.md`, `ROADMAP.md` and `REQUIREMENTS.md` are left to the orchestrator (DEATH-02 is shared with plan 31-08's siblings).

Skills read: `.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`, `.claude/skills/playwright-best-practices/SKILL.md`; loaded through the Skill tool: `vitest`.

## Self-Check: PASSED

- Created files found: `tests/hud/messages-only.test.ts`, `tests/app/session/escape-pod-explosion.test.ts`, `tests/e2e/escape-pod.spec.ts`; deleted as planned: `tests/guards/escape-pod-mode-tripwire.test.ts`.
- Commits found in HEAD's history: `a7ae57b7`, `40b50670`, `d47325c2`.
