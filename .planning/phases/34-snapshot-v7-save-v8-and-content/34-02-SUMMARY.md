---
phase: 34-snapshot-v7-save-v8-and-content
plan: 02
subsystem: testing
tags: [vitest, escape-capsule, rescue, eject, crew]

requires:
  - phase: 32 (v2.5)
    provides: escape capsules, the abandonment, the crew record and the settlement at docking
  - phase: 33 (v2.5)
    provides: tests/helpers/staged-abandonment.ts
provides:
  - A case for an eject with a rescued crew aboard (no pay, no rescue line, empty manifest)
  - A case that follows one crew from a staged abandonment through the scoop to the pay
  - Two cases that pin the launch point as the destination of a relaunched capsule
  - 240 s per case in tests/sim/world/ai-cadence.test.ts
affects: [35, 36, 38, eject, hold, capsule, settlement]

actuals:
  tokens: 3440
  tasks: 3
  commits: 4
plan_head_before: 74f48a636b73ecab90d2848c4b7dbe178e51dfe4
plan_head_after: b5bbe4b237c5074adef970d76329f10517d410cd

tech-stack:
  added: []
  patterns:
    - "A gap test is proven once by a scratch edit of the source that is undone and never committed"

key-files:
  created: []
  modified:
    - tests/sim/world/ai-cadence.test.ts
    - tests/sim/world/npc-dump-capsule.test.ts
    - tests/sim/world/salvager-death-capsule.test.ts
    - tests/app/session/escape-pod-flow.test.ts
    - tests/app/session/event-router-rescue.test.ts
    - .planning/todos/completed/2026-12-22-v2.5-test-gaps.md

key-decisions:
  - "The session of escape-pod-flow.test.ts now carries the comms and the galaxy: without them no rescue line can appear, and the assertion that there is none would prove nothing"
  - "The player closes on the abandoned capsule at 40 m/s, not slowly: the capsule's own AI steers away, and at 10 and 20 m/s the scoop never reached it"

requirements-completed: [QUAL-20]

coverage:
  - id: D1
    description: "An eject with a rescued crew aboard loses the crew: same credits, no rescue line, hold cargo reported lost, empty manifest"
    requirement: QUAL-20
    verification:
      - kind: integration
        ref: "tests/app/session/escape-pod-flow.test.ts#should lose the crew with the ship: no pay, no rescue report and no tonne of slaves"
        status: pass
    human_judgment: false
  - id: D2
    description: "The crew of a real abandonment is scooped and paid for unchanged"
    requirement: QUAL-20
    verification:
      - kind: integration
        ref: "tests/app/session/event-router-rescue.test.ts#should pay for exactly the crew that abandoned its ship, once the player has scooped its capsule and docked"
        status: pass
    human_judgment: false
  - id: D3
    description: "A capsule relaunched by an NPC dump or by a salvager's death has its launch point as its destination"
    requirement: QUAL-20
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-dump-capsule.test.ts#should give it its launch point as its destination"
        status: pass
      - kind: unit
        ref: "tests/sim/world/salvager-death-capsule.test.ts#should give the capsule its launch point as its destination"
        status: pass
    human_judgment: false
  - id: D4
    description: "The AI cadence test allows 240 s per case"
    verification:
      - kind: unit
        ref: "tests/sim/world/ai-cadence.test.ts (full suite on the test machine)"
        status: pass
    human_judgment: false

duration: 52min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 02: Test Gaps of v2.5 Summary

**Four new cases catch a paid crew after an eject, a crew changed or lost between abandonment and pay, and a relaunched capsule that heads for the witchpoint; the AI cadence test has 240 s per case**

## Performance

- **Duration:** 52 min, most of it the queue and the run on the test machine
- **Started:** 2026-12-23T12:46Z
- **Completed:** 2026-12-23T13:38Z
- **Tasks:** 3
- **Files modified:** 5 test files, 1 todo moved
- **Start commit (`$START`):** `74f48a636b73ecab90d2848c4b7dbe178e51dfe4`

## Accomplishments

- Gap 1: an eject with an insured crew in the hold pays nothing, shows no rescue line, says the hold cargo is lost and adds no slave tonne.
- Gap 2: the capsule that a trader launches under a staged laser hit is scooped in the same world, and the docking pays 5000 decicredits for exactly that crew.
- Gap 3: both relaunch paths (an NPC's dump, a salvager's death) are pinned to the launch point.
- `TIMEOUT_MS` of `ai-cadence.test.ts` went from 120 s to 240 s in the first commit, and the todo is closed.

