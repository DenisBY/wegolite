# opus, round 13 (condensed by the orchestrator from the hand-back)
Verdict: BLOCKING, 1 HIGH, 3 MEDIUM, 2 LOW.
- HIGH O1: leaveGroupsAtCommit re-reads groupOrderOf per leaver; earlier leaver still a dead member is re-appended and swapped into the gap. [101..105] minus 101,102 gives [105,103,104] vs Oolite [105,104,103]; minus 101,105 gives [102,103,104] vs [104,102,103]; stored list may keep a committed id (sanitize returns 1). 5 of 20 simulated cases wrong. Fix: one working array per group, swaps in ascending id, store once; pin [a,b,c,d,e] minus a,b -> [e,d,c].
- MEDIUM O2: escort group order stays on slots (escortsOf, escort-order.ts:28-43; escortGroupShips; configurations.ts:363); Oolite's escort group is the same OOShipGroup array (ShipEntity.m:6042-6046, 1046, 11960-11961). Fix: minimum a named residual (E-70, E-206) with todo and tripwire; alternative derive escortsOf from the group order filtered by ownerId.
- MEDIUM O3: death-twin browser mirrors (death-and-reload.spec.ts:61-62, game-over-guard.spec.ts:55-56, traffic=1) not in files_modified nor the remote e2e command. Fix: add both as re-pin candidates and to the browser run; mirror rule for death-twin literals.
- MEDIUM O4: no task-boundary exit / status: blocked rule (23.1-16 R7-L4, 23.1-22 R8-M1) for a 170k low-confidence plan gating 23.1-11. Fix: copy them.
- LOW O5: removeShip: also resets owner (OOShipGroup.m:287-289): add to table and say what 23.1-14's joinGroup does with ownerId; same-tick read semantics (world skips dead in place, Oolite lists until release, harness swap-removes at change) named as residuals.
- LOW O6: VALIDATION 23.1-23-T2 row and T1 typecheck mismatch; 23.1-13-PLAN.md:30 says 23.1-15 wave 7 (now 8).
Checked sound: waves/DAG/no overlap; 14 sentence; no requirements key; version 5 honest; no conflicts; leader-death swap reproduces [3,2]; exact-order replays consistent.
FINDINGS: 6
