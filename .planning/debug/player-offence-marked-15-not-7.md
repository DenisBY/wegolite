---
status: diagnosed
trigger: "player-offence-marked-15-not-7: Firing on a clean trader in sight of police makes the player an Offender with status 7 (seen by police); F5 shows Offender (7). Actual: Offender (15)."
created: 2026-12-10T10:00:00Z
updated: 2026-12-10T11:00:00Z
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
  status: diagnosed
---

## Current Focus

bug_class: Bohrbug (deterministic sim; reproduced in the Node twin every run)
hypothesis: CONFIRMED H1: 15 = 7 (seen by police) | 8 (distress call answered by the police), both Oolite-faithful; the UAT expectation "Offender (7)" is wrong for a scene with a clean trader that sends distress calls. The missing police comms line is the recorded E-303 comms throttle (tick-0 windows after a Continue), a separate cause
test: done (legal-status write trap in the Node twin; start-tick A/B for the comms)
expecting: n/a
next_action: return ROOT CAUSE FOUND to the orchestrator (diagnose only)
reasoning_checkpoint:
  hypothesis: "The player's legal status becomes 15 because two faithful writers run in the same tick: the police mark 7 on offenceCommittedNearby, then the hit trader's distress call reaches the police and standard_distressMessageReceived ORs 8"
  confirming_evidence:
    - "Twin trap: tick 90, 0 -> 7 with stack through standardOffenceCommittedNearby (responses.ts:702); 7 -> 15 with stack through standardDistressMessageReceived (responses.ts:611)"
    - "Oolite pin 7437f22 runs the same chain: oolite-traderAI.js:34 sendsDistressCalls, oolite-policeAI.js:34-35, oolite-priorityai.js:5038-5059 `aggressor.bounty |= 8`, ShipEntityAI.m:683-735 delivery to crewed scanned ships, PlayerEntity.m:5993-6007 sets legalStatus"
    - "25-RESEARCH.md:425 worked values: one seen shot 7; then 7 | 8 = 15"
  falsification_test: "A write of 15 through standardShipBeingAttacked/attackedPolice, or Oolite code that keeps the distress call or the | 8 away from the player; neither was found"
  fix_rationale: "No law code change: correct the UAT/verification expectation to Offender (15) (or test 7 with a scene without a distress-sending victim). Comms: either accept E-303 and fire after 60 s in the check, or revisit E-303 so a fresh AI is never held back, as in Oolite"
  blind_spots: "Not run against real headless Oolite (tools/oolite-reference); the Oolite reading rests on source. The browser run was not re-instrumented; the twin uses the same restore, populate and driver path"
  candidate_causes:
    - "code: shipAttacked delivered to unhit police (eliminated)"
    - "code: distress response marks 8 (confirmed, faithful)"
    - "data/spec: UAT expectation omitted the distress path (confirmed)"
    - "environment: Continue restarts the tick at 0, so E-303 drops the comms (confirmed, separate symptom)"
  and_gate: "yes: 15 needs both the seen-by-police mark and the distress-call mark; the missing comms need both the tick-0 window rule (E-303) and a burst within 60 s of the Continue"

## Symptoms

expected: A short laser burst at a clean trader (bounty 0) with a police group 5.7 km away marks the player with `bounty | 7` ("seen by police", oolite-priorityai.js:5123-5175 offenceCommittedNearby). F5 should read "Offender (7)". Police comms (oolite_offenceDetected) should appear on the HUD.
actual: F5 reads "Offender (15)" (owner confirmed in UAT; orchestrator reproduced 3 times in GPU Chromium, including a 0.4 s burst). 15 is OFFENCE_ATTACKED_POLICE (src/sim/law/legal-status.ts:55), whose only writer is the shipAttacked response of a police ship with oolite_flag_markOffenders (src/sim/ai/priority/responses.ts:239). Police were 5.7 km away and off the line of fire. No police comms line seen on the HUD.
errors: None reported
reproduction: UAT Test 2. Galaxy 0 Rarere (g0-s119), epoch 0, `?test=1&traffic=1&ai=1`, in-flight save v6 at position [-6169.879412651062,-40106.13257884979,-12597.038212465122], orientation identity, fore pulse laser. Trader 105 (python, bounty 0) 1.5 km ahead along -z; police group (127, 129, 130 and a fourth) 5.7-6.9 km from the trader. Wait ~1.5 s, hold KeyA 0.4 s. Police turn policeHostile within 0.5 s; F5 reads Offender (15).
started: Discovered during UAT 2026-12-10 at HEAD 4e703c3b

## Eliminated

- hypothesis: H2: a police ship received shipAttacked(player) without being hit (help request, group broadcast, station responder, offence broadcast or distress call delivering shipAttacked) and wrote 15 through standardShipBeingAttacked's markOffenders branch (attackedPolice)
  evidence: the twin's legal-status trap saw exactly two writes, 0 -> 7 from standardOffenceCommittedNearby and 7 -> 15 from standardDistressMessageReceived; no write came through standardShipBeingAttacked or with offence "attackedPolice"
  timestamp: 2026-12-10T10:42:00Z

