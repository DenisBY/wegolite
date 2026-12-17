# Phase 30: Cabin Heat, Heat Shielding and Sun Skimming - Research

**Researched:** 2026-12-17
**Domain:** Oolite's temperature model (`PlayerEntity`, `ShipEntity`) in a deterministic 120 Hz simulation
**Confidence:** HIGH for the rules (read, then measured in unmodified Oolite), HIGH for the seams, MEDIUM for the acceptance runs (predicted, not rerun)

There is no CONTEXT.md yet: this research comes before the discussion, so there are no user constraints to copy. The questions for the owner are at the end.

**How claims are marked.** `[VERIFIED: file:line]` = read in this session, values quoted. `[MEASURED]` = observed in a run whose log is named. `[ASSUMED]` = not checked; listed in the Assumptions Log. Oolite paths are relative to `/home/opencode/git/oolite` at 7437f22a5, `PE` = `src/Core/Entities/PlayerEntity.m`, `SE` = `src/Core/Entities/ShipEntity.m`.

## Summary

The whole rule set is about forty lines of C, and a run of unmodified headless Oolite matched a small model of it to about 0.2 degrees over 30 seconds near the sun. The cabin heats slowly towards the outside temperature `1250 x (R / d)^2` near the sun, heats fast in the air below 5 km, and cools about sixty times faster than the sun heats it. Above 256 degrees the ship loses energy at the rate of its own temperature, half from each shield first. From the first damage to death takes two seconds, with or without Heat Shielding.

**The sun can kill only inside 2.21 sun radii, and the skim zone (1.155 radii) lies wholly inside that.** Skimming is therefore always a race. An empty tank fills in 20 seconds at full speed, but the flight in and out takes longer: from an empty tank at full speed, without Heat Shielding, the round trip kills at 1405 of our 2048 suns; with it, at 16. Heat Shielding halves the heating rate. It does not make the sun safe.

**The NPC half is nearly invisible.** Lasers alone can never burn a ship, because hit heat stops at exactly 256 and damage needs more than 256. In our traffic no NPC came within the burning distance. With NPC heating switched on in a trial overlay, 9,760 tests passed and no pinned hash moved; the one failure is a test that asserts nobody writes the NPC temperature. What moves pins is the player's cabin: its float32 casts alone move three twin hashes.

**Primary recommendation:** one pure module `src/sim/combat/heat.ts` with Oolite's two temperature steps; heat damage as a `"heat"` record through the one ledger with its own routing; the player first and the NPCs in a later wave. Five plans, one after another.

<phase_requirements>
## Phase Requirements

| ID | Description (short) | Research support |
|----|---------------------|------------------|
| DEATH-07 | Cabin heats near the sun, cools by Oolite's rule; overheating drains shields, then energy; one death path; gauge, alert and CT hint right | 1.1, 1.3, 2, 5.1; pitfalls 1 to 4 |
| DEATH-08 | Low flight over a planet heats the cabin by air friction below 5 km | 1.2, 5.3, 7 |
| CBT-13 | Heat Shielding at F3, every heat term divided, a damaged one gives nothing | 1.4, 2; measured in 1.5 |
| DEATH-05 | Skim fuel inside Oolite's distance at its rate, "Fuel scoop active.", live play equals the Node replay | 1.6, 4 |
| AI-16 | NPC ships heat, burn and skim by `ShipEntity`'s rules | 1.3, 1.6, 3 |
| QUAL-15 | The altitude bar gets its first-use hint | 2, owner question 4 |
</phase_requirements>

## 1. Oolite's rules

### 1.1 The player's step, in its order

`doBookkeeping:` (PE:2461) runs after the ship has moved and before this frame's torus or injector change of speed: weapon cooling, energy and shield recharge (2575-2625), sun term and skim (2627-2654), cabin step and heat damage (2656-2676). So the recharge comes before the heat damage. The cabin step is skipped in the escape sequence and when entering witchspace; the skim block is not (Phase 31 needs that difference).

```c
float heatInsulation = [self heatInsulation];
float deltaInsulation = delta_t / heatInsulation;
float heatThreshold = heatInsulation * 100.0f;
ship_temperature += (float)(flightSpeed * air_friction * deltaInsulation); // wind_speed
if (external_temp > heatThreshold && external_temp > ship_temperature)
    ship_temperature += (float)((external_temp - ship_temperature) * SHIP_INSULATION_FACTOR * deltaInsulation);
else {
    if (ship_temperature > SHIP_MIN_CABIN_TEMP)
        ship_temperature += (float)((external_temp - heatThreshold - ship_temperature) * SHIP_COOLING_FACTOR * deltaInsulation);
}
if (ship_temperature > SHIP_MAX_CABIN_TEMP)
    [self takeHeatDamage:delta_t * ship_temperature];
```
[VERIFIED: PE:2661-2675]

`external_temp` and the sun's geometry (`alt1 = R^2 / d^2`) are doubles; `ship_temperature`, `deltaInsulation` and `heatThreshold` are floats.

| Constant | Value in C | Source |
|---|---|---|
| `SHIP_COOLING_FACTOR` | `0.1f` | `src/Core/Entities/ShipEntity.h:63` |
| `SHIP_ENERGY_DAMAGE_TO_HEAT_FACTOR` | `mass > 400000 ? 200000 / mass : 0.5` | `ShipEntity.h:63-74` |
| `SHIP_INSULATION_FACTOR` | `0.00175f` | same |
| `SHIP_MAX_CABIN_TEMP`, `SHIP_MIN_CABIN_TEMP` | `256.0f`, `60.0f` | same |
| `SUN_TEMPERATURE` | `1250.0f` | same |
| the air's height | `kMesosphere` = 10 x `ATMOSPHERE_DEPTH` 500.0 = 5000 m | `OOPlanetEntity.m:82`, `OOStellarBody.h:48` |

Three properties a test must pin:

- **The player has no clamp at 60.** The step that crosses 60 may leave the cabin a little below it [MEASURED: 58.4 in run1, stage B2]. An NPC is clamped to exactly 60 (SE:2262-2263).
- **Heating and cooling are different rules.** With the outside above the threshold but below the cabin, the ship cools at the fast rate.
- **The threshold doubles with the shield.** Heating starts at 3.54 R without it and 2.50 R with it.

### 1.2 Air friction

The planet's update sets `airResistanceFactor = clamp01(1 - altitude / 5000)` from the **ship's** altitude, "apply air resistance for the ship, not the camera" [VERIFIED: OOPlanetEntity.m:568-570]. The player's next update reads `air_friction = 0.5f * airResistanceFactor`, set to 0 below `0.005f` (PE:2470-2475), so the top 50 m do nothing. It is carried between updates, therefore at most one frame old; Wegolite already has the field.

