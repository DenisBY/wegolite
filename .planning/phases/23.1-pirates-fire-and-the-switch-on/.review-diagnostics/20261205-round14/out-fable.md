# fable, round 14 (condensed from the agent's final report)

## Verdict
NON-BLOCKING — 0 HIGH, 0 MEDIUM, 7 LOW; all 15 round-13 items FIXED.

## Method
- 20,000 random runs simulated the new leaveGroupsAtCommit/addGroupMember rule against an Oolite array model, with 0 mismatches. The hand cases reproduce.
- 60 recorded group-condition reads from the AI fixtures were replayed against the 23.1-24 order model, with 0 differences.
- `phase-plan-index` and `verify.plan-structure` ran on an extract of `.planning` only.

## New findings (LOW)
23.1-23:
1. escortsOf's "escorts that carry the mother's groupId" misreads when mother and escorts are both ungrouped (groupId 0). view.test.ts:1457-1480 and control.test.ts:1034-1079 pin slot order there. Fix: the grouped set is the escorts whose id is in groupMemberIdsOf(world, mother.groupId); everything else goes by slot, then id.
2. addGroupMember sets groupId before appending, so with no stored order the append is a no-op. Fix: take both working arrays before the groupId write.
3. Stale text and lines:
   - "23.1-12 owns scenarios in this wave" is out of date.
   - view-impl.ts 748/754/1173-1175 are now 741/747/1163-1167.
   - view.ts docs are at 504-520.
4. The stale source comment in conditions-pirate.ts:201-204 cites the closed todo. Fix: a doc-only edit, plus a criterion that `rg` finds 0 references.
5. The moved-assertion rule lists closed files. control-shared.property.test.ts:121-129 may move. Fix: word the rule by directory.
6. Truth 5 and the Task 3 causes do not name the escort-order change after slot reuse with no stored order. That change is faithful and leaves the hash identical. Fix: list it as an allowed cause.

23.1-24:
7. The escort list is defined only for a founder with no facts group, and the order of updates inside one change is not stated (ai-host.ts:2455-2470 applies escorts before gone). Fix: any ship with an escorts fact; escorts before the swap-remove.

FINDINGS: 7