## Task Commits

1. **Task 1: timeout** - `1d6d917b` (test)
2. **Task 1: destination of a relaunched capsule** - `957f2b9c` (test)
3. **Task 2: eject with a rescued crew aboard** - `d595f18f` (test)
4. **Task 3: one crew from abandonment to pay, todo closed** - `b5bbe4b2` (test)

## Scratch Proofs

Each edit of `src/` was made once, run, undone and never committed; `git diff --quiet HEAD -- src` exited 0 afterwards.

| Break | File | First failing line |
|-------|------|--------------------|
| `spawnCapsule` sets the witchpoint as destination | `npc-dump-capsule.test.ts` | `AssertionError: expected { x: +0, y: +0, z: +0 } to deeply equal { x: 10000000, …(2) }` |
| the same edit | `salvager-death-capsule.test.ts` | `AssertionError: expected { x: +0, y: +0, z: +0 } to deeply equal { x: 999947.2331820442, …(2) }` |
| `ejectEscapePod` keeps the pods that carry a crew | `escape-pod-flow.test.ts` | `AssertionError: expected { credits: 6250, …(2) } to deeply equal { Object (credits, rescue, ...) }` (the diff also shows the rescue line) |
| `launchCapsule` gives the capsule a crew with another seed | `event-router-rescue.test.ts` | `AssertionError: expected { …(2) } to deeply equal { …(2) }` (`Onalso Wilkiner` in place of `Leitceus Denniling`) |
| the player's capture drops the crew | `event-router-rescue.test.ts` | `AssertionError: expected { kind: 'cargoScooped', …(4) } to deeply equal { kind: 'cargoScooped', …(5) }` |

In the third break the station line and the empty manifest still held; the credits and the rescue line are what caught it.

## Verification

- The four targeted files: 57 tests passed.
- `docker compose run --rm lint` and `docker compose run --rm typecheck`: exit 0.
- Full suite on the test machine, snapshot `b5bbe4b2` (the last code commit): exit 0 in 696 s. Main run 19709 passed, 184 skipped; second run 348 passed.
- `git diff --name-only $START..HEAD -- src` prints nothing. No golden, pin or hash literal moved.

## Decisions Made

- The expected pay and rescue line are literals. The pay follows from the crew's insurance of 500 (ten decicredits per credit, legal status 0). The name was worked out separately from Oolite's `descriptions.plist` with a scratch script of the legacy generator, and it matched.
- Before the scoop the case also asserts the crew's origin, legal status and insurance, which are the numbers the literals rest on.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] Comms and galaxy in the session of `escape-pod-flow.test.ts`**
- **Found during:** Task 2
- **Issue:** The file's session had neither, and then a settled crew shows no rescue line, so "no rescue line" would have held even with the behaviour broken.
- **Fix:** `createSession()` passes the committed comms and the galaxy the file already loads.
- **Verification:** the scratch break shows the rescue line in the diff; all 34 cases of the file pass.
- **Committed in:** `d595f18f`

**2. [Rule 3 - Blocking] The player closes at 40 m/s instead of slowly**
- **Found during:** Task 3
- **Issue:** The plan asks for the slow pose of `scoop-capsule.test.ts`. The abandoned capsule has a live shuttle AI, which avoids the ship: at 10 and 20 m/s nothing was scooped in 600 steps.
- **Fix:** 40 m/s, which scoops after 72 steps (30 m/s took 95). The pose is unchanged, and a comment gives the reason.
- **Committed in:** `b5bbe4b2`

**Total deviations:** 2 auto-fixed. **Impact:** both are in test code only.

## Issues Encountered

- The first commit of Task 2 (`99c8a5ab`) had a type error, which Vitest does not report. It was amended to `d595f18f` before the next commit.
- `compose.yaml` fixes the project name `wegolite`, so a worktree shares its network and volumes with the main checkout, where the dev server is running. `docker compose down --volumes` was therefore not run; every container of this plan ran with `--rm`.
- The first case of `ai-cadence.test.ts` took 88 s in this full run, the whole file 212 s.
- `.planning/STATE.md` still links the todo under `pending/`; that file belongs to the orchestrator.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Success criterion 5 of the phase is met. A later plan that changes the eject, the hold, the capsule or the settlement has these cases as its guard.
- The smaller optional items of the todo stay optional, as the plan says; no pending todo tracks them.

## Self-Check: PASSED

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*
