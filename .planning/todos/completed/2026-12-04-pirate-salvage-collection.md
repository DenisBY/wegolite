---
created: 2026-12-05T18:00:00.000Z
title: Let pirates collect salvage, so the salvage predicates read a pod's commodity
source: Phase 23.1 plan 23.1-09 (the salvage predicates' cut commodity term)
area: sim/ai, sim/world
severity: minor
resolves_phase: 24
files:
  - src/sim/ai/priority/conditions-pirate.ts (`SALVAGE_POD_COMMODITY` in conditionScannerContainsSalvageForGroup and conditionScannerContainsSalvageForMe)
  - src/sim/ai/priority/behaviours.ts (behaviourCollectSalvage, a cut stub from plan 23.1-14)
  - src/sim/ai/priority/responses.ts (responseComponent_standard_shipScoopedOther)
  - src/sim/world/view.ts, src/sim/world/view-impl.ts (a pod's commodity for the AI)
  - src/sim/world/control.ts, src/sim/world/control-impl.ts (performCollect, the COLLECT_TARGET behaviour)
  - tests/guards/salvage-predicates-tripwire.test.ts (the tripwire: it fails on the first collect path and points here)
  - FIDELITY.md (row E-342, added by plan 23.1-14)
---

## Problem

Oolite's pirates pick up the cargo their victims drop. `conditionScannerContainsSalvageForGroup` and
`conditionScannerContainsSalvageForMe` (`oolite-priorityai.js:2339-2376`, pin 7437f22) look for a body in space of
`CLASS_CARGO` with a commodity (`s.commodity != null`), slower than the best scooping ship of the group or than the
ship itself. When one is found, the pirate trees (oolite-pirateAI.js:72-79, oolite-pirateFighterAI.js:78-85,
oolite-pirateFreighterAI.js:81-86) run `behaviourCollectSalvage` (`:2882-2889`): the `standard` handlers plus
`shipScoopedOther` (`responseComponent_standard_shipScoopedOther`, `:5602`) and `ship.performCollect()`, Oolite's
`BEHAVIOUR_COLLECT_TARGET`.

## Why Phase 23.1 cuts it

No ship collects cargo before Phase 24: there is no scoop path, no `COLLECT_TARGET` behaviour and no view member
that gives the AI a pod's commodity. A pod does exist and is scannable (a death releases pods with contents, and the
pirates' scanner configuration does not skip unpowered bodies), so the cut sits in one term: the predicates read the
named constant `SALVAGE_POD_COMMODITY`, null, in place of `s.commodity`. Everything else is ported literally and
replayed against the oracle: the `__ltcache` maxspeed of the group, the `conditionCanScoopCargo` cache entry and the
scan's offset draw (`:705`). Both predicates therefore answer false after their draw, and the RNG stream matches
Oolite's while no fixture carries a pod.

## Trigger

The first collect path under `src/sim`: a `"COLLECT_TARGET"` literal outside the `BEHAVIOUR_IDS` list, a read of
`Entity.podCommodity` in the view or the AI, or `SALVAGE_POD_COMMODITY` no longer read by either predicate.
`tests/guards/salvage-predicates-tripwire.test.ts` then fails and points here. Its behaviour case (a scooping pirate
with a slow pod in its scan answering false) fails too once the term reads a real commodity.

## Fix

With Phase 24's cargo scooping:

- give the view a pod's commodity (`s.commodity`) and replace `SALVAGE_POD_COMMODITY` with it in both predicates;
- port `behaviourCollectSalvage` in full (replacing the plan 23.1-14 stub) with `performCollect`, the
  `COLLECT_TARGET` behaviour (Oolite `BEHAVIOUR_COLLECT_TARGET`) and `responseComponent_standard_shipScoopedOther`;
- record fixtures that carry pods, so the replay reaches the true branches;
- replace the tripwire with positive cases and close FIDELITY E-342.

## Closed

Closed by plan 24-15 (with the steering and the NPC scoop path of 24-14). The predicates read `BodyView.commodity`, the
positive cases are in `tests/sim/npc/salvage.test.ts`, the tripwire is deleted and FIDELITY E-342 is `faithful`. No
oracle fixture with a pod was recorded: the predicates and the behaviour are tested against the cited source lines.
