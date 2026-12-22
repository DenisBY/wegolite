---
phase: 33-milestone-acceptance
verified: 2026-12-22T10:41:16Z
status: passed
score: 9/9 must-haves verified (1 by override)
covered_files:
  - ".github/workflows/verify.yml"
  - ".planning/phases/33-milestone-acceptance/33-01-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-01-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-02-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-02-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-03-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-03-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-04-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-04-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-05-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-05-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-06-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-06-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-07-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-07-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-08-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-08-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-09-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-09-SUMMARY.md"
  - ".planning/phases/33-milestone-acceptance/33-10-PLAN.md"
  - ".planning/phases/33-milestone-acceptance/33-10-SUMMARY.md"
  - "AGENTS.md"
  - "CHANGELOG.md"
  - "FIDELITY.md"
  - "README.md"
  - "compose.yaml"
  - "docs/PERFORMANCE.md"
  - "src/sim/world/abandon.ts"
  - "tests/contract/container-contract.test.ts"
  - "tests/e2e/autosave.spec.ts"
  - "tests/e2e/cabin-heat.spec.ts"
  - "tests/e2e/capsule-collapse.spec.ts"
  - "tests/e2e/capsule-rescue.spec.ts"
  - "tests/e2e/combat.spec.ts"
  - "tests/e2e/core-loop.spec.ts"
  - "tests/e2e/docking-traffic.spec.ts"
  - "tests/e2e/docking.spec.ts"
  - "tests/e2e/hyperspace.spec.ts"
  - "tests/e2e/loot-loop.spec.ts"
  - "tests/e2e/milestone-journey.spec.ts"
  - "tests/e2e/traffic.spec.ts"
  - "tests/fixtures/oolite-reference/abandonment.json"
  - "tests/guards/dead-mode-gates.test.ts"
  - "tests/guards/frozen-harness.test.ts"
  - "tests/guards/station-approach-queue-tripwire.test.ts"
  - "tests/helpers/staged-abandonment.ts"
  - "tests/helpers/tick-script.ts"
  - "tests/measure/abandonment-reference.test.ts"
  - "tests/measure/abandonment-reference.ts"
  - "tests/measure/abandonment-stage.ts"
  - "tests/measure/abandonment-thresholds.test.ts"
  - "tests/measure/abandonment-thresholds.ts"
  - "tests/measure/abandonment.measure.ts"
  - "tests/sim/ai/priority/shuttle.test.ts"
  - "tests/sim/world/abandon.test.ts"
  - "tests/sim/world/ai-cadence.test.ts"
  - "tests/sim/world/capsule.test.ts"
  - "tests/sim/world/ejection-switch.test.ts"
  - "tools/oolite-reference/README.md"
  - "tools/oolite-reference/steps/abandonment-staged.steps"
  - "tools/oolite-reference/steps/capsule-journey.steps"
covered_digest: "v4:sha256:219d8d5647e237c81b8c701abb400d278e7ace74f2fd5c3306ff5a4e6009d246"
behavior_unverified: 0
overrides_applied: 1
overrides:
  - must_have: "QUAL-16, SC4, D-10: at one frozen commit, after the last change of code, tests and records, these ran once each and passed: `test:oolite-src`, the 20-seed, collisions and traffic acceptance runs, `verify-full`, `e2e-cross` and the companion ejection run, all of them on the remote machine"
    reason: "Six runs passed. The companion ejection run exited 1 on one non-vacuity floor (placedDocked: needed 1, got 0). The run is in no gate and is named neither by success criterion 4 nor by QUAL-16. The floor hangs on one capsule's chance end. The frozen rule was not changed; todo 2026-12-22-companion-run-docked-floor holds the redesign."
    accepted_by: "model consensus under 33-CONTEXT D-09 ; confirmed by the owner on 2026-12-22 after the report; entry written by the verifier from the recorded vote"
    accepted_at: "2026-12-22T08:12:45Z"
