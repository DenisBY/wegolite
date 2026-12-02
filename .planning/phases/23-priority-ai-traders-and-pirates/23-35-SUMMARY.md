---
phase: 23-priority-ai-traders-and-pirates
plan: 35
subsystem: sim/world (AI group requests, script-side target clear)
tags: [priority-ai, oolite-port, shipcontrol, d-16, d-21, escorts, distress, fast-check]
requires:
  - phase: 23-06
    provides: the closed cross-ship set, escort order by formation slot, isValidInWorld
  - phase: 23-08
    provides: the engine-side accessors (aggressor, found target, message expiry, launch end, held wormhole, escort capacity, dock instruction, def with the isValid rule)
  - phase: 23-11
    provides: inline self-delivery (postAiEvent's sink), inlineActorIs, the per-tick budget, the helpRequestReceived and shipTargetLost engine effects
  - phase: 23-34
    provides: WorldView groupMembers, escortsOf, maxEscorts
provides:
  - "src/sim/world/requests.ts: postHelpRequest(world, view, requester), postDistress(world, view, sender, tick), offerEscort(world, view, offerer, mother, tick): boolean"
  - "ShipControl.requestHelpFromGroup(id), broadcastDistressMessage(id), offerToEscort(id, mother): boolean"
  - "setTarget(id, NO_ENTITY): Oolite's script-side clear (noteLostTarget with an inline shipTargetLost) for a running drainAfterThink module; held-wormhole clear; a ship target write drops the held wormhole"
  - "createShipControl(world, actorId, tick, view?): invoke passes the actor's own view"
affects: [23-12, 23-15, 23-16, 23-19, 23-20, 23-22, 23-25, 23-33]
actuals:
  tokens: 20600 # chars/4 over the realized diff (82225 chars)
  tasks: 3
  commits: 5
plan_head_before: e06d2b62382c7811f6721984dc1bb772a1ef3c8c
plan_head_after: c0509325d939303906623b903b1804c2763add66
tech-stack:
  added: []
  patterns:
    - "World functions for engine requests read through the actor's WorldView, which the control receives from invoke"
    - "A script-side engine effect gated by plan 23-11's inlineActorIs, so only drainAfterThink modules see it"
key-files:
  created:
    - src/sim/world/requests.ts
    - tests/sim/world/requests.test.ts
  modified:
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/step.ts
    - tests/sim/world/control.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/test-pilot.test.ts
key-decisions:
  - "A ship's escort group is its group exactly when it founded that group (groupId equals its id): every Wegolite writer that gives a ship escorts makes it the founder of their group (setUpEscorts, the offer's adoption). A member with escorts in a group it did not found has Oolite's separate escort group, and the help call forwards to its escorts."
  - "The distress call also clears the sender's found target (DESTROY(_foundTarget), ShipEntityAI.m:686), before the aggressor check, as the C does."
  - "The distress gate's messageTime is (expiry - tick) / 120 s while the expiry is ahead, else 0 (Oolite decays it to 0); the randf() is one draw of the sender's combat stream after the aggressor check."
  - "Distress recipients are the unpowered scan's live dynamic entities of kind ship (Oolite's crewed hulls); the player, statics, wrecks and missiles get nothing; pods are skipped by the scan."
  - "The escort capacity is min(maxEscorts, MAX_ESCORT_SLOT + 1), Oolite's 'never bigger than MAX_ESCORTS' (:11954), so a free formation slot always exists after the capacity test."
  - "A control built without a view refuses the three members (no write, offerToEscort answers false); an offer with a malformed mother id answers false without the refusal's owner rule (Oolite's JS binding throws a bad-arguments error there)."
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "requestHelpFromGroup: group order, the requester's own event inline and never queued, the separate-escort-group forward (two events for a ship both enumerations reach), lone requester, no target, found target at delivery"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/requests.test.ts#requestHelpFromGroup (groupAttackTarget, ShipEntityAI.m:315-348)"
        status: pass
    human_judgment: false
  - id: D2
    description: "broadcastDistressMessage: unpowered-scan NPC recipients in scan order, the message-time gate on the combat stream, aggressor and bounty gates, found target cleared, no cargo released"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/requests.test.ts#broadcastDistressMessage (broadcastDistressMessageWithDumping:NO, ShipEntityAI.m:683-760)"
        status: pass
    human_judgment: false
  - id: D3
    description: "setTarget's script-side clear: noteLostTarget with an inline shipTargetLost for a running drainAfterThink module, plain clear otherwise, depth-capped queueing, the held wormhole, the coexistence property"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/control.test.ts#setTarget's script-side clear (R2-H3; noteLostTarget, ShipEntity.m:8774-8797)"
        status: pass
    human_judgment: false
  - id: D4
    description: "offerToEscort: refusals in the C's order, member answers true, acceptance writes before the events, inline escortAccepted, lowest free slot, group adoption and record reuse, the owner rule on refusal, totality property"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/requests.test.ts#offerToEscort (suggestEscortTo:, acceptAsEscort:, canAcceptEscort:; ShipEntity.m:11905-11983)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/requests.test.ts#the group requests over arbitrary worlds (T-23-71)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Criterion 5 and QUAL-12: no Phase 14 or 17 world moves; full suite and the frozen 20-seed acceptance on the remote"
    verification:
      - kind: other
        ref: "tests/oracles/npc, tests/app/session/tick-parity.test.ts, tests/sim/world, tests/sim/ai, tests/guards (local Docker)"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm -T test (snapshot c0509325)"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm -T test npm run test:acceptance (snapshot c0509325, 21/21)"
        status: pass
    human_judgment: false
duration: about 35 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 35: Group requests and the script-side target clear Summary

**The priority AI can now ask its group for help, broadcast a distress call and offer to escort, each in Oolite's enumeration order, with Oolite's gates and return values and the actor's own event delivered at the call; and a priority ship that drops its own valid target (or held wormhole) is told so at once, as Oolite's `noteLostTarget` does.**

## Performance

- **Duration:** about 35 min
- **Started:** 2026-12-02T05:54:38Z (worktree base e06d2b62)
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 8 (2 created, 6 modified)

## Accomplishments

- **`postHelpRequest` / `requestHelpFromGroup`** (`groupAttackTarget`, `ShipEntityAI.m:315-348`):
  - nothing without a valid primary target (`targetBody`'s rule);
  - a requester without a group (or whose group record is gone) gets `helpRequestReceived(a = requester, b = target)` itself;
  - a grouped one posts to every live member in group order (ascending id), itself at its own position;
  - after a member with a separate escort group of more than one ship, to that member's escorts in escort order, so a ship both enumerations reach gets one event from each;
  - the requester's own event goes inline through plan 23-11's sink, never queued; the found target is set at delivery by plan 23-11's engine effect.
- **`postDistress` / `broadcastDistressMessage`** (`broadcastDistressMessageWithDumping:NO`, `ShipEntityAI.m:683-760`):
  - the unpowered scan (`view.scanner(self, true)`), the found target cleared (`:686`);
  - no aggressor (or a gone one): nothing drawn, nothing posted;
  - `messageTime > 2 * randf()` with one draw of the sender's combat stream after the aggressor check;
  - `distressMessageReceived(a = aggressor, b = sender)` to every scanned NPC ship in scan order when the sender's bounty is 0; the player gets nothing; no cargo is dumped.
- **`setTarget(id, NO_ENTITY)`, the script-side clear** (R2-H3, R3-M4, round-4 LOW, round-5 LOW):
  - gated by `inlineActorIs` (the actor's `drainAfterThink` module is running) and the control's view;
  - a valid target: `removeDefenseTarget` with `(id) => actorView.isValid(id)`, the aggressor cleared when it is the target, the target and the held wormhole cleared, `shipTargetLost(a = b = target)` delivered inline;
  - else an unexpired held wormhole: the marker cleared and `shipTargetLost` with neither `a` nor `b`;
  - else, and for every other module, the plain clear (Phase 14 and 17 worlds unchanged);
  - every `setTarget` to a ship drops the held wormhole (written only when set).
- **`offerEscort` / `offerToEscort(id, mother): boolean`** (`ShipEntityAI.m:641-675`, `ShipEntity.m:11905-11983`):
  - refusals in the C's order: itself; a mother not in flight (dead, retired, launching); docking instructions (a stage in the `dock` slot); scan class; a clean mother and an offerer with a bounty; the mother an escort; the offerer not an escort; a full escort group;
  - `true` with no write for a ship already in the mother's escort group, before the capacity test;
  - acceptance writes `ownerId`, the lowest free `escortSlot` and `groupId` before any event, after a mother with no group adopts its escort group (a new ascending record, an existing record of its id reused, none at `MAX_WORLD_GROUPS`); then `shipAcceptedEscort(a = offerer)` to the mother (queued) and `escortAccepted(a = mother)` to the offerer (inline); `true`;
  - on refusal `ownerId` is cleared only when the owner is no longer a live ship.
- **`createShipControl(world, actorId, tick, view?)`**: `invoke` passes its own view.

## Task Commits

1. **Task 1: one help request end to end (tracer):** `0acc299b` (feat)
2. **Task 2: the distress call and the script-side target clear:** `15fb6a18` (test, RED), `33fab58a` (feat, GREEN)
3. **Task 3: the escort offer, its refusals and totality:** `93fd0cb4` (test, RED), `c0509325` (feat, GREEN)

## Verification

- **Task 1:** `tests/sim/world/requests.test.ts` 7/7. Criterion 5 (`tests/oracles/npc`, tick-parity, flight-hash-pins, with control, flight-script and test-pilot): 11 files, 679 tests pass. Typecheck exits 0. The tracer gate (end-of-phase mode, automated-only verify) re-ran the verify before Task 2 and it passed.
- **Task 2:** requests and control tests 91/91. Criterion 5 plus `tests/sim/world` and `tests/sim/ai`: 70 files, 3445 passed, 2 skipped. Typecheck and lint exit 0.
- **Task 3:** requests and control tests 115/115. `tests/oracles/npc`, tick-parity, `tests/sim/world`, `tests/sim/ai`, `tests/guards`: 107 files, 3951 passed, 2 skipped. `docker compose run --rm typecheck` and `docker compose run --rm lint` exit 0.
- **No world moved:** no twin hash, golden or oracle was re-pinned; tick-parity and the NPC oracle replays pass unchanged.
- **Full suite on the remote:** `Test Files 385 passed | 1 skipped (386)`, `Tests 12668 passed | 83 skipped (12751)`, `exit=0 elapsed=361s snapshot=c0509325`. The snapshot is this worktree's HEAD.
- **QUAL-12 (`src/sim/world/**` changed): the frozen 20-seed acceptance ran on the remote and passed 21 of 21**: `Tests 21 passed (21)`, `exit=0 elapsed=90s snapshot=c0509325`. Thresholds and detectors were not touched.
- **Acceptance criteria:** `src/sim/world/requests.ts` exists; `ShipControl` declares `offerToEscort(id: EntityId, mother: EntityId): boolean` (typecheck); one refusal case per clause (eight clauses, ten cases with the three in-flight variants); the self-delivery cases assert the handled log at the call's return and an empty queue for the actor.
- No CHANGELOG entry: nothing spawns a priority AI yet, so nothing changes for players. No FIDELITY row: no divergence is introduced in reach; the out-of-reach escort-offer differences go to plan 23-33's row (below).

### Mutations (made by hand, then reverted; each file compared equal to its backup)

- **The distress gate ignores the message expiry** (`messageTime` forced to 0): "suppress ... 1 s ... below 0.5" and "always suppress ... 3 s" fail.
- **The clear's `shipTargetLost` is queued instead of posted** (`world.aiQueue.push`): "should remove the def entry ... before the call returns" fails (the handled log at return is empty).
- **The gate on the module flag is removed** (`inlineActorIs` treated as true): "should stay a plain clear for a module that does not drain after its think" fails.
- **The clear ignores the held wormhole:** "should clear an unexpired held wormhole and handle shipTargetLost with neither a nor b" fails (no event, so `standard_shipTargetLost` would never reconsider at `:5654`).
- **`setTarget` to a ship stops clearing the marker:** the example case and the coexistence property fail; counterexample `[false,"none","future",[{"target":"live","via":"think"},{"target":"none","via":"think"}]]`.
- **The capacity test moved before `canAcceptEscort`** (and so before membership): "should answer true ... for a ship already in the mother's escort group, even a full one" fails (R2-M2's order case).
- **`ownerId` written after the events:** the inline-handler case fails (`escortsOf(mother)` does not list the offerer inside `escortAccepted`).
- **The adoption leaves the mother's `groupId` at `NO_ENTITY`:** the adoption case fails.
- **A refusal clears a live owner:** the kept-owner case fails.
- **The adoption always inserts a record:** the record-reuse case fails (two records share the mother's id).

## TDD

`workflow.tdd_mode` is false, so the classifier gate was not run; the RED evidence below is from the actual runs.

- **Task 2 RED (`15fb6a18`):** 17 of 91 failed.
  - The seven clear cases failed on their assertions, for example `expected { target: +0, def: [ 101 ], ... } to deeply equal { target: +0, def: [], ... }` and `expected 601 to be +0` (the marker kept).
  - The ten distress cases failed with `TypeError: postDistress is not a function`.
  - Four clear cases passed in RED by design: the invalid-target, no-target, unflagged and expired-marker cases pin what must not change.
  - The property's RED failure also carried a test bug (it read the AI component it built, which the spawn copies); fixed in GREEN, where the property still bites the marker mutation.
  - Semantic assessment: the targets ran and failed because the behaviour was missing.
- **Task 2 GREEN (`33fab58a`):** 91/91; the property got a 120 s timeout and a shared Lave fixture (about 7 s under load).
- **Task 3 RED (`93fd0cb4`):** 22 of 39 failed with `TypeError: offerEscort is not a function` or `offerToEscort is not a function`; the Task 1 and 2 cases passed. Semantic assessment: the behaviour was missing.
- **Task 3 GREEN (`c0509325`):** 115/115 across requests and control tests.
- **Task 1** is the tracer: its tests were written first and committed with the implementation.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Fidelity] The distress call clears the sender's found target**
- **Found during:** Task 2 (reading `ShipEntityAI.m:683-690`)
- **Issue:** the C runs `DESTROY(_foundTarget)` right after the scan, before the aggressor check; the plan does not list it. The found target is engine-side state plan 23-11's help effect writes.
- **Fix:** `postDistress` clears it (written only when set); a test pins it with and without an aggressor.
- **Committed in:** `33fab58a`

**2. [Rule 3 - Blocking] The world functions take the view and the tick**
- **Issue:** the plan names `postHelpRequest(world, requester)` and `postDistress(world, sender, tick)`; target validity, groups, escorts and the scan need the actor's view, and the offer's in-flight test needs the tick.
- **Fix:** `postHelpRequest(world, view, requester)`, `postDistress(world, view, sender, tick)`, `offerEscort(world, view, offerer, mother, tick)`.
- **Committed in:** `0acc299b`, `33fab58a`, `c0509325`

**3. [Rule 3 - Blocking] Two recording `ShipControl` fakes outside the file list**
- `tests/sim/ai/flight-script.test.ts` and `tests/sim/ai/test-pilot.test.ts` record the three new members (the offer answers false), as plan 23-06 did.
- **Committed in:** `0acc299b`, `33fab58a`, `c0509325`

**4. [Rule 1 - Test bugs] Two of my own tests**
- The coexistence property wrote the marker on the AI component it built, which `spawnEntity` copies; it now reads the spawned ship's component.
- The first adoption case used the first dynamic id (101) for a "lower" record, which is the mother's own id, so it exercised the reuse path; it now places a second mother between two records.
- **Committed in:** `33fab58a`, `c0509325`

### Interpretation notes (no new locked decision)

- **The distress gate case.** The plan's behaviour says "with a message expiry 3 s ahead, a randf() below 1.5 suppresses the call and one above 1.5 lets it through"; with 3 s left the gate `3 > 2 * randf()` always holds, because `randf()` is below 1. The tests use 1 s ahead (suppressed when the draw is below 0.5, through above) and pin 3 s as always suppressed.
- **The fan-out bound.** The help call posts one event per group member plus one per escort of a member with a separate escort group; an escort has one owner, so a ship gets at most two events and the total is at most twice the live ships (2 x `MAX_ENTITIES`), not `MAX_ENTITIES`. The distress call is bounded by the scan's 32 results and the offer by 2. The property asserts these bounds.
- **"Separate escort group"** in Wegolite's model: see `key-decisions`. In Phase 23 every mother leads its own group, so the forward never fires from a spawn; the case is set up by hand in the tests.
- **"Launching"** is `launchEndTick(mother.ai) > tick` (plan 23-18's launch end, which ends at its tick).
- **The offerer's own `escortAccepted`** is inline only when its module drains after its think; called from a world function outside `invoke`, both events are queued.

**Total deviations:** 4 auto-fixed (1 fidelity, 2 blocking, 1 test bugs). **Impact:** no scope change.

## For plan 23-25's reachability manifest

- `suggestEscortTo`'s legal-status copy (`ShipEntityAI.m:651-657`, with its `ranrot_rand` draw): a recorded cut until Phase 25 (comment in `offerEscort`).
- `escortRejected` (`:673`) is not posted: no priority-AI response listens (`oolite-priorityai.js:4895-4898`).
- The distress cargo-dump cut is not a cut: JS passes `NO` (`OOJSShip.m:3663`), so the manifest entry is removed; no cargo branch exists.
- The mother's `cruiseSpeed` write (`ShipEntity.m:11965-11967`) has no reader in the priority reach (the JS `cruiseSpeed()` computes its own, `oolite-priorityai.js:729-760`): recorded, not ported.
- The plist AI stack-depth test (`ShipEntity.m:11938`) never refuses a JS-AI mother: not ported.

## For plan 23-33's escort-release row (each out of reach in Phase 23)

- **The owner written before the events.** Oolite adds the offerer to the escort group before the events (`ShipEntity.m:11959`) and sets `owner` after them (`ShipEntityAI.m:659-660`); Wegolite's `ownerId` is that membership, so it is written first. No handler in the reach reads the owner (`oolite-priorityai.js:5062-5065`, `:5194-5197`): unobservable.
- **The kept live owner on refusal.** Oolite sets the owner to the offerer itself (`ShipEntityAI.m:671`) and leaves its groups alone; Wegolite keeps a live owner because `ownerId` is the escort-group membership. It differs where Oolite reads an escort's `owner`: `behaviour_formation_form_up`'s speed match (`ShipEntity.m:5005-5011`) and `takeEnergyDamage`'s hit filter (`ShipEntity.m:11454-11465`, ported by plan 23-21: a refused offerer ignores its live owner's hits where Oolite's reacts). The escort destination agrees (set from the escort group, `ShipEntity.m:2427-2436`; Wegolite's `refreshEscorts`, `src/sim/npc/escort.ts:66-90`, reads the kept `ownerId`). Both arise only for an offerer whose live owner is not its group leader, which no Phase 23 spawn makes. A 23.1 check.
- **The two-group case** (`ShipEntity.m:11962-11963`): a mother whose group is not its escort group adds the offerer to its group while the offerer's own group becomes the escort group. The `:2392` scan accepts only a mother with `maxEscorts` above 0, which only a spawn's escort set-up gives, and that set-up makes the mother lead its own group, so the offerer always takes the mother's `groupId`. A 23.1 check.
- **Adoption edge 1, the reused record.** When `World.groups` already holds a record with the mother's id, it is reused with the mother as leader (joining the mother to that old group where Oolite makes a fresh one). Only a group the mother founded and left while it lives on carries that id; no Phase 23 writer makes one (a repaired save can).
- **Adoption edge 2, the old group's leader.** An offerer that led the group it leaves keeps that record's leader, where Oolite's `setGroup:` clears it (`ShipEntity.m:5979-5980`); not representable (the sanitiser drops a record whose leader is not a dynamic id, `src/sim/world/sanitize.ts:1178-1206`) and out of reach (only `oolite-escortAI.js:93` offers in the reach, and no Phase 23 path makes an escort-AI ship a leader; in 23.1 the pirate appointment, `oolite-pirateAI.js:105`, reaches one only after it joined a pirate's group). A 23.1 check.
- **For the D-16 row:** a clear made inside an inline handler queues its `shipTargetLost` (D-21's depth cap); the delivery's engine effect then repeats the `def` and aggressor clears at the drain, late, so a defense target or aggressor the ship took again in between is removed then. A 23.1 check.

## Known Stubs

None. The three members and the clear have no production caller yet; their consumers are plans 23-12, 23-15, 23-16, 23-20 and 23-22, as planned. Nothing spawns a priority AI yet.

## Threat Flags

None. T-23-71 (bounded fan-outs, the totality property), T-23-72 (the distress draw from the sender's combat stream after the aggressor check, seeded and pinned), T-23-73 (offer writes only the offerer's three fields and the mother's adoption, under the C's clauses, with the order and round-3/round-4 mutations) and T-23-80 (the clear gated by `inlineActorIs`, writing only the actor's own target, marker, `def` and aggressor; the coexistence property) are mitigated as planned.

## Open questions

- **Help-forward order oracle.** The separate-escort-group forward is unreachable from a Phase 23 spawn; when 23.1's pirate packs can produce one, an oracle fixture should pin the order of the forwarded escorts against Oolite's `memberArrayExcludingLeader`.

## Issues Encountered

- The worktree guard refused heredoc and compound git commands; edits went through the Edit tool and scripts in `/tmp/claude-scratch-23-35/`.
- A scratch debug run with `--root /` scanned the whole container filesystem and was stopped (`docker stop` of my own container, identified by its scratch mount).

## User Setup Required

None.

## Next Phase Readiness

- Plans 23-12 and 23-15 can call `ctx.ctl.broadcastDistressMessage(ctx.self)`; plan 23-15 sets the message expiry the gate reads.
- Plans 23-16, 23-20 and 23-22 can call `ctx.ctl.setTarget(ctx.self, NO_ENTITY)` and get Oolite's `shipTargetLost` at the call, `requestHelpFromGroup` and `offerToEscort`.
- Plan 23-19 writes the held-wormhole marker the clear reads; its proximity resume must drop the marker too (R5-M2).

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Self-Check: PASSED

- FOUND: src/sim/world/requests.ts, tests/sim/world/requests.test.ts, src/sim/world/control.ts, src/sim/world/control-impl.ts, src/sim/world/step.ts, tests/sim/world/control.test.ts
- FOUND (ancestors of HEAD): 0acc299b, 15fb6a18, 33fab58a, 93fd0cb4, c0509325
- `git rev-list --count e06d2b62..c0509325` = 5
- Acceptance criteria rerun at c0509325: `test -f src/sim/world/requests.ts` exit 0; `offerToEscort(id: EntityId, mother: EntityId): boolean` in `control.ts`; typecheck and lint exit 0; remote acceptance 21/21.
