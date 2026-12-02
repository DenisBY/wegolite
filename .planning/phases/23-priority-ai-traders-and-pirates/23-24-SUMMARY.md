---
phase: 23-priority-ai-traders-and-pirates
plan: 24
subsystem: population, app session, guards
tags: [priority-ai, populator, test-flags, d-19, missiles-tripwire, comms]

requires:
  - phase: 23-08
    provides: createPriorityAi(tree, dueTick, maxEscorts), the one builder of a priority record
  - phase: 23-23
    provides: traderTreeFor and the trader trees
  - phase: 23-33
    provides: the escort tree
  - phase: 23-04
    provides: AiSystemFacts and StepOptions.aiSystem
  - phase: 23-37
    provides: aiShipKindsFrom with the hull facts
  - phase: 23-15
    provides: the comms entity references (#<id>) and the todo that gated the first priority spawn
provides:
  - TestFlags.ai and AI_DEFAULT = false (D-19, traffic on, AI off)
  - PopulateOptions.ai (autoAImap) and spawn-time tree assignment (priorityTreeOf)
  - ShipDraft.maxEscortCount (Oolite's _maxEscortCount) carried to createPriorityAi
  - lazy loaders for auto-ai-map.json and role-categories.json, loaded only with the AI flag on
  - TrafficContent.ai (autoAiMap, roleCategories, shipKinds) and aiSystemFactsFor / StepOptions.aiSystem
  - createSystemPopulate's ai flag getter
  - the comms entity params resolved in the HUD (resolveCommsParams, PLAYER_COMMS_REF)
  - the AI side of the missiles tripwire; priority-ai-unspawned rewritten to a builder-call rule
affects: [23-25, 23-26, 23-30, 23.1]

actuals:
  tokens: 33700
  tasks: 3
  commits: 5
plan_head_before: 69b0aae2b756fc814bcdea1f39aead6507d38f1a
plan_head_after: 605ee50603f45ae2925284ba36e53d7557cac7ce

tech-stack:
  added: []
  patterns:
    - "A spawn-time AI is chosen from the role the ship was added with (autoAImap) and built only through createPriorityAi; no table, no AI"
    - "Optional AI content travels beside the traffic content and is loaded only behind the AI flag, so AI-off sessions fetch nothing new"

key-files:
  created:
    - src/content/auto-ai-map.ts
    - src/content/role-categories.ts
    - tests/sim/world/population/spawn-ai.test.ts
  modified:
    - src/app/session/test-flags.ts
    - src/app/session/traffic.ts
    - src/app/session/start-session.ts
    - src/app/session/step-options.ts
    - src/app/session/sim-driver.ts
    - src/app/session/context.ts
    - src/app/game-session.ts
    - src/app/session/event-router.ts
    - src/sim/ai/priority/comms.ts
    - src/sim/world/population/spawn.ts
    - src/sim/world/population/escorts.ts
    - src/sim/world/population/groups.ts
    - src/sim/world/population/kit.ts
    - src/content/types.ts
    - src/ui/station-model.ts
    - tests/guards/priority-ai-unspawned.test.ts
    - tests/guards/npc-missiles-tripwire.test.ts
    - tests/app/session/test-flags.test.ts
    - tests/app/session/traffic.test.ts
    - tests/app/session/step-options.test.ts
    - tests/app/session/start-session.test.ts
    - tests/app/session/event-router-comms.test.ts
    - tests/content/ai-map.test.ts
    - tests/sim/world/population/groups.oracle.test.ts
    - FIDELITY.md
    - .planning/todos/pending/2026-11-25-missiles-and-ecm.md
    - .planning/todos/completed/2026-12-02-comms-entity-params-in-the-hud.md

key-decisions:
  - "The escorts of a mother that gets no tree (a pirate freighter's) stay inert with their mother until Phase 23.1, although Oolite would give them oolite-escortAI.js; only a trader's escorts fly the escort tree"
  - "A trader opportunist flies the plain trader tree: its switchAI to oolite-traderOpportunistAI.js is the recorded cut E-204"
  - "StepOptions.aiSystem is filled only with the AI flag on, and the two AI tables load only then, so AI-off play sends the step exactly the options it sent before"
  - "The comms resolver compares entity references, never ids: the sim exports PLAYER_COMMS_REF, and the router names the player as the Cobra Mark III with the commander as crew; an NPC's crew is its ship name (E-310); a reference to a static body or a ship that left drops the message (E-311)"

patterns-established:
  - "priority-ai-unspawned: createPriorityAi may be called only from src/sim/world/population/spawn.ts (and its module); a new spawn path is added to BUILDER_FILES on purpose"

requirements-completed: [AI-03]

coverage:
  - id: D1
    description: "TestFlags.ai: exactly test=1&ai=1, else AI_DEFAULT = false"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/app/session/test-flags.test.ts#should parse the AI setting of ..."
        status: pass
    human_judgment: false
  - id: D2
    description: "Traders get traderTreeFor(primaryRole), a trader's escorts the escort tree, pirates and police stay inert; the record comes from createPriorityAi due at the spawn tick"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/population/spawn-ai.test.ts#priority AI at spawn (plan 23-24, AI-03)"
        status: pass
      - kind: integration
        ref: "tests/app/session/traffic.test.ts#the AI flag at populate (plan 23-24, D-19)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A mother's escort capacity is Oolite's _maxEscortCount, spare slots included (anaconda 10 with 8 placed escorts; a removed set-up 0)"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/world/population/spawn-ai.test.ts#should give an anaconda mother its escorts plus the spare slots its loop processed"
        status: pass
    human_judgment: false
  - id: D4
    description: "With AI off the populated world, every twin hash and every traffic-on browser spec are unchanged"
    verification:
      - kind: integration
        ref: "tests/app/session/traffic.test.ts#should populate exactly the world of Phase 22 with the flag off"
        status: pass
      - kind: integration
        ref: "tests/app/session/tick-parity.test.ts"
        status: pass
      - kind: e2e
        ref: "remote: npx playwright test (10 traffic-on specs), 23 passed, snapshot 605ee506"
        status: pass
    human_judgment: false
  - id: D5
    description: "StepOptions.aiSystem filled from the arrival system with the AI content"
    verification:
      - kind: unit
        ref: "tests/app/session/step-options.test.ts#the priority AI's system facts (plan 23-24, D-19)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Missiles-to-AI guard (success criterion 4, AI-13's staged part)"
    verification:
      - kind: unit
        ref: "tests/guards/npc-missiles-tripwire.test.ts#no NPC with missiles reaches an AI that could fire them (plan 23-24, AI-13)"
        status: pass
    human_judgment: false
  - id: D7
    description: "Comms entity params resolved in the HUD before priority ships speak"
    verification:
      - kind: unit
        ref: "tests/app/session/event-router-comms.test.ts#the commsMessage entity params"
        status: pass
    human_judgment: false

duration: 60min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 24: Traders and escorts get their AI at spawn behind the AI flag Summary

**Populated traders fly `traderTreeFor(primaryRole)` and their escorts the escort tree, built by `createPriorityAi(tree, spawnTick, _maxEscortCount)`, only under `?test=1&ai=1` (`AI_DEFAULT = false`); the missiles tripwire gains its AI side and the comms entity params resolve in the HUD.**

## Performance

- **Duration:** about 60 min
- **Started:** 2026-12-02T14:57:42Z
- **Completed:** 2026-12-02T15:58Z
- **Tasks:** 2 planned, plus 1 added (the comms params todo whose tripwire fired)
- **Files modified:** 30

## Accomplishments

- **D-19 flag.** `TestFlags.ai` is exactly `test=1&ai=1`, else `AI_DEFAULT = false`. The session passes the flag getter into `createSystemPopulate` (`() => ctx.runtime.testFlags.ai`). The two AI tables (`auto-ai-map.json`, `role-categories.json`) have their own lazy loaders and load only with traffic and the flag on.
- **Spawn-time AI.** `PopulateOptions.ai` carries `autoAImap`. `priorityTreeOf` gives a ship added with a role mapped to `oolite-traderAI.js` the tree `traderTreeFor(primaryRole)` (a `trader-courier` gets `trader-courier`, a `sunskim-trader` gets `trader`). An escort whose `setUpOneEscort:` AI is `oolite-escortAI.js` gets the `escort` tree when its mother flies a tree. The record always comes from `createPriorityAi(tree, spawnTick, maxEscortCount)`. AI assignment changes no draw: the AI-on Lave world holds the same ships in the same places.
- **Escort capacity (R2-M5).** `setUpEscorts` records the mixed loop's slot counter on the leader's draft (`ShipDraft.maxEscortCount`; `PlannedPopShip` derives the field). It counts the empty-role spare slots, as `_maxEscortCount++` does. It is absent (0) when the loop does not run.
- **System facts.** `buildStepOptions` fills `StepOptions.aiSystem` through `aiSystemFactsFor` only when the sim driver passes AI content (flag on, tables and commodities loaded). The facts are: the system index as `systemId`, galaxy, government, economy, the chart (the galaxy list's records of the arrival's galaxy), `buildNeighbourhood`, the commodities as goods, the first-generation market, the role categories, and the `aiShipKindsFrom` kinds. They are cached per content object and system. `TrafficContent.ai` is built by `trafficAiFrom` (notes from 23-04, 23-14 and 23-37 addressed).
- **Guards.** `priority-ai-unspawned` keeps the literal in its three files and now allows `createPriorityAi(` only in `src/sim/world/population/spawn.ts`, with synthetic failing inputs. The missiles tripwire gains (c) a runtime check on Lave populated with AI on and the kind facts present, (d) the view's `EQ_MISSILE` and `EQ_ECM` answer must be the literal `false`, and (e) no missile or ECM action in `src/sim/ai/**` or the ship control. Plan 23-37's one exemption is unchanged.

## Task Commits

1. **Added task (deviation): comms entity params in the HUD:** `15dff2bd` (feat), `7098b575` (fix: keep ids out of the app)
2. **Task 1: flag, spawn-time AI, aiSystem plumbing, guard rewrite (tracer):** `29479542` (feat)
3. **Task 2: missiles-to-AI guard (TDD):** `268a81d3` (test, RED), `605ee506` (feat, GREEN)

## TDD Gate Compliance (Task 2)

- **RED** `268a81d3`: the AI-side cases ran against stub scanners that return no violation. The evidence came from `vitest --reporter=tap-flat` through `gsd-tools check tdd-red-evidence`, verdict `RED_EVIDENCE_OK`, target `(c) fails on a view that reports a missile for a flown ship with missiles, naming the todo`. 6 of 20 tests failed, each on its violation-count assertion. **Semantic assessment:** each target ran and failed on its planned assertion, not on a load, syntax or fixture fault. The pre-existing cases and both current-tree cases passed, so the missing AI-side scan is what made it RED.
- **GREEN** `605ee506`: the scanners were implemented and all 20 tests pass.
- No refactor commit.

## Mutations (acceptance criteria)

- The spawn passes `MAX_UINT32` as the due tick: the first-think case fails (`spawn-ai.test.ts`, "should run the trader's initialisation think on its spawn step and wake on its first-wake tick"). Restored.
- The capacity counts placed escorts only (`leader.maxEscortCount = escorts.length`): the anaconda case fails, 8 instead of 10. Restored.
- The view answers `EQ_MISSILE` from `missileCapacity`: the runtime check (c), the source check (d) and the current-tree case all fail. Restored.

## Verification

- Local targeted: Task 1 verify set plus all of `tests/guards`, the session and content tests: 73 files and 1759 tests pass. `fire-decision-source` passes with the file unchanged. `inert-isolation` and `populate` pass. The `tests/sim/world/population` oracles pass (500).
- Local: `lint` exit 0 (re-run after the last code change), `typecheck` exit 0. `tests/guards`: 38 files, 507 tests pass.
- Remote `verify` (snapshot 605ee506 = HEAD): `exit=0 elapsed=597s`. Unit: 414 files passed, 1 skipped; 13588 tests passed, 83 skipped. e2e smoke: 28 passed.
- Remote frozen 20-seed acceptance (`npm run test:acceptance`, snapshot 605ee506): **21/21 passed**, `exit=0`.
- Remote traffic-on browser specs with AI off (combat, population-anarchy, docking-traffic, traffic, anarchy, game-over-guard, tick-hook, death-and-reload, statics, npc-flight; snapshot 605ee506): **23 passed**, `exit=0`. No twin hash or golden moved, so nothing was re-pinned.
- The FIDELITY contract test passes verbatim against the pinned Oolite source (`OOLITE_SRC`), 24 tests.

## Decisions Made

See `key-decisions` in the front matter. The escort rule ("only the escorts of a mother that flies a tree") reads the plan's truth, "every escort the AI `setUpEscorts` gives it [the trader]", narrowly. Oolite gives a pirate freighter's engine escorts `oolite-escortAI.js` as well. Here they stay inert with their mother until 23.1 brings the pirate trees, so no escort AI flies formation on an inert pirate. 23.1 should revisit this when pirates get their AI.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The comms entity params todo was resolved first**
- **Found during:** Task 1 (the guard rewrite).
- **Issue:** The `priority-ai-unspawned` rule, set by plan 23-15, says the first priority spawn must come after `2026-12-02-comms-entity-params-in-the-hud` is resolved. Without it a priority ship's message would show `#123` in the HUD. This plan is that first spawn.
- **Fix:** `resolveCommsParams` in the router resolves each param by its name. `PLAYER_COMMS_REF` is exported from `src/sim/ai/priority/comms.ts`, so the app compares references and never imports `src/sim/world/ids` (the entity-id-scope guard caught the first version, fixed in `7098b575`). `COMMANDER_NAME` and `SHIP_NAME` are now exported from `src/ui/station-model.ts`. Added FIDELITY rows E-310 (NPC crew = ship name) and E-311 (a reference to a static body drops the message). The todo moved to `completed/` with a resolution note.
- **Commits:** `15dff2bd`, `7098b575`.

**2. [Rule 3 - Blocking] Files outside the plan's list**
- The app needed the two compiled tables, and `traffic.ts` may import only content types. So two lazy loaders were added (`src/content/auto-ai-map.ts`, `src/content/role-categories.ts`), along with their type exports in `src/content/types.ts`.
- `StepOptions.aiSystem` needs the galaxy list at the step. `SimDriverDeps.galaxy` is an optional dep, passed by `src/app/game-session.ts`, and `aiStepContent()` lives in `sim-driver.ts`. `TestFlags` gained a member, so `context.ts`'s default flags changed.
- `finishShips` in `kit.ts` carries `maxEscortCount` to the planned ship.

**3. [Rule 1 - Tripwire] Two earlier tripwires named this plan's change and were updated on purpose**
- `tests/content/ai-map.test.ts`: the role tables are now imported by their one loader each.
- `groups.oracle.test.ts`: `maxEscortCount` is allowed as a planned-ship member. It is the engine's `_maxEscortCount`; the script's own police `maxEscorts` write stays a cut.

**4. [Rule 2] The `maxEscortCount?:` grep gate**
- To keep exactly one optional declaration in `groups.ts`, `PlannedPopShip` now extends `Readonly<Pick<ShipDraft, "maxEscortCount">>` instead of declaring the field a second time.

---

**Total deviations:** 4 (1 added task, 3 scope adjustments). **Impact:** the added task was a precondition the tripwire named. Everything else is plumbing the plan's own deliverables need. With AI off, nothing observable changes.

## Issues Encountered

- The first-think test first read `nextThinkTick` after the initialisation think. It is `MAX_UINT32` there, because the first wake lives in `wakeTick`. The test now reads `wakeTick`.

## Open questions (for 23-30 and 23.1; not raised with the owner)

- The plan did not cover a Node twin stepping an AI-on populated world with `aiSystem` facts for long. That belongs to plan 23-30's scenarios and cost reading on this spawn path. This plan proves only the first think and first wake of one trader.
- FIDELITY E-204 (the opportunist's AI switch is a cut) still reads "Wegolite has no NPC AI in this phase". With the AI flag on, an opportunist now flies the plain trader tree. 23.1 may want to reword the row or port the opportunist AI.
- A PROJECT.md Key Decisions row for the pirate-escort narrowing was not added, to keep shared-file edits away from 23-25's PROJECT.md work. The orchestrator or 23.1 may record it.

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`. The `vitest` and `javascript-testing-expert` skills were loaded through the Skill tool. No spec was edited, so `playwright-best-practices` was not loaded.

## Next Phase Readiness

Plan 23-30 can run its scenarios and cost reading on this spawn path with `ai` on (`createSystemPopulate(..., () => true)` and `StepOptions.ai` from `aiSystemFactsFor`). Phase 23.1 flips `AI_DEFAULT`.

## Self-Check: PASSED

- Created files exist: `src/content/auto-ai-map.ts`, `src/content/role-categories.ts`, `tests/sim/world/population/spawn-ai.test.ts`.
- Commits `15dff2bd`, `7098b575`, `29479542`, `268a81d3`, `605ee506` are ancestors of HEAD.
- Acceptance greps: `AI_DEFAULT` appears 5 times in `test-flags.ts`. There is no `aiKey:` literal in `spawn.ts`. `maxEscortCount?:` appears once in `groups.ts`. `23-24` appears once in the missiles todo.

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*
