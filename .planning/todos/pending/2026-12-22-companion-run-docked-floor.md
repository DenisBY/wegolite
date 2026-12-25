---
created: 2026-12-22
title: The companion ejection run's docked floor rests on one capsule
area: testing
origin: Phase 33 plan 33-10 (the run missed the floor at 5fef093d); already named in 32-14-SUMMARY.md, "Design finding for a future plan"
resolves_phase: 38
files:
  - tests/measure/ejection-soak-rules.ts (`EJECTION_SOAK_WORLDS`, `EJECTION_SOAK_FLOORS.placedDocked`)
  - tests/measure/ejection-soak.measure.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

The run wants at least one capsule placed near a station to dock. Its two worlds place four such capsules, and in Phase
32 and in Phase 33 three of them were lost to other ships. So the floor hangs on Lave's capsule 134. It docked in Phase
32. Since a launched capsule starts toward the witchpoint, as in Oolite (`74933ee8`), a trader takes it in tow 1,267 m
from the station, and the run exits 1.

That is the chance end of one capsule. Scratch runs over Lave epochs 1 to 12 with and without that change (local
Docker, `runs-33/companion-diag/`, outside the repository), 16 capsules placed at the station in each:

| | docked | scooped | destroyed |
|---|---|---|---|
| with the change | 7 | 6 | 3 |
| without it | 8 | 5 | 3 |

Only capsule 134 of epoch 1 ends differently (in epoch 7 the change puts capsule 158 at the station instead of 171;
both dock), and all 10 capsules placed at the planet landed in both.

The models voted alike (Opus, Codex, DeepSeek, SubQ): the rules stay as they are, the miss is recorded with its cause, and a
better floor is designed later, not on the result that failed.

**The run exits 1 on this floor until this is solved.** A run with any other failed case, or with final hashes other
than `869269d6` (Dizaoner) and `68b4c193` (Lave) at an unchanged `src/sim/`, is a new finding.

## Solution

Before any run, and committed alone: fix the worlds, the number of placed capsules and the floor from a stated expected
rate, on epochs outside 1 to 12, whose results are known. A trader near the start can keep clear of the parked player
and so break the run's condition "the player is never targeted" (epochs 2 and 9 did); the choice of worlds has to
expect that. Judge a capsule that fails its journey apart from one lost to another ship, and print who took it, its
tree and the distance from the station.

Pin the rules file and the run's two files in `tests/guards/frozen-harness.test.ts` in the same change. Today only git
history shows that nobody touched them (33-SECURITY.md, observation 1).

Not known: how many capsules Oolite loses near a station with traffic. The comparison of Phase 33 docked 10 of 10 in
both games, without traffic. Wegolite's dock has no approach queue (FIDELITY E-265, E-343), so ships and capsules share
the corridor, which may cost more capsules than in Oolite.

## Tripwire

Any plan that changes `src/sim/world/abandon.ts`, `capsule.ts`, the shuttle tree or the dock's approach (WORLD-13) has
to rerun the companion and should solve this first.
