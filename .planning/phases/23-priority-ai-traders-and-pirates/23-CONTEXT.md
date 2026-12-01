# Phase 23: Priority AI, Traders and Pirates - Context

**Gathered:** 2026-12-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Traffic comes alive in ordinary play. Oolite's priority AI (`oolite-priorityai.js`) is hand-ported to TypeScript as
plain hashable data and matched against traces of the original JavaScript. It flies the trader, escort and pirate role
AIs (`oolite-traderAI.js`, `oolite-escortAI.js`, and the four in-scope pirate variants: `oolite-pirateAI.js`,
`-pirateFighterAI.js`, `-pirateFreighterAI.js`, `-pirateInterceptorAI.js`). NPCs fire fore and aft lasers at the
player and at each other through Oolite's fire gate. Ships with fuel injectors use them as Oolite's AIs do. Ships launch
from the main station and leave by docking, jumping out or landing, through the WORLD-09 stand-in (D3) and
`retireShip`, never by dying.

Requirements: AI-02, AI-03, CBT-19, CBT-20, WORLD-09. Staged here: AI-04 (victim choice, attack, cargo demand, break-off
when losing), AI-13 (reachability test and no-silent-idle guard for the trader, escort and pirate trees). ROADMAP.md,
Phase 23, holds the goal, success criteria, scope note, implied work, first plan, pitfalls, decisions to settle and the
named todos. This file does not restate them. It records the owner's answers to the decisions and the todo triage.

Out of scope here (unchanged): police and light hunters keep `ai: null` until Phase 25, `CollectSalvage` is a recorded
stub until Phase 24, cargo demands cannot be met until jettison (Phase 24), and the player's role is static (D8).

</domain>

<decisions>
## Implementation Decisions

### Departures and launches (the D3 / WORLD-09 stand-in)
- **D-01: Docking flies into the slot.** A docking NPC does not take Oolite's station queue or docking coordinates
  (D2/D3 keep the station minimal). It flies to the slot axis in front of the dock and matches the station's roll. It
  then flies in along the axis and is removed through `retireShip` once it is 90 % inside, as Oolite's
  `pullInShipIfPermitted:` does (`DockEntity.m:726-771`). The docking corridor exempts it from the station collider
  (Phase 22.2). The FIDELITY row records what the stand-in replaces: the queue, `requestDockingInstructions`, the
  `HOLD_POSITION`, `TRY_AGAIN_LATER` and `APPROACH_COORDINATES` stages, and escort release on clearance. The AI side of
  `behaviourDockWithStation` is ported. The stand-in answers its instructions through one seam that a later faithful
  station port can replace. — **Reversibility:** reversible: one seam by design.
- **D-02: Jumping out happens where the AI decides.** Traders and pirates jump where Oolite's ported tree sends them
  (`templateWitchspaceJumpOutbound` / `templateWitchspaceJumpAnywhere`, `behaviourEnterWitchspace`): after leaving the
  station vicinity and once their escorts are in flight, wherever they are not mass-locked. They are not routed to the
  witchpoint. The stand-in only performs the exit (removal through `retireShip`, with escorts following as Oolite's
  group rules say). The owner approves the wording change: WORLD-09 and Phase 23 success criterion 2 drop
  "at the witchpoint" (ROADMAP.md, REQUIREMENTS.md). The first plan makes that edit, citing this decision. Followable
  wormholes for the player are a new capability (deferred). Jump rings and flash are deferred too (D-12). Until then a
  FIDELITY row records that a jumping NPC simply disappears. — **Reversibility:** reversible.
- **D-03: Landing works as in Oolite.** `behaviourLandOnPlanet` and `behaviour_land_on_planet` (`ShipEntity.m:4966-4990`)
  are ported: quarter max speed, turn tail to the planet, back into it, and removal through `retireShip` when
  `distance + collisionRadius < planet radius` (`landOnPlanet`, `ShipEntity.m:12219-12233`). This is a geometry test,
  so it needs no planet collision system. The player's planet and sun collision stays in its own todo. Pirates reach it
  through `templateReturnToBaseOrPlanet`.
- **D-04: A launching ship starts inside the slot.** It appears inside the dock slot and flies out along the slot axis
  with the station's roll, as Oolite's launched ships do. The corridor exemption covers it. A launch waits while the
  slot is occupied (by the player or another ship). In this phase a Vitest scenario through the stand-in proves the
  launch (no ordinary-play consumer until Phases 25 and 26, as ROADMAP says). Where repopulation's planet launches
  place ships is Phase 26's question.

