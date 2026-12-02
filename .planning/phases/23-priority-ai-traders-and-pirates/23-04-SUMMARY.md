---
phase: 23-priority-ai-traders-and-pirates
plan: 04
subsystem: sim-world-view
tags: [worldview, scanner, priority-ai, oolite-fidelity, fast-check]

requires:
  - phase: 22-initial-population
    provides: "Neighbourhood (systemsInRange, distanceTo), Entity fuel/home/destination/injector/cargo/role"
  - phase: 21-roster-state-shape-and-seams
    provides: "WorldView roster reads, World.groups"
provides:
  - "WorldView.scanner(self, ignoreUnpowered): Oolite's checkScanner / checkScannerIgnoringUnpowered"
  - "WorldView.playerIdentTarget(), fed by NpcStepFacts.playerIdentTarget from combat.identTarget"
  - "WorldView systemInfo, systemsInRange, distanceToSystem, routeTo, stationAllegiance, equipment, fuel, cargoSpace, systems, shipInRoleCategory, safeCourse, courseHazard"
  - "AiSystemFacts, AiShipKind, AiRoleCategory, aiShipKindsFrom (src/sim/npc/stats.ts)"
  - "NpcStepFacts.system and .playerIdentTarget; StepOptions.aiSystem; npcStepFactsFor (src/sim/sim.ts)"
  - "SHARED_PARAM_KEYS / SharedParamKey (D-23) and AI_EQUIPMENT_KEYS / AiEquipmentKey in src/sim/world/ids.ts"
  - "routeFromSystem (Universe.m routeFromSystem port) in src/sim/world/neighbourhood.ts"
  - "MAX_SCAN_NUMBER = 32 in src/sim/world/view-impl.ts"
affects: [23-06, 23-08, 23-12, 23-14, 23-15, 23-16, 23-20, 23-21, 23-24, 23-25, 23-34, 23-35]

actuals:
  tokens: 20200
  tasks: 3
  commits: 5
plan_head_before: 1c04fdc8c116079c568b71b979e1153609f7edbe
plan_head_after: 0e6569b1

tech-stack:
  added: []
  patterns:
    - "Fact members of the view read NpcStepFacts passed as a trailing createWorldView parameter; absent facts give the documented empty answer"
    - "Scanner z order memoised per view at the first call, liveness and positions read at call time"

key-files:
  created:
    - tests/sim/world/view-scanner.test.ts
    - tests/sim/world/view-facts.property.test.ts
    - tests/helpers/ai-facts.ts
  modified:
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/ids.ts
    - src/sim/world/neighbourhood.ts
    - src/sim/world/step.ts
    - src/sim/npc/stats.ts
    - src/sim/sim.ts
    - src/sim/combat/step.ts
    - src/sim/flight/step.ts
    - tests/sim/world/view.test.ts
    - tests/guards/dead-mode-gates.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/npc/oracle-runner.ts

key-decisions:
  - "The unpowered scanner skips by scan class (CLASS_CARGO, CLASS_ROCK) as the C does; a wreck is CLASS_NO_DRAW in Oolite and Wegolite, so it is still scanned (the plan's 'pods and wrecks' wording corrected to the C)"
  - "Buoys that are not destroyed are scanner bodies: Oolite's buoys are ShipEntity (isShip), so they occupy scan slots"
  - "AiSystemFacts carries the galaxy chart (routes need every system's neighbours) and per-kind ship facts (max_cargo, has_scoop), since the sim holds no NPC record table"
  - "safeCourse and courseHazard take desiredRange explicitly beside the destination, because the AI sets both in the same think before the checks"

patterns-established:
  - "npcStepFactsFor(options, combat) is the one builder of the tick's NpcStepFacts; resolveShots, drainAiEventsNow and the fire gate view receive the same facts as the thinks"

requirements-completed: [AI-02, AI-03]

