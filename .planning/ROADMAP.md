# Roadmap: Wegolite

## Milestones

- ✅ **v1.0 Wegolite v1 Core Loop** — Phases 1-7 (shipped 2026-11-08 as `v0.1.0`; archived 2026-11-10)
  - Full phase details: [.planning/milestones/v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md)
  - Requirements: [.planning/milestones/v1.0-REQUIREMENTS.md](milestones/v1.0-REQUIREMENTS.md)
  - Open at archive: QUAL-01 (60 fps evidence on the reference desktop), deferred by the owner on 2026-11-08 and again on 2026-11-13; it stays with the unscheduled performance phase (former Phase 23, see "Later (unscheduled)")
- ✅ **v2.0 Foundation** — Phase 8 (shipped 2026-11-13; no release tag, the latest release is `v0.3.0`)
  - Full phase details: [.planning/milestones/v2.0-ROADMAP.md](milestones/v2.0-ROADMAP.md) (also holds the former Phases 9-23 plan)
  - Requirements: [.planning/milestones/v2.0-REQUIREMENTS.md](milestones/v2.0-REQUIREMENTS.md) (also holds the 55 requirements of the former v2.1 Combat & Traffic plan and their phase mapping)
  - Open at archive: review WR-01 (contain a throwing AI module; now FOUND-15 in Phase 12); e2e flakes under load (D-2)
- ✅ **v2.1 World Population Base** — Phases 9-12 (shipped 2026-11-14; no release tag, the latest release is `v0.3.0`)
  - Full phase details: [.planning/milestones/v2.1-ROADMAP.md](milestones/v2.1-ROADMAP.md)
  - Requirements: [.planning/milestones/v2.1-REQUIREMENTS.md](milestones/v2.1-REQUIREMENTS.md)
  - Audit: [.planning/milestones/v2.1-MILESTONE-AUDIT.md](milestones/v2.1-MILESTONE-AUDIT.md) (tech_debt: 12/12 requirements, no blockers)
  - Open at archive: review WR-01 (a refused `begin()` at arrival leaves the origin world installed; now FOUND-17 in Phase 13), buoys not yet blocking hyperspace, the deferred real-Oolite mass check; all three are todos
- ✅ **v2.2 Weapons and NPC Flight** — Phases 13-14 (shipped 2026-11-16; no release tag, the latest release is `v0.3.0`)
  - Full phase details: [.planning/milestones/v2.2-ROADMAP.md](milestones/v2.2-ROADMAP.md)
  - Requirements: [.planning/milestones/v2.2-REQUIREMENTS.md](milestones/v2.2-REQUIREMENTS.md)
  - Audit: [.planning/milestones/v2.2-MILESTONE-AUDIT.md](milestones/v2.2-MILESTONE-AUDIT.md) (tech_debt: 10/10 requirements, no blockers)
  - Open at archive: lasers and ident do not yet hit stations or buoys (now CBT-17 in Phase 18); Phase 14 review follow-ups (acceptance run in no gate, frozen-detector blind spot, `dt` coupling), all todos
- ✅ **v2.3 Combat and Death** — Phases 15-20 (shipped 2026-11-24; released as `v0.8.0`, tagged 2026-11-24, the latest release; the quick tasks since it sit under `[Unreleased]`)
  - Full phase details: [.planning/milestones/v2.3-ROADMAP.md](milestones/v2.3-ROADMAP.md)
  - Requirements: [.planning/milestones/v2.3-REQUIREMENTS.md](milestones/v2.3-REQUIREMENTS.md)
  - Audit: [.planning/milestones/v2.3-MILESTONE-AUDIT.md](milestones/v2.3-MILESTONE-AUDIT.md) (tech_debt: 16/16 requirements, no blockers)
  - Open at archive: the docked F-key bug from the Phase 19 UAT (major, undiagnosed) and the F6 toggle bug; review warnings of Phases 18 and 20; recorded Oolite divergences of Phases 18 and 19; all todos
- ✅ **v2.4 Pirates and Police** — Phases 21-26.1 (shipped 2026-12-13; released as `v0.10.0`)
  - Full phase details: [.planning/milestones/v2.4-ROADMAP.md](milestones/v2.4-ROADMAP.md)
  - Requirements: [.planning/milestones/v2.4-REQUIREMENTS.md](milestones/v2.4-REQUIREMENTS.md)
  - Audit: [.planning/milestones/v2.4-MILESTONE-AUDIT.md](milestones/v2.4-MILESTONE-AUDIT.md) (tech_debt: 37/37 requirements, 14/14 seams and 12/12 flows after Phase 26.1, no blockers)
  - Open at archive: no browser run of the production defaults; the arrival's station hull race; two manual checks deferred to the deployed HTTPS site (bfcache restore, two tabs); repopulation comparison differences with headless Oolite; wrecks never spawn above 127 live entities; all todos
- 🚧 **v2.5 Sun, Planet and Pod** — Phases 27-33 (in progress; roadmap created 2026-12-13)
  - Requirements: [.planning/REQUIREMENTS.md](REQUIREMENTS.md) (19 requirements: FOUND-21, DATA-10, WORLD-29, DEATH-03, DEATH-07, DEATH-08, CBT-13, DEATH-05, AI-16, DEATH-02, DEATH-09, AI-10, AI-17, LAW-05, QUAL-14, WORLD-30, QUAL-15, FOUND-22, QUAL-16; owner scope decisions S1-S10 of 2026-12-13)
  - Research: [.planning/research/SUMMARY.md](research/SUMMARY.md) (with `STACK.md`, `FEATURES.md`, `ARCHITECTURE.md` and `PITFALLS.md` beside it)
  - Phase details: below

## Phases

<details>
<summary>✅ v1.0 Wegolite v1 Core Loop (Phases 1-7) — SHIPPED 2026-11-08, ARCHIVED 2026-11-10</summary>

- [x] Phase 1: Foundation, Containers & Compliance (7/7 plans) — completed 2026-11-02
- [x] Phase 2: Data Pipeline & Content Compiler (9/9 plans) — completed 2026-11-03
- [x] Phase 3: Flight in the Lave System (14/14 plans) — completed 2026-11-04
- [x] Phase 4: Manual Docking (8/8 plans) — completed 2026-11-05
- [x] Phase 5: Docked Economy & Station Screens (6/6 plans) — completed 2026-11-06
- [x] Phase 6: Hyperspace, Navigation & Persistence (17/17 plans) — completed 2026-11-07
- [x] Phase 7: Hardening & Community Release (12/12 plans) — completed 2026-11-08; QUAL-01 deferred by the owner

Total: 73 of 73 plans complete. Phase directories now live in `.planning/milestones/v1.0-phases/`.

</details>

<details>
<summary>✅ v2.0 Foundation (Phase 8) — SHIPPED 2026-11-13</summary>

- [x] Phase 8: Session Split and World Core (16/16 plans) — completed 2026-11-13; v1 play unchanged on a multi-entity world (stable ids, seeded streams, a world hash, the typed AI seam and a tick-stepping test hook)

Scope: narrowed on 2026-11-13 from Phases 8-23 to Phase 8 alone (PROJECT.md Key Decisions). Requirements FOUND-10 to FOUND-14, 5/5 complete. The AI seam, the snapshot codec and the reserved events are provisional until later phases exercise them; Phase 12 is the first. Phase directory now lives in `.planning/milestones/v2.0-phases/`.

</details>

<details>
<summary>✅ v2.1 World Population Base (Phases 9-12) — SHIPPED 2026-11-14</summary>

- [x] Phase 9: NPC Content (5/5 plans) — completed 2026-11-14
- [x] Phase 10: Ship Mass (4/4 plans) — completed 2026-11-14
- [x] Phase 11: Minimal Save Schema v3 (4/4 plans) — completed 2026-11-14
- [x] Phase 12: Inert Ships and the World Lifecycle (14/14 plans) — completed 2026-11-14

Total: 27 of 27 plans complete. Requirements 12/12. Phase directories now live in `.planning/milestones/v2.1-phases/`.

</details>

<details>
<summary>✅ v2.2 Weapons and NPC Flight (Phases 13-14) — SHIPPED 2026-11-16</summary>

- [x] Phase 13: Views, Lasers and Shields (16/16 plans) — completed 2026-11-15
- [x] Phase 14: NPC Flight and Steering Fidelity Gate (19/19 plans) — completed 2026-11-16

