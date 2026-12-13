---
phase: "23"
slug: "priority-ai-traders-and-pirates"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-08"
---

# Phase 23 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Register taken from the `<threat_model>` blocks of plans 23-01 to 23-38 (129 rows, 92 unique IDs; T-23-SC repeats and counts once) and the SUMMARY threat flags (all "None" or "None beyond the register"). The audit ran after the phase closed, so the evidence is the code at 2b3171ca, with the changes of Phases 23.1 and 24. `verify-full` was green at c99aa6b7, and only `.planning/` changed after it. "My run" in the table is the auditor's Docker run of `tools/ai-harness` with Oolite's source mounted (127 of 127 passed, none skipped). For many tests the auditor confirmed the cited line and name without reading the whole body. Seven threats (T-23-12, 28, 29, 40, 48, 50, 54) are closed on a mitigation that a later phase changed or replaced; their rows say how.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Oolite checkout to the dev harness | Pinned Oolite scripts run in `node:vm`, which is not a sandbox; the digest check is the control | JavaScript source, role files |
| Oolite reference container to the repository | Only derived measurements are committed | Numbers and provenance text |
| Recorder to fixtures to the port | Recorded traces are the expected values of the replay tests | Draws, wakes, calls, events, manifest statuses |
| Dev tools to the shipped bundle | The harness must not reach `dist` | None allowed |
| World state to the AI zone | AI code reads through `WorldView` copies and imports only allow-listed modules | Positions, targets, alert and player facts, shared params |
| One AI to another ship | An AI writes itself; a few closed control calls reach group members | Cargo demand, player role, comms personality, leader, owner, escort slot |
| Combat and kill path to AI handlers | Events are queued or delivered inline under fixed budgets | Attacker, victim and target ids |
| AI request to world removal | Docking, jumping and landing retire a ship without kill or credit | Ship id, pose, fuel, held wormhole |
| Caller to station launch | A launch init is checked and capped before the spawn | Spawn init, station slot |
| Station corridor and burning wrecks to damage | The scrape, the pod docking and the heat death credit nobody | Damage records, removals, blast impulse |
| Snapshot to engine state | Stored params and the station record are parsed strictly or repaired | Packed AI params, launch block tick |
| Vendored shipdata to AI facts | The content build validates the ship facts the AI uses | Weapon facings, turrets, missile capacity, escort roles |
| Sim events to HUD text | Keys and ids become text from compiled strings, drawn on a canvas | Comms key and params, sender and blocker ids |
| URL to session flags | Test flags count only with exactly `test=1` | `test`, `clock`, `traffic`, `ai` |
| Tests, measurements and gate runs to phase evidence | Guards carry failing inputs; timing code stays outside the gates | Test results, cost readings |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-23-01 | Tampering | tests/guards/source-scan.ts | medium | mitigate | `withoutComments` uses the TypeScript scanner, so regex and template literals cannot hide code. Pinned by `tests/guards/source-scan.test.ts:55,79,91,110,128`. | closed |
| T-23-02 | Repudiation | ROADMAP/REQUIREMENTS re-mapping | low | mitigate | The re-mapping is recorded in `.planning/REQUIREMENTS.md:122,142,151`, `.planning/ROADMAP.md:496,498,601` and `.planning/PROJECT.md:398`. Document check only; no test applies. | closed |
| T-23-03 | Information disclosure | fixture and repository | medium | mitigate | `tests/fixtures/oolite-reference/wreck-lifetime.json` holds only derived numbers and provenance. `git ls-files` shows no Oolite log, OXP or save file. | closed |
| T-23-04 | Tampering | wreckHeatDrain pins | medium | mitigate | `wreckHeatDrain` is applied in `src/sim/world/step.ts:391-395`. Pinned against the Oolite measurement by `tests/sim/world/wreck-lifetime.oolite.test.ts:164,184` and by `tests/sim/world/debris.test.ts:1336-1343`. | closed |
| T-23-05 | Tampering / Elevation | tools/ai-harness/load.ts | high | mitigate | `readPinnedAiScripts` (`tools/ai-harness/load.ts:179-207`) checks every SHA-256 and throws `AiPinError` before it returns any source; the recorder (`ai-record.ts:2422`) and the walker (`ai-reach.ts:878`) both use it. Refusals `ai-record.test.ts:572-597` and `ai-reach.test.ts:276-288` passed in my run; see observations 1 and 2. | closed |
| T-23-06 | Information disclosure | bundle | medium | mitigate | `tests/guards/harness-isolation.test.ts` keeps the harness out of `src`. `tools/ai-harness/dist-check.ts` scans the bundle in `compose.yaml:125,145,168` and `.github/workflows/pages.yml:50`. | closed |
| T-23-07 | Tampering | fixtures | medium | mitigate | Strict zod schemas in `tests/oracles/ai/schema.ts`. `tests/oracles/ai/ai.self.test.ts:254-264` requires the pin, the digests and an empty `inventory.missing`; the byte-for-byte rerun `tools/ai-harness/ai-record.test.ts:561` passed in my run. | closed |
| T-23-08 | Tampering | view-impl.ts returns | medium | mitigate | The view returns copies (`src/sim/world/view-impl.ts:800-1198`). Pinned by the properties `tests/sim/world/view-facts.property.test.ts:98` and `tests/sim/world/view.test.ts:2426`. | closed |
| T-23-09 | Denial of service | scanner walk | low | mitigate | `MAX_SCAN_NUMBER` 32 (`src/sim/world/view-impl.ts:145`, walk `:869-907`). Pinned by `tests/sim/world/view-scanner.test.ts:120,282`. | closed |
| T-23-10 | Tampering | notifyKill / retireShip | medium | mitigate | `notifyKill` (`src/sim/world/kill.ts:137-151`) tells only a live NPC killer, and `retireShip` (`src/sim/world/retire.ts:46-57`) posts nothing. Pinned by `tests/sim/world/kill.test.ts:346,375,539,584`, `tests/sim/world/retire.test.ts:92,114` and `tests/guards/on-event-handlers.test.ts:68,82`. | closed |
| T-23-11 | Denial of service | priority onEvent | low | mitigate | `priorityOnEvent` (`src/sim/ai/priority/engine.ts:434-454`) uses own-key lookups only, and `invoke` contains a throw (`src/sim/world/step.ts:757-765`). Pinned by the totality property `tests/sim/ai/priority/handlers.test.ts:415` and by `tests/sim/ai/priority-params.test.ts:542`. | closed |
| T-23-12 | Elevation of privilege | writeShared / appointGroupLeader / standDownEscorts | high | mitigate | Closed key and field tables (`src/sim/world/control-impl.ts:144-189`), the actor rule `:254` and the checks in `writeShared` `:414`, `standDownEscorts` `:436` and `appointGroupLeader` `:480`. Plan 23.1-11 now allows `cargoDropped`, with the value 0 only. Pinned by `tests/sim/world/control.test.ts:806-1550` and `tests/sim/world/control-shared.property.test.ts:94,120,144`. | closed |
| T-23-13 | Denial of service | stand-down and distraction fan-out | medium | mitigate | `src/sim/world/control-impl.ts:445-479` walks one escort group or posts to one target, under the budget of T-23-22. Pinned by `tests/sim/world/control.test.ts:1047,1254`. | closed |
| T-23-14 | Tampering | fixtures | medium | mitigate | Same enforcement as T-23-07, over every later fixture. The committed set must equal the scenario list (`tools/ai-harness/ai-record.test.ts:555`), which passed in my run with every rerun. | closed |
| T-23-15 | Repudiation | stub engine answers | medium | mitigate | `tools/ai-harness/ai-host.ts` and `ai-record.ts` cite the C at the stub functions (62 and 22 lines with citations), and 23-07-SUMMARY.md:137 records the review. I compared five citations with the pinned Oolite tree and they point at the named functions. | closed |
| T-23-16 | Denial of service | engine.ts / state.ts | medium | mitigate | Total decode in `src/sim/ai/priority/state.ts:458-525`; a throw is contained at `src/sim/world/step.ts:757-765`. Pinned by `tests/sim/ai/priority/engine.property.test.ts:34,62,85,113` and `tests/sim/ai/priority-state.property.test.ts:298`. | closed |
| T-23-17 | Tampering | determinism | medium | mitigate | Draws use `ctx.random` (`src/sim/ai/priority/engine.ts:190`) and wakes use `wakeTickAfter` (`:153`); a search of `src/sim/ai` finds no other random or clock source. Pinned by `tests/sim/ai/priority/core.replay.test.ts:64,113,311` and the lint probes `tests/guards/sim-determinism-bans.test.ts:420`. | closed |
| T-23-18 | Denial of service | burn loop in applyThrust | medium | mitigate | The loop in `src/sim/npc/flight.ts:186-201` stops at accumulator 0 or fuel 0, and a bad accumulator is repaired at `src/sim/world/sanitize.ts:814-817`. Pinned by the properties `tests/sim/npc/injector.test.ts:150,165`. | closed |
| T-23-19 | Tampering | determinism of criterion-5 worlds (behaviour sites) | medium | mitigate | `maxAvailableSpeed` (`src/sim/npc/flight.ts:169-176`) returns the plain speed for a ship that cannot burn. `tests/oracles/npc/injector/sites.self.test.ts:54` requires a case without injectors at every site, and `tests/sim/npc/injector.test.ts:194` replays them. | closed |
| T-23-20 | Tampering | manifest statuses | medium | mitigate | The status rule and its failing input are in `tests/oracles/ai/ai.self.test.ts:382,394`. The byte-for-byte manifest rerun `tools/ai-harness/ai-reach.test.ts:270` passed in my run. | closed |
| T-23-21 | Repudiation | D-18 producer labels | medium | mitigate | `tests/guards/ai-reachability.test.ts:927` checks every event label against the `src` files that produce it. Synthetic failures at `:943,954,978`. | closed |
| T-23-22 | Denial of service | per-think drain and inline delivery | high | mitigate | 16384 events per tick and inline depth 1 (`src/sim/world/limits.ts:417,428`), 8 passes and 4096 per drain (`src/sim/world/step.ts:95,102`), queue 4096 (`src/sim/world/world.ts:132`). Pinned by `tests/sim/world/ai-drain.property.test.ts:130` and `tests/sim/world/self-delivery.test.ts:273,299`. | closed |
| T-23-23 | Tampering | determinism | medium | mitigate | FIFO drain (`src/sim/world/step.ts:777-818`) and one stream per call (`:734-766`). Pinned by `tests/sim/world/ai-drain.property.test.ts:155` and `tests/sim/world/self-delivery.test.ts:76,203`. | closed |
| T-23-24 | Denial of service | helpers.ts, conditions-combat.ts | medium | mitigate | Every helper and condition is total in `tests/sim/ai/priority/helpers.property.test.ts:54-195` (200 runs). `src/sim/world/step.ts:757-765` contains any throw. | closed |
| T-23-25 | Tampering | determinism (draw order) | medium | mitigate | `scriptedRandom` (`tests/sim/ai/priority/replay.ts:1041`) feeds the recorded draws in order and throws on a draw Oolite never made. Pinned by `tests/sim/ai/priority/conditions-combat.replay.test.ts:172` (offset draw) and `:301` (every condition). | closed |
| T-23-26 | Tampering | comms text on the HUD | low | mitigate | `expandComms` (`src/ui/comms-text.ts:178`) substitutes params into compiled templates and evaluates nothing; the HUD draws with `fillText` (`src/render/hud/draw.ts:1210`). Pinned by `tests/ui/comms-text.test.ts:23,134,215`. | closed |
| T-23-27 | Denial of service | wrap of a very long message | low | mitigate | `wrapMessage` (`src/render/hud/format.ts:108-142`) takes at least one word per pass, so it ends. Pinned for arbitrary strings and widths by `tests/render/hud/wrap.test.ts:154`; see observation 6 on cost. | closed |
| T-23-28 | Tampering | determinism (stream isolation) | medium | mitigate | Phase 24 moved the draw to `src/sim/world/npc-hold.ts:109-137`, still on the stateless "hold" fork (`:130`). `tests/sim/world/hold.test.ts:110,148,162,217` pins that reads leave the ai and combat streams unchanged. | closed |
| T-23-29 | Repudiation | silent cargo divergence later | low | mitigate | The tripwire was retired by Phase 24 (a56e8db7) because its subject is now modelled: changes after spawn are stored in `holdScooped` and `holdDumped` (`src/sim/world/npc-hold.ts:73-102`). FIDELITY.md:328 records it; `tests/sim/world/npc-hold.test.ts:234,275` pins it. | closed |
| T-23-30 | Tampering | commsMessage params | low | mitigate | Key and param validation in `src/sim/world/comms.ts:57-119,143-146` and the actor rule at `src/sim/world/control-impl.ts:525-533`. Pinned by `tests/sim/world/control.test.ts:1923` and `tests/sim/world/comms.test.ts:196`. | closed |
| T-23-31 | Denial of service | comms fan-out | medium | mitigate | Send windows in `src/sim/ai/priority/comms.ts:237-249`, at most 32 scanned recipients and a capped player queue (`src/sim/world/comms.ts:147-165`), under the budget of T-23-22. Pinned by `tests/sim/world/comms.test.ts:137,196,260` and `tests/sim/ai/priority/comms.replay.test.ts:177`. | closed |
| T-23-32 | Denial of service | configurations.ts | medium | mitigate | `tests/sim/ai/priority/configurations.property.test.ts:85` (200 runs) shows every configuration total. The control ignores out-of-domain writes (`src/sim/world/control-impl.ts:336-395`). | closed |
| T-23-33 | Tampering | determinism (draw order) | medium | mitigate | `tests/sim/ai/priority/configurations.replay.test.ts:608` replays every configuration against the recorded draws. `:630` and `:925` pin the draw sites and the early draw of the station choice. | closed |
| T-23-34 | Repudiation / Tampering | departure.ts capture | high | mitigate | `captureDockingShips` (`src/sim/world/departure.ts:748-772`) removes a ship only through `retireShip` (`:765`). Pinned by `tests/sim/world/departure.test.ts:381,420,432` (no kill, debris or AI event) and the call-site guard `tests/guards/departure-path.test.ts:84`. | closed |
| T-23-35 | Denial of service | stepDepartures | low | mitigate | `src/sim/world/departure.ts:651-665,756-771` makes one bounded pass over the live ships. `tests/sim/world/departure.test.ts:473` pins that a malformed dock slot never throws. | closed |
| T-23-36 | Denial of service | launchFromStation | low | mitigate | Launches go through `spawnEntity` (`src/sim/world/departure.ts:1125-1137`) and its entity cap (`src/sim/world/world.ts:963`). Pinned by `tests/sim/world/launch.test.ts:644`; `:820` shows that `src` has no caller yet. | closed |
| T-23-37 | Tampering | determinism | low | mitigate | The launch pose and end come from the station angle and tick (`src/sim/world/departure.ts:814-821,1043-1052,1142-1144`). Pinned by `tests/sim/world/launch.test.ts:169,291,324` and `tests/sim/ai/scenarios/departures.scenario.test.ts:87,125`. | closed |
| T-23-38 | Tampering / Repudiation | exitSystemFor, landing | high | mitigate | `exitSystemFor` (`src/sim/world/departure.ts:1311-1402`), `enterWormholeFor` (`:1536`), `leaveByWitchspace` (`:1607`) and the landing retire (`:732`) use the retire path. Pinned by `tests/sim/world/jump-out.test.ts:87,834` and `tests/sim/npc/land.test.ts:163,183,197,212`. | closed |
| T-23-39 | Denial of service | stepDepartures follower checks | low | mitigate | `stepWormholes` (`src/sim/world/departure.ts:1576-1595`) is one pass over a total decode (`src/sim/ai/priority/state.ts:770-783`). Pinned by `tests/sim/world/jump-out.test.ts:411` and `tests/sim/ai/priority-state.property.test.ts:298`. | closed |
| T-23-40 | Elevation of privilege | behaviours.ts | medium | mitigate | `tests/sim/ai/priority/behaviours.property.test.ts:49` pins that each trader and escort behaviour addresses only the actor, never fires and never writes `fire`. The wider no-fire rule was lifted on purpose by plan 23.1-20 (PROJECT.md:420): `createPriorityAi` sets `fire` (`src/sim/ai/priority.ts:109`), and steering may then only queue a request for the fire gate (`src/sim/world/step.ts:639-658`). | closed |
| T-23-41 | Denial of service | behaviours.ts | medium | mitigate | The same property (`tests/sim/ai/priority/behaviours.property.test.ts:49`, 200 runs per behaviour) shows that none throws. `src/sim/world/step.ts:757-765` contains a throw. | closed |
| T-23-42 | Tampering | determinism of criterion-5 worlds | medium | mitigate | `postCombatReactions` and `postHitReaction` (`src/sim/combat/step.ts:880-931`) only post events and take no draw. `tests/sim/combat/hit-reaction.test.ts:856-968` pins the events; no test counts draws directly, so the pinned fight hash (`tests/app/session/tick-parity.test.ts:1559`) is the check on them. | closed |
| T-23-43 | Repudiation | kill credit on heat death | medium | mitigate | A burnt-out wreck dies with killer `NO_ENTITY` (`src/sim/world/step.ts:394`). Pinned by `tests/sim/world/heat-death-blast.test.ts:228`. | closed |
| T-23-44 | Repudiation | kill-credit-consumers allow-list | medium | mitigate | `tests/guards/kill-credit-consumers.test.ts:199,216` allows `shipKilledOther` only in the priority responses and still bans the credit there. `tests/sim/world/mutual-kill-ai.test.ts:68` covers a mutual kill. | closed |
| T-23-45 | Denial of service | responses.ts | medium | mitigate | `tests/sim/ai/priority/responses.property.test.ts:135` (200 runs) shows every response total. `src/sim/world/step.ts:757-765` contains a throw. | closed |
| T-23-46 | Repudiation | fixture integrity | medium | mitigate | `tools/ai-harness/ai-record.test.ts:561` reruns every scenario from the pinned scripts and compares bytes. It passed in my run. | closed |
| T-23-47 | Tampering | determinism | medium | mitigate | `replayTimeline` (`tests/sim/ai/priority/replay.ts:2371`) compares draws, wakes and returned values per think. `tests/sim/ai/priority/trees.replay.test.ts:346,359` covers every core, trader and pirate fixture, and `:322` is a mutation that must fail. | closed |
| T-23-48 | Tampering | test-flags.ts | medium | mitigate | `ai` counts only as exactly `test=1` with `ai=1` (`src/app/session/test-flags.ts:60`); without the hook no URL changes it. `tests/app/session/test-flags.test.ts:136,143` pins both. The value without the hook is now true, see T-23-54. | closed |
| T-23-49 | Elevation of privilege | missiles to an AI | high | mitigate | The view answers false for `EQ_ESCAPE_POD`, `EQ_ECM` and `EQ_MISSILE` (`src/sim/world/view-impl.ts:980-983`), with `hasEcm` false (`:624`). Pinned by `tests/guards/npc-missiles-tripwire.test.ts:203,452,657`. | closed |
| T-23-50 | Denial of service | AI cost in ordinary play | low | accept | The plan's reason (AI off in ordinary play) ended with plan 23.1-20. The risk is now covered by two soaks inside the 8.3 ms p99 budget and the cap decision (PROJECT.md:419,427); see Accepted risks. | closed |
| T-23-51 | Repudiation | manifest statuses | medium | mitigate | `tests/guards/ai-reachability.test.ts:614,626,634` checks statuses against the port tables and FIDELITY rows. Each rule has a synthetic failing input (`:647-840`). | closed |
| T-23-52 | Tampering | determinism of existing worlds | low | mitigate | The fallback signal compares two locals around the call, stores nothing and needs `drainAfterThink` (`src/sim/world/step.ts:755,767-774`). Pinned by `tests/sim/npc/idle-fallback.test.ts:70,239`. | closed |
| T-23-53 | Repudiation | gate evidence | medium | mitigate | 23-26-SUMMARY.md:117-121 quotes the remote `verify-full` (exit 0 at 00828f6f), the 21 of 21 acceptance run and the two failed runs before it. Document check only; I did not repeat those runs. | closed |
| T-23-54 | Tampering | ordinary-play default | medium | mitigate | The check guarded against a switch-on before Phase 23.1; plan 23.1-20 then switched it on deliberately (PROJECT.md:420), so that risk no longer exists. The new value is `src/app/session/test-flags.ts:34`, pinned by `tests/app/session/test-flags.test.ts:130`. | closed |
| T-23-55 | Tampering | determinism of criterion-5 worlds (flight model) | medium | mitigate | `applyThrust` (`src/sim/npc/flight.ts:211-256`) burns only with an injector and otherwise clamps to the normal speed. Pinned by `tests/sim/npc/injector.test.ts:118,133` (equal to Oolite's ship without injectors). | closed |
| T-23-56 | Repudiation / Tampering | NPC band scrape in collide.ts | medium | mitigate | The scrape is one ledger record with the station as source (`src/sim/combat/collide.ts:767-779`). Pinned by `tests/sim/world/corridor-side-effects.test.ts:271,332` (nobody credited) and `:409,426` (launching ships exempt). | closed |
| T-23-57 | Tampering | pod and plate lane removal | medium | mitigate | `dockDebrisPiece` (`src/sim/world/debris.ts:989-1002`) accepts cargo only and is called from `src/sim/combat/collide.ts:780-786`. Pinned by `tests/sim/world/corridor-side-effects.test.ts:507,523`. | closed |
| T-23-58 | Tampering | determinism of debris goldens and twins | medium | mitigate | A wreck's death goes through `killShip` to `blastDebrisPiece` only (`src/sim/world/kill.ts:191-197`). `tests/sim/world/heat-death-blast.test.ts:273` pins that it draws and spawns nothing. | closed |
| T-23-59 | Tampering | scenario and cadence evidence | medium | mitigate | I found no hash literal in `tests/sim/ai/scenarios/`. Among the Vitest files only `tests/measure/` reads the wall clock, and `vitest.measure.config.ts` includes only `*.measure.ts`. | closed |
| T-23-60 | Tampering | NpcStepFacts plumbing | low | mitigate | The facts are optional and default to documented empty values (`src/sim/world/view-impl.ts:430-437`). Pinned by `tests/sim/world/view-facts.property.test.ts:134`. | closed |
| T-23-61 | Tampering | engine-slot accessors | medium | mitigate | The accessors are no-ops on a component that is not priority-built and write one slot (`src/sim/ai/priority/state.ts:647-697,1248-1277`). Pinned by `tests/sim/ai/priority-state.property.test.ts:141,169,318`. | closed |
| T-23-62 | Tampering | snapshot bound | medium | mitigate | 30 packed keys (`src/sim/ai/priority/state.ts:118-149`) under the limit of 32 (`src/sim/world/limits.ts:35`). Pinned by `tests/sim/ai/priority-params.test.ts:85,321,338`. | closed |
| T-23-63 | Tampering | transient tick budget | low | mitigate | The budget is reset each tick (`src/sim/world/step.ts:154`) and restored as a constant (`src/sim/world/snapshot.ts:2163`). `tests/sim/world/step.test.ts:1280` pins that hash and snapshot ignore it. | closed |
| T-23-64 | Elevation of privilege | ENGINE_EFFECTS | medium | mitigate | The frozen closed table and `applyEngineEffect` (`src/sim/ai/priority/handlers.ts:345-392`) write only the recipient's own slots. Pinned by `tests/sim/ai/priority/handlers.test.ts:144,225-394`. | closed |
| T-23-65 | Denial of service | many-row messages | low | mitigate | The area drops old rows (`src/render/hud/messages.ts:231-234`) and the draw takes at most ten (`src/render/hud/draw.ts:1199`). The wrap is shown to end by `tests/render/hud/wrap.test.ts:154`. | closed |
| T-23-66 | Repudiation | removed guard budget | low | mitigate | `tests/guards/hud-message-length.test.ts:54,63,72` checks that messages reach the HUD whole. `:112` fails on a synthetic path that clamps to one row. | closed |
| T-23-67 | Tampering | blockerId to display name | low | mitigate | `blockingShipName` (`src/app/session/hyperspace-controller.ts:179-190`) uses compiled names, and an id no longer in the world reads "a ship". Pinned by `tests/app/session/hyperspace-controller.test.ts:665,794`. | closed |
| T-23-68 | Tampering | determinism | low | mitigate | `blockingShip` (`src/sim/world/ship-field.ts:182-211`) is a pure function of positions, masses and ids; Phase 24 added debris as blockers. Pinned by `tests/sim/world/ship-field.test.ts:488,500,510,547`. | closed |
| T-23-69 | Information disclosure / Tampering | sharedParam | medium | mitigate | Only the keys `cd`, `prole` and `crp` are readable, as copies (`src/sim/world/view-impl.ts:233-263,1185-1191`). Pinned by `tests/sim/world/view.test.ts:1477,1732,2426`. | closed |
| T-23-70 | Tampering | determinism of derived facts | low | mitigate | Alert and score are computed from world state on each read (`src/sim/world/view-impl.ts:695-764,1129-1142`). Pinned by `tests/sim/world/view-alert.test.ts:107,371,624`. | closed |
| T-23-71 | Denial of service | fan-outs | medium | mitigate | Help and distress calls walk one group or one scan (`src/sim/world/requests.ts:84-116,161-170`), under the budget of T-23-22. Pinned by `tests/sim/world/requests.test.ts:826`. | closed |
| T-23-72 | Tampering | determinism of engine draws | medium | mitigate | The distress gate takes one draw from the ship's combat stream (`src/sim/world/requests.ts:152-160`). Pinned by `tests/sim/world/requests.test.ts:305,332,345,371`. | closed |
| T-23-73 | Elevation of privilege | offerEscort writes | medium | mitigate | `src/sim/world/requests.ts:184-341` refuses in the C's order before any write; group writes now use `addGroupMember` (plan 23.1-23). Pinned by `tests/sim/world/requests.test.ts:424,488,522,549,577,630,791`. | closed |
| T-23-74 | Tampering | StationRecord.launchBlockedUntil parse | medium | mitigate | The snapshot parse requires a uint32 (`src/sim/world/snapshot.ts:1563-1574`), the sanitiser drops a bad value (`src/sim/world/sanitize.ts:1264-1277`) and `isPristineStation` covers it (`src/sim/world/world.ts:376`). Pinned by `tests/sim/world/station-launch-record.test.ts:52,136,169,200`. | closed |
| T-23-75 | Repudiation | residual lists | medium | mitigate | `tests/sim/ai/priority/trees.replay.test.ts:389` allows a residual only where Oolite nested an event to another ship. `:411` is the mutation of the empty-list rule. | closed |
| T-23-76 | Repudiation | residual lists and the D-16 row | medium | mitigate | `tests/sim/ai/priority/residuals.ts` gives each entry a kind and a reason, and FIDELITY.md:335 quotes them. `tests/sim/ai/priority/d16.replay.test.ts:94,126,179,189` checks the kinds and requires no self-delivery residual. | closed |
| T-23-77 | Tampering | determinism | medium | mitigate | `tests/sim/ai/priority/escort.replay.test.ts:162,175` replays every escort and group fixture through the comparison of T-23-47. `:136` and `:279` are mutations that must fail; one think of `escort/escort-dock` is an explicit, tested exclusion (`:207`). | closed |
| T-23-78 | Tampering | wakeTickAfter (determinism of wake ticks) | medium | mitigate | `src/sim/ai/time.ts:77-94`. `tests/sim/ai/priority/wake.property.test.ts:45,61` (1000 runs each) compares it with a linear search, and `tests/sim/ai/time.test.ts:94` has fixed cases. | closed |
| T-23-79 | Tampering | engine state across control calls | medium | mitigate | The write-through rule is stated at `src/sim/ai/priority/engine.ts:34-40` and `state.ts:57-64`; slots are read and written at the point of use. Pinned by `tests/sim/ai/priority/handlers.test.ts:460` and `configurations.replay.test.ts:811`. | closed |
| T-23-80 | Tampering | setTarget's script-side clear | medium | mitigate | `src/sim/world/control-impl.ts:303-355`. Pinned by `tests/sim/world/control.test.ts:1580`, with the coexistence property at `:1791`. | closed |
| T-23-81 | Denial of service | launchFromStation with a non-priority init | low | mitigate | The launch is refused before any spawn (`src/sim/world/departure.ts:1105-1108`). Pinned by `tests/sim/world/launch.test.ts:191,210`. | closed |
| T-23-82 | Tampering | escort capacity at spawn | medium | mitigate | `setUpEscorts` counts every processed slot, empty-role slots included (`src/sim/world/population/escorts.ts:176-211`), and the spawn passes it on (`spawn.ts:518`). The anaconda case `tests/sim/world/population/spawn-ai.test.ts:163` expects 10 for 8 placed escorts. | closed |
| T-23-83 | Tampering | stored `def` across a long fight | medium | mitigate | Writes prune dead ids and stay within `MAX_DEFENSE_TARGETS` (`src/sim/ai/priority/state.ts:905-949`). Pinned by `tests/sim/ai/priority-state.property.test.ts:212,234,293`. | closed |
| T-23-84 | Denial of service | module evaluation of the priority files | medium | mitigate | One composition root builds the tables (`src/sim/ai/priority.ts:58-80`), and `eslint.config.js:254` stops the leaf files importing it. Pinned by `tests/sim/ai/priority/import-order.test.ts:36`. | closed |
| T-23-85 | Tampering | the held-wormhole marker | low | mitigate | Written in `src/sim/world/departure.ts:1457-1474`; cleared on a ship target (`src/sim/world/control-impl.ts:264,320,347`) and by `resumePostProximityAlert` (`src/sim/npc/avoid.ts:128-136`). Pinned by `tests/sim/world/jump-out.test.ts:507,592,726,754,810`. | closed |
| T-23-86 | Elevation of privilege | AI-zone import allow-list (`eslint.config.js`) | medium | mitigate | The allow-list patterns are at `eslint.config.js:242,254`. `tests/guards/ai-zone.test.ts:298,820` probes them with real lint runs. | closed |
| T-23-87 | Tampering | `weaponFacings`, `turretCount`, `missileCapacity` facts | medium | mitigate | Schema bounds in `src/content/schemas/ship-npc.ts:76,155,160,272` and fallbacks in `src/sim/npc/stats.ts:278-344`. Pinned by `tests/content/ships-npc.test.ts:803,839,887,914` and `tools/oolite-ingest/convert/npc-ships.test.ts:1247,1270`. | closed |
| T-23-88 | Repudiation | the missiles tripwire | medium | mitigate | `tests/guards/npc-missiles-tripwire.test.ts:218` is the positive witness. `:235,249,267` are three synthetic inputs that must fail. | closed |
| T-23-89 | Denial of service | `threatAssessment`, `roleInCategory`, `maxSpeed` | medium | mitigate | `src/sim/world/threat.ts:131-214` is total with a floor of 0.1 (`:210`). Pinned by `tests/sim/world/view.test.ts:2464` (200 runs). | closed |
| T-23-90 | Tampering | determinism (streams and hashes) | medium | mitigate | The view holds no stream and writes nothing to the world; `locationFromCode`, added by 23.1, draws only from the caller's `random` (`src/sim/world/view-impl.ts:402-410,1009-1013`). Pinned by `tests/sim/world/view.test.ts:2426` and `hold.test.ts:110`. | closed |
| T-23-91 | Repudiation | `fakeView` answers | medium | mitigate | `fakeView` (`tests/sim/ai/priority/replay.ts:327`) throws when a fixture lacks an answer. Pinned by `tests/sim/ai/priority/fake-view.test.ts:110-158,240`. | closed |
| T-23-SC | Tampering | npm installs | low | accept | `package.json` and `package-lock.json` are byte-identical from before the phase to its last commit (8c558ed3^ to bd0732a6), so it installed nothing. See Accepted risks. | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-23-01 | T-23-SC | the phase changed neither `package.json` nor `package-lock.json` (8c558ed3^ to bd0732a6) | plans 23-01 to 23-38 | 2026-12-08 |
| AR-23-02 | T-23-50 | the plan accepted the cost because the AI was off in ordinary play; since plan 23.1-20 it is on. The risk is now bounded by measurement: the budget is a p99 step of 8.3 ms, and the soaks measured 1.834 and 1.861 ms at a peak of 149 entities (Phase 23.1) and 2.169 and 2.182 ms at 167 (Phase 24), on one desktop-class machine in Node, not in a player's browser; at most 256 entities and 16,384 AI events per tick. Repeat the soak when the populated fight changes | plan 23 threat model; new rationale from the soak decisions in PROJECT.md | 2026-12-08 |

*Accepted risks do not resurface in future audit runs.*

**Notes (not gaps):**

- The checks that rerun the Oolite scripts (digest refusals, fixtures, manifest) skip without `OOLITE_SRC`, so no gate runs them. They passed in the audit. `loadAiLibrary` (`tools/ai-harness/load.ts:128`), the older development-only loader, has no digest check.
- T-23-34: the departure guard scans for `killShip(` and `retireShip(`, not for a direct `store.kill(`. Today's direct calls remove only pods and plates, or sit in an unreachable rollback.
- T-23-27 and T-23-65: `wrapMessage` always ends, but its cost grows with rows times words, not linearly as the plans say. Its texts come from compiled strings.
- Register text that no longer matches the code: `cargoDropped` is now writable with the value 0, the ban on the `fire` param and `AI_DEFAULT` false ended with Phase 23.1, the cargo tripwire ended with Phase 24, and the fallback name of T-23-67 is now "a ship".
- The open points are in the todo `2026-12-08-security-audit-test-gaps.md`.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-08 | 92 | 92 | 0 | gsd-security-auditor (opus, read evidence for every threat; ASVS 1, block_on high) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-08
