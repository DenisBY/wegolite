# Feature Research: v2.5 Sun, Planet and Pod

**Domain:** Faithful browser port of Oolite's stellar hazards (planet and sun collision, sun heat, atmospheric friction, Heat Shielding, sun skimming, the close-range sun) and its escape pod loop (player ejection, rescue and insurance; NPC capsules the player can scoop)
**Milestone:** v2.5 Sun, Planet and Pod (subsequent milestone; v2.3-v2.4 already ship the damage ledger and one kill path, debris, NPC fire, ship and station collisions, equipment damage, the player death path, Fuel Scoops with cargo scooping and jettison, legal status, bounties, fines, the combat rating, the priority AI for traders, pirates and police, NPC docking and landing, and save format 7)
**Researched:** 2026-12-13
**Confidence:** HIGH for every behaviour cited to an Oolite source line: read directly from the local checkout `/home/opencode/git/oolite`, whose HEAD is the pin `7437f22` (`third_party/oolite/pin.json`). MEDIUM for "derived" arithmetic (marked) and for behaviour whose on-screen result was not observed in a running Oolite (marked). LOW only where flagged.

## How to read this file

- **Source of truth.** Every finding comes from the Oolite checkout and the Wegolite code. No library documentation or web search was needed, so the research-plan / Context7 seam was not used (it has no provider for a local primary source; `classify-confidence` rates web and Context7 providers only). Confidence above is assigned by source type: primary source line = HIGH, arithmetic from those lines = MEDIUM.
- **Path shorthand.** `E/` = `src/Core/Entities/`. `Cfg/` = `Resources/Config/`. `PAI` = `Resources/Scripts/oolite-priorityai.js`. `AI/x` = `Resources/AIs/oolite-x.js`. `Univ` = `src/Core/Universe.m`. `CR` = `src/Core/CollisionRegion.m`. `Ctl` = `E/PlayerEntityControls.m`. `Con` = `E/PlayerEntityContracts.m`. `Chr` = `src/Core/OOCharacter.m`. Wegolite paths are relative to the repository root.
- **Units.** Oolite credits are deci-credits internally (`credits += 10 * bounty`); "Cr" below is the displayed credit. Fuel is in tenths of a light year (max 70, `E/PlayerEntity.h:282`). Speeds are m/s (Cobra Mk III `max_flight_speed` 350, `Cfg/shipdata.plist`, `oolite_template_cobra3`). Wegolite steps at 1/120 s; every Oolite constant below is a per-second rate.
- **Complexity.** LOW (data plus a few lines), MEDIUM (a subsystem with several rules), HIGH (new entity type, new AI tree, snapshot or save change, or a long tail of rules).
- **Fidelity rule.** Oolite is the default; each divergence named below needs a `FIDELITY.md` row and reviewer agreement (AGENTS.md).

## 0. Findings that shape the roadmap

1. **Planet and sun contact is a plain sphere test and an instant kill.** A ship whose centre is closer than `r_ship + R_body` to the planet or sun centre is destroyed outright: `manageCollisions` calls `getDestroyedBy:ent damageType:kOODamageTypeHitASun / kOODamageTypeHitAPlanet` for any stellar object in the colliding list (`E/ShipEntity.m:10992-11017`), with no shield, energy or bounce step. The region test is `dist2 < (r1 + r2)^2` (`CR:296-357`); a ship never tests its octree against a stellar body (`E/ShipEntity.m:1989-1998`: the octree branch runs only when the other is a ship, otherwise "default ... YES they've collided"). The only exemption is a ship in `BEHAVIOUR_LAND_ON_PLANET`, and only when the planet is the pair's first entity (`E/OOPlanetEntity.m:700-711`); see Pitfall P-1. This is much simpler than the deferred todo assumed (it planned a bounce or shield cost).
2. **Heat is slow at the sun and fast in the atmosphere.** Sun heat pulls the cabin toward `1250 * R^2 / d^2` at `0.00175 / insulation` per second (`E/PlayerEntity.m:2627-2675`), a time constant of about 571 s; air friction adds `speed * 0.5 * airFactor / insulation` per second (`:2470-2477`, `:2665`), up to 175 per second at full Cobra speed at the surface. Derived (MEDIUM): from 60 the cabin reaches 256 in about 145 s at the fuel-skim distance (1.155 R) but in about 1.3 s at full speed at the planet's surface. Over 256 the ship loses `delta_t * T` per second, shields first (`:2674-2675`, `:5755-5783`): about 256 per second, which kills a Cobra (2 x 128 shields + 256 energy) in about 2 s.
3. **The escape pod is pure Oolite bookkeeping: no cash, no new ship.** Ejecting keeps the ship, every other piece of equipment (damaged items stay damaged), missiles, fuel and credits; it removes one `EQ_ESCAPE_POD`, all cargo in the hold, and the legal status, and adds 12 h + 0..127 x 1.5 h to the clock (`E/PlayerEntity.m:5806-5916`). After a fixed 10 s the old hull explodes and the player docks at the main station (`:2678-2738`). The existing Key Decision row "Escape pod and insurance follow Oolite: ship and equipment kept, cargo and legal status wiped, clock advanced, no cash payout" (`.planning/PROJECT.md:246`) matches the source. "Replacement ship on insurance" in the milestone text is flavour (the equipment text: "purchase includes comprehensive insurance for your ship and systems", `Cfg/equipment.plist:55`), not a mechanic.
4. **NPC capsules need four things Wegolite does not have yet:** a per-ship "carries a pod" flag (`has_escape_pod` is not compiled, FIDELITY row at `FIDELITY.md:239`), a crew character per piloted ship (the populator's crew is a recorded cut, `src/sim/world/population/traders.ts:258-259`), a capsule entity that is both an AI ship (Oolite's shuttle AI, `AI/shuttleAI.js:31-98`) and scoopable cargo (`CLASS_CARGO`, commodity `slaves` x 1), and the escape-capsule model (not vendored). This is the milestone's largest item; it should be its own phase after the player pod.
5. **What a scooped capsule pays is decided at docking, not at the scoop,** by `processEscapePods` (`Con:61-145`): insurance `insuranceCredits` Cr, or a capture bounty of `(5 + government) * legalStatus / 10` Cr, or a mix with a random choice, or one tonne of Slaves. The scoop itself only shows "You rescued ...", "You captured ..." or "You captured a slave." (`E/ShipEntity.m:11314-11330`, `Cfg/descriptions.plist:542-544`).
6. **The sun-proximity tripwire fires on the first sun-heat change** (`tests/guards/sun-proximity-tripwire.test.ts`, todo `2026-11-30-sun-close-range-corona-geometry`). Sun heat, sun skimming and the close-range sun geometry therefore land in one phase, or the tripwire's retirement is recorded with the heat change.
7. **The CT first-use hint text is now false.** `src/app/hints.ts:165-167` says "hits past the shields heat it" with the comment "No sun in Wegolite (D-06)". Sun and air heat make it incomplete; its text must change with the heat phase (Wegolite-only text, a hint row, not a FIDELITY row).

