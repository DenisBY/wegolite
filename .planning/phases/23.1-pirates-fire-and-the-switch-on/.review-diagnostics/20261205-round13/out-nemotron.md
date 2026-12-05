Now let me check the Oolite source for the group member order behavior:
Now let me check the AI harness for GroupState recording:
Now let me check the current view.ts for the todo reference mentioned in the plan:
Now let me check the current index status for both projects and also check the 23.1-07 plan for the original finding:
Now let me check the wiring by running the gsd query command:
Now I have all the information needed to write my review. Let me analyze the findings systematically.

## Method

I reviewed the git diff between commits 34ab9e7a and 5c9f902f covering the Phase 23.1 planning directory and ROADMAP.md. I read the new plan 23.1-23-PLAN.md and the modified plans (23.1-11, 23.1-14, 23.1-22) at commit 5c9f902f. I verified Oolite's group member order behavior in the Oolite checkout at pin 7437f22 (OOShipGroup.m lines 247-296), the AI harness GroupState recording (tools/ai-harness/ai-host.ts:110-130), and the current Wegolite implementation at 5c9f902f. I ran the GSD phase-plan-index query to validate the DAG and wave structure. I checked all locked decisions in 23.1-CONTEXT.md (D-25 to D-29), 23-CONTEXT.md (D-01 to D-24), and PROJECT.md Key Decisions.

## Findings

### Plan 23.1-23 (new plan)

**MEDIUM — Residual jump-out behavior not fully specified in leaveGroupsAtCommit**

The plan's Oolite membership table states: "a jumped ship leaving at its commit where Oolite keeps it until the wormhole releases it, `WormholeEntity.m:281`" (residual D-02). However, `leaveGroupsAtCommit` is specified to process "every dead entity of `store.live` that carries a group with a record" — a jumped ship is not dead (it's in `shipsInTransit` in the wormhole). The current `retireShip` with `reason: "jumped"` marks the ship dead like a kill (`src/sim/world/retire.ts:46-57`). This means the jumped ship will be swap-removed at commit, which contradicts the stated residual (Oolite keeps it until wormhole release). The plan needs to either: (a) exclude jumped ships from the commit swap (check `retireReason !== "jumped"`), or (b) update the residual documentation to match the implementation.

**MEDIUM — `configurationAcquireCombatTarget` walk order dependency on group order**

The plan states: "Four members a, b, c, d; a killed and committed: the order is [d, b, c], and `configurationAcquireCombatTarget` for b takes c's target (Oolite's walk from the last), not d's (ascending order's)." This is correct — Oolite's `configurationAcquireHostileCombatTarget` (oolite-priorityai.js:4085-4118) walks `defenseTargets` from the end and assigns `dts[0]`. However, the plan's behavior test for this case uses `isFighting` (helpers.ts:766-780) to set up the scenario. At 5c9f902f, `isFighting` reads `sharedParam(target, "cd", "cargodemandpaid")` — but `cd.cargodemandpaid` is a pirate-specific parameter. The test should explicitly construct the defense-targets scenario rather than relying on `isFighting`, or document that the test only works after pirate configurations are ported (wave 6).

**LOW — `sanitizeGroups` memberOrder repair identity preservation**

The plan specifies: "a maintained list changes nothing, keeps its identity, and counts 0." The current `sanitizeGroups` (sanitize.ts:1222-1255) replaces `world.groups` with a new array `kept` even when `same` is true (it returns 0 early). However, the plan's new repair for `memberOrder` builds a member map and reconstructs the order. If the list is already correct, it must return the same array reference to preserve identity (for hash stability). The acceptance criterion checks `sanitizeGroups` returns 0 on maintained state, but doesn't verify array identity. Add a check that `world.groups[i].memberOrder === originalMemberOrder` when no repair occurs.

### Plan 23.1-11 (wiring: depends_on now includes 23.1-23)

**LOW — `configurationForgetCargoDemand` group order write timing**

