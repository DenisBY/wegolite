I'll start by setting up my review workspace and reading the round-14 triage to understand what I'm reviewing.
Now let me get the diff between the two commits and understand the scope of the revision.
Now let me read the diff for 23.1-24.
Now let me verify the load-bearing Oolite claims. First, `OOShipGroup.m` at the pin.
My line numbering was off. Let me do this cleanly.
Confirmed: `:289` is `setGroup:nil`, `:290` is `setOwner:ship`, `:285` is the swap. Now let me check `ShipEntity.m` setGroup and escort group claims.
Confirmed the pirate-leader shape. Now let me verify the harness claims in `ai-host.ts`.
Let me verify `withRecordedGroups` and the replay test file at the target commit.
Now let me verify the fixtures the plan derives from.
Now let me verify the refreshed anchors (R14-M1) at the target commit.
Anchors confirmed. Now let me verify view.ts 504-520 (R14-M1).
Now let me verify the Oolite priority AI claim in R14-L4 and check for file overlaps with wave-5 plans.
Now let me verify the R14-L8 mirror map against the actual test files.
Let me verify the death-twin mirror literals.
Let me read the full Task 3 action of 23.1-23 at the target commit.
Let me read the full Task 3 action text (line 264 was truncated).
Let me run a few final checks on the commitWorld structure and Oolite's setLeader.
Let me check how fake-view.test.ts builds fixtures today.
Let me check the replay.ts functions the plan modifies.
Let me check 23.1-23's frontmatter and remaining structure at the target commit.
The tmpfs was cleaned. Let me recreate my workspace and re-extract the plans.
<dcp-system-reminder>
CRITICAL WARNING: MAX CONTEXT LIMIT REACHED

You are at or beyond the configured max context threshold. This is an emergency context-recovery moment.

You MUST use the `compress` tool now. Do not continue normal exploration until compression is handled.

If you is in the middle of a critical atomic operation, finish that atomic step first, then compress immediately.

SELECTION PROCESS
Start from older, resolved history and capture as much stale context as safely possible in one pass.
Avoid the newest active working messages unless it is clearly closed.

SUMMARY REQUIREMENTS
Your summary MUST cover all essential details from the selected messages so work can continue.
If the compressed range includes user messages, preserve user intent exactly. Prefer direct quotes for short user messages to avoid semantic drift.

Compressed block context:
- Active compressed blocks in this session: 0 (none)
- If your selected compression range includes any listed block, include each required placeholder exactly once in the summary using `@b1@`.
</dcp-system-reminder>
Let me verify the acceptAsEscort/setOwner ordering claim in Oolite.
Let me check plan waves for conflicts and the CONTEXT decisions.
Let me verify the serialize format and fixture details.
I'm at the context limit. Let me compress my research now.
Let me verify one decisive detail: whether fixture change ticks must respect `ticks.last`, and re-read the exact fixture wording in the plan.
Let me verify exactly how `shipView` computes `ownerId` — this is load-bearing for fixture D.
This is decisive. Let me re-read the plan's actual Task 1 fixture wording in 23.1-24.
Excellent — I've now verified all four derived fixtures and the recorded-move cases are buildable and discriminating. Let me re-read 23.1-23-PLAN.md to finalize.
Let me read the first part of 23.1-23 (frontmatter, truths, Task 1).
Let me check whether the other replay test files (run by Task 1's verify) have loose order comparisons that the plan leaves unaddressed.
Let me check whether this verify-file scope tension is new in the revision by diffing Task 1's verify against the pre-revision version.
Let me verify the `DEBRIS_AT_KILL` literal's exact formatting against the criterion's regex.
Let me examine the precise Task 1 action diff to see whether R14-L13 changed the escort-list scope in a way that could affect the other replay files.
Let me re-read `adoptEscortGroup`/`offerEscort` precisely to test the R14-L9 restructure against the real code.
Let me check whether any fixture in the three extra verify files' families has an escort list plus a leaving ship (which would make Task 1's verify ambiguous).

