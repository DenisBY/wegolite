---
created: 2026-12-07T00:00:00.000Z
title: Check "Target lost." for a destroyed or vanished ident lock against Oolite
source: Phase 24 cross-AI plan review round 6 (R6-10), a known HEAD divergence recorded, not a Phase 24 change
area: sim
severity: minor
resolves_phase: 36
files:
  - src/sim/combat/ident.ts
  - src/app/session/event-router.ts
  - tests/sim/combat/ident.test.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Wegolite prints "Target lost." whenever the player's ident lock becomes invalid, for any reason. Oolite, read at
pin 7437f22, prints it in fewer cases. The difference has no FIDELITY row, so it is an unrecorded divergence.

Wegolite (HEAD):

- `updateIdentTarget` (`src/sim/combat/ident.ts:263-296`) emits `identLost` for every invalid lock: a target
  beyond scanner range, a ship gone from the world, and a destroyed buoy.
- The router shows `identLost` as "Target lost." for 3 s (`src/app/session/event-router.ts:623-625`).
- Two cases in `tests/sim/combat/ident.test.ts` pin this behaviour for a vanished or destroyed lock:
  - "drops a ship that is gone from the world" (line 435);
  - "a locked nav buoy destroyed by a real shot emits identLost after shipDestroyed on that tick" (line 723).

Oolite (pin 7437f22):

- The player's `primaryTarget` drops every invalid target without a message (`ShipEntity.m:8718-8733`). It
  decides validity with the player's `isValidTarget` (`PlayerEntity.m:3595-3616`), which also rejects a target
  beyond scanner range (`zero_distance > SCANNER_MAX_RANGE2`, 3601-3603).
- So the ident check at `PlayerEntity.m:3704-3716` cannot print for an invalid target, because it reads
  `primaryTarget` first.
- A destroyed target is removed silently: `noteTargetDestroyed` (`ShipEntity.m:8806-8812`, called at 11561 and
  11667) calls `removeTarget` and `noteLostTarget` (8673-8681, 8774-8797), and neither prints anything.
- "target-lost" is printed only in two places:
  - the scanner sanity check (`PlayerEntity.m:2835-2840`: `HPdistance2` beyond `SCANNER_MAX_RANGE2`);
  - the missile-target check (`PlayerEntity.m:3719-3730`).
- It is not established that the range check fires in play. The `primaryTarget` it reads has already applied the
  same range through `zero_distance`.

The source answers that line (Phase 31 plan review round 5, 2026-12-18). The player updates first in each frame
(`Universe.m:6433-6439, 5086-5088`), and a target's `zero_distance` is taken in the target's own update
(`Entity.m:850-866`, line 858), so the value the player reads is one player move old. In flight the player moves in
`performInFlightUpdates:` (`PlayerEntity.m:3376, 3414`) before `doBookkeeping:` (`PlayerEntity.m:2430-2432`), and the
ident check in `updateTargeting` (`PlayerEntity.m:3704-3716`) tests the same old `zero_distance`. So in flight too,
"target-lost" fires when the player's own move carries a still-valid target beyond scanner range. It also fires when a
target crosses the range by its own Newtonian velocity, because Oolite runs that move after `zero_distance` is taken
(`Entity.m:868-870`). A target that leaves by its thrust move (`ShipEntity.m:2415`, before `[super update:]` at
2462), is removed or is destroyed is dropped silently. Because the stale `zero_distance` lags the target's own
velocity, two edge cases also differ from a check made after the move (round 6): a target that crossed inward by its
own velocity in the previous frame is still dropped silently on its stale `zero_distance`, and a target carried out of
range by its own velocity and back before the next range check reads it is kept. Plan 31-03 applies this whole rule in
the escape pod, to one tick, and plan 31-08 records its tick-granularity residuals in a FIDELITY row. The measurement
in step 1 should still check it: add a lock that the player flies away from.

Phase 24 keeps the HEAD behaviour for these cases. It only makes a scooped pod, and a pod taken by an NPC's
scoop, leave the lock silently, because Oolite's STATUS_IN_HOLD is invalid (plans 24-07 Task 3 and 24-15
Task 3).

## Solution

1. Measure the cases in the Oolite reference container (`tools/oolite-reference/run-remote.sh`):
   - an ident lock on a ship that is destroyed;
   - a lock on a ship that leaves the system;
   - a lock on a ship that flies out of scanner range.
2. Then do one of the following:
   - Port the silent drop. The two pinned cases in `tests/sim/combat/ident.test.ts` change, and this todo closes
     in the same commit.
   - Record the owner's decision to keep the message in a FIDELITY row, citing the lines above.

## Tripwire

Plan 24-15 marked the two cases of `tests/sim/combat/ident.test.ts` that pin this behaviour with a comment that names
this todo, so a change to either leads here:

- "drops a ship that is gone from the world";
- "a locked nav buoy destroyed by a real shot emits identLost after shipDestroyed on that tick".
