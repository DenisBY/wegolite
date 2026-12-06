---
created: 2026-12-05T18:30:00.000Z
title: Keep Oolite's group member order after a member leaves (swap-remove)
source: Phase 23.1 plan 23.1-07 (Task 3 audit of the engine reads of the 45 deferred pirate functions)
area: sim/world
severity: major
resolves_phase: 23.1
resolves_milestone: v2.4
files:
  - src/sim/world/view-impl.ts (`groupMembers`, ascending ids)
  - src/sim/world/view.ts (`WorldView.groupMembers` doc)
  - src/sim/world/world.ts and the group records (`World.groups`)
  - tests/sim/ai/priority/replay.ts (the fake view's `groupMembers`)
  - tests/sim/ai/priority/conditions-supplies.replay.test.ts (the multiset comparison of the reads)
---

## Problem

Oolite's `OOShipGroup` removes a member by moving its last member into the gap
(`-[OOShipGroup removeShip:]`, `src/Core/OOShipGroup.m:268-290`:
`_members[index] = _members[--_count]`). After a member dies or leaves, `group.ships` is no
longer in join order. Wegolite's `WorldView.groupMembers` always lists the live members in
ascending id, so it matches Oolite only until the first removal.

The oracle shows it: in `tests/oracles/ai/fixtures/pirate/fighter-leader-dies.json` the leader
(#1) dies, Oolite's group is then `[3, 2]`, and at tick 273 ship 2's
`configurationAppointGroupLeader` (`oolite-priorityai.js:4747-4766`) appoints `group.ships[0]`,
ship #3. Wegolite's order `[2, 3]` would appoint #2.

## Who reads the order

- Order decides the result: `configurationAppointGroupLeader` (`ships[0]` and the first ship
  with a hyperspace motor), `conditionCargoDemandsMet` (`group.ships[0]`, `:2051-2059`),
  `configurationAcquireHostileCombatTarget` (the first fighting member, walked from the last,
  `:4119-4133`) and the Phase 23 port of `configurationAcquireCombatTarget` (the same walk).
- Order does not decide the result (sums or any-match): `conditionGroupSuppliesLow`,
  `conditionGroupHasEnoughLoot`, `conditionInCombatWithHostiles`, `behaviourRobTarget`'s
  capacity sum, `configurationForgetCargoDemand`'s writes of one value.

## Fix

Keep an ordered member list in each group record and apply Oolite's swap-remove on a removal.
That is new hashed state (D-08 amendment: the `groups:` hash line and the save/snapshot of the
group records), so it needs a decision before it lands. Land it before plan 23.1-11 replays
`configurationAppointGroupLeader` on `pirate/fighter-leader-dies`, or record a FIDELITY row and
a Key Decisions row for keeping ascending order.

## Tripwire

The first consumer fails by itself: 23.1-11's replay of `configurationAppointGroupLeader` on
`pirate/fighter-leader-dies` (tick 273, ship 2) records leader #3 and Wegolite's ascending order
gives #2. Until then, `conditions-supplies.replay.test.ts` compares the GroupSuppliesLow reads
as a multiset and says why; when the order is fixed, return that comparison to exact order.

## Resolution

Resolved on 2026-12-06 by plans 23.1-23 and 23.1-24, following the owner's decision of 2026-12-05 to keep Oolite's order ("Как в Oolite").

- **23.1-23 (world side), commits 47828734, ef945b93 and 7abb077f.** Groups keep Oolite's `OOShipGroup` order. A leaver is swap-removed at commit, in ascending id; a joiner is appended. The order is stored in `GroupRecord.memberOrder` only when it is not ascending, and it is hashed and snapshotted (FOUND-20 v5 field-set amendment, no version bump). Every write goes through `addGroupMember`, and the guard `tests/guards/group-membership.test.ts` enforces that.
- **23.1-24 (replay side), commits b78fdabd and 19549d02.** The replay view lists groups and escorts in the harness's order. `conditions-supplies.replay.test.ts` and `conditions-pirate.replay.test.ts` compare group reads in exact order again.
- **Residuals.** (a) to (h) are recorded in the PROJECT.md Key Decisions row. The three un-modelled effects of a recorded group move are in 23.1-24's SUMMARY and in the doc comment of `withRecordedGroups`.
