---
created: 2026-12-02T21:45:00.000Z
title: Record an escort fixture where the attacker is only in the mother's defense targets
area: ai
severity: minor
resolves_phase: 23.1
files:
  - tools/ai-harness/ai-record.ts
  - tests/oracles/ai/fixtures/escort/
  - tests/sim/ai/priority/escort.replay.test.ts
---

## Problem

The escorts' defensive entry (`conditionMothershipUnderAttack` →
`configurationAcquireDefensiveEscortTarget`) is pinned by `escort/mother-attacked`:
making the configuration return at once fails five tests. But swapping it for the
offensive configuration passes every test, because the only recorded walk has
the mother's own target equal to her attacker (found by the Phase 23 gate test
consensus, fable, Q4).

## Solution

Record one more escort fixture in which the mother is under attack while her own
target is none or another ship, so the attacker is only in her defense targets;
replay it whole. Fits 23.1, when fights are switched on.

## Resolution

Closed by plan 23.1-02 (2026-12-05): fixture `tests/oracles/ai/fixtures/escort/defensive-entry.json` (scenario `escort/defensive-entry`) records the mother under attack with no target of her own, the attacker only in her defense targets; `tests/sim/ai/priority/escort.replay.test.ts` replays it whole, and swapping `configurationAcquireDefensiveEscortTarget` for the offensive configuration now fails it.