### Debris, the entity cap and the explosion divergences
- **D-05: Measure the cap first, then raise it if needed.** Pods and plates still never expire, as in Oolite (D16-06).
  Before the phase pins its fight goldens, a long anarchy soak with AI fights (traffic on, the largest anarchy) measures
  the peak live entity count. If the peak reaches about 200 of 256, raise `MAX_ENTITIES` to 512 without a further owner
  question, provided the measured per-tick cost stays within budget. Record the raise as a Key Decisions row, re-derive
  the `limits.ts` bounds tied to it and add a FIDELITY note. Otherwise 256 stays, and the measurement is recorded. If
  512 misses the per-tick budget, stop and bring the numbers to the owner. Never shrink traffic, and never expire pods.
  — **Reversibility:** costly: the cap feeds `limits.ts`, the debris gates (0.95 / 0.50 of the cap), the population
  reserve and the snapshot bounds.
- **D-06: E-150 is ported.** A wreck that burns down to zero energy explodes through Oolite's `getDestroyedBy` path with
  the blast's momentum (`ShipEntity.m:11690-11697`, `8123-8126`). It credits no kill and pays no bounty. It lands before
  the fight goldens are pinned. The FIDELITY E-150 row closes, and the todo `2026-11-20-divergence-e150-burnt-out-wreck-blast.md`
  moves to completed.
- **D-07: E-147 stays a divergence.** A launching player is not pushed by a blast. Wegolite's launch is scripted (E-113),
  and a push could drive the player into the slot walls on a rare event. The FIDELITY E-147 row is amended with this
  reason, and reviewer models check it under the fidelity rule. The todo
  `2026-11-20-divergence-e147-blast-launching-player.md` closes as "kept".
