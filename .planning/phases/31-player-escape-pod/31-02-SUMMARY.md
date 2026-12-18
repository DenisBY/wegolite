---
phase: 31-player-escape-pod
plan: 02
subsystem: sim-docking
tags: [docking, enterDocked, guard, fidelity, byte-neutral]
requires: []
provides:
  - "enterDocked(state, layout, via, clockDelta) in src/sim/dock/enter.ts, the one docked entry"
  - "tests/guards/docked-entry.test.ts, the guard that only the docking entry and the save restore set the docked mode"
affects: [31-03, 31-04]
actuals:
  tokens: 4200
  tasks: 2
  commits: 2
plan_head_before: 1d4b84fc3c9f26648f59cb7f0dee6d4af57c9f60
plan_head_after: 767c077d
tech-stack:
  added: []
  patterns: ["one docked entry for manual, computer and rescue dockings", "producer guard over comment-stripped src"]
key-files:
  created:
    - src/sim/dock/enter.ts
    - tests/sim/dock-enter.test.ts
    - tests/guards/docked-entry.test.ts
  modified:
    - src/sim/dock/step.ts
    - src/sim/dock/computer.ts
    - FIDELITY.md
key-decisions:
  - "The save restore keeps its own docked assignment (allowed by the guard): a restore is not a docking"
  - "enterDocked also clears FlightState.doppelgangerId; byte-neutral because no docking path sets it today"
requirements-completed: [DEATH-09]
coverage:
  - id: D1
    description: "The manual capture and the docking computer set the docked state through one enterDocked helper, byte-neutrally"
    requirement: DEATH-09
    verification:
      - kind: unit
        ref: "tests/sim/dock-enter.test.ts"
        status: pass
      - kind: integration
        ref: "docker compose run --rm test on the remote: 553 files passed, 1 skipped (docking tests, goldens, tick-parity hash unchanged)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A guard fails on any docked-mode assignment outside enter.ts and the save restore, naming D-12"
    requirement: DEATH-09
    verification:
      - kind: unit
        ref: "tests/guards/docked-entry.test.ts"
        status: pass
    human_judgment: false
duration: 60min
completed: 2026-12-18
status: complete
---

# Phase 31 Plan 02: The one docked entry Summary

**`enterDocked` in `src/sim/dock/enter.ts` is the single setter of the docked state for the manual capture and the docking computer, guarded by a D-12 producer test, with no hash moved.**

## Performance

- **Duration:** about 60 min (most of it waiting on the full suite on the remote)
- **Started:** 2026-12-18T19:04:11Z
- **Tasks:** 2
- **Files modified:** 6 (3 created, 3 modified)

## Accomplishments

- `enterDocked(state, layout, via, clockDelta)` holds the block the two dockings duplicated (mode, rates, impulse, drift, dock-mouth pose, torus reset, `dockArmed`, clock advance, `dockCount`, hyperspace-attempt reset), adds `doppelgangerId = NO_ENTITY`, and returns the single `docked` event. `DockVia` is `Extract<SimEvent, { kind: "docked" }>["via"]`, so the union is unchanged.
- `stepDocking` (capture) calls it with `manual` and 0; `dockWithComputer` calls it with `computer` and `DOCK_COMPUTER_CLOCK_DELTA`. The in-flight gates and refusals are untouched.
- `tests/sim/dock-enter.test.ts` pins the contract including via `escapePod` with 43,200 s (the rescue's first caller) and the manual 0 case.
- `tests/guards/docked-entry.test.ts` fails with D-12 on `.mode = "docked"` anywhere in `src/**` except `enter.ts` and `src/persistence/autosave.ts`; its doc names the two blind spots (a literal built from a variable, an object literal or spread such as `initFlightState`).
- FIDELITY rows E-218 (`step.ts:237` to `:217`, the straddle branch's `if (octreeContact) return [];`) and E-12 (`:163` to `:201`, `state.dockArmed = true;`) re-pointed.

## Task Commits

1. **Task 1: enterDocked and the two callers** - `7540632e` (refactor)
2. **Task 2: the docked-entry guard** - `767c077d` (test)

## Files Created/Modified

- `src/sim/dock/enter.ts` - the one docked entry
- `src/sim/dock/step.ts`, `src/sim/dock/computer.ts` - call it; unused imports dropped
- `FIDELITY.md` - E-12 and E-218 cites
- `tests/sim/dock-enter.test.ts`, `tests/guards/docked-entry.test.ts` - contract and guard

## Decisions Made

None beyond the plan: the restore stays outside the helper, and the `doppelgangerId` reset lives in the helper.

## Deviations from Plan

None - plan executed exactly as written. The local run of `tests/sim`, `tests/golden` and tick-parity timed out at the 590 s command limit under shared Docker load; the same files ran in the full remote suite instead (see below).

## Verification

- Local: `tests/sim/dock-enter.test.ts`, `tests/sim/dock-computer.test.ts`, `tests/contract/fidelity.test.ts`, `tests/guards` (50 files, 719 passed) before the guard test existed; the two new test files pass (9 tests); `lint` and `typecheck` exit 0.
- Remote, on the committed HEAD: `wegolite-remote-run.sh run --rm test` exited 0, 553 test files passed, 1 skipped. No golden, twin or tick-parity hash moved.
- Guard mutations: with the `doppelgangerId` reset dropped the helper's case failed; with `autosave.ts` removed from the allow-list the tree case failed.
- Acceptance lines of both tasks reproduced as written (`enter.ts` the only `.mode = "docked"` file in `src/sim`; both callers use `enterDocked(`; no `autopilot` token; the E-218/E-12 check prints 1 with `n=217`, `m=201`); the PLAN_START preservation gate exits 0.
- No `verify` and no NPC acceptance run: only `src/sim/dock` and tests changed.

## Issues Encountered

None.

## Known Stubs

None.

## Threat Flags

None.

## Self-Check: PASSED

Created files present (`src/sim/dock/enter.ts`, `tests/sim/dock-enter.test.ts`, `tests/guards/docked-entry.test.ts`); commits `7540632e` and `767c077d` are ancestors of HEAD.