Total: 35 of 35 plans complete. Requirements 10/10. Phase directories now live in `.planning/milestones/v2.2-phases/`.

</details>

<details>
<summary>✅ v2.3 Combat and Death (Phases 15-20) — SHIPPED 2026-11-24</summary>

- [x] Phase 15: Damage Ledger and Kills (6/6 plans) — completed 2026-11-16
- [x] Phase 16: Wreckage, Cargo and the Entity Cap (9/9 plans) — completed 2026-11-17
- [x] Phase 17: NPC Fire and Hits on the Player (13/13 plans) — completed 2026-11-19
- [x] Phase 18: Stations, Buoys and Collisions (22/22 plans) — completed 2026-11-20
- [x] Phase 19: Equipment Damage and Repair (15/15 plans) — completed 2026-11-22
- [x] Phase 20: Player Death and Game Over (13/13 plans) — completed 2026-11-24

Total: 78 of 78 plans complete. Requirements 16/16. Phase directories now live in `.planning/milestones/v2.3-phases/`.

</details>

<details>
<summary>✅ v2.4 Pirates and Police (Phases 21-26.1) — SHIPPED 2026-12-13</summary>

- [x] Phase 21: Roster, State Shape and Seams (19/19 plans) — completed 2026-11-26
- [x] Phase 22: Initial Population (16/16 plans) — completed 2026-11-26
- [x] Phase 22.1: Per-system main stations (INSERTED) (13/13 plans) — completed 2026-11-27
- [x] Phase 22.2: Station as a collider for NPC ships (E-135) (INSERTED) (8/8 plans) — completed 2026-11-28
- [x] Phase 22.3: Scene visual fidelity: tone mapping, sun-colour lighting and station flashers (INSERTED) (16/16 plans) — completed 2026-12-01
- [x] Phase 23: Priority AI, Traders and Pirates (38/38 plans) — completed 2026-12-02
- [x] Phase 23.1: Pirates, Fire and the Switch-On (INSERTED) (24/24 plans) — completed 2026-12-06
- [x] Phase 24: Loot, Scooping and Jettison (18/18 plans) — completed 2026-12-08
- [x] Phase 25: Police, Legal Status, Bounty and Rating (20/20 plans) — completed 2026-12-10
- [x] Phase 26: Repopulation and Milestone Acceptance (18/18 plans) — completed 2026-12-12
- [x] Phase 26.1: Post-audit fixes (INSERTED) (16/16 plans) — completed 2026-12-13

Total: 206 of 206 plans complete. Requirements 37/37. Phase directories now live in `.planning/milestones/v2.4-phases/`.

</details>

### 🚧 v2.5 Sun, Planet and Pod (In Progress)

**Milestone goal:** Flying near the planet and the sun becomes dangerous as in Oolite, and the player can survive the loss of the ship in an escape pod.

**Scope rule:** the necessary technical minimum, by the owner's standing rule ("less, but better"), inside the owner's scope decisions S1-S10 of 2026-12-13 (REQUIREMENTS.md, "Scope decisions"). Seven phases, the research's cut kept (see "Changes from the research suggestion"). That is one above the 4-6 standard-granularity guide, but Phase 28 is render-only and runs beside Phase 27, so the sequential path is six phases. Each phase is one delivery boundary with its own risk: the one snapshot bump with the new content, the close-range sun that sun heat needs first, stellar contact with the death-cause plumbing, the one cabin step (heat, Heat Shielding, skimming and NPC heat), the player's pod, the NPC capsules with the rescue payout, and the milestone acceptance. Missiles and ECM, the faithful station queue (WORLD-13, deferred again by S10), the HUD fuel-scoop indicator, atmosphere sky tint and fog, heat sparks, passenger capsules and the rest of Future Requirements stay out.

**Phase numbering:** continues from v2.4 (Phases 21-26.1); there is no reset. Decimal phases (for example 32.1) are urgent insertions.

- [x] **Phase 27: Snapshot v6 and Content** - Every new hashed field of the milestone arrives in one world snapshot bump (v5 to v6) with pristine-omit hashing, and the escape capsule, `has_escape_pod`, `heat_insulation` and a spawnable player Cobra Mk III are compiled with provenance; nothing plays differently, and every golden, pin and acceptance run stays unchanged (completed 2026-12-14)
- [x] **Phase 28: Close-Range Sun** - Close to the sun the player sees Oolite's sun (corona rings pulled toward the eye, a flat opaque disc fan, star glare), matched against headless-Oolite captures; the sun-proximity tripwire is retired with the geometry; render-only, beside Phase 27 (completed 2026-12-16)
- [x] **Phase 29: Planet and Sun Contact** - Touching the planet or the sun destroys the player and NPC ships as in Oolite, ships landing on the planet excepted, and the game-over screen names the cause; a burnt-out wreck explodes visibly, and the torus drive reads the live buoys (completed 2026-12-16)
- [x] **Phase 30: Cabin Heat, Heat Shielding and Sun Skimming** - The sun and low flight over the planet heat the cabin by Oolite's formula, overheating drains shields then energy and kills, Heat Shielding at F3 protects, Fuel Scoops skim fuel at the sun, NPC ships heat, burn and skim by the same rules, and the altitude bar gets its hint (completed 2026-12-18)
- [x] **Phase 31: Player Escape Pod** - The player buys an Escape Pod at F3, ejects with a double Escape, rides 10 s while the old hull explodes, and is docked at the main station after Oolite's clock advance, keeping ship, equipment, credits and fuel, losing cargo, pod and criminal record; the unused `syncEconomyProbe` is removed (completed 2026-12-19)
- [x] **Phase 32: NPC Escape Capsules and Rescue** - Losing NPC ships eject capsules by Oolite's rules, the law destroys the empty hulks, the capsules fly the shuttle AI to the station or the planet, and the player scoops them for Oolite's rescue reward on docking (completed 2026-12-21)
- [x] **Phase 33: Milestone Acceptance** - Determinism holds with every new hazard, the five browser stories pass, abandonment and capsules are compared with headless Oolite, and the three acceptance runs and `verify-full` hold on the remote (completed 2026-12-22)

**Owner decisions in force** (taken 2026-12-13, REQUIREMENTS.md "Scope decisions"; each recorded in PROJECT.md Key Decisions, and in FIDELITY.md where it diverges from Oolite, by the phase named):

| # | Decision | Recorded and consumed in |
|---|----------|--------------------------|
| S1 | Scope: options 3 (planet, sun, heat, skimming) and 4 (escape pod) of the candidate list | every phase |
| S2 | All four sun items: heat and damage, skimming, Heat Shielding, the close-range sun | Phases 28, 30 |
| S3 | All three planet items: contact, atmospheric friction, NPC contact | Phases 29, 30 |
| S4 | The player's pod and NPC capsules | Phases 31, 32 |
| S5 | Four triaged todos taken in: the ALT first-use hint (QUAL-15), the burnt-out wreck explosion (QUAL-14), `syncEconomyProbe` (FOUND-22), the torus live buoys (WORLD-30) | Phases 29, 30, 31 |
| S6 | The escape pod follows Oolite: no insurance payout, no new ship | Phase 31 |
| S7 | NPC heat is in (AI-16): NPC ships heat near the sun and under laser fire, burn, and skim at the sun | Phase 27 (fields), Phase 30 |
| S8 | Capsules fly Oolite's shuttle AI (AI-17) | Phase 32 |
| S9 | The atmosphere sky tint and fog are deferred (todos); the HUD fuel-scoop indicator, deferred with them on 2026-12-13, was taken into Phase 30 by the owner on 2026-12-17 (30-CONTEXT D-03) | Phase 30 (the indicator); the rest none (Future) |
| S10 | WORLD-13 is deferred again; NPC capsules dock through the existing stand-in until it lands | Phase 32 |

**Staged verification:** each staged requirement is mapped once, to the phase that completes it, and is not checked off earlier.

