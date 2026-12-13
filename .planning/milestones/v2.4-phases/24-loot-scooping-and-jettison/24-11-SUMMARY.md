---
phase: 24-loot-scooping-and-jettison
plan: 11
subsystem: input
tags: [jettison, cargo, keyboard, confirmation, hud, rotate, torus]

requires:
  - phase: 24-10
    provides: "SimEvent jettisonRefused and cargoRotated, Command rotateCargo"
  - phase: 24-08
    provides: "InputFrame.jettison, stepPlayerJettison, SimEvent podEjected"
  - phase: 24-04
    provides: "combat.hold, economy.pods on the probe in flight"
  - phase: 24-09
    provides: "the in-flight F5 manifest page"
provides:
  - "Actions jettison (Shift+D) and rotateCargo (Shift+R); a plain and a Shift-required action may share a code"
  - "Held Shift chords in the keyboard state, and jettison in frame()"
  - "src/app/jettison-guard.ts: createJettisonGuardState, stepJettisonGuard, recordJettison"
  - "ctx.core.jettisonGuard, reset at launch, at docking and on Load"
  - "isHoldLocked and isPlayerPodEjected exported from src/sim/combat/jettison.ts"
  - "podEjected, jettisonRefused and cargoRotated routed to the HUD (30 routed kinds, 13 reserved)"
affects: [24-12, 24-13]

actuals:
  tokens: 10212
  tasks: 3
  commits: 5
plan_head_before: f4dea1fd1c3f28d8aca283e198bd8842615e339e
plan_head_after: f50a92f54dc68edc1582cbaba7c5b82f7c1b8fcc

tech-stack:
  added: []
  patterns:
    - "A confirmation lives in the app layer as a pure function on sim ticks, and the sim receives only the confirmed request"

key-files:
  created:
    - src/app/jettison-guard.ts
    - tests/app/jettison-guard.test.ts
    - tests/app/session/jettison-flow.test.ts
    - tests/e2e/jettison.spec.ts
  modified:
    - src/input/actions.ts
    - src/input/bindings.ts
    - src/input/keyboard.ts
    - src/app/session/sim-driver.ts
    - src/app/session/event-router.ts
    - src/app/session/context.ts
    - src/app/session/save-controller.ts
    - src/app/game-session.ts
    - src/sim/combat/jettison.ts
    - src/sim/events.ts
    - README.md
    - CHANGELOG.md
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "Ask for a second Shift+D before a jettison (D-04, FIDELITY E-355, PROJECT.md Key Decisions)"
  - "The guard tests the sim's own speed limit (isHoldLocked), not torus.engaged"
  - "At torus speed the guard refuses by itself and forwards nothing, so a ship that slows down within a frame cannot dump unconfirmed"

patterns-established:
  - "Two actions may share a key when exactly one of them needs Shift"

requirements-completed: []

coverage:
  - id: D1
    description: "The first Shift+D asks and dumps nothing; the second within 3 s throws the index-0 pod out and the HUD names it"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/app/session/jettison-flow.test.ts#should ask first and throw the next pod out on the second press"
        status: pass
      - kind: e2e
        ref: "tests/e2e/jettison.spec.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The 3 s and 10 s windows at their boundaries, the held key, the empty hold and the refusal at torus speed"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/app/jettison-guard.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Shift+R rotates once per press and names the next commodity; R alone still idents"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/app/session/jettison-flow.test.ts#choosing the next pod with Shift+R"
        status: pass
      - kind: unit
        ref: "tests/input/chord-keys.test.ts#the Shift chords of the cargo keys"
        status: pass
    human_judgment: false
  - id: D4
    description: "A launch, a dock and a Load ask for the confirmation again"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/app/session-order.test.ts#asks for a jettison confirmation again after"
        status: pass
      - kind: unit
        ref: "tests/app/session/save-controller.test.ts#a Load asks for a jettison confirmation again"
        status: pass
    human_judgment: false

duration: 65min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 11: Jettison keys, confirmation and messages Summary

**Shift+D jettisons the next cargo pod after a confirming second press, Shift+R chooses which commodity goes next, and the HUD shows Oolite's lines for both.**

## Performance

- **Started:** 2026-12-07T18:50:08Z
- **Completed:** 2026-12-07T19:55:12Z, of which about 35 minutes were `verify-full`
- **Tasks:** 3 of 3
- **Files changed:** 27 (this file not)

`actuals.tokens` is the changed lines without FIDELITY.md (40,849 characters / 4). `actuals.commits` does not include the commit of this file.

## Accomplishments

- `jettison` (D) and `rotateCargo` (R) need Shift. `isExemptPair` lets a plain and a Shift-required action share a code, so `ident` keeps R. Two Shift-required or two plain actions on one code still clash.
- The keyboard holds a Shift chord while both keys are down. It ends on the release of either, on blur, on a context change and on a pause.
- `stepJettisonGuard` runs once per rendered frame on sim ticks. A second press within 360 ticks confirms. The guard then forwards every press and every held frame up to 1,200 ticks after the last jettison.
- `podEjected` left the reserved kinds (14 to 13). It, `jettisonRefused` and `cargoRotated` are routed (27 to 30).
- The controls panel is built from `ACTION_IDS`, so both rows appear and `src/ui/controls.ts` did not change. This was checked in the source, not in the browser.