## Evidence

- timestamp: 2026-12-10T10:05:00Z
  checked: .planning/debug/knowledge-base.md (2 entries)
  found: no match (entries are docked F-keys and sun corona)
  implication: no known pattern; investigate from scratch

- timestamp: 2026-12-10T10:08:00Z
  checked: src/sim/law/legal-status.ts
  found: OFFENCE_SEEN_BY_POLICE = 7, OFFENCE_ATTACKED_INNOCENT = 8, OFFENCE_ATTACKED_POLICE = 15; markOffender ORs bits. 7 | 8 = 15.
  implication: "Offender (15)" does not prove the attackedPolice path; 15 is also the OR of seen-by-police (7) and attacked-innocent (8)

- timestamp: 2026-12-10T10:10:00Z
  checked: writers of "attackedInnocent": src/sim/ai/priority/responses.ts:595-615 standardDistressMessageReceived
  found: a police ship (treeFlag listenForDistressCall) within SCANNER_RANGE of the aggressor marks it with 8 on distressMessageReceived; the trader's shipAttacked response calls broadcastDistressMessage when its tree has sendsDistressCalls (responses.ts:250)
  implication: a second writer exists that, combined with 7, gives 15

- timestamp: 2026-12-10T10:14:00Z
  checked: Oolite (pin 7437f22) Resources/Scripts/oolite-priorityai.js:5038-5059 and :674-686; Resources/AIs/oolite-policeAI.js:34-35, oolite-traderAI.js:34; src/Core/Entities/ShipEntityAI.m:683-735 broadcastDistressMessageWithDumping; PlayerEntity.m:5993-6007 setBounty; OOJSShip.m:1340-1346 bounty setter
  found: Oolite does the same: the trader AI sets oolite_flag_sendsDistressCalls; the police AI sets listenForDistressCall and markOffenders; the trader's shipBeingAttacked calls this.broadcastDistressMessage() once (ltcache oolite_sentDistressMessage); the engine sends distressMessageReceived(aggressor, sender) to every crewed scanned ship within scanner range when the sender's bounty is 0 (gated only by messageTime > 2*randf()); the police response does `aggressor.bounty |= 8` when within scanner range; for the player the JS bounty setter goes to PlayerEntity setBounty:withReasonAsString:, which sets legalStatus directly
  implication: in Oolite the same scene also ends at legalStatus 7 | 8 = 15, unless the distress call is held back by messageTime

- timestamp: 2026-12-10T10:16:00Z
  checked: Oolite communicate (oolite-priorityai.js:339-403, lastCommSent/lastCommHeard = 0 at :58-59) vs src/sim/ai/priority/comms.ts:231-266 and state.ts:960-973 (ticks, 0 for never)
  found: police announce with communicate("oolite_offenceDetected", attacker, 4): priority 4 is held back within 60 s of the last send or receive. Oolite compares clock.adjustedSeconds (~1.8e11 s) to 0, so a fresh AI is never held back; Wegolite compares view.tick/120 to tick 0
  implication: if the world tick starts near 0 at the Continue, every priority-4 (and 2/3 within 10 s) message is suppressed for the first 60 s: candidate cause of the missing police comms line (to verify in the twin)

- timestamp: 2026-12-10T10:42:00Z
  checked: Node twin /tmp/offence15/twin.test.ts (death-twin pattern: parseSave of the UAT save, restoreFromSave, combatFromSave, restoreWorldAnchor epoch 0, createSystemPopulate with the AI flag, trafficContent with autoAi and roleCategories, createSimDriver; ?test=1&traffic=1&ai=1&clock=manual); accessor trap on combat.standing.legalStatus logging every change with its stack
  found: world matches the symptoms (trader 105 python CLASS_NEUTRAL bounty 0 at 1500 m ahead; police 127-130 of group 127 at 5.9-9.1 km). Firing the fore pulse laser at tick 90 (one hit, 15 dmg on 105): two writes in the same tick. (1) 0 -> 7 via broadcastOffence -> deliverAiEventNow -> standardOffenceCommittedNearby (responses.ts:702) -> ctl.markOffender "seenByPolice". (2) 7 -> 15 via resolveShots -> drainAiEventsNow -> deliverAiEvent -> standardDistressMessageReceived (responses.ts:611) -> ctl.markOffender "attackedInnocent" (8). Final legalStatus 15. No write through standardShipBeingAttacked/attackedPolice.
  implication: H1 confirmed, H2 eliminated. "Offender (15)" is 7 | 8, not OFFENCE_ATTACKED_POLICE.

- timestamp: 2026-12-10T10:43:00Z
  checked: same twin run, every SimEvent
  found: event kinds over 600 ticks: massLockChanged, laserFired, shipHit, legalStatusChanged. Zero commsMessage events, although the police turned on the player and fired from tick 379 on.
  implication: the police offenceDetected line (priority 4), the trader's makeDistressCall (priority 2) and newAssailiant (priority 3) were all held back by communicate's windows; consistent with lastCommSent/lastCommHeard = tick 0 and a Continue that restores at tick 0

