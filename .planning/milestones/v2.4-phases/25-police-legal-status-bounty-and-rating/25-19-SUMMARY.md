---
phase: 25-police-legal-status-bounty-and-rating
plan: 19
subsystem: sim-ai-comms
tags: [priority-ai, comms, world-view, fidelity, law, gap-closure, G-25-2]
gap_closure: true
gap_ids: [G-25-2]

requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: "communicate and its comms windows (plan 23-15), the queued AI event delivery (D-16, D-21)"
  - phase: 25-police-legal-status-bounty-and-rating
    provides: "the offence broadcast to the police (plan 25-11), the police tree on populated ships (plan 25-15)"
provides:
  - "WorldView.commsClockStart: the AI comms clock's reading at the view's tick 0 (60 s in every production view, 0 in every hand-built test view)"
  - "A fresh AI's comms are never held back at the start of a world (launch, arrival, in-flight Continue), as in Oolite"
  - "FIDELITY E-303 rewritten as a faithful row; E-300 residual (4), comms heard late, pinned by a test"
affects: [phase-25-reverification, uat-test-2, 25-20]

actuals:
  tokens: 109000
  tasks: 3
  commits: 4
plan_head_before: eb83dac18d63a7aa773341e4af18b1e9f5be112a
plan_head_after: 7189b2e79d69a9960f7f2b4ff9f32849f91c2514

tech-stack:
  added: []
  patterns:
    - "A clock offset carried by the view (commsClockStart) instead of a sentinel value in stored AI state, so the oracle replays keep their harness clock at 0"

key-files:
  created: []
  modified:
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/ai/priority/comms.ts
    - src/sim/ai/priority/state.ts
    - src/sim/ai/priority/behaviours.ts
    - tests/sim/combat/offence-broadcast.test.ts
    - tests/sim/world/comms.test.ts
    - tests/sim/world/view.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/npc/oracle-runner.ts
    - tests/sim/ai/priority/helpers.property.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - docs/PERFORMANCE.md

key-decisions:
  - "A fresh AI's comms are never held back at the start of a world (G-25-2): the production view starts the AI comms clock at 60 s (COMMS_CLOCK_START_TICKS), the oracle replays and the other hand-built test views at 0"
  - "The queued commsMessageReceived (D-16) stays: several police ships inside one another's scanner range announce one offence in one tick, where Oolite shows one line; recorded as FIDELITY E-300 residual (4) with a pinned test, not ported"

patterns-established:
  - "A comms time is stored on the comms clock (tick + commsClockStart) as it is, with no clamp; writeEntry refuses an out-of-domain reading"

requirements-completed: [AI-05, LAW-01]

coverage:
  - id: D1
    description: "A police ship that sees the player fire on a clean ship two seconds into a world puts its offence line on the radio in the hit tick"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/combat/offence-broadcast.test.ts#should put the police ship's offence line on the radio in the hit tick two seconds into a world (G-25-2)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The UAT test 2 scene leaves the player at 15 (7 | 8) with the offence and distress lines on the radio"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/combat/offence-broadcast.test.ts#should leave the player at 15 with the offence and distress lines on the radio after a burst at a trader that calls for help (UAT test 2, G-25-2)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The comms windows still hold after a real send (1 199 ticks held, 1 200 sent) and a world's tick 0 sends a priority 2 call; every oracle comms replay unchanged"
    requirement: AI-05
    verification:
      - kind: unit
        ref: "tests/sim/world/comms.test.ts#a distress call from communicate (tracer, D-09)"
        status: pass
      - kind: integration
        ref: "docker compose run --rm test npx vitest run tests/sim/ai/priority (every replay, 36 files, 1527 tests with the Task 1 set)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Three police ships in one another's scanner range put three offence lines on the radio (E-300 residual (4) pinned)"
    requirement: AI-05
    verification:
      - kind: unit
        ref: "tests/sim/combat/offence-broadcast.test.ts#should put three offence lines on the radio, one per police ship, where Oolite shows one"
        status: pass
    human_judgment: false
  - id: D5
    description: "The police line on the radio in the browser right after a Continue (UAT test 2 re-test, with the expectation corrected to Offender (15))"
    verification: []
    human_judgment: true
    rationale: "UAT re-test of test 2 by the owner in the live app; the twin and the traffic-on browser specs prove the sim, not what the player sees on the HUD"

duration: 47min
completed: 2026-12-10
status: complete
---

# Phase 25 Plan 19: No comms held at the start of a world (G-25-2) Summary

**`WorldView.commsClockStart` (60 s in every production view) puts the AI comms clock past every Oolite comms window at a world's tick 0. A police ship's offence line now reaches the radio in the first seconds after a launch, an arrival or a Continue, as in Oolite. E-303 is now a faithful row, and the queued-delivery residual is pinned as E-300 (4).**

