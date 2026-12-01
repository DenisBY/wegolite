# Phase 23: Priority AI, Traders and Pirates - Research

**Researched:** 2026-12-01
**Domain:** Hand port of Oolite's JavaScript priority AI (`oolite-priorityai.js` + six role AIs) into the pure, deterministic `src/sim/` core; NPC departure/launch stand-in; NPC fire (fore and aft), fuel injection, comms
**Confidence:** HIGH for the Oolite inventory and the Wegolite seams (read from source this session); MEDIUM for plan sizing and the measurement outcomes (not yet measured)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Departures and launches (the D3 / WORLD-09 stand-in)
- **D-01: Docking flies into the slot.** A docking NPC does not take Oolite's station queue or docking coordinates
  (D2/D3 keep the station minimal). It flies to the slot axis in front of the dock and matches the station's roll. It
  then flies in along the axis and is removed through `retireShip` once it is 90 % inside, as Oolite's
  `pullInShipIfPermitted:` does (`DockEntity.m:726-771`). The docking corridor exempts it from the station collider
  (Phase 22.2). The FIDELITY row records what the stand-in replaces: the queue, `requestDockingInstructions`, the
  `HOLD_POSITION`, `TRY_AGAIN_LATER` and `APPROACH_COORDINATES` stages, and escort release on clearance. The AI side of
  `behaviourDockWithStation` is ported. The stand-in answers its instructions through one seam that a later faithful
  station port can replace. — **Reversibility:** reversible: one seam by design.
- **D-02: Jumping out happens where the AI decides.** Traders and pirates jump where Oolite's ported tree sends them
  (`templateWitchspaceJumpOutbound` / `templateWitchspaceJumpAnywhere`, `behaviourEnterWitchspace`): after leaving the
  station vicinity and once their escorts are in flight, wherever they are not mass-locked. They are not routed to the
  witchpoint. The stand-in only performs the exit (removal through `retireShip`, with escorts following as Oolite's
  group rules say). The owner approves the wording change: WORLD-09 and Phase 23 success criterion 2 drop
  "at the witchpoint" (ROADMAP.md, REQUIREMENTS.md). The first plan makes that edit, citing this decision. Followable
  wormholes for the player are a new capability (deferred). Jump rings and flash are deferred too (D-12). Until then a
  FIDELITY row records that a jumping NPC simply disappears. — **Reversibility:** reversible.
- **D-03: Landing works as in Oolite.** `behaviourLandOnPlanet` and `behaviour_land_on_planet` (`ShipEntity.m:4966-4990`)
  are ported: quarter max speed, turn tail to the planet, back into it, and removal through `retireShip` when
  `distance + collisionRadius < planet radius` (`landOnPlanet`, `ShipEntity.m:12219-12233`). This is a geometry test,
  so it needs no planet collision system. The player's planet and sun collision stays in its own todo. Pirates reach it
  through `templateReturnToBaseOrPlanet`.
- **D-04: A launching ship starts inside the slot.** It appears inside the dock slot and flies out along the slot axis
  with the station's roll, as Oolite's launched ships do. The corridor exemption covers it. A launch waits while the
  slot is occupied (by the player or another ship). In this phase a Vitest scenario through the stand-in proves the
  launch (no ordinary-play consumer until Phases 25 and 26, as ROADMAP says). Where repopulation's planet launches
  place ships is Phase 26's question.

#### Debris, the entity cap and the explosion divergences
- **D-05: Measure the cap first, then raise it if needed.** Pods and plates still never expire, as in Oolite (D16-06).
  Before the phase pins its fight goldens, a long anarchy soak with AI fights (traffic on, the largest anarchy) measures
  the peak live entity count. If the peak reaches about 200 of 256, raise `MAX_ENTITIES` to 512 without a further owner
  question, provided the measured per-tick cost stays within budget. Record the raise as a Key Decisions row, re-derive
  the `limits.ts` bounds tied to it and add a FIDELITY note. Otherwise 256 stays, and the measurement is recorded. If
  512 misses the per-tick budget, stop and bring the numbers to the owner. Never shrink traffic, and never expire pods.
  — **Reversibility:** costly: the cap feeds `limits.ts`, the debris gates (0.95 / 0.50 of the cap), the population
  reserve and the snapshot bounds.
- **D-06: E-150 is ported.** A wreck that burns down to zero energy explodes through Oolite's `getDestroyedBy` path with
  the blast's momentum (`ShipEntity.m:11690-11697`, `8123-8126`). It credits no kill and pays no bounty. It lands before
  the fight goldens are pinned. The FIDELITY E-150 row closes, and the todo `2026-11-20-divergence-e150-burnt-out-wreck-blast.md`
  moves to completed.
- **D-07: E-147 stays a divergence.** A launching player is not pushed by a blast. Wegolite's launch is scripted (E-113),
  and a push could drive the player into the slot walls on a rare event. The FIDELITY E-147 row is amended with this
  reason, and reviewer models check it under the fidelity rule. The todo
  `2026-11-20-divergence-e147-blast-launching-player.md` closes as "kept".
- **D-08: New snapshot fields go into v5 as an amendment.** If the phase needs a new hashed field (for example an NPC
  scoop state or the player's "marked for fines" flag), it is added inside v5 as a superset-compatible amendment:
  pristine-omit hashing, a parser that only widens, and a Key Decisions row, as Phase 22 D-11 did. The save bump stays
  Phase 24's. These fields will probably not be needed before Phases 24 and 25.

#### Comms on the HUD
- **D-09: Comms work as in Oolite, and a flood is measured.** Port the `communicate` throttle as is (priority 2: none
  within 10 s of the last send; priority 3: none within 10 s of a send or a receive; priority 4: 60 s;
  `oolite-priorityai.js:339-380`). Port scanner-range delivery to the player (`SCANNER_MAX_RANGE`,
  `ShipEntity.m:12365-12400`) and the display as `"<displayName>:\n <text>"` for 4.5 s (`PlayerEntity.m:10440-10448`)
  in the existing 10-row message area (`src/render/hud/messages.ts`). The roadmap's M9 note about a single 4 s FIFO is
  outdated: the area has had Oolite's ten rows since quick task 261117-pij. Add no cap of Wegolite's own. A scenario in
  the largest anarchy counts messages per minute. Only a measured flood goes back to the owner, with numbers. The text
  is expanded in the UI only, as already decided. The word-wrap todo is folded by the roadmap, because the pirate
  demand is longer than the 60-character clamp.
- **D-10: Oolite's comm log comes later.** The comm log window (`comm_log_gui`, `hud.plist:381-390`) is not part of this
  phase. The plan that ports comms adds a FIDELITY row for its absence and a todo for the later port.

#### Phase boundaries
- **D-11: Exhaust plumes leave this phase.** Engine exhaust plumes are removed from Phase 23's implied work. The todo
  `2026-12-01-ship-exhaust-plumes.md` stays pending for a separate small task or render phase. The first plan removes the
  bullet from ROADMAP.md Phase 23, citing this decision.
- **D-12: NPC jump rings are deferred.** The rings and flash of an NPC entering witchspace stay in
  `2026-12-01-hyperspace-break-pattern-and-jump-rings.md`, with the player's arrival tunnel. This phase still emits the
  sim event that a later render effect needs ("ship X left by witchspace at position P"), and a FIDELITY row records
  that the effect is missing.
- **D-13: `shipTargetLost` narrows to Oolite's behaviour.** The owner approves narrowing the kill-time notification:
  Oolite tells the killer through `noteTargetDestroyed` only when the victim was its primary target, and tells third
  parties one update later through `noteLostTargetAndGoIdle`. The owner also approves the matching edit of Phase 15
  success criterion 1 (`.planning/milestones/v2.3-ROADMAP.md`, Phase 15, criterion 1: "any ship that had it as a target
  is told of it by an AI event delivered before the tick ends"). The plan that adds the second `onEvent` handler makes the
  edit, citing this decision, and follows the todo `2026-11-18-narrow-kill-time-ship-target-lost.md`: decide the
  recipients, test exactly one `shipTargetLost` per holder, keep `flight-script` idempotent, and raise
  `MAX_ON_EVENT_HANDLERS` in the same commit. `retireShip`'s holder notification follows the same rule. —
  **Reversibility:** costly: it changes an archived criterion and the kill path's event timing.
- **D-14: The planner decides whether to split the phase.** After research sizes the phase, the planner may move the
  pirates, ordinary-play fire, aft lasers and fuel injection into an inserted Phase 23.1, as Phase 22.2 D-07 allowed.
  If it splits, it updates ROADMAP.md in the same change.

#### Folded Todos (must include)
- `2026-11-18-narrow-kill-time-ship-target-lost.md`: its tripwire `on-event-handlers` fires on the priority AI's
  `onEvent`. Owner approval in D-13.
- `2026-11-25-missiles-and-ecm.md`: the zero-missiles guard named in CBT-19 (`tests/guards/npc-missiles-tripwire.test.ts`
  exists). Missiles themselves stay v2.5 (D16).
- `2026-11-17-skip-shiphit-for-a-doomed-target.md` and `2026-11-19-player-ident-lock-in-target-targets-self.md`:
  `resolves_phase: 23`.
- `2026-11-20-hud-message-word-wrap-like-oolite.md`: folded by the owner on 2026-11-28. The pirate demand
  (`descriptions.plist:653`) trips `hud-message-length`. It also covers the real ship name in the jump-blocked line.
- `2026-11-20-divergence-e147-blast-launching-player.md` (kept, D-07) and `2026-11-20-divergence-e150-burnt-out-wreck-blast.md`
  (ported, D-06).
- `2026-11-19-guard-scanner-hardening.md`: first plan, before the new tripwires lean on `tests/guards/source-scan.ts`.
  WR-05 closes with the commit that retires `fire-decision-source`.
- `2026-11-14-measure-oolite-reference-in-docker.md`: the wreck-lifetime part only (E-80), in the first plan, together
  with the pod and plate lifetime rule (D-05). The explosion-look captures stay in Phase 26.
- `2026-11-28-npc-docking-corridor-side-effects.md`: its tripwire `tests/guards/npc-docking-corridor-tripwire.test.ts`
  fails on the first NPC docking or launching behaviour. Run Oolite's corridor side effects for NPCs (band scrape
  damage, auto-centring, `pullInShipIfPermitted:` at 90 %, D-01) and exempt pods and plates in the corridor.
- `2026-11-28-slow-bump-jam-against-rotated-ship.md`: its "when to act" is "before a phase that makes NPCs move into or
  ram the player (combat phases 23 to 25)". Measure the jam against the reference Oolite before the fight goldens are
  pinned. Any port-or-keep question goes to the owner with the numbers.

### Claude's Discretion
- The stand-in's approach and retire distances, the slot-axis approach geometry and the roll-matching method (D-01,
  D-04). Research grounds them in `DockEntity.m` and Oolite's docking coordinates where they are load-bearing.
- Which requested behaviours become recorded cuts. The default: port everything the trader, escort and four pirate trees
  can reach. Cut only what needs a system outside v2.4 (missiles, sun-skimming, wormhole search, scavenging), each with
  a FIDELITY row and a reachability-test entry (AI-13).
- The plan split inside the fixed first plan: oracle recorder and traces, reachability checklist, `on-event-handlers`
  tripwire with D-13, `guard-scanner-hardening`, and the wreck-lifetime measurement.
- The "traffic on, AI off" test flag, the per-tick cost measurement for about 100 AI ships and the all-pairs collision
  chain, and escort release (`escortCheckMother`), as ROADMAP's implied work describes.
