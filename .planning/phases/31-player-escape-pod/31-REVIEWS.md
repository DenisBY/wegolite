---
phase: 31
reviewers: [claude-opus, claude-fable, codex, opencode-subq, opencode-deepseek, opencode-step5]
reviewed_at: 2026-12-18T12:10:00Z
plans_reviewed: [31-01-PLAN.md, 31-02-PLAN.md, 31-03-PLAN.md, 31-04-PLAN.md, 31-05-PLAN.md, 31-06-PLAN.md, 31-07-PLAN.md, 31-08-PLAN.md]
reviewed_commit: 69a7af54
round: 8
models:
  claude-opus: "claude-opus-5-5"
  claude-fable: "claude-fable-5-2"
  codex: "gpt-6.2-sol (reasoning=high)"
  opencode-subq: "opencode-go/subq-savant-1.4-free"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
  opencode-step5: "nvidia/stepfun-ai/step-5-preview (reasoning=high)"
verdicts:
  claude-opus: "NON-BLOCKING (rounds 1 to 8)"
  claude-fable: "NON-BLOCKING (rounds 1 to 8)"
  codex: "BLOCKING (round 1, the D-05 row, fixed), BLOCKING (round 2, the manual-clock autosave, fixed), NON-BLOCKING (rounds 3 to 8)"
  opencode-subq: "NON-BLOCKING (rounds 1 to 8)"
  opencode-deepseek: "NON-BLOCKING (rounds 1 to 8)"
  opencode-step5: "no report: three runs in rounds 1 and 2 failed on NVIDIA provider errors (connection errors, HTTP 500, header timeouts); not run in rounds 3 to 6 (still unreachable, a one-word smoke test timed out)"
---

# Phase 31 plan review

## Round 1 (plans at `69a7af54`)

All six reviewers received the same brief. Step-5 produced no review: both runs (11:24 and 12:03 UTC) failed on NVIDIA provider errors (connection errors, an HTTP 500, header timeouts), so this round has five reviewers. The orchestrator checked every finding below against the source. The line numbers refer to `69a7af54` and to the Oolite checkout at `7437f22`. Nothing here is fixed yet: the replan (`/gsd-plan-phase 31 --reviews`) applies these findings.

### Confirmed, to fix in the replan