## Performance

- **Duration:** about 47 min
- **Started:** 2026-12-10T13:15:32Z
- **Completed:** 2026-12-10T14:02:40Z
- **Tasks:** 3 of 3
- **Files modified:** 17

## Accomplishments

- `communicate` and `noteCommsHeard` read and store the comms clock (`tick + commsClockStart`). The production view (`createWorldView`) sets `COMMS_CLOCK_START_TICKS` = 60 s, so the constructor's `lastCommSent` and `lastCommHeard` of 0 never hold a message back. Oolite does the same with `clock.adjustedSeconds` (`oolite-priorityai.js:58-59`, `:346-365`).
- Every hand-built test view sets `commsClockStart: 0`: the oracle replay view `fakeView` and the four others the plan listed. Every oracle replay matches unchanged (`trader/comms-windows`, `group/distress`, `police/offence-comms-priority`).
- The UAT scene gives Offender (15), from 7 | 8. Both the offence line and the trader's distress line reach the radio in the hit tick.
- FIDELITY E-303 is now a faithful row. E-300 gains residual (4), comms heard late, with its scanner-range condition, and a test pins its count of three lines. There is a PROJECT.md Key Decisions row and a CHANGELOG `Fixed` entry.
- The remote gates are green. No pinned hash, golden or tick moved. The soak listener was measured again under D-09: no flood.

## Task Commits

1. **Task 1 (tracer): offence line in a world's first seconds.** RED `1738805b` (test), GREEN `7bc60529` (fix).
2. **Task 2: residual (4) pinned and records rewritten.** `68076186` (test plus records).
3. **Task 3: remote gates and the D-09 soak re-measure.** `7189b2e7` (docs).

## TDD gate (Task 1)

- **RED** `1738805b`: the target test failed on its comms assertion: no `commsMessage` in the hit tick (`expected [] to deep equally contain { from: 130, key: "oolite-comms-offenceDetected" }`).
  - The UAT-scene test passed its status-15 assertion and failed on the missing lines.
  - In comms.test, the tick-0 case and the 1 200-tick case failed. The 1 199-tick case passed at HEAD for the wrong reason, as the plan expected: the comms-clock seed reads as a negative elapsed time there.
  - In view.test, the member set and the three `commsClockStart` cases failed.
  - Classifier: `gsd-tools check tdd-red-evidence` gave `RED_EVIDENCE_OK` (`target_test_failed`, JUnit format, 8 failing of 198).
  - Semantic assessment: the target ran and failed on the planned assertion, for the intended reason (the start-of-world hold).
  - Why JUnit: Vitest's TAP reporters write multi-line YAML `expected:` values, which the classifier rejects as malformed TAP. The JUnit report of the same run is the evidence.
  - The RED commit fails typecheck: `commsClockStart` was already in `VIEW_MEMBERS` before the interface had the member. Vitest still loads and runs it, and GREEN fixes it.
- **GREEN** `7bc60529`: all targeted suites pass: 36 files and 1527 tests, including every replay under `tests/sim/ai/priority`. Typecheck and lint are clean.
- **Tracer gate:** `<verify>` has only `<automated>` checks and the mode is end-of-phase, so the verify was re-run. It passed, and the plan moved on to Task 2.

## Remote runs (Task 3)

| Command (through `~/.claude/scripts/wegolite-remote-run.sh`) | Snapshot | Result | Elapsed |
| --- | --- | --- | --- |
| `run --rm test` (full unit suite) | `68076186` | exit 0; 487 files passed, 1 skipped; 16 361 tests passed, 173 skipped | 513 s |
| `run --rm test npm run test:acceptance` | `68076186` | exit 0; 21/21 | 95 s |
| `run --rm test npm run test:acceptance:collisions` | `68076186` | exit 0; 21/21 | 97 s |
| `run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/traffic.spec.ts tests/e2e/law-journey.spec.ts tests/e2e/combat.spec.ts tests/e2e/anarchy.spec.ts tests/e2e/population-anarchy.spec.ts"` | `68076186` | exit 0; 10 passed (the populated Node=browser pin included) | 254 s |
| `run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "listener run"` | `68076186` | exit 1 on the frozen `d28OutsideShape` check only (see below) | 952 s |

The final HEAD `7189b2e7` differs from the gated snapshot `68076186` only by `docs/PERFORMANCE.md`. No code changed after the gates, so they were not rerun.

