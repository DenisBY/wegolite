---
phase: 27
review: 27-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "`isCrewRecord` and `isMalformedCrew` accept a sparse seed, so a \"valid\" crew hashes as `undefined` and its snapshot cannot be restored"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "`requireFiniteEntity` skips the new crew leaves, so a non-finite crew number snapshots as `null` instead of being refused"
  - id: IN-01
    severity: info
    disposition: deferred
    title: "The player's new combat fields are neither reset at docking nor saved, so a docked hash will depend on whether the game was reloaded once Phase 30 writes them"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "The `?test=1` equipment hook can now grant the escape pod and the heat shield, but its doc still says the set is what F3 can install"
  - id: IN-03
    severity: info
    disposition: fixed
    title: "The crew copier and the seed length are written twice"
  - id: IN-04
    severity: info
    disposition: fixed
    title: "The texture-owner dedupe comment overstates what stays unchanged"
open: 0
total: 6
recorded: 2026-12-14T05:19:57.370Z
---

# Phase 27: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | fixed | cd2abb15 |
| WR-02 | warning | fixed | c7d0a9e1 |
| IN-01 | info | deferred | Phase 30: todo 2026-12-14-player-heat-fuel-persistence.md plus tripwire tests/guards/player-heat-fuel-persistence-tripwire.test.ts (6e423938) |
| IN-02 | info | fixed | 9f151186 |
| IN-03 | info | fixed | 59666503 (SEED_BYTES reused; copyCrewSnapshot kept: the readonly seed tuple does not assign to the mutable snapshot seed without a cast) |
| IN-04 | info | fixed | 58eba68f |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
