---
phase: 34
reviewers: [claude-opus, claude-fable, codex, opencode-subq, opencode-deepseek]
reviewed_at: 2026-12-23
plans_reviewed: [34-01-PLAN.md, 34-02-PLAN.md, 34-03-PLAN.md, 34-04-PLAN.md, 34-05-PLAN.md, 34-06-PLAN.md, 34-07-PLAN.md, 34-08-PLAN.md, 34-09-PLAN.md, 34-10-PLAN.md, 34-11-PLAN.md, 34-12-PLAN.md, 34-13-PLAN.md, 34-14-PLAN.md]
reviewed_commit: 74f48a63
round: 3
models:
  claude-opus: "opus (alias, subagent)"
  claude-fable: "fable (alias, subagent)"
  codex: "gpt-6.3-astra (reasoning=high) in round 1, gpt-6.2-sol (reasoning=high) in rounds 2 and 3"
  opencode-subq: "opencode-go/subq-savant-1.4-free"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
verdicts:
  claude-opus: "NON-BLOCKING (round 3, 1); NON-BLOCKING (round 2, 1); was BLOCKING (round 1, 12)"
  claude-fable: "NON-BLOCKING (round 3, 3); NON-BLOCKING (round 2, 5); was BLOCKING (round 1, 12)"
  codex: "NON-BLOCKING (round 3, 1); was BLOCKING (round 2, 7); BLOCKING (round 1, 30)"
  opencode-subq: "NON-BLOCKING (round 3, 0); NON-BLOCKING (round 2, 4); NON-BLOCKING (round 1, 25)"
  opencode-deepseek: "NON-BLOCKING (round 3, 0); NON-BLOCKING (round 2, 8); was BLOCKING (round 1, 5)"
---

# Phase 34 plan review

<!-- gsd:plan-revision-conflicts:begin -->
## Plan-Revision Conflicts

<!-- gsd:plan-revision-conflicts:end -->

## Round 1 (plans at `014b9802`)

All five reviewers received the same brief (`.review-diagnostics/20261223-round1/brief.md`); their reports are in the same
folder. Codex ran `gpt-6.3-astra` at `high`, because the phase freezes hashed and saved formats and this is the first full
round. It took 33 % of the Codex 5-hour window and 5 % of the weekly one, and gave the most findings (30).

`O/` is `/home/opencode/git/oolite` at `7437f22`. The column "Checked" says what the orchestrator confirmed in the source.
A finding marked "planner checks" is plausible and cited, but the planner confirms it before applying it.

### Votes

| Vote | Opus | Fable | Codex | SubQ | DeepSeek | Result |
|---|---|---|---|---|---|---|
| V1 packed key `msl` | agree | agree | agree | agree | agree | kept, with the record of R1-10 |
| V2 accumulator down to -1 | object | object | object | agree | object | **changed**: the bound stays 0 (R1-3) |
| V3 fixtures not re-recorded | agree | agree | agree | agree | agree | kept |
| V4 separate lazy hull file | agree | agree | agree | agree | agree | kept |
| V5 F3 pylons, F5 lines per type | agree | agree | agree | agree | agree | kept |
| V6 two plans with a bridge | agree | agree | agree | agree | agree | kept |
| V7 caps 32 and 64 | agree | object (64) | object (64) | agree | object (64) | 32 kept; **64 changed** (R1-4) |
| V8 re-point all 66 FIDELITY cells | agree | agree | object | object | agree | kept by majority, 3 to 2 |
| V9 one phase of 14 plans | agree | agree | agree | agree | agree | kept |

### Findings to apply

