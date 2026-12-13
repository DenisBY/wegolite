---
phase: 26-repopulation-and-milestone-acceptance
plan: 03
subsystem: sim-world, app-session, guards
tags: [safe-course, denormal, HPvector_normal, save-taint, departure-guard, store-kill, fidelity]

requires:
  - phase: 23.1-pirates-fire-and-the-switch-on
    provides: view.safeCourse / courseHazard (safeVectorFrom, hazardOnRoute)
provides:
  - finite safeCourse for the recorded denormal counterexample, normalised as Oolite's HPvector_normal does
  - the confirmed manual save refuses a session tainted after the overwrite question opened
  - the departure-path guard's store.kill( scan with a seven-file allow-list
  - stepWorld's dt / tick-clock docblock note (IN-02)
affects: [26-15, 26-18, QUAL-12 remote full runs]

actuals:
  tokens: 12200
  tasks: 3
  commits: 6
plan_head_before: 62af863737c8f7bd2a959054090a205f725e9c0d
plan_head_after: 68e2963f504bb157fb6dfff3104e14a9636b58c3

tech-stack:
  added: []
  patterns:
    - "A view's vector normalisation follows the C exactly: component test for the fallback, then HPvector_normal (zero vector when the squared length is 0)"
    - "A pinned fast-check seed runs as a second case of the same property (factMembersProperty)"

key-files:
  created:
    - .planning/todos/completed/2026-12-07-safe-course-non-finite-on-denormal-destination.md
  modified:
    - src/sim/world/view-impl.ts
    - tests/sim/world/view-facts.property.test.ts
    - FIDELITY.md
    - src/app/session/save-controller.ts
    - tests/app/session/save-controller.test.ts
    - tests/guards/departure-path.test.ts
    - src/sim/world/step.ts

key-decisions:
  - "unitOr answers the zero vector (not its fallback) for a non-zero vector whose squared length underflows: Oolite's outward and backward pushes call HPvector_normal behind a component test (Universe.m:5455-5458, :5465-5468), not HPvector_normal_or_fallback as the plan's must-have says"
  - "FIDELITY E-385 records the normalisation rule as faithful (excerpt OOHPVector.h:265-271)"
  - "The store.kill( scan uses the same token rules as the killShip/retireShip scans: comments pass, a mention inside a string literal is counted (the loud direction)"

patterns-established:
  - "Pinned seed: fc.assert(property(), { seed, numRuns }) beside the unseeded run of the same property"

requirements-completed: [QUAL-12]

coverage:
  - id: D1
    description: "view.safeCourse answers a finite, Oolite-faithful course for the recorded denormal counterexample and for the seeded property run"
    requirement: QUAL-12
    verification:
      - kind: unit
        ref: "tests/sim/world/view-facts.property.test.ts#should steer round the planet with a zero outward push when the offset from its centre underflows"
        status: pass
      - kind: unit
        ref: "tests/sim/world/view-facts.property.test.ts#should answer finite values for the recorded seed whose safe course went non-finite"
        status: pass
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (OOLITE_SRC at 7437f22)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A session tainted after the overwrite question opened is not written by the confirmed manual save (reason tainted); an untainted confirm still writes; dead comes first"
    requirement: QUAL-12
    verification:
      - kind: unit
        ref: "tests/app/session/save-controller.test.ts#a session tainted while the overwrite question is open (security item 3)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The departure-path guard fails a direct store.kill( outside its seven allowed files"
    verification:
      - kind: unit
        ref: "tests/guards/departure-path.test.ts#fails a store.kill call outside its seven files, with file and line"
        status: pass
    human_judgment: false
  - id: D4
    description: "stepWorld's docblock states the tracking-curve clock counts ticks of 1 / TICKS_PER_SECOND whatever dt it is given"
    verification:
      - kind: other
        ref: "rg -c TICKS_PER_SECOND src/sim/world/step.ts (1)"
        status: pass
    human_judgment: false

duration: 64min
completed: 2026-12-11
status: complete
---

# Phase 26 Plan 03: Folded fixes (finite safe course, tainted manual save, store.kill guard, IN-02) Summary

**The unseeded view property's denormal counterexample is fixed after Oolite's `HPvector_normal`, the confirmed manual save refuses a tainted session, the departure-path guard scans `store.kill(`, and `stepWorld` documents its tick clock. The remote full suite, the 20-seed run (21 of 21) and verify-full all exit 0.**

## Performance