The gate on the camera's distance does not matter to us: camera and ship are metres apart, and at the edge the factor is below the cut-off. Only the player feels air. The sun's contribution is added on top of it.

### 1.3 Heat damage

**Player** (PE:5755-5783): half the amount to each shield, `(float)(0.5 * amount)`; what each shield cannot take is summed and passed to the ship rule. **Ship** (SE:11678-11705): `energy -= amount`; at 0 or below `getDestroyedBy:nil damageType:kOODamageTypeHeat`.

Compared with a laser hit there is:

- no facing: both shields share it, wherever the sun is;
- no extra cabin heat and no equipment damage roll;
- nobody to credit, no legal change and no AI reaction (the attacker is nil);
- no effect on the main station (`StationEntity.m:1172`).

The ship rule also raises `shipEnergyIsLow`. No stock script handles it, so there is nothing to port.

**Hit heat.** A laser hit adds `amount x factor / insulation` only while below 256 and is capped at 256 (PE:5669-5677, SE:11432-11440). Damage needs strictly more than 256. So lasers can never burn a ship, as Oolite's own comment there intends ("too easy for missile hits to cause an uncredited death by overheating").

### 1.4 Insulation and Heat Shielding

The player starts at 1.0 (PE:1531). The item adds `oolite_heat_insulation_strength` = 1.0 when it starts working and takes it away when damaged or removed (`Resources/Scripts/oolite-equipment-control.js:230-239`). [MEASURED: run1: award gives `ins=2`, damaged gives `ins=1`.] Sale: 15000 decicredits, tech level index 4 (shown as 5), damage probability 1 [VERIFIED: src/content/generated/equipment.json, "EQ_HEAT_SHIELD", `"price": 15000`, `"techLevel": 4`].

### 1.5 Measured in unmodified Oolite

Two runs of Oolite 1.93.1-255 at Lave (sun radius 84,449 m) with a probe add-on that holds the ship in place. Everything is in `/home/opencode/oolite-probes/phase-30/` (`PREDICTION.txt`, written before the runs; `heat.steps`, `addons/`, `script-0.0.1.js` for run1, `runs/run1`, `runs/run2`). The "Model" column is the code of "Code Examples" below, run in our container at 1/120 s (`wegolite-examples/ex.ts`, `run.log`).

Command: `tools/oolite-reference/run-remote.sh --no-build --steps heat.steps --addons addons --out runs/runN --timeout 560`, the paths under that directory.

| Case | Model | Oolite |
|---|---|---|
| 1.10 R, insulation 1, 30 s | 109.77 | 109.77 |
| the same with Heat Shielding | 85.21 | 85.32 |
| fuel at 175 m/s, 1.10 R | 1.75 tenths/s, one event each | 52 tenths and 52 events in 30.2 s |
| planet, 1000 m, 175 m/s, from 60, after 3.08 s | 204.0 | 196.7 (the friction arrives one 0.17 s frame late) |
| first damage to death, 1.10 R | 1.98 s, with the shield 1.99 s | about 2 s, "heat damage", attacker null |
| NPC Cobra, 1.10 R, insulation 1, 60 s | 157.07 | 156.98 |
| the same with insulation 4.333 | 83.31 | 83.26 |
| NPC starting at 250 degrees | predicted: about 5 s | dead after 5.3 s, "heat damage" |
| NPC at 4.5 R from 200 | cools to exactly 60 | 60.000 |
| NPC with a scoop, first unit of fuel | early: its accumulator starts at 1.0 | 0.4 s, at only 60 m/s |
| cargo barrel, 1.10 R, 30 s | 216.9 with insulation 0.3 | 215.4; destroyed after 39 s |

Two of my predictions were wrong and are corrected here: a barrel has insulation 0.3, not 1, and escorts do not inherit a sun-skimmer's insulation (3.1).

Oolite's frames were 0.17 s long in these runs, which explains the small differences. The probe stops itself with a script error after the player's death or (run1) at a wrong hull name; all rows above were logged before that.

### 1.6 Sun skimming

The player's rule [VERIFIED: PE:2643-2653]: working Fuel Scoops, `alt1 > 0.75` (nearer than 1.1547 R) and `fuel < fuelCapacity`. Then:

- `fuel_accumulator += (float)(delta_t * flightSpeed * 0.010 / [self fuelChargeRate])`;
- `while (fuel_accumulator > 1.0f)`: one tenth of a light year of fuel, minus 1.0, one `shipScoopedFuel` event;
- the message "Fuel scoop active." is requested every frame, even at speed 0.

The rate depends on speed only, not on the distance: 3.5 tenths a second at 350 m/s, 20 s for an empty tank. The accumulator starts at 0.0 (PE:1885) and is not emptied when the tank is full, at docking or at a jump. An NPC has the same rule without the message, starts at 1.0 (SE:557), and its `fuelChargeRate` depends on its mass, `0.65 x mass / baseMass + 0.35` rounded to two decimals and held to 0.33..3.0 (SE:104-129).

**The message is shown once for one second, not while skimming.** `displayCountdownMessage` writes only when the text differs from the last message [VERIFIED: src/Core/Universe.m:6258-6267]. It stays silent until some other message has been shown. The lasting sign in Oolite is the scoop indicator on the HUD, which the owner deferred (S9). See owner question 5.

**An upstream bug we do not meet.** The player's `fuelChargeRate` (SE:11413-11425) divides an integer by 100, so a worn ship skims at half speed instead of the 10 to 25 % intended. Our ship does not wear. Use rate 1.0, and do not name the trade-in factor: the hull-wear guard would fail, rightly.

### 1.7 What survives a docking or a jump

| Value | Oolite | Wegolite today | Phase 30 |
|---|---|---|---|
| Cabin temperature, docking | 60 (PE:6325) | 60 (`dockReset`) | unchanged |
| Cabin temperature, jump | kept | kept | unchanged |
| Partial fuel unit, docking | kept within a session, not saved | not cleared, always 0 | reset to 0 (below) |
| Partial fuel unit, jump | kept | kept | unchanged |
| Air factor | 0 outside the air and in a new system (`OOPlanetEntity.m:586`, `Universe.m:1219`) | not cleared, always 0 | 0 in `dockReset` and on arrival |

Resetting the partial unit loses less than a tenth of a light year and makes a continued docked session hash like its reload, which the todo demands. Saving it would change the save format for nothing a player can see.

## 2. What Wegolite already has

