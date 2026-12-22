---
phase: 33-milestone-acceptance
plan: 10
subsystem: acceptance
tags: [release-gate, acceptance-runs, verify-full]
requires: [33-08, 33-09]
provides:
  - "The seven final runs at one frozen commit, 11668ea3: six passed, the companion ejection run missed one floor, explained"
  - "The table of what a later change repeats, valid until the release"
key-files:
  modified:
    - .planning/phases/33-milestone-acceptance/33-RUNS.md
key-decisions:
  - "The companion run's floor `placedDocked` stays frozen although chance decides it; the miss is recorded, and a better floor is a todo (four models voted alike)"
requirements-completed: []
completed: 2026-12-22
status: complete
---

# Phase 33 Plan 10: The final runs Summary

**Six of the seven final runs passed at one frozen commit, `11668ea3`; the seventh, the companion ejection run, missed one floor, and the cause is measured.** Success criterion 4 names the six that passed and does not name the companion run.

## The runs

All on the remote test machine, from a detached worktree at `11668ea3`, on 2026-12-22. CI run 5 on the same commit was green before the freeze.

| Run | Exit | Length | Result |
|---|---|---|---|
| `test:oolite-src` | 0 | 31 s | 1,629 passed; pinned tree 7437f22, 1,116 files, hash equal to the local pin |
| 20-seed run | 0 | 103 s | 21 passed |
| collisions run | 0 | 106 s | 21 passed |
| `e2e-cross` | 0 | 98 s | 18 passed |
| traffic run | 0 | 2,170 s | 21 passed, 0 violations in 20 seeds; shuttles as in Phase 32 |
| `verify-full` | 0 | 3,125 s | 19,703 unit tests (184 skipped), 348 in the second Vitest run, 235 + 2 + 2 browser tests |
| companion ejection run | **1** | 535 s | 6 passed, 4 skipped, **1 failed**: capsules placed near a station and docked, needed 1, got 0 |

## Deviations

1. **The plan's first must-have is not met as written.** It says that all seven runs "ran once each and passed". The companion run ended with exit 1, so the automated check of Task 2, which wants `exit=0` from all seven, fails. The check was not changed.
2. **All runs that had started ran twice.** The first frozen commit, `5fef093d`, was named before its CI run had ended; that run was red (a frame wait too short for a slow runner, fixed in `a634221b`). The companion run missed the same floor there. Its rows are in 33-RUNS.md under "Earlier frozen commit".
3. **The companion run went last**, not first of the long runs: its failure was expected and must not stop the others.

### Why the companion run missed the floor

- Since plan 33-07 a new capsule starts toward the witchpoint, as in Oolite. That moves the path of one capsule at Lave, the only one that docked in Phase 32. A passing trader now takes it in tow 1,267 m from the station, which is Oolite's rule for a contact.
- Without that one line the capsule docks, at the same tick as in Phase 32. Over twelve epochs of Lave 7 of 16 placed capsules dock with the line and 8 of 16 without it. All 10 planet capsules land.
- So one capsule decides the floor, by chance. The journey itself is judged in the Oolite comparison: 10 of 10 docked, 30 of 30 landed (33-COMPARISON.md, C5).
- Opus, Codex, DeepSeek and SubQ (which had read the record first) voted alike: chance, not a defect; keep the frozen rules; run once more as it is and record the result; QUAL-16 and criterion 4 may be met.
- The second result was written down before the run and came as written: only `placedDocked` missed, final hashes `869269d6` and `68b4c193`, no fault, no breach.
- Todo for a floor that chance does not decide: `2026-12-22-companion-run-docked-floor`.

## The success criteria of the phase

| # | Criterion | Evidence |
|---|---|---|
| 1 | Equal world hash at 30, 60 and 144 Hz with every new hazard | `tests/sim/world/stellar-cadence.test.ts`, `tests/sim/heat-cadence.test.ts`, `tests/sim/world/npc-heat-cadence.test.ts`, `tests/sim/escape-pod-cadence.test.ts`, `tests/sim/world/ai-cadence.test.ts` (the live NPC capsule, 33-02), all in the `verify-full` above |
| 2 | Five browser stories | `cabin-heat.spec.ts:446` (planet), `:273` (sun), `:337` (full tank), `escape-pod.spec.ts:220` (eject and rescue), `capsule-rescue.spec.ts:178` (capsule for a fee), all in the `verify-full` above |
| 3 | Comparison with headless Oolite, thresholds first | 33-COMPARISON.md: C3 differed in 2 of 24 rows, fixed in 33-07; every judged scenario agrees since, and again after the fix was narrowed (judged run 4) |
| 4 | The release gate on the remote, and a FIDELITY row for each divergence | the table above without its last row; 33-09-SUMMARY.md, Table 2 |

The acceptance thresholds and detectors were the frozen ones: `tests/guards/frozen-harness.test.ts` passed in the same `verify-full`.

## What a later change repeats

The table with this name in `33-10-PLAN.md` is the rule until the release. A repeated run gets an extra row in "Final runs" with its commit and its cause. In short:

| Changed | Repeat |
|---|---|
| `src/sim/**`, `src/content/**`, `src/app/session/**` | the judged comparison, all seven final runs, CI |
| other files under `src/`, `public/`, `third_party/`; `index.html`, package files, Docker and tool configs | `verify-full`, `e2e-cross`, CI |
| a browser spec | that spec on the remote, CI |
| `tools/oolite-ingest/**`, `scripts/**` | `verify-full`, CI |
| `.github/workflows/**` | the workflow's contract test, CI |
| other files under `tests/`, a Vitest config | the comparison if the measure reads it, the unit suite, each final run that reads it, CI |
| `NOTICE`, `LICENSE`, `ASSETS.md`, `CHANGELOG.md` | the unit suite, lint, `compliance-shipped.spec.ts` on a new build |
| `FIDELITY.md`, PROJECT.md, README, AGENTS.md, `docs/**`, other `tools/`, todos | the unit suite, lint, `test:oolite-src` |
| phase and milestone records, STATE, ROADMAP, REQUIREMENTS | nothing |

## Closing steps (orchestrator)

These are not part of this plan's work.

1. The phase's code review and its fixes. **Done early**, before the freeze (33-REVIEW.md, all findings resolved).
2. Open: the phase verification against the four criteria (`33-VERIFICATION.md`) and the status of `33-VALIDATION.md`. Repeats nothing.
3. Open: the checkoff of QUAL-16 in REQUIREMENTS.md, only after the verification passed; then ROADMAP.md and STATE.md. Repeats nothing.
4. Open: the milestone audit with `/gsd-audit-milestone` (D-11). Repeats nothing.
5. Open: `/gsd-complete-milestone`. It changes PROJECT.md, so the unit suite, lint and `test:oolite-src` follow it.
6. Open: the release and the end of the draft pull request. A separate step, outside this phase.

## Self-Check

- One line `Frozen commit:` in 33-RUNS.md; seven rows at `11668ea3`; earlier rows in their own section.
- `git diff --name-only 11668ea3 HEAD` lists phase records only; the worktree of the runs is removed.
- Task 1's automated check passes. Task 2's fails on the companion run, as said above.
