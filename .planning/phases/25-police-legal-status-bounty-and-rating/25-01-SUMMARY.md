---
phase: 25-police-legal-status-bounty-and-rating
plan: 01
subsystem: simulation
tags: [law, bounty, kill-credit, kill-tally, hud, comms]

requires:
  - phase: 24-loot-scooping-and-jettison
    provides: "PlayerStanding (legalStatus, kills) in the combat state, saved in v6"
  - phase: 23-priority-ai-traders-and-pirates
    provides: "The compiled comms table and expandComms, the kill notices to live killers only"
provides:
  - "settleKill (src/sim/combat/kill-credit.ts): the one consumer of the kill credit in the sim"
  - "The SimEvent killRewarded { decicredits, counted, kills }, paid by the damage flow of the event router"
  - "src/sim/law/legal-status.ts: markOffender, mayBeMarkedAsOffender, OFFENCE_KILLED_POLICE"
  - "src/sim/law/bounty.ts: killReward, KillVictim, DEBRIS_BOUNTY"
  - "A symmetric kill credit: a killer that dies in the same tick keeps it"
  - "LethalHit.byOwner: a ship its own owner shot down is not settled"
affects: [25-03, 25-05]

actuals:
  tokens: 41320
  tasks: 3
  commits: 6
plan_head_before: 04b9df06433478451b81312b690eb29fc8f8f9c6
plan_head_after: cce1f5b19edda0ca8b2fd3395721a7ebfbef3712

tech-stack:
  added: []
  patterns:
    - "The sim settles a kill and posts the result; the app owns the money and prints the lines after its own commit"
    - "A tripwire guard that has fired names its allowed consumers, each with the test that covers it"

key-files:
  created:
    - src/sim/law/legal-status.ts
    - src/sim/law/bounty.ts
    - src/sim/combat/kill-credit.ts
    - tests/app/session/event-router-bounty.test.ts
    - tests/sim/combat/kill-credit.test.ts
    - tests/sim/law/bounty.test.ts
  modified:
    - src/sim/combat/ledger.ts
    - src/sim/combat/step.ts
    - src/sim/combat/state.ts
    - src/sim/combat/collide.ts
    - src/sim/world/kill.ts
    - src/sim/events.ts
    - src/app/session/event-router.ts
    - src/content/schemas/comms.ts
    - src/content/generated/comms.json
    - src/content/generated/manifest.json
    - tools/oolite-ingest/convert/comms.ts
    - tests/guards/kill-credit-consumers.test.ts
    - tests/guards/comms-killed-template.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/e2e/combat.spec.ts
    - .planning/PROJECT.md
    - FIDELITY.md
    - CHANGELOG.md
    - ASSETS.md
    - NOTICE

key-decisions:
  - "Every victim of a tick is valued before the first kill, so a killed-police mark cannot change what another kill pays by the order of the ids"
  - "killRewarded events come last in the tick's events; that replaces Oolite's 0.15 s and 0.2 s message delays"
  - "The killRewarded arm lives in the existing damage flow, which already commits the profile and prints only after its own commit"

patterns-established:
  - "Law rules are pure functions under src/sim/law/; the code that applies them sits where the damage is resolved"

requirements-completed: [LAW-04]

coverage:
  - id: D1
    description: "A pirate the player shoots down pays ten decicredits per credit of bounty at the kill, and the HUD shows the bounty and the new balance for 6 s"
    requirement: LAW-04
    verification:
      - kind: integration
        ref: "tests/app/session/event-router-bounty.test.ts#should pay a pirate's bounty at the kill, count it and show both lines for 6 s"
        status: pass
    human_judgment: false
  - id: D2
    description: "The credit goes to the ship whose hit emptied the victim, whatever the ids; two ships that kill each other are credited to each other"
    requirement: LAW-04
    verification:
      - kind: unit
        ref: "tests/sim/combat/kill-credit.test.ts#an NPC's kill"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/kill.property.test.ts#random fights"
        status: pass
    human_judgment: false
  - id: D3
    description: "A player who dies in the tick of its kill gets no credits, no tally and no mark"
    requirement: LAW-04
    verification:
      - kind: integration
        ref: "tests/app/session/event-router-bounty.test.ts#should pay a player who dies in the same tick nothing"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/kill-credit.test.ts#should be worth nothing when the pirate kills the player in the same tick"
        status: pass
    human_judgment: false
  - id: D4
    description: "Counted kills raise the tally, and every 256th shows Right On, Commander! for 4 s; pods, plates and buoys do not count"
    requirement: LAW-08
    verification:
      - kind: integration
        ref: "tests/app/session/event-router-bounty.test.ts#the congratulation"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/kill-credit.test.ts#the tally"
        status: pass
    human_judgment: false
  - id: D5
    description: "Killing a police ship marks the player or the NPC killer with 64; police killers and an owner that shot its own ship stay unmarked"
    verification:
      - kind: unit
        ref: "tests/sim/combat/kill-credit.test.ts#the kill of a police ship"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/kill-credit.test.ts#a ship killed by its owner"
        status: pass
    human_judgment: false
  - id: D6
    description: "Only the two listed files consume the kill credit, each with a covering test"
    verification:
      - kind: unit
        ref: "tests/guards/kill-credit-consumers.test.ts"
        status: pass
    human_judgment: false

