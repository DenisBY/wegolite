---
phase: 28-close-range-sun
plan: 07
subsystem: rendering
tags: [sun, corona, shimmer, cleanup, fidelity, phase-gate, verify-full]

requires:
  - phase: 28-close-range-sun (plan 28-06)
    provides: "the owner's D-03 choice (oolite), the removal list"
  - phase: 28-close-range-sun (plans 28-01 to 28-05, 28-08)
    provides: "PHASE_BASE, RULE_BASE, the rule changes, the FIDELITY ids and the moved pins"
provides:
  - "one shimmer path: createCoronaShimmer (Oolite's), with no selector, variant type, test flag or candidate"
  - "FIDELITY E-230 final, the Key Decisions row with the D-03 outcome, the sun todo closed"
  - "the phase gate record: verify-full exit 0 on the remote, test:oolite-src exit 0, the phase-commit invariants and the rule check"
affects: [phase-28-verification]

actuals:
  tokens: 31768 # chars/4 over the net diff against the plan's base (127071 chars), SUMMARY not counted
  tasks: 3
  commits: 2 # git rev-list --count, before the commit that adds this file
plan_head_before: b93ebc41fa24c227263898ca7c1aa186e0d6bc21
plan_head_after: 3a895df1629a8ac7b9bbf976258222223e6f8bbb

tech-stack:
  added: []
  patterns:
    - "A temporary comparison variant is removed by taking its files back to the tree before it was added"

key-files:
  created:
    - .planning/phases/28-close-range-sun/28-07-SUMMARY.md
  modified:
    - src/render/bodies/sun-corona.ts
    - src/render/bodies/sun.ts
    - src/app/session/test-flags.ts
    - src/app/session/start-session.ts
    - tests/app/session/test-flags.test.ts
    - tests/render/sun-corona.test.ts
    - tests/render/sun.test.ts
    - tests/helpers/sun-close.ts
    - tests/render/sun-close.oolite.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - docs/PERFORMANCE.md
    - .planning/todos/completed/2026-11-30-sun-close-range-corona-geometry.md

key-decisions:
  - "D-03, owner, 2026-12-15 (28-06): Oolite's shimmer ships. 28-07 took the oolite branch: no new divergence, no CHANGELOG entry, no reviewer round"
  - "The removal is a path checkout of the 28-06 files from ab1fa60f (the tree before 28-06), committed forward; src and tests then equal that tree exactly"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "One shimmer path: the candidate, the selector, the variant type and the shimmer test flag are gone"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-corona.test.ts; tests/render/sun.test.ts; tests/render/sun-close.oolite.test.ts; tests/app/session/test-flags.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The band replay (T2, T3, T7) and the 7 R fit pass with Oolite's shimmer under the unchanged rule; T7 stays gated"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts (347 passed); planted fault: the case 'isence-2R-off25a should shimmer as strongly as Oolite's corona does' fails"
        status: pass
    human_judgment: false
  - id: D3
    description: "FIDELITY E-230 final, the decision row with the D-03 outcome, the todo closed"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (also verbatim under OOLITE_SRC in test:oolite-src)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The phase gate: verify-full on the remote, test:oolite-src, the phase-commit invariants and the rule check"
    requirement: WORLD-29
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm verify-full: exit 0 at 3a895df1; test:oolite-src exit 0; invariants and rule check exit 0 (gate record below)"
        status: pass
    human_judgment: false

duration: 120min
completed: 2026-12-15
status: complete
---

# Phase 28 Plan 07: One shimmer, final FIDELITY and the phase gate Summary