<dcp-system-reminder>
CRITICAL WARNING: MAX CONTEXT LIMIT REACHED

You are at or beyond the configured max context threshold. This is an emergency context-recovery moment.

You MUST use the `compress` tool now. Do not continue normal exploration until compression is handled.

If you are in the middle of a critical atomic operation, finish that atomic step first, then compress immediately.

SELECTION PROCESS
Start from older, resolved history and capture as much stale context as safely possible in one pass.
Avoid the newest active working messages unless it is clearly closed.

SUMMARY REQUIREMENTS
Your summary MUST cover all essential details from the selected messages so work can continue.
If the compressed range includes user messages, preserve user intent exactly. Prefer direct quotes for short user messages to avoid semantic drift from the original meaning.

Compressed block context:
- Active compressed blocks in this session: 1 (@b1@)
- If your selected compression range includes any listed block, include each required placeholder exactly once in the summary using `@b1@`.
</dcp-system-reminder>

I'm at the context limit. Let me compress my accumulated findings before the final check.
Now the decisive check for my one open question: whether the `escort`/`group` family fixtures contain an escort list plus a leaving ship.
Three fixtures combine an escort list with a change. Let me inspect them to see whether any removes a non-last escort while the mother survives.
All three mothers have `group: null` and the changes kill/retire the mother itself. Let me check the two `group/startup-*` fixtures, which have escorts and no changes.

@80@
Let me confirm the paths of the four verify files against `files_modified`.
Let me check what the three out-of-scope verify files assert about group members, and which fixture families they replay.
Let me check all fixture families for escorts + leaving ships, to close out the verify-list risk.
Let me check 23.1-23's scope guard against its new directory globs.

@87@
R14-L9 is called out in the brief. Let me re-verify the exact line range and the refusal path precisely.
This is the crux of R14-L9 — the write order in `offerEscort`'s accepted path. Let me read the plan's exact Task 2 wording.
All checks are complete. R14-L9's write order is correctly specified (the plan puts `addGroupMember` before the `ownerId` write, matching `ShipEntity.m:11959` before `ShipEntityAI.m:659`). Let me clean up my scratch space.

@91@
Those two files are GSD's own auto-managed bookkeeping (state/config), updated by the harness tooling — my only writes went to `/tmp`, now removed. No tracked file was modified by me.

---

## Method

Read the round-14 triage in full, then the complete `git diff 2c07fda3 9c7cb097` for `23.1-23-PLAN.md`, `23.1-24-PLAN.md` and `23.1-14-PLAN.md`, and both plans in full at `9c7cb097`. Verified every load-bearing Oolite claim against pin `7437f22` (`OOShipGroup.m:247-266`, `:268-296`, `:381-420`; `ShipEntity.m:5975-5999`, `:11955-11963`; `oolite-populator.js:1811-1852`; `oolite-priorityai.js:2051-2059`), and the Wegolite source and tests at `9c7cb097` (`requests.ts:248-335`, `world.ts:1134-1138`, `escort-order.ts`, `replay.ts:150-330`, `ai-host.ts:96-130/1941-1968/2456-2470`, `conditions-pirate.replay.test.ts:195-250`, `requests.test.ts:487-565`, `tick-parity.test.ts`/`combat.spec.ts`/`death-twin.test.ts` mirrors). Simulated every new behaviour, mutation and derived fixture by hand, ran the cheap `rg`/`awk` criteria at `9c7cb097`, and swept all 67 AI fixtures for an escort list plus a leaving ship to test Task 1's verify list.

## Round-14 fixes

