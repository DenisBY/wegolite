---
phase: 32
reviewers: [claude-opus, claude-fable, codex, opencode-subq, opencode-deepseek]
reviewed_at: 2026-12-19T23:20:00Z
plans_reviewed: [32-01-PLAN.md, 32-02-PLAN.md, 32-03-PLAN.md, 32-04-PLAN.md, 32-05-PLAN.md, 32-06-PLAN.md, 32-07-PLAN.md, 32-08-PLAN.md, 32-09-PLAN.md, 32-10-PLAN.md, 32-11-PLAN.md, 32-12-PLAN.md, 32-13-PLAN.md, 32-14-PLAN.md]
reviewed_commit: 6b0a7935
round: 8
models:
  claude-opus: "claude-opus-5-5"
  claude-fable: "claude-fable-5-2"
  codex: "gpt-6.3-astra (reasoning=high)"
  opencode-subq: "opencode-go/subq-savant-1.4-free"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
verdicts:
  claude-opus: "NON-BLOCKING (round 8); rounds 2-7 see body; was BLOCKING (round 1)"
  claude-fable: "NON-BLOCKING (round 8); rounds 2-7 see body; was BLOCKING (round 1)"
  codex: "NON-BLOCKING (round 8, gpt-6.3-astra high); rounds 2-7 see body; was BLOCKING (round 1)"
  opencode-subq: "NON-BLOCKING (round 8); rounds 2-7 see body; was BLOCKING (round 1)"
  opencode-deepseek: "NON-BLOCKING (round 8); rounds 2-7 see body; was BLOCKING (round 1)"
---

# Phase 32 plan review

<!-- gsd:plan-revision-conflicts:begin -->
## Plan-Revision Conflicts

<!-- gsd:plan-revision-conflicts:end -->

## Round 1 (plans at `c0fdc90c`)

All five reviewers received the same brief (`.review-diagnostics/20261219-round1/brief.md`); their reports are in the same
folder. Codex ran `gpt-6.3-astra` at `high` for the first time (owner request, 2026-12-18): it took about 51 % of the Codex
5-hour window and 8 % of the weekly one, about ten times what `gpt-6.2-sol` at `high` took in Phase 31, and it found the most
(37 findings, most of them confirmed, several found by no one else).

Two independent Opus verifiers checked every distinct finding against the plans at `c0fdc90c`, the Wegolite source and the
Oolite checkout at `7437f22`. Line numbers refer to those. `O/` is `/home/opencode/git/oolite`. Nothing here is fixed yet: the
replan (`/gsd-plan-phase 32 --reviews`) applies these findings. Every row below is CONFIRMED unless its verdict says PARTLY,
NEW (found by a verifier) or REFUTED.

No finding revises an owner decision (D-01 to D-13) or touches a frozen acceptance threshold, detector or pinned harness file.

### Decisions taken by the orchestrator for the replan

- **SC2 evidence (R1-81):** keep ROADMAP SC2 as written and add the non-frozen companion ejection run designed at the end of
  this round. The verification report states that the traffic-run clause of SC2 holds trivially on its own and that the
  companion run carries the evidence. No roadmap wording change, so no owner question.
