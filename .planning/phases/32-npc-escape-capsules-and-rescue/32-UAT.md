---
status: testing
phase: 32-npc-escape-capsules-and-rescue
source: [32-VERIFICATION.md]
started: 2026-12-21T13:43:03Z
updated: 2026-12-21T13:43:03Z
---

## Current Test

number: 1
name: Capsule hint wording
expected: |
  Flying with Fuel Scoops within scanner range of an escape capsule (test hook `spawnTestCapsules` under `?test=1&traffic=1`, or real traffic), the hint "Escape capsule nearby: scoop it with Fuel Scoops for a reward at the station." appears once and reads well to a newcomer (divergence D-13).
awaiting: user response

## Tests

### 1. Capsule hint wording
expected: The hint "Escape capsule nearby: scoop it with Fuel Scoops for a reward at the station." appears once near a capsule when Fuel Scoops are fitted, and reads well to a newcomer (D-13).
result: [pending]

### 2. Docking Report card frame
expected: After scooping two or three capsules (insured, wanted, plain) and docking at the main station, the Docking Report card shows the rescue and capture lines with generated names inside its frame with good spacing; a Slaves-only crew adds a tonne of Slaves and no line.
result: [pending]

### 3. Collapse explosion look
expected: A destroyed escape capsule shows the approved "Collapse" look (32-EXPLOSION-MOCKUP.md); a wreck-model ship shows Oolite's fragment bursts.
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
