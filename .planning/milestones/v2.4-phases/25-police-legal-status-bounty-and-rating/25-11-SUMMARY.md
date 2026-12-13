---
phase: 25-police-legal-status-bounty-and-rating
plan: 11
subsystem: simulation
tags: [law, police, offence, ai-events, combat, fidelity]

requires:
  - phase: 25-03
    provides: "the player's live standing in NpcStepFacts.playerLaw, and markOffender"
  - phase: 25-09
    provides: "the police response to offenceCommittedNearby"
  - phase: 25-10
    provides: "the police trees"
provides:
  - "broadcastOffence (src/sim/world/offence.ts): the offence broadcast of a laser hit to the police in range"
  - "deliverAiEventNow and ImmediateDelivery (src/sim/world/step.ts): one AI event delivered at once, inside its caller"
  - "postCombatReactions and postHitReaction take one context object (ImmediateDelivery)"
  - "offenceCommittedNearby sets the officer's found target (ENGINE_EFFECTS)"
affects: [25-13, 25-15]

actuals:
  tokens: 117200 # chars/4 over the realized diff (468,878 bytes; most of it the 11 re-pointed long FIDELITY rows, each counted old and new), this SUMMARY not included
  tasks: 2
  commits: 3 # git rev-list --count e2076840..60c75fe3 (the SUMMARY commit follows)
plan_head_before: e2076840a1dd0fe65e8c4009db828f7e47e3752e
plan_head_after: 60c75fe34fe15cabd3b4ff82131ae34798873259

tech-stack:
  added: []
  patterns:
    - "An AI event that Oolite raises inside another engine call is delivered at once through deliverAiEventNow, not queued"
    - "A hand-placed police ship in a test gets its position cache cleared, as if it had just reconsidered there"

key-files:
  created:
    - src/sim/world/offence.ts
    - tests/sim/combat/offence-broadcast.test.ts
  modified:
    - src/sim/world/step.ts
    - src/sim/combat/step.ts
    - src/sim/ai/priority/handlers.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/guards/ai-reachability.test.ts
    - tests/oracles/ai/ai.self.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "The broadcast is delivered at once inside the hit reaction, so a police ship's mark lands in the tick of the hit, before the kills that pay on it"
  - "The victim's facts are read from the store, the layout and the player's law, not from the view, so a buoy that the same hit destroys still broadcasts"
  - "offenceCommittedNearby sets the officer's found target to the attacker, as broadcastHitByLaserFrom: does before the event"

patterns-established:
  - "deliverAiEventNow: one event, one unit of the tick's budget, the contained invoke, fire requests discarded, every live entity sanitised"

requirements-completed: [LAW-01]

coverage:
  - id: D1
    description: "The player's laser hit on a clean ship in front of a police ship makes the player an offender (7) in the tick of the hit, also when the volley kills the ship"
    requirement: LAW-01
    verification:
      - kind: integration
        ref: "tests/sim/combat/offence-broadcast.test.ts#the player's shot at a clean ship in stepSim"
        status: pass
    human_judgment: false
  - id: D2
    description: "Only a clean victim of an active class broadcasts; only police strictly inside 25600 m of the victim hear; an attacker beyond 25600 m of the officer is not marked"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/combat/offence-broadcast.test.ts#whose hit is an offence (resolveShots)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The officers judge nearest to the player first, ties to the lower id, and a throwing officer is contained"
    requirement: LAW-01
    verification:
      - kind: unit
        ref: "tests/sim/combat/offence-broadcast.test.ts#should let the officer nearer the player judge first when it has $name"
        status: pass
    human_judgment: false
  - id: D4
    description: "Seen shot 7, distress call 15, police kill 79 on the player through stepSim"
    requirement: LAW-01
    verification:
      - kind: integration
        ref: "tests/sim/combat/offence-broadcast.test.ts#should add a distress call's 8 and a police kill's 64 to the seen shot's 7"
        status: pass
    human_judgment: false

duration: 47min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 11: Offence Broadcast Summary

**A laser hit on a clean ship now tells every police ship within 25,600 m of the victim at once, inside the hit. The police mark the attacker with 7 in the same tick, before the energy test and before the kills.**

No populated ship flies a police tree yet (plan 25-15), so a player sees no change in the running game. No twin hash moved.

## Performance

- **Duration:** about 47 min (2026-12-09T03:57Z to 04:44Z)
- **Tasks:** 2 of 2
- **Files:** 11 changed, 2 of them new

## Task Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1. Offence broadcast (tracer) | `9b8932cc` | `941dc403` |
| 2. The rules as cases | none (see TDD Evidence) | `60c75fe3` (tests only) |

## TDD Evidence

