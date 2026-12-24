# Requirements: Wegolite

**Defined:** 2026-12-23
**Core Value:** A player can launch, fly, dock, and complete a profitable trade run between two star systems entirely in the browser — faithful to Oolite's rules, data, and feel.

Requirements for milestone v2.6 Missiles and ECM (Phases 34 onward). CBT-09, CBT-10, CBT-21 and AI-06 carry over from the backlog of `milestones/v2.5-REQUIREMENTS.md`; the other IDs are new and continue each category's numbering. Oolite's behaviour, data and text are the default; every divergence gets a `FIDELITY.md` row. Research: `.planning/research/SUMMARY.md` (source reading only, nothing measured yet); owner answers are recorded below under Scope decisions.

## v2.6 Requirements

### Foundation and data

- [x] **FOUND-23**: Every new hashed field of the milestone (missile entities, NPC missile loads and timers, E.C.M. blasts, the player's missile, lock and target-memory state) arrives in one world snapshot bump (v6 to v7) with pristine-omit hashing, and the typed pylons in one save bump (v7 to v8); every golden, flight pin and frozen acceptance run stays unchanged by the bump. Saves of version 7 are refused with a clear notice (pre-release rule of 2026-12-06).
- [x] **DATA-19**: The two missile models, their textures and the exhaust texture are vendored from the local Oolite checkout with `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows; both missiles are compiled; `has_ecm`, the missile launch position and `exhaust` are compiled for every NPC record that authors them.

### Missile flight and blast

- [ ] **AI-06**: A launched missile homes on its target by Oolite's missile AI and tracking, and ends as in Oolite: it detonates near the target, or when the target disappears while it homes, and it ends without a blast when the target is out of reach (beyond 32,000 m) or lost before homing starts, or when its range is spent.
- [ ] **CBT-22**: A detonating missile deals Oolite's shaped blast (power, radius, falloff) to every ship in reach, the launcher and stations included, through the one damage ledger and kill path; a missile that is shot down or killed by E.C.M. deals none, except where Oolite's hardened missile does.

### Player missiles

- [ ] **CBT-09**: Player can arm, lock, select, make safe and fire missiles with Oolite's keys (T, Y, U, M), and target the nearest incoming missile (Shift+T), with Oolite's messages and refusals.
- [ ] **CBT-23**: Player sees the real missile rack on the HUD: a slot per pylon, the missile's type, and Oolite's colours for safe, armed and locked; while ident is on, Oolite's box with the target's name takes the place of the rack.
- [ ] **CBT-24**: Player can buy ECM Hardened Missiles at F3 with Oolite's price and tech level, carry a mixed rack that is saved, and get each missile's own price back on removal.
- [ ] **CBT-25**: Player is warned "Incoming missile." when a missile is launched at them, and the alert condition is red while it lives, as in Oolite.
- [ ] **LAW-10**: A missile has Oolite's legal and kill consequences: the launcher is credited with the bounty and the kill, a blast that hits a clean ship, police or the main station is an offence, and a missile shot down counts as Oolite counts it.

### E.C.M.

- [ ] **CBT-10**: Player can buy an E.C.M. System at F3 and fire it with E: it costs Oolite's energy, spreads in Oolite's four pulses, destroys standard missiles in reach (the player's own included) and hardened ones by Oolite's chance; a damaged E.C.M. does not work.

### NPC missiles

- [ ] **CBT-26**: NPC ships spawn with Oolite's missile loads and launch them, at the player and at each other, by Oolite's launch rule (only when hurt) in ordinary play.
- [ ] **AI-18**: NPC ships and stations answer an incoming missile as in Oolite: E.C.M. after a reaction delay when fitted, otherwise flight and a call for help; the missiles tripwire and the constant `D29_MISSILE_TERM` are retired in the same change.

### Fuel injectors

- [ ] **CBT-21**: Player can buy Witchdrive Fuel Injectors at F3 and hold I to fly at Oolite's injector speed, burning fuel at its rate, also under mass lock; it stops with an empty tank, damaged injectors or the torus drive, with Oolite's messages.

### Targeting equipment

- [ ] **CBT-27**: With the Multi-Targeting System each missile on the rack keeps its own target.
- [ ] **CBT-28**: Only with the Scanner Targeting Enhancement does the player see Oolite's frame around the locked target, with its name, distance and legal status, a direction cue, and red when the crosshairs are on it; today's free frame is removed.
- [ ] **CBT-29**: With the Target System Memory Expansion the player can step through up to 16 earlier targets with + and -, skipping those that are gone.

### Exhaust plumes

- [ ] **WORLD-31**: The player's ship, NPC ships and missiles show Oolite's engine exhaust plumes, growing with speed and changing colour under injectors, within the draw-call and frame-time budgets (todo `2026-12-01-ship-exhaust-plumes`).

### Small fixes and tests

- [ ] **QUAL-17**: "Target lost." appears only in the cases where Oolite prints it, measured in headless Oolite first (todo `2026-12-07-target-lost-on-destroyed-or-vanished-lock`).
- [ ] **QUAL-18**: The laser temperature bar turns yellow and red at Oolite's thresholds (todo `2026-12-17-lt-bar-colours`).
- [ ] **QUAL-19**: The companion ejection run has a docked floor that does not rest on one capsule, designed before NPC missiles are switched on, and exits 0 (todo `2026-12-22-companion-run-docked-floor`).
- [x] **QUAL-20**: The three test gaps of the v2.5 audit are closed (todo `2026-12-22-v2.5-test-gaps`).

### Acceptance

- [ ] **QUAL-21**: Determinism holds with missiles, E.C.M. and injectors: the world hash is equal at 30, 60 and 144 Hz; the 20-seed, collisions, traffic and companion ejection runs are rerun on the remote after the phases that change NPC or world code, with a floor on missiles launched; launch rate, missile flight and E.C.M. effect are compared with headless Oolite with thresholds written first; the browser stories pass (fire at and kill a pirate, survive an incoming missile with E.C.M., outrun one on injectors).

## Future Requirements

Deferred, tracked but not in this roadmap. Carried over from `milestones/v2.5-REQUIREMENTS.md`, with the v2.6 scoping notes.

- **CBT-30**: The Quirium Cascade Mine with its chain reaction and the NPC flight from it (todo `2026-12-23-quirium-cascade-mine`; deferred by the owner 2026-12-23)
- **CBT-13b**: The energy unit and shield boosters with Oolite's effects (todo `2026-12-23-energy-unit-and-shield-boosters`)
- **CBT-31**: The Integrated Targeting System, dim frames on every remembered target (todo `2026-12-23-integrated-targeting-system`)
- **WORLD-13**: Faithful port of Oolite's station launch/dock queue and NPC docking (todo `2026-12-13-world-13-faithful-station-queue`). *Recommended to the owner on 2026-12-23 as the milestone after v2.6.*
- **LAW-09**: Dynamic player roles (pirate victim choice, police forgiveness)
- **AI-14**: The salvager, the miner and the patrol replacement of `oolite-stationAI.js` (salvager: todo `2026-12-09-station-salvager-with-scavengers`)
- **WORLD-08b**: Scavengers, shuttles, medium and heavy hunter packs, assassins, trader opportunists (shuttles: todo `2026-12-19-population-shuttles-shuttle-tree`)
- **WORLD-12**: Asteroid fields and rock hermits placed as Oolite places them; **DEATH-04**: mining asteroids with a mining laser and scooping the splinters as Minerals; **AI-09**: the rock hermit's AI (todo `2026-12-04-asteroids-mining-and-rock-hermits`)
- **WORLD-xx**: Sky tint and fog inside a planet's atmosphere (todo `2026-12-13-atmosphere-sky-tint-and-fog`); sparks from overheated and damaged ships (todo `2026-12-13-heat-and-damage-sparks`)
- Sound and music; QUAL-01 steady frame rate

## Out of Scope

| Feature | Reason |
|---------|--------|
| Thargoid missiles (thargons) and turrets | No Thargoids or turreted ships in the roster; later milestone |
| Radio messages when an NPC fires or notices a missile | Stock Oolite has no text for them; silent is faithful |
| A weapons-offline toggle | Wegolite has none; weapons count as always online, recorded in `FIDELITY.md` |
| Oolite's `m`-without-lock leftover flag | An upstream bug; not ported, recorded in `FIDELITY.md` |
| Softening NPC missiles by hand | If they match Oolite they stay; if not, the port is fixed |
| Missions, contracts, passengers | Later milestones |

## Scope decisions (owner, 2026-12-23)

S1 direction: missiles and ECM with the player's fuel injectors; energy unit, shield boosters and the station queue later. S2 the Quirium Cascade Mine deferred. S3 Multi-Targeting, Scanner Targeting and Target Memory all taken in. S4 four todos folded in: exhaust plumes, "Target lost.", LT bar colours, the companion run's floor. S5 the frame around a locked target follows Oolite: it comes only with the Scanner Targeting Enhancement, so today's free frame goes away in the change that puts the item on sale (this revises D-03 of Phase 13). S6 the Integrated Targeting System deferred with a todo. S7 this requirements list approved.

## Todo triage (2026-12-23)

**Must include**

- `2026-11-25-missiles-and-ecm`: the milestone goal
- `2026-12-22-v2.5-test-gaps`: its own deadline is the first phase of this milestone (QUAL-20)
- `2026-12-22-companion-run-docked-floor`: NPC changes need this run and it exits 1 today; the owner took it in (QUAL-19)
- `2026-11-26-npc-variant-family-instancing`: its trigger (new render keys) fires; re-measure the draw calls only, build it only over budget

**Worth including (taken in by the owner)**

- `2026-12-01-ship-exhaust-plumes`: missiles and injectors are hard to see without it (WORLD-31)
- `2026-12-07-target-lost-on-destroyed-or-vanished-lock`: missile locks change the same function (QUAL-17)
- `2026-12-17-lt-bar-colours`: same HUD file as the missile rack (QUAL-18)

**Can wait**

- `2026-11-11-cargo-purchase-cost-basis-tracking`: own save field and UI task, unrelated
- `2026-11-11-terminal-color-palette-setting`: settings UI, unrelated
- `2026-11-16-ci-e2e-timeout-margins`: standing watch on CI
- `2026-11-16-phase-14-review-followups`: needs an owner trailer of its own
- `2026-11-17-phase-16-review-info-items`: acts on measured triggers only
- `2026-11-17-ui-flight-hud-differences-from-oolite`: own HUD task; only the missile rack is taken by CBT-23
- `2026-11-18-outfitting-bargain-tech-days`: separate sales rule
- `2026-11-20-divergence-e126-compass-cycle`: needs an owner decision, unrelated
- `2026-11-20-divergence-e138-player-drift-edges`: needs an owner decision; the injector phase must not change it silently
- `2026-11-21-damaged-equipment-in-use`: waits for an autopilot or galactic jump
- `2026-11-21-hull-wear-renovation-and-fuel-price`: own save field and rules
- `2026-11-21-planet-noise-polar-cap-one-off-ci-failure`: watch only
- `2026-11-22-home-screen-damaged-equipment-and-repair`: own UI task
- `2026-11-24-credits-glyph-legibility`: cosmetic, needs a design choice
- `2026-11-25-move-to-node-26-lts`: tooling, own change
- `2026-11-25-osv-scanner-with-container-releases`: waits for published images
- `2026-11-26-npc-atlas-texture-memory`: waits for GPU memory pressure
- `2026-11-27-hud-message-texts-and-localisation`: goes with localisation (owner)
- `2026-11-27-lint-type-assertions-and-source-text-tests`: tooling, own change
- `2026-11-29-entity-shadows`: rendering, unrelated
- `2026-11-30-title-screen-ship-visible`: needs a title design decision
- `2026-12-01-comm-log-window`: own HUD feature
- `2026-12-01-hdr-canvas-backbuffer`: needs GPU memory measurements
- `2026-12-01-hyperspace-break-pattern-and-jump-rings`: rendering, unrelated
- `2026-12-01-oolite-sky-star-sprites`: rendering, unrelated
- `2026-12-01-planet-sunlit-relief-normal-map`: rendering, unrelated
- `2026-12-01-scene-colour-capture-placement`: before a test reads the capture
- `2026-12-02-speed-up-the-unit-suite-long-pole`: tooling, own change
- `2026-12-04-asteroids-mining-and-rock-hermits`: own milestone candidate
- `2026-12-04-system-threat-level-on-data-screen`: own UI feature
- `2026-12-05-side-laser-aim-term`: no side weapon is added
- `2026-12-05-station-queue-congestion-deaths`: closes with WORLD-13
- `2026-12-06-npc-player-alert-read-point`: needs its own measurement; CBT-25 changes the alert inputs, not the read point
- `2026-12-08-market-row-without-stock-is-not-selectable`: market UI, unrelated
- `2026-12-09-light-mask-oolite-particle-blur`: a choice by look, unrelated
- `2026-12-09-station-salvager-with-scavengers`: needs scavengers and WORLD-13
- `2026-12-10-flown-docking-computer`: own feature
- `2026-12-11-repop-comparison-courier-destinations`: waits for rock hermits
- `2026-12-11-repop-comparison-smuggler-behaviour`: comparison reading, no known bug
- `2026-12-11-repop-comparison-station-freighter-draws`: sampling noise
- `2026-12-11-repop-comparison-teanrebi-pirates`: comparison reading, no known bug
- `2026-12-12-repopulation-robustness-followups`: no ordinary game reaches it
- `2026-12-13-atmosphere-sky-tint-and-fog`: rendering, unrelated
- `2026-12-13-heat-and-damage-sparks`: rendering, own task
- `2026-12-13-move-to-typescript-7`: waits for typescript-eslint
- `2026-12-13-phase-26.1-review-followups`: session code, unrelated
- `2026-12-13-world-13-faithful-station-queue`: deferred again; proposed as the next milestone
- `2026-12-16-comms-from-a-ship-that-dies-this-tick`: the comms arm is not changed: missiles have no comms text
- `2026-12-16-paused-frame-draws-the-previous-tick`: frame loop, unrelated
- `2026-12-16-repop-soak-contact-class`: comes first if the repopulation soak is rerun for QUAL-21
- `2026-12-16-steps-after-failed-arrival`: needs a failed arrival
- `2026-12-18-low-altitude-speed-cue`: rendering, needs captures
- `2026-12-19-explosion-designs-for-later`: design store
- `2026-12-19-oolite-bloom`: rendering, own task
- `2026-12-19-player-explosion-burst-model`: only when the owner asks
- `2026-12-19-population-shuttles-shuttle-tree`: with WORLD-08b
- `2026-12-21-cargo-pod-owner-during-and-after-a-tow`: no effect on play known
- `2026-12-21-stand-in-dock-approach-from-behind`: closes with WORLD-13
- `2026-12-22-capsule-landing-time-differs-from-oolite`: follows recorded divergence E-273
- `2026-12-22-new-ship-destination-default`: the missile AI sets its own destination; check in the missile phase

## Traceability

Which phases cover which requirements. Filled by the roadmap (2026-12-23); each requirement is mapped once, to the phase that completes it.

| Requirement | Phase | Status |
|-------------|-------|--------|
| FOUND-23 | Phase 34 | Complete |
| DATA-19 | Phase 34 | Complete |
| QUAL-20 | Phase 34 | Complete |
| AI-06 | Phase 35 | Pending |
| CBT-22 | Phase 35 | Pending |
| CBT-09 | Phase 36 | Pending |
| CBT-23 | Phase 36 | Pending |
| LAW-10 | Phase 36 | Pending |
| QUAL-17 | Phase 36 | Pending |
| QUAL-18 | Phase 36 | Pending |
| CBT-10 | Phase 37 | Pending |
| CBT-24 | Phase 37 | Pending |
| CBT-26 | Phase 38 | Pending |
| AI-18 | Phase 38 | Pending |
| CBT-25 | Phase 38 | Pending |
| QUAL-19 | Phase 38 | Pending |
| CBT-21 | Phase 39 | Pending |
| CBT-27 | Phase 40 | Pending |
| CBT-28 | Phase 40 | Pending |
| CBT-29 | Phase 40 | Pending |
| WORLD-31 | Phase 41 | Pending |
| QUAL-21 | Phase 42 | Pending |

Staged (ROADMAP.md, "Staged verification"): QUAL-21 is a standing gate from Phase 34 on (the by-hand reruns) and completes in Phase 42. CBT-24 has its typed pylons, save and refund in Phase 34 and its sale in Phase 37. LAW-10 has its credit and offence rules in Phase 35 and completes when the player fires in Phase 36. CBT-25 is built in Phase 36 and completes when NPC ships launch in Phase 38. AI-18 has the flight and the call for help from Phase 35 on and completes in Phase 38.

**Coverage:**
- v2.6 requirements: 22 total
- Mapped to phases: 22
- Unmapped: 0

---
*Requirements defined: 2026-12-23*
*Last updated: 2026-12-23 after the v2.6 roadmap (Phases 34-42)*