- Test, golden and re-pin questions go to the three-model consensus (standing rule). The twin-hash re-pin approval
  (Phase 21 D-04) applies.

### Deferred Ideas (OUT OF SCOPE)
- The player follows an NPC's wormhole into witchspace (a new capability; Oolite allows it).
- Oolite's comm log window on the HUD (D-10; todo to be added by the comms plan).
- Engine exhaust plumes (D-11) and NPC jump rings and flash (D-12): their existing todos.

Todo triage (all 50 pending todos, owner rule 2026-12-01), as recorded in CONTEXT.md: must include = the eleven folded
todos above; worth including, offered and declined = `2026-12-01-ship-exhaust-plumes.md` (D-11) and
`2026-12-01-hyperspace-break-pattern-and-jump-rings.md` (D-12); every other pending todo is "can wait" with the reason
CONTEXT.md gives (planet/sun collision, cargo cost basis, terminal palette, CI e2e margins [act if this phase's specs pass
60 % of their timeouts], Phase 14/16 review items, HUD differences, mutual-kill credit [Phase 25, D11], outfitting,
altitude bar, collisions-on acceptance [Phase 26], D08 pods block jump, E-126, E-138, torus buoys, damaged equipment,
hull wear, planet-noise CI, legacy alias, home-screen repair, credits glyph, cargo legality, Node 26, OSV scanner, NPC
atlas memory, variant instancing [behind its `anarchy.spec.ts` tripwire; D14 allows ~80 calls], HUD texts and
localisation, lint assertions, game-over station name, entity shadows, police flashers, sun corona geometry, title
screen ship, HDR backbuffer, sky star sprites, planet relief map, scene-colour capture placement). None of them is in
scope here.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AI-02 | Priority-AI framework hand-ported as plain hashable data; decisions, draws and wake times match traces of the original JS | "Engine port inventory" (185 of 274 functions reachable, 25 draw sites), "The oracle" (multi-ship recorder, line-tagged draws, strict wake), "State that does not fit" (persistent `oolite_scanResults`, `__cache` and `__ltcache` across ticks), Code Examples 1-3 |
| AI-03 | Traders and escorts fly their route, flee when losing, call for help, dock or jump out | Trader/escort reach tables; D3 stand-in (dock, jump, land, launch); events and producers; escort release on leader loss |
| CBT-19 | NPCs fire fore and aft lasers at the player and each other under their own AI in ordinary play; missiles zero behind a guard | "Fire and injectors": RUNNING_DEFENSE + CLOSE_WITH_TARGET + `fireAftWeapon`; `fire-decision-source` retirement; `aft-weapon-tripwire` removal; missiles guard extension |
| CBT-20 | NPCs with fuel injectors use them as Oolite's AIs do (speed and fuel) | "Fuel injection sites": `canBurn` at 9 native sites, `applyThrust` burn (`ShipEntity.m:5811-5852`), JS 7x/10x `desiredSpeed` writes |
| WORLD-09 | NPCs launch from the main station and leave (dock, jump, land) through a stand-in with one seam; never explode, drop cargo or credit a kill | "The D3 stand-in": slot-axis docking from Oolite's corridor tables, 90 % capture via `classifyCorridor`, launch from the slot with occupancy test, exit with mass-lock blocker, landing geometry, `retireShip` |
| AI-04 (staged) | Pirates pick victims by the odds rule, attack, demand cargo, break off when losing | Pirate reach tables; `behaviourRobTarget` cross-ship writes; salvage and `dumpCargo` stubs until Phase 24 |
| AI-13 (staged) | Reachability test and no-silent-idle guard for the trader, escort and pirate trees | Reachability manifest design, recorded-cut list with sources, "no-silent-idle" fault telemetry |
</phase_requirements>

## Summary

Oolite's priority AI is far more tractable than its 6,838 lines suggest. A reachability walk over the six in-scope role
scripts (trader, escort, pirate, pirate fighter, pirate freighter, pirate interceptor) reaches **185 of the 274**
controller functions: 52 conditions, 29 configurations, 19 behaviours, 34 response components, 6 templates and 45 engine
helpers; **25 of the library's 36 `Math.random()` sites** are reachable (the research's "58" in PITFALLS C4 is wrong; the
file has 36) [VERIFIED: node reachability script over `oolite-priorityai.js` and `Resources/AIs/*.js`, this session].
The pirate trees add 45 functions (about 1,100 lines) that traders and escorts never reach, which gives a clean split
line. One upstream defect must be reproduced, not fixed: `templateReturnToBaseOrPlanet` names `this.conditionPlanetExists`,
which is defined nowhere, so that entry's condition is `undefined` and `_reconsiderList` treats it as always true
(`oolite-priorityai.js:6375`, `:116-125`) [VERIFIED: rg over the whole checkout finds only the reference].

The engine's state is larger than Phase 21's `PRIORITY_PARAM_KEYS` assumed. `oolite_scanResults` lives in the persistent
`parameters` map, not in `__cache` (`:4203-4213`), and `__cache` (cached position, odds, in-combat flag) is cleared only
in `_reconsider`, so event handlers between reconsiderations read stale cached values (`this.distance()` in
`helpRequestReceived`, `offenceCommittedNearby`, `shipBeingAttacked`). `__ltcache` holds eleven memoised decisions for
60 s, among them `oolite_conditionCargoIsProfitableHere`, which decides whether a trader docks or jumps. All of it fits
inside the existing v5 params bounds by packing into number arrays (64 elements each), so no snapshot amendment is
needed, but the 27-key list must be redesigned before the engine port starts.

The oracle extends the Phase 22 recorder pattern: run the pinned JS in `node:vm`, now with **several ships in one
library context**, a per-ship scripted draw source, draw sites tagged by V8 stack line and column (verified to work in
`node:vm` this session), a clock computed as `tick / 120`, Oolite's strict-greater wake, and synchronous
`doScriptEvent` dispatch so group, help and comms traffic is captured. The Wegolite side replays the same scenario
through fake `WorldView`/`ShipControl` seams and compares decision by decision.

**Primary recommendation:** Split the phase (D-14). Phase 23 = the fixed first plan (oracle for all six roles, D-13
narrowing, guards, measurements), the engine core, trader and escort trees, the D3 stand-in (dock, jump, land, launch
scenario), events and comms, the reachability guard and the "traffic on, AI off" flag, all proven in Vitest scenarios
with ordinary play unchanged. Phase 23.1 = the four pirate trees, aft lasers, NPC fuel injection, the fight
measurements (D-05 soak, M5 cost, D-09 comms flood) and the one switch-on plan that turns AI and fire on in ordinary play
(CBT-19), so the twins and browser specs are re-pinned once.

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Everything runs in Docker; tests pass only in the container. Commands: `docker compose run --rm test`,
  `docker compose run --rm test npx vitest run <file>`, `docker compose run --rm typecheck`, `docker compose run --rm lint`,
  `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test <spec>"`, `docker compose run --rm verify`,
  `docker compose run --rm verify-full`.
- Full test suites, `verify`, `verify-full` and browser specs run on the remote test machine through
  `~/.claude/scripts/wegolite-remote-run.sh <compose args>` (syncs the committed HEAD); only targeted tests, lint and
  typecheck run locally (owner memory 2026-11-26).
- Gate by change type: pure `src/sim/` plans take `test`, `lint`, `typecheck`; browser-facing (`src/app/`, `src/render/`,
  `src/input/`, `src/ui/`) take `verify`; render, input, persistence or network-guard changes and the phase gate take
  `verify-full` (remote, automatic, no owner checkpoint).
- The frozen 20-seed run (`npm run test:acceptance`) is rerun by hand on the remote after every plan touching
  `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`; result in the plan's SUMMARY; thresholds and detectors frozen
  (owner trailer `Detector-change-approved-by-owner` to change).
- `src/sim/` imports no Three.js and no DOM; fixed-timestep, deterministic, pure. The AI zone (`src/sim/ai/**`) may
  import only `world/view`, `world/control`, `world/ids` and sim math, at depth at most 2 (`src/sim/ai/<subdir>/*.ts`).
- Content data is compiled from Oolite configs at build time; never hand-edit generated data. Oolite scripts are never
  vendored and never run at runtime; `check:dist` keeps the harness out of `dist`.
- Fidelity rule: Oolite's behaviour, data and text are the default; every divergence needs reviewer agreement and a
  `FIDELITY.md` row. Never diverge silently.
- No database, no server storage; NPCs are not saved.
- Licensing: GPL-2.0-or-later code; Oolite-derived data CC BY-NC-SA 3.0 with provenance in `NOTICE`/`ASSETS.md`. Oolite
  logs and screenshots from the reference container stay out of the repository.
- Docs in English; user-visible changes in `CHANGELOG.md` `[Unreleased]`; significant decisions in `PROJECT.md` Key
  Decisions.
- Scratch reproductions live under `/tmp` and are mounted into the container; never add scratch files to the repo.
- Prefer `rg`; use the codebase-memory MCP (projects `wegolite` and `oolite`) before grepping when it is available.
- Test and golden re-pin questions go to three-model consensus; the owner gets plain-language behaviour questions only.
- Planners name on-demand skills in task actions (`vitest`, `javascript-testing-expert` for fast-check properties,
  `playwright-best-practices` for specs, `threejs-performance` for any draw-call or p95 re-measure).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Priority-AI engine (list walk, wake, handlers, params) | Sim: `src/sim/ai/priority/*` (AI zone) | — | Pure decision layer; reads `WorldView`, writes `ShipControl` only |
| World facts the AI reads (scanner z-order, odds inputs, groups, stations, systems in range, cargo, equipment) | Sim: `src/sim/world/view*.ts` | `src/sim/world/neighbourhood.ts`, content records | The AI zone cannot import the world; each fact is a narrow, pinned view member |
| Native flight (behaviours, docking roll match, landing, injectors, aft attack) | Sim: `src/sim/npc/**` | — | `processBehaviour:` port; draws from the `combat` stream |
| Departure/launch stand-in (one seam) | Sim: new `src/sim/world/departure.ts` (or `src/sim/dock/npc.ts`) | `src/sim/dock/corridor.ts`, `retire.ts` | World-level removal and placement; the AI requests, the world performs |
| Fire gate and per-facing heat | Sim: `src/sim/npc/fire.ts`, `src/sim/combat/step.ts` | — | Existing single fire queue drain |
| AI event producers (hit reactions, help, distress, comms, planet surface) | Sim: `src/sim/combat/*`, `src/sim/world/*` | — | Events are data; queued and drained in the step |
| Comms text expansion and HUD display | App/UI: `src/app/session/event-router.ts`, `src/render/hud/*` | Content `comms.json` | Text is never simulated (PITFALLS C4.6); sim emits key + params |
| Oracle recorder | Tools: `tools/ai-harness/*` (dev-only) | Fixtures `tests/oracles/ai/` | Runs Oolite JS in `node:vm`; never bundled |
| Measurements (soak, per-tick cost, comms per minute) | Tests: non-gate Vitest config, remote machine | — | Measured, recorded in SUMMARY; not a gate |

## Standard Stack

