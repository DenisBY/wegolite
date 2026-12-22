# Phase 30: Cabin Heat, Heat Shielding and Sun Skimming - Research

**Researched:** 2026-12-17
**Domain:** Oolite's temperature model (`PlayerEntity`, `ShipEntity`) in a deterministic 120 Hz simulation
**Confidence:** HIGH for the rules and for the NPC route (read, then tried on our code and in unmodified Oolite), HIGH for the seams, HIGH for the traffic run (done with the trial overlay, green), MEDIUM for the 20-seed and collisions runs (predicted)

**Two passes.** The first came before the discussion (sections 1 to 7). The second, after it, adds what `30-CONTEXT.md` D-16 asks for: the NPC route (8), the scoop indicator (9), the warning and the skim text (10), and a new plan cut. Statements of the first pass that the decisions overtook are corrected in place.

**How claims are marked.** `[VERIFIED: file:line]` = read in this session, values quoted. `[MEASURED]` = observed in a run whose log is named. `[ASSUMED]` = not checked; listed in the Assumptions Log. Oolite paths are relative to `/home/opencode/git/oolite` at 7437f22a5, `PE` = `src/Core/Entities/PlayerEntity.m`, `SE` = `src/Core/Entities/ShipEntity.m`.

<user_constraints>
## User Constraints (from CONTEXT.md)

Copied word for word from `30-CONTEXT.md`. Three remarks of it are refined by the later measurements; the decisions themselves stand: D-05 "not couriers alone" (8.2), the claim there that `displayCountdown` is ready for the skim text (10.1), and "armed again when the cabin has cooled below the level" (10.3).

### Locked Decisions

#### The overheating warning (owner, 2026-12-17)
- **D-01:** A line in the HUD's message area, "Cabin overheating", appears when the cabin reaches half of the CT gauge (128 of 256 degrees). It is not tied to the red alert at 90 %, which stays as it is.
  - Oolite has no such line, so this is a divergence for clarity. It needs a FIDELITY row and the reviewer models' agreement in plan or code review.
  - Why 50 % and not 90 %, as the research first proposed: near the sun 90 % is too late. At 1.12 sun radii, with 5 seconds to react and turn, then 350 m/s out to the mass-lock edge and the torus drive from there, the ship must leave at or below the share of the gauge in this table (`/home/opencode/oolite-probes/phase-30/warn-level/`, `sun.log`):

    | Sun radius | No shield | Heat Shielding |
    |---|---|---|
    | 46 km | 79 % | 89 % |
    | 84 km (Lave) | 69 % | 85 % |
    | 120 km (median) | 56 % | 79 % |
    | 160 km | 41 % | 72 % |
    | 234 km (largest) | never | 59 % |

  - At 50 % the pilot still escapes from the first three suns without the shield and from all five with it. In dives at the planet, one second to react and a pull-up is enough in every case tried except straight down at 350 m/s, and that one is survived by braking as well (`dive.log`).

#### Showing that fuel flows (owner, 2026-12-17)
- **D-02:** "Fuel scoop active." stays on screen for as long as fuel is being skimmed, instead of Oolite's one second. It goes when the tank is full, the ship leaves the zone, or the scoop is damaged. FIDELITY row. Whether it also shows when the ship stands still is in Claude's Discretion.
- **D-03:** Oolite's scoop indicator (`drawScoopStatus:`) is drawn on the flight HUD in this phase, with all its states: nothing without a working scoop, ready, active (pulsing), hold full. In Oolite the active state covers cargo as well as fuel, so ours does too. This takes one item out of S9; the sky tint and fog stay deferred.

#### The game-over line (owner, 2026-12-17)
- **D-04:** Two lines by place: "Burned up near the sun" and "Burned up in the atmosphere". They continue "Crashed into the planet" and "Flew into the sun" (Phase 29, D-03). The FIDELITY row on the cause line is extended.

#### NPC ships fly to the sun for fuel (owner, 2026-12-17)
- **D-05:** The sun-skim branches of the priority AI are ported, which closes the recorded cut of FIDELITY E-321: `conditionSunskimPossible`, `conditionReadyToSunskim`, both destinations, `behaviourSunskim` and the two scooping responses. The trees already hold the branches; today the two conditions answer false and the rest are stubs.
  - The branches sit in both jump templates, inbound and outbound, so they serve every ported tree that uses them (trader, freighter pirate, interceptor), not couriers alone.
  - The condition asks for heat insulation above `1000 / maxSpeed` (or at least 12). So the two insulation writes of `30-RESEARCH.md` section 3.1 (the courier's 6, the sun-skimmer's 4.333) decide who flies, and must land before this plan.
- **D-06:** The NPC route is its own plan and the last one with code, after the NPC heat and skimming. If an acceptance run turns red, the cause is then clear, and the plan can be reverted without touching the rest.

#### First-use hints (owner, 2026-12-17)
- **D-07:** Three texts:
  - CT: "CT: cabin temperature — the sun, fast flight in air and laser hits heat it" (replaces "hits past the shields heat it");
  - ALT, new: "ALT: altitude — fly slowly near a planet, or the ship overheats", when the ALT bar first turns red (below 10 km);
  - FUEL: "FUEL: hyperspace fuel — refuel when docked, or near the sun with Fuel Scoops" (replaces "refuel when docked").
- **D-08:** The ALT hint is triggered by the planet only. The ALT bar also reads the sun's surface (`dialAltitude`), and at suns with a radius below about 65 km the skim zone lies under 10 km, where a hint about planets would be wrong.

#### Settled by the research (recorded so nobody reopens them)
- **D-09:** The rules are Oolite's as read and measured in `30-RESEARCH.md` section 1. The two temperature steps are separate functions; the player has no clamp at 60, an NPC has one. Damage needs strictly more than 256 degrees, so lasers alone never burn a ship.
- **D-10:** Heat damage is a `"heat"` record through the one ledger with its own branch: half to each shield, the rest to the energy, no equipment damage, no extra heat, nobody credited, no legal change. There is one player death path, and `tests/guards/player-death-producer.test.ts` stays green unedited. The record's source is the body's own id (`PLANET_ID` when the air is heating, else `SUN_ID`), as in Phase 29, D-10.
- **D-11:** Skimmed fuel reaches the profile through one `fuelScooped` event per whole tenth, in live play and in the Node replay alike. Texts and the indicator never depend on that event.
- **D-12:** Both insulation inheritance rules (escorts, station launches) never fire in our population. They are recorded, not built.
- **D-13:** The player's heat lands before the NPC heat, so each moved hash has one cause.
- **D-14:** On the tick of a jump the player takes no heat and skims no fuel (Phase 29, D-17).

#### Process steps and multi-rule decisions
- **D-15 [informational]:** Gates:
  - sim plans: `test`, `lint`, `typecheck`; HUD, hints and F3: `verify`;
  - the three acceptance runs by hand on the remote after the NPC plans. Their thresholds and detectors are frozen: a red run means finding the cause, never moving a threshold;
  - `verify-full` on the remote at the phase gate, automatically; `npm run test:oolite-src` at the close;
  - the look at the planet below 5 km in a real browser (`30-RESEARCH.md` section 7).