---

# Phase 33: Milestone Acceptance Verification Report

**Phase Goal:** The milestone holds end to end: determinism with every new hazard, the five player stories in the browser, abandonment and capsule behaviour against headless Oolite, and the release gate.
**Verified:** 2026-12-22T10:41:16Z
**Status:** passed
**Re-verification:** No, initial verification

## Goal Achievement

The four roadmap success criteria are the contract (rows 1 to 4). Rows 5 to 9 are what the plans add to them.

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | SC1: equal world hash at 30, 60 and 144 Hz with stellar contact, sun heat, skimming, an ejection and an NPC capsule | VERIFIED | Read all five cadence test files. Each compares every sampled hash across the three rates and is not vacuous: pinned death steps (planet contact, burn), pinned `fuelScooped` steps (player and NPC skim), pinned explosion and rescue ticks plus a traffic-off replay that must differ (ejection), one capsule on the shuttle tree beside its hulk (NPC capsule). All passed in the saved `verify-full` at `11668ea3`. I reran the four non-capsule files in Docker: passed |
| 2 | SC2: the five browser stories pass on the browser-test bundle | VERIFIED | Read the specs and found each as passed in the saved `verify-full`: planet death (`cabin-heat.spec.ts:446`, cause and game-over line), sun overheat (`:273`, warning, red status, death), skim to 70 tenths (`:337`), buy pod, eject and rescue (`escape-pod.spec.ts:220`), scoop three capsules, dock, insurance and bounty credited (`capsule-rescue.spec.ts:178`). 235 + 2 + 2 browser tests passed, no flaky or retried line |
| 3 | SC3: abandonment and capsules compared with headless Oolite against thresholds written first; result recorded | VERIFIED | Git: thresholds and their pin in `e65857f9` (2026-12-21 23:49), never edited after; first probe files are later; fixture committed and pinned in `0c437867` before the judged runs. On disk the thresholds hash and all eight instrument hashes equal the pin and the ledger. The saved judged output (`a81d9e29`) reports "agrees" in every C0 to C6 case, C7 a reading; its numbers match `33-COMPARISON.md`. `src/`, `tests/measure/`, fixtures and `tools/` are unchanged between `a81d9e29` and `11668ea3` |
| 4 | SC4: the release gate holds on the remote and every divergence of the milestone has its FIDELITY row | VERIFIED | Saved outputs end `exit=0 ... snapshot=11668ea3`: `test:oolite-src` (1,629), 20-seed (21), collisions (21), traffic (21; 20 seed lines, no nonzero violation count), `verify-full` (lint, typecheck, `assets:check`, 19,703 + 348 unit tests, browser suites), `e2e-cross` (18). Last `src/` change (`a81d9e29`) precedes them. FIDELITY rows for the comparison's divergences exist (stand-in dock, landing, relaunched capsule, row for the approach from behind with excerpt E-458); the FIDELITY contract test is inside the passed `verify-full`. I did not re-audit every row of `33-09-SUMMARY.md` Table 2 against source |
| 5 | Thresholds and instruments frozen and pinned before any judged number (D-07, D-09) | VERIFIED | As row 3. No file under `tests/acceptance/`, the Phase 26 thresholds or the soak rules changed in the phase. I reran `frozen-harness.test.ts` (48 tests) in Docker: passed |
| 6 | A clear port error is fixed with a test, and the whole judged measure runs again (D-08) | VERIFIED | The only `src/` change of the phase is six lines in `abandon.ts`: a launched capsule's destination is (0,0,0). `abandon.test.ts:681` asserts it through a real strike; `capsule.test.ts:139` holds the relaunch case. Both files' behaviour is covered by the passed unit suite (`abandon.test.ts` rerun here: passed). Judged runs 3 and 4 recorded |
| 7 | CI ran on a draft pull request; margins handled; nothing released (D-04 to D-06) | VERIFIED | Read from GitHub (read-only): pull request 13 is draft, open, not merged, head `11668ea3`, whose runs concluded success; remote `main` is still `6814a20d`; no tag contains `11668ea3`. `verify.yml` differs only in shard matrix, job name, command and comment. Shard times and the secrets scan are taken from the ledger, not re-measured |
| 8 | Close-out records: D-01 to D-03, the Key Decisions rows, CHANGELOG | VERIFIED (one stale line, deviation 3) | E-458 row and excerpt, both Key Decisions rows (`PROJECT.md:483-484`), the closed reference-measurement todo in `completed/`, CHANGELOG `Unreleased`, `departure.ts` unchanged |
| 9 | 33-10: all seven final runs ran once each at one frozen commit and passed | PASSED (override) | Six passed; the companion run exited 1. See deviation 1 |

