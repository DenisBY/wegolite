---
created: 2026-12-04T13:30:00.000Z
title: Asteroid fields, mining and rock hermits (WORLD-12, DEATH-04, AI-09)
source: owner question 2026-12-04, during Phase 23.1 planning
area: sim/world, sim/npc, sim/combat
severity: feature
resolves_phase: null
files:
  - src/sim/world/ (populator entries; the asteroid cut row in FIDELITY.md, WORLD-08)
  - src/sim/world/debris.ts (debris roles: asteroid → boulder → splinter)
  - src/sim/npc/ (rock hermit station and its AI)
  - FIDELITY.md (the "Initial population: the cut entries ... the asteroids, the off-lane hermit" row)
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Wegolite has no asteroids, no mining and no rock hermits. The owner asked (2026-12-04) whether a todo or phase
covers asteroids that can be destroyed for credits; none did. History:

- v2.0 planned Phase 22 "Full Traffic, Asteroids and Mining" with WORLD-12 (asteroid fields and a rock hermit
  where Oolite places them), AI-09 (the rock hermit's AI) and DEATH-04 (mine asteroids with a mining laser and
  scoop the fragments). The roadmap was restructured and the phase was never started.
- v2.3 and v2.4 list them as out of scope ("Rock hermits, asteroids, Thargoids", REQUIREMENTS.md Out of Scope).
- The Phase 22 initial populator cuts the asteroid and hermit entries (FIDELITY.md, WORLD-08 cut-entries row).

## What Oolite does (pin 7437f22)

- **Placement:** `oolite-populator.js:139-188`. Asteroid clusters are placed with `system.addShips("asteroid", size, pos, 25E3)`.
  A cluster may get a rock hermit (`rockhermit`, `rockhermit-chaotic`, `rockhermit-pirate`, chosen by
  government and position). The route-1 and route-2 asteroid populators are `oolite-route1-asteroids` and
  `oolite-route2-asteroids`. At least one hermit is guaranteed for smugglers (`:188`).
- **Records:** `shipdata.plist`.
  - `oolite_template_asteroid` (`:539`): `bounty = 10`, `scan_class = CLASS_ROCK`, `debris_role = "boulder"`,
    `likely_cargo = 4`.
  - `oolite_template_boulder` (`:957`).
  - `oolite_template_splinter` (`:3631`): `bounty = 1`, `cargo_type = CARGO_MINERALS`, `CLASS_CARGO`.
  - `oolite_template_rock-hermit` and its variants (`:3240-3434`).
- **Mining:** the mining laser breaks an asteroid into boulders and boulders into splinters. Splinters are scooped
  as Minerals and sold. Rock bounties pay at the kill.
- **Rock hermit AI:** `Resources/AIs/oolite-rockHermitAI.js` (65 lines). It launches miners, scavengers and
  defenders. Hermits are stations the player can dock at.

## Dependencies

- Fuel Scoops and pod scooping (Phase 24, CBT-11), because splinters are scooped like cargo.
- Kill credit and bounty at the kill (Phase 25, D1 and D11), for the rock bounties.
- Station launches and docking at a second station (WORLD-13 and the launch stand-in), for the hermit.
- The mining laser is already sold on F3 (CBT-05, v2.2).

## When to act

Not before Phase 24's scooping lands. Weigh it at the next milestone planning (`/gsd-new-milestone`): v2.5 already
opens with missiles and ECM (owner, 2026-11-27). Deciding whether asteroids join that milestone or get their own
is the owner's call at that triage.
