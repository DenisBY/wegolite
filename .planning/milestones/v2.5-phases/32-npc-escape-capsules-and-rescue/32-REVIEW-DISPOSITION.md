---
phase: 32
review: 32-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "The station-launch crew rule depends on a copied private constant and an implicit escort-capacity-0 marker"
  - id: IN-01
    severity: info
    disposition: fixed
    title: "The abandonment comments promised an admitted launch that can still be refused"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "spawnTestCapsules is not all-or-nothing as the hook contract says"
  - id: IN-03
    severity: info
    disposition: accepted
    title: "Crew-rule branches that stock content cannot reach (kept as guards, documented)"
  - id: IN-04
    severity: info
    disposition: fixed
    title: "The CHANGELOG omitted two user-visible changes of the phase"
  - id: EX-01
    severity: warning
    disposition: fixed
    title: "An abandoning group leader stayed its group record's leader (fixed in the second pass, option (b))"
  - id: EX-02
    severity: warning
    disposition: fixed
    title: "The tractor matched velocity against the pod's drift only"
  - id: EX-03
    severity: warning
    disposition: fixed
    title: "The departure pass could take a towed capsule in as docked"
  - id: EX-04
    severity: info
    disposition: accepted
    title: "A scooped capsule relaunches at full energy (FIDELITY E-456)"
  - id: EX-05
    severity: warning
    disposition: fixed
    title: "A queued escort could take an abandoned mother (fixed in the second pass)"
  - id: EX-06
    severity: info
    disposition: fixed
    title: "The self-destruct deadline could wrap at uint32"
  - id: EX-07
    severity: info
    disposition: deferred
    title: "The ejection soak counts an unexplained loss of a once-towed capsule as scooped (frozen measure, report only)"
  - id: EX-08
    severity: info
    disposition: fixed
    title: "FIDELITY E-84 stated ten particles always"
  - id: EX-09
    severity: info
    disposition: accepted
    title: "A ship that abandons during its station launch loses its launching state (FIDELITY E-457)"
  - id: EX-10
    severity: info
    disposition: fixed
    title: "A towed capsule kept the hulk as its owner (cargo-pod residual in a todo)"
  - id: EX-11
    severity: info
    disposition: fixed
    title: "WorldView.equipment still said EQ_ESCAPE_POD is false"
  - id: EX-12
    severity: info
    disposition: no_change_needed
    title: "capsuleOrientation's comment said the half turn is about X (not a bug)"
---

# Phase 32 — Code review disposition

What happened to each finding of `32-REVIEW.md` (gsd-code-reviewer) and of the external reviewers' findings
(`EX-*`: Fable, Codex, SubQ, DeepSeek; collected in the review diagnostics). Details and commits are in
`32-REVIEW-FIX.md` (first pass, "Second pass" and "Fix review rounds 2 and 3").

- **accepted** rows are recorded Oolite divergences: E-456 and E-457 in `FIDELITY.md`, with the fix review's
  reviewer agreement in each row. IN-03's branches stay as documented guards.
- **deferred**: EX-07 is a weakness of the frozen ejection-soak classification; changing the frozen measure needs its
  own decision. The cargo-pod owner residual of EX-10 is the todo
  `2026-12-21-cargo-pod-owner-during-and-after-a-tow.md`.
- Fix review: round 1 BLOCKING (5/5, EX-01 broken in play), round 2 NON-BLOCKING (Opus, Fable, SubQ, DeepSeek;
  Codex objected on wording and the `setPrimaryRole` guard, both fixed in be4ada68), round 3 NON-BLOCKING (Codex,
  SubQ; 0 HIGH).
