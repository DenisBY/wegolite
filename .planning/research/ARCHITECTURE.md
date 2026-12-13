# Architecture Research: v2.5 Sun, Planet and Pod

**Domain:** stellar contact, cabin heat, sun fuel skimming, close-range sun rendering, the player's escape pod and NPC escape capsules, added to an existing deterministic fixed-step simulation (Wegolite, a browser reimplementation of Oolite)
**Researched:** 2026-12-13. This file replaces the v2.4 file and covers only the v2.5 integration.
**Confidence:** HIGH for the integration points. They were read in the repository at `main` / `5b7ee184` and in the Oolite checkout `/home/opencode/git/oolite` at pin `7437f22`. MEDIUM for the Oolite ordering details marked "research flag": those need phase-level research, not a different architecture.

Scope: how the seven target features and four small todos plug into what exists. Out of scope: missiles and ECM, NPC sun-skimming (a recorded cut, see section 3.3), shuttles in the populator, the planet's low-altitude look (see section 9).

Tooling note: the codebase-memory MCP tools were not available to this agent, so the code was explored with `rg` and file reads. Every cited path was opened directly.

---

## 1. Decisions in one table

| # | Question | Recommendation | Confidence |
|---|----------|----------------|------------|
| 1 | Where is planet and sun contact decided? | A new **stellar contact pass**, `src/sim/combat/stellar.ts`, called from `resolveShots` (`src/sim/combat/step.ts:1208`) next to `resolveCollisions`. It runs a sphere test only (`d < r_body + r_ship`, `CollisionRegion.m:296-325`, `OOPlanetEntity.m:700-711`), with no octree. It queues one **`"stellar"` `HitRecord`** per contact for the one ledger. Do not add the planet and the sun as `Collider`s to `gatherColliders` (`collide.ts:449`): that stage is octree against octree and would send them through `collideWithShip`. | HIGH |
| 2 | How does a stellar contact kill? | Through the existing paths. The ledger (`applyLedger`, `ledger.ts:251`) treats `"stellar"` as lethal regardless of shields: Oolite calls `getDestroyedBy:` directly (`ShipEntity.m:11007`). An NPC then goes through `killShip` with the static source, which credits nobody. The player goes through `outcome.playerDeath`, then `killPlayer` (`death.ts:75`) with the cause `damage: "planet" \| "sun"`. No second death path is added. | HIGH |
| 3 | Where does heat live? | The player's cabin model stays in `src/sim/combat/shields.ts`. `coolCabin` becomes `stepCabinTemperature(state, facts, dt)` and reads three per-tick facts: the sun term `alt1 = R_sun^2 / d^2`, air friction from the planet altitude, and the insulation. **Heat damage is a ledger record `"heat"`** (half to each shield, then energy, `PlayerEntity.m:5755-5783`). So a lethal overheat reaches `killPlayer` through the same outcome. NPC temperature is a new hashed `Entity.temperature`. | HIGH (player), MEDIUM (NPC order) |
| 4 | Who owns the fuel that skimming adds? | **The profile keeps owning fuel** (`step.ts:76-81`: "Fuel never enters `FlightState`"). The sim owns a hashed `PlayerCombatState.fuelAccumulator` and posts one `fuelScooped` event per whole unit. A new `fuelFlow` subscriber adds it to `profile.fuel`. The next step reads the new value, because `buildStepOptions` is built per step from `ctx.core.profile.fuel` (`sim-driver.ts:339-341`). This copies the `hyperspaceJumped.fuelCost` and `killRewarded` pattern. | HIGH |
| 5 | Player escape pod state | A new **`FlightMode` `"escapePod"`** (`flight/state.ts:23`), Oolite's `STATUS_ESCAPE_SEQUENCE`, with a pristine-omitted `escape=` line in `serializeFlight`: the remaining ticks of the 10 s sequence and the doppelganger id. `stepFlight` owns the mode transition and emits the rescue `docked` event. `stepSim` owns the world side: it spawns the doppelganger and clears the hold and the standing. | HIGH |
| 6 | Doppelganger | An ordinary NPC entity of kind `"ship"`: scan class `CLASS_NEUTRAL`, no AI (`nullAI`), drifting with the player's velocity, `ownerId = PLAYER_ID` (`PlayerEntity.m:5786-5804`, `5833-5843`). Its spec key needs a compiled NPC record of the player's Cobra Mk III (mass, octree, model). **Owner decision needed:** a new `cobra3-player` NPC record (faithful) or the existing `cobra3-trader` record (cheaper, same model). | MEDIUM |
| 7 | NPC capsule entity | **Kind `"ship"`** with role `escape-capsule`, scan class `CLASS_CARGO`, `podCommodity "slaves"`, `podAmount 1`, a new hashed `crew` record and the shuttle priority AI. This is Oolite's model: a capsule is a `ShipEntity` (`ShipEntity.m:2048-2071`). Do **not** add a new `EntityKind`: `ENTITY_KINDS` (`ids.ts:151`) feeds the snapshot, the sanitiser, the views and the render layers. | HIGH |
| 8 | Abandonment decision point | Inside the ledger's laser branch on a non-lethal hit, as Oolite's `takeEnergyDamage` does (`ShipEntity.m:11569-11572`, 25 % chance, `ranrot & 3`). It is collected as `outcome.abandons[]` and executed in `resolveShots` **before the kills loop**, with a stateless keyed draw. | HIGH (placement), MEDIUM (AI event delivery, section 6) |
| 9 | Snapshot and save bumps | **One `WORLD_SNAPSHOT_VERSION` 5 → 6 bump** for every new per-entity field (`snapshot.ts:155`), following the Phase 15 v4 and Phase 21 v5 precedent. **No save format bump expected**: the saves are docked only (format 7, `save.ts:78`), `EQ_ESCAPE_POD` and `EQ_HEAT_SHIELD` are ordinary equipment keys, and capsules are settled at docking before the manifest merge. | HIGH |
| 10 | Sun close-range geometry | Render only, `src/render/bodies/sun.ts` and `src/render/sync.ts`, per todo `2026-11-30-sun-close-range-corona-geometry`. It must land **before or with** the first heat token, or `tests/guards/sun-proximity-tripwire.test.ts` fails. | HIGH |

---

## 2. The tick after v2.5

