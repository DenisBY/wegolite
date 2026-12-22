---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
verified: 2026-12-18T09:00:00Z
status: passed
score: 9/9 must-haves verified
covered_files:
  - FIDELITY.md
  - src/app/heat-warning.ts
  - src/app/hints.ts
  - src/app/hud-model.ts
  - src/app/probe.ts
  - src/app/session/context.ts
  - src/app/session/event-router.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/app/session/save-controller.ts
  - src/app/session/sim-driver.ts
  - src/app/session/step-options.ts
  - src/app/session/traffic.ts
  - src/content/schemas/ship-npc.ts
  - src/main.ts
  - src/persistence/save.ts
  - src/render/bodies/sun-glare.ts
  - src/render/hud/draw.ts
  - src/render/hud/messages.ts
  - src/settings/schema.ts
  - src/sim/ai/priority/behaviours.ts
  - src/sim/ai/priority/conditions-route.ts
  - src/sim/ai/priority/configurations.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/combat/alert.ts
  - src/sim/combat/constants.ts
  - src/sim/combat/heat.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/scoop.ts
  - src/sim/combat/shields.ts
  - src/sim/combat/state.ts
  - src/sim/combat/step.ts
  - src/sim/events.ts
  - src/sim/player/outfitting.ts
  - src/sim/sim.ts
  - src/sim/world/atmosphere.ts
  - src/sim/world/entity.ts
  - src/sim/world/population/groups.ts
  - src/sim/world/population/kit.ts
  - src/sim/world/population/spawn.ts
  - src/sim/world/population/streams.ts
  - src/sim/world/population/table.ts
  - src/sim/world/population/traders.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/ui/game-over.ts
  - tests/e2e/cabin-heat.spec.ts
  - tests/sim/heat-cadence.test.ts
  - tests/sim/npc/sun-skim.scenario.test.ts
covered_digest: "v4:sha256:c650d09fd21e31a2f5ab2459460e8844cb2e5da2114312ee31f5467bc4a51f23"
behavior_unverified: 0
overrides_applied: 0
---

# Phase 30: Cabin Heat, Heat Shielding and Sun Skimming Verification Report

**Phase Goal:** The sun and low flight over the planet heat the cabin by Oolite's formula and overheating kills, Heat Shielding protects, Fuel Scoops skim fuel at the sun, and NPC ships heat, burn and skim by the same engine rules; the cabin temperature and altitude gauges tell the player what is happening.
**Verified:** 2026-12-18 at HEAD a51c3264
**Status:** passed
**Re-verification:** No, initial verification

## Goal Achievement

