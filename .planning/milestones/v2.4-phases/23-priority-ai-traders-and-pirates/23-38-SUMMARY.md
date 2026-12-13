---
phase: 23-priority-ai-traders-and-pirates
plan: 38
subsystem: sim-world-view
tags: [priority-ai, threat-assessment, world-view, replay-harness, oolite-fidelity, tripwire]

requires:
  - phase: 23-37
    provides: "AiShipKind.missileCapacity, .turretCount, .weaponFacings, .weapons (the hull facts of the assessment)"
  - phase: 23-34
    provides: "NpcStepFacts plumbing, npcStepFactsFor, WorldView.playerScore and isFleeing, the vi.mock recorder pattern"
  - phase: 23-08
    provides: "the replay harness fakeView"
provides:
  - "src/sim/world/threat.ts: shipThreatAssessment, WEAPON_THREAT_ASSESSMENT, ThreatHull, ThreatPilot (OOJSShip.m:3797-3924 ported statement by statement)"
  - "ShipView.maxSpeed; WorldView.threatAssessment(id, full); WorldView.roleInCategory(role, category)"
  - "NpcStepFacts.playerThreat (PlayerThreatFacts); npcStepFactsFor(options, combat, alert?, config?)"
  - "the replay fakeView answers threatAssessment, maxSpeed, roleInCategory and shipInRoleCategory from the facts, and skips unpowered bodies in scanner(self, true)"
  - "the todo .planning/todos/pending/2026-12-02-station-threat-assessment.md (resolves_phase 25) and its pin test"
affects: [23-12, 23-25, 23.1, 25]

actuals:
  tokens: 17400 # chars/4 over the realized diff (69752 chars, SUMMARY excluded)
  tasks: 3
  commits: 6
plan_head_before: 45aea6a8a9a22357c4058cc96a6103d3865836de
plan_head_after: b61a71497a6c63f0102f4b441605a402b87695a2

tech-stack:
  added: []
  patterns:
    - "An Oolite engine figure the AI reads is a pure function over a plain hull record (ThreatHull); the view builds the record from the entity, the kind facts and the step facts on every read and stores nothing (D-24)"
    - "GLfloat expressions of the C are ported with Math.fround per operation; the double sum stays a double"

key-files:
  created:
    - src/sim/world/threat.ts
    - tests/sim/world/threat.test.ts
    - .planning/todos/pending/2026-12-02-station-threat-assessment.md
  modified:
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/npc/stats.ts
    - src/sim/sim.ts
    - tests/sim/world/view.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/fake-view.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/npc/oracle-runner.ts

key-decisions:
  - "ThreatHull.weapons holds the type each facing carries (override, else compiled) and shipThreatAssessment applies the weapon_facings gate itself (weaponTypeIDForFacing:strict:NO), so the formula cases exercise the gate"
  - "An Entity.weaponTypes override outside the mount vocabulary holds no weapon, as resolveNpcWeapon in the fire path reads it"
  - "The player's ThreatPilot carries playerScore; an NPC's carries its accuracy, ACCURACY_UNRESOLVED passed as 0"

patterns-established:
  - "A player fact the world cannot hold travels in NpcStepFacts only when its inputs (combat state, flight config) are all present, so the view's empty answer covers a step without them"

requirements-completed: [AI-02, AI-03]