- **Duration:** 64 min
- **Started:** 2026-12-11T02:22:32Z
- **Completed:** 2026-12-11T03:26:34Z
- **Tasks:** 3
- **Files modified:** 8 (including the todo move)

## Accomplishments

- **The step that went non-finite (named by the reproduction):** for the counterexample (empty world, id 4 = witchpoint buoy at the origin, destination `{0, 5e-324, -1.1134798161086796e-154}`, range `-452760.00000000006`), `courseDirection` stayed finite (squared length 1.24e-308, subnormal but not 0). The planet straight ahead on -z put the course's nearest point off its centre by `(0, 2.0e-164, 0)`. That vector's squared length underflows to 0, so **`unitOr` on the outward push** divided by 0 and the course came out `{NaN, Infinity, NaN}`.
- Fixed after that step's Oolite counterpart, `if (outward.x || outward.y || outward.z) outward = HPvector_normal(outward); else outward.y = 1.0;` (`Universe.m:5455-5458`). `HPvector_normal` answers the zero vector when mag2 is 0 (`OOHPVector.h:265-271`, `:288-291`; `OOHPScalar` is `double`, so the same components underflow). `unitOr` now does exactly that, and `courseDirection` goes through it with its `(0, 0, -1)` fallback (`Universe.m:5341-5344`, `:5403-5406`). The counterexample now answers `(0, 0, -452760 + 0.75 * 5 * cr)`: a backward-only push, as in Oolite.
- The counterexample is an example test, and the unchanged property runs a second time with `{ seed: -348603399, numRuns: 100 }`. The arbitraries are not narrowed. FIDELITY E-385 records the rule (faithful). The todo moved to completed with its resolution.
- `writeManualSave` refuses a tainted session after its game-over refusal: it sets reason `tainted`, syncs the probe and returns (security audit item 3).
- `tests/guards/departure-path.test.ts` scans comment-stripped `src/` for `store.kill(`. The seven allowed files each carry their reason: kill, retire, the NPC scoop in step, the player's scoop, debris docking, `killEntity` for the sanitiser, and the population rollback. Planted samples cover the guard (security audit item 8).
- `stepWorld`'s docblock carries the IN-02 note.

## Task Commits

1. **Task 1 (tracer, TDD):** RED `68fd956a` (test), GREEN `8560fd38` (fix), todo close `7ee60bc3` (docs)
2. **Task 2 (TDD):** `a77319a3` (fix). The reproduction and the fix are in one commit, as the plan asks; the reproduction failed on HEAD first.
3. **Task 3:** `3497f255` (test), plus `68e2963f` (test: the stub fix found by the remote full suite, see Deviations)

## RED evidence (TDD tasks)

- Task 1: `docker compose run --rm test npx vitest run tests/sim/world/view-facts.property.test.ts` on HEAD + the new tests: 2 failed, 4 passed.
  - The seeded case reproduced the exact counterexample (`[[],4,0,{"x":0,"y":5e-324,"z":-1.1134798161086796e-154},-452760.00000000006,…]`, failing at the finite assertion).
  - The pinned example failed on `expect(course?.x).toBe(0)` with `NaN`.
  - Semantic assessment: both targets executed and failed on the planned assertion for the planned reason (a non-finite course). The fourth new case ("the destination itself when the course direction's squared length underflows") passed on HEAD as predicted: there a NaN forward distance skips every body. It documents the `courseDirection` rule and has no observable RED.
- Task 2: `-t "security item 3"` on HEAD: "writes nothing on the confirm and reports tainted" failed with `expected [ { …(2) } ] to deeply equal []`. The tainted confirm wrote the slot. The other two cases passed, as expected.
- Task 3: guard extension with planted samples. Its RED is the planted cases themselves: a `store.kill(` in a non-allowed path fails with file and line.

## Verification

| Check | Where | Result |
|---|---|---|
| `vitest run view-facts.property.test.ts view.test.ts` | local | 156 passed |
| `fidelity.test.ts` with `OOLITE_SRC` at 7437f22 | local | 24 passed |
| `vitest run save-controller.test.ts` | local | 60 passed |
| `vitest run departure-path.test.ts` | local | 11 passed |
| `typecheck`, `lint` | local | exit 0 |
| full suite `run --rm test` (snapshot 3497f255) | remote | 487 files / 16375 tests passed, **exit 1** on one unhandled rejection from this plan's new test (fixed in 68e2963f) |
| `npm run test:acceptance` (snapshot 3497f255) | remote | **21 of 21**, exit 0 (no sim change after this snapshot) |
| `verify-full` (snapshot 68e2963f) | remote | exit 0: unit 487 files / 16375 passed with no unhandled error, Chromium e2e 199 passed, seams 2 passed |

