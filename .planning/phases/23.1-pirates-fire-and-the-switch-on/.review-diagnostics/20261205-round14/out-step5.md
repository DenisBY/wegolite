I'll start by setting up my review workspace and reading the diff.
<dcp-system-reminder>
CRITICAL WARNING: MAX CONTEXT LIMIT REACHED

You are an emergency context-recovery moment. Compress now.

Compressed block context:
- Active compressed blocks in this session: 1 (@b1@)
- Include the required placeholder @b1@ once if your range includes it.

Selection guidance: start from older, resolved history; capture as much stale context as safely possible. Preserve user intent exactly (prefer short direct quotes). If your selected range includes a previously compressed block, include `@b1@` exactly once.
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
If the compressed range includes user messages, preserve user intent exactly. Prefer direct quotes for short user messages to avoid semantic drift.

Compressed block context:
- Active compressed blocks in this session: 1 (@b1@)
- If your selected compression range includes any listed block, include each required placeholder exactly once in the summary using `@b1@`
</dcp-system-reminder>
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
If the compressed range includes user messages, preserve user intent exactly. Prefer direct quotes for short user messages to avoid semantic drift.

Compressed block context:
- Active compressed blocks in this session: 1 (@b1@)
- If your selected compression range includes any listed block, include each required placeholder exactly once in the summary using `@b1@`
</dcp-system-reminder>
## Method

Reviewed only the round-14 revision (`git diff 5c9f902f 2c07fda3 -- .planning/phases/23.1-… .planning/ROADMAP.md`, 9 files) from a scratch extract of `.planning` at 2c07fda3, with the Wegolite tree at HEAD (4bb25070; no change under `tests/sim/ai/priority/` since cf512823) and the Oolite checkout at pin 7437f22. Each round-13 item was matched against the plan text, its frontmatter/`files_modified`, its verify commands, acceptance criteria and VALIDATION rows; every Oolite and source line citation was checked at the pin, and the replay-side claims were checked against `tools/ai-harness/ai-host.ts` and the actual fixtures (all 67 scanned for group/escort shape, gone-status changes and recorded group moves). No repo file was modified; the scratch extract was deleted.

## Round-13 fixes

- **R13-H1 — FIXED.** Truth 2 and Task 1's action take one working array per group, swap every leaver out of it in ascending id and store once; the hand cases are stated (`[e,d,c]`, `[c,b]`, `[a,c]` with `memberOrder` absent), the per-leaver re-derivation is forbidden in the action, the guard-mutation note and `fails_when` name it, and the property test gains a dedicated several-leavers-then-commit command.
- **R13-M1 — FIXED.** Truth 4 plus Task 2's behaviour and criterion order `escortsOf` by the mother's group index with slot-then-id outside, formation slots unchanged, the Oolite escort readers enumerated, and the merged-array difference recorded as residual (d).
- **R13-M2 — FIXED.** `tests/e2e/death-and-reload.spec.ts` and `game-over-guard.spec.ts` are re-pin candidates in the frontmatter and Task 3's file list, the action mirrors `DEATH_TICK_OFFSET`/`DEATH_CAUSE`, and the mirror criterion covers all four death-twin pairs.
- **R13-M3 — FIXED.** 23.1-23's and 23.1-24's context sections both carry the task-boundary exit, the `status: blocked` rule and the `/tmp` redirect for the remote full suite and frozen 20-seed run, and both plans gained the status criterion.
- **R13-M4 — FIXED.** The consensus rule is in 23.1-23's context section, the six moved-assertion candidates are in the frontmatter and Task 3's files, `tests/sim/ai/scenarios/**` is handed to the orchestrator, and the SUMMARY must record each outcome.
- **R13-L1 — FIXED.** Task 2's behaviour reads "the round-4 reuse case reads [keeper, mother, offerer]", and Task 2's point (5) updates `requests.test.ts:487-537` with the two expected orders.
- **R13-L2 — PARTIAL.** The Oolite table gained the autorelease (`Universe.m:6668`), the engine-leave row (`dockEscorts`/`abandonShip`/scan-class) and the owner-reset row, but the reset is cited as `OOShipGroup.m:287-289` in truth 3, the table row and Task 2's action; at 7437f22 `[ship setGroup:nil]` is :289 and `[ship setOwner:ship]` is :290, so the cited range misses the reset and would be copied into `group-members.ts`'s module doc.
- **R13-L3 — FIXED.** Residual (c) names the same-tick read (world skips an uncommitted dead member in place, Oolite lists it, the harness swap-removes it at the change), Task 1's behaviour and `fails_when` state it, and the PROJECT.md acceptance criterion requires the row to mention the harness.
- **R13-L4 — FIXED.** `tests/guards/group-membership.test.ts` is specified with dotted, bracket and `Object.assign` write forms plus `memberOrder` writes, an allowlist of group-members.ts, sanitize.ts's repair and snapshot.ts's restore, mutation cases on synthetic source, and an acceptance criterion requiring ≥3 `groupId` mentions.
- **R13-L5 — FIXED.** `23.1-VALIDATION.md` rows 23.1-23-T1/T2/T3 are rewritten to the new file lists and gates, rows 23.1-24-T1/T2 are added, and 23.1-13's truth now reads wave 8 for 23.1-15.
- **R13-L6 — FIXED.** Truth 6, Task 1's behaviour, the store helper's delete-when-ascending rule and the `sanitize.test.ts` criterion (`memberOrder).toBe(` after a 0 return) all land; the current `sanitize.ts:1222` early `return 0` preserves array identity as required.
- **R13-L7 — FIXED.** Task 2's point (1) opens `addGroupMember` with "nothing when the entity already carries this group's id (the `groupId` argument; R13-L7)".
- **R13-L8 — FIXED.** Truth 3 names the guard's allowlist and states that `sanitizeGroups` repairs the order after both allowlisted writers; the guard spec matches that.
- **R13-L9 — FIXED.** Task 3's `<files>` and the frontmatter now list the moved-assertion candidates (`departure`, `jump-out`, `control`, `kill`, `retire`, `npc-vs-npc.scenario`) beside the re-pin candidates, and its acceptance criteria cover pins, mirrors and consensus outcomes.
- **R13-L10 — FIXED.** 23.1-13 reads wave 8, 23.1-16's and 23.1-22's ledger rows record that wave 8 also holds 23.1-15, and the plan index resolves 23.1-14 to wave 7.

