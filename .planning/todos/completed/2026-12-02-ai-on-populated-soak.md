---
created: 2026-12-02T21:45:00.000Z
title: Soak an AI-on populated world before the AI switch-on (with correctness checks)
area: ai
severity: major
resolves_phase: 23.1
files:
  - tests/helpers/ai-world.ts
  - vitest.measure.config.ts
  - tests/app/session/test-flags.test.ts
---

## Problem

Phase 23 proved the trader and escort AI in replays and in scenarios of seconds
to minutes of simulated time; the only long run (23-30's early cost reading, 10
simulated minutes, 134 ships, 81 priority AIs) asserted only the ship count and
that the player lived. AI is off in ordinary play until 23.1 switches it on
(D-19), and 23.1's D-05 soak is planned to measure the entity peak only.

A 60-minute run of g0-s166 epoch 2 by the gate's test consensus (fable, on the
code before review fix F1) found 0 faults, drops and repairs, but 3 priority-AI
traders (two fer-de-lances in `AVOID_COLLISION` at ~265-299 m/s, one cobra3-trader
in `FLY_TO_DESTINATION` at 96 m/s) destroyed by the main station at the dock
mouth (518-584 m from its centre) between minutes 44 and 46, with no fight
staged. The cause was not established (the D-01 stand-in's missing approach
queue is a suspect, not a finding). Logs:
`/tmp/claude-1027/-home-opencode-git-wegolite/e440c03f-e15b-408e-b536-43a83fe2dc6a/scratchpad/consensus-exp/`
(may be gone after a reboot). Re-checked on main `d8dcf908` (after review fix F1, 2026-12-02, local Docker, 50 simulated minutes): identical outcome, 3 `shipDestroyed` by the main station (ids #156 etc., the first a trader-courier fer-de-lance in `AVOID_COLLISION` at ~263 m/s taking 11-per-tick hits at ~550 m from the station centre), 0 faults, 0 drops, 0 repairs, 0 non-finite values, no AI asleep forever. So F1 (capture on pose) did not cause or cure it.

## Solution

Before the commit that flips `AI_DEFAULT` (its test carries the tripwire
message naming this todo), add a soak on `aiWorldTwin` (about 30-60 simulated
minutes, the largest anarchy for D-05) that asserts, besides the entity peak:
no `aiFaulted` of any site; `aiDropped` 0 (or bounded and recorded); repairs 0;
the player alive; no NaN or non-finite position or velocity; every live AI with
a wake pending in the future; every AI ship that leaves accounted for by a
retire reason; no `shipDestroyed` without a staged fight (or a recorded,
explained count); the same final state hash across two runs and across 30/60/
144 Hz. Explain and fix the station deaths above, or record them in FIDELITY.

Decided by the Phase 23 gate test consensus Q3 (5 of 5: defer to 23.1 with a
todo and a tripwire).

## Resolution

Closed on 2026-12-06 by plan 23.1-20, in its switch-on commit. The soak itself ran in plan 23.1-18 (`tests/measure/soak.measure.ts`, g0-s166 at epoch 2, 60 simulated minutes per run, every correctness check of this todo; the station deaths are D-28, explained in 23.1-03 and kept by the owner until WORLD-13 in v2.5). The `AI_DEFAULT` tripwire test in `tests/app/session/test-flags.test.ts` became the default-on test in the same commit. The 30/60/144 Hz cadence check moved from the soak to the short fight twin (`tests/sim/ai/scenarios/fight-twin.scenario.test.ts`, plan 23.1-18) and to plan 23.1-20's populated cadence fight (`tests/sim/world/ai-cadence.test.ts`, pirates firing on a trader in Lave at epoch 25).
