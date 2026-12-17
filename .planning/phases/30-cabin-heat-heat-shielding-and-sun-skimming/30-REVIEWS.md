---
phase: 30
reviewers: [claude-opus, claude-fable, codex, opencode-subq, opencode-deepseek, opencode-step5]
reviewed_at: 2026-12-17T19:00:00Z
plans_reviewed: [30-01-PLAN.md, 30-02-PLAN.md, 30-03-PLAN.md, 30-04-PLAN.md, 30-05-PLAN.md, 30-06-PLAN.md, 30-07-PLAN.md, 30-08-PLAN.md, 30-09-PLAN.md, 30-10-PLAN.md, 30-11-PLAN.md]
reviewed_commit: c4ffbac3
round: 3
models:
  claude-opus: "claude-opus-5-5"
  claude-fable: "claude-fable-5-2"
  codex: "gpt-6.2-sol (reasoning=high)"
  opencode-subq: "opencode-go/subq-savant-1.4-free"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
  opencode-step5: "nvidia/stepfun-ai/step-5-preview (reasoning=high)"
verdicts:
  claude-opus: NON-BLOCKING
  claude-fable: NON-BLOCKING
  codex: "BLOCKING (round 1), NON-BLOCKING (round 2), BLOCKING (round 3; its one HIGH is fixed)"
  opencode-subq: NON-BLOCKING
  opencode-deepseek: NON-BLOCKING
  opencode-step5: "BLOCKING (round 1; its one HIGH is fixed), not asked in round 2"
---

# Phase 30 plan review

## Round 1 (plans at `c4ffbac3`)

The orchestrator checked every finding against the source before it changed a plan. Line numbers are those of `c4ffbac3`.

### Confirmed and fixed

| # | Severity | Finding | Raised by | Fix |
|---|----------|---------|-----------|-----|
| 1 | HIGH | `runTickScript` builds a new-game profile, starts docked, passes no scoop and returns no fuel (`tests/helpers/tick-script.ts:242-363`), so the replay test could never skim and would prove nothing | Codex | 30-04 Task 2 step 3: an optional start profile and flight state, the final fuel and the event steps in the result, a comparison with a live session that skims |
| 2 | HIGH | `PLAIN_HASH` and the four flight-start hashes have no browser copy (`tests/e2e/repopulation.spec.ts:114-131` compares `REPOP_HASH` alone), yet the plans claim that Node equals the browser for them | Codex | 30-08, 30-09, 30-11: these five are "Node only"; the condition for them is the measured cause with a world-text diff |
| 3 | HIGH | ROADMAP criterion 4 says "re-pinned once", the plans re-pin once per cause | Codex | The criterion now says "once for each measured cause", with the date and the reason (D-06, D-13) |
| 4 | HIGH in the report, LOW in effect | One sentence of 30-01 says that a speed of 0 heats nothing; the plan's own behaviours burn a ship at rest | Codex | 30-01 Task 1 step 2: a speed of 0 switches off the friction alone |
| 5 | MEDIUM | The sun-skimmer's insulation is rounded once where C rounds twice: 4.333333492279053 in place of 4.3333330154418945 at 300 m/s, the speed of all three hulls; nine pins would carry the wrong value | Opus, Codex, Fable | 30-08: the formula and the literal |
| 6 | MEDIUM | The friction term has only float operands, so C rounds each product; one rounding gives another cabin in 182 of 200,000 random states | Codex, Fable | 30-01, 30-02 |
| 7 | MEDIUM | The property "more insulation never ends hotter" is false across the branches of Oolite's own rule (220.0333 against 220.0583) | Codex | 30-02 Task 2: stated per branch, the crossing case pinned |
| 8 | MEDIUM | "Cabin overheating" could show for a cabin that lasers heated and that is cooling in thin air | Opus, in part Codex | 30-06: the question asks whether the next cabin step ends hotter |
| 9 | MEDIUM | The ledger gets no mass for the hit heat of a ship | Opus | 30-07 Task 2 step 2 |
| 10 | MEDIUM | `stepShipHeat` returns no tenths, so plan 30-09 could not post `shipScoopedFuel` | DeepSeek | 30-07 returns them, 30-09 reads them |
| 11 | MEDIUM | 157.07 and 83.31 degrees belong to 60.053 s; at 7,200 steps the values are 156.99 and 83.29 | DeepSeek | 30-07 |
| 12 | MEDIUM | The recorder invents no scooping event, so the recorded scenario would not show the responses (`tools/ai-harness/ai-record.ts:4427-4457`) | Codex | 30-10 Task 2 step 1: injections at 69 and 70 tenths |
| 13 | HIGH | Heat stood before the collisions and the stellar contact on one step; Oolite handles collisions first (`PlayerEntity.m:2400-2432`), so a ship that touches the sun could read "Burned up" | Step-5 (HIGH), DeepSeek, Codex, Fable | 30-01 Task 2 step 5: the player's heat record stands last in the ledger's list, with a test |
| 14 | MEDIUM | The browser skim never fills the tank, and its mutation switches off the wrong rule; the ALT hint wraps into two rows | Codex | 30-11 Task 1 |
| 15 | MEDIUM | The skim scenario builds its own options and can miss stale fuel within one frame | Codex | 30-04 Task 1 step 5: one case through the session driver |
| 16 | LOW | A top speed of 0 fails only the first arm of `conditionSunskimPossible`; insulation of 12 still says yes | Codex, SubQ | 30-09, 30-10 |
| 17 | LOW | A repair of the route found in 30-10 could escape the revert list and the acceptance runs | Codex | 30-10, verification 2 |
| 18 | LOW | Between the two commits of 30-09 a courier waits at the sun and burns | Fable | 30-09 Task 1 step 6: said in the commit message, never released apart |
| 19 | LOW | A red run at 30-08 has two possible causes | Fable | 30-08 Task 2 step 3: rerun without the commit of 30-08; no extra run after 30-07 |
| 20 | LOW | Source comments that become untrue and that no plan named | Opus | 30-03, 30-07, 30-08, and a sweep in 30-11 |
| 21 | LOW | "Its place in equipment.plist" is not true of our list | Fable | 30-03 |
| 22 | LOW | The arm in `recorded-flights.ts` can never run | SubQ | dropped from 30-04 |
| 23 | LOW | "Start and stop on the same frame" is untrue of a tow and of the text's fade | SubQ, DeepSeek, Codex | 30-05 |
| 24 | LOW | The mutation sentence of 30-06 says the opposite of what happens | SubQ | 30-06 |
| 25 | LOW | "Only ever raised" is untrue of the courier's 6 | SubQ | 30-08 |
| 26 | LOW | The fill time is step 2401, not 20 s | Codex | 30-04 |
| 27 | LOW | A shield broken by a hit still counts for later hits of the same step | Codex | 30-03: said in row E-416 |
| 28 | LOW | `makeSunSkimmer` also draws fuel, and its caller sets a cargo flag | Fable, DeepSeek | 30-08: row E-424 says that the populator script overwrites both (`oolite-populator.js:1401-1448`, `1499`) |
| 29 | MEDIUM | No instruction for one of the three pins that does not move | Step-5 | 30-01 Task 1 step 5 |
| 30 | LOW | The cabin passes 256 in the dive test after 1.43 s (step 172), not 1.2 s; the contact at step 205 still comes first | Step-5 (its 2.3 s is wrong too) | 30-02 |
| 31 | LOW | Who writes the air factor on the step of a jump | Step-5 | 30-02 Task 1 step 3 |
| 32 | LOW | The NPC reads its outside temperature after the world step | Step-5 | 30-07: said in row E-422 |
| 33 | LOW | E-421 should name Oolite's own flash colour | Step-5 | 30-06 |