## Feature Landscape

### Table Stakes (the milestone's target features; Oolite does them, players of Oolite expect them)

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| TS-1 | Player and NPC ships are destroyed on contact with the planet | Flying through the planet is the most visible flight gap (todo `2026-11-10-add-planet-and-sun-collision`) | LOW-MED | Sphere test `dist < r_ship + R_planet` (`CR:296-357`), kill with damage type "hit a planet" (`E/ShipEntity.m:11006-11007`, `src/Core/Tables/OOShipDamageType.tbl:5`); landing ships exempt (P-1). The planet and sun are already chain bodies of the collision prefilter (`src/sim/npc/collision-chain.ts:49-53`) but not colliders. Player: through the one death path (DEATH-01), game over. NPC: through the one kill path, credited to nobody, explodes with debris. |
| TS-2 | Same for the sun | Same | LOW | Same code path, damage type "hit a sun" (`E/ShipEntity.m:11007`, `OOShipDamageType.tbl:6`); the sun `canCollide` is YES (`E/OOSunEntity.m:221-224`). Collision radius is the sun's radius; the drawn disc fan is larger than the limb (see TS-7), as in Oolite. |
| TS-3 | Sun heat raises the cabin temperature; overheating damages and kills | Core Oolite hazard; makes the CT gauge meaningful | MEDIUM | Formula in section 2. Replaces `EXTERNAL_TEMPERATURE = 0` (`src/sim/combat/constants.ts`, Key Decision D-05, `.planning/PROJECT.md:305`) with `1250 * R^2 / d^2`; the cooling kernel in `src/sim/combat/shields.ts:216-245` already has Oolite's cooling branch. Heat death goes through the death path with damage type "heat damage". |
| TS-4 | Atmospheric friction heats the cabin low over the planet | Oolite's planetary hazard; pairs with TS-1 | MEDIUM | Air factor `clamp01(1 - (d - R) / 5000)` inside 5,000 m of the surface (`E/OOPlanetEntity.m:510-588`); heating `speed * 0.5 * factor / insulation` per second (`E/PlayerEntity.m:2470-2477`, `:2665`). Player only: NPCs have no air term (`E/ShipEntity.m:2230-2272`). Every core main planet has an atmosphere (`has_atmosphere` default YES, `Univ:1306`). |
| TS-5 | External Heat Shielding at F3 | Oolite sells it to every ship (`available_to_all`) | LOW-MED | `Cfg/equipment.plist:417-428`: tech level index 4, 15000 deci = 1,500 Cr, `oolite_heat_insulation_strength` 1.0. Player insulation is 1.0 (`E/PlayerEntity.m:1531`); the equipment script adds 1.0 when the item is enabled and removes it when damaged or removed (`Resources/Scripts/oolite-equipment-control.js:229-239`). Insulation divides every heat term, doubles the heat threshold and also halves energy-damage heating (`E/PlayerEntity.m:5673`). Compiled already (`src/content/generated/equipment.json`, key `EQ_HEAT_SHIELD`); needs the F3 list, single-instance, damageable and save allow-lists (`src/sim/player/outfitting.ts:84-131`). In the Cobra's `optional_equipment` (`Cfg/shipyard.plist:203`). |
| TS-6 | Fuel Scoops skim fuel close to the sun | The other reason to fly near the sun; Fuel Scoops are already sold (Phase 24) | LOW | `E/PlayerEntity.m:2641-2651`: undamaged scoops, `R^2/d^2 > 0.75` (d < 1.1547 R), fuel < 70; `fuel_accumulator += dt * speed * 0.010 / fuelChargeRate` (rate 1.0, `E/ShipEntity.m:7002-7016`), one tenth of a LY per whole unit; message "Fuel scoop active." each tick as a 1 s countdown message (`Cfg/descriptions.plist:545`). Derived: 3.5 tenths per second at 350 m/s, a full tank from empty in 20 s. |
| TS-7 | The sun looks as in Oolite at close range | The skim zone (d < 1.155 R) and the heat zone (d < 3.54 R) are exactly where Wegolite's sphere-plus-plane sun is most wrong (RMS 70-86 green levels at 1.5-2 R) | MEDIUM-HIGH (render) | Port the three parts summarised in section 6 from the todo (rings pulled toward the eye, flat disc fan, star glare), retire the tripwire, rewrite FIDELITY E-230. Needs a close-range headless-Oolite capture for validation. |
| TS-8 | Escape Pod at F3 | Oolite sells it to the Cobra | LOW | `Cfg/equipment.plist:52-59`: tech level index 6, 10000 deci = 1,000 Cr; in the Cobra's `optional_equipment` (`Cfg/shipyard.plist:187`); damageable (default `damage_probability` 1.0, `src/Core/OOEquipmentType.m:247`), and a damaged pod does not count (`hasEscapePod` is `hasEquipmentItemProviding`, `E/ShipEntity.m:3613-3616`). Order in Oolite's list: right after Fuel Scoops (`Cfg/equipment.plist:43-59`). |
| TS-9 | The player ejects (double Escape) and rides the pod for 10 s | Oolite's survival mechanic; the key is already bound and does nothing (`src/input/keyboard.ts:73-76`) | MEDIUM-HIGH | Section 3. Touches input, flight state, the HUD (hidden), the camera, a drifting "doppelganger" Cobra that explodes, the hyperspace countdown, the clock, cargo, legal status. |
| TS-10 | Rescue at the main station | Completes TS-9 | MEDIUM | Ordinary docking (`enterDock:`, `docked`, `E/PlayerEntity.m:6297-6340`): energy and shields full, cabin 60, status screen; ship, equipment, credits, fuel, missiles kept; legal status 0; the docked save follows. |
| TS-11 | NPC ships launch escape capsules | Oolite's battles leave capsules; the AI already has the hooks (cut today) | HIGH | Section 4. Trigger on an energy hit, 25 % per qualifying hit; pod carriers by hull (table in section 4); abandoned hull becomes an unpowered cargo-class hulk; police and station defenders self-destruct 10 s later; the capsule is a 50 m/s ship flying the shuttle AI to the station or the planet. |
| TS-12 | The player scoops capsules and is paid on docking | The reward loop that gives TS-11 a point | MEDIUM | Section 5. Scoop messages, one tonne each in the hold, `processEscapePods` at docking with the four outcomes and their texts. |
| TS-13 | Triaged small todos | Owner triage 2026-12-13 | LOW each | ALT first-use hint (`.planning/todos/pending/2026-11-18-wire-the-hud-altitude-bar.md`, the bar is done); a render signal for a burnt-out wreck's explosion (`2026-12-02-burnt-out-wreck-visible-explosion.md`); the torus factor's nearest surface reads the live buoys (`2026-11-20-torus-nearest-surface-live-buoys.md`, Oolite takes the nearest live entity, `E/PlayerEntity.m:2917-2924`); drop the unused `SaveControllerDeps.syncEconomyProbe` (`src/app/game-session.ts:278`, `:309`). None needs new Oolite research. |