## Task Commits

1. **Task 1: Shift+D twice jettisons (tracer)** - `68a6093a` (feat). Its vitest list passed again after the commit (794 tests).
2. **Task 2: the whole guard, rotate and the lines** - `c5119d47` (test), `963f273a` (feat)
3. **Task 3: the browser spec** - `2f8fd2f8` (test)
4. Two comments reflowed - `f50a92f5` (style)

## Messages

| Line | Time | Repeat rule |
|---|---|---|
| Press Shift+D again to jettison [commodity]. | 3 s | Forced: every press that arms shows it |
| [commodity] ejected. | 3 s | Forced, as in Oolite (`PlayerEntity.m:5938`) |
| Cargo ejection system offline (speed too high). | 3 s | Posted on every frame of a held key; the queue's own 6 s repeat rule holds it back, as in Oolite |
| Ready to eject [commodity]. | 3 s | The queue's 6 s rule, as in Oolite |

`jettisonRefused` with the reason `cap` prints nothing (FIDELITY E-354).

## TDD evidence

- **Task 2 RED:** 18 of 177 cases failed. Target: "should throw out a pod about every half second while the key is held". It failed on its assertion, with three pods left instead of one, because the guard had no confirmed window yet. Some guard cases failed for a missing name rather than a wrong answer: the case on the last pod calls `recordJettison`, which did not exist yet, and the empty-hold and slow-down cases read the new `refused` field.
- The classifier first rejected the record: Vitest's TAP output of the whole list holds multi-line diffs that it cannot parse. The target file was run again with the JUnit reporter (4 of 9 failed), and that unchanged report gave `RED_EVIDENCE_OK`.
- Several new cases passed already in RED: the 3 s boundary, the empty hold in the flow, the rebinding, the chord cases, the `cap` reason and the reset on Load, which Task 1 had added.
- **GREEN:** the guard, session, input and sim jettison tests, 1179 passed.

## FIDELITY

- **E-355** is new: the confirmation, against Oolite's dump on the first Shift+D.
- Seven rows that cite `src/app/session/event-router.ts` pointed at unrelated lines already at this plan's base. They now cite the code that each row describes.

No golden and no twin hash was re-pinned.

## Deviations from Plan

**1. [Rule 1 - Bug] The guard's `torus` input is the sim's speed test, not `torus.engaged`.** The sim locks the hold above 4 times the top speed. The drive can be engaged below that speed, and after it disengages the ship stays above it for a while. `isHoldLocked` is now shared by the sim and the guard.

**2. [Rule 1 - Bug] At torus speed a press is not forwarded.** The plan lets the sim refuse it. A ship that drops below the limit within the same frame would then dump an unconfirmed pod. The guard reports the refusal and the driver dispatches `jettisonRefused` to the router, so the player sees the same line.

**3. `holdEmpty` is not a separate input.** `commodity` is undefined for an empty hold, so the two cannot contradict each other.

**4. The driver posts the prompt, not the router.** The prompt is no sim event. `createSimDriver` has a new required `messages` dependency, which four test files now pass.

**5. The guard is also reset on Load,** because a Load replaces the tick that its windows count.

**6. The feedback from `podEjected` into the guard came with Task 2,** where the 10 s window first reads it, not with Task 1.

**7. `.planning/PROJECT.md` has a new Key Decisions row** for D-04. The FIDELITY contract requires every divergence to quote one.

**8. An extra test file, `tests/app/session/jettison-flow.test.ts`,** drives the real keyboard state, driver, sim, router and message queue together.

## Verification

- Local, in Docker: the tasks' test lists, `typecheck` and the full `lint` pass.
- `tests/contract/fidelity.test.ts` with `OOLITE_SRC` set to the 7437f22 tree passes. The tree under `/tmp/oolite-7437f22` was already there and was reused.
- Remote `tests/e2e/jettison.spec.ts` at `2f8fd2f8`, Chromium, three repeats: 3 passed.
- Remote `verify-full` at `f50a92f5`: exit 0 in 2,118 s. Its unit suite had 455 files passed and 1 skipped, 14,634 tests passed and 87 skipped; its browser suite had 188 Chromium tests passed, the new spec among them, and the 2 tests of the fault-seam run passed. This run is also the plan's full unit suite.
- The 20-seed NPC acceptance run was not run: nothing under `src/sim/npc`, `src/sim/world` or the NPC content changed.

## Known Stubs

None.

## Next Phase Readiness

- **24-12:** an NPC's `podEjected` already reaches the router, which ignores it unless the player owns the pod.
- LAW-06 stays open: plan 24-12 also declares it.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest`, `javascript-testing-expert` and `playwright-best-practices`.

## Self-Check: PASSED
