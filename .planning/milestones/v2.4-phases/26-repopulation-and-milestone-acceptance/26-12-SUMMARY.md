---
phase: 26-repopulation-and-milestone-acceptance
plan: 12
subsystem: app-session
status: complete
tags: [repopulation, session, test-flags, sim-driver, e2e, node-twin, WORLD-19, QUAL-12]

requires:
  - phase: 26-06
    provides: the repopulation clock and the step-options facts (population, repop)
  - phase: 26-08
    provides: the fire, its gates and the entity ceiling
  - phase: 26-10
    provides: the planet launches, the place of the first created group
  - phase: 26-11
    provides: the station's patrol, armed at the world's start
provides:
  - "TestFlags.repop: exactly repop=1 under ?test=1, else traffic and the AI both on"
  - "The sim driver hands the step the repopulator's content, one object per traffic content and layout"
  - "tests/e2e/repopulation.spec.ts and its Node twin tests/app/session/repop-session.test.ts"
affects: [26-13 (soak of the switched-on world), 26-16, 26-17 (CI timeout todo status note)]

actuals:
  tokens: 9900
  tasks: 2
  commits: 3
plan_head_before: 4399c82c38e4edad82d52190f1306e97d4f73eeb
plan_head_after: 071e7758b02c298214fe804ac975065ea2d39351

tech-stack:
  added: []
  patterns:
    - "A session Node twin that uses the session's own content load (loadSessionContent) and Continue, without the DOM"

key-files:
  created:
    - tests/app/session/repop-session.test.ts
    - tests/e2e/repopulation.spec.ts
  modified:
    - src/app/session/test-flags.ts
    - src/app/session/context.ts
    - src/app/session/sim-driver.ts
    - src/app/session/step-options.ts
    - tests/app/session/test-flags.test.ts
    - tests/app/session/sim-driver.test.ts
    - CHANGELOG.md

key-decisions:
  - "The twin's player rests 2,000 km off Onisqu's lanes, so it lives until the first created fire"

requirements-completed: [WORLD-19, QUAL-12]

coverage:
  - id: D1
    description: "Ordinary play repopulates with traffic and the AI on; a hook session only with repop=1; no URL changes ordinary play"
    requirement: WORLD-19
    verification:
      - kind: unit
        ref: "tests/app/session/test-flags.test.ts"
        status: pass
      - kind: integration
        ref: "tests/app/session/repop-session.test.ts#ordinary play"
        status: pass
    human_judgment: false
  - id: D2
    description: "The browser and its Node twin reach the same world hash at the first created fire"
    requirement: QUAL-12
    verification:
      - kind: integration
        ref: "tests/app/session/repop-session.test.ts#a continued flight with repop=1"
        status: pass
      - kind: e2e
        ref: "tests/e2e/repopulation.spec.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "A Continue starts a pristine repopulation clock and keeps the standing, the kills and the held pods"
    requirement: WORLD-19
    verification:
      - kind: integration
        ref: "tests/app/session/repop-session.test.ts#should arm a Continue's clock afresh"
        status: pass
    human_judgment: false

duration: 42 min (15:11:59Z to 15:54Z), about 24 min of it remote runs
completed: 2026-12-11
---

# Phase 26 Plan 12: Repopulation in ordinary play Summary

**Ordinary play now repopulates every 20 s, a `?test=1` session only with `repop=1`, and a browser spec and its Node twin agree on the world hash at the first fire that creates ships.**

## Accomplishments

- `parseTestFlags` returns `repop`: exactly `repop=1` with the hook, otherwise traffic and the AI both on (T-26-19).
- The sim driver passes the traffic content's records, the role-to-AI table and the live layout to `buildStepOptions`. The object is cached, so the rates are derived once per system and layout and not at 120 Hz.
- The twin and the spec share their constants: `FIRST_CREATED_FIRE_TICK` 8565, hash `647b38b4`, 101 live entities before the fire and 104 after it.
- The CHANGELOG has the entry.

## The fires at Onisqu

The first created fire is the fourth, within the plan's ten, so the thirty-fire fallback was not needed.