- **D-16 [informational]:** Top-up research before planning, on the parts the research left out because it recommended leaving them out:
  - the NPC route: which ships and how many now fly to the sun (the research's traffic numbers are for ships that never go there); whether any burns on the way, at the surface or in a crowd; what the ship does after a full tank; the random draw in `configurationSetDestinationToSunskimEnd`, whose cross product is not normalised, so the destination lies far away; which hashes, replay fixtures and oracle tests move; whether the acceptance detectors read a ship parked or flying at the sun as stuck;
  - the indicator: shape, place and colours from `hud.plist` and `drawScoopStatus:`, what sets the active state for cargo and for how long, and whether our HUD has room there;
  - the plan cut: the research's five plans become more.
- **D-17 [informational]:** Re-pins follow the standing approval for v2.5 (cause measured, Node equal to browser). The eight questions in "For the model consensus" of `30-RESEARCH.md` go to the models, not to the owner. Question 7 (a guard on `conditionSunskimPossible`) falls away with D-05.

### Claude's Discretion

- File names, the plan split and the order, inside the decisions above.
- Whether the warning of D-01 fires for laser heat too. Recommended: only while the sun or the air is heating the cabin, because lasers cannot burn the ship. Also whether it repeats; recommended: once per crossing, armed again when the cabin has cooled below the level.
- Whether the text of D-02 shows at zero speed, when no fuel comes in. Oolite asks for it even then, but its indicator needs more than 0.1 m/s; recommended: the indicator's rule for both.
- Which message wins if the warning and the skim text want the same row. The warning must be readable.

### Folded Todos

- `2026-11-18-wire-the-hud-altitude-bar` (must): QUAL-15; only the hint is left (D-07, D-08).
- `2026-12-14-player-heat-fuel-persistence` (must): its guard fires on the first writer. The partial fuel unit and the air factor are reset at docking (research section 1.7; model consensus, question 2).
- `2026-12-13-hud-fuel-scoop-status-indicator` (taken in by the owner, 2026-12-17): D-03.
- `2026-12-11-repop-comparison-courier-destinations` (must, through D-05): its own condition is "revisit when sun-skimming comes in". Rerun `tests/measure/oolite-comparison.measure.ts` and compare the courier rows; the rock-hermit part stays open.

### Deferred Ideas (OUT OF SCOPE)

- Sky tint and fog, heat and damage sparks: still deferred (S9). The research shows the price: the player burns in a black, starry sky.
- If the look below 5 km shows that speed cannot be judged without the ALT bar, that is a new question for the owner and not a reason to grow this phase.

#### Reviewed Todos (not folded)
All 65 pending todos were sorted on 2026-12-17, one line and one reason each, in `30-RESEARCH.md`, "Todo triage". Two changed their bucket in this discussion and are listed under Folded Todos: the scoop indicator and the courier comparison. The rest can wait.
</user_constraints>

## Summary

The whole rule set is about forty lines of C, and a run of unmodified headless Oolite matched a small model of it to about 0.2 degrees over 30 seconds near the sun. The cabin heats slowly towards the outside temperature `1250 x (R / d)^2` near the sun, heats fast in the air below 5 km, and cools about sixty times faster than the sun heats it. Above 256 degrees the ship loses energy at the rate of its own temperature, half from each shield first. From the first damage to death takes two seconds, with or without Heat Shielding.

**The sun can kill only inside 2.21 sun radii, and the skim zone (1.155 radii) lies wholly inside that.** Skimming is therefore always a race. An empty tank fills in 20 seconds at full speed, but the flight in and out takes longer: from an empty tank at full speed, without Heat Shielding, the round trip kills at 1405 of our 2048 suns; with it, at 16. Heat Shielding halves the heating rate. It does not make the sun safe.

**NPC heat alone is nearly invisible; the flights to the sun are not.** Lasers can never burn a ship, because hit heat stops at exactly 256 and damage needs more than 256. In today's traffic no NPC comes within burning distance. With the route (D-05), about half of our systems have couriers on their way to the sun, 58 % of all couriers. They arrive after 8 minutes to 2 hours, fill the tank in seconds and jump; their escorts, where they have any, burn up on the way in. Oolite does all of that too.

**What moves pinned hashes is neither the heat nor the route by itself.** Tried one at a time, the two insulation writes move nine pinned hashes in three test files; NPC heating moves none. The route then moves five of them again. The player's float32 casts move three.

**Two things the decisions took for granted do not hold.** The message queue cannot keep "Fuel scoop active." on screen as it is, and its countdown would overwrite the new warning after one second (10.1). And only couriers ever take the route, not every tree that contains it (8.2).

**Primary recommendation:** one pure module `src/sim/combat/heat.ts` with Oolite's two temperature steps; heat damage as a `"heat"` record through the one ledger with its own routing; the player first, then the NPCs' heat, and the route to the sun last and alone. Eight plans in six waves.

<phase_requirements>
## Phase Requirements

| ID | Description (short) | Research support |
|----|---------------------|------------------|
| DEATH-07 | Cabin heats near the sun, cools by Oolite's rule; overheating drains shields, then energy; one death path; gauge, alert and CT hint right | 1.1, 1.3, 2, 5.1; the warning: 10; pitfalls 1 to 4, 13 |
| DEATH-08 | Low flight over a planet heats the cabin by air friction below 5 km | 1.2, 5.3, 7 |
| CBT-13 | Heat Shielding at F3, every heat term divided, a damaged one gives nothing | 1.4, 2; measured in 1.5 |
| DEATH-05 | Skim fuel inside Oolite's distance at its rate, "Fuel scoop active." and the scoop indicator, live play equals the Node replay | 1.6, 4, 9, 10 |
| AI-16 | NPC ships heat, burn and skim by `ShipEntity`'s rules, and fly to the sun when they lack fuel for their route | 1.3, 1.6, 3, 8 |
| QUAL-15 | The altitude bar gets its first-use hint | 2, 10.4 |
| QUAL-16 | Standing gate: equal hashes at 30, 60 and 144 Hz, the three acceptance runs on the remote | 3, 8.7, Validation |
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

**The message is shown once for one second, not while skimming.** `displayCountdownMessage` writes only when the text differs from the last message [VERIFIED: src/Core/Universe.m:6258-6267]. It stays silent until some other message has been shown. The lasting sign in Oolite is the scoop indicator on the HUD. We keep the text on screen while fuel flows (D-02) and draw the indicator (D-03); sections 9 and 10 say how.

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
| `case "heat"` gives "Destroyed" | `src/ui/game-over.ts:135-137` | its own two lines, chosen by the culprit key (D-04) |
| CT gauge; red alert above 0.9 of 256 | `cabinTempGauge`, `alert.ts:123` | no change, they read the live value |
| CT hint "hits past the shields heat it" | `src/app/hints.ts:165-167` | corrected |
| ALT bar | `HudBars.altitude` | done since December; only the hint is missing |
| `Entity.temperature`, `heatInsulation`, `fuelAccumulator` and their hash parts | `src/sim/world/entity.ts`, `serialize.ts:292-314` | get their writers |
| The wreck's own heat | `src/sim/world/debris.ts:342` | stays as it is: insulation 1e7 makes the sun irrelevant |
| Heat Shielding in the damage roll and repair list | `src/sim/player/outfitting.ts:104-141` | joins `VISIBLE_EQUIPMENT_KEYS`, after the berth rows in Oolite's order |
| The live scoop fact `ScoopFitting.working` | `src/app/session/step-options.ts:217-228` | the same test feeds the skim; the insulation gets a sibling fact |
| `displayCountdown` in the message queue | `src/render/hud/messages.ts` | Oolite's rule for the jump countdown. **Not usable for the skim text**: it never renews an unchanged text and it overwrites the bottom row (10.1) |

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
| `tests/ui/hud-model.test.ts:118, 435-436, 546-549`, `tests/e2e/hud.spec.ts:130` | eleven HUD elements become twelve (9.3) |
| the AI manifest, `tests/guards/ai-reachability.test.ts` and the sun-skim assertions in `tests/sim/ai/priority/` | the cut becomes a port (8.6) |
| `player-death-producer`, `hull-wear-tripwire` | must stay green unedited |

## 3. NPC ships

### 3.1 Where their insulation comes from, and what really occurs

| Source | In Oolite | In our population |
|---|---|---|
| shipdata | 1 unless authored | all 31 records compile `"heatInsulation": 1` [VERIFIED: src/content/generated/ships-npc.json] |
| heat shield fitted | 2 | no record has one |
| `makeSunSkimmer`: `1000 / maxFlightSpeed + 1` (`Universe.m:8062-8071`) | 25 % of arriving and 10 % of station-launched traders with a `sunskim-trader` hull | **occurs**: `cobra3-trader`, `cobra3-alternate`, `morayMED`, all 300 m/s, so 4.333 [MEASURED: run2]. The exact test for arrivals (`Universe.m:2676-2690`): role `trader`, placed within 25.6 km of the witchpoint, a hull that also has the role `sunskim-trader`, and a draw below 0.25. None of 6,768 first-population traders meets it, because they are spread along the lanes; it matters for repopulated arrivals [MEASURED: `npc-route/logs/census1.log`] |
| **the courier: 6** (`oolite-populator.js:1467`) | every courier | **occurs; missing from the ROADMAP's list** |
| an escort takes its mother's higher value (SE:1759-1760) | yes | **never**: no sun-skimmer hull has escorts; a courier's 6 is written after its escorts exist, and the loop that should cover them is dead code (`t` is an array) |
| police, defence and other station launches take the station's | yes | **never**: the station has 1 |

So two writes are enough. The two inheritance rules would be code that nothing can reach: record them, do not build them (D-12).

**What the writes need in our code** (tried in the overlay):

- `ShipDraft` and `PlannedPopShip` get an optional `heatInsulation`, passed on by `finishShips` (`kit.ts`) and `plannedShipInit` (`spawn.ts`). The courier's 6 is set in `addCourier`, the launched sun-skimmer's value in `launchTradeShip` (both `traders.ts`).
- The arriving sun-skimmer can only be decided in `buildGroupSpawn` (`spawn.ts`), where the position is known. Draw it with `stream("sunskim")`, which follows the repopulation's own streams; the `PlacementTag` type there does not list the tag yet.
- `makeSunSkimmer` only ever raises the insulation.
- Our population records carry no top speed. All three hulls fly 300 m/s, so either add the field or read the flight table; do not write 4.333 as a number.
- Write the value through `Math.fround`, as Oolite stores a float.

### 3.2 Do NPCs ever get hot without the route?

These numbers are for today's traffic, in which no ship flies to the sun. With the route: section 8.

A read-only observer ran our 20 traffic seeds, 36,000 ticks each, and computed Oolite's NPC step beside the game.

[MEASURED: `wegolite-traffic/run.log`, 20 of 20 seeds, ten each in g0-s18 and g0-s219]

| | Result |
|---|---|
| nearest an NPC came to the sun | 2.6 R (2.6 to 8.0 over the seeds) |
| laser hits on NPCs, ships hit | 1297 hits, 89 ships |
| hottest NPC | 163.7 degrees; the next hottest seed 120.8 |
| hits capped at 256, ticks above 230 (alert), above 256 (burning) | 0, 0, 0 |

The observer saw heating only: it applied no damage, and the traffic ran on unchanged insulation 1, so the two writes of 3.1 should make NPCs cooler, not hotter.

The route places keep 3 sun radii away (`src/sim/world/placement.ts:215-231`) and a patrol stops at 2.5 R (`waypoints.ts:153`), where it is 200 degrees outside. Burning needs 2.21 R. **So without the route no NPC burns; only a chase or a fight could carry one that close.**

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

**The insulation writes and the route, one at a time.** [MEASURED: `npc-route/logs/suite-overlay.log` (the whole unit suite with everything on: 18,335 pass, 32 fail in 15 files, none of them unexplained) and `logs/variant-*.log` (the pinned files with one half of the overlay each)]

| Pin | Today | Heat alone | Insulation writes (with or without heat) | Insulation and route |
|---|---|---|---|---|
| `HASH_60_AFTER_KILL`, `tick-parity.test.ts:1262`, copy `combat.spec.ts:140` | `9c90e249` | same | `1218d0a9` | same as before the route |
| `DAMAGE_HASH_60_AFTER_KILL`, `tick-parity.test.ts:1641`, copy `combat.spec.ts:176` | `62b24238` | same | `256027d8` | same as before the route |
| `POPULATED_AI_HASH`, `tick-parity.test.ts:774`, copy `traffic.spec.ts:477` | `f454d865` | same | `4777c149` | `0795783f` |
| `REPOP_HASH`, `repop-session.test.ts:116`, copy `repopulation.spec.ts:43` | `647b38b4` | same | `0ec035a1` | `f4955389` |
| `PLAIN_HASH`, `repop-session.test.ts:120` | `c38eece1` | same | `6f092112` | `a63361a4` |
| four `worldHash` values in the frozen records of `flight-start-parity.test.ts` (`FROZEN_DEATH_RAM`, `FROZEN_ONISQU`, each at the start and after 240 ticks) | `ed6561f3`, `1a6bfe3c`, `30e2f8a7`, `3b0ae2aa` | same | all four | the two after 240 ticks move again |

The route alone moves nothing, because without insulation no ship takes it. The cause is plain: `;ins:` enters the world text of every courier. The values are not final, since the player's plans come first.

No golden file moved. The other failures are the tests of 8.6 and the guards listed in section 2, which are meant to fire.

**Two of these pins are not named in the standing approval**: the `repop-session` pair with its copy in `repopulation.spec.ts`, and the frozen flight-start records. See consensus question 14.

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
- Player heat belongs where `coolCabin` is called (`src/sim/combat/step.ts:315-319`): right after the recharge, as in Oolite. Its record goes last (the plan review changed the first proposal, 30-REVIEWS.md round 1 no. 13) into the ledger's list.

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

## 8. The NPC route to the sun (D-05, D-06)

Everything here was tried as a trial overlay on our real code: the conditions, configurations and responses below, the two insulation writes of 3.1, the NPC heat step, skimming and burning. Predictions were written first (`npc-route/PREDICTION.txt`, `OOLITE-PREDICTION.txt`). All paths in this section are under `/home/opencode/oolite-probes/phase-30/npc-route/`.

### 8.1 The rules

[VERIFIED: `Resources/Scripts/oolite-priorityai.js`, lines in the table]

| Function | Rule | What our port has, what it lacks |
|---|---|---|
| `conditionReadyToSunskim` (1957-1960) | the ship is nearer than `sun.radius * 1.15` | has the sun as a body |
| `conditionSunskimPossible` (1998-2006) | a sun; not a nova, not going nova; `fuel < 7`; a fuel scoop; `heatInsulation > 1000/maxSpeed` or `>= 12` | fuel and scoop: yes. **Lacks a view member for the insulation.** Novas do not exist here |
| `configurationSetDestinationToSunskimStart` (4662-4671) | destination the sun's centre, range `1.125 R`, speed `cruiseSpeed()` | all there |
| `configurationSetDestinationToSunskimEnd` (4648-4659) | a random direction across the radius, see 8.5; range 0, full speed | **lacks `Vector3D.random()`** |
| `behaviourSunskim` (3705-3712) | standard and scooping handlers, then fly to range | ported already (`behaviours.ts:879`) |
| `scooping_shipAchievedDesiredRange` (6166-6169) | decide again now | `reconsiderNow` is there |
| `scooping_shipScoopedFuel` (6172-6178) | decide again now when `fuel == 7` | fuel is there, in tenths: 70 |

**Who sends the events.** The engine itself sends `shipScoopedFuel`, once per tenth of a light year, inside the ship's own update (`SE:2245-2249`). `shipAchievedDesiredRange` comes from the flight behaviour and is ported. So our NPC skim step must post `shipScoopedFuel` through `postAiEvent`; today it has no producer and the reachability manifest says so.

**The sequence.** Both jump templates try three things in order (6417-6466; ours `templates.ts:300-345`): jump on the route; if near the sun, skim; if skimming is possible, fly to the sun. So a courier without fuel flies to the sun, stops at 1.125 R, skims across, and at the next decision finds that it can jump. After a full tank it is not parked anywhere: it opens its wormhole and leaves.

### 8.2 Who flies, and how many

**Only couriers, in every run.** The branches sit in all the trees, but the condition needs insulation above `1000 / maxSpeed`. Our fastest hull does 520 m/s, so a ship with insulation 1 never passes. The sun-skimmers with 4.333 do pass it, yet never needed it: an arriving one has this system as its destination, and a launched one has a full tank. This corrects D-05's remark "not couriers alone": the code serves every tree, the population gives it couriers.

| [MEASURED: `logs/census1.log`, `census.py`] all 256 systems of galaxy 1, population epochs 1 to 4, 1024 worlds | |
|---|---|
| couriers that set course for the sun | **815 of 1412 (58 %)** |
| worlds with at least one | 481 of 1024 (47 %); at most 30 ships in one world (g0-s92) |
| hulls | asp 286, fer-de-lance 263, adder 140, moray 70, Cobra III trader 49, boa Mk II 7 |
| with escorts | only the 7 boas, 3 or 4 each |
| start distance | 3 to 17 R |
| flight time to 1.125 R | shortest 469 s, median 2237 s (37 minutes), longest 7810 s |

In our 20 traffic seeds: 20 of 31 couriers, in 14 of the 20 seeds [MEASURED: `logs/traffic20.log`].

**With the route our couriers behave like Oolite's.** The comparison that started the todo, run again with the overlay (20 runs of 300 s per system, all censuses from 20 s; the frozen tolerance is 0.25 per column) [MEASURED: `logs/compare.log`, `compare.py`; Oolite and "before" from `26-COMPARISON.md`]:

| System | Side | to the station | to the planet | other, mostly the sun |
|---|---|---|---|---|
| Qudira | Oolite | 0.10 | 0.31 | 0.59 |
| | ours before | 0.50 | 0.37 | 0.13 |
| | ours with the route | 0.08 | 0.37 | 0.55 |
| Teanrebi | Oolite | 0.12 | 0.19 | 0.69 |
| | ours before | 0.60 | 0.38 | 0.03 |
| | ours with the route | 0.07 | 0.38 | 0.55 |

Both courier rows go from "differs" to "agrees". I stopped the run after these 40 worlds, so its printed verdicts for the other ship classes are still to come with plan 30-07.

### 8.3 What happens at the sun

Three kinds of flight: natural ones from the start (`logs/journey.log`), short ones where every sun-bound courier of two epochs is moved to 1.35 R (`logs/fast.log`, `fast.py`), and the same scene in unmodified headless Oolite (`runs/route4`).

| Question | Ours | Oolite, Lave |
|---|---|---|
| does the courier arrive, fill up and jump? | yes: 416 of 416 short flights, and 64 of 79 natural ones. The other 15 were still on their way or held off (below) when the run ended | yes, 7 of 7 |
| hottest courier | 145 degrees, at the largest suns | 102 |
| nearest to the centre | 1.001 R, at a sun of 62 km | 1.067 R |
| from a full tank to the jump | 12 to 45 s, median 24 | about 20 to 35 s |
| does a courier burn? | never | never |
| do ships collide in a crowd? | no, with 30 couriers in one system | no, with five side by side |
| do a courier's **escorts** burn? | **yes, all 17**, at 1.25 to 1.63 R, nobody credited | **yes, all three**, at 1.33 R, "heat damage", attacker null |

**The escorts are the one surprise.** The courier has insulation 6, its escorts 1. They follow it in and burn before the skim zone; the courier goes on, fills up and jumps alone. That happens in Oolite exactly so. It concerns 7 of 815 flights, the boas. Keep it and write it into the FIDELITY row, so that nobody later "fixes" it.

**At a very small sun a fast courier can hit the surface.** With a full tank it keeps its course until the next decision, up to 20 s, and then flies on along its nose for 15 s while the wormhole opens. At 400 m/s that is up to 14 km, and at a 46 km sun the skim zone is only 7 km deep. I repeated the short flights with the sun's radius forced down [MEASURED: `logs/small.log`, `small.py`]:

| Sun radius | Our systems with a smaller sun | Asps (400 m/s): hit | Other couriers (240 to 312 m/s): hit |
|---|---|---|---|
| 46 km | 0 (our smallest has 46.1 km) | 8 of 83 | 4 of 129 |
| 55 km | 9 of 2048 | 15 of 83 | 0 of 129 |
| 62 km | 45 | 0 of 83 | 0 of 129 |
| 75 km | 185 | 0 of 83 | 0 of 129 |

Unmodified Oolite does the same: with Lave's sun set to 46 km, 1 of 16 asps died, "hit a sun", and the others passed as low as 1.007 R [MEASURED: `runs/small1`, predicted 0 to 4 of 16]. So leave it alone. **A test must not claim that no courier ever touches a sun**; it holds for the named scenario only.

**A courier can also be held off.** About 9 of the 79 never got near. In the case I traced, another ship waits on the line to the sun, and the existing rule `behaviourLeaveVicinityOfTarget` keeps the courier 27.5 km away from it for as long as it stays (`logs/trace-s7.log`; the other eight look alike, but I did not trace them). Oolite has the same rule (`oolite-priorityai.js:3407`). It is not a fault of this route.

### 8.4 How long the skim takes

The rate depends on speed and mass (1.6). Filling a tank took up to 32 s, 9 s in the middle. One courier in six needed `SunskimEnd` at all; the others had enough fuel before the next decision, and coast on inwards while the wormhole opens.

### 8.5 The random direction of `SunskimEnd`

```js
var direction = Vector3D.random().cross(this.ship.position.subtract(system.sun.position));
this.ship.destination = this.ship.position.add(direction.multiply(2000*(7-this.ship.fuel)));
```

The comment above it promises "2km parallel to local sun surface for every LY of fuel". But the second vector is the whole distance from the sun's centre, about 100,000 m long, and nobody shortens it. So the destination lies **tens to hundreds of thousands of kilometres away**, not 14 km: 4.6 x 10^7 to 2.2 x 10^8 m in our natural flights, 1.0 x 10^8 and 9.3 x 10^8 m in Oolite's log. It does not matter for the flight: the direction is right, at 90 degrees to the radius, and the ship never gets there. Port it as it is.

**Where the draw comes from.** `Vector3D.random()` uses the engine's generator, not the script's. We already have the pattern for that case: `locationFromCode` takes one number from the ship's own AI stream and seeds a short-lived generator with it. Do the same: a view member `randomSpatial(random)` that takes **one** draw and returns the vector of `randomSpatial(rng, 1)` from `src/sim/world/placement.ts`. Only this ship's stream moves, and only when it skims, so no other ship's draws shift.

The replay fixtures record the engine's answer instead of drawing, as they do for `locationFromCode` (`tests/sim/ai/priority/replay.ts:619-634`).

### 8.6 What moves: hashes, fixtures, guards

The pins are in 3.3. The plan must change these by hand. Some failed in the trial, the rest come from reading:

| File | Change |
|---|---|
| `tests/oracles/ai/fixtures/manifest.json` | the eight rows that name E-321 (lines 2251, 3102, 3388, 3894, 3912, 4625, 4643, 5464): `cut` becomes `port`; `shipScoopedFuel` names its producer |
| `tests/guards/ai-reachability.test.ts` | uses `behaviourSunskim` as its sample of a cut (lines 272, 903-918): needs another sample |
| `src/sim/ai/priority/responses.ts` `RESPONSE_CUTS` | the two scooping rows go |
| `tests/sim/ai/priority/`: `conditions-route.replay` (249-262, 592-627), `configurations.replay` (576-579), `configurations.property` (65-80, 107), `behaviours.replay` (351), `behaviours.property` (87), `responses.property` | they assert "always false" or "does nothing" |
| `tests/sim/world/view.test.ts:92` `VIEW_MEMBERS` | pins the members of the AI's view: two more |
| `tests/sim/world/population/traders.oracle.test.ts`, `groups.oracle.test.ts` | assert that the insulation write stays a cut (30-06) |
| `tests/sim/ai/priority/helpers.property.test.ts`; the fake views (`replay.ts`, `responses.replay.test.ts`, the test pilot) | get the two new view members |
| `tools/ai-harness/ai-host.ts`, `ai-record.ts`, `tests/oracles/ai/schema.ts` | a new recorded scenario: a courier near the sun. The recorder's `Vector3D` has `cross` but no `random` |
| `src/sim/world/population/table.ts` | the `POPULATOR_CUTS` row "heatInsulation" goes with the writes (that is the NPC heat plan) |
| `FIDELITY.md` | E-321 closes (row and section), E-396 loses its insulation half |

### 8.7 The acceptance detectors

| Run | Would it read a ship at the sun as stuck? |
|---|---|
| 20 seeds, and the collisions variant | It cannot meet one. Its ships are flight-script pilots in a made-up world (`tests/acceptance/detectors.ts`, `setUpSeed`), without couriers or AI trees |
| traffic | No. Its rules R1 to R8 have no progress rule. The only "idle" rule, R5, wants a ship in native IDLE for over 180 s **with** a target or a leader; a courier on its way flies `FLY_TO_DESTINATION`. And no courier arrives: the run lasts 300 s, the shortest flight 469 s |

**Run with the whole overlay on: green.** All 20 seeds and the floors pass, and not one seed has a single breach of any rule [MEASURED: `logs/acc-traffic.log`, 21 of 21; predicted green]. The overlay had no player heat in it, and the final code will have different hashes, so the run must be repeated after 30-06 and 30-07. A courier held off by another ship (8.3) does touch IDLE, for 0.8 s at most, far from the 180 s of R5 [MEASURED: `logs/trace-s7.log`].

### 8.8 A scenario of its own

Because no ship arrives within a traffic run, the acceptance runs prove nothing about skimming. The plan needs its own scenario (new file, for example `tests/sim/npc/sun-skim.scenario.test.ts`):

1. **One courier, the whole way round.** g0-s17, epoch 1: a moray starts near enough to arrive after 472 s, has a full tank at 484 s and jumps at 505 s. To save time, move it to 1.35 R as `fast.ts` does; that takes 60 to 130 s of game time.
2. **A courier with escorts.** g0-s209, epoch 2: a boa with four escorts.

Assert: nearer than 1.15 R; the fuel rises in whole tenths, one `shipScoopedFuel` each; the courier stays below 256 degrees and outside 1.0 R; it ends in `shipJumpedOut`; the escorts end in `shipDestroyed` with nobody credited; the fuel of every other ship is unchanged; equal hash at two step patterns.

## 9. The scoop indicator (D-03)

### 9.1 What Oolite draws

[VERIFIED: `Resources/Config/hud.plist:60-66`] `alpha = 0.75; selector = "drawScoopStatus:"; x = -132; y = 92; y_origin = -1;`. No size is given, so the default 16 x 16 applies (`src/Core/HeadUpDisplay.h:169-172`).

Three shapes stand above each other (`src/Core/HeadUpDisplay.m:2857-2955`). With `w = h = 16 / 8 = 2` HUD units and y pointing **up**:

| Section | Shape | Corners as (x, y) offsets from the centre, in units of `w` and `h` |
|---|---|---|
| 1, top | a small diamond | (0, 1) (-2, 2) (0, 3) (2, 2) |
| 2, middle | a wide chevron, two quads | (0, -1) (-4, 1) (-4, 2) (0, 0) and (0, -1) (4, 1) (4, 2) (0, 0) |
| 3, bottom | a narrow chevron, two quads | (0, -4) (-2, -2) (-2, -1) (0, -2) and (0, -4) (2, -2) (2, -1) (0, -2) |

| State | Test, in this order (`PE:4437-4450`) | Sections 1 and 2 | Section 3 | Alpha |
|---|---|---|---|---|
| not installed | no working scoop | nothing drawn | nothing | - |
| active | `scoopsActive` | green (0, 1, 0) | green | pulses, see below |
| hold full | `cargoOnBoard >= maxAvailableCargoSpace` | dark green (0, 0.75, 0) | red | 0.75 x 0.75 = 0.5625 |
| ready | otherwise | green | green | 0.75 |

The pulse of section k (0 top, 1 middle, 2 bottom) is `0.75 x 0.75 x 0.5 x (1 + sin(8t - k))` with `t` the game time in seconds: one beat every 0.785 s, running from top to bottom, between 0 and 0.5625.

**Active wins over hold full.** Skimming with a full hold shows the pulse. The special-cargo half of the hold test has no counterpart here.

### 9.2 What sets "active", and for how long

`updateFuelScoops:` clears the flag at the start of every player update (`PE:2388, 3099-3107`), and two places set it again in the same frame. So there is **no hold time**: it is active exactly as long as one of these is true.

| Cause | Rule in Oolite | Fact we already have |
|---|---|---|
| fuel | in the skim block, and `flightSpeed > 0.1f` (`PE:2643-2646`): working scoop, nearer than 1.1547 R, tank not full | the pure "skimming now" function of `heat.ts` (section 4), with the speed test |
| cargo | a pod being towed by the player, every frame until it is in the hold or more than 250 m away (`SE:3767-3792`) | a live entity with `nav.behaviour === "TRACTORED"` and `nav.targetId === PLAYER_ID` [VERIFIED: src/sim/combat/scoop.ts:173-174 `pod.nav.behaviour = "TRACTORED"; pod.nav.targetId = haulerId;`] |

A tow never begins with a full hold, and it breaks when the hold fills up, so for cargo the two states cannot meet.

### 9.3 Where it goes in our HUD

Our HUD keeps Oolite's layout at 2.25 design pixels per unit. That gives centre (663, 873) and size 36 x 36, so the rectangle `{ x: 645, y: 855, width: 36, height: 36 }`.

**There is room.** The rectangle lies inside the top left corner of the scanner's box (x from 636, y from 855), but outside the scanner's ellipse: every corner of the three shapes is outside it. That is Oolite's own spot, the mirror image above the "S" of the aegis (636, 981). Nothing of ours is drawn there.

| File | Change |
|---|---|
| `src/render/hud/draw.ts` | `"scoop"` in `HudElementId`, `HUD_ELEMENTS` and `HUD_LAYOUT`; `drawScoop` beside `drawAegis`, inside the lifted block; `HudModel.scoop` |
| `src/app/hud-model.ts` | the state and the pulse phase, from `state.flightTime` like `scannerFlashAt` (so it stands still in a pause) |
| `src/app/session/render-driver.ts` | passes the scoop fact, the pods in the hold, "towing" and "skimming now" |

Facts that exist today: `scoopFittingFor(profile)` gives `{ working, capacityPods }` [VERIFIED: src/app/session/step-options.ts:216-227]; the hold is `combat.hold.length`.

**Colours.** The aegis already uses Oolite's plain green, `rgba(0, 255, 0, 0.5)`, and the warning red is `HUD_RED = "#ff4444"` [VERIFIED: src/render/hud/draw.ts:104, 67]. Recommendation: Oolite's (0, 255, 0) and (0, 191, 0) for the greens, as at the aegis, and `HUD_RED` for section 3, as at every other red in our HUD.

**Tests that count the elements** and change from eleven to twelve: `tests/ui/hud-model.test.ts:118, 435-436, 546-549` and `tests/e2e/hud.spec.ts:130` ("the HUD set is the eleven v1 elements ..."). The doc comment "nothing post-v1 is drawn" at `draw.ts:186` becomes wrong.

Not in this phase: Oolite's scoop loop sound (`updateFuelScoopSoundWithInterval:`). We have no such sound; mention it in the FIDELITY row.

## 10. The warning and the skim text (D-01, D-02)

### 10.1 Today's queue cannot do it

`displayCountdown` does nothing when the text equals the last one shown: `if (text === lastShown || clock < countdownRepeatDeadline) return;` [VERIFIED: src/render/hud/messages.ts, `displayCountdown`]. So a text that stays the same is never renewed. It also writes **over** the bottom row, whatever stands there.

I put the real queue, and a trial version, through the cases frame by frame. [MEASURED: `messages/run.log`; prediction `messages/PREDICTION.txt` written before; all came out as predicted.]

| Case | Skim text visible | Warning visible (wanted: 4 s) |
|---|---|---|
| today's queue, skim for 20 s | **1 s** | - |
| `clearPrevious` before each write, warning at 5 s | 20 s | **1 s, then overwritten** |
| jump countdown of 15 s, warning at 5 s | - | **1 s, then overwritten** |
| the trial queue, skim 20 s, warning at 5 s | 20 s | 4 s |
| the trial queue, skim, countdown and warning together | 20 s, countdown 15 s | 4 s; at most three rows |

The third row matters on its own: a pilot who starts the jump near the sun would lose the warning even without the skim text.

### 10.2 The change

One new method on the queue, about 15 lines; the trial version is `messages/proto.ts`.

`sustain(text, seconds)`: when a row written by `sustain` already shows this text, renew its time and leave it where it is; otherwise add a new row, above a running countdown row. `displayCountdown` gets one extra rule: it does not write over a sustained row but scrolls it up. A countdown without sustained rows behaves exactly as before.

- Skim text: `sustain("Fuel scoop active.", 1)` on every frame while "skimming now" is true. It fades within a second of the end.
- Warning: `sustain("Cabin overheating", 4)` once. Four seconds is our own time for messages Oolite does not have (`MESSAGE_DURATION_SECONDS = 4`).

Nothing has to win: both texts have their own row, and neither moves the other.

The text at zero speed follows the indicator's rule (`speed > 0.1`), as the Discretion recommends: then both always say the same.

### 10.3 When the warning fires

No new hashed state is needed. The render driver keeps one boolean, "armed", beside the message queue.

- Fire when armed, the cabin is at 128 or more, **and** the sun or the air is heating it. "Heating" is a pure question to `heat.ts`: the outside term is above the threshold and above the cabin, or the air term is above 0. Laser heat alone never fires it.
- Arm again when the cabin is below **120**. Docking cools it to 60, so that covers a docking. A new session must start armed: do it where the queue is emptied (`messages.clear()`, `save-controller.ts:687` and `event-router.ts:1435`).

**Why 120 and not 128.** Below the outside temperature the cabin warms by hundredths of a degree a second, above it it cools by about ten. So a ship swinging around 3 sun radii dips just under 128 and climbs back again and again. In a sweep of 1,560 flights (distance, swing and period, at speeds our ship has) re-arming at 128 repeated the warning after as little as 125 s; re-arming at 120 never did so in under 12 minutes, which is a real new approach. [MEASURED: `messages/hover2.py`, `hover2.log`; calculated with the rule of 1.1, not flown.]

It is not in the simulation on purpose: the simulation carries facts, never text, and a replay needs no warning.

### 10.4 The hints (D-07, D-08)

`HintGauges` has no altitude [VERIFIED: src/app/hints.ts:31-42]: add it, read from the **planet** alone. `dialAltitude` takes the nearer of planet and sun, so it must not be reused; split a planet-only helper from it. The bar turns red below 0.25 of 40 km, which is the 10 km of D-07 [VERIFIED: src/render/hud/draw.ts:1063-1065 `if (altitude < 0.25)`]. The new id goes into `HINT_IDS`; a stored settings blob without it stays valid, as the comment above that list says.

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
| Skim text, warning, indicator, hints, cause line | App and UI | Simulation offers pure facts ("skimming now", "heating now") | the sim carries keys, never text |
| The decision to fly to the sun | Simulation (`src/sim/ai/priority/`) | - | a tree branch like any other |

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
| `src/sim/world/population/traders.ts`, `kit.ts`, `spawn.ts`, `groups.ts`, `table.ts` | the two insulation writes, the cut record removed |
| `src/sim/world/view.ts`, `view-impl.ts` | `heatInsulation(id)`, `randomSpatial(random)` for the AI |
| `src/sim/ai/priority/conditions-route.ts`, `configurations.ts`, `responses.ts` | the route (8.1) |
| `src/render/hud/draw.ts`, `src/app/hud-model.ts` | the scoop indicator |
| `src/render/hud/messages.ts`, `src/app/session/render-driver.ts` | `sustain`; the skim text and the warning |
| `src/app/session/step-options.ts`, `event-router.ts` | the facts; the fuel |
| `src/ui/game-over.ts`, `src/app/hints.ts`, `src/settings/schema.ts` | texts |

### Anti-patterns

- **An event per tick.** Not for the skim, and not `shipHit` for heat: 120 a second.
- **A second death path.** No `killPlayer` or `killShip` from the heat code.
- **Stopping the temperature at 256.** That is the gauge's end, not the cabin's.
- **Reading the equipment list in the simulation.** Pass a fact; `ScoopFitting` is the model.
- **Building the inheritance rules.** Nothing can reach them (D-12).
- **Pulling the NPC route into another plan.** It is the last one with code (D-06).
- **Protecting a courier's escorts from the sun.** Oolite lets them burn (8.3).
- **Shortening the vector in `SunskimEnd`.** It looks like a bug and is one, but it is Oolite's (8.5).

## Don't Hand-Roll

| Problem | Don't build | Use instead |
|---|---|---|
| A damaged item gives nothing | a new equipment check | a sibling of `providesCargoScoop` |
| Nobody credited | a flag | the body's id as source |
| A lasting message | a timer in the render driver, or `clearPrevious` on every frame | one new method `sustain` on the message queue (10.2) |
| A random direction for an NPC | a new stream | one draw of the ship's AI stream that seeds `randomSpatial`, as `locationFromCode` does |
| A pulse for the indicator | a wall-clock timer | `state.flightTime`, as `scannerFlashAt` |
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
12. **The acceptance runs go red.** The prediction in 3 and 8.7 is wrong or there is a bug. Find the cause; never touch a threshold.
13. **The warning is written over.** Today's countdown write takes the bottom row. Test the warning together with a running jump countdown.
14. **Counting a pirate as sun-bound.** Interceptors on patrol also have the sun's centre as destination. A sun-skimmer is recognised by its range of 1.125 R as well. (This fooled my first count.)
15. **`view.sun()` returns an id, not a body.** Use `view.body(view.sun())`.
16. **The heat records get lost.** The combat step returns early when nobody fired. The records must be in that return too.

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

Eight plans in six waves. Two pairs share a wave because they touch no common source file.

| Plan | Wave | Content | Gate | Model |
|---|---|---|---|---|
| 30-01 Player heat and death | 1 | `heat.ts` kernels with property tests; the player's cabin step for sun and air; the `"heat"` branch for the player; the wider bound, `dockReset`, arrival; the two cause lines (D-04). End to end: hold at the sun, die, read the line. Re-pins the three player pins | `verify` | Opus |
| 30-02 Indicator and message rows | 1 | `drawScoop` with all four states, active **from towing a pod** only; the twelfth HUD element; `sustain` in the message queue, not used yet | `verify` | Sonnet |
| 30-03 Heat Shielding | 2 | the equipment helper, the live insulation fact, F3 sale, damage and repair, hit heat divided by it | `verify` | Sonnet |
| 30-04 Skimming | 3 | the skim fact, `fuelScooped`, profile, replay helper, countdown, "skimming now" | `test`, `lint`, `typecheck`, then `verify` | Opus |
| 30-05 What the player sees | 4 | the warning (D-01), the skim text (D-02), the indicator's fuel half, the three hints (D-07, D-08) | `verify` | Sonnet |
| 30-06 NPC heat | 4 | NPC heat, hit heat, burning and skimming; the courier's and the sun-skimmer's insulation; one re-pin; **all three acceptance runs** | `test`, `lint`, `typecheck` | Opus |
| 30-07 NPC route to the sun | 5 | section 8; the manifest, the recorded scenario, the sun scenario of 8.8; **traffic run again**; the courier comparison | `test`, `lint`, `typecheck` | Opus |
| 30-08 Close | 6 | cadence scenarios at 30, 60 and 144 Hz (skim, atmospheric burn), browser smoke, the look of section 7, FIDELITY, PROJECT and CHANGELOG | `verify-full`, `test:oolite-src` | Sonnet, the look by the main agent |

Which files decide the waves:

| File | 01 | 02 | 03 | 04 | 05 | 06 | 07 |
|---|---|---|---|---|---|---|---|
| `src/sim/combat/heat.ts` | x | | | x | reads | x | |
| `src/sim/combat/step.ts` | x | | x | x | | x | one line |
| `src/sim/combat/ledger.ts` | x | | x | | | x | |
| `src/sim/combat/shields.ts`, `state.ts` | x | | x | | | | |
| `src/app/session/step-options.ts` | | | x | x | | | |
| `src/app/session/event-router.ts`, `sim/events.ts` | | | | x | | | |
| `src/render/hud/draw.ts`, `messages.ts` | | x | | | | | |
| `src/app/hud-model.ts`, `session/render-driver.ts` | | x | | | x | | |
| `src/app/hints.ts`, `src/settings/schema.ts` | | | | | x | | |
| `src/sim/world/population/*` | | | | | | x | |
| `src/sim/world/view.ts`, `view-impl.ts` | | | | | | | x |
| `src/sim/ai/priority/*`, the manifest | | | | | | | x |

- **30-01 and 30-02 can run side by side**, and so can **30-05 and 30-06**. They meet only in `CHANGELOG.md` and `FIDELITY.md`, where each adds its own rows.
- **30-01, 30-03, 30-04 and 30-06 cannot:** all four change `step.ts`, and three of them the ledger.
- **30-07 stays alone and last**, as D-06 asks. Its one line in `step.ts` posts `shipScoopedFuel`. Nobody listens to that event before this plan, so it belongs here, and reverting the plan takes everything with it.
- If the two machines' time is short, run everything in order; the parallel pairs save little more than an hour `[ASSUMED]`.

**Do the NPC heat and the player's step land in separate waves? Yes** (D-13). The player's waves can only move `cabin:`, `facc:` and `air:`; 30-06 only `;tmp:`, `;ins:` and `;facc:`; 30-07 only where couriers fly. Each re-pin then has one cause, which the standing approval asks for.

## Todo triage

All 65 pending todos (the task named 61; the directory holds 65).

**Must include**

| Todo | Reason |
|---|---|
| 2026-11-18-wire-the-hud-altitude-bar | QUAL-15; only the hint is left |
| 2026-12-14-player-heat-fuel-persistence | its guard fires on the first writer (30-01, 30-04) |
| 2026-12-11-repop-comparison-courier-destinations | its own condition is "revisit when sun-skimming comes in", and D-05 brings it in (30-07). The rock-hermit half stays open |

**Taken in by the owner**

| Todo | Reason |
|---|---|
| 2026-12-13-hud-fuel-scoop-status-indicator | D-03 (30-02, 30-05) |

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
| "the combat goldens and twin hashes this moves" (ROADMAP 4) | NPC heat moves none of them; the two insulation writes and the route do | 3.3 |
| four sources of insulation (ROADMAP) | the courier's 6 is a fifth; both inheritance rules never fire here | 3.1 |
| the text shows while fuel is added (ROADMAP 3) | Oolite shows it for one second; we diverge on purpose (D-02) | 1.6, 10 |
| the sun-skim branches serve traders, freighter pirates and interceptors (30-CONTEXT D-05) | only couriers ever pass the test | 8.2 |
| `displayCountdown` is ready for the skim text (30-CONTEXT, code insights) | it cannot renew a text, and it would overwrite the warning | 10.1 |
| the re-pin route is open (ROADMAP) | decided on 2026-12-13 | 3.3 |
| "Debris and cargo entities keep the pristine 1" (`src/sim/world/entity.ts:342`) | true for our code; Oolite's barrel has 0.3 and its plate 0.2 (`shipdata.plist:611`, `:181`) | 1.5 |

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|---|---|---|
| A1 | The 20-seed and collisions runs stay green | 3, 8.7 | a red run needs a cause before the phase closes |
| A2 | Nobody notices that a pod near the sun does not burn (default taken below) | consensus 4 | a small pass for pods and plates |
| A3 | The low planet is flat and blurred but not broken | 7 | a rendering fix before the phase can close |
| A4 | A one-tick order difference of heat and recharge for NPCs is acceptable | 3.4 | the NPC step needs its own place in the world step |
| A5 | The browser shows the same numbers as Node | 3.3, 4 | a twin hash differs; stop, not re-pin |
| A6 | The courier comparison (8.2) stays close to Oolite in the final code | 8.2 | the todo stays open with new numbers |
| A7 | The indicator reads well in a real picture. Its place is calculated, not seen | 9.3 | a small change of size or colour |
| A8 | Running pairs of plans side by side saves about an hour | plan cut | none |

## Environment Availability

| Dependency | Required by | Available | Fallback |
|---|---|---|---|
| Docker and the `test` service | every plan | yes, used here | - |
| Remote machine, its wrapper script | full suite, acceptance, `verify-full` | yes, used here. **Its `wegolite-ci` image is from 7 December**: Vitest 5.1.1 and Node 24.22.2, while the lockfile asks for 5.1.2 since 13 December | rebuild the image and drop its `node_modules` volume before the phase gate |
| `wegolite-oolite-reference:1.93.1-255` | further probes | yes | - |
| Remote browser (Playwright MCP) | the look of section 7, the indicator in a real picture | **no: connection refused in both sessions** | bring it up with `wegolite-remote-mcp.sh up` first |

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
| DEATH-07 | the warning: once per approach, not for laser heat, armed again below 120 and after docking; readable for 4 s beside the skim text and a running jump countdown | unit | `tests/hud/messages.test.ts`, `tests/app/session/heat-warning.test.ts` | extend, new |
| DEATH-07, DEATH-05, QUAL-15 | two cause lines; three hints; no ALT hint at the sun | unit | `tests/ui/game-over.test.ts`, `tests/app/hints.test.ts` | extend |
| DEATH-08 | dive at 350 m/s burns, at 50 m/s does not; nothing above 4950 m; NPC unaffected | unit | `heat-death.test.ts` | new |
| CBT-13 | price, level, sale, repair; damaged gives insulation 1 within one step; all three heat terms | unit | `outfitting.test.ts`, `step-options.test.ts` | extend |
| DEATH-05 | zone edge, rate, full tank, damaged scoop, speed 0, two units in one tick impossible; live equals replay | unit | `tests/sim/combat/sun-skim.test.ts`, `tests/app/session/flight-start-parity.test.ts` | new, extend |
| DEATH-05 | the skim text stays for the whole skim and goes within a second; text and indicator agree at speed 0 | unit | `tests/hud/messages.test.ts`, `tests/ui/hud-model.test.ts` | extend |
| DEATH-05 | the indicator: four states, active wins over full hold, pulse by game time, also for a towed pod | unit | `tests/ui/hud-model.test.ts`, `tests/hud/scoop-indicator.test.ts` | extend, new |
| DEATH-05 | skimmed fuel allows a jump that was refused | unit | `tests/sim/hyperspace.test.ts` | extend |
| AI-16 | clamp at 60; burns without credit; skims from 1.0; lasers stop at 256 | unit | `tests/sim/combat/npc-heat.test.ts` | new |
| AI-16 | the two conditions and the two destinations equal Oolite's recorded answers; one draw per `SunskimEnd`, from the ship's own stream | replay, property | `tests/sim/ai/priority/` (8.6) | extend |
| AI-16 | a courier arrives, fills up, jumps; its escorts burn; no other ship's draws move | scenario | `tests/sim/npc/sun-skim.scenario.test.ts` (8.8) | new |
| AI-16 | courier 6, sun-skimmer 4.333, escorts 1 | unit | `tests/sim/world/population/traders.oracle.test.ts` | extend |
| all | hash equal at 30, 60 and 144 Hz, skim and burn | cadence | `tests/sim/heat-cadence.test.ts` | new |
| all | gauge, red alert, sale, indicator | browser | one spec, smoke; `tests/e2e/hud.spec.ts` counts twelve | new, extend |

### Sampling rate

- Per task: the touched files, `typecheck`, `lint`.
- Per wave: the full suite on the remote; `verify` after 30-01 to 30-05.
- After 30-06: the 20-seed, collisions and traffic runs. After 30-07: the traffic run again, the scenario of 8.8 and `tests/measure/oolite-comparison.measure.ts`.
- Phase gate: `verify-full` and `npm run test:oolite-src`, on the remote. The acceptance results of 30-06 and 30-07 count if nothing under `src/sim/` changed since.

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
| A ship with top speed 0 in `1000 / maxSpeed`, or a destination that is not finite | Denial of service | the condition answers false for an infinite limit; the view member returns finite numbers; a property test for both |

## Sources

**Primary (HIGH):** the Oolite checkout at 7437f22a5 (files and lines above); this repository at `f83948fe` (second pass: `5998721e`, same source code); `/home/opencode/oolite-probes/phase-30/`: `runs/run1`, `runs/run2`, `wegolite-tables`, `wegolite-traffic`, `wegolite-overlay`, `wegolite-examples`; second pass: `npc-route` (overlay, probes, `logs/`, `runs/route4`) and `messages`.

**Secondary:** the traffic observation of Phase 29 (`/home/opencode/oolite-probes/phase-29-landing/`); the courier comparison in the todo 2026-12-11-repop-comparison-courier-destinations.

**Not used:** no web source, because no library question came up. The code index listed some Oolite files as partly parsed, so every Oolite rule was read in the file itself.

## Metadata

- Heat and skim rules: HIGH. Read, predicted, then measured.
- Seams in our tree: HIGH. Read; the hash claim measured with an overlay.
- Player tables: HIGH for the formulas, MEDIUM for a real flight (no turning time).
- Planet look: MEDIUM. Read, not seen.
- NPC route: HIGH. Predicted, tried on our code in 416 short and 79 natural flights, and compared with two runs of unmodified Oolite.
- Scoop indicator: HIGH for the rules, MEDIUM for the look (not seen).
- Warning and skim text: HIGH. The real queue and the trial version were run.
- Acceptance runs: HIGH for the traffic run, MEDIUM for the 20-seed and collisions runs: predicted, not rerun.

**Valid until:** the Oolite pin or the ledger changes; otherwise 30 days.

## For the model consensus (tests and re-pins, not for the owner)

1. **Float32 for the player's cabin.** Today it is float64. Recommendation: `Math.fround` as in section 6, re-pin under the standing approval.
2. **The partial fuel unit at docking.** Reset or save? Recommendation: reset, with a FIDELITY note.
3. **NPC heat through the ledger or as a direct write?** Recommendation: the ledger, one tick of difference recorded.
4. **Cargo pods and plates.** Oolite burns them too (39 s at 1.1 R). Recommendation: leave them out and record it; the player can hardly stay there long enough to see it.
5. **The two inheritance rules.** Recommendation: record as unreachable, no code.
6. **The sun-skimmer's chance for arriving traders.** A new draw. Recommendation: from the `sunskim` stream.
7. ~~A guard on `conditionSunskimPossible`.~~ Falls away with D-05.
8. **Does the standing approval cover `POPULATED_AI_HASH`?** Its row names `tick-parity.test.ts` and `combat.spec.ts`, not `traffic.spec.ts`. Plans 25-15 and 26.1-04 re-pinned it with a measured cause. Recommendation: yes, under the same two conditions; say so in the plan so that no executor stops there.
9. **The draw of `SunskimEnd`.** One number from the ship's own AI stream, as `locationFromCode` does, or a keyed stream of its own? Recommendation: the first. It is the existing pattern, and only the skimming ship's draws move.
10. **The escorts that burn.** Oolite does it, and it was measured on both sides. Recommendation: keep it, state it in the FIDELITY row and pin it in the scenario.
11. **The warning as a divergence** (D-01 asks for the reviewers' agreement): the text, the level 128, once per approach, armed again below 120, not for laser heat. Recommendation: agree.
12. **The skim text and the new queue method** (D-02): both FIDELITY rows, and the rule that a countdown no longer writes over a sustained row. Recommendation: agree; without sustained rows nothing changes.
13. **The eleven-element HUD tests.** They pin the v1 set. Recommendation: change them to twelve in the commit that draws the indicator, naming D-03.
14. **Re-pins outside the standing approval's list:** `repop-session.test.ts` (two hashes), `repopulation.spec.ts` (one copy) and the two frozen records of `flight-start-parity.test.ts`. The cause is measured: the courier's insulation, then the route. Recommendation: the same two conditions, named in plans 30-06 and 30-07.

## Questions for the owner: all decided

| First-pass question | Decision |
|---|---|
| 1. Should computer-flown ships fly to the sun to refuel? | Yes, as the last plan with code: D-05, D-06 |
| 2. What does the game-over screen say? | Two lines, by place: D-04 |
| 3. A clearer warning before burning? | Yes, "Cabin overheating" at half of the gauge, not at 90 %: D-01 |
| 4. Are the first-use hints right? | Yes, and the FUEL hint is added: D-07; the ALT hint looks at the planet only: D-08 |
| 5. How does the player see that fuel is scooped? | The text stays for as long as fuel flows, and the indicator is drawn: D-02, D-03 |

**Nothing new needs the owner.** One thing to know, because it can look like a bug: a large courier that flies to the sun with escorts loses them there. They burn, it refuels and leaves alone. Oolite does the same; it happens in about one of a hundred such flights.
