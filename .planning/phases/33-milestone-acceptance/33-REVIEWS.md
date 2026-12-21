---
phase: 33
reviewers: [claude-opus, claude-fable, codex, opencode-subq, opencode-deepseek]
reviewed_at: 2026-12-21
plans_reviewed: [33-01-PLAN.md, 33-02-PLAN.md, 33-03-PLAN.md, 33-04-PLAN.md, 33-05-PLAN.md, 33-06-PLAN.md, 33-07-PLAN.md, 33-08-PLAN.md, 33-09-PLAN.md, 33-10-PLAN.md]
reviewed_commit: 7a878a69
round: 2
models:
  claude-opus: "claude-opus-5-5"
  claude-fable: "claude-fable-5-2"
  codex: "gpt-6.2-sol (reasoning=high)"
  opencode-subq: "opencode-go/subq-savant-1.4-free"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
verdicts:
  claude-opus: "NON-BLOCKING (round 2, 6); was BLOCKING (round 1, 9)"
  claude-fable: "NON-BLOCKING (round 2, 8); NON-BLOCKING (round 1, 11)"
  codex: "BLOCKING (round 2, 17); BLOCKING (round 1, 19)"
  opencode-subq: "BLOCKING (round 2, 5); BLOCKING (round 1, 12)"
  opencode-deepseek: "BLOCKING (round 2, 6); BLOCKING (round 1, 7)"
---

# Phase 33 plan review

## Round 1 (plans at `a1887140`)

All five reviewers received the same brief (`.review-diagnostics/20261221-round1/brief.md`); their full reports with evidence
are in the same folder as `out-<reviewer>.md`. The orchestrator checked the findings marked CONFIRMED against the source or
the plan text. OPEN means plausible but not traced to the end: the planner checks it before changing a plan. `O/` is
`/home/opencode/git/oolite` at `7437f22`. Reviewer ids: O = Opus, F = Fable, C = Codex, S = SubQ, D = DeepSeek.