coverage:
  - id: D1
    description: "shipThreatAssessment equals Oolite's ShipThreatAssessment for the adder, anaconda (fleeing too), shuttle, asp, cobra3-trader with and without an aft beam, side lasers and a Thargoid mothership, written by hand from the C and the vendored shipdata; the weapon table is pinned to the compiled equipment"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/threat.test.ts#shipThreatAssessment"
        status: pass
      - kind: unit
        ref: "tests/sim/world/threat.test.ts#WEAPON_THREAT_ASSESSMENT"
        status: pass
    human_judgment: false
  - id: D2
    description: "A think inside a real stepWorld reads a cobra3-trader's full and quick assessment (catalogue kind facts, resolved accuracy -1.7) and its top speed 300"
    requirement: AI-02
    verification:
      - kind: integration
        ref: "tests/sim/world/threat.test.ts#WorldView.threatAssessment of an NPC in a real world step"
        status: pass
    human_judgment: false
  - id: D3
    description: "A think inside a real stepSim reads the player's assessment from the config, COBRA_MAX_ENERGY, the pylons, the fitted lasers, owned ECM and injectors and the score (capped at 6400); 0 without a combat state or the flight config"
    requirement: AI-03
    verification:
      - kind: integration
        ref: "tests/sim/world/threat.test.ts#WorldView.threatAssessment of the player through a real stepSim"
        status: pass
      - kind: unit
        ref: "tests/sim/world/threat.test.ts#npcStepFactsFor and the player's threat facts"
        status: pass
    human_judgment: false
  - id: D4
    description: "roleInCategory answers Ship.roleIsInCategory over the compiled categories and shipInRoleCategory agrees; the main station and buoys answer 0, pinned as a tripwire naming the Phase 25 todo"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/view.test.ts#WorldView.roleInCategory (Ship.roleIsInCategory, plan 23-38)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/view.test.ts#WorldView.threatAssessment of the main station and the buoys (pinned divergence)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The replay fakeView answers the new members from the recorded facts (the recorded call entries 4.1, 3.3 and 2.6), throws for a missing engine answer, and skips the cargo pod in scanner(self, true); the members are total over 200 arbitrary worlds and facts"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/fake-view.test.ts#fakeView.threatAssessment"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/fake-view.test.ts#fakeView over escort/scan-ignores-pod"
        status: pass
      - kind: unit
        ref: "tests/sim/world/view.test.ts#the plan 23-38 members over arbitrary worlds"
        status: pass
    human_judgment: false
  - id: D6
    description: "No world, twin or hash moves: criterion-5 replays locally, the remote full suite and the frozen 20-seed acceptance run"
    verification:
      - kind: other
        ref: "docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test (snapshot b61a7149)"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance (snapshot b61a7149)"
        status: pass
    human_judgment: false

duration: 28min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 38: Oolite's threat assessment, top speed and role-category lookup in WorldView Summary

**The AI can now ask the world for Oolite's `ship.threatAssessment(full)` of any NPC or of the player, ported line by line from `OOJSShip.m:3797-3924` with float32 speed, energy and accuracy terms, for a ship's top speed (`ShipView.maxSpeed`), and for a role string's category (`roleInCategory`). The replay harness answers the same members from the recorded facts and now honours the scanner's unpowered flag.**

## Performance

- **Duration:** 28min
- **Started:** 2026-12-02T06:58:00Z
- **Completed:** 2026-12-02T07:26:00Z
- **Tasks:** 3
- **Files modified:** 13 (two created source and test files, one todo)

## Accomplishments

