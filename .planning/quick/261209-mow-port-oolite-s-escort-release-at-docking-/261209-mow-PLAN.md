---
phase: quick-261209-mow
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - src/sim/ai/priority/behaviours.ts
  - src/sim/world/control.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/requests.ts
  - src/sim/world/group-members.ts
  - tests/sim/world/control.test.ts
  - tests/sim/ai/priority/behaviours.replay.test.ts
  - tests/sim/ai/priority/escort.replay.test.ts
  - tests/sim/ai/priority/replay.ts
  - tests/sim/ai/priority/residuals.ts
  - tests/sim/ai/flight-script.test.ts
  - tests/sim/ai/test-pilot.test.ts
  - tests/sim/ai/scenarios/escort.scenario.test.ts
  - tests/oracles/ai/fixtures/manifest.json
  - tests/guards/ai-reachability.test.ts
  - tools/ai-harness/ai-reach.ts
  - FIDELITY.md
  - .planning/PROJECT.md
  - CHANGELOG.md
  - tests/app/session/tick-parity.test.ts
  - tests/e2e/traffic.spec.ts
autonomous: true
requirements: [quick-261209-mow]

estimate:
  tokens: 180000
  raw_tokens: 180000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "A docking mother whose escort group holds more than herself releases her escorts when her docking request answers APPROACH_COORDINATES with docking_stage >= 2 (oolite-priorityai.js:2995-3008, the literal Oolite condition): ShipControl.dockEscorts runs once, before FLY_RANGE_FROM_DESTINATION; APPROACH, BACK_OFF, a stage below 2 and a mother with no escorts release nothing"
    - "dockEscorts (ShipEntity.m:12104-12136) walks a copy of the mother's escorts in escortsOf order: each escort that is a member of her group leaves it through addGroupMember (the one group writer, swap-removed as OOShipGroup.m:285), an ownerId that still names her is cleared, and each gets one escortDock event at once with n = i x 3 + 1.5 (1.5, 4.5, ...); a call by anyone but the live actor writes nothing"
    - "The oracle fixture escort/escort-dock replays whole with no excluded think: the mother's clearance think at tick 273 calls dockEscorts, both escorts get escortDock (1.5 and 4.5), and their thinks at the oracle's tick 346 are compared and match; only measured D-21 residuals of kind fifo are pinned"
    - "In the populated Lave twin (epoch 25) the boa's escorts are released while she is still live and farther than 1000 m + 2 x station radius + her radius from the station centre (outside DockEntity.m:278's BACK_OFF ring); after her capture no escort flies FORMATION_FORM_UP within 2 km of the station; every escort docks inside the station with no shipDestroyed, no debris and no credit"
    - "No new saved, hashed or sanitised field and no snapshot change: memberOrder is written only through addGroupMember (tests/guards/group-membership.test.ts passes); the manifest marks engineCalls.dockEscorts port and events.escortDock produced by src/sim/world/requests.ts (tests/guards/ai-reachability.test.ts passes)"
    - "FIDELITY E-265 no longer lists the escort release among what the stand-in replaces and records the earlier release timing as a clause; E-301 records the two-group residual; E-300 no longer names an excluded escort-dock think; PROJECT.md's D-01 row records the 2026-12-09 owner reversal and the AI-13 cuts row no longer lists the release as a cut; CHANGELOG [Unreleased] Changed tells players escorts dock on their own"
    - "On the remote at the final commit: the full Vitest suite, npm run test:acceptance, npm run test:acceptance:collisions and tests/e2e/combat.spec.ts plus tests/e2e/traffic.spec.ts pass (a twin hash moved only with its cause measured and Node equal to the browser); one soak reading 1 of g0-s166 is recorded with d28OutsideShape, the class-4 count and whether escort 124 still dies"
  artifacts:
    - path: "src/sim/world/requests.ts"
      provides: "dockEscortsFor(world, mother): the engine's dockEscorts, the escortDock producer"
      contains: "dockEscortsFor"
    - path: "src/sim/world/control.ts"
      provides: "ShipControl.dockEscorts, the last member of the seam"
      contains: "dockEscorts(id: EntityId): void"
    - path: "src/sim/world/control-impl.ts"
      provides: "the actor-guarded dockEscorts member calling dockEscortsFor"
      contains: "dockEscortsFor(world, id)"
    - path: "src/sim/ai/priority/behaviours.ts"
      provides: "the release clause of behaviourDockWithStation"
      contains: "ctx.ctl.dockEscorts(self)"
    - path: "tests/sim/world/control.test.ts"
      provides: "the world semantics of dockEscorts: order, delays, swap order, owner-only and outside-group escorts, refusals"
      contains: "describe(\"dockEscorts"
    - path: "tests/sim/ai/scenarios/escort.scenario.test.ts"
      provides: "the populated-twin release: distance, before the capture, no formation at the mouth, every escort docks"
      contains: "FORMATION_FORM_UP"
    - path: "tests/oracles/ai/fixtures/manifest.json"
      provides: "dockEscorts port, escortDock producer src/sim/world/requests.ts"
    - path: "FIDELITY.md"
      provides: "E-265 timing clause, E-301 two-group residual, E-300 residual list"
      contains: "261209-mow"
    - path: "CHANGELOG.md"
      provides: "Unreleased Changed entry"
      contains: "dock on their own"
  key_links:
    - from: "src/sim/ai/priority/behaviours.ts"
      to: "src/sim/world/control-impl.ts"
      via: "behaviourDockWithStation calls ctx.ctl.dockEscorts(self) on APPROACH_COORDINATES with dockingStage >= 2 and escortGroupShips(ctx, self).length > 1"
      pattern: "ctx\\.ctl\\.dockEscorts\\(self\\)"
    - from: "src/sim/world/control-impl.ts"
      to: "src/sim/world/requests.ts"
      via: "the dockEscorts member, after actor(id), calls dockEscortsFor(world, id)"
      pattern: "dockEscortsFor\\(world, id\\)"
    - from: "src/sim/world/requests.ts"
      to: "src/sim/world/group-members.ts"
      via: "addGroupMember(world, NO_ENTITY, escort) is the only group write of the release"
      pattern: "addGroupMember\\(world, NO_ENTITY"
    - from: "src/sim/world/requests.ts"
      to: "src/sim/world/world.ts"
      via: "postAiEvent with name escortDock and n = Math.fround(i * 3 + 1.5)"
      pattern: "name: \"escortDock\""
    - from: "tests/sim/ai/priority/replay.ts"
      to: "tests/oracles/ai/fixtures/escort/escort-dock.json"
      via: "RECORDED_CALL_EVENTS dockEscorts: [\"escortDock\"] posts the oracle's nested escortDock events; the timeline control's dockEscorts writes the mother's escorts to none"
      pattern: "dockEscorts: \\[\"escortDock\"\\]"
    - from: "tests/guards/ai-reachability.test.ts"
      to: "tests/oracles/ai/fixtures/manifest.json"
      via: "ENGINE_CALL_PORTS dockEscorts: ctx.ctl.dockEscorts( for the port entry; D-18 producer scan finds name: \"escortDock\" in requests.ts"
      pattern: "dockEscorts: \"ctx\\.ctl\\.dockEscorts\\(\""