Method: the roadmap contract (five success criteria) plus four decision-level truths from 30-CONTEXT were checked against the code, not the SUMMARYs. The sim rules were compared line by line with the Oolite checkout (`PlayerEntity.m:2461-2676, 4437-4450, 5755-5783`, `ShipEntity.m:2225-2275`, `oolite-priorityai.js:1957-2006, 4648-4671, 6166-6178`, `equipment.plist:417-428`, `oolite-equipment-control.js:229-239`). The targeted suites below were run in Docker at HEAD by this verifier. The verify-full, oolite-src and acceptance logs supplied by the orchestrator were read, not rerun.

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | SC1. Near the sun and below 5 km over the planet at speed, the CT gauge rises by Oolite's rate and falls by its cooling rule; above 256 the shields drain then the energy, a heat death goes through the one player death path; the CT hint names the real heat sources and the altitude bar has its own first-use hint | VERIFIED | `src/sim/combat/heat.ts` `stepPlayerCabin` is the C step (float32 `Math.fround` at each cast, no clamp at 60, wind term first, then heat-or-cool branch); constants equal `ShipEntity.h`/`PlayerEntity.m` (`SUN_TEMPERATURE` 1250, `SHIP_INSULATION_FACTOR` 0.00175, `SHIP_COOLING_FACTOR` 0.1, `AIR_FRICTION_FACTOR` 0.5, cutoff 0.005). `stepPlayerHeat` is called from `step.ts:373` and the air factor is written from the ship's own height. The `"heat"` record passes through `ledger.ts:399` `routeHeatDamage` (half to each shield, rest to energy; equals `takeHeatDamage:` at `PlayerEntity.m:5755`) and `playerDeathCause`; no second `killPlayer` producer (`tests/guards/player-death-producer.test.ts` 11 passed, unedited). Hints at `src/app/hints.ts:191-196` carry the D-07 texts; the ALT hint reads `planetAltitude` only (D-08). Game-over lines "Burned up near the sun" and "Burned up in the atmosphere" at `src/ui/game-over.ts:95-96, 138-143`. Targeted run: `heat.test.ts` (124), `heat-death.test.ts` (18, includes burn at about 1,765 m at 350 m/s, near-sun death with both shields then the bank, one death), `heat.property.test.ts` (20, float32 reference bit for bit), `hints.test.ts`, `game-over.test.ts`, `cabin-temp-bar.test.ts` all green. |
| 2 | SC2. Heat Shielding is bought at F3 at 1,500 Cr and its tech level, halves every heat term and doubles the heating threshold; a damaged one stops protecting and a repaired one protects again | VERIFIED | `EQ_HEAT_SHIELD` is in `VISIBLE_EQUIPMENT_KEYS`, `SINGLE_INSTANCE_KEYS` and `DAMAGEABLE_EQUIPMENT_KEYS` (`outfitting.ts:99, 121, 145`); compiled record price 15000 decicredits, tech level 4, `oolite_heat_insulation_strength` 1 (`equipment.json:193-200`), equal to `equipment.plist:417-428`. `heatInsulationFor` gives 2 only while fitted and not in `damagedEquipment` (Oolite's script adds 1.0 on enable and removes it on disable, `oolite-equipment-control.js:229-239`). The live value reaches the cabin step (`sim-driver.ts:387`, `step.ts:373-379` `playerInsulation`), the threshold (`insulation * 100`), the divisor `dt / insulation`, laser heat (`shields.ts:179`) and the warning check (`sim-driver.ts:453`). `heat-shield.scenario.test.ts` and `outfitting.test.ts` (123) green; `tests/e2e/station.spec.ts:554` covers the F3 row. |
| 3 | SC3. With undamaged Fuel Scoops closer than about 1.155 sun radii the fuel rises in whole tenths at Oolite's rate with "Fuel scoop active." and the scoop indicator; a damaged scoop or full tank adds nothing; same fuel in live play and the Node replay; the next jump accepts it | VERIFIED | `stepPlayerSkim` equals `PlayerEntity.m:2642-2653` (`alt1 > 0.75`, accumulator `dt * speed * 0.010`, unit taken only strictly above 1.0, loop bounded by tank room; no skim on the jump tick, D-14, `step.ts:362`). One `fuelScooped` event per tenth (`step.ts:371`), applied by `addScoopedFuel` in `event-router.ts:1291` and in the Node replay helper `tests/helpers/tick-script.ts:386` through the same function (D-11). The text stays while `isSkimming` is true (`render-driver.ts:859-865`, `messages.sustain`); the indicator (`hud-model.ts` `scoopStatusOf`, `draw.ts` scoop sections) follows `dialFuelScoopStatus` (`PlayerEntity.m:4437-4450`): none, active over full over ready. `heat.test.ts` skim cases, `heat-cadence.test.ts` (SKIM: 70 tenths on pinned steps, full tank at 30, 60 and 144 Hz), `tests/app/session/sun-skim.scenario.test.ts` (7, includes the hyperspace check), `event-router-heat.test.ts`, `scoop-status` HUD tests green. Browser spec `cabin-heat.spec.ts:324, 363` (gain to a full tank with indicator and text; stops on leaving). |
| 4 | SC4. NPC ships heat near the sun and under laser fire, take heat damage to their energy and burn at zero with nobody credited, those with scoops skim; a ship short of fuel that may skim flies to the sun for it; the goldens and twin hashes this moves are re-pinned once per measured cause | VERIFIED | `stepNpcTemperature` (clamps at 60, no air term, strictly above 256 burns) equals `ShipEntity.m:2254-2265`; `stepNpcSkim`/`npcFuelChargeRate` equal `ShipEntity.m:2243-2251` with the charge-rate divisor; `npcHitHeat` is the `takeEnergyDamage:` heat, never past 256, so lasers alone never burn. `stepShipHeat` runs from `step.ts:770`; its records reach the ledger's NPC `"heat"` branch (`ledger.ts:456-470`: energy only, `killer: NO_ENTITY`). The route: `conditionSunskimPossible`, `conditionReadyToSunskim`, both destinations (including the unnormalised random cross product, E-427) and both scooping responses are ported and no longer stubs (`conditions-route.ts:203-260`, `configurations.ts:684-727`, `responses.ts:979-1000`; compared with `oolite-priorityai.js:1957-2006, 4648-4671, 6166-6178`). The two insulation writes (courier 6, sun-skimmer 4.333) land in 30-08, before the route plan. Targeted run: `npc-heat.test.ts` (24), `sun-skim.scenario.test.ts` (13, includes Oolite's recorded courier skimming and the escorts burning; equal hash at 1/30 s frames), `insulation.test.ts` (14) green. Re-pins: one commit per cause (30-01 player heat, 30-07 NPC heat with no pin moved, 30-08 insulation, 30-09 route), recorded in 30-11-SUMMARY and PROJECT.md "Phase 30's pins moved once per cause". |
| 5 | SC5. The world hash is equal at 30, 60 and 144 Hz in a sun-skim scenario and an atmospheric-burn scenario, and the 20-seed, collisions and traffic runs pass on the remote | VERIFIED | `tests/sim/heat-cadence.test.ts` (12 tests, re-run here, all green): BURN and SKIM scenarios, per-cadence death step, scooped steps and hash tables equal the 60 Hz table at 30, 60 and 144 Hz. NPC cadence covered by `sun-skim.scenario.test.ts` ("alike stepped one by one and in frames of 1/30 s"). Acceptance logs read: `/tmp/wegolite-30/route/{acceptance,collisions,traffic}.log` exit 0, 21 passed each, at 88a5b7f6, plus the comparison measure (72 passed). The diff 88a5b7f6..HEAD under `src/sim` is two comment edits plus a comment in `entity.ts` and `shields.ts` (checked), so those runs still judge the shipped sim and NPC code. |
| 6 | QUAL-15. The altitude bar gets its first-use hint, planet only | VERIFIED | `hints.ts:113, 194-196, 217`: fires when the planet's altitude dial is below 0.25 (10 km), strictly; `HintGauges.altitude` is `planetAltitudeDial`, never the ALT bar's sun reading (D-08). `hints.test.ts` 58 green; `cabin-heat.spec.ts:402` asserts the hint appears once; the orchestrator's D-16 look saw it on the first descent below 10 km. |
| 7 | D-01 and D-02. "Cabin overheating" at half the gauge while the sun or the air heats it, same at every frame rate; "Fuel scoop active." stays while fuel flows | VERIFIED | `askHeatWarning` runs once per fixed step in `sim-driver.ts:436-461` using `isCabinHeating` (one more `stepPlayerCabin`, so laser-only heat never warns); pending flag posted by `render-driver.ts:874-882` only in flight. Level 128 warns, below 120 re-arms (`heat-warning.ts`). `heat-warning.test.ts` (13), `render-driver.test.ts` (123, the cadence test shows exactly one line at 30, 60 and 144 Hz and failed at 30 Hz on the pre-fix code, per 30-REVIEW-FIX) green. FIDELITY rows E-419 (text), E-420 (warning) exist. |
| 8 | D-10 and D-14. Heat damage is a `"heat"` record through the one ledger, nobody credited, no equipment damage, no legal change; the carried values reset at docking; no heat or skim on the tick of a jump | VERIFIED | `stepPlayerHeat` returns `kind: "heat"` with `PLANET_ID` or `SUN_ID` as source (`heat.ts:199-217`); the ledger's player branch `continue`s after `routeHeatDamage` before the shipHit, equipment-damage and reaction code (`ledger.ts:399-407`); `heat-death.test.ts` "should take no equipment, cargo, credit or standing, and show no hit"; `dockReset` zeroes the accumulator and air factor (`state.ts:294-295`); `if (!jumped)` gates skim and heat (`step.ts:362`); `heat-death.test.ts` jump-tick case green. |
| 9 | D-03 and D-05. The scoop indicator is drawn with all its states, and the NPC route to the sun is ported and no longer a cut | VERIFIED | `HUD_ELEMENTS` has the twelfth element `scoop` at the `hud.plist:60-66` position (`draw.ts:250-253`); states none/ready/active(pulse)/full via `scoopSections` with constant tables (IN-01 fix). `RESPONSE_CUTS` no longer lists the scooping responses; remaining three cuts are unrelated. FIDELITY E-321 now records the closure (`FIDELITY.md:241`). |