| Piece | Where | In this phase |
|---|---|---|
| `coolCabin`, cooling branch only, float64 | `src/sim/combat/shields.ts:226-235` | replaced by the full step with `Math.fround` |
| `export const EXTERNAL_TEMPERATURE = 0;`, `export const PLAYER_HEAT_INSULATION = 1;` | `src/sim/combat/constants.ts:205, 191` | first retired; second becomes the base of a live fact |
| Hit heat of the player | `routeDamage`, `shields.ts:171-177` | divides by the live insulation |
| **`sanitizeCombat` holds the cabin to `0..SHIP_MAX_CABIN_TEMP`** | `src/sim/combat/state.ts:369-378` | **must be widened**, or the cabin never passes 256 and nobody ever burns |
| `fuelAccumulator`, `airResistanceFactor` | `state.ts:158-183` | written; persistence rule of 1.7 |
| `"heat"` in `DamageKind`; today it would take the laser route | `src/sim/events.ts:71`, `ledger.ts:350` | its own branch |
| `case "heat"` gives "Destroyed" | `src/ui/game-over.ts:135-137` | its own line (owner question 2) |
| CT gauge; red alert above 0.9 of 256 | `cabinTempGauge`, `alert.ts:123` | no change, they read the live value |
| CT hint "hits past the shields heat it" | `src/app/hints.ts:165-167` | corrected |
| ALT bar | `HudBars.altitude` | done since December; only the hint is missing |
| `Entity.temperature`, `heatInsulation`, `fuelAccumulator` and their hash parts | `src/sim/world/entity.ts`, `serialize.ts:292-314` | get their writers |
| The wreck's own heat | `src/sim/world/debris.ts:342` | stays as it is: insulation 1e7 makes the sun irrelevant |
| Heat Shielding in the damage roll and repair list | `src/sim/player/outfitting.ts:104-141` | joins `VISIBLE_EQUIPMENT_KEYS`, after the berth rows in Oolite's order |
| The live scoop fact `ScoopFitting.working` | `src/app/session/step-options.ts:217-228` | the same test feeds the skim; the insulation gets a sibling fact |
| `displayCountdown` in the message queue | `src/render/hud/messages.ts` | already Oolite's rule, ready for the skim text |

**Guards that must change with the code** [VERIFIED: read this session]:

| Guard or test | Change |
|---|---|
| `tests/guards/v25-seams-tripwire.test.ts` rule (a) | the heat half retires when the ledger branch lands |
| same, rule (d) | `EQ_HEAT_SHIELD` may be spelled only in `outfitting.ts`, `world/ids.ts`, `world/view-impl.ts`. Put the helper beside `providesCargoScoop` in `outfitting.ts`, and the guard stays green as it is |
| `tests/guards/damaged-equipment-in-use.test.ts` | extended for the key, as rule (d) asks |
| `tests/guards/player-heat-fuel-persistence-tripwire.test.ts` | its own text says: settle the rule, then update or retire it |
| `tests/guards/dead-mode-gates.test.ts` | pins which files compare the flight mode; a new comparison is reviewed and re-pinned |
| `tests/sim/v6-player-cadence.test.ts` | asserts that no step rewrites the air factor; from now on one does |
| `tests/sim/world/v6-cadence.test.ts` | asserts that a drifting NPC keeps its set temperature; it fails as soon as NPCs cool [MEASURED: 3.3] |
| `tests/sim/combat/state.test.ts:282-298`, `tests/ui/station-outfitting.test.ts:474-480`, `tests/app/hints.test.ts:349-353`, `tests/ui/game-over.test.ts:408-412` | the old clamp, "not on sale", five gauge hints, heat reads "Destroyed" |
| `player-death-producer`, `hull-wear-tripwire` | must stay green unedited |

## 3. NPC ships

### 3.1 Where their insulation comes from, and what really occurs

| Source | In Oolite | In our population |
|---|---|---|
| shipdata | 1 unless authored | all 31 records compile `"heatInsulation": 1` [VERIFIED: src/content/generated/ships-npc.json] |
| heat shield fitted | 2 | no record has one |
| `makeSunSkimmer`: `1000 / maxFlightSpeed + 1` (`Universe.m:8062-8071`) | 25 % of arriving and 10 % of station-launched traders with a `sunskim-trader` hull | **occurs**: `cobra3-trader`, `cobra3-alternate`, `morayMED`, all 300 m/s, so 4.333 [MEASURED: run2] |
| **the courier: 6** (`oolite-populator.js:1467`) | every courier | **occurs; missing from the ROADMAP's list** |
| an escort takes its mother's higher value (SE:1759-1760) | yes | **never**: no sun-skimmer hull has escorts; a courier's 6 is written after its escorts exist, and the loop that should cover them is dead code (`t` is an array) |
| police, defence and other station launches take the station's | yes | **never**: the station has 1 |

So two writes are enough. The two inheritance rules would be code that nothing can reach: record them, do not build them.

### 3.2 Do NPCs ever get hot?

A read-only observer ran our 20 traffic seeds, 36,000 ticks each, and computed Oolite's NPC step beside the game.

[MEASURED: `wegolite-traffic/run.log`, 20 of 20 seeds, ten each in g0-s18 and g0-s219]

| | Result |
|---|---|
| nearest an NPC came to the sun | 2.6 R (2.6 to 8.0 over the seeds) |
| laser hits on NPCs, ships hit | 1297 hits, 89 ships |
| hottest NPC | 163.7 degrees; the next hottest seed 120.8 |
| hits capped at 256, ticks above 230 (alert), above 256 (burning) | 0, 0, 0 |

The observer saw heating only: it applied no damage, and the traffic ran on unchanged insulation 1, so the two writes of 3.1 should make NPCs cooler, not hotter.

The route places keep 3 sun radii away (`src/sim/world/placement.ts:215-231`) and a patrol stops at 2.5 R (`waypoints.ts:153`), where it is 200 degrees outside. Burning needs 2.21 R. **So in ordinary traffic no NPC burns; only a chase or a fight could carry one that close.**

Reaching the sun from the witchpoint at 300 m/s takes an NPC 17 to 130 minutes, with a median of 60 (NPCs have no torus drive).

### 3.3 What moves: hashes, goldens, acceptance

I mounted trial versions of single files over the originals inside a test container; nothing in the repository changed. Files and logs: `wegolite-overlay/npc`, `wegolite-overlay/player`.

| Trial | Tests | Result |
|---|---|---|
| NPC sun heating, cooling and hit heat (`step.ts`, `ledger.ts`) | all of `tests/sim/combat`, `ai`, `npc`, `world`, `tests/golden`, `tests/app/session`, flight and inert pins, detectors | 9,760 pass, **no pinned hash or golden moves**; one failure, `tests/sim/world/v6-cadence.test.ts` ("should leave the v6 fields as they were set while the ships drift") |
| player's cooling with `Math.fround`, still without the sun (`shields.ts`) | 10 files, 327 tests | 321 pass; three pins move, two unit tests in `shields` and `step` expect float64 |

