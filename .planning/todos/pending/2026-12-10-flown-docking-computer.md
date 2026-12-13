---
created: 2026-12-10T12:00:00.000Z
title: Port Oolite's flown docking computer on the `c` key (Shift+C stays the instant docking)
source: owner request during the Phase 25 UAT, 2026-12-10
area: flight
severity: feature
files:
  - src/sim/dock/computer.ts
  - src/input/actions.ts:199
  - .planning/todos/pending/2026-11-21-damaged-equipment-in-use.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Wegolite has only Oolite's fast docking: Shift+C puts the player in the station at once and adds
1,200 s to the ship clock (`src/sim/dock/computer.ts`, decision D-12: "no fly-in, no animation, no
timer"). Oolite has a second mode the owner wants: the docking computer flies the ship in while the
player watches.

## Oolite behaviour (pin 7437f22)

- `c` (`key_autopilot`, `Resources/Config/keyconfig.plist:66`) calls `handleAutopilotOn:false`
  (`src/Core/Entities/PlayerEntityControls.m:1482-1488`). After the same checks as the fast path
  (`:4653-4735`: red alert applies only to the fast path, then the station search, auto-docking allowed,
  the refusal of a fugitive or by a hostile station) it calls `engageAutopilotToStation:`
  (`src/Core/Entities/PlayerEntity.m:3279`): status `STATUS_AUTOPILOT_ENGAGED`, the player's AI reset to
  `BEGIN_DOCKING`, clearance granted, docking music started (`:3302`), message `autopilot-on`.
- While the autopilot is engaged, `c` or Shift+C disengages it with "Autopilot disengaged."
  (`PlayerEntityControls.m:4053-4067`); `s` toggles the docking music (`:4069-4075`).
- Shift+C in normal flight is the fast docking (`:1493-1500`, `:4715-4743`), which is what Wegolite has today.
  The fine roll for past offences is in the fast branch only (`:4726-4734`).

## Owner idea (not decided)

- Watch the computer dock the ship, with a key to skip straight into the station. In Oolite the key
  during the flight disengages instead; a skip (for example Shift+C during the flight = fast docking)
  would be a divergence and needs a FIDELITY row.

## Open points for planning

- The player ship flown by the docking AI: NPCs already dock, but the player's flight state is separate.
- Attack, red alert, a station refusal or the docking computer damaged in flight: the last one is the
  first consumer of the tripwire in `2026-11-21-damaged-equipment-in-use.md` (item 1, "Autopilot
  disengaged."), which must be taken with it.
- The fine roll: Oolite rolls only on the fast docking; check where the flown path marks fines.
- Docking music: an asset with its own licence and provenance (NOTICE/ASSETS.md); it can wait.
- D-12 and the `computer.ts` header change; a FIDELITY row shrinks.

## Bucket

Its own phase or a milestone item; not Phase 25 (owner, 2026-12-10).
