## Method

I read the wiring diff `34ab9e7a..5c9f902f`, every 23.1 plan at `5c9f902f`, and ran `gsd-tools query phase-plan-index 23.1` in a scratch clone to check the DAG, waves and same-wave `files_modified` overlap. I checked every load-bearing Oolite claim at pin `7437f22`: `OOShipGroup.m` (`addShip:`, `removeShip:`, `setLeader:`, `cleanUp`, the enumerators), `ShipEntity.m` (`dealloc`, `setGroup:`, `acceptAsEscort:`, the death/dock/land removals), `Universe.m` (`removeEntity:` and the pool drain), `WormholeEntity.m:281`, `OOJSShipGroup.m:318` and `oolite-priorityai.js`; then `tools/ai-harness/ai-host.ts` and `tests/oracles/ai/fixtures/pirate/fighter-leader-dies.json`. I checked the Wegolite targets (`world.ts`, `escort-order.ts`, `serialize.ts`, `sanitize.ts`, `snapshot.ts`, `requests.ts`, the replays, `groups-prune.test.ts`, `view.test.ts`, `v5-hash.test.ts`) and the locked decisions (23.1-CONTEXT D-25..D-29, 23-CONTEXT D-08/D-11, PROJECT.md FOUND-20, D-11, E-301, "Do not save NPCs"). Read-only: no tracked file was changed and no test was run; scratch files are under `/tmp/gsd-review-23.1-r13/main`.

## Findings

### 23.1-23

