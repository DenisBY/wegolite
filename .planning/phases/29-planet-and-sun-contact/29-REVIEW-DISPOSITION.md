---
phase: 29
review: 29-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "A live explosion cloud is cut off while the pool still has free slots"
  - id: IN-01
    severity: info
    disposition: fixed
    title: "The soak cannot tell a planet death from an unexplained one"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "A wreck test claims a per-model check that it cannot make"
  - id: IN-03
    severity: info
    disposition: fixed
    title: "A wreck's cloud survives docking"
  - id: IN-04
    severity: info
    disposition: deferred
    title: "A comms line sent on the sender's last tick is dropped"
  - id: IN-05
    severity: info
    disposition: skipped
    title: "The landing exemption does not ask for a ship"
  - id: IN-06
    severity: info
    disposition: skipped
    title: "The dust factor builds a ship field per frame"
open: 0
total: 7
recorded: 2026-12-16T20:30:00.000Z
---

# Phase 29: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | fixed | afeb56f3 |
| IN-01 | info | fixed | 8a487327: the soak's class 6, by a 3:0 test-decision vote; widened to a dodging lander in 78fa7308. The same gap in the repopulation soak is the todo 2026-12-16-repop-soak-contact-class.md |
| IN-02 | info | fixed | 2e5f6ffc |
| IN-03 | info | fixed | 325f4a00 |
| IN-04 | info | deferred | todo 2026-12-16-comms-from-a-ship-that-dies-this-tick.md |
| IN-05 | info | skipped | No pod or plate is ever put into LAND_ON_PLANET; the exemption for a dodging lander (D-01a) asks for an AI, which no pod has (2b171712) |
| IN-06 | info | skipped | A constant number of small objects per frame, beside contact arrays the function already builds; two reviewers found it sound (29-REVIEW.md) |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.

## The re-review of the D-01a fix (`0141c95d..78fa7308`, codex and deepseek)

Round 2 found nothing blocking by majority. Three remarks stay without a change:

- **A pod with a valid AI and a saved landing, restored from a hand-edited save, is spared for good** (codex medium, deepseek low). The game never makes one (IN-05), and the result is a pod that hangs inside the planet.
- **The soak also counts a dodging lander whose AI faulted** (both, low). Such a run fails on `aiFaulted` anyway, so the second line changes no verdict.
- **The fault test sets `ai = null` itself** (codex, low). The fault handler's own tests hold that it removes the AI.