| Id | Plan | Severity | By | Finding and what has to become true | Checked |
|---|---|---|---|---|---|
| R1-1 | 34-04 | HIGH | Opus, Fable, Codex, SubQ | `ownerId` from the player's id up rejects the main station (`MAIN_STATION_ID` 3, `PLAYER_ID` 100), which fires E.C.M. in Phase 38. The parser and the sanitizer accept `MAIN_STATION_ID` and ids from `PLAYER_ID` up; tests take a station-owned blast through hash, snapshot, restore and repair. | confirmed (`src/sim/world/ids.ts:40,61`) |
| R1-2 | 34-05 | HIGH | DeepSeek; Opus, Fable, Codex as MEDIUM | Oolite's target memory is 16 fixed slots with blanks: a known target only moves the index, a new one takes the first blank, a full memory advances the index, a lost one is blanked in place. The field holds `NO_ENTITY` as a blank, a repair blanks a bad id in place and never shifts the others, and the index keeps its meaning. Define the pristine form and duplicates. | confirmed (`O/src/Core/Entities/PlayerEntity.m:10793-10908`) |
| R1-3 | 34-03, 34-05 | MEDIUM | Opus, Fable, Codex, DeepSeek | The player's accumulator cannot rest below 0: both loops add 1 while fuel is left, and the burn runs only with fuel above 0. Keep the lower bound 0, drop `MIN_PLAYER_FUEL_ACCUMULATOR` and every task and test for -1, and record in the plan that the pitfall note (research PITFALLS.md, 13) and CONTEXT's discretion item are answered by this evidence. | confirmed (`O/.../PlayerEntity.m:2775-2812`, `PlayerEntityControls.m:1112-1126`) |
| R1-4 | 34-03, 34-04 | MEDIUM | Fable, Codex, DeepSeek | 64 live blasts can be reached in legal play (about four per ship: 0.5 s shortest delay, 2 s life), and the sanitizer would cut the 65th in silence. Raise the bound to a derived one (256, equal to `MAX_ENTITIES`, is the proposal) and write down the contract for the producer: at the cap the launch point refuses and says so, never the sanitizer. The seams guard names Phase 37 as the owner of that rule. | confirmed (`O/.../OOECMBlastEntity.m:33-35`, `O/Resources/Scripts/oolite-priorityai.js:416-433`) |
| R1-5 | 34-04 | MEDIUM | Codex | Owner ids that were never issued (`>= nextId`) and two entries with the same owner and start tick are refused by the parser; overlapping blasts of different ticks stay legal. | planner checks |
| R1-6 | 34-04 | MEDIUM | all but DeepSeek | The station's delay is not "random 2 to 6 s" from `oolite-stationAI.js` (73 lines). It is the shared `fireECM`: `(12 - accuracy) / 4` seconds, one timer at a time (`O/Resources/Scripts/oolite-priorityai.js:416-433`, called at 5801). | confirmed |
| R1-7 | 34-04 | LOW | SubQ | The blast radius follows from the pulse index times the scanner range, not from the owner (`OOECMBlastEntity.m:71-73`). | confirmed |
| R1-8 | 34-06 | MEDIUM (raised as HIGH) | Codex | After a set and a clear, `[0,0]` stays in the params and in the hash. ROADMAP criterion 1 asks for omission while pristine, so `msl` alone drops its key when both entries are at their defaults; the other packed keys keep today's behaviour, because a change there moves hashes. Test absent, set then cleared, and restored. This replaces the plan checker's note I1. | mechanism confirmed; not HIGH, because a world that never uses the key hashes as before |
| R1-9 | 34-06 | MEDIUM (raised as HIGH) | Codex | The generic param checks accept a forged `msl` such as `[-1.5, 2]`. The reader treats a tuple with an entry outside its domain (tick: uint32, flag: 0 or 1) as malformed, so it reads as the default; hostile-input cases and a legal largest shape for `msl` are tested. | confirmed; not HIGH, because world snapshots are not in the save |
| R1-10 | 34-06 | MEDIUM | SubQ | 31 keys revise the 30-key budget of Phase 23's D-24. Record it in the PROJECT.md row of this phase, with the reason (the bound of 32 is unchanged). | confirmed |
| R1-11 | 34-06 | MEDIUM | Codex | The seams guard covers producers only. Add read rules for `hasEcm`, `nextMissileTick`, the blasts and the catalogue, with synthetic cases for a direct read and destructuring. | planner checks |
| R1-12 | 34-06 | MEDIUM | Codex, SubQ | "At least 25 table lines" does not show that the tables are complete. List the search forms (direct comparisons, `case` lines, kind lists and filters, for example `snapshot.ts:2268`, `view-impl.ts:964-970`, `test-pilot.ts:44-52`, `engine.ts:379`), pin the counts at the plan's commit, give each table its own check, and require a verdict per site. Name the stations' `has_ecm` (authored true, not compiled) and the player's `last_ecm_time` there as facts owed to Phases 37 and 38. | planner checks |
| R1-13 | 34-14 | HIGH | Codex; SubQ as MEDIUM | The companion test stops at the failing `placedDocked`, so later floors are not judged, and the check greps two hashes only. Parse the printed line `EJECTION-SOAK floors:` and judge every applicable floor outside the frozen file, with exactly `placedDocked` allowed to miss; check the summary "1 failed, 6 passed, 4 skipped (11)" and each hash with its system. | confirmed (`tests/measure/ejection-soak.measure.ts:352-379`) |
| R1-14 | 34-14 | MEDIUM | Codex, SubQ | The check counts two FAILED lines instead of comparing the two paths, and GATE.md passes on the mere mention of a command. Compare the exact set of paths, allow no other line that is not OK, and check recorded results with exit status. | confirmed (`34-14-PLAN.md:95-102,133`) |
| R1-15 | 34-07, 34-14 | MEDIUM | Codex | `test -z "$(comm ...)"` passes when `comm` fails. Check that both inputs exist and are not empty, set the locale, and test the exit status; read the status from the last line, not anywhere. | confirmed |
| R1-16 | 34-07 | MEDIUM | Codex | The 20-seed and collisions lines carry `hashFailures` counts, only traffic carries `finalHash`; and 34-08 and 34-09 also lie between the rounds. Word the claims accordingly. | planner checks |
| R1-17 | 34-01 | MEDIUM | Codex | The literal inventory cannot tell a live pin from the same value in a comment. Record the pin's name or line context with the value, or state the limit and name what else proves it (the full suite with unchanged test files). Take the cheaper way that is true. | planner checks |
| R1-18 | 34-02 | MEDIUM | Codex | The mutation in `launchCapsule` cannot break the destroyed-salvager path, which bypasses it (`src/sim/world/eject.ts:262,438-451`). Mutate the common spawn path or both callers, and undo only the mutation, not `git checkout -- src`. | planner checks |
| R1-19 | 34-02 | LOW | SubQ | `AiWorldTwin.step` takes only intent and commands. Say that the case calls `stepSim` with the twin's options plus the scoop. | planner checks |
| R1-20 | 34-03 | MEDIUM | Codex | `tests/sim/world/snapshot-codec.test.ts:2726,3438` needs a row and a positive mutation for each new `Entity` member, in the commit that adds the member. | planner checks |
| R1-21 | 34-03 | LOW | SubQ | A sparse array passes `.every`; use an indexed loop and test that spawn, snapshot and restore copy the list. The literals in `view.test.ts` and `v5-hash.test.ts` are `SpawnInit` fragments that need no change; filling the `v5-hash` arbitrary would move its pins. Correct the pylon citation (`PlayerEntity.h:285`). | planner checks |
| R1-22 | 34-05 | MEDIUM | Codex | Task text and criteria disagree on what is cleared at docking, launching and a jump. Give a table of the six fields against each boundary, with the Oolite line, and derive tests and helper calls from it. No old target id survives a change of world. | planner checks |
| R1-23 | 34-05 | MEDIUM | Opus, Codex, Fable | `isEntityId` does not exist. Name the existing inline check (`src/sim/combat/state.ts:420-424`) or declare a helper, state the range (uint32 above 0: the ident locks ids 3 to 5), and test id 3. Correct the citations: status `PlayerEntity.h:234-239`, memory `PlayerEntity.m:10793-10908`. Rename the test title "hold staying last". | confirmed |
| R1-24 | 34-08 | MEDIUM | Codex | `missileTradeIn` checks only the sum; a forged price per type (negative, fractions that add up) passes. Check each looked-up price as `outfitting.ts:438-442` does today. | planner checks |
| R1-25 | 34-08 | MEDIUM | Codex | `pylonsFull` hides the F3 row, so the "pylons full" copy cannot be shown with four hardened missiles. Test the hidden row and `checkFit`'s refusal. | planner checks |
| R1-26 | 34-08 | LOW | SubQ | The bridge turns a hardened missile into a plain one. The writer refuses a rack that is not plain only, with a test, for the one plan that it lives. | planner checks |
| R1-27 | 34-08, 34-09 | LOW | Codex | The rack and the save belong to FOUND-23, not DATA-19. Correct frontmatter, truths and the ROADMAP line. | confirmed (REQUIREMENTS.md:12-13) |
| R1-28 | 34-08, 34-09 | MEDIUM | Codex, SubQ | Untyped builders survive typecheck: `tests/persistence/save.test.ts:34-38,73-85,345,370`, `tests/persistence/autosave.test.ts:364-437`, `format6Docked` and `format6InFlight` in `save-v7.test.ts:351-381`. Name them, and keep the old formats' numeric count in the format-6 builders. Rename the title at `flight-start-parity.test.ts:430`. | planner checks |
| R1-29 | 34-09 | MEDIUM | Codex | Three plain missiles are the new-game default, so a reader that returns the default passes the browser case. Seed a mixed rack in a distinctive order, load, save again and read the stored list; compare the restored rack with the input in the property test. | planner checks |
| R1-30 | 34-09 | LOW | Codex | The 60 % rule uses the wrong limit: the spec sets 360 s (`tests/e2e/save-load.spec.ts:49`). | confirmed |
| R1-31 | 34-11 | MEDIUM | Codex | Validate and test the exact map from record key to equipment key and E.C.M. response, and refuse a template record; two keys and two distinct types also allow a swap. | planner checks |
| R1-32 | 34-06, 34-11 | LOW | all | Wrong reading lists: the missile AI is `O/Resources/AIs/oolite-missileAI.js` (response at 88-105), the fallbacks are in `O/Resources/Scripts/oolite-priorityai.js:5753-5768`; `oolite-missile.js` and `oolite-ecm-proof-missile.js` do not exist. Correct the "differ only in" truth of 34-11 (names, keys and mesh numbers differ too). Record Oolite's rule for a plume z scale outside 0.5 to 2.0 in the exhaust doc or refuse such a value. | confirmed (paths) |
| R1-33 | 34-06 | LOW | Fable | Say which purpose draws the choice of the missile at an NPC launch (`ShipEntity.m:10556-10722`): `missilelaunch` or a fifth one. | planner checks |
| R1-34 | 34-12 | MEDIUM | Codex, DeepSeek | The records only say `like_ship`; the values are authored in the templates. The test's own reader walks the chain to the nearest authored value, `is_template` excluded, with a child override case. | confirmed (`shipdata.plist:4410-4417`) |
| R1-35 | 34-12 | MEDIUM | SubQ | `src/sim/npc/stats.ts` is listed without a change. Remove it, or say what changes and why it is no consumer. | planner checks |
| R1-36 | 34-12 | LOW | SubQ | `missile_role` and `missile_load_time` need a refusal message of their own; the present one speaks of the steering port. | planner checks |
| R1-37 | 34-13 | MEDIUM | Codex, SubQ | Check the missile assets in the traffic-on request list too (`tests/e2e/traffic.spec.ts:585-621`), and name the four textures instead of "any two". | planner checks |
| R1-38 | 34-13 | MEDIUM | Codex | The remote wrapper sends committed HEAD only, so an uncommitted mutation never reaches the browser; and the list reporter prints no annotations. Give a way that works for both. | confirmed (wrapper) |
| R1-39 | 34-13 | LOW | Opus, SubQ | Nothing imports the loader, so no chunk exists whose name could be taken. Drop the chunk pattern here and give it to the first consumer (Phase 35) in the seams guard. | planner checks |
| R1-40 | 34-04 | LOW | Codex | The repair guard checks that calls exist, not the order of later writes. Say what it does, and update its synthetic example (`world-record-repair.test.ts:120-125`). | planner checks |

