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
- 🚧 **v2.4 Pirates and Police** — Phases 21-26 (in progress; roadmap created 2026-11-25)
  - Requirements: [.planning/REQUIREMENTS.md](REQUIREMENTS.md) (37 requirements: FOUND-20, DATA-17, DATA-18, WORLD-08, QUAL-09, WORLD-20, WORLD-21, DOCK-09, AI-15, WORLD-22, WORLD-23, WORLD-24, WORLD-25, WORLD-26, WORLD-27, WORLD-28, AI-02, AI-03, CBT-19, CBT-20, WORLD-09, CBT-11, LAW-06, AI-12, SAVE-11, AI-05, AI-04, LAW-01, LAW-02, LAW-03, LAW-04, LAW-08, LAW-07, WORLD-19, AI-13, QUAL-12, QUAL-13; owner scope decisions D1-D13, owner answers D14-D17 of 2026-11-27)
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

### 🚧 v2.4 Pirates and Police (In Progress)

**Milestone goal:** Combat happens in ordinary play: the populator fills each system with traders, pirates and police by Oolite's rules, pirates attack on their own, and the player earns bounties, changes legal status and scoops cargo.

**Scope rule:** the necessary technical minimum, by the owner's standing rule ("less, but better"), inside the owner's scope decisions D1-D13 of 2026-11-25 (REQUIREMENTS.md, "Scope decisions"). Six phases, the top of the 4-6 standard-granularity guide and one fewer than the research suggested (see "Changes from the research suggestion"); the owner inserted a seventh, Phase 22.1 (per-system main stations), on 2026-11-26. Each phase is one delivery boundary with its own risk: the catalogue with the one snapshot bump, the populator verified against Oolite's own script, the priority-AI port with traders and pirates, loot with the one save bump, the law, and a living system with the milestone acceptance. No phase exists for an internal-quality goal alone; the milestone close-out folds into Phase 26. Missiles and ECM, the escape pod and capsules, scavengers, shuttles, medium and heavy hunters, station defence ships, the faithful station queue, contraband penalties, dynamic player roles, the player's fuel injectors, hazards and audio stay in Future Requirements.

**Phase numbering:** continues from v2.3 (Phases 15-20); there is no reset. Decimal phases (for example 23.1) are urgent insertions.

- [x] **Phase 21: Roster, State Shape and Seams** - The NPC catalogue grows to the about 28 records the populator's roles resolve to, with aft weapons, fuel injection and their vendored models; every new hashed field of the milestone arrives in one snapshot v5 bump; the inert world stays byte-identical, and a render spike measures the draw calls of a full anarchy before any populator ships (completed 2026-11-26)
- [x] **Phase 22: Initial Population** - Each system is populated with traders, pirates, police and light bounty hunters by Oolite's populator rules, matching recorded oracle fixtures of Oolite's own script, placed as whole groups and drawn within the draw-call budget; the ships are still inert (completed 2026-11-26)
- [x] **Phase 22.1: Per-system main stations** (INSERTED) - Each system's main station is the type Oolite gives it in `planetinfo.plist` (`station`: Coriolis, Dodecahedron or Icosahedron), with its own model, mass, collision radius, dock port and launch view, before Phase 23 traffic docks (completed 2026-11-27)
- [x] **Phase 22.2: Station as a collider for NPC ships (E-135)** (INSERTED) - The main station collides with NPC ships and pods as Oolite's does, or the divergence E-135 is kept with a recorded owner reason (moved out of 22.1 by owner decision D-B, 2026-11-27) (completed 2026-11-28)
- [x] **Phase 22.3: Scene visual fidelity: tone mapping, sun-colour lighting and station flashers** (INSERTED) - The frame's tone mapping is measured against Oolite's ACES final pass and the closer contract kept; ships, stations, the planet and the ambient term are lit from the sun's colour as Oolite computes them; the main stations draw their flashers; each closes or records its FIDELITY.md row (owner request 2026-11-28) (completed 2026-12-01)
- [x] **Phase 23: Priority AI, Traders and Pirates** - Oolite's priority AI, hand-ported as plain hashable data and matched against traces of the original JavaScript recorded for all six roles, flies traders and escorts in Vitest scenarios: they use fuel injectors, launch from the station and leave by docking, jumping out or landing without dying; AI stays off in ordinary play until Phase 23.1 (split by D-19, 2026-12-01) (completed 2026-12-02)
- [x] **Phase 23.1: Pirates, Fire and the Switch-On** (INSERTED) - The four pirate trees ported and replayed against the Phase 23 traces; NPCs fire fore and aft lasers through Oolite's fire gate, with running defense and close-with-target; the fight measured (entity cap, comms rate, per-tick cost); AI and fire switched on once in ordinary play (CBT-19; inserted by D-19, 2026-12-01) (completed 2026-12-06)
- [x] **Phase 24: Loot, Scooping and Jettison** - The player buys Fuel Scoops and scoops pods that carry a commodity, jettisons cargo to satisfy a pirate, pirates collect loot, and scooped pods are held until docking and saved in schema v6 (completed 2026-12-08)
- [x] **Phase 25: Police, Legal Status, Bounty and Rating** - Attacks seen by the law make the player an Offender or a Fugitive by Oolite's bit-flag rules; police, light bounty hunters and the main station respond; kills pay their bounty at the kill and build the combat rating; offenders are fined, fugitives are refused docking clearance, and standing survives save and load (completed 2026-12-10)
- [x] **Phase 26: Repopulation and Milestone Acceptance** - The system is repopulated every 20 s by Oolite's rates within a measured ceiling, and the milestone acceptance holds: pirates attack unprompted, a destroyed pirate pays and leaves cargo to scoop, firing on a trader brings the police, determinism and the release gate hold, and traffic is compared with headless Oolite (completed 2026-12-12)
- [x] **Phase 26.1: Post-audit fixes** (INSERTED) - The save slot follows Oolite (no in-flight save) and survives a second tab, ships forget dead enemies and follow only their leader into witchspace, real time at 25-30 fps, the world tick base at birth (completed 2026-12-13)

**Owner decisions in force** (taken 2026-11-25, REQUIREMENTS.md "Scope decisions"; each recorded in PROJECT.md Key Decisions, and in FIDELITY.md where it diverges from Oolite, by the phase named):

| # | Decision | Recorded and consumed in |
|---|----------|--------------------------|
| D1 | The bounty is paid at the kill, as in Oolite; docking pays only fines | Phase 25 |
| D2 | A main-station responder: one hashed `World.station` record (alert level, defence targets, offender marks and launches); the station launches police when it is hit and defence ships when it fights or answers a distress call, by the rules of `oolite-stationAI.js` without its salvager and patrol entries, and it stays a static, not a dynamic entity. *Amended 2026-11-26 (owner, Phase 22.1): the main station is the system's own type (Coriolis, Dodecahedron or Icosahedron), still static.* *Amended 2026-12-08 (owner, Phase 25, D-01): police and defence launches are in* | Phase 21 (record shape), Phase 22.1 (station type), Phase 25 |
| D3 | A simplified NPC departure and station-launch stand-in, with one seam for a later faithful port | Phase 23 |
| D4 | Repopulation is in | Phase 26 |
| D5 | The catalogue grows to about 28 records, aft weapons included | Phase 21 (data), Phase 23 (aft fire) |
| D6 | A draw-call render spike in Phase 21, before the populator ships | Phase 21, completed in Phase 22 |
| D7 | Pods carry a commodity and amount; scooped pods are held as Oolite holds them, in a saved list | Phase 21 (fields), Phase 24 |
| D8 | A static player role (`player-unknown`, no forgiveness), a recorded divergence | Phase 23 (victim choice), Phase 25 (police) |
| D9 | Light bounty hunters only | Phase 22 (populator), Phase 25 (AI) |
| D10 | Jettison is in | Phase 24 |
| D11 | Symmetric kill credit, settled in the first law plan | Phase 25 |
| D12 | The frozen 20-seed run stays manual; a new traffic acceptance run lives in its own file | every phase (standing gate), Phase 26 |
| D13 | NPC fuel injectors are ported; the player's are not | Phase 21 (data, field), Phase 23 |
| D14 | (2026-11-27) The draw-call budget may be raised without waiting for the deferred 21-18 instancing, to at most about 80 calls with the fight's p95 at most 16.7 ms on the remote GPU (D-05's ceiling); lowering traffic is still never the fix | Quick task (the constant), Phases 23 to 26 (re-measures) |
| D15 | (2026-11-27) The Galactic Hyperdrive and the Advanced Navigational Array stay on sale at F3 although they do nothing yet: nobody plays the alpha, and keeping them saves re-adding them; a FIDELITY.md row and a tripwire record it | Quick task (todo `2026-11-27-inert-galactic-equipment-fidelity`) |
| D16 | (2026-11-27) Missiles and ECM (CBT-09, CBT-10, AI-06) are the first work of the next milestone (v2.5) | Next milestone |
| D18 | (2026-12-05) The faithful station queue and NPC docking (WORLD-13) is placed in the next milestone (v2.5). Phase 23.1 found that the D3 stand-in's missing approach queue lets docking traders dodge each other into the station on a congested final approach (D-28: 3 deaths in 31 final approaches over 45 minutes of the busiest system); the owner kept that divergence until WORLD-13 lands (FIDELITY E-343) | Phase 23.1 (plan 23.1-03 decision, plan 23.1-18 E-343), next milestone |
| D17 | (2026-11-27) No break-pattern rings are added for docking or the witchspace exit: the launch keeps the fly-out view from the slot (E-113), and Oolite's pattern is the slot's polygon (`tunnel_corners`, rectangles by default), not a ring | none (recorded) |

Defaults taken from the research without a separate question (each a recorded cut or FIDELITY.md row where it differs from Oolite): every NPC spawns with zero missiles behind a tripwire guard; NPC `has_escape_pod` is false; scavengers and shuttles are removed from the populator table; sun-skim conditions are false; equal-priority populator entries run in the script's insertion order; comms text is expanded in the UI only, never in the sim.

**Staged verification:** each staged requirement is mapped once, to the phase that completes it, and is not checked off earlier.

- QUAL-09: the render spike is taken in Phase 21; the browser proof on the real populator completes it in Phase 22.
- CBT-11: pods carry a commodity and an amount from Phase 21 (the field and its draw); player scooping completes it in Phase 24.
- AI-04: the pirate trees arrive in Phase 23.1 (victim choice, attack, cargo demand, breaking off when losing; moved from Phase 23 by D-19, whose pirate traces Phase 23 still records), loot collection and the break-off on a met demand in Phase 24, and the light hunters complete it in Phase 25.
- AI-13: the reachability test and the no-silent-idle guard are built in Phase 23 for the trader and escort trees, with the pirate entries "deferred to 23.1"; Phase 23.1 flips the pirate entries to ported or a recorded cut, and the test grows with each ported tree (Phases 24 and 25); Phase 26 completes it, where the acceptance runs assert no faulted AI.
- QUAL-12: a standing gate from Phase 21 on (the by-hand frozen run after every touching plan); the full-traffic cadence hashes and the new traffic acceptance run complete it in Phase 26.
- QUAL-13: Phase 22's boxed spike finds out whether a real-Oolite census can feed the comparison; Phase 26 completes it.

WORLD-09 is delivered whole in Phase 23, and its consumers follow (police launches in Phase 25, repopulation launches in Phase 26). SAVE-11 completes in Phase 24; Phase 25's LAW-08 proves that the live legal status and kill tally survive it.

**Changes from the research suggestion** (`.planning/research/SUMMARY.md`, Phases 21-27):

- Seven phases become six. WORLD-09 asks for one seam that both launches and retires ships, and traders need it to dock or jump out (AI-03), so the stand-in lands whole in Phase 23 instead of being split between Phases 23 and 25. Repopulation (WORLD-19) is then a single requirement, and it joins the milestone acceptance in Phase 26, because the acceptance story needs a system that turns over and the populator ceiling needs the soak data that phase measures.
- Loot and scooping come before the law phase instead of after repopulation. The owner's D7 puts the scooped-pod list into save v6 and D10 puts jettison in scope, so the pirate loop opened in Phase 23 (demand, loot, break off) closes in the next phase, the one save bump lands in the first phase with a live saved field, and the light hunters of Phase 25 find a real `CollectSalvage`. The pod commodity draw (research D7a) lands with its field in Phase 21, so the loot phase moves no debris golden.
- Owner answers that differ from the research's recommendation and widen scope: NPC fuel injection is ported (D13, CBT-20 in Phase 23), jettison is in (D10, LAW-06 in Phase 24), and scooped pods are a saved list rather than merged into the hold at scoop time (D7, SAVE-11 in Phase 24).

**Recorded decisions this milestone changes**, each amended in the phase named, in the same commit as the rule it changes:

- Phase 21: the Phase 14 content refusal (plan 14-03) is lifted for `aft_weapon_type`; the other refused keys are re-checked against the new records. The world snapshot moves from v4 to v5 (the v4 row covered the v2.3 field set only).
- Phase 22: the first inert populator (WORLD-15, `INERT_POPULATION`) stays for the frozen run and the inert goldens; the live traffic-on session moves to the new populator.
- Phase 23: the Phase 14 scope cut for fuel injection is reversed (CBT-20). The kill-time `shipTargetLost` is narrowed (D-13, owner-approved), and Phase 15 criterion 1 is edited in the same plan (23-05).
- Phase 23.1 (moved from Phase 23 by D-19): "The decision to fire comes from the engine and test pilots only" (Phase 17, CBT-15 criterion 3) and its guard `tests/guards/fire-decision-source.test.ts` are superseded by CBT-19, in the switch-on commit. The Phase 14 scope cut for the running-defense branch (reachable once a record carries an aft weapon) is reversed.
- Phase 24: save schema v6 supersedes v5 (no migration).
- Phase 25: Phase 17's D-10 (asymmetric credit for a same-tick mutual kill) is replaced by D11's symmetric credit.

### Execution Order and Parallel Tracks

The phases run in order, one at a time. Each consumes the one before it, and the two that could overlap (24 and 25) share the save bump, the F-screens and the AI trees, so they are kept sequential.

