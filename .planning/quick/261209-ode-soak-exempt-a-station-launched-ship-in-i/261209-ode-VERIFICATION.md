---
phase: quick-261209-ode
verified: 2026-12-09T20:10:00Z
status: passed
score: 8/8 must-haves verified
covered_files:
  - .planning/PROJECT.md
  - .planning/quick/261209-ode-soak-exempt-a-station-launched-ship-in-i/261209-ode-PLAN.md
  - .planning/quick/261209-ode-soak-exempt-a-station-launched-ship-in-i/261209-ode-SUMMARY.md
  - docs/PERFORMANCE.md
  - tests/measure/soak.measure.ts
covered_digest: "v4:sha256:c7d7ed3dca7edf6d3730fe77fc543dddf793ffef51063f57ef83f01d48ac1b05"
behavior_unverified: 0
overrides_applied: 0
---

# Quick task 261209-ode: Verification Report

**Goal:** Soak: exempt a station-launched ship in its launch pause from the pending-wake check (consensus 3:0), as the landing-wake rule of 261206-ft3 did for landers.
**Status:** passed. **Re-verification:** No.

## Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Header-only commit sanctions the rule as third edit, message records the 3:0 vote and ship-287 evidence | VERIFIED | `95de728c` touches only `tests/measure/soak.measure.ts` (43+/4-). Hunks beyond header end (line 220): 0. Non-comment changed lines: 0. The 4 deleted lines are only "Two header edits" / "The one exemption" / "ship at the end of the run instead." / the semicolon line. Message has deepseek-v4.1-flash, nemotron-3-ultra#high, step-5-preview#high, 2026-12-09, ship 287 (launched 196815, end 197191, 376 ticks, wake 197205). All 11 header phrases present once; the 2 replaced phrases are absent. |
| 2 | Code commit changes no line of the header block or frozen-constants block | VERIFIED | The header block and the 55-line frozen-constants block are byte-identical between `95de728c` and `448a7821` (my own diff: `frozen-unchanged`). |
| 3 | A ship with launch end ahead, `wakeTick` 0, `nextThinkTick` `MAX_AI_TICK` is not reported asleep | VERIFIED | `wakeVerdict` has the `launchPause` branch. The monitor calls it with `launchEndTick(ai)`. Case A passes in my own Docker run. |
| 4 | Ship on its launch-end step is judged by the ordinary rule (pending with wake 197205; asleep with no wake or with the end reached but not cleared; stale think not excused) | VERIFIED | Cases B, C, D pass. Condition is `launchEnd > tick`, so a launch end equal to the tick falls through to the ordinary rule. |
| 5 | Exempted ships recorded uncapped (spec key, launch tick, end, first/last, ticks) and printed as SOAK-LAUNCH; a ship still in its pause at the end is reported, not judged | VERIFIED | `LaunchRecord` map is never deleted from. `launchOutcome` prints "still in its launch pause at the end (reported, not judged)". The remote log has a `SOAK-LAUNCH reading 1: 8 exempted` line with all fields. |
| 6 | Landing exemption and every other check unchanged | VERIFIED | Landing record code is unchanged in the diff. The old inline `landing && wake cancelled` test equals `verdict === "landing"`. The old `!(pending >= tick && pending < MAX)` equals `verdict === "asleep"`. The only added behaviour is the planned " launch end N" suffix on the asleep line. Case E passes. |
| 7 | PROJECT.md Key Decisions row present | VERIFIED | Row count 1, 5 `|` fields, all four facts present (3:0, step-5-preview#high, 197191, ShipEntity.m:2347-2350), row sits before `## Evolution`. |
| 8 | One remote Arazaes reading at the code commit, recorded | VERIFIED | `/tmp/261209-ode/remote-arazaes.log`: `exit=0 elapsed=1018s snapshot=7afc8ab6`, `"asleep":[]`, `SOAK-LAUNCH reading 1: 8 exempted`. Ship 287: launched 196815, end 197191, exempt 196815-197190, 376 ticks, released 197191 wake 197205. All 8 ships were released with a pending wake. `git diff 448a7821 f622e9df -- tests src` is empty, so the tested snapshot runs the same code as the code commit. Recorded in `docs/PERFORMANCE.md:264`, the 25-15 SUMMARY line 158 and this task's SUMMARY. |

**Score:** 8/8. Behavior-unverified: 0.

## Key Links

| From | To | Via | Status |
|------|----|-----|--------|
| soak.measure.ts | src/sim/ai/priority/state.ts | `launchEndTick(ai)` fed into `wakeVerdict` | WIRED. Import added, call in `observe`. `launchEndTick` is exported at `state.ts:732`. |
| soak.measure.ts header | src/sim/world/departure.ts | names `pausedAi` and `endLaunches` | WIRED. Both exist (`departure.ts:1119`, `:817`). |
| PROJECT.md | soak.measure.ts | row name quoted in header | WIRED. Matches once. |

## Behavioral Spot-Checks (my own runs)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Cases A-F of the check | `docker compose run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "pending-wake check"` | 6 passed, 3 skipped (the soak runs) | PASS |
| Red then green | `/tmp/261209-ode/red.log` and `green.log` | red `exit=1`, `AssertionError: expected 'asleep' to be 'launchPause'`; green `exit=0` | PASS |

The test cases assert `wakeVerdict` outputs against expected values from the header rule on the measured Arazaes ticks. They are not computed by the code under test and are not pinned to internals.

Not rerun by me, by instruction: lint, typecheck and the soak itself. The SUMMARY claims lint and typecheck exit 0, and `lint2.log` and `typecheck.log` exist in `/tmp/261209-ode/`.

## Anti-Patterns

None found in the changed lines (no TODO, FIXME, XXX, stub or empty return). `launchOutcome` uses a `never` exhaustiveness check, in line with the TypeScript skill. The `WakeVerdict` string-literal union and the `outcome` discriminated union follow the type-system rules.

## Requirements and Gaps

The plan's requirement id is `quick-261209-ode` only (no REQUIREMENTS.md rows). No gaps, no deferred items, no human verification items.

Notes, not findings:
- The reading is clean for ship 287 and for 7 other launched Vipers. The raised step cost (mean 2.297 ms against 2.048 ms in the 25-15 run, p99 3.568 ms against 3.098 ms, budget 8.3 ms) is recorded as a reading, taken just after the remote reboot.
- The documented blind spots (launch in the last few hundred ticks, the listener's early `playerDestroyed`, no AI event answered in the pause, a no-fight station kill outside the D-28 shape) are in the header and the PROJECT.md row, not judged by code. This is by design.

_Verified: 2026-12-09_
_Verifier: Claude (gsd-verifier)_