- **D-08: New snapshot fields go into v5 as an amendment.** If the phase needs a new hashed field (for example an NPC
  scoop state or the player's "marked for fines" flag), it is added inside v5 as a superset-compatible amendment:
  pristine-omit hashing, a parser that only widens, and a Key Decisions row, as Phase 22 D-11 did. The save bump stays
  Phase 24's. These fields will probably not be needed before Phases 24 and 25.

### Comms on the HUD
- **D-09: Comms work as in Oolite, and a flood is measured.** Port the `communicate` throttle as is (priority 2: none
  within 10 s of the last send; priority 3: none within 10 s of a send or a receive; priority 4: 60 s;
  `oolite-priorityai.js:339-380`). Port scanner-range delivery to the player (`SCANNER_MAX_RANGE`,
  `ShipEntity.m:12365-12400`) and the display as `"<displayName>:\n <text>"` for 4.5 s (`PlayerEntity.m:10440-10448`)
  in the existing 10-row message area (`src/render/hud/messages.ts`). The roadmap's M9 note about a single 4 s FIFO is
  outdated: the area has had Oolite's ten rows since quick task 261117-pij. Add no cap of Wegolite's own. A scenario in
  the largest anarchy counts messages per minute. Only a measured flood goes back to the owner, with numbers. The text
  is expanded in the UI only, as already decided. The word-wrap todo is folded by the roadmap, because the pirate
  demand is longer than the 60-character clamp.
- **D-10: Oolite's comm log comes later.** The comm log window (`comm_log_gui`, `hud.plist:381-390`) is not part of this
  phase. The plan that ports comms adds a FIDELITY row for its absence and a todo for the later port.

### Phase boundaries
- **D-11: Exhaust plumes leave this phase.** Engine exhaust plumes are removed from Phase 23's implied work. The todo
  `2026-12-01-ship-exhaust-plumes.md` stays pending for a separate small task or render phase. The first plan removes the
  bullet from ROADMAP.md Phase 23, citing this decision.
- **D-12: NPC jump rings are deferred.** The rings and flash of an NPC entering witchspace stay in
  `2026-12-01-hyperspace-break-pattern-and-jump-rings.md`, with the player's arrival tunnel. This phase still emits the
  sim event that a later render effect needs ("ship X left by witchspace at position P"), and a FIDELITY row records
  that the effect is missing.
- **D-13: `shipTargetLost` narrows to Oolite's behaviour.** The owner approves narrowing the kill-time notification:
  Oolite tells the killer through `noteTargetDestroyed` only when the victim was its primary target, and tells third
  parties one update later through `noteLostTargetAndGoIdle`. The owner also approves the matching edit of Phase 15
  success criterion 1 (`.planning/milestones/v2.3-ROADMAP.md`, Phase 15, criterion 1: "any ship that had it as a target
  is told of it by an AI event delivered before the tick ends"). The plan that adds the second `onEvent` handler makes the
  edit, citing this decision, and follows the todo `2026-11-18-narrow-kill-time-ship-target-lost.md`: decide the
  recipients, test exactly one `shipTargetLost` per holder, keep `flight-script` idempotent, and raise
  `MAX_ON_EVENT_HANDLERS` in the same commit. `retireShip`'s holder notification follows the same rule. —
  **Reversibility:** costly: it changes an archived criterion and the kill path's event timing.
- **D-14: The planner decides whether to split the phase (resolved by D-19).** After research sizes the phase, the planner may move the
  pirates, ordinary-play fire, aft lasers and fuel injection into an inserted Phase 23.1, as Phase 22.2 D-07 allowed.
  If it splits, it updates ROADMAP.md in the same change.

### Three-model consensus after research (fable, opus, sonnet; 2026-12-01, owner asleep, delegated)
The research's open questions went to the standing three-model consensus. The owner delegated this on 2026-12-01
("after all the checks, including through your models"). Each verdict below is unanimous unless noted.
- **D-15: The trader's hold is drawn without stored state.** `conditionCargoIsProfitableHere` reads the hold through
  one `drawPodContents` call (`src/sim/world/debris.ts`) with count = `cargo`, on the first-generation market, from a
  new closed fork code `"hold"` in `src/sim/rng.ts`. The AI uses this draw only; the pod release does not change. The
  hold is aggregated per commodity as `cargoListForScripting` does and cached in the 60 s long-term slot. `cargo == 0`
  returns false before any sampling. The draw takes nothing from the AI or combat streams, and a test pins that. The
  oracle takes `cargoList` and `cargoSpaceUsed` as scenario facts, with a courier-transit fixture on each side of the
  `>= 0` boundary. A FIDELITY row says that the hold and the released pods are drawn independently until Phase 24. A
  tripwire fails when anything first changes an NPC's `cargo` after spawn.
- **D-16: Events drain after each think, and cross-ship writes are immediate.**
  - After each priority think, deliver only the events that think posted, using a queue watermark. All in-phase
    drains share one per-tick event budget in `limits.ts`, not a fresh 8 x 4096 each.
  - Post recipients in Oolite's enumeration order.
  - Oolite's cross-ship writes (`cd`, `prole`, comms personality, group-leader appointment) go through new closed
    `ShipControl` members: a closed key set, a live priority-AI target, and checked values. The existing "id must be
    the actor" rule is unchanged. Pin it in `tests/sim/world/control.test.ts`: a higher-id ship reads the new value in
    the same tick, and a lower-id ship reads it at its next think.
  - Add oracle fixtures where sender and recipient are due on the same tick, in both id orders, plus the self-delivery
    case.
  - A FIDELITY row records what still differs: FIFO passes instead of depth-first nesting, and the steer-then-think
    split.
- **D-17: The priority module may handle `shipKilledOther`.** Only the event name `shipKilledOther` is added to
  `kill-credit-consumers` for the priority event file. `shipTargetDestroyed` and reads of `killer` stay banned there.
  Tests pin that:
  - a same-tick mutual kill, in both id orders and including a ram kill plus a laser kill, delivers zero handler calls;
  - a surviving killer gets exactly one;
  - no AI drain runs between kill sites in a tick.

  A tripwire fails if an `oolite_killed*` template enters the compiled comms table. The todo
  `2026-11-18-mutual-kill-credit-symmetry.md` stays pending for Phase 25 (D11), with a "Phase 23 check" note.
- **D-18: Each event without a producer is labelled with its real producer.** Every entry in the reachability manifest
  names its real producer and the phase or requirement that owns it:
  - `offenceCommittedNearby`: no recipient until Phase 25 (police and station AI). The handler is ported, with one
    direct-injection fixture.
  - `shipLaunchedEscapePod`: no producer in v2.4 (AI-10 deferred); its body is a recorded cut.
  - `patrolReportIn`: not an event but an outbound engine call. The six trees do not reach it, because only the police
    AI sets its flag; it belongs to Phase 25.

  A guard fails when a producer or caller appears while the entry still says "none".
- **D-19: Phase 23 splits, and 23.1 is inserted (this resolves D-14).** The research boundary is unanimous:
  - **Phase 23:** the oracle for all six roles, D-13, the engine, the trader and escort trees, the whole stand-in
    (landing included, so WORLD-09 closes at one gate), events and comms, reachability, and the "traffic on, AI off"
    default (added in the first plan that touches `src/app/session/traffic.ts`).
  - **Phase 23.1:** the pirate engine parts and trees, aft lasers with running defense, the fight measurements (the
    D-05 cap soak and the conditional 512, the D-09 comms rate), and the single switch-on of AI and fire in ordinary
    play (CBT-19).
  - **Fuel injection (CBT-20) goes in Phase 23** (majority, opus and sonnet). The trader and escort trees already ask
    for injector speed (`oolite-priorityai.js:3163`, `:3275`, `:5101`, `:3582`), and the jump-out decision depends on
    fuel. It lands fixtures first, before any trader flee scenario is pinned.
  - **Phase 23 pins no fight world hashes** (fable). Trader flee and defend are proven at trace and scenario level.
  - **Phase 23 takes an early per-tick cost reading** (unanimous): about 100 trader and escort AIs in a Node twin,
    outside any gate, as an early warning for assumption A5. The fight cost is re-measured in 23.1.
  - The manifest gets a "deferred to 23.1" status for pirate entries, so the AI-13 test passes at Phase 23's gate.
  - The ROADMAP and REQUIREMENTS edit, made in Phase 23's first plan, inserts Phase 23.1 with its goal and criteria.
    It moves CBT-19, staged AI-04, criterion 3, the pirate traces of criterion 1, "a populated system with fights hashes
    equal at 30/60/144 Hz" and the goal's "in ordinary play" to 23.1. AI-02, AI-03, WORLD-09 and CBT-20 stay in 23.
    AI-13 is staged across both.
  - The CONTEXT decisions that are executed in 23.1 (D-05, D-09's flood measurement, D-12's event emitted at jump-out)
    carry over to 23.1, and 23.1 inherits this CONTEXT file.
  - After the 23.1 switch-on, systems thin out through Phases 24 and 25, until repopulation arrives in Phase 26. 23.1
    records this.
- **D-20: Re-check `descriptions.plist:653` against the pin.** The checkout HEAD differs from the pin `7437f22` in
  `Resources/Config/descriptions.plist`. The word-wrap work quotes the pirate-demand line from the pinned file
  (`git -C /home/opencode/git/oolite show 7437f22:Resources/Config/descriptions.plist`).

### Amendments to D-16 after the round-1 plan review (three-model consensus, unanimous; 2026-12-01)
Record: `23-REVIEWS.md`; brief: `.review-diagnostics/20261201-round1/d16-consensus.md`.
- **D-21: Events a ship addresses to itself are delivered at once (amends D-16).**
  - **Rule.** An event that a control call addresses to the calling actor is delivered inline, at the call, to the
    actor's own priority handler. This applies whether the call comes from a think or from a handler. Examples:
    `helpRequestReceived` from `requestHelpFromGroup` (`ShipEntityAI.m:324-335`), `escortAccepted` from
    `offerToEscort`, `shipWitchspaceBlocked` from `exitSystem`, and `shipTargetLost` from a script-side target clear.
  - **Why.** Oolite runs these synchronously, before `performAttack`. A late delivery changes the wake time on every
    attack entry: 0.1-1.6 s against 5 s, `oolite-priorityai.js:2937-2948`, `:3534-3551`, `:5093-5107`.
  - **Conditions.**
    - The inline handler runs on the caller's own context: the same params and the same `ctx.random`.
    - It never goes through a nested `invoke`, because `invoke` copies and writes back the "ai" stream
      (`src/sim/world/step.ts:333`, `:349`).
    - It is delivered exactly once and never also queued. The requester leaves its own fan-out recipient list.
    - It is delivered once each time Oolite's enumeration reaches the actor.
    - Inline depth is capped in `limits.ts`. A self-delivered handler's own self events go to the queue.
    - Inline deliveries count against the shared per-tick budget.
    - The rule is gated to the priority module, so the Phase 14/17 worlds do not move.
  - **What still differs.** The D-16 FIDELITY row names the remaining residuals:
    - the order of the self handler relative to group members enumerated before it;
    - FIFO passes for other ships;
    - the steer-then-think split.
- **D-22: Two cross-ship effects join the closed set (amends D-16).**
  - **`standDownEscorts(id, target)`.** A synchronous closed write over the actor's escort group, in `escortGroup.ships`
    order, to live escorts running the priority AI (`oolite-priorityai.js:3517-3527`). It only narrows: it removes
    `target` from `def`, clears the escort's target when it equals `target`, and clears the primary aggressor when it
    equals `target`. It posts `shipTargetLost` to each escort whose target it cleared. The leader's own event is inline,
    per D-21.
  - **`noteDistraction(id, whom)`.** An event post. It reads the actor's current target from entity state at the call,
    before the following target switch, and posts `shipAttackerDistracted(a = whom)` to it. The drain delivers it
    (`:1062-1074`, `:5450-5468`, handler `:5294`). It belongs to the D-16 residual list.
  - Pin same-tick visibility for both members in both id orders in `tests/sim/world/control.test.ts`.
  - `oolite_cargoDropped` at `:4813` is a further cross-ship write, named when 23.1 reopens the set.
- **D-23: Other ships' shared state is read through the view.**
  - **Member.** `WorldView.sharedParam(target, key)` reads another ship's shared state. The key set is the closed set
    `cd`, `prole`, `crp`, defined in one place for both reads and writes.
  - **When it answers.** It returns `undefined` unless the target is live and runs the priority AI. That is Oolite's own
    guard, `oolite_intership` exists (`:52`, `:1179`, `:1638`). There is no group-membership test, because `:2302`
    reads a scanned ship outside the group.
  - **What it returns.** A fresh copy, read at call time, with a structural return type so `view.ts` stays types-only.
  - **Tests.** Extend the member record in `tests/sim/world/view.test.ts`, and pin same-tick visibility in both id
    orders.
  - **Writes go field by field.** `writeShared` writes per field, not per key. `cd` holds the private
    `cargodemandpaid` and `oolite_cargoDropped`, which Oolite never writes cross-ship (`:3460`), so a whole-key write is
    not allowed.
- **D-24: The AI params are packed, and the snapshot bound stays at 32.**
  - **Why no raise.** Anything past 32 keys is truncated by the sanitiser and rejected by the parser
    (`src/sim/world/sanitize.ts:365-366`, `src/sim/world/snapshot.ts:939`).
  - **Packing.** Pack by lifetime:
    - one `__cache` key and one `__ltcache` key;
    - the aggressor, the found target and the specific scan result in one refs array;
    - message expiry and the launch-end tick in existing or one new timers array;
    - scan results in one array;
    - no `alert` slot: the view derives `alertCondition`, as in round-1 finding 1.
  - **Budget.** The list stays at 30 keys or fewer, and `tests/sim/ai/priority-params.test.ts` caps at 30. That leaves
    23.1 headroom under the bound of 32.
  - Nothing private goes into `cd`, `prole` or `crp`.
  - If 23.1 needs more keys, it packs or reopens a D-08 widen-only amendment in Phase 24's save bump.

### Claude's Discretion
- The stand-in's approach and retire distances, the slot-axis approach geometry and the roll-matching method (D-01,
  D-04). Research grounds them in `DockEntity.m` and Oolite's docking coordinates where they are load-bearing.
- Which requested behaviours become recorded cuts. The default: port everything the trader, escort and four pirate trees
  can reach. Cut only what needs a system outside v2.4 (missiles, sun-skimming, wormhole search, scavenging), each with
  a FIDELITY row and a reachability-test entry (AI-13).
- The plan split inside the fixed first plan: oracle recorder and traces, reachability checklist, `on-event-handlers`
  tripwire with D-13, `guard-scanner-hardening`, and the wreck-lifetime measurement.
- The "traffic on, AI off" test flag, the per-tick cost measurement for about 100 AI ships and the all-pairs collision
  chain, and escort release (`escortCheckMother`), as ROADMAP's implied work describes.
- Test, golden and re-pin questions go to the three-model consensus (standing rule). The twin-hash re-pin approval
  (Phase 21 D-04) applies.

### Folded Todos (must include)
- `2026-11-18-narrow-kill-time-ship-target-lost.md`: its tripwire `on-event-handlers` fires on the priority AI's
  `onEvent`. Owner approval in D-13.
- `2026-11-25-missiles-and-ecm.md`: the zero-missiles guard named in CBT-19 (`tests/guards/npc-missiles-tripwire.test.ts`
  exists). Missiles themselves stay v2.5 (D16).
- `2026-11-17-skip-shiphit-for-a-doomed-target.md` and `2026-11-19-player-ident-lock-in-target-targets-self.md`:
  `resolves_phase: 23`.
- `2026-11-20-hud-message-word-wrap-like-oolite.md`: folded by the owner on 2026-11-28. The pirate demand
  (`descriptions.plist:653`) trips `hud-message-length`. It also covers the real ship name in the jump-blocked line.
- `2026-11-20-divergence-e147-blast-launching-player.md` (kept, D-07) and `2026-11-20-divergence-e150-burnt-out-wreck-blast.md`
  (ported, D-06).
- `2026-11-19-guard-scanner-hardening.md`: first plan, before the new tripwires lean on `tests/guards/source-scan.ts`.
  WR-05 closes with the commit that retires `fire-decision-source`.
- `2026-11-14-measure-oolite-reference-in-docker.md`: the wreck-lifetime part only (E-80), in the first plan, together
  with the pod and plate lifetime rule (D-05). The explosion-look captures stay in Phase 26.
- `2026-11-28-npc-docking-corridor-side-effects.md`: its tripwire `tests/guards/npc-docking-corridor-tripwire.test.ts`
  fails on the first NPC docking or launching behaviour. Run Oolite's corridor side effects for NPCs (band scrape
  damage, auto-centring, `pullInShipIfPermitted:` at 90 %, D-01) and exempt pods and plates in the corridor.