**The candidate shimmer and everything that selected it are gone, so `createCoronaShimmer` (Oolite's) is the one shimmer path; E-230 is final, the sun todo is closed, and the full release gate passed on the remote.**

## Performance

- **Duration:** about 120 min, 47 min of it the remote `verify-full`
- **Started:** 2026-12-15T19:30Z (approx.)
- **Completed:** 2026-12-15T21:30Z (approx.)
- **Tasks:** 3
- **Files modified:** 13 outside this SUMMARY (203 insertions, 928 deletions against the plan's base)

## Accomplishments

- Owner's choice read from 28-06-SUMMARY.md: `oolite`. The `oolite` branch of every step was taken.
- `git diff ab1fa60fe1f9f3c4946993d19a4f5c39720020ad HEAD -- src tests` prints nothing: the four source files and the five test files are the tree before 28-06 added the candidate. `drawHueOffsetAndSpeed` and `tickSeconds` are inline again, because only the candidate needed them split out.
- T7 stays gated for Oolite's shimmer (proof below).
- E-230 states the final state; the Key Decisions row keeps its title byte for byte and gains the D-03 outcome; the todo is in `.planning/todos/completed/` with its closing section.

## Task Commits

1. **Task 1: one shimmer path** - `11c4013a` (refactor)
2. **Task 2: final E-230, the decision record, the todo** - `3a895df1` (docs)
3. **Task 3: the phase gate** - this SUMMARY (the gate record below); no code changed in it

## Task 1: the removal

- **Source:** `git checkout ab1fa60f -- <the four files>`, committed forward (no history was rewritten). `rg 'selectCoronaShimmerVariant|CoronaShimmerVariant|createCandidateShimmer' src tests` and `rg -ci shimmer src/app/session/test-flags.ts` and `rg 'candidate shimmer \(temporary' tests` print nothing; `rg -c 'export function (createCoronaShimmer|createCandidateShimmer)' src/render/bodies/sun-corona.ts` prints 1.
- **Tests kept as different from `ab1fa60f`: none.** 28-06 had split the replay's case bodies into helpers shared by both variants (`runReplay`, `expectBandProfile` and the others), added `variant` parameters, extracted `expectFit` and `pooledScale` in `sun.test.ts`, and changed the `CORONA-FIT` log lines. Every one of those served the candidate's cases, so all five files went back whole. No difference serves Oolite's own cases.
- **Local checks:** `tests/render/sun-corona.test.ts`, `tests/render/sun.test.ts`, `tests/app/session/test-flags.test.ts`: 276 passed. `tests/render/sun-close.oolite.test.ts`: 347 passed in 91 s. `docker compose run --rm typecheck` and `lint`: exit 0.
- **No CHANGELOG entry:** nothing visible changed (the candidate never shipped).

### T7 is still gated (planted fault)

`amplitudeOf` in `tests/render/sun-close.oolite.test.ts` is back to `reportOnly: false`. To show the case can fail, a scratch copy of `sun-corona.ts` was mounted over the file (`-v /tmp/wg28-07-fault/sun-corona.ts:/app/src/render/bodies/sun-corona.ts:ro`). It halved the noise amplitude about 0.5 in the first draw (`0.5 + (random.randf() - 0.5) / 2`) and in the refresh (`0.5 + (refreshRandom.randf() - 0.5) / 2`).

Result with `-t "isence-2R-off25a should shimmer as strongly as Oolite's corona does"`: 1 failed, 346 skipped. `AssertionError: channel r: expected 'fail' not to be 'fail'` (`tests/render/sun-close.oolite.test.ts:1455`). The scratch directory was deleted afterwards; the working tree was never touched.

## Task 2: records

- **FIDELITY ids taken by the phase:** E-406 (28-03, billboard basis), E-407 (28-04, star glare), E-408 (28-05, stage and wrap), E-409 (28-05, speed), E-410 (28-05, hue offset); E-230 was rewritten in 28-03 and finished here. 28-07 took no new id (Oolite's shimmer won, so no divergence row).
- **E-230:** the Mechanic names `createCoronaShimmer`; the divergences are listed with their reasons: (1) the fan's depth write, (2) ring 0 stored twice, (3) the 1 m distance floor, (4) the mirrored noise azimuth of the billboard (E-406), the render-local continuation of the refreshed values (E-408) and the single hue draw per sun (E-410). A sentence says the shimmer is Oolite's own and that the owner's D-03 comparison adds no divergence. The description of the fit says the test reads the profile from the arrays `createSun` draws and takes its mean over 3600 frames, and the earlier mean-noise prediction is marked as the corona before Phase 28's shimmer. `rg '\| E-230 +\|'` has 'shimmer' and `createCoronaShimmer` and not 'time means'.
- **PROJECT.md:** the Key Decisions row "Close-range sun ported (Phase 28, WORLD-29; owner decisions 2026-12-14)" keeps its title cell (count 1 with the closing bar); the D-03 outcome is one sentence in its Outcome cell, and the rationale's "The D-03 choice is recorded by plans 28-06 and 28-07" now names the outcome.
- **Todo:** `git mv` to `.planning/todos/completed/2026-11-30-sun-close-range-corona-geometry.md` with `## Closed by Phase 28` (which plan closed each part of the Fix, the FIDELITY rows by id). `2026-11-16-ci-e2e-timeout-margins` and `2026-11-16-phase-14-review-followups` stay pending (process only, D-12).
- **Check:** `tests/contract/fidelity.test.ts` 23 passed, 1 skipped (the verbatim case that needs `OOLITE_SRC`, run in `test:oolite-src`); prettier clean.

## Gate record (Task 3)

`PHASE_BASE` = `39907fbffcfd714f4aa845691f66ad4879d3474a` (28-01's `PLAN_BASE`; a commit, an ancestor of HEAD, 82 commits to the phase head before this SUMMARY). `RULE_BASE` = `1cbe46ecfb3eb722f95c83ded83585afbe456d09`.

| Check | Command | Commit | Duration | Result |
| --- | --- | --- | --- | --- |
| verify-full | `/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm verify-full` | `3a895df1` (remote snapshot `3a895df1`) | 2839 s | **exit 0**: 534 test files and 17 854 tests passed (1 file, 175 tests skipped); replay stage 1 file and 347 tests passed (hooks Lave 26.13 s, Oresri 8.26 s, Isence 6.58 s); 224 Chromium browser tests passed (31.4 min); 2 + 2 production-bundle tests passed |
| test:oolite-src | `mkdir -p /tmp/oolite-7437f22 && git -C /home/opencode/git/oolite archive 7437f22a543c442830774dea0f2cad4e59c04cbb src Resources \| tar -x -C /tmp/oolite-7437f22`, then `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src` | `3a895df1` tree | 44 s | **exit 0**: 8 files, 1620 tests passed; `fidelity.test.ts` reproduced every excerpt verbatim. `/tmp/oolite-7437f22` removed |
| Invariant a | `g` over `src/sim tests/golden tests/app/session/tick-parity.test.ts` | `3a895df1` | | prints nothing |
| Invariant b | `g -G 'HASH[A-Z0-9_]* = "'` over `tests` | `3a895df1` | | prints nothing (no twin hash literal changed) |
| Invariant c | `g --diff-filter=AM` over the eleven `:(icase)` media pathspecs | `3a895df1` | | prints nothing |
| Invariant d | `g` over `package-lock.json` | `3a895df1` | | prints nothing |
| package.json content | the plan's `jq -en --argjson a ... --argjson b ...` | `3a895df1` | | exit 0; the mutation (HEAD's `scripts.test` set back to `vitest run --coverage`) exits 1 |
| Rule check | 28-01's "Phase-gate rule check", character for character, with `RULE_BASE` set | `3a895df1` | | exit 0 |

- **Guard `g`** is the plan's verify function. It was run before this file existed; it printed nothing for all four, so no commit needed listing.
- **package.json:** the one approved phase change is 28-05's `scripts.test`, made by `917efe04` (`test(28-05): run the close-range sun replay in a second stage without coverage`). It reaches HEAD through the merges `35f18ccb` and `d71b4188` (28-05's own) and `c1b196ce` (`chore: merge executor worktree`, the orchestrator's merge of 28-05). `git diff PHASE_BASE HEAD -- package.json` shows that line alone. The first listing (`git log -m` over `src/sim tests/golden tests/app/session/tick-parity.test.ts package.json package-lock.json` and the media pathspecs) returned exactly these three commits and each touches only `package.json`.
- **Rule check:** it ran the guard as committed at `RULE_BASE` and as committed at `cf6a3427e29067dc77808f612295eb967b714bb8` (the newest recorded guard fix). `## Rule changes` in 28-01-SUMMARY.md has two entries, both accepted: `cf6a3427e29067dc77808f612295eb967b714bb8` (`fix(28-01): add the licence header to the rule guard`; reason: `tests/compliance.test.ts` requires the SPDX header; consensus: 28-REVIEWS.md "Guard Licence Header Vote (2026-12-15, after the pin)", 3 of 3) and `dfaeafabf38ce3502beb50f2aa7ad4bbc4b29f33` (`fix(28-01): read the replay budgets without coverage`; reason: the doc comment of `reading.ts` says both replay budgets are read without coverage; consensus: 28-REVIEWS.md "Replay Coverage Vote (2026-12-15, 28-05 budget stop)", 3 of 3). `git log --full-history -m` of the three pinned files since `RULE_BASE` lists those two and the merges `dc2c1c00`, `da0409a8`, `e85bf8c4` and `35f18ccb` that carry them.
- **No acceptance run was needed:** no phase commit changed `src/sim` (invariant a). Both standing todos stay pending.

### verify-full attempts

| Attempt | Exit | Failed tests | Load of the remote |
| --- | --- | --- | --- |
| 0 | 143 (stopped by me) | none ran | I started it with a 10-minute cap of my own and stopped it with SIGTERM five seconds in, during the lint stage; the wrapper stopped its container (`stopped 8dbe2ff5466b`). Not a result of the code |
| 1 | **0** | none | 1-minute load 17.04 at 22:06 (15 min in), 5.85 at the end (22:27); `docker ps` there afterwards lists only `wegolite-pw-mcp`, which is not mine |

One complete run, exit 0, no timeout failure, so no rerun was needed (the coordinator's timeout-only allowance was not used).

## Commits outside the phase

None. No commit in `PHASE_BASE..HEAD` that is not a phase commit by its subject touched `src/sim`, `tests/golden`, the tick-parity pins, a twin hash literal, package-lock.json or media. The one non-phase subject on a guarded path is the merge `c1b196ce`, on `package.json` only, accounted for under the package.json check above.

## Render pins that moved in the phase, with the cause (from the plan SUMMARYs)

- **28-03** (one mesh replaced the sphere and the plane): `sun.test.ts` reads the band material and the mesh and the disc's first material, and its fit predictor reads the drawn attributes; `sync.test.ts` placement-count comment (8 = 1 definition + 6 body placements + the buoy group, limit unchanged); `dispose.test.ts`, `render-driver.test.ts` and `sync.test.ts` fakes lose `corona`; `tone-map-coverage.test.ts` gains `sun.ts` in the known shader materials. The sun costs one call less (7 to 6 calls, 3974 to 3242 triangles at Lave, 3 R). The census constants did not move: `SCENE_CALLS` 11, `SCENE_TRIANGLES_TRAFFIC_ON` 39 192, the fake renderer's 5.
- **28-04**: `SUN_GLARE_RENDER_ORDER` became `Number.MAX_SAFE_INTEGER - 1` and the star glare takes `Number.MAX_SAFE_INTEGER`, so the star glare draws after the direct-vision glare as Oolite draws them.
- **28-05**: `sun.test.ts` cases adapted from constant noise to the shimmer (the fit's constants unchanged); `scripts.test` in package.json and `tests/contract/container-contract.test.ts` for the second, coverage-free stage of `npm test` (cause: V8 coverage slowed the replay about six times, 28-REVIEWS.md "Replay Coverage Vote").
- **28-08**: no census constant moved; the budget text in PERFORMANCE.md and the census comment name the three conditional calls (ceiling 49 of 80).
- **28-06 and 28-07**: nothing outside the temporary candidate, which is gone.

## Decisions Made

None beyond the owner's D-03 choice recorded in 28-06; this plan carried it out.

## Deviations from Plan

**1. [Instruction - file outside the plan's list] docs/PERFORMANCE.md put in the past tense.**
- **Found during:** Task 2
- **Issue:** the section "Close-range sun shimmer cost (Phase 28, D-03)" said the two shimmers are compared "behind the test-only flag `shimmer`"; after Task 1 the flag no longer exists.
- **Fix:** on the coordinator's instruction, the sentence is in the past tense with the outcome added (the owner kept Oolite's shimmer on 2026-12-15 and 28-07 removed the candidate); the next sentence is in the past tense too ("Both wrote ... drew ... differed"). No number was touched. `tools/oolite-reference/README.md` stays as it is: it describes footage that was taken.
- **Files modified:** docs/PERFORMANCE.md
- **Committed in:** `3a895df1`

**2. [Method] Task 1 by path checkout, not by hand editing.** The four source files and five test files went back to `ab1fa60f` whole, committed forward. The result equals that tree (`git diff ab1fa60f HEAD -- src tests` is empty); no difference serves Oolite's own cases, so none is kept.

**3. [Plan wording] The decision row's D-03 sentence is in two cells.** The plan's truth says the rationale, its action says the Outcome cell; the outcome is in the Outcome cell and the rationale's old "recorded by plans 28-06 and 28-07" sentence names it too. The title cell is unchanged.

**4. [Tooling] The harness decoded `'` in my commands into a quote**, which broke the single-quoted `jq` program of the package.json check. The program was assembled with a printf backslash and printed back, and it equals the plan's text; its mutation fails as it must.

**5. [Run] The first `verify-full` launch** carried a 10-minute cap of my own and was stopped at once (attempt 0 above); the full run is attempt 1.

---

**Total deviations:** 5, none a bug or a missing safeguard.
**Impact on plan:** none on the result; the code and every check are as the plan lists them.

## Issues Encountered

None. A root-owned empty `node_modules` mount point is left in the worktree by the container runs; it is removed through a container before this plan returns.

## Known Stubs

None.

## Threat Flags

None. The change removes a test-only flag and adds no endpoint, auth path or schema.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Phase 28 is complete at plan level: WORLD-29's success criteria 1 to 4 hold with one shimmer path, the full release gate is green on the remote, and `test:oolite-src` passes against the pinned tree. STATE.md, ROADMAP.md and REQUIREMENTS.md (WORLD-29) are left to the orchestrator.

## Self-Check: PASSED

- Files: `.planning/todos/completed/2026-11-30-sun-close-range-corona-geometry.md` present; the pending copy absent; both standing todos present.
- Commits: `11c4013a` and `3a895df1` are ancestors of HEAD.
- `git diff ab1fa60fe1f9f3c4946993d19a4f5c39720020ad HEAD -- src tests` prints nothing.

---
*Phase: 28-close-range-sun*
*Completed: 2026-12-15*
