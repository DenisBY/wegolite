---
phase: quick-261209-ode
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - tests/measure/soak.measure.ts
  - .planning/PROJECT.md
  - docs/PERFORMANCE.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md
autonomous: true
requirements: [quick-261209-ode]

estimate:
  tokens: 70000
  raw_tokens: 70000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "The frozen soak header sanctions the launch-wake rule as its third sanctioned edit, in a header-only commit (every changed line is a comment line of the header block; no constant, threshold, floor, budget, detector, destruction class or other pass rule changes) whose message records the 3:0 consensus (deepseek-v4.1-flash, nemotron-3-ultra#high, step-5-preview#high, 2026-12-09) and the ship-287 evidence"
    - "The code commit that follows changes no line of the header block and no line of the frozen-constants block"
    - "After a step, a live AI ship whose launch end is set and later than the tick, with wakeTick 0 and nextThinkTick MAX_AI_TICK, is not reported asleep"
    - "The same ship on the step its launch end is reached is judged by the ordinary rule: with the start think's wake (197205 at tick 197191) it passes; with no wake, or with its launch end reached but not cleared, it is reported asleep; a launch end ahead never excuses a stale think"
    - "Every ship the launch-wake exemption covers is recorded uncapped (spec key, launch tick, launch end, first and last exempted tick, tick count) and printed as a SOAK-LAUNCH reading; a ship still in its pause when the run ends is reported, not judged"
    - "The landing-wake exemption and every other check behave exactly as before"
    - "PROJECT.md Key Decisions has the row Soak wake check and station launches (quick task 261209-ode) with the vote and the evidence"
    - "One remote run of the Arazaes reading (g0-s92, epoch 5, reading run 1) at the code commit is recorded with its wake-check result and its exemption reading; any other failing check is reported, not fixed"
  artifacts:
    - path: "tests/measure/soak.measure.ts"
      provides: "the sanctioned launch-wake header text, wakeVerdict, LaunchRecord, the SOAK-LAUNCH reading and the unit cases of the check"
      contains: "launch-wake rule"
    - path: ".planning/PROJECT.md"
      provides: "Key Decisions row for the launch-wake rule"
      contains: "Soak wake check and station launches (quick task 261209-ode)"
    - path: "docs/PERFORMANCE.md"
      provides: "the Arazaes rerun result appended to the Phase 25 soak section"
      contains: "261209-ode"
  key_links:
    - from: "tests/measure/soak.measure.ts"
      to: "src/sim/ai/priority/state.ts"
      via: "the monitor's per-step check reads launchEndTick(ai) into wakeVerdict"
      pattern: "launchEndTick\\(ai\\)"
    - from: "tests/measure/soak.measure.ts"
      to: "src/sim/world/departure.ts"
      via: "the header rule names pausedAi (the cancelled wake) and endLaunches (the launch end that clears it and runs the start think)"
      pattern: "pausedAi"
    - from: ".planning/PROJECT.md"
      to: "tests/measure/soak.measure.ts"
      via: "the header quotes the Key Decisions row name"
      pattern: "Soak wake check and station launches \\(quick task 261209-ode\\)"
---

<objective>
Give the populated soak's pending-wake check a second sanctioned exemption, for a ship the main station
launched while it is in its launch pause, exactly as the locked test-decision consensus decided
(3:0 for option A, deepseek-v4.1-flash, nemotron-3-ultra#high, step-5-preview#high; 2026-12-09; votes in
`.planning/phases/25-police-legal-status-bounty-and-rating/.review-diagnostics/20261209-wake-consensus/`,
untracked, read-only). It follows the landing-wake precedent of quick task 261206-ft3: a header-only commit
that sanctions the rule (as `2b8f5956`), then a separate code commit that implements it (as `e66e87e7`),
then the PROJECT.md row, then one evidence run.

Why: plan 25-15's Arazaes reading (`g0-s92`, epoch 5) failed the wake check on defence Viper 287, launched
at tick 196815, which held `wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK` with `launchEndTick` 197191 for
376 ticks; the start think at 197191 set a wake for 197205. Oolite runs no AI for a launching ship
(`ShipEntity.m:2347-2350` withholds `aiStarted` while `STATUS_LAUNCHING`; the launching branch `:2355-2389`
returns before the `aiScriptWakeTime` check `:2479-2482`; the launch end `:2356-2363` sets in-flight status,
fires `aiStarted`, then `shipLaunchedFromStation`; `DockEntity.m:844-849` sets the status and the delay).
Wegolite matches with `pausedAi` and `endLaunches` (`src/sim/world/departure.ts`). All these lines were
checked by the planner at Oolite pin 7437f22 and at HEAD `ce46ac7e`.

