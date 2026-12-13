# Phase 23.1 deferred items

Out-of-scope findings logged by the executors. Each names its owner or todo.

## From plan 23.1-07

- **RESOLVED by plans 23.1-23 and 23.1-24 (2026-12-06; owner decision 2026-12-05, Oolite order).** ~~Group member order after a removal (major, needs a decision).~~ Oolite swap-removes a
  group member (`OOShipGroup.m:268-290`); `WorldView.groupMembers` keeps ascending ids, so after
  a death `group.ships[0]` and the first-match walks differ.
  `pirate/fighter-leader-dies` tick 273 appoints #3 in Oolite, where Wegolite's order gives #2.
  Fixing it is new hashed state in the group records (D-08 amendment), so this plan reports it
  and does not implement it. Todo `2026-12-05-group-member-order-after-removal.md`; it must be
  settled before plan 23.1-11 replays `configurationAppointGroupLeader`.
  status: acknowledged
