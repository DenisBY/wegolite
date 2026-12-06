# fable, round 15 (condensed from the agent's final report)

NON-BLOCKING: 0 HIGH, 0 MEDIUM, 5 LOW; all 19 round-14 items FIXED.

Method:
- Ran the cheap criteria at the working tree; each matched its recorded HEAD value.
- Hand-simulated every new hand case against Oolite's append and swap-remove model and against the harness's GroupState and applyEscorts: the move, the MAX_WORLD_GROUPS edge, fixtures A to D, and the recorded moves.

New findings (LOW):
1. 23.1-23 Task 3: a hand-over inside step (1) leaves steps (2) to (4) without an owner after R14-L11's reorder. Fix: a fresh executor resumes at step (2) with the orchestrator's run results. The runs happen at Task 2's commit or at the last re-pin or consensus commit.
2. 23.1-23 Task 2 test specs:
   a. Say when the property model drops an empty group: at commit only. The move target must be a group with a record, or NO_ENTITY.
   b. Only the reuse case has the round-trip and sanitize assertions (requests.test.ts:519-537), not the ascending-insert case.
3. 23.1-23 budget: the plan holds 168k only through the task-boundary exits. Expect 2-3 executors. Optionally stop reading at the ledger.
4. 23.1-24: after the recorded move, the old mother's escortsOf is not adjusted. Oolite's removeShip: also drops the ship from escortEnumerator. Fix: swap-remove from the old mother's escortsOf too and pin [3], or put the residual in the helper's doc comment.
5. 23.1-24, fixture D: a facts-group mother's escorts are listed but have no owner in the view, because motherOf requires group === null (replay.ts:280-289). Fix: a doc sentence, or let motherOf answer ownerId whatever the mother's group.

FINDINGS: 5