- **R14-M1 — FIXED.** The prohibitions now name only 23.1-24's four files, the blocked scenario hand-over is gone, `tests/sim/ai/scenarios/**` is in `files_modified` and Task 3's files, and the anchors are refreshed (view-impl.ts 741/747/1163-1168 and view.ts 504-520 verified at `4bb25070` and `9c7cb097`).
- **R14-M2 — FIXED.** Fixtures A-D are all buildable by spreading a `loadAiFixture` base, all parse under the strict `AiFixtureSchema` (`tests/oracles/ai/schema.ts:559-592` has no `ticks.last` clamp on change ticks), and all discriminate: A `escortsOf(1)` [2,3,5]@9 → [5,3]@10 vs the old [3,5]; B [5,3]@19 → [3,5]@20; C `groupMembers(1)` [5,3]@20 vs [3,5]; D `escortsOf(1)` [4,5,6]@99 → [6,5]@100 with `groupMembers(9)` [1,2,3]. The two recorded-move cases are pinned exactly and reach only through the new code (the only fixture with a recorded move, `pirate/fighter-join-target-group`, moves a groupless ship and is opened by no replay).
- **R14-L1 — FIXED.** `OOShipGroup.m:289-290` is cited in truth 3 (`23.1-23-PLAN.md:60`), the table row (`:142`) and Task 2 (`:228`); verified at 7437f22 (`:289` `setGroup:nil`, `:290` `setOwner:ship`).
- **R14-L2 — FIXED.** `escortsOf` = the mother's `groupMemberIdsOf` subsequence then slot-then-id for the rest, with `view.test.ts:1457-1480` and `control.test.ts:1034-1079` named as the groupless pins.
- **R14-L3 — FIXED.** Both working arrays are taken before the `groupId` write, and `[a,b,c] → [x,y]` reads `[c,b]`/`[x,y,a]` — the swap-remove (`OOShipGroup.m:285`) plus append (`:264`) reproduced exactly, with the groupId-first mutation reading `[b,c]`/`[a,x,y]` named in the guard note (`:245`).
- **R14-L4 — FIXED.** The doc-only edit of `conditions-pirate.ts:201-205` is in Task 1's files with the `:2045 → :2051-2059` correction, and `rg -l '2026-12-05-group-member-order' src | wc -l` = 0 is satisfiable (exactly two src files cite it, both in Task 1's files).
- **R14-L5 — FIXED.** The consensus rule is worded by directory with the six named files as examples, and the five directory globs are candidate globs in `files_modified`; 23.1-23 has no equality guard on its changed-file set, so the globs cannot fail a criterion.
- **R14-L6 — FIXED.** "an escort walk in group order after a slot reused through `offerEscort` with no stored order" is in the context rule and Task 3 step (2), and truth 5 speaks of the state's hash text (`groups:101,101,103/102`), verified well-formed against the existing v5 golden style.
- **R14-L7 — FIXED.** The one-commit todo criterion (`:275`) branches on 23.1-24's SUMMARY frontmatter, `git mv` + the `## Resolution` section on the complete branch and a `Todo hand-over: ` line otherwise.
- **R14-L8 — FIXED.** All 14 mirrored pairs verified equal at `9c7cb097` across the cited ranges (tick-parity 732-1248, combat.spec 83-147), the `DEBRIS_AT_KILL` split is handled by the `rg -o 'plates: \d+'` extraction, the `as const` and `: PlayerDeathCause` forms both match the regex, and the "no browser literal" claim holds for pods, `ENERGY_AT_KILL` and `ENERGY_AT_KILL_FLOOR`. The criterion prints 0 at HEAD.
- **R14-L9 — FIXED.** `addGroupMember(world, NO_ENTITY, id)` is the leave half, `requests.ts:260-266` is the exact `MAX_WORLD_GROUPS` range and `:326` the offerer's write, and Task 2 step (2) puts the `addGroupMember` call *before* the `ownerId`/slot write — matching `ShipEntity.m:11959` before `ShipEntityAI.m:659` — so the leave's owner clear cannot clobber the mother; the new `requests.test.ts` grouped-offerer case (`:221`, `:228`) is the right shape.
- **R14-L10 — FIXED.** "into an ascending group" qualifies the nothing-stored rule in truth 3, Task 2 and the property test.
- **R14-L11 — FIXED.** Step (4) records last, in one commit that changes only `.planning/`, with the ancestry criterion at `:274`; the row text names the moved pins or "no pinned literal moved" as measured.
- **R14-L12 — FIXED.** The `awk '/^export function commitWorld/,/^}/'` range matches `world.ts:1134-1138` exactly (`leaveGroupsAtCommit(world)` after `world.store.commit()`), with a guard mutation.
- **R14-L13 — FIXED.** The escort list covers every ship with a non-empty base `escorts` fact, facts group or not — the pirate-leader shape (`oolite-populator.js:1811-1812` + `:1850-1852`, a leader with both a pack group and an escort group), with the `escorts`-before-status order at `ai-host.ts:2456-2470`.
- **R14-L14 — FIXED.** Truth 2 for `escort/mother-killed` reads [2,3] at 199 and nothing at 200, which matches the real fixture (ship 1 `STATUS_DEAD` at tick 200; `ship(1)` reads undefined afterwards).
- **R14-L15 — FIXED.** The facts-group membership wording (`record.ships` through `known`) is kept separate from the escort-group wording, and `groupIdOf` is NO_ENTITY for `fighter-leader-dies` ships.
- **R14-L16 — FIXED.** `withRecordedGroups` clears a moved ship's `ownerId` when its underlying `groupId` is not NO_ENTITY, with the nil-group no-op argument (`ShipEntity.m:5981`) kept for a groupless mover.
- **R14-L17 — FIXED.** One comment per derived fixture and per recorded-move case naming the base, copies, edited facts, added changes and ties.