- **Name order (R1-6, R1-77):** settle it by measurement in 32-02 with the headless reference container (`ship.setCrew`, see
  "Crew oracle" below), not by assumption. If the measurement cannot be made in the phase, the 32-13 row says that the order
  decides legal status and insurance for about 45 % of human seeds (Fable's measurement) and records first-name-first as an
  assumption.
- **HUD scan class (R1-78):** in scope. Capsules and hulks are CLASS_CARGO and Oolite draws them in the cargo colour; D-13 and
  the planned hint row rely on that. The planner places it (the capsule exists from 32-04, the hulk from 32-07).
- **V14 hint words:** kept ("Escape capsule nearby: scoop it with Fuel Scoops for a reward at the station."): four of five
  agree; Codex's objection (the slave branch pays no money) is refuted on the evidence, since the player still gets one tonne
  of Slaves (`O/src/Core/Entities/PlayerEntityContracts.m:131-134`).
- **V16 one phase of 14 plans:** kept by majority (four of five agree). DeepSeek objected that STATE.md's note is not an owner
  waiver; the split is under Claude's Discretion in CONTEXT, so it is reported to the owner, not asked.

### Votes

| Vote | Opus | Fable | Codex | SubQ | DeepSeek | Result |
|------|------|-------|-------|------|----------|--------|
| V1 explosionType allow list in 32-01 | AGREE | AGREE | AGREE | AGREE | AGREE | agreed (plus R1-14 for 32-05) |
| V2 name order "only which part takes which draws" | OBJECT | OBJECT | OBJECT | OBJECT | OBJECT | rejected: R1-6 |
| V3 `MAX_CREW_LEGAL_STATUS = MAX_BOUNTY`, insurance set | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V4 `capitalizedString` by oracle or assumption | AGREE | AGREE | AGREE | AGREE | OBJECT (oracle empty) | agreed, with R1-5 |
| V5 D-05 option (a) | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V6 D-06a "Collapse" divergence row | AGREE | AGREE | AGREE | AGREE | AGREE | **agreed: the fidelity rule's reviewer agreement is given** |
| V7 collapse drifts with the capsule | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V8 seed from the event position | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V9 fixed `TEST_CAPSULE_CREWS` | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V10 no `approachingPlanetSurface` handler | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V11 populator shuttles unchanged, todo | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V12 "Docking Report", fine tag only with a fine | AGREE | AGREE | AGREE | AGREE | AGREE | agreed |
| V13 second `settle` draw for `-alt` | AGREE | AGREE | AGREE | AGREE | AGREE | agreed (record carries both amounts, R1-67) |
| V14 hint words and three rows | AGREE (row 3 must change) | AGREE / OBJECT row 3 | OBJECT | AGREE | AGREE | words and rows 1-2 agreed; row 3 per R1-77 |
| V15 only the traffic run sees ejection | OBJECT | OBJECT | OBJECT | OBJECT | OBJECT | rejected: R1-81 |
| V16 one phase of 14 plans | AGREE | AGREE | AGREE | AGREE | OBJECT | kept by majority |

### Confirmed findings, to fix in the replan

#### 32-01

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-1 | HIGH | The comms schema rejects the `nom` tables, so the content build fails | Fable, Codex | `src/content/schemas/comms.ts:46` (`MAX_COMMS_ALTERNATIVES` = 32), `:80` (`min(1)` on every list item); `descriptions.plist:940-978` nom1 has 36 alternatives, `:1010-1012` nom2[0] is `""`; `tools/oolite-ingest/convert/comms.ts:210` safeParse; the schema is not in files_modified and 32-01:62 says "stop and report" | Add `src/content/schemas/comms.ts` (and its test) to Task 1: allow `""` inside lists only (single strings stay `min(1)`), raise the bound to at least 36 (for example 64), update the schema doc; assert `nom2[0] === ""` and `nom1.length === 36`; 32-02's walker test covers the empty alternative |
| R1-2 | HIGH | Content goldens, exact content tests and the ASSETS digest are not updated, and the preservation gate forbids the golden change | Codex F02, DeepSeek | `tests/content/ai-map.test.ts:292-293, 352-360`, `tests/content/explosions.test.ts:84-115` (exactly two records), `tests/content/ships-debris.test.ts:102-116`; `ASSETS.md:436` comms.json digest checked by `tests/compliance-assets.test.ts:267-280`; 32-01 verification step 3 forbids `tests/golden`; no task runs `tests/content` | In each regenerating task update `tests/golden/content/{comms,explosions,ships-debris}.json`, the three `tests/content/*.test.ts` files and the `ASSETS.md:436` row (and manifest entries); narrow the gate to allow exactly `tests/golden/content`; add `tests/content` and `tests/compliance-assets.test.ts` to each task's verify. These are content regenerations, not sim re-pins |
| R1-3 | MEDIUM | Barrel and alloy inherit builtin explosion keys, so 32-05's contract fails (spans 32-01/32-05) | SubQ, Fable, Codex F11 | `shipdata.plist:179, 609` list `oolite-builtin-slowcloud/fastspark`; 32-01:121 "Oolite's list or null"; 32-05:131 | 32-01 compiles and pins the barrel and alloy lists verbatim; 32-05 restricts the contract to `role: "wreck"` records and asserts every other key starts with `oolite-builtin-` |
| R1-4 | MEDIUM | Mandatory 20-seed and traffic reruns missing (32-01 changes `src/sim/world/kill.ts`; 32-02 world modules; 32-13 `capsule.ts`) | Codex F36, Opus | `ROADMAP.md:192`, `32-CONTEXT.md:140-143`, AGENTS.md | Add the remote `test:acceptance` and `test:acceptance:traffic` runs to 32-01, 32-02 and 32-13 (R1-80) verifications and VALIDATION rows, results in the SUMMARY |

#### 32-02

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-5 | HIGH | The description oracle selects zero systems and fails its own `> 200` floor | Fable, Codex F03, SubQ, DeepSeek | `planetinfo.plist` sets `description` for all 256 galaxy-0 systems (galaxy 1 from `:11029`); `tools/oolite-ingest/convert/systems.ts:315` compiles them | Compare all 256 galaxy-0 compiled descriptions with the generator run from each `random_seed`; keep mismatches in a pinned, counted exception list with a floor (for example at least 240 matching) |
| R1-6 | MEDIUM | False claim that the name order cannot change legal status or insurance (also 32-13:154, 32-RESEARCH:375) | all five | One seeded state (`O/src/Core/OOCharacter.m:168-171`); `%R` draws `1 + (gen & 3) + 1` values (`OOStringExpander.m:1134-1146`), array choices `% count` (`:716`); legal and insurance draws follow (`OOCharacter.m:184-205`); Fable measured 45.4 % of 200,000 human seeds differ | Correct 32-02:63 and the 32-13 row 3; settle the order with the crew oracle below; otherwise the row says payouts differ for some seeds |
| R1-7 | MEDIUM | The snapshot loader does not use `isCrewRecord`, so insurance 1000 still loads; existing generators turn red | Codex F05 | `src/sim/world/snapshot.ts:2136-2170` (`parseCrew`, `MAX_CREW_INSURANCE` = 1e6, `limits.ts:541`); `tests/sim/world/capsule-records.test.ts:87-99`, `tests/sim/world/crew.test.ts:45, 143`; only `combat/state.ts:495, 516` use `isCrewRecord` | Add `snapshot.ts` to Task 3: `parseCrew` requires membership in `CREW_INSURANCE_VALUES`, with a codec case for 1000; switch the arbitraries in both tests to `fc.constantFrom(...CREW_INSURANCE_VALUES)` |
| R1-8 | LOW | The legal loop draws before it tests; `+` operand order is unspecified in C | Opus | `OOCharacter.m:185-187, 189` | State "draw, then test" with a unit case (index 3 still consumes one draw); record left-to-right as an assumption and include it in the crew oracle |
| R1-9 | LOW | The test-only expander lacks the deferred `%R` pass and the `\x7F` rule | SubQ | `OOStringExpander.m:195-198, 300-307`; `descriptions.plist:207` | Name both rules in Task 2 |
| R1-10 | LOW | `castInRole` draws from the restored global state in Oolite (PARTLY) | SubQ | `OOCharacter.m:213-215, 229, 248, 262` | Name `castInRole`'s draw mapping explicitly in 32-07's FIDELITY row 1 |
| R1-11 / R1-75 | MEDIUM | `CrewContent.systems` has no `name`, so the origin name is unavailable to the rescue lines | DeepSeek | 32-02:117; `OOCharacter.m:159-160, 181`; 32-12:125 `rescueLines(records, content, systemName)` | Add `name` to `CrewContent.systems`, filled by the content builder; drop the separate `systemNames` parameter |

#### 32-03

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-12 | MEDIUM | "Or as the very next commit" breaks D-05's same commit and the changelog rule | Fable, Opus, Codex F07 | 32-03 Task 2 action vs its truth `:26`; `32-CONTEXT.md:46-49` | One commit: code, tests, E-74, PROJECT row, CHANGELOG line and todo move; add a `git log -1 --name-only` criterion |
| R1-13 | MEDIUM | The gate boundary is off by one | Codex F06, DeepSeek | `src/sim/world/debris.ts:282` (243.2), `:469-470` (strict `<`); `tests/sim/world/debris-cap.test.ts:131-160` | 243 admitted, 244 refused; replace the 127/128 wreck cases (`:229-244`) with 243/244 with unchanged draws; threat note "at most 244 live" |

#### 32-04

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-15 | MEDIUM | The echo ring's end time contradicts the mockup | Opus, Codex F08 | `32-EXPLOSION-MOCKUP.md:767` (PINCH 0.085), `:794`, `:820-825`: the echo lives until t0 + 0.785 s; 32-04:126 says gone at 0.75 | Assert present at t0 + 0.78 and gone at t0 + 0.79, derived from PINCH + 0.7; never move the port to fit the test |
| R1-16 | LOW | Performance checks only bound from above (PARTLY) | Codex F09 | spec bound and identity check as described | Unit test asserts `mesh.visible` and instance count > 0 at t0 + 0.1 s and 0 at 1.7 s; the spec asserts one post-kill frame shows the collapse's call; "no allocation in update" is a code-review item |
| R1-17 | LOW | The capsule's own wrecks (0-2) can break the spec's "+1 call" bound | Fable | `debris.ts:486-490, 1313-1317`; `kill.ts:233-236` | Bound against `DRAW_CALL_BUDGET` plus the positive collapse check, or pin a fixture where the probe shows no wreck and say so |
| R1-18 | LOW | The `rg ... \| wc -l` criterion also counts comments | SubQ | the tripwire strips comments (`withoutComments`, `:153`) | Name the key in docs only in backticks without quotes, or skip comment lines in the criterion |

#### 32-05

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-14 | HIGH | The tripwire rewritten in 32-04 forbids the `explosionType` read 32-05's router adds | Codex F10, SubQ | `tests/guards/capsule-explosion-tripwire.test.ts:149-169`; 32-04 step 5 (`:140`) keeps two schemas; 32-05:109/116 reads it in `event-router.ts`; the tripwire is not in 32-05's files | 32-05 Task 1 adds the tripwire to its files and allows `src/app/session/event-router.ts` (and any other real consumer) in the same commit, asserting the router reads it and keeping a synthetic third file failing |
| R1-19 | LOW | The visible wreck change and its CHANGELOG line are in different commits | Codex F37 | 32-05:109 vs `:151-159`; AGENTS.md | CHANGELOG line with Task 1 |

#### 32-06

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-20 | HIGH | The AI zone cannot import `world/capsule.js`, and spelling the literal fails the tripwire (also 32-10:137, R1-62) | SubQ | `eslint.config.js:254` (depth 2: only `world/{ids,view,control}.js`), `:242` (depth 1), enforced at `:558`; tripwire rule (a) | Expose an `escapeCapsule` fact on the ship view, set in `view-impl.ts` with `isEscapeCapsule`; the shuttle start's comms role (32-06) and the police capsule scan (32-10) read it; nothing in the AI zone imports `capsule.ts` |
| R1-21 | MEDIUM | `TREE_CONSTANTS` not in scope; `allowPlanetaryLanding` reds the cut-flag property until Task 3; the constructor preamble is unnamed | Codex F12, DeepSeek | `src/sim/ai/priority/flags.ts:168, 265-278`; `trees.ts:1327-1331`; `tests/sim/ai/priority/eval-replay.ts:139-148`; `responses.property.test.ts:118-125` | Add `flags.ts` to Task 1 with the `shuttle` entry (sendsDistressCalls, allowPlanetaryLanding, friendly `["oolite-pirate-victim"]`); move the `CUT_FLAGS` removal and the property update into Task 1; the start calls `playerRoleAssessment` and `setPlayerRoleKnown(false)` |
| R1-22 | MEDIUM | `createShuttleAi` sidesteps the `priority-ai-unspawned` guard | Fable | `tests/guards/priority-ai-unspawned.test.ts:49-56, 76-80` scan only `createPriorityAi(` | 32-06 extends the guard with a `createShuttleAi(` rule; 32-07, 32-08 and 32-11 each add their caller file with its flag story (`combat.ejection` or a `?test=1` capsule) |
| R1-23 | LOW | No capsule landing journey through `stepSim`; distress needs an attack stimulus; the 5 → 4 radius mutation may survive (PARTLY) | Codex F13 | `O/Resources/Scripts/oolite-priorityai.js:5379-5381`; `src/sim/world/departure.ts:725-733` | Add a planet → `retireShip("landed")` stepSim case; the flee fixture delivers `shipBeingAttacked`; one select scenario at about 4.5 main-planet radii |

#### 32-07

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-24 | MEDIUM | The escort release clears the new capsule's owner | Codex F14 | `src/sim/world/escort-order.ts:49-61` (escort = live ship with `ownerId === mother`); Oolite keeps the pod's owner (`ShipEntity.m:2061`) and walks `escortArray` (`:11609-11620`) | Take `escortIdsOf` before `launchCapsule`; exclude escape capsules from `escortsOf` (check `view.ts:801-815`, `npc/escort.ts:74-89`); test a capsule owned by a live mother is not an escort |
| R1-25 | MEDIUM | Crew role wrong for `defense_ship`; the claim that launched police cannot be told apart is false | Fable, Opus, Codex F17 | `O/src/Core/Entities/StationEntity.m:1345-1346, 1429-1435, 1690-1692`; `castInRole` has no `defense_ship` branch (`OOCharacter.m:218-283`); `src/sim/world/population/spawn.ts:937, 964-969`; the tree is readable (`flags.ts:266`) before `ai = null` | `crewRuleOf` reads the AI tree before the hand-off: `defense-ship` gives `police` if CLASS_POLICE else `hunter`, origin home; `police-station-patrol` gives `police`, origin home; drop the divergence sentence; one test per launch kind |
| R1-26 | LOW | Escort pilot role read at abandonment, Oolite fixes it at set-up | Fable, Opus | `ShipEntity.m:1693-1699, 1716-1718` | Escort known by its own role (`wingman` → police, `spawn.ts:231-233`) with home origin; pirate/hunter uses the mother's bounty while she lives, else the escort's own; the row records the remaining timing divergence |
| R1-27 | LOW | The mother "police" test should be the scan class only | Opus | `ShipEntity.m:6332-6336` | Drop the role-prefix clause |
| R1-28 | LOW | A hit by the victim's owner skips the abandonment test | Fable, Codex F15 | `src/sim/combat/step.ts:1121-1123`; `ShipEntity.m:11454-11465, 11556-11572` | Test abandonment independently of the owner return (no `shipAttacked` for an owner hit); add a case |
| R1-29 | MEDIUM | Inline `shipAttacked` before the admission check contradicts "the queued path runs as before" on refusal; earlier failed-roll reactions are dropped | Opus, Codex F16 | Task 1 step 4 vs Task 2's refusal edge; `src/sim/world/step.ts:1146-1147` drops queued events to a null AI; Oolite answers each hit inline (`ShipEntity.m:11481-11483`) | Check the capsule model and `debrisAdmitted` inside `shouldAbandon` before choosing inline delivery, so a refusal stays exactly the old queued path; on a win, deliver that victim's earlier queued events of the call first; test fail-then-win order and that a refusal gives exactly one `shipAttacked`. Keep `shouldAbandon` an exported function that `step.ts` imports from `abandon.ts` (the companion run mocks it) |
| R1-30 | MEDIUM | Task 1 commits red: `HitReaction.amount` breaks strict comparisons and the producer guard flags the new event | Codex F18 | `tests/sim/combat/hit-reaction.test.ts:150-210`; `tests/guards/ai-reachability.test.ts:1028-1046`; `tools/ai-harness/ai-reach.ts:737-740` | Move the `hit-reaction.test.ts` update and the ai-reach entry with the manifest regeneration into Task 1 |
| R1-31 | LOW | "No reaction" after a later hit on the hulk is overstated; qualify-then-lethal in one tick untested | Fable, Opus | `ShipEntity.m:2692-2694, 12289`; `step.ts:1131-1133, 1495, 1518-1528` | Expect `shipAttackedOther` to the aggressor, no offence, no second capsule; add the qualifying-then-lethal case |
| R1-32 | LOW | Capsule orientation: Oolite +Z vs Wegolite −Z forward; the test pins nothing | Fable | `ShipEntity.m:10958-10961`; `src/sim/combat/ledger.ts:232` | State in Wegolite terms which axis lies along the eject normal and assert it; pin the antiparallel fallback |
| R1-33 | LOW | Group-leave order differs from Oolite (PARTLY) | Opus | `ShipEntity.m:11605-11620`; `group-members.ts:225-228` | Snapshot the escort ids, remove the ship from its group, then the escorts |
| R1-34 | LOW | The FIDELITY row omits `podfit` | SubQ | `ShipEntity.m:340` | Name `podfit` in row 1 |

#### 32-08

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-50 | MEDIUM | `crewContentOf(ctx)` cannot reach the 256 systems (also 32-12, 32-14) | Codex F20, DeepSeek, Fable | `src/app/session/context.ts:469-476, 500`; `event-router.ts:264-290`; `sim-driver.ts:212, 224`; `game-session.ts:224`; `src/main.ts:450` | `crewContentOf(comms, galaxy)`, pure, memoised on both inputs' identity; pass `deps.galaxy` into the router and sim driver deps; `undefined` unless 256 systems; test it; list the wiring files in 32-08, 32-12, 32-14 |
| R1-51 | MEDIUM | The tow could move a capsule twice per tick | Codex F19, DeepSeek | `src/sim/world/drift.ts:215-245` (via `step.ts:258`); `step.ts:516-528` | One dedicated pass for towed ship-kind capsules that runs only `towPod`, before `stepShipDrift`; `stepDebris` keeps skipping ships; test one tow step moves the capsule by exactly velocity × dt |
| R1-52 | LOW | Release leaves a stale owner (PARTLY: tow half not needed) | Codex F21 | `scoop.ts:191-192`; Oolite `ShipEntity.m:3787`; `escort-order.ts:55-59` | `releaseTow` sets a capsule's `ownerId = NO_ENTITY` (Wegolite's self-owner, `formation.ts:51`); test a capsule whose `ownerId` names a live hulk |
| R1-53 | LOW | NEW: a towed capsule loses its forward speed; Oolite keeps it | verifier | `ShipEntity.m:3799-3802, 5810, 5843`; `step.ts:204-213, 239` | Integrate the forward speed of a towed capsule in the new tow pass, or zero `speed` at `scoopIn` with a FIDELITY row; test either way |
| R1-54 | LOW | `probe-publisher.ts:182` hold copy (PARTLY: no change needed) | SubQ | the probe maps commodity and amount only; internal damage destroys the pod | The 32-08 SUMMARY closes the STATE follow-up (`STATE.md:706`) with this reason |

