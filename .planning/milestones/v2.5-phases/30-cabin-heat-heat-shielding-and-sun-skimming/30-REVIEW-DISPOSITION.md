---
phase: 30
review: 30-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "The overheating warning is checked per rendered frame, so whether it fires depends on the frame rate"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "The heat geometry is read in double precision where Oolite reads GLfloat"
  - id: IN-01
    severity: info
    disposition: fixed
    title: "The scoop HUD path allocates on every drawn frame"
open: 0
total: 3
recorded: 2026-12-18T08:30:00.000Z
---

# Phase 30: Code Review Disposition

Reviewers: gsd-code-reviewer (Opus) over the evidence of Codex gpt-6.2-sol, Fable, DeepSeek and SubQ (DeepSeek and SubQ CLEAN). All three findings are fixed; see `30-REVIEW-FIX.md`.

| Finding | Disposition | Commit | Note |
|---|---|---|---|
| WR-01 | fixed | `8435b868`, `8a11e329` | The warning is asked once per fixed step in the sim driver and posted by the next frame; a cadence test shows it once at 30, 60 and 144 Hz and failed at 30 Hz on the old code. |
| WR-02 | fixed (record fix) | `252f2fa7` | The model vote chose the record fix, A 3 to B 1 (DeepSeek, SubQ, the reviewer's recommendation for A; Codex for B; Fable's review also called the record fix enough). The heat.ts header and the `airResistanceAt` doc no longer claim float32 geometry; FIDELITY E-429 records the divergence and four rows link to it. No code or pin changed. |
| IN-01 | fixed | `8da46a23` | `holdPodsUsed` counts the docked manifest; the scoop geometry and static fills are module constants. |

The plan 30-03 cleanup item (the bare dive height tolerance, 30 m to 5 m) was fixed in the same pass (`87657334`).

The test-setup question put to the reviewers (the escorted Boa of `sun-skim.scenario.test.ts` flies in from 3.2 sun radii, not from 1.35 radii as plan 30-10 said) was judged sound by all five reviewers: from 1.35 radii the escorts never burn, and the kept assertions match the measured burn at 1.33 radii in Oolite.
