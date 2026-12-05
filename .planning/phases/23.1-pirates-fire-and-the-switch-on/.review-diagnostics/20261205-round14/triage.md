# Round 14 triage (orchestrator)

Verdicts:
- fable: NON-BLOCKING (7 LOW).
- opus: NON-BLOCKING (6 LOW).
- step5 (#max): NON-BLOCKING (1 MEDIUM, 5 LOW, R13-L2 PARTIAL).
- deepseek: self-labelled BLOCKING for 2 MEDIUM. That label misapplies the brief's rule (a MEDIUM blocks only when NOT FIXED), so it counts as non-blocking.
- nemotron: NON-BLOCKING (3 MEDIUM, 4 LOW).
- mimo: stopped (dropped from the set, owner 2026-12-05).

No HIGH. All 15 round-13 items are FIXED except R13-L2, which step5 found PARTIAL. fable and opus each ran 20,000-run simulations of the leave rule against an Oolite array model with 0 mismatches, and fable replayed 60 recorded group reads with 0 differences.

Citation checks done by the orchestrator at 7437f22:
- `Universe.m:6668` is `[entitiesDeadThisUpdate autorelease];`. deepseek's "6667" is wrong.
- `OOShipGroup.m:289` is `[ship setGroup:nil]` and `:290` is `[ship setOwner:ship]`. step5 is right: cite 289-290, not 287-289.

## Accepted (to fix)

23.1-23:
- **R14-M1 (deepseek MEDIUM; opus, fable and step5 LOW).** 23.1-12 is merged. Drop every "23.1-12 owns … in this wave" clause and the scenario hand-over with `status: blocked`. Add `tests/sim/ai/scenarios/**` to `files_modified` as moved-assertion candidates (no same-wave plan touches them now). Refresh the anchors at cf512823: view-impl.ts 748/754/1173-1175 become 741/747/1163-1168, and the view.ts groupMembers and escortsOf docs are at 504-520.
- **R14-L1 (step5, R13-L2 PARTIAL).** Cite the owner reset as `OOShipGroup.m:289-290` everywhere: truth 3, the table row and Task 2.
- **R14-L2 (fable).** The escortsOf grouped set is "escorts whose id appears in `groupMemberIdsOf(world, mother.groupId)`"; everything else is ordered by slot, then id. Name `view.test.ts:1457-1480` and `control.test.ts:1034-1079` (groupless escorts, slot order) as the pins of that fallback.
- **R14-L3 (fable).** addGroupMember takes both working arrays before the `groupId` write.
- **R14-L4 (fable).** Make a doc-only edit of the stale comment at `src/sim/ai/priority/conditions-pirate.ts:201-204`, which cites the closed todo. Add the criterion that `rg -l '2026-12-05-group-member-order' src` finds nothing. Check that no wave-5 plan lists that file.
- **R14-L5 (fable).** Word the moved-assertion consensus rule by directory: any non-hash assertion under `tests/sim/world`, `tests/sim/combat`, `tests/sim/npc`, `tests/sim/ai/scenarios` or `tests/app`. The six named files are examples (`control-shared.property.test.ts:121-129` may move). Add those directories to `files_modified` only as candidate globs if the tooling accepts globs; otherwise list the known files and allow the rule.
- **R14-L6 (fable).** Add "escort order after slot reuse (`offerEscort`) with no stored order" to the allowed causes in Task 3. Reword truth 5 to speak of the state's hash text, not trajectories.
- **R14-L7 (opus).** Move the todo to completed/ and write the deferred item's "resolved by 23.1-23 and 23.1-24" only when 23.1-24's SUMMARY is `status: complete`. Otherwise record in the SUMMARY that the orchestrator does it after the wave merge.
- **R14-L8 (opus).** The mirror criterion must cover every mirrored tick-parity ↔ combat.spec literal (KILL_OFFSET, ENTITIES_AT_KILL, SHIELD/ENERGY_AFTER_SHOOTING, DAMAGE_*; tick-parity 732-1237 ↔ combat.spec 83-142) with an explicit name map. Alternatively, assert that the pre-kill literals do not move, because no member leaves before the kill.
- **R14-L9 (opus).** `addGroupMember(world, NO_ENTITY, id)` is the leave half: swap-remove from the old group, clear `ownerId`, set `groupId` to NO_ENTITY. This keeps today's MAX_WORLD_GROUPS edge in offerEscort (`requests.ts:260-266`, `:326`). Add a `requests.test.ts` case with a grouped offerer.
- **R14-L10 (deepseek).** Qualify "a join by the highest id stores nothing" as "into an ascending group".
- **R14-L11 (deepseek).** Write or amend the PROJECT.md Key Decisions row after step (3) measures the pins, not before.
- **R14-L12 (nemotron MEDIUM, downgraded).** Add a criterion that `leaveGroupsAtCommit(world)` comes before `world.store.commit()` in `commitWorld` (line-order check).

23.1-24:
- **R14-M2 (step5 MEDIUM, deepseek MEDIUM, opus LOW).** The `withRecordedGroups` swap and the escorts-change reset never run on any fixture. Add in-file cases with derived fixtures:
  - a member of a 3-ship facts group gets a recorded `group` set, pinning the old group's swapped order;
  - an `escorts` change, pinning the reset.
  Otherwise drop a branch that no fixture reaches and record it.
- **R14-L13 (fable, opus, deepseek, step5).** `escortsOf(id)` uses the escort list of any ship with a non-empty `escorts` fact, whether or not it has a facts group. This is the Oolite pirate-leader shape (populator 1811-1812). `groupMembers` keeps the facts-group path. Within one change, `escorts` is applied before the swap-remove (`ai-host.ts:2455-2470`).
- **R14-L14 (deepseek, step5).** Truth 2 for `escort/mother-killed`: tick 199 reads [2, 3], tick 200 reads nothing.
- **R14-L15 (deepseek).** Separate the facts-group membership wording (`record.ships`) from the escort-group wording (`groupIdOf` is NO_ENTITY for `fighter-leader-dies` ships).
- **R14-L16 (deepseek).** On a recorded group move, `withRecordedGroups` clears the moved ship's owner, as `setGroup:`/`removeShip:` do. Otherwise record a residual.
- **R14-L17 (nemotron MEDIUM, downgraded).** Add one comment in the test that explains how the derived fixture is built.

## Not accepted
- deepseek: `Universe.m:6667`. Wrong: 6668 is the autorelease (checked at 7437f22).
- deepseek: the ROADMAP 10/24 count. Orchestrator bookkeeping, already 12/24 in 4bb25070.
- nemotron: the extra bracket/Object.assign criterion for requests.ts. The membership guard is the gate for every write form; a second criterion duplicates it.
- nemotron: "traffic.test" in the candidate list. The plan names the file whose pins may move; the executor reads the constants there.
- nemotron: estimate confidence. Not an error.
- nemotron: the brittle comment criterion. It checks that the old wording is gone, which is the intent.
- nemotron: traffic and npc-flight specs absent from the targeted verify. The remote full suite runs them.