| # | Severity | Plan | Finding | Raised by | Fix |
|---|----------|------|---------|-----------|-----|
| 1 | HIGH | 31-08 (and CONTEXT D-05, RESEARCH) | The planned D-05 row says that in Oolite an NPC beam stops at the pod. It does not. `firstShipHitByLaserFromShip` takes only entities with `[ent canCollide]` (`Universe.m:5576-5578`), and the player's `canCollide` is NO in `STATUS_ESCAPE_SEQUENCE` (`PlayerEntity.m:2241-2255`). In Oolite the beam already passes through the pod. The planned behaviour is right; only the planned divergence row is false | Codex | Record D-05 as faithful, not as a divergence. Correct the D-05 rationale in the plans; the owner's behaviour stays as decided |
| 2 | MEDIUM | 31-04 (31-08) | The pod stays a collidable proximity body for NPCs: `src/sim/npc/proximity.ts:375-376` pushes the player with `canCollide: true` in every mode but docked. In Oolite the pod's `canCollide` is NO, and the collision regions skip such entities (`Universe.m:6726-6730`), so Oolite's NPCs get no proximity alert from the pod. This is a silent divergence, and it has the same root as #1 | Fable, Codex, DeepSeek | Give the pod's body `canCollide: false` (or leave it out of the chains), keep the capsule radius for the range reads in `view-impl.ts`, and test it. The faithful D-05 row then covers both |
| 3 | MEDIUM | 31-03, 31-04, 31-06, 31-07, 31-08 | The ride timer is one tick later than Oolite's. Oolite runs `doBookkeeping` in the eject frame too (`PlayerEntity.m:2404-2425`, `3222-3227`): it adds to `forward_shot_time` (`:2488-2491`) and then tests `shot_time > ESCAPE_SEQUENCE_TIME` in the same call (`:2678`). The end therefore comes on frame E+1200. The plan tests the start-of-tick value with `>` (31-03-PLAN.md:133), which gives E+1201 for the explosion and E+1381 for the rescue. The guard mutation at 31-03-PLAN.md:149 pins the late form, and the 31-08 row that calls the end "faithful" would be untrue | Opus, SubQ, DeepSeek (Codex judged the plan's arithmetic consistent with itself) | Compare the start-of-tick timer with `>=` (that is, `fore + 1 > threshold`) for the explosion and for the rescue. Flip the guard mutation, and renumber the ticks in 31-04, 31-06 and 31-07 and the D-01 row |
| 4 | MEDIUM | 31-03 | The eject-tick expectations ignore the rest of the same tick. After `stepSim` the pod has already drifted `drift * dt`, `coolWeapons` has set `shotTicks.fore` to 1, the recharge has moved the energy off 25, and the clock has advanced one more `DT`, because `modeAtStart` is escapePod (`flight/step.ts:518-521`). The behaviours "energy 25, the four shot timers 0, the pose offset" (31-03-PLAN.md:167) and "1,380 ride ticks times DT" (:126) fail as written | Codex, DeepSeek, SubQ | State the values at the eject separately from the values at the end of the eject tick (`fore` = 1), and say from which tick the clock is measured |
| 5 | MEDIUM | 31-03 | "The state is unchanged" after a refusal (31-03-PLAN.md:166) cannot hold: a refused tick in flight still moves the ship and advances the clocks and the combat state | Codex | Compare the refused tick with the same tick without the command; only the `ejectRefused` event may differ |
| 6 | MEDIUM | 31-03, 31-07 | The `dead-mode-gates` review covers only "every file whose count moves" (31-03-PLAN.md:135). Adding `escapePod` to `MODE` moves no existing count, so the review list is empty. The negative gates that research Finding 13 names (`npc/proximity.ts:375`, `departure.ts:1013,1313`, `start-session.ts`, `station-controller.ts`, `hints.ts`, `flight/step.ts`, `sim-driver.ts`) never get a verdict, yet 31-07-PLAN.md:169 retires the tripwire as settled | Fable | List every negative gate of Finding 13 by name, with a verdict for the pod for each (include, exclude, or rewrite as a positive comparison) |
| 7 | MEDIUM | 31-04 | The doppelganger moves on its spawn tick. `spawnEntity` makes it live at once, and the widened world step on the same tick drifts it (`world/drift.ts:209-227`). The test "at the ship's pre-eject position" and "600 ride ticks later ... 600 x" (31-04-PLAN.md:121) fail. Oolite takes its entity list before the player's update (`Universe.m:6432-6440`), so its doppelganger first moves on the next frame | Codex, DeepSeek | Skip the doppelganger's first drift on the spawn tick (faithful), or assert positions from the end of the eject tick and record the step |
| 8 | MEDIUM | 31-04 | The guard mutation "the liveness check removed from `explodeDoppelganger`" cannot fail: `world.store.get` already hides a dead ship (`world/store.ts:92-97`), and `killShip` returns false for it (`world/kill.ts:196-200`) | Codex | Keep the no-second-explosion test and choose a mutation that breaks it, such as not clearing the id or calling with a stale id after reuse |
| 9 | MEDIUM | 31-05 | Task 1 breaks `tests/input/bindings.test.ts:362-372` ("makes a double Escape in flight do nothing (no escape pod exists)"), which the plan names only for the context list in Task 2 | Opus, Codex, DeepSeek | Rewrite that case in Task 1 with the injected clock: two presses give one `ejectEscapePod` |
| 10 | MEDIUM | 31-05 | `tests/sim/player/outfitting.test.ts:109-122` pins the visible list without the pod, and `:138-153` expects `EQ_ESCAPE_POD` to be `notOffered`. The plan lists the file but names only the heat-shield cases | Codex | Name both cases in the sale task, and keep the other `notOffered` keys |
| 11 | MEDIUM | 31-05, 31-06 | From 31-05 on, the pod can be bought and ejected, but the arm that removes it from the profile arrives in 31-06. In the commits between them a rescue autosaves a commander who keeps the pod, and the CHANGELOG line already announces the feature | Codex, Fable | Make the sale (or the eject command from the input layer) reachable only in the commit that also consumes the pod, or move the profile arm into 31-05. Move the CHANGELOG line to the plan that closes the loop |
| 12 | MEDIUM | 31-06 | The journey test copies the `legal-status-line.test.ts` harness, whose `commitProfile` is `() => true` (`:504`) and whose sim driver gets an empty equipment set (`:537`). The profile assertions (pod gone, hold gone, safe kept) and the "rescued save" cannot pass, and its write counter starts before the pre-launch autosave (`sim-driver.ts:604-608`) | Codex, DeepSeek | Use a committing `commitProfile`, derive the equipment from the profile, take the write-count baseline after the pre-launch save, and inspect the committed blob |
| 13 | MEDIUM | 31-08 | The excerpt `PlayerEntity.m:5833-5853` is 21 lines; `tests/contract/fidelity.test.ts:48` caps an excerpt at 20 lines | SubQ, DeepSeek | Cite at most 20 lines, or split the row |
| 14 | MEDIUM | 31-08 | The Life Support Failure guard's mutation (remove the station refusal) cannot fail against a healthy station, because `world/kill.ts:266-267` also refuses on non-zero health | Codex | Set `world.staticHealth.station = 0` in the fixture, as `tests/sim/world/kill.test.ts:1435-1441` does |
| 15 | MEDIUM | 31-08 | PROJECT.md would still state untrue things: the Key Decisions row at 247 says the cargo is wiped (D-08 keeps the safe), the input row at 195 says a double Escape is inert without a pod, and line 39 says "losing the cargo" | Opus, Codex, DeepSeek | Amend 39, 195 and 247 in Task 2 |
| 16 | LOW | 31-01 | `tests/app/dispose.test.ts:1104-1111` builds a typed `LaserShotLayer` without `clear`, so typecheck fails; about 14 scene doubles that reach the docked arm are not in `files_modified` | Codex, Opus | List `dispose.test.ts` and the scene doubles (or say that the list is open and give the `rg` that finds them) |
| 17 | LOW | 31-02 | FIDELITY row E-218 cites `src/sim/dock/step.ts:237`. The extraction moves that code about 20 lines up; the contract test checks only that the line exists, so the row would point at unrelated code (31-02-PLAN.md:100 claims the reverse) | Opus, DeepSeek | Re-point E-218 (and re-check E-12) in the extraction commit |
| 18 | LOW | 31-02 | The docked-entry guard sees only `.mode = "docked"`; an object-literal setter would slip past it | Opus | Name the gap in the guard's doc, or also flag `mode:\s*"docked"` under `src/sim` with `initFlightState` allowed |
| 19 | LOW | 31-02 | "Nothing sets `doppelgangerId` before 31-03" (31-02-PLAN.md:57) is imprecise: `tests/sim/flight-escape-pod-mode.test.ts` and `tests/sim/v6-player-cadence.test.ts:142` set it | SubQ | Say "no docking path sets it today" |
| 20 | LOW | 31-03 | The eject runs before `sanitizeFlightState` and the `dt` check of `stepFlight` (`flight/step.ts:210-219`), so it could act on a poisoned pose, or mutate the world before an invalid `dt` throws | Codex | Validate `dt` and sanitise first, then eject, still before the motion |
| 21 | LOW | 31-03 | The eject runs before `fleeingInputsAtStart` (`sim.ts:162-165`); Oolite runs `updateAlertCondition` before `pollControls:` (`PlayerEntity.m:2388`, `:2404`) | Opus | Eject after the fleeing inputs, the station octree and the dock law are read |
| 22 | LOW | 31-03 | Oolite runs `manageCollisions` before `pollControls:` (`PlayerEntity.m:2402-2405`), so a lethal collision on the eject frame kills the player first; the plan's claim "Oolite updates the player first" (31-03-PLAN.md:47) does not cover it | SubQ | Narrow the claim to other ships' shots and record the collision edge case in the eject row |
| 23 | LOW | 31-03 | Rule (b) of `v25-seams-tripwire` is retired in Task 3, after Task 1 has already added the producer; the positional call `enterDocked(..., "escapePod", ...)` never trips its regex anyway | Codex, Fable | Retire rule (b) in the commit of the producer, with the reason |
| 24 | LOW | 31-04 | The `KILL_SHIP_FILES` entry "in its own commit" cannot be green: `departure-path.test.ts:84-90` fails on an unlisted caller and `:111-118` on a listed file that does not exist | Opus, Fable | One commit with `doppelganger.ts`, and update the guard's count of callers |
| 25 | LOW | 31-04 | The clears of `doppelgangerId` at a jump and at death cannot be reached in play (the pod leaves only through `enterDocked`; `killPlayer` returns outside flight, `combat/death.ts:94`) | Fable | Call them defensive clears and say that their tests forge the state |
| 26 | LOW | 31-04 (31-08) | The reason given for not drawing the roll (V9) is inaccurate: the doppelganger runs `behaviour_idle`, which damps the roll to zero (`ShipEntity.m:3708-3721`); it is applied briefly, not never | Opus | Word the D-01 row that way |
| 27 | LOW | 31-06 | The probe "728,100 s reads 8 days" is not a reachable delta (43,200 + 5,400 k, at most 729,000) | Fable | Probe 723,600 and 729,000 |
| 28 | LOW | 31-06 | The eject's jump of about 54 m is interpolated over one render frame: the `escapePodLaunched` arm does not collapse `previousPose` onto `currentPose`, as the launched and docked arms do (`event-router.ts:438-442`, `514-519`) | Opus, Fable | Collapse the pose in that arm |
| 29 | LOW | 31-07 | The browser double press relies on two Playwright round trips landing within 200 ms of `performance.now()` on the loaded remote machine | Opus, Fable, SubQ, DeepSeek | Send both key pairs from one `page.evaluate`, or retry until the probe reads escapePod |
| 30 | LOW | 31-07 | With traffic on, the exact counts `sim.entities` and `hud.contacts` ±1 between ticks can move with an NPC launch, dock or despawn on the same tick | DeepSeek | Assert a fact of the doppelganger itself (its id in the probe) instead of totals |
| 31 | LOW | 31-07 | The browser journey grants the pod through a test hook, while 31-VALIDATION.md:56 promises a journey that buys it at F3 | Codex | Buy it at F3 in one journey; keep the hook for the traffic and timing cases |
| 32 | LOW | 31-07 | The browser counts do not prove that the explosion is drawn: a ship whose model failed still counts, and removing the explosion layer's update leaves them unchanged | Codex | Add a presentation test over the destruction event and the explosion layer through the tail, cleared at the rescue (the human check stays) |
| 33 | LOW | 31-08 | The "faithful" rescue-draw row must say that Wegolite draws from a keyed stateless stream, not Oolite's global Ranrot, as E-380 does for the dock fine | SubQ | Say it in the row's mechanic |
| 34 | LOW | 31-08 | Three missing records: the Phase 27 note that defers the traffic-off capsule prefetch to Phase 31 (D-02 makes it obsolete); in the D-01 row, that the doppelganger copies no trade-in factor and what happens when it dies before the timed explosion; and the `cobra3-player` row's `likelyCargo: 15` against the plan's cargo 0 | Fable, Codex | One line each, and a cargo assertion in the contract test |

