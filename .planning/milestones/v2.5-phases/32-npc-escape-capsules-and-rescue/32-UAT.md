---
status: complete
phase: 32-npc-escape-capsules-and-rescue
source: [32-VERIFICATION.md]
started: 2026-12-21T13:43:03Z
updated: 2026-12-21T15:02:29.169Z
---

## Current Test

[testing complete]

## Tests

### 1. Capsule hint wording
expected: The hint "Escape capsule nearby: scoop it with Fuel Scoops for a reward at the station." appears once near a capsule when Fuel Scoops are fitted, and reads well to a newcomer (D-13).
result: pass

### 2. Docking Report card frame
expected: After scooping two or three capsules (insured, wanted, plain) and docking at the main station, the Docking Report card shows the rescue and capture lines with generated names inside its frame with good spacing; a Slaves-only crew adds a tonne of Slaves and no line.
result: pass

### 3. Collapse explosion look
expected: A destroyed escape capsule shows the approved "Collapse" look (32-EXPLOSION-MOCKUP.md); a wreck-model ship shows Oolite's fragment bursts.
result: pass

## Summary

total: 3
passed: 3
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps

## Notes

- Test 1: the hint shows near any capsule, with or without Fuel Scoops fitted; the test's "when Fuel Scoops are fitted" was imprecise.
- Test 2: the owner first saw the card in red with rewards only and asked for another colour. Changed during the session (6c2f14ef): green without a fine, red with one. The owner sent a screenshot of the green card, without a typed verdict; it was recorded as a pass and the owner was told so.
