# fable, round 13 (condensed by the orchestrator from the hand-back)
Verdict: NON-BLOCKING, 0 HIGH, 3 MEDIUM, 5 LOW.
- MEDIUM F1: leaveGroupsAtCommit as worded (groupOrderOf per dead entity) re-appends an earlier leaver; [1,2,3,4] with 1 and 4 dead gives [2,3] not Oolite's [3,2]; stored list keeps a committed id so sanitize repairs and the "0 repairs" property fails. Fix: per group take groupOrderOf once, swap all dead members in ascending id on the working list, store once; hand case [a,b,c,d], a and d dead reads [c,b].
- MEDIUM F2: escort-group order (escortsOf: slot then id, escort-order.ts:27-44) stays slot order after an escort leaves; Oolite swap-removes from the escort group too (ShipEntity.m:1044-1046), walked from the last in configurationAcquireCombatTarget (priorityai.js:4016-4030) and standDownEscorts (:3517-3527). Readers helpers.ts:168, configurations.ts:361, control-impl.ts:203, requests.ts:113, departure.ts:1386/:1486. Fix: read from the mother's group order, or name as residual with todo + tripwire and narrow truth 6.
- MEDIUM F3: no rule for a non-pinned test that moves (departure, control, combat, scenarios); tests/sim/ai/scenarios/** belongs to 23.1-12 in the same wave. Fix: R4-M2 consensus rule; scenario edits wait for wave merge / handed to orchestrator.
- LOW F4: requests.test.ts round-4 reuse case: expected [keeper, mother, offerer], "mother first" only for a fresh record.
- LOW F5: Task 3 lacks remote-run clauses (R6-L1, R8-M1): output to /tmp, hand runs to orchestrator, status: blocked on partial SUMMARY.
- LOW F6: Universe.m:6668 autoreleases (not drains); engine leave sites dockEscorts (ShipEntity.m:12105-12135), abandonShip (:11606), scan-class check (:2441) missing from the table/doc.
- LOW F7: membership guard scans only src/sim/**/*.ts `.groupId =`; add src/**, bracket and Object.assign forms with mutation cases.
- LOW F8: VALIDATION 23.1-23-T2 row omits group-order.test.ts, sanitize.test.ts, v5-hash.test.ts from Task 2's automated command.
Checked OK: Oolite join/death/dock/land/setGroup/removeShip/leader nil slot/cleanUp; fixture [3,2]; harness; residual honesty; state design; version 5; citations; paths; wiring DAG and no overlap; only 21 has requirements; no conflicts.
FINDINGS: 8