- timestamp: 2026-12-10T10:44:00Z
  checked: twin fired at tick 0 (run3)
  found: hit at tick 1 marks nothing: the police AIs have not started (no handler set yet), so offenceCommittedNearby is not handled
  implication: side observation, not this bug: the scene needs the first thinks before the law reacts; the browser burst at ~1.5 s is past that

- timestamp: 2026-12-10T10:50:00Z
  checked: Oolite ShipEntity.m messageTime writers (:2224-2227 decay, :12322 and :12394 set 6.0 only when a message goes to the player); OOJSPlayerShip.m:271 (PlayerShip prototype is JSShipPrototype, no own "bounty"); Wegolite src/sim/world/requests.ts:185-216 postDistress and src/sim/ai/priority/comms.ts:390-398
  found: the trader has sent nothing before the hit, so messageTime is 0 and `0 > 2*randf()` never stops the call; player.ship.bounty is Ship's read/write property, so `|= 8` reaches PlayerEntity legalStatus. Wegolite's postDistress ports the same gates (messageTime from messageExpiryTick, the sender's own randf, scanned ships, sender bounty 0)
  implication: in Oolite this scene also ends at legalStatus 15; Wegolite's 15 is the faithful value

- timestamp: 2026-12-10T10:52:00Z
  checked: .planning/phases/25-police-legal-status-bounty-and-rating/25-RESEARCH.md:422-425, 25-CONTEXT.md:67, 25-VERIFICATION.md:65 and :186
  found: the phase research lists the `| 8` from a distress call and the worked values "one seen shot 7; then 7 | 8 = 15". "Offender (7)" in CONTEXT D-04 is the F5 format example. 25-VERIFICATION.md turned that example into the expected value of a scene that also contains the clean trader's distress call
  implication: the UAT expectation is wrong for this scene, not the code

- timestamp: 2026-12-10T10:55:00Z
  checked: twin with START_TICK=0 vs START_TICK=10000 (same save, same burst 90 ticks after the Continue); src/persistence/autosave.ts restoreFromSave -> initFlightState (tick 0); FIDELITY.md E-303
  found: START_TICK=0: zero commsMessage events. START_TICK=10000: at the hit tick, oolite-comms-offenceDetected from police 129, 130 and 128, and oolite-comms-makeDistressCall from trader 105; legalStatus still 0 -> 7 -> 15. FIDELITY E-303 records this as a divergence: Wegolite's comms windows count from tick 0 ("in its first 60 s no priority 4 one"), whereas Oolite's start at 0 against clock.adjustedSeconds and never hold a fresh AI back
  implication: the missing police comms line is not part of the 15; it is the recorded E-303 throttle (60 s for priority 4 after the session tick 0 of a Continue). Independent of the law writes

- timestamp: 2026-12-10T10:57:00Z
  checked: Oolite ShipEntity.m:12409-12413 receiveCommsMessage (synchronous doScriptEvent commsMessageReceived) vs Wegolite src/sim/world/comms.ts:151 (postAiEvent, queued)
  found: in the START_TICK=10000 run three police announce in the same tick. In Oolite the first police's commsMessage reaches the other police synchronously (noteCommsHeard), so their priority-4 offenceDetected is held back (recv < 60) and only one police line would show. Wegolite queues commsMessageReceived, so the later police have not "heard" when their offence handler runs
  implication: side observation (reasoned from source, not measured against real Oolite): with comms on, Wegolite shows up to one police line per police ship instead of one. Not part of G-25-2; no FIDELITY row covers it

## Resolution

root_cause: "Not a code defect in the law: the 15 is Oolite's own result, 7 | 8. The player's shot is seen by the police (offenceCommittedNearby, `| 7`, oolite-priorityai.js:5123-5176), and the clean trader's shipBeingAttacked response broadcasts a distress call (oolite_flag_sendsDistressCalls, :5379-5381 -> broadcastDistressMessage :674-686 -> ShipEntityAI.m:683-735), which every police ship within scanner range answers with `aggressor.bounty |= 8` (standard_distressMessageReceived, :5038-5059). The UAT expectation (25-VERIFICATION.md:65/:186, 'F5 shows Offender (7)') took the D-04 format example as the scene's value and left out the distress call; the phase research's own worked values say 7 | 8 = 15 (25-RESEARCH.md:425). Separately, the missing police comms line is FIDELITY E-303 (recorded divergence): Wegolite's communicate windows count from tick 0 and an in-flight Continue restarts the tick at 0, so for 60 s no priority-4 message (police oolite_offenceDetected) and for 10 s no priority-2/3 message (trader oolite_makeDistressCall) is sent; the UAT burst came 0.75-1.5 s after the Continue."
fix: (diagnose only; see suggested fix direction in the return)
verification: (diagnose only) Node twin reproduces the browser result deterministically: legalStatus 0 -> 7 -> 15 at the hit tick, no comms at session tick < 60 s; comms appear when the session tick starts at 10000
files_changed: []
