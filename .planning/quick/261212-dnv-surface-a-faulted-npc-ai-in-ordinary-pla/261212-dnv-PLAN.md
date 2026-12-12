---
phase: quick-261212-dnv
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - src/app/session/ai-fault-log.ts
  - src/app/session/event-router.ts
  - src/app/session/context.ts
  - src/app/probe.ts
  - src/app/session/probe-publisher.ts
  - tests/app/session/event-router-ai-fault.test.ts
  - tests/app/session-order.test.ts
  - tests/app/session/probe-publisher.test.ts
  - tests/app/session/tick-parity.test.ts
  - tests/fixtures/probe-shape.json
  - .planning/PROJECT.md
  - CHANGELOG.md
autonomous: true
requirements: [v2.4-AUDIT-W-2]

estimate:
  tokens: 45000
  raw_tokens: 45000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "In ordinary play an aiFaulted event prints exactly one browser console warning per faulted entity per world. The warning starts with 'Wegolite:' and names the entity id, its role and ship spec key (or its static kind, or 'not in the live world'), the fault site and the world epoch"
    - "A repeated fault of the same entity in the same world, at any site, prints nothing more. A new world (launch, arrival, or an in-flight Continue or Load that resumes the same epoch) warns again for a reused id"
    - "window.__wegolite.sim.aiFaults equals the number of AI-fault warnings the page session printed, and is 0 when none were printed"
    - "aiFaulted reaches only the new aiFaultLog subscriber; every other event kind routes exactly as before"
    - "src/sim/** code is unchanged (one comment in src/sim/events.ts is corrected), so no world hash or twin hash moves"
    - "The per-world set of reported ids is admitted by a PROJECT.md Key Decisions row that states how it is cleared at every world boundary (the id-holder rule of the 'Entity id uniqueness is per world' row)"
  artifacts:
    - path: src/app/session/ai-fault-log.ts
      provides: "createAiFaultLog: the aiFaulted subscriber (the console line, the per-world no-repeat rule, the count)"
      contains: "createAiFaultLog"
    - path: tests/app/session/event-router-ai-fault.test.ts
      provides: "router-path behaviour tests: one warning per faulted entity per world, no repeat, the line's content"
      contains: "aiFaulted"
  key_links:
    - from: src/app/session/event-router.ts
      to: src/app/session/ai-fault-log.ts
      via: "createEventRouter installs createAiFaultLog(ctx) as aiFaultLog when no aiFaultLog is supplied; EVENT_KIND_SUBSCRIBER.aiFaulted is ['aiFaultLog']"
      pattern: "createAiFaultLog\\(ctx\\)"
    - from: src/app/session/ai-fault-log.ts
      to: src/app/session/context.ts
      via: "ctx.runtime.aiFaults goes up by one for each printed warning"
      pattern: "runtime\\.aiFaults"
    - from: src/app/session/probe-publisher.ts
      to: src/app/probe.ts
      via: "probe.sim.aiFaults is set from ctx.runtime.aiFaults (WegoliteSimProbe.aiFaults)"
      pattern: "aiFaults"
    - from: src/app/session/sim-driver.ts
      to: src/app/session/event-router.ts
      via: "router.dispatch(event) for every stepSim event (existing, unchanged); src/app/game-session.ts calls createEventRouter without aiFaultLog, so ordinary play gets the default subscriber"
      pattern: "router\\.dispatch"
---

<objective>
Surface a contained NPC AI fault in ordinary play (v2.4 milestone audit, fable integration WARNING W-2, owner approval 2026-12-12). Today `src/sim/world/step.ts` emits `aiFaulted` at three sites (the station responder near line 451, `think`/`event` near 894, `idleFallback` near 905), but the app router does not route it. A fault outside the 20 acceptance seeds therefore shows only as a ship gone idle.

Route `aiFaulted` to a new router-built subscriber, `aiFaultLog`. It prints one `Wegolite:` console warning per faulted entity per world, and the warning names the id, the role and ship spec key, the fault site and the world epoch. Expose the number of reports as `probe.sim.aiFaults`. Do not change `src/sim/**` code (the one stale comment in `src/sim/events.ts` is corrected), and move no world or twin hash.

Purpose: a faulted AI in a player's session, or in a guarded browser spec, becomes visible in the console and the probe. It no longer looks like an idle ship.
Output: `src/app/session/ai-fault-log.ts`, the router wiring, the probe field, the tests, the pinned order and probe-shape updates, a Key Decisions row and a CHANGELOG entry.

