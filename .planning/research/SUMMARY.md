# Project Research Summary

**Project:** Wegolite, milestone v2.6 "Missiles and ECM"
**Domain:** Faithful browser port of Oolite: missile combat, E.C.M., player fuel injectors, targeting equipment, exhaust plumes
**Researched:** 2026-12-23
**Confidence:** HIGH for what the sources say; MEDIUM for the design built on them; run-time behaviour not established

Details: [STACK](STACK.md), [FEATURES](FEATURES.md), [ARCHITECTURE](ARCHITECTURE.md), [PITFALLS](PITFALLS.md). Read at `609dc18a` against Oolite pin `7437f22`. **Nothing was built, run or measured.** Labels: **[read]** read in source, **[inferred]** follows from lines read, **[measure]** needs headless Oolite or a Wegolite run.

## Executive Summary

The milestone adds no library, version or service. It needs five vendored files (two missile models, two textures, one exhaust texture), a small missile catalogue, two new NPC fields, and simulation code that mostly plugs into prepared seams: the entity kind `"missile"`, the events `missileLaunched`, `missileDetonated` and `ecmFired`, the priority AI's half-ported missile responses, and the populator's cut awards. All seven equipment rows are already compiled [read].

Recommended approach: one snapshot bump (6 to 7) and one save bump (7 to 8) in Phase 34 with no behaviour; then missile flight and blast; then player missiles; then E.C.M.; then NPC missiles together with NPC E.C.M. and station handlers, behind a switch that the last plan turns on. Injectors, targeting equipment and plumes are separable.

The main risks are these. Acceptance runs can stay green without ever seeing a missile, because the frozen AI twin passes a fixed set of inputs [inferred]. Code that compares `kind` with a literal silently ignores a missile. The blast is lethal and indiscriminate (about 436 m, the launcher and station included). Literal ports of frame-step rules and script timers break determinism. Each has a concrete prevention below.

## Key Findings

### Recommended Stack

No npm, Docker or Compose change. Existing ingest code parses the models, writes GLB and WebP and computes hulls; plumes are one instanced additive draw, a pattern already in `src/render/bodies/` [read].

- Vendor `oolite_missile.dat`, `oolite_missile_hardhead.dat`, their diffuse PNGs and `oolite-exhaust-blur.png` (CC BY-NC-SA 3.0), with `ASSETS.md`, `NOTICE` and checksums. Do not vendor the legacy `missile.dat`/`missile.png`.
- Compile the authored warhead (180 / 32.5 m / 0.1, proximity 25 m, range 30,000 m), not the script fallbacks (170 / 32.5 / 0.25). Compile `ecmResponse` as an enum.
- Compile `has_ecm` (a probability rolled once per ship), missile launch position and exhaust lists; refuse authored `missile_role` and `missile_load_time`.
- HUD, keys and texts are hand-ported constants with plist cites.

### Expected Features

**Table stakes:** arm, lock, select, untarget, fire (t, u, y, m, r); a missile type per pylon; missile entity with its end cases; shaped blast with law and kill credit; NPC loads, launch rule and responses; E.C.M. for player, NPCs and stations; hardened missiles; HUD rack; "Incoming missile." and red alert.

**In scope and separable:** player injectors (work under mass lock, 2,450 m/s), T (target incoming), Multi-Targeting, Target Memory, Scanner Targeting, plumes, "Target lost.", LT bar colours.

**Behaviour that shapes requirements [read]:**
- NPCs launch only when damaged: never at full energy, with one missile only below 50 %.
- One missile never kills a Cobra with full shields and energy; a second on the same side can. A new commander has no E.C.M.
- E.C.M. costs 50 energy, pulses four times from the firing point over 2 s, and also destroys the firer's own missiles. A hardened missile survives all four with 65.6 %.
- Core Oolite has no missile comms text; the only warning is "Incoming missile.".
- The player has no launch reload delay [inferred].
- About 10 % of NPC missiles are hardened [inferred, measure].

**Defer:** `EQ_INTEGRATED_TARGETING_SYSTEM` (a HUD addition over memory and scanner targeting), Cascade Mine, energy units, shield boosters, turrets, Thargoids, sound, OXP hooks.