### Declined

- **SubQ, 34-11, `weapon_energy` 4500 (unconfirmed):** `weapon_damage` of a missile is read only by the old AI method at
  `ShipEntity.m:7674`; the scripts deal their damage through `dealEnergyDamage` (`OOJSShip.m:2227-2264`). The plan is right to
  leave it out with a note.
- **Codex, LOW, on V8:** outvoted 3 to 2. The cells lie in files this phase changes, and Task 3 is the only place where they are
  checked. Cells into other files stay a todo.

## Round 2 (the diff `3c20d4c9..944a05ee`)

Same five reviewers, brief `.review-diagnostics/20261223-round2/brief.md`. Codex ran `gpt-6.2-sol` at `high`, because the round
is narrow; it took 22 % of the 5-hour window and 4 % of the weekly one. Verdicts: Opus, Fable, SubQ and DeepSeek NON-BLOCKING;
Codex BLOCKING on one test assertion (R2-1), which three of the others did not see as blocking. By the majority rule nothing
blocks; every finding is cheap and is applied.

| Id | Plan | Severity | By | Finding and what has to become true |
|---|---|---|---|---|
| R2-1 | 34-06 | MEDIUM | Codex (HIGH), Opus | `tests/sim/ai/priority-params.test.ts:307-311` expects length 64 for every array param; `msl` has 2. The action names this assertion (exact tuple for `msl`, 64 for the others) and `read_first` covers lines 240-315. |
| R2-2 | 34-06 | LOW | DeepSeek | The action also names `expect(MAX_PRIORITY_PARAM_KEYS).toBe(30)` at `:86`. |
| R2-3 | 34-06 | LOW | Opus | The `WRITERS` row of `setLaunchAdjust` writes true for every generated value, because `priority-state.property.test.ts:363-383` expects each write to change the entries. |
| R2-4 | 34-06 | MEDIUM | Codex | The omission of `msl` at its defaults holds on every write path (`writeEntry`, `writeSlot`, `writeState`, `src/sim/ai/priority/state.ts:493-524,655-697`), in one place, with the other keys as they are. |
| R2-5 | 34-04 | LOW | Fable, Codex, SubQ, DeepSeek | The counter is `world.store.nextId` (`src/sim/world/sanitize.ts:1402`), not `world.nextId`. |
| R2-6 | 34-05 | LOW | Fable, Codex, SubQ | "Only a load sets it to 0" is false: a missile purchase does too (`PlayerEntity.m:9307-9309`), and the first mount (`:5215`). |
| R2-7 | 34-05, 34-06 | MEDIUM | Fable, Codex, SubQ, DeepSeek | Clearing the active pylon and a running E.C.M. at a dock diverges from Oolite; the choice stands (a docked session equals its reload). The messages of seams rule (f) say that Phase 36 (`activePylon`) and Phase 37 (`ecmTicksLeft`) owe the FIDELITY row "cleared at docking, Oolite keeps it" with their first writer, and 34-05 names both phases. |
| R2-8 | 34-05 | LOW | Fable | The death of the player drops the locks as well: `killPlayer` clears the ident lock for that reason (`src/sim/combat/death.ts:96-99`). |
| R2-9 | 34-05 | LOW | Fable | `pylonTargets` gets one canonical length, as the target memory has, so that one state has one hash text. |
| R2-10 | 34-05 | LOW | DeepSeek | The jump cell of `injectorsOn` cites the key poll in `PlayerEntityControls.m`, not a jump. Cite the jump code or drop the citation. |
| R2-11 | 34-09 | MEDIUM | Codex, SubQ, DeepSeek | The browser case waits for a new committed save revision before it reads the rack (`save-load.spec.ts:445-456`), and cites the manual-save case (`:349-430`), not `:708`. |
| R2-12 | 34-09 | LOW | DeepSeek | Say outright that the title at `flight-start-parity.test.ts:430` is renamed. |
| R2-13 | 34-13 | LOW | DeepSeek | `--reporter=json` stands inside the quoted `npx playwright test` command, and the JSON is cut out of the build output. |
| R2-14 | 34-14 | LOW | Codex | The companion check asks for the proven class `trader mother` by name and for numeric floors. |
| R2-15 | 34-14 | LOW | Codex | `goldens.check` and `fixtures.check` are compared with fresh output, as `content-goldens.check` is. |
| R2-16 | 34-14 | LOW | DeepSeek | The `r1` rows of GATE.md are checked too. |

## Round 3 (the diff `42f052db..74f48a63`)

Same five reviewers, Codex `gpt-6.2-sol` at `high` (narrow round), brief `.review-diagnostics/20261223-round3/brief.md`. All five
verdicts are NON-BLOCKING and all call R2-1 to R2-16 closed, so the review loop ends here. The remaining findings are applied with
one-line edits:

| Id | Plan | Severity | By | Finding and disposition |
|---|---|---|---|---|
| R3-1 | 34-12 | MEDIUM | Opus | 34-05 now changes `src/sim/combat/death.ts`, which FIDELITY row E-180 cites, but the cell table had no row for it. Applied: the row is added, 67 cells in ten files. A comparison of all files the plans change with all files FIDELITY cites shows no other gap. |
| R3-2 | 34-05 | LOW | Codex, Fable | A blank pylon list of a wrong length matched two repair rules. Applied: a blank list of any length means absent and counts no repair. |
| R3-3 | 34-07 | LOW | Fable | The fresh comparison of the content goldens would fail on any rerun after wave 8. Applied: only goldens and fixtures are compared fresh; `fails_when` follows. |
| R3-4 | 34-06 | LOW | Fable | "The two places that do so today" was inexact. Applied: "that can store `msl`". |