The three pins that the casts alone move, all in `tests/app/session/tick-parity.test.ts`, each with a browser copy:

| Pin | Today | In the trial | Browser copy |
|---|---|---|---|
| `HASH_60_AFTER_KILL` (debris twin) | `9c90e249` | `1553bf45` | `tests/e2e/combat.spec.ts:140` |
| `DAMAGE_HASH_60_AFTER_KILL` | `62b24238` | `0135d460` | `tests/e2e/combat.spec.ts:176` |
| `POPULATED_AI_HASH` | `f454d865` | `4ea094bb` | `tests/e2e/traffic.spec.ts:477` |

The final values will differ from the trial's, because the sun term also enters the cooling rule, even far from the sun.

Not in the trials: NPC damage, NPC skimming and the insulation writes. The writes should move the population tests (`traders.oracle`, `plan.oracle`, perhaps `census`) and any populated pin whose world holds a courier or a sun-skimmer `[ASSUMED]`.

**The re-pin route is already decided.** The ROADMAP calls it open, but PROJECT.md holds "Standing re-pin approval for v2.5 (D-01, D-02, owner 2026-12-13)": executors may re-pin the twin hashes and the combat and debris goldens when the cause is measured and intended and Node equals the browser. Not covered, so stop and report: the acceptance thresholds and detectors, the inert-world pin, any move without a cause. `POPULATED_AI_HASH` and its copy in `traffic.spec.ts` are not named in that row; see consensus question 8.

### 3.4 Order in the tick

Oolite, per ship and frame: answer collisions, cool weapons, **heat step and skim, heat damage**, behaviour (fire, move), recharge. Ours: `resolveShotHits` recharges all ships, cools weapons, then resolves shots. Put the NPC step first in that block, before `rechargeShips`, and queue its damage as records ahead of the lasers'. The ledger then applies heat after the recharge, at most one tick away from Oolite. Record that in the FIDELITY row.

## 4. Fuel: from the tick to the profile and the replay

The simulation does not own the tank. The app passes `profile.fuel` into each step and changes the profile on events; the jump already works so (`hyperspaceJumped.fuelCost`).

1. `buildStepOptions` carries a skim fact with every step: the fuel in whole tenths, the capacity (`config.maxFuel`, 70) and whether the scoop works. It must exist without a jump target.
2. The step adds to the accumulator and emits one `fuelScooped` event per whole unit.
3. The router adds 1 to the profile's fuel, never above capacity. Events are dispatched after each fixed step (`src/app/session/sim-driver.ts:405`), so the next step of the same frame sees the new fuel.
4. The Node replay does the same in `tests/helpers/recorded-flights.ts` (`context.fuel`, today only reduced on a jump). Without it the replay skims on after the live tank is full.

The fuel stays an integer, so `Number.isSafeInteger(fuel)` in the countdown (`src/sim/hyperspace/countdown.ts:191`) keeps accepting it, and fuel gained during a countdown counts when it ends. The player has no injectors in Wegolite, so nothing else uses the accumulator yet.

`fuelScooped` must not be an event per tick, and the message must not depend on it: at low speed the units come ten seconds apart. Derive "skimming now" from the same pure function for the HUD.

## 5. What a player will feel

From `/tmp/wegolite-30/tables/` (the model checked in 1.5, with our own system layouts): `docker compose run --rm -v /tmp/wegolite-30/tables:/scratch test npx vitest run --config /scratch/vitest.config.mjs`, logs `run.log`, `run2.log`. Copies are in `/home/opencode/oolite-probes/phase-30/wegolite-tables/`.

### 5.1 Holding a distance from the sun, from a cool cabin

| Distance (R) | Outside | Alert / death, no shield | Alert / death, shield |
|---|---|---|---|
| 3.0 and 2.5 | 139, 200 | never | never |
| 2.0 | 313 | 642 s / 858 s | 1284 s / 1713 s |
| 1.5 | 556 | 241 s / 290 s | 482 s / 577 s |
| 1.155 (skim edge) | 938 | 123 s / 147 s | 247 s / 291 s |
| 1.10 | 1033 | 110 s / 131 s | 220 s / 259 s |
| 1.0001 (surface) | 1250 | 88 s / 105 s | 177 s / 208 s |

Between alert and first damage there are about 15 to 25 seconds near the surface. Between first damage and death: 2 seconds, always.

### 5.2 A round trip for a full tank

From the mass-lock edge (1.414 R or 25 km up) down to 1.12 R, fill an empty tank, straight back to the edge, where the torus drive works again. Turning round costs no time here, so reality is a little worse.

| Sun (radius) | 350 m/s, no shield | 350 m/s, shield | 200 m/s, no shield | 200 m/s, shield |
|---|---|---|---|---|
| smallest (46 km) | peak 201 | 135 | dead | 184 |
| Lave (84 km) | 241, red alert | 157 | dead | 219 |
| median (120 km) | dead on the way out, tank full | 187 | dead before full | dead |
| largest (234 km) | dead at the skim edge | dead | dead | dead |

Over all 2048 systems at 350 m/s: 1405 deaths without the shield, 16 with it. Oolite has the same lock rule and the same numbers; its player can also buy fuel injectors, ours cannot.

### 5.3 Diving at the planet

Straight or slanted from 5 km up, cabin at 60.

| Speed | Angle | No shield | Shield |
|---|---|---|---|
| 350 | 90 | burns at 1765 m after 9.2 s | burns at 643 m |
| 350 | 10 | burns at 3365 m | burns at 2753 m |
| 175 | 90 | burns at 1322 m | reaches the ground at 287 degrees |
| 100 | 90 | burns at 296 m | reaches the ground, peak 160 |
| 50 | any | reaches the ground, peak 145 | the same |

From red alert to first damage in the fastest dive: half a second. Level flight stays below 256 above 3983 m at 350 m/s, above 1440 m at 100 m/s, and anywhere at 50 m/s (with the shield: 3697 m, 440 m, anywhere).

## 6. Patterns for the code

