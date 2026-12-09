---
phase: quick-261209-ode
plan: 01
subsystem: tests/measure
status: complete
tags: [soak, measurement, ai, launch, frozen-header]
requires: []
provides:
  - "soak launch-wake rule: a ship in its station launch pause with its wake cancelled is exempt per step and judged by the ordinary rule from its launch end (third sanctioned header edit)"
  - "wakeVerdict: a pure pending-wake check with unit cases A-F"
  - "SOAK-LAUNCH reading: every exempted ship recorded uncapped with how its pause ended"
  - "PROJECT.md Key Decisions row: Soak wake check and station launches (quick task 261209-ode)"
  - "Arazaes reading rerun at 7afc8ab6: wake check clean, 8 launches exempted and released"
affects:
  - tests/measure/soak.measure.ts
  - .planning/PROJECT.md
  - docs/PERFORMANCE.md
tech-stack:
  added: []
  patterns: ["sanctioned header-only commit before a measurement rule change", "pure verdict function extracted from the monitor and unit-tested"]
key-files:
  created: []
  modified:
    - tests/measure/soak.measure.ts
    - .planning/PROJECT.md
    - docs/PERFORMANCE.md
    - .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md
decisions:
  - "Soak wake check: a ship the main station launched, in its launch pause (launch end set and ahead of the tick, wakeTick 0, nextThinkTick MAX_AI_TICK), is exempt per step, recorded uncapped, and judged by the ordinary rule from its launch end on; no numeric bound, no end-of-run judgement (test-decision consensus 3:0, option A, 2026-12-09)"
metrics:
  duration: "about 1 h 25 min, including about 11 min of failed attempts to reach the remote machine while it rebooted and 17 min for the remote run"
  completed: 2026-12-09
estimate:
  tokens: 70000
  tasks: 3
actuals:
  tokens: 7500
  tasks: 3
  commits: 5
plan_head_before: 70749714475503e209dd74bfec1e89626953ac8e
plan_head_after: e3b69f00c235e734d2edf88f019c28236c2c75f0
---

# Quick task 261209-ode Plan 01: soak launch-wake exemption Summary

The frozen soak header now sanctions the launch-wake rule (third sanctioned edit). The code exempts a ship the main station launched while it is in its launch pause, records each such ship uncapped as a `SOAK-LAUNCH` reading, and judges it by the ordinary pending-wake rule from its launch end on. Cases A-F test the pure `wakeVerdict` check. The decision is in PROJECT.md. The remote Arazaes rerun at `7afc8ab6` passed: no ship was asleep, and 8 defence Vipers were exempted and released, each with a pending wake.

## Commits

| Task | Commit | Subject |
| ---- | ------ | ------- |
| 1 (header) | `95de728c` | test(261209-ode): soak header: sanction the launch-wake rule (header only). The first executor made this commit; this worktree was branched from it, so no cherry-pick was needed |
| 1 (code) | `448a7821` | test(261209-ode): soak: exempt the launch pause, judge the ship from its launch end |
| 2 | `8d6fa995` | docs(261209-ode): Key Decisions row for the soak's launch-wake rule |
| (interim) | `7afc8ab6` | docs(261209-ode): summary, Tasks 1-2 done, remote Arazaes reading not run. This is the tested commit; it changes only this SUMMARY compared with `8d6fa995` |
| 3 | `e3b69f00` | docs(261209-ode): record the Arazaes soak rerun with the launch-wake rule |

## Task 1 gates

- Header phrases (11), each present once at HEAD~1 and HEAD. The replaced wording ("Two header edits are sanctioned", "The one exemption (the sanctioned") is absent.
- Header commit hunk gate (C = the header commit) is 0, and the header commit has 0 non-comment changed lines. Its stat lists only `tests/measure/soak.measure.ts` (43 insertions, 4 deletions).
- Code commit: `frozen-unchanged`. The header block (through line 259) and the frozen-constants block (55 lines) are byte-identical to the header commit.
- Presence counts: `function wakeVerdict` 1, `interface LaunchRecord` 1, `launchEndTick(ai)` 1, `SOAK-LAUNCH` 2.
- Red, `/tmp/261209-ode/red.log`, with `wakeVerdict` lacking the launchPause branch: `exit=1`. Only Case A failed, "should exempt a ship in its launch pause with its wake cancelled", with `AssertionError: expected 'asleep' to be 'launchPause'`. The count was 1 failed, 5 passed, 3 skipped (the three soak runs).
- Green, `/tmp/261209-ode/green.log`: `exit=0`, 6 passed, 3 skipped.
- Prettier left the file unchanged. `docker compose run --rm lint` exit 0 and `docker compose run --rm typecheck` exit 0, run one after the other.