**Moved pins:** none.
- `POPULATED_AI_HASH` stays `d12b7c97`. The local tick-parity file passed 32/32, and the browser twin in `traffic.spec.ts` passed on the remote.
- No other hash, golden or attack tick failed in the full suite.
- `tests/app/session/tick-parity.test.ts` and `tests/e2e/traffic.spec.ts` are unchanged, so no A/B or consensus was needed.
- `git diff --exit-code a7066e29 -- tests/oracles` exits 0.

**D-09 soak listener (`SOAK-REPORT`):**
- Comms: `comms.total` 1 (the pirate demand at tick 2707), `comms.maxInWindow` 1. No flood.
- Run: 433 890 ticks, peak 164 live, mean `stepSim` 2.14 ms, p99 3.27 ms, 21 ships destroyed, final hash `daf6ec0a` (it was `db51b3af` in plan 25-15).
- Only failure: `d28OutsideShape` = 1, trader 101 on docking stage 7. This is the frozen check plan 25-15 already recorded failing (its listener also had a trader on stage 7), not this plan's.
- The soak's final hash is not a pinned value, so its change is recorded and not re-pinned. The change is expected: stored comm times are now comms-clock readings, and messages are no longer held at the world's start.
- The sentence is in docs/PERFORMANCE.md under "Phase 25 populated soak with the law".

## Files Created/Modified

- `src/sim/world/view.ts`: the required member `commsClockStart` and its doc.
- `src/sim/world/view-impl.ts`: the exported `COMMS_CLOCK_START_TICKS` (60 × `TICKS_PER_SECOND`), set in `createWorldView`.
- `src/sim/ai/priority/comms.ts`: the "Times:" paragraph, the private `commsClock` helper, and `secondsSince`, `communicate` and `noteCommsHeard` on the comms clock (no clamp).
- `src/sim/ai/priority/state.ts`, `src/sim/ai/priority/behaviours.ts`: doc-only changes (comms-clock readings; `clockSeconds` is the world-tick clock).
- The five hand-built test views: `commsClockStart: 0`.
- `tests/sim/world/view.test.ts`: `VIEW_MEMBERS` and the 60 s production start.
- `tests/sim/world/comms.test.ts`: the tick-0 send, and the 1 199/1 200-tick hold after a real send seeded from `COMMS_CLOCK_START_TICKS`. This replaces the test that rested on the constructor's 0.
- `tests/sim/combat/offence-broadcast.test.ts`: the G-25-2 regression, the UAT scene and the residual (4) pin.
- `FIDELITY.md`: E-303 is faithful, citing `comms.ts:244`; E-300 residual (4); re-pointed citations.
- `.planning/PROJECT.md`, `CHANGELOG.md`, `docs/PERFORMANCE.md`: the records.

## Decisions Made

- I added no assertion on the exact tick or order of the trader's distress line beyond "in the hit tick". The debug session measured both status writes and both lines in that tick, and Oolite runs both handlers inside the hit's own update.
- The residual test expects the three lines in ascending id order. Here that is also the order of distance from the player, which is the order the offence broadcast serves the officers in.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Re-pointed FIDELITY citations that the plan's own edits moved**
- **Found during:** Task 2
- **Issue:** inserting the import, the constant and the docs shifted lines in `view-impl.ts` (by 13, or 14 past the new view member) and in `behaviours.ts` (by 4). Ten FIDELITY rows cited those lines: behaviours.ts:241, 526, 718 and view-impl.ts:206, 307, 744, 869, 1036, 1183, 1247.
- **Fix:** each citation was moved by the measured offset to the same source line, checked against `git show eb83dac1:<file>`. The executor brief requires this ("Re-point a cited `src` line when code moves").
- **Files modified:** FIDELITY.md
- **Committed in:** `68076186`

**2. [Plan wording] CHANGELOG entry in the Task 2 commit, not the fix commit**
- The project rule puts a user-visible change's CHANGELOG entry in the same commit as the change. The plan puts the entry in Task 2's records commit, and it was written there, one commit after the fix `7bc60529`.

**Total deviations:** 1 auto-fixed (blocking), 1 plan-directed ordering note.
**Impact on plan:** none on behaviour; the contract check passes with `OOLITE_SRC`.

## Issues Encountered

- Vitest's TAP reporters write multi-line YAML that the RED classifier rejects. The JUnit reporter of the same run was used instead (see the TDD gate).
- No other hand-built `WorldView` literal needed the member: the typecheck named none.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

- G-25-2 is closed in code. The UAT re-test of test 2 should expect Offender (15) and the police line on the radio (triage O1, orchestrator action). Plan 25-20 (G-25-4) follows in wave 2.

---
*Phase: 25-police-legal-status-bounty-and-rating*
*Completed: 2026-12-10*

## Self-Check: PASSED