No new dependency. Everything is in-repo or Node built-in. [VERIFIED: package.json:28-49, read this session]

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `node:vm` (Node 24 image) | Node 24 (`Dockerfile:7`, `node:24-bookworm-slim`) | Runs the pinned Oolite JS for the oracle | Already used by `tools/ai-harness/load.ts` and `populator-record.ts` |
| vitest | 5.1.1 | Scenario, replay and property tests | Project test runner |
| fast-check | 4.11.0 | Totality properties for every new sim function | Project rule: every new sim function total and property-tested |
| typescript | 6.0.2 | `ts.createSourceFile` for the guard-scanner hardening (WR-03) | Already a devDependency |
| tsx | 4.23.15 | Running the recorder CLI | Same as `populator-record.ts` |

### Supporting (in-repo modules to reuse)
| Module | Purpose | When to Use |
|--------|---------|-------------|
| `tools/ai-harness/load.ts`, `host.ts` | `node:vm` loader with `Math.random` routed to a host draw; recording `ship` Proxy | Base of the AI recorder |
| `tools/ai-harness/populator-record.ts` | Pinned-digest check (`PopulatorPinError`), sorted-key JSON via prettier, byte-for-byte rerun test | Copy its pin and rerun discipline |
| `tests/oracles/population/{schema,codec}.ts` | Strict zod fixture schema and codec | Pattern for `tests/oracles/ai/schema.ts` |
| `src/sim/dock/corridor.ts` | `classifyCorridor` (capture at `0.9*max.z + 0.1*min.z < 0`), `shipIsInDockingCorridor` | NPC 90 % capture and corridor side effects |
| `src/sim/hyperspace/countdown.ts` `WITCH_BLOCK_K` | Oolite's `0.1 * mass > d2` blocker constant | NPC `exitSystem` mass-lock test |
| `src/sim/world/population/kit.ts` `fuelTenths` | Fuel in tenths of a light year | `systemsInRange(fuel)` reads |
| `src/sim/world/neighbourhood.ts` | Phase 22 `systemsInRange` order verified against recorded tables | AI witchspace destination selection |
| `src/sim/world/retire.ts` `retireShip` | Non-lethal removal (no caller yet) | Every departure |

**Installation:** none.

## Package Legitimacy Audit

No external package is installed by this phase. **Packages removed due to [SLOP]:** none. **Flagged [SUS]:** none.

## Engine Port Inventory (what the six trees can reach)

Method: a transitive closure over `this.X` / `ai.X` references from each role file plus the constructor body
(`oolite-priorityai.js:38-593`), over-approximating (a reference in a dead branch still counts). Totals: trader 123
functions, escort 104, pirate 130, pirate fighter 119, pirate freighter 138, pirate interceptor 121; union 185.
[VERIFIED: reachability script, this session; Oolite checkout HEAD 21978c37b, and `git diff 7437f22 HEAD` shows no change
to `Resources/Scripts`, `Resources/AIs`, `ShipEntity.m`, `DockEntity.m`, `StationEntity.m`]

### Group A: engine core (all roles, port first)
Constructor `:38-593`: `_reconsiderList` (`:84-195`, preconfiguration -> notcondition/condition -> configuration ->
behaviour with `reconsider` -> truebranch / falsebranch), `_reconsider` (`:199-227`: clears `__cache`, clears
`__ltcache` when `__ltcachestart < clock.adjustedSeconds` and sets it to `+60`, refreshes `oolite_nearestStation`),
`_resetReconsideration` (`:231-241`: earlier wake wins, `== 0` means unset), `applyHandlers` (`:255-299`),
`communicate` (`:339-403`), `getParameter` (`:436-445`, `key in parameters` else `null`), `noteCommsHeard`,
`reconsiderNow` (`:459-468`: `0.1 + (10 - accuracy) / 10` s), `reconsiderIn`, `setCommunicationsRole` (`:478-555`,
draws at `:492` and `:543`), `setPriorities` (`:567-583`, first wake `Math.random()` s at `:578`), and helpers
`allied`, `broadcastAttackMessage`, `broadcastDistressMessage`, `checkScannerWithPredicate` (`:689-728`, random offset
draw at `:705`), `cruiseSpeed`, `distance` (cached position), `entityCommsParams`, `fineThreshold`, `friendlyStation`,
`hostileStation`, `ignorePlayerFriendlyFire` (draw `:998`), `isAggressive`, `isEscaping`, `isFighting`,
`noteDistraction`, `oddsAssessment` (`:1078-1169`), `playerRoleAssessment` (`:1170-1208`, draws `:1184`, `:1200`),
`respondToThargoids`, `shipInRoleCategory`, `stationAllegiance`, `threatAssessment`; `responsesAddStandard`,
`responsesAddDocking`.

### Group B: shared conditions and configurations (traders and escorts reach them)
Conditions: `CombatOddsTerrible`, `CombatOddsBad`, `InCombat`, `LosingCombat` (`:1573-1679`), `CanWitchspaceOut`,
`FriendlyStationExists`, `FriendlyStationNearby`, `AllEscortsInFlight`, `MothershipInCombat`, `MothershipIsAttacking`,
`MothershipUnderAttack`, `IsEscorting` (`:2645-2670`), `WitchspaceEntryRequested`, `ScannerContainsShipNeedingEscort`,
`HostileStationNearby`, `InInterstellarSpace`, `CanWitchspaceOnRoute`, `HasSelectedStation`, `MainPlanetNearby`,
`ReadyToSunskim`, `SelectedStationNearby`, `SelectedStationNearMainPlanet`, `SunskimPossible`, `WormholeNearby`,
`PiratesCanBePaidOff`, `ScannerContainsTraderEnemy`, `ScannerContainsTraderSmugglerEnemy`, `CargoIsProfitableHere`
(`:2500-2561`). Configurations: `AcquireCombatTarget`, `AcquireDefensiveEscortTarget`, `AcquireOffensiveEscortTarget`,
`AcquireScannedTarget`, `CheckScanner`, `SelectRandomTradeStation` (draws `:4233`, `:4242`, `:4258`),
`SelectWitchspaceDestination` (draw `:4336`), `SelectWitchspaceDestinationOutbound`, `SetDestinationToMainPlanet`,
`SetDestinationToNearestFriendlyStation`, `SetDestinationToNearestStation`, `SetDestinationToNearestWormhole`,
`SetDestinationToSelectedStation`, `SetDestinationToSunskimEnd/Start`, `SetDestinationToWitchpoint`,
`SetNearbyFriendlyStationForDocking`, `SetSelectedStationForDocking`, `LeaveEscortGroup`; `setWitchspaceRouteTo`
(`:1242-1280`, needs `routeToSystem`).

### Group C: trader and escort behaviours, responses, templates
Behaviours: `ApproachDestination`, `DockWithStation` (`:2953-3015`), `EnterWitchspace` (`:3016-3129`),
`EscortMothership`, `FleeCombat` (`:3163-3288`), `LeaveVicinityOfDestination`, `LeaveVicinityOfTarget`,
`OfferToEscort`, `PayOffPirates` (`:3455-3464`), `Reconsider`, `RejoinMothership`, `RepelCurrentTarget`, `Sunskim`,
`DestroyCurrentTarget` (escort). Templates: `ReturnToBase`, `WitchspaceJumpAnywhere`, `WitchspaceJumpOutbound`.
Responses: the 25 `standard_*` components (`:4981-5662`), `docking_*` (3), `escort_escortDock`,
`escort_helpRequestReceived`, `expectWitchspace_shipTargetLost`, `scooping_*` (2), `trackPlayer_playerWillEnterWitchspace`;
`responsesAddEscort`, `responsesAddScooping`.

### Group D: pirate-only (45 functions, about 1,088 lines; the 23.1 candidate)
`templateLeadPirateMission`, `configurationSetDestinationToPirateLurk` (draw `:4586`), `behaviourRobTarget`
(`:3594-3704`, draws `:3619`, `:3624`), `conditionCombatOddsExcellent/Good`, `conditionScannerContainsPirateVictims`,
`configurationForgetCargoDemand`, `conditionInNovaSpace`, `behaviourFollowGroupLeader` (draw `:3354`),
`templateReturnToBaseOrPlanet` (`:6344-6388`), `configurationSelectPlanet` (draw `:4223`), `behaviourLandOnPlanet`,
`conditionNearDestination`, `configurationSetDestinationToSelectedPlanet`, `conditionHasSelectedPlanet`,
`conditionIsGroupLeader`, `conditionGroupIsSeparated`, `configurationAppointGroupLeader`, `conditionScannerContainsHunters`,
`configurationSetDestinationToGroupLeader`, `conditionGroupHasEnoughLoot`, `conditionGroupSuppliesLow`,
`conditionGroupAttritionReached`, `behaviourCollectSalvage`, `responseComponent_standard_shipScoopedOther`,
`conditionScannerContainsSalvageForMe/ForGroup`, `conditionCanScoopCargo`, `configurationAcquireHostileCombatTarget`,
`conditionInCombatWithHostiles`, `conditionCargoDemandsMet` (`:2028-2088`), `behaviourJoinTargetGroup`,
`conditionScannerContainsPirateLeader`, `conditionHasMothership`, `templateWitchspaceJumpInbound`,
`configurationSelectWitchspaceDestinationInbound`, the interceptor's `configurationSetWaypoint`,
`configurationSetDestinationToWaypoint`, `conditionPatrolIsOver`, `conditionSuppliesLow`, `conditionHasWaypoint`,
`conditionScannerContainsShipAttackingPirate`, `conditionScannerContainsCleanShip`, `waypointsSpacelanePatrol`
(draws `:6492-6555`, six sites), `waypointsStationPatrol`.

### Native routes the trees request (AI-13 reachability seed)

Engine calls made by reachable code: `removeDefenseTarget` x15, `performFlyToRangeFromDestination` x13,
`addDefenseTarget` x13, `performAttack` x10, `requestHelpFromGroup` x10, `hasEquipmentProviding` x9,
`getSafeCourseToDestination` x4, `enterWormhole` x4, `performFlee` x4, `checkCourseToDestination` x3, `performIdle` x3,
`exitSystem` x2, `notifyGroupOfWormhole` x2, `clearDefenseTargets` x2, `performLandOnPlanet` x2, `checkScanner` x2,
`performEscort` x2, `damageAssessment` x2, `fireECM`, `commsMessage`, `explode`, `broadcastDistressMessage`,
`patrolReportIn`, `requestDockingInstructions`, `performFaceDestination`, `dockEscorts`, `dumpCargo`, `offerToEscort`,
`performCollect` [VERIFIED: reachability script]. Their `perform*` bodies are `ShipEntityAI.m:350-479`.

| Request | Oolite behaviour id (`ShipEntityAI.m`) | Wegolite today (`BEHAVIOUR_ROUTES`, `dispatch.ts:127-152`) | Phase 23 status |
|---------|----------------------------------------|----------------------------------------------------------|-----------------|
| `performFlyToRangeFromDestination` | FLY_RANGE_FROM_DESTINATION | routed | native; docking branches added (D-01) |
| `performAttack` | ATTACK_TARGET (draws `1250*randf()+750`) | routed; aft/broadside terms false | add RUNNING_DEFENSE, CLOSE_WITH_TARGET (CBT-19); ATTACK_BROADSIDE* stays unreachable (no record mounts port/starboard, guarded) |
| `performFlee` | FLEE_TARGET / (FLEE_)EVASIVE_ACTION | routed | add injector `canBurn` (CBT-20) |
| `performIdle` | IDLE | routed | native |
| `performEscort` | FORMATION_FORM_UP | routed | native |
| `performFaceDestination` | FACE_DESTINATION | routed | native (only HOLD_POSITION uses it; cut by D-01) |
| `performLandOnPlanet` | LAND_ON_PLANET (or IDLE when not near surface) | **missing** | new native behaviour (D-03) |
| `performCollect` | COLLECT_TARGET | **missing** | recorded cut until Phase 24 (made unreachable, see Pitfall 6) |
| `exitSystem`, `notifyGroupOfWormhole`, `enterWormhole` | wormhole | none | stand-in seam (D-02) |
| `requestDockingInstructions`, `dockEscorts` | docking coordinates, escort release | none | stand-in seam (D-01) |
| `dumpCargo` | cargo pods | none | recorded cut until Phase 24 (no release; the rest of `behaviourPayOffPirates` runs) |
| `fireECM`, `explode` (escape-pod self-destruct timer) | ECM, timer | none | recorded cuts: zero missiles (E-194), no escape pods; unreachable while the guards hold |
| `checkCourseToDestination`, `getSafeCourseToDestination` | `Universe.m:5379` `getSafeVectorFromEntity`, `hazardOnRouteFromEntity` | none | new view helpers (port) |
| `patrolReportIn` | police report (`ShipEntityAI.m:1779`) | none | interceptor only; port as no-op on the station record or cut with a row (Phase 25 owns patrols) |

