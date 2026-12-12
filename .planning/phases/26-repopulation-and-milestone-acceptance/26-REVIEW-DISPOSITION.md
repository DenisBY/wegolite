---
phase: 26
review: 26-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "The frozen traffic runner builds its world through tests/helpers/ai-world.ts, which no pin covered; aiWorldTwin, placePlayerNear and treeOf are now pinned (their private helpers cannot be: the guard extracts exported functions only)"
  - id: IN-01
    severity: info
    disposition: deferred
    title: "ceiling-skipped also covers a refusal by the world's group or id bounds (todo 2026-12-12-repopulation-robustness-followups.md, item 1)"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "A confirmed overwrite refused for a tainted session now shows the Save skipped notice"
  - id: IN-03
    severity: info
    disposition: deferred
    title: "The one-character-change guard case cannot fail (todo 2026-12-12-repopulation-robustness-followups.md, item 4)"
---

# Phase 26 code review disposition

The rows above cover `26-REVIEW.md`, the gsd-code-reviewer pass (Opus) over the 104 changed files.

Two cross-AI reviewers read slices of the same diff: deepseek (the repopulator) and nemotron (world state, step and
session). Their reports are in `.review-diagnostics/20261212-code-review/`. Every claim was checked against the code
and against Oolite at 7437f22.

- **Fixed:** deepseek LOW 3, the gate count is a literal copy of the table's length: a test now holds
  `REPOPULATOR_GATES` at `REPOP_GATE_COUNT`. Nemotron's patrol points are taken in part: FIDELITY E-375's row now
  records that a queued patrol is built when it launches, and that its role draw comes from the station's stateless
  fork, as the police and defence rows already say for theirs.
- **Deferred** to `.planning/todos/pending/2026-12-12-repopulation-robustness-followups.md`: deepseek LOW 1
  (repopulation without the launch facts) and LOW 2 (the clock at `MAX_UINT32`). No game reaches either, and a fix
  under `src/sim/world/**` needs the acceptance reruns.
- **Declined:**
  - Nemotron HIGH 1 is false: `configurationAppointGroupLeader` is ported (`configurations-pirate.ts:311`) and
    gives the police leader its role (`leaderRole` "police", `flags.ts:143`).
  - Nemotron HIGH 2's ceiling claim is false: `hasRoomFor` counts the queued patrol, so live and queued stay within
    152. Its fidelity half is the FIDELITY fix above.
  - The MEDIUM on wasted queue slots needs a ship with no record, which the vendored data never has.
  - The sanitizer ungrouping a stale traffic entry is its repair design. The patrol asked for again at the next
    calm evaluation (60 s later) at the ceiling is recorded in the ceiling row (E-394).

## Fable review (2026-12-12, after the fixes)

An independent Claude Fable review of `62af8637..HEAD` (`src` plus the phase's tests and tools), run after the
owner noted that the critical tier calls for fable. Two scratch soaks forked the world through the snapshot codec
(Lave 15 forks, Riedquat 6) with no hash mismatch. Verdict NON-BLOCKING: no HIGH or MEDIUM, five LOW.

- **Fixed:**
  - F-01, FIDELITY E-395 claimed a port-size refusal the code does not make. The row now says `fitsInDock:` is not
    tested because every hull the station launches fits all three ports.
  - F-02, a station-launched record without a priority tree is dropped with its escorts. The same row now records
    it, and a tripwire test fails when either fact stops holding.
  - F-05, the initial population's witchpoint ships lack the exit pose. E-393 now records the divergence; the code
    fix stays with the todo `2026-12-11-initial-witchpoint-exit-pose`, because it moves the twin hashes.
- **Deferred** to `.planning/todos/pending/2026-12-12-repopulation-robustness-followups.md` (items 5 and 6):
  - F-03, station launches at the world's 256 group records lose the mother link and blind the patrol check.
  - F-04, the sanitizer trusts a queued entry's group id.
  Both need 256 live groups or a forged world snapshot, which player saves do not carry.
