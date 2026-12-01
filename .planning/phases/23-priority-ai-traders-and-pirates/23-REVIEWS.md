---
phase: 23
round: 1
scope: "full plan set (30 plans) at 85461390"
reviewers: [fable, opus, sonnet]
reviewed_at: 2026-12-01T23:30:00Z
plans_reviewed_at: 85461390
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