- `2026-11-28-slow-bump-jam-against-rotated-ship.md`: its "when to act" is "before a phase that makes NPCs move into or
  ram the player (combat phases 23 to 25)". Measure the jam against the reference Oolite before the fight goldens are
  pinned. Any port-or-keep question goes to the owner with the numbers.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and decisions
- `.planning/ROADMAP.md` § "Phase 23: Priority AI, Traders and Pirates": goal, criteria, scope note, implied work, first
  plan, pitfalls, decisions to settle, todos; the owner-decision table D1-D17 and "Recorded decisions this milestone
  changes" (the Phase 23 bullet: `fire-decision-source` superseded, the fuel-injection and running-defense cuts reversed).
- `.planning/REQUIREMENTS.md`: AI-02, AI-03, AI-04, AI-13, CBT-19, CBT-20, WORLD-09; scope decisions D1-D13; the defaults
  list (zero missiles, no escape pods, scavengers and shuttles cut, sun-skim false, comms expanded in the UI only).
- `.planning/PROJECT.md` Key Decisions: the fidelity rule; pristine-omit hashing; the D16-05 debris-gate row (line ~319);
  WORLD-15 / `INERT_POPULATION`; "Draw-call budget and NPC model loading for the v2.4 roster"; the CBT-15 "fire comes
  from the engine and test pilots only" row that CBT-19 supersedes.