#### 32-09

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-55 | MEDIUM | Hulk coast numbers omit the ×5 thrust factor | Codex F22, DeepSeek | `src/sim/npc/flight.ts:212`, `constants.ts:27`; `O/.../ShipEntity.h:46`, `.m:5810` | 25 m/s², 200 m/s stops after 8 s (960 ticks); record thrust 6 gives 15 m/s²; the drift brake also 25 m/s² |
| R1-56 | LOW | REFUTED as a defect: a police ship abandoning while launching gets no timer, as in Oolite | Codex F23 | Oolite's JS AI starts only at launch end (`ShipEntity.m:2355-2362`), empty handlers until the first reconsider (`oolite-priorityai.js:567-579, 255-293`); Wegolite's paused AI has no handlers (`departure.ts:1119-1125`, `engine.ts:464-469`) | Add a test pinning "abandoned while launching → no `selfDestructTick`" as Oolite's behaviour, with one doc line; do not add a timer |
| R1-57 | LOW | The planned test expects the wrong load behaviour for a non-hulk timer | Codex F24 | `snapshot.ts:2420-2425` rejects; `sanitize.ts:949-954` repairs live state | Two cases: decoder rejection, live-state repair |
| R1-58 | LOW | "Its AI said `oolite_eject`" cannot be observed | DeepSeek | no template; `src/sim/ai/priority/comms.ts:268` | Assert the timer and that no comms event was sent |
| R1-59 | MEDIUM | NEW: a steered hulk runs `refreshEscorts`, re-aiming a capsule it owns every tick | verifier | `step.ts:239-247`; `npc/escort.ts:72-89`; Oolite releases escorts at abandonment (`ShipEntity.m:11609-11632`) | Skip `refreshEscorts` for a hulk; test a hulk next to a capsule it owns |

#### 32-10

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-60 | MEDIUM | Removing `SHIPS_ARE_CREWED` breaks an existing test | Codex F25 | `tests/sim/npc/proximity.test.ts:23, 191` | Add the file; replace the assertion with behaviour cases (an ordinary ship is alerted, a crewless hulk is not) |
| R1-61 | MEDIUM | The reach manifest keeps two obsolete cuts (PARTLY) | Codex F26 | `tools/ai-harness/ai-reach.ts:487-498, 553-554`; `ai-reach.test.ts:242`; `tests/oracles/ai/fixtures/manifest.json:3128-3138, 5063-5075`; `ai-reachability.test.ts:451-466, 486-493` | 32-09 reclassifies `ESCAPE_PODS` and 32-10 `CAPSULE_SCAN` as `port` in `ai-reach.ts`, updates `ai-reach.test.ts` and regenerates the manifest in the same commit; allow `manifest.json` in 32-10's gate |
| R1-62 | MEDIUM | The police capsule scan cannot use `ESCAPE_CAPSULE_KEY` from the AI zone | SubQ | see R1-20; `oolite-priorityai.js:2183-2184` | Use the `escapeCapsule` view fact of R1-20 |

#### 32-11

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-63 | MEDIUM | A salvager's death turns its captured capsules into barrels | Codex F27 | `src/sim/world/kill.ts:234-236`; `debris.ts:910-912, 1287-1303`; Oolite releases the capsule itself (`ShipEntity.m:7842-7872`) | In `releaseDebris`, a surviving entry with a crew spawns through the shared capsule launch (copied crew, fresh shuttle AI, no owner, CLASS_CARGO) with the same scatter draws; without a capsule model it stays a barrel; test a salvager killed while holding a capsule |
| R1-64 | LOW | "Refused with the existing reason" conflates two cases | Codex F28 | `src/sim/combat/jettison.ts:111-113, 121-123` | Missing model: no event; gate: `jettisonRefused("cap")`; the entry stays in the hold in both |
| R1-65 | LOW | "No owner" vs Oolite's `setOwner:jetto` (PARTLY) | SubQ, DeepSeek | `ShipEntity.m:10977-10983`; `formation.ts:51` | Reword: "no owner (Wegolite's equivalent of Oolite's self-owner)"; no FIDELITY row |

#### 32-12

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-66 | MEDIUM | The currency sign is doubled | Codex F29, SubQ, DeepSeek | `src/sim/player/profile.ts:137-142`; `descriptions.plist:2126-2135`; `PlayerEntityContracts.m:102-128` (`OOStringFromDeciCredits(..., YES, NO)`) | Number-only formatter (grouped digits plus `.d`); templates verbatim, including the unitless `%@` in capture-alt[0]; test every key and alternative |
| R1-67 | MEDIUM | The settlement record carries one amount; the `-alt` texts need two | SubQ, DeepSeek | `PlayerEntityContracts.m:103-112` | Record `{ kind, paid, other?, variant, crew }` |
| R1-68 | LOW | The `"rescue"` branch name conflicts with the plan's own grep gate | Fable, SubQ, Codex F30 | 32-12:119 vs :135 | Kinds `insurance`, `bounty`, `slave` (Oolite's `playerRescuedEscapePod` types, `PlayerEntityContracts.m:107-131`); the gate forbids `forkSeed(...)` with `"rescue"` in `rescue.ts` |
| R1-69 | MEDIUM | The report model change breaks `dock-fine.test.ts`; Task 1's rescue-only report shows a tag | Codex F30 | `src/ui/station-model.ts:1395-1410, 1618-1630`; `tests/app/session/dock-fine.test.ts:218-222, 702-706` | Introduce `DockingReport` in Task 1 (or merge Tasks 1 and 2); add `dock-fine.test.ts` |
| R1-70 | LOW | "Gov 7: capture for any draw" is false | Codex F31 | 32-12:184 vs :34 | Pin gov 7, legal 1, insurance 500, `draw & 7 == 7` → rescue paying 4,988, and its neighbour `== 6` |
| R1-71 | LOW | The probe has no government; "full hold" tested with 10 lines | Codex F32 | `src/app/probe.ts:304-305, 407, 667`; `tests/e2e/law-docking.spec.ts:164-175` | Resolve the government from committed galaxy data in the spec; a unit case with 35 lines |
| R1-72 | LOW | A failed profile commit is not handled | Fable | `profile.ts:252-258`; `station-controller.ts:855-865` | One `commitProfile` for credits and slave tonnes; remove the crewed entries and set the report only on success |
| R1-73 | LOW | The `settle` keyed draw has no FIDELITY row | SubQ | `FIDELITY.md:378, 433` | Add the row; remove `FIDELITY.md` from the gate |
| R1-74 | LOW | "The docking tick the fine uses" does not exist | SubQ | `event-router.ts:494-504` | Name the sources: `ctx.core.state.tick` at the docked event, the world seed from the live world |
| R1-76 | LOW | CHANGELOG same-commit rule for the header rename | Codex F37 | `index.html:1804`; `AGENTS.md:153` | A "Changed" line in Task 2's commit; remove `CHANGELOG.md` from the gate |

