# opus, round 15 (condensed from the agent's final report)

NON-BLOCKING. All 19 round-14 items FIXED, 4 new LOW.

Method:
- Hand-simulated every new hand case against Oolite's swap/append array and the harness GroupState, including the leader-change path through setLeader:nil.
- Ran the cheap criteria at HEAD; each matched its recorded value.

New findings (LOW):
1. 23.1-23: after a step-1 hand-over, nobody is named to finish Task 3 steps (2)-(4). Fix: a fresh executor resumes at step (2) from the SUMMARY, and the PLAN_BASE rule applies.
2. 23.1-23: the moved-assertion directories leave out some world-backed tests (tests/sim/ai/test-pilot.test.ts:716, death-freeze, persistence save-v3, ui/game-over, tests/helpers goldens). Fix: a fallback clause, with the orchestrator applying the change after the merge.
3. 23.1-24: the recorded move of group 9's leader keeps groupLeaderOf(9) = 1, although Oolite's setGroup: clears the old group's leader (ShipEntity.m:5979-5980). Fix: answer NO_ENTITY, or record a residual.
4. Stale text:
   - 23.1-24's objective says "(23.1-23 moves it)".
   - VALIDATION :79 has the pre-R14-L11 order.
   - VALIDATION :80 says "a derived fixture", but there are four.

FINDINGS: 4