## Task 2 gates

Row count 1. Field count 5, as in the 261206-ft3 row. The four facts (3:0, step-5-preview#high, 197191, ShipEntity.m:2347-2350) are all present. The row is the last row of the Key Decisions table, before `## Evolution`.

## Task 3: remote Arazaes reading

Run with the plan's variant command (`/tmp/261209-ode/arazaes.sh`: `g0-s92`, epoch 5, `-t 'reading run 1'`). The log is `/tmp/261209-ode/remote-arazaes.log`.

- Wrapper exit line: `exit=0 elapsed=1018s snapshot=7afc8ab6`. Vitest: 1 passed, 8 skipped (9).
- `"asleep":[]`. The other checks were clean too: `aiFaulted` 0, `aiDropped` 0, `nonFinite` [], `unaccounted` [], `d28OutsideShape` 0.
- `SOAK-SUMMARY reading 1: ticks 432000, peak 163 live (raise rule >= 200), stepSim mean 2.297 ms p99 3.568 ms (budget 8.3), destroyed 29 {"2":0,"3":1,"4":19,"5":0,"1a":9,"1b":0}, hash 9b785a10`
- `SOAK-LANDING reading 1: 5 exempted, 202 (sidewinder) 185647-186298 652 ticks landed; 199 (cobramk1) 205075-205861 787 ticks landed; 201 (moray) 209097-210155 1059 ticks landed; 194 (sidewinder) 262585-263256 672 ticks landed; 196 (cobramk1-alt) 266281-267116 836 ticks landed`
- `SOAK-LAUNCH reading 1: 8 exempted`. The full record list:
  - 287 (viper) launched 196815 end 197191 exempt 196815-197190 376 ticks released 197191 wake 197205 next 4294967295
  - 288 (viper) launched 197775 end 198151 exempt 197775-198150 376 ticks released 198151 wake 198157 next 4294967295
  - 289 (viper) launched 199215 end 199591 exempt 199215-199590 376 ticks released 199591 wake 199631 next 4294967295
  - 290 (viper) launched 200415 end 200791 exempt 200415-200790 376 ticks released 200791 wake 200860 next 4294967295
  - 307 (viper) launched 244936 end 245312 exempt 244936-245311 376 ticks released 245312 wake 245315 next 4294967295
  - 308 (viper) launched 245923 end 246299 exempt 245923-246298 376 ticks released 246299 wake 246314 next 4294967295
  - 309 (viper) launched 246883 end 247259 exempt 246883-247258 376 ticks released 247259 wake 247354 next 4294967295
  - 310 (viper) launched 248083 end 248459 exempt 248083-248458 376 ticks released 248459 wake 248469 next 4294967295
- Ship 287's record is exactly the one the plan expected. Every pause lasted 376 ticks. Every ship was released on its launch-end step with a pending wake (between 3 and 95 ticks ahead), and none left the world in its pause or was still paused at the end.
- The final hash `9b785a10` and peak 163 are the same as 25-15's run at `a3cfb840`: the change touches no simulation code. The cost was higher than 25-15's (mean 2.048 to 2.297 ms, p99 3.098 to 3.568 ms) but well inside the 8.3 ms budget. The run started about a minute after the remote machine rebooted, so this is noted as a reading, not judged.
- Recorded in docs/PERFORMANCE.md (the Arazaes bullet of "Phase 25 populated soak with the law") and in a 25-15-SUMMARY.md update bullet. Lint passed (exit 0).

## Deviations from Plan

- The header commit `95de728c` was already HEAD of this worktree's branch, so `git cherry-pick 95de728c` came back empty and was aborted. Its header gates were rerun here with C=HEAD and all pass, so no fix commit was needed.
- The first two remote attempts failed while the remote machine was rebooting (`ssh ... port 22: Connection refused`, wrapper exit 70, nothing ran). An interim SUMMARY (`7afc8ab6`) recorded Task 3 as not run. After the coordinator reported the machine back, the reading ran once at `7afc8ab6`, which changes no code compared with the Task 2 commit `8d6fa995`.

## Known Stubs

None.

## Self-Check: PASSED

- `tests/measure/soak.measure.ts`, `.planning/PROJECT.md`, `docs/PERFORMANCE.md` and the 25-15 SUMMARY are modified as described.
- Commits `95de728c`, `448a7821`, `8d6fa995`, `7afc8ab6` and `e3b69f00` are ancestors of HEAD.
