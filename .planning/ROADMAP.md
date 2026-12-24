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
- ✅ **v2.5 Sun, Planet and Pod** — Phases 27-33 (shipped 2026-12-22; released as `v0.11.0`)
  - Full phase details: [.planning/milestones/v2.5-ROADMAP.md](milestones/v2.5-ROADMAP.md)
  - Requirements: [.planning/milestones/v2.5-REQUIREMENTS.md](milestones/v2.5-REQUIREMENTS.md)
  - Audit: [.planning/milestones/v2.5-MILESTONE-AUDIT.md](milestones/v2.5-MILESTONE-AUDIT.md) (tech_debt: 19/19 requirements, 21/21 connections, 7/7 flows, no blockers)
  - Open at archive: the companion ejection run exits 1 on one floor (confirmed by the owner); three missing tests and a thin test timeout; a capsule from straight behind the station is lost (kept until WORLD-13); capsules land faster than in Oolite; all todos
- 🚧 **v2.6 Missiles and ECM** — Phases 34-42 (in progress; roadmap created 2026-12-23)
  - Requirements: [.planning/REQUIREMENTS.md](REQUIREMENTS.md) (22 requirements: FOUND-23, DATA-19, AI-06, CBT-22, CBT-09, CBT-23, CBT-24, CBT-25, LAW-10, CBT-10, CBT-26, AI-18, CBT-21, CBT-27, CBT-28, CBT-29, WORLD-31, QUAL-17, QUAL-18, QUAL-19, QUAL-20, QUAL-21; owner scope decisions S1-S7 of 2026-12-23)
  - Research: [.planning/research/SUMMARY.md](research/SUMMARY.md) (with `STACK.md`, `FEATURES.md`, `ARCHITECTURE.md` and `PITFALLS.md` beside it; its phase numbers 34 to 42 are the numbers used here)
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

<details>
<summary>✅ v2.5 Sun, Planet and Pod (Phases 27-33) — SHIPPED 2026-12-22</summary>

- [x] Phase 27: Snapshot v6 and Content (10/10 plans) — completed 2026-12-14
- [x] Phase 28: Close-Range Sun (8/8 plans) — completed 2026-12-16
- [x] Phase 29: Planet and Sun Contact (3/3 plans) — completed 2026-12-16
- [x] Phase 30: Cabin Heat, Heat Shielding and Sun Skimming (11/11 plans) — completed 2026-12-18
- [x] Phase 31: Player Escape Pod (8/8 plans) — completed 2026-12-19
- [x] Phase 32: NPC Escape Capsules and Rescue (14/14 plans) — completed 2026-12-21
- [x] Phase 33: Milestone Acceptance (10/10 plans) — completed 2026-12-22

Total: 64 of 64 plans complete. Requirements 19/19. Phase directories now live in `.planning/milestones/v2.5-phases/`.

</details>

### 🚧 v2.6 Missiles and ECM (In Progress)

**Milestone goal:** Fights gain Oolite's second weapon: the player and NPC ships lock, launch and home missiles, defeat them with E.C.M., and the player can run on fuel injectors.

**Scope rule:** the necessary technical minimum, by the owner's standing rule ("less, but better"), inside the owner's scope decisions S1-S7 of 2026-12-23 (REQUIREMENTS.md, "Scope decisions"). Nine phases, the research's cut kept. That is above the 4-6 standard-granularity guide, and each boundary has a reason: the one snapshot and save bump (34); the missile itself, which everything else needs (35); the player's missiles, playable while no NPC fires back (36); the counter before the threat (37); the NPC side behind one switch (38); the injectors, which depend only on Phase 34 and can fill a wait in the missile chain (39); the targeting equipment, which extends the state of Phase 36 (40); the render-only plumes (41); and the acceptance (42). The Quirium Cascade Mine, the energy unit and shield boosters, the Integrated Targeting System, the station queue (WORLD-13) and the rest of Future Requirements stay out.

**Phase numbering:** continues from v2.5 (Phases 27-33); there is no reset. Decimal phases (for example 38.1) are urgent insertions.

- [x] **Phase 34: Snapshot v7, Save v8 and Content** - Every new hashed field arrives in one world snapshot bump (v6 to v7) and the typed pylons in one save bump (v7 to v8), the missile models and the exhaust texture are vendored and compiled, and the v2.5 test gaps are closed; nothing plays differently, and every golden, pin and frozen run stays unchanged (completed 2026-12-24)
- [ ] **Phase 35: Missile Flight and Blast** - A missile launched by a test homes, detonates and ends as in Oolite, its shaped blast hurts everything in reach through the one damage ledger and kill path, and it is drawn within the draw-call budget; ordinary play does not launch one yet
- [ ] **Phase 36: Player Missiles** - The player arms, locks, selects, makes safe and fires missiles with Oolite's keys, sees the real rack on the HUD, earns the kill and answers for the blast; "Target lost." and the laser temperature bar follow Oolite
- [ ] **Phase 37: E.C.M. and Hardened Missiles** - The player buys an E.C.M. System and fires it with E in Oolite's four pulses, and buys ECM Hardened Missiles, carries a mixed rack and gets each missile's own price back
- [ ] **Phase 38: NPC Missiles and E.C.M.** - NPC ships spawn with Oolite's loads and launch when hurt, NPC ships and stations answer missiles with E.C.M. or flight, the player is warned; the companion run's floor is fixed first and the switch-on is the last plan
- [ ] **Phase 39: Player Fuel Injectors** - The player buys Witchdrive Fuel Injectors and holds I to fly at Oolite's injector speed, burning fuel at its rate, also under mass lock
- [ ] **Phase 40: Targeting Equipment** - Multi-Targeting, Scanner Targeting and Target System Memory go on sale and work as in Oolite; the free frame around a locked target goes away in the same change
- [ ] **Phase 41: Exhaust Plumes** - The player's ship, NPC ships and missiles show Oolite's exhaust plumes, with the injector look, within the draw-call and frame-time budgets; render-only
- [ ] **Phase 42: Milestone Acceptance** - Determinism holds with missiles, E.C.M. and injectors, the browser stories pass, missiles are compared with headless Oolite, and the acceptance runs and `verify-full` hold on the remote