## New findings

**Plan 23.1-24-PLAN.md**

- **MEDIUM — `withRecordedGroups`'s swap is dead code in the replays.** Evidence: `tests/sim/ai/priority/conditions-pirate.replay.test.ts:214-247` builds its map from `set` entries with `member === "group"`; the only fixture with such an entry is `tests/oracles/ai/fixtures/pirate/fighter-join-target-group.json` (`{"member":"group","ship":1,"tick":61,...}`), which no replay opens (only `tests/oracles/ai/new-fixtures.self.test.ts` reads it, and it is absent from `manifest.json`), so `groups.size === 0` and the early return at `:232` leaves the override unused. Why it matters: Task 2's behaviour — "a moved ship is swap-removed from the group it left … and appended to its new group" — has no assertion that can fail, and none of the plan's acceptance criteria can detect a broken swap. Fix: add a case that replays `pirate/fighter-join-target-group` (or a fixture-derived synthetic with moves into two different groups) asserting `groupMembers` reads the old group with the moved ship swapped out and the new group with it appended.

- **LOW — Truth 2 contradicts Task 1's behaviour for a dead mother.** Evidence: `23.1-24-PLAN.md:24` ("`escortsOf` reads the same array without the founder (R13-M1)") versus `:92` ("`escortsOf(1)` reads [2, 3] at tick 199 and nothing at tick 200"). Why it matters: read literally, truth 2 makes `escort/mother-killed`'s tick-200 case expect [3, 2] while the behaviour expects nothing, and the `fails_when` clause (only "a tick-200 case reading [2, 3]") catches neither. Fix: reword truth 2's last clause to "…without the founder, while the view still sees the founder".

- **LOW — The escort-group model is defined only for a founder with no facts group.** Evidence: Task 1's action ("that of an escort group (a founder with no facts group and a non-empty `escorts` fact)") versus `tools/ai-harness/ai-host.ts:1941-1967`, where the escort group is built for any founder with escorts and `leader.group = group` only when `leader.group === null`; no fixture today has a ship with both a facts group and escorts (all 67 scanned). Why it matters: 23.1-23's truth 4 orders a mother's escorts by her group index, so the first such fixture would put the replay's `escorts`-fact order against the world's group order with no rule stated. Fix: state the rule (a founder with a facts group: escorts read as that group's list filtered to her escorts) or name it a residual with E-206.

**Plan 23.1-23-PLAN.md**

- **LOW — Stale wave-5 ownership text blocks on a merged plan.** Evidence: `:66` ("No edit of … `tests/sim/ai/scenarios/**` (23.1-12 owns them in this wave)") and `:119` ("`tests/sim/ai/scenarios/**` belongs to 23.1-12 in this wave: an edit there waits for the wave merge, so the executor hands it to the orchestrator … `status: blocked`"). Why it matters: 23.1-12 is already merged (HEAD 4bb25070), so nothing waits for the wave merge; an executor hitting a moved assertion there writes a blocked SUMMARY and escalates a decision the consensus rule can settle in this wave. Fix: reword to "23.1-12 (merged) last edited them; an edit here follows the consensus rule now" and drop the hand-over clause.

- **LOW — The dead-mother escort read the replays do not judge is not recorded as a residual.** Evidence: the world's `escortsOf` lists the live escorts of a dead or retired mother (`src/sim/world/escort-order.ts:27-44` filters only the escorts, never the mother), while the replay view answers nothing once the mother is gone (23.1-24 Task 1); Task 3's residual list (a)–(g) names same-tick reads (c) and E-206 (d) but not this. Why it matters: with the new order, `escort/mother-killed` and `escort/mother-retired` would show the world's [3, 2] against the replay's [] if any reader ever asked, and a reviewer should see the gap recorded rather than rediscover it. Fix: add residual (h) naming the case and that no reader today reaches it.

- **LOW — Truth 5's third-field wording contradicts the golden's format.** Evidence: `:59` ("the `groups:` line gains a third field `a/b/c` for such a record only") versus Task 1's behaviour ("the record's line with a third field, B then A joined by `/`") and the acceptance criterion `groups:101,101,103/102`; Task 1's action (5) settles it as the members `/`-joined. Why it matters: an executor taking the letter-code reading writes a different golden and fails the criterion with no explanation. Fix: word truth 5 as "a third field listing the members in that order, `/`-joined, only for a record that carries one".

## Verdict

NON-BLOCKING — 6 new findings (1 MEDIUM, 5 LOW) and 1 round-13 item PARTIAL (R13-L2), no HIGH and nothing left NOT FIXED.

FINDINGS: 7
