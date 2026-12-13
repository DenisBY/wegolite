---
created: 2026-12-07T00:00:00.000Z
title: Check "Target lost." for a destroyed or vanished ident lock against Oolite
source: Phase 24 cross-AI plan review round 6 (R6-10), a known HEAD divergence recorded, not a Phase 24 change
area: sim
severity: minor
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