### Architecture Approach

A missile is kind `"missile"` with `CLASS_MISSILE`, driven by a `missile` tree in the priority engine plus a port of `missileTrackPrimaryTarget`. Launches drain at one point in `stepWorld`; detonations become ledger records and every end goes through `killShip`; E.C.M. is a hashed list of blasts on `World`. The profile owns typed pylons, the combat state owns arming and locks, and events connect them as fuel scooping does.

**Major components:**
1. `sim/combat/missile/{launch,blast}.ts`: one launch path and one blast producer for player and NPC.
2. `sim/combat/{ecm,pylons}.ts`, `sim/npc/track-missile.ts`: pulses, player state machine and target memory, homing.
3. Ledger, `kill.ts`, AI handlers, station responder: modified; `render/bodies/plumes.ts`: new.

### Critical Pitfalls

1. **Vacuous or unplanned-red acceptance.** Route missile facts through inputs the frozen twin already passes (`AiStepContent`), add floors (launched, ECM fired, killed by ECM), declare a missile death class first, and ask for all harness trailers in one request.
2. **A blast has two identities.** Shield facing and death cause use the missile body; credit, offence, bounty and AI reactions use the owner, copied at launch. Several consumers test `kind === "laser"` and a new damage kind silently skips them. One test per consumer.
3. **Kind gates.** Laser, ident, collision, drift, ledger and kill sites skip a missile without an error. Walk the list (ARCHITECTURE 2.6), one full-world test per included gate.
4. **Frame step and hidden state.** One launch roll per tick with that tick's dt; ECM timers, pulses and `pitching_over` are stored, hashed fields, never closures. Twin tests at 30/60/144 Hz with a missile in flight.
5. **Stale locks and ids.** One `clearTargeting` at every world boundary, with a property test.

## Disagreements Between the Research Files

| Topic | Disagreement | Settled as | Why |
|---|---|---|---|
| Catalogue | STACK: separate catalogue, counterpoint that `NPC_SHIP_KEYS` if missiles are ships; ARCHITECTURE speaks of spec keys | Separate `ships-missiles.json`; the two keys are render spec keys and `trafficModelGlb` looks them up there | The kind is not `"ship"`; the 31-record roster is pinned and feeds draw-call specs and the populator oracle [read] |
| Entity kind | None in substance (ARCHITECTURE, PITFALLS agree) | `"missile"`. Walk the gates; add a named predicate only where it replaces a changed line | PITFALLS' wider refactor and raw-comparison guard are optional scope; the plan decides |
| Acceptance inputs | ARCHITECTURE: a new optional fact leaves frozen runs identical; PITFALLS: that makes them vacuous | PITFALLS: pass through `AiStepContent`; the 20-seed flyer run must still not move | The twin is SHA-pinned and passes a fixed list [read, effect inferred] |
| Launch roll stream | ARCHITECTURE: ship's `combat` stream, only when loaded; PITFALLS: never | A new append-only purpose | Keeps laser draws of armed ships; no Oolite stream to match |
| Pylons | ARCHITECTURE: slots with a gap until docking; FEATURES: pylons close up | Compact ordered typed list, at most four | Checked: `fireMissile` calls `removeFromPylon`, which calls `tidyMissilePylons` in flight (`PlayerEntity.m:5264, 10399`) [read] |
| Police hardened missiles | FEATURES, ARCHITECTURE cut sites: police get them; STACK: no-op | STACK: port the calls as no-ops | `_setMissiles` does nothing without `autoWeapons`, and Vipers have 0 (`oolite-populator.js:2301-2303`) [read] |
| Salvo detonation | ARCHITECTURE: build all blast records, then apply; PITFALLS: one by one | A missile killed by an earlier blast in the pass does not detonate | Oolite damages inside the entity loop [inferred, measure]; otherwise a salvo multiplies damage |
| Phase order, player gear | PITFALLS: injectors, player ECM and targeting in one early phase before the missile; ARCHITECTURE: each after its consumer | ARCHITECTURE | E.C.M. and Multi-Targeting cannot be tested without missiles and pylons; injectors stay free to run early |
| Where items go on sale | ARCHITECTURE Phase 34 sells hardened missiles; PITFALLS: on F3 only with an effect | Save type in 34, F3 sale in 37 | Project rule in `outfitting.ts` |
| "Target lost.", LT bar | PITFALLS: gear phase; ARCHITECTURE: player missiles | Phase 36 | Same function and file |
| Plume history | STACK: 16 frames, depends on frame rate, sample by time; ARCHITECTURE: samples every 0.05 s | Sample every 0.05 s in the renderer | Checked: `OOExhaustPlumeEntity.m:38, 115` samples by time, at frame granularity [read] |
| Silent refusals | FEATURES: stay silent; PITFALLS: a message per refused step | Port silent; owner question 5 | Oolite is the default |

