---
phase: 35
reviewers: [claude-opus, claude-fable, codex, opencode-deepseek]
reviewed_at: 2026-12-24
plans_reviewed: [35-01 to 35-23]
reviewed_commit: c5fafb29
round: 3
models:
  claude-opus: "opus (alias, subagent)"
  claude-fable: "fable (alias, subagent)"
  codex: "gpt-6.3-astra (reasoning=high) in round 1, gpt-6.2-sol (reasoning=high) in round 2"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
verdicts:
  claude-opus: "NON-BLOCKING (round 3, 4)"
  claude-fable: "NON-BLOCKING (round 3, 1)"
  codex: "BLOCKING (round 2, 19); not asked in round 3 (weekly window at 95 %)"
  opencode-deepseek: "NON-BLOCKING (round 3, 5)"
---

# Phase 35 plan review

<!-- gsd:plan-revision-conflicts:begin -->
## Plan-Revision Conflicts

<!-- gsd:plan-revision-conflicts:end -->

## Round 1 (plans at `e3637a7d`)

All reviewers received the same brief (`.review-diagnostics/20261224-round1/brief.md`, untracked). SubQ is left out: its free model is no longer offered. Codex ran `gpt-6.3-astra` at `high`, because this is the first full round of a determinism-critical phase; it took 47 % of the 5-hour window and 7 % of the weekly one.

`O/` is `/home/opencode/git/oolite` at `7437f22`. "Confirmed" means that the orchestrator checked it in the source or in the recordings; "planner checks" means plausible and cited, to be confirmed before it is applied.

### Votes

| Vote | Opus | Fable | Codex | DeepSeek | Result |
|---|---|---|---|---|---|
| V1 D-04, the player's own blast on the player | agree | agree | agree | agree | confirmed |
| V2 second sprite mesh | agree | agree | agree | agree | kept |
| V3 depth test, fades, blue tolerance, loading at launch | agree | agree | agree | agree | kept |
| V4 blast poses and the order in the tick | agree | agree | agree, if collisions respect the order | agree | kept, with R1-7 |
| V5 missiles tripwire unchanged | agree | agree | agree | agree | kept |
| V6 scrape uses the two lines | agree | agree | agree | agree | kept |
| V7 launcher gone: nobody credited or marked | agree | agree | agree, if the offence path enforces it | agree | kept, with R1-6 |
| V8 21 plans, 07, 09 and 15 whole | agree | agree | object (15, 07) | agree | kept by majority, 3 to 1; 15 follows R1-1 |

### Findings to apply

