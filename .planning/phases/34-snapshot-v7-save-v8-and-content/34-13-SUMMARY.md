---
phase: 34-snapshot-v7-save-v8-and-content
plan: 13
subsystem: testing
tags: [playwright, first-load, budget, missile, exhaust, performance]

requires:
  - phase: 34 plan 11
    provides: the missile catalogue, the two models, their textures and the exhaust texture
  - phase: 34 plan 12
    provides: the final content of the phase, which the measured total belongs to
provides:
  - "missileAssetPaths: the seven paths no first load may request, checked against the compiled catalogue"
  - "A missile case in the traffic-off and in the traffic-on cold-start check"
  - "The first-load figures of Phase 34 in docs/PERFORMANCE.md"
affects: [34-14, phase-35, phase-41]

estimate:
  tokens: 30000
  tasks: 1
actuals:
  tokens: 2619
  tasks: 1
  commits: 2
plan_head_before: 590186431797b66a90b4d3efe149b9d944df8f16
plan_head_after: 00ac441ba820ce788963786fb37891ba3f73ec17

tech-stack:
  added: []
  patterns:
    - "A list of forbidden request paths checks itself and throws, so an empty or changed list cannot pass"

key-files:
  created:
    - tests/e2e/helpers/missile-assets.ts
  modified:
    - tests/e2e/budget.spec.ts
    - tests/e2e/traffic.spec.ts
    - docs/PERFORMANCE.md

key-decisions: []

requirements-completed: [DATA-19]

coverage:
  - id: D1
    description: "A cold start with traffic off requests no missile model, missile texture or exhaust texture, and the check fails when one is requested"
    requirement: DATA-19
    verification:
      - kind: e2e
        ref: "tests/e2e/budget.spec.ts#a cold start to the first in-flight frame stays under the first-load bytes ceiling"
        status: pass
    human_judgment: false
  - id: D2
    description: "The same with traffic on, up to the first in-flight frame"
    requirement: DATA-19
    verification:
      - kind: e2e
        ref: "tests/e2e/traffic.spec.ts#a traffic-on cold start requests no NPC model before the prefetch trigger"
        status: pass
    human_judgment: false
  - id: D3
    description: "The first-load totals stay under the unchanged ceiling and are recorded in docs/PERFORMANCE.md"
    requirement: DATA-19
    verification:
      - kind: e2e
        ref: "both cold-start tests, annotations first-load-bytes and first-load-bytes-traffic-on"
        status: pass
    human_judgment: false

duration: 36min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 13: Missile Assets Stay out of the First Load Summary

**Both cold-start browser checks now fail when a missile model, a missile texture or the exhaust texture is requested, and the first load of the phase's final content is 9,018,019 bytes with traffic off and 9,051,858 with traffic on, under the unchanged 9,437,184-byte ceiling.**

## Performance

- **Started:** 2026-12-23T19:11:47Z
- **Completed:** 2026-12-23T19:47:35Z
- **Tasks:** 1
- **Files modified:** 4
- **Start commit (`$START`):** `590186431797b66a90b4d3efe149b9d944df8f16`

## What was measured

| Measure (snapshot `f7065680`) | Bytes | Below the ceiling |
|---|---|---|
| Cold start, traffic off | 9,018,019 | 419,165 |
| Cold start, traffic on, no prefetch | 9,051,858 | 385,326 |
| The seven files that are not loaded (on disk) | 372,553 | |

Against plan 27-09 the cold start grew by 17,759 bytes (off) and 19,040 (on). Phase 34 itself added 1,919 bytes to the entry chunk and, with traffic on, 1,467 to the NPC catalogue chunk, as gzip sizes of builds with the same dependencies. About 3,300 bytes between the recorded growth and those builds are not traced; docs/PERFORMANCE.md says so.

## The mutation proof

A detached worktree at `/tmp/wegolite-34/mutation` with one throwaway commit (`d7ed39cd`, `void fetch("/models/missile.glb")` in `src/main.ts`) ran both specs on test-machine: exit 1, 2 failed, 6 passed. Only the two cold-start tests failed, each at the new assertion with `/models/missile.glb` in the received list:

- `tests/e2e/budget.spec.ts:573`: `Error: missile models, missile textures and the exhaust texture requested on a traffic-off cold start (D-14: none)`
- `tests/e2e/traffic.spec.ts:797`: `Error: missile models, missile textures and the exhaust texture requested before the first in-flight frame (D-14: none)`

The worktree is removed; `git worktree list` no longer shows it. The commit is on no branch and was not pushed.

## Verification

| Check | Result |
|---|---|
| Two browser specs on test-machine, list reporter, `f7065680` | exit 0, 8 passed |
| The same with the JSON reporter, `f7065680` | exit 0, 8 expected, 0 unexpected, 0 flaky |
| Two browser specs on test-machine, last commit `00ac441b` | exit 0, 8 passed |
| `verify` on test-machine, last commit `00ac441b` | exit 0, 990 s: 612 files passed and 1 skipped, 20,200 tests passed and 184 skipped; `sun-close-replay` 348 passed; browser smoke 34 passed; `assets:check` no differences |
| `tests/guards` and `ships-missiles.test.ts`, local, before the first commit | 51 files, 746 tests passed |
| `typecheck`, local, before the first commit (the second commit changes only documentation) | exit 0 |
| `lint` with the Prettier check, local, at the content of the last commit | passed |
| `rg -c missileAssetPaths` in each spec | 2 and 2 |
| Texture names in the helper; `Phase 34` in docs/PERFORMANCE.md | 5; 2 |
| Ceiling constant | not touched; `budgets.ts` is unchanged |

D-15, the 60 % rule, from the JSON run: the traffic-off case took 26.9 s of its 420 s timeout (6 %), the traffic-on case 118.2 s of 900 s (13 %).

## Task Commits

1. **Task 1: the missile case of both cold starts** - `f7065680` (test)
2. **Task 1: the figures** - `00ac441b` (docs)

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None in the code. One addition to the measurement: to say where the growth comes from, the bundles of three commits were built in scratch copies under `/tmp/wegolite-34/` and compared chunk by chunk. The copies are removed.

## Issues Encountered

No advisor model was available to this executor, so none was consulted.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- **Phase 35:** when the missile prefetch lands with traffic on, it starts while docked, before the first in-flight frame. The new traffic-on case then fails by design and must become "none before the prefetch trigger", as plan 21-11 did for the NPC models; the missile bytes must also leave the measured total. The lazy-chunk pattern for `ships-missiles` and `ships-missile-hulls` is still owed there (rule (k) of `v26-seams-tripwire.test.ts`).
- **Phase 41:** the exhaust texture is in the same list, so its first loader meets the same check.
- A changed missile texture name or a third missile makes `missileAssetPaths` throw; its expected list is then edited by hand.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*

## Self-Check: PASSED

- FOUND: tests/e2e/helpers/missile-assets.ts
- FOUND: commits f7065680, 00ac441b