#### 32-13

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-77 | MEDIUM | FIDELITY row (3) says the order "decides only which part takes which draws" | all five | see R1-6 | The row records the measured order (crew oracle) or says the order decides legal status and insurance for about 45 % of human seeds |
| R1-78 | MEDIUM | Capsules and hulks show as ship blips, not cargo blips | Codex F33 | `src/sim/world/contacts.ts:67-84`; `src/app/hud-model.ts:155-159, 180-190`; Oolite `ShipEntity.m:5654-5657` | Map ship-kind CLASS_CARGO contacts to a cargo kind in `npcContacts` and draw them in the cargo colour; update the probe shape and e2e contact assertions if they change |
| R1-79 | LOW | REFUTED (minor): the hint promises a reward when nothing is paid | Codex V14 | the player still gets a tonne of Slaves (`PlayerEntityContracts.m:131-134`) | Keep the words |
| R1-80 | LOW | The mandatory acceptance reruns are missing | Codex F36 | `ROADMAP.md:192` | Add the 20-seed and traffic reruns |

#### 32-14

| # | Sev | Finding | Raised by | Evidence | Fix |
|---|-----|---------|-----------|----------|-----|
| R1-81 | HIGH | SC2 holds vacuously: no run is likely to see an ejection | all five | 32-14:62; `tests/acceptance/detectors.ts:1136-1149`, `collisions-run.ts:56-80`; `32-RESEARCH.md:179-184` (0 qualifying hits in 60 min); `thresholds-traffic.ts:129` (300 s per seed); `traffic-run.ts:294-311` (no abandonment count) | Add the companion run below; in Task 3 also record `readings.shipsPerTree.shuttle` from the `TRAFFIC-SEED` logs (`traffic.traffic.ts:37`) |
| R1-82 | MEDIUM | The switch-on test depends on a natural abandonment found by search (PARTLY) | Fable | 32-14:112 | Stage the victim's energy and the attacker, still build options with `buildStepOptions`, search only over the 1-in-4 roll; feed `sampleTrafficStep` into a `TrafficObserver` after the launch and assert R1, R3, R4 clean |
| R1-83 | LOW | The reserve case is arithmetic, not live pressure (PARTLY) | Codex F35 | `limits.ts:383-410`; `debris-reserve.test.ts:111-136` | Keep the `W + 1` case; record peak live entities and debris-gate refusals in the companion run |

### Companion ejection run (R1-81, design for the replan)

- Imports only: `tests/acceptance/traffic-run.ts` exports `TrafficObserver`, `sampleTrafficStep`, `occupiedRoom`, `seedBreaches`,
  `trafficTwin`, `TrafficSeed` (`:150, 163, 344, 675, 769`); the pinned `aiWorldTwin`, `placePlayerNear`, `treeOf` are only
  called. No frozen file changes.
- Files: `tests/measure/ejection-soak.measure.ts` and `tests/measure/ejection-soak-rules.ts` (horizon and floors, committed before
  the first run), under `vitest.measure.config.ts` (in no gate), as `repop-soak` does. Command:
  `~/.claude/scripts/wegolite-remote-run.sh run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/ejection-soak.measure.ts`.
- Staging on the real step path: a `vi.mock` wrapper of `src/sim/world/abandon.js` whose `shouldAbandon` calls the real function
  with the hit's remaining energy set to 1 (podfit, the 1-in-4 roll, the keyed streams, the inline events and the hulk hand-off
  stay real); if a class is still missing by 30 s, inject it with the exported `abandonShip`; classes: trader mother with escorts,
  escort, pirate, police or patrol ship, CLASS_POLICE defender. For retirement within the horizon, move two new capsules to about
  3 km from the station and one to about 3 km from the planet surface at a step boundary.
- Worlds: busy anarchy `g0-s166` at epoch 2 and Lave `g0-s7`, 72,000 ticks each, each run twice for R8.
- Assertions: `seedBreaches` empty for R1-R8 (frozen limits); at least 8 abandonments with at least one per class; at least one
  capsule docks and one lands; every police or defender hulk dies at exactly its abandonment tick + 1,200 with no kill credit or
  bounty event; every other hulk survives at least 21,601 ticks unless killed, with no R5 breach; no live untowed capsule has
  `ai === null`. Readings: peak live entities, debris-gate refusals of capsules, `shipsPerTree.shuttle`.
- Cost: about 288,000 ticks, roughly 8 to 12 minutes on the remote. A new task in 32-14 after the switch-on, result in the SUMMARY;
  32-14 adds the run to the AGENTS.md hand-run list (rerun after changes to `abandon.ts`, `capsule.ts`, the crew branch of
  `eject.ts`, the shuttle tree, the tow or the self-destruct).

### Crew oracle (R1-6, R1-8, V4)

The route exists at `7437f22`: `ship.setCrew({ origin, random_seed })` (`O/src/Core/Scripting/OOJSShip.m:548, 2866-2898`) →
`OOCharacter characterWithDictionary:` → `setCharacterFromDictionary` (`O/src/Core/OOCharacter.m:111-116, 397-441`, then
`basicSetUp`; `castInRole` only with a `role` key) and back through `ship.crew` (`OOJSShip.m:352, 720-721`,
`ShipEntity.m:6879-6891`, `OOCharacter.m:327-337`: name, description, species, legalStatus, insuranceCredits, homeSystem).
Conditions: the reference container runs 1.93.1-255, 14 commits past `7437f22`, none touching `OOCharacter.m`,
`OOStringExpander.m`, `legacy_random.c` or `OOJSShip.m`, and the one `descriptions.plist` change leaves the nom, digram,
character and rescue keys alone; record results as "measured on 1.93.1-255 (Linux build)". Omit `role` (or use only draw-free
roles: police, miner, slave, pirate), since `castInRole`'s other draws come from the restored global state. Use a piloted ship
(`setCrew` refuses unpiloted ones, `OOJSShip.m:2884`). The probe OXP is a world script kept outside the repository and passed with
`--addons` (tools/oolite-reference README, "Writing a measurement OXP"); only a steps file is committed. A few hundred human seeds
over origin governments 0-7, compared with both name orders, settle the order, `capitalizedString` (A5) and the `+` operand
order (R1-8). A committed fixture of Oolite output needs the provenance treatment the AI oracle fixtures have.

## Round 2 (narrow, plans at `a16ad10a`)

Same five reviewers, brief `.review-diagnostics/20261220-round2/brief.md` (the diff `c0fdc90c..a16ad10a` and the round-1
fixes). Verdicts: Opus NON-BLOCKING (11), Fable BLOCKING (12), Codex `gpt-6.3-astra` high BLOCKING (25; it took 34 % of the
Codex 5-hour window), SubQ NON-BLOCKING (8), DeepSeek BLOCKING (7). Three of five BLOCKING, so a fix pass and round 3 follow.
The findings below are merged across reviewers and are verified against the source in the fix pass; a finding the source
refutes is rejected in the plan's ledger with the reason.

### Votes

W1 (relaunch-speed row), W2 (towed capsule counts in the police scan), W3 (no timer while launching), W4 (crew casting of
launched police, defenders, escorts) and W6 (the `settle` row in 32-13): AGREE five of five (W4 with Codex's populated-patrol
caveat, R2-25). W5 (SC2 by the companion run): AGREE four of five, conditional on R2-1 to R2-4; Codex OBJECT for the same
reasons. Accepted, with R2-1 to R2-4 fixed.

### Findings