- `src/sim/world/threat.ts`: `shipThreatAssessment(hull, full)` ports `ShipThreatAssessment` statement by statement, each step citing its C line, with the facing gate of `weaponTypeIDForFacing:strict:NO` and `ShipThreatAssessmentWeapon`. `WEAPON_THREAT_ASSESSMENT` holds `equipment.plist`'s `threat_assessment` (none -1, pulse 0, beam 0.5, mining -0.5, military 1), pinned to the compiled catalogue.
- `WorldView.threatAssessment(id, full)`: for a live dynamic entity, the hull is its flight row's top speed, `maxEnergy`, the plan 23-37 kind facts (Oolite's defaults without a row), the weapon per facing (the `Entity.weaponTypes` override first), its injectors, its accuracy (unresolved reads 0), its fleeing behaviour, `CLASS_THARGOID` and the `thargoid-mothership` role, and never ECM. For the player, `NpcStepFacts.playerThreat` and `playerScore`, facings 15, never fleeing. 0 for every other id, the main station and the buoys included.
- `ShipView.maxSpeed` reads `statsFor(facts.flight, specKey).maxFlightSpeed`. `roleInCategory(role, category)` is `Ship.roleIsInCategory`; `shipInRoleCategory` now shares the rule.
- `NpcStepFacts.playerThreat` (`PlayerThreatFacts`): `npcStepFactsFor` takes the flight config as an optional fourth argument and fills it only with a combat state and the config; `stepSim` passes its config. The existing two- and three-argument calls build what they built before.
- The replay `fakeView`: `threatAssessment` from `engine.threatAssessment` (the player's through `facts.player.ship`; a ship or station without a recorded answer throws, naming the fixture and the id), `maxSpeed` from the facts, `roleInCategory` and `shipInRoleCategory` from `facts.roleCategories`, and `scanner(self, true)` skips `CLASS_CARGO` and `CLASS_ROCK` before the range filter and the cap. The three other hand-built fakes answer 0 and false and carry `maxSpeed: 0`.
- The todo `2026-12-02-station-threat-assessment.md` (`resolves_phase: 25`) and its pin test.

## Task Commits

1. **Task 1: an NPC's threat assessment read by a think in a real world (tracer)**: `c8e1b4aa` (feat). Tracer gate: the `<verify>` was re-run end to end and passed before expansion.
2. **Task 2: the player's threat through a real stepSim, the role lookup, the station pin and its todo**: TDD
   - RED `d718d273` (test)
   - GREEN `2a77701a` (feat)
3. **Task 3: the replay harness answers the new members; totality; criterion 5 and the frozen run**: TDD
   - RED `2e7a497b` (test)
   - GREEN `f83a0b95` (feat)
   - `b61a7149` (style): Prettier formatting of `src/sim/sim.ts` and `tests/sim/world/threat.test.ts` from the earlier tasks, found by the lint run.

## TDD evidence

- Task 2 RED: target `tests/sim/world/threat.test.ts > WorldView.threatAssessment of the player through a real stepSim > should cap the score term at a tally of 6400`; `gsd-tools check tdd-red-evidence` answered `RED_EVIDENCE_OK` (`target_test_failed`). Semantic assessment: the target ran and failed on its planned assertion (`expected +0 to be 4.909181288216999`), because `npcStepFactsFor` built no `playerThreat` yet; four sibling player cases failed the same way. The role and station cases passed at RED by design: the role lookup was implemented in Task 1 as the plan places it, and the station case is a pin of the existing 0.
- Task 3 RED: target `tests/sim/ai/priority/fake-view.test.ts > fakeView over escort/scan-ignores-pod > should leave the cargo pod out of the scanner when unpowered bodies are ignored`; `RED_EVIDENCE_OK`. It failed on `expected [ 2, 3 ] to not include 2`; the role-category case failed too (`shipInRoleCategory` answered false). The threat cases of the fake and the totality property passed at RED, because Task 1 added those members.
- The TAP adapter refuses Vitest's TAP for a multi-line `toEqual` diff (as plan 23-04 found), so each RED was captured on one target with a one-line assertion message.

## Mutation checks

Each was applied to `src/sim/world/threat.ts`, run against `tests/sim/world/threat.test.ts`, and reverted:

| Mutation | Failing tests |
|----------|---------------|
| Facing gate dropped | 1 (the aft beam override on the adder) |
| Speed term computed in double | 6 (every formula case with a speed other than 300) |
| Aft and port factors swapped | 4 (anaconda, fleeing anaconda, cobra3-trader aft beam, side lasers) |
| Score cap of 6400 dropped | 1 (the tally of 10000) |
| Quick branch keeps the score term | 2 (the player's quick answers) |

## Files Created/Modified

- `src/sim/world/threat.ts`: the port, the weapon table, `ThreatHull` and `ThreatPilot`.
- `src/sim/world/view.ts`: `ShipView.maxSpeed`, `WorldView.roleInCategory` and `WorldView.threatAssessment`, each with its Oolite source, other-id answer and divergences.
- `src/sim/world/view-impl.ts`: the hull builders, `roleInCategoryOf`, `isFleeingEntity` (shared with `isFleeing`), the new members.
- `src/sim/npc/stats.ts`: `PlayerThreatFacts` and `NpcStepFacts.playerThreat`.
- `src/sim/sim.ts`: `npcStepFactsFor`'s fourth argument and `playerThreatFacts`; `stepSim` passes its config.
- `tests/sim/world/threat.test.ts`: the formula cases, the table pin, the NPC world case and the player cases behind a `vi.mock` recorder.
- `tests/sim/world/view.test.ts`: the member records, the default `maxSpeed` 160 in the `ship()` case, the role and station cases, the 200-case totality property.
- `tests/sim/ai/priority/replay.ts`, `tests/sim/ai/priority/fake-view.test.ts`: the fake's answers and their tests.
- `tests/sim/ai/test-pilot.test.ts`, `tests/sim/ai/flight-script.test.ts`, `tests/sim/npc/oracle-runner.ts`: the new members only (three lines each, four in the runner); the recording `ShipControl` literals plan 23-15 edits are untouched.
- `.planning/todos/pending/2026-12-02-station-threat-assessment.md`: new.

## Decisions Made

- The facing gate lives in `shipThreatAssessment`, which ports `weaponTypeIDForFacing:strict:NO`, rather than in the view's hull builder. The plan's wording has the hull hold "none for a clear bit"; with the gate in the pure function the formula cases exercise it (mutation 1), and the hull holds the type each facing carries.
- An override outside the mount vocabulary holds no weapon, as the fire path's `resolveNpcWeapon` reads it.
- The fakes other than the replay `fakeView` carry `maxSpeed: 0`, their documented empty value, like their `energy` and `maxEnergy`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The weapon-table pin reads the generated JSON directly**
- **Found during:** Task 1
- **Issue:** `src/content/equipment.ts` keeps `weapon_info` inside the untyped `conditions` record, so the catalogue loader gives no typed `threat_assessment`, and some weapon entries author no `threat_assessment` at all.
- **Fix:** the test parses `src/content/generated/equipment.json` with a small zod schema (an optional `threat_assessment`), the file the plan names.
- **Files modified:** `tests/sim/world/threat.test.ts`
- **Committed in:** `c8e1b4aa`

**2. [Rule 1 - Formatting] Prettier fixes in files of the earlier tasks**
- **Found during:** Task 3 (lint)
- **Fix:** `prettier --write` in the lint container; a separate `style` commit `b61a7149`.

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 formatting). **Impact on plan:** none on behaviour; the facing-gate placement above is a design choice inside the plan's contract.

## For plan 23-25 (FIDELITY rows)

- **ECM never counts for an NPC.** `ShipThreatAssessment` adds 0.5 for `hasECM` (`OOJSShip.m:3876-3878`, `ShipEntity.m:3548-3551`); no Wegolite NPC carries ECM (FIDELITY E-194, owner decision D16). Owner: Phase 23.1 or later, with the missiles and ECM todo `2026-11-25-missiles-and-ecm.md`.
- **An unresolved accuracy adds 0.** Oolite draws the accuracy at setup (`ShipEntity.m:665-672`) and the full assessment adds `accuracy / 5` (`OOJSShip.m:3847-3849`); Wegolite draws it lazily on the first behaviour entry (Phase 14), so before that the term is 0, the mean of the draw for a non-police ship. Owner: Phase 14's lazy-draw decision; police keep `ai: null` until Phase 25.
- **The main station and the buoys answer 0.** Oolite assesses them from their shipdata (a Coriolis full assessment is about 24.6 plus its drawn accuracy over 5; `oolite-priorityai.js:6828-6838`). Owner: Phase 25 (station AI), todo `2026-12-02-station-threat-assessment.md`, pinned by `tests/sim/world/view.test.ts` "should answer 0, full and quick, for the main station and both buoys".
- **A Thargoid's mothership role is read from its one resolved role.** Oolite's `hasRole:@"thargoid-mothership"` (`OOJSShip.m:3887`) tests the ship's whole role set; Wegolite keeps one role per entity. No catalogue ship is a Thargoid in v2.4.
- **The player is never fleeing** (`OOJSShip.m:3904-3906`, `PlayerEntity.m:3075-3100`): the 23.1 row already listed (todo `2026-12-01-player-fleeing-status-for-the-ai.md`).

## Verification

- Local: `docker compose run --rm test npx vitest run tests/sim/world/threat.test.ts tests/sim/world/view.test.ts tests/sim/world/view-alert.test.ts tests/sim/world/view-scanner.test.ts` (158 passed); `tests/sim/ai/priority tests/sim/world/view.test.ts tests/guards/ai-zone.test.ts` (9 files, 309 passed); criterion 5, `tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts` (8 files, 555 passed: no world, twin or hash moved); `lint` clean; `typecheck` clean.
- Remote full suite: snapshot `b61a7149` (equal to HEAD), 386 files passed and 1 skipped, 12730 tests passed and 83 skipped, exit 0 in 367 s.
- Remote frozen 20-seed acceptance (QUAL-12, `src/sim/world/**` changed): snapshot `b61a7149`, 21 of 21 passed, exit 0 in 91 s.

## Issues Encountered

- The worktree guard refused some compound shell commands; they were split, and the scratch files live under `/tmp/claude-scratch-23-38/` and the session scratchpad.

## Known Stubs

None. `NpcStepFacts.system` still has no production caller (plan 23-24 fills it); until then the kind facts are absent and an NPC's hull uses Oolite's defaults (no missiles, no turrets, facings 15, no weapons), as documented.

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`; on demand through the Skill tool: `vitest`, `javascript-testing-expert`.

## Next Phase Readiness

Plan 23-12 can read `threatAssessment`, `ship(id).maxSpeed` (for `cruiseSpeed` and `isEscaping`) and `roleInCategory` (the player branch of `shipInRoleCategory`). Plan 23-25 has the divergence list above.

## Self-Check: PASSED

- Files present: `src/sim/world/threat.ts`, `tests/sim/world/threat.test.ts`, `.planning/todos/pending/2026-12-02-station-threat-assessment.md`.
- Commits on this branch: `c8e1b4aa`, `d718d273`, `2a77701a`, `2e7a497b`, `f83a0b95`, `b61a7149`.
- Acceptance criteria re-run: `threat.ts` present; `threatAssessment(`, `maxSpeed` and `roleInCategory(` in non-comment lines of `view.ts`; `playerThreat` in non-comment lines of `sim.ts`; `threatAssessment`, `ignoreUnpowered` and `roleInCategory` in `replay.ts`; `threatAssessment` in `fake-view.test.ts`; the property runs 200 cases.
