---
phase: 28
review: 28-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "Stars are drawn over the sun's disc when the sun is farther than the star shell"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "The artefact audit accepts a confirmed artefact"
  - id: IN-01
    severity: info
    disposition: fixed
    title: "PERFORMANCE.md says the sun's arrays upload only when the distance changes"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "`SunBody.coronaRadius` has no production reader"
  - id: IN-03
    severity: info
    disposition: fixed
    title: "`coronaProfile` and `greenClamp` are production exports that only tests use"
  - id: IN-04
    severity: info
    disposition: fixed
    title: "The corona stands still while the flight view is not drawn"
  - id: IN-05
    severity: info
    disposition: fixed
    title: "A recording can outlive Oolite"
  - id: IN-06
    severity: info
    disposition: deferred
    title: "The first paused redraw shows the previous tick's pose"
  - id: IN-07
    severity: info
    disposition: skipped
    title: "The wash's screen coverage rests on the shader text"
open: 0
total: 9
recorded: 2026-12-16T00:30:00.000Z
---

# Phase 28: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | fixed | f857207a |
| WR-02 | warning | fixed | f26c0bcc |
| IN-01 | info | fixed | d94e9f37 |
| IN-02 | info | fixed | 79981806 |
| IN-03 | info | fixed | 8bf4f8d2 |
| IN-04 | info | fixed | 2dce7111 (recorded in FIDELITY E-408; no code change: the noise is random and the pattern was hidden, so nobody can see the difference) |
| IN-05 | info | fixed | 99df5df4 |
| IN-06 | info | deferred | todo 2026-12-16-paused-frame-draws-the-previous-tick.md: older than the phase, touches every drawn body |
| IN-07 | info | skipped | The check would need a pixel readback, which the browser specs avoid by rule (D-08, tests/e2e/helpers/probe.ts); the shader is older than the phase; the overlay's triangle is proven to cover the screen; the live browser check looks at the picture |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
