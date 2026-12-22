# Pitfalls Research

**Domain:** Wegolite milestone v2.5 Sun, Planet and Pod. This milestone adds planet and sun collision, cabin heat from the sun and the atmosphere, Heat Shielding, sun fuel skimming, the close-range sun geometry, the player's escape pod with insurance, NPC escape capsules with rescue rewards, and four small todos. All of it lands on a deterministic fixed-step simulation (`DT = 1/120`, `src/sim/step.ts:8`) that already has a damage ledger, one death path, frozen acceptance runs, docked-only save format 7 and an entity cap of 256.
**Researched:** 2026-12-13
**Confidence:** HIGH for the Oolite behaviour. Every Oolite claim was read from the checkout at `/home/opencode/git/oolite`, pin `7437f22`, and every Wegolite claim from the working tree at `5b7ee184`. MEDIUM for the claims marked "verify", which depend on Oolite's entity update order and collision-pair order and need a headless reference run. MEDIUM for the one three.js fact (Context7, current docs; r187 has no separate index).

Phase names below are topics, not numbers. The roadmap continues at Phase 27 (`.planning/ROADMAP.md:123`). The suggested topics are:

- **F**, foundation: hashed fields, snapshot and save bump, content compile, RNG purposes.
- **COL**, planet and sun collision.
- **GEO**, close-range sun geometry (render).
- **HEAT**, cabin heat, Heat Shielding and overheat damage.
- **SKIM**, sun fuel skimming.
- **POD**, the player's escape pod.
- **CAP**, NPC escape capsules and rescue.
- **TODO**, the four triaged todos.
- **ACC**, milestone acceptance.

## Critical Pitfalls

### Pitfall 1: Heat formulas symmetrised or the insulation divisor applied in one place only

**What goes wrong:**
The port heats the cabin with the cooling formula's shape, or divides only the threshold by insulation. Heat Shielding then protects too much or too little, and Wegolite's time-to-overheat stops matching Oolite's.

**Why it happens:**
Oolite's two branches look alike but are not (`PlayerEntity.m:2658-2676`):

- The insulation value divides `delta_t` everywhere (`deltaInsulation = delta_t / heatInsulation`, `:2663`). That includes the air-friction term `flightSpeed * air_friction * deltaInsulation` (`:2665`), and the energy-damage heat `amount * 0.5 / heatInsulation` (`:5673`).
- The threshold is `heatInsulation * 100` (`:2664`).
- The **heating** branch runs only when `external_temp > heatThreshold && external_temp > ship_temperature`. It moves toward `external_temp` at `SHIP_INSULATION_FACTOR` 0.00175 (`ShipEntity.h:68`), with **no** threshold subtraction (`:2667-2668`).
- The **cooling** branch moves toward `external_temp - heatThreshold` at `SHIP_COOLING_FACTOR` 0.1, only while above 60 (`:2670-2671`).
- Damage starts strictly above 256 and is `delta_t * ship_temperature` (`:2674-2675`).

Heat Shielding adds `oolite_heat_insulation_strength` 1.0 through the equipment script (`equipment.plist:417-427`, `oolite-equipment-control.js:230-239`). It does not set insulation 2 directly. So with the shield, insulation is 2, the threshold is 200, and both heating and cooling run at half speed.

**How to avoid:**

- Extend `coolCabin` (`src/sim/combat/shields.ts:226-235`) to the full Oolite function, keeping its branch order.
- Make insulation a value derived from the installed set: base 1.0 plus 1.0 for an undamaged `EQ_HEAT_SHIELD`. Do not hard-code 2.
- Replace the constant `PLAYER_HEAT_INSULATION` (`src/sim/combat/constants.ts:185`) at every reader, `routeDamage`'s heat line included (`shields.ts:171-177`).
- Pin each branch with a unit test that uses Oolite's numbers:
  - the heating threshold at `d = sqrt(12.5) R` (3.54 R) for insulation 1, and at `d = 2.5 R` for insulation 2;
  - skimming at 1.1 R crosses 256 after about 128 s at insulation 1 (exponential approach, time constant 1/0.00175 s);
  - at insulation 2 the cooling rate halves.

**Warning signs:**

- The shield doubles only the threshold.
- Air friction ignores insulation.
- A test passes with the heating and cooling formulas swapped.

**Phase to address:** HEAT.

---

### Pitfall 2: Air friction read from the camera, the planet's render update, or every planet

**What goes wrong:**
Atmospheric heating fires in the wrong place, or one tick late, or near the station.

**Why it happens:**
Oolite sets the universe-wide `airResistanceFactor` inside the planet's update, and the code is tangled with the sky colour (`OOPlanetEntity.m:507-587`):

- It is gated on the **camera** distance (`cam_zero_distance < _mesopause2`, `:513`) and on the planet having an atmosphere drawable.
- The value comes from the **ship's** true altitude: `1 - (sqrt(zero_distance) - R) / kMesosphere`, where `kMesosphere = 10 * ATMOSPHERE_DEPTH = 5000 m` (`:82`, `:516`, `:568`).
- It is reset to 0 only when this planet is the nearest one (`:583-585`).
- The player then uses `air_friction = 0.5 * factor`, which is forced to 0 below 0.005 (`PlayerEntity.m:2471-2477`).
- NPCs get no air friction at all (`ShipEntity.m:2225-2273`).

The sim has no camera, so a literal port would leak render state into the sim.

**How to avoid:**

- Compute the factor in the sim from the player position and `layout.planet.radius`, which is already `radiusKm * 10` (`src/sim/world/layout.ts:150`).
- Record the camera gate as a FIDELITY divergence. It only matters in external views, and Wegolite has none.
- Apply friction to the player only.
- Keep the 5000 m mesosphere, the 0.005 floor and the 0.5 factor as named constants.
- Do not use the 500 m atmosphere shell (`ATMOSPHERE_DEPTH`) as the friction height.

**Warning signs:**

- A `cam`, `viewpoint` or render import in a `src/sim` file. The sim-purity guard catches the import, but not a camera offset passed in as a number.
- NPCs overheat over the planet.

**Phase to address:** HEAT.

---

### Pitfall 3: A second death path for planet, sun and heat deaths

**What goes wrong:**
A planet impact calls `killPlayer` from the flight or collision code. The result is two `playerDestroyed` producers, or a death that skips the ledger's ordering and the "a dead player takes no further records" rule.

**Why it happens:**
Today the player dies only through the ledger's lethal record, and `resolveShots` calls `killPlayer` exactly once. `tests/guards/player-death-producer.test.ts:7-24` pins that: one push of `playerDestroyed` in `death.ts` and one `killPlayer(` call in `step.ts`.

Oolite's three new deaths do not take damage through shields the way a laser does:

- A stellar contact calls `getDestroyedBy:planet` at once, whatever the shields and energy (`ShipEntity.m:11005-11008`).
- Heat goes through `takeHeatDamage:`. For the player it splits half and half into the fore and aft shields, not by facing, then drains energy, then calls `getDestroyedBy:nil damageType:kOODamageTypeHeat` (`PlayerEntity.m:5755-5783`, `ShipEntity.m:11678-11704`).

**How to avoid:**