### Differentiators (Oolite does these; not in the target list, or they fall out of it; include only when cheap or forced)

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| NPC sun heat and heat death | Oolite heats every NPC near the sun (`E/ShipEntity.m:2230-2272`) and kills it at zero energy | MEDIUM | A new per-NPC temperature (hashed state). In ordinary Wegolite play no NPC goes near the sun, because NPC sun skimming is cut (`src/sim/ai/priority/conditions-route.ts:191-236`). Recommend: defer with a FIDELITY row and a tripwire on the first NPC sun-skim path; wrecks are unaffected either way (their insulation is 1e7, `Univ:5515`, so the sun term is below 1e-6 of their cooling; `src/sim/world/debris.ts:333-373` stays valid). |
| NPC sun skimming | Sun-skim traders refuel at the sun (`PAI:1957-2006`, `Univ:8062-8071` sets insulation `1000 / maxSpeed + 1`) | HIGH | Needs the NPC heat model, `behaviourSunskim`, and the insulation (cut E-321 today). A later milestone. |
| Police and station defenders self-destruct an abandoned hull after 10 s | Part of Oolite's ejection response (`PAI:5579-5589`, flag set in `AI/policeAI.js:37`, `AI/defenseShipAI.js:38`) | LOW once TS-11 exists | Recommend: include with TS-11 (it is the same response component, cut today as FIDELITY `FIDELITY.md:240`). |
| HUD fuel scoop status indicator | Oolite's `drawScoopStatus:` (`Cfg/hud.plist:60-62`, states from `E/PlayerEntity.m:4437-4450`, "active" while skimming or scooping) | LOW-MED | Absent in Wegolite even for cargo scooping (v2.4); a fidelity gap, not new to this milestone. Worth proposing to the owner because sun skimming makes "active" meaningful. |
| Atmosphere sky colour and fog | Inside the mesosphere Oolite tints the sky and fogs ships (`E/OOPlanetEntity.m:513-569`, `Univ:4527-4528`) | MEDIUM (render) | Visual only. Defer; record that the air heat ships without the sky change. |
| Heat and low-energy sparks | `throw_sparks` on heat damage and below 20 % energy (`E/ShipEntity.m:11689`, `:2275-2278`) | MEDIUM (render) | Defer. |
| Pirates and NPC scoopers take capsules as salvage | Falls out: a capsule is `CLASS_CARGO` with a commodity, so `conditionScannerContainsSalvageForGroup` matches it (`PAI:2339-2363`) | none extra | Accept as Oolite; police still never collect capsules in Wegolite because no police hull can scoop (`FIDELITY.md:348`, E-368). |
| Capsules call for help when attacked | Falls out: the shuttle AI sets `oolite_flag_sendsDistressCalls` (`AI/shuttleAI.js:35`), and police hearing it mark the attacker `bounty | 8` ("attacked innocent", `PAI:5975-5993`) | none extra | Uses the shipped LAW-xx distress path. |
| Shooting an abandoned hulk still pays | A hulk is excluded from the "cargo kill" reduction (`E/PlayerEntity.m:6071`), so its full bounty pays and it counts as a kill | none extra | Falls out of the existing bounty path once the hulk flag exists; worth a test. |

