---
created: 2026-12-02T07:30:00.000Z
title: Assess the main station and the buoys from their shipdata, so the AI's threatAssessment reads Oolite's answer for them
source: Phase 23 plan 23-38
area: sim/world
severity: minor
resolves_phase: 25
files:
  - src/sim/world/view-impl.ts (`threatAssessment` answers 0 for the main station and the buoys)
  - src/sim/world/threat.ts (`shipThreatAssessment`, `ThreatHull`)
  - the station spec (the main station's and the buoys' hull facts, from the compiled station and buoy records)
  - tests/sim/world/view.test.ts ("should answer 0, full and quick, for the main station and both buoys", the tripwire: it fails once a station or a buoy is assessed)
  - FIDELITY.md (the divergence row plan 23-25 adds)
---

## Problem

`WorldView.threatAssessment(id, full)` answers 0 for the main station and for both buoys. In Oolite they are ships
(`isShip`), so the library's `_threatAssessment` (`oolite-priorityai.js:6828-6838`) calls the engine's
`ShipThreatAssessment` (`OOJSShip.m:3797-3916`) on them, which reads their shipdata.

For a Coriolis main station (`oolite_template_coriolis-station`, `shipdata.plist:1690-1735` at the pin 7437f22; `missiles = 0`):
`max_energy = 25000`, `max_flight_speed = 0`, `forward_weapon_type = "WEAPON_NONE"`, `has_ecm = yes`, and an
accuracy drawn at setup (`ShipEntity.m:665-672`). The full assessment is 2.5 - 0.3 - 0.4 + 24.8 for speed and
energy, less 2.5 for no forward weapon, plus 0.5 for the ECM: about 24.6, plus the drawn accuracy over 5. The quick
assessment is about 27.1 (`weapon_facings` is not 1). A buoy is a small unarmed ship and answers its own figure.

## Why Wegolite answers 0

No station or buoy hull facts reach the AI: the main station and the buoys are static entities (ids 1-5) with no
kind row in `AiSystemFacts.shipKinds`, no ECM (no ship carries ECM in v2.4, FIDELITY E-194), and no drawn station
accuracy. 0 is the library's answer for a target that is not a ship, so the station never reads as a threat rather
than reading a made-up one.

## Reach

The priority AI asks for a station's assessment through `oddsAssessment` when the station is in its defense,
group or target list. In the Phase 23 trader and escort reach that is a docking leader, whose target is the station
(`behaviourDockWithStation`, `oolite-priorityai.js:2956`), that reads alert 3 through a group member's fight. Its
odds then miss the station's figure. A controller with `oolite_flag_fightsNearHostileStations` answers 1 for any
station before reaching the engine (`:6829-6832`); no Phase 23 role sets it.

## Trigger

Phase 25 (the station AI and the station hull facts), or any earlier change that assesses a station or a buoy:
the pin test "should answer 0, full and quick, for the main station and both buoys" in
`tests/sim/world/view.test.ts` then fails and points here.

## Fix

Give the view the main station's and the buoys' hull facts (energy, speed, missiles, weapon facings and types,
ECM) and a station accuracy drawn as Oolite draws it at setup, build their `ThreatHull`, and answer through
`shipThreatAssessment`. Replace the pin with hand-written Coriolis and buoy cases, and close the FIDELITY row.

## Resolution (2026-12-09, plan 25-12)

Fixed as proposed; FIDELITY E-330 is now faithful.

- `STATION_THREAT_HULL` and `BUOY_THREAT_HULL` (`src/sim/world/threat.ts`) hold the shipdata facts:
  the three stock station templates share `max_energy` 25000, speed 0, no missile, `WEAPON_NONE`,
  `has_ecm` yes, all four weapon facings, no turret; the buoy template `max_energy` 250, no ECM.
  `tests/sim/world/threat.test.ts` compares both with the vendored `shipdata.plist`.
- The setup accuracy (`ShipEntity.m:665-672`) is the first draw of a stateless fork of the world
  seed, the body's id and the new purpose `station` (code 13): `staticAccuracy(world, id)`, and
  `stationAccuracy(world)` for the main station, which plan 25-13 reads. Fixed for the world's life,
  never stored, no stream drawn.
- `WorldView.threatAssessment` answers the main station and a live buoy through
  `shipThreatAssessment`; a destroyed buoy, the planet and the sun answer 0. A Coriolis station is
  24.6 plus its accuracy over 5 (full) and 27.1 (quick); a buoy's full figure is floored at 0.1.
- The pin "should answer 0, full and quick, for the main station and both buoys" is replaced by
  hand-written cases in `tests/sim/world/view.test.ts`.
