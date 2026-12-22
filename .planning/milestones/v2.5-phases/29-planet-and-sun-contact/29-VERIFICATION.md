---
phase: 29-planet-and-sun-contact
verified: 2026-12-16T21:30:00Z
status: passed
score: 5/5 must-haves verified
covered_files:
  - ".planning/phases/29-planet-and-sun-contact/29-01-PLAN.md"
  - ".planning/phases/29-planet-and-sun-contact/29-01-SUMMARY.md"
  - ".planning/phases/29-planet-and-sun-contact/29-02-PLAN.md"
  - ".planning/phases/29-planet-and-sun-contact/29-02-SUMMARY.md"
  - ".planning/phases/29-planet-and-sun-contact/29-03-PLAN.md"
  - ".planning/phases/29-planet-and-sun-contact/29-03-SUMMARY.md"
  - "CHANGELOG.md"
  - "FIDELITY.md"
  - "src/app/probe.ts"
  - "src/app/session/event-router.ts"
  - "src/app/session/render-driver.ts"
  - "src/app/session/traffic.ts"
  - "src/content/explosions.ts"
  - "src/content/schemas/explosion.ts"
  - "src/render/bodies/explosions.ts"
  - "src/sim/combat/death.ts"
  - "src/sim/combat/ledger.ts"
  - "src/sim/combat/stellar.ts"
  - "src/sim/combat/step.ts"
  - "src/sim/events.ts"
  - "src/sim/flight/torus.ts"
  - "src/sim/npc/behaviours/land.ts"
  - "src/sim/sim.ts"
  - "src/sim/world/debris.ts"
  - "src/sim/world/kill.ts"
  - "src/sim/world/population/pirates.ts"
  - "src/sim/world/step.ts"
  - "src/ui/game-over.ts"
  - "tests/app/dispose.test.ts"
  - "tests/app/session-order.test.ts"
  - "tests/app/session/death-flow.test.ts"
  - "tests/app/session/event-router-wreck.test.ts"
  - "tests/app/session/render-driver.test.ts"
  - "tests/app/session/traffic.test.ts"
  - "tests/guards/v25-seams-tripwire.test.ts"
  - "tests/measure/soak.measure.ts"
  - "tests/render/explosion-layer.test.ts"
  - "tests/sim/ai/scenarios/departures.scenario.test.ts"
  - "tests/sim/combat/kill.property.test.ts"
  - "tests/sim/combat/ledger.test.ts"
  - "tests/sim/combat/stellar.property.test.ts"
  - "tests/sim/combat/stellar.test.ts"
  - "tests/sim/torus.test.ts"
  - "tests/sim/world/buoy-clearance.test.ts"
  - "tests/sim/world/heat-death-blast.test.ts"
  - "tests/sim/world/kill.test.ts"
  - "tests/sim/world/stellar-cadence.test.ts"
  - "tests/ui/game-over.test.ts"
covered_digest: "v4:sha256:79e4cb494c7e59a5be6ab1b5122e9f133b614457541733363d7085502a40b329"
behavior_unverified: 0
overrides_applied: 0
---

# Phase 29: Planet and Sun Contact Verification Report

**Phase Goal:** The planet and the sun are solid and lethal as in Oolite, for the player and for NPC ships, with the cause of death named, while ships landing on the planet still land; a burnt-out wreck's explosion becomes visible and the torus drive reads the live buoys.
**Verified:** 2026-12-16
**Status:** passed
**Re-verification:** No, initial verification

Stance: the starting hypothesis was that the tasks were done and the goal missed. Every truth below was checked against the working tree (HEAD `e84ba86d`). The code is that of `92a9694c`: `git diff --name-only 92a9694c HEAD` lists only three `.planning/` documents. The SUMMARY claims were not used as evidence. Nothing falsified a truth.

