# Phase 23.1 cross-AI plan review, round 14 (narrow: the round-13 replan of 23.1-23, the new 23.1-24)

You are an independent plan reviewer. Round 13 reviewed the new plan `23.1-23-PLAN.md` (Oolite's group member order after a member leaves; owner decision 2026-12-05). Its findings are in the "# Round 13" section at the end of `23.1-REVIEWS.md`:
- R13-H1: several leavers in one commit;
- R13-M1: escort order;
- R13-M2: death-twin browser mirrors;
- R13-M3: task-boundary and blocked rules;
- R13-M4: moved assertions;
- R13-L1 to R13-L10.

The planner replanned in commit 2c07fda3. It moved the replay side into a new plan, `23.1-24-PLAN.md`, and made one-line edits to 23.1-11, -13, -14, -16 and -22, VALIDATION and ROADMAP.

Review ONLY that revision:

    git -C /home/opencode/git/wegolite diff 5c9f902f 2c07fda3 -- .planning/phases/23.1-pirates-fire-and-the-switch-on .planning/ROADMAP.md

Read plans at commit 2c07fda3 and Wegolite source at commit cf512823. Since 5c9f902f, plans 23.1-12 (the ship's own weapons and the loaded range) and 23.1-13 (docs) were merged; check whether 23.1-23 and 23.1-24 still hold against that source.

## Judge
1. **The round-13 items.** Is each one fixed correctly? In particular:
   - Does the new `leaveGroupsAtCommit` rule reproduce Oolite's array for every multi-leaver commit? Simulate it against a model of Oolite's swap-remove applied in ascending id.
   - Is the escort change (R13-M1) faithful to Oolite? The escort group is the same `OOShipGroup`: `ShipEntity.m` 5992-5997, 6035-6046, 11959-11961; `OOShipGroup.m` 159-167.
   - Does it break any reader that relies on slot order (formations, `escortSlot`, departure, requests)?
2. **The split.**
   - Is 23.1-24 executable on its own, and does it truly touch no `src/` file?
   - Are the `depends_on` and waves right, with no same-wave `files_modified` overlap? Check with `node ~/.claude/gsd-core/bin/gsd-tools.cjs query phase-plan-index 23.1` on an extract of `.planning` only.
   - Does each plan fit one 200k executor context?
   - Is the `requirements:` key absent from both (only 23.1-21 declares CBT-19)?
3. **New problems introduced by the revision:**
   - a criterion or verify command that cannot pass or passes vacuously;
   - a wrong path, symbol or line;
   - a contradiction with another plan or a locked decision (23.1-CONTEXT.md D-25 to D-29; inherited D-01 to D-24 in `.planning/phases/23-priority-ai-traders-and-pirates/23-CONTEXT.md`; PROJECT.md Key Decisions);
   - a broken Oolite claim;
   - a determinism or twin-parity hole;
   - a FIDELITY contract break.

Do not re-review unchanged text. Do not re-raise items recorded as "Not accepted".

## How to read files (disk rule, mandatory)
- Never clone or copy the whole repository: `/tmp` is a small shared tmpfs.
- Read files with `git -C /home/opencode/git/wegolite show <sha>:<path>`, and search with `git -C /home/opencode/git/wegolite grep -n <pattern> <sha> -- <paths>`.
- If a tool needs a tree, extract only the folder it needs: `git -C /home/opencode/git/wegolite archive <sha> .planning | tar -x -C /tmp/gsd-review-23.1-r14/<your-name>/`.
- Delete `/tmp/gsd-review-23.1-r14/<your-name>/` before you finish.
- Check the Oolite checkout `/home/opencode/git/oolite` at pin 7437f22 for every load-bearing claim (`git -C /home/opencode/git/oolite show 7437f22:<path>`). Never fetch from the network.
- Use the codebase-memory MCP if it is available (projects `wegolite`, `oolite`). Prefer `rg` over `grep`.

## Rules
- Read-only: do not modify any tracked file, and do not commit.
- Tests and builds run in Docker only. Running tests is not required.

## Output format
Write your final message in English, in Markdown:
- "## Method" (3-6 lines).
- "## Round-13 fixes": one line per item id (R13-H1, R13-M1 to R13-M4, R13-L1 to R13-L10). Mark each FIXED, PARTIAL or NOT FIXED, and give a reason for anything but FIXED.
- "## New findings", grouped by plan. Each finding is **HIGH|MEDIUM|LOW — title**, with evidence (file:line), why it matters, and a concrete fix.
  - HIGH: execution fails, or the outcome is wrong or forbidden.
  - MEDIUM: likely rework, or a weak or vacuous gate.
  - LOW: clarity.
  - At most 10 findings.
- "## Verdict": BLOCKING (any HIGH, or a HIGH or MEDIUM that is NOT FIXED) or NON-BLOCKING, with a one-line count.
- The last line exactly: "FINDINGS: <n>" (n = new findings + PARTIAL or NOT FIXED items).
