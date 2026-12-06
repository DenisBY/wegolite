---
quick_id: 261206-ft3
reviewed: 2026-12-06
range: 666f0f56..9d9c5773
reviewers: [opus (gsd-code-reviewer), opencode-go/deepseek-v4.1-flash, nvidia/nemotron-3-ultra-550b-a55b#high, nvidia/step-5-preview#max]
status: fixed
findings:
  - id: R1
    severity: warning
    disposition: fixed
    title: "Soak wake rule reports a lander's collision avoidance (AVOID_COLLISION with LAND_ON_PLANET saved) as asleep"
    found_by: [opus, deepseek]
    fix: [e4491abb (header only), 3c6aadab]
  - id: R2
    severity: info
    disposition: fixed
    title: "land.ts header and hasCutThrustToLand equate the squared retreat confidence with facing away"
    found_by: [opus, step5]
    fix: [c98e38ce]
  - id: R3
    severity: info
    disposition: fixed
    title: "Stale Oolite cite ShipEntity.m:9579-9580 (should be 9581-9582) in PERFORMANCE.md, 23.1-18-SUMMARY, the closed todo"
    found_by: [deepseek, step5]
    fix: [c98e38ce, PERFORMANCE.md past tense for the superseded "waits for an owner question" (step5)]
  - id: R4
    severity: info
    disposition: fixed
    title: "FIDELITY E-273 and PROJECT.md overstate: a ship nosed exactly at the centre lands; only an off-centre nose backs away"
    found_by: [deepseek]
    fix: [c98e38ce]
  - id: R5
    severity: info
    disposition: fixed
    title: "Soak rule blind spots (late landing at run end, lander near the sun, listener death excuse) not named in the header"
    found_by: [opus, step5]
    fix: [e4491abb]
  - id: R6
    severity: warning
    disposition: rejected
    title: "Strict < 0 boundary of nosePointsAway can hang a perpendicular ship"
    found_by: [nemotron]
    reason: "At dot = 0 the squared retreat confidence is about 0, so the MAX_COS2 test already fails and the retreat steering keeps turning (opus verified track.ts:193 and the 0.01 fallback pitch); no hang."
  - id: R7
    severity: warning
    disposition: rejected
    title: "Reading runs have no early-exit excuse in judgeLandings"
    found_by: [nemotron]
    reason: "The reviewer's own scenario shows the behaviour is correct; reading runs always fly SOAK_STEPS."
---

# Code review: quick task 261206-ft3

The steering change and the new red-then-green test were found correct by every reviewer. Opus re-ran the red
check on the old `land.ts`. Step-5 answered last (about an hour); its three findings matched R2, R3 and R5, plus
the stale "waits for an owner question" clause in PERFORMANCE.md, now in the past tense.

The soak fix (R1) widens the landing state under the same consensus rule (3:0, 2026-12-06). The remote soak
rerun at c98e38ce is recorded below.

## Remote soak after the fixes

Snapshot c98e38ce, `tests/measure/soak.measure.ts` on the remote: exit 0, 3 of 3 runs, 1946 s. Each run exempted
the same six landers (203, 206, 193, 195, 212, 213; 659 to 1,267 ticks), and every one retired as `landed`. No
lander's collision avoidance fired in these runs, so the widened state is checked by review, not by a reading.
