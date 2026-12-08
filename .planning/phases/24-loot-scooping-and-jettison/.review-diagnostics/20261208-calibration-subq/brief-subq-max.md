# Phase 24 cross-AI CODE review (subq-max)

You are an independent code reviewer.

**Primary slice (the critical simulation and save code: cargo conservation, determinism, snapshots):** `src/sim/combat/ src/sim/world/ src/persistence/ src/sim/sim.ts src/sim/rng.ts src/sim/economy/`. Review every changed file in it.

**Secondary slice (AI, NPC and session code):** `src/sim/ai/ src/sim/npc/ src/app/ src/input/`. Review it after the primary slice, if you have budget left, focusing on how it interacts with your primary slice.

**Independence (mandatory).** Judge from the source code at f0cfb197 only. The working tree and later commits hold other reviewers' results and fixes: do not open `24-REVIEW.md`, `24-REVIEW-FIX.md` or anything under `.review-diagnostics/`, do not read commits after f0cfb197, and do not read working-tree files under `src/` or `tests/`; use `git show f0cfb197:<path>` as described below.

**Where the report goes.** Print the whole report as your final message. Do not write it to a file. Judge all four points P1 to P4.

## Context
Phase 24 ("Loot, scooping and jettison") of Wegolite. Wegolite is a faithful browser reimplementation of Oolite in TypeScript, with a pure, fixed-timestep, deterministic simulation under `src/sim/`. Over the phase:
- saves moved to schema v6 (legal status, kills, the held pods; `MAX_SAVE_CHARS` raised to 73,728);
- the player's hold in flight became an ordered list of pods (`combat.hold`), merged into the manifest at docking;
- Fuel Scoops at F3, and player scooping (`src/sim/combat/scoop.ts`, `towPod` in `src/sim/world/step.ts`);
- jettison with a confirmation on Shift+D, and rotation on Shift+R (`src/sim/world/eject.ts`, `src/sim/combat/jettison.ts`, `src/app/jettison-guard.ts`);
- the F5 status screen in flight (`src/ui/flight-status.ts`, `src/ui/status-panel.ts`);
- NPC holds, dumps, scooping, pod collection and salvage, and paying pirates off (`src/sim/world/npc-hold.ts`, `src/sim/world/npc-dump.ts`, `src/sim/npc/behaviours/collect.ts`, `src/sim/ai/priority/`);
- debris blocks a witchspace jump;
- pods and metal plates show on the scanner.

Phase base commit: a7808c15. Review commit: f0cfb197.

Diff for your slice:

    git -C /home/opencode/git/wegolite diff a7808c15 f0cfb197 -- <paths of your slice>

Read whole files at f0cfb197 when the diff hunk is not enough.

Locked decisions and records:
- `.planning/phases/24-loot-scooping-and-jettison/24-CONTEXT.md`
- `.planning/PROJECT.md` (Key Decisions)
- `FIDELITY.md`, which lists every deliberate divergence from Oolite. A behaviour recorded there is NOT a finding unless the record itself is wrong.

## What to look for
This is a CODE review, not a plan review. Look for real defects:
1. **Correctness bugs.** Wrong logic, off-by-one, a wrong sign or unit, wrong state after removal or death (a dangling entity id), cargo lost or duplicated (scoop, jettison, dock, jump, save and reload, death), missing reset or cleanup, a wrong branch order compared with the Oolite source.
2. **Undocumented fidelity divergences.** Code that behaves differently from Oolite at pin 7437f22 with no FIDELITY.md row. Cite both sides: the Wegolite file:line and the Oolite file:line.
3. **Determinism breaks.** Iteration order that differs between runs or a save and reload; Math.random; Date; results that differ by cadence; state read after a reload but not saved (a save/load round-trip must give the same world); random draws in a different order or number.
4. **Robustness.** Unbounded growth, a crash on a missing entity, a decode accepting invalid data (`src/persistence/save.ts`, `sanitize.ts`, `serialize.ts`, `snapshot.ts`).
5. **Test gaps** only where a real bug could hide (name the scenario).

Do NOT report:
- style, naming or comment wording;
- things FIDELITY.md already records correctly;
- the known todo `.planning/todos/pending/2026-12-07-safe-course-non-finite-on-denormal-destination.md`;
- items that need a design decision rather than a fix (mention those under "Questions" at most).

## Points to judge
Give a short verdict on each point that your primary slice touches, under "## Points", with evidence. Check the sources yourself; no answer is presumed.
- **P1.** E-356: the later pods of an NPC's dump are timed by the game clock, where Oolite uses a real-time timer (`src/Core/Scripting/OOJSShip.m`, around 2186). Is the record accurate, and is the divergence clearly better?
- **P2.** E-136: how an NPC with a full hold treats a pod it touches, and the cap of 200 pods on NPC scooping. Does the record match both the code and Oolite, including for the largest holds?
- **P3.** `MAX_SAVE_CHARS` = 73,728: can a legal game state produce a save that is longer, and what happens to the player then?
- **P4.** A pod that the player jettisons just outside the station's port was gone from the scanner soon afterwards in a browser test. What happens to such a pod in the code, and is that what Oolite does? The rows E-218 and E-221 may be relevant.

## How to read files (disk rule, mandatory)
- Never clone or copy the whole repository: `/tmp` is a small shared tmpfs.
- Read with `git -C /home/opencode/git/wegolite show f0cfb197:<path>`. Search with `git -C /home/opencode/git/wegolite grep -n <pattern> f0cfb197 -- <paths>`.
- Oolite reference: `git -C /home/opencode/git/oolite show 7437f22:<path>`. Key files:
  - `src/Core/Entities/ShipEntity.m`, `src/Core/Entities/PlayerEntity.m`, `src/Core/Entities/PlayerEntityControls.m`
  - `src/Core/Universe.m`, `src/Core/HeadUpDisplay.m`, `src/Core/Scripting/OOJSShip.m`
  - `Resources/Scripts/oolite-priorityai.js`, `Resources/AIs/oolite-pirate*.js`, `Resources/AIs/oolite-trader*.js`
- Never fetch from the network.
- Use the codebase-memory MCP if it is available (projects `wegolite` and `oolite`). Prefer `rg` over `grep`.
- If you create scratch files, put them only under `/tmp/gsd-review-24-code/<your-name>/` and delete that folder before you finish.

## Rules
- Read-only: do not modify any tracked file, and do not commit.
- Tests and builds run in Docker only. Running tests is not required. If you run one, use `docker compose run --rm test npx vitest run <file>`.

## Output format
Write your final message in English, in Markdown:
- "## Method" (3-6 lines: what you read, what you checked against Oolite).
- "## Findings". Each finding is **HIGH|MEDIUM|LOW — title**, with:
  - evidence: Wegolite file:line at f0cfb197, plus the Oolite file:line where relevant;
  - a concrete failure scenario (the inputs or state, and the wrong outcome);
  - a concrete fix.
  - Severity: HIGH is a wrong outcome in ordinary play, a crash, a determinism or save break, or an undocumented fidelity divergence a player would notice. MEDIUM is a likely bug in a rarer path, or a test gap hiding a plausible bug. LOW is a minor robustness issue.
  - At most 10 findings, the most severe first. Verify each against the code before you report it; a false positive costs more than a missed LOW.
- "## Points" (the verdicts asked for above).
- "## Questions" (optional, at most 3).
- "## Verdict": BLOCKING (any HIGH) or NON-BLOCKING, with a one-line count.
- The last line exactly: "FINDINGS: <n>".