| # | Sev | Plan | Finding | Raised by |
|---|-----|------|---------|-----------|
| R2-1 | HIGH | 32-14 | Companion run places capsules about 3 km from the station or the planet before their first think; the ported destination rule admits only bodies beyond `collisionRadius + 10 km` (`oolite-priorityai.js:4276-4283`), the first think is at tick + 1, and the other body is out of reach at 50 m/s in 72,000 ticks, so "one docks, one lands" cannot pass. Fix: let the capsule select first, read the selected body, then move it to about 3 km from that body (station inside scanner range, planet inside landing range); write the rule in the rules file; assert the retirement reason | Fable, Codex, DeepSeek |
| R2-2 | MEDIUM | 32-14 | The "every police or defender hulk dies at exactly T + 1,200" and "every other hulk lives 21,601 ticks" assertions contradict 32-09 (no timer while launching), allow no earlier kill and ignore the horizon. Fix: define cohorts in the rules file (abandoned after launch, not killed before T + 1,200, deadline inside the horizon) and require at least one fully observed case per outcome | Opus, Fable, Codex |
| R2-3 | MEDIUM | 32-14 | A CLASS_POLICE defender exists only when the station fights (parked player: never, `thresholds-traffic.ts:81-82`), so `abandonShip` injection cannot supply the class; injections do not establish the count floor. Fix: stage a real defender launch (station response) and the other classes deterministically; report hit-triggered and injected abandonments separately, the floor on hit-triggered ones | Fable, Codex, SubQ, DeepSeek |
| R2-4 | MEDIUM | 32-14 | The debris-gate refusal reading sits in the spawn wrapper, but `shouldAbandon` refuses before the spawn (always 0); `occupiedRoom` is not live entities. Fix: count in the `shouldAbandon` wrapper, test the instrumentation with a full store, report live entities and occupied room separately | Fable, Codex |
| R2-5 | LOW | 32-14 | `g0-s166` is Dizaoner, government 2, not an anarchy (`thresholds-traffic.ts:98-99`) | Codex, SubQ, DeepSeek |
| R2-6 | LOW | 32-14 | The CHANGELOG line gives the slave tonne to the station; Oolite gives the player one tonne of Slaves | Codex |
| R2-7 | MEDIUM | 32-09 | The owned-capsule case and its `refreshEscorts`-for-a-hulk mutation cannot fail (32-07 already skips capsules; `refreshEscorts` writes only `nav.destination`). Fix: test the hulk skip with a non-capsule AI follower whose `ownerId` is the hulk, asserting `nav.destination` | Opus, Fable, Codex, DeepSeek |
| R2-8 | LOW | 32-09 | `files_modified` lacks `tests/guards/ai-reachability.test.ts` | Opus, Fable |
| R2-9 | LOW | 32-09, 32-10 | Criteria use `python3 -c`; the project image has no python3 (`Dockerfile:7`): use `node -e` | SubQ |
| R2-10 | MEDIUM | 32-10 (32-07) | `view-impl.ts` importing `npcHasEscapePod` from `abandon.ts` makes the runtime cycle view-impl → abandon → world/step (`deliverAiEventNow`) → view-impl; `tests/guards/import-cycles.test.ts` fails. Fix: `npcHasEscapePod` in a leaf module (re-exported from `abandon.ts`), stated in 32-07 | Fable |
| R2-11 | MEDIUM | 32-10 | `tests/e2e/capsule-collapse.spec.ts` (32-04) counts the capsule as contact `ship`; cargo blips break it, and `verify` runs only the fast e2e subset. Fix: add the spec (and `capsule-rescue.spec.ts` if it counts contacts) to Task 1 and rerun both on the remote | Opus |
| R2-12 | LOW | 32-10 | The module doc of `src/sim/world/contacts.ts:20-23` becomes false with the cargo kind | SubQ |
| R2-13 | HIGH | 32-01 | Converter tests pin the old content: `tools/oolite-ingest/convert/comms.test.ts:88-103,122,174-183` (13 roots, 18 entries, six variables, plist-order filter), `explosions.test.ts:45-49,78-82,114-117,213-215` (two settings, no `oolite-fragment-`), `textures.test.ts:318-321` (two particle names); new roots must be in plist order | Codex |
| R2-14 | MEDIUM | 32-01 | Tasks 2 and 3 omit `src/content/generated/manifest.json` from their files and commits | Fable, Codex |
| R2-15 | MEDIUM | 32-02 | `CrewContent` holds only the `nom` closure, digrams and systems, but `crewDescription` needs `character-generic-description` and 32-12 the four reward templates. Fix: name the template fields in `CrewContent` and the builder | Codex, DeepSeek |
| R2-16 | MEDIUM | 32-02 | The crew oracle needs witness samples that distinguish the `+` operand order and the `capitalizedString` case, and `random_seed` is a string of six space-separated integers (`OOCharacter.m:419-420`, `OOStringParsing.m:217-237`); an outcome without a witness stays an assumption | Codex |
| R2-17 | MEDIUM | 32-03 | `git log -1 --name-only` reports a detected rename by its destination only (six paths, not seven): use `--no-renames` | Opus, Fable, Codex |
| R2-18 | MEDIUM | 32-04 | The no-debris browser scene cannot be chosen by distance and fire timing: the inert capsule's debris draws come from a stream forked from the world seed and entity id (`world.ts:1193-1199`, `debris.ts:1274-1317`). Fix: pin a seed and capsule id known to give no debris and check a live-entity or debris count | Codex |
| R2-19 | LOW | 32-04 | Two acceptance criteria on one bullet (`:148`) | Opus, SubQ |
| R2-20 | HIGH | 32-06 | Task 1 adds the tree and `configurationSelectShuttleDestination` but regenerates the reach manifest only in Task 2; `tests/guards/ai-reachability.test.ts:469-485,695-702` rejects a tree function missing from the manifest, so Task 1's commit is red | Codex |
| R2-21 | HIGH | 32-06 | The regenerated shuttle reach breaks `tests/oracles/ai/ai.self.test.ts:494-511` (ten roles, union 230, 28 draw sites), not named | Codex |
| R2-22 | HIGH | 32-06 | Removing the `approachingPlanetSurface` post needs a producer migration: the generator keeps old event metadata on regeneration (`tools/ai-harness/ai-reach.ts:914-921,1024`) and the producer guard (`ai-reachability.test.ts:1015-1046`) then fails | Codex |
| R2-23 | MEDIUM | 32-06 | The near-edge mutation (5 → 4 radii) survives with one candidate (far-list fallback, `oolite-priorityai.js:4284-4305`). Fix: a second candidate beyond five radii and a recorded draw that picks differently under the mutation | Opus, Codex, DeepSeek |
| R2-24 | HIGH | 32-07 | The `shipLaunchedEscapePod` producer change does not survive regeneration (generator keeps `producer: "none"`) and `tests/oracles/ai/ai.self.test.ts:624-628` expects `none` | Codex |
| R2-25 | MEDIUM | 32-07 | Populated station patrols and station-launched patrols share the `police-station-patrol` tree; Oolite's populated patrol keeps its own role with a drawn origin (`oolite-populator.js:2081-2090`, `Universe.m:2642-2645`), only a launched patrol gets a police pilot from home (`StationEntity.m:1690-1692`). Fix: keep the creation distinction, test both | Codex |
| R2-26 | LOW | 32-07 | Stale "32-08 runs in the same wave" (`:110`) | Opus, Fable, Codex, SubQ |
| R2-27 | MEDIUM | 32-07, 32-11 | The shared launch is specified two ways: 32-07 `launchCapsule(..., ai)` with owner the dumper and no `createShuttleAi`; 32-11 a shared spawn that builds the AI with no owner. Fix: one contract in both plans (owner and AI as parameters, or set by the caller) | SubQ |
| R2-28 | HIGH | 32-12 | A refused settlement still loses the crewed hold: `unloadHold` runs unconditionally and merges every pod, ignoring crew (`event-router.ts:459-465,552-558`, `cargo.ts:217-228`); `setCredits` returning the old profile can still lead to an accepted commit (`profile.ts:252-257`, `station-controller.ts:855-864`). Fix: validate the credit update first; keep refused crewed entries out of the generic unload; test a mixed hold and a rejected total through the whole docked arm | Codex |
| R2-29 | MEDIUM | 32-12 | The `>=` → `>` mutation has no equality case (government 0, legal 50, insurance 25 → capture, paid 250, other 250) | Codex |
| R2-30 | LOW | 32-12 | Stale "government read from the probe" (`:222`) | Opus, Fable, Codex |
| R2-31 | LOW | 32-12 | The rescue templates use U+00A0 before the currency sign (`descriptions.plist:2127,2130`); exact expected strings must show it | Codex |
| R2-32 | LOW | 32-12 | `tests/e2e/law-docking.spec.ts` asserts the header twice (`:258`, `:300`) | DeepSeek |
| R2-33 | LOW | 32-13 | FIDELITY E-364 (`FIDELITY.md:344`, "GalCop Fine" header) goes stale after 32-12's rename; amend it | Fable, DeepSeek |
| R2-34 | LOW | 32-13 | Row 5's account of Oolite's relaunch speed: Opus says the tow brakes the capsule toward 0 (`getTractoredBy:` sets `desired_speed = 0`, `ShipEntity.m:11215-11218`), SubQ says the tractored behaviour keeps `flightSpeed` (thrust 0); settle in the source and word the row by it | Opus, SubQ |

## Round 3 (narrow, plans at `8282df48`)

Brief `.review-diagnostics/20261220-round3/brief.md` (the diff `a16ad10a..8282df48`). Codex ran `gpt-6.2-sol` at `high` this
round (the `gpt-6.3-astra` 5-hour window was at 85 %); it took 13 % of the window. Verdicts: Opus NON-BLOCKING (3), Fable
BLOCKING (7), Codex BLOCKING (8), SubQ NON-BLOCKING (4), DeepSeek NON-BLOCKING (4). Plans 32-01 to 32-13 hold apart from
small items. Vote X3 (the companion run's staging is valid SC2 evidence) was rejected three to two (Fable, Codex, DeepSeek
OBJECT: the staged fights and the defender launch do not start a fight), so the staging is reworked and round 4 reviews the
diff.

### Votes

X1 (row for station-launched traffic origins): AGREE five of five. X2 (patrols told apart by `maxEscorts`, witchpoint patrol
as `interceptor`): AGREE five of five. X3: OBJECT three of five, fixed by R3-1. X4 (refused rescuees kept in memory): AGREE
four of five (Codex OBJECT, R3-11).

### Findings

