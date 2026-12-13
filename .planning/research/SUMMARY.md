# Project Research Summary

**Project:** Wegolite, milestone v2.5 "Sun, Planet and Pod" (phases continue at 27)
**Domain:** Faithful browser port of Oolite's stellar hazards (planet and sun contact, cabin heat, Heat Shielding, sun fuel skimming, close-range sun) and its escape pod loop (player pod, NPC escape capsules), added to a deterministic fixed-step simulation
**Researched:** 2026-12-13
**Confidence:** HIGH (every behaviour was read in the Oolite checkout at pin `7437f22` and every integration point in the repository at `5b7ee184`; a few ordering details are MEDIUM and need a headless-Oolite measurement)

## Executive Summary

v2.5 is a port of behaviour that Oolite already has, onto a simulation that already has the plumbing it needs: one damage ledger, one player death path, one kill path, debris and wrecks, Fuel Scoops, legal status, the priority AI, and a docked-only save format 7. Planet and sun contact is simpler than the deferred todos assumed (a sphere test and an instant kill, no bounce or shield step). One part is larger: NPC escape capsules need a crew character, a hulk state, the shuttle AI tree, a new model and a docking payout. No new npm package, Docker image or pinned version is needed. The only new inputs are four vendored Oolite files (escape capsule model and three textures, CC BY-NC-SA 3.0, via `scripts/vendor-oolite.sh`).

Recommended approach: land every new hashed field and every content compile once, in a foundation phase (one world-snapshot bump 5 to 6, the Phase 15 and 21 pattern). Port the close-range sun in its own render phase before any sun heat, because a recorded tripwire forces that order. Then build the sim features in dependency order: stellar contact (which also lays the death-cause plumbing), cabin heat with Heat Shielding and sun skimming together, the player's escape pod, and last the NPC capsules and rescue payout. All damage keeps going through the one ledger: stellar contact and heat become new ledger record kinds (`"stellar"`, `"heat"`), so `killPlayer` keeps exactly one call site. Skimmed fuel flows from sim to profile through a new `fuelScooped` event, the same pattern as the hyperspace fuel cost.

Key risks: (1) hash and golden churn, mitigated by one deliberate snapshot bump with pristine-omit and stateless keyed RNG draws only (never a new draw on an existing stream); (2) the frozen acceptance runs (20-seed, collisions, traffic), which must be rerun on the remote after the stellar-contact and capsule phases; (3) the landing exemption, because once the planet is a collider every landing NPC would die unless exempt; (4) the capsule AI, because an unported shuttle tree would trip the frozen traffic rule R1. Insurance is not a replacement ship (see next section).

## Insurance, stated plainly (owner was told "replacement ship")

In Oolite, ejecting in the escape pod gives no replacement ship and pays no money (`PlayerEntity.m:5806-5916`, `2678-2738`):
- The player keeps the same ship, all other equipment (damaged items stay damaged), missiles, fuel and credits.
- One Escape Pod is consumed. All cargo is lost. Legal status is cleared to Clean.
- The clock advances 12 hours plus 0 to 127 steps of 1.5 hours (up to about 8.4 days).
- After a fixed 10 seconds in the pod the old hull explodes and the player is docked at the main station with full shields and energy.

The word "insurance" in the equipment text is flavour, not a mechanic. The existing Key Decision row (`PROJECT.md:246`, "no cash payout") already matches the source. The milestone text in PROJECT.md ("receive a replacement ship on insurance") should be corrected once the owner confirms. The only "insurance" money in the milestone is what the player earns by scooping an NPC capsule whose crew member carries insurance.

## Key Findings

### Recommended Stack