### Rejected

| Finding | Raised by | Reason |
|---------|-----------|--------|
| NPC heat after the recharge can keep a ship alive for ever (HIGH) | Codex | Heat above 256 degrees takes more than 256 energy a second; the largest compiled recharge is 6. The difference stays one step. The quoted bound of 1000 only keeps corrupt values out of the hash |
| The sun must not be named while the cabin cools | Codex, DeepSeek | D-04 gives the lines by place, not by what heats at that moment; a ship that still burns close to the sun burned up near the sun |
| The heat gate must exclude the launch | Codex | The gate is the present one; a launching ship has a cabin of 60 degrees and the sun is far from every station, so nothing can differ |
| Clear the fuel text at once when the flow ends | Codex | Every HUD line fades in its last second; the fade starts on that frame, which is D-02 |
| A burst of messages can scroll the warning away | Codex | True of every message of the HUD, as in Oolite |
| Evaluate the warning on every fixed step | Codex | A cabin that is cooling again at the end of the frame needs no warning |
| The ALT hint can lose its first red frame to another hint | Codex | One hint at a time, in a fixed order, is the design of the hints |
| The event test cannot tell a lost event from the timed wake | Codex | The plan's own mutation removes the event and expects a later departure than the pinned one |
| E-424 cannot be `faithful` | DeepSeek | See 28 |
| The carried values in `v6-player-cadence.test.ts`, the list in `hud.spec.ts`, the stream doc and the `table.ts` string are not named | Step-5 | They are: 30-02 Task 1 step 5; 30-05 Task 1 (files, reading list, step 5); 30-08 Task 1 step 2; `src/sim/world/population/table.ts:226` |
| The criterion on "Wegolite has no sun heat" can never fail | Step-5 | The sentence stands at `src/app/hints.ts:86` |
| 100 degrees after 3 s at 4 km may not be reached | Step-5 | Recomputed: 109.19 |
| A FIDELITY id check per plan, further greps as gates | Step-5 | Each plan already checks its own ids; the rest guards nothing that a test does not |

### Votes

Opus, Fable, SubQ, DeepSeek and Step-5 agree to all fourteen (V4 by Fable on condition that the world-text diff shows the insulation alone; V3 by DeepSeek with the heating condition). Codex agrees to eleven and objects to V3 (the sun while the cabin cools), V4 (no browser evidence for five pins) and V9 (recharge before heat). V4 was changed as in 2 and goes back to the reviewers in round 2.