Planner facts the tasks rely on (measured at HEAD `ce46ac7e`):
- The soak's `tick` is `twin.state.tick` after the step, and `stepWorld` runs with that same tick
  (`src/sim/flight/step.ts:556` increments it before the world step reads `player.tick`). So on the step
  whose tick equals the launch end, `endLaunches` (`departure.ts:809-829`, `hooks.tick < end` skips) has
  already cleared the launch end and run the start think when the monitor looks. A launch end still set
  and not ahead of the tick means `endLaunches` failed to clear it.
- A launched ship's `entity.spawnTick` is its launch tick (`launchFromStation` passes its `tick` to
  `spawnEntity`, `world.ts:1056`).
- A ship with no docking instruction has no stage, so a no-fight station kill of a ship in its pause is
  class 4 outside the D-28 shape (`soak.measure.ts:995-1001`).
- An unstarted priority AI applies engine effects but runs no response (`priorityOnEvent`,
  `src/sim/ai/priority/engine.ts:423-445`: `params.hs` is unset before the start).
- The 25-15 executor ran the Arazaes variant as a throwaway copy on the remote, with only the reading case
  (`25-15-PLAN.md:201`: a `sh -lc` command writes a variant of the measure file with another system
  constant next to it and runs `-t`). The measure config includes `tests/measure/**/*.measure.ts`.

Output: the two soak commits, the PROJECT.md row, one remote Arazaes reading recorded in docs/PERFORMANCE.md,
the 25-15 SUMMARY note and this task's SUMMARY.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@AGENTS.md
@.planning/quick/261206-ft3-fix-landing-nose-down-quirk/261206-ft3-SUMMARY.md

Reviewer and subagent brief (binding for the executor):
- Tests and builds run in Docker only. Host Node/npm/Playwright are not authoritative, and a green host run
  is not evidence.
- Commands: `docker compose run --rm test npx vitest run <file>` (targeted), `docker compose run --rm typecheck`,
  `docker compose run --rm lint`. Never run lint in parallel with tests. The soak and its variants run ONLY
  on the remote via `~/.claude/scripts/wegolite-remote-run.sh run --rm test ...`, which syncs the COMMITTED
  HEAD, so commit before the remote run. Redirect remote output to `/tmp/261209-ode/` and read the
  wrapper's final `exit=N elapsed=... snapshot=SHA` line and the tail.
- Scratch lives under `/tmp/261209-ode/`; never add scratch files to the repository and never copy the
  repository into /tmp.
- Never use `pkill -f` or self-matching pgrep wait loops. The remote run goes through the Bash tool's
  `run_in_background` and you wait for the exit notification.
- Stage specific files only. Never stage `.planning/config.json`, `.planning/state.json` or anything under a
  `.review-diagnostics/` folder. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  Files are English only. No CHANGELOG entry (test and docs only, AGENTS.md).
- Codebase-memory MCP (project `wegolite`): when available use it before grepping; its index (2026-12-08)
  predates Phase 25 line shifts in `src/sim/world/departure.ts`, so confirm every line in the source.
  Prefer `rg` over `grep` on the host.
- Oolite reference: `/home/opencode/git/oolite` (pin 7437f22), read with
  `git -C /home/opencode/git/oolite show 7437f22:<path>`; never fetch Oolite over the network. When the MCP
  is available the checkout is project `oolite`.
- Forced skills, read with the Read tool before writing code: `.claude/skills/typescript-best-practices/SKILL.md`,
  `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`,
  `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`
  (no render work here, so no three.js skill applies).
- Gate choice: the change is a measurement file outside every gate plus docs, so targeted measure-config
  tests, `lint` and `typecheck` locally, and one remote Arazaes reading; no `verify`, no full suite, no
  20-seed acceptance (nothing under `src/` changes).