- One pure, total module with two temperature steps that share their helpers. The clamp at 60 and the air term are the differences; do not merge the functions behind flags.
- `Math.fround` where C stores to a float or casts: `deltaInsulation`, `heatThreshold`, each `(float)(...)`, and each write to the temperature and the accumulator. The factors are `f` literals: `Math.fround(0.1)`, `Math.fround(0.00175)`. The player casts each addend and then the sum; the NPC computes in double and casts only the sum.
- The sun's temperature is computed in the step. The air factor is state: read last tick's, then write this tick's from `MESOSPHERE_DEPTH` (5000), never `ATMOSPHERE_DEPTH` (500). `insideAtmosphereFraction` (`src/render/bodies/sun-glare.ts:141-156`) already has the same formula; share one helper in `src/sim/world/atmosphere.ts`. Its comment "Wegolite has no atmospheric flight model" becomes wrong.
- Source of a heat record: `PLANET_ID` when the air term is above 0, else `SUN_ID`. `playerDeathCause` then names the culprit without new code, and `creditedKiller` already returns nobody for a body.
- Player heat belongs where `coolCabin` is called (`src/sim/combat/step.ts:315-319`): right after the recharge, as in Oolite. Its record goes first into the ledger's list.

## 7. The planet below 5 km

From the code; nothing was looked at in a browser.

- **No clipping is expected.** The near plane is 0.5 m. The sphere has 192 x 96 segments, so its flat faces lie at most about 11 m below the true surface at Lave (19 m on the largest planet), and the ship dies before it touches them.
- **The ground will look blurred.** The finest noise step is about a hundredth of the radius (`3.1 * 2.03^5 = 107`), some 400 m at Lave. From 1 km up, that is soft patches without detail: no sense of speed.
- **No sky.** The haze fades out on the way down to about 3.5 km above its shell (`NEAR_FADE_START 3500.0`), and the sky tint is deferred (S9). The player burns in a black, starry sky.

What to look at, in a later browser check at Lave on Standard and High, pausing at each height: 40, 10, 5, 2, 1 and 0.3 km; level towards the horizon, and straight down; by day, at the terminator, by night.

1. Holes, flicker or the edge of a triangle in the ground or at the horizon.
2. A hard jump when the ship crosses the atmosphere shell at 500 m (High only).
3. Swimming or blocky ground (float precision of the noise).
4. Whether the speed can be judged at all without looking at the ALT bar.
5. The sun's glare fading with height.

If 4 is bad, that is a new question for the owner, not a reason to grow this phase.

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Tests and builds run in Docker only. The full suite, `verify`, `verify-full` and browser specs run on the remote machine.
- `src/sim/` imports no Three.js and no DOM; deterministic on the fixed step; bounds live in `src/sim/world/limits.ts`; new functions are total and have property tests.
- Oolite is the default. Every divergence gets a FIDELITY.md row with the reviewers' agreement.
- Generated content is never edited by hand. No expansion packs, no database, no new asset without provenance.
- Gate: sim plans `test`, `lint`, `typecheck`; HUD, hints and F3 `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close; all three acceptance runs by hand on the remote. Their thresholds and detectors are frozen.
- CHANGELOG entries under `Unreleased` in the same commit. All documents in English. Changes stay surgical.
- A task that writes property tests, browser specs or rendering code names its skill (`vitest`, `javascript-testing-expert`, `playwright-best-practices`, the three.js skills through `render-skills-pointer`).

## Architectural Responsibility Map

The whole game runs in the browser, so the tiers are the project's layers.

| Capability | Primary tier | Secondary tier | Rationale |
|---|---|---|---|
| Temperature steps, air factor, skim rate | Simulation (`src/sim/combat/heat.ts`) | - | deterministic, hashed |
| Heat damage and death | Simulation, the one ledger, `killPlayer` | - | one death path |
| Does the shield or scoop work | Simulation helper in `outfitting.ts` | App passes the fact per step | the sim never reads the profile |
| Fuel in the tank | App (profile) | Simulation emits `fuelScooped` | as the jump's fuel cost |
| Sale, repair | UI (F3) | Simulation prices | existing path |
| Skim text, hints, cause line | App and UI | - | the sim carries keys, never text |

## Standard Stack

No new library. TypeScript, Vite, Three.js and Vitest as pinned in the repository [VERIFIED: the runs printed `RUN v5.1.2` for Vitest]. **Installation:** none.

## Package Legitimacy Audit

This phase installs no external package. Packages removed: none. Packages flagged: none.

## Architecture Patterns

### Data flow

```text
 app: profile (fuel, equipment) ──> step options: insulation, skim fact
                                        │
 flight step ──> player combat step ────┤                  world step
 (moves)         recharge               │                  (NPCs move)
                 sun term, skim ── fuelScooped ─┐              │
                 cabin step                     │              v
                   │ above 256                  │     NPC heat step, NPC skim
                   v                            │              │ above 256
              heat record ──┐                   │              v
                            ├──> ledger <── lasers, collisions, contacts
                            │   heat branch: half to each shield, rest to energy
                            v                   │              │
                  killPlayer (once)             │      killShip, nobody credited
                            │                   v              v
                            └──────────> event router ──> profile fuel + 1, game over, debris
 HUD model reads: cabin temperature, altitude, "skimming now" (pure function, no event)