Scope note: the tracer (Task 1) carries the main deliverable, from the event through the real router's default wiring to the console. The probe count is an additive read of a session counter. It is Task 3, so no task touches more than about five source files.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@AGENTS.md
@src/app/session/event-router.ts
@src/app/session/probe-publisher.ts

Project rules that bind this plan (AGENTS.md, CLAUDE.local.md):
- Tests and builds run in Docker only. A green host run is not evidence. Run targeted tests, `typecheck` and `lint` locally in Docker. The full fast gate `verify` runs on the remote machine through `~/.claude/scripts/wegolite-remote-run.sh run --rm verify` after the final commit (the wrapper syncs the committed HEAD).
- Scratch reproductions live under `/tmp` and are mounted into the container. Never add scratch files to the repo.
- English only in every file. Keep changes surgical. Do not reformat unrelated code.
- The constraint is no code change under `src/sim/**`. The one exception (orchestrator decision, 2026-12-12): in `src/sim/events.ts`, the paragraph after `RESERVED_EVENT_KINDS` says "The app router does not route it (an unrouted kind is ignored)", which becomes untrue. Correct that sentence in Task 1 (comment only; it moves no hash) to say the app router routes `aiFaulted` to the console warning subscriber. The `git diff` guard against `src/sim` therefore allows exactly this comment change in `src/sim/events.ts` and nothing else.
- If the codebase-memory MCP is available, use it (project `wegolite`) before grepping. Its index is from 2026-12-10, so confirm against the files. Otherwise prefer `rg` over `grep`.

Interfaces the executor needs (read from the tree; do not re-derive):
- `src/sim/events.ts:47`: `AiFaultSite = "think" | "event" | "idleFallback"`. `src/sim/events.ts:332`: the `aiFaulted` variant of `SimEvent` has fields `kind: "aiFaulted"`, `id` (a plain number) and `site: AiFaultSite`. It carries no exception text by design. An event id is valid only for the world and tick that emitted it.
- `src/app/session/world-lifecycle.ts`: `WorldLifecycle` has `world: World | undefined`, `epoch: number`, `begin(marketSeed)` (bump epoch, new world), `resume(marketSeed)` (new world, SAME epoch: in-flight Continue/Load), `end()` and `resetForRestore(epoch?)`. `restoreWorldAnchor(lifecycle, savedEpoch, marketSeed, inFlight)` is the Load/Continue path. `createWorldLifecycle({ traffic: false })` builds a real lifecycle for tests.
- `src/sim/world/entity.ts`: the live `Entity` has `id`, `specKey: string` and `role: string` ("" when unset). `world.store.live` is the live array, which `commsSenderName` in event-router.ts reads with `.find`. `world.statics` is `readonly StaticEntity[]`, each with `id` and `kind` ("planet" | "sun" | "station" | "buoy"). The main station's id 3 is in `statics`, not in `live`.
- `src/sim/world/world.ts:1074`: `spawnEntity(world, init, tick)` returns a `SpawnResult`. `init` accepts `kind`, `specKey`, `scanClass`, `position`, `orientation`, `radius` and an optional `role`. Ids restart at 101 in every new world.
- Id-scope guard `tests/guards/entity-id-scope.test.ts`: no `.ts` file under `src` outside `src/sim` may import `src/sim/world/ids` or name the `EntityId` type (comments excepted). Tests may import `MAIN_STATION_ID` from `src/sim/world/ids.js`.
- PROJECT.md Key Decisions row "Entity id uniqueness is per world" (line 251): an id holder outside the world is admitted only together with a Key Decisions row that states how it is cleared at every world boundary.
- The browser console guard `tests/e2e/helpers/guards.ts`, used by `tests/e2e/core-loop.spec.ts` and `tests/e2e/sun-glare.spec.ts`, never allowlists a warning that contains "Wegolite".
- Router test helpers: `laveFixture()` from `tests/helpers/lave.ts` (`.system`), and `createSessionState({ system, saveStatus: "absent", saveSkipReason: "" })` from `src/app/session/context.ts`.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Tracer: one faulted ship prints one console warning through the router's default wiring</name>
  <files>src/app/session/ai-fault-log.ts, src/app/session/event-router.ts, tests/app/session/event-router-ai-fault.test.ts, tests/app/session-order.test.ts</files>
  <read_first>src/app/session/event-router.ts (header lines 1-45, lines 95-231, lines 1247-1255 and 1428-1460, and `commsSenderName` near line 587 as the pattern for reading the live world at dispatch), tests/app/session-order.test.ts (lines 80-300: the EVENTS record and the pinned order and table tests), tests/app/session/event-router-scoop.test.ts (lines 55-95: how a router unit test builds ctx and quiet subscribers)</read_first>
  <behavior>
    - A real router built with createEventRouter and no aiFaultLog supplied receives one `aiFaulted` event (site "think") for a ship spawned in a real lifecycle world (role "police", spec key "viper", epoch 1). console.warn is then called exactly once with one string argument. The string starts with "Wegolite:" and contains `"think"`, `entity <the spawned id>`, `role police`, `ship viper` and `world epoch 1`.
    - Dispatching a different routed kind (for example torusEngaged) calls console.warn zero times. Paired with the case above, this shows the spy can see a call.
    - The pinned router tests show aiFaulted routed to aiFaultLog alone, 33 routed kinds, and aiFaultLog last in the dispatch order.
  </behavior>
  <action>