Zero runtime and zero dev dependencies; no Docker, Compose or version change. `three` 0.187.0, `zod` 4.6.7 and the existing tooling cover everything.
- **Four vendored assets only:** `oolite_escape_capsule.dat` and its diffuse, normal and specular textures (SHA-256 in STACK.md), via the local vendor route; one `ASSETS.md` row each; hashes never typed by hand.
- **The capsule is needed in two compiled catalogues:** `CLIENT_SHIP_KEYS` (eager, for the player's pod collision radius, because the NPC catalogue is not loaded with traffic off) and `NPC_SHIP_KEYS` (lazy, for flying, scoopable capsules).
- **Guards that forbid the capsule today and must be revised by decision:** `npc-ships.test.ts:400-420`, `oolite-comparison-thresholds.ts:170-181`, FIDELITY E-195 and E-196 plus schema comments. They move in the plan that compiles `has_escape_pod` (fuzzy probability) and `heat_insulation`.
- **Heat Shielding and Escape Pod are already compiled** in `equipment.json`; they need only the F3 allow-lists (`VISIBLE_EQUIPMENT_KEYS`, `SINGLE_INSTANCE_KEYS`, `DAMAGEABLE_EQUIPMENT_KEYS`) and a read of `script_info.oolite_heat_insulation_strength`, never a hand constant.
- **Air-friction constants move into the sim:** `ATMOSPHERE_DEPTH` (500 m) lives only in `src/render/bodies/atmosphere.ts`; move it to a sim module the renderer imports. Friction height is 5,000 m (`kMesosphere`), not the 500 m shell.
- **Sun render:** one indexed `BufferGeometry` (1,801 vertices, 9,720 indices, two groups: opaque disc fan and additive corona bands), ring z computed in the vertex shader from a uniform eye distance, a hand-built billboard basis (no `lookAt`, which flips at the pole), a second full-screen overlay for star glare built like `sun-glare.ts`. Load `threejs-shaders`, `threejs-materials`, `threejs-performance`.
- **Burnt-out wreck explosion:** compile `oolite-wreckage-explosion` (texture already vendored); keep FIDELITY E-84 (no fragment sprites).
- **Capsule explosion:** draw the flash with the existing effect, record the fragment bursts beside E-173, do not vendor `oolite-particle-blur.png`.

### Expected Features

**Must have (all owner-confirmed):**
- Planet and sun contact destroys player and NPC ships (sphere test `dist < r_ship + R_body`, instant kill, "hit a planet" / "hit a sun", credited to nobody; landing ships exempt).
- Sun heat (`1250 * R^2/d^2`) and atmospheric friction (`0.5 * factor * speed / insulation`, factor `1 - altitude/5000 m`, player only); heat damage above 256 goes shields first, then energy, then death.
- Heat Shielding at F3 (1,500 Cr, +1.0 insulation, a damaged shield stops protecting).
- Sun fuel skimming (undamaged Fuel Scoops, closer than 1.155 R, about 3.5 tenths of a LY per second at 350 m/s, message "Fuel scoop active.").
- Close-range sun as Oolite (rings pulled toward the eye, flat opaque disc fan, star glare).
- Buy Escape Pod at F3 (1,000 Cr), eject with double Escape, 10 s ride, docked at the main station.
- NPC capsules (energy-hit trigger, 25 % per qualifying hit, pod carriers by hull, hulk left behind, shuttle AI to station or planet) and scoop-for-reward paid at docking (`processEscapePods`: insurance, capture bounty, or one tonne of slaves).
- The four small todos. The CT first-use hint text ("No sun in Wegolite") becomes false and changes with the heat phase.

**Should have (cheap):** police and station defenders self-destruct an abandoned hull 10 s later (include with capsules). Free consequences to test, not build: pirates salvage capsules, capsules send distress calls, shooting a hulk still pays its full bounty.

**Defer:** NPC cabin temperature, NPC sun heat and skimming; HUD fuel-scoop indicator; atmosphere sky tint and fog; heat and low-energy sparks; planetary shuttles; nova multipliers; passenger capsules; scripted rescue overrides; the "Life Support Failure!" game over (unreachable, every system has a main station).

### Architecture Approach

The sim core stays pure and deterministic. All new damage is a ledger record, all new state is hashed with pristine-omit, and the app changes the profile only through committed events.

**Major components:**
1. `src/sim/combat/stellar.ts` (new): sphere contact pass called from `resolveShots` beside `resolveCollisions`; queues lethal `"stellar"` records (bypass shields, source `NO_ENTITY`). The planet and sun are not octree colliders.
2. `src/sim/combat/heat.ts` (new) plus `shields.ts`: pure `alt1`, air friction and insulation functions; `coolCabin` becomes the full cabin step; heat damage is a `"heat"` ledger record.
3. Sun skimming: hashed `PlayerCombatState.fuelAccumulator`; one `fuelScooped` event per whole unit; a `fuelFlow` subscriber adds to `profile.fuel`; the replay helper must apply the event too (live vs replay parity risk).
4. Player pod: new `FlightMode "escapePod"`, one `ejectEscapePod` command (double press stays in the input layer), `src/sim/player/escape-pod.ts` spawns the doppelganger and clears hold and legal status, rescue goes through the one docking entry point. Name the step without the token "autopilot" (a tripwire).
5. NPC capsules: kind `"ship"` with role `escape-capsule` (never a new `EntityKind`), hashed `derelict` and `crew` fields, `abandon.ts`, the shuttle priority tree, `isDerelict` widened to wreck or hulk, `canScoop` accepts capsules, `HoldPod.crew`, pure `settleRescuees` before `unloadHold()` at docking.
6. Sun renderer: `src/render/bodies/sun.ts`, `sun-glare.ts`, `sync.ts` (placement-before-update order pinned by a new test).

**Hash and save impact:** one `WORLD_SNAPSHOT_VERSION` bump 5 to 6 in the foundation phase; no save-format bump expected (format 7 is docked-only, the pod mode is never saved, capsule crews are settled before the manifest merge).

### Critical Pitfalls

1. **Heat formulas symmetrised or insulation applied in one place.** Port Oolite's two branches exactly (heating uses 0.00175 with no threshold subtraction; cooling uses 0.1 toward `ext - 100*ins`). Insulation divides every term (friction, laser heat) and doubles the threshold. Derive it from installed minus damaged equipment. Test each branch at insulation 1 and 2.
2. **A second death path.** Stellar and heat deaths are ledger record kinds feeding the existing single `killPlayer`; heat rolls no internal equipment damage and posts no offence; `player-death-producer.test.ts` stays green.
3. **Landing ships killed by the new planet collider.** Exempt `LAND_ON_PLANET` ships; measure Oolite's pair-order quirk before fixing the rule; pin every hull's collision radius against the 250 m planet-launch altitude.
4. **Sun heat before close-range geometry.** The `sun-proximity-tripwire` fires on the first heat token; port and validate the geometry first, retire the tripwire in that commit, never weaken its token list.
5. **New draws on existing RNG streams, and frozen acceptance runs.** Abandonment roll, rescue time, crew and doppelganger use new stateless keyed purposes (`"eject"` is taken). Hulks leave the priority set. Capsules need the shuttle tree or they trip R1. Rerun all three acceptance runs after stellar contact and after capsules. A detector change needs the owner's trailer.

Also: integer fuel tenths (the accumulator freezes when the tank is full; the skim message is HUD state, not an event per tick); player `fuelChargeRate` is the constant 1.0 with a FIDELITY row (hull-wear tripwire); `dead-mode-gates` re-pinned per file after review; the debris reserve (104) recomputed with abandonment.

## Disagreements Between the Research Files, With One Recommendation Each

| Topic | What the files say | Recommendation |
|---|---|---|
| Phase cut for heat, skimming and sun | ARCHITECTURE: separate phases for sun render, contact, heat, skimming. FEATURES: heat, skimming and close-range sun in one phase (tripwire). PITFALLS: sun render before heat, or both in one plan. | Sun rendering is its own phase and lands first (render-only, can run parallel to the foundation, retires the tripwire in its own commit). Heat, Heat Shielding and skimming are one phase: they share `alt1`, one constants ledger and one cabin step, and skimming without heat is a free refuel. |
| Where the tripwire is retired | FEATURES leans to the heat change; ARCHITECTURE and PITFALLS say the geometry commit. | Retire it in the geometry commit (the todo says so). |
| NPC cabin temperature | ARCHITECTURE puts it in the heat phase. FEATURES says defer. PITFALLS lists "player only" as acceptable debt. | Defer (scope minimum). No NPC enters the heat zone in ordinary play, and heating NPCs from lasers would move every combat golden. FIDELITY row plus a tripwire on the first NPC sun-skim path. Capsule fields still go in the v6 bump. |
| Landing exemption | FEATURES: always exempt. ARCHITECTURE: the planet is always the first of the pair, so Oolite always exempts. PITFALLS: measure first. | Exempt any ship in `LAND_ON_PLANET`; confirm with one chain fixture and one headless-Oolite measurement; record as faithful or as a FIDELITY divergence. |
| Autosave after rescue | ARCHITECTURE: the ordinary docked autosave writes the post-rescue state. PITFALLS: add none (Oolite autosaves only at launch). | Follow the ordinary docking path unchanged, add nothing special. The planner reads what the docked path does today and keeps Oolite's autosave-at-launch semantics. |
| Doppelganger hull | ARCHITECTURE: new `cobra3-player` record or reuse `cobra3-trader`. PITFALLS: compile a spawnable record, never hand-edit JSON. | Compile a `cobra3-player` record in the foundation phase. |
| Heat-shield insulation source | ARCHITECTURE: app-derived per-step fact or sim computation. | App-derived, read-only per-step fact (equipment minus damaged list), like the `scoop` fact. |

## Implications for Roadmap

Seven phases, continuing after 26.1.

### Phase 27: Foundation (snapshot v6, content, allow-lists)
**Rationale:** all new hashed fields land once (Phase 15 and 21 lesson).
**Delivers:** snapshot 5 to 6 with `derelict`, escape-pod count and `crew` (all pristine); `FlightMode "escapePod"` in type, sanitiser and hash only; widened `HitRecord.kind`, `PlayerDeathCause`, `docked.via`; vendored capsule assets with provenance; `escape-capsule` in both catalogues; compiled `has_escape_pod` and `heat_insulation`; `cobra3-player` record; `oolite-wreckage-explosion`; F3 allow-lists and damageable sets for both keys; revision of the three guards and E-195, E-196; `ATMOSPHERE_DEPTH` moved to a sim module; new stateless RNG purposes reserved.
**Avoids:** pitfalls 7, 8, 17, 21, 24.
**Exit:** all goldens, flight pins and all three acceptance runs green unchanged (proof every field is pristine).

### Phase 28: Close-range sun rendering
**Rationale:** the tripwire; render-only, parallel to 27.
**Delivers:** indexed ring geometry, flat disc fan, star glare overlay, hand-built billboard basis, placement-before-update order test, retired tripwire, rewritten E-230, headless-Oolite capture validation at 2, 3, 4 R and inside the glare altitude.
**Avoids:** pitfalls 11, 12, 13.

### Phase 29: Stellar contact plus two small todos
**Rationale:** simplest and most visible gap; lays the death-cause plumbing for heat and the pod.
**Delivers:** `stellar.ts`, lethal `"stellar"` record, death causes and plain game-over text, landing exemption, planet-launch radius pin; burnt-out wreck explosion signal (render-only `wreckExploded`); torus live buoys.
**Avoids:** pitfalls 3, 4, 5, 6. Rerun all three acceptance runs.

### Phase 30: Cabin heat, Heat Shielding and sun skimming
**Rationale:** one cabin step and one `alt1`; needs 28, 29, 27.
**Delivers:** `heat.ts`, full cabin model (sun, friction, insulation), `"heat"` record, Heat Shielding at F3, `fuelAccumulator`, `fuelScooped`, `fuelFlow`, live-vs-replay parity test, live CT gauge and heat alert, ALT first-use hint, corrected CT hint text.
**Avoids:** pitfalls 1, 2, 7, 9, 10. Rerun the collisions variant.

### Phase 31: Player escape pod (and drop `syncEconomyProbe`)
**Rationale:** single-actor case first; exercises shared capsule content and `dumpItem` kinematics.
**Delivers:** Escape Pod at F3, double-press input (Back presses never arm it), `ejectEscapePod`, `escapePod` mode, doppelganger, hold and legal status cleared, clock advance, rescue through the one docking path with no fine, HUD hidden, save guards.
**Avoids:** pitfalls 14, 15, 16, 17, 25.

### Phase 32: NPC escape capsules and the rescue payout
**Rationale:** largest item; needs 31 (shared path), 29 (contact), 30 (hit heat).
**Delivers:** stateless abandon roll, `abandon.ts` and hulk, shuttle priority tree and `escapepod` comms role, crew generation (name, legal status, insurance), scoopable capsules, `HoldPod.crew`, `settleRescuees` before `unloadHold()`, rescue lines in the docking report, police and defender self-destruct, capsule flash explosion, debris-reserve recompute, `ai-reachability` update, closure of the stale "nothing ejects" FIDELITY rows.
**Avoids:** pitfalls 18 to 23. Consider splitting at planning time into 32a (content, crew, hulk, scoop, payout) and 32b (shuttle tree, police response).

### Phase 33: Milestone acceptance
**Delivers:** all three acceptance runs on the remote, `verify-full`, `test:oolite-src`, browser stories (die at the planet, overheat at the sun, skim to full, eject and be rescued, scoop a capsule for a fee), headless-Oolite comparisons, all FIDELITY rows closed.

### Phase Ordering Rationale
- Fields before consumers (one bump); render prerequisite before heat; death plumbing before things that die; player pod before NPC capsules.
- Acceptance reruns: 20-seed after 27, 29, 30, 31, 32; collisions variant after 29, 30, 31, 32; traffic run after 27, 29, 32. Phase 27 must be identical. Later movement (entity ids shifting after the first abandonment, planet deaths) is expected, not a bug.

### Research Flags
Needs `/gsd-plan-phase --research-phase`:
- **Phase 29:** collision-chain pair order and landing exemption (one fixture plus one headless-Oolite measurement).
- **Phase 30:** low-altitude planet look; float32 casts (`Math.fround`) per C cast; Oolite update order of NPC heat against collisions only if NPC heat is taken in.
- **Phase 31:** player body radius in the pod, the doppelganger on the rescue tick, what the ordinary docked path autosaves.
- **Phase 32:** inline delivery of `shipLaunchedEscapePod` before the AI is nulled, crew name generation with the description RNG, `has_escape_pod` integer reading, capsule debris, abandonment counts against headless Oolite.
- **Phase 28:** needs a new close-range capture (measurement); the geometry design is already specified in the todo.

Standard patterns (skip research-phase): Phase 27 (Phase 15 and 21 precedent), Phase 33 (existing gates).

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Every cite read at the pinned checkout; vendored files byte-identical; Three.js API notes MEDIUM (current docs, no r187 index) |
| Features | HIGH | Primary source lines; derived timings and payout examples are MEDIUM arithmetic; on-screen results not observed in running Oolite |
| Architecture | HIGH | Integration points read in the tree; Oolite ordering details (NPC heat vs collisions, AI event delivery) are MEDIUM research flags |
| Pitfalls | HIGH | Both trees read; pair-order and landing claims marked "verify" are MEDIUM |

**Overall confidence:** HIGH

### Gaps to Address
- Landing exemption in Oolite is unmeasured: run the chain fixture and a headless-Oolite lander near the planet before choosing the rule.
- No close-range sun reference capture exists; needed to validate Phase 28 (including the behind-the-eye ring case).
- `has_escape_pod` integer reading: values like 0.95 give no passenger pods through `oo_unsignedIntForKey`; verify in Phase 32 and port crew pods only.
- Crew RNG: Oolite draws role insurance from the global description RNG, not the character seed; Wegolite uses a keyed stream per ship (same distribution); FIDELITY row.
- `POPULATION_DEBRIS_RESERVE` 104 must be recomputed with abandonment.
- Whether the twin-hash re-pin approval (granted for v2.4) extends to v2.5.
- Flying below 5 km shows the planet at a range never tuned for; expect noise and artefacts.

## Open Questions for the Owner (deduplicated, plain behaviour terms, recommendation each)

1. **Insurance and the replacement ship.** Real Oolite gives no replacement ship and no money: you keep ship, equipment, credits and fuel; you lose the cargo, wanted status is cleared, one pod is used, and the clock jumps 12 hours to about 8 days. Recommendation: port the faithful behaviour and correct the milestone text.
2. **Should NPC ships heat up near the sun and burn (and should lasers heat NPCs)?** Oolite does; in normal play no NPC goes near the sun, and it would change every recorded fight. Recommendation: not in v2.5; known difference with a tripwire.
3. **A ship that is landing on the planet.** In Oolite it may touch the planet. Recommendation: landing ships are never destroyed by the planet; recorded as faithful or as a difference after one measurement.
4. **Flying very low over the planet.** Air friction starts 5 km up, a range the planet picture was never tuned for; Oolite also tints the sky there. Recommendation: ship the heat without sky tint or fog; short follow-up if low flight looks wrong.
5. **HUD indicator for "scoop active".** Oolite has one; Wegolite has none even for cargo. Recommendation: skip it; show only the "Fuel scoop active." message while skimming.
6. **Flying capsules, full behaviour or inert?** In Oolite a capsule flies to the station or planet, docks or lands and disappears (needs the shuttle AI). Recommendation: port the shuttle behaviour; inert capsules would break the frozen traffic checks.
7. **Names and fees for rescued crew.** Oolite shows "You rescued <name>." and pays at docking by insurance or capture bounty, or gives one tonne of slaves. Recommendation: port as is (generated names, insurance and bounty rules); no passenger capsules.
8. **Police and station defenders destroying an abandoned hull after 10 s.** Recommendation: include with capsules.
9. **Capsule explosion look.** Oolite adds two fragment-burst effects Wegolite does not draw. Recommendation: flash only, record the missing bursts beside the existing player-death row.
10. **The doppelganger's explosion on rescue.** In Oolite it explodes the moment you dock, so you never see it. Recommendation: keep that timing, no divergence.
11. **Accidental ejection.** Escape pressed to close a screen must not count as the first press. Recommendation: yes.
12. **Game-over wording for planet, sun and heat deaths.** Oolite's strings are "hit a planet", "hit a sun", "heat damage". Recommendation: plain newcomer-friendly wording, one FIDELITY row each.
13. **Does the standing approval to re-pin twin hashes and goldens (v2.4) cover v2.5?** Recommendation: route re-pins to model consensus with a measured cause unless the owner extends it.
14. **Phase layout.** Recommendation: the seven phases above, sun render in parallel to the foundation, optional split of Phase 32.

## Sources

### Primary (HIGH)
- Oolite checkout at `7437f22`: `PlayerEntity.m`, `ShipEntity.m`, `OOPlanetEntity.m`, `OOSunEntity.m`, `CollisionRegion.m`, `OOCharacter.m`, `PlayerEntityContracts.m`, `PlayerEntityControls.m`, `Universe.m`; `equipment.plist`, `shipdata.plist`, `descriptions.plist`, `explosions.plist`, `keyconfig.plist`; `oolite-shuttleAI.js`, `oolite-priorityai.js`, `oolite-equipment-control.js` (line references in the four research files).
- Wegolite at `5b7ee184`: sim, render, content-build, persistence and guard files cited in the research files; `PROJECT.md`, `FIDELITY.md`, `AGENTS.md`, the triaged todos.

### Secondary (MEDIUM)
- Context7 `/mrdoob/three.js` (current docs, no r187 index): `BufferGeometry.setIndex`, `setUsage`, log-depth shader chunks, `toTrianglesDrawMode` note.
- Derived arithmetic in FEATURES.md (heat timings, payout examples, pod-carrier table).

### Tertiary (LOW)
- None.

Detail files: `STACK.md`, `FEATURES.md`, `ARCHITECTURE.md`, `PITFALLS.md` in `/home/opencode/git/wegolite/.planning/research/`.

---
*Research completed: 2026-12-13*
*Ready for roadmap: yes*
