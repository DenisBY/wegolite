---
phase: "29"
slug: "planet-and-sun-contact"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
block_on: "high"
register_authored_at_plan_time: true
created: "2026-12-16"
---

# Phase 29 — Security

> Threat register, accepted risks and audit trail. 14 threats (T-29-01 to T-29-13, and T-29-SC, which all three plans repeat), audited by gsd-security-auditor (opus) at ASVS L1, block_on: high. Phase start edca0bd7; audited tree: main at f415586f. Verdict: SECURED, 0 open.

## Threat register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|---|---|---|---|---|---|---|
| T-29-01 | Denial of service | `stellarContacts`, `applyLedger` | medium | mitigate | src/sim/combat/stellar.ts:105 (finite reach, strict comparison; a NaN coordinate compares false). src/sim/combat/ledger.ts:312-337 (skips a missing, dead, doomed or foreign-kind target and an unstepped world). Tests: tests/sim/combat/stellar.test.ts:503, stellar.property.test.ts:106 and :145, ledger.test.ts "applyLedger stellar records". Planted faults: without the finite check 2 tests fail; with wrecks let through the ledger 1 fails | closed |
| T-29-02 | Tampering | a second player death path | high | mitigate | The pass only returns records (stellar.ts:63). They join the queue at src/sim/combat/step.ts:1260, and the one `killPlayer` call is step.ts:1362. The ledger only sets `outcome.playerDeath` (ledger.ts:312-325). tests/guards/player-death-producer.test.ts has no commit in the phase range and is green. Planted faults: a `playerDestroyed` push in the ledger, and a `killPlayer` call in sim.ts, each fail the guard | closed |
| T-29-03 | Elevation of privilege | kill credit or legal change from a body's id | medium | mitigate | ledger.ts:334 through `creditedKiller` (:491-497), which gives NO_ENTITY for an id that is neither the player nor a ship in the store. Tests: stellar.test.ts:126 (tally and legal status unchanged, no `killRewarded`, no `legalStatusChanged`), ledger.test.ts:564. Planted fault: crediting the player fails 12 cases in the two files | closed |
| T-29-04 | Information disclosure / injection | the cause line | low | mitigate | src/ui/game-over.ts:131-134 (fixed texts for planet and sun, "Destroyed" for any other culprit), :100 (names from compiled content only), :238 (`textContent`). src/app/session/event-router.ts:1445 (the station name comes from the compiled spec, only when its key equals the culprit). Tests: tests/ui/game-over.test.ts:396, :408; tests/app/session/death-flow.test.ts:883 and the station-name block before it. Planted faults: showing the key fails 1 test; `innerHTML` fails 3 | closed |
| T-29-05 | Denial of service | `stellarContacts` over the store | medium | mitigate | stellar.ts:91-95 (one pass over the live list, at most two distance tests per entity). Tests: stellar.property.test.ts:106, :145 (300 runs each, NaN and infinite values included); tests/sim/combat/kill.property.test.ts "random fights across a planet's surface" (read, not run by the auditor) | closed |
| T-29-06 | Elevation of privilege | a bounty or legal change for a ship the planet killed | medium | mitigate | Same code as T-29-03. Test: stellar.test.ts:303 (a ship the player's laser left with 1 energy: killer NO_ENTITY, no reward, standing unchanged), for both bodies. It fails under T-29-03's planted fault | closed |
| T-29-07 | Tampering | the landing exemption as a general shield | low | accept | Reason checked and correct, see Accepted risks. Code: stellar.ts:94. Tests: stellar.test.ts:434 (dies at the sun), :444 (dies once it avoids a collision). Planted faults: honouring the saved behaviour fails 1 test; sparing landers at the sun fails 2 | closed |
| T-29-08 | Denial of service | an arrival or a launch inside a body, an endless death loop | high | mitigate | tests/sim/world/buoy-clearance.test.ts:136 (all 2,048 layouts, 1,000 m spare). src/sim/sim.ts:290-292 (no contact pass on the jump tick), held by stellar.test.ts:196 and :372; NPC launches from the planet: :485. Planted faults in src/sim/world/layout.ts: witchpoint near the planet, and station at half its distance, each fail the sweep; without the jump gate 2 tests fail. The auditor also ran the real functions over all 2,048 layouts: 81,920 arrivals, nearest 215 km from a contact; every launch plus 120 further ticks, nearest 27 km; no death | closed |
| T-29-09 | Denial of service | many wrecks exploding at once | low | accept | Bound checked, but the reason's wording is out of date, see Accepted risks. Code: src/sim/world/debris.ts:301 (`MAX_WRECKS` 3), src/render/bodies/explosions.ts:139 (pool of 16), :553 (`takeSlot`). Tests: tests/render/explosion-layer.test.ts:771, :802, :822 | closed |
| T-29-10 | Elevation of privilege | kill credit through the wreck's explosion | medium | mitigate | src/sim/world/kill.ts:208-215 and src/sim/events.ts:400 (a separate event with position, radius and velocity only); event-router.ts:1043 reads nothing else. tests/guards/kill-credit-consumers.test.ts has no commit in the range. Tests: tests/sim/world/kill.test.ts:197, heat-death-blast.test.ts "posts one wreckExploded". Planted faults: reading `killer` in the router fails the guard; a `killer` on the event fails kill.test.ts | closed |
| T-29-11 | Information disclosure | an entity id leaving `src/sim` | low | mitigate | events.ts:400 has no id field; kill.test.ts:197 compares the event's exact keys; tests/guards/entity-id-scope.test.ts:216. Planted faults: an id on the event fails kill.test.ts; naming `EntityId` in the router fails the guard | closed |
| T-29-12 | Tampering | a non-finite buoy offset poisons the torus factor | medium | mitigate | src/sim/world/snapshot.ts:1597 (parser bounds), src/sim/world/step.ts:821 (repair before every world step), src/sim/flight/torus.ts:95-104 (clamp). Tests: tests/sim/torus.test.ts:605 (both buoys destroyed), tests/sim/world/sanitize.test.ts:2387, snapshot-codec.test.ts "buoy bounds". Planted faults: removing the step repair, the offset repair, the parser bound or the clamp each fails at least one test. See observation 1 | closed |
| T-29-13 | Repudiation | a failing acceptance run hidden by a rerun or a changed threshold | high | mitigate | tests/guards/frozen-harness.test.ts:222 (SHA-256 pins), unedited in the range. No commit of the range touches tests/acceptance, tests/measure or package.json, and no commit uses the detector-change trailer. Raw logs in /tmp/wegolite-29: acceptance, collisions and traffic each exit 0 with 21 passed at snapshot 81f540a8; `src/sim`, `src/content` and the harness are unchanged since then. The soak's exit 1 is recorded openly in 29-03-SUMMARY.md. Planted fault: a changed `TRAFFIC_HORIZON_TICKS` fails the guard | closed |
| T-29-SC | Tampering | npm, pip and cargo installs (plans 29-01 to 29-03) | high | mitigate | No commit of edca0bd7..HEAD, merge parents included, touches package.json, package-lock.json, the Dockerfile or compose.yaml. Outside `src`, `tests` and `.planning` the range changes only CHANGELOG.md and FIDELITY.md | closed |

## Trust boundaries

| Boundary | Description | Data crossing |
|---|---|---|
| simulation state -> contact pass (01, 05) | positions and radii from the sim and compiled content; a bad value must not kill or throw | positions, radii, behaviour ids |
| entity store -> contact pass (05, 06, 07) | every live entity, a restored snapshot's included | positions, radii, behaviour ids |
| NPC AI -> its own survival (07) | an AI module chooses the behaviour that the exemption reads | `LAND_ON_PLANET` |
| death cause -> DOM (04) | the culprit key decides a text on the game-over screen | culprit key, compiled names |
| simulation events -> render layer (09, 10, 11) | the router hands a wreck's explosion to the pool | position, radius, velocity |
| world state -> flight model (12) | a buoy's liveness and offset decide the torus factor | static health, buoy offset |
| arrival and launch poses -> contact pass (08) | a pose inside a body would kill at once | witchpoint and dock-mouth positions |
| acceptance run -> phase record (13) | a run result or a threshold could be changed after the fact | logs, exit codes, pinned files |

The last two rows were added by the auditor, for T-29-08 and T-29-13: the plans' boundary tables have no row for them.

## Accepted risks

| Risk ID | Threat | Rationale | Check |
|---|---|---|---|
| AR-29-01 | T-29-07 | Only the sim's own AI sets the landing behaviour; the exemption ends with the behaviour and never covers the sun | Correct. The one writer in `src` is src/sim/npc/enter.ts:133, reached from behaviours-pirate.ts:116 and responses.ts:721. A world snapshot could also restore the behaviour, but nothing in `src/app` calls `restoreWorld` |
| AR-29-02 | T-29-09 | At most 3 wrecks per kill and a fixed pool of 16; peak draw calls do not rise; the layer draws on more frames, up to 4.5 s after a burn-out | The bound holds. The plan's words "overwrites its oldest entry" are out of date: since afeb56f3 an add takes a slot that no longer draws, and replaces the earliest start only when all 16 draw |

## Unregistered flags

None. 29-03-SUMMARY.md states none; 29-01 and 29-02 have no "Threat Flags" section. The review fixes (`clear()` on docking, `takeSlot`) add no input, storage or network surface.

## Observations (none blocking)

1. **T-29-12:** `torusFactor`'s clamp stops an infinite distance but lets NaN through. With a NaN offset planted after a step, the next tick had factor NaN and speed 0. The position stayed finite, and the tick after that was healthy (src/sim/flight/sanitize.ts:106 and the world repair). The auditor found no writer that produces a NaN offset from finite input.
2. **T-29-08:** the sweep holds its own copy of the arrival limit (12,800 m) and never calls `applyWitchpointArrival`. A later change to src/sim/hyperspace/arrival.ts would not fail it. The auditor's sweep covers today's code only.
3. **T-29-13:** the soak still ends with class 5 at 2 in each run. 29-REVIEW-DISPOSITION.md lists it as open (IN-01). The acceptance evidence is in /tmp, so it will not survive a reboot; only the SUMMARY is durable.

## What the audit ran

- Baseline in local Docker: 21 test files of the phase, 668 passed.
- 21 planted faults, each a scratch copy mounted read-only over one file. All 21 were caught by at least one test. For T-29-02 the guard alone caught the extra push in the ledger; stellar.test.ts stayed green.
- One scratch test (the sweep of T-29-08 and the NaN case of T-29-12).
- Git checks over the range, merge parents included.
- The scratch directory is deleted, no tracked file changed, nothing committed.

## What the audit did not check

- The full suite, `verify`, `verify-full`, the browser specs, `test:oolite-src` and the remote machine.
- The acceptance runs and the soak were not rerun; the auditor read their logs.
- tests/sim/combat/kill.property.test.ts and the departures scenario: read in the diff, not run.
- The Oolite citations in the code and in FIDELITY.md.
- The codebase-memory tools were not available to the auditor, who used `rg` and file reads.