| Id | Plan | Severity | By | Finding and what has to become true | Checked |
|---|---|---|---|---|---|
| R1-1 | 35-15 | HIGH | all three | The salvo scene gives at most two detonations: reach is 436 m, a missile has 5 energy, targets stand 60 m apart. The check reads only p95. Property: the D-08 measurement really has four detonation bursts on screen at the intended distance, the gate fails without them, and it also enforces the first-burst limit. Proposal: stage four real Fireball bursts through a test-build-only hook, with counts of live bursts by look; keep real flights and salvo suppression as separate tests. | confirmed |
| R1-2 | 35-15 | HIGH | all three | The break-up scene checks after 130 ticks, but the end comes 73 to about 255 ticks after the launch (first look, loss, reconsider after 0.6 to 1.1 s). Wait for the end with a bound of about 300 ticks; derive the camera from the measured end; do not blame 35-12. | confirmed |
| R1-3 | 35-15 | HIGH | Codex | A change of the total draw calls cannot tell which effect appeared. Expose test-build-only counts (loaded missile instances, live bursts by look). | planner checks |
| R1-4 | 35-02, 09, 21 | HIGH | Opus, Codex | `refreshEscorts` (`src/sim/npc/escort.ts:74-94`) rewrites the destination of every AI entity the steered ship owns, a missile included, and breaks the launch evasion. Only ships are followers; test an evading missile whose launcher is an active NPC. | confirmed |
| R1-5 | 35-05, 13 | HIGH | Opus, Codex | The ledger drops `heat` records for all but ships (`ledger.ts:475`), so a missile never dies of heat. Open it with a ledger case; the target half of the hit-heat test (`:548`) too; the full-world case overheats away from stellar contact. | confirmed |
| R1-6 | 35-10 | HIGH | Codex; Opus as LOW | Launcher gone: the responsible id is the missile's own, it is alive while reactions run, and police hear the offence. The role swap (`responses.ts:636-676`) can then mark the clean victim. Oolite's script does the same with the missile as hunter. Property: follow Oolite, state truthfully who can be marked, and test with real handlers, police and the main station, the swap included. If Oolite marks the victim there, keep it and word ROADMAP criterion 3 accordingly (no launcher is credited or marked). | code confirmed; Oolite: planner checks |
| R1-7 | 35-13 | HIGH | Codex | A missile killed by a laser or an earlier blast of the tick can still ram a body: collisions are computed before the ledger runs (`step.ts:1553-1592`) and move bodies at once. Property: a missile that is dead by an earlier step of the order (V4) takes no part in the collisions, and the shield side of a blast uses the pose before the collision. | confirmed |
| R1-8 | 35-07, 10 | HIGH | Opus, Codex | `stepWithEnds` replaces the priority module, so police and launchers do not react and the mark of 7 cannot appear. It must delegate every other think and every event to the real module, with a positive control. | confirmed |
| R1-9 | 35-07, 13 | HIGH | Codex | A missile can ask for its end and be captured by the dock in the same tick (AI drain, then `stepDepartures`, then the ledger). Fix the precedence, no end from a removed missile, a test on the trigger tick inside the slot. | order confirmed |
| R1-10 | 35-01 | HIGH | Codex | The fixture rules reject the recordings: homing frames of 0.032, 0.053 and 0.109 s against "below 0.02 s", and `0.0038240` against the canonical-string check. The `.ev` files hold no frames; read the full logs. | confirmed |
| R1-11 | 35-01 | HIGH | Codex | At 75 % energy no ship with 2 to 4 missiles can fire (`O/.../ShipEntity.m:10521-10533`: the threshold is above 5). Make 75 % a control with zero launches and choose energies at which launches happen. | confirmed |
| R1-12 | 35-01, 04 | HIGH | Codex | The replay needs, per step, which target sample belongs to it (`tool/replay2.py:65-79` picks i or i-1). Encode the convention and the first sample in the fixture, and check any compressed straight line against the samples. | planner checks |
| R1-13 | 35-03 | HIGH | Codex | Two geometry assertions contradict the approved design: the mean of the centres within 7 m, and 1.5 times the extent at 1 s, do not follow from independently scattered flakes. Test the fixed origin by flash, core, light and translated copies, and the two looks by counts, flash and direction. | planner checks |
| R1-14 | 35-08 | HIGH | Codex | The seam resolves the player's id in `src/app/`, which `tests/guards/entity-id-scope.test.ts` forbids. Resolve inside `src/sim/`; the app stays ordinal-based. | planner checks |
| R1-15 | 35-09 | HIGH | Codex; Fable as LOW | The launch cosine is read one move later than in Oolite (`aiStarted` runs before the first move, SE:2347-2353). Decide it from the pose before the first move, with a boundary test. | planner checks |
| R1-16 | 35-12 | HIGH | Codex | After an E.C.M. answer Oolite always calls `reconsiderNow` (`oolite-priorityai.js:5669-5679`), the unaffected hardened missile included. | confirmed |
| R1-17 | 35-01, 12 | HIGH | Codex | One binary verdict cannot carry five probe results, and a tree cannot tell a docked target from a destroyed one. One verdict per case; name the smallest notification a contradiction for dock or jump would need. A contradiction of D-02 is reported to the owner. | planner checks |
| R1-18 | 35-14 | HIGH | Codex | The cadence scenario cannot give a detonation, a shoot-down and a missile still flying from two launches, one refused in the variant. At least three launches; a scenario of its own for the full store; a forced evasion; every-tick restores against a recorded trace. | confirmed |
| R1-19 | 35-16, 07 | HIGH | Codex | Two content goldens already read `FAILED` in the Phase 34 check, so a new change prints the same line. Compare every golden, fixture and frozen detector also with the Phase 35 starting commit. | confirmed |
| R1-20 | 35-21 | HIGH | Codex | A contact dud credits the body it hit (RESEARCH, table of ends; `collide.ts:1041-1061`), not "nobody". | confirmed |
| R1-21 | 35-21 | MEDIUM | Codex | "The player is the launcher and the target" is a refused launch. Give the missile another target. | confirmed |
| R1-22 | 35-02 | MEDIUM | Codex | The synthetic case at `v26-seams-tripwire.test.ts:868-887` expects "Phase 38" in the launch-position rule. | confirmed |
| R1-23 | 35-04 | MEDIUM | Codex | Pitch-over: height at or above 0 gives minus full pitch, below 0 plus full pitch (SE:9413-9418), zero included. | confirmed |
| R1-24 | 35-04 | MEDIUM | Codex | A pushed buoy moves (`drift.ts:272-289`); its velocity in the view is not zero. | planner checks |
| R1-25 | 35-06 | MEDIUM | Codex | The substitute box is also read by the dock corridor and the capture. Use the geometry's real bounds or justify it with boundary tests. | planner checks |
| R1-26 | 35-06 | MEDIUM | Codex | The lazy-chunk assertion belongs to the commit that adds the importer; state the traffic-on byte change separately from the first load. | planner checks |
| R1-27 | 35-07, 20 | MEDIUM | Codex | Wreckage and push start from the moved pose, the blast from the pose before the move (up to 6.25 m apart). Follow Oolite and assert one origin. | planner checks |
| R1-28 | 35-08 | MEDIUM | Codex | The producer guard misses direct writes to `World.missileLaunches`. | planner checks |
| R1-29 | 35-09 | MEDIUM | Codex | "Events change nothing before the first look" is false: the engine writes aggressor and found target before the handler lookup. Name the invariants that matter. | planner checks |
| R1-30 | 35-09 | MEDIUM | Codex | The flight-time comparison uses another start (3,000 m) than the recording (8,000 m, radius 86.3). | confirmed |
| R1-31 | 35-13 | MEDIUM | Codex | Two gate tests do not prove an open gate: the proximity edge at ticks 29 and 30, and both sides of the jump-mass predicate. | planner checks |
| R1-32 | 35-14 | MEDIUM | Codex | The must-have on ejecting and dying contradicts the tasks: a discarded world, a continuing escape-pod world and a frozen death world are three cases. | confirmed |
| R1-33 | 35-16 | MEDIUM | Codex | The companion check accepts other counts than recorded. Compare the normalised record. | planner checks |
| R1-34 | 35-01 | MEDIUM | Codex | `AIState` stays `GLOBAL`; prove homing by the intercept itself. Prove that the bystander at the planet and the sun is alive and in reach. | planner checks |
| R1-35 | 35-01 | MEDIUM | Codex | The friendly-fire probe needs the launcher outside its own blast, a reset forgiveness state and a logged branch. | planner checks |
| R1-36 | 35-20 | LOW | Opus | Say that an NPC launched the missile the player shoots down; add the player's own missile as the case without a kill. | planner checks |
| R1-37 | 35-09 | LOW | Fable | During the evasion the handlers are installed, but hit reactions never reach a missile (`step.ts:1179-1182`). | planner checks |
| R1-38 | 07, 12, 14, 21 | LOW | Fable | Every scene with two or more missiles says whether it wants the salvo rule or keeps more than about 205 m between them. | planner checks |
| R1-39 | 35-19 | LOW | Fable | Name the order in which the culprit is looked up against the kills. | planner checks |
| R1-40 | 35-02 | HIGH | DeepSeek | The role `EQ_MISSILE` is refused by `ROLE_PATTERN` (`src/sim/world/limits.ts:230`, lower case only; `world.ts:795, 1079`), so every spawn answers `outOfDomain` and no missile ever exists. Use a legal role, or none, without widening the domain; name every reader of the role. | confirmed |
| R1-41 | 35-02 | LOW | DeepSeek | `energyRechargeRate` is left at the default 1 instead of the compiled 0, in a hashed entity. | planner checks |
| R1-42 | 35-03 | MEDIUM | DeepSeek; Codex as a note | A depth-tested shader needs the four logarithmic-depth chunks (`collapse.ts:169, 188, 194, 265`; `src/app/boot.ts:76`). Require them, with a check. | planner checks |
| R1-43 | 35-05 | MEDIUM | DeepSeek | "Wrecks take no blast, as they take no other hit" may be false for Oolite: `dealEnergyDamage` selects every ship entity, wreckage included. Check what a wreck's energy does there; port it, or state the exclusion truthfully in the FIDELITY row. | planner checks |
| R1-44 | 35-02, 04 | LOW | DeepSeek (as HIGH) | The warhead table is keyed by missile type and searched by spec key. The plan already says that `warheadFor` finds the row by its `specKey` field, so nothing breaks; say it once more plainly and test it with a spawned missile. | downgraded |