**Score:** 9/9 (8 verified, 1 by override; 0 present but behavior-unverified)

### Deviation 1: the companion ejection run missed a floor

**The fact.** `final-companion.txt`: exit 1, `AssertionError: expected 0 to be greater than or equal to 1` on `placedDocked`. The other executed cases passed (6 passed, 4 skipped), `faults=[] breaches=[]` in both worlds, final hashes `869269d6` and `68b4c193`, as written down in `33-RUNS.md` before the run. So the 33-10 truth, its acceptance criterion and the automated check of its Task 2 do not hold as written.

**The explanation, checked against the saved scratch outputs** (`oolite-probes/runs-33/companion-diag/`, local, not gate evidence):

- The variant file differs from `abandon.ts` in the one destination line only.
- Epoch 1, with the line: capsule 134 is taken in tow at tick 37,529, 1,267 m from the station, by a `cobramk1` trader. Without it: docked at tick 49,462.
- Twelve epochs, 16 station placements: with the line 7 docked, 6 scooped, 3 destroyed; without it 8, 5, 3. All 10 planet capsules land in both. The record's numbers hold.

The explanation holds: the floor is decided by one capsule, and the change that moved it is a port correction that the Oolite comparison found.

**Why an accepted deviation and not a gap.**

- SC4 names the 20-seed, collisions and traffic runs, `verify-full`, `test:oolite-src` and `e2e-cross`. QUAL-16 names the three acceptance runs, the browser stories, the cadences and the comparison. Neither names the companion run, and `AGENTS.md` puts it in no gate and asks for its result to be recorded, which was done.
- The missed rule is a coverage floor (at least one capsule of a kind was seen to dock), not a fault or breach. Docking itself was judged in C5: 10 of 10 on both sides.
- Under D-09 test questions go to the model consensus. The vote files for Codex, DeepSeek and SubQ are in `.review-diagnostics/20261222-vote-companion/` and each says chance, keep the rules, record the miss; DeepSeek and Codex note that the plan's condition needs a recorded exception. The override above is that record. The owner confirmed it on 2026-12-22, after this report was written.

**What stays open.** The run keeps exiting 1 until the todo is solved. C5 ran without traffic, so no gate or comparison shows how often a capsule reaches a station among traffic in Oolite; in Wegolite's scratch sample it was 7 of 16.

### Other deviations

| # | Deviation | Severity | Note |
|---|-----------|----------|------|
| 2 | 33-03 and 33-08 say CI runs six Chromium shards; it runs nine | Info | True at the first push; raised under D-06 (shard over 35 minutes). Workflow and texts agree |
| 3 | `.planning/todos/pending/2026-12-09-station-salvager-with-scavengers.md:34` still says "WORLD-13, placed in v2.5" without the deferral of 2026-12-13 | Warning | 33-09 says no record says WORLD-13 comes in v2.5. One clause in a pending todo; no criterion affected. A fix repeats the unit suite, lint and `test:oolite-src` by the 33-10 table |
| 4 | The first frozen commit `5fef093d` was named before its CI run had ended (33-10 Task 1 precondition); the run was red | Info | Recorded; a new freeze and all seven runs again |
| 5 | The record says "only capsule 134 of epoch 1 ends differently"; in epoch 7 a different capsule (158 instead of 171) is the one placed at the station | Info | Both docked, so the totals are right; the two variants do diverge there too |
| 6 | The code review range ends at `090a658c`; I found no review record over the later `a81d9e29` (review fix) and `a634221b` (CI waits) | Info | I read the `src/` diff and its test; both commits are inside the green `verify-full` |
| 7 | `spawnEntity` still gives every other new ship its own position as destination, where Oolite gives the witchpoint; no FIDELITY row | Info | Older than this milestone; only capsules fly the shuttle tree today. Todo `2026-12-22-new-ship-destination-default` |

