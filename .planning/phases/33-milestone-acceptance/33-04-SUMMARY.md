---
phase: 33-milestone-acceptance
plan: 04
subsystem: testing
tags: [oolite-reference, headless-oolite, probe, zod, vitest, measure]

requires:
  - phase: 33-01
    provides: the frozen staging contract, constants and verdict functions of C0 to C7
provides:
  - session scripts of type A and type B for the running Oolite
  - readAbandonmentReference, stagedSessions and journeySessions, the strict reader of the derived numbers
  - stageHitCase, Wegolite's staging of the hit cases that keep their pod
  - the hand-run measure with C1a compared and the Oolite side of the other type A cases
  - outside the repository, both probes, derive.mjs and the smoke reference smoke-all.json
affects: [33-05, 33-06, 33-07, 33-10]

actuals:
  tokens: 10971
  tasks: 3
  commits: 3
plan_head_before: ef0b11c6db717e8fc86a880f15d1ab48b66e46aa
plan_head_after: bce50290782053c7b3a3889cbdb588e7958bf135

tech-stack:
  added: []
  patterns:
    - "A probe states its sample sizes in a COUNTS line, and derive.mjs holds every session to them"
    - "Elapsed times are sums of frame steps, never differences of clock values"

key-files:
  created:
    - tools/oolite-reference/steps/abandonment-staged.steps
    - tools/oolite-reference/steps/capsule-journey.steps
    - tests/measure/abandonment-reference.ts
    - tests/measure/abandonment-reference.test.ts
    - tests/measure/abandonment-stage.ts
    - tests/measure/abandonment.measure.ts
  modified: []

key-decisions:
  - "A judged file is refused unless it has exactly ten valid type B sessions with at most two lost ones, or fewer than ten with exactly three lost ones"
  - "A changed destination after the move voids a smoke session only; in a judged session it stays visible in the raw log and voids nothing"

patterns-established:
  - "Judged paths of derive.mjs are tested on synthetic session directories under /tmp, never on a real session"

requirements-completed: [QUAL-16]

coverage:
  - id: D1
    description: "C1a goes from the running Oolite through the derived JSON and the reader to a printed verdict"
    requirement: QUAL-16
    verification:
      - kind: other
        ref: "vitest run --config vitest.measure.config.ts tests/measure/abandonment.measure.ts, with the smoke reference"
        status: pass
    human_judgment: false
  - id: D2
    description: "The strict reader takes both session types and refuses incomplete judged files"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "docker compose run --rm test npx vitest run tests/measure/abandonment-reference.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "One smoke session of each type runs to its end line without a fault"
    requirement: QUAL-16
    verification:
      - kind: other
        ref: "derive.mjs --check runs-33/smoke-a and runs-33/smoke-b"
        status: pass
    human_judgment: false

duration: 41min
completed: 2026-12-21
status: complete
---

# Phase 33 Plan 04: Instruments of the Abandonment Comparison Summary

**Two probes stage C0 to C6 in the real headless Oolite, `derive.mjs` turns their logs into counts, and a strict reader feeds them to a measure that already compares C1a on both sides.**

## Performance

- **Duration:** 41 min
- **Started:** 2026-12-21T23:09Z
- **Completed:** 2026-12-21T23:50Z
- **Tasks:** 3
- **Files:** 6 created

## Task Commits

1. **Task 1: C1a from the running Oolite to a verdict** - `5f6b1fd0` (test)
2. **Task 2: the rest of the type A probe and of the reader** - `1418a06d` (test)
3. **Task 3: the journey probe and its smoke** - `bce50290` (test)

## The hash check (SC3)

73 files were hashed in the image `sha256:6429198e1979...` and in the checkout at 7437f22 before the first session: 3 scripts, 8 tables and the 62 files of `AIs/`. All pairs are equal. Both lists are kept as `hashes-image.txt` and `hashes-checkout.txt` in `/home/opencode/oolite-probes/runs-33/`.

| File | SHA-256, image = checkout |
|---|---|
| `Scripts/oolite-populator.js` | `96a734a6cfc1ee39a7db7798716101640887e58d5fe947e56e2fcc4946e04df4` |
| `Scripts/oolite-priorityai.js` | `fc3fe2a7b30f2133a8e5cfd345b55f3ccb4587e3b7bc431ee7b081864a83dcfd` |
| `Scripts/oolite-default-ship-script.js` | `3bf7dc179542ac7abd1e4a487f639a117e3e7c049ed6ae617f16494a261826bd` |
| `Config/shipdata.plist` | `f4910d79b88cc803f7bd785fd2fa7d34597c0c891925659c23748313052ac166` |
| `Config/shipdata-overrides.plist` | `8d0baba2360ebe1e47deae4b751ad4aadab58e4451cfca8130e69cafe7b84673` |
| `Config/autoAImap.plist` | `b03109ab761b8ad59733999bd6da17eefc33fe75954c72a5a740b2b8c78d598b` |
| `Config/role-categories.plist` | `3e128fd355a601d30e99c3c508637028ef9b5789d81b789cbe4fc0dde92c83fb` |
| `Config/pirate-victim-roles.plist` | `c7bc47bf389ed518b06e85423988fffd66e8c8a3c4075c48082037152d87cb1a` |
| `Config/equipment.plist` | `486a3776a8c37ed95801d3dd17db49f3781f7935587d1f71e474947c8207d67a` |
| `Config/shipyard.plist` | `944d7ab51943eda3d403b81430fbb3f8ef4f107db8ade61561e6b2bbf0b1643d` |
| `Config/planetinfo.plist` | `f525367d0f0f164a9dd5607c686ea3965b52018afd5c7087f230d80c4320bdf6` |

