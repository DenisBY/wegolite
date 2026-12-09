---
created: 2026-12-02T09:00:00.000Z
title: Let the priority AI read a launching or witchspace-exiting ship's status, so AllEscortsInFlight and the scan skip answer as Oolite
source: Phase 23 plan 23-12
area: sim/ai
severity: minor
resolves_phase: 25
files:
  - src/sim/ai/priority/helpers.ts (`statusOf`: every live ship reads `STATUS_IN_FLIGHT`)
  - src/sim/ai/priority/conditions-combat.ts (`conditionAllEscortsInFlight`, `:2452-2482`)
  - src/sim/world/view.ts (no member gives another ship's launch or witchspace-exit status)
  - tests/sim/ai/priority/conditions-combat.replay.test.ts ("the launching and exiting status tripwire", and the `trader/jump-waits-for-escorts` tick 61 exclusion)
  - tests/sim/ai/priority/behaviours.replay.test.ts (plan 23-20: the same tick 61 eval of `behaviourEnterWitchspace` is excluded from the sweep, and "the sweep's exclusions" checks it still differs)
---

## Problem

Oolite's priority AI reads other ships' `status` in two places the trader and escort reach:

- `conditionAllEscortsInFlight` (`oolite-priorityai.js:2452-2482`): false while an escort or group ship is not
  `STATUS_IN_FLIGHT`, for example while it is still launching. `behaviourEnterWitchspace` waits on it.
- `checkScannerWithPredicate` (`:710-722`): a match that is `STATUS_EXITING_WITCHSPACE` is skipped and the ship
  reconsiders in 5 s.

`WorldView` has no status member. Plan 23-12 reads every live ship as `STATUS_IN_FLIGHT`, which is what the AI
can meet in Phase 23: a docked, dead or jumped ship is retired, no ship arrives with a witchspace-exit status, and
no production code launches an NPC (plan 23-18's `launchFromStation` has only a Vitest consumer).

The recorded `trader/jump-waits-for-escorts` eval at tick 61 (escorts launching until tick 600) is the one eval
of the sweep this differs on; it is excluded with this todo as the reason.

## Trigger

The first production caller of `launchFromStation(` in `src/` (Phases 25 and 26): the tripwire "should find no
production launch of an NPC" in `tests/sim/ai/priority/conditions-combat.replay.test.ts` fails and points here.
Also any change that spawns ships arriving through witchspace with an exit window.

## Fix

Give the view a ship's status as the AI needs it (launching while its launch end is ahead, exiting witchspace
while its arrival window runs), read it in `statusOf`, drop the exclusion and replay
`trader/jump-waits-for-escorts` whole. Plan 23-25 lists the divergence in FIDELITY.md until then.

## Resolution (2026-12-09, plan 25-14)

- `WorldView.shipStatus(id)` answers `STATUS_LAUNCHING` while a ship's launch end lies ahead (the engine
  timer `launchFromStation` writes), `STATUS_ACTIVE` for the main station, `STATUS_DEAD` for a ship that is
  gone, else `STATUS_IN_FLIGHT`; `statusOf` in `src/sim/ai/priority/helpers.ts` reads it, so
  `conditionAllEscortsInFlight` waits for a launching escort and the scan skips by the status as Oolite does.
- The `trader/jump-waits-for-escorts` tick 61 exclusions are dropped from the conditions, behaviours and
  trees replay sweeps, which now replay that eval whole.
- No ship arrives with a witchspace-exit window yet, so `STATUS_EXITING_WITCHSPACE` is never answered; the
  status tripwire in `tests/sim/ai/priority/conditions-combat.replay.test.ts` now allows only
  `src/sim/world/station-launch.ts` as the caller of `launchFromStation` and names Phase 26 for the next one
  (repopulation's launches and arrivals).