| Fire | Tick | Gates whose draw passed |
| ---- | ---- | ----------------------- |
| 1 | 1362 | none |
| 2 | 3763 | none |
| 3 | 6164 | none |
| 4 | 8565 | 19 (light pirate packs, at the planet): created, 3 ships |

The same session without `repop=1` has hash `c38eece1` at tick 8565, measured with `src/` of the base commit 4399c82c.

## Task Commits

1. **Task 1: a repop=1 session fires the repopulator, and its twin agrees (tracer)**: `e7bd384e` (test), `9800fa44` (feat)
2. **Task 2: ordinary play, Continue and the CHANGELOG**: `071e7758` (feat)

## TDD Gate Compliance

| Task | RED commit | RED failure | Classifier | GREEN commit |
| ---- | ---------- | ----------- | ---------- | ------------ |
| 1 | `e7bd384e` | `parseTestFlags("?test=1&repop=1").repop` is undefined where true was expected | RED_EVIDENCE_OK | `9800fa44` |
| 2 | none | none: the tests came after the behaviour | not run | `071e7758` |

- **Task 1:** the RED covers the flag only. The session test, the sim driver tests and the spec were written after the implementation. An exploratory run of the same session before it showed the clock at rest with `repop=1`.
- **Task 2 has no RED.** Task 1's flag rule already turns ordinary play on, so the tests had nothing left to fail on. Their first run did fail, but from a mistake in the test (`advanceTicks` does nothing without the manual clock). As a substitute, with the no-hook rule mutated to `false`, the two ordinary-play tests and the Continue test fail; the two traffic-off tests pass either way.
- **Tracer gate:** passed. The spec passed on the remote on `9800fa44`; the local tests had passed on the same content just before that commit. Writing Task 2's tests began while the spec was still running.

## Verification

Remote (`wegolite-remote-run.sh`), every run on `071e7758`:

| Command | Result |
| ------- | ------ |
| `run --rm test` (full suite) | exit 0: 16779 passed, 174 skipped (516 s) |
| `run --rm verify` | exit 0: unit tests as above, 28 browser tests passed (744 s) |
| `run --rm e2e`: repopulation, traffic, docking-traffic, law-journey | exit 0: 9 passed (193 s) |

Local (Docker, this worktree):

| Command | Result |
| ------- | ------ |
| `vitest run tests/app/session` | 1160 passed |
| `typecheck` | exit 0 |
| `lint` (full, before Task 1's commit; `verify` covers the final commit) | exit 0 |

**No hash moved and no pin was changed.** No threshold, detector or golden was touched.

**The spec's time against its budget** (todo `2026-11-16-ci-e2e-timeout-margins.md`): 14.0 s alone and 17.8 s beside another spec, on the remote, of a 300 s budget (6 %). Single waits were not timed, and the spec has not run on GitHub's slower runner yet.

## Deviations from Plan

**1. [Rule 3 - Blocking] `src/app/session/context.ts` is not in the plan's file list**

- The session's default flags need the new required field to compile.
- **Commit:** `9800fa44`

**2. [Rule 2 - Test] Two tests added to `sim-driver.test.ts`, not in the plan's file list**

- They hold the cache (one facts object until the layout changes) and the cases that give no facts. `step-options.test.ts` is in the list and was not edited: it already covers the facts.
- **Commit:** `9800fa44`

**3. [Rule 1 - Stale text] The Unreleased CHANGELOG promised repopulation for later**

- The sentence "Ships destroyed or docked are not replaced yet ... repopulation comes in a later release." is now false and was removed.
- **Commit:** `071e7758`

## Notes

- A Continue keeps the save's epoch, so its world seed, and with it the arming tick, is the one the saved leg's world had. The clock starts again from zero; it does not draw a new first fire.
- The Node twin takes 26 to 46 s per long run (102 s for the file in the remote full suite), because 101 ships fly for 8565 ticks, twice.

## Requirements

WORLD-19 and QUAL-12 are not ticked in REQUIREMENTS.md: later plans of this phase carry them too, and the orchestrator settles them.

## Known Stubs

None.

## Threat Flags

None: the URL parameter is T-26-19, whose mitigation is in place and tested.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer, vitest, playwright-best-practices.

## Self-Check: PASSED

Both created files exist, the three commits are in the branch's history, and each remote log carries `exit=0` and `snapshot=071e7758`.
