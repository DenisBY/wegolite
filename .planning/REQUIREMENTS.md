# Requirements: Wegolite

**Defined:** 2026-12-13
**Core Value:** A player can launch, fly, dock, and complete a profitable trade run between two star systems entirely in the browser — faithful to Oolite's rules, data, and feel.

Requirements for milestone v2.5 Sun, Planet and Pod (Phases 27 onward). IDs and wording carry over from `milestones/v2.0-REQUIREMENTS.md` where a backlog requirement already existed (narrowed to this milestone's scope where noted); the other IDs are new and continue each category's numbering. Oolite's behaviour, data and text are the default; every divergence gets a `FIDELITY.md` row. Research: `.planning/research/SUMMARY.md`; owner answers are recorded below under Scope decisions.

## v2.5 Requirements

### Foundation and data

- [x] **FOUND-21**: Every new hashed field of the milestone (NPC cabin temperature, NPC heat insulation, the hulk state of an abandoned ship, escape-pod counts, capsule crew, the player's fuel-skim accumulator and cabin heat inputs, the escape-pod flight mode) arrives in one world snapshot bump (v5 to v6) with pristine-omit hashing; every golden, flight pin and the 20-seed, collisions and traffic acceptance runs stay unchanged by the bump.
- [x] **DATA-10**: The escape capsule's model and textures are vendored from the local Oolite checkout through `scripts/vendor-oolite.sh` with `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows; the capsule is compiled into the client and NPC catalogues; `has_escape_pod` and `heat_insulation` are compiled for every NPC record; a spawnable player Cobra Mk III record is compiled for the abandoned ship. *(Narrowed from the v2.0 backlog to escape capsules.)*

### Close-range sun

- [x] **WORLD-29**: Close to the sun the player sees Oolite's sun: corona rings pulled toward the eye, the disc drawn as a flat opaque fan, and the star glare inside its altitude, matched against headless-Oolite captures at 2, 3 and 4 sun radii and inside the glare altitude; the sun-proximity tripwire is retired in the change that ports the geometry (todo `2026-11-30-sun-close-range-corona-geometry`).

### Stellar hazards

- [x] **DEATH-03**: Contact with the planet or the sun destroys the player's ship and NPC ships as in Oolite (sphere contact, no bounce, no shield step, nobody credited, no legal change); a ship landing on the planet is exempt by the rule measured in headless Oolite; the game-over screen names the cause. *(Narrowed: the heat half moves to DEATH-07.)*
- [x] **DEATH-07**: The player's cabin heats near the sun by Oolite's formula and cools by its rule, overheating drains the shields and then the energy, and a heat death goes through the one player death path; the HUD's cabin temperature gauge and heat alert read the live value, and the cabin temperature first-use hint is corrected.
- [x] **DEATH-08**: Flying low over a planet heats the player's cabin by Oolite's atmospheric friction (below 5 km altitude, scaled by speed), through the same cabin model.
- [x] **CBT-13**: Player can buy Heat Shielding at F3 with Oolite's price and tech level; it adds Oolite's insulation to every heat term, and a damaged Heat Shielding stops protecting. *(Narrowed: the energy unit and shield boosters stay in Future.)*
- [x] **DEATH-05**: With undamaged Fuel Scoops the player refuels by skimming the sun inside Oolite's distance at its rate, shown by "Fuel scoop active." and Oolite's HUD scoop indicator; the fuel reaches the profile identically in live play and in the Node replay. *(Narrowed: atmospheric heating moves to DEATH-08.)*
- [x] **AI-16**: NPC ships heat up near the sun and under laser fire, take heat damage and can burn, and skim fuel at the sun when fitted with scoops, by the same rules as Oolite's `ShipEntity` update; a ship that lacks the fuel for its route and may skim flies to the sun for it, by Oolite's priority AI (owner, 2026-12-17).

### Player escape pod

- [x] **DEATH-02**: Player can buy an Escape Pod at F3 and eject with Escape (double press) in flight; after Oolite's 10 s ride, in which the abandoned ship drifts away and explodes, the player is docked at the main station, keeping ship, equipment (damaged items stay damaged), credits and fuel, losing the cargo in the hold and the pod, with the legal status cleared and the clock advanced by Oolite's rule (tested at its boundaries). Oolite pays no insurance money and gives no new ship.
- [x] **DEATH-09**: Ejecting is refused where Oolite refuses it (docked, dead, no pod) and cancels a running hyperspace countdown; an Escape press that closes a screen never counts as the first press; the escape sequence is never saved and the rescue goes through the ordinary docking path.

### NPC escape capsules and rescue

- [x] **AI-10**: NPC ships that carry an escape pod eject a capsule by Oolite's rules when losing a fight (the energy trigger on a laser hit, Oolite's chance per hit); the abandoned ship becomes an unpowered hulk; an abandoned police ship or police-class defender destroys its own hull 10 s after ejecting, as in Oolite, and other hulks drift until destroyed.
- [x] **AI-17**: An escape capsule flies Oolite's shuttle AI to the main station or the planet and leaves the system there, holding its crew.
- [x] **LAW-05**: Player can scoop NPC escape capsules with Fuel Scoops and is rewarded on docking by Oolite's rules (insurance, capture bounty, or one tonne of Slaves), with Oolite's rescue texts and generated crew names.

### Small fixes

- [x] **QUAL-14**: A burnt-out wreck that explodes shows Oolite's wreckage explosion on screen, with no kill credit (todo `2026-12-02-burnt-out-wreck-visible-explosion`).
- [x] **WORLD-30**: The torus drive's nearest surface reads the live buoys: a destroyed buoy no longer caps the torus factor and a moved buoy counts where it is (todo `2026-11-20-torus-nearest-surface-live-buoys`).
- [x] **QUAL-15**: The altitude bar gets its first-use hint, like the other gauges (todo `2026-11-18-wire-the-hud-altitude-bar`).
- [x] **FOUND-22**: The unused `SaveControllerDeps.syncEconomyProbe` member is removed from the save controller and every caller (todo `2026-12-13-unused-save-controller-economy-probe-dep`).

### Acceptance

- [x] **QUAL-16**: Determinism holds with the new hazards: the world hash is equal at 30, 60 and 144 Hz in scenarios with stellar contact, sun heat, skimming, an ejection and an NPC capsule; the 20-seed, collisions and traffic acceptance runs are rerun on the remote after the phases that change NPC or world code; the browser stories pass (die at the planet, overheat at the sun, skim to a full tank, eject and be rescued, scoop a capsule for a fee); abandonment and capsule behaviour are compared with headless Oolite with thresholds written first.

## Future Requirements

Deferred, tracked but not in this roadmap. Carried over from `milestones/v2.4-REQUIREMENTS.md`, with the v2.5 scoping notes.

- **CBT-09**: Player can arm, lock and fire missiles and hardened missiles, and NPCs launch missiles (todo `2026-11-25-missiles-and-ecm`). *Placed first in the next milestone by the owner on 2026-11-27; superseded by the owner's v2.5 choice on 2026-12-13.*
- **CBT-10**: Player can fire an ECM that destroys standard missiles in range
- **AI-06**: Missiles home on their target per Oolite's missile AI
- **CBT-13b**: The energy unit and shield boosters with Oolite's effects (the rest of the v2.0 CBT-13)
- **LAW-09**: Dynamic player roles (pirate victim choice, police forgiveness)
- **AI-14**: The salvager, the miner and the patrol replacement of `oolite-stationAI.js` (salvager: todo `2026-12-09-station-salvager-with-scavengers`)
- **WORLD-13**: Faithful port of Oolite's station launch/dock queue and NPC docking (todo `2026-12-13-world-13-faithful-station-queue`). *Placed in v2.5 by the owner on 2026-12-05 (ROADMAP D18), deferred again on 2026-12-13; NPC capsules dock through the stand-in until it lands.*
- **WORLD-08b**: Scavengers, shuttles, medium and heavy hunter packs, assassins, trader opportunists
- **CBT-21**: Player fuel injectors
- **WORLD-12**: Asteroid fields and rock hermits placed as Oolite places them; **DEATH-04**: mining asteroids with a mining laser and scooping the splinters as Minerals; **AI-09**: the rock hermit's AI (todo `2026-12-04-asteroids-mining-and-rock-hermits`)
- **WORLD-xx**: Sky tint and fog inside a planet's atmosphere (todo `2026-12-13-atmosphere-sky-tint-and-fog`); sparks from overheated and damaged ships (todo `2026-12-13-heat-and-damage-sparks`)
- Sound and music; QUAL-01 steady frame rate

## Out of Scope

| Feature | Reason |
|---------|--------|
| Passenger capsules (several pods per ship) | `has_escape_pod` is a probability in stock data, so Oolite launches the crew pod only; to be confirmed in the capsule phase |
| The "Life Support Failure!" game over when no main station exists | Unreachable: every Wegolite system has a main station; a tripwire guards the branch instead |
| Nova heat multipliers, scripted rescue overrides, rescue in another system, the trumble reset | Mission and OXP hooks Wegolite does not have |
| Player role memory loss on ejection | Wegolite has no dynamic player roles (LAW-09 is Future) |
| Running Oolite's JavaScript at runtime | Rejected at v2.0: closure-held AI state cannot be saved or hashed |
| Missions, contracts, passengers | Later milestones |

## Scope decisions (owner, 2026-12-13)

S1 scope: options 3 (planet, sun, heat, skimming) and 4 (escape pod) of the candidate list; S2 all four sun items (heat and damage, skimming, Heat Shielding, close-range sun); S3 all three planet items (contact, atmospheric friction, NPC contact); S4 player pod and NPC capsules; S5 four triaged todos taken in (ALT hint, burnt-out wreck explosion, `syncEconomyProbe`, torus live buoys); S6 the escape pod follows Oolite (no insurance payout, no new ship); S7 NPC heat included; S8 capsules fly the shuttle AI; S9 HUD scoop indicator and atmosphere sky tint and fog deferred (the indicator taken into Phase 30, owner 2026-12-17); S10 WORLD-13 deferred again.

## Traceability

Which phases cover which requirements. Filled by the roadmap (2026-12-13); each requirement is mapped once, to the phase that completes it.

| Requirement | Phase | Status |
|-------------|-------|--------|
| FOUND-21 | Phase 27 | Complete |
| DATA-10 | Phase 27 | Complete |
| WORLD-29 | Phase 28 | Complete |
| DEATH-03 | Phase 29 | Complete |
| QUAL-14 | Phase 29 | Complete |
| WORLD-30 | Phase 29 | Complete |
| DEATH-07 | Phase 30 | Complete |
| DEATH-08 | Phase 30 | Complete |
| CBT-13 | Phase 30 | Complete |
| DEATH-05 | Phase 30 | Complete |
| AI-16 | Phase 30 | Complete |
| QUAL-15 | Phase 30 | Complete |
| DEATH-02 | Phase 31 | Complete |
| DEATH-09 | Phase 31 | Complete |
| FOUND-22 | Phase 31 | Complete |
| AI-10 | Phase 32 | Complete |
| AI-17 | Phase 32 | Complete |
| LAW-05 | Phase 32 | Complete |
| QUAL-16 | Phase 33 | Complete |

Staged: QUAL-16 is a standing gate from Phase 27 on (the by-hand acceptance reruns after each phase that changes NPC, world or combat code) and completes in Phase 33. If Phase 32 is split at planning time, LAW-05 moves to the first part and AI-10 and AI-17 to the second (ROADMAP.md, Phase 32).

**Coverage:**
- v2.5 requirements: 19 total
- Mapped to phases: 19
- Unmapped: 0

---
*Requirements defined: 2026-12-13*
*Last updated: 2026-12-13 after the v2.5 roadmap (Phases 27-33)*
