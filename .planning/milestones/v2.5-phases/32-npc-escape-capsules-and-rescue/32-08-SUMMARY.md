---
phase: 32-npc-escape-capsules-and-rescue
plan: 08
subsystem: sim/combat scoop and tow, sim/world NPC hold and view, app HUD messages
tags: [escape-capsule, scoop, tractor, crew, hud-message, salvage, shuttle-ai]

requires:
  - phase: 32-02
    provides: "CrewContent, crewContentFrom, crewName (src/ui/crew-name.ts)"
  - phase: 32-04
    provides: "isEscapeCapsule, spawnCapsule, DebrisContent.capsule, TEST_CAPSULE_CREWS"
  - phase: 32-06
    provides: "createShuttleAi and the createShuttleAi( guard rule"
  - phase: 32-07
    provides: "createShuttleAi(tick + 1) as the settled due tick; capsules out of escort lists; abandon.ts on the guard list"
provides:
  - "canScoop and takeInTow accept a live escape capsule as a cargo pod; scoopIn turns its AI off and its desired speed to 0"
  - "stepTowedCapsules: one tow pass per tick for a towed capsule (towPod once, then its kept forward speed along its nose), before stepShipDrift; its drift is unbraked while TRACTORED"
  - "releaseTow(pod, tick): a capsule let go gets ownerId NO_ENTITY and createShuttleAi(tick + 1); src/sim/combat/scoop.ts on the guard's createShuttleAi( list"
  - "debrisMassOf knows the capsule's mass"
  - "PlayerCapture.crew, HoldPod.crew through scoopUp, stowCaptures and npcHoldScoop; cargoScooped.crew (each a copyCrew copy)"
  - "the world view gives a live capsule its commodity (slaves), so the salvage test and the collector see it"
  - "src/app/session/crew-content.ts: crewContentOf(comms, galaxy), memoised on the identity of both inputs, undefined unless 256 systems"
  - "HudMessagesDeps.galaxy (passed by game-session.ts) and Oolite's three scoop messages with the crew's name"
affects: [32-11 jettison relaunch, 32-12 docking settlement, 32-14 switch-on and crew tables]

actuals:
  tokens: 163200 # chars/4 over the realized diff: code and tests 52,718 chars (13,200); FIDELITY.md 600,618 chars (150,000), whose padded rows are rewritten whole for 47 line-number moves
  tasks: 3
  commits: 4 # measured before the SUMMARY commit: git rev-list --count plan_head_before..HEAD

plan_head_before: bc6e93f8d649cc10414377ba44baed28c762c6bf
plan_head_after: 7dbdda9f975a6da731342bcdbb09bd2698aa8345

tech-stack:
  added: []
  patterns:
    - "A ship-kind body in tow is towed in its own pass between the steer loop and the ship drift, so it moves once per tick"
    - "App-side derived content memoised on the identity of its inputs (single-entry cache)"

key-files:
  created:
    - src/app/session/crew-content.ts
    - tests/sim/combat/scoop-capsule.test.ts
    - tests/sim/world/tow-capsule.test.ts
    - tests/sim/world/npc-salvage-capsule.test.ts
    - tests/app/session/event-router-scoop-crew.test.ts
    - tests/app/session/crew-content.test.ts
  modified:
    - src/sim/combat/scoop.ts
    - src/sim/combat/collide.ts
    - src/sim/world/step.ts
    - src/sim/world/drift.ts
    - src/sim/world/debris.ts
    - src/sim/world/npc-hold.ts
    - src/sim/world/view-impl.ts
    - src/sim/events.ts
    - src/app/session/event-router.ts
    - src/app/game-session.ts
    - tests/guards/priority-ai-unspawned.test.ts
    - FIDELITY.md
    - .planning/phases/32-npc-escape-capsules-and-rescue/deferred-items.md

key-decisions:
  - "scoopIn also sets a capsule's desired speed to 0, as getTractoredBy: does (ShipEntity.m:11215); a pod is unchanged"
  - "The tow's tick travels on TowContext, so releaseTow(pod, tick) reaches every let-go path without new parameters on towPod"
  - "Without comms the slave line is a fixed copy of scoop-got-slave; without a 256-system galaxy the slave line is expanded from the comms; neither throws"