## New findings

**Plan 23.1-23**

**LOW — R14-L11's ancestry criterion cannot detect a row that omits the measured pins.** `23.1-23-PLAN.md:274` checks only that the `.planning/PROJECT.md` commit is a strict descendant of the last `src tests` commit. That enforces "the row lands after the measurement" but nothing about the row's *content*: a row that reads only "no pinned literal moved" passes while naming no literal, and the mirror criterion at `:276` cannot catch it because the hash pins (`HASH_60_AFTER_KILL`, `DAMAGE_HASH_60_AFTER_KILL`) and the browser-only literals (`ENERGY_AT_KILL`, `ENERGY_AT_KILL_FLOOR`, `DEBRIS_AT_KILL`'s pods) have no mirror to compare against. A later phase or fidelity audit reading the row gets no record of what was measured. Fix: add one value check to the row step, e.g. `rg -q 'HASH_60_AFTER_KILL|no pinned literal moved' .planning/PROJECT.md`, or require the SUMMARY line to list the measured pins and gate on it.

**Plan 23.1-24**

**LOW — Task 1's verify runs three replay files that the plan's own scope guard excludes.** `23.1-24-PLAN.md:106` runs `tests/sim/ai/priority/escort.replay.test.ts`, `behaviours.replay.test.ts` and `conditions-combat.replay.test.ts`, but `files_modified` (`:8-11`) and the guard criterion at `:149` restrict edits to only `replay.ts`, `fake-view.test.ts`, `conditions-supplies.replay.test.ts` and `conditions-pirate.replay.test.ts`, and `:137` forbids loosening a differing replay. So if one of those three fails, the executor has no allowed remedy. I checked the risk is not live today: a sweep of all 67 fixtures shows the only escort-carrying fixtures with a `GONE` change are `escort/mother-killed` and `escort/mother-retired`, and both remove the mother itself; every escort list is ascending and `replay.ts` sets every `escortSlot` to 0, so the new list order equals the old slot-then-id order for every fixture; and neither `behaviours.replay.test.ts` nor `conditions-combat.replay.test.ts` compares group-member lists. Fix: add one line to Task 1's `<action>` naming the three as "run for regression only; if one differs, report it with the fixture, tick and both orders rather than editing it and ask the orchestrator", or list them in `files_modified` as conditional candidates.

## Verdict

NON-BLOCKING — all 20 accepted items FIXED, 0 PARTIAL or NOT FIXED, no HIGH, 0 MEDIUM; 2 new LOW findings.

FINDINGS: 2
