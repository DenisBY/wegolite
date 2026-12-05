# Phase 23.1 cross-AI plan review, round 13 (narrow: new plan 23.1-23 and its wiring)

You are an independent plan reviewer.

## Background
- Rounds 1-12 reviewed the PLAN.md files of Phase 23.1 (Pirates, Fire and the Switch-On). Plans 01-10 and 13 are already executed.
- During execution, plan 23.1-07 found that Wegolite lists group members in ascending id. Oolite's `-[OOShipGroup removeShip:]` instead swap-removes: it moves the last member into the gap (`OOShipGroup.m:268-290`).
- The owner decided on 2026-12-05 to keep Oolite's order. That needs new hashed, snapshotted order state, and the owner approved this world-state amendment.
- A planner wrote the new plan `23.1-23-PLAN.md` (commit ea7a7b3e). The orchestrator then wired it into the phase (commit 5c9f902f):
  - declared waves now follow the depends_on DAG: 11 goes to 6, 14 to 7, 15 to 8, 16 to 6;
  - 23.1-11 depends on 23.1-23;
  - 23.1-22 now depends on 23.1-14, so no two plans in one wave share a file;
  - one sentence in 23.1-14's Task 1 action says `joinGroup` must go through `addGroupMember`;
  - three VALIDATION rows were added;
  - the ROADMAP list was re-grouped.

Review ONLY this change:

    git -C /home/opencode/git/wegolite diff 34ab9e7a 5c9f902f -- .planning/phases/23.1-pirates-fire-and-the-switch-on .planning/ROADMAP.md

Read every plan at commit 5c9f902f (`git -C /home/opencode/git/wegolite show 5c9f902f:<path>`), and Wegolite source at 5c9f902f.
- Plan 23.1-12 is running in parallel and is not merged. Ignore its unmerged work.
- Do not re-review plans other than 23.1-23, except where the wiring diff touches them.

## Judge
1. **Oolite fidelity of 23.1-23.** For each way a ship joins or leaves a group, check the plan's Oolite claims against the checkout:
   - join;
   - death;
   - dock;
   - land;
   - jump-out through a wormhole;
   - `setGroup:` group change;
   - script `group.removeShip`;
   - leader death with the `setLeader:nil` nil slot;
   - `cleanUp`;
   - several removals in one update.

   Also check:
   - The rule must reproduce `tests/oracles/ai/fixtures/pirate/fighter-leader-dies.json` (group `[3, 2]` after #1 dies; tick 273 appoints #3).
   - Does the commit-time swap in ascending id order match Oolite for every case the oracles record, and are the residuals named honestly?
   - Check the recording harness `tools/ai-harness/ai-host.ts` GroupState too.
2. **State design.**
   - `GroupRecord.memberOrder?` present only when not ascending;
   - the hash line `groups:id,leader,a/b/c`;
   - the snapshot key and parser bounds;
   - `sanitizeGroups` repair, which must be total, idempotent and deterministic;
   - pristine-omit: worlds that never reorder hash as before;
   - the read that skips members dead this tick;
   - determinism and twin parity (Node equals browser);
   - whether any path can write `groupId` without the swap. Check the guard and its mutation cases.

   Is `WORLD_SNAPSHOT_VERSION` 5 kept honestly? Is the amendment cited correctly (FOUND-20 v5 field set, owner approval 2026-12-05)?
3. **The executability of 23.1-23.**
   - Do the paths, symbols and line numbers exist at 5c9f902f?
   - Can each acceptance criterion pass, and would it fail on the bug it guards against (the GUARD MUTATION notes)? Is any criterion vacuous?
   - Are the replays restored to exact order where 23.1-07 and 23.1-09 used multisets?
   - Does the plan fit one 200k executor context?
   - Are the re-pin rules sound: re-pin only with the cause measured and Node equal to the browser on the remote?
4. **The wiring.**
   - Are the DAG and the waves right, with no same-wave `files_modified` overlap? Check with `node ~/.claude/gsd-core/bin/gsd-tools.cjs query phase-plan-index 23.1` in a scratch clone.
   - Does any plan's text still name an old wave or order that is now wrong in a way that misleads an executor?
   - Does 23.1-14's new sentence match 23.1-23's API?
   - Do the VALIDATION rows match the plan's verify commands?
   - Is the `requirements:` key still absent from 23.1-23 (only 23.1-21 declares CBT-19)?
5. **Conflicts.** Look for any contradiction with a locked decision in 23.1-CONTEXT.md (D-25 to D-29), with the inherited decisions D-01 to D-24 in `.planning/phases/23-priority-ai-traders-and-pirates/23-CONTEXT.md`, or with PROJECT.md Key Decisions (D-11 pruneEmptyGroups, E-301 leader on group change, "Do not save NPCs").

## How to check
- Check the Oolite checkout `/home/opencode/git/oolite` at pin 7437f22 for every load-bearing claim (`git -C /home/opencode/git/oolite show 7437f22:<path>`). Never fetch from the network.
- Use the codebase-memory MCP if it is available (projects `wegolite`, `oolite`). Prefer `rg` over `grep`.

## Rules
- Read-only: do not modify any tracked file, and do not commit.
- Scratch files go only under `/tmp/gsd-review-23.1-r13/<your-name>/`.
- Tests and builds run in Docker only. Running tests is not required.

## Output format
Write your final message in English, in Markdown:
- "## Method" (3-6 lines)
- "## Findings", grouped by plan. Each finding is **HIGH|MEDIUM|LOW — title**, with evidence (file:line), why it matters, and a concrete fix.
  - HIGH: execution fails, or the outcome is wrong or forbidden (including an Oolite claim that is wrong in a way that changes behaviour).
  - MEDIUM: likely rework, or a weak or vacuous gate.
  - LOW: clarity.
  - At most 10 findings.
- "## Verdict": BLOCKING (any HIGH) or NON-BLOCKING, with a one-line count.
- The last line exactly: "FINDINGS: <n>"