- QUAL-16: a standing gate from Phase 27 on (the by-hand reruns of the 20-seed, collisions and traffic runs after each phase that changes NPC, world or combat code; see each phase's "Acceptance reruns" line); the cadence hashes over every hazard, the browser stories and the headless-Oolite comparison complete it in Phase 33.
- FOUND-21 completes in Phase 27. The later phases only give its pristine fields their first non-pristine values; a field found missing later is an amendment the owner approves, not a quiet second bump.
- DATA-10 completes in Phase 27. The capsule's first spawns come later: the player's pod in Phase 31 (client catalogue) and NPC capsules in Phase 32 (NPC catalogue).

**Changes from the research suggestion** (`.planning/research/SUMMARY.md`, "Implications for Roadmap", Phases 27-33):

- The seven phases and their order are kept, including Phase 28 beside Phase 27.
- AI-16 (NPC heat and NPC sun skimming), which the research deferred, joins Phase 30: the owner took it in (S7, 2026-12-13). It shares the cabin step's sun term and `alt1`, so it lands with the player's heat, and its fields land in Phase 27's bump (the NPC cabin temperature, the NPC heat insulation (Phase 27 D-14), and the NPC fuel accumulator, which must leave `InjectorState` for ships without injectors: research pitfall 8). Consequences: every laser hit on an NPC now writes hashed heat, so Phase 30 moves the combat goldens and twin hashes once, with a measured cause; Phase 30 also reruns the traffic run (it changes NPC code), where the research named only the 20-seed and collisions runs; and the research's flag on Oolite's update order of NPC heat against collisions now applies.
- The F3 sale of the two new items moves out of Phase 27. Phase 27 puts `EQ_HEAT_SHIELD` and `EQ_ESCAPE_POD` into the single-instance, damageable and save sets (pitfall 24); each reaches the F3 sale list (`VISIBLE_EQUIPMENT_KEYS`) in the phase that makes it work (Heat Shielding in Phase 30, the Escape Pod in Phase 31). Reason: no build between the phases sells an item that does nothing (the inert-equipment precedent, D15, needed its own FIDELITY row and tripwire).
- Phase 27 also reruns the collisions run: FOUND-21 names all three acceptance runs, where the research named the 20-seed and traffic runs.
- Phase 32 may be split at planning time (see the phase).

**Recorded decisions this milestone changes**, each amended in the phase named, in the same commit as the rule it changes:

- Phase 27: the world snapshot moves from v5 to v6 (the v5 row covered the v2.4 field set only). The guard that forbids the escape capsule in the NPC catalogue (`npc-ships.test.ts`) and FIDELITY E-195 and E-196 are revised with the `has_escape_pod` and `heat_insulation` compile (`oolite-comparison-thresholds.ts` already excludes the capsule role and stays unchanged, a frozen file), and the FIDELITY rows "NPC escape pod: `has_escape_pod` is not compiled" and "NPC cabin temperature and `heat_insulation`: not compiled" are rewritten for the compile (their behaviour rows close in Phases 30 and 32).
- Phase 28: FIDELITY E-230 (the corona on one eye-facing plane) is rewritten; the sun-proximity tripwire is retired in the geometry commit, never weakened.
- Phase 30: the constant `PLAYER_HEAT_INSULATION` is replaced at every reader by the insulation derived from the installed, undamaged equipment; the cabin temperature first-use hint, which today names only hits past the shields, is corrected.
- Phase 31: the PROJECT.md Active line "continue on insurance" is reworded to the faithful behaviour (S6).
- Phase 32: the stale "nothing ejects" FIDELITY rows are closed; `POPULATION_DEBRIS_RESERVE` (104) is recomputed with abandonment.

### Execution Order and Parallel Tracks

Phases 27 and 28 can run side by side; the rest run in order, one at a time, because each consumes the one before it.

| Phase | Depends on | Can run beside | Must land before |
|-------|------------|----------------|------------------|
| 27. Snapshot v6 and Content | Phase 26.1 (shipped in v2.4) | 28 | 29 to 33 (every field and record they use) |
| 28. Close-Range Sun | nothing in this milestone (Phase 22.3's sun and glare, shipped) | 27 | 30 (the sun-proximity tripwire fires on the first sun-heat change) |
| 29. Planet and Sun Contact | 27 | none | 30 (the death-cause plumbing heat deaths reuse), 31, 32 (the landing exemption capsules rely on) |
| 30. Cabin Heat, Heat Shielding and Sun Skimming | 27, 28, 29 | none | 31 (the escape sequence keeps Oolite's skim block and skips its cabin heat branch), 32 (NPC hit heat) |
| 31. Player Escape Pod | 27, 30 | none | 32 (the shared capsule path and the `dumpItem` kinematics) |
| 32. NPC Escape Capsules and Rescue | 27, 29, 30, 31 | none | 33 |
| 33. Milestone Acceptance | 27 to 32 | none | The milestone close |

Ordering rules:

- Phase 27 designs every new hashed field of the milestone once (FOUND-21) and bumps the world snapshot once (v5 to v6) with pristine-omit hashing, so a world that uses none of the fields hashes as before. No later phase bumps the snapshot version. No save-format bump is expected: format 7 is docked-only, the pod's flight mode is never saved, and capsule crews are settled before the manifest merge at docking; a needed save bump is an owner amendment.
- One death path: planet, sun and heat deaths are new ledger record kinds (`"stellar"`, `"heat"`) that feed the one `killPlayer`; `tests/guards/player-death-producer.test.ts` stays green, and no planet, sun or heat kill credits anybody or changes legal status. The escape pod is not a death and never reaches the game-over flow.
- New draws (abandonment roll, rescue clock advance, crew, doppelganger) use new stateless keyed purposes reserved in Phase 27; never a new draw on an existing stream (the purpose `"eject"` is taken).
- Tripwires: `sun-proximity-tripwire` is retired in Phase 28's geometry commit; `hull-wear-tripwire` stays green without edits (the player's `fuelChargeRate` is the constant 1.0 with a FIDELITY row, and the doppelganger copies no trade-in factor); the pod's step is named without the token "autopilot" (the `damaged-equipment-in-use` tripwire); the unreachable "Life Support Failure!" branch gets a tripwire instead of a port (REQUIREMENTS.md Out of Scope).
- The acceptance runs are a standing gate (QUAL-16, AGENTS.md): rerun by hand on the remote test machine, the 20-seed and traffic runs after any plan that changes `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`, the collisions run after any plan that changes `src/sim/combat/**` or the collision and avoidance code in `src/sim/npc/`, each result recorded in the plan's SUMMARY. Thresholds and detectors are frozen; a change needs the owner's `Detector-change-approved-by-owner` trailer. Planet and sun deaths, and entity ids shifting after the first abandonment, are expected movements, not detector failures.
- Re-pins: goldens and twin hashes move only with a measured cause (Node equal to the browser). The v2.4 standing re-pin approval does not carry over by itself; re-pin questions go to model consensus unless the owner extends the approval.
- Headless Oolite (`tools/oolite-reference`, on the remote) measures what the source leaves open: the close-range captures (Phase 28), the landing exemption (Phase 29), abandonment and capsule behaviour (Phases 32 and 33). The thresholds of each comparison are written before it runs.
- The fidelity rule holds: Oolite's behaviour, data and text are the default, and every divergence gets a FIDELITY.md row with reviewer agreement; newcomer-friendly texts may diverge with a row each.
- Bulk verification is Vitest scenarios; browser specs stay opt-in smoke or journey checks on the browser-test bundle, traffic off by default. Every new sim function is total on malformed input and covered by a fast-check property; bounds live in `src/sim/world/limits.ts` only.
- Gate choice per plan is AGENTS.md's: pure `src/sim/` plans need `test`, `lint` and `typecheck`; browser-facing code needs `verify`; render, input, persistence and network-guard changes end with `verify-full`. `verify-full` runs on the remote test machine at every phase gate, automatically, with no owner checkpoint (owner, 2026-11-21), and `npm run test:oolite-src` runs at every phase close.

## Phase Details

### Phase 27: Snapshot v6 and Content

**Goal**: Every new hashed field and every content record the milestone needs exists once, so no later phase reopens the data shape, while nothing plays differently: a world that uses none of the new fields hashes exactly as before, and every golden, pin and acceptance run stays unchanged
**Depends on**: Nothing
**Builds on**: Phase 21's single-bump pattern (snapshot v5, pristine-omit hashing), Phase 24's Fuel Scoops and the content pipeline (all shipped in v2.4)
**Parallel track**: Phase 28 (render-only) can run beside it
**Requirements**: FOUND-21, DATA-10
**First plan** (suggested): measure and pin before any change: every golden, flight pin and twin hash, and the results of the 20-seed, collisions and traffic runs at the starting commit, so the bump can be shown to move nothing
**Success Criteria** (what must be TRUE):
  1. The world snapshot is version 6 and carries every new field of the milestone (NPC cabin temperature, NPC heat insulation, the hulk state of an abandoned ship, escape-pod counts, capsule crew, the player's fuel-skim accumulator and cabin heat inputs, the escape-pod flight mode) in its sanitiser and hash, the entity fields also in its codec (the player-side fields have no snapshot codec because no in-flight player state is persisted; PROJECT.md Key Decisions row 'World snapshot version 6'), each omitted from the hash while pristine; a world that uses none of them hashes exactly as before, and the hash replays equal at 30, 60 and 144 Hz.
  2. Every golden, flight pin and twin hash is unchanged, and the 20-seed (21 of 21), collisions and traffic acceptance runs, rerun on the remote after the bump and after the catalogue change, give the same results as before the phase.
  3. The escape capsule's model and its three textures come from the local Oolite checkout through `scripts/vendor-oolite.sh` with `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows; the capsule is compiled into the client and the NPC catalogues; every NPC record carries Oolite's `has_escape_pod` and `heat_insulation`; a spawnable player Cobra Mk III record exists; all of it sits behind the strict schema, the golden and the content drift gate, and a cold start stays under the 9,437,184-byte first-load ceiling with traffic on and off.
  4. In ordinary play nothing changes yet: no NPC ejects, no cabin heats, the F3 sale list is unchanged, and the guards that forbade the capsule (with FIDELITY E-195 and E-196) are revised by a recorded decision in the same commit as the compile.
**Scope note**: the seams the later phases share are built here with pin tests and no ordinary-play consumer: the widened `HitRecord.kind` (`"stellar"`, `"heat"`), `PlayerDeathCause` and `docked.via`; `FlightMode "escapePod"` in the type, the sanitiser and the hash only; the new stateless RNG purposes reserved; `ATMOSPHERE_DEPTH` moved from `src/render/bodies/atmosphere.ts` into a sim module the renderer imports (the friction height is Oolite's 5,000 m, not the 500 m shell); `oolite-wreckage-explosion` compiled for Phase 29; `EQ_HEAT_SHIELD` and `EQ_ESCAPE_POD` in the single-instance, damageable and save sets, not yet in the F3 sale list.
**Acceptance reruns**: all three (20-seed, collisions, traffic), each required unchanged (FOUND-21).
**Gate**: pure `src/sim/` plans `test`, `lint`, `typecheck`; content plans also `assets:check`; the catalogue and first-load plans `verify` (the client catalogue loads at boot); `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close.
**Research flag**: none; standard patterns (Phases 15 and 21 precedent), skip research-phase.
**Pitfalls to address** (research PITFALLS.md): 7 (cadence and hash breakage), 8 (the NPC fuel accumulator inside `InjectorState`), 17 (the doppelganger record), 21 (the capsule as a plain pod or a plain ship), 24 (the damageable, save and repair sets)
**Decisions to settle**: where the NPC fuel accumulator lives for ships without injectors (AI-16 makes NPCs skim, so it leaves `InjectorState` inside the v6 bump; Oolite keeps one accumulator per ship, starting at 1.0 for an NPC and 0.0 for the player); the field set and its bounds (`src/sim/world/limits.ts` only); how `has_escape_pod` is compiled (a fuzzy probability; its integer reading is verified in Phase 32); whether the owner extends the v2.4 standing re-pin approval to v2.5 (otherwise model consensus with a measured cause)
**Todos**: standing in every phase: `2026-11-16-phase-14-review-followups.md` (by-hand acceptance reruns), `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for new specs)
**Plans**: 10/10 plans complete in 8 waves

Plans:
**Wave 1**
- [x] 27-01-PLAN.md — measure and pin before any change: behaviour and content golden checksums, the hash-literal inventory and the per-seed results of the 20-seed, collisions and traffic runs (D-04, FOUND-21)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 27-02-PLAN.md — tracer: snapshot v6 bump with the NPC cabin temperature, then the capsule crew record, the per-ship heat insulation of NPCs (FOUND-21 amendment, D-14) and every new bound in `limits.ts` (D-06, FOUND-21)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 27-03-PLAN.md — the NPC fuel accumulator leaves the injector state (D-07), plus the hulk state, self-destruct tick and launched pod count (FOUND-21)
- [x] 27-04-PLAN.md — the player's fuel accumulator and air-resistance factor, `FlightMode "escapePod"` and the doppelganger id, with the mode tripwire (FOUND-21)
- [x] 27-05-PLAN.md — shared seams: the two equipment keys in the single-instance, damageable and save sets (D-10), `DamageKind`, `docked.via`, reserved RNG purposes, `ATMOSPHERE_DEPTH` in the sim (D-11)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 27-06-PLAN.md — acceptance round 1 on the remote after the bump, compared with the baseline (D-03)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 27-07-PLAN.md — vendor the escape capsule with provenance; compile `has_escape_pod` and `heat_insulation` on every NPC record; FIDELITY E-195 and E-196 rewritten (DATA-10, D-12)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 27-08-PLAN.md — the `escape-capsule` and `cobra3-player` NPC records with their GLBs, the capsule guard revised, the ship facts re-recorded and the catalogue pins updated, spawn and round-trip proofs, the capsule-explosion tripwire (D-08, D-09, D-12)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 27-09-PLAN.md — the capsule in the client catalogue, `oolite-wreckage-explosion`, the capsule's named case of the traffic-off asset check and both first-load ceilings on the remote (D-05)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 27-10-PLAN.md — acceptance round 2 and the phase gate: goldens, hash literals, the three runs, `verify-full`, `test:oolite-src` (D-03, D-13)

### Phase 28: Close-Range Sun

**Goal**: Close to the sun the player sees the sun Oolite draws, so the heat and skimming of Phase 30 are flown against the right picture: corona rings pulled toward the eye, the disc a flat opaque fan, and the star glare inside its altitude
**Depends on**: Nothing
**Builds on**: Phase 22.3's sun, corona and direct-vision glare (`src/render/bodies/sun.ts`, `sun-glare.ts`, FIDELITY E-230 and E-245; shipped in v2.4)
**Parallel track**: beside Phase 27 (render-only, no hashed state); must land before Phase 30
**Requirements**: WORLD-29
**Success Criteria** (what must be TRUE):
  1. At 2, 3 and 4 sun radii the corona rings sit where Oolite's pulled-toward-the-eye geometry puts them and the disc's edge where its flat opaque fan puts it, matched against new headless-Oolite captures within a tolerance written before the comparison; a ring that lies behind the eye (Oresri's ring 4 at 1.5 sun radii) behaves as it does in Oolite.
  2. Inside the star-glare altitude the whole frame takes Oolite's star glare in the disc colour, stronger the lower the player flies, drawn after the direct-vision glare and matched against a capture inside that altitude; above it the frame is unchanged.
  3. Far from the sun nothing changes: the existing gated fit at 7 sun radii still passes, the billboard does not flip when the eye passes over the sun's pole, and the draw-call budget holds.
  4. The sun-proximity tripwire (`tests/guards/sun-proximity-tripwire.test.ts`) is retired in the commit that ports the geometry, its token list never weakened; FIDELITY E-230 is rewritten, and the todo `2026-11-30-sun-close-range-corona-geometry` is closed.
**Scope note**: `drawDirectVisionSunGlare` is already ported (plan 22.3-16); the star glare is a second overlay of the same kind, drawn after it as Oolite does. One indexed geometry (opaque disc fan and additive corona bands), ring depth from the eye distance, and a hand-built billboard basis, as the research specifies.
**Acceptance reruns**: none (render-only; no `src/sim/` change).
**Gate**: `verify` for every render plan; `verify-full` on the remote at the phase gate (a render change); `npm run test:oolite-src` at the close. Render tasks name the `threejs-shaders`, `threejs-materials` and `threejs-performance` skills (render-skills-pointer).
**Research flag**: Medium; a measurement rather than design research: no close-range reference capture exists, so headless-Oolite captures at 2, 3 and 4 sun radii and inside the glare altitude (the behind-the-eye ring case included) come first; the geometry design is already specified in the todo.
**Pitfalls to address**: 11 (sun heat shipped without the geometry), 12 (wrong billboard basis, culled rings or wrong depth), 13 (placement order and the output contract; a new test pins placement before update in `src/render/sync.ts`)
**Todos**: `2026-11-30-sun-close-range-corona-geometry.md` (closed here)
**Plans**: 8/8 plans complete in 7 waves

Plans:
**Wave 1**
- [x] 28-01-PLAN.md — headless-Oolite close-range captures (2, 3 and 4 R, the glare altitude, Oresri's behind-the-eye ring), the capture reader and the comparison rule written before any comparison (D-09, D-04, WORLD-29)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 28-02-PLAN.md — Oolite's corona arrays (fan and five rings, depth r²/d) and billboard basis in a pure module, replayed against the captured disc edge (D-05, D-06, D-09)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 28-03-PLAN.md — the ported sun mesh replaces the sphere and corona plane in the commit that retires the sun-proximity tripwire; E-230 rewritten, the pole and placement-order tests, the draw-call budget (D-04, D-05, D-06, D-08, D-10, D-11)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 28-04-PLAN.md — Oolite's star glare inside its altitude, drawn after the direct-vision glare, matched against the glare captures (D-07, D-09)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 28-05-PLAN.md — Oolite's shimmer and per-sun hue offset on a render-only seeded generator, the band replay against the captures, the 7 R fit unchanged (D-01, D-02, D-09, D-10)
- [x] 28-08-PLAN.md — the star glare in the browser: `world.starGlare` on the probe, the probe-only spec by distance and docked, its one conditional draw call measured and the budget text updated (D-07, D-10)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 28-06-PLAN.md — the Wegolite candidate shimmer, its measured GPU cost, side-by-side video with Oolite, and the owner's pick (D-03; owner checkpoint)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 28-07-PLAN.md — one shimmer path, E-230 final, the todo closed, verify-full and test:oolite-src at the phase gate (D-03, D-11, D-12, D-13)

### Phase 29: Planet and Sun Contact

**Goal**: The planet and the sun are solid and lethal as in Oolite, for the player and for NPC ships, with the cause of death named, while ships landing on the planet still land; a burnt-out wreck's explosion becomes visible and the torus drive reads the live buoys
**Depends on**: Phase 27
**Requirements**: DEATH-03, QUAL-14, WORLD-30
**Success Criteria** (what must be TRUE):
  1. A player ship that touches the planet or the sun (sphere contact on the body's own radius, not on the drawn atmosphere or corona) is destroyed on that tick through the one player death path, with no bounce, no shield step, nobody credited and no legal change, and the game-over screen names the planet or the sun as the cause.
  2. An NPC ship that touches the planet or the sun is destroyed the same way and credits nobody; a ship landing on the planet is not destroyed, by the rule measured in headless Oolite (recorded as faithful or as a FIDELITY divergence); every hull that launches from the planet clears it at the 250 m launch altitude.
  3. A burnt-out wreck that explodes shows Oolite's wreckage explosion on screen, and nobody is credited with the kill.
  4. A destroyed buoy no longer caps the torus factor, and a buoy that has moved counts where it is.
  5. The 20-seed, collisions and traffic runs, rerun on the remote, pass against their frozen thresholds.
**Scope note**: the planet and the sun are not octree colliders: a sphere contact pass beside the collision stage queues lethal `"stellar"` ledger records (bypassing shields; the source is the body's own id, 29-CONTEXT.md D-10). The burnt-out wreck's explosion is a render-only signal and keeps FIDELITY E-84 (no fragment sprites).
**Acceptance reruns**: all three (the contact pass is `src/sim/combat/**`; NPC deaths and the landing exemption touch `src/sim/npc/**` and `src/sim/world/**`).
**Gate**: sim plans `test`, `lint`, `typecheck`; the game-over text and the wreck explosion signal `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close.
**Research flag**: Medium; needs phase research: the collision-chain pair order and the landing exemption (one chain fixture and one headless-Oolite lander near the planet before the rule is chosen).
**Pitfalls to address**: 3 (a second death path), 4 (kill credit or legal change for a stellar kill), 5 (landing ships destroyed by the new collider), 6 (the radius taken from the atmosphere or corona), 18 (the frozen acceptance runs)
**Decisions to settle**: the landing rule, after the measurement; the game-over wording (Oolite's "hit a planet" and "hit a sun", or plainer newcomer wording with a FIDELITY row each)
**Todos**: `2026-11-10-add-planet-and-sun-collision.md` (closed by DEATH-03), `2026-12-02-burnt-out-wreck-visible-explosion.md` (QUAL-14), `2026-11-20-torus-nearest-surface-live-buoys.md` (WORLD-30); candidate at triage: `2026-11-28-game-over-station-name-traffic-off.md` (the same game-over line)
**Plans**: 3/3 plans complete

Plans:
**Wave 1**
- [x] 29-01-PLAN.md — the player's contact end to end: the contact pass, the ledger's stellar branch, the cause of death, "Crashed into the planet" and "Flew into the sun"; the station named on the same line with traffic off (D-03, D-04, D-07 to D-11, D-14)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 29-02-PLAN.md — the NPC half of the pass: ships, pods and plates die with nobody credited, a landing ship still lands everywhere on the planet; properties, the arrival sweep and the cadence test (D-01, D-02, D-07, D-09 to D-11)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 29-03-PLAN.md — the burnt-out wreck's visible explosion, the torus drive and the dust on the live buoys, and the three acceptance runs on the remote (D-05, D-12, D-13)
**UI hint**: yes

### Phase 30: Cabin Heat, Heat Shielding and Sun Skimming

**Goal**: The sun and low flight over the planet heat the cabin by Oolite's formula and overheating kills, Heat Shielding protects, Fuel Scoops skim fuel at the sun, and NPC ships heat, burn and skim by the same engine rules; the cabin temperature and altitude gauges tell the player what is happening
**Depends on**: Phase 27, Phase 28, Phase 29
**Requirements**: DEATH-07, DEATH-08, CBT-13, DEATH-05, AI-16, QUAL-15
**Success Criteria** (what must be TRUE):
  1. Near the sun, and below 5 km over the planet at speed, the HUD's cabin temperature gauge rises at Oolite's rate and falls by its cooling rule; above the damage threshold the heat alert shows, the shields drain and then the energy, and a heat death goes through the one player death path. The cabin temperature first-use hint names the real heat sources, and the altitude bar shows its own first-use hint.
  2. The player can buy Heat Shielding at F3 at Oolite's price (1,500 Cr) and tech level; with it every heat term (sun, air friction, laser heat) is halved and the outside temperature at which the cabin starts heating doubles, as Oolite's insulation does; a damaged Heat Shielding stops protecting and a repaired one protects again.
  3. With undamaged Fuel Scoops, flying closer to the sun than Oolite's skim distance (about 1.155 sun radii) adds fuel in whole tenths at Oolite's rate while "Fuel scoop active." and Oolite's HUD scoop indicator show; a damaged scoop or a full tank adds nothing; the fuel reached is the same in live play and in the Node replay, and the next hyperspace check accepts it.
  4. NPC ships heat near the sun and under laser fire, take heat damage to their energy and burn at zero (nobody credited), and those with scoops skim fuel at the sun, by Oolite's `ShipEntity` rules; a ship that lacks the fuel for its route and may skim flies to the sun for it, by Oolite's priority AI; the combat goldens and twin hashes this moves are re-pinned once for each measured cause (amended 2026-12-17 after the plan review: 30-CONTEXT D-06 and D-13 put the causes into separate plans).
  5. The world hash is equal at 30, 60 and 144 Hz in a sun-skim scenario and in an atmospheric-burn scenario, and the 20-seed, collisions and traffic runs pass on the remote.
**Scope note**: atmospheric friction heats the player only (Oolite's NPC branch has the sun term alone). AI-16 ports the engine rules of `ShipEntity`'s update; the priority AI's sun-skim route (FIDELITY "NPC sun-skimming in the trader reach", E-321) was a recorded cut; the phase discussion took it in (owner, 2026-12-17, 30-CONTEXT D-05), as the last plan with code. Skimmed fuel reaches the profile through one `fuelScooped` event per whole unit, the hyperspace fuel-cost pattern; the skim message is HUD state, never an event per tick. The HUD scoop indicator joined the phase (30-CONTEXT D-03); sky tint, fog and heat sparks stay deferred (S9).
**Acceptance reruns**: all three (NPC heat and skimming change `src/sim/npc/**` or the world step; the heat record and the cabin step change `src/sim/combat/**`).
**Gate**: sim plans `test`, `lint`, `typecheck`; the HUD gauge, the heat alert, the two hints and the F3 sale `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close.
**Research flag**: High; needs phase research: the float32 casts (`Math.fround` at each of Oolite's C casts), Oolite's update order of NPC heat against collisions (in scope now through AI-16), the four sources of NPC insulation (shipdata, the heat-shield default, the populator's sun-skim trader write, inheritance by escorts and station police), and how the planet looks below 5 km, a range it was never tuned for.
**Pitfalls to address**: 1 (heat formulas and the insulation divisor), 2 (air friction read from the camera or from every planet), 3 and 4 (the heat kind through the one death path, nobody credited), 7 (cadence), 8 and 9 (the accumulator, integer fuel and the skim rules), 10 (the hull-wear tripwire), 24 (Heat Shielding in the damageable and repair sets)
**Decisions to settle**: the re-pin route for the combat goldens that NPC hit heat moves (model consensus with the measured cause, unless the owner extends the v2.4 approval); whether NPC heat and the player's cabin step land in separate waves (the largest requirement set of the milestone)
**Todos**: `2026-11-18-wire-the-hud-altitude-bar.md` (QUAL-15), `2026-12-14-player-heat-fuel-persistence.md`, `2026-12-13-hud-fuel-scoop-status-indicator.md`, `2026-12-11-repop-comparison-courier-destinations.md` (its sun half); deferred by S9 and not consumed: `2026-12-13-atmosphere-sky-tint-and-fog.md`, `2026-12-13-heat-and-damage-sparks.md`
**Plans:** 11/11 plans complete

Plans:
**Wave 1**
- [x] 30-01-PLAN.md — the cabin heats near the sun and overheating kills: both shields, then the energy, one death with the line of its place; three pins with one cause (D-04, D-09, D-10, D-14)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 30-02-PLAN.md — fast, low flight over the planet heats the cabin too; the carried values end at docking; the heat rules against hostile input and the burn at three frame rates (D-09, D-14)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 30-03-PLAN.md — Heat Shielding: bought at F3 it halves every heat term, damaged it stops protecting, repaired it protects again

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 30-04-PLAN.md — sun skimming: whole tenths of fuel through one `fuelScooped` event each, the same in live play and in the replay, accepted by the next jump (D-11)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 30-05-PLAN.md — Oolite's scoop indicator with all its states, and "Fuel scoop active." for as long as fuel flows (D-02, D-03)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 30-06-PLAN.md — the warning "Cabin overheating" at half the gauge, the colours of the CT bar, and the three hints (D-01, D-07, D-08)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 30-07-PLAN.md — NPC ships heat, burn uncredited, warm under laser hits and skim, at three frame rates, with no pin moved (D-09, D-13)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 30-08-PLAN.md — the insulation of couriers and sun-skimmers, nine pins with one cause, and the three acceptance runs on the remote (D-05, D-12, D-13)

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 30-09-PLAN.md — ships short of fuel fly to the sun, skim and jump: the cut E-321 closed; the last plan with game code (D-05, D-06)

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 30-10-PLAN.md — the route proved: first the three acceptance runs and the courier comparison again, then a recorded scenario of Oolite's script and the burning escorts (D-05, D-06)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 30-11-PLAN.md — the close: burn, skim and dive in the browser bundle, the records with the list of re-pins once per cause, and the looks by eye (D-15, D-16)
**UI hint**: yes

### Phase 31: Player Escape Pod

**Goal**: The player can survive the loss of the ship as in Oolite: buy an Escape Pod, eject, ride it for 10 s and wake up docked at the main station with the ship and the money, but without the cargo, the pod or the criminal record
**Depends on**: Phase 27, Phase 30
**Requirements**: DEATH-02, DEATH-09, FOUND-22
**Success Criteria** (what must be TRUE):
  1. The player can buy an Escape Pod at F3 at Oolite's price (1,000 Cr) and tech level and eject in flight with a double Escape press; for Oolite's 10 s the player rides the pod while the abandoned ship drifts away and explodes, and then the player is docked at the main station with full shields and energy.
  2. After the rescue the player has the same ship, equipment (damaged items still damaged), credits and fuel, has lost the cargo and the pod, is Clean, and the clock has advanced by Oolite's rule (12 hours plus 0 to 127 steps of 1.5 hours), tested at both boundaries; no money and no new ship are given.
  3. Ejecting is refused where Oolite refuses it (docked, dead, no pod, a damaged pod counting as none) and cancels a running hyperspace countdown; an Escape press that closes a screen never counts as the first press.
  4. The escape sequence is never saved (a reload during the ride returns to the last docked save), and the rescue arrives through the ordinary docking path with nothing special added.
  5. The unused `SaveControllerDeps.syncEconomyProbe` member is gone from the save controller and from every caller.
**Scope note**: one `ejectEscapePod` command (the double press stays in the input layer), the `escapePod` flight mode, the doppelganger spawned from Phase 27's player Cobra Mk III record. During the sequence Oolite skips the cabin heat branch but still runs the skim block, which is why the phase follows Phase 30. Oolite pays no insurance money and gives no new ship (S6).
**Acceptance reruns**: the 20-seed and collisions runs (the doppelganger and the pod are bodies in the world and in the collision stage); the traffic run as well if a plan changes `src/sim/world/**` or `src/sim/npc/**`.
**Gate**: sim plans `test`, `lint`, `typecheck`; the input, the F3 sale, the HUD and the save guards `verify`; `verify-full` on the remote at the phase gate (input and persistence change); `npm run test:oolite-src` at the close.
**Research flag**: Medium; needs phase research: the player's body radius in the pod, the doppelganger on the rescue tick, and what the ordinary docked path autosaves today (Oolite autosaves only at launch).
**Pitfalls to address**: 10 (the hull-wear tripwire: the doppelganger copies no trade-in factor), 14 (the pod as a death, or the game-over flow reused), 15 (the rescue bypassing or duplicating the docking path), 16 (eject edge cases: docked, launching, paused, countdown, torus, a lethal hit on the same tick), 17 (the doppelganger), 24 (the pod in the damageable and save sets), 25 (the clock advance from the wrong stream or applied as ticks)
**Todos**: `2026-12-13-unused-save-controller-economy-probe-dep.md` (FOUND-22)
**Plans:** 8/8 plans complete

Plans:
**Wave 1**
- [x] 31-01-PLAN.md — the unused `SaveControllerDeps.syncEconomyProbe` member removed from the save controller and every double; the laser shot layer cleared at docking (FOUND-22, folded todos)
- [x] 31-02-PLAN.md — one docked entry: the manual and the computer docking moved byte-neutrally into the shared `enterDocked` helper, and a guard that nothing else sets the docked mode (D-12)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 31-03-PLAN.md — the simulation's eject, ride and rescue: the escapePod mode, Oolite's eject order and refusals, the rescue clock draw, the rescue through the shared docked-entry helper (D-01, D-05, D-06, D-08, D-09, D-11, D-12, D-13)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 31-04-PLAN.md — the abandoned ship: spawned at the eject, drifting unbraked, exploding on the 1,201st ride tick with nothing credited, its id cleared at every world boundary; the pod's radius for NPC reads (D-01, D-02, D-13)
- [x] 31-05-PLAN.md — the double Escape press in the input layer, the ride's input context, the pod status in every step, the refusal lines, and the Escape Pod at F3 (D-03, D-09, D-10)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 31-06-PLAN.md — the app side of the eject and the rescue: the pod leaves the profile, the ride's line and context, the rescue line on the station, the leave prompt, no save during the ride (D-03, D-07, D-08, D-11, D-12)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 31-07-PLAN.md — the ride on screen: forward camera, message rows only, the changelog line for the ride, the browser journey with and without traffic; the escape-pod-mode tripwire retired (D-04)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 31-08-PLAN.md — the close: FIDELITY rows and Key Decisions for every divergence, the insurance line and the DEATH-02 wording, the FEATURES.md correction, the Life Support Failure tripwire (D-08, D-11)
**UI hint**: yes

### Phase 32: NPC Escape Capsules and Rescue

**Goal**: NPC ships that are losing a fight abandon ship as in Oolite: the crew escapes in a capsule that flies to safety, the law destroys the empty hull, and the player can scoop the capsule and be paid for the rescue on docking
**Depends on**: Phase 27, Phase 29, Phase 30, Phase 31
**Requirements**: AI-10, AI-17, LAW-05
**Success Criteria** (what must be TRUE):
  1. An NPC ship that carries an escape pod ejects a capsule by Oolite's energy trigger and its chance per laser hit; the abandoned ship becomes an unpowered hulk that leaves its group and its AI; an abandoned police ship or police-class defender destroys its own hull 10 s after ejecting, as in Oolite, and other hulks drift until destroyed; shooting the hulk still pays its bounty.
  2. The capsule flies Oolite's shuttle AI to the main station or the planet and leaves the system there with its crew; no capsule or hulk shows a faulted AI or a silent idle in the traffic acceptance run.
  3. With Fuel Scoops the player scoops a capsule; on docking the rescue is settled by Oolite's rules (insurance, capture bounty, or one tonne of Slaves) with Oolite's rescue texts and a generated crew name.
  4. A destroyed capsule shows the owner's "Collapse" explosion (a recorded FIDELITY divergence from Oolite's flash and bursts, D-06); abandonment and the crew draw only from new stateless keyed streams; the entity budget and the debris reserve are recomputed with capsules and hulks; and the stale "nothing ejects" FIDELITY rows are closed.
  5. The 20-seed, collisions and traffic runs, rerun on the remote, pass against their frozen thresholds.
**Possible split** (decided at planning time): 32a content, crew, hulk, scoop and payout (LAW-05 completes there); 32b the shuttle AI and the police and defender response (AI-17 and AI-10 complete there). If split, ejection stays off in ordinary play until the shuttle tree lands, because a capsule without its tree trips the traffic run's rule R1, and the coverage table moves the mapping in the same edit.
**Scope note**: capsules are entities of kind `"ship"` with the role `escape-capsule`, never a new `EntityKind`; hulks leave the priority set at abandonment. Crew pods only, no passenger capsules (REQUIREMENTS.md Out of Scope). A capsule that reaches the station docks through the existing stand-in (WORLD-13 deferred, S10). Free consequences to test, not build: pirates salvage capsules, capsules send distress calls.
**Acceptance reruns**: all three.
**Gate**: sim plans `test`, `lint`, `typecheck`; the capsule model, the explosion flash and the rescue lines in the docking report `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close.
**Research flag**: High; needs phase research: the inline delivery of `shipLaunchedEscapePod` before the AI is nulled, crew name generation with the description RNG (Oolite draws from a global stream, Wegolite from a keyed stream per ship: a FIDELITY row), the integer reading of `has_escape_pod`, the capsule debris, and abandonment counts against headless Oolite.
**Pitfalls to address**: 18 (the frozen acceptance runs), 19 (ejection inline in the ledger), 20 (crew, legal status and reward computed the easy way), 21 (capsules modelled as plain pods or plain ships), 22 (the entity budget and the debris reserve), 23 (stale "nothing ejects" assumptions)
**Decisions to settle**: the capsule explosion look (the flash only, its fragment bursts recorded beside E-173, as the research recommends); the split above
**Todos**: candidate at triage: `2026-12-11-wrecks-never-spawn-in-busy-systems.md` (the wreck gate and the debris reserve share the entity-budget recompute)
**Plans**: 14/14 plans complete

Plans:
**Wave 1**
- [x] 32-01-PLAN.md — the content: crew, scoop and rescue texts in the comms, the blur and fragment textures vendored with licence rows, the two fragment explosions compiled, `explosionType` on the wreck records
- [x] 32-03-PLAN.md — the wreck gate in busy systems: wrecks share the debris gate (D-04, D-05 option a), E-74 rewritten, the debris reserve remeasured

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 32-02-PLAN.md — the crew character: Oolite's legacy random walk, `basicSetUp` and `castInRole` from a keyed `crew` stream, the shared name and description walker, the tightened crew record
- [x] 32-04-PLAN.md — the escape capsule as a ship and its "Collapse" explosion (D-06), the capsule test hook, the capsule tripwire rewritten

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 32-05-PLAN.md — the wreck fragments: the Phase 29 wreck models burst with Oolite's fragment explosions, one cloud mesh per texture (D-07, D-08)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 32-06-PLAN.md — the shuttle AI tree with its oracle fixtures, the shuttle destination, the approaching-surface event no longer posted (Oolite's effective behaviour)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 32-07-PLAN.md — the abandonment behind `combat.ejection`: Oolite's trigger, the pod fitting, the crew draw, the capsule launch, the hulk hand-off in Oolite's order (AI-10)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 32-08-PLAN.md — scooping and towing a capsule, the crew carried through the hold, the three scoop messages, the app's crew tables

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 32-09-PLAN.md — the police and defender self-destruct of a hulk after 10 s, the hulk's coast, ROADMAP SC1 and AI-10 reworded (D-01, D-02)
- [x] 32-11-PLAN.md — a jettisoned or NPC-dumped crewed pod launches a capsule with a fresh shuttle AI (D-10)
- [x] 32-12-PLAN.md — the rescue settlement on docking by Oolite's rules and the docking report with the rescue lines first (LAW-05, D-11, D-12), with a browser journey

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 32-10-PLAN.md — the hulk's consequences: full bounty and a counted kill (D-03), derelict for the AI, the pod in the world view, no proximity alert, capsules and hulks drawn as cargo on the scanner

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 32-13-PLAN.md — the first-use capsule hint (D-13) and the FIDELITY rows for the hint and the crew names

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 32-14-PLAN.md — the switch-on: ejection in every AI-on step, E-195 closed, the pod decision amended, the changelog, the companion ejection run for SC2, the acceptance runs and `test:oolite-src`
**UI hint**: yes

### Phase 33: Milestone Acceptance

**Goal**: The milestone holds end to end: determinism with every new hazard, the five player stories in the browser, abandonment and capsule behaviour against headless Oolite, and the release gate
**Depends on**: Phase 27, Phase 28, Phase 29, Phase 30, Phase 31, Phase 32
**Requirements**: QUAL-16
**First plan** (suggested): the thresholds of the headless-Oolite comparison of abandonment and capsules, committed before any run
**Success Criteria** (what must be TRUE):
  1. The world hash is equal at 30, 60 and 144 Hz in scenarios with stellar contact, sun heat, skimming, an ejection and an NPC capsule.
  2. The five browser stories pass on the browser-test bundle: die at the planet, overheat at the sun, skim to a full tank, eject and be rescued, scoop a capsule for a fee.
  3. Abandonment and capsule behaviour are compared with headless Oolite (`tools/oolite-reference` on the remote; the reference scripts hashed against the checkout first, several runs per scenario, game-clock logs) against the thresholds written first, and the result is recorded.
  4. The release gate holds on the remote: the 20-seed, collisions and traffic runs after the last NPC or world change, `verify-full`, `npm run test:oolite-src` and `e2e-cross` once each, and every divergence of the milestone has its FIDELITY.md row.
**Implied work**: the milestone close-out folded in: FIDELITY rows and excerpts, the Key Decisions rows and amendments listed under "Recorded decisions this milestone changes", the CHANGELOG entries under `Unreleased`, the NOTICE and ASSETS provenance check, the CI e2e timeout margins of the new specs, and the milestone audit.
**Acceptance reruns**: all three, once at the end.
**Gate**: `verify-full` on the remote.
**Research flag**: none; existing gates. The comparison follows Phase 26's design (scripts hashed first, several runs per scenario, thresholds first).
**Todos**: `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for the new specs); candidate at triage: `2026-11-14-measure-oolite-reference-in-docker.md` (its explosion-look capture items), closed without them (D-03)
**Plans**: 10/10 plans complete

Plans:
**Wave 1**
- [x] 33-01-PLAN.md — the thresholds of the comparison with headless Oolite, frozen and pinned before any run
- [x] 33-02-PLAN.md — the NPC capsule's cadence case and the browser story of a death at the planet
- [x] 33-03-PLAN.md — CI margins (two timeouts, six Chromium shards) and stale comments in test files

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 33-04-PLAN.md — the probe, the log reader and one scenario from Oolite's log to a verdict

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 33-06-PLAN.md — the Wegolite side of every scenario on smoke data, a full-size rehearsal, and the freeze of all instruments (runs before 33-05)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 33-05-PLAN.md — thirteen Oolite sessions on the remote and the pinned derived numbers

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 33-07-PLAN.md — the judged Wegolite run, the verdicts, the comparison report and, only if a port error is found, its fix

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 33-08-PLAN.md — the draft pull request's CI run on GitHub and the measured margins

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 33-09-PLAN.md — the close-out records: the capsule from behind, WORLD-13, the comparison, the changelog and provenance checks

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 33-10-PLAN.md — the final runs, once, at one commit

### Coverage

19 of 19 v2.5 requirements are mapped, each to exactly one phase (the phase that completes it). The traceability table is in `.planning/REQUIREMENTS.md`.

| Phase | Count | Requirements |
|-------|-------|--------------|
| 27 | 2 | FOUND-21, DATA-10 |
| 28 | 1 | WORLD-29 |
| 29 | 3 | DEATH-03, QUAL-14, WORLD-30 |
| 30 | 6 | DEATH-07, DEATH-08, CBT-13, DEATH-05, AI-16, QUAL-15 |
| 31 | 3 | DEATH-02, DEATH-09, FOUND-22 |
| 32 | 3 | AI-10, AI-17, LAW-05 |
| 33 | 1 | QUAL-16 |

Phase 30 carries the most requirements because they are one cabin step seen from six sides (sun heat, air friction, insulation, skimming, the NPC branch, the gauges); splitting it would separate Heat Shielding and skimming from the heat they share. Phase 28 has one requirement but is its own delivery boundary: render-only, parallel to Phase 27, and ordered before Phase 30 by the sun-proximity tripwire. QUAL-16 is staged (see "Staged verification") and mapped once, to Phase 33.

## Later (unscheduled)

The former plan's labels (Phases 15-23 of the v2.1 Combat & Traffic plan) are history only: v2.3 reused the numbers 15-20 and v2.4 uses 21-26 for their own phases. v2.4 takes the priority AI with traders, escorts, pirates, police and light hunters, the populator with repopulation, legal status, bounties, fines and the combat rating, and cargo scooping and jettison. v2.5 takes the stellar hazards (planet and sun contact, cabin heat, Heat Shielding, sun skimming, the close-range sun) and the escape pod with NPC capsules (Phases 27-33). The faithful station queue and NPC docking (WORLD-13) was placed in v2.5 by D18 (2026-12-05) and deferred again by S10 (2026-12-13). Still unscheduled, in no particular order, and given fresh phase numbers when their milestone starts: the alert condition (DOCK-08); the faithful station queue (WORLD-13); missiles, ECM and defensive equipment (CBT-09, CBT-10, AI-06, and the energy unit and shield boosters, CBT-13b); station defence ships and the full station AI (AI-14); scavengers, shuttles, medium and heavy hunters, assassins and trader opportunists (WORLD-08b); contraband penalties (LAW-07); dynamic player roles (LAW-09); the player's fuel injectors (CBT-21); asteroids and mining (the mining half of the former AI-12); audio and music; performance hardening with traffic and QUAL-01. The deferrals carried into v2.5 are listed under Future Requirements in `.planning/REQUIREMENTS.md`; the older forms, with IDs and the former phase mapping, stay in `.planning/milestones/v2.0-REQUIREMENTS.md` and `.planning/milestones/v2.0-ROADMAP.md`.

Pending todos (61 in `.planning/todos/pending` on 2026-12-13) can run as quick tasks or join a phase by owner decision; the ones v2.5's phases consume are named in each phase's Todos line, and each phase sorts the rest at its own triage (AGENTS.md). The docked F-key bugs (`2026-11-22-bug-docked-f-keys-unreliable.md`, `2026-11-22-bug-f6-toggles-back-to-previous-screen.md`, now in `.planning/todos/completed`) were fixed by debug session docked-f-keys and released in `v0.8.0`.

## Progress

**Execution order:** v2.5: 27 and 28 (side by side), then 29, 30, 31, 32, 33, in order.

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 8. Session Split and World Core | v2.0 | 16/16 | Complete | 2026-11-13 |
| 9. NPC Content | v2.1 | 5/5 | Complete    | 2026-11-14 |
| 10. Ship Mass | v2.1 | 4/4 | Complete    | 2026-11-14 |
| 11. Minimal Save Schema v3 | v2.1 | 4/4 | Complete    | 2026-11-14 |
| 12. Inert Ships and the World Lifecycle | v2.1 | 14/14 | Complete    | 2026-11-14 |
| 13. Views, Lasers and Shields | v2.2 | 16/16 | Complete    | 2026-11-15 |
| 14. NPC Flight and Steering Fidelity Gate | v2.2 | 19/19 | Complete    | 2026-11-16 |
| 15. Damage Ledger and Kills | v2.3 | 6/6 | Complete    | 2026-11-16 |
| 16. Wreckage, Cargo and the Entity Cap | v2.3 | 9/9 | Complete    | 2026-11-17 |
| 17. NPC Fire and Hits on the Player | v2.3 | 13/13 | Complete    | 2026-11-19 |
| 18. Stations, Buoys and Collisions | v2.3 | 22/22 | Complete    | 2026-11-20 |
| 19. Equipment Damage and Repair | v2.3 | 15/15 | Complete    | 2026-11-22 |
| 20. Player Death and Game Over | v2.3 | 13/13 | Complete    | 2026-11-24 |
| 21. Roster, State Shape and Seams | v2.4 | 19/19 | Complete    | 2026-11-26 |
| 22. Initial Population | v2.4 | 16/16 | Complete    | 2026-11-26 |
| 22.1 Per-system main stations | v2.4 | 13/13 | Complete    | 2026-11-27 |
| 22.2 Station as a collider for NPC ships (E-135) | v2.4 | 8/8 | Complete    | 2026-11-28 |
| 22.3 Scene visual fidelity | v2.4 | 16/16 | Complete    | 2026-12-01 |
| 23. Priority AI, Traders and Pirates | v2.4 | 38/38 | Complete    | 2026-12-02 |
| 23.1 Pirates, Fire and the Switch-On | v2.4 | 24/24 | Complete    | 2026-12-06 |
| 24. Loot, Scooping and Jettison | v2.4 | 18/18 | Complete    | 2026-12-08 |
| 25. Police, Legal Status, Bounty and Rating | v2.4 | 20/20 | Complete    | 2026-12-10 |
| 26. Repopulation and Milestone Acceptance | v2.4 | 18/18 | Complete    | 2026-12-12 |
| 26.1 Post-audit fixes | v2.4 | 16/16 | Complete    | 2026-12-13 |
| 27. Snapshot v6 and Content | v2.5 | 10/10 | Complete    | 2026-12-14 |
| 28. Close-Range Sun | v2.5 | 8/8 | Complete    | 2026-12-16 |
| 29. Planet and Sun Contact | v2.5 | 3/3 | Complete    | 2026-12-16 |
| 30. Cabin Heat, Heat Shielding and Sun Skimming | v2.5 | 11/11 | Complete    | 2026-12-18 |
| 31. Player Escape Pod | v2.5 | 8/8 | Complete    | 2026-12-19 |
| 32. NPC Escape Capsules and Rescue | v2.5 | 14/14 | Complete    | 2026-12-21 |
| 33. Milestone Acceptance | v2.5 | 10/10 | Complete    | 2026-12-22 |

## Backlog

### Phase 999.1: Narrow renderer interface and WebGPU migration estimate (BACKLOG)

**Goal:** Reduce the cost of a possible future move from `THREE.WebGLRenderer` (WebGL2) to `THREE.WebGPURenderer` (WebGPU with its built-in WebGL2 fallback) without migrating anything now. Two parts, both to be scheduled after Phase 8 so they do not collide with the `game-session.ts` split:

1. Type the renderer through a narrow interface (`render`, `setSize`, `info`, plus whatever the probe memory read needs) instead of `THREE.WebGLRenderer`. Current direct uses: `src/app/boot.ts`, `src/app/scene-manager.ts`, `src/app/game-session.ts`, `src/app/probe.ts` (`readMemory`), `src/render/exposure.ts`, and after the split `src/app/session/render-driver.ts`, `probe-publisher.ts`, `context.ts`.
2. Estimate the real migration scope before any decision. Custom GLSL today: `src/render/shaders/planet.glsl.ts`, `src/render/bodies/planet.ts`, `atmosphere.ts` and `nebulae.ts` (`ShaderMaterial` / `onBeforeCompile`). `WebGPURenderer` does not accept GLSL, so each needs a TSL (or WGSL) port. The Playwright probes and WebGL memory counters would also need a backend-neutral path. Optional spike: a throwaway branch with `WebGPURenderer` for one effect only.

**Requirements:** TBD
**Plans:** 0 plans

Constraints and notes:
- The stack decision (Three.js, WebGL2) stays in force; adopting `WebGPURenderer` needs an explicit Key Decisions row in `.planning/PROJECT.md` first.
- Three.js is at 0.187.0. `WebGLRenderer` is WebGL2 only; only `WebGPURenderer` selects a backend (WebGPU, else WebGL2, or `forceWebGL: true`).

Plans:
- [ ] TBD (promote with /gsd-review-backlog when ready)