- `.planning/milestones/v2.3-ROADMAP.md`: Phase 15 criterion 1 (to edit per D-13), and the Phase 17 carry-over on escort
  release (`escortCheckMother`, line ~238).
- `.planning/phases/21-roster-state-shape-and-seams/21-CONTEXT.md` (D-04 re-pin approval),
  `.planning/phases/22-initial-population/22-CONTEXT.md` (D-02 corridor-hit census, D-05/D-06 entity cap and debris
  reserve, D-08 escorts, D-11 groups), `.planning/phases/22.2-station-as-a-collider-for-npc-ships-e-135/22.2-CONTEXT.md`
  (station collider, corridor exemption).
- `FIDELITY.md`: E-80, E-113, E-131, E-147, E-150 and new rows for the D-01, D-02, D-10 and D-12 stand-ins and cuts.

### Research (v2.4)
- `.planning/research/SUMMARY.md` § "Phase 23" and the D3 row; `.planning/research/PITFALLS.md` C3, C4, C5, C10, C11,
  C12, M1-M5, M9, M10; `.planning/research/ARCHITECTURE.md` (priority-AI state shape, `retireShip`, hit-reaction stage);
  `.planning/research/FEATURES.md` (role AIs).

### Oolite reference (local checkout `/home/opencode/git/oolite`, pin 7437f22; read, never vendor or fetch)
- `Resources/Scripts/oolite-priorityai.js`: the engine; `communicate` 339-380; `behaviourDockWithStation` 2953;
  `behaviourEnterWitchspace` 3016; `behaviourLandOnPlanet` 3388; templates 6299-6466.
