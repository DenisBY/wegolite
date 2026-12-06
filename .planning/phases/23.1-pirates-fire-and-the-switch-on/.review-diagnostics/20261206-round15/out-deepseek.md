## Method

Read-only review of the round-14 fix revision at `9c7cb097`, diffed against `2c07fda3`. every criterion was re-run at HEAD to confirm its printed annotation, and the R14-L3 hand case and R14-M2 recorded-move cases were simulated against Oolite's swap-remove/append (`OOShipGroup.m` 247-296) and the harness `GroupState`. Load-bearing Oolite claims were checked at pin `7437f22`; no tracked file was modified.

## Round-14 fixes

- **R14-M1 — FIXED.** Stale "23.1-12 owns…" clauses and the scenario hand-over are gone; `tests/sim/ai/scenarios/**` is in `files_modified` and the test-decision directories; anchors `view-impl.ts:741/747/1163-1168`, `view.ts:504-520` and `conditions-pirate.ts:190-207` all verify at HEAD.
- **R14-L1 — FIXED.** Owner reset now cites `OOShipGroup.m:289-290` in truth 3, the membership table and Task 2, and 23.1-14's `joinGroup` sentence (line 113).
- **R14-L2 — FIXED.** Truth 4, behaviours and Task 2 say the grouped set takes its order from `groupMemberIdsOf(mother.groupId)` and the rest is slot-then-id; groupless escorts stay pinned at `view.test.ts:1457-1480` and `control.test.ts:1034-1079`.
- **R14-L3 — FIXED.** Both arrays are taken before the `groupId` write; the new `[a,b,c]`→`[x,y]` case reads `[c,b]`/`[x,y,a]`, matching Oolite, and the recorded mutation discriminates.
- **R14-L4 — FIXED.** The edit is doc-only, `:2045` becomes `2051-2059` (the `group.ships[0]` branch starts at `oolite-priorityai.js:2053`), and `rg -l '2026-12-05-group-member-order' src | wc -l` = 0 gates it (HEAD 2).
- **R14-L5 — FIXED.** Decision rule and `files_modified` use the five directories as globs, with the slot-reuse cause recorded.
- **R14-L6 — FIXED.** Truth 5 describes the state's hash text and the slot-reuse escort walk; golden `groups:101,101,103/102` present.
- **R14-L7 — FIXED.** Todo moves only beside a complete 23.1-24 SUMMARY, else a hand-over line; the criterion's else-branch prints 2 at HEAD as annotated.
- **R14-L8 — FIXED.** Full name map covers 12 direct `TWIN_` pairs, `DEBRIS_AT_KILL` plates/wrecks and `DEATH_TICK_OFFSET`/`DEATH_CAUSE` in both specs; criterion rc 0, prints 0 at HEAD.
- **R14-L9 — FIXED.** `addGroupMember(world, NO_ENTITY, id)` keeps the leave half, the `MAX_WORLD_GROUPS` edge is preserved, and the grouped-offerer case is feasible (`requests.test.ts:539-564` fills `world.groups` with dummy records; `NO_ENTITY = 0`).
- **R14-L10 — FIXED.** "Join of highest id" is qualified to ascending groups.
- **R14-L11 — FIXED.** Task 3 reorders measurement before the Key Decisions row; the ancestry criterion prints 1 at HEAD and reaches 0 at a `.planning`-only tip.
- **R14-L12 — FIXED.** The order criterion is a positional check (`leaveGroupsAtCommit(world)` then `world.store.commit()`) inside `commitWorld`; HEAD gives `error:1`, the intended order gives 1.
- **R14-L13 — FIXED.** Every ship with a non-empty `escorts` fact gets an escort list even with a facts group (Oolite pirate-leader shape: `oolite-populator.js:1808-1812`, `ShipEntity.m:5991-5998`), and escorts are applied before status in one change.
- **R14-L14 — FIXED.** Truth 2 and Task 1 give mother-killed `groupMembers(1)` [1,2,3]→[3,2] and `escortsOf(1)` [2,3]@199→nothing@200.
- **R14-L15 — FIXED.** Facts-group and escort-group membership are described separately; the ledger correctly notes the triage's `group null` claim does not hold at `4bb25070` (ships 1-3 carry group 9).
- **R14-L16 — FIXED.** A recorded move clears the owner when it left a group (`OOShipGroup.m:289-290`); a groupless ship keeps it (`ShipEntity.m:5981`).
- **R14-L17 — FIXED.** Per-builder comments explain each derived fixture; all four build from real fixtures exactly as specified.
- **R14-M2 — FIXED.** In-file cases exist for the swap-remove and escort reset; simulated results `[3,2]`/`[1]`, `[1,3]`/`[2]` with owner 0 match the harness, and both mutations discriminate.

## New findings

None in either plan.

## Verdict

**NON-BLOCKING** — 19/19 accepted items fixed, 0 new findings.

FINDINGS: 0