**HIGH — `leaveGroupsAtCommit` re-adds an already-removed dead member when two members die in one commit.**
Evidence: `23.1-23-PLAN.md:168` defines `groupOrderOf` to include "members being the `store.live` entities with that `groupId`, **dead or not**", and the loop takes `groupOrderOf` per dead leaver while "the leaver's own `groupId` is left for the commit to remove"; `:202` requires "two deaths in one commit apply in ascending id"; `:205` requires `memberOrder` to be absent exactly when the model's list is ascending and `sanitizeGroups` to return 0.
Why it matters: after A is removed from the stored order, A is still in `store.live` with groupId G until `store.commit()`, so the next leaver B's `groupOrderOf` appends A as a missing member. The stored `memberOrder` names a removed entity; `sanitizeGroups` repairs it (returns 1), and the two property assertions fail. The view after the commit looks right, but the invariant and the plan's own "two deaths in one commit" case fail, so Task 2's verify blocks.
Fix: collect all dead leavers per group before the first swap and exclude them from the member set (pass an excluded set to `groupOrderOf`, or clear each leaver's `groupId` after its swap), then apply the swaps in ascending id; make the property model and `group-order.test.ts`'s one-commit case assert the absent `memberOrder` too.

**LOW — `addGroupMember`'s no-op clause reads as "already carries any `groupId`".**
Evidence: `23.1-23-PLAN.md:209`: "nothing when the entity already carries `groupId`; otherwise a ship in another group is first swap-removed".
Why it matters: `joinGroup` and `offerEscort` move a ship out of its old group. A literal reading returns early for any ship already in a group and makes the join a no-op, failing `behaviourJoinTargetGroup` and `offerEscort`; the next clause and Task 2's behaviour show the intended "same group" sense, but the parameter is also named `groupId`.
Fix: say "nothing when the entity already carries **this** group's id; a ship in another group is swap-removed from it, then appended".

**LOW — The guard truth/artifact overstates "no `groupId` write bypasses `group-members.ts`".**
Evidence: `23.1-23-PLAN.md:51` ("no `groupId` write in `src/sim` bypasses `group-members.ts`"), `:65` ("the one writer of group membership and order") and `:71` ("no `groupId` or `memberOrder` write outside group-members.ts (sanitize.ts and snapshot.ts for repair and restore)"); the guard's actual rules at `:209` allow the `sanitize.ts` `groupId` repair and the `snapshot.ts` `memberOrder` restore, and the `snapshot.ts`/`spawnEntity` `groupId` writes are object keys, not assignments.
Why it matters: an executor implementing the guard from the truth could flag the `sanitize.ts` repair or the interface `memberOrder?:` declaration, or assume the snapshot restore is a membership write. The behaviour is still maintained by `appendToGroupOrder` and `sanitizeGroups`, but the stated invariant is broader than the guard.
Fix: state the real invariant ("no membership *change* bypasses `addGroupMember`; `spawnEntity` appends, and the repair/restore paths are allowlisted and repaired by `sanitizeGroups`") and align the artifact with the guard's assignment/object-key rules.

**LOW — Task 3's `<files>` omits two re-pin candidates and the completed todo.**
Evidence: `23.1-23-PLAN.md:35-37` lists `tests/e2e/combat.spec.ts`, `tests/e2e/traffic.spec.ts` and `tests/e2e/npc-flight.spec.ts`, and `:30` lists the completed todo; Task 3's `<files>` at `:230` lists only `combat.spec.ts` and the pending todo, while `:244` says traffic and npc-flight "change only if the run shows a cause to fix" and the todo is `git mv`-ed.
Why it matters: if a traffic/npc-flight pin moves, the executor is told to edit a file outside the task's declared scope; the completed todo path is also missing from the task.
Fix: add `tests/e2e/traffic.spec.ts`, `tests/e2e/npc-flight.spec.ts` and `.planning/todos/completed/2026-12-05-group-member-order-after-removal.md` to Task 3's `<files>`.

### Phase 23.1 wiring (ROADMAP)

**MEDIUM — The phase status table still says 10/22.**
Evidence: `.planning/ROADMAP.md:622` now says `**Plans:** 10/23 plans executed`, but the milestone table at `:804` still says `| 23.1 Pirates, Fire and the Switch-On | v2.4 | 10/22 |`; the diff `34ab9e7a..5c9f902f` changes only the first. `:645` still leaves 23.1-13 unchecked, although the brief says it is executed, so the numerator may also be stale.
Why it matters: the table is the phase's declared plan count; a reader sees 22 plans and can miss 23.1-23. If 23.1-13 is executed, the count and checkbox are wrong too.
Fix: update `:804` to the same count as `:622` (`10/23`, or `11/23` if 23.1-13 is executed) and reconcile `:645` and the numerator.

### 23.1-16

**LOW — The R4-M2 ledger still puts 23.1-15 in wave 7.**
Evidence: `23.1-16-PLAN.md:317` says "23.1-15's `tests/sim/ai/priority/trees.replay.test.ts` in wave 7"; the plan index now puts 23.1-15 in wave 8 and 23.1-16 in wave 6.
Why it matters: the note is historical, but it now names the wrong wave; the actual files are disjoint, so there is no functional conflict.
Fix: change "wave 7" to "wave 8" (or "a later wave").

### 23.1-22

**LOW — The R4-L6 ledger still says "wave 8 holds no other plan".**
Evidence: `23.1-22-PLAN.md:290` says "wave 8: ... wave 8 holds no other plan"; the plan index now puts 23.1-15 in wave 8 with 23.1-22.
Why it matters: the statement was used to justify the `PROJECT.md` scope; 23.1-15 does not touch `PROJECT.md`, so the conclusion still holds, but the sentence is false.
Fix: say "wave 8 also holds 23.1-15, whose files are disjoint".

### 23.1-VALIDATION

**LOW — The new T1/T2 rows do not mirror the plan's verify commands.**
Evidence: `23.1-VALIDATION.md:77` (T1) omits `docker compose run --rm typecheck` from `23.1-23-PLAN.md:171`; `:78` (T2) omits `tests/sim/world/sanitize.test.ts`, `tests/sim/world/v5-hash.test.ts`, `typecheck` and `lint` from `:212`; T3 (`:79`) matches.
Why it matters: the validation contract undercounts the gate; a later verification pass could treat T1/T2 as satisfied without the type/lint checks (the sanitize/hash files are in T1, but the row is the contract).
Fix: copy the plan's verify commands exactly into T1/T2, or record the deliberate subset.

## Verdict

BLOCKING — 1 HIGH, 1 MEDIUM, 6 LOW.

FINDINGS: 8