| Commit | Command | Result | What failed |
|--------|---------|--------|-------------|
| `9b8932cc` (RED) | `docker compose run --rm test npx vitest run --reporter=tap-flat tests/sim/combat/offence-broadcast.test.ts` | exit 1; 2 failed, 2 passed. `gsd-tools check tdd-red-evidence`: `RED_EVIDENCE_OK` | The target assertion: legal status 0, expected 7. The hit itself landed (`shipHit` asserted first). The two "no offence" cases passed, as they should |

**A fault in the RED test, fixed in GREEN.** The RED test settled the world with `TICKS_PER_SECOND` imported from `src/sim/time.ts`, which does not export it. The settle loop ran 0 ticks, so the police ship had not thought yet and had no handlers. The RED commit still failed on the target assertion. GREEN imports the constant from `src/sim/ai/time.ts`. I then checked the fixed test against the code with the delivery switched off: the same 2 tests fail on 7 against 0.

**Task 2 has no RED.** Task 1's tracer already implements every rule, so 29 of the 30 cases passed on their first run. The one failure was a test fault: the laser had not recharged between two shots. To show that the cases test the code, I ran two mutations of `offence.ts` that were not committed:

- order by id only: the case "the officer nearer the player judges first when it has the higher id" fails;
- range `<=` instead of `<`: the case "police 25600 m from the victim" fails.

## What Was Built

- **`broadcastOffence(victim, attacker, scene, deliver)`** in `src/sim/world/offence.ts`. It follows `broadcastHitByLaserFrom:` (`ShipEntity.m:12279-12304`):
  - the victim must be clean (for the player, the legal status is its bounty);
  - the attacker must be the player or a ship still in the store;
  - the victim's class must be one of `CLASS_NEUTRAL`, `CLASS_STATION`, `CLASS_BUOY`, `CLASS_POLICE`, `CLASS_MILITARY` or `CLASS_PLAYER`;
  - every live `CLASS_POLICE` ship with an AI strictly inside 25,600 m of the victim gets the event, nearest to the player first, ties to the lower id (`precedesInSortedEntities`). The order is fixed before the first delivery.

  The victim's facts come from the store, the layout and the player's law, not from the view. A buoy that the same hit destroys therefore still broadcasts. A buoy's subentity has no scan class and broadcasts nothing.
- **`deliverAiEventNow(delivery, event)`** in `src/sim/world/step.ts` delivers one event through the same contained `invoke` as the drain:
  - it spends one unit of `world.aiTickBudget`, and drops and counts the event when the budget is empty;
  - it cuts `world.fireQueue` back to its length on entry;
  - it sanitises every live entity afterwards.

  Events, comms, jump-outs and pod ejections that a handler posts stay for `drainAiEventsNow`.
- **`postCombatReactions` and `postHitReaction`** take one `ImmediateDelivery` context: world, player, layout, tick, events, registry, NPC step facts and a lazy view, which one call shares. `resolveShots` builds it.
  - On a ship, the broadcast runs after the owner filter and before the energy test.
  - On the player, it runs after `shipAttackedOther`.
  - The header no longer names this work as missing.
- **`ENGINE_EFFECTS`** gains `offenceCommittedNearby: "foundTargetFromA"` (`[auth setFoundTarget:aggressor_ship]`, `ShipEntity.m:12299`).
- **The manifest and the `ai-reach.ts` seed** name `src/sim/world/offence.ts` as the producer of `offenceCommittedNearby`. The reachability guard's header says that an immediate delivery counts as a producer, and a synthetic case proves it.

## Deviations from Plan

### Auto-fixed issues

1. **[Rule 2, fidelity] The found target.** Oolite sets the authority's found target to the attacker before the event (`ShipEntity.m:12299`). The plan does not name it. I added one `ENGINE_EFFECTS` row and its doc bullet to `src/sim/ai/priority/handlers.ts`. Nothing in the sim reads the found target for behaviour yet. The handler and replay tests are green.
2. **[Rule 2] Sanitising after an immediate delivery.** `drainAiEventsNow` skips its sanitise pass when its queue is empty, for example after a one-volley kill. `deliverAiEventNow` therefore sanitises every live entity itself, with the same loop.
3. **[Rule 3] `tests/oracles/ai/ai.self.test.ts`** pinned `offenceCommittedNearby` with producer `none` ("the three without a producer"). It now pins the producer `src/sim/world/offence.ts` and says "the two".
4. **[Rule 3] PROJECT.md.** The FIDELITY contract requires a divergence to quote a Key Decisions row that the same commit adds or amends. The row "Destroy a ship at zero energy through one damage ledger and one kill path" gains a sentence on the immediate broadcast and names E-369.

### Files outside the plan's list

`src/sim/ai/priority/handlers.ts`, `tests/oracles/ai/ai.self.test.ts` and `.planning/PROJECT.md`, for the reasons above.

### Files of the plan's list without a change

`tests/sim/combat/hit-reaction.test.ts`. Its cases call `resolveShots` and `applyLedger`, which kept their signatures, and they stay green.

## FIDELITY Rows

