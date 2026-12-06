# Phase 23.1 cross-AI CODE review (deepseek)

You are an independent code reviewer.

**Primary slice (AI trees, conditions, configurations, behaviours, templates, waypoints, odometer):** `src/sim/ai/`. Review every changed file in it.

**Secondary slice (world, groups, population, snapshot, session):** `src/sim/world/ src/sim/sim.ts src/sim/events.ts src/app/ src/content/`. Review it after the primary slice, if you have budget left, focusing on how it interacts with your primary slice.

## Context
Phase 23.1 ("Pirates, fire and the switch-on") of Wegolite. Wegolite is a faithful browser reimplementation of Oolite in TypeScript, with a pure, fixed-timestep, deterministic simulation under `src/sim/`. Over the phase:
- the pirate priority-AI trees were ported from Oolite's `oolite-priorityai.js` and `Resources/AIs/oolite-pirate*.js` (pin 7437f22);
- group membership follows `OOShipGroup` order (`src/sim/world/group-members.ts`);
- NPCs fire fore and aft lasers;
- running defence and close-with-target were added;
- a jump-out event was added;
- NPC AI and fire are switched on by default (`AI_DEFAULT`).

Phase base commit: 6ae70949. Review commit: 8f9bf49d (the source is final).

Diff for your slice:

    git -C /home/opencode/git/wegolite diff 6ae70949 8f9bf49d -- <paths of your slice>

Read whole files at 8f9bf49d when the diff hunk is not enough.

Locked decisions and records:
- `.planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-CONTEXT.md`
- `.planning/PROJECT.md` (Key Decisions)
- `FIDELITY.md`, which lists every deliberate divergence from Oolite. A behaviour recorded there is NOT a finding unless the record itself is wrong.

## What to look for
This is a CODE review, not a plan review. Look for real defects:
1. **Correctness bugs.** Wrong logic, off-by-one, a wrong sign or unit, wrong state after removal or death (a dangling entity id or a stale group member), missing reset or cleanup, a wrong branch order compared with the Oolite source.
2. **Undocumented fidelity divergences.** Code that behaves differently from Oolite at pin 7437f22 with no FIDELITY.md row. Cite both sides: the Wegolite file:line and the Oolite file:line.
3. **Determinism breaks.** Iteration over a Map or Set whose order depends on insertion history that differs between runs or a save and reload; Math.random; Date; floating-point order that differs by cadence; state not saved in the snapshot but read after a reload (a save/load round-trip must give the same world).
4. **Robustness.** Unbounded growth, a crash on a missing entity, a snapshot decode accepting invalid data (`sanitize.ts`, `serialize.ts`, `snapshot.ts`).
5. **Test gaps** only where a real bug could hide (name the scenario).

Do NOT report:
- style, naming or comment wording;
- things FIDELITY.md already records;
- items that need a design decision rather than a fix (mention those under "Questions" at most).

## How to read files (disk rule, mandatory)
- Never clone or copy the whole repository: `/tmp` is a small shared tmpfs.
- Read with `git -C /home/opencode/git/wegolite show 8f9bf49d:<path>`. Search with `git -C /home/opencode/git/wegolite grep -n <pattern> 8f9bf49d -- <paths>`.
- Oolite reference: `git -C /home/opencode/git/oolite show 7437f22:<path>`. Key files:
  - `Resources/Scripts/oolite-priorityai.js`
  - `Resources/AIs/oolite-pirate*.js`
  - `src/Core/Entities/ShipEntity.m`
  - `src/Core/OOShipGroup.m`
  - `src/Core/Universe.m`
- Never fetch from the network.
- Use the codebase-memory MCP if it is available (projects `wegolite` and `oolite`). Prefer `rg` over `grep`.
- If you create scratch files, put them only under `/tmp/gsd-review-23.1-code/<your-name>/` and delete that folder before you finish.

## Rules
- Read-only: do not modify any tracked file, and do not commit.
- Tests and builds run in Docker only. Running tests is not required. If you run one, use `docker compose run --rm test npx vitest run <file>`.

## Output format
Write your final message in English, in Markdown:
- "## Method" (3-6 lines: what you read, what you checked against Oolite).
- "## Findings". Each finding is **HIGH|MEDIUM|LOW — title**, with:
  - evidence: Wegolite file:line at 8f9bf49d, plus the Oolite file:line where relevant;
  - a concrete failure scenario (the inputs or state, and the wrong outcome);
  - a concrete fix.
  - Severity: HIGH is a wrong outcome in ordinary play, a crash, a determinism or save break, or an undocumented fidelity divergence a player would notice. MEDIUM is a likely bug in a rarer path, or a test gap hiding a plausible bug. LOW is a minor robustness issue.
  - At most 10 findings, the most severe first. Verify each against the code before you report it; a false positive costs more than a missed LOW.
- "## Questions" (optional, at most 3).
- "## Verdict": BLOCKING (any HIGH) or NON-BLOCKING, with a one-line count.
- The last line exactly: "FINDINGS: <n>".
