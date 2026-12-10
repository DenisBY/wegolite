---
phase: 25
review: 25-REVIEW.md
titles: json
findings:
  - id: IN-01
    severity: info
    disposition: fixed
    title: "The station launch queue can fill in play and a launch past the cap is dropped; the comment said only a crafted snapshot fills it (fix A3, ba12b5b3, completed in 0fece0eb)"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "A queued launch dropped in releasePending still counted towards the police and defence caps (fix A2, 7c0da442, completed in 0fece0eb)"
  - id: IN-03
    severity: info
    disposition: fixed
    title: "queuePolice repeated the same role draw after a missing role, so one missing role suppressed the whole call (fix A1, cfd48d8a)"
---

# Phase 25 code review disposition

The rows above cover `25-REVIEW.md`, the gsd-code-reviewer pass over the 102 changed files.

The cross-AI reviews and the orchestrator's triage are in `.review-diagnostics/20261209-code-review/`. The reviewers were fable, deepseek, nemotron, step-5 and SubQ Savant. Every claim was checked against the code and against Oolite at 7437f22. Their accepted items are fixed too:

- A1 includes a LOW from fable (the repeated role draw);
- A2 includes LOW 1 from deepseek (the uncounted drop);
- A3 includes fable's point on the `enqueue` comment;
- A4 is fable's Q1, the station-group half of the escort release, recorded in FIDELITY E-206: d09b7161.

The triage declines every other item with a reason. Among them:

- nemotron's two HIGHs are false: the station's target before `launchPolice`, and the fine roll's divisor;
- step-5's MEDIUM is false: Oolite gives no kill for a subentity.

A1 to A4 are described in `25-REVIEW-FIX.md`. The fixes had their own cross-AI review, with the result non-blocking (`.review-diagnostics/20261209-fix-review/triage.md`). Its items were fixed in 0fece0eb. The one exception is deepseek's MEDIUM, a repeated draw across two police calls in one tick after a skipped role. It is recorded as a residual in FIDELITY E-376: it needs a role that no vendored record lacks.