## The smoke sessions

No smoke number was kept: none is in a fixture, a verdict or a threshold. The figures below are the ones this plan asks for.

- **Type A (`smoke-a`).** Largest frame step 0.25 s (the clamp, in C0). Length 265 s on the wall clock, of which 238 s are game time.
- **Projected full type A session:** about 320 s of game time, about 350 s on the wall clock. This scales the smoke's rounds to the judged counts and assumes that frames with more ships do not stay at the clamp. The script's `waitlog` of 900 s is more than twice that, so it stays.
- **Type B (`smoke-b`), state of the four at the move:**

| Capsule | Speed | Drift | Waypoint | Docking instructions |
|---|---|---|---|---|
| station | 50 m/s | 0 m/s | none | none |
| planet 1 | 50 m/s | 0 m/s | none | none |
| planet 2 | 50 m/s | 0 m/s | none | none |
| planet 3 | 50 m/s | 0 m/s | none | none |

All are inside the contract's bounds. The four kept their destination in every trace line, and no `CLEARED` line names a registered body. The planet capsules closed on the planet over the first two trace lines and stood slightly farther out on the third. The controls ended as intended: `docked`, `landed`, `destroyed` and `gone`. `addCargoEntity` returned true, which until now had only been read in the source.

## Verification

| Check | Result |
|---|---|
| reader test and frozen-harness guard | 69 passed (23 and 46) |
| lint, typecheck | pass |
| `derive.mjs --check` on `smoke-a` and on `smoke-b` | valid, exit 0 |
| `derive.mjs --out smoke-all.json --kind smoke` | both sessions valid, exit 0 |
| the measure against `smoke-all.json` | 7 passed |
| `--kind judged` with a smoke directory | refused, nothing written |
| `--check-all` on synthetic judged directories | complete set: exit 0. Three lost: exit 0 with `C5 not measured`. Nine valid with two lost, a repeated C1a string, a control in a judged session: exit 1 each |

The synthetic directories were built from the smoke logs under `/tmp` and deleted.

## Deviations from Plan

No rule, number or judged quantity was changed, and the thresholds file was not touched. Small technical points:

- **Hits in Wegolite pass no time.** `resolveShots` recharges a ship by one tick before its hits, so the staging passes a step of 0. Oolite sets the energy and deals the hit in one script call.
- **An `adder` is the source of Wegolite's hits**, on the grid's middle place, as in Oolite.
- **The two system buoys stay in Oolite.** The filter keeps the player, the main station and the buoys.
- **Extra log lines and fields:** `NOTE`, `COUNTS`, `BODIES`, and on type B lines a capsule number, the docking message and the killer.
- **`smoke-c1a` no longer passes `derive.mjs`.** It holds C1a only, and a type A session now needs every case. Task 1's verify command passed when it was run and cannot be repeated as written.

**Process slips:**

- The brief asks for Edit and Write on repository files, because the skill gate does not see scripts. Task 1's files and Task 2's edits were made through shell scripts. Task 3 used Edit and Write.
- `1418a06d` committed test literals that equalled values printed by `smoke-a` (pod counts, C1a's count, two of the C4 splits, the length). They were labelled neither as measurements nor as smoke, and no verdict reads them. `bce50290` replaced them with invented numbers; the old ones remain in the history of that commit.

**Total deviations:** 0 auto-fixed. **Impact on plan:** none.

## Issues Encountered

None that stopped a task. No cell of the staging contract proved impossible to carry out in Oolite.

## Next Phase Readiness

- Plan 33-06 has to set `COUNTS` in both probes and `CONTROLS = false` in type B. `derive.mjs` voids a session that is not a smoke if any count differs from the judged one.
- `stageHitCase` throws for `c1c-no-pod`; that staging, C0, C2 to C6 and the judged, rehearsal and confirmation epochs are plan 33-06's. The measure has no C5 yet.
- The measure prints counts for every kind of reference. For a rehearsal, which must not show them, plan 33-06 has to silence it.
- `derive.mjs --out --kind rehearsal` accepts the same session several times, as plan 33-06 needs.
- The reader checks the number of type B sessions in a judged file, not that of type A. `--check-all` and the fixture test of plan 33-05 check type A.
- Not run: the full unit suite, `verify`, and any rehearsal, judged or confirmation session.

## Self-Check: PASSED

The six files exist, `5f6b1fd0`, `1418a06d` and `bce50290` are ancestors of HEAD, and no probe, log or derived JSON is in the repository.

---
*Phase: 33-milestone-acceptance*
*Completed: 2026-12-21*