### Rejected

| Finding | Raised by | Reason |
|---------|-----------|--------|
| In Oolite the pod stays a beam target and `takeEnergyDamage` returns at `PlayerEntity.m:5609-5610`, so the D-05 row is true | DeepSeek | The beam loop never reaches the pod: `Universe.m:5578` filters on `canCollide`, which is NO in the escape sequence. The early return is a second, defensive guard. See #1 |
| The ride timer is consistent and needs no change | Codex | It is consistent with itself, but one tick later than Oolite's order. See #3 |
| `git archive 7437f22 ... /tmp/oolite-7437f22` unpacks 233 MB into tmpfs | Fable | `/tmp/oolite-7437f22` already exists and is kept by decision (the FIDELITY contract and the recorder use it); the replan may skip the extraction when the directory is present |

### Votes

V1 to V18: AGREE from all five reviewers that reported. Two conditions: Fable agrees to V7 only once #6 is fixed, and Opus agrees to V4 with the order of #21.

| Vote | Opus | Fable | Codex | SubQ | DeepSeek |
|------|------|-------|-------|------|----------|
| V19-D01 visible explosion, 180-tick tail | AGREE (fix the roll wording, #26) | AGREE (add #34) | AGREE (the explosion only while the ship lives) | AGREE | AGREE (once #3 is fixed) |
| V19-D03 pause in the ride | AGREE | AGREE | AGREE | AGREE | AGREE |
| V19-D05 beams pass through the pod | AGREE | AGREE (add proximity, #2) | **OBJECT**: the row is false, the behaviour is faithful (#1) | AGREE (say what stands behind the pod is hit) | AGREE (settle #2) |
| V19-D06 the clock jump whole at the rescue | AGREE | AGREE | AGREE | AGREE | AGREE |
| V19-D07 the rescue line | AGREE | AGREE | AGREE | AGREE | AGREE |
| V19-D09 the refusal lines | AGREE | AGREE | AGREE | AGREE | AGREE |

The owner's behaviour stands for every D item. The one OBJECT is about the FIDELITY row for D-05, not about the behaviour, and the source confirms it (#1).

## Round 2 (the replan, `ec12eb54..c7013347`)

The brief was narrow: is each round-1 finding fixed, can every changed acceptance line pass and fail, and did the replan bring in a new defect? Five reviewers reported. Step-5 failed again on NVIDIA connection errors.

All five reviewers judged #1 to #34 fixed. The one exception is Codex, which marked #32 PARTLY (see Rejected). The orchestrator checked the new findings against the source and handed them to the planner. All fifteen are fixed in the commit that follows `c7013347` ("docs(31): fix round-2 review findings"). For R2-7 the planner chose the faithful option: the ident lock is kept at the eject and dropped by the rescue's `dockReset`, as Oolite's `enterDock:` does.

### Confirmed and fixed

| # | Severity | Plan | Finding | Raised by | Fix |
|---|----------|------|---------|-----------|-----|
| R2-1 | HIGH | 31-07 | Browser case (a) on `clock=manual` expects the rescue autosave to raise `save.committed`. But every `advanceTicks` call goes through `markHookMutation` (`src/app/session/probe-publisher.ts:201-204`, from `sim-driver.ts:720`), which taints the session, and the autosave refuses a tainted session (`save-controller.ts:384-388`). The case can never pass | Codex | Run case (a) on the real-time clock with bounded `expect.poll`. Case (c) keeps the exact tick boundaries on the manual clock |
| R2-2 | LOW | 31-07 | Case (a) reads the `save.committed` baseline without waiting for the pre-launch autosave to commit (`save-controller.ts:298-300`) | DeepSeek | Poll for that commit first, as `launchAndAwaitCommit` does (`tests/e2e/autosave.spec.ts:245-258`) |
| R2-3 | LOW | 31-04 | The spawn-tick drift skip trusts the raw `player.doppelgangerId`; a stale id could skip another ship's drift | Codex | The same identity check as the explosion, and a forged stale-id case |
| R2-4 | LOW | 31-03 | The dt check runs only on the eject tick, while the explosion and the rescue also mutate state before `stepFlight` | DeepSeek | One dt validation before every start-of-tick pod mutation |
| R2-5 | LOW | 31-03, 31-04 | "fore at the tick's start" is ambiguous on tick E: before the eject the timer may be the saturated 12,000 | Opus | "The live `fore` read after the eject block" |
| R2-6 | LOW | 31-03 | Gate verdicts: `sim-driver.ts:489` steps the ride (verdict "passes", not "stops"); the positive ternaries `probe-publisher.ts:590` and `control-impl.ts:287` have no verdict | Opus | Correct the first verdict; add the two ternaries as benign |
| R2-7 | LOW | 31-03, 31-04 | The ident verdict cites `PlayerEntity.m:5886-5888` (system and dock targets). Oolite clears the ident in `enterDock:` (`:6271`), not at the eject. `setThrust:0` is at `:5842`, not `:5841` | Fable | Correct the reasons and lines; record that dropping the lock at the eject is invisible (the HUD is hidden) |
| R2-8 | LOW | 31-08 | The second faithful D-05 row also claims no damage and no heat, but it cites only `canCollide` | Fable | Also cite `PlayerEntity.m:5609-5610` and `:2658` |
| R2-9 | LOW | 31-08 | The excerpt-split acceptance (`>= 2`) passes with one row, because a row gives two matching lines | Opus | Count each range separately |
| R2-10 | LOW | 31-02 | An empty `n` makes `sed -n "${n}p"` print the whole file, so the E-218 check passes vacuously | SubQ | `test -n "$n" && test -n "$m" &&` |
| R2-11 | LOW | 31-02 | E-12 cites `src/sim/dock/step.ts:163`, the doc comment of `stepDocking`, not the latch code (`:188-201`) | DeepSeek | Re-point E-12 at the latch line in the extraction commit |
| R2-12 | LOW | RESEARCH | The diagram at `31-RESEARCH.md:244, 247` still shows `> 1200` | DeepSeek | `>= 1200` and `>= 1380` |
| R2-13 | LOW | 31-01 | The finder prints nine files besides `dispose.test.ts`, not eight | Fable | Correct the number |
| R2-14 | LOW | 31-03 | The doc at `src/sim/flight/state.ts:26-31` says the mode has no producer and names the tripwire that 31-07 deletes | Fable | Rewrite it in 31-03 Task 1 |
| R2-15 | LOW | 31-04, 31-07 | `sim.doppelganger` is true until E+1199 only if no NPC destroys the ship first | Codex | Qualify the truth; state that the timing case has no hostile NPC in reach |

### Rejected

| Finding | Raised by | Reason |
|---------|-----------|--------|
| #32 is only partly fixed: the presentation test does not drive the production render driver's explosion update | Codex | The test covers the event routing, and the layer through the tail and its clearing; the human check covers the drawn cloud. Opus and Fable judged #32 fixed. Driving the full render driver needs a WebGL scene, which is out of proportion here |

## Round 3 (the round-2 fixes, `c7013347..f9d3a776`)

Five reviewers took part. Step-5 was left out: its endpoint still timed out on a one-word smoke test. All five reviewers gave the verdict NON-BLOCKING. R2-1 to R2-15 are fixed, except two items that Codex marked PARTLY; those are R3-3 and R3-4 below. The orchestrator checked the new findings against the source and handed them to the planner. All eight are fixed in the commit that follows `f9d3a776` ("docs(31): fix round-3 review findings"). R3-3 is fixed faithfully, so it needs no FIDELITY row.

### Confirmed and fixed

| # | Severity | Plan | Finding | Raised by | Fix |
|---|----------|------|---------|-----------|-----|
| R3-1 | MEDIUM | 31-07 | Case (a) allows the ride 90 s, but the loop runs at most `MAX_STEPS_PER_FRAME = 5` steps per frame (`src/sim/step.ts:11`). The 1,380 ticks need 276 frames, and the project has measured SwiftShader on CI below 2 fps (`tests/e2e/autosave.spec.ts:436-442, 617-626`) | All five | A 360 s bound for docked, explicit bounds on every poll, the case timeout raised, the reason corrected |
| R3-2 | MEDIUM | 31-07 | Case (a) clicks Launch from F3. Launch works only on the home screen (`src/app/session/start-session.ts:1040-1047`), and the purchase leaves the screen on outfitting (`station-controller.ts:545-546`) | Codex, DeepSeek | Go back to home before each launch |
| R3-3 | MEDIUM | 31-03 | The kept ident lock meets `updateIdentTarget` on every ride tick (`src/sim/combat/step.ts:1517-1519`). It prints "Target lost." for any invalid target. Oolite's pod runs only `doBookkeeping:`, which drops a target beyond scanner range with that message (`PlayerEntity.m:2835-2839`), and its `primaryTarget` getter drops a destroyed target silently (`ShipEntity.m:8718-8723`) | Codex, DeepSeek (LOW from Opus and Fable) | In the pod: the range loss with `identLost`, a destroyed target dropped silently, nothing else; tests and mutations; a verdict line for `combat/step.ts:1518-1519` |
| R3-4 | MEDIUM | 31-04 | The stale-id drift case compares world hashes, but `hashWorld` includes the flight state's `doppelgangerId` (`src/sim/flight/state.ts:242-243`), so the case cannot pass | Codex, SubQ | Compare the world section and the forged ship's motion |
| R3-5 | LOW | 31-04 | The new parameters of `stepShipDrift` would break the existing 3-argument callers (`tests/sim/world/ship-braking.oracle.test.ts:144`, `drift.test.ts`) | DeepSeek | Optional trailing parameters with defaults |
| R3-6 | LOW | 31-03 | The dt guard's wording promises an unchanged state, but the sanitiser runs first, as in `stepFlight` | Codex | State the real guarantee: no pod mutation before the dt check |
| R3-7 | LOW | 31-03 | The verdict for `sim-driver.ts:489` says the ride steps there; it steps at `:482-484` | Opus | Correct the reason |
| R3-8 | LOW | RESEARCH | `31-RESEARCH.md:279, 512, 550` still say `> 1200`, and the sketch at `:390` still clears the ident | Opus, Fable, DeepSeek | Errata and corrections |

## Round 4 (the round-3 fixes, `f9d3a776..4f5b41a6`)

The same five reviewers took part, and all five returned NON-BLOCKING. Fable and DeepSeek found nothing. R3-1 to R3-8 are fixed, except that Codex marked R3-3 PARTLY (R4-1). No finding is blocking. The cheap fixes below are still applied, so the latest commit gets one more narrow round. The fix commit follows `4f5b41a6` ("docs(31): fix round-4 review findings").

### Confirmed and fixed

| # | Severity | Plan | Finding | Raised by | Fix |
|---|----------|------|---------|-----------|-----|
| R4-1 | MEDIUM | 31-03 | The pod branch posts `identLost` for a target beyond scanner range, citing `PlayerEntity.m:2835-2839`. Oolite's range check reads `primaryTarget` first. That getter applies the player's `isValidTarget:` (`PlayerEntity.m:3595-3603`), which already rejects the target silently on `zero_distance`, refreshed every frame (`Entity.m:854-863`). So the message can only appear in a one-frame lag. The project recorded this in the todo `2026-12-07-target-lost-on-destroyed-or-vanished-lock` | Codex | In the pod, every lock that is no longer valid is dropped with no event; no FIDELITY row is needed |
| R4-2 | LOW | 31-03 | The destroyed-target case does not say that ident is engaged. `identLost` is posted only when it is (`ident.ts:281`), so the mutation could pass silently | Opus | Both drop cases are set up with ident engaged |
| R4-3 | LOW | 31-07 | `tests/e2e/station.spec.ts:817-818` is cited as the wait for home, but the wait is at `:822-823` | Opus, SubQ | The citation is corrected |
| R4-4 | LOW | RESEARCH | `31-RESEARCH.md:355` still says "test rescue at tick 1,201" in the base sentence (the same at `:15`, noticed by the planner) | SubQ | Both sentences are rewritten for the `>=` rule |

## Round 5 (the round-4 fixes, `4f5b41a6..be1dab66`)

All five reviewers returned NON-BLOCKING, and R4-1 to R4-4 are fixed. Three reviewers (Opus, Fable, Codex) independently found that R4-1 rested on an incomplete premise (R5-1). The orchestrator checked R5-1 against `Entity.m:850-866` and `PlayerEntity.m:3222-3227`. The faithful fix was chosen over a FIDELITY row, because Oolite's behaviour is the default. The orchestrator's interim brief, "every range loss prints", was refuted by the planner: a ship's thrust move (`moveForward:` inside `processBehaviour:`, `ShipEntity.m:5843`) happens before `[super update:]` takes `zero_distance` (`ShipEntity.m:2462`), so a ship leaving under its own thrust is dropped silently. The final rule follows Oolite for all four causes, to one tick. The fix commit follows `be1dab66` ("docs(31): fix round-5 review findings").

### Confirmed and fixed

| # | Severity | Plan | Finding | Raised by | Fix |
|---|----------|------|---------|-----------|-----|
| R5-1 | MEDIUM | 31-03 | The silent drop of round 4 is not what Oolite shows when the pod's own drift carries a still-valid target out of range. The player updates first (`Universe.m:6433-6439, 5086-5088`), a target's `zero_distance` is computed in its own update (`Entity.m:858`), and the pod moves before `doBookkeeping:` (`PlayerEntity.m:3222-3227`). So the getter still accepts the target and "target-lost" prints (`:2835-2839`). Only a target that leaves on its own, or is destroyed, is dropped silently | Opus, Fable, Codex | `identLost` when the target still exists and its position minus its own velocity × dt (the tick's `dt`) was within range of the pod's start-of-tick position; silent otherwise. So the pod's drift and the target's velocity print, while a thrust departure, a removal and a kill are silent. Drift and velocity cases with their mutations, and a paragraph with the cause table in the todo `2026-12-07-target-lost-on-destroyed-or-vanished-lock` |
| R5-2 | LOW | 31-03 (and the verification steps of every plan) | The preservation line `git diff --name-only PLAN_START..HEAD` prints nothing, and so passes, when PLAN_START was never recorded | SubQ | Guarded with `git rev-parse --verify` |

## Round 6 (the round-5 fixes, `be1dab66..34389503`)

All five reviewers returned NON-BLOCKING. R5-1 and R5-2 are fixed, and Fable found nothing new. Step-5 is no longer in the standing set: the owner removed it on 2026-12-18 after it failed every run of this review. The fix commit follows `34389503` ("docs(31): fix round-6 review findings").

### Confirmed and fixed

| # | Severity | Plan | Finding | Raised by | Fix |
|---|----------|------|---------|-----------|-----|
| R6-1 | MEDIUM | 31-03 | The "teleport" case expects silence. But a position forged between ticks is not a thrust move: Oolite's stale `zero_distance` predates the forge, so its range check prints "target-lost" | SubQ (LOW from Codex: no case separates thrust from velocity) | Replaced by a real thrust departure (a steered ship whose AI never thinks, flying straight), which is silent; a mutation substitutes `shipVelocity` or `totalVelocity` |
| R6-2 | MEDIUM | 31-03, 31-08 | The tick-granularity residuals are observable differences, so they need a FIDELITY row (precedent E-151, E-429). Two more residuals: a target that crossed inward by its velocity the tick before, and a target carried out and back within one tick | Opus, SubQ, Codex | One FIDELITY row, with its Key Decisions row, lists the five residuals; the todo's cause table gains two |
| R6-3 | LOW | 31-03 | The `dt` of the velocity back-out is not plumbed | DeepSeek | Stated explicitly |
| R6-4 | LOW | 31-03 | The new `updateIdentTarget` parameters must be optional; `tests/sim/combat/ident.test.ts:497, 762, 765` call it with five arguments, and that file may not be edited | DeepSeek | Optional trailing parameters, with the callers named |

## Round 7 (the round-6 fixes, `34389503..85c9c212`)

All five reviewers returned NON-BLOCKING, and R6-1 to R6-4 are fixed. DeepSeek found nothing new. Opus, Fable, Codex and SubQ each found the same leftover sentence, R7-1. The brief scoped the pod's "target-lost" rule as final: only a frame-order nuance outside the listed residuals that changes what the player sees would count, and none was raised.

### Confirmed and fixed

| # | Severity | Plan | Finding | Raised by | Fix |
|---|----------|------|---------|-----------|-----|
| R7-1 | LOW | 31-03 | The last sentence of Task 2 step 2 still says the call at `combat/step.ts:1518-1519` "gains only the new argument". The same step and the step 8 verdict say it gains two (`dt` and `podStartPosition`) | Opus, Fable, Codex, SubQ | Corrected to the two arguments, in the commit "docs(31): fix round-7 review finding" |

## Round 8 (the round-7 fix, `85c9c212..4d422668`)

All five reviewers (Opus, Fable, Codex, SubQ, DeepSeek) report R7-1 as fixed, find nothing new and return NON-BLOCKING. The review has converged: no reviewer found anything that needs a change on the latest commit.

## Consensus Summary

### Agreed Strengths
- The wave order and dependencies hold. No plan uses something that a later plan creates, and the plans in the same wave share no files (all five).
- No new hashed field and no snapshot bump are needed: `doppelgangerId` and the shot timers already exist (Codex, DeepSeek, Fable).
- The shared docked-entry helper is byte-neutral, and the save restore's exception is exact (all five).
- Deriving the eject tick as `tickAtStart - shotTicks.fore` recovers it without a stored field (all five).
- The acceptance reruns are named where AGENTS.md requires them (Opus, Codex, DeepSeek, SubQ).

### Agreed Concerns
- The pod's collision eligibility and the D-05 row (#1, #2): three reviewers found the proximity divergence, and Codex found that the beam row is the reverse of Oolite. One fix covers both: the pod's `canCollide` is false, as in Oolite.
- The ride's end is one tick late (#3): three reviewers.
- The eject-tick and doppelganger-position expectations ignore the rest of the tick (#4, #7): three reviewers.
- Existing tests the plans break without naming them (#9, #10, #16): three reviewers raised the `bindings.test.ts` case.
- The session harness that cannot prove the profile (#12): two reviewers.
- The 21-line excerpt (#13) and the untrue PROJECT.md rows (#15): two and three reviewers.
- The browser double press on the wall clock (#29): four reviewers.

### Divergent Views
- Codex alone gave the verdict BLOCKING, on #1. The finding is confirmed in the source, but the fix only changes the text of a document; the other four reviewers gave NON-BLOCKING.
- On the timer, Codex accepted the plan's arithmetic, while Opus, SubQ and DeepSeek traced Oolite's order to a one-tick difference. The source supports the majority (#3).
