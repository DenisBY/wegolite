# Phase 25 — Cross-AI plan review, round 1 (plans at 5a212093)

Reviewers: opus, fable, subq-savant-1.4, deepseek-v4.1-flash, nemotron-3-ultra. step-5-preview timed out after 90 minutes
without a report. Raw reports: `.review-diagnostics/20261208-round1/` (untracked).

Verdict: BLOCKING. The orchestrator read the cited source before triage; an item is marked "reported" where it did not.
Votes: Q1 to Q4 (technical) and Q5 to Q9 (the owner's divergences D-03 to D-08) are "agree" from all five reviewers.

## Actionable findings (incorporate each, or record a disposition in the plan)

### HIGH

1. **The station script reads the raw alert level (25-06, 25-12, 25-13, RESEARCH Q2)** — opus, fable, subq.
   `OOJSStation.m:250-251` returns `alertLevel`. Only `increaseAlertLevel()` and `decreaseAlertLevel()` test the engine's
   computed condition (`:540`, `:557`; `ShipEntity.m:12868-12877`; `StationEntity.m:1110-1113`). The plans give the script
   the computed value. Consequences: an offence would take a green station only to yellow; a yellow station with a target
   would count as in combat (`conditionInCombat`); a red station without a target would not, so the decay is wrong. The
   traces would be recorded through the same wrong host, so the replay could not show it.
   Fix: the host and the view for id 3 answer the raw level; the two alert methods and the responder's equivalent keep the
   computed gate; `hasHostileTarget` stays. Correct RESEARCH Q2 (the paragraph on the alert quirk and the decay line) and
   the truths of 25-06, 25-12 and 25-13: re-derive the decay from `behaviourStationLaunchDefenseShips` and the calm
   entries, do not copy a reviewer's figures. Add scenarios: red without a target; yellow with a target after a distress
   call. 25-02's probe states the expected first value (1).
2. **The scripted station needs `checkScanner` and `launchPatrol` (25-06)** — deepseek, subq. `scan` records a miss for an
   entity without `ship` (`tools/ai-harness/ai-host.ts:787-791`), and `oolite-stationAI.js` reaches both. Model the scan
   from the station's position and range; record the launch calls as calls answered from scenario facts.
3. **The station role arrives before its fixtures (25-04)** — subq. `tests/oracles/ai/ai.self.test.ts:297-307` wants every
   manifest draw site drawn and none "unreached". Either add the station role in 25-06, or give the sites an explained
   open status that 25-06 closes. No commit may leave the suite red.
4. **New comms keys break an existing property (25-01)** — subq. `tests/ui/comms-text.test.ts:231` expands every compiled
   key and refuses brackets; `src/ui/comms-text.ts` has no `|dcr`. Put the test, the expander (if it changes) and
   `tests/ui` into Task 1's files and verify command.
5. **The law tables do not belong into `PRIORITY_TABLES` (25-07)** — subq. It has four members
   (`src/sim/ai/priority/engine.ts:121-126`). Wire the tables where `trees.ts` and the reachability guard read them, and
   change the acceptance grep to a real consumer.

### MEDIUM

6. **Marks written by scripts have no class filter (25-03, 25-04, 25-06, 25-09, 25-13)** — opus, fable.
   `setBounty(value, reason)` reaches `setBounty:withReasonAsString:` (`ShipEntity.m:7118`), which filters nothing. The
   filters are in `setBounty:withReason:` (`:7102`) and `markAsOffender:` (`:11832`). Let each write follow its Oolite path:
   7, 15 and the station's 8 for any ship; the standard handler's `bounty |= 8` through the property setter's rule; 64, 96
   and the kill path through `markAsOffender:`. Add a station scenario with a police attacker.
7. **Defence targets are not only marked offenders (25-12, 25-13)** — deepseek. Oolite adds an unmarked pirate as a
   defence target (`oolite-priorityai.js:6013-6019`), capped at `MAX_TARGETS` 24 (`ShipEntity.h:38`). Say that `marks` is the
   station's defence-target list, whatever the ship's bounty, with Oolite's cap (the format bound is 32), or give it an own
   field.
8. **The station's attacked event (25-13)** — deepseek. Name who posts it. Two hits of one tick: Oolite handles the event
   inside the hit, so the second hit already has a target. Deliver it inside the hit, or record the divergence with a row
   and a case.
9. **The mark of 64 or 96 (25-13)** — deepseek. 96 when the attacker's status is already at least 64
   (`StationEntity.m:1135-1141`). State the rule; add 128 -> 224 and 7 -> 71.
10. **Group 3 after the patrol died (25-12, 25-14)** — deepseek. `pruneEmptyGroups` drops the record and `addGroupMember`
    refuses a join without one. The launch must create it again; add the case.
11. **Group 3 in the codec (25-12)** — subq. `parseGroups` reads ids and leaders from `FIRST_DYNAMIC_ID` and starts its
    ascending check at 100. Name the place.
12. **A ship that flees from the player is hostile on the scanner (25-16)** — deepseek. `FLEE_TARGET` is in Oolite's list
    (`ShipEntity.m:6398`) and in `alert.ts:65`. Correct the case.
13. **Authority order (25-11)** — subq. `findEntitiesMatchingPredicate` returns distance-from-player order
    (`Universe.m:5869`), and the first officer's mark changes what the second reads. Port that order, ties by id.
14. **The broadcast's inputs (25-11)** — subq, fable. `postHitReaction(world, hit)` has neither the player's status nor the
    events, the registry or the step facts. Name the signature change and its callers.
15. **The escort status draw is lost (25-10)** — subq. `invoke` (`src/sim/world/step.ts`) writes `entity.rng.ai` back after
    the call. Draw with the context's random and pass the value, or use a stream that `invoke` does not write back.
16. **`kill.property.test.ts` throws on symmetric credit (25-01)** — subq. Rewrite `recordEvents` and `mutualKillsOf` to
    D11's rule and keep the floors.
17. **Owner filter (25-01)** — subq. Oolite skips only the payment for the owner's laser kill and still sends
    `shipKilledOther` (`ShipEntity.m:11560`, `:7740-7765`). Filter the settlement, not the event's killer; check E-301.
18. **The probe (25-02)** — subq. `stationLaunchedShip` goes to the station's own scripts only (`DockEntity.m:855`): attach
    the handler there or poll a count. Set the player's bounty to 0 before the station part.
19. **The shared mark rule (25-03)** — subq. 25-01 exports it from `legal-status.ts`, or 25-03 lists `kill-credit.ts`.
    Follows item 6.
20. **`ELSEWHERE` (25-04)** — subq. `trees.replay.test.ts:495-510` pins the families; add each in the task that creates its
    folder, with the pin.
21. **`CORE_PORTS` (25-07 Task 3)** — subq. Add `tests/guards/ai-reachability.test.ts` to the task.
22. **The D2 row (25-13)** — subq. The clause "no defence ships, no full ..." is replaced, not followed by an amendment.
23. **Cadence (25-15, VALIDATION)** — subq. The driver is in `tests/sim/world/ai-cadence.test.ts`; name that file in the
    task, the verify command and VALIDATION.
24. **The docking branch (25-16)** — subq. Write Oolite's branch into the action: the aegis shortcut only for a status up to
    50, otherwise a station inside scanner range (`PlayerEntityControls.m:4683-4711`).
25. **The fine from end to end (25-15, 25-16 or 25-18)** — opus, fable. One test: a patrol marks the player for fines
    through `stepSim`, a manual docking follows through the real router, credits, status and the save change. Also one
    automated case "shoot a clean trader in sight of a patrol, become an Offender" in the real session, if 25-11's
    `stepSim` case does not already prove that join.

### LOW

26. 25-14: the defence-ship script sets no leader role (opus). 25-14: name the 2 s retry write at the entity cap (deepseek).
27. 25-18: a third launch press during the pre-roll shows no warning and starts no second launch (opus).
28. 25-06: name the recording command; 25-04 and 25-06: the last gate runs the harness suites with `OOLITE_SRC` (fable).
29. 25-03: `launchReset` must not clear the fines mark, K3 (fable).
30. 25-10 Task 3: say which mark the scenario seeds by hand (fable).
31. 25-16: Oolite writes "Red Alert!"; only the device's name changes (fable).
32. 25-07: the entity field is `odometer`; `distanceTravelled` is the view's method (deepseek).
33. CONTEXT: the number of folded todos (fable).

## Dispositions by the orchestrator

- **Plan size** (nemotron, fable, the plan checker): not split. Fifteen plans of Phases 23.1 and 24 had estimates from 140k
  to 210k, and their summaries report no executor that ran out of context. The planner may still split where a fix of this
  round makes a plan grow.
- **nemotron H2 to H5**: rejected. 25-13 edits `offence.ts`; 25-14 already counts at queueing; the frozen acceptance
  thresholds are intended; a missed call site of 25-03 fails the typecheck.
- **nemotron M1**: the header-only proof of 25-04 is a one-time comparison; item 28 adds the standing byte-for-byte rerun.
  **M2**: 25-07 is held by the replay, its use follows in 25-10 and 25-15. **M3**: 25-12 already has tagged fields.

---

# Round 2 (replan at 7b35ebbc)

Reviewers: deepseek (BLOCKING), subq (NON-BLOCKING), nemotron (NON-BLOCKING). step-5-preview, fable and opus had not reported when
the fixes were made; fable and opus read the corrected plans in round 3. Raw reports:
`.review-diagnostics/20261208-round2/` (untracked).

## Fixed (read in the source by the orchestrator)

- **R2-1 HIGH, the calm station (25-06, 25-13, RESEARCH Q2)** — deepseek, subq. `conditionScannerContainsPatrol` is defined
  nowhere in Oolite, so the patrol entry is unconditional, a calm evaluation scans once, and the traffic entry is never
  reached. Truth, scenarios, the port's calm step and the manifest statuses follow; the Phase 26 todo says it too.
- **R2-2 MEDIUM, the pirate-only pin (25-04)** — deepseek. The filter asks for at least one pirate role and neither trader nor escort, so the 45 stays
  (the first wording, "all pirate roles", was wrong; see R3-1).
- **R2-3 LOW, `unreached` (25-04, 25-13)** — deepseek, subq. The two assertions that refuse it name their exceptions.
- **R2-4 LOW, a friend's hit on the station (25-13)** — deepseek. It also skips the broadcast and the event.
- **R2-5 LOW, the energy clause of the computed alert (25-06, 25-13)** — subq. Stated; it never holds in Wegolite.
- **R2-6 LOW, the police refusal of the distress mark (25-03)** — subq. Only a direct case shows it.
- **R2-7 LOW** — subq: the stale remark on PATTERNS (25-07), an unreachable case at the group cap (25-14). deepseek: two
  acceptance lines on markers (25-15, 25-16).

## Rejected

- deepseek, ident lock (25-16): Oolite also loses the lock beyond scanner range (`PlayerEntity.m:3595-3603`). Wave 4 sharing
  FIDELITY.md: 25-07 does not touch it. The grep in 25-01 stays: the cases of the task prove the rule, the grep only that the
  old assertion went.
- nemotron: the station judging its own case (the handler returns for `this.ship == victim`); police without an AI (the plan
  has the case); the cap of 24 in the codec; the raw alert in the host; the leader-role pin; the two LOWs.

---

# Round 3 (corrections at 09dd822d)

Narrow review of the corrections: nemotron (NON-BLOCKING, no new finding), deepseek (BLOCKING). subq (NON-BLOCKING) read the same version; its four findings were already fixed by 0056a833.

- **R3-1 HIGH, the pirate-only filter (25-04)** — deepseek. Law roles share some of the 45 functions, so "all pirate roles" would
  drop them. Fixed with the filter above; checked on the committed manifest: each of the 45 has a pirate role.
- **R3-2 MEDIUM, stale texts** — deepseek. The traffic entry in the port table and inventory of RESEARCH, and the reason in
  D-02 ("when it sees none" is "when its group has none"; the owner's decision itself does not change). Fixed.
- **R3-3 LOW** — deepseek. The group cap in 25-14 (action and ledger agree now); the library pin in 25-06 is dropped, because
  that suite does not read Oolite's tree. Fixed.

## Full re-review of the replan (4a39e53e..0056a833) by fable and opus

Both BLOCKING, without a HIGH: one MEDIUM each that execution would not have shown. All round 1 findings are solved, except for the case of R3-5. step-5 read the replan 7b35ebbc (NON-BLOCKING); its report came after its time limit. Each finding below was read in the source; no test was run.

- **R3-4 MEDIUM, the station in its group's member list (25-12)** — opus. `groupMemberIdsOf` was in no file list, and a ship's alert reads it directly, so a patrol beside its fighting station would have stayed yellow. Fixed: the helper is the one place, with a case in `view-alert.test.ts`.
- **R3-5 MEDIUM, green with an old target (25-06, 25-13)** — fable, step-5. The row of RESEARCH Q2 had no trace and no case. Fixed: three scenarios and the cases.
- **R3-6 MEDIUM, the station replay (25-13, 25-06)** — opus. The recorded draws and the accuracy had no way into the responder, and the scripted station had no `accuracy`. Fixed with a context argument and the fact.
- **R3-7 LOW, a police launch without a target wakes the station (25-13, 25-14)** — fable, opus. Fixed.
- **R3-8 LOW, the station's own help request comes back to it (25-13)** — opus. Fixed, with both sides of `postHelpRequest`.
- **R3-9 LOW, the dockings at the police cap (25-14)** — fable. Fixed.
- **R3-10 LOW, `ensureStationGroup` at every blocked tick (25-14)** — fable. Fixed: only when the launch block does not lie ahead.
- **R3-11 LOW, checks (25-04, 25-13, 25-14)** — opus, fable. The pin at `oolite-priorityai.js:998:12`, `ai-reach.test.ts`, the manifest rerun over the pinned tree, and two counts of a common word. Fixed.
- **R3-12 LOW, the place and the helper of the police reset (25-03)** — step-5. Fixed.
- **R3-13 LOW, the wording of the yellow row (RESEARCH Q2)** — fable. Fixed.

Not taken from step-5: the way down from red (the plan already says what the finding asks for), the 63-point branch (25-09 has its row), the count of `checkScanner` files, the `ELSEWHERE` counts (the pinned key list already fails on drift), a case for a launch without a group record (unreachable), and the witness note in 25-02 (the placement covers it).

# Round 4 (corrections at 6d08df42)

Narrow review: nemotron, deepseek and subq, all NON-BLOCKING.

- **R4-1 MEDIUM, the station's target is invisible to the AI (25-12)** — subq (as LOW; raised by the orchestrator, because no planned case would show it). `targetOf` reads `view.ship`, which a static does not have, so a ship would dock at the station that targets it and a patrol would not join its station's fight. Fixed with `stationTarget()` and two cases.
- **R4-2 MEDIUM, `groupLeader(3)` (25-12)** — subq, deepseek. The behaviour asked for it, the action did not name it. Fixed.
- **R4-3 LOW, the hit on the station (25-13)** — deepseek. The target is not set before the attacked event, and the target is lost once, without asking the port. Fixed.
- **R4-4 LOW, one source of the station's accuracy (25-12, 25-13)** — deepseek. Fixed with `stationAccuracy(world)`.
- **R4-5 LOW, texts** — deepseek, subq. The fixture count in the SUMMARY of 25-06, Q1 of RESEARCH, the docs of `postDistress`, of the group members and of `launched`. Fixed.

Not taken: the explicit code for `groupMemberIdsOf` (nemotron; the action already names it), and the group record built every tick while the slot is occupied (subq; an occupied slot moves the launch block 2 s ahead, `departure.ts:958-959`).

## fable and opus on 264b72cb

opus NON-BLOCKING, fable BLOCKING (R4-6). Neither found an error in the corrections of rounds 3 and 4 against Oolite, except R4-9. Read in the source by the orchestrator; no test was run.

- **R4-6 MEDIUM, the recorded station stands outside its own group (25-04, 25-06)** — fable. The host builds a group from the facts as they stand, so a police fixture could replay green against a group without the station, while the world lists it first. Fixed: the station is the first ship, the host refuses another group, and the distress trace shows the returning help request.
- **R4-7 MEDIUM, `stationTarget()` came four waves too late (25-07, 25-12)** — fable, opus. The interface, `targetOf` and the replay view are in 25-07 now; 25-12 fills the real view.
- **R4-8 MEDIUM, `hasHostileTarget` of the scripted station was a fixed fact (25-06)** — opus. Fixed: computed from the target and the raw level.
- **R4-9 LOW, the hit without a live target (25-13)** — fable. It clears no defence target, and its event has no target. Fixed.
- **R4-10 LOW, the responder's context (25-13)** — both. It reads ships through the view, one random source serves the whole tick, the start of the script is a named exclusion, and the help request is drained after the station's evaluation. Fixed.
- **R4-11 LOW, the target switch (25-06, 25-13, RESEARCH)** — opus. The draw also happens when the old target aims at nothing. Fixed.
- **R4-12 LOW, the player role of a ship in group 3 (25-04, 25-07, 25-12)** — fable. Taken from the station without a draw. Fixed.
- **R4-13 LOW, the station's status and the scan test (25-14), `view.test.ts` (25-12)** — opus. Fixed.

# Round 5 (corrections at 9357ab12)

Narrow review: deepseek (NON-BLOCKING), nemotron (BLOCKING, not upheld: both of its MEDIUM findings report code as missing that 25-07 and 25-12 tell the executor to write).

- **R5-1 MEDIUM, the scripted station's own group (25-06)** — deepseek. The host gives a group only to an entity with a ship fact. Fixed: an optional `group` in the station facts.
- **R5-2 LOW, the start draw of the station is at `:1184` only (25-13)** — deepseek. Fixed.
- **R5-3 LOW, two docs and the case of the station in the group (25-14)** — deepseek. Fixed.

subq read 9357ab12, fable and opus e4c1a7b8, all NON-BLOCKING: no HIGH, and every finding would show itself in execution. step-5 read e4c1a7b8 too (NON-BLOCKING).

- **R5-4 MEDIUM, what a ship reads of a station in its group (25-04, 25-06, 25-07)** — opus. `group`, `maxSpeed`, the threat answer and `primaryRole`. Fixed; the `group` fact of R5-1 is in 25-04 now.
- **R5-5 LOW, the help request in the responder's context (25-13)** — opus, fable. Fixed.
- **R5-6 LOW, the second replay view (25-07)** — opus, fable. Fixed: `viewAt` falls through for a station.
- **R5-7 LOW, the refused groups (25-04, 25-06)** — subq, fable. Every group with a station that does not lead it, and a scripted station without a group. Fixed, with the test file.
- **R5-8 LOW, file lists and texts (25-01, 25-07, 25-12, 25-13)** — subq, fable. Fixed.
- **R5-9 MEDIUM, the default of the station's random source (25-13)** — step-5. About 60 test files call the two steps directly. Fixed: optional, with the same fork.
- **R5-10 LOW, the causes of the re-pin (25-12) and the status of the fakes (25-14)** — step-5. Fixed.

Not taken: the FIDELITY rows of the two cut entries (step-5; Task 3 of 25-13 writes them).

# Round 6 (corrections at 307f54c4)

Narrow review: nemotron (no new finding) and deepseek, both NON-BLOCKING. The plans are ready for execution.

- **R6-1 LOW, the group rule from the station's side (25-04)** — deepseek. Fixed.
- **R6-2 LOW, `read_first` and the help request of Task 1 (25-13)** — deepseek. Fixed.