- `Resources/AIs/oolite-traderAI.js`, `oolite-escortAI.js`, `oolite-pirateAI.js`, `oolite-pirateFighterAI.js`,
  `oolite-pirateFreighterAI.js`, `oolite-pirateInterceptorAI.js`; `Resources/Config/autoAImap.plist`.
- `src/Core/Entities/ShipEntity.m`: 4966-4990 (land), 12219-12233 (`landOnPlanet`), 12365-12400 (broadcast and scanner
  range), 11690-11697 (heat death, E-150), 7939 and 8047 (debris gates).
- `src/Core/Entities/PlayerEntity.m:10440-10448` (`receiveCommsMessage`, 4.5 s); `src/Core/Entities/DockEntity.m:726-771`
  (`pullInShipIfPermitted`); `src/Core/Entities/StationEntity.m:703-718` (corridor); `src/Core/Universe.m:5004`
  (`UNIVERSE_MAX_ENTITIES` 2048); `Resources/Config/hud.plist:368-390` (message GUI, comm log).
- When the codebase-memory MCP is available, the checkout is indexed as project `oolite`.

### Todos
- The eleven folded todos above (`.planning/todos/pending/`), and the full triage in `<deferred>`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/sim/ai/types.ts` (`AiComponent`, `AI_KEYS` with `"priority"` registered inert, `AI_EVENT_NAMES`, `ParamValue`),
  `src/sim/ai/priority.ts`, `src/sim/ai/registry.ts`, `src/sim/ai/time.ts`: the Phase 21 state shape and seams the
  engine fills.
- `src/sim/world/retire.ts` (`retireShip`, no caller yet; `tests/guards/departure-path.test.ts` keeps it apart from
  `killShip`) and `src/sim/world/kill.ts` (`notifyKill`, the D-13 change).
- `src/sim/npc/behaviours/*` (attack, attack-close, attack-evade, evasive, flee, intercept, formation,
  fly-to-destination, face-destination, avoid-collision, idle, tumble), `src/sim/npc/fire.ts`, `escort.ts`,
  `dispatch.ts`, `target.ts`: the native behaviours the trees request (AI-13 reachability).
- `tools/ai-harness/` (`host.ts`, `load.ts`, `populator-host.ts`, `populator-record.ts`): the dev-only harness that the
  first plan generalises into the AI trace recorder; traces go under `tests/oracles/ai/`.
- `src/sim/dock/corridor.ts` (Oolite's `DockEntity` classification): D-01 and D-04 geometry.
- `src/render/hud/messages.ts`: the 10-row message area (D-09).
- `src/sim/world/limits.ts`, `src/sim/world/ids.ts` (`MAX_ENTITIES` 256), `src/sim/world/debris.ts`: D-05.

### Established Patterns
- Oracle first (Phases 14, 17 and 22): record from Oolite's JS, commit the fixtures, then port; CI replays without the
  checkout.
- Build beside, switch on at the end (Phase 22): the "traffic on, AI off" flag keeps the nine browser specs and the
  Node twins on inert ships until the last plan switches AI on.
- Pristine-omit hashing; forked RNG streams per purpose; totality with fast-check; bounds only in `limits.ts`;
  `src/sim/` stays pure.
- Guard tests as tripwires (`tests/guards/`), sharing `tests/guards/source-scan.ts`.

### Integration Points
- `src/app/session/traffic.ts` and the live populator (Phase 22) are where AI keys get assigned at spawn.
- Fire: `tests/guards/fire-decision-source.test.ts` is retired in the CBT-19 commit (Key Decisions row superseded).
- Events: `tests/guards/on-event-handlers.test.ts` (`MAX_ON_EVENT_HANDLERS`), D-13.
- Determinism: 30/60/144 Hz hash equality with a populated fighting system; the twin hashes in
  `tests/app/session/tick-parity.test.ts` and `tests/e2e/combat.spec.ts`; the frozen 20-seed run (QUAL-12, by hand on
  the remote machine after every plan that touches `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`).

</code_context>

<specifics>
## Specific Ideas

- The owner wants the stand-in to look like Oolite where the cost is small: ships really fly into and out of the slot,
  and pirates really back into the planet. Only the station's queue and coordinates are simplified.
- Measure before deciding: the entity cap (D-05), comms flooding (D-09) and the slow-bump jam all come back with numbers
  when they cross a threshold. None is pre-emptively changed.
- Scope stays at the technical minimum (owner rule). Visual-only work that the AI does not need (plumes, jump rings,
  comm log) waits.
- Gates by change type: pure `src/sim/` plans take `test`, `lint` and `typecheck`; browser-facing plans take `verify`;
  `verify-full` runs on the remote machine at the phase gate. The by-hand 20-seed run is recorded in each touching
  plan's SUMMARY.

</specifics>

<deferred>
## Deferred Ideas

- The player follows an NPC's wormhole into witchspace (a new capability; Oolite allows it).
- Oolite's comm log window on the HUD (D-10; todo to be added by the comms plan).
- Engine exhaust plumes (D-11) and NPC jump rings and flash (D-12): their existing todos.

### Todo triage (all 50 pending todos, owner rule 2026-12-01)
Must include: the eleven folded todos above.

Worth including, offered to the owner and declined for this phase:
- `2026-12-01-ship-exhaust-plumes.md`: owner chose to move it out (D-11).
- `2026-12-01-hyperspace-break-pattern-and-jump-rings.md`: deferred with the arrival tunnel (D-12).

Can wait:
- `2026-11-10-add-planet-and-sun-collision.md`: player collision. NPC landing needs none (D-03).
- `2026-11-11-cargo-purchase-cost-basis-tracking.md`: economy UI, unrelated.
- `2026-11-11-terminal-color-palette-setting.md`: UI setting, unrelated.
- `2026-11-16-ci-e2e-timeout-margins.md`: a watch item. Act if this phase's specs pass 60 % of their timeouts.
- `2026-11-16-phase-14-review-followups.md`: IN-04 is settled by D12 (the frozen run stays manual).
- `2026-11-17-phase-16-review-info-items.md`: low priority; revisit only if the debris load measured under D-05 shows a
  frame problem.
- `2026-11-17-ui-flight-hud-differences-from-oolite.md`: HUD look, separate task.
- `2026-11-18-mutual-kill-credit-symmetry.md`: Phase 25 (D11).
- `2026-11-18-outfitting-bargain-tech-days.md`: economy, unrelated.
- `2026-11-18-wire-the-hud-altitude-bar.md`: HUD hint, unrelated.
- `2026-11-20-acceptance-run-with-collisions-on.md`: Phase 26.
- `2026-11-20-divergence-d08-pods-plates-block-jump.md`: player jump rule, needs its own owner decision.
- `2026-11-20-divergence-e126-compass-cycle.md`: compass, unrelated.
- `2026-11-20-divergence-e138-player-drift-edges.md`: player flight, unrelated.
- `2026-11-20-torus-nearest-surface-live-buoys.md`: torus factor, unrelated.
- `2026-11-21-damaged-equipment-in-use.md`: triggers on autopilot, galactic jump or ANA consumers, none here.
- `2026-11-21-hull-wear-renovation-and-fuel-price.md`: economy, unrelated.
- `2026-11-21-planet-noise-polar-cap-one-off-ci-failure.md`: CI watch item.
- `2026-11-21-retire-legacy-equipment-alias-read-tolerance.md`: persistence, Phase 24's save bump is the natural point.
- `2026-11-22-home-screen-damaged-equipment-and-repair.md`: docked UI, unrelated.
- `2026-11-24-credits-glyph-legibility.md`: UI font, unrelated.
- `2026-11-25-cargo-legality-penalties.md`: Future Requirements (contraband penalties).
- `2026-11-25-move-to-node-26-lts.md`: tooling, its own change.
- `2026-11-25-osv-scanner-with-container-releases.md`: tooling, unrelated.
- `2026-11-26-npc-atlas-texture-memory.md`: render memory, no trigger here.
- `2026-11-26-npc-variant-family-instancing.md`: behind its `anarchy.spec.ts` tripwire. This phase adds no render keys
  (plumes and rings deferred). D14 allows a raise to about 80 calls.
- `2026-11-27-hud-message-texts-and-localisation.md`: "do not dwell on it before Phase 23". Separate task with
  localisation.
- `2026-11-27-lint-type-assertions-and-source-text-tests.md`: tooling, unrelated.
- `2026-11-28-game-over-station-name-traffic-off.md`: UI, unrelated.
- `2026-11-29-entity-shadows.md`: render, unrelated.
- `2026-11-29-police-viper-flashers.md`: Phase 25 (police) at the earliest, behind its tripwire.
- `2026-11-30-sun-close-range-corona-geometry.md`: render, before sun proximity gameplay (sun-skim is cut).
- `2026-11-30-title-screen-ship-visible.md`: UI, unrelated.
- `2026-12-01-hdr-canvas-backbuffer.md`: render, unrelated.
- `2026-12-01-oolite-sky-star-sprites.md`: render, unrelated.
- `2026-12-01-planet-sunlit-relief-normal-map.md`: render, unrelated.
- `2026-12-01-scene-colour-capture-placement.md`: render test data, unrelated.

</deferred>

---

*Phase: 23-priority-ai-traders-and-pirates*
*Context gathered: 2026-12-01*