Recorded cuts with their Oolite source (each needs a FIDELITY row and a reachability entry): missiles and ECM
(`shipAttackedWithMissile`, `shipFiredMissile`, `fireECM`; E-194); escape pods and the 10 s self-destruct timer
(`:5579-5591`); sun-skimming (`conditionSunskimPossible`, `conditionReadyToSunskim`, `behaviourSunskim`,
`responsesAddScooping` handlers; default "sun-skim false"); wormhole search by third parties (`conditionWormholeNearby`,
`configurationSetDestinationToNearestWormhole`: no wormhole entities); interstellar and nova space
(`conditionInInterstellarSpace`, `conditionInNovaSpace`: always false in Wegolite); cascade weapons
(`cascadeWeaponDetected`); salvage collection and NPC cargo dumping until Phase 24; the station queue and docking
stages (D-01); `playerWillEnterWitchspace` pursuit (the world is replaced at the player's jump).

## The Oracle (AI trace recorder)

### What exists
`tools/ai-harness/load.ts` loads `oolite-priorityai.js` plus one role file (the shuttle) into two `node:vm` contexts,
routes `Math.random` to `host.draw`, and enters Oolite code only through `runInContext` with `ENTRY_TIMEOUT_MS`
(`load.ts:1-134`). `host.ts` provides a recording `ship` Proxy (calls, sets, missing reads), a `StubVector3D`, and a wake
loop at `FRAME_SECONDS = 0.0625` that fires `aiAwoken` when `clock.adjustedSeconds > AIScriptWakeTime`
(`host.ts:369-383`, strict, as `ShipEntity.m:2480-2483`). It does not check a digest of the files it runs; the
populator recorder does (`PopulatorPinError`).

### Generalise to (recommended design)
1. **Pinned inputs.** Read the seven files (library + six role AIs) from a `git archive 7437f22` tree (as Phase 22:
   `git -C /home/opencode/git/oolite archive 7437f22 src Resources | tar -x -C /tmp/oolite-7437f22`), check SHA-256 of
   each against constants in `tests/oracles/ai/schema.ts`, refuse otherwise. Mount with
   `docker compose run --rm -v /tmp/oolite-7437f22:/oolite:ro -e OOLITE_SRC=/oolite test ...`.
2. **Many ships, one library context.** One library context (`worldScripts["oolite-libPriorityAI"]`) and one role
   context per ship, each with its own `ship` stub. `doScriptEvent`-style calls from the stub engine
   (`requestHelpFromGroup`, `commsMessage` broadcast, `wormholeEntireGroup`, `dockEscorts`, attack notifications) invoke
   the target ship's `AIScript` handler **synchronously**, exactly as Oolite does, and the trace records the nesting.
3. **Per-ship draws with line tags.** The host keeps a "current ship" stack (pushed on every entry into a ship's
   handler or wake, popped on exit). `Math.random` returns the next value of that ship's scripted sequence and records
   `{ship, index, value, site}`, where `site` is `file:line:column` from `new Error().stack` (frame 2). Probe this
   session: `at f (Resources/Scripts/oolite-priorityai.js:3:14)` and `:3:37` for two draws on one line
   [VERIFIED: node probe in scratchpad]. The site list doubles as the C4 manifest: every reachable site (25) must appear
   in at least one fixture or be listed as unreached with a reason.
4. **Clock.** Compute `clock.adjustedSeconds = clock.seconds = tick / 120` from an integer tick (no accumulated float
   sums), step one tick at a time, wake when `tick / 120 > AIScriptWakeTime` (strict). This makes the oracle's wake tick
   comparable one-for-one with the port.
5. **Trace entries** (strict zod schema, sorted keys, prettier, byte-for-byte rerun test):
   - `wake {ship, tick, wakeTimeWritten}`;
   - `walk {ship, path}`: the entry path through the priority list (indices into nested branches, from wrapping each
     `condition*`/`configuration*`/`behaviour*` prototype method with an entry log), the chosen behaviour name;
   - `param {ship, key, value}` for `setParameter`, and `intership {ship, key, value}` for `oolite_intership` writes
     (proxy the object);
   - `handlers {ship, names[]}` from `applyHandlers`;
   - `call {ship, member, args}` and `set {ship, member, value}` on the ship stub (perform*, destination,
     desiredSpeed, desiredRange, target, AIScriptWakeTime);
   - `draw {ship, index, value, site}`;
   - `event {from, to, name, args}` for every synchronous `doScriptEvent`;
   - `comms {ship, key, priority, sent: boolean}` (wrap `communicate`: record the key and whether the throttle and the
     template table let it through; never the expanded text);
   - `cache {ship, op, key}` optional, to pin `__cache`/`__ltcache` hits during development.
6. **World facts.** A scenario DSL sets each tick's facts: ships (id, role, scanClass, position, velocity, speed,
   maxSpeed, energy, maxEnergy, accuracy, bounty, cargo capacity/used, equipment flags, fuel, home/destination system,
   group/escort membership, target, behaviour, status), stations (allegiance `galcop`, position, orientation, port
   up-vector), planet, sun, witchpoint, `system.info` (government, economy, ID, `systemsInRange`, `distanceToSystem`,
   `routeToSystem` from Phase 22's neighbourhood tables), `player.roleWeights` (8 x `player-unknown`, D8),
   `player.score` 0. `checkScanner` returns ships in Oolite's z-chain order (see Pitfall 3). Any read the stub cannot
   answer lands in `inventory.missing`; a fixture is valid only when `missing` is empty.
7. **Replay.** The Wegolite test builds a fake `WorldView`/`ShipControl` from the same scenario, steps the port tick by
   tick, and compares wakes, walks, params (decoded from the packed state), calls and draw counts per ship, failing at
   the first divergence with its tick, ship and site.

### Fixture layout
`tests/oracles/ai/schema.ts`, `codec.ts`, `ai.self.test.ts` (fixture integrity, no `missing`, every reachable draw site
covered or listed), `fixtures/<role>/<scenario>.json`, `fixtures/manifest.json` (reachable functions, draw sites,
engine calls, each with status ported / cut / unreached-with-reason). The recorder CLI:
`tools/ai-harness/ai-record.ts` with `ai-record.test.ts` (skipped without `OOLITE_SRC`, as `populator-record.test.ts`).

### Scenario list (minimum)
Core: first wake (`Math.random()` delay), `reconsiderNow` from every accuracy band, earlier-wake-wins, `__ltcache` 60 s
expiry, stale `__cache` read in a handler. Trader (each of trader, courier, smuggler flags): calm route to station and
dock (through the stand-in instructions), cargo not profitable -> outbound jump with and without escorts in flight,
mass-locked jump (`shipWitchspaceBlocked`), losing combat -> flee, demand received -> pay off (cut release), hostile
station nearby, caution scan near enemies, comms throttle (send/receive windows at 10 s and 60 s). Escort: formation,
mother under attack (defensive target), mother attacking (offensive target), mother lost (killed, retired) -> dock or
offer to escort, `escortDock`, `wormholeSuggested`, `conditionWitchspaceEntryRequested`. Pirate (x4 variants): lurk
point choice (draw `:4586`), victim scan with offset draw, odds good/excellent -> rob with demand arithmetic, follow
leader, leader dies -> appoint leader, losing -> flee, hunters on scanner, enough loot -> return to base or planet
(galcop station hostile -> planet landing, the undefined `conditionPlanetExists` entry), interceptor patrol waypoints.
Groups: help request fan-out, distress, comms received by a pirate target (`commsMessageReceived` attack case),
`playerRoleAssessment` shared through the leader.

## State that does not fit `PRIORITY_PARAM_KEYS` as designed (C3)

Phase 21's key list (27 keys, test cap 28, `tests/sim/ai/priority-params.test.ts:56-73`) assumed the scan results and
caches were per-think memos ("Oolite clears them on every reconsideration (`__cache`)", `priority.ts:34-36`). That is
not what the JS does:

| State | Where | Lifetime | Recommended packing |
|-------|-------|----------|---------------------|
| `oolite_scanResults`, `oolite_scanResultSpecific` | `parameters` (`:4203-4213`, `:699`, `:715`) | until the next `configurationCheckScanner` | `scan`: number array of up to 32 ids (absent = null); specific id in a `refs` array |
| `__cache.oolite_position`, `oolite_oddsAssessment`, `oolite_conditionInCombat`, `oolite_conditionCanScoopCargo`, `oolite_friendlyStationExists`, `oolite_wormholeNearby` | `__cache`, cleared only in `_reconsider` (`:202`) | read by handlers between wakes (e.g. `this.distance()` `:786-790`) | `pc`: number array (position xyz, odds, tri-state flags as -1/0/1) |
| `__ltcache` (11 keys: `nearestStation`, `cruiseSpeed`, `dockingclearpos`, `conditionCargoIsProfitableHere`, `conditionScannerContainsSalvageForGroup`, `conditionSuppliesLow`, `considerWitchspaceFlee`, `witchspaceflee`, `fineThreshold`, `sentDistressMessage`, `shipInRoleCategory`, `homeStation`) and `__ltcachestart` | `__ltcache` (`:205-209`) | 60 s game time | `lc`: number array (start tick + one slot per key, -1 = unset) |
| `AIPrimaryAggressor`, `AIFoundTarget`, defense targets | ship side, written by the engine (`respondToAttackFrom`, the miss path `ShipEntity.m:10425-10450`) | until changed | `refs`/`def` arrays written by the AI's own handler from `event.a` |
| `oolite_intership` (`cargodemand`, `cargodemanded`, `cargodemandmet`, `cargodemandpaid`, `oolite_player_role`) | other ships write it (see below) | ship lifetime | existing `cd`, `prole` |

Fewer, wider keys keep the list under the cap without touching `MAX_AI_PARAMS_KEYS` (32) or `MAX_SNAPSHOT_PARAM_LENGTH`
(64) [VERIFIED: limits.ts:31-35 quotes `MAX_SNAPSHOT_PARAM_LENGTH = 64`, `MAX_AI_PARAMS_KEYS = 32`]. A redesign of
`PRIORITY_PARAM_KEYS` and `PRIORITY_PARAM_SOURCES` with the test is a plain code change (params are already generic in
the v5 snapshot; D-08 does not apply).

**Cross-ship writes** in reachable code: `:547` (followers' comms personality), `:1184` (leader's player role), `:2081`
(leader's `cargodemandmet`), `:3672`/`:3681` (leader's `cargodemanded`, victim's `cargodemand`), `:4751`/`:4757`
(`group.leader` appointment), `:4813` (group members' `oolite_cargoDropped`) [VERIFIED: rg]. `ShipControl` today ignores
any call whose id is not the actor (`control.ts` header). Recommend a narrow, closed write seam on `ShipControl`
(for example `writeShared(target, key, value)` for the `cd`/`prole`/`crp` slots only, and `appointGroupLeader(groupId,
id)` writing `World.groups`), applied synchronously (Oolite writes synchronously; a queued write would let a
higher-id ship that thinks later in the same tick read the old value). Pin it in `tests/sim/world/control.test.ts`.

## The D3 Stand-in (WORLD-09)

One module (recommended `src/sim/world/departure.ts`) exposes the seam the AI calls through `ShipControl`:
`dockingInstructions(id)`, `exitSystem(id, dest)`, `land(id)` (performed by the native LAND_ON_PLANET behaviour), and
`launchFromStation(spawnInit)`. A later faithful `StationEntity`/`DockEntity` port replaces the module's body.

### Docking (D-01) — recommended geometry from Oolite's corridor tables
Oolite's coordinate stack for one ship (`DockEntity.m:403-524`) uses, per stage index i = 8..0:
`corridor_distance = {-1, 1, 3, 5, 7, 9, 11, 12, 12}`, `corridor_offset = {0, 0, 0, 0, 0, 0, 1, 3, 12}`,
`corridor_speed = {96, 96, 128, 128, 96, 128, 128, 256, 512}`, `corridor_range = {24, 12, 6, 4, 4, 6, 15, 38, 96}`,
`corridor_rotate = {1, 1, 1, 1, 0, 0, 0, 0, 0}`, final approach at i = 3 [VERIFIED: DockEntity.m:405-416, read this
session]. Point i lies at `rz = port_depth * corridor_distance[i]` (plus `port_corridor` when the distance is > 0) and
lateral offset `port_depth * corridor_offset[i]` on a 16-point compass picked from `entityPersonalityInt`. Stages
i = 0..5 have offset 0: they **are** the slot axis.

Recommendation (the stand-in keeps Oolite's numbers for the on-axis stages and drops the rest):
- Far away: the first instruction is Oolite's own pre-queue answer: `APPROACH` to the dock at `maxFlightSpeed`,
  range 10000 beyond `SCANNER_MAX_RANGE` and beyond 12.5 km; `BACK_OFF` (range 5000) inside
  `1000 + station radius + ship radius`; from behind the station (`dot(launchVector, delta) < 0`) the side point at
  `station radius + 5000` (`DockEntity.m:268-292`). Keep these: with the 22.2 station collider an NPC must not cut
  through the hull.
- Slot entry: stage i = 5 (9 port depths out, speed 128, range 6), then i = 4, 3, 2, 1 on the axis
  (7, 5, 3, 1 depths; speeds 96, 128, 128, 96; ranges 4, 4, 6, 12), roll matching on for i <= 3, then i = 0 inside
  (-1 depth, speed 96, range 24). For the Coriolis, `port.depth` is 250 m (`dock-port.json`), so the entry point is
  2,250 m plus `port_corridor` out [VERIFIED: src/content/generated/dock-port.json `"depth": 250`]. The other two
  stations take their own `dock-port-*.json`.
- Skip the holding lanes (i = 6..8), `id_lock`, `HOLD_POSITION`, `TRY_AGAIN_LATER` and the queue; record in FIDELITY.
- Roll matching: port `rollToMatchUp:rotating:` (`ShipEntity.m:9568-9600`) with `portUpVectorForShip`
  (`DockEntity.m:563-572`) into `track.ts` (`we_are_docking && docking_match_rotation && d_forward > max_cos`), and the
  speed pause in `behaviour_fly_to_destination` (`ShipEntity.m:5099-5115`: `rollMatch` within `MAX_COS` else speed 0.1,
  stage >= 7). Today `track.ts:19-21` and `fly-to-destination.ts:12-15` record these branches as not ported.
- Capture: run the NPC pose through `classifyCorridor`; at `capture` call `retireShip(id, "docked")` (Oolite's
  `pullInShipIfPermitted:` -> `enterDock:` -> `removeEntity`, `DockEntity.m:776-783`, `ShipEntity.m:11706-11718`).
  Band scrape damage and auto-centring for NPCs come from the same predicate (todo `2026-11-28-npc-docking-corridor-side-effects`);
  pods and plates get a box for the exemption; delete `tests/guards/npc-docking-corridor-tripwire.test.ts` in that
  commit.
- Escorts: the stand-in does not release escorts on clearance. When the mother is retired its escorts fail
  `conditionIsEscorting` (leader gone) and take their own tree's docking entries. Record in the D-01 row.
- Where the instruction state lives: the native steering reads it, as it reads `params.fire` today
  (`step.ts:269`). Store `[stationId, stage, matchRotation, speed, range]` in the AI's `dock` param array and read it
  through one typed accessor; no new hashed field.

### Launch (D-04)
`DockEntity.launchShip:` (`DockEntity.m:804-856`): position = dock subentity position, orientation = dock x station
(rotated 90 degrees about the launch vector when the slot's aspect and the ship's bounding-box aspect differ), speed
`0.5 * maxFlightSpeed`, roll = station `flightRoll`, status LAUNCHING, AI paused for
`(port_corridor + 2 * port_dimensions.z) / launchSpeed` s, then `shipLaunchedFromStation` (response: fly to range
15000 from the station at cruise speed, `:5592-5601`). Occupancy wait: `dockingCorridorIsEmpty` (`DockEntity.m:906-971`):
6 s between launches (`STATION_DELAY_BETWEEN_LAUNCHES`), no ship over 1000 kg within 2 km of the port entrance inside a
cone of `cos > 0.86` around the launch vector (retry after 2 s, `STATION_LAUNCH_RETRY_INTERVAL`), the player excepted
only at red alert. Port this test; "launching" state = an AI param holding the launch end tick (no new field). Prove it
with a Vitest scenario (no ordinary-play consumer until Phases 25 and 26).

### Jump-out (D-02)
`behaviourEnterWitchspace` waits for escorts (`conditionAllEscortsInFlight`), flies 12-30 km clear of a station within
15 km or 5 km (`:3061-3101`), sets `oolite_witchspaceEntry = clock.seconds + 15`, then calls `exitSystem(destID)`.
`performHyperSpaceExitReplace:toSystem:` (`ShipEntityAI.m:2392-2459`): no motor -> unavailable; destinations within
`0.1 * fuel` (tenths); blocker test `checkShipsInVicinityForWitchJumpExit` (`ShipEntity.m:12498-12536`: first ship in
`sortedEntities` with `0.1 * mass > d2` and `d2 < SCANNER_MAX_RANGE2`, the player only when not docked, stations
included because they are ships) -> `shipWitchspaceBlocked(blocker)`; `fuel -= 10 * dist`; wormhole; `enterWormhole`
wormholes the escorts (`wormholeEscorts` -> `wormholeSuggested` to each escort) and `notifyGroupOfWormhole` the group.
Stand-in: on success emit the D-12 sim event (id, position, destination), retire the leader as `"jumped"`, give each
escort and group member a virtual wormhole in its own `ws` param (position, expiry tick, destination): expiry =
`now + witch_mass / 4000` with `witch_mass = 200000` plus the masses sucked in (`WormholeEntity.m:160-171`,
`WORMHOLE_SHRINK_RATE 4000`), and retire a follower when it reaches the wormhole (collision radius
`0.5 * PI * witch_mass^(1/3)`) before expiry. Reuse `WITCH_BLOCK_K` (`countdown.ts:49`).

### Landing (D-03)
`behaviourLandOnPlanet` (`:3388-3397`): `desiredSpeed = maxSpeed / 4`, `performLandOnPlanet`, wake cancelled, handlers
cleared. `performLandOnPlanet` needs `isNearPlanetSurface` (`ShipEntity.m:6681`: within about 500 m of the surface),
else IDLE. `behaviour_land_on_planet` (`ShipEntity.m:4967-5000`): desired speed 0, turn tail (`trackDestination` in
reverse), fly backwards once facing away and stopped, land when `distance + radius < planet radius` ->
`retireShip(id, "landed")`. The producer of `approachingPlanetSurface` is needed too (the event fires on the
`isNearPlanetSurface` transition).

## Fire and Fuel Injection

### Aft fire (CBT-19)
`behaviour_attack_target` picks RUNNING_DEFENSE when `nearby && aft_weapon_ready`, or `aft_weapon_ready && midrange`
as the last branch (`ShipEntity.m:4131-4133`, `4174-4176`). `behaviour_running_defense` (`:4801-4839`): max speed (no
injectors), `trackPrimaryTarget` in retreat, `fireAftWeapon:range`, switch to CLOSE_WITH_TARGET when out of range
(`range > weaponRange || range > 0.8 * scannerRange`), back to ATTACK_TARGET when the forward weapon temperature exceeds
`COMBAT_AI_WEAPON_TEMP_USABLE`. CLOSE_WITH_TARGET (`:4369-4396`) is also unported. ATTACK_BROADSIDE needs a port or
starboard weapon, which no record mounts (`aft-weapon-tripwire.test.ts` (a)), so it stays unreachable and is listed as
such. Remove `AFT_ATTACK_BRANCHES_PORTED` (`attack.ts:93`, quoted: `export const AFT_ATTACK_BRANCHES_PORTED = false;`)
and its guard in the same commit. The fire gate's aft branch and per-facing temperatures already exist
(`WeaponComponent.aftTemperature`, plan 21-12); write source-cited fixtures (`tests/oracles/npc/fire/` style) before the
port.

### Ordinary-play fire
`step.ts:265-284` gives `ctx.fire` only when `entity.ai?.params["fire"] === true`. The switch-on sets `fire` for every
priority-AI ship whose hull has a forward or aft weapon; the same commit retires `tests/guards/fire-decision-source.test.ts`
and supersedes its Key Decisions row (ROADMAP "Recorded decisions this milestone changes"), closing WR-05 of the
guard-scanner todo.

### Fuel injection sites (CBT-20)
`canBurn = hasFuelInjection && fuel > MIN_FUEL` (`MIN_FUEL 0`, `ShipEntity.h:104`) and
`max_available_speed = maxFlightSpeed * afterburnerFactor` (`injector_speed_factor`, default 7, clamped to the hyperspeed
factor, `ShipEntity.m:273-287`) appear in: break-off (`:3892`), evasive (`:3998`), broadside (`:4189`, `:4247`), sniper
(`:4412-4424`), fly-to-target-six (`:4463-4517`), fly-to-target (`:4613-4683`), flee (`:4842-4858`) and `applyThrust`
(`:5811-5852`: clamp, `isUsingAfterburner = canBurn && flightSpeed > maxFlightSpeed && desired_speed >= flightSpeed`,
burn `fuel_accumulator -= dt * afterburner_rate` (0.25 default), wrap -> `fuel--`) [VERIFIED: rg + reads of
ShipEntity.m]. Intercept never burns ("never use injectors for scooping", `:3858-3860`) and running defense says "not
injectors". JS writes that request injector speed: `behaviourFleeCombat` (`:3190`, `:3275`: 10x and 7x `maxSpeed`) and
`helpRequestReceived` (`:5101`, 7x). The ROADMAP's "intercept and flee paths" means these attack and flee sites;
`InjectorState.accumulator` and `Entity.fuel` (tenths) already exist (Phase 21). Remove the "no fuel injection"
comments in `attack-close.ts`/`attack-evade.ts`/`evasive.ts`.

## Events and the Folded Todos

- **D-13 narrowing** (`kill.ts:120-130`, `retire.ts:56-60`): keep `shipKilledOther` to the killer always
  (`ShipEntity.m:7759-7762`), send `shipTargetDestroyed` only when the killer's `nav.targetId` was the victim
  (`noteTargetDestroyed`, `:8806-8812`), and drop the kill-time and retire-time `shipTargetLost` broadcast to third
  parties: their own steering posts it on the next update through `noteLostTargetAndGoIdle` (existing). Test exactly
  one `shipTargetLost` per holder; keep `flight-script` idempotent; raise `MAX_ON_EVENT_HANDLERS` (quoted
  `const MAX_ON_EVENT_HANDLERS = 1;`, `on-event-handlers.test.ts:29`) to 2 in the commit that gives `priorityAi` an
  `onEvent`; edit v2.3 Phase 15 criterion 1 in the same plan.
- **`kill-credit-consumers` will fire.** The priority AI handles `shipKilledOther` (comms only, `:5544-5578`), and the
  guard flags the name outside `types.ts`/`kill.ts`. The asymmetric same-tick credit is not observable to it: dead
  entities get no events (`store.get` returns undefined for a dead entity, so `deliverAiEvent` skips it), and in a
  mutual kill both killers are dead. The plan that adds the handler updates the guard's allow-list with that argument
  and a test, or asks the three-model consensus; D11 itself stays Phase 25.
- **Hit reactions.** `applyLedger` already returns `HitReaction` records (`ledger.ts:226-260`). Map them to
  `shipAttacked` (Oolite `shipBeingAttacked`) and `shipAttackedOther` (`respondToAttackFrom`, `ShipEntity.m:2692-2694`),
  including the group forgiveness draw `randf() < 0.8 - bounty/100` (`:2669`) on the victim's combat stream; the miss path
  posts `shipBeingAttackedUnsuccessfully` when the shot was aimed within `dot > 0.995` (`:10425-10450`).
  `offenceCommittedNearby` (`broadcastHitByLaserFrom`, `:12280-12305`) has no recipient before Phase 25 (police and the
  station have no AI); post nothing or leave a guard.
- **`skip-shiphit-for-a-doomed-target`**: the priority AI reads hit reactions, not `shipHit`, so `ship-hit-consumers`
  does not fire. Take the skip only if a plan names `shipHit` (for example a HUD hit indicator); otherwise record that
  the todo's trigger did not occur and leave it pending, or close it with a test if the hit-reaction stage is the
  consumer the todo meant (decide in the plan, cite this note).
- **`player-ident-lock-in-target-targets-self`**: expose the player's ident target on `WorldView` (narrow member) and use
  it in `targetTargetsSelf` (`attack.ts`); moves heated-attacker trajectories, re-pin under the standing approval.
- **Escort release** (Phase 17 carry-over): Oolite's `OOShipGroup` leader is a weak reference that reads nil once the
  leader is gone (`OOShipGroup.m:146-156`). `view.groupLeader` returns the stored id even when that ship is dead
  (`view-impl.ts:258-264`). Make it return `NO_ENTITY` for a dead or retired leader, so `conditionIsEscorting` and
  `configurationAppointGroupLeader` behave as Oolite's. `escortCheckMother` itself is the legacy plist AI path
  (`ShipEntityAI.m:1591-1604`); the JS trees do not call it.
- **Comms (D-09).** Sim side: `communicate` gate and the `$commsSettings` table (`:6674-6719`: only
  `oolite_thanksForHelp`, `oolite_surrender`, trader `oolite_agreeingToDumpCargo`/`oolite_makeDistressCall`, pirate
  `oolite_makePirateDemand` and the police/assassin/thargoid keys exist; every other key returns "" and sends nothing, so
  it does not touch `lastCommSent`). Delivery: `broadcastMessage` (`ShipEntity.m:12374-12396`): every scanned NPC gets
  `commsMessageReceived` (behavioural: attack the sender, `:5024-5037`; `noteCommsHeard`), the player gets it within
  `SCANNER_MAX_RANGE2`. Emit a sim event with sender id, key and params; the app expands text from `comms.json`
  (already compiled: `oolite-comms-makePirateDemand`, `beg-for-mercy`, `distress-call`, ...) and posts
  `"<displayName>:\n <text>"` for 4.5 s (`PlayerEntity.m:10440-10448`). With the word wrap ported the name and the text
  are separate rows, so ten rows hold about four or five messages; port `printLongText:` wrapping
  (`GuiDisplayGen.m:736-794`) and retire the 60-character clamp (`MAX_MESSAGE_CHARS = 60`, `format.ts:60`) in the
  `hud-message-length` guard's commit. D-10: FIDELITY row for the missing comm log and a todo.
- **E-150 (D-06)**: a wreck burning out calls `killShip` without a debris context (`kill.ts` header: "A wreck that burns
  out leaves without a context"), so no blast. Port: pass the context for the heat-death path, blast with the wreck's
  momentum, no credit. **E-147 (D-07)**: amend the row only.
- **Guard-scanner hardening (WR-03)**: replace `withoutComments` in `tests/guards/source-scan.ts` with a
  `ts.createSourceFile` token walk (regex literals included) before the new tripwires (reachability, missiles-AI,
  departure allow-list) lean on it.

## Measurements the Phase Owes

| Measurement | How | Where | Threshold / decision |
|-------------|-----|-------|----------------------|
| Wreck lifetime (E-80) | Probe OXP in `tools/oolite-reference` (kept outside the repo) logs wreck `energy`/`temperature` per frame from creation to removal; compare with `wreckHeatDrain` | Remote reference container (`tools/oolite-reference/run-remote.sh`) | Change `wreckHeatDrain` and its pins only if the measured lifetime differs; else record |
| Slow-bump jam (todo 2026-11-28) | Wegolite scratch under `/tmp`, engine running, Python at 0/0.5/1 rad, 3 and 10 m/s, 60 and 120 Hz; then the matching reference run | Local Docker scratch + remote reference | Owner question with numbers if a jam is far longer than Oolite's 1.3-3.5 s |
| Entity-cap soak (D-05) | Node twin of the largest anarchy (Qudira; census peak 134 ships in g0-s166 epoch 2, mean anarchy 60, `22-12-SUMMARY.md`) with priority AI and fire on, 30+ simulated minutes, peak live entities and refusals | Remote, non-gate Vitest config (pattern: `vitest.acceptance.config.ts`, files `tests/measure/*.measure.ts`) | Peak about 200 of 256 -> 512 if cost holds; else record |
| Per-tick cost (M5) | ~100 AI ships + debris, mean and p99 ms per `stepSim`, split think / steer / proximity (`runProximityPass` all-pairs) / fire drain | Remote, same config; browser p95 of the anarchy spec on the remote GPU for D14 (load `threejs-performance`) | D14: fight p95 at most 16.7 ms on the remote GPU |
| Comms per minute (D-09) | Messages reaching the player per minute in the largest anarchy, player parked in the busiest lane | Remote, same config | Owner question only on a measured flood |

`performance.now()` is fine in `tests/measure/**`; never in `src/sim/` (`sim-determinism-bans`).

## Architecture Patterns

### System architecture (data flow of one tick)

```
 stepWorld(tick)
   |-- update: steerShip per AI ship (id order) --(combat stream draws)--> nav/steer writes
   |       \-- emits steering events (shipTargetLost, achievedDesiredRange, frustrated, planet surface)
   |-- drift + debris (E-150 heat-death blast)
   |-- drain AI events (FIFO, bounded) --> priority onEvent(handler set by params.hs)
   |-- think: for each ship with wakeTick due (tick >= wakeTick, wakeTick = strict-greater conversion)
   |       \-- priority.think: _reconsider -> walk tree (conditions/configurations via WorldView,
   |           draws from the ai stream) -> behaviour -> ShipControl (perform, target, destination,
   |           requestHelp, comms, dockingInstructions, exitSystem) -> params (packed state)
   |-- drain AI events again (help, distress, comms, wormholeSuggested ...)
   |-- departure stand-in: capture (classifyCorridor) / landing test / exit -> retireShip
   |-- proximity pass, sanitize, commit (entityRemoved)
 resolveShots (fire queue: fore and aft requests -> gate -> ledger -> HitReaction -> shipAttacked events
               -> drainAiEventsNow) -> kills (D-13 notifications) -> commit
 app: sim events (comms key+params, NPC witchspace exit) -> UI text expansion -> HUD rows
```

### Recommended project structure
```
src/sim/ai/priority/        # depth 2, AI zone
  engine.ts                 # list walker, reconsider, wake conversion, handler dispatch
  state.ts                  # params packing/unpacking (scan, pc, lc, refs, cd, ws, ...)
  conditions.ts, configurations.ts, behaviours.ts, responses.ts, templates.ts
  trees.ts                  # frozen trader/escort/pirate* priority lists (data)
  comms.ts                  # communicate gate + $commsSettings table (keys only)
src/sim/world/departure.ts  # the D3 seam (dock instructions, exit, launch)
src/sim/npc/behaviours/land.ts, running-defense.ts, close-with.ts
tools/ai-harness/ai-host.ts, ai-record.ts, ai-record.test.ts
tests/oracles/ai/{schema,codec}.ts, ai.self.test.ts, fixtures/<role>/*.json, manifest.json
tests/measure/*.measure.ts + vitest.measure.config.ts
```
`src/sim/ai/priority.ts` (depth 1) becomes the module that `registry.ts` imports and re-exports the engine's `AiModule`.

### Pattern 1: trees as frozen data, functions by id
Priority lists are frozen arrays of `{pre?, cond?, notCond?, config?, beh?, t?, f?, reconsider?}` referencing condition,
configuration and behaviour functions by direct import, built once per role (flags such as
`oolite_flag_surrendersEarly` are tree constants). Per-ship state is only the packed params.

### Pattern 2: one draw at the same site, same order
Every `Math.random()` becomes `ctx.random()` (the ship's `ai` stream) at the same program point and in the same
short-circuit position (e.g. `Math.random() < 0.9 && this.friendlyStation(...)` draws first, `:4233`). Engine-side
`randf()` (performAttack's desired range, performFlee's evasive choice, the forgiveness roll) stays on the `combat`
stream through the existing deferred-entry mechanism (`enter.ts`).

### Pattern 3: strict-greater wake
`wakeTick` is the first tick T with `T / 120 > nowTick / 120 + delay` evaluated in float64 exactly as the JS would
(`_resetReconsideration`, `:231-241`); `nextThinkTick` stays at `MAX_UINT32` (no periodic think); "earlier wins" and
"0 = unset" as Oolite.

### Anti-patterns to avoid
- A class instance, `Map` or closure on an entity (C3); the AI zone lint rejects depth-3 modules and world imports.
- Reusing `ticks()` (round-to-nearest, minimum 1) for Oolite wake times.
- "Fixing" `conditionPlanetExists` or the `!=`/`&` precedence quirks silently.
- Letting an unported behaviour fall back to IDLE in a priority ship without telemetry (C10).
- Reading the hold composition from the pod-release draw at kill time (it does not exist before death; see Open Q 2).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Comment stripping in guards | A new regex stripper | `ts.createSourceFile` token walk (typescript devDependency) | WR-03: regex literals blind the current stripper |
| Oracle fixtures by hand | Hand-written expected decisions | The recorder running the pinned JS | 139 Phase 14 fixtures passed first time this way |
| Systems in range / route | New galaxy search in the AI | Phase 22 `neighbourhood.ts` (order verified vs recorded tables) behind a view member | Order decides `possible[floor(u * n)]` |
| Corridor capture test | New 90 % geometry | `classifyCorridor` (`corridor.ts`) with the NPC pose | Same C, same snapshot |
| Witch-jump blocker constant | A new literal | `WITCH_BLOCK_K` (`countdown.ts:49`) | One source |
| Pod commodity draw | A second goods sampler | The release sampler in `debris.ts` (`getContainersOfGoods` port) on a stateless fork | Keeps the goods rule in one place |
| Message wrapping | A custom wrapper | Port of `printLongText:` (`GuiDisplayGen.m:736-794`) | Fidelity rule |

**Key insight:** every hand-made shortcut in this domain silently moves a draw or a tick, which only shows up minutes
later as a different trajectory; the oracle plus per-site draw tags is the only cheap detector.

## Common Pitfalls

### Pitfall 1: Persistent scan results and stale caches (C3)
**What goes wrong:** treating `oolite_scanResults` and `__cache` as per-think memos changes handler decisions and draw
counts. **How to avoid:** pack them (table above); add oracle scenarios where a handler reads them between wakes.
**Warning signs:** replay divergence inside an event handler, never inside a wake.

### Pitfall 2: Strict-greater wake and float boundaries (C5)
`newwake = clock.adjustedSeconds + delay` in float64, fired when `clock > newwake`. Delays like 0.1 + 0.9 land on
boundaries. **How to avoid:** compute the wake tick by the exact float comparison (Code Example 2), property-test it
against brute force, and run the oracle clock as `tick / 120`.

### Pitfall 3: Scanner order and the 32 cap (M2)
`checkScanner` walks the z-sorted list **downwards from self first, then upwards**, stopping at `MAX_SCAN_NUMBER = 32`
(`ShipEntity.m:8448-8484`, `ShipEntity.h:99`); with 32 ships below in z, none above is scanned. Ships include stations,
the player, cargo pods and wrecks (all `isShip`), filtered by `isValidTarget` and range. `WorldView.scan` is
distance-ordered and uncapped. **How to avoid:** a new `scanner(self)` view member reproducing the walk with an id
tie-break, computed from one per-tick z-sorted list (memoised in the view).

### Pitfall 4: Cross-ship writes and queued delivery (C5)
Oolite writes other ships' `oolite_intership` and group leaders synchronously and runs `doScriptEvent` handlers inside
the caller. Wegolite queues events and drains after all thinks. **How to avoid:** synchronous closed writes for shared
state (above); for help/distress/comms requests posted from a think, consider a drain right after that think (same
bounds) so a higher-id recipient does not decide on stale state in the same tick; take this to the three-model
consensus (it changes event timing, not determinism).

### Pitfall 5: Silent idle (C10, AI-13)
**How to avoid:** a reachability test reading `tests/oracles/ai/fixtures/manifest.json` and the frozen trees: every
behaviour id a tree can request is in `BEHAVIOUR_ROUTES` or in the cut list with a FIDELITY row; in tests, a priority
ship whose `nav.behaviour` has no route posts an `aiFaulted`-style telemetry event (ordinary play keeps the fallback).

### Pitfall 6: Salvage and dumped cargo before Phase 24
Pods carry a commodity since Phase 21, so `conditionScannerContainsSalvageForMe/ForGroup` would send pirates to collect
(`performCollect`, unported). Do **not** cut scoops at the equipment level: `conditionGroupHasEnoughLoot` returns true
when `available == 0` (`:2123`), which would send every pack home at once. **How to avoid:** hide pods from the AI's
salvage predicate (commodity reported null to the AI) so the scan offset draw still happens; NPC `dumpCargo` releases
nothing (the rest of `behaviourPayOffPirates` runs); FIDELITY rows and a tripwire that Phase 24 removes.

### Pitfall 7: D-13 moves existing worlds
Removing the kill-time holder broadcast changes when a `flight-script` holder learns of a dead target (one update later
through its steering). Phase 15-17 kill worlds with a flight-script holder may move by one tick. Criterion 5 requires
the Phase 14 and 17 flight-script and test-pilot worlds to replay byte-identically. **How to avoid:** run every twin and
oracle replay in the D-13 plan; a measured move goes to the standing re-pin approval with its cause.

### Pitfall 8: Player role draws under D8
`playerRoleAssessment` still draws `floor(Math.random() * roleWeights.length)` with eight `player-unknown` entries
(`:1184`, `:1200`), and `ignorePlayerFriendlyFire` draws (`:998`). A static role does not remove the draws.

### Pitfall 9: Hold composition (trader route decisions)
`conditionCargoIsProfitableHere` (`:2500-2561`) sums `price_economic * quantity * (+/-1)` per commodity in the hold;
Wegolite keeps only `cargo` (count) and `cargoKind`, and draws pod goods at release. See Open Question 2.

### Pitfall 10: Entity cap under fights (C12, D-05)
Pods and plates never expire; the debris gates are `0.95 * MAX_ENTITIES` and `0.5 * MAX_ENTITIES` (`debris.ts:279`,
`:286`, quoted `export const DEBRIS_ENTITY_LIMIT = 0.95 * MAX_ENTITIES;`, `export const WRECKAGE_ENTITY_LIMIT = 0.5 * MAX_ENTITIES;`).
A raise to 512 re-derives `POPULATION_DEBRIS_RESERVE = 104` and `POPULATION_ENTITY_LIMIT = 152` (`limits.ts:349`,
`:357`) and the `MAX_WORLD_GROUPS = 256` equality (`limits.ts:312`).

## Code Examples

### 1. Draw-site tagging in the recorder (verified in node:vm this session)
```typescript
// tools/ai-harness/ai-host.ts (sketch). Source: probe in scratchpad, node:vm with filename.
const draw = (): number => {
  const ship = currentShip(); // top of the entry stack
  const site = new Error().stack?.split("\n")[2]?.trim() ?? "unknown";
  const value = ship.draws.next(); // the ship's own scripted sequence
  trace.push({ kind: "draw", ship: ship.id, index: ship.drawCount++, value, site });
  return value;
};
```

### 2. Strict-greater wake tick (C5)
```typescript
// src/sim/ai/priority/engine.ts (sketch). TICKS_PER_SECOND = 120 (src/sim/ai/time.ts:17, quoted
// "export const TICKS_PER_SECOND = 120;"). Oolite: wake when clock > now + delay (ShipEntity.m:2480).
export function wakeTickAfter(nowTick: number, delaySeconds: number): number {
  const wake = nowTick / TICKS_PER_SECOND + delaySeconds; // float64, as the JS computes it
  let t = Math.floor(wake * TICKS_PER_SECOND);
  while (t / TICKS_PER_SECOND > wake) t -= 1; // largest t not past the wake
  while (!(t / TICKS_PER_SECOND > wake)) t += 1; // first t strictly past it
  return Math.max(t, nowTick + 1);
}
```

### 3. The list walker (shape of `_reconsiderList`, `oolite-priorityai.js:84-195`)
```typescript
function walk(ctx: PriorityCtx, list: readonly Entry[]): Behaviour | null {
  for (const e of list) {
    e.pre?.(ctx);                                      // preconfiguration always runs
    const met = e.notCond ? !e.notCond(ctx) : e.cond ? e.cond(ctx) : true; // absent = true
    if (met) {
      e.config?.(ctx);
      if (e.beh) { if (e.reconsider) resetReconsideration(ctx, e.reconsider); return e.beh; }
      if (e.t) { const b = walk(ctx, e.t); if (b) return b; }
    } else if (e.f) { const b = walk(ctx, e.f); if (b) return b; }
  }
  return null;
}
// templateReturnToBaseOrPlanet's entry with the undefined conditionPlanetExists is ported as an entry
// with no `cond` (always true), with a comment citing :6375.
```

## State of the Art

| Old approach | Current approach | When changed | Impact |
|--------------|------------------|--------------|--------|
| Kill-time `shipTargetLost` to every holder | Oolite's narrow rule (D-13) | This phase | One `shipTargetLost` per holder; Phase 15 criterion 1 edited |
| Fire from engine and test pilots only (CBT-15) | AI-decided fire in ordinary play (CBT-19) | Switch-on plan | `fire-decision-source` retired |
| Attack dispatcher with aft/broadside terms false | RUNNING_DEFENSE + CLOSE_WITH_TARGET ported | This phase / 23.1 | `aft-weapon-tripwire` removed |
| HUD clamps at 60 characters | Oolite word wrap | Comms plan | `hud-message-length` guard updated |

**Deprecated/outdated:** PITFALLS M9 ("single FIFO of 4 s") is outdated since quick 261117-pij (ten rows); PITFALLS C4's
"58 `Math.random()` calls" is 36 at the pin; `priority.ts:34-36`'s note that scan results are per-reconsideration is
wrong.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Packing scan/cache/ltcache/refs into number arrays keeps the key count within 32 without an owner amendment | State | Low: may need the 28-cap test raised to 32 (still no snapshot change) |
| A2 | A drain right after each priority think approximates Oolite's synchronous handlers better than the end-of-phase drain | Pitfall 4 | Medium: if wrong, trace replays of group scenarios diverge by a tick; decide by consensus |
| A3 | The D-13 narrowing leaves the Phase 14/17 frozen and test-pilot worlds byte-identical (no flyer targets a dying ship) | Pitfall 7 | Medium: twin re-pins needed |
| A4 | The wormhole expiry for a group follower is `(200000 + sucked masses) / 4000` s, as in `WormholeEntity.m:160-171`, with the leader's mass added by `suckInShip` | D3 jump | Low: affects only when late followers give up |
| A5 | Per-tick cost of ~100 priority ships fits the 16.7 ms p95 frame budget on the remote GPU | Measurements | High: if not, D-05/D14 stop for the owner |
| A6 | The largest anarchy peaks near 134 ships plus debris, below about 200 live entities without the raise | D-05 | Medium: decides the 512 raise |
| A7 | `patrolReportIn` can be a no-op until Phase 25 without changing interceptor decisions | Inventory | Low: verify in the interceptor trace |
| A8 | Pirates and traders never need `entityPersonality` (one comms personality per role; docking lanes cut) | Comms, D-01 | Low |

## Open Questions

1. **Split or not (D-14).** What we know: union 185 functions; pirate-only 45 (1,088 lines); estimated 16 plans for
   Phase 23 and 8 for 23.1 (24 total), or about 22-23 in one phase (Phase 18 had 22). Recommendation: split at the
   boundary below; ordinary play stays AI-off until 23.1's switch-on, so twins and specs move once.
2. **Hold composition for `conditionCargoIsProfitableHere`.** Options: (a) derive the hold's goods from a stateless
   fork (`forkSeed(worldSeed, id, "hold")`) through the same goods sampler the release uses, AI-only, release unchanged
   (FIDELITY row: the released pods are drawn independently until Phase 24); (b) add a hashed hold field (D-08
   amendment); (c) approximate from `cargoKind`. Recommendation: (a), the release unified in Phase 24 when cargo becomes
   player-visible; three-model consensus.
3. **Synchronous vs queued delivery for inter-ship requests.** Recommendation in Pitfall 4; consensus.
4. **`kill-credit-consumers` allow-list.** Recommendation: allow the priority module with the "dead killers get no
   events" argument and a test; consensus, not the owner (D11 unchanged).
5. **`offenceCommittedNearby`, `patrolReportIn`, `shipLaunchedEscapePod` before Phase 25.** Recommendation: no producer
   (police and station have no AI), listed in the reachability manifest as "no producer until Phase 25".

### Recommended split boundary (if the planner splits)
- **Phase 23 (about 16 plans):** 01 docs + D-02/D-11 wording + guard-scanner WR-03 + manifest skeleton; 02 D-13 narrowing
  + priority `onEvent` shell + `MAX_ON_EVENT_HANDLERS` 2 + Phase 15 edit; 03 reference measurements (wreck lifetime,
  slow bump); 04 E-150 port + E-147 amendment (+ wreck change if measured); 05 recorder + core/trader/escort traces;
  06 pirate and group traces; 07 engine core + state packing + wake; 08 view/control growth (scanner, odds, groups,
  stations, systems, cargo, peer writes); 09 trader/escort conditions and configurations; 10 behaviours and responses;
  11 event producers (hit reactions, help, distress, comms, planet surface); 12 docking + launch stand-in (with the
  corridor todo); 13 jump-out + landing; 14 comms HUD (word wrap, 4.5 s, D-10); 15 reachability + no-silent-idle +
  missiles-AI guard + "traffic on, AI off" flag; 16 phase gate (scenarios for criteria 1, 2, 4, 5; QUAL-12; verify-full).
- **Phase 23.1 (about 8 plans):** pirate engine parts + four trees replayed; aft lasers (fixtures first); NPC fuel
  injection (fixtures first); ident-lock todo; fight measurements (D-05, M5, D-09) and the conditional 512 raise;
  switch-on (AI and fire in ordinary play, CBT-19 commit, twin re-pins, 30/60/144 Hz populated fight, browser specs
  opting out with `ai=0`, D14 re-measure); phase gate.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker + Compose (local) | All tests | ✓ | 29.9.3 / 5.7.1 | — |
| Remote test machine wrapper | verify, verify-full, e2e, measurements | ✓ (script present) | `~/.claude/scripts/wegolite-remote-run.sh` | — |
| Oolite checkout | Recorder input | ✓ | HEAD 21978c37b; pin 7437f22 present and ancestor; relevant files unchanged | `git archive 7437f22` tree under `/tmp` |
| `tools/oolite-reference` (headless Oolite 1.93.1-255) | Wreck lifetime, slow bump | ✓ (tool present; runs on remote) | — | none: measurement needs it |
| Remote GPU Playwright MCP | Optional visual checks | ✗ this session (connection refused) | — | Not needed for planning |

**Missing dependencies with no fallback:** none for planning. **With fallback:** the GPU MCP (use specs on the remote).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.1 (+ fast-check 4.11.0); Playwright 1.65.1 for opt-in browser smoke |
| Config file | `vitest.config.ts` (unit: `src/**`, `tests/**`, `tools/**` `*.test.ts`); `vitest.acceptance.config.ts`; new `vitest.measure.config.ts` (Wave 0) |
| Quick run command | `docker compose run --rm test npx vitest run tests/oracles/ai tests/sim/ai` |
| Full suite command | `~/.claude/scripts/wegolite-remote-run.sh run --rm test` (local: `docker compose run --rm test`) |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AI-02 | Port matches oracle traces (walk, params, draws, wakes) for all six roles | replay | `docker compose run --rm test npx vitest run tests/oracles/ai` | ❌ Wave 0 |
| AI-02 | Recorder reruns byte-for-byte from the pinned tree | integration | `docker compose run --rm -v /tmp/oolite-7437f22:/oolite:ro -e OOLITE_SRC=/oolite test npx vitest run tools/ai-harness/ai-record.test.ts` | ❌ Wave 0 |
| AI-02 | AI state survives snapshot round trip; totality | property | `docker compose run --rm test npx vitest run tests/sim/ai/priority-state.property.test.ts` | ❌ |
| AI-02 | Populated fight hashes equal at 30/60/144 Hz | determinism | `docker compose run --rm test npx vitest run tests/sim/world/world-cadence.test.ts` | ✅ (extend) |
| AI-03 | Trader route, flee, help call, dock, jump; escorts formation and defence | scenario | `docker compose run --rm test npx vitest run tests/sim/ai/scenarios` | ❌ |
| WORLD-09 | Dock at 90 %, jump with escorts, land, launch with occupancy wait; no `shipDestroyed`, debris or credit | scenario | `docker compose run --rm test npx vitest run tests/sim/world/departure.test.ts` | ❌ |
| WORLD-09 | Departure paths stay apart | guard | `docker compose run --rm test npx vitest run tests/guards/departure-path.test.ts` | ✅ (allow-list update) |
| CBT-19 | Fore and aft fire through the gate; running defense | oracle + scenario | `docker compose run --rm test npx vitest run tests/oracles/npc tests/sim/npc` | ✅ (extend) |
| CBT-19 | No NPC with missiles reaches an AI | guard | `docker compose run --rm test npx vitest run tests/guards/npc-missiles-tripwire.test.ts` | ✅ (extend) |
| CBT-20 | Injector speed and fuel burn at Oolite's sites | fixture + scenario | `docker compose run --rm test npx vitest run tests/sim/npc/injector.test.ts` | ❌ |
| AI-13 | Every requestable behaviour routed or a recorded cut; no silent idle | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ❌ |
| AI-04 (staged) | Victim by odds, rob demand, attack, break off when losing | replay + scenario | `docker compose run --rm test npx vitest run tests/oracles/ai/fixtures/pirate*` | ❌ |
| QUAL-12 | Frozen 20-seed run 21/21 | acceptance (manual, remote) | `~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance` | ✅ |
| Criterion 5 | Phase 14/17 worlds byte-identical | replay | `docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts` | ✅ |
| Browser | Traffic-on specs unaffected until switch-on; anarchy smoke after | e2e (remote) | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/population-anarchy.spec.ts"` | ✅ (extend) |

### Sampling Rate
- **Per task commit:** targeted Vitest file(s) + `docker compose run --rm lint` + `docker compose run --rm typecheck`.
- **Per plan:** full `test` on the remote; `verify` on the remote for browser-facing plans; the frozen 20-seed run by
  hand for plans touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`.
- **Phase gate:** `verify-full` on the remote (automatic) before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `tests/oracles/ai/{schema,codec}.ts`, `ai.self.test.ts`, `fixtures/manifest.json` — AI-02, AI-13
- [ ] `tools/ai-harness/ai-host.ts`, `ai-record.ts`, `ai-record.test.ts` — AI-02
- [ ] `vitest.measure.config.ts` + `tests/measure/` — D-05, M5, D-09
- [ ] `tests/guards/ai-reachability.test.ts` — AI-13
- [ ] `tests/sim/world/departure.test.ts` — WORLD-09

## Security Domain

ASVS level 1, `security_block_on: high`. A static single-player client: no authentication, sessions or access control.

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | — |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | yes | Total sim functions (fast-check), the v5 snapshot parser and `sanitizeEntity` bounds for every new param shape; zod schema for oracle fixtures |
| V6 Cryptography | no (SHA-256 digests only, `node:crypto`) | — |
| V14 Configuration / supply chain | yes | Recorder runs only pinned files with SHA-256 checks; `check:dist` keeps the harness out of `dist`; harness sentinel |

### Known threat patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Tampered `OOLITE_SRC` executes arbitrary JS in `node:vm` (not a sandbox) | Tampering / Elevation | Digest check before any `runInContext` (copy `PopulatorPinError`); dev-only, never in `src/` |
| Harness or fixture code leaking into the bundle | Information disclosure | `check:dist` + `harness-isolation` guard |
| Malformed params/snapshot crash the fixed step | Denial of service | Totality properties; AI fault containment (`invoke`) |
| Comms text injected into the DOM | Tampering | HUD is Canvas 2D; text from compiled `comms.json` only |
| Event fan-out exhausting the drain (`aiDropped`) | Denial of service | Bounded drains; scenario asserting `aiDropped === 0` under a 60-ship distress storm |

## Sources

### Primary (HIGH confidence)
- `/home/opencode/git/oolite/Resources/Scripts/oolite-priorityai.js` (pin 7437f22, unchanged at HEAD): constructor
  `:38-593`, list walker `:84-195`, `communicate` `:339-403`, `checkScannerWithPredicate` `:689-728`, behaviours
  `:2727-3714`, configurations `:3954-4834`, responses `:4888-6202`, templates `:6263-6476`, comms table `:6674-6719`.
- `Resources/AIs/oolite-{trader,escort,pirate,pirateFighter,pirateFreighter,pirateInterceptor}AI.js`.
- `src/Core/Entities/ShipEntity.m` (`:2480`, `:2692`, `:3892-4683`, `:4801-4839`, `:4967-5000`, `:5099-5115`, `:5811-5852`,
  `:6430-6443`, `:7759-7762`, `:8448-8484`, `:8774-8812`, `:9568-9600`, `:10425-10450`, `:11690-11718`, `:12104-12135`,
  `:12219-12233`, `:12280-12305`, `:12374-12396`, `:12498-12536`, `:12868-12878`), `ShipEntityAI.m` (`:300-479`,
  `:609-640`, `:1423-1437`, `:1591-1604`, `:2392-2459`), `DockEntity.m` (`:249-524`, `:604-783`, `:804-856`, `:906-971`),
  `WormholeEntity.m:160-171`, `OOShipGroup.m:146-166`, `OOJSShip.m` (`:3049-3075`, `:3370-3424`, `:3426-3620`,
  `:3797-3916`), `PlayerEntity.m:10440-10448`.
- Wegolite source read this session: `src/sim/ai/{types,priority,time,registry}.ts`, `src/sim/world/{step,kill,retire,
  ids,limits,view,control,store,world,view-impl}.ts`, `src/sim/npc/{dispatch,enter,fire}.ts`,
  `src/sim/npc/behaviours/attack.ts`, `src/sim/dock/{corridor,geometry}.ts`, `src/sim/world/debris.ts`,
  `src/sim/world/entity.ts`, `src/sim/world/population/spawn.ts`, `tools/ai-harness/{load,host,populator-record}.ts`,
  `tests/guards/*` (eleven tripwires named above), `src/render/hud/{messages,format}.ts`, generated content
  (`dock-port.json`, `comms.json`, `commodities.json`, `auto-ai-map.json`), `package.json`, `vitest.config.ts`.
- Planning: `23-CONTEXT.md`, `ROADMAP.md` Phase 23, `REQUIREMENTS.md`, `research/{SUMMARY,PITFALLS,ARCHITECTURE,FEATURES}.md`,
  `22-12-SUMMARY.md`, `22-16-SUMMARY.md`, the folded todos.

### Secondary (MEDIUM confidence)
- Plan sizing by analogy with Phases 18 (22 plans) and 22 (16 plans).

### Tertiary (LOW confidence)
- None used. No web or Context7 lookup was needed: the phase uses no external library API beyond Node's `node:vm`,
  whose stack-trace behaviour was probed directly.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new dependency; versions read from `package.json`.
- Engine inventory and Oolite semantics: HIGH — computed and read from the pinned source.
- Architecture recommendations (packing, write seam, per-think drain, stand-in geometry): MEDIUM — reasoned from source;
  the oracle will confirm or refute.
- Measurements and sizing: MEDIUM-LOW — not yet measured.

**Research date:** 2026-12-01
**Valid until:** 2026-12-31 (stable: pinned Oolite; re-check if the Wegolite seams change before planning)