- Add new kinds to `HitRecord.kind` (`src/sim/combat/ledger.ts:131-142`), today `"laser" | "scrape"`. Suggested: `"heat"` (the shield split, no cabin heat, no internal-damage roll, no `shipHit` or `HitReaction`, no offence broadcast) and a lethal `"stellar"` (bypasses the shields).
- Extend `PlayerDeathCause.damage` (`src/sim/events.ts:63-66`) to match. Give the game-over cause line plain wording, each with a FIDELITY row: Oolite's damage-type strings are `"hit a planet"` and `"hit a sun"` (`OOShipDamageType.tbl:5-6`).
- Keep `killPlayer` with its single call site. Re-pin the guard only if its rule genuinely changes.

**Warning signs:**

- `player-death-producer.test.ts` fails.
- A heat death rolls equipment damage. Oolite's heat path never calls `takeInternalDamage`, so "overheating damages the ship" means shields and energy only.
- A planet hit is absorbed by a full shield.

**Phase to address:** COL (planet and sun deaths); HEAT (the heat kind).

---

### Pitfall 4: Kill credit or legal change for a planet, sun or heat kill

**What goes wrong:**
An NPC rammed or chased into the planet pays the player a bounty, raises the kill tally, or marks somebody an offender.

**Why it happens:**
In Oolite:

- The killer of a stellar kill is the planet or sun entity (`ShipEntity.m:11007`). For heat it is `nil` (`:11697`).
- `noteTargetDestroyed` and `collectBountyFor` run only for a ship hunter (`ShipEntity.m:11554-11559`; `PlayerEntity.m:6042-6094`).

Wegolite's `creditOf` already returns `NO_ENTITY` for anything that is not the player or a live ship (`src/sim/world/kill.ts:125-136`). The risk comes from a port that books the hit with the "last attacker" as its source, or that gives the planet a static id which `killVictimOf`/`settleKill` then resolve (`src/sim/combat/kill-credit.ts:38-49`).

**How to avoid:**

- Queue every heat record with source `NO_ENTITY`. A stellar record carries the body's own id (`PLANET_ID`, `SUN_ID`), because the game-over line must know the body; `creditedKiller` turns that id into `NO_ENTITY`, so nobody is credited (Phase 29, D-10).
- Add tests at the settlement boundary:
  - the player's laser takes a pirate to 1 energy, the pirate then hits the planet: no bounty, no tally change, no legal change;
  - same with heat.

**Warning signs:**

- `kill-credit-consumers.test.ts` fails.
- `shipKilledOther` is delivered to anyone for a stellar kill.

**Phase to address:** COL, HEAT.

---

### Pitfall 5: Landing ships destroyed by the new planet collider (or exempt from it everywhere)

**What goes wrong:**
Once the planet collides, every NPC flying `LAND_ON_PLANET` explodes before it "lands", because the stand-in retires a ship only when it is fully inside the planet (`src/sim/npc/behaviours/land.ts:19-24`, `:112`). The opposite mistake, a blanket exemption, is also wrong.

**Why it happens:**
In Oolite the exemption is in the **planet's** `checkCloseCollisionWith:` only (`OOPlanetEntity.m:700-712`). The region asks only the first body of each chained pair (`CollisionRegion.m:322-343`). `ShipEntity checkCloseCollisionWith:` returns YES for any non-ship (`ShipEntity.m:1994-1997`). So a landing ship survives only when the planet is `e1` of the pair, which depends on the sorted-list order (verify). Separately, pirates launched from the planet start 250 m above the surface (FIDELITY row "Repopulated pirates, the launch from the planet"). The contact test is `d < R + r_ship` (`CollisionRegion.m:294-299`), so a hull with a collision radius above 250 m would die at once.

**How to avoid:**

- Take the pair order from the existing collision-chain port (`src/sim/npc/collision-chain.ts`), which already sorts the planet and the sun as chain bodies.
- Measure in headless Oolite (`tools/oolite-reference/run-remote.sh`) whether landing ships near the planet's −z pole die, before choosing the exemption rule.
- Record the result as faithful or as a divergence.
- Check every catalogue hull's collision radius against the 250 m launch altitude.

**Warning signs:**

- The traffic run's planet-launch floor drops to 0.
- R4's "landing ship whose wake is cancelled" exemption never triggers.
- `shipDestroyed` events appear at the planet in the 20-seed run.

**Phase to address:** COL. Rerun all three acceptance runs (see Pitfall 18).

---

### Pitfall 6: Collision radius taken from the drawn atmosphere or corona, not the body radius

**What goes wrong:**
The player dies in thin air, or flies 500 m into the planet mesh first. The sun kills at the corona edge (`R x (1 + 8 x flare)`).

**Why it happens:**
The render has three larger radii: the atmosphere shell `R + 500`, `coronaRadius` (`src/render/bodies/sun.ts:65-66`), and Oolite's own `cam`-based atmosphere growth (`OOPlanetEntity.m:560-566`).

Oolite collides at `collision_radius`:

- the planet: `radius_km * 10` (`OOPlanetEntity.m:120`);
- the sun: its disc radius. Wegolite already clamps it as Oolite does (`src/sim/world/layout.ts:169-173`).

The ship side uses the ship's collision radius, a sphere test with no octree (`CollisionRegion.m:294-299`, `ShipEntity.m:1990-1997`).

There is also a tessellation gap. The planet mesh is a `SphereGeometry` of 192 x 96 segments (`src/render/bodies/planet.ts:57-58`, `:291`). Its flat facets sit up to `R(1 - cos(pi/96))`, about 22 m for R = 41 km, inside the true radius. The atmosphere and friction height (5 km) is far above that.

**How to avoid:**

- Read only `layout.planet.radius`, `layout.sun.radius` and the entity's `radius` in the sim.
- Add a guard test that the sim never imports a render radius.

**Warning signs:**

- Deaths with the altitude dial still above 0.1.
- A sun death while the disc is still small on screen.

**Phase to address:** COL.

---

### Pitfall 7: New per-tick state that breaks cadence hashes or the replay against Oolite

**What goes wrong:**
The world hash differs between 30, 60 and 144 Hz. Or every combat golden moves when only the sun changed. Or fuel units land on different ticks from Oolite's traces.

**Why it happens:**
This milestone adds four kinds of state:

1. A per-tick fuel accumulator (Oolite's GLfloat `fuel_accumulator`, with an `(float)` cast on every increment: `PlayerEntity.m:2643-2650`).
2. Cabin heat steps, `(float)`-cast in Oolite (`:2665-2671`), where Wegolite's `coolCabin` is float64 today (`shields.ts:230-233`).
3. An NPC temperature, which Wegolite does not have (FIDELITY row "NPC cabin temperature and `heat_insulation`: not compiled").
4. An escape-sequence timer.

Any of these computed from the frame delta, in the HUD model or the event router, breaks the cadence tests. Adding the NPC temperature also makes every laser hit on an NPC write hashed state (`ShipEntity.m:11432-11439`), so every combat golden and twin hash moves at once.

**How to avoid:**

- Do all of it in the fixed step.
- Use `Math.fround` at each of Oolite's casts, as `burnInjectorFuel` does (`src/sim/npc/flight.ts:186-201`).
- Land every new hashed field in one deliberate world snapshot bump in F, the pattern of Phases 15 and 21, with pristine-omit for the defaults (cabin 60, accumulator 0 or 1).
- Re-pin goldens only with a measured cause. The standing re-pin approval is recorded for v2.4; for v2.5 the question goes to model consensus (memory: test decisions by model consensus).
- Write a cadence-hash test that skims the sun and one that burns in the atmosphere.

**Warning signs:**

- `src/sim/cadence.test.ts`-style tests disagree only in sun or atmosphere scenarios.
- Hash diffs in combat-only fixtures after a "sun-only" change.

**Phase to address:** F (the bump), then HEAT and SKIM.

---

### Pitfall 8: The NPC fuel accumulator is inside `InjectorState`

**What goes wrong:**
NPC sun-skimming, or any NPC fuel gain, has nowhere to accumulate for a ship without injectors. Alternatively a separate accumulator is added and drifts from the injector's.

**Why it happens:**
Oolite has one `fuel_accumulator` per ship. Injection subtracts from it and wraps below 0 (`PlayerEntity.m:2773-2778`, `ShipEntity.m:5845-5853`). Scooping adds to it and wraps above 1 (`ShipEntity.m:2243-2250`). It starts at **1.0** for an NPC (`ShipEntity.m:557`) and **0.0** for the player (`PlayerEntity.m:1885`).

Wegolite stores the NPC's accumulator in `entity.injector.accumulator` (`spawn.ts:545`, `:1033`), which is `null` without injectors. The player has no injectors at all (`src/sim/flight/drift.ts:17`). Oolite also runs NPC skimming in the engine for any ship with a scoop that comes within 1.155 R (`ShipEntity.m:2236-2251`), independently of the recorded cut of the AI's sun-skim behaviour (FIDELITY row "NPC sun-skimming in the trader reach").

**How to avoid:**

- Decide in F: either lift the accumulator out of `InjectorState` (a snapshot change), or keep engine-level NPC skimming as a recorded cut.
- Give the player its own field with initial value 0. Name it so that a later player-injector port (CBT-21) shares it.

**Warning signs:**

- `injector?.accumulator` reads in the scoop code.
- A player accumulator initialised to 1.

**Phase to address:** F, SKIM.

---

### Pitfall 9: Fractional fuel, or skimming keyed on the wrong speed or scoop test

**What goes wrong:**
The tank holds 69.7. The hyperspace check then refuses with "insufficient fuel", because `Number.isSafeInteger(fuel)` fails (`src/sim/hyperspace/countdown.ts:191-192`). Or skimming works while drifting with zero flight speed, or with a damaged scoop.

**Why it happens:**
Oolite's skim rules (`PlayerEntity.m:2643-2653`):

- Fuel is integer tenths of a light year.
- Fuel rises by 1 per accumulator wrap.
- The increment is `delta_t * flightSpeed * 0.010 / fuelChargeRate`. `flightSpeed` is the Aristotelian speed, not the Newtonian drift.
- It needs `alt1 = R^2/d^2 > 0.75` (`d < 1.155 R`) and `fuel < fuelCapacity`, and it needs `hasFuelScoop`.
- `hasFuelScoop` is an exact-key test, so a damaged scoop does not count.

**How to avoid:**

- Keep the profile's fuel an integer.
- Read `state.speed`, not the drift.
- Add a `providesFuelScoop` next to `providesCargoScoop` (`src/sim/player/outfitting.ts:156-163`).
- Freeze the accumulator, without resetting it, when the tank is full.
- Show the `fuel-scoop-active` text as HUD state, not as one event per tick. Oolite re-arms a 1 s countdown message every frame (`:2652`).

**Warning signs:**

- `fuel % 1 !== 0` anywhere.
- 120 HUD message events per second.

**Phase to address:** SKIM.

---

### Pitfall 10: `fuelChargeRate` ported with the trade-in factor, which fires the hull-wear tripwire

**What goes wrong:**
The skim port reads `ship_trade_in_factor` (`PlayerEntity.m:11413-11424`), and `tests/guards/hull-wear-tripwire.test.ts:17-24` fails. The same happens if the doppelganger copies `tradeInFactor` (`ProxyPlayerEntity.m:60`).

**Why it happens:**
Oolite's player rate is 1.0 at the new-commander factor 95. The 1.1x to 1.25x branch applies only at 75-90. Mass-dependent rates are on (`Universe.h:173-175`) but give 1.0 for the player's own base mass. NPCs get `calcFuelChargeRate(mass)` (`ShipEntity.m:7002-7016`).

**How to avoid:**
Port the player's rate as the constant 1.0, with a FIDELITY row tying it to `SHIP_TRADE_IN_FACTOR = 95`. Read no trade-in token. Leave the hull-wear todo closed out of scope.

**Warning signs:**
The hull-wear tripwire fails in a SKIM or POD plan.

**Phase to address:** SKIM, POD.

---

### Pitfall 11: Sun heat shipped without the close-range geometry (the tripwire bypassed)

**What goes wrong:**
Sun heat makes players fly to 1.1-3.5 R, the range where Wegolite's sphere and eye-facing plane look wrong. At 2 R the RMS error is about 72-86 levels per system, and below 1.72 R the corona is hidden entirely in Lave (todo `2026-11-30-sun-close-range-corona-geometry.md`, measured table). Or someone renames tokens to get past `tests/guards/sun-proximity-tripwire.test.ts`.

**Why it happens:**
The tripwire keys on `EXTERNAL_TEMPERATURE = 0` (`src/sim/combat/constants.ts:199`), on a new reader of it, and on the tokens `SUN_TEMPERATURE`, `SHIP_INSULATION_FACTOR`, `external_temp` and the like (`sun-proximity-tripwire.test.ts:52-53`). The HEAT plan has to trip it, which is its purpose.

**How to avoid:**

- Order GEO before HEAT, or put both in one plan.
- Retire the tripwire in the commit that ports the geometry, as the todo says ("Retire the tripwire in the change that ports the geometry"). Rewrite E-230's geometry sentence. Validate against a close-range capture at 2, 3 and 4 R plus one inside 0.456 R.
- Never weaken the token list.

**Warning signs:**

- A HEAT plan whose file list contains no `src/render/bodies/sun.ts`, while GEO is not done.
- A tripwire edit that is neither its retirement nor a recorded narrowing.

**Phase to address:** GEO (before HEAT).

---

### Pitfall 12: Close-range ring geometry with the wrong basis, culled rings or wrong depth

**What goes wrong:**
Three ways:

- The corona flips by 180 degrees of roll near the pole, or shimmers.
- Rings behind the eye are culled, which removes Oolite's bright band, or they are left to smear when clamped badly.
- The new shader's depth disagrees with the log-depth scene.

**Why it happens:**

- **Pole.** `corona.lookAt(eye)` builds its basis from up (0, 1, 0) and degenerates at the pole (todo, "lookAt roll near the pole"). Oolite builds the billboard itself (`OOMatrixForBillboard`, `OOSunEntity.m:243`).
- **Rings behind the eye.** Ring `rho` is pulled toward the eye to `z = -r^2 rho^2 / d`. When `rho > d` it lies behind the eye: Oolite's guard `inner_radius >= z_distance` is commented out (`OOSunEntity.m:440`), so Oolite lets clipping draw the visible part.
- **Depth.** The renderer uses `logarithmicDepthBuffer: true` (`src/app/boot.ts:75-76`). A custom `ShaderMaterial` must then include `logdepthbuf_pars_vertex`/`logdepthbuf_vertex`/`logdepthbuf_pars_fragment`/`logdepthbuf_fragment` (Context7, three.js current docs; the define is `USE_LOGARITHMIC_DEPTH_BUFFER` since r180). `planet.glsl.ts:101-122` shows the pattern. The current corona is a `MeshBasicMaterial` (`sun.ts:351-358`), which gets this for free.
- **Near plane.** `CAMERA_NEAR` is 0.5 m (`src/render/system-scene.ts:68`). Ring 0 is pulled to `d - R^2/d` from the eye, which goes to 0 at the surface.

**How to avoid:**

- Build the billboard basis by hand.
- Compute `d` in a vertex shader from a uniform, not from a per-frame buffer upload.
- Keep the ring triangles behind the eye and let the GPU clip them. Decide what Oolite shows by measurement, not by culling.
- Copy the log-depth chunks.
- Register the new material in `tests/guards/tone-map-coverage.test.ts`.
- Load the `threejs-shaders` and `render-skills-pointer` skills for the plan.

**Warning signs:**

- Corona tests pass at 7 R but there is no 1.5-2 R case.
- A ring that vanishes at `d < r4`.
- Depth fighting between the fan and NPC hulls near the sun.

**Phase to address:** GEO.

---

### Pitfall 13: Placement order and output contract broken by the new sun parts

**What goes wrong:**
The rings read the eye distance of the previous frame. Or the star glare is drawn after the output pass, or with straight alpha.

**Why it happens:**

- `applyFrame` places the corona (`placeRelative`) before `scene.sun.update(elapsedSeconds, scene.camera)` turns it, and `update` reads the corona's position (`src/render/sync.ts:122-125`). No test enforces that order.
- The render uses the **camera** distance (Oolite's `cam_zero_distance`, `OOSunEntity.m:341`, `:590`), and the camera sits at `VIEW_OFFSET` from the ship (`sync.ts:113-116`). The sim uses the **ship's** distance (`zero_distance`, `Entity.m:858-859`). Mixing them moves the glare onset or the heat onset.
- Oolite draws `drawStarGlare` after `drawDirectVisionSunGlare` in the overlay state, before the HUD (`Universe.m:4656-4666`), with `GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA`. Rule P (`src/render/exposure.ts`, "Rule P") requires colour x alpha in RGB before the tone map.

**How to avoid:**

- Add a test that pins the order "place, then update".
- Pass the camera distance to the render only and the ship distance to the sim.
- Draw the star glare as a second overlay of the `sun-glare.ts` kind (depth off, premultiplied), with alpha `0.005 x (1 - alt/corona)^2` inside `corona = 16 x flare x R`.

**Warning signs:**

- Glare that pops one frame late.
- A brighter or darker overlay on the per-material route than on the HDR route.

**Phase to address:** GEO.

---

### Pitfall 14: The escape pod as a death, or the game-over flow reused for it

**What goes wrong:**
Eject posts `playerDestroyed`, plays the explosion, shows game over, or resets the kill tally. Or the pod reuses `"dead"` mode, which then cannot dock.

**Why it happens:**
Oolite's `launchEscapeCapsule` (`PlayerEntity.m:5806-5913`) is not a death. It:

- sets `STATUS_ESCAPE_SEQUENCE`;
- swaps the mesh to `escape-capsule`;
- gives the pod energy 25 and a launch velocity of the doppelganger's velocity plus 15 up and minus 90 forward;
- removes the first item providing `EQ_ESCAPE_POD`;
- clears cargo, the legal status and part of the player's roles;
- advances the clock.

After `ESCAPE_SEQUENCE_TIME` = 10 s (`PlayerEntity.h:304`) it blows up the doppelganger with `becomeExplosion` (no `noteKilledBy`, so nobody is credited) and calls `enterDock:` at the main station (`:2678-2736`). Game over happens only without a dock target (`:2727-2736`). Wegolite always has a main station, so that branch cannot be reached today.

**How to avoid:**

- Add a new `FlightMode` member, for example `"escapePod"` (`src/sim/flight/state.ts:23`). The dead-mode guard (`tests/guards/dead-mode-gates.test.ts`) then forces a review of every mode comparison. Re-pin it per file after review.
- Do not build the no-station game-over. Add a tripwire that fails when a system without a main station, interstellar space, or a destroyable main station appears.

**Warning signs:**

- `dead-mode-gates` passes without a re-pin (the new mode is reached through an existing literal).
- An `escape` string inside `killPlayer`.

**Phase to address:** POD.

---

### Pitfall 15: The rescue bypasses or duplicates the docking path

**What goes wrong:**
The rescued player docks without the normal docking effects:

- the shields and energy restore (DOCK-10);
- the dock checks and fines;
- the station screens, the market and the docked-save state.

Or the player is fined as an offender because the legal status is cleared after the fine check. Or a fugitive is refused clearance mid-rescue.

**Why it happens:**
Oolite routes the rescue through `enterDock:` (`PlayerEntity.m:2726`), the normal docking. It clears the legal status twice, at eject (`:5893`) and at the end (`:2682`), and sets `DOCKING_CLEARANCE_STATUS_NOT_REQUIRED` (`:5832`). Wegolite has an instant-dock precedent with a clock delta (`src/sim/dock/computer.ts:98`) and the fine-on-docking code (`src/sim/law/dock-check.ts`, `marksForFinesOnDocking`).

**How to avoid:**

- Route the rescue through the one docking entry point, with clearance bypassed.
- Clear the legal status before the dock check.
- Do **not** add an autosave on rescue. Oolite autosaves only at launch (`PlayerEntityControls.m:4174-4186`), as Wegolite does (SAVE-R2). A reload after a rescue gives back the pre-launch state in both games; record that as faithful.

**Warning signs:**

- A second "docked" setter outside the dock code.
- A fine report after a rescue.
- Shields not full after a rescue.

**Phase to address:** POD.

---

### Pitfall 16: Eject edge cases: docked, launching, paused, countdown, torus, same-tick lethal hit

**What goes wrong:**

- An eject in the hyperspace countdown leaves the attempt armed, so a stale countdown fires later.
- An eject at torus speed gives the doppelganger 11 km/s.
- An eject while launching or docked works.
- A lethal hit in the eject tick kills the player in the pod.

**Why it happens:**
Oolite's rules:

- It polls the eject key only in `STATUS_IN_FLIGHT` and `STATUS_WITCHSPACE_COUNTDOWN` (`PlayerEntityControls.m:659-662`), and only when not paused (`:1099`).
- `abandonShip` refuses a docked player (`ShipEntity.m:11578-11582`).
- `launchEscapeCapsule` returns at once for a dead player (`PlayerEntity.m:5815-5816`) and clamps `flightSpeed` to the maximum before it spawns the doppelganger (`:5833`).
- After the eject, `takeEnergyDamage` returns at once (`:5609-5610`), and `canCollide` is NO (`:2242-2249`).
- The cabin-temperature branch is skipped during the sequence (`:2658`), but the skim block above it still runs (`:2627-2654`).

**How to avoid:**

- In the sim command handler:
  - refuse unless in flight or in the countdown;
  - clear the hyperspace attempt, as `killPlayer` does (`src/sim/combat/death.ts:80-81`), without a cancelled event;
  - disengage the torus;
  - apply the eject before the tick's ledger, so that later records are skipped.
- Keep the 0.20 s double-press window in the input layer (`src/input/keyboard.ts:73-76`), out of the sim.
- Make sure an Escape consumed as screen Back does not count as the first press (`ESCAPE_SCREEN_CONTEXTS`).
- Count the 10 s in integer ticks. Oolite uses `shot_time > 10.0`, strictly, so state the boundary tick and test it at all three cadences.

**Warning signs:**

- A countdown event after a rescue.
- The pod takes `shipHit`.
- The doppelganger moves faster than 350 m/s.

**Phase to address:** POD.

---

### Pitfall 17: The doppelganger cannot be spawned, is mis-credited, or is held outside the sim

**What goes wrong:**

- `spawnEntity` refuses the doppelganger, because the player's key is not in the 29-record NPC catalogue (FOUND-16, "spawnEntity refuses malformed input").
- The cap refuses it and the eject then fails.
- Its id is kept in the session, which breaks `tests/guards/entity-id-scope.test.ts`.
- It explodes into the player's cargo.

**Why it happens:**
The doppelganger is a `ProxyPlayerEntity` of the player's ship key: `CLASS_NEUTRAL`, `nullAI`, owner the player, thrust 0, drifting at `v_forward x flightSpeed` (`PlayerEntity.m:5785-5845`). If it is nil, Oolite still runs the sequence (`if (doppelganger)`, `:5836`). Its death by an NPC laser is an ordinary kill of a clean neutral ship: the NPC is credited, a bounty of 0, and the offence broadcast applies to the NPC. At the rescue, the weak reference may already be nil.

**How to avoid:**

- Compile the Cobra Mk III player record as a spawnable hull in the content build. Do not hand-edit generated JSON.
- Keep the doppelganger id in sim state (the flight or world state). Entity ids are never reused within a world (`src/sim/world/ids.ts:12`), so a stale id cannot hit a new ship, but the rescue must still treat an already dead doppelganger as a no-op (`killShip` returns false, `kill.ts:185-195`).
- Let the eject succeed with no doppelganger.
- Give the doppelganger an empty hold.

**Warning signs:**

- An `EntityId` import under `src/app`.
- The eject fails in a busy system (more than 243 live entities, `DEBRIS_ENTITY_LIMIT`).

**Phase to address:** F (content compile), POD.

---

### Pitfall 18: Frozen acceptance runs broken by capsules, hulks or stellar deaths

**What goes wrong:**
The 20-seed, collisions or traffic run fails on frozen rules after capsules or planet collisions land. Changing a threshold needs the owner's `Detector-change-approved-by-owner` trailer (AGENTS.md, "Docker workflow").

**Why it happens:**

- An abandoned hull switches to `nullAI`, becomes `CLASS_CARGO`, leaves its group and frees its escorts (`ShipEntity.m:11589-11625`). If it stays a "priority ship", it breaks R4 (a pending wake) and R5 (idle window) in `tests/acceptance/thresholds-traffic.ts:31-60`.
- Capsules fly `oolite-shuttleAI.js` (`shipdata.plist:2085-2131`, `Resources/AIs/oolite-shuttleAI.js`), which is not ported (shuttles are "later"). A capsule with a priority module and no tree trips R1 `noBehaviour`.
- Planet and sun deaths change death counts and traffic floors.

**How to avoid:**

- Decide the capsule AI in CAP before the first spawn: port the shuttle tree, or make capsules inert, non-priority bodies, as a recorded cut.
- Move a hulk out of the priority set at abandonment.
- Run all three acceptance runs on the remote after COL and after CAP, because both touch `src/sim/npc/**`, `src/sim/world/**` and the collision code. Record the results in the SUMMARYs.

**Warning signs:**

- R1, R4 or R5 violations that name an `escape-capsule` spec key or a ship with `scanClass` `CLASS_CARGO`.

**Phase to address:** CAP, COL, ACC.

---

### Pitfall 19: NPC ejection inline in the ledger, with stream and legal-order side effects

**What goes wrong:**

- A capsule spawns mid-ledger, which breaks the rule "no damage or spawn mid-resolution" (`ledger.ts:7-11`).
- Or the 25 % roll draws from the `combat` stream and moves every combat golden.
- Or later records of the same tick treat the hulk as a crewed ship, or the reverse.

**Why it happens:**
Oolite's rules:

- It rolls `(ranrot_rand() & 3) == 0` inside `takeEnergyDamage`. The roll happens only when energy is below 1/8 of maximum (or below 64 and below twice the hit) and the ship has a pod (`ShipEntity.m:11566-11572`).
- It abandons the ship at once, so a later hit in the same frame lands on a `CLASS_CARGO` hulk.
- A hulk broadcasts no offence (offence classes, `src/sim/world/offence.ts:22-27`).
- A hulk's kill pays its **full** bounty and counts as a kill. `killIsCargo` excludes `isHulk` (`PlayerEntity.m:6071-6079`).
- A capsule pays 1/10 of its bounty and no kill award.
- Killing a capsule changes no legal status in Oolite.

**How to avoid:**

- Add a new stateless RNG purpose. `"eject"` is already taken by cargo jettison (`src/sim/rng.ts:101-104`, code 12), so use something like `"capsule"` code 16. Fork it per victim and tick.
- Queue the abandonment as a hit reaction applied in the ledger's order, and have later records of the tick read the hulk state.
- Test the hulk-bounty and capsule-bounty rules at the settlement boundary.
- Do not invent a legal penalty for killing a capsule (the fidelity rule).

**Warning signs:**

- A combat golden moves in a commit that only adds capsules.
- A `"capsule"` purpose stored on entities.

**Phase to address:** CAP.

---

### Pitfall 20: Capsule crew, legal status and reward computed the easy way

**What goes wrong:**
The rescue pays the ship's bounty x 10, or treats the capsule as plain slaves. Or the crew's legal status is the max or sum of the ship's and the character's.

**Why it happens:**

- The crew's status is `[self legalStatus] | [ch legalStatus]`, a **bitwise OR** (`ShipEntity.m:10829-10833`).
- A pirate character has `0x08 | (a & b)`, masked to `0x7f` (`OOCharacter.m:224-230`), so it is never clean.
- Trader insurance comes from `gen_rnd_number() & 3`: 0, 125, 250 or 500 (`:231-248`). Police get 125, a hunter 500 one time in four.
- On docking, `processEscapePods` pays (`PlayerEntityContracts.m:60-140`):
  - capture: `(5 + government) x legalStatus` decicredits;
  - insurance: `10 x insurance`;
  - when the rescuee has both, it chooses with a `Ranrot() & 7` draw against the government, or takes capture when the reward is at least the insurance.
  - A clean rescuee with no insurance becomes 1 t of slaves.
- The capsule itself carries 1 t of slaves (`launchPodWithCrew`, `ShipEntity.m:2047-2069`).
- Crew are created at spawn with `Ranrot() & 255` draws (`Universe.m:1991-1995`, `:2557-2560`, `:2643-2646`). Wegolite has no crew concept (`src/sim/npc/proximity.ts:87-90`).

**How to avoid:**

- Port the reward table exactly (credits are already decicredits, `src/sim/player/profile.ts:7`).
- Derive crew facts from a new stateless purpose per ship id. Do not draw at spawn: a spawn draw would shift the population streams and fixtures.
- Record the character-seed divergence if `genSeed` is not ported.
- Process the capsules at docking **before** the hold becomes the manifest and before any docked snapshot.

**Warning signs:**

- `slaves` appear in the manifest where a reward was due.
- Population fixtures move in a CAP commit.

**Phase to address:** CAP.

---

### Pitfall 21: Capsules modelled as a plain cargo pod or a plain ship, so a code path is missed

**What goes wrong:**
The scoop refuses capsules, or capsules lose their AI, or the jettison of a scooped capsule tumbles it with four random draws.

**Why it happens:**
A capsule is a flying ship with an AI **and** `CLASS_CARGO`, `cargo_type CARGO_SLAVES` (`shipdata.plist:2085-2131`). Wegolite's scoop requires `pod.kind === "cargo"` (`src/sim/combat/scoop.ts:146-147`). `ejectPod` ports only the true-cargo branch of `dumpItem:`. The crew branch orients the capsule away from the ship with no random roll, pitch or orientation (`ShipEntity.m:10958-10967`). `ignoreUnpowered` scans skip `CLASS_CARGO` (`src/sim/world/view-impl.ts:178`). NPC collectors also take capsules, because they have a commodity (`src/sim/npc/behaviours/collect.ts:46`).

**How to avoid:**

- Decide the entity kind in F (a snapshot field).
- Audit every `kind ===` and `scanClass ===` site for capsules.
- Add the crew branch to `ejectPod` without moving the true-cargo draws, and pin the existing jettison goldens unchanged.

**Warning signs:**

- Capsules that cannot be scooped.
- Jettison goldens move.

**Phase to address:** F, CAP.

---

### Pitfall 22: The entity budget and the debris reserve ignore capsules, hulks and the doppelganger

**What goes wrong:**
A fight in a populated system starves its own debris. Or the measured reserve test (`POPULATION_DEBRIS_RESERVE` = 104, `src/sim/world/limits.ts:402`, recomputed by `debris-reserve.test.ts`) is quietly wrong. Or hulks pile up for ever.

**Why it happens:**

- Oolite has no cap (2048), and wrecks are already refused above 127 live entities (todo `2026-12-11-wrecks-never-spawn-in-busy-systems.md`).
- Each abandonment adds a capsule, plus passenger capsules when `has_escape_pod` is an integer above 1 (`ShipEntity.m:10821-10847`). The hulk stays.
- The police's self-destruct timer of 10 s (`oolite-priorityai.js:5579-5589`, used by the police and defence AIs) is a recorded cut (FIDELITY row "Escape-pod response of the priority AI").
- If a capsule spawn is refused at the cap, Oolite's `abandonShip` does not turn the ship into a hulk either (`launchEscapeCapsule != NO_TARGET`, `ShipEntity.m:11589`).

**How to avoid:**

- Re-measure W, the debris of one kill, with the abandonment included, and update the reserve with its test.
- Port the self-destruct timer, or re-justify the cut now that ships do eject.
- Make a refused capsule leave the ship un-abandoned.

**Warning signs:**

- R6 or R7 near their limits in the traffic run.
- Hulks still live at the 300 s horizon.

**Phase to address:** CAP.

---

### Pitfall 23: Stale "nothing ejects" assumptions left in code and FIDELITY

**What goes wrong:**
Capsules exist, but police never scan for them, the AI's `equipment("EQ_ESCAPE_POD")` returns false, and the reachability manifest still says `none`.

**Why it happens:**
Several v2.4 choices were justified by "no NPC ejects":

- `view-impl.ts:1112-1115` returns false;
- `conditionScannerContainsEscapePods` is always false (`src/sim/ai/priority/conditions-law.ts:62-67`);
- the keyboard has no eject command (`src/input/keyboard.ts:73-76`);
- `has_escape_pod` is not compiled (FIDELITY row "NPC escape pod");
- the self-destruct cut and the police capsule scan (FIDELITY row "Scan of the police for escape capsules").

`tests/guards/ai-reachability.test.ts:33-38` fails as soon as `shipLaunchedEscapePod` gets a producer.

**How to avoid:**
Make a checklist in CAP's plan, one line per item above: port it or re-record it. Update the reachability manifest (`tools/ai-harness/ai-reach.ts`) in the same commit.

**Warning signs:**
FIDELITY rows that still say "in v2.4" after CAP.

**Phase to address:** CAP.

---

### Pitfall 24: Heat Shielding and the escape pod forgotten in the damageable, save and repair sets

**What goes wrong:**
Buying the shield or the pod works, but a damaged one still protects or still ejects. Or a save with the item is rejected or drops it. Or the repair does not restore insulation.

**Why it happens:**
Both items have the default `damage_probability` 1.0 (`OOEquipmentType.m:247`; only seven items set 0 in `equipment.plist`). Both are single-instance, F3-sold items: `EQ_ESCAPE_POD` with tech-level field 6 and 10000 decicredits (1,000 ₢), `EQ_HEAT_SHIELD` with tech-level field 4 and 15000 decicredits (1,500 ₢). A damaged shield calls `$equipmentDisable`, which removes the insulation (`oolite-equipment-control.js:236-239`). `hasEscapePod` is an exact-key test (`ShipEntity.m:3615`). Wegolite keeps `VISIBLE_EQUIPMENT_KEYS`, `SINGLE_INSTANCE_KEYS` and `DAMAGEABLE_EQUIPMENT_KEYS` (`src/sim/player/outfitting.ts:84-128`), the save allow-list, and `tests/guards/damageable-equipment.test.ts`, which compares against the compiled catalogue.

**How to avoid:**

- Add both keys to all lists in F, in Oolite's `equipment.plist` order.
- Compute insulation from installed minus damaged.
- Test a damaged pod that refuses the eject, and a repaired shield that restores the threshold of 200.

**Warning signs:**
`damageable-equipment.test.ts` fails on the compiled `damageProbability`.

**Phase to address:** F, HEAT, POD.

---

### Pitfall 25: The rescue clock advance drawn from the wrong stream or applied as ticks

**What goes wrong:**
The rescue freezes the tab while it steps 8 days of ticks. Or the clock advance moves an existing stream. Or wormhole expiry and other clock readers misbehave.

**Why it happens:**
Oolite adds `43200 + 5400 x (ranrot_rand() & 127)` seconds (12 h to about 8.4 days) to `ship_clock_adjust` (`PlayerEntity.m:5824-5831`). That is a clock offset, not simulated time. Wegolite's `clockSeconds` already takes jumps (`src/sim/flight/step.ts:488`, `src/sim/dock/computer.ts:98`, the fine in `event-router.ts:414`). NPC wormhole following compares `expiryTime` with the clock (`src/sim/ai/priority/behaviours.ts:509`, `:640`).

**How to avoid:**

- Add the seconds to `clockSeconds` once.
- Draw them from a new stateless purpose (not `"eject"`).
- Leave `flightTime` (station roll, planet spin) alone.
- Test that a world with live wormholes reacts as Oolite does: they expire.

**Warning signs:**
A loop over ticks in the rescue. `flightTime` jumps.

**Phase to address:** POD.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Keep NPC temperature out (recorded cut) and heat only the player | No snapshot change, no golden moves | NPCs fly through the sun's heat zone untouched; sun-skim AI cannot be ported later without the bump | Only if the owner scopes v2.5 to player heat; record a FIDELITY row and a tripwire on the first NPC near-sun behaviour |
| Exempt every `LAND_ON_PLANET` ship from planet collision | Landing works at once | Diverges from Oolite's pair-order quirk; hides a measurable difference | Only after a reference measurement says the quirk never shows in stock play, with a FIDELITY row |
| Make capsules inert, non-AI bodies | No shuttle-AI port; acceptance R1/R4 stay green | Capsules never dock or land; the police capsule scan stays cut; the visible behaviour differs | Acceptable for v2.5 as a recorded cut if the owner agrees; never silently |
| Port the player's `fuelChargeRate` as 1.0 | Avoids the hull-wear tripwire | Wrong once hull wear lands | Acceptable now, tied to the hull-wear todo |
| Draw new RNG from an existing stream | Less code | Moves every golden of that stream | Never |
| Compute skim, heat or friction in the HUD model from the frame delta | Quick visual | Breaks cadence hashes and determinism | Never |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Damage ledger (`src/sim/combat/ledger.ts`) | Heat or stellar damage as a `"laser"` or `"scrape"` record (heats the cabin, rolls internal damage, posts `shipHit` and offence) | New record kinds with Oolite's rules (Pitfall 3) |
| Death path (`death.ts`, `player-death-producer.test.ts`) | A second `killPlayer` call | Lethal record, the same single call |
| Mode gates (`dead-mode-gates.test.ts`) | Reusing `"dead"` or `"launching"` for the pod | New `FlightMode` member and a per-file review |
| Torus (`src/sim/flight/torus.ts:53-71`) | Reusing `nearestSurfaceDistance` for collisions, or changing it for live buoys without the world as a read-only ship field | Separate stellar-contact test; the live-buoy todo passes buoys the way the jump blockage does (`ShipField.buoy(key)`) |
| Collision chain (`src/sim/npc/collision-chain.ts`) | Testing planet contact outside the chain, so the pair order is lost | Use the chain's order for e1/e2 (Pitfall 5) |
| Wreck burn-down (`src/sim/world/debris.ts`, E-80) | A generic NPC temperature applied to wrecks | Wrecks keep the closed form (insulation 1e7, `ShipEntity.m:1613-1614`) |
| Burnt-out wreck todo (`2026-12-02-burnt-out-wreck-visible-explosion.md`) | A one-off event for wrecks only | One render-side "exploded, no kill" signal, also used by pods and plates destroyed by the planet or sun, which today post nothing (`killShip`, `kill.ts:198-205`) |
| Blast accumulator (`src/sim/sim.ts:243`, `heatDeathPush`) | A second accumulator for NPC heat or stellar deaths | Reuse the same push path; rename only with care (the name already means wreck burn-outs) |
| Content build | Hand-editing generated JSON for `has_escape_pod`, `heat_insulation`, the capsule and Cobra player records | Compile in `tools/oolite-ingest`; `assets:check`; vendor `oolite_escape_capsule.dat` and its textures with NOTICE/ASSETS.md and `CHECKSUMS.sha256` rows (CC BY-NC-SA 3.0) |
| NPC insulation sources | Only the shipdata `heat_insulation` | Four sources: shipdata, the `hasHeatShield ? 2 : 1` default (`ShipEntity.m:697`), the populator's sunskim-trader write of 6 (`oolite-populator.js:1467-1473`), and inheritance by escorts and station police (`ShipEntity.m:1759-1760`, `StationEntity.m:1355-1356`) |
| Fuel injector / scoop accumulator | Two accumulators | One per ship, as Oolite has (Pitfall 8) |
| Damaged-equipment-in-use tripwire (`tests/guards/damaged-equipment-in-use.test.ts`) | Porting Oolite's escape sequence under its own name (`performAutopilotUpdates`, `PlayerEntity.m:2419-2421`) and spelling `autopilot` in `src/`, which trips the tripwire; then "fixing" it by retiring or narrowing the tripwire | v2.5 has no autopilot, galactic-jump or ANA consumer, so the tripwire stays as it is: name the pod step without the token (for example `stepEscapeSequence`); retire a trigger only with its consumer, as the todo `2026-11-21-damaged-equipment-in-use.md` says |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Ring geometry rebuilt and uploaded every frame | Frame-time spikes near the sun | Vertex shader with a uniform `d` | Every frame within about 12 R |
| Per-NPC sun distance with `sqrt` for every entity every tick | Tick cost rises with 152+ entities | Squared distances; `alt1 = R^2/d^2` needs no root (Oolite's own form) | Busy systems at 120 Hz |
| One HUD message event per tick while skimming | Event queue and HUD churn | HUD state with a 1 s countdown | Immediately when skimming |
| Hulks never removed | Entity count creeps toward R6/R7 | Self-destruct timer or a recorded limit | Long sessions with fights |
| Capsule docking at the station while the station queue (WORLD-13) is a stand-in | Congestion deaths (todo `2026-12-05-station-queue-congestion-deaths.md`) | Check the interaction if capsules get the shuttle AI | When capsules dock |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| New save fields (equipment keys) not in the allow-list | A crafted save injects arbitrary equipment or a pod state | Allow-list both keys; the pod mode is never savable (format 7 docked-only) |
| An in-flight eject state reachable through the test hook in production | A probe flag spawns a doppelganger in the production bundle | Keep test-only spawns behind the `?test=1` build switch; check `check:dist` |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Escape closes a screen and the next Escape ejects | Accidental loss of ship and cargo | Back presses do not arm the double press (Pitfall 16) |
| No feedback when the cabin heats | Sudden death near the sun | The CT gauge and the heat alert flag (FIDELITY "Alert flags", heat level above 0.9) become live; test the red alert near the sun |
| Game-over cause text for a sun or planet death that copies Oolite's internal strings | Unclear death reason | Newcomer-friendly wording, one FIDELITY row each (memory: newcomer-friendly texts) |
| The ALT hint shown before the bar matters | Noise | Add it with the atmosphere work; it fits the existing hint table (todo `2026-11-18-wire-the-hud-altitude-bar.md`) |
| HUD drawn during the escape sequence | Misleading gauges for the pod | Hidden, as Oolite does (FIDELITY "Flight HUD drawn while launching...; only dead, the escape sequence and game start skip it") |

## "Looks Done But Isn't" Checklist

- [ ] **Sun heat:** heat shield halves cooling too; energy-damage heat divides by insulation; damage only above 256; a test at both insulations.
- [ ] **Atmosphere:** friction from the ship's altitude, 5000 m, player only; the shield halves it.
- [ ] **Planet collision:** debris (pods, plates) also collide, wrecks do not (`ShipEntity.m:1858-1874`); the dead camera still passes through (FIDELITY "dead camera" row); the landing exemption measured.
- [ ] **Sun collision:** at the disc radius, not the corona.
- [ ] **Kill credit:** no bounty, tally or legal change for stellar or heat kills, also after a player hit.
- [ ] **Skimming:** integer fuel, the accumulator a float32, `flightSpeed` not drift, a damaged scoop refuses, the tank full freezes.
- [ ] **Geometry:** sun-proximity tripwire retired in the same commit; E-230 rewritten; close-range capture compared.
- [ ] **Escape pod:** countdown cleared; torus off; pod invulnerable and non-colliding; heat skipped; legal cleared before the dock check; cargo and hold pods gone; first pod item removed, all other equipment (damaged items included) kept; no autosave added; HUD hidden.
- [ ] **Doppelganger:** spawnable hull compiled; drift, no AI; nil-safe; id in sim only.
- [ ] **Capsules:** AI decided; hulk out of the priority set; crew branch of `dumpItem`; hulk bounty in full, capsule bounty 1/10; rewards at docking before the manifest.
- [ ] **Guards re-pinned deliberately:** `dead-mode-gates`, `player-death-producer` (if its rule changes), `damageable-equipment`, `ai-reachability`, `tone-map-coverage`; `sun-proximity-tripwire` retired; `hull-wear-tripwire` and `damaged-equipment-in-use` untouched.
- [ ] **Small todos:** the unused `SaveControllerDeps.syncEconomyProbe` removed with every test caller (`src/app/session/save-controller.ts:86`); live buoys in the torus factor; the FIDELITY E-32 row updated.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Hashes moved without a measured cause | MEDIUM | Bisect the commit; check `fround` sites and frame-delta reads; re-pin through model consensus only once the cause is known |
| Acceptance run fails on frozen rules | HIGH | Never loosen; fix the cause (hulk AI state, capsule AI); a detector change needs the owner's trailer |
| Second death producer slipped in | LOW | Move the kill into a ledger record kind; the guard points at the line |
| Ring geometry wrong near the pole or behind the eye | MEDIUM | Replace `lookAt` with a hand-built basis; compare with the close-range capture |
| Capsule reward formula wrong | LOW | Port `processEscapePods` line by line with a table test |
| Debris reserve under-measured | MEDIUM | Rerun the reserve measurement including abandonment; update the literal with its test |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1 Heat formulas and insulation | HEAT | Unit tests per branch at insulation 1 and 2 |
| 2 Air friction source | HEAT | Test: no friction for NPCs, none above 5000 m, ship distance not camera |
| 3 Second death path | COL, HEAT | `player-death-producer.test.ts` green; new record kinds tested |
| 4 Stellar or heat kill credit | COL, HEAT | Settlement-boundary tests |
| 5 Landing ships vs planet collider | COL | Reference measurement; 20-seed and traffic floors |
| 6 Wrong collision radius | COL | Guard: no render radius in sim; contact at `R + r` |
| 7 Cadence and hash breakage | F, HEAT, SKIM | Cadence-hash tests in sun and atmosphere scenarios |
| 8 NPC accumulator in `InjectorState` | F, SKIM | Snapshot field decided and tested |
| 9 Fractional fuel and the skim rules | SKIM | Jump check after a skim; damaged-scoop test |
| 10 Hull-wear tripwire | SKIM, POD | Tripwire green without edits |
| 11 Heat before geometry | GEO before HEAT | Tripwire retired in the GEO commit |
| 12 Ring basis, culling, log depth | GEO | Close-range capture comparison; `tone-map-coverage` |
| 13 Placement order and output contract | GEO | Order test; overlay through rule P |
| 14 Pod as a death | POD | `dead-mode-gates` re-pinned after review; no `playerDestroyed` on eject |
| 15 Rescue bypasses docking | POD | Docked-state test after a rescue: shields full, no fine, screens available |
| 16 Eject edge cases | POD | Command tests for each mode, countdown, torus and the same-tick hit |
| 17 Doppelganger spawn and ids | F, POD | Eject in a full world; `entity-id-scope` green |
| 18 Frozen acceptance | CAP, COL, ACC | All three runs 21/21 on the remote, recorded in SUMMARYs |
| 19 Inline ejection side effects | CAP | Combat goldens unchanged by the capsule commit; hulk tests |
| 20 Capsule reward | CAP | Table test of `processEscapePods` cases |
| 21 Capsule kind | F, CAP | Scoop test; jettison goldens unchanged |
| 22 Entity budget | CAP | Reserve measurement rerun; R6/R7 margins |
| 23 Stale "nothing ejects" assumptions | CAP | Checklist closed; `ai-reachability` updated |
| 24 Equipment sets | F, HEAT, POD | `damageable-equipment` green; damaged-item tests |
| 25 Rescue clock advance | POD | Test: one clock jump, no tick loop, new purpose code |

## Sources

- Oolite checkout `/home/opencode/git/oolite` at `7437f22`:
  - `src/Core/Entities/PlayerEntity.m`: heat and skim `:2627-2676`, escape end `:2678-2736`, mass lock `:3014-3030`, damage and heat `:5600-5783`, doppelganger and eject `:5785-5913`, bounty `:6042-6094`, `canCollide` `:2242-2249`;
  - `src/Core/Entities/ShipEntity.m`: NPC heat `:2225-2273`, insulation `:697`, `manageCollisions` `:10991-11017`, `launchEscapeCapsule` `:10808-10852`, `abandonShip` `:11576-11638`, `scoopUpProcess` `:11249-11360`, `takeHeatDamage` `:11678-11704`;
  - `OOPlanetEntity.m:82`, `:120`, `:507-587`, `:700-712`; `OOSunEntity.m:227-233`, `:341`, `:438-545`, `:584-614`; `CollisionRegion.m:280-360`; `Entity.m:845-866`; `PlayerEntityControls.m:648-692`, `:1436-1463`, `:4174-4186`; `PlayerEntityContracts.m:60-140`; `OOCharacter.m:219-262`; `ProxyPlayerEntity.m:44-61`; `ShipEntity.h:63-74`; `PlayerEntity.h:304`; `Universe.h:173-175`; `Universe.m:1991-1995`, `:4656-4666`;
  - `Resources/Config/equipment.plist:52-59`, `:417-428`; `shipdata.plist:2085-2131`; `Resources/Scripts/oolite-equipment-control.js:90-107`, `:230-239`; `oolite-priorityai.js:5579-5589`; `Resources/AIs/oolite-shuttleAI.js`.
- Wegolite tree at `5b7ee184`: the files cited inline; `.planning/PROJECT.md` (Current Milestone, Key Decisions D-05); `FIDELITY.md` rows E-46, E-80, E-150, E-230, E-245, E-336 and the rows named above; the todos `2026-11-30-sun-close-range-corona-geometry`, `2026-11-10-add-planet-and-sun-collision`, `2026-11-21-damaged-equipment-in-use`, `2026-11-20-torus-nearest-surface-live-buoys`, `2026-12-02-burnt-out-wreck-visible-explosion`, `2026-11-18-wire-the-hud-altitude-bar`, `2026-12-13-unused-save-controller-economy-probe-dep`, `2026-12-11-wrecks-never-spawn-in-busy-systems`; `AGENTS.md` (acceptance reruns, frozen detectors).
- Context7 `/mrdoob/three.js` (current docs; no r187 index): custom `ShaderMaterial` with `logarithmicDepthBuffer` needs the `logdepthbuf_*` chunks; `USE_LOGDEPTHBUF` renamed `USE_LOGARITHMIC_DEPTH_BUFFER` in r180. MEDIUM.

---
*Pitfalls research for: Wegolite v2.5 Sun, Planet and Pod*
*Researched: 2026-12-13*
