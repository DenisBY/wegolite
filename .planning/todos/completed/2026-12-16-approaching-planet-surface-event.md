---
created: 2026-12-16
title: Wegolite's pirates and others answer an AI event that Oolite never delivers
area: simulation
origin: Phase 29 soak diagnosis (29-SOAK-DIAGNOSIS.md)
files:
  - src/sim/world/departure.ts (stepLandings posts `approachingPlanetSurface`)
  - FIDELITY.md (E-273 calls the event Oolite's)
  - tests/sim/npc/land.test.ts, tests/sim/ai/priority/handlers.test.ts, tests/sim/ai/priority/responses.replay.test.ts, tests/sim/ai/priority-params.test.ts
  - tests/oracles/ai/fixtures/manifest.json, tools/ai-harness/ai-reach.ts
---

## Problem

Oolite's engine sends `shipApproachingPlanetSurface` (`ShipEntity.m:6685`); its priority AI registers `approachingPlanetSurface` (`oolite-priorityai.js:4890`), so the handler never runs there. Measured in headless Oolite: 250 engine events, 0 handler calls. Wegolite posts the event under the script's name and the handler runs. This difference is not recorded.

Measured effect: none that can be told from chance on followers that hit the planet (157 of 417 without the event, 143 of 417 with it).

## Solution

Either stop posting the event (Oolite's behaviour; NPC hashes may move), or keep it as Oolite's evident intention. Keeping it needs the reviewer models' agreement and a FIDELITY divergence row. In both cases correct E-273.

## Triage

Can wait: no visible effect known. Take it with the next plan that edits `stepLandings` or the priority AI's planet behaviours.

## Closed

Closed by plan 32-06: `stepLandings` no longer posts `approachingPlanetSurface` (Oolite's effective behaviour), and the near-surface watch of `stepDepartures` is removed with it. The handler and its table entry stay, unreached, as in Oolite. The reach manifest names no producer for the event (owner "none: Oolite never delivers it"), FIDELITY E-273 and the PROJECT.md landing row are corrected, and `tests/sim/npc/land.test.ts` expects no event. No pinned hash moved.
