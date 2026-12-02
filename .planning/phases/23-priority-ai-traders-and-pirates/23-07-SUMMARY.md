---
phase: 23-priority-ai-traders-and-pirates
plan: 07
subsystem: testing
tags: [oracle, ai-harness, node-vm, zod, priority-ai, fixtures, traders, escorts]

requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: plan 23-03's pinned recorder, stub engine (ai-host.ts) and fixture schema
provides:
  - 36 new recorded fixtures under tests/oracles/ai/fixtures/{trader,group,escort,core}/
  - stub-engine models of exitSystem, the wormhole, notifyGroupOfWormhole, the z-chain scanner, the course check, the comms broadcast, the distress call, offerToEscort, dockEscorts and a ship leaving its groups
  - runAiScenario and the recorder CLI's --probe mode
affects: [23-10, 23-11, 23-12, 23-14, 23-16, 23-20, 23-22, 23-23, 23-33]

actuals:
  tokens: 280000   # chars/4 over the realized diff: ~30,000 code and tests, ~250,000 recorded fixture JSON
  tasks: 3
  commits: 3       # git rev-list --count 2c990d71..30c5a0da (task commits; the SUMMARY commit follows)
plan_head_before: 2c990d71d12baca81e8a931a3182dac88b3357da
plan_head_after: 30c5a0da

tech-stack:
  added: []
  patterns:
    - "Engine answers the stub cannot derive ride in each ship's facts (threatAssessment, a queue-branch docking answer); everything else is derived from the facts in the C's order, with the C cited at the function"
    - "A scenario authoring loop: `ai-record.ts --probe <id>` prints the raw trace and the unanswered reads without writing a fixture"
    - "Synthetic functions are built from the stub engine's globals (`make(world)`), so a scenario-defined condition can read the clock or the player"
    - "Another ship's direct handler call (noteDistraction) is recorded as an event from the caller with its nesting depth"

key-files:
  created:
    - tests/oracles/ai/fixtures/trader/ (16 new fixtures)
    - tests/oracles/ai/fixtures/group/ (9 fixtures)
    - tests/oracles/ai/fixtures/escort/ (10 fixtures)
    - tests/oracles/ai/fixtures/core/player-threat.json
  modified:
    - tools/ai-harness/ai-host.ts
    - tools/ai-harness/ai-record.ts
    - tools/ai-harness/ai-record.test.ts
    - tools/ai-harness/host.ts
    - tests/oracles/ai/schema.ts
    - tests/oracles/ai/ai.self.test.ts

key-decisions:
  - "exitSystem and offerToEscort are derived from the facts (the C's order) instead of 23-03's scripted engine answers; EngineAnswers now holds threatAssessment and a docking answer for queue branches"
  - "core/player-threat's preconfiguration calls shipInRoleCategory(player.ship, ...), not (player, ...): only a ship whose isPlayer is true reaches :1316-1322"
  - "An event a ship's script causes on another ship (a stand-down clear, wormholing, escortDock, escortAccepted) is recorded with the causing ship as `from`; a self-addressed event has from == to"

requirements-completed: [AI-02, AI-03]

coverage:
  - id: D1
    description: "Trader route decisions recorded from the pinned JS: outbound jump with and without escorts in flight, blocked jump (shipWitchspaceBlocked to itself, false), losing flee with the argument-less exitSystem and its ShipEntityAI.m:2433 draw, D-15 plain-trader boundary pair, courier short-circuit, empty hold, smuggler docking"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/oracles/ai/ai.self.test.ts#trader route decisions (plan 23-07, D-15)"
        status: pass
      - kind: unit
        ref: "tools/ai-harness/ai-record.test.ts#reruns byte for byte (OOLITE_SRC set)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Trader combat, help, comms windows and the D-16/D-21/D-22 cases: same-tick help in both id orders, lone and grouped self-delivery, stand-down walk (trader first, none at :3530), distraction, distress, R2-H3 response-side clear, R2-M6 player term"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/oracles/ai/ai.self.test.ts#combat, help and comms (plan 23-07, D-16, D-21, D-22)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Escort scenarios, the shared player role (D8) and the startup pair in both id orders"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/oracles/ai/ai.self.test.ts#escorts, the shared player role and startup (plan 23-07)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Stub-engine host cases without the Oolite tree: scanner order, unpowered scan, witchspace blocker and destination, cross-ship handler call, escort acceptance limit, a killed mother leaving its group"
    verification:
      - kind: unit
        ref: "tools/ai-harness/ai-record.test.ts#ai-host"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 07: Trader, escort and group traces Summary