DeepSeek also reported R1-1, R1-2, R1-11 and R1-16 independently.

## Round 2 (revision at `9cd95696`, narrow)

The reviewers judged the diff `e181143f..9cd95696`. Codex ran `gpt-6.2-sol` at `high`: a narrow round, with the weekly Codex window at 89 % (95 % after it). The plan checker (Fable) ran beside them: 0 blockers, 4 warnings, 6 notes. All 44 findings of round 1 are carried out; Codex holds that some of them are not finished, which stands below.

| Id | Plan | Severity | By | Finding and what has to become true | Checked |
|---|---|---|---|---|---|
| R2-1 | 35-05, 07, 16 | HIGH | Fable | The wider type of `HitReaction.kind` breaks the typecheck of `tests/measure/ejection-staging.measure.ts:136`, which no plan lists and `phase-start.sha256` covers. Change that one type there in the same commit (no threshold, not pinned by `frozen-harness.test.ts`) and name the file as an allowed difference in 35-07 and 35-16. | confirmed |
| R2-2 | 35-09, 01 | HIGH | Codex | 11.224 s of `ahead0` counts from the setup of the case; the recorded frames from the launch to the blast sum to 10.7216 s. Store the elapsed flight time in the fixture and compare with that. | confirmed, summed again |
| R2-3 | 35-09 | HIGH | Codex | The mirrored boundary case (-0.81 at the launch, above -0.8 after the first move) cannot happen with a target at rest. Use a moving target and assert both cosines. | confirmed by geometry |
| R2-4 | 35-02 | HIGH | Codex | `isCraftKind` names four kinds; `ENTITY_KINDS` has five (`src/sim/world/ids.ts:151-157`). `station` is false; test all five. | confirmed |
| R2-5 | 35-04 | HIGH | Codex | The replay's step names attitude and thrust, not the drift brake and the drift's displacement, which the recorded replay applies (`tool/replay2.py:54-59`). Use our real order of the step and assert on a pair with drift; if the first 200 pairs of `cross5` have none, say where drift is covered. | confirmed |
| R2-6 | 35-15 | MEDIUM | checker; Codex as HIGH | The clip comparison contradicts the recorded decision against pixel evidence (PROJECT.md:170). Drop it. The depth chunks are held by the unit check of 35-03 and the compiled shader of 35-22; add two pictures for the eye (a burst behind and one before a hull), which assert nothing about pixels. | confirmed |
| R2-7 | 35-07, 10 | MEDIUM | Codex | Step 12 says all laser hits, then near misses. The code merges them by shooter (`combat/step.ts:1112-1124`). State: that merge as today, then the blasts. | confirmed |
| R2-8 | 35-07, 13 | MEDIUM | Codex | Step 10 mixes sampling and ledger order: `stellarContacts` samples before `resolveShots` (`sim.ts:404-408`); only the records are appended there. The same for the slot's scrapes and the cabin. | confirmed |
| R2-9 | 35-07, 13, 20, 05 | MEDIUM | Codex; Opus as LOW | "Nothing else sees this pose" is false: the proximity pass and the launch cone see the moved pose before step 8, other blasts see the kept one, and the explosion of a victim with a lower id can push the ending missile and change its wreckage. State it truthfully (E-463 included), decide per reader whether it matters, and make wreckage and push start from the kept values. | confirmed |
| R2-10 | 35-10 | MEDIUM | Codex, Opus, Fable | The swap row leaves out the forgiveness after the swap (`responses.ts:683-696`): a victim whose own target is police-disliked is forgiven. The case for 7 needs a target outside that category; add the forgiven case for both authorities. | confirmed |
| R2-11 | 35-10 | MEDIUM | DeepSeek | Line 104 says that the station marks the missile; `station-responder.ts:258` marks ships only, and Task 2 rightly expects no mark. | confirmed |
| R2-12 | 35-10 | MEDIUM | Codex | A missile that survives a hit "flies on to its target": homing comes from 35-09 in the same wave. Check straight flight here, homing after the merge in a later plan. | confirmed |
| R2-13 | 35-05, 10 | MEDIUM | Codex | In Oolite an NPC that destroys a wreck still hears `shipKilledOther` (SE:7757-7772). Port it or record it; check what a cargo pod does today and keep the two alike. | confirmed |
| R2-14 | 35-01, 12, 21 | MEDIUM | Codex | Exactly one verdict line per case. Say what a contradicted departure does when the missile already has an open end in that step. | confirmed |
| R2-15 | 35-01, 05 | MEDIUM | Codex | The row `stern5` needs its own rule: the last `F` pose of the missile and the target's pose of the following `GONE` line (172.5318 against 172.5317 measured). | planner checks |
| R2-16 | 35-01 | MEDIUM | Opus | "One row has d above 10" is false for the recordings; the largest is 9.618. Use above 9. | planner checks |
| R2-17 | 35-12 | MEDIUM | Codex | "No answer changes the hash" contradicts the new look, which changes the stored wake. Limit it to the draw. | confirmed |
| R2-18 | 35-15 | MEDIUM | Codex | The separations are wrong: the slots 0, 8, 16 and 23 stand 1,560 to 2,400 m apart. Assert the minimum. | confirmed |
| R2-19 | 35-23 | MEDIUM | checker, Codex | The precondition starts the dev server, which has no hook: name the build of the browser-test bundle and how the GPU browser reaches it, and require `missileCounts` on the page. Task 1's gate passes with a heading and a commit subject. Task 2 must derive duration, counts and the first burst from the recorded frames. | confirmed |
| R2-20 | 35-06 | MEDIUM | DeepSeek | "Unchanged to the byte" with traffic off cannot hold, because bundled code changes. Assert that nothing of the missile is requested with traffic off, record the delta, keep the ceiling. | confirmed |
| R2-21 | 35-02 | LOW | Codex, Fable | Role: Oolite's primary role is the equipment key; ours is lower case by the domain. Record it as our representation and name the readers left out (`abandon.ts`, `station-launch.ts`, `configurations-law.ts`). Pass `speed` = 150 explicitly. | confirmed |
| R2-22 | 35-14 | LOW | Opus | The lower launcher id is served first, not the first in the queue (35-17). | confirmed |
| R2-23 | 35-01 | LOW | Opus | 400 KB do not hold named fields (471 KB); prescribe positional arrays or raise the limit. | planner checks |
| R2-24 | 35-03, 15, 07, VALIDATION | LOW | checker | Skill for 35-03 Task 3; the burst's Vitest file in the gate of 35-15 Task 2; the comparison of 35-07 Task 3 runs in the plan's own worktree; four test files missing in VALIDATION. | planner checks |
| R2-25 | 35-20 | LOW | DeepSeek (as MEDIUM) | The player's own missile without a kill is already carried by `byOwner` (`ledger.ts:571-575`, `combat/step.ts:1662`). Name that mechanism; nothing else. | downgraded |

