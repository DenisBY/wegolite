---
phase: 35
review: 35-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: open
    title: "A launching player is not hurt by a missile's blast"
  - id: WR-02
    severity: warning
    disposition: open
    title: "The test launch counts hulks and capsules among the ships"
  - id: WR-03
    severity: warning
    disposition: open
    title: "A missile hit during its launch evasion answers nothing, and no row says so"
  - id: IN-01
    severity: info
    disposition: open
    title: "A tick without a missile makes a few empty arrays"
  - id: IN-02
    severity: info
    disposition: open
    title: "An ident lock on a missile shows the raw key"
  - id: IN-03
    severity: info
    disposition: open
    title: "Two comments are out of date"
  - id: IN-04
    severity: info
    disposition: open
    title: "Citations of source lines in `FIDELITY.md` and one guard comment have moved"
open: 7
total: 7
recorded: 2026-12-25T04:57:54.473Z
---

# Phase 35: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | open | - |
| WR-02 | warning | open | - |
| WR-03 | warning | open | - |
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| IN-04 | info | open | - |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