| Phase | Depends on | Can run beside | Must land before |
|-------|------------|----------------|------------------|
| 21. Roster, State Shape and Seams | Phase 20 (shipped in v2.3) | none | Everything else in the milestone |
| 22. Initial Population | 21 | none | 23 (the AI runs on real populated ships) |
| 22.1 Per-system main stations | 22 | none | 23 (traffic docks at and launches from the system's own station; the sim and content half at least) |
| 22.2 Station as a collider for NPC ships (E-135) | 22.1 | none | Runs right after 22.1 (owner decision 2026-11-27) |
| 23. Priority AI, Traders and Pirates | 21, 22, 22.1 | none | 23.1 (the engine, the pirate traces, the trader and escort trees, the stand-in and the reachability manifest), 25 (the engine and the launch stand-in), 26 |
| 23.1 Pirates, Fire and the Switch-On (inserted by D-19, 2026-12-01) | 23 | none | 24 (pirates that demand and collect), 25 (fire in ordinary play), 26 |
| 24. Loot, Scooping and Jettison | 21, 23, 23.1 | none | 25 (save v6, `CollectSalvage` for the hunters), 26 |
| 25. Police, Legal Status, Bounty and Rating | 21, 23, 24 | none | 26 (the police half of the acceptance; every role has its AI before repopulation spawns it) |
| 26. Repopulation and Milestone Acceptance | 21 to 25 | none | The milestone close |

Ordering rules:

- Phase 21's field-design plan designs every new hashed field of the milestone once (FOUND-20) and bumps the world snapshot once (v4 to v5) with pristine-omit hashing, so a world that uses none of the fields hashes as before. No later phase bumps the snapshot version; a missing field is an amendment the owner approves, not a quiet second bump. The inert populate path (`populateInertWorld`, `INERT_POPULATION`, `createInertPopulate`) is never edited: the new populator is built beside it.
- The save format moves once, in Phase 24 (v5 to v6, no migration: an older save is corrupt, as at v5), with legal status, the kill tally and the scooped-pod list designed together. NPCs stay unsaved: a Continue regenerates the system, so killed pirates return, while standing, kills and held pods persist.
- Ports are verified against Oolite's own JavaScript. The populator (Phases 22 and 26) and the priority AI (Phases 23 to 25) are checked against fixtures and traces recorded through the dev-only harness from the local checkout (`/home/opencode/git/oolite`) and committed under `tests/oracles/`, so CI replays them without the checkout. Oolite's scripts are never vendored and never run at runtime, and `check:dist` keeps the harness out of `dist`. Headless Oolite (`tools/oolite-reference`) is a sanity comparison (QUAL-13), not an oracle.
- The fidelity rule holds: Oolite's behaviour, data and text are the default, and every divergence (the departure stand-in, the minimal station responder, the static player role, each recorded cut) gets a FIDELITY.md row with reviewer agreement.
- Each tripwire is handled in the first plan that crosses it, and that plan takes the linked todo's fix with it: `ship-hit-consumers` (Phase 21's hit-reaction stage or Phase 23's first AI hit reaction, whichever names `shipHit` first), `on-event-handlers` (Phase 23, before the priority AI defines `onEvent`), `fire-decision-source` (Phase 23.1, superseded with its Key Decisions row in the CBT-19 switch-on commit; moved by D-19) and `kill-credit-consumers` (Phase 25's first plan). The missiles guard asked for by todo `2026-11-25-missiles-and-ecm` lands in Phase 23 with the AI at spawn (plan 23-24), before CBT-19's switch-on in Phase 23.1.
- The frozen 20-seed acceptance run is a standing gate (QUAL-12, AGENTS.md, D12): rerun `npm run test:acceptance` by hand on the remote test machine after every plan that touches `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`, and record the result in that plan's SUMMARY. The thresholds and detectors are frozen; changing them needs the owner's `Detector-change-approved-by-owner` trailer. The new traffic acceptance lives in its own file (Phase 26), never in `thresholds.ts`.
- Bulk verification is Vitest scenarios: at least 90 % of new behavioural assertions in every phase. Browser specs stay opt-in smoke or journey checks on the browser-test bundle, with traffic off by default; no existing spec may meet an unrequested pirate.
- Every new sim function is total on malformed input and covered by a fast-check property. Bounds live in `src/sim/world/limits.ts` only. The closed sets (the event router table, appended to `EVENT_SUBSCRIBER_ORDER` and never inserted into; the probe shape; the HUD) widen by design, each in its own plan.
- Gate choice per plan is AGENTS.md's: pure `src/sim/` plans need `test`, `lint` and `typecheck`; browser-facing code needs `verify`; render, input, persistence and network-guard changes end with `verify-full` on the remote test machine, which runs automatically at the phase gate with no owner checkpoint (owner, 2026-11-21).

## Phase Details

### Phase 21: Roster, State Shape and Seams