Skills read: `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render budget is touched by this phase beyond the explosion layer's existing pool, so no three.js skill was loaded).

## Goal Achievement

### Observable Truths (ROADMAP success criteria, the contract)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A player ship that touches the planet or the sun (sphere contact on the body's own radius, not on the atmosphere or corona) is destroyed on that tick through the one player death path, with no bounce, no shield step, nobody credited and no legal change, and the game-over screen names the planet or the sun | VERIFIED | `src/sim/combat/stellar.ts:64-125`: `touches` is the strict `dx2+dy2+dz2 < (r1+r2)^2` on `layout.planet` / `layout.sun` (the layout radii), a non-finite reach or a NaN coordinate is no contact; the pass only returns `HitRecord`s of kind `"stellar"`, amount 0, source `PLANET_ID` / `SUN_ID`. Wired in `src/sim/sim.ts:288-292` (after the world step, before `resolveShots`, skipped when `jumped`: D-17, D-18) and `src/sim/combat/step.ts:1260` (`records.push(...stellarRecords)` after the collision block, outside its gates). `src/sim/combat/ledger.ts:312-336` handles `"stellar"` before the amount check: the player's record needs a combat state, no earlier death in the call and `mode === "inFlight"`, sets the energy to 0 and `outcome.playerDeath = playerDeathCause(...)`; no `shipHit`, no `routeDamage`, no reaction, no credit. The only `killPlayer(` call is still `step.ts:1362` (guard `player-death-producer.test.ts` passes unedited). `src/sim/combat/death.ts:40-44,74` gives the culprit `planet` / `sun` from the body id. `src/ui/game-over.ts:116-137` is a switch over `laser`, `scrape`, `stellar`, `heat` with no default; stellar gives `CAUSE_CRASHED_INTO_PLANET` / `CAUSE_FLEW_INTO_SUN`. Run here (Docker): `stellar.test.ts` 94, `ledger.test.ts` 39, `game-over.test.ts` 28, `death-flow.test.ts` 32, `player-death-producer`, `dead-mode-gates`, `v25-seams-tripwire`: all green. Own mutations of `stellar.ts` mounted over the file: `<=` instead of `<` fails the "exactly at the reach" case (2 failures); the pass also running on the sun for a lander fails 2 cases. The jump-tick and push-order mutations are recorded in 29-01-SUMMARY (not repeated). The live look is in `29-DEEP-VERIFY.md`: dead 71.7 m above the surface, cause `stellar`/`planet`, both screens readable. |
| 2 | An NPC ship that touches the planet or the sun is destroyed the same way and credits nobody; a ship landing on the planet is not destroyed, by the rule measured in headless Oolite (recorded as a FIDELITY divergence); every hull that launches from the planet clears it at the 250 m launch altitude | VERIFIED | NPC half: `stellar.ts:92-96` walks `world.store.live` in ascending id, only when the world was stepped, filtered by `canCollide` (`src/sim/world/entity.ts:400-406`: not dead, not a wreck, not in tow). Ledger `ledger.ts:327-336`: `energy = 0`, collected once with `creditedKiller` (a body id credits nobody). Landing exemption `stellar.ts:73,109-116`: `LAND_ON_PLANET`, or (D-01a) `AVOID_COLLISION` with `LAND_ON_PLANET` saved and an AI; the exemption is for the planet only (`touches(sphere, layout.sun)` has no landing term) and a follower is not exempt (D-02). Own mutation: removing the D-01a clause fails `stellar.test.ts` ("should live at the planet while it dodges...") and the two dodging-lander scenarios in `departures.scenario.test.ts`; all four landing directions and the sun case pass on the real tree (`departures.scenario.test.ts` 7 passed here, `stellar.property.test.ts` 2, `kill.property.test.ts` and `stellar-cadence.test.ts` pass in the same run set). Launch clearance: `buoy-clearance.test.ts` (6 passed here) sweeps the arrival and launch poses of all 2,048 systems, and the catalogue test in `stellar.test.ts` covers every NPC hull launched from the planet. FIDELITY rows 403 (contact) and 404 (landing, D-01, D-01a, D-02) and E-273, E-401 are rewritten; PROJECT.md rows 468 and 469 record the decisions; the reviewer votes agree on D-01, D-03, D-05 (29-REVIEWS.md line 69). The measurement behind D-01 is outside the repository (`/home/opencode/oolite-probes/phase-29-landing/`), cited in CONTEXT and RESEARCH, not re-run here. |
| 3 | A burnt-out wreck that explodes shows Oolite's wreckage explosion on screen, and nobody is credited with the kill | VERIFIED | `src/sim/world/kill.ts:205-216`: `killShip` posts the render-only `wreckExploded` (value copies of position, radius and total velocity, no id, no killer) for `kind === "wreckage"`, with or without a debris context, and still no `shipDestroyed`. `src/sim/events.ts:~395-405` declares it; `src/app/session/event-router.ts:174,220,1043-1056` routes it to the explosion layer with the compiled setting and `{ flash: false, velocity }`, reading scene and setting at call time (traffic off: nothing drawn, nothing thrown). `src/app/session/traffic.ts:394-433` finds `oolite-wreckage-explosion` in the compiled explosions (present once in `src/content/generated/explosions.json`; generated content is unchanged by the phase) and `start-session.ts:361` passes the catalogue. Tests run here: `kill.test.ts` 61, `heat-death-blast.test.ts` 5, `event-router-wreck.test.ts` 8, `capsule-explosion-tripwire.test.ts` (token `explosionType` absent from `src/` logic), `explosion-layer.test.ts` was in the verify-full run. The two review fixes (WR-01 a live cloud is replaced only when no slot is free; IN-03 the layer is cleared on `docked`) are in `render/bodies/explosions.ts` and `event-router.ts:1330`, tested. Live: 29-DEEP-VERIFY row 5, a second pale cloud without flash, gone about 4.3 s after the kill. FIDELITY E-150 is a recorded divergence (one cloud for all five models, fragment sprites deferred, todo `2026-12-16-explosion-fragment-sprites`). |
| 4 | A destroyed buoy no longer caps the torus factor, and a buoy that has moved counts where it is | VERIFIED | `src/sim/flight/torus.ts:52-88`: `nearestSurfaceDistance(position, layout, ships?)` skips a buoy whose `ships.buoy(key).alive` is false and measures a moved one at `layout position + offset`; without the field both buoys count as alive and unmoved. `engageTorus` and `stepTorus` pass `ships` (`flight/step.ts:391`; `sim.ts:145` builds the field). The dust effect reads the same live buoys: `render-driver.ts:~695-708` passes `createShipField(world, undefined, undefined)` (timing difference between the drive and the dust is documented and tested). `tests/sim/torus.test.ts` (33 passed here) holds the destroyed, moved, unchanged-number and both-destroyed-stays-finite cases (line 587, 605); `render-driver.test.ts` (95 passed here) the dust cases. Own check of the shape: `ShipField.buoy` returns `alive` and `offset` (`ship-field.ts:212-215`). |
| 5 | The 20-seed, collisions and traffic runs, rerun on the remote, pass against their frozen thresholds | VERIFIED | Logs re-read and re-normalised here with the baseline command (`27-snapshot-v6-and-content/baseline/COMMANDS.md`): `acceptance.log` (exit 0, 21 passed, `0141c95d`) and `acceptance-collisions.log` (exit 0, 21 passed, `0141c95d`) are byte-equal to Phase 27's `baseline` and `round2` lines (`diff` 0 lines). `collisions2.log` (exit 0, 21 passed, `92a9694c`, the final code) is equal to the first collisions run (`diff` 0). `acceptance-traffic.log` (exit 0, 21 passed, 1,874 s, `0141c95d`) differs from Phase 27 in one line only, `seed g0-s219 epoch 6`: `peakLive` 116 against 117, `finalHash` `d1fec58e` against `80b74081`, every violation count and floor equal. The cause is recorded (29-03 addendum): one drifting cargo barrel touches the planet at tick 21,521 (a free pod or plate is destroyed by the contact, D-11), and with that contact skipped the run reproduces `80b74081`. No threshold, detector or frozen file changed: `git diff --stat 0240c5c5 HEAD -- tests/golden tests/acceptance src/content/generated package.json package-lock.json` prints nothing. `verify-full.log`: header `snapshot 92a9694c`, `exit=0 elapsed=2746s`, 538 files and 18,019 tests passed (175 skipped), the second Vitest run 348 passed, 224 + 2 + 2 browser tests passed. `oolite-src.log`: 1,620 passed, run at `78fa7308`, and `78fa7308..92a9694c` changes no code. `lint.log` and `type.log` clean. |

**Score:** 5/5 roadmap truths verified (0 present-but-behavior-unverified).

### Plan must-haves (merged; none reduce the roadmap)

| Must-have | Status | Evidence |
|-----------|--------|----------|
| D-07 strict contact on the layout radius; at exactly the sum nothing happens | VERIFIED | `stellar.ts:118-125`; the exact-reach test fails under `<=` (own mutation) |
| D-08 lethal with full shields and energy; one `playerDestroyed`, no `shipHit`, no bounce; one death path | VERIFIED | ledger branch above; `player-death-producer.test.ts` unedited and green |
| D-09 the player dies with no world and with collisions off | VERIFIED | `stellar.ts:92` returns the player's record before the world half; `step.ts:1260` is outside the collisions and world gates |
| D-17 a completing jump wins over a contact on its tick | VERIFIED | `sim.ts:290-292` (`jumped ? [] : ...`); test in `stellar.test.ts` (green here); the mutation that runs the pass on the jump tick is recorded failing in 29-01-SUMMARY |
| D-18 the contact is read before the collision stage moves ships | VERIFIED | call order in `sim.ts`; push case test in `stellar.test.ts` |
| D-10 culprit is the body id; no kill tally, credits or legal change | VERIFIED | `death.ts:40-44,74`; `creditedKiller` answers NO_ENTITY for a body id; tests in `stellar.test.ts` |
| D-03 every damage kind has a case; heat gets today's name-free text | VERIFIED | `game-over.ts:116-137`, no `default`; a fifth kind does not compile (TS2366, 29-01-SUMMARY mutation 5) |
| D-04 station named with traffic off, all three kinds | VERIFIED | `event-router.ts:1437-1450` falls back to `ctx.core.stationDef` name; `death-flow.test.ts` (32 passed here) |
| D-14 tripwire narrowed: stellar retired, heat kept | VERIFIED | `v25-seams-tripwire.test.ts` 11 passed here |
| D-11 `canCollide` is the one filter; buoys not tested | VERIFIED | `stellar.ts:94`; FIDELITY row 403 records the buoy divergence (reviewer objection from one model recorded in 29-REVIEWS.md) |
| D-12 wreck signal render-only, no `shipDestroyed`, token `explosionType` absent from `src/` logic | VERIFIED | `kill.ts`, tripwire green |
| D-13 drive and dust read the same live buoys | VERIFIED | truth 4 |
| D-01 / D-01a / D-02 landing rule, exactly | VERIFIED | `isLanding` matches D-01a's wording; it adds one condition, `ai !== null` (commit `2b171712`, review round 2: "a dodging lander without an AI is not spared"); the pass spares nothing else, the sun spares nobody, a follower dies. See Notes. |
| QUAL-16 for this phase: three acceptance runs on the remote | VERIFIED | truth 5 |
| Backstop statements (DEATH-03 encoding; QUAL-14 slot cap; WORLD-30 both buoys destroyed) | VERIFIED (observed) | culprit keys are the constants in `death.ts`, the line is written with `textContent` (`game-over.ts:238`); `explosion-layer.test.ts:738,802` and `torus.test.ts:605` exist and pass (verify-full) |
| Prohibitions: no second death path; radius never from atmosphere or corona; no key reaches the screen unresolved; no acceptance threshold changed | VERIFIED | guard green; layout radii only; `stellar` line chosen by two fixed culprit constants, else `CAUSE_DESTROYED`; empty diff above |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/sim/combat/stellar.ts` (125 lines) | the contact pass | VERIFIED | substantive, imported by `sim.ts`, no stubs |
| `src/sim/combat/ledger.ts` stellar branch | lethal, shield-free, credit-free | VERIFIED | lines 312-336 |
| `src/ui/game-over.ts` | two lines, exhaustive switch | VERIFIED | lines 116-137 |
| `src/sim/world/kill.ts`, `events.ts`, `event-router.ts`, `traffic.ts` | wreck signal path | VERIFIED | wired end to end, tests exercise the path from a burning wreck to the layer |
| `src/sim/flight/torus.ts`, `render-driver.ts` | live buoys | VERIFIED | wired through `ships` and `createShipField` |
| `tests/sim/combat/stellar.test.ts` (94), `stellar.property.test.ts`, `stellar-cadence.test.ts`, `event-router-wreck.test.ts` | the new behaviour | VERIFIED | all pass here |

### Key Link Verification

| From | To | Via | Status |
|------|----|-----|--------|
| `sim.ts` | `stellar.ts` | `stellarContacts(...)` before `resolveShots`, not on the jump tick | WIRED |
| `sim.ts` | `combat/step.ts` | seventh optional parameter `stellarRecords`, appended outside the gates | WIRED |
| `stellar.ts` | `ledger.ts` | `kind: "stellar"` handled before the amount check | WIRED |
| `ledger.ts` | `death.ts` | `playerDeathCause(world, record, layout)` | WIRED |
| `death.ts` | `game-over.ts` | `cause.culprit` `planet` / `sun` | WIRED |
| `kill.ts` | `event-router.ts` | `wreckExploded` to `createDockFeedbackFlow`, `npcTraffic.wreckageExplosion` read at call time | WIRED |
| `torus.ts` | `ship-field.ts` | `ships.buoy(key)` | WIRED |
| `render-driver.ts` | `ship-field.ts` | `createShipField(world, undefined, undefined)` | WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data | Source | Real data | Status |
|----------|------|--------|-----------|--------|
| Game-over cause line | `cause.damage`, `cause.culprit` | the ledger's record, from the live contact pass | yes | FLOWING |
| Wreck cloud | position, radius, velocity, setting | the dying wreck's own fields; `explosions.json` compiled setting | yes | FLOWING |
| Torus factor, dust factor | buoy liveness and offset | `world.buoys[key]` through `ShipField` | yes | FLOWING |

### Behavioral Spot-Checks (targeted tests, Docker, run here)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| The phase's 17 test files (unit, property, cadence, scenario, guards, router, torus, dust) | `docker compose run --rm test npx vitest run <the 17 files>` | 17 files, 450 tests passed, 32 s | PASS |
| The contact is strict | mutation `<=` mounted over `stellar.ts` | 2 failures in `stellar.test.ts` | PASS (guard works) |
| The sun spares nobody | mutation exempting landers at the sun | 2 failures in `stellar.test.ts` | PASS (guard works) |
| D-01a is tested | mutation removing the dodging-lander clause | 1 failure in `stellar.test.ts`, 2 in `departures.scenario.test.ts` | PASS (guard works) |

The full suite, `verify`, `verify-full` and browser tests were not run here; their logs were read (truth 5).

### Probe Execution

SKIPPED: the phase declares no probe scripts.

### Requirements Coverage

| Requirement | Source plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| DEATH-03 | 29-01, 29-02 | Contact with the planet or the sun destroys the player and NPC ships as in Oolite; a lander is exempt by the measured rule; the screen names the cause | SATISFIED | truths 1 and 2 |
| QUAL-14 | 29-03 | A burnt-out wreck shows Oolite's wreckage explosion, no kill credit | SATISFIED | truth 3 |
| WORLD-30 | 29-03 | The torus drive's nearest surface reads the live buoys | SATISFIED | truth 4 |
| QUAL-16 | 29-02, 29-03 | Standing gate: determinism and the acceptance reruns after each phase; completes in Phase 33 | PHASE GATE MET, requirement stays open | cadence test at 30, 60 and 144 Hz for contact deaths (`stellar-cadence.test.ts`, 6 passed here), three acceptance runs (truth 5). REQUIREMENTS.md maps QUAL-16 to Phase 33; it is not to be ticked now. |

REQUIREMENTS.md rows 92-94 read "Pending" for the three phase requirements; the orchestrator ticks them after this verdict. No orphaned requirement: every ID that REQUIREMENTS.md maps to Phase 29 (DEATH-03, QUAL-14, WORLD-30) is claimed by a plan, and QUAL-16 is claimed by plans 02 and 03 as a standing gate.

### Anti-Patterns Found

None. No `TBD`, `FIXME` or `XXX` and no `TODO`, `HACK` or `PLACEHOLDER` appears on an added line of `src`, `tests` or `tools` since the phase base. No stub, hardcoded-empty or console-only implementation in the new files.

### Human Verification Required

None. The orchestrator's live check (`29-DEEP-VERIFY.md`: five behaviours, both death screens readable, the wreck's second cloud seen) covers what grep and tests cannot, and this report asks for no repeat. Two small things stay unseen and are recorded there as such, not as gaps: the wreck cloud over a dark sky (it was faint over a bright planet), and the live behaviour of a landing NPC or a torus drive near a destroyed buoy. Unit and scenario tests hold both, and the cloud's visibility against a dark background is a taste question the owner can settle on the next flight, not a blocker.