## Round 2 (the fixes, `c4ffbac3..35948918`)

Opus, Fable, Codex, SubQ and DeepSeek read the diff alone; Step-5 was left out because its first report took an hour and a half. All five: NON-BLOCKING.

### Confirmed and fixed

| # | Severity | Finding | Raised by | Fix |
|---|----------|---------|-----------|-----|
| 34 | MEDIUM | A key link of 30-01 and RESEARCH still put the heat record first | Opus, Codex, Fable, DeepSeek | both corrected; E-413 states the order |
| 35 | MEDIUM | The replay comparison had no world (`runTickScript` makes one on `launched` alone), no live side, no file and no gate | Opus, Codex, Fable, DeepSeek | 30-04 Task 2 step 3: `applyFlightStart`, `continueSession`, the `fuel` option moved here from 30-11, the case in `tick-parity.test.ts`, a mutation |
| 36 | MEDIUM | The case of two steps in one frame could not fail: stale fuel changes the accumulator, not the count | Fable, DeepSeek | 30-04 Task 1 step 5 |
| 37 | MEDIUM | The "Node only" rule stood in the reviewer question of 30-09 but not in its step and its threat row | Codex, Fable, DeepSeek | 30-09 Task 1 step 6, T-30-29 |
| 38 | MEDIUM | The property "more insulation never heats faster" stood once more in 30-07 | Fable, DeepSeek | 30-07 Task 2 |
| 39 | MEDIUM / LOW | `200000 / mass` is a float in C and needs its own rounding | Codex, DeepSeek | 30-07 |
| 40 | MEDIUM / LOW | An injected event can be hidden by a pending wake | Codex, DeepSeek | 30-10 Task 2 step 1 |
| 41 | MEDIUM / LOW | E-416 called the timing of a shield that breaks faithful | Codex, SubQ | 30-03: a recorded divergence with a test of two hits in one step |
| 42 | MEDIUM / LOW | A cabin at rest at exactly 128 was not warned of | Codex, SubQ | 30-06: "does not end cooler" |
| 43 | LOW | `isCabinHeating` named no step length, and its thin-air case stood in the wrong test | Fable, DeepSeek | 30-06 |
| 44 | LOW | 83.29 belongs to the float32 insulation, not to 4.333 | Fable | 30-07 |
| 45 | LOW | The comment sweep of 30-11 ran after the check of the FIDELITY lines | Opus, DeepSeek | 30-11 Task 2 |
| 46 | LOW | Two comments would stay half untrue; the cargo words of E-424 were loose | Opus, Codex | 30-08 |
| 47 | LOW | 30-01 still asked for exactly three moved pins; "half its energy" in 30-07 | Codex, SubQ | 30-01, 30-07 |

### Rejected

| Finding | Raised by | Reason |
|---------|-----------|--------|
| Two tenths gained in one step would both read the final fuel | Codex | Cannot happen: at the fastest hull and the smallest charge rate a step adds about 0.1, and the accumulator never starts above 1 |

### Votes

V4 in its new wording: five AGREE. V15 (the player's heat last in its step): four AGREE; Codex agrees with the order and objected to the words "one frame later", which are corrected. With round 1 every question is settled by majority: V1, V2, V5 to V8 and V10 to V14 unanimously, V3 and V9 with one objection (Codex), answered in the table of round 1.

## Round 3 (the fixes, `35948918..03a8f78e`)

Opus (NON-BLOCKING) and Codex (BLOCKING for no. 48 alone) read the diff. No. 48 is a missing record of a decision that round 2 had taken, so no further round is needed: the fixes below add a record and make tests and wording stricter.

| # | Severity | Finding | Raised by | Fix |
|---|----------|---------|-----------|-----|
| 48 | HIGH | The vote V4 accepts Node-only evidence, while the approval in PROJECT.md and D-17 still ask for the browser at every pin | Codex | a PROJECT.md row that extends the approval for this phase, recorded before plan 30-01; D-17 names it; the diff covers the whole input of `hashWorld` |
| 49 | MEDIUM | `continueSession` runs traffic, the AI and the repopulator and another clock, so its hash can never equal the script's | Opus, Codex | 30-04: the `session` helper of `tick-parity.test.ts`, traffic off on both sides, equal hashes asserted before the first step; the `fuel` option goes back to 30-11 |
| 50 | LOW | The two-steps case needs its first value from a control, not from the event tap | Codex | 30-04 Task 1 step 5 |
| 51 | LOW | The case of two hits was not run by its task, and a prohibition contradicted it | Opus, Codex | 30-03 |
| 52 | LOW | No case for a cabin at rest at 128 | Codex | 30-06 |
| 53 | LOW | The aside on cooling was too wide; the cargo words of E-424 too absolute; "three re-pins" in two places | Codex | 30-07, 30-08, 30-01 |
| 54 | LOW | The range event could be hidden by the wake of the last tenth | Codex | 30-10: the order of the injections |

V16 (E-416 as a divergence): both AGREE.