coverage:
  - id: D1
    description: "WorldView.scanner reproduces Oolite's checkScanner walk (down then up, z window stop, strict range, 32 cap, id ties) and the unpowered variant, never returning a dead or retired id"
    requirement: AI-02
    verification:
      - kind: test
        ref: "tests/sim/world/view-scanner.test.ts#WorldView.scanner"
        status: pass
    human_judgment: false
  - id: D2
    description: "The player's ident lock reaches a think's and an event handler's view through NpcStepFacts built by npcStepFactsFor"
    requirement: AI-03
    verification:
      - kind: test
        ref: "tests/sim/world/view-scanner.test.ts#the ident lock through the world step"
        status: pass
    human_judgment: false
  - id: D3
    description: "System, route, equipment, fuel, cargo, role-category, allegiance and course-check view members, total and copy-returning"
    requirement: AI-03
    verification:
      - kind: test
        ref: "tests/sim/world/view.test.ts#the system facts, the ship facts, the course checks"
        status: pass
      - kind: test
        ref: "tests/sim/world/view-facts.property.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "D-23 key set SHARED_PARAM_KEYS declared once in ids.ts"
    verification:
      - kind: test
        ref: "tests/sim/world/view.test.ts#SHARED_PARAM_KEYS (D-23)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Criterion 5: Phase 14 and 17 worlds replay byte-identically; the new facts are inert without the facts"
    verification:
      - kind: test
        ref: "tests/oracles/npc, tests/app/session/tick-parity.test.ts, tests/sim/world/flight-hash-pins.test.ts"
        status: pass
      - kind: test
        ref: "tests/sim/world/view-facts.property.test.ts#documented empty value"
        status: pass
    human_judgment: false

duration: 95min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 04: WorldView scanner and AI world facts Summary

**Oolite's `checkScanner` walk (z list down then up, 32 cap, unpowered skip, read-time liveness) and the system, route, equipment, cargo, allegiance and safe-course facts as narrow `WorldView` members, with the player's ident lock carried through `NpcStepFacts` from `stepSim`.**

## Performance

- **Duration:** about 95 min
- **Started:** 2026-12-02T00:50Z
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files modified:** 17 (3 created), 5 commits

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work here)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Accomplishments

- `WorldView.scanner(self, ignoreUnpowered)`: the C's walk over the `compareZOrder` list, from self downwards (`z_previous`) then upwards, each direction ending at the first ship-like body outside `z +/- SCANNER_MAX_RANGE`, a body reported when strictly closer than 25600 m, the whole walk capped at `MAX_SCAN_NUMBER = 32`; the unpowered variant skips `CLASS_CARGO`/`CLASS_ROCK` before the window test and the count. Ship-like bodies: live dynamic entities, the main station, live buoys, the player unless docked or dead. The z order is memoised per view at the first call; liveness and positions are read at call time.
- The ident lock: `NpcStepFacts.playerIdentTarget` filled by the exported `npcStepFactsFor(options, combat)` in `src/sim/sim.ts` from `combat.identTarget`, passed to every `createWorldView` (update/think view, immediate drain, fire gate); `WorldView.playerIdentTarget()`.
- `AiSystemFacts` (system id, galaxy, government, economy, neighbourhood, chart, goods, market, role categories, ship kinds), `StepOptions.aiSystem` (filled by plan 23-24), `NpcStepFacts.system`.
- Fact members: `systemInfo`, `systemsInRange`, `distanceToSystem`, `routeTo` (port of `routeFromSystem`, jump-optimised), `stationAllegiance`, `equipment` (`EQ_FUEL_INJECTION`, `EQ_FUEL_SCOOPS`, `EQ_CARGO_SCOOPS`; false for pod, ECM, missile), `fuel` (tenths), `cargoSpace`, `systems`, `shipInRoleCategory`, `safeCourse` (heuristic three), `courseHazard`.
- D-23: `SHARED_PARAM_KEYS = ["cd", "prole", "crp"]` (frozen) and `SharedParamKey` in `src/sim/world/ids.ts`, documented with the Oolite fields each key packs and the consumers 23-34 and 23-06.

## Task Commits

1. **Task 1: scanner walk and ident-lock facts (tracer)** - `d0c66f0b` (feat)
2. **Task 2: system, route, equipment, cargo and course facts; D-23 key set** - `5d9f3dd2` (test, RED), `7602edb3` (feat, GREEN)
3. **Task 3: criterion 5 and the frozen run** - `e558e2a8` (test)
4. **Remote-suite fix: generated-file names out of the sim's doc comments** - `0e6569b1` (fix)

## TDD Gate Compliance (Task 2)