**36 new priority-AI fixtures recorded from Oolite's own JavaScript at 7437f22 (16 trader, 9 group, 10 escort and core/player-threat), with the stub engine extended so jumps, wormholes, scanning, comms, distress calls, escort offers and escort docking follow the C they cite.**

## Performance

- **Duration:** about 45 min
- **Started:** 2026-12-02T03:20:39Z
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 42 (6 code and test files, 36 new fixtures; 2 Task 2 fixtures re-recorded in Task 3)

## Accomplishments

- **Trader route decisions (Task 1):** `not-profitable-jump`, `jump-waits-for-escorts`, `jump-blocked`, `losing-flees-witchspace`, `plain-boundary-low` and `plain-boundary-high` (-0.11 and +0.02 against the `>= 0` test, plain trader with home equal to destination), `courier-transit` (false before the hold is read; no cached profit), `empty-hold`, `smuggler-calm-dock`.
- **Combat, help and comms (Task 2):** `trader/losing-flees`, `pays-off-pirates` (dumpCargo(2) recorded; the pod release is the Phase 24 cut), `hostile-station`, `caution-scan`, `comms-windows` (sends at priority 3, 2, 3, then 4 after 60 s of silence), `repels-attacker` (shipTargetLost to the trader itself first, then each escort; none at :3530), `attacked-while-docking` (R2-H3); `group/help-same-tick-low-first` and `-high-first`, `help-self`, `help-member-self`, `attacker-distracted`, `distress`; `core/player-threat` (R2-M6: odds 1.3692 with the player term, 1.5769 without).
- **Escorts and startup (Task 3):** `escort/formation`, `mother-attacked`, `mother-attacking`, `mother-killed`, `mother-retired`, `escort-dock` (escortDock 1.5 s and 4.5 s), `wormhole-suggested`, `witchspace-entry-requested`, `scan-ignores-pod`, `offer-accepted` (offerToEscort true, shipAcceptedEscort to the mother, escortAccepted to the offerer itself); `group/shared-player-role`, `group/startup-leader-first`, `group/startup-escort-first`.
- **Stub engine (`ai-host.ts`):** exitSystem (`ShipEntityAI.m:2392-2449`), the wormhole and suckInShip (`WormholeEntity.m`), notifyGroupOfWormhole/wormholeEscorts, the z-chain `checkScanner` and its unpowered variant (`ShipEntity.m:8448-8526`), `checkCourseToDestination` (`Universe.m:5317-5376`), the comms broadcast (`ShipEntity.m:12373-12397`), `broadcastDistressMessageWithDumping:NO` with its `:693` draw, `System.infoForSystem`, `Ship.roleIsInCategory` from category facts, `offerToEscort` (`suggestEscortTo` / `acceptAsEscort` / `canAcceptEscort`), `dockEscorts`, `setGroup`, a killed or docked ship leaving its groups, the player's ship, and another ship's direct handler call recorded as a nested event.

### Startup draw sequences (the Task 3 acceptance list)

