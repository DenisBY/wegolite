---
status: complete
phase: 25-police-legal-status-bounty-and-rating
source: [25-VERIFICATION.md]
started: 2026-12-10T07:24:43Z
updated: 2026-12-10T16:13:26.340Z
---

## Current Test

[testing complete]

## Tests

### 1. Police Viper flashers lit in flight
expected: Eight purple and magenta lights on each police Viper hull while the police AI has the lamps lit; they go out after the fight
result: pass

### 2. Fire on a trader near a patrol and watch the offence and the police response as played
expected: The shot is seen: police turn on the player, the HUD line reads "Legal status: Offender", police comms appear, F5 shows Offender (7)
result: issue
reported: "Offender (15)"
severity: major

### 3. Kill a wanted pirate
expected: The bounty message with the new balance appears at the kill and the credits rise by 10 x bounty; the rating row on F5 advances at the tally thresholds
result: pass

### 4. Dock as an offender the police marked for fines
expected: A noticeable fined block at the top of docked Home with one of Oolite's three fine texts (and the short-money sentence when credits are short) until launch
result: issue
reported: "Could it be written in red so it is easier to see? Or in a red frame, or highlighted some other way." (owner, translated from Russian; clarified that this means the fine block "You have been fined 5000.0 ₢, and …" on docked Home)
severity: cosmetic

### 5. p95 frame time with the flashers on, in a 30 s police fight on the remote GPU
expected: p95 at or below 16.7 ms; settled draw calls within the 80-call budget
result: pass
source: orchestrator measurement on the remote GPU, 2026-12-10 (docs/PERFORMANCE.md "Police lights on the GPU (Phase 25 check)")
note: Paced 60 Hz p95 16.70 and 16.80 ms (the frame interval); unpaced p95 3.5 ms with 24 lights lit against 3.0 ms with none; 23 to 27 draw calls of 80

### 6. HUD status line legibility
expected: "Legal status: Offender" and "Legal status: Fugitive" are readable and do not hide the bounty or police lines
result: pass

### 7. Re-test of UAT item 2 in the live app: fire a short burst on a clean trader in sight of a patrol, right after a launch or a Continue
expected: The status line reads Legal status: Offender, F5 shows Offender (15) (7 from the offence the police saw, | 8 from the police answering the trader's distress call, not Offender (7)), the police offence line and the trader's distress call are on the radio in the first seconds, the police turn on you, and the message mix on the HUD stays readable
result: pass
note: "Owner screenshots: three GalCop Viper offence lines and the Python's distress call on the radio in the first seconds, Legal status: Offender on the HUD, F5 Offender (15). Three police lines for one offence is FIDELITY E-300 residual (4)."

### 8. Re-test of UAT item 4 in the live app: dock at the main station as an offender the police marked for fines, once with too little money and once with enough
expected: A red-framed GalCop Fine block at the top of docked Home (dark red tint, red corner marks, yellow sentences), with a red OFFENDER tag after a partial payment (and the short-money sentence), and a green CLEAN tag after a full one, until launch
result: pass
note: "Owner screenshots: partial payment shows the red-framed GalCop Fine block with the red OFFENDER tag and both yellow sentences; full payment shows the same block with the green CLEAN tag and one sentence."

## Summary

total: 8
passed: 6
issues: 2
pending: 0
skipped: 0
blocked: 0

## Gaps

- gap_id: G-25-2
  truth: "Firing on a clean trader in sight of police makes the player an Offender, and the police announce the offence on the comms"
  status: resolved
  resolved_by: 25-19-PLAN.md
  resolved_at: 2026-12-10
  reason: "User reported: Offender (15)"
  severity: major
  test: 2
  root_cause: "Two findings. (1) Offender (15) is faithful, not a defect: 7 from the police who saw the hit (offenceCommittedNearby, oolite-priorityai.js:5123-5176) OR 8 from the police answering the trader's distress call (oolite-traderAI.js:34 sendsDistressCalls; standard_distressMessageReceived, oolite-priorityai.js:5036-5059, aggressor.bounty |= 8). 25-RESEARCH.md:425 gives the same worked value (7 | 8 = 15); the UAT expectation 'Offender (7)' was wrong. Measured in a Node twin of the exact UAT save: two writes in the hit tick, 0 -> 7 (seenByPolice) and 7 -> 15 (attackedInnocent). (2) The police comms line is missing because of FIDELITY E-303: Wegolite's comms throttle counts ticks from 0 at each launch, arrival and in-flight Continue, so no priority-4 message (police oolite_offenceDetected) is sent in a world's first 60 s and no priority-2/3 one (the trader's distress call) in its first 10 s; Oolite compares with the game clock, so a fresh AI is never held back. A/B in the twin: start tick 0 gives no comms, start tick 10000 gives three offenceDetected lines and the distress call, status 15 in both."
  artifacts:
    - path: "src/sim/ai/priority/comms.ts"
      issue: "communicate's windows compare with lastCommSent/lastCommHeard that start at tick 0, so the first 10 s / 60 s of every world are silent (E-303)"
    - path: "src/sim/ai/priority/state.ts"
      issue: "lastCommSent and lastCommHeard start at 0, meaning 'just now' rather than 'never'"
    - path: "FIDELITY.md"
      issue: "E-303 records the start-of-world silence as a divergence"
  missing:
    - "Decide with the owner whether a fresh AI's comms are never held back, as in Oolite (a 'never' start value or a game-clock comparison), and re-measure the comms rate and the oracle replays that start at clock 0 (trader/comms-windows, group/distress)"
    - "Correct the test 2 expectation to Offender (15) (seen by police 7 | distress call 8)"
  debug_session: .planning/debug/player-offence-marked-15-not-7.md

- gap_id: G-25-4
  truth: "The D-05 fine block on docked Home stands out, so a fine is noticed at once"
  status: resolved
  resolved_by: 25-20-PLAN.md
  resolved_at: 2026-12-10
  reason: "User reported: could it be written in red so it is easier to see, or in a red frame, or highlighted some other way (translated from Russian; meant the fine block on docked Home)"
  severity: cosmetic
  test: 4
  artifacts: []
  missing: []