| Id | Severity | Finding | Found by | Verdict and evidence | Direction of the fix |
|----|----------|---------|----------|----------------------|----------------------|
| R1-01 | HIGH | C3's tolerance needs the capsule's speed relative to the hulk and the delay from launch to first choice; the probe logs neither. `FLIGHT_MIN_SAMPLED_SHARE` has no rule | O1 C2 F1 D6 | CONFIRMED, 33-01:87, :125 against 33-04:84, :151, :159 | say in 33-01 which capsules give rate and D and what the share does (or drop it); log both; carry them through derive, reader and acceptance criteria |
| R1-02 | HIGH | C2 to C6 call `abandonShip()` on hulls that carry a pod only by chance (Cobra 0.95, Python 0.75). Oolite refuses, Wegolite does not ask | all five | CONFIRMED, `O/src/Core/Scripting/OOJSShip.m:2402`, `src/sim/world/abandon.ts:371` | one frozen rule for both sides (fit the pod, or take only fitted ships), the real launch count checked; the energy controls of C1c on fitted ships too |
| R1-03 | HIGH | The instrument list counts two probe manifests; with a `manifest.plist` Oolite does not load the probe | S2 D3 | CONFIRMED, `tools/oolite-reference/README.md:211-214` | drop the manifests everywhere, correct the count of ten in every plan and in 33-VALIDATION |
| R1-04 | MEDIUM | 40 ships do not fit a 1,500 m planar grid within 5,000 m of the emitter (36 places besides the centre), yet the spacing is frozen for "every grid" | O2 | CONFIRMED by count | give C1 its own spacing or fewer ships per round, before the freeze |
| R1-05 | HIGH | The confirmation run cannot work: its reference holds no type B session, C5 has no rule for that mode, and the remote wrapper ships committed files only | O4 C11 F9 | CONFIRMED, 33-07:106, 33-06:101 | the mode runs C0, C1a, C1b and C4 only, proven on smoke data before the freeze; name where it runs |
| R1-06 | HIGH | C5's "at rest": setting `velocity` to 0 in Oolite leaves the flight speed and a cancelling drift. A waypoint from before the move may remain | C5 S5 O9 | CONFIRMED for the speed, `O/src/Core/Entities/ShipEntity.m:11158-11171`; waypoint OPEN, `oolite-priorityai.js:2734` | one start that both sides can reach and that is logged and checked; clear or check the waypoint |
| R1-07 | HIGH | Wegolite's retirement does not expose its reason, so a vanished capsule proves neither docking nor landing | C6 | CONFIRMED, `src/sim/world/retire.ts:34-56`; pattern at `tests/measure/ejection-soak.measure.ts:193-204` | use that forwarding wrapper; positive controls for docked, landed, destroyed |
| R1-08 | MEDIUM | A scooped station capsule replaces an Oolite session; Wegolite has no such outcome, and an exhausted allowance is undefined | C7 | CONFIRMED in the text | one rule for both sides, with the end of the allowance |
| R1-09 | HIGH | The `shipSpawned` filter "removes every ship the probe did not add" and may remove the capsules, which the engine adds; planned removals may read as deaths | C8 | OPEN | say how capsules and planned removals are registered; check on smoke data |
| R1-10 | MEDIUM | The instruments never run at full size before the freeze, and the instrument rule cannot accept a defect that shows only at full size | F2 | CONFIRMED, 33-04:161, :188; 33-01:138 | a rehearsal of each type at judged counts, checked for completeness and length only, or a rule that accepts a rehearsal's evidence |
| R1-11 | MEDIUM | The Wegolite rounds name no clean-up; hulks and capsules reach the entity limit and later launches are refused | S3 | CONFIRMED, `src/sim/world/debris.ts:296`, `:476`; the limit is noted at 33-04 but no step follows | clean up, or a fresh twin per round with distinct keys; a refused launch throws |
| R1-12 | MEDIUM | The hash check proves the local files at one time, not what ran in a session | C12 | PARTLY: `run-remote.sh:88-119` copies the working tree, and `wrapper.txt` records `tool_tree` | check before every judged session, require `tool_tree=clean`, put the result in the session's row |
| R1-13 | LOW | The hash check passes when a line is missing | O7 F5 | CONFIRMED | also compare the number of lines |
| R1-14 | MEDIUM | The reference hash list omits `autoAImap.plist` and the role tables that select the police AI and the capsule's destinations | C13 D2 | CONFIRMED, the name is in no plan | add the files the staged ships depend on |
| R1-15 | HIGH | After a port fix only the scenario that showed the defect is repeated; 33-08 may change the game with no repeat at all | C14 | CONFIRMED, 33-07:148, 33-08:109-111 | repeat every scenario the changed code feeds, for fixes of 33-07, 33-08 and later |
| R1-16 | HIGH | The port fix commits a failing test first: a red commit | C15 | CONFIRMED, 33-07:144, :158 | show the failure uncommitted, commit test and fix together |
| R1-17 | HIGH | The secrets scan does not say how merge commits, deleted files and binary files are covered; the range has 67 merges, some with changes of their own | O6 C16 | CONFIRMED, `git log --merges --cc` | scan every blob and message that becomes reachable; prove the script on a planted key outside the repository |
| R1-18 | MEDIUM | 33-10's verify commands repeat the final runs from a HEAD that has moved, so they cannot pass | O5 | CONFIRMED, 33-10:58, :91, :110, :120 | verify the record; name the runs in the action only |
| R1-19 | MEDIUM | The final `test:oolite-src` runs locally; criterion 4 says on the remote | C17 D4 F8 | CONFIRMED; the remote already holds `/tmp/oolite-7437f22` | run it there through the wrapper after checking that tree against the pin |
| R1-20 | MEDIUM | The void table gives NOTICE, ASSETS, CHANGELOG and `compose.yaml` no build or browser rerun, and omits `.planning/todos/**`, which guards read | C18 F7 | CONFIRMED, `vite.config.ts:11-40`, `tests/e2e/compliance-shipped.spec.ts:41-51` | correct the rows |
| R1-21 | MEDIUM | Fixes from the code review after the final runs need no new CI run | D5 | PARTLY: 33-10 sends back to 33-08 before the runs, not after them | one rule for both |
| R1-22 | MEDIUM | A divergence found by the comparison gets a todo but no FIDELITY row | C19 | CONFIRMED, 33-07:114, 33-09:121 | a row for every established divergence |
| R1-23 | MEDIUM | The 1 % per test is nominal: the pooled z test reaches 1.28 % at 10 against 10 and 1.35 % at 30 against 30; an unconfirmed miss is not shown to be noise | C1 | PARTLY (recomputed: 0.90 % to 1.00 % for C0, C1 and C4, so only C5 exceeds 1 %) | state the real sizes, correct the family-wise figure, call an unconfirmed miss "not confirmed" |
| R1-24 | MEDIUM | C3 is described as having no chance error, though launch jitter and first-think delays are random | C3 | OPEN; the jitter alone is small (standard deviation 0.41 m/s per axis, 60 capsules) | show by calculation that chance stays inside the tolerance, or treat C3 like the random tests |
| R1-25 | MEDIUM | Both C4 points expect one half, so ignoring the near-before-far rule would pass, and so would the same staging error on both sides | C9 S10 | CONFIRMED, `oolite-priorityai.js:4271-4305` | a small third point where only one body is near (expected share exact), and an interval around one half per side |
| R1-26 | MEDIUM | A bracketed ship key fixes the hull, not role, AI, bounty or crew; the parents of C4 and C5 are not named | C10 | OPEN, `O/src/Core/Universe.m:3632-3658` | name hull and role per scenario and log what matters for a judged value |
| R1-27 | MEDIUM | `HULK_STATE` "no AI" cannot be read as `AIScript` or `AIState` in Oolite, which sets `nullAI.plist` | S6 | CONFIRMED, `O/src/Core/Entities/ShipEntity.m:11597` | define each field by what is read on each side |
| R1-28 | LOW | `system.addShips` randomises position and orientation, and treats ships near the witchpoint as arrivals; the far point is inside that range | F10 | OPEN | add elsewhere, then place |
| R1-29 | LOW | The cadence case, like the four existing ones, counts fixed steps, so it proves repeatability with a live capsule, not independence from the frame length | F4 | CONFIRMED, `tests/sim/world/ai-cadence.test.ts:497-516` | say so in the assumption; no new driver |
| R1-30 | LOW | Which approval a corrected pin needs is contradictory (owner's trailer or model consensus) | F6 | CONFIRMED, 33-01:23, :140, :194 | thresholds: owner's trailer; fixture under the instrument rule: say which, following the guard's header |
| R1-31 | LOW | `e2e-cross` runs in v2.5 for the first time at the last gate | F8 | CONFIRMED | one rehearsal on the remote in 33-08 |
| R1-32 | LOW | The fixture test's frame-step check cannot fail (Oolite clamps the step at 0.25 s) | F11 | CONFIRMED, `O/src/Core/GameController.m:344-354` | drop it, or flag a session whose step equals the clamp |
| R1-33 | LOW | The companion ejection run is skipped although `abandon.ts` changed after the last one | O8 | CONFIRMED (comment only) | run it, 8 minutes, or record why not |
| R1-34 | LOW | The image ID in `wrapper.txt` starts with `sha256:` | S7 | CONFIRMED, `run-remote.sh:142`, `:163` | compare accordingly |
| R1-35 | LOW | `CAPSULE_PLACEMENT` is in `ejection-soak-rules.ts` | S8 | CONFIRMED, line 162 | correct 33-06 |
| R1-36 | LOW | The record list omits the game clock, and the alert and target fields that C4 and C5 promise | S9 D7 | CONFIRMED, 33-04:84 | complete the list |
| R1-37 | LOW | Deriving "all sessions" could take the smoke and rehearsal sessions in | S11 | OPEN | name the judged directories |
| R1-38 | LOW | No plan names the full unit suite after a wave | S12 | PARTLY: the orchestrator's post-merge step runs it on the remote | say so in 33-VALIDATION |
| - | HIGH | "Oolite ejects an NPC's capsule at 20 m/s, not 100" | S1 | REFUTED: `EXPECT_NOT(x)` is `x` with a compiler hint (`O/src/Core/OOFunctionAttributes.h:61-65`), so 20 applies only to the player's pod (`ShipEntity.m:10920`) | none; keep 100 |

### Votes

| Vote | O | F | C | S | D | Result |
|------|---|---|---|---|---|--------|
| V1 near point at 25 km | agree | agree | agree | agree | agree | kept |
| V2 C3 beyond the station | agree | agree | agree | agree | agree | kept |
| V3 one confirmation, two misses | agree | agree | agree (with R1-05, R1-23) | agree | agree | kept |
| V4 "not measured" allowed | agree | agree | agree | agree | agree | kept |
| V5 instrument rule | agree | agree | agree (with R1-12) | agree | agree | kept, with R1-10 |
| V6 no cadence case for the sun | agree | agree | agree | agree | agree | kept |
| V7 size of the comparison | agree | agree | object | agree | agree | kept |

## Round 2 (narrow, the diff `a1887140..7a878a69`)

Brief `.review-diagnostics/20261221-round2/brief.md`; reports in the same folder. Verdicts: Opus NON-BLOCKING (6), Fable
NON-BLOCKING (8), Codex BLOCKING (17), SubQ BLOCKING (5), DeepSeek BLOCKING (6). Three of five block, so the plans are
revised again. Round 1's findings are resolved apart from the leftovers below. Verdicts as in round 1.

| Id | Severity | Finding | Found by | Verdict and evidence | Direction of the fix |
|----|----------|---------|----------|----------------------|----------------------|
| R2-01 | HIGH | Oolite sends `shipLaunchedEscapePod`, `shipDockedWithStation`, `shipLandedOnPlanet` and `shipDied` only to the ship's own `script` and `aiScript`; the probe's world script never sees them, so capsules are not registered and outcomes vanish | S1 D3 | CONFIRMED, `O/src/Core/Entities/ShipEntity.m:12837-12842`, `:10850`, `:11715`, `:12224`; only `shipSpawned` reaches the world script | name the mechanism in the contract (handlers on each parent's and capsule's `script`, recording into the world script's state, installed before the capsule's first update); the smoke shows a captured launch and a captured outcome |
| R2-02 | HIGH | C2: a Wegolite ship without AI is not steered, so `desiredSpeed` 100 never accelerates it | C1 D2 | CONFIRMED, `src/sim/world/step.ts:254-256` | W spawns the ships at speed 100 (or with a steered idle AI) and both sides match position, speed and drift at the hand-off; correct 33-04's "still accelerates" |
| R2-03 | HIGH | `c1c-no-pod` with a pod chance of 0 cannot pass the "only ships with a pod" selection | C2 | CONFIRMED, `src/sim/world/pod-fit.ts:45-58` | exempt that control explicitly: fitted ships first, then the pod removed on both sides |
| R2-04 | MEDIUM | N lies inside the scanner range (25,600 m), so station-bound capsules already hold docking instructions and an approach queue when they are moved for C5 | C3 F5 | CONFIRMED, `O/Resources/Scripts/oolite-priorityai.js:1963-1970`, `O/Resources/AIs/oolite-shuttleAI.js:60-72`, `O/src/Core/Entities/DockEntity.m:267-276` | launch C5's batches where no station is within scanner range and both bodies are still candidates (for example F), or require no docking state at the move on both sides |
| R2-05 | MEDIUM | Oolite never sends `shipWasScooped` for a capsule (only for scripted cargo), so the "Scooped" rule cannot fire there | O1 | CONFIRMED, `O/src/Core/Entities/ShipEntity.m:11263-11274` | read a scoop from the scooper's `shipScoopedOther`, or count a capsule that is gone without the other events as scooped, under the same limit |
| R2-06 | MEDIUM | C3: `D` is not written as a magnitude (a negative value shrinks the tolerance); `D` itself is judged by nothing, so a wrong first-think delay passes | O3 F6 C4 | CONFIRMED in the text | `min(abs(D), cap)` with a test for `D` and `-D`; a tighter cap or a reading when `D` exceeds the expected noise |
| R2-07 | MEDIUM | C3's step allowance was computed with steady frame rates; Oolite's frames vary | C4 | OPEN (W1: four agree, Codex objects) | check the computation with varying frame lengths; state the result |
| R2-08 | MEDIUM | The change table misses `src/app/session/**` (the twin imports it), `src/sim/sim.ts` for the acceptance runs, `tools/oolite-ingest/**` and `scripts/**` (content drift), and the test data directories | O2 O4 C13 F8 | CONFIRMED, `tests/helpers/ai-world.ts:34-41`, `package.json:16` | rows by what each path really feeds, CI column included |
| R2-09 | MEDIUM | Rehearsal: the faulty-case exception reads judged lines; a type B length and removal counts leak judged quantities; replacement epochs are the judged ones; the completion check counts lines, not distinct scenarios, and ignores the exit status | O5 C9 C10 C11 D4 F2 S5 | CONFIRMED, 33-06:30 against :180; 33-01:179; 33-06:190 | drop the exception (reproduce on smoke data); report only "within the timeout" and "removals present or none"; own rehearsal replacement epochs; check distinct ids, exit status and trials |
| R2-10 | MEDIUM | 33-10's failure path: the table repeats a subset after a fix, but the verify demands all seven runs at one frozen commit; success lines are read anywhere in a file, and a failed `git diff` is masked | F1 C14 C15 | CONFIRMED, 33-10:60-75, :94, :96, :125 | a fix inside 33-10 names a new frozen commit and repeats all seven; read the wrapper's last line; let `git diff` fail loudly |
| R2-11 | MEDIUM | The staging contract is pinned before any probe ran, with no route to correct a cell that a smoke shows cannot be carried out | F3 | CONFIRMED, 33-01:24, :183; 33-04:27 | a written route for Part 1 only, until 33-06's freeze, on evidence without a judged quantity, with the approval it takes |
| R2-12 | LOW | C5 leaves open: removal of earlier batches, a second state check at the move, the plane of the 60 and 120 degree points | F4 | CONFIRMED in the text | state all three |
| R2-13 | LOW | "Not measured" after two replacements cannot pass 33-05's checks of 10 valid type B sessions; 33-05 names only the station capsule for a scoop | F7 C7 | CONFIRMED, 33-05:91, :99, :104, :119 | let the checks accept the recorded end of the allowance; one rule for all four capsules |
| R2-14 | MEDIUM | After a rerun the FIDELITY dispositions of 33-09 come from the first SUMMARY | C16 | CONFIRMED, 33-09:121, :132 | 33-09 reads the current classification list that every rerun updates |
| R2-15 | MEDIUM | The secrets scan tests path names only against credential-like names, not against key shapes | C12 | CONFIRMED, 33-08:83-85 | apply the key patterns to every path too; a planted path in the proof |
| R2-16 | MEDIUM | The family-wise figure assumes independent tests; C5's four capsules share a session | C8 | PARTLY: the figure is stated as exact | call it an estimate under independence, with C5 at its largest sizes |
| R2-17 | LOW | Small leftovers: "four instruments in the repository" (five); 0.91 % (0.90 %); 33-04:107 without `sha256:`; the tree hash procedure in words does not give the quoted digest; the bracketed key is a weighted role, not "no role table"; `remove(true)` still reaches the AI script; Lave's geometry is not in the constant list though 33-06 reads it; the confirmation's "three new sessions" should say Oolite sessions | O6 S2 C17 D5 D6 S3 C5 C6 S4 | CONFIRMED each | correct each in place, the 33-01 ones before Task 1 runs |
| - | HIGH | "The confirmation reuses the fixed Oolite sample, so a false differs has at least 3.1 %" | D1 | REFUTED: 33-01 Task 1 takes "the full type A sample again, three new sessions" with the frozen probe (33-07 Task 2 step 1) | clarify the wording only (R2-17) |

### Votes (round 2)

| Vote | O | F | C | S | D | Result |
|------|---|---|---|---|---|--------|
| W1 C3 tolerance, three mean steps | agree | agree | object | agree | agree | kept; R2-06, R2-07 |
| W2 only ships with a pod | agree | agree | agree | agree | agree | kept; R2-03 |
| W3 C5 moves capsules in flight | agree | agree | object | agree | agree | kept; R2-04 |
| W4 rehearsal readings | agree | agree | object | agree | object | kept, with R2-09 |