- The soak header is FROZEN. Only the text given in Task 1 step 2 enters it. No threshold, detector,
  constant, floor, budget, run mode or destruction class changes anywhere in the file.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Sanction the launch-wake rule (header-only commit), then implement it with unit cases of the check (code commit)</name>
  <files>tests/measure/soak.measure.ts</files>
  <read_first>
    - tests/measure/soak.measure.ts lines 1-130 (the frozen header: the FROZEN HEADER paragraph at 11-23 and the pending-wake bullet at 97-124), 222-263 (imports), 265-317 (frozen constants), 548-600 (RunReport, LandingRecord), 605-700 (SoakMonitor fields and step), 764-856 (removal accounting and the per-step check), 1056-1121 (judgeLandings, finish)
    - .planning/phases/25-police-legal-status-bounty-and-rating/.review-diagnostics/20261209-wake-consensus/out-step5.md (the text the header wording is based on) and brief.md
    - src/sim/world/departure.ts lines 809-840 (endLaunches, isLaunching) and 1118-1212 (pausedAi, launchFromStation)
    - src/sim/ai/priority/state.ts lines 728-737 (launchEndTick, setLaunchEndTick)
    - git show 2b8f5956 and git show e66e87e7 (the precedent's header-only and code commits, their message shape)
  </read_first>
  <behavior>
    - Case A (red before the launch branch): facts wakeTick 0, nextThinkTick MAX_AI_TICK, launch end 197191, not landing; at tick 196815 and at tick 197190 the verdict is launchPause
    - Case B: on the launch-end step with the start think's wake (launch end 0, wakeTick 197205, nextThinkTick MAX_AI_TICK) at tick 197191 the verdict is pending
    - Case C: on the launch-end step with no wake (launch end 0, wakeTick 0, nextThinkTick MAX_AI_TICK) at tick 197191 the verdict is asleep; with the launch end reached but not cleared (launch end 197191, wakeTick 0, nextThinkTick MAX_AI_TICK) at tick 197191 the verdict is asleep
    - Case D: a launch end ahead does not excuse a stale think (launch end 197191, wakeTick 0, nextThinkTick 196000) at tick 196815: asleep
    - Case E: the landing exemption is unchanged: landing, wakeTick 0, nextThinkTick MAX_AI_TICK, launch end 0 gives landing; the same facts not landing give asleep
    - Case F: the wake half is required: a ship with a pending wake keeps pending even while its launch end is ahead (launch end 197191, wakeTick 197000, nextThinkTick MAX_AI_TICK at tick 196815 gives pending), and a landing ship whose launch end is also ahead gives landing (the landing branch is tested first, as today)
  </behavior>
  <action>
Read the five forced skills (context block) with the Read tool, then load the on-demand `vitest` skill through the Skill tool before writing the Vitest cases. `mkdir -p /tmp/261209-ode`.

HEADER-ONLY COMMIT (the third sanctioned header edit, per the locked decision; same discipline as 2b8f5956):
1. Touch only the header block (lines 1-220). Wrap every new sentence into ` * ` comment lines no wider than the existing ones (about 80 columns); never split a word or a backticked name.
2. Three edits, nothing else:
   a. FROZEN HEADER paragraph: change the word Two to Three in the sentence that says how many header edits are sanctioned. After its last sentence (the landing-wake rule's, ending "and judges that ship at the end of the run instead.") append: The launch-wake rule's (quick task 261209-ode, test-decision consensus 3:0, 2026-12-09; PROJECT.md Key Decisions "Soak wake check and station launches (quick task 261209-ode)"): the pending-wake check below exempts a ship the main station launched while it is still in its launch pause, as Oolite runs no AI for a launching ship, and judges it by the ordinary rule from its launch end on.
   b. Pending-wake bullet: the sentence that introduces the landing exemption as the only one becomes "The first exemption (the sanctioned landing-wake edit above): a landing ship, ..." (only its opening words change).
   c. Same bullet: its last sentence, "Read the landing record before calling such a report a defect;", ends with a full stop instead of the semicolon and is followed by this text, which ends the bullet with a semicolon: The second exemption (the sanctioned launch-wake edit above): a ship the main station launched that is still in its launch pause, its AI's launch end (`launchEndTick`, src/sim/ai/priority/state.ts; the port of Oolite's `STATUS_LAUNCHING` and `launch_delay`, DockEntity.m:844-849) set and later than the step's tick, and its wake cancelled (`wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK`, as `pausedAi` in src/sim/world/departure.ts leaves it), is not asleep while it stays so, because Oolite runs no AI for a launching ship: it withholds `aiStarted` while the ship launches (ShipEntity.m:2347-2350), and the launching branch of the update returns (:2355-2389) before the `aiScriptWakeTime` check (:2479-2482). Every exempted ship is recorded, uncapped, with its spec key, its launch tick (`spawnTick`), its launch end, its first and last exempted tick and its tick count, and reported as a reading. The exemption ends with the pause: on the step its launch end is reached, `endLaunches` (src/sim/world/departure.ts) clears the launch end, runs the start think and posts `shipLaunchedFromStation`, as Oolite's launch end sets the ship in flight, fires `aiStarted`, then `shipLaunchedFromStation` (ShipEntity.m:2356-2363); on that step the ship must hold a pending wake in `tick..MAX_AI_TICK`, else it is an ordinary violation, and so is a ship whose launch end is reached but not cleared. A ship that leaves the world in its pause is judged by the removal accounting and the destruction classes as usual. No independent numeric bound applies: the launch end the launch recorded is the bound (376 ticks for the defence Viper 287 in the Arazaes reading, `g0-s92` at epoch 5, docs/PERFORMANCE.md). Known blind spots, so a later report is not misread: a ship launched in the last few hundred ticks of a run is still in its pause at the end, its launch end beyond the last step, and is reported, not judged; the listener run's early `playerDestroyed` excuses a ship still in its pause, as it excuses a lander; a ship in its pause answers no AI event, as in Oolite (no handler set before its start, `priorityOnEvent` in src/sim/ai/priority/engine.ts), so an attack on it draws no answer until its launch end; and a no-fight station kill of a ship in its pause is a class-4 kill outside 23.1-03's shape (it holds no docking stage) and goes to its own diagnosis. Read the launch record before calling such a report a defect;
3. Run the header gates in verify (the header-only diff gate runs after the commit). Commit only this file: subject `test(261209-ode): soak header: sanction the launch-wake rule (header only)`. Body, in the shape of 2b8f5956: third sanctioned edit under the same discipline as the bias and landing-wake rules, comment only, no constant, threshold, floor, budget, detector, destruction class or other pass rule changes; the vote (3:0 option A, the three models with variants as in the frontmatter truth, 2026-12-09, the votes' folder path); the rule in a few lines; Evidence: the 25-15 Arazaes measurement at a3cfb840 (ship 287, launched 196815, launch end 197191, 376 ticks, start think at 197191 set a wake for 197205, the check flagged it and the run failed; docs/PERFORMANCE.md "Phase 25 populated soak with the law", 25-15-SUMMARY.md), the Oolite lines (ShipEntity.m:2347-2350, :2355-2389, :2479-2482, :2356-2363; DockEntity.m:844-849, pin 7437f22), the port (`pausedAi`, `endLaunches`), and why option B was rejected by the votes (the think loop in src/sim/world/step.ts runs before `stepDepartures`, so a wake at the launch end would add a reconsider Oolite never runs and post `shipLaunchedFromStation` after it; tests/sim/world/launch.test.ts asserts the current order).

CODE COMMIT (implements exactly the rule above; the header block and the frozen-constants block stay byte-identical):
4. Import `launchEndTick` alongside `defenseTargets` and `dockInstruction` from `../../src/sim/ai/priority/state.js`.
5. Next to `LandingRecord`, add a module-level pure check: interface `WakeFacts` (readonly `wakeTick`, `nextThinkTick`, `launchEnd` = the AI's `launchEndTick`, 0 for none, and `landing`: in `LAND_ON_PLANET` or in `AVOID_COLLISION` saved from it), the string-literal union `WakeVerdict` = pending, landing, launchPause, asleep, and `function wakeVerdict(facts: WakeFacts, tick: number): WakeVerdict`. Cancelled means `wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK`. Order: cancelled and landing gives landing (today's rule, unchanged); cancelled and a launch end not 0 and greater than `tick` gives launchPause; otherwise today's pending computation (`wakeTick` above 0 takes the minimum with `nextThinkTick`, else `nextThinkTick`) gives pending when it lies in `tick..MAX_AI_TICK` exclusive of `MAX_AI_TICK`, else asleep. Doc comments point at the header's pending-wake bullet.
6. RED: in `observe`, replace the inline landing test and pending computation with a call to `wakeVerdict` (the landing predicate expression stays as it is today; `launchEnd` from `launchEndTick(ai)`), keeping the landing record code and the asleep violation exactly as today; at this step `wakeVerdict` has no launchPause branch yet. Add a second top-level `describe` directly after the soak's `describe` block, named "the pending-wake check (header): its two exemptions", with cases A-F from the behavior block, project test style (`should ...` names, Arrange/Act/Assert comments as in tests/sim/npc/land.test.ts), plain `WakeFacts` objects built from the measured Arazaes ticks, expected verdicts taken from the header rule, never from a run. No case name may contain the words reading run. Run `docker compose run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "pending-wake check" > /tmp/261209-ode/red.log 2>&1; echo "exit=$?" >> /tmp/261209-ode/red.log`. It MUST exit 1 with only Case A failing (expected launchPause, received asleep) and B-F passing, and with the three soak runs skipped. If Case A passes or any other case fails, stop and report.
7. GREEN: add the launchPause branch to `wakeVerdict`. In `SoakMonitor` add `private readonly launches = new Map<EntityId, LaunchRecord>()` and a module-private (not exported) interface `LaunchRecord` (doc: a ship the launch-wake exemption covered) with readonly `id`, `specKey`, `launchTick` (`entity.spawnTick`), `launchEnd` (the AI's launch end when first exempted), `first`; mutable `last`, `ticks`, and `outcome`, a discriminated union: released (readonly `tick`, `wakeTick`, `nextThinkTick` of the step the ordinary rule took it back), left (readonly `tick` of its `entityRemoved` while still in its pause), or null while in its pause. In `observe`: on launchPause create or update the record (first, last, ticks, as the landing record does); on any other verdict of a ship whose record has outcome null, set outcome released with this step's tick and the AI's two wake fields (the ordinary verdict of that same step still decides asleep or pending); in the removal loop, before `forget`, set outcome left for a record whose outcome is null (the removal accounting itself is unchanged). Never delete a launch record (uncapped reading). When the AI's launch end is not 0, append ` launch end N` to the asleep violation line so a launch-related entry is readable. No end-of-run judgement for launches: the launch end is the bound, so a record still null at the end is reported, not judged (this also covers the listener's early `playerDestroyed`).
8. `RunReport` gains `readonly launches: readonly LaunchRecord[]` (doc: every ship the launch-wake exemption covered, uncapped, a reading); `finish()` fills it and prints, after the SOAK-LANDING line, `SOAK-LAUNCH <label>: <n> exempted, ` then per record `<id> (<specKey>) launched <launchTick> end <launchEnd> exempt <first>-<last> <ticks> ticks ` followed by `released <tick> wake <wakeTick> next <nextThinkTick>`, `left the world at <tick>`, or `still in its launch pause at the end (reported, not judged)`, records joined with `; ` as SOAK-LANDING does. `assertRun` does not change.
9. Rerun the step-6 command with every `red.log` replaced by `green.log`, including its trailing `echo "exit=$?" >> /tmp/261209-ode/green.log` (exit 0, cases A-F pass, soak runs skipped). Format with `docker compose run --rm lint npx prettier --write tests/measure/soak.measure.ts`, then run lint and typecheck (sequentially) and the frozen-block gates. Commit only this file: subject `test(261209-ode): soak: exempt the launch pause, judge the ship from its launch end`; body in the shape of e66e87e7: the implementation bullets (wakeVerdict, the uncapped LaunchRecord map and its outcomes, the report field and SOAK-LAUNCH line, no end judgement), and the red and green evidence (the failing Case A assertion line from red.log, the pass counts from green.log).
  </action>
  <verify>
    <automated>J() { sed -n '1,/^ \*\/$/p' tests/measure/soak.measure.ts | sed -E 's/^ \*( |$)//' | tr '\n' ' ' | tr -s ' '; }; for p in "Three header edits are sanctioned" "The launch-wake rule's (quick task 261209-ode" "Soak wake check and station launches (quick task 261209-ode)" "The first exemption (the sanctioned landing-wake edit above)" "The second exemption (the sanctioned launch-wake edit above)" "ShipEntity.m:2347-2350" "Read the launch record before calling such a report a defect" "its launch end beyond the last step" "excuses a ship still in its pause" "answers no AI event" "outside 23.1-03's shape"; do echo "$p: $(J | rg -o -F "$p" | wc -l)"; done  [HEAD=0 EXPECT==1] (per phrase, the last four are the blind spots; run after step 2)</automated>
    <automated>J() { sed -n '1,/^ \*\/$/p' tests/measure/soak.measure.ts | sed -E 's/^ \*( |$)//' | tr '\n' ' ' | tr -s ' '; }; for p in "Two header edits are sanctioned" "The one exemption (the sanctioned"; do echo "$p: $(J | rg -o -F "$p" | wc -l)"; done  [HEAD=1 EXPECT==0] (the replaced wording is gone; run after step 2)</automated>
    <automated>C=HEAD; e=$(git show $C:tests/measure/soak.measure.ts | rg -n '^ \*/$' -m1 | cut -d: -f1); git show --format= -U0 $C -- tests/measure/soak.measure.ts | rg -o '^@@ -[0-9,]+ \+([0-9]+)' -r '$1' | awk -v e="$e" '$1>e{n++} END{print n+0}'  [EXPECT==0] (run right after the header commit, step 3: every hunk of the header commit lies inside the header block)</automated>
    <automated>C=HEAD~1; e=$(git show $C:tests/measure/soak.measure.ts | rg -n '^ \*/$' -m1 | cut -d: -f1); git show --format= -U0 $C -- tests/measure/soak.measure.ts | rg -o '^@@ -[0-9,]+ \+([0-9]+)' -r '$1' | awk -v e="$e" '$1>e{n++} END{print n+0}'  [EXPECT==0] (the same check after the code commit, HEAD~1 = the header commit)</automated>
    <automated>d=$(git show --format= -U0 HEAD~1 -- tests/measure/soak.measure.ts) || exit 1; printf '%s\n' "$d" | rg '^[+-]' | rg -v '^(\+\+\+|---) ' | rg -v '^[+-] \*' | wc -l  [HEAD=absent EXPECT==0] (run after the code commit, HEAD~1 = the header commit: no non-comment changed line)</automated>
    <automated>git show --stat --format= HEAD~1  (run after the code commit; EXPECT: lists only tests/measure/soak.measure.ts)</automated>
    <automated>git show HEAD~1:tests/measure/soak.measure.ts > /tmp/261209-ode/at-header.ts && git show HEAD:tests/measure/soak.measure.ts > /tmp/261209-ode/at-code.ts && diff <(sed -n '1,/^ \*\/$/p' /tmp/261209-ode/at-header.ts) <(sed -n '1,/^ \*\/$/p' /tmp/261209-ode/at-code.ts) && diff <(awk '/^\/\/ The frozen constants/,/^\/\/ The wrappers/' /tmp/261209-ode/at-header.ts) <(awk '/^\/\/ The frozen constants/,/^\/\/ The wrappers/' /tmp/261209-ode/at-code.ts) && echo frozen-unchanged  (run after the code commit; EXPECT: frozen-unchanged)</automated>
    <automated>docker compose run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "pending-wake check"  [EXPECT: exit 0, the six-case describe passes, 3 soak runs skipped]</automated>
    <automated>docker compose run --rm lint && docker compose run --rm typecheck</automated>
    <automated>rg -c 'function wakeVerdict' tests/measure/soak.measure.ts [HEAD=0 EXPECT==1]; rg -c 'interface LaunchRecord' tests/measure/soak.measure.ts [HEAD=0 EXPECT==1]; rg -c 'launchEndTick\(ai\)' tests/measure/soak.measure.ts [HEAD=0 EXPECT>=1]; rg -c 'SOAK-LAUNCH' tests/measure/soak.measure.ts [HEAD=0 EXPECT>=1]</automated>
    <automated>rg -n '^exit=' /tmp/261209-ode/red.log /tmp/261209-ode/green.log  [EXPECT: red exit=1 (Case A only), green exit=0]</automated>
  </verify>
  <done>Two commits on main, in order: the header-only commit (only header comment lines changed, the seven header phrases present once each, evidence in its message) and the code commit (header and frozen constants byte-identical to the header commit; wakeVerdict, LaunchRecord, the SOAK-LAUNCH reading). red.log shows only Case A failing before the launch branch; green.log, lint and typecheck pass.</done>
</task>

<task type="auto">
  <name>Task 2: PROJECT.md Key Decisions row for the launch-wake rule</name>
  <files>.planning/PROJECT.md</files>
  <read_first>
    - .planning/PROJECT.md line 422 (the row "Soak wake check and landing ships (quick task 261206-ft3)", the form to follow) and lines 436-441 (the last table rows before the blank line and "## Evolution")
  </read_first>
  <action>
Append one row at the end of the Key Decisions table (directly after its last row, before the blank line that precedes `## Evolution`), one line, three cells, no pipe character inside any cell, in the form of the 261206-ft3 row:
- Decision cell: Soak wake check and station launches (quick task 261209-ode)
- Rationale cell: Test-decision consensus 3:0 for option A (deepseek-v4.1-flash, nemotron-3-ultra#high, step-5-preview#high; 2026-12-09), after plan 25-15's Arazaes reading (`g0-s92`, epoch 5) failed the populated soak's pending-wake check on defence Viper 287, which the main station launched at tick 196815 and which held the launch pause (`wakeTick` 0, `nextThinkTick` `MAX_AI_TICK`, launch end 197191) for 376 ticks before its start think set a wake for 197205. Then the Oolite facts: `ShipEntity.m:2347-2350` withholds `aiStarted` while the ship is `STATUS_LAUNCHING`, the launching branch (`:2355-2389`) returns before the `aiScriptWakeTime` check (`:2479-2482`), and the launch end (`:2356-2363`) sets in-flight status, fires `aiStarted`, then `shipLaunchedFromStation`; Wegolite matches with `pausedAi` and `endLaunches` (`src/sim/world/departure.ts`). One sentence on option B (a wake at the launch end) and why the votes rejected it (the think loop runs before `stepDepartures`, so it would add a reconsider Oolite never runs and post `shipLaunchedFromStation` after it). The rule (`tests/measure/soak.measure.ts`, the third sanctioned header edit): a ship in the launch pause (launch end set and ahead of the tick, `wakeTick` 0, `nextThinkTick` `MAX_AI_TICK`) is not asleep while it stays so; every exempted ship is recorded uncapped (spec key, launch tick, launch end, first and last exempted tick, tick count) and reported as a reading; once its launch end is reached it must hold a pending wake in `tick..MAX_AI_TICK` on that step, else it is an ordinary violation; a ship that leaves the world in its pause is judged by the removal accounting and the destruction classes as usual. No independent numeric bound: the recorded launch end is the bound. Blind spots: a launch in the last few hundred ticks of a run still paused at the end is reported, not judged; the listener run's early `playerDestroyed` excuses a ship still in its pause, as it excuses a lander. Reversible: yes
- Outcome cell: ✓ Quick task 261209-ode (2026-12-09)
`.planning/` is prettier-ignored. Commit only `.planning/PROJECT.md`: `docs(261209-ode): Key Decisions row for the soak's launch-wake rule`.
  </action>
  <verify>
    <automated>rg -c -F '| Soak wake check and station launches (quick task 261209-ode) |' .planning/PROJECT.md  [HEAD=0 EXPECT==1]</automated>
    <automated>rg -F '| Soak wake check and station launches (quick task 261209-ode) |' .planning/PROJECT.md | awk -F'|' '{print NF}'  [HEAD=absent EXPECT==5] (as the 261206-ft3 row)</automated>
    <automated>rg -F '| Soak wake check and station launches' .planning/PROJECT.md | rg -o -F -e '3:0' -e 'step-5-preview#high' -e '197191' -e 'ShipEntity.m:2347-2350' | sort -u | wc -l  [HEAD=0 EXPECT==4]</automated>
    <automated>awk '/Soak wake check and station launches/{r=NR} /^## Evolution/{e=NR} END{exit !(r>0 && r<e)}' .planning/PROJECT.md && echo row-inside-table  [EXPECT: row-inside-table]</automated>
  </verify>
  <done>The Key Decisions table ends with the one-line row "Soak wake check and station launches (quick task 261209-ode)" carrying the vote, the evidence, the rule and its blind spots; it is committed alone.</done>
</task>

<task type="auto">
  <name>Task 3: One remote Arazaes reading with the rule; record the result</name>
  <files>docs/PERFORMANCE.md, .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md</files>
  <precondition>Tasks 1 and 2 are committed (git status shows no tracked change apart from .planning/config.json and .planning/state.json), because the remote wrapper runs the committed HEAD.</precondition>
  <read_first>
    - docs/PERFORMANCE.md lines 250-266 (section "Phase 25 populated soak with the law"; the Arazaes bullet at 264)
    - .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md lines 110-116 and 154-158 (the wake-check finding and the note for later plans)
    - .planning/phases/25-police-legal-status-bounty-and-rating/25-15-PLAN.md line 201 (how the variant is run)
  </read_first>
  <action>
1. With the Write tool create `/tmp/261209-ode/arazaes.sh` holding one line: `sed -e 's/^const SYSTEM_ID = "g0-s166";$/const SYSTEM_ID = "g0-s92";/' -e 's/^const EPOCH = 2;$/const EPOCH = 5;/' tests/measure/soak.measure.ts > tests/measure/soak-arazaes.measure.ts && test "$(grep -c -e '^const SYSTEM_ID = "g0-s92";$' -e '^const EPOCH = 5;$' tests/measure/soak-arazaes.measure.ts)" = 2 && npx vitest run --config vitest.measure.config.ts tests/measure/soak-arazaes.measure.ts -t 'reading run 1'`. The variant lives only in the throwaway remote copy (the wrapper wipes it on the next sync); grep runs inside the container, where rg may be missing.
2. Run once, alone, through the Bash tool with `run_in_background: true` (about 10 minutes), then wait for the exit notification: `~/.claude/scripts/wegolite-remote-run.sh run --rm test sh -lc "$(cat /tmp/261209-ode/arazaes.sh)" > /tmp/261209-ode/remote-arazaes.log 2>&1`.
3. Read the wrapper's `exit=` line (and its snapshot, which must be the Task 2 commit), the `SOAK-SUMMARY reading 1`, `SOAK-LANDING reading 1` and `SOAK-LAUNCH reading 1` lines, the `"asleep"` array of the `SOAK-REPORT` JSON and every failed assertion. Stop conditions, report and do not work around: the asleep list names any ship (report it whole; if it is a launched ship, quote its SOAK-LAUNCH record); the SOAK-LAUNCH line reports 0 exempted (the Arazaes reading launched ships before, `docs/PERFORMANCE.md`, so 0 means the exemption did not fire or the course changed; report it as a possible implementation or course failure, say in the docs and SUMMARY that the exemption was not exercised, never that the check passed, and do not search other worlds); the run did not start (the variant guard failed). A failure of any other check (for example `d28OutsideShape`, class 5, the destruction floor) is reported with its numbers, never fixed and never re-run with changes.
4. `docs/PERFORMANCE.md`, the Arazaes bullet of "Phase 25 populated soak with the law": keep every word; append one or two sentences: since quick task 261209-ode the soak's wake check exempts a ship in its launch pause and judges it by the ordinary rule from its launch end on (the third sanctioned header edit, consensus 3:0, PROJECT.md Key Decisions "Soak wake check and station launches (quick task 261209-ode)"); the rerun of this reading on 2026-12-09 at <snapshot> had <the wake-check result>, with <n> ships exempted for <shortest>-<longest> ticks, <how each pause ended, for example all released with a pending wake>, and <exit result, naming any other failing check>. Prettier-checked file: plain prose on the same bullet line, no reflow.
5. `.planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md`: keep every original line; directly after the note-for-later-plans bullet about the wake check needing a launch exemption, add one bullet: Update 2026-12-09 (quick task 261209-ode): done as a sanctioned soak header exemption (consensus 3:0, option A); the Arazaes reading rerun at <snapshot> had <the wake-check result>.
6. `docker compose run --rm lint`, then commit the two files: `docs(261209-ode): record the Arazaes soak rerun with the launch-wake rule`. In this task's SUMMARY quote the wrapper's exit line, the three SOAK lines of reading 1, the asleep array, the full SOAK-LAUNCH record list (ship 287's record is expected to read launched 196815 end 197191 exempt 196815-197190 376 ticks released 197191 wake 197205 if HEAD still flies the 25-15 course; record whatever it is), and any other failing check with its numbers.
  </action>
  <verify>
    <automated>rg -n '^exit=' /tmp/261209-ode/remote-arazaes.log  [EXPECT: one wrapper line; exit=0, or exit=1 only through a non-wake check that is reported]</automated>
    <automated>rg -o '"asleep":\[[^]]*\]' /tmp/261209-ode/remote-arazaes.log  [EXPECT: "asleep":[]]</automated>
    <automated>rg -c 'SOAK-LAUNCH reading 1: ' /tmp/261209-ode/remote-arazaes.log  [EXPECT>=1, and its exempted count above 0]</automated>
    <automated>rg -c '261209-ode' docs/PERFORMANCE.md [HEAD=0 EXPECT>=1]; rg -c '261209-ode' .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md [HEAD=0 EXPECT>=1]</automated>
    <automated>docker compose run --rm lint</automated>
  </verify>
  <done>One remote Arazaes reading ran at the Task 2 commit; its wake check result, the SOAK-LAUNCH reading and any other failing check are recorded in docs/PERFORMANCE.md, the 25-15 SUMMARY note and this task's SUMMARY; lint passes and the two docs are committed.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| none external | A measurement file outside every gate and documentation; no input, network, storage or package boundary is crossed, and nothing under `src/` changes. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-261209-ode-01 | Repudiation | frozen soak header | medium | mitigate | Header-only commit first with the vote and the evidence in its message; the code commit is gated byte-identical on the header block and the frozen constants (Task 1 verify); PROJECT.md row records the decision (Task 2). |
| T-261209-ode-02 | Tampering | the pending-wake check | medium | mitigate | The exemption needs all three of a launch end ahead of the tick, `wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK`; Cases C and D prove a reached or uncleared launch end and a stale think are still reported asleep, so the check cannot hide a sleeping AI. |
| T-261209-ode-03 | Information disclosure | SOAK-LAUNCH reading | low | accept | The reading prints simulation ids and ticks only, to the local and remote test logs. |
| T-261209-ode-SC | Tampering | npm/pip/cargo installs | low | accept | No package is installed or changed by this plan. |
</threat_model>

<verification>
- Local: `docker compose run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "pending-wake check"` passes (cases A-F); red.log shows only Case A failing before the launch branch.
- `docker compose run --rm lint` and `docker compose run --rm typecheck` are clean.
- The header commit changes only header comment lines; the code commit leaves the header block and the frozen constants byte-identical.
- Remote: one Arazaes reading (`g0-s92`, epoch 5, reading run 1) at the Task 2 commit, its asleep list empty and its SOAK-LAUNCH reading non-empty, or the stop condition reported.
</verification>

<success_criteria>
- The launch-wake rule is the soak header's third sanctioned edit, implemented exactly as the 3:0 consensus decided, with the landing exemption and every other check unchanged.
- A ship in its launch pause is exempt and recorded; from its launch end it is judged by the ordinary rule.
- PROJECT.md records the decision; the Arazaes rerun's result is recorded in docs/PERFORMANCE.md, the 25-15 SUMMARY and this task's SUMMARY.
</success_criteria>

<output>
Create `.planning/quick/261209-ode-soak-exempt-a-station-launched-ship-in-i/261209-ode-SUMMARY.md` when done
</output>