---

<objective>
Port Oolite's escort release at docking (owner decision of 2026-12-09, CONTEXT "Port now"): a docking mother
whose escort group holds more than herself releases her escorts (`dockEscorts`) when her docking request
answers `APPROACH_COORDINATES` with `docking_stage >= 2` (`oolite-priorityai.js:2995-3008`,
`ShipEntity.m:12104-12136`). This reverses the FIDELITY E-265 cut of the escort release, so escorts dock on
their own instead of waiting at the station mouth, which removes the cause of the Phase 25 soak death of
escort 124 (g0-s166, 25-15-SUMMARY "Open: the soak").

Locked decisions honoured (261209-mow-CONTEXT.md):
- "Trigger": the literal Oolite condition, `dockingStage >= 2`. In the stand-in every `APPROACH_COORDINATES`
  is stage 4..9, so the release comes at the mother's first on-axis answer, earlier than Oolite's stage-1
  holding point. That timing is a clause of E-265, not a new row.
- "Delivery": `escortDock` goes to each escort at once, carrying the delay `i * 3 + 1.5` in `n`, as Oolite's
  JS branch does (the handler ignores it). No timed queue, no new saved or hashed field, no snapshot change.
  If execution finds a new field is needed after all, stop and say so (project rule: snapshot v5 is
  widen-only with pristine-omit).
- "Engine side": one `ShipControl.dockEscorts` member implemented by a world function that copies the escort
  list first, clears group membership only through `src/sim/world/group-members.ts`, and clears an `ownerId`
  that still names the mother.
- Claude's discretion, decided here: tests are the world unit test, the AI-clause replay cases, the whole
  `escort/escort-dock` oracle replay and the populated-twin scenario; the two-group residual goes into E-301
  (which owns the two-group case of `acceptAsEscort`), the timing into E-265; station-mouth deaths are
  measured by the soak and reported, thresholds and detectors untouched.

Purpose: one divergence fewer, and escorts no longer left near the station after their mother docked.
Output: the port (TDD: RED commit, then GREEN), the guard and manifest labels, FIDELITY, PROJECT.md and
CHANGELOG records, remote evidence, and the SUMMARY.

Shape: Task 1 is the tracer and lists 15 files because adding a `ShipControl` member forces the four typed
control literals, and porting a recorded cut forces the reachability labels, into the same GREEN commit;
outside the four source files and the four test files of RED, every edit there is a line or a label. The
change is pure simulation (`src/sim/**`), so no three.js skill applies (render-skills-pointer); the gate is
`test`, `lint` and `typecheck` locally plus the remote runs the project rules require (Task 3).
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@AGENTS.md
@.planning/STATE.md
@.planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-CONTEXT.md
@.planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-RESEARCH.md

Planner facts measured at HEAD 373fd24c (2026-12-09), which the tasks rely on:
- `src/sim/ai/priority/behaviours.ts:206-212`: `APPROACH_COORDINATES`, `APPROACH` and `BACK_OFF` share one
  case block that only performs `FLY_RANGE_FROM_DESTINATION`; its docstring bullet is at `:163-168`.
  `tsconfig.json` sets `noFallthroughCasesInSwitch`, so a non-empty case cannot fall through.
- `src/sim/world/control.ts`: `ShipControl` ends with `setPrimaryRole`; FIDELITY E-265 cites
  `control.ts:233` and `control-impl.ts:567`, so the new member goes last in both files.
- `src/sim/world/control-impl.ts`: `actor(id)` at `:276-278`; `standDownEscorts` (`:469-497`) is the
  pattern of a cross-ship walk over `escortsOf`.
- `src/sim/world/requests.ts` holds `offerEscort` (`:411-446`), already imports `addGroupMember` and
  `postAiEvent`; `escortIdsOf` is exported by `src/sim/world/escort-order.ts`.
- `addGroupMember(world, NO_ENTITY, id)` (`src/sim/world/group-members.ts:211-246`) is the leave half:
  swap-removes from the old order and clears `ownerId` only when the ship had a group record; a ship with no
  group is left as it is, so the release also clears a leftover owner itself.
- ShipControl object literals that typecheck against the interface: `tests/sim/ai/priority/replay.ts:2858`
  (timeline control), `tests/sim/ai/flight-script.test.ts:52`, `tests/sim/ai/test-pilot.test.ts:316`,
  `CONTROL_MEMBERS` in `tests/sim/world/control.test.ts:95`. `tests/sim/ai/priority/handlers.test.ts:504`
  and the eval proxy at `replay.ts:1093` are Proxies and need no change.
