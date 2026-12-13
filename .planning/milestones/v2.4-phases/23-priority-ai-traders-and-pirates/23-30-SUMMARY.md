---
phase: 23-priority-ai-traders-and-pirates
plan: 30
subsystem: tests (sim scenarios, cadence, measurement), docs
tags: [priority-ai, ai-03, world-09, cbt-20, d-19, a5, scenarios, cadence, snapshot, measurement]

requires:
  - phase: 23-24
    provides: PopulateOptions.ai, createSystemPopulate's AI flag getter, TrafficContent.ai, aiSystemFactsFor through buildStepOptions
  - phase: 23-17
    provides: the docking stand-in (dockingInstructionsFor, the capture in stepDepartures)
  - phase: 23-18
    provides: launchFromStation and the launch end
  - phase: 23-19
    provides: the jump exit (exitSystemFor, the followers' wormhole) and the LAND_ON_PLANET landing
  - phase: 23-20
    provides: behaviourDockWithStation, the escort's mother-retired docking
  - phase: 23-27
    provides: canBurn and the injector burn (CBT-20)
  - phase: 23-28
    provides: the corridor side effects live while NPCs dock and launch
provides:
  - tests/helpers/ai-world.ts, the Node twin of a ?test=1&ai=1 session (any galaxy-0 system), the parking manoeuvre, the test attacker on a ship and the scenario run log
  - the AI-03 and WORLD-09 scenario proofs on a populated world (trader, escort, departures)
  - the cross-cadence (30/60/144 Hz) and mid-fight snapshot round-trip proof of an AI-on populated world
  - vitest.measure.config.ts and tests/measure/ai-cost.measure.ts, outside every gate
  - the "Phase 23 early AI cost (A5)" section of docs/PERFORMANCE.md
affects: [23-26, 23.1]

actuals:
  tokens: 17200
  tasks: 3
  commits: 4
plan_head_before: 59da08f180673d438f93c26707574551b9c94e29
plan_head_after: 2fffce5d0a882cff30d23cbe7ee8bc2976bba7f9

tech-stack:
  added: []
  patterns:
    - "A scenario on a populated world runs the session's own populate and step options in a Node twin; the test picks its ships by role and relation, never by id, and judges the run by what the ships do, with no hash pinned"
    - "A measurement times parts of the step through vi.mock wrappers of the module exports, in a *.measure.ts file under a standalone config, so no gate runs it and src/ holds no timing code"

key-files:
  created:
    - tests/helpers/ai-world.ts
    - tests/sim/ai/scenarios/trader.scenario.test.ts
    - tests/sim/ai/scenarios/escort.scenario.test.ts
    - tests/sim/ai/scenarios/departures.scenario.test.ts
    - tests/sim/world/ai-cadence.test.ts
    - vitest.measure.config.ts
    - tests/measure/ai-cost.measure.ts
  modified:
    - docs/PERFORMANCE.md

key-decisions:
  - "The scenarios run the session's populate and step options through one Node twin (tests/helpers/ai-world.ts) instead of a scenario-local world: the same createSystemPopulate with the AI flag, buildStepOptions with the AI content, and stepSim, as the tick replay mirrors the session"
  - "The cost reading times the busiest populated world scanned (g0-s166 epoch 2: 134 ships, 81 priority AIs), not a synthetic 100: no natural Phase 23 population reaches 100 traders and escorts"
  - "No hash literal anywhere: the cadences are compared with each other and the restored world with the live one (D-19)"

requirements-completed: []

coverage:
  - id: D1
    description: "A trader on a populated world flies its route to the main station and docks under its own AI, with no shipDestroyed, no new debris and no credit (D-01, WORLD-09)"
    requirement: AI-03
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/trader.scenario.test.ts#should fly its route to the main station and dock, leaving without a kill, debris or credit"
        status: pass
    human_judgment: false
  - id: D2
    description: "A trader whose cargo is not profitable here jumps out where its AI decides, paying fuel, and its fuel-less escorts follow through its wormhole (D-02)"
    requirement: WORLD-09
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/trader.scenario.test.ts#should jump out where its AI decides when its cargo is not profitable here, its escorts following through its wormhole"
        status: pass
    human_judgment: false
  - id: D3
    description: "A losing trader flees on its injectors above maxFlightSpeed while its fuel falls, at top speed once spent, and sends one distress call naming its attacker"
    requirement: CBT-20
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/trader.scenario.test.ts#should flee an attacker on its injectors, burning its fuel, and call for help naming the attacker"
        status: pass
    human_judgment: false
  - id: D4
    description: "Escorts keep formation on their mother before a fight, target her attacker and attack it after, and dock themselves after she docked"
    requirement: AI-03
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/escort.scenario.test.ts#a trader's escorts on a populated world with the AI on (AI-03)"
        status: pass
    human_judgment: false
  - id: D5
    description: "A launched trader flies clear of the station unharmed and leaves by its jump (D-04); a ship near the planet lands (D-03); no exit kills, drops debris or credits"
    requirement: WORLD-09
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/departures.scenario.test.ts#the WORLD-09 exits on a populated world with the AI on (D-03, D-04)"
        status: pass
    human_judgment: false
  - id: D6
    description: "An AI-on populated world with a fight hashes and logs alike at 30, 60 and 144 Hz and round-trips a mid-fight snapshot to the same hash, flying on identically"
    requirement: AI-02
    verification:
      - kind: integration
        ref: "tests/sim/world/ai-cadence.test.ts"
        status: pass
    human_judgment: false
  - id: D7
    description: "The early per-tick cost reading (D-19, A5), recorded in this SUMMARY and docs/PERFORMANCE.md"
    verification:
      - kind: measurement
        ref: "remote: npx vitest run --config vitest.measure.config.ts, snapshot 9b98cac3"
        status: pass
    human_judgment: false

duration: 40min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 30: AI-03 and WORLD-09 scenarios, cadence and the early AI cost Summary

**On a Node twin of a `?test=1&ai=1` session, traders dock, jump out with their escorts following, flee on their injectors and call for help, escorts hold formation, defend and dock, a launched trader flies clear and a ship lands, all without a kill, debris or credit; the AI-on world is deterministic across 30/60/144 Hz and through a mid-fight snapshot; and 81 priority AIs of 134 ships cost 0.938 ms mean and 1.610 ms p99 per step on the remote.**

## Performance

- **Duration:** about 40 min
- **Started:** 2026-12-02T16:00Z
- **Completed:** 2026-12-02T16:40Z
- **Tasks:** 3
- **Files:** 8 (7 created, 1 modified)

## Accomplishments

- **The Node twin** (`tests/helpers/ai-world.ts`). It builds what a `?test=1&ai=1` session builds, through the shared sources the tick replay uses: the committed content plus `auto-ai-map.json` and `role-categories.json` through `trafficContent`; `createWorldLifecycle` with `createSystemPopulate(..., () => true)`, begun at the `launched` event; and `stepSim` with `buildStepOptions` carrying the dock, the masses, the full hull table, the weapons, the flight table, the debris and the AI content. It serves any galaxy-0 system. It also holds the scenario tools: `parkPlayer` (an idle launched Cobra flies into the nav buoy 10 km out and freezes the world, so the player turns off the axis and comes to rest), `spawnAttacker` (the `?test=1` attacker's flight-script pilot aimed at a ship), `placePlayerNear` (a listener for comms) and `runTwin` (events, removal ticks, last positions and the debris peak).
- **Trader scenarios (AI-03, D-01, D-02, CBT-20).**
  - The nearest trader of Lave epoch 25 docks under its own AI. It is inside the station's radius on its last live tick.
  - The escorted python of epoch 1, with its home set to Lave, jumps out more than 100 station radii from the station and pays fuel. Its two gecko escorts, which carry no fuel, leave after it through its wormhole.
  - The moray smuggler of epoch 2, attacked by a viper, flees above its 300 m/s top speed (up to 2 100 m/s, 7x) while its 2 tenths of fuel last. Once the fuel is spent it flies at top speed again. It sends exactly one `oolite-comms-makeDistressCall` naming the attacker (`#<id>`).
- **Escort scenarios.** Over a minute in which the mother flies more than 5 km, the escorts stay within 1.5 km of her and hold no target. Attacked, every escort targets her attacker and flies an `ATTACK_*` behaviour. In epoch 25 the boa docks first and each escort docks after her, inside the station's radius.
- **Departure scenarios (D-03, D-04).** A `cobra3-trader` launched through `launchFromStation` is clear of the hull 10 s later, at full energy. Its empty hold finds no profit here, so it later leaves by its jump. A held adder given the LAND_ON_PLANET order 400 m above the surface is removed at the surface. Every exit scenario asserts no `shipDestroyed`, no debris above the start, and no change to the player's kills (WORLD-09).
- **Cadence and round trip (AI-02).** Lave epoch 1 runs the parking manoeuvre, then idles, with a viper attacking the escorted trader from a fixed step, through the accumulator at 30, 60 and 144 Hz. It hashes the same at every sampled tick and logs the same event kinds per tick. The scenario is shown not to be vacuous: more than 3 ships are flown and at least one `shipHit` occurs. Twenty seconds into the fight, `snapshotWorld`, JSON and `restoreWorld` give the same hash. Both worlds still hash the same after 10 more seconds. No hash literal is pinned.
- **The cost reading (D-19, A5).** See "Early AI cost" below and `docs/PERFORMANCE.md`.

## Task Commits

1. **Task 1: tracer, a populated trader docks:** `9425cf9d` (test)
2. **Task 2: the other scenarios, cadence and round trip:** `079e57c6` (test)
3. **Task 3: the cost reading:** `9b98cac3` (test: config and measurement), `2fffce5d` (docs: PERFORMANCE.md)

## Early AI cost (D-19, A5)

The remote test machine (13th Gen Intel Core i5-13400F, 16 threads, Node v24.22.2 in the `test` container), snapshot `9b98cac3`, `npx vitest run --config vitest.measure.config.ts`. The world is g0-s166 at epoch 2: 134 ships, 81 priority AIs (traders and escorts) at the start and 79 at the end, peak 134 live entities. It ran 72 000 measured steps, ten simulated minutes, with no fight.

| Part | Mean ms per step | p99 ms per step |
|------|------------------|-----------------|
| Whole `stepSim` | 0.938 | 1.610 |
| Think (`think` and `onEvent` of every AI module) | 0.005 | 0.122 |
| Steer (`steerShip`) | 0.075 | 0.242 |
| Proximity (`runProximityPass`) | 0.245 | 0.511 |
| Fire drain (`resolveShots`) | 0.102 | 0.233 |
| Rest (the step less the four) | 0.509 | 0.987 |

A local run of the same commit on the development host measured 2.149 ms mean and 3.024 ms p99. The 16.7 ms frame budget is not at risk: two steps per 60 Hz frame leave about 13 ms even at the p99. The all-pairs proximity pass is the largest timed part and grows with the square of the ship count. It is the part to watch when 23.1 raises the counts. The fight cost and the D-05 soak are Phase 23.1's.

## TDD Gate Compliance (Task 2)

Task 2 is `tdd="true"`, but it adds tests only, over behaviour that earlier plans built. Every new test passed on its first run, so a RED run on the test's own assertion was not reachable without breaking production code. A RED record would be `unexpected_green`, so none was submitted to the classifier as RED evidence. Instead each kind of scenario was shown to fail when the behaviour it claims is broken. These were temporary source mutations, each reverted with a per-file `git checkout` and never committed:

- `canBurn` answers false (no injector burn): the flee scenario fails, `expected 300 to be greater than 300`.
- The followers get no wormhole (`setHeldWormhole` skipped in the exit's hand-out): the jump scenario fails, because an escort is never removed.
- The landing removal is skipped (`retireShip(..., "landed")` removed): the landing scenario fails, `expected false to be true`.
- `configurationAcquireDefensiveEscortTarget` returns at once: the defence scenario still passes. The escorts acquire the attacker through another entry of their tree, so the test proves the behaviour, not which entry delivers it.

The docking tracer fails without a removal by construction (it asserts the removal and the position inside the station).

## Verification

- Local targeted: the three scenario files and `ai-cadence.test.ts`, 10 tests, all pass (trader 3 in about 11 s, escort 3 in about 16 s, departures 2 in about 5 s, cadence 2 in about 14 s).
- Local: `lint` exit 0 (the full `eslint . && prettier --check .`, run after the last code change), `typecheck` exit 0, `tests/guards` 39 files and 527 tests pass.
- Acceptance greps: `rg -c 'toBe\("[0-9a-f]{8}"\)' tests/sim/world/ai-cadence.test.ts` prints nothing (exit 1). `rg -c "Phase 23 early AI cost" docs/PERFORMANCE.md` prints 1. `vitest.measure.config.ts` exists.
- Remote measurement: `exit=0 elapsed=74s snapshot=9b98cac3`, numbers above.
- Remote full unit suite (`run --rm test`, snapshot `2fffce5d` = HEAD): `exit=0 elapsed=379s`; 420 files passed, 1 skipped; 13629 tests passed, 83 skipped.
- QUAL-12: this plan changes nothing under `src/`, so the frozen 20-seed acceptance run was not due and was not run.

## Decisions Made

See `key-decisions` in the front matter.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] A shared Node twin outside the plan's file list**
- **Found during:** Task 1.
- **Issue:** Four test files and the measurement need the same AI-on populated session, and `tick-script.ts` builds it without the AI tables, the AI step content or a system other than Lave.
- **Fix:** `tests/helpers/ai-world.ts`, built from the same shared session sources (no second spawn path: the populate is `createSystemPopulate` with the AI flag, as plan 23-24 left it).
- **Commit:** `9425cf9d`.

**2. [Rule 3 - Blocking] The player must be parked**
- **Found during:** Task 1 exploration.
- **Issue:** A launched player left idle flies along the dock axis into the station's nav buoy, 10 km out, after about 54 s. The scrape kills it, and a dead player freezes the world (D-01), so every long scenario stopped stepping.
- **Fix:** `parkPlayer` (and the tick-indexed `parkingIntent` the cadence test scripts) turns the player off the axis and brings it to rest about 4 km from the station. `runTwin` throws if the player dies, so no scenario can pass on a frozen world.

### Scenario choices the plan left open

- **Ships are chosen by role and relation, never by id.** The epochs come from a scan of the AI-on Lave worlds: epoch 25 has an escorted boa 8 km out, epoch 1 an escorted python far out, epoch 2 the only smuggler with injectors.
- **The jump is arranged.** In the epochs scanned, every populated trader is bound for Lave with profitable cargo. The jump scenario therefore sets the escorted trader's home to Lave (Oolite's rule: cargo is never profitable in the home system), its destination to Leesti and its tank to full in the twin's `arrange` hook, before the world's first step. It commands nothing. Where the trader jumps is its AI's choice.
- **The losing trader is a `trader-smuggler`.** It flees preemptively once in combat when it has fuel and injectors (`oolite-traderAI.js:50`), which makes CBT-20 observable within a minute. A plain trader would first have to be worn below a quarter of its energy.
- **The distress call is observed at the player.** Comms reach the player only within scanner range, so the flee scenario puts the resting player 6 km from the smuggler (`placePlayerNear`).
- **The landing ship is given its order.** No Phase 23 tree lands, because `allowPlanetaryLanding` is cut. The scenario spawns an adder whose flight-script pilot never thinks and sets the LAND_ON_PLANET behaviour toward the planet's centre at desired speed 0, as `performLandOnPlanet` leaves it near a surface.
- **"About 100" AIs is 81.** No natural population scanned reaches 100 traders and escorts. Four busy galaxy-0 systems were scanned at epochs 1 to 16 (`g0-s92`, `g0-s166`, `g0-s120`, `g0-s172`). Their peaks were 82 AIs of 131 ships (g0-s92 epoch 5) and 81 AIs of 134 ships (g0-s166 epoch 2). The reading uses the latter, which is the census peak and the D-05 soak world.

---

**Total deviations:** 2 auto-fixed (blocking), plus the scenario choices above. **Impact:** test scaffolding only. Nothing under `src/` changed, no hash or golden moved, and nothing was re-pinned.

## Issues Encountered

- `normalize` in `src/sim/math.ts` is the quaternion normalise. The first lander used it on a vector and the spawn refused the NaN position as `outOfDomain`. The lander now uses `normalizeVec`.
- `TICKS_PER_SECOND` is 120. The exploration logs first read ticks as sixtieths, so the early timings in the exploration (not in any committed file) were twice too long.

## Open questions (for 23-26 and 23.1; not raised with the owner)

- The defence mutation shows escorts reach their mother's attacker through more than one entry of the escort tree. If 23.1 wants the defensive entry itself pinned, it needs a unit test of the configuration, not a scenario.
- The plan's requirement IDs (AI-02, AI-03, CBT-20, WORLD-09) are declared again by the gate plan 23-26, so this SUMMARY marks none of them complete (`requirements-completed: []`).

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md` (both the worktree copies and the main checkout's, which the skill gate asks for). The `vitest` and `javascript-testing-expert` skills were loaded through the Skill tool. No spec was edited, so `playwright-best-practices` was not loaded.

## Next Phase Readiness

Plan 23-26 can cite these scenarios and the cadence test as criterion evidence. Phase 23.1 can reuse `aiWorldTwin` (any galaxy-0 system), `spawnAttacker` and the measurement config for the fight cost, the D-05 soak and the comms-per-minute reading.

## Self-Check: PASSED

- Created files exist: `tests/helpers/ai-world.ts`, the three `tests/sim/ai/scenarios/*.scenario.test.ts`, `tests/sim/world/ai-cadence.test.ts`, `vitest.measure.config.ts`, `tests/measure/ai-cost.measure.ts`; `docs/PERFORMANCE.md` modified.
- Commits `9425cf9d`, `079e57c6`, `9b98cac3`, `2fffce5d` are ancestors of HEAD; `git rev-list --count 59da08f1..HEAD` was 4 before this SUMMARY's commit.
- STATE.md and ROADMAP.md untouched (parallel executor).