patterns-established:
  - "A capsule let go of a tow always gets a fresh createShuttleAi(tick + 1) and no owner"

requirements-completed: [LAW-05, AI-17]

coverage:
  - id: D1
    description: "The player's scoop takes a capsule in tow (AI off, player as hauler), scoops it into hold[0] as one tonne of slaves with a copy of its crew, and cargoScooped carries the crew; a pod's scoop and event are unchanged"
    requirement: LAW-05
    verification:
      - kind: unit
        ref: "tests/sim/combat/scoop-capsule.test.ts#the player's scoop and an escape capsule"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/tractor.test.ts, tests/sim/combat/scoop.test.ts (unchanged, green)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A capsule in tow moves exactly once per tick: the pod's pull unbraked plus its kept forward speed; it cannot collide"
    requirement: AI-17
    verification:
      - kind: unit
        ref: "tests/sim/combat/scoop-capsule.test.ts#a capsule in tow"
        status: pass
    human_judgment: false
  - id: D3
    description: "The scoop messages: 'You captured {name}.' (legal status first), 'You rescued {name}.' (insurance), 'You captured a slave.', 4.5 s, no commodity line; the apostrophe kept; fallbacks without content"
    requirement: LAW-05
    verification:
      - kind: unit
        ref: "tests/app/session/event-router-scoop-crew.test.ts"
        status: pass
      - kind: unit
        ref: "tests/app/session/crew-content.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "A capsule let go (full hold, hauler gone, out of range) is IDLE with no owner and a fresh shuttle AI due on the next tick, and is braked again; a pod let go keeps no AI and its owner"
    requirement: AI-17
    verification:
      - kind: unit
        ref: "tests/sim/world/tow-capsule.test.ts"
        status: pass
      - kind: unit
        ref: "tests/guards/priority-ai-unspawned.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "A pirate with a scoop sees a capsule as salvage (commodity slaves), collects it, and keeps its crew in its hold through a save and a load; npcHoldScoop writes no crew key for a pod with none"
    requirement: AI-17
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-salvage-capsule.test.ts"
        status: pass
    human_judgment: false
  - id: D6
    description: "No regression: the remote full suite (one load timeout, confirmed alone), the rest of verify, and the three acceptance runs"
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test npx vitest run tests/sim/world/population/repop-station.test.ts (snapshot 7dbdda9f)"
        status: pass
      - kind: e2e
        ref: "wegolite-remote-run.sh run --rm verify sh -lc 'npm run build:e2e && npm run check:dist && npm run test:e2e:fast' (snapshot 7dbdda9f)"
        status: pass
      - kind: other
        ref: "npm run test:acceptance; test:acceptance:collisions; test:acceptance:traffic (snapshot 7dbdda9f)"
        status: pass
    human_judgment: false

duration: 136min
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 08: The scoop, tow and salvage of an escape capsule Summary

**The player's Fuel Scoops (and an NPC salvager's) now take an escape capsule in tow like a cargo pod, with its AI off and its speed kept, put it in the hold as one tonne of slaves that carries a copy of its crew, and Oolite's "You captured / You rescued {name}." line names the crew; a capsule let go flies again with a fresh shuttle AI and no owner.**

## Performance

- **Duration:** 136 min (about 70 min of it the remote suite, verify and the three acceptance runs)
- **Started:** 2026-12-20T19:07Z
- **Completed:** 2026-12-20T21:23Z
- **Tasks:** 3
- **Files modified:** 18 (6 created)

## Accomplishments