| # | Sev | Plan | Finding | Raised by |
|---|-----|------|---------|-----------|
| R3-1 | HIGH | 32-14 | The staging starts no fight. The `defense-ship` tree only repels an aggressive target (`behaviours.ts:847-850`, `oolite-priorityai.js:3514-3530`; aggressive = a hostile target and not fleeing, `helpers.ts:807-815`), so a defender queued against a cruising pirate drops it and docks. A `shipAttacked` posted to the attacker is "accidental" when the victim does not target it and is ignored nine times in ten (`responses.ts:209-228`); even then it sets no target at 2 km (`responses.ts:275-281`), and a pirate attacker flees a CLASS_POLICE victim (`conditions-pirate.ts:315-326`, `trees.ts:610-622`). Staging only the first missing class stalls on a class with no eligible pair (escort-role hulls mostly have `has_escape_pod` 0; a pirate freighter's escorts are allied to the nearest pirate). Fix: engage through state the AI accepts (the attacker's real hostile target and attack behaviour through the control the AI uses; for the defender a real aggressor near the station); choose the attacker by hostility; rotate through missing classes and skip one with no eligible pair; prove each staging primitive with a deterministic case on a small twin BEFORE the rules file is committed; a class whose primitive cannot be proven leaves the per-class floor and stays a reading, its rules carried by the 32-07 and 32-09 unit cases | Fable, Codex, DeepSeek, SubQ |
| R3-2 | MEDIUM | 32-14 | The self-destruct cohort reads CLASS_POLICE after the hand-off has set CLASS_CARGO, and exempts an earlier death only when `shipDestroyed` names a killer (heat can kill with `NO_ENTITY`, `ledger.ts:462-473`). Fix: capture the scan class before the hand-off (or define the cohort by tree with a note); exempt any observed destruction before the deadline; keep the at-least-one on-time case | Opus, Codex |
| R3-3 | LOW | 32-14, 32-CONTEXT | Wrong path `Resources/Scripts/oolite-shuttleAI.js` (`32-14:197`, `32-CONTEXT.md:207`): it is `Resources/AIs/`; `treeOf` is `tests/helpers/ai-world.ts:551`; "relaunches" plural at `:193` (only the jettison uses `launchCapsule`) | Fable, Opus, Codex, SubQ |
| R3-4 | HIGH | 32-06 | Task 1 regenerates the manifest and runs `tests/oracles/ai`, but the newly reached draw at `oolite-priorityai.js:4305` has no fixture witness until Task 2, and `ai.self.test.ts:420-430` requires one, so Task 1's commit is red. Fix: record the witnessing shuttle select fixture in Task 1, or land Tasks 1 and 2 in one commit | Codex (Opus noted the dependency without flagging it) |
| R3-5 | LOW | 32-06 | Task 3 says to set the `approachingPlanetSurface` seed's producer to `none`; it already is (`ai-reach.ts:688`); only the owner and note change, and dropping the committed entry is the migration | SubQ, Fable |
| R3-6 | MEDIUM | 32-07 | `crewRuleOf(world, ship)` reads `shipKindFor(kinds, ...)?.roles`, but `kinds` is not reachable from `world` (`npc/stats.ts:153-156, 287`): thread `kinds` through `abandonShip` to `crewRuleOf` | Codex, SubQ |
| R3-7 | LOW | 32-07 | `:73` "No `createShuttleAi(` call in `eject.ts`" contradicts 32-11 (reword to "`launchCapsule` never calls it; this plan adds none in `eject.ts`"); `:152` leaves the capsule's due tick open while 32-11 and 32-14 assume tick + 1: settle tick + 1 | Fable |
| R3-8 | MEDIUM | 32-04 | Equal live-entity counts do not pin the capsule's entity id (the allocation counter grows on removals, `store.ts:98-114`), and with traffic an unrelated removal can cancel a debris spawn in the net count. Fix: run the scene without traffic and with no unrelated spawn or removal in the measured interval, and say so | Codex |
| R3-9 | LOW | 32-09 | The non-capsule follower case can pass under its mutation if the hulk still moves (the AI-loop write uses the pre-drift pose): stage the hulk at rest, or compare with the pre-step pose | Opus, DeepSeek |
| R3-10 | LOW | 32-10 | With 32-04's k test pods, "capsule gone" is not "no cargo contact": count cargo contacts k + 1 → k | Fable |
| R3-11 | MEDIUM | 32-12 | Rescuees kept in `combat.hold` after a refused total are invisible to docked capacity and the probe and are lost on a docked save (`trade.ts:163-178`, `station-model.ts:516`, `probe-publisher.ts:154-185`, `autosave.ts:149-155`) | Codex (X4 OBJECT), DeepSeek (LOW) |
| R3-12 | LOW | 32-12 | `:144` names `abandon.ts` as the `podfit` consumer; it is `pod-fit.ts` | Codex |
| R3-13 | LOW | 32-13 | Row 5: Oolite's `dumpItem:` sets the velocity to `v_forward * flightSpeed + v_eject * eject_speed` (`ShipEntity.m:10954, 10972`) while the pod keeps its flight speed, so the forward speed counts twice right after a dump; word the gap with both terms | DeepSeek |

## Round 4 (narrow, plans at `56047565`)

