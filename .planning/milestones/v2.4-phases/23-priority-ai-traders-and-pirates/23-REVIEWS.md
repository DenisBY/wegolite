---
phase: 23
round: 6
scope: "round 6: round-5 fix diff b8fc1ec1..0e4279f9; rounds 1-5 kept below"
reviewers: [fable, opus, sonnet]
reviewed_at: 2026-12-01T23:30:00Z
plans_reviewed_at: 0e4279f9
models:
  fable: "fable (Claude Agent subagent)"
  opus: "opus (Claude Agent subagent)"
  sonnet: "sonnet (Claude Agent subagent)"
---

# Cross-AI Plan Review — Phase 23 (round 1, full)

<!-- gsd:plan-revision-conflicts:begin -->
## Plan-Revision Conflicts
<!-- gsd:plan-revision-conflicts:end -->

> Brief: `.review-diagnostics/20261201-round1/brief.md`. All three reviewers returned **BLOCKING**:
> - fable: 4 HIGH, 7 MEDIUM, 3 LOW
> - opus: 2 HIGH, 9 MEDIUM, 7 LOW
> - sonnet: 2 HIGH, 5 MEDIUM, 7 LOW
>
> Two of the findings ask for a D-16 amendment, which goes to the three-model consensus: `.review-diagnostics/20261201-round1/d16-consensus.md`.

## Consolidated findings

Findings are deduplicated across the three reviewers and grouped by theme. The reviewers who raised each one are listed in brackets.

### HIGH

1. **`alertCondition` is derived in Oolite, not stored** [fable, opus, sonnet] (plans 23-04, 23-08, 23-12).
   - The plans give the AI an `alert` param slot that no plan ever writes.
   - In Oolite, `realAlertCondition` is computed: `OOJSShip.m:658-659` and `ShipEntity.m:12868-12940`.
     - It is RED (3) when the ship has a hostile target or energy is below max/4, or when a defense target, group member or escort-group member in scanner range is hostile (or is the player with weapons online).
     - Otherwise it is YELLOW (2), and 0 only when docked. An inert NPC therefore reads 2.
     - `hasHostileTarget` is defined at `ShipEntity.m:6430-6444`.
   - `conditionInCombat` (`oolite-priorityai.js:1516`) depends on it, so in a real world no trader or escort would ever enter combat. The fixture replays hide this, because `fakeView` answers from fixture facts.
   - **Fix:**
     - Derive `alertCondition` in `view-impl.ts`.
     - Add `hasHostileTarget(id)` and `isFleeing(id)` to the view.
     - Drop the `alert` slot.
     - Add a world-level test that builds the RED and YELLOW cases.
2. **No `aiStarted` and no first think** [fable, opus, sonnet] (plans 23-08, 23-18, 23-24).
   - 23-24 spawns ships with `wakeTick: 0, nextThinkTick: MAX_UINT32`, so they never think (`step.ts:159-163`).
   - Oolite's startup (`ShipEntity.m:2348-2363`; `oolite-traderAI.js:30-56`) runs:
     - the constructor, including the `playerRoleAssessment` draws at `:1184/:1200`; an escort's draw writes into its leader's state;
     - `setCommunicationsRole` (`:492`, `:543`);
     - the role flags and `oolite_friendlyRoles`;
     - `setPriorities`, whose first-wake draw is at `:578`.
   - For a launched ship, Oolite runs the same sequence at launch end, before `shipLaunchedFromStation`.
   - **Fix:**
     - An initialisation think, due at spawn, that runs the role's startup in Oolite's order on the ship's own AI stream.
     - Record a fixture with a leader and an escort in both id orders.
     - Run the same initialisation at launch end in 23-18.
     - Correct 23-24's spawn literal.
3. **No way to read another ship's shared state** [sonnet] (plans 23-04, 23-06, 23-12).
   - These Oolite paths read another ship's values:
     - the leader's `oolite_player_role` (`:1179-1188`);
     - the leader's `cargodemandpaid` (`:1638`, trader-tree row 1);
     - cargo demand (`:2042-2070`, `:3599-3608`).
   - Plan 06 adds only `writeShared`.
   - **Fix:** a closed `sharedParam(id, key)` member on `WorldView`, subject to D-16 consensus Q3.
4. **Cross-ship effects outside the D-16 closed set** [fable] (plans 23-06, 23-20, 23-22).
   - `behaviourRepelCurrentTarget` (`:3517-3527`) makes the escorts stand down.
   - `noteDistraction` (`:1062-1074`, called from `:5450-5468`) sends `shipAttackerDistracted` to the old target.
   - **Fix:** D-16 consensus Q2.