- **RED** (`5d9f3dd2`): the fact tests and the totality property, with the members declared and answering their empty values. Run: `docker compose run --rm -T test npx vitest run tests/sim/world/view.test.ts tests/sim/world/view-facts.property.test.ts --reporter=junit`, exit 1, 14 of 66 failed. Target `tests/sim/world/view.test.ts#the system facts (Phase 23, plan 23-04) > should route by the fewest jumps, from here to the destination` failed with `AssertionError: expected [] to deeply equal [0, 1, 2]`. `gsd-tools check tdd-red-evidence` returned `RED_EVIDENCE_OK` (`target_test_failed`, JUnit adapter). The first attempt with `--reporter=tap-flat` was refused (`invalid_record`: Vitest's TAP puts multi-line YAML strings at column 0), so the run was repeated with the JUnit reporter. Semantic assessment: the target ran and failed on its planned assertion; no import, syntax or fixture fault (the members existed as empty stubs).
- **GREEN** (`7602edb3`): the 174 tests of the four view files pass.
- **REFACTOR**: none.

## Mutations recorded (Task 1 acceptance)

- Read-time liveness filter removed (bodies memoised with the z list and read back): "killed after the view built its z list", "retired after", and the property fail. Restored.
- Window stop `break` turned into `continue`: "should end a direction at the first ship outside the z window" fails. Restored.
- Unpowered skip moved after the window test: not caught at first; added "should skip an unpowered body before the window test when ignoring unpowered bodies", which then failed on the mutant. Restored.

## Verification

- Local (Docker): `typecheck` exit 0; `eslint` and `prettier --check` on every touched file clean; targeted Vitest: view, view-scanner, view-facts property, neighbourhood, guards (`tests/guards`, including `ai-zone` and `dead-mode-gates`), and criterion 5 (`tests/oracles/npc`, `tests/app/session/tick-parity.test.ts`, `tests/sim/world/flight-hash-pins.test.ts`, `tests/sim/ai`): all pass.
- Remote full suite (`~/.claude/scripts/wegolite-remote-run.sh run --rm test`): first run at snapshot `e558e2a8` failed 2 tests (`tests/content/ai-map.test.ts` and `tests/content/ships-npc.test.ts`, text scans that found the generated file names in two new doc comments of `src/sim/npc/stats.ts`; fixed in `0e6569b1`). Rerun at snapshot `0e6569b1` (this worktree's HEAD): `Test Files 363 passed | 1 skipped (364)`, `Tests 11614 passed | 16 skipped (11630)`, `exit=0 elapsed=360s snapshot=0e6569b1`.
- Remote frozen 20-seed acceptance (`run --rm test npm run test:acceptance`, QUAL-12): **21 of 21 passed**, `exit=0 elapsed=89s snapshot=e558e2a8` (the only later commit, `0e6569b1`, changes two doc comments).

## Decisions Made

See `key-decisions`. None of them needs a new locked decision: each follows the C the plan cites.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Fidelity] The unpowered scan keeps wrecks**
- **Found during:** Task 1
- **Issue:** The plan says the unpowered variant skips "pods and wrecks" and its acceptance line expects the wreck skipped. `checkScannerIgnoringUnpowered` (`ShipEntity.m:8486-8526`) skips by scan class only (`CLASS_ROCK`, `CLASS_CARGO`); Oolite's wreckage is `CLASS_NO_DRAW` (`shipdata.plist`, `oolite_template_wreckage-component`), as is Wegolite's (`src/sim/world/debris.ts:556`).
- **Fix:** skip by scan class; the test asserts the pod skipped and the wreck scanned.
- **Files modified:** src/sim/world/view-impl.ts, tests/sim/world/view-scanner.test.ts
- **Committed in:** d0c66f0b

**2. [Rule 1 - Fidelity] Buoys are scanner bodies**
- **Found during:** Task 1
- **Issue:** The plan's list of ship-like bodies omits the buoys; Oolite's buoys are ships (`oolite_template_buoy`, `CLASS_BUOY`), so `checkScanner` reports them and they count towards 32 (they also change `checkScannerWithPredicate`'s offset draw range).
- **Fix:** live (not destroyed) buoys are in the z list.
- **Committed in:** d0c66f0b

**3. [Rule 3 - Blocking] Routes need the whole chart; cargo and scoops need record facts**
- **Found during:** Task 2
- **Issue:** `routeToSystem` relaxes over every system's neighbours, which one system's `Neighbourhood` does not hold; `cargoSpace` and the scoops read `max_cargo`/`has_scoop`, which no sim table carries.
- **Fix:** `AiSystemFacts` gains `chart` (the galaxy's records) and `shipKinds` (`AiShipKind`, with the builder `aiShipKindsFrom`); the market is `goods: Commodity[]` (carrying `price_economic`, `peak_export`, `peak_import`) plus `market: PodMarketEntry[]` (quantities), the shapes `drawPodContents` takes. `routeFromSystem` lives in `src/sim/world/neighbourhood.ts` (not in the plan's file list).
- **Committed in:** d0c66f0b, 7602edb3

**4. [Rule 3 - Blocking] Signatures and plumbing**
- `StepOptions` is declared in `src/sim/flight/step.ts`, so `aiSystem` was added there (the plan said `sim.ts`).
- `safeCourse(self, destination, desiredRange)` and `courseHazard(self, destination, desiredRange)` take the range explicitly (the C reads the ship's own `desiredRange`; the AI sets both in the same think).
- `resolveShots`, `resolveShotHits`, `drainFireQueue` and `drainAiEventsNow` take the tick's facts as a trailing parameter, so the immediate drain and the fire gate read the same facts as the thinks.
- `stepSim` takes its registry only through `AI_REGISTRY`, so the ident test uses the plan's fallback: `npcStepFactsFor` exported and tested, and `stepWorld` plus `drainAiEventsNow` driven with the facts it builds.
- The three hand-built `WorldView` fakes (`tests/sim/ai/test-pilot.test.ts`, `tests/sim/ai/flight-script.test.ts`, `tests/sim/npc/oracle-runner.ts`) gained the new members; `tests/helpers/ai-facts.ts` holds the synthetic chart.
- `EQ_CARGO_SCOOPS` added to the equipment set (the fuel scoops provide it, `equipment.plist`; the reach reads it at `:2096`, `:2490`, `:3633`).

**5. [Rule 3 - Blocking] Flight-mode gate tripwire re-pinned**
- **Found during:** Task 2 (guard run)
- **Issue:** `tests/guards/dead-mode-gates.test.ts` fails on any new file comparing a `FlightMode` literal; the scanner's `player.mode === "docked" || player.mode === "dead"` (Task 1) is one.
- **Fix:** reviewed for every mode ("launching" and "inFlight" scanned, "docked" and "dead" not, as `isValidTarget` refuses them) and pinned `src/sim/world/view-impl.ts: 0`.
- **Committed in:** 7602edb3

**6. [Rule 1 - Bug] Generated-file names in doc comments tripped two content guards**
- **Found during:** Task 3 (remote full suite)
- **Issue:** `tests/content/ai-map.test.ts` and `tests/content/ships-npc.test.ts` scan every source file's text for the role-category table and NPC catalogue file names; the new `AiRoleCategory` and `AiShipKind` docs named them.
- **Fix:** the docs describe the tables without the file names.
- **Files modified:** src/sim/npc/stats.ts
- **Committed in:** 0e6569b1

**Total deviations:** 6 groups (2 fidelity corrections, 1 bug, 3 blocking).
**Impact on plan:** every member the plan names exists with Oolite's semantics; the fidelity corrections follow the C the plan cites.

## For plan 23-25 (FIDELITY rows and manifest)

- `safeCourse`/`courseHazard` test only the planet, the sun and the main station (as the plan specifies); Oolite tests every `canCollide` entity of `sortedEntities` (ships, pods, buoys too).
- `getSafeVectorFromEntity`'s `Ranrot()` jitter when the course runs exactly through a centre (`dist2 == 0.0`) is dropped: a view draws from no stream. Measure-zero for any body that is not the destination itself.
- `stationAllegiance`: the authored-`allegiance` and turret-subentity branches never answer (no Wegolite body carries either), and the script's per-station cache is not kept (unobservable for the stations of the reach).
- The scanner's z order is the order at the view's first `scanner` call; Oolite's list is kept sorted as bodies move. Within a think phase nothing moves.

## Issues Encountered

- The GSD TAP adapter refused Vitest's TAP output (multi-line YAML values at column 0); the JUnit reporter worked.

## Known Stubs

None. `StepOptions.aiSystem` has no production caller yet by design: plan 23-24 fills it; until then every fact member answers its documented empty value (pinned by the Task 3 property).

## Next Phase Readiness

Plans 23-08 (replay fake view), 23-12, 23-14, 23-16, 23-21, 23-24 and 23-34 can build on these members; 23-34 adds `sharedParam` over `SHARED_PARAM_KEYS`, 23-06 the per-field writes.

## Self-Check: PASSED

- Created files present: tests/sim/world/view-scanner.test.ts, tests/sim/world/view-facts.property.test.ts, tests/helpers/ai-facts.ts
- Commits on this branch since 1c04fdc8: d0c66f0b, 5d9f3dd2, 7602edb3, e558e2a8, 0e6569b1 (5)