```
stepSim (src/sim/sim.ts)
├─ [dead → return]                                   unchanged (:127)
├─ ShipField, fleeingStart, stationOctree, dockLaw   unchanged
├─ stepFlight (src/sim/flight/step.ts)
│    • new command ejectEscapePod (inFlight, EQ_ESCAPE_POD owned)
│        → mode "escapePod", escapeTicks = 1200, drift = launch vector,
│          hyperspace attempt cleared, event escapePodLaunched {rescueSeconds}
│    • mode "escapePod": no controls, drift only, escapeTicks--
│        → at 0: mode "docked", event docked {via: "escapePod", clockDelta}
│    • torus nearest surface reads the live buoys (todo, ShipField)   MODIFIED
├─ stepPlayerCombat (src/sim/combat/step.ts:260)
│    • stepCabinTemperature replaces coolCabin (sun + air friction +
│      insulation); over 256 → queues a "heat" HitRecord          MODIFIED
│    • sun fuel skimming → fuelAccumulator, event fuelScooped     NEW
│    • nothing heats or recharges in "escapePod" (PlayerEntity.m:2658)
├─ stepPlayerEscape (NEW, src/sim/player/escape-pod.ts)
│    • on escapePodLaunched: spawn the doppelganger (debrisAdmitted gate),
│      clear combat.hold, standing.legalStatus = 0, drop ident lock
├─ [world step when mode ∈ {launching, inFlight, escapePod}]      MODIFIED (:213)
│    stepWorld (src/sim/world/step.ts)
│      • update: NPC temperature + sun heat per ship (NEW stepShipHeat);
│        an overheated ship queues a "heat" record (kept for the ledger)
│      • capsules fly the shuttle priority tree (dock / land / flee)
│      • departures: a capsule that docks or lands retires (retireShip)
│      • a burnt-out wreck posts wreckExploded (render-only signal)   NEW
├─ resolveShots (src/sim/combat/step.ts:1208)
│    records = lasers → resolveCollisions → stellar contact (NEW) →
│              station scrapes → heat records (NEW)
│    applyLedger: "stellar" lethal, "heat" via shields; laser hits on
│      ships roll abandonment → outcome.abandons (NEW)
│    abandons → launch capsules + make hulks (before the kills)    NEW
│    kills → killShip / destroyBuoy (unchanged)
│    outcome.playerDeath → killPlayer (cause widened)              MODIFIED
│    drainAiEventsNow, commitWorld, updateIdentTarget              unchanged
└─ legalStatusChanged (escape pod clears it → event)              unchanged
```

---

## 3. Feature by feature: what is touched

### 3.1 Planet and sun contact destroys ships (player and NPC)

**Oolite:** each tick, entities in one collision chain are tested by sphere overlap. For a stellar body, `checkCloseCollisionWith:` answers YES unless the ship is landing (`OOPlanetEntity.m:700-711`; the sun answers YES, `OOSunEntity.m:227-233`; a ship asks no octree for a non-ship, `ShipEntity.m:1990-1999`). `manageCollisions` then calls `getDestroyedBy:ent damageType:kOODamageTypeHitASun / HitAPlanet` (`ShipEntity.m:11005-11009`). The player cannot collide while docked, docking, dead or in the escape sequence (`PlayerEntity.m:2243-2256`).