### Limits of the evidence (accepted by design, not gaps)

- The sun's contact has no cadence case of its own (flagged in 33-02: it runs the planet's contact code). The cadence tests drive a copy of the accumulator loop with a fixed step, not the session's frame loop.
- C5 judges arrival only. Journey times differ (landing 82 s against 189 s, docking 102 s against 276 s); recorded with causes (E-273, E-265, Oolite's coarse frames) and a todo.

### Required Artifacts and Key Links

| Artifact | Status | Details |
|----------|--------|---------|
| `tests/measure/abandonment-thresholds.ts` | VERIFIED | Pinned in `PHASE_33_PINS`; imported by the measure; hash on disk equals the pin |
| `tests/fixtures/oolite-reference/abandonment.json` | VERIFIED | Pinned; read by the reader test and the measure |
| `tests/measure/abandonment{,-stage,-reference}.ts`, the two `.steps` files | VERIFIED | Hashes equal `33-RUNS.md`; used by the judged runs |
| `tests/helpers/staged-abandonment.ts` | VERIFIED | Used by `ai-cadence.test.ts` and `ejection-switch.test.ts` |
| The NPC capsule cadence case, the planet story | VERIFIED | Present and run in `verify-full` |
| `.github/workflows/verify.yml` | VERIFIED | Nine shards; the contract test is in the passed suite |
| `33-COMPARISON.md`, `33-RUNS.md` | VERIFIED | Match the saved outputs where checked |

### Data-Flow Trace (Level 4)

Not applicable: the phase adds no rendered component. The one data chain, Oolite logs to fixture to reader to measure to verdict, is covered by row 3.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Pins, four cadence files, abandonment unit tests, thresholds and reader tests | `docker compose run --rm test npx vitest run <8 files>` | 229 tests passed | PASS |
| Long runs, browser suites, capsule cadence | not rerun; saved outputs at `11668ea3` | see rows 1, 2, 4 | evidence read |

### Probe Execution

Step 7c: skipped. The phase declares no `probe-*.sh`; its Oolite probes are hand-run on the remote and were not rerun.

### Requirements Coverage

| Requirement | Source Plan | Status | Evidence |
|-------------|-------------|--------|----------|
| QUAL-16 | 33-01 to 33-10 (all ten) | SATISFIED | Rows 1 to 4. Its box in REQUIREMENTS.md is left unchecked for the orchestrator |

No orphaned requirement: REQUIREMENTS.md maps only QUAL-16 to Phase 33.

### Anti-Patterns Found

None blocking. No debt marker was added by the phase (the FIXME lines in `FIDELITY.md` are older quotations of Oolite source). No assertion was removed from a browser spec, guard or unit test apart from the shard list in the contract test; browser changes raise waits and time budgets. The one added `it.skip` is the documented confirmation mode of the hand-run measure.

### Human Verification Required

None. No plan of the phase carries a `human-check` block.

### Gaps Summary

No gap against the roadmap criteria or QUAL-16. One plan-level truth does not hold as written (deviation 1) and is carried by an override from the model consensus, to be confirmed or rejected by whoever closes the phase.

---

_Verified: 2026-12-22T10:41:16Z_
_Verifier: Claude (gsd-verifier)_
