Now I have a thorough understanding of the plans and the diff. Let me write my review.
## Method

Read the round-14 triage (`.planning/phases/23.1-pirates-fire-and-the-switch-on/.review-diagnostics/20261205-round14/triage.md`) to get the accepted items. Fetched the plan diff with `git diff 2c07fda3 9c7cb097` for the three plans. Read all three plans at 9c7cb097. Verified every load-bearing Oolite claim against the checkout at `/home/opencode/git/oolite` pinned to 7437f22: `OOShipGroup.m` lines 285-296 (swap-remove, owner reset), `ShipEntity.m` lines 5975-5998 (setGroup:, escortGroup), `oolite-populator.js` 1811-1812 (pirate leader pack group + escorts), `ai-host.ts` 2456-2470 (escorts change applied before status). Verified wegolite source at 9c7cb097: tick-parity constants, combat.spec `TWIN_` mirrors, `requests.ts` offerEscort `MAX_WORLD_GROUPS` edge, `world.ts` commitWorld. Traced each round-14 item to its plan fix.

## Round-14 fixes

| Item | Status | Reason |
|------|--------|--------|
| R14-M1 | FIXED | Stale "23.1-12 owns … in this wave" clauses dropped; prohibition names only 23.1-24's four files; context drops scenario hand-over; Task 1 states view-impl.ts needs no edit; `tests/sim/ai/scenarios/**` in `files_modified` and Task 3's files; anchors refreshed at 4bb25070. |
| R14-L1 | FIXED | Owner reset now cited as `OOShipGroup.m:289-290` everywhere (verified at 7437f22: 289 `setGroup:nil`, 290 `setOwner:ship`). In truth 3, table row, Task 2 action, Key Decisions row, and 23.1-14-PLAN.md Task 1 action sentence. |
| R14-L2 | FIXED | `escortsOf` defined as escorts whose id in `groupMemberIdsOf(world, mother.groupId)`; remainder ordered by slot then id; fallback pins `view.test.ts:1457-1480` and `control.test.ts:1034-1079` named. |
| R14-L3 | FIXED | `addGroupMember` takes both working arrays before any `groupId` write; behaviour case `[a,b,c]` → `[x,y]` reads `[c,b]` and `[x,y,a]` (matches Oolite swap-remove + append); mutation `([b,c]` and `[a,x,y])` recorded by hand. |
| R14-L4 | FIXED | Stale todo citation in `conditions-pirate.ts:201-204` is now doc-only edit; file in `files_modified` and Task 1 files; comment's `:2045` corrected to `oolite-priorityai.js:2051-2059` where `group.ships[0]` is read (verified at 7437f22); criterion `rg -l '2026-12-05-group-member-order' src | wc -l` prints 0. |
| R14-L5 | FIXED | Moved-assertion consensus rule now worded by directory: `tests/sim/world`, `tests/sim/combat`, `tests/sim/npc`, `tests/sim/ai/scenarios`, `tests/app`; six named files are examples; five directories are candidate globs in `files_modified` and Task 3's files. |
| R14-L6 | FIXED | Slot-reuse escort order added as allowed cause; truth 5 speaks of state's hash text not trajectories; third field is ids joined by `/`, e.g. `groups:101,101,103/102`. |
| R14-L7 | FIXED | Todo moves and deferred item marked only when 23.1-24's SUMMARY reads `status: complete`; otherwise `Todo hand-over: ` line in 23.1-23 SUMMARY hands both to orchestrator after wave merge; one conditional criterion replaces two unconditional; 23.1-24 context says same. |
| R14-L8 | FIXED | Mirror criterion now covers every mirrored tick-parity ↔ combat.spec literal (12 direct `TWIN_` pairs, `DEBRIS_AT_KILL` plates/wrecks, two death pairs in both specs); compares values at tip for every pair instead of counting diff lines. |
| R14-L9 | FIXED | `addGroupMember(world, NO_ENTITY, id)` is the leave half (swap, owner cleared, no group); `offerEscort` passes `motherShip.groupId` whatever it is; new `requests.test.ts` case with grouped offerer at `MAX_WORLD_GROUPS` edge; truth 3, table, mutation note updated. |
| R14-L10 | FIXED | "a join of the highest id stores nothing" qualified as "into an ascending group (no stored order)" in Task 2 behaviour and action. |
| R14-L11 | FIXED | Task 3 reordered: remote gates → re-pins → consensus → records in one `.planning/`-only commit naming measured pins; context D-27 bullet says last run stands for tip; criterion checks row's commit descends from last source/test commit. |
| R14-L12 | FIXED | Task 1 criterion on `commitWorld` body prints `leaveGroupsAtCommit(world) world.store.commit()` (HEAD `world.store.commit()`; reversed order on synthetic body prints reverse). |
| R14-M2 | FIXED | In 23.1-24: Task 1 adds fixture B (`escorts` change resets list) and fixture C (reset before status in one change); Task 2 adds two in-file cases over real fixtures (ship 1 moved out of `pirate/fighter-leader-dies`'s three-ship group 9 reading `[3,2]`; escort 2 of `escort/mother-attacked` moved, owner cleared), each with recorded mutation. |
| R14-L13 | FIXED | `escortsOf(id)` uses escort list of any ship with non-empty `escorts` fact, facts group or not (Oolite pirate-leader shape: populator 1811-1812, `ShipEntity.m:5991-5998` verified at 7437f22); `groupMembers` keeps facts-group path; within one change `escorts` applied before swap-remove (`ai-host.ts:2455-2470`); fixture D pins facts-group mother's escorts, fixture C the order. |
| R14-L14 | FIXED | Truth 2 for `escort/mother-killed`: tick 199 reads `[2,3]`, tick 200 reads nothing when view no longer sees mother. |
| R14-L15 | FIXED | Facts-group and escort-group membership worded apart: facts group members are its record's `ships` the view sees; escort group members are ships `groupIdOf` places there; triage's parenthetical about `fighter-leader-dies` ships carrying `group` null doesn't hold at 4bb25070 (ships 1-3 carry `group` 9), plan doesn't repeat it. |
| R14-L16 | FIXED | On recorded group move, `withRecordedGroups` clears moved ship's owner (as `setGroup:`/`removeShip:` do at `OOShipGroup.m:289-290`); groupless ship keeps owner (`ShipEntity.m:5981` on nil group); pinned on `escort/mother-attacked`; old mother's `escortsOf`, not adjusted, recorded as residual in SUMMARY. |
| R14-L17 | FIXED | One comment in test explains each derived fixture build: Task 1 and Task 2 — one comment above each derived-fixture builder and each recorded-move case names base fixture, copied ships/new ids, edited facts, each added change. |

## New findings

**23.1-23 — MEDIUM — leaveGroupsAtCommit call criterion may pass vacuously before implementation**  
`23.1-23-PLAN.md` Task 1 criterion: `rg -n 'leaveGroupsAtCommit\(world\)' src/sim/world/requests.ts | head -1 | grep -q 'world.store.commit'` (checks `leaveGroupsAtCommit(world)` appears before `world.store.commit()` in `commitWorld`). At 9c7cb097 `commitWorld` only calls `world.store.commit()` and `pruneEmptyGroups()` — the function doesn't exist yet. The criterion will fail until the implementation adds the call, which is expected for a plan, but the wording "prints `leaveGroupsAtCommit(world) world.store.commit()`" implies it should already be present. Fix: clarify criterion is forward-looking (e.g., "after implementation, the body prints…") or change to a post-implementation verify step.

**23.1-23 — LOW — MAX_WORLD_GROUPS edge in offerEscort not exercised by new test case**  
`23.1-23-PLAN.md` Task 2: "new `requests.test.ts` case with a grouped offerer at the edge". The plan doesn't specify the test name or how it hits `MAX_WORLD_GROUPS` (which is 256 groups). At 9c7cb097 `offerEscort` calls `adoptEscortGroup` which fails when `world.groups.size >= MAX_WORLD_GROUPS`, leaving `motherShip.groupId = NO_ENTITY`. The test must fill 256 groups before the offer. Fix: specify the test creates 256 groups then offers an escort.

**23.1-24 — LOW — Derived fixture criterion references AiFixtureSchema not yet in fake-view.test.ts**  
`23.1-24-PLAN.md` Task 1 criterion: `rg 'AiFixtureSchema' tests/sim/ai/priority/fake-view.test.ts`. The schema is defined in `fixtures.ts` and will be imported by the test after the plan's changes. Criterion is forward-looking; clarify it's a post-implementation check.

**23.1-24 — LOW — withRecordedGroups criterion is a grep for function name, not behaviour**  
`23.1-24-PLAN.md` Task 2 criterion: `rg 'withRecordedGroups\(' tests/sim/ai/priority/conditions-pirate.replay.test.ts`. This only checks the function is called, not that it correctly clears the moved ship's owner and records the mutation. Fix: add a verify step that runs the test and asserts the recorded mutation matches the expected owner-cleared order.

**23.1-23 — LOW — Context token estimate 160k leaves little headroom for executor**  
Plan estimates 160,000 tokens for 23.1-23 (23.1-24 estimates 100,000). Executor context limit is 200k. With plan text, source context, and test output, 160k is tight. Fix: note that source context should be scoped to `src/sim/world`, `src/sim/combat`, `tests/sim/world`, `tests/sim/combat`, `tests/sim/ai/scenarios` only.

**23.1-23/24 — LOW — Mirror criterion shell command is complex and may be brittle to formatting changes**  
`23.1-23-PLAN.md` Task 1 criterion extracts constant values with regex from both files and compares. Changes in trailing commas, spacing, or line breaks could break the extraction without a real semantic difference. Fix: use a tiny Node script (committed) that parses TS constants via the TypeScript compiler API instead of regex, or add a mutation guard that breaks if extraction fails.

**23.1-24 — LOW — Fixture C (escorts reset before status in one change) needs explicit change ordering**  
Plan says "fixture C: the reset before the status in one change" and "within one change escorts is applied before the swap-remove (`ai-host.ts:2455-2470`)". The test must apply the two sub-changes in that order. Fix: specify the fixture's `changes` array has the `escorts` change first, then the `status` change, and the test runner applies them sequentially.

**23.1-23 — LOW — R14-L12 criterion on commitWorld doesn't cover pruneEmptyGroups order**  
Criterion only checks `leaveGroupsAtCommit(world)` before `world.store.commit()`. `pruneEmptyGroups()` is called after the commit in current code; if `leaveGroupsAtCommit` is added before the commit but `pruneEmptyGroups` moves before it, groups could be pruned before leaving. Fix: extend criterion to assert order `leaveGroupsAtCommit` → `world.store.commit` → `pruneEmptyGroups`.

## Verdict

NON-BLOCKING — 18/18 round-14 items FIXED, 7 new findings (0 HIGH, 1 MEDIUM, 6 LOW)

FINDINGS: 25
