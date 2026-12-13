# Requirements: Wegolite

**Defined:** 2026-11-25
**Core Value:** A player can launch, fly, dock, and complete a profitable trade run between two star systems entirely in the browser — faithful to Oolite's rules, data, and feel.

Requirements for milestone v2.4 Pirates and Police (Phases 21 onward). IDs and wording carry over from `milestones/v2.0-REQUIREMENTS.md` where a backlog requirement already existed (narrowed to this milestone's scope where noted); the other IDs are new and continue each category's numbering. Scope is the necessary technical minimum by owner decision; every divergence from Oolite gets a `FIDELITY.md` row. Research: `.planning/research/SUMMARY.md` (owner answers to D1-D13 recorded below under Scope decisions).

## v2.4 Requirements

### Foundation and data

- [x] **FOUND-20**: Every new hashed field of the milestone (NPC bounty, role, group, cargo kind, pod commodity and amount, per-facing weapon type and temperature, fuel injection state, priority-AI state, `World.groups`, `World.populator`, `World.station`, the player's legal status and kill tally) arrives in one world snapshot bump (v4 to v5) with pristine-omit hashing; the inert populator, `INERT_POPULATION` and the frozen 20-seed acceptance inputs stay byte-identical, pinned by a hash test over epochs 1 to 20.
- [x] **DATA-17**: The NPC catalogue grows from 9 to the records the populator's trader, pirate, police and light-hunter roles resolve to (about 28 records on 18 models), compiled from Oolite with bounty, roles, auto-AI, scoop, escorts, `counts_as_kill`, fuel injection and aft weapons; the converter's `aft_weapon_type` refusal is lifted; `autoAImap.plist`, `role-categories.plist` and the comms strings of `descriptions.plist` are compiled.
- [x] **DATA-18**: The new hull models and textures are vendored from the local Oolite checkout through `scripts/vendor-oolite.sh` with `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows, and load lazily outside the first-load ceiling.

### World population

- [x] **WORLD-08**: Each system is populated with traders, pirates (independents and packs), police and light bounty hunters at Oolite's rates for its government, economy, tech level and neighbours (`oolite-populator.js`), matching recorded oracle fixtures of Oolite's own script. *(Narrowed: scavengers, shuttles, medium and heavy hunters deferred.)*
- [x] **WORLD-19**: The system is repopulated every 20 s by Oolite's rates (witchpoint arrivals, station launches), deterministically and bounded by a populator ceiling and entity-cap rule set from measured data.
- [x] **WORLD-09**: NPC ships launch from the main station and leave the system (dock at the station, jump out, land on the planet) through a simplified stand-in with one seam for a later faithful port; a departing ship never explodes, drops cargo or credits a kill. *(Recorded divergence from Oolite's station queue and NPC docking. "At the witchpoint" dropped by owner decision D-02 of Phase 23, 2026-12-01: ships jump out where the ported AI decides.)*
- [x] **WORLD-20**: Each system's main station is the type Oolite builds from its `planetinfo.plist` `station` key (Coriolis, Dodecahedron, Icosahedron), with the measured model, mass, collision radius, dock port and launch view of that type; every Coriolis system stays byte-identical. *(Added 2026-11-26, owner request; Phase 22.1.)*
- [x] **WORLD-21**: The system's main station is a body in the collision stage: NPC ships, pods and plates collide with it as in Oolite (octree against octree with its hull and subentities, the station as prime whenever it is in a pair, the docking-corridor exemption, no damage to the station, never moved, no kill credit), a contact found through a subentity is answered from both sides as in Oolite, and a failed station hull load is retried. *(Added 2026-11-28, owner decisions D-01 and D-03; Phase 22.2.)*
- [x] **QUAL-09**: A full anarchy population with combat stays within the draw-call budget; a render spike measures it before the populator ships, and any budget raise is an owner decision.

### Docking

- [x] **DOCK-09**: The player collides with the main station as in Oolite (its hull and subentities, the station's mass, shield then energy damage, death named after the station), and scraping the docking slot damages the ship by 5 x dt x flight speed per tick as in Oolite; the launching player is exempt. While the station or the player hull is not loaded, the player's station contact stays the axis-aligned contact box (a recorded divergence, owner decision D-05a). *(Carried from the earlier milestones as 'Docking-slot scrape damage'; taken up in Phase 22.2 by owner decision D-05, 2026-11-28.)*

### Scene fidelity

- [x] **WORLD-22**: The frame is tone-mapped and encoded by the contract the reference measurement shows closest to Oolite's final pass (`oolite-final.fragment`): of the calibrated LDR, Three's `ACESFilmicToneMapping` and Oolite's own `ACESFilm` with its `highlightsFixLMT` matrix and `pow(1/2.2)` encode, the one with the lowest measured error on Oolite's own HDR input is kept, with one sun-intensity derivation, an explicit decision for every material drawn outside the tone map, and the frame's output architecture (each material tone-mapped, or one HDR frame pass as Oolite's) chosen by a measured rule. *(Added 2026-11-29, owner request; Phase 22.3.)*
- [x] **WORLD-23**: Ships and every main station are lit by the sun's colour as `-[OOSunEntity setSunColor:]` derives it (30 % white blended in, diffuse 0.5 x (1 + c), specular c), and the one remaining difference of a one-colour light (the specular tint) is recorded. *(Added 2026-11-29; Phase 22.3.)*
- [x] **WORLD-24**: The ambient light follows Oolite's formula, per channel ambient_level x 0.0625 x (1 + c)^2 with c = 0.25 x sky colour + 0.75 x sun diffuse (`Universe.m`), not a white pi x ambient_level. *(Added 2026-11-29, owner extension; Phase 22.3.)*
- [x] **WORLD-25**: The planet and its atmosphere are lit by the same sun colour and ambient as the ships, with Oolite's radiance, pre-exposure and albedo constants in place of the gains tuned for no tone mapping, and the cloud layer is lit as Oolite's cloud shader lights it (the terminator smoothstep on the raw cloud colour, no sun colour and no ambient, `oolite-default-clouds.fragment`). *(Added 2026-11-29, owner extension; Phase 22.3.)*
- [x] **WORLD-26**: The 14 flashers of each main station type are compiled from Oolite's station templates and drawn as Oolite draws them (wave, colour, distance fade), in one draw call per station within the draw-call budget. *(Added 2026-11-29; Phase 22.3.)*
- [x] **WORLD-27**: The dust follows Oolite's `DustEntity`: its field and fade, points in ordinary flight and lines along the motion at hyperspeed, its colour (0.5 x the system's sun colour + 0.5 in sunlight, `Universe.m:1413-1428`; the sky's ambient colour in shadow, `DustEntity.m:304-307`), and no still random-axis streaks while paused or dead. Diverged by owner decision at the Phase 22.3 UAT (FIDELITY E-246): points are one CSS pixel on a denser field, and shaded dust keeps a 0.4 floor of its sunlit colour. *(Added 2026-11-29, folded todo; Phase 22.3.)*
- [x] **WORLD-28**: Looking toward the sun lays Oolite's direct-vision glare over the frame (`drawDirectVisionSunGlare`, `OOSunEntity.m:550-582`): a full-screen overlay in the sun's disc colour, blended into the HDR frame before the final tone map, at Oolite's strength (the cubed ramp inside `3 x atan(R / d) + pi / 16` of each view's axis, `PlayerEntity.m:2267-2340`, times the atmosphere and distance factors and `(1 - sunGlareFilter) x 0.0085` at the player's default filter 0.97), and none while the viewpoint is in the shadow of the planet or of the sunlit main station, or while the player is docked; what is not ported (the shadows of other ships, the break patterns that hide the glare in Oolite, the near-surface star glare) is recorded. *(Added 2026-11-30, owner extension after a measurement in the reference Oolite; Phase 22.3.)*

### NPC AI

- [x] **AI-02**: Oolite's priority-AI framework (conditions, configurations, behaviours, reconsider timing, event handlers, groups, escorts, comms) is hand-ported to TypeScript as plain hashable data, and ported decisions, draws and wake times match traces recorded from the original JavaScript through the dev-only harness.
- [x] **AI-03**: Traders and escorts behave per Oolite's role AIs: fly their route, flee when losing, call for help, dock or jump out.
- [x] **AI-04**: Pirates (all four in-scope variants) pick victims by Oolite's odds rule, attack, demand cargo, collect loot and break off per Oolite's role AIs; light bounty hunters hunt offenders.
- [x] **AI-05**: Police attack offenders and fugitives by legal status and government; the main station acts as an authority (alert level, marks offenders seen nearby and ships that hit it, launches police). *(Narrowed: the salvager, the miner and the patrol replacement of `oolite-stationAI.js` deferred.)*
- [x] **CBT-19**: NPC ships fire their lasers (fore and aft) at the player and at each other under their own AI in ordinary play. *(Lasers only: missiles are forced to zero at spawn behind a tripwire guard, todo `2026-11-25-missiles-and-ecm`.)*
- [x] **CBT-20**: NPC ships with fuel injectors use them as Oolite's AIs do (speed and fuel); the player's fuel injectors stay out of scope.
- [x] **AI-13**: Every behaviour a ported tree can request exists natively or is a recorded cut, checked by a reachability test; no ported ship falls back to idle silently, and the acceptance runs assert no faulted AI.
- [x] **AI-12**: NPC ships collect cargo pods (collect and tractored behaviours). *(Narrowed: mining and land-on-planet steering deferred.)*
- [x] **AI-15**: The NPC proximity alert pass tests a pair (ship-ship, ship-station, ship-player, ship-buoy) only when Oolite's collision chain (`filterSortedLists`) puts both bodies in one z chain, not only the pairs that include a buoy. *(Added 2026-11-28, folded todo; Phase 22.2.)*

### Law and reward

- [x] **LAW-01**: Attacking or killing ships in sight of police or the main station raises the player's legal status by Oolite's bit-flag rules (including the `bounty & 7 != 7` precedence as Oolite evaluates it); F5 shows Clean, Offender or Fugitive.
- [x] **LAW-02**: Offenders are fined at the main station on docking; legal status halves on each hyperspace arrival.
- [x] **LAW-03**: The main station refuses docking instructions and the docking computer to fugitives; manual docking is never refused.
- [x] **LAW-04**: Killing a ship with a bounty pays 10 x bounty at the moment of the kill with Oolite's message; the credit goes to the ship whose damage zeroed the target's energy, independent of entity order, and the player is paid only if alive.
- [x] **LAW-08**: Kills that count toward Oolite's combat rating increment the kill tally; F5 shows the rating (Harmless to Elite), and the tally and legal status survive save and load.
- [x] **LAW-07**: Contraband penalties on docking and launch, as Oolite applies them (todo `2026-11-25-cargo-legality-penalties`; moved from Future Requirements by the owner 2026-11-28)
- [x] **SAVE-11**: Saves move to schema v6 in one bump, adding legal status, kill tally and the scooped-pod list with no migration (an older save is corrupt, as at v5). Superseded by save format 7 (Phase 26.1, D-02): the save holds the docked state only, so the scooped-pod list went; the legal status and kill tally stay.

### Cargo

- [x] **CBT-11**: Player can buy Fuel Scoops at F3 (damageable, repairable) and scoop cargo pods by Oolite's geometry and tractor rule; scooped pods are held as Oolite holds them until docking. Destroyed ships' pods carry a commodity and amount.
- [x] **LAW-06**: Player can jettison cargo, and pirates whose cargo demand is met break off as in Oolite.

### Acceptance

- [x] **QUAL-12**: Determinism holds with full traffic: the world hash is equal at 30, 60 and 144 Hz in a populated combat scenario; the frozen 20-seed run stays 21 of 21 after every plan touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` (by hand on the remote machine), and a new traffic acceptance scenario in its own file runs 20 seeds against thresholds committed before the run.
- [x] **QUAL-13**: In an anarchy pirates attack the player unprompted; a player who destroys a pirate is paid its bounty and can scoop its cargo; a player who fires on a clean trader becomes an Offender and is attacked by police; traffic composition and behaviour rates are compared against headless Oolite (`tools/oolite-reference`) with thresholds written first.

## Future Requirements

Deferred, tracked but not in this roadmap.

- **CBT-09**: Player can arm, lock and fire missiles and hardened missiles, and NPCs launch missiles (todo `2026-11-25-missiles-and-ecm`). *With CBT-10 and AI-06, the first work of the next milestone (owner, 2026-11-27).*
- **CBT-10**: Player can fire an ECM that destroys standard missiles in range
- **AI-06**: Missiles home on their target per Oolite's missile AI
- **AI-10**: NPC escape capsules; **LAW-05**: scooping capsules for a reward
- **LAW-09**: Dynamic player roles (pirate victim choice, police forgiveness)
- **AI-14**: The salvager, the miner and the patrol replacement of `oolite-stationAI.js`
- **WORLD-13**: Faithful port of Oolite's station launch/dock queue and NPC docking. *Placed in the next milestone (v2.5) by the owner, 2026-12-05 (ROADMAP D18): until it lands, the stand-in's missing approach queue lets docking traders dodge each other into a congested station (Phase 23.1 D-28, FIDELITY E-343).*
- **WORLD-08b**: Scavengers, shuttles, medium and heavy hunter packs, assassins, trader opportunists
- **CBT-21**: Player fuel injectors
- **WORLD-12**: Asteroid fields and rock hermits placed as Oolite places them; **DEATH-04**: mining asteroids with a mining laser and scooping the splinters as Minerals; **AI-09**: the rock hermit's AI (todo `2026-12-04-asteroids-mining-and-rock-hermits`; owner 2026-12-04: after Phase 24's scooping, placed at the next milestone's triage)
- Escape pod and insurance for the player; sun fuel scooping and hazards; sound and music; QUAL-01 steady frame rate

## Out of Scope

| Feature | Reason |
|---------|--------|
| Running Oolite's JavaScript at runtime | Rejected at v2.0: closure-held AI state cannot be saved or hashed; the JS runs only in the dev-only oracle harness |
| Saving NPCs | Existing leg-anchor rule: a Continue regenerates the system (killed pirates return), recorded in Key Decisions |
| Missions, contracts, passengers | Need this milestone first; next milestones |
| Rock hermits, asteroids, Thargoids | Not part of ordinary pirate and police traffic |

## Scope decisions (owner, 2026-11-25)

D1 bounty at the kill (Oolite); D2 minimal station responder; D3 simplified NPC departure and launch stand-in; D4 repopulation in; D5 catalogue to ~28 records with aft weapons; D6 draw-call spike in Phase 21; D7 pods carry a commodity, scooped pods held as Oolite holds them (saved list); D8 static player role; D9 light hunters only; D10 jettison in; D11 symmetric kill credit, settled in the first law plan; D12 frozen run stays manual, new traffic run in its own file; D13 NPC fuel injectors ported (player's not).

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| FOUND-20 | Phase 21 | Complete |
| DATA-17 | Phase 21 | Complete |
| DATA-18 | Phase 21 | Complete |
| WORLD-08 | Phase 22 | Complete |
| QUAL-09 | Phase 22 | Complete |
| WORLD-20 | Phase 22.1 | Complete |
| WORLD-21 | Phase 22.2 | Complete |
| DOCK-09 | Phase 22.2 | Complete |
| AI-15 | Phase 22.2 | Complete |
| WORLD-22 | Phase 22.3 | Complete |
| WORLD-23 | Phase 22.3 | Complete |
| WORLD-24 | Phase 22.3 | Complete |
| WORLD-25 | Phase 22.3 | Complete |
| WORLD-26 | Phase 22.3 | Complete |
| WORLD-27 | Phase 22.3 | Complete |
| WORLD-28 | Phase 22.3 | Complete |
| AI-02 | Phase 23 | Complete |
| AI-03 | Phase 23 | Complete |
| CBT-19 | Phase 23.1 | Complete |
| CBT-20 | Phase 23 | Complete |
| WORLD-09 | Phase 23 | Complete |
| CBT-11 | Phase 24 | Complete |
| LAW-06 | Phase 24 | Complete |
| AI-12 | Phase 24 | Complete |
| SAVE-11 | Phase 24 | Complete (superseded by format 7, Phase 26.1) |
| AI-05 | Phase 25 | Complete |
| AI-04 | Phase 25 | Complete |
| LAW-01 | Phase 25 | Complete |
| LAW-02 | Phase 25 | Complete |
| LAW-03 | Phase 25 | Complete |
| LAW-04 | Phase 25 | Complete |
| LAW-08 | Phase 25 | Complete |
| LAW-07 | Phase 25 | Complete |
| WORLD-19 | Phase 26 | Complete |
| AI-13 | Phase 26 | Complete |
| QUAL-12 | Phase 26 | Complete |
| QUAL-13 | Phase 26 | Complete |

Staged requirements are mapped to the phase that completes them and are not checked off earlier: QUAL-09 (render spike in Phase 21, browser proof on the real populator in Phase 22); CBT-11 (pod commodity and amount drawn from Phase 21, scooping completes it in Phase 24); AI-04 (pirate trees in Phase 23.1, moved from Phase 23 by D-19, whose pirate traces Phase 23 still records; loot collection and the met-demand break-off in Phase 24, light hunters complete it in Phase 25); AI-13 (reachability test and no-silent-idle guard built in Phases 23 and 23.1: the trader and escort trees in Phase 23 with the pirate entries deferred, the pirate entries in Phase 23.1; grown in Phases 24 and 25, completed in Phase 26 where the acceptance runs assert no faulted AI); QUAL-12 (a standing gate from Phase 21 on, completed in Phase 26); QUAL-13 (boxed real-Oolite census spike in Phase 22, completed in Phase 26). WORLD-09 is delivered whole in Phase 23. CBT-19 moved from Phase 23 to the inserted Phase 23.1 by D-19 (2026-12-01; the phase split, with AI and fire switched on in ordinary play in 23.1). SAVE-11 completes in Phase 24, and LAW-08 in Phase 25 proves the live legal status and kill tally survive it.

**Coverage:**
- v2.4 requirements: 37 total
- Mapped to phases: 37 (Phase 21: 3, Phase 22: 2, Phase 22.1: 1, Phase 22.2: 3, Phase 22.3: 7, Phase 23: 4, Phase 23.1: 1, Phase 24: 4, Phase 25: 8, Phase 26: 4)
- Unmapped: 0 ✓

---
*Requirements defined: 2026-11-25*
*Last updated: 2026-12-06 (CBT-19 complete (Phase 23.1, plan 23.1-21)); 2026-12-02 (Phase 23 split by D-19: CBT-19 mapped to the inserted Phase 23.1, AI-04's pirate trees moved there, AI-13 built in 23 and 23.1; WORLD-09 drops "at the witchpoint" by D-02); 2026-11-30 (WORLD-28 added for Phase 22.3, the owner's direct-vision sun glare extension; WORLD-22 to WORLD-27 added 2026-11-29)*