- `group/startup-leader-first` (leader #1, escort #2): #1 draws `oolite-priorityai.js:1184` then `:578`; #2 copies the leader's role and draws only `:578`.
- `group/startup-escort-first` (escort #1, leader #2): #1 finds no `oolite_intership` on its leader and draws `:1200` then `:578`; #2 draws `:1184` then `:578`.

### Draw sites reached (for plan 23-10's manifest)

`oolite-priorityai.js:578:41`, `:705:31` (scan offset), `:1184:93`, `:1200:46`, `:4233:12`, `:4336:43`; engine draws `src/Core/Entities/ShipEntityAI.m:2433` and `:693`.

## Task Commits

1. **Task 1 (tracer): route decisions, the trader flags and the D-15 boundary** - `1bc4525e` (feat)
2. **Task 2: trader combat, help, the D-16 same-tick cases and comms windows** - `a605332a` (feat)
3. **Task 3: escort scenarios and the shared player role** - `30c5a0da` (feat)

## Verification

- `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tools/ai-harness/ai-record.test.ts tests/oracles/ai`: 2 files, 222 passed, 0 skipped (every fixture reruns byte for byte).
- With the tree, `tools/ai-harness`, `tests/oracles/ai` and the two guards: 7 files, 270 passed.
- Without `OOLITE_SRC`: the same two files gave 127 passed and 33 skipped at Task 2's state (the rerun and pin cases are skipped, never passed).
- `docker compose run --rm typecheck` and `docker compose run --rm lint`: exit 0.
- The tracer gate was rerun after Task 1, before Task 2 started; it passed.
- Full suite on the remote (`wegolite-remote-run.sh run --rm test`, snapshot 30c5a0da, which is this worktree's HEAD): exit 0 in 358 s. 369 files passed and 1 was skipped; 12148 tests passed and 62 were skipped. The remote has no Oolite tree, so the rerun cases are skipped there.
- No `src/` change, so the frozen 20-seed acceptance run (QUAL-12) is not due.

### Stub answers reviewed against the cited C (T-23-15)

Each engine model in `ai-host.ts` cites its source at the function; the order of the tests in `exitSystem` (motor, already leaving, destinations within `0.1 * fuel` clamped to 7 ly, blocker, destination) and in `acceptAsEscort` / `canAcceptEscort` follows the C line by line. The answers the stub does not derive are facts: `engine.threatAssessment` (`OOJSShip.m:3797-3916`) and `engine.dockingInstructions` for the station's queue branches.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Schema additions outside the plan's file list**
- **Found during:** Tasks 1-3
- **Issue:** The scenarios read facts the 23-03 schema did not hold.
- **Fix:** `tests/oracles/ai/schema.ts` gains optional ship facts `orientation`, `collisionRadius` and `mass`, an optional station `mass`, `player.ship`, `roleCategories`, the `intership` injection (a cargo demand written by a pirate's AI), and the engine answers `threatAssessment` and `dockingInstructions`. `engine.exitSystem` and `engine.offerToEscort` are removed: both are now derived. Every field is optional, so the seven 23-03 fixtures still rerun byte for byte.
- **Commits:** 1bc4525e, a605332a, 30c5a0da

**2. [Rule 3 - Blocking] `StubVector3D` (tools/ai-harness/host.ts)**
- **Issue:** The trader and escort paths use `dot`, `cross`, `squaredDistanceTo` and array vectors.
- **Fix:** Added those methods; `add` and `subtract` accept vectors, arrays and entities, as Oolite's `Vector3D` does. The shuttle spike still passes.
- **Commit:** 1bc4525e

**3. [Rule 1 - Bug] The 23-03 fixture-list test compared differently sorted lists**
- **Issue:** `every scenario has a committed fixture` compared a directory walk with a string sort; `losing-flees.json` sorts after `losing-flees-witchspace.json` by file name but before it by id.
- **Fix:** Both lists are sorted the same way.
- **Commit:** a605332a

**4. [Interpretation] `core/player-threat` calls `shipInRoleCategory(player.ship, ...)`**
- The plan's truth says `shipInRoleCategory(player, ...)`. The global `player` has no `isPlayer`, so that call would take the NPC branch and never run `playerRoleAssessment`. The truth's cited lines (`:1316-1322`, role `player-unknown`, term gone) need the player's ship, so the scenario passes `player.ship`.

**5. [Design] Scenario-driven wakes and engine facts**
- `mother-killed`, `mother-retired`, `escort-dock` and the same-tick and member-self help cases use injected `reconsiderNow`/`reconsiderIn` so the recorded ships think at the tick the case needs. The ships first think calm, which installs their handlers. Each such injection is in the fixture.
- `escort-dock` gives the station's `APPROACH_COORDINATES` (stage 2) answer as an engine fact, because the docking queue is not modelled.

**Total deviations:** 3 auto-fixed (2 blocking, 1 bug), 2 recorded design choices. **Impact:** the schema grows by optional fields only; no 23-03 fixture moved.

## Known Stubs

None that feed the game. The recorder's refusals stay in `inventory.missing`. Unmodelled paths the scenarios avoid: ship movement (an escort never reaches a wormhole, so it is never sucked in), the docking queue (only through the engine fact), `getSafeCourseToDestination`, narrowcast comms, `messageTime` with the player in range, and a mother with a legal status in `offerToEscort`.

## Threat Flags

None. The recorder still reads only the seven pinned files after their digests are checked.

## Open questions

- Fixture size: the 36 new fixtures total about 1 MB of compact JSON, up to 63 KB each (`group/help-member-self`). This adds to 23-03's codec question for plan 23-08.
- `escort/wormhole-suggested` records Oolite suggesting the wormhole twice to each escort (wormholeEscorts from `enterWormhole`, then wormholeGroup from `notifyGroupOfWormhole`, because the leader's group is its escort group). The replay (23-23) must reproduce both.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md
- vitest (on demand, Task 3)

## Self-Check: PASSED