Accepted: the size of the seven plans over the budget (checker), as before; the stronger model runs them.

## Round 3 (revision at `c5fafb29`, narrow)

Opus, Fable and DeepSeek judged the diff `ae06331b..c5fafb29`: all three NON-BLOCKING, and all of R2-1 to R2-25 settled. Codex was not asked, because its weekly window stood at 95 %. The orchestrator applied the remaining findings as single sentences; they close the review.

| Id | Plan | Severity | By | Finding | Applied |
|---|---|---|---|---|---|
| R3-1 | 35-10 | MEDIUM | Opus, DeepSeek | "Unchanged for 60 steps" fails after the merge with 35-09, whose tree may take its first look inside them. | comparison with a twin world |
| R3-2 | 35-09 | MEDIUM | DeepSeek; Opus as LOW | The moving target drifts 4.2 m before the release reads the cosine. | placed that much back |
| R3-3 | 35-05 | LOW | Opus, DeepSeek | `HitReaction["kind"]` needs an import, so the diff is not one line. | literal union |
| R3-4 | 35-23 | MEDIUM | DeepSeek; Opus and Fable as LOW | The gate adds up intervals and reads the count as digits; the action said neither. | both stated |
| R3-5 | 35-01 | LOW | DeepSeek | The poses of launcher and bystanders are not on the `F` line. | own rule, as in `tool/damage.py` |