Brief `.review-diagnostics/20261220-round4/brief.md` (the diff `8282df48..56047565`). Codex ran `gpt-6.3-astra` at `high`
again after its 5-hour window reset; it took 28 % of the window. Verdicts: Opus NON-BLOCKING (2), Fable NON-BLOCKING (3),
Codex BLOCKING (10), SubQ NON-BLOCKING (1), DeepSeek NON-BLOCKING (3). Four of five found nothing blocking; the round-3
fixes R3-2 to R3-13 hold, and R3-1's design holds (Y1 agreed four to one). Every finding below is a cheap plan-text fix,
so all are applied (the lone blocker's HIGH, R4-4, included) and round 5 reviews that diff.

### Votes

Y1 (the reworked staging is valid SC2 evidence): AGREE four of five (Codex OBJECT, its reasons are R4-1 to R4-6). Y2 (32-04
keeps traffic, the scene pinned by the spawn sequence): AGREE five of five. Y3 (the refused settlement documented, not
redesigned): AGREE three of five; Codex and DeepSeek OBJECT to the stated bound and to an omitted side effect, not to the
decision (R4-8, R4-9).

### Findings

| # | Sev | Plan | Finding | Raised by |
|---|-----|------|---------|-----------|
| R4-1 | MEDIUM | 32-14 | Plain pirate, pirate-fighter and pirate-freighter trees put `conditionLosingCombat` first (`trees.ts:562-567, 668-673, 811-817`); without `fightsNearHostileStations` (interceptor trees only, `flags.ts:122-127`) it is true within 51.2 km of the hostile GalCop station (`conditions-combat.ts:166-175`), and the odds check sees a station-group defender's whole group (`helpers.ts:529-560`). A staged plain pirate then flees; `FLEE_TARGET` counts as hostile (`alert.ts:61-80`), so the proof's hostile-target check passes, while `isAggressive` excludes fleeing and the defender's repel drops it (`helpers.ts:807-815`, `behaviours.ts:847-852`). Fix: take pirate attackers (and the defender's P) from the interceptor trees, a plain pirate tree only when both ships are beyond 51,200 m of the main station; the proofs assert a non-fleeing attack behaviour after the attacker's own reconsideration, the defender's reciprocal target, and the real hit | Opus, Codex, SubQ |
| R4-2 | MEDIUM | 32-14 | The proofs run on a bare `aiWorldTwin` (repopulation off, the idle player on the launch axis, which flies into the buoy and freezes the world, `tests/helpers/ai-world.ts:387-393`; while the player is in the launch cone station launches wait, `departure.ts:1008-1014`), not the soak's `trafficTwin` (`tests/acceptance/traffic-run.ts:769-783`). A fixture cause could then demote a class. Fix: build the proofs with `trafficTwin({ systemId, epoch })`, assert that ticks keep advancing, and allow a skip only for "no pair" or "the primitive does not hold" | Fable, Codex, DeepSeek |
| R4-3 | MEDIUM | 32-14 | The self-destruct cohort floor stays unconditional although only police and defender hulks feed it and both proofs may be skipped. Fix: the floor holds only when at least one of them is proven; otherwise it is a reading carried by 32-09's unit cases | Fable, SubQ |
| R4-4 | HIGH | 32-14 | The proof records the hit's `source`; `shouldAbandon`'s hit is a `HitReaction`, whose field is `aggressor` (`ledger.ts:211-228`, mapped at `:349-355`). Fix: `hit.aggressor`; typecheck before the proofs commit; an instrumentation error never qualifies a class for `it.skip` | Codex, DeepSeek |
| R4-5 | MEDIUM | 32-14 | The defender is engaged "at the first boundary after release" while still launching (paused AI, a future launch-end tick, `station-launch.ts:383-404`, `departure.ts:1190-1210`; launch steering overrides combat, `step.ts:776-782`). Fix: engage at the first boundary with `launchEndTick(ai) === 0`, revalidating P there, in both the proof and the soak | Codex |
| R4-6 | MEDIUM | 32-14 | After launch the defender's start-up `setPriorities` clears the handlers until its next reconsideration (`trees.ts:1506-1510`, `engine.ts:186-198, 461-474, 499-508`), so an abandonment in that gap gets no timer response. Fix: record before the hand-off whether `shipLaunchedEscapePod` has an active handler, classify the handlerless case apart from the cohort, keep the fully observed on-time floor | Codex |
| R4-7 | LOW | 32-14 | `read_first` cites `32-REVIEWS.md` 311-313 for R3-1 to R3-3 (they are at 330-332); `:290` says two companion files are excepted while the preservation command at `:318` excepts four; the proof names the private `entityHasHostileTarget` (use the view's `hasHostileTarget(id)`) | Opus, Codex, Fable |
| R4-8 | LOW | 32-12 | The refusal bound "about 175,000 decicredits" covers only the insurance branch; legal-status settlements pay `(5 + government) * legalStatus` (`PlayerEntityContracts.m:100, 112`) with `legalStatus` up to 65,535 (`limits.ts:213, 552`), so up to about 27.5 million decicredits for 35 crews, still negligible against `Number.MAX_SAFE_INTEGER` | DeepSeek, Codex (Y3) |
| R4-9 | MEDIUM | 32-12 | One more side effect: with a kept rescuee the player can buy a full manifest (`trade.ts:163-178` counts the manifest only); launch appends it behind the rescuee (`event-router.ts:445-452`) and the next combat step's `sanitizeCombat` truncates the hold to capacity (`step.ts:317`, `state.ts:51-56, 522-538`), so the last paid pod disappears. Decision: name it among the accepted side effects (the path stays unreachable in play), and add the case to the refusal test as a documented expectation | Codex |
| R4-10 | LOW | 32-04 | The live count is a net total (`world.ts:680-681`), so a cancelling pair is invisible, and chunked advances cannot show an every-tick invariant. Fix: advance one tick at a time for that assertion and call the count a consistency check | Codex |
| R4-11 | LOW | 32-06 | The manifest's draw-site entry carries no fixture name (`tests/oracles/ai/schema.ts:823-828`); check the new fixture's recorded draw against the manifest's `file:line:column` key directly | Codex |
| R4-12 | LOW | 32-13 | Row 5's salvager clause: Oolite adds `[self velocity]` (`ShipEntity.m:7856-7859`), the dying ship's total velocity including its forward motion (`:11158-11166`); say so, and keep the capsule's own forward speed as a separate term | Codex |
| R4-13 | LOW | 32-08 | `releaseTow` still writes `createShuttleAi(<the due tick>)`; apply 32-07's settled `tick + 1` | DeepSeek |

## Round 5 (narrow, plans at `50746235`)

Brief `.review-diagnostics/20261220-round5/brief.md` (the diff `56047565..50746235`). Codex `gpt-6.3-astra` at `high` took
21 % of its 5-hour window. Verdicts: all five NON-BLOCKING (Opus 3, Fable 3, Codex 6, SubQ 1, DeepSeek 1). Every round-4 fix
holds against the source. The stop rule is met (nothing blocking by any reviewer); the findings below are cheap plan-text
fixes and are applied, and their diff gets one more narrow round per the review-after-every-fix rule.

### Votes

Z1 (the proofs can demote a class only for a real simulation reason): AGREE three of five (Opus and Codex OBJECT, fixed by
R5-1 and R5-3). Z2 (handlerless hulks counted apart): AGREE five of five. Z3 (the R4-9 expectation pinned, the purchase
refusal out of scope): AGREE five of five.

### Findings

| # | Sev | Plan | Finding | Raised by |
|---|-----|------|---------|-----------|
| R5-1 | MEDIUM | 32-14 | `victimFor` fixes the lowest-id victim before the attacker search, and since R4-1 attacker eligibility depends on that victim's distance from the station, a near-station lowest-id victim (a station patrol, say) reports "no attacker" while a far member of the class would pair. Fix: walk the class's eligible victims in id order and take the first with an attacker, in both the proofs and the soak; "no pair" only when none has one | Opus, Fable, Codex |
| R5-2 | MEDIUM | 32-04 | `probe.sim.entities` is published only per rendered frame (`probe-publisher.ts:596-608`, `render-driver.ts:963-968`); `advanceTicks` does not publish it (`sim-driver.ts:709-754`), so an in-page `advanceTicks(1)` loop reads a stale count (the cited `combat.spec.ts:737` loop works only for the economy probe). Fix: after each single-tick advance wait until the published `sim.tick` equals the returned tick (the frame-wait pattern at `combat.spec.ts:326-333`), then read the count | Opus, Codex |
| R5-3 | MEDIUM | 32-14 | The proof's only evidence of a hit is its own recording wrapper, so a broken wrapper looks like "no hit". Fix: a compulsory, non-skippable positive control in the staging proof file: a known nonlethal laser hit through the real step must be recorded with the matching victim, aggressor and tick; a qualifying hit seen through `shipHit` (`ledger.ts:346-355, 549-557`) without its wrapper record is a hard failure | Codex |
| R5-4 | MEDIUM | 32-09 | The R4-3 fallback hands an unproven defender class to 32-09's unit cases, which cover a police Viper but no `defense-ship` tree (separate flags, `flags.ts:227-235, 252-260`; station defenders use it, `population/spawn.ts:955-970`). Fix: run the positive self-destruct case over a police tree and an active CLASS_POLICE `defense-ship` tree, and pin the handlerless interval right after launch | Codex |
| R5-5 | LOW | 32-14 | A plain-pirate pair is checked beyond 51,200 m only at the staging instant; the victim can drift inside within the 3,600-tick window and the pirate flees. Fix: assert `isFleeing` false at each attacker reconsideration up to the hit and name the station range as the cause when it fails, or require a margin of the victim's speed times 30 s | Opus |
| R5-6 | LOW | 32-14 | The proof's schedule says "the defender at tick 1,200" while the soak re-stages it every 7,200 ticks up to 36,000; say "tick 1,200 and every 7,200 ticks after, up to 36,000" | Fable |
| R5-7 | LOW | 32-14 | "The survival cohort is every other hulk" reads as including the handlerless hulks classified apart just before; say "every other hulk not classified apart" | DeepSeek |
| R5-8 | LOW | 32-06 | The `node -e` manifest gates (`:177`, `:180`, `:248`) run on the host; 32-09 and 32-10 wrap the same kind of check in `docker compose run --rm test` | Fable |
| R5-9 | LOW | 32-12 | The legal-status formula is at `PlayerEntityContracts.m:98, 126` (not `:100, 112`); "nothing is cut with the 20 t hold" holds only with one kept rescuee (say "when kept entries plus loaded pods exceed 35") | Codex, SubQ |

## Round 6 (narrow, plans at `cbb3df91`)

Brief `.review-diagnostics/20261220-round6/brief.md` (the diff `50746235..cbb3df91`). Codex `gpt-6.3-astra` at `high` took
16 % of its 5-hour window. Verdicts: all five NON-BLOCKING for the second round running (Opus 2, Fable 4, Codex 6, SubQ 0,
DeepSeek 1). The round-5 fixes hold. The findings below are small, but three of them would make a correct implementation
fail a test (R6-1, R6-3, R6-5), so they are applied; their diff gets one more narrow round.

### Votes

V1 (the positive control and `pairFor` close the non-simulation routes to a demoted class): AGREE four of five (Codex
OBJECT: R6-1, R6-2). V2 (32-09's defender and handlerless cases): AGREE four of five (Codex OBJECT: R6-3, R6-4).

### Findings

| # | Sev | Plan | Finding | Raised by |
|---|-----|------|---------|-----------|
| R6-1 | MEDIUM | 32-14 | The unrecorded-hit check infers a laser hit from `shipHit` plus the attacker's `laserFired` in the same step, but a missed shot also emits `laserFired` (`step.ts:890-909`) and a scrape between the pair emits the same `shipHit` (`collide.ts:1035-1056`, `ledger.ts:549-557`) with no laser reaction (`ledger.ts:346`), so a correct wrapper can hard-fail. Fix: take the independent laser evidence from the ledger's laser `HitReaction` records (a test-only pass-through observer), keeping the control's event assertions | Fable, Codex, DeepSeek |
| R6-2 | MEDIUM | 32-14 | The check requires the victim alive after the step, but a nonlethal first hit qualifies for `shouldAbandon` even when another hit kills the ship that tick (reactions run before the kills, `step.ts:1497, 1516-1528`; `tests/sim/combat/hit-reaction.test.ts:161-189`). Fix: judge each reaction by its own positive `energyRemaining` and the victim's abandonment state at that reaction; a mutation drops only the first nonlethal record of a victim killed in the same step | Codex |
| R6-3 | MEDIUM | 32-09 | `params.hs` asserted null fails on a correct implementation: `setPriorities` writes null through `writeSlot` (`engine.ts:191-197`), which deletes the property (`state.ts:492-500`). Fix: `readSlot(ai.params, "hs")` is null (as `behaviours-pirate.replay.test.ts:335`), with `isStarted(ai)` and a cleared launch end | Codex |
| R6-4 | LOW | 32-09 | The cited fixture `station-launch.test.ts:455-472` releases a police launch, not a defender; cite `:257-270, 1312-1319` or queue only the defender and assert `role === "defense_ship"` and station ownership | Codex |
| R6-5 | MEDIUM | 32-04 | The spawn hook requests a redraw without advancing the tick (`probe-publisher.ts:202-206, 362-376`), so the tick wait passes at once and the baseline count can be pre-spawn. Fix: wait for a fresh rendered frame after the spawn before the baseline (`combat.spec.ts:292-299`); keep the tick wait for later advances | Codex |
| R6-6 | LOW | 32-04 | About 300 frame-bound ticks with no test timeout (`playwright.config.ts` sets none); name a `test.setTimeout` as `budget.spec.ts:81` and `autosave.spec.ts:75` do | Fable |
| R6-7 | LOW | 32-14 | The positive control's shooter is "any class"; a plain pirate near the station flees (R4-1) and the non-skippable control fails for a simulation cause. Fix: take the control's pair through `pairFor` / `attackerFor`'s rule | Fable |
| R6-8 | LOW | 32-14 | "On the same world" reads as one shared twin; the control builds its own fresh Dizaoner `trafficTwin` as each class proof does | Opus |
| R6-9 | LOW | 32-14 | A station-range flee is named as a staging cause and also listed as an `it.skip` reason. Fix: `attackerFor` prefers an eligible interceptor-tree attacker; a plain pirate that still flees inside 51,200 m is accepted explicitly as an `it.skip` reason ("the primitive does not hold near the station"; Oolite's own pirates break off there) and the rules-file doc line says so | Opus |
| R6-10 | LOW | 32-12 | The must-have at `:41` still states the loss unconditionally; qualify it as `:153` does | Codex |
| R6-11 | LOW | 32-01, 32-02 | Host `node -e` gates remain at `32-01:200` and `32-02:260`; prefix with `docker compose run --rm test` | Fable |
| R6-12 | LOW | 32-14 | Ledger cites `HOSTILE_STATION_RANGE` at `conditions-combat.ts:45`; it is `:46` | Opus |

## Round 7 (narrow, plans at `1308c345`)

Brief `.review-diagnostics/20261220-round7/brief.md` (the diff `cbb3df91..1308c345`). Codex `gpt-6.3-astra` at `high` took
12 % of its 5-hour window. Verdicts: all five NON-BLOCKING for the third round running (Opus 3, Fable 2, Codex 3, SubQ 1,
DeepSeek 2). Every round-6 fix holds except one paragraph: 32-14's new "unrecorded-hit check" case, where all five found
the same defect. The fixes below are wording inside that one paragraph and its guard mutation; the orchestrator applied
them directly (`32-14-PLAN.md`, ledger `### Round 7`). The stop rule has held for three rounds, the remaining findings
touch one test case whose own guard mutations check it at execution, so review closes here.

### Votes

U1 (the hit check fails only on a real missing record): AGREE one of five (SubQ); Opus, Fable, Codex and DeepSeek OBJECT
for R7-1 and R7-2, both fixed below.

### Findings

| # | Sev | Plan | Finding | Raised by |
|---|-----|------|---------|-----------|
| R7-1 | MEDIUM | 32-14 | The wrapper record (victim, aggressor, tick, stream) cannot tell the case's two nonlethal reactions of one pair and tick apart, so ledger-order matching reports the second when the first record is dropped and "exactly the first" fails a correct implementation. Fixed: the wrapper also records `hit.energyRemaining` (strictly falling for successive hits on one victim in one call) and `unrecordedHits` matches on victim, aggressor, `energyRemaining` and step | all five |
| R7-2 | MEDIUM | 32-14 | `applyLedger` marks nothing dead (`ledger.ts:301-305`; the kill is `killShip` in `step.ts:1516-1528`), so the round-5-rule guard mutation could survive the case. Fixed: the case applies the returned lethal hit through the real `killShip`, asserts the victim gone from the live store, and keeps the pre-step abandonment state apart | Opus, Fable, Codex |
| R7-3 | LOW | 32-14 | "On a bare world" can read as the forbidden bare `aiWorldTwin`. Fixed: `createWorld` with two spawned ships as `hit-reaction.test.ts:144-147` | Opus |
| R7-4 | LOW | 32-14 | `hit-reaction.test.ts:161-189` stages one nonlethal and one lethal record, not two nonlethal. Fixed: the victim's energy is above the sum of the two nonlethal damages and below the sum of all three; `:115-140` and `:161-189` are cited as the pattern | DeepSeek |
| R7-5 | LOW | 32-14 | The rationale still called the wrapper the only evidence of a hit. Fixed: the only evidence that a hit reached `shouldAbandon`; the ledger observer is the evidence that it landed | Codex |

## Round 8 (micro, `1308c345..6b0a7935`, 32-14 Task 3 only)

Run in parallel with wave 1 (plans 32-01 and 32-03, untouched by the diff). Codex `gpt-6.3-astra` at `high` took 3 % of its
5-hour window. Verdicts: all five NON-BLOCKING; vote T1 (the "unrecorded-hit check" case passes on a correct
implementation and fails under the R6-2 and round-5-rule mutations) AGREE five of five. The one finding is applied in the
same commit as this record; review of the phase's plans is closed.

| # | Sev | Plan | Finding | Raised by |
|---|-----|------|---------|-----------|
| R8-1 | LOW | 32-14 | After `killShip` the victim is marked dead but stays in `world.store.live` until a commit (`store.ts:28-29`, `world.ts:1421-1426`), so "gone from the live store" can fail a correct implementation or let the mutation survive. Fixed: commit the world, then assert `world.store.get(victim)` undefined and no live entry with the id | Opus, Codex |

## Code review — plan 32-07 executor deviation (E-449), 2026-12-20

Plan 32-07's executor replaced the plan's police crew rule (every `wingman` is a home-system police pilot; the role
`police-witchpoint-patrol` is `interceptor`) with a rule keyed on the AI tree the ship was created with, because no
set-up escort in Wegolite carries the role `wingman` and witchpoint wing members lose the witchpoint role when they
join their leader. A narrow review of `c2b6bc5b..b6bb3a7a` (`crewRuleOf`) and E-449 ran with all five reviewers
(diagnostics `.review-diagnostics/20261220-code-e449/`).

| Reviewer | V1 premise | V2 keep the rule | V3 E-449 | Verdict |
|---|---|---|---|---|
| Opus | AGREE | AGREE | AGREE | NON-BLOCKING |
| Fable | AGREE | AGREE | AGREE | NON-BLOCKING |
| Codex | AGREE | OBJECT | OBJECT | BLOCKING |
| SubQ | AGREE | AGREE | AGREE | NON-BLOCKING |
| DeepSeek | AGREE | AGREE | OBJECT | NON-BLOCKING |

Outcome: the executor's rule stays (V1 5/5, V2 4/5). Codex's HIGH (a station-launched Viper wingman gets a drawn
origin where Oolite gives the home system) is the already reviewed independent-traffic divergence E-450: telling a
station launch apart needs a traffic-launch marker that does not exist (32-07 Task 3 row 4). Rejected as a code
change; resolved in wording by scoping E-449's agreement to packs added in space with a pointer to E-450.

Applied (one commit after this review):
- tests for every unpinned branch: the witchpoint role without its tree; a hull listing both `police` and
  `interceptor`; a lane interceptor patrol whose roles were rewritten to `police`; repopulator-launched lane packs
  (both hulls) and an interceptor wing, before and after members take `wingman` (each fails under its mutation);
- E-449: agreement scoped to packs added in space with the E-450 pointer; the escort divergence restated as "the
  bounty the rule reads gives a different clean/wanted answer from the mother's at set-up"; "`escorts` or
  `escort_roles`"; this review added to the credit;
- E-450: the Wegolite cell names the witchpoint and lane-tree branches that now decide police traffic;
- `abandon.ts` doc comments: the `wingman` branch no longer claims to mirror `setUpOneEscort:`.

### Round 2 — ef297fcd

| Reviewer | W1 | Verdict |
|---|---|---|
| Opus | AGREE | NON-BLOCKING |
| Fable | OBJECT | BLOCKING |
| Codex | AGREE | NON-BLOCKING |
| SubQ | AGREE | NON-BLOCKING |
| DeepSeek | AGREE | NON-BLOCKING |

All five found the new "leader's role rewritten to police" case a no-op: a populated interceptor already carries the
role `police` (`kit.ts:504`), so it repeated the existing lane-interceptor case. Fixed (Fable's lone HIGH, cheap):
the case now builds a repopulator-launched interceptor pack, asserts its followers carry `interceptor`, rewrites them
to `police` and expects `interceptor` with a drawn origin; it fails when the lane branch trusts `ship.role`.
Also applied: E-449 and the `crewRuleOf` doc name only the lane patrols and witchpoint wings as relaunched by the
repopulator (never a station patrol); E-450 is scoped to the independently launched ship, names the fall-through for
non-police traffic and says a set-up escort in the queue keeps its home origin (E-449); FIDELITY line references
follow the moved lines.

### Round 3 — 0236f181

All five reviewers NON-BLOCKING, W1 AGREE, no findings. Lint on the remote passed at `0236f181`. The E-449 code
review is closed.

## Code review — plan 32-13 FIDELITY rows and the capsule hint, 2026-12-21

Scope: the first-use hint (D-13) and rows E-451 to E-455, which the executor marked "not yet reviewed" (E-453 is
`faithful`). Reviewers: Opus (subagent), Codex (gpt-6.3-astra, high), SubQ, DeepSeek. Fable was left out to keep its
weekly headroom for plan 32-14. Diagnostics: `.review-diagnostics/20261221-code-3213*` (untracked).

| Round | Commit reviewed | Verdicts | Outcome |
|---|---|---|---|
| 1 | 1ac98b78, 9dd9653f | 3 NON-BLOCKING, Codex BLOCKING | Codex HIGH confirmed by the orchestrator: E-455 missed Oolite's tumble on scooping (`ShipEntity.m:11343-11345`) and `applyThrust:`'s early return while tumbling (`:5817-5827`); E-454's reload sentence was wrong. All four found mis-pointed references (E-173 rows and nine others). Fixed in d8ed8b09 (with E-452's reason and E-451's span) |
| 2 | d8ed8b09 | 3 NON-BLOCKING, Codex BLOCKING | E-455 omitted the tow's retained destination and range, the rate ramp, and stated the 2 s / 50 m bound unconditionally. Fixed in 0d6531c4 |
| 3 | 0d6531c4 | 3 NON-BLOCKING, Codex BLOCKING | E-455 still claimed the paths converge (steering accepts a heading within `max_cos`, `:9486-9491`); salvager-death rates omitted. Fixed in 92815bec: the row now says the path is not reproduced |
| 4 | 92815bec | 2 NON-BLOCKING, Codex and DeepSeek BLOCKING | "flies toward" conflated steering and propulsion (both capsules hold desired speed 0). Fixed in 2d0579d8 |
| 5 | 2d0579d8 | 3 NON-BLOCKING, Codex BLOCKING | Oolite's approach controller may set half the current speed (`:5085-5097`); the first seconds needed the ordinary-case qualifier. Fixed in a980c5b7 |
| 6 | a980c5b7 | 3 NON-BLOCKING, Codex BLOCKING | "sooner" for the second decision is possible, not certain. Fixed with the other LOW wording in e14cd1f7 |
| 7 | e14cd1f7 | Codex confirmation: NON-BLOCKING, 0 findings | Closed |

Votes at close: the hint text and trigger (X1) AGREE 4/4 in round 1; E-452 and E-454 (Y2) AGREE 4/4 in round 2;
E-453 (X3) AGREE 4/4; E-455 kept by all four (Z1) by round 6, confirmed by Codex in round 7. The hint's full stop
(the only hint ending in one) is left as the owner's D-13 wording.