- `canScoop` and `takeInTow` accept a live escape capsule; `scoopIn` sets its `ai` to null and its desired speed to 0 (`getTractoredBy:`, `ShipEntity.m:11211-11233`).
- `stepTowedCapsules` (`src/sim/world/step.ts`), between the steer loop and `stepShipDrift`: `towPod` once, then the forward move by `speed x dt` along the nose (Oolite's thrust 0, so no ramp and no brake, `:3799-3802`, `:5808-5843`); `stepShipDrift` gives a `TRACTORED` ship thrust 0; `stepDebris` still skips ships. `debrisMassOf` takes `content.capsule`.
- `PlayerCapture.crew`; `scoopUp`, `stowCaptures` and `npcHoldScoop` copy the crew with `copyCrew` at every hand-over (capsule, capture, hold entry and event are distinct objects); `cargoScooped.crew` (event only, not hashed).
- `releaseTow(pod, tick)`: for a capsule `ownerId = NO_ENTITY` and `ai = createShuttleAi(tick + 1)`; every let-go path (full hold, hauler gone, out of range, NPC with no facts) passes the tick. `src/sim/combat/scoop.ts` is on the guard's `createShuttleAi(` list with its flag story.
- `commodityFact` gives a live capsule its commodity, so the pirate tree's salvage condition and `behaviourCollectTarget` see it (`oolite-priorityai.js:2331-2336`).
- `crewContentOf(comms, galaxy)` and `HudMessagesDeps.galaxy`; the `cargoScooped` arm posts the crew line for 4.5 s after `clearPrevious`, no commodity line, the hold-full line unchanged.

## Task Commits

1. **Task 1: the player scoops a capsule and its crew is in the hold** - `e45f9fc4` (feat)
2. **Task 2: the scoop messages with the crew's name** - `e26edc1a` (feat)
3. **Task 3: let go with a fresh shuttle AI, NPC salvage with the crew, the capsule as cargo in the view** - `254bc7b7` (feat)
4. **FIDELITY line references moved** - `7dbdda9f` (docs)

## Verification

1. Task verify commands (local Docker): Task 1 `tests/sim/combat/scoop-capsule.test.ts tests/sim/combat tests/sim/world tests/golden tests/guards`: 203 files, 6,722 passed, 2 skipped. Task 2 `tests/app tests/guards` (with the two new files): 121 files, 2,572 passed, 1 skipped. Task 3 `tests/sim/world tests/sim/ai tests/sim/combat tests/persistence tests/golden tests/guards`: 260 files, 8,572 passed, 2 skipped. Lint (full `eslint . && prettier --check .`) and typecheck exit 0 at the last commit.
2. Guard mutations, each run and each failing as the plan says: `crew` dropped in `stowCaptures` (hold-crew case); the capsule let into `stepDebris`'s tow-and-drift loop (both one-move cases); the forward move removed (the 30 m/s case only); the fresh AI removed from `releaseTow` (the three let-go cases); the `ownerId` write removed (the let-go cases and the live-hulk case); `createShuttleAi(tick)` (the three due-tick checks); the commodity fact removed (view, salvage and save cases); `npcHoldScoop` dropping the crew (three cases); the legal-status and insurance tests swapped (the "legal status before insurance" case).
3. Remote, snapshot `7dbdda9f`: `run --rm test` exit 1 twice, both times one failure only: `tests/sim/world/population/repop-station.test.ts` "should put a pack in one group…", Vitest's 15 s timeout (15.1 s, 19.4 s); 19,425 passed, 184 skipped. The file alone on the same snapshot: exit 0, that case 1.6 s. Locally the case alone takes 3.2 to 3.5 s at this head and 3.2 to 3.4 s with `src/` at the plan's base, so it is load, not this plan (deferred-items.md item 3; plan 32-06 saw the same once).
4. Remote `run --rm verify` exit 1 twice at the same unit-test stage and the same single timeout (16.7 s, 15.6 s); lint, typecheck and `assets:check` passed before it. The rest of the chain on the same snapshot, `npm run build:e2e && npm run check:dist && npm run test:e2e:fast`: exit 0, 33 browser specs passed.
5. Acceptance on the remote, snapshot `7dbdda9f`, one after the other: `npm run test:acceptance` exit 0, 21 tests, 102 s; `npm run test:acceptance:collisions` exit 0, 21 tests, 109 s; `npm run test:acceptance:traffic` exit 0, 21 tests, 20 seeds, 2,268 s, violations R1 to R8 and `player` 0 in every seed. Equal to plan 32-07's results (no capsule exists in them yet).
6. Preservation gate with `PLAN_START=bc6e93f8`: no change under `package.json`, `package-lock.json`, `tests/golden`, `tests/acceptance`, `src/sim/world/snapshot.ts`, `src/sim/world/serialize.ts`, `src/sim/combat/ledger.ts`. No hash or golden moved.
7. Acceptance greps: `isEscapeCapsule` 7 times in `scoop.ts` and `collide.ts`; `crew?` once in the `cargoScooped` arm of `events.ts`; `crew-content.ts` present, `crewContentOf` takes `galaxy`; the three scoop keys 8 times in `event-router.ts`; `innerHTML` 0; `createShuttleAi` twice in `scoop.ts`, once as `createShuttleAi(tick + 1)`; `scoop.ts` twice in the guard; `crew` twice in `npcHoldScoop`.

## Phase 27 follow-up (verification step 6, review R1-54)

The STATE.md follow-up naming `npc-hold.ts:87`, `internal-damage.ts:190` and `probe-publisher.ts:182` is closed: `npc-hold.ts` now copies the crew (Task 3, `npcHoldScoop`); internal damage destroys the hold entry, crew and all, so nothing is copied there; the probe's hold copy maps only commodity and amount and shows no crew, so it needs no change. No change was made to `internal-damage.ts` or `probe-publisher.ts`. The orchestrator updates STATE.md.

## Decisions Made

- `scoopIn` sets a capsule's desired speed to 0 as well as its AI to null: `getTractoredBy:` does both (`ShipEntity.m:11215-11216`), and a capsule let go then starts from Oolite's state until its fresh AI thinks. A pod's `scoopIn` is unchanged.
- The tow tick rides on `TowContext` (`tick`), and `towPodToPlayer` takes the context instead of a separate `getView`.
- `crewContentOf` lets `crewContentFrom` throw for a comms record that breaks its own checks: the comms are the validated compiled record (boundary discipline); the router guards only the absent comms and the galaxy of other than 256 systems, which a test session has.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Fidelity] A towed capsule's desired speed is zeroed**
- **Found during:** Task 1
- **Issue:** the plan names only `ai = null` for `scoopIn`; Oolite's `getTractoredBy:` also sets `desired_speed = 0.0` (`:11215`), so a capsule let go would otherwise keep a stale desired speed until its new AI's first think.
- **Fix:** `pod.nav.desiredSpeed = 0` next to `pod.ai = null`, for a capsule only. It follows Oolite, so no FIDELITY row; not reviewed by the reviewer models.
- **Files modified:** `src/sim/combat/scoop.ts`
- **Committed in:** `e45f9fc4`