| Module | New / modified | Change |
|--------|----------------|--------|
| `src/sim/combat/stellar.ts` | **NEW** | `stellarContacts(world, player, combat, layout)` → `HitRecord[]` of kind `"stellar"`, source `PLANET_ID` or `SUN_ID` (`ids.ts:38-39`). Candidates are the in-flight player and every live entity with `canCollide` (`entity.ts:327-333`): ships, pods and plates, never wrecks. Skips a ship whose `nav.behaviour === "LAND_ON_PLANET"` against the planet. The radii are `layout.planet.radius` (radius_km × 10, `layout.ts:150`) and `layout.sun.radius`. A ship's radius is `entity.radius`, the player's the compiled constant already used for steering. No chain gate is needed: overlapping spheres always share a z run of `collision-chain.ts`, because the ±2r extents overlap (research flag: confirm with one fixture). |
| `src/sim/combat/ledger.ts` | MODIFIED | `HitRecord.kind` widens to `"laser" \| "scrape" \| "stellar" \| "heat"` (`:131-141`). `"stellar"` bypasses shields and is lethal for any live target: the energy is set to 0 and the victim collected with killer = source, which `killShip`'s `creditOf` turns into `NO_ENTITY`. It produces no `HitReaction` (not an offence). On the player it sets `outcome.playerDeath = { damage: "planet" \| "sun" }`. |
| `src/sim/combat/step.ts` (`resolveShots`) | MODIFIED | Calls `stellarContacts` after `resolveCollisions` and before `stationScrapes` (`:1243-1253`), only when the world was stepped. It is **not** gated on `CombatOptions.collisions`, which is the octree opt-in: stellar contact must be on in every production bundle. The browser-test bundle keeps traffic off, so it is unaffected. |
| `src/sim/events.ts` | MODIFIED | `PlayerDeathCause.damage` widens to `"laser" \| "scrape" \| "stellar-planet" \| "stellar-sun" \| "heat"` (the exact names are the plan's choice), `:63-66`. Not hashed. |
| `src/app/session/event-router.ts`, game-over overlay | MODIFIED | The death text and cause per new kind. Oolite shows no culprit for a stellar or heat death. |
| `src/sim/npc/behaviours/land.ts`, `src/sim/world/departure.ts` | Unchanged, but **pinned** | The landing stand-in retires at `distance + r < R` (`land.ts:20-23`), which lies inside the contact sphere. The landing exemption is what keeps planet landings alive. In Oolite the planet is always `e1` for the ships in its slab, because its lower edge sorts first, so the exemption always applies. |
| `src/sim/world/population/repop-places.ts` | Unchanged, but **checked** | Planet launches spawn 250 m above the surface (`:44-47`). Any launched hull with a collision radius of 250 m or more would die on its first tick, as in Oolite. Pin it with a test over the catalogue. |

**Burnt-out wreck explosion (todo):** in the same area. `killShip`'s wreck branch (`kill.ts:198-203`) pushes a new **render-only** `wreckExploded { position, radius, velocity }` event. It does not reuse `shipDestroyed`: `traffic-run.ts:605` counts `shipDestroyed`, and a kill event carries a killer and moves the tally. Route it to `dockFeedback` beside `shipDestroyed` (`event-router.ts:1020-1035`) and add it to `ROUTED_EVENT_KINDS` (ends at `:173`) and `EVENT_KIND_SUBSCRIBER` (`:183-217`).

**Torus live buoys (todo):** `nearestSurfaceDistance` (`flight/torus.ts:53-71`) takes the `ShipField`, which `stepFlight` already receives, and reads `ShipField.buoy(key)`. Same flight-step area, no hash risk while the buoys are pristine.

### 3.2 Cabin heat: sun, air friction, heat damage, Heat Shielding

**Oolite** (`PlayerEntity.m:2468-2476`, `2627-2676`): `external_temp = SUN_TEMPERATURE (1250) × R²/d²`. `air_friction = 0.5 × airResistanceFactor`, where the factor is `1 − trueAlt` inside 5 km (`kMesosphere = 10 × ATMOSPHERE_DEPTH`, `OOPlanetEntity.m:82`, `515-568`) and 0 outside. Each update the cabin gains `flightSpeed × air_friction × dt / insulation`, then heats toward `external_temp` (factor `SHIP_INSULATION_FACTOR` 0.00175) or cools. Above 256 the ship takes `takeHeatDamage(dt × temp)`. The heat shield adds `oolite_heat_insulation_strength` while it is fitted and not damaged (`oolite-equipment-control.js:230-239`).

| Module | New / modified | Change |
|--------|----------------|--------|
| `src/sim/combat/constants.ts` | MODIFIED | `EXTERNAL_TEMPERATURE = 0` (`:199`) goes. Add `SUN_TEMPERATURE`, `SHIP_INSULATION_FACTOR`, `MESOSPHERE_M`, and the heat-shield strength as a compiled fact, never a literal. **This fires the sun-proximity tripwire.** |
| `src/sim/combat/shields.ts` | MODIFIED | `coolCabin` (`:226-237`) becomes the full port, with the facts `{ externalTemp, airFriction, insulation, speed }`. `routeDamage`'s laser heat (`:160-180`) reads the insulation fact in place of `PLAYER_HEAT_INSULATION`. A new `routeHeatDamage` splits half to each shield, then energy. |
| `src/sim/combat/heat.ts` | **NEW** | Pure functions: `sunHeatFactor(position, layout)` (`alt1`), `airFriction(position, layout)`, `playerInsulation(equipment, damaged)`, `npcTemperatureStep(...)`. Shared by the player, the NPCs and the fuel scoop: sun heat and skimming both read `alt1`, and a skimming gate written on a different formula would drift. |
| `src/sim/combat/step.ts` (`stepPlayerCombat`) | MODIFIED | Calls the new cabin step in `launching \| inFlight` (`:316-318`), **not** in `escapePod` (`PlayerEntity.m:2658`). Over 256 it pushes a `"heat"` record onto a new `heatRecords` output, which `stepSim` hands to `resolveShots`, as `stationScrapes` is handed today. |
| `src/sim/flight/step.ts` `StepOptions` | MODIFIED | A per-step `heatInsulation` derived by the app from the equipment and damaged lists, read-only (pattern T-04-19). Or compute it in the sim from `options.equipment` plus a damaged set. The plan decides; the app-derived fact is the smaller change. |
| `src/sim/world/entity.ts`, serialize, snapshot, sanitize | MODIFIED (v6) | `Entity.temperature` (pristine 60, segment `;tmp:`), heated by laser hits (`ShipEntity.m:11433-11439`, factor `mass > 400000 ? 200000/mass : 0.5`), by the sun and by nothing else. An NPC over 256 takes heat damage. FIDELITY row 262 ("NPC cabin temperature ... not compiled") is retired. |
| `src/sim/world/step.ts` | MODIFIED | `stepShipHeat` in the update phase, per live ship over the length snapshot. Research flag: Oolite applies NPC heat damage immediately inside `update:` (`ShipEntity.m:2270-2273`), and the immediate kill there is `getDestroyedBy:nil` (`:11690-11697`). Recommended: queue a `"heat"` record for the tick's ledger (one damage path, FOUND-19). The one-tick-phase shift is invisible at 120 Hz. Record it in FIDELITY if the plan keeps it. |
| `src/app/hud-model.ts`, `src/app/hints.ts` | MODIFIED | The CT gauge already reads `cabinTempGauge` (`shields.ts:250`), and the alert condition already reads the heat level (`sim.ts`, `playerAlertCondition`). New: the **ALT first-use hint** (todo `2026-11-18-wire-the-hud-altitude-bar`), which explains the bar once the altitude matters. |
| `src/sim/player/outfitting.ts`, F3 screen | MODIFIED | `EQ_HEAT_SHIELD` purchasable (already in `equipment.json:193`). Check that it is damageable and repairable (Phase 19 sets). |

### 3.3 Fuel Scoops skim fuel at the sun (player)

**Oolite** (`PlayerEntity.m:2639-2651`): with a fuel scoop, `alt1 > 0.75` (d < 1.155 R) and fuel below capacity, `fuel_accumulator += dt × flightSpeed × 0.010 / fuelChargeRate`, with one unit per whole value and the message "Fuel Scoop active". The real time spent there is the heat budget.

| Module | New / modified | Change |
|--------|----------------|--------|
| `src/sim/combat/state.ts` | MODIFIED | `PlayerCombatState.fuelAccumulator` (0..1, pristine 0, optional `\|fuel:` part in `serializeCombat` `:504-543`), reset on launch. |
| `src/sim/combat/step.ts` or `heat.ts` | MODIFIED | The skimming step inside the bookkeeping, after recharge and before the cabin step, in Oolite's order. It reads `options.hyperspace.fuel` (current fuel) and the scoop fitting (`options.combat.scoop`, live from the profile, `sim-driver.ts:376-378`). It posts `fuelScooped { amount: 1 }` per unit and `fuelScoopActive` once per tick for the HUD countdown message. |
| `src/sim/events.ts`, `event-router.ts` | MODIFIED | Two new event kinds. `fuelScooped` goes to a new `fuelFlow` subscriber (the profile commit, as `hyperspaceFlow` does at `hyperspace-controller.ts:280-316`). `fuelScoopActive` goes to `hudMessages`. |
| `fuelChargeRate` | Constant | 1.0 for the player: `ShipEntity.m:7002-7014` returns 1.0 unless the mass differs from the player's own base mass (`MASS_DEPENDENT_FUEL_PRICES`), so it is a literal, not compiled data. |

NPC sun-skimming stays a recorded cut (`configurations.ts:670-688`, FIDELITY row 241). With NPC heat ported, the populator's sun lane already keeps ships outside 3 R (`placement.ts:215-231`). Between 3 and 3.54 R an NPC heats toward at most 139, below 256, so no NPC dies of heat in ordinary play. It is still a hashed change: the acceptance runs move.

### 3.4 Close-range sun rendering

Render only. The todo `2026-11-30-sun-close-range-corona-geometry` gives the design: ring geometry pulled toward the eye by `r²/d`, the disc as a flat fan, `drawStarGlare` as a full-screen tint through rule P of `src/render/exposure.ts`.

| Module | New / modified | Change |
|--------|----------------|--------|
| `src/render/bodies/sun.ts` | MODIFIED | Plane and sphere replaced by a `BufferGeometry` with the centre and five rings, rebuilt from `d` each frame or in a vertex shader. The basis is built by hand (no `lookAt` pole flip). |
| `src/render/bodies/sun-glare.ts` or a new `star-glare.ts` | NEW or MODIFIED | The second overlay, drawn after the direct-vision glare (`Universe.m:4663-4664`). |
| `src/render/sync.ts` | MODIFIED, **order pinned** | Placement before `scene.sun.update` (`:119-121`), now load-bearing. Add the test the todo asks for. |
| `tests/render/sun.test.ts`, FIDELITY E-230 | MODIFIED | Re-pins. Validation against a headless-Oolite capture at 2, 3 and 4 R (`tools/oolite-reference/run-remote.sh`). |
| `tests/guards/sun-proximity-tripwire.test.ts` | **RETIRED** | Retired in the change that ports the geometry, as the todo requires. If the geometry lands first, the heat phase meets no guard. |

Load the `render-skills-pointer`, `threejs-shaders` and `threejs-postprocessing` skills when planning this phase (AGENTS.md "Agent skills").

### 3.5 Player escape pod

**Oolite** (`PlayerEntity.m:5806-5925`, `2678-2737`):

- On a double press of Escape with `EQ_ESCAPE_POD`, the player launches. The rescue time is drawn at launch (`43200 + 5400 × (ranrot & 127)` s, up to 8 days). A doppelganger of the player's ship drifts on (nullAI, `CLASS_NEUTRAL`, roll `0.2 × (randf − 0.5)`). The player becomes the capsule: moved down and back, velocity = doppelganger velocity + 15 up − 90 forward, thrust 0. `EQ_ESCAPE_POD` is removed, the bounty set to 0, the cargo removed, the energy set to 25.
- For 10 s (`ESCAPE_SEQUENCE_TIME`) the player is still a valid target (`ShipEntity.m:8638-8656`) but takes no damage (`PlayerEntity.m:5609`), cannot collide and does not heat.
- Then the doppelganger explodes and the player `enterDock`s at the main station with the clock advanced. Equipment other than the pod stays: the "replacement ship" is the same ship.

| Module | New / modified | Change |
|--------|----------------|--------|
| `src/sim/commands.ts` | MODIFIED | `{ kind: "ejectEscapePod" }`. |
| `src/input/keyboard.ts` | MODIFIED | `eject` has no command today (`:73-76`). Add the double-press tracking at 0.20 s on the **input** clock (`KEY_REPEAT_INTERVAL`, `PlayerEntityControls.m:1439-1462`). The sim sees one command, so determinism holds. Gated in the app on owning the pod. |
| `src/sim/flight/state.ts` | MODIFIED | `FlightMode` gains `"escapePod"` (`:23`). New optional fields `escapeTicks` and `escapeShip` (doppelganger id) are printed in `serializeFlight` (`:175`) only while not pristine (the module rule: existing lines never edited). |
| `src/sim/flight/sanitize.ts` | MODIFIED | Repairs the new mode and fields. |
| `src/sim/flight/step.ts` | MODIFIED | Drains `ejectEscapePod` only `inFlight` with `options.equipment.has("EQ_ESCAPE_POD")` (T-04-19 pattern). Moves the pose and sets the drift, posts `escapePodLaunched { rescueSeconds }`, steps `"escapePod"` (drift only, no attitude, speed, torus or dock), and at 0 sets `mode = "docked"` with the docked pose and posts `docked { via: "escapePod", clockDelta: rescueSeconds }`. Widen `via` at `events.ts:111`. |
| `src/sim/player/escape-pod.ts` | **NEW** | `stepPlayerEscape(combat, world, player, events)`, called by `stepSim` after `stepPlayerCombat`, in the place where `stepPlayerJettison` puts pods into the world (`sim.ts:222`). On `escapePodLaunched` it spawns the doppelganger, clears `combat.hold`, sets `standing.legalStatus = 0`, drops the ident lock, sets energy to 25 and zeroes the shot timers. It is the only sim module that knows the sequence. The rescue draw is stateless, `forkSeed(worldSeed, tick, "rescue")`, as `dockFineDraw` is. |
| `src/sim/sim.ts` | MODIFIED | The world step runs in `"escapePod"` too (`:213`). The jettison, fleeing and scoop steps stay `inFlight` only. |
| `src/sim/combat/ledger.ts` | MODIFIED | A record on the player in `"escapePod"` is skipped, as for a dead player (`PlayerEntity.m:5609`). |
| `src/sim/combat/collide.ts`, `stellar.ts` | Unchanged | `gatherColliders` takes the player only `inFlight` (`collide.ts:458-461`), so the pod is never a collider. |
| `src/sim/world/view-impl.ts` | MODIFIED | `scannerBody` keeps the player in pod mode as a target (`:593-601`; Oolite: valid). The player's body radius becomes the capsule's while in the pod (research flag: what steering reads). |
| `src/sim/combat/step.ts` (`stepPlayerCombat`) | MODIFIED | A `docked` with `via: "escapePod"` still runs `dockReset` (`:270-275`). |
| `src/app/session/event-router.ts` stationFlow, `station-controller.ts` | MODIFIED | On `escapePodLaunched`: the HUD message (Oolite `escape-sequence`), the profile commit dropping `EQ_ESCAPE_POD` and the flight manifest (cargo lost). On `docked` via `"escapePod"`: the ordinary docked path (`:466-516`) with an empty hold, no fine (legal status 0), and the rescue message. The docked autosave writes the post-rescue state. |
| `src/app/session/render-driver.ts`, `launch-camera.ts`, HUD | MODIFIED | Forward view locked, no laser HUD, ident off. The doppelganger is drawn as an NPC. |
| `src/app/session/save-controller.ts`, `persistence/autosave.ts` | MODIFIED (guards) | `"escapePod"` is an in-flight mode: never saved (format 7 is docked only). A reload during the 10 s returns to the last docked save, as any in-flight reload does today. Drop the unused `SaveControllerDeps.syncEconomyProbe` here (todo, same file). |
| Content | NEW | The `escape-capsule` hull (model `oolite_escape_capsule.dat` and four textures, not vendored yet), its octree and mass for the player's capsule radius, and the doppelganger record (decision 6). Provenance in `NOTICE`/`ASSETS.md`, `CHECKSUMS.sha256`. |

Research flag: the doppelganger explodes on the rescue tick, but the world is torn down at docking (`worldLifecycle` handles `docked`). So the explosion has no observable effect: Oolite also docks the player in the same update. Recommended: kill it through `killShip` on the rescue tick before the world goes, or record in FIDELITY that it vanishes with the world. Either way, nothing is drawn.

### 3.6 NPC escape capsules, rescue fee and bounty

**Oolite:**

- A non-lethal laser hit leaves a ship with `energy < max/8` (or `< 64` and `< 2 × hit`). If it carries `EQ_ESCAPE_POD` (from the record's fuzzy `has_escape_pod`, `ShipEntity.m:340-341`), it abandons with a 25 % chance (`:11569-11572`).
- `launchEscapeCapsule` launches one pod with the crew, who inherit the ship's legal status (`:10808-10850`). Extra passenger pods follow when `has_escape_pod > 1`. The pod is `dumpItem`ed (the jettison kinematics), carries `slaves × 1` and runs `oolite-shuttleAI.js` (flee, dock at a station, land on the planet).
- The abandoned ship becomes a hulk: nullAI, `CLASS_CARGO`, thrust halved (at most 5), out of its group, escorts released (`:11589-11625`), `isDerelict` true.
- A scooped capsule's crew is settled at docking (`processEscapePods`, `PlayerEntityContracts.m:61-140`): an insurance fee of `10 × insuranceCredits`, a bounty of `(5 + government) × legalStatus` with a keyed government draw, or 1 t of slaves.

| Module | New / modified | Change |
|--------|----------------|--------|
| `tools/oolite-ingest/convert/npc-ships.ts`, `ships-npc.json` | MODIFIED | Compile `has_escape_pod` (a fuzzy number), `escape_pod_role` and `escape_pod_model`, now cut (`npc-ships.ts:386`). Add the `escape-capsule` record (role, AI `oolite-shuttleAI.js`, `CLASS_CARGO`, energy 25, recharge 2, speed 50, thrust 5). The 20-seed run is needed after any change to `ships-npc.json` (AGENTS.md). |
| `src/sim/world/entity.ts` + serialize, snapshot, sanitize, spawn | MODIFIED (v6) | `escapePods` (remaining count, pristine = the stateless roll, so print only when used; or a `podsUsed` bit), `derelict: boolean` (pristine false, `;hulk:`), `crew: Rescuee \| null` on a capsule (`{ legalStatus, insuranceCredits, nameSeed }`, `;crew:`). `podCommodity`/`podAmount` are now also set on a capsule ship (today "only on cargo entities", `entity.ts:225-234`). |
| `src/sim/world/view-impl.ts` | MODIFIED | `equipment(id, "EQ_ESCAPE_POD")` answers from the roll and the remaining count (today `false`, `:1112-1115`, FIDELITY E-194). `isDerelict` reads `derelict`. |
| `src/sim/ai/priority/helpers.ts` | MODIFIED | `isDerelict` = wreck **or** hulk (`:798-801`; Oolite `isHulk`). This changes `isAggressive` and the police scan (`conditions-law.ts:87`). |
| `src/sim/combat/ledger.ts` | MODIFIED | The abandon roll in the laser branch for a non-lethal hit on a live ship with a pod left. It uses a stateless keyed draw, `forkSeed(worldSeed, id, tick, recordIndex)`, and never the entity's `combat` stream: a new consumer of an existing stream shifts every later draw of that ship. Output `outcome.abandons: EntityId[]` in ledger order. |
| `src/sim/world/abandon.ts` | **NEW** | `abandonShip(world, id, events, debris)`: launches the capsule(s) through the `ejectPod` kinematics of `src/sim/world/eject.ts` under the `debrisAdmitted` gate (`debris.ts:282`). A refused spawn leaves the ship un-abandoned, as Oolite's `NO_TARGET` does. It then makes the hulk: `ai = null`, `scanClass = "CLASS_CARGO"`, `derelict = true`, `groupId = 0`, escorts released (`./group-members.ts`, `./escort-order.ts`). Called from `resolveShots` before the kills loop. It posts `shipLaunchedEscapePod` to the ship's own AI **before** its AI is removed (section 6, R5). |
| `src/sim/ai/priority/trees.ts`, `conditions-*`, `configurations.ts`, `registry.ts` | MODIFIED | The shuttle tree (`oolite-shuttleAI.js`, 99 lines): `conditionHostileStationNearby`, `conditionHasSelectedStation`, `conditionSelectedStationNearby`, `conditionHasSelectedPlanet`, `configurationSelectShuttleDestination`, plus the existing `behaviourDockWithStation`, `behaviourLandOnPlanet` and `behaviourFleeCombat`. The `escapepod` comms role. `responseComponent_standard_shipLaunchedEscapePod` (`oolite-priorityai.js:5579-5589`). The cut `conditionScannerContainsEscapePods` (E-368) goes live. |
| `tests/guards/ai-reachability.test.ts` | MODIFIED | The manifest lists `shipLaunchedEscapePod` with producer `none` (`:1059`). It gains a producer. |
| `src/sim/combat/scoop.ts` | MODIFIED | `canScoop` accepts `scanClass === "CLASS_CARGO"` **and** a cargo type: kind `"cargo"`, or a capsule ship with a pod commodity (`:146-147`). A hulk has no cargo type and is never scoopable (`ShipEntity.m:11193-11196`). |
| `src/sim/economy/cargo.ts` `HoldPod`, `combat/state.ts` | MODIFIED | `HoldPod.crew?: Rescuee`, printed in the `hold:` part only when present (pristine-omit). An NPC hold (`npc-hold.ts`) may hold a capsule too (police scoop). |
| `src/sim/law/rescue.ts` | **NEW** | `settleRescuees(hold, government, draw)` → `{ credits, slaves, messages }` for the docking flow, a pure port of `processEscapePods`. |
| `src/app/session/event-router.ts` (`docked`) | MODIFIED | Before `unloadHold()` (`:469`): take the capsules out of the hold, pay the fees and bounties to `profile.credits`, add the slaves, then merge the rest. The save never sees a crew record. |
| Messages | MODIFIED | `scoop-captured-character`, `scoop-rescued-character`, `scoop-got-slave` at capture (`ShipEntity.m:11319-11336`). The capsule's `cargoScooped` event carries `rescue: "captured" \| "rescued" \| "slave"`. |
| Character generation | NEW, data-heavy | The crew name (`%R` plus the `nom` key, `OOCharacter.m:150-180`), legal status and insurance (`:184-205`, `castInRole` `:220-260`). It needs the description RNG (`seed_RNG_only_for_planet_description`). Research flag: `nameSeed` stored, name derived at display time in the app (the name is UI text, the numbers are sim state). |

---

## 4. Data flows that change

### 4.1 Fuel (new direction: sim → profile in flight)

```
profile.fuel ──(per step)──► buildStepOptions.fuel ──► stepPlayerCombat
                                                         │ fuelAccumulator (hashed)
                                                         ▼
router.dispatch ◄── fuelScooped{1} ◄─────────────── events
   │
   └─► fuelFlow: profile.fuel += 1 (capped at 70) ──► next step reads it
```

Only hyperspace wrote fuel before, through `hyperspaceJumped.fuelCost`. The order is safe because the router dispatches after every step (`sim-driver.ts:394`) and the options are rebuilt every step.

### 4.2 Escape pod (one command, two ends of the sequence)

```
Escape ×2 (input clock) → ejectEscapePod → stepFlight: mode escapePod
   → escapePodLaunched{rescueSeconds}
       ├─ stepPlayerEscape: doppelganger spawn, hold cleared, standing 0
       └─ app: drop EQ_ESCAPE_POD + flight manifest, HUD message
1200 ticks of world stepping (the player is an untouchable target)
   → docked{via:"escapePod", clockDelta}
       ├─ stepPlayerCombat: dockReset
       └─ app stationFlow: docked screen, no fine, autosave
```

### 4.3 NPC capsule life cycle

```
laser hit (ledger) ─ roll ─► outcome.abandons ─► abandonShip
    ├─ capsule(s): kind ship, role escape-capsule, crew, shuttle AI
    └─ hulk: derelict, CLASS_CARGO, no AI (still a collider and a target)
capsule ─► shuttle tree ─► dock (retireShip "docked") | land (retireShip "landed")
        ─► scooped (player or police) ─► HoldPod{crew} ─► docking: settleRescuees
        ─► shot / rammed / stellar ─► killShip (debris by the cargo rule)
```

---

## 5. Hash, snapshot and save impacts

| Artifact | Change | Bump? | What re-pins |
|----------|--------|-------|--------------|
| World snapshot (`WORLD_SNAPSHOT_VERSION`, `snapshot.ts:155`) | `temperature`, `derelict`, `escapePods`/`podsUsed`, `crew`; capsule `podCommodity` and `podAmount` on a ship | **5 → 6, once**, in a foundation phase (Phase 15 / 21 precedent; Key Decisions rows at PROJECT.md lines 319-320). Later phases add no field. | `tests/golden/world/inert-*.json` only if a pristine value prints; with pristine-omit and pristine 60 they should not move. Snapshot codec tests. |
| Entity hash line (`serialize.ts:157`) | New optional segments `;tmp:`, `;hulk:`, `;pods:`, `;crew:` | Covered by the v6 bump | Pristine-omit keeps every existing golden. A golden moves only when a fight heats a ship (lasers now heat NPCs). |
| Flight hash (`serializeFlight`) | Mode value `"escapePod"`, optional `escape=` line | No version (pinned text unchanged while pristine) | `tests/golden/world/flight-hash-pins.json` must stay green untouched: that proves the pristine-omit. |
| Combat line (`serializeCombat`) | `\|fuel:` part, the `hold:` crew suffix, the insurance cabin facts (the facts themselves are not hashed) | No version | Combat goldens stay while pristine. Cabin temperature curves near the sun are new behaviour. |
| Save (`SAVE_VERSION = 7`, `save.ts:78`) | None expected. `EQ_ESCAPE_POD` and `EQ_HEAT_SHIELD` are equipment keys, the clock bound is `MAX_SAVE_CLOCK_DELTA = 1e12` (`:157`), and the capsules are settled before the manifest | **No bump** | Check the equipment allow-list holds both keys. If the plan saves `escape_pod_rescue_time` (an OXP hook), that would be a bump: do not. |
| Events (`SimEvent`) | `escapePodLaunched`, `fuelScooped`, `fuelScoopActive`, `wreckExploded`, `shipAbandoned`; widened `docked.via` and `PlayerDeathCause` | Not hashed | `ROUTED_EVENT_KINDS` / `EVENT_KIND_SUBSCRIBER` typecheck (`event-router.ts:157-217`). |
| Content artifacts | `ships-npc.json` (+capsule, +doppelganger, +pod fields), hulls/octree, debris layer?, models and textures | Content drift check | `assets:check`, `check:dist`, CHECKSUMS, NOTICE/ASSETS. |

---

## 6. Determinism and cadence risks

| # | Risk | Mitigation |
|---|------|------------|
| R1 | **Node replay vs live split on fuel.** The tick replay (`tests/helpers/tick-script.ts`) builds options with a fixed fuel and routes no events. In the sun the live session stops scooping at 70 while the replay keeps accumulating, so the combat line diverges. | The replay helper applies `fuelScooped` to its own fuel, as the router does. Add a parity test of live vs replay in the sun. |
| R2 | **New draws shifting old streams.** The abandon roll, the rescue time, the doppelganger roll, the crew generation and the capsule launch kinematics would each move every later draw of a shared stream. | Stateless keyed forks only (`forkSeed`/`mix32`, the pattern of `npcHasScoop`, `dockFineDraw`, `stationRandomFor`). No new draw on `Entity.rng.combat` or `.ai`. A guard test: a fight with pods disabled hashes as before. |
| R3 | **Entity id churn.** Every capsule and doppelganger takes the next id, so after the first abandonment all later ids shift. | Expected and deterministic. It explains why the traffic run's R8 seeds move, which is not a bug. Note it in the plan's acceptance record. |
| R4 | **Lasers now heat NPCs.** Every fight writes the `;tmp:` segment. | Accept it: it is the reason for the bump. Re-pin any combat golden once, with measured cause (the standing approval for twin hash re-pins covers v2.4 only, so re-check whether it extends to v2.5). |
| R5 | **AI event lost on abandonment.** Oolite delivers `shipLaunchedEscapePod` synchronously, before `setAITo:nullAI`. Wegolite queues AI events and drains later (`drainAiEventsNow` in `resolveShots`). If `abandonShip` nulls the AI first, the event is dropped, and the `oolite_eject` comms line and the self-destruct timer never run. | Deliver it inline (the D-21 inline self-delivery) or keep the AI until after the drain, with a `pendingNull` flag. Research flag for the capsule phase. |
| R6 | **Ledger order.** Oolite applies NPC heat in `update:`, a stellar contact in `manageCollisions`, and lasers on the spot. Wegolite applies all of them in one ledger after the world step. | Fix one record order (laser, collision, stellar, station scrape, heat) and document it. Deterministic at every cadence because it is a per-tick order. |
| R7 | **Discrete contact at torus speed.** At 1024× the player moves about 90 m per tick near the planet. | Tunnelling is impossible against a radius of tens of km. A ship crossing a 250 m launch band is covered by Oolite's same discrete test. No action. |
| R8 | **Float precision of `alt1`.** `R²/d²` with d about 1e8 m is fine in float64. Oolite mixes double (`sun_zd`) and float (`ship_temperature`). | Follow the existing "exact port in float64" rule of `shields.ts`, and `Math.fround` where the C stores float (as `land.ts` does). Record which. |
| R9 | **Heat-shield fact derived by the app.** A damaged shield changes the insulation in the next step. | Per-step read-only fact, as for `scoop` (`sim-driver.ts:376-378`). Same-tick changes come from the ledger's internal damage, which already defers to the next step for the scoop. |

---

## 7. Which acceptance runs to rerun

AGENTS.md rules: the 20-seed run after `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`. The collisions variant after `src/sim/combat/**` or the collision and avoidance code. The traffic run (about 35 min) after `src/sim/npc/**` or `src/sim/world/**`. `test:oolite-src` at every phase close. The detectors and thresholds are frozen: changing them needs the `Detector-change-approved-by-owner` trailer.

| Phase (section 8) | 20-seed | Collisions variant | Traffic | Notes |
|-------------------|---------|--------------------|---------|-------|
| Foundation (v6 fields, content) | **yes** (`ships-npc.json`, world) | yes (combat state types) | **yes** | Expect identical results: every field is pristine. That is the proof. |
| Sun rendering | no | no | no | Render only. `verify-full` plus the remote GPU check. |
| Stellar contact + wreck signal + torus | yes (world, kill) | **yes** (`src/sim/combat/**`) | **yes** (NPCs can now die at the planet: pirates launched from the planet, landers) | Check that R6/R7 have no new failure mode from planet deaths. Count `wreckExploded` separately from `shipDestroyed`. |
| Heat (player + NPC) | yes (world step) | **yes** | **yes** (lasers heat NPCs) | R8 hash moves, which is expected. |
| Sun skimming | no (player-only, combat state) | yes | no | Unit and parity tests (R1). |
| Player escape pod | yes (world: doppelganger spawn) | **yes** (ledger skip, colliders) | yes | Browser story: eject, wait 10 s, docked, clock advanced. |
| NPC capsules | **yes** | **yes** | **yes** (abandonment in every fight, the shuttle AI, police scoop) | The largest behaviour change of the milestone. Compare the abandonment and capsule counts against headless Oolite (`tools/oolite-reference/run-remote.sh`). |

The debris reserve: `POPULATION_DEBRIS_RESERVE = 104` (`limits.ts:402`) is measured per kill by `tests/sim/world/population/debris-reserve.test.ts`, with W = 21. A capsule is spawned at abandonment, not at the kill, but a fight now adds 1 to n capsules per ship. With W = 22, 13 + 4 × 22 = 101 still rounds to 104. Recompute it in the capsule phase; do not assume.

---

## 8. Suggested build order

```
P27 Foundation ──┬──► P29 Stellar contact ──► P30 Heat ──► P31 Sun skimming
                 │           ▲                   ▲
P28 Sun render ──┼───────────┼───────────────────┘ (tripwire: P28 before P30)
                 │           │
                 └──► P32 Player escape pod (needs P29) ──► P33 NPC capsules
                                                                   │
                                          P34 Milestone acceptance ◄┘
```

1. **Phase 27, Foundation: one snapshot v6 bump and the v2.5 content.**
   - Builds: every new entity field, pristine and unused; `FlightMode "escapePod"` in the type, the sanitiser and the hash only; the widened `HitRecord.kind`, `PlayerDeathCause` and `docked.via`; the content compile (the `escape-capsule` record, model and textures vendored with provenance, `has_escape_pod`/`escape_pod_role`, the doppelganger record per decision 6, the heat-shield strength, and the player's capsule hull).
   - Why first: the Phase 15 and Phase 21 lesson (pitfall C2). A field added piecemeal means a second bump and golden churn.
   - Exit: every golden, the flight pins and all three acceptance runs green **unchanged**.

2. **Phase 28, Close-range sun rendering.** Independent of the sim, so it can run in parallel with 27. It must close before Phase 30 starts, because the tripwire fires on the first heat token. It retires the tripwire.

3. **Phase 29, Stellar contact.**
   - Builds: `stellar.ts`, the `"stellar"` ledger record, the death causes and the game-over text, the landing exemption pin, the planet-launch radius check.
   - Small todos in the same files: the **burnt-out wreck explosion** signal (`kill.ts`, `event-router.ts`) and the **torus live buoys** (`flight/torus.ts`, `flight/step.ts`).
   - Why before heat: heat damage reuses the same ledger widening and the same death-cause plumbing. Dying at the planet and the sun is also the base case the pod exists for.

4. **Phase 30, Heat.**
   - Builds: `heat.ts`, the player cabin model (sun and air friction), the `"heat"` ledger record, the heat shield at F3, NPC temperature (laser heat, sun heat, heat damage), the HUD and the **ALT first-use hint** (the hint table, now that the altitude kills).
   - Depends on: 28 (tripwire), 29 (record kinds, death causes), 27 (`Entity.temperature`).

5. **Phase 31, Sun fuel skimming.**
   - Builds: `fuelAccumulator`, `fuelScooped` and `fuelScoopActive`, `fuelFlow`, the replay parity (R1).
   - Depends on: 30. Same `alt1` function, and skimming without heat would be a free refuel: the heat is the cost Oolite intends.
   - Small enough to merge into Phase 30 if the roadmapper prefers fewer phases.

6. **Phase 32, Player escape pod.**
   - Builds: the input double press, the eject command, the `escapePod` mode in `stepFlight`, `escape-pod.ts`, the doppelganger, the rescue `docked`, the app flows (equipment and cargo loss, no fine, messages), purchase at F3, save guards. The **`syncEconomyProbe` drop** goes here (`save-controller.ts`).
   - Depends on: 27 (mode, content), 29 (the threat the pod answers, and the pod and doppelganger behave correctly at the planet).
   - Why before the NPC capsules: the capsule model, the hull, the `dumpItem` launch kinematics (shared with `eject.ts`) and the in-hold rescue record are first exercised by the player's own pod.

7. **Phase 33, NPC escape capsules.**
   - Builds: the abandon roll, `abandon.ts` (hulk), the shuttle priority tree and the comms role, the `isDerelict` widening, scoop acceptance, `HoldPod.crew`, character generation, `settleRescuees` at docking, police scoop (E-368 live), the AI-reachability guard update, the debris-reserve recompute.
   - Depends on: 32 (shared capsule content and launch path), 29 (capsules land, dock or crash), 30 (a hit heats the hulk).

8. **Phase 34, Milestone acceptance.** All three acceptance runs, `verify-full`, `test:oolite-src`, browser stories (death at the planet, overheat at the sun, skim to full, eject and rescue, scoop a capsule for a fee), and comparisons against headless Oolite.

**Phase ordering rationale:**

- Fields before consumers (one bump).
- The render prerequisite before the heat (a tripwire, owner decision 2026-11-30).
- Death plumbing before the things that die (heat, pod).
- The player's pod before the NPC capsules (the shared content and launch path, with the simpler single-actor case first).

**Research flags per phase:** P29 (chain-order proof for the landing exemption). P30 (Oolite's update order for NPC heat against collisions, R6; the low-altitude planet look, section 9). P32 (the player radius in the pod, the doppelganger record decision, the explosion on the rescue tick). P33 (R5 AI event delivery, character name generation with the description RNG, the capsule's debris on death, comparison against headless Oolite). P27, P28 and P31 follow standard patterns.

---

## 9. Anti-patterns

### A1: Planet and sun as octree colliders

**What people do:** push them into `gatherColliders` so "collisions" covers everything.
**Why it's wrong:** `collideWithShip` would apply mass and closing-speed damage and a rebound off a body of planetary mass, and there is no octree for a planet. Oolite destroys outright.
**Do this instead:** a separate sphere pass that queues `"stellar"` records.

### A2: Fuel or legal status changed directly by the app in flight

**What people do:** let the HUD flow add fuel or clear the bounty when it sees the pod launch.
**Why it's wrong:** the NPC AI reads the standing in the same tick (`npc.playerLaw`), and the replay does not route events. A profile mirror would split the hash (v2.4 decision 3).
**Do this instead:** the sim writes `standing`. The profile changes only through committed events (fuel, equipment, cargo).

### A3: A new `EntityKind` for capsules or hulks

**What people do:** add `"capsule"` and `"hulk"` kinds.
**Why it's wrong:** it ripples through the snapshot, the sanitiser, the view kinds, the render layers and the pod-kind tripwire. Oolite models both as ships with a scan class and flags.
**Do this instead:** kind `"ship"` with `role`, `scanClass`, `derelict` and `crew`.

### A4: Killing the player from the heat step

**What people do:** call `killPlayer` inside `stepPlayerCombat` when the energy reaches 0 through heat.
**Why it's wrong:** it breaks DEATH-01's single call site after the kills and the push (`step.ts:1347-1352`).
**Do this instead:** a `"heat"` record, so the ledger's outcome is the one place that decides death.

### A5: Drawing gameplay from wall-clock input timing

**What people do:** let the sim decide the double press of Escape by elapsed ticks between key events.
**Why it's wrong:** frame cadence would change the outcome.
**Do this instead:** keep the double press in the input layer (as Oolite uses `NSDate`), and send the sim one command.

### A6: Exploding the doppelganger "for the player to see"

**What people do:** delay the rescue so the explosion is visible.
**Why it's wrong:** Oolite explodes it in the same update as `enterDock`. A visible explosion is a divergence that needs a FIDELITY row and reviewer agreement.
**Do this instead:** keep Oolite's timing.

Out of scope, but a risk to name for FEATURES and PITFALLS: flying low enough to feel air friction (below 5 km over a planet of 50-70 km collision radius) shows the planet at a range Wegolite has never been tuned for. Expect noise, atmosphere-shell and depth artefacts. Oolite also tints the sky inside the atmosphere (`setSkyColorRed`, `OOPlanetEntity.m:555-559`). This needs its own owner scope decision.

---

## 10. Internal boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| `stepFlight` ↔ world | read-only `ShipField` (now also the torus buoys) | `stepFlight` still never mutates the world. The doppelganger spawn is `stepSim`'s (`escape-pod.ts`). |
| `stepPlayerCombat` → `resolveShots` | `ShotRequest[]`, `stationScrapes`, **new `heatRecords`** | Same hand-off pattern as the slot scrapes. |
| `stepWorld` → `resolveShots` | NPC heat records via an accumulator (as `heatDeathPush` and `captures` are, `sim.ts`) | The world step never applies damage itself. |
| ledger → `resolveShots` | `LethalHit[]`, `outcome.playerDeath`, **`outcome.abandons`** | Abandonments run before the kills. |
| sim → app | `escapePodLaunched`, `docked{via:"escapePod"}`, `fuelScooped`, `fuelScoopActive`, `wreckExploded`, capsule `cargoScooped` | Routed through `EVENT_KIND_SUBSCRIBER`. A typecheck failure on a missing route is the guard. |
| app → sim | per-step facts: `equipment` (pod, heat shield, scoop), `fuel`, `heatInsulation`, the damaged list | Read-only, never in a command (T-04-19). |
| dock flow (app) ↔ `settleRescuees` (sim, pure) | function call before `unloadHold` | Credits and slaves go to the profile. The crew never reaches the save. |
| render ↔ sim | events only (`wreckExploded`, `shipDestroyed`), the world view for the doppelganger and capsules (NPC model registry by spec key) | The sun geometry reads only the camera and the layout. |

---

## 11. Open questions for the roadmapper and the owner

1. The doppelganger's spec key (decision 6): a new `cobra3-player` NPC record or `cobra3-trader`.
2. Whether NPC heat damage is a ledger record (recommended) or Oolite's immediate in-update kill (FIDELITY row either way).
3. Whether the standing twin-hash re-pin approval extends to v2.5 (it was granted for v2.4).
4. Whether the planet's low-altitude look is in scope at all (section 9).
5. How `has_escape_pod` reads. The shipdata values are fuzzy booleans (0.25 to 0.95, `yes`, `no`). The pod count comes from `oo_unsignedIntForKey` (`ShipEntity.m:10821`), so a fractional value probably counts no passenger pods and only the crew pod launches. Verify this in the capsule phase before porting passenger pods.

---

## Sources

- Repository at `5b7ee184`:
  - `src/sim/sim.ts`, `src/sim/flight/{state,step,torus}.ts`
  - `src/sim/combat/{step,ledger,death,collide,shields,constants,scoop,state}.ts`
  - `src/sim/world/{entity,ids,kill,limits,step,snapshot,serialize,view-impl,eject,debris,placement}.ts`
  - `src/sim/world/population/repop-places.ts`, `src/sim/npc/{collision-chain.ts,behaviours/land.ts}`
  - `src/sim/ai/priority/{helpers,configurations,trees}.ts`
  - `src/persistence/save.ts`
  - `src/app/session/{sim-driver,event-router,hyperspace-controller}.ts`, `src/input/keyboard.ts`
  - `tests/guards/{sun-proximity-tripwire,ai-reachability,pod-kind-fallback}.test.ts`, `tests/acceptance/{thresholds-traffic,traffic-run}.ts`
  - `.planning/PROJECT.md` (Current State, Key Decisions rows on snapshot v4 and v5 and save format 7), `AGENTS.md`
  - todos `2026-11-10-add-planet-and-sun-collision`, `2026-11-30-sun-close-range-corona-geometry`, `2026-12-02-burnt-out-wreck-visible-explosion`, `2026-12-13-unused-save-controller-economy-probe-dep`, `2026-11-20-torus-nearest-surface-live-buoys`, `2026-11-18-wire-the-hud-altitude-bar`
- Oolite checkout at `7437f22`:
  - `src/Core/Entities/PlayerEntity.m` (2243-2256, 2419-2453, 2460-2476, 2627-2737, 5600-5612, 5755-5925)
  - `src/Core/Entities/ShipEntity.m` (340-341, 697, 1944-1999, 2048-2071, 2230-2273, 8638-8656, 10808-10850, 10991-11015, 11183-11240, 11300-11345, 11428-11440, 11556-11636, 11678-11697)
  - `src/Core/Entities/PlayerEntityContracts.m` (61-140), `src/Core/OOCharacter.m` (150-260)
  - `src/Core/CollisionRegion.m` (270-365), `src/Core/Entities/OOPlanetEntity.m` (82, 189, 507-590, 700-711), `src/Core/Entities/OOSunEntity.m` (227-233)
  - `src/Core/Entities/ShipEntity.h` (63-74), `src/Core/Entities/PlayerEntity.h` (304)
  - `Resources/AIs/oolite-shuttleAI.js`, `Resources/Scripts/oolite-priorityai.js` (1036, 2150-2193, 4906, 5579-5589), `Resources/Scripts/oolite-equipment-control.js` (230-239)
  - `Resources/Config/shipdata.plist` (`oolite_template_escape-capsule`, 2085-2130)

---
*Architecture research for: v2.5 Sun, Planet and Pod (Wegolite)*
*Researched: 2026-12-13*