**Owner decisions in force** (taken 2026-12-23, REQUIREMENTS.md "Scope decisions"; recorded in PROJECT.md Key Decisions, and in FIDELITY.md where Wegolite diverges from Oolite, by the phase named):

| # | Decision | Consumed in |
|---|----------|-------------|
| S1 | Missiles and ECM with the player's fuel injectors; the energy unit, the shield boosters and the station queue later | every phase |
| S2 | The Quirium Cascade Mine is deferred | none (Future) |
| S3 | Multi-Targeting, Scanner Targeting and Target Memory are all taken in | Phase 40 |
| S4 | Four todos folded in: exhaust plumes, "Target lost.", the LT bar colours, the companion run's floor | Phases 41, 36, 36, 38 |
| S5 | The frame around a locked target comes only with the Scanner Targeting Enhancement; the free frame goes away in the change that puts the item on sale (revises D-03 of Phase 13) | Phase 40 |
| S6 | The Integrated Targeting System is deferred with a todo | none (Future) |
| S7 | The requirements list is approved | every phase |

**Staged verification:** each requirement is mapped once, to the phase that completes it, and is not checked off earlier.

- QUAL-21: a standing gate from Phase 34 on (the by-hand reruns, see each phase's "Acceptance reruns" line); the comparison with headless Oolite, the browser stories and the final runs complete it in Phase 42.
- FOUND-23 completes in Phase 34. Later phases only give its pristine fields their first other values; a field found missing later is an amendment the owner approves, never a quiet second bump.
- CBT-24: the typed pylons, the save and the refund per missile land in Phase 34; the sale completes it in Phase 37.
- LAW-10: the blast's credit and offence consumers land in Phase 35; it completes in Phase 36, when the player fires.
- CBT-25: the warning and the red alert are built in Phase 36 and proven with a test-launched missile; it completes in Phase 38, when NPC ships launch in ordinary play. The same holds for the Shift+T half of CBT-09, which completes in Phase 36 on a test-launched missile.
- AI-18: from Phase 35 on a targeted NPC already flees a missile and calls for help, because those responses were ported in v2.4 and only lacked an event; E.C.M., the stations and the supplies term complete it in Phase 38.

**Changes from the research suggestion** (`.planning/research/SUMMARY.md`, "Implications for Roadmap", Phases 34-42):

- The nine phases, their numbers and their order are kept.
- The missile's own response to an E.C.M. pulse (standard and hardened) moves from Phase 37 to Phase 35, driven there by a posted event. Reason: it belongs to the missile's AI, and CBT-22 (which ends of a missile make a blast) can then be shown whole in its own phase. Phase 37 adds the pulses.
- The refund per missile moves from Phase 36 to Phase 34. Reason: Phase 34 replaces the missile count, so it has to rewrite that sum anyway; the effect shows when hardened missiles go on sale in Phase 37.
- Phase 37 comes after Phase 36 and does not swap with it. Reason: it puts the hardened missile on sale, and the project sells no item without an effect.

**Recorded decisions this milestone changes**, each amended in the phase named, in the same commit as the rule it changes:

- Phase 34: the world snapshot moves from v6 to v7 and the save from format 7 to 8; the missiles tripwire (`tests/guards/npc-missiles-tripwire.test.ts`) is amended where the new fields trip it: (b) and (f), and (a) if the snapshot or hash code reads the load by that name. The lower bound of the player's fuel accumulator (`src/sim/world/limits.ts`) is revisited for the injectors.
- Phase 35: the missiles tripwire stays unchanged. The missile's own calls are named `detonate` and `selfDestruct`, and a launch request carries the type of the missile and reads no rack, so none of its cases matches; the v2.6 seams guard (`tests/guards/v26-seams-tripwire.test.ts`) is narrowed rule by rule, by name. `canCollide` gains Oolite's 0.25 s fuse.
- Phase 36: the HUD's fixed "three loaded" rack is removed; the two cases of `tests/sim/combat/ident.test.ts` that name the "Target lost." todo change with the measurement.
- Phase 38: the tripwire and `D29_MISSILE_TERM` are retired; FIDELITY E-194 and E-341 are rewritten, and E-373 keeps only its cascade part.
- Phase 40: the PROJECT.md row "The ident frame is a recorded non-element drawing" (D-03 of Phase 13) is revised by S5.

### Execution Order and Parallel Tracks

The phases run in order, one at a time. Phase 39 depends only on Phase 34 and is the filler if the missile chain waits for a measurement or an owner answer. It shares `src/sim/combat/step.ts` with Phase 35, and that file, `src/sim/combat/state.ts`, `src/sim/player/outfitting.ts` and `src/input/actions.ts` with Phases 36 and 37, so it can go between two of those phases but not beside one.

| Phase | Depends on | Can run beside | Must land before |
|-------|------------|----------------|------------------|
| 34. Snapshot v7, Save v8 and Content | nothing in this milestone | none | every other phase (fields, pylons, models) |
| 35. Missile Flight and Blast | 34 | none | 36, 37, 38, 41 |
| 36. Player Missiles | 35 | none | 37 (an item is sold only with an effect), 38 (the warning), 40 (the pylon and lock state) |
| 37. E.C.M. and Hardened Missiles | 35, 36 | none | 38 (never after it: the counter before the threat) |
| 38. NPC Missiles and E.C.M. | 35, 36, 37 | 39 | 42 |
| 39. Player Fuel Injectors | 34 | 38 | 41 (the injector look of the plume), 42 |
| 40. Targeting Equipment | 36 | none | 42 |
| 41. Exhaust Plumes | 35, 39 | none | 42 |
| 42. Milestone Acceptance | 34 to 41 | none | the milestone close |

Ordering rules:

- **One bump each.** The world snapshot and the save format change in Phase 34 only, and no golden, flight pin or twin hash moves there. Entity ids, locks, target memory and missiles in flight are never saved: saves are docked only.
- **The tripwire.** `npc-missiles-tripwire` is amended where its cases trip and retired only in Phase 38. `D29_MISSILE_TERM` stays until the same change gives NPC ships their loads; ported earlier, every hull with a missile capacity would count as out of supplies and turn for home. The words "missile" and "ECM" stay in the names, because the guard reads tokens.
- **The counter before the threat.** E.C.M. (Phase 37) never lands after NPC launches (Phase 38).
- **The companion ejection run.** It exits 1 today on one known floor. Until Phase 38 a rerun may miss that floor and nothing else. Its new floor (QUAL-19) is designed and committed alone, before any run and before NPC missiles are switched on. The switch-on is the last plan of Phase 38.
- **No empty green.** The frozen AI twin (`tests/helpers/ai-world.ts`) passes a fixed list of inputs, so the missile facts of the NPC side reach the frozen runs through `AiStepContent` (`src/app/session/step-options.ts`), never through a new input field. The runs that fly the priority AI get a floor on missiles launched, committed before the first run with missiles. The 20-seed run and its collisions variant fly scripted pilots without missiles and must not move in any phase.
- **One owner request.** Every edit to a frozen test file that this milestone foresees goes to the owner in one batched request in Phase 34 (the trailer `Detector-change-approved-by-owner`): the missile death class with its evidence rule, the floors, and the companion run's rules with their pin. A rule is never changed on the result that failed.
- **Draw calls.** Re-measured on the remote with missiles in Phase 35 and with plumes in Phase 41, against the budget of 80 (`tests/e2e/helpers/budgets.ts`). Variant instancing is built only if the count goes over.
- **One path each.** The player and NPC ships share one launch path and one blast producer; every end of a missile goes through `killShip` and all blast damage through the one ledger. Launch rolls and E.C.M. draws take new append-only purposes, never the `combat` stream of a ship.
- **No sale without an effect.** An item reaches F3 in the phase that makes it work, works only while fitted and undamaged, and works again after repair. `damaged-equipment-in-use` does not watch the five new items today; each phase that sells one extends it.
- **The acceptance runs** are rerun by hand on the remote test machine as AGENTS.md says, and the results go into the plan's SUMMARY. Re-pins need a measured cause (Node equal to the browser) and go to model consensus unless the owner extends the v2.5 standing approval.
- **Headless Oolite** (`tools/oolite-reference`, on the remote) measures what the sources leave open. The probes are batched and recorded before the port; the hashes of the reference scripts and `shipdata.plist` are checked first; the thresholds of a comparison are written before it runs.
- **Fidelity.** Oolite's behaviour, data and text are the default, and every divergence gets a FIDELITY.md row with reviewer agreement. NPC missiles are not softened by hand: if they differ from Oolite, the port is fixed.
- **Gates** are AGENTS.md's: `test`, `lint` and `typecheck` for pure `src/sim/` plans, `verify` for browser-facing code, `verify-full` on the remote at every phase gate (automatic, no owner checkpoint), and `npm run test:oolite-src` at every phase close. A draft pull request is open from Phase 34 on, so CI runs on the milestone's code throughout.

## Phase Details

### Phase 34: Snapshot v7, Save v8 and Content

**Goal**: Every new hashed field, the typed missile rack and every content record the milestone needs exist once, so no later phase reopens the data shape, while nothing plays differently: a world that uses none of the new fields hashes exactly as before
**Depends on**: Nothing
**Builds on**: Phase 27's single-bump pattern (snapshot v6, pristine-omit hashing), the save format of Phase 26.1 and the content pipeline (all shipped)
**Requirements**: FOUND-23, DATA-19, QUAL-20
**First plan** (suggested): close the test gaps (QUAL-20), raising the `ai-cadence` timeout first as the todo asks, and pin every golden, flight pin, twin hash and the results of the frozen runs at the starting commit; the owner request for the frozen test files goes out with it
**Success Criteria** (what must be TRUE):
  1. The world snapshot is version 7 and carries every new field of the milestone (an NPC's ordered typed missile load, next launch tick, E.C.M. fitting and due tick; a missile's owner, target and flight state; the world's E.C.M. blasts and the station's due tick; the player's missile, lock, target-memory, E.C.M. and injector state) in its sanitizer, limits and hash, the entity and world fields also in its codec, each omitted from the hash while pristine.
  2. Every golden, flight pin and twin hash is unchanged, and the 20-seed (21 of 21), collisions and traffic runs, rerun on the remote after the bump, give the same results as before the phase; in ordinary play no NPC holds a missile and the F3 list is the same.
  3. The save is format 8 with at most four typed pylons: a mixed rack saves and loads unchanged, a save of version 7 is refused with a clear notice, a forged rack (five pylons, an unknown type) is refused, and removing missiles pays back the sum of their own prices.
  4. Both missile models, their textures and the exhaust texture come from the local Oolite checkout with `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows; both missiles are compiled with the authored warhead (180, 32.5 m, 0.1; not the script's fallback), and `has_ecm`, the launch position and `exhaust` for every NPC record that authors them, behind the strict schema and the drift gate; a cold start stays under the 9,437,184-byte first-load ceiling.
  5. Each of the three test gaps of the v2.5 audit has a test that fails when its behaviour breaks: an eject with a rescued crew aboard, the way from a real abandonment to the pay, and the destination of a relaunched capsule.

**Scope note**: no producer and no consumer of the new fields in ordinary play. A seams guard names the phase that owes each unused field (the v2.5 precedent, `tests/guards/v25-seams-tripwire.test.ts`). Prepared here for Phase 35: the table of every site that compares an entity's `kind`, with a verdict and its Oolite line, and the table of the blast's consumers. New random purposes are reserved append-only. The exhaust texture and the missile models load lazily.
**Acceptance reruns**: the 20-seed, collisions and traffic runs, each required unchanged; the companion ejection run is expected to miss its one known floor and nothing else.
**Gate**: sim plans `test`, `lint`, `typecheck`; content plans also `assets:check`; the save, the outfitting and the first-load plans `verify`; `verify-full` on the remote at the phase gate (a persistence change); `npm run test:oolite-src` at the close.
**Research flag**: none; standard patterns (Phases 21 and 27 precedent), skip research-phase.
**Pitfalls to address** (research PITFALLS.md): 1 (the route of the facts, the death class, the one owner request), 2 and 3 (the two tables), 5 (every field in all six places), 9 (typed loads, not a count), 10 (each tripwire condition gets an owning plan), 11 (one save bump, forged saves), 13 (the accumulator bound)
**Decisions to settle**: whether the populator oracle (66 fixtures) is re-recorded with the missile awards or their inner draws take a purpose of their own; whether missiles count toward the repopulation limit of 152 entities; whether the owner extends the v2.5 standing re-pin approval to v2.6
**Todos**: `2026-12-22-v2.5-test-gaps.md` (QUAL-20); standing in every phase: `2026-11-16-phase-14-review-followups.md` (by-hand acceptance reruns), `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for new specs)
**Plans:** 14/14 plans complete

Plans:
**Wave 1**
- [x] 34-01-PLAN.md — baseline: checksums, hash literals and the three acceptance runs at the starting commit
- [x] 34-02-PLAN.md — the three test gaps of the v2.5 audit, the `ai-cadence` timeout first (QUAL-20)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 34-03-PLAN.md — tracer: snapshot 7 end to end with the NPC's typed missile load, launch tick and E.C.M. fitting; the milestone's decisions recorded

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 34-04-PLAN.md — the world's E.C.M. blasts and the station's due tick
- [x] 34-05-PLAN.md — the player's missile, lock, target-memory, E.C.M. and injector state

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 34-06-PLAN.md — the AI's missile timers, reserved names, the v2.6 seams guard and the two tables for Phase 35

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 34-07-PLAN.md — acceptance round 1 after the snapshot bump

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 34-08-PLAN.md — the typed missile rack in memory, with the refund per type
- [x] 34-10-PLAN.md — vendor the two missile models, their textures and the exhaust texture

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 34-09-PLAN.md — save format 8, with a format-7 save refused cleanly
- [x] 34-11-PLAN.md — compile the missile catalogue, its hulls, models and textures behind a lazy loader

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 34-12-PLAN.md — compile `has_ecm`, the missile launch position and `exhaust` for the NPC records; point the FIDELITY cells of the phase's files at their code again

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 34-13-PLAN.md — the cold start requests no missile asset, measured in the browser

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 34-14-PLAN.md — acceptance round 2, the companion run, the phase gate and, with the owner's yes, the draft pull request

### Phase 35: Missile Flight and Blast

**Goal**: A launched missile flies, homes, detonates and hurts as in Oolite, through the one damage ledger and the one kill path, for any launcher; only tests launch one, so ordinary play stays as it is
**Depends on**: Phase 34
**Requirements**: AI-06, CBT-22
**First plan** (suggested): one batch of headless-Oolite probes for this and the next phases (flight and tracking, detonation order, contact duds, wreckage, E.C.M. pulse tick, lock loss, launch rate and volley), recorded before any port; then one measured slice from launch to blast, from which the phase is sized
**Success Criteria** (what must be TRUE):
  1. A missile launched by a test, for the player or for an NPC, homes on its target as recorded in headless Oolite, within a tolerance fixed first, and ends in each of Oolite's ways: a blast when the gap between the hulls falls below 25 m or the target disappears while the missile homes, and no blast when the target is beyond 32,000 m or lost before homing starts, its 30,000 m are spent, it is shot down, it touches a hull before its trigger or it meets the planet or the sun.
  2. A detonation hurts every ship in reach by Oolite's shaped formula, the launcher, the main station, pods, capsules and other missiles included; a standard missile hit by an E.C.M. event ends without a blast and a hardened one responds by Oolite's chance; in a salvo, a missile destroyed by an earlier blast of the same tick does not detonate.
  3. The struck shield and the cause of death come from the missile, while the kill, the bounty, the offence and the AI's anger go to the launcher; when the launcher is already gone no launcher is credited or marked, because the missile itself then counts as the attacker, as in Oolite; each consumer has its own test, and each included `kind` gate (laser, ident, collision, drift, ledger, kill, contacts) has a test that steps a full world.
  4. The world hash is equal at 30, 60 and 144 Hz and after a snapshot and restore with a missile in flight, and the 20-seed, collisions and traffic runs are unmoved.
  5. The missile's hull, its scanner blip in Oolite's missile colour and its explosion are visible in the browser, and the full anarchy with missiles in flight, measured on the remote, stays within 80 draw calls.

**Scope note**: kind `"missile"` with `CLASS_MISSILE`, never a `"ship"`; a `missile` tree in the priority engine plus `missileTrackPrimaryTarget`; launches drain at one point in `stepWorld`; a full entity store refuses the launch and keeps the missile; a missile whose AI faults is removed on the next tick. Test launches sit behind `?test=1`, and the production-bundle smoke shows that they are not reachable there.
**Acceptance reruns**: the 20-seed, collisions and traffic runs, each expected unmoved; the companion ejection run, expected to miss its one known floor and nothing else.
**Gate**: sim plans `test`, `lint`, `typecheck`; the hull, blip and explosion plans `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close. Render tasks load the three.js skill named by `render-skills-pointer`.
**Research flag**: Deep; needs phase research: the order of a detonation against lasers and movement, whether a missile leaves wreckage (`n_alloys`), the tracking oracle, a launcher inside its own blast, the share of contact duds.
**Pitfalls to address**: 2 (two identities of a blast), 3 (kind gates), 4 (the authored warhead, bystanders, the station), 5 (frame step and hidden state), 6 (salvo order), 7 (fuse, contact before trigger), 10 (tripwire case (e)), 12 (missiles that outlive their world)
**Decisions to settle**: the blast position (the pose when the range event was posted, or one tick later with a FIDELITY row), after the measurement; whether the player's own blast makes the player an offender in every case Oolite's source suggests, measured before it is ported
**Todos**: `2026-11-26-npc-variant-family-instancing.md` (its trigger, new render keys, fires: re-measure only, build only over budget, and reword the trigger), `2026-12-22-new-ship-destination-default.md` (check that the missile sets its own destination)
**Plans:** 16/23 plans executed

Plans:
**Wave 1**
- [x] 35-01-PLAN.md — the starting state on record, headless-Oolite probes (dock, jump, far, planet, sun; volley, lock, friendly fire) and the number fixtures with their tolerances
- [x] 35-02-PLAN.md — tracer: a requested missile leaves through the one launch point, at Oolite's place for every hull
- [x] 35-03-PLAN.md — the owner's "Fireball" in both looks, as one instanced sprite mesh of its own

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 35-04-PLAN.md — the homing, judged by the recorded flights, and the view's facts for the missile's AI
- [x] 35-05-PLAN.md — the shaped blast, two identities and the salvo rule in the damage ledger
- [x] 35-06-PLAN.md — the missile's facts and hulls loaded with the traffic, and its model
- [x] 35-17-PLAN.md — the launch point's refusals, order, events and queue rules
- [x] 35-18-PLAN.md — the missile among the contacts, and its scanner blip

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 35-19-PLAN.md — the cause of death by a missile: the two lines of the game-over screen and the probe (D-09)
- [x] 35-20-PLAN.md — a missile can be shot down: the laser's gate, the kill path, its event, wreckage and push

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 35-07-PLAN.md — a missile's own ends: the order of the tick, the queue, the pose before the move, blast records, one event each; an early 20-seed run
- [x] 35-08-PLAN.md — the test launch behind a build-time define, its guards and the production smoke

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 35-09-PLAN.md — Oolite's missile AI as a tree, and the first flights from launch to blast
- [x] 35-10-PLAN.md — every consumer of a blast reads the right identity; the player's own blast (D-04) and an NPC's (D-05)
- [x] 35-11-PLAN.md — the event router draws both looks and loads their textures at the first launch
- [x] 35-22-PLAN.md — staged bursts and counts of missiles, hulls and bursts on the test hook; the burst's shader in a first real browser

**Wave 6** *(blocked on Wave 5 completion)*
- [ ] 35-12-PLAN.md — the answer to an E.C.M. pulse, and every end the missile decides, in a full world
- [ ] 35-13-PLAN.md — the fuse, and the gates for hulls, ident, heat, docking and jumps, in a full world

**Wave 7** *(blocked on Wave 6 completion)*
- [ ] 35-14-PLAN.md — equal hashes at 30, 60 and 144 Hz and after a restore at every tick; restored ids; the world's boundaries
- [ ] 35-15-PLAN.md — hull, blip and explosion in the browser, the anarchy with missiles, FIDELITY
- [ ] 35-21-PLAN.md — the ends decided from outside, with every gate open; the seven named gates; the collisions run

**Wave 8** *(blocked on Wave 7 completion)*
- [ ] 35-23-PLAN.md — the frame time of four detonations and of the first burst on the GPU

**Wave 9** *(blocked on Wave 8 completion)*
- [ ] 35-16-PLAN.md — the acceptance reruns, the phase gate and CI on the milestone's draft branch

### Phase 36: Player Missiles

**Goal**: The missiles the player already buys become a weapon: arm, lock, select, fire and make safe with Oolite's keys, read the rack on the HUD, earn the kill and answer for the blast
**Depends on**: Phase 35
**Requirements**: CBT-09, CBT-23, LAW-10, QUAL-17, QUAL-18
**Success Criteria** (what must be TRUE):
  1. In flight the player arms with T, locks the ship under the crosshairs, selects the next missile with Y, makes safe with U and fires one missile per press of M, with Oolite's messages; every launch Oolite refuses (no lock, an empty rack, a target out of range) does nothing and keeps the missile; Shift+T locks the nearest missile aimed at the player (proven with a test-launched one).
  2. The HUD shows the rack the player really has, in place of the fixed picture: a slot per pylon, a standard or a hardened icon, and Oolite's colours for safe, armed, locked and empty; a fired missile leaves the rack at once and is gone in the next save. While ident is on, Oolite's coloured box with the target's name stands in place of the rack (`HeadUpDisplay.m:2459-2483`).
  3. A pirate destroyed by the player's missile pays its bounty and counts for the rating; a blast that hits a clean ship, police or the main station makes the player an offender by Oolite's rules; a missile the player shoots down counts as Oolite counts it.
  4. "Target lost." appears for ident and missile locks only in the cases measured in headless Oolite, and no lock survives a jump, a docking, an ejection, a death or a new game.
  5. The laser temperature bar is green up to 0.25, yellow above it and red above 0.80, as in Oolite.

**Scope note**: one primary target shared by ident and missiles, no second lock. The profile owns the pylons and loses one only on the launch event. "Incoming missile." and the red alert are built here and proven with a test-launched missile (CBT-25 completes in Phase 38). NPC ships already flee the player's missile, but do not answer with E.C.M. before Phase 38. Oolite's leftover flag after M without a lock is not ported, and weapons count as always online (REQUIREMENTS.md, Out of Scope), each with a FIDELITY row.
**Acceptance reruns**: the collisions run (`src/sim/combat/**`), expected unmoved; the 20-seed and traffic runs as well if a plan changes `src/sim/world/**` or `src/sim/npc/**`.
**Gate**: `verify` for the keys, the HUD and the messages; `verify-full` on the remote at the phase gate (an input and render change); `npm run test:oolite-src` at the close.
**Research flag**: light; the lock-loss cases come from the probe batch of Phase 35.
**Pitfalls to address**: 11 (the count's readers), 12 (stale locks: one `clearTargeting` at every world boundary, with a property test), 14 (upstream quirks), the UX table (fixed rack, key clashes, held keys)
**Decisions to settle**: silent refusals first, clearer texts only as a separate proposal to the owner. Settled 2026-12-23: the ident box is drawn (CBT-23), because after Phase 40 it is the only standing sign of a lock for a player without the Scanner Targeting Enhancement
**Todos**: `2026-12-07-target-lost-on-destroyed-or-vanished-lock.md` (QUAL-17), `2026-12-17-lt-bar-colours.md` (QUAL-18)
**Plans**: TBD
**UI hint**: yes

### Phase 37: E.C.M. and Hardened Missiles

**Goal**: Missiles get their counter, and the counter gets its answer: the player buys an E.C.M. System that destroys missiles in Oolite's four pulses, and hardened missiles that mostly survive it
**Depends on**: Phase 35, Phase 36
**Requirements**: CBT-10, CBT-24
**Success Criteria** (what must be TRUE):
  1. The player can buy an E.C.M. System at F3 at Oolite's price (600 Cr) and tech level; E fires it with "ECM system activated.", it drains 20 energy a second for 2.5 s, stops with Oolite's message when the energy runs out, and never kills the player.
  2. The four pulses come 0.5 s apart from the point where it was fired, out to a quarter, a half, three quarters and all of 25,600 m; each standard missile a pulse reaches is destroyed without a blast, the player's own included; the pulses stop when the ship that fired dies.
  3. Hardened missiles are affected by Oolite's chance per pulse, so over many seeded missiles about 65.6 % survive all four.
  4. The player can buy ECM Hardened Missiles at F3 at Oolite's price (350 Cr) and tech level while a pylon is free, carry them beside standard ones through a save and a load, and get each missile's own price back on removal, with no money to gain from buying and removing.
  5. Without an E.C.M. System, or with a damaged one, E does nothing; after a repair it works again; and the world hash is equal at 30, 60 and 144 Hz with a burst running.

**Scope note**: the drain stays outside the damage ledger, so it can neither reach the death path nor raise an offence. The hold of an NPC's next launch after a pulse (`noticeECM`) lands with NPC launches in Phase 38. The shop, damage and repair rules of the item follow the one item table of the milestone.
**Acceptance reruns**: the 20-seed, collisions and traffic runs, expected unmoved (the pulse step sits in the world step).
**Gate**: sim plans `test`, `lint`, `typecheck`; the key, the F3 sale and the HUD `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close.
**Research flag**: light; the pulse tick comes from the probe batch of Phase 35.
**Pitfalls to address**: 8 (E.C.M. simplified to "E destroys all enemy missiles"), 10 (tripwire case (e)), 11 (damaged items, the refund)
**Decisions to settle**: on a pulse, the scanner blur only (recommended, with a FIDELITY row) or also Oolite's bad-signal screen effect
**Todos**: none of its own; it carries a part of `2026-11-25-missiles-and-ecm.md`
**Plans**: TBD
**UI hint**: yes

### Phase 38: NPC Missiles and E.C.M.

**Goal**: In ordinary play NPC ships carry, launch and answer missiles by Oolite's rules, and the player is warned; the runs that judge the traffic see missiles and can fail on them
**Depends on**: Phase 35, Phase 36, Phase 37
**Requirements**: CBT-26, AI-18, CBT-25, QUAL-19
**First plan**: the companion ejection run's new docked floor (QUAL-19), committed alone and before any run
**Last plan**: the switch-on of NPC missiles in ordinary play, with the before-and-after table
**Success Criteria** (what must be TRUE):
  1. The companion ejection run judges docking by a floor that does not rest on one capsule, with its worlds, rate and floor fixed before any run and its files pinned, and it exits 0 before and after the switch-on.
  2. In ordinary play NPC ships spawn with Oolite's missile loads, hardened ones among them, and launch at the player and at each other by Oolite's rule: never at full energy, with one missile left only below half energy.
  3. The player sees "Incoming missile." once for each missile launched at them, and the alert condition is red while such a missile lives.
  4. An NPC ship answers an incoming missile with E.C.M. after Oolite's reaction delay when it is fitted, and otherwise flees and calls for help; a station goes to alert and uses its E.C.M.; the missiles tripwire and `D29_MISSILE_TERM` are gone in the same change that gives NPC ships their loads, and a hull with an empty rack counts as low on supplies as in Oolite.
  5. After the switch-on the traffic run launches at least the number of missiles fixed before it, with no faulted AI and no unattributed death; the 20-seed run is unmoved; the world hash is equal at 30, 60 and 144 Hz; and a table compares deaths by class and role, police losses, lost capsules, station offences and skipped arrivals with and without NPC missiles.

**Scope note**: loads, launch decision, E.C.M. timers, station handlers and the supplies term sit behind one switch until the last plan. The launch roll is one draw per physics tick from a purpose of its own; reaction delays are stored ticks. Size the phase from the measured slice of Phase 35 and one NPC E.C.M. answer; if it has to be split, the cut is before the switch-on, never between launches and E.C.M.
**Acceptance reruns**: the 20-seed, collisions, traffic and companion ejection runs, after the last code change and after the switch-on; the missile death class and the floors are committed before the first of them.
**Gate**: sim plans `test`, `lint`, `typecheck`; the switch-on `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close.
**Research flag**: Deep; needs phase research: the launch rate against the reference, the interval of a volley at an accuracy below 0, the draws of loads and E.C.M. per role, the effect on the soaks.
**Pitfalls to address**: 1 (runs without missiles, or red for an unplanned reason), 4 (lethality from a port error), 5 (timers, launch roll), 8 (NPC and station E.C.M.), 9 (typed loads, the population stream), 10 (the tripwire), 12 (tows and capsules)
**Decisions to settle**: raised with the owner only if measured: NPC missiles far deadlier than in Oolite with no port error found
**Todos**: `2026-12-22-companion-run-docked-floor.md` (QUAL-19), `2026-11-25-missiles-and-ecm.md` (closed here); before the repopulation soak is rerun: `2026-12-16-repop-soak-contact-class.md`
**Plans**: TBD

### Phase 39: Player Fuel Injectors

**Goal**: The player can run or chase on fuel injectors as in Oolite, at the price of witchdrive fuel
**Depends on**: Phase 34
**Requirements**: CBT-21
**Success Criteria** (what must be TRUE):
  1. The player can buy Witchdrive Fuel Injectors at F3 at Oolite's price (600 Cr) and tech level; while I is held the ship accelerates to seven times its top speed (2,450 m/s for the Cobra Mk III) with "Fuel injection engaged.", also under mass lock, and on release it slows down at Oolite's rate.
  2. Injectors burn 0.25 fuel units a second, so a full tank lasts 280 s; at an empty tank they stop with "Witchdrive fuel exhausted."; the fuel left is the same in live play and in the Node replay, the next hyperspace check counts it, and an empty tank causes no repaired value.
  3. With the torus drive on, without injectors or with damaged ones, I does nothing; after a repair it works again; docking, a pause and a loss of focus release the key.
  4. The world hash is equal at 30, 60 and 144 Hz with injectors burning, and the flight pins of a ship that does not inject are unchanged.

**Scope note**: the NPC constants are reused, not the NPC code path. Injecting while skimming fills and burns the same tank. The slow-down ramp uses Oolite's factor 32, not the torus factor of the last run. The three readers of "faster than top speed" that mean the torus drive today are checked one by one.
**Acceptance reruns**: the collisions run (`src/sim/combat/**`), expected unmoved.
**Gate**: sim plans `test`, `lint`, `typecheck`; the key, the F3 sale and the speed bar `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close.
**Research flag**: light; the ramp and the readers of "above top speed".
**Pitfalls to address**: 11 (damaged item, no sale without effect), 13 (the fuel bound and the shared accumulator), the UX table (the key held through a pause)
**Decisions to settle**: none known; `2026-11-20-divergence-e138-player-drift-edges.md` must not be changed silently (triage, 2026-12-23)
**Todos**: none
**Plans**: TBD
**UI hint**: yes

### Phase 40: Targeting Equipment

**Goal**: Oolite's three targeting items are worth buying: a target per missile, the frame with its facts around the locked ship, and a memory of earlier targets
**Depends on**: Phase 36
**Requirements**: CBT-27, CBT-28, CBT-29
**Success Criteria** (what must be TRUE):
  1. With the Multi-Targeting System (325 Cr) each missile on the rack keeps its own target and Y brings that target back; without it, selecting another missile drops the old one's target.
  2. With the Scanner Targeting Enhancement (450 Cr) the locked target has Oolite's frame with its name, distance and legal status, a direction cue when it is out of view, and red when the crosshairs are on it; without the item there is no frame at all, and the same change removes the free frame and puts the item on sale.
  3. With the Target System Memory Expansion (1,250 Cr) + and - step through up to 16 earlier targets and skip those that are gone; the memory is empty after a jump or a docking.
  4. Each of the three items stops working when damaged and works again after repair.

**Scope note**: a HUD and combat-state extension of Phase 36. The Integrated Targeting System stays out (S6), so the code tests what an item does, not a bundle of keys. The HUD gets facts about a target, never its entity id.
**Acceptance reruns**: the collisions run (`src/sim/combat/**`), expected unmoved.
**Gate**: `verify` for the HUD, the keys and the F3 sale; `verify-full` on the remote at the phase gate (an input and render change); `npm run test:oolite-src` at the close.
**Research flag**: light; the red colour and the frame's text were read in the plist only, not in the drawing code.
**Pitfalls to address**: 11 (damaged items), 12 (memory that outlives its world), 14 (upstream quirks)
**Decisions to settle**: none known; the frame is decided (S5)
**Todos**: none
**Plans**: TBD
**UI hint**: yes

### Phase 41: Exhaust Plumes

**Goal**: Engines are visible: the player sees how fast a ship or a missile is going, and when it runs on injectors, by Oolite's exhaust plumes
**Depends on**: Phase 35, Phase 39
**Requirements**: WORLD-31
**Success Criteria** (what must be TRUE):
  1. The player's ship (in the views where Oolite shows its own plumes), NPC ships and missiles draw Oolite's plumes at their authored exhaust positions; a plume grows with speed, bends in a turn and is absent at a standstill.
  2. On injectors the plume of the player's ship and of an NPC ship changes to Oolite's injector colour.
  3. The look is compared with captures of headless Oolite, and every difference that stays has a FIDELITY row.
  4. In the full anarchy with missiles in flight, measured on the remote GPU, the scene stays within 80 draw calls and the frame-time budget, a cold start stays under the first-load ceiling, and no world hash, snapshot or golden moves.

**Scope note**: render-only: one batched additive draw for all plumes, sampled every 0.05 s by time, with the trail and the flicker in the render layer. The missile's plume uses its own authored exhaust.
**Acceptance reruns**: none if no plan changes `src/sim/`; otherwise as AGENTS.md says.
**Gate**: `verify` for every render plan; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close. Render tasks load the three.js skill named by `render-skills-pointer`.
**Research flag**: Medium; needs phase research: a trail without entity ids (contacts carry none: derive it from speed and turn rate, or add an opaque key), blending in the HDR route, the cost at 152 ships.
**Pitfalls to address**: the performance table (one mesh per plume, trail history in the simulation, new textures in the first load), 10 (`emissive-writers`)
**Decisions to settle**: whether the player's own plumes show in the aft view (follow Oolite; confirm with an owner screenshot)
**Todos**: `2026-12-01-ship-exhaust-plumes.md` (WORLD-31), `2026-11-26-npc-variant-family-instancing.md` (only if the count goes over the budget)
**Plans**: TBD

### Phase 42: Milestone Acceptance

**Goal**: The milestone holds end to end: determinism with every new weapon and drive, the player stories in the browser, missiles against headless Oolite, and the release gate
**Depends on**: Phase 34, Phase 35, Phase 36, Phase 37, Phase 38, Phase 39, Phase 40, Phase 41
**Requirements**: QUAL-21
**First plan** (suggested): the thresholds of the comparison with headless Oolite, committed before any run
**Success Criteria** (what must be TRUE):
  1. The world hash is equal at 30, 60 and 144 Hz and in Node and the browser with a missile in flight, a launch pending, an E.C.M. burst running and injectors burning at the sampled ticks.
  2. The browser stories pass on the browser-test bundle: fire at and kill a pirate, survive an incoming missile with E.C.M., outrun one on injectors.
  3. Launch rate, missile flight and E.C.M. effect are compared with headless Oolite in fresh sessions against the thresholds written first, and the result is recorded.
  4. The release gate holds on the remote after the last code change: the 20-seed, collisions, traffic and companion ejection runs, the runs with the priority AI above their floors on missiles launched, and `verify-full`, `npm run test:oolite-src` and `e2e-cross` once each; every divergence of the milestone has its FIDELITY.md row.

**Implied work**: the milestone close-out folded in: FIDELITY rows and excerpts, the Key Decisions rows and amendments listed under "Recorded decisions this milestone changes", the CHANGELOG entries under `Unreleased` (the broken version 7 saves included), the NOTICE and ASSETS provenance check, the CI timeout margins of the new specs, and the milestone audit.
**Acceptance reruns**: all four, once at the end.
**Gate**: `verify-full` on the remote.
**Research flag**: none; existing gates. The comparison follows the design of Phases 26 and 33 (scripts hashed first, several runs per scenario, thresholds first).
**Todos**: `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for the new specs); before the repopulation soak is rerun: `2026-12-16-repop-soak-contact-class.md`, if Phase 38 did not need it
**Plans**: TBD

### Coverage

22 of 22 v2.6 requirements are mapped, each to exactly one phase (the phase that completes it). The traceability table is in `.planning/REQUIREMENTS.md`.

| Phase | Count | Requirements |
|-------|-------|--------------|
| 34 | 3 | FOUND-23, DATA-19, QUAL-20 |
| 35 | 2 | AI-06, CBT-22 |
| 36 | 5 | CBT-09, CBT-23, LAW-10, QUAL-17, QUAL-18 |
| 37 | 2 | CBT-10, CBT-24 |
| 38 | 4 | CBT-26, AI-18, CBT-25, QUAL-19 |
| 39 | 1 | CBT-21 |
| 40 | 3 | CBT-27, CBT-28, CBT-29 |
| 41 | 1 | WORLD-31 |
| 42 | 1 | QUAL-21 |

Phases 39 and 41 have one requirement each and stay phases of their own: 39 changes the flight model and depends on nothing in the missile chain, and 41 is render-only with its own research and needs both the missile and the injectors. QUAL-21 is staged (see "Staged verification") and mapped once, to Phase 42.

## Later (unscheduled)

The former plan's labels (Phases 15-23 of the v2.1 Combat & Traffic plan) are history only: v2.3 reused the numbers 15-20 and v2.4 uses 21-26 for their own phases. v2.4 takes the priority AI with traders, escorts, pirates, police and light hunters, the populator with repopulation, legal status, bounties, fines and the combat rating, and cargo scooping and jettison. v2.5 takes the stellar hazards (planet and sun contact, cabin heat, Heat Shielding, sun skimming, the close-range sun) and the escape pod with NPC capsules (Phases 27-33). v2.6 takes missiles and ECM for the player and NPC ships, the player's fuel injectors, three targeting items and the exhaust plumes (CBT-09, CBT-10, AI-06, CBT-21 and their new companions, Phases 34-42). The faithful station queue and NPC docking (WORLD-13) was placed in v2.5 by D18 (2026-12-05), deferred by S10 (2026-12-13) and deferred again on 2026-12-23; it is proposed to the owner as the milestone after v2.6. Still unscheduled, in no particular order, and given fresh phase numbers when their milestone starts: the alert condition (DOCK-08); the faithful station queue (WORLD-13); the energy unit and shield boosters (CBT-13b); the Quirium Cascade Mine (CBT-30); the Integrated Targeting System (CBT-31); station defence ships and the full station AI (AI-14); scavengers, shuttles, medium and heavy hunters, assassins and trader opportunists (WORLD-08b); contraband penalties (LAW-07); dynamic player roles (LAW-09); asteroids and mining (the mining half of the former AI-12); audio and music; performance hardening with traffic and QUAL-01. The deferrals carried into v2.6 are listed under Future Requirements in `.planning/REQUIREMENTS.md`; the older forms, with IDs and the former phase mapping, stay in `.planning/milestones/v2.0-REQUIREMENTS.md` and `.planning/milestones/v2.0-ROADMAP.md`.

Pending todos (70 in `.planning/todos/pending` on 2026-12-23) can run as quick tasks or join a phase by owner decision; the ones v2.6's phases consume are named in each phase's Todos line (the milestone triage is in `.planning/REQUIREMENTS.md`), and each phase sorts the rest at its own triage (AGENTS.md). The docked F-key bugs (`2026-11-22-bug-docked-f-keys-unreliable.md`, `2026-11-22-bug-f6-toggles-back-to-previous-screen.md`, now in `.planning/todos/completed`) were fixed by debug session docked-f-keys and released in `v0.8.0`.

## Progress

**Execution order:** v2.6: 34, 35, 36, 37, 38, 39, 40, 41, 42, in order; 39 depends only on 34 and may be pulled forward if the missile chain waits.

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
| 34. Snapshot v7, Save v8 and Content | v2.6 | 14/14 | Complete    | 2026-12-24 |
| 35. Missile Flight and Blast | v2.6 | 16/23 | In Progress | - |
| 36. Player Missiles | v2.6 | 0/TBD | Not started | - |
| 37. E.C.M. and Hardened Missiles | v2.6 | 0/TBD | Not started | - |
| 38. NPC Missiles and E.C.M. | v2.6 | 0/TBD | Not started | - |
| 39. Player Fuel Injectors | v2.6 | 0/TBD | Not started | - |
| 40. Targeting Equipment | v2.6 | 0/TBD | Not started | - |
| 41. Exhaust Plumes | v2.6 | 0/TBD | Not started | - |
| 42. Milestone Acceptance | v2.6 | 0/TBD | Not started | - |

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