**2. [Orchestrator brief] FIDELITY.md line references updated**
- **Found during:** after Task 3
- **Issue:** the plan says it touches no FIDELITY.md, but the orchestrator's brief says to update the FIDELITY references of shifted lines. 47 references into `collide.ts`, `step.ts`, `view-impl.ts`, `debris.ts` and `event-router.ts` pointed at lines this plan moved.
- **Fix:** each reference moved to the same code line (mapped by a line diff against the base); no row's text changed otherwise.
- **Files modified:** `FIDELITY.md`
- **Committed in:** `7dbdda9f`

**3. [Process] Task 2's RED run skipped**
- **Found during:** Task 2
- **Issue:** the two Task 2 test files were written before the implementation, but first run after it; the guard mutation of the legal/insurance order was then run, which caught that the order was untested, and a case was added for it.
- **Committed in:** `e26edc1a`

---

**Total deviations:** 3 (1 fidelity alignment, 1 brief-driven docs update, 1 process note). **Impact on plan:** no scope creep; no divergence from Oolite added.

## Issues Encountered

- The remote full suite fails one pre-existing, load-sensitive case (`repop-station.test.ts`, 15 s timeout); confirmed alone and measured equal at the base locally. Logged as deferred-items.md item 3; no timeout changed.
- Running `lint` while a Vitest run was in flight once hit a purity guard's temporary file in `src/sim`; the lint rerun alone was clean.

## Known Stubs

None. A capsule exists in ordinary play only after plan 32-14 switches `combat.ejection` on; until then it comes only from the `?test=1` capsule hook (plan 32-04), which is the flag story on the guard list.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 32-12 can settle `HoldPod.crew` at docking: every hold copy (player and NPC) keeps it, and a save keeps it.
- Plans 32-12 and 32-14 call `crewContentOf(ctx.core.comms, galaxy)` the same way; the sim driver's deps already carry `galaxy`.
- Plan 32-11's relaunch and salvager-death release add their own `createShuttleAi(` callers to the guard list.

## Self-Check: PASSED

---
*Phase: 32-npc-escape-capsules-and-rescue*
*Completed: 2026-12-20*
