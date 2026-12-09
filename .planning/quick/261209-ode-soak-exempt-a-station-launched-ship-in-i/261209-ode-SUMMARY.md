---
phase: quick-261209-ode
plan: 01
subsystem: tests/measure
status: partial
tags: [soak, measurement, ai, launch, frozen-header]
requires: []
provides:
  - "soak launch-wake rule: a ship in its station launch pause with its wake cancelled is exempt per step and judged by the ordinary rule from its launch end (third sanctioned header edit)"
  - "wakeVerdict: a pure pending-wake check with unit cases A-F"
  - "SOAK-LAUNCH reading: every exempted ship recorded uncapped with how its pause ended"
  - "PROJECT.md Key Decisions row: Soak wake check and station launches (quick task 261209-ode)"
affects:
  - tests/measure/soak.measure.ts
  - .planning/PROJECT.md
tech-stack:
  added: []
  patterns: ["sanctioned header-only commit before a measurement rule change", "pure verdict function extracted from the monitor and unit-tested"]
key-files:
  created: []
  modified:
    - tests/measure/soak.measure.ts
    - .planning/PROJECT.md
decisions:
  - "Soak wake check: a ship the main station launched, in its launch pause (launch end set and ahead of the tick, wakeTick 0, nextThinkTick MAX_AI_TICK), is exempt per step, recorded uncapped, and judged by the ordinary rule from its launch end on; no numeric bound, no end-of-run judgement (test-decision consensus 3:0, option A, 2026-12-09)"
metrics:
  duration: "about 45 min, including two failed attempts to reach the remote test machine (about 11 min)"
  completed: 2026-12-09
estimate:
  tokens: 70000
  tasks: 3
actuals:
  tokens: 6500
  tasks: 2
  commits: 3
plan_head_before: 70749714475503e209dd74bfec1e89626953ac8e
plan_head_after: 8d6fa995bb6ecde7c1d3b04c853d66c6ed01e618
---

# Quick task 261209-ode Plan 01: soak launch-wake exemption Summary

The frozen soak header now sanctions the launch-wake rule (third sanctioned edit). The code exempts a ship the main station launched while it is in its launch pause, records each such ship uncapped as a `SOAK-LAUNCH` reading, and judges it by the ordinary pending-wake rule from its launch end on. Cases A-F test the pure `wakeVerdict` check. The decision is in PROJECT.md. **Task 3, the remote Arazaes reading, did not run:** the remote test machine refused ssh for the whole session.

## Commits

| Task | Commit | Subject |
| ---- | ------ | ------- |
| 1 (header) | `95de728c` | test(261209-ode): soak header: sanction the launch-wake rule (header only). The first executor made this commit; this worktree was branched from it, so no cherry-pick was needed |
| 1 (code) | `448a7821` | test(261209-ode): soak: exempt the launch pause, judge the ship from its launch end |
| 2 | `8d6fa995` | docs(261209-ode): Key Decisions row for the soak's launch-wake rule |
| 3 | none | Not run: the remote was unreachable (see below) |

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

## Task 3: remote Arazaes reading (NOT RUN)

- Attempt 1 at snapshot `8d6fa995`: `ssh: connect to host 192.168.178.51 port 22: Connection refused`, `sync failed`, wrapper exit 70. No `exit=` line was printed and nothing ran remotely.
- The host answered ping (0% loss), but sshd refused connections. A bounded retry tried ssh every 30 s for about 10 minutes and got "ssh still refused after 20 attempts". The run never started.
- So there is no SOAK-SUMMARY, SOAK-LANDING or SOAK-LAUNCH reading, no asleep array and no other check result. This SUMMARY does not claim that the wake check passes.
- Not done because they depend on the run's result: the docs/PERFORMANCE.md sentence on the Arazaes bullet (Task 3 step 4), the 25-15-SUMMARY.md update bullet (step 5), and their commit (step 6).
- To finish: once ssh to the remote works, run `~/.claude/scripts/wegolite-remote-run.sh run --rm test sh -lc "$(cat /tmp/261209-ode/arazaes.sh)" > /tmp/261209-ode/remote-arazaes.log 2>&1` from this branch (tested HEAD `8d6fa995`, or a later commit that changes no code). Then apply Task 3 steps 3-6 and their stop rules. `/tmp/261209-ode/arazaes.sh` holds the plan's variant command unchanged.

## Deviations from Plan

- The header commit `95de728c` was already HEAD of this worktree's branch, so `git cherry-pick 95de728c` came back empty and was aborted. Its header gates were rerun here with C=HEAD and all pass, so no fix commit was needed.
- Task 3 is blocked on infrastructure (remote sshd down), as described above. Nothing else deviates.

## Known Stubs

None.

## Self-Check: PASSED

- `tests/measure/soak.measure.ts` and `.planning/PROJECT.md` are modified as described.
- Commits `95de728c`, `448a7821` and `8d6fa995` are ancestors of HEAD.
- Task 3 is reported as not run, not as passed.
