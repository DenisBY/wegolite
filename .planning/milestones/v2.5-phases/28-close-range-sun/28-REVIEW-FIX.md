---
phase: 28-close-range-sun
fixed_at: 2026-12-16T00:50:00Z
review_path: .planning/phases/28-close-range-sun/28-REVIEW.md
iteration: 1
findings_in_scope: 9
fixed: 7
skipped: 1
deferred: 1
status: all_fixed
---

# Phase 28: Code Review Fix Report

**Source review:** `28-REVIEW.md` (gsd-code-reviewer, opus; WR-02 and IN-04 to IN-07 from the external review by Codex gpt-6.2-sol)
**Scope:** all nine findings, and the two test gaps G1 and G2 of `28-VALIDATION.md`. Fixed in one worktree, merged as `f8c45b51`.

| Finding | Outcome | Commit | Note |
|---|---|---|---|
| WR-01 | fixed | `f857207a` | The starfield has `renderOrder` -1, so every body covers it, as in Oolite. The new test builds g0-s163 (its sun lies beyond the star shell) and fails without the fix. It sorts by Three's own rule and renders no pixels. |
| WR-02 | fixed | `f26c0bcc` | Every recorded artefact verdict must be "none"; a planted "artefact" fails. |
| IN-01 | fixed | `d94e9f37` | Documentation only. |
| IN-02 | fixed | `79981806` | The field is gone; its assertion reads ring 4 of the drawn arrays. |
| IN-03 | fixed | `8bf4f8d2` | Both functions live in `tests/helpers/corona-profile.ts`; the comparisons are unchanged. |
| IN-04 | fixed (record) | `2dce7111` | One clause in FIDELITY E-408. |
| IN-05 | fixed | `99df5df4` | Shown with stub tools in a container, not with a real Oolite. |
| IN-06 | deferred | - | Todo `2026-12-16-paused-frame-draws-the-previous-tick.md`. |
| IN-07 | skipped | - | Reason in `28-REVIEW-DISPOSITION.md`. |
| G1 | closed | `83092023` | The drawn shimmer's strength over time, 5 %, catches seven planted faults. |
| G2 | closed | `4386b54d` | Both frame budgets at 1.1 sun radii. |

The pinned rule files and the fixture are untouched. No existing threshold, budget, timeout, golden or hash literal moved.

## Verification

- Remote, at `f8c45b51`: `verify-full` exit 0 in 2581 s, first run (17 859 + 348 unit tests, 224 Chromium tests, 2 + 2 production-bundle tests).
- Local Docker, at `f8c45b51`: `typecheck` and `lint` exit 0; `test:oolite-src` exit 0 against the pinned tree 7437f22 (8 files); `rule-guard.sh 1cbe46ec` exit 0.