5. **Self-addressed events under the D-16 FIFO drain change wake times** [fable] (plans 23-11, 23-23).
   - `requestHelpFromGroup` delivers to the requester itself (`ShipEntityAI.m:324-335`), and the self-handler `:5093-5107` behaves differently depending on whether delivery comes before or after `performAttack`.
   - 23-23 Task 2 forbids divergence, but allows a residual only for `group/` fixtures.
   - **Fix:** D-16 consensus Q1. In any case, define the replay comparison unit as "decisions per think after that think's drain" [opus].

### MEDIUM

- **Param key budget** [fable, opus, sonnet] (23-08, 23-18, 23-06). The planned additions take the count from 27 to about 31-35 keys, against a test cap of 28 and a snapshot bound of 32. 23-08's "within 28" claim is false. See D-16 consensus Q4.
- **Engine calls that return values** [opus] (23-06, 23-19, 23-03, 23-08).
  - `exitSystem` (`:3085-3091`, `:3254`) and `offerToEscort` (`:3445`, `:4784`) return a boolean that Oolite branches on.
  - **Fix:**
    - Make those two `ShipControl` members return `boolean`.
    - Record return values in the oracle's `call` entries.
    - Have `recordingControl` and `fakeView` return the recorded value.
- **`exitSystem()` with no argument** [sonnet] (23-19, 23-20, 23-07).
  - When no destination is given, Oolite picks one at random within `0.1 × fuel` using ranrot (`ShipEntityAI.m:2432-2437`). FleeCombat reaches this path (`:3240-3262`).
  - **Fix:**
    - Destination -1 means "pick from `systemsInRange(0.1 × fuel)`" on the actor's AI stream.
    - Add a FIDELITY row for the stream difference.
    - Add a `trader/losing-flees-witchspace` fixture.
    - `notifyGroupOfWormhole` after retirement is a no-op.
- **Hit reactions** [fable, opus, sonnet] (23-21).
  - Oolite posts no `shipBeingAttacked` or `shipAttackedOther` on a lethal hit: `respondToAttackFrom` runs only when `energy > 0` (`ShipEntity.m:11480-11483`, `:2692-2694`).
  - The primary aggressor and found target are set by the engine at the hit (`:11473-11475`) and at a near miss (`:10231-10232`, `:10440-10448`), before the event. They are cleared in `noteLostTarget` (`:8787-8789`).
  - **Fix:**
    - Skip the events when the hit is lethal.
    - Write the aggressor and found target in a closed engine-side write at reaction time.
    - Test that an ignored friendly-fire hit still sets the aggressor.
- **`messageTime` state** [fable, opus] (23-06, 23-15).
  - Oolite's distress gate is `messageTime > 2 * randf()` (`ShipEntityAI.m:693`).
  - `messageTime` is set to 6 when a message reaches the player (`ShipEntity.m:12322`, `:12394`) and decays (`:2224-2227`). It also suppresses repeats (`:12332`).
  - **Fix:** a message-expiry slot written by `broadcastComms`.
  - The distress cargo-dump "cut" is not real: JS calls `broadcastDistressMessageWithDumping:NO` (`OOJSShip.m:3663`). Delete that cut row.
- **Tree choice by role** [sonnet] (23-24).
  - `autoAImap` sends every trader role to `oolite-traderAI.js`, but the trader script picks its flags by role (`oolite-traderAI.js:36-57`).
  - **Fix:**
    - Map role to tree id.
    - Test that a spawned `trader-courier` gets the courier tree.
    - Decide what `sunskim-trader` maps to.
- **The spawn literal trips `fire-decision-source`** [opus] (23-24). The guard flags `aiKey: "…"` in `src/` outside `src/sim/ai/**`. **Fix:** a builder in `src/sim/ai/`, for example `createPriorityAi(tree)`.
- **`MAX_MESSAGE_CHARS` removal breaks `tests/app/hints.test.ts`** [opus] (23-13). **Fix:** add that test file to `files_modified` and say what replaces its length assertions.
- **Escort scanner** [opus] (23-04, 23-16, 23-06).
  - `oolite_flag_scanIgnoresUnpowered` selects `checkScannerIgnoringUnpowered` (`OOJSShip.m:3712-3716`), which skips `CLASS_ROCK` and `CLASS_CARGO`.
  - **Fix:**
    - Add `scanner(self, ignoreUnpowered)`.
    - Add an escort fixture with a pod on the scanner.
- **Witch-jump blocker order** [fable, opus] (23-19).
  - Oolite searches `sortedEntities` by distance from the player (`ShipEntity.m:12498-12536`, `Universe.m:5088-5097`), not in z order.
  - The C's order of checks is: motor, empty list, blocker, then destination (`ShipEntityAI.m:2394-2445`).
- **Docking stage rules** [opus] (23-17).
  - A stage advances within `2 × rangeAdvised + collision_radius` (`DockEntity.m:328-336`), with a speed halving at stage 1 within 1 km.
  - The stage points never include `port_corridor` (`:471-476`, an upstream quirk).