- Oracle fixture `tests/oracles/ai/fixtures/escort/escort-dock.json`: one `dockEscorts` call by ship 1 at
  tick 273; events `escortDock` 1 to 2 with args [1.5] and 1 to 3 with args [4.5], both depth 1; the next
  thinks are ship 2 and ship 3 at tick 346 (wake); the fixture ends at tick 400.
- Manifest labels are curated by hand (`tests/oracles/ai/ai.self.test.ts:234-238`: "never by hand except its
  curated statuses, producers and owners"); `tools/ai-harness/ai-reach.ts` keeps committed labels on a rerun
  and seeds new ones from `EVENT_SEEDS`.
- The fidelity contract (`tests/contract/fidelity.test.ts:405-415`) takes the FIRST double-quoted string of a
  divergence's Fidelity cell as its PROJECT.md Key Decisions row, and splits rows on `|`.
- Stand-in ranges (`src/sim/world/departure.ts:250-259`): the BACK_OFF ring is `1000 + station radius + ship
  radius` measured from the dock (Oolite `DockEntity.m:278`); `LONG_WAY_OFF` 12500. A ship in front of the
  station between the ring and 12.5 km gets stage-4 `APPROACH_COORDINATES` on its first request.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: A cleared mother releases her escorts, end to end (AI clause, ShipControl.dockEscorts, the world release, the escorts' reaction), against the oracle and in the populated twin</name>
  <files>tests/sim/world/control.test.ts, tests/sim/ai/priority/behaviours.replay.test.ts, tests/sim/ai/priority/escort.replay.test.ts, tests/sim/ai/scenarios/escort.scenario.test.ts, src/sim/world/control.ts, src/sim/world/control-impl.ts, src/sim/world/requests.ts, src/sim/ai/priority/behaviours.ts, tests/sim/ai/priority/replay.ts, tests/sim/ai/priority/residuals.ts, tests/sim/ai/flight-script.test.ts, tests/sim/ai/test-pilot.test.ts, tests/oracles/ai/fixtures/manifest.json, tests/guards/ai-reachability.test.ts, tools/ai-harness/ai-reach.ts</files>
  <read_first>
    - src/sim/ai/priority/behaviours.ts (lines 100-130 for escortGroupShips use, 140-215 behaviourDockWithStation)
    - src/sim/world/control.ts (whole) and src/sim/world/control-impl.ts (lines 260-300, 465-560, and the end of the returned object)
    - src/sim/world/requests.ts (lines 1-55 header, 405-446 offerEscort), src/sim/world/escort-order.ts (lines 37-85), src/sim/world/group-members.ts (lines 195-246)
    - tests/sim/world/control.test.ts (lines 95-160, 720-760 priorityShip, 1000-1010 escortOf, 1462-1530 the joinGroup scene)
    - tests/sim/ai/priority/behaviours.replay.test.ts (lines 96-195, 800-850, 1150-1197, 1278-1292)
    - tests/sim/ai/priority/escort.replay.test.ts (whole), tests/sim/ai/priority/residuals.ts (lines 1-90)
    - tests/sim/ai/priority/replay.ts (lines 1604-1650, 2575-2590, 2815-2840, 2995-3020, 3100-3115)
    - tests/sim/ai/scenarios/escort.scenario.test.ts (whole) and tests/helpers/ai-world.ts (lines 445-510)
    - tests/oracles/ai/fixtures/manifest.json (lines 483-505 and 1178-1192), tests/guards/ai-reachability.test.ts (lines 155-185 and 966-1030), tools/ai-harness/ai-reach.ts (lines 700-725)
    - In the Oolite checkout named in AGENTS.md ("Oolite reference checkout"): Resources/Scripts/oolite-priorityai.js lines 2995-3008 and 6081-6084; src/Core/Entities/ShipEntity.m lines 5975-6047 and 12104-12136; src/Core/Entities/DockEntity.m lines 266-292
  </read_first>
  <behavior>
    - World (control.test.ts, describe "dockEscorts"): a mother that founded her group (her `groupId` is her own id, so `escortsOf` lists her escorts in group order; a group id other than hers makes the escort group apart and sorts by slot, `src/sim/world/escort-order.ts:64-78`), spawned in id order mother, E1 (her escort, slot 1), X, Y (plain members), E2 (her escort, slot 0), so the group order is [mother, E1, X, Y, E2] and slot order differs from group order. After dockEscorts(mother): E1 and E2 have groupId and ownerId NO_ENTITY; the group order is [mother, Y, X] (two swap-removes, OOShipGroup.m:285, not a filter); escortIdsOf(world, mother) is empty; X and Y keep group and owner (Wegolite's owner-derived escort scope, `escort-order.ts:49-60`: Oolite's walk covers the whole escort group, which for a founder is her group, so it would also release X and Y; the test comment names this as the E-206 merge residual that Task 2 records); world.aiQueue is exactly [{to: E1, name: "escortDock", n: 1.5}, {to: E2, name: "escortDock", n: 4.5}] (group order, not slot or id order).
    - World: an escort owned by the mother but in another group keeps that group, loses its owner and gets its event; an escort with no group loses its owner and gets its event; their n values continue the index in escortsOf order (group-listed escorts first, then by slot).
    - World: a mother with exactly one escort (the common single-escort trader; Oolite's `escortGroup.count > 1`, `oolite-priorityai.js:2997`) releases it: `world.aiQueue` is exactly [{to: E, name: "escortDock", n: 1.5}] and E has groupId and ownerId NO_ENTITY.
    - World: a mother with no escorts, a call whose id is not the actor (another live ship's control), and a malformed id change nothing (store groups, owners and world.aiQueue compared with a structuredClone taken before).
    - AI clause (behaviours.replay.test.ts): the mother's (ship 1) behaviourDockWithStation eval of escort/escort-dock at tick 273 replays as requestDockingInstructions, dockEscorts, perform FLY_RANGE_FROM_DESTINATION with the recorded stage-2 answer; with the same answer at dockingStage 1, and with APPROACH and BACK_OFF answers (stage -1), it makes no dockEscorts call and still flies to range; trader/calm-dock's eval (no escorts) with an APPROACH_COORDINATES stage-4 answer makes no dockEscorts call; the escort-dock eval with its facts narrowed to one escort (`escorts: [2]`) and the stage-2 answer still makes exactly one dockEscorts call (a `> 2` or escorts-count `> 1` threshold fails it).
    - Oracle (escort.replay.test.ts): escort/escort-dock replays whole with no exclusion; every oracle think of ships 2 and 3 after tick 273 (read from the fixture with oracleThinks, not hard-coded) is in result.compared and the divergence line is "none".
    - Scenario (escort.scenario.test.ts, epoch 25 boa with escorts): the first tick at which every escort has ownerId NO_ENTITY and is out of the boa's group comes while the boa is not yet removed, and at that tick the boa's distance from the station centre exceeds 1000 + 2 x station.radius + boa.radius (the BACK_OFF ring of DockEntity.m:278 is measured from the dock, which lies within one station radius of the centre); from the boa's capture tick on, no escort flies FORMATION_FORM_UP within 2000 m of the station centre; every escort is removed with its last position inside station.radius; no shipDestroyed event, debris count and kills unchanged.
  </behavior>
  <action>
Exploration: when the codebase-memory MCP is available, run `index_status` for project `wegolite` first (indexed_at was 2026-12-08, older than the Phase 25 commits, so re-index with `index_repository` async before relying on it), then use `search_graph`/`get_code_snippet` before grepping; use project `oolite` for the Oolite checkout. Prefer `rg` over `grep`. Confirm graph results against the files. Load the `vitest` skill (Skill tool) before writing any test, and follow the `principle-test-behavior-not-implementation` skill: every expected value comes from Oolite's rules or the oracle fixture, never from a run of the port.

RED (commit `test(261209-mow): add failing tests for the escort release at docking`, test files only):
1. `tests/sim/world/control.test.ts`: add `dockEscorts: true` to `CONTROL_MEMBERS`, and a `describe("dockEscorts (ShipEntity.m:12104-12136; oolite-priorityai.js:2995-3008)")` with the World cases of the behavior block. Build the scenes with the file's own helpers (`priorityShip`, `spawnOk` with `groupId`, `ownerId`, `escortSlot`; `world.groups = [{ id, leader }]` as the joinGroup scene does, taking the group id from `world.store.nextId` before the mother spawns so it equals her own id (the founder case; an id read after she spawns would make the escort group apart and the expected group order would not hold); `groupOrderOf`). Assert the exact `world.aiQueue` array, so a missing, extra, duplicated or reordered event fails.
2. `tests/sim/ai/priority/behaviours.replay.test.ts`: add `"dockEscorts"` to `REPLAYED_MEMBERS`; remove `"dockEscorts"` from `NOT_CONTROL_CALLS` and rewrite that constant's doc comment (the remaining members are compared elsewhere; no call is replaced by decision any more); add a describe for the release clause with the AI-clause cases of the behavior block, using `behaviourEvals("behaviourDockWithStation", "escort/escort-dock")` filtered to ship 1 at tick 273, `replayBehaviour(eval, { answer })` and `replayedCalls`. Build full `DockingInstructions` answers (aiMessage, destination, speed, range, matchRotation false, dockingStage) with a small helper beside `answerWith`.
3. `tests/sim/ai/priority/escort.replay.test.ts`: delete the escort-dock entry of `EXCLUSIONS`; since none is left, remove the constant and its uses (the `replay` helper passes no exclusions, and the `it.each` asserts `result.excluded` equals `[]` and keeps the `unreplayed` check without the exclusion filter); replace the test that asserts the excluded think still differs with the Oracle case of the behavior block; update the file header.
4. `tests/sim/ai/scenarios/escort.scenario.test.ts`: rewrite the docking case as the Scenario case of the behavior block. Observe per tick through `runTwin`'s `done` callback (read live entities with `twin.world.store.get(id)`; the callback also returns whether the boa and every escort have been removed). Use the Oolite literal 1000 from `DockEntity.m:278`, not a stand-in constant. Rename the case and rewrite the file header bullet: escorts are released when their mother is cleared to approach and dock themselves (`oolite-priorityai.js:2995-3008`, `oolite-escortAI.js:81-86`).
5. Run `docker compose run --rm test npx vitest run tests/sim/world/control.test.ts tests/sim/ai/priority/behaviours.replay.test.ts tests/sim/ai/priority/escort.replay.test.ts tests/sim/ai/scenarios/escort.scenario.test.ts`. Every new or changed case must fail for the missing release (no `dockEscorts` member, no call, a diverging escort wake, escorts still owned at the boa's capture), not for a typo; record the failing names and reasons for the SUMMARY. Typecheck is expected to fail on the RED commit (the member is not in the interface yet). Commit the four test files.

GREEN (commit `feat(261209-mow): a cleared mother releases her escorts to dock, as in Oolite`):
6. `src/sim/world/control.ts`: add `dockEscorts(id: EntityId): void` as the LAST member of `ShipControl` (CONTEXT "Engine side"), with a doc comment: Oolite's `dockEscorts` (`ShipEntity.m:12104-12136`, called from `oolite-priorityai.js:3002-3003`): the actor's live escorts in `escortsOf` order, copied before any write; each that is a member of the actor's group leaves it through `addGroupMember`, an owner that still names the actor is cleared, then `escortDock` is posted with `n` = `i * 3 + 1.5`, Oolite's float delay, which the JS handler ignores (`:6081-6084`), delivered as any posted event (CONTEXT "Delivery": no timer, no field); `setTargetStation:` has no counterpart (no script reads it, as `tools/ai-harness/ai-host.ts` notes); a call by anyone but the live actor writes nothing. Extend the header paragraph on the closed cross-ship set to name `dockEscorts` (it writes the group and owner of the actor's escorts).
7. `src/sim/world/requests.ts`: export `dockEscortsFor(world: World, mother: EntityId): void` after `offerEscort`. Take `escortIdsOf(world, mother)` first (Oolite works on `escortArray` "because escorts may be mutated", `ShipEntity.m:12113-12114`) and read the mother's `groupId` once before the walk; return at once when the store no longer holds the mother (the module header's totality promise, `requests.ts:23`: a missing, dead or retired id changes nothing and nothing throws), and add that case to the World tests. For each id at index `i`: skip an id the store no longer holds; when the escort's `groupId` is not `NO_ENTITY` and equals the mother's, call `addGroupMember(world, NO_ENTITY, id)` (`[escort setGroup:nil]`; never write `groupId` directly); when its `ownerId` is still the mother, set it to `NO_ENTITY` (`setOwner:escort`); then `postAiEvent(world, { to: id, name: "escortDock", n: Math.fround(i * 3 + 1.5) })`. Write nothing on the mother (her escorts are derived from `ownerId`). Leave `steer.escortSlot` as it is (`offerEscort` overwrites it on any later join). Update the module header to list the escort release beside the help call, the distress call and the escort offer.
8. `src/sim/world/control-impl.ts`: add a `dockEscorts(id)` member as the LAST member of the returned object: return when `actor(id)` is undefined (T-261209-mow-01), else `dockEscortsFor(world, id)`; import it from `./requests.js`. No view or port facts are needed.
9. `src/sim/ai/priority/behaviours.ts`, `behaviourDockWithStation` (CONTEXT "Trigger"): keep the three labels on one block (no fallthrough from a non-empty case is allowed); inside it, when the message is `APPROACH_COORDINATES`, `escortGroupShips(ctx, self).length > 1` (`this.ship.escortGroup.count > 1`, `:2997`) and `instructions.dockingStage >= 2` (`:3000`, the literal threshold; the oracle replay feeds a recorded stage-2 answer, so do not raise it to the stand-in's stage 4), call `communicate(ctx, "oolite_dockEscorts", {}, 3)` (no template exists anywhere in Oolite's Resources, so it sends nothing and draws nothing; kept for fidelity) and then `ctx.ctl.dockEscorts(self)`; then perform `FLY_RANGE_FROM_DESTINATION` and break as now. Hoist `dockingMessage(instructions)` into a const if that keeps the switch readable. Replace the one-line comment in that block and rewrite the docstring bullet on these three answers: Oolite releases the escorts of a cleared mother first (`:2997-3005`); the stand-in's first `APPROACH_COORDINATES` is stage 4, so the release comes earlier and farther out than Oolite's stage-2 answer (FIDELITY E-265).
10. Typecheck knock-ons: add a `dockEscorts` recorder member to `tests/sim/ai/flight-script.test.ts` (`recorder`) and `tests/sim/ai/test-pilot.test.ts` (`recordingControl`), each pushing `["dockEscorts", ...args]` like its neighbours.
11. `tests/sim/ai/priority/replay.ts`: remove `"dockEscorts"` from `UNCOMPARED_CALLS` and rewrite its doc comment: the view reads and the defense-target writes stay in the set, compared as view answers and state; `patrolReportIn` (FIDELITY E-328) is the only engine call left out by recorded decision; delete no other entry; add `dockEscorts: ["escortDock"]` to `RECORDED_CALL_EVENTS`; add a `dockEscorts` member to the timeline control (next to `offerToEscort`): ignore a call whose id is not `s.id`; `write({ tick, ship: s.id, escorts: [] })` (the harness drops the escort group, `tools/ai-harness/ai-host.ts:1438-1455`, and the fake view derives a founder's escorts' group and owner from that fact, `motherOf`); then `recorded("dockEscorts")`, which posts the two `escortDock` events the oracle nested in the call; then `log.calls.push("dockEscorts")`. If the replay still shows an escort in the mother's group after the write (a facts-group mother), also map it to `NO_ENTITY` in `joins` as `setGroup:nil` does; measure, do not guess. `tests/sim/ai/priority/eval-replay.ts` already maps the call to no escorts (`engineSideAt`); leave it.
12. Labels (hand-curated fields only): in `tests/oracles/ai/fixtures/manifest.json`, `engineCalls.dockEscorts` gets `"status": "port"` and loses its `fidelity`, `owner` and `reason` keys (mirror a port entry such as `dumpCargo`, keys in the file's sorted order); `events.escortDock` gets `"producer": ["src/sim/world/requests.ts"]`, owner `quick task 261209-mow (owner decision 2026-12-09)`, and a note saying Oolite posts it to each escort when its mother is cleared (`dockEscorts`, `ShipEntity.m:12130`) and Wegolite's `dockEscortsFor` posts it at the mother's first on-axis docking answer. Give `EVENT_SEEDS.escortDock` in `tools/ai-harness/ai-reach.ts` the same producer and owner. Add `dockEscorts: "ctx.ctl.dockEscorts("` to `ENGINE_CALL_PORTS` in `tests/guards/ai-reachability.test.ts` in alphabetical position.
13. Run the targeted set of the verify block. Then read `residualProblems` for escort/escort-dock: a residual is pinned in `tests/sim/ai/priority/residuals.ts` only when it is one of the oracle's depth-1 nested events to another ship (`nestedToOthers`), here `escortDock` 1 to 2 and 1 to 3 at tick 273, with `kind: "fifo"` and a `why` naming `dockEscorts` (`ShipEntity.m:12130`, delivered inside the mother's think) and Wegolite's per-think FIFO drain (D-16). Pin only what the run measures. Any other divergence, an unexpected residual, a failing existing case in the targeted set, or a scenario failure caused by something other than the release (for example a station-mouth death, E-343) is a stop: report the test, the value and the measured cause to the orchestrator; do not loosen an assertion or change a threshold.
14. Run `docker compose run --rm typecheck`, then `docker compose run --rm lint` (never in parallel with the guard tests). Commit the GREEN files listed in this task by name (no `git add -A`; never `.planning/config.json`, `.planning/state.json` or a `.review-diagnostics/` folder), ending the message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  </action>
  <verify>
    <automated>docker compose run --rm test npx vitest run tests/sim/world/control.test.ts tests/sim/ai/priority tests/sim/ai/flight-script.test.ts tests/sim/ai/test-pilot.test.ts tests/guards/ai-reachability.test.ts tests/guards/group-membership.test.ts tests/oracles/ai/ai.self.test.ts tests/sim/ai/scenarios/escort.scenario.test.ts && docker compose run --rm typecheck && docker compose run --rm lint</automated>
    <automated>test "$(rg -c -F 'ctx.ctl.dockEscorts(self)' src/sim/ai/priority/behaviours.ts || echo 0)" = 1  # [HEAD=0 EXPECT==1]</automated>
    <automated>test "$(rg -c -F 'name: "escortDock"' src/sim/world/requests.ts || echo 0)" = 1  # [HEAD=0 EXPECT==1]</automated>
    <automated>test "$(rg -c -F 'dockEscorts: "ctx.ctl.dockEscorts("' tests/guards/ai-reachability.test.ts || echo 0)" = 1  # [HEAD=0 EXPECT==1]</automated>
    <automated>test "$(rg -c -F 'dockEscorts: ["escortDock"]' tests/sim/ai/priority/replay.ts || echo 0)" = 1  # [HEAD=0 EXPECT==1]</automated>
    <automated>test "$(rg -c -F '"escort/escort-dock": [' tests/sim/ai/priority/escort.replay.test.ts || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F 'the dockEscorts call is cut' tests/oracles/ai/fixtures/manifest.json || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F 'the dockEscorts call is cut' tools/ai-harness/ai-reach.ts || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F "is the D-01 stand-in's" src/sim/ai/priority/behaviours.ts || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>docker compose run --rm test node -e 'const m=require("./tests/oracles/ai/fixtures/manifest.json");const e=m.engineCalls.dockEscorts,v=m.events.escortDock;if(e.status!=="port"||"fidelity" in e||"reason" in e||JSON.stringify(v.producer)!==JSON.stringify(["src/sim/world/requests.ts"]))process.exit(1)'  # at HEAD: status cut, producer none, exit 1; expected: status port, producer requests.ts, exit 0</automated>
  </verify>
  <done>The RED commit holds only the four test files and its run fails on the missing release; the GREEN commit makes the whole targeted set, typecheck and lint pass; escort/escort-dock replays whole with no exclusion and only measured fifo residuals; the populated-twin scenario shows the release outside the BACK_OFF ring before the boa's capture and every escort docking with no kill; no saved, hashed or snapshot field was added.</done>
</task>

<task type="auto">
  <name>Task 2: Record the restored release in FIDELITY.md, PROJECT.md, CHANGELOG.md and the group writer's header</name>
  <files>FIDELITY.md, .planning/PROJECT.md, CHANGELOG.md, src/sim/world/group-members.ts</files>
  <read_first>
    - FIDELITY.md lines 135 (E-301 row), 270 (E-206 row), 330 (E-265 row), 335 (E-300 row); read these long lines with a fold, for example sed -n 330p FIDELITY.md piped to fold -w 300
    - .planning/PROJECT.md lines 402 (row "NPC docking stand-in (Phase 23, D-01)") and 410 (row "Priority AI recorded cuts and divergences of the trader and escort reach (Phase 23, AI-13, plan 23-25)"), folded the same way
    - CHANGELOG.md lines 1-140 (the [Unreleased] Changed group starts at line 97)
    - src/sim/world/group-members.ts lines 26-45
    - tests/sim/ai/priority/residuals.ts (the escort/escort-dock pins Task 1 measured, if any) and the measured release distance from Task 1's scenario
  </read_first>
  <action>
All four files are English only. Table rows stay one line each, with no `|` inside a cell. In a divergence's Fidelity cell add no new double-quoted string: the contract (`tests/contract/fidelity.test.ts:405-415`) takes the first one as the PROJECT.md row; use backticks or plain words instead. FIDELITY ids are not added (the phase 25 work allocates them); these are amendments.

1. Measure the release distance for the E-265 clause first: with a scratch script under `/tmp/261209-mow/` mounted into the container (`docker compose run --rm -v /tmp/261209-mow:/scratch test npx vitest run /scratch/...`, never a file in the repository), or by reading the value the Task 1 scenario computes, record the boa's distance from the station centre at the release in the epoch-25 Lave twin, rounded to 10 m.
2. FIDELITY.md, row E-265 ("NPC docking stand-in (D-01)"): in the Fidelity cell, delete from the list of what the stand-in replaces the item that names the escort release and its engine call. After that list, add a clause (CONTEXT "Trigger"): escort release on clearance is Oolite's since quick task 261209-mow (owner decision 2026-12-09): a mother whose escort group holds more than herself releases her escorts (`dockEscorts`, `ShipEntity.m:12104-12136`) on an `APPROACH_COORDINATES` answer with `docking_stage >= 2` (`oolite-priorityai.js:2995-3008`), each escort getting `escortDock` at once with its delay as the value (the handler ignores it, `:6081-6084`); because the stand-in drops the holding lanes, its first `APPROACH_COORDINATES` is stage 4, so the release comes at the mother's first on-axis answer (measured: the value from step 1 in the epoch-25 Lave scenario, `tests/sim/ai/scenarios/escort.scenario.test.ts`), where Oolite releases at stage 2 after the stage-1 holding point about 3 km out (`DockEntity.m:405-416`, `:493`); the faithful queue (WORLD-13) restores that timing with no AI change; escorts now fly the corridor beside their mother, which E-343's missing `id_lock` leaves unqueued. Keep `PROJECT.md: "NPC docking stand-in (Phase 23, D-01)"` as the cell's first double-quoted string.
3. FIDELITY.md, row E-301: replace its last sentence about escort release on docking clearance (it currently says the release is the stand-in's) with: escort release on docking clearance is ported since quick task 261209-mow (timing: row NPC docking stand-in (D-01)); what differs is point (3)'s merge: for a mother whose escort group is apart from her group (a patrol leader, `addedAsGroup`), Oolite's `setGroup:nil` (`ShipEntity.m:12119-12120`) takes the released escort out of the escort group only, and her group still lists it (`:11959-11963`), where Wegolite's one `groupId` takes it out of both (`addGroupMember`); and for a mother who founded her group, Oolite's escort group is her group (`:11960-11961`), so its walk (`escortArray`, `:6035-6047`, `:12113-12114`) also releases plain members of that group and counts them in the `i * 3 + 1.5` index, where Wegolite's owner-derived scope (`escortIdsOf`, `src/sim/world/escort-order.ts:49-60`) releases only her escorts; that second difference is the founder half of the merge, so record it as one sentence in row E-206 (with the quick task's id) rather than in E-301.
4. FIDELITY.md, row E-300: delete the sentence that calls the escort-dock clearance think the one excluded think. If Task 1 pinned escort-dock residuals, add them to list (2), the FIFO passes for other ships, in the row's style: `escort/escort-dock` at tick 273, 1 to 2 and 1 to 3 `escortDock` (the release, `dockEscorts`); if it pinned none, say the fixture replays whole with none.
5. .planning/PROJECT.md, row "NPC docking stand-in (Phase 23, D-01)" (keep the row name exactly, FIDELITY quotes it): delete the escort release item from its replaced list and add: amended 2026-12-09 (owner, quick task 261209-mow): the escort release on clearance is ported back as Oolite's `dockEscorts` on `APPROACH_COORDINATES` with `docking_stage >= 2`, because a Phase 25 soak death (escort 124, g0-s166, 25-15-SUMMARY) came from escorts left waiting near the station after their mother docked; with the stand-in's stage-4 first answer the release comes earlier and farther out than Oolite's stage-2 answer (FIDELITY E-265). Append to the outcome cell: escort release ported back by quick task 261209-mow (2026-12-09).
6. .planning/PROJECT.md, row "Priority AI recorded cuts and divergences of the trader and escort reach (Phase 23, AI-13, plan 23-25)": delete the cut item naming the escort release on docking clearance with E-265 and D-01, and add a short note that the release is ported since quick task 261209-mow.
7. CHANGELOG.md, `## [Unreleased]` then `### Changed`: add one player-facing entry: escorts leave their mother and dock on their own as soon as the station clears her approach, as in Oolite, instead of waiting near the station until she has docked.
8. src/sim/world/group-members.ts header (lines 30-41): the leave half now has a second caller, `dockEscortsFor` (`./requests.ts`, the engine's `dockEscorts`, `ShipEntity.m:12105-12135`); remove `dockEscorts` from the engine leaves that have no caller today and keep the others (`abandonShip`, the scan-class check).
9. Run the verify block; fix any contract or prettier finding. Commit the four files by name: `docs(261209-mow): record the restored escort release at docking`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  </action>
  <verify>
    <automated>docker compose run --rm test npx vitest run tests/contract/fidelity.test.ts && docker compose run --rm lint</automated>
    <automated>test "$(rg -c -F 'escort release on clearance (`dockEscorts`)' FIDELITY.md || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F 'escort release on clearance (`dockEscorts`)' .planning/PROJECT.md || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F "Escort release on docking clearance is the D-01 stand-in's" FIDELITY.md || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F 's clearance think is the one excluded think' FIDELITY.md || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F 'escort release on docking clearance (`dockEscorts`, E-265, D-01)' .planning/PROJECT.md || echo 0)" = 0  # [HEAD=1 EXPECT==0]</automated>
    <automated>test "$(rg -c -F '261209-mow' FIDELITY.md || echo 0)" -ge 2  # [HEAD=0 EXPECT>=2]</automated>
    <automated>test "$(rg -c -F '261209-mow' .planning/PROJECT.md || echo 0)" -ge 2  # [HEAD=0 EXPECT>=2]</automated>
    <automated>test "$(rg -c -F 'dock on their own' CHANGELOG.md || echo 0)" -ge 1  # [HEAD=0 EXPECT>=1]</automated>
    <automated>test "$(rg -c -F 'dockEscortsFor' src/sim/world/group-members.ts || echo 0)" -ge 1  # [HEAD=0 EXPECT>=1]</automated>
    <automated>test "$(rg -F '| E-206 ' FIDELITY.md | rg -c -F '261209-mow' || echo 0)" = 1  # [HEAD=0 EXPECT==1] (the E-206 row names the quick task)</automated>
  </verify>
  <done>E-265 records the release as Oolite's with its earlier timing and keeps its PROJECT.md quote first; E-301 records the two-group residual; E-206 records the founder half (owner-derived release scope) with the quick task's id; E-300 has no excluded escort-dock think; both PROJECT.md rows record the 2026-12-09 reversal; CHANGELOG has the player entry; the group writer's header names its new caller; the fidelity contract and lint pass.</done>
</task>

<task type="auto">
  <name>Task 3: Remote evidence (twin hashes, full suite, both acceptance runs, the twin browser specs, one soak reading) and the SUMMARY</name>
  <files>tests/app/session/tick-parity.test.ts, tests/e2e/traffic.spec.ts, .planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-SUMMARY.md</files>
  <precondition>~/.claude/scripts/wegolite-remote-run.sh exists and the remote test machine answers (it syncs the committed HEAD only, so Tasks 1 and 2 are committed first)</precondition>
  <read_first>
    - tests/app/session/tick-parity.test.ts (around line 763, POPULATED_AI_HASH and its pin tick) and tests/e2e/traffic.spec.ts (around line 474)
    - .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md sections "The twin re-pin" and "Open: the soak" (the baseline: reading 1 had d28OutsideShape 1, sidewinder escort 124 of docking trader 121 dying at tick 408768)
    - tests/measure/soak.measure.ts lines 1-60 (frozen header; do not edit the file) and 1095-1165 (the SOAK-REPORT and SOAK-SUMMARY lines and the pass rules)
  </read_first>
  <action>
Run every remote job one after another, never two at once (the soak must run alone on the machine). Any failure not covered by step 1's standing approval is a stop: report the failing test, the value and the measured cause to the orchestrator as a question; do not change a threshold, a detector, the soak file or a disputed value.

1. Twin hashes. Run `docker compose run --rm test npx vitest run tests/app/session/tick-parity.test.ts` locally. If `POPULATED_AI_HASH` (or another twin hash or replay residual) moved, measure the cause (for example a world-text diff at the pin tick showing a mother with escorts that got her first `APPROACH_COORDINATES` before it), then run the browser twin on the remote (step 2b) on a commit that still carries the old pin to read the browser's value; re-pin in `tests/app/session/tick-parity.test.ts` and `tests/e2e/traffic.spec.ts` only when Node equals the browser and the cause is measured (standing approval for twin hashes), in a commit `test(261209-mow): re-pin the populated AI twin hash (cause: ...)` (load the `vitest` skill before touching the test), and write the old value, the new value and the cause into the SUMMARY. If nothing moved, these two files stay untouched.
2. On the remote, at the final committed HEAD (each through `~/.claude/scripts/wegolite-remote-run.sh`):
   a. `~/.claude/scripts/wegolite-remote-run.sh run --rm test` (the full unit suite);
   b. `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts tests/e2e/traffic.spec.ts"`;
   c. `~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance` (required: the change is under `src/sim/world/**`);
   d. `~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:collisions`;
   e. one soak reading, alone: `~/.claude/scripts/wegolite-remote-run.sh run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "reading run 1"` (about 10 minutes). From the `SOAK-REPORT` and `SOAK-SUMMARY` lines record `d28OutsideShape`, the destruction classes (the class-4 station-mouth count), whether escort 124 (or any released escort) is among the kills, the peak and the stepSim p99, and compare them with the 25-15 baseline. A failing soak check is reported in the SUMMARY with its numbers, not fixed in this task (CONTEXT "Specifics"; E-343 deaths may rise now that escorts fly the corridor beside their mother).
3. Write `.planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-SUMMARY.md` (English): the commits table (RED, GREEN, docs, any re-pin), the RED run's failing cases and reasons, the measured residual pins and their cause, the release distance, every command above with its snapshot sha, its result line and exit code, the twin-hash outcome, the soak numbers against the baseline, and the open items (any soak check still failing; the two-group residual recorded in E-301). Commit it with any re-pin files by name, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  </action>
  <verify>
    <automated>~/.claude/scripts/wegolite-remote-run.sh run --rm test && ~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts tests/e2e/traffic.spec.ts" && ~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance && ~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:collisions</automated>
    <automated>~/.claude/scripts/wegolite-remote-run.sh run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "reading run 1"  # evidence: record the exit code and the SOAK-REPORT line either way</automated>
    <automated>test -f .planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-SUMMARY.md && rg -q -F 'd28OutsideShape' .planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-SUMMARY.md</automated>
  </verify>
  <done>The full suite, both acceptance runs and the two twin browser specs pass on the remote at the final commit (any twin re-pin carries its measured cause and Node equals the browser); one soak reading 1 is recorded with d28OutsideShape, the class-4 count and escort 124's fate against the 25-15 baseline; the SUMMARY is committed.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| AI think to world (ShipControl) | A priority think asks the world to write; the control accepts only the live actor's id and bounded values |
| World to AI event queue | The release posts events to other ships; `postAiEvent` checks well-formedness and bounds the queue |
| Save and snapshot | Unchanged: no new field; group member order stays pristine-omit |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-261209-mow-01 | Tampering / Elevation | `ShipControl.dockEscorts` in `src/sim/world/control-impl.ts` | medium | mitigate | `actor(id)` guard: only the live actor releases its own escorts; the control test's not-the-actor and malformed-id cases pin that nothing is written |
| T-261209-mow-02 | Tampering | group member order (`memberOrder`) | medium | mitigate | `dockEscortsFor` writes group membership only through `addGroupMember`; `tests/guards/group-membership.test.ts` fails on any other write |
| T-261209-mow-03 | Denial of service | AI event queue | low | mitigate | One `escortDock` per live escort, once (the release clears ownership, so the clause cannot fire again); `n` is a bounded finite number; the queue's `MAX_AI_QUEUE_LENGTH` drops and counts any overflow |
| T-261209-mow-04 | Tampering | save, snapshot and hashes | low | accept | No new saved, hashed or sanitised field; a moved twin hash is re-pinned only with its cause measured and Node equal to the browser |
| T-261209-mow-SC | Tampering | npm/pip/cargo installs | low | accept | No package is installed by this plan; the package-legitimacy gate is not triggered |
</threat_model>

<verification>
- Task 1 targeted set, typecheck and lint pass locally (Docker); escort/escort-dock replays whole.
- Task 2 fidelity contract and lint pass; the documentation gates hold.
- Task 3: full suite, both acceptance runs and the twin browser specs pass on the remote at the final commit; the soak reading is recorded.
</verification>

<success_criteria>
- A docking mother releases her escorts at her first stage >= 2 `APPROACH_COORDINATES` answer, exactly as Oolite's clause reads, and the escorts dock on their own.
- The engine release copies the escort list, leaves groups through `addGroupMember` only, clears the mother as owner and posts `escortDock` with `n` = `i * 3 + 1.5`, with no new field.
- The oracle fixture escort/escort-dock replays whole; the populated twin shows the release outside the BACK_OFF ring and no escort death.
- FIDELITY E-265, E-300 and E-301, PROJECT.md's two rows and CHANGELOG record the change; the remote evidence and the soak numbers are in the SUMMARY.
</success_criteria>

<output>
Create `.planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-SUMMARY.md` when done
</output>