### Anti-Features (Oolite does these; do not port now)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Nova heat multipliers (`goneNova` x100, `willGoNova` x3, `E/PlayerEntity.m:2636-2640`, `E/ShipEntity.m:2240-2241`) | Present in the same lines as sun heat | No nova mission exists; dead code paths | Port the base formula only; note the multipliers in the constants ledger as not ported |
| Scripted rescue overrides: `escape_pod_rescue_time`, `escapePodSequenceOver`, a rescue in another system (`E/PlayerEntity.m:5824-5831`, `:2687-2711`) | Same function as the pod | OXP/script hooks; the code comment itself calls the other-system branch unused | Always the default clock draw and the local main station |
| Trumble reset on ejection (`E/PlayerEntity.m:5905-5907`) | Same function | No trumbles | Skip silently (no FIDELITY row needed beyond noting "no trumbles") |
| Player role memory loss (`clearRolesFromPlayer:` 0.1/0.25/0.5 by kills, `E/PlayerEntity.m:5896-5902`) | Same function | Wegolite has no player role weights (the AI's `playerRole` is the fixed assessment, v2.4 Q5) | FIDELITY row: no role weights to clear |
| Passenger capsules (`has_escape_pod` > 1 launches `n_pods - 1` passenger pods, `E/ShipEntity.m:10821-10845`) | Same function | `oo_unsignedIntForKey` of "yes"/"0.95" gives at most 1 for every core hull, so no core ship launches a passenger pod; passengers are out of scope | One crew capsule per abandoning ship |
| Character scripts and legacy scripts in `processEscapePods` (`Con:91-98`) | Same function | OXP hooks | Only the insurance/bounty/slave branches |
| "escape-pod-activation-immediate" user default (single press, `Ctl:1440`) | Accessibility | A hidden Oolite preference | Double press only; revisit with a settings screen |
| Assassination contracts and the `assassin-player` role (`PAI:2153-2158`, `E/PlayerEntity.m:4489-4490`) | Shooting capsules | Contracts and player roles are out of scope | Shooting a capsule falls to the existing law rules (distress) and the cargo-kill rule (no kill, bounty / 10 of 0) |
| Planetary shuttles (`launchShuttle`, `E/OOPlanetEntity.m:729-765`) and secondary planets/moons | Same AI file as the capsule | Shuttles are a later populator item (PROJECT.md Active); Wegolite systems have one planet | Port the shuttle AI tree for capsules only |
| Interstellar-space rules (government forced to 1, `Con:68-69`; "Life Support Failure!" when no station, `E/PlayerEntity.m:2729-2736`) | Same functions | No interstellar space; the main station cannot be destroyed | Keep a defensive game-over branch only if cheap; otherwise a FIDELITY note |
| Mass-dependent fuel charge rate (`MASS_DEPENDENT_FUEL_PRICES`, `E/ShipEntity.m:7004-7013`) | Fuel scoop formula | Rate is 1.0 for the player's own hull | Constant 1.0 |
| Sounds (`playEscapePodScooped`, scoop and heat sounds) | Feedback | Sound is a later milestone | None |

## 2. Heat: exact Oolite behaviour (TS-3, TS-4, TS-5)

All in `doBookkeeping:` (`E/PlayerEntity.m:2460-2676`), which runs every update in flight and in the escape sequence's autopilot update (`:3222-3227`), never while docked.

**Constants.** `SUN_TEMPERATURE` 1250, `SHIP_INSULATION_FACTOR` 0.00175, `SHIP_COOLING_FACTOR` 0.1, `SHIP_MAX_CABIN_TEMP` 256, `SHIP_MIN_CABIN_TEMP` 60 (`E/ShipEntity.h:63-74`); `ATMOSPHERE_DEPTH` 500 m (`E/OOStellarBody.h:48`); `kMesosphere` = 10 x 500 = 5,000 m (`E/OOPlanetEntity.m:82`).

**External temperature (sun).** `alt1 = R_sun^2 / d^2` with `d^2` the squared distance from the player to the sun's centre (`zero_distance`, `Entity.m:858`); `external_temp = 1250 * alt1` (`E/PlayerEntity.m:2629-2634`). No sun means 0.

**Air factor (planet).** Computed in the planet's own update (`E/OOPlanetEntity.m:510-588`), gated on the camera being inside the mesopause (`cam_zero_distance < (5000 + R)^2`, `:189`, `:513`) and on the camera altitude fraction `alt = (camDist - R) / 5000` being in (0, 1] (`:515`, `:521`); the value written is from the ship's own altitude: `airResistanceFactor = clamp01(1 - (shipDist - R) / 5000)` (`:516`, `:568`), and 0 once the camera leaves the mesopause (`:584-587`). The player then takes `air_friction = 0.5 * airResistanceFactor`, forced to 0 below 0.005 (`E/PlayerEntity.m:2470-2477`). With Wegolite's cockpit camera at the ship, camera and ship altitude coincide (MEDIUM: the external-view split is irrelevant while Wegolite has no external view).

**Cabin step (per update, `dt` seconds, insulation `ins`, threshold `100 * ins`; `E/PlayerEntity.m:2656-2676`):**
1. Skipped entirely in `STATUS_ESCAPE_SEQUENCE` and `STATUS_ENTERING_WITCHSPACE` (`:2657-2658`).
2. `T += speed * air_friction * dt / ins` (always, `:2665`).
3. If `ext > 100 * ins` and `ext > T`: `T += (ext - T) * 0.00175 * dt / ins` (`:2667-2668`).
4. Else, if `T > 60`: `T += (ext - 100 * ins - T) * 0.1 * dt / ins` (`:2669-2672`). **No clamp at 60 for the player** (the NPC branch clamps, `E/ShipEntity.m:2262-2263`); Wegolite already ports this quirk (`.planning/PROJECT.md:305`).
5. If `T > 256`: `takeHeatDamage(dt * T)` (`:2674-2675`).

**Heat damage (`E/PlayerEntity.m:5755-5783`, `E/ShipEntity.m:11678-11705`).** Half to each shield; the overflow from each goes to energy; `throw_sparks`; at energy <= 0 `getDestroyedBy:nil damageType:kOODamageTypeHeat`; below 25 % energy the "energy low" event. No internal (equipment) damage from heat.

**Docked.** `ship_temperature = 60` on docking (`E/PlayerEntity.m:6325`) and on launch setup (`:1803`).

**Energy-damage heat already in Wegolite** (`src/sim/combat/shields.ts:148-180`) divides by insulation, so the heat shield halves it too (`E/PlayerEntity.m:5669-5676`).

**Derived numbers for requirements and tests (MEDIUM, arithmetic from the lines above):**

| Quantity | Insulation 1 (no shield) | Insulation 2 (Heat Shielding) |
|----------|--------------------------|-------------------------------|
| Sun heating starts (ext > 100 x ins) | d < sqrt(12.5) R = 3.536 R | d < 2.5 R |
| Fuel skim zone (alt1 > 0.75) | d < 1.1547 R | same |
| 60 to 256 at the skim edge (ext 937.5) | about 145 s | about 290 s |
| 60 to 256 at the sun's surface (ext 1250) | about 103 s | about 210 s |
| Atmosphere, full speed 350 m/s, at the surface | about 1.3 s (net +159/s at 60) | about 2.8 s |
| Lowest altitude that never overheats at full speed (equilibrium T = 256) | about 3,980 m | about 2,230 m |
| Time from 256 to death once over (Cobra, full shields and banks) | about 2 s (about 256 per second against 128 + 128 + 256) | same |

**HUD and messages.** The CT bar (`drawCabinTempBar:`, `Cfg/hud.plist:158-160`) and the heat alert flag at heat level > 0.9 are already ported (`.planning/PROJECT.md:337`). Oolite has no text message for heat; the only feedback is the bar, the condition light and the energy-low warning.

**NPC branch for reference (`E/ShipEntity.m:2230-2272`).** Sun term only (no air), `d^2` from the NPC itself, the same threshold and rates, the cooling clamp at 60, heat damage `dt * T` straight to energy (`E/ShipEntity.m:11678-11705`, no shields first). NPC insulation is `heat_insulation` from shipdata or 2.0 with a heat shield, else 1.0 (`E/ShipEntity.m:697`); escorts take the leader's if higher (`:1759-1760`).

## 3. Player escape pod: exact Oolite behaviour (TS-8, TS-9, TS-10)

**Key.** `key_launch_escapepod` = 27, Escape (`Cfg/keyconfig.plist:55`, `Ctl:415`). Polled inside `pollFlightControls:` only (`Ctl:658-663`), so in `STATUS_IN_FLIGHT` and `STATUS_WITCHSPACE_COUNTDOWN`, not docked, docking, launching, on autopilot, or dead; inside the `!paused` branch (`Ctl:1099`) [Correction, Phase 31 research, Finding 5: eject is polled on a flight view only, never on F5 to F8 or while paused]. Requires `hasEscapePod` (an undamaged pod, `Ctl:1439`). The first press arms it for `KEY_REPEAT_INTERVAL` 0.20 s (`E/PlayerEntity.h:311`); a second press inside that window launches; a second press after it disarms (`Ctl:1443-1462`). Wegolite already has the double-press binding (INPUT-01) with no command behind it (`src/input/keyboard.ts:73-76`).

**`launchEscapeCapsule` (`E/PlayerEntity.m:5806-5916`), in order:**
1. View forward; clear an in-flight GUI screen (`:5811-5813`).
2. Clock: `+ 43200 + 5400 * (ranrot & 127)` seconds, that is 12 h to 12 h + 190.5 h (8.44 days at most) (`:5830`). Wegolite adds to `clockSeconds` directly (as jumps and the docking computer do, `src/sim/flight/step.ts:488`, `src/sim/dock/computer.ts:98`); the draw needs a keyed deterministic stream.
3. Docking clearance "not required" (`:5832`); speed capped at max (`:5833`).
4. The **doppelganger**: a fresh copy of the player's hull at the player's pose, velocity `v_forward * flightSpeed`, speed 0, thrust 0 (drifts), roll `0.2 * (rand - 0.5)`, scan class neutral, the null AI, the player's temperature (`:5785-5804`, `:5835-5844`).
5. Status `STATUS_ESCAPE_SEQUENCE` (`:5847`); the player moves down by the hull height and back by half its depth (`:5849-5853`), takes the escape capsule's mesh (`:5856-5860`), and gets velocity `doppelganger velocity + 15 * v_up - 90 * v_forward`, with pitch, roll, speed and thrust 0 (`:5865-5880`).
6. Remove **one** `EQ_ESCAPE_POD` (`:5883`).
7. Dock target: the main station of this system (`:5886-5888`).
8. Legal status 0, reason "escape pod" (`:5893-5894`; again at the end, `:2682-2683`, "could have changed if a previously launched missile hit a clean NPC").
9. Player roles partly forgotten (anti-feature); trumbles reset (anti-feature).
10. **All cargo removed** (`cargo removeAllObjects`, `:5910`). In flight the hold is the pods (Wegolite since Phase 24: "the hold kept as pods in flight"), so the whole cargo is lost.
11. `energy = 25`; message "Escape sequence active." for 4.5 s (`:5912-5913`, `Cfg/descriptions.plist:538`); shot timers reset (`:5914-5922`).

**During the sequence.** The player cannot collide (`canCollide` NO, `E/PlayerEntity.m:2242-2255`) and takes no damage (`:5609-5610`); no flight controls are polled (`Ctl:658-690`); the HUD is not drawn (`Univ:4717-4722`), but messages still are (`Univ:4736`); the update is the autopilot path (behaviour, velocity, bookkeeping, `E/PlayerEntity.m:2419-2421`, `:3222-3227`), and the cabin step is skipped (`:2658`). The forward view looks along the ship's old heading, where the drifting hull is ahead and pulling away at about 90 m/s relative (MEDIUM: derived from the launch vector, not captured). A hyperspace countdown in progress stops, because its update is gated on `STATUS_WITCHSPACE_COUNTDOWN` (`:2434-2437`); Wegolite must clear it through its one owner `clearHyperspaceAttempt`.

**End (`E/PlayerEntity.m:2678-2738`), when `shot_time > ESCAPE_SEQUENCE_TIME` (10 s, `E/PlayerEntity.h:304`):** legal status 0 again; thrust restored; if the dock target is a station, the doppelganger explodes (`becomeExplosion`, ordinary debris rules), the player's own mesh returns, the view is forward, and `enterDock:` runs (the docking tunnel, then `docked`, `:6297-6395`). Otherwise game over with "Life Support Failure!" (`Cfg/descriptions.plist:1990`), unreachable in Wegolite.

**After docking (`docked`, `E/PlayerEntity.m:6297-6395`).** Shields and energy to maximum, cabin 60 (`:6320-6325`), escape-pod report (empty for the player), market/contraband checks, fines (none: legal status is 0, `getFined` returns at once, `:10450-10453`), the status screen. Nothing else changes: credits, kills and rating, fuel, missiles, lasers and the remaining equipment, damaged items included, are untouched. There is no payout and no charge. No special "rescued" message.

**Requirement-ready facts.** Pod price 1,000 Cr, TL index 6; eject only with an undamaged pod; 10 s ride; clock +43,200 to +729,000 s in steps of 5,400; cargo emptied; legal status Clean; one pod consumed; arrival docked at the main station with full shields and energy.

## 4. NPC escape capsules: exact Oolite behaviour (TS-11)

**Who carries a pod.** `has_escape_pod` is a fuzzy boolean drawn once at spawn (`E/ShipEntity.m:340-341`; Wegolite already draws `has_scoop` the same way, `npcHasScoop`, `src/sim/world/view-impl.ts:1104-1110`). Resolved through `like_ship` for the 29 Wegolite records (`Cfg/shipdata.plist`; script over the plist, HIGH):

| Probability | Records |
|-------------|---------|
| yes (1.0) | boa-mk2, boa-mk2-pirate, python-trader, viper, viper-interceptor, viper-pursuit |
| 0.95 | anaconda, anaconda-pirate, cobra3-trader, cobra3-alternate |
| 0.85 | cobra3-pirate |
| 0.75 | boa, boa-pirate, python, python-blackdog |
| 0.25 | ferdelance |
| none | adder, asp, cobramk1, cobramk1-alt, gecko, krait, mamba, mamba-escort, moray, morayMED, shuttle, sidewinder, sidewinder-escort |

**Trigger (`E/ShipEntity.m:11564-11573`).** Only in `takeEnergyDamage:` (laser hits; not scrape, heat or planet), only when the ship survives the hit (energy > 0), and only when `energy < maxEnergy / 8` or (`energy < 64` and `energy < 2 x this hit`), with an undamaged pod, at 25 % (`(ranrot & 3) == 0`) per qualifying hit.

**`abandonShip` (`E/ShipEntity.m:11576-11638`).** Launches the capsule; then, for an NPC: removes every pod item, the null AI, behaviour idle, frustration 0, scan class `CLASS_CARGO` ("we're unmanned now"), `thrust = min(thrust / 2, 5)`, desired speed 0, leaves its group, drops its owner, frees its escorts (each escort leaves the group and owns itself). `launchEscapeCapsule` marks the hull a hulk (`:10838`). The priority AI's `shipLaunchedEscapePod` response sends the comms key `oolite_eject` (no text exists for it in core, so nothing is shown) and, for police and station defenders, explodes the hull 10 s later (`PAI:5579-5589`).

**The capsule (`E/ShipEntity.m:10808-10847`, `:2047-2072`, `:10907-10961`).** The crew's legal status becomes `shipBounty | crewLegalStatus` (`:10829-10833`). A ship of role `escape-capsule` (`Cfg/shipdata.plist` template, `like_ship` at `:4414-4417`): energy 25, max speed 50, thrust 5, pitch and roll 0.5, `CLASS_CARGO`, model `oolite_escape_capsule.dat` with diffuse, normal and specular maps (`Cfg/shipdata.plist:2085-2131`). Temperature: a random fraction up to 0.9 of the parent's (`:7567-7582`). Contents: commodity `slaves`, amount 1 (`:2064`). AI: `oolite-shuttleAI.js` (`:2066`). Ejected like jettisoned cargo through `dumpItem:` at 100 m/s from the aft eject position, oriented away from the ship (`:10920`, `:10958-10961`). Wegolite already has `dumpItem` for cargo jettison (Phase 24).

**The capsule's AI (`AI/shuttleAI.js:31-98`).** Distress calls on; planetary landing allowed; comms role `escapepod`; friendly to `oolite-pirate-victim`. Priorities: in combat, flee; a hostile station nearby, leave; a selected station: dock if nearby, else approach; a selected planet: land if near, else approach; interstellar: jump (n/a); otherwise `configurationSelectShuttleDestination` (`PAI`, the function at `configurationSelectShuttleDestination`): a random friendly slow-enough station or the planet more than `collisionRadius + 10 km` away, preferring those within 5 planet radii. Every building block exists in Wegolite except `configurationSelectShuttleDestination` (checked: `conditionHasSelectedPlanet`, `conditionHasSelectedStation`, `conditionSelectedStationNearby`, `behaviourDockWithStation`, `behaviourFleeCombat`, `behaviourLandOnPlanet`, `behaviourLeaveVicinityOfDestination`, `conditionHostileStationNearby` are all in `src/sim/ai/priority/`). A capsule that docks or lands is removed like any departing NPC.

**Crew characters (`Chr:149-293`).** Every piloted ship gets one character at spawn with its spawn role: `Univ:2643-2647` (the populator's `addShips`), `E/StationEntity.m:1253`, `:1346`, `:1582` and the other station launches, `E/ShipEntity.m:1716-1718` (escorts, the escort role). `basicSetUp` (`Chr:149-217`), seeded by the character's own seed: name `%R %R` or human `%R nom`, description "a [species] from [planet]" (`Cfg/descriptions.plist:2122`); a random legal status driven by the origin system's government (`criminalTendency = government ^ 7`); if clean, insurance 0/125/250/500 Cr weighted toward 0 (`gen & gen & 3`). `castInRole` (`Chr:219-293`) then overrides by role prefix:

| Role prefix | Legal status | Insurance |
|-------------|--------------|-----------|
| `pirate` | `(8 | (seed.a & seed.b)) & 0x7f` (8 to 127) | kept from `basicSetUp` (so a pirate can have both) |
| `trader` | 0 | 0, 125, 250 or 500 (uniform, `gen & 3`) |
| `hunter` | 0 | 500 one time in four, else kept from `basicSetUp` |
| `police` | 0 | 125 |
| `miner` | 0 | 25 |
| other (escorts and so on) | `basicSetUp`'s | `basicSetUp`'s |

Quirk (P-6): `castInRole`'s insurance draws come from the global description RNG after `basicSetUp` restored it (`Chr:215-216`), not from the character's seed.

## 5. Scooping a capsule and the docking payout (TS-12)

**Scoop.** A capsule is scooped like any cargo pod (`canScoop`, underside for the player, `E/ShipEntity.m` at `canScoop:`), occupies one hold slot, and shows, per crew member, for 4.5 s (`E/ShipEntity.m:11314-11330`, `Cfg/descriptions.plist:542-544`): legal status > 0: "You captured [characterName]."; else insurance > 0: "You rescued [characterName]."; else: "You captured a slave." Jettisoning it (`D`) ejects it again with its crew (it is an ordinary hold entry).

**Docking (`Con:61-145`, called first in `docked`, before the hold is unloaded and before the contraband check, `E/PlayerEntity.m:6333-6346`).** Every hold entry with a crew is removed from the hold (its `slaves` x 1 is not unloaded); `government` is the system's (0 Anarchy .. 7 Corporate). Per rescued character, with `reward = (5 + government) * legalStatus` deci-credits and `insurance = 10 * insuranceCredits` deci-credits:

| Character | Outcome | Credits | Text (`Cfg/descriptions.plist:2126-2136`) |
|-----------|---------|---------|------------------------------------------|
| insurance and legal status | if `government > (ranrot & 7)` or `reward >= insurance`: bounty | `+reward` | `capture-reward-for-@@-@-credits-@-alt` (one of two lines, picked at random) |
| | else: insurance less the bribe | `+(insurance - reward)` | `rescue-reward-for-@@-@-credits-@-alt` (one of two lines) |
| insurance only | insurance | `+insurance` | "For rescuing %@, %@, their insurance pays %@ ₢." |
| legal status only | capture bounty | `+reward` | "For capturing %@, %@, you're paid a bounty of %@ ₢." |
| neither | one tonne of Slaves added to the hold manifest | 0 | none |

Examples (derived, MEDIUM): a trader insured for 250 pays 250 Cr; a pirate of legal status 50 caught in an Anarchy pays 25 Cr, in a Corporate State 60 Cr (compare 50 Cr for killing him, `E/PlayerEntity.m:6062`). The lines go into the docking report shown on arrival (`addMessageToReport`, `:6334`), the channel the docking fine already uses in Oolite (`:10471`). Slaves are legal to import and illegal to export (`Cfg/trade-goods.plist:61-74`, `legality_export` 1), so a slave from a capsule is no problem on docking but marks the player on the next launch with it aboard, through the shipped contraband rule.

**Shooting a capsule.** A capsule is cargo with a commodity and not a hulk, so killing it awards bounty / 10 (its own bounty is 0) and no kill (`E/PlayerEntity.m:6071-6078`); the capsule's distress call brings the police "attacked innocent" mark (`PAI:5975-5993`).

## 6. Close-range sun geometry (TS-7), summarised from the todo

From `.planning/todos/pending/2026-11-30-sun-close-range-corona-geometry.md` (not re-derived):

1. **Rings pulled toward the eye.** Oolite places ring `j`'s vertices at lateral radius `r * rm` and `z = -r^2 rm^2 / z_distance` in the billboard frame (`E/OOSunEntity.m:438-545`), so ring `rho` (in sun radii, eye at `d`) appears at `atan(rho d / (d^2 - rho^2))`; Wegolite's eye-facing plane shows it at `atan(rho / d)`. A ring with `rho > d` lies behind the eye; Oolite's guard for that is commented out (`:440`). Decide the behind-the-eye case.
2. **The disc is a flat fan,** opaque with blending off, out to ring 0 (`E/OOSunEntity.m:395-409`): edge at `atan(d / (d^2 - 1))`, not the sphere's `asin(1/d)`.
3. **Star glare.** A full-screen quad in the disc colour with alpha `0.005 * (1 - alt / corona)^2`, `alt` the eye's height above the surface and `corona = 16 * corona_flare * R` (`E/OOSunEntity.m:584-614`, drawn after `drawDirectVisionSunGlare` at `Univ:4663-4664`); in Lave below 0.456 R of altitude. It can reuse the overlay of plan 22.3-16 (`src/render/bodies/sun-glare.ts`).
4. Measured gap today (todo tables): RMS 70-86 green levels at 1.5-2 R, 20 at 7 R; at 2 R Wegolite shows a thin faint rim where Oolite shows a bright band about 11 deg wide (Lave).
5. Validation needs a new close-range headless-Oolite capture at 2, 3 and 4 R (on and off axis) and one inside the glare altitude (`tools/oolite-reference/run-remote.sh`), replayed by ray angle, not pixel distance. Notes for the port: build the billboard basis as `OOMatrixForBillboard` does (the `lookAt` pole flip), and keep the placement-before-update order in `src/render/sync.ts:119-121`.

## 7. Quirks and pitfalls for requirements (P-1 to P-6)

- **P-1 Landing exemption depends on pair order.** `OOPlanetEntity checkCloseCollisionWith:` exempts a landing ship (`E/OOPlanetEntity.m:700-711`), but when the ship is the pair's first entity `ShipEntity checkCloseCollisionWith:` answers YES for any non-ship (`E/ShipEntity.m:1996-1998`), and the region loop calls `e1`'s test only (`CR:332-342`). Which entity is `e1` follows the collision chain order. Recommend: exempt a landing ship whatever the order, with a FIDELITY row, because Wegolite's landing completes at `distance + r < R` (inside the collision sphere) and would otherwise always kill; confirm in phase research whether Oolite's own landers die (MEDIUM).
- **P-2 Player cooling is unclamped; NPC cooling clamps at 60** (`E/PlayerEntity.m:2669-2672` against `E/ShipEntity.m:2259-2264`). Already ported for the player; keep it when the sun term is added.
- **P-3 Heat damage is per update `dt * T`,** so the kill time depends on the update rate only through the integration; at 1/120 s the per-tick drain is about 2.1. Test at the tick, not by a per-second constant.
- **P-4 The escape sequence skips the cabin step and collisions** (`E/PlayerEntity.m:2658`, `:2249`): the pod cannot burn up or hit the planet, even if ejected inside the atmosphere or near the sun.
- **P-5 Two legal resets.** Legal status is set to 0 at launch and again at the end of the 10 s (`E/PlayerEntity.m:5893`, `:2682`), because a missile already in flight can still mark the player. Wegolite has no player missiles in flight yet, but the second reset is cheap and keeps the rule.
- **P-6 Character RNG.** `basicSetUp` restores the global RNG before `castInRole` draws the insurance (`Chr:215-216`, then `Chr:234`, `:251`, `:265`), so a role's insurance is not a function of the character seed. Wegolite needs a keyed stream per ship for both draws; record the divergence (the distribution is unchanged).

## Feature Dependencies

```
[Planet/sun collision TS-1/TS-2]
    └──requires──> collision stage + chain bodies (shipped, src/sim/combat/collide.ts, src/sim/npc/collision-chain.ts)
    └──requires──> one kill path (NPC, credits nobody) and one death path (player, DEATH-01)
    └──requires──> landing exemption (src/sim/npc/behaviours/land.ts, departure removal)

[Sun heat TS-3] ──triggers──> sun-proximity tripwire ──requires──> [Close-range sun TS-7]
    └──requires──> cabin model (src/sim/combat/shields.ts, D-05 constant)
    └──requires──> heat death through the death path
[Air friction TS-4] ──shares──> cabin step of TS-3
[Heat Shielding TS-5] ──modifies──> TS-3, TS-4 (insulation) and energy-damage heat
    └──requires──> F3 lists, damageable list, save allow-list (outfitting.ts, save format 7)
[Sun skimming TS-6] ──requires──> Fuel Scoops (shipped, Phase 24); shares the sun distance of TS-3
[CT hint text] ──must change with──> TS-3/TS-4

[Escape Pod purchase TS-8] ──enables──> [Eject TS-9] ──ends in──> [Rescue TS-10]
    TS-9 └──requires──> Escape double press (shipped INPUT-01), clearHyperspaceAttempt,
                         hold-as-pods (Phase 24), legal status (LAW), clock, kill path (doppelganger explosion),
                         HUD hide, Cobra exterior model in the scene
    TS-10 └──requires──> docking (enterDock/docked), docked save (format 7)

[NPC crew characters] ──required by──> [NPC capsules TS-11] ──required by──> [Capsule scoop and payout TS-12]
    TS-11 └──requires──> has_escape_pod compiled (content build), escape-capsule record + vendored model (ASSETS/NOTICE),
                          shuttle AI tree (one new configuration), hulk state, response standard_shipLaunchedEscapePod un-cut,
                          NPC equipment view for EQ_ESCAPE_POD (view-impl.ts), snapshot fields
    TS-12 └──requires──> cargo scoop (shipped), docking report channel (as the docking fine), contraband check order
TS-11 ──enables (free)──> pirate salvage of capsules, capsule distress calls, hulk bounty

[Burnt-out wreck explosion] [Torus live buoys] [ALT hint] [syncEconomyProbe] ── independent
```

### Dependency Notes

- **TS-3 requires TS-7 (or a recorded retirement):** the tripwire `tests/guards/sun-proximity-tripwire.test.ts` fails on the first non-zero `EXTERNAL_TEMPERATURE`, a reader outside `shields.ts`, or a sun-heat token in `src`; the owner tied the corona port to the first sun gameplay.
- **TS-1 requires the landing exemption:** `land.ts` lands a ship at `distance + collision radius < planet radius` with "no planet collision system"; with a collider, the landing ship would be killed first unless exempt (Oolite exempts `BEHAVIOUR_LAND_ON_PLANET`, `E/OOPlanetEntity.m:700-711`). Planet-launched pirates start 250 m above the surface (`Resources/Scripts/oolite-populator.js:2442-2448`, `src/sim/world/population/repop-places.ts:43-49`), above every Wegolite hull's collision radius (largest 86.3 m, anaconda), so they do not hit the planet at birth (checked against `src/content/generated/ships-npc.json`).
- **TS-11 requires NPC crew:** a capsule's whole value (name, insurance, legal status) is the character; without crew Oolite launches no pod (`if (crew)`, `E/ShipEntity.m:10827`). The character name needs Oolite's `%R` and `nom` expansions with the character seed (`Chr:167-181`); Wegolite has no name generator yet (none found under `src/`), so this is a sub-feature with its own research.
- **TS-12 requires the payout before the contraband check:** Oolite processes pods first, so captured slaves are in the manifest when the import check runs (they are legal to import), and the crewed pods never reach the market as Slaves.
- **TS-9 conflicts with an in-flight save:** none exists since format 7 (docked only), so the pod ride never needs persisting; the rescued, docked state is saved as usual.
- **NPC heat (differentiator) conflicts with nothing today** but would fire on NPC sun-skim traders if skimming were enabled later; keep it behind a tripwire.

## MVP Definition

### Launch With (v2.5)

- [ ] TS-1, TS-2: planet and sun contact kills player and NPCs: the most visible gap, and it is cheap.
- [ ] TS-3, TS-4, TS-5, TS-6: one cabin-step port (sun, air, insulation), Heat Shielding at F3, sun skimming: they share one formula block and one constants ledger.
- [ ] TS-7: close-range sun, forced by the tripwire, in the same phase as TS-3.
- [ ] TS-8, TS-9, TS-10: the player pod loop end to end.
- [ ] TS-11, TS-12: NPC capsules and the payout, with the police self-destruct response.
- [ ] TS-13: the four triaged small todos.
- [ ] CT hint text updated for sun and air heat.

### Add After Validation (v2.5.x)

- [ ] HUD fuel scoop status indicator: when the owner accepts it as a fidelity fix for both cargo and sun scooping.
- [ ] Atmosphere sky colour and fog: when the planet's near-surface look becomes a UAT finding.

### Future Consideration (later milestones)

- [ ] NPC heat model and NPC sun skimming: with the trader route work; needs the insulation cut E-321 undone.
- [ ] Sparks on heat damage and low energy: with the explosion-look work.
- [ ] Planetary shuttles: with the populator's shuttle and scavenger roles.

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| TS-1/TS-2 planet and sun collision | HIGH | LOW | P1 |
| TS-3/TS-4 sun and air heat | HIGH | MEDIUM | P1 |
| TS-5 Heat Shielding | MEDIUM | LOW | P1 |
| TS-6 sun skimming | HIGH | LOW | P1 |
| TS-7 close-range sun | MEDIUM | MEDIUM-HIGH | P1 (forced by the tripwire) |
| TS-8/9/10 player pod | HIGH | MEDIUM-HIGH | P1 |
| TS-11 NPC capsules | MEDIUM | HIGH | P1 (target feature) |
| TS-12 capsule payout | MEDIUM | MEDIUM | P1 |
| TS-13 small todos | LOW | LOW | P1 (triaged in) |
| Police/defender self-destruct | LOW | LOW | P2 (include with TS-11) |
| HUD scoop status | MEDIUM | LOW-MED | P2 (owner question) |
| Sky colour and fog | MEDIUM | MEDIUM | P3 |
| NPC heat and sun skimming | LOW | HIGH | P3 |

## Oolite vs Wegolite today

| Feature | Oolite | Wegolite at v2.4 close | v2.5 approach |
|---------|--------|------------------------|---------------|
| Planet/sun contact | Sphere test, instant kill (`E/ShipEntity.m:11006-11007`) | Flies through both | Port as is |
| External temperature | `1250 R^2/d^2` (`E/PlayerEntity.m:2634`) | 0 (D-05) | Port, retire the tripwire with TS-7 |
| Air friction | `0.5 * factor * speed / ins` | None | Port |
| Heat insulation | 1.0, +1.0 per Heat Shielding | Constant 1 (`PLAYER_HEAT_INSULATION`) | Equipment-driven |
| Sun skimming | `dt * speed * 0.010` at `R^2/d^2 > 0.75` | None | Port |
| Escape pod | Buy, double Escape, 10 s, dock, keep ship | Key bound, does nothing; `EQ_ESCAPE_POD` compiled, not sold | Port |
| NPC capsules | Energy-hit trigger, shuttle AI, crew characters | `has_escape_pod` not compiled; AI hooks cut (E-368, `FIDELITY.md:239-240`) | Port; crew characters are new |
| Capsule payout | `processEscapePods` at docking | n/a | Port |

## Sources

- Oolite checkout `/home/opencode/git/oolite` at `7437f22` (= `third_party/oolite/pin.json`): `src/Core/Entities/PlayerEntity.m`, `PlayerEntity.h`, `PlayerEntityControls.m`, `PlayerEntityContracts.m`, `ShipEntity.m`, `ShipEntity.h`, `OOPlanetEntity.m`, `OOSunEntity.m`, `OOStellarBody.h`, `ProxyPlayerEntity.m`, `Entity.m`, `StationEntity.m`; `src/Core/Universe.m`, `CollisionRegion.m`, `OOCharacter.m`, `OOEquipmentType.m`, `Tables/OOShipDamageType.tbl`; `Resources/Config/equipment.plist`, `shipdata.plist`, `shipyard.plist`, `descriptions.plist`, `keyconfig.plist`, `hud.plist`, `trade-goods.plist`, `role-categories.plist`, `planetinfo.plist`; `Resources/Scripts/oolite-priorityai.js`, `oolite-equipment-control.js`, `oolite-conditions.js`, `oolite-populator.js`; `Resources/AIs/oolite-shuttleAI.js`, `oolite-policeAI.js`, `oolite-defenseShipAI.js`. All HIGH (primary source).
- Wegolite: `.planning/PROJECT.md` (v2.5 goal, rows 246, 305, 337, 347), the four pending todos named above, `src/sim/combat/shields.ts`, `src/sim/combat/constants.ts`, `src/sim/player/outfitting.ts`, `src/sim/world/view-impl.ts`, `src/sim/world/debris.ts`, `src/sim/world/population/traders.ts`, `src/sim/npc/behaviours/land.ts`, `src/sim/npc/collision-chain.ts`, `src/sim/ai/priority/*`, `src/input/keyboard.ts`, `src/app/hints.ts`, `src/content/generated/equipment.json`, `ships-npc.json`, `FIDELITY.md`.
- Derived arithmetic (MEDIUM): the heat timings and thresholds of section 2, the payout examples of section 5, the pod-carrier table of section 4 (resolved by a script over `shipdata.plist`'s `like_ship` chains, HIGH for the values, MEDIUM for the script's completeness).

---
*Feature research for: Oolite stellar hazards and escape pods (v2.5 Sun, Planet and Pod)*
*Researched: 2026-12-13*