```

### Component responsibilities

| File | Role |
|---|---|
| `src/sim/combat/heat.ts` (new) | outside temperature, air factor, the two steps, skim step, "is skimming" |
| `src/sim/combat/shields.ts` | `routeHeatDamage`; hit heat takes the insulation; `coolCabin` goes |
| `src/sim/combat/ledger.ts` | the `"heat"` branch for the player and for ships |
| `src/sim/combat/step.ts` | calls the player step and the NPC pass, queues the records |
| `src/sim/combat/state.ts` | wider temperature bound, `dockReset`, field docs |
| `src/sim/world/population/traders.ts`, `table.ts` | the two insulation writes, the cut record removed |
| `src/app/session/step-options.ts`, `event-router.ts` | the facts; the fuel |
| `src/ui/game-over.ts`, `src/app/hints.ts`, `src/settings/schema.ts` | texts |

### Anti-patterns

- **An event per tick.** Not for the skim, and not `shipHit` for heat: 120 a second.
- **A second death path.** No `killPlayer` or `killShip` from the heat code.
- **Stopping the temperature at 256.** That is the gauge's end, not the cabin's.
- **Reading the equipment list in the simulation.** Pass a fact; `ScoopFitting` is the model.
- **Building the inheritance rules or the AI's route "while we are here".**

## Don't Hand-Roll

| Problem | Don't build | Use instead |
|---|---|---|
| A damaged item gives nothing | a new equipment check | a sibling of `providesCargoScoop` |
| Nobody credited | a flag | the body's id as source |
| The one-second message | a timer | `displayCountdown` in the message queue |
| Hash parts and snapshot fields | new ones | `cabin:`, `facc:`, `air:`, `;tmp:`, `;ins:`, `;facc:` exist |
| NPC scoop test | a new roll | `npcHasScoop` |
| A cadence runner | a new one | `tests/sim/v6-player-cadence.test.ts` |

## Common Pitfalls

1. **The cabin never passes 256.** `sanitizeCombat` cuts it back every tick. Sign: the gauge is full and nothing happens. Test: held at 1.1 R until dead, through `stepSim`.
2. **Heat takes the laser route.** Then it drains one shield, heats the cabin further and damages equipment. Test both shields falling equally and no equipment loss.
3. **The wrong height for the air.** 500 m is the drawn shell; the friction starts at 5000 m.
4. **Clamping the player at 60.** Oolite clamps only NPCs.
5. **Insulation in one place but not the other.** It divides the rates, multiplies the threshold and divides the hit heat.
6. **The replay forgets to add the fuel**, or the tank is tested once per frame instead of once per step.
7. **The scoop's event carries the message.** At 20 m/s a unit takes five seconds.
8. **NPC accumulator at 0.** It starts at 1.0, and the comparison is strictly above 1.
9. **Draws shifted by the sun-skimmer write.** Its chance needs a draw. Take it from the existing separate `sunskim` stream, so no other ship changes.
10. **The skim on the jump tick.** The player still stands in the old system (Phase 29, D-17): no heat record, no fuel.
11. **A re-pin without a cause.** Player first, NPC later, so every moved hash has one explanation.
12. **The acceptance runs go red.** The prediction in 3 is wrong or there is a bug. Find the cause; never touch a threshold.

## Code Examples

Sketches: the values are quoted in section 1, the function names are new. Run in the container against Oolite's logged temperatures (1.5).

```typescript
const f = Math.fround;
/** PlayerEntity.m:2661-2672. `external` is a double. No clamp at 60. */
export function stepPlayerCabin(t0: number, external: number, speed: number, air: number, insulation: number, dt: number): number {
  const delta = f(dt / insulation);
  const threshold = f(insulation * 100);
  let t = f(t0 + f(speed * air * delta));
  if (external > threshold && external > t) {
    t = f(t + f((external - t) * f(0.00175) * delta));
  } else if (t > 60) {
    t = f(t + f((external - threshold - t) * f(0.1) * delta));
  }
  return t;
}

/** ShipEntity.m:2254-2265. Double arithmetic, one store, clamped at 60. */
export function stepNpcTemperature(t: number, external: number, insulation: number, dt: number): number {
  const threshold = f(insulation * 100);
  if (external > threshold && external > t) {
    return f(t + ((external - t) * dt * f(0.00175)) / insulation);
  }
  if (!(t > 60)) return t;
  return Math.max(60, f(t + ((external - threshold - t) * dt * f(0.1)) / insulation));
}