duration: 62min
completed: 2026-12-08
status: complete
---

# Phase 25 Plan 01: Kill Credit, Bounty and Tally Summary

**A kill now pays its bounty at once, counts towards the tally and shows Oolite's two HUD texts, on a kill credit that no longer depends on entity ids.**

## Performance

- **Duration:** 62 min, of which about 30 min were remote runs
- **Started:** 2026-12-08T21:37:04Z
- **Completed:** 2026-12-08T22:39Z
- **Tasks:** 3
- **Commits:** 6 (measured from the plan's base), before this SUMMARY

`actuals.tokens` is chars/4 over the diff without `FIDELITY.md`. With it the number is 220,094, because each changed row of that table carries several thousand padding spaces.

## Accomplishments

- `settleKill` raises the tally, sets the "killed police" mark of 64 and posts `killRewarded`. The event router adds the credits and prints "Bounty: ... / Total: ..." for 6 s and "Right On, Commander!" for 4 s.
- A killer that dies in the same tick keeps the credit (D11). The player is paid only when it survives the tick. The mutual-kill todo is closed with its option "make the credit symmetric".
- A ship shot down by its own owner is not settled, as in Oolite: the owner is credited and told, but not marked. A ram is settled.
- The kill-credit guard lists its two consumers with their tests and refuses every other file.

## Task Commits

1. **Task 1 (tracer): the paid, counted and shown kill**: `56618b97` (failing tests), `84dcc60e` (implementation, guards, pins, documents)
2. **Task 2: the credit matrix and the owner filter**: `57ab354c` (tests, one of them failing), `36e9e311` (implementation, FIDELITY E-301)
3. **Task 3: header, todo item, remote runs**: `ecb15784` (the `kill.ts` header and the `PlayerStanding` doc), `cce1f5b1` (the re-pins below)

## Failing tests first

- Task 1: 9 of 11 cases failed before the implementation. The two that passed expect nothing to be paid or printed. Two of the nine still failed after the implementation because my test session had no hull table, so the beam could not hit; the same commit as the implementation adds it.
- Task 2: 1 of 35 cases failed (the owner's laser on its own police escort, marked with 64). The other 34 passed at once, because Task 1 had already built what they check. They were not seen failing.
- Tracer gate: Task 1's verify command ran again in full on `84dcc60e` and passed before Task 2 changed any source file.

## Checks

| Check | Where | Result |
| --- | --- | --- |
| Task 1 verify (90 files, 1672 tests; typecheck; `assets:check`) | local, Docker | pass, twice |
| Task 2 verify (86 files, 1517 tests; lint) | local, Docker | pass |
| FIDELITY contract against pin `7437f22` (24 tests) | local, Docker | pass after each of the three tasks |
| Full unit suite, first run, `ecb15784` | remote | **exit 1**: 3 failed, 14,944 passed |
| `test:acceptance`, `ecb15784` | remote | exit 0 |
| `test:acceptance:collisions`, `ecb15784` | remote | exit 0 |
| `verify`, `cce1f5b1` | remote | exit 0 (28 browser tests) |
| Full unit suite, second run, `cce1f5b1` | remote | exit 0: 14,947 passed, 87 skipped |
| `tests/e2e/combat.spec.ts`, `cce1f5b1` | remote | exit 0 (2 tests) |

The three failures of the first run were the two twin hashes below and one pin of the comms variables in `tests/content/ai-map.test.ts` that I had missed. Between `ecb15784` and `cce1f5b1` only test files changed, so the acceptance runs hold for the final code. `verify-full` was not run; the plan does not ask for it.

## Re-pins

| Pin | Old | New |
| --- | --- | --- |
| `HASH_60_AFTER_KILL` and its browser twin `TWIN_HASH_60_AFTER_KILL` | `f91d0c80` | `230ee518` |
| `DAMAGE_HASH_60_AFTER_KILL` and its browser twin `TWIN_DAMAGE_HASH_60_AFTER_KILL` | `8cae0853` | `d7cb5521` |

Cause, measured: in both twins the player kills a police Viper, so the standing is `kills` 1 and `legalStatus` 64 instead of 0 and 0. A scratch copy of the test put both fields back to 0 before hashing and got exactly the old values, so nothing else in the world moved. Node equals the browser: `combat.spec.ts` passed with the new values.

The pins of the old credit rule changed in `kill.test.ts`, `collision-stage.test.ts`, `npc-vs-npc.scenario.test.ts` and `kill.property.test.ts`, as the plan asked. The non-vacuity floors of the property file are unchanged.

## FIDELITY rows

- **E-357** (new): the payout, the tally and the message timing. It quotes the new Key Decision "Bounty paid at the kill, only to a player who survives the tick (D1, D11, Phase 25)".
- **E-302** (amended): the notice to a killer that dies in the same tick stays a divergence; the credit is now symmetric.
- **E-301 part (4)** (amended): the settlement and the `shipKilledOther` notice match Oolite. The plan calls the kill path faithful after this task. One small part is not: if the owner was targeting the ship it shot, Wegolite also posts `shipTargetLost` and `shipTargetDestroyed`, which Oolite skips. The row says so. No ship targets its own escort today.
- Cited `src` lines in other rows were re-pointed where the code moved.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Provenance] NOTICE and ASSETS.md describe the two new texts**
- **Found during:** Task 1
- **Issue:** Both files list what `comms.json` takes from Oolite, and ASSETS.md holds its SHA-256. Neither is in the plan's file list.
- **Fix:** Both name the two reward texts, and the hash is the new one.
- **Commit:** `84dcc60e`

**2. [Rule 1 - Bug] Every victim is valued before the first kill of the tick**
- **Found during:** Task 1
- **Issue:** If a pirate kills a police ship in the tick in which the player kills the pirate, the mark of 64 would raise what the pirate pays, but only when the police ship has the lower id.
- **Fix:** `resolveShots` reads all victims first. Tested in both id orders.
- **Commit:** `84dcc60e`, tests in `57ab354c`

**3. [Rule 3 - Blocking] Pins outside the plan's file list**
- **Found during:** Tasks 1 and 3
- **Issue:** `step.test.ts` pins the last events of a kill, `ai-map.test.ts` the comms variables, and `tick-parity.test.ts` with `combat.spec.ts` the twin hashes.
- **Fix:** Updated to the new values, with the causes above.
- **Commits:** `84dcc60e`, `cce1f5b1`

Comments that named the removed `normaliseKiller` or the old rule were corrected in `collide.ts`, `collision-station.test.ts` and `soak.measure.ts` (comments only; the soak's classes and rules are untouched).

`ledger.test.ts` is in the plan's file list but needed no change: the ledger already credited both ships of a mutual kill.

## Decisions Made

- The reward event is posted only when something was paid or counted, so a destroyed buoy posts none.
- A grant the profile refuses (a balance beyond the safe integers) prints neither line. The tally is in the sim and still counts.

## Issues Encountered

None open.

## Known Stubs

None.

## Next Phase Readiness

- Later plans of the phase can use `markOffender`, `mayBeMarkedAsOffender` and `killReward`, and add offences next to `OFFENCE_KILLED_POLICE`.
- LAW-04 is complete with this plan. LAW-08 is not: the tally is counted here, the F5 rating is plan 25-05. I did not edit REQUIREMENTS.md, STATE.md or ROADMAP.md.
- `killReward` does not read `countsAsKill`. `tests/sim/law/bounty.test.ts` fails on the first compiled ship with false.

## Self-Check: PASSED

All created files exist, all six commits are ancestors of HEAD, and every acceptance criterion of the three tasks was run and met.