### Gaps Summary

No gaps. Notes the orchestrator should keep in mind, none of them a blocker:

1. **The soak ends with exit 1 on one assertion, and the claim that it is the Phase 25 baseline holds.** `soak.log` (`78fa7308`): 17 passed, 1 failed, at `soak.measure.ts:1805`, `d28OutsideShape` equals 1 in the listener run only. The kill is victim 101, `cobra3-alternate`, class 4, lethal source the station (`lethalSourceKind: "station"`), docking stage 7, at tick 310,412; the two reading runs read 0. `25-19-SUMMARY.md:156,169` records the same failing check with "trader 101 on docking stage 7", and `docs/PERFORMANCE.md:346` says the frozen check fails in all three Phase 25 runs. The failing kill is a station docking-slot death, which Phase 29 does not touch. In the same runs class 5 (a kill with no cause) is 0, class 6 (contact with a body) holds 2, `landersHitPlanet` is empty and all 13 landers of the two independent hours landed (8 and 5). Between `78fa7308` and `92a9694c` no code changed, so this soak speaks for the final code except for the `2b171712` narrowing noted next.
2. **Acceptance evidence is split across two snapshots.** The 20-seed and traffic runs are at `0141c95d`; the collisions run was repeated at `92a9694c` (`collisions2.log`, identical result). Between them only commit `2b171712` changed `src` (`stellar.ts`: `isLanding` also asks `ai !== null` for the dodging case). That condition cannot matter in a run where no AI has faulted: the 20-seed and collisions logs report `aiFaulted: 0` in all 40 seed lines, and the traffic run's violation counters are all 0. The collisions rerun on the final code shows no difference. AGENTS.md asks for the 20-seed and traffic reruns after changes under `src/sim/npc/**` and `src/sim/world/**`, not `src/sim/combat/**` alone; I judge a further 35-minute traffic run not needed, and say so rather than hide the split.
3. **The code is one condition narrower than the D-01a wording.** D-01a spares a ship in `AVOID_COLLISION` with `LAND_ON_PLANET` saved; the code adds "and has an AI" (a pod or an AI-less ship with a hand-edited saved landing would otherwise hang inside the planet for good). This is recorded in `29-REVIEW-DISPOSITION.md` (round 2, IN-05) and FIDELITY row 404 says "and an AI to resume it". It matches the intent of D-01a and needs no owner action. The owner may want to know that CONTEXT.md still reads without the AI clause.
4. **One traffic seed differs from Phase 27** (`g0-s219 epoch 6`, hash and `peakLive`). Explained by a drifting cargo barrel touching the planet, which is the intended D-11 behaviour; no pin holds that hash.
5. **Soak harness change.** `tests/measure/soak.measure.ts` gained a class 6 for contact deaths and a `landersHitPlanet` check by a 3:0 test-decision vote (disposition IN-01); the class-5 equals 0 rule and the `d28OutsideShape` check are unchanged. The soak is not one of the frozen acceptance files.
6. **Outside the repository.** The D-01 measurement (354 landers, 96 destroyed inside the cap) and the follower comparison (`29-SOAK-DIAGNOSIS.md`, Oolite 95/279, Wegolite 143/417, Fisher p = 1.00) rest on logs in `/home/opencode/oolite-probes/`. I read the diagnosis document but did not re-run the headless Oolite container.

---

_Verified: 2026-12-16_
_Verifier: Claude (gsd-verifier)_