Load the `vitest` skill (Skill tool) before writing the tests. Apply the forced principle-test-behavior-not-implementation rule: assert what a developer reading the console observes (the line's parts and how many lines there are), not internal calls.

RED first. Create tests/app/session/event-router-ai-fault.test.ts with the SPDX header used by sibling tests and a short module doc (quick 261212-dnv, v2.4 audit W-2). Build the ctx with `createSessionState` and `laveFixture().system`. Set `ctx.core.worldLifecycle` to `createWorldLifecycle({ traffic: false })`, call `begin(<any finite seed>)` (epoch 1), and spawn one ship through `spawnEntity` with role "police" and spec key "viper". Build the router with `createEventRouter(ctx, {...})`, supplying quiet no-op functions for the five gameplay subscribers (stationFlow, damageFlow, hudMessages, dockFeedback, hyperspaceFlow) and NOT supplying aiFaultLog, so the test proves the router's default wiring, which is the wiring src/app/game-session.ts gets. Spy on console.warn with `vi.spyOn(console, "warn").mockImplementation(() => undefined)` and restore it in afterEach. Write the two behaviours above. Check the components with `toContain`, each as a delimited token as listed. Do not compare the whole line literally: only the parts are the contract. The "Wegolite:" prefix is part of the contract because the e2e console guard relies on it. Run the test and watch it fail.

GREEN. Create src/app/session/ai-fault-log.ts with the SPDX header and a module doc. The doc covers what the subscriber reports and why (v2.4 audit W-2: a fault otherwise shows only as an idle ship), that it never throws, and the id-holder note (completed in Task 2). Export the following.
- An `AiFaultLogDeps` interface with an optional `warn: (line: string) => void` that defaults to a function calling `console.warn(line)`.
- `createAiFaultLog(ctx: SessionState, deps?: AiFaultLogDeps)`. It returns `(event: SimEvent) => void`. Declare that function type locally rather than importing `EventSubscriber` from event-router.ts, because event-router.ts will import this module and the import must not form a cycle.

The subscriber does the following:
- It ignores every kind except `aiFaulted`. Narrow with an `if` on `event.kind`, the same way createWorldLifecycleFlow does.
- It reads `world = ctx.core.worldLifecycle?.world` and `epoch = ctx.core.worldLifecycle?.epoch ?? 0` at dispatch time.
- It builds the subject:
  - If `world.store.live` holds an entity with the event's id, the subject is `role <role>, ship <specKey>`, and an empty role reads `none`.
  - Otherwise, if `world.statics` holds the id, the subject is that static's `kind` (for example `station`).
  - Otherwise, including when no world exists, the subject is `not in the live world`.
- It prints one line through `warn` with exactly this template: Wegolite: NPC AI fault "<site>" on entity <id> (<subject>) in world epoch <epoch>
  - Example: Wegolite: NPC AI fault "think" on entity 101 (role police, ship viper) in world epoch 1

Never name the `EntityId` type and never import `src/sim/world/ids` in this module (the id-scope guard). Treat the event id as a plain number. Every read uses optional access, so the function cannot throw.

Wire it in src/app/session/event-router.ts:
- Import createAiFaultLog.
- Append "aiFaultLog" as the eighth and last entry of EVENT_SUBSCRIBER_ORDER.
- Add "aiFaultLog" to the names that GameplaySubscriberName excludes, so no existing caller or test must supply it.
- Append "aiFaulted" to ROUTED_EVENT_KINDS with a one-line comment naming quick 261212-dnv (v2.4 audit W-2), and add `aiFaulted: ["aiFaultLog"]` to EVENT_KIND_SUBSCRIBER.
- Add an optional `aiFaultLog` member to EventRouterSubscribers, documented like worldLifecycle and deathFlow (optional, for a test that records it).
- In createEventRouter, install `subscribers.aiFaultLog ?? createAiFaultLog(ctx)`.
- Update the file header: add a short paragraph for aiFaultLog (quick 261212-dnv); change "the seventh and last subscriber" so deathFlow is the seventh and aiFaultLog the eighth and last; change "32 routed kinds" to 33.

Update the pins in tests/app/session-order.test.ts:
- Add "aiFaultLog" at the end of the pinned order, in both the array and the test title.
- Add `aiFaulted: ["aiFaultLog"]` to the literal table.
- Change 32 to 33 in the title and in toHaveLength.
- Add an `aiFaulted` entry to the EVENTS record (for example id 101, site "think").
- Add `aiFaultLog: record("aiFaultLog")` to the subscriber object in "offers each of the routed kinds to exactly the subscribers its table entry names".
Leave every other routing entry unchanged.
  </action>
  <verify>
    <automated>docker compose run --rm -T test npx vitest run tests/app/session/event-router-ai-fault.test.ts tests/app/session-order.test.ts tests/guards/entity-id-scope.test.ts && docker compose run --rm -T typecheck</automated>
    <automated>rg -c 'aiFaulted' src/app/session/event-router.ts # [HEAD=0 EXPECT>=2 @bd928525]</automated>
  </verify>
  <done>The new test file and the updated session-order pins pass in Docker. The id-scope guard passes unchanged. Typecheck is clean. A faulted ship produces exactly one "Wegolite:" warning with the id, role, ship, site and epoch, and other kinds produce none. The task is committed.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: No flooding: one warning per entity per world, a new world may warn again, and the id-holder Key Decision</name>
  <files>src/app/session/ai-fault-log.ts, tests/app/session/event-router-ai-fault.test.ts, .planning/PROJECT.md</files>
  <read_first>src/app/session/world-lifecycle.ts (lines 99-242: begin, resume, end, resetForRestore, restoreWorldAnchor), .planning/PROJECT.md line 251 (the "Entity id uniqueness is per world" row) and line 291 (the ident target id-holder row, as the precedent wording)</read_first>
  <behavior>
    - The same entity faults again in the same world, once with site "think" and once with site "idleFallback". The total stays one warning.
    - A second entity faults in the same world. That gives exactly one more warning, naming its id.
    - New world by end() and begin() (epoch 2). A ship spawned again gets id 101 and faults, which warns again, and the line says `world epoch 2`.
    - Same-epoch new world: `restoreWorldAnchor(lifecycle, lifecycle.epoch, seed, true)` resumes without a bump, as an in-flight Load or Continue does. A fault on the reused id warns again. This case proves the rule is per world, not per epoch.
    - The main station faults (MAIN_STATION_ID, site "event"). One warning with `entity 3` and `(station)`.
    - An id that is in neither the live list nor the statics faults. The warning names `not in the live world`. With no world at all (after end()), a single fault still prints one warning with `not in the live world` and does not throw.
  </behavior>
  <action>
Load the `vitest` skill before writing the tests.

RED. Add the behaviours above to tests/app/session/event-router-ai-fault.test.ts, using the same router and spy setup as Task 1. Count warnings with toHaveBeenCalledTimes, and check line parts with toContain on the specific call. Derive the expected ids from the spawn results and from the rule that ids restart at 101 per world, never from the code under test. Do not pin how a fault with no live world is de-duplicated (two such faults may each print). Pin only that one prints and nothing throws. Run the tests: the repeat cases must fail against Task 1's subscriber, which warns on every event.

GREEN. In src/app/session/ai-fault-log.ts, keep the ids already reported in a closure-held `WeakMap` that maps each `World` object (type-only import from src/sim/world/world.ts) to a `Set<number>`.
- When a world is live, take or create its set. Return without printing if the id is already in the set; otherwise add it and print.
- When no world is live, print and remember nothing.
Because the key is the World object, every new world (launch, arrival, in-flight Continue or Load, including a same-epoch resume) starts with an empty set. The old world's set is collected together with its world, and nothing holds a world alive. Do NOT key the rule by epoch: resume keeps the epoch while it builds a new world. Complete the module doc's id-holder note: the holder is per World object, ids are compared only with events of the world live at the dispatch, and the console line names the id together with its world epoch.

Then add one Key Decisions row to .planning/PROJECT.md, appended as the last row of the Key Decisions table (after the row that starts "| The repop test flag (Phase 26) |", before the blank line and "## Evolution"). Use the three-column format `| Decision | Rationale | Outcome |`.
- Decision column: "The AI-fault console line and its per-world holder of reported ids (quick 261212-dnv; v2.4 audit W-2, owner approval 2026-12-12)".
- Rationale column: write it in plain English and say the following.
  - `aiFaulted` is routed to the router-built `aiFaultLog` subscriber (`src/app/session/ai-fault-log.ts`). It prints one `Wegolite:` console warning per faulted entity per world, naming the id beside its world epoch, the role and ship spec key (or the static kind) and the fault site, and counts the reports for `probe.sim.aiFaults`.
  - This is the admission that the "Entity id uniqueness is per world" row requires of an id holder outside the world. The reported ids sit in a WeakMap keyed by the World object, so a launch, an arrival and an in-flight Continue or Load (a same-epoch resume included) each start empty, and the old set goes with its world.
  - An id is only compared with ids of events from the world live at the dispatch, and is never read against another world's store.
  - The console line is diagnostic text that nothing reads back. The owner's approval of W-2 asked for the id in it, and the line pairs the id with its epoch so a reader cannot take it for the same number in another world.
  - With no live world the line says "not in the live world" and nothing is held.
  - The guard `tests/guards/entity-id-scope.test.ts` stays unchanged.
  - No `src/sim` code change (only the corrected comment in `src/sim/events.ts`) and no hash change.
  - Reversibility: cheap.
- Outcome column: "✓ quick 261212-dnv".
Use Edit (scoped), never Write, on PROJECT.md.
  </action>
  <verify>
    <automated>docker compose run --rm -T test npx vitest run tests/app/session/event-router-ai-fault.test.ts tests/guards/entity-id-scope.test.ts</automated>
    <automated>rg -c 'quick 261212-dnv' .planning/PROJECT.md # [HEAD=0 EXPECT>=1 @bd928525]</automated>
  </verify>
  <done>Every behaviour above passes in Docker, and the repeat cases failed before the WeakMap rule. The id-scope guard passes unchanged. PROJECT.md has the id-holder row as the last Key Decisions row. The task is committed.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Fault count on the probe (probe.sim.aiFaults), pinned probe shapes, and the CHANGELOG entry</name>
  <files>src/app/session/context.ts, src/app/session/ai-fault-log.ts, src/app/probe.ts, src/app/session/probe-publisher.ts, tests/app/session/probe-publisher.test.ts, tests/app/session/tick-parity.test.ts, tests/fixtures/probe-shape.json, CHANGELOG.md</files>
  <read_first>src/app/probe.ts (lines 398-421, WegoliteSimProbe), src/app/session/probe-publisher.ts (lines 590-604, the probe.sim block), src/app/session/context.ts (lines 347-402 SessionRuntime and lines 561-593 its initial values), tests/app/session/probe-publisher.test.ts (lines 79-150, the harness), tests/app/session/tick-parity.test.ts (lines 1795-1870, the probe.sim pins), CHANGELOG.md (lines 1-12 and the end of the Unreleased "### Added" list before "### Changed" at line 111)</read_first>
  <behavior>
    - With a flight state and no faults, updateProbe publishes `probe.sim.aiFaults` equal to 0.
    - The publisher harness from tests/app/session/probe-publisher.test.ts is driven with a real lifecycle world and a real router (createEventRouter, quiet gameplay subscribers, console.warn spied and silenced). Fault one ship twice and the main station once, then call updateProbe. `probe.sim.aiFaults` is 2, which equals the number of console.warn calls.
    - The existing exact `probe.sim` pins in tick-parity still describe the whole object, now with `aiFaults: 0`.
  </behavior>
  <action>
Load the `vitest` skill before writing the tests.

RED. In tests/app/session/probe-publisher.test.ts, add a describe "probe.sim.aiFaults (quick 261212-dnv)" with the behaviours above. Use the file's `harness()`, set `ctx.core.state = initFlightState(layout)`, add a real `createWorldLifecycle({ traffic: false })` with begin, and add `vi` to the vitest import. In tests/app/session/tick-parity.test.ts, add `aiFaults: 0` to the two exact `toEqual` pins of `probe.sim`, and `aiFaults: -1` to the literal assigned to `s.probe.sim` in the mutation test. Find them with `rg -n "worldLive" tests/app/session/tick-parity.test.ts`. Run the tests and watch them fail.

GREEN:
- src/app/session/context.ts: add `aiFaults: number` to SessionRuntime. Document it as the number of NPC AI-fault warnings the session printed (one per faulted entity per world), summed over the page session and never reset by a dock, a jump or a Load; the probe publishes it as `probe.sim.aiFaults`. Initialise it to 0 in createSessionState.
- src/app/session/ai-fault-log.ts: add one to `ctx.runtime.aiFaults` for each printed warning only, never for a suppressed repeat, so the probe and the console agree.
- src/app/probe.ts: add `aiFaults: number` to WegoliteSimProbe with a doc comment. It is the count above and a primitive, consistent with the interface's "no reference into the world" note.
- src/app/session/probe-publisher.ts: publish `aiFaults: ctx.runtime.aiFaults` inside the existing `probe.sim` object literal. The publisher stays stateless.

Probe-shape fixture: in tests/fixtures/probe-shape.json, add `"aiFaults": "number",` as the first key of each of the six `"sim": {` blocks (the comparator sorts keys, so "aiFaults" first matches code-unit order). This is a hand edit, as plan 25-17 did for npcFlashers. Do NOT run the spec's WEGOLITE_PROBE_SHAPE_WRITE mode. The browser spec tests/e2e/probe-shape.spec.ts is in the remote `verify` fast subset and checks this edit there.

CHANGELOG decision: add one entry. AGENTS.md lets an internal-only change be omitted "unless they affect contributors or released behaviour", and this one does both. The production bundle gains a console warning, and the browser console guard (tests/e2e/helpers/guards.ts) never allowlists a `Wegolite` warning, so an AI fault now fails a guarded browser spec. The Unreleased sections already list contributor-facing entries (the "The e2e loop is faster" and "Guard tests now lint their probes" entries). The player sees nothing in play.

Append the entry at the end of the `## [Unreleased]` `### Added` list (just before `### Changed`), wrapped like its neighbours, and say in plain English:
- an NPC whose AI fails no longer goes quiet unnoticed;
- the browser console shows one "Wegolite: NPC AI fault ..." warning per ship per world, naming the entity, its role and ship, the fault site and the world epoch;
- the page probe counts these warnings as `sim.aiFaults`;
- a browser spec that guards the console now fails on such a fault.
Record this reasoning in the SUMMARY.
  </action>
  <verify>
    <automated>docker compose run --rm -T test npx vitest run tests/app/session/probe-publisher.test.ts tests/app/session/tick-parity.test.ts tests/app/probe-shape-compare.test.ts tests/app/session/event-router-ai-fault.test.ts tests/app/session-order.test.ts tests/guards/entity-id-scope.test.ts && docker compose run --rm -T typecheck && docker compose run --rm -T lint</automated>
    <automated>docker compose run --rm -T test node -e "const f=require('./tests/fixtures/probe-shape.json'); const n=Object.values(f).filter(s=>s&&s.sim&&s.sim.aiFaults==='number').length; if(n!==6){console.error('sim blocks with aiFaults: '+n);process.exit(1)}" # [HEAD=0 EXPECT==6 @bd928525]</automated>
    <automated>rg -c 'aiFaults' src/app/session/probe-publisher.ts # [HEAD=0 EXPECT>=1 @bd928525]</automated>
    <automated>test "$(git diff --name-only bd928525 -- src/sim)" = "src/sim/events.ts" && test -z "$(git diff -U0 bd928525 -- src/sim/events.ts | rg '^[+-][^+-]' | rg -v '^[+-]\s*(//|\*|/\*)')" # [GUARD: only src/sim/events.ts changed under src/sim, and only comment lines]</automated>
  </verify>
  <done>The probe count test, the updated tick-parity pins, the probe-shape comparator test, the router tests and the id-scope guard pass in Docker. Typecheck and lint are clean. All six fixture sim blocks carry aiFaults. src/sim has no diff against bd928525. The CHANGELOG entry is present. The task is committed.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| sim events → app router | `aiFaulted` payloads (id and site) cross from the deterministic sim into app code that writes to the console and the probe |
| app → page (window.__wegolite, console) | the page and its scripts can read the console and read or write the probe object |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-dnv-01 | Denial of service | aiFaultLog console output | low | mitigate | One warning per entity per world (WeakMap keyed by World, Set of ids). The `idleFallback` site, which can repeat on every think, cannot flood the console. Pinned by the Task 2 repeat tests. |
| T-dnv-02 | Information disclosure | the console line | low | mitigate | The line carries only the event's id and site, the compiled role and spec key, and the epoch. The event carries no exception text (src/sim/events.ts), and the subscriber adds none. |
| T-dnv-03 | Tampering (id scope, D-06) | the holder of reported ids | medium | mitigate | The holder is keyed by the World object, so a new world means an empty set. An id is compared only with events of the world live at the dispatch, and never read against another store. A Key Decisions row is added (Task 2). The id-scope guard runs in every task's verify, unchanged. |
| T-dnv-04 | Tampering | probe.sim.aiFaults | low | mitigate | It is a fresh primitive copied from ctx.runtime.aiFaults on every updateProbe. A page write to probe.sim changes no session state (the existing tick-parity mutation test, extended with aiFaults). |
| T-dnv-05 | Denial of service | aiFaultLog inside router.dispatch | medium | mitigate | The subscriber is total. All reads use optional access and nothing can throw, so a diagnostic cannot abort the frame's dispatch. The no-world and absent-entity cases are tested (Task 2). |
| T-dnv-06 | Repudiation | browser console guard | low | accept | A `Wegolite` warning is never allowlisted, so a real AI fault in a guarded browser spec fails it. This is the intended surfacing, not a regression to work around. |
| T-dnv-SC | Tampering | npm/pip/cargo installs | low | accept | This plan installs no package. No legitimacy checkpoint is needed. |
</threat_model>

<verification>
1. Local, in Docker: `docker compose run --rm -T test npx vitest run tests/app/session/event-router-ai-fault.test.ts tests/app/session-order.test.ts tests/app/session/probe-publisher.test.ts tests/app/session/tick-parity.test.ts tests/app/probe-shape-compare.test.ts tests/guards/entity-id-scope.test.ts`, then `docker compose run --rm -T typecheck` and `docker compose run --rm -T lint`.
2. Under `src/sim` only `src/sim/events.ts` differs from bd928525, and only in comment lines: no sim code change, so no world or twin hash can move.
3. After the final task commit, run the remote fast gate with `~/.claude/scripts/wegolite-remote-run.sh run --rm verify`. It syncs the committed HEAD and runs the full unit suite (twin hashes included) and the e2e smoke subset (tests/e2e/probe-shape.spec.ts checks the fixture edit). If a browser spec fails on a "Wegolite: NPC AI fault" warning, this change has surfaced a real AI fault. Do not allowlist it (the guard refuses Wegolite warnings by design). Stop and report the line and the spec.
4. No `verify-full` and no 20-seed acceptance rerun: nothing under src/sim/npc, src/sim/world or src/sim/combat changes (AGENTS.md gate choice by change type).
</verification>

<success_criteria>
- `aiFaulted` is routed to `aiFaultLog` alone. createEventRouter installs it by default, so ordinary play (src/app/game-session.ts) reports faults with no facade change.
- One console warning per faulted entity per world, with the "Wegolite:" prefix, the id, the role and ship (or the static kind, or "not in the live world"), the site and the world epoch. A repeat stays silent, and a new world, including a same-epoch resume, may warn again.
- `probe.sim.aiFaults` equals the number of warnings printed. The probe-shape fixture and the tick-parity pins include it.
- PROJECT.md has the id-holder Key Decisions row. CHANGELOG.md Unreleased "Added" has the contributor-facing entry, and the reasoning is in the SUMMARY.
- src/sim/** code is unchanged; the only change there is the corrected comment in `src/sim/events.ts`.
- Local targeted tests, typecheck and lint pass in Docker, and the remote `verify` passes on the committed HEAD.
</success_criteria>

<output>
Create `.planning/quick/261212-dnv-surface-a-faulted-npc-ai-in-ordinary-pla/261212-dnv-SUMMARY.md` when done. Include: the files changed, the line template as shipped, the CHANGELOG decision and why, the remote verify result (command, HEAD, pass or fail), and the corrected src/sim/events.ts comment.
</output>