Blast radius and damage do **not** disagree: all give 180-280 on the target, reach about 436 m plus victim radius. NPC launches and E.C.M. **do** need to land together, and all three files that address it agree: E.C.M. mechanics may precede (Phase 37), but NPC loads, launch, NPC and station E.C.M., the D-29 supplies term and tripwire retirement are one phase with the switch last.

## Implications for Roadmap

### Phase 34: Fields, save format and content
**Rationale:** the only snapshot and save bump; no golden may move.
**Delivers:** snapshot v7 (NPC ordered typed load, next launch tick, ECM fitting and due ticks, ECM blasts, missile owner/target/`pitching_over`, launch adjust, player pylons, locks, memory, ECM and injector state), save v8 with typed pylons, fuel accumulator bound, random purposes, vendored assets, new content fields, tripwire (b) and (f) amended, seams guard, consumer and gate tables, decision on the populator oracle, harness trailer request. Folded todo `v2.5-test-gaps` (raise the `ai-cadence` timeout first).
**Avoids:** a second bump; pitfalls 1 to 4 designed in.

### Phase 35: Missile flight and blast
**Rationale:** everything else needs a working missile.
**Delivers:** entity, tree, tracking, 30-tick fuse in `canCollide`, launch path (a full store refuses and keeps the missile), blast with two identities, kill branch, gate walk, hull, scanner blip; launched by tests only. Re-measure draw calls (80 budget).
**Avoids:** duds, self-collision, salvo stacking, kind gates.

### Phase 36: Player missiles
**Delivers:** pylon state, t, T, y, u, m, HUD rack replacing the fixed placeholder, messages, per-pylon refunds, "Target lost.", LT bar colours.
**Addresses:** first player-visible result; no NPC fires back.

### Phase 37: E.C.M.
**Delivers:** pulses, both missile responses, player E.C.M. (key e, energy drain outside the ledger), `EQ_ECM` and hardened missile on sale.
**Avoids:** "E destroys all enemy missiles" simplification.

### Phase 38: NPC missiles and E.C.M.
**Rationale:** needs 35 and 37; counters before the threat.
**Delivers:** first, the companion-run docked floor fix in its own commit; then loads, launch decision, responses, station handlers, timers, `D29_MISSILE_TERM`, tripwire retired, switch on with a before-and-after table (deaths by class and role, police losses, capsules, station offences, skipped arrivals).
**Avoids:** lethality from a port error; population stream shifts.

### Phase 39: Player injectors
**Delivers:** speed branch, slow-down ramp (factor 32, not the torus factor), burn on the shared accumulator, `fuelBurned`, key i. Independent after 34.

### Phase 40: Targeting equipment
**Delivers:** Multi-Targeting, Target Memory (16 slots, plus/minus), Scanner Targeting. Needs 36 and owner question 1.

### Phase 41: Exhaust plumes
**Delivers:** one batched plume layer for player, NPCs and missiles, with the injector look. Needs 35 and 39.

### Phase 42: Milestone acceptance
**Delivers:** 20-seed (unmoved), traffic, soak and ejection runs with missile floors, comparison with headless Oolite, browser stories, FIDELITY walk.

### Phase Ordering Rationale