- **D-15 boundary pair** [fable] (23-07, 23-14).
  - A courier in transit always returns false before the cargo sum (`:2503-2523`, `noDockingUntilDestination`).
  - **Fix:**
    - Record the boundary pair with a plain trader.
    - Keep one courier fixture that shows the short-circuit.
- **D-13: the killer's own `shipTargetLost`** [fable] (23-05).
  - `noteTargetDestroyed` (`ShipEntity.m:8806-8811`) first calls `removeTarget`, then `noteLostTarget` (`:8673-8676`, `:8776-8796`). So the killer gets `shipTargetLost` and then `shipTargetDestroyed` at kill time, and its target is cleared.
  - **Fix:** do this as Oolite does (D-13 says "Oolite's behaviour").
- **Ident lock never reaches steering** [fable] (23-04, 23-21). Carry the ident target in `NpcStepFacts`, filled at `sim.ts:150`, and test it through the real step.
- **Criterion 5 says "byte-identically"** [fable] (23-01, 23-05, 23-26), while the plans allow D-04 re-pins. 23-01 rewords criterion 5 to allow re-pins of the D-13 and ident-lock moves, each with its measured cause.
- **23-23 size and contradiction** [opus]. Define the comparison unit, apply the residual mechanism to every fixture with nested (depth ≥ 1) events, and consider splitting the escort-tree and D-16 replays.

### LOW

- The D-17 mutual kill needs a FIDELITY row [sonnet].
- 23-18 needs the occupancy clauses (`DockEntity.m:906-971`: player-reserved dock, 5 km, not docked) [sonnet]. Store the last-launch time in a field decided up front [sonnet, opus].
- 23-09 and 23-27 cite the wrong line: `:3858-3860` is the scoop branch; intercept is `:3821-3827` [sonnet].
- The D-01 wording versus plan 17: the stand-in replaces the queued off-axis stages i = 6..8 and the queue [sonnet].
- 23-03 has unclear "cargo not profitable here is false" wording. The `AI_HARNESS_SENTINEL` re-export and the stubs for engine-side ranrot/randf draws need spelling out [sonnet].
- 23-15: state that `crew` is never needed for comms, and that the `commsMessageReceived` arguments are `(message, sender)` [sonnet, opus].
- 23-02: the wreck probe may produce no wreck (`ShipEntity.m:8047`, `:8055`). Explode several ships or retry. Also, E-150 is plan 23-29, not 23-21 [opus].
- 23-04: the memoised z-list can go stale after mid-tick retirements. Filter dead ids at read time [opus].
- 23-11: give the shared per-tick budget a home (a transient, unhashed `World` field, reset each tick) [fable].
- 23-14: `view.test.ts` holds the exhaustive `Record<keyof WorldView, true>` and must be in the plan's files [fable].
- 23-25: state the "once per entry" rule for `aiFaulted` [fable].
- 23-17/23-18: the corridor tripwire token [fable].
- 23-28: correct the stated reason for the launching exemption [opus].
- 23-29: the sub-wreckage of a burnt-out wreck (`canReleaseSubWreckage`) [opus].

## Full reviewer reports

The full text of each report is in the session record. The consolidated list above keeps every finding and every citation.


---

# Cross-AI Plan Review — Phase 23 (round 2, narrow: the round-1 replan diff)

> Brief: `.review-diagnostics/20261202-round2/brief.md`. Verdicts:
> - fable: **BLOCKING** (2 HIGH, 8 MEDIUM, 5 LOW)
> - opus: **BLOCKING** (2 HIGH, 6 MEDIUM, 6 LOW)
> - sonnet: **NON-BLOCKING** (0 HIGH, 3 MEDIUM, 7 LOW)
>
> Round-1 HIGH findings 1, 3 and 4 are resolved. HIGH 2 is resolved for spawn but not for launch (R2-H2 below). HIGH 5 is resolved in mechanism, except that the script-side target clear has no producer (R2-H3 below).
>
> The flagged choices (planner list 1-10):
> - All three reviewers agree with choices 1 and 3-10.
> - Choice 2 (`StationRecord.lastLaunch` on the D-08 path) is accepted, but its omit rule is wrong (R2-M3).
> - Choice 3 (escort capacity packed in `gp`) is agreed, but opus says the value must count spare empty-role slots too (R2-M5).

## Round-2 consolidated findings