/** PlayerEntity.m:5755-5783, then ShipEntity.m:11690. Returns what reached the energy bank. */
export function routeHeatDamage(state: PlayerCombatState, amount: number): number {
  const half = f(0.5 * amount);
  let rest = 0;
  for (const shield of ["fwdShield", "aftShield"] as const) {
    const left = state[shield] - half;
    state[shield] = Math.max(0, left);
    if (left < 0) rest -= left;
  }
  state.energy = Math.max(0, state.energy - rest);
  return rest;
}
```

## Proposed cut into plans

Five plans in five waves. The files overlap in `step.ts`, `step-options.ts` and the pinned hashes, so running them side by side would save little and blur the causes.

| Plan | Wave | Content | Model |
|---|---|---|---|
| 30-01 | 1 | `heat.ts` kernels with constants and property tests; the player's cabin step for sun and air; the `"heat"` branch; the cause line; temperature bound, `dockReset`, arrival; two guards. End to end: hold at the sun, die, read the line | Opus |
| 30-02 | 2 | Heat Shielding: helper, live fact, F3 sale, damage and repair; the CT and ALT hints; `verify` | Sonnet |
| 30-03 | 3 | Skimming: `fuelScooped`, profile, replay helper, countdown, message | Opus |
| 30-04 | 4 | NPC heat, burning, skimming; the courier's and the sun-skimmer's insulation; one re-pin with its cause | Opus |
| 30-05 | 5 | Cadence scenarios at 30, 60 and 144 Hz (skim, atmospheric burn), the three acceptance runs on the remote, the browser look of section 7, FIDELITY, PROJECT and CHANGELOG close-out | Sonnet, the look by the main agent |

**Do the NPC heat and the player's step land in separate waves? Yes.** The player's waves can only move `cabin:`, `facc:` and `air:`; the NPC wave only `;tmp:`, `;ins:` and `;facc:`. Each re-pin then has one cause, which the standing approval asks for.

## Todo triage

All 65 pending todos (the task named 61; the directory holds 65).

**Must include**

| Todo | Reason |
|---|---|
| 2026-11-18-wire-the-hud-altitude-bar | QUAL-15; only the hint is left |
| 2026-12-14-player-heat-fuel-persistence | its guard fires on the first writer (30-01, 30-03) |

**Worth including**

| Todo | Reason |
|---|---|
| 2026-12-13-hud-fuel-scoop-status-indicator | only if the owner prefers it in question 5; the owner deferred it in S9 |

**Can wait**

| Todo | Reason |
|---|---|
| 2026-11-11-cargo-purchase-cost-basis-tracking | market screen |
| 2026-11-11-terminal-color-palette-setting | settings |
| 2026-11-14-measure-oolite-reference-in-docker | the tool exists and was used here |
| 2026-11-16-ci-e2e-timeout-margins | CI |
| 2026-11-16-phase-14-review-followups | acceptance detectors, frozen |
| 2026-11-17-phase-16-review-info-items | no action needed |
| 2026-11-17-ui-flight-hud-differences-from-oolite | HUD look, own task |
| 2026-11-18-outfitting-bargain-tech-days | prices by day; the new item behaves like the others |
| 2026-11-20-divergence-e126-compass-cycle | compass |
| 2026-11-20-divergence-e138-player-drift-edges | torus edges |
| 2026-11-21-damaged-equipment-in-use | its three clauses do not apply; only its guard is extended |
| 2026-11-21-hull-wear-renovation-and-fuel-price | would change the skim rate; its guard must stay green |
| 2026-11-21-planet-noise-polar-cap-one-off-ci-failure | watch item |
| 2026-11-22-home-screen-damaged-equipment-and-repair | Home screen |
| 2026-11-24-credits-glyph-legibility | font |
| 2026-11-25-missiles-and-ecm | own feature |
| 2026-11-25-move-to-node-26-lts | tooling |
| 2026-11-25-osv-scanner-with-container-releases | tooling |
| 2026-11-26-npc-atlas-texture-memory | GPU memory |
| 2026-11-26-npc-variant-family-instancing | draw calls |
| 2026-11-27-hud-message-texts-and-localisation | the skim text is already Oolite's own |
| 2026-11-27-lint-type-assertions-and-source-text-tests | tooling |
| 2026-11-29-entity-shadows | lighting; Oolite's heat ignores shadow too |
| 2026-11-30-title-screen-ship-visible | title screen |
| 2026-12-01-comm-log-window | own feature |
| 2026-12-01-hdr-canvas-backbuffer | rendering |
| 2026-12-01-hyperspace-break-pattern-and-jump-rings | effects |
| 2026-12-01-oolite-sky-star-sprites | sky |
| 2026-12-01-planet-sunlit-relief-normal-map | planet look; take the browser look of section 7 as input |
| 2026-12-01-scene-colour-capture-placement | test captures |
| 2026-12-01-ship-exhaust-plumes | ship effects |
| 2026-12-02-speed-up-the-unit-suite-long-pole | test time |
| 2026-12-04-asteroids-mining-and-rock-hermits | own milestone; asteroids bring insulation 3 and 5 |
| 2026-12-04-system-threat-level-on-data-screen | data screen |
| 2026-12-05-side-laser-aim-term | nothing reaches it |
| 2026-12-05-station-queue-congestion-deaths | closed by WORLD-13 |
| 2026-12-06-npc-player-alert-read-point | update order of alerts; overheating adds one more reason for red, not a new read |
| 2026-12-07-target-lost-on-destroyed-or-vanished-lock | same text for a burnt target |
| 2026-12-08-market-row-without-stock-is-not-selectable | market screen |
| 2026-12-09-light-mask-oolite-particle-blur | light texture |
| 2026-12-09-station-salvager-with-scavengers | needs a new ship type |
| 2026-12-10-flown-docking-computer | own feature |
| 2026-12-11-repop-comparison-courier-destinations | depends on owner question 1; comes in with "yes" |
| 2026-12-11-repop-comparison-smuggler-behaviour | population comparison |
| 2026-12-11-repop-comparison-station-freighter-draws | population comparison |
| 2026-12-11-repop-comparison-teanrebi-pirates | population comparison |
| 2026-12-11-wrecks-never-spawn-in-busy-systems | entity cap |
| 2026-12-12-repopulation-robustness-followups | unreachable cases |
| 2026-12-13-atmosphere-sky-tint-and-fog | deferred by the owner (S9); section 7 shows its price |
| 2026-12-13-capsule-explosion-type | Phase 32 |
| 2026-12-13-heat-and-damage-sparks | deferred by the owner (S9) |
| 2026-12-13-move-to-typescript-7 | tooling |
| 2026-12-13-phase-26.1-review-followups | tabs and save texts |
| 2026-12-13-unused-save-controller-economy-probe-dep | FOUND-22, Phase 31 |
| 2026-12-13-world-13-faithful-station-queue | deferred by the owner (S10) |
| 2026-12-16-approaching-planet-surface-event | take with the next change to the planet behaviours; this phase makes none |
| 2026-12-16-comms-from-a-ship-that-dies-this-tick | a heat death sends no comms line |
| 2026-12-16-explosion-fragment-sprites | effects |
| 2026-12-16-laser-shot-survives-docking | beam drawing |
| 2026-12-16-paused-frame-draws-the-previous-tick | frame loop |
| 2026-12-16-repop-soak-contact-class | due before that soak runs again; this phase does not need it |
| 2026-12-16-steps-after-failed-arrival | needs a failed arrival |

## State of the Art

| Earlier belief | Now | Source |
|---|---|---|
| "NPC ships heat under laser fire ... and burn" (ROADMAP 4) | lasers heat but can never burn; only the sun can | 1.3 |
| "the combat goldens and twin hashes this moves" (ROADMAP 4) | NPC heat moved none of the pins tried | 3.3 |
| four sources of insulation (ROADMAP) | the courier's 6 is a fifth; both inheritance rules never fire here | 3.1 |
| the text shows while fuel is added (ROADMAP 3) | Oolite shows it for one second | 1.6 |
| the re-pin route is open (ROADMAP) | decided on 2026-12-13 | 3.3 |
| "Debris and cargo entities keep the pristine 1" (`src/sim/world/entity.ts:342`) | true for our code; Oolite's barrel has 0.3 and its plate 0.2 (`shipdata.plist:611`, `:181`) | 1.5 |

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|---|---|---|
| A1 | The three acceptance runs stay green | 3 | a red run needs a cause before the phase closes |
| A2 | The insulation writes move the population tests and perhaps populated pins, and nothing else | 3.3 | one more re-pin, same route |
| A3 | Nobody notices that a pod near the sun does not burn (default taken below) | consensus 4 | a small pass for pods and plates |
| A4 | The low planet is flat and blurred but not broken | 7 | a rendering fix before the phase can close |
| A5 | A one-tick order difference of heat and recharge for NPCs is acceptable | 3.4 | the NPC step needs its own place in the world step |
| A6 | The browser shows the same numbers as Node | 4 | a twin hash differs; stop, not re-pin |

## Environment Availability

| Dependency | Required by | Available | Fallback |
|---|---|---|---|
| Docker and the `test` service | every plan | yes, used here | - |
| Remote machine, its wrapper script | full suite, acceptance, `verify-full` | yes, the Oolite runs used it | - |
| `wegolite-oolite-reference:1.93.1-255` | further probes | yes | - |
| Remote browser (Playwright MCP) | the look of section 7 | **no: connection refused in this session** | bring it up with `wegolite-remote-mcp.sh up` first |

## Validation Architecture

### Test framework

| Property | Value |
|---|---|
| Framework | Vitest 5.1.2, Playwright for the browser |
| Quick run | `docker compose run --rm test npx vitest run <file>` |
| Full suite | `docker compose run --rm test`, on the remote |

### Phase requirements to tests

| Req | Behaviour | Type | File | Exists |
|---|---|---|---|---|
| DEATH-07 | both steps equal a float32 reference at the numbers of 1.5; total on malformed input | unit, property | `tests/sim/combat/heat.test.ts`, `heat.property.test.ts` | new |
| DEATH-07 | held at 1.1 R through `stepSim`: alert, both shields equally, energy, one `playerDestroyed`, no credit, no equipment loss | unit | `tests/sim/combat/heat-death.test.ts` | new |
| DEATH-07 | a continued docked session hashes like its reload | unit | `tests/sim/combat/state.test.ts` | extend |
| DEATH-07, QUAL-15 | cause line; two hints | unit | `tests/ui/game-over.test.ts`, `tests/app/hints.test.ts` | extend |
| DEATH-08 | dive at 350 m/s burns, at 50 m/s does not; nothing above 4950 m; NPC unaffected | unit | `heat-death.test.ts` | new |
| CBT-13 | price, level, sale, repair; damaged gives insulation 1 within one step; all three heat terms | unit | `outfitting.test.ts`, `step-options.test.ts` | extend |
| DEATH-05 | zone edge, rate, full tank, damaged scoop, speed 0, two units in one tick impossible; live equals replay | unit | `tests/sim/combat/sun-skim.test.ts`, `tests/app/session/flight-start-parity.test.ts` | new, extend |
| DEATH-05 | skimmed fuel allows a jump that was refused | unit | `tests/sim/hyperspace.test.ts` | extend |
| AI-16 | clamp at 60; burns without credit; skims from 1.0; lasers stop at 256 | unit | `tests/sim/combat/npc-heat.test.ts` | new |
| AI-16 | courier 6, sun-skimmer 4.333, escorts 1 | unit | `tests/sim/world/population/traders.oracle.test.ts` | extend |
| all | hash equal at 30, 60 and 144 Hz, skim and burn | cadence | `tests/sim/heat-cadence.test.ts` | new |
| all | gauge, red alert, sale | browser | one spec, smoke | new |

### Sampling rate

- Per task: the touched files, `typecheck`, `lint`.
- Per wave: the full suite on the remote; `verify` after 30-01, 30-02 and 30-03.
- Phase gate: `verify-full`, `npm run test:oolite-src`, the three acceptance runs, all on the remote.

### Wave 0 gaps

The new files above. No framework to install.

## Security Domain

| ASVS category | Applies | Control |
|---|---|---|
| V2, V3, V4 | no | a static single-player client |
| V5 Input validation | yes | the kernels are total; saves are docked-only, so no temperature is read from a file; fuel from an event is added as 1 and capped |
| V6 Cryptography | no | - |

| Threat | STRIDE | Mitigation |
|---|---|---|
| A NaN position or insulation 0 reaches the step and poisons the hash | Denial of service | finite checks, `MIN_HEAT_INSULATION`, property test |
| An endless `while` on the accumulator | Denial of service | the addend is bounded by `dt x speed x 0.01`; a non-finite value is refused |
| Fuel above the tank through repeated events | Tampering | the router caps at capacity |

## Sources

**Primary (HIGH):** the Oolite checkout at 7437f22a5 (files and lines above); this repository at `f83948fe`; `/home/opencode/oolite-probes/phase-30/`: `runs/run1`, `runs/run2`, `wegolite-tables`, `wegolite-traffic`, `wegolite-overlay`, `wegolite-examples`.

**Secondary:** the traffic observation of Phase 29 (`/home/opencode/oolite-probes/phase-29-landing/`); the courier comparison in the todo 2026-12-11-repop-comparison-courier-destinations.

**Not used:** no web source, because no library question came up. The code index listed some Oolite files as partly parsed, so every Oolite rule was read in the file itself.

## Metadata

- Heat and skim rules: HIGH. Read, predicted, then measured.
- Seams in our tree: HIGH. Read; the hash claim measured with an overlay.
- Player tables: HIGH for the formulas, MEDIUM for a real flight (no turning time).
- Planet look: MEDIUM. Read, not seen.
- Acceptance runs: MEDIUM. Predicted.

**Valid until:** the Oolite pin or the ledger changes; otherwise 30 days.

## For the model consensus (tests and re-pins, not for the owner)

1. **Float32 for the player's cabin.** Today it is float64. Recommendation: `Math.fround` as in section 6, re-pin under the standing approval.
2. **The partial fuel unit at docking.** Reset or save? Recommendation: reset, with a FIDELITY note.
3. **NPC heat through the ledger or as a direct write?** Recommendation: the ledger, one tick of difference recorded.
4. **Cargo pods and plates.** Oolite burns them too (39 s at 1.1 R). Recommendation: leave them out and record it; the player can hardly stay there long enough to see it.
5. **The two inheritance rules.** Recommendation: record as unreachable, no code.
6. **The sun-skimmer's chance for arriving traders.** A new draw. Recommendation: from the `sunskim` stream.
7. **A guard on `conditionSunskimPossible`**, as the courier todo suggests, if owner question 1 is answered with "no".
8. **Does the standing approval cover `POPULATED_AI_HASH`?** Its row names `tick-parity.test.ts` and `combat.spec.ts`, not `traffic.spec.ts`. Plans 25-15 and 26.1-04 re-pinned it with a measured cause. Recommendation: yes, under the same two conditions; say so in the plan so that no executor stops there.

## Open Questions (for the owner)

**1. Should computer-flown ships fly to the sun to refuel?**
In Oolite, couriers on long routes that lack fuel set course for the sun. In our comparison this was the target of 4 in 10 couriers in one system and of all of them in another; ours fly to the station instead. The flight takes about an hour, so you would see ships heading for the sun, but hardly ever one arriving. Ships that do get close will heat, burn and refuel correctly either way.
- A: leave the flights out, as now.
- B: add them as one more plan in this phase.
- *Recommendation: A.* Much work for something hardly visible. It can come later at no extra cost.

**2. What should the game-over screen say when the ship overheats?**
Oolite gives no reason; our screen always does.
- A: "Burned up near the sun" and "Burned up in the atmosphere".
- B: one line for both: "Destroyed by overheating".
- *Recommendation: A.* It fits "Crashed into the planet" and "Flew into the sun", and tells a new player what went wrong.

**3. Should the player get a clearer warning before burning?**
As in Oolite, the temperature bar fills and the alert light turns red at 90 %. Near the sun that leaves 15 to 25 seconds to react; in a fast dive at the planet, half a second. Once damage starts, the ship is gone in two seconds. At about two thirds of our suns, filling an empty tank without Heat Shielding is deadly even at full speed.
- A: exactly as Oolite, plus the first-use hint.
- B: also a line in the message area, for example "Cabin overheating".
- *Recommendation: B.* Oolite's warning is easy to miss, the line is cheap, and you asked for texts that help new players. We would record the difference.

**4. Are these two first-use hints right?**
- "CT: cabin temperature — the sun, fast flight in air and laser hits heat it"
- "ALT: altitude — fly slowly near a planet, or the ship overheats" (shown when the bar first turns red, 10 km up)
- *Recommendation: yes.* Today's CT hint names only hits and would be wrong.

**5. How should the player see that fuel is being scooped?**
Oolite shows "Fuel scoop active." for one second and then relies on a small indicator on the HUD, which you postponed.
- A: keep the text on screen as long as fuel flows.
- B: one second, as in Oolite; the fuel bar is the only lasting sign.
- C: take the indicator in now.
- *Recommendation: A.* The player knows when to leave, at almost no cost. The indicator can still come later.