## Decisions Made

See key-decisions. The plan expected no moved twin hash, and none moved.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - plan fact vs. Oolite] `unitOr` follows `HPvector_normal`, not `HPvector_normal_or_fallback`**
- **Found during:** Task 1
- **Issue:** The plan's must-have says `unitOr` gives its fallback when the squared length is 0 (`HPvector_normal_or_fallback`). The Oolite code `unitOr` ports is the outward and backward push of `getSafeVectorFromEntity:` (`Universe.m:5455-5458`, `:5465-5468`). It is a component test followed by `HPvector_normal`, which answers the zero vector, not the fallback, when the squared length is 0. That is the same rule the plan names for `courseDirection`. The plan's own clause ("if the reproduction names another step, fix that step's counterpart") covers this, and the fidelity rule makes Oolite the default.
- **Fix:** `unitOr` returns the fallback only when every component is exactly 0, and the zero vector when the squared length is 0. `courseDirection` reuses it. Observable effect: the counterexample's waypoint is pushed backward only (`y` = 0), where the plan's wording would have pushed it outward by `0.25 * reach` on +y.
- **Files modified:** src/sim/world/view-impl.ts, FIDELITY.md (E-385 faithful)
- **Verification:** the pinned example asserts `x` 0, `y` 0, `z` = planet.z + 0.75 x 5 x cr. Fidelity excerpt check passed.
- **Committed in:** 8560fd38

**2. [Rule 3 - plan wording vs. shared scanner] A `store.kill(` inside a string literal is counted, not passed**
- **Found during:** Task 3
- **Issue:** The plan asks that "a comment or string mention passes, by the same token rules as the retireShip scan". The shared `withoutComments` keeps string literals intact, so under the retireShip scan's rules a string mention is flagged. The two halves of the sentence conflict.
- **Fix:** the shared token rules were kept. A test pins that a quoted `store.kill(` is counted, the loud direction; no file under `src/` quotes one today. Comments and unrelated names (`restore.kill`, `store.killAll`) pass.
- **Files modified:** tests/guards/departure-path.test.ts
- **Committed in:** 3497f255

**3. [Rule 1 - Bug] The untainted-confirm test leaked an unhandled rejection**
- **Found during:** Task 3's remote full suite
- **Issue:** The dialog stub of the Task 2 tests lacked `setSlot`. The queued write completed after the test ended and threw `ctx.save.saveLoad?.setSlot is not a function`, which Vitest reports as an unhandled error (full-suite exit 1). The local targeted run did not show it.
- **Fix:** the stub now extends the harness's save screen, and the test awaits `flush()` and asserts the commit.
- **Files modified:** tests/app/session/save-controller.test.ts
- **Verification:** local 60 passed; remote verify-full unit stage 487 files passed with no unhandled error.
- **Committed in:** 68e2963f

---

**Total deviations:** 3 (1 plan fact corrected after Oolite, 1 plan-wording conflict resolved to the shared rule, 1 own test bug).
**Impact on plan:** All must-have truths hold except the `unitOr` wording, which now follows the Oolite source the plan's principle names. No scope creep, and no arbitrary was narrowed.

## Stop-and-report items (for the orchestrator)

- **Model consensus asked for:** deviation 1, the plan's `HPvector_normal_or_fallback` wording against Oolite's `HPvector_normal`. The code follows Oolite. If the reviewers want the plan's wording, the change is one line in `unitOr` plus FIDELITY E-385 turning into a divergence row.
- **FIDELITY id collision risk:** E-385 was the first free id in this worktree. A parallel wave-1 plan that also adds a row may take the same id; renumber at merge.
- **Remote evidence:** the 20-seed run is on 3497f255 (21 of 21). The one later commit changes only a test file, so the run stands.

## Issues Encountered

None beyond the deviations.

## User Setup Required

None.

## Next Phase Readiness

- The QUAL-12 long runs no longer carry the known unseeded `safeCourse` failure. Security items 3 and 8 are closed (the security todo itself is closed by 26-18). IN-02's status line is updated by 26-15.

---
*Phase: 26-repopulation-and-milestone-acceptance*
*Completed: 2026-12-11*

## Self-Check: PASSED