### HIGH
- **R2-H1 [opus] — 23-11/23-22: kill-event rows trip the `kill-credit-consumers` guard.**
  - The guard (`tests/guards/kill-credit-consumers.test.ts:41-44`, `:66-73`) bans `shipTargetDestroyed` and `shipKilledOther` in `src/**` outside `types.ts` and `kill.ts`.
  - 23-11's ENGINE_EFFECTS has rows for both names, and its HANDLER_SETS has a `shipKilledOther` key, all in `handlers.ts`.
  - **Fix:**
    - Drop both ENGINE_EFFECTS rows. They are redundant: the victim is dead, and `defenseTargets` lists live ids only.
    - Move the `shipKilledOther` HANDLER_SETS entry into 23-22.
    - Widen 23-22's allow-list to `handlers.ts` and `responses.ts`, for that one name only.
    - Add the guard to 23-11's verify.
- **R2-H2 [opus, fable] — 23-18/23-08: the launch end cannot be stored.**
  - 23-08 makes every engine-slot accessor a no-op unless the AI has started. 23-18 writes `setLaunchEndTick` before the start, so the write is dropped and the launch never ends.
  - **Fix:**
    - In 23-08, let the launch-end and `maxEscorts` accessors act on any priority-built component (`tree` present).
    - `startPriority` keeps the engine slots (`timers`, `gp`, `refs`, `def`), as Oolite's constructor never touches those ivars.
    - Add a property test for a write on an unstarted component.
    - Say what a launched ship with `ai: null` does.
- **R2-H3 [fable] — a script-side target clear has no `noteLostTarget` producer (D-21's fourth example).**
  - JS `this.ship.target = null` runs `setTargetForScript:nil` (`OOJSShip.m:1383-1385`), then `removeTarget` (`EntityOOJavaScriptExtensions.m:126-147`), then `noteLostTarget` (`ShipEntity.m:8673-8676`, `:8774-8797`).
  - With a valid target, that clears the defense target and a matching aggressor and fires `shipTargetLost` synchronously. The handler calls `reconsiderNow` (`oolite-priorityai.js:5613-5616`).
  - Sites include `:2929`, `:2972`, `:3530`, `:3961`, `:5377`, `:5537`, `:5654`.
  - **Fix:**
    - A target clear by a `drainAfterThink` module that holds a valid target runs `noteLostTarget`: the `def` and aggressor clears, then `shipTargetLost(a = target, b = target)`, delivered inline per D-21.
    - Gate it by the module flag.
    - Specify the same behaviour in 23-03's ship Proxy.
    - Add one fixture, and replay it in 23-20 and 23-22.

### MEDIUM
- **R2-M1 [opus, fable, sonnet] — 23-06: `cargodemandpaid` must not be cross-ship writable.** Oolite writes it only on the ship itself (`oolite-priorityai.js:3460`; deletes at `:1519`, `:1568`). The cross-ship writable fields are `cargodemand` (`:3681`), `cargodemanded` (`:3672`) and `cargodemandmet` (`:2081`). Add a refusal test.
- **R2-M2 [opus, fable, sonnet] — 23-35: `offerToEscort` omits `canAcceptEscort` (`ShipEntity.m:11905-11924`).**
  - Port the refusals in the C's order: the mother holds docking instructions (the stand-in's `dock` slot); the scan classes differ; a clean mother meets a non-clean offerer; the mother is an escort, or the offerer is not one by primary role.
  - Add one refusal case per clause.
  - Escort capacity must also gate `acceptAsEscort` (`:11946-11956`).
  - On refusal, `suggestEscortTo` sets the owner (`ShipEntityAI.m:670`).