- 34 first; 37 never after 38. 36 and 37 may swap but share `combat/step.ts` and `combat/state.ts`.
- 39 is filler work if the missile chain waits.
- Size 35 and 38 from a measured end-to-end slice; open a draft pull request early so CI runs throughout.

### Research Flags

- **Deep:** Phase 35 (detonation order against lasers and movement, missile wreckage from `n_alloys`, tracking oracle, launcher in its own blast); Phase 38 (launch rate, volley interval at accuracy below 0, load and ECM draws, effect on soak runs).
- **Medium:** Phase 41 (contacts carry no entity id, so trail history needs speed/turn derivation or an opaque key; blending, cost at 152 ships).
- **Light or none:** 34, 36, 37 (pulse tick), 39 (ramp, readers of "above maximum speed"), 40, 42.

Oolite probes to batch (none exists yet): missile flight, blast, type draw, ECM, launch rate and volley, duds, injectors, plumes, lock loss. First check the hashes of `oolite-default-ship-script.js` and `shipdata.plist` in the reference build.

## Confidence Assessment

| Area | Confidence | Notes |
|---|---|---|
| Stack | HIGH | Plist lines and tree read; hardened share and draw-call cost inferred |
| Features | HIGH | Cited to source; lock-loss cases and encounter frequency open |
| Architecture | MEDIUM-HIGH | Integration points read; design choices and ordering are judgement |
| Pitfalls | MEDIUM-HIGH | Sources read; consequences inferred |

**Overall confidence:** MEDIUM. Behaviour that depends on frame order or frame step is unmeasured.

### Gaps to Address

**To be measured:** detonation against laser and movement order; volley interval; share of contact duds; missile wreckage; extra explosion cloud on detonation; ECM pulse tick; "Target lost." cases; state after T; `launchingMissile` effect; missiles live at once; how often a player meets a missile. The companion ejection run is recorded as exiting 1 today (todo, not rerun).

**Todos to triage besides the six folded in:** `npc-variant-family-instancing` (trigger fires; measure in 35), `station-queue-congestion-deaths`, `repop-soak-contact-class`, `comms-from-a-ship-that-dies-this-tick`, `cargo-pod-owner-during-and-after-a-tow`.

**Owner questions (deduplicated, unanswered):**

| # | Question | Recommendation |
|---|---|---|
| 1 | Wegolite draws the target frame for free; in Oolite it comes with Scanner Targeting. Take the free frame away? | Yes, Oolite's rule; decide by Phase 36 |
| 2 | A shot-down missile counts as a kill with no bounty, so rating rises. Keep? | Keep |
| 3 | Oolite bug: pressing m without a lock lets the next y pass the target on. Port it? | No, with a FIDELITY row, after measuring |
| 4 | Oolite can take weapons offline; Wegolite cannot. Add the toggle? | No, treat weapons as always online; FIDELITY row |
| 5 | Oolite says nothing when a launch is refused, or why a stray blast near a station made you an offender. Add texts? | Port silent first; propose texts separately |
| 6 | Port only the scanner blur on E.C.M., or also the bad-signal screen effect? | Blur only, FIDELITY row |
| 7 | Defer the Integrated Targeting System? | Yes |
| 8 | Frozen test files need your approval trailer (new death class, companion floor rule). Approve? | One batched request in Phase 34, before any run |
| 9 | If your own blast makes you an offender, keep it? | Measure in Oolite first |
| 10 | Should your own plumes show in the aft view? | Follow Oolite; confirm with a screenshot |
| 11 | If missiles prove far deadlier than in Oolite with no port error found, what then? | Raise only if measured; no hand tuning |

## Sources

All HIGH (read directly), no web or Context7 source:
- Oolite checkout at `7437f22`: `src/Core/**`, `oolite-priorityai.js`, `oolite-missileAI.js`, `oolite-populator.js`, `Resources/Config/*.plist`.
- Wegolite at `609dc18a`: `src/`, `tests/guards`, `tests/acceptance`, `tests/measure`, `tools/`, `docs/PERFORMANCE.md`, `FIDELITY.md`, `.planning/RETROSPECTIVE.md`, pending todos.

---
*Research completed: 2026-12-23*
*Ready for roadmap: yes*
