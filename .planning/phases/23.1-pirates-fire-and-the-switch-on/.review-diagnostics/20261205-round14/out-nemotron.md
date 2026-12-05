## Method

Read the round-13 replan diff (5c9f902f→2c07fda3) for `.planning/phases/23.1-pirates-fire-and-the-switch-on` and `ROADMAP.md`. Retrieved both new plans at 2c07fda3, verified wave structure with `phase-plan-index` on extracted planning. Cross-checked every load-bearing Oolite claim against the pinned checkout at 7437f22 (OOShipGroup.m, ShipEntity.m, WormholeEntity.m). Reviewed current Wegolite source at cf512823 for compatibility with 23.1-23/24 changes. Did not re-review unchanged text.

## Round-13 fixes

| Item | Status | Reason |
|------|--------|--------|
| R13-H1 | FIXED | `leaveGroupsAtCommit` uses one working array per group, swap-removes leavers in ascending id; test cases [e,d,c], [c,b], [a,c] with absent `memberOrder` and mutation guard all specified. |
| R13-M1 | FIXED | `escortsOf` now orders grouped escorts by `groupMemberIdsOf` (Oolite's `OOShipGroup` array order); replay view mirrors harness escort-group array; Oolite reference confirms escort group is `OOShipGroup` at ShipEntity.m:5992-5997/6035-6046. |
| R13-M2 | FIXED | Both death-twin specs (`death-and-reload.spec.ts`, `game-over-guard.spec.ts`) added as re-pin mirrors for `DEATH_TICK_OFFSET` and `DEATH_CAUSE`; acceptance criterion verifies all four pairs via git-diff comparison. |
| R13-M3 | FIXED | Both plans include Context section with R7-L4 exit, R8-M1 `status: blocked`, R6-L1 clauses; the split itself resolves the context-budget pressure. |
| R13-M4 | FIXED | Context section adds 23.1-16's R4-M2 consensus rule for departure/jump-out/control/kill/retire and `control.test.ts`; Task 2 runs it. |
| R13-L1 | FIXED | Task 2 behavior documents round-4 reuse: "[keeper, mother, offerer] (mother is first only in a fresh record)". |
| R13-L2 | FIXED | Table updated with autorelease at Universe.m:6668, `dockEscorts`, `abandonShip`, scan-class check, `removeShip:` owner reset; `addGroupMember` clears `ownerId` on group change. |
| R13-L3 | FIXED | Residual (c) in Key Decisions names same-tick semantics: "world skips member dead but not yet committed in place; Oolite lists it until release; harness swap-removes at change". |
| R13-L4 | FIXED | Guard scans `.ts` under `src/` for dotted, bracket (`"groupId"`), and `Object.assign` writes, each with mutation case; `rg -c 'groupId' tests/guards/…` ≥ 3. |
| R13-L5 | FIXED | Validation rows updated for T1-T3 in 23.1-23 and T1-T2 in 23.1-24 with full verify commands. |
| R13-L6 | FIXED | Task 1 action asserts `toBe` on `memberOrder` after 0 repair; `rg -c 'memberOrder\)\.toBe\('` ≥ 1. |
| R13-L7 | FIXED | `addGroupMember` action clarifies no-op when entity already carries this group's id; ship in another group is swap-removed first, then appended. |
| R13-L8 | FIXED | Truth 3 states invariant clearly; guard rules and T-23.1-50 threat row consistently note type members and creation literals not matched. |
| R13-L9 | FIXED | Task 3 `<files>` gains `traffic.spec.ts`, `npc-flight.spec.ts`, completed todo path, both death-twin specs, `control.test.ts`. |
| R13-L10 | FIXED | Review dispositions ledger updated: 23.1-16's R4-M2 row notes wave shift (was 7, now 8); 23.1-22's R4-L6 row says wave 8 holds 23.1-15. |

## New findings

### 23.1-23
**MEDIUM — Acceptance criterion for `leaveGroupsAtCommit` call site doesn't verify ordering**  
*Evidence:* 23.1-23-PLAN.md Task 1 verify: `rg -v '^\s*(//|/?\*)' src/sim/world/world.ts \| rg -c 'leaveGroupsAtCommit\(world\)'` prints 1  
*Why it matters:* The action requires the call **before** `world.store.commit()`, but the grep only checks presence, not position. A misplaced call after commit would pass this criterion but break semantics (dead entities already removed from `store.live`).  
*Fix:* Add a second criterion that greps for the call followed by `world.store.commit()` on a later line, or verify line numbers.

**MEDIUM — `requests.ts` guard criterion only checks dotted `groupId` assignment**  
*Evidence:* 23.1-23-PLAN.md Task 2 verify: `rg -v '^\s*(//|/?\*)' src/sim/world/requests.ts \| rg -c '\.groupId\s*=[^=]'` prints nothing  
*Why it matters:* The guard correctly forbids bracket (`"groupId"`) and `Object.assign` writes too, but this criterion only checks dotted form. A bracket assignment in `requests.ts` would pass this check but fail the guard (which is correct), making the criterion misleading.  
*Fix:* Extend criterion to also check for `\[["']groupId["']\]` and `Object.assign.*groupId`.

**LOW — Candidate pinned hashes list includes a test file name**  
*Evidence:* 23.1-23-PLAN.md Task 3: "candidates: tick-parity's `HASH_60_AFTER_KILL` and `DAMAGE_HASH_60_AFTER_KILL`, death-twin's `DEATH_TICK_OFFSET` and `DEATH_CAUSE`, **traffic.test**"  
*Why it matters:* `traffic.test` is a spec file, not a hash constant. The actual pinned hashes in that file are flight hashes (e.g., `HASH_60_AFTER_KILL`). Minor terminology confusion.  
*Fix:* Replace "traffic.test" with the actual hash constant names used in that spec.

### 23.1-24
**MEDIUM — Derived escort-death fixture construction is opaque**  
*Evidence:* 23.1-24-PLAN.md Task 1 action: "build a derived fixture from `escort/mother-attacked` by spreading facts and changes" with a ship copied from id 3 to id 5, mother's escorts [2,3,5], `STATUS_DEAD` for ship 2  
*Why it matters:* The test expects resulting escorts [5,3] after swap-remove, but the fixture manipulation (spreading, copying ship, adding dead change) is complex and error-prone. If the base fixture changes, the derived one may silently produce wrong expectations.  
*Fix:* Add a comment in the test explaining the derived fixture's construction logic, or factor it into a reusable helper with its own unit test.

**LOW — Escort group comment grep criterion may be brittle**  
*Evidence:* 23.1-24-PLAN.md Task 1 verify: `rg -c "escort group's founder and escorts, ascending" tests/sim/ai/priority/replay.ts` prints nothing  
*Why it matters:* The current comment at line 513 reads "A facts group's ships, or an escort group's founder and escorts, ascending." (singular "escorts"). The criterion uses plural "escorts" — if the comment wording changes slightly, the criterion fails even if the behavior is correct.  
*Fix:* Use a looser pattern like `escort group.*founder.*escorts.*ascending` or verify the helper function's doc instead.

**LOW — Frontmatter estimate confidence marked low without explanation**  
*Evidence:* Both 23.1-23 and 23.1-24 have `estimate.confidence: low` with `raw_tokens: 90000`  
*Why it matters:* Low confidence on a 90k-token estimate (well under 200k) suggests uncertainty about file count or diff size. Not a blocker, but worth noting for executor budgeting.  
*Fix:* If the estimate is based on file count, note the actual files_modified count (30+ for 23.1-23, 4 for 23.1-24) in a comment.

**LOW — `traffic.spec.ts` and `npc-flight.spec.ts` in Task 3 files list but not in verification**  
*Evidence:* 23.1-23-PLAN.md Task 3 `<files>` includes these two specs, but verify only runs `world`, `guards`, `tick-parity`, `death-twin`, typecheck, lint  
*Why it matters:* If these specs have hash changes from the group-order fix, they won't be run in the targeted verify. The full remote run covers them, but the local verify gate doesn't.  
*Fix:* Add `traffic` and `npc-flight` to the targeted vitest run, or document why they're excluded (e.g., no hash changes expected).

## Verdict

NON-BLOCKING — All 14 round-13 items FIXED; 7 new findings (3 MEDIUM, 4 LOW); no HIGH findings, no PARTIAL/NOT FIXED items.

FINDINGS: 7
