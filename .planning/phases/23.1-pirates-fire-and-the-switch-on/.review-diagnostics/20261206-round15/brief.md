# Phase 23.1 cross-AI plan review, round 15 (narrow: the round-14 fixes to 23.1-23 and 23.1-24)

You are an independent plan reviewer. Round 14 reviewed `23.1-23-PLAN.md` (Oolite's group member order, world side) and `23.1-24-PLAN.md` (the replay side). The orchestrator's triage is at `.planning/phases/23.1-pirates-fire-and-the-switch-on/.review-diagnostics/20261205-round14/triage.md`; it lists the accepted items R14-M1, R14-M2 and R14-L1 to R14-L17, and the not-accepted ones. The planner applied them in commit 75a26f2a, and the orchestrator added residual (h) in 9c7cb097.

Review ONLY that revision:

    git -C /home/opencode/git/wegolite diff 2c07fda3 9c7cb097 -- .planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-23-PLAN.md .planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-24-PLAN.md .planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-14-PLAN.md

Read the plans at 9c7cb097. Source is at 9c7cb097 too: plans 23.1-12 and 23.1-13 are merged.

## Judge
1. **The round-14 items.** Is each accepted item fixed correctly? Check especially:
   - R14-L9: `addGroupMember(world, NO_ENTITY, id)` as the leave half, and whether it keeps today's MAX_WORLD_GROUPS edge in `src/sim/world/requests.ts`.
   - R14-L3: the order of writes, and its new hand case [a,b,c] into [x,y] → [c,b] and [x,y,a]. Simulate it against Oolite's swap-remove and append model: `OOShipGroup.m` 247-296 at pin 7437f22.
   - R14-M2: are the derived fixtures and the recorded-move cases buildable from real fixtures, and do they discriminate?
   - R14-L13: does the escort list match Oolite's escort group for a ship that has both a pack group and escorts? See `oolite-populator.js` 1811-1812 and `ShipEntity.m` 5991-5998.
   - R14-L8: the mirror name map against `tests/sim/combat/tick-parity.test.ts` and `tests/e2e/combat.spec.ts`.
   - R14-L11 and R14-L7: the new Task 3 order and the conditional todo move.
2. **New problems introduced by the revision.** Look for:
   - a criterion or verify command that cannot pass, or passes vacuously (run the cheap `rg` ones at 9c7cb097 if useful);
   - a wrong path, symbol or line;
   - a contradiction between the two plans, or with another plan or a locked decision (23.1-CONTEXT.md D-25 to D-29; PROJECT.md Key Decisions);
   - a broken Oolite claim;
   - a determinism or twin-parity hole;
   - a `files_modified` overlap between 23.1-23 and 23.1-24, which are both in wave 5. The new globs in 23 also match files of the merged 23.1-12; that overlap is expected.
   - a plan that no longer fits one 200k executor context.

Do not re-review unchanged text. Do not re-raise items recorded as "Not accepted" in the round-14 triage or in `23.1-REVIEWS.md`.

## How to read files (disk rule, mandatory)
- Never clone or copy the whole repository: `/tmp` is a small shared tmpfs.
- Read with `git -C /home/opencode/git/wegolite show <sha>:<path>`. Search with `git -C /home/opencode/git/wegolite grep -n <pattern> <sha> -- <paths>`.
- If a tool needs a tree, extract only the folder it needs: `git -C /home/opencode/git/wegolite archive <sha> .planning | tar -x -C /tmp/gsd-review-23.1-r15/<your-name>/`.
- Delete `/tmp/gsd-review-23.1-r15/<your-name>/` before you finish.
- Check the Oolite checkout `/home/opencode/git/oolite` at pin 7437f22 for every load-bearing claim (`git -C /home/opencode/git/oolite show 7437f22:<path>`). Never fetch from the network.
- Use the codebase-memory MCP if it is available (projects `wegolite` and `oolite`). Prefer `rg` over `grep`.

## Rules
- Read-only: do not modify any tracked file, and do not commit.
- Tests and builds run in Docker only. Running tests is not required.

## Output format
Write your final message in English, in Markdown:
- "## Method" (3-6 lines).
- "## Round-14 fixes": one line per accepted item id (R14-M1, R14-M2, R14-L1 to R14-L17). Mark each FIXED, PARTIAL or NOT FIXED, and give a reason for anything but FIXED.
- "## New findings", grouped by plan. Each finding is **HIGH|MEDIUM|LOW — title**, with evidence (file:line), why it matters, and a concrete fix.
  - HIGH: execution fails, or the outcome is wrong or forbidden.
  - MEDIUM: likely rework, or a weak or vacuous gate.
  - LOW: clarity.
  - At most 8 findings.
- "## Verdict": BLOCKING (any HIGH, or a HIGH or MEDIUM item that is NOT FIXED) or NON-BLOCKING, with a one-line count.
- The last line exactly: "FINDINGS: <n>" (n = new findings + PARTIAL or NOT FIXED items).