| Row | Change |
|-----|--------|
| E-369 | New, divergence. The broadcast runs after the ledger in shooter order, where Oolite runs it inside each shooter's update. It is delivered at once, so the mark lands in the tick of the hit. For a hit on the player, the police hear before the attacker's queued `shipAttackedOther`, where Oolite tells the attacker first. The officers' order is an exact sort where Oolite's `sortedEntities` is approximately sorted: the same difference as the witch-blocked row, E-213. An event beyond the tick's budget is dropped. The main station's share is plan 25-13's |
| E-280 | "The offence broadcast ... is Phase 25's" now says where the broadcast sits and points at E-369 |
| 11 rows | The `src/sim/combat/step.ts` lines re-pointed after the code moved: 220→221, 369→370, 418→419, 524→525, 611→612, 650→651, 824→825, 857→858, 888→894, 921→927, 999→1029 |

## Checks

| Check | Commit or tree | Result |
|-------|----------------|--------|
| Task 1 verify: `vitest run tests/sim/combat/offence-broadcast.test.ts tests/sim/combat/hit-reaction.test.ts tests/guards` | `941dc403` (again after the commit, the tracer gate) | 45 files, 609 tests passed |
| `docker compose run --rm typecheck` | `941dc403` | clean |
| FIDELITY contract with the pinned Oolite tree (`OOLITE_SRC`) | `941dc403` | 24 of 24 |
| `vitest run tests/sim/combat tests/sim/ai tests/oracles tests/sim/world tests/sim/law` | content of `941dc403` before its last FIDELITY wording fix | 172 files passed; 8236 tests passed, 2 skipped |
| Task 2 verify: `vitest run tests/sim/combat tests/sim/ai/scenarios tests/guards` | content of `60c75fe3` before a type fix in the test | 93 files, 1581 tests passed |
| `docker compose run --rm lint` | content of `60c75fe3` before the same type fix | clean |
| `docker compose run --rm typecheck`, `eslint` and `prettier --check` of the test, and the test file | `60c75fe3` | clean; 30 of 30 |
| Full unit suite on the remote | `60c75fe3` | exit 0; 477 files passed, 1 skipped; 15909 tests passed, 173 skipped |
| `npm run test:acceptance` on the remote | `60c75fe3` | exit 0; 21 of 21 (89 s) |
| `npm run test:acceptance:collisions` on the remote | `60c75fe3` | exit 0; 21 of 21 (95 s) |

Not run: `verify` and `verify-full` (pure simulation and tests, by the gate policy) and the browser specs (no browser-facing file changed).

**No twin hash moved.** No golden, twin hash or recorded fixture changed, and the full suite passed without a pin change. No populated ship flies a police tree yet, so no world of the tick replays hears an offence.

Acceptance greps:

| Pattern | File | Count | Needed |
|---------|------|-------|--------|
| `export function broadcastOffence` | src/sim/world/offence.ts | 1 | at least 1 |
| `broadcastOffence\(` | src/sim/combat/step.ts | 1 | at least 1 |
| `precedesInSortedEntities` | src/sim/world/offence.ts | 4 | at least 1 |
| `when Phase 25 adds it` | src/sim/combat/step.ts | 0 | 0 |
| `25600` | tests/sim/combat/offence-broadcast.test.ts | 2 | at least 2 |

## Threat Surface

No new network, file or storage surface. The new path delivers AI events at once. It spends the same per-tick budget as the drain, contains a throwing handler (a case covers it), discards fire requests and sanitises afterwards, so a handler cannot do more here than in the drain.

## Known Stubs

None. The main station is not an authority yet. That is plan 25-13's work, recorded in E-369, not a stub.

## For Later Plans

- **25-13 (the main station):** add the station as an authority inside `broadcastOffence` for a victim within its aegis. Oolite's `AuthorityPredicate` takes the station first in the same walk (`ShipEntity.m:12265-12268`); at a tie the station's id 3 sorts first. Deliver its event through the same `deliver` callback. `postHitReaction` and `deliverAiEventNow` need no change for that. The station is not in the store, so `isOfficer` will not find it: add it from `scene.layout` (aegis test) before the sort.
- **25-15 (populated police):** once a populated ship flies a police tree, the tick replays can hear an offence and twin hashes may move. The acceptance runs should be repeated then.
- **The law-patrol scenario** (`tests/sim/ai/scenarios/law-patrol.scenario.test.ts`) still sets statuses by hand. Its header says that nothing broadcasts an offence before this plan, which stays true as history. I left it unchanged.
- **Test pattern:** a police ship placed by hand needs `clearCache(ai)`. Its handler measures distances from the position of its last reconsideration (`oolite-priorityai.js:780-791`).

## Self-Check: PASSED

- The two created files exist, and the three commits (`9b8932cc`, `941dc403`, `60c75fe3`) are ancestors of HEAD.
- No tracked file was deleted.
- STATE.md and ROADMAP.md are unchanged.
