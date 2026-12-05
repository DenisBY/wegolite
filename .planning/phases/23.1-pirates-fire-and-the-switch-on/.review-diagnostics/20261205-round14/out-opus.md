# opus, round 14 (condensed from the agent's final report)

## Verdict
NON-BLOCKING. 0 HIGH, 0 MEDIUM, 6 LOW; all 15 round-13 items FIXED.

## Method
- 20,000 random runs simulated the leave rule against an Oolite array model, with 0 mismatches. The hand cases hold.
- `phase-plan-index` ran on an extract of `.planning` only: the waves are correct and no plans in one wave share a file.
- Oolite citations were verified: Universe.m:6668 autorelease, OOShipGroup.m:289-290 owner reset, dockEscorts 12109-12120, abandonShip 11606.

## New findings (LOW)
1. 23.1-23:66 and :119 say 23.1-12 owns scenarios, view-impl and view.test "in this wave", but 23.1-12 is merged. The view-impl anchors 754 and 1173-1175 are now 747 and 1166-1168. Fix: drop the clauses, add `tests/sim/ai/scenarios/**` as moved-assertion candidates, and refresh the anchors.
2. Task 3 moves the todo to completed and marks it "resolved by 23 and 24" while 24 runs in parallel and may stop. Fix: move it only once 24's SUMMARY is complete; otherwise the orchestrator moves it after the merge.
3. The mirror criterion checks only the two hash pins. combat.spec.ts also mirrors KILL_OFFSET, ENTITIES_AT_KILL, SHIELD/ENERGY_AFTER_SHOOTING and DAMAGE_* (tick-parity 732-1237 ↔ combat.spec 83-142). Fix: map every pair, or assert that the pre-kill literals cannot move.
4. The MAX_WORLD_GROUPS edge in offerEscort (requests.ts:260-266, 326) today clears the offerer's group. A no-op `addGroupMember` would make it keep its group, a silent change. Fix: `addGroupMember(world, NO_ENTITY, id)` is the leave half, tested with a grouped offerer.
5. 23.1-24: the withRecordedGroups swap is never run. The only move, `fighter-join-target-group`, starts groupless. Fix: a derived-fixture case that pins the old group's swapped order.
6. 23.1-24: escortsOf is undefined for a ship that has both a facts group and escorts, which is the Oolite pirate-leader shape. Fix: an escort list for every ship with an escorts fact.

FINDINGS: 6