**Goal**: The NPC catalogue holds every ship the populator's trader, pirate, police and light-hunter roles resolve to, with Oolite's bounty, roles, AI mapping, scoop, escorts, fuel injection and aft weapons, and every new hashed field of the milestone arrives in one snapshot bump, so no later phase reopens the data shape; the inert world and the frozen acceptance inputs stay byte-identical, and the draw-call cost of a full anarchy is measured before any populator ships
**Depends on**: Phase 20 (shipped in v2.3). It builds on Phase 9's content pipeline, Phase 15's pristine-omit hashing, Phase 16's pods and Phase 17's fire gate
**Parallel track**: none; everything else in the milestone starts after it
**Requirements**: FOUND-20, DATA-17, DATA-18
**Staged**: QUAL-09 (the render spike is taken here; mapped to Phase 22, where the populator ships). The last clause of CBT-11 (destroyed ships' pods carry a commodity and amount) lands here with the pod fields; CBT-11 is mapped to Phase 24
**First plan**: the inert-world isolation and its hash pin: `populateInertWorld`, `INERT_POPULATION` and `createInertPopulate` read an explicit list of the nine existing record keys, and the `laveInertWorld` hashes for epochs 1 to 20 are measured before any catalogue or field change and pinned equal after (pitfall C1)
**Success Criteria** (what must be TRUE):
  1. The compiled NPC catalogue holds the records the trader, pirate, police and light-hunter roles resolve to (about 28 records on 18 models, checked by resolving `like_ship` over the populator's roles), each with bounty, roles, auto-AI, scoop, escorts, `counts_as_kill`, fuel injection and fore and aft weapons from Oolite's `shipdata.plist`; `autoAImap.plist`, `role-categories.plist` and the comms strings of `descriptions.plist` are compiled; the converter accepts `aft_weapon_type`; all of it behind the strict schema, the golden and the content drift gate, with provenance.
  2. The new hull models and textures come from the local Oolite checkout through `scripts/vendor-oolite.sh` with `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows, load lazily with traffic on, and a cold start stays under the 9,437,184-byte first-load ceiling with traffic on and off.
  3. Every new hashed field of the milestone (NPC bounty, role, group, cargo kind, pod commodity and amount, per-facing weapon type and temperature, fuel injection state, priority-AI state, `World.groups`, `World.populator`, `World.station`, the player's legal status and kill tally) arrives in one world snapshot bump, v4 to v5, with pristine-omit hashing: a world that uses none of them hashes as before, the inert populator, `INERT_POPULATION` and the frozen 20-seed acceptance inputs stay byte-identical (the epoch 1 to 20 pin holds), the frozen run stays 21 of 21, and the hash replays equal at 30, 60 and 144 Hz.
  4. A cargo pod released by a destroyed ship carries a commodity and an amount drawn from its own forked stream, so the draw moves no other draw; the debris goldens and twin hashes that move, move once, with the measured cause recorded.
  5. A render spike draws a full anarchy population of the new hulls with a fight and its debris and measures it against the 50-call budget before any populator ships; the measurement and the chosen fix (primitives merged per hull at build time, shared textures, or a budget raise the owner records) are written down.

**Scope note**: nothing plays differently yet. The live session still populates the 12-ship inert table, no ship has an AI that reads the new fields, the player's legal status and kills stay pristine, and the station record stays at rest. The seams the later phases share are built here with pin tests and no consumer in ordinary play (see the implied work).
**Implied work** (flagged at roadmap creation; no requirement text changed, and the plan-phase step decides the exact split):
  - The priority-AI state shape: about 24 flat `params` keys under the 32-key limit (enforced by a unit test), the closed `AI_KEYS` and `AI_EVENT_NAMES` vocabularies and the widened `WorldView`/`ShipControl`, pinned by tests, so the snapshot parser accepts Phase 23's state without a second bump.
  - A non-lethal `retireShip` removal path (Phase 23's stand-in uses it; it never explodes, drops cargo or credits a kill), and the ledger's hit-reaction stage, which records the aggressor and the offence for every laser hit, the lethal one included (Phases 23 and 25 consume it).
  - The per-facing weapon state and the shape of the fire gate's aft branch; aft firing itself is CBT-19 in Phase 23.

**Standing gate**: QUAL-12. Every plan that changes `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` is followed by the by-hand 20-seed run on the remote test machine, 21 of 21, recorded in its SUMMARY.
**Research flag**: High; needs phase research. The aft-weapon lift (per-facing temperature, the attack behaviours and the fire gate, running-defense reachability), the 28-record converter widening, the draw-call options and the consolidated field design carry the milestone's highest design risk.
**Pitfalls to address** (research PITFALLS.md): C1 (the frozen run and the inert goldens share the populate path and the catalogue), C2 (piecemeal hashed fields), C6 (the damage path lacks the AI-visible side effects: the hit-reaction stage), C9 (content scope: aft weapons, missiles, AI chosen by role), C11 (no non-lethal removal path), M6 (pod fields)
**Decisions to settle**: the field set and its bounds (`src/sim/world/limits.ts` only); the draw-call fix; whether the Phase 18 standing approval to re-pin twin hashes (measured cause, Node equal to the browser) covers this milestone's re-pins (ask the owner once, in the first plan)
**Todos**: `2026-11-17-skip-shiphit-for-a-doomed-target.md` (if the hit-reaction stage becomes the first `shipHit` consumer, the skip comes with it and must never skip the offence broadcast; guard `ship-hit-consumers`); candidate, by owner decision: `2026-11-24-debris-inherits-ship-velocity.md` (it moves the same debris pins, so if it joins the milestone it joins this phase's one re-pin; it decides where pods drift, which matters for scooping in Phase 24)
**Plans**: 19/19 plans complete in 10 waves

Plans:
**Wave 1**
- [x] 21-01-PLAN.md — Wave 1: measure and pin the inert world for epochs 1-20, then `INERT_RECORD_KEYS` isolation, helper hardening, D-04 recorded (FOUND-20)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 21-02-PLAN.md — Wave 2: vendor the 9 new hull models and 51 textures with provenance (DATA-18)
- [x] 21-03-PLAN.md — Wave 2: snapshot v5 and the per-entity field set with pristine-omit hashing, RNG purposes (FOUND-20)
- [x] 21-04-PLAN.md — Wave 2: hull octrees shared per model (`aliases`, `hullTable`), roster counts derived (DATA-18)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 21-05-PLAN.md — Wave 3: the new NPC record fields on the nine, the aft refusal lifted, the zero-missiles tripwire, FIDELITY rows for NPC missiles, escape pods and NPC heat (DATA-17)
- [x] 21-06-PLAN.md — Wave 3: `World.station`, `.groups`, `.populator`, the player's standing, the 30/60/144 Hz replay (FOUND-20)
- [x] 21-07-PLAN.md — Wave 3: the priority-AI vocabulary (`"priority"`, `PRIORITY_PARAM_KEYS`, event names) and its unspawned guard (FOUND-20)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 21-08-PLAN.md — Wave 4: the 29-record roster, GLBs, textures, Cobra hull aliases, first load measured (DATA-17, DATA-18)
- [x] 21-09-PLAN.md — Wave 4: `retireShip`, the ledger hit-reaction stage, the widened views (FOUND-20)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 21-10-PLAN.md — Wave 5: compile `autoAImap`, `role-categories` and the comms subset (DATA-17)
- [x] 21-11-PLAN.md — Wave 5: background prefetch of the NPC models outside the first-load ceiling, first-load record (D-07; DATA-18)
- [x] 21-12-PLAN.md — Wave 5: per-facing fire queue and the aft branch shape, aft tripwire (FOUND-20)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 21-13-PLAN.md — Wave 6: explosions drift with the dying ship (D-02; render-only)
- [x] 21-14-PLAN.md — Wave 6: pod commodity and amount from the `pod` fork in the sim, the hook's cargo kind, the fallback tripwire (FOUND-20; CBT-11 clause staged)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 21-15-PLAN.md — Wave 7: debris inherits ship velocity, live goods and system market, the one re-pin (D-01; FOUND-20; CBT-11 clause staged)
- [x] 21-16-PLAN.md — Wave 7: the full-anarchy draw-call spike hook and spec (DATA-18; QUAL-09 staged)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 21-17-PLAN.md — Wave 8: D-05 fix (1): each NPC hull's primitives merged at build time into one draw call through texel-exact atlases, measured on the anarchy (DATA-18; QUAL-09 staged)

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 21-18-PLAN.md — Wave 9: D-05 fix (2): variant hulls share one instanced mesh set (identical content and texture variants), measured (DATA-18; QUAL-09 staged)

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 21-19-PLAN.md — Wave 10: GPU p95 and triangles, the budget decision after both fixes, shared budget constants, phase gate (DATA-18; QUAL-09 staged)

**Cross-cutting constraints:** <!-- gsd:generated -->
- The frozen run is 21 of 21 (remote, recorded; `src/sim/world/**` changes)

### Phase 22: Initial Population

**Goal**: Each system the player arrives in with traffic on is populated as Oolite's populator populates it: traders, pirates (independents and packs), police and light bounty hunters at the rates its government, economy, tech level and neighbours give, as whole groups at Oolite's locations, drawn within the draw-call budget; the ships are still inert
**Depends on**: Phase 21 (the catalogue, the bounty, group and cargo-kind fields, `World.populator` and the inert-world pin)
**Parallel track**: none
**Requirements**: WORLD-08, QUAL-09
**First plan**: the populator recorder: Oolite's own `oolite-populator.js` run through the dev-only harness over a spread of systems, with its fixtures committed under `tests/oracles/population/` before the port (the oracle-first rule of Phases 14 and 17)
**Success Criteria** (what must be TRUE):
  1. For every recorded system (at least an anarchy, a feudal system and a corporate state, with rich and poor economies at low and high tech levels), the ported planner, fed the recorded draws, produces exactly the groups Oolite's script produced: kinds, counts, ship records, leaders and followers, bounties, cargo kinds, weapon levels, skill and fuel injection. Scavengers, shuttles, medium and heavy hunters and assassins are absent as recorded cuts; trader opportunists keep their data effects (pirate goods, skill and weapons) and only their AI switch is a recorded cut (owner decision 22-CONTEXT D-10).
  2. Arriving in a system with traffic on places the planned ships at Oolite's locations (witchpoint, lanes and the station aegis; no planet location is in scope, owner decision 22-CONTEXT D-03) from the world seed through forked streams, so the same arrival always builds the same world and adding a group never moves another group's draws; a group spawns whole or not at all under the entity cap of 256, and no NPC carries a missile.
  3. The initial population size of all 2,048 systems is computed and recorded (mean, peak and the anarchy tail), and the largest populated world stays under the entity cap with room for debris.
  4. The frozen 20-seed acceptance run, `INERT_POPULATION` and the inert Lave goldens are untouched (21 of 21; the Phase 21 pin holds), browser specs stay traffic-off unless they opt in, and a populated traffic-on world hashes equal at 30, 60 and 144 Hz.
  5. The largest anarchy population, with a fight and its debris, draws within the 50-call budget in a browser spec (or within a budget raise the owner records), completing QUAL-09.

**Scope note**: populated ships keep `ai: null`: they are drawn, on the scanner, counted by mass lock and jump blockage, and can be shot, but they do not move. Bounty is only a field until Phase 25 pays it. The 12-ship inert table stays for the frozen path and its goldens; the live session moves to the new populator, and Key Decisions records the change beside the WORLD-15 row.
**Implied work** (flagged at roadmap creation; no requirement text changed):
  - The neighbourhood facts (`systemsInRange` within 7 LY and the `bottleneck` test over the galaxy graph), computed outside the planner and injected into it.
  - The traffic-on browser specs and Node twin hashes that encode the 12-ship population are re-pinned once, with the measured cause recorded.
  - A boxed spike on a real-Oolite census in the reference container (`tools/oolite-reference`, the start system chosen through a scenario save) that records whether QUAL-13's comparison can use it; LOW feasibility, and a failed spike is an answer, not a blocker.

**Standing gate**: QUAL-12
**Research flag**: Medium; needs phase research. `systemsInRange` and `bottleneck` over the galaxy graph, the recorder's stub-host scope, the float and ordering traps in the populator's formulas, and the real-Oolite start-system spike.
**Pitfalls to address**: C1 (the frozen path stays untouched), C4 (one forked stream per group and roll), C12 (atomic groups and the entity cap), M7 (float and ordering traps in the populator formulas), m7 (process traps from earlier milestones)
**Decisions to settle**: what the station and planet locations mean for a ship with no AI yet; how many systems the oracle records; the rule for a population that does not fit under the cap
**Todos**: `2026-11-25-missiles-and-ecm.md` (missiles are forced to zero at spawn here; its tripwire guard lands with CBT-19 in Phase 23)
**Plans**: 16/16 plans complete in 14 waves

Plans:
**Wave 1**
- [x] 22-01-PLAN.md — Wave 1: the populator recorder (Oolite's own script in the dev-only harness, stub host, strict schema, self-test) end to end for Lave seed 1, with the byte-for-byte rerun test (WORLD-08)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 22-02-PLAN.md — Wave 2: the stratified sample (D-04), the all-2,048 neighbourhood table, the boundary draws and the ship facts, committed before the port (WORLD-08)
- [x] 22-03-PLAN.md — Wave 2: D-11, `MAX_WORLD_GROUPS` 256 and the empty-group pruning invariant (WORLD-08)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 22-04-PLAN.md — Wave 3: the pure neighbourhood facts (`systemsInRange`, `bottleneck`) equal to the recorded table (WORLD-08)
- [x] 22-05-PLAN.md — Wave 3: the `hyperspaceMotor` record field compiled from Oolite (WORLD-08)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 22-06-PLAN.md — Wave 4: the entry table, cuts, rates, `randomise` and counts on the `pop` streams; the FIDELITY contract admits the script (WORLD-08)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 22-07-PLAN.md — Wave 5: freighters, the kit helpers and the engine escorts (D-08, D-10) replayed exactly (WORLD-08)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 22-08-PLAN.md — Wave 6: couriers and smugglers, every trade group replayed; the D-08 and D-10 FIDELITY and Key Decisions records (WORLD-08)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 22-09-PLAN.md — Wave 7: pirates, packs, hunters, police and interceptors; every recorded system replayed exactly (WORLD-08)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 22-10-PLAN.md — Wave 8: placement (WITCHPOINT) and atomic spawn under the cap with the measured debris reserve (WORLD-08)

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 22-11-PLAN.md — Wave 9: the pod-kind runtime check closes the folded todo; the WITCHPOINT, cap-rule and inert-fallback records (D-05, D-06) (WORLD-08)

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 22-12-PLAN.md — Wave 10: the 2,048-system census, no skipped group, launch-corridor hits, triangle and call bounds, the spec systems (WORLD-08, QUAL-09)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 22-13-PLAN.md — Wave 11: `createSystemPopulate`, the Node twin switch and its re-pins, the 30/60/144 Hz cadence (WORLD-08)

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 22-14-PLAN.md — Wave 12: the live session switch, the browser re-pins, changelog and Key Decisions beside WORLD-15 (WORLD-08)

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 22-15-PLAN.md — Wave 13: the QUAL-09 browser proof on the populated anarchy with a fight, and the phase gate (QUAL-09)

**Wave 14** *(blocked on Wave 13 completion)*
- [x] 22-16-PLAN.md — Wave 14: the boxed real-Oolite census spike, after the phase gate; no plan depends on it and it never blocks the phase (D-07; QUAL-13 groundwork)

**Cross-cutting constraints:** <!-- gsd:generated -->
- QUAL-12 standing gate: the frozen 20-seed run is 21 of 21 on the remote machine after this plan
- QUAL-12 standing gate: the frozen 20-seed run is 21 of 21 on the remote machine after this plan; the inert populator and its goldens are untouched

### Phase 22.1: Per-system main stations (INSERTED)

**Goal:** Each system's main station is built as Oolite builds it from the system's `planetinfo.plist` `station` key (`Universe.m:1550`, default `coriolis`): 1,824 systems keep the Coriolis, 167 get the Dodecahedron and 57 the Icosahedron, each with its own model, mass, collision radius, dock port (the dock subentity's bounding box, `DockEntity.m:1044-1045`) and launch view, measured against the reference Oolite container; every Coriolis-only constant becomes per-station, and the station stays the static D2 entity
**Depends on:** Phase 22
**Parallel track**: none
**Requirements**: WORLD-20 (source todo `2026-11-18-per-system-main-station-types.md`, owner request 2026-11-26)
**First plan**: the measurements: the Dodecahedron and Icosahedron masses, collision radii, dock-port geometry (the dock subentity's bounding box, `DockEntity.m:1044-1045`) and witchspace blockage read from the reference Oolite container (`tools/oolite-reference/run-remote.sh`, as quick task 261117-jji did for the Coriolis) and the shipdata entries, committed as fixtures before any code. `tunnel_corners`, `tunnel_start_angle` and `tunnel_aspect_ratio` only shape Oolite's docking break pattern, which Wegolite does not draw (D17), and none of the three stations authors them, so only Oolite's defaults (4, 45, 2.67) are recorded
**Split**: the phase lands in two halves. (a) The sim and content seam, which must land before Phase 23: the compiled per-station record (model key, mass, radius, dock port), `layout.ts` and `statics.ts` reading it, the dock corridor, collisions, aegis and the witchspace blockage per station. (b) The presentation, which may trail Phase 23: the vendored models and textures with provenance, the render loader in place of `loadCoriolis()`, the launch fly-out view through each slot shape, and the UI text.
**Success Criteria** (what must be TRUE):
  1. Every Coriolis system is byte-identical: no twin hash, debris golden, census golden or acceptance file moves, and the frozen `tests/acceptance` files (`STATION_RADIUS_M` included) are untouched; the frozen 20-seed run (Lave, a Coriolis) stays 21 of 21. The one admitted `tests/golden` change is `tests/golden/content/ships.json` gaining the Dodecahedron and Icosahedron station and subentity keys in `vendoredModelEntries` (their GLBs are vendored in this phase); its Coriolis entries and every other field stay byte-identical. (Ship positions in a Dodecahedron or Icosahedron system may legitimately differ from a Coriolis-for-all layout, because Oolite samples the aegis shell from `[[self station] collisionRadius] * 1.2`, `Universe.m:1813`; owner decision D-A of 2026-11-27.)
  2. A Dodecahedron or Icosahedron system builds its own station from the compiled record: model, mass, collision radius and dock port equal the measured Oolite values, and docking (manual and the docking computer), the dock corridor, collisions with ships, the aegis and the witchspace mass blockage use that station's values. "Collisions with ships" means (owner decision D-B of 2026-11-27): the per-kind station radius drives NPC proximity, placement and the dock corridor, and the per-kind hull drives the player's dock hull contact and laser hits, each tested per kind; the station stays a non-collider for NPC ships in this phase (E-135 unchanged here, taken up by the follow-up phase for E-135). The 2026-11-07 "non-blocking for lack of mass" decision is superseded by the measured mass.
  3. The player can launch from and dock at each of the three station types in the browser, with the fly-out view leaving through that station's slot shape, the station's model drawn, and the docked and launch UI naming the station type as Oolite does, not "Coriolis".
  4. Every place that assumed Coriolis constants reads the per-station record, and a guard fails on a new Coriolis-only constant outside the station record and the frozen acceptance files.

**Scope note**: the station stays static (D2): no station AI, no defence ships, no rotation change beyond each record's own spin. Rock hermits stay out (DEATH-04, AI-09, WORLD-12). Zaonce (Lave's neighbour, in `hyperspace.spec` and `routes.json`) becomes an Icosahedron; specs that fly there must follow. Resolved (plan 22.1-13): no browser spec flew to Zaonce (`hyperspace.spec` only selects it on the chart), and `tests/e2e/stations.spec.ts` covers the Icosahedron there (a Continue at Zaonce with launch and the docking computer, a launch and manual docking, and a jump from Lave).
**Implied work** (found by the 2026-11-26 audit; no requirement text changed):
  - Station flashers (`flasher` subentities, 14 on each station type in Oolite), absent today for every station. Deferred out of this phase by owner decision D-C of 2026-11-27 (absent for the Coriolis too, so unrelated to the station kind). Deferred, todo `2026-11-27-station-flashers` (tripwire in `tests/render/station.test.ts`, FIDELITY.md row; plan 22.1-11).
  - The hard-coded "Coriolis" strings and art in the UI and `index.html`. Done (plans 22.1-09, 22.1-11 and 22.1-12; the station-constants guard fails on a new one).
  - Lighting from the sun's colour: ships and the station are lit pure white today and the dust has a fixed colour. Deferred out of this phase by owner decision D-C of 2026-11-27; it belongs with the tone-mapping todo `2026-11-27-tone-mapping-vs-oolite-aces.md`. Deferred, todo `2026-11-27-lighting-from-sun-colour` (tripwire in `tests/app/dispose.test.ts`, FIDELITY.md row; plan 22.1-13).
  - Whether the station becomes a collider for NPC ships (E-135), and `market_monitored` for the new types (LAW-07 relies on it). E-135: kept in this phase by owner decision D-B (the station stays a non-collider), taken up by the follow-up phase for E-135. `market_monitored`: yes for all three, asserted by `tests/content/ships-client.test.ts` (plan 22.1-02), so LAW-07 needs no change.
  - The first-load headroom (about 535 KB below the 9 MiB ceiling): the two new station models must load lazily or fit. Done: each kind loads lazily (plan 22.1-11), a Lave cold start requests no other station (`tests/e2e/budget.spec.ts`, plan 22.1-12), and the numbers are in `docs/PERFORMANCE.md` (plan 22.1-13).

**Standing gate**: QUAL-12 (the frozen 20-seed run after every plan touching `src/sim/world/**`)
**Decisions to settle** (both resolved in plan 22.1-01, PROJECT.md row "Each system's main station is its own Oolite type"): whether the new station masses come from the compiled models (as the Coriolis since Phase 10) or from the container reading when they differ (O1: compiled at build time and pinned to the container fixture; a DIFFERS is investigated, and the measured value ships only as a last resort); how the fly-out view adapts to a six-sided slot (O2: no hexagonal slot exists for these three stations, each slot's orientation comes from its dock record)
**Todos**: `2026-11-18-per-system-main-station-types.md`
**Plans:** 13/13 plans complete (half (a), the sim and content seam: 22.1-01 to 22.1-09; half (b), the presentation: 22.1-10 to 22.1-13)

Plans:
**Wave 1**
- [x] 22.1-01-PLAN.md — Wave 1: the three stations and two real main stations measured in the reference Oolite container, committed as a numbers-only fixture with the oracle test; the `tunnel_*` premise corrected; owner decisions D-A, D-B and D-C recorded (WORLD-20)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 22.1-02-PLAN.md — Wave 2: six station meshes vendored; one station record; the two new masses and radii compiled and pinned to the fixture; `system.station` a checked enum (WORLD-20)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 22.1-03-PLAN.md — Wave 3: per-kind dock-port records and station hull artifacts with their loaders; the Coriolis files byte-identical (WORLD-20)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 22.1-04-PLAN.md — Wave 4: the layout takes the station's compiled record (StationSpec); the boot station follows the starting system (WORLD-20)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 22.1-05-PLAN.md — Wave 5: the witchspace blockage uses each station's own mass; the 2026-11-07 decision superseded (WORLD-20)
- [x] 22.1-06-PLAN.md — Wave 5: the station laser target and ident through the layout; docking and the launch twist per slot (WORLD-20)
- [x] 22.1-08-PLAN.md — Wave 5: the census and the launch corridor over each system's own station, measured first (digest and ship positions, at the measured radii); the census golden stays byte-identical (D-A) (WORLD-20)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 22.1-07-PLAN.md — Wave 6: the station and its dock geometry follow the system at boot, Continue, F2 Load and every arrival; the refusal names the station (WORLD-20)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 22.1-09-PLAN.md — Wave 7: the current and destination station hulls in the traffic-on session; the station-constants guard; seam (a) complete (WORLD-20)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 22.1-10-PLAN.md — Wave 8: the station textures vendored and the Dodecahedron and Icosahedron GLBs built (WORLD-20)

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 22.1-11-PLAN.md — Wave 9: each system draws its own station model, loaded lazily with prefetch and late attach (WORLD-20)

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 22.1-12-PLAN.md — Wave 10: the docked screen names the station; launch and dock at all three types proven in the browser (WORLD-20)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 22.1-13-PLAN.md — Wave 11: the phase gate on the remote, the deferred sun-colour lighting recorded (D-C), and the close-out (WORLD-20)

- QUAL-12 standing gate: the frozen 20-seed run is 21 of 21 on the remote machine after 22.1-04 and 22.1-06 (they touch `src/sim/world/**`) and at the phase gate
- Success Criterion 1: no Coriolis artifact, twin hash, census golden or frozen acceptance file changes, and no `tests/golden` file changes except the new stations' `vendoredModelEntries` in `tests/golden/content/ships.json` (plan 22.1-10; the Coriolis entry unchanged); the census golden stays byte-identical (D-A: measured first in plan 22.1-08; its owner-recorded fallback re-pin applies only to a measured non-Coriolis move); a moved Coriolis value is a seam bug, never a re-pin

### Phase 22.2: Station as a collider for NPC ships (E-135) (INSERTED)

**Goal:** The main station takes part in collisions with NPC ships and pods as Oolite's does (`CollisionRegion.m:327-343`: the station is the prime whenever it is in a pair), and a contact found through a subentity is resolved as Oolite resolves it, closing the recorded divergence E-135 (todo `2026-11-20-divergence-e135-station-collider-and-subentity-twice.md`), or the owner keeps the divergence with a recorded reason. Decide port-or-keep with the owner first; the player's damage-free dock hull contact (DOCK-09) is out of scope unless that decision says otherwise
**Requirements**: WORLD-21, DOCK-09, AI-15 (from the E-135 todo and the folded todos; DOCK-09 taken up by owner decision D-05, 2026-11-28)
**Depends on:** Phase 22.1
**Plans:** 8/8 plans complete
**Folded in** (owner, 2026-11-28, on a three-model review of the pending todos): Oolite's collision-chain prefilter for every proximity pair, not only buoy pairs (todo `2026-11-20-collision-chain-prefilter-all-pairs.md`; it ports the same `CollisionRegion.m` function as E-135 and moves the proximity alerts, so it lands while the ships are still inert and before Phase 23 pins AI traces; the `collision-chain-scope` guard retires with it; moved here from Phase 26's candidates); the separating push from the other body's own collision call (E-131, todo `2026-11-20-divergence-e131-separating-push.md`; the same second-side call as E-135's "subentity twice", one port-or-keep decision with the owner for both); the retry of a failed station hull load (todo `2026-11-27-static-hull-load-retry.md`; once the station is a collider a failed lazy load would silently drop its collisions; its tripwire retires with it). Conditional: the dock-straddle double contact (todo `2026-11-20-dock-straddle-double-contact-event.md`) only if the E-135 decision changes the contact proxy
**Todos**: `2026-11-20-divergence-e135-station-collider-and-subentity-twice.md`; `2026-11-20-collision-chain-prefilter-all-pairs.md`; `2026-11-20-divergence-e131-separating-push.md`; `2026-11-27-static-hull-load-retry.md`; conditional: `2026-11-20-dock-straddle-double-contact-event.md`

Plans:
**Wave 1**
- [x] 22.2-01-PLAN.md — Wave 1: real Oolite measured first (the player's Cobra into the Coriolis faceplate at 3 and 5 m/s; a Cobra bumping a Python at 3 and 10 m/s), numbers-only fixture with its kernel replay; ends with the owner's E-131 port-or-keep checkpoint (D-03a, D-06a) (WORLD-21, DOCK-09)
- [x] 22.2-02-PLAN.md — Wave 1: a failed station hull load is retried (tripwire and todo retired); WORLD-21, DOCK-09 and AI-15 mapped in REQUIREMENTS.md and here (WORLD-21)
- [x] 22.2-03-PLAN.md — Wave 1: Oolite's docking-corridor boolean `shipIsInDockingCorridor` as one pure predicate, NPC box conversion; the deferred NPC corridor side effects and pod exemption as a todo with a tripwire (WORLD-21, DOCK-09)
- [x] 22.2-04-PLAN.md — Wave 1: the collision-chain prefilter for every proximity pair and a subentity contact answered from both sides; the scope guard retired; the remote 20-seed run (AI-15, WORLD-21)
- [x] 22.2-05-PLAN.md — Wave 1: docking-slot scrape damage `5 x dt x flightSpeed` through the one ledger, and a death caused by the station named after its kind (DOCK-09)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 22.2-06-PLAN.md — Wave 2: the main station is a collider for NPC ships, pods and plates (prime, corridor exemption, never damaged or moved, no kill credit), every station kind; D-02 measured; FIDELITY, PROJECT and the E-131 answer recorded (WORLD-21)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 22.2-07-PLAN.md — Wave 3: the player collides with the station as in Oolite whenever both hulls are loaded, the contact box kept as the recorded fallback (D-05a); lethal speeds per kind; the straddle and E-135 todos closed (DOCK-09)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 22.2-08-PLAN.md — Wave 4: the traffic-on browser proof (clean dock, hull ram), the remote verify-full and 20-seed gate, D-02 and the ram's feel recorded (DOCK-09, WORLD-21, AI-15)

- QUAL-12 standing gate: the frozen 20-seed run is 21 of 21 on the remote machine after 22.2-04 (it touches `src/sim/npc/**`) and at the phase gate (22.2-08)

### Phase 22.3: Scene visual fidelity: tone mapping, sun-colour lighting and station flashers (INSERTED)

**Goal:** The scene looks as Oolite draws it in three places Wegolite still differs. (1) Tone mapping: measure the calibrated-LDR output against Oolite's ACES final pass (`oolite-final.fragment`) at several points of a fixed Lave scene in the reference Oolite container, keep whichever contract is closer by the numbers, and record it in PROJECT.md and FIDELITY.md (todo `2026-11-27-tone-mapping-vs-oolite-aces.md`). (2) Lighting from the sun's colour: the sun light's diffuse and specular follow `-[OOSunEntity setSunColor:]` (todo `2026-11-27-lighting-from-sun-colour.md`). (3) Station flashers: the 14 flashers of each main station template are compiled and drawn within the draw-call budget (todo `2026-11-27-station-flashers.md`). Tone mapping goes first, because it and the sun-colour light move the visual goldens of every system once; the D-C divergence rows of Phase 22.1 are closed or amended
**Requirements**: WORLD-22, WORLD-23, WORLD-24, WORLD-25, WORLD-26, WORLD-27, WORLD-28 (from the three todos, the folded dust todo, the owner's extension of 2026-11-29 and, for WORLD-28, the owner's extension of 2026-11-30; deferred out of Phase 22.1 by owner decision D-C)
**Depends on:** Phase 22.1
**Plans:** 16/16 plans complete
**Folded in** (owner, 2026-11-28): the dust drawn as still streaks while paused (todo `2026-11-24-dust-streaks-while-paused.md`; the sun-colour light already changes the dust's fixed colour in `src/render/bodies/dust.ts`, and streaks versus Oolite's points is a fidelity row of the same kind)
**Extended** (owner, 2026-11-29, after a three-model scope review): (a) the ambient light follows Oolite's formula, per channel `ambient_level * SKY_AMBIENT_ADJUSTMENT (0.0625) * (1 + c)^2` with `c` = 0.25 sky colour + 0.75 `sun_diffuse` (`Universe.m:278-282, 1937-1948`), instead of the white `pi * ambient_level` of `src/render/exposure.ts` `ambientIntensityFor` and `src/render/system-scene.ts`, whose doc comment misstates Oolite's term; a shaded-face point is part of the reference measurement; (b) the planet and atmosphere are lit by the same sun colour and ambient as the ships (`oolite-default-planet.fragment`, `oolite-default-atmosphere.fragment`), and their gains tuned for no tone mapping (`HIGH_SUN_GAIN` in `src/render/shaders/planet.glsl.ts`, `ATMOSPHERE_BRIGHTNESS` in `src/render/bodies/atmosphere.ts`, the fixed `uAmbientTint`) are re-derived; (c) the tone-mapping measurement compares a third candidate, Oolite's own `ACESFilm` with its `highlightsFixLMT` matrix and `pow(1/2.2)` encode (`oolite-final.fragment`), beside the calibrated LDR and Three's `ACESFilmicToneMapping`; (d) the dust colour follows Oolite (0.5 x the system's `sun_color` + 0.5 in sunlight, set in `-setUpSpace`, `Universe.m:1413-1428`; `stars_ambient` in shadow, `DustEntity.m:304-307`; corrected from source in plan 22.3-02, review round 1) instead of the fixed `0xbfe3ff` of `src/render/bodies/dust.ts`, together with the folded-in paused-streak item. Out of scope by the same review: bloom, sun glare, exhaust plumes (Phase 23), a hull BRDF port, HUD colour (drawn after Oolite's final pass); buoy flashers on the station-flasher batch and the police Viper flashers are planner's choice (at least a FIDELITY.md row for the Vipers)
**Planning constraints** (same review, 2026-11-29): every `toneMapped: false` material (sun, corona, nebulae, explosions, lasers, buoy flashers) gets an explicit decision if the tone-mapping contract changes, so one frame never mixes two contracts; Oolite's sun diffuse `0.5 * (1 + c)` and specular `c` differ and one `THREE.DirectionalLight` has one colour, so the plan picks a shader hook or records the specular difference in FIDELITY.md before implementation; the reference-container capture records its detail level, bloom and saturation settings with the numbers (or disables bloom), and one capture set serves tone mapping, sun colour and ambient (a red, a yellow and a blue sun, a shaded face, the lit Coriolis face); order: tone mapping, then one re-derivation of `DISPLAY_SUN_INTENSITY`, then sun colour, ambient and planet behind a single measured re-pin, with the existing tripwires (`NoToneMapping` in `tests/render/exposure.test.ts`, the white-light assertion in `tests/app/dispose.test.ts`, the 190/208 and clip-bound comments) replaced in the same plan; flashers and dust move other pins and can run in parallel or last
**Extended** (owner, 2026-11-30, after a measurement in the reference Oolite): Oolite's direct-vision sun glare (`drawDirectVisionSunGlare`, `OOSunEntity.m:550-582`; strength from `lookingAtSunWithThresholdAngleCos`, `PlayerEntity.m:2267-2340`) is ported in a new plan 22.3-16, revising the 2026-11-29 exclusion of "sun glare" for this effect only: a full-screen overlay of the disc colour at alpha `ramp^3 x 0.0085 x atmosphere x distance x (1 - sunGlareFilter)`, the player's default filter 0.97, no glare when the eye is in a planet's shadow. Measured in Oolite 1.93.1-255 (Lave, 10 sun radii, Extra detail; bloom changes nothing at the screen corners): corners read about 19.6 levels with the sun centred and 9.4 with it 15 deg off axis at the default filter, 184.0 and 113.9 at filter 0; the source formula through ACES predicts them to 0.5 level. The near-surface star glare (`drawStarGlare`) stays deferred with the close-range corona geometry (todo `2026-11-30-sun-close-range-corona-geometry`), and bloom stays out of scope. The bright full-screen wash the owner saw on macOS with an external HDR display does not reproduce in Oolite on Windows or in the container and is not ported.
**Constraints** (carried from the former backlog entry 999.2, which this phase replaces): each change is a fidelity decision recorded in PROJECT.md Key Decisions and FIDELITY.md; only the visual pins a change moves are re-pinned, with the cause measured (Node equal to the browser); probe evidence only, no screenshot or pixel-diff evidence (PROJECT.md D-08), and the reference container's screenshots stay out of the repository (only the numbers are committed). The flashers must not cost one draw call each (the buoy precedent draws one `THREE.Sprite` per light, `src/render/bodies/buoy.ts`): batch them, or measure against `DRAW_CALL_BUDGET` under D14
**Todos**: `2026-11-27-tone-mapping-vs-oolite-aces.md`; `2026-11-27-lighting-from-sun-colour.md`; `2026-11-27-station-flashers.md`; `2026-11-24-dust-streaks-while-paused.md`

Plans:
**Wave 1**
- [x] 22.3-01-PLAN.md — Wave 1: real Oolite measured first in the reference container, one probe directory per session: a known-albedo calibration card (Oren-Nayar at Oolite's fallback gloss 0.5, checked on the first capture) under a white, two warm and a blue sun (four incidence angles and shade), a specular card at unsaturated offsets, the lit and shaded Coriolis faces, planet, sun disc and the corona at ring 2, nebula, stars, dust in Lave and Biramabi, a flasher, the overlap points (both limbs in Lave and Biramabi), both bloom states, numbers only (WORLD-22 to WORLD-25, WORLD-27)
- [x] 22.3-02-PLAN.md — Wave 1: FIDELITY.md can cite Oolite's shaders (glsl fence, three-model vote); WORLD-22 to WORLD-27 mapped in REQUIREMENTS.md and here; the dust-colour citation corrected from source
- [x] 22.3-03-PLAN.md — Wave 1: the 14 flashers of each station template compiled into the three station GLBs, one shared validated reader, the converter's flasher defaults set to Oolite's registry values (WORLD-26)
- [x] 22.3-04-PLAN.md — Wave 1: the phase's deploy hold guarded first (a local pre-push guard and its PROJECT.md row, covering every commit not yet on origin/main); the dust takes Oolite's form (600 motes in 2000 m, the shader's clip-space fade, Oolite's point size in drawing-buffer pixels, warp lines over the live hyperspeed factor, premultiplied colour); no streaks while paused or dead; the todo closed (WORLD-27)
- [x] 22.3-14-PLAN.md — Wave 1: a test-hook calibration card for browser readings, wired through the probe publisher and owned by a tested session host (Node equal to the browser, at the scene light's direction), a scratch harness whose web server runs in /app; and the HDR-buffer route measured in a throwaway worktree: the specs plan 15 enforces, counters, memory, synchronised cost with interleaved arms (WORLD-22)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 22.3-05-PLAN.md — Wave 2: Oolite's light, ambient and output chain modelled with the card's real BRDF; the three tone curves scored on Oolite's own HDR input by a rule voted in advance (the gap of Wegolite's equations reported apart, the shipped row frozen as literals); the exact specular card with the error taken over every unsaturated lobe; O1 with a diagnosis ladder; the layering table and the output architecture decided, with no stop on either route; every outcome printed as a decision record the SUMMARY holds verbatim (WORLD-22, WORLD-23, WORLD-24)
- [x] 22.3-06-PLAN.md — Wave 2: each station's flashers drawn in one instanced draw, tone-mapped with Oolite's raw tint, wave, fade and view offset, valid on either output route, observed per kind through the probe, measured inside the budget against PLAN_BASE; E-214 amended (WORLD-26)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 22.3-07-PLAN.md — Wave 3: Oolite's ACESFilm with highlightsFixLMT and pow(1/2.2) as the custom tone map (one chunk for both output routes); DISPLAY_SUN_INTENSITY = pi x 3.75 x 2.484; Oolite's emission tint baked into the merged NPC atlases at content-build time (owner decision 2026-11-30) and emission on the 2.484 pre-exposure for every loaded hull through one hull-neutral helper, traffic and debris included, guarded; the calibration card read equal to Node; the calibrated-LDR helpers and tripwire replaced; the decision, the starfield and the hull diffuse term (the Coriolis 1.34 times) recorded (WORLD-22)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 22.3-08-PLAN.md — Wave 4: the sun disc, corona, nebulae, explosions and lasers (toneMapped:false) decided onto the contract under rule P with Oolite's values; the corona built from Oolite's ring radii and colours as data and compared at ring 2; E-230 to E-233 with pinned excerpts (WORLD-22)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 22.3-15-PLAN.md — Wave 5: the output architecture applied: route-neutral draw counters for the probe, the renderer's output buffer from plan 05's decision (the HDR buffer is Oolite's own frame pass) with a half-float capability check, measured inside the budget with the route-specific specs, a card reading and Firefox; the route's records (E-229, PROJECT.md, CHANGELOG) and any voted fallback owned here (WORLD-22)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 22.3-09-PLAN.md — Wave 6: the buoy flashers onto the contract, so no material bypasses the tone-map function (guarded: both chunks, builders evaluated); the tone-mapping todo closed; police Viper flashers deferred with a FIDELITY row, a todo that describes them as Oolite does (lights switched by the police AI) and a tripwire with a failing input per trigger (WORLD-22, WORLD-26)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 22.3-10-PLAN.md — Wave 7: ships and stations lit by the sun's colour and Oolite's ambient formula (S1 with the measured error recorded, or the pre-written S2 specular hook); the title screen lit by Oolite's demo light and docked ambient 0.2, pinned in Node (the title overlay hides the ship today: todo and tripwire, owner decision 2026-11-30); the missing entity shadows recorded with a todo; the white-light tripwire replaced; the lighting todo closed (WORLD-23, WORLD-24)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 22.3-16-PLAN.md — Wave 8: Oolite's direct-vision sun glare (owner, 2026-11-30): one full-screen triangle in the sun's disc colour drawn into the HDR frame before the output pass at Oolite's alpha (the cubed ramp on each view's axis, the shadows of the planet and the sunlit main station, the atmosphere and distance factors, the player's filter 0.97), none while docked, kept in the launch view (owner, 2026-11-30); the owner's measured corners reproduced in Node from a numbers-only fixture; the browser checked through the probe's `world.sunGlare` and a scratch reading of the drawn corners; the census ceiling with plan 22.3-15's output pass; the other ships' shadows and the break-pattern cases recorded in E-245 (WORLD-28)

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 22.3-11-PLAN.md — Wave 9: the planet and atmosphere lit by the same sun colour and ambient with Oolite's constants, the clouds lit as Oolite's cloud layer and the air colour raw; the full measured reading on the remote (the card equal to Node, residuals against Oolite with a defined hull prediction, the starfield recorded) (WORLD-25)

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 22.3-12-PLAN.md — Wave 10: the dust's colour from source (0.5 x sun_color + 0.5 per system, the ambient in shadow) with Oolite's sunlit test, checked against the capture (WORLD-27)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 22.3-13-PLAN.md — Wave 11: the phase gate on the remote (verify-full), the deploy hold checked against a fetched origin/main (fails closed), Firefox and frame cost recorded, the Phase 22.1 D-C record and its station-flashers todo closed, the validation map (all seven)

- No `src/sim/**` change is planned, so the frozen 20-seed run is not due (plan 22.3-13 checks the diff); remote `verify` runs after every browser-facing plan
- Interim deploy hold: main is not pushed from the installation of plan 22.3-04's local pre-push guard (its first step, before any phase commit can reach main) until plan 22.3-13's gate passes (Pages deploys on every green `verify` on main); the hold also freezes every commit not yet on origin/main when it opens (98 on 2026-11-29: all of Phase 22.2), which are published with the phase; plan 22.3-13 checks it by ancestry and removes the guard; the phase is pushed once

### Phase 23: Priority AI, Traders and Pirates

**Goal**: Oolite's priority AI, hand-ported to TypeScript as plain hashable data and matched against traces of the original JavaScript (the traces of all six roles recorded: trader, escort and the four pirate variants), flies traders and escorts in Vitest scenarios: they fly their route, use fuel injectors as Oolite's AIs do, launch from the main station, and leave by docking, jumping out or landing without dying. Outside those scenarios the AI stays switched off until Phase 23.1's single switch-on; this phase adds the "traffic on, AI off" default (D-19)
**Depends on**: Phase 21 (the AI state shape, the seams and the aft weapons), Phase 22 (real populated ships to run on), Phase 22.1 (the sim half: traffic docks at and launches from the system's own station)
**Parallel track**: none
**Requirements**: AI-02, AI-03, CBT-20, WORLD-09 (CBT-19 and the staged AI-04 moved to Phase 23.1 (D-19))
**Staged**: AI-04 moved to Phase 23.1 (D-19): the pirate trees, victim choice, attack, the cargo demand and the break-off when losing are ported there; this phase records the pirate traces only. AI-13 (the reachability test and the no-silent-idle guard are built here for the trader and escort trees, with the pirate entries "deferred to 23.1"; mapped to Phase 26, where the acceptance runs assert no faulted AI)
**Split** (D-19, 2026-12-01, resolving D-14; three-model consensus the owner delegated): the pirate trees, NPC fire (fore and aft lasers, running defense), the fight measurements and the switch-on of AI and fire in ordinary play (CBT-19) moved to Phase 23.1, with today's criterion 3, the pirate replay of criterion 1, the populated-fight hash at 30, 60 and 144 Hz and the goal's "in ordinary play"
**First plan**: the oracle and the tripwires before the engine port: the dev-only harness generalised into a recorder, with the trader, escort and pirate traces committed under `tests/oracles/ai/`; the reachability checklist; and the `on-event-handlers` tripwire settled before the priority AI defines `onEvent` (with the owner's edit of Phase 15 criterion 1 first, if the kill-time `shipTargetLost` is narrowed)
**Success Criteria** (what must be TRUE):
  1. The ported engine's decisions, parameter writes, random draws and wake times match the traces recorded from Oolite's original JavaScript for the trader and escort role AIs, across conditions, configurations, behaviours, reconsider timing, event handlers, groups, escorts and comms; the traces of all six roles (trader, escort and the four pirate variants) are recorded and committed, and the pirate replay is Phase 23.1's. The AI state is plain data that survives a snapshot round trip.
  2. Traders fly their route, flee when losing and call for help, and their escorts keep formation and defend them. Ships launch from the main station, and traders leave by docking at the station or jumping out where the AI decides (D-02). A ship that leaves by docking, jumping or landing is removed through the stand-in without exploding, dropping cargo or crediting a kill, and the stand-in has one seam and a FIDELITY.md row.
  3. Ships with fuel injectors use them for speed and burn fuel as Oolite's AIs do (CBT-20).
  4. Every behaviour the trader, escort and pirate trees can request exists natively or is a recorded cut, and a reachability test fails on any other, with the pirate entries "deferred to 23.1"; no ported ship falls back to idle silently, and a guard fails if an NPC with missiles reaches an AI.
  5. The frozen 20-seed run stays 21 of 21 after every plan that touches `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`, and the flight-script and test-pilot worlds of Phases 14 and 17 replay byte-identically, except for the named moves a Phase 23 plan makes on purpose: the kill-time notification narrowed to Oolite's rule (D-13, plan 23-05) and the player's ident lock seen by `targetTargetsSelf` (plan 23-21), and, only where the change moves a pinned world, the measured wreck heat drain (E-80, plan 23-02), the NPC corridor side effects (D-01 and D-04, plan 23-28) and the burnt-out wreck's blast (E-150, D-06, plan 23-29); each such re-pin names its move and its measured cause, with Node equal to the browser (Phase 21 D-04).

**Scope note**: police and light hunters keep `ai: null` until Phase 25, so nobody answers an offence yet and the player's legal status stays Clean. Pirates fly from Phase 23.1 (D-19); their loot collection (`CollectSalvage`) is a recorded stub until Phase 24, and their cargo demand cannot be met yet (jettison arrives in Phase 24). Comms reach the player on the HUD message line, with the text expanded in the UI only. The player's role is static (`player-unknown`, D8).
**Default** (D-19): traffic on, AI off. Ordinary play keeps the populated ships inert throughout Phase 23; the "traffic on, AI off" flag lands with the first plan that touches `src/app/session/traffic.ts` (plan 23-24), and AI and fire are switched on once, in Phase 23.1.
**Implied work** (flagged at roadmap creation; no requirement text changed):
  - Moved to Phase 23.1 (D-19): the aft branch of the attack behaviours and the fire gate (running defense becomes reachable once a record carries an aft weapon) and per-facing weapon temperature, with new source-cited fixtures written before the port; and the decision-source guard with its Key Decisions row, superseded in the commit that lets AIs fire in ordinary play.
  - NPC fuel injection (speed and fuel) in the intercept and flee paths, with fixtures; the player's injectors stay out.
  - Escort release when a leader dies (`escortCheckMother`, noted at Phase 17), now that escorts spawn.
  - Comms on the HUD follow D-09: the message area has Oolite's ten rows (since quick task 261117-pij), a comms message shows as `"<name>:\n <text>"` for 4.5 s (`PlayerEntity.m:10440-10448`), Wegolite adds no cap of its own, and the flood is measured in Phase 23.1 (only a measured flood goes back to the owner, with numbers) (M9).
  - Added by the 2026-11-26 audit: a "traffic on, AI off" test flag, so the nine browser specs and the Node twins built on inert ships keep passing once AI runs (build beside, switch on in one plan at the end, as Phase 22 did; the switch-on is Phase 23.1's); a measured per-tick cost for about 100 AI ships and for the all-pairs collision chain (an early reading here, the fight cost re-measured in Phase 23.1); the explosion-near-station decisions E-147 and E-150; landing on the planet without planet collisions.
  - Criterion 2's "ships launch from the main station" cannot be seen in ordinary play in this phase (launches come with the police in Phase 25 and repopulation in Phase 26): prove it with a Vitest scenario through the stand-in, and say so when the phase is planned.

**Standing gate**: QUAL-12
**Research flag**: High; needs phase research. The condition-by-condition port with draw-order checks, the harness stub growth per role, `reconsiderNow` and wake semantics (strict-greater, in seconds), synchronous against queued reactions, scan order and the 32-ship cap; fuel injection (in scope by D13 after the research recommended the cut) and the departure and launch stand-in (D3).
**Pitfalls to address**: C3 (closure state does not fit `params`), C4 (draw order and short-circuit order), C5 (strict-greater timing), C10 (silent idle fallbacks), C11 (removal paths), M1 (groups, leaders and escorts), M2 (scan order and the 32-ship cap), M3 (comms change behaviour), M4 (the player's role, static by D8), M5 (per-tick cost with tens of ships), M9 (the HUD message FIFO), M10 (behaviour that never ends)
**Decisions to settle**: the stand-in's approach and retire distances and where station launches and planet departures place ships; the `shipTargetLost` narrowing; which requested behaviours are recorded cuts. Before the phase pins its goldens: the pod and plate lifetime rule (D-05: pods and plates still never expire) and whether `MAX_ENTITIES` widens (the census peak is 134 of 152; the measurement and the conditional 512 moved to Phase 23.1 with D-05); whether the NPC scoop state and the player's "marked for fines" flag need fields (the snapshot stays v5 unless the owner approves an amendment; the save bump is Phase 24's)
**Todos**: `2026-11-18-narrow-kill-time-ship-target-lost.md` (tripwire `on-event-handlers`); `2026-11-25-missiles-and-ecm.md` (the guard named in CBT-19); `2026-11-17-skip-shiphit-for-a-doomed-target.md` and `2026-11-19-player-ident-lock-in-target-targets-self.md` (both `resolves_phase: 23`); `2026-11-20-hud-message-word-wrap-like-oolite.md` (folded in by the owner 2026-11-28: the pirate demand, `descriptions.plist:653`, is longer than the 60-character clamp, and the tripwire `hud-message-length` fires on it; also the real ship name in the jump-blocked line); `2026-11-20-divergence-e147-blast-launching-player.md` and `2026-11-20-divergence-e150-burnt-out-wreck-blast.md` (the explosion-near-station decisions of the implied work, port-or-keep with the owner); `2026-11-19-guard-scanner-hardening.md` (first plan, before the phase's new tripwires lean on `tests/guards/source-scan.ts`; WR-05 closes in Phase 23.1 with the commit that retires `fire-decision-source`); the wreck-lifetime measurement of `2026-11-14-measure-oolite-reference-in-docker.md` (first plan, with the pod and plate lifetime rule, so a change to the wreck burn-down, FIDELITY E-80, lands before the phase pins its fight goldens; the explosion-look captures stay in Phase 26)
**Plans:** 38/38 plans complete in 16 waves (Phase 23 as split by D-19; revised after the round-1 and round-2 plan reviews and the D-21 to D-24 amendments, and at the execution checkpoint of 23-12, which added 23-37 and 23-38 and moved 23-12 after 23-15 and 23-35; Phase 23.1 is planned by its own `/gsd-plan-phase` run)

Plans:
**Wave 1**
- [x] 23-01-PLAN.md — Wave 1: Phase 23.1 inserted and Phase 23 narrowed (D-19), "at the witchpoint" dropped (D-02), plumes removed (D-11), criterion 5 reworded to name every allowed re-pin (two intended, three conditional), the split and D-13 recorded; the guard scanner on the TypeScript scanner (WR-03)
- [x] 23-02-PLAN.md — Wave 1: wreck lifetime measured in real Oolite (E-80) and the slow-bump jam on both sides; pods and plates still never expire (D-05)
- [x] 23-03-PLAN.md — Wave 1: the AI trace recorder (seven pinned files, many ships, `aiStarted` per ship, per-ship draws by site, engine draws and return values, the script-side target clear, `tick / 120`, strict wake) and the core and first trader traces
- [x] 23-04-PLAN.md — Wave 1: the scanner (Oolite's walk, 32 cap, unpowered variant), the system, route, equipment and cargo facts, the ident lock through `NpcStepFacts`, the D-23 key set
- [x] 23-05-PLAN.md — Wave 1: the kill-time notification in Oolite's order (D-13: the killer's `shipTargetLost` then `shipTargetDestroyed`, and its own target-less loss next update while it still tracks) with Phase 15 criterion 1 edited; the priority AI's `onEvent` under the raised tripwire
- [x] 23-27-PLAN.md — Wave 1: NPC fuel injection, the flight model fixtures first: `canBurn`, `maxAvailableSpeed`, the clamp and burn in `applyThrust`, `increase_flight_speed`'s factor (CBT-20, D-19)
- [x] 23-36-PLAN.md — Wave 1: the strict-greater wake tick `wakeTickAfter`, proven against brute force and through one real wake (split from 23-08 in the round-2 review)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 23-07-PLAN.md — Wave 2: trader, courier, smuggler, escort and group traces, with the startup pair, the D-15 plain-trader boundary, and the D-16, D-21 and D-22 fixtures
- [x] 23-08-PLAN.md — Wave 2: the engine core: the initialisation think and `createPriorityAi`, D-24's 30 packed keys, engine-slot accessors that work before the start, the write-through rule, the list walker, caches, the replay harness
- [x] 23-09-PLAN.md — Wave 2: NPC fuel injection at Oolite's six behaviour sites, fixtures first, and the afterburner cut reversed in the records (CBT-20, D-19)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 23-06-PLAN.md — Wave 3: closed cross-ship writes field by field (D-16, D-23), the leader appointment, `standDownEscorts` and `noteDistraction` (D-22)
- [x] 23-10-PLAN.md — Wave 3: the four pirate roles traced and the reachability manifest (deferred-23.1, D-18 producers)
- [x] 23-11-PLAN.md — Wave 3: handlers as data, delivery after each priority think within one per-tick budget (D-16), inline self-delivery (D-21), Oolite's engine-side writes at delivery
- [x] 23-13-PLAN.md — Wave 3: Oolite's HUD word wrap and comms rows for 4.5 s (D-09, D-20); the comm log recorded as absent (D-10)
- [x] 23-34-PLAN.md — Wave 3: the derived alert condition, hostile target, fleeing, defense targets, escort capacity, groups and the dead leader, `sharedParam` (D-23)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 23-31-PLAN.md — Wave 4: the 60-character clamp retired from every consumer; the HUD guard rewritten as a wrap tripwire
- [x] 23-35-PLAN.md — Wave 4: help, distress (message-time gate) and escort offers (returning a boolean, with `canAcceptEscort`'s refusals) in Oolite's order; the script-side target clear told to the ship at the call (D-21)
- [x] 23-37-PLAN.md — Wave 4: the hull facts Oolite's threat assessment reads (`weapon_facings`, the turret count) compiled, and with the missile capacity and the weapons per facing handed to the AI's kind facts; the missiles tripwire's one exemption; the `setWeapons` facing divergence recorded as a todo (added at the 23-12 checkpoint)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 23-15-PLAN.md — Wave 5: `communicate`, the comms table, scanner-range delivery and the message expiry (D-09)
- [x] 23-38-PLAN.md — Wave 5: `WorldView.threatAssessment` as Oolite's `ShipThreatAssessment` for NPCs and the player, `ShipView.maxSpeed`, `roleInCategory`; the replay harness answers them from the recorded facts (added at the 23-12 checkpoint)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 23-12-PLAN.md — Wave 6: engine helpers and the combat and escort conditions

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 23-14-PLAN.md — Wave 7: route, station and witchspace conditions; the trader's hold without stored state (D-15)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 23-16-PLAN.md — Wave 8: the configurations of the trader and escort reach
- [x] 23-17-PLAN.md — Wave 8: the docking stand-in: one seam, Oolite's on-axis stages and advance rule, roll matching, the 90 % capture through `retireShip` (D-01)
- [x] 23-32-PLAN.md — Wave 8: Oolite's witch-blocked string with the real blocker's name, chosen in Oolite's sorted order; the word-wrap todo closed

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 23-18-PLAN.md — Wave 9: launch from the slot with the occupancy wait and the AI started at the launch end (D-04), `StationRecord.launchBlockedUntil` (D-08); the docking stand-in's records (D-01)
- [x] 23-22-PLAN.md — Wave 9: the response components, the distraction notice (D-22) and `shipKilledOther` under D-17

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 23-19-PLAN.md — Wave 10: jumping out where the AI decides (D-02; returns a boolean, random destination without an argument, blocker in Oolite's order), landing on the planet (D-03); jump effects recorded as missing (D-12)
- [x] 23-28-PLAN.md — Wave 10: Oolite's corridor side effects for NPC ships (band scrape, auto-centring, launching exempt), pods and plates in the lane; the corridor todo and tripwire closed (D-01, D-04)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 23-20-PLAN.md — Wave 11: the trader and escort behaviours on the stand-in's seams (no fire: CBT-19 is 23.1)
- [x] 23-21-PLAN.md — Wave 11: hit reactions as AI events (none on a lethal hit), the doomed-target `shipHit` skip, the ident lock through the real step

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 23-23-PLAN.md — Wave 12: the trader trees and their starts, the per-think comparison unit, every core and trader trace replayed whole

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 23-33-PLAN.md — Wave 13: the escort tree, the startup pair, escort and group traces, the D-16, D-21 and D-22 replays; delivery-order, escort-release and mutual-kill records

**Wave 14** *(blocked on Wave 13 completion)*
- [x] 23-24-PLAN.md — Wave 14: "traffic on, AI off" flag and AI at spawn by role behind it (D-19); the missiles-to-AI guard
- [x] 23-25-PLAN.md — Wave 14: the AI-13 reachability guard, D-18 producer checks, no silent idle (once per entry), the recorded-cut rows

**Wave 15** *(blocked on Wave 14 completion)*
- [x] 23-29-PLAN.md — Wave 15: E-150 ported (D-06), E-147 kept (D-07), their todos closed
- [x] 23-30-PLAN.md — Wave 15: AI-03 and WORLD-09 scenarios on a populated world with AI on, cadence and snapshot round trip, the early per-tick cost reading (D-19)

**Wave 16** *(blocked on Wave 15 completion)*
- [x] 23-26-PLAN.md — Wave 16: the phase gate on the remote (verify-full, the frozen run, criterion 5 as reworded), the validation map, the handover to 23.1

- QUAL-12 standing gate: every plan that touches `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` records the frozen 20-seed run (21 of 21) from the remote machine in its SUMMARY
- AI stays off in ordinary play throughout Phase 23 (D-19); no fight world hash is pinned in Phase 23

### Phase 23.1: Pirates, Fire and the Switch-On (INSERTED)

**Goal:** Traffic comes alive in ordinary play: the four in-scope pirate trees (`oolite-pirateAI.js`, `oolite-pirateFighterAI.js`, `oolite-pirateFreighterAI.js`, `oolite-pirateInterceptorAI.js`) are ported on the Phase 23 engine and replayed against the pirate traces Phase 23 records; NPCs fire fore and aft lasers at the player and at each other through Oolite's fire gate, with the running-defense and close-with-target branches; the fight is measured (the entity cap, the comms rate and the per-tick cost); and AI and fire are switched on in ordinary play once, in one plan. Inserted by D-19 (2026-12-01, three-model consensus the owner delegated; resolves D-14)
**Requirements**: CBT-19 (moved from Phase 23 by D-19)
**Staged**: AI-04 (the pirate trees: victim choice by Oolite's odds rule, attack, the cargo demand and the break-off when losing, moved from Phase 23 by D-19; loot collection and the break-off on a met demand come in Phase 24, and the light hunters in Phase 25, where it is mapped). AI-13 (the pirate entries of the reachability guard flip from "deferred to 23.1" to ported or a recorded cut; mapped to Phase 26)
**Depends on:** Phase 23 (the engine, the trader and escort trees, the stand-in, events and comms, the pirate traces and the reachability manifest)
**Context**: 23.1 inherits `.planning/phases/23-priority-ai-traders-and-pirates/23-CONTEXT.md` (D-01 to D-24); D-05, D-09's flood measurement and D-12's sim event are executed here
**Success Criteria** (what must be TRUE; moved from Phase 23 by D-19):
  1. The ported engine's decisions, parameter writes, random draws and wake times match the traces recorded in Phase 23 from Oolite's original JavaScript for the four pirate role AIs (the pirate replay half of Phase 23's former criterion 1), and a populated system with fights hashes equal at 30, 60 and 144 Hz.
  2. In an anarchy, pirates (all four in-scope variants) pick a victim by Oolite's odds rule and attack it, the player included and unprompted; they send Oolite's cargo demand and break off when losing. NPC ships fire fore and aft lasers at the player and at each other through Oolite's fire gate, and ships with fuel injectors use them for speed and burn fuel as Oolite's AIs do (Phase 23's former criterion 3 whole; the injectors themselves are delivered in Phase 23, CBT-20, and hold here in the fights).
  3. Traffic comes alive in ordinary play (the clause moved from Phase 23's goal): AI and fire are switched on once, in one plan (CBT-19); the "traffic on, AI off" flag of Phase 23 stays for the specs and Node twins that opt out, and every pin the switch-on moves is re-pinned once with its measured cause, Node equal to the browser (Phase 21 D-04).
  4. The frozen 20-seed run stays 21 of 21 after every plan that touches `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`.
**Carried over from Phase 23** (D-19):
  - D-05: before the fight goldens are pinned, a long anarchy soak with AI fights (traffic on, the largest anarchy) measures the peak live entity count; `MAX_ENTITIES` is raised to 512 only by D-05's rule (a peak of about 200 of 256, the measured per-tick cost within budget, a Key Decisions row, the `limits.ts` bounds re-derived and a FIDELITY note), otherwise 256 stays and the measurement is recorded; pods and plates never expire, and traffic is never shrunk. The soak also carries the correctness checks of todo `2026-12-02-ai-on-populated-soak.md` (no AI faults, drops or repairs, no non-finite state, no `shipDestroyed` without a staged fight) and must explain the 3 AI traders the main station destroys at the dock mouth in Phase 23's 50-minute AI-on run (no fight staged; reproduced after the gate review fixes); the `AI_DEFAULT` test names that todo as the switch-on's tripwire.
  - D-09's flood measurement: a scenario in the largest anarchy counts comms messages per minute; only a measured flood goes back to the owner, with numbers.
  - D-12's sim event at the stand-in's jump-out ("ship X left by witchspace at position P"), which a later render effect needs; the jump rings and flash stay deferred.
  - The slow-bump owner question, if plan 23-02 raises one (todo `2026-11-28-slow-bump-jam-against-rotated-ship.md`): any port-or-keep question goes to the owner with the numbers, before the fight goldens are pinned.
  - The fight cost re-measure (assumption A5): Phase 23 takes an early per-tick reading for about 100 trader and escort AIs; 23.1 measures the cost with fights.
  - The player's fleeing status that `isAggressive` and `isFighting` read (`PlayerEntity.m:3075-3100`): Phase 23 answers false for the player (todo written by plan 23-34); port it before the pirates read it.
  - `oolite_cargoDropped` (`oolite-priorityai.js:4813`): the further cross-ship write D-22 names; it joins the closed set of D-16 when 23.1 reopens it.
**Recorded decisions this phase changes**: the CBT-15 Key Decisions row "The decision to fire comes from the engine and test pilots only" and its guard `tests/guards/fire-decision-source.test.ts` are superseded in the switch-on commit (CBT-19); the Phase 14 running-defense scope cut is reversed (reachable once a record carries an aft weapon).
**Todos**: `2026-11-19-guard-scanner-hardening.md` (WR-03 landed in plan 23-01; WR-05 closes with the commit that retires `tests/guards/fire-decision-source.test.ts`)
**Note**: after the switch-on, systems thin out through Phases 24 and 25 (ships that dock, jump out, land or die are not replaced) until Phase 26's repopulation (D-19).
**Standing gate**: QUAL-12
**Plans:** 24/24 plans complete

Plans:
**Wave 1**
- [x] 23.1-01-PLAN.md — D-26 collisions-on 20-seed variant (own file, config, script; thresholds before the first run)
- [x] 23.1-02-PLAN.md — New pirate and escort oracle fixtures recorded from the pinned JavaScript
- [x] 23.1-03-PLAN.md — D-28: explain the main-station kills at the dock mouth (fix, or owner decision)
- [x] 23.1-04-PLAN.md — Per-ship loaded weapon facing and the aft fire request path, checked on an aft fire oracle
- [x] 23.1-05-PLAN.md — Target weapon range in the world view; the injector sites compare it (E-255, E-257 closed)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 23.1-06-PLAN.md — The player's fleeing status machine, read by the AI

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 23.1-07-PLAN.md — damageAssessment (D-29), the supplies conditions, the audited pirate view reads

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 23.1-08-PLAN.md — The odometer, locationFromCode and conditionPatrolIsOver
- [x] 23.1-09-PLAN.md — The 21 pirate conditions, replayed
- [x] 23.1-10-PLAN.md — setWeapons gated by the hull's weapon facings (E-333 closed)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 23.1-12-PLAN.md — The ship's own weapon types (one lookup) and the loaded weapon's range and temperature read as Oolite does after a fire attempt
- [x] 23.1-13-PLAN.md — D-25 slow-bump FIDELITY row, AI-04 unticked, E-204 wording, D-27 checked
- [x] 23.1-23-PLAN.md — Oolite's group member order after a member leaves (swap-remove, one working array per commit), escorts in their group's order, hashed only when not ascending (owner decision 2026-12-05)
- [x] 23.1-24-PLAN.md — The replay view in the recording harness's group and escort order; exact-order supplies and pirate replays (split from 23.1-23 in round 13)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 23.1-11-PLAN.md — The pirate configurations, the waypoint generators and the cargoDropped closed write
- [x] 23.1-16-PLAN.md — Running defense, close-with-target and the dispatcher's aft and broadside terms

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 23.1-14-PLAN.md — The pirate behaviours and templates, the group-join closed write, the Phase 24 salvage cuts

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 23.1-15-PLAN.md — The four pirate trees replayed whole; no deferred-23.1 reachability entry left
- [x] 23.1-22-PLAN.md — Fly-to's hand-over on the ship's own weapons, then the records of 23.1-16's port and this one (Phase 14 rows, E-67, E-345) and the remote runs at its tip

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 23.1-17-PLAN.md — Pirates take their trees at spawn (switchAI ported); rob, player-victim and break-off scenarios

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 23.1-18-PLAN.md — Jump-out sim event (D-12); the AI-on fight soak with correctness checks and the D-05, D-09, A5 readings

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 23.1-19-PLAN.md — D-05 entity cap decision (512 raise with re-derived bounds, or 256 kept)

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 23.1-20-PLAN.md — The switch-on: AI and fire on in ordinary play in one commit, CBT-15 guard retired, one re-pin wave

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 23.1-21-PLAN.md — Phase gate: verify-full, the frozen run and the D-26 variant at one HEAD; CBT-19 complete

### Phase 24: Loot, Scooping and Jettison

**Goal**: Cargo changes hands as in Oolite: the player buys Fuel Scoops and scoops the pods destroyed ships leave, each carrying a commodity, jettisons cargo to buy off a pirate, pirates collect loot, and scooped pods are held as Oolite holds them until docking and survive save and load in schema v6
**Depends on**: Phase 21 (pod identity), Phase 23 (the AI engine, and pirates that demand cargo)
**Parallel track**: none
**Requirements**: CBT-11, LAW-06, AI-12, SAVE-11
**First plan**: the save v6 shape, designed once with all three fields (legal status, kill tally, scooped-pod list) before any held pod is written; an older save is corrupt, as at v5
**Success Criteria** (what must be TRUE):
  1. The player can buy Fuel Scoops on the F3 equipment screen, and they can be damaged and repaired there like other equipment. With working scoops, a pod met by Oolite's scoop geometry and tractor rule is drawn in and scooped with its commodity and amount; a damaged or missing scoop, or a full hold, refuses as Oolite does.
  2. Scooped pods are held as Oolite holds them until docking, when they join the hold. An in-flight save keeps them, and they survive save and load in schema v6, which arrives in one bump adding legal status, the kill tally and the scooped-pod list, with no migration (an older save is reported corrupt).
  3. The player can jettison cargo as a pod, and a pirate whose cargo demand is met breaks off as in Oolite.
  4. NPC ships collect pods with Oolite's collect and tractored behaviours: a pirate that destroys or robs a ship goes after its pods, which completes the pirate loop of Phase 23, and a scooping scenario hashes equal at 30, 60 and 144 Hz.

**Scope note**: fuel scooping at the sun stays with the hazards, although the same equipment key serves both (m6). Scooped contraband carries no penalty yet (LAW-07 lands in Phase 25, todo `2026-11-25-cargo-legality-penalties`). No escape capsules are spawned, so there is nothing to rescue. Legal status and the kill tally are saved but stay Clean and zero until Phase 25 writes them.
**Implied work** (flagged at roadmap creation; no requirement text changed):
  - The tractor stage and the scoop branch of the collision stage, shared by the player and NPCs, with source-cited fixtures.
  - A pod lifetime or eviction rule decided from measured data, since scavengers are deferred and nothing else removes pods (C12, research D7c).
  - Pods on the scanner, the jettison key (rebindable and listed in the controls panel), the scoop and jettison messages on the HUD, and Fuel Scoops in the F3 visible set.
  - The Key Decisions row on saving: NPCs are still regenerated, so a Continue brings killed pirates back, while standing, kills and held pods persist.

**Standing gate**: QUAL-12
**Research flag**: Medium; needs phase research. The tractor force constants, the `canScoop` geometry (the player's underside rule), hold capacity in pods, jettison (in scope by D10 after the research recommended it out) and the held-pod model (D7).
**Pitfalls to address**: M6 (scooping is a two-stage tractor process in the collision chain), m6 (one equipment key for cargo and fuel scooping), C12 (pods that never expire)
**Decisions to settle**: the pod lifetime rule, for alloy plates as well as pods (unless Phase 23 settled it); that pods and plates block a witchspace jump as in Oolite (D-08); scooping with a damaged scoop; what the manifest shows for held pods in flight; the jettison key; a draw-call re-measure with pods on the scanner and in view
**Todos**: `2026-11-20-divergence-d08-pods-plates-block-jump.md` (the D-08 decision above); `2026-11-21-retire-legacy-equipment-alias-read-tolerance.md` (folded in by the owner 2026-11-28: the v6 plan rewrites the save validators in `src/persistence/save.ts` and `autosave.ts`, so the dead alias tolerance goes in the same change). Scooped contraband stays legal until it lands; LAW-07 lands in Phase 25
**Plans:** 18/18 plans complete in 14 waves (replanned after the cross-AI plan review rounds 1 and 2: the collection plan split into 24-14 and 24-15, the later plans renumbered; round 2 moved 24-04 after 24-03 for `src/sim/sim.ts` and the `spawnTestPods` hook into 24-17)

Plans:

**Wave 1**
- [x] 24-01-PLAN.md — Save schema v6 in one bump (legal status, kill tally, held-pod list) with the field list settled by D-02a; the pod bound widened; legacy alias tolerance retired
- [x] 24-02-PLAN.md — One shared F5 status component for the docked screen, no visible change; the seven F5 FIDELITY rows

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 24-03-PLAN.md — Pods, plates and wrecks block a witchspace jump as in Oolite (D-06, D-06a); D-08 todo closed

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 24-04-PLAN.md — The hold becomes an ordered pod list at launch, survives a jump and merges back at docking (D-01)
- [x] 24-05-PLAN.md — Fuel Scoops sold at F3, single, damageable and repairable; the cargo-scoop predicate

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 24-06-PLAN.md — NPC hold as stored deltas over the immutable spawn hold; NPC cargo tripwire retired

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 24-07-PLAN.md — Player scooping: canScoop, the tractor stage and scoopUp at hold index 0, with Oolite's messages

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 24-08-PLAN.md — Sim jettison of the index-0 pod with 0.5 s spacing, the dump time and the player's CARGO fleeing branch; fleeing tripwire retired
- [x] 24-09-PLAN.md — F5 in flight through the shared component, held pods merged into the manifest

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 24-10-PLAN.md — Dump broadcast to scanned ships, torus and cap refusals, eject reaction, rotate

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 24-11-PLAN.md — Shift+D and Shift+R controls, the D-04 confirmation guard and the cargo messages
- [x] 24-12-PLAN.md — NPC dump schedule and compiled aft eject positions

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 24-13-PLAN.md — Pirate pay-off dumps for real; a met demand makes the pirate break off, for traders and the player

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 24-14-PLAN.md — NPC scoop and tractor into hold index 0; `BodyView.totalSpeed`; the COLLECT_TARGET steering ported as its own behaviour (`collect.ts`)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 24-15-PLAN.md — Pirates collect salvage (pods and plates) with the collect steering; salvage tripwire retired; dibs from both scan origins

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 24-16-PLAN.md — NPC has_scoop roll per entity; the kill-and-collect cadence scenario

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 24-17-PLAN.md — Pods and plates on the scanner; spawnTestPods hook; draw-call re-measure with pods placed in view

**Wave 14** *(blocked on Wave 13 completion)*
- [x] 24-18-PLAN.md — Phase gate: two loot journeys (pod order through the probe), soak rule and pod lifetime, verify-full, 20-seed run
**UI hint**: yes

### Phase 25: Police, Legal Status, Bounty and Rating

**Goal**: The law works by Oolite's rules: attacks seen by police or the main station make the player an Offender or a Fugitive, police and light bounty hunters hunt offenders, the station marks offenders and launches police, kills of wanted ships pay their bounty at the kill and build the combat rating, offenders are fined on docking, fugitives are refused docking clearance, and standing survives save and load
**Depends on**: Phase 21 (the standing and station fields, the hit-reaction stage), Phase 23 (the AI engine and the launch stand-in), Phase 24 (save v6, `CollectSalvage`)
**Parallel track**: none
**Requirements**: AI-05, AI-04, LAW-01, LAW-02, LAW-03, LAW-04, LAW-08, LAW-07
**First plan**: kill credit (D11): symmetric credit for every consumer this phase adds (the bounty, the tally, the "attacked police" mark), a test per case, the `kill-credit-consumers` tripwire updated and the mutual-kill todo closed
**Success Criteria** (what must be TRUE):
  1. A player who fires on or kills a clean ship in sight of police or the main station becomes an Offender, and then a Fugitive, by Oolite's bit-flag rules, including the `bounty & 7 != 7` precedence as Oolite evaluates it (a FIDELITY.md row, never silently fixed). The F5 status screen shows Clean, Offender or Fugitive, and legal status halves on each hyperspace arrival.
  2. Police attack offenders and fugitives by legal status and government, matching traces recorded from Oolite's police AI. The main station raises its alert level, marks offenders seen nearby and ships that hit it, and launches police. In an anarchy or a feudal system, light bounty hunters hunt offenders (pirates, and an offending player) and collect salvage.
  3. Killing a ship with a bounty pays 10 x bounty at the moment of the kill with Oolite's message; the credit goes to the ship whose damage zeroed the target's energy, whatever the entity order, and the player is paid only if alive.
  4. Kills that count toward Oolite's combat rating raise the kill tally, and the F5 status screen shows the rating from Harmless to Elite. An offender whom police have marked for fines is fined on docking at the main station by Oolite's rule, and the tally and legal status survive save and load.
  5. The main station refuses docking instructions and the docking computer to a fugitive with Oolite's messages, while manual docking is never refused.

**Scope note**: the player's role stays static (`player-unknown`, D8), so a first laser hit on a clean ship is an offence with no forgiveness. The main station's salvager, its miner and its patrol replacement are out (AI-14; the patrol replacement waits for Phase 26, D-02), and the station stays a static, not a dynamic entity (D2). No escape capsules, so no capsule rewards (LAW-05). Contraband penalties (LAW-07) are the phase's last plan.
**Implied work** (flagged at roadmap creation; no requirement text changed):
  - The police and light-hunter trees with their recorded traces; the offence marks as AI handlers and engine marks (`| 7`, `| 15`, `| 63`, `| 8`, `| 64`); the station responder; the police launch through the Phase 23 stand-in.
  - Scanner kinds for police and offenders, the fine and refusal messages, and HUD message priority (M9).
  - Property tests: legal status never falls except by Oolite's three rules (the halving at arrival, the paid fine, and the reduction to 4/5 when the player draws an attacker off police, `oolite-priorityai.js:5316-5322`), and the rating is monotone in kills.

**Standing gate**: QUAL-12
**Research flag**: Medium; needs phase research. The legal flows and the station responder, the scope of the docking check (manual docking is not refused), and the D11 credit cases.
**Pitfalls to address**: C6 (the damage path's AI-visible side effects), C7 (legal status is a bit-flag score kept mostly in AI scripts), C8 (kill credit, bounty and tally are the first consumers of three tripwires), M4 (the player's role history), M9 (the HUD message FIFO), m1 (units and the reward formula), m2 (rating thresholds and display), m3 (halving only at a jump), m5 (fines and `markedForFines` are a separate feature)
**Decisions to settle**: how much of `launchPolice` the station responder takes (D2's scope); the fine's rounding and the partial payment when credits are short; message wording where Oolite's text depends on the build; LAW-07 (contraband penalties) joins as the last plan (owner, 2026-11-28; the market's Restricted-column hover text, FIDELITY E-190, already promises the penalty); the autopilot disengage on a damaged docking computer (the Phase 19 note); a draw-call re-measure with police in the fight
**Todos**: `2026-11-18-mutual-kill-credit-symmetry.md` (first plan; tripwire `kill-credit-consumers`); `2026-11-25-cargo-legality-penalties.md` (last plan, LAW-07)
**Plans:** 20/20 plans complete in 14 waves, plus 2 UAT gap-closure plans in 2 gap waves (25-19, 25-20: owner decisions of 2026-12-10 on gaps G-25-2 and G-25-4 in `25-UAT.md`) (RESEARCH Q10 suggests 11; four of them exceed the task budget of one plan, and the shared record files allow one writer per wave)

Plans:
**Wave 1**
- [x] 25-01-PLAN.md — Kill credit (D11): symmetric claim, bounty at the kill, tally, "killed police" mark, Oolite's messages; mutual-kill todo closed
- [x] 25-02-PLAN.md — Measure setBounty's rounding and a calm station's launches in headless Oolite

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 25-03-PLAN.md — The law module: the player's live status in every AI view, closed mark writes, halving at arrival, the fines flag
- [x] 25-04-PLAN.md — Harness roles and recorded traces of Oolite's police, hunter and defence-ship scripts

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 25-05-PLAN.md — The status line on the HUD (D-03), word and number on F5 (D-04), the combat rating on F5 and at the game over
- [x] 25-06-PLAN.md — The main station as a scripted actor in the harness, with its traces

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 25-07-PLAN.md — The law conditions, behaviours and configurations, replayed; the lights and role writes
- [x] 25-08-PLAN.md — The docking fine and its report block on docked Home (D-05, D-06)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 25-09-PLAN.md — The completed AI responses: offence, attacked police, distress and help; the `& 7` precedence as Oolite evaluates it

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 25-10-PLAN.md — The five law trees replayed whole; the leader role and escort rules; group-leader todo closed

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 25-11-PLAN.md — The offence broadcast at a laser hit, delivered in the same tick to police in range

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 25-12-PLAN.md — The station's record fields, its patrol group and the threat of station and buoys; station-threat todo closed

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 25-13-PLAN.md — The station responder: alert, marks, targets, launch decisions (D-01, D-02); D2 and AI-14 texts corrected

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 25-14-PLAN.md — Police and defence ships launch through one queue; the launching status; two launch todos closed

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 25-15-PLAN.md — Police and light hunters switched on at the spawn; both acceptance runs and the soak

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 25-16-PLAN.md — The docking computer's refusals (D-08) and fine roll; hostile ships coloured on the scanner

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 25-17-PLAN.md — Police Viper flashers as one instanced draw; draw-call re-measure with police in the fight; flashers todo closed

**Wave 14** *(blocked on Wave 13 completion)*
- [x] 25-18-PLAN.md — Contraband penalty and the launch question (LAW-07, D-07); phase gate: the law journey, verify-full, both acceptance runs

**Gap wave 1** *(UAT gap closure)*
- [x] 25-19-PLAN.md — G-25-2, AI-05, LAW-01: no AI comms held at the start of a world (the comms clock start in the view: 60 s in play, 0 in the oracle replays); E-303 rewritten as faithful; the queued comms receipt recorded as E-300 residual (4) with a pinned test, not ported; moved pins measured and re-pinned only on the model consensus; full unit suite, both acceptance runs, traffic-on specs and the D-09 soak listener on the remote

**Gap wave 2** *(blocked on Gap wave 1 completion)*
- [x] 25-20-PLAN.md — G-25-4, LAW-02: the D-05 fine block in sketch variant E (red frame and corner marks, dark red background, "GalCop Fine" header with a legal-status tag: CLEAN after a full payment, OFFENDER or FUGITIVE after a partial one); D-05 row amended; remote `verify`, which also covers 25-19
**UI hint**: yes

### Phase 26: Repopulation and Milestone Acceptance

**Goal**: The system stays alive and bounded for as long as the player flies, repopulated every 20 s by Oolite's rates, and the milestone's acceptance holds end to end: in an anarchy pirates attack unprompted, a destroyed pirate pays its bounty and leaves cargo to scoop, firing on a clean trader brings the police, determinism and the release gate hold with full traffic, and traffic is compared with headless Oolite
**Depends on**: Phases 21 to 25 (repopulation spawns every role, so every role has its AI first)
**Parallel track**: none
**Requirements**: WORLD-19, AI-13, QUAL-12, QUAL-13
**First plan**: the thresholds: the new traffic acceptance scenario's thresholds and the Oolite comparison's thresholds, committed before any run
**Success Criteria** (what must be TRUE):
  1. Every 20 s the system gains witchpoint arrivals and station launches at Oolite's rates, matching recorded fixtures of Oolite's repopulator, deterministically from the world's forked streams; a soak of a full anarchy with repeated kills stays under a populator ceiling and an entity-cap rule set from the measured data and recorded.
  2. In an anarchy, pirates attack the player unprompted; a player who destroys a pirate is paid its bounty and can scoop its cargo; a player who fires on a clean trader becomes an Offender and is attacked by police. Each is a Vitest scenario, and one opt-in browser journey plays the whole story.
  3. With full traffic and combat, the world hash is equal at 30, 60 and 144 Hz. The new traffic acceptance scenario, in its own file, runs 20 seeds against the thresholds committed first and asserts no faulted AI and no silent idle fallback in any ported tree, and the frozen 20-seed run is 21 of 21 after the last plan that touches `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`.
  4. Traffic composition and behaviour rates are compared against headless Oolite (`tools/oolite-reference`; the reference scripts hashed against the checkout first, several runs per scenario, game-clock logs) against the thresholds committed first, and the result is recorded.
  5. The release gate holds: `verify-full` exits 0 on the remote test machine, and every divergence of the milestone has its FIDELITY.md row.

**Scope note**: a Continue regenerates the system at the leg anchor (killed pirates return) and re-arms the repopulation clock from the world seed; standing, kills and held pods persist. The real-Oolite comparison gives rates, not an oracle: the player-attack acceptance is an in-Wegolite test.
**Implied work** (flagged at roadmap creation; no requirement text changed):
  - The milestone close-out folded in: FIDELITY.md rows and excerpts, the Key Decisions rows and amendments listed under "Recorded decisions this milestone changes", the CHANGELOG entries under `Unreleased`, the NOTICE and ASSETS provenance check, the CI e2e timeout margins of the new specs, and the milestone audit.

**Standing gate**: QUAL-12, completed here (criterion 3).
**Research flag**: Low; standard patterns, except the Oolite comparison design (research PITFALLS.md, "How comparing against headless Oolite can mislead": hash the reference JavaScript first, several runs per scenario with thresholds written first, game-clock rather than wall-clock logs).
**Pitfalls to address**: C12 (the cap and the collapse of traffic), M5 (per-tick cost with up to about 110 ships), M8 (the acceptance sentence assumes engine state), M10 (detectors and behaviour that never ends), the headless-Oolite comparison traps, m7
**Decisions to settle**: the populator ceiling and the entity-cap rule (repopulation ports `systemWillRepopulate`, with recorded fixtures, and the pirates that launch from the planet); the Oolite comparison's sample size (about 20 samples a system) and its exclusion of the cut ship classes, counting light hunters by their group leader's role (Oolite's medium and heavy hunter packs carry `hunter` wingmen that Wegolite cuts with the packs); the traffic scenario's thresholds; whether the traffic run, which plays with collisions on as ordinary play does, closes the collisions-on todo or a separate collisions-on variant of the frozen run is still wanted (owner)
**Todos**: `2026-11-20-acceptance-run-with-collisions-on.md` (owner question above); `2026-11-14-measure-oolite-reference-in-docker.md` (the reference container; its wreck-lifetime item moved to Phase 23, the explosion-look captures stay here); `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for the new specs); `2026-11-16-phase-14-review-followups.md` (IN-05 still needs the owner's trailer); the collision-chain prefilter candidate moved to Phase 22.2 (owner, 2026-11-28)
**Plans:** 18/18 plans complete in 11 waves (waves 4 to 8 are sequential: they share `repopulate.ts` and `station-launch.ts`; remote runs go one at a time through the wrapper's lock)

Plans:
**Wave 1**
- [x] 26-01-PLAN.md — Thresholds first: the traffic scenario, the Oolite comparison (T1 to T6) and the soak's D-01 outcome rules, pinned by a frozen-harness guard (security item 5)
- [x] 26-02-PLAN.md — Oolite's repopulator recorded as fixtures: rates, rolls, every cap and branch edge, g7-s162's +Infinity
- [x] 26-03-PLAN.md — Folded fixes: finite safe course, tainted manual save refused, `store.kill(` guard, the `dt` note (IN-02)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 26-04-PLAN.md — Headless Oolite samples: scripts hashed, at least 20 game-clock runs per system, arrival runs for the attack fraction
- [x] 26-05-PLAN.md — Repopulator rates, the 30 gates and their streams, replayed against the fixtures; D-03 recorded

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 26-06-PLAN.md — The repopulation facts from the step options to the world step, and the 20 s clock with its event
- [x] 26-07-PLAN.md — The station queue's traffic and patrol entries in snapshot v5 (codec, sanitizer, hash, the bound of 16)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 26-08-PLAN.md — The gates and witchpoint arrivals under the D-01 ceiling

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 26-09-PLAN.md — Station traffic launches through the queue as `launchIndependentShip` does: escorts queued behind the mother, the sunskim hull, group founding

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 26-10-PLAN.md — Pirates launch from the main planet (`_repositionForLaunch`), the Aegis raiders

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 26-11-PLAN.md — The calm station replaces its lost patrol; manifest flip; patrol tripwire and todo closed

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 26-12-PLAN.md — Repopulation on in ordinary play, the `repop=1` test flag, Node equals browser

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 26-13-PLAN.md — The repopulation soak and GPU sample; the ceiling committed or returned to the owner (D-01)
- [x] 26-14-PLAN.md — 30/60/144 Hz equality with full traffic; the four milestone sentences as scenarios

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 26-15-PLAN.md — The traffic acceptance run, 20 seeds against the committed thresholds; IN-05 recorded
- [x] 26-16-PLAN.md — The Wegolite side of the Oolite comparison, the report and the D-02 fixes or todos
- [x] 26-17-PLAN.md — The opt-in browser journey of the whole milestone story (60 % rule)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 26-18-PLAN.md — Close-out: `test:oolite-src`, FIDELITY and Key Decisions audit, final reruns, `verify-full`

### Phase 26.1: Post-audit fixes (INSERTED)

**Goal**: The defects found by the whole-code Fable reviews of the save, determinism and AI-core zones after the v2.4 audit are fixed before the milestone closes: the save slot follows Oolite's model and survives a second tab, a ship forgets a dead enemy and follows only its own leader into witchspace, the game keeps real time at 25 to 30 fps, and a world's first station check no longer depends on the session tick
**Depends on**: Phase 26
**Requirements**: none new (post-audit fixes; the findings live in `.planning/todos/pending/2026-12-12-save-zone-review-findings.md`, `2026-12-12-determinism-zone-review-findings.md` and `2026-12-12-ai-core-zone-review-findings.md`)
**Owner decisions** (2026-12-12, after a four-model consultation that agreed): no in-flight save, as in Oolite (SAVE-R2 option 1, revised from two slots); the in-flight restore path goes and an old in-flight save is reported as incompatible; a leave-page prompt guards an in-flight tab; one phase before closing v2.4.
**Success Criteria** (what must be TRUE):
  1. A hyperspace arrival no longer writes the save: the slot always holds the last docked state (launch, dock and purchase autosaves stay), a Continue or a reload after a death in flight puts the player at the last station, an old in-flight save is reported as incompatible rather than loaded, and leaving the page in flight asks first. The PROJECT.md Phase 6 rows are superseded and the remaining autosave triggers have FIDELITY rows (SAVE-R2).
  2. A second tab can neither roll the slot back to its boot-time copy nor delete it silently (SAVE-R1).
  3. A remembered "last fled" ship that is gone no longer keeps a ship in a losing fight, as Oolite behaves (checked against the reference container, time-boxed; otherwise a recorded divergence), and a fleeing ship chases only its own departed leader's wormhole (AI-F1, AI-F2).
  4. The live frame loop keeps game time at real time at 25 to 30 fps and rejects a non-finite frame delta (DET-F1).
  5. A world is built on the tick it is born at, so the station's first evaluation falls in its first second wherever the session clock stands, and PROJECT.md no longer says the world tick restarts at 0 (DET-F2).
  6. The release gate holds: `verify-full`, and the 20-seed, traffic and collisions acceptance reruns, each once at the end of the phase on the remote test machine.

**Plans:** 16/16 plans complete in 11 waves (mostly sequential: later plans share CHANGELOG.md, main.ts and the session files)

Plans:
**Wave 1**
- [x] 26.1-01-PLAN.md — Node flight-start test hook (a docked save plus a start pose, the hold loaded as a launch does), with a field-by-field parity test against today's in-flight Continue
- [x] 26.1-02-PLAN.md — AI-F1/F2/F3: a gone "last fled" ship reads as distance to the origin; a fleeing ship follows only its own leader's wormhole; a think that picks no behaviour raises aiFaulted

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 26.1-03-PLAN.md — Browser half of the test hook: build-time define, URL descriptor, proof it is absent from the production bundle
- [x] 26.1-04-PLAN.md — DET-F2 birth tick and the initial witchpoint exit pose; measured re-pins; PROJECT.md and E-393 corrected

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 26.1-05-PLAN.md — DET-F1: the live loop and runToSteps keep real time at 25 to 30 fps; non-finite frame deltas rejected
- [x] 26.1-06-PLAN.md — Node twins and journey specs move to the test hook, pins unchanged
- [x] 26.1-07-PLAN.md — The remaining in-flight browser specs move to the test hook (loot-loop pod test rewritten without the arrival save)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 26.1-08-PLAN.md — Nothing writes in flight: no arrival autosave, in-flight snapshots refused, F2 slot line; the tests built on in-flight saves rewritten (LAW-08 on a dock save)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 26.1-09-PLAN.md — Core-loop journey docks through the hook; parity frozen; PROJECT row and FIDELITY rows
- [x] 26.1-10-PLAN.md — Leave guard: beforeunload prompt only in flight, never after death or once the session is disposed

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 26.1-11-PLAN.md — Save format 7 (docked only, SAVE-R5/R6); the session's in-flight restore branches removed; Key Decisions amended; CHANGELOG Breaking

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 26.1-12-PLAN.md — Title line for an incompatible (format 6) save; browser specs on format 7

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 26.1-13-PLAN.md — Single-tab ownership through a Web Lock: second-tab screen, take-over, lock released on pagehide, losing tab stops; back/forward cache pages reload

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 26.1-14-PLAN.md — Compare-and-set on every write and clear in one readwrite transaction; last-seen adopted only on an accepted read; changed-save latch and notice

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 26.1-15-PLAN.md — New game stops on a changed slot; Load after the latch; a take-over race latches like any changed slot; IndexedDB open timeout (SAVE-R3); Key Decisions row

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 26.1-16-PLAN.md — Phase gate: stale-text sweep over src/, verify-full, the three acceptance runs and e2e-cross once each, docs audit, todos closed

### Coverage

37 of 37 v2.4 requirements are mapped, each to exactly one phase (the phase that completes it). The traceability table is in `.planning/REQUIREMENTS.md`.

| Phase | Count | Requirements |
|-------|-------|--------------|
| 21 | 3 | FOUND-20, DATA-17, DATA-18 |
| 22 | 2 | WORLD-08, QUAL-09 |
| 22.1 | 1 | WORLD-20 |
| 22.2 | 3 | WORLD-21, DOCK-09, AI-15 |
| 22.3 | 7 | WORLD-22, WORLD-23, WORLD-24, WORLD-25, WORLD-26, WORLD-27, WORLD-28 |
| 23 | 4 | AI-02, AI-03, CBT-20, WORLD-09 |
| 23.1 | 1 | CBT-19 (moved from Phase 23 by D-19) |
| 24 | 4 | CBT-11, LAW-06, AI-12, SAVE-11 |
| 25 | 8 | AI-05, AI-04, LAW-01, LAW-02, LAW-03, LAW-04, LAW-07, LAW-08 |
| 26 | 4 | WORLD-19, AI-13, QUAL-12, QUAL-13 |

Phase 25 carries the most requirements because the law is one mechanism seen from seven sides (marks, police, hunters, bounty, rating, fines, the docking check); splitting it would separate the police from the legal status they act on. QUAL-09, CBT-11, AI-04, AI-13, QUAL-12 and QUAL-13 are staged across phases (see "Staged verification"); each is mapped once, to the phase that completes it.

## Later (unscheduled)

The former plan's labels (Phases 15-23 of the v2.1 Combat & Traffic plan) are history only: v2.3 reused the numbers 15-20 and v2.4 uses 21-26 for their own phases. v2.4 takes the priority AI with traders, escorts, pirates, police and light hunters, the populator with repopulation, legal status, bounties, fines and the combat rating, and cargo scooping and jettison. The faithful station queue and NPC docking (WORLD-13) is placed in v2.5 (D18, 2026-12-05). Still unscheduled, in no particular order, and given fresh phase numbers when their milestone starts: hazards (sun, planet, heat and alert condition: DEATH-03, DEATH-05, DOCK-08) and docking-slot scrape damage (DOCK-09); the escape pod and insurance, NPC escape capsules and capsule rewards (AI-10, LAW-05); missiles, ECM and defensive equipment (CBT-09, CBT-10, AI-06); station defence ships and the full station AI (AI-14); scavengers, shuttles, medium and heavy hunters, assassins and trader opportunists (WORLD-08b); contraband penalties (LAW-07); dynamic player roles (LAW-09); the player's fuel injectors (CBT-21); asteroids and mining (the mining half of the former AI-12); audio and music; performance hardening with traffic and QUAL-01. The v2.4 deferrals are listed under Future Requirements in `.planning/REQUIREMENTS.md`; the older forms, with IDs and the former phase mapping, stay in `.planning/milestones/v2.0-REQUIREMENTS.md` and `.planning/milestones/v2.0-ROADMAP.md`.

Pending todos (41 in `.planning/todos/pending` on 2026-11-25) can run as quick tasks or join a phase by owner decision; the ones v2.4's phases consume are named in each phase's Todos line. The docked F-key bugs (`2026-11-22-bug-docked-f-keys-unreliable.md`, `2026-11-22-bug-f6-toggles-back-to-previous-screen.md`, now in `.planning/todos/completed`) were fixed by debug session docked-f-keys and released in `v0.8.0`.

## Progress

**Execution order:** v2.4: 21, 22, 22.1, 22.2, 22.3, 23, 23.1, 24, 25, 26, 26.1, in order.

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
| 23. Priority AI, Traders and Pirates | v2.4 | 38/38 | Complete    | 2026-12-02 |
| 23.1 Pirates, Fire and the Switch-On | v2.4 | 24/24 | Complete    | 2026-12-06 |
| 24. Loot, Scooping and Jettison | v2.4 | 18/18 | Complete    | 2026-12-08 |
| 25. Police, Legal Status, Bounty and Rating | v2.4 | 20/20 | Complete    | 2026-12-10 |
| 26. Repopulation and Milestone Acceptance | v2.4 | 18/18 | Complete    | 2026-12-12 |
| 26.1 Post-audit fixes | v2.4 | 16/16 | Complete    | 2026-12-13 |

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
