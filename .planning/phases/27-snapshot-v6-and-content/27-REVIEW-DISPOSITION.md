---
phase: 27
review: 27-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: open
    title: "`isCrewRecord` and `isMalformedCrew` accept a sparse seed, so a \"valid\" crew hashes as `undefined` and its snapshot cannot be restored"
  - id: WR-02
    severity: warning
    disposition: open
    title: "`requireFiniteEntity` skips the new crew leaves, so a non-finite crew number snapshots as `null` instead of being refused"
  - id: IN-01
    severity: info
    disposition: open
    title: "The player's new combat fields are neither reset at docking nor saved, so a docked hash will depend on whether the game was reloaded once Phase 30 writes them"
  - id: IN-02
    severity: info
    disposition: open
    title: "The `?test=1` equipment hook can now grant the escape pod and the heat shield, but its doc still says the set is what F3 can install"
  - id: IN-03
    severity: info
    disposition: open
    title: "The crew copier and the seed length are written twice"
  - id: IN-04
    severity: info
    disposition: open
    title: "The texture-owner dedupe comment overstates what stays unchanged"
open: 6
total: 6
recorded: 2026-12-14T05:19:57.370Z
---

# Phase 27: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | open | - |
| WR-02 | warning | open | - |
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| IN-04 | info | open | - |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