- **R2-M3 [opus, fable, sonnet] — 23-18: `lastLaunch` omit rule and domain.**
  - A blocked attempt writes `now - 6 s + 2 s` (`DockEntity.m:959`) even while `launched == 0`.
  - **Fix:**
    - Omit the field on its own default (absent), and include it in `isPristineStation`.
    - Use an unsigned "launch blocked until" tick or a defined domain, so `now - 4 s` cannot underflow.
    - State the first-6-s rule (Oolite's initial `last_launch_time` is 0), or record it in FIDELITY.
    - Consider `noteDockingForShip` (`:531`).
    - Add a round-trip test of a block before the first launch.
- **R2-M4 [sonnet, fable] — 23-34: `sharedParam(target, key)` has no reader id.**
  - The guard is `isStarted(target.ai)`, from `state.ts`, which owns the key. Test it with "a non-priority AI".
  - `sharedParam("cd")` returns only the cross-ship-readable `oolite_intership` fields, never `oolite_cargoDropped`.
- **R2-M5 [opus] — 23-34/23-24: escort capacity is Oolite's `_maxEscortCount`.**
  - The count includes empty-role "spare slots for wandering escorts" (`ShipEntity.m:1658-1678`; the anaconda template at `shipdata.plist:280-284`).
  - Take the count from `escorts.ts` (placed slots plus empty-role slots), and test it with an anaconda.
- **R2-M6 [opus, fable] — 23-34/23-12: `:1388` is reachable.**
  - `this.playerRole` is undefined after the constructor (`:63`) until `shipInRoleCategory(player)` (`:1316-1322`) sets it. So `threatAssessment` adds `pow(player.score, 0.33)/10` whenever the player's alert is below 3.
  - **Fix:**
    - Correct the note.
    - Add a `playerScore` fact (`standing.kills`, through `NpcStepFacts`), or record a FIDELITY cut.
    - Add a fixture with a non-zero score.
- **R2-M7 [opus] — 23-08/23-11: decoded state against inline writes.**
  - Make it a rule that the engine never holds a decoded `PriorityState` across a `ShipControl` call: write through on every access, or flush before and reload after.
  - Add a synthetic test in which an inline handler writes a slot that the think then reads.
- **R2-M8 [fable] — 23-05: the killer's second `shipTargetLost`.**
  - On its next update, a killer still in a tracking behaviour runs `noteLostTargetAndGoIdle`, which calls `noteLostTarget(nil)` (`ShipEntity.m:8696-8701`, `:8791-8792`).
  - Wegolite's steering already does this (`src/sim/npc/target.ts:166-179`).
  - Expect the second event when the killer is still tracking, and none otherwise, as in Oolite (D-13 follows Oolite).
- **R2-M9 [fable] — 23-32: `tests/e2e/hyperspace.spec.ts:661` asserts the old witch-blocked string.** Add the spec to 23-32's files and run it on the remote.
- **R2-M10 [fable] — 23-01/23-26: criterion 5's "exactly the two moves" contradicts the conditional re-pins in 23-02, 23-28 and 23-29.** Either name them in the criterion and the gate, or state that they lie outside criterion 5's worlds.
- **R2-M11 [fable] — 23-25: the "once per entry" rule for `aiFaulted` cannot be implemented as written.** Detect at the write site (the behaviour id before and after each think or handler, held in locals), or name a transient, unhashed `World` set.

### LOW
- 23-08: `createPriorityAi` arity is inconsistent: the truth says `(tree, dueTick)`, the task `(tree, dueTick, maxEscorts)`. `isStarted` is defined twice. Consider splitting 23-08, the largest plan at 135k [sonnet, fable].
- 23-33: the D-16 row must say that an event dropped by the budget, or sent to a recipient that has not started, loses its engine-side write [opus, sonnet, fable].
- 23-32: the witch-blocked FIDELITY row must name the pre-existing D-09 kind order and the approximate sort of `sortedEntities` [opus, sonnet].
- 23-35: "at most one event per recipient" should read "one per enumeration position" [opus].
- 23-26: `grep -c "nyquist_compliant: true"` passes vacuously. Use `rg -c '^nyquist_compliant: true$'` [opus].
- 23-34: `groupLeader` and a leader that has jumped: Oolite keeps it in `STATUS_ENTERING_WITCHSPACE` (`:2653-2662`). Match the `escort/mother-retired` stub, or record the difference [opus].
- The player-fleeing todo's stated reason is wrong: `PLAYER_FLEEING_LIKELY` is reachable without a cargo dump (`PlayerEntity.m:3081-3098`) [fable].
- 23-31: typecheck stays red between tasks. Use one commit, or say so [fable].
- `T-23-SC` is repeated in every plan. Accept it as the intentional per-plan row [sonnet, checker].
- D-24 wording: "no new private slot" [sonnet].
- 23-03: 14 files (13 fixtures), checker warning; accepted as fixture-heavy.


---

# Cross-AI Plan Review — Phase 23 (round 3, narrow: the round-2 fix diff 83f796c6..96f6de3b)

> Brief: `.review-diagnostics/20261202-round3/brief.md`. Verdicts:
> - fable: **NON-BLOCKING** (0 HIGH, 2 MEDIUM, 3 LOW)
> - opus: **NON-BLOCKING** (0 HIGH, 3 MEDIUM, 6 LOW)
> - sonnet: **NON-BLOCKING** (0 HIGH, 1 MEDIUM, 9 LOW)
>
> Plan checker at 96f6de3b: **VERIFICATION PASSED**.
>
> All round-2 HIGH and MEDIUM findings are resolved in executable plan text. All three reviewers agree with both planner deviations: the `shipKilledOther` name is allowed in `responses.ts` only, and `:1388` cannot be reached from the trader and escort trees. All three also accept the deferral of the player's own launch and dock moving the launch block (Phase 25: todo, FIDELITY row and tripwire).

## Round-3 consolidated findings (MEDIUM and LOW only; fixed before execution)

### MEDIUM
- **R3-M1 [opus, sonnet] — 23-08: dead ids in `def` are never pruned.**
  - The stored array grows over a long fight.
  - The sanitiser truncates array params at 64 (`limits.ts:32`, `sanitize.ts:309-311`), so a snapshot round trip would change `def`.
  - Oolite compacts its weak set on every `count` and every `containsObject` (`OOWeakSet.m:127-137`), and `addDefenseTarget` counts first (`ShipEntity.m:9669-9672`).
  - **Fix:**
    - Every `def` write drops non-live ids first, so the stored array never holds more than `MAX_TARGETS` (24).
    - Property test: after any sequence of adds and deaths, `def.length` is at most 24 and the params encode within the v5 bounds.
- **R3-M2 [fable] — 23-22/23-11: the kill-entry fragment creates a top-level import cycle (responses → engine → handlers → responses).**
  - **Fix:** do one of these:
    - build the standard set's kill entry where 23-23 wires `TREES` and `TREE_STARTS`, which is a point that imports both files;
    - or state that the fragment's module imports nothing at value level from `engine.ts` or `handlers.ts`.
  - Add a test that imports `responses.ts` first and then reads `HANDLER_SETS`.
  - Have `responses.ts` import `ResponseId` as a type only [sonnet].
- **R3-M3 [fable] — 23-35: escort acceptance and the `ownerId` model.**
  - **Fix:**
    - Name the fields that acceptance writes (`ownerId`, `escortSlot` as the first free slot, `groupId`) and write them before the events.
    - Drop the assertion "the owner is not yet the mother".
    - Record the two-group case as out of reach in Phase 23.
    - On refusal, clear `ownerId` only when the offerer is not a live escort of that owner, or record the difference.
    - Add the C's first branch: a mother with no group adopts its escort group (`ShipEntity.m:11960-11961`) [opus].
- **R3-M4 [opus] — 23-19/23-22/23-35: the wormhole target cleared at `:5654` has no counterpart in Wegolite.**
  - In Oolite, `addTarget:whole` comes before `wormholeSuggested` (`ShipEntityAI.m:610-630`, `:1425-1437`). The clear at `:5654` therefore always fires `shipTargetLost(null)`, which triggers `reconsiderNow`.
  - **Fix:** do one of these:
    - In 23-19, a "held wormhole" target marker: clear `nav.targetId` silently.
    - In 23-35, treat that marker as a valid non-ship target: post `shipTargetLost` with no `a` and no `b`, and do no `def` or aggressor clears. Add a world case for it.
    - Or add a FIDELITY row and drop the claim from 23-22 and 23-35.
- **R3-M5 [opus] — 23-20/23-07/23-35: `:3530` never fires in Oolite.**
  - The lazily created `escortGroup` includes the leader (`ShipEntity.m:5991-5999`), so the leader's own event comes from `:3525` inside the walk.
  - **Fix:**
    - Attribute the event to `standDownEscorts`' own-actor entry.
    - Change the 23-20 mutation to "`standDownEscorts` skips the actor".
    - State that `standDownEscorts` includes the actor even when it has no escort record.

### LOW
- 23-18: the launch tripwire must allow zero calls of `launchFromStation(` other than its definition [fable, opus, sonnet]. Reword "a hit taken while launching" as a `shipAttacked(a)` posted through `postAiEvent` [opus].
- 23-35: a depth-capped target-clear event repeats its clears late. Name it in the D-16 residual row as a 23.1 check [fable]. Define "holds docking instructions" as a stage being present [sonnet]. Fix the wording of the `invoke` signature [sonnet].
- 23-07: the citation should be `:2954`, not `:2956`. The attacked-while-docking attacker targets the trader, so it avoids the friendly-fire returns at `:5332-5350` [fable].
- 23-32: match the browser spec against the joined rows, because the message can wrap [opus].
- 23-05: change "exactly one per third-party holder" to "each third-party holder whose behaviour tracks its target", and make the test holders tracking ones [opus]. Record D-13's killer exception as "D-13 follows Oolite" [sonnet].
- 23-11: mark the `rg` gate as true only at that plan's commit [sonnet].
- 23-06/23-08: call `cargodemandpaid` "not cross-writable" rather than "private" [sonnet].
- 23-15: `comm` has three entries. 23-15 writes entries 0 and 1 only [sonnet].
- 23-34: the citation path should be `src/Core/Entities/PlayerEntityScriptMethods.m` [sonnet].
- Size: 23-11 and 23-07 are about 130k tokens each. Accept, or move small tasks out [sonnet].


---

# Cross-AI Plan Review — Phase 23 (round 4, narrow: the round-3 fix diff 802b1497..830df758)

> Brief: `.review-diagnostics/20261202-round4/brief.md`. Verdicts:
> - fable: **NON-BLOCKING** (0 HIGH, 0 MEDIUM, 6 LOW)
> - opus: **NON-BLOCKING** (0 HIGH, 2 MEDIUM, 5 LOW)
> - sonnet: **NON-BLOCKING** (0 HIGH, 1 MEDIUM, 5 LOW)
>
> R3-M1 to R3-M5 are resolved in executable plan text. The reviewers accept three things:
> - the broader R3-M2 composition root (`makePriorityAi` plus `PRIORITY_TABLES` in `src/sim/ai/priority.ts`);
> - escort-offer differences recorded in 23-33's escort-release row;
> - the rejected 23-07 citation (`:2956` is `this.ship.target = station;` at the pin).

## Round-4 consolidated findings (fixed before execution)

### MEDIUM
- **R4-M1 [sonnet; verified by the orchestrator against `eslint.config.js:237`] — the AI-zone lint allow-list rejects the composition root's imports.**
  - `AI_ZONE_IMPORT_REGEX_DEPTH1` allows only `./<name>.js`, `./pilots/<name>.js`, `../math.js` and `../world/{ids,view,control}.js`. So `src/sim/ai/priority.ts` cannot import `./priority/<name>.js`, and `lint` fails from 23-08 onward.
  - **Fix (23-08 Task 1):**
    - Widen the depth-1 allow-list with `\./priority/[a-z0-9-]+`.
    - Add positive and negative probes, and update the allow-list table in `tests/guards/ai-zone.test.ts`.
    - Add `eslint.config.js` to the plan's files.
    - Optionally, ban `../priority.js` in the depth-2 regex so that the composition-root rule becomes mechanical.
- **R4-M2 [opus] — 23-22/23-11: the kill entry reaches only the standard set.**
  - Oolite sets `handlers.shipKilledOther` inside `responsesAddStandard` (`oolite-priorityai.js:4888-4924`, `:4905`), and that function underlies nearly every behaviour's handler set.
  - **Fix:**
    - `handlers.ts`, which stays a leaf, exports a pure builder or a frozen list of the set ids composed with `responsesAddStandard`.
    - The root spreads `STANDARD_KILL_ENTRY` into each of those sets.
    - The import-order test asserts that every set containing `standard_shipBeingAttacked` also maps the kill entry.
    - The D-17 surviving-killer case also uses a non-standard set, for example the docking set.
- **R4-M3 [opus] — 23-07/23-03: the AI host must model Oolite's lazy escort group.**
  - The host stub has `escortGroup: null` (`tools/ai-harness/host.ts:435`). In Oolite, `escortGroup` is created on first read with the leader as the first member, and `count` includes the leader (`ShipEntity.m:5991-5999`, `OOShipGroup.m:159-167`; precedent `populator-host.ts:594-600`). The R3-M5 recording and the `:2392` scan depend on this.
  - **Fix:**
    - State the model in 23-07 Task 2 (`ai-host.ts`).
    - Add a host case without `OOLITE_SRC`: a lone ship's `escortGroup.ships` is `[ship]` and `count` is 1.

### LOW
- **23-08/23-11 [fable]:**
  - Name the `PriorityTables` member `handlerSets`.
  - 23-11 deletes `PRIORITY_HANDLER_SETS`, and the 23-05 cases still pass.
  - Fix the stale "at most 8 ids" source string for `def`: it becomes `MAX_DEFENSE_TARGETS` (24).
  - Fix the "empty table" wording [sonnet].
- **23-11 [opus, sonnet]:** name the liveness check that `ENGINE_EFFECTS` passes to `removeDefenseTarget`: `ctx.view.isValid` (`view.ts:96`). Every `def` writer uses that one rule.
- **23-22 [fable]:** the import-order test also asserts no `undefined` anywhere in `PRIORITY_TABLES` (all four members, deep).
- **23-18/23-21 [opus]:** "a test tree" means a module built with `makePriorityAi` over a test tree and start, in a test registry passed to `stepWorld`/`resolveShots`.
- **23-19 [fable]:** add 23-35 to `depends_on`; the wave is unchanged.
- **23-19/23-35 [opus]:** a ship target and the held-wormhole marker never coexist. The valid-target branch also clears the marker. Add a property test for it.
- **23-35 [fable, opus]:** two adoption-branch edges, both out of reach in Phase 23. Reuse an existing group record with that id instead of inserting a new one. Clear the old record's leader when the offerer led it, or record both as out of reach.
- **23-33 [fable, opus]:**
  - Widen the row's Mechanic to "…and escort acceptance (`offerToEscort`)".
  - Cite `src/sim/world/requests.ts`.
  - Gate `5005-5011` as well.
- **23-35/23-33 [sonnet]:** the refusal difference applies wherever an escort reads `owner`: `form_up`'s speed match and the escort destination in `update()` (`ShipEntity.m:5003`).
- **23-19 [sonnet]:** add one sentence noting the omitted `shipTargetAcquired` (`ShipEntity.m:8658-8666`). No priority handler listens for it.
- **23-11/23-22 [sonnet]:** the leaf-import gates match only `import { … } from`. Drop the brace requirement, or rely on the import-order test.


---

# Cross-AI Plan Review — Phase 23 (round 5, narrow: the round-4 fix diff 494725ac..40f5202a)

> Verdicts:
> - fable: **NON-BLOCKING** (0 HIGH, 0 MEDIUM, 5 LOW)
> - opus: **NON-BLOCKING** (0 HIGH, 2 MEDIUM, 1 LOW)
> - sonnet: **NON-BLOCKING** (0 HIGH, 0 MEDIUM, 1 LOW)
>
> R4-M1 to R4-M3 are resolved. The planner's additions are accepted: the 23-21 owner filter (`ShipEntity.m:11454-11465`), the 23-03 `maxEscorts` fact, and deferring the clear of the old leader to 23.1. No existing import fails the new eslint regexes.

## Round-5 consolidated findings (fixed before execution)

### MEDIUM
- **R5-M1 [opus] — 23-03/23-07: a leader's `group` and `escortGroup` must be one object.**
  - `setUpEscorts` runs `if ([self group] == nil) [self setGroup:escortGroup]` (`ShipEntity.m` ~`:1634-1638`). For a trader with escorts, `ship.group === ship.escortGroup`, and each escort's `group` is that same object.
  - With two separate objects, `oddsAssessment` takes the `egroup != this.ship.group` branches (`oolite-priorityai.js:1121`, `:1153`) and counts escorts twice. The recorded odds would then be wrong.
  - **Fix:**
    - The host makes `group` and `escortGroup` the same proxy whenever the facts give escorts and no other group.
    - The group object provides `containsShip`, `removeShip`, `addShip`, `leader` and `name` (`OOJSShipGroup.m:66-78`).
    - Host case: a leader with escorts has `group === escortGroup`, and `containsShip(escort1)` returns true.
- **R5-M2 [opus] — 23-19/23-35: `resumePostProximityAlert` (`src/sim/npc/avoid.ts:110`) restores `nav.targetId` but leaves the held-wormhole marker.**
  - Oolite replaces `_primaryTarget` on resume (`ShipEntity.m:5944-5946`).
  - **Fix:**
    - Add `avoid.ts` to 23-19 (or 23-35), and clear the marker on restore.
    - Add a proximity resume to the coexistence property, with a mutation.

### LOW
- **[fable] 23-08: `MAX_UINT32` comes from `src/sim/world/limits.ts`, which is outside the AI-zone allow-lists.** With `lint` now in 23-08's verify, this is a hard stop. Name an AI-zone source, for example a constant in `src/sim/ai/time.ts`.
- **[fable] Pass the liveness check as a closure.** Write `(id) => ctx.view.isValid(id)`, not the bare method, which trips `@typescript-eslint/unbound-method`. This applies in 23-08, 23-11 and 23-35.
- **[fable] 23-06: name the 23-08 liveness rule `isValid`.** It includes statics and the player. Add a case where a player id in `def` survives a write.
- **[fable] 23-21 owner filter edges:**
  - Near misses are not owner-filtered (`ShipEntity.m:10231-10234`, `:10447-10450`). Add an assertion for this.
  - Scope the note on the offence broadcast: an owner-filtered hit skips `broadcastHitByLaserFrom` (~`:11478`).
  - Cite `:2655`, not `:2654`.
  - Optional [opus]: a lethal hit by the owner also skips `noteTargetDestroyed` (`:11558-11559`). Note it in the 23-33 row.
- **[fable] 23-11/23-22 PCRE gates:** they also flag `export type { … } from` and `import type{X}`. Accept this, or note it.
- **[sonnet] 23-08:** the depth-1 allow-list admits `./priority/*` for every `src/sim/ai/*.ts`, so only the inbound direction is lint-enforced. Reword the text, or have the guard assert that only `priority.ts` imports `./priority/`.
- **[opus] 23-35/23-33 deferral reason:** `oolite-pirateAI.js:105` does appoint leaders. The edge is out of reach for a different reason: only `oolite-escortAI.js:93` offers to escort, and pirate-pack escorts run pirate AIs (`autoAImap.plist:28-36`). Reword the reason.


---

# Cross-AI Plan Review — Phase 23 (round 6, narrow: the round-5 fix diff b8fc1ec1..0e4279f9)

> Verdicts:
> - fable: **NON-BLOCKING** (0 HIGH, 0 MEDIUM, 3 LOW)
> - opus: **NON-BLOCKING** (0 HIGH, 0 MEDIUM, 2 LOW)
> - sonnet: **NON-BLOCKING** (0 HIGH, 0 MEDIUM, 0 LOW)
>
> R5-M1 and R5-M2 are resolved. All three reviewers accept the R5-M2 variant and the deferral.
>
> **The review has converged.** Rounds 3 to 6 found nothing blocking. The round-6 LOWs went into plans 23-03 and 23-19 as "Round 6 — 0e4279f9" executor notes. They clarify wording only: no task, file, wave or gate changed.