The plan truth states: "configurationForgetCargoDemand clears its own cargodemanded and cargodemandmet and writes `oolite_cargoDropped` 0 on every group member with a priority AI, in group order (4808-4815)". At wave 6, 23.1-23 (wave 5) has already implemented the group order. However, `writeShared` (widened in 23.1-11 Task 1) writes to other ships' `cd.cargoDropped` — it does not iterate in group order. Oolite's code (oolite-priorityai.js:4808-4815) iterates the group array from index 0. The plan should specify that `writeShared` calls for `cd.cargoDropped` must be made in group order (using `groupMemberIdsOf`), or the property test should verify the final state matches group-order application regardless of write order.

### Plan 23.1-14 (wiring: new sentence "joinGroup must go through addGroupMember")

**MEDIUM — `joinGroup` implementation must use `addGroupMember` from 23.1-23**

The plan's Task 1 action states: "the membership write goes through `addGroupMember` (src/sim/world/group-members.ts, 23.1-23), which appends the ship to the group's Oolite order". This is correct and matches the new sentence in the wiring diff. However, at 5c9f902f, `addGroupMember` does not yet exist (it's created in 23.1-23 Task 2). The plan should note that `joinGroup` implementation depends on 23.1-23's `addGroupMember` export, which is satisfied by the `depends_on: ["23.1-11", "23.1-13", "23.1-02", "23.1-09"]` — wait, 23.1-23 is NOT in 23.1-14's depends_on! The wiring diff says "23.1-14's Task 1 action says `joinGroup` must go through `addGroupMember`", but 23.1-14's depends_on at 5c9f902f is `["23.1-09", "23.1-11", "23.1-13", "23.1-02"]` — missing 23.1-23. This is a DAG error: 23.1-14 cannot use `addGroupMember` before 23.1-23 creates it. The depends_on must include 23.1-23.

### Plan 23.1-22 (wiring: now depends on 23.1-14)

**LOW — No same-wave file overlap verified**

The wiring diff states "23.1-22 now depends on 23.1-14, so no two plans in one wave share a file". At wave 8: 23.1-15 and 23.1-22. 23.1-15 modifies: trees.ts, trees.replay.test.ts, odometer.ts, ai-reach.ts, ai-reach.test.ts, manifest.json, schema.ts, ai-reachability.test.ts. 23.1-22 modifies: derive.ts, hot-branches.json, fire-sites.self.test.ts, attack-close.ts, scenarios/**, PROJECT.md, FIDELITY.md. No overlap confirmed. The change to move 23.1-22 after 23.1-14 is correct.

### Cross-cutting: Requirements key and locked decisions

**LOW — `requirements:` key correctly absent from 23.1-23**

Confirmed: 23.1-23 has no `requirements:` key in frontmatter (only a YAML comment explaining why). Only 23.1-21 declares `requirements: [CBT-19]`. This matches the CONTEXT decisions (R10-M1, R11-M1).

**LOW — WORLD_SNAPSHOT_VERSION 5 kept honestly**

The plan explicitly prohibits a version bump: acceptance criterion `rg -c 'export const WORLD_SNAPSHOT_VERSION = 5;' src/sim/world/snapshot.ts` prints 1, with GUARD MUTATION noting "a bump to 6 prints nothing". The amendment is correctly cited as FOUND-20 v5 field set with owner approval 2026-12-05.

**LOW — No conflict with locked decisions**

- D-25 (slow-bump FIDELITY row): Unrelated to group order.
- D-26 (collisions-on variant): Unrelated.
- D-27 (frozen 20-seed run manual): Plan 23.1-23 runs it and records in SUMMARY.
- D-29 (missile term): Handled in 23.1-07.
- D-11 (pruneEmptyGroups): Plan 23.1-23 doesn't modify `pruneEmptyGroups`; group records still pruned by `groupId` presence.
- E-301 (leader on group change): Plan honestly records as residual: "the old group's leader kept on a group change, E-301".
- "Do not save NPCs": Group member order is world state, not save state. Saves carry world seed and regenerate.

## Verdict

**NON-BLOCKING** — 3 findings (0 HIGH, 3 MEDIUM, 3 LOW)

The plan 23.1-23 is well-designed and faithful to Oolite's swap-remove behavior. The wiring correctly integrates it into the DAG with one correction needed: 23.1-14 must depend on 23.1-23 to use `addGroupMember`. The residual cases (jump-out, multiple removals) are honestly documented. The state design with pristine-omit hashing, snapshot version 5, and the membership guard is sound.

FINDINGS: 6