**Score:** 9/9 truths verified (0 present, behavior-unverified). Every behavior-dependent truth (cancel on jump tick, reset at docking, the warning's cadence, the burn at three frame rates, the death exactly once) has a passing test that exercises the transition.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/sim/combat/heat.ts` | cabin, skim, NPC heat and skim rules | VERIFIED | 627 lines, total on malformed input, property-tested, wired from `step.ts` and `sim-driver.ts` |
| `src/sim/combat/ledger.ts` `"heat"` branches (player and NPC) | one ledger path | VERIFIED | `ledger.ts:399, 456` |
| `src/sim/player/outfitting.ts` Heat Shielding keys, `heatInsulationFor`, `addScoopedFuel` | F3 item, damage set, insulation | VERIFIED | used by step options, sim driver, event router |
| `src/app/heat-warning.ts`, `sim-driver.ts askHeatWarning`, `render-driver.ts` | warning and skim text | VERIFIED | wired; cadence-tested |
| `src/app/hud-model.ts` `scoopStatusOf`, `src/render/hud/draw.ts` scoop indicator | HUD indicator | VERIFIED | `render-driver.ts:940` feeds `scoopFacts(skimming)` |
| `src/app/hints.ts`, `src/ui/game-over.ts` | three hints, two cause lines | VERIFIED | texts match D-04 and D-07 |
| `src/sim/ai/priority/{conditions-route,configurations,responses}.ts` | NPC route to the sun | VERIFIED | wired through `templates.ts:310-340` into both jump templates |
| `tests/e2e/cabin-heat.spec.ts`, `tests/sim/heat-cadence.test.ts`, `tests/sim/npc/sun-skim.scenario.test.ts` | browser stories, cadence, route proof | VERIFIED | all run green (e2e per verify-full-2.log: 228 passed) |

### Key Link Verification

| From | To | Via | Status |
|------|----|-----|--------|
| `step.ts` | `heat.ts` (`stepPlayerSkim`, `stepPlayerHeat`, `stepShipHeat`) | direct calls at 363, 373, 770 | WIRED |
| `heat.ts` records | `ledger.ts` heat branches | `HitRecord kind "heat"` | WIRED |
| `step.ts` `fuelScooped` | `event-router.ts` / `tick-script.ts` | `addScoopedFuel` | WIRED, same function live and replay |
| profile equipment and damaged list | cabin step, laser heat, warning | `heatInsulationFor` | WIRED |
| `sim-driver.askHeatWarning` | `render-driver` message row | `heatWarningPending` | WIRED |
| `isSkimming` | skim text and scoop indicator | `render-driver.ts:836, 940` | WIRED |
| `templates.ts` jump templates | sun-skim condition, destinations, behaviour, responses | named imports | WIRED, ported (no stub left) |
| `playerDeathCause` | `game-over.ts` `case "heat"` | culprit key `sun` or `planet` | WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data | Source | Real data | Status |
|----------|------|--------|-----------|--------|
| CT bar and heat alert | `combat.cabinTemp` | `stepPlayerCabin` from live position, speed, insulation | yes | FLOWING |
| Fuel gauge | `profile.fuel` | `fuelScooped` event, `addScoopedFuel`, `commitProfile` | yes | FLOWING |
| Scoop indicator and text | `isSkimming(position, speed, sun, fuel facts)` per frame | live state and profile | yes | FLOWING |
| ALT hint | `planetAltitudeDial` of the live state | planet body | yes | FLOWING |
| NPC route | `ctx.view.fuel`, `heatInsulation`, `maxSpeed`, `randomSpatial` | world entity fields (30-08 insulation writes, view-impl) | yes | FLOWING |

### Behavioral Spot-Checks (Docker, targeted)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Heat rules, death, NPC heat, route scenario, insulation | `docker compose run --rm test npx vitest run tests/sim/combat/heat.test.ts tests/sim/combat/heat-death.test.ts tests/sim/combat/heat.property.test.ts tests/sim/combat/npc-heat.test.ts tests/sim/npc/sun-skim.scenario.test.ts tests/sim/world/population/insulation.test.ts` | 6 files, 213 passed | PASS |
| Frame-rate hash equality, outfitting, death producer guard, dead-mode gates, game-over, hints | `... tests/sim/heat-cadence.test.ts tests/sim/player tests/guards/player-death-producer.test.ts tests/guards/dead-mode-gates.test.ts tests/app/hints.test.ts tests/ui/game-over.test.ts` | 11 files, 294 passed | PASS |
| Warning, skim scenario with jump check, event router, CT bar, render driver | `... tests/app/session/sun-skim.scenario.test.ts tests/app/session/event-router-heat.test.ts tests/app/heat-warning.test.ts tests/app/hints.test.ts tests/hud/cabin-temp-bar.test.ts tests/app/session/render-driver.test.ts` | 6 files, 219 passed | PASS |

### Evidence supplied by the orchestrator (read, not rerun)

| Item | Result |
|------|--------|
| Remote `verify-full` at a51c3264 (`/tmp/wegolite-30/close/verify-full-2.log`) | exit 0; unit 18,476 passed (176 skipped); second project 348 passed; Chromium e2e 228 passed; production-bundle smoke and seam specs passed |
| `npm run test:oolite-src` at a51c3264 | exit 0, 8 files, 1,621 tests |
| Acceptance (20-seed, collisions, traffic) at 88a5b7f6 | 21 passed each, exit 0; comparison measure 72 passed; no threshold or detector moved |
| Re-pins | one cause per commit; 30-08 traffic hash moves traced to the `trader-courier` insulation write (`30-08-traffic-cause.txt`) |

### Probe Execution

None declared by the plans for this phase (no `probe-*.sh` named in the PLANs or SUMMARYs). Step 7c skipped.

### D-16 looks in the real browser (orchestrator, `/tmp/wegolite-30/close/looks.md`)

Remote GPU Chromium, dev server at 192.168.178.5:5173, HEAD 6cff2645.

1. Planet below 5 km, day side straight down at 40, 10, 5, 2, 1 and 0.3 km, terminator level at 1 km (default graphics only; Standard against High not compared): 40 km shows the textured surface; from 5 km down the view is a uniform lit haze with no holes, no triangle edges, no flicker in stills and no hard jump at the 500 m shell. The white dots are one-pixel dust, not stars. The ALT hint showed on the first descent below 10 km.
2. Scoop indicator with Fuel Scoops at 1.10 and 1.02 sun radii and 30 m/s: probe "active", green symbol left of the scanner; at 3 radii: "ready", two green chevrons. "Full" was not looked at by eye (covered by the HUD unit tests and the full-state draw test).
3. Warning beside other texts at 1.02 radii, 30 m/s: the cabin crossed 128 while skimming; "Fuel scoop active." and "Cabin overheating" were both readable over the grey sun haze, CT bar yellow. After leaving, "Cabin overheating" stayed beside "Torus drive: press J to engage".

**Owner note (not a gap):** below about 5 km the planet surface shows no visible detail, so speed cannot be judged from the planet itself, only from the dust and the ALT bar. 30-CONTEXT D-16 and the deferred list make this a question for the owner and not work in Phase 30.

### Requirements Coverage

| Requirement | Source plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| DEATH-07 | 30-01, 30-02, 30-06, 30-11 | Cabin heats near the sun by Oolite's formula, overheating drains shields then energy, heat death through the one path, gauge and alert live, hint corrected | SATISFIED | Truths 1, 7, 8 |
| DEATH-08 | 30-02, 30-11 | Low flight over the planet heats the cabin by atmospheric friction | SATISFIED | Truth 1; `heat-death.test.ts` dive cases; `cabin-heat.spec.ts:402`; E-429 records the double-precision geometry divergence |
| CBT-13 | 30-03, 30-11 | Heat Shielding at F3 at Oolite's price and tech level, adds insulation to every heat term, damaged stops protecting | SATISFIED | Truth 2 |
| DEATH-05 | 30-04, 30-05, 30-11 | Fuel Scoops skim at the sun at Oolite's rate with text and indicator, same fuel live and in replay | SATISFIED | Truth 3 |
| AI-16 | 30-07, 30-08, 30-09, 30-10, 30-11 | NPC heat, burn, skim, and the priority AI's route to the sun | SATISFIED | Truth 4, 9 |
| QUAL-15 | 30-06, 30-11 | Altitude bar first-use hint | SATISFIED | Truth 6 |
| QUAL-16 | 30-01, 30-02, 30-04, 30-07, 30-08, 30-09, 30-10, 30-11 | Determinism and acceptance gate (standing gate; completes in Phase 33) | SATISFIED for Phase 30's share | Truth 5; the new browser stories (burn, skim, dive) pass; the eject, rescue and capsule stories belong to Phases 31 to 33 |

All seven IDs named in the phase brief appear in the PLAN frontmatter and in REQUIREMENTS.md. No requirement mapped to Phase 30 is unclaimed. REQUIREMENTS.md still shows these rows as `Pending`/unchecked (lines 22-26, 43, 94-99); that is the orchestrator's close-out edit, not a code gap. QUAL-16 stays mapped to Phase 33 by design (REQUIREMENTS.md line 108).

### Anti-Patterns Found

None blocking. Debt-marker scan (`TBD|FIXME|XXX|TODO`) over the files named in 30-REVIEW, the phase's changed heat, HUD, hints, game-over and AI files found no marker. The remaining `RESPONSE_CUTS` entries are the documented witchspace cuts, unrelated to this phase. The three code-review findings (WR-01 frame-rate-dependent warning, WR-02 geometry read in double, IN-01 per-frame allocation) are all closed (30-REVIEW-DISPOSITION: open 0); WR-02 as a FIDELITY row (E-429) by a 3 to 1 model vote, which matches the fidelity rule's requirement of a recorded reason.

### Human Verification Required

None. The look-by-eye items were done by the orchestrator (above). The one observation about the surface detail below 5 km is an owner question recorded under the D-16 looks.

### Gaps Summary

No gaps. Every roadmap success criterion and every checked decision (D-01 to D-05, D-07, D-08, D-10, D-11, D-14) is backed by code that matches the Oolite source and by a passing test that exercises the behavior. The shipped sim and NPC code at HEAD equals the code the acceptance runs judged, apart from comments. Housekeeping for the close: tick the seven requirement rows and the ROADMAP phase line.

---

_Verified: 2026-12-18_
_Verifier: Claude (gsd-verifier)_
